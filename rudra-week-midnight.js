/* rudra-week-midnight.js - 水曜0:00自動週次切替・GAS競合防止・過去週履歴閲覧（前半） */
// ---

(function () {
  const HISTORY_KEY = 'hmw_rudra_week_history_v1';

  // ---

  function getWedKey(jstDate) {
    const d = new Date(jstDate.getFullYear(), jstDate.getMonth(), jstDate.getDate());
    const diff = (d.getDay() + 4) % 7;
    d.setDate(d.getDate() - diff);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  // ---

  window.getCurrentCycleDays = function (weekScope) {
    const jst = getJstNow();
    const today = new Date(jst.getFullYear(), jst.getMonth(), jst.getDate());
    const daysSinceWed = (today.getDay() + 4) % 7;
    const wed = new Date(today.getFullYear(), today.getMonth(), today.getDate() - daysSinceWed);

    if (weekScope === '来週') {
      wed.setDate(wed.getDate() + 7);
    } else if (weekScope === '3週目') {
      wed.setDate(wed.getDate() + 14);
    }

    const arr = [];
    for (let i = 0; i < 7; i++) {
      const dt = new Date(wed.getFullYear(), wed.getMonth(), wed.getDate() + i);
      arr.push({
        label: `${dt.getMonth() + 1}/${dt.getDate()}(${WDAYS[dt.getDay()]})`,
        isPast: dt < today,
        isToday: dt.getTime() === today.getTime()
      });
    }
    return arr;
  };

  // ---

  function loadWeekHistory() {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  // ---

  function archiveRunSnapshot(tKey, run, prevKey) {
    try {
      const list = loadWeekHistory();
      const dup = list.some(item => item.weekKey === prevKey && item.team === tKey && item.snapshot && item.snapshot.title === run.title);
      if (dup) return;
      list.unshift({
        savedAt: getJstNow().toISOString(),
        weekKey: prevKey || 'unknown',
        team: tKey,
        teamName: (TEAM_META[tKey] && TEAM_META[tKey].n) || tKey,
        snapshot: JSON.parse(JSON.stringify(run))
      });
      localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, 36)));
    } catch (e) {}
  }

  // ---
  let isRollingOver = false;

  function runMidnightWeeklyRollover() {
    if (isRollingOver) return;
    if (typeof state === 'undefined' || !state || !state.raids) return;
    if (typeof getJstNow !== 'function' || typeof WDAYS === 'undefined') return;

    isRollingOver = true;
    try {
      const jst = getJstNow();
      const curWedKey = getWedKey(jst);
      let changed = false;

      ['aka', 'shiro', 'niji'].forEach(tKey => {
        const td = state.raids[tKey];
        if (!td || !Array.isArray(td.runs)) return;

        td.runs.forEach(run => {
          if (!run) return;
          if (!run.cycleKey) {
            run.cycleKey = curWedKey;
            changed = true;
            return;
          }
          if (run.cycleKey !== curWedKey) {
            const prevKey = run.cycleKey;
            archiveRunSnapshot(tKey, run, prevKey);

            if (Array.isArray(state.logs)) {
              const tName = (typeof TEAM_META !== 'undefined' && TEAM_META[tKey] && TEAM_META[tKey].n) || tKey;
              state.logs.unshift({
                team: tName,
                msg: `📦 [${prevKey}週アーカイブ] ${run.title}（${run.date || '未定'} / ${run.done ? '完了' : '未完了'}）を保存し、新週へ移行しました`,
                time: `${jst.getMonth() + 1}/${jst.getDate()} ${jst.toTimeString().slice(0, 5)}`
              });
            }

            if (run.weekScope === '3週目') {
              run.weekScope = '来週';
            } else if (run.weekScope === '来週') {
              run.weekScope = '今週';
            } else {
              run.schedule = {};
              run.memos = {};
              run.tickets = {};
              run.decided = false;
              run.done = false;
              run.date = '未定（下の1週間予定一覧から決定）';
            }
            run.cycleKey = curWedKey;
            changed = true;
          }
        });
      });

      if (changed) {
        if (typeof saveLocalBackup === 'function') saveLocalBackup();
        if (typeof saveToGAS === 'function' && state.user) saveToGAS('raids');
      }
    } finally {
      isRollingOver = false;
    }
  }

  // ---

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
              <span>${item.teamName} // ${item.weekKey}週（${snap.title || '第1回'}）</span>
              <span>${snap.done ? '🎉 討伐完了' : snap.decided ? '✅ 決定済' : '⏳ 未完了'}</span>
            </div>
            <div style="font-size:0.78rem;margin-top:4px;">📅 確定日時：${snap.date || '未定'}</div>
            <div style="font-size:0.74rem;color:#cbd5e1;margin-top:4px;word-break:break-word;">👥 編成：${slotsText}</div>
          </div>`;
        }).join('')
      : `<div style="padding:16px;text-align:center;font-size:0.84rem;">まだ保存された過去週の履歴はありません（次回以降の水曜0:00ロールオーバー時に自動保存されます）。</div>`;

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

  // ---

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

  // ---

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

  // ---

  window.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
      runMidnightWeeklyRollover();
      ensureHistoryButton();
      if (typeof updateClock === 'function') updateClock();
      if (typeof renderAll === 'function') renderAll();
    }, 150);
    setInterval(runMidnightWeeklyRollover, 60000);
  });
})();

// ---