#!/usr/bin/env node
// 本地 mock：模拟微博开放平台 v2 API + OAuth2 + OpenAI 兼容 /v1/chat/completions
// 仅用于自动化验收“真实接入逻辑”（通过环境变量覆盖 API 基址），不向真实微博发送任何测试内容。
// 用法：node scripts/mock-weibo-server.mjs [port]
import http from 'node:http';
import zlib from 'node:zlib';

const PORT = Number(process.argv[2] || process.env.MOCK_PORT || 8899);
const TOKEN = 'MOCK_ACCESS_TOKEN';
const requests = [];

// ---------- 迷你 PNG 生成 ----------
function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function makePng(w, h, c1, c2, label) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const row = y * (w * 3 + 1); raw[row] = 0;
    for (let x = 0; x < w; x++) {
      const t = (x + y) / (w + h);
      let r = Math.round(c1[0] + (c2[0] - c1[0]) * t);
      let g = Math.round(c1[1] + (c2[1] - c1[1]) * t);
      let b = Math.round(c1[2] + (c2[2] - c1[2]) * t);
      const cx = Math.floor(w * 0.5), cy = Math.floor(h * 0.5), rad = Math.min(w, h) * 0.24;
      const d = Math.hypot(x - cx, y - cy);
      if (label && d < rad) {
        if (y < cy - rad * 0.15) { r = 255; g = 255; b = 255; }
        else if (d < rad * 0.35) { r = 20; g = 30; b = 45; }
      }
      const o = row + 1 + x * 3; raw[o] = r; raw[o + 1] = g; raw[o + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}
const imgCache = new Map();
function img(name) {
  if (imgCache.has(name)) return imgCache.get(name);
  const palettes = {
    me: [[255, 140, 40], [214, 78, 12]], tech: [[45, 120, 220], [20, 60, 140]], gz: [[40, 170, 120], [12, 105, 80]],
    hot1: [[230, 70, 100], [140, 30, 80]], hot2: [[120, 90, 220], [55, 40, 140]], hot3: [[240, 180, 60], [200, 110, 20]],
    p1: [[255, 150, 70], [200, 80, 40]], p2: [[70, 170, 220], [30, 90, 170]], p3: [[90, 190, 120], [30, 120, 80]],
    p4: [[170, 120, 230], [100, 60, 160]], p5: [[240, 120, 160], [170, 60, 100]], p6: [[250, 190, 70], [180, 120, 20]],
    p7: [[80, 200, 200], [30, 130, 140]], p8: [[230, 100, 60], [150, 50, 30]], p9: [[130, 170, 90], [70, 100, 40]],
  };
  const c = palettes[name.replace(/\.png$/, '')] || palettes.hot1;
  const isAv = name.startsWith('av_');
  const buf = makePng(isAv ? 96 : 320, isAv ? 96 : 320, c[0], c[1], isAv);
  imgCache.set(name, buf);
  return buf;
}
const dataCache = new Map();
function dataImg(name) {
  if (!dataCache.has(name)) dataCache.set(name, 'data:image/png;base64,' + img(name).toString('base64'));
  return dataCache.get(name);
}

// ---------- 数据 ----------
function mkUser(id, name, opts = {}) {
  return {
    id, idstr: String(id), screen_name: name, domain: opts.domain || ('u' + id), location: opts.location || '广东 广州',
    description: opts.bio || '微博用户', avatar_hd: dataImg('av_' + id), avatar_large: dataImg('av_' + id),
    profile_image_url: dataImg('av_' + id), verified: !!opts.verified, verified_type: opts.verified ? 0 : -1,
    verified_reason: opts.verified ? '知名科技博主' : '', followers_count: opts.followers || 860, friends_count: opts.friends || 120,
    statuses_count: opts.posts || 40, followed: opts.followed !== false, gender: 'm',
  };
}
const users = {
  1001: mkUser(1001, '文少', { domain: 'wenshao', verified: true, followers: 12800, friends: 320, posts: 6, bio: '写过 2013 版桌面微博的程序员，现在用 C++ / C# 重写它。', followed: true }),
  2001: mkUser(2001, '科技美学君', { domain: 'kejimeixue', verified: true, followers: 520000, bio: '数码测评 / 独立开发观察', followed: true }),
  2002: mkUser(2002, '广州吃喝玩乐', { domain: 'gzfun', verified: true, followers: 310000, bio: '广州本地生活攻略', followed: true }),
  3001: mkUser(3001, '路人甲', { followed: false }),
  3002: mkUser(3002, '微博小助手', { followed: false, verified: true }),
  3003: mkUser(3003, '咖啡研究所', { followed: false, verified: true }),
};
const AV = (u) => dataImg('av_' + u);
const PIC = (n) => dataImg('p' + n);
const now = Date.now();
let statusSeq = 40000, commentSeq = 60000;
function mkStatus(id, uid, text, opts = {}) {
  const pics = (opts.pics || []).map((n, i) => ({
    pid: `pid${id}_${i}`,
    large: { url: dataImg('p' + n) },
    bmiddle: { url: dataImg('p' + n) },
    thumbnail: { url: dataImg('p' + n) },
  }));
  return {
    id, idstr: String(id), created_at: new Date(opts.ts || (now - (opts.mins || 30) * 60000)).toUTCString(),
    text: opts.rawText || text, text_raw: text, source: '微博 weibo.com', user: users[uid] || users[3001],
    reposts_count: opts.reposts || 0, comments_count: 0, attitudes_count: opts.likes || 0, pic_infos: pics.length ? Object.fromEntries(pics.map((p) => [p.pid, p])) : undefined,
    retweeted_status: opts.repost || undefined,
  };
}
const statuses = new Map();
const addStatus = (s) => { statuses.set(String(s.id), s); return s; };
addStatus(mkStatus(10006, 1001, '新买的咖啡豆到了，手冲真香。周末的快乐就是这么简单 #咖啡#', { mins: 12, pics: [1, 2], likes: 8 }));
addStatus(mkStatus(10005, 1001, '今天在写 C# 版微博客户端，内嵌的 AI 自动回复挺好用的，现在 C++ 版也跟上了。', { mins: 60, pics: [3], likes: 15 }));
addStatus(mkStatus(10004, 1001, '测试一下九宫格图片展示，C++ 版用 WebView2 渲染现代界面 #九张图#', { mins: 180, pics: [1, 2, 3, 4, 5, 6, 7, 8, 9], likes: 21 }));
addStatus(mkStatus(10003, 1001, '九张图记录今天的早茶：虾饺、凤爪、肠粉、流沙包……#广州早茶#', { mins: 300, pics: [6, 8, 9], likes: 33 }));
addStatus(mkStatus(10002, 1001, '周末去珠江边夜跑，广州的晚风真舒服。#珠江夜跑#', { mins: 600, pics: [2], likes: 12 }));
addStatus(mkStatus(10001, 1001, '用 C++ 和 C# 重写了 2013 年的桌面微博客户端，蓝鸟图标、水滴背景和 copyrihtt:wenguangjie 都留着。求轻喷～ #独立开发#', { mins: 1500, pics: [7], likes: 46, reposts: 3 }));
addStatus(mkStatus(20001, 2001, '新到的降噪耳机开箱，九张图看细节 #科技数码#', { mins: 25, pics: [4, 5, 1, 2, 8], likes: 88, reposts: 6 }));
addStatus(mkStatus(20002, 2002, '广州这周降温，早茶店排队的人少了一半，今天去喝早茶真舒服', { mins: 45, pics: [9, 6], likes: 54 }));
addStatus(mkStatus(20003, 2001, '开源项目 star 破千，感谢大家支持，周末继续写代码 #独立开发#', { mins: 240, pics: [], likes: 120, reposts: 9 }));
addStatus(mkStatus(20004, 2002, '珠江夜跑路线推荐：海心沙到广州塔，一路灯光都很美 #珠江夜跑#', { mins: 360, pics: [2], likes: 64, reposts: 4 }));
addStatus(mkStatus(30001, 3001, '今天天气不错，出门走走。', { mins: 5, pics: [3], likes: 2 }));
addStatus(mkStatus(30002, 3002, '微博开放平台接口文档更新了，开发者们可以关注一下。', { mins: 18, pics: [], likes: 10 }));
addStatus(mkStatus(30003, 3003, '手冲咖啡水温 92 度最合适？大家怎么看 #咖啡#', { mins: 35, pics: [1], likes: 23, reposts: 2 }));
addStatus(mkStatus(30004, 3001, '转发一下抽奖，万一中了呢。', { mins: 90, pics: [], likes: 5 }));

// 一条带转发内容的微博
const rpBase = statuses.get('20003');
statuses.set('20005', mkStatus(20005, 2002, '转发支持一下老朋友的项目！', { mins: 15, reposts: 2, likes: 30, repost: rpBase }));
users[2001].followers_count = 520000;

// 评论：id -> {id, idstr, text, text_raw, created_at, user, status_id, reply_comment?}
const comments = new Map();
function addComment(cid, uid, sid, text, replyTo) {
  const c = { id: cid, idstr: String(cid), text: text, text_raw: text, created_at: new Date(now - (commentSeq % 50) * 60000).toUTCString(), user: users[uid], status_id: String(sid), like_counts: 0 };
  if (replyTo) c.reply_comment = { id: replyTo.cid, idstr: String(replyTo.cid), user: users[replyTo.uid] };
  comments.set(String(cid), c); commentSeq++;
  return c;
}
addComment(50001, 2001, 10006, '看着不错，什么牌子？');
addComment(50002, 2002, 10006, '求链接！周末也想去买一包');
addComment(50003, 3001, 10005, 'C# 和 C++ 哪个更难？');
addComment(50010, 2001, 10001, '蓝鸟图标真有年代感！');
addComment(50012, 1001, 10001, '哈哈，当年自己画的，一直没舍得换', { cid: 50010, uid: 2001 });
addComment(50011, 3001, 10002, '珠江夜跑路线求分享');
addComment(50013, 2002, 10004, '九宫格很整齐！');
addComment(50014, 3002, 30003, '我一般 90 度');

function recount() {
  for (const s of statuses.values()) {
    let n = 0; for (const c of comments.values()) if (c.status_id === String(s.id)) n++;
    s.comments_count = n;
  }
}
recount();

const groups = [
  { idstr: '1', id: 1, name: '科技数码', user_count: 1, description: '数码与独立开发' },
  { idstr: '2', id: 2, name: '广州同城', user_count: 1, description: '广州本地博主（此分组 timeline 模拟 10014 权限不足，用于测试降级）' },
  { idstr: '3', id: 3, name: '老同事', user_count: 0, description: '暂时没有成员' },
];
const groupMembers = { '1': [2001], '2': [2002], '3': [] };
let favorites = new Set(['10002']);
const likes = new Set();

// ---------- 工具 ----------
function send(res, code, obj, type = 'application/json; charset=utf-8') {
  const body = Buffer.isBuffer(obj) ? obj : Buffer.from(typeof obj === 'string' ? obj : JSON.stringify(obj), 'utf8');
  res.writeHead(code, { 'Content-Type': type, 'Content-Length': body.length, 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' });
  res.end(body);
}
function err(res, code, msg, http = 200) { send(res, http, { error: msg, error_code: code, request: '/2/mock' }); }
function readBody(req) {
  return new Promise((resolve) => { const chunks = []; req.on('data', (c) => chunks.push(c)); req.on('end', () => resolve(Buffer.concat(chunks))); });
}
function parseParams(url, rawBuf) {
  const u = new URL(url, `http://127.0.0.1:${PORT}`);
  const p = Object.fromEntries(u.searchParams.entries());
  const ct = String(rawBuf || '');
  if (ct && !ct.startsWith('--')) {
    try { const j = new URLSearchParams(ct.toString('utf8')); for (const [k, v] of j.entries()) p[k] = v; } catch { /* ignore */ }
  }
  return { path: u.pathname, p, url: u };
}
function parseMultipart(raw, contentType) {
  const m = /boundary=([^;]+)/i.exec(contentType || ''); if (!m) return {};
  const b = '--' + m[1].trim().replace(/^"|"$/g, '');
  const out = {};
  for (const part of raw.toString('latin1').split(b)) {
    const idx = part.indexOf('\r\n\r\n'); if (idx < 0) continue;
    const head = part.slice(0, idx); const nm = /name="([^"]+)"/.exec(head); if (!nm) continue;
    if (/filename=/i.test(head)) continue;
    let val = part.slice(idx + 4).replace(/\r\n$/, '').replace(/^\r\n/, '');
    out[nm[1]] = Buffer.from(val, 'latin1').toString('utf8');
  }
  return out;
}
function userJson(u) { return u; }
function statusJson(s) { return s; }
function commentJson(c) { return c; }

// ---------- 处理 ----------
const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' }); res.end(); return; }
  const raw = await readBody(req);
  const urlObj = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const path = urlObj.pathname;

  // 图片
  if (path.startsWith('/img/')) return send(res, 200, img(path.slice(5)), 'image/png');

  // 测试控制
  if (path === '/__requests') return send(res, 200, { requests });
  if (path === '/__reset') { requests.length = 0; return send(res, 200, { ok: true }); }
  if (path === '/__state') {
    return send(res, 200, { statuses: [...statuses.values()].map((s) => ({ id: s.idstr, user: s.user.screen_name, text: s.text_raw })), comments: [...comments.values()].map((c) => ({ id: c.idstr, status_id: c.status_id, user: c.user.screen_name, text: c.text_raw, reply_to: c.reply_comment && c.reply_comment.idstr })), favorites: [...favorites], likes: [...likes] });
  }

  requests.push({ method: req.method, path, query: Object.fromEntries(urlObj.searchParams.entries()) });

  // OAuth 授权页（给用户手动授权测试用）
  if (path === '/oauth2/authorize') {
    const redirect = urlObj.searchParams.get('redirect_uri') || 'https://api.weibo.com/oauth2/default.html';
    send(res, 200, `<!doctype html><meta charset="utf-8"><title>微博模拟授权</title><body style="font-family:sans-serif;padding:40px"><h2>微博开放平台 · 本地模拟授权（仅 mock）</h2><p>redirect_uri: ${redirect}</p><a style="display:inline-block;padding:10px 20px;background:#ff7a1a;color:#fff;text-decoration:none;border-radius:8px" href="${redirect}?code=MOCK_CODE">授权并返回 code</a></body>`, 'text/html; charset=utf-8');
    return;
  }
  // OAuth token
  if (path === '/oauth2/access_token') {
    const p = Object.fromEntries(new URLSearchParams(raw.toString('utf8')).entries());
    requests[requests.length - 1].params = { client_id: p.client_id, grant_type: p.grant_type, code: p.code };
    if (p.client_id !== 'MOCK_APP_KEY' && process.env.MOCK_STRICT_OAUTH === '1') return err(res, 21324, 'invalid client_id');
    if (p.client_id === 'BAD_KEY') return err(res, 21324, 'invalid client');
    if (p.grant_type === 'authorization_code' && p.code && p.code !== 'BAD_CODE') return send(res, 200, { access_token: TOKEN, remind_in: '3600', expires_in: 3600, uid: '1001' });
    if (p.grant_type === 'password' || p.grant_type === 'client_credentials') return send(res, 200, { access_token: TOKEN, expires_in: 3600, uid: '1001' });
    return err(res, 21325, 'invalid grant');
  }
  // OpenAI 兼容
  if (path === '/v1/chat/completions' && req.method === 'POST') {
    requests[requests.length - 1].params = { auth: req.headers.authorization || '', model: (() => { try { return JSON.parse(raw.toString('utf8')).model; } catch { return ''; } })() };
    if (req.headers.authorization !== 'Bearer test-key') return send(res, 401, { error: { message: 'Incorrect API key provided' } });
    let body = {}; try { body = JSON.parse(raw.toString('utf8')); } catch { /* ignore */ }
    const userMsg = (body.messages || []).filter((m) => m.role === 'user').map((m) => m.content).join('\n');
    let reply = '谢谢你的评论，看到很开心～';
    if (userMsg.includes('连接测试')) reply = '连接测试成功';
    else {
      const m = userMsg.match(/评论：([^\n]+)/);
      if (m && m[1].includes('什么牌子')) reply = '是云南的日晒耶加雪菲，回头我再写篇手冲笔记～';
      else if (m && m[1].includes('求链接')) reply = '我找一下购买记录，晚点私信你～';
      else if (m && m[1].includes('C# 和 C++')) reply = '各有各的难，C++ 管内存更费心，C# 写界面更顺手。';
      else if (m && m[1].includes('年代感')) reply = '哈哈，当年自己画的蓝鸟，一直没舍得换。';
    }
    return send(res, 200, { id: 'chatcmpl-mock', object: 'chat.completion', model: body.model || 'mock-model', choices: [{ index: 0, message: { role: 'assistant', content: reply }, finish_reason: 'stop' }], usage: { prompt_tokens: 20, completion_tokens: 20, total_tokens: 40 } });
  }

  // ---- 微博 API（/2/xxx.json）----
  if (path.startsWith('/2/')) {
    const { p } = parseParams(req.url, raw);
    const ctHeader = String(req.headers['content-type'] || '');
    if (ctHeader.startsWith('multipart/form-data')) {
      const mp = parseMultipart(raw, ctHeader);
      if (mp.access_token) p.access_token = mp.access_token;
      if (mp.status !== undefined) p.status = mp.status;
    }
    const ep = path.slice(3).replace(/\.json$/, '');
    const token = p.access_token || (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (token !== TOKEN) return err(res, 21327, 'expired_token');
    const uidOfToken = '1001';

    switch (ep) {
      case 'account/get_uid': return send(res, 200, { uid: Number(uidOfToken) });
      case 'users/show': {
        const u = users[Number(p.uid) || 1001];
        if (!u) return err(res, 20003, 'user does not exist');
        return send(res, 200, userJson(u));
      }
      case 'statuses/home_timeline': {
        const ids = ['10006', '20005', '20001', '20002', '20003', '10005', '20004', '10004', '10003', '10002', '10001'];
        const list = ids.map((i) => statuses.get(i)).filter(Boolean);
        return send(res, 200, { statuses: list, total_number: list.length, since_id: 0, max_id: 0, hasvisible: true, previous_cursor: 0, next_cursor: 0 });
      }
      case 'statuses/user_timeline': {
        const uid = String(p.uid || uidOfToken);
        const list = [...statuses.values()].filter((s) => s.user.idstr === uid).sort((a, b) => b.id - a.id);
        return send(res, 200, { statuses: list, total_number: list.length });
      }
      case 'statuses/public_timeline': {
        const list = [...statuses.values()].filter((s) => ['3001', '3002', '3003'].includes(s.user.idstr)).sort((a, b) => b.id - a.id);
        return send(res, 200, { statuses: list, total_number: list.length });
      }
      case 'statuses/mentions': {
        return send(res, 200, { statuses: [], total_number: 0 });
      }
      case 'statuses/update': {
        const text = p.status || '';
        if (!text.trim()) return err(res, 10008, 'status is empty');
        const s = mkStatus(statusSeq++, 1001, text, { mins: 0, pics: [] });
        s.created_at = new Date().toUTCString(); addStatus(s); recount();
        return send(res, 200, statusJson(s));
      }
      case 'statuses/upload': {
        const text = p.status || '';
        if (!text.trim()) return err(res, 10008, 'status is empty');
        const s = mkStatus(statusSeq++, 1001, text, { mins: 0, pics: [1] }); s.created_at = new Date().toUTCString(); addStatus(s); recount();
        return send(res, 200, statusJson(s));
      }
      case 'statuses/repost': {
        const src = statuses.get(String(p.id));
        if (!src) return err(res, 20101, 'status does not exist');
        const s = mkStatus(statusSeq++, 1001, p.status || '转发微博', { mins: 0, pics: [], repost: src }); s.created_at = new Date().toUTCString(); addStatus(s); src.reposts_count = (src.reposts_count || 0) + 1;
        return send(res, 200, statusJson(s));
      }
      case 'statuses/destroy': {
        const s = statuses.get(String(p.id));
        if (!s) return err(res, 20101, 'status does not exist');
        if (s.user.idstr !== uidOfToken) return err(res, 10023, 'no permission to destroy');
        statuses.delete(String(p.id));
        for (const [k, c] of [...comments.entries()]) if (c.status_id === String(p.id)) comments.delete(k);
        return send(res, 200, { id: Number(p.id), idstr: String(p.id) });
      }
      case 'friendships/groups': {
        return send(res, 200, { lists: groups });
      }
      case 'friendships/groups/timeline': {
        const gid = String(p.list_id || '');
        if (gid === '2') return err(res, 10014, 'insufficient permission for friendships/groups/timeline');
        if (!groupMembers[gid]) return err(res, 10023, 'group not exist');
        const ids = groupMembers[gid].map(String);
        const list = [...statuses.values()].filter((s) => ids.includes(s.user.idstr) && s.id < 40000 && !s.retweeted_status).sort((a, b) => b.id - a.id);
        return send(res, 200, { statuses: list, total_number: list.length });
      }
      case 'friendships/groups/members': {
        const gid = String(p.list_id || '');
        const list = (groupMembers[gid] || []).map((id) => users[id]).filter(Boolean);
        return send(res, 200, { users: list, total_number: list.length });
      }
      case 'friendships/create': case 'friendships/destroy': return send(res, 200, { id: Number(p.user_id) || 0, idstr: String(p.user_id || ''), screen_name: '' });
      case 'favorites/favorites': {
        const list = [...favorites].map((id) => statuses.get(id)).filter(Boolean).map((s) => ({ status: s, favorited_time: new Date().toUTCString(), tags: [] }));
        return send(res, 200, { total_number: list.length, favorites: list });
      }
      case 'favorites/create': { const id = String(p.id); if (!statuses.has(id)) return err(res, 20101, 'status does not exist'); favorites.add(id); return send(res, 200, { id: Number(id), idstr: id }); }
      case 'favorites/destroy': { favorites.delete(String(p.id)); return send(res, 200, { id: Number(p.id), idstr: String(p.id) }); }
      case 'attitudes/create': { const s = statuses.get(String(p.id)); if (!s) return err(res, 20101, 'status does not exist'); if (!likes.has(String(p.id))) { likes.add(String(p.id)); s.attitudes_count = (s.attitudes_count || 0) + 1; } return send(res, 200, { id: Number(p.id), idstr: String(p.id), attitudes_count: s.attitudes_count }); }
      case 'attitudes/destroy': { const s = statuses.get(String(p.id)); if (likes.has(String(p.id))) { likes.delete(String(p.id)); s.attitudes_count = Math.max(0, (s.attitudes_count || 0) - 1); } return send(res, 200, { id: Number(p.id), idstr: String(p.id), attitudes_count: s ? s.attitudes_count : 0 }); }
      case 'comments/show': {
        const sid = String(p.id || '');
        const list = [...comments.values()].filter((c) => c.status_id === sid).sort((a, b) => Number(a.id) - Number(b.id));
        return send(res, 200, { comments: list.map(commentJson), total_number: list.length, status: statuses.get(sid) });
      }
      case 'comments/to_me': {
        const mine = new Set([...statuses.values()].filter((s) => s.user.idstr === uidOfToken).map((s) => String(s.id)));
        const list = [...comments.values()].filter((c) => mine.has(c.status_id) && c.user.idstr !== uidOfToken).sort((a, b) => Number(b.id) - Number(a.id));
        return send(res, 200, { comments: list.map((c) => ({ ...commentJson(c), status: statuses.get(c.status_id) })), total_number: list.length, previous_cursor: 0, next_cursor: 0 });
      }
      case 'comments/create': {
        const sid = String(p.id || ''); const s = statuses.get(sid);
        if (!s) return err(res, 20101, 'status does not exist');
        const text = p.comment || ''; if (!text.trim()) return err(res, 10008, 'comment is empty');
        const c = addComment(commentSeq++, 1001, sid, text); c.created_at = new Date().toUTCString(); recount();
        return send(res, 200, commentJson(c));
      }
      case 'comments/reply': {
        const target = comments.get(String(p.cid || '')); if (!target) return err(res, 20101, 'comment does not exist');
        const text = p.comment || ''; if (!text.trim()) return err(res, 10008, 'comment is empty');
        const c = addComment(commentSeq++, 1001, target.status_id, text, { cid: target.idstr, uid: target.user.idstr });
        c.created_at = new Date().toUTCString(); c.reply_comment = { id: target.id, idstr: target.idstr, user: target.user }; recount();
        return send(res, 200, commentJson(c));
      }
      case 'search/statuses': {
        const q = String(p.q || '').replace(/[#]/g, '').trim().toLowerCase();
        if (q === '权限错误') return err(res, 10014, 'insufficient permission for search/statuses');
        const list = [...statuses.values()].filter((s) => !q || s.text_raw.toLowerCase().includes(q) || s.user.screen_name.toLowerCase().includes(q)).sort((a, b) => b.id - a.id);
        return send(res, 200, { statuses: list, total_number: list.length });
      }
      default:
        return err(res, 10014, 'unknown endpoint: ' + ep);
    }
  }
  send(res, 404, { error: 'not found', error_code: 404 });
});
server.listen(PORT, '127.0.0.1', () => {
  console.log(`[mock-weibo] http://127.0.0.1:${PORT}  token=${TOKEN}  appKey=MOCK_APP_KEY`);
});