// 桌面微博 v2.0 · 文少重制版 —— 主窗口渲染逻辑
import { icon, VERIFIED } from './icons.js';
import * as U from './utils.js';
import { buildDemoData, DEMO_ME_ID } from './demo-data.js';
import { createModals } from './modals.js';
import * as Live from './live.js';

const wb = window.wb;
const PAGE_SIZE = 10;
const DEFAULT_SETTINGS = { theme: 'light', accent: 'orange', classic: false, closeToTray: true, autoRefresh: 60 };
const DEFAULT_AI = {
  baseUrl: 'https://api.deepseek.com', apiKey: '', model: 'deepseek-chat',
  systemPrompt: '你是微博博主「文少」，用简短、真诚、有温度的中文回复网友评论。每次只回一句话，不超过 50 字；不要使用话题标签，不要编造事实。',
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
function aiCfg() {
  if (!state.data.ai) state.data.ai = JSON.parse(JSON.stringify(DEFAULT_AI));
  else for (const k of Object.keys(DEFAULT_AI)) if (state.data.ai[k] === undefined) state.data.ai[k] = JSON.parse(JSON.stringify(DEFAULT_AI[k]));
  return state.data.ai;
}

const NAV_GROUPS = [
  { label: '浏览', items: [
    { route: 'home', icon: 'home', label: '首页' },
    { route: 'following', icon: 'users', label: '我的关注' },
    { route: 'hot', icon: 'flame', label: '发现 · 热门' },
    { route: 'mine', icon: 'user', label: '我的微博' },
    { route: 'mentions', icon: 'at', label: '@ 提到我的' },
  ] },
  { label: '消息', items: [
    { route: 'notifications', icon: 'bell', label: '消息', badge: 'unread' },
  ] },
  { label: '收藏', items: [
    { route: 'favorites', icon: 'star', label: '我的收藏' },
    { route: 'later', icon: 'bookmark', label: '稍后再看' },
  ] },
  { label: '创作', items: [
    { route: 'drafts', icon: 'file', label: '草稿箱', count: 'drafts' },
    { route: 'scheduled', icon: 'clock', label: '定时发布', count: 'scheduled' },
  ] },
];

const NOTIF_META = {
  at: { icon: 'at', label: '@ 提到我' },
  comment: { icon: 'comment', label: '评论' },
  like: { icon: 'heart', label: '赞' },
  follow: { icon: 'user-plus', label: '新粉丝' },
};

const state = {
  info: null,
  session: null,
  data: null,
  account: null,
  mode: 'demo',
  token: null,
  route: { name: 'home', params: {} },
  history: [],
  ui: {
    homeTab: 'follow',
    sort: 'new',
    page: 1,
    searchTab: 'all',
    expanded: {},
    hidden: new Set(),
    modal: null,
    status: '在线',
    lastLiveRefresh: 0,
  },
  live: { users: {}, posts: {}, feeds: {}, comments: {}, me: null, groups: [], groupsLoaded: false, groupsLoading: false, groupsError: null, groupKey: '', notifs: { comments: null, mentions: null, loading: false, loaded: false, error: null, tab: 'comments' }, ai: { running: false } },
};

let modals = null;
const els = {};
let ctx = null;

// ===========================================================================
// 基础工具
// ===========================================================================
const pad2 = (n) => String(n).padStart(2, '0');

function msgOf(err) {
  if (!err) return '未知错误';
  let m = err.message || String(err);
  m = m.replace(/^Error invoking remote method '[^']+':\s*/i, '').replace(/^[A-Za-z]*Error:\s*/, '');
  return m || '未知错误';
}

function statusKey(st) {
  return { 在线: 'online', 隐身: 'invisible', 忙碌: 'busy', 离开: 'away' }[st] || 'online';
}

function cssEsc(s) {
  return (window.CSS && CSS.escape) ? CSS.escape(String(s)) : String(s).replace(/["\\]/g, '\\$&');
}

function demoAccount() {
  return {
    mode: 'demo', name: '文少', avatar: 'assets/brand/bluebird.png', uid: DEMO_ME_ID,
    note: '快捷登陆位 1 · 2013 年的默认账号', savedAt: new Date().toISOString(),
  };
}

function normalizeSession(raw) {
  const accounts = Array.isArray(raw?.accounts) ? raw.accounts.slice(0, 5) : [];
  while (accounts.length < 5) accounts.push(null);
  if (!accounts[0] && !accounts.some(Boolean)) accounts[0] = demoAccount();
  let activeSlot = Number.isInteger(raw?.activeSlot) ? raw.activeSlot : 0;
  if (!accounts[activeSlot]) activeSlot = accounts.findIndex(Boolean);
  if (activeSlot < 0) activeSlot = 0;
  return { autoLogin: raw?.autoLogin !== false, activeSlot, accounts };
}

const save = U.debounce(() => {
  if (state.data) wb.data.save(state.data);
}, 200);

function me() {
  if (state.mode === 'live') {
    const m = state.live.me;
    if (m) return m;
    const a = state.account || {};
    return {
      id: 'wb_' + (a.uid || 'me'), rawId: a.uid, name: a.name || '微博用户', handle: a.handle || ('wb' + (a.uid || '')),
      role: a.role || '开放平台账号', verified: a.verified || null, avatar: a.avatar || 'assets/brand/bluebird.png',
      bio: a.bio || '已通过微博开放平台 OAuth 2.0 授权，数据实时来自微博。',
      followers: a.followers || 0, friends: a.friends || 0, posts: a.posts || 0, mutual: 0, followed: true, live: true,
    };
  }
  return state.data.users[state.data.meId];
}

function getUser(id) {
  if (!id) return { id: '', name: '微博用户', avatar: 'assets/brand/bluebird.png', handle: '', bio: '', verified: null, followers: 0, friends: 0, posts: 0, mutual: 0 };
  const u = state.data?.users?.[id] || state.live.users[id];
  if (u) return u;
  if (state.mode === 'live' && state.account && String(id).replace(/^wb_/, '') === String(state.account.uid)) return me();
  if (id === 'wb_me') return me();
  return { id, name: '微博用户', avatar: 'assets/brand/bluebird.png', handle: '', bio: '', verified: null, followers: 0, friends: 0, posts: 0, mutual: 0 };
}

function getPost(id) {
  if (!id) return null;
  if (state.mode === 'live') {
    if (state.live.posts[id]) return state.live.posts[id];
    for (const entry of Object.values(state.live.feeds)) {
      const hit = entry.posts.find((p) => p.id === id);
      if (hit) return hit;
    }
    const demo = state.data.posts.find((p) => p.id === id);
    return demo || null;
  }
  return state.data.posts.find((p) => p.id === id) || null;
}

function getComments(postId) {
  if (state.mode === 'live') return state.live.comments[postId] || [];
  return state.data.comments[postId] || [];
}

function commentCountOf(post) {
  if (!post) return 0;
  if (post.isLive) return post.commentCount || 0;
  return (state.data.comments[post.id] || []).length;
}

function allUsers() {
  const list = Object.values(state.data.users);
  for (const u of Object.values(state.live.users)) if (!list.some((x) => x.id === u.id)) list.push(u);
  return list;
}

function heat(p) {
  return (p.likeCount || 0) * 2 + (p.repostCount || 0) * 3 + commentCountOf(p) * 10 + Math.floor((p.readCount || 0) / 50);
}

const byNew = (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();

// ===========================================================================
// 启动 / 账号 / 设置
// ===========================================================================
async function boot() {
  els.titlebar = document.getElementById('titlebar');
  els.sidebar = document.getElementById('sidebar');
  els.centerTop = document.getElementById('center-top');
  els.feedScroll = document.getElementById('feed-scroll');
  els.view = document.getElementById('view');
  els.right = document.getElementById('right-rail');
  els.modalRoot = document.getElementById('modal-root');
  els.toastRoot = document.getElementById('toast-root');
  els.popRoot = document.getElementById('pop-root');

  state.info = await wb.info();
  state.session = normalizeSession(await wb.session.get());
  state.data = await loadData();

  ctx = {
    state, wb, icon, VERIFIED, toast, save, aiCfg,
    applySetting, applyAppearance,
    me, getUser, getPost, getComments, commentCountOf,
    renderPostCard,
    refreshAll,
    onModalClose: () => { if (state.route.name !== 'drafts' && state.route.name !== 'scheduled') renderViewOnly(); },
    actions: {
      saveDraft, deleteDraft, addScheduled, publishPost, repostPost, addComment, loadLiveComments,
      afterPublish, resetDemo, switchAccount, openProfile,
      runAiScan, aiDraftReply,
    },
  };
  modals = createModals(ctx);

  await applyAccount();
  applyAppearance();
  bindEvents();
  state.route = { name: 'home', params: {} };
  renderAll();
  setupSystemHooks();
  startTimers();
  document.body.classList.add('ready');

  window.__wb = {
    state, actions: ctx.actions, navigate, refreshAll, renderViewOnly, toast,
    get modals() { return modals; },
    helpers: { computeFeed, renderPostCard, me, getUser, getPost },
  };
}

async function loadData() {
  const saved = await wb.data.load();
  if (saved && saved.meta && saved.meta.version === 2 && Array.isArray(saved.posts) && saved.users) {
    saved.settings = { ...DEFAULT_SETTINGS, ...(saved.settings || {}) };
    saved.comments = saved.comments || {};
    saved.notifications = saved.notifications || [];
    saved.trends = saved.trends || [];
    saved.drafts = saved.drafts || [];
    saved.scheduled = saved.scheduled || [];
    saved.meId = saved.meId || DEMO_ME_ID;
    saved.meta.isDemo = true;
    return saved;
  }
  const seed = buildDemoData();
  seed.settings = { ...DEFAULT_SETTINGS };
  await wb.data.save(seed);
  return seed;
}

async function applyAccount() {
  let slot = state.session.accounts[state.session.activeSlot];
  if (!slot) {
    state.session.accounts[0] = demoAccount();
    state.session.activeSlot = 0;
    await wb.session.save(state.session);
    slot = state.session.accounts[0];
  }
  state.account = slot;
  state.live = { users: {}, posts: {}, feeds: {}, comments: {}, me: null, groups: [], groupsLoaded: false, groupsLoading: false, groupsError: null, groupKey: '', notifs: { comments: null, mentions: null, loading: false, loaded: false, error: null, tab: 'comments' }, ai: { running: false } };
  if (slot.mode === 'live') {
    state.mode = 'live';
    try { state.token = await wb.secrets.decrypt(slot.tokenEnc); } catch { state.token = null; }
    if (!state.token) toast('开放平台授权信息读取失败，请重新授权', 'error');
  } else {
    state.mode = 'demo';
    state.token = null;
  }
}

async function afterSessionChange() {
  await applyAccount();
  state.ui.page = 1;
  state.ui.expanded = {};
  state.ui.searchTab = 'all';
  state.ui.lastLiveRefresh = 0;
  closePopMenu();
}

async function handleSessionChanged(raw) {
  const prev = state.session;
  const next = normalizeSession(raw);
  const prevAcc = prev?.accounts?.[prev.activeSlot];
  const nextAcc = next.accounts[next.activeSlot];
  const changed = !prev || prev.activeSlot !== next.activeSlot || !prevAcc || !nextAcc ||
    prevAcc.mode !== nextAcc.mode || prevAcc.uid !== nextAcc.uid || prevAcc.tokenEnc !== nextAcc.tokenEnc || prevAcc.name !== nextAcc.name;
  state.session = next;
  if (!changed) {
    renderSidebar();
    if (modals && modals.isOpen()) modals.render();
    return;
  }
  await afterSessionChange();
  if (state.route.name === 'profile') state.route = { name: 'home', params: {} };
  refreshAll();
  toast(`已切换到 @${state.account?.name || '新账号'}${state.mode === 'live' ? '（开放平台 · 实时数据）' : '（离线演示）'}`, 'success');
}

function applyAppearance() {
  const s = state.data.settings;
  const mq = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const resolved = s.theme === 'system' ? (mq ? 'dark' : 'light') : s.theme;
  document.documentElement.setAttribute('data-theme', resolved);
  document.body.classList.toggle('classic', !!s.classic);
  const props = ['--brand', '--brand-2', '--brand-strong', '--brand-soft', '--brand-soft-2', '--brand-ink'];
  for (const p of props) document.body.style.removeProperty(p);
  if (s.accent === 'blue' && !s.classic) {
    const dark = resolved === 'dark';
    const vars = dark
      ? { '--brand': '#4f9cd4', '--brand-2': '#6db6ec', '--brand-strong': '#8ac7f2', '--brand-soft': 'rgba(79,156,212,.16)', '--brand-soft-2': 'rgba(79,156,212,.28)' }
      : { '--brand': '#2f7fb8', '--brand-2': '#5aa7dd', '--brand-strong': '#1f689c', '--brand-soft': '#e8f4ff', '--brand-soft-2': '#d2e9fb' };
    for (const [k, v] of Object.entries(vars)) document.body.style.setProperty(k, v);
  }
}

async function applySetting(key, value) {
  if (key === 'autoRefresh') state.data.settings.autoRefresh = Number(value) || 0;
  else state.data.settings[key] = value;
  save();
  applyAppearance();
  renderTitlebar();
  if (key === 'classic') {
    renderSidebar();
    renderCenterTop();
    renderView();
    renderRight();
  }
}

function setupSystemHooks() {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (state.data.settings.theme === 'system') { applyAppearance(); renderTitlebar(); }
  });
}

// ===========================================================================
// Toast / 菜单
// ===========================================================================
function toast(msg, type = 'info', flavor = '') {
  if (!els.toastRoot) return;
  const el = document.createElement('div');
  el.className = `toast ${type}${flavor ? ' ' + flavor : ''}`;
  const ic = type === 'success' ? 'check' : 'info';
  el.innerHTML = `${icon(ic, 17)}<span>${U.esc(msg)}</span>`;
  els.toastRoot.appendChild(el);
  while (els.toastRoot.children.length > 3) els.toastRoot.removeChild(els.toastRoot.firstChild);
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 220);
  }, flavor === 'legacy' ? 3200 : 2400);
}

function closePopMenu() {
  const root = document.getElementById('pop-root');
  if (root) root.innerHTML = '';
}

function openStatusMenu(btn) {
  closePopMenu();
  const menu = document.createElement('div');
  menu.className = 'pop-menu';
  menu.style.position = 'fixed';
  const statuses = ['在线', '隐身', '忙碌', '离开'];
  menu.innerHTML = statuses.map((st) => `<button data-action="set-status" data-status="${st}">${st === state.ui.status ? icon('check', 16) : '<span style="width:16px;flex:none"></span>'}<span class="status-dot s-${statusKey(st)}"></span><span>${st}</span></button>`).join('')
    + `<div class="pm-sep"></div><div style="padding:4px 10px 6px;font-size:11px;color:var(--text-3);line-height:1.5">对应 2013 年托盘右键菜单的<br>在线 / 隐身 / 忙碌 / 离开</div>`;
  els.popRoot.appendChild(menu);
  const rect = btn.getBoundingClientRect();
  menu.style.right = Math.max(8, window.innerWidth - rect.right) + 'px';
  menu.style.top = (rect.bottom + 6) + 'px';
}

