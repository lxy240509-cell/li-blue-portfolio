using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Runtime.InteropServices;
using Microsoft.Win32;
using MediaColor = System.Windows.Media.Color;

namespace Glimmer
{
    public sealed class ThemeColors
    {
        public bool Dark;
        public MediaColor Accent;
        public string Description;
    }

    /// <summary>Reads the wallpaper file only; never captures the desktop or other windows.</summary>
    public static class DesktopTheme
    {
        public static ThemeColors Detect()
        {
            foreach (string path in WallpaperCandidates())
            {
                try
                {
                    if (!File.Exists(path)) continue;
                    // Share with the shell so slideshow changes cannot be blocked by us.
                    using (FileStream stream = new FileStream(path, FileMode.Open, FileAccess.Read,
                        FileShare.ReadWrite | FileShare.Delete))
                    using (Image source = Image.FromStream(stream, true, true))
                    using (Bitmap sample = new Bitmap(48, 32))
                    {
                        using (Graphics graphics = Graphics.FromImage(sample))
                        {
                            graphics.Clear(Color.Black);
                            graphics.InterpolationMode = InterpolationMode.HighQualityBilinear;
                            graphics.DrawImage(source, 0, 0, sample.Width, sample.Height);
                        }
                        ThemeColors colors = Analyze(sample);
                        colors.Description = "跟随桌面壁纸";
                        return colors;
                    }
                }
                catch (Exception ex)
                {
                    if (ex is OutOfMemoryException || ex is ArgumentException ||
                        ex is IOException || ex is UnauthorizedAccessException ||
                        ex is System.Security.SecurityException || ex is ExternalException)
                        continue;
                    throw;
                }
            }

            bool dark = true;
            try
            {
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey(
                    @"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", false))
                {
                    object value = key == null ? null : key.GetValue("AppsUseLightTheme");
                    if (value != null) dark = Convert.ToInt32(value) == 0;
                }
            }
            catch (Exception ex)
            {
                if (!(ex is System.Security.SecurityException) &&
                    !(ex is UnauthorizedAccessException) && !(ex is IOException) &&
                    !(ex is FormatException) && !(ex is InvalidCastException)) throw;
            }
            return new ThemeColors
            {
                Dark = dark,
                Accent = AccentFromHue(164, dark),
                Description = "跟随系统明暗"
            };
        }

        private static IEnumerable<string> WallpaperCandidates()
        {
            List<string> paths = new List<string>();
            try
            {
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey(@"Control Panel\Desktop", false))
                {
                    string wallpaper = key == null ? null : key.GetValue("WallPaper") as string;
                    if (!String.IsNullOrWhiteSpace(wallpaper))
                        paths.Add(Environment.ExpandEnvironmentVariables(wallpaper));
                }
            }
            catch (Exception ex)
            {
                if (!(ex is System.Security.SecurityException) &&
                    !(ex is UnauthorizedAccessException) && !(ex is IOException)) throw;
            }
            paths.Add(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
                @"Microsoft\Windows\Themes\TranscodedWallpaper"));
            return paths;
        }

        // Internal to allow deterministic testing without changing the user's desktop.
        internal static ThemeColors Analyze(Bitmap image)
        {
            const int buckets = 24;
            double[] weights = new double[buckets];
            double[] hueX = new double[buckets];
            double[] hueY = new double[buckets];
            double luminance = 0;
            int samples = 0;
            for (int y = 0; y < image.Height; y++)
            {
                for (int x = 0; x < image.Width; x++)
                {
                    Color color = image.GetPixel(x, y);
                    double r = color.R / 255.0, g = color.G / 255.0, b = color.B / 255.0;
                    double max = Math.Max(r, Math.Max(g, b));
                    double min = Math.Min(r, Math.Min(g, b));
                    double saturation = max <= 0 ? 0 : (max - min) / max;
                    luminance += 0.2126 * Linear(r) + 0.7152 * Linear(g) + 0.0722 * Linear(b);
                    samples++;
                    // Near-neutral pixels inform brightness but should not bias accent hue.
                    if (saturation < 0.12 || max < 0.12) continue;
                    double hue = color.GetHue();
                    int bucket = Math.Min(buckets - 1, (int)(hue / 360.0 * buckets));
                    double weight = saturation * (0.25 + max * 0.75);
                    weights[bucket] += weight;
                    hueX[bucket] += Math.Cos(hue * Math.PI / 180) * weight;
                    hueY[bucket] += Math.Sin(hue * Math.PI / 180) * weight;
                }
            }
            bool dark = samples == 0 || luminance / samples < 0.40;
            int best = 0;
            for (int index = 1; index < buckets; index++)
                if (weights[index] > weights[best]) best = index;
            double accentHue = 164;
            if (weights[best] > samples * 0.008)
            {
                accentHue = Math.Atan2(hueY[best], hueX[best]) * 180 / Math.PI;
                if (accentHue < 0) accentHue += 360;
            }
            return new ThemeColors { Dark = dark, Accent = AccentFromHue(accentHue, dark) };
        }

        private static double Linear(double value)
        {
            return value <= 0.04045 ? value / 12.92 : Math.Pow((value + 0.055) / 1.055, 2.4);
        }

        private static MediaColor AccentFromHue(double hue, bool dark)
        {
            double saturation = dark ? 0.40 : 0.65;
            double value = dark ? 0.96 : 0.54;
            double chroma = value * saturation;
            double second = chroma * (1 - Math.Abs((hue / 60) % 2 - 1));
            double offset = value - chroma;
            double r = 0, g = 0, b = 0;
            if (hue < 60) { r = chroma; g = second; }
            else if (hue < 120) { r = second; g = chroma; }
            else if (hue < 180) { g = chroma; b = second; }
            else if (hue < 240) { g = second; b = chroma; }
            else if (hue < 300) { r = second; b = chroma; }
            else { r = chroma; b = second; }
            return MediaColor.FromRgb((byte)Math.Round((r + offset) * 255),
                (byte)Math.Round((g + offset) * 255), (byte)Math.Round((b + offset) * 255));
        }
    }

    public static class DesktopIntegration
    {
        public const int HotKeyId = 4101;
        public const int HotKeyMessage = 0x0312;

        [DllImport("user32.dll", EntryPoint = "RegisterHotKey", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool NativeRegisterHotKey(IntPtr hwnd, int id, uint modifiers, uint virtualKey);

        [DllImport("user32.dll", EntryPoint = "UnregisterHotKey", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool NativeUnregisterHotKey(IntPtr hwnd, int id);

        public static bool RegisterHotKey(IntPtr hwnd)
        {
            if (hwnd == IntPtr.Zero) return false;
            // Ctrl + Alt + T; NOREPEAT prevents a held key from rapidly hiding/showing the widget.
            return NativeRegisterHotKey(hwnd, HotKeyId, 0x0002 | 0x0001 | 0x4000, 0x54);
        }

        public static bool UnregisterHotKey(IntPtr hwnd)
        {
            return hwnd != IntPtr.Zero && NativeUnregisterHotKey(hwnd, HotKeyId);
        }
    }
}
