using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace DesktopWeibo;

public class AiResult
{
    public bool Ok { get; set; }
    public string Content { get; set; } = "";
    public string Error { get; set; } = "";
    public long Ms { get; set; }
}

/// <summary>OpenAI 兼容的 /chat/completions 客户端（OpenAI、DeepSeek、Moonshot、通义千问、硅基流动、Ollama 等均可用）。</summary>
public static class AiClient
{
    private static readonly HttpClient Http = new() { Timeout = TimeSpan.FromSeconds(60) };

    public static readonly (string Name, string BaseUrl, string Model)[] Presets =
    {
        ("DeepSeek", "https://api.deepseek.com/v1", "deepseek-chat"),
        ("OpenAI", "https://api.openai.com/v1", "gpt-4o-mini"),
        ("通义千问", "https://dashscope.aliyuncs.com/compatible-mode/v1", "qwen-plus"),
        ("Moonshot", "https://api.moonshot.cn/v1", "moonshot-v1-8k"),
        ("硅基流动", "https://api.siliconflow.cn/v1", "Qwen/Qwen2.5-7B-Instruct"),
        ("Ollama 本地", "http://127.0.0.1:11434/v1", "qwen2.5:7b"),
    };

    public static string Endpoint(string baseUrl)
    {
        string b = (baseUrl ?? "").Trim();
        if (b.Length == 0) return "";
        b = b.TrimEnd('/');
        if (b.EndsWith("/chat/completions", StringComparison.OrdinalIgnoreCase)) return b;
        if (System.Text.RegularExpressions.Regex.IsMatch(b, @"/v\d+$")) return b + "/chat/completions";
        return b + "/v1/chat/completions";
    }

    public static string HostOf(string baseUrl)
    {
        try { return new Uri(baseUrl).Host; } catch { return baseUrl ?? ""; }
    }

