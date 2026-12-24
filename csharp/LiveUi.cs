using System.Diagnostics;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;

namespace DesktopWeibo;

public partial class MainWindow
{
    /// <summary>真实模式下调用 AppState 的写操作后，把微博返回的错误用 Toast 展示出来。</summary>
    private void LiveAware(Action action, string okMsg = null)
    {
        _st.ClearLastError();
        action();
        if (!string.IsNullOrEmpty(_st.LastError))
        {
            string err = _st.LastError;
            _st.ClearLastError();
            Toast(err);
        }
        else if (okMsg != null && _st.IsLive)
        {
            Toast(okMsg);
        }
    }

    public void ShowLiveLogin(bool returnToLogin = false)
    {
        _activeModal = "live-login";
        _modalClosed = null;
        var root = new StackPanel();
        root.Children.Add(ModalHeader("真实微博账号 · 开放平台 OAuth 2.0",
            "直连 api.weibo.com：登录后刷到的是真实关注流，发微博/评论/删除/关注分组/AI 回复都走微博开放平台接口",
            () => { if (returnToLogin) ShowLogin(false); else CloseModal(); }));

        // 当前状态
        var statusCard = Ui.Card(Ui.Col(5,
            Ui.Row(6,
                Ui.Pill(_st.IsLive ? "真实微博已连接" : "未连接真实账号", _st.IsLive ? "Success" : "ChipBg", _st.IsLive ? "White" : "TextMuted", 10.5, 7, 1.5),
                Ui.Text(_st.IsLive ? $"@{_st.S.Weibo.Name} · uid {_st.S.Weibo.Uid}" : "当前为离线演示账号", 12.5, "TextPrimary", bold: true, wrap: false)),
            Ui.Text(_st.IsLive
                ? $"最近同步：{_st.S.Weibo.LastSyncAt} · {_st.S.Weibo.LastSyncSummary}" + (string.IsNullOrEmpty(_st.S.Weibo.LastSyncError) ? "" : $"\n部分接口受限：{_st.S.Weibo.LastSyncError}")
                : "真实模式需要微博开放平台应用的 App Key / App Secret，或者一个已有的 access_token。", 11.5, "TextSecondary", lineHeight: 18)
        ), new Thickness(11, 9, 11, 9), 11, "QuoteBg", "QuoteBorder");
        root.Children.Add(statusCard);

        if (_st.IsLive)
        {
            var liveRow = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 8, 0, 6) };
            var refreshBtn = Ui.Button("立即刷新真实数据", true, Icons.Refresh, () =>
            {
                var old = Mouse.OverrideCursor;
                Mouse.OverrideCursor = Cursors.Wait;
                try { _st.RefreshLiveAll(); }
                finally { Mouse.OverrideCursor = old; }
                CloseModal();
                _page = "home";
                RenderAll();
                Toast(string.IsNullOrEmpty(_st.S.Weibo.LastSyncError) ? "已从微博服务器刷新" : "已刷新（部分接口受限）：" + _st.S.Weibo.LastSyncError);
            }, 12.5, 34, 12);
            var logoutBtn = Ui.Button("退出真实账号 / 回到离线演示", false, Icons.Logout, () =>
            {
                _st.LogoutLive();
                CloseModal();
                RenderAll();
                ShowLogin();
                Toast("已退出真实微博账号");
            }, 12.5, 34, 12);
            logoutBtn.Margin = new Thickness(8, 0, 0, 0);
            liveRow.Children.Add(refreshBtn);
            liveRow.Children.Add(logoutBtn);
            root.Children.Add(liveRow);
        }

        var errText = Ui.Text("", 12, "Danger", lineHeight: 18);
        errText.Margin = new Thickness(2, 2, 2, 6);
        root.Children.Add(errText);

        TextBox Input(string value, bool password = false, string hint = "")
        {
            var tb = new TextBox
            {
                Style = (Style)Ui.Res("PlainInput"), Text = value ?? "", Height = 34, FontSize = 12.5,
                TextWrapping = TextWrapping.NoWrap, VerticalContentAlignment = VerticalAlignment.Center,
                ToolTip = string.IsNullOrEmpty(hint) ? null : hint,
                Background = password ? Ui.BrushOf("InputBg") : Ui.BrushOf("InputBg"),
            };
            return tb;
        }
        FrameworkElement Field(string label, FrameworkElement input, string hint = null)
        {
            var sp = new StackPanel { Margin = new Thickness(0, 0, 0, 8) };
            sp.Children.Add(Ui.Text(label, 11.5, "TextSecondary", bold: true));
            input.Margin = new Thickness(0, 3, 0, 0);
            sp.Children.Add(input);
            if (!string.IsNullOrEmpty(hint))
            {
                var h = Ui.Text(hint, 10.5, "TextMuted", lineHeight: 15);
                h.Margin = new Thickness(0, 3, 0, 0);
                sp.Children.Add(h);
            }
            return sp;
        }

        // 方式 A：OAuth 2.0 授权码
        var authHead = Ui.Text("方式一 · 微博开放平台 OAuth 2.0 授权（推荐）", 13.5, "TextPrimary", bold: true);
        authHead.Margin = new Thickness(2, 4, 0, 6);
        root.Children.Add(authHead);
        var keyBox = Input(_st.S.Weibo.AppKey, hint: "微博开放平台 → 我的应用 → 基本信息 → App Key");
        var secretBox = Input("", password: true, hint: "App Secret 只用于本次换取 token，不会写入磁盘");
        var redirectBox = Input(string.IsNullOrWhiteSpace(_st.S.Weibo.RedirectUri) ? "https://api.weibo.com/oauth2/default.html" : _st.S.Weibo.RedirectUri,
            hint: "需与开放平台应用里配置的重定向地址一致；默认 default.html");
        root.Children.Add(Field("App Key", keyBox));
        root.Children.Add(Field("App Secret", secretBox));
        root.Children.Add(Field("Redirect URI（回调地址）", redirectBox));

        var codeBox = Input("", hint: "授权成功后浏览器地址栏里会带 code=...，整段回调地址粘贴过来也可以");
        var authRow = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 0, 0, 6) };
        var openBtn = Ui.Button("1. 打开微博授权页", false, Icons.Link, () =>
        {
            string key = keyBox.Text.Trim();
            if (key.Length == 0) { errText.Text = "请先填写 App Key"; keyBox.Focus(); return; }
            errText.Text = "";
            try
            {
                Process.Start(new ProcessStartInfo(WeiboApi.BuildAuthorizeUrl(key, redirectBox.Text.Trim())) { UseShellExecute = true });
                errText.Text = "已打开浏览器：登录并点「授权」后，把跳转地址栏整段复制到下面。";
                errText.SetResourceReference(TextBlock.ForegroundProperty, "TextSecondary");
            }
            catch (Exception ex) { errText.Text = "打开浏览器失败：" + ex.Message; }
        }, 12.5, 34, 12);
        authRow.Children.Add(openBtn);
        root.Children.Add(authRow);
        root.Children.Add(Field("授权码 / 回调地址", codeBox));

        var codeBtn = Ui.Button("2. 用授权码登录真实微博", true, Icons.Check, null, 12.5, 36, 14);
        codeBtn.Click += async (_, _) =>
        {
            string key = keyBox.Text.Trim(), secret = secretBox.Text.Trim(), redirect = redirectBox.Text.Trim(), code = codeBox.Text.Trim();
            if (key.Length == 0 || secret.Length == 0) { errText.Text = "请填写 App Key 和 App Secret"; return; }
            if (code.Length == 0) { errText.Text = "请先把微博返回的授权码或回调地址粘贴进来"; return; }
            codeBtn.IsEnabled = false;
            errText.SetResourceReference(TextBlock.ForegroundProperty, "TextSecondary");
            errText.Text = "正在换取 access_token 并拉取真实关注流，请稍候…";
            bool ok = await Task.Run(() => _st.LoginWithCode(key, secret, redirect, code));
            codeBtn.IsEnabled = true;
            if (ok)
            {
                CloseModal();
                _page = "home";
                _filter = HomeFilter.Following;
                RenderAll();
                Toast($"真实微博登录成功，欢迎回来，{_st.Me.Name}" + (string.IsNullOrEmpty(_st.S.Weibo.LastSyncError) ? "" : "（部分接口受限）"));
            }
            else
            {
                errText.SetResourceReference(TextBlock.ForegroundProperty, "Danger");
                errText.Text = "登录失败：" + _st.LastError;
            }
        };
        root.Children.Add(codeBtn);

        // 方式 B：已有 access_token
        var tokenHead = Ui.Text("方式二 · 直接使用已有 Access Token", 13.5, "TextPrimary", bold: true);
        tokenHead.Margin = new Thickness(2, 14, 0, 6);
        root.Children.Add(tokenHead);
        var tokenBox = Input("", hint: "已经通过其他工具/旧客户端拿到 access_token 时可直接粘贴");
        root.Children.Add(Field("Access Token", tokenBox));
        var tokenBtn = Ui.Button("用 Access Token 登录真实微博", false, Icons.Check, null, 12.5, 36, 14);
        tokenBtn.Click += async (_, _) =>
        {
            string token = tokenBox.Text.Trim();
            if (token.Length == 0) { errText.Text = "请填写 Access Token"; return; }
            tokenBtn.IsEnabled = false;
            errText.SetResourceReference(TextBlock.ForegroundProperty, "TextSecondary");
            errText.Text = "正在校验 access_token 并拉取真实数据，请稍候…";
            bool ok = await Task.Run(() => _st.LoginWithAccessToken(token));
            tokenBtn.IsEnabled = true;
            if (ok)
            {
                CloseModal();
                _page = "home";
                _filter = HomeFilter.Following;
                RenderAll();
                Toast($"真实微博登录成功，欢迎回来，{_st.Me.Name}");
            }
            else
            {
                errText.SetResourceReference(TextBlock.ForegroundProperty, "Danger");
                errText.Text = "登录失败：" + _st.LastError;
            }
        };
        root.Children.Add(tokenBtn);

        var note = Ui.Text("说明：access_token 会明文保存在本机数据目录的 state.json 中，只用于当前电脑直连 api.weibo.com；App Secret 只参与本次换取 token，不落盘。若接口返回 10014/10023，表示该微博应用没有对应高级接口权限，需要到微博开放平台为应用申请。",
            10.8, "TextMuted", lineHeight: 16);
        note.Margin = new Thickness(2, 10, 2, 0);
        root.Children.Add(note);

        var scroll = new ScrollViewer
        {
            VerticalScrollBarVisibility = ScrollBarVisibility.Auto, HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled,
            Content = root, MaxHeight = Math.Max(460, SystemParameters.WorkArea.Height - 100),
        };
        ShowModal(ModalCard(scroll, new Thickness(22, 16, 22, 18)), 620, "live-login", dimClose: !returnToLogin);
        keyBox.Focus();
    }
}