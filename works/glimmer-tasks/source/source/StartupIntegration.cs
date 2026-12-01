using System;
using System.IO;
using System.Reflection;
using Microsoft.Win32;

namespace Glimmer
{
    /// <summary>Per-user login startup; no elevation or scheduled task is required.</summary>
    public static class StartupIntegration
    {
        private const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const string ValueName = "GlimmerTasks";

        public static bool IsEnabled()
        {
            try
            {
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey(RunKey, false))
                {
                    return key != null && PointsToCurrentExecutable(
                        key.GetValue(ValueName, null, RegistryValueOptions.DoNotExpandEnvironmentNames) as string);
                }
            }
            catch (Exception ex)
            {
                if (ExpectedFailure(ex)) return false;
                throw;
            }
        }

        public static bool SetEnabled(bool enabled, out string error)
        {
            error = null;
            try
            {
                string executable = Path.GetFullPath(Assembly.GetExecutingAssembly().Location);
                if (!String.Equals(Path.GetExtension(executable), ".exe", StringComparison.OrdinalIgnoreCase))
                {
                    error = "请从微光任务.exe 中设置开机启动。";
                    return false;
                }

                if (enabled)
                {
                    string command = "\"" + executable + "\"";
                    // Run entries are documented to have a maximum command length of 260 characters.
                    if (command.Length > 260 || executable.IndexOf('"') >= 0 ||
                        executable.IndexOf('\r') >= 0 || executable.IndexOf('\n') >= 0)
                    {
                        error = "程序路径过长或包含不支持的字符，请把微光任务文件夹移到较短的路径后重试。";
                        return false;
                    }
                    using (RegistryKey key = Registry.CurrentUser.CreateSubKey(RunKey))
                    {
                        if (key == null)
                        {
                            error = "无法打开当前用户的开机启动设置。";
                            return false;
                        }
                        key.SetValue(ValueName, command, RegistryValueKind.String);
                        key.Flush();
                    }
                    return true;
                }

                // Opening instead of creating the key keeps disabling an absent entry a no-op.
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey(RunKey, true))
                {
                    if (key == null) return true;
                    object value = key.GetValue(ValueName, null, RegistryValueOptions.DoNotExpandEnvironmentNames);
                    if (value == null) return true;
                    if (!PointsToCurrentExecutable(value as string))
                    {
                        error = "此启动项指向另一个位置的程序，已保留它。请从对应位置的微光任务中关闭开机启动。";
                        return false;
                    }
                    key.DeleteValue(ValueName, false);
                    key.Flush();
                }
                return true;
            }
            catch (Exception ex)
            {
                if (!ExpectedFailure(ex)) throw;
                error = "无法保存开机启动设置：" + ex.Message;
                return false;
            }
        }

        private static bool PointsToCurrentExecutable(string command)
        {
            if (String.IsNullOrWhiteSpace(command)) return false;
            string candidate = command.Trim();
            if (candidate[0] == '"')
            {
                int closingQuote = candidate.IndexOf('"', 1);
                if (closingQuote < 0) return false;
                // Only a space/end may follow a quoted executable; reject malformed concatenation.
                if (closingQuote + 1 < candidate.Length && !Char.IsWhiteSpace(candidate[closingQuote + 1]))
                    return false;
                candidate = candidate.Substring(1, closingQuote - 1);
            }
            // For legacy unquoted values, accept an exact executable path only. Ambiguous
            // paths/arguments must never cause removal of another program's startup entry.
            candidate = Environment.ExpandEnvironmentVariables(candidate);
            return String.Equals(Path.GetFullPath(candidate),
                Path.GetFullPath(Assembly.GetExecutingAssembly().Location), StringComparison.OrdinalIgnoreCase);
        }

        private static bool ExpectedFailure(Exception ex)
        {
            return ex is UnauthorizedAccessException || ex is System.Security.SecurityException ||
                ex is IOException || ex is ArgumentException || ex is NotSupportedException;
        }
    }
}
