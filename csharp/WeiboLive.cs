using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace DesktopWeibo;

public class WeiboException : Exception
{
    public int Code { get; }
    public WeiboException(string message, int code) : base(message) { Code = code; }
}

/// <summary>微博开放平台 v2 客户端（OAuth 2.0 + REST API），所有请求都直连 api.weibo.com。</summary>
public static class WeiboApi
{
    public static string ApiBase => (Environment.GetEnvironmentVariable("WB_API_BASE") ?? "https://api.weibo.com/2/").TrimEnd('/') + "/";
    public static string OAuthTokenUrl => Environment.GetEnvironmentVariable("WB_OAUTH_TOKEN_URL") ?? "https://api.weibo.com/oauth2/access_token";
    public static string OAuthAuthorizeUrl => Environment.GetEnvironmentVariable("WB_OAUTH_AUTHORIZE_URL") ?? "https://api.weibo.com/oauth2/authorize";

    private static readonly HttpClient Http = new() { Timeout = TimeSpan.FromSeconds(20) };

    static WeiboApi()
    {
        Http.DefaultRequestHeaders.UserAgent.ParseAdd("DesktopWeibo/3.2 (C# WPF; +https://github.com/masterwgj/desktop-weibo)");
    }

    public static string BuildAuthorizeUrl(string appKey, string redirectUri)
    {
        return $"{OAuthAuthorizeUrl}?client_id={Uri.EscapeDataString(appKey ?? "")}&redirect_uri={Uri.EscapeDataString(string.IsNullOrWhiteSpace(redirectUri) ? "https://api.weibo.com/oauth2/default.html" : redirectUri)}&response_type=code&display=page";
    }

    public static string ParseCode(string input)
    {
        string s = (input ?? "").Trim();
        if (s.Length == 0) return "";
        int idx = s.IndexOf("code=", StringComparison.OrdinalIgnoreCase);
        if (idx >= 0)
        {
            s = s.Substring(idx + 5);
            int amp = s.IndexOf('&'); if (amp >= 0) s = s.Substring(0, amp);
            int hash = s.IndexOf('#'); if (hash >= 0) s = s.Substring(0, hash);
            s = Uri.UnescapeDataString(s);
        }
        return s.Trim();
    }

