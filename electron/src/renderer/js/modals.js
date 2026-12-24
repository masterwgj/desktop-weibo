// 弹窗层：发布器 / 微博详情 / 转发 / 图片灯箱 / 视频 / 设置 / 关于
import { icon } from './icons.js';
import * as U from './utils.js';

const MAX_CHARS = 2000;
const REPOST_MAX = 140;
const EMOJIS = ['😀', '😄', '😁', '😆', '😅', '😂', '🤣', '😊', '😇', '🙂', '😉', '😍', '🥰', '😘', '😋', '😜', '🤪', '🤓', '😎', '🥳', '😏', '😒', '😞', '😢', '😭', '😤', '😠', '🤯', '😳', '🥺', '🤔', '🤭', '🫠', '🫡', '🤗', '🤫', '😴', '🥱', '🤤', '😪', '🫶', '👍', '👎', '👏', '🙌', '🙏', '💪', '👌', '✌️', '🤝', '❤️', '🧡', '💛', '💚', '💙', '💜', '🔥', '✨', '🎉', '🎊', '🌹', '☕', '🍜', '🍰', '🐱', '🐦', '🌱', '🌙', '☀️', '🌈', '📷', '💻', '🎧', '🚀', '💡', '✅', '❌', '👀', '💬'];

const AI_PRESETS = [
  ['DeepSeek', 'https://api.deepseek.com', 'deepseek-chat'],
  ['OpenAI', 'https://api.openai.com/v1', 'gpt-4o-mini'],
  ['通义千问', 'https://dashscope.aliyuncs.com/compatible-mode/v1', 'qwen-plus'],
  ['Moonshot', 'https://api.moonshot.cn/v1', 'moonshot-v1-8k'],
  ['硅基流动', 'https://api.siliconflow.cn/v1', 'Qwen/Qwen2.5-7B-Instruct'],
  ['Ollama 本地', 'http://127.0.0.1:11434/v1', 'qwen2.5:7b'],
];

