/* rudra-schedule-ux.js - 全体希望・一言（全員共有）＆表レイアウト微調整 */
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

  function getCurrentTeamKey() {
    if (typeof state !== 'undefined' && state && state.curT) {
      return state.curT;
    }
    return 'aka';
  }

  // ---

  function resolveCurrentRun() {
    const tKey = getCurrentTeamKey();
    if (typeof state === 'undefined' || !state || !state.raids) return null;
    const td = state.raids[tKey];
    if (!td || !Array.isArray(td.runs) || !td.runs.length) return null;
    const idx = typeof td.curRun === 'number' ? td.curRun : 0;
    return td.runs[idx] || td.runs[0];
  }

  // ---

  function extractPureActorName(raw) {
    return String(raw || '')
      .replace(/\(.*?\)/g, '')
      .replace(/★自分/g, '')
      .replace(/^空き枠\d+$/, '')
      .trim();
  }

  // ---

  function getCurrentActorName() {
    const voterSel = document.getElementById('voter-select');
    const run = resolveCurrentRun();
    if (voterSel && voterSel.value !== '' && run && Array.isArray(run.slots)) {
      const slotVal = run.slots[Number(voterSel.value)] || '';
      const slotActor = extractPureActorName(slotVal);
      if (slotActor) return slotActor;
    }

    if (typeof state !== 'undefined' && state && state.user) {
      if (state.user.name) return String(state.user.name).trim();
      if (state.user.global_name) return String(state.user.global_name).trim();
      if (state.user.username) return String(state.user.username).trim();
    }

    return '共有ユーザー';
  }

  // ---

  function syncCommentsToRunMemos(run, actor, entry) {
    if (!run || !actor) return;
    if (!run.memos) run.memos = {};
    const parts = [];
    if (entry && entry.general) parts.push(entry.general);
    if (entry && entry.days && typeof entry.days === 'object') {
      Object.entries(entry.days).forEach(([dLabel, note]) => {
        if (note) parts.push(`${dLabel}:${note}`);
      });
    }
    if (parts.length) {
      run.memos[actor] = parts.join(' / ');
    } else {
      delete run.memos[actor];
    }
  }

  // ---

  function setCustomDayNote(dayLabel, noteText) {
    const run = resolveCurrentRun();
    if (!run) return;
    const actor = getCurrentActorName();
    if (!actor) return;

    const allComments = loadMemberComments();
    if (!allComments[actor]) allComments[actor] = { general: '', days: {} };
    if (!allComments[actor].days) allComments[actor].days = {};

    const trimmed = (noteText || '').trim();
    if (trimmed) {
      allComments[actor].days[dayLabel] = trimmed;
    } else {
      delete allComments[actor].days[dayLabel];
    }

    saveMemberComments(allComments);
    syncCommentsToRunMemos(run, actor, allComments[actor]);
    if (typeof saveLocalBackup === 'function') saveLocalBackup();
    if (typeof saveToGAS === 'function') saveToGAS('raids');
    if (typeof showToast === 'function') {
      showToast(trimmed ? `📝 ${dayLabel} のメモを保存しました` : `🗑️ ${dayLabel} のメモを削除しました`);
    }
  }

  // ---

  function clearGeneralCommentForActor(run, actor) {
    const allComments = loadMemberComments();
    const matchKeys = new Set();
    if (actor) {
      matchKeys.add(actor);
      const cleanActor = extractPureActorName(actor);
      if (cleanActor) matchKeys.add(cleanActor);
      Object.keys(allComments).forEach(k => {
        if (k === actor || k === cleanActor || (cleanActor && (k.includes(cleanActor) || cleanActor.includes(k)))) {
          matchKeys.add(k);
        }
      });
    }

    matchKeys.forEach(k => {
      if (!allComments[k]) allComments[k] = { general: '', days: {} };
      allComments[k].general = '';
      if (run && run.memos && run.memos[k] !== undefined) {
        const parsed = parseSharedMemo(run.memos[k], []);
        parsed.general = '';
        syncCommentsToRunMemos(run, k, parsed);
      }
    });

    if (run && run.memos && actor && run.memos[actor] !== undefined) {
      const parsed = parseSharedMemo(run.memos[actor], []);
      parsed.general = '';
      syncCommentsToRunMemos(run, actor, parsed);
    }

    saveMemberComments(allComments);
  }

  // ---

  function setGeneralComment(text, shouldRenderAll) {
    const run = resolveCurrentRun();
    const actor = getCurrentActorName();
    const trimmed = (text || '').trim();

    if (trimmed === '') {
      clearGeneralCommentForActor(run, actor);
    } else if (actor) {
      const allComments = loadMemberComments();
      if (!allComments[actor]) allComments[actor] = { general: '', days: {} };
      allComments[actor].general = trimmed;

      saveMemberComments(allComments);
      if (run) {
        syncCommentsToRunMemos(run, actor, allComments[actor]);
      }
    }

    const liveInput = document.getElementById('hmw-general-comment-input');
    if (liveInput) {
      liveInput.value = trimmed;
      liveInput.dataset.pendingGeneral = trimmed;
    }

    if (typeof saveLocalBackup === 'function') {
      saveLocalBackup();
    }

    if (shouldRenderAll && typeof saveToGAS === 'function') {
      saveToGAS('raids');
    } else {
      renderCommentHighlights();
      if (typeof saveToGAS === 'function') {
        saveToGAS('raids');
      }
    }

    if (typeof showToast === 'function') {
      showToast(trimmed ? `💬 全体希望・一言「${trimmed}」を保存しました` : '🗑️ 全体希望・一言を削除しました');
    }
  }

  // ---

  function parseSharedMemo(rawText, dayLabels) {
    const result = { general: '', days: {} };
    if (!rawText || typeof rawText !== 'string') return result;

    const segments = rawText.split(' / ').map(s => s.trim()).filter(Boolean);
    segments.forEach(seg => {
      const matchedDay = (dayLabels || []).find(d => d && seg.startsWith(`${d}:`));
      if (matchedDay) {
        result.days[matchedDay] = seg.slice(matchedDay.length + 1).trim();
      } else {
        result.general = result.general ? `${result.general} / ${seg}` : seg;
      }
    });

    return result;
  }

  // ---

  function findMemberCommentData(rawName, allComments, memos, dayLabels) {
    const cleanName = extractPureActorName(rawName);
    if (!cleanName) return { general: '', days: {} };

    const localKey = Object.keys(allComments).find(
      k => k === cleanName || cleanName.includes(k) || k.includes(cleanName)
    );
    const localEntry = localKey ? allComments[localKey] : { general: '', days: {} };

    const memoKey = Object.keys(memos || {}).find(
      k => k === cleanName || cleanName.includes(k) || k.includes(cleanName)
    );
    const sharedEntry = memoKey ? parseSharedMemo(memos[memoKey], dayLabels) : { general: '', days: {} };

    const mergedDays = Object.assign({}, sharedEntry.days || {}, localEntry.days || {});
    const hasExplicitClearedLocal = Boolean(localKey && localEntry && localEntry.general === '');
    const mergedGeneral = hasExplicitClearedLocal
      ? ''
      : ((localEntry && localEntry.general) ? localEntry.general : (sharedEntry.general || ''));

    return { general: mergedGeneral, days: mergedDays };
  }

  // ---

