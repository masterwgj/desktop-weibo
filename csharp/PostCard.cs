using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Documents;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Shapes;

namespace DesktopWeibo;

public class PostActions
{
    public Action<Post> OpenDetail;
    public Action<Post> Like;
    public Action<Post> Favorite;
    public Action<Post> Later;
    public Action<Post> Repost;
    public Action<Post, int> OpenImage;
    public Action<Post> OpenVideo;
    public Action<string> OpenUrl;
    public Action<Post, int> Vote;
    public Action<string> OpenProfile;
    public Action<Post> MoreAction;
    public Action<Post> Delete;
    public Action Refresh;
    public Action<string> Toast;
}

public class PostCard : Border
{
    private readonly AppState _st;
    private readonly Post _p;
    private readonly PostActions _act;
    private readonly bool _inDetail;
    private readonly bool _expanded;

    public PostCard(AppState st, Post post, PostActions act, bool inDetail = false, bool expanded = false)
    {
        _st = st; _p = post; _act = act; _inDetail = inDetail; _expanded = expanded;
        CornerRadius = new CornerRadius(16);
        BorderThickness = new Thickness(1);
        Padding = new Thickness(18, 16, 18, 12);
        Margin = new Thickness(0, 0, 0, 12);
        SetResourceReference(BackgroundProperty, "CardBg");
        SetResourceReference(BorderBrushProperty, "CardBorder");
        if (inDetail) { CornerRadius = new CornerRadius(16); Margin = new Thickness(0); Padding = new Thickness(20, 18, 20, 12); }
        Child = Build();
    }

