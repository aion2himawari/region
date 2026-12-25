// === 1. 確定済み設定値 ===
const CONFIG = {
  SITE_URL: 'https://aion2himawari.github.io/region/',
  DISCORD_CLIENT_ID: '1581767197074919436',
  DISCORD_GUILD_ID: '1538385234536693790',
  GAS_URL: 'https://script.google.com/macros/s/AKfycbySOiNMlEv6KK52J8dpvbF-jCq9YEhEukhBaLC9LTUk6PzQMqO8zX1U0AIgxxxsn16P/exec',
  BACKUP_PASS: 'himaeri2',
  SYNC_INTERVAL_MS: 15000,
  ADMIN_DISCORD_IDS: [
    '297685515589779457',
    '392052410555826196'
  ]
};

const DISCORD_API = 'https://discord.com/api';
const TEAM_META = {
  aka: { n: '紅組', icon: '🔴', kicker: 'RED TEAM ROSTER' },
  shiro: { n: '白組', icon: '⚪', kicker: 'WHITE TEAM ROSTER' },
  niji: { n: '虹組', icon: '🌈', kicker: 'RAINBOW TEAM ROSTER' },
  none: { n: 'ルドラ未所属', icon: '🌿', kicker: 'GENERAL MEMBER' },
  nohelp: { n: 'ヘルプ組なし', icon: '🤝', kicker: 'NO HELP GROUP' }
};
const TEAM_KEY_MAP = { red: 'aka', white: 'shiro', rainbow: 'niji', aka: 'aka', shiro: 'shiro', niji: 'niji' };
const WDAYS = ['日', '月', '火', '水', '木', '金', '土'];
const WEEK_SCOPES = ['今週', '来週', '3週目'];

function getViewWeekStorageKey(tKey, runIdx) {
  return `hmw_view_week_${tKey || 'aka'}_${Number(runIdx) || 0}`;
}

function getLocalViewWeek(tKey, runIdx, fallback = '今週') {
  try {
    const saved = localStorage.getItem(getViewWeekStorageKey(tKey, runIdx));
    if (saved && WEEK_SCOPES.includes(saved)) return saved;
  } catch (e) {}
  return WEEK_SCOPES.includes(fallback) ? fallback : '今週';
}

function setLocalViewWeek(tKey, runIdx, scope) {
  if (!WEEK_SCOPES.includes(scope)) return;
  try {
    localStorage.setItem(getViewWeekStorageKey(tKey, runIdx), scope);
  } catch (e) {}
}

const DAY_CHOICES = [
  { val: '', label: '・未予定', cls: 'cell-none', ok: false },
  { val: '〇19:00〜', label: '〇19:00〜', cls: 'cell-ok', ok: true },
  { val: '〇20:00〜', label: '〇20:00〜', cls: 'cell-ok', ok: true },
  { val: '〇21:00〜', label: '〇21:00〜', cls: 'cell-ok', ok: true },
  { val: '〇21:30〜', label: '〇21:30〜', cls: 'cell-ok', ok: true },
  { val: '〇22:00〜', label: '〇22:00〜', cls: 'cell-ok-late', ok: true },
  { val: '〇22:30〜', label: '〇22:30〜', cls: 'cell-ok-late', ok: true },
  { val: '〇23:00〜', label: '〇23:00〜', cls: 'cell-ok-late', ok: true },
  { val: '△遅れ可', label: '△遅れ可', cls: 'cell-late', ok: true },
  { val: '×無理', label: '×無理', cls: 'cell-ng', ok: false }
];

const JOB_LIST = ['グラ', 'テン', 'レンジ', 'アサ', 'ソサ', 'スピ', 'クレ', 'チャン', '拳'];
const JOB_NORMALIZE_MAP = {
  'ソード': 'グラ', 'グラディエーター': 'グラ', 'グラ': 'グラ',
  'シールド': 'テン', 'テンプラー': 'テン', 'テン': 'テン',
  'ボウ': 'レンジ', 'レンジャー': 'レンジ', 'レンジ': 'レンジ', 'レン': 'レンジ',
  'アサシン': 'アサ', 'シャドウ': 'アサ', 'アサ': 'アサ',
  'スペル': 'ソサ', 'ソーサラー': 'ソサ', 'ソサ': 'ソサ',
  'スピリット': 'スピ', 'スピリットマスター': 'スピ', 'スピ': 'スピ',
  'キュア': 'クレ', 'クレリック': 'クレ', 'クレ': 'クレ',
  'チャント': 'チャン', 'チャンター': 'チャン', 'チャン': 'チャン',
  '拳': '拳', 'ファイター': '拳'
};

const JOB_FULL_NAME_MAP = {
  'グラ': 'グラディエーター',
  'テン': 'テンプラー',
  'レンジ': 'レンジャー',
  'アサ': 'アサシン',
  'ソサ': 'ソーサラー',
  'スピ': 'スピリットマスター',
  'クレ': 'クレリック',
  'チャン': 'チャンター',
  '拳': 'ファイター'
};

function getJobFullName(jobStr) {
  const j = normalizeJob(jobStr);
  return JOB_FULL_NAME_MAP[j] || j;
}

function normalizeJob(jobStr) {
  if (!jobStr) return 'グラ';
  return JOB_NORMALIZE_MAP[jobStr.trim()] || jobStr.trim();
}

function getScopeBadgeClass(scope) {
  if (scope === '3週目') return 'pill-thirdweek pill-nextweek';
  if (scope === '来週') return 'pill-nextweek';
  return 'pill-thisweek';
}

function getScopeBadgeLabel(scope) {
  if (scope === '3週目') return '🗓️ 3週目';
  if (scope === '来週') return '⏭️ 来週';
  return '📅 今週';
}

function getJobRole(jobStr) {
  const j = normalizeJob(jobStr);
  if (j === 'テン' || j === 'グラ') return 'tank';
  if (j === 'クレ') return 'heal';
  if (j === 'チャン') return 'buff';
  return 'dps';
}

function formatJobBadge(jobStr, useShort) {
  const j = normalizeJob(jobStr);
  const full = getJobFullName(j);
  const label = useShort ? j : full;
  return `<span class="job-badge job-${getJobRole(j)}" title="${full}">${label}</span>`;
}

const EXPECTED_SHUGO_REGION = 'as-ariel';
const warnedShugoRegionUrls = new Set();

function inspectShugoUrlRegion(raw) {
  const str = String(raw || '').trim();
  const match = str.match(/https?:\/\/(?:www\.)?shugo\.gg\/(?:[^\/\s?#]+\/)*([a-z]{2,4}-[a-z0-9-]+)\/([^\/\?#]+)/i);
  if (!match) return { hasUrl: false, region: '', isMismatch: false, charName: '' };

  const region = match[1].toLowerCase();
  let charName = match[2];
  try { charName = decodeURIComponent(charName); } catch (e) {}

  return {
    hasUrl: true,
    region,
    isMismatch: region !== EXPECTED_SHUGO_REGION,
    charName
  };
}

function notifyShugoRegionMismatch(raw, label) {
  const info = inspectShugoUrlRegion(raw);
  if (!info.isMismatch) return false;
  const key = `${label || ''}::${String(raw).trim()}`;
  if (!warnedShugoRegionUrls.has(key)) {
    warnedShugoRegionUrls.add(key);
    console.warn(`[Shugo.GG リージョン不一致] ${label || '入力'}: ${info.region} (期待: ${EXPECTED_SHUGO_REGION})`);
  }
  return true;
}

function sanitizeSearchNameForAutoFix(displayName, searchName) {
  const disp = String(displayName || '').trim();
  const raw = String(searchName || '').trim();
  if (!raw) return '';
  if (/https?:\/\/(?:www\.)?shugo\.gg\//i.test(raw) || /shugo\.gg\//i.test(raw)) {
    return raw;
  }
  const baseDisplay = disp.replace(/[\(（][^\)）]*[\)）]\s*$/g, '').trim();
  const parenMatch = disp.match(/[\(（]([^\)）]+)[\)）]\s*$/);
  const parenText = parenMatch ? parenMatch[1].trim().toLowerCase() : '';
  if (baseDisplay && parenText && raw.toLowerCase() === parenText) {
    return baseDisplay;
  }
  const cleaned = raw.replace(/[\(（][^\)）]*[\)）]\s*$/g, '').trim();
  return cleaned || raw;
}

function resolvePureCharName(displayName, searchName) {
  let raw = String(searchName || '').trim();
  if (raw) {
    const info = inspectShugoUrlRegion(raw);
    if (info.hasUrl) {
      if (info.isMismatch) {
        notifyShugoRegionMismatch(raw, displayName || raw);
      }
      if (info.charName) {
        return String(info.charName).replace(/[\(（][^\)）]*[\)）]\s*$/g, '').trim();
      }
    }
    const urlMatch = raw.match(/shugo\.gg\/(?:[^\/]+\/)*([a-z]{2,4}-[a-z0-9-]+)\/([^\/\?#]+)/i);
    if (urlMatch) {
      try { raw = decodeURIComponent(urlMatch[2]); } catch (e) { raw = urlMatch[2]; }
    }
    return raw.replace(/[\(（][^\)）]*[\)）]\s*$/g, '').trim();
  }
  return String(displayName || '')
    .replace(/[\(（][^\)）]*[\)）]\s*$/g, '')
    .trim();
}

function applyMembersSpacingStyle() {
  if (document.getElementById('hmw-members-spacing-style')) return;
  const style = document.createElement('style');
  style.id = 'hmw-members-spacing-style';
  style.textContent = `
    #all-members .hmw-members-table {
      border-collapse: separate;
      border-spacing: 0 8px;
    }
    #all-members .hmw-members-table tbody tr {
      background: rgba(15, 23, 42, 0.45);
    }
    #all-members .hmw-members-table th,
    #all-members .hmw-members-table td {
      padding: 12px 12px;
      vertical-align: top;
    }
    #all-members .sub-char-list {
      margin-top: 8px;
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    #all-members .sub-char-item {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      line-height: 1.45;
    }
    .stat-badge-wrap {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 5px;
      margin-left: 6px;
      vertical-align: middle;
    }
    .cp-badge.cp-priority {
      font-weight: 800;
      font-size: 0.78rem;
      padding: 2px 7px;
      border-radius: 6px;
      background: rgba(250, 204, 21, 0.22);
      color: #fde047;
      border: 1px solid rgba(250, 204, 21, 0.55);
    }
    .gs-badge.gs-muted {
      font-weight: 600;
      font-size: 0.7rem;
      padding: 1px 6px;
      border-radius: 5px;
      opacity: 0.72;
      background: rgba(148, 163, 184, 0.16);
      color: #cbd5e1;
      border: 1px solid rgba(148, 163, 184, 0.28);
    }
  `;
  document.head.appendChild(style);
}

function formatCharStatsHtml(charName, gs, cp, searchName, cpError) {
  const pureName = resolvePureCharName(charName, searchName);
  if (!pureName) return '';
  const info = inspectShugoUrlRegion(searchName);
  const region = (info.hasUrl && info.region) ? info.region : EXPECTED_SHUGO_REGION;
  const url = `https://shugo.gg/ja/character/global/${region}/${encodeURIComponent(pureName)}`;
  const cpHtml = cp ? `<span class="cp-badge cp-priority">CP ${cp}</span>` : '';
  const gsHtml = gs ? `<span class="gs-badge gs-muted">GS ${gs}</span>` : '';
  const regionWarnHtml = info.isMismatch
    ? `<span style="background:rgba(217,119,6,0.22);color:#fcd34d;border:1px solid #d97706;font-size:0.68rem;font-weight:800;padding:1px 6px;border-radius:5px;" title="入力URLのリージョン: ${info.region}">⚠️別鯖(${info.region})</span>`
    : '';
  const errHtml = (!gs && !cp && cpError)
    ? `<span style="background:rgba(225,29,72,0.22);color:#fb7185;border:1px solid #e11d48;font-size:0.68rem;font-weight:800;padding:1px 6px;border-radius:5px;">⚠️未取得(名前要確認)</span>`
    : '';
  return `<span class="stat-badge-wrap">${cpHtml}${gsHtml}${regionWarnHtml}${errHtml}<a href="${url}" target="_blank" rel="noopener noreferrer" class="shugo-link-btn" onclick="event.stopPropagation()">🔍詳細</a></span>`;
}

function findCharStatsFromSlot(slotStr) {
  if (!slotStr) return null;
  const baseName = String(slotStr).replace(/\([^()]*\)$/, '').trim();
  const pureName = baseName.replace(/\(サブ\)$/, '').trim();
  for (const m of state.members) {
    if (m.name === baseName || m.name === pureName) {
      return { gs: m.gs || '', cp: m.cp || '' };
    }
    for (const s of (m.subChars || [])) {
      if (s.name === baseName || s.name === pureName) {
        return { gs: s.gs || '', cp: s.cp || '' };
      }
    }
  }
  return null;
}

function formatSlotWithJobColor(slotStr) {
  if (!slotStr) return '';
  const m = String(slotStr).match(/^(.+?)\(([^()]+)\)$/);
  if (m) return `${m[1]}${formatJobBadge(m[2])}`;
  return slotStr;
}

function getMyCharNames() {
  if (!state.user || state.user.type !== 'discord') return [];
  const uid = String(state.user.id);
  const names = [];
  state.members.forEach(m => {
    if (String(m.discordId) === uid) {
      names.push(m.name);
      (m.subChars || []).forEach(s => names.push(s.name));
    }
  });
  return names;
}

function getOwnerKeyFromSlot(slotStr) {
  if (!slotStr) return '';
  const baseName = String(slotStr).replace(/\([^()]*\)$/, '').trim();
  const pureName = baseName.replace(/\(サブ\)$/, '').trim();

  for (const m of (state.members || [])) {
    const matchesMain = m.name === baseName || m.name === pureName;
    const matchesSub = (m.subChars || []).some(
      s => s.name === baseName || s.name === pureName
    );
    if (matchesMain || matchesSub) {
      return m.discordId ? `dc_${m.discordId}` : `mem_${m.id || m.name}`;
    }
  }
  return `name_${pureName}`;
}

function findDuplicateOwnerSlotIndex(slots, targetIdx, candidateLabel) {
  const newOwner = getOwnerKeyFromSlot(candidateLabel);
  const normalizedLabel = String(candidateLabel || '').trim();
  if (!normalizedLabel) return -1;

  return (slots || []).findIndex((existing, idx) => {
    if (idx === targetIdx || !existing) return false;
    if (String(existing).trim() === normalizedLabel) return true;
    const existingOwner = getOwnerKeyFromSlot(existing);
    return Boolean(newOwner && existingOwner && existingOwner === newOwner);
  });
}

function isMySlot(slotStr) {
  if (!slotStr) return false;
  const myNames = getMyCharNames();
  if (!myNames.length) return false;
  const baseName = String(slotStr).replace(/\([^()]*\)$/, '').trim();
  return myNames.includes(baseName);
}

function canEditScheduleSlot(run, slotIdx) {
  if (isAdminUser()) return true;
  if (!isDiscordUser()) return false;
  const slotName = (run && Array.isArray(run.slots)) ? run.slots[Number(slotIdx)] : '';
  return Boolean(slotName && isMySlot(slotName));
}

function guardScheduleSlotEdit(run, slotIdx, actionLabel = '予定の変更') {
  if (canEditScheduleSlot(run, slotIdx)) return true;
  const msg = !isDiscordUser()
    ? `⚠️ ${actionLabel}はDiscordログイン限定です`
    : `⚠️ 他のメンバーの枠は${actionLabel}できません（管理者または自分の枠のみ操作可）`;
  showToast(msg);
  return false;
}

function normalizeTeamKey(t) {
  if (t === 'none' || t === 'unassigned' || t === 'ルドラ未所属' || t === '未所属') return 'none';
  if (t === 'nohelp' || t === 'ヘルプ組なし') return 'nohelp';
  return TEAM_KEY_MAP[t] || 'aka';
}

