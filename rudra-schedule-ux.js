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
          cell.style.width = '136px';
          cell.style.minWidth = '136px';
          cell.style.maxWidth = '136px';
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
      btn.style.whiteSpace = 'nowrap';
      btn.style.fontSize = '0.62rem';
      btn.style.padding = '2px 4px';
      btn.style.lineHeight = '1.2';
      btn.style.maxWidth = '100%';
    });
  }
