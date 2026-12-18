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