    public static async Task<AiResult> ChatAsync(AiConfig cfg, string system, string user, int maxTokens, CancellationToken ct = default)
    {
        var sw = System.Diagnostics.Stopwatch.StartNew();
        var res = new AiResult();
        if (cfg == null || string.IsNullOrWhiteSpace(cfg.BaseUrl) || string.IsNullOrWhiteSpace(cfg.Model))
        {
            res.Error = "请先填写 Base URL 和模型名称";
            return res;
        }
        string url = Endpoint(cfg.BaseUrl);
        if (!url.StartsWith("http://", StringComparison.OrdinalIgnoreCase) && !url.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
        {
            res.Error = "Base URL 需要以 http:// 或 https:// 开头";
            return res;
        }
        try
        {
            var payload = new Dictionary<string, object>
            {
                ["model"] = cfg.Model.Trim(),
                ["messages"] = new[]
                {
                    new Dictionary<string, string> { ["role"] = "system", ["content"] = system },
                    new Dictionary<string, string> { ["role"] = "user", ["content"] = user },
                },
                ["temperature"] = 0.8,
                ["max_tokens"] = Math.Max(32, maxTokens),
                ["stream"] = false,
            };
            using var req = new HttpRequestMessage(HttpMethod.Post, url);
            if (!string.IsNullOrWhiteSpace(cfg.ApiKey))
                req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", cfg.ApiKey.Trim());
            req.Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");
            using var resp = await Http.SendAsync(req, ct).ConfigureAwait(false);
            string body = await resp.Content.ReadAsStringAsync(ct).ConfigureAwait(false);
            string errMsg = ExtractError(body);
            if (!resp.IsSuccessStatusCode)
            {
                int code = (int)resp.StatusCode;
                res.Error = code switch
                {
                    401 => "API Key 无效或无权限（401）" + (errMsg.Length > 0 ? "：" + errMsg : ""),
                    403 => "权限不足或被拒绝（403）" + (errMsg.Length > 0 ? "：" + errMsg : ""),
                    404 => "Base URL 或模型不存在（404），请检查地址和模型名" + (errMsg.Length > 0 ? "：" + errMsg : ""),
                    429 => "请求过于频繁或额度不足（429）" + (errMsg.Length > 0 ? "：" + errMsg : ""),
                    _ => $"请求失败（HTTP {code}）" + (errMsg.Length > 0 ? "：" + errMsg : ""),
                };
                return res;
            }
            string content = ExtractContent(body);
            if (string.IsNullOrWhiteSpace(content))
            {
                res.Error = "模型返回了空内容：" + (errMsg.Length > 0 ? errMsg : body.Trim().Substring(0, Math.Min(120, body.Trim().Length)));
                return res;
            }
            res.Ok = true;
            res.Content = content.Trim();
            return res;
        }
        catch (TaskCanceledException)
        {
            res.Error = "请求超时（60 秒），请检查网络或 Base URL";
            return res;
        }
        catch (Exception ex)
        {
            res.Error = "网络请求失败：" + ex.Message;
            return res;
        }
        finally
        {
            sw.Stop();
            res.Ms = sw.ElapsedMilliseconds;
        }
    }

    private static string ExtractContent(string body)
    {
        try
        {
            using var doc = JsonDocument.Parse(body);
            var root = doc.RootElement;
            if (root.TryGetProperty("choices", out var choices) && choices.ValueKind == JsonValueKind.Array && choices.GetArrayLength() > 0)
            {
                var first = choices[0];
                if (first.TryGetProperty("message", out var msg) && msg.TryGetProperty("content", out var content))
                {
                    if (content.ValueKind == JsonValueKind.String) return content.GetString() ?? "";
                    if (content.ValueKind == JsonValueKind.Array)
                    {
                        var sb = new StringBuilder();
                        foreach (var part in content.EnumerateArray())
                            if (part.TryGetProperty("text", out var t)) sb.Append(t.GetString());
                        return sb.ToString();
                    }
                }
                if (first.TryGetProperty("text", out var text) && text.ValueKind == JsonValueKind.String) return text.GetString() ?? "";
            }
        }
        catch { }
        return "";
    }

    private static string ExtractError(string body)
    {
        try
        {
            using var doc = JsonDocument.Parse(body);
            var root = doc.RootElement;
            if (root.TryGetProperty("error", out var err))
            {
                if (err.ValueKind == JsonValueKind.String) return err.GetString() ?? "";
                if (err.TryGetProperty("message", out var m)) return m.GetString() ?? "";
            }
            if (root.TryGetProperty("message", out var msg) && msg.ValueKind == JsonValueKind.String) return msg.GetString() ?? "";
        }
        catch { }
        return "";
    }

    public static string BuildSystem(AiConfig cfg, User me)
    {
        string basePrompt = string.IsNullOrWhiteSpace(cfg.SystemPrompt) ? AiConfig.DefaultSystemPrompt : cfg.SystemPrompt.Trim();
        string role = me != null ? $"\n你的昵称是「{me.Name}」，你是这条微博的作者。" : "";
        return $"{basePrompt}{role}\n回复长度控制在 {Math.Max(10, cfg.MaxChars)} 个汉字以内，只输出回复正文。";
    }

    public static string BuildUser(Post post, Comment c, string commenterName)
    {
        string postText = (post?.Text ?? "").Replace("\r", " ").Replace("\n", " ").Trim();
        if (postText.Length > 260) postText = postText.Substring(0, 260) + "……";
        string replyTo = string.IsNullOrEmpty(c?.ReplyTo) ? "" : $"（回复 @{c.ReplyTo}）";
        return $"我的微博正文：{postText}\n\n网友「{commenterName}」的评论{replyTo}：{c?.Text ?? ""}\n\n请以我的口吻直接写一条回复给「{commenterName}」，不要带“回复 @xxx：”前缀。";
    }

    public static string CleanReply(string raw, int maxChars, string commenterName = null)
    {
        string s = (raw ?? "").Trim();
        s = Regex.Replace(s, @"```[a-zA-Z]*|```", "");
        s = Regex.Replace(s, @"^\s*回复\s*@[^：:\s]+\s*[：:]\s*", "");
        s = Regex.Replace(s, @"^\s*@[^\s：:]+[\s：:]+", "");
        s = s.Trim('"', '“', '”', '\'', '‘', '’', '「', '」', '《', '》', ' ');
        s = Regex.Replace(s, @"\s+", " ").Trim();
        int limit = Math.Max(10, maxChars);
        if (s.Length > limit) s = s.Substring(0, limit).TrimEnd('，', '。', '、', '；', '：', '…', ' ') + "…";
        return s;
    }

    public static async Task<AiResult> GenerateAsync(AiConfig cfg, User me, Post post, Comment c, string commenterName, CancellationToken ct = default)
    {
        string system = BuildSystem(cfg, me);
        string user = BuildUser(post, c, commenterName);
        int tokens = Math.Max(64, Math.Min(512, Math.Max(10, cfg.MaxChars) * 3));
        var r = await ChatAsync(cfg, system, user, tokens, ct).ConfigureAwait(false);
        if (r.Ok) r.Content = CleanReply(r.Content, cfg.MaxChars, commenterName);
        return r;
    }

    public static Task<AiResult> TestAsync(AiConfig cfg, CancellationToken ct = default)
        => ChatAsync(cfg, "你是一个连接测试助手。", "请只回复四个字：连接成功", 32, ct);
}