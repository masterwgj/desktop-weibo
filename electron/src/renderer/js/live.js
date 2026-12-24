// 微博开放平台 v2 接口适配：把接口返回的 JSON 规范化成客户端内部结构
import { stripHtml, parseWeiboDate, esc } from './utils.js';

export function normalizeUser(u) {
  if (!u) return null;
  const id = 'wb_' + (u.idstr || u.id);
  let verified = null;
  if (u.verified) verified = (u.verified_type === 1 || u.verified_type === 5 || u.verified_type === 6) ? 'blue' : 'yellow';
  return {
    id,
    rawId: String(u.idstr || u.id),
    name: u.screen_name || '微博用户',
    handle: u.domain || ('wb' + (u.idstr || u.id)),
    role: u.verified_reason || '',
    verified,
    avatar: u.avatar_hd || u.avatar_large || u.profile_image_url || 'assets/brand/bluebird.png',
    bio: u.description || '',
    followers: u.followers_count || 0,
    friends: u.friends_count || 0,
    posts: u.statuses_count || 0,
    mutual: 0,
    followed: !!u.follow_me || !!u.following,
    live: true,
  };
}

function extractImages(st) {
  const out = [];
  const push = (u) => { if (u && typeof u === 'string' && !out.includes(u)) out.push(u); };
  if (Array.isArray(st.pic_urls)) {
    for (const p of st.pic_urls) {
      push(p?.large?.url || p?.bmiddle_pic || p?.thumbnail_pic);
    }
  }
  if (!out.length && st.pic_infos && typeof st.pic_infos === 'object') {
    for (const info of Object.values(st.pic_infos)) {
      push(info?.largest?.url || info?.bmiddle?.url || info?.thumbnail?.url);
    }
  }
  if (!out.length && st.pic_ids && st.pic_ids.length && st.pic_infos) {
    for (const pid of st.pic_ids) {
      const info = st.pic_infos[pid];
      push(info?.largest?.url || info?.bmiddle?.url || info?.thumbnail?.url);
    }
  }
  return out.slice(0, 9);
}

export function normalizeStatus(st) {
  const users = [];
  const author = normalizeUser(st.user);
  if (author) users.push(author);
  const authorId = author ? author.id : 'wb_unknown';
  let repost = null;
  if (st.retweeted_status) {
    const rt = st.retweeted_status;
    const rUser = normalizeUser(rt.user);
    if (rUser) users.push(rUser);
    repost = {
      id: String(rt.idstr || rt.id),
      authorId: rUser ? rUser.id : 'wb_unknown',
      text: stripHtml(rt.text),
      images: extractImages(rt),
      createdAt: parseWeiboDate(rt.created_at),
      source: stripHtml(rt.source || '微博'),
      repostCount: rt.reposts_count || 0,
      commentCount: rt.comments_count || 0,
    };
  }
  const post = {
    id: String(st.idstr || st.id),
    authorId,
    text: stripHtml(st.text),
    createdAt: parseWeiboDate(st.created_at),
    source: stripHtml(st.source || '微博').replace(/^来自\s*/, '') || '微博',
    images: extractImages(st),
    video: null,
    link: null,
    poll: null,
    repost,
    repostCount: st.reposts_count || 0,
    commentCount: st.comments_count || 0,
    likeCount: st.attitudes_count || 0,
    readCount: st.reads_count || 0,
    liked: false,
    favorited: !!st.favorited,
    later: false,
    isLive: true,
  };
  return { post, users, raw: st };
}

export function normalizeComment(c) {
  const user = normalizeUser(c.user);
  return {
    user,
    comment: {
      id: String(c.idstr || c.id),
      authorId: user ? user.id : 'wb_unknown',
      text: stripHtml(c.text),
      createdAt: parseWeiboDate(c.created_at),
      likes: c.like_count || 0,
      likedByMe: false,
      replyTo: c.reply_comment?.user?.screen_name || '',
      statusId: String(c.status ? (c.status.idstr || c.status.id || '') : (c.status_id || '')),
      statusText: c.status ? stripHtml(c.status.text || '') : '',
      isLive: true,
    },
  };
}

// 各视图对应的开放平台接口
export function endpointForFeed(routeName, params, me) {
  switch (routeName) {
    case 'home': return { endpoint: 'statuses/home_timeline', params: {} };
    case 'hot': return { endpoint: 'statuses/public_timeline', params: { count: 30 } };
    case 'mine': return { endpoint: 'statuses/user_timeline', params: { uid: me?.rawId || me?.id } };
    case 'mentions': return { endpoint: 'statuses/mentions', params: {} };
    case 'favorites': return { endpoint: 'favorites/favorites', params: { count: 30 } };
    case 'search': return { endpoint: 'search/statuses', params: { q: params.q || '', count: 30 } };
    case 'topic': return { endpoint: 'search/statuses', params: { q: params.tag || '', count: 30 } };
    case 'profile': return { endpoint: 'statuses/user_timeline', params: { uid: String(params.userId || '').replace(/^wb_/, '') } };
    default: return null;
  }
}

export function extractPostList(routeName, data) {
  if (!data) return [];
  if (routeName === 'favorites') {
    return (data.favorites || []).map((f) => f.status).filter(Boolean);
  }
  if (Array.isArray(data.statuses)) return data.statuses;
  if (Array.isArray(data.list)) return data.list;
  if (data.retweeted_status) return [data];
  return [];
}

export function normalizeGroup(g) {
  if (!g) return null;
  return {
    id: String(g.idstr || g.id || ''),
    name: g.name || '未命名分组',
    count: g.user_count || g.count || 0,
    timestamp: g.timestamp || 0,
  };
}

export function extractGroupList(data) {
  if (!data) return [];
  const raw = Array.isArray(data.lists) ? data.lists : (Array.isArray(data.groups) ? data.groups : []);
  return raw.map(normalizeGroup).filter((g) => g && g.id && g.id !== '0');
}

export function extractGroupMembers(data) {
  if (!data) return [];
  const raw = Array.isArray(data.users) ? data.users : [];
  return raw.map(normalizeUser).filter(Boolean);
}

export function htmlToSearchExcerpt(q, text) {
  const i = String(text).toLowerCase().indexOf(String(q).toLowerCase());
  if (i < 0) return esc(String(text).slice(0, 60));
  return esc(String(text).slice(Math.max(0, i - 20), i + 60));
}