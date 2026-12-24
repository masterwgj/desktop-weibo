using System.IO;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Documents;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Shapes;
using Path = System.Windows.Shapes.Path;

namespace DesktopWeibo;

public static class Icons
{
    public const string Home = "M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z";
    public const string Search = "M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z";
    public const string Bell = "M12 22c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2zm6-6v-5c0-3.07-1.63-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.64 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z";
    public const string Comment = "M21.99 4c0-1.1-.89-2-1.99-2H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h14l4 4-.01-18z";
    public const string Repost = "M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z";
    public const string Heart = "M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z";
    public const string Star = "M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z";
    public const string Bookmark = "M17 3H7c-1.1 0-1.99.9-1.99 2L5 21l7-3 7 3V5c0-1.1-.9-2-2-2z";
    public const string Edit = "M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34a.9959.9959 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z";
    public const string Settings = "M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.488.488 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z";
    public const string Info = "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z";
    public const string Plus = "M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z";
    public const string Close = "M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z";
    public const string Min = "M4 11h16v2H4z";
    public const string Max = "M4 4h16v16H4V4zm2 2v12h12V6H6z";
    public const string Refresh = "M17.65 6.35A7.958 7.958 0 0 0 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08A5.99 5.99 0 0 1 12 18c-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z";
    public const string Person = "M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z";
    public const string More = "M6 10c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm12 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm-6 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z";
    public const string Fire = "M13.5.67s.74 2.65.74 4.8c0 2.06-1.35 3.73-3.41 3.73-2.07 0-3.63-1.67-3.63-3.73l.03-.36C5.21 7.51 4 10.62 4 14c0 4.42 3.58 8 8 8s8-3.58 8-8C20 8.61 17.41 3.8 13.5.67zM11.71 19c-1.78 0-3.22-1.4-3.22-3.14 0-1.62 1.05-2.76 2.81-3.12 1.77-.36 3.6-1.21 4.62-2.58.39 1.29.59 2.65.59 4.04 0 2.65-2.15 4.8-4.8 4.8z";
    public const string Send = "M2.01 21L23 12 2.01 3 2 10l15 2-15 2z";
    public const string Image = "M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z";
    public const string Clock = "M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z";
    public const string Calendar = "M17 12h-5v5h5v-5zM16 1v2H8V1H6v2H5c-1.11 0-1.99.9-1.99 2L3 19c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2h-1V1h-2zm3 18H5V8h14v11z";
    public const string Check = "M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z";
    public const string Down = "M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41z";
    public const string Up = "M7.41 15.41L12 10.83l4.59 4.58L18 14l-6-6-6 6z";
    public const string Logout = "M17 7l-1.41 1.41L18.17 11H8v2h10.17l-2.58 2.59L17 17l5-5zM4 5h8V3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h8v-2H4V5z";
    public const string Palette = "M12 3a9 9 0 0 0 0 18c.83 0 1.5-.67 1.5-1.5 0-.39-.15-.74-.39-1.01-.23-.26-.38-.61-.38-.99 0-.83.67-1.5 1.5-1.5H16c2.76 0 5-2.24 5-5 0-4.42-4.03-8-9-8zm-5.5 9c-.83 0-1.5-.67-1.5-1.5S5.67 9 6.5 9 8 9.67 8 10.5 7.33 12 6.5 12zm3-4C8.67 8 8 7.33 8 6.5S8.67 5 9.5 5s1.5.67 1.5 1.5S10.33 8 9.5 8zm5 0c-.83 0-1.5-.67-1.5-1.5S13.67 5 14.5 5s1.5.67 1.5 1.5S15.33 8 14.5 8zm3 4c-.83 0-1.5-.67-1.5-1.5S16.67 9 17.5 9s1.5.67 1.5 1.5-.67 1.5-1.5 1.5z";
    public const string Link = "M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1zM8 13h8v-2H8v2zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4c2.76 0 5-2.24 5-5s-2.24-5-5-5z";
    public const string Book = "M18 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zM6 4h5v8l-2.5-1.5L6 12V4z";
    public const string Eye = "M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z";
    public const string People = "M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z";
    public const string Trash = "M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z";
    public const string Ai = "M19 9l1.25-2.75L23 5l-2.75-1.25L19 1l-1.25 2.75L15 5l2.75 1.25L19 9zm-7.5 1.25L9 5 6.5 10.25 1.25 12.5 6.5 14.75 9 20l2.5-5.25 5.25-1.5-5.25-3zM19 14l-1.25 2.75L15 18l2.75 1.25L19 22l1.25-2.75L23 18l-2.75-1.25L19 14z";

