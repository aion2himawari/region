/* rudra-schedule-ux.js - 予定入力補助・希望時間・コメント視認性強化（前半） */
// ---

(function () {
  const COMMENT_STORAGE_KEY = 'hmw_rudra_member_comments_v1';

  // ---

  function loadMemberComments() {
    try {
      const raw = localStorage.getItem(COMMENT_STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  }

  // ---

  function saveMemberComments(obj) {
    try {
      localStorage.setItem(COMMENT_STORAGE_KEY, JSON.stringify(obj));
    } catch (e) {}
  }

  // ---

  function getActiveRun() {
    if (typeof state === 'undefined' || !state || !state.raids) return null;
    const tKey = state.activeTeam || 'aka';
    const td = state.raids[tKey];
    if (!td || !Array.isArray(td.runs) || !td.runs.length) return null;
    return td.runs[td.activeRunIdx] || td.runs[0];
  }

  // ---

  function getCurrentActorName() {
    if (typeof state === 'undefined' || !state) return '';
    if (state.user && state.user.global_name) return state.user.global_name;
    if (state.user && state.user.username) return state.user.username;
    const sel = document.getElementById('my-name-select');
    return sel && sel.value ? sel.value : '';
  }

  // ---

  function applyBulkSchedule(mode) {
    const run = getActiveRun();
    if (!run || !run.schedule) return;
    const actor = getCurrentActorName();
    if (!actor) return;

    const days = typeof getCurrentCycleDays === 'function'
      ? getCurrentCycleDays(run.weekScope || '今週')
      : [];

    days.forEach(d => {
      const label = d.label || d;
      const isWeekend = label.includes('(土)') || label.includes('(日)');
      const isWeekday = !isWeekend;
      if (!run.schedule[label]) run.schedule[label] = {};
      const curVal = run.schedule[label][actor] || '';

      if (mode === 'clear') {
        run.schedule[label][actor] = '';
      } else if (mode === 'wd21' && isWeekday && !curVal) {
        run.schedule[label][actor] = '21:00〜';
      } else if (mode === 'wd22' && isWeekday && !curVal) {
        run.schedule[label][actor] = '22:00〜';
      } else if (mode === 'weAll' && isWeekend && !curVal) {
        run.schedule[label][actor] = '終日OK';
      }
    });

    if (typeof saveLocalBackup === 'function') saveLocalBackup();
    if (typeof saveToGAS === 'function' && state.user) saveToGAS('raids');
    if (typeof renderAll === 'function') renderAll();
  }

  // ---

  function setCustomDayNote(dayLabel, noteText) {
    const run = getActiveRun();
    if (!run) return;
    const actor = getCurrentActorName();
    if (!actor) return;

    const allComments = loadMemberComments();
    if (!allComments[actor]) allComments[actor] = { general: '', days: {} };
    if (!allComments[actor].days) allComments[actor].days = {};

    const trimmed = (noteText || '').trim();
    if (trimmed) {
      allComments[actor].days[dayLabel] = trimmed;
      if (!run.memos) run.memos = {};
      run.memos[actor] = `${dayLabel}: ${trimmed}`;
    } else {
      delete allComments[actor].days[dayLabel];
    }

    saveMemberComments(allComments);
    if (typeof saveLocalBackup === 'function') saveLocalBackup();
    if (typeof saveToGAS === 'function' && state.user) saveToGAS('raids');
    if (typeof renderAll === 'function') renderAll();
  }

  // ---

  function setGeneralComment(text) {
    const actor = getCurrentActorName();
    if (!actor) return;
    const allComments = loadMemberComments();
    if (!allComments[actor]) allComments[actor] = { general: '', days: {} };
    allComments[actor].general = (text || '').trim();
    saveMemberComments(allComments);
    renderCommentHighlights();
  }

  // ---
  function renderCommentHighlights() {
    const run = getActiveRun();
    if (!run) return;
    const allComments = loadMemberComments();
    const memos = run.memos || {};

    const table = document.querySelector('#rudra table');
    if (!table) return;

    const headerCells = Array.from(table.querySelectorAll('thead th'));
    const dayLabels = headerCells.map(th => (th.textContent || '').trim());

    const rows = Array.from(table.querySelectorAll('tbody tr'));
    rows.forEach(tr => {
      const nameCell = tr.querySelector('td.sticky-col') || tr.querySelector('td');
      if (!nameCell) return;
      const rawName = (nameCell.textContent || '').replace(/\(.*?\)/g, '').trim();
      const matchedKey = Object.keys(allComments).find(k => rawName.includes(k) || k.includes(rawName)) || rawName;
      const entry = allComments[matchedKey] || { general: '', days: {} };
      const memoStr = memos[matchedKey] || memos[rawName] || '';

      const oldBadge = nameCell.querySelector('.hmw-member-comment-badge');
      if (oldBadge) oldBadge.remove();

      const generalNote = entry.general || memoStr;
      if (generalNote) {
        const badge = document.createElement('div');
        badge.className = 'hmw-member-comment-badge';
        badge.style.cssText = 'margin-top:2px;padding:2px 5px;border-radius:6px;background:rgba(250,204,21,0.18);border:1px solid rgba(250,204,21,0.45);color:#fef08a;font-size:0.68rem;line-height:1.25;font-weight:700;word-break:break-word;';
        badge.textContent = `💬 ${generalNote}`;
        nameCell.appendChild(badge);
      }

      const cells = Array.from(tr.querySelectorAll('td'));
      cells.forEach((td, idx) => {
        if (idx === 0) return;
        const dLabel = dayLabels[idx] || '';
        const dayNote = entry.days && entry.days[dLabel];
        const oldSub = td.querySelector('.hmw-day-note-chip');
        if (oldSub) oldSub.remove();

        if (dayNote) {
          td.title = `${dLabel}: ${dayNote}`;
          const chip = document.createElement('div');
          chip.className = 'hmw-day-note-chip';
          chip.style.cssText = 'margin-top:2px;padding:1px 4px;border-radius:4px;background:rgba(56,189,248,0.2);color:#bae6fd;font-size:0.65rem;line-height:1.2;word-break:break-word;';
          chip.textContent = `📝 ${dayNote}`;
          td.appendChild(chip);
        }
      });
    });
  }

  // ---

  function injectScheduleUxBar() {
    const myWeekCards = document.getElementById('my-week-cards');
    if (!myWeekCards || !myWeekCards.parentNode) return;

    const actor = getCurrentActorName();
    const allComments = loadMemberComments();
    const curGeneral = (actor && allComments[actor] && allComments[actor].general) || '';

    let bar = document.getElementById('hmw-schedule-ux-bar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'hmw-schedule-ux-bar';
      bar.style.cssText = 'margin-bottom:8px;padding:8px 10px;border-radius:10px;background:rgba(15,23,42,0.55);border:1px solid rgba(148,163,184,0.3);display:flex;flex-direction:column;gap:8px;';
      myWeekCards.parentNode.insertBefore(bar, myWeekCards);
    }

    bar.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
        <span style="font-size:0.74rem;font-weight:800;color:#cbd5e1;">⚡ 一括入力：</span>
        <button type="button" class="btn btn-sm" data-bulk="wd21">🌙 平日 21:00〜</button>
        <button type="button" class="btn btn-sm" data-bulk="wd22">🌙 平日 22:00〜</button>
        <button type="button" class="btn btn-sm" data-bulk="weAll">☀️ 土日 終日OK</button>
        <button type="button" class="btn btn-sm" data-bulk="clear" style="opacity:0.85;">🧹 クリア</button>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
        <span style="font-size:0.74rem;font-weight:800;color:#fef08a;">💬 全体希望・一言：</span>
        <input type="text" id="hmw-general-comment-input" placeholder="例：ハードに挑戦したい / 22時以降なら可 / 金曜は別予定あり" value="${curGeneral.replace(/"/g, '&quot;')}" style="flex:1 1 200px;min-width:0;height:32px;padding:0 8px;border-radius:8px;border:1px solid rgba(148,163,184,0.4);background:rgba(30,41,59,0.9);color:#f8fafc;font-size:0.78rem;" />
        <button type="button" class="btn btn-sm" id="hmw-save-general-comment-btn">保存</button>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:4px;align-items:center;">
        <span style="font-size:0.7rem;color:#94a3b8;">クイック挿入：</span>
        <button type="button" class="btn btn-sm" data-quick="ハードに挑戦したい" style="font-size:0.7rem;padding:2px 6px;">🔥 ハード挑戦希望</button>
        <button type="button" class="btn btn-sm" data-quick="21:30〜なら参加可" style="font-size:0.7rem;padding:2px 6px;">🕒 21:30〜可</button>
        <button type="button" class="btn btn-sm" data-quick="22:30〜なら参加可" style="font-size:0.7rem;padding:2px 6px;">🕒 22:30〜可</button>
        <button type="button" class="btn btn-sm" data-quick="遅れ参加になる可能性あり" style="font-size:0.7rem;padding:2px 6px;">⏳ 遅れ参加あり</button>
      </div>
    `;

    bar.querySelectorAll('button[data-bulk]').forEach(btn => {
      btn.onclick = () => applyBulkSchedule(btn.getAttribute('data-bulk'));
    });

    const inputEl = bar.querySelector('#hmw-general-comment-input');
    const saveBtn = bar.querySelector('#hmw-save-general-comment-btn');
    if (saveBtn && inputEl) {
      saveBtn.onclick = () => setGeneralComment(inputEl.value);
    }

    bar.querySelectorAll('button[data-quick]').forEach(btn => {
      btn.onclick = () => {
        if (!inputEl) return;
        const phrase = btn.getAttribute('data-quick');
        inputEl.value = inputEl.value ? `${inputEl.value} / ${phrase}` : phrase;
        setGeneralComment(inputEl.value);
      };
    });

    const cards = Array.from(myWeekCards.querySelectorAll('.my-day-card'));
    const curDays = (actor && allComments[actor] && allComments[actor].days) || {};
    cards.forEach(card => {
      const labelEl = card.querySelector('strong, .day-label, span');
      const dayLabel = labelEl ? (labelEl.textContent || '').trim() : '';
      if (!dayLabel) return;

      let noteWrap = card.querySelector('.hmw-day-note-wrap');
      if (!noteWrap) {
        noteWrap = document.createElement('div');
        noteWrap.className = 'hmw-day-note-wrap';
        noteWrap.style.cssText = 'margin-top:4px;display:flex;gap:4px;align-items:center;';
        card.appendChild(noteWrap);
      }

      const existingVal = curDays[dayLabel] || '';
      noteWrap.innerHTML = `<input type="text" placeholder="時間・予定メモ(例:21:30〜/別予定)" value="${existingVal.replace(/"/g, '&quot;')}" style="flex:1 1 auto;min-width:0;height:26px;padding:0 6px;border-radius:6px;border:1px solid rgba(148,163,184,0.35);background:rgba(15,23,42,0.75);color:#e2e8f0;font-size:0.72rem;" />`;
      const dayInput = noteWrap.querySelector('input');
      if (dayInput) {
        dayInput.onchange = () => setCustomDayNote(dayLabel, dayInput.value);
      }
    });
  }

  // ---

  const origRenderAll = window.renderAll;
  if (typeof origRenderAll === 'function') {
    window.renderAll = function () {
      const res = origRenderAll.apply(this, arguments);
      injectScheduleUxBar();
      renderCommentHighlights();
      return res;
    };
  }

  // ---

  window.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
      injectScheduleUxBar();
      renderCommentHighlights();
    }, 220);
  });
})();

// ---