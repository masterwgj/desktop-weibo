using System.IO;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Effects;
using System.Windows.Shapes;
using System.Windows.Threading;
using Microsoft.Win32;

namespace DesktopWeibo;

public partial class MainWindow
{
    private string _activeModal = "";
    private Action _modalClosed;
    private bool _modalDimClose = true;

    // ==================== 弹层基础设施 ====================

    private Border ModalCard(UIElement child, Thickness pad)
    {
        var b = new Border
        {
            CornerRadius = new CornerRadius(18), Padding = pad, Child = child, BorderThickness = new Thickness(1),
            Effect = new DropShadowEffect { BlurRadius = 34, ShadowDepth = 8, Opacity = 0.30, Color = Colors.Black },
        };
        b.SetResourceReference(Border.BackgroundProperty, "ModalBg");
        b.SetResourceReference(Border.BorderBrushProperty, "CardBorder");
        return b;
    }

    private FrameworkElement ModalHeader(string title, string subtitle, Action close, string pill = null)
    {
        var g = new Grid { Margin = new Thickness(0, 0, 0, 10) };
        g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        g.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        var left = new StackPanel();
        var row = new StackPanel { Orientation = Orientation.Horizontal };
        row.Children.Add(Ui.Text(title, 19, "TextPrimary", bold: true, wrap: false));
        if (pill != null)
        {
            var p = Ui.Pill(pill, "AccentSoft", "AccentText", 10.5, 7, 2);
            p.Margin = new Thickness(8, 0, 0, 0);
            row.Children.Add(p);
        }
        left.Children.Add(row);
        if (!string.IsNullOrEmpty(subtitle))
        {
            var s = Ui.Text(subtitle, 12, "TextMuted");
            s.Margin = new Thickness(0, 3, 0, 0);
            left.Children.Add(s);
        }
        g.Children.Add(left);
        var x = Ui.IconButton(Icons.Close, "关闭（Esc）", close, 32, 32, 16);
        x.VerticalAlignment = VerticalAlignment.Top;
        Grid.SetColumn(x, 1);
        g.Children.Add(x);
        return g;
    }

    private void ShowModal(UIElement card, double width, string kind, bool dimClose = true)
    {
        _activeModal = kind;
        _modalDimClose = dimClose;
        _modalClosed = null;
        OverlayHost.Children.Clear();
        OverlayHost.Background = Ui.BrushOf("OverlayBg");
        var wrap = new Grid { Margin = new Thickness(22) };
        var holder = new Grid { MaxWidth = width, HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center };
        if (card is FrameworkElement fe) fe.HorizontalAlignment = HorizontalAlignment.Stretch;
        holder.Children.Add(card);
        wrap.Children.Add(holder);
        wrap.MouseLeftButtonDown += (s, e) => { if (_modalDimClose && ReferenceEquals(e.OriginalSource, wrap)) CloseModal(); };
        OverlayHost.Children.Add(wrap);
        OverlayHost.Visibility = Visibility.Visible;
    }

    public void CloseModal()
    {
        if (OverlayHost.Visibility != Visibility.Visible) return;
        OverlayHost.Visibility = Visibility.Collapsed;
        OverlayHost.Children.Clear();
        _activeModal = "";
        _modalClosed = null;
        _detailPostId = null;
    }

    // ==================== 发微博 ====================