    public static (string Token, string Uid) ExchangeCode(string appKey, string appSecret, string redirectUri, string codeOrUrl)
    {
        string code = ParseCode(codeOrUrl);
        if (code.Length == 0) throw new WeiboException("请粘贴微博返回的授权码或完整回调地址（里面要包含 code=）", 0);
        if (string.IsNullOrWhiteSpace(appKey) || string.IsNullOrWhiteSpace(appSecret)) throw new WeiboException("请填写微博开放平台的 App Key 和 App Secret", 0);
        string redirect = string.IsNullOrWhiteSpace(redirectUri) ? "https://api.weibo.com/oauth2/default.html" : redirectUri.Trim();
        using var content = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["client_id"] = appKey.Trim(),
            ["client_secret"] = appSecret.Trim(),
            ["grant_type"] = "authorization_code",
            ["code"] = code,
            ["redirect_uri"] = redirect,
        });
        using var resp = Http.PostAsync(OAuthTokenUrl, content).GetAwaiter().GetResult();
        string body = resp.Content.ReadAsStringAsync().GetAwaiter().GetResult();
        using var doc = ParseJsonOrThrow(body, (int)resp.StatusCode);
        string token = Str(doc.RootElement, "access_token");
        string uid = Str(doc.RootElement, "uid");
        if (token.Length == 0) throw new WeiboException("换取 access_token 失败：" + ErrorOf(doc.RootElement, body), 0);
        return (token, uid);
    }

    public static JsonElement Call(string token, string endpoint, string method = "GET", Dictionary<string, string> parameters = null)
    {
        string ep = endpoint.Trim().TrimStart('/');
        if (!ep.EndsWith(".json", StringComparison.OrdinalIgnoreCase)) ep += ".json";
        var p = new Dictionary<string, string>();
        if (parameters != null) foreach (var kv in parameters) if (kv.Value != null) p[kv.Key] = kv.Value;
        if (!string.IsNullOrEmpty(token)) p["access_token"] = token;
        string url = ApiBase + ep;
        HttpResponseMessage resp;
        if (string.Equals(method, "POST", StringComparison.OrdinalIgnoreCase))
        {
            var req = new HttpRequestMessage(HttpMethod.Post, url) { Content = new FormUrlEncodedContent(p) };
            resp = Http.SendAsync(req).GetAwaiter().GetResult();
        }
        else
        {
            string q = string.Join("&", p.Select(kv => Uri.EscapeDataString(kv.Key) + "=" + Uri.EscapeDataString(kv.Value ?? "")));
            if (q.Length > 0) url += "?" + q;
            resp = Http.GetAsync(url).GetAwaiter().GetResult();
        }
        using (resp)
        {
            string body = resp.Content.ReadAsStringAsync().GetAwaiter().GetResult();
            using var doc = ParseJsonOrThrow(body, (int)resp.StatusCode);
            var root = doc.RootElement;
            if (root.ValueKind == JsonValueKind.Object && (root.TryGetProperty("error_code", out var ec) || (root.TryGetProperty("error", out var er) && er.ValueKind == JsonValueKind.String && !root.TryGetProperty("statuses", out _) && !root.TryGetProperty("users", out _))))
            {
                int code = 0;
                if (root.TryGetProperty("error_code", out var ecv))
                    int.TryParse(ecv.ValueKind == JsonValueKind.Number ? ecv.GetRawText() : ecv.GetString(), out code);
                string msg = ErrorOf(root, body);
                throw new WeiboException(FriendlyError(code, msg), code);
            }
            if (!resp.IsSuccessStatusCode) throw new WeiboException(FriendlyError(0, $"HTTP {(int)resp.StatusCode} {body}" ), (int)resp.StatusCode);
            return root.Clone();
        }
    }

    public static JsonElement UploadStatus(string token, string text, string imagePath)
    {
        string ep = ApiBase + "statuses/upload.json";
        using var form = new MultipartFormDataContent();
        form.Add(new StringContent(token ?? ""), "access_token");
        form.Add(new StringContent(text ?? ""), "status");
        byte[] bytes = File.ReadAllBytes(imagePath);
        string ext = Path.GetExtension(imagePath).ToLowerInvariant();
        string mime = ext switch { ".png" => "image/png", ".gif" => "image/gif", ".webp" => "image/webp", ".bmp" => "image/bmp", _ => "image/jpeg" };
        var pic = new ByteArrayContent(bytes);
        pic.Headers.ContentType = new MediaTypeHeaderValue(mime);
        form.Add(pic, "pic", "image" + (ext.Length > 0 ? ext : ".jpg"));
        using var resp = Http.PostAsync(ep, form).GetAwaiter().GetResult();
        string body = resp.Content.ReadAsStringAsync().GetAwaiter().GetResult();
        using var doc = ParseJsonOrThrow(body, (int)resp.StatusCode);
        var root = doc.RootElement;
        if (root.TryGetProperty("error_code", out var ec) || root.TryGetProperty("error", out _))
        {
            int code = 0; if (root.TryGetProperty("error_code", out var ecv)) int.TryParse(ecv.ValueKind == JsonValueKind.Number ? ecv.GetRawText() : ecv.GetString(), out code);
            throw new WeiboException(FriendlyError(code, ErrorOf(root, body)), code);
        }
        if (!resp.IsSuccessStatusCode) throw new WeiboException(FriendlyError(0, $"HTTP {(int)resp.StatusCode}"), (int)resp.StatusCode);
        return root.Clone();
    }

    public static string GetUid(string token)
    {
        var root = Call(token, "account/get_uid", "GET");
        string uid = Str(root, "uid");
        if (uid.Length == 0) throw new WeiboException("无法获取当前授权用户 uid", 0);
        return uid;
    }

    public static User ShowUser(string token, string uid)
    {
        var root = Call(token, "users/show", "GET", new Dictionary<string, string> { ["uid"] = uid });
        return ParseUser(root);
    }

    private static JsonDocument ParseJsonOrThrow(string body, int httpCode)
    {
        try { return JsonDocument.Parse(string.IsNullOrWhiteSpace(body) ? "{}" : body); }
        catch
        {
            if (httpCode >= 400) throw new WeiboException($"微博接口返回 HTTP {httpCode}：{body.Substring(0, Math.Min(120, body.Length))}", httpCode);
            throw new WeiboException("微博接口返回了非 JSON 内容：" + body.Substring(0, Math.Min(120, body.Length)), 0);
        }
    }

    private static string ErrorOf(JsonElement root, string body)
    {
        if (root.ValueKind == JsonValueKind.Object)
        {
            if (root.TryGetProperty("error", out var e) && e.ValueKind == JsonValueKind.String) return e.GetString() ?? "";
            if (root.TryGetProperty("error_msg", out var em) && em.ValueKind == JsonValueKind.String) return em.GetString() ?? "";
        }
        return body.Substring(0, Math.Min(160, body.Length));
    }

    public static string FriendlyError(int code, string msg)
    {
        string hint = code switch
        {
            21327 or 21332 => "access_token 已过期，请在「设置 → 账号与登录 → 真实微博账号」重新授权",
            20003 or 10016 or 21319 => "access_token 无效，请重新授权",
            10014 or 10025 or 10026 or 10029 or 10032 or 10023 => "当前微博应用没有该接口权限（高级权限），请到微博开放平台为应用申请对应接口权限",
            10006 or 10027 or 20001 or 20012 => "应用不存在或 App Key / App Secret 不正确",
            10017 or 10022 => "微博接口调用频率超限，请稍后再试",
            10003 or 10008 or 10009 or 10010 or 10011 or 10012 or 10013 => "请求参数不正确",
            10001 or 10002 => "微博服务器暂时不可用，请稍后再试",
            _ => "微博接口返回错误" + (code != 0 ? $"（{code}）" : ""),
        };
        if (code == 10014 && msg.Contains("comment", StringComparison.OrdinalIgnoreCase)) hint = "评论接口需要微博开放平台高级权限";
        return string.IsNullOrWhiteSpace(msg) ? hint : $"{hint}：{msg}";
    }

    // ---------------- JSON 转换 ----------------

    public static string Str(JsonElement e, string name)
    {
        if (e.ValueKind != JsonValueKind.Object || !e.TryGetProperty(name, out var v)) return "";
        return v.ValueKind switch
        {
            JsonValueKind.String => v.GetString() ?? "",
            JsonValueKind.Number => v.GetRawText(),
            JsonValueKind.True => "true",
            JsonValueKind.False => "false",
            _ => "",
        };
    }

    private static int Int(JsonElement e, string name)
    {
        string s = Str(e, name);
        return int.TryParse(s, out var n) ? n : 0;
    }

    private static long Long(JsonElement e, string name)
    {
        string s = Str(e, name);
        return long.TryParse(s, out var n) ? n : 0;
    }

    public static string StripHtml(string html)
    {
        if (string.IsNullOrEmpty(html)) return "";
        string s = Regex.Replace(html, @"<br\s*/?>", "\n", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"<[^>]+>", "");
        s = WebUtility.HtmlDecode(s).Replace("\u200b", "").Replace("\uFEFF", "");
        return s.Trim();
    }

    public static DateTime ParseTime(string s)
    {
        if (string.IsNullOrWhiteSpace(s)) return DateTime.Now;
        if (DateTime.TryParseExact(s.Trim(), "ddd MMM dd HH:mm:ss zzz yyyy", CultureInfo.InvariantCulture, DateTimeStyles.None, out var dt))
        {
            try { return dt.ToLocalTime(); } catch { return dt; }
        }
        return DateTime.TryParse(s, out var d2) ? d2 : DateTime.Now;
    }

    public static User ParseUser(JsonElement u)
    {
        if (u.ValueKind != JsonValueKind.Object) return new User { Id = "wb_unknown", Name = "微博用户", Avatar = "assets/brand/bluebird.png" };
        string raw = Str(u, "idstr"); if (raw.Length == 0) raw = Str(u, "id");
        string avatar = Str(u, "avatar_hd"); if (avatar.Length == 0) avatar = Str(u, "avatar_large"); if (avatar.Length == 0) avatar = Str(u, "profile_image_url");
        string domain = Str(u, "domain");
        string loc = Str(u, "location");
        bool verified = Str(u, "verified") == "true";
        int vtype = Int(u, "verified_type");
        string ver = verified ? (vtype == 0 ? "yellow" : "blue") : null;
        return new User
        {
            Id = "wb_" + raw,
            Name = string.IsNullOrWhiteSpace(Str(u, "screen_name")) ? ("微博用户" + raw) : Str(u, "screen_name"),
            Handle = string.IsNullOrWhiteSpace(domain) ? "wb" + raw : domain,
            Avatar = string.IsNullOrWhiteSpace(avatar) ? "assets/brand/bluebird.png" : avatar.Replace("http://", "https://"),
            Bio = Str(u, "description"),
            Role = string.IsNullOrWhiteSpace(loc) ? "微博用户" : loc,
            Verified = ver,
            Followers = Long(u, "followers_count"),
            Friends = Long(u, "friends_count"),
            Posts = Long(u, "statuses_count"),
            Followed = false,
        };
    }

    public static Post ParsePost(JsonElement st, out List<User> users)
    {
        users = new List<User>();
        if (st.ValueKind != JsonValueKind.Object) return null;
        string id = Str(st, "idstr"); if (id.Length == 0) id = Str(st, "id");
        if (id.Length == 0) return null;
        User author = ParseUser(st.TryGetProperty("user", out var u) ? u : default);
        users.Add(author);
        string text = Str(st, "text_raw");
        if (text.Length == 0) text = StripHtml(Str(st, "text"));
        var post = new Post
        {
            Id = id,
            AuthorId = author.Id,
            CreatedAt = ParseTime(Str(st, "created_at")),
            Source = StripHtml(Str(st, "source")),
            Text = text,
            RepostCount = Int(st, "reposts_count"),
            CommentCount = Int(st, "comments_count"),
            LikeCount = Int(st, "attitudes_count"),
            ReadCount = Int(st, "reads_count"),
        };
        // 九宫格图片
        if (st.TryGetProperty("pic_infos", out var infos) && infos.ValueKind == JsonValueKind.Object)
        {
            foreach (var prop in infos.EnumerateObject())
            {
                if (post.Images.Count >= 9) break;
                string url = "";
                foreach (var size in new[] { "large", "bmiddle", "thumbnail" })
                {
                    if (prop.Value.ValueKind == JsonValueKind.Object && prop.Value.TryGetProperty(size, out var sz) && sz.ValueKind == JsonValueKind.Object)
                    {
                        url = Str(sz, "url"); if (url.Length > 0) break;
                    }
                }
                if (url.Length > 0) post.Images.Add(url.Replace("http://", "https://"));
            }
        }
        if (post.Images.Count == 0 && st.TryGetProperty("pic_urls", out var pus) && pus.ValueKind == JsonValueKind.Array)
        {
            foreach (var pu in pus.EnumerateArray())
            {
                if (post.Images.Count >= 9) break;
                string url = Str(pu, "thumbnail_pic");
                if (url.Length > 0) post.Images.Add(url.Replace("/thumbnail/", "/bmiddle/").Replace("http://", "https://"));
            }
        }
        if (st.TryGetProperty("retweeted_status", out var rt) && rt.ValueKind == JsonValueKind.Object && rt.ValueKind != JsonValueKind.Null)
        {
            var rp = ParsePost(rt, out var rusers);
            users.AddRange(rusers);
            if (rp != null)
            {
                string rtext = rp.Text;
                post.Repost = new RepostInfo
                {
                    Id = rp.Id,
                    AuthorId = rp.AuthorId,
                    Text = rtext,
                    Images = rp.Images.Take(1).ToList(),
                    CreatedAt = rp.CreatedAt,
                    RepostCount = rp.RepostCount,
                    CommentCount = rp.CommentCount,
                };
            }
        }
        return post;
    }

    public static Comment ParseComment(JsonElement c, out User author)
    {
        author = ParseUser(c.TryGetProperty("user", out var u) ? u : default);
        string id = Str(c, "idstr"); if (id.Length == 0) id = Str(c, "id");
        string text = Str(c, "text_raw"); if (text.Length == 0) text = StripHtml(Str(c, "text"));
        string replyTo = null;
        string replyCid = null;
        if (c.TryGetProperty("reply_comment", out var rc) && rc.ValueKind == JsonValueKind.Object)
        {
            replyCid = Str(rc, "idstr"); if (replyCid.Length == 0) replyCid = Str(rc, "id");
            if (rc.TryGetProperty("user", out var ru) && ru.ValueKind == JsonValueKind.Object) replyTo = Str(ru, "screen_name");
        }
        return new Comment
        {
            Id = id,
            AuthorId = author.Id,
            Text = text,
            CreatedAt = ParseTime(Str(c, "created_at")),
            ReplyTo = replyTo,
            ReplyCid = replyCid,
            Likes = Int(c, "like_counts"),
        };
    }
}

