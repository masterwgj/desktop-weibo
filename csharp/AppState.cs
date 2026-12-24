using System.IO;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;

namespace DesktopWeibo;

public enum HomeFilter { Following, Recommend, Latest, Hot }

public class CliOptions
{
    public string DataDir;
    public string Theme;         // light / dark / classic
    public string Page;          // home / hot / messages / profile / favorites / later / drafts / search
    public string Search;
    public string Detail;        // postId
    public string Compose;       // "", "simple", "images", "schedule"
    public string Modal;         // settings / about / ai
    public string Group = "all";
    public string AiBase;
    public string AiKey;
    public string AiModel;
    public bool AiAuto;
    public bool AiOnce;
    public string DeletePostId;
    public bool AutoLogin;
    public bool ForceLogin;
    public string Shot;          // 应用内截图输出路径（不依赖桌面会话）
    public int ShotDelay = 1000;

    public static CliOptions Parse(string[] args)
    {
        var o = new CliOptions();
        for (int i = 0; i < args.Length; i++)
        {
            string a = args[i];
            string Next() => i + 1 < args.Length ? args[++i] : "";
            switch (a)
            {
                case "--data-dir": o.DataDir = Next(); break;
                case "--theme": o.Theme = Next(); break;
                case "--page": o.Page = Next(); break;
                case "--search": o.Search = Next(); break;
                case "--open-detail": o.Detail = Next(); break;
                case "--open-composer": o.Compose = Next(); break;
                case "--open-modal": o.Modal = Next(); break;
                case "--group": o.Group = Next(); break;
                case "--ai-base": o.AiBase = Next(); break;
                case "--ai-key": o.AiKey = Next(); break;
                case "--ai-model": o.AiModel = Next(); break;
                case "--ai-auto": o.AiAuto = true; break;
                case "--ai-once": o.AiOnce = true; break;
                case "--delete-post": o.DeletePostId = Next(); break;
                case "--shot": o.Shot = Next(); break;
                case "--shot-delay": int.TryParse(Next(), out var sd); o.ShotDelay = sd > 0 ? sd : 1000; break;
                case "--auto-login": o.AutoLogin = true; break;
                case "--login": o.ForceLogin = true; break;
            }
        }
        return o;
    }
}

public partial class AppState
{
    public const string AppName = "桌面微博 · C# 原生版";
    public const string Version = "3.2.0";
    public const string RepoUrl = "https://github.com/masterwgj/desktop-weibo";

    public PersistedState S { get; private set; }
    public DemoData Data => S.Data;
    public string DataDir { get; private set; }
    public string StatePath { get; private set; }
    public string RepoRoot { get; private set; }
    public bool FirstRun { get; private set; }
    public CliOptions Cli { get; private set; }

    private static readonly JsonSerializerOptions ReadOpts = new()
    {
        PropertyNameCaseInsensitive = true,
        ReadCommentHandling = JsonCommentHandling.Skip,
        AllowTrailingCommas = true,
    };

    private static readonly JsonSerializerOptions WriteOpts = new()
    {
        WriteIndented = true,
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };

    public static AppState Load(CliOptions cli)
    {
        var st = new AppState { Cli = cli };
        st.RepoRoot = FindRepoRoot() ?? ExtractEmbeddedBundle();
        // 注意：默认目录与 Electron 版（%APPDATA%\desktop-weibo）错开，避免两个版本互相覆盖 state.json
        st.DataDir = string.IsNullOrWhiteSpace(cli.DataDir)
            ? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "DesktopWeiboCSharp")
            : Path.GetFullPath(cli.DataDir);
        Directory.CreateDirectory(st.DataDir);
        st.StatePath = Path.Combine(st.DataDir, "state.json");

        PersistedState loaded = null;
        if (File.Exists(st.StatePath))
        {
            try
            {
                loaded = JsonSerializer.Deserialize<PersistedState>(File.ReadAllText(st.StatePath, Encoding.UTF8), ReadOpts);
                if (loaded?.Data == null || (loaded.Schema != 3 && loaded.Schema != 4)) loaded = null;
            }
            catch { loaded = null; }
        }

        if (loaded != null)
        {
            st.S = loaded;
            st.FirstRun = false;
        }
        else
        {
            st.S = st.SeedFromDemo();
            st.FirstRun = true;
        }

