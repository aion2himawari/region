// =====================================================================
// === 不足していた差分同期・編集キュー・ユーティリティ関数群（補完コード） ===
// =====================================================================
var hmwPendingScheduleEdits = window.hmwPendingScheduleEdits || new Map();
var HMW_MAX_CONFLICT_RETRIES = 3;
var hmwRaidConflictRetryCount = 0;

function hmwClone(obj) {
  if (obj === null || typeof obj !== 'object') return obj;
  try {
    return JSON.parse(JSON.stringify(obj));
  } catch (e) {
    return Object.assign({}, obj);
  }
}

function hmwScheduleCellKey(edit) {
  return `${edit.tKey}_${edit.rIdx}_${edit.sIdx}_${edit.dIdx}`;
}

function hmwQueueScheduleCellSync(tKey, rIdx, sIdx, dIdx) {
  const key = `${tKey}_${rIdx}_${sIdx}_${dIdx}`;
  hmwPendingScheduleEdits.set(key, {
    tKey: String(tKey),
    rIdx: Number(rIdx),
    sIdx: Number(sIdx),
    dIdx: Number(dIdx)
  });
}

function hmwScheduleRaidPatchFlush(delay) {
  if (typeof hmwFlushRaidPatches === 'function') {
    setTimeout(() => { void hmwFlushRaidPatches(); }, delay || 300);
  }
}

function hmwSetScheduleEditsStatus(snapshot, status, label, title) {
  if (!Array.isArray(snapshot)) return;
  snapshot.forEach(edit => {
    const td = document.querySelector(
      `[data-hmw-sync-team="${edit.tKey}"][data-hmw-sync-run="${edit.rIdx}"][data-hmw-sync-slot="${edit.sIdx}"][data-hmw-sync-day="${edit.dIdx}"]`
    );
    if (td) {
      td.classList.remove('hmw-schedule-sync-pending', 'hmw-schedule-sync-saving', 'hmw-schedule-sync-saved', 'hmw-schedule-sync-error');
      if (status) td.classList.add(`hmw-schedule-sync-${status}`);
      if (label) td.setAttribute('data-hmw-sync-label', label);
      if (title) td.title = title;
    }
  });
}

function hmwCompleteScheduleEdits(snapshot) {
  if (Array.isArray(snapshot)) {
    snapshot.forEach(edit => {
      hmwPendingScheduleEdits.delete(hmwScheduleCellKey(edit));
    });
  }
}

function hmwScheduleRaidSaveToGAS(delay) {
  setTimeout(() => { void saveToGAS('raids'); }, delay || 400);
}

function hmwNotifySync(msg, type) {
  if (typeof showToast === 'function') showToast(msg);
}

function hmwSetScheduleCellStatus(cell, status, label, reason) {
  hmwSetScheduleEditsStatus([cell], status, label, reason);
}

function hmwBuildFallbackBaseRaids(raids) {
  return hmwClone(raids);
}

function hmwCollectRaidCellDiffs(baseRaids, nextRaids) {
  const diffs = [];
  if (!baseRaids || !nextRaids) return diffs;
  ['aka', 'shiro', 'niji'].forEach(tKey => {
    const bTeam = baseRaids[tKey];
    const nTeam = nextRaids[tKey];
    if (!bTeam || !nTeam || !Array.isArray(nTeam.runs)) return;
    nTeam.runs.forEach((nRun, rIdx) => {
      const bRun = bTeam.runs && bTeam.runs[rIdx];
      if (!bRun) return;
      WEEK_SCOPES.forEach(scope => {
        const nBucket = (nRun.weekBuckets && nRun.weekBuckets[scope]) || (nRun.weekScope === scope ? nRun : null);
        const bBucket = (bRun.weekBuckets && bRun.weekBuckets[scope]) || (bRun.weekScope === scope ? bRun : null);
        if (!nBucket || !bBucket) return;
        const nSch = nBucket.schedule || {};
        const bSch = bBucket.schedule || {};
        for (let sIdx = 0; sIdx < 10; sIdx++) {
          for (let dIdx = 0; dIdx < 7; dIdx++) {
            const nVal = (nSch[sIdx] && nSch[sIdx][dIdx]) || '';
            const bVal = (bSch[sIdx] && bSch[sIdx][dIdx]) || '';
            if (nVal !== bVal) {
              diffs.push({ tKey, rIdx, weekScope: scope, slotIdx: sIdx, dayIdx: dIdx, baseValue: bVal, value: nVal });
            }
          }
        }
      });
    });
  });
  return diffs;
}

function hmwApplyRaidDiffsWithCollisionCheck(serverRaids, baseRaids, diffs) {
  const merged = hmwClone(serverRaids);
  const collisions = [];
  const scheduleCollisions = [];
  if (!Array.isArray(diffs) || !merged) return { merged: serverRaids, collisions, scheduleCollisions };

  diffs.forEach(diff => {
    const team = merged[diff.tKey];
    if (!team || !team.runs || !team.runs[diff.rIdx]) return;
    const run = team.runs[diff.rIdx];
    const scope = diff.weekScope || run.weekScope || '今週';
    const bucket = (run.weekBuckets && run.weekBuckets[scope]) || run;
    if (!bucket.schedule) bucket.schedule = {};
    if (!bucket.schedule[diff.slotIdx]) bucket.schedule[diff.slotIdx] = {};

    const curServerVal = bucket.schedule[diff.slotIdx][diff.dayIdx] || '';
    if (diff.baseValue !== undefined && curServerVal !== diff.baseValue && curServerVal !== diff.value) {
      collisions.push(`枠${diff.slotIdx + 1} (${diff.dayIdx + 1}日目)`);
      scheduleCollisions.push(diff);
    } else {
      bucket.schedule[diff.slotIdx][diff.dayIdx] = diff.value;
      if (run.weekScope === scope) {
        if (!run.schedule) run.schedule = {};
        if (!run.schedule[diff.slotIdx]) run.schedule[diff.slotIdx] = {};
        run.schedule[diff.slotIdx][diff.dayIdx] = diff.value;
      }
    }
  });

  return { merged, collisions, scheduleCollisions };
}

function hmwReapplyPendingScheduleEdits(mergedRaids, localNextRaids, editsSnapshot) {
  const result = hmwClone(mergedRaids);
  if (!Array.isArray(editsSnapshot)) return result;
  editsSnapshot.forEach(edit => {
    const lTeam = localNextRaids && localNextRaids[edit.tKey];
    const lRun = lTeam && lTeam.runs && lTeam.runs[edit.rIdx];
    const val = (lRun && lRun.schedule && lRun.schedule[edit.sIdx] && lRun.schedule[edit.sIdx][edit.dIdx]) || '';
    const mTeam = result[edit.tKey];
    const mRun = mTeam && mTeam.runs && mTeam.runs[edit.rIdx];
    if (mRun) {
      if (!mRun.schedule) mRun.schedule = {};
      if (!mRun.schedule[edit.sIdx]) mRun.schedule[edit.sIdx] = {};
      mRun.schedule[edit.sIdx][edit.dIdx] = val;
    }
  });
  return result;
}

function hmwMarkScheduleConflicts(scheduleCollisions, editsSnapshot) {
  if (Array.isArray(scheduleCollisions)) {
    scheduleCollisions.forEach(c => {
      hmwSetScheduleEditsStatus([c], 'error', '競合', '他メンバーの更新と競合しました');
    });
  }
}
// =====================================================================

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
  none: { n: '未所属', icon: '🌿', kicker: 'GENERAL MEMBER' },
  nohelp: { n: '未所属', icon: '🌿', kicker: 'GENERAL MEMBER' }
};
const TEAM_KEY_MAP = { red: 'aka', white: 'shiro', rainbow: 'niji', aka: 'aka', shiro: 'shiro', niji: 'niji' };
const WDAYS = ['日', '月', '火', '水', '木', '金', '土'];
const WEEK_SCOPES = ['今週', '来週', '3週目'];
let hmwMatrixPickerCleanup = null;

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
  { val: '', label: '・入力待ち', cls: 'cell-none', ok: false },
  { val: '〇09:00〜', label: '〇09:00〜', cls: 'cell-ok', ok: true },
  { val: '〇10:00〜', label: '〇10:00〜', cls: 'cell-ok', ok: true },
  { val: '〇11:00〜', label: '〇11:00〜', cls: 'cell-ok', ok: true },
  { val: '〇12:00〜', label: '〇12:00〜', cls: 'cell-ok', ok: true },
  { val: '〇13:00〜', label: '〇13:00〜', cls: 'cell-ok', ok: true },
  { val: '〇14:00〜', label: '〇14:00〜', cls: 'cell-ok', ok: true },
  { val: '〇15:00〜', label: '〇15:00〜', cls: 'cell-ok', ok: true },
  { val: '〇16:00〜', label: '〇16:00〜', cls: 'cell-ok', ok: true },
  { val: '〇17:00〜', label: '〇17:00〜', cls: 'cell-ok', ok: true },
  { val: '〇18:00〜', label: '〇18:00〜', cls: 'cell-ok', ok: true },
  { val: '〇19:00〜', label: '〇19:00〜', cls: 'cell-ok', ok: true },
  { val: '〇20:00〜', label: '〇20:00〜', cls: 'cell-ok', ok: true },
  { val: '〇21:00〜', label: '〇21:00〜', cls: 'cell-ok', ok: true },
  { val: '〇21:30〜', label: '〇21:30〜', cls: 'cell-ok', ok: true },
  { val: '〇22:00〜', label: '〇22:00〜', cls: 'cell-ok-late', ok: true },
  { val: '〇22:30〜', label: '〇22:30〜', cls: 'cell-ok-late', ok: true },
  { val: '〇23:00〜', label: '〇23:00〜', cls: 'cell-ok-late', ok: true },
  { val: '〇24:00〜', label: '〇24:00〜', cls: 'cell-ok-late', ok: true },
  { val: '△遅れ可', label: '△遅れ可', cls: 'cell-late', ok: true },
  { val: '？確認中', label: '？確認中', cls: 'cell-confirming', ok: false },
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
  '拳': '拳',
  'ファイター': '拳'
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

function getScopeDisplayName(scope) {
  return scope === '3週目' ? '再来週' : (scope || '今週');
}

