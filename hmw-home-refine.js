(() => {
  const syncHomeSummary = () => {
    const home = document.getElementById('home');
    if (!home) return;
    // 「全組予定速報」バーを探し、確定日程が1つもなければ非表示にする
    const bars = home.querySelectorAll('.glass-panel, .bento-card');
    bars.forEach(el => {
      const txt = el.textContent || '';
      if (txt.includes('全組予定速報')) {
        const hasConfirmed = txt.includes('確定') && !txt.includes('日程未定');
        el.style.display = hasConfirmed ? '' : 'none';
      }
    });
  };

  window.addEventListener('DOMContentLoaded', () => {
    syncHomeSummary();
    setTimeout(syncHomeSummary, 800);
    setTimeout(syncHomeSummary, 2500);
  });
})();