public partial class AppState
{
    public bool IsLive => S.Weibo != null && S.Weibo.Enabled && !string.IsNullOrWhiteSpace(S.Weibo.AccessToken);
    public string LastError { get; private set; } = "";
    private string DemoBackupPath => Path.Combine(DataDir, "demo-backup.json");
    private void ClearError() => LastError = "";
    public void ClearLastError() => LastError = "";
    private string LiveToken => S.Weibo?.AccessToken ?? "";
    private string LiveUid => S.Weibo?.Uid ?? "";

    private void BackupDemoData()
    {
        try
        {
            if (Data?.Users == null || !Data.Users.ContainsKey("u_wenshao")) return;
            if (!File.Exists(DemoBackupPath))
                File.WriteAllText(DemoBackupPath, JsonSerializer.Serialize(Data, WriteOpts), new UTF8Encoding(false));
        }
        catch { }
    }

    private bool RestoreDemoData()
    {
        try
        {
            if (!File.Exists(DemoBackupPath)) return false;
            var d = JsonSerializer.Deserialize<DemoData>(File.ReadAllText(DemoBackupPath, Encoding.UTF8), ReadOpts);
            if (d?.Users == null || !d.Users.ContainsKey("u_wenshao")) return false;
            S.Data = d;
            return true;
        }
        catch { return false; }
    }

