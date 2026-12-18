(() => {
  'use strict';

  const STORAGE_KEY_PENDING = 'himawari_rudra_pending_rows_v1';
  const STORAGE_KEY_PROMOTED = 'himawari_rudra_promoted_spots_v1';

  const state = {
    activeContext: null,
    pendingByRun: loadJson(STORAGE_KEY_PENDING, {}),
    promotedHistory: loadJson(STORAGE_KEY_PROMOTED, {}),
    isRendering: false,
  };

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

  function getRunKey(groupKey, runIndex) {
    return `${groupKey || 'aka'}:${Number(runIndex) || 0}`;
  }

  const adapter = {
    getMembers() {
      if (typeof window.getMembers === 'function') return window.getMembers();
      if (Array.isArray(window.MEMBERS)) return window.MEMBERS;
      return [];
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
    triggerSyncAndRender() {
      if (typeof window.saveToGAS === 'function') {
        try { window.saveToGAS(); } catch (_) {}
      }
      if (typeof window.renderAll === 'function') {
        state.isRendering = true;
        try { window.renderAll(); } finally { state.isRendering = false; }
      }
      renderPendingRows();
    },
  };

  function getPendingRows(groupKey, runIndex) {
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
    const next = [
      ...list,
      {
        id,
        name: member.name || '',
        job: member.job || '',
        group: member.group || groupKey || 'aka',
        isGuest: Boolean(member.isGuest),
        guestId: member.guestId || null,
        discordId: member.discordId || null,
        schedule: member.schedule || {},
        createdAt: Date.now(),
      },
    ];
    state.pendingByRun[key] = next;
    saveJson(STORAGE_KEY_PENDING, state.pendingByRun);
    return next;
  }

  function promotePendingToSlot(groupKey, runIndex, pendingId, targetSlotCtx) {
    const key = getRunKey(groupKey, runIndex);
    const list = getPendingRows(groupKey, runIndex);
    const target = list.find((row) => row.id === pendingId);
    if (!target) return false;

    const ok = adapter.assignSlot(targetSlotCtx, target);
    if (!ok) return false;

    state.pendingByRun[key] = list.filter((row) => row.id !== pendingId);
    saveJson(STORAGE_KEY_PENDING, state.pendingByRun);
    adapter.triggerSyncAndRender();
    return true;
  }

  function promoteGuestToRoster(guest, options = {}) {
    const members = adapter.getMembers();
    const normalizedName = String(guest.name || '').trim().toLowerCase();
    const existing = members.find((m) => {
      if (guest.discordId && m.discordId && String(m.discordId) === String(guest.discordId)) {
        return true;
      }
      return normalizedName && String(m.name || '').trim().toLowerCase() === normalizedName;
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

    adapter.upsertMemberToRoster(merged);

    if (guest.id) {
      state.promotedHistory[guest.id] = {
        memberId: merged.id,
        mergedIntoExisting: Boolean(existing),
        promotedAt: new Date().toISOString(),
      };
      saveJson(STORAGE_KEY_PROMOTED, state.promotedHistory);
    }

    adapter.triggerSyncAndRender();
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
        label.textContent = `${row.name || '(名称未設定)'}${row.job ? ` / ${row.job}` : ''}`;

        const badge = document.createElement('span');
        badge.className = 'rudra-pending-badge';
        badge.textContent = row.isGuest ? '助っ人・予定のみ' : '予定のみ';

        const btnToSlot = document.createElement('button');
        btnToSlot.type = 'button';
        btnToSlot.textContent = '空き枠へ移動';
        btnToSlot.style.marginLeft = '8px';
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

        tdMain.append(label, badge, btnToSlot);

        if (row.isGuest) {
          const btnPromote = document.createElement('button');
          btnPromote.type = 'button';
          btnPromote.textContent = '固定へ昇格';
          btnPromote.style.marginLeft = '6px';
          btnPromote.addEventListener('click', () => {
            promoteGuestToRoster(row, { group: groupKey, job: row.job });
            row.isGuest = false;
            saveJson(STORAGE_KEY_PENDING, state.pendingByRun);
            renderPendingRows();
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
  }

  function openDirectAddSheet(ctx) {
    closeSheet();
    const members = adapter.getMembers();

    const backdrop = document.createElement('div');
    backdrop.className = 'rudra-sheet-backdrop';
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeSheet();
    });

    const sheet = document.createElement('div');
    sheet.className = 'rudra-sheet';
    sheet.innerHTML = `
      <h3>枠へ直接追加（PT${(ctx.ptIndex || 0) + 1} / 枠${(ctx.slotIndex || 0) + 1}）</h3>
      <label>
        追加方法
        <select data-field="mode">
          <option value="roster">名簿から選択</option>
          <option value="guest">助っ人として追加</option>
          <option value="pending">予定のみ（仮登録）行に追加</option>
        </select>
      </label>
      <div data-area="roster" style="margin-top:10px;">
        <label>
          メンバー
          <select data-field="memberId">
            <option value="">-- 選択 --</option>
            ${members.map((m) => `<option value="${m.id || m.name}">${m.name}${m.job ? ` (${m.job})` : ''}</option>`).join('')}
          </select>
        </label>
      </div>
      <div data-area="guest" style="margin-top:10px;display:none;">
        <label>
          助っ人名
          <input type="text" data-field="guestName" placeholder="例：ヒマワリ助っ人" />
        </label>
        <label style="display:block;margin-top:8px;">
          職
          <input type="text" data-field="guestJob" placeholder="例：チャンター" />
        </label>
        <label style="display:flex;align-items:center;gap:6px;margin-top:8px;">
          <input type="checkbox" data-field="promoteNow" checked />
          固定メンバー名簿にも昇格（重複時は統合）
        </label>
      </div>
      <div class="rudra-sheet-actions">
        <button type="button" data-action="cancel">キャンセル</button>
        <button type="button" data-action="submit">追加</button>
      </div>
    `;

    const modeSelect = sheet.querySelector('[data-field="mode"]');
    const rosterArea = sheet.querySelector('[data-area="roster"]');
    const guestArea = sheet.querySelector('[data-area="guest"]');
    modeSelect.addEventListener('change', () => {
      const mode = modeSelect.value;
      rosterArea.style.display = mode === 'roster' ? '' : 'none';
      guestArea.style.display = mode === 'guest' || mode === 'pending' ? '' : 'none';
    });

    sheet.querySelector('[data-action="cancel"]').addEventListener('click', closeSheet);
    sheet.querySelector('[data-action="submit"]').addEventListener('click', () => {
      const mode = modeSelect.value;
      if (mode === 'roster') {
        const val = sheet.querySelector('[data-field="memberId"]').value;
        const found = members.find((m) => String(m.id || m.name) === val);
        if (!found) return;
        adapter.assignSlot(ctx, found);
        adapter.triggerSyncAndRender();
      } else if (mode === 'pending') {
        const name = sheet.querySelector('[data-field="guestName"]').value.trim();
        const job = sheet.querySelector('[data-field="guestJob"]').value.trim();
        if (!name) return;
        addPendingMember(ctx.groupKey, ctx.runIndex, {
          name,
          job,
          group: ctx.groupKey,
          isGuest: true,
        });
        renderPendingRows();
      } else {
        const name = sheet.querySelector('[data-field="guestName"]').value.trim();
        const job = sheet.querySelector('[data-field="guestJob"]').value.trim();
        const promoteNow = sheet.querySelector('[data-field="promoteNow"]').checked;
        if (!name) return;
        const guest = { id: `guest_${Date.now()}`, name, job, group: ctx.groupKey };
        adapter.assignSlot(ctx, guest);
        if (promoteNow) {
          promoteGuestToRoster(guest, { group: ctx.groupKey, job });
        } else {
          adapter.triggerSyncAndRender();
        }
      }
      closeSheet();
    });

    backdrop.appendChild(sheet);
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
    if (typeof window.renderAll !== 'function' || window.renderAll.__rudraDirectAddHooked) {
      return;
    }
    const prevRenderAll = window.renderAll;
    const wrapped = function (...args) {
      const result = prevRenderAll.apply(this, args);
      if (!state.isRendering) {
        renderPendingRows();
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
    renderPendingRows();
    window.RudraDirectAdd = {
      state,
      addPendingMember,
      promotePendingToSlot,
      promoteGuestToRoster,
      openDirectAddSheet,
      renderPendingRows,
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();