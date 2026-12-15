/* rudra-week-midnight.js - 水曜0:00自動週次切替＆前週履歴保存（前半） */
(function () {
  const HISTORY_KEY = 'hmw_rudra_week_history_v1';

  function getWedKey(jstDate) {
    const d = new Date(jstDate.getFullYear(), jstDate.getMonth(), jstDate.getDate());
    const diff = (d.getDay() + 4) % 7;
    d.setDate(d.getDate() - diff);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  window.getCurrentCycleDays = function (weekScope) {
    const jst = getJstNow();
    const today = new Date(jst.getFullYear(), jst.getMonth(), jst.getDate());
    const daysSinceWed = (today.getDay() + 4) % 7;
    const wed = new Date(today.getFullYear(), today.getMonth(), today.getDate() - daysSinceWed);
    if (weekScope === '来週') wed.setDate(wed.getDate() + 7);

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

  function archiveRunSnapshot(tKey, run, prevKey) {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      const list = raw ? JSON.parse(raw) : [];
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
  function runMidnightWeeklyRollover() {
    if (typeof state === 'undefined' || !state || !state.raids) return;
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
            const tName = (TEAM_META[tKey] && TEAM_META[tKey].n) || tKey;
            state.logs.unshift({
              team: tName,
              msg: `📦 [${prevKey}週アーカイブ] ${run.title}（${run.date || '未定'} / ${run.done ? '完了' : '未完了'}）を保存し、新週へ移行しました`,
              time: `${jst.getMonth() + 1}/${jst.getDate()} ${jst.toTimeString().slice(0, 5)}`
            });
          }

          if (run.weekScope === '来週') {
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
      if (typeof renderAll === 'function') renderAll();
    }
  }

  const origRenderAll = window.renderAll;
  if (typeof origRenderAll === 'function') {
    window.renderAll = function () {
      runMidnightWeeklyRollover();
      return origRenderAll.apply(this, arguments);
    };
  }

  window.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
      runMidnightWeeklyRollover();
      if (typeof updateClock === 'function') updateClock();
      if (typeof renderAll === 'function') renderAll();
    }, 150);
    setInterval(runMidnightWeeklyRollover, 60000);
  });
})();