    public bool LoginWithAccessToken(string token)
    {
        ClearError();
        token = (token ?? "").Trim();
        if (token.Length == 0) { LastError = "请填写 Access Token"; return false; }
        try
        {
            BackupDemoData();
            string uid = WeiboApi.GetUid(token);
            var u = WeiboApi.ShowUser(token, uid);
            S.Weibo.AccessToken = token;
            S.Weibo.Uid = uid;
            S.Weibo.Name = u.Name;
            S.Weibo.Avatar = u.Avatar;
            S.Weibo.Enabled = true;
            S.Weibo.LastSyncError = "";
            S.LoggedIn = true;
            S.AutoLogin = true;
            S.CurrentUserId = "wb_" + uid;
            if (S.Slots == null || S.Slots.Count != 5) S.Slots = new List<string> { "", "", "", "", "" };
            S.Slots[S.SelectedSlot] = "wb_" + uid;
            RefreshLiveAll();
            Save();
            return true;
        }
        catch (Exception ex)
        {
            LastError = ex.Message;
            S.Weibo.LastSyncError = ex.Message;
            return false;
        }
    }

    public bool LoginWithCode(string appKey, string appSecret, string redirectUri, string codeOrUrl)
    {
        ClearError();
        try
        {
            var (token, _) = WeiboApi.ExchangeCode(appKey, appSecret, redirectUri, codeOrUrl);
            S.Weibo.AppKey = (appKey ?? "").Trim();
            if (!string.IsNullOrWhiteSpace(redirectUri)) S.Weibo.RedirectUri = redirectUri.Trim();
            bool ok = LoginWithAccessToken(token);
            if (!ok && LastError.Length > 0) S.Weibo.LastSyncError = LastError;
            return ok;
        }
        catch (Exception ex)
        {
            LastError = ex.Message;
            return false;
        }
    }

    public void LogoutLive()
    {
        ClearError();
        S.Weibo.Enabled = false;
        S.Weibo.AccessToken = "";
        S.Weibo.Uid = "";
        S.LoggedIn = false;
        if (RestoreDemoData())
        {
            S.CurrentUserId = "u_wenshao";
            S.SelectedSlot = 0;
            S.Slots = new List<string> { "u_wenshao", "", "", "", "" };
        }
        Save();
    }