function openPostMenu(postId, btn) {
  closePopMenu();
  const p = getPost(postId);
  if (!p) return;
  const own = p.authorId === me().id;
  const menu = document.createElement('div');
  menu.className = 'pop-menu';
  menu.innerHTML = `
    <button data-action="toggle-favorite" data-post-id="${U.escAttr(p.id)}">${icon('star', 16)}${p.favorited ? '取消收藏' : '收藏'}</button>
    <button data-action="toggle-later" data-post-id="${U.escAttr(p.id)}">${icon('bookmark', 16)}${p.later ? '移出稍后再看' : '稍后再看'}</button>
    <button data-action="share" data-post-id="${U.escAttr(p.id)}">${icon('copy', 16)}复制链接</button>
    ${!p.isLive ? `<button data-action="hide-post" data-post-id="${U.escAttr(p.id)}">${icon('eye', 16)}不感兴趣</button>` : ''}
    ${own ? `<div class="pm-sep"></div><button class="danger" data-action="delete-post" data-post-id="${U.escAttr(p.id)}">${icon('trash', 16)}删除微博</button>` : ''}`;
  els.popRoot.appendChild(menu);
  const rect = btn.getBoundingClientRect();
  const mw = 176;
  const mh = menu.offsetHeight || 180;
  let left = Math.min(window.innerWidth - mw - 10, rect.right - mw);
  let top = rect.bottom + 6;
  if (top + mh > window.innerHeight - 10) top = rect.top - mh - 6;
  menu.style.left = Math.max(8, left) + 'px';
  menu.style.top = Math.max(8, top) + 'px';
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      return true;
    } catch { return false; }
  }
}

// ===========================================================================
// 渲染：标题栏 / 侧栏 / 右栏
// ===========================================================================
function renderTitlebar() {
  const s = state.data.settings;
  const resolved = document.documentElement.getAttribute('data-theme') || 'light';
  els.titlebar.innerHTML = `
    <div class="tb-left">
      <img class="tb-logo" src="assets/brand/bluebird.png" alt="">
      <div class="tb-title">桌面微博</div>
      <span class="tb-ver">${s.classic ? 'v0.1.1 经典皮肤' : `v${U.esc(state.info?.version || '2.1.0')} · 文少重制版`}</span>
    </div>
    <div class="tb-center">
      <label class="tb-search" for="global-search">
        <span class="search-ic">${icon('search', 16)}</span>
        <input id="global-search" type="text" placeholder="搜索微博、用户、话题" autocomplete="off" spellcheck="false">
        <kbd>Ctrl K</kbd>
      </label>
    </div>
    <div class="tb-right">
      <button class="status-btn" data-action="status-menu" title="托盘状态：在线 / 隐身 / 忙碌 / 离开">
        <span class="status-dot s-${statusKey(state.ui.status)}"></span><span class="status-label">${U.esc(state.ui.status)}</span>
      </button>
      <button class="btn-icon" data-action="theme-quick" title="切换浅色 / 深色">${icon(resolved === 'dark' ? 'sun' : 'moon', 17)}</button>
      <button class="btn-icon" data-action="compose" title="发微博 (Ctrl+N)">${icon('edit', 17)}</button>
      <div class="win-controls">
        <button class="win-btn" data-action="win-min" title="最小化">${icon('minimize', 16)}</button>
        <button class="win-btn" data-action="win-max" id="win-max-btn" title="最大化 / 还原">${icon('maximize', 16)}</button>
        <button class="win-btn win-close" data-action="win-close" title="关闭（最小化到托盘）">${icon('close', 16)}</button>
      </div>
    </div>`;
  const input = els.titlebar.querySelector('#global-search');
  if (input) {
    if (state.route.name === 'search') input.value = state.route.params.q || '';
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const q = input.value.trim();
        if (q) navigate('search', { q });
        else toast('输入点关键词再搜吧', 'info');
      } else if (e.key === 'Escape') {
        input.value = '';
        input.blur();
      }
    });
  }
}

function renderSidebar() {
  const d = state.data;
  const meU = me();
  const active = state.route.name;
  const unread = state.mode === 'demo' ? d.notifications.filter((n) => !n.read).length : 0;
  const counts = { unread, drafts: d.drafts.length, scheduled: d.scheduled.length };

  const nav = NAV_GROUPS.map((g) => `<div class="nav-label">${g.label}</div>${g.items.map((it) => {
    const n = it.badge === 'unread' ? counts.unread : it.count === 'drafts' ? counts.drafts : it.count === 'scheduled' ? counts.scheduled : 0;
    const isActive = active === it.route;
    return `<button class="nav-item ${isActive ? 'active' : ''}" data-action="nav" data-route="${it.route}">${icon(it.icon, 18)}<span>${it.label}</span>${n > 0 ? `<span class="nav-badge">${n}</span>` : ''}</button>`;
  }).join('')}`).join('');

  const slots = state.session.accounts.map((a, i) => {
    const isActive = i === state.session.activeSlot;
    const tip = a ? `${a.name}${isActive ? '（当前账号 · 点击打开登录窗口）' : '（点击切换）'}` : `空位 ${i + 1} · 点击添加账号`;
    return `<button class="slot-dot ${isActive ? 'active' : ''}" data-action="slot" data-slot="${i}" title="${U.escAttr(tip)}">${a ? `<img src="${U.safeImg(a.avatar)}" alt="${U.escAttr(a.name)}">` : icon('plus', 13)}</button>`;
  }).join('');

  els.sidebar.innerHTML = `
    <div class="side-brand">
      <img src="assets/brand/bluebird.png" alt="桌面微博">
      <div>
        <div class="sb-name">桌面微博</div>
        <div class="sb-sub">${state.mode === 'live' ? '开放平台 · 实时数据' : '离线演示 · 2013 重制'}</div>
      </div>
    </div>
    <button class="compose-btn" data-action="compose">${icon('edit', 18)}<span>发微博</span></button>
    <nav class="side-nav">${nav}</nav>
    <div class="side-foot">
      <div class="account-strip" title="2013 年的五个快捷登录位，点空位可以添加账号">${slots}</div>
      <div class="side-tools">
        <button class="tool-btn" data-action="settings" title="设置 (Ctrl+,)">${icon('settings', 17)}<span>设置</span></button>
        <button class="tool-btn" data-action="about" title="关于与旧版痕迹">${icon('info', 17)}<span>关于</span></button>
      </div>
      <div class="side-foot-note">v0.1.1 · 2013 → v${U.esc(state.info?.version || '2.0.0')} · 2026</div>
    </div>`;
  void meU;
}

function renderRight() {
  const u = me();
  const d = state.data;
  const trends = d.trends || [];
  const suggested = allUsers().filter((x) => x.id !== u.id).sort((a, b) => Number(a.followed) - Number(b.followed)).slice(0, 3);

  const trendHTML = trends.map((t) => {
    const kindClass = { 沸: 'chip-hot', 热: 'chip-boil', 新: 'chip-new', 荐: 'chip-rec' }[t.kind] || '';
    return `<button class="trend-item ${t.rank <= 3 ? 'r' + t.rank : ''}" data-action="topic" data-topic="${U.escAttr(t.tag)}">
      <span class="trend-rank">${t.rank}</span>
      <span class="trend-main">
        <span class="trend-line"><span class="trend-tag">${U.esc(t.tag)}</span>${t.kind ? `<span class="chip ${kindClass}">${U.esc(t.kind)}</span>` : ''}</span>
        <span class="trend-heat">${U.esc(t.reads)} 阅读</span>
        <span class="trend-desc">${U.esc(t.desc)}</span>
      </span>
    </button>`;
  }).join('');

  const suggestHTML = suggested.length ? `<div class="rail-card">
    <div class="rail-card-title"><span>推荐关注</span><span class="rc-more">${state.mode === 'live' ? '开放平台' : '演示账号'}</span></div>
    <div class="suggest-list">${suggested.map((x) => `<div class="suggest-item">
      <button data-action="profile" data-user-id="${U.escAttr(x.id)}" title="查看主页"><img class="avatar sm" src="${U.safeImg(x.avatar)}" alt=""></button>
      <button class="si-main" data-action="profile" data-user-id="${U.escAttr(x.id)}" style="text-align:left">
        <span class="si-name" style="display:flex">${U.esc(x.name)}${x.verified ? `<span class="verified ${x.verified === 'blue' ? 'blue' : ''}">${VERIFIED}</span>` : ''}</span>
        <span class="si-bio" style="display:block">${U.esc(x.bio || x.role || '')}</span>
      </button>
      <button class="follow-mini ${x.followed ? 'following' : ''}" data-action="follow" data-user-id="${U.escAttr(x.id)}">${x.followed ? '已关注' : '+ 关注'}</button>
    </div>`).join('')}</div>
  </div>` : '';

  els.right.innerHTML = `
    <div class="rail-card profile-card">
      <div class="pc-cover"></div>
      <div class="pc-body">
        <img class="avatar xl" src="${U.safeImg(u.avatar)}" alt="">
        <div class="pc-name-row"><span class="pc-name">${U.esc(u.name)}</span>${u.verified ? `<span class="verified ${u.verified === 'blue' ? 'blue' : ''}">${VERIFIED}</span>` : ''}</div>
        <div class="pc-handle">@${U.esc(u.handle || '')}${u.role ? ` · ${U.esc(u.role)}` : ''}</div>
        <div class="pc-bio">${U.esc(u.bio || '这个人很懒，什么都没写。')}</div>
        <div class="pc-stats">
          <button class="pc-stat" data-action="nav" data-route="mine"><b>${U.fmtCount(u.posts)}</b><span>微博</span></button>
          <div class="pc-stat"><b>${U.fmtCount(u.friends)}</b><span>关注</span></div>
          <div class="pc-stat"><b>${U.fmtCount(u.followers)}</b><span>粉丝</span></div>
          <div class="pc-stat"><b>${U.fmtCount(u.mutual)}</b><span>互粉</span></div>
        </div>
        <div class="pc-actions">
          <button class="btn btn-soft btn-sm" data-action="profile" data-user-id="${U.escAttr(u.id)}">${icon('user', 15)}个人主页</button>
          <button class="btn btn-primary btn-sm" data-action="compose">${icon('edit', 15)}发微博</button>
        </div>
      </div>
    </div>
    <div class="rail-card">
      <div class="rail-card-title"><span>微博热搜</span><span class="rc-more">演示数据 · ${U.fmtClock(d.trendsUpdatedAt || Date.now())} 更新</span></div>
      <div class="trend-list">${trendHTML}</div>
    </div>
    ${suggestHTML}
    <div class="rail-card ai-card">
      <div class="rail-card-title"><span>${icon('sparkles', 15)} AI 自动回复</span><span class="rc-more">${state.mode === 'live' ? '真实评论' : '需真实账号'}</span></div>
      <div class="ai-card-status">${state.mode !== 'live' ? '绑定真实微博账号后，自动扫描我微博下的新评论并用大模型回复。' : (!aiCfg().baseUrl || !aiCfg().model ? '还没有配置大模型 Base URL / Key / 模型。' : (aiCfg().autoReply ? '自动回复已开启：' + (aiCfg().lastResult || '等待首次扫描') : '自动回复未开启；可随时手动立即扫描。'))}</div>
      <div class="ai-card-actions">
        <button class="btn btn-primary btn-sm" data-action="ai-run-once">${icon('play', 13)}立即扫描</button>
        <button class="btn btn-soft btn-sm" data-action="ai-settings">${icon('settings', 13)}配置</button>
      </div>
    </div>
    <div class="rain-foot"><b>桌面微博 v${U.esc(state.info?.version || '2.0.0')}</b> · 文少重制版<br>始于 2013 的蓝鸟与水滴 · 原版 v0.1.1<br>wenguangjie · 2013 → 2026</div>`;
}

// ===========================================================================
// 渲染：中栏顶部
// ===========================================================================
function feedCount(name, params) {
  if (state.mode === 'live') return null;
  return computeFeed(name, params || state.route.params).length;
}

