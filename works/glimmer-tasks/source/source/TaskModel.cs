using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;
using System.Text;
using System.Text.RegularExpressions;

namespace Glimmer
{
    [DataContract]
    public class TodoItem
    {
        [DataMember] public string Id { get; set; }
        [DataMember] public string Text { get; set; }
        [DataMember] public bool Done { get; set; }
        [DataMember] public bool Important { get; set; }
        [DataMember] public DateTime? Due { get; set; }
        [DataMember] public DateTime Created { get; set; }
        [DataMember] public DateTime? Completed { get; set; }
        public TodoItem() { Id = Guid.NewGuid().ToString("N"); Text = ""; Created = DateTime.Now; }
    }

    [DataContract]
    public class WidgetState
    {
        [DataMember] public List<TodoItem> Tasks { get; set; }
        [DataMember] public double Left { get; set; }
        [DataMember] public double Top { get; set; }
        [DataMember] public double Width { get; set; }
        [DataMember] public double Height { get; set; }
        [DataMember] public double Opacity { get; set; }
        [DataMember] public string Theme { get; set; }
        [DataMember] public bool Topmost { get; set; }
        [DataMember] public bool Collapsed { get; set; }
        public WidgetState() { Defaults(); }
        [OnDeserializing] private void BeforeRead(StreamingContext context) { Defaults(); }
        private void Defaults()
        {
            Tasks = new List<TodoItem>(); Left = Top = -99999; Width = Height = 0;
            Opacity = .55; Theme = "light"; Topmost = false; Collapsed = false;
        }
    }

    // Small, deterministic local rules. Does not send task text anywhere.
    public static class TaskParser
    {
        private static readonly Regex RelativeDay = new Regex("今天|今日|明天|明日|后天", RegexOptions.Compiled);
        private static readonly Regex WeekDay = new Regex(@"(?<prefix>下周|本周|这周|星期|周)(?<day>[一二三四五六日天1-7])", RegexOptions.Compiled);
        private static readonly Regex Clock = new Regex(@"(?<![\d:])(?<period>凌晨|早上|上午|中午|下午|晚上)?\s*(?<hour>\d{1,2})[:：](?<minute>\d{2})(?!\d)|(?<period>凌晨|早上|上午|中午|下午|晚上)?(?<hour>[零〇一二两三四五六七八九十\d]{1,3})[点时](?:(?<half>半)|(?<minute>[零〇一二两三四五六七八九十\d]{1,3})分?)?", RegexOptions.Compiled);
        private static readonly Regex Priority = new Regex(@"(?<!\w)!(?:important\b|重要)|#重要|(?<!\S)[!！](?=\s|$)", RegexOptions.Compiled | RegexOptions.IgnoreCase);

