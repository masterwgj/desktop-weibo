using System.Windows;
using System.Windows.Media;

namespace DesktopWeibo;

public static class Theme
{
    public static string Current { get; private set; } = "light";
    public static bool IsDark => Current == "dark";
    public static bool IsClassic => Current == "classic";
    public static event Action Changed;

    public static readonly string[] Order = { "light", "dark", "classic" };
    public static string LabelOf(string t) => t switch { "dark" => "深色", "classic" => "经典 2013", _ => "浅色" };
    public static string Next(string t) => t == "light" ? "dark" : t == "dark" ? "classic" : "light";

    private class Pal
    {
        public string Shell, TitleBar, Panel, Card, CardBorder, Modal, Text, Sub, Muted, Accent, Accent2, AccentSoft, AccentText,
            Hover, Input, Divider, NavBg, NavText, ChipBg, ChipActive, ChipText, Overlay, QuoteBg, QuoteBorder, Shell1, Shell2;
    }

    private static readonly Dictionary<string, Pal> Pals = new()
    {
        ["light"] = new Pal
        {
            Shell = "#F3F5FA", Shell1 = "#F7F9FC", Shell2 = "#ECEFF7", TitleBar = "#FFFFFF", Panel = "#FFFFFF",
            Card = "#FFFFFF", CardBorder = "#E6EAF2", Modal = "#FFFFFF",
            Text = "#182033", Sub = "#59647A", Muted = "#929BAD",
            Accent = "#FF7A1A", Accent2 = "#FFA233", AccentSoft = "#FFF1E4", AccentText = "#E2660A",
            Hover = "#F1F4F9", Input = "#EEF1F6", Divider = "#E8ECF3",
            NavBg = "#FFF1E4", NavText = "#E2660A", ChipBg = "#EEF1F6", ChipActive = "#FF7A1A", ChipText = "#FFFFFF",
            Overlay = "#B0262C3A", QuoteBg = "#F6F8FB", QuoteBorder = "#E8ECF3",
        },
        ["dark"] = new Pal
        {
            Shell = "#0E1117", Shell1 = "#10141C", Shell2 = "#0B0E13", TitleBar = "#11161E", Panel = "#141922",
            Card = "#161C26", CardBorder = "#252D3C", Modal = "#1A212D",
            Text = "#EEF2F9", Sub = "#A7B2C4", Muted = "#6C788C",
            Accent = "#FF8A2B", Accent2 = "#FFB04D", AccentSoft = "#322217", AccentText = "#FF9A45",
            Hover = "#1D2430", Input = "#1B222D", Divider = "#232B39",
            NavBg = "#2A1E14", NavText = "#FF9A45", ChipBg = "#1C2430", ChipActive = "#FF8A2B", ChipText = "#17110B",
            Overlay = "#C005070B", QuoteBg = "#121821", QuoteBorder = "#222A38",
        },
        ["classic"] = new Pal
        {
            Shell = "#D9EDFA", Shell1 = "#D9EDFA", Shell2 = "#D9EDFA", TitleBar = "#E8F3FC", Panel = "#F2FFFFFF",
            Card = "#F2FFFFFF", CardBorder = "#D6E9F8", Modal = "#FFFFFF",
            Text = "#123A59", Sub = "#3F6788", Muted = "#7595B1",
            Accent = "#2F86C8", Accent2 = "#55A8DD", AccentSoft = "#DCEFFC", AccentText = "#1B6AA6",
            Hover = "#E4F2FD", Input = "#EFF7FD", Divider = "#D8E9F7",
            NavBg = "#FFFFFF", NavText = "#14639C", ChipBg = "#E8F4FD", ChipActive = "#2F86C8", ChipText = "#FFFFFF",
            Overlay = "#99204C6E", QuoteBg = "#EAF4FC", QuoteBorder = "#D4E7F7",
        },
    };

    private static Color C(string hex) => (Color)ColorConverter.ConvertFromString(hex);
    private static SolidColorBrush B(string hex) { var b = new SolidColorBrush(C(hex)); return b; }

    public static void Apply(string theme)
    {
        if (!Pals.ContainsKey(theme)) theme = "light";
        Current = theme;
        var p = Pals[theme];
        var r = Application.Current.Resources;

        void Set(string key, Brush b) => r[key] = b;
        Set("ShellBg", B(p.Shell));
        Set("TitleBarBg", B(p.TitleBar));
        Set("PanelBg", B(p.Panel));
        Set("CardBg", B(p.Card));
        Set("CardBorder", B(p.CardBorder));
        Set("ModalBg", B(p.Modal));
        Set("TextPrimary", B(p.Text));
        Set("TextSecondary", B(p.Sub));
        Set("TextMuted", B(p.Muted));
        Set("Accent", B(p.Accent));
        Set("AccentSoft", B(p.AccentSoft));
        Set("AccentText", B(p.AccentText));
        Set("Hover", B(p.Hover));
        Set("InputBg", B(p.Input));
        Set("Divider", B(p.Divider));
        Set("NavActiveBg", B(p.NavBg));
        Set("NavActiveText", B(p.NavText));
        Set("ChipBg", B(p.ChipBg));
        Set("ChipActiveBg", B(p.ChipActive));
        Set("ChipActiveText", B(p.ChipText));
        Set("OverlayBg", B(p.Overlay));
        Set("QuoteBg", B(p.QuoteBg));
        Set("QuoteBorder", B(p.QuoteBorder));
        Set("Success", B(theme == "dark" ? "#34C98A" : "#16A36A"));
        Set("Danger", B(theme == "dark" ? "#FF6B70" : "#E5484D"));
        Set("Gold", B(theme == "dark" ? "#FFC15E" : "#F5A623"));

        var grad = new LinearGradientBrush(C(p.Accent2), C(p.Accent), new Point(0, 0), new Point(1, 1));
        Set("AccentGradient", grad);

        if (theme == "classic")
            Set("ShellBrush", Brushes.Transparent);
        else
            Set("ShellBrush", new LinearGradientBrush(C(p.Shell1), C(p.Shell2), new Point(0, 0), new Point(1, 1)));

        Changed?.Invoke();
    }

    /// <summary>读取当前主题某关键字对应的颜色（供自绘控件使用）。</summary>
    public static Color ColorOf(string key) => ((SolidColorBrush)Application.Current.Resources[key]).Color;
}