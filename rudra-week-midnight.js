/* rudra-week-midnight.js - 水曜0:00基準の週次切替・weekBuckets保持・過去週履歴閲覧（安全版） */
(function () {
  const HISTORY_KEY = 'hmw_rudra_week_history_v1';
  const DEFAULT_DATE_LABEL = '未定（下の1週間予定一覧から決定）';
  const CYCLE_OFFSET_MS = 0;

  function getCycleWedKey(jstDate) {
    const shifted = new Date(jstDate.getTime() - CYCLE_OFFSET_MS);
    const d = new Date(shifted.getFullYear(), shifted.getMonth(), shifted.getDate());
    const diff = (d.getDay() + 4) % 7;
    d.setDate(d.getDate() - diff);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function cloneBucket(src) {
    const base = src || {};
    return {
      schedule: JSON.parse(JSON.stringify(base.schedule || {})),
      memos: JSON.parse(JSON.stringify(base.memos || {})),
      tickets: JSON.parse(JSON.stringify(base.tickets || {})),
      dayDiffs: Array.isArray(base.dayDiffs)
        ? base.dayDiffs.slice(0, 7).concat(Array(7).fill('')).slice(0, 7)
        : Array(7).fill(''),
      decided: Boolean(base.decided),
      done: Boolean(base.done),
      date: base.date || DEFAULT_DATE_LABEL
    };
  }

  function hasBucketContent(bucket) {
    if (!bucket) return false;
    const hasSch = Object.values(bucket.schedule || {}).some(row =>
      row && Object.values(row).some(v => Boolean(v))
    );
    const hasMemo = Object.values(bucket.memos || {}).some(v => Boolean(String(v || '').trim()));
    const hasTicket = Object.values(bucket.tickets || {}).some(Boolean);
    return hasSch || hasMemo || hasTicket || Boolean(bucket.decided) || Boolean(bucket.done);
  }

  function loadWeekHistory() {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  function archiveRunSnapshot(tKey, run, prevKey) {
    try {
      const list = loadWeekHistory();
      const scope = run.weekScope || '今週';
      const dup = list.some(
        item =>
          item.weekKey === prevKey &&
          item.team === tKey &&
          item.weekScope === scope &&
          item.snapshot &&
          item.snapshot.title === run.title
      );
      if (dup) return;
      list.unshift({
        savedAt: getJstNow().toISOString(),
        weekKey: prevKey || 'unknown',
        team: tKey,
        weekScope: scope,
        teamName: (typeof TEAM_META !== 'undefined' && TEAM_META[tKey] && TEAM_META[tKey].n) || tKey,
        snapshot: JSON.parse(JSON.stringify(run))
      });
      localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, 36)));
    } catch (e) {}
  }

  let isRollingOver = false;
  let rolloverRequestInFlight = false;
  window.hmwIsRollingOver = () => isRollingOver || rolloverRequestInFlight;

  function runMidnightWeeklyRollover() {
    if (isRollingOver || rolloverRequestInFlight) return;
    if (typeof state === 'undefined' || !state || !state.raids) return;
    if (typeof getJstNow !== 'function' || typeof WDAYS === 'undefined') return;
    if (state.isSyncing) return;
    if (!state.sync || !state.sync.lastSyncedAt) return;
    if (typeof hmwGetAllInFlight !== 'undefined' && hmwGetAllInFlight) return;
    if (typeof window.hmwHasPendingRaidSave === 'function' && window.hmwHasPendingRaidSave()) return;

    isRollingOver = true;
    try {
      const jst = getJstNow();
      const curWedKey = getCycleWedKey(jst);
      let changed = false;
      let shouldSyncToGAS = false;

      ['aka', 'shiro', 'niji'].forEach(tKey => {
        const td = state.raids[tKey];
        if (!td || !Array.isArray(td.runs)) return;

        td.runs.forEach((run, rIdx) => {
          if (!run) return;
          if (typeof ensureRunWeekBucket === 'function') {
            ensureRunWeekBucket(run, '今週');
            ensureRunWeekBucket(run, '来週');
            ensureRunWeekBucket(run, '3週目');
          }

          // cycleKeyが空なだけの時はローカルに付けるだけにして、不要なロールオーバー送信をしない
          if (!run.cycleKey) {
            run.cycleKey = curWedKey;
            if (typeof syncRunWeekBucket === 'function') {
              syncRunWeekBucket(run, 'save');
            }
            changed = true;
            return;
          }

          if (run.cycleKey !== curWedKey) {
            const prevKey = run.cycleKey;
            if (typeof syncRunWeekBucket === 'function') {
              syncRunWeekBucket(run, 'save');
            }
            archiveRunSnapshot(tKey, run, prevKey);

            if (Array.isArray(state.logs)) {
              const tName = (typeof TEAM_META !== 'undefined' && TEAM_META[tKey] && TEAM_META[tKey].n) || tKey;
              state.logs.unshift({
                team: tName,
                msg: `📦 [${prevKey}週アーカイブ] ${run.title}の過去データを保存し、新週へ移行しました`,
                time: `${jst.getMonth() + 1}/${jst.getDate()} ${jst.toTimeString().slice(0, 5)}`
              });
            }

            const buckets = run.weekBuckets || {};
            const w3 = cloneBucket(buckets['3週目']);
            const w2 = cloneBucket(buckets['来週']);
            const w1 = cloneBucket(buckets['今週']);

            // 来週にデータがある時だけ繰り上げ、来週が空なら今週の予定をそのまま残す
            const promotedThisWeek = hasBucketContent(w2)
              ? w2
              : (hasBucketContent(w1) ? w1 : cloneBucket(null));

            run.weekBuckets = {
              '今週': promotedThisWeek,
              '来週': hasBucketContent(w3) ? w3 : cloneBucket(null),
              '3週目': cloneBucket(null)
            };

            const currentSelectedScope = typeof getLocalViewWeek === 'function'
              ? getLocalViewWeek(tKey, rIdx, '今週')
              : '今週';
            run.weekScope = currentSelectedScope;
            if (typeof syncRunWeekBucket === 'function') {
              syncRunWeekBucket(run, 'load');
            }
            run.cycleKey = curWedKey;
            changed = true;
            shouldSyncToGAS = true;
          }
        });
      });

      if (changed && typeof saveLocalBackup === 'function') {
        saveLocalBackup();
      }
      if (shouldSyncToGAS && state.user && typeof CONFIG !== 'undefined' && CONFIG.GAS_URL) {
        rolloverRequestInFlight = true;
        fetch(CONFIG.GAS_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
          body: JSON.stringify({
            action: 'rolloverRaidWeek',
            pass: CONFIG.BACKUP_PASS
          }),
          redirect: 'follow'
        })
          .then(res => res.json())
          .then(data => {
            if (data && data.ok && data.raid && typeof window.hmwApplyServerRaidsPreservingView === 'function') {
              window.hmwApplyServerRaidsPreservingView(data.raid);
              if (state.sync) {
                state.sync.lastServerRaids = JSON.parse(JSON.stringify(state.raids));
                if (data.updatedAt) state.sync.updatedAt = data.updatedAt;
                if (data.updatedAts) state.sync.updatedAts = data.updatedAts;
                if (typeof data.version === 'number') state.sync.version = data.version;
                if (data.versions) state.sync.versions = Object.assign({}, state.sync.versions, data.versions);
              }
              if (typeof saveLocalBackup === 'function') saveLocalBackup();
              if (typeof renderAll === 'function') renderAll();
              if (typeof window.hmwRunUxEnhancements === 'function') window.hmwRunUxEnhancements();
            }
          })
          .catch(() => {})
          .finally(() => {
            rolloverRequestInFlight = false;
          });
      }
    } finally {
      isRollingOver = false;
    }
  }

  function openWeekHistoryModal() {
    const existing = document.getElementById('hmw-week-history-modal');
    if (existing) existing.remove();

    const list = loadWeekHistory();
    const rowsHtml = list.length
      ? list.map(item => {
          const snap = item.snapshot || {};
          const slotsText = Array.isArray(snap.slots)
            ? snap.slots.filter(Boolean).join(' / ') || '（配置なし）'
            : '（配置なし）';
          return `<div style="border:1px solid rgba(148,163,184,0.35);border-radius:10px;padding:10px;margin-bottom:8px;background:rgba(15,23,42,0.55);">
            <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;font-weight:800;font-size:0.86rem;">
              <span>${item.teamName} // ${item.weekKey}週（${(item.weekScope || snap.weekScope) === '3週目' ? '再来週' : (item.weekScope || snap.weekScope || '今週')}・${snap.title || '第1回'}）</span>
              <span>${snap.done ? '🎉 討伐完了' : snap.decided ? '✅ 決定済' : '⏳ 未完了'}</span>
            </div>
            <div style="font-size:0.78rem;margin-top:4px;">📅 確定日時：${snap.date || '未定'}</div>
            <div style="font-size:0.74rem;color:#cbd5e1;margin-top:4px;word-break:break-word;">👥 編成：${slotsText}</div>
          </div>`;
        }).join('')
      : `<div style="padding:16px;text-align:center;font-size:0.84rem;">まだ保存された過去週の履歴はありません。</div>`;

    const modal = document.createElement('div');
    modal.id = 'hmw-week-history-modal';
    modal.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(2,6,23,0.75);display:flex;align-items:center;justify-content:center;padding:12px;';
    modal.innerHTML = `<div style="width:100%;max-width:560px;max-height:82vh;overflow:auto;background:#1e293b;color:#f8fafc;border-radius:14px;padding:16px;box-shadow:0 20px 45px rgba(0,0,0,0.45);border:1px solid rgba(255,255,255,0.14);">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
        <strong style="font-size:0.96rem;">📦 過去週の予定・編成アーカイブ</strong>
        <button type="button" id="hmw-close-history-btn" style="padding:4px 10px;border-radius:8px;border:none;background:#ef4444;color:#fff;font-weight:800;cursor:pointer;">閉じる</button>
      </div>
      ${rowsHtml}
    </div>`;

    document.body.appendChild(modal);
    modal.addEventListener('click', e => {
      if (e.target === modal || e.target.id === 'hmw-close-history-btn') modal.remove();
    });
  }

  function ensureHistoryButton() {
    const resetWeekBtn = document.getElementById('reset-week-btn');
    if (!resetWeekBtn || !resetWeekBtn.parentNode) return;
    if (document.getElementById('hmw-open-history-btn')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'hmw-open-history-btn';
    btn.className = 'btn btn-sm';
    btn.style.marginRight = '6px';
    btn.textContent = '📦 過去週履歴';
    btn.onclick = openWeekHistoryModal;
    resetWeekBtn.parentNode.insertBefore(btn, resetWeekBtn);
  }

  const origRenderAll = window.renderAll;
  if (typeof origRenderAll === 'function' && !origRenderAll.__hmwMidnightWrapped) {
    const wrappedRenderAll = function () {
      runMidnightWeeklyRollover();
      const res = origRenderAll.apply(this, arguments);
      ensureHistoryButton();
      return res;
    };
    wrappedRenderAll.__hmwMidnightWrapped = true;
    window.renderAll = wrappedRenderAll;
  }

  window.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
      runMidnightWeeklyRollover();
      ensureHistoryButton();
      if (typeof updateClock === 'function') updateClock();
    }, 150);
    setInterval(runMidnightWeeklyRollover, 60000);
  });
})();