function renderCenterTop() {
  const r = state.route;
  const params = r.params || {};
  const inLive = state.mode === 'live';
  const modeChip = `<span class="chip ${inLive ? 'chip-new' : 'chip-soft'}">${inLive ? '开放平台 · 实时' : '离线演示'}</span>`;
  const refreshBtn = `<button class="btn-icon" id="btn-refresh" data-action="refresh" title="刷新 (Ctrl+R)">${icon('refresh', 18)}</button>`;
  let html = '';

  const titleBlock = (title, sub, chip = modeChip, back = false) => `
    <div class="ct-titles">
      <div class="ct-title-row">
        ${back ? `<button class="btn-icon ct-back" data-action="back" title="返回">${icon('chevron-left', 20)}</button>` : ''}
        <h1 class="ct-title">${title}</h1>${chip || ''}
      </div>
      <div class="ct-sub">${sub}</div>
    </div>`;

  switch (r.name) {
    case 'home': {
      const tab = state.ui.homeTab;
      const total = feedCount('home');
      const sub = inLive
        ? (tab === 'follow' ? '关注时间线 · 来自微博开放平台' : '推荐时间线 · 来自微博开放平台')
        : `${tab === 'follow' ? '关注的人' : '推荐'} · 共 ${total} 条`;
      html = titleBlock('首页', sub) + `
        <div class="ct-actions">
          <div class="view-tabs">
            <button class="${tab === 'follow' ? 'active' : ''}" data-action="home-tab" data-tab="follow">关注</button>
            <button class="${tab === 'recommend' ? 'active' : ''}" data-action="home-tab" data-tab="recommend">推荐</button>
          </div>
          <div class="seg">
            <button class="${state.ui.sort === 'new' ? 'active' : ''}" data-action="sort" data-sort="new">最新</button>
            <button class="${state.ui.sort === 'hot' ? 'active' : ''}" data-action="sort" data-sort="hot">最热</button>
          </div>
          ${refreshBtn}
        </div>`;
      break;
    }
    case 'following': {
      const g = inLive ? state.live.groups.find((x) => x.id === params.groupId) : null;
      html = titleBlock('我的关注',
        inLive ? (g ? `分组时间线 · ${U.esc(g.name)} · 来自微博开放平台` : '我的关注分组 · 来自微博开放平台 friendships/groups') : '离线演示：绑定真实微博账号后可按分组刷微博',
        `<span class="chip chip-new">${icon('users', 11)}关注</span>`) + `
        <div class="ct-actions">
          ${g ? `<button class="btn btn-soft btn-sm" data-action="following-all">${icon('chevron-left', 14)}全部分组</button>` : ''}
          ${refreshBtn}
        </div>`;
      break;
    }
    case 'hot': {
      const total = feedCount('hot');
      html = titleBlock('发现', inLive ? '热门微博 · 来自微博开放平台公开时间线' : `热门微博 · 此刻大家都在看 · 共 ${total} 条`, `<span class="chip chip-hot">热门</span>`) + `<div class="ct-actions">${refreshBtn}</div>`;
      break;
    }
    case 'mine': {
      const total = feedCount('mine');
      html = titleBlock('我的微博', inLive ? '来自微博开放平台「我发出的微博」' : `共 ${total} 条 · 来源标注为「桌面微博 · 文少重制版」`) + `
        <div class="ct-actions">
          <button class="btn btn-soft btn-sm" data-action="compose">${icon('edit', 15)}发微博</button>
          ${refreshBtn}
        </div>`;
      break;
    }
    case 'mentions': {
      const total = feedCount('mentions');
      html = titleBlock('@ 提到我的', inLive ? '来自微博开放平台 @ 我的微博' : `别人 @ 你的微博 · 共 ${total} 条`) + `<div class="ct-actions">${refreshBtn}</div>`;
      break;
    }
    case 'notifications': {
      const unread = inLive ? 0 : state.data.notifications.filter((n) => !n.read).length;
      const nf = state.live.notifs || {};
      const liveSub = `${nf.comments ? nf.comments.length : 0} 条评论 · ${nf.mentions ? nf.mentions.length : 0} 条 @ · 来自微博开放平台`;
      html = titleBlock('消息', inLive ? liveSub : `未读 ${unread} 条 · 共 ${state.data.notifications.length} 条`, `<span class="chip chip-soft">@ · 评论</span>`) + `
        <div class="ct-actions">
          ${unread > 0 ? `<button class="btn btn-ghost btn-sm" data-action="mark-all-read">${icon('check', 15)}全部已读</button>` : ''}
          ${refreshBtn}
        </div>`;
      break;
    }
    case 'favorites': {
      const total = feedCount('favorites');
      html = titleBlock('我的收藏', inLive ? '来自微博开放平台收藏夹' : `共 ${total} 条 · 在卡片右下角点星标收藏`, `<span class="chip chip-boil">${icon('star', 11)}收藏</span>`) + `<div class="ct-actions">${refreshBtn}</div>`;
      break;
    }
    case 'later': {
      const total = feedCount('later');
      html = titleBlock('稍后再看', `共 ${total} 条 · 本地列表，不上传`, `<span class="chip chip-rec">${icon('bookmark', 11)}稍后再看</span>`) + `<div class="ct-actions">${refreshBtn}</div>`;
      break;
    }
    case 'drafts': {
      html = titleBlock('草稿箱', `只有你能看到 · 共 ${state.data.drafts.length} 篇`, `<span class="chip chip-soft">本地草稿</span>`) + `
        <div class="ct-actions"><button class="btn btn-soft btn-sm" data-action="compose">${icon('edit', 15)}写新微博</button></div>`;
      break;
    }
    case 'scheduled': {
      html = titleBlock('定时发布', `到点自动发出 · 共 ${state.data.scheduled.length} 条`, `<span class="chip chip-boil">定时发</span>`) + `
        <div class="ct-actions"><button class="btn btn-soft btn-sm" data-action="compose">${icon('clock', 15)}新建定时</button></div>`;
      break;
    }
    case 'topic': {
      const tag = params.tag || '';
      const total = feedCount('topic');
      html = titleBlock(U.esc(tag), inLive ? '话题搜索 · 来自微博开放平台' : `话题 · 共 ${total} 条微博`, `<span class="chip chip-rec">话题</span>`, true) + `
        <div class="ct-actions">
          <button class="btn btn-soft btn-sm" data-action="compose" data-prefill="${U.escAttr(tag + ' ')}">${icon('edit', 15)}参与话题</button>
          ${refreshBtn}
        </div>`;
      break;
    }
    case 'profile': {
      const u = getUser(params.userId);
      html = titleBlock(U.esc(u.name), `个人主页 · @${U.esc(u.handle || '')}`, u.verified ? `<span class="verified ${u.verified === 'blue' ? 'blue' : ''}">${VERIFIED}</span>` : '', true) + `<div class="ct-actions">${refreshBtn}</div>`;
      break;
    }
    case 'search': {
      const q = params.q || '';
      const st = state.ui.searchTab;
      const total = st === 'all' ? feedCount('search') : null;
      const sub = st === 'all' ? (inLive ? `“${U.esc(q)}” · 来自微博开放平台搜索` : `“${U.esc(q)}” · 共 ${total} 条微博`) : st === 'users' ? `“${U.esc(q)}” · 找人` : `“${U.esc(q)}” · 找话题`;
      html = titleBlock('搜索结果', sub, `<span class="chip chip-soft">${icon('search', 11)}搜索</span>`) + `
        <div class="ct-actions">
          <div class="seg">
            <button class="${st === 'all' ? 'active' : ''}" data-action="search-tab" data-tab="all">综合</button>
            <button class="${st === 'users' ? 'active' : ''}" data-action="search-tab" data-tab="users">用户</button>
            <button class="${st === 'topics' ? 'active' : ''}" data-action="search-tab" data-tab="topics">话题</button>
          </div>
          ${refreshBtn}
        </div>`;
      break;
    }
    default:
      html = titleBlock('桌面微博', '');
  }
  els.centerTop.innerHTML = `<div class="center-top-inner">${html}</div>`;
}

// ===========================================================================
// 信息流数据
// ===========================================================================
function searchDemoPosts(q) {
  const needle = String(q || '').trim().toLowerCase();
  if (!needle) return [];
  const d = state.data;
  return d.posts.filter((p) => {
    if (state.ui.hidden.has(p.id)) return false;
    const u = d.users[p.authorId];
    const ru = p.repost ? d.users[p.repost.authorId] : null;
    const hay = [p.text || '', p.repost?.text || '', u?.name || '', u?.handle || '', ru?.name || ''].join('\n').toLowerCase();
    return hay.includes(needle);
  });
}

function computeFeed(routeName, params = {}) {
  const d = state.data;
  const hidden = state.ui.hidden;
  switch (routeName) {
    case 'home': {
      const tab = state.ui.homeTab;
      let list = d.posts.filter((p) => !hidden.has(p.id) && (tab === 'recommend' || p.authorId === d.meId || d.users[p.authorId]?.followed));
      list = [...list].sort(state.ui.sort === 'hot' ? (a, b) => heat(b) - heat(a) : byNew);
      return list;
    }
    case 'hot':
      return d.posts.filter((p) => !hidden.has(p.id)).sort((a, b) => heat(b) - heat(a));
    case 'mine':
      return d.posts.filter((p) => !hidden.has(p.id) && p.authorId === d.meId).sort(byNew);
    case 'mentions':
      return d.posts.filter((p) => !hidden.has(p.id) && String(p.text || '').includes('@文少')).sort(byNew);
    case 'favorites':
      return d.posts.filter((p) => p.favorited && !hidden.has(p.id)).sort(byNew);
    case 'later':
      return d.posts.filter((p) => p.later && !hidden.has(p.id)).sort(byNew);
    case 'topic': {
      const tag = String(params.tag || '').toLowerCase();
      return d.posts.filter((p) => !hidden.has(p.id) && (String(p.text || '').toLowerCase().includes(tag) || String(p.repost?.text || '').toLowerCase().includes(tag))).sort(byNew);
    }
    case 'profile':
      return d.posts.filter((p) => !hidden.has(p.id) && p.authorId === params.userId).sort(byNew);
    case 'search':
      return searchDemoPosts(params.q || '').sort(byNew);
    default:
      return [];
  }
}

function paginate(list) {
  const total = list.length;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  let page = Math.min(Math.max(1, state.ui.page || 1), pageCount);
  state.ui.page = page;
  return { items: list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), total, page, pageCount };
}

function pagerHTML(page, pageCount, total) {
  return `<div class="pager">
    <button class="pager-btn" data-action="page-prev" ${page <= 1 ? 'disabled' : ''}>${icon('chevron-left', 15)}上一页</button>
    <span class="pager-info">第 <b>${page}</b> / ${pageCount} 页 · 共 ${total} 条</span>
    <button class="pager-btn" data-action="page-next" ${page >= pageCount ? 'disabled' : ''}>下一页${icon('chevron-right', 15)}</button>
    <span class="pager-jump">跳至 <input id="page-jump" type="text" inputmode="numeric" value="${page}" aria-label="页码"> 页</span>
    <div class="pager-legacy">2013 年这里是「上一页 / 下一页 / 页码输入框」，现在还在</div>
  </div>`;
}

// ===========================================================================
// 渲染：微博卡片
// ===========================================================================
function shouldClamp(p) {
  const t = String(p.text || '');
  return (t.length > 110 && t.includes('\n')) || t.length > 170;
}

function renderMedia(p, hl) {
  const imgs = p.images || [];
  if (p.video) {
    return `<div class="media-grid n-1">
      <button class="media-cell video-cell" data-action="open-video" data-post-id="${U.escAttr(p.id)}" title="播放视频">
        <img src="${U.safeImg(p.video.poster)}" alt="视频封面" loading="lazy">
        <span class="play-ring">${icon('play', 24)}</span>
        <span class="media-dur">${U.esc(p.video.duration || '00:30')}</span>
        <div class="video-title-bar">${U.esc(p.video.title || '视频')}</div>
      </button>
    </div>`;
  }
  if (!imgs.length) return '';
  const shown = imgs.slice(0, 9);
  const n = shown.length;
  const cells = shown.map((src, i) => `<button class="media-cell" data-action="open-lightbox" data-post-id="${U.escAttr(p.id)}" data-index="${i}" title="查看大图">
      <img src="${U.safeImg(src)}" alt="图片 ${i + 1}" loading="lazy">
      ${i === 8 && imgs.length > 9 ? `<span class="media-more-mask">+${imgs.length - 9}</span>` : ''}
    </button>`).join('');
  void hl;
  return `<div class="media-grid n-${n}">${cells}</div>`;
}

function renderRepost(p, hl) {
  const r = p.repost;
  if (!r) return '';
  const ru = getUser(r.authorId);
  const clickable = !!r.id && !!getPost(r.id) && !p.isLive;
  const imgs = r.images || [];
  const repostImgs = imgs.length ? `<div class="repost-imgs n-${Math.min(imgs.length, 3)}">${imgs.slice(0, 3).map((src, i) => `<button data-action="open-lightbox" data-post-id="${U.escAttr(p.id)}" data-repost="1" data-index="${i}" title="查看大图"><img src="${U.safeImg(src)}" alt="转发图片 ${i + 1}" loading="lazy"></button>`).join('')}</div>` : '';
  const counts = !clickable ? `<div class="repost-counts"><span>转发 ${U.fmtCount(r.repostCount || 0)}</span><span>评论 ${U.fmtCount(r.commentCount || 0)}</span></div>` : '';
  return `<div class="repost-box ${clickable ? 'clickable' : ''}" ${clickable ? `data-action="open-detail" data-post-id="${U.escAttr(r.id)}"` : ''}>
    <div class="repost-head">
      <img class="rh-avatar" src="${U.safeImg(ru.avatar)}" alt="">
      <span>@${U.esc(ru.name)}</span>
      ${ru.verified ? `<span class="verified ${ru.verified === 'blue' ? 'blue' : ''}" style="width:14px;height:14px">${VERIFIED}</span>` : ''}
      ${r.createdAt ? `<span class="muted" style="font-weight:500;margin-left:auto;font-size:11.5px">${U.fmtTime(r.createdAt)}</span>` : ''}
    </div>
    <p class="repost-text">${U.linkify(r.text || '', { highlight: hl })}</p>
    ${repostImgs}
    ${counts}
  </div>`;
}

function renderLink(p) {
  const l = p.link;
  if (!l) return '';
  return `<button class="link-card" data-action="open-url" data-url="${U.escAttr(l.url)}" title="在浏览器中打开">
    <img class="link-thumb" src="${U.safeImg(l.thumb)}" alt="">
    <span class="link-body">
      <span class="link-title">${U.esc(l.title)}</span>
      <span class="link-desc">${U.esc(l.desc)}</span>
      <span class="link-site">${icon('external', 13)}${U.esc(l.site || '')}</span>
    </span>
  </button>`;
}

function renderPoll(p) {
  const poll = p.poll;
  if (!poll) return '';
  const total = Math.max(1, (poll.options || []).reduce((s, o) => s + (o.votes || 0), 0));
  const voted = poll.voted != null;
  const opts = (poll.options || []).map((o, i) => {
    const pct = Math.round(((o.votes || 0) / total) * 100);
    const meVoted = poll.voted === i;
    return `<button class="poll-opt ${voted ? 'voted' : ''} ${meVoted ? 'me' : ''}" data-action="poll-vote" data-post-id="${U.escAttr(p.id)}" data-idx="${i}" ${voted ? 'disabled' : ''}>
      ${voted ? `<span class="poll-bar" style="width:${pct}%"></span>` : ''}
      <span class="poll-label">${meVoted ? `<span class="poll-check">${icon('check', 14)}</span>` : ''}${U.esc(o.label)}</span>
      ${voted ? `<span class="poll-pct">${pct}%</span>` : ''}
    </button>`;
  }).join('');
  return `<div class="poll-card">
    <div class="poll-q">${U.esc(poll.question)}</div>
    <div class="poll-opts">${opts}</div>
    <div class="poll-meta"><span>${voted ? '已参与投票' : '点击选项参与投票'}</span><span>${total} 人参与</span></div>
  </div>`;
}

function renderHotComments(p) {
  if (p.isLive) return '';
  const list = getComments(p.id);
  if (!list.length) return '';
  const top = [...list].sort((a, b) => (b.likes || 0) - (a.likes || 0)).slice(0, 2);
  const items = top.map((c) => {
    const cu = getUser(c.authorId);
    return `<div class="hc-item"><button class="hc-name" data-action="profile" data-user-id="${U.escAttr(cu.id)}">${U.esc(cu.name)}：</button><button class="hc-text" data-action="open-detail" data-post-id="${U.escAttr(p.id)}" style="text-align:left">${U.esc(c.text)}</button></div>`;
  }).join('');
  return `<div class="hot-comments">${items}<button class="hc-more" data-action="open-detail" data-post-id="${U.escAttr(p.id)}">查看全部 ${list.length} 条评论</button></div>`;
}