    public void RefreshLiveAll()
    {
        if (!IsLive) return;
        ClearError();
        var users = new Dictionary<string, User>();
        var posts = new List<Post>();
        var postIds = new HashSet<string>();
        var errs = new List<string>();
        string token = LiveToken;
        string uid = LiveUid;

        void IngestUsers(IEnumerable<User> us, bool followed)
        {
            foreach (var u in us)
            {
                if (u == null || string.IsNullOrEmpty(u.Id)) continue;
                if (users.TryGetValue(u.Id, out var old))
                {
                    if (followed) old.Followed = true;
                    if (!string.IsNullOrEmpty(u.Avatar) && u.Avatar.StartsWith("http")) old.Avatar = u.Avatar;
                    continue;
                }
                u.Followed = followed;
                users[u.Id] = u;
            }
        }

        void IngestStatus(JsonElement st, bool followed, bool favorited = false)
        {
            var p = WeiboApi.ParsePost(st, out var us);
            if (p == null) return;
            IngestUsers(us, followed);
            if (!postIds.Add(p.Id)) return;
            p.Favorited = favorited;
            posts.Add(p);
        }

        // 1. 当前用户
        User me = null;
        try
        {
            string realUid = string.IsNullOrEmpty(uid) ? WeiboApi.GetUid(token) : uid;
            S.Weibo.Uid = realUid;
            uid = realUid;
            me = WeiboApi.ShowUser(token, uid);
            me.Followed = true;
            users[me.Id] = me;
        }
        catch (Exception ex)
        {
            errs.Add("账号资料：" + ex.Message);
            LastError = ex.Message;
        }

        // 2. 关注流（真实首页数据）
        try
        {
            var data = WeiboApi.Call(token, "statuses/home_timeline", "GET", new Dictionary<string, string> { ["count"] = "50" });
            if (data.TryGetProperty("statuses", out var arr) && arr.ValueKind == JsonValueKind.Array)
                foreach (var st in arr.EnumerateArray()) IngestStatus(st, true);
            else errs.Add("关注流：返回数据为空");
        }
        catch (Exception ex) { errs.Add("关注流：" + ex.Message); }

        // 3. 我的微博
        if (!string.IsNullOrEmpty(uid))
        {
            try
            {
                var data = WeiboApi.Call(token, "statuses/user_timeline", "GET", new Dictionary<string, string> { ["uid"] = uid, ["count"] = "30" });
                if (data.TryGetProperty("statuses", out var arr) && arr.ValueKind == JsonValueKind.Array)
                    foreach (var st in arr.EnumerateArray()) IngestStatus(st, true);
            }
            catch (Exception ex) { errs.Add("我的微博：" + ex.Message); }
        }

        // 4. 热门（公开微博）
        try
        {
            var data = WeiboApi.Call(token, "statuses/public_timeline", "GET", new Dictionary<string, string> { ["count"] = "20" });
            if (data.TryGetProperty("statuses", out var arr) && arr.ValueKind == JsonValueKind.Array)
                foreach (var st in arr.EnumerateArray()) IngestStatus(st, false);
        }
        catch (Exception ex) { errs.Add("热门：" + ex.Message); }

        // 5. 收藏
        try
        {
            var data = WeiboApi.Call(token, "favorites/favorites", "GET", new Dictionary<string, string> { ["count"] = "30" });
            if (data.TryGetProperty("favorites", out var arr) && arr.ValueKind == JsonValueKind.Array)
                foreach (var fav in arr.EnumerateArray())
                    if (fav.TryGetProperty("status", out var st) && st.ValueKind == JsonValueKind.Object) IngestStatus(st, false, favorited: true);
        }
        catch (Exception ex) { errs.Add("收藏：" + ex.Message); }

        // 6. 关注分组（friendships/groups + 分组时间线/成员）
        var groups = new List<FeedGroup>();
        try
        {
            var gdata = WeiboApi.Call(token, "friendships/groups", "GET");
            if (gdata.TryGetProperty("lists", out var gl) && gl.ValueKind == JsonValueKind.Array)
            {
                int n = 0;
                foreach (var g in gl.EnumerateArray())
                {
                    if (n++ >= 8) break;
                    string gid = WeiboApi.Str(g, "idstr"); if (gid.Length == 0) gid = WeiboApi.Str(g, "id");
                    string gname = WeiboApi.Str(g, "name");
                    if (gid.Length == 0 || gid == "0" || gname.Length == 0) continue;
                    var fg = new FeedGroup { Key = "g" + gid, Name = gname, Desc = "微博真实关注分组 · #" + gid };
                    var ids = new HashSet<string>();
                    try
                    {
                        var members = WeiboApi.Call(token, "friendships/groups/members", "GET", new Dictionary<string, string> { ["list_id"] = gid, ["count"] = "100" });
                        if (members.TryGetProperty("users", out var uarr) && uarr.ValueKind == JsonValueKind.Array)
                            foreach (var ue in uarr.EnumerateArray())
                            {
                                var gu = WeiboApi.ParseUser(ue); gu.Followed = true;
                                if (!users.ContainsKey(gu.Id)) users[gu.Id] = gu; else users[gu.Id].Followed = true;
                                ids.Add(gu.Id);
                            }
                    }
                    catch { /* 成员接口没权限时用分组时间线补 */ }
                    try
                    {
                        var tl = WeiboApi.Call(token, "friendships/groups/timeline", "GET", new Dictionary<string, string> { ["list_id"] = gid, ["count"] = "30" });
                        if (tl.TryGetProperty("statuses", out var sarr) && sarr.ValueKind == JsonValueKind.Array)
                            foreach (var st in sarr.EnumerateArray())
                            {
                                IngestStatus(st, true);
                                string aid = WeiboApi.Str(st.TryGetProperty("user", out var ue) ? ue : default, "idstr");
                                if (aid.Length == 0 && st.TryGetProperty("user", out var ue2)) aid = WeiboApi.Str(ue2, "id");
                                if (aid.Length > 0) ids.Add("wb_" + aid);
                            }
                    }
                    catch (Exception ex)
                    {
                        if (ids.Count == 0) fg.Desc = "分组接口无高级权限：" + ex.Message;
                    }
                    fg.UserIds = ids.ToList();
                    groups.Add(fg);
                }
            }
            if (groups.Count == 0) errs.Add("关注分组：接口没有返回分组");
        }
        catch (Exception ex) { errs.Add("关注分组：" + ex.Message); }

        // 7. @ 我的与评论我的 -> 通知
        var notices = new List<Notice>();
        try
        {
            var data = WeiboApi.Call(token, "comments/to_me", "GET", new Dictionary<string, string> { ["count"] = "20" });
            if (data.TryGetProperty("comments", out var arr) && arr.ValueKind == JsonValueKind.Array)
            {
                foreach (var c in arr.EnumerateArray())
                {
                    var cm = WeiboApi.ParseComment(c, out var cu);
                    if (string.IsNullOrEmpty(cm.Id)) continue;
                    string pid = "";
                    if (c.TryGetProperty("status", out var st) && st.ValueKind == JsonValueKind.Object)
                    {
                        pid = WeiboApi.Str(st, "idstr"); if (pid.Length == 0) pid = WeiboApi.Str(st, "id");
                    }
                    notices.Add(new Notice { Id = "n" + cm.Id, Type = "comment", UserId = cu.Id, PostId = pid, Text = cm.Text, CreatedAt = cm.CreatedAt, Read = false });
                }
            }
        }
        catch (Exception ex) { errs.Add("评论我的：" + ex.Message); }
        try
        {
            var data = WeiboApi.Call(token, "statuses/mentions", "GET", new Dictionary<string, string> { ["count"] = "20" });
            if (data.TryGetProperty("statuses", out var arr) && arr.ValueKind == JsonValueKind.Array)
            {
                foreach (var st in arr.EnumerateArray())
                {
                    var p = WeiboApi.ParsePost(st, out var us);
                    if (p == null) continue;
                    IngestUsers(us, false);
                    notices.Add(new Notice { Id = "n" + p.Id, Type = "at", UserId = p.AuthorId, PostId = p.Id, Text = p.Text.Length > 80 ? p.Text.Substring(0, 80) + "…" : p.Text, CreatedAt = p.CreatedAt, Read = false });
                }
            }
        }
        catch (Exception ex) { errs.Add("@我的：" + ex.Message); }

        // 8. 写入状态
        if (me != null)
        {
            S.CurrentUserId = me.Id;
            if (S.Slots != null && S.SelectedSlot >= 0 && S.SelectedSlot < S.Slots.Count) S.Slots[S.SelectedSlot] = me.Id;
        }
        if (groups.Count == 0)
        {
            var followed = users.Values.Where(u => u.Followed && u.Id != S.CurrentUserId).Select(u => u.Id).ToList();
            groups.Add(new FeedGroup { Key = "live_following", Name = "全部关注", Desc = "未取得分组列表，展示全部关注", UserIds = followed });
        }
        var mergedPosts = posts.GroupBy(p => p.Id).Select(g => g.First()).OrderByDescending(p => p.CreatedAt).ToList();
        var mergedUsers = users;
        if (me != null) mergedUsers[me.Id] = me;
        S.Data.Users = mergedUsers;
        S.Data.Posts = mergedPosts;
        S.Data.Comments = new Dictionary<string, List<Comment>>();
        S.Data.Groups = groups;
        S.Data.Notifications = notices.OrderByDescending(n => n.CreatedAt).ToList();
        if (S.Data.Trends == null) S.Data.Trends = new List<Trend>();
        S.Weibo.LastSyncAt = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        S.Weibo.LastSyncError = string.Join("；", errs);
        S.Weibo.LastSyncSummary = $"关注流/我的微博 {mergedPosts.Count} 条 · 分组 {groups.Count} 个 · 通知 {notices.Count} 条" +
            (errs.Count > 0 ? $" · {errs.Count} 项接口受限" : "");
        Save();
    }

