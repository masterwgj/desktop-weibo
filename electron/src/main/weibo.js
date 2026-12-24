'use strict';

const API_BASE = process.env.WB_API_BASE || 'https://api.weibo.com/2/';
const OAUTH_TOKEN_URL = process.env.WB_OAUTH_TOKEN_URL || 'https://api.weibo.com/oauth2/access_token';

class WeiboError extends Error {
  constructor(message, code, status) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

async function requestJson(url, options = {}) {
  let res;
  try {
    res = await fetch(url, { ...options, signal: AbortSignal.timeout(20000) });
  } catch (err) {
    throw new WeiboError('网络请求失败：' + (err.name === 'TimeoutError' ? '请求超时' : err.message), -1, 0);
  }
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = null; }
  if (!res.ok || (data && typeof data === 'object' && data.error_code)) {
    const msg = (data && (data.error || data.error_code)) ? `${data.error || '接口错误'}（${data.error_code}）` : `HTTP ${res.status}`;
    let friendly = msg;
    if (data && data.error_code === 10014) friendly = '当前应用没有该接口的权限（10014），请在微博开放平台申请高级接口权限';
    if (data && data.error_code === 10032) friendly = '用户或授权服务器拒绝了 scope 权限（10032）';
    if (data && data.error_code === 21327) friendly = 'Access Token 已过期，请重新授权（21327）';
    if (data && data.error_code === 20003) friendly = 'Access Token 无效，请重新授权（20003）';
    if (data && data.error_code === 10016) friendly = 'Access Token 无效（10016）';
    throw new WeiboError(friendly, data ? data.error_code : res.status, res.status);
  }
  return data == null ? {} : data;
}

async function call({ token, method = 'GET', endpoint, params = {} }) {
  if (!token) throw new WeiboError('缺少 Access Token，请先在设置里完成授权', -2, 0);
  let ep = String(endpoint || '').trim();
  if (!ep) throw new WeiboError('接口名称为空', -2, 0);
  if (!ep.endsWith('.json')) ep += '.json';
  const url = new URL(ep, API_BASE);
  const q = new URLSearchParams();
  const bodyParams = new URLSearchParams();
  for (const [k, v] of Object.entries(params || {})) {
    if (v === undefined || v === null || v === '') continue;
    if (method === 'GET') q.set(k, String(v)); else bodyParams.set(k, String(v));
  }
  q.set('access_token', token);
  url.search = q.toString();
  const opts = { method };
  if (method !== 'GET') {
    opts.headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
    opts.body = bodyParams.toString();
  }
  return requestJson(url.toString(), opts);
}

async function exchangeCode({ appKey, appSecret, redirectUri, code }) {
  if (!appKey || !appSecret || !code) throw new WeiboError('App Key、App Secret 和 code 都不能为空', -2, 0);
  const body = new URLSearchParams({
    client_id: appKey.trim(),
    client_secret: appSecret.trim(),
    grant_type: 'authorization_code',
    code: String(code).trim(),
    redirect_uri: redirectUri || 'https://api.weibo.com/oauth2/default.html',
  });
  const data = await requestJson(OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  if (!data.access_token) {
    throw new WeiboError(data.error_description || data.error || '换取 Access Token 失败', -3, 400);
  }
  return {
    accessToken: data.access_token,
    expiresIn: data.expire_in || data.expires_in || 0,
    uid: data.uid ? String(data.uid) : '',
  };
}

async function profileByToken({ accessToken, uid }) {
  if (!accessToken) throw new WeiboError('缺少 Access Token', -2, 0);
  let realUid = uid ? String(uid) : '';
  if (!realUid) {
    const idData = await call({ token: accessToken, endpoint: 'account/get_uid' });
    realUid = String(idData.uid || '');
  }
  const u = await call({ token: accessToken, endpoint: 'users/show', params: { uid: realUid } });
  return {
    uid: String(u.idstr || realUid),
    name: u.screen_name || '微博用户',
    avatar: u.avatar_large || u.profile_image_url || '',
    followers: u.followers_count || 0,
    friends: u.friends_count || 0,
    statuses: u.statuses_count || 0,
  };
}

function parseDataUrl(dataUrl) {
  const m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(String(dataUrl || ''));
  if (!m) return null;
  const mime = m[1] || 'image/jpeg';
  const buf = m[2] ? Buffer.from(m[3], 'base64') : Buffer.from(decodeURIComponent(m[3]), 'utf8');
  return { mime, buf };
}

async function uploadStatus({ token, text, images = [], visible = 0 }) {
  if (!token) throw new WeiboError('缺少 Access Token', -2, 0);
  if (!String(text || '').trim()) throw new WeiboError('微博内容不能为空', -2, 0);
  const first = images && images[0] ? parseDataUrl(images[0]) : null;
  if (first) {
    const form = new FormData();
    form.set('access_token', token);
    form.set('status', String(text));
    form.set('visible', String(visible));
    const blob = new Blob([first.buf], { type: first.mime });
    const ext = first.mime.split('/')[1] || 'jpg';
    form.set('pic', blob, `image.${ext === 'jpeg' ? 'jpg' : ext}`);
    return requestJson(API_BASE + 'statuses/upload.json', { method: 'POST', body: form, signal: AbortSignal.timeout(40000) });
  }
  return call({ token, method: 'POST', endpoint: 'statuses/update', params: { status: String(text), visible } });
}

module.exports = { WeiboError, call, exchangeCode, profileByToken, uploadStatus };