function renderPostCard(p, opts = {}) {
  const u = getUser(p.authorId);
  const inDetail = !!opts.inDetail;
  const hl = opts.highlight || '';
  const meId = me().id;
  const isSelf = p.authorId === meId;
  const canClamp = !inDetail && shouldClamp(p) && !state.ui.expanded[p.id];
  const range = hl ? U.escapeRegExp(hl) : '';
  const textHTML = U.linkify(p.text || '', { highlight: hl });
  const body = `
    <div class="post-body">
      ${textHTML ? `<p class="post-text ${canClamp ? 'collapsed' : ''}">${textHTML}</p>` : ''}
      ${!inDetail && shouldClamp(p) && !state.ui.expanded[p.id] ? `<button class="expand-btn" data-action="expand" data-post-id="${U.escAttr(p.id)}">展开全文${icon('chevron-down', 14)}</button>` : ''}
      ${!inDetail && shouldClamp(p) && state.ui.expanded[p.id] ? `<button class="expand-btn" data-action="collapse" data-post-id="${U.escAttr(p.id)}">收起${icon('chevron-up', 14)}</button>` : ''}
      ${renderMedia(p, hl)}
      ${renderRepost(p, hl)}
      ${renderLink(p)}
      ${renderPoll(p)}
    </div>`;

  const n = commentCountOf(p);
  const actions = `
    <div class="post-actions">
      <button class="act-btn ${p.repostedByMe ? 'reposted' : ''}" data-action="open-repost" data-post-id="${U.escAttr(p.id)}" title="转发">${icon('repost', 18)}<span class="act-count">${U.fmtCount(p.repostCount || 0)}</span></button>
      <button class="act-btn" data-action="open-detail" data-post-id="${U.escAttr(p.id)}" title="评论">${icon('comment', 18)}<span class="act-count">${U.fmtCount(n)}</span></button>
      <button class="act-btn ${p.liked ? 'liked' : ''}" data-action="toggle-like" data-post-id="${U.escAttr(p.id)}" title="赞">${icon('heart', 18)}<span class="act-count">${U.fmtCount(p.likeCount || 0)}</span></button>
      <button class="act-btn ${p.favorited ? 'favorited' : ''}" data-action="toggle-favorite" data-post-id="${U.escAttr(p.id)}" title="收藏">${icon('star', 18)}<span class="act-count">${p.favorited ? '已收藏' : '收藏'}</span></button>
      <button class="act-btn ${p.later ? 'latered' : ''}" data-action="toggle-later" data-post-id="${U.escAttr(p.id)}" title="稍后再看">${icon('bookmark', 18)}</button>
      <button class="act-btn share-act" data-action="share" data-post-id="${U.escAttr(p.id)}" title="复制链接">${icon('share', 18)}</button>
      <span class="post-read">${U.fmtCount(p.readCount || 0)} 阅读</span>
    </div>`;

  void range;
  if (inDetail) {
    return `<article class="post-card" style="border:none;box-shadow:none;padding:0;background:transparent;animation:none" data-post-id="${U.escAttr(p.id)}">
      ${renderPostHead(p, u, { inDetail, isSelf })}
      ${body}
      ${actions}
      ${renderHotComments(p)}
    </article>`;
  }
  return `<article class="post-card ${p.pinned ? 'pinned' : ''}" data-post-id="${U.escAttr(p.id)}">
    ${p.pinned ? `<div class="pin-flag">${icon('pin', 13)}置顶微博</div>` : ''}
    ${renderPostHead(p, u, { inDetail: false, isSelf })}
    ${body}
    ${renderHotComments(p)}
    ${actions}
  </article>`;
}

function renderPostHead(p, u, { inDetail, isSelf }) {
  const showFollow = state.mode === 'demo' && !isSelf && u.id && !String(u.id).startsWith('wb_unknown');
  const timeBtn = !inDetail ? `<button class="post-time" data-action="open-detail" data-post-id="${U.escAttr(p.id)}" title="查看详情">${U.esc(U.fmtTime(p.createdAt))}</button>` : `<span class="post-time">${U.esc(U.fmtTime(p.createdAt))}</span>`;
  return `<div class="post-head">
    <button data-action="profile" data-user-id="${U.escAttr(u.id)}" title="查看主页"><img class="avatar" src="${U.safeImg(u.avatar)}" alt=""></button>
    <div class="post-who">
      <div class="post-name-row">
        <button class="post-name" data-action="profile" data-user-id="${U.escAttr(u.id)}">${U.esc(u.name)}</button>
        ${u.verified ? `<span class="verified ${u.verified === 'blue' ? 'blue' : ''}" title="${U.escAttr(u.role || '认证用户')}">${VERIFIED}</span>` : ''}
        ${u.role && state.mode === 'demo' && u.id !== state.data.meId ? `<span class="chip chip-soft" style="font-weight:600">${U.esc(u.role)}</span>` : ''}
      </div>
      <div class="post-meta">
        ${timeBtn}
        <span class="dot">·</span>
        <span class="src">来自 ${U.esc(p.source || '微博')}</span>
        ${p.visibility === 1 ? '<span class="dot">·</span><span>仅自己可见</span>' : ''}
      </div>
    </div>
    <div class="post-head-actions">
      ${showFollow ? `<button class="follow-mini ${u.followed ? 'following' : ''}" data-action="follow" data-user-id="${U.escAttr(u.id)}">${u.followed ? '已关注' : '+ 关注'}</button>` : ''}
      <button class="more-btn" data-action="more-post" data-post-id="${U.escAttr(p.id)}" title="更多操作">${icon('more-h', 18)}</button>
    </div>
  </div>`;
}

// ===========================================================================
// 渲染：其它视图
// ===========================================================================
function emptyState(emoji, title, desc, actionsHTML = '') {
  return `<div class="empty-state"><div class="es-emoji">${emoji}</div><div class="es-title">${title}</div><div class="es-desc">${desc}</div>${actionsHTML}</div>`;
}

function emptyForRoute(name, params) {
  const inLive = state.mode === 'live';
  switch (name) {
    case 'home':
      return emptyState('🏠', '关注流空空的', '去「推荐」看看，或者发一条微博。', inLive ? '' : '<button class="btn btn-primary btn-sm" data-action="compose">发微博</button>');
    case 'hot':
      return emptyState('🔥', '暂时没有热门微博', inLive ? '开放平台接口返回了空列表。' : '去首页逛逛吧。');
    case 'mine':
      return emptyState('✍️', inLive ? '还没有发出微博' : '你还没有发过微博', inLive ? '在微博开放平台发一条试试。' : '2013 年第一版就能发 140 字，现在可以写 2000 字。', '<button class="btn btn-primary btn-sm" data-action="compose">发第一条微博</button>');
    case 'mentions':
      return emptyState('📮', '还没有人 @ 你', '在微博里被 @ 时，会出现在这里。');
    case 'favorites':
      return emptyState('⭐', inLive ? '开放平台收藏夹是空的' : '收藏夹还是空的', '在微博卡片右下角点星标，就能把喜欢的微博收进来。');
    case 'later':
      return emptyState('🔖', '稍后再看是空的', '刷到好内容来不及看？点书签图标先存起来。');
    case 'topic': {
      const tag = params?.tag || '';
      return emptyState('💬', '这个话题下还没有微博', inLive ? '开放平台搜索没有返回该话题的内容。' : '来当第一个发言的人？', `<button class="btn btn-primary btn-sm" data-action="compose" data-prefill="${U.escAttr(tag + ' ')}">参与话题</button>`);
    }
    case 'profile':
      return emptyState('🍃', 'TA 还没有发过微博', '换个主页看看，或者回首页。', '<button class="btn btn-primary btn-sm" data-action="nav" data-route="home">回首页</button>');
    case 'search':
      return emptyState('🔍', '没有找到相关微博', '换个关键词试试，或者切到「用户」「话题」看看。', '<button class="btn btn-primary btn-sm" data-action="search-tab" data-tab="users">去找人</button>');
    default:
      return emptyState('🍃', '这里什么都没有', '');
  }
}

function renderProfileHero(u) {
  const meId = me().id;
  const isMe = u.id === meId;
  return `<section class="profile-hero">
    <div class="ph-cover"></div>
    <div class="ph-body">
      <div class="ph-top">
        <img class="avatar xl" src="${U.safeImg(u.avatar)}" alt="">
        <div class="ph-actions">
          ${isMe
            ? `<button class="btn btn-primary btn-sm" data-action="compose">${icon('edit', 15)}发微博</button>`
            : `<button class="btn ${u.followed ? 'btn-ghost' : 'btn-primary'} btn-sm" data-action="follow" data-user-id="${U.escAttr(u.id)}">${u.followed ? '已关注' : '+ 关注'}</button>`}
          <button class="btn btn-ghost btn-sm" data-action="refresh">${icon('refresh', 15)}刷新</button>
        </div>
      </div>
      <div class="ph-name-row"><span class="ph-name">${U.esc(u.name)}</span>${u.verified ? `<span class="verified ${u.verified === 'blue' ? 'blue' : ''}">${VERIFIED}</span>` : ''}${u.role ? `<span class="chip chip-soft">${U.esc(u.role)}</span>` : ''}</div>
      <div class="ph-handle">@${U.esc(u.handle || '')}${u.live ? ' · 来自微博开放平台' : ''}</div>
      <div class="ph-bio">${U.esc(u.bio || '这个人很懒，什么都没写。')}</div>
      <div class="ph-stats">
        <span><b>${U.fmtCount(u.followers)}</b>粉丝</span>
        <span><b>${U.fmtCount(u.friends)}</b>关注</span>
        <span><b>${U.fmtCount(u.posts)}</b>微博</span>
        <span><b>${U.fmtCount(u.mutual)}</b>互粉</span>
      </div>
    </div>
  </section>`;
}

function renderNotifications() {
  if (state.mode === 'live') {
    return emptyState('📭', '开放平台接口不提供消息提醒', '微博开放平台的 v2 接口没有开放 @ / 评论 / 赞 的消息列表，切回离线演示账号可以体验完整的消息中心。', '<button class="btn btn-primary btn-sm" data-action="slot" data-switch-slot="0">切回演示账号</button>');
  }
  const list = [...state.data.notifications].sort(byNew);
  if (!list.length) return emptyState('🔔', '暂时没有新消息', '有人 @ 你、评论或赞你时，会出现在这里。');
  return `<div class="notif-list">${list.map((n) => {
    const meta = NOTIF_META[n.type] || NOTIF_META.comment;
    const u = getUser(n.userId);
    const post = n.postId ? getPost(n.postId) : null;
    const quote = post ? `<span class="notif-quote" style="display:block">${U.esc(String(post.text || '').replace(/\s+/g, ' ').slice(0, 80))}${String(post.text || '').length > 80 ? '…' : ''}</span>` : '';
    return `<button class="notif-item ${n.read ? '' : 'unread'}" data-action="notif" data-id="${U.escAttr(n.id)}">
      <span class="notif-ic ${n.type}">${icon(meta.icon, 17)}</span>
      <span class="notif-body">
        <span class="notif-text" style="display:block"><b>${U.esc(u.name)}</b> ${U.esc(n.text)}</span>
        ${quote}
        <span class="notif-meta" style="display:block">${U.esc(U.fmtTime(n.createdAt))} · ${meta.label}</span>
      </span>
    </button>`;
  }).join('')}</div>`;
}

function renderDrafts() {
  const drafts = [...state.data.drafts].sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt));
  if (!drafts.length) {
    return emptyState('📝', '草稿箱是空的', '发布器里点「存草稿」，或者直接关掉写了一半的窗口，内容会帮你留着。', '<button class="btn btn-primary btn-sm" data-action="compose">写一条新微博</button>');
  }
  return `<div class="feed-list">${drafts.map((dr) => `<div class="queue-card" data-draft-id="${U.escAttr(dr.id)}">
    <div class="queue-meta"><span class="chip chip-soft">草稿</span><span>上次编辑于 ${U.esc(U.fmtDateTime(dr.updatedAt || dr.createdAt))}</span></div>
    <div class="queue-text">${U.esc(dr.text)}</div>
    ${dr.images?.length ? `<div class="queue-thumbs">${dr.images.slice(0, 9).map((im) => `<img src="${U.safeImg(typeof im === 'string' ? im : im.dataUrl)}" alt="">`).join('')}</div>` : ''}
    <div class="queue-actions">
      <button class="btn btn-ghost btn-sm" data-action="delete-draft" data-id="${U.escAttr(dr.id)}">${icon('trash', 14)}删除</button>
      <button class="btn btn-primary btn-sm" data-action="edit-draft" data-id="${U.escAttr(dr.id)}">${icon('edit', 14)}继续编辑</button>
    </div>
  </div>`).join('')}</div>`;
}

function renderScheduled() {
  const list = [...state.data.scheduled].sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));
  if (!list.length) {
    return emptyState('⏰', '没有待发布的定时微博', '发布器里点「定时发」，时间一到就会自动发出——这个功能 2013 年的 v0.1.1 就有了。', '<button class="btn btn-primary btn-sm" data-action="compose">新建定时微博</button>');
  }
  return `<div class="feed-list">${list.map((s) => `<div class="queue-card" data-scheduled-id="${U.escAttr(s.id)}">
    <div class="queue-meta"><span class="chip chip-boil">待发布</span><span>${U.esc(U.fmtDateTime(s.scheduledAt))}</span><span>·</span><span>还有 <span class="countdown" data-countdown="${U.escAttr(s.scheduledAt)}">${U.esc(U.fmtCountdown(s.scheduledAt))}</span></span></div>
    <div class="queue-text">${U.esc(s.text)}</div>
    ${s.images?.length ? `<div class="queue-thumbs">${s.images.slice(0, 9).map((im) => `<img src="${U.safeImg(typeof im === 'string' ? im : im.dataUrl)}" alt="">`).join('')}</div>` : ''}
    <div class="queue-actions">
      <button class="btn btn-ghost btn-sm" data-action="cancel-scheduled" data-id="${U.escAttr(s.id)}">${icon('close', 14)}取消定时</button>
    </div>
  </div>`).join('')}</div>`;
}

function renderSearchUsers() {
  const q = String(state.route.params.q || '').trim().toLowerCase();
  const users = allUsers().filter((u) => [u.name, u.handle, u.bio, u.role].some((x) => String(x || '').toLowerCase().includes(q)));
  if (!users.length) return emptyState('👤', '没有找到相关用户', '换个名字再试试。');
  return `<div class="user-card-list">${users.map((u) => {
    const isSelf = u.id === me().id;
    return `<div class="user-card">
      <button data-action="profile" data-user-id="${U.escAttr(u.id)}"><img class="avatar" src="${U.safeImg(u.avatar)}" alt=""></button>
      <div class="uc-main">
        <button class="uc-name" data-action="profile" data-user-id="${U.escAttr(u.id)}" style="display:flex">${U.esc(u.name)}${u.verified ? `<span class="verified ${u.verified === 'blue' ? 'blue' : ''}">${VERIFIED}</span>` : ''}${u.role ? `<span class="chip chip-soft" style="font-weight:600">${U.esc(u.role)}</span>` : ''}</button>
        <div class="uc-bio">${U.esc(u.bio || '')}</div>
        <div class="uc-meta">粉丝 ${U.fmtCount(u.followers)} · 关注 ${U.fmtCount(u.friends)} · 微博 ${U.fmtCount(u.posts)}</div>
      </div>
      ${isSelf ? '<span class="chip chip-soft">我自己</span>' : `<button class="follow-mini ${u.followed ? 'following' : ''}" data-action="follow" data-user-id="${U.escAttr(u.id)}">${u.followed ? '已关注' : '+ 关注'}</button>`}
    </div>`;
  }).join('')}</div>`;
}