        // 兼容缺省字段
        if (st.S.Slots == null || st.S.Slots.Count != 5)
        {
            var slots = new List<string> { "u_wenshao", "", "", "", "" };
            if (st.S.Slots != null) for (int i = 0; i < Math.Min(5, st.S.Slots.Count); i++) slots[i] = st.S.Slots[i] ?? "";
            st.S.Slots = slots;
        }
        if (string.IsNullOrEmpty(st.S.CurrentUserId) || !st.Data.Users.ContainsKey(st.S.CurrentUserId))
            st.S.CurrentUserId = "u_wenshao";
        if (st.S.SelectedSlot < 0 || st.S.SelectedSlot > 4) st.S.SelectedSlot = 0;
        EnsureDefaults(st.S);

        // 命令行覆盖（仅内存态，不主动落盘）
        if (!string.IsNullOrEmpty(cli.Theme)) st.S.Theme = cli.Theme;
        if (cli.AutoLogin) { st.S.LoggedIn = true; st.S.AutoLogin = true; }
        if (cli.ForceLogin) st.S.LoggedIn = false;
        if (!string.IsNullOrEmpty(cli.AiBase)) st.S.Ai.BaseUrl = cli.AiBase;
        if (!string.IsNullOrEmpty(cli.AiKey)) st.S.Ai.ApiKey = cli.AiKey;
        if (!string.IsNullOrEmpty(cli.AiModel)) st.S.Ai.Model = cli.AiModel;
        if (cli.AiAuto) st.S.Ai.AutoReply = true;

