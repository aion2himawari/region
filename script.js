// === 1. 確定済み設定値 ===
const CONFIG = {
  SITE_URL: 'https://aion2himawari.github.io/region/',
  DISCORD_CLIENT_ID: '1581767197074919436',
  DISCORD_GUILD_ID: '1538385234536693790',
  GAS_URL: 'https://script.google.com/macros/s/AKfycbySOiNMlEv6KK52J8dpvbF-jCq9YEhEukhBaLC9LTUk6PzQMqO8zX1U0AIgxxxsn16P/exec',
  BACKUP_PASS: 'himaeri2',
  SYNC_INTERVAL_MS: 5000,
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

const DAY_CHOICES = [
  { val: '', label: '・未記入', cls: 'cell-none', ok: false },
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
  '拳': '拳'
};

function normalizeJob(jobStr) {
  if (!jobStr) return 'グラ';
  return JOB_NORMALIZE_MAP[jobStr.trim()] || jobStr.trim();
}

function getJobRole(jobStr) {
  const j = normalizeJob(jobStr);
  if (j === 'テン' || j === 'グラ') return 'tank';
  if (j === 'クレ') return 'heal';
  if (j === 'チャン') return 'buff';
  return 'dps';
}

function formatJobBadge(jobStr) {
  const j = normalizeJob(jobStr);
  return `<span class="job-badge job-${getJobRole(j)}">${j}</span>`;
}

function formatCharStatsHtml(charName, gs, cp) {
  const pureName = String(charName || '').replace(/\(サブ\)$/, '').trim();
  if (!pureName) return '';
  const url = `https://shugo.gg/ja/character/global/as-ariel/${encodeURIComponent(pureName)}`;
  const gsHtml = gs ? `<span class="gs-badge">GS ${gs}</span>` : '';
  const cpHtml = cp ? `<span class="cp-badge">CP ${cp}</span>` : '';
  return `<span class="stat-badge-wrap">${gsHtml}${cpHtml}<a href="${url}" target="_blank" rel="noopener noreferrer" class="shugo-link-btn" onclick="event.stopPropagation()">🔍詳細</a></span>`;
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

function isMySlot(slotStr) {
  if (!slotStr) return false;
  const myNames = getMyCharNames();
  if (!myNames.length) return false;
  const baseName = String(slotStr).replace(/\([^()]*\)$/, '').trim();
  return myNames.includes(baseName);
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
  return {
    weekScope: '今週',
    decided: false,
    diff: diff,
    dayDiffs: [diff, diff, diff, diff, diff, diff, diff],
    title: `${baseTitle}${suffix}`,
    date: '未定（下の1週間予定一覧から決定）',
    done: false,
    slots: ['', '', '', '', '', '', '', '', '', ''],
    schedule: {},
    memos: {},
    tickets: {},
    spots: []
  };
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
  isSyncing: false
};

function isAdminUser() {
  if (!state.user || state.user.type !== 'discord') return false;
  const uid = String(state.user.id);
  return CONFIG.ADMIN_DISCORD_IDS.includes(uid) || state.admins.some(a => String(a.id) === uid);
}

function canEditMember(m) {
  if (!state.user || state.user.type !== 'discord') return false;
  if (isAdminUser()) return true;
  if (!m.discordId) return true;
  return String(state.user.id) === String(m.discordId);
}
// === 2. 季節エフェクト・通知トースト・JST時計 ===
function initSeasonalTheme() {
  const month = new Date().getMonth() + 1;
  let seasonCls = 'season-winter', pillText = '❄️ WINTER EDITION', subText = '🪽 AION2 天族 // アリエルサーバー ❄️', flakes = ['❄️', '❅', '❆', '✧'];
  if (month >= 3 && month <= 5) { seasonCls = 'season-spring'; pillText = '🌸 SPRING EDITION'; subText = '🪽 AION2 天族 // アリエルサーバー 🌸'; flakes = ['🌸', '✿', '❀']; }
  else if (month >= 6 && month <= 8) { seasonCls = 'season-summer'; pillText = '🌻 SUMMER EDITION'; subText = '🪽 AION2 天族 // アリエルサーバー 🌻'; flakes = ['✨', '🌻', '✦']; }
  else if (month >= 9 && month <= 11) { seasonCls = 'season-autumn'; pillText = '🍁 AUTUMN EDITION'; subText = '🪽 AION2 天族 // アリエルサーバー 🍁'; flakes = ['🍁', '🍂', '✦']; }

  document.body.classList.add(seasonCls);
  const pillEl = document.getElementById('home-season-pill');
  if (pillEl) pillEl.textContent = pillText;
  const subEl = document.getElementById('season-sub-label');
  if (subEl) subEl.textContent = subText;

  const fxContainer = document.getElementById('season-fx');
  if (!fxContainer) return;
  fxContainer.innerHTML = '';
  for (let i = 0; i < 18; i++) {
    const span = document.createElement('span');
    span.className = 'season-flake';
    span.textContent = flakes[i % flakes.length];
    span.style.left = `${Math.random() * 100}%`;
    span.style.fontSize = `${11 + Math.random() * 11}px`;
    span.style.animationDuration = `${9 + Math.random() * 11}s`;
    span.style.animationDelay = `${-Math.random() * 15}s`;
    fxContainer.appendChild(span);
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
  const effectiveNow = new Date(jst.getTime() - 5 * 3600000);
  const todayStart = new Date(effectiveNow.getFullYear(), effectiveNow.getMonth(), effectiveNow.getDate());
  const wed = new Date(todayStart);
  wed.setDate(wed.getDate() - ((wed.getDay() + 4) % 7));
  if (weekScope === '来週') wed.setDate(wed.getDate() + 7);

  const arr = [];
  for (let i = 0; i < 7; i++) {
    const dt = new Date(wed.getFullYear(), wed.getMonth(), wed.getDate() + i);
    arr.push({
      label: `${dt.getMonth() + 1}/${dt.getDate()}(${WDAYS[dt.getDay()]})`,
      isPast: dt < todayStart,
      isToday: dt.getTime() === todayStart.getTime()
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
      alert('エラー：レギオン【向日葵】Discordサーバーの参加者のみログインできます。');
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

function unlockApp(userObj) {
  state.user = userObj;
  document.getElementById('lock-screen').style.display = 'none';
  document.getElementById('app-content').style.display = 'block';
  const badge = document.getElementById('user-badge');
  if (badge) badge.textContent = `🌻 ${userObj.name}${isAdminUser() ? ' 👑管理者' : ''}`;
  syncFromGAS(true);
  setInterval(() => syncFromGAS(true), CONFIG.SYNC_INTERVAL_MS);
}

let lastSaveTime = 0;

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
  } catch (e) {}
}

async function syncFromGAS(silent) {
  if (state.isSyncing || state.editingMemberId) return;
  if (Date.now() - lastSaveTime < 3000) return;
  if (document.activeElement && ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;

  try {
    const url = `${CONFIG.GAS_URL}?action=getAll&pass=${encodeURIComponent(CONFIG.BACKUP_PASS)}&t=${Date.now()}`;
    const res = await fetch(url);
    const data = await res.json();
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
          if (src && Array.isArray(src.runs)) state.raids[k] = src;
        });
      }
      saveLocalBackup();
      renderAll();
      if (!silent) showToast('☁️ 最新データを同期しました');
    }
  } catch (e) { console.warn('同期待機中:', e); }
}

async function requestUpdateAllCP() {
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

async function saveToGAS(type) {
  lastSaveTime = Date.now();
  saveLocalBackup();
  renderAll();
  if (!CONFIG.GAS_URL || CONFIG.GAS_URL === 'GAS_URL') return;
  state.isSyncing = true;
  try {
    const compatRaids = {
      aka: state.raids.aka,
      shiro: state.raids.shiro,
      niji: state.raids.niji,
      red: state.raids.aka,
      white: state.raids.shiro,
      rainbow: state.raids.niji
    };
    await fetch(CONFIG.GAS_URL, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'saveAll',
        pass: CONFIG.BACKUP_PASS,
        type,
        members: state.members,
        admins: state.admins,
        logs: state.logs,
        raids: compatRaids
      })
    });
  } catch (e) {
    console.warn('保存通信エラー:', e);
  } finally {
    setTimeout(() => { state.isSyncing = false; }, 1500);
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
  const td = state.raids[tKey || state.curT];
  if (!td.runs || td.runs.length === 0) { td.runs = [createEmptyRun('', 1)]; td.curRun = 0; }
  if (td.curRun >= td.runs.length) td.curRun = 0;
  const run = td.runs[td.curRun];
  if (!Array.isArray(run.slots) || run.slots.length !== 10) {
    const pool = getTeamRosterPool(tKey || state.curT);
    run.slots = Array.from({ length: 10 }, (_, i) => pool[i] || '');
  }
  if (!run.memos) run.memos = {};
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
  state.curT = t;
  sessionStorage.setItem('hmw_cur_team', t);
  state.selectedSlotIdx = 0;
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
  if (rangeEl) rangeEl.textContent = `🔄【${run.weekScope}】周期：${days[0].label} 〜 ${days[6].label}`;
  const nextEl = document.getElementById('next-raid-txt');
  if (nextEl) nextEl.textContent = run.done ? `${TEAM_META[state.curT].n}【${run.title}】：🎉 討伐完了！` : `${TEAM_META[state.curT].n}（${run.weekScope}）：${run.date}`;
}

function getDayCounts(tKey, runObj) {
  const counts = new Array(7).fill(0);
  const sch = runObj.schedule || {};
  runObj.slots.forEach((_, idx) => {
    const row = sch[idx] || {};
    for (let d = 0; d < 7; d++) {
      const val = row[d] || '';
      if (val.startsWith('〇') || val.startsWith('△')) counts[d] += 1;
    }
  });
  const spotLen = (runObj.spots || []).length;
  for (let d = 0; d < 7; d++) counts[d] += spotLen;
  return counts;
}

function renderHomeAndOverview() {
  const tickerEl = document.getElementById('global-status-ticker');
  const homeEl = document.getElementById('home-team-summary');
  const ovEl = document.getElementById('overview-cards');
  let tickerHtml = `<strong style="color:var(--acc); margin-right:4px;">📢 全組予定速報：</strong>`, homeHtml = '', ovHtml = '';

  ['aka', 'shiro', 'niji'].forEach(tKey => {
    const tm = TEAM_META[tKey];
    const run = getActiveRun(tKey);
    const days = getCurrentCycleDays(run.weekScope);
    const counts = getDayCounts(tKey, run);
    let maxCnt = 0, bestIdx = -1;
    days.forEach((d, i) => { if (!d.isPast && counts[i] > maxCnt) { maxCnt = counts[i]; bestIdx = i; } });

    const scopeCls = run.weekScope === '来週' ? 'pill-nextweek' : 'pill-thisweek';
    const stateCls = run.done ? 'pill-done' : run.decided ? 'pill-decided' : 'pill-pending';
    const stateTxt = run.done ? '🎉 討伐完了' : run.decided ? '✅ 決定済み' : '⏳ 調整中・未定';
    const shortDate = run.decided ? run.date : bestIdx !== -1 ? `候補 ${days[bestIdx].label} (${maxCnt}/10名)` : '日程未定';

    tickerHtml += `<span class="ticker-chip" onclick="showPage('rudra'); selectTeam('${tKey}')"><span>${tm.icon}${tm.n}</span><span class="status-pill ${scopeCls}">${run.weekScope}</span><span class="status-pill ${stateCls}">${run.done ? '完了' : run.decided ? '決定' : '未定'}</span><span style="color:var(--sub); font-size:0.75rem;">${shortDate}</span></span>`;
    homeHtml += `<div class="home-sum-card" onclick="showPage('rudra'); selectTeam('${tKey}')"><div class="flex-between mb-6"><strong>${tm.icon} ${tm.n}</strong><span class="status-pill ${scopeCls}">${run.weekScope}</span></div><div class="mb-6"><span class="status-pill ${stateCls}">${stateTxt}</span></div><div style="font-size:0.8rem; font-weight:700;">${run.decided ? `📅 確定：${run.date}` : `⏳ 予定：${shortDate}`}</div></div>`;
    ovHtml += `<div class="ov-card ${tKey === state.curT ? 'selected' : ''}" onclick="selectTeam('${tKey}')"><div class="ov-top"><span>${tm.icon} ${tm.n}</span><div><span class="status-pill ${scopeCls}">${run.weekScope}</span> <span class="status-pill ${stateCls}">${run.done ? '完了' : run.decided ? '決定' : '未定'}</span></div></div><div class="ov-date">📅 ${run.decided ? '確定' : '予想'}：${run.date}</div><div class="ov-status">${run.done ? '🎉 討伐完了！' : bestIdx === -1 ? '⚪ 予定入力待ち' : `🔥 最多 ${days[bestIdx].label} (${maxCnt}/10名)`}</div></div>`;
  });

  if (tickerEl) tickerEl.innerHTML = tickerHtml;
  if (homeEl) homeEl.innerHTML = homeHtml;
  if (ovEl) ovEl.innerHTML = ovHtml;
}

// PT単位の役割カウント＆警告バッジ ＋ 平均GS・平均CPバッジ生成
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
    if (gsCnt > 0) parts.push(`平均GS ${Math.round(gsSum / gsCnt).toLocaleString()}`);
    if (cpCnt > 0) parts.push(`平均CP ${Math.round(cpSum / cpCnt).toLocaleString()}`);
    avgHtml = `<span class="pt-avg-cp-badge">⚔️ ${parts.join(' / ')}</span>`;
  }

  return `<span style="font-size:0.72rem;font-weight:800;margin-left:6px;">[🛡${c.tank} 💚${c.heal} 💛${c.buff} ⚔️${c.dps}]</span>${avgHtml}${warn}`;
}
// 一番見たい「1週間予定表」を最優先表示する配置順整理（時計・管理メニューを下へ移動）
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
  prioritizeScheduleView();
  const tm = TEAM_META[state.curT];
  const run = getActiveRun(state.curT);
  const td = state.raids[state.curT];
  const days = getCurrentCycleDays(run.weekScope);
  const counts = getDayCounts(state.curT, run);

  document.getElementById('board-kicker').textContent = `${tm.icon} ${tm.kicker}`;
  document.getElementById('board-title').textContent = `${tm.n} ルドラ週間編成ボード【${run.title}】`;
  document.getElementById('raid-datetime-display').textContent = run.date;

  const wBadge = document.getElementById('board-week-badge');
  wBadge.className = `status-pill ${run.weekScope === '来週' ? 'pill-nextweek' : 'pill-thisweek'}`;
  wBadge.textContent = run.weekScope === '来週' ? '⏭️ 来週' : '📅 今週';

  const sBadge = document.getElementById('board-state-badge');
  sBadge.className = `status-pill ${run.done ? 'pill-done' : run.decided ? 'pill-decided' : 'pill-pending'}`;
  sBadge.textContent = run.done ? '🎉 討伐完了' : run.decided ? '✅ 決定済み' : '⏳ 調整中・未定';

  const dBadge = document.getElementById('board-diff-badge');
  if (run.diff) {
    dBadge.style.display = 'inline-block';
    dBadge.className = `diff-pill ${run.diff === 'イージー' ? 'diff-pill-easy' : run.diff === 'ハード' ? 'diff-pill-hard' : 'diff-pill-normal'}`;
    dBadge.textContent = `基本：${run.diff}`;
  } else dBadge.style.display = 'none';

  document.querySelectorAll('.week-scope-btn').forEach(b => b.classList.toggle('active', run.weekScope === b.dataset.wscope));
  document.getElementById('set-decided-btn').classList.toggle('active', !!run.decided);
  document.getElementById('set-pending-btn').classList.toggle('active', !run.decided);
  document.querySelectorAll('.diff-btn').forEach(b => b.classList.toggle('active', (run.diff || '') === b.dataset.diff));

  // 管理メニュー：PT配置維持リセット ＆ 来週➔今週繰り上げボタン自動挿入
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

  document.getElementById('run-tabs').innerHTML = td.runs.map((r, i) =>
    `<button type="button" class="run-tab-btn ${i === td.curRun ? 'active' : ''}" onclick="state.raids['${state.curT}'].curRun=${i}; saveToGAS('raids')">${r.done ? '✅' : '⚔️'} ${r.title}</button>`
  ).join('');

  let pt1 = '', pt2 = '';
  for (let i = 0; i < 10; i++) {
    const row = `<div class="pt-slot-row ${state.selectedSlotIdx === i ? 'active-slot' : ''}" onclick="selectPtSlot(${i})">
      <span class="roster-num">${i === 0 ? '👑1' : (i % 5) + 1}</span>
      <input type="text" class="base-field" data-bidx="${i}" value="${run.slots[i] || ''}" placeholder="キャラ名(職)" onclick="event.stopPropagation(); selectPtSlotOnly(${i})" oninput="updatePtSlotText(${i}, this.value)">
      ${run.slots[i] ? `<button type="button" class="del-btn" onclick="event.stopPropagation(); clearPtSlot(${i})">×</button>` : ''}
    </div>`;
    if (i < 5) pt1 += row; else pt2 += row;
  }
  const pt1Role = buildPtRoleSummaryHtml(run.slots.slice(0, 5));
  const pt2Role = buildPtRoleSummaryHtml(run.slots.slice(5, 10));
  document.getElementById('base-inputs').innerHTML = `<div><strong>🛡️ 第1PT（5名）</strong>${pt1Role}${pt1}</div><div><strong>⚔️ 第2PT（5名）</strong>${pt2Role}${pt2}</div>`;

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
  document.getElementById('member-palette').innerHTML = `<strong>🌻 登録メンバーからワンタップ配置</strong><div class="palette-grid">${
    allPool.map(p => `<button type="button" class="pal-btn" onclick="assignSlot('${p.raw}')">${p.html}</button>`).join('')
  }</div>`;
  // 予定未入力メンバーの自動ピックアップ表示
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
    const activeDayIndices = days.map((d, i) => (!d.isPast ? i : -1)).filter(i => i !== -1);
    const missingNames = [];
    run.slots.forEach((slotName, idx) => {
      if (!slotName) return;
      const row = run.schedule[idx] || {};
      const hasAny = activeDayIndices.some(dIdx => Boolean(row[dIdx]));
      if (!hasAny) missingNames.push(slotName);
    });
    if (activeDayIndices.length === 0) {
      unenteredBar.innerHTML = `<span>📅 今週の全日程は終了しました</span>`;
    } else if (missingNames.length > 0) {
      unenteredBar.innerHTML = `<strong style="color:var(--acc);">⏳ 予定未入力（あと${missingNames.length}名）：</strong><span>${missingNames.join(' / ')}</span>`;
    } else {
      unenteredBar.innerHTML = `<strong style="color:#16a34a;">✅ 配置メンバー全員の予定が入力済みです！</strong>`;
    }
  }

  let maxCnt = 0;
  days.forEach((d, i) => { if (!d.isPast && counts[i] > maxCnt) maxCnt = counts[i]; });
  document.getElementById('matrix-head').innerHTML = `<tr><th class="sticky-col">【${run.weekScope}】2PT編成</th>${
    days.map((d, i) => {
      if (d.isPast) return `<th class="past-col">${d.label}<br><small>終了</small></th>`;
      const isFull = counts[i] >= 10;
      const fullStyle = isFull ? 'background:rgba(250,204,21,0.32);border:2px solid #eab308;' : '';
      return `<th class="${maxCnt > 0 && counts[i] === maxCnt ? 'best-day-col' : ''} ${d.isToday ? 'today-col' : ''}" style="${fullStyle}">${d.label}${d.isToday ? '📍' : ''}${isFull ? '<br><small style="color:#eab308;">👑10名達成</small>' : ''}</th>`;
    }).join('')
  }</tr>`;

  let rows = '';
  run.slots.forEach((name, idx) => {
    if (idx === 0) rows += `<tr><td colspan="8" style="background:var(--acc-soft); color:var(--acc); font-weight:800; text-align:left; padding:5px 10px;">🛡️ 第1パーティ（PT1・5名）${pt1Role}</td></tr>`;
    if (idx === 5) rows += `<tr><td colspan="8" style="background:var(--acc-soft); color:var(--acc); font-weight:800; text-align:left; padding:5px 10px;">⚔️ 第2パーティ（PT2・5名）${pt2Role}</td></tr>`;
    const isMine = isMySlot(name);
    const dispHtml = name ? formatSlotWithJobColor(name) : `（空き枠 ${idx + 1}）`;
    const selfBadge = isMine ? `<span class="my-self-tag">自分</span>` : '';
    const tk = run.tickets && run.tickets[idx] ? `<span class="ticket-mini">🎟️券</span>` : '';
    const memoTxt = (run.memos && run.memos[idx]) ? `<span class="slot-memo-tag">💬 ${run.memos[idx]}</span>` : '';
    const cells = days.map((d, dIdx) => {
      const val = (run.schedule[idx] && run.schedule[idx][dIdx]) || '';
      const f = DAY_CHOICES.find(c => c.val === val) || DAY_CHOICES[0];
      return `<td class="${d.isPast ? 'past-col' : ''}"><span class="cell-badge ${f.cls}">${f.label}</span></td>`;
    }).join('');
    rows += `<tr class="${isMine ? 'my-highlight-row' : ''}"><td class="sticky-col"><strong>${idx === 0 ? '👑' : ''}${dispHtml}</strong>${selfBadge}${tk}${memoTxt}</td>${cells}</tr>`;
  });
  (run.spots || []).forEach((sp, sIdx) => {
    const cells = days.map(d => d.isPast ? `<td class="past-col"><span class="cell-badge cell-none">終了</span></td>` : `<td><span class="cell-badge cell-ok">〇助っ人</span></td>`).join('');
    rows += `<tr><td class="sticky-col"><span class="srv-badge">${sp.server || '助っ人'}</span><strong>${sp.name}</strong>${formatJobBadge(sp.role || '自由')}<button type="button" class="del-btn" onclick="removeSpot(${sIdx})">削除</button></td>${cells}</tr>`;
  });
  document.getElementById('matrix-body').innerHTML = rows;

  const spotLen = (run.spots || []).length;
  document.getElementById('matrix-foot').innerHTML = `<tr><th class="sticky-col">合計人数 / 最多時間 / 決定</th>${
    days.map((d, i) => {
      if (d.isPast) return `<td class="past-col"><small>終了済</small></td>`;
      const freq = {};
      Object.values(run.schedule || {}).forEach(r => {
        const v = r[i] || '';
        if (v.startsWith('〇')) {
          const t = v.replace('〇', '');
          freq[t] = (freq[t] || 0) + 1;
        }
      });
      let bestT = '', topN = 0;
      Object.keys(freq).forEach(t => { if (freq[t] > topN) { topN = freq[t]; bestT = t; } });
      const timeHint = bestT ? `<br><small style="color:var(--acc);font-weight:800;">⏰${bestT}(${topN + spotLen}名)</small>` : '';
      const isFull = counts[i] >= 10;
      const cellBg = isFull ? 'background:rgba(250,204,21,0.22);' : '';
      return `<td style="${cellBg}"><strong>${isFull ? '👑' : ''}${counts[i]}/10名</strong>${timeHint}<br><button type="button" class="decide-day-btn" onclick="decideDay(${i})">👑 この日で決定</button></td>`;
    }).join('')
  }</tr>`;

  const voterSel = document.getElementById('voter-select');
  const prevVal = voterSel.value;
  voterSel.innerHTML = run.slots.map((n, i) => `<option value="${i}">[${i < 5 ? '第1PT' : '第2PT'}] ${n || `空き枠${i + 1}`}${isMySlot(n) ? ' ★自分' : ''}</option>`).join('');
  if (prevVal !== '' && voterSel.dataset.userPicked === '1') {
    voterSel.value = prevVal;
  } else {
    const autoIdx = run.slots.findIndex(n => isMySlot(n));
    voterSel.value = autoIdx !== -1 ? String(autoIdx) : (prevVal || '0');
  }
  const mIdx = voterSel.value;
  document.getElementById('my-ticket-btn').classList.toggle('has-ticket', !!(run.tickets && run.tickets[mIdx]));

  const myCardsBox = document.getElementById('my-week-cards');
  let bulkBar = document.getElementById('my-bulk-bar');
  if (!bulkBar && myCardsBox) {
    bulkBar = document.createElement('div');
    bulkBar.id = 'my-bulk-bar';
    bulkBar.className = 'mb-8';
    myCardsBox.parentNode.insertBefore(bulkBar, myCardsBox);
  }
  if (bulkBar) {
    const bulkOpts = DAY_CHOICES.map(c => `<option value="${c.val}">${c.label}</option>`).join('');
    const curMemo = (run.memos && run.memos[mIdx]) || '';
    bulkBar.innerHTML = `<div class="btn-row mb-6" style="align-items:center;">
        <span style="font-size:0.78rem; font-weight:800; color:var(--acc);">⚡ 残り全日程に一括反映：</span>
        <select id="bulk-choice-select" style="width:auto; padding:4px 8px; font-size:0.78rem;">${bulkOpts}</select>
        <button type="button" class="btn btn-sm" onclick="applyBulkSchedule()">残り日程に一括入力</button>
      </div>
      <div class="btn-row" style="align-items:center;">
        <span style="font-size:0.78rem; font-weight:800; color:var(--acc);">💬 自分の予定メモ：</span>
        <input type="text" id="my-slot-memo-input" value="${curMemo.replace(/"/g, '&quot;')}" placeholder="例：ハード少し練習したい / 22時以降なら確実" style="flex:1; min-width:180px; padding:5px 8px; font-size:0.78rem;">
        <button type="button" class="btn btn-sm" onclick="saveMySlotMemo()">メモ保存</button>
      </div>`;
  }

  myCardsBox.innerHTML = days.map((d, dIdx) => {
    if (d.isPast) return `<div class="my-day-card past-card"><div class="my-day-title">${d.label}</div><select class="my-time-select" disabled><option>🔒 終了</option></select></div>`;
    const curV = (run.schedule[mIdx] && run.schedule[mIdx][dIdx]) || '';
    const opts = DAY_CHOICES.map(c => `<option value="${c.val}" ${c.val === curV ? 'selected' : ''}>${c.label}</option>`).join('');
    return `<div class="my-day-card"><div class="my-day-title">${d.label}</div><select class="my-time-select" onchange="setMyDay(${mIdx},${dIdx},this.value)">${opts}</select></div>`;
  }).join('');
}