export function createModals(ctx) {
  const { state, wb, toast } = ctx;
  const root = document.getElementById('modal-root');

  let composer = null;
  let detail = null;
  let repost = null;
  let lightbox = null;
  let video = null;
  let videoTimer = null;
  let settingsTab = 'appearance';

  const me = () => ctx.me();
  const d = () => state.data;

  // =========================================================================
  // 通用
  // =========================================================================
  function modalShell(inner, extraClass = '', backdropClose = true) {
    return `<div class="modal-backdrop" data-backdrop="${backdropClose ? '1' : '0'}">${inner}</div>`.replace('class="modal-backdrop"', 'class="modal-backdrop"');
  }

  function render() {
    const m = state.ui.modal;
    if (!m) {
      root.innerHTML = '';
      return;
    }
    const wrap = (html) => `<div class="modal-backdrop" data-backdrop="1">${html}</div>`;
    switch (m.type) {
      case 'composer': root.innerHTML = wrap(composerHTML()); updateComposerCounter(); break;
      case 'detail': root.innerHTML = wrap(detailHTML()); break;
      case 'repost': root.innerHTML = wrap(repostHTML()); break;
      case 'settings': root.innerHTML = wrap(settingsHTML()); break;
      case 'about': root.innerHTML = wrap(aboutHTML()); break;
      case 'lightbox': root.innerHTML = lightboxHTML(); break;
      case 'video': root.innerHTML = videoHTML(); break;
      default: root.innerHTML = '';
    }
  }

  function close() {
    const m = state.ui.modal;
    if (m && m.type === 'composer') composer = null;
    if (m && m.type === 'detail') detail = null;
    if (m && m.type === 'repost') repost = null;
    if (m && m.type === 'lightbox') lightbox = null;
    if (m && m.type === 'video') { clearVideoTimer(); video = null; }
    state.ui.modal = null;
    root.innerHTML = '';
    if (ctx.onModalClose) ctx.onModalClose();
  }

  function clearVideoTimer() {
    if (videoTimer) { clearInterval(videoTimer); videoTimer = null; }
  }

  function backdropClick(e) {
    if (e.target && e.target.matches && e.target.matches('[data-backdrop="1"]')) {
      if (state.ui.modal && state.ui.modal.type === 'composer') closeComposer(true);
      else close();
    }
  }

  // =========================================================================
  // 发布器
  // =========================================================================
  function openComposer(opts = {}) {
    if (opts.draft) {
      composer = {
        text: opts.draft.text || '',
        images: (opts.draft.images || []).map(toImageItem),
        scheduledAt: null,
        editingDraftId: opts.draft.id || null,
        visibility: 0,
        openPop: null,
        autosaved: false,
      };
    } else {
      composer = {
        text: opts.prefill || '',
        images: (opts.images || []).map(toImageItem),
        scheduledAt: null,
        editingDraftId: null,
        visibility: 0,
        openPop: null,
        autosaved: false,
      };
    }
    state.ui.modal = { type: 'composer' };
    render();
    focusComposerEnd();
  }

  function toImageItem(it) {
    if (typeof it === 'string') return { name: '图片', dataUrl: it };
    return { name: it.name || '图片', dataUrl: it.dataUrl || it.url || '' };
  }

  function focusComposerEnd() {
    requestAnimationFrame(() => {
      const ta = root.querySelector('#composer-text');
      if (ta) { ta.focus(); const len = ta.value.length; try { ta.setSelectionRange(len, len); } catch { /* ignore */ } }
    });
  }

  function composerHTML() {
    const u = me();
    const imgs = composer.images;
    const emojiOpen = composer.openPop === 'emoji';
    const mentionOpen = composer.openPop === 'mention';
    const userList = Object.values(d().users).filter((x) => x.id !== u.id).slice(0, 8);

    const imagesHTML = imgs.length ? `<div class="composer-images">
      ${imgs.map((it, i) => `<div class="ci-item"><img src="${U.safeImg(it.dataUrl)}" alt="${U.escAttr(it.name || '')}"><button class="ci-remove" data-m-act="remove-image" data-index="${i}" title="移除">${icon('close', 13)}</button></div>`).join('')}
      ${imgs.length < 9 ? `<button class="ci-add" data-m-act="add-image">${icon('plus', 22)}<span>${imgs.length}/9</span></button>` : ''}
    </div>` : '';

    const pop = emojiOpen
      ? `<div class="emoji-pop">${EMOJIS.map((e) => `<button data-m-emoji="${e}">${e}</button>`).join('')}</div>`
      : mentionOpen
        ? `<div class="mention-pop">${userList.map((x) => `<button data-m-mention="${U.escAttr(x.name)}"><img src="${U.safeImg(x.avatar)}" alt=""><span>${U.esc(x.name)}</span><span class="muted" style="margin-left:auto;font-size:11px">@${U.esc(x.handle || '')}</span></button>`).join('')}</div>`
        : '';

    const scheduleRow = composer.scheduledAt
      ? `<div class="schedule-row">${icon('clock', 15)}<span>定时发布：</span><input type="datetime-local" id="composer-when" value="${U.toLocalInput(composer.scheduledAt)}"><button class="link-btn" data-m-act="clear-schedule">取消定时</button><span style="color:var(--text-3)">到点自动发出（演示模式下写入本地）</span></div>`
      : '';

    return `<div class="modal composer-modal" role="dialog" aria-modal="true" aria-label="发布新微博">
      <div class="composer-banner"></div>
      <div class="modal-head">
        <div class="modal-head-main">
          <h2 class="modal-title">${composer.editingDraftId ? '编辑草稿' : '发布新微博'}</h2>
          <div class="modal-sub">${state.mode === 'live' ? '当前为开放平台账号 · 发布将调用真实接口' : '离线演示模式 · 发布只保存在本地'}</div>
        </div>
        <button class="modal-close" data-m-close title="关闭 (Esc)">${icon('close', 18)}</button>
      </div>
      <div class="composer-body">
        <div class="composer-head">
          <img class="avatar sm" src="${U.safeImg(u.avatar)}" alt="">
          <div>
            <div class="ch-name">${U.esc(u.name)}</div>
            <div class="ch-hint">这一刻的想法…</div>
          </div>
          <select class="composer-visibility" id="composer-visibility" title="可见范围">
            <option value="0" ${composer.visibility === 0 ? 'selected' : ''}>公开</option>
            <option value="1" ${composer.visibility === 1 ? 'selected' : ''}>仅自己可见</option>
          </select>
        </div>
        <textarea class="composer-textarea" id="composer-text" maxlength="2200" placeholder="有什么新鲜事想告诉大家？ #话题# @朋友 也可以加进来">${U.esc(composer.text)}</textarea>
        ${imagesHTML}
      </div>
      <div class="composer-toolbar">
        <button class="tool-btn" data-m-act="add-image" title="选择图片（最多 9 张，也支持拖拽、粘贴）">${icon('image', 18)}<span>图片</span>${imgs.length ? `<span class="tool-count">${imgs.length}</span>` : ''}</button>
        <button class="tool-btn tool-topic" data-m-act="topic" title="插入话题">${d().settings.classic ? '<img src="assets/legacy/topic-2013.png" alt="">' : icon('hash', 18)}<span>话题</span></button>
        <button class="tool-btn" data-m-act="mention" title="提及好友">${icon('at', 18)}<span>@ 提及</span></button>
        <button class="tool-btn" data-m-act="emoji" title="表情">${icon('smile', 18)}<span>表情</span></button>
        <button class="tool-btn ${composer.scheduledAt ? 'active' : ''}" data-m-act="schedule" title="定时发（2013 年旧版就有这个按钮）">${icon('clock', 18)}<span>定时发</span></button>
      </div>
      ${scheduleRow}
      ${pop}
      <div class="modal-foot">
        <div class="composer-foot-note">
          <span class="char-count" id="composer-count">你还可以输入 ${MAX_CHARS - composer.text.length} 字</span>
          <span class="composer-draft-badge">${composer.editingDraftId ? '正在编辑草稿' : '关闭时会自动存草稿'}</span>
        </div>
        <div class="mf-right">
          <button class="btn btn-ghost" data-m-act="save-draft">存草稿</button>
          <button class="btn btn-primary" data-m-act="publish" id="composer-publish">${composer.scheduledAt ? '加入定时队列' : '发布微博'}</button>
        </div>
      </div>
    </div>`;
  }

  function updateComposerCounter() {
    const ta = root.querySelector('#composer-text');
    const count = root.querySelector('#composer-count');
    const btn = root.querySelector('#composer-publish');
    if (!ta || !count || !btn || !composer) return;
    const left = MAX_CHARS - ta.value.length;
    count.textContent = left >= 0 ? `你还可以输入 ${left} 字` : `超出 ${-left} 字`;
    count.classList.toggle('warn', left < 100 && left >= 0);
    count.classList.toggle('over', left < 0);
    btn.disabled = ta.value.trim().length === 0 || left < 0;
    composer.text = ta.value;
  }

  function insertComposerText(text, selectFrom, selectTo) {
    const ta = root.querySelector('#composer-text');
    if (!ta || !composer) return;
    const start = ta.selectionStart == null ? ta.value.length : ta.selectionStart;
    const end = ta.selectionEnd == null ? ta.value.length : ta.selectionEnd;
    ta.value = ta.value.slice(0, start) + text + ta.value.slice(end);
    composer.text = ta.value;
    const s = start + (selectFrom == null ? text.length : selectFrom);
    const e = start + (selectTo == null ? text.length : selectTo);
    ta.focus();
    try { ta.setSelectionRange(s, e); } catch { /* ignore */ }
    updateComposerCounter();
  }

  async function addImagesFromPicker() {
    if (!composer) return;
    const remain = 9 - composer.images.length;
    if (remain <= 0) { toast('最多只能放 9 张图片（2013 年只能传 1 张）', 'info'); return; }
    const picked = await wb.dialog.pickImages();
    if (!picked || !picked.length) return;
    for (const it of picked.slice(0, remain)) composer.images.push({ name: it.name, dataUrl: it.dataUrl });
    if (picked.length > remain) toast(`最多 9 张，已保留前 ${remain} 张`, 'info');
    composer.openPop = null;
    toast('图片已附加，发条微博看看吧～', 'success', 'legacy');
    render();
    focusComposerEnd();
  }

  async function addImagesFromFiles(files) {
    if (!composer || !files || !files.length) return;
    const remain = 9 - composer.images.length;
    if (remain <= 0) { toast('最多只能放 9 张图片（2013 年只能传 1 张）', 'info'); return; }
    const list = Array.from(files).slice(0, remain);
    let added = 0;
    for (const f of list) {
      if (!f.type.startsWith('image/')) continue;
      if (f.size > 25 * 1024 * 1024) continue;
      try {
        if (f.type === 'image/gif' && f.size < 6 * 1024 * 1024) {
          const dataUrl = await readFileDataUrl(f);
          composer.images.push({ name: f.name, dataUrl });
          added++;
        } else {
          const dataUrl = await resizeImageFile(f, 1600, 0.86);
          composer.images.push({ name: f.name, dataUrl });
          added++;
        }
      } catch { /* skip */ }
    }
    if (added) {
      composer.openPop = null;
      toast('图片已附加，发条微博看看吧～', 'success', 'legacy');
      render();
      focusComposerEnd();
    }
  }

  function readFileDataUrl(file) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result);
      fr.onerror = reject;
      fr.readAsDataURL(file);
    });
  }

  function resizeImageFile(file, maxSide, quality) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => {
        const img = new Image();
        img.onload = () => {
          let { width: w, height: h } = img;
          const scale = Math.min(1, maxSide / Math.max(w, h));
          w = Math.round(w * scale); h = Math.round(h * scale);
          const canvas = document.createElement('canvas');
          canvas.width = w; canvas.height = h;
          const g = canvas.getContext('2d');
          g.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.onerror = reject;
        img.src = fr.result;
      };
      fr.onerror = reject;
      fr.readAsDataURL(file);
    });
  }

  function saveDraftFromComposer(showToast = true) {
    if (!composer) return false;
    const text = composer.text.trim();
    if (!text && !composer.images.length) {
      if (showToast) toast('您什么都没写耶', 'info', 'legacy');
      return false;
    }
    ctx.actions.saveDraft({
      id: composer.editingDraftId,
      text: composer.text,
      images: composer.images.map((i) => ({ name: i.name, dataUrl: i.dataUrl })),
    });
    if (showToast) toast('已存入草稿箱', 'success');
    return true;
  }

  function closeComposer(saveDraft) {
    if (saveDraft && composer) {
      const hasContent = composer.text.trim().length > 0 || composer.images.length > 0;
      if (hasContent) {
        saveDraftFromComposer(false);
        toast('已帮你存进草稿箱，下次接着写', 'info');
      }
    }
    composer = null;
    close();
  }

  async function publishFromComposer() {
    if (!composer) return;
    const raw = composer.text;
    const text = raw.trim();
    if (!text && !composer.images.length) { toast('您什么都没写耶', 'info', 'legacy'); return; }
    if (!text) { toast('至少写几个字吧，光发图片看不太懂', 'info'); return; }
    if (raw.length > MAX_CHARS) { toast(`对不起，超出 ${MAX_CHARS} 字限制（2013 年这里是 140 字）`, 'error', 'legacy'); return; }
    const images = composer.images.map((i) => i.dataUrl);

    if (composer.scheduledAt) {
      const t = new Date(composer.scheduledAt).getTime();
      if (isNaN(t) || t <= Date.now()) { toast('定时时间要晚于现在哦', 'error'); return; }
      ctx.actions.addScheduled({ text, images, scheduledAt: new Date(t).toISOString() });
      if (composer.editingDraftId) ctx.actions.deleteDraft(composer.editingDraftId);
      composer = null;
      close();
      toast('已加入定时发布队列', 'success');
      ctx.refreshAll();
      return;
    }

    const btn = root.querySelector('#composer-publish');
    if (btn) { btn.disabled = true; btn.textContent = '发布中…'; }
    const res = await ctx.actions.publishPost({ text: raw, images, visibility: composer.visibility });
    if (res && res.ok) {
      if (composer.editingDraftId) ctx.actions.deleteDraft(composer.editingDraftId);
      composer = null;
      close();
      toast('发布成功！', 'success');
      ctx.actions.afterPublish();
    } else {
      if (btn) { btn.disabled = false; btn.textContent = '发布微博'; }
      toast((res && res.error) || '发布失败', 'error');
    }
  }

  // =========================================================================
  // 详情 + 评论
  // =========================================================================
  function openDetail(postId) {
    detail = { postId, replyTo: null, replyCid: null, draftText: '', text: '', loading: false };
    state.ui.modal = { type: 'detail', postId };
    render();
    ctx.actions.loadLiveComments(postId).then((loaded) => {
      if (loaded && detail && detail.postId === postId) render();
    });
  }

  function detailHTML() {
    const post = ctx.getPost(detail.postId);
    if (!post) {
      return `<div class="modal detail-modal"><div class="modal-body"><div class="empty-state"><div class="es-emoji">🍃</div><div class="es-title">这条微博找不到了</div></div></div></div>`;
    }
    const comments = ctx.getComments(detail.postId);
    const u = me();
    const list = comments.length
      ? comments.map((c) => {
          const cu = ctx.getUser(c.authorId);
          return `<div class="comment-item" data-comment-id="${U.escAttr(c.id)}">
            <button data-profile="${U.escAttr(c.authorId)}" title="查看主页"><img class="avatar sm" src="${U.safeImg(cu.avatar)}" alt=""></button>
            <div class="comment-main">
              <div class="comment-head">
                <button class="comment-name" data-profile="${U.escAttr(c.authorId)}">${U.esc(cu.name)}</button>
                ${cu.verified ? `<span class="verified ${cu.verified === 'blue' ? 'blue' : ''}">${ctx.VERIFIED}</span>` : ''}
                ${c.authorId === post.authorId ? '<span class="chip chip-soft">作者</span>' : ''}
                ${c.isAi ? `<span class="chip chip-soft" data-ai="1" title="由本机配置的大模型生成并经 comments/reply 真实发出">${icon('sparkles', 11)}AI 自动回复</span>` : ''}
                <span class="comment-time">${U.fmtTime(c.createdAt)}</span>
              </div>
              <div class="comment-text">${c.replyTo ? `<span class="muted">回复 </span><span class="mention">@${U.esc(c.replyTo)}</span>：` : ''}${U.linkify(c.text)}</div>
              <div class="comment-actions">
                <button class="comment-act ${c.likedByMe ? 'liked' : ''}" data-m-act="like-comment" data-comment-id="${U.escAttr(c.id)}">${icon('heart', 13)}<span>${c.likes || (c.likedByMe ? 1 : '赞')}</span></button>
                <button class="comment-act" data-m-act="reply-comment" data-name="${U.escAttr(cu.name)}" data-comment-id="${U.escAttr(c.id)}">${icon('comment', 13)}回复</button>
                ${state.mode === 'live' && c.authorId !== u.id ? `<button class="comment-act" data-m-act="ai-reply" data-comment-id="${U.escAttr(c.id)}" data-name="${U.escAttr(cu.name)}" data-text="${U.escAttr(c.text || '')}">${icon('sparkles', 13)}AI 回复</button>` : ''}
              </div>
            </div>
          </div>`;
        }).join('')
      : `<div class="empty-state" style="padding:30px 16px"><div class="es-emoji">🛋️</div><div class="es-title">还没有评论</div><div class="es-desc">2013 年这叫「抢沙发」，现在你可以直接说点什么。</div></div>`;

    return `<div class="modal detail-modal" role="dialog" aria-modal="true" aria-label="微博详情">
      <div class="modal-head">
        <div class="modal-head-main">
          <h2 class="modal-title">微博详情</h2>
          <div class="modal-sub">${state.mode === 'live' ? '开放平台实时数据' : '离线演示数据'} · 转发 ${U.fmtCount(post.repostCount || 0)} · 赞 ${U.fmtCount(post.likeCount || 0)}</div>
        </div>
        <button class="modal-close" data-m-close title="关闭 (Esc)">${icon('close', 18)}</button>
      </div>
      <div class="modal-body">
        <div class="detail-post" data-post-id="${U.escAttr(post.id)}">${ctx.renderPostCard(post, { inDetail: true })}</div>
        <div class="detail-divider"></div>
        <div class="comments-head"><span>评论</span><span class="ch-count">${ctx.commentCountOf(post)} 条 · ${state.mode === 'live' ? '来自开放平台' : '演示数据'}</span></div>
        <div class="comment-input-row">
          <img class="avatar sm" src="${U.safeImg(u.avatar)}" alt="">
          <div class="ci-box">
            <textarea id="detail-comment" rows="1" placeholder="${detail.replyTo ? `回复 @${U.escAttr(detail.replyTo)}：` : '说点什么…（Ctrl + Enter 发送）'}" maxlength="380">${U.esc(detail.draftText || '')}</textarea>
            <div class="ci-foot">
              ${detail.replyTo ? `<span class="comment-reply-to">回复 @${U.esc(detail.replyTo)} <button class="link-btn" data-m-act="cancel-reply" style="font-size:11.5px">取消</button></span>` : '<span class="comment-reply-to">友善发言，理性讨论</span>'}
              <button class="btn btn-primary btn-sm" data-m-act="send-comment">发布</button>
            </div>
          </div>
        </div>
        <div class="comment-list">${list}</div>
      </div>
    </div>`;
  }

  async function sendDetailComment() {
    if (!detail) return;
    const ta = root.querySelector('#detail-comment');
    const text = (ta ? ta.value : '').trim();
    if (!text) { toast('说点什么吧', 'info'); if (ta) ta.focus(); return; }
    if (text.length > 380) { toast('评论太长了（最多 380 字）', 'error'); return; }
    try {
      await ctx.actions.addComment(detail.postId, text, detail.replyTo, detail.replyCid);
      detail.replyTo = null;
      detail.replyCid = null;
      detail.draftText = '';
      if (ta) ta.value = '';
      toast('评论成功', 'success');
      render();
      const ta2 = root.querySelector('#detail-comment');
      if (ta2) ta2.focus();
    } catch (err) {
      toast('评论失败：' + (err && err.message ? err.message : '未知错误'), 'error');
    }
  }

  // =========================================================================
  // 转发
  // =========================================================================
  function openRepost(postId) {
    const post = ctx.getPost(postId);
    if (!post) return;
    repost = { postId, text: '转发微博' };
    state.ui.modal = { type: 'repost', postId };
    render();
    requestAnimationFrame(() => {
      const ta = root.querySelector('#repost-text');
      if (ta) { ta.focus(); ta.setSelectionRange(0, ta.value.length); }
    });
  }

  function repostHTML() {
    const post = ctx.getPost(repost.postId);
    if (!post) return '';
    const u = ctx.getUser(post.authorId);
    return `<div class="modal repost-modal" role="dialog" aria-modal="true" aria-label="转发微博">
      <div class="modal-head">
        <div class="modal-head-main">
          <h2 class="modal-title">转发微博</h2>
          <div class="modal-sub">转发时也可以说点什么（最多 ${REPOST_MAX} 字，和 2013 年一样）</div>
        </div>
        <button class="modal-close" data-m-close>${icon('close', 18)}</button>
      </div>
      <div class="modal-body">
        <textarea class="repost-textarea" id="repost-text" maxlength="160">${U.esc(repost.text)}</textarea>
        <div class="repost-quote">
          <b>@${U.esc(u.name)}</b>：${U.esc(String(post.text || '').replace(/\s+/g, ' ').slice(0, 140))}${String(post.text || '').length > 140 ? '…' : ''}
        </div>
      </div>
      <div class="modal-foot">
        <span class="char-count" id="repost-count">还可以输入 ${REPOST_MAX - repost.text.length} 字</span>
        <div class="mf-right">
          <button class="btn btn-ghost" data-m-close>取消</button>
          <button class="btn btn-primary" data-m-act="send-repost">转发</button>
        </div>
      </div>
    </div>`;
  }

  async function sendRepost() {
    if (!repost) return;
    const ta = root.querySelector('#repost-text');
    const text = (ta ? ta.value : '').trim() || '转发微博';
    if (text.length > REPOST_MAX) { toast('转发内容不能超过 140 字', 'error'); return; }
    try {
      await ctx.actions.repostPost(repost.postId, text);
      repost = null;
      close();
      toast('转发成功', 'success');
      ctx.refreshAll();
    } catch (err) {
      toast('转发失败：' + (err && err.message ? err.message : '未知错误'), 'error');
    }
  }

  // =========================================================================
  // 图片灯箱
  // =========================================================================
  function openLightbox(images, index = 0, caption = '') {
    if (!images || !images.length) return;
    lightbox = { images, index: Math.max(0, Math.min(index, images.length - 1)), zoom: false, caption };
    state.ui.modal = { type: 'lightbox' };
    render();
  }

  function lightboxHTML() {
    const n = lightbox.images.length;
    const src = U.safeImg(lightbox.images[lightbox.index]);
    return `<div class="lightbox" role="dialog" aria-modal="true" aria-label="图片查看">
      <div class="lb-top">
        <span class="lb-counter">${lightbox.index + 1} / ${n}${lightbox.caption ? ' · ' + U.esc(lightbox.caption) : ''}</span>
        <div class="lb-tools">
          <button class="lb-btn" data-m-act="lb-zoom" title="${lightbox.zoom ? '还原' : '放大'}">${icon(lightbox.zoom ? 'zoom-out' : 'zoom-in', 20)}</button>
          <button class="lb-btn" data-m-act="lb-download" title="保存图片">${icon('download', 20)}</button>
          <button class="lb-btn" data-m-act="lb-close" title="关闭 (Esc)">${icon('close', 20)}</button>
        </div>
      </div>
      <div class="lb-stage ${lightbox.zoom ? 'zoomed' : ''}" data-m-act="lb-toggle-zoom">
        <img src="${src}" alt="图片 ${lightbox.index + 1}" draggable="false">
        ${n > 1 ? `<button class="lb-nav prev" data-m-act="lb-prev" title="上一张 (←)">${icon('chevron-left', 24)}</button>` : ''}
        ${n > 1 ? `<button class="lb-nav next" data-m-act="lb-next" title="下一张 (→)">${icon('chevron-right', 24)}</button>` : ''}
      </div>
      <div class="lb-caption">${lightbox.caption ? U.esc(lightbox.caption) + ' · ' : ''}点击图片可${lightbox.zoom ? '还原' : '放大'}，← → 切换，Esc 关闭</div>
    </div>`;
  }

  function lightboxStep(delta) {
    if (!lightbox) return;
    const n = lightbox.images.length;
    lightbox.index = (lightbox.index + delta + n) % n;
    lightbox.zoom = false;
    render();
  }

  async function downloadLightboxImage() {
    if (!lightbox) return;
    const src = lightbox.images[lightbox.index];
    const name = `桌面微博-图片-${lightbox.index + 1}.jpg`;
    try {
      if (src.startsWith('data:')) {
        const a = document.createElement('a');
        a.href = src; a.download = name; a.click();
      } else {
        const res = await fetch(src);
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = name; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
      }
      toast('图片已保存到下载目录', 'success');
    } catch {
      toast('保存失败，可以直接右键图片另存为', 'error');
    }
  }

  // =========================================================================
  // 视频（演示）
  // =========================================================================
  function openVideo(post) {
    if (!post || !post.video) return;
    video = { post, playing: false, progress: 0, duration: parseDuration(post.video.duration) };
    state.ui.modal = { type: 'video' };
    render();
  }

  function parseDuration(str) {
    const m = /^(\d+):(\d+)$/.exec(String(str || '00:30'));
    return m ? Number(m[1]) * 60 + Number(m[2]) : 30;
  }

  function toggleVideoPlay() {
    if (!video) return;
    video.playing = !video.playing;
    clearVideoTimer();
    if (video.playing) {
      videoTimer = setInterval(() => {
        if (!video || !video.playing) return;
        video.progress = Math.min(100, video.progress + 100 / (video.duration * 4));
        const bar = root.querySelector('.fv-progress i');
        const timeEl = root.querySelector('.fv-time');
        const btn = root.querySelector('[data-m-act="fv-toggle"]');
        if (bar) bar.style.width = video.progress + '%';
        if (timeEl) timeEl.textContent = `${U.fmtDuration(video.progress / 100 * video.duration)} / ${U.fmtDuration(video.duration)}`;
        if (video.progress >= 100) {
          video.playing = false;
          clearVideoTimer();
          if (btn) btn.innerHTML = icon('refresh', 30);
        }
      }, 250);
    }
    const btn = root.querySelector('[data-m-act="fv-toggle"]');
    if (btn) btn.innerHTML = video.playing ? icon('pause', 30) : icon('play', 30);
  }

  function videoHTML() {
    const { post, progress, duration, playing } = video;
    return `<div class="lightbox" role="dialog" aria-modal="true" aria-label="视频播放">
      <div class="lb-top">
        <span class="lb-counter">${U.esc(post.video.title || '视频')} · 演示播放器</span>
        <div class="lb-tools"><button class="lb-btn" data-m-act="lb-close">${icon('close', 20)}</button></div>
      </div>
      <div class="lb-stage">
        <div class="lb-fakevideo">
          <img src="${U.safeImg(post.video.poster)}" alt="">
          <div class="fv-overlay">
            <button class="fv-playbig" data-m-act="fv-toggle" title="${playing ? '暂停' : '播放'}">${icon(playing ? 'pause' : 'play', 32)}</button>
            <span class="fv-note">${playing ? '正在演示播放…' : '离线演示：这里不加载真实视频流'}</span>
          </div>
          <div class="fv-progress"><i style="width:${progress}%"></i></div>
          <span class="fv-time">${U.fmtDuration(progress / 100 * duration)} / ${U.fmtDuration(duration)}</span>
        </div>
      </div>
      <div class="lb-caption">${U.esc(post.video.title || '')} · 真实客户端在开放平台接口返回视频地址后可直接播放</div>
    </div>`;
  }

  // =========================================================================
  // 设置
  // =========================================================================
  function openSettings(tab) {
    settingsTab = tab || settingsTab || 'appearance';
    state.ui.modal = { type: 'settings' };
    render();
  }

  function settingsHTML() {
    const s = d().settings;
    const tabs = [
      ['appearance', '外观与主题', 'palette'],
      ['account', '账号与登录', 'user'],
      ['ai', 'AI 自动回复', 'sparkles'],
      ['behavior', '行为与托盘', 'monitor'],
      ['data', '数据与关于', 'database'],
    ];
    let pane = '';
    if (settingsTab === 'appearance') pane = paneAppearance(s);
    else if (settingsTab === 'account') pane = paneAccount();
    else if (settingsTab === 'ai') pane = paneAI();
    else if (settingsTab === 'behavior') pane = paneBehavior(s);
    else pane = paneData();

    return `<div class="modal settings-modal" role="dialog" aria-modal="true" aria-label="设置">
      <div class="modal-head">
        <div class="modal-head-main"><h2 class="modal-title">设置</h2><div class="modal-sub">桌面微博 v${U.esc(state.info.version)} · ${state.mode === 'live' ? '开放平台账号' : '离线演示'}</div></div>
        <button class="modal-close" data-m-close>${icon('close', 18)}</button>
      </div>
      <div class="settings-grid">
        <nav class="settings-nav">
          ${tabs.map(([id, label, ic]) => `<button class="${settingsTab === id ? 'active' : ''}" data-m-tab="${id}">${icon(ic, 17)}${label}</button>`).join('')}
          <div class="sn-foot">v0.1.1 (2013)<br>→ v${U.esc(state.info.version)} (2026)</div>
        </nav>
        <div class="settings-pane">${pane}</div>
      </div>
    </div>`;
  }

  function paneAppearance(s) {
    const classic = !!s.classic;
    return `<h3>外观与主题</h3>
      <div class="pane-desc">默认是重新设计的现代界面；也可以一键回到 2013 年的水滴与蓝。</div>
      <div class="set-section">
        <div class="set-section-title">主题</div>
        <div class="theme-cards">
          <button class="theme-card ${s.theme === 'light' ? 'active' : ''}" data-set-theme="light"><div class="theme-prev tp-light"><div class="tp-side"></div><div class="tp-main"><i></i><i></i><i></i><i></i></div></div><div class="tc-name">浅色</div><div class="tc-desc">晨露白 · 默认</div></button>
          <button class="theme-card ${s.theme === 'dark' ? 'active' : ''}" data-set-theme="dark"><div class="theme-prev tp-dark"><div class="tp-side"></div><div class="tp-main"><i></i><i></i><i></i><i></i></div></div><div class="tc-name">深色</div><div class="tc-desc">深夜刷微博不刺眼</div></button>
          <button class="theme-card ${s.theme === 'system' ? 'active' : ''}" data-set-theme="system"><div class="theme-prev tp-auto"><div class="tp-side"></div><div class="tp-main"><i></i><i></i><i></i></div></div><div class="tc-name">跟随系统</div><div class="tc-desc">随 Windows 切换</div></button>
        </div>
      </div>
      <div class="set-section">
        <div class="set-section-title">强调色</div>
        <div class="set-row">
          <div class="sr-main"><div class="sr-label">品牌强调色</div><div class="sr-help">默认「微博橙」；「晨露蓝」取自 2013 年旧版的名字颜色 #336699</div></div>
          <div class="sr-control accent-swatches">
            <button class="accent-dot orange ${s.accent === 'orange' ? 'active' : ''}" data-set-accent="orange" title="微博橙"></button>
            <button class="accent-dot blue ${s.accent === 'blue' ? 'active' : ''}" data-set-accent="blue" title="晨露蓝（2013）"></button>
          </div>
        </div>
      </div>
      <div class="set-section">
        <div class="set-section-title">来自 2013 的皮肤</div>
        <div class="set-row">
          <div class="sr-main">
            <div class="sr-label">2013 经典皮肤（水滴背景）</div>
            <div class="sr-help">蓝色水滴主背景、琥珀水滴发布窗、#F0FAFF 转发框、方形头像、微软雅黑，还有当年那个 35px 的刷新小图标。</div>
          </div>
          <div class="sr-control"><button class="switch ${classic ? 'on' : ''}" data-toggle="classic" role="switch" aria-checked="${classic}"></button></div>
        </div>
        <div style="display:flex;gap:8px;margin-top:8px">
          <img src="assets/legacy/droplets-blue-2013.jpg" alt="2013 主界面水滴背景" style="width:96px;height:64px;object-fit:cover;border-radius:8px;border:1px solid var(--border)">
          <img src="assets/legacy/droplets-amber-2013.jpg" alt="2013 发布窗口琥珀水滴背景" style="width:96px;height:64px;object-fit:cover;border-radius:8px;border:1px solid var(--border)">
          <img src="assets/legacy/loginback-2013.png" alt="2013 登录插画" style="width:96px;height:64px;object-fit:cover;border-radius:8px;border:1px solid var(--border)">
        </div>
      </div>`;
  }

  function paneAccount() {
    const session = state.session;
    const active = session.accounts[session.activeSlot];
    const slots = session.accounts.map((a, i) => {
      const isActive = i === session.activeSlot;
      return `<div class="slot-row">
        <span class="slot-no">${i + 1}</span>
        ${a ? `<img src="${U.safeImg(a.avatar)}" alt="">` : `<span class="slot-empty-ic">${icon('plus', 16)}</span>`}
        <div class="slot-main">
          <div class="slot-name">${a ? U.esc(a.name) + (isActive ? ' <span class="chip chip-boil">当前</span>' : '') : '空位'}</div>
          <div class="slot-desc">${a ? (a.mode === 'live' ? '微博开放平台 OAuth 2.0 已授权' : '离线演示账号 · 2013 年的快捷登录位') : '在登录窗口里绑定一个新账号'}</div>
        </div>
        ${a ? `<span class="chip ${a.mode === 'live' ? 'chip-new' : 'chip-soft'}">${a.mode === 'live' ? '开放平台' : '演示'}</span>` : ''}
        ${a && !isActive ? `<button class="btn btn-ghost btn-sm" data-switch-slot="${i}">切换</button>` : ''}
      </div>`;
    }).join('');
    return `<h3>账号与登录</h3>
      <div class="pane-desc">新旧两套登录方式都在：保留 2013 年的五个快捷登录位，也支持微博开放平台 OAuth 2.0。</div>
      <div class="set-section">
        <div class="set-section-title">当前账号</div>
        <div class="set-row">
          <div style="display:flex;align-items:center;gap:11px;min-width:0">
            <img class="avatar" src="${U.safeImg(active?.avatar)}" alt="">
            <div class="sr-main">
              <div class="sr-label">${U.esc(active?.name || '未登录')}</div>
              <div class="sr-help">${active?.mode === 'live' ? '开放平台实时数据 · Access Token 已用系统安全存储加密' : '离线演示模式 · 全部内容为虚构演示数据，保存在本机'}</div>
            </div>
          </div>
          <div class="sr-control"><button class="btn btn-soft btn-sm" data-open-login>${icon('logout', 15)}切换用户 / 添加账号</button></div>
        </div>
      </div>
      <div class="set-section">
        <div class="set-section-title">快捷登录位（五个，一个没少）</div>
        <div class="slot-list">${slots}</div>
      </div>
      <div class="set-section">
        <div class="set-section-title">开放平台 OAuth 2.0</div>
        <div class="oauth-steps">
          1. 在 <b>open.weibo.com</b> 创建应用，拿到 App Key 与 App Secret，并把回调地址设为 <code>https://api.weibo.com/oauth2/default.html</code><br>
          2. 打开登录窗口 → 切到「开放平台授权」→ 填入 Key / Secret → 点击「窗口内授权」或「打开授权页」<br>
          3. 授权后把 code 粘贴回来（窗口内授权会自动填好）→ 完成授权<br>
          <span class="muted">提醒：微博的读取/写入接口大多需要申请高级权限；没有权限时会提示 10014，属正常现象。</span>
        </div>
      </div>`;
  }

  function paneAI() {
    const cfg = ctx.aiCfg ? ctx.aiCfg() : (state.data.ai || {});
    return `<h3>AI 自动回复</h3>
      <div class="pane-desc">把大模型接进来，自动回复你微博下网友的真实评论。配置保存在本机 data.json；API Key 为明文保存，请勿在公用电脑上填写。</div>
      <div class="set-section">
        <div class="set-section-title">服务商预设（点击一键填入）</div>
        <div style="display:flex;flex-wrap:wrap;gap:8px">
          ${AI_PRESETS.map(([n, b, m]) => `<button class="btn btn-soft btn-sm" data-m-act="ai-preset" data-base="${U.escAttr(b)}" data-model="${U.escAttr(m)}">${U.esc(n)}</button>`).join('')}
        </div>
      </div>
      <div class="set-section">
        <div class="set-section-title">大模型配置（OpenAI 兼容 /chat/completions）</div>
        <div class="ai-form">
          <label>Base URL<input id="ai-base" class="input" type="text" value="${U.escAttr(cfg.baseUrl || '')}" placeholder="https://api.deepseek.com 或 https://api.openai.com/v1"></label>
          <label>API Key<input id="ai-key" class="input" type="password" value="${U.escAttr(cfg.apiKey || '')}" placeholder="sk-...（Ollama 本地可留空）"></label>
          <label>模型<input id="ai-model" class="input" type="text" value="${U.escAttr(cfg.model || '')}" placeholder="deepseek-chat / gpt-4o-mini / qwen-plus"></label>
          <label>回复风格（System Prompt）<textarea id="ai-prompt" class="textarea" rows="3">${U.esc(cfg.systemPrompt || '')}</textarea></label>
          <div class="ai-form-row">
            <label>每条最多字数<input id="ai-maxchars" class="input" type="number" min="10" max="300" value="${Number(cfg.maxChars) || 80}"></label>
            <label>每轮最多回复<input id="ai-maxscan" class="input" type="number" min="1" max="5" value="${Number(cfg.maxPerScan) || 2}"></label>
            <label>轮询间隔（秒）<input id="ai-interval" class="input" type="number" min="10" max="600" value="${Number(cfg.intervalSec) || 20}"></label>
          </div>
        </div>
      </div>
      <div class="set-section">
        <div class="set-section-title">自动回复开关</div>
        <div class="set-row">
          <div class="sr-main"><div class="sr-label">自动回复我微博下的真实评论</div><div class="sr-help">只处理我发出的微博下、别人发的、尚未回复过的评论；通过 comments/reply 真实回复。需要当前为开放平台账号。</div></div>
          <div class="sr-control"><button class="switch ${cfg.autoReply ? 'on' : ''}" data-ai-toggle="autoReply" role="switch" aria-checked="${!!cfg.autoReply}"></button></div>
        </div>
        <div class="set-row">
          <div class="sr-main"><div class="sr-label">最近一次扫描</div><div class="sr-help">${U.esc(cfg.lastResult || '还没有扫描过')}${cfg.lastScanAt ? ' · ' + U.esc(new Date(cfg.lastScanAt).toLocaleString()) : ''}</div></div>
          <div class="sr-control"><button class="btn btn-soft btn-sm" data-m-act="ai-run-once">${icon('play', 14)}立即扫描</button></div>
        </div>
      </div>
      <div class="set-section">
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <button class="btn btn-primary" data-m-act="ai-save">${icon('check', 15)}保存配置</button>
          <button class="btn btn-soft" data-m-act="ai-test">${icon('sparkles', 15)}测试连接</button>
          <span id="ai-test-status" class="muted" style="font-size:12px"></span>
        </div>
      </div>`;
  }