function createEmptyRun(difficulty, runNum) {
  const diff = difficulty || '';
  const num = runNum || 1;
  const baseTitle = diff || '第1回';
  const suffix = num > 1 ? `(${num}回目)` : '';
  const defaultDate = '未定（下の1週間予定一覧から決定）';
  return {
    weekScope: '今週',
    decided: false,
    diff: diff,
    dayDiffs: [diff, diff, diff, diff, diff, diff, diff],
    title: `${baseTitle}${suffix}`,
    date: defaultDate,
    done: false,
    slots: ['', '', '', '', '', '', '', '', '', ''],
    schedule: {},
    memos: {},
    tickets: {},
    spots: [],
    weekBuckets: {
      '今週': { schedule: {}, memos: {}, tickets: {}, decided: false, done: false, date: defaultDate },
      '来週': { schedule: {}, memos: {}, tickets: {}, decided: false, done: false, date: defaultDate },
      '3週目': { schedule: {}, memos: {}, tickets: {}, decided: false, done: false, date: defaultDate }
    }
  };
}

function formatRunTabTitle(title, index) {
  const raw = String(title || '').trim();
  const match = raw.match(/^第1回\((\d+)回目\)$/);
  if (match) return `${match[1]}回目`;
  return raw || `${index + 1}回目`;
}

function switchRunTab(idx) {
  const td = state.raids[state.curT];
  if (!td || !Array.isArray(td.runs) || !td.runs[idx]) return;
  const prevRun = getActiveRun(state.curT);
  if (prevRun) syncRunWeekBucket(prevRun, 'save');
  td.curRun = idx;
  const nextRun = getActiveRun(state.curT);
  if (nextRun) {
    nextRun.weekScope = getLocalViewWeek(state.curT, idx, nextRun.weekScope || '今週');
    syncRunWeekBucket(nextRun, 'load');
  }
  saveLocalBackup();
  renderAll();
  updateClock();
}

function cloneBucketData(src) {
  return {
    schedule: JSON.parse(JSON.stringify((src && src.schedule) || {})),
    memos: JSON.parse(JSON.stringify((src && src.memos) || {})),
    tickets: JSON.parse(JSON.stringify((src && src.tickets) || {})),
    decided: Boolean(src && src.decided),
    done: Boolean(src && src.done),
    date: (src && src.date) || '未定（下の1週間予定一覧から決定）'
  };
}

function ensureRunWeekBucket(run, scope) {
  if (!run) return null;
  if (!run.weekBuckets || typeof run.weekBuckets !== 'object') {
    run.weekBuckets = {};
  }
  const key = WEEK_SCOPES.includes(scope) ? scope : (WEEK_SCOPES.includes(run.weekScope) ? run.weekScope : '今週');
  if (!run.weekBuckets[key]) {
    const isCurrent = key === (run.weekScope || '今週');
    run.weekBuckets[key] = cloneBucketData(
      isCurrent
        ? run
        : { schedule: {}, memos: {}, tickets: {}, decided: false, done: false, date: '未定（下の1週間予定一覧から決定）' }
    );
  }
  return run.weekBuckets[key];
}

function syncRunWeekBucket(run, mode) {
  if (!run) return;
  const scope = WEEK_SCOPES.includes(run.weekScope) ? run.weekScope : '今週';
  const bucket = ensureRunWeekBucket(run, scope);
  if (!bucket) return;

  if (mode === 'load') {
    run.schedule = JSON.parse(JSON.stringify(bucket.schedule || {}));
    run.memos = JSON.parse(JSON.stringify(bucket.memos || {}));
    run.tickets = JSON.parse(JSON.stringify(bucket.tickets || {}));
    run.decided = Boolean(bucket.decided);
    run.done = Boolean(bucket.done);
    run.date = bucket.date || '未定（下の1週間予定一覧から決定）';
  } else {
    bucket.schedule = JSON.parse(JSON.stringify(run.schedule || {}));
    bucket.memos = JSON.parse(JSON.stringify(run.memos || {}));
    bucket.tickets = JSON.parse(JSON.stringify(run.tickets || {}));
    bucket.decided = Boolean(run.decided);
    bucket.done = Boolean(run.done);
    bucket.date = run.date || '未定（下の1週間予定一覧から決定）';
  }
}

let state = {
  user: null,
  members: [],
  admins: [],
  logs: [],
  raids: {
    aka: { curRun: 0, runs: [createEmptyRun('', 1)] },
    shiro: { curRun: 0, runs: [createEmptyRun('', 1)] },
    niji: { curRun: 0, runs: [createEmptyRun('', 1)] }
  },
  curT: sessionStorage.getItem('hmw_cur_team') || 'aka',
  curPage: sessionStorage.getItem('hmw_cur_page') || 'home',
  memberFilter: 'all',
  editingMemberId: null,
  selectedSlotIdx: 0,
  isSyncing: false,
  sync: {
    inFlight: false,
    updatedAt: '',
    lastSyncedAt: 0
  }
};

function isAdminUser() {
  if (!state.user || state.user.type !== 'discord') return false;
  const uid = String(state.user.id);
  return CONFIG.ADMIN_DISCORD_IDS.includes(uid) || state.admins.some(a => String(a.id) === uid);
}

function isDiscordUser() {
  return Boolean(state.user && state.user.type === 'discord');
}

function requireDiscordLogin(actionLabel) {
  if (isDiscordUser()) return true;
  const msg = `⚠️ ${actionLabel || 'この操作'}はDiscordログイン限定です。右上のログアウトからDiscordでログインしてください。`;
  showToast(msg);
  alert(msg);
  return false;
}

function canEditMember(m) {
  if (!state.user || state.user.type !== 'discord') return false;
  if (isAdminUser()) return true;
  if (!m.discordId) return true;
  return String(state.user.id) === String(m.discordId);
}

// === 2. 季節エフェクト・通知トースト・JST時計 ===
const EVENT_THEMES = {
  xmas_holy: { cls: 'event-xmas-holy', pill: '🎅✨ HOLY NIGHT 12/24-25 ✨🎄', sub: '🎄 聖夜の特別イルミネーション // アリエルサーバー 🎁', flakes: ['❄️', '🎄', '🎁', '⭐', '🔔', '🦌'], hat: 'santa', special: true },
  xmas: { cls: 'event-xmas', pill: '🎄 MERRY CHRISTMAS 🎅', sub: '🎄 AION2 天族 // アリエルサーバー ❄️', flakes: ['❄️', '🎄', '🔔', '✨'], hat: 'santa', special: false },
  newyear_sp: { cls: 'event-newyear-special', pill: '🎍✨ 謹賀新年・三が日特別仕様 ✨🌅', sub: '🎍 新春のお慶び申し上げます // アリエルサーバー 🌸', flakes: ['🌸', '🎍', '✨', '🌅', '🎊', '🪙'], hat: 'newyear', special: true },
  newyear: { cls: 'event-newyear', pill: '🎍 HAPPY NEW YEAR 🌅', sub: '🎍 AION2 天族 // 新春アリエルサーバー 🌸', flakes: ['🌸', '🎍', '✨', '🌅'], hat: 'newyear', special: false },
  setsubun: { cls: 'event-setsubun', pill: '👹 SETSUBUN EDITION 🫘', sub: '👹 鬼は外・福は内 // アリエルサーバー 🫘', flakes: ['🫘', '👹', '✨', '🌸'], hat: 'oni', special: false },
  valentine: { cls: 'event-valentine', pill: '💝✨ HAPPY VALENTINE DAY ✨🍫', sub: '💖 AION2 天族 // アリエルサーバー 🍫', flakes: ['💖', '🍫', '💕', '✨'], hat: '', special: true },
  hinamatsuri: { cls: 'event-hinamatsuri', pill: '🎎 HINAMATSURI 🍑', sub: '🎎 桃の節句 // アリエルサーバー 🌸', flakes: ['🌸', '🍑', '✨', '🍡'], hat: '', special: false },
  sakura: { cls: 'event-sakura', pill: '🌸 SAKURA BLOSSOM 🌸', sub: '🌸 満開のお花見シーズン // アリエルサーバー 🌸', flakes: ['🌸', '🌸', '✿', '✨'], hat: '', special: false },
  kodomo: { cls: 'event-kodomo', pill: '🎏 MAY FESTIVAL 🌿', sub: '🎏 青空と新緑の季節 // アリエルサーバー 🌿', flakes: ['🎏', '🌿', '✨', '🍃'], hat: '', special: false },
  tanabata: { cls: 'event-tanabata', pill: '🎋✨ STAR FESTIVAL 7/7 ✨🌌', sub: '🌌 天の川に願いを // アリエルサーバー ⭐', flakes: ['⭐', '✨', '🎋', '💫'], hat: '', special: true },
  himawari: { cls: 'event-himawari', pill: '🌻✨ HIMAWARI FESTIVAL ✨🎆', sub: '🌻 レギオン【向日葵】真夏の主役シーズン 🎆', flakes: ['🌻', '✨', '🎆', '💛'], hat: '', special: true },
  tsukimi: { cls: 'event-tsukimi', pill: '🌕 AUTUMN MOON 🐇', sub: '🌕 お月見シーズン // アリエルサーバー 🌾', flakes: ['🌕', '🐇', '🌾', '✨'], hat: '', special: false },
  halloween: { cls: 'event-halloween', pill: '🎃✨ HAPPY HALLOWEEN NIGHT ✨👻', sub: '🎃 AION2 天族 // アリエルサーバー 🍬', flakes: ['🎃', '👻', '🍬', '✨'], hat: 'witch', special: true }
};

function detectAutoEventKey() {
  const now = getJstNow();
  const m = now.getMonth() + 1, d = now.getDate();
  if (m === 12 && d >= 24 && d <= 25) return 'xmas_holy';
  if (m === 12 && d <= 23) return 'xmas';
  if (m === 1 && d <= 3) return 'newyear_sp';
  if (m === 1 && d <= 7) return 'newyear';
  if (m === 2 && d <= 3) return 'setsubun';
  if (m === 2 && d <= 14) return 'valentine';
  if (m === 3 && d <= 3) return 'hinamatsuri';
  if ((m === 3 && d >= 20) || (m === 4 && d <= 15)) return 'sakura';
  if (m === 5 && d <= 5) return 'kodomo';
  if (m === 7 && d <= 7) return 'tanabata';
  if (m === 8 && d <= 15) return 'himawari';
  if (m === 9 && d >= 15 && d <= 30) return 'tsukimi';
  if (m === 10 && d >= 20) return 'halloween';
  return '';
}

function applySeasonalVisual(forceKey) {
  const m = getJstNow().getMonth() + 1;
  let cfg = { cls: 'season-winter', pill: '❄️ WINTER EDITION', sub: '🪽 AION2 天族 // アリエルサーバー ❄️', flakes: ['❄️', '❅', '❆', '✧'], hat: '', special: false };
  if (m >= 3 && m <= 5) cfg = { cls: 'season-spring', pill: '🌸 SPRING EDITION', sub: '🪽 AION2 天族 // アリエルサーバー 🌸', flakes: ['🌸', '✿', '❀'], hat: '', special: false };
  else if (m >= 6 && m <= 8) cfg = { cls: 'season-summer', pill: '🌻 SUMMER EDITION', sub: '🪽 AION2 天族 // アリエルサーバー 🌻', flakes: ['✨', '🌻', '✦'], hat: '', special: false };
  else if (m >= 9 && m <= 11) cfg = { cls: 'season-autumn', pill: '🍁 AUTUMN EDITION', sub: '🪽 AION2 天族 // アリエルサーバー 🍁', flakes: ['🍁', '🍂', '✦'], hat: '', special: false };

  const key = forceKey !== undefined ? forceKey : detectAutoEventKey();
  if (key && EVENT_THEMES[key]) cfg = EVENT_THEMES[key];

  document.body.className = document.body.className.replace(/\b(season-\S+|event-\S+|is-special-day)\b/g, '').trim();
  document.body.classList.add(cfg.cls);
  if (cfg.special) document.body.classList.add('is-special-day');

  const pillEl = document.getElementById('home-season-pill');
  if (pillEl) pillEl.textContent = cfg.pill;
  const subEl = document.getElementById('season-sub-label');
  if (subEl) subEl.textContent = cfg.sub;

  const hatMap = {
    santa: `<path d="M40 36C44 16 74 14 82 34Z" fill="#ef4444" stroke="#b91c1c" stroke-width="1.5"/><circle cx="84" cy="34" r="5.5" fill="#fff"/><rect x="37" y="32" width="46" height="8" rx="4" fill="#fff"/>`,
    newyear: `<circle cx="78" cy="34" r="7" fill="#ef4444" stroke="#facc15" stroke-width="2"/><circle cx="86" cy="39" r="5.5" fill="#fff" stroke="#ef4444" stroke-width="1.5"/><path d="M74 40L68 50M82 42L80 52" stroke="#facc15" stroke-width="2" stroke-linecap="round"/>`,
    oni: `<polygon points="46,35 41,20 53,31" fill="#facc15" stroke="#b45309" stroke-width="1.5"/><polygon points="74,35 79,20 67,31" fill="#facc15" stroke="#b45309" stroke-width="1.5"/>`,
    witch: `<polygon points="60,8 41,35 79,35" fill="#6b21a8" stroke="#facc15" stroke-width="1.5"/><ellipse cx="60" cy="35" rx="26" ry="5" fill="#581c87" stroke="#facc15" stroke-width="1.5"/>`
  };
  document.querySelectorAll('.cute-sunflower-svg').forEach(svg => {
    const oldHat = svg.querySelector('.event-hat-group');
    if (oldHat) oldHat.remove();
    if (cfg.hat && hatMap[cfg.hat]) {
      const g = document.createElementNS('http://www.' + 'w3.org/2000/svg', 'g');
      g.setAttribute('class', 'event-hat-group');
      g.innerHTML = hatMap[cfg.hat];
      svg.appendChild(g);
    }
  });
  const oldGarland = document.getElementById('holiday-garland');
  if (oldGarland) oldGarland.remove();
  const headerEl = document.querySelector('.glass-header');
  if (cfg.special && headerEl) {
    const garland = document.createElement('div');
    garland.id = 'holiday-garland';
    garland.className = 'holiday-garland';
    garland.innerHTML = Array.from({ length: 18 }, (_, i) => `<span class="bulb b-${i % 4}"></span>`).join('');
    headerEl.appendChild(garland);
  }

  const fxContainer = document.getElementById('season-fx');
  if (!fxContainer) return;
  fxContainer.innerHTML = '';
  const totalFlakes = cfg.special ? 26 : 18;
  for (let i = 0; i < totalFlakes; i++) {
    const span = document.createElement('span');
    span.className = 'season-flake';
    span.textContent = cfg.flakes[i % cfg.flakes.length];
    span.style.left = `${Math.random() * 100}%`;
    span.style.fontSize = `${12 + Math.random() * 12}px`;
    span.style.animationDuration = `${8 + Math.random() * 10}s`;
    span.style.animationDelay = `${-Math.random() * 15}s`;
    fxContainer.appendChild(span);
  }
}

function initSeasonalTheme() {
  applySeasonalVisual();
  let tapCount = 0, tapTimer = null;
  const sunIcon = document.querySelector('.brand-sun');
  if (sunIcon) {
    sunIcon.addEventListener('click', e => {
      e.stopPropagation();
      tapCount++;
      clearTimeout(tapTimer);
      tapTimer = setTimeout(() => { tapCount = 0; }, 1500);
      if (tapCount >= 5) {
        tapCount = 0;
        let bar = document.getElementById('secret-event-bar');
        if (!bar) {
          bar = document.createElement('div');
          bar.id = 'secret-event-bar';
          bar.className = 'secret-event-bar';
          bar.innerHTML = `<span>🌻 季節プレビュー：</span>
            <button type="button" onclick="applySeasonalVisual()">自動</button>
            <button type="button" onclick="applySeasonalVisual('xmas_holy')">🎄聖夜24-25</button>
            <button type="button" onclick="applySeasonalVisual('newyear_sp')">🎍三が日</button>
            <button type="button" onclick="applySeasonalVisual('setsubun')">👹節分</button>
            <button type="button" onclick="applySeasonalVisual('valentine')">💝バレンタイン</button>
            <button type="button" onclick="applySeasonalVisual('sakura')">🌸桜</button>
            <button type="button" onclick="applySeasonalVisual('himawari')">🌻夏フェス</button>
            <button type="button" onclick="applySeasonalVisual('halloween')">🎃ハロウィン</button>
            <button type="button" onclick="this.parentElement.remove()">×</button>`;
          document.body.appendChild(bar);
        }
        showToast('🌻 隠しコマンド発動！季節プレビューバーを開きました');
      }
    });
  }
}

