/* rudra-schedule-ux.js - 全体希望・一言（全員共有）・枠クリア×・表レイアウト微調整 */
// ---

(function () {
  const COMMENT_STORAGE_KEY = 'hmw_rudra_member_comments_v1';

  function loadMemberComments() {
    try {
      const raw = localStorage.getItem(COMMENT_STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  }

  function saveMemberComments(obj) {
    try {
      localStorage.setItem(COMMENT_STORAGE_KEY, JSON.stringify(obj));
    } catch (e) {}
  }

  function getCurrentTeamKey() {
    if (typeof state !== 'undefined' && state && state.curT) {
      return state.curT;
    }
    return 'aka';
  }

  function resolveCurrentRunContext() {
    const tKey = getCurrentTeamKey();
    if (typeof state === 'undefined' || !state || !state.raids) return null;
    const td = state.raids[tKey];
    if (!td || !Array.isArray(td.runs) || !td.runs.length) return null;
    const idx = typeof td.curRun === 'number' ? td.curRun : 0;
    return { tKey, td, idx, run: td.runs[idx] || td.runs[0] };
  }

  function resolveCurrentRun() {
    const ctx = resolveCurrentRunContext();
    return ctx ? ctx.run : null;
  }

  function extractPureActorName(raw) {
    return String(raw || '')
      .replace(/\(.*?\)/g, '')
      .replace(/★自分/g, '')
      .replace(/自分/g, '')
      .replace(/×/g, '')
      .replace(/^空き枠\d+$/, '')
      .trim();
  }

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

  function clearSlotAtIndex(slotIdx) {
    if (typeof requireDiscordLogin === 'function' && !requireDiscordLogin('PT枠のクリア')) return;
    const ctx = resolveCurrentRunContext();
    if (!ctx || !ctx.run || !Array.isArray(ctx.run.slots)) return;
    const targetName = ctx.run.slots[slotIdx] || '';
    if (!targetName) return;
    if (!confirm(`枠${slotIdx + 1}（${targetName}）を空き枠に戻しますか？`)) return;

    if (typeof clearPtSlot === 'function') {
      ctx.run.slots[slotIdx] = '';
      if (ctx.run.schedule && ctx.run.schedule[slotIdx]) delete ctx.run.schedule[slotIdx];
      if (ctx.run.memos && ctx.run.memos[slotIdx]) delete ctx.run.memos[slotIdx];
      if (ctx.run.tickets && ctx.run.tickets[slotIdx]) delete ctx.run.tickets[slotIdx];
      if (typeof state !== 'undefined') state.selectedSlotIdx = slotIdx;
      if (typeof saveToGAS === 'function') saveToGAS('raids');
      if (typeof showToast === 'function') showToast(`🗑️ 「${targetName}」を空き枠に戻しました`);
      return;
    }

    ctx.run.slots[slotIdx] = '';
    if (ctx.run.schedule && ctx.run.schedule[slotIdx]) delete ctx.run.schedule[slotIdx];
    if (ctx.run.memos && ctx.run.memos[slotIdx]) delete ctx.run.memos[slotIdx];
    if (ctx.run.tickets && ctx.run.tickets[slotIdx]) delete ctx.run.tickets[slotIdx];
    if (typeof saveLocalBackup === 'function') saveLocalBackup();
    if (typeof saveToGAS === 'function') saveToGAS('raids');
    if (typeof renderAll === 'function') renderAll();
    if (typeof showToast === 'function') showToast(`🗑️ 「${targetName}」を空き枠に戻しました`);
  }

  function renderSlotClearButtons() {
    const ctx = resolveCurrentRunContext();
    const tbody = document.getElementById('matrix-body');
    if (!ctx || !ctx.run || !Array.isArray(ctx.run.slots) || !tbody) return;

    const slotRows = Array.from(tbody.querySelectorAll('tr')).filter(tr => {
      const firstCell = tr.querySelector('td');
      return firstCell && !firstCell.hasAttribute('colspan') && !tr.querySelector('.srv-badge');
    });

    slotRows.slice(0, 10).forEach((tr, slotIdx) => {
      const nameCell = tr.querySelector('td.sticky-col') || tr.querySelector('td');
      if (!nameCell) return;

      const oldBtn = nameCell.querySelector('.hmw-slot-clear-btn');
      if (oldBtn) oldBtn.remove();

      const slotName = ctx.run.slots[slotIdx];
      if (!slotName) return;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'del-btn hmw-slot-clear-btn';
      btn.title = `枠${slotIdx + 1}（${slotName}）を空にする`;
      btn.textContent = '×';
      btn.style.cssText = 'margin-left:4px;padding:0 5px;font-size:0.72rem;line-height:1.3;vertical-align:middle;';
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        clearSlotAtIndex(slotIdx);
      });
      nameCell.appendChild(btn);
    });
  }

  function bindEditJumpButton() {
    const btn = document.getElementById('hmw-rudra-edit-btn');
    if (!btn || btn.dataset.hmwEditBound === '1') return;
    btn.dataset.hmwEditBound = '1';

    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const drawer = document.getElementById('admin-drawer');
      const pill = document.getElementById('admin-action-pill');
      if (drawer && (drawer.style.display === 'none' || drawer.offsetParent === null)) {
        drawer.style.display = 'block';
        if (pill) pill.textContent = '閉じる ▴';
      }
      const target = document.getElementById('base-inputs') || drawer;
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  }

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
          cell.style.width = '164px';
          cell.style.minWidth = '164px';
          cell.style.maxWidth = '164px';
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

  function renderCommentHighlights() {
    polishTableButtonsAndBadges();
    renderSlotClearButtons();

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
        badge.style.cssText = 'margin-top:3px;padding:2px 6px;border-radius:6px;background:rgba(250,204,21,0.18);border:1px solid rgba(250,204,21,0.45);color:#fef08a;font-size:0.66rem;line-height:1.25;font-weight:700;max-width:148px;overflow-wrap:anywhere;word-break:break-word;';
        badge.textContent = `💬 ${entry.general}`;
        nameCell.appendChild(badge);
      }
    });
  }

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
  }

  function runUxEnhancements() {
    bindEditJumpButton();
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

  window.hmwRunUxEnhancements = runUxEnhancements;

  window.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
      runUxEnhancements();
    }, 250);
  });
})();