function getScopeBadgeLabel(scope) {
  if (scope === '3週目') return '🗓️ 再来週';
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
const SERVER_OPTIONS_BY_FACTION = {
  elyos: [
    { value: 'as-siel', label: 'シエル', slug: 'as-siel' },
    { value: 'as-nezekan', label: 'ネザカン', slug: 'as-nezekan' },
    { value: 'as-vaizel', label: 'バイゼル', slug: 'as-vaizel' },
    { value: 'as-kaisinel', label: 'カイジネル', slug: 'as-kaisinel' },
    { value: 'as-yustiel', label: 'ユスティエル', slug: 'as-yustiel' },
    { value: EXPECTED_SHUGO_REGION, label: 'アリエル (as-ariel)', slug: EXPECTED_SHUGO_REGION },
    { value: 'as-fregion', label: 'フレギオン', slug: 'as-fregion' },
    { value: 'as-meslamtaeda', label: 'ミスランテイダ', slug: 'as-meslamtaeda' },
    { value: 'as-hithanya', label: 'ヒタニエ', slug: 'as-hithanya' },
    { value: 'as-nania', label: 'ナニア', slug: 'as-nania' },
    { value: 'as-tahabata', label: 'as-tahabata', slug: 'as-tahabata' }
  ],
  asmodian: [
    { value: 'as-israphel', label: 'イズラフェル', slug: 'as-israphel' },
    { value: 'as-zikel', label: 'ジケル', slug: 'as-zikel' },
    { value: 'as-triniel', label: 'トリニエル', slug: 'as-triniel' },
    { value: 'as-lumiel', label: 'ルミエル', slug: 'as-lumiel' },
    { value: 'as-marchutan', label: 'マルクタン', slug: 'as-marchutan' },
    { value: 'as-azphel', label: 'アスフェル', slug: 'as-azphel' },
    { value: 'as-ereshkigal', label: 'エレスギガル', slug: 'as-ereshkigal' },
    { value: 'as-beritra', label: 'ベリトラ', slug: 'as-beritra' },
    { value: 'as-nemon', label: 'ネモン', slug: 'as-nemon' },
    { value: 'as-hadala', label: 'ハダル', slug: 'as-hadala' },
    { value: 'as-ludra', label: 'as-ludra', slug: 'as-ludra' }
  ]
};

function inspectShugoUrlRegion(raw) {
  const str = String(raw || '').trim();
  const isShugoUrl = /(?:https?:\/\/)?(?:www\.)?shugo\.gg\//i.test(str);
  const match = str.match(/(?:https?:\/\/)?(?:www\.)?shugo\.gg\/(?:[^\/\s?#]+\/)*(as-[a-z0-9-]+)\/([^\/\?#]+)/i);
  if (!match) return { hasUrl: isShugoUrl, region: '', charName: '' };

  const region = match[1].toLowerCase();
  let charName = match[2];
  try { charName = decodeURIComponent(charName); } catch (e) {}

  return { hasUrl: true, region, charName };
}

const normalizeShugoServerIdentifier = (value) => {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const urlRegion = inspectShugoUrlRegion(raw).region;
  if (urlRegion) return urlRegion;
  const normalized = raw.normalize('NFKC').toLowerCase().replace(/[\s_]+/g, '-');
  if (['ariel', 'as-ariel', 'アリエル', 'アリエルサーバー'].includes(normalized)) return EXPECTED_SHUGO_REGION;
  return /^as-[a-z0-9-]+$/.test(normalized) ? normalized : '';
};

const normalizeFactionIdentifier = (value) =>
  ['asmodian', '魔族'].includes(String(value || '').trim().toLowerCase()) ? 'asmodian' : 'elyos';

const normalizeServerComparisonKey = (value) =>
  normalizeShugoServerIdentifier(value) ||
  String(value || '').normalize('NFKC').trim().toLocaleLowerCase();

const getShugoServerIdentifier = (character, parent) => {
  const child = character || {};
  const owner = parent || {};
  for (const record of [child, owner]) {
    const urlInfo = inspectShugoUrlRegion(record.searchName);
    if (urlInfo.hasUrl) return urlInfo.region || String(record.searchName).trim();
    let unrecognizedValue = '';
    for (const field of [record.shugoRegion, record.region, record.server]) {
      const region = normalizeShugoServerIdentifier(field);
      if (region) return region;
      if (!unrecognizedValue && String(field || '').trim()) unrecognizedValue = String(field).trim();
    }
    if (unrecognizedValue) return unrecognizedValue;
  }
  return '';
};

const getRawShugoServerValue = (character, parent) => {
  for (const record of [character || {}, parent || {}]) {
    const urlInfo = inspectShugoUrlRegion(record.searchName);
    if (urlInfo.hasUrl) return urlInfo.region || String(record.searchName).trim();
    const fields = [record.shugoRegion, record.region, record.server];
    const normalized = fields
      .map(field => normalizeShugoServerIdentifier(field))
      .find(Boolean);
    if (normalized) {
      return fields.find(field => normalizeShugoServerIdentifier(field) === normalized).toString().trim();
    }
    const raw = fields.find(field => String(field || '').trim());
    if (raw) return String(raw).trim();
  }
  return '';
};

const escapeAttributeValue = (value) => String(value == null ? '' : value)
  .replace(/&/g, '&amp;')
  .replace(/"/g, '&quot;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/'/g, '&#39;');

const renderFactionControl = (factionValue, selectId, selectClass) => {
  const faction = normalizeFactionIdentifier(factionValue);
  const attrs = [
    selectId ? `id="${selectId}"` : '',
    selectClass ? `class="${selectClass}"` : ''
  ].filter(Boolean).join(' ');
  return `<select ${attrs} aria-label="陣営">
      <option value="elyos" ${faction === 'elyos' ? 'selected' : ''}>天族</option>
      <option value="asmodian" ${faction === 'asmodian' ? 'selected' : ''}>魔族</option>
    </select>`;
};

const renderServerControls = (factionValue, serverValue, selectId, customId, selectClass, customClass, forceOther) => {
  const faction = normalizeFactionIdentifier(factionValue);
  const options = SERVER_OPTIONS_BY_FACTION[faction] || [];
  const normalizedServer = normalizeShugoServerIdentifier(serverValue);
  const serverSelectionValue = normalizedServer ||
    String(serverValue || '').normalize('NFKC').trim();
  const selectedKnownServer = !forceOther && !inspectShugoUrlRegion(serverValue).hasUrl
    ? options.find(option => option.value === serverSelectionValue)
    : null;
  const selectAttrs = [
    selectId ? `id="${selectId}"` : '',
    selectClass ? `class="${selectClass}"` : ''
  ].filter(Boolean).join(' ');
  const inputAttrs = [
    customId ? `id="${customId}"` : '',
    customClass ? `class="${customClass}"` : '',
    'data-server-extra'
  ].filter(Boolean).join(' ');
  const serverOptions = options.map(option =>
    `<option value="${option.value}" data-slug="${option.slug}" ${selectedKnownServer === option ? 'selected' : ''}>${option.label}</option>`
  ).join('');
  const customSelected = !selectedKnownServer;
  return `<select ${selectAttrs} aria-label="アジアサーバー">
      ${serverOptions}
      <option value="other" data-slug="" ${customSelected ? 'selected' : ''}>その他（slug/URL指定）</option>
    </select>
    <input type="text" ${inputAttrs} value="${customSelected ? escapeAttributeValue(serverValue) : ''}" placeholder="その他: Shugo.gg slugまたはURL">`;
};

const toggleServerExtraFields = (serverSelect) => {
  if (!serverSelect || !serverSelect.parentElement) return;
  const visible = serverSelect.value === 'other';
  serverSelect.parentElement.querySelectorAll('[data-server-extra]').forEach(input => {
    input.style.display = visible ? '' : 'none';
  });
};

const findServerOptionFromInput = (options, inputValue) => {
  const rawValue = String(inputValue || '').normalize('NFKC').trim();
  if (!rawValue) return null;
  const urlRegion = inspectShugoUrlRegion(rawValue).region;
  const normalizedValue = normalizeShugoServerIdentifier(urlRegion || rawValue);
  const comparisonValue = rawValue.toLowerCase();
  return options.find(option =>
    [option.value, option.label, option.slug].filter(Boolean).some(value => {
      const normalizedOption = normalizeShugoServerIdentifier(value);
      return (normalizedValue && normalizedOption === normalizedValue) ||
        String(value).normalize('NFKC').trim().toLowerCase() === comparisonValue;
    })
  ) || null;
};

const syncServerSelectionFromInput = (factionSelect, serverSelect, serverInput, searchNameInput) => {
  if (!factionSelect || !serverSelect) return;
  const searchUrl = searchNameInput ? inspectShugoUrlRegion(searchNameInput.value) : null;
  const rawValue = searchUrl && searchUrl.hasUrl
    ? (searchUrl.region || searchNameInput.value.trim())
    : (serverInput ? serverInput.value.trim() : '');
  if (!rawValue) return;
  const options = SERVER_OPTIONS_BY_FACTION[normalizeFactionIdentifier(factionSelect.value)] || [];
  const match = findServerOptionFromInput(options, rawValue);
  serverSelect.value = match ? match.value : 'other';
  toggleServerExtraFields(serverSelect);
};

const updateServerOptionsForFaction = (factionSelect, serverSelect, serverInput, resetToFirst = false, searchNameInput) => {
  if (!factionSelect || !serverSelect) return;
  const options = SERVER_OPTIONS_BY_FACTION[normalizeFactionIdentifier(factionSelect.value)] || [];
  const currentValue = serverSelect.value;
  serverSelect.innerHTML = `${options.map(option =>
    `<option value="${option.value}" data-slug="${option.slug}">${option.label}</option>`
  ).join('')}<option value="other" data-slug="">その他（slug/URL指定）</option>`;
  if (resetToFirst) {
    if (serverInput) serverInput.value = '';
    serverSelect.value = options.length ? options[0].value : 'other';
    toggleServerExtraFields(serverSelect);
    return;
  }
  if (currentValue !== 'other' && !options.some(option => option.value === currentValue) && serverInput) {
    serverInput.value = currentValue;
  }
  if (options.some(option => option.value === currentValue) || currentValue === 'other') {
    serverSelect.value = currentValue;
  } else {
    serverSelect.value = 'other';
  }
  syncServerSelectionFromInput(factionSelect, serverSelect, serverInput, searchNameInput);
  toggleServerExtraFields(serverSelect);
};

const bindFactionServerPair = (factionSelect, serverSelect, serverInput, searchNameInput) => {
  if (!factionSelect || !serverSelect || factionSelect.dataset.serverPairBound) return;
  factionSelect.dataset.serverPairBound = '1';
  updateServerOptionsForFaction(factionSelect, serverSelect, serverInput, false, searchNameInput);
  factionSelect.addEventListener('change', () =>
    updateServerOptionsForFaction(factionSelect, serverSelect, serverInput, true, searchNameInput)
  );
  if (serverInput && !serverInput.dataset.serverInputBound) {
    serverInput.dataset.serverInputBound = '1';
    serverInput.addEventListener('input', () =>
      syncServerSelectionFromInput(factionSelect, serverSelect, serverInput, searchNameInput)
    );
  }
  if (searchNameInput && !searchNameInput.dataset.serverSearchBound) {
    searchNameInput.dataset.serverSearchBound = '1';
    searchNameInput.addEventListener('input', () => {
      if (inspectShugoUrlRegion(searchNameInput.value).hasUrl) {
        syncServerSelectionFromInput(factionSelect, serverSelect, serverInput, searchNameInput);
      }
    });
  }
  if (serverInput && !serverSelect.dataset.serverSelectBound) {
    serverSelect.dataset.serverSelectBound = '1';
    serverSelect.addEventListener('change', () => {
      if (serverSelect.value !== 'other') serverInput.value = '';
      toggleServerExtraFields(serverSelect);
    });
  }
  toggleServerExtraFields(serverSelect);
};

const readServerFormData = (serverSelect, serverInput, searchName) => {
  const searchUrl = inspectShugoUrlRegion(searchName);
  if (searchUrl.hasUrl) {
    const value = searchUrl.region || String(searchName).trim();
    return { server: value, region: value, shugoRegion: value };
  }
  if (!serverSelect) return null;
  if (serverSelect.value !== 'other') {
    const selectedServer = serverSelect.value;
    return {
      server: selectedServer,
      region: selectedServer,
      shugoRegion: selectedServer
    };
  }
  const value = serverInput ? serverInput.value.trim() : '';
  if (!value) return null;
  return { server: value, region: value, shugoRegion: value };
};

const getServerFormValue = (serverSelect, serverInput, searchName) => {
  const data = readServerFormData(serverSelect, serverInput, searchName);
  if (data) return getShugoServerIdentifier(data);
  return serverSelect && serverSelect.value === 'other'
    ? (serverInput ? serverInput.value.trim() : '')
    : '';
};

const withShugoServerMetadata = (character, parent) => {
  const record = character || {};
  const region = getShugoServerIdentifier(record, parent);
  if (!region) return record;
  const searchUrl = inspectShugoUrlRegion(record.searchName);
  const server = searchUrl.hasUrl ? (searchUrl.region || String(record.searchName).trim()) : region;
  return {
    ...record,
    server: searchUrl.hasUrl ? server : (record.server || server),
    region: searchUrl.hasUrl ? server : (record.region || server),
    shugoRegion: searchUrl.hasUrl ? server : (record.shugoRegion || server),
  };
};

const normalizeMemberForState = (member) => {
  const normalized = withShugoServerMetadata(member);
  return {
    ...normalized,
    mainJob: normalizeJob(normalized.mainJob),
    mainTeam: normalizeTeamKey(normalized.mainTeam),
    subChars: Array.isArray(normalized.subChars)
      ? normalized.subChars.map(sub => ({
          ...withShugoServerMetadata(sub, normalized),
          job: normalizeJob(sub.job),
          team: sub.team ? normalizeTeamKey(sub.team) : '',
        }))
      : [],
  };
};

const getSlotNameVariants = (slotStr) => {
  const baseName = String(slotStr || '').trim().replace(/[\(（][^()（）]*[\)）]\s*$/, '').trim();
  const pureName = baseName.replace(/[\(（]サブ[\)）]$/i, '').trim();
  return [baseName, pureName]
    .map(name => name.normalize('NFKC').toLocaleLowerCase())
    .filter(Boolean);
};

const getSlotCharacterMatches = (slotStr) => {
  const names = new Set(getSlotNameVariants(slotStr));
  const matches = [];
  for (const member of state.members || []) {
    const memberName = String(member.name || '').trim().normalize('NFKC').toLocaleLowerCase();
    if (names.has(memberName)) {
      matches.push({
        member,
        character: member,
        region: getShugoServerIdentifier(member),
        faction: normalizeFactionIdentifier(member.faction)
      });
    }
    for (const sub of member.subChars || []) {
      const subName = String(sub.name || '').trim().normalize('NFKC').toLocaleLowerCase();
      if (names.has(subName)) {
        matches.push({
          member,
          character: sub,
          region: getShugoServerIdentifier(sub, member),
          faction: normalizeFactionIdentifier(sub.faction || member.faction)
        });
      }
    }
  }
  return matches;
};

const getServerScopedSlotMatches = (slotStr) => {
  const slotUrl = inspectShugoUrlRegion(slotStr);
  if (slotUrl.hasUrl && !slotUrl.region) return { region: '', matches: [] };
  const slotUrlRegion = slotUrl.region;
  const matches = getSlotCharacterMatches(slotStr);
  if (slotUrlRegion) {
    const targetRegion = normalizeServerComparisonKey(slotUrlRegion);
    const exactMatches = matches.filter(match =>
      normalizeServerComparisonKey(match.region) === targetRegion
    );
    if (exactMatches.length > 0 &&
        new Set(exactMatches.map(match => match.faction)).size === 1) {
      return { region: targetRegion, matches: exactMatches };
    }
    return { region: targetRegion, matches: [] };
  }
  const serverKeys = new Set(matches.map(match => normalizeServerComparisonKey(match.region)));
  const factions = new Set(matches.map(match => match.faction));
  const serverKey = serverKeys.values().next().value || '';
  if (
    serverKeys.size === 1 &&
    factions.size === 1 &&
    serverKey
  ) {
    return { region: serverKey, matches };
  }
  return { region: '', matches: [] };
};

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
      if (!info.region || !info.charName) return '';
      return String(info.charName).replace(/[\(（][^\)）]*[\)）]\s*$/g, '').trim();
    }
    const urlMatch = raw.match(/shugo\.gg\/(?:[^\/]+\/)*(as-[a-z0-9-]+)\/([^\/\?#]+)/i);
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
  const old = document.getElementById('hmw-members-spacing-style');
  if (old) old.remove();
}

function formatCharStatsHtml(charName, gs, cp, searchName, cpError, server, faction) {
  const pureName = resolvePureCharName(charName, searchName);
  if (!pureName) return '';
  const info = inspectShugoUrlRegion(searchName);
  const region = info.hasUrl
    ? info.region
    : normalizeShugoServerIdentifier(server);
  const hasValidRegion = /^as-[a-z0-9-]+$/.test(region);
  const url = hasValidRegion
    ? `https://shugo.gg/ja/character/global/${region}/${encodeURIComponent(pureName)}`
    : '';
  const cpHtml = cp ? `<span class="cp-badge cp-priority">CP ${cp}</span>` : '';
  const gsHtml = gs ? `<span class="gs-badge gs-muted">IL ${gs}</span>` : '';
  const errHtml = (!gs && !cp && cpError)
    ? `<span style="background:rgba(225,29,72,0.22);color:#fb7185;border:1px solid #e11d48;font-size:0.68rem;font-weight:800;padding:1px 6px;border-radius:5px;">⚠️未取得(名前要確認)</span>`
    : '';
  const shugoLinkHtml = hasValidRegion
    ? `<a href="${url}" target="_blank" rel="noopener noreferrer" class="shugo-link-btn" onclick="event.stopPropagation()">🔍詳細</a>`
    : '';
  return `<span class="stat-badge-wrap">${cpHtml}${gsHtml}${errHtml}${shugoLinkHtml}</span>`;
}

function findCharStatsFromSlot(slotStr) {
  if (!slotStr) return null;
  const { matches } = getServerScopedSlotMatches(slotStr);
  const match = matches.find(item => item.character.gs || item.character.cp) || matches[0];
  return match ? { gs: match.character.gs || '', cp: match.character.cp || '' } : null;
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
  const { region, matches } = getServerScopedSlotMatches(slotStr);
  const ownerKeys = new Set(matches.map(({ member }) =>
    member.discordId ? `dc_${member.discordId}` : `mem_${member.id || member.name}`
  ));
  if (ownerKeys.size === 1) {
    return ownerKeys.values().next().value;
  }
  const pureName = getSlotNameVariants(slotStr).slice(-1)[0] || '';
  return `name_${region || 'unresolved'}_${pureName}`;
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
  if (!state.user || state.user.type !== 'discord') return false;
  const myId = String(state.user.id);
  const { matches } = getServerScopedSlotMatches(slotStr);
  return matches.length > 0 && matches.every(({ member }) => String(member.discordId || '') === myId);
}

function getCurrentCycleWedKey() {
  const jst = getJstNow();
  const d = new Date(jst.getFullYear(), jst.getMonth(), jst.getDate());
  const diff = (d.getDay() + 4) % 7;
  d.setDate(d.getDate() - diff);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getMyBelongingTeamKeys() {
  if (!isDiscordUser()) return [];
  const myId = String(state.user.id);
  const found = new Set();
  (state.members || []).forEach(m => {
    if (!m || String(m.discordId || '') !== myId) return;
    if (['aka', 'shiro', 'niji'].includes(m.mainTeam)) found.add(m.mainTeam);
    (m.subChars || []).forEach(s => {
      if (s && ['aka', 'shiro', 'niji'].includes(s.team)) found.add(s.team);
    });
  });
  ['aka', 'shiro', 'niji'].forEach(tKey => {
    const td = state.raids && state.raids[tKey];
    const run = td && Array.isArray(td.runs) ? (td.runs[td.curRun] || td.runs[0]) : null;
    if (run && Array.isArray(run.slots) && run.slots.some(s => s && isMySlot(s))) {
      found.add(tKey);
    }
  });
  return ['aka', 'shiro', 'niji'].filter(k => found.has(k));
}

function canManageTeamFeature(teamKey) {
  if (isAdminUser()) return true;
  if (!isDiscordUser()) return false;
  return getMyBelongingTeamKeys().includes(teamKey);
}

function isThisWeekDone(teamKey) {
  const td = state.raids && state.raids[teamKey];
  const run = td && Array.isArray(td.runs) ? (td.runs[td.curRun] || td.runs[0]) : null;
  if (!run) return false;
  const b = run.weekBuckets && run.weekBuckets['今週'];
  return Boolean((b && b.done) || (run.weekScope === '今週' && run.done));
}

function isScopeDone(run, scope) {
  if (!run) return false;
  const b = run.weekBuckets && run.weekBuckets[scope];
  return Boolean((b && b.done) || (run.weekScope === scope && run.done));
}

function getScopeColorClass(scope) {
  if (scope === '3週目') return 'is-scope-third';
  if (scope === '来週') return 'is-scope-next';
  return 'is-scope-this';
}

const DISCORD_TEAM_CHANNELS = {
  global: { id: '1542519248692314192', name: '#全体連絡' },
  aka:    { id: '1567220922325139648', name: '#ルドラ紅組' },
  shiro:  { id: '1567220952599626000', name: '#ルドラ白組' },
  niji:   { id: '1567220979351031962', name: '#ルドラ虹組' }
};

function getDiscordChannelUrl(scopeKey) {
  const ch = DISCORD_TEAM_CHANNELS[scopeKey];
  if (!ch || !CONFIG.DISCORD_GUILD_ID) return '';
  return `https://discord.com/channels/${CONFIG.DISCORD_GUILD_ID}/${ch.id}`;
}

function getActiveCycleNotice(scopeKey) {
  const notices = state.raidNotices || {};
  const item = notices[scopeKey];
  if (!item || !item.text || !String(item.text).trim()) return null;
  if (item.cycleKey !== getCurrentCycleWedKey()) return null;
  return item;
}

function formatShortNoticeTime(raw) {
  const m = String(raw || '').match(/(\d{1,2})\/(\d{1,2})\s+(\d{1,2}:\d{2})/);
  if (m) return `${Number(m[1])}/${Number(m[2])} ${m[3]}`;
  return String(raw || '');
}

function escapeHtmlSafe(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function saveRaidNotice(scopeKey, rawText) {
  if (scopeKey === 'global') {
    if (!requireDiscordLogin('全体共有メモの更新')) return false;
  } else {
    if (!requireDiscordLogin('組専用メモの更新')) return false;
    if (!canManageTeamFeature(scopeKey)) {
      showToast('⚠️ この組の所属メンバーまたは管理者のみ更新できます');
      return false;
    }
  }
  const text = String(rawText || '').trim().slice(0, 300);
  const author = (state.user && state.user.name) || 'メンバー';
  const authorId = (state.user && state.user.id) || '';
  try {
    const res = await fetch(CONFIG.GAS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({
        action: 'saveRaidNotice',
        pass: CONFIG.BACKUP_PASS,
        scopeKey,
        text,
        author,
        authorId
      }),
      redirect: 'follow'
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!data || data.ok !== true) throw new Error((data && data.error) || 'save failed');
    state.raidNotices = (data.raidNotices && typeof data.raidNotices === 'object') ? data.raidNotices : {};
    state._editingNoticeScope = '';
    renderHomeNoticesStrip();
    renderRudraNoticeBoxes();
    showToast(text ? '📝 メモを更新しました' : '🗑️ メモを削除しました');
    return true;
  } catch (err) {
    showToast(`⚠️ メモの保存に失敗しました: ${err.message}`);
    return false;
  }
}

function renderHomeNoticesStrip() {
  const box = document.getElementById('home-notices-strip');
  if (!box) return;
  const rows = [];
  const globalNotice = getActiveCycleNotice('global');
  if (globalNotice) {
    rows.push(`<button type="button" class="hmw-home-notice-row is-global" onclick="showPage('rudra')">
      <span class="hmw-hn-tag">📢 全体</span>
      <span class="hmw-hn-text">${escapeHtmlSafe(globalNotice.text)}</span>
      <span class="hmw-hn-meta">${escapeHtmlSafe(globalNotice.author || '')} / ${escapeHtmlSafe(formatShortNoticeTime(globalNotice.updatedAt))}</span>
    </button>`);
  }
  getMyBelongingTeamKeys().forEach(tKey => {
    const tn = getActiveCycleNotice(tKey);
    if (!tn) return;
    const tm = TEAM_META[tKey];
    rows.push(`<button type="button" class="hmw-home-notice-row is-team" data-team="${tKey}" onclick="showPage('rudra'); selectTeam('${tKey}')">
      <span class="hmw-hn-tag">${tm.icon} ${tm.n}</span>
      <span class="hmw-hn-text">${escapeHtmlSafe(tn.text)}</span>
      <span class="hmw-hn-meta">${escapeHtmlSafe(tn.author || '')} / ${escapeHtmlSafe(formatShortNoticeTime(tn.updatedAt))}</span>
    </button>`);
  });
  box.hidden = rows.length === 0;
  box.innerHTML = rows.join('');
}

function renderSingleNoticeBox(el, scopeKey, title, canEdit, accentCls) {
  if (!el) return;
  const activeEdit = state._editingNoticeScope === scopeKey;
  if (activeEdit && el.querySelector('textarea') && document.activeElement === el.querySelector('textarea')) {
    return;
  }
  const notice = getActiveCycleNotice(scopeKey);
  const discordUrl = getDiscordChannelUrl(scopeKey);
  const discordChName = (DISCORD_TEAM_CHANNELS[scopeKey] && DISCORD_TEAM_CHANNELS[scopeKey].name) || '#Discord';

  const bodyHtml = notice
    ? `<div class="hmw-nb-text">${escapeHtmlSafe(notice.text).replace(/\n/g, '<br>')}</div>
       <div class="hmw-nb-footer-meta">
         <span class="hmw-nb-author">記入：<strong>${escapeHtmlSafe(notice.author || 'メンバー')}</strong> (${escapeHtmlSafe(formatShortNoticeTime(notice.updatedAt))})</span>
         ${discordUrl ? `<a href="${discordUrl}" target="_blank" rel="noopener noreferrer" class="hmw-nb-discord-link">💬 ${discordChName} を開く ↗</a>` : ''}
       </div>`
    : `<div class="hmw-nb-empty">今週の作戦メモはまだありません</div>
       ${discordUrl ? `<div style="margin-top:4px;"><a href="${discordUrl}" target="_blank" rel="noopener noreferrer" class="hmw-nb-discord-link">💬 ${discordChName} へ移動 ↗</a></div>` : ''}`;

  if (activeEdit && canEdit) {
    const curVal = escapeHtmlSafe(notice ? notice.text : '');
    const isTeamNotice = scopeKey !== 'global';
    const teamName = (TEAM_META[scopeKey] && TEAM_META[scopeKey].n) || 'チーム';

    const templateControls = isTeamNotice
      ? `<div class="hmw-nb-template-panel">
           <div class="hmw-nb-template-title">⚡ かんたん出撃テンプレ自動挿入</div>
           <div class="hmw-nb-template-row">
             <label>時間: <select id="tpl-time-${scopeKey}"><option value="21:00">21:00</option><option value="21:30">21:30</option><option value="22:00">22:00</option><option value="20:00">20:00</option></select></label>
             <label>難易度: <select id="tpl-diff-${scopeKey}"><option value="ハード">ハード</option><option value="ノーマル">ノーマル</option><option value="イージー">イージー</option></select></label>
             <label>集合VC: <select id="tpl-vc-${scopeKey}"><option value="🔊 ルドラ1${teamName}">🔊 ルドラ1${teamName}</option><option value="🔊 メイントーク！">🔊 メイントーク！</option></select></label>
             <button type="button" class="btn-glass btn-sm" id="tpl-apply-btn-${scopeKey}">本文に反映</button>
           </div>
         </div>`
      : `<div class="hmw-nb-template-panel">
           <div class="hmw-nb-template-title">⚡ 全体告知テンプレ</div>
           <div class="hmw-nb-template-row">
             <button type="button" class="btn-glass btn-sm" id="tpl-event-btn-${scopeKey}">🎉 イベント告知</button>
             <button type="button" class="btn-glass btn-sm" id="tpl-help-btn-${scopeKey}">🤝 ヘルプ募集</button>
           </div>
         </div>`;

    el.className = `hmw-notice-box ${accentCls} is-editing`;
    el.innerHTML = `<div class="hmw-nb-head"><strong>${title}</strong><span class="hmw-nb-cycle">火曜24:00まで自動表示</span></div>
      ${templateControls}
      <textarea id="hmw-notice-ta-${scopeKey}" class="hmw-nb-textarea" maxlength="300" placeholder="連絡・作戦内容を入力（最大300文字）">${curVal}</textarea>
      <div class="hmw-nb-charcount">文字数: <span id="hmw-nb-count-${scopeKey}">${(notice ? notice.text.length : 0)}</span>/300文字</div>
      <div class="hmw-nb-actions">
        <button type="button" class="btn btn-sm hmw-nb-save" data-notice-save="${scopeKey}">💾 保存する</button>
        ${notice ? `<button type="button" class="btn-glass hmw-nb-clear" data-notice-clear="${scopeKey}">🗑️ 削除</button>` : ''}
        <button type="button" class="btn-glass hmw-nb-cancel" data-notice-cancel="1">キャンセル</button>
      </div>`;

    const ta = el.querySelector('textarea');
    const cntEl = el.querySelector(`#hmw-nb-count-${scopeKey}`);
    const updateCnt = () => { if (cntEl && ta) cntEl.textContent = String(ta.value.length); };
    ta?.addEventListener('input', updateCnt);
    if (isTeamNotice) {
      el.querySelector(`#tpl-apply-btn-${scopeKey}`)?.addEventListener('click', () => {
        const time = el.querySelector(`#tpl-time-${scopeKey}`).value;
        const diff = el.querySelector(`#tpl-diff-${scopeKey}`).value;
        const vc = el.querySelector(`#tpl-vc-${scopeKey}`).value;
        ta.value = `本日${time}〜 ルドラ【${diff}】開始予定です！\n準備できた人から【${vc}】へ集合お願いします。\n5分前くらいからPT建てます。\n\n※連絡事項があればここに追記`;
        updateCnt();
      });
    } else {
      el.querySelector(`#tpl-event-btn-${scopeKey}`)?.addEventListener('click', () => {
        ta.value = '【レギオン全体告知】\n今週〇曜〇時より全体イベントを開催します！\n参加できる方はぜひお越しください🌻';
        updateCnt();
      });
      el.querySelector(`#tpl-help-btn-${scopeKey}`)?.addEventListener('click', () => {
        ta.value = '【ルドラ助っ人募集】\n〇組で〇曜日〇時〜の出撃メンバーを募集中です！\nお手伝い可能な方はご連絡ください🤝';
        updateCnt();
      });
    }

    el.querySelector('[data-notice-save]')?.addEventListener('click', () => {
      void saveRaidNotice(scopeKey, ta ? ta.value : '');
    });
    el.querySelector('[data-notice-clear]')?.addEventListener('click', () => {
      if (confirm('今週の作戦メモを削除しますか？')) void saveRaidNotice(scopeKey, '');
    });
    el.querySelector('[data-notice-cancel]')?.addEventListener('click', () => {
      state._editingNoticeScope = '';
      renderRudraNoticeBoxes();
    });
    return;
  }

  el.className = `hmw-notice-box ${accentCls}`;
  el.innerHTML = `<div class="hmw-nb-head"><strong>${title}</strong><span class="hmw-nb-cycle">火曜24:00まで自動表示</span></div>
    ${bodyHtml}
    ${canEdit ? `<div class="hmw-nb-actions"><button type="button" class="btn-glass hmw-nb-edit-btn" data-notice-edit="${scopeKey}">✏️ ${notice ? '作戦メモを更新' : '作戦メモを書く'}</button></div>` : ''}`;
  el.querySelector('[data-notice-edit]')?.addEventListener('click', () => {
    state._editingNoticeScope = scopeKey;
    renderRudraNoticeBoxes();
    el.querySelector('textarea')?.focus();
  });
}

function renderRudraNoticeBoxes() {
  const gBox = document.getElementById('rudra-global-notice-box');
  const tBox = document.getElementById('rudra-team-notice-box');
  const tm = TEAM_META[state.curT] || TEAM_META.aka;
  renderSingleNoticeBox(gBox, 'global', '📢 全体共有メモ（全組）', isDiscordUser(), 'is-global');
  renderSingleNoticeBox(tBox, state.curT, `${tm.icon} ${tm.n}メモ（${tm.n}専用）`, canManageTeamFeature(state.curT), `is-team team-${state.curT}`);
}

function getSlotVcStatus(run, slotIdx) {
  if (!run || !run.memos) return '';
  return String(run.memos[`__vc_${slotIdx}`] || '');
}

function setMySlotVcStatus(vcVal, slotIdx) {
  const r = getActiveRun(state.curT);
  const td = state.raids[state.curT];
  if (!r || !td) return;
  if (r.done) {
    showToast('🔒 討伐完了した週は変更できません');
    return;
  }
  const targetIdx = (slotIdx !== undefined && slotIdx !== null)
    ? Number(slotIdx)
    : r.slots.findIndex(s => s && isMySlot(s));
  if (targetIdx < 0 || !guardScheduleSlotEdit(r, targetIdx, 'VC状態の変更')) return;

  if (!r.memos) r.memos = {};
  const key = `__vc_${targetIdx}`;
  const prev = r.memos[key] || '';
  const next = (vcVal === 'vc-listen' || vcVal === 'vc-none') ? vcVal : '';
  if (prev === next) return;
  if (next) r.memos[key] = next;
  else delete r.memos[key];

  syncRunWeekBucket(r, 'save');
  renderRaidBoard();
  if (typeof window.hmwRunUxEnhancements === 'function') window.hmwRunUxEnhancements();
  hmwEnqueueRaidPatch({
    op: 'setMemo',
    teamKey: state.curT,
    runIdx: td.curRun,
    weekScope: r.weekScope,
    actorKey: key,
    baseValue: prev,
    value: next
  });
  void hmwFlushRaidPatches();
  const label = next === 'vc-listen' ? '🎧 聞き専' : next === 'vc-none' ? '🔇 VCなし' : '🎙️ VC可';
  showToast(`VC状態を「${label}」にしました`);
}

function toggleTeamWeekDone(teamKey) {
  const targetKey = teamKey || state.curT;
  if (!requireDiscordLogin('討伐完了の切替')) return;
  if (!canManageTeamFeature(targetKey)) {
    showToast('⚠️ この組の所属メンバーまたは管理者のみ操作できます');
    return;
  }
  const r = getActiveRun(targetKey);
  const td = state.raids[targetKey];
  if (!r || !td) return;
  const prevDone = Boolean(r.done);
  const nextDone = !prevDone;
  const scopeLabel = getScopeDisplayName(r.weekScope);
  const msg = nextDone
    ? `${TEAM_META[targetKey].n}の「${scopeLabel}」を討伐完了にしますか？\n（完了した週は編集ロックされ、自動で「来週」へ切り替わります）`
    : `${TEAM_META[targetKey].n}の「${scopeLabel}」の討伐完了を取り消して編集ロックを解除しますか？`;
  if (!confirm(msg)) return;

  const doneScope = r.weekScope;
  r.done = nextDone;
  syncRunWeekBucket(r, 'save');
  hmwEnqueueRaidPatch({
    op: 'setDecision',
    teamKey: targetKey,
    runIdx: td.curRun,
    weekScope: doneScope,
    expectedDone: prevDone,
    done: nextDone
  });
  void hmwFlushRaidPatches();

  if (nextDone && doneScope === '今週') {
    state._allowDoneThisWeekView[targetKey] = false;
    r.weekScope = '来週';
    setLocalViewWeek(targetKey, td.curRun, '来週');
    syncRunWeekBucket(r, 'load');
    saveLocalBackup();
    showToast('🎉 今週を討伐完了にしました！次回の「来週」へ切り替えました');
  } else if (!nextDone) {
    showToast('↩ 討伐完了を取り消しました（編集ロック解除）');
  } else {
    showToast('🎉 討伐完了にしました！');
  }
  renderAll();
  updateClock();
}

function canEditScheduleSlot(run, slotIdx) {
  if (run && run.done) return false;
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
  if (t === 'none' || t === 'unassigned' || t === 'ルドラ未所属' || t === '未所属' || t === 'nohelp' || t === 'ヘルプ組なし') return 'none';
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
    dayDiffs: Array(7).fill(''),
    title: `${baseTitle}${suffix}`,
    date: defaultDate,
    done: false,
    slots: ['', '', '', '', '', '', '', '', '', ''],
    schedule: {},
    memos: {},
    tickets: {},
    spots: [],
    pendingRows: [],
    weekBuckets: {
      '今週': { schedule: {}, memos: {}, tickets: {}, dayDiffs: Array(7).fill(''), decided: false, done: false, date: defaultDate },
      '来週': { schedule: {}, memos: {}, tickets: {}, dayDiffs: Array(7).fill(''), decided: false, done: false, date: defaultDate },
      '3週目': { schedule: {}, memos: {}, tickets: {}, dayDiffs: Array(7).fill(''), decided: false, done: false, date: defaultDate }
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
    dayDiffs: Array.isArray(src && src.dayDiffs)
      ? src.dayDiffs.slice(0, 7).concat(Array(7).fill('')).slice(0, 7)
      : Array(7).fill(''),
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
        : { schedule: {}, memos: {}, tickets: {}, dayDiffs: Array(7).fill(''), decided: false, done: false, date: '未定（下の1週間予定一覧から決定）' }
    );
  } else if (!Array.isArray(run.weekBuckets[key].dayDiffs)) {
    const isCurrent = key === (run.weekScope || '今週');
    run.weekBuckets[key].dayDiffs = isCurrent && Array.isArray(run.dayDiffs)
      ? run.dayDiffs.slice(0, 7).concat(Array(7).fill('')).slice(0, 7)
      : Array(7).fill('');
  }
  while (run.weekBuckets[key].dayDiffs.length < 7) run.weekBuckets[key].dayDiffs.push('');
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
    run.dayDiffs = Array.isArray(bucket.dayDiffs)
      ? bucket.dayDiffs.slice(0, 7).concat(Array(7).fill('')).slice(0, 7)
      : Array(7).fill('');
    run.decided = Boolean(bucket.decided);
    run.done = Boolean(bucket.done);
    run.date = bucket.date || '未定（下の1週間予定一覧から決定）';
  } else {
    bucket.schedule = JSON.parse(JSON.stringify(run.schedule || {}));
    bucket.memos = JSON.parse(JSON.stringify(run.memos || {}));
    bucket.tickets = JSON.parse(JSON.stringify(run.tickets || {}));
    bucket.dayDiffs = Array.isArray(run.dayDiffs)
      ? run.dayDiffs.slice(0, 7).concat(Array(7).fill('')).slice(0, 7)
      : Array(7).fill('');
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
  raidNotices: {},
  _allowDoneThisWeekView: {},
  _editingNoticeScope: '',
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
    updatedAts: {},
    version: 0,
    versions: { members: 0, raid: 0, logs: 0, admins: 0, helpers: 0 },
    lastSyncedAt: 0,
    lastServerRaids: null,
    lastServerMembers: null
  }
};window.hmwAppState = state;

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
  // 水曜日（今日）になった瞬間に新しい週（今日〜来週火曜）を開始する
  const cycleStart = new Date(jst.getFullYear(), jst.getMonth(), jst.getDate());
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
  // prompt=consent を追加し、必ずDiscordのアカウント選択・確認画面を強制表示する
  location.href = `${DISCORD_API}/oauth2/authorize?client_id=${CONFIG.DISCORD_CLIENT_ID}&redirect_uri=${redirect}&response_type=token&scope=${scope}&prompt=consent`;
}

async function initAuth() {
  const hash = new URLSearchParams(location.hash.slice(1));
  const query = new URLSearchParams(location.search);
  if (hash.get('error') || query.get('error')) {
    document.getElementById('lock-error').textContent = '認証エラーが発生しました';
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
    const parsed = JSON.parse(saved);
    if (Date.now() < parsed.expires) {
      unlockApp(parsed.user);
      return;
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
      const msg = '⚠️ レギオン【向日葵】のDiscordサーバーに参加していないアカウント（または別のアカウント）で認証されました。\n\n【対処法】\n1. ブラウザで正しいDiscordアカウントにログインし直す\n2. または、下の「合言葉（バックアップ）」から入室してください。';
      const errEl = document.getElementById('lock-error');
      if (errEl) {
        errEl.style.whiteSpace = 'pre-line';
        errEl.textContent = msg;
      }
      if (typeof showToast === 'function') showToast('⚠️ サーバー未参加または別アカウントです');
      
      // ポップアップでも親切に案内
      window.alert('【ログインエラー：Discordアカウントの確認】\n\nレギオン【向日葵】のDiscordサーバーに参加していないアカウントでログインしています。\n\nブラウザで別のアカウント（サブ垢や別人のアカウント）が開いている可能性があります。ブラウザのDiscordを本アカに切り替えるか、この画面の下部にある「合言葉」で入室してください。');
      
      // URLからアクセストークンを即座に削除して再認証ループを防止
      try {
        window.history.replaceState(null, document.title, window.location.pathname);
      } catch (e) {}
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
    document.getElementById('lock-error').textContent = '合言葉が正しくありません';
  }
}

function saveSession(userObj) {
  localStorage.setItem('himawari_session', JSON.stringify({
    user: userObj,
    expires: Date.now() + 30 * 24 * 60 * 60 * 1000
  }));
}

let hmwGetAllInFlight = false;
let hmwSyncPollTimer = null;

function unlockApp(userObj) {
  state.user = userObj;
  document.getElementById('lock-screen').style.display = 'none';
  document.getElementById('app-content').style.display = 'block';
  const badge = document.getElementById('user-badge');
  if (badge) badge.textContent = `🌻 ${userObj.name}${isAdminUser() ? ' 👑管理者' : ''}`;
  void syncFromGAS(true);
  if (hmwSyncPollTimer) clearInterval(hmwSyncPollTimer);
  hmwSyncPollTimer = setInterval(
    () => { void syncFromGAS(true); },
    Math.max(60000, CONFIG.SYNC_INTERVAL_MS) + Math.floor(Math.random() * 5000)
  );
}

let lastSaveTime = 0;
let pendingDeletedMemberIds = [];
let hmwRaidSaveTimer = null;
let hmwPendingRaidSave = false;
let hmwPendingSyncPayload = null;
const hmwPendingRaidPatches = [];
let hmwPatchFlushTimer = null;
let hmwPendingPatchFlush = false;
let hmwPatchInFlight = false;

window.hmwHasPendingRaidSave = function () {
  return Boolean(
    hmwPendingRaidSave || hmwRaidSaveTimer ||
    hmwPendingRaidPatches.length > 0 || hmwPatchFlushTimer || hmwPatchInFlight ||
    (state.sync && state.sync.inFlight)
  );
};

function saveLocalBackup() {
  try {
    localStorage.setItem('hmw_backup_v3', JSON.stringify({
      members: state.members,
      admins: state.admins,
      logs: state.logs,
      raids: state.raids,
      updatedAt: (state.sync && state.sync.updatedAt) || ''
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
    if (d.updatedAt && state.sync && !state.sync.updatedAt) {
      state.sync.updatedAt = String(d.updatedAt);
    }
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
  if (hmwGetAllInFlight) return;
  if (state.isSyncing || state.editingMemberId) return;
  const regDrawer = document.getElementById('reg-drawer');
  if (regDrawer && regDrawer.style.display === 'block') return;
  if (typeof hmwPendingScheduleEdits !== 'undefined' && hmwPendingScheduleEdits.size > 0) return;
  if (window.hmwHasPendingRaidSave && window.hmwHasPendingRaidSave()) return;
  if (Date.now() - lastSaveTime < 12000) return;
  if (document.activeElement && ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;

  hmwGetAllInFlight = true;
  const fetchStartTime = Date.now();
  try {
    const url = `${CONFIG.GAS_URL}?action=getAll&pass=${encodeURIComponent(CONFIG.BACKUP_PASS)}&t=${Date.now()}`;
    const res = await fetch(url);
    const data = await res.json();
    if (
      state.isSyncing ||
      (typeof hmwPendingScheduleEdits !== 'undefined' && hmwPendingScheduleEdits.size > 0) ||
      (window.hmwHasPendingRaidSave && window.hmwHasPendingRaidSave()) ||
      lastSaveTime > fetchStartTime ||
      Date.now() - lastSaveTime < 12000
    ) return;
    if (data && data.error) return;
    const payload = data.data || data;
    if (payload && Array.isArray(payload.members)) {
      const localRaidsSnapshot = hmwClone(state.raids);
      state.members = payload.members.map(normalizeMemberForState);
      state.admins = payload.admins || [];
      state.logs = payload.logs || [];
      if (payload.raidNotices && typeof payload.raidNotices === 'object') {
        state.raidNotices = payload.raidNotices;
      }
      let serverRaidsSnapshot = null;
      if (payload.raids || payload.raid) {
        const srcRoot = payload.raids || payload.raid;
        const map = { aka: 'red', shiro: 'white', niji: 'rainbow' };
        const normalizedRoot = {};
        ['aka', 'shiro', 'niji'].forEach(k => {
          const src = srcRoot[k] || srcRoot[map[k]];
          if (src && Array.isArray(src.runs)) normalizedRoot[k] = src;
        });
        hmwApplyServerRaidsPreservingView(normalizedRoot);
        serverRaidsSnapshot = hmwClone(state.raids);
      } else {
        serverRaidsSnapshot = hmwClone(state.raids);
      }
      const serverUpdatedAt = data.updatedAt || payload.updatedAt || '';
      if (state.sync) {
        if (serverUpdatedAt) state.sync.updatedAt = serverUpdatedAt;
        if (data.updatedAts) state.sync.updatedAts = data.updatedAts;
        if (typeof data.version === 'number') state.sync.version = data.version;
        if (data.versions) state.sync.versions = Object.assign({}, state.sync.versions, data.versions);
        state.sync.lastServerRaids = serverRaidsSnapshot;
        state.sync.lastServerMembers = hmwClone(state.members);
        state.sync.lastSyncedAt = Date.now();
      }
      saveLocalBackup();
      const syncBadge = document.getElementById('hmw-sync-status-badge');
      const activeElement = document.activeElement;
      const hasUnsavedChanges = Boolean(
        state.isSyncing ||
        state.editingMemberId ||
        (window.hmwHasPendingRaidSave && window.hmwHasPendingRaidSave()) ||
        hmwPendingScheduleEdits.size > 0 ||
        pendingDeletedMemberIds.length > 0 ||
        lastSaveTime > fetchStartTime ||
        Date.now() - lastSaveTime < 12000 ||
        (activeElement && ['INPUT', 'SELECT', 'TEXTAREA'].includes(activeElement.tagName))
      );
      const alreadySynced = syncBadge && syncBadge.textContent.includes('同期済み');
      if (
        !hasUnsavedChanges &&
        !alreadySynced &&
        typeof window.hmwSetSyncStatus === 'function'
      ) {
        window.hmwSetSyncStatus('synced', '同期済み');
      }
      renderAll();
      if (!silent) showToast('☁️ 最新データを同期しました');
    }
  } catch (e) {
    console.warn('同期待機中:', e);
  } finally {
    hmwGetAllInFlight = false;
  }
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
      lastSaveTime = 0;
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

// === 本物のパッチ送信＆サーバー反映処理（安全版） ===
let hmwPatchRetryCount = 0;
const HMW_MAX_PATCH_RETRIES = 5;

function hmwApplySyncMetaFromResponse(data) {
  if (!state.sync || !data) return;
  if (data.updatedAt) state.sync.updatedAt = data.updatedAt;
  if (data.updatedAts) state.sync.updatedAts = data.updatedAts;
  if (typeof data.version === 'number') state.sync.version = data.version;
  if (data.versions) state.sync.versions = Object.assign({}, state.sync.versions, data.versions);
}

function hmwApplyPendingPatchToRaids(raids, patch) {
  if (!raids || !patch) return;
  const team = raids[patch.teamKey];
  if (!team || !Array.isArray(team.runs)) return;
  const rIdx = Math.max(0, Number(patch.runIdx) || 0);
  const run = team.runs[rIdx];
  if (!run) return;
  const scope = patch.weekScope || run.weekScope || '今週';
  const bucket = ensureRunWeekBucket(run, scope);

  if (patch.op === 'setSchedule') {
    const sIdx = Number(patch.slotIdx);
    const dIdx = Number(patch.dayIdx);
    if (!bucket.schedule) bucket.schedule = {};
    if (patch.value) {
      if (!bucket.schedule[sIdx]) bucket.schedule[sIdx] = {};
      bucket.schedule[sIdx][dIdx] = patch.value;
    } else if (bucket.schedule[sIdx]) {
      delete bucket.schedule[sIdx][dIdx];
    }
    if (run.weekScope === scope) syncRunWeekBucket(run, 'load');
  } else if (patch.op === 'setSlot') {
    const sIdx = Number(patch.slotIdx);
    if (Array.isArray(run.slots) && sIdx >= 0 && sIdx < 10) {
      run.slots[sIdx] = patch.value || '';
      if (patch.clearSlotData) {
        if (run.schedule) delete run.schedule[sIdx];
        if (run.tickets) delete run.tickets[sIdx];
        Object.keys(run.weekBuckets || {}).forEach(sc => {
          const b = run.weekBuckets[sc];
          if (b && b.schedule) delete b.schedule[sIdx];
          if (b && b.tickets) delete b.tickets[sIdx];
        });
      }
    }
  } else if (patch.op === 'setMemo' && patch.actorKey) {
    if (!bucket.memos) bucket.memos = {};
    if (patch.value) bucket.memos[patch.actorKey] = patch.value;
    else delete bucket.memos[patch.actorKey];
    if (run.weekScope === scope) syncRunWeekBucket(run, 'load');
  } else if (patch.op === 'setTicket') {
    const sIdx = Number(patch.slotIdx);
    if (!bucket.tickets) bucket.tickets = {};
    if (patch.value) bucket.tickets[sIdx] = true;
    else delete bucket.tickets[sIdx];
    if (run.weekScope === scope) syncRunWeekBucket(run, 'load');
  } else if (patch.op === 'setDayDiff') {
    if (!Array.isArray(bucket.dayDiffs)) bucket.dayDiffs = Array(7).fill('');
    bucket.dayDiffs[Number(patch.dayIdx)] = patch.value || '';
    if (run.weekScope === scope) syncRunWeekBucket(run, 'load');
  } else if (patch.op === 'addPending' && patch.row && patch.row.name) {
    if (!Array.isArray(run.pendingRows)) run.pendingRows = [];
    const dup = run.pendingRows.some(r => r && ((patch.row.id && r.id === patch.row.id) || r.name === patch.row.name));
    if (!dup) run.pendingRows.push(patch.row);
  } else if (patch.op === 'removePending') {
    if (Array.isArray(run.pendingRows)) {
      run.pendingRows = run.pendingRows.filter(r => r && String(r.id) !== String(patch.pendingId));
    }
  }
}

hmwEnqueueRaidPatch = function (patch) {
  if (patch && Array.isArray(hmwPendingRaidPatches)) {
    hmwPendingRaidPatches.push(patch);
  }
};

hmwScheduleRaidPatchFlush = function (delay) {
  if (hmwPatchFlushTimer) clearTimeout(hmwPatchFlushTimer);
  hmwPatchFlushTimer = setTimeout(() => {
    hmwPatchFlushTimer = null;
    void hmwFlushRaidPatches();
  }, delay || 400);
};

hmwApplyServerRaidsPreservingView = function (nextRaids) {
  if (!nextRaids || typeof nextRaids !== 'object') return;
  ['aka', 'shiro', 'niji'].forEach(k => {
    const sTeam = nextRaids[k];
    const lTeam = state.raids[k];
    if (!sTeam || !Array.isArray(sTeam.runs) || sTeam.runs.length === 0) return;

    const clonedTeam = hmwClone(sTeam);
    clonedTeam.runs.forEach((sRun, idx) => {
      const lRun = lTeam && Array.isArray(lTeam.runs) ? lTeam.runs[idx] : null;
      const keepScope = (lRun && WEEK_SCOPES.includes(lRun.weekScope))
        ? lRun.weekScope
        : getLocalViewWeek(k, idx, sRun.weekScope || '今週');
      // サーバー側が全員空き枠でローカルにメンバーが入っている異常事態だけローカル枠を保護
      if (lRun && Array.isArray(lRun.slots) && lRun.slots.some(Boolean) &&
          (!Array.isArray(sRun.slots) || sRun.slots.every(s => !s))) {
        sRun.slots = lRun.slots.slice();
      }
      sRun.weekScope = keepScope;
      ensureRunWeekBucket(sRun, keepScope);
      syncRunWeekBucket(sRun, 'load');
    });

    if (lTeam && typeof lTeam.curRun === 'number' && lTeam.curRun >= 0 && lTeam.curRun < clonedTeam.runs.length) {
      clonedTeam.curRun = lTeam.curRun;
    } else {
      clonedTeam.curRun = 0;
    }
    state.raids[k] = clonedTeam;
  });

  // 送信待ち中の別操作（連続タップ分）が消えないようサーバーデータの上に再適用
  if (Array.isArray(hmwPendingRaidPatches) && hmwPendingRaidPatches.length > 0) {
    hmwPendingRaidPatches.forEach(p => hmwApplyPendingPatchToRaids(state.raids, p));
  }
};

hmwFlushRaidPatches = async function () {
  if (hmwPatchInFlight) {
    hmwPendingPatchFlush = true;
    return { ok: true, skipped: true, inFlight: true };
  }
  if (!hmwPendingRaidPatches || hmwPendingRaidPatches.length === 0) {
    return { ok: true, skipped: true, empty: true };
  }

  const patchesToSend = hmwPendingRaidPatches.splice(0, hmwPendingRaidPatches.length);
  const sentSnapshot = patchesToSend
    .filter(p => p.op === 'setSchedule')
    .map(p => ({ tKey: p.teamKey, rIdx: p.runIdx, sIdx: p.slotIdx, dIdx: p.dayIdx }));
  hmwPatchInFlight = true;
  hmwSetScheduleEditsStatus(sentSnapshot, 'saving', '保存中', 'スプレッドシートへ送信中…');
  window.hmwSetSyncStatus?.('saving', `保存中(${patchesToSend.length}件)…`);
  let retryDelay = 0;

  try {
    const endpoint = CONFIG.GAS_URL;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({
        action: 'patchRaid',
        pass: CONFIG.BACKUP_PASS,
        patches: patchesToSend,
        force: false
      }),
      redirect: 'follow'
    });

    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    if (data && data.code === 'LOCK_TIMEOUT') {
      throw new Error('LOCK_TIMEOUT');
    }

    if (data.conflict) {
      hmwPatchRetryCount = 0;
      if (data.raid) {
        hmwApplyServerRaidsPreservingView(data.raid);
        if (state.sync) state.sync.lastServerRaids = hmwClone(data.raid);
      }
      hmwApplySyncMetaFromResponse(data);
      saveLocalBackup();
      renderRaidBoard();
      if (typeof window.hmwRunUxEnhancements === 'function') window.hmwRunUxEnhancements();
      const reasons = Array.isArray(data.conflicts)
        ? data.conflicts.map(c => c.reason).filter(Boolean).slice(0, 2).join(' / ')
        : '';
      window.hmwSetSyncStatus?.('conflict', reasons ? `競合: ${reasons}` : '最新データと競合しました');
      hmwNotifySync(`⚠️ 他メンバーの更新と競合しました${reasons ? `（${reasons}）` : ''}。最新表示を確認してください。`, 'warn');
      return data;
    }

    if (!data.ok) {
      throw new Error(data.error || 'patch failed');
    }

    hmwPatchRetryCount = 0;
    if (data.raid) {
      hmwApplyServerRaidsPreservingView(data.raid);
      if (state.sync) state.sync.lastServerRaids = hmwClone(data.raid);
    }
    hmwApplySyncMetaFromResponse(data);
    if (state.sync) state.sync.lastSyncedAt = Date.now();
    lastSaveTime = Date.now();
    saveLocalBackup();

    hmwCompleteScheduleEdits(sentSnapshot);

    // 他人の同時変更も反映しつつ、UX装飾を同一タイミングで復元
    renderRaidBoard();
    if (typeof window.hmwRunUxEnhancements === 'function') window.hmwRunUxEnhancements();

    // 保存成功したセルに緑枠＋「✓」を表示し、2.2秒後にスッと解除
    hmwSetScheduleEditsStatus(sentSnapshot, 'saved', '✓', '保存完了');
    setTimeout(() => {
      sentSnapshot.forEach(edit => {
        const td = document.querySelector(
          `[data-hmw-sync-team="${edit.tKey}"][data-hmw-sync-run="${edit.rIdx}"][data-hmw-sync-slot="${edit.sIdx}"][data-hmw-sync-day="${edit.dIdx}"]`
        );
        if (td && td.classList.contains('hmw-schedule-sync-saved')) {
          td.classList.remove('hmw-schedule-sync-saved');
          td.removeAttribute('data-hmw-sync-label');
        }
      });
    }, 2200);

    if (hmwPendingRaidPatches.length > 0 || hmwPendingScheduleEdits.size > 0) {
      window.hmwSetSyncStatus?.('pending', `保存待ち(${hmwPendingRaidPatches.length}件)…`);
    } else {
      window.hmwSetSyncStatus?.('synced', '同期済み');
    }
    return data;
  } catch (err) {
    console.error('[hmwFlushRaidPatches] failed:', err);
    hmwPendingRaidPatches.unshift(...patchesToSend);
    hmwPatchRetryCount += 1;
    if (hmwPatchRetryCount <= HMW_MAX_PATCH_RETRIES) {
      // 20人同時衝突を避けるためランダム待機で再試行
      retryDelay = Math.min(10000, 1200 * Math.pow(1.6, hmwPatchRetryCount - 1)) + Math.floor(Math.random() * 1200);
      window.hmwSetSyncStatus?.('pending', `再試行待ち(${hmwPatchRetryCount}/${HMW_MAX_PATCH_RETRIES})`);
    } else {
      // 上限到達で自動ループを止め、「要再送」ボタンに委ねる
      hmwPatchRetryCount = 0;
      hmwSetScheduleEditsStatus(sentSnapshot, 'error', '失敗', `保存失敗: ${err.message}`);
      window.hmwSetSyncStatus?.('error', `保存失敗: ${err.message}`);
    }
    return { ok: false, error: err.message };
  } finally {
    hmwPatchInFlight = false;
    if (retryDelay > 0) {
      if (hmwPatchFlushTimer) clearTimeout(hmwPatchFlushTimer);
      hmwPatchFlushTimer = setTimeout(() => {
        hmwPatchFlushTimer = null;
        void hmwFlushRaidPatches();
      }, retryDelay);
    } else if (hmwPendingPatchFlush) {
      hmwPendingPatchFlush = false;
      setTimeout(() => { void hmwFlushRaidPatches(); }, 350);
    }
  }
};

window.hmwEnqueueRaidPatch = hmwEnqueueRaidPatch;
window.hmwFlushRaidPatches = hmwFlushRaidPatches;
window.hmwScheduleRaidPatchFlush = hmwScheduleRaidPatchFlush;
window.hmwApplyServerRaidsPreservingView = hmwApplyServerRaidsPreservingView;

function hmwMergePendingSyncPayload(prev, next) {
  if (!prev) return next;
  const prevSection = prev.section || 'all';
  const nextSection = next.section || 'all';
  const mergedSection = prevSection === nextSection ? prevSection : 'all';
  const merged = { ...prev, ...next, section: mergedSection };
  if (mergedSection === 'raids') {
    const prevTeam = prev.targetTeam || prev.teamKey || '';
    const nextTeam = next.targetTeam || next.teamKey || '';
    merged.targetTeam = (prevTeam && nextTeam && prevTeam !== nextTeam) ? '' : (nextTeam || prevTeam);
  } else {
    delete merged.targetTeam;
  }
  if (prev.allowRaidReset === true || next.allowRaidReset === true) {
    merged.allowRaidReset = true;
  }
  return merged;
}

function hmwMergeMembersClient(serverMembers, baseMembers, localMembers, deletedIds) {
  const delSet = new Set((deletedIds || []).map(x => String(x).trim().toLowerCase()));
  const baseMap = new Map((baseMembers || []).map(m => [String(m.id || m.name), m]));
  const localMap = new Map((localMembers || []).map(m => [String(m.id || m.name), m]));
  const merged = [];
  const seen = new Set();

  (serverMembers || []).forEach(sm => {
    const key = String(sm.id || sm.name);
    if (delSet.has(key.toLowerCase())) return;
    seen.add(key);
    const bm = baseMap.get(key);
    const lm = localMap.get(key);
    if (lm && (!bm || JSON.stringify(bm) !== JSON.stringify(lm))) {
      merged.push(lm);
    } else {
      merged.push(sm);
    }
  });

  (localMembers || []).forEach(lm => {
    const key = String(lm.id || lm.name);
    if (seen.has(key) || delSet.has(key.toLowerCase())) return;
    if (!baseMap.has(key)) merged.push(lm);
  });
  return merged;
}

async function saveToGAS(payload = {}, options = {}) {
  const endpoint = typeof getGasEndpoint === 'function' ? getGasEndpoint() : CONFIG.GAS_URL;
  if (!endpoint) {
    window.hmwSetSyncStatus?.('error', 'GAS接続先がありません');
    return { ok: false, error: 'missing_gas_endpoint' };
  }

  const normalizedPayload = typeof payload === 'string'
    ? { section: payload, ...options }
    : { ...(payload || {}), ...(options || {}) };

  if (normalizedPayload.section === 'raids' && normalizedPayload.allowRaidReset !== true && hmwPendingRaidPatches.length > 0) {
    return await hmwFlushRaidPatches();
  }
  if (normalizedPayload.section === 'all' && hmwPendingRaidPatches.length > 0) {
    await hmwFlushRaidPatches();
  }

  if (normalizedPayload.section === 'raids' &&
      normalizedPayload.targetTeam === undefined &&
      normalizedPayload.teamKey === undefined) {
    normalizedPayload.targetTeam = state.curT;
  }

  if (!state.sync) {
    state.sync = { inFlight: false, updatedAt: '', lastSyncedAt: 0, lastServerRaids: null };
  }
  if (state.sync.inFlight) {
    hmwPendingRaidSave = true;
    hmwPendingSyncPayload = hmwMergePendingSyncPayload(hmwPendingSyncPayload, normalizedPayload);
    window.hmwSetSyncStatus?.('pending', '記入中');
    return { ok: false, skipped: true, reason: 'in_flight' };
  }

  const isRaidSave = !normalizedPayload.section ||
    normalizedPayload.section === 'all' ||
    normalizedPayload.section === 'raids';
  const isRaidOnlySave = normalizedPayload.section === 'raids' && Boolean(normalizedPayload.targetTeam);
  const scheduleEditsSnapshot = isRaidSave
    ? Array.from(hmwPendingScheduleEdits.values()).filter(edit =>
        !isRaidOnlySave || edit.tKey === normalizedPayload.targetTeam
      )
    : [];

  const deletedIdsSnapshot = Array.isArray(pendingDeletedMemberIds)
    ? [...pendingDeletedMemberIds]
    : [];

  const localBaseRaids = state.sync.lastServerRaids ? hmwClone(state.sync.lastServerRaids) : null;
  const localNextRaids = hmwClone(state.raids);

  const targetSection = normalizedPayload.section || 'all';
  const secKey = targetSection === 'raids' ? 'raid' : targetSection;
  const baseSecVersion = (state.sync.versions && secKey !== 'all' && state.sync.versions[secKey] !== undefined)
    ? state.sync.versions[secKey]
    : undefined;
  const baseSecUpdatedAt = (state.sync.updatedAts && secKey !== 'all' && state.sync.updatedAts[secKey])
    ? state.sync.updatedAts[secKey]
    : (state.sync.updatedAt || '');

  const localBaseMembers = state.sync.lastServerMembers ? hmwClone(state.sync.lastServerMembers) : null;
  const localNextMembers = hmwClone(state.members);
  const localNextLogs = hmwClone(state.logs);
  const localNextAdmins = hmwClone(state.admins);

  const body = {
    ...normalizedPayload,
    pass: CONFIG.BACKUP_PASS,
    baseVersion: state.sync.version || 0,
    ...(baseSecVersion !== undefined ? { baseSectionVersion: baseSecVersion } : {}),
    baseUpdatedAt: baseSecUpdatedAt,
    pendingDeletedMemberIds: deletedIdsSnapshot,
    data: isRaidOnlySave
      ? { raids: state.raids }
      : {
          members: state.members,
          admins: state.admins,
          logs: state.logs,
          ...(normalizedPayload.section === 'raids' || normalizedPayload.allowRaidReset === true
            ? { raids: state.raids }
            : {})
        }
  };

  state.sync.inFlight = true;
  hmwSetScheduleEditsStatus(scheduleEditsSnapshot, 'saving', '保存中', '保存中…');
  window.hmwSetSyncStatus?.('saving', '保存中…');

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
      const blockReason = data.error === 'PREVENT_SLOT_WIPE'
        ? '空き枠保護のため保存をブロックしました'
        : '空データ保護のため保存をブロックしました';
      hmwSetScheduleEditsStatus(scheduleEditsSnapshot, 'error', '保護', blockReason);
      window.hmwSetSyncStatus?.('error', blockReason);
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
          const diffBaseRaids = localBaseRaids || hmwBuildFallbackBaseRaids(localNextRaids);
          const localDiffs = hmwCollectRaidCellDiffs(diffBaseRaids, localNextRaids);
          const diffs = (normalizedPayload.section === 'raids' && normalizedPayload.targetTeam)
            ? localDiffs.filter(edit => edit.tKey === normalizedPayload.targetTeam)
            : localDiffs;
          const { merged, collisions, scheduleCollisions } =
            hmwApplyRaidDiffsWithCollisionCheck(serverRaids, diffBaseRaids, diffs);

          state.raids = hmwReapplyPendingScheduleEdits(
            merged,
            localNextRaids,
            scheduleEditsSnapshot
          );
          if (Array.isArray(latestPayload.members)) {
            state.members = latestPayload.members.map(normalizeMemberForState);
          }
          if (Array.isArray(latestPayload.admins)) state.admins = latestPayload.admins;
          if (Array.isArray(latestPayload.logs)) state.logs = latestPayload.logs;
          state.sync.updatedAt = latestJson.updatedAt || latestPayload.updatedAt || data.updatedAt || '';
          hmwApplySyncMetaFromResponse(latestJson);
          state.sync.lastServerRaids = hmwClone(serverRaids);

          if (collisions.length > 0) {
            hmwNotifySync(`同じ枠・予定が同時更新されました（${collisions.slice(0, 2).join(' / ')}）。内容を確認してください。`, 'warn');
            renderAll();
            hmwMarkScheduleConflicts(scheduleCollisions, scheduleEditsSnapshot);
            window.hmwSetSyncStatus?.('error', `競合: ${collisions.slice(0, 2).join(' / ')}`);
            return { ok: false, conflict: true, collisions };
          }

          state.sync.inFlight = false;
          return await saveToGAS(normalizedPayload);
        }
      }

      hmwRaidConflictRetryCount = 0;
      hmwSetScheduleEditsStatus(
        scheduleEditsSnapshot,
        'error',
        '競合',
        '最新データとの差分を自動で統合できませんでした'
      );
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
    hmwApplySyncMetaFromResponse(data);
    state.sync.lastServerRaids = hmwClone(state.raids);
    state.sync.lastSyncedAt = Date.now();
    lastSaveTime = Date.now();
    saveLocalBackup();
    hmwCompleteScheduleEdits(scheduleEditsSnapshot);
    if (hmwPendingScheduleEdits.size > 0 && !hmwPendingRaidSave && !hmwRaidSaveTimer) {
      setTimeout(() => hmwScheduleRaidSaveToGAS(0), 400);
    }
    if (hmwPendingScheduleEdits.size > 0) {
      window.hmwSetSyncStatus?.('pending', '保存待ち…');
    } else {
      window.hmwSetSyncStatus?.('synced', '保存完了');
    }

    return data;
  } catch (err) {
    hmwRaidConflictRetryCount = 0;
    console.error('[saveToGAS] failed:', err);
    hmwSetScheduleEditsStatus(scheduleEditsSnapshot, 'error', '失敗', `保存失敗: ${err.message}`);
    window.hmwSetSyncStatus?.('error', `保存失敗: ${err.message}`);
    hmwNotifySync('保存に失敗しました。通信状況を確認するか再試行してください。', 'error');
    return { ok: false, error: err.message };
  } finally {
    state.sync.inFlight = false;
    if (hmwPendingSyncPayload) {
      const nextPayload = hmwPendingSyncPayload;
      hmwPendingSyncPayload = null;
      hmwPendingRaidSave = false;
      if (hmwRaidSaveTimer) {
        clearTimeout(hmwRaidSaveTimer);
        hmwRaidSaveTimer = null;
      }
      window.hmwSetSyncStatus?.('pending', '記入中');
      setTimeout(() => { void saveToGAS(nextPayload); }, 400);
    } else if (hmwPendingRaidSave && !hmwRaidSaveTimer) {
      hmwPendingRaidSave = false;
      setTimeout(() => hmwScheduleRaidSaveToGAS(0), 400);
    } else if (hmwPendingPatchFlush || hmwPendingRaidPatches.length > 0) {
      hmwPendingPatchFlush = false;
      if (!hmwPatchFlushTimer && !hmwPatchInFlight) {
        setTimeout(() => { void hmwFlushRaidPatches(); }, 250);
      }
    }
  }
}

const hmwInputsEditedDuringSync = new WeakSet();
function hmwMarkInputDuringSync(event) {
  const target = event.target;
  if (!target || !['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName) ||
      !target.closest || !target.closest('#rudra')) return;
  if (state.sync && state.sync.inFlight) hmwInputsEditedDuringSync.add(target);
}
function hmwQueueInputEditedDuringSync(event) {
  const target = event.target;
  if (!target || !hmwInputsEditedDuringSync.has(target)) return;
  hmwInputsEditedDuringSync.delete(target);
  void saveToGAS({ section: 'all' });
}
document.addEventListener('input', hmwMarkInputDuringSync, true);
document.addEventListener('change', hmwMarkInputDuringSync, true);
document.addEventListener('input', hmwQueueInputEditedDuringSync);
document.addEventListener('change', hmwQueueInputEditedDuringSync);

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
  if (p !== state.curPage && !confirmMemberCommentLeave()) return;
  if (hmwMatrixPickerCleanup) hmwMatrixPickerCleanup();
  state.curPage = p;
  sessionStorage.setItem('hmw_cur_page', p);
  document.querySelectorAll('.page').forEach(e => e.classList.remove('active'));
  document.querySelectorAll('.m-btn').forEach(e => e.classList.remove('active'));
  document.getElementById('nav-rudra').classList.remove('active');

  const target = document.getElementById(p) || document.getElementById('home');
  target.classList.add('active');
  const btn = document.getElementById('nav-' + p);
  if (btn) btn.classList.add('active');

  document.body.classList.remove('team-aka', 'team-shiro', 'team-niji');
  if (p === 'rudra') {
    document.body.classList.add('team-' + state.curT);
    document.getElementById('head-title').textContent = `レギオン【向日葵】 // ${TEAM_META[state.curT].n}`;
  } else {
    document.getElementById('head-title').textContent = 'レギオン【向日葵】';
  }

  if (!fromPopState) applyHistoryState(p, state.curT, false);
  window.scrollTo(0, 0);
}

function selectTeam(t, fromPopState) {
  if (t !== state.curT && !confirmMemberCommentLeave()) return;
  state.curT = t;
  sessionStorage.setItem('hmw_cur_team', t);
  state.selectedSlotIdx = 0;
  state._editingNoticeScope = '';
  const _selTd = state.raids && state.raids[t];
  const _selRun = _selTd && Array.isArray(_selTd.runs) ? (_selTd.runs[_selTd.curRun] || _selTd.runs[0]) : null;
  if (_selRun && _selRun.weekScope === '今週' && isThisWeekDone(t) && !state._allowDoneThisWeekView[t]) {
    syncRunWeekBucket(_selRun, 'save');
    _selRun.weekScope = '来週';
    setLocalViewWeek(t, _selTd.curRun, '来週');
    syncRunWeekBucket(_selRun, 'load');
  }
  document.body.classList.remove('team-aka', 'team-shiro', 'team-niji');
  document.body.classList.add('team-' + t);
  document.getElementById('head-title').textContent = `レギオン【向日葵】 // ${TEAM_META[t].n}`;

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
  if (rangeEl) rangeEl.textContent = `🔄【${getScopeDisplayName(run.weekScope)}】周期：${days[0].label} 〜 ${days[6].label}`;
  const nextEl = document.getElementById('next-raid-txt');
  if (nextEl) nextEl.textContent = run.done ? `${TEAM_META[state.curT].n}【${run.title}】：🎉 討伐完了！` : `${TEAM_META[state.curT].n}（${getScopeDisplayName(run.weekScope)}）：${run.date}`;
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

  const shortUpd = (s) => { const m = String(s || '').match(/(\d{1,2}\/\d{1,2})/); return m ? m[1] : String(s || '').replace(/\s*JST$/i, ''); };
  const updParts = [];
  if (official.updatedAt) updParts.push(`公式 ${shortUpd(official.updatedAt)}`);
  if (community.updatedAt) updParts.push(`共有 ${shortUpd(community.updatedAt)}`);
  const updatedLabel = updParts.length ? updParts.join(' / ') : '時刻不明';
  const couponHeadLabel = coupons.length === 0 && pendingCount > 0
    ? `クーポン（0件 / 候補${pendingCount}件）`
    : `クーポン（${coupons.length}件）`;
  box.innerHTML = `
    <div class="digest-col"><div class="digest-head">${couponHeadLabel}</div>${couponHtml}</div>
    <div class="digest-col"><div class="digest-head">イベント（${events.length}件）</div>${eventHtml}</div>
    <div class="digest-col"><div class="digest-head">Discord共有（${shared.length}件 / ${updatedLabel}）</div>${sharedHtml}</div>
  `;
}

function renderHomeMyStatus() {
  const box = document.getElementById('home-my-status-slot');
  if (!box) return;
  if (!isDiscordUser()) {
    box.innerHTML = '';
    return;
  }
  const hits = [];
  ['aka', 'shiro', 'niji'].forEach(tKey => {
    const run = getActiveRun(tKey);
    if (!run || !Array.isArray(run.slots)) return;
    const myIdx = run.slots.findIndex(s => s && isMySlot(s));
    if (myIdx === -1) return;
    const days = getCurrentCycleDays(run.weekScope);
    const activeIndices = days.map((d, i) => (!d.isPast ? i : -1)).filter(i => i !== -1);
    const row = (run.schedule && run.schedule[myIdx]) || {};
    const filled = activeIndices.filter(i => Boolean(row[i])).length;
    const tm = TEAM_META[tKey];
    const statusTxt = run.done
      ? '討伐完了'
      : run.decided
        ? `確定: ${run.date}`
        : filled === 0
          ? '今週の予定が未入力です → タップして入力'
          : filled < activeIndices.length
            ? `入力中 (${filled}/${activeIndices.length}日)`
            : '今週の予定入力済み';
    hits.push(`<button type="button" class="hmw-my-home-chip" onclick="showPage('rudra'); selectTeam('${tKey}')">${tm.icon} あなたの${tm.n}：${statusTxt}</button>`);
  });
  box.innerHTML = hits.join(' ');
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

    const thisWeekCleared = isThisWeekDone(tKey);
    const homeDonePill = thisWeekCleared && run.weekScope !== '今週'
      ? `<span class="status-pill pill-done">✅ 今週討伐済</span> `
      : '';
    const ovDoneLine = thisWeekCleared && run.weekScope !== '今週'
      ? `<div class="ov-done-strip">✅ 今週は討伐完了済み</div>`
      : '';

    tickerHtml += `<span class="ticker-chip" onclick="showPage('rudra'); selectTeam('${tKey}')"><span>${tm.icon}${tm.n}</span><span class="status-pill ${stateCls}">${run.done ? '討伐済' : run.decided ? '決定' : '未定'}</span><span style="color:var(--sub); font-size:0.75rem;">${bestHint}</span></span>`;
    homeHtml += `<div class="home-sum-card" data-team="${tKey}" onclick="showPage('rudra'); selectTeam('${tKey}')"><div class="flex-between mb-6"><strong>${tm.icon} ${tm.n}</strong><span class="status-pill ${scopeCls} ${getScopeColorClass(run.weekScope)}">${getScopeBadgeLabel(run.weekScope)}</span></div><div class="mb-6">${homeDonePill}<span class="status-pill ${stateCls}">${stateTxt}</span></div><div style="font-size:0.8rem; font-weight:700;">${run.decided ? `📅 確定：${run.date}` : `⏳ ${shortDate}`}</div></div>`;
    ovHtml += `<div class="ov-card ${tKey === state.curT ? 'selected' : ''}" data-team="${tKey}" onclick="selectTeam('${tKey}')"><div class="ov-top"><span>${tm.icon} ${tm.n}</span><div><span class="status-pill ${scopeCls} ${getScopeColorClass(run.weekScope)}">表示中:${getScopeDisplayName(run.weekScope)}</span> <span class="status-pill ${stateCls}">${run.done ? '討伐済' : run.decided ? '決定' : '未定'}</span></div></div>${ovDoneLine}<div class="ov-date">📅 ${run.decided ? '確定' : '予想'}：${run.date}</div><div class="ov-status">${run.done ? '🎉 討伐完了！' : bestIdx === -1 ? '⚪ 予定入力待ち' : `🔥 最多 ${days[bestIdx].label} (${maxCnt}/10名)`}</div></div>`;
  });

  if (tickerEl) tickerEl.innerHTML = tickerHtml;
  if (homeEl) homeEl.innerHTML = homeHtml;
  if (ovEl) ovEl.innerHTML = ovHtml;
  renderHomeMyStatus();
  renderHomeNoticesStrip();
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
    if (gsCnt > 0) parts.push(`平均IL ${Math.round(gsSum / gsCnt).toLocaleString()}`);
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

const RAID_DAY_DIFFICULTIES = [
  { value: '簡単', legacy: 'イージー' },
  { value: '普通', legacy: 'ノーマル' },
  { value: '難しい', legacy: 'ハード' }
];

function normalizeRaidDayDifficulty(value) {
  const text = String(value || '').trim();
  const match = RAID_DAY_DIFFICULTIES.find(option => option.value === text || option.legacy === text);
  return match ? match.value : '';
}

function ensureRaidDayDifficulties(run) {
  if (!Array.isArray(run.dayDiffs)) run.dayDiffs = Array(7).fill('');
  while (run.dayDiffs.length < 7) run.dayDiffs.push('');
  for (let idx = 0; idx < 7; idx++) {
    run.dayDiffs[idx] = normalizeRaidDayDifficulty(run.dayDiffs[idx]);
  }
  return run.dayDiffs;
}

function setRaidDayDifficulty(selectedDayIdx, rawDifficulty) {
  const run = getActiveRun(state.curT);
  const td = state.raids[state.curT];
  const days = getCurrentCycleDays(run.weekScope);
  const dayDiffs = ensureRaidDayDifficulties(run);
  const dIdx = Number(selectedDayIdx);
  const isReset = String(rawDifficulty || '') === '';
  const difficulty = isReset ? '' : normalizeRaidDayDifficulty(rawDifficulty);
  if ((!isReset && !difficulty) || dIdx < 0 || dIdx >= dayDiffs.length) return;
  if (!requireDiscordLogin('日程ごとの難易度変更')) {
    renderRaidBoard();
    if (typeof window.hmwRunUxEnhancements === 'function') window.hmwRunUxEnhancements();
    return;
  }

  const previousDifficulty = dayDiffs[dIdx] || '';
  if (previousDifficulty === difficulty) return;

  const previousDate = run.date;
  const previousDecided = Boolean(run.decided);
  const selectedDay = days[dIdx];
  const isDecidedTarget = Boolean(
    run.decided && selectedDay && String(run.date || '').startsWith(selectedDay.label)
  );

  // 確定済みの日の難易度を未設定に戻すときは確認して確定も解除
  if (isReset && isDecidedTarget) {
    if (!confirm(`${selectedDay.label} は開催確定済みです。\n難易度を「未設定」に戻すと開催確定も解除されます。よろしいですか？`)) {
      renderRaidBoard();
      if (typeof window.hmwRunUxEnhancements === 'function') window.hmwRunUxEnhancements();
      return;
    }
    run.decided = false;
    run.date = '未定（下の1週間予定一覧から決定）';
    window.hmwClearConfirmReaction?.();
  } else if (!isReset && isDecidedTarget) {
    const dateWithoutDifficulty = String(run.date).replace(/【[^】]*】\s*$/, '').trim();
    run.date = `${dateWithoutDifficulty}【${difficulty}】`;
  }

  dayDiffs[dIdx] = difficulty;
  run.dayDiffs = dayDiffs.slice();

  syncRunWeekBucket(run, 'save');
  saveLocalBackup();
  updateClock();
  renderRaidBoard();
  if (typeof window.hmwRunUxEnhancements === 'function') window.hmwRunUxEnhancements();

  hmwEnqueueRaidPatch({
    op: 'setDayDiff',
    teamKey: state.curT,
    runIdx: td.curRun,
    weekScope: run.weekScope,
    dayIdx: dIdx,
    baseValue: previousDifficulty,
    value: difficulty
  });
  if (isDecidedTarget) {
    hmwEnqueueRaidPatch({
      op: 'setDecision',
      teamKey: state.curT,
      runIdx: td.curRun,
      weekScope: run.weekScope,
      expectedDate: previousDate,
      expectedDecided: previousDecided,
      decided: run.decided,
      done: run.done,
      date: run.date
    });
  }
  void hmwFlushRaidPatches();
  showToast(isReset ? `↩ ${selectedDay?.label || ''}の難易度を未設定に戻しました` : `🎯 ${selectedDay?.label || ''}の難易度を「${difficulty}」に設定しました`);
}

function renderRaidDayDifficultySelector() {
  // 上部の「対象日・難易度」バーは廃止（表の各曜日列に統合済み）
  document.querySelectorAll('.hmw-day-difficulty-controls').forEach(el => el.remove());
}

function syncScheduleStatusBand(run) {
  const dateDisplay = document.getElementById('raid-datetime-display');
  if (!dateDisplay || !run) return;
  // ※ unentered-members-bar と区別するため dateDisplay の親から取得する
  const bar = dateDisplay.closest('.schedule-bar');
  if (!bar) return;

  bar.classList.add('hmw-status-band');
  bar.classList.remove('is-state-pending', 'is-state-decided', 'is-state-done');

  const isDone = Boolean(run.done);
  const isDecided = Boolean(run.decided && !isDone);
  bar.classList.add(isDone ? 'is-state-done' : isDecided ? 'is-state-decided' : 'is-state-pending');

  // 状態帯を予定表（.matrix-scroll）のすぐ上に移動して1枚のボードに繋げる
  const matrixScroll = document.querySelector('#rudra .matrix-scroll');
  if (matrixScroll && matrixScroll.parentNode && bar.nextElementSibling !== matrixScroll) {
    matrixScroll.parentNode.insertBefore(bar, matrixScroll);
  }

  // 左側：状態ピル＋日時をスッキリ整形
  const infoWrap = dateDisplay.parentElement;
  if (infoWrap) {
    infoWrap.classList.add('hmw-sb-info');
    const noteEl = infoWrap.querySelector('.mini-note');
    if (noteEl) {
      noteEl.classList.add('hmw-sb-pill');
      noteEl.textContent = isDone ? '🎉 討伐完了' : isDecided ? '✅ 開催確定' : '⏳ 日程未定';
    }
  }
  const rawDate = String(run.date || '').trim();
  dateDisplay.textContent = (!isDecided && !isDone && (!rawDate || rawDate.startsWith('未定')))
    ? '下の表の「確定する」から決定'
    : rawDate;

  // 右側：ボタン群を統一＆「確定を取り消す」も同じ列に合流させる
  const btnRow = bar.querySelector('.btn-row');
  if (btnRow) {
    btnRow.classList.add('hmw-sb-actions');
    const cancelBtn = document.getElementById('hmw-cancel-confirm-btn');
    if (cancelBtn) {
      cancelBtn.classList.add('hmw-sb-btn', 'hmw-sb-cancel');
      if (cancelBtn.parentElement !== btnRow) {
        const completeBtn = document.getElementById('complete-toggle-btn');
        btnRow.insertBefore(cancelBtn, completeBtn || null);
      }
      cancelBtn.hidden = !(isDecided && isDiscordUser());
    }
    const recruitBtn = document.getElementById('copy-recruit-btn');
    if (recruitBtn) {
      recruitBtn.classList.add('hmw-sb-btn', 'hmw-sb-recruit');
      recruitBtn.textContent = '📋 募集文コピー';
    }
    const decidedBtn = document.getElementById('copy-decided-btn');
    if (decidedBtn) {
      decidedBtn.classList.add('hmw-sb-btn', 'hmw-sb-decided');
      decidedBtn.textContent = '📢 告知コピー';
    }
    const completeBtn = document.getElementById('complete-toggle-btn');
    if (completeBtn) {
      completeBtn.classList.add('hmw-sb-btn', 'hmw-sb-complete');
      completeBtn.textContent = isDone ? '↩ 完了を戻す' : '🎉 討伐完了';
      completeBtn.hidden = isDone || !canManageTeamFeature(state.curT);
    }
  }
}

// === 5. ルドラ編成ボード・1週間マトリクス・予定入力 ===
function toggleSlotTicket(slotIdx) {
  const r = getActiveRun(state.curT);
  const td = state.raids[state.curT];
  const idx = Number(slotIdx);
  if (!r || !guardScheduleSlotEdit(r, idx, '報酬券の切替')) return;
  if (!r.tickets) r.tickets = {};
  r.tickets[idx] = !r.tickets[idx];
  syncRunWeekBucket(r, 'save');
  renderRaidBoard();
  hmwEnqueueRaidPatch({
    op: 'setTicket',
    teamKey: state.curT,
    runIdx: td ? td.curRun : 0,
    weekScope: r.weekScope,
    slotIdx: idx,
    value: Boolean(r.tickets[idx])
  });
  void hmwFlushRaidPatches();
}

function renderRaidBoard() {
  const tm = TEAM_META[state.curT];
  const run = getActiveRun(state.curT);
  const td = state.raids[state.curT];
  const days = getCurrentCycleDays(run.weekScope);
  const counts = getDayCounts(state.curT, run);
  const dayDiffs = ensureRaidDayDifficulties(run);

  document.getElementById('board-kicker').textContent = `${tm.icon} ${tm.kicker}`;
  const boardTitleEl = document.getElementById('board-title');
  if (boardTitleEl) {
    boardTitleEl.textContent = `${tm.icon} ${tm.n} ルドラ週間編成ボード${run.title === '第1回' ? '' : `【${run.title}】`}`;
    boardTitleEl.dataset.team = state.curT;
  }
  document.getElementById('raid-datetime-display').textContent = run.date;
  renderRaidDayDifficultySelector(run, td, days, dayDiffs);

  const boardScopeCls = getScopeColorClass(run.weekScope);
  const rudraSec = document.getElementById('rudra');
  if (rudraSec) {
    rudraSec.dataset.wscope = run.weekScope;
    rudraSec.dataset.weekDone = run.done ? '1' : '0';
  }

  const wBadge = document.getElementById('board-week-badge');
  wBadge.className = `status-pill ${getScopeBadgeClass(run.weekScope)} ${boardScopeCls}`;
  wBadge.textContent = `${getScopeBadgeLabel(run.weekScope)}（${days[0].label.split('(')[0]}〜${days[6].label.split('(')[0]}）`;

  const sBadge = document.getElementById('board-state-badge');
  sBadge.className = `status-pill ${run.done ? 'pill-done' : run.decided ? 'pill-decided' : 'pill-pending'}`;
  sBadge.textContent = run.done ? '✅ 討伐済み' : run.decided ? '✅ 開催確定' : '⏳ 未討伐・調整中';
  let cancelConfirmBtn = document.getElementById('hmw-cancel-confirm-btn');
  if (!cancelConfirmBtn) {
    cancelConfirmBtn = document.createElement('button');
    cancelConfirmBtn.type = 'button';
    cancelConfirmBtn.id = 'hmw-cancel-confirm-btn';
    cancelConfirmBtn.className = 'btn-glass';
    cancelConfirmBtn.textContent = '確定を取り消す';
    cancelConfirmBtn.title = '開催確定を解除します';
    cancelConfirmBtn.onclick = cancelConfirmedRaid;
    sBadge.insertAdjacentElement('afterend', cancelConfirmBtn);
  }
  cancelConfirmBtn.hidden = !(run.decided && !run.done && isDiscordUser());

  document.getElementById('board-diff-badge').style.display = 'none';

  document.querySelectorAll('.week-scope-btn').forEach(b => {
    const scope = b.dataset.wscope;
    const rangeDays = getCurrentCycleDays(scope);
    const label = getScopeDisplayName(scope);
    const doneMark = isScopeDone(run, scope) ? ' ✅討伐済' : '';
    b.textContent = `${label}（${rangeDays[0].label.split('(')[0]}〜${rangeDays[6].label.split('(')[0]}）${doneMark}`;
    b.classList.toggle('active', run.weekScope === scope);
    if (scope === '今週') b.hidden = isThisWeekDone(state.curT);
  });
  const _hideThisWeek = isThisWeekDone(state.curT);
  document.querySelectorAll('[data-scope-badge="今週"]').forEach(el => { el.hidden = _hideThisWeek; });
  const _viewDoneBtn = document.getElementById('view-done-thisweek-btn');
  if (_viewDoneBtn) {
    _viewDoneBtn.hidden = !_hideThisWeek;
    _viewDoneBtn.textContent = run.weekScope === '今週' ? '↩ 来週の予定へ戻る' : '✅ 討伐済みの今週を見る';
  }
  const _lockBanner = document.getElementById('rudra-done-lock-banner');
  if (_lockBanner) {
    _lockBanner.hidden = false;
    _lockBanner.className = `hmw-done-lock-banner ${run.done ? 'is-week-done' : boardScopeCls}`;
    const rangeText = `${days[0].label}〜${days[6].label}`;
    const stateLabel = run.done
      ? '✅ 討伐済み（編集ロック・閲覧専用）'
      : run.decided
        ? '📌 開催確定（未討伐）'
        : '⏳ 未討伐・日程調整中';
    const thisWeekClearedNote = (!run.done && _hideThisWeek && run.weekScope !== '今週')
      ? `<button type="button" class="hmw-week-done-chip" onclick="document.getElementById('view-done-thisweek-btn')?.click()">✅ 今週は討伐済み（見る）</button>`
      : '';
    const undoBtn = (run.done && canManageTeamFeature(state.curT))
      ? `<button type="button" class="btn-glass hmw-undo-done-btn" onclick="toggleTeamWeekDone(state.curT)">↩ 完了を取り消す</button>`
      : '';
    _lockBanner.innerHTML = `<div class="hmw-awb-left">
      <span class="hmw-awb-scope ${boardScopeCls}">${getScopeBadgeLabel(run.weekScope)}</span>
      <span class="hmw-awb-range">${rangeText}</span>
      <span class="hmw-awb-state ${run.done ? 'is-done' : run.decided ? 'is-decided' : 'is-pending'}">${stateLabel}</span>
    </div><div class="hmw-awb-right">${thisWeekClearedNote}${undoBtn}</div>`;
  }
  document.querySelector('#rudra .matrix-scroll')?.classList.toggle('is-week-locked', Boolean(run.done));
  document.getElementById('set-decided-btn')?.classList.toggle('active', !!run.decided);
  document.getElementById('set-pending-btn')?.classList.toggle('active', !run.decided);
  document.querySelectorAll('.diff-btn').forEach(button => {
    button.style.display = 'none';
    button.classList.remove('active');
  });

  const resetWeekBtn = document.getElementById('reset-week-btn');
  if (resetWeekBtn) {
    if (!document.getElementById('reset-schedule-only-btn')) {
      const keepBtn = document.createElement('button');
      keepBtn.type = 'button';
      keepBtn.id = 'reset-schedule-only-btn';
      keepBtn.className = 'btn btn-sm';
      keepBtn.style.marginRight = '6px';
      keepBtn.textContent = '🧹 PT配置を残して予定だけリセット';
      keepBtn.onclick = resetScheduleOnly;
      resetWeekBtn.parentNode.insertBefore(keepBtn, resetWeekBtn);
    }
    let promoteBtn = document.getElementById('promote-nextweek-btn');
    if (!promoteBtn) {
      promoteBtn = document.createElement('button');
      promoteBtn.type = 'button';
      promoteBtn.id = 'promote-nextweek-btn';
      promoteBtn.className = 'btn btn-sm';
      promoteBtn.style.marginRight = '6px';
      promoteBtn.textContent = '⏫ 来週の予定を今週へ繰り上げ';
      promoteBtn.onclick = promoteNextWeekToThisWeek;
      resetWeekBtn.parentNode.insertBefore(promoteBtn, resetWeekBtn);
    }
    promoteBtn.style.display = run.weekScope === '来週' ? 'inline-block' : 'none';
  }

  const runTabs = document.getElementById('run-tabs');
  runTabs.style.display = td.runs.length > 1 ? '' : 'none';
  runTabs.innerHTML = td.runs.map((r, i) =>
    `<button type="button" class="run-tab-btn ${i === td.curRun ? 'active' : ''}" onclick="switchRunTab(${i})">${r.done ? '✅' : '⚔️'} ${formatRunTabTitle(r.title, i)}</button>`
  ).join('');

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
  if (baseInputsEl) baseInputsEl.innerHTML = `<div><strong>🛡️ 第1PT（5名）</strong>${pt1Role}${pt1}</div><div><strong>⚔️ 第2PT（5名）</strong>${pt2Role}${pt2}</div>`;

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
  const memberPaletteEl = document.getElementById('member-palette');
  if (memberPaletteEl) memberPaletteEl.innerHTML = `<strong>🌻 登録メンバーからワンタップ配置</strong><div class="palette-grid">${
    allPool.map(p => `<button type="button" class="pal-btn" onclick="assignSlot('${p.raw}')">${p.html}</button>`).join('')
  }</div>`;

  const matrixHeadEl = document.getElementById('matrix-head');
  const matrixTable = matrixHeadEl ? matrixHeadEl.closest('table') : null;
  if (matrixTable && matrixTable.parentNode) {
    let unenteredBar = document.getElementById('unentered-members-bar');
    if (!unenteredBar) {
      unenteredBar = document.createElement('div');
      unenteredBar.id = 'unentered-members-bar';
      unenteredBar.className = 'schedule-bar mb-8';
      unenteredBar.style.fontSize = '0.82rem';
      matrixTable.parentNode.parentNode.insertBefore(unenteredBar, matrixTable.parentNode);
    }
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
  const headDoneHtml = run.done ? ` <span class="hmw-matrix-done-pill">✅討伐済</span>` : '';
  document.getElementById('matrix-head').innerHTML = `<tr><th class="sticky-col"><div class="hmw-matrix-head-top"><span class="hmw-matrix-scope-pill ${boardScopeCls}">${getScopeBadgeLabel(run.weekScope)}</span>${headDoneHtml}</div><small class="hmw-matrix-range">${days[0].label.split('(')[0]}〜${days[6].label.split('(')[0]} / 2PT編成</small></th>${
    days.map((d, i) => {
      if (d.isPast) return `<th class="past-col">${d.label}<br><small>終了</small></th>`;
      const isFull = counts[i] >= 10;
      const fullStyle = isFull ? 'background:rgba(250,204,21,0.32);border:2px solid #eab308;' : '';
      const diffVal = normalizeRaidDayDifficulty(dayDiffs[i]);
      const diffBadgeCls = diffVal === '簡単' ? 'is-easy' : diffVal === '普通' ? 'is-normal' : diffVal === '難しい' ? 'is-hard' : '';
      const diffBadgeHtml = diffVal ? `<br><span class="hmw-head-diff-pill ${diffBadgeCls}">${diffVal}</span>` : '';
      return `<th class="${maxCnt > 0 && counts[i] === maxCnt ? 'best-day-col' : ''} ${d.isToday ? 'today-col' : ''}" style="${fullStyle}">${d.label}${d.isToday ? '<br><span class="hmw-today-pill">📍TODAY</span>' : ''}${isFull ? '<br><small style="color:#eab308;">👑10名達成</small>' : ''}${diffBadgeHtml}</th>`;
    }).join('')
  }</tr>`;

  let rows = '';
  run.slots.forEach((name, idx) => {
    if (idx === 0) rows += `<tr><td colspan="8" style="background:var(--acc-soft); color:var(--acc); font-weight:800; text-align:left; padding:5px 10px;">🛡️ 第1パーティ（PT1・5名）${pt1Role}</td></tr>`;
    if (idx === 5) rows += `<tr><td colspan="8" style="background:var(--acc-soft); color:var(--acc); font-weight:800; text-align:left; padding:5px 10px;">⚔️ 第2パーティ（PT2・5名）${pt2Role}</td></tr>`;
    const isMine = isMySlot(name);
    const dispHtml = name ? formatSlotWithJobColor(name) : `空き枠${idx + 1}`;
    const selfBadge = isMine ? `<span class="my-self-tag">自分</span>` : '';
    const _vcVal = getSlotVcStatus(run, idx);
    const vcBadge = _vcVal ? `<span class="hmw-vc-tag ${_vcVal === 'vc-none' ? 'is-none' : 'is-listen'}">${_vcVal === 'vc-none' ? '🔇VCなし' : '🎧聞き専'}</span>` : '';
    const tk = run.tickets && run.tickets[idx] ? `<span class="ticket-mini">🎟️券</span>` : '';
    const isEmpty = !name;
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
        d.isToday ? 'today-col is-today-day' : '',
        isBestCol ? 'best-day-col' : ''
      ].filter(Boolean).join(' ');
      const canPick = !d.isPast && canEditScheduleSlot(run, idx);
      const cellHint = d.isPast
        ? `${d.label}｜終了済（変更不可）`
        : isEmpty
          ? '空き枠｜クリックでメンバー・助っ人を追加'
          : canPick
            ? `${d.label}｜クリックで参加時間を選択（一括可）`
            : `${d.label}｜自分の枠のみ変更できます`;
      const clickAttr = canPick
        ? ` onclick="event.stopPropagation(); openMatrixCellPicker(this, ${idx}, ${dIdx});" style="cursor:pointer;" data-hmw-hint="${cellHint}"`
        : ` data-hmw-hint="${cellHint}"`;
      const syncAttrs = ` data-hmw-sync-team="${state.curT}" data-hmw-sync-run="${td.curRun}" data-hmw-sync-slot="${idx}" data-hmw-sync-day="${dIdx}"`;
      const cellLabel = (isEmpty && !val) ? '—' : f.label;
      return `<td class="${tdClasses}"${d.isPast ? ' data-past="true"' : ''}${clickAttr}${syncAttrs}><span class="cell-badge ${f.cls}">${cellLabel}</span>${conflictHtml}</td>`;
    }).join('');
    const ptIndex = idx < 5 ? 0 : 1;
    const clsList = [];
    if (isEmpty) clsList.push('rudra-slot-empty');
    if (isMine) clsList.push('my-highlight-row');
    if (rowHasConflict) clsList.push('hmw-conflict-row');
    const rowClassAttr = clsList.length ? ` class="${clsList.join(' ')}"` : '';
    const emptyAttr = isEmpty ? ' data-rudra-empty-slot="1" data-hmw-hint="空き枠｜クリックでメンバー・助っ人を追加"' : '';
    const slotDataAttrs = ` data-group="${state.curT}" data-run-index="${td.curRun}" data-pt-index="${ptIndex}" data-slot-index="${idx}"`;
    rows += `<tr${rowClassAttr}${emptyAttr}${slotDataAttrs}><td class="sticky-col"><strong>${idx === 0 ? '👑' : ''}${dispHtml}</strong>${selfBadge}${vcBadge}${tk}${rowHasConflict ? ' <span style="color:#fb7185;font-size:0.7rem;font-weight:800;">⚠要確認</span>' : ''}</td>${cells}</tr>`;
  });

  (run.spots || []).forEach((sp, sIdx) => {
    const cells = days.map(d => d.isPast ? `<td class="past-col"><span class="cell-badge cell-none">終了</span></td>` : `<td><span class="cell-badge cell-ok">〇助っ人</span></td>`).join('');
    rows += `<tr><td class="sticky-col"><span class="srv-badge">${sp.server || '助っ人'}</span><strong>${sp.name}</strong>${formatJobBadge(sp.role || '自由')}<button type="button" class="del-btn" onclick="removeSpot(${sIdx})">削除</button></td>${cells}</tr>`;
  });
  document.getElementById('matrix-body').innerHTML = rows;
  const matrixBodyEl = document.getElementById('matrix-body');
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
  document.getElementById('matrix-foot').innerHTML = `<tr><th class="sticky-col">合計人数 / 最多時間 / 決定</th>${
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
      let bestT = '', topN = 0, tieCount = 0;
      Object.keys(freqSets).forEach(t => {
        const cnt = freqSets[t].size;
        if (cnt > topN) { topN = cnt; bestT = t; tieCount = 1; }
        else if (cnt === topN && cnt > 0) { tieCount++; }
      });
      const tieMark = tieCount > 1 ? ' ほか' : '';
      const timeHint = bestT ? `<br><small style="color:var(--acc);font-weight:800;">⏰${bestT}(${topN + spotLen}名)${tieMark}</small>` : '';
      const isFull = counts[i] >= 10;
      const cellBg = isFull ? 'background:rgba(250,204,21,0.22);' : '';
      return `<td class="${d.isToday ? 'today-col is-today-day' : ''}" style="${cellBg}"><strong>${isFull ? '👑' : ''}${counts[i]}/10名</strong>${timeHint}<br><button type="button" class="decide-day-btn is-ready" onclick="decideDay(${i})" title="開始時間と難易度を選んで確定">👑 確定する</button></td>`;
    }).join('')
  }</tr>`;

  const voterSel = document.getElementById('voter-select');
  const myCardsBoxEl = document.getElementById('my-week-cards');
  if (voterSel && myCardsBoxEl) {
  const prevVal = voterSel.value;
  voterSel.innerHTML = run.slots.map((n, i) => `<option value="${i}">[${i < 5 ? '第1PT' : '第2PT'}] ${n || `空き枠${i + 1}`}${isMySlot(n) ? ' ★自分' : ''}</option>`).join('');
  if (prevVal !== '' && voterSel.dataset.userPicked === '1') {
    voterSel.value = prevVal;
  } else {
    const autoIdx = run.slots.findIndex(n => isMySlot(n));
    voterSel.value = autoIdx !== -1 ? String(autoIdx) : (prevVal || '0');
  }
  const mIdx = voterSel.value;
  voterSel.dataset.currentValue = mIdx;
  document.getElementById('my-ticket-btn')?.classList.toggle('has-ticket', !!(run.tickets && run.tickets[mIdx]));

  const myCardsBox = document.getElementById('my-week-cards');
  const activeSlotLabel = run.slots[Number(mIdx)] || `空き枠${Number(mIdx) + 1}`;
  const activePtLabel = Number(mIdx) < 5 ? '第1PT' : '第2PT';
  const activeSelfTag = isMySlot(run.slots[Number(mIdx)]) ? '・自分' : '';
  let editorBanner = document.getElementById('hmw-active-editor-banner');
  if (!editorBanner && myCardsBox && myCardsBox.parentNode) {
    editorBanner = document.createElement('div');
    editorBanner.id = 'hmw-active-editor-banner';
    editorBanner.style.cssText = 'margin-bottom:6px;padding:6px 10px;border-radius:8px;background:rgba(56,189,248,0.14);border:1px solid rgba(56,189,248,0.4);font-size:0.78rem;font-weight:800;color:#e0f2fe;';
    myCardsBox.parentNode.insertBefore(editorBanner, myCardsBox);
  }
  if (editorBanner) {
    editorBanner.textContent = `✏️ いま編集中：${activeSlotLabel}（${activePtLabel}${activeSelfTag}）`;
  }

  let bulkBar = document.getElementById('my-bulk-bar');
  if (!bulkBar && myCardsBox) {
    bulkBar = document.createElement('div');
    bulkBar.id = 'my-bulk-bar';
    bulkBar.className = 'mb-8';
    myCardsBox.parentNode.insertBefore(bulkBar, myCardsBox);
  }
  if (bulkBar) {
    const bulkOpts = DAY_CHOICES.map(c => `<option value="${c.val}">${c.label}</option>`).join('');
    bulkBar.innerHTML = `<div class="btn-row mb-6">
        <span style="font-size:0.78rem; font-weight:800; color:var(--acc);">⚡ 残り全日程に一括反映：</span>
        <select id="bulk-choice-select" style="width:auto; padding:4px 8px; font-size:0.78rem;">${bulkOpts}</select>
        <button type="button" class="btn btn-sm" onclick="applyBulkSchedule()">残り日程に一括入力</button>
      </div>`;
  }

  const canEditCurSlot = canEditScheduleSlot(run, Number(mIdx));
  if (editorBanner) {
    const suffix = canEditCurSlot ? '' : '【🔒閲覧のみ：自分以外の枠】';
    editorBanner.textContent = `✏️ いま編集中：${activeSlotLabel}（${activePtLabel}${activeSelfTag}）${suffix}`;
  }

  myCardsBox.innerHTML = days.map((d, dIdx) => {
    if (d.isPast) return `<div class="my-day-card past-card"><div class="my-day-title">${d.label}</div><select class="my-time-select" disabled><option>🔒 終了</option></select></div>`;
    const curV = (run.schedule[mIdx] && run.schedule[mIdx][dIdx]) || '';
    const opts = DAY_CHOICES.map(c => `<option value="${c.val}" ${c.val === curV ? 'selected' : ''}>${c.label}</option>`).join('');
    return `<div class="my-day-card"><div class="my-day-title">${d.label}</div><select class="my-time-select" ${canEditCurSlot ? '' : 'disabled'} onchange="setMyDay(${mIdx},${dIdx},this.value)">${opts}</select></div>`;
  }).join('');

  }

  renderWeekScopeHint(state.curT);
  renderWeekScopeBadges(state.curT);
  syncScheduleStatusBand(run);
  renderRudraNoticeBoxes();
}

function resetScheduleOnly() {
  if (!requireDiscordLogin('予定リセット')) return;
  const run = getActiveRun(state.curT);
  const td = state.raids[state.curT];
  if (!confirm(`${TEAM_META[state.curT].n}（${run.weekScope}）の2PTメンバー配置はそのまま残し、〇△×予定・一言メモ・決定日時・討伐完了状態だけをリセットしますか？`)) return;
  run.schedule = {};
  run.memos = {};
  run.tickets = {};
  run.dayDiffs = Array(7).fill('');
  run.decided = false;
  run.done = false;
  run.date = '未定（下の1週間予定一覧から決定）';
  syncRunWeekBucket(run, 'save');
  hmwEnqueueRaidPatch({
    op: 'resetSchedule',
    teamKey: state.curT,
    runIdx: td ? td.curRun : 0,
    weekScope: run.weekScope
  });
  void hmwFlushRaidPatches();
  updateClock();
  showToast('🧹 PT配置を残して予定・メモをリセットしました！');
}

function promoteNextWeekToThisWeek() {
  if (!requireDiscordLogin('来週予定の繰り上げ')) return;
  const run = getActiveRun(state.curT);
  const td = state.raids[state.curT];
  if (run.weekScope !== '来週') return;
  if (!confirm(`${TEAM_META[state.curT].n}の「来週」として登録されている予定・編成を「今週」へ繰り上げますか？`)) return;
  syncRunWeekBucket(run, 'save');
  const nextBucket = cloneBucketData(ensureRunWeekBucket(run, '来週'));
  ensureRunWeekBucket(run, '今週');
  run.weekBuckets['今週'] = nextBucket;
  run.weekScope = '今週';
  setLocalViewWeek(state.curT, state.raids[state.curT].curRun, '今週');
  syncRunWeekBucket(run, 'load');
  hmwEnqueueRaidPatch({
    op: 'promoteNextWeek',
    teamKey: state.curT,
    runIdx: td ? td.curRun : 0
  });
  void hmwFlushRaidPatches();
  updateClock();
  showToast(`⏫ ${TEAM_META[state.curT].n}の来週予定を「今週」へ繰り上げました！`);
}

function applyBulkSchedule() {
  const bulkSel = document.getElementById('bulk-choice-select');
  const voterSel = document.getElementById('voter-select');
  if (!bulkSel || !voterSel) return;
  const val = bulkSel.value;
  const mIdx = voterSel.value;
  const run = getActiveRun(state.curT);
  const td = state.raids[state.curT];
  const runIdx = td ? td.curRun : 0;
  if (!guardScheduleSlotEdit(run, mIdx, '一括入力')) return;
  const days = getCurrentCycleDays(run.weekScope);
  const mySlotStr = run.slots[mIdx] || '';

  if (val && val.startsWith('〇') && mySlotStr) {
    for (let dIdx = 0; dIdx < 7; dIdx++) {
      if (days[dIdx].isPast) continue;
      const overlap = findCrossTeamOverlap(state.curT, run, Number(mIdx), dIdx, val);
      if (overlap) {
        alert(`⚠️ ダブルブッキング防止：\n${days[dIdx].label} の重複する時間（${overlap.val}）にすでに【${overlap.teamName}】（${overlap.slotName}）で「〇」が入っています。\n一括入力を中止しました。`);
        return;
      }
    }
  }

  if (!run.schedule[mIdx]) run.schedule[mIdx] = {};
  let updatedCount = 0;
  const queuedDayIndices = [];
  days.forEach((d, dIdx) => {
    if (!d.isPast) {
      const prevVal = run.schedule[mIdx][dIdx] || '';
      run.schedule[mIdx][dIdx] = val;
      hmwEnqueueRaidPatch({
        op: 'setSchedule',
        teamKey: state.curT,
        runIdx: runIdx,
        weekScope: run.weekScope,
        slotIdx: Number(mIdx),
        dayIdx: dIdx,
        baseValue: prevVal,
        value: val
      });
      queuedDayIndices.push(dIdx);
      updatedCount++;
    }
  });
  syncRunWeekBucket(run, 'save');
  renderRaidBoard();
  if (typeof window.hmwRunUxEnhancements === 'function') window.hmwRunUxEnhancements();
  queuedDayIndices.forEach(dIdx => hmwQueueScheduleCellSync(state.curT, runIdx, mIdx, dIdx));
  hmwScheduleRaidPatchFlush(600);
  showToast(`⚡ 残り${updatedCount}日分の予定を「${val || '入力待ち'}」に一括反映しました！`);
}

// === 6. 編成操作・重複防止・リニューアル名簿・管理者設定 ===
function selectPtSlot(idx) {
  state.selectedSlotIdx = idx;
  renderRaidBoard();
}

function selectPtSlotOnly(idx) {
  state.selectedSlotIdx = idx;
  document.querySelectorAll('.pt-slot-row').forEach((el, i) => {
    el.classList.toggle('active-slot', i === idx);
  });
}

function updatePtSlotText(idx, val) {
  if (!isDiscordUser()) return;
  const run = getActiveRun(state.curT);
  run.slots[idx] = val;
  saveLocalBackup();
}

async function clearPtSlot(idx) {
  if (!requireDiscordLogin('PT枠のクリア')) return false;
  const run = getActiveRun(state.curT);
  const td = state.raids[state.curT];
  const runIdx = td ? td.curRun : 0;
  if (!run || !Array.isArray(run.slots)) return false;
  if (run.done) { showToast('🔒 討伐完了した週は枠を変更できません'); return false; }
  const targetName = run.slots[idx] || '';
  if (!targetName) return false;
  if (!isAdminUser() && !isMySlot(targetName)) {
    showToast('⚠️ 他のメンバーの枠は解除できません（管理者または自分の枠のみ操作可）');
    return false;
  }
  if (!confirm(`枠${idx + 1}（${targetName}）を空き枠に戻しますか？`)) return false;

  run.slots[idx] = '';
  if (run.schedule && run.schedule[idx]) delete run.schedule[idx];
  if (run.memos && run.memos[idx]) delete run.memos[idx];
  if (run.tickets && run.tickets[idx]) delete run.tickets[idx];
  if (run.weekBuckets && typeof run.weekBuckets === 'object') {
    Object.keys(run.weekBuckets).forEach(sc => {
      const b = run.weekBuckets[sc];
      if (b && b.schedule) delete b.schedule[idx];
      if (b && b.tickets) delete b.tickets[idx];
    });
  }
  for (let i = hmwPendingRaidPatches.length - 1; i >= 0; i--) {
    const p = hmwPendingRaidPatches[i];
    if (p.teamKey === state.curT && Number(p.runIdx) === Number(runIdx) && Number(p.slotIdx) === Number(idx) && p.op !== 'setSlot') {
      hmwPendingRaidPatches.splice(i, 1);
    }
  }
  Array.from(hmwPendingScheduleEdits.values()).forEach(edit => {
    if (edit.tKey === state.curT && Number(edit.rIdx) === Number(runIdx) && Number(edit.sIdx) === Number(idx)) {
      hmwPendingScheduleEdits.delete(hmwScheduleCellKey(edit));
    }
  });
  state.selectedSlotIdx = idx;
  saveLocalBackup();
  renderAll();
  try {
    hmwEnqueueRaidPatch({
      op: 'setSlot',
      teamKey: state.curT,
      runIdx: runIdx,
      slotIdx: Number(idx),
      expectedPrev: targetName,
      value: '',
      clearSlotData: true
    });
    const result = await hmwFlushRaidPatches();
    if (result && result.cancelledConflict) return false;
    if (result && result.skipped) {
      showToast(`⏳ 「${targetName}」の解除を反映しました。保存完了をお待ちください`);
      return true;
    }
    if (!result || result.ok !== true) {
      const reason = (result && result.error) || '保存結果を確認できません';
      showToast(`⚠️ ${targetName}の解除は画面に反映しましたが、保存に失敗しました: ${reason}`);
      return false;
    }
  } catch (err) {
    console.error('[clearPtSlot] save failed:', err);
    showToast(`⚠️ ${targetName}の解除は画面に反映しましたが、保存に失敗しました: ${err.message}`);
    return false;
  }
  showToast(`🗑️ 「${targetName}」を空き枠に戻しました`);
  return true;
}

function parseScheduleSlot(val) {
  const str = String(val || '').trim();
  if (!str) return { kind: 'empty', startMin: null, endMin: null };
  if (str.startsWith('×')) return { kind: 'ng', startMin: null, endMin: null };
  if (str.startsWith('△')) return { kind: 'late', startMin: null, endMin: null };
  if (str.startsWith('？') || str.startsWith('?')) return { kind: 'pending', startMin: null, endMin: null };

  const m = str.match(/^〇\s*(\d{1,2}):(\d{2})\s*[〜~-]?$/);
  if (!m) return { kind: 'ok', startMin: null, endMin: null };

  const startMin = Number(m[1]) * 60 + Number(m[2]);
  return { kind: 'ok', startMin, endMin: startMin + 120 };
}

function isScheduleOverlap(valA, valB) {
  const a = parseScheduleSlot(valA);
  const b = parseScheduleSlot(valB);
  if (a.kind !== 'ok' || b.kind !== 'ok') return false;
  if (a.startMin == null || b.startMin == null) return valA === valB;
  return a.startMin < b.endMin && b.startMin < a.endMin;
}

function findOwnerTimeConflicts(targetTeamKey, runObj, slotIdx, dayIdx, candidateVal) {
  if (!candidateVal || !String(candidateVal).startsWith('〇')) return [];
  const slotStr = (runObj.slots || [])[slotIdx];
  if (!slotStr) return [];
  const myOwner = getOwnerKeyFromSlot(slotStr);
  const conflicts = [];

  ['aka', 'shiro', 'niji'].forEach((tKey) => {
    const tRun = tKey === targetTeamKey ? runObj : getActiveRun(tKey);
    if (!tRun || tRun.weekScope !== runObj.weekScope) return;
    (tRun.slots || []).forEach((otherSlot, oIdx) => {
      if (!otherSlot) return;
      if (tKey === targetTeamKey && oIdx === slotIdx) return;
      if (getOwnerKeyFromSlot(otherSlot) !== myOwner) return;
      const otherVal = (tRun.schedule && tRun.schedule[oIdx] && tRun.schedule[oIdx][dayIdx]) || '';
      if (isScheduleOverlap(candidateVal, otherVal)) {
        conflicts.push({
          teamKey: tKey,
          teamName: TEAM_META[tKey]?.n || tKey,
          slotName: otherSlot,
          val: otherVal,
        });
      }
    });
  });

  return conflicts;
}

function assignSlot(label) {
  if (!requireDiscordLogin('PT枠への配置')) return;
  const run = getActiveRun(state.curT);
  if (run && run.done) { showToast('🔒 討伐完了した週は枠を変更できません'); return; }
  const targetIdx = state.selectedSlotIdx >= 0 ? state.selectedSlotIdx : 0;
  const dupIdx = findDuplicateOwnerSlotIndex(run.slots, targetIdx, label);

  if (dupIdx !== -1) {
    const existingName = run.slots[dupIdx];
    alert(`⚠️ 同一アカウント重複禁止：\nこの組の【${dupIdx < 5 ? '第1PT' : '第2PT'}・${(dupIdx % 5) + 1}番】にすでに「${existingName}」が配置されています。\n同じ人のメイン・サブを同じ組へ同時に配置することはできません。`);
    return;
  }

  const td = state.raids[state.curT];
  const expectedPrev = run.slots[targetIdx] || '';
  run.slots[targetIdx] = label;
  const nextEmpty = run.slots.findIndex((s, idx) => idx > targetIdx && !s);
  state.selectedSlotIdx = nextEmpty !== -1 ? nextEmpty : (targetIdx + 1) % 10;
  renderRaidBoard();
  hmwEnqueueRaidPatch({
    op: 'setSlot',
    teamKey: state.curT,
    runIdx: td ? td.curRun : 0,
    slotIdx: Number(targetIdx),
    expectedPrev: expectedPrev,
    value: label
  });
  void hmwFlushRaidPatches();
  showToast(`🎯 枠${targetIdx + 1}に「${label}」を配置しました`);
}

function applyBulkScheduleToSlot(slotIdx, val, targetDayIndices) {
  const run = getActiveRun(state.curT);
  const td = state.raids[state.curT];
  const runIdx = td ? td.curRun : 0;
  if (!guardScheduleSlotEdit(run, slotIdx, '一括入力')) return false;
  const days = getCurrentCycleDays(run.weekScope);
  const validDays = (targetDayIndices || []).filter(dIdx => days[dIdx] && !days[dIdx].isPast);
  if (validDays.length === 0) return false;

  // 重複チェック（findCrossTeamOverlap があれば2時間重複＋別週タブも厳密判定）
  const mySlotStr = run.slots[slotIdx] || '';
  if (val && String(val).startsWith('〇') && mySlotStr) {
    for (const dIdx of validDays) {
      if (typeof findCrossTeamOverlap === 'function') {
        const overlap = findCrossTeamOverlap(state.curT, run, Number(slotIdx), dIdx, val);
        if (overlap) {
          alert(`⚠️ ダブルブッキング防止：\n${days[dIdx].label} の重複する時間（${overlap.val}）にすでに【${overlap.teamName}】（${overlap.slotName}）で「〇」が入っています。\n一括入力を中止しました。`);
          return false;
        }
      }
    }
  }

  if (!run.schedule[slotIdx]) run.schedule[slotIdx] = {};
  const snapshot = [];
  validDays.forEach(dIdx => {
    const prevVal = run.schedule[slotIdx][dIdx] || '';
    run.schedule[slotIdx][dIdx] = val;
    hmwEnqueueRaidPatch({
      op: 'setSchedule',
      teamKey: state.curT,
      runIdx: runIdx,
      weekScope: run.weekScope,
      slotIdx: Number(slotIdx),
      dayIdx: dIdx,
      baseValue: prevVal,
      value: val
    });
    hmwQueueScheduleCellSync(state.curT, runIdx, slotIdx, dIdx);
    snapshot.push({ tKey: state.curT, rIdx: runIdx, sIdx: Number(slotIdx), dIdx });
  });

  syncRunWeekBucket(run, 'save');
  renderRaidBoard();
  if (typeof window.hmwRunUxEnhancements === 'function') window.hmwRunUxEnhancements();
  hmwSetScheduleEditsStatus(snapshot, 'pending', '待機', '保存待ち…');
  window.hmwSetSyncStatus?.('pending', `保存待ち(${hmwPendingRaidPatches.length}件)…`);
  hmwScheduleRaidPatchFlush(500);
  showToast(`⚡ ${validDays.length}日分の予定を「${val || '入力待ち'}」に一括反映しました！`);
  return true;
}

function openMatrixCellPicker(tdEl, slotIdx, dayIdx) {
  const run = getActiveRun(state.curT);
  const days = getCurrentCycleDays(run.weekScope);
  if (!days[dayIdx] || days[dayIdx].isPast) return;
  if (!guardScheduleSlotEdit(run, slotIdx, '予定変更')) return;

  if (hmwMatrixPickerCleanup) hmwMatrixPickerCleanup();
  const existing = document.getElementById('hmw-matrix-picker');
  if (existing) existing.remove();

  const curVal = (run.schedule && run.schedule[slotIdx] && run.schedule[slotIdx][dayIdx]) || '';
  const slotLabel = (run.slots && run.slots[slotIdx]) || `空き枠${slotIdx + 1}`;
  const dayLabel = days[dayIdx].label;

  const amTimes = ['09:00〜', '10:00〜', '11:00〜', '12:00〜', '13:00〜', '14:00〜', '15:00〜', '16:00〜', '17:00〜'];
  const pmTimes = ['18:00〜', '19:00〜', '20:00〜', '21:00〜', '21:30〜', '22:00〜', '22:30〜', '23:00〜', '24:00〜'];

  const curParsed = parseScheduleSlot(curVal);
  let activePeriod = 'pm';
  if (curParsed.kind === 'ok' && typeof curParsed.startMin === 'number' && curParsed.startMin < 18 * 60) {
    activePeriod = 'am';
  }
  let applyScope = 'single'; // 'single' | 'from' | 'all'

  const getTargetDays = () => {
    if (applyScope === 'from') {
      return days.map((d, i) => (!d.isPast && i >= dayIdx ? i : -1)).filter(i => i !== -1);
    }
    if (applyScope === 'all') {
      return days.map((d, i) => (!d.isPast ? i : -1)).filter(i => i !== -1);
    }
    return [dayIdx];
  };

  const applySelection = (val) => {
    dismissPicker();
    if (applyScope === 'single') {
      setMyDay(slotIdx, dayIdx, val);
    } else {
      applyBulkScheduleToSlot(slotIdx, val, getTargetDays());
    }
  };

  const pop = document.createElement('div');
  pop.id = 'hmw-matrix-picker';
  let outsideClickTimer = null;
  let cleanup = null;
  const dismissPicker = () => {
    if (cleanup) cleanup();
    else pop.remove();
  };
  pop.style.cssText = [
    'position:fixed',
    'z-index:9999',
    'width:288px',
    'max-height:calc(100vh - 16px)',
    'overflow-y:auto',
    'padding:10px',
    'border-radius:12px',
    'background:#0f172a',
    'border:1px solid rgba(56,189,248,0.6)',
    'box-shadow:0 14px 32px rgba(0,0,0,0.55)',
    'display:flex',
    'flex-direction:column',
    'gap:8px'
  ].join(';');

  const head = document.createElement('div');
  head.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:6px;padding-bottom:6px;border-bottom:1px solid rgba(148,163,184,0.25);';
  const titleEl = document.createElement('div');
  titleEl.textContent = `${slotLabel} / ${dayLabel}`;
  titleEl.style.cssText = 'font-size:0.74rem;font-weight:800;color:#bae6fd;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.textContent = '×';
  closeBtn.style.cssText = 'border:none;background:transparent;color:#94a3b8;font-size:1rem;line-height:1;cursor:pointer;padding:0 2px;';
  closeBtn.onclick = (ev) => { ev.stopPropagation(); dismissPicker(); };
  head.appendChild(titleEl);
  head.appendChild(closeBtn);
  pop.appendChild(head);

  // ★ 適用範囲（一括入力）切替ボタン
  const scopeRow = document.createElement('div');
  scopeRow.className = 'hmw-picker-scope-row';
  const scopeHint = document.createElement('div');
  scopeHint.className = 'hmw-picker-scope-hint';
  const scopeDefs = [
    { key: 'single', label: 'この日だけ' },
    { key: 'from', label: 'この日以降' },
    { key: 'all', label: '残り全日' }
  ];
  const scopeBtns = scopeDefs.map(def => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'hmw-picker-scope-btn';
    b.textContent = def.label;
    b.onclick = (ev) => {
      ev.stopPropagation();
      applyScope = def.key;
      renderScopeUI();
    };
    scopeRow.appendChild(b);
    return { key: def.key, el: b };
  });
  const renderScopeUI = () => {
    scopeBtns.forEach(({ key, el }) => el.classList.toggle('is-active', applyScope === key));
    const targets = getTargetDays();
    if (applyScope === 'single') {
      scopeHint.textContent = '';
    } else {
      const startL = days[targets[0]]?.label || '';
      const endL = days[targets[targets.length - 1]]?.label || '';
      scopeHint.textContent = `⚡ ${startL}〜${endL}（${targets.length}日分）へ一括反映`;
    }
  };
  renderScopeUI();
  pop.appendChild(scopeRow);
  pop.appendChild(scopeHint);

  const periodTabs = document.createElement('div');
  periodTabs.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:6px;';
  const amBtn = document.createElement('button');
  const pmBtn = document.createElement('button');
  [amBtn, pmBtn].forEach((b) => {
    b.type = 'button';
    b.style.cssText = 'padding:5px 8px;border-radius:7px;border:1px solid rgba(148,163,184,0.3);font-size:0.76rem;font-weight:800;cursor:pointer;';
  });
  amBtn.textContent = '🌅 午前・昼';
  pmBtn.textContent = '🌙 夜・深夜';
  periodTabs.appendChild(amBtn);
  periodTabs.appendChild(pmBtn);
  pop.appendChild(periodTabs);

  const timeGrid = document.createElement('div');
  timeGrid.style.cssText = 'display:grid;grid-template-columns:repeat(3,1fr);gap:5px;';
  pop.appendChild(timeGrid);

  const renderTimes = () => {
    const isAm = activePeriod === 'am';
    amBtn.style.background = isAm ? 'rgba(56,189,248,0.28)' : 'rgba(30,41,59,0.85)';
    amBtn.style.color = isAm ? '#f0f9ff' : '#cbd5e1';
    amBtn.style.borderColor = isAm ? '#38bdf8' : 'rgba(148,163,184,0.25)';

    pmBtn.style.background = !isAm ? 'rgba(56,189,248,0.28)' : 'rgba(30,41,59,0.85)';
    pmBtn.style.color = !isAm ? '#f0f9ff' : '#cbd5e1';
    pmBtn.style.borderColor = !isAm ? '#38bdf8' : 'rgba(148,163,184,0.25)';

    const list = isAm ? amTimes : pmTimes;
    timeGrid.innerHTML = '';
    list.forEach((t) => {
      const val = `〇${t}`;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = t.replace('〜', '');
      const active = curVal === val && applyScope === 'single';
      btn.style.cssText = [
        'padding:6px 4px',
        'border-radius:6px',
        'border:1px solid ' + (active ? '#38bdf8' : 'rgba(148,163,184,0.25)'),
        'background:' + (active ? 'rgba(56,189,248,0.32)' : 'rgba(30,41,59,0.95)'),
        'color:#f8fafc',
        'font-size:0.75rem',
        'font-weight:700',
        'cursor:pointer'
      ].join(';');
      btn.onclick = (ev) => {
        ev.stopPropagation();
        applySelection(val);
      };
      timeGrid.appendChild(btn);
    });
  };

  amBtn.onclick = (ev) => { ev.stopPropagation(); activePeriod = 'am'; renderTimes(); };
  pmBtn.onclick = (ev) => { ev.stopPropagation(); activePeriod = 'pm'; renderTimes(); };
  renderTimes();

  const quickRow = document.createElement('div');
  quickRow.style.cssText = 'display:grid;grid-template-columns:repeat(2,1fr);gap:5px;padding-top:4px;border-top:1px solid rgba(148,163,184,0.2);';
  [
    { val: '△遅れ可', label: '△遅れ可' },
    { val: '？確認中', label: '？確認中' },
    { val: '×無理', label: '×無理' },
    { val: '', label: '・入力待ち' }
  ].forEach((item) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = item.label;
    const active = curVal === item.val && applyScope === 'single';
    btn.style.cssText = [
      'padding:5px 4px',
      'border-radius:6px',
      'border:1px solid ' + (active ? '#38bdf8' : 'rgba(148,163,184,0.25)'),
      'background:' + (active ? 'rgba(56,189,248,0.28)' : 'rgba(15,23,42,0.95)'),
      'color:#e2e8f0',
      'font-size:0.73rem',
      'font-weight:700',
      'cursor:pointer'
    ].join(';');
    btn.onclick = (ev) => {
      ev.stopPropagation();
      applySelection(item.val);
    };
    quickRow.appendChild(btn);
  });
  pop.appendChild(quickRow);

  document.body.appendChild(pop);

  const rect = tdEl.getBoundingClientRect();
  const popRect = pop.getBoundingClientRect();
  let left = rect.left + (rect.width - popRect.width) / 2;
  let top = rect.bottom + 6;
  if (left < 8) left = 8;
  if (left + popRect.width > window.innerWidth - 8) left = window.innerWidth - popRect.width - 8;
  if (top + popRect.height > window.innerHeight - 8) {
    const aboveTop = rect.top - popRect.height - 6;
    top = aboveTop >= 8 ? aboveTop : Math.max(8, window.innerHeight - popRect.height - 8);
  }
  pop.style.left = `${left}px`;
  pop.style.top = `${top}px`;

  const closeHandler = (ev) => {
    if (!pop.contains(ev.target)) dismissPicker();
  };
  const onScrollOrClose = () => dismissPicker();
  cleanup = () => {
    if (outsideClickTimer !== null) clearTimeout(outsideClickTimer);
    document.removeEventListener('click', closeHandler);
    window.removeEventListener('scroll', onScrollOrClose, true);
    if (hmwMatrixPickerCleanup === dismissPicker) hmwMatrixPickerCleanup = null;
    pop.remove();
  };
  hmwMatrixPickerCleanup = dismissPicker;
  outsideClickTimer = setTimeout(() => {
    if (hmwMatrixPickerCleanup === dismissPicker) document.addEventListener('click', closeHandler);
  }, 0);
  window.addEventListener('scroll', onScrollOrClose, true);
}

function findCrossTeamOverlap(targetTeamKey, run, slotIdx, dayIdx, val) {
  if (!val || !String(val).startsWith('〇')) return null;
  const mySlotStr = (run.slots || [])[slotIdx] || '';
  if (!mySlotStr) return null;
  const myOwner = getOwnerKeyFromSlot(mySlotStr);
  const scope = run.weekScope || '今週';
  const otherTeams = ['aka', 'shiro', 'niji'].filter(k => k !== targetTeamKey);

  for (const oKey of otherTeams) {
    const td = state.raids[oKey];
    if (!td || !Array.isArray(td.runs)) continue;
    for (const oRun of td.runs) {
      if (!oRun || !Array.isArray(oRun.slots)) continue;
      // 他組の表示タブが何週目でも、同じ週（scope）のデータで厳密に判定
      const oBucket = (oRun.weekBuckets && oRun.weekBuckets[scope]) || (oRun.weekScope === scope ? oRun : null);
      const oSch = (oBucket && oBucket.schedule) || {};
      for (let i = 0; i < oRun.slots.length; i++) {
        const oSlot = oRun.slots[i];
        if (!oSlot || getOwnerKeyFromSlot(oSlot) !== myOwner) continue;
        const oVal = (oSch[i] && oSch[i][dayIdx]) || '';
        if (isScheduleOverlap(val, oVal)) {
          return { teamKey: oKey, teamName: TEAM_META[oKey].n, slotName: oSlot, val: oVal };
        }
      }
    }
  }
  return null;
}

function setMyDay(mIdx, dIdx, val) {
  const run = getActiveRun(state.curT);
  if (!guardScheduleSlotEdit(run, mIdx, '予定変更')) {
    renderRaidBoard();
    return;
  }
  const mySlotStr = run.slots[mIdx] || '';

  if (val && val.startsWith('〇') && mySlotStr) {
    const overlap = findCrossTeamOverlap(state.curT, run, mIdx, dIdx, val);
    if (overlap) {
      const reason = `⚠️ ダブルブッキング防止：\nあなたのアカウント（${overlap.slotName}）はすでに【${overlap.teamName}】の同じ曜日・重複する時間（${overlap.val}）に「〇」を入れています。\n別組の重複する時間に参加登録することはできません。`;
      alert(reason);
      renderRaidBoard();
      if (typeof window.hmwRunUxEnhancements === 'function') window.hmwRunUxEnhancements();
      const teamData = state.raids[state.curT];
      hmwSetScheduleCellStatus(
        { tKey: state.curT, rIdx: teamData.curRun, sIdx: Number(mIdx), dIdx: Number(dIdx) },
        'error',
        '重複',
        reason
      );
      window.hmwSetSyncStatus?.('error', '他組の同じ曜日・時間と重複しています');
      return;
    }
  }

  if (!run.schedule[mIdx]) run.schedule[mIdx] = {};
  const prevVal = run.schedule[mIdx][dIdx] || '';
  run.schedule[mIdx][dIdx] = val;
  syncRunWeekBucket(run, 'save');
  const teamData = state.raids[state.curT];
  const runIndex = teamData.curRun;
  renderRaidBoard();
  if (typeof window.hmwRunUxEnhancements === 'function') window.hmwRunUxEnhancements();
  hmwEnqueueRaidPatch({
    op: 'setSchedule',
    teamKey: state.curT,
    runIdx: runIndex,
    weekScope: run.weekScope,
    slotIdx: Number(mIdx),
    dayIdx: Number(dIdx),
    baseValue: prevVal,
    value: val
  });
  hmwQueueScheduleCellSync(state.curT, runIndex, mIdx, dIdx);
  hmwSetScheduleCellStatus(
    { tKey: state.curT, rIdx: runIndex, sIdx: Number(mIdx), dIdx: Number(dIdx) },
    'pending',
    '待機',
    '保存待ち…'
  );
  window.hmwSetSyncStatus?.('pending', `保存待ち(${hmwPendingRaidPatches.length}件)…`);
  hmwScheduleRaidPatchFlush(900);
  showToast(`✅ 予定を「${val || '入力待ち'}」に更新しました`);
}

async function sendConfirmRaidToGAS(teamKey, run, dayIdx, confirmId) {
  try {
    if (!CONFIG.GAS_URL) throw new Error('missing_gas_endpoint');
    const day = getCurrentCycleDays(run.weekScope)[dayIdx];
    if (!day) throw new Error('invalid_confirmation_day');

    const runDate = String(run.date || '');
    const timeSlot = runDate
      .slice(day.label.length)
      .trim()
      .replace(/【[^】]*】\s*$/, '');
    const user = state.user || {};
    const rows = (Array.isArray(run.slots) ? run.slots : []).map((name, idx) => ({
      slot: idx + 1,
      name: name || '',
      ...getRaidConfirmationParticipantDetails(name),
      schedule: (run.schedule && run.schedule[idx] && run.schedule[idx][dayIdx]) || '未入力'
    }));
    (Array.isArray(run.spots) ? run.spots : []).forEach((spot, idx) => {
      rows.push({
        slot: `助っ人${idx + 1}`,
        name: spot.name || '',
        role: spot.role || '',
        server: spot.server || '',
        schedule: '〇助っ人'
      });
    });

    const response = await fetch(CONFIG.GAS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({
        action: 'confirmRaid',
        pass: CONFIG.BACKUP_PASS,
        teamKey: teamKey,
        confirmId: confirmId,
        date: day.label,
        timeSlot: timeSlot,
        confirmedBy: String(user.name || user.global_name || user.username || user.id || '').trim(),
        summaryText: buildDecidedNoticeText(),
        rows: rows
      }),
      redirect: 'follow'
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const result = await response.json();
    if (!result || result.ok !== true) {
      throw new Error((result && result.error) || 'confirmRaid failed');
    }

    if (typeof window.hmwApplyConfirmReaction === 'function') {
      window.hmwApplyConfirmReaction(dayIdx, {
        teamKey: teamKey,
        isUpdate: result.isUpdate,
        discordStatus: result.discordStatus
      });
    }
    if (result.discordStatus === 'sent') {
      showToast('📢 Discordへ確定通知を送信しました！');
    } else {
      const reason = result.discordError || `discordStatus=${result.discordStatus || 'unknown'}`;
      console.error('[confirmRaid] Discord delivery failed:', reason);
      showToast('⚠️ 確定は保存されましたが、Discord通知に失敗しました');
      alert(`⚠️ 開催確定は保存されましたが、Discordへの通知送信に失敗しました。\n\n原因：${reason}\n\n（GASのスクリプトプロパティ設定やBot権限を確認してください）`);
    }
    return result;
  } catch (error) {
    console.warn('[sendConfirmRaidToGAS] failed:', error);
    showToast('⚠️ 確定情報の送信に失敗しました。確定状態は維持されています。通信を確認して再送してください。');
    return null;
  }
}

function getRaidConfirmationParticipantDetails(slotName) {
  const text = String(slotName || '').trim();
  const slotMatch = text.match(/^(.*)\(([^()]*)\)$/);
  const characterName = (slotMatch ? slotMatch[1] : text).trim();
  const slotRole = slotMatch ? slotMatch[2].trim() : '';
  const members = Array.isArray(state.members) ? state.members : [];

  function firstNonEmpty(values) {
    for (const value of values) {
      const textValue = String(value == null ? '' : value).trim();
      if (textValue) return textValue;
    }
    return '';
  }

  function resolveServer(character, member) {
    return getShugoServerIdentifier(character, member);
  }

  for (const member of members) {
    if (String(member.name || '').trim() !== characterName) continue;
    const rawRole = firstNonEmpty([member.mainJob, member.job, member.role, slotRole]);
    return {
      role: rawRole ? normalizeJob(rawRole) : '',
      server: resolveServer(member, member)
    };
  }

  for (const member of members) {
    const subChars = Array.isArray(member.subChars) ? member.subChars : [];
    const sub = subChars.find(item => String(item.name || '').trim() === characterName);
    if (!sub) continue;
    const rawRole = firstNonEmpty([sub.job, sub.role, slotRole]);
    return {
      role: rawRole ? normalizeJob(rawRole) : '',
      server: resolveServer(sub, member)
    };
  }

  return {
    role: slotRole ? normalizeJob(slotRole) : '',
    server: ''
  };
}

function collectDayTimeCandidates(run, dIdx) {
  const groups = new Map();
  const lateMembers = [];
  const ownerEntries = [];
  const seenOwners = new Set();

  (run.slots || []).forEach((slotName, idx) => {
    if (!slotName) return;
    const owner = getOwnerKeyFromSlot(slotName) || `slot_${idx}`;
    if (seenOwners.has(owner)) return;
    seenOwners.add(owner);

    const pureName = slotName.replace(/\([^()]*\)$/, '').trim();
    const val = (run.schedule && run.schedule[idx] && run.schedule[idx][dIdx]) || '';
    if (val.startsWith('〇')) {
      const timeLabel = val.replace('〇', '').trim();
      const parsed = parseScheduleSlot(val);
      if (!groups.has(timeLabel)) {
        groups.set(timeLabel, { timeLabel, startMin: parsed.startMin ?? 9999, exactMembers: [] });
      }
      groups.get(timeLabel).exactMembers.push(pureName);
      ownerEntries.push({ name: pureName, startMin: parsed.startMin, timeLabel });
    } else if (val.startsWith('△')) {
      lateMembers.push(pureName);
    }
  });

  const spotLen = (run.spots || []).length;
  const list = Array.from(groups.values()).map(item => {
    // 選んだ時間以前に「〇」を出している人は合流可能として集計
    const joinableCount = item.startMin !== 9999
      ? ownerEntries.filter(e => e.startMin !== null && e.startMin <= item.startMin).length
      : item.exactMembers.length;
    return {
      ...item,
      exactCount: item.exactMembers.length,
      joinableTotal: joinableCount + spotLen
    };
  });

  list.sort((a, b) => b.exactCount - a.exactCount || b.joinableTotal - a.joinableTotal || a.startMin - b.startMin);
  return { list, lateMembers, spotLen, totalOk: ownerEntries.length + spotLen };
}

function findDecideConflicts(targetTeam, run, dayLabel, selectedTime) {
  const candidatePrefix = `${dayLabel} ${selectedTime}`;
  const myOwners = new Map();
  (run.slots || []).forEach(s => { if (s) myOwners.set(getOwnerKeyFromSlot(s), s); });
  const otherTeams = ['aka', 'shiro', 'niji'].filter(k => k !== targetTeam);
  const conflicts = [];
  for (const oKey of otherTeams) {
    const td = state.raids[oKey];
    if (!td || !Array.isArray(td.runs)) continue;
    for (const oRun of td.runs) {
      const oBucket = (oRun.weekBuckets && oRun.weekBuckets[run.weekScope]) || (oRun.weekScope === run.weekScope ? oRun : null);
      if (!oBucket || !oBucket.decided) continue;
      if (String(oBucket.date || '').startsWith(candidatePrefix)) {
        (oRun.slots || []).forEach(oSlot => {
          if (!oSlot) return;
          const ok = getOwnerKeyFromSlot(oSlot);
          if (myOwners.has(ok)) {
            conflicts.push(`・${myOwners.get(ok)} ⇔ 【${TEAM_META[oKey].n}】${oSlot}`);
          }
        });
      }
    }
  }
  return conflicts;
}

function openDecideDayModal(dIdx, run, dayLabel, initDiff) {
  return new Promise(resolve => {
    const old = document.getElementById('hmw-decide-modal');
    if (old) old.remove();

    const { list, lateMembers, spotLen } = collectDayTimeCandidates(run, dIdx);
    const isSplit = list.length > 1;
    const isTie = list.length > 1 && list[0].exactCount === list[1].exactCount;
    const presetTimes = [
      '09:00〜', '10:00〜', '11:00〜', '12:00〜', '13:00〜', '14:00〜', '15:00〜', '16:00〜', '17:00〜',
      '18:00〜', '19:00〜', '20:00〜', '21:00〜', '21:30〜', '22:00〜', '22:30〜', '23:00〜', '24:00〜'
    ];

    let selectedTime = list.length === 1 ? list[0].timeLabel : (isTie ? '' : (list[0]?.timeLabel || '21:00〜'));
    let selectedDiff = initDiff || '';
    let settled = false;
    const done = (val) => {
      if (settled) return;
      settled = true;
      document.removeEventListener('keydown', onKey);
      backdrop.remove();
      resolve(val);
    };
    const onKey = (e) => { if (e.key === 'Escape') done(null); };

    const backdrop = document.createElement('div');
    backdrop.id = 'hmw-decide-modal';
    backdrop.className = 'hmw-decide-backdrop';
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) done(null); });

    const box = document.createElement('div');
    box.className = 'hmw-decide-box';
    const teamName = TEAM_META[state.curT]?.n || state.curT;

    const candidateHtml = list.length
      ? list.map((item, idx) => {
          const badge = idx === 0 && !isTie ? '<span class="hmw-dc-tag is-top">★最多</span>' : '';
          const joinInfo = item.joinableTotal > item.exactCount + spotLen
            ? ` / 合流込 ${item.joinableTotal}名`
            : '';
          return `<button type="button" class="hmw-dc-time-btn" data-time="${item.timeLabel}">
            <span class="hmw-dc-time-main"><strong>〇${item.timeLabel}</strong>（${item.exactCount}名${joinInfo}）${badge}</span>
            <span class="hmw-dc-members">${item.exactMembers.join('、')}</span>
          </button>`;
        }).join('')
      : '<div class="hmw-dc-empty">この日に「〇」の予定がまだありません。下のプルダウンから開始時間を選べます。</div>';

    const lateHtml = lateMembers.length
      ? `<div class="hmw-dc-note">△遅れ可：${lateMembers.join('、')}${spotLen ? ` / 助っ人：${spotLen}名` : ''}</div>`
      : (spotLen ? `<div class="hmw-dc-note">助っ人：${spotLen}名</div>` : '');

    const alertHtml = isTie
      ? '<div class="hmw-dc-warn">⚠️ 最多人数が同じ時間で割れています。確定する時間を選んでください。</div>'
      : (isSplit ? '<div class="hmw-dc-info">💡 希望時間が分かれています。確定したい開始時間を確認・選択してください。</div>' : '');

    box.innerHTML = `
      <div class="hmw-dc-head">
        <strong>👑 ${teamName} ${dayLabel} の開催確定</strong>
        <button type="button" class="hmw-dc-close" aria-label="閉じる">×</button>
      </div>
      ${alertHtml}
      <div class="hmw-dc-section">
        <div class="hmw-dc-label">① 開始時間を選択</div>
        <div class="hmw-dc-time-list">${candidateHtml}</div>
        ${lateHtml}
        <label class="hmw-dc-custom-row">
          <span>その他の時間：</span>
          <select id="hmw-dc-custom-time">
            <option value="">（時間を選ぶ）</option>
            ${presetTimes.map(t => `<option value="${t}">${t}</option>`).join('')}
          </select>
        </label>
      </div>
      <div class="hmw-dc-section">
        <div class="hmw-dc-label">② 難易度を確認・選択</div>
        <div class="hmw-dc-diff-row">
          ${RAID_DAY_DIFFICULTIES.map(d => `<button type="button" class="hmw-dc-diff-btn" data-diff="${d.value}">${d.value}</button>`).join('')}
        </div>
      </div>
      <div id="hmw-dc-conflict" class="hmw-dc-conflict" hidden></div>
      <div class="hmw-dc-actions">
        <button type="button" class="hmw-dc-cancel">キャンセル</button>
        <button type="button" class="hmw-dc-submit" disabled>👑 この日時で確定＆Discord通知</button>
      </div>
    `;

    const customSel = box.querySelector('#hmw-dc-custom-time');
    const conflictEl = box.querySelector('#hmw-dc-conflict');
    const submitBtn = box.querySelector('.hmw-dc-submit');
    const timeBtns = Array.from(box.querySelectorAll('.hmw-dc-time-btn'));
    const diffBtns = Array.from(box.querySelectorAll('.hmw-dc-diff-btn'));

    const syncUI = () => {
      timeBtns.forEach(b => b.classList.toggle('is-selected', b.dataset.time === selectedTime));
      if (customSel && customSel.value !== selectedTime) {
        customSel.value = presetTimes.includes(selectedTime) ? selectedTime : '';
      }
      diffBtns.forEach(b => b.classList.toggle('is-selected', b.dataset.diff === selectedDiff));

      const conflicts = selectedTime ? findDecideConflicts(state.curT, run, dayLabel, selectedTime) : [];
      if (conflicts.length > 0) {
        conflictEl.hidden = false;
        conflictEl.textContent = `⚠️ 他組の確定予定とメンバー重複：\n${conflicts.join('\n')}`;
      } else {
        conflictEl.hidden = true;
        conflictEl.textContent = '';
      }

      const ready = Boolean(selectedTime && selectedDiff);
      submitBtn.disabled = !ready;
      submitBtn.textContent = ready
        ? `👑 ${selectedTime}【${selectedDiff}】で確定＆通知`
        : (!selectedTime ? '開始時間を選んでください' : '難易度を選んでください');
    };

    timeBtns.forEach(b => b.addEventListener('click', () => { selectedTime = b.dataset.time; syncUI(); }));
    customSel.addEventListener('change', () => { if (customSel.value) selectedTime = customSel.value; syncUI(); });
    diffBtns.forEach(b => b.addEventListener('click', () => { selectedDiff = b.dataset.diff; syncUI(); }));
    box.querySelector('.hmw-dc-close').addEventListener('click', () => done(null));
    box.querySelector('.hmw-dc-cancel').addEventListener('click', () => done(null));
    submitBtn.addEventListener('click', () => {
      if (!selectedTime || !selectedDiff) return;
      done({ time: selectedTime, difficulty: selectedDiff });
    });

    syncUI();
    backdrop.appendChild(box);
    document.body.appendChild(backdrop);
    document.addEventListener('keydown', onKey);
  });
}

