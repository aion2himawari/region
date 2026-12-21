(() => {
  const NEWS_URL = './data/aion2-news.json';
  const COMMUNITY_URL = './data/discord-news.json';
  const COMMUNITY_INITIAL_LIMIT = 6;
  const NOTE_COLLAPSE_CHARS = 80;
  const NOTE_COLLAPSE_LINES = 2;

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
      ['utm_source', 'utm_medium', 'utm_campaign', 's', 't', 'a'].forEach((k) => u.searchParams.delete(k));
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

  function hasExplicitEndDate(expiresStr) {
    return /\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(String(expiresStr || ''));
  }

  function isCouponPending(coupon) {
    if (coupon.status === 'pending_review') return true;
    if ((coupon.status === 'active' || !coupon.status) && !hasExplicitEndDate(coupon.expires)) {
      return true;
    }
    return false;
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

  function shouldCollapseNote(note) {
    const text = String(note || '').trim();
    if (!text) return false;
    const lineCount = text.split(/\r?\n/).length;
    return text.length > NOTE_COLLAPSE_CHARS || lineCount > NOTE_COLLAPSE_LINES;
  }

function ensureLightbox() {
    let dialog = document.getElementById('discord-image-lightbox');
    if (dialog) return dialog;
    dialog = document.createElement('dialog');
    dialog.id = 'discord-image-lightbox';
    dialog.style.cssText = [
      'position:fixed',
      'inset:0',
      'margin:auto',
      'width:fit-content',
      'max-width:92vw',
      'max-height:88vh',
      'padding:14px 16px',
      'border:1px solid rgba(255,255,255,0.16)',
      'border-radius:14px',
      'background:#14171f',
      'color:#fff',
      'box-sizing:border-box',
      'overflow:hidden',
    ].join(';');

    if (!document.getElementById('discord-lightbox-style')) {
      const style = document.createElement('style');
      style.id = 'discord-lightbox-style';
      style.textContent = `
        #discord-image-lightbox::backdrop {
          background: rgba(0, 0, 0, 0.72);
          backdrop-filter: blur(2px);
        }
        #discord-image-lightbox[open] {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
        }
        #discord-image-lightbox .discord-lightbox-head {
          width: 100%;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 10px;
          flex-shrink: 0;
        }
        #discord-image-lightbox #discord-lightbox-caption {
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        #discord-image-lightbox #discord-lightbox-img {
          max-width: 86vw;
          max-height: 70vh;
          width: auto;
          height: auto;
          object-fit: contain;
          display: block;
          border-radius: 8px;
          background: rgba(0, 0, 0, 0.35);
        }
      `;
      document.head.appendChild(style);
    }

    dialog.innerHTML = `
      <div class="discord-lightbox-head">
        <span id="discord-lightbox-caption" class="mini-note"></span>
        <button type="button" id="discord-lightbox-close" class="btn btn-sm">閉じる</button>
      </div>
      <img id="discord-lightbox-img" alt="" />
    `;
    document.body.appendChild(dialog);
    dialog.querySelector('#discord-lightbox-close')?.addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog) dialog.close();
    });
    return dialog;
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
        <span class="mini-note">リアクション承認枠<span id="news-community-updated-at"></span></span>
      </div>
      <div id="news-community-list"></div>
    `;
    parent.appendChild(section);
    return document.getElementById('news-community-list');
  }

  function renderCoupon(c, isActive) {
    const row = document.createElement('div');
    row.className = 'flex-between mb-8 news-row';
    row.style.cssText = 'padding:10px 12px; border-radius:10px; background:rgba(255,255,255,0.05); border:1px solid rgba(255,255,255,0.12); gap:12px; align-items:center; flex-wrap:nowrap;';
    row.innerHTML = `
      <div style="flex:1; min-width:0; overflow-wrap:anywhere;">
        <strong class="coupon-code" style="font-family:monospace; font-size:0.95rem; color:${isActive ? 'var(--acc, #f59e0b)' : 'inherit'};">${esc(c.code)}</strong>
        <span class="mini-note" style="margin-left:6px;">${esc(c.expires || '期限未記載')}</span>
        <div class="tile-sub">${esc(c.reward || (c.author ? `共有: ${c.author}（${c.postedAt || ''}）` : '要確認候補'))}${c.note ? ' / ' + esc(c.note) : ''}</div>
      </div>
      <div style="flex-shrink:0; white-space:nowrap;">
        ${isActive ? `<button type="button" class="btn btn-sm">📋 コピー</button>` : `<span class="status-pill pill-pending">期限切れ</span>`}
      </div>
    `;
    if (isActive) {
      row.querySelector('button').addEventListener('click', (e) => copyCode(c.code, e.currentTarget));
    }
    return row;
  }

  function kindBadge(item) {
    const images = Array.isArray(item.images) ? item.images : [];
    if (images.length > 0) return `🖼 画像${images.length > 1 ? ` ${images.length}枚` : ''}`;
    if (item.url) return '🔗 リンク';
    return '📝 メモ';
  }

  function renderCommunityItems(communityBox, communityItems) {
    if (!communityBox) return;

    if (!communityItems.length) {
      communityBox.innerHTML = '<div class="mini-note">まだ共有された投稿はありません（Discordの承認リアクションで追加予定）。</div>';
      return;
    }

    const total = communityItems.length;
    const hasMore = total > COMMUNITY_INITIAL_LIMIT;
    const hiddenCount = Math.max(0, total - COMMUNITY_INITIAL_LIMIT);

    const cardsHtml = communityItems.map((item, idx) => {
      const isExtra = idx >= COMMUNITY_INITIAL_LIMIT;
      const hasNote = Boolean(item.note && String(item.note).trim());
      const collapsible = hasNote && shouldCollapseNote(item.note);
      const panelId = `discord-note-${esc(item.id || idx)}`;
      const images = Array.isArray(item.images) ? item.images.filter(Boolean) : [];
      const primaryImg = images[0] || '';

      return `
        <div class="mb-10 news-row discord-community-item${isExtra ? ' is-hidden' : ''}" style="padding:10px 12px; border-radius:10px; background:rgba(255,255,255,0.04); border:1px solid rgba(255,255,255,0.1);">
          ${primaryImg ? `
            <div class="mb-8" style="background:rgba(0,0,0,0.35); border-radius:8px; overflow:hidden; text-align:center;">
              <img
                src="${esc(primaryImg)}"
                alt="${esc(item.title || '共有画像')}"
                loading="lazy"
                class="discord-thumb"
                data-full-src="${esc(primaryImg)}"
                data-caption="${esc(item.title || '')}"
                style="max-width:100%; max-height:260px; object-fit:contain; display:block; margin:0 auto; cursor:zoom-in;"
              />
            </div>
          ` : ''}
          <div class="flex-between" style="gap:8px; flex-wrap:wrap;">
            <strong><span class="mini-note" style="margin-right:6px;">${esc(kindBadge(item))}</span>${esc(item.title || '共有リンク')}</strong>
            <span class="mini-note">${esc(item.postedAt || '')}${item.author ? ` / ${esc(item.author)}` : ''}</span>
          </div>
          ${hasNote ? `
            <div
              id="${panelId}"
              class="tile-sub mt-4 discord-note${collapsible ? ' is-collapsed' : ''}"
            >${esc(item.note)}</div>
            ${collapsible ? `
              <button
                type="button"
                class="discord-note-toggle mini-note"
                data-target="${panelId}"
                aria-expanded="false"
              >続きを読む</button>
            ` : ''}
          ` : ''}
          ${item.url ? `<div class="mt-4"><a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer" class="mini-note">投稿を見る ↗</a></div>` : ''}
        </div>
      `;
    }).join('');

    const toggleHtml = hasMore
      ? `<button
          type="button"
          class="btn btn-sm discord-community-toggle"
          data-hidden-count="${hiddenCount}"
          aria-expanded="false"
        >残り${hiddenCount}件を表示</button>`
      : '';

    communityBox.innerHTML = `${cardsHtml}${toggleHtml}`;
    communityBox.querySelectorAll('.discord-thumb').forEach((img) => {
      const hideBroken = () => {
        const wrap = img.closest('.mb-8') || img.parentElement;
        if (wrap) wrap.style.display = 'none';
      };
      img.addEventListener('error', hideBroken, { once: true });
      if (img.complete && img.naturalWidth === 0) {
        hideBroken();
      }
    });

    if (!communityBox.dataset.toggleBound) {
      communityBox.dataset.toggleBound = '1';
      communityBox.addEventListener('click', (e) => {
        const thumb = e.target.closest('.discord-thumb');
        if (thumb) {
          const dialog = ensureLightbox();
          const img = dialog.querySelector('#discord-lightbox-img');
          const cap = dialog.querySelector('#discord-lightbox-caption');
          if (img) {
            img.src = thumb.dataset.fullSrc || thumb.src;
            img.alt = thumb.dataset.caption || '';
          }
          if (cap) cap.textContent = thumb.dataset.caption || '';
          dialog.showModal();
          return;
        }

        const noteBtn = e.target.closest('.discord-note-toggle');
        if (noteBtn) {
          const targetId = noteBtn.getAttribute('data-target');
          const noteEl = targetId ? document.getElementById(targetId) : null;
          if (!noteEl) return;

          const expanded = noteBtn.getAttribute('aria-expanded') === 'true';
          noteEl.classList.toggle('is-collapsed', expanded);
          noteBtn.setAttribute('aria-expanded', String(!expanded));
          noteBtn.textContent = expanded ? '続きを読む' : '折りたたむ';
          return;
        }

        const listBtn = e.target.closest('.discord-community-toggle');
        if (listBtn) {
          const count = Number(listBtn.dataset.hiddenCount || 0);
          const expanded = listBtn.getAttribute('aria-expanded') === 'true';
          const items = communityBox.querySelectorAll('.discord-community-item');
          items.forEach((el, idx) => {
            if (idx >= COMMUNITY_INITIAL_LIMIT) {
              el.classList.toggle('is-hidden', expanded);
            }
          });

          listBtn.setAttribute('aria-expanded', String(!expanded));
          listBtn.textContent = expanded ? `残り${count}件を表示` : '折りたたむ';
        }
      });
    }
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
    const knownCodes = new Set(coupons.map((c) => String(c.code || '').trim().toUpperCase()).filter(Boolean));

    const candidates = Array.isArray(communityData?.couponCandidates) ? communityData.couponCandidates : [];
    const candidatePending = candidates
      .filter((cand) => {
        const code = String(cand.code || '').trim().toUpperCase();
        return code && !knownCodes.has(code);
      })
      .map((cand) => ({
        code: cand.code,
        status: 'pending_review',
        author: cand.author,
        postedAt: cand.postedAt,
        note: 'Discord #豆知識 抽出候補',
      }));

    const pending = [...coupons.filter((c) => isCouponPending(c)), ...candidatePending];
    window.hmwNewsDigestMeta = {
      pendingCouponCount: pending.length,
      candidateCouponCount: candidatePending.length,
      updatedAt: data.updatedAt || communityData?.updatedAt || ''
    };
    window.dispatchEvent(new CustomEvent('hmw:news-meta-updated', { detail: window.hmwNewsDigestMeta }));
    const active = coupons.filter((c) => !isCouponPending(c) && isCouponActive(c, nowMs));
    const expired = coupons.filter((c) => !isCouponPending(c) && !isCouponActive(c, nowMs));

    if (activeBox) {
      activeBox.innerHTML = active.length ? '' : '<div class="mini-note">現在有効なクーポンはありません。</div>';
      active.forEach((c) => activeBox.appendChild(renderCoupon(c, true)));

      let pendingBox = document.getElementById('news-coupons-pending');
      if (!pendingBox && pending.length) {
        pendingBox = document.createElement('div');
        pendingBox.id = 'news-coupons-pending';
        pendingBox.className = 'mt-8';
        activeBox.parentElement?.insertBefore(pendingBox, activeBox.nextSibling);
      }
      if (pendingBox) {
        pendingBox.innerHTML = pending.length
          ? '<div class="mini-note mb-6">🔎 要確認クーポン候補（公式告知・期限を確認）</div>'
          : '';
        pending.forEach((c) => {
          const row = renderCoupon(c, false);
          const pill = row.querySelector('.status-pill');
          if (pill) pill.textContent = '要確認';
          pendingBox.appendChild(row);
        });
      }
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
        <div class="mb-10 news-row" style="padding:10px 12px; border-radius:10px; background:rgba(255,255,255,0.04); border:1px solid rgba(255,255,255,0.1);">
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
        <div class="mb-10 news-row" style="padding:10px 12px; border-radius:10px; background:rgba(255,255,255,0.04); border:1px solid rgba(255,255,255,0.1);">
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
    const communityUpdatedEl = document.getElementById('news-community-updated-at');
    if (communityUpdatedEl) {
      communityUpdatedEl.textContent = communityData?.updatedAt ? ` / 更新: ${communityData.updatedAt}` : '';
    }
    renderCommunityItems(communityBox, communityItems);
  }

  document.addEventListener('DOMContentLoaded', loadNews);
})();