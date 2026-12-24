using System.Diagnostics;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Shapes;
using System.Windows.Threading;
using Path = System.Windows.Shapes.Path;

namespace DesktopWeibo;

public partial class MainWindow : Window
{
    private readonly AppState _st;
    private readonly PostActions _act;
    private string _page = "home";
    private HomeFilter _filter = HomeFilter.Following;
    private string _groupKey = "all";
    private string _profileUserId;
    private string _noticeTab = "all";
    private string _query = "";
    private bool _suppressSearch;
    private readonly DispatcherTimer _toastTimer;
    private readonly Dictionary<string, NavRef> _nav = new();

    private class NavRef
    {
        public Button Btn; public Path Icon; public TextBlock Label;
    }

    public MainWindow()
    {
        _st = App.State;
        InitializeComponent();
        if (!string.IsNullOrEmpty(_st.Cli.DeletePostId))
        {
            var doomed = _st.PostOf(_st.Cli.DeletePostId);
            if (doomed != null) _st.DeletePost(doomed);
        }

        // 窗口尺寸适配当前工作区（兼容 125% / 150% 缩放）
        var wa = SystemParameters.WorkArea;
        Width = Math.Min(1260, Math.Max(1100, wa.Width - 28));
        Height = Math.Min(820, Math.Max(640, wa.Height - 14));
        try { Icon = System.Windows.Media.Imaging.BitmapFrame.Create(new Uri("pack://application:,,,/Assets/app-icon.ico")); } catch { }

        SetVbIcon(SearchIcon, Icons.Search, "TextMuted", 15);
        SetVbIcon(StatusChevron, Icons.Down, "TextMuted", 12);
        SetVbIcon(ThemeIcon, Icons.Palette, "AccentText", 15);
        SetVbIcon(ComposeIcon, Icons.Edit, "White", 15);
        TitleLogo.Source = Ui.LoadBitmap(_st.AssetPath("assets/brand/bluebird.png"));
        CloseBtn.Content = Icons.Make(Icons.Close, 15, "TextSecondary");
        MaxBtn.Content = Icons.Make(Icons.Max, 14, "TextSecondary");
        MinBtn.Content = Icons.Make(Icons.Min, 14, "TextSecondary");

        SearchPlaceholder.Foreground = Ui.BrushOf("TextMuted");
        _toastTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(2.4) };
        _toastTimer.Tick += (_, _) => { _toastTimer.Stop(); ToastBox.Visibility = Visibility.Collapsed; };

        _act = new PostActions
        {
            OpenDetail = p => ShowDetail(p),
            Like = p => LiveAware(() => _st.ToggleLike(p), "已赞（同步到微博）"),
            Favorite = p => LiveAware(() => _st.ToggleFavorite(p), "已同步到微博收藏"),
            Later = p => _st.ToggleLater(p),
            Repost = p => ShowRepost(p),
            Delete = p => ConfirmDeletePost(p),
            OpenImage = (p, i) => ShowImageViewer(p, i),
            OpenVideo = p => ShowVideo(p),
            OpenUrl = OpenExternal,
            Vote = (p, i) => _st.Vote(p, i),
            OpenProfile = uid => ShowUserProfile(uid),
            Refresh = RefreshAfterAction,
            Toast = Toast,
        };

        Theme.Changed += OnThemeChanged;
        Loaded += OnLoaded;
        Closing += (_, _) => _st.Save();
        PreviewKeyDown += OnPreviewKeyDown;
        UpdatePlaceholder();
        UpdateThemeVisuals();

