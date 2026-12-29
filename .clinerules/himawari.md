# 向日葵ポータル開発ルール
- CSS/JS/HTMLを分離し、JSから `<style>` を動的注入しない。
- JSで要素やバッジを消すときは、同じ回答で `custom-ui.css` の余白・行高・配置調整もまとめて出す。
- 変更は最小差分にし、対象外ファイル（workflows・自動生成JSON・GAS/merge系同期コア・既存ID・永続化キー・公開フック）は変更しない。
- 横スクロール対策で過去日列（`.past-col` 等）を `display: none` で隠さない。
- 最初はPlanで方針と対象ファイルを確認してからActへ進み、差分を承認してから適用する。
- 完了前に構文確認（該当JSの `node --check` 等）と、昼/夜テーマ・終了済み表示・横スクロール・`×` 位置の確認を行う。
- `GAS_URL`、`BACKUP_PASS`、Botトークン、署名付きURLをコードや docs に書かない。

script.js の修正（5箇所）

の初期化（let state = { ... } 内）を以下に更新し、直後に window.hmwAppState = state; を追加してください。
JavaScript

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

内のデータ適用部分を以下に更新（編集中のフォーム保護・versions と lastServerMembers の保存）：
JavaScript

if (hmwGetAllInFlight) return;

if (state.isSyncing || state.editingMemberId) return;

const regDrawer = document.getElementById('reg-drawer');

if (regDrawer && regDrawer.style.display === 'block') return;

if (typeof hmwPendingScheduleEdits !== 'undefined' && hmwPendingScheduleEdits.size > 0) return;

if (window.hmwHasPendingRaidSave && window.hmwHasPendingRaidSave()) return;

if (Date.now() - lastSaveTime < 12000) return;

if (document.activeElement && ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;

さらに syncFromGAS 内でサーバーのメタ情報を保存している箇所：

JavaScript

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

の成功後に即座に画面を再同期する：
JavaScript

if (data && data.ok) {

lastSaveTime = 0;

await syncFromGAS(true);

showToast(`✨ ${data.updatedCount || 0}キャラのGS・CPを更新しました！`);

}

hmwFlushRaidPatches 内で data.version / data.versions を更新：
if (data.raid) ブロック内の state.sync 更新箇所に以下を追記：
JavaScript

if (typeof data.version === 'number') state.sync.version = data.version;

if (data.versions) state.sync.versions = Object.assign({}, state.sync.versions, data.versions);

if (data.updatedAt) {

state.sync.updatedAt = data.updatedAt;

if (state.sync.updatedAts) state.sync.updatedAts.raid = data.updatedAt;

}

saveToGAS のセクション別バージョン送信 ＆ members/logs/admins 競合時のマージ保護：
saveToGAS の body 生成〜if (data.conflict)〜成功時更新を以下に差し替えてください（既存の hmwMergeMembersClient ヘルパーを追加しています）：
JavaScript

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

if (!baseMap.has(key)) merged.push(lm); // 自分が新規追加したメンバーを保持

});

return merged;

}

そして saveToGAS の body 定義と if (data.conflict) ブロック、成功時更新を以下のようにします：

JavaScript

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

if (data.conflict) 内の更新部分（latestPayload 取得後）：

JavaScript

if (latestPayload && typeof latestPayload === 'object') {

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

state.sync.lastServerRaids = hmwClone(serverRaids);



if (collisions.length > 0) {

hmwNotifySync(`同じ枠・予定が同時更新されました（${collisions.slice(0, 2).join(' / ')}）。内容を確認してください。`, 'warn');

renderAll();

hmwMarkScheduleConflicts(scheduleCollisions, scheduleEditsSnapshot);

window.hmwSetSyncStatus?.('error', `競合: ${collisions.slice(0, 2).join(' / ')}`);

return { ok: false, conflict: true, collisions };

}

}



if (Array.isArray(latestPayload.members)) {

const normalizedSrvMembers = latestPayload.members.map(normalizeMemberForState);

state.members = hmwMergeMembersClient(

normalizedSrvMembers,

localBaseMembers || [],

localNextMembers,

deletedIdsSnapshot

);

state.sync.lastServerMembers = hmwClone(normalizedSrvMembers);

}

if (Array.isArray(latestPayload.admins)) {

const srvIds = new Set(latestPayload.admins.map(a => a.id));

const addedAdmins = localNextAdmins.filter(a => !srvIds.has(a.id));

state.admins = [...latestPayload.admins, ...addedAdmins];

}

if (Array.isArray(latestPayload.logs)) {

const seenLog = new Set();

state.logs = [...localNextLogs, ...latestPayload.logs].filter(l => {

const k = `${l.time || ''}|${l.team || ''}|${l.msg || ''}`;

if (seenLog.has(k)) return false;

seenLog.add(k);

return true;

}).slice(0, 200);

}



state.sync.updatedAt = latestJson.updatedAt || latestPayload.updatedAt || data.updatedAt || '';

if (latestJson.updatedAts) state.sync.updatedAts = latestJson.updatedAts;

if (typeof latestJson.version === 'number') state.sync.version = latestJson.version;

if (latestJson.versions) state.sync.versions = latestJson.versions;



state.sync.inFlight = false;

return await saveToGAS(normalizedPayload);

}

そして成功時（hmwRaidConflictRetryCount = 0; の後）：

JavaScript

state.sync.updatedAt = data.updatedAt || state.sync.updatedAt;

if (data.updatedAts) state.sync.updatedAts = data.updatedAts;

if (typeof data.version === 'number') state.sync.version = data.version;

if (data.versions) state.sync.versions = Object.assign({}, state.sync.versions, data.versions);

state.sync.lastServerRaids = hmwClone(state.raids);

state.sync.lastServerMembers = hmwClone(state.members);

以上です