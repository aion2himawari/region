/* rudra-mobile.js - スマホ向けルドラ編成パネル操作補助（前半） */
(function () {
  const isMobile = () => window.matchMedia('(max-width: 768px)').matches;

  function getDrawer() {
    return document.querySelector('#rudra #admin-drawer');
  }

  function getToggleBtn() {
    return document.querySelector('#rudra #toggle-admin-btn');
  }

  function closeDrawerIfOpen() {
    if (!isMobile()) return;
    const drawer = getDrawer();
    const toggleBtn = getToggleBtn();
    if (!drawer) return;
    const isOpen = drawer.style.display !== 'none' && drawer.offsetParent !== null;
    if (isOpen && toggleBtn) {
      toggleBtn.click();
    } else if (isOpen) {
      drawer.style.display = 'none';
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