        public static TodoItem Parse(string text, DateTime now)
        {
            string original = (text ?? "").Trim();
            var task = new TodoItem { Text = original, Created = now };
            if (original.Length == 0) return task;
            string remaining = original;
            Match priority = Priority.Match(remaining);
            if (priority.Success) { task.Important = true; remaining = remaining.Remove(priority.Index, priority.Length); }
            DateTime date = now.Date;
            bool explicitDay = false;
            Match day = RelativeDay.Match(remaining);
            if (day.Success)
            {
                explicitDay = true;
                int offset = day.Value == "后天" ? 2 : day.Value == "明天" || day.Value == "明日" ? 1 : 0;
                date = now.Date.AddDays(offset);
                remaining = remaining.Remove(day.Index, day.Length);
            }
            else
            {
                day = WeekDay.Match(remaining);
                if (day.Success)
                {
                    explicitDay = true;
                    int target = DayNumber(day.Groups["day"].Value);
                    int current = ((int)now.DayOfWeek + 6) % 7;
                    string prefix = day.Groups["prefix"].Value;
                    if (prefix == "下周") date = now.Date.AddDays(7 - current + target);
                    else if (prefix == "本周" || prefix == "这周") date = now.Date.AddDays(target - current);
                    else date = now.Date.AddDays((target - current + 7) % 7);
                    remaining = remaining.Remove(day.Index, day.Length);
                }
            }
            bool explicitTime = false;
            foreach (Match clock in Clock.Matches(remaining))
            {
                int hour = Number(clock.Groups["hour"].Value);
                int minute = clock.Groups["half"].Success ? 30 : clock.Groups["minute"].Success ? Number(clock.Groups["minute"].Value) : 0;
                string period = clock.Groups["period"].Value;
                if (hour < 0 || hour > 23 || minute < 0 || minute > 59 || (period.Length > 0 && hour > 12)) continue;
                if ((period == "下午" || period == "晚上") && hour < 12) hour += 12;
                if ((period == "凌晨" || period == "上午" || period == "早上") && hour == 12) hour = 0;
                if (period == "中午" && hour < 11) hour += 12;
                date = date.AddHours(hour).AddMinutes(minute);
                if (!explicitDay && date < now) date = date.AddDays(1);
                explicitTime = true;
                remaining = remaining.Remove(clock.Index, clock.Length);
                break;
            }
            if (explicitDay || explicitTime) task.Due = explicitTime ? date : date.AddHours(23).AddMinutes(59).AddSeconds(59);
            remaining = Regex.Replace(remaining, @"\s{2,}", " ").Trim(' ', '\t', ',', '，', ';', '；');
            // Never produce a blank task merely because all input was recognized as metadata.
            task.Text = remaining.Length == 0 ? original : remaining;
            return task;
        }

        private static int DayNumber(string value)
        {
            int numeric;
            if (int.TryParse(value, out numeric)) return numeric - 1;
            int index = "一二三四五六日".IndexOf(value, StringComparison.Ordinal);
            return index < 0 ? 6 : index;
        }

        private static int Number(string value)
        {
            int parsed;
            if (int.TryParse(value, out parsed)) return parsed;
            value = value.Replace('两', '二').Replace('〇', '零');
            int ten = value.IndexOf('十');
            if (ten >= 0)
            {
                int tens = ten == 0 ? 1 : Digit(value[0]);
                int ones = ten == value.Length - 1 ? 0 : Digit(value[ten + 1]);
                return tens < 0 || ones < 0 ? -1 : tens * 10 + ones;
            }
            return value.Length == 1 ? Digit(value[0]) : -1;
        }
        private static int Digit(char value) { return "零一二三四五六七八九".IndexOf(value); }

        public static string DueLabel(DateTime? due, DateTime now)
        {
            if (!due.HasValue) return "";
            DateTime value = due.Value;
            int delta = (value.Date - now.Date).Days;
            string label = delta == 0 ? "今天" : delta == 1 ? "明天" : delta == 2 ? "后天" : value.ToString(value.Year == now.Year ? "M月d日" : "yyyy年M月d日", CultureInfo.InvariantCulture);
            bool dateOnly = value.Hour == 23 && value.Minute == 59 && value.Second == 59;
            if (!dateOnly) label += " " + value.ToString("HH:mm", CultureInfo.InvariantCulture);
            if (value < now) label = "已逾期 · " + label;
            return label;
        }
    }

