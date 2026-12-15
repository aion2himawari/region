/* rudra-recruit-ext.js - 募集文への役割バランス＆平均CPサマリー自動追記 */
// ---

(function () {
  const ROLE_MAP = {
    '盾': '🛡️',
    '治癒': '💚',
    '支援': '💛',
    '火力': '⚔️'
  };

  // ---

  function parseMemberInfo(slotStr) {
    if (!slotStr || typeof slotStr !== 'string') return null;
    const match = slotStr.match(/^([^(（]+)[(（]([^)）]+)[)）]/);
    const name = (match ? match[1] : slotStr).trim();
    const job = (match ? match[2] : '').trim();
    return { name, job };
  }

  // ---

  function buildSummaryLine() {
    if (typeof state === 'undefined' || !state) return '';
    const tKey = state.activeTeam || 'aka';
    const td = state.raids && state.raids[tKey];
    const run = td && Array.isArray(td.runs) ? (td.runs[td.activeRunIdx] || td.runs[0]) : null;
    if (!run || !Array.isArray(run.slots)) return '';

    const counts = { '🛡️': 0, '💚': 0, '💛': 0, '⚔️': 0 };
    const cpList = [];
    const roster = Array.isArray(state.roster) ? state.roster : [];

    run.slots.forEach(slot => {
      if (!slot) return;
      const info = parseMemberInfo(slot);
      if (!info) return;

      if (info.job.includes('盾') || info.job.includes('グラ')) counts['🛡️']++;
      else if (info.job.includes('治癒') || info.job.includes('キュア')) counts['💚']++;
      else if (info.job.includes('支援') || info.job.includes('チャン')) counts['💛']++;
      else if (info.job.includes('火力') || info.job.includes('魔') || info.job.includes('弓') || info.job.includes('剣') || info.job.includes('精')) counts['⚔️']++;

      const found = roster.find(m => m && (m.name === info.name || `${m.name}(${m.job})` === slot));
      const cpVal = found && Number(found.cp);
      if (cpVal && !Number.isNaN(cpVal) && cpVal > 0) {
        cpList.push(cpVal);
      }
    });

    const rolePart = Object.entries(ROLE_MAP)
      .map(([, icon]) => `${icon}${counts[icon] || 0}`)
      .join(' ');

    const avgCpText = cpList.length
      ? ` / 平均CP ${Math.round(cpList.reduce((a, b) => a + b, 0) / cpList.length).toLocaleString()}`
      : '';

    return `📊 構成目安：${rolePart}${avgCpText}`;
  }

  // ---

  const origBuildRecruitText = window.buildRecruitText;
  if (typeof origBuildRecruitText === 'function') {
    window.buildRecruitText = function () {
      const baseText = origBuildRecruitText.apply(this, arguments);
      const summary = buildSummaryLine();
      if (!summary || typeof baseText !== 'string') return baseText;
      if (baseText.includes('📊 構成目安：')) return baseText;
      return `${summary}\n${baseText}`;
    };
  }
})();

// ---