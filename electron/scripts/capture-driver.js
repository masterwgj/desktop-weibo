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

  // =========================================================================
  // 真实微博链路验收（对本地 mock 微博服务器；不接触真实账号）
  // 环境变量：WB_API_BASE=http://127.0.0.1:8899/2/ WB_START=login WB_CAPTURE_FLOW=live
  // =========================================================================
  async function runLiveFlow() {
    const checks = [];
    const check = (name, ok, detail = '') => {
      checks.push({ name, ok: !!ok, detail: String(detail) });
      console.log('[check]', ok ? 'PASS' : 'FAIL', name, detail ? '— ' + detail : '');
    };
    const test = async (name, fn) => {
      try { const r = await fn(); check(name, r && r.ok, r && r.detail); }
      catch (err) { check(name, false, 'EXCEPTION: ' + (err && err.message || err)); }
    };

    let loginWin = null;
    await waitFor(() => { const w = hooks.getLoginWindow(); if (w && !w.isDestroyed()) { loginWin = w; return true; } return false; }, 15000, 'login window');
    hook(loginWin, 'login');
    await waitFor(() => loginWin.webContents.executeJavaScript(`document.body.classList.contains('ready')`, true), 15000, 'login ready');
    loginWin.setContentSize(1000, 660);
    loginWin.center();
    await sleep(500);
    await loginWin.webContents.executeJavaScript(`document.querySelector('.lp-tabs button[data-tab="oauth"]').click()`, true);
    await sleep(300);
    await shot(loginWin, '01-login-oauth', 250);
    await loginWin.webContents.executeJavaScript(`(() => {
      const t = document.getElementById('oa-token');
      t.value = 'MOCK_ACCESS_TOKEN';
      t.dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('oa-token-login').click();
      return true;
    })()`, true);

    let mainWin = null;
    await waitFor(() => { const w = hooks.getMainWindow(); if (w && !w.isDestroyed()) { mainWin = w; return true; } return false; }, 20000, 'main window after live token login');
    hook(mainWin, 'main');
    await waitReady(mainWin);
    mainWin.setContentSize(1440, 900);
    mainWin.center();
    await waitFor(() => js(mainWin, `__wb.state.mode === 'live' && Object.values(__wb.state.live.feeds).some(f => f.loaded && f.posts.length > 0)`), 25000, 'live home feed');
    await sleep(900);
    await shot(mainWin, '01-home', 300);
    await test('真实 Access Token 登录（经登录窗口 oauth.profile）：进入 live 模式并拉到关注流', async () => {
      const r = await js(mainWin, `({ mode: __wb.state.mode, token: __wb.state.token, uid: __wb.state.account && __wb.state.account.uid, name: __wb.state.account && __wb.state.account.name, cards: document.querySelectorAll('#view .post-card').length, real: Object.values(__wb.state.live.posts).every(p => p.isLive) })`);
      return { ok: r.mode === 'live' && r.token === 'MOCK_ACCESS_TOKEN' && r.uid === '1001' && r.name === '文少' && r.cards > 0 && r.real, detail: JSON.stringify(r) };
    });

    // 我的关注分组（真实 friendships/groups）
    await js(mainWin, `__wb.navigate('following')`);
    await waitFor(() => js(mainWin, `__wb.state.live.groupsLoaded === true`), 15000, 'live groups loaded');
    await sleep(500);
    await shot(mainWin, '02-following-groups', 300);
    await test('我的关注：读取真实 friendships/groups 分组卡片', async () => {
      const r = await js(mainWin, `({ cards: document.querySelectorAll('#view .group-card').length, names: __wb.state.live.groups.map(g => g.name), title: (document.querySelector('#center-top') || {}).textContent || '' })`);
      return { ok: r.cards === 3 && r.names.includes('科技数码') && r.names.includes('广州同城') && r.names.includes('老同事'), detail: JSON.stringify(r) };
    });

    // 分组 1：正常分组时间线
    await js(mainWin, `document.querySelector('[data-action="following-group"][data-group-id="1"]').click()`);
    await waitFor(() => js(mainWin, `(() => { const e = __wb.state.live.feeds['following|1']; return e && e.loaded && e.posts.length > 0; })()`), 15000, 'group 1 feed');
    await sleep(500);
    await shot(mainWin, '03-group-tech', 300);
    await test('进入分组「科技数码」：真实 friendships/groups/timeline 返回分组微博', async () => {
      const r = await js(mainWin, `({ count: __wb.state.live.feeds['following|1'].posts.length, note: __wb.state.live.feeds['following|1'].note || '', cards: document.querySelectorAll('#view .post-card').length })`);
      return { ok: r.count > 0 && r.cards > 0, detail: JSON.stringify(r) };
    });

    // 分组 2：timeline 10014 → 自动降级 members + home_timeline 过滤
    await js(mainWin, `__wb.navigate('following', { groupId: '2' })`);
    await waitFor(() => js(mainWin, `(() => { const e = __wb.state.live.feeds['following|2']; return e && e.loaded && e.posts.length > 0; })()`), 15000, 'group 2 fallback feed');
    await sleep(500);
    await shot(mainWin, '04-group-fallback', 300);
    await test('分组「广州同城」10014 权限不足：自动降级为分组成员 + 关注流过滤', async () => {
      const r = await js(mainWin, `({ count: __wb.state.live.feeds['following|2'].posts.length, note: __wb.state.live.feeds['following|2'].note || '', authors: [...new Set(__wb.state.live.feeds['following|2'].posts.map(p => (__wb.state.live.users[p.authorId] || {}).name))] })`);
      return { ok: r.count > 0 && r.note.includes('降级') && r.authors.includes('广州吃喝玩乐'), detail: JSON.stringify(r) };
    });

    // 热门
    await js(mainWin, `__wb.navigate('hot')`);
    await waitFor(() => js(mainWin, `(() => { const e = __wb.state.live.feeds['hot']; return e && e.loaded && e.posts.length > 0; })()`), 15000, 'hot feed');
    await sleep(450);
    await shot(mainWin, '05-hot', 300);

    // 消息：真实 comments/to_me + statuses/mentions
    await js(mainWin, `__wb.navigate('notifications')`);
    await waitFor(() => js(mainWin, `__wb.state.live.notifs && __wb.state.live.notifs.loaded === true && (__wb.state.live.notifs.comments || []).length > 0`), 15000, 'live notifications');
    await sleep(500);
    await shot(mainWin, '06-messages-comments', 300);
    await test('消息：真实 comments/to_me 显示别人对我微博的评论，并可打开原微博详情', async () => {
      const r = await js(mainWin, `(async () => {
        const nf = __wb.state.live.notifs;
        const items = document.querySelectorAll('#view .notif-item').length;
        const first = document.querySelector('#view .notif-item');
        if (first) first.click();
        await new Promise(r => setTimeout(r, 600));
        const modal = !!document.querySelector('#modal-root .detail-modal');
        const detailText = (document.querySelector('#modal-root .detail-modal') || {}).textContent || '';
        window.__wb.modals.close();
        return { comments: (nf.comments || []).length, mentions: (nf.mentions || []).length, items, modal, hasComment: detailText.includes('评论') };
      })()`);
      return { ok: r.comments > 0 && r.items === r.comments && r.modal, detail: JSON.stringify(r) };
    });

    // AI 设置：通过设置弹窗 UI 填入 mock OpenAI 兼容服务
    await js(mainWin, `__wb.modals.openSettings('ai')`);
    await sleep(450);
    await js(mainWin, `(() => {
      const set = (id, v) => { const el = document.getElementById(id); if (el) { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); } };
      set('ai-base', 'http://127.0.0.1:8899/v1');
      set('ai-key', 'test-key');
      set('ai-model', 'mock-model');
      set('ai-maxscan', '5');
      const sw = document.querySelector('[data-ai-toggle="autoReply"]');
      if (sw && !sw.classList.contains('on')) sw.click();
      return true;
    })()`);
    await sleep(500);
    await shot(mainWin, '08-ai-settings', 300);
    await js(mainWin, `document.querySelector('[data-m-act="ai-run-once"]').click()`);
    await waitFor(() => js(mainWin, `(() => { const c = __wb.state.data.ai; return !!(c && c.lastScanAt && c.repliedCids && c.repliedCids.length > 0 && !__wb.state.live.ai.running); })()`), 30000, 'AI auto reply real comments');
    await sleep(500);
    await shot(mainWin, '09-ai-settings-after-scan', 300);
    await test('AI 自动回复：大模型生成回复并通过 comments/reply 真实回复我微博下的评论', async () => {
      const r = await js(mainWin, `({ base: __wb.state.data.ai.baseUrl, model: __wb.state.data.ai.model, auto: __wb.state.data.ai.autoReply, replied: (__wb.state.data.ai.repliedCids || []).length, last: __wb.state.data.ai.lastResult || '' })`);
      return { ok: r.base.includes('127.0.0.1:8899') && r.auto === true && r.replied > 0, detail: JSON.stringify(r) };
    });
    await js(mainWin, `window.__wb.modals.close()`);
    await sleep(350);

    // 详情：检查 AI 回复出现在评论区
    const aiPostId = await js(mainWin, `(() => { const p = Object.values(__wb.state.live.posts).find(x => (__wb.state.live.comments[x.id] || []).some(c => c.isAi)); return p ? p.id : ''; })()`);
    if (aiPostId) {
      await js(mainWin, `__wb.modals.openDetail(${JSON.stringify(aiPostId)})`);
      await sleep(700);
      await shot(mainWin, '10-detail-ai-replies', 300);
    }
    await test('详情弹窗：AI 自动回复以真实评论形式出现（带「AI」标记）', async () => {
      const r = await js(mainWin, `({ postId: ${JSON.stringify(aiPostId)}, aiMarks: document.querySelectorAll('#modal-root .comment-ai, #modal-root .ai-badge, #modal-root [data-ai="1"]').length, text: (document.querySelector('#modal-root .detail-modal') || {}).textContent || '' })`);
      const hasKnown = r.text.includes('已回复') || r.text.includes('AI') || r.text.includes('mock-model');
      return { ok: !!r.postId && hasKnown, detail: JSON.stringify({ postId: r.postId, aiMarks: r.aiMarks, hasKnown }) };
    });
    await js(mainWin, `window.__wb.modals.close()`);
    await sleep(300);

    // 发布测试微博（纯文本 + 真实 multipart 图片上传）
    const e2ePublish = await js(mainWin, `(async () => {
      const t1 = await __wb.actions.publishPost({ text: '[E2E] Electron 真实发布测试（稍后自动删除）', images: [] });
      const c = document.createElement('canvas'); c.width = 64; c.height = 64;
      const g = c.getContext('2d'); g.fillStyle = '#ff8200'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#fff'; g.fillRect(16, 16, 32, 32);
      const dataUrl = c.toDataURL('image/png');
      const t2 = await __wb.actions.publishPost({ text: '[E2E] Electron 真实图片上传测试（稍后自动删除）', images: [dataUrl] });
      return { t1: t1.ok ? t1.post.id : null, e1: t1.error || '', t2: t2.ok ? t2.post.id : null, e2: t2.error || '', img: t2.ok ? (t2.post.images || []).length : 0 };
    })()`);
    check('发布：statuses/update 纯文本 + statuses/upload multipart 图片上传 均被 mock 接收', !!(e2ePublish.t1 && e2ePublish.t2), JSON.stringify(e2ePublish));

    // 赞 / 收藏 / 评论 / 转发 / 搜索（均走真实接口）
    const postId = e2ePublish.t1 || '';
    const interact = await js(mainWin, `(async () => {
      const pid = ${JSON.stringify(postId)};
      const out = {};
      try { await wb.weibo.call({ token: __wb.state.token, endpoint: 'attitudes/create', params: { id: pid }, method: 'POST' }); out.like = 'ok'; } catch (e) { out.like = String(e.message || e); }
      try { await wb.weibo.call({ token: __wb.state.token, endpoint: 'favorites/create', params: { id: pid }, method: 'POST' }); out.fav = 'ok'; } catch (e) { out.fav = String(e.message || e); }
      try { await __wb.actions.addComment(pid, 'E2E 评论测试（随测试微博一起删除）'); out.comment = 'ok'; } catch (e) { out.comment = String(e.message || e); }
      try { const rr = await wb.weibo.call({ token: __wb.state.token, endpoint: 'statuses/repost', params: { id: pid, status: 'E2E 转发测试' }, method: 'POST' }); out.repost = 'ok'; out.repostId = String(rr.idstr || rr.id || ''); } catch (e) { out.repost = String(e.message || e); out.repostId = ''; }
      return out;
    })()`);
    check('互动：attitudes/create、favorites/create、comments/create、statuses/repost 真实落库', interact.like === 'ok' && interact.fav === 'ok' && interact.comment === 'ok' && interact.repost === 'ok', JSON.stringify(interact));

    await js(mainWin, `__wb.navigate('search', { q: '咖啡' })`);
    await waitFor(() => js(mainWin, `(() => { const e = Object.values(__wb.state.live.feeds).find(f => f.loaded && f.posts.length > 0 && f.posts.some(p => p.text.includes('咖啡'))); return !!e; })()`), 15000, 'live search feed');
    await sleep(450);
    await shot(mainWin, '11-search', 300);
    await test('搜索：search/statuses 真实搜索关键词', async () => {
      const r = await js(mainWin, `({ cards: document.querySelectorAll('#view .post-card').length, q: __wb.state.route.params.q })`);
      return { ok: r.cards > 0 && r.q === '咖啡', detail: JSON.stringify(r) };
    });

    // 我的微博 + 通过卡片菜单删除测试微博（真实 statuses/destroy）
    await js(mainWin, `__wb.navigate('mine')`);
    await waitFor(() => js(mainWin, `(() => { const e = __wb.state.live.feeds['mine']; return e && e.loaded && !e.loading; })()`), 15000, 'mine feed loaded');
    await sleep(500);
    await shot(mainWin, '12-mine-with-test-posts', 300);
    const delResult = await js(mainWin, `(async () => {
      window.confirm = () => true;
      const ids = [${JSON.stringify(e2ePublish.t1 || '')}, ${JSON.stringify(e2ePublish.t2 || '')}, ${JSON.stringify(interact.repostId || '')}].filter(Boolean);
      const out = [];
      for (const id of ids) {
        // 直接调用页面真实删除链路（卡片菜单 → 删除按钮），确保 live 自己微博也有删除入口
        const menuBtn = document.querySelector('.post-card[data-post-id="' + id + '"] [data-action="more-post"]');
        let viaMenu = false;
        if (menuBtn) {
          menuBtn.click();
          await new Promise(r => setTimeout(r, 180));
          const del = document.querySelector('#pop-root [data-action="delete-post"]');
          viaMenu = !!del;
          if (del) del.click();
        }
        await new Promise(r => setTimeout(r, 900));
        out.push({ id, viaMenu, existsLocally: !!__wb.state.live.posts[id] });
      }
      return out;
    })()`);
    await sleep(600);
    await shot(mainWin, '13-after-delete', 300);
    check('删除自己的真实微博：卡片菜单出现「删除微博」并调用 statuses/destroy（含 live 帖子与转发）', Array.isArray(delResult) && delResult.length >= 2 && delResult.every((x) => x.viaMenu && !x.existsLocally), JSON.stringify(delResult));

    const report = {
      flow: 'live', ranAt: new Date().toISOString(),
      passed: checks.filter((c) => c.ok).length, failed: checks.filter((c) => !c.ok).length,
      checks, errors, logs: logs.slice(-100),
      publishedIds: e2ePublish,
    };
    fs.writeFileSync(path.join(outDir, 'verify-live.json'), JSON.stringify(report, null, 2), 'utf8');
    console.log(`[capture] live flow done: ${report.passed} passed, ${report.failed} failed, ${errors.length} console errors`);
    return report;
  }

  try {
    const report = flow === 'login' ? await runLoginFlow() : (flow === 'live' ? await runLiveFlow() : await runMainFlow());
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