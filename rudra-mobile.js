/* rudra-mobile.js - スマホ向けルドラ編成パネル操作補助（#rudra-edit-details 準拠） */
(function () {
  const isMobile = () => window.matchMedia('(max-width: 768px)').matches;

  function getDrawer() {
    return document.querySelector('#rudra #rudra-edit-details');
  }

  function closeDrawerIfOpen() {
    if (!isMobile()) return;
    const drawer = getDrawer();
    if (!drawer) return;
    if (drawer.open) {
      drawer.open = false;
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    const drawer = getDrawer();
    if (!drawer) return;

    drawer.addEventListener('click', (e) => {
      if (!isMobile()) return;
      const target = e.target.closest('button');
      if (!target) return;
      if (target.id === 'save-base-btn' || target.id === 'reset-week-btn') {
        setTimeout(closeDrawerIfOpen, 120);
      }
    });
  });
})();