(() => {
  'use strict';

  const STORAGE_KEY_PENDING = 'himawari_rudra_pending_rows_v1';
  const STORAGE_KEY_PROMOTED = 'himawari_rudra_promoted_spots_v1';
  const JOB_OPTIONS = ['グラ', 'テン', 'レンジ', 'アサ', 'ソサ', 'スピ', 'クレ', 'チャン', 'ファイター'];
  const GROUP_OPTIONS = [
    { key: 'aka', label: '紅組' },
    { key: 'shiro', label: '白組' },
    { key: 'niji', label: '虹組' },
  ];
  const SCHEDULE_OPTIONS = ['', '〇19:00〜', '〇20:00〜', '〇21:00〜', '〇22:00〜', '△遅れ可', '×無理'];

  const state = {
    activeContext: null,
    pendingByRun: loadJson(STORAGE_KEY_PENDING, {}),
    promotedHistory: loadJson(STORAGE_KEY_PROMOTED, {}),
    isRendering: false,
  };

  let pendingRenderQueued = false;
  let hookRetryCount = 0;
  let hookRetryTimer = null;

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function saveJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (_) {}
  }

  function persistPendingRowsLocal(pendingByRun) {
    state.pendingByRun = pendingByRun || {};
    saveJson(STORAGE_KEY_PENDING, state.pendingByRun);
  }

  function schedulePendingRowsRender() {
    if (pendingRenderQueued) return;
    pendingRenderQueued = true;
    const flush = () => {
      pendingRenderQueued = false;
      renderPendingRows();
    };
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(flush);
    } else {
      setTimeout(flush, 0);
    }
  }

  function getRunKey(groupKey, runIndex) {
    return `${groupKey || 'aka'}:${Number(runIndex) || 0}`;
  }

  function getAppState() {
    if (typeof window !== 'undefined') {
      if (window.hmwAppState && window.hmwAppState.raids) return window.hmwAppState;
      if (window.state && window.state.raids) return window.state;
    }
    return null;
  }

  function rerenderBoardOnly() {
    if (typeof window.renderAll === 'function') {
      state.isRendering = true;
      try { window.renderAll(); } finally { state.isRendering = false; }
    }
    schedulePendingRowsRender();
  }

  const adapter = {
    getMembers() {
      if (typeof window.getMembers === 'function') return window.getMembers();
      if (Array.isArray(window.MEMBERS)) return window.MEMBERS;
      const appState = getAppState();
      return appState && Array.isArray(appState.members) ? appState.members : [];
    },
    assignSlot(ctx, entry) {
      if (typeof window.assignRudraSlot === 'function') {
        return window.assignRudraSlot(ctx, entry);
      }
      return false;
    },
    upsertMemberToRoster(memberPatch) {
      if (typeof window.upsertMember === 'function') {
        return window.upsertMember(memberPatch);
      }
      return null;
    },
    applyScheduleEntry(ctx, scheduleVal, dayIndex) {
      if (typeof window.applyRudraScheduleEntry === 'function') {
        return window.applyRudraScheduleEntry(ctx, scheduleVal, dayIndex);
      }
      return false;
    },
    async triggerSyncAndRender(section = 'members', options = {}) {
      let result;
      if (typeof window.saveToGAS === 'function') {
        try {
          result = await window.saveToGAS(section);
        } catch (error) {
          result = { ok: false, error: error && error.message ? error.message : String(error) };
        }
      } else {
        result = { ok: false, error: 'saveToGAS is unavailable' };
      }

      const succeeded = Boolean(result && (result.ok === true || result.skipped));
      const callback = succeeded ? options.onSyncSuccess : options.onSyncFailure;
      if (typeof callback === 'function') callback(result);

      rerenderBoardOnly();
      return result;
    },
  };

  function getRunObject(groupKey, runIndex) {
    const appState = getAppState();
    const td = appState && appState.raids && appState.raids[groupKey];
    if (!td || !Array.isArray(td.runs)) return null;
    return td.runs[Number(runIndex) || 0] || td.runs[0] || null;
  }

  function getPendingRows(groupKey, runIndex) {
    const run = getRunObject(groupKey, runIndex);
    if (run && Array.isArray(run.pendingRows)) return run.pendingRows;
    const key = getRunKey(groupKey, runIndex);
    return Array.isArray(state.pendingByRun[key]) ? state.pendingByRun[key] : [];
  }

  function addPendingMember(groupKey, runIndex, member) {
    const key = getRunKey(groupKey, runIndex);
    const list = getPendingRows(groupKey, runIndex);
    const id = member.id || `tmp_${Date.now()}`;
    if (list.some((row) => row.id === id || (member.name && row.name === member.name))) {
      return list;
    }
    const newRow = {
      id,
      name: member.name || '',
      job: member.job || 'グラ',
      group: member.group || groupKey || 'aka',
      initialSchedule: member.initialSchedule || '',
      isGuest: Boolean(member.isGuest),
      guestId: member.guestId || null,
      discordId: member.discordId || null,
      createdAt: Date.now(),
    };
    const next = [...list, newRow];
    const run = getRunObject(groupKey, runIndex);
    if (run) run.pendingRows = next;
    state.pendingByRun[key] = next;
    persistPendingRowsLocal(state.pendingByRun);
    if (typeof window.hmwEnqueueRaidPatch === 'function') {
      window.hmwEnqueueRaidPatch({ op: 'addPending', teamKey: groupKey, runIdx: Number(runIndex) || 0, row: newRow });
      if (typeof window.hmwFlushRaidPatches === 'function') void window.hmwFlushRaidPatches();
    }
    return next;
  }

  function removePendingMember(groupKey, runIndex, pendingId) {
    const key = getRunKey(groupKey, runIndex);
    const next = getPendingRows(groupKey, runIndex).filter((row) => String(row.id) !== String(pendingId));
    const run = getRunObject(groupKey, runIndex);
    if (run) run.pendingRows = next;
    state.pendingByRun[key] = next;
    persistPendingRowsLocal(state.pendingByRun);
    if (typeof window.hmwEnqueueRaidPatch === 'function') {
      window.hmwEnqueueRaidPatch({ op: 'removePending', teamKey: groupKey, runIdx: Number(runIndex) || 0, pendingId: String(pendingId) });
      if (typeof window.hmwFlushRaidPatches === 'function') void window.hmwFlushRaidPatches();
    }
  }

  function promotePendingToSlot(groupKey, runIndex, pendingId, targetSlotCtx, dayIndex) {
    const target = getPendingRows(groupKey, runIndex).find((row) => String(row.id) === String(pendingId));
    if (!target) return false;
    const ok = adapter.assignSlot(targetSlotCtx, target);
    if (!ok) return false;
    if (target.initialSchedule) {
      adapter.applyScheduleEntry(targetSlotCtx, target.initialSchedule, dayIndex);
    }
    removePendingMember(groupKey, runIndex, pendingId);
    rerenderBoardOnly();
    return true;
  }

  async function promoteGuestToRoster(guest, options = {}) {
    const members = adapter.getMembers();
    const normalizedName = normalizeNameKey(guest.name);
    const existing = members.find((m) => {
      if (guest.discordId && m.discordId && String(m.discordId) === String(guest.discordId)) {
        return true;
      }
      return normalizedName && normalizeNameKey(m.name) === normalizedName;
    });

    const targetGroup = options.group || guest.group || 'aka';
    const targetJob = options.job || guest.job || '';

    const merged = existing
      ? {
          ...existing,
          group: existing.group || targetGroup,
          job: existing.job || targetJob,
          promotedFromGuestIds: Array.from(
            new Set([...(existing.promotedFromGuestIds || []), guest.id].filter(Boolean))
          ),
        }
      : {
          id: `mem_${Date.now()}`,
          name: guest.name,
          group: targetGroup,
          job: targetJob,
          discordId: guest.discordId || null,
          promotedFromGuestIds: [guest.id].filter(Boolean),
        };

    const savedMember = adapter.upsertMemberToRoster(merged);
    if (!savedMember) return null;

    const previousHistory = guest.id ? state.promotedHistory[guest.id] : undefined;
    if (guest.id) {
      state.promotedHistory[guest.id] = {
        memberId: savedMember.id || merged.id,
        mergedIntoExisting: Boolean(existing),
        promotedAt: new Date().toISOString(),
      };
      saveJson(STORAGE_KEY_PROMOTED, state.promotedHistory);
    }

    const rollbackPromotion = () => {
      if (!guest.id) return;
      if (previousHistory) state.promotedHistory[guest.id] = previousHistory;
      else delete state.promotedHistory[guest.id];
      saveJson(STORAGE_KEY_PROMOTED, state.promotedHistory);
    };
    const syncResult = await adapter.triggerSyncAndRender('members', {
      onSyncFailure: result => {
        rollbackPromotion();
        if (typeof options.onSyncFailure === 'function') options.onSyncFailure(result);
      },
    });
    if (!syncResult || (syncResult.ok !== true && !syncResult.skipped)) return null;
    return merged;
  }

  function renderPendingRows() {
    const tables = document.querySelectorAll('#rudra table');
    tables.forEach((table) => {
      const tbody = table.querySelector('tbody.rudra-pending-group');
      if (!tbody) return;
      const groupKey = tbody.dataset.group || 'aka';
      const runIndex = Number(tbody.dataset.runIndex || 0);
      const colCount = Math.max(1, table.querySelectorAll('thead th').length || 1);
      const rows = getPendingRows(groupKey, runIndex);

      tbody.innerHTML = '';
      rows.forEach((row) => {
        const tr = document.createElement('tr');
        const tdMain = document.createElement('td');
        tdMain.colSpan = colCount;

        const label = document.createElement('span');
        label.textContent = `${row.name || '(名称未設定)'}${row.job ? ` (${row.job})` : ''}`;

        const badge = document.createElement('span');
        badge.className = 'rudra-pending-badge';
        badge.textContent = row.isGuest ? '助っ人・予定のみ' : '予定のみ';

        const schedBadge = document.createElement('span');
        schedBadge.className = 'rudra-pending-badge';
        schedBadge.textContent = row.initialSchedule ? `初期:${row.initialSchedule}` : '初期:未記入';

        const history = row.guestId ? state.promotedHistory[row.guestId] : null;
        const histBadge = document.createElement('span');
        if (history) {
          histBadge.className = 'rudra-pending-badge';
          histBadge.textContent = history.mergedIntoExisting ? '統合済' : '昇格済';
        }

        const btnToSlot = document.createElement('button');
        btnToSlot.type = 'button';
        btnToSlot.className = 'rudra-inline-btn';
        btnToSlot.textContent = '空き枠へ移動';
        btnToSlot.addEventListener('click', () => {
          const emptySlot = table.querySelector('.rudra-slot-empty');
          if (!emptySlot) return;
          promotePendingToSlot(groupKey, runIndex, row.id, {
            groupKey,
            runIndex,
            ptIndex: Number(emptySlot.dataset.ptIndex || 0),
            slotIndex: Number(emptySlot.dataset.slotIndex || 0),
          });
        });

        tdMain.append(label, badge, schedBadge);
        if (history) tdMain.appendChild(histBadge);
        if (row.initialSchedule) {
          const daySelect = document.createElement('select');
          daySelect.className = 'rudra-inline-select';
          daySelect.innerHTML = [
            '<option value="-1">次の有効日</option>',
            ...Array.from({ length: 7 }, (_, dIdx) => `<option value="${dIdx}">${dIdx + 1}日目</option>`),
          ].join('');

          const btnApplySched = document.createElement('button');
          btnApplySched.type = 'button';
          btnApplySched.className = 'rudra-inline-btn';
          btnApplySched.textContent = '予定へ反映';
          btnApplySched.addEventListener('click', () => {
            const pickedDay = Number(daySelect.value);
            const ctx = { groupKey, runIndex, slotIndex: 0 };
            if (adapter.applyScheduleEntry(ctx, row.initialSchedule, pickedDay >= 0 ? pickedDay : undefined)) {
              rerenderBoardOnly();
            }
          });
          tdMain.append(daySelect, btnApplySched);
        }
        tdMain.appendChild(btnToSlot);
        const btnDelPending = document.createElement('button');
        btnDelPending.type = 'button';
        btnDelPending.className = 'rudra-inline-btn';
        btnDelPending.textContent = '削除';
        btnDelPending.addEventListener('click', () => {
          if (typeof window.requireDiscordLogin === 'function' && !window.requireDiscordLogin('仮登録の削除')) return;
          if (!confirm(`仮登録「${row.name}」を削除しますか？`)) return;
          removePendingMember(groupKey, runIndex, row.id);
          rerenderBoardOnly();
        });
        tdMain.appendChild(btnDelPending);

        if (row.isGuest) {
          const btnPromote = document.createElement('button');
          btnPromote.type = 'button';
          btnPromote.className = 'rudra-inline-btn';
          btnPromote.textContent = '固定へ昇格';
          btnPromote.addEventListener('click', async () => {
            const guestId = row.guestId || row.id;
            const rollbackRow = () => {
              row.guestId = guestId;
              row.isGuest = true;
              persistPendingRowsLocal(state.pendingByRun);
              schedulePendingRowsRender();
            };
            const promotion = promoteGuestToRoster(
              { ...row, id: guestId },
              {
                group: row.group || groupKey,
                job: row.job,
                onSyncFailure: rollbackRow,
              }
            );
            row.guestId = guestId;
            row.isGuest = false;
            persistPendingRowsLocal(state.pendingByRun);
            schedulePendingRowsRender();
            const promotedMember = await promotion;
            if (!promotedMember) rollbackRow();
          });
          tdMain.appendChild(btnPromote);
        }

        tr.appendChild(tdMain);
        tbody.appendChild(tr);
      });
    });
  }

  function closeSheet() {
    document.querySelectorAll('.rudra-sheet-backdrop').forEach((el) => el.remove());
    if (typeof window.clearRudraEditingSlot === 'function') {
      try { window.clearRudraEditingSlot(); } catch (_) {}
    }
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getGroupLabel(key) {
    const map = { aka: '紅組', shiro: '白組', niji: '虹組', none: '未所属', nohelp: '助っ人枠なし' };
    return map[key] || key || '';
  }

  function getMemberMetaText(member) {
    if (!member) return '';
    const parts = [];
    const job = member.mainJob || member.job || '';
    const group = member.groupLabel || getGroupLabel(member.mainTeam || member.group || '');
    const cp = member.cp ?? member.combatPower ?? member.power;
    if (member.isSub && member.parentName) parts.push(`サブ(${member.parentName})`);
    if (job) parts.push(`職:${job}`);
    if (group) parts.push(`組:${group}`);
    if (cp !== undefined && cp !== null && String(cp).trim() !== '') {
      parts.push(`CP:${cp}`);
    }
    return parts.join(' / ');
  }

  function stripDecorations(raw) {
    return String(raw || '')
      .replace(/[（(][^）)]*[）)]/g, '')
      .replace(/★自分|自分|×/g, '')
      .replace(/\s+/g, '')
      .trim()
      .toLowerCase();
  }

  function normalizeNameKey(name) {
    return stripDecorations(name);
  }

  function getOwnerKeySafe(raw) {
    if (typeof window.getOwnerKeyFromSlot === 'function') {
      const k = window.getOwnerKeyFromSlot(raw);
      if (k) return String(k);
    }
    const clean = stripDecorations(raw);
    return clean ? `name_${clean}` : '';
  }

  function normalizeTimeSlot(val) {
    const raw = String(val || '').trim();
    if (!raw) return '';
    const m = raw.match(/(\d{1,2}:\d{2})/);
    if (!m) return raw.replace(/^[〇○△×\s]+/, '').replace(/[〜~]+$/, '');
    const [hh, mm] = m[1].split(':');
    return `${Number(hh)}:${mm}`;
  }

  function extractTargetTimeSlot(ctx) {
    const targetGroup = ctx.groupKey || 'aka';
    const targetRun = Number(ctx.runIndex || 0);
    const targetPt = Number(ctx.ptIndex || 0);
    const targetSlot = Number(ctx.slotIndex || 0);

    const candidates = [
      ctx.timeSlot,
      ctx.time,
      ctx.startTime,
      document.querySelector(
        `#rudra [data-group="${targetGroup}"][data-run-index="${targetRun}"][data-pt-index="${targetPt}"][data-slot-index="${targetSlot}"]`
      )?.dataset?.timeSlot,
    ];
    for (const c of candidates) {
      const n = normalizeTimeSlot(c);
      if (n) return n;
    }

    const table = document.querySelector(`#rudra table[data-group="${targetGroup}"][data-run-index="${targetRun}"]`) || document.querySelector('#rudra table');
    if (table) {
      const headerTimes = Array.from(table.querySelectorAll('thead th, [data-time-slot], .rudra-time-slot'))
        .map((el) => normalizeTimeSlot(el.dataset?.timeSlot || el.textContent || ''))
        .filter((t) => /^\d{1,2}:\d{2}$/.test(t));
      if (headerTimes.length === 1) return headerTimes[0];
    }
    return '';
  }

  function getRaidSlotsSnapshot() {
    const appState = getAppState();
    if (!appState || !appState.raids) return null;
    const rows = [];
    Object.entries(appState.raids).forEach(([groupKey, td]) => {
      const runs = Array.isArray(td?.runs) ? td.runs : [];
      runs.forEach((run, runIndex) => {
        const slots = Array.isArray(run?.slots) ? run.slots : [];
        slots.forEach((rawName, slotIndex) => {
          const cleanName = stripDecorations(rawName);
          if (!cleanName) return;
          const ptIndex = Math.floor(slotIndex / 5);
          const slotInPt = (slotIndex % 5) + 1;
          const slotSched = run?.schedule?.[slotIndex];
          const times = Array.isArray(slotSched)
            ? slotSched.map(normalizeTimeSlot).filter(Boolean)
            : (slotSched && typeof slotSched === 'object'
                ? Object.values(slotSched).map(normalizeTimeSlot).filter(Boolean)
                : [normalizeTimeSlot(slotSched)].filter(Boolean));
          rows.push({
            groupKey,
            runIndex,
            ptIndex,
            slotIndex,
            slotInPt,
            rawName: String(rawName || '').trim(),
            name: cleanName,
            ownerKey: getOwnerKeySafe(rawName),
            times,
          });
        });
      });
    });
    return rows;
  }

  function collectDomAssignedNamesForRun(ctx) {
    const tbody = document.getElementById('matrix-body');
    if (!tbody) return [];
    const targetGroup = ctx.groupKey || 'aka';
    const targetRun = Number(ctx.runIndex || 0);
    const names = [];

    const slotRows = Array.from(tbody.querySelectorAll('tr')).filter((tr) => {
      const firstCell = tr.querySelector('td');
      return firstCell && !firstCell.hasAttribute('colspan') && !tr.querySelector('.srv-badge');
    });

    slotRows.forEach((tr) => {
      if (tr.classList.contains('rudra-slot-empty') || tr.hasAttribute('data-rudra-empty-slot')) return;
      if (tr.dataset.group && tr.dataset.group !== targetGroup) return;
      if (tr.dataset.runIndex !== undefined && Number(tr.dataset.runIndex) !== targetRun) return;
      const sticky = tr.querySelector('td.sticky-col') || tr.querySelector('td');
      if (!sticky) return;
      const strong = sticky.querySelector('strong');
      const rawTxt = (strong ? strong.textContent : sticky.textContent || '').trim();
      if (!rawTxt || rawTxt.includes('空き枠')) return;
      const firstLine = rawTxt.split('\n')[0].trim();
      if (firstLine) names.push(firstLine);
    });
    return names;
  }

  function collectOtherScheduleAssignments(ctx, candidateName) {
    const targetGroup = ctx.groupKey || 'aka';
    const targetRun = Number(ctx.runIndex || 0);
    const targetSlot = Number(ctx.slotIndex || 0);
    const targetTime = extractTargetTimeSlot(ctx);
    const candKey = normalizeNameKey(candidateName);
    const candOwner = getOwnerKeySafe(candidateName);
    const assignments = [];

    if (!candKey && !candOwner) return assignments;

    const snapshot = getRaidSlotsSnapshot();
    if (snapshot) {
      snapshot.forEach((entry) => {
        const matched =
          (candOwner && entry.ownerKey && entry.ownerKey === candOwner) ||
          (candKey && entry.name === candKey);
        if (!matched) return;
        const isSameSlot =
          entry.groupKey === targetGroup &&
          entry.runIndex === targetRun &&
          entry.slotIndex === targetSlot;
        if (isSameSlot) return;

        const matchedTimes = entry.times.filter((t) => !targetTime || t === targetTime);
        if (targetTime && entry.times.length > 0 && matchedTimes.length === 0) return;

        const gLabel = getGroupLabel(entry.groupKey);
        const timeSuffix = matchedTimes.length ? ` ${matchedTimes[0]}〜` : '';
        const loc = (entry.groupKey === targetGroup && entry.runIndex === targetRun)
          ? `PT${entry.ptIndex + 1}/枠${entry.slotIndex + 1}${timeSuffix}`
          : `${gLabel}・第${entry.runIndex + 1}回/PT${entry.ptIndex + 1}/枠${entry.slotIndex + 1}${timeSuffix}`;
        assignments.push(loc);
      });
    }

    Object.entries(state.pendingByRun || {}).forEach(([runKey, rows]) => {
      if (!Array.isArray(rows)) return;
      const [rkGroup, rkRunRaw] = String(runKey).split(':');
      const rkRun = Number(rkRunRaw || 0);
      rows.forEach((row) => {
        if (!row) return;
        const rowKey = normalizeNameKey(row.name);
        const rowOwner = getOwnerKeySafe(row.name);
        const matched =
          (candOwner && rowOwner && rowOwner === candOwner) ||
          (candKey && rowKey && rowKey === candKey);
        if (!matched) return;
        const rowTime = normalizeTimeSlot(row.initialSchedule || '');
        if (targetTime && rowTime && rowTime !== targetTime) return;
        const gLabel = getGroupLabel(rkGroup || targetGroup);
        const sched = row.initialSchedule ? `(${row.initialSchedule})` : '(仮登録)';
        assignments.push(`${gLabel}・第${rkRun + 1}回/仮登録${sched}`);
      });
    });

    return Array.from(new Set(assignments));
  }

  function findSlotDuplicateWarning(ctx, candidateName, candidateMember) {
    const targetGroup = ctx.groupKey || 'aka';
    const targetRun = Number(ctx.runIndex || 0);
    const targetPt = Number(ctx.ptIndex || 0);
    const targetSlot = Number(ctx.slotIndex || 0);
    const candKey = normalizeNameKey(candidateName);
    const candOwner = candidateMember
      ? getOwnerKeySafe(candidateMember.name)
      : getOwnerKeySafe(candidateName);
    const candIds = new Set();
    if (candidateMember) {
      if (candidateMember.discordId) candIds.add(`dc_${String(candidateMember.discordId)}`);
      if (candidateMember.id) candIds.add(`mem_${String(candidateMember.id)}`);
    }

    const warnings = [];
    const seenMemberLocations = [];
    let targetSlotOccupiedBy = '';

    const snapshot = getRaidSlotsSnapshot();
    if (snapshot) {
      snapshot.forEach((entry) => {
        if (entry.groupKey === targetGroup && entry.runIndex === targetRun && entry.slotIndex === targetSlot) {
          targetSlotOccupiedBy = entry.rawName || '別メンバー';
        }
        if (
          entry.groupKey === targetGroup &&
          entry.runIndex === targetRun &&
          entry.slotIndex !== targetSlot
        ) {
          const matched =
            (candOwner && entry.ownerKey && entry.ownerKey === candOwner) ||
            (candIds.size > 0 && entry.ownerKey && candIds.has(entry.ownerKey)) ||
            (candKey && entry.name === candKey);
          if (matched) {
            seenMemberLocations.push(`PT${entry.ptIndex + 1}/枠${entry.slotIndex + 1}`);
          }
        }
      });
    }

    if (targetSlotOccupiedBy) {
      warnings.push(`この枠（PT${targetPt + 1}/枠${targetSlot + 1}）は「${targetSlotOccupiedBy}」が占有中です。`);
    }
    if (seenMemberLocations.length > 0) {
      warnings.push(`「${candidateName}」は既に ${seenMemberLocations.join('、')} に割り当て済みです。`);
    }
    return warnings;
  }

  function getMemberIdentitySet(member) {
    const keys = new Set();
    if (!member) return keys;
    if (member.discordId) keys.add(`dc_${String(member.discordId)}`);
    if (member.id) keys.add(`id_${String(member.id)}`);
    if (member.parentId) keys.add(`id_${String(member.parentId)}`);
    if (member.parentName) {
      const pClean = normalizeNameKey(member.parentName);
      if (pClean) keys.add(`name_${pClean}`);
      const pOwner = getOwnerKeySafe(member.parentName);
      if (pOwner) keys.add(pOwner);
    }
    const owner = getOwnerKeySafe(member.name);
    if (owner) keys.add(owner);
    const names = [
      member.name,
      member.searchName,
      ...(Array.isArray(member.subChars)
        ? member.subChars.flatMap((s) => [s && s.name, s && s.searchName])
        : []),
    ];
    names.forEach((n) => {
      const clean = normalizeNameKey(n);
      if (clean) keys.add(`name_${clean}`);
      const subOwner = getOwnerKeySafe(n);
      if (subOwner) keys.add(subOwner);
    });
    return keys;
  }

  function collectRunAssignedKeys(ctx) {
    const keys = new Set();
    const nameMap = new Map();
    adapter.getMembers().forEach((m) => {
      const set = getMemberIdentitySet(m);
      set.forEach((k) => {
        if (k.startsWith('name_') || k.startsWith('dc_') || k.startsWith('mem_')) {
          nameMap.set(k, set);
        }
      });
    });

    const addName = (raw) => {
      const clean = normalizeNameKey(raw);
      if (!clean) return;
      const nk = `name_${clean}`;
      const owner = getOwnerKeySafe(raw);
      keys.add(nk);
      if (owner) keys.add(owner);
      [nk, owner].forEach((lookup) => {
        if (!lookup) return;
        const related = nameMap.get(lookup);
        if (related) related.forEach((k) => keys.add(k));
      });
    };

    const targetGroup = ctx.groupKey || 'aka';
    const targetRun = Number(ctx.runIndex || 0);
    (getRaidSlotsSnapshot() || []).forEach((entry) => {
      if (entry.groupKey === targetGroup && entry.runIndex === targetRun) {
        addName(entry.rawName || entry.name);
      }
    });
    collectDomAssignedNamesForRun(ctx).forEach(addName);
    document.querySelectorAll('#base-inputs input, #base-inputs select').forEach((el) => {
      if (el && el.value) addName(el.value);
    });
    getPendingRows(targetGroup, targetRun).forEach((r) => addName(r.name));
    return keys;
  }

  function openDirectAddSheet(ctx) {
    closeSheet();
    const members = adapter.getMembers();
    const curGroup = ctx.groupKey || 'aka';

    const backdrop = document.createElement('div');
    backdrop.className = 'rudra-sheet-backdrop';
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeSheet();
    });

    const expandedMembers = [];
    members.forEach((m) => {
      if (!m || !m.name) return;
      expandedMembers.push({ ...m, isSub: false });
      (Array.isArray(m.subChars) ? m.subChars : []).forEach((s, sIdx) => {
        if (!s || !s.name) return;
        expandedMembers.push({
          id: `sub_${m.id || m.name}_${sIdx}`,
          name: s.name,
          job: s.job || '',
          mainJob: s.job || '',
          mainTeam: s.team || m.mainTeam || '',
          group: s.team || m.mainTeam || '',
          cp: s.cp ?? '',
          discordId: m.discordId || '',
          parentId: m.id || '',
          parentName: m.name || '',
          isSub: true,
        });
      });
    });

    const sortedMembers = expandedMembers.sort((a, b) => {
      const rankA = (a.mainTeam || a.group) === curGroup ? 0 : 1;
      const rankB = (b.mainTeam || b.group) === curGroup ? 0 : 1;
      if (rankA !== rankB) return rankA - rankB;
      if (Boolean(a.isSub) !== Boolean(b.isSub)) return a.isSub ? 1 : -1;
      return String(a.name || '').localeCompare(String(b.name || ''), 'ja');
    });

    const sheet = document.createElement('div');
    sheet.className = 'rudra-sheet';
    sheet.innerHTML = `
      <h3>枠へ直接追加（PT${(ctx.ptIndex || 0) + 1} / 枠${(ctx.slotIndex || 0) + 1}）</h3>
      <div class="rudra-sheet-field">
        <label>追加方法</label>
        <div class="rudra-mode-radios" role="radiogroup" aria-label="追加方法">
          <label><input type="radio" name="rudraDirectMode" value="roster" checked /> 名簿から選択</label>
          <label><input type="radio" name="rudraDirectMode" value="guest" /> 助っ人として追加</label>
          <label><input type="radio" name="rudraDirectMode" value="pending" /> 予定のみ（仮登録）</label>
        </div>
        <select data-field="mode" hidden>
          <option value="roster" selected>名簿から選択</option>
          <option value="guest">助っ人として追加</option>
          <option value="pending">予定のみ（仮登録）行に追加</option>
        </select>
      </div>
      <div data-area="roster" class="rudra-sheet-field">
        <label>メンバー検索（タップで選択）</label>
        <input type="text" data-field="memberSearch" placeholder="名前・職・組・CPで絞り込み" autocomplete="off" />
        <label class="rudra-sheet-check">
          <input type="checkbox" data-field="hideAssigned" checked />
          配置済み・予定ありを除外
        </label>
        <div class="rudra-sheet-meta" data-role="rosterCount">候補: ${sortedMembers.length}件</div>
        <div class="rudra-roster-list" data-role="rosterList" role="listbox" aria-label="メンバー候補"></div>
        <div class="rudra-sheet-meta" data-role="memberPreview">未選択</div>
      </div>
      <div data-area="guest" class="rudra-sheet-field" style="display:none;">
        <label>名前</label>
        <input type="text" data-field="guestName" placeholder="例：ヒマワリ助っ人" />
        <div class="rudra-sheet-row">
          <div>
            <label>職</label>
            <select data-field="guestJob">
              ${JOB_OPTIONS.map((j) => `<option value="${j}">${j}</option>`).join('')}
            </select>
          </div>
          <div>
            <label>引き継ぎ組</label>
            <select data-field="guestGroup">
              ${GROUP_OPTIONS.map((g) => `<option value="${g.key}" ${g.key === ctx.groupKey ? 'selected' : ''}>${g.label}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="rudra-sheet-field" data-area="pendingSched" style="display:none;">
          <label>初期予定（任意）</label>
          <select data-field="initialSchedule">
            ${SCHEDULE_OPTIONS.map((s) => `<option value="${s}">${s || '・未記入'}</option>`).join('')}
          </select>
        </div>
        <label class="rudra-sheet-check" data-area="promoteRow">
          <input type="checkbox" data-field="promoteNow" checked />
          固定メンバー名簿にも昇格（重複時は統合）
        </label>
      </div>
      <div class="rudra-sheet-reason" data-role="submitReason" aria-live="polite"></div>
      <div class="rudra-sheet-actions">
        <button type="button" data-action="cancel">キャンセル</button>
        <button type="button" data-action="submit" disabled>追加</button>
      </div>
    `;

    const modeSelect = sheet.querySelector('[data-field="mode"]');
    const modeRadios = Array.from(sheet.querySelectorAll('input[name="rudraDirectMode"]'));
    const rosterArea = sheet.querySelector('[data-area="roster"]');
    const guestArea = sheet.querySelector('[data-area="guest"]');
    const pendingSchedArea = sheet.querySelector('[data-area="pendingSched"]');
    const promoteRowArea = sheet.querySelector('[data-area="promoteRow"]');
    const searchInput = sheet.querySelector('[data-field="memberSearch"]');
    const hideAssignedInput = sheet.querySelector('[data-field="hideAssigned"]');
    const rosterListEl = sheet.querySelector('[data-role="rosterList"]');
    const rosterCountEl = sheet.querySelector('[data-role="rosterCount"]');
    const memberPreviewEl = sheet.querySelector('[data-role="memberPreview"]');
    const guestNameInput = sheet.querySelector('[data-field="guestName"]');
    const submitBtn = sheet.querySelector('[data-action="submit"]');
    const reasonEl = sheet.querySelector('[data-role="submitReason"]');

    let selectedMemberId = '';
    const assignedKeys = collectRunAssignedKeys(ctx);

    function isAlreadyAssigned(member) {
      const keys = getMemberIdentitySet(member);
      for (const k of keys) {
        if (assignedKeys.has(k)) return true;
      }
      const name = String(member?.name || '').trim();
      if (!name) return false;
      const dupWarns = findSlotDuplicateWarning(ctx, name, member);
      if (dupWarns.some((w) => w.includes('割り当て済み'))) return true;
      const norm = normalizeNameKey(name);
      return Object.values(state.pendingByRun || {}).some(
        (rows) => Array.isArray(rows) && rows.some((r) => normalizeNameKey(r?.name) === norm)
      );
    }

    function renderRosterList() {
      const q = searchInput.value.trim().toLowerCase();
      const hideAssigned = Boolean(hideAssignedInput?.checked);
      const filtered = sortedMembers.filter((m) => {
        if (hideAssigned && isAlreadyAssigned(m)) return false;
        if (!q) return true;
        const job = m.mainJob || m.job || '';
        const group = m.groupLabel || getGroupLabel(m.mainTeam || m.group || '');
        const cp = m.cp ?? m.combatPower ?? m.power ?? '';
        const hay = `${m.name || ''} ${job} ${group} ${cp}`.toLowerCase();
        return hay.includes(q);
      });

      rosterCountEl.textContent = (q || hideAssigned)
        ? `候補: ${filtered.length} / ${sortedMembers.length}件`
        : `候補: ${sortedMembers.length}件`;

      if (selectedMemberId && !filtered.some((m) => String(m.id || m.name) === selectedMemberId)) {
        selectedMemberId = '';
      }

      if (!filtered.length) {
        rosterListEl.innerHTML = '<div class="rudra-roster-empty">該当するメンバーが見つかりません</div>';
        return;
      }

      rosterListEl.innerHTML = filtered.map((m) => {
        const val = String(m.id || m.name);
        const isSelected = val === selectedMemberId;
        const meta = getMemberMetaText(m);
        const dupWarns = findSlotDuplicateWarning(ctx, m.name, m);
        const isDup = dupWarns.length > 0;
        const sameTeam = (m.mainTeam || m.group) === curGroup;
        const tagHtml = isDup
          ? '<span class="rudra-roster-tag is-dup">配置済/重複</span>'
          : (sameTeam ? '<span class="rudra-roster-tag is-team">同組</span>' : '');

        return `<button type="button" class="rudra-roster-card ${isSelected ? 'is-selected' : ''}" data-member-val="${escapeHtml(val)}" role="option" aria-selected="${isSelected}">
          <span class="rudra-roster-card-main">
            <span class="rudra-roster-card-name">${escapeHtml(m.name)}</span>
            <span class="rudra-roster-card-meta">${escapeHtml(meta || '詳細なし')}</span>
          </span>
          ${tagHtml}
        </button>`;
      }).join('');

      rosterListEl.querySelectorAll('.rudra-roster-card').forEach((card) => {
        card.addEventListener('click', () => {
          selectedMemberId = card.dataset.memberVal || '';
          renderRosterList();
          updateValidation();
        });
      });
    }

    function updateValidation() {
      const mode = modeSelect.value;
      let blockingReason = '';
      let warnings = [];
      let scheduleNotices = [];
      const hideAssigned = Boolean(hideAssignedInput?.checked);

      if (mode === 'roster') {
        const found = sortedMembers.find((m) => String(m.id || m.name) === selectedMemberId);
        if (!selectedMemberId || !found) {
          blockingReason = '一覧からメンバーをタップして選択してください。';
          memberPreviewEl.textContent = '未選択';
        } else {
          const meta = getMemberMetaText(found);
          memberPreviewEl.textContent = `${found.name}${meta ? ` / ${meta}` : ''}`;
          warnings = findSlotDuplicateWarning(ctx, found.name, found);
          const otherAssigns = collectOtherScheduleAssignments(ctx, found.name);
          if (otherAssigns.length > 0) {
            scheduleNotices.push(`「${found.name}」は同じ時間帯の他の予定（${otherAssigns.join('、')}）に組み込まれています。`);
          }
        }
      } else {
        const name = guestNameInput.value.trim();
        if (!name) {
          blockingReason =
            mode === 'pending'
              ? '仮登録する名前を入力してください。'
              : '助っ人の名前を入力してください。';
        } else {
          if (mode === 'guest') {
            warnings = findSlotDuplicateWarning(ctx, name);
          }
          const otherAssigns = collectOtherScheduleAssignments(ctx, name);
          if (otherAssigns.length > 0) {
            scheduleNotices.push(`「${name}」は同じ時間帯の他の予定（${otherAssigns.join('、')}）に組み込まれています。`);
          }
        }
      }

      const allowDuplicateWhenShown = mode === 'roster' && !hideAssigned;
      const effectiveWarnings = allowDuplicateWhenShown ? [] : warnings;
      const shouldBlock = Boolean(blockingReason) || effectiveWarnings.length > 0;
      submitBtn.disabled = shouldBlock;
      submitBtn.setAttribute('aria-disabled', String(shouldBlock));

      const lines = [];
      if (blockingReason) lines.push(blockingReason);
      effectiveWarnings.forEach((w) => lines.push(`⚠ ${w}`));
      scheduleNotices.forEach((n) => lines.push(`⚠ 注意：${n}`));
      reasonEl.textContent = lines.join(' / ');
      reasonEl.dataset.state = blockingReason ? 'error' : (effectiveWarnings.length || scheduleNotices.length) ? 'warn' : '';
    }

    function applyMode(mode) {
      modeSelect.value = mode;
      modeRadios.forEach((r) => {
        r.checked = r.value === mode;
      });
      rosterArea.style.display = mode === 'roster' ? '' : 'none';
      guestArea.style.display = mode === 'guest' || mode === 'pending' ? '' : 'none';
      pendingSchedArea.style.display = mode === 'pending' ? '' : 'none';
      promoteRowArea.style.display = mode === 'guest' ? 'flex' : 'none';
      updateValidation();
    }

    searchInput.addEventListener('input', () => {
      renderRosterList();
      updateValidation();
    });
    if (hideAssignedInput) {
      hideAssignedInput.addEventListener('change', () => {
        renderRosterList();
        updateValidation();
      });
    }

    guestNameInput.addEventListener('input', updateValidation);
    modeRadios.forEach((radio) => {
      radio.addEventListener('change', () => {
        if (radio.checked) applyMode(radio.value);
      });
    });

    renderRosterList();
    applyMode('roster');

    sheet.querySelector('[data-action="cancel"]').addEventListener('click', closeSheet);
    submitBtn.addEventListener('click', () => {
      updateValidation();
      if (submitBtn.disabled) return;

      const mode = modeSelect.value;
      if (mode === 'roster') {
        const found = sortedMembers.find((m) => String(m.id || m.name) === selectedMemberId);
        if (!found) return;
        const otherAssigns = collectOtherScheduleAssignments(ctx, found.name);
        if (otherAssigns.length > 0) {
          const ok = confirm(
            `⚠️ 「${found.name}」は同じ時間帯の他の予定（${otherAssigns.join('、')}）に組み込まれています。\nこのままこの枠に追加しますか？`
          );
          if (!ok) return;
        }
        adapter.assignSlot(ctx, {
          name: found.name,
          job: found.mainJob || found.job || '',
        });
        rerenderBoardOnly();
      } else if (mode === 'pending') {
        const name = guestNameInput.value.trim();
        const job = sheet.querySelector('[data-field="guestJob"]').value;
        const group = sheet.querySelector('[data-field="guestGroup"]').value;
        const initialSchedule = sheet.querySelector('[data-field="initialSchedule"]').value;
        if (!name) return;
        const guestId = `guest_${Date.now()}`;
        addPendingMember(ctx.groupKey, ctx.runIndex, {
          name,
          job,
          group,
          initialSchedule,
          isGuest: true,
          guestId,
        });
        schedulePendingRowsRender();
      } else {
        const name = guestNameInput.value.trim();
        const job = sheet.querySelector('[data-field="guestJob"]').value;
        const group = sheet.querySelector('[data-field="guestGroup"]').value;
        const promoteNow = sheet.querySelector('[data-field="promoteNow"]').checked;
        if (!name) return;
        const guest = { id: `guest_${Date.now()}`, name, job, group };
        adapter.assignSlot(ctx, guest);
        if (promoteNow) {
          void promoteGuestToRoster(guest, { group, job });
        } else {
          rerenderBoardOnly();
        }
      }
      closeSheet();
    });

    backdrop.appendChild(sheet);

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        document.removeEventListener('keydown', onKeyDown);
        closeSheet();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    backdrop.addEventListener('click', () => document.removeEventListener('keydown', onKeyDown), { once: true });

    document.body.appendChild(backdrop);
  }

  function bindEmptySlotClicks() {
    document.addEventListener('click', (event) => {
      const slotEl = event.target.closest('[data-rudra-empty-slot], .rudra-slot-empty');
      if (!slotEl || !slotEl.closest('#rudra')) return;
      if (event.target.closest('.is-past-day, [data-past="true"]')) return;

      state.activeContext = {
        groupKey: slotEl.dataset.group || 'aka',
        runIndex: Number(slotEl.dataset.runIndex || 0),
        ptIndex: Number(slotEl.dataset.ptIndex || 0),
        slotIndex: Number(slotEl.dataset.slotIndex || 0),
      };
      openDirectAddSheet(state.activeContext);
    });
  }

  function hookRenderAll() {
    if (typeof window.renderAll !== 'function') {
      if (hookRetryCount < 40 && !hookRetryTimer) {
        hookRetryTimer = setTimeout(() => {
          hookRetryTimer = null;
          hookRetryCount += 1;
          hookRenderAll();
        }, 150);
      }
      return;
    }
    if (window.renderAll.__rudraDirectAddHooked) {
      return;
    }
    const prevRenderAll = window.renderAll;
    const wrapped = function (...args) {
      const result = prevRenderAll.apply(this, args);
      if (!state.isRendering) {
        schedulePendingRowsRender();
        document.dispatchEvent(new CustomEvent('rudra:rendered'));
      }
      return result;
    };
    wrapped.__rudraDirectAddHooked = true;
    window.renderAll = wrapped;
  }

  function init() {
    bindEmptySlotClicks();
    hookRenderAll();
    schedulePendingRowsRender();
    window.RudraDirectAdd = {
      state,
      addPendingMember,
      promotePendingToSlot,
      promoteGuestToRoster,
      openDirectAddSheet,
      renderPendingRows,
      version: 'v8',
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();