async function decideDay(dIdx) {
  if (!requireDiscordLogin('開催日の決定')) return false;
  const run = getActiveRun(state.curT);
  if (run && run.done) { showToast('🔒 討伐完了した週は確定変更できません'); return false; }
  const days = getCurrentCycleDays(run.weekScope);
  if (!days[dIdx]) return false;
  const dayDiffs = ensureRaidDayDifficulties(run);
  const initDiff = normalizeRaidDayDifficulty(dayDiffs[dIdx]);

  const choice = await openDecideDayModal(dIdx, run, days[dIdx].label, initDiff);
  if (!choice) return false;

  const { time: bestTime, difficulty: dayDifficulty } = choice;
  const targetTeam = state.curT;
  const td = state.raids[targetTeam];
  const prevDiff = dayDiffs[dIdx] || '';
  const prevDecided = Boolean(run.decided);
  const prevDate = run.date || '未定（下の1週間予定一覧から決定）';

  dayDiffs[dIdx] = dayDifficulty;
  run.dayDiffs = dayDiffs.slice();
  run.decided = true;
  run.date = `${days[dIdx].label} ${bestTime}【${dayDifficulty}】`;

  syncRunWeekBucket(run, 'save');
  renderRaidBoard();
  if (typeof window.hmwRunUxEnhancements === 'function') window.hmwRunUxEnhancements();

  if (prevDiff !== dayDifficulty) {
    hmwEnqueueRaidPatch({
      op: 'setDayDiff',
      teamKey: targetTeam,
      runIdx: td ? td.curRun : 0,
      weekScope: run.weekScope,
      dayIdx: dIdx,
      baseValue: prevDiff,
      value: dayDifficulty
    });
  }
  hmwEnqueueRaidPatch({
    op: 'setDecision',
    teamKey: targetTeam,
    runIdx: td ? td.curRun : 0,
    weekScope: run.weekScope,
    expectedDate: prevDate,
    expectedDecided: prevDecided,
    decided: true,
    date: run.date
  });

  // サーバー保存が成功してから Discord 通知を送る
  const saveRes = await hmwFlushRaidPatches();
  if (!saveRes || saveRes.ok !== true) {
    dayDiffs[dIdx] = prevDiff;
    run.dayDiffs = dayDiffs.slice();
    run.decided = prevDecided;
    run.date = prevDate;
    syncRunWeekBucket(run, 'save');
    saveLocalBackup();
    updateClock();
    renderRaidBoard();
    if (typeof window.hmwRunUxEnhancements === 'function') window.hmwRunUxEnhancements();
    window.hmwClearConfirmReaction?.();
    showToast('⚠️ 確定の保存に失敗したため、Discord通知を中止しました。通信状況を確認してください。');
    return false;
  }

  updateClock();
  showToast(`👑 ${TEAM_META[targetTeam].n}の予定を「${run.date}」で決定しました！`);
  const confirmId = `conf_${targetTeam}_${Date.now()}`;
  void sendConfirmRaidToGAS(targetTeam, run, dIdx, confirmId);
  return true;
}