function renderSearchTopics() {
  const q = String(state.route.params.q || '').trim().toLowerCase();
  const list = (state.data.trends || []).filter((t) => [t.tag, t.desc].some((x) => String(x || '').toLowerCase().includes(q)));
  const extra = `<div class="queue-card">
    <div class="queue-meta"><span class="chip chip-rec">发起话题</span></div>
    <div class="queue-text">没有找到想聊的话题？直接带 #${U.esc(state.route.params.q || '')}# 发一条微博，就是新话题。</div>
    <div class="queue-actions"><button class="btn btn-primary btn-sm" data-action="compose" data-prefill="#${U.escAttr(state.route.params.q || '')}# ">带这个话题发微博</button></div>
  </div>`;
  if (!list.length) return `<div class="feed-list">${emptyState('🏷️', '没有找到相关话题', '可以自己发起一个。')}${extra}</div>`;
  return `<div class="feed-list">${list.map((t) => {
    const kindClass = { 沸: 'chip-hot', 热: 'chip-boil', 新: 'chip-new', 荐: 'chip-rec' }[t.kind] || '';
    return `<div class="queue-card">
      <div class="queue-meta"><span class="trend-item r${t.rank} chip" style="background:var(--brand-soft);color:var(--brand-strong)">NO.${t.rank}</span>${t.kind ? `<span class="chip ${kindClass}">${U.esc(t.kind)}</span>` : ''}<span>${U.esc(t.reads)} 阅读</span></div>
      <div class="queue-text"><b>${U.esc(t.tag)}</b> — ${U.esc(t.desc)}</div>
      <div class="queue-actions"><button class="btn btn-soft btn-sm" data-action="topic" data-topic="${U.escAttr(t.tag)}">查看话题</button></div>
    </div>`;
  }).join('')}${extra}</div>`;
}

// ===========================================================================
// 渲染：视图
// ===========================================================================
function skeletonHTML(n = 4) {
  return Array.from({ length: n }).map(() => `<div class="skeleton-card"><div class="sk-head"><div class="sk-avatar"></div><div style="flex:1"><div class="sk-line" style="width:32%"></div><div class="sk-line" style="width:22%"></div></div></div><div class="sk-line" style="width:96%"></div><div class="sk-line" style="width:88%"></div><div class="sk-line" style="width:60%"></div></div>`).join('');
}

function liveFeedKey() {
  const r = state.route;
  let extra = '';
  if (r.name === 'home') extra = '|' + state.ui.homeTab;
  if (r.name === 'following') extra = '|' + (r.params.groupId || '');
  if (r.name === 'profile') extra = '|' + (r.params.userId || '');
  if (r.name === 'search' || r.name === 'topic') extra = '|' + encodeURIComponent(r.params.q || r.params.tag || '');
  return r.name + extra;
}

function liveEndpointSpec() {
  const r = state.route;
  const count = 30;
  switch (r.name) {
    case 'following':
      if (r.params.groupId) return { endpoint: 'friendships/groups/timeline', params: { list_id: r.params.groupId, count } };
      return null;
    case 'home':
      return state.ui.homeTab === 'recommend'
        ? { endpoint: 'statuses/public_timeline', params: { count } }
        : { endpoint: 'statuses/home_timeline', params: { count } };
    case 'hot': return { endpoint: 'statuses/public_timeline', params: { count } };
    case 'mine': return { endpoint: 'statuses/user_timeline', params: { uid: state.account?.uid, count } };
    case 'mentions': return { endpoint: 'statuses/mentions', params: { count } };
    case 'favorites': return { endpoint: 'favorites/favorites', params: { count } };
    case 'search': return { endpoint: 'search/statuses', params: { q: r.params.q || '', count } };
    case 'topic': return { endpoint: 'search/statuses', params: { q: r.params.tag || '', count } };
    case 'profile': return { endpoint: 'statuses/user_timeline', params: { uid: String(r.params.userId || '').replace(/^wb_/, ''), count } };
    default: return null;
  }
}

function liveSupports(routeName) {
  return ['home', 'following', 'hot', 'mine', 'mentions', 'favorites', 'search', 'topic', 'profile'].includes(routeName);
}

async function fetchLiveGroupTimeline(groupId) {
  let firstErr = null;
  try {
    const data = await wb.weibo.call({ token: state.token, endpoint: 'friendships/groups/timeline', params: { list_id: groupId, count: 30 }, method: 'GET' });
    return { raw: Live.extractPostList('following', data), source: '分组接口' };
  } catch (err) { firstErr = err; }
  // 分组时间线属于高级接口：没权限（10014）时退化为「分组成员 + 关注流过滤」
  let ids = new Set();
  try {
    const mem = await wb.weibo.call({ token: state.token, endpoint: 'friendships/groups/members', params: { list_id: groupId, count: 100 }, method: 'GET' });
    for (const u of Live.extractGroupMembers(mem)) ids.add(String(u.rawId || ''));
  } catch (err) {
    throw new Error(`${msgOf(firstErr)}；分组时间线与分组成员接口都不可用：${msgOf(err)}`);
  }
  if (!ids.size) throw new Error(`${msgOf(firstErr)}；分组成员接口也没有返回成员`);
  const data = await wb.weibo.call({ token: state.token, endpoint: 'statuses/home_timeline', params: { count: 100 }, method: 'GET' });
  const raw = Live.extractPostList('home', data).filter((st) => ids.has(String(st?.user?.idstr || st?.user?.id || '')));
  return { raw, source: '关注流 · 按分组成员过滤（分组/成员接口无高级权限，已自动降级）' };
}

async function ensureLiveFeed(force = false) {
  if (state.mode !== 'live') return;
  const key = liveFeedKey();
  const entry = state.live.feeds[key] || (state.live.feeds[key] = { posts: [], loading: false, loaded: false, error: null, hasMore: false, maxId: null });
  if (entry.loading) return;
  if (entry.loaded && !force) return;

  entry.loading = true;
  entry.loaded = false;
  entry.error = null;
  if (force) { entry.posts = []; entry.hasMore = false; entry.maxId = null; }

  const spec = liveEndpointSpec();
  if (!spec) { entry.loading = false; entry.loaded = true; entry.error = '当前视图暂不支持实时加载'; if (liveFeedKey() === key) renderView(); return; }
  if (!state.token) { entry.loading = false; entry.loaded = true; entry.error = '登录已过期，请打开登录窗口重新授权'; if (liveFeedKey() === key) renderView(); return; }

  renderView();
  try {
    let raw;
    if (spec.endpoint === 'friendships/groups/timeline') {
      const r = await fetchLiveGroupTimeline(spec.params.list_id);
      raw = r.raw;
      entry.note = r.source;
    } else {
      const data = await wb.weibo.call({ token: state.token, endpoint: spec.endpoint, params: spec.params, method: 'GET' });
      raw = Live.extractPostList(state.route.name, data);
      entry.note = '';
    }
    const norm = raw.map((st) => Live.normalizeStatus(st));
    for (const n of norm) {
      for (const u of n.users) state.live.users[u.id] = state.live.users[u.id] || u;
      state.live.posts[n.post.id] = n.post;
    }
    const existing = new Set(entry.posts.map((p) => p.id));
    const fresh = norm.map((n) => n.post).filter((p) => !existing.has(p.id));
    entry.posts.push(...fresh);
    entry.loaded = true;
    entry.hasMore = raw.length >= 15 && fresh.length > 0;
    if (raw.length) entry.maxId = String(raw[raw.length - 1].idstr || raw[raw.length - 1].id || '');
    if (state.route.name === 'profile' && state.route.params.userId) {
      ensureLiveUser(state.route.params.userId).catch(() => {});
    }
  } catch (err) {
    entry.error = msgOf(err);
    entry.loaded = true;
  }
  entry.loading = false;
  state.ui.lastLiveRefresh = Date.now();
  if (liveFeedKey() === key) renderView();
}

async function ensureLiveUser(userId) {
  if (state.mode !== 'live' || !state.token || !userId) return null;
  if (state.live.users[userId]) return state.live.users[userId];
  try {
    const data = await wb.weibo.call({ token: state.token, endpoint: 'users/show', params: { uid: String(userId).replace(/^wb_/, '') }, method: 'GET' });
    const u = Live.normalizeUser(data);
    if (u) {
      state.live.users[u.id] = u;
      if (state.route.name === 'profile' && state.route.params.userId === u.id) renderViewOnly();
    }
    return u;
  } catch { return null; }
}

async function loadMoreLive() {
  const key = liveFeedKey();
  const entry = state.live.feeds[key];
  if (!entry || entry.loading) return;
  const spec = liveEndpointSpec();
  if (!spec || !state.token) return;
  const params = { ...spec.params };
  if (spec.endpoint === 'favorites/favorites') { toast('开放平台收藏接口不支持翻页，已经到底了', 'info'); return; }
  if (spec.endpoint === 'friendships/groups/timeline') { toast('分组时间线暂不支持翻页，已经到底了', 'info'); return; }
  if (spec.endpoint === 'search/statuses') { params.page = 2 + Math.floor(entry.posts.length / 20); }
  else if (entry.maxId) { params.max_id = entry.maxId; }
  entry.loading = true;
  if (liveFeedKey() === key) renderView();
  try {
    const data = await wb.weibo.call({ token: state.token, endpoint: spec.endpoint, params, method: 'GET' });
    const raw = Live.extractPostList(state.route.name, data);
    const norm = raw.map((st) => Live.normalizeStatus(st));
    for (const n of norm) {
      for (const u of n.users) state.live.users[u.id] = state.live.users[u.id] || u;
      state.live.posts[n.post.id] = n.post;
    }
    const existing = new Set(entry.posts.map((p) => p.id));
    const fresh = norm.map((n) => n.post).filter((p) => !existing.has(p.id));
    entry.posts.push(...fresh);
    entry.hasMore = raw.length >= 10 && fresh.length > 0;
    if (raw.length) entry.maxId = String(raw[raw.length - 1].idstr || raw[raw.length - 1].id || '');
    if (!fresh.length) entry.hasMore = false;
  } catch (err) {
    toast('加载更多失败：' + msgOf(err), 'error');
  }
  entry.loading = false;
  if (liveFeedKey() === key) renderView();
}

async function ensureLiveGroups(force = false) {
  if (state.mode !== 'live') return;
  if (state.live.groupsLoading) return;
  if (state.live.groupsLoaded && !force) return;
  if (!state.token) { state.live.groupsError = '登录已过期，请重新授权'; state.live.groupsLoaded = true; return; }
  state.live.groupsLoading = true;
  state.live.groupsError = null;
  if (force) { state.live.groupsLoaded = false; state.live.groups = []; }
  if (state.route.name === 'following') renderView();
  try {
    const data = await wb.weibo.call({ token: state.token, endpoint: 'friendships/groups', params: {}, method: 'GET' });
    state.live.groups = Live.extractGroupList(data);
    state.live.groupsLoaded = true;
  } catch (err) {
    state.live.groupsError = msgOf(err);
    state.live.groupsLoaded = true;
  }
  state.live.groupsLoading = false;
  if (state.route.name === 'following' && !state.route.params.groupId) renderViewOnly();
}

async function ensureLiveNotifs(force = false) {
  if (state.mode !== 'live') return;
  const nf = state.live.notifs;
  if (!nf || nf.loading) return;
  if (nf.loaded && !force) return;
  if (!state.token) { nf.error = '登录已过期，请重新授权'; nf.loaded = true; return; }
  nf.loading = true; nf.error = null;
  if (force) { nf.comments = null; nf.mentions = null; nf.loaded = false; }
  if (state.route.name === 'notifications') renderView();
  const [cr, mr] = await Promise.allSettled([
    wb.weibo.call({ token: state.token, endpoint: 'comments/to_me', params: { count: 50 }, method: 'GET' }),
    wb.weibo.call({ token: state.token, endpoint: 'statuses/mentions', params: { count: 30 }, method: 'GET' }),
  ]);
  const errs = [];
  if (cr.status === 'fulfilled') {
    const raw = Array.isArray(cr.value?.comments) ? cr.value.comments : [];
    const out = [];
    for (const c of raw) {
      const n = Live.normalizeComment(c);
      if (n.user) state.live.users[n.user.id] = state.live.users[n.user.id] || n.user;
      // comments/to_me 每条评论带 status 原帖：缓存成可打开的微博，点通知直接看详情
      if (c.status) {
        const ns = Live.normalizeStatus(c.status);
        for (const u of ns.users) state.live.users[u.id] = state.live.users[u.id] || u;
        state.live.posts[ns.post.id] = ns.post;
        n.comment.statusId = ns.post.id;
        n.comment.statusText = ns.post.text || '';
      }
      out.push(n.comment);
    }
    nf.comments = out;
  } else { errs.push('评论：' + msgOf(cr.reason)); nf.comments = []; }
  if (mr.status === 'fulfilled') {
    const raw = Live.extractPostList('mentions', mr.value);
    const norm = raw.map((st) => Live.normalizeStatus(st));
    for (const n of norm) {
      for (const u of n.users) state.live.users[u.id] = state.live.users[u.id] || u;
      state.live.posts[n.post.id] = n.post;
    }
    nf.mentions = norm.map((n) => n.post);
  } else { errs.push('@：' + msgOf(mr.reason)); nf.mentions = []; }
  nf.error = errs.length ? errs.join('；') : null;
  nf.loaded = true;
  nf.loading = false;
  if (state.route.name === 'notifications') { renderView(); renderCenterTop(); }
}

function renderLiveNotifications() {
  const nf = state.live.notifs;
  if (!nf) return '';
  if (nf.loading && !nf.loaded) return skeletonHTML(4);
  if (nf.error && !nf.comments && !nf.mentions) {
    return emptyState('📭', '开放平台消息加载失败', U.esc(nf.error) + '<br>请确认应用有 comments/to_me 与 statuses/mentions 的权限。', `<button class="btn btn-primary btn-sm" data-action="retry-notifs">${icon('refresh', 15)}重试</button>`);
  }
  const tab = nf.tab === 'mentions' ? 'mentions' : 'comments';
  const comments = nf.comments || [];
  const mentions = nf.mentions || [];
  const tabsHTML = `<div class="seg" style="margin-bottom:14px">
    <button class="${tab === 'comments' ? 'active' : ''}" data-action="live-notif-tab" data-tab="comments">评论我的 · ${comments.length}</button>
    <button class="${tab === 'mentions' ? 'active' : ''}" data-action="live-notif-tab" data-tab="mentions">@ 提到我 · ${mentions.length}</button>
  </div>`;
  if (tab === 'comments') {
    if (!comments.length) return tabsHTML + emptyState('💬', nf.error ? '评论列表加载失败' : '还没有人评论我的微博', nf.error ? U.esc(nf.error) : '来自微博开放平台 comments/to_me：别人在我发出的微博下留下的真实评论会出现在这里。');
    return tabsHTML + `<div class="notif-list">${comments.map((c) => {
      const u = getUser(c.authorId);
      const post = c.statusId ? getPost(c.statusId) : null;
      const quote = c.statusText ? `<span class="notif-quote" style="display:block">${U.esc(String(c.statusText).replace(/\s+/g, ' ').slice(0, 80))}${String(c.statusText).length > 80 ? '…' : ''}</span>` : '';
      return `<button class="notif-item unread" data-action="live-notif-open" data-post-id="${U.escAttr(c.statusId || '')}">
        <span class="notif-ic comment">${icon('comment', 17)}</span>
        <span class="notif-body">
          <span class="notif-text" style="display:block"><b>${U.esc(u.name)}</b> 评论了我的微博：${U.esc(c.text || '')}</span>
          ${quote}
          <span class="notif-meta" style="display:block">${U.esc(U.fmtTime(c.createdAt))} · 真实评论${post ? '' : ''}</span>
        </span>
      </button>`;
    }).join('')}</div>`;
  }
  if (!mentions.length) return tabsHTML + emptyState('📣', nf.error ? '@ 列表加载失败' : '最近没有新的 @', nf.error ? U.esc(nf.error) : '来自微博开放平台 statuses/mentions：别人在微博里 @ 你的内容会出现在这里。');
  return tabsHTML + `<div class="feed-list">${mentions.map((p) => renderPostCard(p)).join('')}</div>`;
}