    public static FrameworkElement Make(string data, double size = 18, string brushKey = "TextSecondary")
    {
        var path = new Path
        {
            Data = Geometry.Parse(data),
            Stretch = Stretch.Uniform,
            Width = size,
            Height = size,
            HorizontalAlignment = HorizontalAlignment.Center,
            VerticalAlignment = VerticalAlignment.Center,
        };
        path.SetResourceReference(Shape.FillProperty, brushKey);
        return new Viewbox { Width = size, Height = size, Child = path, Stretch = Stretch.Uniform };
    }
}

public static class Ui
{
    public const string FontName = "Microsoft YaHei UI";

    public static object Res(string key) => Application.Current.Resources[key];
    public static Brush BrushOf(string key) => (Brush)Application.Current.Resources[key];

    public static void Bind(FrameworkElement el, DependencyProperty dp, string key) => el.SetResourceReference(dp, key);

    public static TextBlock Text(string text, double size = 13, string colorKey = "TextPrimary", bool bold = false,
        bool wrap = true, double lineHeight = 0, bool trim = false)
    {
        var tb = new TextBlock
        {
            Text = text ?? "",
            FontFamily = new FontFamily(FontName),
            FontSize = size,
            FontWeight = bold ? FontWeights.SemiBold : FontWeights.Normal,
            TextWrapping = wrap ? TextWrapping.Wrap : TextWrapping.NoWrap,
            VerticalAlignment = VerticalAlignment.Center,
            TextTrimming = trim ? TextTrimming.CharacterEllipsis : TextTrimming.None,
        };
        if (lineHeight > 0) tb.LineHeight = lineHeight;
        tb.SetResourceReference(TextBlock.ForegroundProperty, colorKey);
        return tb;
    }

    public static StackPanel Row(double gap = 8, params FrameworkElement[] children)
    {
        var sp = new StackPanel { Orientation = Orientation.Horizontal, VerticalAlignment = VerticalAlignment.Center };
        foreach (var c in children)
        {
            if (c == null) continue;
            if (sp.Children.Count > 0 && gap > 0) c.Margin = new Thickness(c.Margin.Left > 0 ? c.Margin.Left : gap, c.Margin.Top, c.Margin.Right, c.Margin.Bottom);
            sp.Children.Add(c);
        }
        return sp;
    }

    public static StackPanel Col(double gap = 8, params FrameworkElement[] children)
    {
        var sp = new StackPanel { Orientation = Orientation.Vertical };
        foreach (var c in children)
        {
            if (c == null) continue;
            if (sp.Children.Count > 0 && gap > 0) c.Margin = new Thickness(c.Margin.Left, c.Margin.Top + gap, c.Margin.Right, c.Margin.Bottom);
            sp.Children.Add(c);
        }
        return sp;
    }

    public static FrameworkElement IconText(string icon, string text, string colorKey = "TextSecondary", double iconSize = 15, double fontSize = 13, bool bold = false)
    {
        var ic = Icons.Make(icon, iconSize, colorKey);
        ic.Margin = new Thickness(0, 0, 6, 0);
        var tb = Text(text, fontSize, colorKey, bold, wrap: false);
        return Row(0, ic, tb);
    }

    public static Border Card(UIElement child, Thickness pad, double radius = 16, string bgKey = "CardBg", string borderKey = "CardBorder")
    {
        var b = new Border { CornerRadius = new CornerRadius(radius), Padding = pad, Child = child, BorderThickness = new Thickness(1) };
        b.SetResourceReference(Border.BackgroundProperty, bgKey);
        b.SetResourceReference(Border.BorderBrushProperty, borderKey);
        return b;
    }

