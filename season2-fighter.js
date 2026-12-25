/* season2-fighter.js - 新クラス「ファイター」対応＆仮称「拳」の整理 */
(function () {
  function registerFighterJob() {
    // 1. JOB_LIST から「拳」を削除し、「ファイター」を追加
    if (typeof JOB_LIST !== 'undefined' && Array.isArray(JOB_LIST)) {
      for (let i = JOB_LIST.length - 1; i >= 0; i--) {
        if (String(JOB_LIST[i]).includes('拳')) {
          JOB_LIST.splice(i, 1);
        }
      }
      if (!JOB_LIST.includes('ファイター')) {
        JOB_LIST.push('ファイター');
      }
    }

    // 2. HTML側（新規登録フォーム等）の <select> から「拳」の選択肢を削除し「ファイター」を補完
    document.querySelectorAll('select').forEach(sel => {
      const opts = Array.from(sel.options);
      const isJobSelect = opts.some(o =>
        ['ソード', 'シールド', '弓', '殺', 'スペル', 'スピリット', 'キュア', 'チャント', 'ファイター'].some(k =>
          (o.value + o.text).includes(k)
        )
      );
      if (!isJobSelect) return;

      opts.forEach(o => {
        if ((o.value + o.text).includes('拳')) {
          o.remove();
        }
      });

      const hasFighter = Array.from(sel.options).some(o => o.value === 'ファイター' || o.text === 'ファイター');
      if (!hasFighter) {
        const opt = document.createElement('option');
        opt.value = 'ファイター';
        opt.textContent = 'ファイター';
        sel.appendChild(opt);
      }
    });

    // 3. 既存の「拳」データを自動で「ファイター」へ変換
    if (typeof window.normalizeJob === 'function' && !window.normalizeJob._hmwFighterPatched) {
      const origNormalize = window.normalizeJob;
      window.normalizeJob = function (job) {
        if (String(job || '').includes('拳')) return 'ファイター';
        return origNormalize.apply(this, arguments);
      };
      window.normalizeJob._hmwFighterPatched = true;
    }

    // 4. 役割判定（火力：dps）にファイターを含める
    if (typeof window.getJobRole === 'function' && !window.getJobRole._hmwFighterPatched) {
      const origGetJobRole = window.getJobRole;
      window.getJobRole = function (job) {
        if (String(job || '').includes('ファイター') || String(job || '').includes('拳')) {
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