function cancelConfirmedRaid() {
  const run = getActiveRun(state.curT);
  const td = state.raids[state.curT];
  if (!requireDiscordLogin('開催確定の取消')) return;
  if (!run.decided || run.done) return;
  if (!confirm(`${TEAM_META[state.curT].n}・${run.title}（${run.weekScope}）の開催確定を取り消しますか？`)) return;

  const prevDecided = Boolean(run.decided);
  const prevDate = run.date;
  run.decided = false;
  run.date = '未定（下の1週間予定一覧から決定）';
  syncRunWeekBucket(run, 'save');
  saveLocalBackup();
  updateClock();
  hmwEnqueueRaidPatch({
    op: 'setDecision',
    teamKey: state.curT,
    runIdx: td ? td.curRun : 0,
    weekScope: run.weekScope,
    expectedDate: prevDate,
    expectedDecided: prevDecided,
    decided: false,
    date: run.date
  });
  void hmwFlushRaidPatches();
  window.hmwClearConfirmReaction?.();
  renderAll();
}

function removeSpot(sIdx) {
  if (!requireDiscordLogin('外部助っ人の削除')) return;
  const td = state.raids[state.curT];
  const run = getActiveRun(state.curT);
  if (run && run.done) { showToast('🔒 討伐完了した週は助っ人を変更できません'); return; }
  const removed = run.spots.splice(sIdx, 1)[0];
  renderAll();
  hmwEnqueueRaidPatch({
    op: 'removeSpot',
    teamKey: state.curT,
    runIdx: td ? td.curRun : 0,
    spotName: removed ? removed.name : '',
    spotIndex: sIdx
  });
  void hmwFlushRaidPatches();
}