        if (!string.IsNullOrEmpty(_st.Cli.Page)) _page = _st.Cli.Page;
        if (!string.IsNullOrEmpty(_st.Cli.Search)) { _query = _st.Cli.Search; _page = "search"; _suppressSearch = true; SearchBox.Text = _query; _suppressSearch = false; }
        if (_page == "profile") _profileUserId = _st.S.CurrentUserId;
        if (_page == "mentions") { _page = "messages"; _noticeTab = "at"; }
        if (!string.IsNullOrEmpty(_st.Cli.Group)) _groupKey = _st.Cli.Group;
        if (_page == "group" && _st.GroupOf(_groupKey) == null) _groupKey = "all";
        if (!IsKnownPage(_page)) _page = "home";
    }

    private bool IsKnownPage(string p) => p is "home" or "hot" or "messages" or "profile" or "favorites" or "later" or "drafts" or "search" or "following" or "group";

    private void SetVbIcon(Viewbox vb, string data, string key, double size = 15)
    {
        vb.Width = size; vb.Height = size;
        vb.Child = new Path { Data = Geometry.Parse(data), Stretch = Stretch.Uniform, Fill = Ui.BrushOf(key) };
    }

    private void OnLoaded(object sender, RoutedEventArgs e)
    {
        RenderAll();
        FeedScroll.ScrollToTop();
        InitAi();

        if (_st.FirstRun && string.IsNullOrEmpty(_st.Cli.DataDir)) _st.Save();

        if (!_st.S.LoggedIn)
        {
            Dispatcher.BeginInvoke(new Action(() => ShowLogin()), DispatcherPriority.ApplicationIdle);
        }
        else
        {
            Dispatcher.BeginInvoke(new Action(() =>
            {
                if (!string.IsNullOrEmpty(_st.Cli.Detail))
                {
                    var p = _st.PostOf(_st.Cli.Detail);
                    if (p != null) ShowDetail(p);
                }
                else if (!string.IsNullOrEmpty(_st.Cli.Compose))
                {
                    RunCliCompose(_st.Cli.Compose);
                }
                else if (_st.Cli.Modal == "settings") ShowSettings();
                else if (_st.Cli.Modal == "about") ShowAbout();
                else if (_st.Cli.Modal == "ai") ShowAiSettings();
            }), DispatcherPriority.ApplicationIdle);
        }

        if (!string.IsNullOrEmpty(_st.Cli.Shot))
        {
            var shotTimer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(_st.Cli.ShotDelay + 300) };
            shotTimer.Tick += (_, _) => { shotTimer.Stop(); SaveScreenshot(_st.Cli.Shot); Application.Current.Shutdown(); };
            shotTimer.Start();
        }
    }

    private void SaveScreenshot(string path)
    {
        try
        {
            RootGrid.UpdateLayout();
            var dpi = VisualTreeHelper.GetDpi(RootGrid);
            int pw = Math.Max(1, (int)Math.Round(RootGrid.ActualWidth * dpi.DpiScaleX));
            int ph = Math.Max(1, (int)Math.Round(RootGrid.ActualHeight * dpi.DpiScaleY));
            var rtb = new System.Windows.Media.Imaging.RenderTargetBitmap(pw, ph, dpi.PixelsPerInchX, dpi.PixelsPerInchY, PixelFormats.Pbgra32);
            rtb.Render(RootGrid);
            var enc = new System.Windows.Media.Imaging.PngBitmapEncoder();
            enc.Frames.Add(System.Windows.Media.Imaging.BitmapFrame.Create(rtb));
            System.IO.Directory.CreateDirectory(System.IO.Path.GetDirectoryName(System.IO.Path.GetFullPath(path)));
            using var fs = System.IO.File.Create(path);
            enc.Save(fs);
        }
        catch (Exception ex)
        {
            try { System.IO.File.WriteAllText(System.IO.Path.ChangeExtension(path, ".err.txt"), ex.ToString()); } catch { }
        }
    }

    private void RunCliCompose(string mode)
    {
        if (mode == "images")
        {
            ShowComposer(
                prefill: "今天把桌面微博的 C# 原生版跑起来了：WPF + .NET 8，三栏布局、九宫格、浅色/深色/经典三套皮肤。\n\n旧的不去，新的也来。#桌面微博重制版#",
                images: new List<string> { "assets/demo/sunset.jpg", "assets/demo/dimsum.jpg", "assets/demo/cat.jpg" });
        }
        else if (mode == "schedule")
        {
            ShowComposer(
                prefill: "明天早上 8 点，让桌面微博自动发一条。\n\n#桌面微博重制版# 这次的定时发布，真的会发出去。",
                images: new List<string>(),
                scheduleAt: AppState.NextDayAt(8, 0));
        }
        else
        {
            ShowComposer(
                prefill: "翻出 2013 年写的旧代码，给桌面微博 C# 原生版加了一个深色模式。\n\n蓝鸟还在，五格快捷登录也还在。#桌面微博重制版#",
                images: new List<string>());
        }
    }

    // ==================== 主题 ====================

    private void OnThemeChanged()
    {
        UpdateThemeVisuals();
        RenderAll();
        if (OverlayHost.Visibility == Visibility.Visible && _activeModal == "settings") ShowSettings();
    }

    private void UpdateThemeVisuals()
    {
        if (Theme.IsClassic)
        {
            ClassicBackdrop.Source = Ui.LoadBitmap(_st.AssetPath("assets/legacy/droplets-blue-2013.jpg"));
            ClassicBackdrop.Visibility = Visibility.Visible;
            ClassicVeil.Visibility = Visibility.Visible;
            ClassicBackdrop.Opacity = 0.95;
        }
        else
        {
            ClassicBackdrop.Visibility = Visibility.Collapsed;
            ClassicVeil.Visibility = Visibility.Collapsed;
        }
        ThemeText.Text = Theme.LabelOf(_st.S.Theme);
        TitleBadge.Text = Theme.IsClassic ? "C# 原生版 · 2013 经典皮肤" : "C# 原生版 · 3.2";
        UpdateStatusVisual();
    }

    private void UpdateStatusVisual()
    {
        StatusText.Text = _st.S.Status;
        string color = _st.S.Status switch { "在线" => "#22C55E", "隐身" => "#94A3B8", "忙碌" => "#EF4444", "离开" => "#F59E0B", _ => "#22C55E" };
        StatusDot.Fill = new SolidColorBrush((Color)ColorConverter.ConvertFromString(color));
    }

    private void ThemeBtn_Click(object sender, RoutedEventArgs e)
    {
        _st.S.Theme = Theme.Next(_st.S.Theme);
        Theme.Apply(_st.S.Theme);
        _st.Save();
        Toast("已切换主题：" + Theme.LabelOf(_st.S.Theme));
    }

    private void StatusBtn_Click(object sender, RoutedEventArgs e)
    {
        var cm = new ContextMenu();
        foreach (var s in new[] { "在线", "隐身", "忙碌", "离开" })
        {
            string status = s;
            var mi = new MenuItem { Header = (s == _st.S.Status ? "●  " : "    ") + s };
            mi.Click += (_, _) => { _st.S.Status = status; _st.Save(); UpdateStatusVisual(); Toast("状态已切换为：" + status); };
            cm.Items.Add(mi);
        }
        cm.PlacementTarget = StatusBtn;
        cm.IsOpen = true;
    }

    // ==================== 窗口与快捷键 ====================

    private void TitleBar_MouseLeftButtonDown(object sender, MouseButtonEventArgs e)
    {
        if (e.ClickCount == 2) ToggleMax();
        else if (e.LeftButton == MouseButtonState.Pressed) { try { DragMove(); } catch { } }
    }

    private void ToggleMax() => WindowState = WindowState == WindowState.Maximized ? WindowState.Normal : WindowState.Maximized;
    private void MinBtn_Click(object sender, RoutedEventArgs e) => WindowState = WindowState.Minimized;
    private void MaxBtn_Click(object sender, RoutedEventArgs e) => ToggleMax();
    private void CloseBtn_Click(object sender, RoutedEventArgs e) => Close();

    private void OnPreviewKeyDown(object sender, KeyEventArgs e)
    {
        bool ctrl = Keyboard.Modifiers.HasFlag(ModifierKeys.Control);
        if (e.Key == Key.Escape)
        {
            if (OverlayHost.Visibility == Visibility.Visible) { CloseModal(); e.Handled = true; }
            else if (_page == "search") { SearchBox.Text = ""; GoPage("home"); e.Handled = true; }
        }
        else if (ctrl && e.Key == Key.K || ctrl && e.Key == Key.F) { SearchBox.Focus(); SearchBox.SelectAll(); e.Handled = true; }
        else if (ctrl && e.Key == Key.R) { RefreshAfterAction(); Toast("已刷新时间线（演示数据）"); e.Handled = true; }
        else if (ctrl && (e.Key == Key.D1 || e.Key == Key.NumPad1)) { GoPage("home"); e.Handled = true; }
        else if (ctrl && (e.Key == Key.D2 || e.Key == Key.NumPad2)) { GoPage("hot"); e.Handled = true; }
        else if (ctrl && (e.Key == Key.D3 || e.Key == Key.NumPad3)) { GoPage("messages"); e.Handled = true; }
        else if (ctrl && (e.Key == Key.D4 || e.Key == Key.NumPad4)) { GoPage("profile"); e.Handled = true; }
        else if (ctrl && (e.Key == Key.D5 || e.Key == Key.NumPad5)) { GoPage("drafts"); e.Handled = true; }
    }

    // ==================== 搜索 ====================

    private void UpdatePlaceholder() => SearchPlaceholder.Visibility = string.IsNullOrEmpty(SearchBox.Text) ? Visibility.Visible : Visibility.Collapsed;

    private void SearchBox_TextChanged(object sender, TextChangedEventArgs e)
    {
        UpdatePlaceholder();
        if (_suppressSearch) return;
        string q = SearchBox.Text.Trim();
        if (q.Length == 0)
        {
            if (_page == "search") { _page = "home"; RenderAll(); FeedScroll.ScrollToTop(); }
            return;
        }
        _query = q;
        _page = "search";
        RenderAll();
        FeedScroll.ScrollToTop();
    }

    private void SearchBox_KeyDown(object sender, KeyEventArgs e)
    {
        if (e.Key == Key.Enter && SearchBox.Text.Trim().Length > 0) { _query = SearchBox.Text.Trim(); _page = "search"; RenderAll(); }
    }

    private void SearchBox_LostFocus(object sender, RoutedEventArgs e) { }

    // ==================== 侧栏 ====================

    private void BuildSidebar()
    {
        BuildSidebarHeader();
        ComposeBtn.Background = (Brush)Ui.Res("AccentGradient");
        BuildNav();
        BuildFooter();
    }

    private void BuildSidebarHeader()
    {
        SidebarHeader.Children.Clear();
        var me = _st.Me;
        var row = new Grid();
        row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        var av = Ui.Avatar(_st.AssetPath(me.Avatar), 40);
        av.VerticalAlignment = VerticalAlignment.Center;
        row.Children.Add(av);
        var col = new StackPanel { Margin = new Thickness(9, 0, 0, 0), VerticalAlignment = VerticalAlignment.Center };
        col.Children.Add(Ui.Text("桌面微博", 15, "TextPrimary", bold: true, wrap: false));
        col.Children.Add(Ui.Text(_st.IsLive ? "真实微博 · 开放平台已连接" : "离线演示 · 2013 重生", 11, "TextMuted", wrap: false));
        Grid.SetColumn(col, 1);
        row.Children.Add(col);
        SidebarHeader.Children.Add(row);
        var line = new Border { Height = 1, Margin = new Thickness(2, 12, 2, 0) };
        line.SetResourceReference(Border.BackgroundProperty, "Divider");
        SidebarHeader.Children.Add(line);
    }

    private void BuildNav()
    {
        NavPanel.Children.Clear();
        _nav.Clear();
        NavSection("浏览");
        AddNav("home", "首页", Icons.Home, 0);
        AddNav("following", "我的关注", Icons.People, 0);
        AddNav("hot", "发现 · 热门", Icons.Fire, 0);
        AddNav("profile", "我的微博", Icons.Person, 0);
        NavSection("互动");
        AddNav("messages", "消息", Icons.Bell, _st.UnreadCount);
        AddNav("favorites", "我的收藏", Icons.Star, _st.Data.Posts.Count(p => p.Favorited));
        AddNav("later", "稍后再看", Icons.Bookmark, _st.Data.Posts.Count(p => p.Later));
        NavSection("创作");
        AddNav("drafts", "草稿箱", Icons.Edit, _st.DraftCount);
        AddNav("drafts", "定时发布", Icons.Clock, _st.ScheduledCount, keySuffix: "scheduled");
        ApplyNavStates();
    }

    private void NavSection(string label)
    {
        var tb = Ui.Text(label, 11, "TextMuted", bold: false, wrap: false);
        tb.Margin = new Thickness(10, _nav.Count == 0 ? 2 : 10, 0, 4);
        NavPanel.Children.Add(tb);
    }

    private void AddNav(string page, string label, string icon, int badge, string keySuffix = null)
    {
        string key = keySuffix ?? page;
        var btn = new Button { Style = (Style)Ui.Res("NavButton"), Height = 36, Margin = new Thickness(0, 0, 0, 1) };
        var g = new Grid();
        g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(26) });
        g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        g.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        var iconEl = new Path { Data = Geometry.Parse(icon), Stretch = Stretch.Uniform, Width = 16, Height = 16, VerticalAlignment = VerticalAlignment.Center, HorizontalAlignment = HorizontalAlignment.Left };
        iconEl.SetResourceReference(Shape.FillProperty, "TextSecondary");
        g.Children.Add(iconEl);
        var tb = new TextBlock { Text = label, FontSize = 13.5, VerticalAlignment = VerticalAlignment.Center };
        tb.SetResourceReference(TextBlock.ForegroundProperty, "TextSecondary");
        Grid.SetColumn(tb, 1);
        g.Children.Add(tb);
        if (badge > 0)
        {
            var pill = new Border
            {
                CornerRadius = new CornerRadius(9), MinWidth = 19, Height = 18, Padding = new Thickness(5, 0, 5, 0),
                VerticalAlignment = VerticalAlignment.Center, Background = Ui.BrushOf("Accent"),
                Child = new TextBlock { Text = badge > 99 ? "99+" : badge.ToString(), Foreground = Brushes.White, FontSize = 10.5, FontWeight = FontWeights.SemiBold, HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center },
            };
            Grid.SetColumn(pill, 2);
            g.Children.Add(pill);
        }
        btn.Content = g;
        if (key == "scheduled") btn.Click += (_, _) => { _page = "drafts"; _draftFocusScheduled = true; GoPage("drafts"); };
        else btn.Click += (_, _) => GoPage(page);
        _nav[key] = new NavRef { Btn = btn, Icon = iconEl, Label = tb };
        NavPanel.Children.Add(btn);
    }

    private bool _draftFocusScheduled;

    private void ApplyNavStates()
    {
        if (_nav.Count == 0) { BuildNav(); return; }
        foreach (var kv in _nav)
        {
            bool active = (_page == "messages" && kv.Key == "messages")
                || (_page == "profile" && kv.Key == "profile" && (_profileUserId == null || _profileUserId == _st.S.CurrentUserId))
                || ((_page == "following" || _page == "group") && kv.Key == "following")
                || _page == kv.Key;
            if (kv.Key == "scheduled") active = false;
            var nr = kv.Value;
            if (active)
            {
                nr.Btn.SetResourceReference(Control.BackgroundProperty, "NavActiveBg");
                nr.Label.SetResourceReference(TextBlock.ForegroundProperty, "NavActiveText");
                nr.Label.FontWeight = FontWeights.SemiBold;
                nr.Icon.SetResourceReference(Shape.FillProperty, "NavActiveText");
            }
            else
            {
                nr.Btn.Background = Brushes.Transparent;
                nr.Label.SetResourceReference(TextBlock.ForegroundProperty, "TextSecondary");
                nr.Label.FontWeight = FontWeights.Normal;
                nr.Icon.SetResourceReference(Shape.FillProperty, "TextSecondary");
            }
        }
    }

    private void BuildFooter()
    {
        SidebarFooter.Children.Clear();
        var top = new StackPanel { Orientation = Orientation.Horizontal, VerticalAlignment = VerticalAlignment.Center };
        top.Children.Add(Ui.Text("快捷登录位", 11, "TextMuted", wrap: false));
        var pill = Ui.Pill("2013 复刻", "ChipBg", "TextMuted", 9.5, 5, 1);
        pill.Margin = new Thickness(6, 0, 0, 0);
        top.Children.Add(pill);
        SidebarFooter.Children.Add(top);

        var slots = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 6, 0, 0) };
        for (int i = 0; i < 5; i++)
        {
            int idx = i;
            string uid = i < _st.S.Slots.Count ? _st.S.Slots[i] : "";
            bool filled = !string.IsNullOrEmpty(uid) && _st.Data.Users.ContainsKey(uid);
            var b = new Border
            {
                Width = 28, Height = 28, CornerRadius = new CornerRadius(9), Margin = new Thickness(0, 0, 5, 0), Cursor = Cursors.Hand,
                Background = filled ? (Brush)new ImageBrush(Ui.LoadBitmap(_st.AssetPath(_st.UserOf(uid).Avatar))) { Stretch = Stretch.UniformToFill } : (Brush)Ui.Res("InputBg"),
                BorderBrush = Ui.BrushOf(i == _st.S.SelectedSlot ? "Accent" : "CardBorder"),
                BorderThickness = new Thickness(i == _st.S.SelectedSlot ? 2 : 1),
                Child = filled ? null : Icons.Make(Icons.Plus, 12, "TextMuted"),
                ToolTip = filled ? _st.UserOf(uid).Name + "（点击切换）" : "空快捷位（点击添加演示账号）",
            };
            if (!filled) ((FrameworkElement)b.Child).HorizontalAlignment = HorizontalAlignment.Center;
            b.MouseLeftButtonUp += (_, e) =>
            {
                if (filled) SwitchUser(uid, idx);
                else ShowUserPicker(idx);
                e.Handled = true;
            };
            slots.Children.Add(b);
        }
        SidebarFooter.Children.Add(slots);

        var div = new Border { Height = 1, Margin = new Thickness(0, 10, 0, 6) };
        div.SetResourceReference(Border.BackgroundProperty, "Divider");
        SidebarFooter.Children.Add(div);

        var tools = new Grid { Margin = new Thickness(0, 0, 0, 4) };
        tools.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        tools.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        var bSet = Ui.Button("设置", false, Icons.Settings, ShowSettings, 12.5, 30, 6);
        bSet.HorizontalAlignment = HorizontalAlignment.Stretch;
        var bAbout = Ui.Button("关于", false, Icons.Info, ShowAbout, 12.5, 30, 6);
        bAbout.Margin = new Thickness(6, 0, 0, 0);
        bAbout.HorizontalAlignment = HorizontalAlignment.Stretch;
        Grid.SetColumn(bAbout, 1);
        tools.Children.Add(bSet); tools.Children.Add(bAbout);
        SidebarFooter.Children.Add(tools);

        var ver = Ui.Text("v0.1.1 · 2013  →  v3.2.0 · 2026", 10, "TextMuted", wrap: false);
        ver.HorizontalAlignment = HorizontalAlignment.Center;
        ver.Margin = new Thickness(0, 2, 0, 0);
        SidebarFooter.Children.Add(ver);
    }

    private void SwitchUser(string uid, int slot)
    {
        _st.S.CurrentUserId = uid;
        _st.S.SelectedSlot = Math.Max(0, Math.Min(4, slot));
        _st.S.LoggedIn = true;
        if (_st.S.Slots[slot] != uid && _st.S.Slots.Contains(uid)) { }
        _st.Save();
        if (_page == "profile") _profileUserId = uid;
        RenderAll();
        Toast("已切换账号：" + _st.UserOf(uid).Name);
    }

    // ==================== 右侧栏 ====================

    private void BuildRightPanel()
    {
        RightPanel.Children.Clear();

        // 热搜
        var hotSp = new StackPanel();
        var hotHead = new Grid { Margin = new Thickness(0, 0, 0, 6) };
        hotHead.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        hotHead.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        var hh = new StackPanel { Orientation = Orientation.Horizontal };
        var hi = Icons.Make(Icons.Fire, 15, "AccentText"); hi.Margin = new Thickness(0, 0, 6, 0);
        hh.Children.Add(hi);
        hh.Children.Add(Ui.Text("微博热搜", 14.5, "TextPrimary", bold: true, wrap: false));
        hotHead.Children.Add(hh);
        var upd = Ui.Text($"演示数据 · {_st.Data.TrendsUpdatedAt:HH:mm} 更新", 10.5, "TextMuted", wrap: false);
        Grid.SetColumn(upd, 1);
        hotHead.Children.Add(upd);
        hotSp.Children.Add(hotHead);
        AddTrendRows(hotSp, 10, compact: true);
        var hotCard = Ui.Card(hotSp, new Thickness(14, 12, 14, 10));
        hotCard.Margin = new Thickness(0, 0, 0, 12);
        RightPanel.Children.Add(hotCard);

        // AI 自动回复卡片
        var ai = _st.S.Ai;
        bool aiOk = _st.AiConfigured;
        int aiPending = _st.AiPendingComments().Count;
        var aiSp = new StackPanel();
        var aiHead = new Grid();
        aiHead.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        aiHead.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        var aiTitle = new StackPanel { Orientation = Orientation.Horizontal };
        var aiIcon = Icons.Make(Icons.Ai, 15, "AccentText");
        aiIcon.Margin = new Thickness(0, 0, 6, 0);
        aiTitle.Children.Add(aiIcon);
        aiTitle.Children.Add(Ui.Text("AI 自动回复", 14, "TextPrimary", bold: true, wrap: false));
        aiHead.Children.Add(aiTitle);
        string aiPillText = _aiBusy ? "回复中" : (aiOk && ai.AutoReply ? "自动回复中" : (aiOk ? "已配置" : "未配置"));
        string aiPillBg = _aiBusy || (aiOk && ai.AutoReply) ? "Success" : (aiOk ? "AccentSoft" : "ChipBg");
        string aiPillFg = _aiBusy || (aiOk && ai.AutoReply) ? "White" : (aiOk ? "AccentText" : "TextMuted");
        var aiPill = Ui.Pill(aiPillText, aiPillBg, aiPillFg, 10, 6, 1.5);
        Grid.SetColumn(aiPill, 1);
        aiHead.Children.Add(aiPill);
        aiSp.Children.Add(aiHead);
        var aiDesc = Ui.Text(aiOk
            ? $"{ai.Model} · {AiClient.HostOf(ai.BaseUrl)}"
            : "填一次大模型 Base URL / Key / 模型，换台电脑也能用。", 12, "TextSecondary", lineHeight: 18);
        aiDesc.Margin = new Thickness(0, 6, 0, 0);
        aiSp.Children.Add(aiDesc);
        var aiPendingTxt = Ui.Text(aiOk ? $"待回复评论 {aiPending} 条" : "支持 OpenAI / DeepSeek / 通义千问 等", 11.5, aiOk && aiPending > 0 ? "AccentText" : "TextMuted", wrap: true, lineHeight: 17);
        aiPendingTxt.Margin = new Thickness(0, 4, 0, 8);
        aiSp.Children.Add(aiPendingTxt);
        var aiBtns = new StackPanel { Orientation = Orientation.Horizontal };
        var aiCfgBtn = Ui.Button("配置 AI", aiOk ? false : true, Icons.Ai, ShowAiSettings, 12, 30, 10);
        aiBtns.Children.Add(aiCfgBtn);
        if (aiOk && aiPending > 0)
        {
            var goBtn = Ui.Button(_aiBusy ? "回复中…" : "立即回复", false, Icons.Ai, () => { _ = RunAiScanAsync(auto: false); }, 12, 30, 10);
            goBtn.Margin = new Thickness(6, 0, 0, 0);
            goBtn.IsEnabled = !_aiBusy;
            aiBtns.Children.Add(goBtn);
        }
        aiSp.Children.Add(aiBtns);
        var aiCard = Ui.Card(aiSp, new Thickness(14, 12, 14, 12));
        aiCard.Margin = new Thickness(0, 0, 0, 12);
        RightPanel.Children.Add(aiCard);

        // 旧版痕迹卡片
        var legacySp = new StackPanel();
        var lgHead = new StackPanel { Orientation = Orientation.Horizontal };
        var legacyIcon = Ui.LoadBitmap(_st.AssetPath("assets/legacy/bluebird-2013-128.png"));
        if (legacyIcon != null)
        {
            var ib = new Image { Source = legacyIcon, Width = 26, Height = 26, Margin = new Thickness(0, 0, 7, 0) };
            lgHead.Children.Add(ib);
        }
        lgHead.Children.Add(Ui.Text("那只蓝鸟还在", 13.5, "TextPrimary", bold: true, wrap: false));
        legacySp.Children.Add(lgHead);
        var lgText = Ui.Text("2013 年的水滴背景、五个快捷登录位，还有写错的「copyrihtt」，都留在了 3.2 里。", 12, "TextSecondary", lineHeight: 19);
        lgText.Margin = new Thickness(0, 6, 0, 10);
        legacySp.Children.Add(lgText);
        var switchBtn = Ui.Button(Theme.IsClassic ? "回到现代界面" : "切换到 2013 经典皮肤", true, Theme.IsClassic ? Icons.Palette : Icons.Star,
            () => { _st.S.Theme = Theme.IsClassic ? "light" : "classic"; Theme.Apply(_st.S.Theme); _st.Save(); Toast("已切换：" + Theme.LabelOf(_st.S.Theme)); }, 12.5, 32, 10);
        switchBtn.HorizontalAlignment = HorizontalAlignment.Left;
        legacySp.Children.Add(switchBtn);
        var legacyCard = Ui.Card(legacySp, new Thickness(14, 12, 14, 14));
        legacyCard.Margin = new Thickness(0, 0, 0, 12);
        RightPanel.Children.Add(legacyCard);

        // 版本卡片
        var verSp = new StackPanel();
        verSp.Children.Add(Ui.Text("这个版本", 13.5, "TextPrimary", bold: true));
        verSp.Children.Add(InfoRow("引擎", "C# · WPF · .NET 8"));
        verSp.Children.Add(InfoRow("数据", _st.IsLive ? "真实微博（api.weibo.com）" : "离线演示（30 条微博）"));
        verSp.Children.Add(InfoRow("同门", "Electron 2.0（同仓库）"));
        verSp.Children.Add(InfoRow("账号", _st.Me.Name + "（" + _st.S.Status + "）"));
        var gh = Ui.Button("查看 GitHub 仓库", false, Icons.Link, () => OpenExternal(AppState.RepoUrl), 12.5, 30, 8);
        gh.HorizontalAlignment = HorizontalAlignment.Left;
        gh.Margin = new Thickness(0, 8, 0, 0);
        verSp.Children.Add(gh);
        var verCard = Ui.Card(verSp, new Thickness(14, 12, 14, 12));
        RightPanel.Children.Add(verCard);

        var foot = Ui.Text("2013 → 2026 · 用三种技术重做同一个客户端", 10.5, "TextMuted");
        foot.HorizontalAlignment = HorizontalAlignment.Center;
        foot.Margin = new Thickness(0, 4, 0, 4);
        RightPanel.Children.Add(foot);
    }

    private UIElement InfoRow(string k, string v)
    {
        var g = new Grid { Margin = new Thickness(0, 6, 0, 0) };
        g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(48) });
        g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        var a = Ui.Text(k, 12, "TextMuted", wrap: false);
        var b = Ui.Text(v, 12, "TextSecondary", wrap: false, trim: true);
        Grid.SetColumn(b, 1);
        g.Children.Add(a); g.Children.Add(b);
        return g;
    }

    private void AddTrendRows(Panel parent, int count, bool compact)
    {
        for (int i = 0; i < Math.Min(count, _st.Data.Trends.Count); i++)
        {
            var t = _st.Data.Trends[i];
            var row = new Grid { Margin = new Thickness(0, compact ? 5 : 8, 0, 0), Cursor = Cursors.Hand, Background = Brushes.Transparent };
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(22) });
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            string rankColor = i == 0 ? "#E5484D" : i == 1 ? "#F97316" : i == 2 ? "#F59E0B" : null;
            var rank = Ui.Text((i + 1).ToString(), compact ? 12.5 : 14, rankColor ?? "TextMuted", bold: i < 3, wrap: false);
            rank.VerticalAlignment = VerticalAlignment.Top;
            rank.Margin = new Thickness(0, 1, 0, 0);
            row.Children.Add(rank);
            var sp = new StackPanel();
            var line1 = new StackPanel { Orientation = Orientation.Horizontal };
            var tag = Ui.Text(t.Tag, compact ? 12.5 : 13.5, "TextPrimary", bold: true, wrap: false, trim: true);
            tag.MaxWidth = compact ? 168 : 380;
            line1.Children.Add(tag);
            if (!string.IsNullOrEmpty(t.Kind))
            {
                string bg = t.Kind == "沸" ? "Danger" : t.Kind == "热" ? "Accent" : "Success";
                var kind = Ui.Pill(t.Kind, bg, "White", 9.5, 5, 1);
                kind.Margin = new Thickness(5, 0, 0, 0);
                line1.Children.Add(kind);
                if (!compact) { var rd = Ui.Text(t.Reads + " 阅读", 11, "TextMuted", wrap: false); rd.Margin = new Thickness(8, 0, 0, 0); line1.Children.Add(rd); }
            }
            sp.Children.Add(line1);
            if (compact) sp.Children.Add(Ui.Text(t.Reads + " 阅读", 10.5, "TextMuted", wrap: false));
            var desc = Ui.Text(t.Desc, compact ? 11 : 12, "TextSecondary", wrap: false, trim: true);
            desc.Margin = new Thickness(0, 1, 0, 0);
            sp.Children.Add(desc);
            Grid.SetColumn(sp, 1);
            row.Children.Add(sp);
            row.MouseEnter += (_, _) => row.Background = Ui.BrushOf("Hover");
            row.MouseLeave += (_, _) => row.Background = Brushes.Transparent;
            row.MouseLeftButtonUp += (_, e) => { StartSearch(t.Tag); e.Handled = true; };
            parent.Children.Add(row);
        }
    }

    // ==================== 页面框架 ====================

    private void RenderAll()
    {
        BuildSidebar();
        BuildRightPanel();
        RenderPageHeaderAndChips();
        RenderPageBody();
        UpdateStatusVisual();
    }

    private void RefreshAfterAction()
    {
        double off = FeedScroll.VerticalOffset;
        BuildSidebar();
        BuildRightPanel();
        RenderPageHeaderAndChips();
        RenderPageBody();
        Dispatcher.BeginInvoke(new Action(() => FeedScroll.ScrollToVerticalOffset(off)), DispatcherPriority.Loaded);
    }

    private void RefreshChrome()
    {
        BuildSidebar();
        BuildRightPanel();
    }

    private void GoPage(string p)
    {
        _page = p;
        if (p == "profile") _profileUserId = _st.S.CurrentUserId;
        if (p == "messages") _noticeTab = "all";
        if (p != "search")
        {
            _suppressSearch = true;
            SearchBox.Text = "";
            _query = "";
            _suppressSearch = false;
            UpdatePlaceholder();
        }
        RenderAll();
        FeedScroll.ScrollToTop();
    }

    private void StartSearch(string q)
    {
        _query = q;
        _page = "search";
        _suppressSearch = true;
        SearchBox.Text = q;
        _suppressSearch = false;
        UpdatePlaceholder();
        RenderAll();
        FeedScroll.ScrollToTop();
    }

    private void ShowUserProfile(string uid)
    {
        if (string.IsNullOrEmpty(uid) || !_st.Data.Users.ContainsKey(uid)) uid = _st.S.CurrentUserId;
        _profileUserId = uid;
        if (_st.IsLive && uid.StartsWith("wb_")) _st.LoadLiveUserTimeline(uid.Substring(3));
        _page = "profile";
        _suppressSearch = true; SearchBox.Text = ""; _suppressSearch = false; UpdatePlaceholder();
        RenderAll();
        FeedScroll.ScrollToTop();
    }

    private void SetPageHeader(string title, string subtitle, string demoTag = null)
    {
        demoTag ??= _st.IsLive ? "真实微博" : "离线演示";
        PageTitle.Text = title;
        PageSubtitle.Text = subtitle;
        DemoTagText.Text = demoTag;
    }

    private Button Chip(string text, bool active, Action click)
    {
        var btn = new Button
        {
            Style = (Style)Ui.Res("ChipButton"), Content = text, Height = 30, Margin = new Thickness(4, 0, 0, 0),
            FontWeight = active ? FontWeights.SemiBold : FontWeights.Normal,
        };
        if (active)
        {
            btn.SetResourceReference(Control.BackgroundProperty, "ChipActiveBg");
            btn.SetResourceReference(Control.ForegroundProperty, "ChipActiveText");
        }
        else
        {
            btn.SetResourceReference(Control.BackgroundProperty, "ChipBg");
            btn.SetResourceReference(Control.ForegroundProperty, "TextSecondary");
        }
        btn.Click += (_, _) => click();
        return btn;
    }

    private void RenderPageHeaderAndChips()
    {
        PageChips.Children.Clear();
        switch (_page)
        {
            case "home":
                SetPageHeader("首页", $"关注的人 · 共 {_st.GetFeed(_filter).Count} 条 · {FilterLabel(_filter)}");
                foreach (var f in new[] { (HomeFilter.Following, "关注"), (HomeFilter.Recommend, "推荐"), (HomeFilter.Latest, "最新"), (HomeFilter.Hot, "最热") })
                {
                    var filter = f.Item1;
                    PageChips.Children.Add(Chip(f.Item2, _filter == filter, () => { _filter = filter; RenderAll(); FeedScroll.ScrollToTop(); }));
                }
                var rb = Ui.IconButton(Icons.Refresh, "刷新时间线（Ctrl+R）", () => { RefreshAfterAction(); Toast("已刷新时间线"); }, 30, 30, 16);
                rb.Margin = new Thickness(6, 0, 0, 0);
                PageChips.Children.Add(rb);
                break;
            case "following":
                SetPageHeader("我的关注", $"{_st.FollowedUsers.Count} 位关注 · {_st.Groups.Count} 个分组 · 点分组只看那拨人的微博");
                PageChips.Children.Add(Chip("全部关注", false, () => GoGroup("all")));
                foreach (var g in _st.Groups)
                {
                    string gk = g.Key;
                    PageChips.Children.Add(Chip(g.Name, false, () => GoGroup(gk)));
                }
                break;
            case "group":
                var cg = _st.GroupOf(_groupKey);
                var gmembers = _st.GroupMembers(cg);
                var gposts = _st.GetGroupFeed(_groupKey);
                string glabel = _st.GroupLabel(_groupKey);
                SetPageHeader("我的关注", _groupKey == "all"
                    ? $"全部关注 · {gposts.Count} 条微博 · 我关注的 {_st.FollowedUsers.Count} 位博主"
                    : $"{glabel} · {gmembers.Count} 位博主 · {gposts.Count} 条微博 · {cg?.Desc}");
                PageChips.Children.Add(Chip("分组总览", false, () => GoPage("following")));
                PageChips.Children.Add(Chip("全部关注", _groupKey == "all", () => GoGroup("all")));
                foreach (var g in _st.Groups)
                {
                    string gk = g.Key;
                    PageChips.Children.Add(Chip(g.Name, _groupKey == gk, () => GoGroup(gk)));
                }
                break;
            case "hot":
                SetPageHeader("发现 · 热门", _st.IsLive ? "真实公开微博（statuses/public_timeline）+ 客户端热点榜" : "微博热搜榜 + 热门微博 · 离线演示数据");
                PageChips.Children.Add(Chip("热搜榜", true, () => { }));
                break;
            case "messages":
                SetPageHeader("消息通知", $"未读 {_st.UnreadCount} 条 · 共 {_st.Data.Notifications.Count} 条");
                foreach (var tb in new[] { ("all", "全部"), ("at", "@我"), ("comment", "评论"), ("like", "赞"), ("follow", "关注") })
                {
                    string k = tb.Item1;
                    PageChips.Children.Add(Chip(tb.Item2, _noticeTab == k, () => { _noticeTab = k; RenderAll(); }));
                }
                var readBtn = Chip("全部已读", false, () => { _st.MarkAllRead(); RefreshAfterAction(); Toast("已全部标为已读"); });
                PageChips.Children.Add(readBtn);
                break;
            case "profile":
                var pu = _st.UserOf(_profileUserId ?? _st.S.CurrentUserId);
                SetPageHeader("我的微博", $"@{pu.Handle} · {pu.Role}");
                break;
            case "favorites":
                SetPageHeader("我的收藏", $"共 {_st.Data.Posts.Count(p => p.Favorited)} 条 · 收藏的内容会保存在本地");
                break;
            case "later":
                SetPageHeader("稍后再看", $"共 {_st.Data.Posts.Count(p => p.Later)} 条 · 稍后慢慢看");
                break;
            case "drafts":
                SetPageHeader("草稿箱", $"{_st.DraftCount} 篇草稿 · {_st.ScheduledCount} 条定时发布");
                PageChips.Children.Add(Chip("新建草稿", false, () => ShowComposer()));
                break;
            case "search":
                int pn = _st.SearchPosts(_query).Count;
                SetPageHeader("搜索", $"“{_query}” · 找到 {pn} 条微博 · {_st.SearchUsers(_query).Count} 位用户 · {_st.SearchTrends(_query).Count} 个话题");
                PageChips.Children.Add(Chip("返回首页", false, () => GoPage("home")));
                break;
        }
        ApplyNavStates();
    }

    private static string FilterLabel(HomeFilter f) => f switch { HomeFilter.Recommend => "推荐", HomeFilter.Latest => "最新", HomeFilter.Hot => "最热", _ => "关注" };

    private double _savedScroll;

    private void RenderPageBody()
    {
        FeedPanel.Children.Clear();
        switch (_page)
        {
            case "home": BuildHome(); break;
            case "following": BuildFollowing(); break;
            case "group": BuildGroupFeed(); break;
            case "hot": BuildHot(); break;
            case "messages": BuildMessages(); break;
            case "profile": BuildProfile(); break;
            case "favorites": BuildPostList(_st.Data.Posts.Where(p => p.Favorited).OrderByDescending(p => p.CreatedAt).ToList(), "还没有收藏的微博", "刷到喜欢的微博，点一下星星就会出现在这里。", showPin: false); break;
            case "later": BuildPostList(_st.Data.Posts.Where(p => p.Later).OrderByDescending(p => p.CreatedAt).ToList(), "稍后再看是空的", "点微博下方的书签图标，把想稍后读的内容存到这里。", showPin: false); break;
            case "drafts": BuildDrafts(); break;
            case "search": BuildSearch(); break;
        }
        ApplyNavStates();
    }

    private void AddCard(UIElement card, double marginBottom = 12)
    {
        if (card is FrameworkElement fe) fe.Margin = new Thickness(0, 0, 0, marginBottom);
        FeedPanel.Children.Add(card);
    }

    private void AddEndMark(string text = null)
    {
        text ??= _st.IsLive ? "数据来自微博开放平台 api.weibo.com · 桌面微博 C# 原生版" : "没有更多啦 · 离线演示数据，全部为虚构内容";
        var tb = Ui.Text(text, 11.5, "TextMuted");
        tb.HorizontalAlignment = HorizontalAlignment.Center;
        tb.Margin = new Thickness(0, 8, 0, 16);
        FeedPanel.Children.Add(tb);
    }

    private StackPanel EmptyState(string title, string sub)
    {
        var sp = new StackPanel { HorizontalAlignment = HorizontalAlignment.Center, Margin = new Thickness(0, 46, 0, 40) };
        var bmp = Ui.LoadBitmap(_st.AssetPath("assets/legacy/bluebird-2013-128.png"));
        if (bmp != null) sp.Children.Add(new Image { Source = bmp, Width = 72, Height = 72, Opacity = 0.8, HorizontalAlignment = HorizontalAlignment.Center });
        var t = Ui.Text(title, 15, "TextSecondary", bold: true); t.HorizontalAlignment = HorizontalAlignment.Center; t.Margin = new Thickness(0, 10, 0, 0);
        var s = Ui.Text(sub, 12.5, "TextMuted"); s.HorizontalAlignment = HorizontalAlignment.Center; s.Margin = new Thickness(0, 4, 0, 0);
        sp.Children.Add(t); sp.Children.Add(s);
        return sp;
    }

    private void BuildHome()
    {
        _st.FlushDueScheduled();
        var posts = _st.GetFeed(_filter);
        foreach (var p in posts)
        {
            FeedPanel.Children.Add(new PostCard(_st, p, _act, expanded: _expandedPostIds.Contains(p.Id)));
        }
        AddEndMark($"已加载全部 {posts.Count} 条微博 · 下拉刷新（Ctrl+R）");
    }

    private readonly HashSet<string> _expandedPostIds = new();

    private void GoGroup(string key)
    {
        _groupKey = string.IsNullOrEmpty(key) ? "all" : key;
        _page = "group";
        RenderAll();
        FeedScroll.ScrollToTop();
    }

    /// <summary>“我的关注”总览：关注的人 + 全部分组卡片。</summary>
    private void BuildFollowing()
    {
        _st.FlushDueScheduled();
        var followed = _st.FollowedUsers;
        var allPosts = _st.GetGroupFeed("all");

        // 概览
        var ov = new StackPanel();
        var head = new StackPanel { Orientation = Orientation.Horizontal };
        var ic = Icons.Make(Icons.People, 18, "AccentText"); ic.Margin = new Thickness(0, 0, 8, 0);
        head.Children.Add(ic);
        head.Children.Add(Ui.Text("我关注的人", 15.5, "TextPrimary", bold: true, wrap: false));
        var cnt = Ui.Pill($"{followed.Count} 位", "AccentSoft", "AccentText", 10.5, 7, 1.5);
        cnt.Margin = new Thickness(8, 0, 0, 0);
        head.Children.Add(cnt);
        ov.Children.Add(head);
        var sub = Ui.Text($"共 {allPosts.Count} 条微博 · 分在 {_st.Groups.Count} 个分组里；点下面的分组只看那拨人的更新。", 12.5, "TextSecondary", lineHeight: 19);
        sub.Margin = new Thickness(0, 6, 0, 0);
        ov.Children.Add(sub);
        var avWrap = new WrapPanel { Margin = new Thickness(0, 10, 0, 0) };
        foreach (var u in followed)
        {
            var cell = new StackPanel { Width = 54, Margin = new Thickness(0, 0, 6, 4), Cursor = Cursors.Hand, ToolTip = "@" + u.Handle };
            var av = Ui.Avatar(_st.AssetPath(u.Avatar), 36);
            av.HorizontalAlignment = HorizontalAlignment.Center;
            cell.Children.Add(av);
            var nm = Ui.Text(u.Name, 10.5, "TextSecondary", wrap: false, trim: true);
            nm.HorizontalAlignment = HorizontalAlignment.Center;
            nm.Margin = new Thickness(0, 4, 0, 0);
            nm.MaxWidth = 54;
            cell.Children.Add(nm);
            string uid = u.Id;
            cell.MouseLeftButtonUp += (_, e) => { ShowUserProfile(uid); e.Handled = true; };
            avWrap.Children.Add(cell);
        }
        ov.Children.Add(avWrap);
        var allBtn = Ui.Button($"查看全部关注时间线（{allPosts.Count}）", true, Icons.Send, () => GoGroup("all"), 12.5, 34, 14);
        allBtn.HorizontalAlignment = HorizontalAlignment.Left;
        allBtn.Margin = new Thickness(0, 8, 0, 0);
        ov.Children.Add(allBtn);
        AddCard(Ui.Card(ov, new Thickness(18, 14, 18, 16)));

        var sec = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(4, 4, 0, 10) };
        sec.Children.Add(Ui.Text("我的分组", 15.5, "TextPrimary", bold: true, wrap: false));
        var secHint = Ui.Text("  共 " + _st.Groups.Count + " 个", 12, "TextMuted", wrap: false);
        secHint.VerticalAlignment = VerticalAlignment.Center;
        sec.Children.Add(secHint);
        FeedPanel.Children.Add(sec);

        foreach (var g in _st.Groups)
        {
            var gg = g;
            var members = _st.GroupMembers(gg);
            var posts = _st.GroupPosts(gg);
            var card = new StackPanel();
            var top = new Grid();
            top.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            top.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            var nameRow = new StackPanel { Orientation = Orientation.Horizontal };
            var dot = new Border { Width = 8, Height = 8, CornerRadius = new CornerRadius(4), Background = Ui.BrushOf("Accent"), Margin = new Thickness(0, 0, 8, 0), VerticalAlignment = VerticalAlignment.Center };
            nameRow.Children.Add(dot);
            nameRow.Children.Add(Ui.Text(gg.Name, 15, "TextPrimary", bold: true, wrap: false));
            var mp = Ui.Pill($"{(members.Count == 0 ? 0 : members.Count)} 位博主", "ChipBg", "TextSecondary", 10.5, 7, 1.5);
            mp.Margin = new Thickness(8, 0, 0, 0);
            nameRow.Children.Add(mp);
            var np = Ui.Pill($"{posts.Count} 条微博", "AccentSoft", "AccentText", 10.5, 7, 1.5);
            np.Margin = new Thickness(6, 0, 0, 0);
            nameRow.Children.Add(np);
            top.Children.Add(nameRow);
            var go = Ui.Button("进入分组", false, Icons.Send, () => GoGroup(gg.Key), 11.5, 28, 10);
            Grid.SetColumn(go, 1);
            top.Children.Add(go);
            card.Children.Add(top);

            var desc = Ui.Text(gg.Desc, 12, "TextSecondary", wrap: false);
            desc.Margin = new Thickness(16, 5, 0, 0);
            card.Children.Add(desc);

            // 成员头像
            var mrow = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(16, 9, 0, 0) };
            foreach (var u in members.Take(6))
            {
                var av = Ui.Avatar(_st.AssetPath(u.Avatar), 26);
                av.Margin = new Thickness(0, 0, 6, 0);
                av.ToolTip = u.Name;
                mrow.Children.Add(av);
                mrow.Children.Add(Ui.Text(u.Name, 11.5, "TextSecondary", wrap: false));
            }
            card.Children.Add(mrow);

            // 最新一条
            if (posts.Count > 0)
            {
                var latest = posts[0];
                var lu = _st.UserOf(latest.AuthorId);
                string excerpt = (latest.Text ?? "").Replace("\r", " ").Replace("\n", " ");
                if (excerpt.Length > 56) excerpt = excerpt.Substring(0, 56) + "…";
                var quote = new Border { CornerRadius = new CornerRadius(10), Padding = new Thickness(10, 7, 10, 7), Margin = new Thickness(0, 10, 0, 0), Cursor = Cursors.Hand };
                quote.SetResourceReference(Border.BackgroundProperty, "QuoteBg");
                quote.SetResourceReference(Border.BorderBrushProperty, "QuoteBorder");
                quote.BorderThickness = new Thickness(1);
                var qs = new StackPanel();
                var l1 = new StackPanel { Orientation = Orientation.Horizontal };
                l1.Children.Add(Ui.Text(lu.Name, 12, "TextPrimary", bold: true, wrap: false));
                var tm = Ui.Text("  ·  " + AppState.RelTime(latest.CreatedAt), 11, "TextMuted", wrap: false);
                tm.VerticalAlignment = VerticalAlignment.Center;
                l1.Children.Add(tm);
                qs.Children.Add(l1);
                var ex = Ui.Text(excerpt, 12, "TextSecondary", wrap: false, trim: true);
                ex.Margin = new Thickness(0, 3, 0, 0);
                qs.Children.Add(ex);
                quote.Child = qs;
                quote.MouseLeftButtonUp += (_, e) => ShowDetail(latest);
                card.Children.Add(quote);
            }
            else
            {
                var none = Ui.Text("这个分组暂时还没有微博。", 12, "TextMuted");
                none.Margin = new Thickness(16, 10, 0, 0);
                card.Children.Add(none);
            }
            var wrap = Ui.Card(card, new Thickness(16, 13, 16, 14));
            wrap.Cursor = Cursors.Hand;
            wrap.MouseLeftButtonUp += (_, e) =>
            {
                if (e.OriginalSource is DependencyObject d && IsInsideButton(d)) return;
                GoGroup(gg.Key);
                e.Handled = true;
            };
            AddCard(wrap);
        }
        AddEndMark("关注分组为本地演示数据，可在 data/demo.json 中扩展");
    }

    private static bool IsInsideButton(DependencyObject d)
    {
        try
        {
            while (d != null)
            {
                if (d is ButtonBase) return true;
                d = d is Visual || d is System.Windows.Media.Media3D.Visual3D
                    ? VisualTreeHelper.GetParent(d)
                    : LogicalTreeHelper.GetParent(d);
            }
        }
        catch { }
        return false;
    }

    private void BuildGroupFeed()
    {
        _st.FlushDueScheduled();
        var g = _groupKey == "all" ? null : _st.GroupOf(_groupKey);
        var posts = _st.GetGroupFeed(_groupKey);
        if (g != null)
        {
            var mini = BuildGroupBanner(g, posts);
            FeedPanel.Children.Add(mini);
        }
        if (posts.Count == 0)
        {
            FeedPanel.Children.Add(EmptyState("这个分组还没有微博", "去“分组总览”看看其他分组，或者回到首页。"));
            return;
        }
        foreach (var p in posts)
            FeedPanel.Children.Add(new PostCard(_st, p, _act, expanded: _expandedPostIds.Contains(p.Id)));
        AddEndMark($"已加载「{_st.GroupLabel(_groupKey)}」全部 {posts.Count} 条微博");
    }

    private FrameworkElement BuildGroupBanner(FeedGroup g, List<Post> posts)
    {
        var members = _st.GroupMembers(g);
        var sp = new StackPanel();
        var row = new StackPanel { Orientation = Orientation.Horizontal };
        var ic = Icons.Make(Icons.People, 15, "AccentText"); ic.Margin = new Thickness(0, 0, 7, 0);
        row.Children.Add(ic);
        row.Children.Add(Ui.Text(g.Name, 14.5, "TextPrimary", bold: true, wrap: false));
        var p1 = Ui.Pill($"{members.Count} 位博主", "AccentSoft", "AccentText", 10.5, 7, 1.5); p1.Margin = new Thickness(8, 0, 0, 0);
        row.Children.Add(p1);
        var p2 = Ui.Pill($"共 {posts.Count} 条", "ChipBg", "TextSecondary", 10.5, 7, 1.5); p2.Margin = new Thickness(6, 0, 0, 0);
        row.Children.Add(p2);
        sp.Children.Add(row);
        var desc = Ui.Text(g.Desc + " · " + string.Join("、", members.Select(m => "@" + m.Name)), 12, "TextSecondary", wrap: false, trim: true);
        desc.Margin = new Thickness(0, 6, 0, 0);
        sp.Children.Add(desc);
        var card = Ui.Card(sp, new Thickness(16, 11, 16, 11), 14);
        card.Margin = new Thickness(0, 0, 0, 10);
        return card;
    }

    private void BuildHot()
    {
        var sp = new StackPanel();
        var head = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 0, 0, 6) };
        var hi = Icons.Make(Icons.Fire, 17, "AccentText"); hi.Margin = new Thickness(0, 0, 7, 0);
        head.Children.Add(hi);
        head.Children.Add(Ui.Text("微博热搜榜", 15.5, "TextPrimary", bold: true));
        var hint = Ui.Text(_st.IsLive ? "热点话题为客户端内置榜单；下方“正在热议”来自真实公开微博" : "演示数据，点击话题可搜索相关微博", 11.5, "TextMuted"); hint.Margin = new Thickness(10, 2, 0, 0);
        head.Children.Add(hint);
        sp.Children.Add(head);
        AddTrendRows(sp, 10, compact: false);
        AddCard(Ui.Card(sp, new Thickness(18, 14, 18, 16)));

        var hotTitle = Ui.Text("正在热议", 15.5, "TextPrimary", bold: true);
        hotTitle.Margin = new Thickness(4, 6, 0, 10);
        FeedPanel.Children.Add(hotTitle);
        foreach (var p in _st.GetFeed(HomeFilter.Hot).Where(p => !_st.IsLive || !p.AuthorId.StartsWith("wb_") || _st.Data.Users.Values.Any(u => u.Id == p.AuthorId)).Take(12))
            FeedPanel.Children.Add(new PostCard(_st, p, _act, expanded: _expandedPostIds.Contains(p.Id)));
        AddEndMark();
    }

    private void BuildMessages()
    {
        var list = _st.Data.Notifications.AsEnumerable();
        if (_noticeTab != "all") list = list.Where(n => n.Type == _noticeTab);
        var ordered = list.OrderBy(n => n.Read).ThenByDescending(n => n.CreatedAt).ToList();
        if (ordered.Count == 0) { FeedPanel.Children.Add(EmptyState("这里还没有消息", "切换到其他分类看看吧。")); return; }

        var sp = new StackPanel();
        for (int i = 0; i < ordered.Count; i++)
        {
            var n = ordered[i];
            var u = _st.UserOf(n.UserId);
            var row = new Grid { Margin = new Thickness(0, i == 0 ? 0 : 2, 0, 0), Cursor = Cursors.Hand, Background = Brushes.Transparent };
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            var av = Ui.Avatar(_st.AssetPath(u.Avatar), 40);
            av.VerticalAlignment = VerticalAlignment.Top;
            row.Children.Add(av);
            var mid = new StackPanel { Margin = new Thickness(10, 0, 8, 0) };
            var l1 = new StackPanel { Orientation = Orientation.Horizontal };
            l1.Children.Add(Ui.Text(u.Name, 13.5, "TextPrimary", bold: true, wrap: false));
            string typeLabel = n.Type switch { "at" => "@了我", "comment" => "评论了", "like" => "赞了", "follow" => "关注了", _ => "通知" };
            var tp = Ui.Pill(typeLabel, "AccentSoft", "AccentText", 10, 6, 1.5);
            tp.Margin = new Thickness(6, 0, 0, 0);
            l1.Children.Add(tp);
            if (!n.Read)
            {
                var dot = new Ellipse { Width = 7, Height = 7, Fill = Ui.BrushOf("Accent"), Margin = new Thickness(6, 0, 0, 0), VerticalAlignment = VerticalAlignment.Center };
                l1.Children.Add(dot);
            }
            mid.Children.Add(l1);
            var txt = Ui.Text(n.Text, 13, "TextSecondary", lineHeight: 20);
            txt.Margin = new Thickness(0, 4, 0, 0);
            mid.Children.Add(txt);
            Grid.SetColumn(mid, 1);
            row.Children.Add(mid);
            var tm = Ui.Text(AppState.RelTime(n.CreatedAt), 11.5, "TextMuted", wrap: false);
            tm.VerticalAlignment = VerticalAlignment.Top;
            tm.Margin = new Thickness(0, 3, 0, 0);
            Grid.SetColumn(tm, 2);
            row.Children.Add(tm);
            row.MouseEnter += (_, _) => row.Background = Ui.BrushOf("Hover");
            row.MouseLeave += (_, _) => row.Background = Brushes.Transparent;
            row.MouseLeftButtonUp += (_, e) =>
            {
                n.Read = true;
                _st.Save();
                var post = n.PostId != null ? _st.PostOf(n.PostId) : null;
                if (post != null) ShowDetail(post);
                RefreshAfterAction();
                e.Handled = true;
            };
            sp.Children.Add(new Border { Child = row, Padding = new Thickness(8, 10, 8, 10), CornerRadius = new CornerRadius(10) });
        }
        AddCard(Ui.Card(sp, new Thickness(12, 10, 12, 10)));
        AddEndMark(_st.IsLive ? "消息来自真实微博的 @ 我的与评论我的（comments/to_me、statuses/mentions）" : "消息通知为演示数据");
    }

    private void BuildProfile()
    {
        string uid = _profileUserId ?? _st.S.CurrentUserId;
        var u = _st.UserOf(uid);
        bool isMe = uid == _st.S.CurrentUserId;

        var sp = new StackPanel();
        // 横幅
        var banner = new Border
        {
            Height = 86, CornerRadius = new CornerRadius(14), ClipToBounds = true,
            Background = Theme.IsClassic ? Ui.G("#63B3E8", "#2E86C8") : Ui.G("#FFB65C", "#FF7A1A"),
        };
        var bg = new Grid();
        bg.Children.Add(banner);
        var bird = Ui.LoadBitmap(_st.AssetPath("assets/brand/bluebird.png"));
        if (bird != null) bg.Children.Add(new Image { Source = bird, Width = 92, Height = 92, Opacity = 0.22, HorizontalAlignment = HorizontalAlignment.Right, VerticalAlignment = VerticalAlignment.Center, Margin = new Thickness(0, 0, 24, 0) });
        var wm = new TextBlock { Text = "2013 → 2026", FontSize = 22, FontWeight = FontWeights.Bold, Foreground = new SolidColorBrush(Color.FromArgb(70, 255, 255, 255)), VerticalAlignment = VerticalAlignment.Center, HorizontalAlignment = HorizontalAlignment.Right, Margin = new Thickness(0, 0, 132, 0) };
        bg.Children.Add(wm);
        sp.Children.Add(bg);

        var av = Ui.Avatar(_st.AssetPath(u.Avatar), 66);
        av.BorderBrush = Ui.BrushOf("CardBg");
        av.BorderThickness = new Thickness(3);
        av.HorizontalAlignment = HorizontalAlignment.Left;
        av.Margin = new Thickness(18, -34, 0, 0);
        sp.Children.Add(av);

        var nameRow = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(18, 6, 16, 0) };
        nameRow.Children.Add(Ui.Text(u.Name, 18, "TextPrimary", bold: true, wrap: false));
        if (!string.IsNullOrEmpty(u.Verified))
        {
            var vb = new Border { Width = 17, Height = 17, CornerRadius = new CornerRadius(9), Margin = new Thickness(6, 0, 0, 0), Background = Ui.BrushOf(u.Verified == "yellow" ? "Gold" : "Accent"), Child = Icons.Make(Icons.Check, 10, "White") };
            nameRow.Children.Add(vb);
        }
        var role = Ui.Pill(u.Role, "ChipBg", "TextSecondary", 10.5, 7, 2);
        role.Margin = new Thickness(8, 0, 0, 0);
        nameRow.Children.Add(role);
        sp.Children.Add(nameRow);

        var handle = Ui.Text($"@{u.Handle} · {u.Bio}", 12.5, "TextSecondary", lineHeight: 20);
        handle.Margin = new Thickness(18, 5, 18, 0);
        sp.Children.Add(handle);

        // 数据行 + 操作按钮
        var bottom = new Grid { Margin = new Thickness(18, 10, 16, 0) };
        bottom.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        bottom.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        var stats = new StackPanel { Orientation = Orientation.Horizontal };
        foreach (var stt in new[] { ("关注", u.Friends), ("粉丝", u.Followers), ("微博", u.Posts) })
        {
            var one = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 0, 16, 0) };
            one.Children.Add(Ui.Text(stt.Item1 + " ", 12, "TextMuted", wrap: false));
            one.Children.Add(Ui.Text(AppState.Num(stt.Item2), 13.5, "TextPrimary", bold: true, wrap: false));
            stats.Children.Add(one);
        }
        bottom.Children.Add(stats);
        var btns = new StackPanel { Orientation = Orientation.Horizontal };
        if (isMe)
        {
            if (_st.IsLive)
            {
                btns.Children.Add(Ui.Button(_st.IsLive ? "编辑资料（打开微博）" : "编辑资料", false, Icons.Edit, () => OpenExternal("https://weibo.com"), 12.5, 32, 12));
            }
            else btns.Children.Add(Ui.Button("编辑资料", false, Icons.Edit, () => Toast("演示模式：资料已是最新"), 12.5, 32, 12));
        }
        else
        {
            bool followed = u.Followed;
            btns.Children.Add(Ui.Button(followed ? "已关注" : "+ 关注", !followed, followed ? null : Icons.Plus, () =>
            {
                if (_st.IsLive)
                {
                    LiveAware(() => _st.LiveToggleFollow(u), u.Followed ? "已关注 " + u.Name : "已取消关注");
                    RefreshAfterAction();
                    return;
                }
                u.Followed = !u.Followed;
                if (u.Followed) u.Followers++; else u.Followers = Math.Max(0, u.Followers - 1);
                _st.Save(); RefreshAfterAction(); Toast(u.Followed ? "已关注 " + u.Name : "已取消关注");
            }, 12.5, 32, 12));
        }
        Grid.SetColumn(btns, 1);
        bottom.Children.Add(btns);
        sp.Children.Add(bottom);

        var card = Ui.Card(sp, new Thickness(0, 0, 0, 10));
        card.Padding = new Thickness(0, 0, 0, 14);
        card.ClipToBounds = true;
        AddCard(card, 12);

        var mine = _st.Data.Posts.Where(p => p.AuthorId == uid).OrderByDescending(p => p.CreatedAt).ToList();
        var tabLabel = Ui.Text($"TA 的微博 · {mine.Count}", 13.5, "AccentText", bold: true);
        tabLabel.Margin = new Thickness(4, 2, 0, 8);
        FeedPanel.Children.Add(tabLabel);
        if (mine.Count == 0)
            FeedPanel.Children.Add(EmptyState("还没有发过微博", "点击左侧「发微博」写下第一条吧。"));
        else
            foreach (var p in mine) FeedPanel.Children.Add(new PostCard(_st, p, _act, expanded: _expandedPostIds.Contains(p.Id)));
        AddEndMark(_st.IsLive ? $"@{u.Handle} 的主页 · 真实微博数据" : $"@{u.Handle} 的主页 · 离线演示数据");
    }

    private void BuildPostList(List<Post> posts, string emptyTitle, string emptySub, bool showPin = true)
    {
        if (posts.Count == 0) { FeedPanel.Children.Add(EmptyState(emptyTitle, emptySub)); return; }
        foreach (var p in posts) FeedPanel.Children.Add(new PostCard(_st, p, _act, expanded: _expandedPostIds.Contains(p.Id)));
        AddEndMark($"共 {posts.Count} 条");
    }

    private void BuildDrafts()
    {
        bool any = false;
        if (_st.Data.Drafts.Count > 0)
        {
            any = true;
            var h = Ui.Text($"草稿 · {_st.Data.Drafts.Count}", 13.5, "TextPrimary", bold: true);
            h.Margin = new Thickness(4, 2, 0, 8);
            FeedPanel.Children.Add(h);
            foreach (var d in _st.Data.Drafts.OrderByDescending(x => x.UpdatedAt).ToList())
            {
                var copy = d;
                var sp = new StackPanel();
                var top = new StackPanel { Orientation = Orientation.Horizontal };
                top.Children.Add(Ui.Pill("草稿", "ChipBg", "TextSecondary", 10.5, 7, 2));
                var tm = Ui.Text("更新于 " + AppState.RelTime(d.UpdatedAt), 11.5, "TextMuted", wrap: false);
                tm.Margin = new Thickness(8, 0, 0, 0);
                top.Children.Add(tm);
                sp.Children.Add(top);
                var txt = Ui.RichText(d.Text, 14, 23);
                txt.Margin = new Thickness(0, 8, 0, 0);
                sp.Children.Add(txt);
                if (d.Images.Count > 0)
                {
                    var imgs = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 8, 0, 0) };
                    foreach (var im in d.Images.Take(4))
                    {
                        var tb = new Border { Width = 62, Height = 46, CornerRadius = new CornerRadius(8), Margin = new Thickness(0, 0, 6, 0), ClipToBounds = true, Background = Ui.BrushOf("InputBg"), Child = Ui.Image(_st.AssetPath(im), Stretch.UniformToFill, 160) };
                        imgs.Children.Add(tb);
                    }
                    sp.Children.Add(imgs);
                }
                var bar = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 10, 0, 0) };
                bar.Children.Add(Ui.Button("继续编辑", true, Icons.Edit, () => ShowComposer(draft: copy), 12.5, 32, 12));
                var del = Ui.Button("删除", false, null, () => { _st.DeleteDraft(copy.Id); RefreshAfterAction(); Toast("草稿已删除"); }, 12.5, 32, 12);
                del.Margin = new Thickness(8, 0, 0, 0);
                bar.Children.Add(del);
                sp.Children.Add(bar);
                AddCard(Ui.Card(sp, new Thickness(18, 14, 18, 14)));
            }
        }
        if (_st.Data.Scheduled.Count > 0)
        {
            any = true;
            var h = Ui.Text($"定时发布 · {_st.Data.Scheduled.Count}", 13.5, "TextPrimary", bold: true);
            h.Margin = new Thickness(4, 8, 0, 8);
            FeedPanel.Children.Add(h);
            foreach (var s in _st.Data.Scheduled.OrderBy(x => x.ScheduledAt).ToList())
            {
                var item = s;
                var sp = new StackPanel();
                var top = new StackPanel { Orientation = Orientation.Horizontal };
                top.Children.Add(Ui.Pill("定时", "AccentSoft", "AccentText", 10.5, 7, 2));
                var tm = Ui.Text($"{item.ScheduledAt:MM月dd日 HH:mm} 自动发布 · {AppState.RelTime(item.CreatedAt)}创建", 11.5, "TextMuted", wrap: false);
                tm.Margin = new Thickness(8, 0, 0, 0);
                top.Children.Add(tm);
                sp.Children.Add(top);
                var txt = Ui.RichText(item.Text, 14, 23);
                txt.Margin = new Thickness(0, 8, 0, 0);
                sp.Children.Add(txt);
                var bar = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 10, 0, 0) };
                bar.Children.Add(Ui.Button("立即发布", true, Icons.Send, () =>
                {
                    _st.PublishScheduledNow(item.Id);
                    RefreshAfterAction();
                    Toast("已立即发布");
                }, 12.5, 32, 12));
                var del = Ui.Button("取消定时", false, null, () => { _st.DeleteScheduled(item.Id); RefreshAfterAction(); Toast("已取消定时发布"); }, 12.5, 32, 12);
                del.Margin = new Thickness(8, 0, 0, 0);
                bar.Children.Add(del);
                sp.Children.Add(bar);
                AddCard(Ui.Card(sp, new Thickness(18, 14, 18, 14)));
            }
        }
        if (!any) FeedPanel.Children.Add(EmptyState("草稿箱是空的", "发微博时点「存草稿」或「定时发布」，就会出现在这里。"));
        AddEndMark();
    }

    private void BuildSearch()
    {
        string q = _query;
        var users = _st.SearchUsers(q);
        var trends = _st.SearchTrends(q);
        var posts = _st.SearchPosts(q);

        if (users.Count > 0)
        {
            var sp = new StackPanel();
            var h = Ui.Text($"相关用户 · {users.Count}", 13.5, "TextPrimary", bold: true);
            h.Margin = new Thickness(0, 0, 0, 6);
            sp.Children.Add(h);
            foreach (var u in users)
            {
                var user = u;
                var row = new Grid { Cursor = Cursors.Hand, Margin = new Thickness(0, 4, 0, 0), Background = Brushes.Transparent };
                row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
                row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
                row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
                row.Children.Add(Ui.Avatar(_st.AssetPath(u.Avatar), 40));
                var mid = new StackPanel { Margin = new Thickness(10, 0, 0, 0), VerticalAlignment = VerticalAlignment.Center };
                mid.Children.Add(Ui.Text(u.Name + "  @" + u.Handle, 13.5, "TextPrimary", bold: true, wrap: false));
                mid.Children.Add(Ui.Text(u.Role + " · " + u.Bio, 11.5, "TextSecondary", wrap: false, trim: true));
                Grid.SetColumn(mid, 1); row.Children.Add(mid);
                var open = Ui.Button("查看主页", false, null, () => ShowUserProfile(user.Id), 12, 28, 10);
                Grid.SetColumn(open, 2); row.Children.Add(open);
                row.MouseLeftButtonUp += (_, e) => { if (e.OriginalSource is not Button) ShowUserProfile(user.Id); e.Handled = true; };
                sp.Children.Add(row);
            }
            AddCard(Ui.Card(sp, new Thickness(16, 12, 16, 12)));
        }
        if (trends.Count > 0)
        {
            var sp = new StackPanel();
            var h = Ui.Text($"相关话题 · {trends.Count}", 13.5, "TextPrimary", bold: true);
            h.Margin = new Thickness(0, 0, 0, 4);
            sp.Children.Add(h);
            foreach (var t in trends)
            {
                var tr = t;
                var row = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 6, 0, 0), Cursor = Cursors.Hand };
                var tag = Ui.Text(tr.Tag, 13.5, "AccentText", bold: true, wrap: false);
                row.Children.Add(tag);
                var rd = Ui.Text("  " + tr.Reads + " 阅读 · " + tr.Desc, 12, "TextSecondary", wrap: false, trim: true);
                row.Children.Add(rd);
                row.MouseLeftButtonUp += (_, e) => { StartSearch(tr.Tag); e.Handled = true; };
                sp.Children.Add(row);
            }
            AddCard(Ui.Card(sp, new Thickness(16, 12, 16, 12)));
        }
        var ph = Ui.Text($"相关微博 · {posts.Count}", 13.5, "TextPrimary", bold: true);
        ph.Margin = new Thickness(4, 4, 0, 8);
        FeedPanel.Children.Add(ph);
        if (posts.Count == 0 && users.Count == 0 && trends.Count == 0)
        {
            FeedPanel.Children.Add(EmptyState("没有找到相关内容", "换一个关键词试试，或者搜「桌面微博」「广州」「咖啡」。"));
            return;
        }
        foreach (var p in posts) FeedPanel.Children.Add(new PostCard(_st, p, _act, expanded: _expandedPostIds.Contains(p.Id)));
        if (posts.Count == 0) FeedPanel.Children.Add(EmptyState("没有匹配的微博", "试试只搜关键词的一部分。"));
        AddEndMark(_st.IsLive ? $"搜索“{q}”的结果 · 真实微博（search/statuses）" : $"搜索“{q}”的结果 · 离线演示数据");
    }

    // ==================== 其它工具 ====================

    public void Toast(string msg)
    {
        ToastText.Text = msg;
        ToastBox.Visibility = Visibility.Visible;
        _toastTimer.Stop();
        _toastTimer.Start();
    }

    public void OpenExternal(string url)
    {
        try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); }
        catch { Toast("无法打开链接：" + url); }
    }

    private void ComposeBtn_Click(object sender, RoutedEventArgs e) => ShowComposer();

    public double ScrollOffset { get => FeedScroll.VerticalOffset; }
}