function renderFollowingGroups() {
  if (state.mode !== 'live') {
    const u = me();
    return `<div style="padding:4px 2px 14px;color:var(--text-2);font-size:13px">当前是离线演示账号。到左下角登录窗口绑定真实微博账号后，「我的关注」会读取微博真实关注分组与分组时间线。演示账号：@${U.esc(u?.name || '')}</div>`;
  }
  if (state.live.groupsLoading && !state.live.groups.length) return skeletonHTML(3);
  if (state.live.groupsError && !state.live.groups.length) {
    return emptyState('👥', '关注分组加载失败', U.esc(state.live.groupsError) + '<br>分组接口（friendships/groups）属于高级权限；没有权限时仍可用「首页 → 关注」刷关注流。', `<button class="btn btn-primary btn-sm" data-action="retry-groups">${icon('refresh', 15)}重试</button><button class="btn btn-ghost btn-sm" data-action="open-login">重新授权</button>`);
  }
  const groups = state.live.groups;
  const members = Object.values(state.live.users).slice(0, 8);
  const cards = groups.map((g) => `<div class="group-card">
    <div class="gc-top"><div class="gc-icon">${icon('users', 18)}</div><div><div class="gc-name">${U.esc(g.name)}</div><div class="gc-count">${U.esc(String(g.count || 0))} 位博主</div></div></div>
    <div class="gc-desc">分组时间线来自微博开放平台，按分组只看你关心的人。</div>
    <div class="gc-foot"><span class="chip chip-soft">分组 #${U.esc(g.id)}</span><button class="btn btn-primary btn-sm" data-action="following-group" data-group-id="${U.escAttr(g.id)}">进入分组</button></div>
  </div>`).join('');
  return `<div class="following-wrap">
    <div class="following-hero">
      <div><div class="fh-title">我的关注</div><div class="fh-sub">共 ${groups.length} 个真实分组 · 数据来自微博开放平台 <code>friendships/groups</code></div></div>
      <div class="fh-actions"><button class="btn btn-soft btn-sm" data-action="nav" data-route="home">${icon('home', 15)}刷关注流</button><button class="btn btn-ghost btn-sm" data-action="retry-groups">${icon('refresh', 15)}刷新分组</button></div>
    </div>
    ${groups.length ? `<div class="following-grid">${cards}</div>` : `<div class="empty-state" style="padding:36px 16px"><div class="es-emoji">👥</div><div class="es-title">还没有关注分组</div><div class="es-desc">在微博里给关注的人建分组后，这里会自动出现；也可以直接回首页刷关注流。</div></div>`}
    ${members.length ? `<div class="following-members"><div class="fm-title">时间线里出现的博主</div><div class="fm-list">${members.map((u) => `<button class="fm-item" data-action="profile" data-user-id="${U.escAttr(u.id)}"><img class="avatar sm" src="${U.safeImg(u.avatar)}" alt=""><span>${U.esc(u.name)}</span></button>`).join('')}</div></div>` : ''}
  </div>`;
}

function renderLiveFeed(prefix = '') {
  const r = state.route;
  const key = liveFeedKey();
  const entry = state.live.feeds[key];
  if (!entry) {
    ensureLiveFeed();
    return;
  }
  if (entry.loading && !entry.posts.length) {
    els.view.innerHTML = prefix + skeletonHTML(4);
    return;
  }
  if (entry.error && !entry.posts.length) {
    els.view.innerHTML = prefix + emptyState('📡', '开放平台数据加载失败', `${U.esc(entry.error)}<br>常见原因：没有申请对应接口的高级权限（错误码 10014）、Access Token 过期，或回调地址没有配置好。`, `<button class="btn btn-primary btn-sm" data-action="retry-live">${icon('refresh', 15)}重试</button><button class="btn btn-ghost btn-sm" data-action="open-login">重新授权 / 切换账号</button>`);
    return;
  }
  let posts = entry.posts;
  if (r.name === 'home' && state.ui.sort === 'hot') posts = [...posts].sort((a, b) => heat(b) - heat(a));
  if (!posts.length) {
    els.view.innerHTML = prefix + emptyState('🌤️', '这里还没有微博', '开放平台接口返回了空列表：可能是账号还没发过微博，或者当前应用没有这个接口的权限。', '<button class="btn btn-primary btn-sm" data-action="retry-live">重新加载</button>');
    return;
  }
  const hl = (r.name === 'search') ? (r.params.q || '') : (r.name === 'topic' ? (r.params.tag || '') : '');
  const cards = posts.map((p) => renderPostCard(p, { highlight: hl })).join('');
  const noteText = entry.note ? ` · ${U.esc(entry.note)}` : '';
  const more = entry.loading
    ? `<button class="load-more-btn" disabled>正在加载…</button>`
    : entry.hasMore
      ? `<button class="load-more-btn" data-action="load-more-live">加载更多</button>`
      : `<div class="pager-legacy" style="padding-top:14px">已经到底了 · 数据来自微博开放平台${noteText}</div>`;
  els.view.innerHTML = prefix + `<div class="feed-list">${cards}</div>` + more;
}

function renderView() {
  const r = state.route;
  const params = r.params || {};
  const view = els.view;

  if (r.name === 'notifications') {
    if (state.mode === 'live') { ensureLiveNotifs(); view.innerHTML = renderLiveNotifications(); return; }
    view.innerHTML = renderNotifications(); return;
  }
  if (r.name === 'drafts') { view.innerHTML = renderDrafts(); return; }
  if (r.name === 'scheduled') { view.innerHTML = renderScheduled(); return; }

  if (r.name === 'home' || r.name === 'following' || r.name === 'hot' || r.name === 'mine' || r.name === 'mentions' || r.name === 'favorites' || r.name === 'later' || r.name === 'topic' || r.name === 'profile' || r.name === 'search') {
    if (r.name === 'search') {
      if (!String(params.q || '').trim()) {
        view.innerHTML = emptyState('🔎', '想搜点什么？', '在顶部搜索框输入关键词，回车即可。可以搜微博正文、用户名、话题，也可以直接搜「桌面微博」。');
        return;
      }
      if (state.ui.searchTab === 'users') { view.innerHTML = renderSearchUsers(); return; }
      if (state.ui.searchTab === 'topics') { view.innerHTML = renderSearchTopics(); return; }
    }

    if (r.name === 'following' && !params.groupId) {
      if (state.mode === 'live') { ensureLiveGroups(); els.view.innerHTML = renderFollowingGroups(); return; }
      els.view.innerHTML = renderFollowingGroups(); return;
    }
    const prefix = r.name === 'profile' ? renderProfileHero(getUser(params.userId)) : '';

    if (state.mode === 'live' && liveSupports(r.name)) {
      renderLiveFeed(prefix);
      return;
    }

    const list = computeFeed(r.name, params);
    if (!list.length) { view.innerHTML = prefix + emptyForRoute(r.name, params); return; }
    const { items, total, page, pageCount } = paginate(list);
    const hl = r.name === 'search' ? (params.q || '') : (r.name === 'topic' ? (params.tag || '') : '');
    const cards = items.map((p) => renderPostCard(p, { highlight: hl })).join('');
    const pager = pageCount > 1 || total > PAGE_SIZE ? pagerHTML(page, pageCount, total) : `<div class="pager-legacy" style="padding-top:16px">共 ${total} 条 · 已经到底了</div>`;
    view.innerHTML = prefix + `<div class="feed-list">${cards}</div>` + pager;
    return;
  }
  view.innerHTML = emptyState('🍃', '找不到这个页面', '点左边的「首页」回去吧。');
}

function renderCenterTopSafe() {
  if (els.centerTop) renderCenterTop();
}

function renderAll() {
  applyAppearance();
  renderTitlebar();
  renderSidebar();
  renderCenterTop();
  renderView();
  renderRight();
}

function refreshAll() {
  applyAppearance();
  renderTitlebar();
  renderSidebar();
  renderCenterTop();
  renderView();
  renderRight();
}

function renderViewOnly() {
  renderCenterTopSafe();
  renderView();
  renderRight();
}

// ===========================================================================
// 导航
// ===========================================================================
function navigate(name, params = {}, opts = {}) {
  const same = state.route.name === name && JSON.stringify(state.route.params) === JSON.stringify(params);
  closePopMenu();
  if (!opts.replace && !same) state.history.push({ name: state.route.name, params: state.route.params });
  if (state.history.length > 40) state.history.shift();
  state.route = { name, params };
  if (!opts.keepPage) state.ui.page = 1;
  if (name === 'search' && !same) state.ui.searchTab = 'all';
  if (name === 'drafts' || name === 'scheduled') state.ui.page = 1;
  const input = document.getElementById('global-search');
  if (input) input.value = name === 'search' ? (params.q || '') : '';
  if (els.feedScroll) els.feedScroll.scrollTop = 0;
  renderSidebar();
  renderCenterTop();
  renderView();
  if (name === 'profile' && state.mode === 'live') ensureLiveUser(params.userId);
  if (name === 'search' && state.mode === 'live') { /* handled by renderView→ensureLiveFeed */ }
}

function goBack() {
  const prev = state.history.pop();
  if (prev) navigate(prev.name, prev.params, { replace: true, keepPage: false });
  else navigate('home');
}

function openProfile(userId) {
  if (!userId) return;
  if (userId === me().id && state.mode === 'demo') { navigate('profile', { userId }); return; }
  navigate('profile', { userId });
}

function jumpToPage(val) {
  const raw = String(val == null ? '' : val).trim();
  const q = Number(raw);
  if (!raw || !Number.isFinite(q) || q !== Math.floor(q)) {
    toast('请输入数字页码', 'error');
    return;
  }
  const list = computeFeed(state.route.name, state.route.params);
  const pageCount = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  if (q < 1 || q > pageCount) {
    toast(`页码要在 1 - ${pageCount} 之间`, 'error');
    return;
  }
  state.ui.page = q;
  els.feedScroll.scrollTop = 0;
  renderCenterTop();
  renderView();
}

// ===========================================================================
// 动作：互动
// ===========================================================================
function syncPostButtons(p) {
  const sel = (action) => `[data-action="${action}"][data-post-id="${cssEsc(p.id)}"]`;
  document.querySelectorAll(sel('toggle-like')).forEach((b) => {
    b.classList.toggle('liked', !!p.liked);
    const c = b.querySelector('.act-count');
    if (c) c.textContent = U.fmtCount(p.likeCount || 0);
  });
  document.querySelectorAll(sel('toggle-favorite')).forEach((b) => {
    b.classList.toggle('favorited', !!p.favorited);
    const c = b.querySelector('.act-count');
    if (c) c.textContent = p.favorited ? '已收藏' : '收藏';
  });
  document.querySelectorAll(sel('toggle-later')).forEach((b) => b.classList.toggle('latered', !!p.later));
  document.querySelectorAll(sel('open-repost')).forEach((b) => {
    b.classList.toggle('reposted', !!p.repostedByMe);
    const c = b.querySelector('.act-count');
    if (c) c.textContent = U.fmtCount(p.repostCount || 0);
  });
}

function syncCommentCount(p) {
  document.querySelectorAll(`[data-action="open-detail"][data-post-id="${cssEsc(p.id)}"]`).forEach((b) => {
    const c = b.querySelector('.act-count');
    if (c && b.classList.contains('act-btn')) c.textContent = U.fmtCount(commentCountOf(p));
  });
  document.querySelectorAll(`.hc-more[data-post-id="${cssEsc(p.id)}"]`).forEach((b) => {
    b.textContent = `查看全部 ${commentCountOf(p)} 条评论`;
  });
}

async function toggleLike(postId) {
  const p = getPost(postId);
  if (!p) return;
  if (state.mode === 'live' && p.isLive) {
    if (!state.token) { toast('登录已过期，请重新授权', 'error'); return; }
    try {
      await wb.weibo.call({ token: state.token, endpoint: p.liked ? 'attitudes/destroy' : 'attitudes/create', params: { id: postId }, method: 'POST' });
      p.liked = !p.liked;
      p.likeCount = Math.max(0, (p.likeCount || 0) + (p.liked ? 1 : -1));
      syncPostButtons(p);
    } catch (err) {
      toast('赞操作失败：' + msgOf(err) + '（点赞接口需要在微博开放平台申请对应权限）', 'error');
    }
    return;
  }
  p.liked = !p.liked;
  p.likeCount = Math.max(0, (p.likeCount || 0) + (p.liked ? 1 : -1));
  if (!p.isLive) save();
  syncPostButtons(p);
}

async function toggleFavorite(postId) {
  const p = getPost(postId);
  if (!p) return;
  if (state.mode === 'live' && p.isLive) {
    if (!state.token) { toast('登录已过期，请重新授权', 'error'); return; }
    const target = !p.favorited;
    try {
      await wb.weibo.call({ token: state.token, endpoint: target ? 'favorites/create' : 'favorites/destroy', params: { id: postId }, method: 'POST' });
      p.favorited = target;
      syncPostButtons(p);
      toast(p.favorited ? '已收藏到微博收藏夹' : '已取消收藏', 'success');
      if (state.route.name === 'favorites') { const f = state.live.feeds[liveFeedKey()]; if (f) f.loaded = false; ensureLiveFeed(); }
    } catch (err) {
      toast('收藏操作失败：' + msgOf(err), 'error');
    }
    return;
  }
  p.favorited = !p.favorited;
  if (!p.isLive) save();
  syncPostButtons(p);
  toast(p.favorited ? '已收藏，可在「我的收藏」里找到' : '已取消收藏', 'info');
  if (state.route.name === 'favorites') renderViewOnly();
  renderSidebar();
}

function toggleLater(postId) {
  const p = getPost(postId);
  if (!p) return;
  p.later = !p.later;
  if (!p.isLive) save();
  syncPostButtons(p);
  toast(p.later ? '已加入「稍后再看」' : '已从「稍后再看」移除', 'info');
  if (state.route.name === 'later') renderViewOnly();
}