function paneBehavior(s) {
    const statuses = ['在线', '隐身', '忙碌', '离开'];
    return `<h3>行为与托盘</h3>
      <div class="pane-desc">保留旧版「点关闭躲进托盘」的习惯，也保留托盘里的四个在线状态。</div>
      <div class="set-section">
        <div class="set-section-title">窗口与托盘</div>
        <div class="set-row">
          <div class="sr-main"><div class="sr-label">点击关闭按钮时最小化到托盘</div><div class="sr-help">和 2013 年一样；要彻底退出可以用托盘菜单或 <b>Ctrl + Q</b></div></div>
          <div class="sr-control"><button class="switch ${s.closeToTray !== false ? 'on' : ''}" data-toggle="closeToTray" role="switch" aria-checked="${s.closeToTray !== false}"></button></div>
        </div>
        <div class="set-row">
          <div class="sr-main"><div class="sr-label">托盘状态</div><div class="sr-help">旧版托盘右键菜单里的「在线 / 隐身 / 忙碌 / 离开」</div></div>
          <div class="sr-control">
            ${statuses.map((st) => `<button class="btn btn-sm ${state.ui.status === st ? 'btn-primary' : 'btn-ghost'}" data-set-status="${st}">${st}</button>`).join('')}
          </div>
        </div>
      </div>
      <div class="set-section">
        <div class="set-section-title">刷新</div>
        <div class="set-row">
          <div class="sr-main"><div class="sr-label">自动刷新关注流</div><div class="sr-help">仅开放平台账号生效；离线演示不消耗网络</div></div>
          <div class="sr-control">
            <select class="select" id="set-refresh" style="width:130px;height:34px">
              ${[[0, '关闭'], [30, '每 30 秒'], [60, '每 1 分钟'], [120, '每 2 分钟'], [300, '每 5 分钟']].map(([v, l]) => `<option value="${v}" ${Number(s.autoRefresh) === v ? 'selected' : ''}>${l}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="set-row">
          <div class="sr-main"><div class="sr-label">启动时自动登录上次的账号</div><div class="sr-help">对应旧版登录窗的「下次自动登录」勾选框</div></div>
          <div class="sr-control"><button class="switch ${state.session.autoLogin ? 'on' : ''}" data-toggle="autoLogin" role="switch" aria-checked="${!!state.session.autoLogin}"></button></div>
        </div>
      </div>`;
  }

  function paneData() {
    const dd = d();
    return `<h3>数据与关于</h3>
      <div class="pane-desc">所有数据都在你自己的电脑里。演示模式不联网、不上传。</div>
      <div class="set-section">
        <div class="set-section-title">本地数据</div>
        <div class="set-row"><div class="sr-main"><div class="sr-label">离线演示数据</div><div class="sr-help">${dd.posts.length} 条微博 · ${Object.keys(dd.users).length} 个虚构账号 · ${dd.drafts.length} 篇草稿 · ${dd.scheduled.length} 条定时</div></div><div class="sr-control"><span class="chip chip-soft">保存在本机</span></div></div>
        <div class="set-row">
          <div class="sr-main"><div class="sr-label">数据目录</div><div class="sr-help" style="word-break:break-all">${U.esc(state.info.dataDir)}</div></div>
          <div class="sr-control"><button class="btn btn-ghost btn-sm" data-open-dir>${icon('folder', 15)}打开目录</button></div>
        </div>
        <div class="set-row">
          <div class="sr-main"><div class="sr-label">重置演示数据</div><div class="sr-help">恢复到第一次打开时的 29 条微博、热搜和评论（不会动你的账号）</div></div>
          <div class="sr-control"><button class="btn btn-outline btn-sm" data-reset-demo>${icon('refresh', 15)}重置</button></div>
        </div>
      </div>
      <div class="set-section">
        <div class="set-section-title">关于</div>
        <div class="set-row">
          <div class="sr-main"><div class="sr-label">桌面微博 v${U.esc(state.info.version)}「文少重制版」</div><div class="sr-help">原版：桌面微博 v0.1.1（2013-06-28，wenguangjie，WeiBoWinForm 1.0.0.3）</div></div>
          <div class="sr-control"><button class="btn btn-soft btn-sm" data-open-about>${icon('info', 15)}关于与旧版痕迹</button></div>
        </div>
        <div class="set-row">
          <div class="sr-main"><div class="sr-label">运行环境</div><div class="sr-help">Electron ${U.esc(state.info.electron)} · Chromium ${U.esc(state.info.chrome || '')} · Node ${U.esc(state.info.node)}</div></div>
        </div>
      </div>`;
  }

  // =========================================================================
  // 关于
  // =========================================================================
  function openAbout() {
    state.ui.modal = { type: 'about' };
    render();
  }

  function aboutHTML() {
    const info = state.info;
    const traces = [
      ['蓝鸟图标', '原版 32px → 高清重绘'],
      ['水滴背景', '2013 主界面 / 发布窗'],
      ['五个快捷登陆位', '一个没少'],
      ['托盘四状态', '在线 / 隐身 / 忙碌 / 离开'],
      ['「您什么都没写耶」', '空内容提示'],
      ['「图片已附加，发条微博看看吧～」', '选图提示'],
      ['「#在这里输入你想要说的话题#」', '话题按钮'],
      ['定时发', '时 / 分 → 日期时间'],
      ['上一页 / 下一页 / 页码', '分页条'],
      ['「互粉数」', '右栏资料卡'],
      ['「文少微博客户端」', '托盘气泡'],
      ['「copyrihtt」', '将错就错'],
    ];
    return `<div class="modal about-modal" role="dialog" aria-modal="true" aria-label="关于桌面微博">
      <div class="about-hero">
        <div class="about-hero-inner">
          <img class="about-bird" src="assets/brand/app-icon.png" alt="桌面微博">
          <div>
            <h2>桌面微博</h2>
            <div class="about-sub">v${U.esc(info.version)}「文少重制版」 · wenguangjie / 文少</div>
            <div class="about-ver"><span class="chip chip-soft">2013 · v0.1.1</span>→<span class="chip chip-boil">2026 · v${U.esc(info.version)}</span></div>
          </div>
          <button class="modal-close" data-m-close style="position:absolute;right:0;top:0">${icon('close', 18)}</button>
        </div>
      </div>
      <div class="modal-body about-body">
        <div class="about-quote">桌面微博v0.1.1 copyrihtt:wenguangjie<small>2013 年「关于」窗口里的原文，连拼写一起保留</small></div>
        <div class="about-timeline">
          <div class="at-item"><div class="at-dot"></div><div class="at-ver">v0.1.1</div><div class="at-date">2013-06-28</div><div class="at-note">WinForms 桌面客户端<br>ClickOnce 1.0.0.3 · 600 多 KB</div></div>
          <div class="at-item"><div class="at-dot"></div><div class="at-ver">2013 → 2026</div><div class="at-date">十三年</div><div class="at-note">蓝鸟还在<br>水滴背景还在</div></div>
          <div class="at-item"><div class="at-dot"></div><div class="at-ver">v${U.esc(info.version)}</div><div class="at-date">2026-12-25</div><div class="at-note">Electron 重制版<br>深色 · 九宫格 · 定时 · 五账号位</div></div>
        </div>
        <div class="about-section-title">从前代留下来的痕迹</div>
        <div class="about-traces">
          ${traces.map(([k, v]) => `<span class="trace-chip"><b>${k}</b> ${v}</span>`).join('')}
        </div>
        <div class="about-section-title">2013 年的原件</div>
        <div class="about-legacy-row">
          <img src="assets/legacy/bluebird-2013-128.png" alt="原版图标">
          <img src="assets/legacy/loginback-2013.png" alt="原版登录插画">
          <img src="assets/legacy/droplets-amber-2013.jpg" alt="原版发布背景">
          <div class="al-text"><b>WeiBoWinForm.exe · 1.0.0.3</b><br>主窗口 291×635 · .NET WinForms · NetDimension.Weibo SDK · log4net<br>原作者：${U.esc(info.legacy.author)} · 2013</div>
        </div>
        <div class="about-credit">原版：桌面微博 v0.1.1（2013）→ 重制：桌面微博 v${U.esc(info.version)}（2026）<br>新版由原作者用 Electron 重写界面与交互；旧版的蓝鸟、文案和念想都留着。<br>离线演示中的账号与内容均为虚构，仅用于展示。</div>
      </div>
      <div class="modal-foot">
        <span class="muted" style="font-size:12px">原版 ClickOnce 版本号：${U.esc(info.legacy.clickonceVersion)}</span>
        <div class="mf-right"><button class="btn btn-primary" data-m-close>确定</button></div>
      </div>
    </div>`;
  }

  function readAiForm() {
    const val = (id, fallback = '') => { const el = root.querySelector('#' + id); return el ? el.value : fallback; };
    return {
      baseUrl: val('ai-base').trim(),
      apiKey: val('ai-key').trim(),
      model: val('ai-model').trim(),
      systemPrompt: val('ai-prompt').trim(),
      maxChars: Math.max(10, Math.min(300, Number(val('ai-maxchars', '80')) || 80)),
      maxPerScan: Math.max(1, Math.min(5, Number(val('ai-maxscan', '2')) || 2)),
      intervalSec: Math.max(10, Math.min(600, Number(val('ai-interval', '20')) || 20)),
    };
  }

  async function saveAiForm(silent = false) {
    const cfg = ctx.aiCfg();
    Object.assign(cfg, readAiForm());
    state.data.ai = cfg;
    await wb.data.save(state.data);
    if (!silent) toast('AI 配置已保存', 'success');
    return cfg;
  }

  // =========================================================================
  // 事件绑定（一次性）
  // =========================================================================
  root.addEventListener('click', async (e) => {
    backdropClick(e);
    const closeEl = e.target.closest('[data-m-close]');
    if (closeEl) {
      if (state.ui.modal && state.ui.modal.type === 'composer') closeComposer(true);
      else close();
      return;
    }
    const tab = e.target.closest('[data-m-tab]');
    if (tab) { settingsTab = tab.dataset.mTab; render(); return; }

    const setTheme = e.target.closest('[data-set-theme]');
    if (setTheme) { await ctx.applySetting('theme', setTheme.dataset.setTheme); render(); return; }
    const setAccent = e.target.closest('[data-set-accent]');
    if (setAccent) { await ctx.applySetting('accent', setAccent.dataset.setAccent); render(); return; }
    const aiToggle = e.target.closest('[data-ai-toggle]');
    if (aiToggle) {
      const cfg = ctx.aiCfg();
      // 开关会触发重绘：先把表单里刚填的 Base URL / Key / 模型存进 cfg，避免用户填完再点开关时输入被清空
      if (root.querySelector('#ai-base')) Object.assign(cfg, readAiForm());
      cfg.autoReply = !cfg.autoReply;
      await wb.data.save(state.data);
      render();
      toast(cfg.autoReply ? '已开启 AI 自动回复（真实评论）' : '已关闭 AI 自动回复', 'info');
      return;
    }
    const toggle = e.target.closest('[data-toggle]');
    if (toggle) {
      const key = toggle.dataset.toggle;
      if (key === 'autoLogin') {
        state.session.autoLogin = !state.session.autoLogin;
        await wb.session.save(state.session);
      } else {
        const cur = key === 'closeToTray' ? state.data.settings.closeToTray !== false : !!state.data.settings[key];
        await ctx.applySetting(key, !cur);
      }
      render();
      return;
    }
    const statusBtn = e.target.closest('[data-set-status]');
    if (statusBtn) { wb.tray.setStatus(statusBtn.dataset.setStatus); state.ui.status = statusBtn.dataset.setStatus; ctx.renderTitlebar(); render(); return; }
    const openDir = e.target.closest('[data-open-dir]');
    if (openDir) { wb.shell.openDataDir(); return; }
    const openLogin = e.target.closest('[data-open-login]');
    if (openLogin) { wb.win.openLogin(); return; }
    const openAbout = e.target.closest('[data-open-about]');
    if (openAbout) { openAbout(); return; }
    const reset = e.target.closest('[data-reset-demo]');
    if (reset) {
      if (window.confirm('确定重置演示数据吗？\n你发布过的演示微博、评论、收藏、草稿和定时队列都会被恢复为初始状态（不会动账号设置）。')) {
        await ctx.actions.resetDemo();
        close();
        toast('演示数据已重置', 'success');
      }
      return;
    }
    const switchSlot = e.target.closest('[data-switch-slot]');
    if (switchSlot) { await ctx.actions.switchAccount(Number(switchSlot.dataset.switchSlot)); close(); return; }

    const profileEl = e.target.closest('[data-profile]');
    if (profileEl) { close(); ctx.actions.openProfile(profileEl.dataset.profile); return; }

    const emojiEl = e.target.closest('[data-m-emoji]');
    if (emojiEl && composer) { insertComposerText(emojiEl.dataset.mEmoji); return; }
    const mentionEl = e.target.closest('[data-m-mention]');
    if (mentionEl && composer) { insertComposerText('@' + mentionEl.dataset.mMention + ' '); return; }

    const actEl = e.target.closest('[data-m-act]');
    if (!actEl) return;
    const act = actEl.dataset.mAct;
    switch (act) {
      case 'add-image': addImagesFromPicker(); break;
      case 'remove-image': if (composer) { composer.images.splice(Number(actEl.dataset.index), 1); render(); focusComposerEnd(); } break;
      case 'topic':
        if (composer) {
          insertComposerText('#在这里输入你想要说的话题#', 1, 14);
          if (composer.openPop) { composer.openPop = null; }
        }
        break;
      case 'mention': if (composer) { composer.openPop = composer.openPop === 'mention' ? null : 'mention'; render(); focusComposerEnd(); } break;
      case 'emoji': if (composer) { composer.openPop = composer.openPop === 'emoji' ? null : 'emoji'; render(); focusComposerEnd(); } break;
      case 'schedule':
        if (composer) {
          if (composer.scheduledAt) composer.scheduledAt = null;
          else composer.scheduledAt = U.nextDayAt(8, 0).toISOString();
          composer.openPop = null;
          render();
        }
        break;
      case 'clear-schedule': if (composer) { composer.scheduledAt = null; render(); } break;
      case 'save-draft': if (saveDraftFromComposer(true)) closeComposer(false); break;
      case 'publish': publishFromComposer(); break;
      case 'send-comment': sendDetailComment(); break;
      case 'cancel-reply': if (detail) { detail.replyTo = null; render(); const ta = root.querySelector('#detail-comment'); if (ta) ta.focus(); } break;
      case 'like-comment': {
        const cid = actEl.dataset.commentId;
        if (detail) {
          const list = ctx.getComments(detail.postId);
          const c = list.find((x) => String(x.id) === String(cid));
          if (c) {
            c.likedByMe = !c.likedByMe;
            c.likes = Math.max(0, (c.likes || 0) + (c.likedByMe ? 1 : -1));
            ctx.save();
            render();
          }
        }
        break;
      }
      case 'reply-comment':
        if (detail) {
          detail.replyTo = actEl.dataset.name || '';
          detail.replyCid = actEl.dataset.commentId || null;
          render();
          const ta = root.querySelector('#detail-comment');
          if (ta) { ta.focus(); }
        }
        break;
      case 'ai-reply':
        if (detail) {
          const oldHTML = actEl.innerHTML;
          actEl.disabled = true;
          actEl.innerHTML = '生成中…';
          try {
            const reply = await ctx.actions.aiDraftReply(detail.postId, actEl.dataset.commentId, actEl.dataset.name || '', actEl.dataset.text || '');
            detail.replyTo = actEl.dataset.name || '';
            detail.replyCid = actEl.dataset.commentId || null;
            detail.draftText = reply;
            render();
            const ta = root.querySelector('#detail-comment');
            if (ta) { ta.focus(); try { ta.setSelectionRange(ta.value.length, ta.value.length); } catch { /* ignore */ } }
            toast('AI 草稿已填入，可以改完再发送', 'success');
          } catch (err) {
            actEl.disabled = false;
            actEl.innerHTML = oldHTML;
            toast('AI 生成失败：' + (err && err.message ? err.message : '未知错误'), 'error');
          }
        }
        break;
      case 'ai-preset': {
        const b = root.querySelector('#ai-base');
        const m = root.querySelector('#ai-model');
        if (b) b.value = actEl.dataset.base || '';
        if (m) m.value = actEl.dataset.model || '';
        toast('已填入预设，点击「保存配置」生效', 'info');
        break;
      }
      case 'ai-save':
        try { await saveAiForm(false); render(); } catch (err) { toast('保存失败：' + (err && err.message ? err.message : '未知错误'), 'error'); }
        break;
      case 'ai-test': {
        const st = root.querySelector('#ai-test-status');
        const vals = readAiForm();
        if (st) st.textContent = '正在请求大模型…';
        try {
          const r = await wb.ai.chat({ ...vals, maxChars: 30, prompt: '请只回复：连接测试成功' });
          if (st) st.textContent = '✓ 连接成功：' + (r && r.text ? r.text : '');
        } catch (err) {
          if (st) st.textContent = '✗ ' + (err && err.message ? err.message : '连接失败');
        }
        break;
      }
      case 'ai-run-once':
        ctx.actions.runAiScan(true);
        break;
      case 'send-repost': sendRepost(); break;
      case 'lb-close': close(); break;
      case 'lb-prev': lightboxStep(-1); break;
      case 'lb-next': lightboxStep(1); break;
      case 'lb-zoom': case 'lb-toggle-zoom':
        if (lightbox) { lightbox.zoom = !lightbox.zoom; render(); }
        break;
      case 'lb-download': downloadLightboxImage(); break;
      case 'fv-toggle': toggleVideoPlay(); break;
      default: break;
    }
  });

  root.addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'composer-text') {
      if (composer) composer.text = t.value;
      updateComposerCounter();
    } else if (t.id === 'detail-comment') {
      if (detail) detail.draftText = t.value;
      t.style.height = 'auto';
      t.style.height = Math.min(110, t.scrollHeight) + 'px';
    } else if (t.id === 'repost-text' && repost) {
      repost.text = t.value;
      const c = root.querySelector('#repost-count');
      if (c) c.textContent = `还可以输入 ${REPOST_MAX - t.value.length} 字`;
    }
  });

  root.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.id === 'composer-visibility' && composer) composer.visibility = Number(t.value);
    else if (t.id === 'composer-when' && composer) {
      composer.scheduledAt = t.value ? new Date(t.value).toISOString() : null;
    } else if (t.id === 'set-refresh') {
      await ctx.applySetting('autoRefresh', Number(t.value));
    }
  });

  root.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      if (state.ui.modal && state.ui.modal.type === 'composer' && e.target.id === 'composer-text') { e.preventDefault(); publishFromComposer(); }
      else if (state.ui.modal && state.ui.modal.type === 'detail' && e.target.id === 'detail-comment') { e.preventDefault(); sendDetailComment(); }
    }
  });

  root.addEventListener('paste', (e) => {
    if (state.ui.modal && state.ui.modal.type === 'composer' && e.clipboardData && e.clipboardData.files && e.clipboardData.files.length) {
      e.preventDefault();
      addImagesFromFiles(e.clipboardData.files);
    }
  });

  root.addEventListener('dragover', (e) => {
    if (state.ui.modal && state.ui.modal.type === 'composer') {
      e.preventDefault();
      const m = root.querySelector('.composer-modal');
      if (m) m.classList.add('dragover');
    }
  });
  root.addEventListener('dragleave', (e) => {
    const m = root.querySelector('.composer-modal');
    if (m) m.classList.remove('dragover');
  });
  root.addEventListener('drop', (e) => {
    if (state.ui.modal && state.ui.modal.type === 'composer') {
      e.preventDefault();
      const m = root.querySelector('.composer-modal');
      if (m) m.classList.remove('dragover');
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) addImagesFromFiles(e.dataTransfer.files);
    }
  });

  function handleKey(e) {
    const m = state.ui.modal;
    if (!m) return false;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (m.type === 'composer') closeComposer(true);
      else close();
      return true;
    }
    if (m.type === 'lightbox' && lightbox) {
      if (e.key === 'ArrowLeft') { e.preventDefault(); lightboxStep(-1); return true; }
      if (e.key === 'ArrowRight') { e.preventDefault(); lightboxStep(1); return true; }
    }
    if (m.type === 'video' && e.key === ' ') { e.preventDefault(); toggleVideoPlay(); return true; }
    return false;
  }

  return {
    render, close, handleKey,
    openComposer, openDetail, openRepost, openLightbox, openVideo, openSettings, openAbout,
    isOpen: () => !!state.ui.modal,
    openSettingsTab: (t) => openSettings(t),
  };
}