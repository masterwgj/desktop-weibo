using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Threading;

namespace DesktopWeibo;

public partial class MainWindow
{
    private DispatcherTimer _aiTimer;
    private bool _aiBusy;
    private string _detailPostId;

    // ==================== 初始化与后台扫描 ====================

    private void InitAi()
    {
        _aiTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(12) };
        _aiTimer.Tick += async (_, _) =>
        {
            if (_st.S.LoggedIn && _st.S.Ai.AutoReply && _st.AiConfigured && !_aiBusy) await RunAiScanAsync(auto: true);
        };
        _aiTimer.Start();
        if (_st.S.LoggedIn && _st.AiConfigured && (_st.S.Ai.AutoReply || _st.Cli.AiOnce))
        {
            var once = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(650) };
            once.Tick += async (_, _) => { once.Stop(); await RunAiScanAsync(auto: _st.S.Ai.AutoReply); };
            once.Start();
        }
    }

    /// <summary>扫描别人在我微博下的未回评论，逐条调用大模型并写入回复。auto=true 时受“每轮最多回复 N 条”限制。</summary>
    private async Task<int> RunAiScanAsync(bool auto, int maxCount = -1)
    {
        if (_aiBusy) return 0;
        if (_st.IsLive) return await RunLiveAiScanAsync(auto, maxCount);
        if (!_st.AiConfigured)
        {
            if (!auto) { Toast("请先填写大模型 Base URL、API Key 和模型"); ShowAiSettings(); }
            return 0;
        }
        var pending = _st.AiPendingComments();
        if (pending.Count == 0)
        {
            if (!auto) Toast("没有待回复的评论，全部回完啦");
            UpdateAiStatusUi();
            return 0;
        }
        _aiBusy = true;
        UpdateAiStatusUi();
        int done = 0;
        string lastError = "";
        int limit = maxCount > 0 ? maxCount : (auto ? Math.Max(1, _st.S.Ai.MaxPerScan) : pending.Count);
        var touchedPosts = new HashSet<string>();
        try
        {
            foreach (var item in pending.Take(limit))
            {
                var commenter = _st.UserOf(item.Comment.AuthorId);
                var r = await AiClient.GenerateAsync(_st.S.Ai, _st.Me, item.Post, item.Comment, commenter.Name);
                if (!r.Ok) { lastError = r.Error; break; }
                _st.AddAiReply(item.Post.Id, item.Comment, r.Content, auto);
                touchedPosts.Add(item.Post.Id);
                done++;
            }
        }
        finally
        {
            _aiBusy = false;
        }
        if (done > 0)
        {
            RefreshAfterAction();
            if (_activeModal == "detail" && !string.IsNullOrEmpty(_detailPostId) && touchedPosts.Contains(_detailPostId))
            {
                var still = _st.PostOf(_detailPostId);
                if (still != null) ShowDetail(still);
            }
            Toast($"AI 已{(auto ? "自动" : "")}回复 {done} 条评论" + (auto ? "（每轮最多 " + limit + " 条）" : ""));
        }
        else if (lastError.Length > 0)
        {
            Toast("AI 回复失败：" + lastError);
        }
        UpdateAiStatusUi();
        return done;
    }

    /// <summary>真实微博模式：拉取我最近微博下的真实评论 → 调用大模型 → 通过 comments/reply 真实回复。</summary>
    private async Task<int> RunLiveAiScanAsync(bool auto, int maxCount = -1)
    {
        _aiBusy = true;
        UpdateAiStatusUi();
        int done = 0;
        string lastError = "";
        int limit = 1;
        var touchedPosts = new HashSet<string>();
        try
        {
            var pending = await Task.Run(() => _st.FetchLiveAiPending());
            if (pending.Count == 0 && !string.IsNullOrEmpty(_st.LastError)) lastError = _st.LastError;
            limit = maxCount > 0 ? maxCount : (auto ? Math.Max(1, _st.S.Ai.MaxPerScan) : pending.Count);
            foreach (var item in pending.Take(limit))
            {
                var commenter = _st.UserOf(item.Comment.AuthorId);
                var r = await AiClient.GenerateAsync(_st.S.Ai, _st.Me, item.Post, item.Comment, commenter.Name);
                if (!r.Ok) { lastError = r.Error; break; }
                var sent = await Task.Run(() => _st.SendLiveAiReply(item.Post, item.Comment, r.Content));
                if (sent == null) { lastError = _st.LastError; break; }
                touchedPosts.Add(item.Post.Id);
                done++;
            }
        }
        finally
        {
            _aiBusy = false;
        }
        if (done > 0)
        {
            RefreshAfterAction();
            if (_activeModal == "detail" && !string.IsNullOrEmpty(_detailPostId) && touchedPosts.Contains(_detailPostId))
            {
                var still = _st.PostOf(_detailPostId);
                if (still != null) { _st.EnsureLiveComments(still.Id); ShowDetail(still); }
            }
            Toast($"AI 已{(auto ? "自动" : "")}回复 {done} 条真实微博评论" + (auto ? "（每轮最多 " + limit + " 条）" : ""));
        }
        else if (lastError.Length > 0) Toast("AI 回复失败：" + lastError);
        else if (!auto) Toast("没有需要回复的真实评论，全部回完啦");
        UpdateAiStatusUi();
        return done;
    }

    private void UpdateAiStatusUi()
    {
        try { BuildRightPanel(); } catch { }
    }

    private string AiStatusLine()
    {
        var ai = _st.S.Ai;
        int pend = _st.IsLive ? -1 : _st.AiPendingComments().Count;
        if (_aiBusy) return _st.IsLive ? "正在扫描真实评论并调用大模型回复…" : "正在调用大模型回复…";
        if (!_st.AiConfigured) return "尚未配置大模型，点右侧按钮填写 Base URL / Key / 模型";
        string mode = ai.AutoReply ? "自动回复已开启" : "自动回复未开启（可手动触发）";
        string scope = _st.IsLive ? "真实微博评论" : $"待回复 {pend} 条";
        return $"{ai.Model} · {AiClient.HostOf(ai.BaseUrl)} · {mode} · {scope}";
    }

    // ==================== 删除确认 ====================

    private void ConfirmDeletePost(Post p)
    {
        if (p == null) return;
        if (p.AuthorId != _st.S.CurrentUserId)
        {
            Toast("只能删除自己发的微博");
            return;
        }
        string id = p.Id;
        ShowConfirm("删除这条微博？", "删除后无法恢复，这条微博下面的评论和互动通知也会一并清理。", "删除", () =>
        {
            var target = _st.PostOf(id) ?? p;
            bool ok = _st.DeletePost(target);
            string err = _st.LastError;
            _st.ClearLastError();
            _detailPostId = null;
            if (_page == "profile" || _page == "group" || _page == "following") { /* 当前列表重新计算 */ }
            RefreshAfterAction();
            Toast(ok ? (_st.IsLive ? "微博已从微博服务器删除" : "微博已删除") : (string.IsNullOrEmpty(err) ? "只能删除自己发的微博" : "删除失败：" + err));
        });
    }

    private void ShowConfirm(string title, string message, string confirmLabel, Action onConfirm)
    {
        var root = new StackPanel();
        root.Children.Add(ModalHeader(title, null, CloseModal));
        var msg = Ui.Text(message, 13, "TextSecondary", lineHeight: 21);
        msg.Margin = new Thickness(2, 0, 2, 16);
        root.Children.Add(msg);
        var row = new StackPanel { Orientation = Orientation.Horizontal, HorizontalAlignment = HorizontalAlignment.Right };
        var cancel = Ui.Button("取消", false, null, CloseModal, 13, 34, 18);
        var ok = Ui.Button(confirmLabel, false, Icons.Trash, () => { CloseModal(); onConfirm?.Invoke(); }, 13, 34, 18, bgKey: "Danger", fgKey: "White");
        ok.Margin = new Thickness(8, 0, 0, 0);
        row.Children.Add(cancel);
        row.Children.Add(ok);
        root.Children.Add(row);
        ShowModal(ModalCard(root, new Thickness(22, 16, 22, 18)), 430, "confirm");
    }

    // ==================== AI 设置弹窗 ====================

    private FrameworkElement AiField(string label, string hint, FrameworkElement input)
    {
        var sp = new StackPanel { Margin = new Thickness(0, 0, 0, 10) };
        var top = new StackPanel { Orientation = Orientation.Horizontal };
        top.Children.Add(Ui.Text(label, 12.5, "TextPrimary", bold: true, wrap: false));
        if (!string.IsNullOrEmpty(hint))
        {
            var h = Ui.Text("  " + hint, 11, "TextMuted", wrap: false, trim: true);
            h.VerticalAlignment = VerticalAlignment.Center;
            top.Children.Add(h);
        }
        sp.Children.Add(top);
        var wrap = new Border { CornerRadius = new CornerRadius(10), Padding = new Thickness(10, 5, 10, 5), Margin = new Thickness(0, 5, 0, 0), Child = input };
        wrap.SetResourceReference(Border.BackgroundProperty, "InputBg");
        wrap.SetResourceReference(Border.BorderBrushProperty, "CardBorder");
        wrap.BorderThickness = new Thickness(1);
        sp.Children.Add(wrap);
        return sp;
    }

    private TextBox AiTextBox(string text, bool multiline = false, double height = 32)
    {
        var tb = new TextBox
        {
            Style = (Style)Ui.Res("PlainInput"), Text = text ?? "", FontSize = 13,
            Height = multiline ? double.NaN : height, MinHeight = multiline ? height : 0,
            AcceptsReturn = multiline, TextWrapping = TextWrapping.Wrap,
            VerticalScrollBarVisibility = multiline ? ScrollBarVisibility.Auto : ScrollBarVisibility.Disabled,
            VerticalContentAlignment = multiline ? VerticalAlignment.Top : VerticalAlignment.Center,
            Padding = new Thickness(0, multiline ? 4 : 0, 0, multiline ? 4 : 0),
        };
        return tb;
    }

    public void ShowAiSettings()
    {
        var ai = _st.S.Ai ??= new AiConfig();
        var root = new StackPanel();
        root.Children.Add(ModalHeader("AI 自动回复", "填一次大模型信息，保存在本机；换台电脑运行同样能用", CloseModal, "OpenAI 兼容"));

        var scroll = new ScrollViewer
        {
            VerticalScrollBarVisibility = ScrollBarVisibility.Auto, HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled,
            MaxHeight = Math.Max(360, SystemParameters.WorkArea.Height - 170),
        };
        var sp = new StackPanel();

        // 当前状态
        int pending = _st.AiPendingComments().Count;
        var stateTxt = Ui.Text(_st.AiConfigured
            ? $"当前：{ai.Model} · {AiClient.HostOf(ai.BaseUrl)} · {(ai.AutoReply ? "自动回复已开启" : "自动回复未开启")} · 待回复 {pending} 条"
            : $"尚未配置。别人评论我的微博后，AI 可以自动或手动帮你回复（当前待回复 {pending} 条）。",
            12.5, "TextSecondary", lineHeight: 19);
        var stateCard = Ui.Card(stateTxt, new Thickness(12, 9, 12, 9), 12, "QuoteBg", "QuoteBorder");
        stateCard.Margin = new Thickness(0, 0, 0, 4);
        sp.Children.Add(stateCard);

        // 服务商预设
        sp.Children.Add(SectionLabel("快捷填入服务商（都是 OpenAI 兼容的 /chat/completions 接口）"));
        var presetWrap = new WrapPanel();
        var baseBox = AiTextBox(ai.BaseUrl);
        var modelBox = AiTextBox(string.IsNullOrEmpty(ai.Model) ? "gpt-4o-mini" : ai.Model);
        var keyPw = new PasswordBox
        {
            Height = 32, FontSize = 13, FontFamily = new FontFamily(Ui.FontName), Background = Brushes.Transparent,
            BorderThickness = new Thickness(0), Padding = new Thickness(0), VerticalContentAlignment = VerticalAlignment.Center,
            Password = ai.ApiKey ?? "",
        };
        keyPw.SetResourceReference(Control.ForegroundProperty, "TextPrimary");
        keyPw.SetResourceReference(Control.BorderBrushProperty, "Transparent");
        var keyPlain = AiTextBox(ai.ApiKey);
        keyPlain.Visibility = Visibility.Collapsed;
        var keyStack = new Grid();
        keyStack.Children.Add(keyPw);
        keyStack.Children.Add(keyPlain);
        var promptBox = AiTextBox(ai.SystemPrompt, multiline: true, height: 76);

        var statusTxt = Ui.Text("", 12, "TextSecondary", lineHeight: 19);
        void SetStatus(string msg, bool error = false)
        {
            statusTxt.Text = msg ?? "";
            statusTxt.SetResourceReference(TextBlock.ForegroundProperty, error ? "Danger" : "TextSecondary");
        }
        SetStatus(_st.AiConfigured ? $"已配置：{ai.Model} · {AiClient.HostOf(ai.BaseUrl)}，可直接测试连接或保存。" : "填入 Base URL、API Key（本地 Ollama 可不填）和模型名称。");

        foreach (var p in AiClient.Presets)
        {
            var preset = p;
            var b = new Button
            {
                Style = (Style)Ui.Res("SoftButton"), Height = 27, Padding = new Thickness(10, 0, 10, 0), Margin = new Thickness(0, 0, 6, 6),
                FontSize = 12, FontFamily = new FontFamily(Ui.FontName),
                Content = new TextBlock { Text = preset.Name, VerticalAlignment = VerticalAlignment.Center },
            };
            b.SetResourceReference(Control.BackgroundProperty, "ChipBg");
            b.SetResourceReference(Control.ForegroundProperty, "TextSecondary");
            b.Click += (_, _) =>
            {
                baseBox.Text = preset.BaseUrl;
                modelBox.Text = preset.Model;
                SetStatus($"已填入 {preset.Name} 预设，请填写你的 API Key 后保存。");
            };
            presetWrap.Children.Add(b);
        }
        sp.Children.Add(presetWrap);

        // 必填项
        sp.Children.Add(AiField("Base URL", "例：https://api.deepseek.com/v1（自动拼接 /chat/completions）", baseBox));

        var keyRow = new Grid();
        keyRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        keyRow.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        keyStack.SetValue(Grid.ColumnProperty, 0);
        keyRow.Children.Add(keyStack);
        var showKey = new CheckBox { Content = "显示", FontSize = 12, FontFamily = new FontFamily(Ui.FontName), Margin = new Thickness(8, 0, 0, 0), VerticalAlignment = VerticalAlignment.Center };
        showKey.SetResourceReference(Control.ForegroundProperty, "TextSecondary");
        showKey.Checked += (_, _) => { keyPlain.Text = keyPw.Password; keyPlain.Visibility = Visibility.Visible; keyPw.Visibility = Visibility.Collapsed; };
        showKey.Unchecked += (_, _) => { keyPw.Password = keyPlain.Text; keyPlain.Visibility = Visibility.Collapsed; keyPw.Visibility = Visibility.Visible; };
        Grid.SetColumn(showKey, 1);
        keyRow.Children.Add(showKey);
        sp.Children.Add(AiField("API Key", "只保存在本机 state.json；本地 Ollama 可留空", keyRow));

        sp.Children.Add(AiField("模型", "例：deepseek-chat / gpt-4o-mini / qwen-plus", modelBox));
        sp.Children.Add(AiField("系统提示词（人设）", "告诉 AI 用什么语气替你回复", promptBox));

        // 回复长度 & 每轮条数
        int maxChars = ai.MaxChars > 0 ? ai.MaxChars : 80;
        int perScan = ai.MaxPerScan > 0 ? ai.MaxPerScan : 2;
        sp.Children.Add(SectionLabel("回复偏好"));
        var prefRow = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 0, 0, 4) };

        StackPanel Chips(string title, (int v, string label)[] opts, int current, Action<int> pick)
        {
            var box = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 0, 18, 0) };
            var t = Ui.Text(title, 12, "TextMuted", wrap: false);
            t.Margin = new Thickness(0, 0, 6, 0);
            box.Children.Add(t);
            foreach (var o in opts)
            {
                int val = o.v;
                var chip = Chip(o.label, val == current, () => { pick(val); RefreshAiPrefs(box, title, opts, val, pick); });
                box.Children.Add(chip);
            }
            return box;
        }
        // 用简单的 Tag 记录当前值，点选后立即更新视觉
        prefRow.Children.Add(Chips("回复长度", new[] { (40, "短"), (80, "中"), (140, "长") }, maxChars, v => maxChars = v));
        prefRow.Children.Add(Chips("每轮最多", new[] { (1, "1 条"), (2, "2 条"), (3, "3 条"), (5, "5 条") }, perScan, v => perScan = v));
        sp.Children.Add(prefRow);

        var autoCb = new CheckBox
        {
            Content = "自动回复：每 12 秒检查一次，自动回复别人在我微博下还没回过的评论", IsChecked = ai.AutoReply,
            FontSize = 12.5, FontFamily = new FontFamily(Ui.FontName), Margin = new Thickness(2, 6, 0, 4),
        };
        autoCb.SetResourceReference(Control.ForegroundProperty, "TextPrimary");
        sp.Children.Add(autoCb);

        statusTxt.Margin = new Thickness(2, 2, 0, 6);
        sp.Children.Add(statusTxt);

        var note = Ui.Text("说明：任何兼容 OpenAI Chat Completions 的服务都可以（OpenAI、DeepSeek、通义千问、Moonshot、硅基流动、本地 Ollama 等）。程序只在本机直接请求你填的 Base URL，不经过第三方服务器；请确认该服务允许你的网络访问。", 11.5, "TextMuted", lineHeight: 18);
        note.Margin = new Thickness(2, 0, 0, 6);
        sp.Children.Add(note);

        scroll.Content = sp;
        root.Children.Add(scroll);

        // 读取当前表单
        string CurrentKey() => showKey.IsChecked == true ? keyPlain.Text.Trim() : keyPw.Password.Trim();
        void ApplyFields()
        {
            ai.BaseUrl = baseBox.Text.Trim();
            ai.ApiKey = CurrentKey();
            ai.Model = modelBox.Text.Trim();
            ai.SystemPrompt = string.IsNullOrWhiteSpace(promptBox.Text) ? AiConfig.DefaultSystemPrompt : promptBox.Text.Trim();
            ai.AutoReply = autoCb.IsChecked == true;
            ai.MaxChars = maxChars;
            ai.MaxPerScan = Math.Max(1, perScan);
        }
        AiConfig Snapshot()
        {
            return new AiConfig
            {
                BaseUrl = baseBox.Text.Trim(), ApiKey = CurrentKey(), Model = modelBox.Text.Trim(),
                SystemPrompt = string.IsNullOrWhiteSpace(promptBox.Text) ? AiConfig.DefaultSystemPrompt : promptBox.Text.Trim(),
                MaxChars = maxChars, MaxPerScan = Math.Max(1, perScan), AutoReply = autoCb.IsChecked == true,
            };
        }

        // 底部按钮
        var foot = new Grid { Margin = new Thickness(0, 12, 0, 0) };
        foot.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        foot.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        var leftBtns = new StackPanel { Orientation = Orientation.Horizontal };
        var testBtn = Ui.Button("测试连接", false, Icons.Ai, null, 12.5, 36, 14);
        testBtn.Click += async (_, _) =>
        {
            var snap = Snapshot();
            if (string.IsNullOrWhiteSpace(snap.BaseUrl) || string.IsNullOrWhiteSpace(snap.Model)) { SetStatus("请先填写 Base URL 和模型名称。", true); return; }
            testBtn.IsEnabled = false;
            SetStatus("正在测试连接…");
            var r = await AiClient.TestAsync(snap);
            testBtn.IsEnabled = true;
            if (r.Ok) SetStatus($"连接成功 · {r.Ms} ms · 模型回复：{AiClient.CleanReply(r.Content, 40)}");
            else SetStatus("连接失败：" + r.Error, true);
        };
        leftBtns.Children.Add(testBtn);

        var replyBtn = Ui.Button($"立即回复待回评论（{pending}）", false, Icons.Comment, null, 12.5, 36, 14);
        replyBtn.Margin = new Thickness(8, 0, 0, 0);
        replyBtn.IsEnabled = pending > 0;
        replyBtn.Click += async (_, _) =>
        {
            var snap = Snapshot();
            if (string.IsNullOrWhiteSpace(snap.BaseUrl) || string.IsNullOrWhiteSpace(snap.Model)) { SetStatus("请先填写 Base URL、模型名称。", true); return; }
            ApplyFields();
            _st.Save();
            replyBtn.IsEnabled = false;
            SetStatus($"正在调用 {snap.Model} 回复 {_st.AiPendingComments().Count} 条评论…");
            int done = await RunAiScanAsync(auto: false);
            int left = _st.AiPendingComments().Count;
            SetStatus(done > 0 ? $"已回复 {done} 条，还剩 {left} 条待回复。" : (left == 0 ? "没有待回复的评论了。" : "这次没有回复成功，请检查上方的错误提示。"), done == 0 && left > 0);
            replyBtn.IsEnabled = left > 0;
            replyBtn.Content = new TextBlock { Text = $"立即回复待回评论（{left}）", VerticalAlignment = VerticalAlignment.Center };
        };
        leftBtns.Children.Add(replyBtn);
        foot.Children.Add(leftBtns);

        var rightBtns = new StackPanel { Orientation = Orientation.Horizontal };
        var cancelBtn = Ui.Button("取消", false, null, CloseModal, 12.5, 36, 16);
        rightBtns.Children.Add(cancelBtn);
        var saveBtn = Ui.Button("保存", true, Icons.Check, () =>
        {
            string url = baseBox.Text.Trim();
            string model = modelBox.Text.Trim();
            if (url.Length == 0 || model.Length == 0) { SetStatus("请填写 Base URL 和模型名称。", true); return; }
            if (!url.StartsWith("http://", StringComparison.OrdinalIgnoreCase) && !url.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            { SetStatus("Base URL 需要以 http:// 或 https:// 开头。", true); return; }
            string key = CurrentKey();
            if (key.Length == 0 && !(url.Contains("127.0.0.1") || url.Contains("localhost"))) { SetStatus("请填写 API Key（本地 Ollama 才可留空）。", true); return; }
            ApplyFields();
            _st.Save();
            CloseModal();
            RefreshAfterAction();
            Toast(ai.AutoReply ? "AI 配置已保存，自动回复已开启" : "AI 配置已保存");
            if (ai.AutoReply) _ = RunAiScanAsync(auto: true);
        }, 12.5, 36, 18);
        saveBtn.Margin = new Thickness(8, 0, 0, 0);
        rightBtns.Children.Add(saveBtn);
        Grid.SetColumn(rightBtns, 1);
        foot.Children.Add(rightBtns);
        root.Children.Add(foot);

        ShowModal(ModalCard(root, new Thickness(22, 16, 22, 16)), 660, "ai", dimClose: true);
    }

    private static void RefreshAiPrefs(StackPanel box, string title, (int v, string label)[] opts, int picked, Action<int> pick)
    {
        // 重新构建该行 chips 的选中样式
        var parent = box.Parent as Panel;
        if (parent == null) return;
        box.Children.Clear();
        var t = Ui.Text(title, 12, "TextMuted", wrap: false);
        t.Margin = new Thickness(0, 0, 6, 0);
        box.Children.Add(t);
        var self = (MainWindow)Application.Current.MainWindow;
        foreach (var o in opts)
        {
            int val = o.v;
            var chip = self.ChipForPref(o.label, val == picked, () =>
            {
                pick(val);
                RefreshAiPrefs(box, title, opts, val, pick);
            });
            box.Children.Add(chip);
        }
    }

    private Button ChipForPref(string text, bool active, Action click)
    {
        var btn = new Button
        {
            Style = (Style)Ui.Res("ChipButton"), Content = text, Height = 27, Margin = new Thickness(4, 0, 0, 0),
            FontWeight = active ? FontWeights.SemiBold : FontWeights.Normal,
        };
        if (active) { btn.SetResourceReference(Control.BackgroundProperty, "ChipActiveBg"); btn.SetResourceReference(Control.ForegroundProperty, "ChipActiveText"); }
        else { btn.SetResourceReference(Control.BackgroundProperty, "ChipBg"); btn.SetResourceReference(Control.ForegroundProperty, "TextSecondary"); }
        btn.Click += (_, _) => click();
        return btn;
    }
}