async function toggleFollow(userId) {
  const u = getUser(userId);
  if (!u || !u.id) return;
  if (state.mode === 'live') {
    if (!state.token) { toast('登录已过期，请重新授权', 'error'); return; }
    try {
      await wb.weibo.call({ token: state.token, endpoint: u.followed ? 'friendships/destroy' : 'friendships/create', params: { uid: String(userId).replace(/^wb_/, '') }, method: 'POST' });
      u.followed = !u.followed;
      toast(u.followed ? `已关注 @${u.name}` : `已取消关注 @${u.name}`, 'success');
      renderViewOnly();
    } catch (err) {
      toast('操作失败：' + msgOf(err), 'error');
    }
    return;
  }
  u.followed = !u.followed;
  save();
  toast(u.followed ? `已关注 @${u.name}` : `已取消关注 @${u.name}`, 'info');
  renderViewOnly();
}

function vote(postId, idx) {
  const p = getPost(postId);
  if (!p || !p.poll || p.poll.voted != null) return;
  const poll = p.poll;
  if (idx < 0 || idx >= poll.options.length) return;
  poll.voted = idx;
  poll.options[idx].votes = (poll.options[idx].votes || 0) + 1;
  poll.total = poll.options.reduce((s, o) => s + (o.votes || 0), 0);
  save();
  toast('投票成功', 'success');
  renderViewOnly();
  if (state.ui.modal && state.ui.modal.type === 'detail') modals.render();
}

function sharePost(postId) {
  const p = getPost(postId);
  if (!p) return;
  const url = state.mode === 'live' ? `https://m.weibo.cn/detail/${p.id}` : `https://weibo.com/demo/${p.id}`;
  copyText(url).then((ok) => {
    toast(ok ? (state.mode === 'live' ? '微博链接已复制到剪贴板' : '演示链接已复制到剪贴板（离线演示）') : '复制失败', ok ? 'success' : 'error');
  });
}

async function deletePost(postId) {
  const p = getPost(postId);
  if (!p) return;
  if (state.mode === 'live' && p.isLive) {
    if (!state.token) { toast('登录已过期，请重新授权', 'error'); return; }
    if (!window.confirm('从微博服务器删除这条微博？删除后不可恢复。')) return;
    try {
      await wb.weibo.call({ token: state.token, endpoint: 'statuses/destroy', params: { id: postId }, method: 'POST' });
      delete state.live.posts[postId];
      delete state.live.comments[postId];
      for (const entry of Object.values(state.live.feeds)) entry.posts = entry.posts.filter((x) => x.id !== postId);
      toast('微博已从微博服务器删除', 'success');
      if (state.ui.modal && state.ui.modal.type === 'detail') modals.close();
      state.ui.lastLiveRefresh = 0;
      refreshAll();
    } catch (err) {
      toast('删除失败：' + msgOf(err), 'error');
    }
    return;
  }
  if (!p || p.isLive) return;
  if (!window.confirm('删除这条微博？删除后不可恢复。')) return;
  state.data.posts = state.data.posts.filter((x) => x.id !== postId);
  delete state.data.comments[postId];
  save();
  toast('微博已删除', 'success');
  if (state.ui.modal && state.ui.modal.type === 'detail') modals.close();
  refreshAll();
}

function hidePost(postId) {
  state.ui.hidden.add(postId);
  toast('已减少此类内容（本次会话内隐藏）', 'info');
  refreshAll();
}

async function openNotification(id) {
  const n = state.data.notifications.find((x) => x.id === id);
  if (!n) return;
  if (!n.read) { n.read = true; save(); }
  renderSidebar();
  if (n.postId && getPost(n.postId)) {
    renderCenterTop();
    modals.openDetail(n.postId);
  } else if (n.userId) {
    openProfile(n.userId);
  } else {
    renderViewOnly();
  }
}

function markAllRead() {
  state.data.notifications.forEach((n) => { n.read = true; });
  save();
  toast('全部标为已读', 'success');
  renderSidebar();
  renderCenterTop();
  renderView();
}

// ===========================================================================
// 动作：发布 / 草稿 / 定时 / 评论 / 转发
// ===========================================================================
function saveDraft({ id, text, images }) {
  const d = state.data;
  const now = new Date().toISOString();
  if (id) {
    const dr = d.drafts.find((x) => x.id === id);
    if (dr) { dr.text = text; dr.images = images || []; dr.updatedAt = now; save(); return dr; }
  }
  const created = { id: U.uid('d'), text, images: images || [], createdAt: now, updatedAt: now };
  d.drafts.unshift(created);
  save();
  return created;
}

function deleteDraft(id) {
  state.data.drafts = state.data.drafts.filter((x) => x.id !== id);
  save();
}

function addScheduled({ text, images, scheduledAt }) {
  state.data.scheduled.push({ id: U.uid('s'), text, images: images || [], scheduledAt, createdAt: new Date().toISOString() });
  save();
}

function cancelScheduled(id) {
  state.data.scheduled = state.data.scheduled.filter((x) => x.id !== id);
  save();
  toast('已取消定时发布', 'info');
  renderSidebar();
  renderCenterTop();
  renderView();
}

async function publishPost({ text, images, visibility = 0 }) {
  if (state.mode === 'live') {
    if (!state.token) return { ok: false, error: '登录已过期，请重新授权' };
    try {
      let imgs = images || [];
      if (imgs.length > 1) {
        toast('开放平台单条微博只支持上传 1 张图，已保留第一张', 'info');
        imgs = imgs.slice(0, 1);
      }
      let data;
      if (imgs.length) data = await wb.weibo.upload({ token: state.token, text, images: [imgs[0]], visible: String(visibility || 0) });
      else data = await wb.weibo.call({ token: state.token, endpoint: 'statuses/update', params: { status: text, visible: String(visibility || 0) }, method: 'POST' });
      const n = Live.normalizeStatus(data);
      for (const u of n.users) state.live.users[u.id] = state.live.users[u.id] || u;
      state.live.posts[n.post.id] = n.post;
      for (const entry of Object.values(state.live.feeds)) {
        if (entry.loaded && !entry.posts.some((p) => p.id === n.post.id)) entry.posts.unshift(n.post);
      }
      return { ok: true, post: n.post };
    } catch (err) {
      return { ok: false, error: msgOf(err) };
    }
  }
  const post = {
    id: U.uid('p'), authorId: state.data.meId, text, createdAt: new Date().toISOString(),
    source: '桌面微博 · 文少重制版', images: images || [], repostCount: 0, likeCount: 0, readCount: 0,
    liked: false, favorited: false, later: false,
  };
  if (Number(visibility) === 1) post.visibility = 1;
  state.data.posts.unshift(post);
  save();
  return { ok: true, post };
}

function afterPublish() {
  const wasLive = state.mode === 'live';
  state.ui.sort = 'new';
  state.ui.page = 1;
  navigate('home', {}, { replace: false });
  refreshAll();
  if (wasLive) {
    const key = liveFeedKey();
    const entry = state.live.feeds[key];
    if (!entry || !entry.loaded) ensureLiveFeed();
  }
}

async function repostPost(postId, text) {
  const p = getPost(postId);
  if (!p) throw new Error('微博不存在');
  if (state.mode === 'live' && p.isLive) {
    if (!state.token) throw new Error('登录已过期，请重新授权');
    await wb.weibo.call({ token: state.token, endpoint: 'statuses/repost', params: { id: postId, status: text }, method: 'POST' });
    p.repostCount = (p.repostCount || 0) + 1;
    p.repostedByMe = true;
    const key = liveFeedKey();
    const entry = state.live.feeds[key];
    if (entry) entry.loaded = false;
    return;
  }
  const now = new Date().toISOString();
  const snapshot = {
    id: p.id, authorId: p.authorId, text: p.text, images: p.images || [], createdAt: p.createdAt,
    repostCount: p.repostCount || 0, commentCount: commentCountOf(p),
  };
  const newPost = {
    id: U.uid('p'), authorId: state.data.meId, text, createdAt: now, source: '桌面微博 · 文少重制版', images: [],
    repost: snapshot, repostCount: 0, likeCount: 0, readCount: 8, liked: false, favorited: false, later: false,
  };
  p.repostCount = (p.repostCount || 0) + 1;
  p.repostedByMe = true;
  state.data.posts.unshift(newPost);
  save();
  syncPostButtons(p);
}

async function addComment(postId, text, replyTo, replyCid) {
  const p = getPost(postId);
  if (!p) throw new Error('微博不存在');
  if (state.mode === 'live' && p.isLive) {
    if (!state.token) throw new Error('登录已过期，请重新授权');
    const data = replyCid
      ? await wb.weibo.call({ token: state.token, endpoint: 'comments/reply', params: { cid: replyCid, id: postId, comment: text, without_mention: 0, comment_ori: 0 }, method: 'POST' })
      : await wb.weibo.call({ token: state.token, endpoint: 'comments/create', params: { id: postId, comment: text, comment_ori: 0 }, method: 'POST' });
    const n = Live.normalizeComment(data);
    if (n.user) state.live.users[n.user.id] = state.live.users[n.user.id] || n.user;
    if (replyTo && !n.comment.replyTo) n.comment.replyTo = replyTo;
    (state.live.comments[postId] || (state.live.comments[postId] = [])).push(n.comment);
    p.commentCount = (p.commentCount || 0) + 1;
    syncCommentCount(p);
    return n.comment;
  }
  const c = {
    id: U.uid('c'), authorId: state.data.meId, text, createdAt: new Date().toISOString(),
    likes: 0, likedByMe: false, replyTo: replyTo || '',
  };
  (state.data.comments[postId] || (state.data.comments[postId] = [])).push(c);
  save();
  syncCommentCount(p);
  return c;
}

async function loadLiveComments(postId) {
  if (state.mode !== 'live') return false;
  const p = getPost(postId);
  if (!p || !p.isLive) return false;
  if (state.live.comments[postId]) return false;
  if (!state.token) return false;
  try {
    const data = await wb.weibo.call({ token: state.token, endpoint: 'comments/show', params: { id: postId, count: 50 }, method: 'GET' });
    const raw = Array.isArray(data?.comments) ? data.comments : [];
    const out = [];
    for (const c of raw) {
      const n = Live.normalizeComment(c);
      if (n.user) state.live.users[n.user.id] = state.live.users[n.user.id] || n.user;
      out.push(n.comment);
    }
    state.live.comments[postId] = out;
    p.commentCount = Math.max(p.commentCount || 0, out.length);
    return true;
  } catch (err) {
    toast('加载评论失败：' + msgOf(err), 'error');
    return false;
  }
}

async function runAiScan(manual = false) {
  const cfg = aiCfg();
  if (state.mode !== 'live') {
    if (manual) toast('当前是离线演示账号；AI 自动回复真实评论需要先登录微博开放平台账号', 'info');
    return { ok: false, replied: 0, error: '当前不是真实微博账号' };
  }
  if (!state.token) { if (manual) toast('登录已过期，请重新授权', 'error'); return { ok: false, replied: 0, error: '未登录' }; }
  if (!String(cfg.baseUrl || '').trim() || !String(cfg.model || '').trim()) {
    if (manual) { toast('请先配置大模型 Base URL 与模型', 'info'); modals.openSettings('ai'); }
    return { ok: false, replied: 0, error: 'AI 未配置' };
  }
  if (state.live.ai.running) return { ok: false, replied: 0, error: '正在扫描中' };
  state.live.ai.running = true;
  const myUid = String(state.account?.uid || state.live.me?.rawId || '');
  const meId = 'wb_' + myUid;
  const replied = new Set((cfg.repliedCids || []).map(String));
  let repliedCount = 0;
  let lastError = '';
  const note = (msg) => { cfg.lastResult = msg; };
  if (manual) toast('正在检查我微博下的新评论…', 'info');
  try {
    const tl = await wb.weibo.call({ token: state.token, endpoint: 'statuses/user_timeline', params: { uid: myUid, count: 5 }, method: 'GET' });
    const posts = Live.extractPostList('mine', tl).map((st) => Live.normalizeStatus(st).post);
    const tasks = [];
    const maxTake = Math.max(1, Math.min(5, Number(cfg.maxPerScan) || 2));
    for (const post of posts) {
      let rawComments = [];
      try {
        const data = await wb.weibo.call({ token: state.token, endpoint: 'comments/show', params: { id: post.id, count: 50 }, method: 'GET' });
        rawComments = Array.isArray(data?.comments) ? data.comments : [];
      } catch (err) { lastError = msgOf(err); continue; }
      const normList = rawComments.map((c) => Live.normalizeComment(c));
      for (const n of normList) if (n.user) state.live.users[n.user.id] = state.live.users[n.user.id] || n.user;
      state.live.comments[post.id] = normList.map((n) => n.comment);
      const rawById = new Map(rawComments.map((c) => [String(c.idstr || c.id || ''), c]));
      const mineRaw = rawComments.filter((c) => String(c.user?.idstr || c.user?.id || '') === myUid);
      for (const n of normList) {
        const c = n.comment;
        if (!c.id || c.authorId === meId || !n.user) continue;
        if (replied.has(String(c.id))) continue;
        const rcUser = mineRaw.some((m) => {
          const rc = m.reply_comment;
          if (!rc) return false;
          if (String(rc.idstr || rc.id || '') === String(c.id)) return true;
          return String(rc.user?.idstr || rc.user?.id || '') === String(n.user.rawId || '');
        });
        if (rcUser) { replied.add(String(c.id)); continue; }
        tasks.push({ post, comment: c, user: n.user, raw: rawById.get(String(c.id)) || { id: c.id, text: c.text } });
        if (tasks.length >= maxTake) break;
      }
      if (tasks.length >= maxTake) break;
    }
    for (const t of tasks) {
      try {
        const sys = cfg.systemPrompt || DEFAULT_AI.systemPrompt;
        const prompt = `我的微博正文：${String(t.post.text || '').slice(0, 500)}\n网友 @${t.user.name} 的评论：${String(t.comment.text || '').slice(0, 300)}\n请以博主「文少」的身份回复这条评论，只输出回复内容本身。不要带 @${t.user.name}，不要加引号。`;
        const r = await wb.ai.chat({ baseUrl: cfg.baseUrl, apiKey: cfg.apiKey, model: cfg.model, systemPrompt: sys, prompt, maxChars: cfg.maxChars });
        const replyText = String(r?.text || '').trim();
        if (!replyText) throw new Error('大模型返回空内容');
        const resp = await wb.weibo.call({ token: state.token, endpoint: 'comments/reply', params: { cid: t.comment.id, id: t.post.id, comment: replyText, without_mention: 0, comment_ori: 0 }, method: 'POST' });
        const sent = Live.normalizeComment(resp);
        if (sent.user) state.live.users[sent.user.id] = state.live.users[sent.user.id] || sent.user;
        const saved = sent.comment;
        if (!saved.text) saved.text = replyText;
        saved.replyTo = t.user.name;
        saved.isAi = true;
        (state.live.comments[t.post.id] || (state.live.comments[t.post.id] = [])).push(saved);
        t.post.commentCount = (t.post.commentCount || 0) + 1;
        replied.add(String(t.comment.id));
        cfg.repliedCids = Array.from(replied).slice(-500);
        repliedCount += 1;
      } catch (err) {
        lastError = msgOf(err);
      }
    }
    cfg.lastScanAt = Date.now();
    note(repliedCount ? `刚刚自动回复了 ${repliedCount} 条真实评论` : (lastError ? `扫描完成：${lastError}` : '扫描完成：没有需要回复的新评论'));
    if (repliedCount) toast(`AI 已自动回复 ${repliedCount} 条真实评论`, 'success');
    else if (manual) toast(lastError ? 'AI 扫描失败：' + lastError : '没有需要回复的新评论', lastError ? 'error' : 'info');
  } catch (err) {
    lastError = msgOf(err);
    cfg.lastScanAt = Date.now();
    note('扫描失败：' + lastError);
    if (manual) toast('AI 扫描失败：' + lastError, 'error');
  } finally {
    state.live.ai.running = false;
    save();
    renderRight();
    if (state.ui.modal && state.ui.modal.type === 'detail' && repliedCount) modals.render();
  }
  return { ok: !lastError, replied: repliedCount, error: lastError };
}

