using System.Text.Json.Serialization;

namespace DesktopWeibo;

public class User
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string Handle { get; set; } = "";
    public string Role { get; set; } = "";
    public string Verified { get; set; }          // null / "yellow" / "blue"
    public string Avatar { get; set; } = "";
    public string Bio { get; set; } = "";
    public long Followers { get; set; }
    public long Friends { get; set; }
    public long Posts { get; set; }
    public long Mutual { get; set; }
    public bool Followed { get; set; }
}

public class RepostInfo
{
    public string Id { get; set; } = "";
    public string AuthorId { get; set; } = "";
    public string Text { get; set; } = "";
    public List<string> Images { get; set; } = new();
    public DateTime CreatedAt { get; set; }
    public int RepostCount { get; set; }
    public int CommentCount { get; set; }
}

public class VideoInfo
{
    public string Poster { get; set; } = "";
    public string Duration { get; set; } = "";
    public string Title { get; set; } = "";
}

public class LinkInfo
{
    public string Title { get; set; } = "";
    public string Desc { get; set; } = "";
    public string Url { get; set; } = "";
    public string Site { get; set; } = "";
    public string Thumb { get; set; } = "";
}

public class PollOption
{
    public string Label { get; set; } = "";
    public int Votes { get; set; }
}

public class PollInfo
{
    public string Question { get; set; } = "";
    public List<PollOption> Options { get; set; } = new();
    public int? Voted { get; set; }
    public int Total { get; set; }
}

public class Post
{
    public string Id { get; set; } = "";
    public string AuthorId { get; set; } = "";
    public DateTime CreatedAt { get; set; }
    public string Source { get; set; } = "";
    public bool Pinned { get; set; }
    public string Text { get; set; } = "";
    public List<string> Images { get; set; } = new();
    public RepostInfo Repost { get; set; }
    public VideoInfo Video { get; set; }
    public LinkInfo Link { get; set; }
    public PollInfo Poll { get; set; }
    public int RepostCount { get; set; }
    public int CommentCount { get; set; }
    public int LikeCount { get; set; }
    public int ReadCount { get; set; }
    public bool Liked { get; set; }
    public bool Favorited { get; set; }
    public bool Later { get; set; }
}

public class Comment
{
    public string Id { get; set; } = "";
    public string AuthorId { get; set; } = "";
    public string Text { get; set; } = "";
    public DateTime CreatedAt { get; set; }
    public int Likes { get; set; }
    public bool LikedByMe { get; set; }
    public string ReplyTo { get; set; }
    public string ReplyCid { get; set; }      // 回复目标评论的真实微博 cid（真实模式用 comments/reply）
    public bool IsAi { get; set; }            // 由 AI 自动/辅助生成的回复
    public bool RepliedByAi { get; set; }     // 这条评论已经被 AI 自动回复过
}

/// <summary>真实微博开放平台会话（OAuth 2.0）与 AI 自动回复真实评论的状态。</summary>
public class WeiboAuth
{
    public bool Enabled { get; set; } = false;
    public string AccessToken { get; set; } = "";
    public string Uid { get; set; } = "";
    public string AppKey { get; set; } = "";
    public string RedirectUri { get; set; } = "https://api.weibo.com/oauth2/default.html";
    public string Name { get; set; } = "";
    public string Avatar { get; set; } = "";
    public string LastSyncError { get; set; } = "";
    public string LastSyncSummary { get; set; } = "";
    public string LastSyncAt { get; set; } = "";
    public List<string> RepliedCids { get; set; } = new();
}

/// <summary>“我的关注”分组，例如特别关注、互相关注、科技数码……</summary>
public class FeedGroup
{
    public string Key { get; set; } = "";
    public string Name { get; set; } = "";
    public string Desc { get; set; } = "";
    public List<string> UserIds { get; set; } = new();
}

/// <summary>大模型（OpenAI 兼容 /chat/completions）配置，随 state.json 保存在本机。</summary>
public class AiConfig
{
    public const string DefaultSystemPrompt =
        "你是我的微博 AI 回复助手。请用自然、简短、友善的中文回复网友的评论，控制在 60 字以内；不要使用 Markdown，不要加引号，不要自称 AI，不要编造事实。";

    public bool AutoReply { get; set; } = false;
    public string BaseUrl { get; set; } = "";
    public string ApiKey { get; set; } = "";
    public string Model { get; set; } = "gpt-4o-mini";
    public string SystemPrompt { get; set; } = DefaultSystemPrompt;
    public int MaxChars { get; set; } = 80;
    public int MaxPerScan { get; set; } = 2;
}

public class Notice
{
    public string Id { get; set; } = "";
    public string Type { get; set; } = "";
    public string UserId { get; set; } = "";
    public string Text { get; set; } = "";
    public string PostId { get; set; }
    public DateTime CreatedAt { get; set; }
    public bool Read { get; set; }
}

public class Trend
{
    public int Rank { get; set; }
    public string Tag { get; set; } = "";
    public string Kind { get; set; } = "";
    public string Reads { get; set; } = "";
    public string Desc { get; set; } = "";
}

public class Draft
{
    public string Id { get; set; } = "";
    public string Text { get; set; } = "";
    public List<string> Images { get; set; } = new();
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
}

public class ScheduledItem
{
    public string Id { get; set; } = "";
    public string Text { get; set; } = "";
    public List<string> Images { get; set; } = new();
    public DateTime ScheduledAt { get; set; }
    public DateTime CreatedAt { get; set; }
}

public class DemoMeta
{
    public DateTime SeededAt { get; set; }
    public int Version { get; set; }
    public bool IsDemo { get; set; }
}

public class DemoData
{
    public Dictionary<string, User> Users { get; set; } = new();
    public string MeId { get; set; } = "u_wenshao";
    public List<Post> Posts { get; set; } = new();
    public Dictionary<string, List<Comment>> Comments { get; set; } = new();
    public List<Notice> Notifications { get; set; } = new();
    public List<Trend> Trends { get; set; } = new();
    public DateTime TrendsUpdatedAt { get; set; }
    public List<Draft> Drafts { get; set; } = new();
    public List<ScheduledItem> Scheduled { get; set; } = new();
    public List<FeedGroup> Groups { get; set; } = new();
    public DemoMeta Meta { get; set; } = new();
}

/// <summary>本地持久化外壳：界面偏好 + 当前登录态 + 可变业务数据。</summary>
public class PersistedState
{
    public int Schema { get; set; } = 4;
    public string Theme { get; set; } = "light";            // light / dark / classic
    public string Status { get; set; } = "在线";             // 在线 / 隐身 / 忙碌 / 离开
    public bool AutoLogin { get; set; } = true;
    public bool LoggedIn { get; set; } = false;
    public string CurrentUserId { get; set; } = "u_wenshao";
    public int SelectedSlot { get; set; } = 0;
    public List<string> Slots { get; set; } = new() { "u_wenshao", "", "", "", "" };
    public bool ShowReposts { get; set; } = true;
    public bool ShowReadCount { get; set; } = true;
    public AiConfig Ai { get; set; } = new();
    public WeiboAuth Weibo { get; set; } = new();
    public DemoData Data { get; set; } = new();
}