    public static Button Button(string text, bool primary = false, string icon = null, Action click = null,
        double fontSize = 13.5, double height = 36, double padH = 14, string bgKey = null, string fgKey = null)
    {
        var btn = new Button
        {
            Style = (Style)Res(primary ? "PrimaryButton" : "SoftButton"),
            Height = height,
            Padding = new Thickness(padH, 0, padH, 0),
            FontFamily = new FontFamily(FontName),
            FontSize = fontSize,
            VerticalContentAlignment = VerticalAlignment.Center,
            HorizontalContentAlignment = HorizontalAlignment.Center,
        };
        if (bgKey != null) btn.SetResourceReference(Control.BackgroundProperty, bgKey);
        if (fgKey != null) btn.SetResourceReference(Control.ForegroundProperty, fgKey);
        FrameworkElement content;
        string fgToken = fgKey ?? (primary || bgKey != null ? "White" : "TextPrimary");
        if (icon != null)
        {
            var ic = Icons.Make(icon, 14, primary || bgKey != null ? "White" : "AccentText");
            if (fgKey != null) ic.SetResourceReference(Shape.FillProperty, fgKey);
            if (primary || bgKey != null) { var p = FindPath(ic); p?.SetResourceReference(Shape.FillProperty, "White"); }
            ic.Margin = new Thickness(0, 0, 6, 0);
            content = Row(0, ic, new TextBlock { Text = text, VerticalAlignment = VerticalAlignment.Center });
            if (!primary && bgKey == null) { var p = FindPath(ic); p?.SetResourceReference(Shape.FillProperty, "AccentText"); }
        }
        else content = new TextBlock { Text = text, VerticalAlignment = VerticalAlignment.Center };
        btn.Content = content;
        if (fgKey != null) btn.SetResourceReference(Control.ForegroundProperty, fgKey);
        if (click != null) btn.Click += (_, _) => { try { click(); } catch (Exception ex) { MessageBox.Show(ex.Message); } };
        return btn;
    }

    private static Path FindPath(FrameworkElement root)
    {
        if (root is Path p) return p;
        if (root is Viewbox vb) return vb.Child as Path;
        return null;
    }

    public static Button IconButton(string icon, string tip, Action click, double w = 32, double h = 32, double iconSize = 16,
        string fgKey = "TextSecondary", string styleKey = "IconButton")
    {
        var btn = new Button
        {
            Style = (Style)Res(styleKey),
            Width = w, Height = h, ToolTip = tip,
            Content = Icons.Make(icon, iconSize, fgKey),
        };
        if (click != null) btn.Click += (_, _) => { try { click(); } catch (Exception ex) { MessageBox.Show(ex.Message); } };
        return btn;
    }

    public static void SetIconColor(Button btn, string key)
    {
        if (btn.Content is FrameworkElement fe)
        {
            foreach (var p in FindAllPaths(fe)) p.SetResourceReference(Shape.FillProperty, key);
        }
    }

    private static IEnumerable<Path> FindAllPaths(DependencyObject root)
    {
        if (root is Path p) yield return p;
        if (root is Viewbox vb && vb.Child != null) foreach (var x in FindAllPaths(vb.Child)) yield return x;
        if (root is Panel pan) foreach (var c in pan.Children) if (c is DependencyObject d) foreach (var x in FindAllPaths(d)) yield return x;
        if (root is ContentControl cc && cc.Content is DependencyObject cd) foreach (var x in FindAllPaths(cd)) yield return x;
        if (root is Decorator dec && dec.Child is DependencyObject dd) foreach (var x in FindAllPaths(dd)) yield return x;
        if (root is Border b && b.Child is DependencyObject bd) foreach (var x in FindAllPaths(bd)) yield return x;
    }

    public static Border Pill(string text, string bgKey, string fgKey, double fontSize = 10.5, double padH = 6, double padV = 1.5)
    {
        var b = new Border
        {
            CornerRadius = new CornerRadius(6),
            Padding = new Thickness(padH, padV, padH, padV),
            VerticalAlignment = VerticalAlignment.Center,
            Child = new TextBlock { Text = text, FontSize = fontSize, FontFamily = new FontFamily(FontName), FontWeight = FontWeights.SemiBold },
        };
        b.SetResourceReference(Border.BackgroundProperty, bgKey);
        ((TextBlock)b.Child).SetResourceReference(TextBlock.ForegroundProperty, fgKey);
        return b;
    }

