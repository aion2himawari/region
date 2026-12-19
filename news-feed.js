(() => {
  const NEWS_URL = './data/aion2-news.json';

  function esc(str) {
    return String(str ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  async function copyCode(code, btn) {
    try {
      await navigator.clipboard.writeText(code);
      const prev = btn.textContent;
      btn.textContent = '✅ コピー済';
      setTimeout(() => { btn.textContent = prev; }, 1400);
    } catch {
      window.prompt('クーポンコードをコピーしてください', code);
    }
  }

  function renderCoupon(c, isActive) {
    const row = document.createElement('div');
    row.className = 'flex-between mb-8';
    row.style.cssText = 'padding:10px 12px; border-radius:10px; background:rgba(255,255,255,0.05); border:1px solid rgba(255,255,255,0.12); gap:8px; flex-wrap:wrap;';
    row.innerHTML = `
      <div>
        <strong style="font-family:monospace; font-size:0.95rem; color:${isActive ? 'var(--acc, #f59e0b)' : 'inherit'};">${esc(c.code)}</strong>
        <span class="mini-note" style="margin-left:6px;">${esc(c.expires)}まで</span>
        <div class="tile-sub">${esc(c.reward)}${c.note ? ' / ' + esc(c.note) : ''}</div>
      </div>
      ${isActive ? `<button type="button" class="btn btn-sm">📋 コピー</button>` : `<span class="status-pill pill-pending">期限切れ</span>`}
    `;
    if (isActive) {
      row.querySelector('button').addEventListener('click', (e) => copyCode(c.code, e.currentTarget));
    }
    return row;
  }

  async function loadNews() {
    const updatedEl = document.getElementById('news-updated-at');
    if (!updatedEl) return;

    try {
      const res = await fetch(`${NEWS_URL}?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();

      updatedEl.textContent = `最終更新: ${data.updatedAt || '-'}`;

      const maintEl = document.getElementById('news-maint-bar');
      if (maintEl && data.maintenance) {
        maintEl.textContent = `🔧 ${data.maintenance.label}（次回目安：${data.maintenance.nextDate}）`;
      }

      const activeBox = document.getElementById('news-coupons-active');
      const expiredBox = document.getElementById('news-coupons-expired');
      const coupons = Array.isArray(data.coupons) ? data.coupons : [];
      const active = coupons.filter((c) => c.status === 'active');
      const expired = coupons.filter((c) => c.status !== 'active');

      activeBox.innerHTML = active.length ? '' : '<div class="mini-note">現在有効なクーポンはありません。</div>';
      active.forEach((c) => activeBox.appendChild(renderCoupon(c, true)));

      expiredBox.innerHTML = expired.length ? '' : '<div class="mini-note">過去のクーポンはありません。</div>';
      expired.forEach((c) => expiredBox.appendChild(renderCoupon(c, false)));

      const eventsBox = document.getElementById('news-events-list');
      eventsBox.innerHTML = (data.events || []).map((ev) => `
        <div class="mb-10" style="padding:10px 12px; border-radius:10px; background:rgba(255,255,255,0.04); border:1px solid rgba(255,255,255,0.1);">
          <div class="flex-between"><strong>${esc(ev.title)}</strong><span class="mini-note">${esc(ev.period)}</span></div>
          <div class="tile-sub mt-4">${esc(ev.summary)}</div>
          ${ev.url ? `<a href="${esc(ev.url)}" target="_blank" rel="noopener noreferrer" class="mini-note">詳細を見る ↗</a>` : ''}
        </div>
      `).join('') || '<div class="mini-note">現在登録されているイベントはありません。</div>';

      const updatesBox = document.getElementById('news-updates-list');
      updatesBox.innerHTML = (data.updates || []).map((up) => `
        <div class="mb-10" style="padding:10px 12px; border-radius:10px; background:rgba(255,255,255,0.04); border:1px solid rgba(255,255,255,0.1);">
          <div class="flex-between"><strong>${esc(up.title)}</strong><span class="mini-note">${esc(up.date)}</span></div>
          <ul class="clean-list mt-6">${(up.points || []).map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
          ${up.url ? `<a href="${esc(up.url)}" target="_blank" rel="noopener noreferrer" class="mini-note">公式パッチノート ↗</a>` : ''}
        </div>
      `).join('') || '<div class="mini-note">現在登録されているアップデート情報はありません。</div>';
    } catch (err) {
      updatedEl.textContent = '取得エラー';
      console.error('news-feed load error:', err);
    }
  }

  document.addEventListener('DOMContentLoaded', loadNews);
})();

(() => {
  const NEWS_URL = './data/aion2-news.json';
  const COMMUNITY_URL = './data/discord-news.json';

  function esc(str) {
    return String(str ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  function normalizeUrl(raw) {
    try {
      const u = new URL(String(raw || '').trim());
      ['utm_source', 'utm_medium', 'utm_campaign', 's', 't'].forEach((k) => u.searchParams.delete(k));
      return `${u.origin}${u.pathname}`.replace(/\/+$/, '').toLowerCase();
    } catch {
      return String(raw || '').trim().toLowerCase();
    }
  }

  function parseExpiresToEndOfDayMs(expiresStr) {
    const m = String(expiresStr || '').match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (!m) return null;
    const y = Number(m[1]);
    const mo = String(m[2]).padStart(2, '0');
    const d = String(m[3]).padStart(2, '0');
    return Date.parse(`${y}-${mo}-${d}T23:59:59+09:00`);
  }

  function isCouponActive(coupon, nowMs) {
    if (coupon.status && coupon.status !== 'active') return false;
    const expMs = parseExpiresToEndOfDayMs(coupon.expires);
    if (expMs !== null && nowMs > expMs) return false;
    return true;
  }

  async function copyCode(code, btn) {
    try {
      await navigator.clipboard.writeText(code);
      const prev = btn.textContent;
      btn.textContent = '✅ コピー済';
      setTimeout(() => { btn.textContent = prev; }, 1400);
    } catch {
      window.prompt('クーポンコードをコピーしてください', code);
    }
  }

  async function fetchJsonSafe(url) {
    try {
      const res = await fetch(`${url}?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }

  function ensureCommunityContainer(updatesBox) {
    let box = document.getElementById('news-community-list');
    if (box) return box;
    const parent = updatesBox?.parentElement;
    if (!parent) return null;

    const section = document.createElement('div');
    section.className = 'bento-card mt-12';
    section.innerHTML = `
      <div class="flex-between mb-8">
        <strong>💬 メンバー共有（Discord）</strong>
        <span class="mini-note">リアクション承認枠</span>
      </div>
      <div id="news-community-list"></div>
    `;
    parent.appendChild(section);
    return document.getElementById('news-community-list');
  }

  function renderCoupon(c, isActive) {
    const row = document.createElement('div');
    row.className = 'flex-between mb-8 news-row';
    row.innerHTML = `
      <div>
        <strong class="coupon-code">${esc(c.code)}</strong>
        <span class="mini-note">${esc(c.expires || '期限未記載')}</span>
        <div class="tile-sub">${esc(c.reward)}${c.note ? ' / ' + esc(c.note) : ''}</div>
      </div>
      ${isActive ? `<button type="button" class="btn btn-sm">📋 コピー</button>` : `<span class="status-pill pill-pending">期限切れ</span>`}
    `;
    if (isActive) {
      row.querySelector('button').addEventListener('click', (e) => copyCode(c.code, e.currentTarget));
    }
    return row;
  }

  async function loadNews() {
    const updatedEl = document.getElementById('news-updated-at');
    if (!updatedEl) return;

    const [officialData, communityData] = await Promise.all([
      fetchJsonSafe(NEWS_URL),
      fetchJsonSafe(COMMUNITY_URL)
    ]);

    if (!officialData && !communityData) {
      updatedEl.textContent = '取得エラー';
      return;
    }

    const data = officialData || { updatedAt: '-', coupons: [], events: [], updates: [] };
    const nowMs = Date.now();
    updatedEl.textContent = `最終更新: ${data.updatedAt || '-'}`;

    const maintEl = document.getElementById('news-maint-bar');
    if (maintEl && data.maintenance) {
      maintEl.textContent = `🔧 ${data.maintenance.label}（次回目安：${data.maintenance.nextDate}）`;
    }

    const activeBox = document.getElementById('news-coupons-active');
    const expiredBox = document.getElementById('news-coupons-expired');
    const coupons = Array.isArray(data.coupons) ? data.coupons : [];
    const active = coupons.filter((c) => isCouponActive(c, nowMs));
    const expired = coupons.filter((c) => !isCouponActive(c, nowMs));

    if (activeBox) {
      activeBox.innerHTML = active.length ? '' : '<div class="mini-note">現在有効なクーポンはありません。</div>';
      active.forEach((c) => activeBox.appendChild(renderCoupon(c, true)));
    }
    if (expiredBox) {
      expiredBox.innerHTML = expired.length ? '' : '<div class="mini-note">過去のクーポンはありません。</div>';
      expired.forEach((c) => expiredBox.appendChild(renderCoupon(c, false)));
    }

    const seenUrls = new Set();
    const eventsBox = document.getElementById('news-events-list');
    const events = Array.isArray(data.events) ? data.events : [];
    events.forEach((ev) => { if (ev.url) seenUrls.add(normalizeUrl(ev.url)); });
    if (eventsBox) {
      eventsBox.innerHTML = events.map((ev) => `
        <div class="mb-10 news-row">
          <div class="flex-between"><strong>${esc(ev.title)}</strong><span class="mini-note">${esc(ev.period)}</span></div>
          <div class="tile-sub mt-4">${esc(ev.summary)}</div>
          ${ev.url ? `<a href="${esc(ev.url)}" target="_blank" rel="noopener noreferrer" class="mini-note">詳細を見る ↗</a>` : ''}
        </div>
      `).join('') || '<div class="mini-note">現在登録されているイベントはありません。</div>';
    }

    const updatesBox = document.getElementById('news-updates-list');
    const updates = Array.isArray(data.updates) ? data.updates : [];
    updates.forEach((up) => { if (up.url) seenUrls.add(normalizeUrl(up.url)); });
    if (updatesBox) {
      updatesBox.innerHTML = updates.map((up) => `
        <div class="mb-10 news-row">
          <div class="flex-between"><strong>${esc(up.title)}</strong><span class="mini-note">${esc(up.date)}</span></div>
          <ul class="clean-list mt-6">${(up.points || []).map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
          ${up.url ? `<a href="${esc(up.url)}" target="_blank" rel="noopener noreferrer" class="mini-note">公式パッチノート ↗</a>` : ''}
        </div>
      `).join('') || '<div class="mini-note">現在登録されているアップデート情報はありません。</div>';
    }

    const rawCommunity = Array.isArray(communityData?.items)
      ? communityData.items
      : (Array.isArray(data.community) ? data.community : []);
    const communityItems = rawCommunity.filter((item) => {
      if (item.status && item.status !== 'published') return false;
      const key = normalizeUrl(item.url);
      if (key && seenUrls.has(key)) return false;
      if (key) seenUrls.add(key);
      return true;
    });

    const communityBox = ensureCommunityContainer(updatesBox);
    if (communityBox) {
      communityBox.innerHTML = communityItems.length
        ? communityItems.map((item) => `
          <div class="mb-10 news-row">
            <div class="flex-between">
              <strong>${esc(item.title || '共有リンク')}</strong>
              <span class="mini-note">${esc(item.postedAt || '')}${item.author ? ` / ${esc(item.author)}` : ''}</span>
            </div>
            ${item.note ? `<div class="tile-sub mt-4">${esc(item.note)}</div>` : ''}
            ${item.url ? `<a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer" class="mini-note">投稿を見る ↗</a>` : ''}
          </div>
        `).join('')
        : '<div class="mini-note">まだ共有された投稿はありません（Discordの承認リアクションで追加予定）。</div>';
    }
  }

  document.addEventListener('DOMContentLoaded', loadNews);
})();