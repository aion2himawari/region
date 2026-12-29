/* member-claim-guard.js - 代理登録「自分にする」誤操作・重複紐づけ防止ガード */
(function () {
  function hasAlreadyClaimedMember() {
    if (typeof state === 'undefined' || !state || !state.user) return false;
    if (state.user.type !== 'discord' || !state.user.id) return false;
    const myId = String(state.user.id);
    return Array.isArray(state.members) && state.members.some(m => m && String(m.discordId) === myId);
  }

  function hideExtraClaimButtons() {
    if (!hasAlreadyClaimedMember()) return;
    document.querySelectorAll('#all-members button').forEach(btn => {
      if ((btn.textContent || '').includes('自分にする')) {
        btn.style.display = 'none';
      }
    });
  }

  function hmwNormalizeJob(job) {
    return typeof normalizeJob === 'function' ? normalizeJob(job || 'グラ') : (job || 'グラ');
  }

  function hmwNormalizeTeam(team) {
    return typeof normalizeTeamKey === 'function' ? normalizeTeamKey(team || 'aka') : (team || 'aka');
  }

  function hmwPureName(name) {
    return String(name || '').replace(/[\(（][^\)）]*[\)）]\s*$/g, '').trim();
  }

  function hmwFindMemberMatch(charName) {
    const target = hmwPureName(charName).toLowerCase();
    if (!target || typeof state === 'undefined' || !Array.isArray(state.members)) return null;
    return state.members.find(m => {
      if (!m) return false;
      if (hmwPureName(m.name).toLowerCase() === target) return true;
      if (m.searchName && hmwPureName(m.searchName).toLowerCase() === target) return true;
      return Array.isArray(m.subChars) && m.subChars.some(s =>
        hmwPureName(s.name).toLowerCase() === target ||
        (s.searchName && hmwPureName(s.searchName).toLowerCase() === target)
      );
    }) || null;
  }

  function hmwAssignEmptySlot(run, slotLabel) {
    if (!run || !Array.isArray(run.slots) || !slotLabel) return '枠なし';
    if (typeof getOwnerKeyFromSlot === 'function') {
      const owner = getOwnerKeyFromSlot(slotLabel);
      const dup = run.slots.findIndex(s => s && (s === slotLabel || getOwnerKeyFromSlot(s) === owner));
      if (dup !== -1) return '同一枠あり';
    }
    const sel = (typeof state.selectedSlotIdx === 'number' && !run.slots[state.selectedSlotIdx])
      ? state.selectedSlotIdx
      : run.slots.findIndex(s => !s);
    if (sel === -1) return '空き枠なし';
    run.slots[sel] = slotLabel;
    return `第${sel < 5 ? 1 : 2}PT・${(sel % 5) + 1}番`;
  }

  async function hmwPromoteSpotToMember(opts) {
    if (typeof state === 'undefined' || !state) return;
    const teamKey = hmwNormalizeTeam(opts.teamKey || state.curT || 'aka');
    const run = typeof getActiveRun === 'function'
      ? getActiveRun(teamKey)
      : (state.raids && state.raids[teamKey] && state.raids[teamKey].runs[0]);
    const charName = String(opts.charName || '').trim();
    if (!charName) return;

    const job = hmwNormalizeJob(opts.job);
    const targetTeam = hmwNormalizeTeam(opts.targetTeam || teamKey);
    const note = String(opts.note || '').trim();
    const match = hmwFindMemberMatch(charName);

    let modeLabel = '新規登録';
    if (opts.asSub && match) {
      if (!Array.isArray(match.subChars)) match.subChars = [];
      match.subChars.push({ name: charName, searchName: '', job, team: targetTeam });
      modeLabel = `サブ追加(${match.name})`;
    } else if (match && !opts.forceNew) {
      alert(`すでに名簿に「${match.name}」関連の登録があります。既存メンバーのサブとして追加する場合はサブ追加を選んでください。`);
      return;
    } else {
      if (!Array.isArray(state.members)) state.members = [];
      state.members.push({
        id: 'm_' + Date.now(),
        name: charName,
        searchName: '',
        mainJob: job,
        mainTeam: targetTeam,
        subChars: [],
        comment: note,
        discordId: ''
      });
    }

    const slotResult = opts.assignSlot ? hmwAssignEmptySlot(run, `${charName}(${job})`) : '枠未反映';
    if (opts.spotObj) {
      hmwRemoveSpotAcrossTeam(teamKey, run, opts.spotIndex, opts.spotObj);
    }

    if (!Array.isArray(state.logs)) state.logs = [];
    const now = typeof getJstNow === 'function' ? getJstNow() : new Date();
    const tName = (typeof TEAM_META !== 'undefined' && TEAM_META[targetTeam]) ? TEAM_META[targetTeam].n : targetTeam;
    state.logs.unshift({
      team: tName,
      msg: `【昇格】${charName}(${job}) → ${tName}（${modeLabel} / ${slotResult}）`,
      time: `${now.getMonth() + 1}/${now.getDate()} ${now.toTimeString().slice(0, 5)}`
    });

    if (typeof window.hmwEnqueueRaidPatch === 'function' && typeof window.hmwFlushRaidPatches === 'function') {
      const targetRunIdx = (state.raids && state.raids[teamKey] && typeof state.raids[teamKey].curRun === 'number')
        ? state.raids[teamKey].curRun
        : 0;
      if (opts.spotObj) {
        window.hmwEnqueueRaidPatch({
          op: 'removeSpot',
          teamKey,
          runIdx: targetRunIdx,
          spotName: opts.spotObj.name || ''
        });
      }
      if (opts.assignSlot && slotResult !== '枠なし' && slotResult !== '同一枠あり' && slotResult !== '空き枠なし' && run && Array.isArray(run.slots)) {
        const assignedIdx = run.slots.findIndex(s => s === `${charName}(${job})`);
        if (assignedIdx !== -1) {
          window.hmwEnqueueRaidPatch({
            op: 'setSlot',
            teamKey,
            runIdx: targetRunIdx,
            slotIdx: assignedIdx,
            expectedPrev: '',
            value: `${charName}(${job})`
          });
        }
      }
      await window.hmwFlushRaidPatches();
    }

    if (typeof saveToGAS === 'function') {
      await saveToGAS({ section: 'all' });
    } else if (typeof saveLocalBackup === 'function') {
      saveLocalBackup();
    }
    if (typeof renderAll === 'function') {
      renderAll();
    }
    if (typeof showToast === 'function') {
      showToast(`🌻 ${charName}(${job}) を昇格しました（${slotResult}）`);
    }
  }

  function hmwRemoveSpotAcrossTeam(teamKey, currentRun, spotIndex, spotObj) {
    const targetName = hmwPureName(spotObj && spotObj.name).toLowerCase();
    const isSameSpot = sp => sp && targetName && hmwPureName(sp.name).toLowerCase() === targetName;

    if (currentRun && Array.isArray(currentRun.spots)) {
      if (typeof spotIndex === 'number' && currentRun.spots[spotIndex] === spotObj) {
        currentRun.spots.splice(spotIndex, 1);
      } else {
        currentRun.spots = currentRun.spots.filter(sp => !isSameSpot(sp));
      }
    }

    const td = state && state.raids && state.raids[teamKey];
    if (td && Array.isArray(td.runs)) {
      td.runs.forEach(r => {
        if (!r || r === currentRun || r.done || !Array.isArray(r.spots)) return;
        r.spots = r.spots.filter(sp => !isSameSpot(sp));
      });
    }
  }

  function hmwCanPromoteSpot() {
    return typeof isAdminUser === 'function' && isAdminUser();
  }

  function hmwOpenPromoteDialog(spotIndex) {
    if (!hmwCanPromoteSpot()) {
      alert('助っ人の固定メンバー昇格は管理者のみ実行できます。');
      return;
    }
    if (typeof state === 'undefined' || !state) return;
    const teamKey = hmwNormalizeTeam(state.curT || 'aka');
    const run = typeof getActiveRun === 'function'
      ? getActiveRun(teamKey)
      : (state.raids && state.raids[teamKey] && state.raids[teamKey].runs[0]);
    const spots = (run && Array.isArray(run.spots)) ? run.spots : [];
    const spotObj = spots[spotIndex];
    if (!spotObj) return;

    const charName = String(spotObj.name || '').trim();
    if (!charName) return;

    const defaultJob = hmwNormalizeJob(spotObj.role || 'グラ');
    const inputJob = prompt(
      `「${charName}」を固定メンバーへ昇格します。\n職を入力してください（例：グラ / テン / レンジ / アサ / ソサ / スピ / クレ / チャン / ファイター）`,
      defaultJob
    );
    if (inputJob === null) return;

    const inputTeam = prompt(
      `所属組を入力してください（aka:紅組 / shiro:白組 / niji:虹組 / none:ルドラ未所属 / nohelp:ヘルプ組なし）`,
      teamKey
    );
    if (inputTeam === null) return;

    const existing = hmwFindMemberMatch(charName);
    let asSub = false;
    let forceNew = false;

    if (existing) {
      asSub = confirm(
        `名簿に「${existing.name}」と一致・関連する登録が見つかりました。\n「OK」を押すと既存メンバーのサブキャラとして追加します。\n「キャンセル」を押すと新規登録/確認へ進みます。`
      );
      if (!asSub) {
        forceNew = confirm('既存メンバーとは別の新規固定メンバーとして登録しますか？');
        if (!forceNew) return;
      }
    }

    const assignSlot = confirm('現在のルドラ編成ボードの空き枠へも反映しますか？');
    const note = asSub ? '' : (prompt('一言メモ（任意・空欄可）', spotObj.server ? `元助っ人(${spotObj.server})` : '元助っ人') ?? '');

    void hmwPromoteSpotToMember({
      teamKey,
      spotIndex,
      spotObj,
      charName,
      job: inputJob.trim() || defaultJob,
      targetTeam: inputTeam.trim() || teamKey,
      asSub,
      forceNew,
      assignSlot,
      note
    });
  }

  function hmwInjectSpotPromoteButtons() {
    const tbody = document.getElementById('matrix-body');
    if (!tbody || typeof state === 'undefined' || !state) return;
    if (!hmwCanPromoteSpot()) {
      tbody.querySelectorAll('.hmw-promote-spot-btn').forEach(btn => btn.remove());
      return;
    }
    const teamKey = hmwNormalizeTeam(state.curT || 'aka');
    const run = typeof getActiveRun === 'function'
      ? getActiveRun(teamKey)
      : (state.raids && state.raids[teamKey] && state.raids[teamKey].runs[0]);
    const spots = (run && Array.isArray(run.spots)) ? run.spots : [];
    if (!spots.length) return;

    const rows = Array.from(tbody.querySelectorAll('tr'));
    const spotRows = rows.filter(tr => (tr.textContent || '').includes('〇助っ人'));
    spotRows.forEach((tr, idx) => {
      if (!spots[idx]) return;
      const cell = tr.querySelector('td.sticky-col') || tr.querySelector('td');
      if (!cell || cell.querySelector('.hmw-promote-spot-btn')) return;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-sm hmw-promote-spot-btn';
      btn.style.marginLeft = '4px';
      btn.style.padding = '1px 6px';
      btn.style.fontSize = '0.7rem';
      btn.textContent = '昇格';
      btn.onclick = (e) => {
        e.stopPropagation();
        hmwOpenPromoteDialog(idx);
      };
      cell.appendChild(btn);
    });
  }

  function hmwInjectMembersPromoteHint() {
    if (!hmwCanPromoteSpot()) {
      const existingBar = document.getElementById('hmw-members-promote-bar');
      if (existingBar) existingBar.remove();
      return;
    }
    const wrap = document.getElementById('all-members');
    if (!wrap || !wrap.parentNode || typeof state === 'undefined' || !state) return;
    const teamKey = hmwNormalizeTeam(state.curT || 'aka');
    const run = typeof getActiveRun === 'function'
      ? getActiveRun(teamKey)
      : (state.raids && state.raids[teamKey] && state.raids[teamKey].runs[0]);
    const spots = (run && Array.isArray(run.spots)) ? run.spots : [];

    let bar = document.getElementById('hmw-members-promote-bar');
    if (!spots.length) {
      if (bar) bar.remove();
      return;
    }

    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'hmw-members-promote-bar';
      bar.className = 'role-summary-bar mb-10';
      wrap.parentNode.insertBefore(bar, wrap);
    }

    bar.innerHTML = `<span style="font-size:0.8rem;font-weight:700;">🤝 現在のルドラ助っ人枠（${spots.length}名）：</span>` +
      spots.map((sp, i) => `<button type="button" class="btn btn-sm" style="margin-left:4px;" data-hmw-spot-idx="${i}">⬆ ${sp.name || '助っ人'}を昇格</button>`).join('');

    bar.querySelectorAll('[data-hmw-spot-idx]').forEach(btn => {
      btn.onclick = () => hmwOpenPromoteDialog(Number(btn.dataset.hmwSpotIdx));
    });
  }

  function hmwUpgradeSpotRoleSelect() {
    const roles = ['グラ', 'テン', 'レンジ', 'アサ', 'ソサ', 'スピ', 'クレ', 'チャン', '拳', 'ファイター'];
    const inputs = document.querySelectorAll('input');

    inputs.forEach(el => {
      if (el.dataset.hmwRoleSelect === '1') return;

      const ph = (el.getAttribute('placeholder') || '').trim();
      const isRoleInput = ph.includes('職') || ph === 'クレ';
      if (!isRoleInput) return;

      const parent = el.parentElement;
      const box = el.closest('section, div, form');
      const nearText = ((box && box.textContent) || (parent && parent.textContent) || '');
      if (!nearText.includes('外部助っ人を追加') && !nearText.includes('+ 追加')) return;

      const select = document.createElement('select');
      select.id = el.id || '';
      select.className = el.className || '';
      select.dataset.hmwRoleSelect = '1';

      const currentVal = hmwNormalizeJob(el.value || 'クレ');
      const options = currentVal && !roles.includes(currentVal) ? [currentVal, ...roles] : roles;
      options.forEach(r => {
        const opt = document.createElement('option');
        opt.value = r;
        opt.textContent = r;
        if (r === currentVal) opt.selected = true;
        select.appendChild(opt);
      });

      el.replaceWith(select);
    });
  }

  function installClaimGuard() {
    if (typeof window.renderRaidBoard === 'function' && !window.renderRaidBoard._hmwPromoteGuarded) {
      const origRaidBoard = window.renderRaidBoard;
      window.renderRaidBoard = function () {
        const res = origRaidBoard.apply(this, arguments);
        hmwInjectSpotPromoteButtons();
        hmwUpgradeSpotRoleSelect();
        return res;
      };
      window.renderRaidBoard._hmwPromoteGuarded = true;
    }

    if (typeof window.renderMembersTable === 'function' && !window.renderMembersTable._hmwClaimGuarded) {
      const origRender = window.renderMembersTable;
      window.renderMembersTable = function () {
        const res = origRender.apply(this, arguments);
        hmwInjectMembersPromoteHint();
        hideExtraClaimButtons();
        return res;
      };
      window.renderMembersTable._hmwClaimGuarded = true;
    }

    if (typeof window.claimMember === 'function' && !window.claimMember._hmwClaimGuarded) {
      const origClaim = window.claimMember;
      window.claimMember = function (memberId) {
        if (hasAlreadyClaimedMember()) {
          alert('すでにあなたのDiscordアカウントと紐づいたキャラが登録されているため、他のメンバーを「自分にする」ことはできません。');
          hideExtraClaimButtons();
          return;
        }
        const target = Array.isArray(state.members) ? state.members.find(m => m && m.id === memberId) : null;
        const targetName = target ? target.name : 'このメンバー';
        if (!confirm(`「${targetName}」をあなたのDiscordアカウントに紐づけますか？\n（※一度紐づけると、他のメンバーは押せなくなります）`)) {
          return;
        }
        return origClaim.apply(this, arguments);
      };
      window.claimMember._hmwClaimGuarded = true;
    }

    hmwInjectSpotPromoteButtons();
    hmwUpgradeSpotRoleSelect();
    hmwInjectMembersPromoteHint();
    hideExtraClaimButtons();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', installClaimGuard);
  } else {
    installClaimGuard();
  }
})();