    public class StateStore
    {
        public string FilePath { get; private set; }
        public string LastError { get; private set; }
        private readonly object gate = new object();
        private bool unreadableMain;
        private bool unreadablePreserved;
        public StateStore(string directory)
        {
            if (String.IsNullOrWhiteSpace(directory)) throw new ArgumentException("A data directory is required.", "directory");
            FilePath = Path.Combine(Path.GetFullPath(directory), "tasks.json");
            LastError = "";
        }
        private static DataContractJsonSerializer Serializer() { return new DataContractJsonSerializer(typeof(WidgetState)); }
        private static WidgetState Read(string path)
        {
            using (var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read))
            {
                var state = Serializer().ReadObject(stream) as WidgetState;
                if (state == null) throw new SerializationException("Empty state.");
                Normalize(state);
                return state;
            }
        }
        private static void Normalize(WidgetState state)
        {
            if (state.Tasks == null) state.Tasks = new List<TodoItem>();
            state.Tasks.RemoveAll(delegate(TodoItem item) { return item == null; });
            var seen = new HashSet<string>();
            foreach (var item in state.Tasks)
            {
                if (String.IsNullOrWhiteSpace(item.Id) || !seen.Add(item.Id)) { item.Id = Guid.NewGuid().ToString("N"); seen.Add(item.Id); }
                if (item.Text == null) item.Text = "";
            }
            if (Double.IsNaN(state.Left) || Double.IsInfinity(state.Left)) state.Left = -99999;
            if (Double.IsNaN(state.Top) || Double.IsInfinity(state.Top)) state.Top = -99999;
            if (Double.IsNaN(state.Width) || Double.IsInfinity(state.Width) || state.Width < 0) state.Width = 0;
            if (Double.IsNaN(state.Height) || Double.IsInfinity(state.Height) || state.Height < 0) state.Height = 0;
            if (Double.IsNaN(state.Opacity) || Double.IsInfinity(state.Opacity) || state.Opacity < .25 || state.Opacity > 1) state.Opacity = .55;
            if (state.Theme != "auto" && state.Theme != "light" && state.Theme != "dark") state.Theme = "auto";
        }
        public WidgetState Load()
        {
            lock (gate)
            {
                LastError = "";
                unreadableMain = false;
                unreadablePreserved = false;
                if (!File.Exists(FilePath))
                {
                    if (File.Exists(FilePath + ".bak"))
                    {
                        try { var recovered = Read(FilePath + ".bak"); LastError = "主数据文件缺失，已从备份恢复。"; return recovered; }
                        catch (Exception e) { LastError = "无法读取备份：" + e.Message; }
                    }
                    return new WidgetState();
                }
                try { return Read(FilePath); }
                catch (Exception e)
                {
                    unreadableMain = true;
                    LastError = "数据文件读取失败，原文件已保留：" + e.Message;
                    try
                    {
                        File.Copy(FilePath, FilePath + ".unreadable-" + DateTime.Now.ToString("yyyyMMdd-HHmmss-fff") + "-" + Guid.NewGuid().ToString("N").Substring(0, 6), false);
                        unreadablePreserved = true;
                    }
                    catch { /* Original is still untouched. */ }
                    try
                    {
                        if (File.Exists(FilePath + ".bak")) { var recovered = Read(FilePath + ".bak"); LastError = "已从上一次备份恢复，无法读取的原文件已保留。"; return recovered; }
                    }
                    catch { }
                    return new WidgetState();
                }
            }
        }
        public bool Save(WidgetState state)
        {
            lock (gate)
            {
                string temp = FilePath + ".tmp-" + Guid.NewGuid().ToString("N");
                try
                {
                    if (state == null) throw new ArgumentNullException("state");
                    Normalize(state);
                    Directory.CreateDirectory(Path.GetDirectoryName(FilePath));
                    using (var stream = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                    {
                        Serializer().WriteObject(stream, state);
                        stream.Flush(true);
                    }
                    if (File.Exists(FilePath))
                    {
                        // Recovering must not replace the known-good backup with the broken main file.
                        if (unreadableMain)
                        {
                            if (!unreadablePreserved)
                                File.Copy(FilePath, FilePath + ".unreadable-" + Guid.NewGuid().ToString("N"), false);
                            File.Replace(temp, FilePath, null, true);
                        }
                        else File.Replace(temp, FilePath, FilePath + ".bak", true);
                    }
                    else File.Move(temp, FilePath);
                    unreadableMain = false;
                    unreadablePreserved = false;
                    LastError = "";
                    return true;
                }
                catch (Exception e) { LastError = "未能保存，请检查数据目录是否可写：" + e.Message; return false; }
                finally { try { if (File.Exists(temp)) File.Delete(temp); } catch { } }
            }
        }
    }
}