    public static Image Image(string absPath, Stretch stretch = Stretch.UniformToFill, double decodeWidth = 0)
    {
        var img = new Image { Stretch = stretch, Source = LoadBitmap(absPath, (int)decodeWidth) };
        RenderOptions.SetBitmapScalingMode(img, BitmapScalingMode.HighQuality);
        return img;
    }

    private static readonly Dictionary<string, BitmapImage> ImgCache = new();
    private static readonly HttpClient ImgHttp = CreateImgHttp();
    private static HttpClient CreateImgHttp()
    {
        var h = new HttpClient { Timeout = TimeSpan.FromSeconds(12) };
        h.DefaultRequestHeaders.UserAgent.ParseAdd("Mozilla/5.0 DesktopWeibo/3.2");
        return h;
    }

    /// <summary>真实微博的头像/配图是 URL：下载到本机缓存后按本地文件加载（失败返回 null，用占位图）。</summary>
    private static string RemoteToLocal(string url)
    {
        try
        {
            string dir = System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "DesktopWeiboCSharp", "imgcache");
            Directory.CreateDirectory(dir);
            string hash = Convert.ToHexString(SHA1.HashData(Encoding.UTF8.GetBytes(url))).ToLowerInvariant();
            if (url.StartsWith("data:image/", StringComparison.OrdinalIgnoreCase))
            {
                int comma = url.IndexOf(',');
                if (comma < 0) return null;
                string mime = url.Substring(5, Math.Max(0, url.IndexOf(';') - 5)).ToLowerInvariant();
                string dext = mime.Contains("png") ? ".png" : mime.Contains("gif") ? ".gif" : mime.Contains("webp") ? ".webp" : ".jpg";
                string df = System.IO.Path.Combine(dir, hash + dext);
                if (File.Exists(df) && new FileInfo(df).Length > 0) return df;
                byte[] db = Convert.FromBase64String(url.Substring(comma + 1));
                if (db.Length == 0) return null;
                string dtmp = df + ".tmp";
                File.WriteAllBytes(dtmp, db);
                File.Move(dtmp, df, overwrite: true);
                return df;
            }
            string ext = ".jpg";
            try
            {
                string p = new Uri(url).AbsolutePath;
                string e = System.IO.Path.GetExtension(p).ToLowerInvariant();
                if (e is ".jpg" or ".jpeg" or ".png" or ".gif" or ".webp" or ".bmp") ext = e;
            }
            catch { }
            string file = System.IO.Path.Combine(dir, hash + ext);
            if (File.Exists(file) && new FileInfo(file).Length > 0) return file;
            byte[] bytes = ImgHttp.GetByteArrayAsync(url).GetAwaiter().GetResult();
            if (bytes == null || bytes.Length == 0) return null;
            string tmp = file + ".tmp";
            File.WriteAllBytes(tmp, bytes);
            File.Move(tmp, file, overwrite: true);
            return file;
        }
        catch { return null; }
    }

    public static BitmapImage LoadBitmap(string absPath, int decodeWidth = 0)
    {
        if (string.IsNullOrEmpty(absPath)) return null;
        string localPath = absPath;
        if (absPath.StartsWith("http://", StringComparison.OrdinalIgnoreCase) || absPath.StartsWith("https://", StringComparison.OrdinalIgnoreCase) || absPath.StartsWith("data:image/", StringComparison.OrdinalIgnoreCase))
        {
            localPath = RemoteToLocal(absPath);
            if (string.IsNullOrEmpty(localPath)) return null;
        }
        if (!File.Exists(localPath)) return null;
        string key = localPath + "|" + decodeWidth;
        if (ImgCache.TryGetValue(key, out var cached)) return cached;
        try
        {
            var bmp = new BitmapImage();
            bmp.BeginInit();
            bmp.CacheOption = BitmapCacheOption.OnLoad;
            bmp.CreateOptions = BitmapCreateOptions.IgnoreImageCache;
            bmp.UriSource = new Uri(localPath, UriKind.Absolute);
            if (decodeWidth > 0) bmp.DecodePixelWidth = decodeWidth;
            bmp.EndInit();
            bmp.Freeze();
            if (ImgCache.Count > 200) ImgCache.Clear();
            ImgCache[key] = bmp;
            return bmp;
        }
        catch { return null; }
    }

    /// <summary>修正图片圆角：用 Border + ImageBrush 填充。</summary>
    public static Border RoundImage(string absPath, double radius = 12, double fixedW = 0, double fixedH = 0, Stretch stretch = Stretch.UniformToFill)
    {
        var bmp = LoadBitmap(absPath);
        var br = new ImageBrush(bmp) { Stretch = stretch, AlignmentX = AlignmentX.Center, AlignmentY = AlignmentY.Center };
        var b = new Border { CornerRadius = new CornerRadius(radius), Background = Brushes.Transparent, ClipToBounds = true };
        if (fixedW > 0) b.Width = fixedW;
        if (fixedH > 0) b.Height = fixedH;
        if (bmp != null) b.Background = br;
        b.SetResourceReference(Border.BackgroundProperty, "InputBg");
        if (bmp != null) b.Background = br;
        return b;
    }

    public static Border Avatar(string absPath, double size, string bgKey = "InputBg")
    {
        var bmp = LoadBitmap(absPath);
        var b = new Border
        {
            Width = size, Height = size, CornerRadius = new CornerRadius(size / 2),
            Background = bmp != null ? new ImageBrush(bmp) { Stretch = Stretch.UniformToFill } : (Brush)Res("InputBg"),
            ClipToBounds = true,
        };
        return b;
    }

    public static void MakeClickable(FrameworkElement el, Action click, bool hand = true)
    {
        if (hand) el.Cursor = Cursors.Hand;
        el.MouseLeftButtonUp += (_, e) => { try { click(); } catch (Exception ex) { MessageBox.Show(ex.Message); } e.Handled = true; };
    }

    /// <summary>把正文渲染成带高亮 #话题# 与 @提及 的 TextBlock。</summary>
    public static TextBlock RichText(string text, double size = 14.5, double lineHeight = 24, int maxChars = 0, Action expand = null)
    {
        bool truncated = false;
        string src = text ?? "";
        if (maxChars > 0 && src.Length > maxChars)
        {
            src = src.Substring(0, maxChars).TrimEnd() + "…";
            truncated = true;
        }
        var tb = new TextBlock
        {
            FontFamily = new FontFamily(FontName), FontSize = size, TextWrapping = TextWrapping.Wrap,
            LineHeight = lineHeight, LineStackingStrategy = LineStackingStrategy.BlockLineHeight,
        };
        tb.SetResourceReference(TextBlock.ForegroundProperty, "TextPrimary");

        int i = 0;
        while (i < src.Length)
        {
            char ch = src[i];
            if (ch == '#' || ch == '@')
            {
                int end = i + 1;
                while (end < src.Length && src[end] != '#' && src[end] != '@' && src[end] != '\n' && src[end] != ' ' && src[end] != '，' && src[end] != '。' && src[end] != '：' && src[end] != '！') end++;
                if (ch == '#')
                {
                    if (end < src.Length && src[end] == '#') end++;
                    else end = i + 1;
                }
                if (end > i + 1)
                {
                    var run = new Run(src.Substring(i, end - i)) { FontWeight = FontWeights.SemiBold };
                    run.SetResourceReference(TextElement.ForegroundProperty, "AccentText");
                    tb.Inlines.Add(run);
                    i = end;
                    continue;
                }
            }
            int next = i + 1;
            while (next < src.Length && src[next] != '#' && src[next] != '@') next++;
            tb.Inlines.Add(new Run(src.Substring(i, next - i)));
            i = next;
        }
        if (truncated && expand != null)
        {
            tb.Inlines.Add(new Run("  "));
            var link = new Run("展开全文") { FontWeight = FontWeights.SemiBold };
            link.SetResourceReference(TextElement.ForegroundProperty, "AccentText");
            tb.Inlines.Add(link);
        }
        return tb;
    }

    public static LinearGradientBrush G(string c1, string c2, double angle = 45)
    {
        var a = (Color)ColorConverter.ConvertFromString(c1);
        var b = (Color)ColorConverter.ConvertFromString(c2);
        return new LinearGradientBrush(a, b, new Point(0, 0), new Point(1, 1));
    }
}