function addSubCharRow(targetId, initData, parentData) {
  const box = document.getElementById(targetId || 'reg-sub-container');
  if (!box) return;
  const d = initData || { name: '', job: 'グラ', team: '', searchName: '' };
  const mainPrefix = targetId === 'edit-sub-container' ? 'edit-m' : 'reg';
  const mainSearch = document.getElementById(mainPrefix === 'edit-m' ? 'edit-m-search' : 'reg-search-name');
  const mainFactionSelect = document.getElementById(`${mainPrefix}-faction`);
  const mainServerSelect = document.getElementById(`${mainPrefix}-server`);
  const factionValue = normalizeFactionIdentifier(
    d.faction || (parentData && parentData.faction) || (mainFactionSelect && mainFactionSelect.value)
  );
  const mainServerValue = getServerFormValue(
    mainServerSelect,
    document.getElementById(`${mainPrefix}-server-custom`),
    mainSearch ? mainSearch.value : ''
  );
  const ownServerValue = getRawShugoServerValue(d, parentData);
  const serverValue = ownServerValue || mainServerValue;
  const forceOther = !serverValue && mainServerSelect && mainServerSelect.value === 'other';
  const jobOpts = JOB_LIST.map(j => `<option value="${j}" ${normalizeJob(d.job) === j ? 'selected' : ''}>${getJobFullName(j)}</option>`).join('');
  const div = document.createElement('div');
  div.className = 'admin-grid sub-row mb-6';
  div.dataset.originalSearchName = d.searchName || '';
  div.innerHTML = `<input type="text" class="s-name" value="${d.name || ''}" placeholder="サブ表示名（空欄でメイン名(サブ)）">
    ${renderFactionControl(factionValue, '', 's-faction')}
    ${renderServerControls(factionValue, serverValue, '', '', 's-server', 's-server-custom', forceOther)}
    <input type="text" class="s-search" data-server-extra value="${d.searchName || ''}" placeholder="検索用ゲーム内名/URL（表示名と違う時）">
    <select class="s-job">${jobOpts}</select>
    <select class="s-team">
      <option value="" ${!d.team || d.team === 'none' || d.team === 'nohelp' ? 'selected' : ''}>🌿 未所属</option>
      <option value="aka" ${d.team === 'aka' ? 'selected' : ''}>🔴 紅組ヘルプ</option>
      <option value="shiro" ${d.team === 'shiro' ? 'selected' : ''}>⚪ 白組ヘルプ</option>
      <option value="niji" ${d.team === 'niji' ? 'selected' : ''}>🌈 虹組ヘルプ</option>
    </select>
    <button type="button" class="del-btn" onclick="this.parentElement.remove()">削除</button>`;
  box.appendChild(div);
  bindFactionServerPair(
    div.querySelector('.s-faction'),
    div.querySelector('.s-server'),
    div.querySelector('.s-server-custom'),
    div.querySelector('.s-search')
  );
}