let toastTimer = null;
function showToast(text) {
  const box = document.getElementById('toast-container');
  if (!box) return;
  box.innerHTML = `<div class="toast-msg">${text}</div>`;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.innerHTML = ''; }, 2800);
}

function getJstNow() {
  return new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Tokyo' }));
}

function getCurrentCycleDays(weekScope) {
  const jst = getJstNow();
  const cycleBase = new Date(jst.getTime() - 5 * 3600000);
  const cycleStart = new Date(cycleBase.getFullYear(), cycleBase.getMonth(), cycleBase.getDate());
  const wed = new Date(cycleStart);
  wed.setDate(wed.getDate() - ((wed.getDay() + 4) % 7));
  if (weekScope === '来週') wed.setDate(wed.getDate() + 7);
  else if (weekScope === '3週目') wed.setDate(wed.getDate() + 14);

  const realToday = new Date(jst.getFullYear(), jst.getMonth(), jst.getDate());

  const arr = [];
  for (let i = 0; i < 7; i++) {
    const dt = new Date(wed.getFullYear(), wed.getMonth(), wed.getDate() + i);
    arr.push({
      label: `${dt.getMonth() + 1}/${dt.getDate()}(${WDAYS[dt.getDay()]})`,
      isPast: dt < realToday,
      isToday: dt.getTime() === realToday.getTime()
    });
  }
  return arr;
}

// === 3. Discord OAuth2 ＆ 合言葉認証 ===
function startDiscordLogin() {
  const redirect = encodeURIComponent(CONFIG.SITE_URL);
  const scope = encodeURIComponent('identify guilds');
  location.href = `${DISCORD_API}/oauth2/authorize?client_id=${CONFIG.DISCORD_CLIENT_ID}&redirect_uri=${redirect}&response_type=token&scope=${scope}`;
}

async function initAuth() {
  const hash = new URLSearchParams(location.hash.slice(1));
  const query = new URLSearchParams(location.search);
  if (hash.get('error') || query.get('error')) {
    const errEl = document.getElementById('lock-error');
    if (errEl) errEl.textContent = '認証エラーが発生しました';
    return;
  }
  const token = hash.get('access_token');
  if (token) {
    history.replaceState(null, '', location.pathname);
    await verifyDiscordMember(token);
    return;
  }
  const saved = localStorage.getItem('himawari_session');
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      if (parsed && parsed.user && Date.now() < parsed.expires) {
        unlockApp(parsed.user);
        return;
      }
    } catch (e) {
      localStorage.removeItem('himawari_session');
    }
  }
}

async function verifyDiscordMember(token) {
  try {
    const [uRes, gRes] = await Promise.all([
      fetch(`${DISCORD_API}/users/@me`, { headers: { Authorization: `Bearer ${token}` } }),
      fetch(`${DISCORD_API}/users/@me/guilds`, { headers: { Authorization: `Bearer ${token}` } })
    ]);
    if (!uRes.ok || !gRes.ok) return alert('Discord APIエラー');
    const user = await uRes.json();
    const guilds = await gRes.json();
    if (!Array.isArray(guilds) || !guilds.some(g => g.id === CONFIG.DISCORD_GUILD_ID)) {
      const msg = 'レギオン【向日葵】のサーバー未参加アカウントで認証されました。ブラウザで別Discordにログイン中の可能性があるため、切り替えるか下の合言葉で入室してください。';
      const errEl = document.getElementById('lock-error');
      if (errEl) errEl.textContent = msg;
      if (typeof showToast === 'function') showToast('⚠️ Discordアカウントを確認してください');
      alert('エラー：' + msg);
      return;
    }
    const userObj = { id: user.id, name: user.global_name || user.username, type: 'discord' };
    saveSession(userObj);
    unlockApp(userObj);
  } catch (e) { alert('通信エラー: ' + e.message); }
}

function loginWithPassword(pass) {
  if (pass === CONFIG.BACKUP_PASS) {
    const userObj = { id: 'pass_' + Date.now(), name: '合言葉メンバー', type: 'password' };
    saveSession(userObj);
    unlockApp(userObj);
    showToast('🌻 レギオン【向日葵】ポータルへようこそ！');
  } else {
    const errEl = document.getElementById('lock-error');
    if (errEl) errEl.textContent = '合言葉が正しくありません';
  }
}

function saveSession(userObj) {
  localStorage.setItem('himawari_session', JSON.stringify({
    user: userObj,
    expires: Date.now() + 30 * 24 * 60 * 60 * 1000
  }));
}

function unlockApp(userObj) {
  state.user = userObj;
  const lockEl = document.getElementById('lock-screen');
  const appEl = document.getElementById('app-content');
  if (lockEl) lockEl.style.display = 'none';
  if (appEl) {
    appEl.classList.remove('hmw-is-hidden');
    appEl.style.display = 'block';
  }
  const badge = document.getElementById('user-badge');
  if (badge) badge.textContent = `🌻 ${userObj.name}${isAdminUser() ? ' 👑管理者' : ''}`;
  syncFromGAS(true);
  setInterval(() => syncFromGAS(true), CONFIG.SYNC_INTERVAL_MS);
}

let lastSaveTime = 0;
let pendingDeletedMemberIds = [];
let hmwRaidSaveTimer = null;
let hmwPendingRaidSave = false;

window.hmwHasPendingRaidSave = function () {
  return Boolean(hmwPendingRaidSave || hmwRaidSaveTimer);
};

function saveLocalBackup() {
  try {
    localStorage.setItem('hmw_backup_v3', JSON.stringify({
      members: state.members,
      admins: state.admins,
      logs: state.logs,
      raids: state.raids
    }));
  } catch (e) {}
}

function loadLocalBackup() {
  try {
    const raw = localStorage.getItem('hmw_backup_v3');
    if (!raw) return;
    const d = JSON.parse(raw);
    if (Array.isArray(d.members)) state.members = d.members;
    if (Array.isArray(d.admins)) state.admins = d.admins;
    if (Array.isArray(d.logs)) state.logs = d.logs;
    if (d.raids) state.raids = Object.assign(state.raids, d.raids);
    ['aka', 'shiro', 'niji'].forEach(k => {
      const td = state.raids[k];
      if (td && Array.isArray(td.runs)) {
        td.runs.forEach((r, idx) => {
          r.weekScope = getLocalViewWeek(k, idx, r.weekScope || '今週');
          ensureRunWeekBucket(r, r.weekScope);
          syncRunWeekBucket(r, 'load');
        });
      }
    });
  } catch (e) {}
}

async function syncFromGAS(silent) {
  if (state.isSyncing || state.editingMemberId) return;
  if (window.hmwHasPendingRaidSave && window.hmwHasPendingRaidSave()) return;
  if (Date.now() - lastSaveTime < 12000) return;
  if (document.activeElement && ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;

  const fetchStartTime = Date.now();
  try {
    const url = `${CONFIG.GAS_URL}?action=getAll&pass=${encodeURIComponent(CONFIG.BACKUP_PASS)}&t=${Date.now()}`;
    const res = await fetch(url);
    const data = await res.json();
    if (state.isSyncing || (window.hmwHasPendingRaidSave && window.hmwHasPendingRaidSave()) || lastSaveTime > fetchStartTime || Date.now() - lastSaveTime < 12000) return;
    if (data && data.error) return;
    const payload = data.data || data;
    if (payload && Array.isArray(payload.members)) {
      state.members = payload.members.map(m => ({
        ...m,
        mainJob: normalizeJob(m.mainJob),
        mainTeam: normalizeTeamKey(m.mainTeam),
        subChars: Array.isArray(m.subChars)
          ? m.subChars.map(s => ({ ...s, job: normalizeJob(s.job), team: s.team ? normalizeTeamKey(s.team) : '' }))
          : []
      }));
      state.admins = payload.admins || [];
      state.logs = payload.logs || [];
      if (payload.raids || payload.raid) {
        const srcRoot = payload.raids || payload.raid;
        const map = { aka: 'red', shiro: 'white', niji: 'rainbow' };
        ['aka', 'shiro', 'niji'].forEach(k => {
          const src = srcRoot[k] || srcRoot[map[k]];
          if (src && Array.isArray(src.runs)) {
            const prevRuns = (state.raids[k] && Array.isArray(state.raids[k].runs)) ? state.raids[k].runs : [];
            src.runs.forEach((r, idx) => {
              const prevRun = prevRuns[idx];
              if (prevRun && prevRun.weekBuckets) {
                r.weekBuckets = Object.assign({}, prevRun.weekBuckets, r.weekBuckets || {});
                WEEK_SCOPES.forEach(sc => {
                  const pBucket = prevRun.weekBuckets[sc];
                  const sBucket = r.weekBuckets[sc];
                  const pHas = pBucket && Object.keys(pBucket.schedule || {}).length > 0;
                  const sHas = sBucket && Object.keys(sBucket.schedule || {}).length > 0;
                  if (pHas && !sHas) {
                    r.weekBuckets[sc] = cloneBucketData(pBucket);
                  }
                });
              }
              if (!r.cycleKey && prevRun && prevRun.cycleKey) {
                r.cycleKey = prevRun.cycleKey;
              }
              const fallbackScope = WEEK_SCOPES.includes(r.weekScope)
                ? r.weekScope
                : ((prevRun && WEEK_SCOPES.includes(prevRun.weekScope)) ? prevRun.weekScope : '今週');
              r.weekScope = getLocalViewWeek(k, idx, fallbackScope);
              ensureRunWeekBucket(r, r.weekScope);
              syncRunWeekBucket(r, 'load');
            });
            if (typeof src.curRun !== 'number' || src.curRun < 0 || src.curRun >= src.runs.length) {
              src.curRun = 0;
            }
            state.raids[k] = src;
          }
        });
      }
      const serverUpdatedAt = data.updatedAt || payload.updatedAt || '';
      if (state.sync) {
        if (serverUpdatedAt) state.sync.updatedAt = serverUpdatedAt;
        state.sync.lastServerRaids = JSON.parse(JSON.stringify(state.raids));
        state.sync.lastSyncedAt = Date.now();
      }
      saveLocalBackup();
      if (typeof window.hmwSetSyncStatus === 'function') {
        window.hmwSetSyncStatus('saving', '同期済み');
      }
      renderAll();
      if (!silent) showToast('☁️ 最新データを同期しました');
    }
  } catch (e) { console.warn('同期待機中:', e); }
}

async function requestUpdateAllCP() {
  if (!requireDiscordLogin('全員CPの最新化')) return;
  if (state.isSyncing) return showToast('⏳ 同期処理中です。少しお待ちください');
  if (!confirm('Shugo.GG（アリエルサーバー）から登録メンバー全員（サブ含む）のGS・CPを最新化しますか？\n（人数に応じて15〜40秒ほどかかります）')) return;
  state.isSyncing = true;
  showToast('🔄 全員のGS・CPを取得中です...');
  try {
    const url = `${CONFIG.GAS_URL}?action=updateCP&pass=${encodeURIComponent(CONFIG.BACKUP_PASS)}&t=${Date.now()}`;
    const res = await fetch(url);
    const data = await res.json();
    state.isSyncing = false;
    if (data && data.ok) {
      await syncFromGAS(true);
      showToast(`✨ ${data.updatedCount || 0}キャラのGS・CPを更新しました！`);
    } else {
      showToast('⚠️ CP更新に失敗しました: ' + (data && data.error ? data.error : '通信エラー'));
    }
  } catch (e) {
    state.isSyncing = false;
    showToast('⚠️ 通信エラーが発生しました');
  }
}

let hmwRaidConflictRetryCount = 0;
const HMW_MAX_CONFLICT_RETRIES = 3;

function hmwNotifySync(msg, type = 'info') {
  if (typeof window.showSyncToast === 'function') {
    window.showSyncToast(msg, type);
  } else if (typeof showToast === 'function') {
    showToast(msg);
  }
}

function hmwClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function hmwScheduleRaidSaveToGAS(delayMs = 1800) {
  hmwPendingRaidSave = true;
  if (hmwRaidSaveTimer) clearTimeout(hmwRaidSaveTimer);
  hmwRaidSaveTimer = setTimeout(() => {
    hmwRaidSaveTimer = null;
    hmwPendingRaidSave = false;
    saveToGAS({ section: 'raids' });
  }, delayMs);
}
if (typeof window.scheduleRaidSaveToGAS !== 'function') {
  window.scheduleRaidSaveToGAS = hmwScheduleRaidSaveToGAS;
}

function hmwCollectRaidCellDiffs(prevRaid, nextRaid) {
  const diffs = [];
  const teams = ['aka', 'shiro', 'niji'];
  teams.forEach((tKey) => {
    const pRuns = prevRaid?.[tKey]?.runs && Array.isArray(prevRaid[tKey].runs) ? prevRaid[tKey].runs : [];
    const nRuns = nextRaid?.[tKey]?.runs && Array.isArray(nextRaid[tKey].runs) ? nextRaid[tKey].runs : [];
    const maxRuns = Math.max(pRuns.length, nRuns.length);

    for (let rIdx = 0; rIdx < maxRuns; rIdx++) {
      const pRun = pRuns[rIdx] || {};
      const nRun = nRuns[rIdx] || {};

      const pSlots = Array.isArray(pRun.slots) ? pRun.slots : [];
      const nSlots = Array.isArray(nRun.slots) ? nRun.slots : [];
      for (let sIdx = 0; sIdx < 10; sIdx++) {
        if ((pSlots[sIdx] || '') !== (nSlots[sIdx] || '')) {
          diffs.push({ kind: 'slot', tKey, rIdx, sIdx, value: nSlots[sIdx] || '' });
        }
      }

      const pSch = pRun.schedule || {};
      const nSch = nRun.schedule || {};
      const slotKeys = new Set([...Object.keys(pSch), ...Object.keys(nSch)]);
      slotKeys.forEach((sKey) => {
        const pRow = pSch[sKey] || {};
        const nRow = nSch[sKey] || {};
        const dayKeys = new Set([...Object.keys(pRow), ...Object.keys(nRow)]);
        dayKeys.forEach((dKey) => {
          if ((pRow[dKey] || '') !== (nRow[dKey] || '')) {
            diffs.push({ kind: 'schedule', tKey, rIdx, sKey, dKey, value: nRow[dKey] || '' });
          }
        });
      });

      const pMemo = pRun.memos || {};
      const nMemo = nRun.memos || {};
      const memoKeys = new Set([...Object.keys(pMemo), ...Object.keys(nMemo)]);
      memoKeys.forEach((k) => {
        if ((pMemo[k] || '') !== (nMemo[k] || '')) {
          diffs.push({ kind: 'memo', tKey, rIdx, key: k, value: nMemo[k] || '' });
        }
      });
    }
  });
  return diffs;
}

function hmwApplyRaidDiffsWithCollisionCheck(serverRaid, serverBaseRaid, diffs) {
  const merged = hmwClone(serverRaid || {});
  const collisions = [];

  diffs.forEach((d) => {
    const teamObj = merged[d.tKey];
    if (!teamObj || !Array.isArray(teamObj.runs) || !teamObj.runs[d.rIdx]) return;
    const run = teamObj.runs[d.rIdx];
    const baseRun = serverBaseRaid?.[d.tKey]?.runs?.[d.rIdx] || {};

    if (d.kind === 'slot') {
      run.slots = Array.isArray(run.slots) ? run.slots : Array(10).fill('');
      const baseVal = baseRun.slots?.[d.sIdx] || '';
      const srvVal = run.slots[d.sIdx] || '';
      if (srvVal !== baseVal && srvVal !== d.value) {
        collisions.push(`${TEAM_META?.[d.tKey]?.n || d.tKey} 第${d.rIdx + 1}回 枠${d.sIdx + 1}`);
        return;
      }
      run.slots[d.sIdx] = d.value;
    } else if (d.kind === 'schedule') {
      run.schedule = run.schedule && typeof run.schedule === 'object' ? run.schedule : {};
      run.schedule[d.sKey] = run.schedule[d.sKey] && typeof run.schedule[d.sKey] === 'object' ? run.schedule[d.sKey] : {};
      const baseVal = baseRun.schedule?.[d.sKey]?.[d.dKey] || '';
      const srvVal = run.schedule[d.sKey][d.dKey] || '';
      if (srvVal !== baseVal && srvVal !== d.value) {
        collisions.push(`${TEAM_META?.[d.tKey]?.n || d.tKey} 第${d.rIdx + 1}回 枠${Number(d.sKey) + 1}・${Number(d.dKey) + 1}日目`);
        return;
      }
      run.schedule[d.sKey][d.dKey] = d.value;
    } else if (d.kind === 'memo') {
      run.memos = run.memos && typeof run.memos === 'object' ? run.memos : {};
      const baseVal = baseRun.memos?.[d.key] || '';
      const srvVal = run.memos[d.key] || '';
      if (srvVal !== baseVal && srvVal !== d.value) {
        collisions.push(`${TEAM_META?.[d.tKey]?.n || d.tKey} 第${d.rIdx + 1}回 一言(${d.key})`);
        return;
      }
      if (d.value) run.memos[d.key] = d.value;
      else delete run.memos[d.key];
    }
  });

  return { merged, collisions };
}

async function saveToGAS(payload = {}, options = {}) {
  const endpoint = typeof getGasEndpoint === 'function' ? getGasEndpoint() : CONFIG.GAS_URL;
  if (!endpoint) {
    return { ok: false, error: 'missing_gas_endpoint' };
  }

  if (!state.sync) {
    state.sync = { inFlight: false, updatedAt: '', lastSyncedAt: 0 };
  }
  if (state.sync.inFlight) {
    hmwPendingRaidSave = true;
    return { ok: false, skipped: true, reason: 'in_flight' };
  }

  const normalizedPayload = typeof payload === 'string'
    ? { section: payload, ...options }
    : { ...(payload || {}), ...(options || {}) };

  const deletedIdsSnapshot = Array.isArray(pendingDeletedMemberIds)
    ? [...pendingDeletedMemberIds]
    : [];

  const localBaseRaids = state.sync.lastServerRaids ? hmwClone(state.sync.lastServerRaids) : null;
  const localNextRaids = hmwClone(state.raids);

  const body = {
    ...normalizedPayload,
    pass: CONFIG.BACKUP_PASS,
    baseUpdatedAt: state.sync.updatedAt || '',
    pendingDeletedMemberIds: deletedIdsSnapshot,
    data: {
      members: state.members,
      admins: state.admins,
      logs: state.logs,
      raids: state.raids
    }
  };

  state.sync.inFlight = true;
  window.hmwSetSyncStatus?.('saving', '保存中...');

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify(body),
      redirect: 'follow'
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const data = await res.json();

    if (data.raidBlocked) {
      hmwRaidConflictRetryCount = 0;
      window.hmwSetSyncStatus?.('error', '空データ保護のため保存をブロックしました');
      hmwNotifySync('レイド枠が空のため上書きを中止しました。再読込して確認してください。', 'warn');
      return data;
    }

    if (data.conflict) {
      if (hmwRaidConflictRetryCount < HMW_MAX_CONFLICT_RETRIES && normalizedPayload.allowRaidReset !== true) {
        hmwRaidConflictRetryCount += 1;
        window.hmwSetSyncStatus?.('saving', `競合マージ中(${hmwRaidConflictRetryCount}/${HMW_MAX_CONFLICT_RETRIES})...`);

        const getUrl = `${endpoint}?action=getAll&pass=${encodeURIComponent(CONFIG.BACKUP_PASS)}&t=${Date.now()}`;
        const latestRes = await fetch(getUrl);
        const latestJson = await latestRes.json();
        const latestPayload = latestJson && (latestJson.data || latestJson);
        const serverRaids = latestPayload && (latestPayload.raids || latestPayload.raid);

        if (serverRaids && typeof serverRaids === 'object') {
          const diffs = localBaseRaids ? hmwCollectRaidCellDiffs(localBaseRaids, localNextRaids) : [];
          const { merged, collisions } = hmwApplyRaidDiffsWithCollisionCheck(serverRaids, localBaseRaids, diffs);

          state.raids = merged;
          if (Array.isArray(latestPayload.members)) state.members = latestPayload.members;
          if (Array.isArray(latestPayload.admins)) state.admins = latestPayload.admins;
          if (Array.isArray(latestPayload.logs)) state.logs = latestPayload.logs;
          state.sync.updatedAt = latestJson.updatedAt || latestPayload.updatedAt || data.updatedAt || '';
          state.sync.lastServerRaids = hmwClone(serverRaids);

          if (collisions.length > 0) {
            window.hmwSetSyncStatus?.('error', '同一枠の競合あり');
            hmwNotifySync(`同じ枠・予定が同時更新されました（${collisions.slice(0, 2).join(' / ')}）。内容を確認してください。`, 'warn');
            renderAll();
            return { ok: false, conflict: true, collisions };
          }

          state.sync.inFlight = false;
          return await saveToGAS(normalizedPayload);
        }
      }

      hmwRaidConflictRetryCount = 0;
      window.hmwSetSyncStatus?.('conflict', '最新の更新と競合しています');
      hmwNotifySync('他の更新と競合しました。最新データを読み込んでから再保存してください。', 'warn');
      return data;
    }

    if (!data.ok) {
      throw new Error(data.error || 'GAS save failed');
    }

    hmwRaidConflictRetryCount = 0;

    if (Array.isArray(data.ackedDeletedMemberIds)) {
      const acked = new Set(data.ackedDeletedMemberIds.map(String));
      pendingDeletedMemberIds = pendingDeletedMemberIds.filter((id) => !acked.has(String(id)));
    } else if (deletedIdsSnapshot.length > 0) {
      const sentSet = new Set(deletedIdsSnapshot.map(String));
      pendingDeletedMemberIds = pendingDeletedMemberIds.filter((id) => !sentSet.has(String(id)));
    }

    state.sync.updatedAt = data.updatedAt || new Date().toISOString();
    state.sync.lastServerRaids = hmwClone(state.raids);
    state.sync.lastSyncedAt = Date.now();
    lastSaveTime = Date.now();
    saveLocalBackup();
    window.hmwSetSyncStatus?.('synced', '保存完了');

    if (hmwPendingRaidSave) {
      hmwPendingRaidSave = false;
      setTimeout(() => saveToGAS({ section: 'raids' }), 400);
    }

    return data;
  } catch (err) {
    hmwRaidConflictRetryCount = 0;
    console.error('[saveToGAS] failed:', err);
    window.hmwSetSyncStatus?.('error', `保存失敗: ${err.message}`);
    hmwNotifySync('保存に失敗しました。通信状況を確認するか再試行してください。', 'error');
    return { ok: false, error: err.message };
  } finally {
    state.sync.inFlight = false;
  }
}

