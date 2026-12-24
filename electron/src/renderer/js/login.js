// 登录窗口：2013 年的「快捷登陆」五个位子 + 现代的微博开放平台 OAuth 2.0
const wb = window.wb;

const DOMO_UID = 'u_wenshao';
const $ = (id) => document.getElementById(id);

let session = { autoLogin: true, activeSlot: 0, accounts: [null, null, null, null, null] };
let selected = 0;
let busy = false;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function safeImg(src) {
  const s = String(src || '').trim();
  if (/^assets\//.test(s) || /^data:image\//.test(s) || /^https?:\/\//.test(s)) return s;
  return 'assets/brand/bluebird.png';
}

function cleanErr(err) {
  if (!err) return '未知错误';
  return String(err.message || err)
    .replace(/^Error invoking remote method '[^']+':\s*/i, '')
    .replace(/^[A-Za-z]*Error:\s*/, '') || '未知错误';
}

function demoAccount() {
  return {
    mode: 'demo', name: '文少', avatar: 'assets/brand/bluebird.png', uid: DOMO_UID,
    note: '快捷登陆位里的默认账号 · 2013 年的蓝鸟', savedAt: new Date().toISOString(),
  };
}

function normalize(raw) {
  const accounts = Array.isArray(raw && raw.accounts) ? raw.accounts.slice(0, 5) : [];
  while (accounts.length < 5) accounts.push(null);
  if (!accounts.some(Boolean)) accounts[0] = demoAccount();
  let activeSlot = Number.isInteger(raw && raw.activeSlot) ? raw.activeSlot : 0;
  if (!accounts[activeSlot]) activeSlot = Math.max(0, accounts.findIndex(Boolean));
  // 首次启动（firstRun）时「下次自动登录」默认勾选，贴合 2013 年旧版习惯；用户主动取消后才会记住为不自动登录
  const firstRun = !!(raw && raw.firstRun);
  return { autoLogin: (firstRun || !raw) ? true : raw.autoLogin !== false, activeSlot, accounts };
}

// ---------------------------------------------------------------------------
// 渲染
// ---------------------------------------------------------------------------
function renderSlots() {
  const grid = $('slot-grid');
  if (!grid) return;
  grid.innerHTML = session.accounts.map((a, i) => {
    const active = i === selected;
    const note = a ? (a.mode === 'live' ? '开放平台' : '演示账号') : '待添加';
    return `<button class="slot-card ${active ? 'active' : ''} ${a ? '' : 'empty'}" data-slot="${i}" title="${a ? esc(a.name) : `空位 ${i + 1}`}">
      ${a ? `<img src="${safeImg(a.avatar)}" alt="">` : `<span class="sc-empty">${i + 1}</span>`}
      <span class="sc-name">${a ? esc(a.name) : '空位'}</span>
      <span class="sc-note">${note}</span>
    </button>`;
  }).join('');
}

function renderSelected() {
  const box = $('selected-account');
  const btn = $('btn-login');
  const a = session.accounts[selected];
  if (!box || !btn) return;
  if (a) {
    const isLive = a.mode === 'live';
    box.innerHTML = `
      <img src="${safeImg(a.avatar)}" alt="">
      <div class="sa-main">
        <div class="sa-name">${esc(a.name)} <span class="sa-tag ${isLive ? 'live' : ''}">${isLive ? '开放平台 · 实时' : '离线演示 · 虚构内容'}</span></div>
        <div class="sa-desc">${esc(a.note || (isLive ? 'Access Token 已加密保存在本机' : '快捷登陆位 · 2013 年的老设计'))}</div>
      </div>`;
    btn.textContent = isLive ? '登录（开放平台）' : '登录';
  } else {
    box.innerHTML = `
      <span class="sc-empty" style="width:42px;height:42px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:#eef3f9;color:#9db0c2;font-weight:800;flex:none">+</span>
      <div class="sa-main">
        <div class="sa-name">这个位子还空着</div>
        <div class="sa-desc">点「先逛逛」可用离线演示账号进入；要登录真实微博，请切到「开放平台授权」。</div>
      </div>`;
    btn.textContent = '用演示账号登录';
  }
}

function setStatus(el, kind, html) {
  if (typeof el === 'string') el = $(el);
  if (!el) return;
  el.className = 'status-line' + (kind ? ' ' + kind : '');
  el.innerHTML = kind === 'loading' ? `<span class="spinner"></span><span>${html}</span>` : html;
}

function showBusy(text, sub) {
  $('busy-text').textContent = text || '正在登录，请稍候...';
  $('busy-sub').textContent = sub || '2013 年这句提示也是这么写的';
  $('login-busy').classList.add('show');
}

function hideBusy() {
  $('login-busy').classList.remove('show');
}

// ---------------------------------------------------------------------------
// 快捷登陆
// ---------------------------------------------------------------------------
async function quickLogin(useGuest) {
  if (busy) return;
  const status = $('quick-status');
  if (useGuest) {
    let idx = session.accounts.findIndex((a) => a && a.mode === 'demo');
    if (idx < 0) {
      idx = session.accounts.findIndex((a) => !a);
      if (idx < 0) idx = selected;
      session.accounts[idx] = demoAccount();
    }
    selected = idx;
    renderSlots();
    renderSelected();
  }
  const a = session.accounts[selected];
  if (!a) {
    setStatus(status, 'info', '这个位子还空着：点「先逛逛」用离线演示账号进入，或者去「开放平台授权」登录真实微博。');
    return;
  }
  busy = true;
  setStatus(status, 'loading', '正在登录，请稍候...');
  showBusy('正在登录，请稍候...', `2013 年这句提示也是这么写的 · 正在进入「${a.name}」`);
  await sleep(720);
  try {
    session.activeSlot = selected;
    session.autoLogin = !!$('chk-remember').checked;
    await wb.session.save(session);
    await wb.login.done();
  } catch (err) {
    busy = false;
    hideBusy();
    setStatus(status, 'error', '登录失败：' + esc(cleanErr(err)));
  }
}

// ---------------------------------------------------------------------------
// 开放平台 OAuth 2.0
// ---------------------------------------------------------------------------
async function finishLiveLogin({ accessToken, uid, appKey }) {
  const prof = await wb.oauth.profile({ accessToken });
  const encRes = await wb.secrets.encrypt(accessToken);
  const tokenEnc = encRes && encRes.enc ? encRes.enc : String(encRes || '');
  if (!tokenEnc) throw new Error('无法保存授权凭证');
  const realUid = String(prof.uid || uid || '');
  if (!realUid) throw new Error('没能读取到微博 UID');

  let idx = session.accounts.findIndex((a) => a && a.mode === 'live' && String(a.uid) === realUid);
  let overwrote = false;
  if (idx < 0) {
    idx = session.accounts.findIndex((a) => !a);
    if (idx < 0) {
      idx = selected;
      overwrote = !!(session.accounts[idx] && session.accounts[idx].mode === 'demo');
    }
  }
  const account = {
    mode: 'live',
    name: prof.name || '微博用户',
    avatar: /^https?:\/\//.test(prof.avatar || '') ? prof.avatar : 'assets/brand/bluebird.png',
    uid: realUid,
    handle: '',
    note: '开放平台 OAuth 2.0 授权',
    tokenEnc,
    appKey: appKey || '',
    followers: prof.followers || 0,
    friends: prof.friends || 0,
    posts: prof.statuses || 0,
    savedAt: new Date().toISOString(),
  };
  session.accounts[idx] = account;
  session.activeSlot = idx;
  session.autoLogin = !!$('chk-remember').checked;
  await wb.session.save(session);
  setStatus('oa-status', 'ok', `授权成功：@${esc(account.name)}${overwrote ? '（已覆盖原演示位）' : ''}，正在进入桌面微博…`);
  await sleep(520);
  await wb.login.done();
}

function cleanExpiredNotice() {
  const code = $('oa-code').value.trim();
  if (code && !busy) $('oa-exchange').click();
}

async function doExchange() {
  if (busy) return;
  const appKey = $('oa-key').value.trim();
  const appSecret = $('oa-secret').value.trim();
  const redirectUri = $('oa-redirect').value.trim() || 'https://api.weibo.com/oauth2/default.html';
  const code = $('oa-code').value.trim();
  const status = $('oa-status');
  if (!appKey) { setStatus(status, 'error', '请先填写开放平台应用的 App Key。'); $('oa-key').focus(); return; }
  if (!appSecret) { setStatus(status, 'error', '请填写 App Secret（只用于这一次换取 Token，不会被保存）。'); $('oa-secret').focus(); return; }
  if (!code) { setStatus(status, 'error', '还差一个 code：先打开授权页完成授权，再把回调地址里的 code 填进来。'); $('oa-code').focus(); return; }

  busy = true;
  setStatus(status, 'loading', '正在用 code 换取 Access Token...');
  showBusy('正在授权并获取用户信息...', '① 换取 Access Token → ② 读取用户资料 → ③ 加密保存到本机');
  try {
    const tok = await wb.oauth.exchange({ appKey, appSecret, redirectUri, code });
    setStatus(status, 'loading', '已拿到 Access Token，正在读取微博资料...');
    await finishLiveLogin({ accessToken: tok.accessToken, uid: tok.uid, appKey });
  } catch (err) {
    busy = false;
    hideBusy();
    setStatus(status, 'error', '授权失败：' + esc(cleanErr(err)));
  }
}

async function doOpenAuth() {
  const appKey = $('oa-key').value.trim();
  const redirectUri = $('oa-redirect').value.trim() || 'https://api.weibo.com/oauth2/default.html';
  const status = $('oa-status');
  if (!appKey) { setStatus(status, 'error', '请先填写 App Key。'); $('oa-key').focus(); return; }
  try {
    await wb.oauth.start({ appKey, redirectUri });
    setStatus(status, 'info', '已在系统浏览器打开授权页。授权完成后，复制回调地址里的 <b>code</b> 粘贴到下面。');
  } catch (err) {
    setStatus(status, 'error', '打开授权页失败：' + esc(cleanErr(err)));
  }
}

async function doInAppAuth() {
  if (busy) return;
  const appKey = $('oa-key').value.trim();
  const redirectUri = $('oa-redirect').value.trim() || 'https://api.weibo.com/oauth2/default.html';
  const status = $('oa-status');
  if (!appKey) { setStatus(status, 'error', '请先填写 App Key。'); $('oa-key').focus(); return; }
  busy = true;
  setStatus(status, 'loading', '正在打开窗口内授权页……在弹出的微博窗口里完成登录与授权。');
  try {
    const res = await wb.oauth.startInApp({ appKey, redirectUri });
    busy = false;
    if (!res || res.cancelled) {
      setStatus(status, 'info', res && res.timeout ? '授权窗口超时了，重新点一次「窗口内授权」吧。' : '授权窗口已关闭，没有拿到 code。');
      return;
    }
    if (res.error) {
      setStatus(status, 'error', '微博返回错误：' + esc(res.error));
      return;
    }
    if (res.code) {
      $('oa-code').value = res.code;
      setStatus(status, 'ok', `已自动截获 code（${esc(String(res.code).slice(0, 8))}…），正在换取 Access Token...`);
      await doExchange();
    } else {
      setStatus(status, 'error', '授权窗口关闭了，但没有拿到 code。');
    }
  } catch (err) {
    busy = false;
    setStatus(status, 'error', '窗口内授权失败：' + esc(cleanErr(err)));
  }
}

async function doTokenLogin() {
  if (busy) return;
  const token = $('oa-token').value.trim();
  const status = $('oa-status');
  if (!token) { setStatus(status, 'error', '请先粘贴 Access Token。'); $('oa-token').focus(); return; }
  busy = true;
  setStatus(status, 'loading', '正在验证 Access Token 并读取用户资料...');
  showBusy('正在登录，请稍候...', '用 Access Token 读取微博资料');
  try {
    await finishLiveLogin({ accessToken: token, appKey: $('oa-key').value.trim() });
  } catch (err) {
    busy = false;
    hideBusy();
    setStatus(status, 'error', '验证失败：' + esc(cleanErr(err)) + '（Token 可能已过期或被撤销）');
  }
}

// ---------------------------------------------------------------------------
// 事件
// ---------------------------------------------------------------------------
function switchTab(tab) {
  document.querySelectorAll('.lp-tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  document.querySelectorAll('.lp-pane').forEach((p) => p.classList.toggle('active', p.id === 'pane-' + tab));
}

function bind() {
  document.querySelectorAll('.lp-tabs button').forEach((b) => {
    b.addEventListener('click', () => switchTab(b.dataset.tab));
  });

  $('slot-grid').addEventListener('click', (e) => {
    const card = e.target.closest('[data-slot]');
    if (!card) return;
    selected = Number(card.dataset.slot);
    renderSlots();
    renderSelected();
    setStatus('quick-status', '', '');
  });

  $('btn-login').addEventListener('click', () => quickLogin(false));
  $('btn-guest').addEventListener('click', () => quickLogin(true));
  $('login-close').addEventListener('click', () => wb.login.cancel());

  $('btn-help').addEventListener('click', () => {
    const a = session.accounts[selected];
    if (a && a.mode === 'live') {
      setStatus('quick-status', 'info', '开放平台账号如果提示 Token 过期（错误码 21327 / 20003），切到「开放平台授权」重新授权即可；旧版用的账号密码登录（ClientLogin）已经被微博官方停用很多年了。');
    } else {
      setStatus('quick-status', 'info', '离线演示直接点「登录」就能进，不需要联网。想连真实微博：切到「开放平台授权」，填你自己在 open.weibo.com 创建应用的 App Key / App Secret。');
    }
  });

  $('oa-open').addEventListener('click', doOpenAuth);
  $('oa-proxy').addEventListener('click', doInAppAuth);
  $('oa-exchange').addEventListener('click', doExchange);
  $('oa-token-login').addEventListener('click', doTokenLogin);
  $('oa-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); cleanExpiredNotice(); } });
  $('oa-token').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); doTokenLogin(); } });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !busy) { e.preventDefault(); wb.login.cancel(); }
    if (e.key === 'Enter' && !busy) {
      const tag = (e.target && e.target.tagName || '').toUpperCase();
      if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'BUTTON') {
        const quickActive = $('pane-quick').classList.contains('active');
        if (quickActive) { e.preventDefault(); quickLogin(false); }
      }
    }
  });
}

async function boot() {
  try {
    session = normalize(await wb.session.get());
  } catch {
    session = normalize(null);
  }
  selected = session.activeSlot;
  if (!session.accounts[selected]) {
    const first = session.accounts.findIndex(Boolean);
    if (first >= 0) selected = first;
  }
  $('chk-remember').checked = session.autoLogin !== false;
  const liveAcc = session.accounts.find((a) => a && a.mode === 'live' && a.appKey);
  if (liveAcc) $('oa-key').value = liveAcc.appKey;
  // 如果当前选中的是空位，回到第一个有账号的位子，避免一打开就是空位
  if (!session.accounts[selected]) {
    const first = session.accounts.findIndex(Boolean);
    if (first >= 0) selected = first;
  }
  renderSlots();
  renderSelected();
  bind();
  document.body.classList.add('ready');
}

boot().catch((err) => {
  console.error('[login] boot failed', err);
  const box = document.getElementById('quick-status');
  if (box) { box.className = 'status-line error'; box.textContent = '登录窗口初始化失败：' + (err && err.message || err); }
});