        st.FlushDueScheduled(silent: true);
        // 真实微博模式：启动时用已保存的 access_token 拉取真实数据（失败时保留上次缓存并记录 LastSyncError）
        if (st.IsLive && !cli.ForceLogin) st.RefreshLiveAll();
        return st;
    }

    private static string FindRepoRoot()
    {
        string[] starts = { AppContext.BaseDirectory, Environment.CurrentDirectory };
        foreach (var s in starts)
        {
            var d = new DirectoryInfo(s);
            for (int i = 0; i < 8 && d != null; i++, d = d.Parent)
            {
                if (Directory.Exists(Path.Combine(d.FullName, "assets")) && File.Exists(Path.Combine(d.FullName, "data", "demo.json")))
                    return d.FullName;
            }
        }
        return null;
    }

    /// <summary>单文件分发：从内嵌的 bundle.zip 解包 assets 与 data/demo.json 到本机缓存目录。</summary>
    private static string ExtractEmbeddedBundle()
    {
        string baseDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "DesktopWeibo", "bundle-" + Version);
        if (Directory.Exists(Path.Combine(baseDir, "assets")) && File.Exists(Path.Combine(baseDir, "data", "demo.json")))
            return baseDir;
        try
        {
            var asm = System.Reflection.Assembly.GetExecutingAssembly();
            using var s = asm.GetManifestResourceStream("wb.bundle.zip");
            if (s != null)
            {
                Directory.CreateDirectory(baseDir);
                using var ms = new MemoryStream();
                s.CopyTo(ms);
                ms.Position = 0;
                System.IO.Compression.ZipFile.ExtractToDirectory(ms, baseDir, overwriteFiles: true);
                if (File.Exists(Path.Combine(baseDir, "data", "demo.json"))) return baseDir;
            }
        }
        catch { /* 解包失败时回退到 exe 同目录 */ }
        return AppContext.BaseDirectory;
    }

    private PersistedState SeedFromDemo()
    {
        string demoPath = null;
        string[] tries =
        {
            Path.Combine(AppContext.BaseDirectory, "data", "demo.json"),
            Path.Combine(RepoRoot, "data", "demo.json"),
            Path.Combine(RepoRoot, "shared", "demo.json"),
        };
        foreach (var t in tries) if (File.Exists(t)) { demoPath = t; break; }
        if (demoPath == null) throw new FileNotFoundException("找不到演示数据 data/demo.json");

        var data = JsonSerializer.Deserialize<DemoData>(File.ReadAllText(demoPath, Encoding.UTF8), ReadOpts) ?? new DemoData();
        RebaseDemoTimes(data);
        var st = new PersistedState
        {
            Schema = 4,
            Theme = "light",
            Status = "在线",
            AutoLogin = true,
            LoggedIn = false,
            CurrentUserId = string.IsNullOrEmpty(data.MeId) ? "u_wenshao" : data.MeId,
            SelectedSlot = 0,
            Slots = new List<string>
            {
                string.IsNullOrEmpty(data.MeId) ? "u_wenshao" : data.MeId, "", "", "", ""
            },
            ShowReposts = true,
            ShowReadCount = true,
            Data = data,
        };
        data.Groups = DefaultGroups();
        return st;
    }

    /// <summary>把演示数据的相对时间平移到“现在”，并补齐演示数据的评论数/默认字段。</summary>
    private static void RebaseDemoTimes(DemoData data)
    {
        DateTime now = DateTime.Now;
        DateTime seeded = data.Meta?.SeededAt ?? now;
        TimeSpan delta = now - seeded;
        if (delta < TimeSpan.FromMinutes(-1)) delta = TimeSpan.Zero;
        if (delta > TimeSpan.FromDays(14)) delta = TimeSpan.Zero;

        foreach (var p in data.Posts)
        {
            p.CreatedAt += delta;
            if (p.Repost != null) p.Repost.CreatedAt += delta;
            if (p.Images == null) p.Images = new();
            if (p.CommentCount <= 0 && data.Comments.TryGetValue(p.Id, out var cs) && cs.Count > 0)
                p.CommentCount = cs.Count;
        }
        foreach (var kv in data.Comments)
        {
            foreach (var c in kv.Value) c.CreatedAt += delta;
        }
        foreach (var n in data.Notifications) n.CreatedAt += delta;
        foreach (var d in data.Drafts) { d.CreatedAt += delta; d.UpdatedAt += delta; }
        foreach (var s in data.Scheduled)
        {
            s.CreatedAt += delta;
            if (s.ScheduledAt <= now) s.ScheduledAt = NextDayAt(8, 0);
        }
        data.TrendsUpdatedAt = now;
        if (data.Meta == null) data.Meta = new DemoMeta();
        data.Meta.SeededAt = now;
    }

    /// <summary>内置的“我的关注”分组（与演示账号对应）。</summary>
    public static List<FeedGroup> DefaultGroups() => new()
    {
        new FeedGroup { Key = "special", Name = "特别关注", Desc = "第一时间想看到的账号", UserIds = new() { "u_tech", "u_azhen", "u_cat" } },
        new FeedGroup { Key = "mutual", Name = "互相关注", Desc = "互相关注的朋友们", UserIds = new() { "u_tech", "u_azhen", "u_coffee", "u_chen" } },
        new FeedGroup { Key = "tech", Name = "科技数码", Desc = "科技、代码与独立开发", UserIds = new() { "u_tech", "u_chen", "u_coffee" } },
        new FeedGroup { Key = "city", Name = "广州生活", Desc = "同城、天气、夜跑与胶片", UserIds = new() { "u_azhen", "u_runner", "u_weather", "u_film" } },
        new FeedGroup { Key = "food", Name = "美食与猫", Desc = "早茶、咖啡和猫", UserIds = new() { "u_azhen", "u_cat", "u_coffee" } },
    };

    private static void EnsureDefaults(PersistedState s)
    {
        s.Schema = 4;
        s.Ai ??= new AiConfig();
        s.Weibo ??= new WeiboAuth();
        s.Data ??= new DemoData();
        s.Data.Users ??= new Dictionary<string, User>();
        s.Data.Posts ??= new List<Post>();
        s.Data.Comments ??= new Dictionary<string, List<Comment>>();
        s.Data.Notifications ??= new List<Notice>();
        s.Data.Trends ??= new List<Trend>();
        s.Data.Drafts ??= new List<Draft>();
        s.Data.Scheduled ??= new List<ScheduledItem>();
        s.Slots ??= new List<string> { "u_wenshao", "", "", "", "" };
        s.Weibo.RepliedCids ??= new List<string>();
        s.Weibo.RedirectUri ??= "https://api.weibo.com/oauth2/default.html";
        if (s.Weibo.Enabled && string.IsNullOrEmpty(s.Weibo.AccessToken)) s.Weibo.Enabled = false;
        if (string.IsNullOrWhiteSpace(s.Ai.SystemPrompt)) s.Ai.SystemPrompt = AiConfig.DefaultSystemPrompt;
        if (s.Ai.MaxChars <= 0) s.Ai.MaxChars = 80;
        if (s.Ai.MaxPerScan <= 0) s.Ai.MaxPerScan = 2;
        if (!s.Weibo.Enabled)
        {
            if (s.Data.Groups == null || s.Data.Groups.Count == 0) s.Data.Groups = DefaultGroups();
        }
        else s.Data.Groups ??= new List<FeedGroup>();
        foreach (var p in s.Data.Posts)
        {
            if (p.Images == null) p.Images = new();
        }
    }

    public static DateTime NextDayAt(int hour, int minute)
    {
        var d = DateTime.Now.Date.AddDays(1).AddHours(hour).AddMinutes(minute);
        return d;
    }

    public void Save()
    {
        try
        {
            string tmp = StatePath + ".tmp";
            File.WriteAllText(tmp, JsonSerializer.Serialize(S, WriteOpts), new UTF8Encoding(false));
            File.Move(tmp, StatePath, overwrite: true);
        }
        catch { /* 持久化失败不影响本次会话 */ }
    }

    // ---------------- 基础访问 ----------------

    public User Me => UserOf(S.CurrentUserId);

    public User UserOf(string id)
    {
        if (id != null && Data.Users.TryGetValue(id, out var u)) return u;
        return new User { Id = id ?? "?", Name = "未知用户", Handle = "unknown", Avatar = "assets/brand/bluebird.png", Bio = "" };
    }

    public Post PostOf(string id) => Data.Posts.FirstOrDefault(p => p.Id == id);

    public List<Comment> CommentsOf(string postId)
    {
        if (!Data.Comments.TryGetValue(postId, out var list))
        {
            list = new List<Comment>();
            Data.Comments[postId] = list;
        }
        return list;
    }

    public string AssetPath(string rel)
    {
        if (string.IsNullOrEmpty(rel)) return "";
        if (rel.StartsWith("http://", StringComparison.OrdinalIgnoreCase) || rel.StartsWith("https://", StringComparison.OrdinalIgnoreCase) || rel.StartsWith("data:image/", StringComparison.OrdinalIgnoreCase))
            return rel; // 真实微博的头像/配图是远程 URL（或 mock 的 data URI），由 Ui.LoadBitmap 下载/解码并缓存
        rel = rel.Replace('/', Path.DirectorySeparatorChar);
        if (Path.IsPathRooted(rel) && File.Exists(rel)) return rel;
        string name = rel.StartsWith("assets" + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)
            ? rel.Substring("assets".Length + 1) : rel;
        string[] roots = { RepoRoot, AppContext.BaseDirectory };
        foreach (var r in roots)
        {
            string p = Path.Combine(r, "assets", name);
            if (File.Exists(p)) return p;
        }
        return Path.Combine(RepoRoot, "assets", name);
    }

    public int UnreadCount => Data.Notifications.Count(n => !n.Read);
    public int DraftCount => Data.Drafts.Count;
    public int ScheduledCount => Data.Scheduled.Count;

    public static string RelTime(DateTime t)
    {
        var d = DateTime.Now - t;
        if (d.TotalSeconds < 60) return "刚刚";
        if (d.TotalMinutes < 60) return $"{(int)d.TotalMinutes}分钟前";
        if (d.TotalHours < 24) return $"{(int)d.TotalHours}小时前";
        if (d.TotalDays < 2) return $"昨天 {t:HH:mm}";
        if (t.Year == DateTime.Now.Year) return $"{t.Month}月{t.Day}日";
        return $"{t:yyyy-MM-dd}";
    }

    public static string FullTime(DateTime t) => t.ToString("yyyy-MM-dd HH:mm");

    public static string Num(long n)
    {
        if (n >= 100000000) return (n / 100000000.0).ToString("0.#") + "亿";
        if (n >= 10000) return (n / 10000.0).ToString("0.#") + "万";
        return n.ToString();
    }

    // ---------------- 信息流与搜索 ----------------

    public List<Post> GetFeed(HomeFilter filter)
    {
        IEnumerable<Post> q = Data.Posts;
        if (!S.ShowReposts) q = q.Where(p => p.Repost == null);
        List<Post> list;
        switch (filter)
        {
            case HomeFilter.Latest:
                list = q.OrderByDescending(p => p.CreatedAt).ToList();
                break;
            case HomeFilter.Hot:
                list = q.OrderByDescending(p => p.LikeCount + p.RepostCount * 3).ToList();
                break;
            case HomeFilter.Recommend:
                list = q.Where(p => p.Repost == null || p.AuthorId == S.CurrentUserId)
                        .OrderByDescending(p => p.Pinned).ThenByDescending(p => p.LikeCount).ToList();
                break;
            default: // Following：只看我关注的人（含自己），不再把未关注账号混进来
                var followedIds = Data.Users.Values
                    .Where(u => u.Id == S.CurrentUserId || u.Followed)
                    .Select(u => u.Id).ToHashSet();
                list = q.Where(p => followedIds.Contains(p.AuthorId))
                        .OrderByDescending(p => p.Pinned).ThenByDescending(p => p.CreatedAt).ToList();
                break;
        }
        return list;
    }

    // ---------------- 我的关注 · 分组 ----------------

    public List<User> FollowedUsers => Data.Users.Values
        .Where(u => u.Id != S.CurrentUserId && u.Followed)
        .OrderByDescending(u => u.Followers).ToList();

    public List<FeedGroup> Groups => Data.Groups ??= DefaultGroups();

    public FeedGroup GroupOf(string key) => Groups.FirstOrDefault(g => g.Key == key);

    public List<User> GroupMembers(FeedGroup g)
    {
        if (g == null || g.UserIds == null) return new List<User>();
        return g.UserIds.Where(id => Data.Users.ContainsKey(id)).Select(id => Data.Users[id]).ToList();
    }

    public List<Post> GroupPosts(FeedGroup g)
    {
        if (g == null) return GetFeed(HomeFilter.Following);
        var ids = g.UserIds.ToHashSet();
        return Data.Posts.Where(p => ids.Contains(p.AuthorId) && (IsLive || UserOf(p.AuthorId).Followed))
            .OrderByDescending(p => p.CreatedAt).ToList();
    }

    public List<Post> GetGroupFeed(string key)
    {
        if (key == "all" || string.IsNullOrEmpty(key)) return GetFeed(HomeFilter.Following);
        return GroupPosts(GroupOf(key));
    }

    public string GroupLabel(string key)
    {
        if (key == "all" || string.IsNullOrEmpty(key)) return "全部关注";
        return GroupOf(key)?.Name ?? "全部关注";
    }

    public List<Post> SearchPosts(string query, int limit = 40)
    {
        string q = (query ?? "").Trim().ToLowerInvariant();
        if (q.Length == 0) return new List<Post>();
        if (IsLive)
        {
            var live = SearchLivePosts(query, limit);
            if (LastError.Length == 0) return live;
        }
        return Data.Posts.Where(p =>
        {
            var u = UserOf(p.AuthorId);
            return (p.Text ?? "").ToLowerInvariant().Contains(q)
                || u.Name.ToLowerInvariant().Contains(q)
                || u.Role.ToLowerInvariant().Contains(q)
                || (p.Repost != null && (p.Repost.Text ?? "").ToLowerInvariant().Contains(q));
        }).OrderByDescending(p => p.LikeCount).Take(limit).ToList();
    }

    public List<User> SearchUsers(string query)
    {
        string q = (query ?? "").Trim().ToLowerInvariant();
        if (q.Length == 0) return new List<User>();
        return Data.Users.Values.Where(u =>
            u.Name.ToLowerInvariant().Contains(q) || u.Handle.ToLowerInvariant().Contains(q)
            || (u.Role ?? "").ToLowerInvariant().Contains(q) || (u.Bio ?? "").ToLowerInvariant().Contains(q)).ToList();
    }

    public List<Trend> SearchTrends(string query)
    {
        string q = (query ?? "").Trim().ToLowerInvariant();
        if (q.Length == 0) return new List<Trend>();
        return Data.Trends.Where(t => t.Tag.ToLowerInvariant().Contains(q) || (t.Desc ?? "").ToLowerInvariant().Contains(q)).ToList();
    }

    // ---------------- 交互操作 ----------------

    public void ToggleLike(Post p)
    {
        if (IsLive) { LiveToggleLike(p); return; }
        p.Liked = !p.Liked;
        p.LikeCount = Math.Max(0, p.LikeCount + (p.Liked ? 1 : -1));
        Save();
    }

    public void ToggleFavorite(Post p)
    {
        if (IsLive) { LiveToggleFavorite(p); return; }
        p.Favorited = !p.Favorited;
        Save();
    }

    public void ToggleLater(Post p)
    {
        p.Later = !p.Later;
        Save();
    }

    public Comment AddComment(string postId, string text, string replyTo = null, string replyCid = null)
    {
        var post = PostOf(postId);
        if (IsLive) return LiveAddComment(post, postId, text, replyTo, replyCid);
        var list = CommentsOf(postId);
        var c = new Comment
        {
            Id = "c" + DateTime.Now.Ticks.ToString(),
            AuthorId = S.CurrentUserId,
            Text = text.Trim(),
            CreatedAt = DateTime.Now,
            ReplyTo = replyTo,
        };
        list.Insert(0, c);
        if (!string.IsNullOrEmpty(replyTo)) MarkRepliedManually(postId, replyTo);
        if (post != null) post.CommentCount = Math.Max(post.CommentCount, 0) + 1;
        Save();
        return c;
    }

    public void ToggleCommentLike(Comment c)
    {
        c.LikedByMe = !c.LikedByMe;
        c.Likes = Math.Max(0, c.Likes + (c.LikedByMe ? 1 : -1));
        Save();
    }

    public void Vote(Post p, int idx)
    {
        if (p?.Poll == null || p.Poll.Voted != null) return;
        if (idx < 0 || idx >= p.Poll.Options.Count) return;
        p.Poll.Options[idx].Votes++;
        p.Poll.Total++;
        p.Poll.Voted = idx;
        Save();
    }

    public Post PublishNow(string text, List<string> images)
    {
        if (IsLive) return LivePublish(text, images);
        var p = new Post
        {
            Id = "p" + DateTime.Now.Ticks.ToString(),
            AuthorId = S.CurrentUserId,
            CreatedAt = DateTime.Now,
            Source = "桌面微博 · C# 原生版",
            Text = (text ?? "").Trim(),
            Images = images != null ? new List<string>(images) : new List<string>(),
        };
        Data.Posts.Insert(0, p);
        Me.Posts++;
        Save();
        return p;
    }

    public Post Repost(Post origin, string text)
    {
        if (IsLive) return LiveRepost(origin, text);
        string rt = (text ?? "").Trim();
        if (rt.Length == 0) rt = "转发微博";
        string ot = origin.Text ?? "";
        if (ot.Length > 140) ot = ot.Substring(0, 140) + "……";
        var p = new Post
        {
            Id = "p" + DateTime.Now.Ticks.ToString(),
            AuthorId = S.CurrentUserId,
            CreatedAt = DateTime.Now,
            Source = "桌面微博 · C# 原生版",
            Text = rt,
            Repost = new RepostInfo
            {
                Id = origin.Id,
                AuthorId = origin.AuthorId,
                Text = ot,
                Images = origin.Images != null ? new List<string>(origin.Images.Take(1)) : new List<string>(),
                CreatedAt = origin.CreatedAt,
                RepostCount = origin.RepostCount,
                CommentCount = origin.CommentCount,
            },
        };
        origin.RepostCount++;
        Data.Posts.Insert(0, p);
        Me.Posts++;
        Save();
        return p;
    }

    /// <summary>删除自己发的微博（连同评论、相关通知一起清理）。</summary>
    public bool DeletePost(Post p)
    {
        if (p == null || p.AuthorId != S.CurrentUserId) return false;
        if (IsLive) return LiveDelete(p);
        Data.Posts.Remove(p);
        Data.Comments.Remove(p.Id);
        Data.Notifications.RemoveAll(n => n.PostId == p.Id);
        if (p.Repost != null)
        {
            var origin = PostOf(p.Repost.Id);
            if (origin != null && origin.RepostCount > 0) origin.RepostCount--;
        }
        if (Data.Users.TryGetValue(S.CurrentUserId, out var me) && me.Posts > 0) me.Posts--;
        Save();
        return true;
    }

    // ---------------- AI 自动回复 ----------------

    public bool AiConfigured =>
        !string.IsNullOrWhiteSpace(S.Ai?.BaseUrl) && !string.IsNullOrWhiteSpace(S.Ai?.Model)
        && (!string.IsNullOrWhiteSpace(S.Ai?.ApiKey) || (S.Ai.BaseUrl != null && (S.Ai.BaseUrl.Contains("127.0.0.1") || S.Ai.BaseUrl.Contains("localhost"))));

    public static bool IsAiComment(Comment c) => c != null && c.IsAi;

    /// <summary>别人在我发的微博下、还没有被我（手动或 AI）回复过的评论。</summary>
    public List<(Post Post, Comment Comment)> AiPendingComments()
    {
        var result = new List<(Post, Comment)>();
        foreach (var post in Data.Posts.Where(p => p.AuthorId == S.CurrentUserId).OrderByDescending(p => p.CreatedAt))
        {
            if (!Data.Comments.TryGetValue(post.Id, out var list) || list.Count == 0) continue;
            var h = list.Where(c => c.AuthorId == S.CurrentUserId).ToList();
            foreach (var c in list)
            {
                if (c.AuthorId == S.CurrentUserId || c.IsAi || c.RepliedByAi) continue;
                string name = UserOf(c.AuthorId).Name;
                bool replied = h.Any(m => m.ReplyTo == name || m.ReplyTo == "@" + name);
                if (!replied) result.Add((post, c));
            }
        }
        return result;
    }

    public Comment AddAiReply(string postId, Comment target, string text, bool auto)
    {
        var post = PostOf(postId);
        var list = CommentsOf(postId);
        var c = new Comment
        {
            Id = "c" + DateTime.Now.Ticks.ToString(),
            AuthorId = S.CurrentUserId,
            Text = (text ?? "").Trim(),
            CreatedAt = DateTime.Now,
            ReplyTo = UserOf(target.AuthorId).Name,
            IsAi = true,
        };
        list.Insert(0, c);
        if (target != null) target.RepliedByAi = true;
        if (post != null) post.CommentCount = Math.Max(post.CommentCount + 1, list.Count);
        Save();
        return c;
    }

    public void MarkRepliedManually(string postId, string replyToName)
    {
        if (!Data.Comments.TryGetValue(postId, out var list) || string.IsNullOrEmpty(replyToName)) return;
        foreach (var c in list.Where(c => c.AuthorId != S.CurrentUserId && UserOf(c.AuthorId).Name == replyToName))
            c.RepliedByAi = true;
    }

    public void SaveDraft(string text, List<string> images, string editingId = null)
    {
        string t = (text ?? "").Trim();
        if (t.Length == 0 && (images == null || images.Count == 0)) return;
        Draft existing = editingId != null ? Data.Drafts.FirstOrDefault(d => d.Id == editingId) : null;
        if (existing != null)
        {
            existing.Text = t;
            existing.Images = new List<string>(images ?? new());
            existing.UpdatedAt = DateTime.Now;
        }
        else
        {
            Data.Drafts.Insert(0, new Draft
            {
                Id = "d" + DateTime.Now.Ticks.ToString(),
                Text = t,
                Images = new List<string>(images ?? new()),
                CreatedAt = DateTime.Now,
                UpdatedAt = DateTime.Now,
            });
        }
        Save();
    }

    public void DeleteDraft(string id)
    {
        Data.Drafts.RemoveAll(d => d.Id == id);
        Save();
    }

    public ScheduledItem Schedule(string text, List<string> images, DateTime at)
    {
        var s = new ScheduledItem
        {
            Id = "s" + DateTime.Now.Ticks.ToString(),
            Text = (text ?? "").Trim(),
            Images = new List<string>(images ?? new()),
            ScheduledAt = at,
            CreatedAt = DateTime.Now,
        };
        Data.Scheduled.Insert(0, s);
        Save();
        return s;
    }

    public void DeleteScheduled(string id)
    {
        Data.Scheduled.RemoveAll(s => s.Id == id);
        Save();
    }

    public Post PublishScheduledNow(string id)
    {
        var s = Data.Scheduled.FirstOrDefault(x => x.Id == id);
        if (s == null) return null;
        Data.Scheduled.Remove(s);
        return PublishNow(s.Text, s.Images);
    }

    /// <summary>到点的定时微博自动发出；返回自动发出的条数。</summary>
    public int FlushDueScheduled(bool silent = false)
    {
        var due = Data.Scheduled.Where(s => s.ScheduledAt <= DateTime.Now).OrderBy(s => s.ScheduledAt).ToList();
        if (due.Count == 0) return 0;
        foreach (var s in due)
        {
            Data.Scheduled.Remove(s);
            var p = new Post
            {
                Id = "p" + DateTime.Now.Ticks.ToString(),
                AuthorId = S.CurrentUserId,
                CreatedAt = s.ScheduledAt,
                Source = "桌面微博 · C# 原生版 · 定时发布",
                Text = s.Text,
                Images = new List<string>(s.Images ?? new()),
            };
            Data.Posts.Insert(0, p);
            Me.Posts++;
        }
        if (!silent) Save();
        return due.Count;
    }

    public void MarkAllRead()
    {
        foreach (var n in Data.Notifications) n.Read = true;
        Save();
    }

    public void SavePrefs() => Save();
}