(() => {
  const DIFF_PREF_OPTIONS = ['', 'イージー', 'ノーマル', 'ハード'];
  const DIFF_PREF_LABELS = {
    '': '希望なし',
    'イージー': '🟢易',
    'ノーマル': '🔵普',
    'ハード': '🔴硬'
  };

  function ensureDiffPrefs(run) {
    if (!run) return {};
    if (!run.diffPrefs || typeof run.diffPrefs !== 'object') {
      run.diffPrefs = {};
    }
    return run.diffPrefs;
  }

  window.cycleSlotDiffPref = function (slotIdx) {
    if (typeof requireDiscordLogin === 'function' && !requireDiscordLogin('難易度希望タグの変更')) return;
    if (typeof getActiveRun !== 'function' || typeof state === 'undefined') return;
    const run = getActiveRun(state.curT);
    const prefs = ensureDiffPrefs(run);
    const key = String(slotIdx);
    const cur = prefs[key] || '';
    const next = DIFF_PREF_OPTIONS[(DIFF_PREF_OPTIONS.indexOf(cur) + 1) % DIFF_PREF_OPTIONS.length];
    if (next) prefs[key] = next;
    else delete prefs[key];

    if (typeof saveToGAS === 'function') {
      saveToGAS('raids');
    } else if (typeof renderRaidBoard === 'function') {
      renderRaidBoard();
    }
    if (typeof showToast === 'function') {
      showToast(`🎯 枠${Number(slotIdx) + 1}の難易度希望：${DIFF_PREF_LABELS[next]}`);
    }
  };

  function decorateRudraDiffTags() {
    if (typeof getActiveRun !== 'function' || typeof state === 'undefined') return;
    const run = getActiveRun(state.curT);
    const prefs = ensureDiffPrefs(run);

    const tbody = document.getElementById('matrix-body');
    if (tbody) {
      const slotRows = Array.from(tbody.querySelectorAll('tr')).filter(tr => !tr.querySelector('td[colspan]'));
      slotRows.slice(0, 10).forEach((tr, idx) => {
        const sticky = tr.querySelector('td.sticky-col');
        if (!sticky) return;
        let btn = sticky.querySelector('.hmw-diff-pref-btn');
        if (!btn) {
          btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'hmw-diff-pref-btn';
          btn.style.cssText = 'margin-left:5px;padding:1px 6px;border-radius:999px;border:1px solid rgba(148,163,184,0.45);background:rgba(15,23,42,0.55);color:#e2e8f0;font-size:0.66rem;font-weight:800;cursor:pointer;vertical-align:middle;';
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            window.cycleSlotDiffPref(idx);
          });
          sticky.appendChild(btn);
        }
        const val = prefs[String(idx)] || '';
        btn.textContent = DIFF_PREF_LABELS[val] || '希望なし';
        btn.title = `クリックで難易度希望を切替（現在：${val || '未指定'}）`;
      });
    }

    const banner = document.getElementById('hmw-active-editor-banner');
    const voterSel = document.getElementById('voter-select');
    if (banner && voterSel) {
      const mIdx = Number(voterSel.value || 0);
      const val = prefs[String(mIdx)] || '';
      let badge = document.getElementById('hmw-active-diff-badge');
      if (!badge) {
        badge = document.createElement('button');
        badge.type = 'button';
        badge.id = 'hmw-active-diff-badge';
        badge.style.cssText = 'margin-left:8px;padding:2px 8px;border-radius:999px;border:1px solid rgba(56,189,248,0.5);background:rgba(2,132,199,0.25);color:#e0f2fe;font-size:0.72rem;font-weight:800;cursor:pointer;';
        banner.appendChild(badge);
      }
      badge.textContent = `希望: ${DIFF_PREF_LABELS[val] || '希望なし'}`;
      badge.onclick = () => window.cycleSlotDiffPref(mIdx);
    }
  }

  function safeRunUxEnhancements() {
    if (typeof window.hmwRunUxEnhancements === 'function') {
      window.hmwRunUxEnhancements();
    }
    decorateRudraDiffTags();
  }

  const origRenderAll = window.renderAll;
  if (typeof origRenderAll === 'function' && !origRenderAll.__hmwDiffWrapped) {
    const wrapped = function () {
      const res = origRenderAll.apply(this, arguments);
      safeRunUxEnhancements();
      return res;
    };
    wrapped.__hmwDiffWrapped = true;
    window.renderAll = wrapped;
  }

  window.addEventListener('DOMContentLoaded', () => {
    setTimeout(safeRunUxEnhancements, 250);
  });
})();