function submitNewMember() {
  if (!requireDiscordLogin('名簿の新規登録')) return;
  const name = document.getElementById('reg-name')?.value?.trim() || '';
  if (!name) return showToast('⚠️ メインキャラ名を入力してください');
  const mainSearchInp = document.getElementById('reg-search-name');
  const mainSearchName = mainSearchInp ? mainSearchInp.value.trim() : '';
  const mainServerInput = document.getElementById('reg-server-custom');
  const mainServer = readServerFormData(
    document.getElementById('reg-server'),
    mainServerInput,
    mainSearchName
  );
  if (!mainServer) return showToast('⚠️ その他サーバーを選択した場合はリージョンIDまたはURLを入力してください');
  const mainFaction = normalizeFactionIdentifier(document.getElementById('reg-faction')?.value || 'elyos');
  const subChars = [];
  let invalidSubServer = false;
  document.querySelectorAll('#reg-sub-container .sub-row').forEach(r => {
    const subSearchInput = r.querySelector('.s-search');
    const subSearchName = subSearchInput ? subSearchInput.value.trim() : String(r.dataset.originalSearchName || '');
    const subServer = readServerFormData(
      r.querySelector('.s-server'),
      r.querySelector('.s-server-custom'),
      subSearchName
    );
    if (!subServer) {
      invalidSubServer = true;
      return;
    }
    subChars.push(withShugoServerMetadata({
      name: r.querySelector('.s-name').value.trim() || `${name}(サブ)`,
      faction: normalizeFactionIdentifier(r.querySelector('.s-faction').value),
      ...subServer,
      searchName: subSearchName,
      job: normalizeJob(r.querySelector('.s-job').value),
      team: r.querySelector('.s-team').value
    }));
  });
  if (invalidSubServer) return showToast('⚠️ サブキャラのその他サーバーにリージョンIDまたはURLを入力してください');
  let discordId = state.user && state.user.type === 'discord' ? state.user.id : '';
  if (isAdminUser() && confirm('【管理者】他のメンバーの代理として登録しますか？（OK＝代理 / キャンセル＝自分）')) discordId = '';
  state.members.push(normalizeMemberForState({
    id: 'm_' + Date.now(),
    name,
    faction: mainFaction,
    ...mainServer,
    searchName: mainSearchName,
    mainJob: normalizeJob(document.getElementById('reg-job')?.value || 'グラ'),
    mainTeam: document.getElementById('reg-team')?.value || 'aka',
    subChars,
    comment: document.getElementById('reg-note')?.value?.trim() || '',
    discordId
  }));
  document.getElementById('reg-name').value = '';
  if (mainSearchInp) mainSearchInp.value = '';
  document.getElementById('reg-faction').value = 'elyos';
  if (mainServerInput) mainServerInput.value = '';
  updateServerOptionsForFaction(
    document.getElementById('reg-faction'),
    document.getElementById('reg-server'),
    mainServerInput,
    true
  );
  document.getElementById('reg-server').value = EXPECTED_SHUGO_REGION;
  document.getElementById('reg-note').value = '';
  document.getElementById('reg-sub-container').innerHTML = '';
  const drawer = document.getElementById('reg-drawer');
  if (drawer) drawer.style.display = 'none';
  const pill = document.getElementById('reg-action-pill');
  if (pill) pill.textContent = '開く ▾';
  saveToGAS('members');
  showToast(`✔ 「${name}」を名簿に登録しました`);
}

function claimMember(id) {
  if (!requireDiscordLogin('Discord紐づけ')) return;
  const m = state.members.find(x => x.id === id);
  if (m && state.user && state.user.type === 'discord' && confirm(`「${m.name}」をあなたのDiscordと紐付けますか？`)) {
    m.discordId = state.user.id;
    saveToGAS('members');
  }
}

let hmwMemberCommentSaveState = {
  memberId: '',
  savedValue: '',
  savedAt: '',
  status: 'saved',
  error: ''
};

function hasUnsavedMemberComment() {
  const input = document.getElementById('edit-m-note');
  return Boolean(
    input &&
    hmwMemberCommentSaveState.memberId &&
    input.value.trim() !== hmwMemberCommentSaveState.savedValue
  );
}

function updateMemberCommentSaveFeedback() {
  const input = document.getElementById('edit-m-note');
  if (!input) return;
  const form = input.closest('.inline-edit-box');
  if (!form) return;
  let status = form.querySelector('.hmw-member-comment-status');
  if (!status) {
    status = document.createElement('span');
    status.className = 'hmw-member-comment-status';
    status.setAttribute('aria-live', 'polite');
    status.style.cssText = 'display:inline-block;margin-top:4px;padding:3px 8px;border-radius:999px;font-size:0.75rem;font-weight:800;';
    input.insertAdjacentElement('afterend', status);
  }

  const dirty = input.value.trim() !== hmwMemberCommentSaveState.savedValue;
  const saveButton = form.querySelector('[data-hmw-comment-save]');
  if (saveButton) {
    saveButton.disabled = hmwMemberCommentSaveState.status === 'saving';
    saveButton.style.fontWeight = dirty ? '900' : '';
    saveButton.style.boxShadow = dirty ? '0 0 0 3px rgba(245,158,11,.35)' : '';
    saveButton.style.borderColor = dirty ? '#f59e0b' : '';
  }

  status.style.backgroundColor = '';
  status.style.color = '';
  status.style.border = '';
  if (hmwMemberCommentSaveState.status === 'saving') {
    status.textContent = dirty ? '未保存・保存中…' : '保存中…';
    status.style.backgroundColor = '#fef3c7';
    status.style.color = '#92400e';
    status.style.border = '1px solid #f59e0b';
  } else if (hmwMemberCommentSaveState.status === 'error') {
    status.textContent = `未保存・保存失敗: ${hmwMemberCommentSaveState.error}`;
    status.style.backgroundColor = '#fee2e2';
    status.style.color = '#991b1b';
    status.style.border = '1px solid #ef4444';
  } else if (dirty) {
    status.textContent = '未保存';
    status.style.backgroundColor = '#fef3c7';
    status.style.color = '#92400e';
    status.style.border = '1px solid #f59e0b';
  } else {
    status.textContent = hmwMemberCommentSaveState.savedAt
      ? `保存済み（${hmwMemberCommentSaveState.savedAt}）`
      : '保存済み';
    status.style.backgroundColor = '#dcfce7';
    status.style.color = '#166534';
    status.style.border = '1px solid #22c55e';
  }
}

function bindMemberCommentSaveFeedback(member) {
  const input = document.getElementById('edit-m-note');
  if (!input || !member) return;
  if (String(hmwMemberCommentSaveState.memberId) !== String(member.id)) {
    hmwMemberCommentSaveState = {
      memberId: member.id,
      savedValue: String(member.comment || '').trim(),
      savedAt: '',
      status: 'saved',
      error: ''
    };
  }
  if (!input.dataset.hmwCommentSaveBound) {
    input.dataset.hmwCommentSaveBound = '1';
    input.addEventListener('input', () => {
      hmwMemberCommentSaveState.status = 'dirty';
      hmwMemberCommentSaveState.error = '';
      updateMemberCommentSaveFeedback();
    });
  }
  updateMemberCommentSaveFeedback();
}

function confirmMemberCommentLeave() {
  if (!hasUnsavedMemberComment()) return true;
  if (!confirm('全体希望・一言に未保存の変更があります。保存せずに破棄して移動しますか？')) {
    return false;
  }
  const member = state.members.find(m =>
    String(m.id) === String(hmwMemberCommentSaveState.memberId)
  );
  if (member) member.comment = hmwMemberCommentSaveState.savedValue;
  const input = document.getElementById('edit-m-note');
  if (input) input.value = hmwMemberCommentSaveState.savedValue;
  hmwMemberCommentSaveState.status = 'saved';
  hmwMemberCommentSaveState.error = '';
  updateMemberCommentSaveFeedback();
  return true;
}

window.addEventListener('beforeunload', event => {
  if (!hasUnsavedMemberComment()) return;
  event.preventDefault();
  event.returnValue = '';
});

function openInlineEdit(id) {
  if (!requireDiscordLogin('名簿の編集')) return;
  if (!confirmMemberCommentLeave()) return;
  state.editingMemberId = id;
  renderMembersTable();
  const m = state.members.find(x => x.id === id);
  if (m && Array.isArray(m.subChars)) {
    m.subChars.forEach(s => addSubCharRow('edit-sub-container', s, m));
  }
}

function cancelInlineEdit(id) {
  if (String(state.editingMemberId || '') === String(id) && !confirmMemberCommentLeave()) return;
  state.editingMemberId = null;
  renderMembersTable();
}

