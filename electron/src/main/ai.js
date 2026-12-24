'use strict';

// OpenAI 兼容的大模型调用（用于 AI 自动回复真实评论）
// 只由主进程发起请求，避免渲染进程跨域；API Key 仅保存在本机 userData/data.json。

class AiError extends Error {
  constructor(message, status) { super(message); this.status = status || 0; }
}

function endpointOf(baseUrl) {
  let b = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!b) throw new AiError('请先在「设置 → AI 自动回复」里填写 Base URL');
  if (/\/chat\/completions$/i.test(b)) return b;
  if (!/^https?:\/\//i.test(b)) b = 'https://' + b;
  if (/\/v\d+$/i.test(b)) return b + '/chat/completions';
  return b + '/v1/chat/completions';
}

function cleanReply(text, maxChars) {
  let s = String(text || '').trim();
  s = s.replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim();
  s = s.replace(/^(回复|答复|Reply)\s*[:：]\s*/i, '').trim();
  const n = Math.max(10, Math.min(300, Number(maxChars) || 80));
  if (s.length > n) s = s.slice(0, n - 1) + '…';
  return s;
}

function friendlyError(status, data, raw) {
  if (status === 401 || status === 403) return 'API Key 无效或没有权限（HTTP ' + status + '）';
  if (status === 404) return 'Base URL 或模型名不对（HTTP 404），请检查地址是否以 /v1 结尾';
  if (status === 429) return '大模型接口限流或余额不足（HTTP 429）';
  const msg = data && (data.error?.message || data.message || data.error);
  if (msg) return String(msg).slice(0, 200);
  return '大模型接口返回 HTTP ' + status + (raw ? '：' + String(raw).slice(0, 120) : '');
}

async function chat({ baseUrl, apiKey, model, systemPrompt, prompt, maxChars, temperature }) {
  const url = endpointOf(baseUrl);
  const key = String(apiKey || '').trim();
  const mdl = String(model || '').trim();
  if (!mdl) throw new AiError('请填写模型名称（例如 deepseek-chat / gpt-4o-mini）');
  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])/i.test(url);
  if (!key && !isLocal) throw new AiError('请填写 API Key');
  const body = {
    model: mdl,
    messages: [
      { role: 'system', content: String(systemPrompt || '你是微博博主「文少」，用简短、真诚、有温度的中文回复网友评论。每次只回一句话，不超过 50 字；不要使用话题标签，不要编造事实。') },
      { role: 'user', content: String(prompt || '') },
    ],
    temperature: typeof temperature === 'number' ? temperature : 0.7,
    max_tokens: 200,
    stream: false,
  };
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: 'Bearer ' + key } : {}) },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });
  } catch (err) {
    throw new AiError('连接大模型失败：' + (err.name === 'TimeoutError' ? '请求超时' : err.message), 0);
  }
  const raw = await res.text();
  let data = null;
  try { data = JSON.parse(raw); } catch { /* ignore */ }
  if (!res.ok) throw new AiError(friendlyError(res.status, data, raw), res.status);
  const content = data?.choices?.[0]?.message?.content;
  if (!content || !String(content).trim()) throw new AiError('大模型返回了空内容');
  return { text: cleanReply(content, maxChars), model: data.model || mdl, usage: data.usage || null };
}

module.exports = { AiError, chat, endpointOf, cleanReply };