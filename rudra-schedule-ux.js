/* rudra-schedule-ux.js - 全体希望・一言（全員共有）・枠クリア×・表レイアウト微調整 */
// ---

(function () {
  const COMMENT_STORAGE_KEY = 'hmw_rudra_member_comments_v1';
  let syncInputRevision = 0;
  let syncSaveRevision = 0;
  let syncFailure = false;
  let uxEnhancementScheduled = false;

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

  function cloneJsonSafe(value, fallback) {
    try {
      return JSON.parse(JSON.stringify(value));
    } catch (e) {
      return fallback;
    }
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
      .replace(/👑/g, '')
      .replace(/\(.*?\)/g, '')
      .replace(/★自分/g, '')
      .replace(/自分/g, '')
      .replace(/×/g, '')
      .replace(/^空き枠\d+$/, '')
      .trim();
  }

  function extractPureSlotNameFromCell(nameCell) {
    if (!nameCell) return '';
    const sourceEl = nameCell.querySelector('strong') || nameCell;
    const clone = sourceEl.cloneNode(true);
    clone.querySelectorAll('.job-badge, .hmw-crown, .hmw-active-row-tag, .hmw-slot-clear-btn, .hmw-member-comment-badge, .hmw-member-note').forEach(el => {
      el.remove();
    });
    const text = (clone.textContent || '').replace(/👑/g, '').replace(/\s+/g, ' ').trim();
    if (text) return extractPureActorName(text);

    const fallback = (nameCell.firstChild && nameCell.firstChild.textContent) || nameCell.textContent || '';
    return extractPureActorName(fallback);
  }

  function isCurrentUserAdmin() {
    if (typeof isAdminUser === 'function') {
      return Boolean(isAdminUser());
    }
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

  function collectOwnedIdentityKeys() {
    const keys = new Set();
    if (typeof state === 'undefined' || !state) return keys;

    const rawUserNames = [
      state.user && state.user.name,
      state.user && state.user.global_name,
      state.user && state.user.username
    ].filter(Boolean);

    rawUserNames.forEach(name => {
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
        state.members.forEach(m => {
          if (!m || String(m.discordId || '') !== dcId) return;
          if (m.id) keys.add(`mem_${String(m.id)}`);
          const names = [m.name, m.searchName]
            .concat(Array.isArray(m.subChars) ? m.subChars.flatMap(s => [s && s.name, s && s.searchName]) : [])
            .filter(Boolean);
          names.forEach(n => {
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
    if (typeof requireDiscordLogin === 'function') {
      if (!requireDiscordLogin('全体希望・一言の編集・削除')) return false;
    }

    const authType = (typeof state !== 'undefined' && state && state.authType) || '';
    if (authType === 'passcode' || authType === 'keyword') {
      if (typeof showToast === 'function') {
        showToast('▲ 合言葉ログインでは全体希望・一言の変更はできません');
      }
      return false;
    }

    const targetName = extractPureActorName(actor || '');
    if (!targetName || targetName === '共有ユーザー') {
      if (typeof showToast === 'function') {
        showToast('▲ 自分の名義が特定できないため変更・削除できません');
      }
      return false;
    }

    if (isCurrentUserAdmin()) return true;

    const ownedKeys = collectOwnedIdentityKeys();
    const targetLower = targetName.toLowerCase();
    const targetNorm = typeof window.hmwNormalizeIdentityKey === 'function'
      ? window.hmwNormalizeIdentityKey(targetName)
      : `name_${targetLower}`;

    const isOwned = ownedKeys.has(targetLower) || (targetNorm && ownedKeys.has(targetNorm));
    if (!isOwned) {
      if (typeof showToast === 'function') {
        showToast('▲ 自分の名義以外のコメントは変更・削除できません');
      }
      return false;
    }

    return true;
  }

  function captureCommentSnapshot(run, actor) {
    const allComments = loadMemberComments();
    const targetNorm = typeof window.hmwNormalizeIdentityKey === 'function'
      ? window.hmwNormalizeIdentityKey(actor)
      : extractPureActorName(actor).toLowerCase();
    const memos = (run && run.memos) || {};
    const matchedKeys = typeof window.hmwCollectMatchedCommentKeys === 'function'
      ? window.hmwCollectMatchedCommentKeys(actor, allComments, memos)
      : [actor, extractPureActorName(actor)].filter(Boolean);

    const safeKeys = matchedKeys.filter(k => {
      if (k === actor || k === extractPureActorName(actor)) return true;
      const kNorm = typeof window.hmwNormalizeIdentityKey === 'function'
        ? window.hmwNormalizeIdentityKey(k)
        : extractPureActorName(k).toLowerCase();
      return Boolean(targetNorm && kNorm && targetNorm === kNorm);
    });

    const commentsSnapshot = {};
    safeKeys.forEach(k => {
      if (Object.prototype.hasOwnProperty.call(allComments, k)) {
        commentsSnapshot[k] = cloneJsonSafe(allComments[k], { general: '', days: {} });
      }
    });

    const memosSnapshot = {};
    safeKeys.forEach(k => {
      if (Object.prototype.hasOwnProperty.call(memos, k)) {
        memosSnapshot[k] = memos[k];
      }
    });

    return { safeKeys, commentsSnapshot, memosSnapshot };
  }

  function restoreCommentSnapshot(run, snapshot) {
    if (!snapshot) return;
    const allComments = loadMemberComments();
    snapshot.safeKeys.forEach(k => {
      if (Object.prototype.hasOwnProperty.call(snapshot.commentsSnapshot, k)) {
        allComments[k] = snapshot.commentsSnapshot[k];
      } else {
        delete allComments[k];
      }
    });
    saveMemberComments(allComments);

    if (run) {
      if (!run.memos) run.memos = {};
      snapshot.safeKeys.forEach(k => {
        if (Object.prototype.hasOwnProperty.call(snapshot.memosSnapshot, k)) {
          run.memos[k] = snapshot.memosSnapshot[k];
        } else {
          delete run.memos[k];
        }
      });
      if (typeof syncRunWeekBucket === 'function') {
        syncRunWeekBucket(run, 'save');
      }
    }
  }

  function clearGeneralCommentForActor(run, actor, safeKeys) {
    const allComments = loadMemberComments();
    const keys = Array.isArray(safeKeys) && safeKeys.length
      ? safeKeys
      : [actor, extractPureActorName(actor)].filter(Boolean);

    keys.forEach(k => {
      if (!allComments[k]) allComments[k] = { general: '', days: {} };
      allComments[k].general = '';
      if (run && run.memos && run.memos[k] !== undefined) {
        const parsed = parseSharedMemo(run.memos[k], []);
        parsed.general = '';
        syncCommentsToRunMemos(run, k, parsed);
      }
    });
    if (run && typeof syncRunWeekBucket === 'function') {
      syncRunWeekBucket(run, 'save');
    }

    saveMemberComments(allComments);
  }

  async function setGeneralComment(text) {
    const ctx = resolveCurrentRunContext();
    const run = resolveCurrentRun();
    const actor = extractPureActorName(String(getCurrentActorName() || '').replace(/👑/g, ''));
    if (!isCurrentActorAuthorizedForComment(actor)) return;

    const trimmed = (text || '').trim();
    const snapshot = captureCommentSnapshot(run, actor);
    const prevMemo = (run && run.memos && run.memos[actor]) ? String(run.memos[actor]) : '';

    if (trimmed === '') {
      clearGeneralCommentForActor(run, actor, snapshot.safeKeys);
    } else if (actor) {
      const allComments = loadMemberComments();
      if (!allComments[actor]) allComments[actor] = { general: '', days: {} };
      allComments[actor].general = trimmed;

      saveMemberComments(allComments);
      if (run) {
        syncCommentsToRunMemos(run, actor, allComments[actor]);
        if (typeof syncRunWeekBucket === 'function') {
          syncRunWeekBucket(run, 'save');
        }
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

    let saveResult = null;
    let saveFailed = false;
    try {
      syncInputRevision += 1;
      if (typeof window.hmwSetSyncStatus === 'function') {
        window.hmwSetSyncStatus('saving', '全体希望・一言を同期中');
      }
      if (ctx && typeof window.hmwEnqueueRaidPatch === 'function' && typeof window.hmwFlushRaidPatches === 'function') {
        window.hmwEnqueueRaidPatch({
          op: 'setMemo',
          teamKey: ctx.tKey,
          runIdx: ctx.idx,
          weekScope: (run && run.weekScope) || '今週',
          actorKey: actor,
          baseValue: prevMemo,
          value: (run && run.memos && run.memos[actor]) || ''
        });
        saveResult = await window.hmwFlushRaidPatches();
      } else if (typeof saveToGAS === 'function') {
        saveResult = await saveToGAS('raids');
      }
    } catch (err) {
      saveFailed = true;
      restoreCommentSnapshot(run, snapshot);
      if (typeof saveLocalBackup === 'function') {
        saveLocalBackup();
      }
      if (liveInput) {
        liveInput.value = extractPureActorName(prevMemo);
        delete liveInput.dataset.pendingGeneral;
      }
      if (typeof window.hmwSetSyncStatus === 'function') {
        window.hmwSetSyncStatus('error', `全体希望・一言の同期に失敗しました: ${err.message}`);
      }
      console.error('[setGeneralComment] save failed:', err);
      if (typeof showToast === 'function') {
        showToast(`⚠️ 全体希望・一言の同期に失敗したため元に戻しました: ${err.message}`);
      }
    } finally {
      if (typeof hmwPendingScheduleEdits !== 'undefined' && hmwPendingScheduleEdits.size > 0) {
        renderCommentHighlights();
      } else if (typeof window.hmwRunUxEnhancements === 'function') {
        window.hmwRunUxEnhancements();
      } else {
        renderCommentHighlights();
      }
    }

    if (saveFailed) return;
    if (saveResult && (saveResult.conflict || saveResult.cancelledConflict)) {
      restoreCommentSnapshot(run, snapshot);
      if (typeof saveLocalBackup === 'function') {
        saveLocalBackup();
      }
      if (liveInput) {
        liveInput.value = extractPureActorName(prevMemo);
        delete liveInput.dataset.pendingGeneral;
      }
      if (saveResult.conflict) {
        if (typeof window.hmwSetSyncStatus === 'function') {
          window.hmwSetSyncStatus('conflict', '他メンバーの更新と競合しました');
        }
        if (typeof showToast === 'function') {
          showToast('⚠️ 他のメンバーと同時に更新されたため反映を見送りました。再読込して確認してください。');
        }
      }
      return;
    }
    if (saveResult && saveResult.skipped) {
      if (typeof window.hmwSetSyncStatus === 'function') {
        window.hmwSetSyncStatus('pending', '全体希望・一言を保存待ちにしています');
      }
      if (typeof showToast === 'function') showToast('⏳ 全体希望・一言を保存待ちにしました');
    } else if ((!saveResult || saveResult.ok === true) && typeof showToast === 'function') {
      if (liveInput) delete liveInput.dataset.pendingGeneral;
      if (typeof window.hmwSetSyncStatus === 'function') {
        window.hmwSetSyncStatus('synced', '全体希望・一言を同期しました');
      }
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
    const cleanName = extractPureActorName(String(rawName || '').replace(/👑/g, ''));
    if (!cleanName) return { general: '', days: {} };

    const targetNorm = typeof window.hmwNormalizeIdentityKey === 'function'
      ? window.hmwNormalizeIdentityKey(cleanName)
      : `name_${cleanName.toLowerCase()}`;

    const matchKey = (obj) => {
      const keys = Object.keys(obj || {});
      return (
        keys.find(k => k === cleanName) ||
        keys.find(k => k.toLowerCase() === cleanName.toLowerCase()) ||
        keys.find(k => {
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
    const mergedGeneral = memos && typeof memos === 'object'
      ? (sharedEntry.general || '')
      : (hasExplicitClearedLocal ? '' : ((localEntry && localEntry.general) || ''));

    return { general: mergedGeneral, days: mergedDays };
  }

  function getMemberNoteForSlot(slotName) {
    const cleanName = extractPureActorName(slotName).toLowerCase();
    if (!cleanName || typeof state === 'undefined' || !Array.isArray(state.members)) return '';

    const ownerKey = typeof getOwnerKeyFromSlot === 'function'
      ? getOwnerKeyFromSlot(slotName)
      : '';
    const matchesSlotName = item => {
      const names = [item.name].concat(
        Array.isArray(item.subChars)
          ? item.subChars.map(sub => sub && sub.name)
          : []
      );
      return names.some(name => extractPureActorName(name).toLowerCase() === cleanName);
    };
    const member = state.members.find(item =>
      item && typeof item === 'object' && matchesSlotName(item)
    ) || state.members.find(item => {
      if (!ownerKey || !item || typeof item !== 'object') return false;
      const itemOwnerKey = item.discordId
        ? `dc_${item.discordId}`
        : `mem_${item.id || item.name}`;
      return ownerKey === itemOwnerKey;
    });

    return member && typeof member.comment === 'string' ? member.comment.trim() : '';
  }

  function ensureSlotMetaRow(nameCell) {
    let row = nameCell.querySelector('.hmw-slot-meta-row');
    if (!row) {
      row = document.createElement('div');
      row.className = 'hmw-slot-meta-row';
      row.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin-top:3px;';
      nameCell.appendChild(row);
    }
    return row;
  }

  function createCommentBadgeElement(text) {
    const badge = document.createElement('div');
    badge.className = 'hmw-member-comment-badge';
    badge.style.cssText = 'margin-top:3px;padding:2px 6px;border-radius:6px;background:rgba(250,204,21,0.18);border:1px solid rgba(250,204,21,0.45);color:#fef08a;font-size:0.66rem;line-height:1.25;font-weight:700;max-width:148px;overflow-wrap:anywhere;word-break:break-word;';
    badge.textContent = `💬 ${text}`;
    return badge;
  }

  function renderMemberNotes() {
    const run = resolveCurrentRun();
    const tbody = document.getElementById('matrix-body');
    if (!run || !tbody) return;

    const slotRows = Array.from(tbody.querySelectorAll('tr')).filter(tr => {
      const firstCell = tr.querySelector('td');
      return firstCell && !firstCell.hasAttribute('colspan') && !tr.querySelector('.srv-badge');
    });
    slotRows.forEach((tr, idx) => {
      const nameCell = tr.querySelector('td.sticky-col') || tr.querySelector('td');
      if (!nameCell) return;

      let noteEl = nameCell.querySelector('.hmw-member-note');
      const note = getMemberNoteForSlot((run.slots || [])[idx] || '');
      if (!note) {
        if (noteEl) noteEl.remove();
        return;
      }

      if (!noteEl) {
        noteEl = document.createElement('div');
        noteEl.className = 'hmw-member-note';
        nameCell.appendChild(noteEl);
      }
      noteEl.textContent = `💬 ${note}`;
      noteEl.title = note;
      noteEl.style.cssText = 'display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden;margin-top:3px;font-size:0.68rem;line-height:1.35;color:#cbd5e1;max-width:220px;white-space:normal;overflow-wrap:anywhere;word-break:break-word;';
    });
  }

function renderSlotClearButtons() {
    document.querySelectorAll('#matrix-body .hmw-slot-clear-btn').forEach(btn => btn.remove());

    const tbody = document.getElementById('matrix-body');
    const run = resolveCurrentRun();
    if (!tbody || !run || !Array.isArray(run.slots)) return;

    const isAdmin = isCurrentUserAdmin();

    const slotRows = Array.from(tbody.querySelectorAll('tr')).filter(tr => {
      const firstCell = tr.querySelector('td');
      return firstCell && !firstCell.hasAttribute('colspan') && !tr.querySelector('.srv-badge');
    });

    slotRows.forEach(tr => {
      const slotIndex = Number(tr.dataset.slotIndex);
      if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= run.slots.length) return;
      const slotValue = String(run.slots[slotIndex] || '').trim();
      if (!extractPureActorName(slotValue)) return;

      // ★ 管理者は全員分OK、一般メンバーは「自分の枠」だけ×を表示する
      const isMine = typeof isMySlot === 'function' && isMySlot(slotValue);
      if (!isAdmin && !isMine) return;

      const nameCell = tr.querySelector('td.sticky-col') || tr.querySelector('td');
      if (!nameCell) return;
      const clearButton = document.createElement('button');
      clearButton.type = 'button';
      clearButton.className = 'hmw-slot-clear-btn';
      clearButton.textContent = '×';
      clearButton.title = 'このスロットを解除';
      clearButton.setAttribute('aria-label', `スロット${slotIndex + 1}を解除`);
      clearButton.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();

        // 管理者、または自分の枠であれば解除できるようにする
        if (typeof window.clearPtSlot === 'function') {
          void window.clearPtSlot(slotIndex);
        } else {
          const message = 'スロット解除処理（clearPtSlot）が見つかりません';
          if (typeof window.showToast === 'function') window.showToast(message);
          else window.alert(message);
        }
      });
      ensureSlotMetaRow(nameCell).appendChild(clearButton);
    });
  }

  function findOriginalDrawerTrigger() {
    const rudraRoot = document.getElementById('rudra') || document.body;
    const candidates = Array.from(rudraRoot.querySelectorAll('button, [role="button"], summary, div, span'));
    return candidates.find(el => {
      if (!el || el.id === 'hmw-open-drawer-btn' || el.closest('#hmw-drawer-quick-bar')) return false;
      const txt = (el.textContent || '').trim();
      if (!txt.includes('メンバー配置・日程・助っ人を編集する')) return false;
      return el.children.length <= 3;
    }) || null;
  }

  function findDrawerPanel(trigger) {
    const byId = document.getElementById('admin-drawer');
    if (byId) return byId;
    if (trigger && trigger.nextElementSibling) return trigger.nextElementSibling;
    return document.getElementById('base-inputs');
  }

  function isDrawerOpen(drawer) {
    if (!drawer) return false;
    if (drawer.classList.contains('open') || drawer.classList.contains('is-open') || drawer.classList.contains('show')) {
      return true;
    }
    const style = window.getComputedStyle(drawer);
    return style.display !== 'none' && style.visibility !== 'hidden' && drawer.offsetHeight > 0;
  }

  function updateDrawerTriggerLabels() {
    const origTrigger = findOriginalDrawerTrigger();
    const drawer = findDrawerPanel(origTrigger);
    const origText = origTrigger ? (origTrigger.textContent || '') : '';
    const open = isDrawerOpen(drawer) || origText.includes('▼');

    const pill = document.getElementById('admin-action-pill');
    if (pill) pill.textContent = open ? '閉じる ▴' : '開く ▾';

    const stateLabel = document.getElementById('hmw-drawer-state-label');
    if (stateLabel) stateLabel.textContent = open ? '閉じる ▴' : '開く ▾';
  }

  function toggleAdminDrawer(scrollToDrawer) {
    const isAdmin = isCurrentUserAdmin();
    const origTrigger = findOriginalDrawerTrigger();
    const beforePanel = findDrawerPanel(origTrigger);
    const wasOpen = isDrawerOpen(beforePanel);

    if (origTrigger && origTrigger.dataset.hmwClicking !== '1') {
      origTrigger.dataset.hmwClicking = '1';
      try {
        origTrigger.click();
      } finally {
        setTimeout(() => { delete origTrigger.dataset.hmwClicking; }, 50);
      }
    }

    setTimeout(() => {
      const panel = findDrawerPanel(origTrigger);
      if (panel) {
        if (!wasOpen) {
          panel.style.setProperty('display', 'block', 'important');
          panel.style.setProperty('visibility', 'visible', 'important');
          panel.classList.add('open', 'is-open', 'show');
          if (scrollToDrawer) {
            panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        } else {
          panel.style.removeProperty('display');
          panel.style.removeProperty('visibility');
          panel.classList.remove('open', 'is-open', 'show');
        }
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
    if (typeof syncRunWeekBucket === 'function') syncRunWeekBucket(ctx.run, 'save');
    if (typeof saveLocalBackup === 'function') saveLocalBackup();
    if (ctx && typeof window.hmwEnqueueRaidPatch === 'function' && typeof window.hmwFlushRaidPatches === 'function') {
      window.hmwEnqueueRaidPatch({
        op: 'resetSchedule',
        teamKey: ctx.tKey,
        runIdx: ctx.idx,
        weekScope: ctx.run.weekScope || '今週',
        keepMemos: true
      });
      void window.hmwFlushRaidPatches();
    } else if (typeof saveToGAS === 'function') {
      void saveToGAS('raids');
    }
    if (typeof renderAll === 'function') {
      renderAll();
    } else {
      runUxEnhancements();
    }
    if (typeof showToast === 'function') {
      showToast('🗓️ PT配置を残して日程予定だけをリセットしました');
    }
  }

  function bindEditJumpButton() {
    const isAdmin = isCurrentUserAdmin();
    const origTrigger = findOriginalDrawerTrigger();
    const drawer = findDrawerPanel(origTrigger);
    const myWeekCards = document.getElementById('my-week-cards');

    if (!isAdmin) {
      const quickBar = document.getElementById('hmw-drawer-quick-bar');
      if (quickBar) quickBar.style.setProperty('display', 'none', 'important');
      if (origTrigger) origTrigger.style.setProperty('display', 'none', 'important');
      if (drawer) drawer.style.setProperty('display', 'none', 'important');
      const editBtn = document.getElementById('hmw-rudra-edit-btn');
      if (editBtn) editBtn.style.setProperty('display', 'none', 'important');
      return;
    }

    if (origTrigger) {
      origTrigger.style.setProperty('display', 'none', 'important');
    }

    if (myWeekCards && myWeekCards.parentNode) {
      let quickBar = document.getElementById('hmw-drawer-quick-bar');
      if (!quickBar) {
        quickBar = document.createElement('div');
        quickBar.id = 'hmw-drawer-quick-bar';
        quickBar.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;padding:6px 10px;border-radius:10px;border:1px solid rgba(96,165,250,0.35);background:rgba(30,58,138,0.18);';
        quickBar.innerHTML = `
          <span style="font-size:0.75rem;font-weight:800;color:#bfdbfe;">⚙️ PT編成・日時・助っ人管理</span>
          <div style="display:flex;gap:6px;align-items:center;">
            <button type="button" class="btn btn-sm" id="hmw-reset-schedule-btn" style="padding:3px 9px;font-size:0.72rem;font-weight:800;opacity:0.92;">
              予定リセット
            </button>
            <button type="button" class="btn btn-sm" id="hmw-open-drawer-btn" style="padding:3px 9px;font-size:0.72rem;font-weight:800;">
              <span id="hmw-drawer-state-label">開く ▾</span>
            </button>
          </div>
        `;
        myWeekCards.parentNode.insertBefore(quickBar, myWeekCards);

        const resetBtn = quickBar.querySelector('#hmw-reset-schedule-btn');
        if (resetBtn) {
          resetBtn.addEventListener('click', (e) => {
            e.preventDefault();
            resetScheduleOnlyKeepSlots();
          });
        }

        const openBtn = quickBar.querySelector('#hmw-open-drawer-btn');
        if (openBtn) {
          openBtn.addEventListener('click', (e) => {
            e.preventDefault();
            toggleAdminDrawer(true);
          });
        }
      } else {
        quickBar.style.setProperty('display', 'flex', 'important');
      }
    }

    const btn = document.getElementById('hmw-rudra-edit-btn');
    if (btn && btn.dataset.hmwEditBound !== '1') {
      btn.dataset.hmwEditBound = '1';
      btn.textContent = '⚙️ PT編成・日時を編集';
      btn.style.cssText = 'display:inline-flex;align-items:center;gap:4px;padding:6px 12px;border-radius:8px;border:1px solid rgba(96,165,250,0.55);background:rgba(37,99,235,0.25);color:#dbeafe;font-size:0.78rem;font-weight:800;cursor:pointer;';
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const d = findDrawerPanel(origTrigger);
        if (d && !isDrawerOpen(d)) {
          toggleAdminDrawer(true);
        } else if (d) {
          d.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    }

    updateDrawerTriggerLabels();
  }

  function compactInputSections() {
    const banner = document.getElementById('hmw-active-editor-banner');
    if (banner) {
      banner.style.marginBottom = '6px';
      banner.style.padding = '6px 10px';
      banner.style.borderRadius = '8px';
      banner.style.display = 'flex';
      banner.style.flexWrap = 'wrap';
      banner.style.alignItems = 'center';
      banner.style.gap = '6px';
    }

    const bar = document.getElementById('hmw-schedule-ux-bar');
    if (bar) {
      bar.style.marginBottom = '6px';
      bar.style.padding = '6px 10px';
      bar.style.gap = '6px';
    }
  }

  function hardenDestructiveAdminActions() {
    const destructiveIds = [
      'hmw-reset-schedule-btn',
      'reset-schedule-only-btn',
      'reset-week-btn'
    ];
    destructiveIds.forEach(id => {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.classList.add('hmw-danger-action');
      btn.title = '確認ダイアログ後に実行されます（誤操作注意）';
    });
  }

  function polishAdminDrawerLayout() {
    hardenDestructiveAdminActions();
    if (!isCurrentUserAdmin()) return;
    const drawer = document.getElementById('admin-drawer') || document.getElementById('base-inputs');
    if (!drawer) return;

    drawer.style.padding = '10px';
    drawer.style.borderRadius = '12px';
    drawer.style.border = '1px solid rgba(148,163,184,0.28)';
    drawer.style.background = 'rgba(15,23,42,0.55)';

    Array.from(drawer.children).forEach(block => {
      if (!(block instanceof HTMLElement)) return;
      if (block.dataset.hmwDrawerCard === '1') return;
      block.dataset.hmwDrawerCard = '1';
      block.style.marginBottom = '8px';
      block.style.padding = '9px 11px';
      block.style.borderRadius = '10px';
      block.style.background = 'rgba(30,41,59,0.45)';
      block.style.border = '1px solid rgba(148,163,184,0.18)';
    });

    drawer.querySelectorAll('button, [role="button"], .chip, .member-chip').forEach(el => {
      const txt = (el.textContent || '');
      if (!txt.includes('CP') && !el.classList.contains('chip') && !el.classList.contains('member-chip')) return;
      el.style.margin = '2px';
      el.style.padding = '4px 8px';
      el.style.borderRadius = '999px';
      el.style.lineHeight = '1.25';
    });

    drawer.querySelectorAll('input[type="text"], select').forEach(ctrl => {
      if (ctrl.closest('table')) return;
      ctrl.style.minHeight = '32px';
      ctrl.style.borderRadius = '8px';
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

    document.querySelectorAll('#matrix-foot .decide-day-btn').forEach(btn => {
      btn.title = '押すとDiscordへ確定通知が送信されます';
    });

    const matrixFoot = document.getElementById('matrix-foot');
    const matrixTable = matrixFoot && matrixFoot.closest('table');
    if (matrixTable && matrixTable.parentElement) {
      let note = document.getElementById('hmw-discord-confirm-note');
      if (!note) {
        note = document.createElement('div');
        note.id = 'hmw-discord-confirm-note';
        note.textContent = '📢「確定する」を押すとDiscordへ通知・表コピーされます';
        note.style.cssText = 'margin:4px 2px 10px;font-size:0.72rem;line-height:1.4;color:#cbd5e1;';
      }
      if (note.parentElement !== matrixTable.parentElement || note.previousElementSibling !== matrixTable) {
        matrixTable.parentElement.insertBefore(note, matrixTable.nextSibling);
      }
    }
  }

  function installDecideDayClickConfirmation() {
    const root = document.documentElement;
    if (root.dataset.hmwDecideDayConfirmBound === '1') return;
    root.dataset.hmwDecideDayConfirmBound = '1';
    document.addEventListener('click', event => {
      const target = event.target;
      const button = target && typeof target.closest === 'function'
        ? target.closest('#matrix-foot .decide-day-btn')
        : null;
      if (!button) return;
      if (button.dataset.hmwDifficultyReady !== '1') {
        event.preventDefault();
        event.stopImmediatePropagation();
        const message = 'この列の「難易度（簡単・普通・難しい）」を先に選択してください';
        if (typeof window.showToast === 'function') window.showToast(message);
        else window.alert(message);
        const sel = button.parentElement?.querySelector('.hmw-foot-diff-select');
        if (sel) {
          sel.classList.remove('is-attention');
          void sel.offsetWidth;
          sel.classList.add('is-attention');
          sel.focus();
          setTimeout(() => sel.classList.remove('is-attention'), 1800);
        }
        return;
      }
      if (!window.confirm('この日程で確定し、Discordへ通知を送信します。\nよろしいですか？')) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }, true);
  }

  function highlightActiveMemberRow() {
    const tbody = document.getElementById('matrix-body');
    if (!tbody) return;

    const voterSel = document.getElementById('voter-select');
    const selectedIdx = (voterSel && voterSel.value !== '')
      ? Number(voterSel.value)
      : (typeof state !== 'undefined' && state && typeof state.selectedSlotIdx === 'number'
          ? state.selectedSlotIdx
          : -1);

    const ownedKeys = collectOwnedIdentityKeys();
    const slotRows = Array.from(tbody.querySelectorAll('tr')).filter(tr => {
      const firstCell = tr.querySelector('td');
      return firstCell && !firstCell.hasAttribute('colspan') && !tr.querySelector('.srv-badge');
    });

    slotRows.forEach((tr, idx) => {
      const nameCell = tr.querySelector('td.sticky-col') || tr.querySelector('td');
      const oldTag = nameCell && nameCell.querySelector('.hmw-active-row-tag');
      if (oldTag) oldTag.remove();

      tr.classList.remove('hmw-active-slot-row');
      tr.style.outline = '';
      tr.style.background = '';
      tr.style.boxShadow = '';

      const rawName = extractPureSlotNameFromCell(nameCell);
      const clean = extractPureActorName(rawName).toLowerCase();
      const norm = typeof window.hmwNormalizeIdentityKey === 'function'
        ? window.hmwNormalizeIdentityKey(rawName)
        : `name_${clean}`;

      const matchedByIdx = selectedIdx === idx;
      const matchedByOwner = !matchedByIdx && selectedIdx < 0 && clean && (ownedKeys.has(clean) || (norm && ownedKeys.has(norm)));

      if (!matchedByIdx && !matchedByOwner) return;

      const labelText = matchedByIdx ? '選択中' : '自分の枠';
      const tooltipText = matchedByIdx
        ? '現在、予定入力の対象として選択している枠です'
        : 'あなたの名義に一致する枠です';

      tr.classList.add('hmw-active-slot-row');
      tr.style.background = 'rgba(37, 99, 235, 0.16)';
      tr.style.boxShadow = 'inset 3px 0 0 #60a5fa';

      if (nameCell) {
        const metaRow = ensureSlotMetaRow(nameCell);
        const tag = document.createElement('span');
        tag.className = 'hmw-active-row-tag';
        tag.textContent = labelText;
        tag.title = tooltipText;
        tag.style.cssText = 'padding:1px 6px;border-radius:999px;background:rgba(59,130,246,0.28);border:1px solid rgba(147,197,253,0.65);color:#dbeafe;font-size:0.62rem;font-weight:800;line-height:1.2;';
        metaRow.appendChild(tag);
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

    const headerCells = Array.from(table.querySelectorAll('thead th'));
    const dayLabels = headerCells.map(th => (th.textContent || '').trim());

    const rows = Array.from(table.querySelectorAll('tbody tr'));
    rows.forEach(tr => {
      const nameCell = tr.querySelector('td.sticky-col') || tr.querySelector('td');
      if (!nameCell) return;

      const rawName = extractPureSlotNameFromCell(nameCell);
      const entry = findMemberCommentData(rawName, allComments, memos, dayLabels);

      const oldBadge = nameCell.querySelector('.hmw-member-comment-badge');
      if (oldBadge) oldBadge.remove();

      if (entry.general) {
        nameCell.appendChild(createCommentBadgeElement(entry.general));
      }
    });
  }

  function injectScheduleUxBar() {
    const myWeekCards = document.getElementById('my-week-cards');
    const toolbar = document.getElementById('hmw-rudra-compact-bar');
    if (!toolbar?.parentNode && (!myWeekCards || !myWeekCards.parentNode)) return;

    let bar = document.getElementById('hmw-schedule-ux-bar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'hmw-schedule-ux-bar';
      bar.style.cssText = 'margin:8px 0 10px;padding:8px 12px;border-radius:12px;background:rgba(15,23,42,0.65);border:1px solid rgba(148,163,184,0.35);display:flex;flex-direction:column;gap:6px;';
    }
    if (toolbar && toolbar.parentNode) {
      if (bar.previousElementSibling !== toolbar) {
        toolbar.insertAdjacentElement('afterend', bar);
      }
    } else if (myWeekCards && myWeekCards.parentNode) {
      if (bar.parentNode !== myWeekCards.parentNode || bar.nextElementSibling !== myWeekCards) {
        myWeekCards.parentNode.insertBefore(bar, myWeekCards);
      }
    }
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

    const prevInput = document.getElementById('hmw-general-comment-input');
    const isFocused = prevInput && document.activeElement === prevInput;
    const hasPending = prevInput && prevInput.dataset.pendingGeneral !== undefined;
    const pendingVal = hasPending ? prevInput.dataset.pendingGeneral : null;
    const preservedValue = isFocused
      ? prevInput.value
      : (hasPending ? pendingVal : curGeneral);

    const inputFontSize = window.innerWidth < 768 ? '16px' : '0.78rem';
    bar.innerHTML = `
      <div class="btn-row">
        <span style="font-size:0.74rem;font-weight:800;color:#fef08a;">💬 全体希望・一言（全員共有）：</span>
        <input type="text" id="hmw-general-comment-input" placeholder="例：難しいに挑戦したい / 22時以降なら可 / 金曜は別予定あり" value="${(preservedValue || '').replace(/"/g, '&quot;')}" style="flex:1 1 200px;min-width:0;height:32px;padding:0 8px;border-radius:8px;border:1px solid rgba(148,163,184,0.4);background:rgba(30,41,59,0.9);color:#f8fafc;font-size:${inputFontSize};" />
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
          void setGeneralComment(inputEl.value);
        }
      };
    }
    if (saveBtn && inputEl) {
      saveBtn.onclick = (e) => {
        e.preventDefault();
        void setGeneralComment(inputEl.value);
      };
    }
    if (clearBtn) {
      clearBtn.onclick = (e) => {
        e.preventDefault();
        void setGeneralComment('');
      };
    }
  }

  function syncRudraCompactToggles() {
    const rudra = document.getElementById('rudra');
    const matrixTable = document.querySelector('#matrix-head')?.closest('table');
    if (!rudra || !matrixTable || !matrixTable.parentNode) return;

    const storageKey = 'hmw_rudra_compact_prefs_v1';
    let prefs = { hidePast: true };
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
      if (saved && typeof saved === 'object') {
        prefs = Object.assign(prefs, saved);
        delete prefs.hideEmpty;
      }
    } catch (e) {}

    let bar = document.getElementById('hmw-rudra-compact-bar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'hmw-rudra-compact-bar';
      bar.className = 'rudra-compact-toolbar';
      bar.innerHTML = `
        <button type="button" class="btn btn-sm" id="hmw-toggle-past-days-btn"></button>
      `;
      matrixTable.parentNode.insertBefore(bar, matrixTable);
    }

    const markLastPastColumn = () => {
      const table = document.querySelector('#matrix-head')?.closest('table');
      if (!table) return;
      table.querySelectorAll('.is-last-past').forEach(el => el.classList.remove('is-last-past'));

      const headRow = table.querySelector('thead tr');
      if (!headRow) return;
      const ths = Array.from(headRow.children);
      let lastPastIdx = -1;
      ths.forEach((th, i) => {
        if (i > 0 && th.classList.contains('past-col')) lastPastIdx = i;
      });
      if (lastPastIdx <= 0) return;

      table.querySelectorAll('tr').forEach(tr => {
        const cell = tr.children[lastPastIdx];
        if (cell) cell.classList.add('is-last-past');
      });
    };

    const applyState = () => {
      rudra.classList.toggle('hmw-hide-past-days', Boolean(prefs.hidePast));
      rudra.classList.remove('hmw-hide-empty-slots');
      markLastPastColumn();

      const pastCols = matrixTable.querySelectorAll('thead th.past-col').length;
      const pastBtn = document.getElementById('hmw-toggle-past-days-btn');
      if (pastBtn) {
        pastBtn.textContent = prefs.hidePast
          ? `📅 終了済み曜日を表示${pastCols ? `（${pastCols}日）` : ''}`
          : '📅 終了済み曜日を畳む';
      }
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

    applyState();
  }

  function organizeMyInputFlow() {
    const myWeekCards = document.getElementById('my-week-cards');
    const voterSel = document.getElementById('voter-select');
    const bulkBar = document.getElementById('my-bulk-bar');
    const banner = document.getElementById('hmw-active-editor-banner');

    if (voterSel && banner && !banner.querySelector('#hmw-inline-voter-hint')) {
      const hint = document.createElement('span');
      hint.id = 'hmw-inline-voter-hint';
      hint.style.cssText = 'margin-left:auto;font-size:0.7rem;color:#93c5fd;font-weight:700;';
      hint.textContent = '①枠選択 → ②日別/一括 → ③自動保存';
      banner.appendChild(hint);
    }

    if (bulkBar && myWeekCards && bulkBar.parentNode === myWeekCards.parentNode) {
      bulkBar.style.marginBottom = '8px';
    }

    const handoverInput = document.getElementById('handover-input');
    const handoverBox = handoverInput ? handoverInput.closest('.bento-card, .glass-panel, .card, div') : null;
    if (handoverBox && handoverBox.id !== 'rudra') {
      handoverBox.classList.add('hmw-handover-secondary');
    }
  }

  function polishHeaderAndActionHierarchy() {
    const rudra = document.getElementById('rudra');
    if (!rudra) return;

    const isAdmin = isCurrentUserAdmin();
    document.body.classList.toggle('is-admin', isAdmin);

    const copyDecidedBtn = document.getElementById('copy-decided-btn');
    if (copyDecidedBtn) copyDecidedBtn.classList.add('hmw-action-primary');

    const copyRecruitBtn = document.getElementById('copy-recruit-btn');
    if (copyRecruitBtn) copyRecruitBtn.classList.add('hmw-action-secondary');

    const completeBtn = document.getElementById('complete-toggle-btn');
    const resetWeekBtn = document.getElementById('reset-week-btn');

    [completeBtn, resetWeekBtn].forEach(btn => {
      if (!btn) return;
      btn.classList.add('hmw-action-admin');
      btn.style.display = isAdmin ? '' : 'none';
    });

    const editBtn = document.getElementById('hmw-rudra-edit-btn');
    if (editBtn && !isAdmin) {
      editBtn.style.setProperty('display', 'none', 'important');
    }
  }

  const PT_COLLAPSE_STORAGE_KEY = 'hmw_rudra_pt_collapse_v1';

  function loadPtCollapseState() {
    return { pt1: false, pt2: false };
  }

  function savePtCollapseState(_stateObj) {
    try {
      localStorage.removeItem(PT_COLLAPSE_STORAGE_KEY);
    } catch (e) {}
  }

  function bindPtPartyCollapse() {
    const tbody = document.getElementById('matrix-body');
    if (!tbody) return;

    const collapseState = loadPtCollapseState();
    const rows = Array.from(tbody.querySelectorAll('tr'));

    let currentPt = null;
    const headers = { pt1: null, pt2: null };
    const members = { pt1: [], pt2: [] };

    rows.forEach(tr => {
      const txt = (tr.textContent || '');
      if (txt.includes('第1パーティ')) {
        currentPt = 'pt1';
        headers.pt1 = tr;
        return;
      }
      if (txt.includes('第2パーティ')) {
        currentPt = 'pt2';
        headers.pt2 = tr;
        return;
      }
      if (tr.querySelector('.srv-badge')) {
        currentPt = null;
        return;
      }
      if (currentPt === 'pt1' || currentPt === 'pt2') {
        members[currentPt].push(tr);
      }
    });

    const applyPtState = () => {
      ['pt1', 'pt2'].forEach(key => {
        const collapsed = Boolean(collapseState[key]);
        const hdr = headers[key];
        if (hdr) {
          hdr.classList.toggle('is-pt-collapsed', collapsed);
          hdr.style.cursor = 'pointer';
          hdr.dataset.ptKey = key;

          let indicator = hdr.querySelector('.hmw-pt-toggle-indicator');
          if (!indicator) {
            indicator = document.createElement('span');
            indicator.className = 'hmw-pt-toggle-indicator';
            indicator.style.cssText = 'float:right;font-size:0.72rem;font-weight:800;opacity:0.9;';
            hdr.firstElementChild?.appendChild(indicator);
          }
          indicator.textContent = collapsed ? '▸ 展開' : '▾ 畳む';
        }

        members[key].forEach(tr => {
          tr.classList.toggle('hmw-pt-collapsed-row', collapsed);
        });
      });
    };

    ['pt1', 'pt2'].forEach(key => {
      const hdr = headers[key];
      if (!hdr || hdr.dataset.hmwPtBound === '1') return;
      hdr.dataset.hmwPtBound = '1';
      hdr.addEventListener('click', () => {
        collapseState[key] = !collapseState[key];
        savePtCollapseState(collapseState);
        applyPtState();
      });
    });

    applyPtState();
  }

  let activeConfirmReaction = null;

  function ensureConfirmReactionStyles() {
    if (document.querySelector('style[data-hmw-confirm-reaction-style="1"]')) return;
    const style = document.createElement('style');
    style.dataset.hmwConfirmReactionStyle = '1';
    style.textContent = `
      #matrix-head th.hmw-confirmed-col,
      #matrix-foot td.hmw-confirmed-col {
        background: rgba(34, 197, 94, 0.14) !important;
        box-shadow: inset 0 0 0 2px rgba(74, 222, 128, 0.9) !important;
      }
      .hmw-confirmed-badge {
        display: inline-block;
        margin: 2px 3px;
        padding: 1px 5px;
        border: 1px solid rgba(74, 222, 128, 0.65);
        border-radius: 999px;
        background: rgba(20, 83, 45, 0.92);
        color: #dcfce7;
        font-size: 0.62rem;
        font-weight: 800;
        line-height: 1.25;
        white-space: nowrap;
      }
    `;
    document.head.appendChild(style);
  }

  function clearConfirmReactionElements() {
    document.querySelectorAll('#matrix-head .hmw-confirmed-col, #matrix-foot .hmw-confirmed-col')
      .forEach(cell => cell.classList.remove('hmw-confirmed-col'));
    document.querySelectorAll('#matrix-head .hmw-confirmed-badge, #matrix-foot .hmw-confirmed-badge')
      .forEach(badge => badge.remove());
  }

  function renderConfirmReaction() {
    const reaction = activeConfirmReaction;
    const ctx = resolveCurrentRunContext();
    if (
      !reaction ||
      !ctx ||
      ctx.tKey !== reaction.teamKey ||
      ctx.idx !== reaction.runIndex ||
      ctx.run.weekScope !== reaction.weekScope
    ) return false;

    const headRow = document.querySelector('#matrix-head tr');
    const footRow = document.querySelector('#matrix-foot tr');
    const headCell = headRow && headRow.children[reaction.dayIndex + 1];
    const footCell = footRow && footRow.children[reaction.dayIndex + 1];
    if (!headCell || !footCell) return false;

    clearConfirmReactionElements();
    [headCell, footCell].forEach(cell => {
      cell.classList.add('hmw-confirmed-col');
      if (cell === headCell && cell.querySelector('.hmw-day-confirmed-badge')) return;
      const badge = document.createElement('span');
      badge.className = 'hmw-confirmed-badge';
      badge.textContent = '確定済み';
      cell.appendChild(badge);
    });
    return true;
  }

  window.hmwApplyConfirmReaction = function (dayIndex, options) {
    if (dayIndex !== undefined) {
      const idx = Number(dayIndex);
      const ctx = resolveCurrentRunContext();
      if (!ctx || !Number.isInteger(idx) || idx < 0 || idx > 6) return false;
      const settings = options && typeof options === 'object' ? options : {};
      if (settings.teamKey && settings.teamKey !== ctx.tKey) return false;
      activeConfirmReaction = {
        teamKey: ctx.tKey,
        runIndex: ctx.idx,
        weekScope: ctx.run.weekScope,
        dayIndex: idx
      };
    }
    if (!activeConfirmReaction) return false;
    ensureConfirmReactionStyles();
    return renderConfirmReaction();
  };

  window.hmwClearConfirmReaction = function () {
    activeConfirmReaction = null;
    clearConfirmReactionElements();
    document.querySelectorAll('#matrix-head th.is-confirmed-day')
      .forEach(cell => cell.classList.remove('is-confirmed-day'));
    document.querySelectorAll('#matrix-head .hmw-day-confirmed-badge')
      .forEach(badge => badge.remove());
  };

  function decisionDayKey(dateText) {
    return String(dateText || '')
      .replace(/【[^】]*】\s*$/, '')
      .split(/\s+/)[0];
  }

  function confirmTextWidth(value) {
    let width = 0;
    for (const char of String(value)) {
      const code = char.codePointAt(0);
      const wide =
        (code >= 0x1100 && code <= 0x115f) ||
        code === 0x2329 || code === 0x232a ||
        (code >= 0x2e80 && code <= 0xa4cf && code !== 0x303f) ||
        (code >= 0xac00 && code <= 0xd7a3) ||
        (code >= 0xf900 && code <= 0xfaff) ||
        (code >= 0xfe10 && code <= 0xfe19) ||
        (code >= 0xfe30 && code <= 0xfe6f) ||
        (code >= 0xff00 && code <= 0xff60) ||
        (code >= 0xffe0 && code <= 0xffe6) ||
        (code >= 0x1f300 && code <= 0x1faff) ||
        (code >= 0x20000 && code <= 0x3fffd);
      width += wide ? 2 : 1;
    }
    return width;
  }

  function confirmTableCell(value, width) {
    const text = String(value == null ? '' : value).replace(/[\r\n\t|]/g, ' ');
    return text + ' '.repeat(Math.max(0, width - confirmTextWidth(text)));
  }

  function buildConfirmedDayTable(ctx, dayIndex) {
    if (!ctx || typeof getCurrentCycleDays !== 'function') return '';
    const run = ctx.run;
    const day = getCurrentCycleDays(run.weekScope)[dayIndex];
    if (!day) return '';

    const rows = (run.slots || []).map((slot, idx) => [
      String(idx + 1).padStart(2, '0'),
      slot || `空き枠${idx + 1}`,
      (run.schedule && run.schedule[idx] && run.schedule[idx][dayIndex]) || '未入力'
    ]);
    (run.spots || []).forEach(spot => {
      const details = [spot && spot.name, spot && spot.role, spot && spot.server].filter(Boolean);
      rows.push(['助っ人', details.join(' / ') || '外部助っ人', '〇参加']);
    });

    const headers = ['枠', '参加者', '予定'];
    const widths = headers.map((header, idx) =>
      Math.max(confirmTextWidth(header), ...rows.map(row => confirmTextWidth(row[idx])))
    );
    const border = `+${widths.map(width => '-'.repeat(width + 2)).join('+')}+`;
    const formatRow = row => `| ${row.map((cell, idx) => confirmTableCell(cell, widths[idx])).join(' | ')} |`;
    const teamName = typeof TEAM_META !== 'undefined' && TEAM_META[ctx.tKey]
      ? TEAM_META[ctx.tKey].n
      : ctx.tKey;

    return [
      '```text',
      `${teamName} 次の予定表（${run.weekScope}・${day.label}）`,
      border,
      formatRow(headers),
      border,
      ...rows.map(formatRow),
      border,
      '```'
    ].join('\n');
  }

  async function copyConfirmedDayTable(text) {
    let clipboardError;
    try {
      if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
        throw new Error('Clipboard API is unavailable');
      }
      await navigator.clipboard.writeText(text);
      return true;
    } catch (error) {
      clipboardError = error;
    }

    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.cssText = 'position:fixed;left:-9999px;top:0;';
      document.body.appendChild(textarea);
      try {
        textarea.select();
        if (!document.execCommand('copy')) throw new Error('Legacy clipboard copy failed');
      } finally {
        textarea.remove();
      }
      return true;
    } catch (fallbackError) {
      console.warn('[rudra confirmation] clipboard copy failed:', clipboardError, fallbackError);
      return false;
    }
  }

  function installDecideDayConfirmReaction() {
    const original = window.decideDay;
    if (typeof original !== 'function' || original._hmwConfirmReactionWrapped) return;

    const wrapped = function (dayIndex) {
      const before = resolveCurrentRunContext();
      const wasDecided = Boolean(before && before.run.decided);
      const beforeDayKey = decisionDayKey(before && before.run.date);
      const teamKey = before ? before.tKey : getCurrentTeamKey();
      const teamName = typeof TEAM_META !== 'undefined' && TEAM_META[teamKey]
        ? TEAM_META[teamKey].n
        : teamKey;

      const result = original.apply(this, arguments);
      const finish = (ok) => {
        if (!ok) return;
        const ctx = resolveCurrentRunContext();
        const idx = Number(dayIndex);
        if (!ctx || !ctx.run.decided || !Number.isInteger(idx) || idx < 0 || idx > 6) return;
        const afterDayKey = decisionDayKey(ctx.run.date);
        const isUpdate = Boolean(wasDecided && beforeDayKey && beforeDayKey === afterDayKey);
        const message = `${teamName}の次の予定表が決定しました${isUpdate ? '（更新確定）' : ''}`;
        window.hmwApplyConfirmReaction(idx, { teamKey: teamKey });
        if (typeof window.showToast === 'function') window.showToast(message);
        const tableText = buildConfirmedDayTable(ctx, idx);
        if (tableText) {
          copyConfirmedDayTable(tableText).then(copied => {
            if (!copied && typeof window.showToast === 'function') {
              window.showToast(`⚠️ ${message}。表のコピーに失敗しました。`);
            }
          });
        }
      };

      if (result && typeof result.then === 'function') {
        result.then(ok => finish(ok === true));
        return result;
      }
      finish(result !== false);
      return result;
    };

    wrapped._hmwConfirmReactionWrapped = true;
    window.decideDay = wrapped;
  }

  function runUxEnhancements() {
    bindPtPartyCollapse();
    const cancelConfirmBtn = document.getElementById('hmw-cancel-confirm-btn');
    if (cancelConfirmBtn) {
      const ctx = resolveCurrentRunContext();
      const canCancel = typeof window.isDiscordUser === 'function' &&
        window.isDiscordUser() &&
        Boolean(ctx && ctx.run.decided && !ctx.run.done);
      cancelConfirmBtn.hidden = !canCancel;
    }
    if (typeof syncRudraCompactToggles === 'function') {
      syncRudraCompactToggles();
    }
    polishHeaderAndActionHierarchy();
    bindEditJumpButton();
    injectScheduleUxBar();
    compactInputSections();
    renderCommentHighlights();
    highlightActiveMemberRow();
    renderMemberNotes();
    organizeMyInputFlow();
    polishAdminDrawerLayout();

    const voterSel = document.getElementById('voter-select');
    if (voterSel && voterSel.dataset.hmwHighlightBound !== '1') {
      voterSel.dataset.hmwHighlightBound = '1';
      voterSel.addEventListener('change', () => {
        scheduleUxEnhancements();
      });
    }
    ensureSyncStatusBadge();
    if (typeof window.hmwApplyConfirmReaction === 'function') {
      window.hmwApplyConfirmReaction();
    }
  }

  function scheduleUxEnhancements() {
    if (uxEnhancementScheduled) return;
    uxEnhancementScheduled = true;
    const flush = () => {
      uxEnhancementScheduled = false;
      runUxEnhancements();
    };
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(flush);
    } else {
      setTimeout(flush, 0);
    }
  }

  function wrapRenderHooksOnce() {
    const origRenderAll = window.renderAll;
    if (typeof origRenderAll === 'function' && !origRenderAll._hmwUxWrapped) {
      const wrapped = function () {
        const res = origRenderAll.apply(this, arguments);
        scheduleUxEnhancements();
        return res;
      };
      wrapped._hmwUxWrapped = true;
      window.renderAll = wrapped;
    }

    const origRenderRaidBoard = window.renderRaidBoard;
    if (typeof origRenderRaidBoard === 'function' && !origRenderRaidBoard._hmwUxWrapped) {
      const wrapped = function () {
        const active = document.activeElement;
        const isEditingRudra = Boolean(
          active &&
          active.matches &&
          active.matches('#rudra input, #rudra select, #rudra textarea')
        );
        const hasPending =
          (typeof hmwPendingScheduleEdits !== 'undefined' && hmwPendingScheduleEdits && hmwPendingScheduleEdits.size > 0) ||
          Boolean(typeof window.hmwHasPendingRaidSave === 'function' && window.hmwHasPendingRaidSave());

        const res = origRenderRaidBoard.apply(this, arguments);
        if (!isEditingRudra && !hasPending) {
          scheduleUxEnhancements();
        }
        return res;
      };
      wrapped._hmwUxWrapped = true;
      window.renderRaidBoard = wrapped;
    }
  }

  function ensureSyncStatusBadge() {
    const anchor = document.getElementById('hmw-rudra-compact-bar') || document.getElementById('unentered-members-bar');
    if (!anchor || !anchor.parentNode) return null;
    let badge = document.getElementById('hmw-sync-status-badge');
    if (!badge) {
      badge = document.createElement('span');
      badge.id = 'hmw-sync-status-badge';
      badge.textContent = '☁️ 同期待機中';
      anchor.appendChild(badge);
    }
    badge.classList.add('hmw-sync-status-badge');
    badge.style.visibility = 'visible';

    let actions = document.getElementById('hmw-sync-status-actions');
    if (!actions) {
      actions = document.createElement('span');
      actions.id = 'hmw-sync-status-actions';
      actions.className = 'hmw-sync-status-actions';
      actions.hidden = true;

      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = '再送';
      retry.title = '最新の内容を再送します';
      retry.addEventListener('click', async () => {
        if (typeof window.hmwFlushRaidPatches === 'function' && window.hmwHasPendingRaidSave?.()) {
          const res = await window.hmwFlushRaidPatches();
          if (res && res.ok) {
            syncFailure = false;
            syncSaveRevision = syncInputRevision;
            window.hmwSetSyncStatus('synced', '再送が完了しました');
          }
          return;
        }
        if (typeof window.saveToGAS !== 'function') {
          window.hmwSetSyncStatus('error', '保存処理を利用できません');
          return;
        }
        const res = await window.saveToGAS('raids');
        if (res && res.ok) {
          syncFailure = false;
          syncSaveRevision = syncInputRevision;
          window.hmwSetSyncStatus('synced', '再送が完了しました');
        }
      });

      const reload = document.createElement('button');
      reload.type = 'button';
      reload.textContent = '再読込';
      reload.title = 'ページを再読込して最新データを取得します';
      reload.addEventListener('click', () => {
        if (window.confirm('ページを再読込して最新データを取得します。未保存の内容は失われる可能性があります。')) {
          window.location.reload();
        }
      });

      actions.append(retry, reload);
      anchor.appendChild(actions);
    }
    return badge;
  }

  let floatingSyncHideTimer = null;

  function ensureFloatingSyncPill() {
    let pill = document.getElementById('hmw-floating-sync-pill');
    if (!pill) {
      pill = document.createElement('button');
      pill.type = 'button';
      pill.id = 'hmw-floating-sync-pill';
      pill.setAttribute('role', 'status');
      pill.setAttribute('aria-live', 'polite');
      pill.addEventListener('click', () => {
        const badge = document.getElementById('hmw-sync-status-badge');
        if (badge) badge.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
      document.body.appendChild(pill);
    }
    return pill;
  }

  function updateFloatingSyncPill(mode, text, title) {
    const pill = ensureFloatingSyncPill();
    if (floatingSyncHideTimer) {
      clearTimeout(floatingSyncHideTimer);
      floatingSyncHideTimer = null;
    }

    const rudraActive = Boolean(document.getElementById('rudra')?.classList.contains('active'));
    const badge = document.getElementById('hmw-sync-status-badge');
    const isNarrow = window.innerWidth <= 768;
    const rect = badge ? badge.getBoundingClientRect() : null;
    const badgeOutOfView = !rect || rect.bottom < 0 || rect.top > window.innerHeight;
    const isError = mode === 'error' || mode === 'conflict';

    pill.classList.remove('is-visible', 'is-pending', 'is-saving', 'is-synced', 'is-error');

    if (mode === 'editing') return;
    if (!isError && !rudraActive) return;

    pill.textContent = isError ? `${text}（タップで再送）` : text;
    pill.title = title || '';
    pill.classList.add('is-visible', isError ? 'is-error' : `is-${mode}`);

    // 同期完了後は2.5秒で自動的にフェードアウト
    if (mode === 'synced') {
      floatingSyncHideTimer = setTimeout(() => {
        pill.classList.remove('is-visible');
        floatingSyncHideTimer = null;
      }, 2500);
    }
  }

  window.hmwSetSyncStatus = function (mode, label) {
    if (mode === 'saving') {
      syncFailure = false;
      syncSaveRevision = syncInputRevision;
    }
    if (mode === 'synced') {
      syncFailure = false;
      syncSaveRevision = Math.max(syncSaveRevision, syncInputRevision);
    }
    const badge = ensureSyncStatusBadge();
    if (!badge) return;
    const actions = document.getElementById('hmw-sync-status-actions');
    if (syncFailure && mode !== 'saving' && mode !== 'error' && mode !== 'conflict') return;
    badge.classList.remove('is-editing', 'is-pending', 'is-saving', 'is-error', 'is-synced');
    badge.style.visibility = 'visible';

    if (mode === 'error' || mode === 'conflict') {
      syncFailure = true;
      badge.classList.add('is-error');
      badge.textContent = label && mode === 'conflict' ? `⚠️ ${label}` : '⚠️ 要再送';
      badge.title = label || '保存に失敗しました。再送または再読込してください。';
      if (actions) actions.hidden = false;
      updateFloatingSyncPill(mode, badge.textContent, badge.title);
      return;
    }

    if (mode === 'saving') {
      badge.classList.add('is-saving');
      badge.textContent = label || '保存中…';
      badge.title = label || 'スプレッドシートへ保存しています';
      if (actions) actions.hidden = true;
      updateFloatingSyncPill(mode, badge.textContent, badge.title);
      return;
    }

    if (mode === 'pending') {
      badge.classList.add('is-pending');
      badge.textContent = label ? `⏳ ${label}` : '⏳ 保存待ち…';
      badge.title = label || 'まもなく自動で保存されます';
      if (actions) actions.hidden = true;
      updateFloatingSyncPill(mode, badge.textContent, badge.title);
      return;
    }

    if (mode === 'editing') {
      badge.classList.add('is-editing');
      badge.textContent = '✍️ 記入中';
      badge.title = label || '入力内容を確認・保存してください';
      if (actions) actions.hidden = true;
      updateFloatingSyncPill(mode, badge.textContent, badge.title);
      return;
    }

    badge.classList.add('is-synced');
    const now = new Date();
    const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    badge.textContent = `✅ 同期済み（${time}）`;
    badge.title = label || `同期完了 ${time}`;
    if (actions) actions.hidden = true;
    updateFloatingSyncPill(mode, badge.textContent, badge.title);
  };

  if (document.documentElement.dataset.hmwSyncStatusBound !== '1') {
    document.documentElement.dataset.hmwSyncStatusBound = '1';
    document.addEventListener('focusin', event => {
      const target = event.target;
      if (!target || !target.matches || !target.matches('#rudra input, #rudra select, #rudra textarea')) return;
      window.hmwSetSyncStatus('editing');
    });
    ['input', 'change'].forEach(eventName => {
      document.addEventListener(eventName, event => {
        const target = event.target;
        if (!target || !target.matches || !target.matches('#rudra input, #rudra select, #rudra textarea')) return;
        syncInputRevision += 1;
        window.hmwSetSyncStatus('editing');
      }, true);
    });
  }

  window.hmwRunUxEnhancements = runUxEnhancements;
  window.hmwScheduleUxEnhancements = scheduleUxEnhancements;
  window.hmwEnsureSlotMetaRow = ensureSlotMetaRow;
  window.hmwCreateCommentBadgeElement = createCommentBadgeElement;
  window.hmwExtractPureSlotNameFromCell = extractPureSlotNameFromCell;
  wrapRenderHooksOnce();
  installDecideDayConfirmReaction();
  installDecideDayClickConfirmation();

  window.addEventListener('DOMContentLoaded', () => {
    wrapRenderHooksOnce();
    setTimeout(() => {
      runUxEnhancements();
    }, 250);
  });
})();

(() => {
  const DIFF_PREF_OPTIONS = ['', 'イージー', 'ノーマル', 'ハード'];
  const DIFF_PREF_META = {
    '': { label: '未指定', short: '', color: '#cbd5e1', bg: 'rgba(51,65,85,0.65)', border: 'rgba(148,163,184,0.4)' },
    'イージー': { label: '🟢簡単', short: '簡単', color: '#86efac', bg: 'rgba(22,163,74,0.22)', border: 'rgba(74,222,128,0.55)' },
    'ノーマル': { label: '🔵普通', short: '普通', color: '#93c5fd', bg: 'rgba(37,99,235,0.22)', border: 'rgba(96,165,250,0.55)' },
    'ハード': { label: '🔴難しい', short: '難しい', color: '#fca5a5', bg: 'rgba(225,29,72,0.22)', border: 'rgba(251,113,133,0.55)' }
  };

  function ensureDiffPrefs(run) {
    if (!run) return {};
    if (!run.diffPrefs || typeof run.diffPrefs !== 'object') {
      run.diffPrefs = {};
    }
    return run.diffPrefs;
  }

  function setSlotDiffPref(slotIdx, nextVal) {
    if (typeof requireDiscordLogin === 'function' && !requireDiscordLogin('難易度希望タグの変更')) return;
    if (typeof getActiveRun !== 'function' || typeof state === 'undefined') return;
    const run = getActiveRun(state.curT);
    const prefs = ensureDiffPrefs(run);
    const key = String(slotIdx);
    const normalized = DIFF_PREF_OPTIONS.includes(nextVal) ? nextVal : '';

    if (normalized) prefs[key] = normalized;
    else delete prefs[key];

    if (typeof saveToGAS === 'function') {
      void saveToGAS('raids');
    } else if (typeof renderRaidBoard === 'function') {
      renderRaidBoard();
    }
    if (typeof showToast === 'function') {
      const meta = DIFF_PREF_META[normalized] || DIFF_PREF_META[''];
      showToast(`🎯 枠${Number(slotIdx) + 1}の難易度希望：${meta.label}`);
    }
  }

  window.cycleSlotDiffPref = function (slotIdx) {
    if (typeof getActiveRun !== 'function' || typeof state === 'undefined') return;
    const run = getActiveRun(state.curT);
    const prefs = ensureDiffPrefs(run);
    const cur = prefs[String(slotIdx)] || '';
    const next = DIFF_PREF_OPTIONS[(DIFF_PREF_OPTIONS.indexOf(cur) + 1) % DIFF_PREF_OPTIONS.length];
    setSlotDiffPref(slotIdx, next);
  };

  function decorateRudraDiffTags() {
    document.querySelectorAll('.hmw-diff-pref-btn').forEach(btn => btn.remove());
    document.querySelectorAll('.hmw-slot-meta-row').forEach(row => {
      if (row.children.length === 0) row.remove();
    });
    const picker = document.getElementById('hmw-active-diff-picker');
    if (picker) picker.remove();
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
      if (typeof window.hmwScheduleUxEnhancements === 'function') {
        window.hmwScheduleUxEnhancements();
      } else {
        safeRunUxEnhancements();
      }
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
      .replace(/👑/g, ' ')
      .replace(/[（(][^）)]*[）)]/g, ' ')
      .replace(/★自分|自分|×/g, ' ')
      .replace(/^空き枠\d+$/, '')
      .replace(/\s+/g, '')
      .trim()
      .toLowerCase();
    if (!base) return '';

    if (typeof state !== 'undefined' && state && Array.isArray(state.members)) {
      const matches = state.members.filter(m => {
        const candidates = [m.name, m.searchName]
          .concat(Array.isArray(m.subChars) ? m.subChars.flatMap(s => [s && s.name, s && s.searchName]) : [])
          .map(v => String(v || '').replace(/👑/g, '').replace(/[（(][^）)]*[）)]/g, '').replace(/\s+/g, '').trim().toLowerCase())
          .filter(Boolean);
        return candidates.includes(base);
      });
      if (matches.length === 1) {
        const m = matches[0];
        if (m.discordId) return `dc_${String(m.discordId)}`;
        if (m.id) return `mem_${String(m.id)}`;
        return `name_${String(m.name || base).trim().toLowerCase()}`;
      }
      if (matches.length > 1) {
        return `name_${base}`;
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
      .replace(/👑/g, '')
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
    if (!run) return;

    let allComments = {};
    try {
      allComments = JSON.parse(localStorage.getItem('hmw_rudra_member_comments_v1') || '{}');
    } catch (e) {
      allComments = {};
    }

    const memos = run.memos || {};
    const tbody = document.getElementById('matrix-body');
    if (!tbody) return;

    tbody.querySelectorAll('tr').forEach(tr => {
      const nameCell = tr.querySelector('td.sticky-col');
      if (!nameCell) return;
      const rawText = typeof window.hmwExtractPureSlotNameFromCell === 'function'
        ? window.hmwExtractPureSlotNameFromCell(nameCell)
        : ((nameCell.firstChild && nameCell.firstChild.textContent) || nameCell.textContent || '').replace(/👑/g, '').trim();
      const keys = collectMatchedCommentKeys(rawText, allComments, memos);
      const matchedMemo = keys
        .map(k => (typeof memos[k] === 'string' ? memos[k] : ''))
        .find(v => v.trim());

      let badge = nameCell.querySelector('.hmw-member-comment-badge');
      if (matchedMemo) {
        if (badge) badge.remove();
        badge = typeof window.hmwCreateCommentBadgeElement === 'function'
          ? window.hmwCreateCommentBadgeElement(matchedMemo.trim())
          : document.createElement('div');
        if (!badge.className) badge.className = 'hmw-member-comment-badge';
        badge.textContent = `💬 ${matchedMemo.trim()}`;
        nameCell.appendChild(badge);
      } else if (badge) {
        badge.remove();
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

(() => {
  const FLOAT_ID = 'hmw-floating-user-badge';
  let observer = null;
  let headerVisible = true;

  function ensureFloatingBadge() {
    let el = document.getElementById(FLOAT_ID);
    if (!el) {
      el = document.createElement('button');
      el.type = 'button';
      el.id = FLOAT_ID;
      el.className = 'hmw-floating-user-badge';
      el.title = 'クリックでページ上部へ戻る';
      el.hidden = true;
      el.addEventListener('click', () => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
      document.body.appendChild(el);
    }
    return el;
  }

  function updateFloatingVisibility() {
    const header = document.querySelector('.glass-header');
    const sourceBadge = document.getElementById('user-badge');
    const appContent = document.getElementById('app-content');
    const badge = ensureFloatingBadge();

    const appVisible = appContent && window.getComputedStyle(appContent).display !== 'none';
    const text = sourceBadge ? (sourceBadge.textContent || '').trim() : '';

    if (!appVisible || !text) {
      badge.hidden = true;
      return;
    }

    badge.textContent = text;

    if (!header) {
      headerVisible = window.scrollY > 120;
    } else if (!observer) {
      const rect = header.getBoundingClientRect();
      headerVisible = rect.bottom > 8;
    }

    badge.hidden = headerVisible;
  }

  function bindHeaderObserver() {
    const header = document.querySelector('.glass-header');
    if (!header || typeof IntersectionObserver !== 'function') return;
    if (observer) observer.disconnect();

    observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        headerVisible = Boolean(entry && entry.isIntersecting);
        updateFloatingVisibility();
      },
      { threshold: 0 }
    );
    observer.observe(header);
  }

  window.addEventListener('DOMContentLoaded', () => {
    bindHeaderObserver();
    updateFloatingVisibility();
  });
  window.addEventListener('scroll', updateFloatingVisibility, { passive: true });
  window.addEventListener('resize', updateFloatingVisibility, { passive: true });

  const prevRenderAll = window.renderAll;
  if (typeof prevRenderAll === 'function' && !prevRenderAll.__hmwFloatBadgeWrapped) {
    const wrapped = function () {
      const res = prevRenderAll.apply(this, arguments);
      bindHeaderObserver();
      updateFloatingVisibility();
      return res;
    };
    wrapped.__hmwFloatBadgeWrapped = true;
    window.renderAll = wrapped;
  }
})();

(() => {
  const BAR_ID = 'hmw-member-filter-bar';
  const JOBS = ['all', 'グラ', 'テン', 'レンジ', 'アサ', 'ソサ', 'スピ', 'クレ', 'チャン', 'ファイター'];
  const FALLBACK_FULL_NAMES = {
    'グラ': 'グラディエーター',
    'テン': 'テンプラー',
    'レンジ': 'レンジャー',
    'アサ': 'アサシン',
    'ソサ': 'ソーサラー',
    'スピ': 'スピリットマスター',
    'クレ': 'クレリック',
    'チャン': 'チャンター',
    '拳': 'ファイター',
    'ファイター': 'ファイター'
  };

  function getJobDisplayLabel(job) {
    if (job === 'all') return '全職種';
    if (typeof getJobFullName === 'function') return getJobFullName(job);
    return FALLBACK_FULL_NAMES[job] || job;
  }

  function syncMemberFilterBar() {
    const membersPage = document.getElementById('members');
    const summary = document.getElementById('member-role-summary');
    if (!membersPage || !summary || !summary.parentNode) return;

    let bar = document.getElementById(BAR_ID);
    if (!bar) {
      bar = document.createElement('div');
      bar.id = BAR_ID;
      bar.className = 'hmw-member-filter-bar';
      bar.innerHTML = `
        <select id="hmw-member-job-select" class="hmw-member-job-select" aria-label="職種で絞り込み">
          ${JOBS.map(j => `<option value="${j}">${getJobDisplayLabel(j)}</option>`).join('')}
        </select>
        <button type="button" class="btn-glass" id="hmw-member-filter-reset">リセット</button>
      `;
      summary.parentNode.insertBefore(bar, summary.nextSibling);

      const select = bar.querySelector('#hmw-member-job-select');
      const reset = bar.querySelector('#hmw-member-filter-reset');

      select.addEventListener('change', () => {
        if (typeof state === 'undefined') return;
        state.memberJobFilter = select.value;
        if (typeof renderMembersTable === 'function') renderMembersTable();
      });

      reset.addEventListener('click', () => {
        if (typeof state === 'undefined') return;
        state.memberSearchQuery = '';
        state.memberJobFilter = 'all';
        select.value = 'all';
        if (typeof renderMembersTable === 'function') renderMembersTable();
      });
    }

    if (typeof state !== 'undefined') {
      const select = document.getElementById('hmw-member-job-select');
      if (select && document.activeElement !== select) {
        select.value = state.memberJobFilter || 'all';
      }
    }
  }

  const prevRenderMembers = window.renderMembersTable;
  if (typeof prevRenderMembers === 'function' && !prevRenderMembers.__hmwFilterWrapped) {
    const wrapped = function () {
      const res = prevRenderMembers.apply(this, arguments);
      syncMemberFilterBar();
      return res;
    };
    wrapped.__hmwFilterWrapped = true;
    window.renderMembersTable = wrapped;
  }

  window.addEventListener('DOMContentLoaded', () => {
    setTimeout(syncMemberFilterBar, 250);
  });
})();