function getTeamRosterPool(tKey) {
  const list = [];
  state.members.forEach(m => {
    if (m.mainTeam === tKey) list.push(`${m.name}(${normalizeJob(m.mainJob)})`);
    (m.subChars || []).forEach(s => { if (s.team === tKey) list.push(`${s.name}(${normalizeJob(s.job)})`); });
  });
  return list;
}

function getActiveRun(tKey) {
  const key = tKey || state.curT;
  const td = state.raids[key];
  if (!td.runs || td.runs.length === 0) { td.runs = [createEmptyRun('', 1)]; td.curRun = 0; }
  if (td.curRun >= td.runs.length) td.curRun = 0;
  const run = td.runs[td.curRun];
  if (!Array.isArray(run.slots) || run.slots.length !== 10) {
    const pool = getTeamRosterPool(key);
    run.slots = Array.from({ length: 10 }, (_, i) => pool[i] || '');
  }
  if (!run.memos) run.memos = {};
  if (!WEEK_SCOPES.includes(run.weekScope)) {
    run.weekScope = getLocalViewWeek(key, td.curRun, '今週');
  }
  ensureRunWeekBucket(run, run.weekScope || '今週');
  return run;
}

// === 4. ナビゲーション・履歴（戻る/進む）・時計・集計 ===
function applyHistoryState(pageId, teamKey, replace) {
  const hashVal = pageId === 'rudra' ? `#rudra-${teamKey}` : `#${pageId}`;
  const stateObj = { page: pageId, team: teamKey };
  try {
    if (replace) history.replaceState(stateObj, '', hashVal);
    else if (location.hash !== hashVal) history.pushState(stateObj, '', hashVal);
  } catch (e) {}
}

function showPage(p, fromPopState) {
  state.curPage = p;
  sessionStorage.setItem('hmw_cur_page', p);
  document.querySelectorAll('.page').forEach(e => e.classList.remove('active'));
  document.querySelectorAll('.m-btn').forEach(e => e.classList.remove('active'));
  const navRudra = document.getElementById('nav-rudra');
  if (navRudra) navRudra.classList.remove('active');

  const target = document.getElementById(p) || document.getElementById('home');
  if (target) target.classList.add('active');
  const btn = document.getElementById('nav-' + p);
  if (btn) btn.classList.add('active');

  document.body.classList.remove('team-aka', 'team-shiro', 'team-niji');
  const headTitle = document.getElementById('head-title');
  if (p === 'rudra') {
    document.body.classList.add('team-' + state.curT);
    if (headTitle) headTitle.textContent = `レギオン【向日葵】 // ${TEAM_META[state.curT].n}`;
  } else {
    if (headTitle) headTitle.textContent = 'レギオン【向日葵】';
  }

  if (!fromPopState) applyHistoryState(p, state.curT, false);
  window.scrollTo(0, 0);
}

function selectTeam(t, fromPopState) {
  if (!TEAM_META[t]) return;
  state.curT = t;
  sessionStorage.setItem('hmw_cur_team', t);
  state.selectedSlotIdx = 0;
  document.body.classList.remove('team-aka', 'team-shiro', 'team-niji');
  document.body.classList.add('team-' + t);
  const headTitle = document.getElementById('head-title');
  if (headTitle) headTitle.textContent = `レギオン【向日葵】 // ${TEAM_META[t].n}`;

  if (!fromPopState) applyHistoryState('rudra', t, false);
  updateClock();
  renderAll();
}

function updateClock() {
  const jst = getJstNow();
  const clockEl = document.getElementById('live-clock');
  if (clockEl) clockEl.textContent = `${jst.getFullYear()}/${String(jst.getMonth() + 1).padStart(2, '0')}/${String(jst.getDate()).padStart(2, '0')}(${WDAYS[jst.getDay()]}) ${jst.toTimeString().slice(0, 8)}`;
  const run = getActiveRun(state.curT);
  const days = getCurrentCycleDays(run.weekScope);
  const rangeEl = document.getElementById('cycle-range-label');
  if (rangeEl) rangeEl.textContent = `🔄【${run.weekScope}】周期：${days[0].label} 〜 ${days[6].label}`;
  const nextEl = document.getElementById('next-raid-txt');
  if (nextEl) nextEl.textContent = run.done ? `${TEAM_META[state.curT].n}【${run.title}】：🎉 討伐完了！` : `${TEAM_META[state.curT].n}（${run.weekScope}）：${run.date}`;
}

function getDayCounts(tKey, runObj) {
  const counts = new Array(7).fill(0);
  const sch = (runObj && runObj.schedule) || {};
  const daySets = Array.from({ length: 7 }, () => new Set());

  ((runObj && runObj.slots) || []).forEach((slotName, idx) => {
    if (!slotName) return;
    const owner = getOwnerKeyFromSlot(slotName) || `slot_${idx}`;
    const row = sch[idx] || {};
    for (let d = 0; d < 7; d++) {
      const val = row[d] || '';
      if (val.startsWith('〇') || val.startsWith('△')) {
        daySets[d].add(owner);
      }
    }
  });

  const spotLen = ((runObj && runObj.spots) || []).length;
  for (let d = 0; d < 7; d++) {
    counts[d] = daySets[d].size + spotLen;
  }
  return counts;
}

function getNextWednesdayResetLabel() {
  const jst = getJstNow();
  const nextWed = new Date(jst.getFullYear(), jst.getMonth(), jst.getDate(), 5, 0, 0, 0);
  const daysUntilWed = (3 - jst.getDay() + 7) % 7;
  nextWed.setDate(nextWed.getDate() + daysUntilWed);
  if (nextWed <= jst) nextWed.setDate(nextWed.getDate() + 7);
  const diffMs = nextWed.getTime() - jst.getTime();
  const hours = Math.floor(diffMs / 3600000);
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return days > 0 ? `水曜5時リセットまであと${days}日${remHours}時間` : `水曜5時リセットまであと${remHours}時間`;
}

let homeDigestCache = { fetchedAt: 0, data: null };
let homeDigestMetaBound = false;

async function renderHomeNewsDigest() {
  if (!homeDigestMetaBound) {
    homeDigestMetaBound = true;
    window.addEventListener('hmw:news-meta-updated', () => {
      if (document.getElementById('home-news-digest')) {
        renderHomeNewsDigest();
      }
    });
  }
  const box = document.getElementById('home-news-digest');
  if (!box) return;
  const now = Date.now();
  let fetchError = false;
  if (!homeDigestCache.data || now - homeDigestCache.fetchedAt > 5 * 60 * 1000) {
    try {
      const [offRes, comRes] = await Promise.all([
        fetch(`./data/aion2-news.json?t=${now}`, { cache: 'no-store' }),
        fetch(`./data/discord-news.json?t=${now}`, { cache: 'no-store' })
      ]);
      const official = offRes.ok ? await offRes.json() : null;
      const community = comRes.ok ? await comRes.json() : null;
      if (official || community) {
        homeDigestCache = { fetchedAt: now, data: { official, community } };
      } else {
        fetchError = true;
      }
    } catch (err) {
      fetchError = true;
      console.warn('[HomeDigest] fetch failed:', err);
    }
  }

  const cached = homeDigestCache.data;
  if (!cached) {
    box.innerHTML = `<div class="mini-note">${fetchError ? 'JSON取得に失敗しました（最新情報タブで再確認してください）' : 'データ未取得'}</div>`;
    return;
  }

  const official = cached.official || {};
  const community = cached.community || {};
  const coupons = Array.isArray(official.coupons) ? official.coupons.filter(c => c.status === 'active') : [];
  const events = Array.isArray(official.events) ? official.events.slice(0, 2) : [];
  const shared = Array.isArray(community.items)
    ? community.items.filter(i => !i.status || i.status === 'published').slice(0, 2)
    : [];

  const meta = window.hmwNewsDigestMeta || {};
  const pendingCount = Number(meta.pendingCouponCount || 0);
  const couponHtml = coupons.length
    ? coupons.slice(0, 2).map(c => `<div class="digest-item"><strong>🎁 ${c.code}</strong><span class="mini-note">${c.expires || '期限確認'}</span></div>`).join('')
    : `<div class="digest-item"><span class="mini-note">有効クーポンなし${pendingCount > 0 ? `（候補${pendingCount}件）` : ''}</span><a href="#news" class="mini-note" onclick="showPage('news'); return false;">${pendingCount > 0 ? `要確認候補${pendingCount}件を見る ➔` : '最新情報で見る ➔'}</a></div>`;
  const eventHtml = events.length
    ? events.map(e => `<div class="digest-item"><strong>🎉 ${e.title}</strong><span class="mini-note">${e.period || ''}</span></div>`).join('')
    : '<div class="digest-item"><span class="mini-note">注目イベントなし</span></div>';
  const sharedHtml = shared.length
    ? shared.map(s => `<div class="digest-item"><strong>💬 ${s.title || '共有投稿'}</strong><span class="mini-note">${s.author ? `共有: ${s.author}` : ''}${s.postedAt ? ` (${s.postedAt})` : ''}</span></div>`).join('')
    : '<div class="digest-item"><span class="mini-note">新着共有なし</span></div>';

  const updatedLabel = official.updatedAt || community.updatedAt || '時刻不明';
  const couponHeadLabel = coupons.length === 0 && pendingCount > 0
    ? `クーポン（0件 / 候補${pendingCount}件）`
    : `クーポン（${coupons.length}件）`;
  box.innerHTML = `
    <div class="digest-col"><div class="digest-head">${couponHeadLabel}</div>${couponHtml}</div>
    <div class="digest-col"><div class="digest-head">イベント（${events.length}件）</div>${eventHtml}</div>
    <div class="digest-col"><div class="digest-head">Discord共有（${shared.length}件 / ${updatedLabel}）</div>${sharedHtml}</div>
  `;
}