    public void EnsureLiveComments(string postId)
    {
        if (!IsLive || string.IsNullOrEmpty(postId)) return;
        try
        {
            var data = WeiboApi.Call(LiveToken, "comments/show", "GET", new Dictionary<string, string> { ["id"] = postId, ["count"] = "50" });
            var list = new List<Comment>();
            if (data.TryGetProperty("comments", out var arr) && arr.ValueKind == JsonValueKind.Array)
            {
                foreach (var c in arr.EnumerateArray())
                {
                    var cm = WeiboApi.ParseComment(c, out var cu);
                    if (string.IsNullOrEmpty(cm.Id)) continue;
                    if (!Data.Users.ContainsKey(cu.Id)) Data.Users[cu.Id] = cu; else if (cu.Followed) Data.Users[cu.Id].Followed = true;
                    list.Add(cm);
                }
            }
            Data.Comments[postId] = list;
            var p = PostOf(postId);
            if (p != null)
            {
                int total = 0; if (data.TryGetProperty("total_number", out var tn)) int.TryParse(tn.ValueKind == JsonValueKind.Number ? tn.GetRawText() : tn.GetString(), out total);
                if (total > 0) p.CommentCount = total;
            }
        }
        catch (Exception ex)
        {
            LastError = ex.Message;
        }
    }

    public List<Post> SearchLivePosts(string query, int limit = 40)
    {
        ClearError();
        var result = new List<Post>();
        try
        {
            var data = WeiboApi.Call(LiveToken, "search/statuses", "GET", new Dictionary<string, string> { ["q"] = query ?? "", ["count"] = Math.Min(50, Math.Max(10, limit)).ToString() });
            if (data.TryGetProperty("statuses", out var arr) && arr.ValueKind == JsonValueKind.Array)
            {
                foreach (var st in arr.EnumerateArray())
                {
                    var p = WeiboApi.ParsePost(st, out var us);
                    if (p == null) continue;
                    foreach (var u in us) if (!Data.Users.ContainsKey(u.Id)) Data.Users[u.Id] = u;
                    if (!Data.Posts.Any(x => x.Id == p.Id)) Data.Posts.Add(p);
                    result.Add(p);
                    if (result.Count >= limit) break;
                }
            }
        }
        catch (Exception ex)
        {
            LastError = ex.Message;
        }
        return result;
    }

