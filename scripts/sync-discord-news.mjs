import fs from 'node:fs/promises';
import path from 'node:path';

const token = process.env.DISCORD_BOT_TOKEN;
const rawChannels = process.env.DISCORD_CHANNEL_IDS || process.env.DISCORD_CHANNEL_ID || '';
const channelIds = rawChannels
  .split(',')
  .map((id) => id.trim())
  .filter(Boolean);

const approveMode = (process.env.APPROVE_MODE || 'all').trim().toLowerCase();
const approveEmoji = process.env.APPROVE_EMOJI || '📌';
const excludeEmojis = new Set(
  (process.env.EXCLUDE_EMOJIS || '❌,🚫')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
);

const rawLimit = Number.parseInt(process.env.DISCORD_FETCH_LIMIT || '100', 10);
const fetchLimit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 100;
const outPath = path.resolve('data/discord-news.json');

if (!token || channelIds.length === 0) {
  throw new Error('DISCORD_BOT_TOKEN and DISCORD_CHANNEL_IDS (or DISCORD_CHANNEL_ID) are required');
}

const URL_RE = /https?:\/\/[^\s<>()]+/gi;
const IMAGE_EXT_RE = /\.(png|jpe?g|gif|webp)(\?.*)?$/i;
const COUPON_RE = /\b[A-Z0-9]{8,28}\b/g;
const COUPON_STOPWORDS = new Set([
  'HTTPS', 'HTTP', 'DISCORD', 'YOUTUBE', 'TWITTER', 'SEASON2', 'AION2',
  'NORMAL', 'UPDATE', 'PATCH', 'EVENT', 'REPORT', 'NOTICE',
]);

function normalizeUrl(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    const host =
      u.hostname.replace(/^www\./, '').toLowerCase() === 'twitter.com'
        ? 'x.com'
        : u.hostname.replace(/^www\./, '').toLowerCase();
    ['utm_source', 'utm_medium', 'utm_campaign', 's', 't', 'a'].forEach((k) => u.searchParams.delete(k));
    return `${u.protocol}//${host}${u.pathname}`.replace(/\/+$/, '').toLowerCase();
  } catch {
    return String(raw || '').trim().toLowerCase();
  }
}

function getReactionStats(msg) {
  const reactions = Array.isArray(msg.reactions) ? msg.reactions : [];
  let total = 0;
  let approved = false;

  for (const r of reactions) {
    const count = Number(r?.count || 0);
    if (count <= 0) continue;
    const name = r?.emoji?.name || '';
    const id = r?.emoji?.id || '';
    const isExcluded = excludeEmojis.has(name) || (id && excludeEmojis.has(id));
    if (isExcluded) continue;

    total += count;
    if (approveMode === 'all') {
      approved = true;
    } else if (name === approveEmoji || (id && id === approveEmoji)) {
      approved = true;
    }
  }

  return { approved, total };
}

function extractImages(msg) {
  const urls = [];
  const seenImg = new Set();

  for (const att of msg.attachments || []) {
    const u = att?.url || att?.proxy_url || '';
    const isImg =
      (typeof att?.content_type === 'string' && att.content_type.startsWith('image/')) ||
      IMAGE_EXT_RE.test(u);
    if (u && isImg && !seenImg.has(u)) {
      seenImg.add(u);
      urls.push(u);
    }
  }

  for (const emb of msg.embeds || []) {
    const u = emb?.image?.url || emb?.thumbnail?.url || '';
    if (u && !seenImg.has(u)) {
      seenImg.add(u);
      urls.push(u);
    }
  }

  return urls;
}

function extractCouponCandidates(text) {
  const matches = String(text || '').match(COUPON_RE) || [];
  const result = [];
  const seenCode = new Set();

  for (const raw of matches) {
    const code = raw.trim();
    if (COUPON_STOPWORDS.has(code)) continue;
    const hasLetter = /[A-Z]/.test(code);
    const hasDigit = /\d/.test(code);
    // 英字のみの長文クーポン（例: THANKSFROMAION2 は数字あり、英字のみも10文字以上なら候補化）
    if (!hasDigit && code.length < 10) continue;
    if (!hasLetter) continue;
    if (!seenCode.has(code)) {
      seenCode.add(code);
      result.push(code);
    }
  }

  return result;
}

