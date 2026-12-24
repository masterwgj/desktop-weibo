/* 桌面微博 · C++ 原生版前端（运行在 WebView2 中，所有网络请求经 C++ 宿主 WinHTTP 直连微博/大模型） */
(function () {
  'use strict';

  const $ = (sel) => document.querySelector(sel);
  const bridge = window.chrome && window.chrome.webview;
  let reqSeq = 0;
  const pending = new Map();

  if (bridge) {
    bridge.addEventListener('message', (ev) => {
      const m = ev.data;
      if (!m || typeof m !== 'object' || !m.id || !pending.has(m.id)) return;
      const p = pending.get(m.id);
      pending.delete(m.id);
      p.resolve(m);
    });
  }
  function call(method, params = {}) {
    return new Promise((resolve, reject) => {
      if (!bridge) { reject(new Error('此页面需要在 DesktopWeiboCPP.exe（WebView2 宿主）中运行')); return; }
      const id = 'r' + (++reqSeq);
      pending.set(id, { resolve, reject });
      bridge.postMessage(JSON.stringify({ id, method, params }));
    });
  }

  // ==================== 常量 & 状态 ====================
  const LS_AUTH = 'wb_cpp_auth_v32';
  const LS_AI = 'wb_cpp_ai_v32';
  const LS_THEME = 'wb_cpp_theme';
  const LS_LATER = 'wb_cpp_later_v32';
  const LS_SCHED = 'wb_cpp_scheduled_v32';
  const DEFAULT_AI = {
    baseUrl: '', apiKey: '', model: 'deepseek-chat',
    systemPrompt: '你是微博博主，用简短、真诚、有温度的中文回复网友评论。每次只回一句话，不超过 50 字；不要使用话题标签，不要编造事实。',
    autoReply: false, maxChars: 80, maxPerScan: 2, intervalSec: 20, repliedCids: [], lastScanAt: 0, lastResult: '',
  };
  const AI_PRESETS = [
    ['DeepSeek', 'https://api.deepseek.com', 'deepseek-chat'],
    ['OpenAI', 'https://api.openai.com/v1', 'gpt-4o-mini'],
    ['通义千问', 'https://dashscope.aliyuncs.com/compatible-mode/v1', 'qwen-plus'],
    ['Moonshot', 'https://api.moonshot.cn/v1', 'moonshot-v1-8k'],
    ['硅基流动', 'https://api.siliconflow.cn/v1', 'Qwen/Qwen2.5-7B-Instruct'],
    ['Ollama 本地', 'http://127.0.0.1:11434/v1', 'qwen2.5:7b'],
  ];
  const TOPICS = ['广州早茶', '独立开发', '九张图', '珠江夜跑', '咖啡'];
  const NAV = [
    { label: '浏览', items: [
      { route: 'home', ic: '🏠', text: '首页 · 关注流' },
      { route: 'following', ic: '👥', text: '我的关注' },
      { route: 'hot', ic: '🔥', text: '发现 · 热门' },
      { route: 'messages', ic: '🔔', text: '消息' },
    ] },
    { label: '我的', items: [
      { route: 'profile', ic: '👤', text: '我的微博' },
      { route: 'favorites', ic: '⭐', text: '收藏 · 稍后再看' },
      { route: 'ai', ic: '✨', text: 'AI 自动回复' },
      { route: 'settings', ic: '⚙️', text: '设置' },
    ] },
  ];

  const S = {
    env: {}, endpoint: 'https://api.weibo.com/2/', authorizeUrl: 'https://api.weibo.com/oauth2/authorize', tokenUrl: 'https://api.weibo.com/oauth2/access_token',
    auth: null, me: null, users: {}, home: [], my: [], hot: [], favs: [], groups: [], groupPosts: [], activeGroupId: null, activeGroupName: '',
    comments: {}, notifications: [], messagesTab: 'all', detailPostId: null, detailDraft: '', detailReplyTo: null, detailReplyCid: null,
    detailLoading: false, detailError: '', modal: null, composer: { text: '', images: [], schedule: '', mode: null },
    route: 'home', loading: false, syncErrors: [], syncSummary: '', syncAt: '', lastError: '',
    searchQuery: '', searchResults: [], searchError: '', favTab: 'fav',
    aiCfg: loadJson(LS_AI, null) || clone(DEFAULT_AI), aiRunning: false, aiLog: [],
    later: loadJson(LS_LATER, []), scheduled: loadJson(LS_SCHED, []),
    theme: localStorage.getItem(LS_THEME) || 'light', booted: false,
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function loadJson(k, def) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch { return def; } }
  function saveJson(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } }
  function saveAi() { saveJson(LS_AI, S.aiCfg); }
  function saveAuth() { if (S.auth) saveJson(LS_AUTH, S.auth); else localStorage.removeItem(LS_AUTH); }
  function esc(s) { return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function qs(obj) { return Object.entries(obj || {}).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(String(v))).join('&'); }
  function safeImg(u) { u = String(u || ''); return /^(https?:\/\/|data:image\/)/i.test(u) ? u : ''; }
  function fmtText(text) {
    let s = esc(text || '');
    s = s.replace(/#([^#\n]{1,40})#/g, '<span class="topic">#$1#</span>');
    s = s.replace(/@([A-Za-z0-9_\-\u4e00-\u9fa5]{2,20})/g, '<span class="at">@$1</span>');
    return s;
  }
  function relTime(iso) {
    const t = new Date(iso || Date.now()).getTime();
    const d = Date.now() - t;
    if (!isFinite(t)) return '';
    if (d < 60000) return '刚刚';
    if (d < 3600000) return Math.floor(d / 60000) + '分钟前';
    if (d < 86400000) return Math.floor(d / 3600000) + '小时前';
    if (d < 172800000) return '昨天 ' + new Date(t).toTimeString().slice(0, 5);
    const dt = new Date(t);
    return (dt.getFullYear() === new Date().getFullYear()) ? (dt.getMonth() + 1) + '月' + dt.getDate() + '日' : dt.toISOString().slice(0, 10);
  }
  function num(n) { n = Number(n) || 0; return n >= 100000000 ? (n / 100000000).toFixed(1).replace(/\.0$/, '') + '亿' : n >= 10000 ? (n / 10000).toFixed(1).replace(/\.0$/, '') + '万' : String(n); }

  function toast(msg, type = '') {
    const el = $('#toast');
    el.textContent = msg;
    el.className = 'toast ' + type;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.add('hidden'), Math.max(2600, Math.min(5200, String(msg).length * 80)));
  }

  // ==================== 错误码 ====================
  class WeiboError extends Error { constructor(msg, code) { super(msg); this.code = code || 0; } }
  function friendlyError(code, msg) {
    const c = Number(code) || 0;
    let hint;
    if (c === 21327 || c === 21332) hint = 'access_token 已过期，请重新授权';
    else if (c === 20003 || c === 10016 || c === 21319) hint = 'access_token 无效，请重新授权';
    else if ([10014, 10025, 10026, 10029, 10032, 10023].includes(c)) hint = '当前微博应用没有该接口权限（高级权限），请到微博开放平台为应用申请对应接口权限';
    else if ([10006, 10027, 20001, 20012].includes(c)) hint = '应用不存在或 App Key / App Secret 不正确';
    else if (c === 10017 || c === 10022) hint = '微博接口调用频率超限，请稍后再试';
    else if ([10001, 10002].includes(c)) hint = '微博服务器暂时不可用，请稍后再试';
    else hint = '微博接口返回错误' + (c ? `（${c}）` : '');
    return msg ? `${hint}：${msg}` : hint;
  }
  function handleResp(r, label) {
    if (!r.ok) throw new Error(r.error || ('网络请求失败：' + label));
    let data;
    try { data = JSON.parse(r.body || '{}'); } catch { throw new Error('接口返回了非 JSON：' + String(r.body || '').slice(0, 120)); }
    if (data && typeof data === 'object' && data.error_code !== undefined && data.error_code !== 0 && data.error_code !== '0') {
      throw new WeiboError(friendlyError(data.error_code, data.error || ''), Number(data.error_code));
    }
    if (data && typeof data === 'object' && typeof data.error === 'string' && data.error && !data.statuses && !data.users && !data.comments && !data.access_token) {
      throw new WeiboError(friendlyError(data.error_code, data.error), Number(data.error_code) || 0);
    }
    if (r.status >= 400) throw new Error('HTTP ' + r.status + '：' + String(r.body || '').slice(0, 140));
    return data;
  }

  // ==================== 网络 ====================
  async function api(endpoint, { method = 'GET', params = {} } = {}) {
    let ep = String(endpoint).replace(/^\/+/, '');
    if (!/\.json$/i.test(ep)) ep += '.json';
    const p = { ...params };
    if (S.auth && S.auth.token) p.access_token = S.auth.token;
    let url = S.endpoint + ep;
    const m = method.toUpperCase();
    let body = '';
    if (m === 'POST') body = qs(p);
    else { const q = qs(p); if (q) url += '?' + q; }
    const r = await call('http', { url, method: m, body, contentType: 'application/x-www-form-urlencoded' });
    return handleResp(r, endpoint);
  }
  async function uploadStatus(text, filePath) {
    const r = await call('upload', { url: S.endpoint + 'statuses/upload.json', token: S.auth.token, status: text, filePath });
    return handleResp(r, 'statuses/upload');
  }
  function chatEndpoint(base) {
    let b = String(base || '').trim().replace(/\/+$/, '');
    if (!b) throw new Error('请填写大模型 Base URL');
    if (!/^https?:\/\//i.test(b)) b = 'https://' + b;
    if (/\/chat\/completions$/i.test(b)) return b;
    if (/\/v\d+$/i.test(b)) return b + '/chat/completions';
    return b + '/v1/chat/completions';
  }
  function cleanReply(raw, maxChars) {
    let s = String(raw || '').trim().replace(/```[a-zA-Z]*|```/g, '');
    s = s.replace(/^\s*回复\s*@[^：:\s]+\s*[：:]\s*/, '').replace(/^\s*@[^\s：:]+[\s：:]+/, '');
    s = s.trim().replace(/^["'“”‘’「」《》]+|["'“”‘’「」《》]+$/g, '').replace(/\s+/g, ' ').trim();
    const n = Math.max(10, Math.min(300, Number(maxChars) || 80));
    if (s.length > n) s = s.slice(0, n - 1) + '…';
    return s;
  }
  async function aiChat({ baseUrl, apiKey, model, systemPrompt, prompt, maxChars = 80 }) {
    const url = chatEndpoint(baseUrl);
    const key = String(apiKey || '').trim();
    const mdl = String(model || '').trim();
    if (!mdl) throw new Error('请填写模型名称（例如 deepseek-chat / gpt-4o-mini）');
    const local = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])/i.test(url);
    if (!key && !local) throw new Error('请填写 API Key');
    const body = JSON.stringify({
      model: mdl,
      messages: [
        { role: 'system', content: systemPrompt || DEFAULT_AI.systemPrompt },
        { role: 'user', content: prompt || '' },
      ],
      temperature: 0.7, max_tokens: 220, stream: false,
    });
    let r;
    try { r = await call('httpJson', { url, body, apiKey: key }); }
    catch (e) { throw new Error('连接大模型失败：' + e.message); }
    let data = null;
    try { data = JSON.parse(r.body || '{}'); } catch { /* ignore */ }
    if (!r.ok) throw new Error('连接大模型失败：' + (r.error || ''));
    if (r.status === 401 || r.status === 403) throw new Error('API Key 无效或没有权限（HTTP ' + r.status + '）');
    if (r.status === 404) throw new Error('Base URL 或模型名不对（HTTP 404），请检查地址是否以 /v1 结尾');
    if (r.status === 429) throw new Error('大模型接口限流或余额不足（HTTP 429）');
    if (r.status >= 400) throw new Error((data && data.error && data.error.message) || ('大模型接口返回 HTTP ' + r.status));
    const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    if (!content || !String(content).trim()) throw new Error('大模型返回了空内容');
    return { text: cleanReply(content, maxChars), model: (data && data.model) || mdl };
  }

  // ==================== 微博数据解析 ====================
  function stripHtml(html) {
    return String(html || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/[\u200b\ufeff]/g, '').trim();
  }
  function parseTime(s) {
    if (!s) return new Date().toISOString();
    const d = new Date(s);
    if (!isNaN(d.getTime())) return d.toISOString();
    const d2 = new Date(String(s).replace(/\s+\+\d{4}\s+/, ' '));
    return isNaN(d2.getTime()) ? new Date().toISOString() : d2.toISOString();
  }
  function parseUser(u) {
    if (!u) return { id: 'wb_unknown', rawId: '', name: '微博用户', handle: 'unknown', avatar: '', bio: '', role: '微博用户', verified: null, followers: 0, friends: 0, posts: 0, followed: false };
    const raw = String(u.idstr || u.id || '');
    const id = 'wb_' + raw;
    const avatar = safeImg((u.avatar_hd || u.avatar_large || u.profile_image_url || '').replace(/^http:\/\//i, 'https://'));
    const verified = u.verified ? (Number(u.verified_type) === 0 ? 'yellow' : 'blue') : null;
    const user = {
      id, rawId: raw, name: u.screen_name || ('微博用户' + raw), handle: u.domain || ('wb' + raw), avatar,
      bio: u.description || '', role: u.location || '微博用户', verified,
      followers: Number(u.followers_count) || 0, friends: Number(u.friends_count) || 0, posts: Number(u.statuses_count) || 0,
      followed: !!u.followed,
    };
    S.users[id] = Object.assign(S.users[id] || {}, user);
    return S.users[id];
  }
  function parsePost(st, followedDefault = false) {
    if (!st || typeof st !== 'object') return null;
    const id = String(st.idstr || st.id || '');
    if (!id) return null;
    const author = parseUser(st.user);
    if (followedDefault) author.followed = true;
    let text = st.text_raw || stripHtml(st.text || '');
    const images = [];
    if (st.pic_infos && typeof st.pic_infos === 'object') {
      for (const k of Object.keys(st.pic_infos)) {
        if (images.length >= 9) break;
        const info = st.pic_infos[k] || {};
        const url = (info.large && info.large.url) || (info.bmiddle && info.bmiddle.url) || (info.thumbnail && info.thumbnail.url) || '';
        if (url) images.push(url.replace(/^http:\/\//i, 'https://'));
      }
    }
    if (!images.length && Array.isArray(st.pic_urls)) {
      for (const pu of st.pic_urls) {
        if (images.length >= 9) break;
        const url = (pu && pu.thumbnail_pic) ? pu.thumbnail_pic.replace('/thumbnail/', '/bmiddle/').replace(/^http:\/\//i, 'https://') : '';
        if (url) images.push(url);
      }
    }
    let repost = null;
    if (st.retweeted_status && typeof st.retweeted_status === 'object') {
      const rp = parsePost(st.retweeted_status, false);
      if (rp) repost = { id: rp.id, authorId: rp.authorId, text: rp.text, images: rp.images.slice(0, 1), createdAt: rp.createdAt, repostCount: rp.repostCount, commentCount: rp.commentCount };
    }
    return {
      id, authorId: author.id, createdAt: parseTime(st.created_at), source: stripHtml(st.source || '微博 weibo.com'), text, images, repost,
      repostCount: Number(st.reposts_count) || 0, commentCount: Number(st.comments_count) || 0, likeCount: Number(st.attitudes_count) || 0,
      liked: false, favorited: false, isLive: true,
    };
  }
  function parseComment(c) {
    const user = parseUser(c && c.user);
    const id = String((c && (c.idstr || c.id)) || '');
    let replyTo = null, replyCid = null;
    if (c && c.reply_comment) {
      replyCid = String(c.reply_comment.idstr || c.reply_comment.id || '');
      replyTo = (c.reply_comment.user && c.reply_comment.user.screen_name) || null;
    }
    return {
      id, authorId: user.id, user, text: (c && (c.text_raw || stripHtml(c.text || ''))) || '', createdAt: parseTime(c && c.created_at),
      likes: Number(c && (c.like_counts || c.likes)) || 0, replyTo, replyCid, isAi: false,
    };
  }
  function rememberPosts(list) {
    for (const p of list) {
      if (!p) continue;
      S.users[p.authorId] = S.users[p.authorId] || parseUser(null);
      if (p.repost && !S.users[p.repost.authorId]) S.users[p.repost.authorId] = parseUser(null);
    }
  }
  function dedupeById(list) { const seen = new Set(); return list.filter((x) => x && x.id && !seen.has(x.id) && seen.add(x.id)); }
  function findPost(id) {
    return S.home.find((p) => p.id === id) || S.my.find((p) => p.id === id) || S.hot.find((p) => p.id === id) || S.favs.find((p) => p.id === id) || S.groupPosts.find((p) => p.id === id) || S.searchResults.find((p) => p.id === id) || S.later.find((p) => p.id === id) || null;
  }
  function userOf(id) { return S.users[id] || { id, name: '未知用户', handle: 'unknown', avatar: '', bio: '', role: '微博用户', verified: null, followers: 0, friends: 0, posts: 0 }; }

  // ==================== 登录 ====================
  function applyTheme(t) {
    S.theme = t;
    document.documentElement.setAttribute('data-theme', t);
    localStorage.setItem(LS_THEME, t);
    renderSidebar(); renderRightbar();
  }
  function mockEnv(name, def = '') { return (S.env.env && S.env.env[name]) || def; }
  function renderLoginSlots() {
    const box = $('#loginSlots');
    if (!box) return;
    let html = '';
    for (let i = 0; i < 5; i++) {
      if (i === 0 && S.auth) html += `<div class="lslot filled" data-slot="${i}" title="${esc(S.auth.name || '已保存账号')}"><img src="${esc(safeImg(S.auth.avatar))}" onerror="this.style.display='none'" /><span>${esc(S.auth.name || '真实账号')}</span></div>`;
      else html += `<div class="lslot" data-slot="${i}">${i === 0 ? '＋ 真实账号' : '空位 ' + (i + 1)}</div>`;
    }
    box.innerHTML = html;
  }
  function setLoginStatus(text, cls = '') {
    const el = $('#loginStatus');
    if (el) { el.textContent = text; el.className = 'login-status ' + cls; }
  }
  function showLogin() {
    $('#app').classList.add('hidden');
    $('#loginLayer').classList.remove('hidden');
    renderLoginSlots();
    const back = $('#btnLoginBack');
    if (back) back.classList.toggle('hidden', !(S.auth && S.me));
    const last = loadJson('wb_cpp_last_oauth', null);
    if (last) { if (!$('#liKey').value) $('#liKey').value = last.appKey || ''; if (!$('#liRedirect').value) $('#liRedirect').value = last.redirectUri || ''; }
    else if (S.auth && S.auth.appKey && !$('#liKey').value) $('#liKey').value = S.auth.appKey;
  }
  function hideLogin() { $('#loginLayer').classList.add('hidden'); $('#app').classList.remove('hidden'); }

  async function loginWithToken(token, { silent = false, appKey = '', redirectUri = '' } = {}) {
    token = String(token || '').trim();
    if (!token) throw new Error('请填写 Access Token');
    const prev = S.auth;
    S.auth = { token, uid: '', name: '', avatar: '', appKey, redirectUri };
    try {
      const uidRes = await api('account/get_uid', {});
      const uid = String(uidRes.uid || '');
      if (!uid) throw new Error('无法获取授权用户 uid');
      const u = parseUser(await api('users/show', { params: { uid } }));
      S.auth = { token, uid, name: u.name, avatar: u.avatar, appKey, redirectUri: redirectUri || 'https://api.weibo.com/oauth2/default.html' };
      S.me = u; u.followed = true;
      saveAuth();
      if (appKey) saveJson('wb_cpp_last_oauth', { appKey, redirectUri: S.auth.redirectUri });
      hideLogin();
      if (!silent) toast('真实微博登录成功，欢迎回来，' + u.name, 'success');
      await loadAll();
      return true;
    } catch (e) {
      if (!silent) { S.auth = prev; saveAuth(); }
      throw e;
    }
  }
  async function loginWithCode() {
    const appKey = $('#liKey').value.trim();
    const appSecret = $('#liSecret').value.trim();
    const redirectUri = $('#liRedirect').value.trim() || 'https://api.weibo.com/oauth2/default.html';
    let code = $('#liCode').value.trim();
    if (!appKey || !appSecret) { setLoginStatus('请填写 App Key 和 App Secret'); return; }
    if (!code) { setLoginStatus('请先把微博返回的授权码或回调地址粘贴进来'); return; }
    const m = code.match(/[?&#]code=([^&#]+)/i);
    if (m) { try { code = decodeURIComponent(m[1]); } catch { code = m[1]; } }
    setLoginStatus('正在向 api.weibo.com 换取 access_token…', 'info');
    try {
      const body = qs({ client_id: appKey, client_secret: appSecret, grant_type: 'authorization_code', code, redirect_uri: redirectUri });
      const r = await call('http', { url: S.tokenUrl, method: 'POST', body, contentType: 'application/x-www-form-urlencoded' });
      const data = handleResp(r, 'oauth2/access_token');
      if (!data.access_token) throw new Error('换取 access_token 失败：' + (data.error_description || data.error || '返回中没有 access_token'));
      setLoginStatus('授权成功，正在拉取真实关注流…', 'info');
      await loginWithToken(data.access_token, { appKey, redirectUri });
      setLoginStatus('', '');
    } catch (e) {
      setLoginStatus('登录失败：' + e.message);
    }
  }
  async function loginViaInputToken() {
    const token = $('#liToken').value.trim();
    if (!token) { setLoginStatus('请填写 Access Token'); return; }
    setLoginStatus('正在校验 access_token 并拉取真实数据…', 'info');
    try {
      await loginWithToken(token, { appKey: $('#liKey').value.trim(), redirectUri: $('#liRedirect').value.trim() });
      $('#liToken').value = '';
      setLoginStatus('', '');
    } catch (e) { setLoginStatus('登录失败：' + e.message); }
  }
  function logoutLive() {
    S.auth = null; S.me = null; S.home = []; S.my = []; S.hot = []; S.favs = []; S.groups = []; S.groupPosts = []; S.comments = {}; S.notifications = []; S.searchResults = [];
    saveAuth();
    showLogin();
    if (S.modal) closeModal();
  }

  // ==================== 加载真实数据 ====================
  async function loadAll() {
    if (!S.auth) return;
    S.loading = true; S.syncErrors = [];
    renderView();
    const errs = [];
    async function step(label, fn) { try { await fn(); } catch (e) { errs.push(label + '：' + e.message); } }
    await step('关注流', async () => {
      const d = await api('statuses/home_timeline', { params: { count: 50 } });
      S.home = (d.statuses || []).map((st) => parsePost(st, true)).filter(Boolean);
    });
    await step('我的微博', async () => {
      const d = await api('statuses/user_timeline', { params: { uid: S.auth.uid, count: 30 } });
      S.my = (d.statuses || []).map((st) => parsePost(st, true)).filter(Boolean);
    });
    await step('热门', async () => {
      const d = await api('statuses/public_timeline', { params: { count: 20 } });
      S.hot = (d.statuses || []).map((st) => parsePost(st, false)).filter(Boolean);
    });
    await step('收藏', async () => {
      const d = await api('favorites/favorites', { params: { count: 30 } });
      S.favs = (d.favorites || []).map((f) => parsePost(f.status, false)).filter(Boolean);
      S.favs.forEach((p) => { p.favorited = true; });
    });
    await step('关注分组', async () => {
      const d = await api('friendships/groups', {});
      const lists = Array.isArray(d.lists) ? d.lists : [];
      S.groups = lists.map((g) => ({ id: String(g.idstr || g.id || ''), name: g.name || '未命名分组', count: Number(g.user_count) || 0 })).filter((g) => g.id && g.id !== '0');
    });
    await loadMessages(true, errs);
    S.syncErrors = errs;
    S.syncSummary = `关注流 ${S.home.length} · 我的微博 ${S.my.length} · 热门 ${S.hot.length} · 收藏 ${S.favs.length} · 分组 ${S.groups.length} · 通知 ${S.notifications.length}`;
    S.syncAt = new Date().toLocaleString();
    S.loading = false;
    renderAll();
    if (S.me) { renderSidebar(); renderLoginSlots(); }
  }
  async function refreshCurrent() {
    if (!S.auth) return;
    if (S.route === 'following' && S.activeGroupId) { await openGroup(S.activeGroupId, S.activeGroupName, true); return; }
    await loadAll();
    if (S.route === 'messages') await loadMessages();
  }
  async function loadMessages(silent = false, errs = null) {
    if (!S.auth) return;
    const list = [];
    const myUid = String(S.auth.uid);
    try {
      const d = await api('comments/to_me', { params: { count: 20 } });
      for (const c of (d.comments || [])) {
        const cm = parseComment(c);
        if (!cm.id) continue;
        const st = c.status;
        const pid = st ? String(st.idstr || st.id) : '';
        if (st && pid) { const p = parsePost(st, false); if (p && !findPost(pid) && !S.hot.some(x => x.id === pid)) S.hot.push(p); }
        list.push({ id: 'n' + cm.id, type: 'comment', userId: cm.authorId, postId: pid, text: cm.text, createdAt: cm.createdAt, read: false });
      }
    } catch (e) { if (errs) errs.push('评论我的：' + e.message); else if (!silent) toast('评论我的：' + e.message, 'error'); }
    try {
      const d = await api('statuses/mentions', { params: { count: 20 } });
      for (const st of (d.statuses || [])) {
        const p = parsePost(st, false);
        if (!p) continue;
        if (!S.hot.some(x => x.id === p.id)) S.hot.push(p);
        list.push({ id: 'n' + p.id, type: 'at', userId: p.authorId, postId: p.id, text: p.text.length > 90 ? p.text.slice(0, 90) + '…' : p.text, createdAt: p.createdAt, read: false });
      }
    } catch (e) { if (errs) errs.push('@我的：' + e.message); else if (!silent) toast('@我的：' + e.message, 'error'); }
    list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    S.notifications = list;
  }

  // ==================== 渲染：侧栏/顶栏/右栏 ====================
  function renderSidebar() {
    if (!S.auth) return;
    $('#nav').innerHTML = NAV.map((g) => `<div class="nav-label">${esc(g.label)}</div>` + g.items.map((it) => {
      let badge = '';
      if (it.route === 'messages' && S.notifications.length) badge = `<span class="badge">${S.notifications.length}</span>`;
      if (it.route === 'following' && S.groups.length) badge = `<span class="badge">${S.groups.length}</span>`;
      return `<button class="nav-item ${S.route === it.route ? 'active' : ''}" data-act="nav" data-route="${it.route}"><span class="ic">${it.ic}</span><span>${esc(it.text)}</span>${badge}</button>`;
    }).join('')).join('');
    const u = S.me || { name: S.auth.name || '真实账号', handle: 'wb' + S.auth.uid, avatar: S.auth.avatar || '' };
    $('#sideAccount').innerHTML = `<div class="sa-row"><img src="${esc(safeImg(u.avatar))}" onerror="this.src='../../assets/brand/bluebird.png'" /><div><div class="sa-name">${esc(u.name)}</div><div class="sa-sub">@${esc(u.handle || ('wb' + S.auth.uid))} · 真实微博</div></div></div>
      <div class="sa-actions"><button class="btn tiny" data-act="open-login">重新授权</button><button class="btn tiny danger" data-act="logout">退出</button></div>`;
    $('#sideTheme').innerHTML = [['light', '浅色'], ['dark', '深色'], ['classic', '经典 2013']].map(([k, t]) => `<button class="${S.theme === k ? 'on' : ''}" data-act="theme" data-theme="${k}">${t}</button>`).join('');
    const badge = $('#brandSub'); if (badge) badge.textContent = 'C++ 原生版 · 3.2';
  }
  function renderRightbar() {
    if (!S.auth) return;
    const cfg = S.aiCfg;
    const configured = !!(cfg.baseUrl && cfg.model);
    const aiText = !configured ? '还没有配置大模型 Base URL / Key / 模型。' : (cfg.autoReply ? '自动回复已开启：' + (cfg.lastResult || '等待首次扫描') : '自动回复未开启；可手动立即扫描真实评论。');
    const errHtml = S.syncErrors.length ? `<div class="error-text" style="margin-top:6px">${esc(S.syncErrors.join('；'))}</div>` : '';
    $('#rightbar').innerHTML = `
      <div class="rail-card">
        <div class="rail-title"><span>真实微博 · 开放平台</span><span class="pill green">在线</span></div>
        <div class="sync-line">${esc(S.me ? '@' + S.me.name : '')} · uid ${esc(S.auth.uid)}<br>${esc(S.syncSummary || '尚未同步')}<br><span class="muted">${esc(S.syncAt ? '同步于 ' + S.syncAt : '')}</span>${errHtml}</div>
        <div class="ai-actions" style="margin-top:9px"><button class="btn small soft" data-act="refresh">立即刷新真实数据</button><button class="btn small" data-act="open-login">账号管理</button></div>
      </div>
      <div class="rail-card">
        <div class="rail-title"><span>✨ AI 自动回复</span><span class="pill brand">真实评论</span></div>
        <div class="ai-status">${esc(aiText)}</div>
        <div class="ai-actions"><button class="btn small primary" data-act="ai-scan">立即扫描</button><button class="btn small soft" data-act="nav" data-route="ai">配置</button></div>
      </div>
      <div class="rail-card">
        <div class="rail-title"><span>旧版快捷话题</span><span class="muted">点击搜真实微博</span></div>
        ${TOPICS.map((t, i) => `<div class="trend" data-act="search-topic" data-q="${esc(t)}"><span class="no">${i + 1}</span><div><div class="tag">#${esc(t)}#</div><div class="desc">2013 → 2026 · 保留自旧版</div></div></div>`).join('')}
      </div>
      <div class="rail-card">
        <div class="rail-title"><span>关于</span></div>
        <div class="sync-line">桌面微博 v0.1.1 copyrihtt:wenguangjie（2013）<br>C++ 原生版 3.2.0 · C++17 + Win32 + WebView2 + WinHTTP<br>图标、蓝鸟、水滴背景、五格快捷位与 copyrihtt 均保留自旧版。</div>
      </div>`;
  }
  function renderAll() { renderView(); }
  function renderChrome() {
    const titles = {
      home: ['首页', '真实关注流 · statuses/home_timeline'], following: ['我的关注', '真实关注分组 · friendships/groups'],
      hot: ['发现 · 热门', '真实公开微博 · statuses/public_timeline'], messages: ['消息', '@ 我的与评论我的 · comments/to_me / statuses/mentions'],
      profile: ['我的微博', '真实账号资料与微博 · users/show / statuses/user_timeline'], favorites: ['收藏 · 稍后再看', '真实收藏 · favorites/favorites + 本机稍后再看'],
      search: ['搜索', '真实微博搜索 · search/statuses'], ai: ['AI 自动回复', '扫描我微博下的真实评论并用大模型回复（comments/reply）'], settings: ['设置', '账号、主题与版本信息'],
    };
    const t = titles[S.route] || ['桌面微博', ''];
    $('#pageTitle').textContent = t[0];
    $('#pageSubtitle').textContent = t[1];
    $('#banner').classList.add('hidden');
    if (S.syncErrors.length && S.route !== 'ai') {
      const b = $('#banner');
      b.classList.remove('hidden');
      b.innerHTML = `<b>部分微博接口受限：</b>${esc(S.syncErrors.join('；'))} <span class="hint">（10014/10023 通常表示应用未申请高级权限；真实账号与已成功拉取的数据仍可正常使用）</span>`;
    }
  }

  // ==================== 渲染：卡片 ====================
  function renderPostCard(p, opts = {}) {
    const a = userOf(p.authorId);
    const isMine = S.me && p.authorId === S.me.id;
    const imgHtml = (p.images && p.images.length) ? `<div class="post-imgs n${Math.min(9, p.images.length)}">${p.images.slice(0, 9).map((u) => `<img loading="lazy" src="${esc(safeImg(u))}" data-act="lightbox" data-url="${esc(safeImg(u))}" onerror="this.style.display='none'" />`).join('')}</div>` : '';
    let quoteHtml = '';
    if (p.repost) {
      const ra = userOf(p.repost.authorId);
      quoteHtml = `<div class="quote" data-act="open-detail" data-id="${esc(p.repost.id)}"><b>@${esc(ra.name)}</b>：${esc(p.repost.text || '')}${p.repost.images && p.repost.images[0] ? `<img src="${esc(safeImg(p.repost.images[0]))}" onerror="this.style.display='none'" />` : ''}</div>`;
    }
    const likeTxt = p.likeCount ? num(p.likeCount) : '赞';
    const favTxt = p.favorited ? '已收藏' : '收藏';
    return `<article class="card post" data-post-id="${esc(p.id)}">
      <div class="post-head">
        <img class="av" src="${esc(safeImg(a.avatar))}" onerror="this.src='../../assets/brand/bluebird.png'" />
        <div class="ph-mid">
          <div class="ph-name"><b>${esc(a.name)}</b>${a.verified ? `<span class="v" title="微博认证">V</span>` : ''}${isMine ? '<span class="pill brand">我</span>' : ''}</div>
          <div class="ph-meta"><span>@${esc(a.handle || a.rawId || '')}</span><span>·</span><span>${esc(relTime(p.createdAt))}</span>${p.source ? `<span>·</span><span>${esc(p.source)}</span>` : ''}</div>
        </div>
        <div class="ph-right">${isMine ? `<button class="btn tiny danger" data-act="delete-post" data-id="${esc(p.id)}" title="从微博服务器删除这条微博">删除</button>` : ''}</div>
      </div>
      ${p.text ? `<div class="post-text">${fmtText(p.text)}</div>` : ''}
      ${imgHtml}${quoteHtml}
      <div class="actions">
        <button class="action" data-act="open-detail" data-id="${esc(p.id)}" title="查看评论 / 评论">💬 ${p.commentCount ? num(p.commentCount) : '评论'}</button>
        <button class="action" data-act="repost" data-id="${esc(p.id)}" title="转发到真实微博">🔁 ${p.repostCount ? num(p.repostCount) : '转发'}</button>
        <button class="action ${p.liked ? 'liked' : ''}" data-act="like" data-id="${esc(p.id)}" title="赞（attitudes/create）">❤ ${likeTxt}</button>
        <button class="action ${p.favorited ? 'done' : ''}" data-act="favorite" data-id="${esc(p.id)}" title="收藏（favorites/create）">⭐ ${favTxt}</button>
        ${opts.laterBtn ? `<button class="action" data-act="toggle-later" data-id="${esc(p.id)}">🕒 ${p.later ? '移出稍后再看' : '稍后再看'}</button>` : ''}
      </div>
    </article>`;
  }
  function emptyState(emoji, title, desc, btnHtml = '') {
    return `<div class="empty"><div class="emoji">${emoji}</div><h3>${esc(title)}</h3><p>${desc}</p>${btnHtml}</div>`;
  }
  function skeleton(n = 4) { return Array.from({ length: n }, () => '<div class="skeleton"></div>').join(''); }

  function renderView() {
    if (!S.auth) return;
    renderSidebar(); renderRightbar(); renderChrome();
    const c = $('#content');
    if (S.loading && S.route === 'home') { c.innerHTML = skeleton(5); return; }
    let html = '';
    if (S.route === 'home') {
      html = S.home.length ? S.home.map((p) => renderPostCard(p)).join('') + '<div class="endmark">已经到底了 · 真实关注流 · 数据来自 api.weibo.com</div>' :
        emptyState('🐦', '关注流还没有内容', '关注一些博主后这里会出现真实微博；也可以先发一条。<br>' + esc(S.syncErrors.join('；') || '') + (S.syncErrors.length ? '' : '如果刚授权，可能是接口返回空列表。'), '<button class="btn primary" data-act="refresh">刷新</button>');
    } else if (S.route === 'following') {
      if (S.activeGroupId) {
        html = `<div class="hero card"><div><h2>分组 · ${esc(S.activeGroupName)}</h2><p>真实分组时间线 · friendships/groups/timeline（无权限时自动降级为成员过滤）</p></div><div class="row gap8"><button class="btn small" data-act="following-back">← 全部分组</button><button class="btn small soft" data-act="refresh">刷新</button></div></div>`;
        html += S.groupPosts.length ? S.groupPosts.map((p) => renderPostCard(p)).join('') + '<div class="endmark">分组时间线 · 真实微博</div>' : emptyState('👥', '这个分组暂时没有微博', '可能该分组没有成员，或者当前应用缺少 friendships/groups/timeline 高级权限（接口会返回 10014/10023）。', '<button class="btn" data-act="following-back">返回全部分组</button>');
      } else {
        html = `<div class="hero card"><div><h2>我的关注</h2><p>共 ${S.groups.length} 个真实分组 · 数据来自微博开放平台 <code>friendships/groups</code></p></div><div class="row gap8"><button class="btn small soft" data-act="nav" data-route="home">刷关注流</button><button class="btn small" data-act="refresh">刷新分组</button></div></div>`;
        html += S.groups.length ? `<div class="group-grid">${S.groups.map((g) => `<div class="card group-card"><div class="gc-top"><div class="gc-ic">👥</div><div><div class="gc-name">${esc(g.name)}</div><div class="gc-sub">${esc(String(g.count || 0))} 位博主 · 分组 #${esc(g.id)}</div></div></div><div class="gc-desc">按分组只看你关心的人，时间线来自微博开放平台。</div><div class="gc-foot"><span class="pill">真实分组</span><button class="btn small primary" data-act="open-group" data-id="${esc(g.id)}" data-name="${esc(g.name)}">进入分组</button></div></div>`).join('')}</div>` :
          emptyState('👥', '还没有关注分组', '在微博里给关注的人建分组后，这里会自动出现。<br>' + esc(S.syncErrors.find((e) => e.startsWith('关注分组')) || ''), '<button class="btn primary" data-act="nav" data-route="home">刷关注流</button>');
      }
    } else if (S.route === 'hot') {
      html = S.hot.length ? S.hot.map((p) => renderPostCard(p)).join('') + '<div class="endmark">真实公开微博 · statuses/public_timeline</div>' : emptyState('🔥', '暂时没有热门微博', esc(S.syncErrors.join('；')) || '公开微博接口可能返回空列表。', '<button class="btn primary" data-act="refresh">刷新</button>');
    } else if (S.route === 'messages') {
      const list = S.notifications.filter((n) => S.messagesTab === 'all' || n.type === S.messagesTab);
      html = `<div class="tabs">${[['all', '全部'], ['at', '@我'], ['comment', '评论']].map(([k, t]) => `<button class="tab ${S.messagesTab === k ? 'on' : ''}" data-act="msg-tab" data-tab="${k}">${t}（${k === 'all' ? S.notifications.length : S.notifications.filter((n) => n.type === k).length}）</button>`).join('')}</div>`;
      html += list.length ? `<div class="card">${list.map((n) => { const u = userOf(n.userId); return `<div class="msg-row" data-act="open-msg" data-id="${esc(n.id)}"><img src="${esc(safeImg(u.avatar))}" onerror="this.src='../../assets/brand/bluebird.png'" /><div class="msg-mid"><div class="msg-line"><b>${esc(u.name)}</b><span class="pill brand">${n.type === 'at' ? '@了我' : '评论了'}</span></div><div class="msg-text">${esc(n.text)}</div></div><span class="msg-time">${esc(relTime(n.createdAt))}</span></div>`; }).join('')}</div><div class="endmark">消息来自真实微博（comments/to_me、statuses/mentions）</div>` :
        emptyState('🔔', '还没有消息', '别人 @ 你或评论你时，这里会出现真实通知。<br>' + esc(S.syncErrors.filter((e) => e.includes('评论我的') || e.includes('@我的')).join('；')));
    } else if (S.route === 'profile') {
      const u = S.me || userOf(S.me && S.me.id);
      html = `<div class="card hero-profile"><div class="hp-banner"><span>2013 → 2026</span></div><div class="hp-body"><img class="hp-av" src="${esc(safeImg(u.avatar))}" onerror="this.src='../../assets/brand/bluebird.png'" /><div class="hp-name">${esc(u.name)}${u.verified ? '<span class="pill brand">V</span>' : ''}<span class="pill">真实微博</span></div><div class="hp-bio">@${esc(u.handle)} · ${esc(u.role || '')}<br>${esc(u.bio || '这个人很懒，什么都没写')}</div><div class="hp-stats"><span>关注<b>${num(u.friends)}</b></span><span>粉丝<b>${num(u.followers)}</b></span><span>微博<b>${num(u.posts)}</b></span></div><div class="row gap8" style="margin-top:11px"><button class="btn small primary" data-act="compose">发微博</button><button class="btn small" data-act="refresh">刷新我的微博</button><button class="btn small" data-act="open-weibo">打开 weibo.com</button></div></div></div>`;
      html += S.my.length ? S.my.map((p) => renderPostCard(p)).join('') + '<div class="endmark">我的真实微博 · statuses/user_timeline</div>' : emptyState('📝', '还没有发过微博', '点「发微博」写下第一条真实微博吧。');
    } else if (S.route === 'favorites') {
      html = `<div class="tabs"><button class="tab ${S.favTab === 'fav' ? 'on' : ''}" data-act="fav-tab" data-tab="fav">微博收藏（${S.favs.length}）</button><button class="tab ${S.favTab === 'later' ? 'on' : ''}" data-act="fav-tab" data-tab="later">稍后再看（${S.later.length}）</button></div>`;
      const list = S.favTab === 'fav' ? S.favs : S.later;
      html += list.length ? list.map((p) => renderPostCard(p, { laterBtn: true })).join('') + `<div class="endmark">${S.favTab === 'fav' ? '真实收藏 · favorites/favorites' : '「稍后再看」保存在本机，不写入微博'}</div>` :
        emptyState(S.favTab === 'fav' ? '⭐' : '🕒', S.favTab === 'fav' ? '还没有收藏微博' : '稍后再看是空的', S.favTab === 'fav' ? '在微博卡片上点「收藏」会写入真实微博收藏夹。<br>' + esc(S.syncErrors.find((e) => e.startsWith('收藏')) || '') : '在卡片操作里点「稍后再看」，这里会出现在本机收藏的微博。');
    } else if (S.route === 'search') {
      if (!S.searchQuery) html = emptyState('🔍', '搜索真实微博', '在上方搜索框输入关键词，调用微博 <code>search/statuses</code> 接口。');
      else if (S.searchError) html = emptyState('⚠️', '搜索失败', esc(S.searchError), '<button class="btn" data-act="retry-search">重试</button>');
      else html = S.searchResults.length ? S.searchResults.map((p) => renderPostCard(p)).join('') + `<div class="endmark">搜索“${esc(S.searchQuery)}”的真实结果 · search/statuses</div>` : emptyState('🔍', '没有找到相关微博', '换个关键词试试，或者当前应用没有 search/statuses 权限。');
    } else if (S.route === 'ai') {
      html = renderAiPage();
    } else if (S.route === 'settings') {
      html = renderSettingsPage();
    }
    c.innerHTML = html;
  }

  // ==================== 页面：AI 自动回复 ====================
  function renderAiPage() {
    const cfg = S.aiCfg;
    const configured = !!(cfg.baseUrl && cfg.model);
    return `<div class="card" style="padding:16px 18px;margin-bottom:12px">
      <div class="row" style="justify-content:space-between;gap:10px;flex-wrap:wrap"><div><h2 style="margin:0;font-size:17px">✨ AI 自动回复（真实评论）</h2><p class="muted" style="margin:4px 0 0;line-height:1.6">扫描我最近 5 条真实微博下的评论 → 过滤我/已回复的评论 → 调用大模型 → 通过 <code>comments/reply</code> 真实回复。配置保存在本机 WebView2 存储。</p></div><span class="pill ${cfg.autoReply ? 'green' : ''}">${cfg.autoReply ? '自动回复已开启' : '自动回复未开启'}</span></div>
    </div>
    <div class="card" style="padding:15px 17px;margin-bottom:12px">
      <div class="section-title" style="margin-top:0">服务商预设（点击一键填入）</div>
      <div class="preset-row">${AI_PRESETS.map(([n, b, m]) => `<button class="btn small soft" data-act="ai-preset" data-base="${esc(b)}" data-model="${esc(m)}">${esc(n)}</button>`).join('')}</div>
      <div class="fld" style="margin-top:12px">Base URL（OpenAI 兼容 /chat/completions）<input id="aiBase" type="text" value="${esc(cfg.baseUrl)}" placeholder="https://api.deepseek.com 或 https://api.openai.com/v1" /></div>
      <div class="fld">API Key<input id="aiKey" type="password" value="${esc(cfg.apiKey)}" placeholder="sk-...（Ollama 本地可留空）" /></div>
      <div class="fld">模型<input id="aiModel" type="text" value="${esc(cfg.model)}" placeholder="deepseek-chat / gpt-4o-mini / qwen-plus" /></div>
      <div class="fld">回复风格（System Prompt）<textarea id="aiPrompt" rows="3">${esc(cfg.systemPrompt)}</textarea></div>
      <div class="ai-form-grid">
        <div class="fld">每条最多字数<input id="aiMaxChars" type="number" min="10" max="300" value="${Number(cfg.maxChars) || 80}" /></div>
        <div class="fld">每轮最多回复<input id="aiMaxScan" type="number" min="1" max="5" value="${Number(cfg.maxPerScan) || 2}" /></div>
        <div class="fld">轮询间隔（秒）<input id="aiInterval" type="number" min="10" max="600" value="${Number(cfg.intervalSec) || 20}" /></div>
      </div>
      <div class="set-row"><div class="sr-main"><div class="sr-label">自动回复我微博下的真实评论</div><div class="sr-help">只处理我发出的微博下、别人发的、尚未回复过的评论；程序运行期间每隔 N 秒自动扫描一次。</div></div><button class="switch ${cfg.autoReply ? 'on' : ''}" data-act="ai-toggle" role="switch" aria-checked="${!!cfg.autoReply}"></button></div>
      <div class="row gap8" style="margin-top:12px;flex-wrap:wrap"><button class="btn primary" data-act="ai-save">保存配置</button><button class="btn" data-act="ai-test">测试连接</button><button class="btn soft" data-act="ai-scan">${S.aiRunning ? '正在扫描…' : '立即扫描并回复'}</button><span id="aiTestStatus" class="hint"></span></div>
    </div>
    <div class="card" style="padding:14px 17px">
      <div class="section-title" style="margin-top:0">运行状态</div>
      <div class="status-box">${esc((S.aiRunning ? '正在调用大模型…\n' : '') + (cfg.lastResult || (configured ? '已配置，等待首次扫描' : '尚未配置大模型')))}\n${cfg.lastScanAt ? '最近扫描：' + esc(new Date(cfg.lastScanAt).toLocaleString()) : ''}\n已记录回复过的评论 cid：${(cfg.repliedCids || []).length} 条（跨次运行去重）${S.aiLog.length ? '\n\n最近日志：\n' + esc(S.aiLog.slice(-6).join('\n')) : ''}</div>
      <div class="row gap8" style="margin-top:11px"><button class="btn small" data-act="ai-clear-history">清空已回复记录</button><button class="btn small" data-act="nav" data-route="home">回首页看评论</button></div>
    </div>`;
  }
  function readAiForm() {
    const val = (id, def = '') => { const el = $('#' + id); return el ? el.value : def; };
    return {
      baseUrl: val('aiBase').trim(), apiKey: val('aiKey').trim(), model: val('aiModel').trim(), systemPrompt: val('aiPrompt').trim(),
      maxChars: Math.max(10, Math.min(300, Number(val('aiMaxChars', '80')) || 80)),
      maxPerScan: Math.max(1, Math.min(5, Number(val('aiMaxScan', '2')) || 2)),
      intervalSec: Math.max(10, Math.min(600, Number(val('aiInterval', '20')) || 20)),
    };
  }
  function aiConfigured() {
    const c = S.aiCfg;
    return !!(c.baseUrl && c.model && (c.apiKey || /^https?:\/\/(localhost|127\.0\.0\.1)/i.test(c.baseUrl)));
  }
  async function runAiScan(manual = false) {
    const cfg = S.aiCfg;
    if (!S.auth) { if (manual) toast('请先登录真实微博账号', 'error'); return { replied: 0 }; }
    if (!cfg.baseUrl || !cfg.model) {
      if (manual) { toast('请先配置大模型 Base URL 与模型', 'error'); if (S.route !== 'ai') { S.route = 'ai'; renderView(); } }
      return { replied: 0 };
    }
    if (S.aiRunning) return { replied: 0 };
    S.aiRunning = true;
    if (S.route === 'ai') renderView(); else renderRightbar();
    let repliedCount = 0; let lastError = '';
    const myId = S.me.id;
    const myRaw = String(S.auth.uid);
    const repliedSet = new Set((cfg.repliedCids || []).map(String));
    S.aiLog = [];
    try {
      const tl = await api('statuses/user_timeline', { params: { uid: myRaw, count: 5 } });
      const myPosts = (tl.statuses || []).map((st) => parsePost(st, true)).filter(Boolean);
      const maxTake = Math.max(1, Math.min(5, Number(cfg.maxPerScan) || 2));
      const tasks = [];
      for (const post of myPosts) {
        if (tasks.length >= maxTake) break;
        let comments = [];
        try {
          const cd = await api('comments/show', { params: { id: post.id, count: 50 } });
          comments = (cd.comments || []).map(parseComment).filter((c) => c.id);
          S.comments[post.id] = comments;
        } catch (e) { lastError = e.message; S.aiLog.push('读取 @' + userOf(post.authorId).name + ' 微博评论失败：' + e.message); continue; }
        const myReplies = comments.filter((c) => c.authorId === myId);
        for (const c of comments) {
          if (tasks.length >= maxTake) break;
          if (c.authorId === myId || c.isAi) continue;
          if (repliedSet.has(String(c.id))) continue;
          const cu = userOf(c.authorId);
          const already = myReplies.some((m) => (m.replyCid && m.replyCid === String(c.id)) || (m.replyTo && m.replyTo === cu.name));
          if (already) { repliedSet.add(String(c.id)); continue; }
          tasks.push({ post, comment: c, commenter: cu });
        }
      }
      if (!tasks.length && !lastError) S.aiLog.push('扫描完成：没有需要回复的新评论');
      for (const t of tasks) {
        try {
          const prompt = `我的微博正文：${String(t.post.text || '').slice(0, 500)}\n网友 @${t.commenter.name} 的评论：${String(t.comment.text || '').slice(0, 300)}\n请以博主身份回复这条评论，只输出回复内容本身。不要带 @${t.commenter.name}，不要加引号。`;
          const r = await aiChat({ baseUrl: cfg.baseUrl, apiKey: cfg.apiKey, model: cfg.model, systemPrompt: cfg.systemPrompt, prompt, maxChars: cfg.maxChars });
          const replyText = (r.text || '').trim();
          if (!replyText) throw new Error('大模型返回空内容');
          const resp = await api('comments/reply', { method: 'POST', params: { cid: t.comment.id, id: t.post.id, comment: replyText, without_mention: 0, comment_ori: 0 } });
          const saved = parseComment(resp);
          if (!saved.id) saved.id = 'c' + Date.now();
          saved.authorId = myId; saved.user = S.me; saved.isAi = true; saved.replyTo = t.commenter.name; saved.replyCid = t.comment.id;
          if (!saved.text) saved.text = replyText;
          if (saved.createdAt === new Date().toISOString()) saved.createdAt = new Date().toISOString();
          (S.comments[t.post.id] || (S.comments[t.post.id] = [])).push(saved);
          t.post.commentCount = (t.post.commentCount || 0) + 1;
          repliedSet.add(String(t.comment.id));
          cfg.repliedCids = Array.from(repliedSet).slice(-500);
          repliedCount++;
          S.aiLog.push(`已回复 @${t.commenter.name}（评论 ${t.comment.id}）：${replyText.slice(0, 40)}`);
        } catch (e) { lastError = e.message; S.aiLog.push('回复失败：' + e.message); }
      }
      cfg.lastScanAt = Date.now();
      cfg.lastResult = repliedCount ? `刚刚自动回复了 ${repliedCount} 条真实评论` : (lastError ? '扫描完成，但遇到错误：' + lastError : '扫描完成：没有需要回复的新评论');
      saveAi();
      if (manual) toast(repliedCount ? `AI 已自动回复 ${repliedCount} 条真实评论` : (lastError ? 'AI 扫描失败：' + lastError : '没有需要回复的新评论'), repliedCount ? 'success' : (lastError ? 'error' : ''));
    } catch (e) {
      lastError = e.message;
      cfg.lastScanAt = Date.now(); cfg.lastResult = '扫描失败：' + lastError; saveAi();
      if (manual) toast('AI 扫描失败：' + lastError, 'error');
    } finally {
      S.aiRunning = false;
      if (S.modal && S.modal.type === 'detail' && repliedCount) await openDetail(S.detailPostId, true);
      renderView();
    }
    return { replied: repliedCount, error: lastError };
  }

  // ==================== 页面：设置 ====================
  function renderSettingsPage() {
    const u = S.me || {};
    return `<div class="card" style="padding:15px 17px;margin-bottom:12px">
      <div class="section-title" style="margin-top:0">真实微博账号</div>
      <div class="row gap8" style="margin-bottom:10px"><img src="${esc(safeImg(u.avatar))}" style="width:44px;height:44px;border-radius:50%;object-fit:cover;background:var(--surface-3)" onerror="this.src='../../assets/brand/bluebird.png'" /><div><b>${esc(u.name || S.auth.name || '真实账号')}</b><div class="hint">@${esc(u.handle || '')} · uid ${esc(S.auth.uid)} · access_token ${S.auth.token ? S.auth.token.slice(0, 6) + '…' + S.auth.token.slice(-4) : ''}</div></div></div>
      <div class="row gap8"><button class="btn small primary" data-act="open-login">重新授权 / OAuth 2.0</button><button class="btn small danger" data-act="logout">退出真实账号</button><button class="btn small" data-act="open-github">打开 GitHub 仓库</button></div>
    </div>
    <div class="card" style="padding:15px 17px;margin-bottom:12px">
      <div class="section-title" style="margin-top:0">接口与网络</div>
      <div class="status-box">微博 API：${esc(S.endpoint)}\n授权页：${esc(S.authorizeUrl)}\n换取 token：${esc(S.tokenUrl)}\n传输层：C++ 宿主 WinHTTP（不是浏览器演示数据，也没有 mock 回退）\n主题：${esc(S.theme)} · 版本：3.2.0 · 前端页面：web/index.html</div>
    </div>
    <div class="card" style="padding:15px 17px">
      <div class="section-title" style="margin-top:0">保留自 2013 旧版的痕迹</div>
      <div class="status-box">• 蓝鸟图标、水滴背景、登录页五格快捷位\n• 桌面微博 v0.1.1 copyrihtt:wenguangjie\n• 浅色 / 深色 / 经典 2013 三套皮肤\n• 旧版快捷话题：${TOPICS.map((t) => '#' + t + '#').join('、')}\n• 技术栈从 C# WinForms → Electron → C# WPF → C++17 + Win32 + WebView2</div>
    </div>`;
  }

  // ==================== 弹窗：发微博 / 详情 / 转发 ====================
  function openModal(modal) {
    S.modal = modal;
    const layer = $('#modalLayer');
    layer.classList.remove('hidden');
    layer.innerHTML = '';
    const card = document.createElement('div');
    card.className = 'modal-card ' + (modal.wide ? 'wide' : '');
    card.id = 'modalCard';
    layer.appendChild(card);
    renderModal();
  }
  function closeModal() {
    S.modal = null;
    S.detailPostId = null;
    const layer = $('#modalLayer');
    layer.classList.add('hidden');
    layer.innerHTML = '';
  }
  function renderModal() {
    const card = $('#modalCard');
    if (!card || !S.modal) return;
    const m = S.modal;
    if (m.type === 'compose') renderComposeModal(card);
    else if (m.type === 'detail') renderDetailModal(card);
    else if (m.type === 'repost') renderRepostModal(card);
  }
  function openCompose(prefill = '') {
    S.composer = { text: prefill, images: [], schedule: '', mode: 'now' };
    openModal({ type: 'compose', wide: true });
  }
  function renderComposeModal(card) {
    const c = S.composer;
    const len = c.text.length;
    card.innerHTML = `
      <div class="modal-head"><div><h3>发微博</h3><p>真实发布到微博服务器 · statuses/update / statuses/upload（支持 1 张图真实上传；九宫格第一张）</p></div><button class="x" data-act="close-modal">×</button></div>
      <div class="composer"><textarea id="composeText" maxlength="2000" placeholder="这一刻的想法…（真实发布到微博）">${esc(c.text)}</textarea></div>
      <div class="attachments">${c.images.map((p, i) => `<div class="att">${esc(p.split(/[\\/]/).pop())}<button data-act="compose-remove-img" data-i="${i}">×</button></div>`).join('')}<button class="btn small" data-act="compose-pick">＋ 图片</button>${c.images.length > 1 ? '<span class="hint" style="align-self:center">开放平台 statuses/upload 一次只能传第一张，其余忽略</span>' : ''}</div>
      <div class="composer-bar">${c.mode === 'schedule' ? `<input id="composeSchedule" type="datetime-local" style="width:210px" value="${esc(c.schedule)}" /><span class="hint">程序运行期间到点自动发布</span>` : ''}<button class="btn small" data-act="compose-schedule">${c.mode === 'schedule' ? '取消定时' : '定时发布'}</button><span class="count">${len} / 2000</span></div>
      <div class="modal-foot"><button class="btn" data-act="close-modal">取消</button><button class="btn primary" id="btnPublish" data-act="compose-publish" ${len === 0 && !c.images.length ? 'disabled' : ''}>${c.mode === 'schedule' ? '加入定时发布' : '发布到真实微博'}</button></div>`;
    const ta = $('#composeText');
    if (ta) ta.addEventListener('input', () => { c.text = ta.value; const cnt = card.querySelector('.count'); if (cnt) cnt.textContent = ta.value.length + ' / 2000'; const b = $('#btnPublish'); if (b) b.disabled = !ta.value.trim() && !c.images.length; });
  }
  async function publishCompose() {
    const c = S.composer;
    const text = (c.text || '').trim();
    if (!text && !c.images.length) return;
    if (c.mode === 'schedule') {
      const dt = $('#composeSchedule') ? $('#composeSchedule').value : '';
      if (!dt) { toast('请选择定时发布时间', 'error'); return; }
      const when = new Date(dt).getTime();
      if (!isFinite(when) || when <= Date.now()) { toast('定时时间需要晚于当前时间', 'error'); return; }
      S.scheduled.push({ at: when, text, images: c.images.slice(0), createdAt: Date.now() });
      saveJson(LS_SCHED, S.scheduled);
      closeModal();
      const u = userOf(S.me.id); renderView();
      toast('已加入本机定时发布：' + new Date(when).toLocaleString() + '（程序运行期间到点自动发）', 'success');
      return;
    }
    const btn = $('#btnPublish');
    if (btn) { btn.disabled = true; btn.textContent = '正在发布到微博服务器…'; }
    try {
      let st;
      if (c.images.length) st = await uploadStatus(text, c.images[0]);
      else st = await api('statuses/update', { method: 'POST', params: { status: text } });
      const p = parsePost(st, true) || { id: 'p' + Date.now(), authorId: S.me.id, createdAt: new Date().toISOString(), source: '桌面微博 · C++ 原生版', text, images: c.images.slice(0, 1), repost: null, repostCount: 0, commentCount: 0, likeCount: 0, liked: false, favorited: false };
      p.authorId = S.me.id;
      S.home.unshift(p); S.my.unshift(p);
      if (S.me) S.me.posts = (S.me.posts || 0) + 1;
      closeModal();
      S.route = 'home';
      renderView();
      toast('发布成功，已发布到真实微博' + (c.images.length > 1 ? '（只上传了第一张图）' : ''), 'success');
    } catch (e) {
      toast('发布失败：' + e.message, 'error');
      if (btn) { btn.disabled = false; btn.textContent = '发布到真实微博'; }
    }
  }
  function openRepost(id) {
    const p = findPost(id); if (!p) return;
    S.modal = { type: 'repost', post: p, text: '转发微博' };
    const layer = $('#modalLayer'); layer.classList.remove('hidden'); layer.innerHTML = '<div class="modal-card" id="modalCard"></div>';
    renderModal();
  }
  function renderRepostModal(card) {
    const m = S.modal, p = m.post, a = userOf(p.authorId);
    card.innerHTML = `<div class="modal-head"><div><h3>转发微博</h3><p>真实转发到微博服务器 · statuses/repost</p></div><button class="x" data-act="close-modal">×</button></div>
      <div class="modal-body"><div class="quote"><b>@${esc(a.name)}</b>：${esc((p.text || '').slice(0, 140))}</div><div class="fld" style="margin-top:12px">转发语<textarea id="repostText" rows="3">${esc(m.text)}</textarea></div></div>
      <div class="modal-foot"><button class="btn" data-act="close-modal">取消</button><button class="btn primary" data-act="repost-submit">转发到真实微博</button></div>`;
    const ta = $('#repostText'); if (ta) ta.addEventListener('input', () => { m.text = ta.value; });
  }
  async function submitRepost() {
    const m = S.modal; if (!m || m.type !== 'repost') return;
    const p = m.post; const text = (m.text || '').trim() || '转发微博';
    try {
      const st = await api('statuses/repost', { method: 'POST', params: { id: p.id, status: text, is_comment: 0 } });
      const np = parsePost(st, true) || { id: 'r' + Date.now(), authorId: S.me.id, createdAt: new Date().toISOString(), source: '桌面微博 · C++ 原生版', text, images: [], repost: { id: p.id, authorId: p.authorId, text: p.text || '', images: p.images.slice(0, 1), createdAt: p.createdAt }, repostCount: 0, commentCount: 0, likeCount: 0, liked: false, favorited: false };
      np.authorId = S.me.id;
      if (!np.repost) np.repost = { id: p.id, authorId: p.authorId, text: p.text || '', images: p.images.slice(0, 1), createdAt: p.createdAt };
      p.repostCount = (p.repostCount || 0) + 1;
      S.home.unshift(np); S.my.unshift(np);
      closeModal(); S.route = 'home'; renderView();
      toast('转发成功，已同步到真实微博', 'success');
    } catch (e) { toast('转发失败：' + e.message, 'error'); }
  }

  // ==================== 详情 & 评论 ====================
  async function openDetail(id, keepModal = false) {
    const post = findPost(id);
    if (!post) { toast('微博不存在或尚未加载', 'error'); return; }
    S.detailPostId = id; S.detailError = '';
    if (!keepModal) {
      S.detailDraft = ''; S.detailReplyTo = null; S.detailReplyCid = null;
      openModal({ type: 'detail', wide: true });
      try {
        const d = await api('comments/show', { params: { id, count: 50 } });
        const list = (d.comments || []).map(parseComment).filter((c) => c.id);
        S.comments[id] = list;
        if (d.total_number !== undefined) post.commentCount = Math.max(Number(d.total_number) || 0, list.length);
        S.detailError = '';
      } catch (e) { S.detailError = e.message; }
      renderModal();
    } else {
      try {
        const d = await api('comments/show', { params: { id, count: 50 } });
        S.comments[id] = (d.comments || []).map(parseComment).filter((c) => c.id);
      } catch (e) { S.detailError = e.message; }
      renderModal();
    }
  }
  function renderDetailModal(card) {
    if (!S.modal || S.modal.type !== 'detail') return;
    const post = findPost(S.detailPostId); if (!post) return;
    const list = S.comments[post.id] || [];
    const me = S.me;
    const commentsHtml = list.length ? list.map((c) => {
      const u = userOf(c.authorId); const mine = me && c.authorId === me.id;
      const isOther = me && c.authorId !== me.id;
      const replyLabel = c.replyTo ? ` 回复 @${esc(c.replyTo)}` : '';
      return `<div class="comment" data-comment-id="${esc(c.id)}">
        <img src="${esc(safeImg(u.avatar))}" onerror="this.src='../../assets/brand/bluebird.png'" />
        <div class="cm-mid"><div class="cm-line"><b>${esc(u.name)}</b>${c.authorId === post.authorId ? '<span class="pill brand">作者</span>' : ''}${c.isAi ? '<span class="pill green">AI</span>' : ''}<span class="hint">${replyLabel}</span></div>
        <div class="cm-text">${esc(c.text)}</div>
        <div class="cm-meta"><span>${esc(relTime(c.createdAt))}</span>${isOther ? `<button class="cm-act" data-act="reply-comment" data-cid="${esc(c.id)}" data-name="${esc(u.name)}">回复</button><button class="cm-act" data-act="ai-reply-comment" data-cid="${esc(c.id)}" data-name="${esc(u.name)}">✨ AI 回复</button>` : ''}</div></div>
      </div>`;
    }).join('') : emptyState('💬', '还没有评论', '来抢个沙发吧。');
    const replyLabel = S.detailReplyTo ? `回复 @${S.detailReplyTo}：` : '说点什么…（真实评论，Ctrl + Enter 发送）';
    card.innerHTML = `<div class="modal-head"><div><h3>微博详情</h3><p>真实微博数据 · comments/show / comments/create / comments/reply</p></div><button class="x" data-act="close-modal">×</button></div>
      <div class="modal-body">
        <div class="detail-post">${renderPostCard(post)}</div>
        <div class="comment-input"><textarea id="detailInput" placeholder="${esc(replyLabel)}">${esc(S.detailDraft)}</textarea><button class="btn primary" id="btnSendComment" data-act="send-comment">发送</button></div>
        <div class="section-title">评论 · ${list.length}${post.commentCount && post.commentCount > list.length ? '（共 ' + num(post.commentCount) + ' 条）' : ''}</div>
        ${S.detailError ? `<div class="status-box error-text">读取评论失败：${esc(S.detailError)}</div>` : ''}
        <div class="detail-comments">${commentsHtml}</div>
      </div>`;
    const ta = $('#detailInput');
    if (ta) {
      ta.addEventListener('input', () => { S.detailDraft = ta.value; });
      ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); sendComment(); } });
      if (S.detailDraft) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
    }
  }
  async function sendComment() {
    const post = findPost(S.detailPostId); if (!post) return;
    const text = (S.detailDraft || '').trim(); if (!text) return;
    const btn = $('#btnSendComment'); if (btn) btn.disabled = true;
    try {
      let resp;
      if (S.detailReplyCid) resp = await api('comments/reply', { method: 'POST', params: { cid: S.detailReplyCid, id: post.id, comment: text, without_mention: 0, comment_ori: 0 } });
      else resp = await api('comments/create', { method: 'POST', params: { id: post.id, comment: text, comment_ori: 0 } });
      const c = parseComment(resp);
      if (!c.id) c.id = 'c' + Date.now();
      c.authorId = S.me.id; c.user = S.me; c.text = c.text || text;
      if (S.detailReplyTo && !c.replyTo) c.replyTo = S.detailReplyTo;
      if (S.detailReplyCid && !c.replyCid) c.replyCid = S.detailReplyCid;
      (S.comments[post.id] || (S.comments[post.id] = [])).push(c);
      post.commentCount = (post.commentCount || 0) + 1;
      S.detailDraft = ''; S.detailReplyTo = null; S.detailReplyCid = null;
      renderModal();
      toast('评论成功，已发到真实微博', 'success');
    } catch (e) {
      toast('评论失败：' + e.message, 'error');
      if (btn) btn.disabled = false;
    }
  }
  async function aiReplyComment(cid, name, text) {
    const post = findPost(S.detailPostId); if (!post) return;
    if (!S.aiCfg.baseUrl || !S.aiCfg.model) { toast('请先到「AI 自动回复」配置大模型', 'error'); return; }
    try {
      toast('AI 正在生成回复草稿…');
      const prompt = `我的微博正文：${String(post.text || '').slice(0, 500)}\n网友 @${name} 的评论：${String(text || '').slice(0, 300)}\n请以博主身份回复这条评论，只输出回复内容本身。不要带 @${name}，不要加引号。`;
      const r = await aiChat({ baseUrl: S.aiCfg.baseUrl, apiKey: S.aiCfg.apiKey, model: S.aiCfg.model, systemPrompt: S.aiCfg.systemPrompt, prompt, maxChars: S.aiCfg.maxChars });
      S.detailReplyTo = name; S.detailReplyCid = cid; S.detailDraft = r.text;
      renderModal();
      const ta = $('#detailInput'); if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
      toast('AI 草稿已填入，可以改完再发送', 'success');
    } catch (e) { toast('AI 生成失败：' + e.message, 'error'); }
  }

  // ==================== 分组 / 搜索 / 按钮动作 ====================
  async function openGroup(id, name, silent = false) {
    S.activeGroupId = id; S.activeGroupName = name || ('分组 ' + id);
    S.groups = S.groups || [];
    S.route = 'following'; S.groupPosts = [];
    if (!silent) { renderView(); $('#content').innerHTML = skeleton(4); }
    try {
      const d = await api('friendships/groups/timeline', { params: { list_id: id, count: 30 } });
      S.groupPosts = (d.statuses || []).map((st) => parsePost(st, true)).filter(Boolean);
      renderView();
    } catch (firstErr) {
      const code = firstErr.code;
      if ([10014, 10023, 10025, 10026, 10029, 10032].includes(code)) {
        try {
          const mem = await api('friendships/groups/members', { params: { list_id: id, count: 100 } });
          const ids = new Set((mem.users || []).map((u) => 'wb_' + String(u.idstr || u.id)));
          (mem.users || []).forEach(parseUser);
          const d = await api('statuses/home_timeline', { params: { count: 100 } });
          S.groupPosts = (d.statuses || []).map((st) => parsePost(st, true)).filter((p) => p && ids.has(p.authorId));
          S.syncErrors = [`分组接口无高级权限（${firstErr.message}），已自动降级为关注流按分组成员过滤`];
          renderView();
          return;
        } catch (secondErr) {
          S.syncErrors = [];
          renderView();
          toast('分组时间线与成员接口都不可用：' + secondErr.message, 'error');
          return;
        }
      }
      renderView();
      toast('打开分组失败：' + firstErr.message, 'error');
    }
  }
  async function doSearch(q) {
    q = String(q || (S.searchQuery || '')).trim(); if (!q) return;
    S.searchQuery = q; S.route = 'search'; S.searchResults = []; S.searchError = '';
    const inp = $('#searchInput'); if (inp) inp.value = q;
    renderView(); $('#content').innerHTML = skeleton(4);
    try {
      const d = await api('search/statuses', { params: { q, count: 30 } });
      S.searchResults = (d.statuses || []).map((st) => parsePost(st, false)).filter(Boolean);
    } catch (e) { S.searchError = e.message; }
    renderView();
  }
  async function toggleLike(id) {
    const p = findPost(id); if (!p) return;
    try {
      await api(p.liked ? 'attitudes/destroy' : 'attitudes/create', { method: 'POST', params: { id } });
      p.liked = !p.liked; p.likeCount = Math.max(0, (p.likeCount || 0) + (p.liked ? 1 : -1));
      renderView(); if (S.modal && S.modal.type === 'detail') renderModal();
    } catch (e) { toast('赞操作失败：' + e.message, 'error'); }
  }
  async function toggleFavorite(id) {
    const p = findPost(id); if (!p) return;
    try {
      const target = !p.favorited;
      await api(target ? 'favorites/create' : 'favorites/destroy', { method: 'POST', params: { id } });
      p.favorited = target;
      if (target) { if (!S.favs.some((x) => x.id === p.id)) S.favs.unshift(Object.assign({}, p, { favorited: true })); }
      else S.favs = S.favs.filter((x) => x.id !== p.id);
      renderView(); if (S.modal && S.modal.type === 'detail') renderModal();
      toast(target ? '已收藏到微博收藏夹' : '已取消收藏', 'success');
    } catch (e) { toast('收藏操作失败：' + e.message, 'error'); }
  }
  function toggleLater(id) {
    const p = findPost(id); if (!p) return;
    const i = S.later.findIndex((x) => x.id === id);
    if (i >= 0) { S.later.splice(i, 1); p.later = false; toast('已移出稍后再看'); }
    else { p.later = true; S.later.unshift(Object.assign({}, p, { later: true })); toast('已加入稍后再看（仅本机）'); }
    saveJson(LS_LATER, S.later); renderView();
  }
  async function deletePost(id) {
    const p = findPost(id); if (!p) return;
    if (!S.me || p.authorId !== S.me.id) { toast('只能删除自己发的微博', 'error'); return; }
    if (!confirm('从微博服务器删除这条微博？删除后不可恢复。')) return;
    try {
      await api('statuses/destroy', { method: 'POST', params: { id } });
      for (const key of ['home', 'my', 'hot', 'favs', 'groupPosts', 'searchResults', 'later']) S[key] = S[key].filter((x) => x.id !== id);
      delete S.comments[id];
      if (S.me && S.me.posts > 0) S.me.posts--;
      if (S.modal) closeModal();
      renderView(); toast('微博已从微博服务器删除', 'success');
    } catch (e) { toast('删除失败：' + e.message, 'error'); }
  }

  // ==================== 定时发布（本机） ====================
  async function checkScheduled() {
    if (!S.auth || !S.scheduled.length) return;
    const now = Date.now();
    const due = S.scheduled.filter((x) => x.at <= now);
    if (!due.length) return;
    for (const item of due) {
      try {
        const st = item.images && item.images.length ? await uploadStatus(item.text, item.images[0]) : await api('statuses/update', { method: 'POST', params: { status: item.text } });
        const p = parsePost(st, true); if (p) { p.authorId = S.me.id; S.home.unshift(p); S.my.unshift(p); }
        S.scheduled = S.scheduled.filter((x) => x !== item);
        toast('定时微博已发布到真实微博', 'success'); renderView();
      } catch (e) { toast('定时发布失败：' + e.message, 'error'); }
    }
    saveJson(LS_SCHED, S.scheduled);
  }

  // ==================== 全局事件 ====================
  function bindEvents() {
    document.addEventListener('click', async (e) => {
      const el = e.target.closest('[data-act]');
      if (!el) return;
      const act = el.dataset.act;
      const id = el.dataset.id || '';
      try {
        if (act === 'nav') { S.route = el.dataset.route; if (S.route !== 'following') { S.activeGroupId = null; } if (S.route === 'messages') loadMessages().then(() => renderView()); if (S.route === 'settings' || S.route === 'ai' || S.route === 'favorites') renderView(); else renderView(); window.scrollTo(0, 0); }
        else if (act === 'theme') applyTheme(el.dataset.theme);
        else if (act === 'refresh') await refreshCurrent();
        else if (act === 'open-login') { S.loginReturn = S.auth != null; const wasAuth = !!S.auth; if (wasAuth) { S.authBackup = S.auth; } showLogin(); }
        else if (act === 'logout') { if (confirm('退出当前真实微博账号？')) logoutLive(); }
        else if (act === 'compose') openCompose();
        else if (act === 'close-modal') closeModal();
        else if (act === 'open-detail') { e.stopPropagation(); await openDetail(id); }
        else if (act === 'delete-post') { e.stopPropagation(); await deletePost(id); }
        else if (act === 'like') { e.stopPropagation(); await toggleLike(id); }
        else if (act === 'favorite') { e.stopPropagation(); await toggleFavorite(id); }
        else if (act === 'toggle-later') { e.stopPropagation(); toggleLater(id); }
        else if (act === 'repost') { e.stopPropagation(); openRepost(id); }
        else if (act === 'repost-submit') await submitRepost();
        else if (act === 'send-comment') await sendComment();
        else if (act === 'reply-comment') { S.detailReplyTo = el.dataset.name || ''; S.detailReplyCid = el.dataset.cid || null; renderModal(); const ta = $('#detailInput'); if (ta) { ta.placeholder = `回复 @${S.detailReplyTo}：`; ta.focus(); } }
        else if (act === 'ai-reply-comment') await aiReplyComment(el.dataset.cid, el.dataset.name || '', (S.comments[S.detailPostId] || []).find((c) => c.id === el.dataset.cid)?.text || '');
        else if (act === 'lightbox') { const u = el.dataset.url; if (u) { const lb = document.createElement('div'); lb.className = 'lightbox'; lb.innerHTML = `<img src="${esc(u)}" />`; lb.addEventListener('click', () => lb.remove()); document.body.appendChild(lb); } }
        else if (act === 'following-back') { S.activeGroupId = null; S.groupPosts = []; renderView(); }
        else if (act === 'open-group') await openGroup(id, el.dataset.name || '');
        else if (act === 'msg-tab') { S.messagesTab = el.dataset.tab; renderView(); }
        else if (act === 'open-msg') { const n = S.notifications.find((x) => x.id === id); if (n) { n.read = true; if (n.postId && findPost(n.postId)) await openDetail(n.postId); else toast('该通知对应的微博不在当前缓存中，正在刷新后重试…', 'info'); } }
        else if (act === 'fav-tab') { S.favTab = el.dataset.tab; renderView(); }
        else if (act === 'search-topic') { S.route = 'search'; await doSearch(el.dataset.q); }
        else if (act === 'retry-search') await doSearch(S.searchQuery);
        else if (act === 'open-weibo') await call('openUrl', { url: 'https://weibo.com' });
        else if (act === 'open-github') await call('openUrl', { url: 'https://github.com/masterwgj/desktop-weibo' });
        else if (act === 'compose-pick') { const r = await call('pickImages', {}); const paths = (r.ok && r.body && r.body.paths) || []; for (const p of paths) { if (S.composer.images.length >= 9) { toast('最多只能添加 9 张图片'); break; } S.composer.images.push(p); } renderModal(); }
        else if (act === 'compose-remove-img') { S.composer.images.splice(Number(el.dataset.i) || 0, 1); renderModal(); }
        else if (act === 'compose-schedule') { S.composer.mode = S.composer.mode === 'schedule' ? 'now' : 'schedule'; renderModal(); }
        else if (act === 'compose-publish') await publishCompose();
        else if (act === 'ai-preset') { const b = $('#aiBase'), m = $('#aiModel'); if (b) b.value = el.dataset.base || ''; if (m) m.value = el.dataset.model || ''; toast('已填入预设，点「保存配置」生效', 'info'); }
        else if (act === 'ai-save') { Object.assign(S.aiCfg, readAiForm()); saveAi(); renderView(); toast('AI 配置已保存', 'success'); }
        else if (act === 'ai-test') {
          const vals = Object.assign({}, S.aiCfg, readAiForm()); const st = $('#aiTestStatus');
          if (st) st.textContent = '正在请求大模型…';
          try { const r = await aiChat({ baseUrl: vals.baseUrl, apiKey: vals.apiKey, model: vals.model, systemPrompt: vals.systemPrompt, prompt: '请只回复：连接测试成功', maxChars: 30 }); if (st) st.textContent = '✓ 连接成功：' + r.text; }
          catch (err) { if (st) st.textContent = '✗ ' + err.message; }
        }
        else if (act === 'ai-toggle') { S.aiCfg.autoReply = !S.aiCfg.autoReply; saveAi(); renderView(); toast(S.aiCfg.autoReply ? '已开启 AI 自动回复（真实评论）' : '已关闭 AI 自动回复', 'info'); }
        else if (act === 'ai-scan') { await runAiScan(true); }
        else if (act === 'ai-clear-history') { S.aiCfg.repliedCids = []; saveAi(); renderView(); toast('已清空本机已回复记录（已回复的评论仍会通过 reply_comment 识别）', 'info'); }
      } catch (err) { toast(err.message || String(err), 'error'); }
    });

    $('#btnSearch').addEventListener('click', () => doSearch($('#searchInput').value));
    $('#searchInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') doSearch($('#searchInput').value); });
    $('#btnRefresh').addEventListener('click', refreshCurrent);
    $('#btnCompose').addEventListener('click', () => openCompose());
    $('#btnOpenAuth').addEventListener('click', async () => {
      const key = $('#liKey').value.trim(); const redirect = $('#liRedirect').value.trim() || 'https://api.weibo.com/oauth2/default.html';
      if (!key) { setLoginStatus('请先填写 App Key'); return; }
      const url = `${S.authorizeUrl}?client_id=${encodeURIComponent(key)}&redirect_uri=${encodeURIComponent(redirect)}&response_type=code&display=page`;
      await call('openUrl', { url });
      setLoginStatus('已打开浏览器：登录并点「授权」后，把跳转地址栏整段复制到下面。', 'info');
    });
    $('#btnCodeLogin').addEventListener('click', loginWithCode);
    $('#btnTokenLogin').addEventListener('click', loginViaInputToken);
    $('#loginSlots').addEventListener('click', (e) => {
      const slot = e.target.closest('.lslot'); if (!slot) return;
      if (slot.dataset.slot === '0' && S.auth) { /* 已保存真实账号 */ }
      else toast('五个快捷登录位保留自 2013 旧版；真实微博请使用上方 OAuth 2.0 或 Access Token 登录。', 'info');
    });
    const backBtn = $('#btnLoginBack');
    if (backBtn) backBtn.addEventListener('click', () => { if (S.auth && S.me) { hideLogin(); renderAll(); } });
    $('#modalLayer').addEventListener('click', (e) => { if (e.target.id === 'modalLayer') closeModal(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.modal) closeModal(); });
    // 图片加载失败自动隐藏
    document.addEventListener('error', (e) => { if (e.target && e.target.tagName === 'IMG' && e.target.closest('.post-imgs')) e.target.style.display = 'none'; }, true);
  }

  // ==================== 启动 ====================
  async function init() {
    const qp = new URLSearchParams(location.search);
    S.startPage = qp.get('page') || '';
    if (qp.get('theme')) S.theme = qp.get('theme');
    applyTheme(S.theme);
    bindEvents();
    try {
      const envResp = await call('appEnv', {});
      S.env = envResp.body || {};
      const e = S.env.env || {};
      if (e.WB_API_BASE) S.endpoint = e.WB_API_BASE.replace(/\/+$/, '') + '/';
      if (e.WB_OAUTH_AUTHORIZE_URL) S.authorizeUrl = e.WB_OAUTH_AUTHORIZE_URL;
      if (e.WB_OAUTH_TOKEN_URL) S.tokenUrl = e.WB_OAUTH_TOKEN_URL;
      if (e.WB_MOCK_AI_BASE) {
        S.aiCfg.baseUrl = e.WB_MOCK_AI_BASE; S.aiCfg.apiKey = e.WB_MOCK_AI_KEY || 'test-key'; S.aiCfg.model = e.WB_MOCK_AI_MODEL || 'mock-model'; S.aiCfg.autoReply = true; S.aiCfg.intervalSec = 10; saveAi();
      }
      // 自动化测试入口：env WB_MOCK_TOKEN 提供临时 token（正式运行不会设置）
      if (e.WB_MOCK_TOKEN) {
        try { await loginWithToken(e.WB_MOCK_TOKEN, { silent: true }); await runEnvTest(); await applyStartPage(); return; } catch (err) { console.error('mock token login failed', err); }
      }
      const saved = loadJson(LS_AUTH, null);
      if (saved && saved.token) {
        S.auth = saved;
        try {
          const uidRes = await api('account/get_uid', {});
          const uid = String(uidRes.uid || saved.uid || '');
          const u = parseUser(await api('users/show', { params: { uid } }));
          S.auth.uid = uid; S.auth.name = u.name; S.auth.avatar = u.avatar; S.me = u; u.followed = true; saveAuth();
          hideLogin();
          await loadAll();
          await runEnvTest();
          await applyStartPage();
          return;
        } catch (err) { S.auth = null; saveAuth(); }
      }
      showLogin();
    } catch (err) {
      document.body.innerHTML = `<div style="padding:40px;color:#fff;background:#b3261e;height:100vh;font-family:sans-serif"><h2>桌面微博 C++ 版启动失败</h2><pre style="white-space:pre-wrap">${esc(err.stack || err.message || String(err))}</pre></div>`;
    }
  }

  async function runEnvTest() {
    const raw = (S.env.env || {}).WB_TEST_ACTIONS;
    if (!raw) return;
    const origConfirm = window.confirm;
    window.confirm = () => true;
    const prevAuto = S.aiCfg.autoReply;
    S.aiCfg.autoReply = false;
    S.aiLog = ['环境测试动作开始'];
    try {
      const actions = JSON.parse(raw);
      for (const act of actions) {
        try {
          if (act === 'publish') {
            S.composer = { text: '来自 C++ 客户端的测试微博（mock）', images: [], schedule: '', mode: 'now' };
            await publishCompose();
          } else if (act.startsWith('upload:')) {
            const filePath = act.slice(7);
            const st = await uploadStatus('来自 C++ 客户端的上传测试图（mock）', filePath);
            const p = parsePost(st, true); if (p) { p.authorId = S.me.id; S.home.unshift(p); S.my.unshift(p); S.aiLog.push('upload ok id=' + p.id + ' images=' + p.images.length); }
          } else if (act.startsWith('like:')) {
            await toggleLike(act.slice(5));
          } else if (act.startsWith('fav:')) {
            await toggleFavorite(act.slice(4));
          } else if (act.startsWith('comment:')) {
            const rest = act.slice(8); const i = rest.indexOf(':'); const pid = rest.slice(0, i); const text = rest.slice(i + 1);
            await openDetail(pid); S.detailReplyTo = null; S.detailReplyCid = null; S.detailDraft = text; await sendComment(); closeModal();
          } else if (act.startsWith('repost:')) {
            openRepost(act.slice(7)); if (S.modal) { S.modal.text = '转发测试（来自 C++ 客户端 mock）'; await submitRepost(); }
          } else if (act.startsWith('search:')) {
            await doSearch(act.slice(7));
          } else if (act === 'delete-test') {
            const targets = S.my.filter((p) => p.text && (p.text.includes('来自 C++ 客户端') || p.text.includes('来自C++客户端')));
            for (const t of targets) await deletePost(t.id);
          }
        } catch (e) { S.aiLog.push('测试动作失败 ' + act + '：' + e.message); }
      }
      S.aiCfg.lastScanAt = Date.now();
      S.aiCfg.autoReply = prevAuto; saveAi();
      S.route = 'home'; renderView();
    } catch (e) { S.aiLog.push('测试脚本异常：' + e.message); }
    window.confirm = origConfirm;
  }

  async function applyStartPage() {
    const pg = S.startPage; if (!pg) return;
    const idx = pg.indexOf(':'); const route = idx >= 0 ? pg.slice(0, idx) : pg; const arg = idx >= 0 ? pg.slice(idx + 1) : '';
    if (route === 'compose') { S.route = 'home'; renderView(); openCompose(arg || ''); }
    else if (route === 'detail') { S.route = 'home'; renderView(); await openDetail(arg || '10006'); }
    else if (route === 'following' && arg) { S.route = 'following'; await openGroup(arg, (S.groups.find((g) => g.id === arg) || {}).name || ('分组 ' + arg)); }
    else if (route === 'login') { showLogin(); }
    else if (['home', 'following', 'hot', 'messages', 'profile', 'favorites', 'ai', 'settings'].includes(route)) { S.route = route; renderView(); if (route === 'ai' && S.env.env && S.env.env.WB_TEST_ACTIONS) { const c = $('#content'); if (c) c.scrollTop = c.scrollHeight; } }
  }

  // 定时发布 + AI 自动回复轮询
  setInterval(() => { checkScheduled().catch(() => {}); }, 12000);
  setInterval(() => {
    if (!S.auth || !S.aiCfg.autoReply || !aiConfigured() || S.aiRunning || !S.me) return;
    const interval = Math.max(10, Number(S.aiCfg.intervalSec) || 20) * 1000;
    if (Date.now() - Number(S.aiCfg.lastScanAt || 0) < interval) return;
    if (document.hidden) return;
    runAiScan(false).catch(() => {});
  }, 6000);
  setTimeout(() => {
    // 启动后延迟 1.5 秒执行一次自动扫描（自动化测试 AI 也走这里）
    if (S.auth && S.aiCfg.autoReply && aiConfigured() && S.me) runAiScan(false).catch(() => {});
  }, 1500);

  init();
})();