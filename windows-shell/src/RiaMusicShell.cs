using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace RiaMusicShell
{
    internal static class Program
    {
        internal const string AppHost = "riamusic.local";
        internal const string AppUrl = "https://riamusic.local/index.html";
        internal const string LibHostPrefix = "lib";
        internal const string RecordingsHost = "recordings.riamusic.local";

        [STAThread]
        static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new MainForm());
        }

        internal static string AppFolder()
        {
            try
            {
                var baseDir = AppDomain.CurrentDomain.BaseDirectory;
                var candidate = Path.Combine(baseDir, "app");
                if (Directory.Exists(candidate)) return candidate;
                // dev fallback: when running from src/bin/... or tools
                var dev = Path.GetFullPath(Path.Combine(baseDir, "..", "..", "..", "app"));
                if (Directory.Exists(dev)) return dev;
                dev = Path.GetFullPath(Path.Combine(baseDir, "..", "..", "..", "..", "app"));
                if (Directory.Exists(dev)) return dev;
            }
            catch { }
            return Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "app");
        }

        internal static string UserDataRoot()
        {
            var dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "RiaMusic", "data");
            try { Directory.CreateDirectory(dir); } catch { }
            return dir;
        }

        internal static string SafeUserDataPath(string relative)
        {
            var rel = (relative ?? "").Replace('/', '\\');
            while (rel.StartsWith("\\")) rel = rel.Substring(1);
            var root = Path.GetFullPath(UserDataRoot()).TrimEnd('\\') + "\\";
            var full = Path.GetFullPath(Path.Combine(root, rel));
            if (!full.StartsWith(root, StringComparison.OrdinalIgnoreCase) && !string.Equals(full.TrimEnd('\\'), root.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase))
                return null;
            return full;
        }

        internal static string ConfigPath()
        {
            var dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "RiaMusic");
            try { Directory.CreateDirectory(dir); } catch { }
            return Path.Combine(dir, "windows-shell.json");
        }

        internal static string JsonEscape(string s)
        {
            if (s == null) return "";
            var sb = new StringBuilder(s.Length + 8);
            foreach (var c in s)
            {
                switch (c)
                {
                    case '\\': sb.Append("\\\\"); break;
                    case '"': sb.Append("\\\""); break;
                    case '\n': sb.Append("\\n"); break;
                    case '\r': sb.Append("\\r"); break;
                    case '\t': sb.Append("\\t"); break;
                    default:
                        if (c < 32) sb.AppendFormat("\\u{0:x4}", (int)c);
                        else sb.Append(c);
                        break;
                }
            }
            return sb.ToString();
        }

        internal static string JsonQuote(string s) { return "\"" + JsonEscape(s ?? "") + "\""; }
    }

    public class ShellConfig
    {
        public List<string> LibraryFolders = new List<string>();
    }

    public class MainForm : Form
    {
        private WebView2 webView;
        private ShellConfig config;
        private readonly Dictionary<string, string> mappedFolders = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        internal string lastPickedFolder = null;

        public MainForm()
        {
            Text = "RiaMusic";
            Width = 1200;
            Height = 800;
            StartPosition = FormStartPosition.CenterScreen;
            config = LoadConfig();

            webView = new WebView2();
            webView.Dock = DockStyle.Fill;
            Controls.Add(webView);
            Load += async delegate(object sender, EventArgs e) { await InitAsync(); };
        }

        private async Task InitAsync()
        {
            try
            {
                var userData = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "RiaMusic", "WebView2");
                try { Directory.CreateDirectory(userData); } catch { }
                var env = await CoreWebView2Environment.CreateAsync(null, userData, null);
                await webView.EnsureCoreWebView2Async(env);

                var core = webView.CoreWebView2;
                var appFolder = Program.AppFolder();
                if (Directory.Exists(appFolder))
                {
                    core.SetVirtualHostNameToFolderMapping(Program.AppHost, appFolder, CoreWebView2HostResourceAccessKind.Allow);
                }
                try
                {
                    var recDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads", "RiaMusic");
                    Directory.CreateDirectory(recDir);
                    core.SetVirtualHostNameToFolderMapping(Program.RecordingsHost, recDir, CoreWebView2HostResourceAccessKind.Allow);
                }
                catch { }
                RemapLibraryFolders(core);

                core.Settings.IsStatusBarEnabled = false;
                core.Settings.AreDefaultContextMenusEnabled = true;
                core.Settings.IsWebMessageEnabled = true;

                core.AddHostObjectToScript("riaNative", new RiaNativeHost(this));
                await core.AddScriptToExecuteOnDocumentCreatedAsync(BridgeShimScript());

                core.PermissionRequested += delegate(object s, CoreWebView2PermissionRequestedEventArgs e)
                {
                    var uri = e.Uri ?? "";
                    if (uri.StartsWith("https://" + Program.AppHost, StringComparison.OrdinalIgnoreCase) ||
                        uri.StartsWith("https://" + Program.LibHostPrefix + ".", StringComparison.OrdinalIgnoreCase))
                    {
                        if (e.PermissionKind == CoreWebView2PermissionKind.Geolocation ||
                            e.PermissionKind == CoreWebView2PermissionKind.Microphone ||
                            e.PermissionKind == CoreWebView2PermissionKind.Camera)
                        {
                            e.State = CoreWebView2PermissionState.Allow;
                        }
                    }
                };

                webView.Source = new Uri(Program.AppUrl);
            }
            catch (Exception ex)
            {
                MessageBox.Show(this,
                    "WebView2 gagal diinisialisasi. Pastikan Microsoft Edge WebView2 Runtime terpasang.\n\n" + ex.Message,
                    "RiaMusic", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

        private void RemapLibraryFolders(CoreWebView2 core)
        {
            mappedFolders.Clear();
            int i = 0;
            foreach (var folder in config.LibraryFolders.Where(Directory.Exists).Distinct(StringComparer.OrdinalIgnoreCase))
            {
                var host = Program.LibHostPrefix + i + ".riamusic.local";
                try
                {
                    core.SetVirtualHostNameToFolderMapping(host, folder, CoreWebView2HostResourceAccessKind.Allow);
                    mappedFolders[folder] = host;
                    i++;
                }
                catch { }
            }
        }

        internal string PickLibraryFolder()
        {
            string selected = null;
            var dlg = new FolderBrowserDialog();
            dlg.Description = "Pilih folder musik/video untuk library RiaMusic";
            dlg.ShowNewFolderButton = false;
            try
            {
                if (dlg.ShowDialog(this) == DialogResult.OK) selected = dlg.SelectedPath;
            }
            finally { dlg.Dispose(); }

            if (string.IsNullOrWhiteSpace(selected)) return null;
            if (!config.LibraryFolders.Any(f => string.Equals(f, selected, StringComparison.OrdinalIgnoreCase)))
                config.LibraryFolders.Add(selected);
            SaveConfig();
            if (webView != null && webView.CoreWebView2 != null) RemapLibraryFolders(webView.CoreWebView2);
            return selected;
        }

        internal string ScanPickedLibraryJson(string kind)
        {
            var folder = lastPickedFolder;
            if (string.IsNullOrWhiteSpace(folder) || !Directory.Exists(folder)) return ScanLibraryJson(kind);
            return ScanLibraryJsonForFolders(kind, new List<string> { folder });
        }

        internal string ScanLibraryJson(string kind)
        {
            return ScanLibraryJsonForFolders(kind, config.LibraryFolders.Where(Directory.Exists).ToList());
        }

        internal string ScanLibraryJsonForFolders(string kind, List<string> folders)
        {
            var extsAudio = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { ".mp3", ".m4a", ".aac", ".wav", ".ogg", ".oga", ".flac", ".opus" };
            var extsVideo = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { ".mp4", ".webm", ".ogv", ".mov", ".mkv" };
            var exts = kind == "video" ? extsVideo : extsAudio;
            var items = new StringBuilder();
            items.Append("[");
            bool first = true;
            foreach (var folder in folders)
            {
                string host;
                if (!mappedFolders.TryGetValue(folder, out host)) continue;
                IEnumerable<string> files = Enumerable.Empty<string>();
                try { files = Directory.EnumerateFiles(folder, "*.*", SearchOption.AllDirectories); } catch { files = Enumerable.Empty<string>(); }
                foreach (var file in files)
                {
                    try
                    {
                        var ext = Path.GetExtension(file);
                        if (!exts.Contains(ext)) continue;
                        long size = 0; try { size = new FileInfo(file).Length; } catch { }
                        var name = Path.GetFileName(file);
                        var title = Path.GetFileNameWithoutExtension(file);
                        var rel = GetRelativePathCompat(folder, file).Replace('\\', '/');
                        var url = "https://" + host + "/" + EncodePath(rel);
                        if (!first) items.Append(",");
                        first = false;
                        items.Append("{");
                        items.Append("\"id\":").Append(Program.JsonQuote("win:" + file)).Append(",");
                        items.Append("\"uri\":").Append(Program.JsonQuote(url)).Append(",");
                        items.Append("\"name\":").Append(Program.JsonQuote(name)).Append(",");
                        items.Append("\"title\":").Append(Program.JsonQuote(title)).Append(",");
                        items.Append("\"type\":").Append(Program.JsonQuote(kind == "video" ? "video/*" : "audio/*")).Append(",");
                        items.Append("\"size\":").Append(size.ToString()).Append(",");
                        items.Append("\"path\":").Append(Program.JsonQuote(file)).Append(",");
                        items.Append("\"relativePath\":").Append(Program.JsonQuote(rel));
                        items.Append("}");
                    }
                    catch { }
                }
            }
            items.Append("]");
            var granted = config.LibraryFolders.Count > 0 ? "true" : "false";
            return "{\"supported\":true,\"granted\":" + granted + ",\"items\":" + items.ToString() + "}";
        }

        internal string LibraryStatusJson()
        {
            var granted = config.LibraryFolders.Count > 0 ? "true" : "false";
            return "{\"granted\":" + granted + "}";
        }

        internal string UserDataReadJson(string path)
        {
            try
            {
                var full = Program.SafeUserDataPath(path);
                if (full == null) return "{\"ok\":false,\"error\":\"invalid path\"}";
                if (!File.Exists(full)) return "{\"ok\":false,\"error\":\"not found\"}";
                var content = File.ReadAllText(full, Encoding.UTF8);
                return "{\"ok\":true,\"path\":" + Program.JsonQuote(path) + ",\"content\":" + Program.JsonQuote(content) + "}";
            }
            catch (Exception e) { return "{\"ok\":false,\"error\":" + Program.JsonQuote(e.Message) + "}"; }
        }

        internal string UserDataWriteJson(string path, string content)
        {
            try
            {
                var full = Program.SafeUserDataPath(path);
                if (full == null) return "{\"ok\":false,\"error\":\"invalid path\"}";
                var dir = Path.GetDirectoryName(full);
                if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
                File.WriteAllText(full, content ?? "", new UTF8Encoding(false));
                return "{\"ok\":true,\"path\":" + Program.JsonQuote(path) + "}";
            }
            catch (Exception e) { return "{\"ok\":false,\"error\":" + Program.JsonQuote(e.Message) + "}"; }
        }

        internal string UserDataListJson(string path)
        {
            try
            {
                var rel = (path ?? "").Replace('/', '\\').Trim('\\');
                var full = Program.SafeUserDataPath(rel);
                if (full == null) return "{\"ok\":false,\"error\":\"invalid path\",\"files\":[],\"dirs\":[]}";
                if (!Directory.Exists(full)) return "{\"ok\":true,\"files\":[],\"dirs\":[]}";
                var files = Directory.GetFiles(full).Select(f => Program.JsonQuote(Path.GetFileName(f)));
                var dirs = Directory.GetDirectories(full).Select(d => Program.JsonQuote(Path.GetFileName(d)));
                return "{\"ok\":true,\"files\":[" + string.Join(",", files.ToArray()) + "],\"dirs\":[" + string.Join(",", dirs.ToArray()) + "]}";
            }
            catch (Exception e) { return "{\"ok\":false,\"error\":" + Program.JsonQuote(e.Message) + ",\"files\":[],\"dirs\":[]}"; }
        }

        internal string UserDataDeleteJson(string path)
        {
            try
            {
                var full = Program.SafeUserDataPath(path);
                if (full == null) return "{\"ok\":false,\"error\":\"invalid path\"}";
                if (File.Exists(full)) File.Delete(full);
                else if (Directory.Exists(full)) Directory.Delete(full, true);
                return "{\"ok\":true}";
            }
            catch (Exception e) { return "{\"ok\":false,\"error\":" + Program.JsonQuote(e.Message) + "}"; }
        }

        internal string SaveRecordingJson(string name, string dataUrl)
        {
            try
            {
                var safeName = Path.GetFileName((name ?? "RiaMusic-recording.webm").Trim());
                if (string.IsNullOrEmpty(safeName)) safeName = "RiaMusic-recording.webm";
                var data = dataUrl ?? "";
                var comma = data.IndexOf(',');
                var b64 = comma >= 0 ? data.Substring(comma + 1) : data;
                var bytes = Convert.FromBase64String(b64);
                var downloads = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads", "RiaMusic");
                try { Directory.CreateDirectory(downloads); } catch { }
                var full = Path.Combine(downloads, safeName);
                File.WriteAllBytes(full, bytes);
                var playable = "https://" + Program.RecordingsHost + "/" + Uri.EscapeDataString(safeName);
                return "{\"ok\":true,\"path\":" + Program.JsonQuote(full) + ",\"playableUri\":" + Program.JsonQuote(playable) + ",\"name\":" + Program.JsonQuote(safeName) + "}";
            }
            catch (Exception e) { return "{\"ok\":false,\"error\":" + Program.JsonQuote(e.Message) + "}"; }
        }

        private static string GetRelativePathCompat(string basePath, string path)
        {
            try
            {
                var baseFull = Path.GetFullPath(basePath).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar) + Path.DirectorySeparatorChar;
                var pathFull = Path.GetFullPath(path);
                var baseUri = new Uri(baseFull);
                var pathUri = new Uri(pathFull);
                var rel = Uri.UnescapeDataString(baseUri.MakeRelativeUri(pathUri).ToString());
                return rel.Replace('/', Path.DirectorySeparatorChar);
            }
            catch { return Path.GetFileName(path); }
        }

        private static string EncodePath(string rel)
        {
            var parts = rel.Split(new[] { '/' }, StringSplitOptions.None);
            for (int i = 0; i < parts.Length; i++) parts[i] = Uri.EscapeDataString(parts[i]);
            return string.Join("/", parts);
        }

        private ShellConfig LoadConfig()
        {
            try
            {
                var p = Program.ConfigPath();
                if (File.Exists(p))
                {
                    var text = File.ReadAllText(p);
                    var cfg = new ShellConfig();
                    foreach (Match m in Regex.Matches(text, "\"([^\"]+)\""))
                    {
                        var v = m.Groups[1].Value.Replace("\\\\", "\\");
                        if (v.Contains(":\\") || v.StartsWith("\\\\"))
                        {
                            if (!cfg.LibraryFolders.Contains(v, StringComparer.OrdinalIgnoreCase)) cfg.LibraryFolders.Add(v);
                        }
                    }
                    return cfg;
                }
            }
            catch { }
            return new ShellConfig();
        }

        private void SaveConfig()
        {
            try
            {
                var sb = new StringBuilder();
                sb.Append("{\"LibraryFolders\":[");
                for (int i = 0; i < config.LibraryFolders.Count; i++)
                {
                    if (i > 0) sb.Append(",");
                    sb.Append(Program.JsonQuote(config.LibraryFolders[i]));
                }
                sb.Append("]}");
                File.WriteAllText(Program.ConfigPath(), sb.ToString());
            }
            catch { }
        }

        private static string BridgeShimScript()
        {
            return @"
(() => {
  if (window.RiaBridge) return;
  const host = () => (window.chrome && window.chrome.webview && window.chrome.webview.hostObjects) ? window.chrome.webview.hostObjects.riaNative : null;
  const call = async (name, ...args) => {
    const h = host(); if (!h || !h[name]) return null;
    try {
      const v = await h[name].apply(h, args);
      if (typeof v === 'string') { try { return JSON.parse(v); } catch { return v; } }
      return v;
    } catch (e) { return null; }
  };
  window.RiaBridge = {
    platform: () => 'windows',
    appVersion: () => '1.0.0',
    capabilities: () => ({ native: true, platform: 'windows', scanMedia: true, pickAudio: false, pickVideo: false, pickFolder: true, persistUri: true, userData: true }),
    getMediaPermissionStatus: async () => (await call('LibraryStatus')) || { granted: false },
    requestMediaPermission: async (kind) => { const picked = await call('PickLibraryFolder'); return { granted: !!picked, kind: kind||'audio', folder: picked || null }; },
    scanMedia: async (kind) => (await call('ScanLibrary', kind || 'audio')) || { supported: true, granted: false, items: [] },
    pickFolder: async (kind) => {
      const picked = await call('PickLibraryFolder');
      if (!picked) return null;
      const want = kind || 'audio';
      if (want === 'media') {
        const a = await call('ScanPickedLibrary', 'audio');
        const v = await call('ScanPickedLibrary', 'video');
        const items = [ ...((a && a.items) || []), ...((v && v.items) || []) ];
        return { files: items, items, name: picked };
      }
      const scan = await call('ScanPickedLibrary', want);
      return { files: (scan && scan.items) || [], items: (scan && scan.items) || [], name: picked };
    },
    resolvePlayableUri: (uri) => uri,
    saveRecording: async (name, data) => (await call('SaveRecording', name || '', data || '')) || null,
    userDataRead: async (path) => (await call('UserDataRead', path || '')) || { ok: false, error: 'unavailable' },
    userDataWrite: async (path, content) => (await call('UserDataWrite', path || '', content == null ? '' : String(content))) || { ok: false, error: 'unavailable' },
    userDataList: async (path) => (await call('UserDataList', path || '')) || { ok: false, files: [], dirs: [] },
    userDataDelete: async (path) => (await call('UserDataDelete', path || '')) || { ok: false, error: 'unavailable' }
  };
  window.dispatchEvent(new CustomEvent('ria-bridge-ready', { detail: { platform: 'windows' } }));
})();
";
        }
    }

    [System.Runtime.InteropServices.ClassInterface(System.Runtime.InteropServices.ClassInterfaceType.AutoDual)]
    [System.Runtime.InteropServices.ComVisible(true)]
    public class RiaNativeHost
    {
        private readonly MainForm form;
        public RiaNativeHost(MainForm form) { this.form = form; }

        public string PickLibraryFolder()
        {
            string result = null;
            if (form.InvokeRequired)
                form.Invoke(new Action(delegate { result = form.PickLibraryFolder(); }));
            else
                result = form.PickLibraryFolder();
            return result == null ? "null" : Program.JsonQuote(result);
        }

        public string LibraryStatus()
        {
            string result = null;
            if (form.InvokeRequired)
                form.Invoke(new Action(delegate { result = form.LibraryStatusJson(); }));
            else
                result = form.LibraryStatusJson();
            return result;
        }

        public string ScanLibrary(string kind)
        {
            string result = null;
            if (form.InvokeRequired)
                form.Invoke(new Action(delegate { result = form.ScanLibraryJson(kind ?? "audio"); }));
            else
                result = form.ScanLibraryJson(kind ?? "audio");
            return result;
        }

        public string UserDataRead(string path)
        {
            string result = null;
            if (form.InvokeRequired)
                form.Invoke(new Action(delegate { result = form.UserDataReadJson(path ?? ""); }));
            else
                result = form.UserDataReadJson(path ?? "");
            return result;
        }

        public string UserDataWrite(string path, string content)
        {
            string result = null;
            if (form.InvokeRequired)
                form.Invoke(new Action(delegate { result = form.UserDataWriteJson(path ?? "", content ?? ""); }));
            else
                result = form.UserDataWriteJson(path ?? "", content ?? "");
            return result;
        }

        public string UserDataList(string path)
        {
            string result = null;
            if (form.InvokeRequired)
                form.Invoke(new Action(delegate { result = form.UserDataListJson(path ?? ""); }));
            else
                result = form.UserDataListJson(path ?? "");
            return result;
        }

        public string UserDataDelete(string path)
        {
            string result = null;
            if (form.InvokeRequired)
                form.Invoke(new Action(delegate { result = form.UserDataDeleteJson(path ?? ""); }));
            else
                result = form.UserDataDeleteJson(path ?? "");
            return result;
        }

        public string SaveRecording(string name, string data)
        {
            string result = null;
            if (form.InvokeRequired)
                form.Invoke(new Action(delegate { result = form.SaveRecordingJson(name ?? "", data ?? ""); }));
            else
                result = form.SaveRecordingJson(name ?? "", data ?? "");
            return result;
        }
    }
}
