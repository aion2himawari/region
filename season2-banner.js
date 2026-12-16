/* season2-banner.js - シーズン2開幕見出しバナー（5日間限定表示） */
(function () {
  // 2026年12月16日〜12月21日 23:59:59（JST）まで表示
  const EXPIRE_TIME = new Date('2026-12-21T23:59:59+09:00').getTime();

  function injectSeason2Banner() {
    if (Date.now() > EXPIRE_TIME) return;
    if (document.getElementById('hmw-season2-banner')) return;

    const target =
      document.querySelector('#home .card, #home section, #home > div') ||
      document.querySelector('main .card, main > div');
    if (!target || !target.parentNode) return;

    const banner = document.createElement('div');
    banner.id = 'hmw-season2-banner';
    banner.style.cssText = [
      'margin: 0 0 12px 0',
      'padding: 12px 16px',
      'border-radius: 12px',
      'background: linear-gradient(135deg, rgba(250, 204, 21, 0.22), rgba(245, 158, 11, 0.12))',
      'border: 1px solid rgba(250, 204, 21, 0.55)',
      'box-shadow: 0 4px 14px rgba(0, 0, 0, 0.18)',
      'display: flex',
      'flex-wrap: wrap',
      'align-items: center',
      'justify-content: space-between',
      'gap: 8px'
    ].join(';');

    banner.innerHTML = `
      <div style="display:flex;align-items:center;gap:10px;min-width:0;">
        <span style="font-size:1.35rem;line-height:1;">🌻</span>
        <div>
          <div style="font-size:0.98rem;font-weight:900;color:#fef08a;letter-spacing:0.03em;">
            ✨ AION2 シーズン2が始まりました！
          </div>
          <div style="font-size:0.75rem;color:#e2e8f0;margin-top:2px;">
            新クラス「ファイター」＆新ダンジョン実装！今シーズンもレギオン【向日葵】で楽しく攻略していきましょう！
          </div>
        </div>
      </div>
      <span style="font-size:0.7rem;font-weight:800;padding:3px 9px;border-radius:999px;background:rgba(250,204,21,0.22);border:1px solid rgba(250,204,21,0.5);color:#fef08a;white-space:nowrap;">
        SEASON 2
      </span>
    `;

    target.parentNode.insertBefore(banner, target);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectSeason2Banner);
  } else {
    injectSeason2Banner();
  }
})();