(() => {
  function normalizeIdentityKey(raw) {
    const base = String(raw || '')
      .replace(/[（(][^）)]*[）)]/g, ' ')
      .replace(/★自分|自分|×/g, ' ')
      .replace(/^空き枠\d+$/, '')
      .replace(/\s+/g, '')
      .trim()
      .toLowerCase();
    if (!base) return '';

    if (typeof state !== 'undefined' && state && Array.isArray(state.members)) {
      for (const m of state.members) {
        const candidates = [m.name, m.searchName]
          .concat(Array.isArray(m.subChars) ? m.subChars.flatMap(s => [s && s.name, s && s.searchName]) : [])
          .map(v => String(v || '').replace(/[（(][^）)]*[）)]/g, '').replace(/\s+/g, '').trim().toLowerCase())
          .filter(Boolean);
        if (candidates.includes(base)) {
          if (m.discordId) return `dc_${String(m.discordId)}`;
          if (m.id) return `mem_${String(m.id)}`;
          return `name_${String(m.name || base).trim().toLowerCase()}`;
        }
      }
    }

    if (typeof getOwnerKeyFromSlot === 'function') {
      const ownerKey = getOwnerKeyFromSlot(raw);
      if (ownerKey && !ownerKey.startsWith('name_')) return ownerKey;
    }

    return `name_${base}`;
  }

  function collectMatchedCommentKeys(actorRaw, allComments, memos) {
    const targetKey = normalizeIdentityKey(actorRaw);
    const cleanActor = String(actorRaw || '')
      .replace(/[（(][^）)]*[）)]/g, '')
      .replace(/★自分|自分|×/g, '')
      .trim();
    const keys = new Set();
    if (actorRaw) keys.add(String(actorRaw).trim());
    if (cleanActor) keys.add(cleanActor);

    const sources = [Object.keys(allComments || {}), Object.keys(memos || {})];
    sources.forEach(list => {
      list.forEach(k => {
        if (!k) return;
        const kNorm = normalizeIdentityKey(k);
        if (
          k === actorRaw ||
          k === cleanActor ||
          (targetKey && kNorm && targetKey === kNorm)
        ) {
          keys.add(k);
        }
      });
    });
    return Array.from(keys);
  }

  function reconcileCommentBadges() {
    if (typeof state === 'undefined' || !state || !state.raids) return;
    const tKey = state.curT || 'aka';
    const td = state.raids[tKey];
    const run = td && Array.isArray(td.runs) ? (td.runs[td.curRun] || td.runs[0]) : null;
    if (!run || !run.memos) return;

    let allComments = {};
    try {
      allComments = JSON.parse(localStorage.getItem('hmw_rudra_member_comments_v1') || '{}');
    } catch (e) {
      allComments = {};
    }

    const tbody = document.getElementById('matrix-body');
    if (!tbody) return;

    tbody.querySelectorAll('tr').forEach(tr => {
      const nameCell = tr.querySelector('td.sticky-col');
      if (!nameCell) return;
      const badge = nameCell.querySelector('.hmw-member-comment-badge');
      const rawText = (nameCell.firstChild && nameCell.firstChild.textContent) || nameCell.textContent || '';
      const keys = collectMatchedCommentKeys(rawText, allComments, run.memos);
      const matchedMemo = keys.map(k => run.memos[k]).find(v => typeof v === 'string' && v.trim());

      if (matchedMemo && !badge) {
        const div = document.createElement('div');
        div.className = 'hmw-member-comment-badge';
        div.style.cssText = 'margin-top:3px;padding:2px 6px;border-radius:6px;background:rgba(250,204,21,0.18);border:1px solid rgba(250,204,21,0.45);color:#fef08a;font-size:0.66rem;line-height:1.25;font-weight:700;max-width:148px;overflow-wrap:anywhere;word-break:break-word;';
        div.textContent = `💬 ${matchedMemo}`;
        nameCell.appendChild(div);
      }
    });
  }

  window.hmwNormalizeIdentityKey = normalizeIdentityKey;
  window.hmwCollectMatchedCommentKeys = collectMatchedCommentKeys;

  const prevHook = window.hmwRunUxEnhancements;
  if (typeof prevHook === 'function' && !prevHook.__hmwIdentityWrapped) {
    const wrapped = function (...args) {
      const res = prevHook.apply(this, args);
      reconcileCommentBadges();
      return res;
    };
    wrapped.__hmwIdentityWrapped = true;
    window.hmwRunUxEnhancements = wrapped;
  }
})();