    public void LoadLiveUserTimeline(string rawUid)
    {
        if (!IsLive || string.IsNullOrWhiteSpace(rawUid)) return;
        try
        {
            var data = WeiboApi.Call(LiveToken, "statuses/user_timeline", "GET", new Dictionary<string, string> { ["uid"] = rawUid, ["count"] = "30" });
            if (data.TryGetProperty("statuses", out var arr) && arr.ValueKind == JsonValueKind.Array)
            {
                foreach (var st in arr.EnumerateArray())
                {
                    var p = WeiboApi.ParsePost(st, out var us);
                    if (p == null) continue;
                    foreach (var u in us) if (!Data.Users.ContainsKey(u.Id)) Data.Users[u.Id] = u;
                    if (!Data.Posts.Any(x => x.Id == p.Id)) Data.Posts.Add(p);
                }
                S.Data.Posts = Data.Posts.OrderByDescending(p => p.CreatedAt).ToList();
            }
        }
        catch (Exception ex) { LastError = ex.Message; }
    }

    // ---------------- 真实微博交互 ----------------

    public void LiveToggleLike(Post p)
    {
        ClearError();
        try
        {
            bool target = !p.Liked;
            WeiboApi.Call(LiveToken, target ? "attitudes/create" : "attitudes/destroy", "POST", new Dictionary<string, string> { ["id"] = p.Id });
            p.Liked = target;
            p.LikeCount = Math.Max(0, p.LikeCount + (target ? 1 : -1));
            Save();
        }
        catch (Exception ex) { LastError = ex.Message; }
    }

    public void LiveToggleFollow(User u)
    {
        ClearError();
        if (!IsLive || u == null) return;
        try
        {
            string raw = u.Id.StartsWith("wb_") ? u.Id.Substring(3) : u.Id;
            bool target = !u.Followed;
            WeiboApi.Call(LiveToken, target ? "friendships/create" : "friendships/destroy", "POST", new Dictionary<string, string> { ["uid"] = raw });
            u.Followed = target;
            if (target) u.Followers++; else u.Followers = Math.Max(0, u.Followers - 1);
            Save();
        }
        catch (Exception ex) { LastError = ex.Message; }
    }

    public void LiveToggleFavorite(Post p)
    {
        ClearError();
        try
        {
            bool target = !p.Favorited;
            WeiboApi.Call(LiveToken, target ? "favorites/create" : "favorites/destroy", "POST", new Dictionary<string, string> { ["id"] = p.Id });
            p.Favorited = target;
            Save();
        }
        catch (Exception ex) { LastError = ex.Message; }
    }

    public Post LivePublish(string text, List<string> images)
    {
        ClearError();
        try
        {
            JsonElement st;
            if (images != null && images.Count > 0)
                st = WeiboApi.UploadStatus(LiveToken, text, images[0]);
            else
                st = WeiboApi.Call(LiveToken, "statuses/update", "POST", new Dictionary<string, string> { ["status"] = text });
            var post = WeiboApi.ParsePost(st, out var us);
            if (post == null) throw new WeiboException("微博发布成功但没有解析到返回内容", 0);
            foreach (var u in us) if (!Data.Users.ContainsKey(u.Id)) Data.Users[u.Id] = u;
            post.AuthorId = S.CurrentUserId;
            post.Favorited = false;
            Data.Posts.Insert(0, post);
            if (Data.Users.TryGetValue(S.CurrentUserId, out var me)) me.Posts++;
            Save();
            return post;
        }
        catch (Exception ex)
        {
            LastError = ex.Message;
            return null;
        }
    }

    public Post LiveRepost(Post origin, string text)
    {
        ClearError();
        try
        {
            string rt = (text ?? "").Trim();
            if (rt.Length == 0) rt = "转发微博";
            var st = WeiboApi.Call(LiveToken, "statuses/repost", "POST", new Dictionary<string, string> { ["id"] = origin.Id, ["status"] = rt, ["is_comment"] = "0" });
            var p = WeiboApi.ParsePost(st, out var us);
            string newId = p?.Id ?? ("p" + DateTime.Now.Ticks);
            string ot = origin.Text ?? "";
            if (ot.Length > 140) ot = ot.Substring(0, 140) + "……";
            var created = new Post
            {
                Id = newId,
                AuthorId = S.CurrentUserId,
                CreatedAt = DateTime.Now,
                Source = "桌面微博 · C# 原生版（真实微博）",
                Text = rt,
                Repost = new RepostInfo
                {
                    Id = origin.Id, AuthorId = origin.AuthorId, Text = ot,
                    Images = origin.Images != null ? origin.Images.Take(1).ToList() : new List<string>(),
                    CreatedAt = origin.CreatedAt, RepostCount = origin.RepostCount, CommentCount = origin.CommentCount,
                },
            };
            origin.RepostCount++;
            Data.Posts.Insert(0, created);
            if (Data.Users.TryGetValue(S.CurrentUserId, out var me)) me.Posts++;
            Save();
            return created;
        }
        catch (Exception ex)
        {
            LastError = ex.Message;
            return null;
        }
    }

    public bool LiveDelete(Post p)
    {
        ClearError();
        try
        {
            WeiboApi.Call(LiveToken, "statuses/destroy", "POST", new Dictionary<string, string> { ["id"] = p.Id });
            Data.Posts.Remove(p);
            Data.Comments.Remove(p.Id);
            Data.Notifications.RemoveAll(n => n.PostId == p.Id);
            if (Data.Users.TryGetValue(S.CurrentUserId, out var me) && me.Posts > 0) me.Posts--;
            Save();
            return true;
        }
        catch (Exception ex)
        {
            LastError = ex.Message;
            return false;
        }
    }

