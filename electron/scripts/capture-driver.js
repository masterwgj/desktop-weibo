'use strict';
// 自动截图 + 验收驱动。只有主进程检测到 WB_CAPTURE=1 时才会加载。
// 用法示例（PowerShell）：
//   $env:WB_CAPTURE='1'; $env:WB_CAPTURE_FLOW='main'; $env:WB_START='main'; $env:WB_SEED_DEMO='1'; $env:WB_USER_DATA="$PWD\.tmp\capture-main"; npx electron .
const fs = require('fs');
const path = require('path');
const { app, BrowserWindow } = require('electron');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ROOT = path.join(__dirname, '..');

module.exports = async function run(hooks) {
  const outDir = process.env.WB_CAPTURE_DIR || path.join(ROOT, 'docs', 'screenshots');
  fs.mkdirSync(outDir, { recursive: true });
  const flow = process.env.WB_CAPTURE_FLOW || 'main';
  const errors = [];
  const logs = [];
  const trace = (m) => { try { fs.appendFileSync(path.join(outDir, 'trace.log'), `${new Date().toISOString()} ${m}\n`); } catch { /* ignore */ } };
  trace('driver start flow=' + flow);
  setTimeout(() => { trace('WATCHDOG exit'); try { fs.writeFileSync(path.join(outDir, 'capture-fatal.log'), 'watchdog timeout\n' + logs.slice(-60).join('\n'), 'utf8'); } catch { /* ignore */ } app.exit(3); }, 150000);

  process.on('unhandledRejection', (err) => { errors.push('unhandledRejection: ' + (err && err.stack || err)); });

  function hook(win, tag) {
    win.webContents.on('console-message', (...args) => {
      let lvl, msg, src = '', ln = 0;
      const first = args[0];
      if (first && typeof first === 'object' && 'message' in first) {
        lvl = first.level; msg = first.message; src = first.sourceId || ''; ln = first.lineNumber || 0;
      } else {
        lvl = args[1]; msg = args[2]; ln = args[3]; src = args[4];
      }
      const isErr = lvl === 'error' || lvl === 3 || lvl === 'warning' || lvl === 2;
      logs.push(`[${tag}:${String(lvl)}] ${msg}`);
      if (msg && String(msg).startsWith('[capture]')) return;
      console.log(`[${tag}:${lvl}] ${msg}${src ? ` (${src}:${ln})` : ''}`);
      if (lvl === 'error' || lvl === 3) errors.push(`[${tag}] ${msg}`);
      void isErr;
    });
    win.webContents.on('render-process-gone', (_e, d) => errors.push(`[${tag}] renderer gone: ${JSON.stringify(d)}`));
    win.webContents.on('did-fail-load', (_e, code, desc, url) => { if (code !== -3) errors.push(`[${tag}] did-fail-load ${code} ${desc} ${url}`); });
    win.webContents.on('preload-error', (_e, p, err) => errors.push(`[${tag}] preload error ${p}: ${err && err.message}`));
  }

  const js = (win, code) => win.webContents.executeJavaScript(code, true);
  async function shot(win, name, wait = 450) {
    await sleep(wait);
    trace('shot begin ' + name);
    // 截图前清掉临时 toast，避免叠在画面上
    try { await win.webContents.executeJavaScript(`(() => { const t = document.getElementById('toast-root'); if (t) t.innerHTML = ''; return true; })()`, true); } catch { /* ignore */ }
    await sleep(60);
    const img = await win.webContents.capturePage();
    trace('shot captured ' + name);
    const size = img.getSize();
    const file = path.join(outDir, name + '.jpg');
    fs.writeFileSync(file, img.toJPEG(90));
    console.log('[capture]', name, `${size.width}x${size.height}`);
    return file;
  }
  async function waitFor(fn, timeout = 20000, label = 'condition') {
    const start = Date.now();
    let lastErr = null;
    while (Date.now() - start < timeout) {
      try { if (await fn()) return true; } catch (err) { lastErr = err; }
      await sleep(140);
    }
    throw new Error(`waitFor timeout: ${label}${lastErr ? ' · ' + lastErr.message : ''}`);
  }
  const click = (win, sel) => js(win, `(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return 'NOTFOUND'; el.click(); return 'OK'; })()`);
  const pressKey = (win, key) => js(win, `(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(key)}, bubbles: true })); return true; })()`);
  const waitReady = (win) => waitFor(() => js(win, `!!(window.__wb && document.body.classList.contains('ready'))`), 25000, 'app ready');

  async function runMainFlow() {
    const win = hooks.getMainWindow();
    trace('runMainFlow win=' + !!win);
    if (!win) throw new Error('main window not found');
    win.setContentSize(1440, 900);
    win.center();
    hook(win, 'main');
    trace('hooked, waiting ready');
    await waitReady(win);
    trace('ready');
    await sleep(1100);

    const checks = [];
    const check = (name, ok, detail = '') => {
      checks.push({ name, ok: !!ok, detail: String(detail) });
      console.log('[check]', ok ? 'PASS' : 'FAIL', name, detail ? '— ' + detail : '');
    };
    const test = async (name, fn) => {
      try { const r = await fn(); check(name, r && r.ok, r && r.detail); }
      catch (err) { check(name, false, 'EXCEPTION: ' + (err && err.message || err)); }
    };

    // 01 首页浅色
    const f01 = await shot(win, '01-home-light', 300);
    if (process.env.WB_CAPTURE_UPDATE_ASSET === '1') {
      fs.copyFileSync(f01, path.join(ROOT, 'src', 'assets', 'demo', 'app-home.jpg'));
      console.log('[capture] updated src/assets/demo/app-home.jpg from 01-home-light.jpg');
    }

    await test('初始状态：演示模式 / 首页 / 每页 10 条 / 30 条微博', async () => {
      const r = await js(win, `(() => ({ mode: __wb.state.mode, route: __wb.state.route.name, cards: document.querySelectorAll('#view .post-card').length, posts: __wb.state.data.posts.length, users: Object.keys(__wb.state.data.users).length, classic: document.body.classList.contains('classic'), pager: !!document.querySelector('.pager') }))()`);
      return { ok: r.mode === 'demo' && r.route === 'home' && r.cards === 10 && r.posts === 30 && r.users === 10 && !r.classic && r.pager, detail: JSON.stringify(r) };
    });

    await test('点赞：数字 +1、高亮、可取消', async () => {
      const r = await js(win, `(async () => {
        const p = __wb.helpers.getPost('p03');
        const before = p.likeCount;
        const btn = document.querySelector('.act-btn[data-action="toggle-like"][data-post-id="p03"]');
        if (!btn) return { err: 'button not found' };
        btn.click();
        await new Promise(r => setTimeout(r, 60));
        const mid = { liked: p.liked, count: p.likeCount, cls: btn.classList.contains('liked'), text: btn.querySelector('.act-count').textContent };
        btn.click();
        await new Promise(r => setTimeout(r, 60));
        return { before, mid, after: p.likeCount, afterLiked: p.liked };
      })()`);
      return { ok: r.mid && r.mid.liked && r.mid.count === r.before + 1 && r.mid.cls && r.after === r.before && r.afterLiked === false, detail: JSON.stringify(r) };
    });

    await test('收藏 / 取消收藏联动「我的收藏」', async () => {
      const r = await js(win, `(async () => {
        const p = __wb.helpers.getPost('p04');
        const btn = document.querySelector('.act-btn[data-action="toggle-favorite"][data-post-id="p04"]');
        btn.click(); await new Promise(r => setTimeout(r, 60));
        const on = { fav: p.favorited, text: btn.querySelector('.act-count').textContent, cls: btn.classList.contains('favorited') };
        btn.click(); await new Promise(r => setTimeout(r, 60));
        const off = { fav: p.favorited, text: btn.querySelector('.act-count').textContent };
        return { on, off };
      })()`);
      return { ok: r.on.fav && r.on.text === '已收藏' && r.on.cls && r.off.fav === false && r.off.text === '收藏', detail: JSON.stringify(r) };
    });

    await test('长文折叠 / 展开全文', async () => {
      const r = await js(win, `(async () => {
        const card = document.querySelector('.post-card[data-post-id="p01"]');
        const hasCollapsed = !!card.querySelector('.post-text.collapsed');
        const exp = card.querySelector('[data-action="expand"]');
        if (!exp) return { hasCollapsed, err: 'no expand button' };
        exp.click(); await new Promise(r => setTimeout(r, 80));
        const expanded = !document.querySelector('.post-card[data-post-id="p01"] .post-text.collapsed');
        document.querySelector('.post-card[data-post-id="p01"] [data-action="collapse"]').click();
        await new Promise(r => setTimeout(r, 80));
        const collapsedAgain = !!document.querySelector('.post-card[data-post-id="p01"] .post-text.collapsed');
        return { hasCollapsed, expanded, collapsedAgain };
      })()`);
      return { ok: r.hasCollapsed && r.expanded && r.collapsedAgain, detail: JSON.stringify(r) };
    });

    await test('分页：下一页 / 非法页码提示 / 跳回第 1 页', async () => {
      const r = await js(win, `(async () => {
        document.querySelector('[data-action="page-next"]').click();
        await new Promise(r => setTimeout(r, 100));
        const page2 = { page: __wb.state.ui.page, cards: document.querySelectorAll('#view .post-card').length, info: document.querySelector('.pager-info').textContent.replace(/\\s+/g, ' ').trim() };
        const sel = document.getElementById('page-jump');
        sel.value = 'abc';
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise(r => setTimeout(r, 120));
        const toast1 = document.getElementById('toast-root').textContent;
        const sel2 = document.getElementById('page-jump');
        sel2.value = '1';
        sel2.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise(r => setTimeout(r, 120));
        const back = { page: __wb.state.ui.page, cards: document.querySelectorAll('#view .post-card').length };
        return { page2, toast1, back };
      })()`);
      return { ok: r.page2.page === 2 && r.page2.cards === 10 && /第\s*2\s*\/\s*3\s*页/.test(r.page2.info) && r.toast1.includes('请输入数字页码') && r.back.page === 1 && r.back.cards === 10, detail: JSON.stringify(r) };
    });

    await test('搜索：综合 / 用户 / 话题三个标签', async () => {
      const r = await js(win, `(async () => {
        __wb.navigate('search', { q: '广州' });
        await new Promise(r => setTimeout(r, 150));
        const all = { cards: document.querySelectorAll('#view .post-card').length, title: document.querySelector('.ct-title').textContent };
        __wb.state.ui.searchTab = 'users'; __wb.refreshAll();
        await new Promise(r => setTimeout(r, 80));
        const users = document.querySelectorAll('#view .user-card').length;
        __wb.state.ui.searchTab = 'topics'; __wb.refreshAll();
        await new Promise(r => setTimeout(r, 80));
        const topics = document.querySelectorAll('#view .queue-card').length;
        return { all, users, topics };
      })()`);
      return { ok: r.all.cards >= 3 && r.all.title === '搜索结果' && r.users >= 3 && r.topics >= 2, detail: JSON.stringify(r) };
    });

    await test('话题页 + 九宫格（p30 显示 9 个格子）', async () => {
      const r = await js(win, `(async () => {
        __wb.navigate('topic', { tag: '#广州周末去哪儿#' });
        await new Promise(r => setTimeout(r, 200));
        const card = document.querySelector('.post-card[data-post-id="p30"]');
        const cells = card ? card.querySelectorAll('.media-grid.n-9 .media-cell').length : 0;
        const title = document.querySelector('.ct-title').textContent;
        return { cells, title, cards: document.querySelectorAll('#view .post-card').length };
      })()`);
      return { ok: r.cells === 9 && r.title === '#广州周末去哪儿#', detail: JSON.stringify(r) };
    });
    await js(win, `(async () => { const c = document.querySelector('.post-card[data-post-id="p30"]'); if (c) c.scrollIntoView({ block: 'center' }); await new Promise(r => setTimeout(r, 120)); return 1; })()`);
    await shot(win, '10-topic-ninegrid', 450);

    // 发布器：空内容拦截 / 话题按钮 / 多图 / 发布
    await test('发布器：空内容拦截（存草稿提示「您什么都没写耶」）+ 话题按钮 + 3 图 + 发布成功后置顶', async () => {
      const pre = await js(win, `(async () => {
        const draftsBefore = __wb.state.data.drafts.length;
        __wb.modals.openComposer();
        await new Promise(r => setTimeout(r, 180));
        const emptyDisabled = document.querySelector('#composer-publish').disabled;
        document.querySelector('[data-m-act="save-draft"]').click();
        await new Promise(r => setTimeout(r, 120));
        const emptyToast = document.getElementById('toast-root').textContent;
        const draftsAfter = __wb.state.data.drafts.length;
        const stillOpen = !!document.querySelector('#modal-root .composer-modal');
        __wb.modals.close();
        await new Promise(r => setTimeout(r, 100));
        __wb.modals.openComposer({ images: ['assets/demo/latte.jpg', 'assets/demo/keyboard.jpg', 'assets/demo/sprout.jpg'] });
        await new Promise(r => setTimeout(r, 220));
        document.querySelector('[data-m-act="topic"]').click();
        await new Promise(r => setTimeout(r, 40));
        const ta = document.querySelector('#composer-text');
        const topicInserted = ta.value === '#在这里输入你想要说的话题#' && ta.selectionStart === 1;
        const thumbs = document.querySelectorAll('.composer-images .ci-item').length;
        return { emptyDisabled, emptyToast, draftsBefore, draftsAfter, stillOpen, topicInserted, thumbs };
      })()`);
      check('发布器空内容：发布按钮禁用，点存草稿提示 2013 原文「您什么都没写耶」', pre.emptyDisabled && pre.emptyToast.includes('您什么都没写耶') && pre.draftsAfter === pre.draftsBefore, JSON.stringify({ emptyDisabled: pre.emptyDisabled, emptyToast: pre.emptyToast.slice(-20), drafts: pre.draftsBefore + '->' + pre.draftsAfter }));
      check('发布器：话题按钮插入「#在这里输入你想要说的话题#」+ 3 张图片缩略图', pre.topicInserted && pre.thumbs === 3, JSON.stringify({ topicInserted: pre.topicInserted, thumbs: pre.thumbs }));

      const prefill = await js(win, `(async () => {
        const ta = document.querySelector('#composer-text');
        ta.value = '重制版冒烟测试：这是自动验收脚本发布的一条微博。\\n\\n#桌面微博重制版# 蓝鸟还在，水滴背景还在，五个快捷登陆位也还在。';
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        return { counter: document.querySelector('#composer-count').textContent, len: ta.value.length };
      })()`);
      await shot(win, '04-composer', 450);
      const r = await js(win, `(async () => {
        const before = __wb.state.data.posts.length;
        document.querySelector('#composer-publish').click();
        await new Promise(r => setTimeout(r, 500));
        const first = __wb.state.data.posts[0];
        const modalGone = !document.querySelector('#modal-root .composer-modal');
        const newCard = document.querySelector('#view .post-card[data-post-id="' + first.id + '"]');
        const cells = newCard ? newCard.querySelectorAll('.media-grid .media-cell').length : 0;
        return { before, after: __wb.state.data.posts.length, firstText: first.text.slice(0, 16), author: first.authorId, source: first.source, images: (first.images || []).length, cells, modalGone, newCardVisible: !!newCard, toast: document.getElementById('toast-root').textContent };
      })()`);
      return { ok: prefill.counter === '你还可以输入 ' + (2000 - prefill.len) + ' 字' && r.after === r.before + 1 && r.author === 'u_wenshao' && r.source.includes('文少重制版') && r.images === 3 && r.cells === 3 && r.modalGone && r.newCardVisible && r.toast.includes('发布成功'), detail: JSON.stringify({ ...prefill, ...r }).slice(0, 520) };
    });

    // 发布器定时
    await test('发布器：定时发 → 加入定时队列', async () => {
      const r = await js(win, `(async () => {
        __wb.modals.openComposer(); await new Promise(r => setTimeout(r, 140));
        const ta = document.querySelector('#composer-text');
        ta.value = '定时发布冒烟测试：明早八点见。\\n\\n#桌面微博重制版#';
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        document.querySelector('[data-m-act="schedule"]').click();
        await new Promise(r => setTimeout(r, 120));
        const row = !!document.querySelector('.schedule-row');
        const btnText = document.querySelector('#composer-publish').textContent;
        return { row, btnText };
      })()`);
      await shot(win, '15-composer-schedule', 350);
      const r2 = await js(win, `(async () => {
        const before = __wb.state.data.scheduled.length;
        document.querySelector('#composer-publish').click();
        await new Promise(r => setTimeout(r, 450));
        return { before, after: __wb.state.data.scheduled.length, toast: document.getElementById('toast-root').textContent };
      })()`);
      return { ok: r.row && r.btnText === '加入定时队列' && r2.after === r2.before + 1 && r2.toast.includes('已加入定时发布队列'), detail: JSON.stringify({ ...r, ...r2 }) };
    });

    // 详情：先截干净的详情弹窗，再测评论
    await js(win, `(async () => { __wb.navigate('home'); await new Promise(r => setTimeout(r, 150)); __wb.modals.openDetail('p01'); return 1; })()`);
    await sleep(420);
    await js(win, `(() => { const b = document.querySelector('#modal-root .modal-body'); if (b) b.scrollTop = 0; return 1; })()`);
    await shot(win, '05-detail', 350);
    await test('详情弹窗：发表评论并即时刷新评论区', async () => {
      const r = await js(win, `(async () => {
        const before = (__wb.state.data.comments.p01 || []).length;
        const ta = document.querySelector('#detail-comment');
        ta.value = '自动验收：蓝鸟还是当年那只，只是更清晰了。';
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        document.querySelector('[data-m-act="send-comment"]').click();
        await new Promise(r => setTimeout(r, 380));
        const after = (__wb.state.data.comments.p01 || []).length;
        const listText = document.querySelector('#modal-root .comment-list').textContent;
        const countText = document.querySelector('#modal-root .comments-head .ch-count').textContent;
        return { before, after, hasNew: listText.includes('自动验收：蓝鸟还是当年那只'), countText, inputCleared: document.querySelector('#detail-comment').value === '' };
      })()`);
      return { ok: r.after === r.before + 1 && r.hasNew && r.inputCleared && r.countText.includes('10 条'), detail: JSON.stringify(r) };
    });
    await js(win, `(() => { const b = document.querySelector('#modal-root .modal-body'); if (b) b.scrollTop = b.scrollHeight * 0.42; return 1; })()`);
    await shot(win, '05b-detail-comments', 400);
    await js(win, `__wb.modals.close()`);
    await test('图片灯箱：打开 9 图、切到第 2 张、计数正确', async () => {
      await js(win, `(() => { __wb.modals.close(); const imgs = __wb.helpers.getPost('p30').images; __wb.modals.openLightbox(imgs, 0, '@胶片日记 的图片'); return 1; })()`);
      await sleep(320);
      const before = await js(win, `document.querySelector('.lb-counter').textContent`);
      await click(win, '[data-m-act="lb-next"]');
      await sleep(200);
      const after = await js(win, `document.querySelector('.lb-counter').textContent`);
      return { ok: before.startsWith('1 / 9') && after.startsWith('2 / 9'), detail: `${before} -> ${after}` };
    });
    await shot(win, '06-lightbox', 400);
    await js(win, `__wb.modals.close()`);

    // 转发测试
    await test('转发：生成一条带原微博快照的新微博', async () => {
      const r = await js(win, `(async () => {
        const before = __wb.state.data.posts.length;
        const p4 = __wb.helpers.getPost('p04');
        const rcBefore = p4.repostCount;
        __wb.modals.openRepost('p04'); await new Promise(r => setTimeout(r, 150));
        document.querySelector('[data-m-act="send-repost"]').click();
        await new Promise(r => setTimeout(r, 400));
        const first = __wb.state.data.posts[0];
        return { before, after: __wb.state.data.posts.length, repostId: first.repost && first.repost.id, text: first.text, rcDelta: p4.repostCount - rcBefore, modalGone: !document.querySelector('#modal-root .repost-modal') };
      })()`);
      return { ok: r.after === r.before + 1 && r.repostId === 'p04' && r.rcDelta === 1 && r.modalGone, detail: JSON.stringify(r) };
    });

    // 投票
    await test('投票：点击选项后锁定并显示百分比', async () => {
      const r = await js(win, `(async () => {
        __wb.navigate('profile', { userId: 'u_azhen' }); await new Promise(r => setTimeout(r, 160));
        const opt = document.querySelector('[data-action="poll-vote"][data-post-id="p14"][data-idx="0"]');
        if (!opt) return { err: 'poll option not found', cards: document.querySelectorAll('#view .post-card').length };
        opt.click(); await new Promise(r => setTimeout(r, 160));
        const poll = __wb.helpers.getPost('p14').poll;
        const voted = document.querySelectorAll('#view .poll-opt.voted').length;
        return { votedIndex: poll.voted, voted, total: poll.total };
      })()`);
      return { ok: r.votedIndex === 0 && r.voted === 4 && r.total === 1087, detail: JSON.stringify(r) };
    });

    // 设置：浅色截图 → 深色 → 深色首页
    await js(win, `(async () => { __wb.navigate('home'); await new Promise(r => setTimeout(r, 150)); __wb.modals.openSettings('appearance'); return 1; })()`);
    await shot(win, '07-settings-light', 400);
    await test('设置：切换深色主题 + 蓝色强调色', async () => {
      await click(win, '[data-set-theme="dark"]');
      await sleep(300);
      const dark = await js(win, `({ theme: document.documentElement.getAttribute('data-theme'), active: document.querySelector('.theme-card[data-set-theme="dark"]').classList.contains('active') })`);
      await click(win, '[data-set-accent="blue"]');
      await sleep(250);
      const blue = await js(win, `({ accent: __wb.state.data.settings.accent, brand: getComputedStyle(document.body).getPropertyValue('--brand').trim() })`);
      return { ok: dark.theme === 'dark' && dark.active && blue.accent === 'blue' && blue.brand === '#4f9cd4', detail: JSON.stringify({ dark, blue }) };
    });
    await shot(win, '08-settings-dark', 350);
    await js(win, `__wb.modals.close()`);
    await shot(win, '09-home-dark', 450);
    await test('顶栏主题按钮：深色 → 浅色，恢复橙色强调色', async () => {
      await js(win, `(async () => {
        document.querySelector('[data-set-accent]'); __wb.modals.openSettings('appearance');
        await new Promise(r => setTimeout(r, 120));
        document.querySelector('[data-set-accent="orange"]').click();
        await new Promise(r => setTimeout(r, 100));
        __wb.modals.close();
        document.querySelector('[data-action="theme-quick"]').click();
        await new Promise(r => setTimeout(r, 250));
        return 1;
      })()`);
      await sleep(200);
      const r = await js(win, `({ theme: document.documentElement.getAttribute('data-theme'), accent: __wb.state.data.settings.accent })`);
      return { ok: r.theme === 'light' && r.accent === 'orange', detail: JSON.stringify(r) };
    });

    // 2013 经典皮肤
    await test('2013 经典皮肤：水滴背景 + 方形头像 + 标题栏 v0.1.1', async () => {
      await js(win, `(async () => {
        __wb.modals.openSettings('appearance'); await new Promise(r => setTimeout(r, 160));
        document.querySelector('[data-toggle="classic"]').click();
        await new Promise(r => setTimeout(r, 220));
        const on = document.querySelector('[data-toggle="classic"]').classList.contains('on');
        __wb.modals.close();
        return 1;
      })()`);
      await sleep(350);
      const r = await js(win, `({ classic: document.body.classList.contains('classic'), ver: document.querySelector('.tb-ver').textContent, avatarRadius: getComputedStyle(document.querySelector('#view .avatar')).borderRadius, bg: getComputedStyle(document.body).backgroundImage.slice(0, 60) })`);
      return { ok: r.classic && r.ver.includes('v0.1.1') && r.ver.includes('经典皮肤') && r.avatarRadius === '3px' && r.bg.includes('droplets-blue-2013'), detail: JSON.stringify(r) };
    });
    await shot(win, '11-classic-home', 500);
    await click(win, '.compose-btn');
    await shot(win, '12-classic-composer', 500);
    await pressKey(win, 'Escape');
    await sleep(300);
    await js(win, `(async () => {
      __wb.modals.openSettings('appearance'); await new Promise(r => setTimeout(r, 160));
      document.querySelector('[data-toggle="classic"]').click();
      await new Promise(r => setTimeout(r, 220));
      __wb.modals.close();
      return 1;
    })()`);
    await sleep(300);
    const classicOff = await js(win, `document.body.classList.contains('classic')`);
    check('关闭经典皮肤后恢复现代界面', classicOff === false, `classic=${classicOff}`);

    // 关于
    await js(win, `__wb.modals.openAbout()`);
    await shot(win, '13-about', 500);
    const aboutText = await js(win, `document.querySelector('#modal-root').textContent`);
    check('关于窗口保留 2013 原文「copyrihtt:wenguangjie」与痕迹清单', aboutText.includes('copyrihtt:wenguangjie') && aboutText.includes('v0.1.1') && aboutText.includes('五个快捷登陆位') && aboutText.includes('文少微博客户端'), '');
    await js(win, `__wb.modals.close()`);

    // 消息 & 定时 & 草稿
    await js(win, `__wb.navigate('notifications')`);
    await shot(win, '14-notifications', 400);
    await test('消息中心：点击未读通知 → 标记已读并打开详情', async () => {
      const r = await js(win, `(async () => {
        const before = __wb.state.data.notifications.filter(n => !n.read).length;
        const item = document.querySelector('.notif-item.unread');
        if (!item) return { err: 'no unread item' };
        const id = item.dataset.id;
        item.click(); await new Promise(r => setTimeout(r, 350));
        const n = __wb.state.data.notifications.find(x => x.id === id);
        const modalOpen = !!document.querySelector('#modal-root .detail-modal');
        __wb.modals.close();
        return { before, after: __wb.state.data.notifications.filter(x => !x.read).length, read: n.read, modalOpen };
      })()`);
      return { ok: r.read && r.modalOpen && r.after === r.before - 1, detail: JSON.stringify(r) };
    });

    await js(win, `__wb.navigate('scheduled')`);
    await shot(win, '18-scheduled', 400);
    await test('定时发布页：显示倒计时与队列', async () => {
      const r = await js(win, `(() => ({ cards: document.querySelectorAll('#view .queue-card').length, cd: (document.querySelector('[data-countdown]') || {}).textContent || '', queued: __wb.state.data.scheduled.length }))()`);
      return { ok: r.cards === r.queued && r.queued >= 2 && r.cd.length > 0, detail: JSON.stringify(r) };
    });

    // 草稿：关闭发布器自动存草稿
    await test('关闭写了一半的发布器会自动存入草稿箱', async () => {
      const r = await js(win, `(async () => {
        const before = __wb.state.data.drafts.length;
        __wb.modals.openComposer(); await new Promise(r => setTimeout(r, 140));
        const ta = document.querySelector('#composer-text');
        ta.value = '自动保存草稿冒烟测试：写了一半去接杯水。';
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await new Promise(r => setTimeout(r, 250));
        const drafts = __wb.state.data.drafts;
        return { before, after: drafts.length, saved: drafts[0].text.includes('自动保存草稿冒烟测试'), modalGone: !document.querySelector('#modal-root .composer-modal') };
      })()`);
      return { ok: r.after === r.before + 1 && r.saved && r.modalGone, detail: JSON.stringify(r) };
    });
    await js(win, `__wb.navigate('drafts')`);
    await shot(win, '17-drafts', 400);
    await test('草稿箱：继续编辑会带入草稿内容', async () => {
      const r = await js(win, `(async () => {
        document.querySelector('[data-action="edit-draft"]').click();
        await new Promise(r => setTimeout(r, 260));
        const title = document.querySelector('#modal-root .modal-title').textContent;
        const val = document.querySelector('#composer-text').value;
        __wb.modals.close();
        return { title, val };
      })()`);
      return { ok: r.title === '编辑草稿' && r.val.length > 0, detail: JSON.stringify({ title: r.title, val: r.val.slice(0, 18) }) };
    });

    // 视频
    await js(win, `__wb.modals.openVideo(__wb.helpers.getPost('p11'))`);
    await shot(win, '16-video', 450);
    await test('演示视频播放器：点击播放后进度前进', async () => {
      const r = await js(win, `(async () => {
        document.querySelector('[data-m-act="fv-toggle"]').click();
        await new Promise(r => setTimeout(r, 900));
        const w = (document.querySelector('.fv-progress i') || {}).style.width || '';
        const time = (document.querySelector('.fv-time') || {}).textContent || '';
        __wb.modals.close();
        return { w, time };
      })()`);
      return { ok: r.w && parseFloat(r.w) > 0, detail: JSON.stringify(r) };
    });

    // 九宫格补充截图（个人主页）
    await js(win, `(() => { __wb.navigate('profile', { userId: 'u_film' }); return 1; })()`);
    await sleep(400);
    await shot(win, '19-profile.jpg'.replace('.jpg', ''), 400);

    // 热门
    await js(win, `__wb.navigate('hot')`);
    await shot(win, '20-hot', 450);

    // 回到首页收尾
    await js(win, `(() => { __wb.navigate('home'); return 1; })()`);
    await sleep(350);

    const report = {
      flow: 'main', ranAt: new Date().toISOString(),
      passed: checks.filter((c) => c.ok).length, failed: checks.filter((c) => !c.ok).length,
      checks, errors, logs: logs.slice(-80),
    };
    fs.writeFileSync(path.join(outDir, 'verify-report.json'), JSON.stringify(report, null, 2), 'utf8');
    console.log(`[capture] main flow done: ${report.passed} passed, ${report.failed} failed, ${errors.length} console errors`);
    return report;
  }

  async function runLoginFlow() {
    const checks = [];
    const check = (name, ok, detail = '') => {
      checks.push({ name, ok: !!ok, detail: String(detail) });
      console.log('[check]', ok ? 'PASS' : 'FAIL', name, detail ? '— ' + detail : '');
    };
    let loginWin = null;
    await waitFor(() => { const w = hooks.getLoginWindow(); if (w && !w.isDestroyed()) { loginWin = w; return true; } return false; }, 15000, 'login window');
    hook(loginWin, 'login');
    await waitFor(() => loginWin.webContents.executeJavaScript(`document.body.classList.contains('ready')`, true), 15000, 'login ready');
    loginWin.setContentSize(1000, 660);
    loginWin.center();
    await sleep(700);
    await shot(loginWin, '21-login-quick', 300);

    const slots = await loginWin.webContents.executeJavaScript(`({ cards: document.querySelectorAll('.slot-card').length, active: document.querySelectorAll('.slot-card.active').length, filled: document.querySelectorAll('.slot-card:not(.empty)').length, sel: document.getElementById('selected-account').textContent.replace(/\\s+/g, ' ').trim().slice(0, 40), btn: document.getElementById('btn-login').textContent })`, true);
    check('登录窗口：5 个快捷登陆位（1 个演示账号 + 4 个空位）', slots.cards === 5 && slots.active === 1 && slots.filled === 1 && slots.btn === '登录', JSON.stringify(slots));

    // 空位提示
    await loginWin.webContents.executeJavaScript(`document.querySelectorAll('.slot-card')[2].click()`, true);
    await sleep(150);
    const emptySel = await loginWin.webContents.executeJavaScript(`document.getElementById('selected-account').textContent.replace(/\\s+/g, ' ').trim()`, true);
    await shot(loginWin, '22-login-empty-slot', 300);
    check('登录窗口：点空位提示「这个位子还空着」', emptySel.includes('这个位子还空着'), emptySel.slice(0, 40));

    // OAuth 标签页
    await loginWin.webContents.executeJavaScript(`document.querySelector('.lp-tabs button[data-tab="oauth"]').click()`, true);
    await sleep(300);
    await shot(loginWin, '23-login-oauth', 300);
    const oauthVisible = await loginWin.webContents.executeJavaScript(`document.getElementById('pane-oauth').classList.contains('active') && document.getElementById('oa-redirect').value.includes('api.weibo.com/oauth2/default.html')`, true);
    check('登录窗口：开放平台 OAuth 2.0 表单（App Key / Secret / 回调地址 / code / Token）', oauthVisible, '');

    // 回到快捷登陆，登录演示账号，抓忙碌遮罩
    await loginWin.webContents.executeJavaScript(`(() => { document.querySelector('.lp-tabs button[data-tab="quick"]').click(); document.querySelectorAll('.slot-card')[0].click(); document.getElementById('btn-login').click(); return true; })()`, true);
    await sleep(120);
    if (!loginWin.isDestroyed()) await shot(loginWin, '24-login-busy', 60).catch(() => {});
    const busyText = loginWin.isDestroyed() ? '' : await loginWin.webContents.executeJavaScript(`document.getElementById('busy-text').textContent`, true).catch(() => '');

    // 等待主窗口
    let mainWin = null;
    await waitFor(() => { const w = hooks.getMainWindow(); if (w && !w.isDestroyed()) { mainWin = w; return true; } return false; }, 15000, 'main window after login');
    hook(mainWin, 'main');
    await waitReady(mainWin);
    await sleep(1000);
    const logged = await js(mainWin, `({ mode: __wb.state.mode, name: __wb.state.account.name, slot: __wb.state.session.activeSlot, autoLogin: __wb.state.session.autoLogin, cards: document.querySelectorAll('#view .post-card').length })`);
    check('快捷登陆：进入主窗口为离线演示账号，且「下次自动登录」已写入', logged.mode === 'demo' && logged.slot === 0 && logged.autoLogin === true && logged.cards === 10, JSON.stringify(logged));
    check('登录中遮罩仍显示 2013 年的「正在登录，请稍候...」', busyText.includes('正在登录，请稍候'), busyText);
    await shot(mainWin, '25-after-login', 300);

    // 再打开登录窗口，确认已登录账号显示在当前位
    await js(mainWin, `wb.win.openLogin()`);
    let loginWin2 = null;
    await waitFor(() => { const w = hooks.getLoginWindow(); if (w && !w.isDestroyed() && w !== loginWin) { loginWin2 = w; return true; } return false; }, 8000, 'login window reopened');
    hook(loginWin2, 'login2');
    await waitFor(() => loginWin2.webContents.executeJavaScript(`document.body.classList.contains('ready')`, true), 10000, 'login2 ready');
    await sleep(600);
    const reopened = await loginWin2.webContents.executeJavaScript(`({ activeName: (document.querySelector('.slot-card.active .sc-name') || {}).textContent, btn: document.getElementById('btn-login').textContent, remember: document.getElementById('chk-remember').checked })`, true);
    await shot(loginWin2, '26-login-reopen', 300);
    check('再次打开登录窗口：默认选中当前账号位 + 记忆勾选状态', reopened.activeName === '文少' && reopened.remember === true, JSON.stringify(reopened));
    loginWin2.close();
    await sleep(300);

    const report = {
      flow: 'login', ranAt: new Date().toISOString(),
      passed: checks.filter((c) => c.ok).length, failed: checks.filter((c) => !c.ok).length,
      checks, errors, logs: logs.slice(-80),
    };
    fs.writeFileSync(path.join(outDir, 'verify-login.json'), JSON.stringify(report, null, 2), 'utf8');
    console.log(`[capture] login flow done: ${report.passed} passed, ${report.failed} failed, ${errors.length} console errors`);
    return report;
  }

  try {
    const report = flow === 'login' ? await runLoginFlow() : await runMainFlow();
    await sleep(400);
    app.exit(report.failed > 0 ? 2 : 0);
  } catch (err) {
    console.error('[capture] FATAL', err && err.stack || err);
    try {
      fs.writeFileSync(path.join(outDir, 'capture-fatal.log'), String(err && err.stack || err) + '\n\n' + logs.slice(-60).join('\n'), 'utf8');
    } catch { /* ignore */ }
    await sleep(300);
    app.exit(1);
  }
  return new Promise(() => {});
};