function polishTableButtonsAndBadges() {
    const isDesktop = window.innerWidth >= 768;
    const tableWrap = document.querySelector('#rudra .table-wrap, #rudra .table-responsive, #rudra > div');
    if (tableWrap) {
      tableWrap.style.maxWidth = '100%';
      tableWrap.style.overflowX = isDesktop ? 'hidden' : 'auto';
    }

    const table = document.querySelector('#rudra table');
    if (table) {
      table.style.width = '100%';
      table.style.tableLayout = isDesktop ? 'fixed' : 'auto';

      const firstColCells = table.querySelectorAll('th:first-child, td:first-child');
      firstColCells.forEach(cell => {
        if (isDesktop) {
          cell.style.width = '136px';
          cell.style.minWidth = '136px';
          cell.style.maxWidth = '136px';
          cell.style.whiteSpace = 'normal';
          cell.style.wordBreak = 'break-word';
        } else {
          cell.style.width = '';
          cell.style.minWidth = '';
          cell.style.maxWidth = '';
        }
      });

      const dayCells = table.querySelectorAll('th:not(:first-child), td:not(:first-child)');
      dayCells.forEach(cell => {
        if (isDesktop) {
          cell.style.paddingLeft = '3px';
          cell.style.paddingRight = '3px';
        } else {
          cell.style.paddingLeft = '';
          cell.style.paddingRight = '';
        }
      });
    }

    document.querySelectorAll('#rudra .decide-day-btn').forEach(btn => {
      if (btn.textContent && btn.textContent.includes('この日で決定')) {
        btn.textContent = btn.textContent.replace('この日で決定', '確定する');
      }
      btn.style.whiteSpace = 'nowrap';
      btn.style.fontSize = '0.72rem';
      btn.style.fontWeight = '700';
      btn.style.padding = '3px 7px';
      btn.style.lineHeight = '1.3';
      btn.style.maxWidth = '100%';
    });
  }


  // ---

  function renderCommentHighlights() {
    polishTableButtonsAndBadges();

    const run = resolveCurrentRun();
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

      const entry = findMemberCommentData(nameCell.textContent || '', allComments, memos, dayLabels);

      const oldBadge = nameCell.querySelector('.hmw-member-comment-badge');
      if (oldBadge) oldBadge.remove();

      if (entry.general) {
        const badge = document.createElement('div');
        badge.className = 'hmw-member-comment-badge';
        badge.style.cssText = 'margin-top:3px;padding:2px 6px;border-radius:6px;background:rgba(250,204,21,0.18);border:1px solid rgba(250,204,21,0.45);color:#fef08a;font-size:0.66rem;line-height:1.25;font-weight:700;max-width:120px;overflow-wrap:anywhere;word-break:break-word;';
        badge.textContent = `💬 ${entry.general}`;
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
    const run = resolveCurrentRun();
    const allComments = loadMemberComments();
    const table = document.querySelector('#rudra table');
    const dayLabels = table
      ? Array.from(table.querySelectorAll('thead th')).map(th => (th.textContent || '').trim())
      : [];
    const currentData = findMemberCommentData(actor, allComments, (run && run.memos) || {}, dayLabels);
    const curGeneral = currentData.general || '';

    let bar = document.getElementById('hmw-schedule-ux-bar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'hmw-schedule-ux-bar';
      bar.style.cssText = 'margin-bottom:8px;padding:8px 10px;border-radius:10px;background:rgba(15,23,42,0.55);border:1px solid rgba(148,163,184,0.3);display:flex;flex-direction:column;gap:8px;';
      myWeekCards.parentNode.insertBefore(bar, myWeekCards);
    }

    const prevInput = document.getElementById('hmw-general-comment-input');
    const isFocused = prevInput && document.activeElement === prevInput;
    const hasPending = prevInput && prevInput.dataset.pendingGeneral !== undefined;
    const pendingVal = hasPending ? prevInput.dataset.pendingGeneral : null;
    const preservedValue = isFocused
      ? prevInput.value
      : (hasPending ? pendingVal : curGeneral);

    const inputFontSize = window.innerWidth < 768 ? '16px' : '0.78rem';
    bar.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
        <span style="font-size:0.74rem;font-weight:800;color:#fef08a;">💬 全体希望・一言（全員共有）：</span>
        <input type="text" id="hmw-general-comment-input" placeholder="例：ハードに挑戦したい / 22時以降なら可 / 金曜は別予定あり" value="${(preservedValue || '').replace(/"/g, '&quot;')}" style="flex:1 1 200px;min-width:0;height:34px;padding:0 8px;border-radius:8px;border:1px solid rgba(148,163,184,0.4);background:rgba(30,41,59,0.9);color:#f8fafc;font-size:${inputFontSize};" />
        <button type="button" class="btn btn-sm" id="hmw-save-general-comment-btn">保存</button>
        <button type="button" class="btn btn-sm" id="hmw-clear-general-comment-btn" style="opacity:0.85;">削除</button>
      </div>
    `;

    const inputEl = bar.querySelector('#hmw-general-comment-input');
    const saveBtn = bar.querySelector('#hmw-save-general-comment-btn');
    const clearBtn = bar.querySelector('#hmw-clear-general-comment-btn');
    if (inputEl) {
      inputEl.oninput = () => {
        inputEl.dataset.pendingGeneral = inputEl.value;
      };
      inputEl.onkeydown = (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          setGeneralComment(inputEl.value, true);
        }
      };
    }
    if (saveBtn && inputEl) {
      saveBtn.onclick = (e) => {
        e.preventDefault();
        setGeneralComment(inputEl.value, true);
      };
    }
    if (clearBtn) {
      clearBtn.onclick = (e) => {
        e.preventDefault();
        setGeneralComment('', true);
      };
    }

    const cards = Array.from(myWeekCards.querySelectorAll('.my-day-card'));
    const curDays = currentData.days || {};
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

  function runUxEnhancements() {
    injectScheduleUxBar();
    renderCommentHighlights();
  }

  const origRenderAll = window.renderAll;
  if (typeof origRenderAll === 'function') {
    window.renderAll = function () {
      const res = origRenderAll.apply(this, arguments);
      runUxEnhancements();
      return res;
    };
  }

  // ---

  window.addEventListener('DOMContentLoaded', () => {
    if (typeof window.decideDay === 'function' && !window.decideDay._hmwWrapped) {
      const origDecideDay = window.decideDay;
      window.decideDay = function (dayIdx) {
        if (!confirm('この日程でレイド開催を確定しますか？')) return;
        return origDecideDay.apply(this, arguments);
      };
      window.decideDay._hmwWrapped = true;
    }

    setTimeout(() => {
      runUxEnhancements();
    }, 250);
  });

})();


// ---