function renderHomeAndOverview() {
  const tickerEl = document.getElementById('global-status-ticker');
  const homeEl = document.getElementById('home-team-summary');
  const ovEl = document.getElementById('overview-cards');
  const resetLabel = getNextWednesdayResetLabel();
  let tickerHtml = `<strong style="color:var(--acc); margin-right:4px;">📢 全組予定速報：</strong><span class="status-pill pill-thisweek">${resetLabel}</span>`, homeHtml = '', ovHtml = '';

  ['aka', 'shiro', 'niji'].forEach(tKey => {
    const tm = TEAM_META[tKey];
    const run = getActiveRun(tKey);
    const days = getCurrentCycleDays(run.weekScope);
    const counts = getDayCounts(tKey, run);
    let maxCnt = 0, bestIdx = -1, todayIdx = -1;
    days.forEach((d, i) => {
      if (d.isToday) todayIdx = i;
      if (!d.isPast && counts[i] > maxCnt) { maxCnt = counts[i]; bestIdx = i; }
    });

    const scopeCls = getScopeBadgeClass(run.weekScope);
    const stateCls = run.done ? 'pill-done' : run.decided ? 'pill-decided' : 'pill-pending';
    const stateTxt = run.done ? '🎉 討伐完了' : run.decided ? '✅ 決定済み' : '⏳ 調整中・未定';
    const todayHint = todayIdx !== -1 ? `今日 ${counts[todayIdx]}/10名` : '';
    const bestHint = bestIdx !== -1 ? `最有力 ${days[bestIdx].label} (${maxCnt}/10)` : '日程未定';
    const shortDate = run.decided ? run.date : (todayHint ? `${todayHint} / ${bestHint}` : bestHint);

    tickerHtml += `<span class="ticker-chip" onclick="showPage('rudra'); selectTeam('${tKey}')"><span>${tm.icon}${tm.n}</span><span class="status-pill ${stateCls}">${run.done ? '完了' : run.decided ? '決定' : '未定'}</span><span style="color:var(--sub); font-size:0.75rem;">${bestHint}</span></span>`;
    homeHtml += `<div class="home-sum-card" data-team="${tKey}" onclick="showPage('rudra'); selectTeam('${tKey}')"><div class="flex-between mb-6"><strong>${tm.icon} ${tm.n}</strong><span class="status-pill ${scopeCls}">${run.weekScope}</span></div><div class="mb-6"><span class="status-pill ${stateCls}">${stateTxt}</span></div><div style="font-size:0.8rem; font-weight:700;">${run.decided ? `📅 確定：${run.date}` : `⏳ ${shortDate}`}</div></div>`;
    ovHtml += `<div class="ov-card ${tKey === state.curT ? 'selected' : ''}" data-team="${tKey}" onclick="selectTeam('${tKey}')"><div class="ov-top"><span>${tm.icon} ${tm.n}</span><div><span class="status-pill ${scopeCls}">${run.weekScope}</span> <span class="status-pill ${stateCls}">${run.done ? '完了' : run.decided ? '決定' : '未定'}</span></div></div><div class="ov-date">📅 ${run.decided ? '確定' : '予想'}：${run.date}</div><div class="ov-status">${run.done ? '🎉 討伐完了！' : bestIdx === -1 ? '⚪ 予定入力待ち' : `🔥 最多 ${days[bestIdx].label} (${maxCnt}/10名)`}</div></div>`;
  });

  if (tickerEl) tickerEl.innerHTML = tickerHtml;
  if (homeEl) homeEl.innerHTML = homeHtml;
  if (ovEl) ovEl.innerHTML = ovHtml;
  renderHomeNewsDigest();
}

function buildPtRoleSummaryHtml(slotsSlice) {
  const c = { tank: 0, heal: 0, buff: 0, dps: 0, filled: 0 };
  let gsSum = 0, gsCnt = 0, cpSum = 0, cpCnt = 0;

  slotsSlice.forEach(s => {
    if (!s) return;
    c.filled++;
    const m = String(s).match(/\(([^()]+)\)$/);
    c[getJobRole(m ? m[1] : '')]++;
    const st = findCharStatsFromSlot(s);
    if (st) {
      const gsNum = Number(String(st.gs || '').replace(/,/g, ''));
      const cpNum = Number(String(st.cp || '').replace(/,/g, ''));
      if (gsNum > 0) { gsSum += gsNum; gsCnt++; }
      if (cpNum > 0) { cpSum += cpNum; cpCnt++; }
    }
  });

  let warn = '';
  if (c.filled > 0) {
    if (c.heal === 0) warn += `<span style="background:#e11d48;color:#fff;font-size:0.68rem;padding:1px 6px;border-radius:5px;margin-left:4px;">⚠️治癒なし</span>`;
    if (c.buff === 0) warn += `<span style="background:#d97706;color:#fff;font-size:0.68rem;padding:1px 6px;border-radius:5px;margin-left:4px;">⚠️支援なし</span>`;
  }

  let avgHtml = '';
  if (gsCnt > 0 || cpCnt > 0) {
    const parts = [];
    if (cpCnt > 0) parts.push(`平均CP ${Math.round(cpSum / cpCnt).toLocaleString()}`);
    if (gsCnt > 0) parts.push(`平均GS ${Math.round(gsSum / gsCnt).toLocaleString()}`);
    avgHtml = `<span class="pt-avg-cp-badge">⚔️ ${parts.join(' / ')}</span>`;
  }

  return `<span style="font-size:0.72rem;font-weight:800;margin-left:6px;">[🛡${c.tank} 💚${c.heal} 💛${c.buff} ⚔️${c.dps}]</span>${avgHtml}${warn}`;
}

function prioritizeScheduleView() {
  const rudraPage = document.getElementById('rudra');
  const matrixHead = document.getElementById('matrix-head');
  const matrixCard = matrixHead ? matrixHead.closest('.bento-card, .glass-panel') : null;
  const clockBar = document.querySelector('.live-clock-bar');
  const adminBtn = document.getElementById('toggle-admin-btn');
  const adminContainer = adminBtn ? adminBtn.parentElement : null;
  if (!rudraPage || !matrixCard || rudraPage.dataset.reordered === '1') return;
  rudraPage.dataset.reordered = '1';
  if (clockBar) rudraPage.appendChild(clockBar);
  if (adminContainer) rudraPage.appendChild(adminContainer);
}

