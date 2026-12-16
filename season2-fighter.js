/* season2-fighter.js - 新クラス「ファイター」対応 */
(function () {
  function registerFighterJob() {
    if (typeof JOB_LIST !== 'undefined' && Array.isArray(JOB_LIST)) {
      if (!JOB_LIST.includes('ファイター')) {
        JOB_LIST.push('ファイター');
      }
    }

    if (typeof window.getJobRole === 'function' && !window.getJobRole._hmwFighterPatched) {
      const origGetJobRole = window.getJobRole;
      window.getJobRole = function (job) {
        if (String(job || '').includes('ファイター')) {
          return 'dps';
        }
        return origGetJobRole.apply(this, arguments);
      };
      window.getJobRole._hmwFighterPatched = true;
    }

    if (typeof window.renderMembersTable === 'function') {
      window.renderMembersTable();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(registerFighterJob, 150));
  } else {
    setTimeout(registerFighterJob, 150);
  }
})();
