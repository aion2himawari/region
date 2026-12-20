import fs from 'node:fs/promises';
import path from 'node:path';

const token = process.env.DISCORD_BOT_TOKEN;
const channelIds = (process.env.DISCORD_CHANNEL_ID || '')
  .split(',')
  .map((id) => id.trim())
  .filter(Boolean);
const approveEmoji = process.env.APPROVE_EMOJI || '📌';
const rawLimit = Number.parseInt(process.env.DISCORD_FETCH_LIMIT || '100', 10);
const fetchLimit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 100;
const outPath = path.resolve('data/discord-news.json');

if (!token || channelIds.length === 0) {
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

const seen = new Set();
const items = [];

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
    if (!hasApproveReaction(msg)) continue;
    const urls = (msg.content || '').match(URL_RE) || [];
    const url = urls[0] || '';
    const key = url ? normalizeUrl(url) : `msg:${msg.id}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const note = (msg.content || '').replace(URL_RE, '').replace(/\s+/g, ' ').trim();
    const embedTitle = msg.embeds?.[0]?.title;
    items.push({
      id: msg.id,
      title: embedTitle || (url.includes('x.com') || url.includes('twitter.com') ? 'X共有リンク' : '共有リンク'),
      note,
      url,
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

const payload = {
  updatedAt: new Date().toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' }),
  items,
};

await fs.mkdir(path.dirname(outPath), { recursive: true });
await fs.writeFile(outPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');