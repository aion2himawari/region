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

  function installClaimGuard() {
    if (typeof window.renderMembersTable === 'function' && !window.renderMembersTable._hmwClaimGuarded) {
      const origRender = window.renderMembersTable;
      window.renderMembersTable = function () {
        const res = origRender.apply(this, arguments);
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

    hideExtraClaimButtons();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', installClaimGuard);
  } else {
    installClaimGuard();
  }
})();
