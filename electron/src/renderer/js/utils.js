// 通用工具函数
export function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
export const escAttr = esc;

export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export function fmtCount(n) {
  n = Number(n) || 0;
  if (n >= 100000000) return (n / 100000000).toFixed(1).replace(/\.0$/, '') + '亿';
  if (n >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, '') + '万';
  return String(n);
}

const pad = (n) => String(n).padStart(2, '0');

export function fmtDateTime(input) {
  const d = input instanceof Date ? input : new Date(input);
  if (isNaN(d)) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fmtClock(input) {
  const d = input instanceof Date ? input : new Date(input);
  if (isNaN(d)) return '';
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fmtTime(input, now = Date.now()) {
  const d = input instanceof Date ? input : new Date(input);
  if (isNaN(d)) return '';
  const diff = Math.max(0, now - d.getTime());
  const m = Math.floor(diff / 60000);
  if (m < 1) return '刚刚';
  if (m < 60) return `${m}分钟前`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}小时前`;
  const today = new Date(now);
  const yest = new Date(now - 86400000);
  const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  if (sameDay(d, yest)) return `昨天 ${fmtClock(d)}`;
  if (d.getFullYear() === today.getFullYear()) return `${d.getMonth() + 1}月${d.getDate()}日 ${fmtClock(d)}`;
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

export function fmtDate(input) {
  const d = input instanceof Date ? input : new Date(input);
  if (isNaN(d)) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function toLocalInput(input) {
  const d = input instanceof Date ? input : new Date(input);
  if (isNaN(d)) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fmtCountdown(target, now = Date.now()) {
  let ms = new Date(target).getTime() - now;
  if (isNaN(ms)) return '';
  if (ms <= 0) return '即将发布';
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d} 天 ${h} 小时`;
  if (h > 0) return `${h} 小时 ${m} 分`;
  if (m > 0) return `${m} 分 ${sec} 秒`;
  return `${sec} 秒`;
}

export function fmtDuration(sec) {
  sec = Math.max(0, Math.round(Number(sec) || 0));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${pad(m)}:${pad(s)}`;
}

export function debounce(fn, ms = 300) {
  let t;
  return function (...args) {
    clearTimeout(t);
    t = setTimeout(() => fn.apply(this, args), ms);
  };
}

export function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function safeImg(src, fallback = 'assets/brand/app-icon-64.png') {
  const s = String(src || '').trim();
  if (/^assets\//.test(s) || /^data:image\//.test(s) || /^https?:\/\//.test(s)) return s;
  return fallback;
}

export function decodeEntities(s) {
  return String(s || '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

export function stripHtml(html) {
  return decodeEntities(String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, ''))
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function parseWeiboDate(str) {
  if (!str) return new Date().toISOString();
  let d = new Date(str);
  if (isNaN(d)) {
    // "Wed May 14 10:00:00 +0800 2014"
    const m = /^\w{3} (\w{3}) (\d{1,2}) (\d{2}):(\d{2}):(\d{2}) ([+-]\d{4}) (\d{4})$/.exec(str);
    if (m) {
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const iso = `${m[7]}-${pad(months.indexOf(m[1]) + 1)}-${pad(m[2])}T${m[3]}:${m[4]}:${m[5]}${m[6].slice(0, 3)}:${m[6].slice(3)}`;
      d = new Date(iso);
    }
  }
  if (isNaN(d)) d = new Date();
  return d.toISOString();
}

function highlightSegments(html, q) {
  if (!q) return html;
  const re = new RegExp(escapeRegExp(q), 'gi');
  return html.split(/(<[^>]+>)/g).map((seg) => {
    if (seg.startsWith('<')) return seg;
    return seg.replace(re, (m) => `<span class="search-hit">${m}</span>`);
  }).join('');
}

// 将纯文本转成安全的富文本：链接、#话题#、@提及、高亮
export function linkify(text, { highlight = '' } = {}) {
  let s = esc(String(text == null ? '' : text));
  const stash = [];
  const put = (html) => {
    stash.push(html);
    return `\u0000${stash.length - 1}\u0000`;
  };
  s = s.replace(/https?:\/\/[^\s<>"']+/g, (m) => {
    const clean = m.replace(/[)，。；：！？、]+$/u, '');
    const trail = m.slice(clean.length);
    return put(`<a class="link" data-action="open-url" data-url="${escAttr(clean)}">${clean}</a>`) + trail;
  });
  s = s.replace(/#([^#\n]{1,40})#/g, (m) => put(`<span class="topic" data-action="topic" data-topic="${escAttr(m)}">${m}</span>`));
  s = s.replace(/@([A-Za-z0-9_\-\u4e00-\u9fa5·]{1,20})/g, (m) => put(`<span class="mention" data-action="mention" data-name="${escAttr(m.slice(1))}">${m}</span>`));
  s = highlightSegments(s, highlight);
  s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => stash[Number(i)] || '');
  return s;
}

export function fileSizeLabel(bytes) {
  if (bytes > 1024 * 1024) return (bytes / 1024 / 1024).toFixed(1) + ' MB';
  return Math.max(1, Math.round(bytes / 1024)) + ' KB';
}

export function isEditableTarget(e) {
  const t = e.target;
  if (!t) return false;
  const tag = (t.tagName || '').toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || t.isContentEditable;
}

export function nextDayAt(hour = 8, minute = 0) {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(hour, minute, 0, 0);
  return d;
}