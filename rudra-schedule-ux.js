/* rudra-schedule-ux.js - 全体希望・一言（全員共有）・枠クリア・表レイアウト・各種UX統合（全文版） */
(function () {
  const COMMENT_STORAGE_KEY = 'hmw_rudra_member_comments_v1';
  const PT_COLLAPSE_STORAGE_KEY = 'hmw_rudra_pt_collapse_v1';

  function cloneTemplate(tplId) {
    const tpl = document.getElementById(tplId);
    if (!tpl || !tpl.content || !tpl.content.firstElementChild) return null;
    return tpl.content.firstElementChild.cloneNode(true);
  }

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
    if (typeof state !== 'undefined' && state && state.curT) return state.curT;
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

  function isCurrentUserAdmin() {
    if (typeof isAdminUser === 'function') return Boolean(isAdminUser());
    if (typeof state !== 'undefined' && state) {
      if (state.isAdmin === true || state.admin === true) return true;
      const role = String(state.role || (state.user && state.user.role) || '').toLowerCase();
      if (role === 'admin' || role === 'master' || role.includes('管理者')) return true;
    }
    return false;
  }

  function getCurrentActorName() {
    const voterSel = document.getElementById('voter-select');
    const run = resolveCurrentRun();
    if (voterSel && voterSel.value !== '' && run && Array.isArray(run.slots)) {
      const slotActor = extractPureActorName(run.slots[Number(voterSel.value)] || '');
      if (slotActor) return slotActor;
    }
    if (typeof state !== 'undefined' && state && state.user) {
      return String(state.user.name || state.user.global_name || state.user.username || '共有ユーザー').trim();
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
    if (parts.length) run.memos[actor] = parts.join(' / ');
    else delete run.memos[actor];
  }

  function collectOwnedIdentityKeys() {
    const keys = new Set();
    if (typeof state === 'undefined' || !state) return keys;
    const rawUserNames = [
      state.user && state.user.name,
      state.user && state.user.global_name,
      state.user && state.user.username
    ].filter(Boolean);

    rawUserNames.forEach((name) => {
      const clean = extractPureActorName(name);
      if (clean) keys.add(clean.toLowerCase());
      if (typeof window.hmwNormalizeIdentityKey === 'function') {
        const norm = window.hmwNormalizeIdentityKey(name);
        if (norm) keys.add(norm);
      }
    });

    const dcId = state.user && state.user.id ? String(state.user.id) : '';
    if (dcId) {
      keys.add(`dc_${dcId}`);
      if (Array.isArray(state.members)) {
        state.members.forEach((m) => {
          if (!m || String(m.discordId || '') !== dcId) return;
          if (m.id) keys.add(`mem_${String(m.id)}`);
          const names = [m.name, m.searchName]
            .concat(Array.isArray(m.subChars) ? m.subChars.flatMap((s) => [s && s.name, s && s.searchName]) : [])
            .filter(Boolean);
          names.forEach((n) => {
            const clean = extractPureActorName(n);
            if (clean) keys.add(clean.toLowerCase());
            if (typeof window.hmwNormalizeIdentityKey === 'function') {
              const norm = window.hmwNormalizeIdentityKey(n);
              if (norm) keys.add(norm);
            }
          });
        });
      }
    }
    return keys;
  }

  function isCurrentActorAuthorizedForComment(actor) {
    if (typeof requireDiscordLogin === 'function' && !requireDiscordLogin('全体希望・一言の編集・削除')) return false;
    const authType = (typeof state !== 'undefined' && state && state.authType) || '';
    if (authType === 'passcode' || authType === 'keyword') {
      if (typeof showToast === 'function') showToast('▲ 合言葉ログインでは全体希望・一言の変更はできません');
      return false;
    }
    const targetName = extractPureActorName(actor || '');
    if (!targetName || targetName === '共有ユーザー') {
      if (typeof showToast === 'function') showToast('▲ 自分の名義が特定できないため変更・削除できません');
      return false;
    }
    const ownedKeys = collectOwnedIdentityKeys();
    const targetLower = targetName.toLowerCase();
    const targetNorm = typeof window.hmwNormalizeIdentityKey === 'function'
      ? window.hmwNormalizeIdentityKey(targetName)
      : `name_${targetLower}`;
    if (!(ownedKeys.has(targetLower) || (targetNorm && ownedKeys.has(targetNorm)))) {
      if (typeof showToast === 'function') showToast('▲ 自分の名義以外のコメントは変更・削除できません');
      return false;
    }
    return true;
  }

  function parseSharedMemo(rawText, dayLabels) {
    const result = { general: '', days: {} };
    if (!rawText || typeof rawText !== 'string') return result;
    rawText.split(' / ').map((s) => s.trim()).filter(Boolean).forEach((seg) => {
      const matchedDay = (dayLabels || []).find((d) => d && seg.startsWith(`${d}:`));
      if (matchedDay) result.days[matchedDay] = seg.slice(matchedDay.length + 1).trim();
      else result.general = result.general ? `${result.general} / ${seg}` : seg;
    });
    return result;
  }

  function findMemberCommentData(rawName, allComments, memos, dayLabels) {
    const cleanName = extractPureActorName(rawName);
    if (!cleanName) return { general: '', days: {} };
    const targetNorm = typeof window.hmwNormalizeIdentityKey === 'function'
      ? window.hmwNormalizeIdentityKey(cleanName)
      : `name_${cleanName.toLowerCase()}`;
    const matchKey = (obj) => {
      const keys = Object.keys(obj || {});
      return (
        keys.find((k) => k === cleanName) ||
        keys.find((k) => k.toLowerCase() === cleanName.toLowerCase()) ||
        keys.find((k) => {
          if (!targetNorm) return false;
          const kNorm = typeof window.hmwNormalizeIdentityKey === 'function'
            ? window.hmwNormalizeIdentityKey(k)
            : `name_${String(k).toLowerCase()}`;
          return kNorm === targetNorm;
        })
      );
    };
    const localKey = matchKey(allComments);
    const localEntry = localKey ? allComments[localKey] : { general: '', days: {} };
    const memoKey = matchKey(memos);
    const sharedEntry = memoKey ? parseSharedMemo(memos[memoKey], dayLabels) : { general: '', days: {} };
    const mergedDays = Object.assign({}, sharedEntry.days || {}, localEntry.days || {});
    const hasExplicitClearedLocal = Boolean(localKey && localEntry && localEntry.general === '');
    const mergedGeneral = hasExplicitClearedLocal
      ? ''
      : ((localEntry && localEntry.general) ? localEntry.general : (sharedEntry.general || ''));
    return { general: mergedGeneral, days: mergedDays };
  }

  function clearGeneralCommentForActor(run, actor) {
    const allComments = loadMemberComments();
    const memos = (run && run.memos) || {};
    const matchedKeys = typeof window.hmwCollectMatchedCommentKeys === 'function'
      ? window.hmwCollectMatchedCommentKeys(actor, allComments, memos)
      : [actor, extractPureActorName(actor)].filter(Boolean);
    const targetNorm = typeof window.hmwNormalizeIdentityKey === 'function'
      ? window.hmwNormalizeIdentityKey(actor)
      : extractPureActorName(actor).toLowerCase();

    matchedKeys.filter((k) => {
      if (k === actor || k === extractPureActorName(actor)) return true;
      const kNorm = typeof window.hmwNormalizeIdentityKey === 'function'
        ? window.hmwNormalizeIdentityKey(k)
        : extractPureActorName(k).toLowerCase();
      return Boolean(targetNorm && kNorm && targetNorm === kNorm);
    }).forEach((k) => {
      if (!allComments[k]) allComments[k] = { general: '', days: {} };
      allComments[k].general = '';
      if (run && run.memos && run.memos[k] !== undefined) {
        const parsed = parseSharedMemo(run.memos[k], []);
        parsed.general = '';
        syncCommentsToRunMemos(run, k, parsed);
      }
    });
    saveMemberComments(allComments);
  }

  function setGeneralComment(text, shouldRenderAll) {
    const run = resolveCurrentRun();
    const actor = getCurrentActorName();
    if (!isCurrentActorAuthorizedForComment(actor)) return;

    const trimmed = String(text || '').trim();
    if (trimmed === '') {
      clearGeneralCommentForActor(run, actor);
    } else if (actor) {
      const allComments = loadMemberComments();
      if (!allComments[actor]) allComments[actor] = { general: '', days: {} };
      allComments[actor].general = trimmed;
      saveMemberComments(allComments);
      if (run) syncCommentsToRunMemos(run, actor, allComments[actor]);
    }

    const liveInput = document.getElementById('hmw-general-comment-input');
    if (liveInput) {
      liveInput.value = trimmed;
      liveInput.dataset.pendingGeneral = trimmed;
    }
    if (typeof saveLocalBackup === 'function') saveLocalBackup();
    if (shouldRenderAll && typeof window.renderAll === 'function') {
      window.renderAll();
    } else {
      renderCommentHighlights();
      highlightActiveMemberRow();
    }
    if (typeof saveToGAS === 'function') saveToGAS('raids');
    if (typeof showToast === 'function') {
      showToast(trimmed ? `💬 全体希望・一言「${trimmed}」を保存しました` : '🗑️ 全体希望・一言を削除しました');
    }
  }

  function ensureSlotMetaRow(nameCell) {
    let row = nameCell.querySelector('.hmw-slot-meta-row');
    if (!row) {
      row = document.createElement('div');
      row.className = 'hmw-slot-meta-row';
      nameCell.appendChild(row);
    }
    return row;
  }

  function clearSlotAtIndex(slotIdx) {
    if (typeof window.clearPtSlot === 'function') return window.clearPtSlot(slotIdx);
    if (typeof requireDiscordLogin === 'function' && !requireDiscordLogin('PT枠のクリア')) return;
    const ctx = resolveCurrentRunContext();
    if (!ctx || !ctx.run || !Array.isArray(ctx.run.slots)) return;
    const targetName = ctx.run.slots[slotIdx] || '';
    if (!targetName) return;
    if (!confirm(`【PT枠のクリア確認】\n対象：枠${slotIdx + 1}（${targetName}）\n空き枠に戻しますか？`)) return;

    ctx.run.slots[slotIdx] = '';
    if (ctx.run.schedule) delete ctx.run.schedule[slotIdx];
    if (ctx.run.memos) delete ctx.run.memos[targetName];
    if (ctx.run.tickets) delete ctx.run.tickets[slotIdx];
    if (typeof saveLocalBackup === 'function') saveLocalBackup();
    if (typeof saveToGAS === 'function') saveToGAS('raids');
    if (typeof window.renderAll === 'function') window.renderAll();
    if (typeof showToast === 'function') showToast(`🗑️ 「${targetName}」を空き枠に戻しました`);
  }

  function renderSlotClearButtons() {
    const ctx = resolveCurrentRunContext();
    const tbody = document.getElementById('matrix-body');
    if (!ctx || !ctx.run || !Array.isArray(ctx.run.slots) || !tbody) return;
    const slotRows = Array.from(tbody.querySelectorAll('tr')).filter((tr) => {
      const firstCell = tr.querySelector('td');
      return firstCell && !firstCell.hasAttribute('colspan') && !tr.querySelector('.srv-badge');
    });
    slotRows.slice(0, 10).forEach((tr, slotIdx) => {
      const nameCell = tr.querySelector('td.sticky-col') || tr.querySelector('td');
      if (!nameCell) return;
      nameCell.querySelectorAll('.hmw-slot-clear-btn').forEach((btn) => btn.remove());
      const slotName = ctx.run.slots[slotIdx];
      if (!slotName) return;
      const btn = cloneTemplate('hmw-tpl-slot-clear-btn') || document.createElement('button');
      btn.type = 'button';
      btn.className = 'del-btn hmw-slot-clear-btn';
      btn.title = `枠${slotIdx + 1}（${slotName}）を空にする`;
      btn.textContent = '×';
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        clearSlotAtIndex(slotIdx);
      });
      ensureSlotMetaRow(nameCell).appendChild(btn);
    });
  }

  function findOriginalDrawerTrigger() {
    const rudraRoot = document.getElementById('rudra') || document.body;
    return Array.from(rudraRoot.querySelectorAll('button, [role="button"], summary, div, span')).find((el) => {
      if (!el || el.id === 'hmw-open-drawer-btn' || el.closest('#hmw-drawer-quick-bar')) return false;
      return (el.textContent || '').trim().includes('メンバー配置・日程・助っ人を編集する') && el.children.length <= 3;
    }) || null;
  }

  function findDrawerPanel(trigger) {
    return document.getElementById('admin-drawer') || document.getElementById('base-inputs') || (trigger && trigger.nextElementSibling) || null;
  }

  function isDrawerOpen(drawer) {
    if (!drawer) return false;
    if (drawer.classList.contains('open') || drawer.classList.contains('is-open') || drawer.classList.contains('show')) return true;
    const style = window.getComputedStyle(drawer);
    return style.display !== 'none' && style.visibility !== 'hidden' && drawer.offsetHeight > 0;
  }

  function updateDrawerTriggerLabels() {
    const origTrigger = findOriginalDrawerTrigger();
    const drawer = findDrawerPanel(origTrigger);
    const open = isDrawerOpen(drawer) || (origTrigger && (origTrigger.textContent || '').includes('▼'));
    const pill = document.getElementById('admin-action-pill');
    if (pill) pill.textContent = open ? '閉じる ▴' : '開く ▾';
    const stateLabel = document.getElementById('hmw-drawer-state-label');
    if (stateLabel) stateLabel.textContent = open ? '閉じる ▴' : '開く ▾';
  }

  function toggleAdminDrawer(scrollToDrawer) {
    if (!isCurrentUserAdmin()) return;
    const origTrigger = findOriginalDrawerTrigger();
    if (origTrigger && origTrigger.dataset.hmwClicking !== '1') {
      origTrigger.dataset.hmwClicking = '1';
      try { origTrigger.click(); } finally { setTimeout(() => { delete origTrigger.dataset.hmwClicking; }, 50); }
    }
    setTimeout(() => {
      const panel = findDrawerPanel(origTrigger);
      if (panel) {
        panel.classList.remove('hmw-is-hidden');
        panel.classList.add('open', 'is-open', 'show');
        if (scrollToDrawer) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      updateDrawerTriggerLabels();
    }, 30);
  }

  function resetScheduleOnlyKeepSlots() {
    if (!isCurrentUserAdmin()) return;
    if (typeof requireDiscordLogin === 'function' && !requireDiscordLogin('予定リセット')) return;
    const ctx = resolveCurrentRunContext();
    if (!ctx || !ctx.run) return;
    if (!confirm('PT配置・難易度タグ・一言コメントを残したまま、日程予定だけを初期化しますか？')) return;
    ctx.run.schedule = {};
    if (typeof saveLocalBackup === 'function') saveLocalBackup();
    if (typeof saveToGAS === 'function') saveToGAS('raids');
    if (typeof window.renderAll === 'function') window.renderAll();
    else runUxEnhancements();
    if (typeof showToast === 'function') showToast('🗓️ PT配置を残して日程予定だけをリセットしました');
  }

  function bindEditJumpButton() {
    const isAdmin = isCurrentUserAdmin();
    const origTrigger = findOriginalDrawerTrigger();
    const drawer = findDrawerPanel(origTrigger);
    const myWeekCards = document.getElementById('my-week-cards');
    const quickBar = document.getElementById('hmw-drawer-quick-bar');

    if (!isAdmin) {
      if (quickBar) quickBar.classList.add('hmw-is-hidden');
      if (origTrigger) origTrigger.classList.add('hmw-is-hidden');
      if (drawer) drawer.classList.add('hmw-is-hidden');
      return;
    }
    if (origTrigger) origTrigger.classList.add('hmw-is-hidden');

    if (myWeekCards && myWeekCards.parentNode && !quickBar) {
      const bar = cloneTemplate('hmw-tpl-drawer-quick-bar');
      if (bar) {
        myWeekCards.parentNode.insertBefore(bar, myWeekCards);
        bar.querySelector('#hmw-reset-schedule-btn')?.addEventListener('click', (e) => {
          e.preventDefault();
          resetScheduleOnlyKeepSlots();
        });
        bar.querySelector('#hmw-open-drawer-btn')?.addEventListener('click', (e) => {
          e.preventDefault();
          toggleAdminDrawer(true);
        });
      }
    } else if (quickBar) {
      quickBar.classList.remove('hmw-is-hidden');
    }
    updateDrawerTriggerLabels();
  }

  function polishTableButtonsAndBadges() {
    const table = document.querySelector('#rudra table');
    if (!table) return;
    document.querySelectorAll('#rudra .decide-day-btn').forEach((btn) => {
      if (btn.textContent && btn.textContent.includes('この日で決定')) {
        btn.textContent = btn.textContent.replace('この日で決定', '確定する');
      }
    });
  }

  function highlightActiveMemberRow() {
    const tbody = document.getElementById('matrix-body');
    if (!tbody) return;
    const voterSel = document.getElementById('voter-select');
    const selectedIdx = (voterSel && voterSel.value !== '') ? Number(voterSel.value) : -1;
    const ownedKeys = collectOwnedIdentityKeys();
    const slotRows = Array.from(tbody.querySelectorAll('tr')).filter((tr) => {
      const firstCell = tr.querySelector('td');
      return firstCell && !firstCell.hasAttribute('colspan') && !tr.querySelector('.srv-badge');
    });

    slotRows.forEach((tr, idx) => {
      const nameCell = tr.querySelector('td.sticky-col') || tr.querySelector('td');
      nameCell?.querySelectorAll('.hmw-active-row-tag').forEach((el) => el.remove());
      tr.classList.remove('hmw-active-slot-row');

      const rawName = (nameCell && (nameCell.firstChild?.textContent || nameCell.textContent)) || '';
      const clean = extractPureActorName(rawName).toLowerCase();
      const norm = typeof window.hmwNormalizeIdentityKey === 'function' ? window.hmwNormalizeIdentityKey(rawName) : `name_${clean}`;
      const matched = selectedIdx === idx || (selectedIdx < 0 && clean && (ownedKeys.has(clean) || (norm && ownedKeys.has(norm))));
      if (!matched) return;

      tr.classList.add('hmw-active-slot-row');
      if (nameCell) {
        const tag = document.createElement('span');
        tag.className = 'hmw-active-row-tag';
        tag.textContent = '編集中';
        ensureSlotMetaRow(nameCell).prepend(tag);
      }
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
    const dayLabels = Array.from(table.querySelectorAll('thead th')).map((th) => (th.textContent || '').trim());

    table.querySelectorAll('tbody tr').forEach((tr) => {
      const nameCell = tr.querySelector('td.sticky-col') || tr.querySelector('td');
      if (!nameCell) return;
      nameCell.querySelectorAll('.hmw-member-comment-badge').forEach((el) => el.remove());
      const entry = findMemberCommentData(nameCell.textContent || '', allComments, memos, dayLabels);
      if (entry.general) {
        const badge = document.createElement('div');
        badge.className = 'hmw-member-comment-badge';
        badge.textContent = `💬 ${entry.general}`;
        nameCell.appendChild(badge);
      }
    });
  }

  function injectScheduleUxBar() {
    const myWeekCards = document.getElementById('my-week-cards');
    const toolbar = document.getElementById('hmw-rudra-compact-bar');
    if (!myWeekCards || !myWeekCards.parentNode) return;

    let bar = document.getElementById('hmw-schedule-ux-bar');
    if (!bar) {
      bar = cloneTemplate('hmw-tpl-comment-bar');
      if (!bar) return;
    }
    if (toolbar && toolbar.parentNode && bar.previousElementSibling !== toolbar) {
      toolbar.insertAdjacentElement('afterend', bar);
    } else if (bar.parentNode !== myWeekCards.parentNode || bar.nextElementSibling !== myWeekCards) {
      myWeekCards.parentNode.insertBefore(bar, myWeekCards);
    }

    const actor = getCurrentActorName();
    const run = resolveCurrentRun();
    const allComments = loadMemberComments();
    const table = document.querySelector('#rudra table');
    const dayLabels = table ? Array.from(table.querySelectorAll('thead th')).map((th) => (th.textContent || '').trim()) : [];
    const curGeneral = findMemberCommentData(actor, allComments, (run && run.memos) || {}, dayLabels).general || '';

    const inputEl = bar.querySelector('#hmw-general-comment-input');
    const saveBtn = bar.querySelector('#hmw-save-general-comment-btn');
    const clearBtn = bar.querySelector('#hmw-clear-general-comment-btn');
    if (inputEl && document.activeElement !== inputEl && inputEl.dataset.pendingGeneral === undefined) {
      inputEl.value = curGeneral;
    }
    if (inputEl && inputEl.dataset.bound !== '1') {
      inputEl.dataset.bound = '1';
      inputEl.addEventListener('input', () => { inputEl.dataset.pendingGeneral = inputEl.value; });
      inputEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); setGeneralComment(inputEl.value, true); }
      });
    }
    if (saveBtn && inputEl) saveBtn.onclick = (e) => { e.preventDefault(); setGeneralComment(inputEl.value, true); };
    if (clearBtn) clearBtn.onclick = (e) => { e.preventDefault(); setGeneralComment('', true); };
  }

  function syncRudraCompactToggles() {
    const rudra = document.getElementById('rudra');
    const matrixTable = document.querySelector('#matrix-head')?.closest('table');
    if (!rudra || !matrixTable || !matrixTable.parentNode) return;

    const storageKey = 'hmw_rudra_compact_prefs_v1';
    let prefs = { hidePast: true, hideEmpty: true };
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
      if (saved && typeof saved === 'object') prefs = Object.assign(prefs, saved);
    } catch (e) {}

    let bar = document.getElementById('hmw-rudra-compact-bar');
    if (!bar) {
      bar = cloneTemplate('hmw-tpl-compact-toolbar');
      if (!bar) return;
      matrixTable.parentNode.insertBefore(bar, matrixTable);
    }

    const markLastPastColumn = () => {
      const table = document.querySelector('#matrix-head')?.closest('table');
      if (!table) return;
      table.querySelectorAll('.is-last-past').forEach((el) => el.classList.remove('is-last-past'));
      const ths = Array.from(table.querySelectorAll('thead tr th'));
      let lastPastIdx = -1;
      ths.forEach((th, i) => { if (i > 0 && th.classList.contains('past-col')) lastPastIdx = i; });
      if (lastPastIdx <= 0) return;
      table.querySelectorAll('tr').forEach((tr) => tr.children[lastPastIdx]?.classList.add('is-last-past'));
    };

    const applyState = () => {
      rudra.classList.toggle('hmw-hide-past-days', Boolean(prefs.hidePast));
      rudra.classList.toggle('hmw-hide-empty-slots', Boolean(prefs.hideEmpty));
      markLastPastColumn();
      const pastCols = matrixTable.querySelectorAll('thead th.past-col').length;
      const pastBtn = document.getElementById('hmw-toggle-past-days-btn');
      const emptyBtn = document.getElementById('hmw-toggle-empty-slots-btn');
      if (pastBtn) pastBtn.textContent = prefs.hidePast ? `📅 終了済み曜日を表示${pastCols ? `（${pastCols}日）` : ''}` : '📅 終了済み曜日を畳む';
      if (emptyBtn) emptyBtn.textContent = prefs.hideEmpty ? '🪑 空き枠を表示' : '🪑 空き枠を畳む';
    };

    const pastBtn = document.getElementById('hmw-toggle-past-days-btn');
    if (pastBtn && pastBtn.dataset.bound !== '1') {
      pastBtn.dataset.bound = '1';
      pastBtn.addEventListener('click', () => {
        prefs.hidePast = !prefs.hidePast;
        try { localStorage.setItem(storageKey, JSON.stringify(prefs)); } catch (e) {}
        applyState();
      });
    }
    const emptyBtn = document.getElementById('hmw-toggle-empty-slots-btn');
    if (emptyBtn && emptyBtn.dataset.bound !== '1') {
      emptyBtn.dataset.bound = '1';
      emptyBtn.addEventListener('click', () => {
        prefs.hideEmpty = !prefs.hideEmpty;
        try { localStorage.setItem(storageKey, JSON.stringify(prefs)); } catch (e) {}
        applyState();
      });
    }
    applyState();
  }

  function organizeMyInputFlow() {
    const banner = document.getElementById('hmw-active-editor-banner');
    if (banner && !banner.querySelector('#hmw-inline-voter-hint')) {
      const hint = document.createElement('span');
      hint.id = 'hmw-inline-voter-hint';
      hint.className = 'hmw-inline-voter-hint';
      hint.textContent = '①枠選択 → ②日別/一括 → ③自動保存';
      banner.appendChild(hint);
    }
  }

  function polishHeaderAndActionHierarchy() {
    const isAdmin = isCurrentUserAdmin();
    document.body.classList.toggle('is-admin', isAdmin);
    document.querySelectorAll('#rudra .hmw-action-admin').forEach((btn) => {
      btn.classList.toggle('hmw-is-hidden', !isAdmin);
    });
  }

  function bindPtPartyCollapse() {
    const tbody = document.getElementById('matrix-body');
    if (!tbody) return;
    try { localStorage.removeItem(PT_COLLAPSE_STORAGE_KEY); } catch (e) {}
    const collapseState = { pt1: false, pt2: false };
    const rows = Array.from(tbody.querySelectorAll('tr'));
    let currentPt = null;
    const headers = { pt1: null, pt2: null };
    const members = { pt1: [], pt2: [] };

    rows.forEach((tr) => {
      const txt = tr.textContent || '';
      if (txt.includes('第1パーティ')) { currentPt = 'pt1'; headers.pt1 = tr; return; }
      if (txt.includes('第2パーティ')) { currentPt = 'pt2'; headers.pt2 = tr; return; }
      if (tr.querySelector('.srv-badge')) { currentPt = null; return; }
      if (currentPt) members[currentPt].push(tr);
    });

    const applyPtState = () => {
      ['pt1', 'pt2'].forEach((key) => {
        const collapsed = Boolean(collapseState[key]);
        const hdr = headers[key];
        if (hdr) {
          let indicator = hdr.querySelector('.hmw-pt-toggle-indicator');
          if (!indicator) {
            indicator = cloneTemplate('hmw-tpl-pt-indicator') || document.createElement('span');
            indicator.className = 'hmw-pt-toggle-indicator';
            hdr.firstElementChild?.appendChild(indicator);
          }
          indicator.textContent = collapsed ? '▸ 展開' : '▾ 畳む';
        }
        members[key].forEach((tr) => tr.classList.toggle('hmw-pt-collapsed-row', collapsed));
      });
    };

    ['pt1', 'pt2'].forEach((key) => {
      const hdr = headers[key];
      if (!hdr || hdr.dataset.hmwPtBound === '1') return;
      hdr.dataset.hmwPtBound = '1';
      hdr.addEventListener('click', () => {
        collapseState[key] = !collapseState[key];
        applyPtState();
      });
    });
    applyPtState();
  }

  let isRunningUx = false;
  function runUxEnhancements() {
    if (isRunningUx) return;
    isRunningUx = true;
    try {
      bindPtPartyCollapse();
      syncRudraCompactToggles();
      polishHeaderAndActionHierarchy();
      bindEditJumpButton();
      injectScheduleUxBar();
      renderCommentHighlights();
      highlightActiveMemberRow();
      organizeMyInputFlow();
    } finally {
      isRunningUx = false;
    }
  }

  let hmwSyncStatusTimer = null;
  window.hmwSetSyncStatus = function (mode, label) {
    const anchor = document.getElementById('hmw-rudra-compact-bar') || document.getElementById('unentered-members-bar');
    if (!anchor) return;
    let badge = document.getElementById('hmw-sync-status-badge');
    if (!badge) {
      badge = document.createElement('span');
      badge.id = 'hmw-sync-status-badge';
      anchor.appendChild(badge);
    }
    clearTimeout(hmwSyncStatusTimer);
    badge.className = `hmw-sync-status-badge is-${mode || 'synced'}`;
    badge.textContent = label || (mode === 'saving' ? '⏳ 保存中…' : mode === 'error' ? '⚠️ 要再確認' : '✅ 反映済み');
    if (mode !== 'saving' && mode !== 'error') {
      hmwSyncStatusTimer = setTimeout(() => {
        badge.className = 'hmw-sync-status-badge is-synced';
        badge.textContent = '☁️ 同期待機中';
      }, 4000);
    }
  };

  window.hmwRunUxEnhancements = runUxEnhancements;
  window.hmwEnsureSlotMetaRow = ensureSlotMetaRow;

  const DIFF_PREF_OPTIONS = ['', 'イージー', 'ノーマル', 'ハード'];
  const DIFF_PREF_META = {
    '': { label: '未指定', cls: '' },
    'イージー': { label: '🟢簡単', cls: 'is-easy' },
    'ノーマル': { label: '🔵普通', cls: 'is-normal' },
    'ハード': { label: '🔴難しい', cls: 'is-hard' }
  };

  function setSlotDiffPref(slotIdx, nextVal) {
    if (typeof requireDiscordLogin === 'function' && !requireDiscordLogin('難易度希望タグの変更')) return;
    if (typeof getActiveRun !== 'function' || typeof state === 'undefined') return;
    const run = getActiveRun(state.curT);
    if (!run) return;
    run.diffPrefs = run.diffPrefs || {};
    const normalized = DIFF_PREF_OPTIONS.includes(nextVal) ? nextVal : '';
    if (normalized) run.diffPrefs[String(slotIdx)] = normalized;
    else delete run.diffPrefs[String(slotIdx)];
    if (typeof saveToGAS === 'function') saveToGAS('raids');
    else if (typeof renderRaidBoard === 'function') renderRaidBoard();
  }

  window.cycleSlotDiffPref = function (slotIdx) {
    if (typeof getActiveRun !== 'function' || typeof state === 'undefined') return;
    const run = getActiveRun(state.curT);
    const cur = (run && run.diffPrefs && run.diffPrefs[String(slotIdx)]) || '';
    const next = DIFF_PREF_OPTIONS[(DIFF_PREF_OPTIONS.indexOf(cur) + 1) % DIFF_PREF_OPTIONS.length];
    setSlotDiffPref(slotIdx, next);
  };

  function decorateRudraDiffTags() {
    if (typeof getActiveRun !== 'function' || typeof state === 'undefined') return;
    const run = getActiveRun(state.curT);
    const prefs = (run && run.diffPrefs) || {};
    const tbody = document.getElementById('matrix-body');
    if (!tbody) return;
    const slotRows = Array.from(tbody.querySelectorAll('tr')).filter((tr) => !tr.querySelector('td[colspan]'));
    slotRows.slice(0, 10).forEach((tr, idx) => {
      const sticky = tr.querySelector('td.sticky-col');
      if (!sticky) return;
      let btn = sticky.querySelector('.hmw-diff-pref-btn');
      if (!btn) {
        btn = cloneTemplate('hmw-tpl-diff-pref-btn') || document.createElement('button');
        btn.type = 'button';
        btn.addEventListener('click', (e) => { e.stopPropagation(); window.cycleSlotDiffPref(idx); });
        ensureSlotMetaRow(sticky).appendChild(btn);
      }
      const val = prefs[String(idx)] || '';
      const meta = DIFF_PREF_META[val] || DIFF_PREF_META[''];
      btn.className = `hmw-diff-pref-btn ${meta.cls}`.trim();
      btn.textContent = meta.label;
    });
  }

  window.hmwDecorateRudraDiffTags = decorateRudraDiffTags;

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
          .concat(Array.isArray(m.subChars) ? m.subChars.flatMap((s) => [s && s.name, s && s.searchName]) : [])
          .map((v) => String(v || '').replace(/[（(][^）)]*[）)]/g, '').replace(/\s+/g, '').trim().toLowerCase())
          .filter(Boolean);
        if (candidates.includes(base)) {
          if (m.discordId) return `dc_${String(m.discordId)}`;
          if (m.id) return `mem_${String(m.id)}`;
          return `name_${String(m.name || base).trim().toLowerCase()}`;
        }
      }
    }
    return `name_${base}`;
  }

  function collectMatchedCommentKeys(actorRaw, allComments, memos) {
    const targetKey = normalizeIdentityKey(actorRaw);
    const cleanActor = extractPureActorName(actorRaw);
    const keys = new Set();
    if (actorRaw) keys.add(String(actorRaw).trim());
    if (cleanActor) keys.add(cleanActor);
    [Object.keys(allComments || {}), Object.keys(memos || {})].forEach((list) => {
      list.forEach((k) => {
        if (!k) return;
        const kNorm = normalizeIdentityKey(k);
        if (k === actorRaw || k === cleanActor || (targetKey && kNorm && targetKey === kNorm)) keys.add(k);
      });
    });
    return Array.from(keys);
  }

  window.hmwNormalizeIdentityKey = normalizeIdentityKey;
  window.hmwCollectMatchedCommentKeys = collectMatchedCommentKeys;

  function bindScheduleUxHooksOnce() {
    const origRenderAll = window.renderAll;
    if (typeof origRenderAll !== 'function' || origRenderAll.__hmwScheduleUxUnified) return false;
    const wrapped = function () {
      const res = origRenderAll.apply(this, arguments);
      runUxEnhancements();
      decorateRudraDiffTags();
      return res;
    };
    wrapped.__hmwScheduleUxUnified = true;
    window.renderAll = wrapped;
    return true;
  }

  window.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
      runUxEnhancements();
      decorateRudraDiffTags();
      let tries = 0;
      const timer = setInterval(() => {
        tries += 1;
        if (bindScheduleUxHooksOnce() || tries >= 20) clearInterval(timer);
      }, 150);
    }, 200);
  });
})();