    public Comment LiveAddComment(Post post, string postId, string text, string replyTo, string replyCid)
    {
        ClearError();
        try
        {
            JsonElement resp;
            if (!string.IsNullOrEmpty(replyCid))
                resp = WeiboApi.Call(LiveToken, "comments/reply", "POST", new Dictionary<string, string>
                {
                    ["cid"] = replyCid, ["id"] = postId, ["comment"] = text, ["without_mention"] = "0", ["comment_ori"] = "0",
                });
            else
                resp = WeiboApi.Call(LiveToken, "comments/create", "POST", new Dictionary<string, string> { ["id"] = postId, ["comment"] = text, ["comment_ori"] = "0" });
            var c = WeiboApi.ParseComment(resp, out var author);
            if (string.IsNullOrEmpty(c.Id)) c.Id = "c" + DateTime.Now.Ticks;
            c.AuthorId = S.CurrentUserId;
            if (!string.IsNullOrEmpty(replyTo) && string.IsNullOrEmpty(c.ReplyTo)) c.ReplyTo = replyTo;
            if (!string.IsNullOrEmpty(replyCid)) c.ReplyCid = replyCid;
            if (!Data.Users.ContainsKey(author.Id)) Data.Users[author.Id] = author;
            var list = CommentsOf(postId);
            list.Insert(0, c);
            if (post != null) post.CommentCount = Math.Max(post.CommentCount, 0) + 1;
            Save();
            return c;
        }
        catch (Exception ex)
        {
            LastError = ex.Message;
            return null;
        }
    }

    /// <summary>真实模式：拉取我最近微博下的评论，返回尚未被我回复过的评论。</summary>
    public List<(Post Post, Comment Comment)> FetchLiveAiPending()
    {
        ClearError();
        var pending = new List<(Post, Comment)>();
        if (!IsLive) return pending;
        string myUid = LiveUid;
        string meId = "wb_" + myUid;
        var replied = new HashSet<string>(S.Weibo.RepliedCids ?? new List<string>());
        try
        {
            var tl = WeiboApi.Call(LiveToken, "statuses/user_timeline", "GET", new Dictionary<string, string> { ["uid"] = myUid, ["count"] = "5" });
            if (!tl.TryGetProperty("statuses", out var arr) || arr.ValueKind != JsonValueKind.Array) return pending;
            foreach (var st in arr.EnumerateArray())
            {
                var post = WeiboApi.ParsePost(st, out var pus);
                if (post == null) continue;
                foreach (var u in pus) if (!Data.Users.ContainsKey(u.Id)) Data.Users[u.Id] = u;
                if (!Data.Posts.Any(x => x.Id == post.Id)) Data.Posts.Add(post);
                var mine = Data.Posts.First(x => x.Id == post.Id);
                try
                {
                    var cdata = WeiboApi.Call(LiveToken, "comments/show", "GET", new Dictionary<string, string> { ["id"] = post.Id, ["count"] = "50" });
                    if (!cdata.TryGetProperty("comments", out var carr) || carr.ValueKind != JsonValueKind.Array) continue;
                    var list = new List<Comment>();
                    foreach (var ce in carr.EnumerateArray())
                    {
                        var cm = WeiboApi.ParseComment(ce, out var cu);
                        if (string.IsNullOrEmpty(cm.Id)) continue;
                        if (!Data.Users.ContainsKey(cu.Id)) Data.Users[cu.Id] = cu;
                        list.Add(cm);
                    }
                    Data.Comments[post.Id] = list;
                    var myReplies = list.Where(c => c.AuthorId == meId).ToList();
                    foreach (var c in list)
                    {
                        if (c.AuthorId == meId || c.IsAi || c.RepliedByAi) continue;
                        if (replied.Contains(c.Id)) continue;
                        bool already = myReplies.Any(m => (!string.IsNullOrEmpty(m.ReplyCid) && m.ReplyCid == c.Id)
                            || (m.ReplyTo == UserOf(c.AuthorId).Name));
                        if (already) { replied.Add(c.Id); continue; }
                        pending.Add((mine, c));
                    }
                }
                catch (Exception ex) { LastError = ex.Message; }
            }
        }
        catch (Exception ex) { LastError = ex.Message; }
        return pending;
    }

    /// <summary>真实模式：通过 comments/reply 回复指定评论。</summary>
    public Comment SendLiveAiReply(Post post, Comment target, string text)
    {
        ClearError();
        try
        {
            var resp = WeiboApi.Call(LiveToken, "comments/reply", "POST", new Dictionary<string, string>
            {
                ["cid"] = target.Id, ["id"] = post.Id, ["comment"] = text, ["without_mention"] = "0", ["comment_ori"] = "0",
            });
            var c = WeiboApi.ParseComment(resp, out var author);
            if (string.IsNullOrEmpty(c.Id)) c.Id = "c" + DateTime.Now.Ticks;
            c.AuthorId = S.CurrentUserId;
            c.IsAi = true;
            c.ReplyTo = UserOf(target.AuthorId).Name;
            c.ReplyCid = target.Id;
            if (!Data.Users.ContainsKey(author.Id)) Data.Users[author.Id] = author;
            CommentsOf(post.Id).Insert(0, c);
            target.RepliedByAi = true;
            post.CommentCount = Math.Max(post.CommentCount + 1, CommentsOf(post.Id).Count);
            S.Weibo.RepliedCids ??= new List<string>();
            if (!S.Weibo.RepliedCids.Contains(target.Id)) S.Weibo.RepliedCids.Add(target.Id);
            if (S.Weibo.RepliedCids.Count > 500) S.Weibo.RepliedCids = S.Weibo.RepliedCids.Skip(S.Weibo.RepliedCids.Count - 500).ToList();
            Save();
            return c;
        }
        catch (Exception ex)
        {
            LastError = ex.Message;
            return null;
        }
    }

    public Comment LiveAiReply(Post post, Comment target, string text, bool auto)
        => SendLiveAiReply(post, target, text);
}