    public void ShowComposer(string prefill = null, List<string> images = null, Draft draft = null, DateTime? scheduleAt = null)
    {
        var attached = new List<string>();
        if (draft != null && draft.Images != null) attached.AddRange(draft.Images);
        else if (images != null) attached.AddRange(images);

        bool scheduleOn = scheduleAt != null;
        var schedOptions = new (string label, DateTime at)[]
        {
            ("明天 08:00", DateTime.Now.Date.AddDays(1).AddHours(8)),
            ("明天 12:00", DateTime.Now.Date.AddDays(1).AddHours(12)),
            ("明天 20:00", DateTime.Now.Date.AddDays(1).AddHours(20)),
            ("后天 08:00", DateTime.Now.Date.AddDays(2).AddHours(8)),
        };
        DateTime schedAt = schedOptions[0].at;
        if (scheduleAt != null)
        {
            var nearest = schedOptions.OrderBy(o => Math.Abs((o.at - scheduleAt.Value).TotalMinutes)).First();
            schedAt = nearest.at;
        }

        var root = new StackPanel();
        root.Children.Add(ModalHeader("发微博", null, CloseModal, "C# 原生版 · 最多 9 图 / 2000 字"));

        // 作者行
        var me = _st.Me;
        var authorRow = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 0, 0, 10) };
        authorRow.Children.Add(Ui.Avatar(_st.AssetPath(me.Avatar), 34));
        var authorInfo = new StackPanel { Margin = new Thickness(9, 0, 0, 0), VerticalAlignment = VerticalAlignment.Center };
        authorInfo.Children.Add(Ui.Text(me.Name, 13.5, "TextPrimary", bold: true, wrap: false));
        authorInfo.Children.Add(Ui.Text($"{_st.S.Status} · 发到「{me.Name}」的微博", 11, "TextMuted", wrap: false));
        authorRow.Children.Add(authorInfo);
        root.Children.Add(authorRow);

        // 输入区
        var tb = new TextBox
        {
            Style = (Style)Ui.Res("PlainInput"), Height = 148, MaxLength = 2000, AcceptsReturn = true,
            TextWrapping = TextWrapping.Wrap, VerticalScrollBarVisibility = ScrollBarVisibility.Auto,
            Text = prefill ?? draft?.Text ?? "",
        };
        var inputBox = new Border { CornerRadius = new CornerRadius(12), Padding = new Thickness(12, 10, 12, 8), Child = tb };
        inputBox.SetResourceReference(Border.BackgroundProperty, "InputBg");
        root.Children.Add(inputBox);

        // 图片附件
        var imgPanel = new WrapPanel { Margin = new Thickness(0, 4, 0, 0) };
        root.Children.Add(imgPanel);

        // 工具条
        var toolRow = new Grid { Margin = new Thickness(0, 6, 0, 0) };
        toolRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        toolRow.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        var tools = new StackPanel { Orientation = Orientation.Horizontal };
        var countText = Ui.Text("0 / 2000", 12, "TextMuted", wrap: false);

        var imgBtn = Ui.Button("图片", false, Icons.Image, () => PickImages(attached, () => RefreshImages()), 12.5, 32, 10);
        var sampleBtn = Ui.Button("示例配图", false, Icons.Star, () =>
        {
            foreach (var s in new[] { "assets/demo/sunset.jpg", "assets/demo/dimsum.jpg", "assets/demo/cat.jpg", "assets/demo/rain.jpg" })
            {
                if (attached.Count >= 9) break;
                attached.Add(s);
            }
            RefreshImages();
        }, 12.5, 32, 10);
        sampleBtn.Margin = new Thickness(6, 0, 0, 0);
        var topicBtn = Ui.Button("插入话题", false, null, () =>
        {
            string tag = "#桌面微博重制版# ";
            if (string.IsNullOrEmpty(tb.Text) || !tb.Text.Contains(tag)) { tb.Text = tb.Text + (tb.Text.Length > 0 && !tb.Text.EndsWith("\n") ? "\n" : "") + tag; tb.CaretIndex = tb.Text.Length; tb.Focus(); }
        }, 12.5, 32, 10);
        topicBtn.Margin = new Thickness(6, 0, 0, 0);
        var schedBtn = Ui.Button("定时发布", false, Icons.Clock, null, 12.5, 32, 10);
        schedBtn.Margin = new Thickness(6, 0, 0, 0);
        tools.Children.Add(imgBtn); tools.Children.Add(sampleBtn); tools.Children.Add(topicBtn); tools.Children.Add(schedBtn);
        toolRow.Children.Add(tools);
        countText.VerticalAlignment = VerticalAlignment.Center;
        countText.Margin = new Thickness(8, 0, 2, 0);
        Grid.SetColumn(countText, 1);
        toolRow.Children.Add(countText);
        root.Children.Add(toolRow);

        // 定时面板
        var schedulePanel = new Border { CornerRadius = new CornerRadius(12), Padding = new Thickness(12, 10, 12, 10), Margin = new Thickness(0, 10, 0, 0), Visibility = scheduleOn ? Visibility.Visible : Visibility.Collapsed };
        schedulePanel.SetResourceReference(Border.BackgroundProperty, "QuoteBg");
        schedulePanel.SetResourceReference(Border.BorderBrushProperty, "QuoteBorder");
        schedulePanel.BorderThickness = new Thickness(1);
        var schedSp = new StackPanel();
        var schedHead = new StackPanel { Orientation = Orientation.Horizontal };
        var ck = Icons.Make(Icons.Clock, 14, "AccentText"); ck.Margin = new Thickness(0, 0, 6, 0);
        schedHead.Children.Add(ck);
        schedHead.Children.Add(Ui.Text("定时发布 · 选择发布时间", 12.5, "TextPrimary", bold: true));
        schedSp.Children.Add(schedHead);
        var schedRow = new WrapPanel { Margin = new Thickness(0, 6, 0, 0) };
        var schedChips = new List<Button>();
        void RefreshSchedChips()
        {
            foreach (var c in schedChips)
            {
                bool act = (DateTime)c.Tag == schedAt;
                c.SetResourceReference(Control.BackgroundProperty, act ? "Accent" : "CardBg");
                c.SetResourceReference(Control.ForegroundProperty, act ? "White" : "TextSecondary");
                c.FontWeight = act ? FontWeights.SemiBold : FontWeights.Normal;
            }
        }
        foreach (var opt in schedOptions)
        {
            var o = opt;
            var c = new Button { Style = (Style)Ui.Res("SoftButton"), Content = o.label, Height = 30, Padding = new Thickness(12, 0, 12, 0), Margin = new Thickness(0, 0, 6, 0), Tag = o.at, FontSize = 12.5 };
            c.Click += (_, _) => { schedAt = o.at; RefreshSchedChips(); };
            schedChips.Add(c);
            schedRow.Children.Add(c);
        }
        schedSp.Children.Add(schedRow);
        schedulePanel.Child = schedSp;
        root.Children.Add(schedulePanel);

        // 底部按钮
        var foot = new Grid { Margin = new Thickness(0, 14, 0, 0) };
        foot.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        foot.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        var draftBtn = Ui.Button("保存草稿", false, Icons.Bookmark, () =>
        {
            _st.SaveDraft(tb.Text, attached, draft?.Id);
            CloseModal();
            RefreshAfterAction();
            Toast("已保存到草稿箱");
        }, 13, 38, 14);
        draftBtn.HorizontalAlignment = HorizontalAlignment.Left;
        foot.Children.Add(draftBtn);

        var publishLabel = new TextBlock { Text = scheduleOn ? "定时发布" : "发布", FontSize = 14, FontWeight = FontWeights.SemiBold, VerticalAlignment = VerticalAlignment.Center };
        var publishBtn = new Button
        {
            Style = (Style)Ui.Res("PrimaryButton"), Height = 40, Padding = new Thickness(22, 0, 22, 0),
            Content = publishLabel,
        };
        Grid.SetColumn(publishBtn, 1);
        foot.Children.Add(publishBtn);
        root.Children.Add(foot);

        void RefreshImages()
        {
            imgPanel.Children.Clear();
            for (int i = 0; i < attached.Count; i++)
            {
                int idx = i;
                var g = new Grid { Width = 78, Height = 78, Margin = new Thickness(0, 6, 7, 0) };
                var bmp = Ui.LoadBitmap(_st.AssetPath(attached[i]), 320);
                var tile = new Border { CornerRadius = new CornerRadius(11), ClipToBounds = true, Background = Ui.BrushOf("InputBg") };
                if (bmp != null) tile.Background = new ImageBrush(bmp) { Stretch = System.Windows.Media.Stretch.UniformToFill };
                g.Children.Add(tile);
                var x = new Border
                {
                    Width = 20, Height = 20, CornerRadius = new CornerRadius(10), Background = new SolidColorBrush(Color.FromArgb(210, 20, 24, 36)),
                    HorizontalAlignment = HorizontalAlignment.Right, VerticalAlignment = VerticalAlignment.Top, Margin = new Thickness(0, 4, 4, 0),
                    Cursor = Cursors.Hand, Child = Icons.Make(Icons.Close, 11, "White"),
                };
                x.MouseLeftButtonUp += (_, e) => { attached.RemoveAt(idx); RefreshImages(); e.Handled = true; };
                g.Children.Add(x);
                imgPanel.Children.Add(g);
            }
            if (attached.Count < 9)
            {
                var add = new Border
                {
                    Width = 78, Height = 78, CornerRadius = new CornerRadius(11), Margin = new Thickness(0, 6, 7, 0),
                    BorderThickness = new Thickness(1.2), BorderBrush = Ui.BrushOf("CardBorder"), Background = Brushes.Transparent,
                    Cursor = Cursors.Hand, Child = Icons.Make(Icons.Plus, 20, "TextMuted"),
                };
                var dash = new Border { BorderThickness = new Thickness(1), CornerRadius = new CornerRadius(11), Margin = new Thickness(0), BorderBrush = Ui.BrushOf("CardBorder"), Child = Icons.Make(Icons.Plus, 20, "TextMuted") };
                add.Child = dash;
                add.MouseLeftButtonUp += (_, e) => { PickImages(attached, () => RefreshImages()); e.Handled = true; };
                imgPanel.Children.Add(add);
            }
        }

        void UpdateState()
        {
            int len = tb.Text.Length;
            countText.Text = $"{len} / 2000";
            countText.SetResourceReference(TextBlock.ForegroundProperty, len > 2000 ? "Danger" : "TextMuted");
            publishBtn.IsEnabled = tb.Text.Trim().Length > 0 || attached.Count > 0;
        }

        tb.TextChanged += (_, _) => UpdateState();
        schedBtn.Click += (_, _) =>
        {
            scheduleOn = !scheduleOn;
            schedulePanel.Visibility = scheduleOn ? Visibility.Visible : Visibility.Collapsed;
            publishLabel.Text = scheduleOn ? "定时发布" : "发布";
            schedBtn.SetResourceReference(Control.ForegroundProperty, scheduleOn ? "AccentText" : "TextPrimary");
            UpdateState();
        };

        publishBtn.Click += (_, _) =>
        {
            string text = tb.Text.Trim();
            if (text.Length == 0 && attached.Count == 0) return;
            if (scheduleOn)
            {
                if (draft != null) _st.DeleteDraft(draft.Id);
                _st.Schedule(text, attached, schedAt);
                CloseModal();
                RefreshAfterAction();
                Toast($"已加入定时发布：{schedAt:MM月dd日 HH:mm}");
            }
            else
            {
                var created = _st.PublishNow(text, attached);
                if (created == null)
                {
                    Toast("发布失败：" + _st.LastError);
                    _st.ClearLastError();
                    return;
                }
                if (draft != null) _st.DeleteDraft(draft.Id);
                CloseModal();
                _page = "home";
                RenderAll();
                FeedScroll.ScrollToTop();
                Toast(_st.IsLive ? "发布成功，已发布到真实微博" + (attached.Count > 1 ? "（开放平台一次仅上传第一张图）" : "") : "发布成功，已出现在首页");
            }
        };

        RefreshImages();
        RefreshSchedChips();
        UpdateState();

        // 外层：限制最大高度，窄窗口可滚动
        var scroll = new ScrollViewer
        {
            VerticalScrollBarVisibility = ScrollBarVisibility.Auto, HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled,
            Content = root, MaxHeight = Math.Max(420, SystemParameters.WorkArea.Height - 90),
        };
        ShowModal(ModalCard(scroll, new Thickness(20, 16, 20, 16)), 620, "composer", dimClose: false);
        tb.Focus();
        tb.CaretIndex = tb.Text.Length;
    }

    private void PickImages(List<string> attached, Action changed)
    {
        var dlg = new OpenFileDialog
        {
            Title = "选择图片（最多 9 张）", Multiselect = true,
            Filter = "图片文件|*.jpg;*.jpeg;*.png;*.webp;*.bmp;*.gif|所有文件|*.*",
        };
        if (dlg.ShowDialog(this) == true)
        {
            foreach (var f in dlg.FileNames)
            {
                if (attached.Count >= 9) { Toast("最多只能添加 9 张图片"); break; }
                attached.Add(f);
            }
            changed?.Invoke();
        }
    }

    // ==================== 转发 ====================

    public void ShowRepost(Post origin)
    {
        var root = new StackPanel();
        root.Children.Add(ModalHeader("转发微博", "转发后会出现在你的主页与时间线", CloseModal));

        var ou = _st.UserOf(origin.AuthorId);
        var quoteSp = new StackPanel();
        var qh = new StackPanel { Orientation = Orientation.Horizontal };
        qh.Children.Add(Ui.Avatar(_st.AssetPath(ou.Avatar), 24));
        var qn = Ui.Text("@" + ou.Name, 13, "AccentText", bold: true, wrap: false);
        qn.Margin = new Thickness(6, 0, 0, 0);
        qh.Children.Add(qn);
        var qt = Ui.Text(AppState.RelTime(origin.CreatedAt), 11.5, "TextMuted", wrap: false);
        qt.Margin = new Thickness(8, 0, 0, 0);
        qh.Children.Add(qt);
        quoteSp.Children.Add(qh);
        string ot = origin.Text ?? "";
        if (ot.Length > 120) ot = ot.Substring(0, 120) + "……";
        var qtxt = Ui.RichText(ot, 13, 21);
        qtxt.Margin = new Thickness(0, 6, 0, 0);
        quoteSp.Children.Add(qtxt);
        var quote = new Border { CornerRadius = new CornerRadius(12), Padding = new Thickness(12, 10, 12, 10), Child = quoteSp };
        quote.SetResourceReference(Border.BackgroundProperty, "QuoteBg");
        quote.SetResourceReference(Border.BorderBrushProperty, "QuoteBorder");
        quote.BorderThickness = new Thickness(1);
        quote.Margin = new Thickness(0, 0, 0, 12);
        root.Children.Add(quote);

        var tb = new TextBox { Style = (Style)Ui.Res("PlainInput"), Height = 86, Text = "转发微博", TextWrapping = TextWrapping.Wrap, AcceptsReturn = true };
        var tbBox = new Border { CornerRadius = new CornerRadius(12), Padding = new Thickness(12, 8, 12, 8), Child = tb };
        tbBox.SetResourceReference(Border.BackgroundProperty, "InputBg");
        root.Children.Add(tbBox);

        var foot = new StackPanel { Orientation = Orientation.Horizontal, HorizontalAlignment = HorizontalAlignment.Right, Margin = new Thickness(0, 14, 0, 0) };
        var cancel = Ui.Button("取消", false, null, CloseModal, 13, 38, 16);
        var ok = Ui.Button("转发", true, Icons.Repost, () =>
        {
            var rp = _st.Repost(origin, tb.Text.Trim() == "转发微博" ? "" : tb.Text);
            if (rp == null)
            {
                Toast("转发失败：" + _st.LastError);
                _st.ClearLastError();
                return;
            }
            CloseModal();
            _page = "home";
            RenderAll();
            FeedScroll.ScrollToTop();
            Toast(_st.IsLive ? "转发成功，已同步到真实微博" : "转发成功");
        }, 13, 38, 18);
        ok.Margin = new Thickness(8, 0, 0, 0);
        foot.Children.Add(cancel); foot.Children.Add(ok);
        root.Children.Add(foot);

        ShowModal(ModalCard(root, new Thickness(20, 16, 20, 18)), 520, "repost", dimClose: false);
        tb.Focus();
        tb.SelectAll();
    }

    // ==================== 微博详情 + 评论 ====================

    private PostActions DetailActions(Post post)
    {
        return new PostActions
        {
            OpenDetail = p => ShowDetail(p),
            Like = p => LiveAware(() => _st.ToggleLike(p), "已赞（同步到微博）"),
            Favorite = p => LiveAware(() => _st.ToggleFavorite(p), "已同步到微博收藏"),
            Later = p => LiveAware(() => _st.ToggleLater(p)),
            Repost = p => ShowRepost(p),
            Delete = p => ConfirmDeletePost(p),
            OpenImage = (p, i) => ShowImageViewer(p, i),
            OpenVideo = p => ShowVideo(p),
            OpenUrl = OpenExternal,
            Vote = (p, i) => _st.Vote(p, i),
            OpenProfile = uid => { CloseModal(); ShowUserProfile(uid); },
            Refresh = () => { RefreshAfterAction(); ShowDetail(_st.PostOf(post.Id) ?? post); },
            Toast = Toast,
        };
    }

    public void ShowDetail(Post post)
    {
        if (post == null) return;
        if (_st.IsLive) _st.EnsureLiveComments(post.Id);
        _detailPostId = post.Id;
        var act = DetailActions(post);
        var root = new StackPanel();
        root.Children.Add(ModalHeader("微博详情", _st.IsLive ? "真实微博数据 · 评论来自 api.weibo.com" : "完整内容与评论 · 离线演示数据", CloseModal));

        var scroll = new ScrollViewer
        {
            VerticalScrollBarVisibility = ScrollBarVisibility.Auto, HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled,
            MaxHeight = Math.Max(380, SystemParameters.WorkArea.Height - 140),
        };
        var content = new StackPanel();
        content.Children.Add(new PostCard(_st, post, act, inDetail: true, expanded: true));

        // 评论输入
        var me = _st.Me;
        var inputRow = new Grid { Margin = new Thickness(2, 4, 2, 10) };
        inputRow.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        inputRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        inputRow.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        var av = Ui.Avatar(_st.AssetPath(me.Avatar), 34);
        av.VerticalAlignment = VerticalAlignment.Top;
        inputRow.Children.Add(av);

        var inputWrap = new Border { CornerRadius = new CornerRadius(11), Margin = new Thickness(9, 0, 8, 0), Padding = new Thickness(10, 4, 10, 4) };
        inputWrap.SetResourceReference(Border.BackgroundProperty, "InputBg");
        var inputGrid = new Grid();
        var tb = new TextBox { Style = (Style)Ui.Res("PlainInput"), AcceptsReturn = false, TextWrapping = TextWrapping.Wrap, MinHeight = 30, MaxHeight = 80, FontSize = 13.5, VerticalContentAlignment = VerticalAlignment.Center };
        var cue = Ui.Text("说点什么…（Ctrl+Enter 发送）", 13, "TextMuted", wrap: false, trim: true);
        cue.IsHitTestVisible = false;
        cue.VerticalAlignment = VerticalAlignment.Center;
        inputGrid.Children.Add(tb);
        inputGrid.Children.Add(cue);
        inputWrap.Child = inputGrid;
        Grid.SetColumn(inputWrap, 1);
        inputRow.Children.Add(inputWrap);

        var sendBtn = Ui.Button("发送", true, null, null, 12.5, 34, 14);
        sendBtn.VerticalAlignment = VerticalAlignment.Center;
        Grid.SetColumn(sendBtn, 2);
        inputRow.Children.Add(sendBtn);

        void UpdateSend()
        {
            cue.Visibility = string.IsNullOrEmpty(tb.Text) ? Visibility.Visible : Visibility.Collapsed;
            sendBtn.IsEnabled = tb.Text.Trim().Length > 0;
        }
        string replyTarget = null;
        string replyCid = null;
        void SendComment()
        {
            string text = tb.Text.Trim();
            if (text.Length == 0) return;
            var c = _st.AddComment(post.Id, text, replyTarget, replyCid);
            if (c == null)
            {
                Toast("评论失败：" + _st.LastError);
                _st.ClearLastError();
                return;
            }
            RefreshAfterAction();
            if (_st.IsLive) _st.EnsureLiveComments(post.Id);
            ShowDetail(_st.PostOf(post.Id) ?? post);
            Toast(replyTarget == null ? (_st.IsLive ? "评论成功，已发到真实微博" : "评论成功") : $"已回复 @{replyTarget}");
        }
        tb.TextChanged += (_, _) => UpdateSend();
        tb.KeyDown += (_, e) => { if (e.Key == Key.Enter && Keyboard.Modifiers.HasFlag(ModifierKeys.Control)) { SendComment(); e.Handled = true; } };
        sendBtn.Click += (_, _) => SendComment();
        UpdateSend();
        content.Children.Add(inputRow);

        // 评论列表
        var comments = _st.CommentsOf(post.Id);
        var ch = Ui.Text($"评论 · {comments.Count}", 14, "TextPrimary", bold: true);
        ch.Margin = new Thickness(4, 4, 0, 8);
        content.Children.Add(ch);

        if (comments.Count == 0)
        {
            content.Children.Add(EmptyState("还没有评论", "来抢个沙发吧。"));
        }
        else
        {
            foreach (var c in comments)
            {
                var cm = c;
                var cu = _st.UserOf(cm.AuthorId);
                var row = new Grid { Margin = new Thickness(4, 0, 4, 10), Cursor = Cursors.Hand };
                row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
                row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
                row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
                var cav = Ui.Avatar(_st.AssetPath(cu.Avatar), 34);
                cav.VerticalAlignment = VerticalAlignment.Top;
                cav.Cursor = Cursors.Hand;
                cav.MouseLeftButtonUp += (_, e) => { CloseModal(); ShowUserProfile(cu.Id); e.Handled = true; };
                row.Children.Add(cav);
                var mid = new StackPanel { Margin = new Thickness(9, 0, 8, 0) };
                var line1 = new StackPanel { Orientation = Orientation.Horizontal };
                line1.Children.Add(Ui.Text(cu.Name, 13, "TextPrimary", bold: true, wrap: false));
                if (cm.AuthorId == post.AuthorId)
                {
                    var op = Ui.Pill("作者", "AccentSoft", "AccentText", 9.5, 5, 1);
                    op.Margin = new Thickness(5, 0, 0, 0);
                    line1.Children.Add(op);
                }
                if (cm.IsAi)
                {
                    var aip = Ui.Pill("AI", "Accent", "White", 9.5, 5, 1);
                    aip.Margin = new Thickness(5, 0, 0, 0);
                    line1.Children.Add(aip);
                }
                if (!string.IsNullOrEmpty(cm.ReplyTo))
                {
                    var rt = Ui.Text(" 回复 @" + cm.ReplyTo, 12, "TextMuted", wrap: false);
                    line1.Children.Add(rt);
                }
                mid.Children.Add(line1);
                var ctext = Ui.RichText(cm.Text, 13.5, 22);
                ctext.Margin = new Thickness(0, 3, 0, 0);
                mid.Children.Add(ctext);
                var metaTxt = Ui.Text(AppState.RelTime(cm.CreatedAt), 11, "TextMuted", wrap: false);
                var metaRow = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 4, 0, 0) };
                metaRow.Children.Add(metaTxt);
                if (cm.AuthorId != _st.S.CurrentUserId && !cm.IsAi)
                {
                    var aiIcon = Icons.Make(Icons.Ai, 11, "AccentText");
                    aiIcon.Margin = new Thickness(0, 0, 3, 0);
                    var aiTxt = new TextBlock { Text = "AI 回复", FontSize = 11, VerticalAlignment = VerticalAlignment.Center };
                    aiTxt.SetResourceReference(TextBlock.ForegroundProperty, "AccentText");
                    var aiBtn = new Button
                    {
                        Style = (Style)Ui.Res("SoftButton"), Background = Brushes.Transparent, BorderThickness = new Thickness(0),
                        Padding = new Thickness(6, 0, 6, 0), Height = 22, Margin = new Thickness(8, 0, 0, 0),
                        Content = Ui.Row(0, aiIcon, aiTxt), ToolTip = "让 AI 替你写一条回复，填入下方输入框，可修改后发送",
                    };
                    aiBtn.Click += async (_, e) =>
                    {
                        e.Handled = true;
                        if (!_st.AiConfigured)
                        {
                            Toast("请先配置大模型 Base URL、API Key 和模型");
                            ShowAiSettings();
                            return;
                        }
                        aiBtn.IsEnabled = false;
                        aiTxt.Text = "生成中…";
                        var r = await AiClient.GenerateAsync(_st.S.Ai, _st.Me, post, cm, cu.Name);
                        aiBtn.IsEnabled = true;
                        aiTxt.Text = "AI 回复";
                        if (!r.Ok) { Toast("AI 回复失败：" + r.Error); return; }
                        replyTarget = cu.Name;
                        replyCid = cm.Id;
                        tb.Text = r.Content;
                        cue.Text = $"回复 @{cu.Name} · 可修改后按 Ctrl+Enter 或点发送";
                        UpdateSend();
                        tb.Focus();
                        tb.CaretIndex = tb.Text.Length;
                        Toast($"AI 已生成对 @{cu.Name} 的回复，可修改后发送（{r.Ms} ms）");
                    };
                    metaRow.Children.Add(aiBtn);
                }
                mid.Children.Add(metaRow);
                Grid.SetColumn(mid, 1);
                row.Children.Add(mid);

                var likeIcon = Icons.Make(Icons.Heart, 13, cm.LikedByMe ? "Danger" : "TextMuted");
                likeIcon.Margin = new Thickness(0, 0, 4, 0);
                var likeTxt = Ui.Text(cm.Likes > 0 ? cm.Likes.ToString() : "赞", 11.5, cm.LikedByMe ? "Danger" : "TextMuted", wrap: false);
                var likeBtn = new Button
                {
                    Style = (Style)Ui.Res("SoftButton"), Background = Brushes.Transparent, BorderThickness = new Thickness(0),
                    Padding = new Thickness(6, 0, 6, 0), Height = 28, Content = Ui.Row(0, likeIcon, likeTxt),
                };
                likeBtn.Click += (_, e) =>
                {
                    _st.ToggleCommentLike(cm);
                    RefreshAfterAction();
                    ShowDetail(_st.PostOf(post.Id) ?? post);
                    e.Handled = true;
                };
                likeBtn.VerticalAlignment = VerticalAlignment.Top;
                Grid.SetColumn(likeBtn, 2);
                row.Children.Add(likeBtn);
                content.Children.Add(row);

                var div = new Border { Height = 1, Margin = new Thickness(4, 0, 4, 8) };
                div.SetResourceReference(Border.BackgroundProperty, "Divider");
                content.Children.Add(div);
            }
        }
        scroll.Content = content;
        root.Children.Add(scroll);
        ShowModal(ModalCard(root, new Thickness(20, 16, 20, 16)), 660, "detail", dimClose: true);
        tb.Focus();
    }

    // ==================== 图片灯箱 / 视频 ====================

    public void ShowImageViewer(Post post, int index)
    {
        if (post?.Images == null || post.Images.Count == 0) return;
        index = Math.Max(0, Math.Min(post.Images.Count - 1, index));
        _activeModal = "image";
        _modalClosed = null;
        OverlayHost.Children.Clear();
        OverlayHost.Background = new SolidColorBrush(Color.FromArgb(238, 8, 10, 14));
        var wrap = new Grid();
        var imgBorder = new Border
        {
            CornerRadius = new CornerRadius(14), ClipToBounds = true, HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center,
            Margin = new Thickness(70, 50, 70, 64), Background = new SolidColorBrush(Color.FromArgb(40, 255, 255, 255)),
            Child = new Image { Stretch = System.Windows.Media.Stretch.Uniform, Source = Ui.LoadBitmap(_st.AssetPath(post.Images[index]), 1400) },
        };
        wrap.Children.Add(imgBorder);

        var caption = new Border
        {
            CornerRadius = new CornerRadius(10), Background = new SolidColorBrush(Color.FromArgb(160, 10, 12, 18)), Padding = new Thickness(14, 7, 14, 7),
            HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Bottom, Margin = new Thickness(0, 0, 0, 16),
        };
        var cauthor = _st.UserOf(post.AuthorId);
        caption.Child = new TextBlock { Text = $"{cauthor.Name} · {index + 1} / {post.Images.Count} · 点击空白处关闭", Foreground = Brushes.White, FontSize = 12.5 };
        wrap.Children.Add(caption);

        var closeBtn = new Button { Style = (Style)Ui.Res("IconButton"), Width = 38, Height = 38, HorizontalAlignment = HorizontalAlignment.Right, VerticalAlignment = VerticalAlignment.Top, Margin = new Thickness(0, 14, 16, 0), Content = Icons.Make(Icons.Close, 18, "White") };
        closeBtn.Click += (_, _) => CloseModal();
        wrap.Children.Add(closeBtn);

        if (post.Images.Count > 1)
        {
            var prev = new Button { Style = (Style)Ui.Res("IconButton"), Width = 42, Height = 42, HorizontalAlignment = HorizontalAlignment.Left, VerticalAlignment = VerticalAlignment.Center, Margin = new Thickness(14, 0, 0, 0), Content = Icons.Make(Icons.Down, 22, "White"), RenderTransform = new RotateTransform(90) };
            prev.Click += (_, _) => ShowImageViewer(post, (index - 1 + post.Images.Count) % post.Images.Count);
            wrap.Children.Add(prev);
            var next = new Button { Style = (Style)Ui.Res("IconButton"), Width = 42, Height = 42, HorizontalAlignment = HorizontalAlignment.Right, VerticalAlignment = VerticalAlignment.Center, Margin = new Thickness(0, 0, 14, 0), Content = Icons.Make(Icons.Down, 22, "White"), RenderTransform = new RotateTransform(-90) };
            next.Click += (_, _) => ShowImageViewer(post, (index + 1) % post.Images.Count);
            wrap.Children.Add(next);
        }
        wrap.MouseLeftButtonDown += (s, e) =>
        {
            if (ReferenceEquals(e.OriginalSource, wrap) || ReferenceEquals(e.OriginalSource, imgBorder) || (e.OriginalSource is Image)) CloseModal();
        };
        OverlayHost.Children.Add(wrap);
        OverlayHost.Visibility = Visibility.Visible;
    }

    public void ShowVideo(Post post)
    {
        var root = new StackPanel();
        root.Children.Add(ModalHeader("视频播放", $"{post.Video.Title} · 离线演示模式（模拟播放）", CloseModal, "▶ " + post.Video.Duration));
        var stage = new Grid { Width = 588, Height = 310, ClipToBounds = true };
        var backdrop = new Border { CornerRadius = new CornerRadius(14), ClipToBounds = true, Background = Ui.BrushOf("InputBg"), Child = Ui.Image(_st.AssetPath(post.Video.Poster), System.Windows.Media.Stretch.UniformToFill, 900) };
        stage.Children.Add(backdrop);
        stage.Children.Add(new Border { CornerRadius = new CornerRadius(14), Background = new LinearGradientBrush(Color.FromArgb(0, 0, 0, 0), Color.FromArgb(180, 0, 0, 0), 90) });
        var bigPlay = new Border
        {
            Width = 62, Height = 62, CornerRadius = new CornerRadius(31), Background = new SolidColorBrush(Color.FromArgb(225, 255, 255, 255)),
            HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center,
            Child = new TextBlock { Text = "▶", FontSize = 24, Foreground = Ui.BrushOf("TextPrimary"), HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center, Margin = new Thickness(4, 0, 0, 0) },
        };
        stage.Children.Add(bigPlay);
        var holder = new Border { CornerRadius = new CornerRadius(14), Child = stage, ClipToBounds = true };
        root.Children.Add(holder);

        var bar = new Grid { Margin = new Thickness(0, 12, 0, 0) };
        bar.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        bar.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        var track = new Border { Height = 5, CornerRadius = new CornerRadius(3), Background = Ui.BrushOf("InputBg"), VerticalAlignment = VerticalAlignment.Center };
        var fillGrid = new Grid();
        var fill = new Border { Height = 5, CornerRadius = new CornerRadius(3), Background = Ui.BrushOf("Accent"), HorizontalAlignment = HorizontalAlignment.Left, Width = 0 };
        fillGrid.Children.Add(fill);
        bar.Children.Add(new Grid { Children = { track, fillGrid } });
        var timeTxt = Ui.Text("00:00 / " + post.Video.Duration, 12, "TextMuted", wrap: false);
        timeTxt.Margin = new Thickness(10, 0, 0, 0);
        Grid.SetColumn(timeTxt, 1);
        bar.Children.Add(timeTxt);
        root.Children.Add(bar);

        var ctrl = new StackPanel { Orientation = Orientation.Horizontal, HorizontalAlignment = HorizontalAlignment.Center, Margin = new Thickness(0, 12, 0, 0) };
        double progress = 0; bool playing = true;
        var playBtn = Ui.Button("暂停", false, Icons.Clock, null, 12.5, 34, 14);
        var timer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(120) };
        void RefreshProgress()
        {
            double total = 32;
            double cur = progress * total;
            var stageWidth = stage.ActualWidth > 0 ? stage.ActualWidth : 588;
            fill.Width = Math.Max(0, (stageWidth - 2) * progress);
            timeTxt.Text = $"{(int)(cur / 60):00}:{(int)(cur % 60):00} / {post.Video.Duration}";
        }
        timer.Tick += (_, _) => { if (playing) { progress = Math.Min(1, progress + 0.12 / 32.0); RefreshProgress(); if (progress >= 1) playing = false; } if (_activeModal != "video") timer.Stop(); };
        playBtn.Click += (_, _) =>
        {
            if (progress >= 1) progress = 0;
            playing = !playing;
            ((TextBlock)((StackPanel)playBtn.Content).Children[1]).Text = playing ? "暂停" : "播放";
            timer.Start();
        };
        ctrl.Children.Add(playBtn);
        var note = Ui.Text("模拟播放 · 原 Electron 版同样为离线演示视频", 11.5, "TextMuted", wrap: false);
        note.Margin = new Thickness(10, 0, 0, 0);
        ctrl.Children.Add(note);
        root.Children.Add(ctrl);
        stage.SizeChanged += (_, _) => RefreshProgress();
        ShowModal(ModalCard(root, new Thickness(20, 16, 20, 16)), 628, "video", dimClose: true);
        RefreshProgress();
        timer.Start();
    }

    // ==================== 设置 / 关于 ====================

    public void ShowSettings()
    {
        var root = new StackPanel();
        root.Children.Add(ModalHeader("设置", "界面偏好会立即生效并保存在本地", CloseModal));

        var scroll = new ScrollViewer { VerticalScrollBarVisibility = ScrollBarVisibility.Auto, MaxHeight = Math.Max(360, SystemParameters.WorkArea.Height - 150), HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled };
        var sp = new StackPanel();

        // 主题
        sp.Children.Add(SectionLabel("外观主题"));
        var themes = new UniformGrid { Columns = 3, Margin = new Thickness(0, 0, 0, 6) };
        foreach (var t in new[] { ("light", "浅色", "#F3F5FA", "#FF7A1A"), ("dark", "深色", "#10141C", "#FF8A2B"), ("classic", "经典 2013", "#74BCE6", "#2F86C8") })
        {
            string key = t.Item1;
            bool act = _st.S.Theme == key;
            var preview = new Border { Height = 44, CornerRadius = new CornerRadius(9), Background = Ui.G(t.Item3, t.Item4) };
            var card = new Border
            {
                CornerRadius = new CornerRadius(12), Padding = new Thickness(8), Margin = new Thickness(0, 0, 8, 0), Cursor = Cursors.Hand,
                BorderThickness = new Thickness(act ? 2 : 1),
                BorderBrush = act ? Ui.BrushOf("Accent") : Ui.BrushOf("CardBorder"),
                Background = act ? Ui.BrushOf("AccentSoft") : Ui.BrushOf("QuoteBg"),
            };
            var cs = new StackPanel();
            cs.Children.Add(preview);
            var lbl = Ui.Text((act ? "✓ " : "") + t.Item2, 12.5, act ? "AccentText" : "TextPrimary", bold: act, wrap: false);
            lbl.HorizontalAlignment = HorizontalAlignment.Center;
            lbl.Margin = new Thickness(0, 6, 0, 2);
            cs.Children.Add(lbl);
            card.Child = cs;
            card.MouseLeftButtonUp += (_, e) =>
            {
                _st.S.Theme = key;
                _st.Save();
                Theme.Apply(key);
                e.Handled = true;
            };
            themes.Children.Add(card);
        }
        sp.Children.Add(themes);

        // 阅读偏好
        sp.Children.Add(SectionLabel("阅读偏好"));
        sp.Children.Add(CheckRow("在时间线中显示转发内容", _st.S.ShowReposts, v => { _st.S.ShowReposts = v; _st.Save(); RefreshAfterAction(); }));
        sp.Children.Add(CheckRow("在操作栏显示阅读数", _st.S.ShowReadCount, v => { _st.S.ShowReadCount = v; _st.Save(); RefreshAfterAction(); }));

        // AI 自动回复
        sp.Children.Add(SectionLabel("AI 自动回复"));
        bool aiOk = _st.AiConfigured;
        int aiPend = _st.AiPendingComments().Count;
        var ai = _st.S.Ai;
        var aiCard = Ui.Card(Ui.Col(6,
            Ui.Row(6,
                Icons.Make(Icons.Ai, 15, "AccentText"),
                Ui.Text("大模型自动回复（OpenAI 兼容接口）", 13, "TextPrimary", bold: true, wrap: false),
                Ui.Pill(aiOk && ai.AutoReply ? "自动回复中" : (aiOk ? "已配置 · 未自动" : "未配置"), aiOk && ai.AutoReply ? "Success" : (aiOk ? "AccentSoft" : "ChipBg"), aiOk && ai.AutoReply ? "White" : (aiOk ? "AccentText" : "TextMuted"), 10, 6, 1.5)
            ),
            Ui.Text(aiOk
                ? $"模型：{ai.Model} · {AiClient.HostOf(ai.BaseUrl)} · 待回复 {aiPend} 条评论。换一台电脑运行同样可以用，配置保存在本机 state.json。"
                : $"填入大模型的 Base URL、API Key 和模型名称，就能让它替你回复别人在我微博下的评论（当前待回复 {aiPend} 条）。支持 OpenAI、DeepSeek、通义千问、Moonshot、硅基流动、本地 Ollama 等。", 12, "TextSecondary", lineHeight: 19),
            Ui.Row(8,
                Ui.Button("配置 AI 自动回复", true, Icons.Ai, () => ShowAiSettings(), 12.5, 32, 12),
                Ui.Button($"立即回复未回评论（{aiPend}）", false, Icons.Comment, () => { CloseModal(); _ = RunAiScanAsync(auto: false); }, 12.5, 32, 12)
            )), new Thickness(12, 10, 12, 12), 12, "QuoteBg", "QuoteBorder");
        sp.Children.Add(aiCard);

        // 账号
        sp.Children.Add(SectionLabel("账号与数据"));
        var accCard = Ui.Card(Ui.Col(6,
            Ui.Text($"当前账号：{_st.Me.Name}（@{_st.Me.Handle}） · {_st.S.Status}", 13, "TextPrimary"),
            Ui.Text(_st.IsLive ? "真实微博模式：数据来自 api.weibo.com，access_token 明文保存在本机 state.json。" : "离线演示模式：内置 30 条演示微博与 10 个虚构账号，所有改动保存在本地 state.json。点下方按钮可连接真实微博账号。", 12, "TextSecondary", lineHeight: 19),
            Ui.Row(8,
                Ui.Button(_st.IsLive ? "真实微博账号：已连接（点击管理 / 退出）" : "连接真实微博账号（OAuth 2.0）", _st.IsLive, Icons.Link, () => ShowLiveLogin(false), 12.5, 32, 12),
                Ui.Button("切换账号 / 五格快捷登录", false, Icons.Person, () => ShowLogin(true), 12.5, 32, 12),
                Ui.Button("打开数据目录", false, Icons.Link, () => { try { OpenExternal(_st.DataDir); } catch { } }, 12.5, 32, 12),
                Ui.Button("GitHub 仓库", false, Icons.Link, () => OpenExternal(AppState.RepoUrl), 12.5, 32, 12)
            )), new Thickness(12, 10, 12, 12), 12, "QuoteBg", "QuoteBorder");
        sp.Children.Add(accCard);

        // 开放平台
        sp.Children.Add(SectionLabel("开放平台接入"));
        var apiCard = Ui.Card(Ui.Col(6,
            Ui.Text("C# 原生版直连微博开放平台 v2 API（OAuth 2.0）。", 12.5, "TextPrimary", bold: true),
            Ui.Text("支持：关注流 / 我的关注分组 / 发微博（含单图上传 statuses/upload）/ 转发 / 删除（statuses/destroy）/ 评论与回复（comments/create、comments/reply）/ 点赞 / 收藏 / 搜索 / 真实评论的 AI 自动回复。需自备微博开放平台 App Key / App Secret 或 access_token；遇到 10014/10023 表示应用没有对应高级接口权限。", 12, "TextSecondary", lineHeight: 19),
            Ui.Button("管理真实微博账号 / 重新授权", false, Icons.Link, () => ShowLiveLogin(false), 12.5, 32, 12)
        ), new Thickness(12, 10, 12, 12), 12, "QuoteBg", "QuoteBorder");
        apiCard.Margin = new Thickness(0, 0, 0, 2);
        sp.Children.Add(apiCard);

        scroll.Content = sp;
        root.Children.Add(scroll);

        var foot = new StackPanel { Orientation = Orientation.Horizontal, HorizontalAlignment = HorizontalAlignment.Right, Margin = new Thickness(0, 12, 0, 0) };
        foot.Children.Add(Ui.Button("完成", true, null, CloseModal, 13, 36, 20));
        root.Children.Add(foot);

        ShowModal(ModalCard(root, new Thickness(22, 16, 22, 16)), 640, "settings", dimClose: true);
    }

    private TextBlock SectionLabel(string text)
    {
        var tb = Ui.Text(text, 12.5, "TextMuted", bold: true, wrap: false);
        tb.Margin = new Thickness(2, 12, 0, 6);
        return tb;
    }

    private FrameworkElement CheckRow(string label, bool value, Action<bool> changed)
    {
        var cb = new CheckBox { Content = label, IsChecked = value, FontSize = 13, FontFamily = new FontFamily(Ui.FontName), Margin = new Thickness(2, 4, 0, 4) };
        cb.SetResourceReference(Control.ForegroundProperty, "TextPrimary");
        cb.Checked += (_, _) => changed(true);
        cb.Unchecked += (_, _) => changed(false);
        return cb;
    }

    public void ShowAbout()
    {
        var root = new StackPanel();
        root.Children.Add(ModalHeader("关于桌面微博", null, CloseModal));

        var hero = new StackPanel { HorizontalAlignment = HorizontalAlignment.Center, Margin = new Thickness(0, 2, 0, 10) };
        var legacyBird = Ui.LoadBitmap(_st.AssetPath("assets/legacy/bluebird-2013-128.png"));
        var bmp = Ui.LoadBitmap(_st.AssetPath("assets/brand/bluebird.png"));
        var avatar = new Border
        {
            Width = 84, Height = 84, CornerRadius = new CornerRadius(24), Background = Ui.BrushOf("AccentSoft"),
            HorizontalAlignment = HorizontalAlignment.Center, ClipToBounds = true,
            Child = new Image { Source = bmp ?? legacyBird, Stretch = System.Windows.Media.Stretch.Uniform },
        };
        hero.Children.Add(avatar);
        var name = Ui.Text("桌面微博", 23, "TextPrimary", bold: true); name.HorizontalAlignment = HorizontalAlignment.Center; name.Margin = new Thickness(0, 8, 0, 0);
        hero.Children.Add(name);
        var ver = Ui.Text("v0.1.1 · 2013  →  v3.2.0 · 2026 · C# / WPF 原生版", 12.5, "AccentText", bold: true); ver.HorizontalAlignment = HorizontalAlignment.Center; ver.Margin = new Thickness(0, 3, 0, 0);
        hero.Children.Add(ver);
        root.Children.Add(hero);

        var quoteSp = new StackPanel { HorizontalAlignment = HorizontalAlignment.Center };
        var q = Ui.Text("桌面微博v0.1.1 copyrihtt:wenguangjie", 15, "TextPrimary", bold: true); q.HorizontalAlignment = HorizontalAlignment.Center;
        q.FontFamily = new FontFamily("Consolas, Microsoft YaHei UI");
        quoteSp.Children.Add(q);
        var qsub = Ui.Text("—— 2013 年旧版「关于」页原文，拼写错误也原样留着", 11.5, "TextMuted"); qsub.HorizontalAlignment = HorizontalAlignment.Center; qsub.Margin = new Thickness(0, 4, 0, 0);
        quoteSp.Children.Add(qsub);
        var quote = new Border { CornerRadius = new CornerRadius(12), Padding = new Thickness(14, 11, 14, 11), Margin = new Thickness(0, 0, 0, 10), Child = quoteSp };
        quote.SetResourceReference(Border.BackgroundProperty, "QuoteBg");
        quote.SetResourceReference(Border.BorderBrushProperty, "QuoteBorder");
        quote.BorderThickness = new Thickness(1);
        root.Children.Add(quote);

        var story = Ui.Text("2013 年 6 月，一个用 WinForms 拖出来的 291×635 小窗口，只有 600 多 KB，却能登录、看关注、发微博、传一张图、定时发，还记得五个账号。十三年后，它先在 Electron 里重生，又有了 C# / WPF 原生版和 C++17 + WebView2 原生版。v3.2 接入真实微博开放平台（OAuth 2.0 / access_token、关注流、我的关注分组、发/转/评/赞/收藏/删除），AI 自动回复直接回复真实评论——蓝鸟还在，水滴背景还在，五格快捷登录也一个没少。", 13, "TextSecondary", lineHeight: 22);
        story.Margin = new Thickness(2, 0, 2, 10);
        root.Children.Add(story);

        var chips = new WrapPanel { HorizontalAlignment = HorizontalAlignment.Center, Margin = new Thickness(0, 0, 0, 12) };
        foreach (var c in new[] { "C# · WPF · .NET 8", "XAML + 代码构建卡片", "浅色 / 深色 / 经典 2013", "真实微博 OAuth 2.0 / API", "AI 自动回复真实评论", "2013 → 2026" })
        {
            var pill = Ui.Pill(c, "ChipBg", "TextSecondary", 11, 9, 4);
            pill.Margin = new Thickness(3, 3, 3, 3);
            chips.Children.Add(pill);
        }
        root.Children.Add(chips);

        var foot = new StackPanel { Orientation = Orientation.Horizontal, HorizontalAlignment = HorizontalAlignment.Center };
        foot.Children.Add(Ui.Button("GitHub 仓库", false, Icons.Link, () => OpenExternal(AppState.RepoUrl), 12.5, 36, 14));
        var ok = Ui.Button("回到微博", true, null, CloseModal, 13, 36, 22);
        ok.Margin = new Thickness(8, 0, 0, 0);
        foot.Children.Add(ok);
        root.Children.Add(foot);

        ShowModal(ModalCard(root, new Thickness(24, 16, 24, 18)), 600, "about", dimClose: true);
    }

    // ==================== 登录（五格快捷登录位） ====================

    public void ShowLogin(bool switching = false)
    {
        _activeModal = "login";
        _modalClosed = null;
        OverlayHost.Children.Clear();
        OverlayHost.Background = new SolidColorBrush(Color.FromArgb(175, 13, 27, 48));

        // 全屏底图 + 卡片
        var wrap = new Grid();
        var bd = Ui.LoadBitmap(_st.AssetPath("assets/legacy/droplets-blue-2013.jpg"));
        if (bd != null) wrap.Children.Add(new Image { Source = bd, Stretch = System.Windows.Media.Stretch.UniformToFill, Opacity = 0.55 });
        wrap.Children.Add(new Border { Background = new LinearGradientBrush(Color.FromArgb(120, 11, 42, 74), Color.FromArgb(150, 6, 20, 38), 90) });

        var card = new Border
        {
            Width = 780, CornerRadius = new CornerRadius(22), ClipToBounds = true, HorizontalAlignment = HorizontalAlignment.Center,
            VerticalAlignment = VerticalAlignment.Center, BorderThickness = new Thickness(1),
            Effect = new DropShadowEffect { BlurRadius = 40, ShadowDepth = 10, Opacity = 0.35 },
        };
        card.SetResourceReference(Border.BackgroundProperty, "ModalBg");
        card.SetResourceReference(Border.BorderBrushProperty, "CardBorder");
        var grid = new Grid();
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(292) });
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });

        // 左侧品牌区
        var hero = new Grid();
        var heroBg = Ui.LoadBitmap(_st.AssetPath("assets/legacy/loginback-2013.png")) ?? bd;
        if (heroBg != null) hero.Children.Add(new Image { Source = heroBg, Stretch = System.Windows.Media.Stretch.UniformToFill, Opacity = 0.9 });
        hero.Children.Add(new Border { Background = new LinearGradientBrush(Color.FromArgb(190, 30, 112, 176), Color.FromArgb(225, 18, 72, 122), 90) });
        var heroSp = new StackPanel { VerticalAlignment = VerticalAlignment.Center, Margin = new Thickness(26, 0, 22, 0) };
        var hb = Ui.LoadBitmap(_st.AssetPath("assets/brand/bluebird.png"));
        heroSp.Children.Add(new Border { Width = 96, Height = 96, CornerRadius = new CornerRadius(26), Background = new SolidColorBrush(Color.FromArgb(225, 255, 255, 255)), HorizontalAlignment = HorizontalAlignment.Left, Child = new Image { Source = hb, Stretch = System.Windows.Media.Stretch.Uniform, Margin = new Thickness(4) } });
        var ht = new TextBlock { Text = "桌面微博", Foreground = Brushes.White, FontSize = 26, FontWeight = FontWeights.Bold, Margin = new Thickness(0, 14, 0, 0) };
        heroSp.Children.Add(ht);
        var hs = new TextBlock { Text = "2013 → 2026 · 蓝鸟归巢", Foreground = new SolidColorBrush(Color.FromArgb(235, 224, 242, 255)), FontSize = 13, Margin = new Thickness(0, 4, 0, 0) };
        heroSp.Children.Add(hs);
        var feats = new StackPanel { Margin = new Thickness(0, 20, 0, 0) };
        foreach (var s in new[] { "五个快捷登录位，一个没少", "在线 · 隐身 · 忙碌 · 离开", "水滴背景与 copyrihtt 都在", "这一次，用 C# 原生重写" })
        {
            var line = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 0, 0, 8) };
            line.Children.Add(new Ellipse { Width = 5, Height = 5, Fill = new SolidColorBrush(Color.FromArgb(230, 255, 255, 255)), Margin = new Thickness(0, 0, 8, 0), VerticalAlignment = VerticalAlignment.Center });
            line.Children.Add(new TextBlock { Text = s, Foreground = new SolidColorBrush(Color.FromArgb(232, 235, 246, 255)), FontSize = 12 });
            feats.Children.Add(line);
        }
        heroSp.Children.Add(feats);
        hero.Children.Add(heroSp);
        Grid.SetColumn(hero, 0);
        grid.Children.Add(hero);

        // 右侧登录区
        var right = new Grid { Margin = new Thickness(26, 24, 26, 20) };
        right.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        right.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });
        right.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });

        var top = new Grid();
        top.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        top.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        var topLeft = new StackPanel();
        topLeft.Children.Add(Ui.Text(switching ? "切换账号" : "欢迎回来", 21, "TextPrimary", bold: true));
        var sub = Ui.Text("选择一个快捷登录位，继续刷微博。", 12.5, "TextMuted");
        sub.Margin = new Thickness(0, 3, 0, 0);
        topLeft.Children.Add(sub);
        top.Children.Add(topLeft);
        if (switching)
        {
            var xb = Ui.IconButton(Icons.Close, "关闭", CloseModal, 30, 30, 15);
            xb.VerticalAlignment = VerticalAlignment.Top;
            Grid.SetColumn(xb, 1);
            top.Children.Add(xb);
        }
        right.Children.Add(top);

        var mid = new StackPanel { Margin = new Thickness(0, 14, 0, 0), VerticalAlignment = VerticalAlignment.Top };
        // 五格
        var slotsRow = new UniformGrid { Columns = 5, Margin = new Thickness(0, 0, 0, 10) };
        for (int i = 0; i < 5; i++)
        {
            int idx = i;
            string uid = i < _st.S.Slots.Count ? _st.S.Slots[i] : "";
            bool filled = !string.IsNullOrEmpty(uid) && _st.Data.Users.ContainsKey(uid);
            bool selected = _st.S.SelectedSlot == i && filled;
            var sb = new StackPanel { HorizontalAlignment = HorizontalAlignment.Center };
            var cell = new Border
            {
                Width = 62, Height = 62, CornerRadius = new CornerRadius(16), Cursor = Cursors.Hand,
                BorderThickness = new Thickness(selected ? 2 : 1),
                BorderBrush = selected ? Ui.BrushOf("Accent") : Ui.BrushOf("CardBorder"),
                Background = selected ? Ui.BrushOf("AccentSoft") : Ui.BrushOf("QuoteBg"),
                Child = filled
                    ? (UIElement)new Border { Width = 42, Height = 42, CornerRadius = new CornerRadius(21), ClipToBounds = true, Child = new Image { Source = Ui.LoadBitmap(_st.AssetPath(_st.UserOf(uid).Avatar)), Stretch = System.Windows.Media.Stretch.UniformToFill } }
                    : Icons.Make(Icons.Plus, 20, "TextMuted"),
            };
            cell.MouseLeftButtonUp += (_, e) =>
            {
                if (filled) { _st.S.SelectedSlot = idx; _st.Save(); ShowLogin(switching); }
                else { ShowUserPicker(idx, switching); }
                e.Handled = true;
            };
            sb.Children.Add(cell);
            var nm = Ui.Text(filled ? _st.UserOf(uid).Name : "空位", 11, filled ? (selected ? "AccentText" : "TextSecondary") : "TextMuted", bold: selected, wrap: false, trim: true);
            nm.HorizontalAlignment = HorizontalAlignment.Center;
            nm.MaxWidth = 68;
            nm.Margin = new Thickness(0, 5, 0, 0);
            sb.Children.Add(nm);
            slotsRow.Children.Add(sb);
        }
        mid.Children.Add(slotsRow);

        // 当前选中账号卡
        string curUid = _st.S.SelectedSlot < _st.S.Slots.Count ? _st.S.Slots[_st.S.SelectedSlot] : "";
        bool curOk = !string.IsNullOrEmpty(curUid) && _st.Data.Users.ContainsKey(curUid);
        var curUser = _st.UserOf(curOk ? curUid : _st.S.CurrentUserId);
        var accCard = new Border { CornerRadius = new CornerRadius(12), Padding = new Thickness(12, 9, 12, 9), Margin = new Thickness(0, 0, 0, 10) };
        accCard.SetResourceReference(Border.BackgroundProperty, "QuoteBg");
        accCard.SetResourceReference(Border.BorderBrushProperty, "QuoteBorder");
        accCard.BorderThickness = new Thickness(1);
        var accRow = new Grid();
        accRow.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        accRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        accRow.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        accRow.Children.Add(Ui.Avatar(_st.AssetPath(curUser.Avatar), 34));
        var accMid = new StackPanel { Margin = new Thickness(9, 0, 0, 0), VerticalAlignment = VerticalAlignment.Center };
        accMid.Children.Add(Ui.Text(curUser.Name + "  @" + curUser.Handle, 13, "TextPrimary", bold: true, wrap: false));
        accMid.Children.Add(Ui.Text(curUser.Role + " · " + curUser.Bio, 11, "TextSecondary", wrap: false, trim: true));
        Grid.SetColumn(accMid, 1);
        accRow.Children.Add(accMid);
        var stPill = Ui.Pill(_st.S.Status, "AccentSoft", "AccentText", 10.5, 7, 2);
        Grid.SetColumn(stPill, 2);
        accRow.Children.Add(stPill);
        accCard.Child = accRow;
        mid.Children.Add(accCard);

        // 自动登录 + 提示
        var autoCb = new CheckBox { Content = "下次自动登录", IsChecked = _st.S.AutoLogin, FontSize = 12.5, FontFamily = new FontFamily(Ui.FontName), VerticalAlignment = VerticalAlignment.Center };
        autoCb.SetResourceReference(Control.ForegroundProperty, "TextSecondary");
        autoCb.Checked += (_, _) => { _st.S.AutoLogin = true; _st.Save(); };
        autoCb.Unchecked += (_, _) => { _st.S.AutoLogin = false; _st.Save(); };
        mid.Children.Add(autoCb);

        // 真实微博登录入口（OAuth 2.0 / Access Token）
        var liveBtn = Ui.Button(_st.IsLive ? "真实微博已登录 · 查看 / 切换授权" : "连接真实微博账号（OAuth 2.0 / Access Token）", _st.IsLive, Icons.Link, () => ShowLiveLogin(switching), 12, 34, 10);
        liveBtn.Margin = new Thickness(0, 8, 0, 0);
        mid.Children.Add(liveBtn);
        var liveHint = Ui.Text("演示快捷位仅用于离线体验；真实刷微博请点上方按钮授权微博开放平台账号。", 10.5, "TextMuted", lineHeight: 15);
        liveHint.Margin = new Thickness(0, 4, 0, 0);
        mid.Children.Add(liveHint);

        var errText = Ui.Text("", 12, "Danger");
        errText.Margin = new Thickness(0, 6, 0, 0);
        mid.Children.Add(errText);
        Grid.SetRow(mid, 1);
        right.Children.Add(mid);

        var loginBtn = new Button
        {
            Style = (Style)Ui.Res("PrimaryButton"), Height = 44, FontSize = 15,
            Content = new TextBlock { Text = "登  录", FontSize = 15, FontWeight = FontWeights.SemiBold },
            IsDefault = true,
        };
        loginBtn.Click += (_, _) =>
        {
            if (!curOk) { errText.Text = "请选择一个已保存的快捷登录位，或点空位添加账号。"; return; }
            var busy = new Grid { Background = new SolidColorBrush(Color.FromArgb(228, 255, 255, 255)) };
            var bsp = new StackPanel { VerticalAlignment = VerticalAlignment.Center, HorizontalAlignment = HorizontalAlignment.Center };
            var dots = new TextBlock { Text = "正在登录，请稍候", FontSize = 17, FontWeight = FontWeights.SemiBold, Foreground = new SolidColorBrush(Color.FromArgb(255, 24, 32, 51)), HorizontalAlignment = HorizontalAlignment.Center };
            bsp.Children.Add(dots);
            var bsub = new TextBlock { Text = "验证快捷登录位 · 恢复本地会话 · 同步演示数据", FontSize = 12, Foreground = new SolidColorBrush(Color.FromArgb(255, 120, 134, 156)), HorizontalAlignment = HorizontalAlignment.Center, Margin = new Thickness(0, 6, 0, 0) };
            bsp.Children.Add(bsub);
            busy.Children.Add(bsp);
            Grid.SetColumnSpan(busy, 2);
            Grid.SetRowSpan(busy, 3);
            grid.Children.Add(busy);

            int tick = 0;
            var t = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(180) };
            t.Tick += (_, _) =>
            {
                tick++;
                dots.Text = "正在登录，请稍候" + new string('.', (tick % 3) + 1);
                if (tick >= 4)
                {
                    t.Stop();
                    _st.S.CurrentUserId = curUid;
                    _st.S.SelectedSlot = _st.S.SelectedSlot;
                    _st.S.LoggedIn = true;
                    _st.Save();
                    CloseModal();
                    if (_page == "profile") _profileUserId = curUid;
                    RenderAll();
                    Toast($"登录成功，欢迎回来，{curUser.Name}");
                }
            };
            t.Start();
        };
        Grid.SetRow(loginBtn, 2);
        loginBtn.Margin = new Thickness(0, 6, 0, 0);
        right.Children.Add(loginBtn);

        Grid.SetColumn(right, 1);
        grid.Children.Add(right);
        card.Child = grid;
        wrap.Children.Add(card);
        OverlayHost.Children.Add(wrap);
        OverlayHost.Visibility = Visibility.Visible;
    }

    private void ShowUserPicker(int slot, bool switching = false)
    {
        var root = new StackPanel();
        root.Children.Add(ModalHeader($"选择账号 · 快捷登录位 #{slot + 1}", "十个演示账号，点击即填入该登录位", () => ShowLogin(switching)));

        var scroll = new ScrollViewer { VerticalScrollBarVisibility = ScrollBarVisibility.Auto, MaxHeight = Math.Max(300, SystemParameters.WorkArea.Height - 230), HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled };
        var sp = new StackPanel();
        foreach (var u in _st.Data.Users.Values)
        {
            var user = u;
            var row = new Grid { Margin = new Thickness(0, 3, 0, 3), Cursor = Cursors.Hand, Background = Brushes.Transparent, Height = 52 };
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            var av = Ui.Avatar(_st.AssetPath(user.Avatar), 38);
            row.Children.Add(av);
            var mid = new StackPanel { Margin = new Thickness(10, 0, 8, 0), VerticalAlignment = VerticalAlignment.Center };
            mid.Children.Add(Ui.Text(user.Name + "  @" + user.Handle, 13, "TextPrimary", bold: true, wrap: false));
            mid.Children.Add(Ui.Text(user.Role + " · " + AppState.Num(user.Followers) + " 粉丝", 11, "TextSecondary", wrap: false, trim: true));
            Grid.SetColumn(mid, 1);
            row.Children.Add(mid);
            bool used = _st.S.Slots.Contains(user.Id);
            var pill = Ui.Pill(used ? "已在快捷位" : "选择", used ? "ChipBg" : "AccentSoft", used ? "TextMuted" : "AccentText", 10.5, 8, 3);
            Grid.SetColumn(pill, 2);
            row.Children.Add(pill);
            row.MouseEnter += (_, _) => row.Background = Ui.BrushOf("Hover");
            row.MouseLeave += (_, _) => row.Background = Brushes.Transparent;
            row.MouseLeftButtonUp += (_, e) =>
            {
                int old = _st.S.Slots.IndexOf(user.Id);
                if (old >= 0) _st.S.Slots[old] = "";
                _st.S.Slots[slot] = user.Id;
                _st.S.SelectedSlot = slot;
                _st.S.CurrentUserId = user.Id;
                _st.Save();
                ShowLogin(switching);
                e.Handled = true;
            };
            sp.Children.Add(row);
        }
        scroll.Content = sp;
        root.Children.Add(scroll);
        ShowModal(ModalCard(root, new Thickness(18, 16, 18, 14)), 460, "userpicker", dimClose: false);
    }

    // 兼容 XAML 事件（登录遮罩）
    private void ShowLoginDefault() => ShowLogin(false);
}