async function saveInlineEdit(id) {
  if (!requireDiscordLogin('名簿の編集保存')) return;
  const m = state.members.find(x => x.id === id);
  if (!m || !canEditMember(m)) return;
  const n = document.getElementById('edit-m-name')?.value?.trim() || '';
  if (!n) return showToast('⚠️ メインキャラ名を入力してください');
  const sNameEl = document.getElementById('edit-m-search');
  const mainSearchName = sNameEl ? sNameEl.value.trim() : String(m.searchName || '');
  const mainServer = readServerFormData(
    document.getElementById('edit-m-server'),
    document.getElementById('edit-m-server-custom'),
    mainSearchName
  );
  if (!mainServer) return showToast('⚠️ その他サーバーを選択した場合はリージョンIDまたはURLを入力してください');
  const mainFaction = normalizeFactionIdentifier(document.getElementById('edit-m-faction')?.value || 'elyos');
  const previousMainRegion = getShugoServerIdentifier(m);
  const previousMainFaction = normalizeFactionIdentifier(m.faction);
  const memberCommentInput = document.getElementById('edit-m-note');
  if (!memberCommentInput) return showToast('⚠️ 一言コメント欄が見つかりません');
  const updatedMember = withShugoServerMetadata({
    ...m,
    ...mainServer,
    faction: mainFaction,
    name: n,
    searchName: mainSearchName
  });
  const nextMainRegion = getShugoServerIdentifier(updatedMember);
  if (
    normalizeServerComparisonKey(previousMainRegion) !== normalizeServerComparisonKey(nextMainRegion) ||
    previousMainFaction !== mainFaction
  ) {
    updatedMember.gs = '';
    updatedMember.cp = '';
    updatedMember.cpError = false;
    updatedMember.cpUpdatedAt = '';
  }
  updatedMember.mainJob = normalizeJob(document.getElementById('edit-m-job')?.value || 'グラ');
  updatedMember.mainTeam = document.getElementById('edit-m-team')?.value || 'aka';
  updatedMember.comment = memberCommentInput.value.trim();
  const subs = [];
  const nameOccurrences = new Map();
  let invalidSubServer = false;
  document.querySelectorAll('#edit-sub-container .sub-row').forEach(r => {
    const subName = r.querySelector('.s-name').value.trim() || `${n}(サブ)`;
    const subSearchInput = r.querySelector('.s-search');
    const subSearch = subSearchInput ? subSearchInput.value.trim() : String(r.dataset.originalSearchName || '');
    const subServer = readServerFormData(
      r.querySelector('.s-server'),
      r.querySelector('.s-server-custom'),
      subSearch
    );
    if (!subServer) {
      invalidSubServer = true;
      return;
    }
    const subFaction = normalizeFactionIdentifier(r.querySelector('.s-faction').value);
    const nameKey = subName.normalize('NFKC').toLocaleLowerCase();
    const matchingSubs = (m.subChars || []).filter(old =>
      String(old.name || '').trim().normalize('NFKC').toLocaleLowerCase() === nameKey
    );
    const occurrence = nameOccurrences.get(nameKey) || 0;
    nameOccurrences.set(nameKey, occurrence + 1);
    const rowRegion = getShugoServerIdentifier({ ...subServer, searchName: subSearch }, updatedMember);
    const prevSub = (rowRegion
      ? matchingSubs.find(old =>
          normalizeServerComparisonKey(getShugoServerIdentifier(old, m) || previousMainRegion) ===
            normalizeServerComparisonKey(rowRegion) &&
          normalizeFactionIdentifier(old.faction || m.faction) === subFaction
        )
      : null) || matchingSubs[occurrence] || matchingSubs[0];
    const previousSubRegion = prevSub
      ? (getShugoServerIdentifier(prevSub, m) || previousMainRegion)
      : '';
    const keepSubStats = Boolean(prevSub &&
      normalizeServerComparisonKey(previousSubRegion) === normalizeServerComparisonKey(rowRegion) &&
      normalizeFactionIdentifier(prevSub.faction || m.faction) === subFaction);
    subs.push(withShugoServerMetadata({
      ...(prevSub || {}),
      name: subName,
      faction: subFaction,
      ...subServer,
      searchName: subSearch,
      job: normalizeJob(r.querySelector('.s-job').value),
      team: r.querySelector('.s-team').value,
      gs: keepSubStats ? prevSub.gs : '',
      cp: keepSubStats ? prevSub.cp : '',
      cpError: keepSubStats ? prevSub.cpError : false,
      cpUpdatedAt: keepSubStats ? prevSub.cpUpdatedAt : ''
    }, updatedMember));
  });
  if (invalidSubServer) return showToast('⚠️ サブキャラのその他サーバーにリージョンIDまたはURLを入力してください');
  updatedMember.subChars = subs;
  Object.assign(m, updatedMember);
  const commentToSave = updatedMember.comment;
  hmwMemberCommentSaveState.status = 'saving';
  hmwMemberCommentSaveState.error = '';
  const saveButton = document.querySelector('[data-hmw-comment-save]');
  if (saveButton) saveButton.disabled = true;
  updateMemberCommentSaveFeedback();
  const result = await saveToGAS('members');
  if (saveButton) saveButton.disabled = false;
  if (result && result.ok === true) {
    state.editingMemberId = null;
    hmwMemberCommentSaveState.savedValue = updatedMember.comment;
    hmwMemberCommentSaveState.savedAt = new Date().toLocaleTimeString('ja-JP', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
    hmwMemberCommentSaveState.status = 'saved';
    hmwMemberCommentSaveState.error = '';
    updateMemberCommentSaveFeedback();
    showToast(`✔ 「${n}」の情報を更新しました`);
  } else {
    state.editingMemberId = id;
    const commentInput = document.getElementById('edit-m-note');
    if (commentInput) commentInput.value = commentToSave;
    hmwMemberCommentSaveState.status = 'error';
    hmwMemberCommentSaveState.error = String(
      result && (result.error || result.reason || (result.conflict && '他の更新と競合しました')) ||
      '保存結果を確認できませんでした'
    );
    updateMemberCommentSaveFeedback();
    showToast(`⚠️ 保存に失敗しました: ${hmwMemberCommentSaveState.error}`);
  }
}

function deleteMember(id) {
  if (!requireDiscordLogin('名簿の削除')) return;
  const m = state.members.find(x => x.id === id);
  if (m && canEditMember(m) && confirm(`「${m.name}」を削除しますか？`)) {
    if (state.editingMemberId === id) state.editingMemberId = null;
    if (!pendingDeletedMemberIds.includes(id)) pendingDeletedMemberIds.push(id);
    state.members = state.members.filter(x => x.id !== id);
    saveToGAS('members');
  }
}

function renderMembersTable() {
  applyMembersSpacingStyle();
  const toggleRegBtn = document.getElementById('toggle-reg-btn');
  const regDrawer = document.getElementById('reg-drawer');
  let regNotice = document.getElementById('discord-only-member-notice');
  if (!isDiscordUser()) {
    if (toggleRegBtn) toggleRegBtn.style.display = 'none';
    if (regDrawer) regDrawer.style.display = 'none';
    if (!regNotice && toggleRegBtn && toggleRegBtn.parentNode) {
      regNotice = document.createElement('div');
      regNotice.id = 'discord-only-member-notice';
      regNotice.className = 'mini-note mb-12';
      regNotice.textContent = '🔒 名簿の登録・編集・削除はDiscordログイン限定です（合言葉入室は閲覧・予定入力のみ）。';
      toggleRegBtn.parentNode.insertBefore(regNotice, toggleRegBtn);
    }
  } else {
    if (toggleRegBtn) toggleRegBtn.style.display = '';
    if (regNotice) regNotice.remove();
  }

  const badgeEl = document.getElementById('member-count-badge');
  if (badgeEl) badgeEl.textContent = `${state.members.length}名登録中`;

  const roleCnt = { tank: 0, heal: 0, buff: 0, dps: 0 };
  state.members.forEach(m => { roleCnt[getJobRole(m.mainJob)] += 1; });
  const sumEl = document.getElementById('member-role-summary');
  if (sumEl) {
    const cpBtnHtml = isAdminUser()
      ? `<button type="button" class="btn btn-sm" id="update-all-cp-btn" style="margin-left:auto;" onclick="requestUpdateAllCP()">🔄 全員CP最新化</button>`
      : '';
    sumEl.innerHTML = `<span>📊 役割バランス（メイン職）：</span>
      <span class="job-badge job-tank">🛡 盾 ${roleCnt.tank}名</span>
      <span class="job-badge job-heal">💚 治癒 ${roleCnt.heal}名</span>
      <span class="job-badge job-buff">💛 支援 ${roleCnt.buff}名</span>
      <span class="job-badge job-dps">⚔️ 火力 ${roleCnt.dps}名</span>
      ${cpBtnHtml}`;
  }

  const teamOrder = { aka: 1, shiro: 2, niji: 3, none: 4, nohelp: 5 };
  const sorted = [...state.members].sort((a, b) => (teamOrder[a.mainTeam] || 9) - (teamOrder[b.mainTeam] || 9));
  const jobFilter = state.memberJobFilter || 'all';
  const query = String(state.memberSearchQuery || '').trim().toLowerCase();

  const list = sorted.filter(m => {
    const teamOk = state.memberFilter === 'all'
      || m.mainTeam === state.memberFilter
      || (m.subChars || []).some(s => s.team === state.memberFilter);
    if (!teamOk) return false;

    const jobOk = jobFilter === 'all'
      || normalizeJob(m.mainJob) === jobFilter
      || (m.subChars || []).some(s => normalizeJob(s.job) === jobFilter);
    if (!jobOk) return false;

    if (!query) return true;
    const haystack = [
      m.name,
      m.searchName,
      m.comment,
      m.mainJob,
      ...(m.subChars || []).flatMap(s => [s.name, s.searchName, s.job])
    ].filter(Boolean).join(' ').toLowerCase();
    return haystack.includes(query);
  });

  const rowsHtml = list.map((m) => {
    const tm = TEAM_META[m.mainTeam] || TEAM_META.aka;
    const isMine = state.user && String(m.discordId) === String(state.user.id);
    const edit = canEditMember(m);
    const claim = !m.discordId && state.user && state.user.type === 'discord';
    const mainStatsHtml = formatCharStatsHtml(
      m.name, m.gs, m.cp, m.searchName, m.cpError, getShugoServerIdentifier(m), m.faction
    );

    const subItems = (m.subChars || []).map(s => {
      const hTeam = s.team && TEAM_META[s.team]
        ? `<span class="help-team-tag">${TEAM_META[s.team].icon}${TEAM_META[s.team].n}${['aka', 'shiro', 'niji'].includes(s.team) ? 'ヘルプ' : ''}</span>`
        : '';
      const subStatsHtml = formatCharStatsHtml(
        s.name, s.gs, s.cp, s.searchName, s.cpError, getShugoServerIdentifier(s, m), s.faction || m.faction
      );
      return `<div class="hmw-mr-sub-item"><span class="hmw-mr-sub-name">└ ${s.name}</span>${formatJobBadge(s.job)}${hTeam}${subStatsHtml}</div>`;
    }).join('');
    const subBlock = subItems ? `<div class="hmw-mr-subs">${subItems}</div>` : '';

    let editForm = '';
    if (state.editingMemberId === m.id) {
      const currentMainJob = normalizeJob(m.mainJob);
      const jobOpts = JOB_LIST.map(j => `<option value="${j}" ${currentMainJob === j ? 'selected' : ''}>${getJobFullName(j)}</option>`).join('');
      editForm = `<div class="inline-edit-box hmw-mr-edit">
        <strong class="block mb-6">✏ メンバー情報・サブキャラ編集</strong>
        <div class="admin-grid mb-6">
          <input type="text" id="edit-m-name" value="${m.name}" placeholder="メイン表示名">
          <input type="text" id="edit-m-search" data-server-extra value="${m.searchName || ''}" placeholder="検索用ゲーム内名/URL">
          ${renderFactionControl(m.faction, 'edit-m-faction')}
          ${renderServerControls(m.faction, getRawShugoServerValue(m), 'edit-m-server', 'edit-m-server-custom')}
          <select id="edit-m-job">${jobOpts}</select>
          <select id="edit-m-team">
            <option value="aka" ${m.mainTeam === 'aka' ? 'selected' : ''}>🔴 紅組</option>
            <option value="shiro" ${m.mainTeam === 'shiro' ? 'selected' : ''}>⚪ 白組</option>
            <option value="niji" ${m.mainTeam === 'niji' ? 'selected' : ''}>🌈 虹組</option>
            <option value="none" ${(m.mainTeam === 'none' || m.mainTeam === 'nohelp') ? 'selected' : ''}>🌿 未所属</option>
          </select>
          <input type="text" id="edit-m-note" value="${m.comment || ''}" placeholder="一言コメント">
        </div>
        <div id="edit-sub-container" class="mb-6"></div>
        <div class="btn-row">
          <button type="button" class="btn-glass" onclick="addSubCharRow('edit-sub-container')">＋ サブ追加</button>
          <button type="button" class="btn btn-sm" data-hmw-comment-save onclick="saveInlineEdit('${m.id}')">保存する ✔</button>
          <button type="button" class="btn-glass" onclick="cancelInlineEdit('${m.id}')">キャンセル</button>
        </div>
      </div>`;
    }

    const metaNote = m.comment
      ? `<div class="hmw-mr-note">${m.comment} <span class="hmw-mr-auth">${m.discordId ? '🔗連携済' : '📝代理'}</span></div>`
      : `<div class="hmw-mr-note is-empty-note">${m.discordId ? '🔗連携済' : '📝代理登録'}</div>`;

    return `<div class="hmw-member-row${isMine ? ' is-my-row' : ''}" data-team="${m.mainTeam || 'aka'}">
      <div class="hmw-mr-main">
        <div class="hmw-mr-top">
          <span class="hmw-mr-name">${m.name}</span>
          ${formatJobBadge(m.mainJob)}
          ${isMine ? '<span class="my-self-tag">自分</span>' : ''}
          <span class="hmw-mr-stats">${mainStatsHtml}</span>
        </div>
        ${subBlock}
        ${metaNote}
      </div>
      <div class="hmw-mr-side">
        <span class="hmw-mr-team">${tm.icon} ${tm.n}</span>
        <div class="btn-row hmw-mr-actions">
          ${claim ? `<button type="button" class="btn-glass hmw-claim-btn" onclick="claimMember('${m.id}')">🔗自分にする</button>` : ''}
          ${edit ? `<button type="button" class="btn-glass" onclick="openInlineEdit('${m.id}')">編集</button><button type="button" class="del-btn" onclick="deleteMember('${m.id}')">削除</button>` : ''}
        </div>
      </div>
      ${editForm}
    </div>`;
  }).join('');

  const allMembersEl = document.getElementById('all-members');
  if (allMembersEl) {
    allMembersEl.innerHTML = `<div class="hmw-members-list">${rowsHtml || '<div class="mini-note">まだメンバーが登録されていません</div>'}</div>`;
  }
  bindFactionServerPair(
    document.getElementById('edit-m-faction'),
    document.getElementById('edit-m-server'),
    document.getElementById('edit-m-server-custom'),
    document.getElementById('edit-m-search')
  );
  bindMemberCommentSaveFeedback(
    state.members.find(member => String(member.id) === String(state.editingMemberId))
  );
}

function renderAdminPanel() {
  const box = document.getElementById('admin-panel-box');
  if (!box) return;
  box.style.display = isAdminUser() ? 'block' : 'none';
  if (!isAdminUser()) return;
  const fixed = CONFIG.ADMIN_DISCORD_IDS.map((id, i) => `<div class="log-item"><span>👑 初期管理者${i + 1} (${id})</span><span class="t-chip">固定</span></div>`).join('');
  const dyn = state.admins.map(a => `<div class="log-item"><span>👑 ${a.label} (${a.id})</span><button type="button" class="del-btn" onclick="state.admins=state.admins.filter(x=>x.id!=='${a.id}'); saveToGAS('admins')">解除</button></div>`).join('');
  document.getElementById('admin-list').innerHTML = fixed + dyn;
}
function renderWeekScopeHint(tKey) {
  const target = document.getElementById('week-scope-hint');
  if (!target) return;
  const curRun = getActiveRun(tKey || state.curT);
  const scopes = ['今週', '来週', '3週目'];
  target.innerHTML = scopes.map(sc => {
    const days = getCurrentCycleDays(sc);
    const activeCls = curRun.weekScope === sc ? 'is-active' : '';
    return `<span class="scope-chip ${activeCls}" data-scope="${sc}">${getScopeDisplayName(sc)} ${days[0].label}〜${days[6].label}</span>`;
  }).join('');
}
function getMissingOwnersForScope(tKey, scope) {
  const run = getActiveRun(tKey || state.curT);
  const days = getCurrentCycleDays(scope);
  const activeDayIndices = days.map((d, i) => (!d.isPast ? i : -1)).filter(i => i !== -1);
  const slots = run.slots || [];
  const hasAssigned = slots.some(Boolean);
  if (!hasAssigned || activeDayIndices.length === 0) {
    return { hasAssigned, hasActiveDays: activeDayIndices.length > 0, missingLabels: [] };
  }

  const bucket = (run.weekBuckets && run.weekBuckets[scope]) || run;
  const schedule = (bucket && bucket.schedule) || run.schedule || {};

  const ownerMap = new Map();
  slots.forEach((slotName, idx) => {
    if (!slotName) return;
    const owner = getOwnerKeyFromSlot(slotName) || `slot_${idx}`;
    const row = schedule[idx] || {};
    const hasAny = activeDayIndices.some(dIdx => Boolean(row[dIdx]));
    const prev = ownerMap.get(owner) || { label: slotName, hasAny: false };
    ownerMap.set(owner, { label: prev.label, hasAny: prev.hasAny || hasAny });
  });

  const missingLabels = [];
  ownerMap.forEach((info) => {
    if (!info.hasAny) missingLabels.push(info.label);
  });
  return { hasAssigned, hasActiveDays: true, missingLabels };
}

function getScopeMissingCount(tKey, scope) {
  return getMissingOwnersForScope(tKey, scope).missingLabels.length;
}

function renderWeekScopeBadges(tKey) {
  const targetKey = tKey || state.curT;
  const run = getActiveRun(targetKey);
  document.querySelectorAll('[data-scope-badge]').forEach(el => {
    const scope = el.dataset.scopeBadge;
    const assignedCount = (run.slots || []).filter(Boolean).length;
    if (assignedCount === 0) {
      el.textContent = '未配置';
      el.className = 'week-scope-badge is-empty';
      return;
    }
    const missing = getScopeMissingCount(targetKey, scope);
    if (missing > 0) {
      el.textContent = `未入力 ${missing}名`;
      el.className = 'week-scope-badge is-warn';
    } else {
      el.textContent = '入力済';
      el.className = 'week-scope-badge is-ok';
    }
  });
}

function initMatrixCursorHint() {
  if (document.documentElement.dataset.hmwCursorHintBound === '1') return;
  if (!window.matchMedia || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  document.documentElement.dataset.hmwCursorHintBound = '1';

  const tip = document.createElement('div');
  tip.id = 'hmw-cursor-hint';
  tip.hidden = true;
  document.body.appendChild(tip);

  let activeTarget = null;
  document.addEventListener('pointermove', (e) => {
    const rudraPage = document.getElementById('rudra');
    if (!rudraPage || !rudraPage.classList.contains('active')) {
      tip.hidden = true;
      activeTarget = null;
      return;
    }
    const target = e.target && e.target.closest ? e.target.closest('#matrix-body [data-hmw-hint]') : null;
    if (!target || document.getElementById('hmw-matrix-picker') || document.querySelector('.rudra-sheet-backdrop, #hmw-decide-modal')) {
      tip.hidden = true;
      activeTarget = null;
      return;
    }
    if (target !== activeTarget) {
      activeTarget = target;
      tip.textContent = target.dataset.hmwHint || '';
    }
    tip.hidden = !tip.textContent;
    if (!tip.hidden) {
      const pad = 14;
      let left = e.clientX + pad;
      let top = e.clientY + pad;
      const w = tip.offsetWidth || 180;
      const h = tip.offsetHeight || 28;
      if (left + w > window.innerWidth - 8) left = e.clientX - w - pad;
      if (top + h > window.innerHeight - 8) top = e.clientY - h - pad;
      tip.style.left = Math.max(8, left) + 'px';
      tip.style.top = Math.max(8, top) + 'px';
    }
  }, { passive: true });
  document.addEventListener('pointerleave', () => { tip.hidden = true; activeTarget = null; });
}

function renderAll() {
  renderHomeAndOverview();
  renderRaidBoard();
  renderMembersTable();
  renderAdminPanel();
}

// === 7. 履歴復元（戻る/進む対応）・募集文生成 ===
function restoreInitialRoute() {
  const rawHash = location.hash.replace('#', '');
  let nextPage = state.curPage;
  let nextTeam = state.curT;
  if (rawHash && !rawHash.includes('access_token') && !rawHash.includes('error')) {
    if (rawHash.startsWith('rudra-')) {
      const teamKey = rawHash.replace('rudra-', '');
      if (TEAM_META[teamKey]) {
        nextTeam = teamKey;
        nextPage = 'rudra';
      }
    } else if (document.getElementById(rawHash)) {
      nextPage = rawHash;
    }
  }
  if ((nextPage !== state.curPage || nextTeam !== state.curT) && !confirmMemberCommentLeave()) return;
  if (rawHash && !rawHash.includes('access_token') && !rawHash.includes('error')) {
    if (rawHash.startsWith('rudra-')) {
      const tPart = rawHash.replace('rudra-', '');
      if (TEAM_META[tPart]) state.curT = tPart;
      state.curPage = 'rudra';
    } else if (document.getElementById(rawHash)) {
      state.curPage = rawHash;
    }
  }
  applyHistoryState(state.curPage, state.curT, true);
  if (state.curPage && state.curPage !== 'home') {
    showPage(state.curPage, true);
  }
}

window.addEventListener('popstate', (e) => {
  if (!confirmMemberCommentLeave()) {
    applyHistoryState(state.curPage, state.curT, true);
    return;
  }
  const st = e.state;
  if (st && st.page) {
    if (st.page === 'rudra' && st.team && TEAM_META[st.team]) {
      selectTeam(st.team, true);
    }
    showPage(st.page, true);
  } else {
    restoreInitialRoute();
  }
});

function formatRecruitSlot(s, idx, prefs, prefShort) {
  if (!s) return '（空き枠）';
  const tag = prefShort[prefs[String(idx)]] ? `[${prefShort[prefs[String(idx)]]}]` : '';
  return `${s}${tag}`;
}

function buildRecruitText() {
  const r = getActiveRun(state.curT);
  const tm = TEAM_META[state.curT];
  const prefs = (r && r.diffPrefs && typeof r.diffPrefs === 'object') ? r.diffPrefs : {};
  const prefShort = { '簡単': '簡単', '普通': '普通', '難しい': '難しい', 'イージー': '簡単', 'ノーマル': '普通', 'ハード': '難しい' };
  const pt1 = r.slots.slice(0, 5).map((s, i) => `${i === 0 ? '👑' : (i + 1) + '.'}${formatRecruitSlot(s, i, prefs, prefShort)}`).join(' / ');
  const pt2 = r.slots.slice(5, 10).map((s, i) => `${i + 1}.${formatRecruitSlot(s, i + 5, prefs, prefShort)}`).join(' / ');
  const spots = r.spots || [];
  const spotLine = spots.length ? `\n🤝外部助っ人：${spots.map(sp => `${sp.name}(${sp.role || '自由'}${sp.server ? '@' + sp.server : ''})`).join(' / ')}` : '';
  const filledCount = r.slots.filter(Boolean).length + spots.length;
  const emptyCount = Math.max(0, 10 - filledCount);
  const statusTag = emptyCount > 0 ? `【現在 ${filledCount}/10名・残り空き${emptyCount}枠】` : `【満員御礼 10/10名】`;
  const missingInfo = typeof getMissingOwnersForScope === 'function'
    ? getMissingOwnersForScope(state.curT, r.weekScope)
    : null;
  const missingLine = (missingInfo && missingInfo.hasActiveDays && missingInfo.missingLabels.length > 0)
    ? `\n⏳未入力(${missingInfo.missingLabels.length}名)：${missingInfo.missingLabels.slice(0, 4).join(' / ')}${missingInfo.missingLabels.length > 4 ? ' ほか' : ''}`
    : '';

  return `【AION2 天族・アリエル鯖】レギオン【向日葵】${tm.n}（${r.weekScope}）${statusTag}\n📅 予定：${r.date}\n🛡️ 第1PT：${pt1}\n⚔️ 第2PT：${pt2}${spotLine}${missingLine}\nよろしくお願いします🌻`;
}

function buildDecidedNoticeText() {
  const r = getActiveRun(state.curT);
  const slots = Array.isArray(r.slots) ? r.slots : [];
  const spots = Array.isArray(r.spots) ? r.spots : [];
  const lines = [`📅 開催日時：${r.date}`];
  let emptyCount = 0;

  for (let ptIndex = 0; ptIndex < 2; ptIndex++) {
    lines.push(`第${ptIndex + 1}PT`);
    for (let slotIndex = ptIndex * 5; slotIndex < ptIndex * 5 + 5; slotIndex++) {
      const slot = String(slots[slotIndex] || '').trim();
      if (!slot) {
        emptyCount++;
        continue;
      }
      const match = slot.match(/^(.*?)(?:\(([^()]*)\)|（([^（）]*)）)\s*$/);
      const characterName = (match ? match[1] : slot).trim();
      const role = match ? (match[2] || match[3] || '').trim() : '';
      const fullRole = role
        ? (typeof getJobFullName === 'function' ? getJobFullName(role) : normalizeJob(role))
        : '';
      lines.push(fullRole ? `${characterName} ${fullRole}` : characterName);
    }
  }

  if (spots.length > 0) {
    lines.push('外部助っ人');
    spots.forEach(sp => {
      if (!sp || !sp.name) return;
      const fullRole = sp.role
        ? (typeof getJobFullName === 'function' ? getJobFullName(sp.role) : normalizeJob(sp.role))
        : '';
      const srv = sp.server ? `@${sp.server}` : '';
      lines.push(`${sp.name}${srv}${fullRole ? ` ${fullRole}` : ''}`);
    });
  }

  const remaining = Math.max(0, emptyCount - spots.length);
  if (remaining > 0) lines.push(`@${remaining}`);
  return lines.join('\n');
}

window.addEventListener('DOMContentLoaded', () => {
  applyMembersSpacingStyle();
  loadLocalBackup();
  initSeasonalTheme();
  const heroArt = document.querySelector('#home .hero-art');
  if (heroArt && heroArt.dataset.hmwPopBound !== '1') {
    heroArt.dataset.hmwPopBound = '1';
    heroArt.addEventListener('click', () => {
      heroArt.classList.remove('is-popping');
      void heroArt.offsetWidth;
      heroArt.classList.add('is-popping');
      const msgs = ['🌻 今日も楽しいAION2を！', '✨ ひまわりパワー充電中！', '🪽 アリエル天族、今日も元気に！'];
      showToast(msgs[Math.floor(Math.random() * msgs.length)]);
    });
  }
  initAuth();
  restoreInitialRoute();
  updateClock();
  setInterval(updateClock, 1000);
  renderAll();
  initMatrixCursorHint();

  document.getElementById('discord-login-btn').onclick = startDiscordLogin;
  document.getElementById('unlock-btn').onclick = () => loginWithPassword(document.getElementById('pass-input').value.trim());
  document.getElementById('pass-input').onkeydown = e => { if (e.key === 'Enter') document.getElementById('unlock-btn').click(); };
  document.getElementById('theme-toggle-btn').onclick = () => document.body.classList.toggle('night');
  document.getElementById('logout-btn').onclick = () => { localStorage.removeItem('himawari_session'); location.reload(); };
  document.querySelectorAll('[data-page]').forEach(el => el.onclick = () => showPage(el.dataset.page));
  document.getElementById('scroll-top-btn').onclick = () => window.scrollTo({ top: 0, behavior: 'smooth' });

  const toggleAdminBtn = document.getElementById('toggle-admin-btn');
  if (toggleAdminBtn) {
    toggleAdminBtn.onclick = () => {
      const d = document.getElementById('admin-drawer');
      const adminPill = document.getElementById('admin-action-pill');
      if (!d || !adminPill) return;
      const open = d.style.display === 'none';
      d.style.display = open ? 'block' : 'none';
      adminPill.textContent = open ? '閉じる ▴' : '開く ▾';
    };
  }
  document.querySelectorAll('.week-scope-btn').forEach(btn => {
    btn.onclick = () => {
      const scope = btn.dataset.wscope;
      if (!scope || !WEEK_SCOPES.includes(scope)) return;
      const td = state.raids[state.curT];
      const runIdx = td ? td.curRun : 0;
      const run = getActiveRun(state.curT);
      if (run.weekScope !== scope && !confirmMemberCommentLeave()) return;
      syncRunWeekBucket(run, 'save');
      run.weekScope = scope;
      setLocalViewWeek(state.curT, runIdx, scope);
      syncRunWeekBucket(run, 'load');
      saveLocalBackup();
      renderAll();
      updateClock();
      showToast(`📅 ${scope}の予定表に切り替えました`);
    };
  });
  const _el_set_decided_btn = document.getElementById('set-decided-btn');
  if (_el_set_decided_btn) _el_set_decided_btn.onclick = () => {
    if (!requireDiscordLogin('決定状態の切替')) return;
    const r = getActiveRun(state.curT);
    const td = state.raids[state.curT];
    const prevDecided = Boolean(r.decided);
    r.decided = true;
    syncRunWeekBucket(r, 'save');
    renderAll();
    hmwEnqueueRaidPatch({
      op: 'setDecision',
      teamKey: state.curT,
      runIdx: td ? td.curRun : 0,
      weekScope: r.weekScope,
      expectedDecided: prevDecided,
      decided: true
    });
    void hmwFlushRaidPatches();
  };
  const _el_set_pending_btn = document.getElementById('set-pending-btn');
  if (_el_set_pending_btn) _el_set_pending_btn.onclick = () => {
    if (!requireDiscordLogin('決定状態の切替')) return;
    const r = getActiveRun(state.curT);
    const td = state.raids[state.curT];
    const prevDecided = Boolean(r.decided);
    const prevDate = r.date;
    r.decided = false;
    r.date = '未定（下の1週間予定一覧から決定）';
    syncRunWeekBucket(r, 'save');
    renderAll();
    hmwEnqueueRaidPatch({
      op: 'setDecision',
      teamKey: state.curT,
      runIdx: td ? td.curRun : 0,
      weekScope: r.weekScope,
      expectedDate: prevDate,
      expectedDecided: prevDecided,
      decided: false,
      date: r.date
    });
    void hmwFlushRaidPatches();
  };
  document.getElementById('save-datetime-btn').onclick = () => {
    if (!requireDiscordLogin('開催日時の保存')) return;
    const v = document.getElementById('raid-datetime-input').value.trim();
    if (!v) return;
    const r = getActiveRun(state.curT);
    const td = state.raids[state.curT];
    const prevDecided = Boolean(r.decided);
    const prevDate = r.date;
    r.date = v;
    r.decided = true;
    syncRunWeekBucket(r, 'save');
    renderAll();
    hmwEnqueueRaidPatch({
      op: 'setDecision',
      teamKey: state.curT,
      runIdx: td ? td.curRun : 0,
      weekScope: r.weekScope,
      expectedDate: prevDate,
      expectedDecided: prevDecided,
      decided: true,
      date: v
    });
    void hmwFlushRaidPatches();
    updateClock();
  };
  const _completeBtn = document.getElementById('complete-toggle-btn');
  if (_completeBtn) _completeBtn.onclick = () => toggleTeamWeekDone(state.curT);
  const _viewDoneBtn = document.getElementById('view-done-thisweek-btn');
  if (_viewDoneBtn) {
    _viewDoneBtn.onclick = () => {
      const r = getActiveRun(state.curT);
      const td = state.raids[state.curT];
      if (!r || !td) return;
      syncRunWeekBucket(r, 'save');
      if (r.weekScope === '今週') {
        state._allowDoneThisWeekView[state.curT] = false;
        r.weekScope = '来週';
      } else {
        state._allowDoneThisWeekView[state.curT] = true;
        r.weekScope = '今週';
      }
      setLocalViewWeek(state.curT, td.curRun, r.weekScope);
      syncRunWeekBucket(r, 'load');
      renderAll();
      updateClock();
    };
  }
  document.getElementById('add-run-btn').onclick = () => {
    if (!requireDiscordLogin('回数タブの追加')) return;
    const td = state.raids[state.curT];
    const diff = getActiveRun(state.curT).diff;
    td.runs.push(createEmptyRun(diff, td.runs.length + 1));
    td.curRun = td.runs.length - 1;
    renderAll();
    hmwEnqueueRaidPatch({ op: 'addRun', teamKey: state.curT, diff: diff });
    void hmwFlushRaidPatches();
  };
  document.getElementById('reset-week-btn').onclick = () => {
    if (!requireDiscordLogin('週間リセット')) return;
    if (state.isSyncing) return showToast('⏳ 同期処理中です。完了後に操作してください');
    const teamName = TEAM_META[state.curT].n;
    const msg = [
      '【⚠️ 週間完全リセット】',
      `${teamName}のPT配置・日程・メモ・決定状態をすべて初期化します。`,
      '必要なら先に「募集文コピー」や「確定告知をコピー」で控えてください。実行しますか？'
    ].join('\n');
    if (confirm(msg)) {
      try {
        localStorage.setItem('hmw_last_before_reset_v1', JSON.stringify({
          savedAt: new Date().toISOString(),
          team: state.curT,
          raids: state.raids
        }));
      } catch (e) {}
      for (let i = hmwPendingRaidPatches.length - 1; i >= 0; i--) {
        if (hmwPendingRaidPatches[i].teamKey === state.curT) hmwPendingRaidPatches.splice(i, 1);
      }
      Array.from(hmwPendingScheduleEdits.values()).forEach(edit => {
        if (edit.tKey === state.curT) hmwPendingScheduleEdits.delete(hmwScheduleCellKey(edit));
      });
      state.raids[state.curT] = { curRun: 0, runs: [createEmptyRun('', 1)] };
      saveToGAS('raids', { allowRaidReset: true });
      updateClock();
      if (typeof window.hmwSetSyncStatus === 'function') {
        window.hmwSetSyncStatus('synced', 'リセット反映済み');
      }
    }
  };
  window.getMembers = function () {
    return state.members;
  };

  window.assignRudraSlot = function (ctx, entry) {
    if (!requireDiscordLogin('PT枠への配置')) return false;
    const tKey = ctx && ctx.groupKey ? ctx.groupKey : state.curT;
    const td = state.raids[tKey];
    if (!td || !Array.isArray(td.runs)) return false;
    const runIdx = Number(ctx && ctx.runIndex != null ? ctx.runIndex : td.curRun);
    const run = td.runs[runIdx] || td.runs[td.curRun];
    if (!run) return false;

    const slotIdx = Number(ctx && ctx.slotIndex != null ? ctx.slotIndex : 0);
    const label = entry && entry.job ? `${entry.name}(${normalizeJob(entry.job)})` : String((entry && entry.name) || '');
    if (!label) return false;

    const dupIdx = findDuplicateOwnerSlotIndex(run.slots, slotIdx, label);
    if (dupIdx !== -1) {
      alert(`⚠️ 同一アカウント重複禁止：\nこの組にすでに「${run.slots[dupIdx]}」が配置されています。`);
      return false;
    }

    const expectedPrev = run.slots[slotIdx] || '';
    run.slots[slotIdx] = label;
    hmwEnqueueRaidPatch({
      op: 'setSlot',
      teamKey: tKey,
      runIdx: runIdx,
      slotIdx: slotIdx,
      expectedPrev: expectedPrev,
      value: label
    });
    void hmwFlushRaidPatches();
    return true;
  };

  window.upsertMember = function (memberPatch) {
    if (!requireDiscordLogin('名簿の登録・更新')) return null;
    if (!memberPatch || !memberPatch.name) return null;
    const idx = state.members.findIndex((m) =>
      (memberPatch.id && m.id === memberPatch.id) ||
      (memberPatch.discordId && m.discordId && String(m.discordId) === String(memberPatch.discordId)) || m.name === memberPatch.name
    );
    const normalized = {
      id: memberPatch.id || `m_${Date.now()}`,
      name: memberPatch.name,
      mainJob: normalizeJob(memberPatch.job || memberPatch.mainJob || 'グラ'),
      mainTeam: normalizeTeamKey(memberPatch.group || memberPatch.mainTeam || 'aka'),
      subChars: Array.isArray(memberPatch.subChars) ? memberPatch.subChars : [],
      comment: memberPatch.comment || '',
      discordId: memberPatch.discordId || '',
      promotedFromGuestIds: memberPatch.promotedFromGuestIds || [],
    };
    if (idx >= 0) {
      state.members[idx] = { ...state.members[idx], ...normalized };
    } else {
      state.members.push(normalized);
    }
    saveToGAS('members');
    return state.members[idx >= 0 ? idx : state.members.length - 1];
  };

  window.applyRudraScheduleEntry = function (ctx, scheduleVal, dayIndex) {
    if (!scheduleVal) return false;
    const tKey = ctx && ctx.groupKey ? ctx.groupKey : state.curT;
    const td = state.raids[tKey];
    if (!td || !Array.isArray(td.runs)) return false;
    const runIdx = Number(ctx && ctx.runIndex != null ? ctx.runIndex : td.curRun);
    const run = td.runs[runIdx] || td.runs[td.curRun];
    if (!run) return false;

    const slotIdx = Number(ctx && ctx.slotIndex != null ? ctx.slotIndex : 0);
    const days = getCurrentCycleDays(run.weekScope);
    const targetDay =
      typeof dayIndex === 'number' && dayIndex >= 0
        ? dayIndex
        : days.findIndex((d) => !d.isPast);
    if (targetDay < 0) return false;

    if (!run.schedule || typeof run.schedule !== 'object') run.schedule = {};
    if (!run.schedule[slotIdx] || typeof run.schedule[slotIdx] !== 'object') {
      run.schedule[slotIdx] = {};
    }
    const prevVal = run.schedule[slotIdx][targetDay] || '';
    run.schedule[slotIdx][targetDay] = scheduleVal;
    syncRunWeekBucket(run, 'save');
    hmwEnqueueRaidPatch({
      op: 'setSchedule',
      teamKey: tKey,
      runIdx: runIdx,
      weekScope: run.weekScope,
      slotIdx: slotIdx,
      dayIdx: targetDay,
      baseValue: prevVal,
      value: scheduleVal
    });
    void hmwFlushRaidPatches();
    return true;
  };

  window.clearRudraEditingSlot = function () {
    state.selectedSlotIdx = -1;
    document.querySelectorAll('.pt-slot-row.active-slot').forEach((el) => {
      el.classList.remove('active-slot');
    });
    const banner = document.getElementById('hmw-active-editor-banner');
    if (banner) {
      banner.textContent = '✏️ 編集中：なし（枠を選択すると編集できます）';
    }
    const voterSel = document.getElementById('voter-select');
    if (voterSel) {
      voterSel.dataset.userPicked = '0';
    }
  };

  const _el_save_base_btn = document.getElementById('save-base-btn');
  if (_el_save_base_btn) _el_save_base_btn.onclick = () => {
    if (!requireDiscordLogin('2PT編成の保存')) return;
    const r = getActiveRun(state.curT);
    const td = state.raids[state.curT];
    const runIdx = td ? td.curRun : 0;
    const nextSlots = [];
    document.querySelectorAll('.base-field').forEach(inp => { nextSlots[Number(inp.dataset.bidx)] = inp.value.trim(); });
    const owners = nextSlots.filter(Boolean).map(s => getOwnerKeyFromSlot(s));
    if (new Set(owners).size !== owners.length) {
      return alert('⚠️ 同じ組のPT内に同じアカウント（メイン・サブ含む）のキャラが重複しています。重複を解消してから保存してください。');
    }
    const baseSource = state.sync && state.sync.lastServerRaids &&
      state.sync.lastServerRaids[state.curT] &&
      state.sync.lastServerRaids[state.curT].runs &&
      state.sync.lastServerRaids[state.curT].runs[runIdx];
    const prevSlots = (baseSource && Array.isArray(baseSource.slots))
      ? baseSource.slots.slice()
      : (Array.isArray(r.slots) ? r.slots.slice() : Array(10).fill(''));
    r.slots = nextSlots;
    for (let i = 0; i < 10; i++) {
      const prevS = String(prevSlots[i] || '').trim();
      const nextS = String(nextSlots[i] || '').trim();
      if (prevS !== nextS) {
        if (nextS === '') {
          if (r.schedule && r.schedule[i]) delete r.schedule[i];
          if (r.tickets && r.tickets[i]) delete r.tickets[i];
          if (r.weekBuckets) {
            Object.keys(r.weekBuckets).forEach(sc => {
              if (r.weekBuckets[sc] && r.weekBuckets[sc].schedule) delete r.weekBuckets[sc].schedule[i];
              if (r.weekBuckets[sc] && r.weekBuckets[sc].tickets) delete r.weekBuckets[sc].tickets[i];
            });
          }
        }
        hmwEnqueueRaidPatch({
          op: 'setSlot',
          teamKey: state.curT,
          runIdx: runIdx,
          slotIdx: i,
          expectedPrev: prevS,
          value: nextS,
          clearSlotData: nextS === ''
        });
      }
    }
    renderAll();
    void hmwFlushRaidPatches();
    showToast('✔ 2PT編成を保存しました');
  };
  const _el_submit_spot_btn = document.getElementById('submit-spot-btn');
  if (_el_submit_spot_btn) _el_submit_spot_btn.onclick = () => {
    if (!requireDiscordLogin('外部助っ人の追加')) return;
    const name = document.getElementById('spot-name-in').value.trim();
    if (!name) return;
    const roleVal = normalizeJob(document.getElementById('spot-role-in').value);
    const spot = { name, server: document.getElementById('spot-server-in').value.trim(), role: roleVal };
    const td = state.raids[state.curT];
    getActiveRun(state.curT).spots.push(spot);
    document.getElementById('spot-name-in').value = '';
    renderAll();
    hmwEnqueueRaidPatch({ op: 'addSpot', teamKey: state.curT, runIdx: td ? td.curRun : 0, spot: spot });
    void hmwFlushRaidPatches();
  };

  const copyRecruitBtn = document.getElementById('copy-recruit-btn');
  if (copyRecruitBtn && !document.getElementById('copy-decided-btn')) {
    const decidedBtn = document.createElement('button');
    decidedBtn.type = 'button';
    decidedBtn.id = 'copy-decided-btn';
    decidedBtn.className = 'btn btn-sm';
    decidedBtn.style.marginLeft = '6px';
    decidedBtn.textContent = '📢 確定告知をコピー';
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
    copyRecruitBtn.parentNode.insertBefore(decidedBtn, copyRecruitBtn.nextSibling);
  }
  if (copyRecruitBtn) {
    copyRecruitBtn.onclick = async () => {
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
      showToast('📋 PT編成・空き枠入りの募集文をコピーしました！');
    };
  }
  const _el_voter_select = document.getElementById('voter-select');
  if (_el_voter_select) _el_voter_select.onchange = e => {
    const previousValue = e.target.dataset.currentValue || '0';
    if (!confirmMemberCommentLeave()) {
      e.target.value = previousValue;
      return;
    }
    e.target.dataset.userPicked = '1';
    e.target.dataset.currentValue = e.target.value;
    renderRaidBoard();
  };
  const _el_my_ticket_btn = document.getElementById('my-ticket-btn');
  if (_el_my_ticket_btn) _el_my_ticket_btn.onclick = () => {
    const r = getActiveRun(state.curT);
    const td = state.raids[state.curT];
    const idx = document.getElementById('voter-select').value;
    if (!guardScheduleSlotEdit(r, idx, '報酬券の切替')) return;
    r.tickets[idx] = !r.tickets[idx];
    syncRunWeekBucket(r, 'save');
    renderRaidBoard();
    hmwEnqueueRaidPatch({
      op: 'setTicket',
      teamKey: state.curT,
      runIdx: td ? td.curRun : 0,
      weekScope: r.weekScope,
      slotIdx: Number(idx),
      value: Boolean(r.tickets[idx])
    });
    void hmwFlushRaidPatches();
  };
  const _el_post_handover_btn = document.getElementById('post-handover-btn');
  if (_el_post_handover_btn) _el_post_handover_btn.onclick = () => {
    if (!requireDiscordLogin('共有メモの送信')) return;
    const inp = document.getElementById('handover-input');
    const msg = inp.value.trim();
    if (!msg) return;
    const jst = getJstNow();
    state.logs.unshift({ team: TEAM_META[state.curT].n, msg, time: `${jst.getMonth() + 1}/${jst.getDate()} ${jst.toTimeString().slice(0, 5)}` });
    inp.value = '';
    saveToGAS('logs');
  };

  const regToggleBtn = document.getElementById('toggle-reg-btn');
  if (regToggleBtn) {
    regToggleBtn.onclick = () => {
      if (!requireDiscordLogin('新規メンバー登録')) return;
      const d = document.getElementById('reg-drawer');
      if (!d) return;
      const open = d.style.display === 'none';
      d.style.display = open ? 'block' : 'none';
      const pill = document.getElementById('reg-action-pill');
      if (pill) pill.textContent = open ? '閉じる ▴' : '開く ▾';
    };
  }

  bindFactionServerPair(
    document.getElementById('reg-faction'),
    document.getElementById('reg-server'),
    document.getElementById('reg-server-custom'),
    document.getElementById('reg-search-name')
  );
  document.getElementById('add-sub-row-btn').onclick = () => addSubCharRow('reg-sub-container');
  document.getElementById('submit-member-btn').onclick = submitNewMember;
  document.querySelectorAll('.m-filter-btn').forEach(b => b.onclick = () => {
    if (!confirmMemberCommentLeave()) return;
    document.querySelectorAll('.m-filter-btn').forEach(x => x.classList.remove('active'));
    b.classList.add('active');
    state.memberFilter = b.dataset.mfilter;
    renderMembersTable();
  });
  document.getElementById('add-admin-btn').onclick = () => {
    if (!requireDiscordLogin('管理者権限の追加')) return;
    const id = document.getElementById('new-admin-id').value.trim();
    if (!/^\d{17,20}$/.test(id)) return alert('17〜20桁のDiscord IDを入力してください');
    state.admins.push({ id, label: document.getElementById('new-admin-label').value.trim() || '管理者' });
    document.getElementById('new-admin-id').value = '';
    saveToGAS('admins');
  };
});

(function initDefaultTeamFilterAndModal() {
  const STORAGE_KEY = 'hmw_default_member_filter';
  let modalTimer = null;

  function getSavedDefaultFilter() {
    try {
      return localStorage.getItem(STORAGE_KEY) || 'all';
    } catch (e) {
      return 'all';
    }
  }

  function saveDefaultFilter(val) {
    try {
      localStorage.setItem(STORAGE_KEY, val);
    } catch (e) {}
  }

  function mountDefaultFilterSelect() {
    const countBadge = document.getElementById('member-count-badge');
    const host = countBadge ? countBadge.parentElement : null;
    if (!host || document.getElementById('hmw-default-team-select')) return;

    const wrap = document.createElement('label');
    wrap.style.cssText = 'display:inline-flex;align-items:center;gap:6px;margin-left:8px;font-size:0.78rem;font-weight:700;';
    wrap.innerHTML = '<span>既定の組:</span>';

    const sel = document.createElement('select');
    sel.id = 'hmw-default-team-select';
    sel.style.cssText = 'width:auto;padding:3px 8px;font-size:0.78rem;border-radius:6px;';
    [
      ['all', '全組（デフォルト）'],
      ['aka', '🔴 紅組'],
      ['shiro', '⚪ 白組'],
      ['niji', '🌈 虹組'],
      ['none', '🌿 未所属']
    ].forEach(([val, label]) => {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = label;
      sel.appendChild(opt);
    });

    const rawSaved = getSavedDefaultFilter();
    const saved = rawSaved === 'nohelp' ? 'none' : rawSaved;
    sel.value = saved;
    if (typeof state !== 'undefined' && !state._defaultFilterApplied) {
      state._defaultFilterApplied = true;
      state.memberFilter = saved;
      document.querySelectorAll('.m-filter-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.mfilter === saved);
      });
      if (typeof renderMembersTable === 'function') renderMembersTable();
    }

    sel.onchange = () => {
      saveDefaultFilter(sel.value);
      if (typeof state !== 'undefined') state.memberFilter = sel.value;
      document.querySelectorAll('.m-filter-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.mfilter === sel.value);
      });
      if (typeof renderMembersTable === 'function') renderMembersTable();
      if (typeof showToast === 'function') showToast('📌 名簿の既定の組分けを保存しました');
    };

    wrap.appendChild(sel);
    host.appendChild(wrap);
  }

  function enhanceOpenDirectAddModal() {
    if (document.querySelector('.rudra-sheet .rudra-roster-list')) return;
    const memberSelect = Array.from(document.querySelectorAll('select')).find((s) => {
      if (s.options.length < 5) return false;
      const box = s.closest('div, dialog');
      return box && (box.textContent || '').includes('枠へ直接追加');
    });
    if (!memberSelect || memberSelect.dataset.hmwEnhanced === '1') return;
    memberSelect.dataset.hmwEnhanced = '1';

    const defaultTeam = getSavedDefaultFilter();
    const curTeam = (typeof state !== 'undefined' && state.curT) ? state.curT : 'all';
    const dataOpts = Array.from(memberSelect.options).filter((o) => o.value);

    dataOpts.forEach((opt) => {
      const raw = opt.textContent || '';
      const nameMatch = raw.match(/^([^\[\(]+)/);
      const charName = nameMatch ? nameMatch[1].trim() : raw;
      const jobMatch = raw.match(/職[:：]\s*([^\/\]]+)/);
      const cpMatch = raw.match(/CP[:：]\s*([\d,]+)/i);
      const job = jobMatch ? jobMatch[1].trim() : '';
      const cpNum = cpMatch ? Number(cpMatch[1].replace(/,/g, '')) : 0;
      const cpShort = cpNum >= 1000 ? `${Math.round(cpNum / 1000)}k` : '';

      let teamKey = '';
      if (typeof state !== 'undefined' && Array.isArray(state.members)) {
        const hit = state.members.find((m) => m.name === charName || (m.subChars || []).some((s) => s.name === charName));
        if (hit) teamKey = hit.mainTeam || '';
      }
      opt.dataset.job = job;
      opt.dataset.team = teamKey;
      opt.textContent = job ? `${charName}（${job}${cpShort ? '・' + cpShort : ''}）` : raw;
    });

    const rank = (o) => (o.dataset.team === curTeam ? 0 : o.dataset.team === defaultTeam ? 1 : 2);
    dataOpts
      .sort((a, b) => rank(a) - rank(b) || a.textContent.localeCompare(b.textContent, 'ja'))
      .forEach((o) => memberSelect.appendChild(o));
  }

  const origRenderAll = window.renderAll;
  if (typeof origRenderAll === 'function' && !origRenderAll._hmwWrapped) {
    const wrapped = function () {
      origRenderAll.apply(this, arguments);
      mountDefaultFilterSelect();
    };
    wrapped._hmwWrapped = true;
    window.renderAll = wrapped;
  }

  window.addEventListener('DOMContentLoaded', () => {
    mountDefaultFilterSelect();
    document.addEventListener('click', () => {
      clearTimeout(modalTimer);
      modalTimer = setTimeout(enhanceOpenDirectAddModal, 60);
    });
  });
})();


// === レイアウト整理パッチ：個人予定入力（7日分カードを先頭）→ 管理メニュー → 共有メモ ===
(function hmwLayoutPolishPatch() {
  function polishScheduleLayout() {
    const myCards = document.getElementById('my-week-cards');
    const voterSelect = document.getElementById('voter-select');
    const bulkBar = document.getElementById('my-bulk-bar');
    const adminToggle = document.getElementById('toggle-admin-btn');
    const adminDrawer = document.getElementById('admin-drawer');
    const handoverBtn = document.getElementById('post-handover-btn');
    if (!myCards || !voterSelect) return;

    const personalSection =
      myCards.closest('section, .bento-card, .glass-panel, .panel') ||
      voterSelect.closest('section, .bento-card, .glass-panel, .panel') ||
      myCards.parentElement;

    const adminCard = adminToggle
      ? (adminToggle.closest('section, .bento-card, .glass-panel, .panel') || adminToggle.parentElement)
      : null;

    const handoverCard = handoverBtn
      ? (handoverBtn.closest('section, .bento-card, .glass-panel, .panel') || handoverBtn.parentElement)
      : null;

    if (personalSection) {
      const editorBanner = document.getElementById('hmw-active-editor-banner');
      const diffGroup = Array.from(personalSection.querySelectorAll('button, div')).find((el) => {
        const t = (el.textContent || '').trim();
        return t.includes('簡単') && t.includes('普通') && t.includes('難しい') && el.children.length >= 2;
      });
      const memoBox = Array.from(personalSection.querySelectorAll('input, textarea')).find((el) =>
        /一言|希望|メモ/.test((el.placeholder || '') + (el.parentElement ? el.parentElement.textContent : ''))
      );
      const memoRow = memoBox ? (memoBox.closest('.memo-row, .form-row, .flex-row, div') || memoBox) : null;

      if (editorBanner && myCards.parentElement === editorBanner.parentElement) {
        editorBanner.parentElement.insertBefore(myCards, editorBanner);
        if (diffGroup && diffGroup.parentElement === editorBanner.parentElement) {
          editorBanner.parentElement.insertBefore(editorBanner, diffGroup);
          editorBanner.parentElement.insertBefore(diffGroup, myCards);
        }
      }
      if (bulkBar && myCards.parentElement === bulkBar.parentElement) {
        myCards.parentElement.insertBefore(bulkBar, myCards.nextSibling);
      }
      if (memoRow && bulkBar && memoRow.parentElement === bulkBar.parentElement) {
        bulkBar.parentElement.insertBefore(memoRow, bulkBar.nextSibling);
      }

      if (adminCard && personalSection.contains(adminCard) && adminCard !== personalSection) {
        personalSection.parentElement.insertBefore(adminCard, personalSection.nextSibling);
      }
    }

    const root = personalSection ? personalSection.parentElement : null;
    if (root && adminCard && adminCard.parentElement === root) {
      root.insertBefore(adminCard, personalSection.nextSibling);
      if (adminDrawer && !adminCard.dataset.hmwInitCollapsed) {
        adminCard.dataset.hmwInitCollapsed = '1';
        adminDrawer.style.display = 'none';
        const pill = document.getElementById('admin-action-pill');
        if (pill) pill.textContent = '開く ▾';
      }
    }
    if (root && handoverCard && handoverCard.parentElement === root) {
      const anchor = (adminCard && adminCard.parentElement === root) ? adminCard.nextSibling : personalSection.nextSibling;
      root.insertBefore(handoverCard, anchor);
    }

    if (personalSection && !personalSection.dataset.hmwStyled) {
      personalSection.dataset.hmwStyled = '1';
      personalSection.style.borderColor = 'rgba(56, 189, 248, 0.35)';
    }
    if (adminCard && !adminCard.dataset.hmwStyled) {
      adminCard.dataset.hmwStyled = '1';
      adminCard.style.marginTop = '14px';
      adminCard.style.opacity = '0.95';
    }
  }

  const origRender = window.renderRaidBoard;
  if (typeof origRender === 'function' && !origRender._hmwLayoutWrapped) {
    const wrapped = function () {
      origRender.apply(this, arguments);
      polishScheduleLayout();
    };
    wrapped._hmwLayoutWrapped = true;
    window.renderRaidBoard = wrapped;
  }

  window.addEventListener('DOMContentLoaded', () => {
    setTimeout(polishScheduleLayout, 120);
  });
})();

(function hmwConfirmedVisualPatch() {
  function updateHomeConfirmedVisuals() {
    const confirmedTeams = [];
    ['aka', 'shiro', 'niji'].forEach(tKey => {
      const run = getActiveRun(tKey);
      const decided = Boolean(run && run.decided);
      const done = Boolean(run && run.done);
      document.querySelectorAll(
        `.home-sum-card[data-team="${tKey}"], .ov-card[data-team="${tKey}"]`
      ).forEach(card => {
        card.classList.toggle('is-decided', decided);
        card.classList.toggle('is-done', done);
        card.dataset.decided = decided ? '1' : '0';
      });
      if (decided) confirmedTeams.push({ teamKey: tKey, run: run });
    });

    const homeSummary = document.getElementById('home-team-summary');
    if (!homeSummary || !homeSummary.parentNode) return;
    let banner = document.getElementById('hmw-confirmed-banner');
    if (!banner) {
      banner = document.createElement('section');
      banner.id = 'hmw-confirmed-banner';
      banner.setAttribute('aria-live', 'polite');
    }
    if (banner.parentNode !== homeSummary.parentNode || banner.nextElementSibling !== homeSummary) {
      homeSummary.parentNode.insertBefore(banner, homeSummary);
    }
    banner.hidden = confirmedTeams.length === 0;
    banner.replaceChildren();
    if (!confirmedTeams.length) return;

    const title = document.createElement('strong');
    title.className = 'hmw-confirmed-banner-title';
    title.textContent = `✅ 開催確定（${confirmedTeams.length}組）`;
    const list = document.createElement('div');
    list.className = 'hmw-confirmed-banner-list';
    confirmedTeams.forEach(({ teamKey, run }) => {
      const team = TEAM_META[teamKey];
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `hmw-confirmed-chip${run.done ? ' is-done' : ''}`;
      chip.dataset.team = teamKey;
      chip.textContent = `${team.icon} ${team.n}：${run.date || '開催確定'}${run.done ? '（討伐完了）' : ''}`;
      chip.addEventListener('click', () => {
        showPage('rudra');
        selectTeam(teamKey);
      });
      list.appendChild(chip);
    });
    banner.append(title, list);
  }

  function updateConfirmedDayHeader() {
    const head = document.getElementById('matrix-head');
    if (!head) return;
    head.querySelectorAll('th.is-confirmed-day').forEach(cell => cell.classList.remove('is-confirmed-day'));
    head.querySelectorAll('.hmw-day-confirmed-badge').forEach(badge => badge.remove());

    const run = getActiveRun(state.curT);
    if (!run || !run.decided || !run.date) return;
    const days = getCurrentCycleDays(run.weekScope);
    const dayIndex = days.findIndex(day => String(run.date).startsWith(day.label));
    if (dayIndex < 0) return;
    const headCell = head.querySelector('tr')?.children[dayIndex + 1];
    if (!headCell) return;

    const timeLabel = String(run.date)
      .slice(days[dayIndex].label.length)
      .replace(/【[^】]*】\s*$/, '')
      .trim();
    const badge = document.createElement('span');
    badge.className = 'hmw-day-confirmed-badge';
    badge.textContent = `確定${timeLabel ? ` ${timeLabel}` : ''}`;
    headCell.classList.add('is-confirmed-day');
    headCell.appendChild(badge);
  }

  const originalHomeRender = window.renderHomeAndOverview;
  if (typeof originalHomeRender === 'function' && !originalHomeRender._hmwConfirmedVisualWrapped) {
    const wrapped = function () {
      const result = originalHomeRender.apply(this, arguments);
      updateHomeConfirmedVisuals();
      return result;
    };
    wrapped._hmwConfirmedVisualWrapped = true;
    window.renderHomeAndOverview = wrapped;
  }

  const originalRaidRender = window.renderRaidBoard;
  if (typeof originalRaidRender === 'function' && !originalRaidRender._hmwConfirmedVisualWrapped) {
    const wrapped = function () {
      const result = originalRaidRender.apply(this, arguments);
      updateConfirmedDayHeader();
      return result;
    };
    wrapped._hmwConfirmedVisualWrapped = true;
    window.renderRaidBoard = wrapped;
  }

  updateHomeConfirmedVisuals();
  updateConfirmedDayHeader();
})();
window.addEventListener('beforeunload', (e) => {
  if (typeof window.hmwHasPendingRaidSave === 'function' && window.hmwHasPendingRaidSave()) {
    e.preventDefault();
    e.returnValue = '';
  }
});
function toggleMyTicketFromAdmin() {
  const r = getActiveRun(state.curT);
  const td = state.raids[state.curT];
  const myIdx = (r && Array.isArray(r.slots)) ? r.slots.findIndex(s => s && isMySlot(s)) : -1;
  const targetIdx = myIdx !== -1 ? myIdx : 0;
  if (!r || !guardScheduleSlotEdit(r, targetIdx, '報酬券の切替')) return;
  r.tickets[targetIdx] = !r.tickets[targetIdx];
  syncRunWeekBucket(r, 'save');
  renderRaidBoard();
  hmwEnqueueRaidPatch({
    op: 'setTicket',
    teamKey: state.curT,
    runIdx: td ? td.curRun : 0,
    weekScope: r.weekScope,
    slotIdx: Number(targetIdx),
    value: Boolean(r.tickets[targetIdx])
  });
  void hmwFlushRaidPatches();
  showToast(r.tickets[targetIdx] ? '🎟️ 自分の報酬券を「あり」にしました' : '🎟️ 自分の報酬券を「なし」にしました');
}
