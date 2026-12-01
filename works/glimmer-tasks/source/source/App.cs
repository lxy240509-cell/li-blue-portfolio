using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Threading;
using Forms = System.Windows.Forms;

namespace Glimmer {
 public static class Program {
  static Mutex mutex;
  static EventWaitHandle wake;
  [STAThread] public static void Main(string[] args) {
   string directory = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "data");
   for (int i = 0; i + 1 < args.Length; i++) if (args[i] == "--data-dir") directory = Path.GetFullPath(args[i + 1]);
   string key;
   using (var hash = MD5.Create()) key = BitConverter.ToString(hash.ComputeHash(Encoding.UTF8.GetBytes(directory.ToUpperInvariant()))).Replace("-", "");
   bool first;
   mutex = new Mutex(true, "Local\\GlimmerTasks_" + key, out first);
   wake = new EventWaitHandle(false, EventResetMode.AutoReset, "Local\\GlimmerWake_" + key);
   if (!first) { wake.Set(); wake.Dispose(); mutex.Dispose(); return; }
   try {
    var app = new Application();
    app.ShutdownMode = ShutdownMode.OnExplicitShutdown;
    var widget = new Widget(directory);
    ThreadPool.RegisterWaitForSingleObject(wake, delegate { app.Dispatcher.BeginInvoke(new Action(widget.Reveal)); }, null, -1, false);
    app.DispatcherUnhandledException += delegate(object sender, DispatcherUnhandledExceptionEventArgs e) {
     try { Directory.CreateDirectory(directory); File.AppendAllText(Path.Combine(directory, "error.log"), DateTime.Now + " " + e.Exception + Environment.NewLine); } catch { }
     MessageBox.Show("微光遇到一个问题，请重新打开。已保存的任务会保留。\n" + e.Exception.Message, "微光任务");
     e.Handled = true; app.Shutdown();
    };
    widget.Show(); app.Run();
   } catch (Exception ex) {
    try { Directory.CreateDirectory(directory); File.AppendAllText(Path.Combine(directory, "error.log"), ex.ToString()); } catch { }
    MessageBox.Show("无法启动微光任务：\n" + ex.Message, "微光任务");
   } finally { wake.Dispose(); mutex.ReleaseMutex(); mutex.Dispose(); }
  }
 }

 public sealed class Widget {
  readonly Window window;
  readonly StateStore store;
  readonly WidgetState state;
  readonly StackPanel list;
  readonly TextBox input;
  readonly DispatcherTimer saveTimer = new DispatcherTimer();
  readonly DispatcherTimer clock = new DispatcherTimer();
  readonly Stack<List<TodoItem>> history = new Stack<List<TodoItem>>();
  readonly HashSet<string> notified = new HashSet<string>();
  readonly DateTime started = DateTime.Now;
  Forms.NotifyIcon tray;
  ThemeColors desktop;
  HwndSource hwndSource;
  string filter = "pending";
  string day = "";
  int tick;
  bool closing, loading = true, editing;
  double expandedHeight;

  public Widget(string directory) {
   store = new StateStore(directory); state = store.Load();
   using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("Glimmer.Window.xaml")) window = (Window)XamlReader.Load(stream);
   list = Find<StackPanel>("TaskList"); input = Find<TextBox>("NewTask");
   window.SourceInitialized += SourceReady;
   window.Closing += delegate { closing = true; SaveNow(); if (tray != null) tray.Dispose(); if (hwndSource != null) { DesktopIntegration.UnregisterHotKey(hwndSource.Handle); hwndSource.RemoveHook(WindowProc); } saveTimer.Stop(); clock.Stop(); Application.Current.Shutdown(); };
   window.PreviewKeyDown += WindowKeyDown;
   window.SizeChanged += delegate { if (!loading && !state.Collapsed) { state.Width = window.Width; state.Height = window.Height; QueueSave(); } };
   Find<Grid>("DragHeader").MouseLeftButtonDown += delegate(object sender, MouseButtonEventArgs e) {
    if (FindAncestor<Button>(e.OriginalSource as DependencyObject) != null) return;
    if (e.ClickCount == 2) { ToggleFold(); return; }
    try { window.DragMove(); ClampPosition(); RememberPosition(); } catch (InvalidOperationException) { }
   };
   Find<Button>("AddButton").Click += delegate { AddTask(); };
   input.TextChanged += delegate { Find<TextBlock>("InputHint").Visibility = input.Text.Length == 0 ? Visibility.Visible : Visibility.Collapsed; };
   input.KeyDown += delegate(object sender, KeyEventArgs e) { if (e.Key == Key.Return && !IsImeComposing(e)) { AddTask(); e.Handled = true; } };
   Find<Button>("PendingTab").Click += delegate { SetFilter("pending"); };
   Find<Button>("TodayTab").Click += delegate { SetFilter("today"); };
   Find<Button>("DoneTab").Click += delegate { SetFilter("done"); };
   Find<Button>("PinButton").Click += delegate { state.Topmost = !state.Topmost; window.Topmost = state.Topmost; UpdatePin(); QueueSave(); };
   Find<Button>("FoldButton").Click += delegate { ToggleFold(); };
   Find<Button>("HideButton").Click += delegate { SaveNow(); window.Hide(); };
   Find<Button>("MenuButton").Click += delegate { if (state.Collapsed) ToggleFold(); ToggleSettings(); };
   Find<Button>("BackButton").Click += delegate { ToggleSettings(false); };
   Find<Button>("ExitButton").Click += delegate { window.Close(); };
   Find<Button>("UndoButton").Click += delegate { Undo(); };
   Find<Button>("ResetSizeButton").Click += delegate { state.Collapsed = false; ToggleSettings(false); DefaultBounds(); RememberPosition(); };
   Find<Button>("AutoTheme").Click += delegate { SetTheme("auto"); };
   Find<Button>("LightTheme").Click += delegate { SetTheme("light"); };
   Find<Button>("DarkTheme").Click += delegate { SetTheme("dark"); };
   var startup=Find<CheckBox>("StartupCheck"); bool startupEnabled=StartupIntegration.IsEnabled(); startup.IsChecked=startupEnabled; UpdateStartupStatus(startupEnabled,null);
   startup.Click+=delegate { bool desired=startup.IsChecked==true; string error; if(StartupIntegration.SetEnabled(desired,out error)) { UpdateStartupStatus(desired,null); } else { bool enabled=StartupIntegration.IsEnabled(); startup.IsChecked=enabled; UpdateStartupStatus(enabled,error); } };
   var slider = Find<Slider>("OpacitySlider"); slider.Value = state.Opacity * 100;
   slider.ValueChanged += delegate { state.Opacity = slider.Value / 100; ApplyTheme(false); QueueSave(); };
   var outer = (Border)window.Content;
   var host = (Grid)outer.Child;
   var thumb = new Thumb { Width = 13, Height = 13, HorizontalAlignment = HorizontalAlignment.Right, VerticalAlignment = VerticalAlignment.Bottom, Cursor = Cursors.SizeNWSE, Opacity = .55, Margin = new Thickness(0, 0, -12, -5), ToolTip = "拖动调整大小" };
   var factory = new FrameworkElementFactory(typeof(TextBlock)); factory.SetValue(TextBlock.TextProperty, "◢"); factory.SetResourceReference(TextBlock.ForegroundProperty, "Muted");
   thumb.Template = new ControlTemplate(typeof(Thumb)) { VisualTree = factory };
   Grid.SetRowSpan(thumb, 2); host.Children.Add(thumb);
   thumb.DragDelta += delegate(object sender, DragDeltaEventArgs e) { if (state.Collapsed) return; Rect area=CurrentWorkArea(); window.Width=FitSize(window.Width+e.HorizontalChange,310,Math.Min(800,area.Width)); window.Height=FitSize(window.Height+e.VerticalChange,390,area.Height); ClampPosition(); };
   thumb.DragCompleted += delegate { RememberPosition(); };
   ApplyTheme(true); SetupBounds(); window.Topmost = state.Topmost; UpdatePin(); CreateTray(); RenderTasks();
   saveTimer.Interval = TimeSpan.FromMilliseconds(450); saveTimer.Tick += delegate { SaveNow(); };
   clock.Interval = TimeSpan.FromSeconds(10); clock.Tick += ClockTick; clock.Start();
   loading = false;
   if (!String.IsNullOrEmpty(store.LastError)) SetStatus(store.LastError, true); else SetStatus("● 本地保存 · 随写随存", false);
  }
  T Find<T>(string name) where T : FrameworkElement { return (T)window.FindName(name); }
  static T FindAncestor<T>(DependencyObject obj) where T : DependencyObject { while (obj != null) { if (obj is T) return (T)obj; var content=obj as FrameworkContentElement; obj = content != null ? content.Parent : VisualTreeHelper.GetParent(obj); } return null; }
  static bool IsImeComposing(KeyEventArgs e) { return e.Key == Key.ImeProcessed || e.ImeProcessedKey != Key.None; }
  void SetupBounds() {
   if (state.Width < 300 || state.Height < 300) DefaultBounds();
   else { window.Width = state.Width; window.Height = state.Height; window.Left = state.Left; window.Top = state.Top; ClampPosition(); }
   expandedHeight = window.Height;
   if (state.Collapsed) { Find<Grid>("Body").Visibility = Visibility.Collapsed; window.Height = 82; }
  }
  void DefaultBounds() {
   Rect area = CurrentWorkArea();
   window.Width = FitSize(Math.Sqrt(area.Width * area.Height / 8 * .8),310,Math.Min(520,area.Width));
   window.Height = FitSize(window.Width / .8,390,Math.Min(670,area.Height));
   window.Left = area.Right - window.Width - 20; window.Top = area.Top + 24;
   expandedHeight = window.Height; ClampPosition(); state.Width = window.Width; state.Height = window.Height;
  }
  static double FitSize(double desired,double minimum,double maximum) { maximum=Math.Max(1,maximum); return Math.Max(Math.Min(minimum,maximum),Math.Min(maximum,desired)); }
  Rect CurrentWorkArea() {
   if(hwndSource != null && hwndSource.CompositionTarget != null && !Double.IsNaN(window.Left) && !Double.IsNaN(window.Top)) {
    // Screen uses device pixels; WPF window coordinates use device-independent pixels.
    var target=hwndSource.CompositionTarget;
    Point center=target.TransformToDevice.Transform(new Point(window.Left+window.Width/2,window.Top+window.Height/2));
    var screen=Forms.Screen.FromPoint(new System.Drawing.Point((int)Math.Round(center.X),(int)Math.Round(center.Y)));
    var pixels=screen.WorkingArea;
    Point first=target.TransformFromDevice.Transform(new Point(pixels.Left,pixels.Top));
    Point last=target.TransformFromDevice.Transform(new Point(pixels.Right,pixels.Bottom));
    return new Rect(first,last);
   }
   return SystemParameters.WorkArea;
  }
  void ClampPosition() {
   Rect area = CurrentWorkArea();
   window.Width=FitSize(window.Width,310,Math.Min(800,area.Width));
   window.Height=FitSize(window.Height,state.Collapsed ? 82 : 390,area.Height);
   window.Left = Math.Max(area.Left, Math.Min(area.Right - window.Width, window.Left));
   window.Top = Math.Max(area.Top, Math.Min(area.Bottom - window.Height, window.Top));
  }
  void RememberPosition() { state.Left = window.Left; state.Top = window.Top; if (!state.Collapsed) { state.Width = window.Width; state.Height = window.Height; } QueueSave(); }
  public void Show() { window.Show(); }
  public void Reveal() { window.Show(); window.WindowState = WindowState.Normal; ClampPosition(); window.Activate(); }
  void ToggleFold() {
   if (state.Collapsed) { state.Collapsed = false; window.Height = expandedHeight; Find<Grid>("Body").Visibility = Visibility.Visible; }
   else { expandedHeight = window.Height; state.Height = expandedHeight; state.Collapsed = true; Find<Grid>("Body").Visibility = Visibility.Collapsed; Find<Border>("SettingsPanel").Visibility = Visibility.Collapsed; window.Height = 82; }
   Find<Button>("FoldButton").Content = state.Collapsed ? "\uE70D" : "\uE70E"; ClampPosition(); QueueSave();
  }
  void ToggleSettings(bool? show = null) { var panel = Find<Border>("SettingsPanel"); bool visible = show ?? panel.Visibility != Visibility.Visible; panel.Visibility = visible ? Visibility.Visible : Visibility.Collapsed; Find<Grid>("Body").Visibility = visible ? Visibility.Hidden : Visibility.Visible; if(visible) { bool enabled=StartupIntegration.IsEnabled(); Find<CheckBox>("StartupCheck").IsChecked=enabled; UpdateStartupStatus(enabled,null); } Keyboard.ClearFocus(); }
  void SetFilter(string value) { Keyboard.ClearFocus(); filter = value; RenderTasks(); }
  void UpdatePin() { Find<Button>("PinButton").SetResourceReference(Control.ForegroundProperty,state.Topmost ? "Accent" : "Muted"); Find<Button>("PinButton").ToolTip = state.Topmost ? "已置顶 · 点击取消" : "置顶开关"; }
  void UpdateStartupStatus(bool enabled,string error) { var status=Find<TextBlock>("StartupStatus"); status.Text=String.IsNullOrEmpty(error) ? (enabled ? "任务和位置会自动恢复" : "关闭后，仍会保留已保存的任务") : error; status.SetResourceReference(TextBlock.ForegroundProperty,String.IsNullOrEmpty(error) ? "Muted" : "Warn"); }
  void SetTheme(string theme) { state.Theme = theme; ApplyTheme(true); QueueSave(); }
  void ApplyTheme(bool detect) {
   if (detect || desktop == null) desktop = DesktopTheme.Detect();
   bool dark = state.Theme == "dark" || (state.Theme != "light" && desktop.Dark);
   Color accent = desktop.Accent;
   // Pastel accents on dark glass; a deliberately darker tint on light glass.
   if (dark) accent = Mix(accent, Colors.White, .40); else accent = Mix(accent, Color.FromRgb(15, 46, 55), .65);
   Put("Ink", dark ? Color.FromRgb(237,244,246) : Color.FromRgb(27,45,52));
   Put("Muted", dark ? Color.FromRgb(172,190,199) : Color.FromRgb(86,108,116));
   Put("Accent", accent);
   Color baseColor = dark ? Mix(Color.FromRgb(19,31,39), desktop.Accent, .06) : Colors.White;
   baseColor.A = (byte)(Math.Max(.25, Math.Min(.98, state.Opacity)) * 255);
   Put("Surface", baseColor);
   Put("Card", dark ? Color.FromArgb(50, 62,85,97) : Color.FromArgb(40, 255,255,255));
   Put("Line", dark ? Color.FromArgb(35,222,241,245) : Color.FromArgb(38,39,72,79));
   Put("Hover", dark ? Color.FromArgb(42,152,193,199) : Color.FromArgb(30,54,99,107));
   Put("AccentSoft", Color.FromArgb(dark ? (byte)35 : (byte)24, accent.R, accent.G, accent.B));
   Put("Warn", dark ? Color.FromRgb(246,177,151) : Color.FromRgb(165,65,43));
   Find<TextBlock>("ThemeStatus").Text = state.Theme == "auto" ? "自动取色 · " + desktop.Description : (dark ? "深色外观" : "浅色外观") + " · 强调色仍跟随壁纸";
   Find<TextBlock>("OpacityLabel").Text = Math.Round(state.Opacity * 100) + "%";
   SelectThemeButton("AutoTheme", state.Theme == "auto"); SelectThemeButton("LightTheme", state.Theme == "light"); SelectThemeButton("DarkTheme", state.Theme == "dark");
   UpdatePin();
  }
  static Color Mix(Color a, Color b, double ratio) { return Color.FromRgb((byte)(a.R * (1-ratio) + b.R * ratio), (byte)(a.G * (1-ratio) + b.G * ratio), (byte)(a.B * (1-ratio) + b.B * ratio)); }
  void Put(string key, Color color) { var existing=window.Resources[key] as SolidColorBrush; if(existing!=null && existing.Color==color) return; var brush=new SolidColorBrush(color); brush.Freeze(); window.Resources[key]=brush; }
  void SelectThemeButton(string name, bool selected) { var b = Find<Button>(name); b.SetResourceReference(Control.BackgroundProperty,selected ? "AccentSoft" : "Card"); b.SetResourceReference(Control.ForegroundProperty,selected ? "Accent" : "Muted"); }
  void Snapshot() { history.Push(state.Tasks.Select(Clone).ToList()); while (history.Count > 30) { var keep = history.Take(30).Reverse().ToArray(); history.Clear(); foreach (var s in keep) history.Push(s); } Find<Button>("UndoButton").Visibility = Visibility.Visible; }
  static TodoItem Clone(TodoItem t) { return new TodoItem { Id=t.Id, Text=t.Text, Done=t.Done, Important=t.Important, Due=t.Due, Created=t.Created, Completed=t.Completed }; }
  void Undo() { if (history.Count == 0) return; state.Tasks = history.Pop(); RenderTasks(); QueueSave(); Find<Button>("UndoButton").Visibility = history.Count > 0 ? Visibility.Visible : Visibility.Collapsed; }
  void AddTask() {
   string text = input.Text.Trim(); if (String.IsNullOrWhiteSpace(text)) { input.Focus(); return; }
   Snapshot(); var task = TaskParser.Parse(text, DateTime.Now); state.Tasks.Add(task); filter = "pending"; input.Clear(); RenderTasks(); QueueSave(); input.Focus();
  }
  void RenderTasks() {
   if (list == null) return;
   var now = DateTime.Now; day = now.ToString("yyyyMMdd");
   Find<TextBlock>("DateLabel").Text = now.ToString("MM 月 dd 日", CultureInfo.GetCultureInfo("zh-CN")) + "  ·  " + now.ToString("dddd", CultureInfo.GetCultureInfo("zh-CN"));
   int done = state.Tasks.Count(t=>t.Done), total = state.Tasks.Count;
   Find<TextBlock>("ProgressLabel").Text = total == 0 ? "" : done + " / " + total;
   Find<ProgressBar>("Progress").Value = total == 0 ? 0 : (double)done/total;
   Tab("PendingTab", "待办  " + (total-done), filter == "pending"); Tab("TodayTab", "今天", filter == "today"); Tab("DoneTab", "已完成", filter == "done");
   var tasks = state.Tasks.Where(t=> filter == "done" ? t.Done : !t.Done && (filter != "today" || (t.Due.HasValue && t.Due.Value.Date <= now.Date))).OrderByDescending(t=>t.Important).ThenBy(t=>t.Due ?? DateTime.MaxValue).ThenBy(t=>t.Created).ToList();
   double scrollOffset = Find<ScrollViewer>("TaskScroll").VerticalOffset;
   list.Children.Clear();
   foreach (var task in tasks) list.Children.Add(TaskRow(task));
   Find<ScrollViewer>("TaskScroll").ScrollToVerticalOffset(scrollOffset);
   Find<StackPanel>("EmptyState").Visibility = tasks.Count == 0 ? Visibility.Visible : Visibility.Collapsed;
   Find<TextBlock>("EmptyTitle").Text = filter == "done" ? "每一步，都值得记下" : filter == "today" ? "今天，留一点从容" : (total>0 ? "做完了，休息一下" : "从一件小事开始");
   Find<TextBlock>("EmptyHint").Text = filter == "done" ? "完成的任务会收在这里。" : filter == "today" ? "今天到期和已逾期的任务会显示在这里。" : (total>0 ? "也可以写下你的下一件小事。" : "写下来，就不用一直记在心里。");
  }
  void Tab(string name, string label, bool active) { var b=Find<Button>(name); b.Content=label; b.SetResourceReference(Control.ForegroundProperty,active ? "Accent":"Muted"); if(active) b.SetResourceReference(Control.BackgroundProperty,"AccentSoft"); else b.Background=Brushes.Transparent; }
  Button ActionButton(string name, string content, double width) { var b=new Button { Content=content, Width=width, Padding=new Thickness(3), VerticalAlignment=VerticalAlignment.Center, ToolTip=name }; AutomationProperties.SetName(b,name); return b; }
  FrameworkElement TaskRow(TodoItem task) {
   var card = new Border { CornerRadius=new CornerRadius(10), Padding=new Thickness(8,8,5,8), Margin=new Thickness(0,0,0,7) }; card.SetResourceReference(Border.BackgroundProperty,"Card");
   var grid = new Grid(); grid.ColumnDefinitions.Add(new ColumnDefinition{Width=new GridLength(28)}); grid.ColumnDefinitions.Add(new ColumnDefinition()); grid.ColumnDefinitions.Add(new ColumnDefinition{Width=new GridLength(23)}); grid.ColumnDefinitions.Add(new ColumnDefinition{Width=new GridLength(22)}); card.Child=grid;
   var check = ActionButton(task.Done ? "恢复任务" : "完成任务", task.Done ? "\uE73D" : "\uEA3A", 25); check.FontFamily=new FontFamily("Segoe MDL2 Assets"); check.FontSize=18; check.SetResourceReference(Control.ForegroundProperty,task.Done ? "Accent" : "Muted"); grid.Children.Add(check);
   check.Click += delegate { Snapshot(); task.Done=!task.Done; task.Completed=task.Done ? (DateTime?)DateTime.Now : null; RenderTasks(); QueueSave(); };
   var content = new StackPanel { Margin=new Thickness(5,0,4,0), VerticalAlignment=VerticalAlignment.Center }; Grid.SetColumn(content,1); grid.Children.Add(content);
   var text = new TextBox { Text=task.Text, TextWrapping=TextWrapping.Wrap, MaxLength=500, FontSize=13, AcceptsReturn=false, Opacity=task.Done ? .6 : 1 }; if(task.Done) text.TextDecorations=TextDecorations.Strikethrough; AutomationProperties.SetName(text,"编辑任务："+task.Text); content.Children.Add(text);
   string before = task.Text; bool captured=false;
   text.GotKeyboardFocus += delegate { editing=true; before=task.Text; captured=false; };
   text.TextChanged += delegate { if (!text.IsKeyboardFocusWithin) return; if (!captured) { Snapshot(); captured=true; } task.Text=String.IsNullOrWhiteSpace(text.Text) ? before : text.Text; QueueSave(); };
   text.LostKeyboardFocus += delegate { editing=false; if(String.IsNullOrWhiteSpace(text.Text)) { task.Text=before; text.Text=before; } else { task.Text=text.Text.Trim(); } QueueSave(); };
   text.KeyDown += delegate(object sender, KeyEventArgs e) { if(e.Key==Key.Return && !IsImeComposing(e)) { input.Focus(); e.Handled=true; } if(e.Key==Key.Escape) { task.Text=before; text.Text=before; input.Focus(); e.Handled=true; } };
   if(task.Due.HasValue) { bool overdue = !task.Done && task.Due.Value< DateTime.Now; string dueLabel=TaskParser.DueLabel(task.Due,DateTime.Now); if(task.Done) dueLabel=dueLabel.Replace("已逾期 · ", ""); var metadata=new TextBlock { Text=dueLabel, FontSize=10, Margin=new Thickness(1,2,0,0) }; metadata.SetResourceReference(TextBlock.ForegroundProperty,overdue?"Warn":"Muted"); content.Children.Add(metadata); }
   var star=ActionButton(task.Important ? "取消重要标记" : "标记重要", task.Important ? "★" : "☆",23); star.FontSize=16; star.SetResourceReference(Control.ForegroundProperty,task.Important?"Accent":"Muted"); Grid.SetColumn(star,2); grid.Children.Add(star); star.Click+=delegate { Snapshot(); task.Important=!task.Important; RenderTasks(); QueueSave(); };
   var more=ActionButton("任务选项", "⋯",22); more.FontSize=18; Grid.SetColumn(more,3); grid.Children.Add(more);
   more.Click+=delegate { var menu=new ContextMenu { FontFamily=window.FontFamily }; AddMenu(menu,"今天截止",delegate { ChangeDue(task,DateTime.Today.AddDays(1).AddSeconds(-1)); }); AddMenu(menu,"明天截止",delegate { ChangeDue(task,DateTime.Today.AddDays(2).AddSeconds(-1)); }); AddMenu(menu,"取消截止日期",delegate { ChangeDue(task,null); }); menu.Items.Add(new Separator()); AddMenu(menu,"删除任务（可撤销）",delegate { Snapshot(); state.Tasks.Remove(task); RenderTasks(); QueueSave(); }); menu.PlacementTarget=more; menu.IsOpen=true; };
   return card;
  }
  void AddMenu(ContextMenu menu,string label, Action action) { var item=new MenuItem { Header=label }; item.Click+=delegate { action(); }; menu.Items.Add(item); }
  void ChangeDue(TodoItem task, DateTime? due) { Snapshot(); task.Due=due; RenderTasks(); QueueSave(); }
  void QueueSave() { if(loading || closing) return; SetStatus("● 正在保存…",false); saveTimer.Stop(); saveTimer.Start(); }
  void SaveNow() { saveTimer.Stop(); state.Left=window.Left; state.Top=window.Top; if(!state.Collapsed) {state.Width=window.Width; state.Height=window.Height;} bool saved=store.Save(state); SetStatus(saved ? "● 已自动保存 · 本机" : "保存失败 · "+store.LastError,!saved); }
  void SetStatus(string text, bool error) { var label=Find<TextBlock>("SaveLabel"); label.Text=text; label.ToolTip=text; label.SetResourceReference(TextBlock.ForegroundProperty,error?"Warn":"Muted"); }
  void CreateTray() {
   tray=new Forms.NotifyIcon { Text="微光任务 · Ctrl+Alt+T", Icon=System.Drawing.Icon.ExtractAssociatedIcon(Assembly.GetExecutingAssembly().Location), Visible=true };
   var menu=new Forms.ContextMenuStrip(); menu.Items.Add("显示微光",null,delegate { Reveal(); }); menu.Items.Add("隐藏",null,delegate { window.Hide(); }); menu.Items.Add(new Forms.ToolStripSeparator()); menu.Items.Add("退出",null,delegate { window.Close(); }); tray.ContextMenuStrip=menu; tray.DoubleClick+=delegate { Reveal(); }; tray.BalloonTipClicked+=delegate { Reveal(); };
  }
  void SourceReady(object sender,EventArgs e) {
   hwndSource=HwndSource.FromHwnd(new WindowInteropHelper(window).Handle); hwndSource.AddHook(WindowProc);
   // Once DPI transforms exist, restore saved secondary-monitor placement before clamping.
   bool previousLoading=loading; loading=true;
   try {
    if(state.Left!=-99999 && state.Top!=-99999 && state.Width>0 && state.Height>0) {
     window.Left=state.Left; window.Top=state.Top; window.Width=state.Width; window.Height=state.Collapsed ? 82 : state.Height;
    }
    ClampPosition(); expandedHeight=state.Collapsed ? FitSize(state.Height,390,CurrentWorkArea().Height) : window.Height;
   } finally { loading=previousLoading; }
   if(!DesktopIntegration.RegisterHotKey(hwndSource.Handle)) Find<TextBlock>("HotkeyLabel").Text="快捷键被占用 · 可双击托盘图标唤回";
  }
  IntPtr WindowProc(IntPtr hwnd,int msg,IntPtr w,IntPtr l,ref bool handled) { if(msg==0x0312 && w.ToInt32()==DesktopIntegration.HotKeyId) { if(window.IsVisible && window.IsActive) window.Hide(); else Reveal(); handled=true; } if(msg==0x007E) window.Dispatcher.BeginInvoke(new Action(delegate { ClampPosition(); })); return IntPtr.Zero; }
  void WindowKeyDown(object sender, KeyEventArgs e) { if(Keyboard.Modifiers==ModifierKeys.Control && e.Key==Key.N) { if(state.Collapsed) ToggleFold(); ToggleSettings(false); input.Focus(); e.Handled=true; } if(Keyboard.Modifiers==ModifierKeys.Control && e.Key==Key.Z && !(Keyboard.FocusedElement is TextBox)) { Undo(); e.Handled=true; } if(e.Key==Key.Escape && Find<Border>("SettingsPanel").Visibility==Visibility.Visible) { ToggleSettings(false); e.Handled=true; } }
  void ClockTick(object sender, EventArgs e) {
   tick++; if(!editing && (day != DateTime.Now.ToString("yyyyMMdd") || tick%6==0)) RenderTasks();
   if(tick%3==0) ApplyTheme(true);
   var due=state.Tasks.FirstOrDefault(t=> !t.Done && t.Due.HasValue && t.Due.Value>=started && t.Due.Value<=DateTime.Now && !notified.Contains(t.Id));
   if(due!=null) { notified.Add(due.Id); tray.ShowBalloonTip(5000,"微光 · 任务到时间了",due.Text,Forms.ToolTipIcon.Info); }
  }
 }
}