function formatJst(iso) {
  return new Date(iso).toLocaleString('ja-JP', {
    timeZone: 'Asia/Tokyo',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatJstTimestamp(date = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Tokyo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date).map(({ type, value }) => [type, value]),
  );
  return `${parts.year}/${parts.month}/${parts.day} ${parts.hour}:${parts.minute}:${parts.second} JST`;
}

function buildItemTitle(msg, url, note, images, kind) {
  const embed = msg.embeds?.[0];
  if (embed?.title) return String(embed.title).trim();
  if (embed?.description) {
    const desc = String(embed.description).replace(/\s+/g, ' ').trim();
    if (desc) return desc.slice(0, 48) + (desc.length > 48 ? '…' : '');
  }
  const author = msg.author?.global_name || msg.author?.username || 'メンバー';
  if (url) {
    try {
      const host = new URL(url).hostname.replace(/^www\./, '');
      if (host === 'x.com' || host === 'twitter.com') {
        return note ? `X投稿（${author}）：${note.slice(0, 28)}` : `X投稿（${author}）`;
      }
      return `${host} 共有`;
    } catch {}
  }
  if (note) return note.slice(0, 40);
  if (kind === 'image') return `画像共有（${author}・${images.length}枚）`;
  return '共有メモ';
}

const seen = new Set();
const items = [];
const couponMap = new Map();

for (const channelId of channelIds) {
  const endpoint = `https://discord.com/api/v10/channels/${channelId}/messages?limit=${fetchLimit}`;
  const res = await fetch(endpoint, {
    headers: { Authorization: `Bot ${token}` },
  });
  if (!res.ok) {
    console.warn(`Skip channel ${channelId}: HTTP ${res.status}`);
    continue;
  }
  const messages = await res.json();
  if (!Array.isArray(messages)) continue;

  for (const msg of messages) {
    const content = msg.content || '';
    const codes = extractCouponCandidates(content);
    for (const code of codes) {
      if (!couponMap.has(code)) {
        couponMap.set(code, {
          code,
          channelId,
          messageId: msg.id,
          author: msg.author?.global_name || msg.author?.username || 'メンバー',
          postedAt: formatJst(msg.timestamp),
          status: 'pending_review',
        });
      }
    }

    const { approved, total } = getReactionStats(msg);
    if (!approved) continue;

    const urls = content.match(URL_RE) || [];
    const url = urls[0] || '';
    const images = extractImages(msg);
    const key = url ? normalizeUrl(url) : `msg:${msg.id}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const note = content.replace(URL_RE, '').replace(/\s+/g, ' ').trim();
    const kind = images.length > 0 ? 'image' : url ? 'link' : 'note';

    items.push({
      id: msg.id,
      channelId,
      kind,
      title: buildItemTitle(msg, url, note, images, kind),
      note,
      url,
      images,
      reactionsTotal: total,
      author: msg.author?.global_name || msg.author?.username || 'メンバー',
      postedAt: formatJst(msg.timestamp),
      _ts: Date.parse(msg.timestamp) || 0,
      status: 'published',
    });
  }
}

items.sort((a, b) => b._ts - a._ts);
items.forEach((item) => {
  delete item._ts;
});

const couponCandidates = Array.from(couponMap.values());

let prevPayload = null;
try {
  prevPayload = JSON.parse(await fs.readFile(outPath, 'utf8'));
} catch {}

const prevComparable = JSON.stringify({
  items: prevPayload?.items || [],
  couponCandidates: prevPayload?.couponCandidates || [],
});
const nextComparable = JSON.stringify({ items, couponCandidates });
const changed = prevComparable !== nextComparable;

const payload = {
  updatedAt:
    changed || !prevPayload?.updatedAt
      ? formatJstTimestamp()
      : prevPayload.updatedAt,
  items,
  couponCandidates,
};

await fs.mkdir(path.dirname(outPath), { recursive: true });
await fs.writeFile(outPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
console.log(
  `Done: changed=${changed} items=${items.length} couponCandidates=${couponCandidates.length}`,
);