import fs from 'node:fs/promises';
import path from 'node:path';

const token = process.env.DISCORD_BOT_TOKEN;
const channelId = process.env.DISCORD_CHANNEL_ID;
const approveEmoji = process.env.APPROVE_EMOJI || '📌';
const outPath = path.resolve('data/discord-news.json');

if (!token || !channelId) {
  throw new Error('DISCORD_BOT_TOKEN and DISCORD_CHANNEL_ID are required');
}

const URL_RE = /https?:\/\/[^\s<>()]+/gi;

function normalizeUrl(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    ['utm_source', 'utm_medium', 'utm_campaign', 's', 't'].forEach((k) => u.searchParams.delete(k));
    return `${u.origin}${u.pathname}`.replace(/\/+$/, '').toLowerCase();
  } catch {
    return String(raw || '').trim().toLowerCase();
  }
}

function hasApproveReaction(msg) {
  return (msg.reactions || []).some((r) => r?.emoji?.name === approveEmoji && (r.count || 0) > 0);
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

const res = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages?limit=50`, {
  headers: { Authorization: `Bot ${token}` },
});
if (!res.ok) throw new Error(`Discord API error: ${res.status}`);
const messages = await res.json();

const seen = new Set();
const items = [];

for (const msg of messages) {
  if (!hasApproveReaction(msg)) continue;
  const urls = (msg.content || '').match(URL_RE) || [];
  const url = urls[0] || '';
  const key = url ? normalizeUrl(url) : `msg:${msg.id}`;
  if (seen.has(key)) continue;
  seen.add(key);

  const note = (msg.content || '').replace(URL_RE, '').trim();
  const embedTitle = msg.embeds?.[0]?.title;
  items.push({
    id: msg.id,
    title: embedTitle || (url.includes('x.com') || url.includes('twitter.com') ? 'X共有リンク' : '共有リンク'),
    note,
    url,
    author: msg.author?.global_name || msg.author?.username || 'メンバー',
    postedAt: formatJst(msg.timestamp),
    status: 'published',
  });
}

const payload = {
  updatedAt: new Date().toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' }),
  items,
};

await fs.mkdir(path.dirname(outPath), { recursive: true });
await fs.writeFile(outPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
