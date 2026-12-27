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

function getJstCalendarDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  return Object.fromEntries(parts.map(({ type, value }) => [type, value]));
}

function normalizeDate(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const iso = s.match(/\b(202\d)[./-](\d{1,2})[./-](\d{1,2})\b/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }
  const jp = s.match(/(\d{1,2})月(\d{1,2})日/);
  if (jp) {
    const month = Number(jp[1]);
    const day = Number(jp[2]);
    const today = getJstCalendarDate();
    const referenceTime = Date.UTC(Number(today.year), Number(today.month) - 1, Number(today.day));
    const nearest = [Number(today.year) - 1, Number(today.year), Number(today.year) + 1]
      .map((year) => ({ year, time: Date.UTC(year, month - 1, day) }))
      .filter(({ time }) => {
        const candidate = new Date(time);
        return candidate.getUTCMonth() === month - 1 && candidate.getUTCDate() === day;
      })
      .sort((a, b) => Math.abs(a.time - referenceTime) - Math.abs(b.time - referenceTime))[0];
    const year = nearest ? nearest.year : Number(today.year);
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }
  return s;
}

function hasExplicitEndDate(expiresStr) {
  return /\b202\d[-/]\d{1,2}[-/]\d{1,2}\b/.test(String(expiresStr || ''));
}

function normalizeCouponItem(coupon) {
  const item = { ...(coupon || {}) };
  const expiresStr = String(item.expires || '').trim();
  const isUnconfirmed =
    item.status === 'pending_review' ||
    !expiresStr ||
    /未記載|未確認|要確認/.test(expiresStr) ||
    (!hasExplicitEndDate(expiresStr) && (item.status === 'active' || !item.status));

  if (isUnconfirmed) {
    item.status = 'pending_review';
  }
  return item;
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
      html.slice(Math.max(0, match.index - 320), match.index + 420).replace(/<[^>]+>/g, ' ')
    );
    const dateMatch =
      context.match(/\b(202\d[-/.]\d{1,2}[-/.]\d{1,2})\b/) ||
      context.match(/\b(\d{1,2}月\d{1,2}日)\b/) ||
      title.match(/\b(202\d[-/.]\d{1,2}[-/.]\d{1,2})\b/) ||
      title.match(/(\d{1,2}月\d{1,2}日)/);

    entries.push({
      date: normalizeDate(dateMatch ? dateMatch[1] : ''),
      title,
      url: absUrl,
    });

    if (entries.length >= 12) break;
  }

  return entries;
}

async function fetchSourceWithRetry(source, retries = 2) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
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
        `[debug] ${source.label} (try ${attempt + 1}): status=${res.status} bytes=${html.length} blockedHint=${looksBlocked}`
      );

      if (res.ok && !looksBlocked) {
        const items = extractEntriesFromHtml(html, res.url || source.url);
        return { ok: true, items };
      }
    } catch (err) {
      console.warn(`[warn] ${source.label} (try ${attempt + 1}) 取得失敗:`, err?.message || err);
    } finally {
      clearTimeout(timer);
    }
    if (attempt < retries) {
      await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
    }
  }
  return { ok: false, items: [] };
}

function mergeEvents(currentEvents, notices) {
  const existing = Array.isArray(currentEvents) ? currentEvents : [];
  const byUrl = new Map(existing.map((e) => [String(e.url || '').toLowerCase(), e]));
  const uniqueExisting = Array.from(byUrl.values());
  const discovered = [];
  const discoveredUrls = new Set();

  notices.forEach((n) => {
    if (!/イベント|キャンペーン|パス商品|外形商品/i.test(n.title)) return;
    const key = String(n.url || '').toLowerCase();
    if (!key || discoveredUrls.has(key)) return;
    discoveredUrls.add(key);
    discovered.push(byUrl.get(key) || {
      title: n.title,
      period: n.date ? `${n.date}〜（公式告知を確認）` : '公式告知を確認',
      summary: '公式お知らせ一覧から自動検出（詳細はリンク先を確認）',
      url: n.url,
    });
  });

  const retained = uniqueExisting.filter((event) => !discoveredUrls.has(String(event.url || '').toLowerCase()));
  return [...discovered, ...retained].slice(0, 6);
}

function detectCouponNotices(currentCoupons, notices) {
  const existing = (Array.isArray(currentCoupons) ? currentCoupons : []).map(normalizeCouponItem);
  const existingNotes = existing.map((c) => String(c.note || '').toLowerCase());
  const hints = notices.filter((n) => /クーポン|プレゼント|コード/i.test(n.title));
  const extra = hints
    .filter((n) => !existingNotes.some((note) => note.includes(String(n.url || '').toLowerCase())))
    .map((n) =>
      normalizeCouponItem({
        code: '要確認',
        reward: n.title,
        expires: n.date ? `${n.date}〜` : '未確認',
        status: 'pending_review',
        note: n.url,
      })
    );
  return [...existing, ...extra];
}

function stableFeedSignature(obj) {
  return JSON.stringify({
    maintenance: obj.maintenance,
    coupons: obj.coupons,
    expiredCoupons: obj.expiredCoupons,
    events: obj.events,
    updates: obj.updates,
    notices: obj.notices,
  });
}

async function main() {
  const raw = await fs.readFile(DATA_PATH, 'utf8');
  const current = JSON.parse(raw);

  const [updateRes, noticeRes] = await Promise.all(SOURCES.map((s) => fetchSourceWithRetry(s)));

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
      ? noticeRes.items.map((item) => ({
          date: item.date || '未確認',
          title: item.title,
          url: item.url,
        }))
      : Array.isArray(current.notices)
        ? current.notices
        : [];

  const nextEvents = mergeEvents(current.events, nextNotices);
  const nextCoupons = detectCouponNotices(current.coupons, nextNotices);

  const candidate = {
    ...current,
    updatedAt: current.updatedAt,
    coupons: nextCoupons,
    events: nextEvents,
    updates: nextUpdates,
    notices: nextNotices,
  };

  const changed = stableFeedSignature(candidate) !== stableFeedSignature(current);
  const next = changed ? { ...candidate, updatedAt: formatJstNow() } : candidate;

  await fs.writeFile(DATA_PATH, JSON.stringify(next, null, 2) + '\n', 'utf8');
  console.log(
    `Done: changed=${changed} updatedAt=${next.updatedAt} | updates=${nextUpdates.length} notices=${nextNotices.length} events=${nextEvents.length}`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});