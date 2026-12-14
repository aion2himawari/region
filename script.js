// === 1. 確定済み設定値 ===
const _H = 'https://';
const CONFIG = {
  SITE_URL: _H + 'aion2himawari.github.io/region/',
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

const DISCORD_API = _H + 'https://discord.com';
const TEAM_LABELS = { red: '🔴 紅組', white: '⚪ 白組', rainbow: '🌈 虹組' };
const DAYS_ORDER = ['水', '木', '金', '土', '日', '月', '火'];
const TIME_SLOTS = ['日中', '20:00', '21:00', '21:30', '22:00'];

// === 2. アプリ全体ステート ＆ 権限判定 ===
let state = {
  user: null,
  members: [],
  helpers: [],
  admins: [],
  raids: {
    red: createEmptyRaid(),
    white: createEmptyRaid(),
    rainbow: createEmptyRaid()
  },
  currentTeam: 'red',
  rosterFilter: 'all',
  selectedSlot: null
};

function createEmptyRaid() {
  return {
    status: 'pending',
    day: '',
    time: '',
    difficulty: '',
    pt1: ['', '', '', '', ''],
    pt2: ['', '', '', '', ''],
    schedules: {},
    logs: []
  };
}

function isAdminUser() {
  if (!state.user || state.user.type !== 'discord') return false;
  const uid = String(state.user.id);
  const isFixed = CONFIG.ADMIN_DISCORD_IDS.includes(uid);
  const isDyn = Array.isArray(state.admins) && state.admins.some(a => String(a.id) === uid);
  return isFixed || isDyn;
}

function canEditMember(m) {
  if (isAdminUser()) return true;
  if (!m.discordId) return true;
  return state.user && String(state.user.id) === String(m.discordId);
}
// === 3. Discord OAuth2 ＆ 予備合言葉認証 ===
function startDiscordLogin() {
  const redirect = encodeURIComponent(CONFIG.SITE_URL);
  const scope = encodeURIComponent('identify guilds');
  location.href = `${DISCORD_API}/oauth2/authorize?client_id=${CONFIG.DISCORD_CLIENT_ID}&redirect_uri=${redirect}&response_type=token&scope=${scope}`;
}

async function initAuth() {
  const hash = new URLSearchParams(location.hash.slice(1));
  const query = new URLSearchParams(location.search);

  if (hash.get('error') || query.get('error')) {
    alert('認証エラー: ' + (hash.get('error_description') || query.get('error_description') || hash.get('error')));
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
    if (!uRes.ok || !gRes.ok) {
      alert(`APIエラー (HTTP ${uRes.status}/${gRes.status})`);
      return;
    }
    const user = await uRes.json();
    const guilds = await gRes.json();
    const joined = Array.isArray(guilds) && guilds.some(g => g.id === CONFIG.DISCORD_GUILD_ID);
    if (!joined) {
      alert('エラー：レギオン【向日葵】サーバーの参加者のみログインできます。');
      return;
    }
    const userObj = { id: user.id, name: user.global_name || user.username, type: 'discord' };
    saveSession(userObj);
    unlockApp(userObj);
  } catch (e) {
    alert('通信例外エラー: ' + e.message);
  }
}

function loginWithPassword(pass) {
  if (pass === CONFIG.BACKUP_PASS) {
    const userObj = { id: 'pass_' + Date.now(), name: '合言葉メンバー', type: 'password' };
    saveSession(userObj);
    unlockApp(userObj);
  } else {
    alert('合言葉が正しくありません。');
  }
}

function saveSession(userObj) {
  localStorage.setItem('himawari_session', JSON.stringify({
    user: userObj,
    expires: Date.now() + 30 * 24 * 60 * 60 * 1000
  }));
}

function logoutPortal() {
  localStorage.removeItem('himawari_session');
  location.reload();
}

function unlockApp(userObj) {
  state.user = userObj;
  const gate = document.getElementById('authGate');
  if (gate) gate.style.display = 'none';
  const badge = document.getElementById('userBadge');
  if (badge) {
    badge.textContent = `🌻 ${userObj.name}${isAdminUser() ? ' 👑管理者' : ''}`;
  }
  syncFromGAS();
  setInterval(syncFromGAS, CONFIG.SYNC_INTERVAL_MS);
}

// === 4. GAS スプレッドシート 15秒リアルタイム同期 ===
async function syncFromGAS() {
  try {
    const url = `${CONFIG.GAS_URL}?action=getAll&pass=${encodeURIComponent(CONFIG.BACKUP_PASS)}&t=${Date.now()}`;
    const res = await fetch(url);
    const data = await res.json();
    if (data && data.error) return;
    const payload = data.data || data;
    if (payload && Array.isArray(payload.members)) {
      state.members = payload.members;
      state.helpers = payload.helpers || [];
      state.admins = payload.admins || [];
      if (payload.raids) {
        ['red', 'white', 'rainbow'].forEach(t => {
          if (payload.raids[t]) state.raids[t] = Object.assign(createEmptyRaid(), payload.raids[t]);
        });
      }
      renderAll();
    }
  } catch (e) {
    console.warn('同期待機中:', e);
  }
}

async function saveToGAS(type) {
  renderAll();
  try {
    await fetch(CONFIG.GAS_URL, {
      method: 'POST',
      body: JSON.stringify({
        action: 'saveAll',
        pass: CONFIG.BACKUP_PASS,
        type,
        members: state.members,
        helpers: state.helpers,
        admins: state.admins,
        raids: state.raids
      })
    });
  } catch (e) {
    alert('保存通信エラー：電波状況を確認してください。');
  }
}
// === 5. タブ切替・テーマ永続保存・JST時計（水曜05:00リセット基準） ===
function showTab(tabId) {
  document.querySelectorAll('.tab-panel').forEach(el => el.style.display = 'none');
  document.querySelectorAll('.nav-btn').forEach(el => el.classList.remove('active'));
  const target = document.getElementById('tab-' + tabId);
  if (target) target.style.display = 'block';
  const activeBtn = document.querySelector(`.nav-btn[onclick*="'${tabId}'"]`);
  if (activeBtn) activeBtn.classList.add('active');
}

function toggleTheme() {
  const isDark = document.body.classList.toggle('dark-mode');
  localStorage.setItem('himawari_theme', isDark ? 'dark' : 'light');
}

function getJstNow() {
  return new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Tokyo' }));
}

function updateClocks() {
  const jst = getJstNow();
  const clockEl = document.getElementById('jstClock');
  if (clockEl) clockEl.textContent = jst.toTimeString().slice(0, 8);

  const nextWed = new Date(jst);
  const diffDay = (3 - jst.getDay() + 7) % 7;
  nextWed.setDate(jst.getDate() + (diffDay === 0 && jst.getHours() >= 5 ? 7 : diffDay));
  nextWed.setHours(5, 0, 0, 0);
  const remHrs = Math.floor((nextWed - jst) / 3600000);
  const resetEl = document.getElementById('resetCountdown');
  if (resetEl) resetEl.textContent = `水曜リセットまで残り約 ${remHrs} 時間`;
}

// === 6. レギオン名簿（管理者代理登録・代理編集・本人引継ぎ・複数サブキャラ） ===
function addSubCharRow() {
  const container = document.getElementById('subCharContainer');
  if (!container) return;
  const row = document.createElement('div');
  row.className = 'form-grid sub-char-row';
  row.style.marginTop = '8px';
  row.innerHTML = `
    <input type="text" class="sub-name" placeholder="サブキャラ名（空欄ならメイン名使用）">
    <select class="sub-job">
      <option value="ソード">ソード</option><option value="シールド">シールド</option>
      <option value="ボウ">ボウ</option><option value="アサシン">アサシン</option>
      <option value="スペル">スペル</option><option value="スピリット">スピリット</option>
      <option value="キュア">キュア</option><option value="チャント">チャント</option>
    </select>
    <select class="sub-team">
      <option value="">ヘルプ指定なし</option>
      <option value="red">🔴 紅組ヘルプ</option>
      <option value="white">⚪ 白組ヘルプ</option>
      <option value="rainbow">🌈 虹組ヘルプ</option>
    </select>
    <button type="button" class="btn-del" onclick="this.parentElement.remove()">削除</button>
  `;
  container.appendChild(row);
}

function addMember() {
  const name = document.getElementById('mName').value.trim();
  if (!name) return alert('メインキャラ名を入力してください。');

  const subChars = [];
  document.querySelectorAll('#subCharContainer .sub-char-row').forEach(row => {
    const sName = row.querySelector('.sub-name').value.trim() || `${name}(サブ)`;
    const sJob = row.querySelector('.sub-job').value;
    const sTeam = row.querySelector('.sub-team').value;
    subChars.push({ name: sName, job: sJob, team: sTeam });
  });

  let linkedDiscordId = state.user && state.user.type === 'discord' ? state.user.id : '';
  if (isAdminUser() && confirm('【管理者機能】他のメンバーの代理として登録しますか？\n（OK＝他人の代理登録／キャンセル＝自分のキャラとして登録）')) {
    linkedDiscordId = '';
  }

  state.members.push({
    id: 'm_' + Date.now(),
    name,
    mainJob: document.getElementById('mMainJob').value,
    mainTeam: document.getElementById('mMainTeam').value,
    subChars,
    comment: document.getElementById('mComment').value.trim(),
    ticket: false,
    discordId: linkedDiscordId
  });

  document.getElementById('mName').value = '';
  document.getElementById('mComment').value = '';
  const subBox = document.getElementById('subCharContainer');
  if (subBox) subBox.innerHTML = '';
  saveToGAS('members');
}

function claimMemberAccount(id) {
  if (!state.user || state.user.type !== 'discord') {
    return alert('Discordアカウントでログインした状態で押してください。');
  }
  const m = state.members.find(x => x.id === id);
  if (!m) return;
  if (!confirm(`「${m.name}」をあなたのDiscordアカウント（${state.user.name}）と紐付けますか？`)) return;

  m.discordId = state.user.id;
  saveToGAS('members');
}

function editMemberByAdmin(id) {
  const m = state.members.find(x => x.id === id);
  if (!m || !canEditMember(m)) return alert('このメンバーを編集する権限がありません。');

  const newName = prompt('キャラ名を入力してください:', m.name);
  if (newName === null) return;
  const newJob = prompt('メイン職を入力してください（ソード/シールド/ボウ/アサシン/スペル/スピリット/キュア/チャント）:', m.mainJob);
  if (newJob === null) return;
  const newTeam = prompt('所属組を入力してください（red=紅 / white=白 / rainbow=虹）:', m.mainTeam);
  if (newTeam === null) return;
  const newComment = prompt('備考・メモを入力してください:', m.comment || '');
  if (newComment === null) return;

  if (newName.trim()) m.name = newName.trim();
  if (newJob.trim()) m.mainJob = newJob.trim();
  if (['red', 'white', 'rainbow'].includes(newTeam.trim())) m.mainTeam = newTeam.trim();
  m.comment = newComment.trim();

  if (isAdminUser()) {
    const subAction = prompt('サブキャラの代理操作（そのまま＝変更なし / add＝サブ追加 / clear＝サブ全消去）:', '');
    if (subAction === 'add') {
      const sName = prompt('追加するサブキャラ名:', `${m.name}(サブ)`);
      const sJob = prompt('サブ職（ソード/シールド/ボウ/アサシン/スペル/スピリット/キュア/チャント）:', 'キュア');
      const sTeam = prompt('別組ヘルプ（空欄=なし / red / white / rainbow）:', '');
      if (sName && sJob) {
        if (!Array.isArray(m.subChars)) m.subChars = [];
        m.subChars.push({ name: sName.trim(), job: sJob.trim(), team: sTeam ? sTeam.trim() : '' });
      }
    } else if (subAction === 'clear') {
      m.subChars = [];
    }
  }
  saveToGAS('members');
}

function toggleMemberTicket(id) {
  const m = state.members.find(x => x.id === id);
  if (m && canEditMember(m)) {
    m.ticket = !m.ticket;
    saveToGAS('members');
  }
}

function deleteMember(id) {
  const m = state.members.find(x => x.id === id);
  if (!m || !canEditMember(m)) return alert('このメンバーを削除する権限がありません。');
  if (!confirm(`「${m.name}」を名簿から削除しますか？`)) return;
  state.members = state.members.filter(x => x.id !== id);
  saveToGAS('members');
}
function filterRoster(team) {
  state.rosterFilter = team;
  renderRoster();
}

function renderRoster() {
  const listEl = document.getElementById('rosterList');
  const countEl = document.getElementById('memberCountBadge');
  if (countEl) countEl.textContent = `${state.members.length}名登録中`;
  if (!listEl) return;

  const filtered = state.rosterFilter === 'all'
    ? state.members
    : state.members.filter(m =>
        m.mainTeam === state.rosterFilter ||
        (Array.isArray(m.subChars) && m.subChars.some(s => s.team === state.rosterFilter))
      );

  listEl.innerHTML = filtered.map(m => {
    const editable = canEditMember(m);
    const canClaim = !m.discordId && state.user && state.user.type === 'discord';
    const subBadges = (Array.isArray(m.subChars) ? m.subChars : []).map(s =>
      `<span class="badge sub">🌱 ${s.name}: ${s.job}${s.team ? ` (${TEAM_LABELS[s.team]}ヘルプ)` : ''}</span>`
    ).join(' ');
    return `
      <div class="member-card">
        <div>
          <strong>${m.name}</strong>
          <span class="badge">${TEAM_LABELS[m.mainTeam] || ''} / ${m.mainJob}</span>
          ${subBadges}
          ${m.discordId ? `<span class="badge discord">Discord連携済</span>` : `<span class="badge">代理登録</span>`}
          <label class="ticket-label">
            <input type="checkbox" ${m.ticket ? 'checked' : ''} ${editable ? '' : 'disabled'} onchange="toggleMemberTicket('${m.id}')"> 🎟 再錬報酬券あり
          </label>
          <p class="memo">${m.comment || ''}</p>
        </div>
        <div style="display:flex; gap:6px; flex-wrap:wrap; flex-shrink:0;">
          ${canClaim ? `<button type="button" class="btn-primary" onclick="claimMemberAccount('${m.id}')">🔗 自分のキャラにする</button>` : ''}
          ${editable ? `<button type="button" class="btn-outline" onclick="editMemberByAdmin('${m.id}')">編集</button>` : ''}
          ${editable ? `<button type="button" class="btn-del" onclick="deleteMember('${m.id}')">削除</button>` : ''}
        </div>
      </div>
    `;
  }).join('');
}

// === 7. 外部助っ人名簿（メモ対応 ＆ ルドラ編成パレット自動連動） ===
function addHelper() {
  const name = document.getElementById('hName').value.trim();
  if (!name) return alert('助っ人キャラ名を入力してください。');
  state.helpers.push({
    id: 'h_' + Date.now(),
    name,
    job: document.getElementById('hJob').value.trim() || '自由',
    server: document.getElementById('hServer').value.trim() || '他鯖',
    memo: document.getElementById('hMemo') ? document.getElementById('hMemo').value.trim() : ''
  });
  document.getElementById('hName').value = '';
  document.getElementById('hJob').value = '';
  document.getElementById('hServer').value = '';
  if (document.getElementById('hMemo')) document.getElementById('hMemo').value = '';
  saveToGAS('helpers');
}

function deleteHelper(id) {
  state.helpers = state.helpers.filter(h => h.id !== id);
  saveToGAS('helpers');
}

function renderHelpers() {
  const el = document.getElementById('helperList');
  if (!el) return;
  el.innerHTML = state.helpers.map(h => `
    <div class="helper-card">
      <div>
        <span>🤝 <strong>${h.name}</strong>（${h.job} / ${h.server}）</span>
        ${h.memo ? `<p class="memo">${h.memo}</p>` : ''}
      </div>
      <button type="button" class="btn-del" onclick="deleteHelper('${h.id}')">削除</button>
    </div>
  `).join('');
}

// === 7.5 管理者設定メニュー ===
function addAdminId() {
  if (!isAdminUser()) return alert('管理者権限がありません。');
  const idInput = document.getElementById('newAdminId');
  const labelInput = document.getElementById('newAdminLabel');
  const id = idInput.value.trim();
  const label = labelInput.value.trim() || '役員・幹部';

  if (!/^\d{17,20}$/.test(id)) {
    return alert('正しいDiscordユーザーID（17〜20桁の半角数字）を入力してください。');
  }
  if (CONFIG.ADMIN_DISCORD_IDS.includes(id) || state.admins.some(a => String(a.id) === id)) {
    return alert('このユーザーIDはすでに管理者として登録されています。');
  }

  state.admins.push({ id, label });
  idInput.value = '';
  labelInput.value = '';
  saveToGAS('admins');
}

function removeAdminId(id) {
  if (!isAdminUser()) return;
  if (!confirm(`Discord ID: ${id} の管理者権限を解除しますか？`)) return;
  state.admins = state.admins.filter(a => String(a.id) !== String(id));
  saveToGAS('admins');
}

function renderAdminPanel() {
  const box = document.getElementById('adminPanelBox');
  const badge = document.getElementById('userBadge');
  if (badge && state.user) {
    badge.textContent = `🌻 ${state.user.name}${isAdminUser() ? ' 👑管理者' : ''}`;
  }
  if (!box) return;

  if (!isAdminUser()) {
    box.style.display = 'none';
    return;
  }
  box.style.display = 'block';

  const listEl = document.getElementById('adminList');
  if (!listEl) return;

  const fixedHtml = CONFIG.ADMIN_DISCORD_IDS.map((id, idx) => `
    <div class="member-card">
      <div><strong>👑 初期管理者 ${idx + 1}</strong> <span class="badge">ID: ${id}</span></div>
      <span class="badge discord">固定権限</span>
    </div>
  `).join('');

  const dynamicHtml = (state.admins || []).map(a => `
    <div class="member-card">
      <div><strong>👑 ${a.label}</strong> <span class="badge">ID: ${a.id}</span></div>
      <button type="button" class="btn-del" onclick="removeAdminId('${a.id}')">解除</button>
    </div>
  `).join('');

  listEl.innerHTML = fixedHtml + dynamicHtml;
}

// === 8. ルドラ週間編成 ＆ 折りたたみ開閉 ===
function toggleRaidSetupDrawer() {
  const el = document.getElementById('raidSetupDrawer');
  if (!el) return;
  el.style.display = el.style.display === 'none' ? 'block' : 'none';
}

function switchRaidTeam(team) {
  state.currentTeam = team;
  state.selectedSlot = null;
  document.querySelectorAll('.team-tab').forEach(b => {
    b.classList.toggle('active', b.dataset.team === team);
  });
  renderRaidBoard();
}

function selectSlot(pt, idx) {
  state.selectedSlot = { team: state.currentTeam, pt, idx };
  const drawer = document.getElementById('raidSetupDrawer');
  if (drawer && drawer.style.display === 'none') drawer.style.display = 'block';
  renderRaidBoard();
}

function assignToSlot(label) {
  if (!state.selectedSlot) return alert('先に上のPT枠（空き枠または交代枠）をタップしてください。');
  const { team, pt, idx } = state.selectedSlot;
  state.raids[team][pt][idx] = label;
  state.selectedSlot = null;
  checkAutoDecide(team);
  saveToGAS('raids');
}

function clearSlot(e, pt, idx) {
  e.stopPropagation();
  const team = state.currentTeam;
  state.raids[team][pt][idx] = '';
  checkAutoDecide(team);
  saveToGAS('raids');
}

function checkAutoDecide(team) {
  const r = state.raids[team];
  const count = [...r.pt1, ...r.pt2].filter(v => v && v.trim() !== '').length;
  r.status = count >= 10 ? 'decided' : 'pending';
}

function updateRaidMeta() {
  const team = state.currentTeam;
  const dayEl = document.getElementById('raidDay');
  const timeEl = document.getElementById('raidTime');
  const diffEl = document.getElementById('raidDifficulty');
  if (dayEl) state.raids[team].day = dayEl.value;
  if (timeEl) state.raids[team].time = timeEl.value;
  if (diffEl) state.raids[team].difficulty = diffEl.value;
  saveToGAS('raids');
}

function resetWednesday() {
  const team = state.currentTeam;
  if (!confirm(`${TEAM_LABELS[team]}の今週の編成と週間予定を水曜リセットしますか？`)) return;
  state.raids[team] = createEmptyRaid();
  saveToGAS('raids');
}

function postRaidLog() {
  const input = document.getElementById('raidLogInput');
  const text = input.value.trim();
  if (!text) return;
  const author = state.user ? state.user.name : 'メンバー';
  state.raids[state.currentTeam].logs.unshift(`${author}: ${text}`);
  input.value = '';
  saveToGAS('raids');
}
// === 8.5 今週の実日付 ＆ 過去日時完全ロック判定 ===
function getWeekDateMap() {
  const jst = getJstNow();
  const effectiveNow = new Date(jst.getTime() - 5 * 3600000);
  const diffFromWed = (effectiveNow.getDay() + 4) % 7;
  const wedDate = new Date(effectiveNow);
  wedDate.setDate(effectiveNow.getDate() - diffFromWed);

  const todayStr = `${effectiveNow.getMonth() + 1}/${effectiveNow.getDate()}`;
  const map = {};
  DAYS_ORDER.forEach((d, idx) => {
    const dt = new Date(wedDate);
    dt.setDate(wedDate.getDate() + idx);
    const md = `${dt.getMonth() + 1}/${dt.getDate()}`;
    map[d] = {
      md,
      full: `${md}(${d})`,
      isToday: md === todayStr,
      dateObj: new Date(dt.getFullYear(), dt.getMonth(), dt.getDate())
    };
  });
  return map;
}

function isSlotPassed(dayChar, timeStr) {
  const jst = getJstNow();
  const adjustedDay = (jst.getDay() + 4) % 7;
  const effectiveIndex = jst.getHours() < 5 ? (adjustedDay + 6) % 7 : adjustedDay;
  const targetIndex = DAYS_ORDER.indexOf(dayChar);

  if (targetIndex < effectiveIndex) return true;
  if (targetIndex > effectiveIndex) return false;

  // 当日の場合：現在時刻（JST）を過ぎているかチェック
  const nowMinutes = jst.getHours() * 60 + jst.getMinutes();
  if (timeStr === '日中') {
    return nowMinutes >= 18 * 60; // 日中は18:00で終了扱い
  }
  const [hh, mm] = timeStr.split(':').map(Number);
  return nowMinutes >= (hh * 60 + mm);
}

function populateRaidDayOptions() {
  const dayEl = document.getElementById('raidDay');
  if (!dayEl) return;
  const dateMap = getWeekDateMap();
  const currentVal = dayEl.value;
  dayEl.innerHTML = `<option value="">開催日を選択</option>` + DAYS_ORDER.map(d => {
    const info = dateMap[d];
    const allSlotsPassed = TIME_SLOTS.every(t => isSlotPassed(d, t));
    if (allSlotsPassed && !isAdminUser()) return '';
    return `<option value="${info.full}">${info.full}${info.isToday ? ' [今日]' : ''}</option>`;
  }).join('');
  if (currentVal) dayEl.value = currentVal;
}

function copyRecruitText() {
  const team = state.currentTeam;
  const r = state.raids[team];
  const missing = 10 - [...r.pt1, ...r.pt2].filter(Boolean).length;
  const dateStr = (r.day || r.time) ? `【${r.day || ''} ${r.time ? (r.time === '日中' ? '日中' : r.time + '〜') : ''}】` : '';
  const msg = `【ルドラ週間募集】${TEAM_LABELS[team]} ${dateStr} あと${missing}名募集中！\nPT1: ${r.pt1.filter(Boolean).join(', ') || '空き'}\nPT2: ${r.pt2.filter(Boolean).join(', ') || '空き'}`;
  navigator.clipboard.writeText(msg);
  alert('募集文をクリップボードにコピーしました！');
}

// === 9. 水曜〜火曜 1週間一望テーブル（1タップ切替：－ ➔ ○ ➔ ▲ ➔ ×） ===
function toggleTimeSlot(memberName, dayChar, timeStr) {
  if (isSlotPassed(dayChar, timeStr) && !isAdminUser()) {
    return alert('すでに過ぎた日時は変更できません。');
  }
  const team = state.currentTeam;
  if (!state.raids[team].schedules) state.raids[team].schedules = {};
  if (!state.raids[team].schedules[memberName]) state.raids[team].schedules[memberName] = {};
  if (!state.raids[team].schedules[memberName][dayChar]) state.raids[team].schedules[memberName][dayChar] = {};

  const cur = state.raids[team].schedules[memberName][dayChar][timeStr] || '';
  const nextMap = { '': '○', '○': '▲', '▲': '×', '×': '' };
  state.raids[team].schedules[memberName][dayChar][timeStr] = nextMap[cur];

  autoDetectBestSchedule(team);
  saveToGAS('raids');
}

function autoDetectBestSchedule(team) {
  const r = state.raids[team];
  const dateMap = getWeekDateMap();
  const targetMembers = state.members.filter(m =>
    m.mainTeam === team || (Array.isArray(m.subChars) && m.subChars.some(s => s.team === team))
  );
  if (!targetMembers.length) return;

  let candidates = [];
  DAYS_ORDER.forEach(d => {
    TIME_SLOTS.forEach(t => {
      if (isSlotPassed(d, t)) return; // 過ぎた日時は自動候補から除外
      let okCount = 0;
      let triCount = 0;
      targetMembers.forEach(m => {
        const dayObj = r.schedules && r.schedules[m.name] && r.schedules[m.name][d];
        const v = (dayObj && typeof dayObj === 'object') ? dayObj[t] : '';
        if (v === '○') okCount++;
        else if (v === '▲') triCount++;
      });
      if (okCount > 0 || triCount > 0) {
        candidates.push({ day: d, fullDate: dateMap[d].full, time: t, okCount, triCount, total: okCount + triCount });
      }
    });
  });

  candidates.sort((a, b) => (b.okCount - a.okCount) || (b.total - a.total));
  r._topCandidates = candidates.slice(0, 3);

  if (candidates.length > 0 && candidates[0].okCount > 0) {
    r.day = candidates[0].fullDate;
    r.time = candidates[0].time;
  }
}

function renderScheduleTable() {
  const container = document.getElementById('weeklyScheduleBox');
  const bestBanner = document.getElementById('bestSlotBanner');
  const unenteredBox = document.getElementById('unenteredBox');
  if (!container) return;

  const team = state.currentTeam;
  const r = state.raids[team];
  const dateMap = getWeekDateMap();

  autoDetectBestSchedule(team);
  updateHeroDatetimeCard(r);

  if (bestBanner) {
    const tops = r._topCandidates || [];
    bestBanner.innerHTML = tops.length
      ? `<strong>🏆 開催候補トップ3（未来の日時から自動集計）：</strong> ` + tops.map((c, i) =>
          `${i + 1}位 <strong>${c.fullDate} ${c.time === '日中' ? '日中' : c.time + '〜'}</strong>（○${c.okCount}名${c.triCount ? `/▲${c.triCount}名` : ''}）`
        ).join(' ／ ')
      : `<strong>📅 開催候補：</strong> まだ未来の予定が入力されていません（下のマスをタップして入力してください）`;
  }

  const targetMembers = state.members.filter(m =>
    m.mainTeam === team || (Array.isArray(m.subChars) && m.subChars.some(s => s.team === team))
  );

  // ヘッダー1行目：日付（水〜火）
  const dayGroupHeads = DAYS_ORDER.map(d => {
    const info = dateMap[d];
    return `<th colspan="${TIME_SLOTS.length}" class="day-group-head day-sep-left ${info.isToday ? 'today-head' : ''}">
      ${info.full}${info.isToday ? ' [今日]' : ''}
    </th>`;
  }).join('');

  // ヘッダー2行目：時間帯（日中/20:00/21:00/21:30/22:00）
  const timeSubHeads = DAYS_ORDER.map(d =>
    TIME_SLOTS.map((t, idx) => {
      const passed = isSlotPassed(d, t);
      return `<th class="${idx === 0 ? 'day-sep-left' : ''} ${passed ? 'day-passed' : ''}">${t}</th>`;
    }).join('')
  ).join('');

  // ヘッダー3行目：参加可能合計
  const sumCells = DAYS_ORDER.map(d =>
    TIME_SLOTS.map((t, idx) => {
      const passed = isSlotPassed(d, t);
      if (passed) return `<th class="${idx === 0 ? 'day-sep-left' : ''} day-passed">終</th>`;
      let ok = 0, tri = 0;
      targetMembers.forEach(m => {
        const dObj = r.schedules && r.schedules[m.name] && r.schedules[m.name][d];
        const v = (dObj && typeof dObj === 'object') ? dObj[t] : '';
        if (v === '○') ok++;
        else if (v === '▲') tri++;
      });
      return `<th class="${idx === 0 ? 'day-sep-left' : ''} ${ok >= 10 ? 'full-ready' : ''}">${ok}${tri ? `<small>+${tri}</small>` : ''}</th>`;
    }).join('')
  ).join('');

  // メンバー行
  const rows = targetMembers.map(m => {
    const userEditable = canEditMember(m);
    const cells = DAYS_ORDER.map(d =>
      TIME_SLOTS.map((t, idx) => {
        const passed = isSlotPassed(d, t);
        const editable = userEditable && (!passed || isAdminUser());
        const dObj = (r.schedules && r.schedules[m.name] && r.schedules[m.name][d]) || {};
        const v = (typeof dObj === 'object') ? (dObj[t] || '') : '';
        const cls = v === '○' ? 'val-ok' : (v === '▲' ? 'val-tri' : (v === '×' ? 'val-ng' : ''));
        const clickAttr = editable ? `onclick="toggleTimeSlot('${m.name}','${d}','${t}')"` : '';
        return `<td class="slot-cell ${idx === 0 ? 'day-sep-left' : ''} ${cls} ${passed ? 'day-passed' : ''}" ${clickAttr}>${v || '－'}</td>`;
      }).join('')
    ).join('');
    return `<tr><td><strong>${m.name}</strong><br><small>${m.mainJob}</small></td>${cells}</tr>`;
  }).join('');

  container.innerHTML = `
    <table class="schedule-table">
      <thead>
        <tr><th rowspan="2">メンバー</th>${dayGroupHeads}</tr>
        <tr>${timeSubHeads}</tr>
        <tr class="slot-sum-row"><th>○人数</th>${sumCells}</tr>
      </thead>
      <tbody>${rows || '<tr><td colspan="36">この組のメンバーが未登録です</td></tr>'}</tbody>
    </table>
  `;

  if (unenteredBox) {
    const unentered = targetMembers.filter(m => {
      const mSched = r.schedules && r.schedules[m.name];
      if (!mSched) return true;
      return !DAYS_ORDER.some(d => mSched[d] && typeof mSched[d] === 'object' && Object.values(mSched[d]).some(Boolean));
    }).map(m => m.name);
    unenteredBox.innerHTML = unentered.length
      ? `<strong>⏳ 今週の予定 未入力メンバー（${unentered.length}名）：</strong> ${unentered.join('、')}`
      : `<strong>✅ この組のメンバー全員が今週の予定を入力済みです！</strong>`;
  }
}
// === 10. 特大日時パネル ＆ ルドラ週間編成ボード描画 ===
function updateHeroDatetimeCard(r) {
  const heroEl = document.getElementById('raidHeroDatetime');
  if (!heroEl) return;
  const diffMap = { easy: '🟢イージー', normal: '🟡ノーマル', hard: '🔴ハード' };
  const diffText = r.difficulty ? ` ／ ${diffMap[r.difficulty] || r.difficulty}` : '';
  const timeText = r.time ? (r.time === '日中' ? '日中' : r.time + '〜') : '';
  if (r.day || r.time) {
    heroEl.textContent = `${r.day || '日付未定'} ${timeText}${diffText}`;
  } else {
    heroEl.textContent = `日時未定（下の1週間表から自動反映されます）${diffText}`;
  }
}

function getMemberStatusForRaid(memberName, r) {
  if (!r.day || !r.time) return '';
  const match = r.day.match(/\((.)\)/);
  const dayChar = match ? match[1] : r.day.replace('曜', '');
  const dObj = r.schedules && r.schedules[memberName] && r.schedules[memberName][dayChar];
  const v = (dObj && typeof dObj === 'object') ? dObj[r.time] : '';
  return v ? ` [${v}]` : '';
}

function renderRaidBoard() {
  populateRaidDayOptions();
  const team = state.currentTeam;
  const r = state.raids[team];
  const badge = document.getElementById('raidStatusBadge');
  if (badge) badge.textContent = r.status === 'decided' ? '✅ 10名決定済み' : '⏳ 調整中';
  const dayEl = document.getElementById('raidDay');
  if (dayEl) dayEl.value = r.day || '';
  const timeEl = document.getElementById('raidTime');
  if (timeEl) timeEl.value = r.time || '';
  const diffEl = document.getElementById('raidDifficulty');
  if (diffEl) diffEl.value = r.difficulty || '';

  updateHeroDatetimeCard(r);

  ['pt1', 'pt2'].forEach(pt => {
    const container = document.getElementById(pt + 'Slots');
    if (!container) return;
    container.innerHTML = r[pt].map((val, idx) => {
      const isSel = state.selectedSlot && state.selectedSlot.team === team && state.selectedSlot.pt === pt && state.selectedSlot.idx === idx;
      return `<div class="slot-item ${isSel ? 'selected' : ''}" onclick="selectSlot('${pt}', ${idx})">
        <span>${idx + 1}. ${val || '（空き枠）'}</span>
        ${val ? `<button type="button" onclick="clearSlot(event, '${pt}', ${idx})">×</button>` : ''}
      </div>`;
    }).join('');
  });

  const pal = document.getElementById('memberPalette');
  if (pal) {
    const mBtns = [];
    state.members.forEach(m => {
      const ticketIcon = m.ticket ? '🎟' : '';
      const schedBadge = getMemberStatusForRaid(m.name, r);
      mBtns.push(`<button type="button" onclick="assignToSlot('${m.name}(${m.mainJob})')">🌻 ${m.name} [${m.mainJob}]${ticketIcon}${schedBadge}</button>`);
      if (Array.isArray(m.subChars)) {
        m.subChars.forEach(s => {
          mBtns.push(`<button type="button" onclick="assignToSlot('${s.name}(${s.job})')">🌱 ${s.name} [${s.job}]${schedBadge}</button>`);
        });
      }
    });
    const hBtns = state.helpers.map(h => `<button type="button" class="helper-btn" onclick="assignToSlot('🤝${h.name}(${h.job})')">🤝 ${h.name} [${h.job}]</button>`);
    pal.innerHTML = [...mBtns, ...hBtns].join('');
  }

  const logEl = document.getElementById('raidLogList');
  if (logEl) logEl.innerHTML = (r.logs || []).map(l => `<li>${l}</li>`).join('');

  renderScheduleTable();
}

function getMissingRoleHint(filledList) {
  const joined = filledList.join(' ');
  const hints = [];
  if (!joined.includes('シールド') && !joined.includes('ソード')) hints.push('タンク枠');
  if (!joined.includes('キュア')) hints.push('キュア');
  if (!joined.includes('チャント')) hints.push('チャント');
  return hints.length ? `（不足目安: ${hints.join('・')}）` : '';
}

function renderHomeSummary() {
  const sumEl = document.getElementById('homeRaidSummary');
  const banEl = document.getElementById('missingBanner');
  let alerts = [];

  if (sumEl) {
    sumEl.innerHTML = ['red', 'white', 'rainbow'].map(t => {
      const r = state.raids[t];
      const filledArr = [...r.pt1, ...r.pt2].filter(Boolean);
      const miss = 10 - filledArr.length;
      const timeStr = r.time ? (r.time === '日中' ? '日中' : r.time + '〜') : '';
      const dateLine = (r.day || r.time)
        ? `<div style="font-size:0.95rem; font-weight:900; color:var(--primary); margin:4px 0;">📅 ${r.day || ''} ${timeStr}</div>`
        : `<div style="font-size:0.82rem; color:var(--text-muted); margin:4px 0;">📅 日時未定</div>`;
      if (miss > 0) {
        const roleHint = getMissingRoleHint(filledArr);
        alerts.push(`${TEAM_LABELS[t]}: あと${miss}名${roleHint}`);
      }
      return `<div class="summary-card" onclick="showTab('raid'); switchRaidTeam('${t}')">
        <strong>${TEAM_LABELS[t]}</strong>
        ${dateLine}
        <span>${r.status === 'decided' ? '✅ 決定済み (10/10)' : `⏳ 調整中 (${filledArr.length}/10名)`}</span>
      </div>`;
    }).join('');
  }

  if (banEl) {
    banEl.innerHTML = alerts.length
      ? `<strong>⚔ 直近レイド不足チェック：</strong> ${alerts.join(' ／ ')}`
      : `<strong>🎉 全組（紅・白・虹）10名編成が完了しています！</strong>`;
  }
}

function renderAll() {
  renderHomeSummary();
  renderRoster();
  renderHelpers();
  renderRaidBoard();
  renderAdminPanel();
}

// === 11. 起動処理（保存テーマ復元含む） ===
window.addEventListener('DOMContentLoaded', () => {
  if (localStorage.getItem('himawari_theme') !== 'light') {
    document.body.classList.add('dark-mode');
  }
  initAuth();
  updateClocks();
  setInterval(updateClocks, 1000);
  renderAll();
});
