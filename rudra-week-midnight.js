/* rudra-week-midnight.js - 0時基準で週表示を切り替える補助スクリプト */
(function () {
  window.getCurrentCycleDays = function (weekScope) {
    const jst = getJstNow();
    const today = new Date(jst.getFullYear(), jst.getMonth(), jst.getDate());

    // 水曜日を週の起点とする（日:0, 月:1, 火:2, 水:3, 木:4, 金:5, 土:6）
    const daysSinceWed = (today.getDay() + 4) % 7;
    const wed = new Date(today.getFullYear(), today.getMonth(), today.getDate() - daysSinceWed);

    if (weekScope === '来週') {
      wed.setDate(wed.getDate() + 7);
    }

    const arr = [];
    for (let i = 0; i < 7; i++) {
      const dt = new Date(wed.getFullYear(), wed.getMonth(), wed.getDate() + i);
      arr.push({
        label: `${dt.getMonth() + 1}/${dt.getDate()}(${WDAYS[dt.getDay()]})`,
        isPast: dt < today,
        isToday: dt.getTime() === today.getTime()
      });
    }
    return arr;
  };

  window.addEventListener('DOMContentLoaded', () => {
    if (typeof updateClock === 'function') updateClock();
    if (typeof renderAll === 'function') renderAll();
  });
})();