async function aiDraftReply(postId, commentId, name, commentText) {
  const cfg = aiCfg();
  if (!String(cfg.baseUrl || '').trim() || !String(cfg.model || '').trim()) {
    toast('请先在「设置 → AI 自动回复」配置大模型', 'info');
    modals.openSettings('ai');
    throw new Error('AI 未配置');
  }
  const post = getPost(postId);
  const prompt = `我的微博正文：${String(post?.text || '').slice(0, 500)}\n网友 @${name} 的评论：${String(commentText || '').slice(0, 300)}\n请以博主「文少」的身份回复这条评论，只输出回复内容本身。不要带 @${name}，不要加引号。`;
  const r = await wb.ai.chat({ baseUrl: cfg.baseUrl, apiKey: cfg.apiKey, model: cfg.model, systemPrompt: cfg.systemPrompt || DEFAULT_AI.systemPrompt, prompt, maxChars: cfg.maxChars });
  return r.text;
}

async function resetDemo() {
  const keep = state.data.settings;
  const seed = buildDemoData();
  seed.settings = keep;
  state.data = seed;
  state.ui.hidden = new Set();
  state.ui.expanded = {};
  state.ui.page = 1;
  await wb.data.save(state.data);
  refreshAll();
}

async function switchAccount(slot) {
  const target = state.session.accounts[slot];
  if (!target) { wb.win.openLogin(); return; }
  if (slot === state.session.activeSlot) { wb.win.openLogin(); return; }
  const next = { autoLogin: state.session.autoLogin, activeSlot: slot, accounts: state.session.accounts.slice() };
  await wb.session.save(next);
  await handleSessionChanged(next);
}

function onSlotClick(slot) {
  if (slot === state.session.activeSlot) { wb.win.openLogin(); return; }
  switchAccount(slot);
}

// ===========================================================================
// 动作：刷新
// ===========================================================================
function refreshCurrent() {
  if (state.mode === 'live' && state.route.name === 'notifications') {
    ensureLiveNotifs(true);
    renderCenterTop();
    toast('正在刷新开放平台评论与 @ …', 'info');
    return;
  }
  if (state.mode === 'live' && liveSupports(state.route.name)) {
    ensureLiveFeed(true);
    toast('正在刷新开放平台数据…', 'info');
    return;
  }
  renderSidebar();
  renderCenterTop();
  renderView();
  renderRight();
  toast('已刷新（离线演示数据）', 'info');
}

// ===========================================================================
// 定时器：定时发布 / 倒计时 / 自动刷新
// ===========================================================================
async function tickScheduler() {
  const now = Date.now();
  const due = state.data.scheduled.filter((s) => new Date(s.scheduledAt).getTime() <= now);
  if (!due.length) return;
  let published = false;
  for (const item of due) {
    state.data.scheduled = state.data.scheduled.filter((s) => s.id !== item.id);
    if (state.mode === 'live') {
      const res = await publishPost({ text: item.text, images: item.images || [], visibility: 0 });
      if (res.ok) toast('定时微博已发布（开放平台）', 'success');
      else toast('定时微博发布失败：' + res.error, 'error');
    } else {
      state.data.posts.unshift({
        id: U.uid('p'), authorId: state.data.meId, text: item.text, createdAt: new Date().toISOString(),
        source: '桌面微博 · 定时发布', images: item.images || [], repostCount: 0, likeCount: 0, readCount: 0,
        liked: false, favorited: false, later: false,
      });
      toast('定时微博已发布，来自 2013 年就有的「定时发」', 'success', 'legacy');
    }
    published = true;
  }
  save();
  if (published) refreshAll();
  else { renderSidebar(); }
}

function startTimers() {
  // 定时发布检查
  setInterval(() => { tickScheduler().catch(() => {}); }, 5000);
  // 倒计时文字
  setInterval(() => {
    document.querySelectorAll('[data-countdown]').forEach((el) => {
      el.textContent = U.fmtCountdown(el.dataset.countdown);
    });
  }, 1000);
  // 开放平台自动刷新
  setInterval(() => {
    if (state.mode !== 'live') return;
    const sec = Number(state.data.settings.autoRefresh) || 0;
    if (sec <= 0) return;
    if (!liveSupports(state.route.name)) return;
    if (modals && modals.isOpen()) return;
    if (Date.now() - state.ui.lastLiveRefresh < sec * 1000) return;
    const entry = state.live.feeds[liveFeedKey()];
    if (!entry || entry.loading) return;
    ensureLiveFeed(true);
  }, 15000);
  // AI 自动回复：按配置的轮询间隔检查我最近微博下的真实评论
  setInterval(() => {
    if (state.mode !== 'live' || !state.token) return;
    const cfg = aiCfg();
    if (!cfg.autoReply) return;
    if (!cfg.baseUrl || !cfg.model) return;
    if (state.live.ai.running) return;
    const interval = Math.max(10, Number(cfg.intervalSec) || 20) * 1000;
    if (Date.now() - Number(cfg.lastScanAt || 0) < interval) return;
    runAiScan(false).catch(() => {});
  }, 15000);
}

// ===========================================================================
// 事件
// ===========================================================================
async function onClick(e) {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const action = el.dataset.action;
  const postId = el.dataset.postId;
  const inPop = !!el.closest('.pop-menu');
  let keepPop = false;

  switch (action) {
    case 'nav': navigate(el.dataset.route); break;
    case 'following-group': navigate('following', { groupId: el.dataset.groupId || '' }); break;
    case 'following-all': navigate('following', {}); break;
    case 'retry-groups': ensureLiveGroups(true); break;
    case 'ai-run-once': runAiScan(true); break;
    case 'ai-settings': modals.openSettings('ai'); break;
    case 'home-tab': {
      const tab = el.dataset.tab;
      if (tab === state.ui.homeTab) break;
      state.ui.homeTab = tab;
      state.ui.page = 1;
      state.ui.sort = 'new';
      els.feedScroll.scrollTop = 0;
      renderCenterTop();
      renderView();
      break;
    }
    case 'sort': {
      const sort = el.dataset.sort;
      if (sort === state.ui.sort) break;
      state.ui.sort = sort;
      state.ui.page = 1;
      els.feedScroll.scrollTop = 0;
      renderView();
      break;
    }
    case 'search-tab': {
      state.ui.searchTab = el.dataset.tab;
      state.ui.page = 1;
      renderCenterTop();
      renderView();
      break;
    }
    case 'refresh': refreshCurrent(); break;
    case 'compose': modals.openComposer({ prefill: el.dataset.prefill || '' }); break;
    case 'back': goBack(); break;
    case 'page-prev': {
      if (state.ui.page > 1) { state.ui.page -= 1; els.feedScroll.scrollTop = 0; renderCenterTop(); renderView(); }
      break;
    }
    case 'page-next': {
      const list = computeFeed(state.route.name, state.route.params);
      const pageCount = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
      if (state.ui.page < pageCount) { state.ui.page += 1; els.feedScroll.scrollTop = 0; renderCenterTop(); renderView(); }
      break;
    }
    case 'expand': state.ui.expanded[postId] = true; renderView(); break;
    case 'collapse': delete state.ui.expanded[postId]; renderView(); break;
    case 'open-detail': modals.openDetail(postId); break;
    case 'open-repost': modals.openRepost(postId); break;
    case 'toggle-like': toggleLike(postId); break;
    case 'toggle-favorite': toggleFavorite(postId); break;
    case 'toggle-later': toggleLater(postId); break;
    case 'share': sharePost(postId); break;
    case 'open-url': wb.shell.openExternal(el.dataset.url || ''); break;
    case 'topic': navigate('topic', { tag: el.dataset.topic || '' }); break;
    case 'mention': {
      const name = el.dataset.name || '';
      const hit = allUsers().find((u) => u.name === name || u.handle === name);
      if (hit) openProfile(hit.id);
      else navigate('search', { q: name });
      break;
    }
    case 'profile': openProfile(el.dataset.userId); break;
    case 'follow': toggleFollow(el.dataset.userId); break;
    case 'more-post': openPostMenu(postId, el); keepPop = true; break;
    case 'hide-post': hidePost(postId); break;
    case 'delete-post': deletePost(postId); break;
    case 'open-lightbox': {
      const p = getPost(postId);
      if (!p) break;
      const useRepost = el.dataset.repost === '1';
      const images = useRepost ? (p.repost?.images || []) : (p.images || []);
      const idx = Number(el.dataset.index) || 0;
      const u = getUser(p.authorId);
      modals.openLightbox(images, idx, `@${u.name} 的图片`);
      break;
    }
    case 'open-video': {
      const p = getPost(postId);
      if (p) modals.openVideo(p);
      break;
    }
    case 'poll-vote': vote(postId, Number(el.dataset.idx)); break;
    case 'notif': openNotification(el.dataset.id); break;
    case 'live-notif-tab': if (state.live.notifs) state.live.notifs.tab = el.dataset.tab === 'mentions' ? 'mentions' : 'comments'; renderView(); break;
    case 'live-notif-open': {
      const pid = el.dataset.postId || '';
      if (pid && getPost(pid)) modals.openDetail(pid);
      else toast('原微博已不存在或无法打开', 'info');
      break;
    }
    case 'retry-notifs': ensureLiveNotifs(true); break;
    case 'mark-all-read': markAllRead(); break;
    case 'edit-draft': {
      const dr = state.data.drafts.find((d) => d.id === el.dataset.id);
      if (dr) modals.openComposer({ draft: dr });
      break;
    }
    case 'delete-draft': {
      deleteDraft(el.dataset.id);
      toast('草稿已删除', 'info');
      renderSidebar();
      renderCenterTop();
      renderView();
      break;
    }
    case 'cancel-scheduled': cancelScheduled(el.dataset.id); break;
    case 'slot': onSlotClick(Number(el.dataset.slot)); break;
    case 'status-menu': openStatusMenu(el); keepPop = true; break;
    case 'set-status': {
      const st = el.dataset.status;
      state.ui.status = st;
      wb.tray.setStatus(st);
      renderTitlebar();
      toast(`托盘状态已切换为「${st}」`, 'info');
      break;
    }
    case 'theme-quick': {
      const cur = state.data.settings.theme === 'system' ? (document.documentElement.getAttribute('data-theme') || 'light') : state.data.settings.theme;
      const next = cur === 'dark' ? 'light' : 'dark';
      await applySetting('theme', next);
      if (modals && modals.isOpen() && state.ui.modal.type === 'settings') modals.render();
      toast(next === 'dark' ? '已切换到深色主题' : '已切换到浅色主题', 'info');
      break;
    }
    case 'settings': modals.openSettings(); break;
    case 'about': modals.openAbout(); break;
    case 'retry-live': ensureLiveFeed(true); break;
    case 'load-more-live': loadMoreLive(); break;
    case 'open-login': wb.win.openLogin(); break;
    case 'win-min': wb.win.minimize(); break;
    case 'win-max': wb.win.toggleMax(); break;
    case 'win-close': wb.win.close(); break;
    default: break;
  }
  if (!keepPop && (inPop || action !== 'more-post')) closePopMenu();
  void e;
}

function onKeydown(e) {
  if (modals && modals.handleKey(e)) return;

  if (e.target && e.target.id === 'page-jump' && e.key === 'Enter') {
    e.preventDefault();
    e.stopPropagation();
    jumpToPage(e.target.value);
    return;
  }
  if (e.target && e.target.id === 'page-jump' && e.key === 'Escape') { e.target.blur(); return; }

  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    const input = document.getElementById('global-search');
    if (input) { input.focus(); input.select(); }
    return;
  }
  if (mod && e.key.toLowerCase() === 'n') {
    e.preventDefault();
    modals.openComposer();
    return;
  }
  if (mod && e.key.toLowerCase() === 'r') {
    e.preventDefault();
    refreshCurrent();
    return;
  }
  if (mod && e.key.toLowerCase() === 'q') {
    e.preventDefault();
    wb.app.quit();
    return;
  }
  if (mod && e.key === ',') {
    e.preventDefault();
    modals.openSettings();
    return;
  }
  if (e.key === 'F5') {
    e.preventDefault();
    refreshCurrent();
    return;
  }
  if (e.key === 'Escape') closePopMenu();
}

function bindEvents() {
  document.addEventListener('click', onClick);
  document.addEventListener('keydown', onKeydown);

  document.addEventListener('change', (e) => {
    if (e.target && e.target.id === 'page-jump') jumpToPage(e.target.value);
  });

  // 点击弹窗/菜单外部时收起气泡
  document.addEventListener('mousedown', (e) => {
    if (!e.target.closest('.pop-menu') && !e.target.closest('[data-action="more-post"]') && !e.target.closest('[data-action="status-menu"]')) closePopMenu();
  });

  wb.session.onChanged((s) => { handleSessionChanged(s).catch((err) => toast('切换账号失败：' + msgOf(err), 'error')); });
  wb.onStatus((payload) => {
    const st = typeof payload === 'string' ? payload : (payload && payload.status);
    if (!st) return;
    state.ui.status = st;
    renderTitlebar();
    if (modals && modals.isOpen() && state.ui.modal.type === 'settings') modals.render();
  });
  wb.onCommand((payload) => {
    const cmd = typeof payload === 'string' ? payload : (payload && payload.type);
    if (cmd === 'compose') modals.openComposer();
    else if (cmd === 'settings') modals.openSettings();
    else if (cmd === 'about') modals.openAbout();
  });
  wb.win.onMaxChange((isMax) => {
    const btn = document.getElementById('win-max-btn');
    if (btn) btn.innerHTML = icon(isMax ? 'restore' : 'maximize', 16);
  });

  // 图片加载失败兜底
  document.addEventListener('error', (e) => {
    const t = e.target;
    if (t && t.tagName === 'IMG' && !t.dataset.fallback) {
      t.dataset.fallback = '1';
      t.src = 'assets/brand/app-icon-64.png';
    }
  }, true);
}

boot().catch((err) => {
  console.error('[desktop-weibo] boot failed', err);
  document.body.innerHTML = `<div style="padding:40px;font-family:sans-serif"><h2>桌面微博启动失败</h2><pre style="white-space:pre-wrap;color:#c00">${U.esc(err && err.stack ? err.stack : String(err))}</pre></div>`;
});