    private UIElement Build()
    {
        var root = new StackPanel();
        var author = _st.UserOf(_p.AuthorId);

        if (_p.Pinned && !_inDetail)
        {
            var pin = Ui.Row(7,
                new Border { Width = 3, Height = 12, CornerRadius = new CornerRadius(2), Background = Ui.BrushOf("Accent") },
                Ui.Text("置顶微博", 11.5, "AccentText", bold: true));
            pin.Margin = new Thickness(0, 0, 0, 8);
            root.Children.Add(pin);
        }

        // ---------- 头部 ----------
        var head = new Grid();
        head.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        head.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        head.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

        var av = Ui.Avatar(_st.AssetPath(author.Avatar), 44);
        av.VerticalAlignment = VerticalAlignment.Top;
        Ui.MakeClickable(av, () => _act.OpenProfile?.Invoke(author.Id));
        head.Children.Add(av);

        var info = new StackPanel { Margin = new Thickness(10, 0, 8, 0), VerticalAlignment = VerticalAlignment.Center };
        var nameRow = new StackPanel { Orientation = Orientation.Horizontal };
        var nameTb = Ui.Text(author.Name, 14.5, "TextPrimary", bold: true, wrap: false);
        nameTb.Cursor = Cursors.Hand;
        nameTb.MouseLeftButtonUp += (_, e) => { _act.OpenProfile?.Invoke(author.Id); e.Handled = true; };
        nameRow.Children.Add(nameTb);
        if (!string.IsNullOrEmpty(author.Verified))
        {
            var vb = new Border
            {
                Width = 15, Height = 15, CornerRadius = new CornerRadius(8), Margin = new Thickness(5, 0, 0, 0),
                Background = Ui.BrushOf(author.Verified == "yellow" ? "Gold" : "Accent"),
                Child = Icons.Make(Icons.Check, 9, "White"),
            };
            nameRow.Children.Add(vb);
        }
        info.Children.Add(nameRow);
        var metaTb = Ui.Text($"{AppState.RelTime(_p.CreatedAt)} · 来自 {_p.Source}", 11.5, "TextMuted", wrap: false, trim: true);
        metaTb.Margin = new Thickness(0, 2, 0, 0);
        info.Children.Add(metaTb);
        Grid.SetColumn(info, 1);
        head.Children.Add(info);

        bool isMine = _p.AuthorId == _st.S.CurrentUserId;
        var headBtns = new StackPanel { Orientation = Orientation.Horizontal, VerticalAlignment = VerticalAlignment.Top };
        if (isMine)
        {
            var delBtn = Ui.Button("删除", false, Icons.Trash, () => _act.Delete?.Invoke(_p), 11.5, 28, 8, fgKey: "Danger");
            delBtn.Background = Brushes.Transparent;
            delBtn.BorderThickness = new Thickness(0);
            delBtn.Margin = new Thickness(0, 0, 2, 0);
            delBtn.ToolTip = "删除这条微博";
            headBtns.Children.Add(delBtn);
        }
        var more = Ui.IconButton(Icons.More, "更多操作", null, 30, 30, 17);
        var cm = new ContextMenu();
        cm.Items.Add(MakeMenuItem("收藏 / 取消收藏", () => { _act.Favorite?.Invoke(_p); _act.Refresh?.Invoke(); }));
        cm.Items.Add(MakeMenuItem("稍后再看 / 移出", () => { _act.Later?.Invoke(_p); _act.Refresh?.Invoke(); }));
        cm.Items.Add(MakeMenuItem("复制正文", () => { try { Clipboard.SetText(_p.Text ?? ""); } catch { } _act.Toast?.Invoke("已复制正文到剪贴板"); }));
        if (isMine)
        {
            cm.Items.Add(new Separator());
            cm.Items.Add(MakeMenuItem("删除微博", () => _act.Delete?.Invoke(_p)));
        }
        more.Click += (_, _) => { cm.PlacementTarget = more; cm.IsOpen = true; };
        headBtns.Children.Add(more);
        Grid.SetColumn(headBtns, 2);
        head.Children.Add(headBtns);
        root.Children.Add(head);

        // ---------- 正文 ----------
        var body = new StackPanel { Margin = new Thickness(54, 10, 0, 0) };
        string txt = _p.Text ?? "";
        int maxChars = _inDetail || _expanded ? 0 : 150;
        var rich = Ui.RichText(txt, 14.5, 24, maxChars);
        if (!_inDetail && !_expanded && txt.Length > maxChars)
        {
            rich.Cursor = Cursors.Hand;
            rich.MouseLeftButtonUp += (_, e) => { _act.OpenDetail?.Invoke(_p); e.Handled = true; };
        }
        body.Children.Add(rich);

        // 图片
        if (_p.Images != null && _p.Images.Count > 0)
        {
            body.Children.Add(BuildImages());
        }

        // 视频
        if (_p.Video != null)
        {
            var v = BuildVideo();
            v.Margin = new Thickness(0, 10, 0, 0);
            body.Children.Add(v);
        }

        // 转发引用
        if (_p.Repost != null)
        {
            var q = BuildQuote(_p.Repost);
            q.Margin = new Thickness(0, 10, 0, 0);
            body.Children.Add(q);
        }

        // 链接卡片
        if (_p.Link != null)
        {
            var l = BuildLink(_p.Link);
            l.Margin = new Thickness(0, 10, 0, 0);
            body.Children.Add(l);
        }

        // 投票
        if (_p.Poll != null)
        {
            var poll = BuildPoll(_p.Poll);
            poll.Margin = new Thickness(0, 10, 0, 0);
            body.Children.Add(poll);
        }
        root.Children.Add(body);

        // ---------- 操作栏 ----------
        var bar = new Grid { Margin = new Thickness(48, 10, 0, 0) };
        for (int i = 0; i < 5; i++) bar.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        bar.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });

        var bRepost = ActionBtn(Icons.Repost, _p.RepostCount > 0 ? AppState.Num(_p.RepostCount) : "转发", "TextSecondary", () => _act.Repost?.Invoke(_p), "转发");
        var bComment = ActionBtn(Icons.Comment, _p.CommentCount > 0 ? AppState.Num(_p.CommentCount) : "评论", "TextSecondary", () => _act.OpenDetail?.Invoke(_p), "评论");
        var bLike = ActionBtn(Icons.Heart, _p.LikeCount > 0 ? AppState.Num(_p.LikeCount) : "赞", _p.Liked ? "Danger" : "TextSecondary", () => { _act.Like?.Invoke(_p); _act.Refresh?.Invoke(); }, _p.Liked ? "取消赞" : "赞");
        var bFav = ActionBtn(Icons.Star, _p.Favorited ? "已收藏" : "收藏", _p.Favorited ? "Gold" : "TextSecondary", () => { _act.Favorite?.Invoke(_p); _act.Refresh?.Invoke(); }, "收藏");
        var bLater = ActionBtn(Icons.Bookmark, _p.Later ? "已标记" : "稍后看", _p.Later ? "AccentText" : "TextSecondary", () => { _act.Later?.Invoke(_p); _act.Refresh?.Invoke(); }, "稍后再看");
        Grid.SetColumn(bComment, 1); Grid.SetColumn(bLike, 2); Grid.SetColumn(bFav, 3); Grid.SetColumn(bLater, 4);
        bar.Children.Add(bRepost); bar.Children.Add(bComment); bar.Children.Add(bLike); bar.Children.Add(bFav); bar.Children.Add(bLater);

        if (_st.S.ShowReadCount && _p.ReadCount > 0)
        {
            var read = Ui.IconText(Icons.Eye, AppState.Num(_p.ReadCount) + " 阅读", "TextMuted", 13, 11.5);
            read.HorizontalAlignment = HorizontalAlignment.Right;
            Grid.SetColumn(read, 5);
            bar.Children.Add(read);
        }
        root.Children.Add(bar);
        return root;
    }

    private MenuItem MakeMenuItem(string header, Action click)
    {
        var mi = new MenuItem { Header = header };
        mi.Click += (_, _) => click();
        return mi;
    }

    private Button ActionBtn(string icon, string text, string colorKey, Action click, string tip)
    {
        var ic = Icons.Make(icon, 15.5, colorKey);
        ic.Margin = new Thickness(0, 0, 5, 0);
        var tb = Ui.Text(text, 12.5, colorKey, wrap: false);
        var sp = Ui.Row(0, ic, tb);
        var btn = new Button
        {
            Style = (Style)Ui.Res("SoftButton"),
            Background = Brushes.Transparent,
            BorderThickness = new Thickness(0),
            Padding = new Thickness(8, 0, 12, 0),
            Height = 32,
            Margin = new Thickness(0, 0, 4, 0),
            ToolTip = tip,
            Content = sp,
            HorizontalContentAlignment = HorizontalAlignment.Center,
        };
        btn.Click += (_, e) => { click(); e.Handled = true; };
        return btn;
    }

    private FrameworkElement BuildImages()
    {
        int n = _p.Images.Count;
        double w, h;
        if (n == 1) { w = 330; h = 212; }
        else if (n == 2) { w = 206; h = 140; }
        else if (n <= 4) { w = 132; h = 112; }
        else { w = 118; h = 100; }

        var wrap = new WrapPanel { Margin = new Thickness(0, 10, 0, 0), MaxWidth = 480 };
        for (int i = 0; i < n; i++)
        {
            int idx = i;
            string abs = _st.AssetPath(_p.Images[i]);
            var tile = new Border
            {
                Width = w, Height = h, CornerRadius = new CornerRadius(12), Margin = new Thickness(0, 0, 6, 6),
                Background = Ui.BrushOf("InputBg"), ClipToBounds = true, Cursor = Cursors.Hand,
                Child = Ui.Image(abs, Stretch.UniformToFill, 480),
            };
            tile.MouseEnter += (_, _) => tile.Opacity = 0.9;
            tile.MouseLeave += (_, _) => tile.Opacity = 1.0;
            tile.MouseLeftButtonUp += (_, e) => { _act.OpenImage?.Invoke(_p, idx); e.Handled = true; };
            wrap.Children.Add(tile);
        }
        return wrap;
    }

    private FrameworkElement BuildVideo()
    {
        var g = new Grid { Width = 360, Height = 202, HorizontalAlignment = HorizontalAlignment.Left, Cursor = Cursors.Hand };
        g.Children.Add(new Border
        {
            CornerRadius = new CornerRadius(14), ClipToBounds = true, Background = Ui.BrushOf("InputBg"),
            Child = Ui.Image(_st.AssetPath(_p.Video.Poster), Stretch.UniformToFill, 720),
        });
        var grad = new LinearGradientBrush(Color.FromArgb(0, 0, 0, 0), Color.FromArgb(170, 0, 0, 0), 90);
        g.Children.Add(new Border { CornerRadius = new CornerRadius(14), Background = grad });
        var play = new Border
        {
            Width = 46, Height = 46, CornerRadius = new CornerRadius(23),
            Background = new SolidColorBrush(Color.FromArgb(210, 255, 255, 255)),
            HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center,
            Child = new Polygon
            {
                Points = new PointCollection { new Point(0, 0), new Point(15, 9), new Point(0, 18) },
                Fill = Ui.BrushOf("TextPrimary"), Margin = new Thickness(4, 0, 0, 0),
                HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center,
            },
        };
        g.Children.Add(play);
        var dur = new Border
        {
            CornerRadius = new CornerRadius(6), Background = new SolidColorBrush(Color.FromArgb(150, 0, 0, 0)),
            Padding = new Thickness(7, 2, 7, 2), HorizontalAlignment = HorizontalAlignment.Right, VerticalAlignment = VerticalAlignment.Bottom,
            Margin = new Thickness(0, 0, 10, 10), Child = new TextBlock { Text = "▶ " + _p.Video.Duration, Foreground = Brushes.White, FontSize = 11 },
        };
        g.Children.Add(dur);
        var title = new TextBlock
        {
            Text = _p.Video.Title, Foreground = Brushes.White, FontWeight = FontWeights.SemiBold, FontSize = 12.5,
            VerticalAlignment = VerticalAlignment.Bottom, Margin = new Thickness(12, 0, 0, 9), TextTrimming = TextTrimming.CharacterEllipsis,
        };
        g.Children.Add(title);
        g.MouseLeftButtonUp += (_, e) => { _act.OpenVideo?.Invoke(_p); e.Handled = true; };
        return g;
    }

    private FrameworkElement BuildQuote(RepostInfo r)
    {
        var u = _st.UserOf(r.AuthorId);
        var sp = new StackPanel();
        var top = new Grid();
        top.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        top.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        top.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        var name = new TextBlock { FontSize = 13.5, FontWeight = FontWeights.SemiBold };
        name.SetResourceReference(TextBlock.ForegroundProperty, "AccentText");
        name.Inlines.Add(new Run("@" + u.Name));
        if (!string.IsNullOrEmpty(u.Verified))
        {
            name.Inlines.Add(new Run("  ✓") { FontSize = 11 });
        }
        top.Children.Add(name);
        var time = Ui.Text(AppState.RelTime(r.CreatedAt), 11.5, "TextMuted", wrap: false);
        Grid.SetColumn(time, 2);
        top.Children.Add(time);
        sp.Children.Add(top);

        var quote = Ui.RichText(r.Text, 13.5, 21);
        quote.Margin = new Thickness(0, 6, 0, 0);
        sp.Children.Add(quote);

        if (r.Images != null && r.Images.Count > 0)
        {
            var img = new Border
            {
                Width = 148, Height = 96, CornerRadius = new CornerRadius(10), Margin = new Thickness(0, 8, 0, 0),
                HorizontalAlignment = HorizontalAlignment.Left, ClipToBounds = true, Background = Ui.BrushOf("InputBg"),
                Child = Ui.Image(_st.AssetPath(r.Images[0]), Stretch.UniformToFill, 360),
            };
            sp.Children.Add(img);
        }
        var b = new Border { CornerRadius = new CornerRadius(12), Padding = new Thickness(12, 10, 12, 10), Child = sp, Cursor = Cursors.Hand };
        b.SetResourceReference(Border.BackgroundProperty, "QuoteBg");
        b.SetResourceReference(Border.BorderBrushProperty, "QuoteBorder");
        b.BorderThickness = new Thickness(1);
        b.MouseLeftButtonUp += (_, e) => { _act.OpenDetail?.Invoke(_p); e.Handled = true; };
        return b;
    }

    private FrameworkElement BuildLink(LinkInfo l)
    {
        var g = new Grid();
        g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(96) });
        g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        var thumb = new Border
        {
            Width = 88, Height = 62, CornerRadius = new CornerRadius(10), ClipToBounds = true, Background = Ui.BrushOf("InputBg"),
            HorizontalAlignment = HorizontalAlignment.Left, VerticalAlignment = VerticalAlignment.Center,
            Child = Ui.Image(_st.AssetPath(l.Thumb), Stretch.UniformToFill, 260),
        };
        g.Children.Add(thumb);
        var right = new StackPanel { Margin = new Thickness(10, 0, 0, 0), VerticalAlignment = VerticalAlignment.Center };
        right.Children.Add(Ui.Text(l.Title, 13.5, "TextPrimary", bold: true, wrap: false, trim: true));
        right.Children.Add(Ui.Text(l.Desc, 12, "TextSecondary", wrap: false, trim: true));
        right.Children.Add(Ui.Text("🔗 " + l.Site, 11, "TextMuted", wrap: false));
        Grid.SetColumn(right, 1);
        g.Children.Add(right);
        var b = new Border
        {
            CornerRadius = new CornerRadius(12), Padding = new Thickness(10), BorderThickness = new Thickness(1),
            Child = g, Cursor = Cursors.Hand, MaxWidth = 470, HorizontalAlignment = HorizontalAlignment.Left,
        };
        b.SetResourceReference(Border.BackgroundProperty, "QuoteBg");
        b.SetResourceReference(Border.BorderBrushProperty, "QuoteBorder");
        b.MouseLeftButtonUp += (_, e) => { _act.OpenUrl?.Invoke(l.Url); e.Handled = true; };
        return b;
    }

    private FrameworkElement BuildPoll(PollInfo poll)
    {
        var sp = new StackPanel();
        sp.Children.Add(Ui.Text("📊 " + poll.Question, 13.5, "TextPrimary", bold: true));
        bool voted = poll.Voted != null;
        int total = Math.Max(1, poll.Total);
        for (int i = 0; i < poll.Options.Count; i++)
        {
            int idx = i;
            var opt = poll.Options[i];
            double pct = Math.Min(1.0, opt.Votes / (double)total);
            var g = new Grid { Height = 36, Margin = new Thickness(0, i == 0 ? 8 : 6, 0, 0) };
            var track = new Border { CornerRadius = new CornerRadius(9), Background = Ui.BrushOf("InputBg") };
            g.Children.Add(track);
            if (voted)
            {
                var fill = new Border
                {
                    CornerRadius = new CornerRadius(9), HorizontalAlignment = HorizontalAlignment.Left,
                    Background = idx == poll.Voted ? Ui.BrushOf("AccentSoft") : Ui.BrushOf("Divider"),
                    Width = Math.Max(36, 360 * pct),
                };
                g.Children.Add(fill);
            }
            var content = new Grid { Margin = new Thickness(12, 0, 10, 0) };
            content.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            content.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            var label = Ui.Text((idx == poll.Voted ? "✓ " : "") + opt.Label, 12.5, idx == poll.Voted ? "AccentText" : "TextPrimary", bold: idx == poll.Voted, wrap: false);
            content.Children.Add(label);
            string rightTxt = voted ? $"{100.0 * opt.Votes / total:0.#}% · {opt.Votes}票" : "点击投票";
            var rt = Ui.Text(rightTxt, 11.5, voted ? "TextSecondary" : "TextMuted", wrap: false);
            Grid.SetColumn(rt, 1);
            content.Children.Add(rt);
            g.Children.Add(content);
            if (!voted)
            {
                g.Cursor = Cursors.Hand;
                g.MouseLeftButtonUp += (_, e) => { _act.Vote?.Invoke(_p, idx); _act.Refresh?.Invoke(); e.Handled = true; };
            }
            sp.Children.Add(g);
        }
        sp.Children.Add(Ui.Text($"共 {poll.Total} 人参与" + (voted ? " · 已投票" : " · 演示投票"), 11.5, "TextMuted").Also(t => t.Margin = new Thickness(0, 8, 0, 0)));
        var b = new Border { CornerRadius = new CornerRadius(12), Padding = new Thickness(12, 10, 12, 10), Child = sp, MaxWidth = 480, HorizontalAlignment = HorizontalAlignment.Left };
        b.SetResourceReference(Border.BackgroundProperty, "QuoteBg");
        b.SetResourceReference(Border.BorderBrushProperty, "QuoteBorder");
        b.BorderThickness = new Thickness(1);
        return b;
    }
}

public static class FluentExt
{
    public static T Also<T>(this T self, Action<T> act) { act(self); return self; }
}