// === 5. ルドラ編成ボード・1週間マトリクス・予定入力 ===
function renderRaidBoard() {
  const tm = TEAM_META[state.curT];
  const run = getActiveRun(state.curT);
  const td = state.raids[state.curT];
  const days = getCurrentCycleDays(run.weekScope);
  const counts = getDayCounts(state.curT, run);

  const kickerEl = document.getElementById('board-kicker');
  if (kickerEl) kickerEl.textContent = `${tm.icon} ${tm.kicker}`;
  const titleEl = document.getElementById('board-title');
  if (titleEl) titleEl.textContent = `${tm.n} ルドラ週間編成ボード【${run.title}】`;
  const dtDispEl = document.getElementById('raid-datetime-display');
  if (dtDispEl) dtDispEl.textContent = run.date;
  const dtInputEl = document.getElementById('raid-datetime-input');
  if (dtInputEl && document.activeElement !== dtInputEl) {
    dtInputEl.value = (run.date && !run.date.startsWith('未定')) ? run.date : '';
  }

  const wBadge = document.getElementById('board-week-badge');
  if (wBadge) {
    wBadge.className = `status-pill ${getScopeBadgeClass(run.weekScope)}`;
    wBadge.textContent = getScopeBadgeLabel(run.weekScope);
  }

  const sBadge = document.getElementById('board-state-badge');
  if (sBadge) {
    sBadge.className = `status-pill ${run.done ? 'pill-done' : run.decided ? 'pill-decided' : 'pill-pending'}`;
    sBadge.textContent = run.done ? '🎉 討伐完了' : run.decided ? '✅ 決定済み' : '⏳ 調整中・未定';
  }

  const dBadge = document.getElementById('board-diff-badge');
  if (dBadge) {
    if (run.diff) {
      dBadge.style.display = 'inline-block';
      dBadge.className = `diff-pill ${run.diff === 'イージー' ? 'diff-pill-easy' : run.diff === 'ハード' ? 'diff-pill-hard' : 'diff-pill-normal'}`;
      dBadge.textContent = `基本：${run.diff}`;
    } else dBadge.style.display = 'none';
  }

  document.querySelectorAll('.week-scope-btn').forEach(b => {
    const scope = b.dataset.wscope;
    const rangeDays = getCurrentCycleDays(scope);
    const label = scope === '3週目' ? '3週目' : scope === '来週' ? '来週' : '今週';
    b.textContent = `${label}（${rangeDays[0].label.split('(')[0]}〜${rangeDays[6].label.split('(')[0]}）`;
    b.classList.toggle('active', run.weekScope === scope);
  });
  const decidedBtn = document.getElementById('set-decided-btn');
  const pendingBtn = document.getElementById('set-pending-btn');
  if (decidedBtn) decidedBtn.classList.toggle('active', !!run.decided);
  if (pendingBtn) pendingBtn.classList.toggle('active', !run.decided);
  document.querySelectorAll('.diff-btn').forEach(b => b.classList.toggle('active', (run.diff || '') === b.dataset.diff));

  const completeBtn = document.getElementById('complete-toggle-btn');
  if (completeBtn) {
    completeBtn.classList.toggle('active', !!run.done);
    completeBtn.textContent = run.done ? '✅ 討伐完了（解除する）' : '🎉 討伐完了にする';
  }

  const resetWeekBtn = document.getElementById('reset-week-btn');
  if (resetWeekBtn) {
    const keepBtn = document.getElementById('reset-schedule-only-btn');
    if (keepBtn) keepBtn.onclick = resetScheduleOnly;

    const promoteBtn = document.getElementById('promote-nextweek-btn');
    if (promoteBtn) {
      promoteBtn.onclick = promoteNextWeekToThisWeek;
      promoteBtn.style.display = run.weekScope === '来週' ? 'inline-block' : 'none';
    }
  }

  const runTabsEl = document.getElementById('run-tabs');
  if (runTabsEl) {
    runTabsEl.innerHTML = td.runs.map((r, i) =>
      `<button type="button" class="run-tab-btn ${i === td.curRun ? 'active' : ''}" onclick="switchRunTab(${i})">${r.done ? '✅' : '⚔️'} ${formatRunTabTitle(r.title, i)}</button>`
    ).join('');
  }

  let pt1 = '', pt2 = '';
  for (let i = 0; i < 10; i++) {
    const row = `<div class="pt-slot-row ${state.selectedSlotIdx >= 0 && state.selectedSlotIdx === i ? 'active-slot' : ''}" onclick="selectPtSlot(${i})">
      <span class="roster-num">${i === 0 ? '👑1' : (i % 5) + 1}</span>
      <input type="text" class="base-field" data-bidx="${i}" value="${run.slots[i] || ''}" placeholder="キャラ名(職)" onclick="event.stopPropagation(); selectPtSlotOnly(${i})" oninput="updatePtSlotText(${i}, this.value)">
      ${run.slots[i] ? `<button type="button" class="del-btn" onclick="event.stopPropagation(); clearPtSlot(${i})">×</button>` : ''}
    </div>`;
    if (i < 5) pt1 += row; else pt2 += row;
  }
  const pt1Role = buildPtRoleSummaryHtml(run.slots.slice(0, 5));
  const pt2Role = buildPtRoleSummaryHtml(run.slots.slice(5, 10));
  const baseInputsEl = document.getElementById('base-inputs');
  if (baseInputsEl) {
    baseInputsEl.innerHTML = `<div><strong>🛡️ 第1PT（5名）</strong>${pt1Role}${pt1}</div><div><strong>⚔️ 第2PT（5名）</strong>${pt2Role}${pt2}</div>`;
  }

  const allPool = [];
  state.members.forEach(m => {
    const tIcon = TEAM_META[m.mainTeam]?.icon || '🌻';
    const mCp = m.cp ? ` <small style="color:var(--acc);">CP${m.cp}</small>` : '';
    allPool.push({ raw: `${m.name}(${normalizeJob(m.mainJob)})`, html: `${tIcon} ${m.name}${formatJobBadge(m.mainJob)}${mCp}` });
    (m.subChars || []).forEach(s => {
      const sIcon = s.team && TEAM_META[s.team] ? TEAM_META[s.team].icon : '🌱';
      const sCp = s.cp ? ` <small style="color:var(--acc);">CP${s.cp}</small>` : '';
      allPool.push({ raw: `${s.name}(${normalizeJob(s.job)})`, html: `${sIcon} ${s.name}${formatJobBadge(s.job)}${sCp}` });
    });
  });
  const paletteEl = document.getElementById('member-palette');
  if (paletteEl) {
    paletteEl.innerHTML = `<strong>🌻 登録メンバーからワンタップ配置</strong><div class="palette-grid">${
      allPool.map(p => `<button type="button" class="pal-btn" onclick="assignSlot('${p.raw.replace(/'/g, "\\'")}')">${p.html}</button>`).join('')
    }</div>`;
  }

  const unenteredBar = document.getElementById('unentered-members-bar');
  if (unenteredBar) {
    const missingInfo = getMissingOwnersForScope(state.curT, run.weekScope);
    const uniqueOwnerCount = new Set(
      (run.slots || [])
        .map((slotName, idx) => slotName ? (getOwnerKeyFromSlot(slotName) || `slot_${idx}`) : null)
        .filter(Boolean)
    ).size;

    if (!missingInfo.hasAssigned) {
      unenteredBar.innerHTML = `<span style="color:var(--sub);">👥 まだPTメンバーが配置されていません（下の管理メニューからメンバーを配置してください）</span>`;
    } else if (!missingInfo.hasActiveDays) {
      unenteredBar.innerHTML = `<span>📅 今週の全日程は終了しました</span>`;
    } else if (missingInfo.missingLabels.length > 0) {
      unenteredBar.innerHTML = `<strong style="color:var(--acc);">⏳ 予定未入力（あと${missingInfo.missingLabels.length}名）：</strong><span>${missingInfo.missingLabels.join(' / ')}</span>`;
    } else {
      unenteredBar.innerHTML = `<strong style="color:#16a34a;">✅ 配置メンバー全員（${uniqueOwnerCount}名）の予定が入力済みです！</strong>`;
    }
  }

  let maxCnt = 0;
  days.forEach((d, i) => { if (!d.isPast && counts[i] > maxCnt) maxCnt = counts[i]; });
  const matrixHeadEl = document.getElementById('matrix-head');
  if (matrixHeadEl) {
    matrixHeadEl.innerHTML = `<tr><th class="sticky-col">【${run.weekScope}】2PT編成</th>${
      days.map((d, i) => {
        if (d.isPast) return `<th class="past-col">${d.label}<br><small>終了</small></th>`;
        const isFull = counts[i] >= 10;
        const fullStyle = isFull ? 'background:rgba(250,204,21,0.32);border:2px solid #eab308;' : '';
        return `<th class="${maxCnt > 0 && counts[i] === maxCnt ? 'best-day-col' : ''} ${d.isToday ? 'today-col' : ''}" style="${fullStyle}">${d.label}${d.isToday ? '📍' : ''}${isFull ? '<br><small style="color:#eab308;">👑10名達成</small>' : ''}</th>`;
      }).join('')
    }</tr>`;
  }

  let rows = '';
  run.slots.forEach((name, idx) => {
    if (idx === 0) rows += `<tr><td colspan="8" style="background:var(--acc-soft); color:var(--acc); font-weight:800; text-align:left; padding:5px 10px;">🛡️ 第1パーティ（PT1・5名）${pt1Role}</td></tr>`;
    if (idx === 5) rows += `<tr><td colspan="8" style="background:var(--acc-soft); color:var(--acc); font-weight:800; text-align:left; padding:5px 10px;">⚔️ 第2パーティ（PT2・5名）${pt2Role}</td></tr>`;
    const isMine = isMySlot(name);
    const dispHtml = name ? formatSlotWithJobColor(name) : `（空き枠 ${idx + 1}）`;
    const selfBadge = isMine ? `<span class="my-self-tag">自分</span>` : '';
    const tk = run.tickets && run.tickets[idx] ? `<span class="ticket-mini">🎟️券</span>` : '';
    let rowHasConflict = false;
    const cells = days.map((d, dIdx) => {
      const val = (run.schedule[idx] && run.schedule[idx][dIdx]) || '';
      const f = DAY_CHOICES.find(c => c.val === val) || DAY_CHOICES[0];
      const isBestCol = !d.isPast && maxCnt > 0 && counts[dIdx] === maxCnt;
      const conflicts = !d.isPast && typeof findOwnerTimeConflicts === 'function'
        ? findOwnerTimeConflicts(state.curT, run, idx, dIdx, val)
        : [];
      if (conflicts.length > 0) rowHasConflict = true;
      const conflictHtml = conflicts.length > 0
        ? `<br><span class="hmw-conflict-badge" title="${conflicts.map(c => `${c.teamName}:${c.slotName}(${c.val})`).join(' / ')}" style="display:inline-block;margin-top:2px;padding:1px 5px;border-radius:5px;background:rgba(225,29,72,0.25);border:1px solid #fb7185;color:#fecdd3;font-size:0.65rem;font-weight:800;">⚠重複</span>`
        : '';
      const tdClasses = [
        d.isPast ? 'past-col is-past-day' : '',
        isBestCol ? 'best-day-col' : ''
      ].filter(Boolean).join(' ');
      const canPick = !d.isPast && canEditScheduleSlot(run, idx);
      const clickAttr = canPick && typeof window.openMatrixCellPicker === 'function'
        ? ` onclick="event.stopPropagation(); openMatrixCellPicker(this, ${idx}, ${dIdx});" style="cursor:pointer;" title="クリックして予定時間を入力"`
        : '';
      return `<td class="${tdClasses}"${d.isPast ? ' data-past="true"' : ''}${clickAttr}><span class="cell-badge ${f.cls}">${f.label}</span>${conflictHtml}</td>`;
    }).join('');
    const clearBtnHtml = (name && typeof clearPtSlot === 'function')
      ? `<button type="button" class="del-btn hmw-slot-clear-btn" title="この枠を空にする" onclick="event.stopPropagation(); clearPtSlot(${idx});" style="margin-left:4px;padding:0 5px;font-size:0.72rem;line-height:1.3;">×</button>`
      : '';
    const isEmpty = !name;
    const ptIndex = idx < 5 ? 0 : 1;
    const clsList = [];
    if (isEmpty) clsList.push('rudra-slot-empty');
    if (isMine) clsList.push('my-highlight-row');
    if (rowHasConflict) clsList.push('hmw-conflict-row');
    const emptyAttrs = isEmpty
      ? ` class="${clsList.join(' ')}" data-rudra-empty-slot="1" data-group="${state.curT}" data-run-index="${td.curRun}" data-pt-index="${ptIndex}" data-slot-index="${idx}"`
      : (clsList.length ? ` class="${clsList.join(' ')}"` : '');
    rows += `<tr${emptyAttrs}><td class="sticky-col"><strong>${idx === 0 ? '👑' : ''}${dispHtml}</strong>${selfBadge}${tk}${clearBtnHtml}${rowHasConflict ? ' <span style="color:#fb7185;font-size:0.7rem;font-weight:800;">⚠要確認</span>' : ''}</td>${cells}</tr>`;
  });

  (run.spots || []).forEach((sp, sIdx) => {
    const cells = days.map(d => d.isPast ? `<td class="past-col"><span class="cell-badge cell-none">終了</span></td>` : `<td><span class="cell-badge cell-ok">〇助っ人</span></td>`).join('');
    rows += `<tr><td class="sticky-col"><span class="srv-badge">${sp.server || '助っ人'}</span><strong>${sp.name}</strong>${formatJobBadge(sp.role || '自由')}<button type="button" class="del-btn" onclick="removeSpot(${sIdx})">削除</button></td>${cells}</tr>`;
  });

  const matrixBodyEl = document.getElementById('matrix-body');
  if (matrixBodyEl) matrixBodyEl.innerHTML = rows;
  const matrixTableEl = matrixBodyEl ? matrixBodyEl.closest('table') : null;
  if (matrixTableEl) {
    let pendingBody = matrixTableEl.querySelector('tbody.rudra-pending-group');
    if (!pendingBody) {
      pendingBody = document.createElement('tbody');
      pendingBody.className = 'rudra-pending-group';
      const footEl = matrixTableEl.querySelector('tfoot');
      matrixTableEl.insertBefore(pendingBody, footEl || null);
    }
    pendingBody.dataset.group = state.curT;
    pendingBody.dataset.runIndex = String(td.curRun);
  }
  const spotLen = (run.spots || []).length;
  const matrixFootEl = document.getElementById('matrix-foot');
  if (matrixFootEl) {
    matrixFootEl.innerHTML = `<tr><th class="sticky-col">合計人数 / 最多時間 / 決定</th>${
      days.map((d, i) => {
        if (d.isPast) return `<td class="past-col"><small>終了済</small></td>`;
        const freqSets = {};
        (run.slots || []).forEach((slotName, idx) => {
          if (!slotName) return;
          const v = (run.schedule && run.schedule[idx] && run.schedule[idx][i]) || '';
          if (v.startsWith('〇')) {
            const t = v.replace('〇', '');
            const owner = getOwnerKeyFromSlot(slotName) || `slot_${idx}`;
            if (!freqSets[t]) freqSets[t] = new Set();
            freqSets[t].add(owner);
          }
        });
        let bestT = '', topN = 0;
        Object.keys(freqSets).forEach(t => {
          const cnt = freqSets[t].size;
          if (cnt > topN) { topN = cnt; bestT = t; }
        });
        const timeHint = bestT ? `<br><small style="color:var(--acc);font-weight:800;">⏰${bestT}(${topN + spotLen}名)</small>` : '';
        const isFull = counts[i] >= 10;
        const cellBg = isFull ? 'background:rgba(250,204,21,0.22);' : '';
        return `<td style="${cellBg}"><strong>${isFull ? '👑' : ''}${counts[i]}/10名</strong>${timeHint}<br><button type="button" class="decide-day-btn" onclick="decideDay(${i})">👑 この日で決定</button></td>`;
      }).join('')
    }</tr>`;
  }

  const voterSel = document.getElementById('voter-select');
  if (voterSel) {
    const prevVal = voterSel.value;
    voterSel.innerHTML = run.slots.map((n, i) => `<option value="${i}">[${i < 5 ? '第1PT' : '第2PT'}] ${n || `空き枠${i + 1}`}${isMySlot(n) ? ' ★自分' : ''}</option>`).join('');
    if (prevVal !== '' && voterSel.dataset.userPicked === '1') {
      voterSel.value = prevVal;
    } else {
      const autoIdx = run.slots.findIndex(n => isMySlot(n));
      voterSel.value = autoIdx !== -1 ? String(autoIdx) : (prevVal || '0');
    }
    const mIdx = voterSel.value;
    const ticketBtn = document.getElementById('my-ticket-btn');
    if (ticketBtn) ticketBtn.classList.toggle('has-ticket', !!(run.tickets && run.tickets[mIdx]));

    const myCardsBox = document.getElementById('my-week-cards');
    const activeSlotLabel = run.slots[Number(mIdx)] || `空き枠${Number(mIdx) + 1}`;
    const activePtLabel = Number(mIdx) < 5 ? '第1PT' : '第2PT';
    const activeSelfTag = isMySlot(run.slots[Number(mIdx)]) ? '・自分' : '';
    const canEditCurSlot = canEditScheduleSlot(run, Number(mIdx));

    const editorBanner = document.getElementById('hmw-active-editor-banner');
    if (editorBanner) {
      const suffix = canEditCurSlot ? '' : '【🔒閲覧のみ：自分以外の枠】';
      editorBanner.textContent = `✏️ いま編集中：${activeSlotLabel}（${activePtLabel}${activeSelfTag}）${suffix}`;
    }

    const bulkBar = document.getElementById('my-bulk-bar');
    if (bulkBar) {
      const bulkOpts = DAY_CHOICES.map(c => `<option value="${c.val}">${c.label}</option>`).join('');
      bulkBar.innerHTML = `<div class="btn-row mb-6" style="align-items:center;">
          <span style="font-size:0.78rem; font-weight:800; color:var(--acc);">⚡ 残り全日程に一括反映：</span>
          <select id="bulk-choice-select" style="width:auto; padding:4px 8px; font-size:0.78rem;">${bulkOpts}</select>
          <button type="button" class="btn btn-sm" onclick="applyBulkSchedule()">残り日程に一括入力</button>
        </div>`;
    }

    if (myCardsBox) {
      myCardsBox.innerHTML = days.map((d, dIdx) => {
        if (d.isPast) return `<div class="my-day-card past-card"><div class="my-day-title">${d.label}</div><select class="my-time-select" disabled><option>🔒 終了</option></select></div>`;
        const curV = (run.schedule[mIdx] && run.schedule[mIdx][dIdx]) || '';
        const opts = DAY_CHOICES.map(c => `<option value="${c.val}" ${c.val === curV ? 'selected' : ''}>${c.label}</option>`).join('');
        return `<div class="my-day-card"><div class="my-day-title">${d.label}</div><select class="my-time-select" ${canEditCurSlot ? '' : 'disabled'} onchange="setMyDay(${mIdx},${dIdx},this.value)">${opts}</select></div>`;
      }).join('');
    }
  }

  renderWeekScopeHint(state.curT);
  renderWeekScopeBadges(state.curT);
}

function renderWeekScopeHint(tKey) {
  const run = getActiveRun(tKey);
  const el = document.getElementById('week-scope-hint');
  if (!el) return;
  const days = getCurrentCycleDays(run.weekScope);
  el.textContent = `表示中：${run.weekScope}（${days[0].label} 〜 ${days[6].label}） / 週ごとの予定・決定状態は個別に保持されます`;
}

function renderWeekScopeBadges(tKey) {
  const run = getActiveRun(tKey);
  const box = document.getElementById('week-scope-badges');
  if (box) {
    box.innerHTML = WEEK_SCOPES.map(sc => {
      const b = ensureRunWeekBucket(run, sc);
      const active = run.weekScope === sc;
      const tag = b && b.done ? '✅完了' : (b && b.decided ? '👑決定' : '⏳調整中');
      return `<button type="button" class="pill-btn ${active ? 'active' : ''}" onclick="setWeekScope('${sc}')">${sc}：${tag}</button>`;
    }).join('');
  }
  document.querySelectorAll('.week-scope-badge[data-scope-badge]').forEach(el => {
    const sc = el.dataset.scopeBadge;
    const b = ensureRunWeekBucket(run, sc);
    const active = run.weekScope === sc;
    const tag = b && b.done ? '✅完了' : (b && b.decided ? '👑決定' : '⏳調整中');
    el.textContent = `${sc}：${tag}`;
    el.classList.toggle('active', active);
  });
}

function getMissingOwnersForScope(tKey, scope) {
  const run = getActiveRun(tKey);
  const days = getCurrentCycleDays(scope || run.weekScope);
  const activeIndices = days.map((d, i) => (!d.isPast ? i : -1)).filter(i => i >= 0);
  const slots = Array.isArray(run.slots) ? run.slots : [];
  const ownerMap = new Map();

  slots.forEach((slotName, idx) => {
    if (!slotName) return;
    const owner = getOwnerKeyFromSlot(slotName) || `slot_${idx}`;
    if (!ownerMap.has(owner)) {
      ownerMap.set(owner, { label: String(slotName).replace(/\([^()]*\)$/, '').trim(), indices: [] });
    }
    ownerMap.get(owner).indices.push(idx);
  });

  if (ownerMap.size === 0) return { hasAssigned: false, hasActiveDays: activeIndices.length > 0, missingLabels: [] };
  if (activeIndices.length === 0) return { hasAssigned: true, hasActiveDays: false, missingLabels: [] };

  const missingLabels = [];
  ownerMap.forEach(info => {
    const hasInput = info.indices.some(idx => {
      const row = (run.schedule && run.schedule[idx]) || {};
      return activeIndices.some(dIdx => Boolean(row[dIdx]));
    });
    if (!hasInput) missingLabels.push(info.label);
  });

  return { hasAssigned: true, hasActiveDays: true, missingLabels };
}

function findOwnerTimeConflicts(tKey, run, slotIdx, dayIdx, val) {
  if (!val || !val.startsWith('〇')) return [];
  const targetOwner = getOwnerKeyFromSlot((run.slots || [])[slotIdx]);
  if (!targetOwner) return [];
  const conflicts = [];
  const targetTime = val.replace('〇', '');

  ['aka', 'shiro', 'niji'].forEach(otherKey => {
    const otherTd = state.raids[otherKey];
    if (!otherTd || !Array.isArray(otherTd.runs)) return;
    otherTd.runs.forEach((r, rIdx) => {
      if ((r.weekScope || '今週') !== (run.weekScope || '今週')) return;
      (r.slots || []).forEach((sName, sIdx) => {
        if (otherKey === tKey && r === run && sIdx === slotIdx) return;
        if (!sName) return;
        if (getOwnerKeyFromSlot(sName) !== targetOwner) return;
        const otherVal = (r.schedule && r.schedule[sIdx] && r.schedule[sIdx][dayIdx]) || '';
        if (otherVal.startsWith('〇') && otherVal.replace('〇', '') === targetTime) {
          conflicts.push({ teamKey: otherKey, teamName: TEAM_META[otherKey].n, runIdx: rIdx, slotName: sName, val: otherVal });
        }
      });
    });
  });
  return conflicts;
}

function selectPtSlot(idx) {
  state.selectedSlotIdx = idx;
  renderRaidBoard();
}

function selectPtSlotOnly(idx) {
  state.selectedSlotIdx = idx;
}

function updatePtSlotText(idx, value) {
  if (!requireDiscordLogin('PT枠の編集')) return;
  const run = getActiveRun(state.curT);
  const trimmed = String(value || '').trim();
  if (trimmed) {
    const dupIdx = findDuplicateOwnerSlotIndex(run.slots, idx, trimmed);
    if (dupIdx !== -1) {
      showToast(`⚠️ 同一メンバーが既に枠${dupIdx + 1}に配置されています`);
    }
  }
  run.slots[idx] = value;
  saveLocalBackup();
  hmwScheduleRaidSaveToGAS(900);
}

function clearPtSlot(idx) {
  if (!requireDiscordLogin('PT枠のクリア')) return;
  const run = getActiveRun(state.curT);
  run.slots[idx] = '';
  if (run.schedule) delete run.schedule[idx];
  if (run.tickets) delete run.tickets[idx];
  syncRunWeekBucket(run, 'save');
  saveLocalBackup();
  renderAll();
  hmwScheduleRaidSaveToGAS(500);
  showToast(`枠${idx + 1}を空にしました`);
}

function assignSlot(rawLabel) {
  if (!requireDiscordLogin('PT枠への配置')) return;
  const run = getActiveRun(state.curT);
  let targetIdx = state.selectedSlotIdx;
  if (targetIdx < 0 || targetIdx >= 10) {
    targetIdx = run.slots.findIndex(s => !s);
    if (targetIdx === -1) targetIdx = 0;
  }
  const dupIdx = findDuplicateOwnerSlotIndex(run.slots, targetIdx, rawLabel);
  if (dupIdx !== -1) {
    return showToast(`⚠️ ${rawLabel} は既に枠${dupIdx + 1}に配置されています`);
  }
  run.slots[targetIdx] = rawLabel;
  state.selectedSlotIdx = (targetIdx + 1) % 10;
  syncRunWeekBucket(run, 'save');
  saveLocalBackup();
  renderAll();
  hmwScheduleRaidSaveToGAS(500);
  showToast(`枠${targetIdx + 1}に ${rawLabel} を配置しました`);
}

function setWeekScope(scope) {
  if (!WEEK_SCOPES.includes(scope)) return;
  const td = state.raids[state.curT];
  const run = getActiveRun(state.curT);
  syncRunWeekBucket(run, 'save');
  run.weekScope = scope;
  setLocalViewWeek(state.curT, td ? td.curRun : 0, scope);
  syncRunWeekBucket(run, 'load');
  saveLocalBackup();
  updateClock();
  renderAll();
}

function setDecidedState(isDecided) {
  if (!requireDiscordLogin('決定状態の変更')) return;
  const run = getActiveRun(state.curT);
  run.decided = Boolean(isDecided);
  syncRunWeekBucket(run, 'save');
  saveLocalBackup();
  renderAll();
  hmwScheduleRaidSaveToGAS(400);
}

function setRunDifficulty(diff) {
  if (!requireDiscordLogin('難易度の変更')) return;
  const run = getActiveRun(state.curT);
  run.diff = diff || '';
  saveLocalBackup();
  renderAll();
  hmwScheduleRaidSaveToGAS(400);
}

function toggleRunComplete() {
  if (!requireDiscordLogin('討伐完了状態の切替')) return;
  const run = getActiveRun(state.curT);
  run.done = !run.done;
  syncRunWeekBucket(run, 'save');
  saveLocalBackup();
  updateClock();
  renderAll();
  hmwScheduleRaidSaveToGAS(400);
  showToast(run.done ? '🎉 討伐完了にしました！' : '討伐完了を解除しました');
}

function addNewRunTab() {
  if (!requireDiscordLogin('回数の追加')) return;
  const td = state.raids[state.curT];
  if (!td || !Array.isArray(td.runs)) return;
  const prevRun = getActiveRun(state.curT);
  if (prevRun) syncRunWeekBucket(prevRun, 'save');
  const nextNum = td.runs.length + 1;
  const newRun = createEmptyRun(prevRun ? prevRun.diff : '', nextNum);
  td.runs.push(newRun);
  td.curRun = td.runs.length - 1;
  saveLocalBackup();
  updateClock();
  renderAll();
  hmwScheduleRaidSaveToGAS(400);
  showToast(`⚔️ ${newRun.title} を追加しました`);
}

function saveManualDatetime() {
  if (!requireDiscordLogin('日時の保存')) return;
  const input = document.getElementById('raid-datetime-input');
  const val = (input && input.value || '').trim();
  if (!val) return showToast('⚠️ 日時を入力してください');
  const run = getActiveRun(state.curT);
  run.date = val;
  run.decided = true;
  syncRunWeekBucket(run, 'save');
  saveLocalBackup();
  updateClock();
  renderAll();
  hmwScheduleRaidSaveToGAS(400);
  showToast(`📅 ${val} を保存しました`);
}

function decideDay(dayIdx) {
  if (!requireDiscordLogin('開催日の決定')) return;
  const run = getActiveRun(state.curT);
  const days = getCurrentCycleDays(run.weekScope);
  const d = days[dayIdx];
  if (!d || d.isPast) return showToast('⚠️ 終了した日程は選択できません');

  const freq = {};
  (run.slots || []).forEach((slotName, idx) => {
    if (!slotName) return;
    const v = (run.schedule && run.schedule[idx] && run.schedule[idx][dayIdx]) || '';
    if (v.startsWith('〇')) {
      const t = v.replace('〇', '');
      freq[t] = (freq[t] || 0) + 1;
    }
  });
  let bestTime = '21:00〜', topCount = 0;
  Object.keys(freq).forEach(t => {
    if (freq[t] > topCount) { topCount = freq[t]; bestTime = t; }
  });

  run.date = `${d.label} ${bestTime}`;
  run.decided = true;
  syncRunWeekBucket(run, 'save');
  saveLocalBackup();
  updateClock();
  renderAll();
  hmwScheduleRaidSaveToGAS(400);
  showToast(`👑 ${run.date} で決定しました！`);
}

function setMyDay(slotIdx, dayIdx, val) {
  const run = getActiveRun(state.curT);
  if (!guardScheduleSlotEdit(run, slotIdx, '予定の変更')) {
    renderRaidBoard();
    return;
  }
  if (!run.schedule) run.schedule = {};
  if (!run.schedule[slotIdx]) run.schedule[slotIdx] = {};
  run.schedule[slotIdx][dayIdx] = val;
  syncRunWeekBucket(run, 'save');
  saveLocalBackup();
  renderAll();
  hmwScheduleRaidSaveToGAS(500);
}

function applyBulkSchedule() {
  const voterSel = document.getElementById('voter-select');
  const bulkSel = document.getElementById('bulk-choice-select');
  if (!voterSel || !bulkSel) return;
  const slotIdx = Number(voterSel.value);
  const val = bulkSel.value;
  const run = getActiveRun(state.curT);
  if (!guardScheduleSlotEdit(run, slotIdx, '一括入力')) return;

  const days = getCurrentCycleDays(run.weekScope);
  if (!run.schedule) run.schedule = {};
  if (!run.schedule[slotIdx]) run.schedule[slotIdx] = {};
  days.forEach((d, idx) => {
    if (!d.isPast) run.schedule[slotIdx][idx] = val;
  });
  syncRunWeekBucket(run, 'save');
  saveLocalBackup();
  renderAll();
  hmwScheduleRaidSaveToGAS(500);
  showToast('⚡ 残り全日程に一括入力しました');
}

function resetScheduleOnly() {
  if (!requireDiscordLogin('予定のリセット')) return;
  const run = getActiveRun(state.curT);
  if (!confirm(`${TEAM_META[state.curT].n}【${run.weekScope}】の予定入力・決定状態をリセットしますか？（PT枠は維持されます）`)) return;
  run.schedule = {};
  run.tickets = {};
  run.decided = false;
  run.done = false;
  run.date = '未定（下の1週間予定一覧から決定）';
  syncRunWeekBucket(run, 'save');
  saveLocalBackup();
  renderAll();
  saveToGAS({ section: 'raids', allowRaidReset: true });
  showToast('🔄 予定をリセットしました');
}

function promoteNextWeekToThisWeek() {
  if (!requireDiscordLogin('来週予定の繰り上げ')) return;
  const td = state.raids[state.curT];
  const run = getActiveRun(state.curT);
  syncRunWeekBucket(run, 'save');
  const nextBucket = ensureRunWeekBucket(run, '来週');
  const thirdBucket = ensureRunWeekBucket(run, '3週目');
  if (!confirm(`${TEAM_META[state.curT].n}の「来週」予定を「今週」へ繰り上げますか？`)) return;

  run.weekBuckets['今週'] = cloneBucketData(nextBucket);
  run.weekBuckets['来週'] = cloneBucketData(thirdBucket);
  run.weekBuckets['3週目'] = cloneBucketData({ schedule: {}, memos: {}, tickets: {}, decided: false, done: false, date: '未定（下の1週間予定一覧から決定）' });
  run.weekScope = '今週';
  setLocalViewWeek(state.curT, td ? td.curRun : 0, '今週');
  syncRunWeekBucket(run, 'load');
  saveLocalBackup();
  renderAll();
  hmwScheduleRaidSaveToGAS(400);
  showToast('⏭️ 来週の予定を今週へ繰り上げました');
}

function buildDecidedNoticeText() {
  const tm = TEAM_META[state.curT];
  const run = getActiveRun(state.curT);
  const days = getCurrentCycleDays(run.weekScope);
  const pt1 = run.slots.slice(0, 5).filter(Boolean).join(' / ') || '未定';
  const pt2 = run.slots.slice(5, 10).filter(Boolean).join(' / ') || '未定';
  return [
    `🌻 レギオン【向日葵】${tm.icon}${tm.n} ルドラ確定告知`,
    `・対象：${run.weekScope}（${days[0].label}〜${days[6].label}） / ${run.title}`,
    `・日時：${run.date}`,
    `・第1PT：${pt1}`,
    `・第2PT：${pt2}`
  ].join('\n');
}

function clearRudraEditingSlot() {
  const banner = document.getElementById('hmw-active-editor-banner');
  if (banner) banner.textContent = '';
  state.selectedSlotIdx = -1;
}

// === 6. メンバー管理・助っ人枠・募集/確定告知コピー・初期化 ===
function addSpot() {
  if (!requireDiscordLogin('助っ人枠の追加')) return;
  const run = getActiveRun(state.curT);
  const nameInput = document.getElementById('spot-name-in') || document.getElementById('spot-name');
  const roleInput = document.getElementById('spot-role-in') || document.getElementById('spot-role');
  const serverInput = document.getElementById('spot-server-in') || document.getElementById('spot-server');
  const name = (nameInput && nameInput.value || '').trim();
  if (!name) return showToast('⚠️ 助っ人名を入力してください');

  if (!Array.isArray(run.spots)) run.spots = [];
  run.spots.push({
    name,
    role: normalizeJob(roleInput && roleInput.value ? roleInput.value : '自由'),
    server: (serverInput && serverInput.value || '').trim() || '助っ人'
  });
  if (nameInput) nameInput.value = '';
  syncRunWeekBucket(run, 'save');
  saveLocalBackup();
  renderAll();
  hmwScheduleRaidSaveToGAS(500);
  showToast(`🤝 助っ人「${name}」を追加しました`);
}

function removeSpot(idx) {
  if (!requireDiscordLogin('助っ人枠の削除')) return;
  const run = getActiveRun(state.curT);
  if (!Array.isArray(run.spots) || !run.spots[idx]) return;
  const removed = run.spots.splice(idx, 1)[0];
  syncRunWeekBucket(run, 'save');
  saveLocalBackup();
  renderAll();
  hmwScheduleRaidSaveToGAS(500);
  showToast(`助っ人「${removed.name}」を削除しました`);
}

function toggleMyTicket() {
  const voterSel = document.getElementById('voter-select');
  if (!voterSel) return;
  const slotIdx = Number(voterSel.value);
  const run = getActiveRun(state.curT);
  if (!guardScheduleSlotEdit(run, slotIdx, 'チケット状態の切替')) return;
  if (!run.tickets) run.tickets = {};
  run.tickets[slotIdx] = !run.tickets[slotIdx];
  syncRunWeekBucket(run, 'save');
  saveLocalBackup();
  renderRaidBoard();
  hmwScheduleRaidSaveToGAS(500);
}

function setMemberFilter(filterKey, btnEl) {
  state.memberFilter = filterKey || 'all';
  document.querySelectorAll('#members .m-filter-btn, #all-members .filter-btn').forEach(b => b.classList.remove('active'));
  if (btnEl) btnEl.classList.add('active');
  renderMembers();
}

function renderMembers() {
  applyMembersSpacingStyle();
  let tbody = document.getElementById('member-table-body');
  if (!tbody) {
    const container = document.getElementById('all-members');
    if (!container) return;
    container.innerHTML = `<table id="member-table" class="hmw-members-table"><thead><tr><th>キャラ / サブ</th><th>職種</th><th>組</th><th>メモ</th><th>操作</th></tr></thead><tbody id="member-table-body"></tbody></table>`;
    tbody = document.getElementById('member-table-body');
  }
  if (!tbody) return;
  const q = ((document.getElementById('member-search') && document.getElementById('member-search').value) || '').trim().toLowerCase();

  const filtered = (state.members || []).filter(m => {
    const f = state.memberFilter;
    if (f !== 'all') {
      const mainMatch = m.mainTeam === f;
      const subMatch = (m.subChars || []).some(s => s.team === f);
      if (!mainMatch && !subMatch) return false;
    }
    if (!q) return true;
    const hitMain = String(m.name || '').toLowerCase().includes(q) || String(m.mainJob || '').toLowerCase().includes(q);
    const hitSub = (m.subChars || []).some(s => String(s.name || '').toLowerCase().includes(q) || String(s.job || '').toLowerCase().includes(q));
    return hitMain || hitSub;
  });

  const countBadge = document.getElementById('member-count-badge');
  if (countBadge) {
    const totalCount = (state.members || []).length;
    countBadge.textContent = filtered.length === totalCount
      ? `${totalCount}名登録中`
      : `${filtered.length}名表示 / 全${totalCount}名登録中`;
  }

  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--sub);padding:18px;">該当するメンバーが見つかりません</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(m => {
    const tm = TEAM_META[m.mainTeam] || TEAM_META.none;
    const statsHtml = formatCharStatsHtml(m.name, m.gs, m.cp, m.searchName, m.cpError);
    const subHtml = (m.subChars && m.subChars.length)
      ? `<div class="sub-char-list">${m.subChars.map((s, sIdx) => {
          const sTeam = s.team && TEAM_META[s.team] ? `${TEAM_META[s.team].icon}${TEAM_META[s.team].n}` : '未所属';
          const sStats = formatCharStatsHtml(s.name, s.gs, s.cp, s.searchName, s.cpError);
          return `<div class="sub-char-item">🌱 <strong>${s.name}</strong>${formatJobBadge(s.job)}<span class="mini-note">[${sTeam}]</span>${sStats}${canEditMember(m) ? `<button type="button" class="del-btn" onclick="deleteSubChar('${m.id}',${sIdx})">×</button>` : ''}</div>`;
        }).join('')}</div>`
      : '';

    const canEdit = canEditMember(m);
    const actions = canEdit
      ? `<button type="button" class="btn btn-sm" onclick="openMemberEdit('${m.id}')">編集</button> <button type="button" class="btn btn-sm" onclick="addSubCharPrompt('${m.id}')">+サブ</button> <button type="button" class="del-btn" onclick="deleteMember('${m.id}')">削除</button>`
      : `<span class="mini-note">閲覧のみ</span>`;

    return `<tr>
      <td><strong>${m.name}</strong>${statsHtml}${subHtml}</td>
      <td>${formatJobBadge(m.mainJob)}</td>
      <td>${tm.icon} ${tm.n}</td>
      <td>${m.note || ''}</td>
      <td>${actions}</td>
    </tr>`;
  }).join('');
}

function addSubCharRowInDrawer() {
  const box = document.getElementById('sub-char-rows');
  if (!box) return;
  const row = document.createElement('div');
  row.className = 'sub-char-row flex-row mb-6';
  row.style.gap = '6px';
  row.innerHTML = `
    <input type="text" class="sub-name-in" placeholder="サブキャラ名" style="flex:1;min-width:120px;">
    <select class="sub-job-in" style="width:auto;">
      <option value="グラ">グラ</option>
      <option value="テン">テン</option>
      <option value="レンジ">レンジ</option>
      <option value="アサ">アサ</option>
      <option value="ソサ">ソサ</option>
      <option value="スピ">スピ</option>
      <option value="クレ">クレ</option>
      <option value="チャン">チャン</option>
      <option value="拳">拳</option>
    </select>
    <select class="sub-team-in" style="width:auto;">
      <option value="none">未所属</option>
      <option value="aka">紅組</option>
      <option value="shiro">白組</option>
      <option value="niji">虹組</option>
      <option value="nohelp">ヘルプ組なし</option>
    </select>
    <button type="button" class="del-btn" onclick="this.parentElement.remove()">×</button>
  `;
  box.appendChild(row);
}

function submitNewMember() {
  if (!requireDiscordLogin('新規メンバー登録')) return;
  const nameEl = document.getElementById('reg-name');
  const jobEl = document.getElementById('reg-job');
  const teamEl = document.getElementById('reg-team');
  const searchEl = document.getElementById('reg-search-name');
  const noteEl = document.getElementById('reg-note');

  const name = (nameEl && nameEl.value || '').trim();
  if (!name) return showToast('⚠️ メインキャラ名を入力してください');

  const subChars = [];
  document.querySelectorAll('#sub-char-rows .sub-char-row').forEach(row => {
    const sName = (row.querySelector('.sub-name-in')?.value || '').trim();
    if (!sName) return;
    const sJob = normalizeJob(row.querySelector('.sub-job-in')?.value || 'チャン');
    const sTeam = normalizeTeamKey(row.querySelector('.sub-team-in')?.value || 'none');
    subChars.push({ name: sName, job: sJob, team: sTeam });
  });

  const newMember = {
    id: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name,
    mainJob: normalizeJob(jobEl && jobEl.value ? jobEl.value : 'グラ'),
    mainTeam: normalizeTeamKey(teamEl && teamEl.value ? teamEl.value : 'none'),
    searchName: (searchEl && searchEl.value || '').trim(),
    note: (noteEl && noteEl.value || '').trim(),
    discordId: state.user?.type === 'discord' ? String(state.user.id) : '',
    subChars
  };

  state.members.push(newMember);
  if (nameEl) nameEl.value = '';
  if (searchEl) searchEl.value = '';
  if (noteEl) noteEl.value = '';
  const subBox = document.getElementById('sub-char-rows');
  if (subBox) subBox.innerHTML = '';
  const drawer = document.getElementById('reg-drawer');
  if (drawer) drawer.style.display = 'none';

  saveLocalBackup();
  renderMembers();
  saveToGAS({ section: 'members' });
  showToast(`🌻 「${name}」を登録しました`);
}

function addAdminUser() {
  if (!isAdminUser()) return showToast('⚠️ 管理者のみ操作できます');
  const idInput = document.getElementById('admin-id-input');
  const nameInput = document.getElementById('admin-name-input');
  const id = (idInput && idInput.value || '').trim();
  const name = (nameInput && nameInput.value || '').trim() || `管理者(${id.slice(-4)})`;
  if (!id) return showToast('⚠️ Discord IDを入力してください');
  if (state.admins.some(a => String(a.id) === id)) return showToast('⚠️ 既に登録済みの管理者です');
  state.admins.push({ id, name });
  if (idInput) idInput.value = '';
  if (nameInput) nameInput.value = '';
  saveLocalBackup();
  saveToGAS({ section: 'admins' });
  showToast(`👑 管理者「${name}」を追加しました`);
}

function openMemberEdit(memberId) {
  if (!requireDiscordLogin('メンバー情報の編集')) return;
  const m = (state.members || []).find(item => String(item.id) === String(memberId));
  if (!m) return;
  if (!canEditMember(m)) return showToast('⚠️ 自分のメンバー情報または管理者のみ編集できます');
  state.editingMemberId = m.id;
  const nameEl = document.getElementById('edit-member-name');
  const jobEl = document.getElementById('edit-member-job');
  const teamEl = document.getElementById('edit-member-team');
  const searchEl = document.getElementById('edit-member-search');
  const noteEl = document.getElementById('edit-member-note');
  if (nameEl) nameEl.value = m.name || '';
  if (jobEl) jobEl.value = normalizeJob(m.mainJob);
  if (teamEl) teamEl.value = normalizeTeamKey(m.mainTeam);
  if (searchEl) searchEl.value = sanitizeSearchNameForAutoFix(m.name, m.searchName || '');
  if (noteEl) noteEl.value = m.note || '';
  const modal = document.getElementById('member-edit-modal');
  if (modal) modal.style.display = 'flex';
}

function closeMemberEdit() {
  state.editingMemberId = null;
  const modal = document.getElementById('member-edit-modal');
  if (modal) modal.style.display = 'none';
}

function saveMemberEdit() {
  if (!state.editingMemberId) return;
  const m = (state.members || []).find(item => String(item.id) === String(state.editingMemberId));
  if (!m) return closeMemberEdit();
  const nameEl = document.getElementById('edit-member-name');
  const jobEl = document.getElementById('edit-member-job');
  const teamEl = document.getElementById('edit-member-team');
  const searchEl = document.getElementById('edit-member-search');
  const noteEl = document.getElementById('edit-member-note');

  const newName = (nameEl && nameEl.value || '').trim();
  if (!newName) return showToast('⚠️ キャラ名を入力してください');
  m.name = newName;
  m.mainJob = normalizeJob(jobEl && jobEl.value ? jobEl.value : m.mainJob);
  m.mainTeam = normalizeTeamKey(teamEl && teamEl.value ? teamEl.value : m.mainTeam);
  m.searchName = (searchEl && searchEl.value || '').trim();
  m.note = (noteEl && noteEl.value || '').trim();

  closeMemberEdit();
  saveLocalBackup();
  renderMembers();
  saveToGAS({ section: 'members' });
  showToast(`✅ ${m.name} の情報を更新しました`);
}

function addSubCharPrompt(memberId) {
  const m = (state.members || []).find(item => String(item.id) === String(memberId));
  if (!m || !canEditMember(m)) return;
  const subName = (prompt(`${m.name} のサブキャラ名を入力してください`) || '').trim();
  if (!subName) return;
  const subJob = normalizeJob((prompt(`職種を入力（${JOB_LIST.join('/')}）`, 'チャン') || 'チャン').trim());
  if (!Array.isArray(m.subChars)) m.subChars = [];
  m.subChars.push({ name: subName, job: subJob, team: m.mainTeam || 'none' });
  saveLocalBackup();
  renderMembers();
  saveToGAS({ section: 'members' });
  showToast(`🌱 サブキャラ「${subName}」を追加しました`);
}

function deleteSubChar(memberId, subIdx) {
  const m = (state.members || []).find(item => String(item.id) === String(memberId));
  if (!m || !canEditMember(m) || !Array.isArray(m.subChars) || !m.subChars[subIdx]) return;
  const removed = m.subChars.splice(subIdx, 1)[0];
  saveLocalBackup();
  renderMembers();
  saveToGAS({ section: 'members' });
  showToast(`サブキャラ「${removed.name}」を削除しました`);
}

function deleteMember(memberId) {
  const m = (state.members || []).find(item => String(item.id) === String(memberId));
  if (!m || !canEditMember(m)) return;
  if (!confirm(`メンバー「${m.name}」を削除しますか？`)) return;
  state.members = state.members.filter(item => String(item.id) !== String(memberId));
  if (!pendingDeletedMemberIds.includes(memberId)) pendingDeletedMemberIds.push(memberId);
  saveLocalBackup();
  renderMembers();
  saveToGAS({ section: 'members' });
  showToast(`🗑️ ${m.name} を削除しました`);
}

function buildRecruitText() {
  const tm = TEAM_META[state.curT];
  const run = getActiveRun(state.curT);
  const days = getCurrentCycleDays(run.weekScope);
  const filled = (run.slots || []).filter(Boolean);
  const lines = [
    `🌻 レギオン【向日葵】${tm.icon}${tm.n} ルドラ募集（${run.weekScope}・${run.title}）`,
    `・期間：${days[0].label} 〜 ${days[6].label}`,
    `・現在の編成（${filled.length}/10名）：${filled.join(' / ') || '調整中'}`
  ];
  return lines.join('\n');
}

function safeRenderStep(label, fn) {
  try {
    fn();
  } catch (err) {
    console.error(`[renderAll:${label}]`, err);
  }
}

function renderAll() {
  safeRenderStep('prioritizeScheduleView', prioritizeScheduleView);
  safeRenderStep('renderHomeAndOverview', renderHomeAndOverview);
  safeRenderStep('renderRaidBoard', renderRaidBoard);
  safeRenderStep('renderMembers', renderMembers);
}

window.addEventListener('popstate', e => {
  const st = e.state;
  if (st && st.page) {
    if (st.team && TEAM_META[st.team]) state.curT = st.team;
    showPage(st.page, true);
    renderAll();
    updateClock();
  }
});

document.addEventListener('DOMContentLoaded', () => {
  loadLocalBackup();
  initSeasonalTheme();
  initAuth();

  const passForm = document.getElementById('password-login-form');
  if (passForm) {
    passForm.addEventListener('submit', e => {
      e.preventDefault();
      const inp = document.getElementById('password-input') || document.getElementById('pass-input');
      loginWithPassword((inp && inp.value || '').trim());
    });
  }

  const unlockBtn = document.getElementById('unlock-btn');
  const passInput = document.getElementById('pass-input');
  if (unlockBtn) {
    unlockBtn.addEventListener('click', () => {
      const inp = passInput || document.getElementById('password-input');
      loginWithPassword((inp && inp.value || '').trim());
    });
  }
  if (passInput) {
    passInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        loginWithPassword((passInput.value || '').trim());
      }
    });
  }

  const memberSearch = document.getElementById('member-search');
  if (memberSearch) {
    memberSearch.addEventListener('input', () => renderMembers());
  }

  const discordBtn = document.getElementById('discord-login-btn');
  if (discordBtn) discordBtn.addEventListener('click', startDiscordLogin);

  const logoutBtn = document.getElementById('logout-btn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', () => {
      localStorage.removeItem('himawari_session');
      location.reload();
    });
  }

  const voterSel = document.getElementById('voter-select');
  if (voterSel) {
    voterSel.addEventListener('change', () => {
      voterSel.dataset.userPicked = '1';
      renderRaidBoard();
    });
  }

  const ticketBtn = document.getElementById('my-ticket-btn');
  if (ticketBtn) ticketBtn.addEventListener('click', toggleMyTicket);

  const copyRecruitBtn = document.getElementById('copy-recruit-btn');
  if (copyRecruitBtn) {
    copyRecruitBtn.addEventListener('click', async () => {
      const text = buildRecruitText();
      try {
        await navigator.clipboard.writeText(text);
      } catch (e) {
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      showToast('📋 Discord用の募集文をコピーしました！');
    });
  }

  const decidedBtn = document.getElementById('copy-decided-btn');
  if (decidedBtn) {
    decidedBtn.onclick = async () => {
      const text = buildDecidedNoticeText();
      try {
        await navigator.clipboard.writeText(text);
      } catch (e) {
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      showToast('📢 Discord用の確定告知テキストをコピーしました！');
    };
  }

  const toggleAdminBtn = document.getElementById('toggle-admin-btn');
  const adminPanel = document.getElementById('admin-panel');
  if (toggleAdminBtn && adminPanel) {
    toggleAdminBtn.addEventListener('click', () => {
      const isHidden = adminPanel.style.display === 'none' || !adminPanel.style.display;
      adminPanel.style.display = isHidden ? 'block' : 'none';
    });
  }

  // ルドラ編成ボード・管理ドロワー系の配線
  const jumpEditBtn = document.getElementById('jump-rudra-edit-btn');
  if (jumpEditBtn) {
    jumpEditBtn.addEventListener('click', () => {
      const target = document.getElementById('base-inputs') || document.getElementById('voter-select');
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }
  const setDecidedBtn = document.getElementById('set-decided-btn');
  if (setDecidedBtn) setDecidedBtn.addEventListener('click', () => setDecidedState(true));
  const setPendingBtn = document.getElementById('set-pending-btn');
  if (setPendingBtn) setPendingBtn.addEventListener('click', () => setDecidedState(false));

  document.querySelectorAll('.diff-btn').forEach(btn => {
    btn.addEventListener('click', () => setRunDifficulty(btn.dataset.diff || ''));
  });

  const saveDtBtn = document.getElementById('save-datetime-btn');
  if (saveDtBtn) saveDtBtn.addEventListener('click', saveManualDatetime);

  const saveBaseBtn = document.getElementById('save-base-btn');
  if (saveBaseBtn) {
    saveBaseBtn.addEventListener('click', () => {
      if (!requireDiscordLogin('2PT編成の保存')) return;
      const run = getActiveRun(state.curT);
      syncRunWeekBucket(run, 'save');
      saveLocalBackup();
      hmwScheduleRaidSaveToGAS(200);
      showToast('💾 2PT編成を保存しました');
    });
  }

  const submitSpotBtn = document.getElementById('submit-spot-btn');
  if (submitSpotBtn) submitSpotBtn.addEventListener('click', addSpot);

  const addRunBtn = document.getElementById('add-run-btn');
  if (addRunBtn) addRunBtn.addEventListener('click', addNewRunTab);

  const resetWeekBtn = document.getElementById('reset-week-btn');
  if (resetWeekBtn) resetWeekBtn.addEventListener('click', resetScheduleOnly);

  const completeToggleBtn = document.getElementById('complete-toggle-btn');
  if (completeToggleBtn) completeToggleBtn.addEventListener('click', toggleRunComplete);

  const toggleRegBtn = document.getElementById('toggle-reg-btn');
  const regDrawer = document.getElementById('reg-drawer');
  if (toggleRegBtn && regDrawer) {
    toggleRegBtn.addEventListener('click', () => {
      const isHidden = regDrawer.style.display === 'none' || !regDrawer.style.display;
      regDrawer.style.display = isHidden ? 'block' : 'none';
    });
  }

  const addSubRowBtn = document.getElementById('add-sub-row-btn');
  if (addSubRowBtn) addSubRowBtn.addEventListener('click', addSubCharRowInDrawer);

  const submitMemberBtn = document.getElementById('submit-member-btn');
  if (submitMemberBtn) submitMemberBtn.addEventListener('click', submitNewMember);

  const addAdminBtn = document.getElementById('add-admin-btn');
  if (addAdminBtn) addAdminBtn.addEventListener('click', addAdminUser);

  const themeToggleBtn = document.getElementById('theme-toggle-btn');
  if (themeToggleBtn) {
    themeToggleBtn.addEventListener('click', () => {
      const nextLight = !document.body.classList.contains('theme-light');
      document.body.classList.toggle('theme-light', nextLight);
      try { localStorage.setItem('hmw_theme_light', nextLight ? '1' : '0'); } catch (e) {}
      showToast(nextLight ? '☀️ ライトテーマに切替' : '🌙 ダークテーマに切替');
    });
    try {
      if (localStorage.getItem('hmw_theme_light') === '1') {
        document.body.classList.add('theme-light');
      }
    } catch (e) {}
  }

  const scrollTopBtn = document.getElementById('scroll-top-btn');
  if (scrollTopBtn) {
    scrollTopBtn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  }

  const hash = (location.hash || '').replace(/^#/, '');
  if (hash.startsWith('rudra-')) {
    const tk = hash.replace('rudra-', '');
    if (TEAM_META[tk]) state.curT = tk;
    showPage('rudra', true);
  } else if (hash) {
    showPage(hash, true);
  } else {
    showPage(state.curPage || 'home', true);
  }

  document.addEventListener('click', (e) => {
    const pageTrigger = e.target.closest('[data-page]');
    if (pageTrigger) {
      e.preventDefault();
      showPage(pageTrigger.dataset.page);
      return;
    }
    const wscopeBtn = e.target.closest('[data-wscope]');
    if (wscopeBtn) {
      e.preventDefault();
      setWeekScope(wscopeBtn.dataset.wscope);
      return;
    }
    const mfilterBtn = e.target.closest('[data-mfilter]');
    if (mfilterBtn) {
      e.preventDefault();
      setMemberFilter(mfilterBtn.dataset.mfilter, mfilterBtn);
      return;
    }
  });

  updateClock();
  setInterval(updateClock, 1000);
  renderAll();
});

// グローバル公開（HTML属性・外部スクリプト互換）
Object.assign(window, {
  showPage,
  selectTeam,
  switchRunTab,
  setWeekScope,
  setDecidedState,
  setRunDifficulty,
  toggleRunComplete,
  addNewRunTab,
  saveManualDatetime,
  decideDay,
  selectPtSlot,
  selectPtSlotOnly,
  updatePtSlotText,
  clearPtSlot,
  assignSlot,
  setMyDay,
  applyBulkSchedule,
  resetScheduleOnly,
  promoteNextWeekToThisWeek,
  addSpot,
  removeSpot,
  toggleMyTicket,
  setMemberFilter,
  openMemberEdit,
  closeMemberEdit,
  saveMemberEdit,
  addSubCharPrompt,
  deleteSubChar,
  deleteMember,
  requestUpdateAllCP,
  syncFromGAS,
  saveToGAS,
  applySeasonalVisual,
  clearRudraEditingSlot
});