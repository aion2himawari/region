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
  return String(text || '')
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)))
    .replace(/\s+/g, ' ')
    .trim();
}

function extractEntriesFromHtml(html, baseUrl) {
  const entries = [];
  const seen = new Set();

  const linkRegex =
    /<a\b[^>]*href=["']([^"']*\/board\/(?:update|notice)\/view[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match;

  while ((match = linkRegex.exec(html)) !== null) {
    const rawHref = decodeHtml(match[1]);
    const title = decodeHtml(match[2].replace(/<[^>]+>/g, ' '));
    if (!title || title.length < 3) continue;

    let absUrl = '';
    try {
      absUrl = new URL(rawHref, baseUrl).toString();
    } catch {
      continue;
    }

    const normKey = absUrl.toLowerCase();
    if (seen.has(normKey)) continue;
    seen.add(normKey);

    const context = decodeHtml(
      html.slice(Math.max(0, match.index - 300), match.index + 400).replace(/<[^>]+>/g, ' ')
    );
    const dateMatch =
      context.match(/\b(202\d[-/.]\d{1,2}[-/.]\d{1,2})\b/) ||
      context.match(/\b(\d{1,2}月\d{1,2}日)\b/);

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
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'ja-JP,ja;q=0.9,en-US;q=0.8,en;q=0.7',
      },
    });

    const html = await res.text();
    const looksBlocked = /captcha|access denied|cloudflare|incapsula|bot/i.test(html.slice(0, 4000));
    console.log(
      `[debug] ${source.label}: status=${res.status} finalUrl=${res.url} bytes=${html.length} blockedHint=${looksBlocked}`
    );

    if (!res.ok) return { ok: false, items: [] };
    const items = extractEntriesFromHtml(html, res.url || source.url);
    const sampleLinks = [...html.matchAll(/href=["']([^"']*(?:board|article|view)[^"']*)["']/gi)]
      .slice(0, 5)
      .map((m) => m[1]);
    console.log(`[debug] ${source.label} sampleLinks=`, sampleLinks);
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

  const nextUpdates =
    updateRes.items.length > 0
      ? updateRes.items.map((item) => ({
          date: item.date || current.updates?.[0]?.date || '',
          title: item.title,
          points: ['公式アップデート一覧から自動取得'],
          url: item.url,
        }))
      : Array.isArray(current.updates)
        ? current.updates
        : [];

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