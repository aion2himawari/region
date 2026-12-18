import fs from 'node:fs/promises';
import path from 'node:path';

const DATA_PATH = path.resolve('data/aion2-news.json');

const SOURCES = [
  {
    type: 'update',
    url: 'https://aion2.plaync.com/ja-jp/board/update/list',
    label: '公式アップデート一覧',
  },
  {
    type: 'notice',
    url: 'https://aion2.plaync.com/ja-jp/board/notice/list',
    label: '公式お知らせ一覧',
  },
];

function formatJstNow() {
  return (
    new Intl.DateTimeFormat('ja-JP', {
      timeZone: 'Asia/Tokyo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date()) + ' JST'
  );
}

function decodeHtml(text) {
  return text
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function extractEntriesFromHtml(html, baseUrl) {
  const entries = [];
  const seen = new Set();

  // view?articleId=... 形式のリンクを優先抽出
  const linkRegex = /<a\b[^>]*href=["']([^"']*(?:board\/(?:update|notice)\/view|articleId=)[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match;

  while ((match = linkRegex.exec(html)) !== null) {
    const rawHref = match[1];
    const title = decodeHtml(match[2].replace(/<[^>]+>/g, ' '));
    if (!title || title.length < 4) continue;

    const absUrl = new URL(rawHref, baseUrl).toString();
    if (seen.has(absUrl)) continue;
    seen.add(absUrl);

    // 近傍テキストから YYYY-MM-DD または M/D 形式の日付を補助抽出
    const context = decodeHtml(html.slice(Math.max(0, match.index - 240), match.index + 320).replace(/<[^>]+>/g, ' '));
    const dateMatch = context.match(/\b(202\d[-/.]\d{1,2}[-/.]\d{1,2})\b/) || context.match(/\b(\d{1,2}月\d{1,2}日)\b/);

    entries.push({
      date: dateMatch ? dateMatch[1] : '',
      title,
      url: absUrl,
    });

    if (entries.length >= 8) break;
  }

  return entries;
}

async function fetchSource(source) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);

  try {
    const res = await fetch(source.url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; Aion2HimawariBot/1.0)',
        'Accept-Language': 'ja,en;q=0.8',
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const html = await res.text();
    const items = extractEntriesFromHtml(html, source.url);
    return { ok: true, items };
  } catch (err) {
    console.warn(`[warn] ${source.label} 取得失敗:`, err?.message || err);
    return { ok: false, items: [] };
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const raw = await fs.readFile(DATA_PATH, 'utf8');
  const current = JSON.parse(raw);

  const [updateRes, noticeRes] = await Promise.all(SOURCES.map(fetchSource));

  let nextUpdates = Array.isArray(current.updates) ? current.updates : [];
  if (updateRes.items.length > 0) {
    nextUpdates = updateRes.items.map((item) => ({
      date: item.date || current.updates?.[0]?.date || '',
      title: item.title,
      points: ['公式アップデート一覧から自動取得'],
      url: item.url,
    }));
  }

  const nextNotices =
    noticeRes.items.length > 0
      ? noticeRes.items
      : Array.isArray(current.notices)
        ? current.notices
        : [];

  const next = {
    ...current,
    updatedAt: formatJstNow(),
    updates: nextUpdates,
    notices: nextNotices,
  };

  await fs.writeFile(DATA_PATH, JSON.stringify(next, null, 2) + '\n', 'utf8');
  console.log(
    `Updated: ${next.updatedAt} | updates=${nextUpdates.length} (fetched=${updateRes.items.length}) | notices=${nextNotices.length} (fetched=${noticeRes.items.length})`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});