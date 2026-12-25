const PASS_CODE = "himaeri2";

function getOrCreateSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName("DB");
  if (!sheet) {
    sheet = ss.insertSheet("DB");
    sheet.getRange("A1:C1").setValues([["KEY", "JSON_DATA", "UPDATED_AT"]]);
  }
  return sheet;
}

function upsertKey(sheet, keyName, jsonObj, nowStr) {
  const lastRow = Math.max(sheet.getLastRow(), 1);
  const keys = sheet.getRange(1, 1, lastRow, 1).getValues().flat();
  const idx = keys.indexOf(keyName);
  const strVal = JSON.stringify(jsonObj);
  if (idx !== -1) {
    sheet.getRange(idx + 1, 2, 1, 2).setValues([[strVal, nowStr]]);
  } else {
    sheet.appendRow([keyName, strVal, nowStr]);
  }
}

function getMemberKey(m) {
  if (!m) return "";
  return String(m.id || m.name || "").trim().toLowerCase();
}

function hasNonEmptyValue(v) {
  return v !== undefined && v !== null && String(v).trim() !== "";
}

function readLatestMembers(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const rows = sheet.getRange(2, 1, lastRow - 1, 3).getValues();
  for (let i = rows.length - 1; i >= 0; i--) {
    if (String(rows[i][0]).trim() === "members" && rows[i][1]) {
      try {
        const parsed = JSON.parse(rows[i][1]);
        if (Array.isArray(parsed)) return parsed;
      } catch (e) {}
    }
  }
  return [];
}

function readLatestRaid(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;
  const rows = sheet.getRange(2, 1, lastRow - 1, 3).getValues();
  for (let i = rows.length - 1; i >= 0; i--) {
    const k = String(rows[i][0]).trim();
    if ((k === "raid" || k === "raids") && rows[i][1]) {
      try {
        const parsed = JSON.parse(rows[i][1]);
        if (parsed && typeof parsed === "object") return parsed;
      } catch (e) {}
    }
  }
  return null;
}

function getLatestUpdatedAt(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return "";
  const rows = sheet.getRange(2, 1, lastRow - 1, 3).getValues();
  let latest = "";
  for (let i = 0; i < rows.length; i++) {
    const k = String(rows[i][0]).trim();
    if (k.indexOf("BACKUP_") === 0) continue;
    const t = rows[i][2] ? String(rows[i][2]).trim() : "";
    if (t && t > latest) latest = t;
  }
  return latest;
}

function countRaidDataStats(raidObj) {
  const stats = { slotCount: 0, scheduleCount: 0, memoCount: 0, teamCount: 0 };
  if (!raidObj || typeof raidObj !== "object") return stats;
  const keys = ["aka", "shiro", "niji"];
  keys.forEach(k => {
    const team = raidObj[k] || (k === "aka" ? raidObj.red : k === "shiro" ? raidObj.white : raidObj.rainbow);
    if (!team || !Array.isArray(team.runs)) return;
    stats.teamCount++;
    team.runs.forEach(run => {
      if (!run || typeof run !== "object") return;
      if (Array.isArray(run.slots)) {
        run.slots.forEach(s => {
          if (String(s || "").trim()) stats.slotCount++;
        });
      }
      if (run.schedule && typeof run.schedule === "object") {
        Object.values(run.schedule).forEach(row => {
          if (!row || typeof row !== "object") return;
          Object.values(row).forEach(v => {
            if (String(v || "").trim()) stats.scheduleCount++;
          });
        });
      }
      if (run.weekBuckets && typeof run.weekBuckets === "object") {
        Object.values(run.weekBuckets).forEach(bucket => {
          if (!bucket || typeof bucket !== "object") return;
          if (bucket.schedule && typeof bucket.schedule === "object") {
            Object.values(bucket.schedule).forEach(row => {
              if (!row || typeof row !== "object") return;
              Object.values(row).forEach(v => {
                if (String(v || "").trim()) stats.scheduleCount++;
              });
            });
          }
          if (bucket.memos && typeof bucket.memos === "object") {
            Object.values(bucket.memos).forEach(v => {
              if (String(v || "").trim()) stats.memoCount++;
            });
          }
        });
      }
      if (run.memos && typeof run.memos === "object") {
        Object.values(run.memos).forEach(v => {
          if (String(v || "").trim()) stats.memoCount++;
        });
      }
    });
  });
  return stats;
}

function isDangerousRaidOverwrite(currentRaid, incomingRaid, allowReset) {
  if (allowReset === true) return { blocked: false, reason: "" };
  if (!currentRaid || !incomingRaid || typeof incomingRaid !== "object") {
    return { blocked: false, reason: "" };
  }
  const cur = countRaidDataStats(currentRaid);
  const inc = countRaidDataStats(incomingRaid);

  if ((cur.slotCount > 0 || cur.scheduleCount > 0) && inc.slotCount === 0 && inc.scheduleCount === 0) {
    return { blocked: true, reason: "PREVENT_EMPTY_RAID_OVERWRITE" };
  }
  if (cur.slotCount >= 4 && inc.slotCount === 0) {
    return { blocked: true, reason: "PREVENT_SLOT_WIPE" };
  }
  return { blocked: false, reason: "" };
}

function mergeSubCharsSafely(prevSubs, incSubs, statsOnly) {
  const prevArr = Array.isArray(prevSubs) ? prevSubs : [];
  const incArr = Array.isArray(incSubs) ? incSubs : [];
  const map = new Map();
  const order = [];

  prevArr.forEach(s => {
    const sk = getMemberKey(s);
    if (!sk) return;
    map.set(sk, Object.assign({}, s));
    order.push(sk);
  });

  incArr.forEach(s => {
    const sk = getMemberKey(s);
    if (!sk) return;
    const sp = map.get(sk);
    if (!sp) {
      if (!statsOnly) {
        map.set(sk, Object.assign({}, s));
        order.push(sk);
      }
      return;
    }
    const mergedSub = statsOnly
      ? Object.assign({}, sp, {
          region: hasNonEmptyValue(s.region) ? s.region : sp.region,
          gs: hasNonEmptyValue(s.gs) ? s.gs : sp.gs,
          cp: hasNonEmptyValue(s.cp) ? s.cp : sp.cp,
          cpError: s.cpError !== undefined ? Boolean(s.cpError) : Boolean(sp.cpError),
          cpUpdatedAt: hasNonEmptyValue(s.cpUpdatedAt) ? s.cpUpdatedAt : sp.cpUpdatedAt
        })
      : Object.assign({}, sp, s, {
          region: hasNonEmptyValue(s.region) ? s.region : sp.region,
          gs: hasNonEmptyValue(s.gs) ? s.gs : sp.gs,
          cp: hasNonEmptyValue(s.cp) ? s.cp : sp.cp,
          cpError: s.cpError !== undefined ? Boolean(s.cpError) : Boolean(sp.cpError),
          cpUpdatedAt: hasNonEmptyValue(s.cpUpdatedAt) ? s.cpUpdatedAt : sp.cpUpdatedAt
        });
    map.set(sk, mergedSub);
  });

  return order.map(k => map.get(k));
}

function mergeMembersSafely(currentMembers, incomingMembers, options) {
  const opts = options || {};
  const map = new Map();
  const order = [];

  currentMembers.forEach(m => {
    const key = getMemberKey(m);
    if (!key) return;
    map.set(key, Object.assign({}, m));
    order.push(key);
  });

  incomingMembers.forEach(inc => {
    const key = getMemberKey(inc);
    if (!key) return;
    const prev = map.get(key);
    if (!prev) {
      if (opts.allowAdd !== false) {
        map.set(key, Object.assign({}, inc));
        order.push(key);
      }
      return;
    }

    if (opts.statsOnly) {
      prev.region = hasNonEmptyValue(inc.region) ? inc.region : prev.region;
      prev.gs = hasNonEmptyValue(inc.gs) ? inc.gs : prev.gs;
      prev.cp = hasNonEmptyValue(inc.cp) ? inc.cp : prev.cp;
      prev.cpError = inc.cpError !== undefined ? Boolean(inc.cpError) : Boolean(prev.cpError);
      prev.cpUpdatedAt = hasNonEmptyValue(inc.cpUpdatedAt) ? inc.cpUpdatedAt : prev.cpUpdatedAt;

      if (Array.isArray(inc.subChars)) {
        prev.subChars = mergeSubCharsSafely(prev.subChars, inc.subChars, true);
      }
    } else {
      const merged = Object.assign({}, prev, inc, {
        region: hasNonEmptyValue(inc.region) ? inc.region : prev.region,
        gs: hasNonEmptyValue(inc.gs) ? inc.gs : prev.gs,
        cp: hasNonEmptyValue(inc.cp) ? inc.cp : prev.cp,
        cpError: inc.cpError !== undefined ? Boolean(inc.cpError) : Boolean(prev.cpError),
        cpUpdatedAt: hasNonEmptyValue(inc.cpUpdatedAt) ? inc.cpUpdatedAt : prev.cpUpdatedAt
      });
      if (Array.isArray(inc.subChars) || Array.isArray(prev.subChars)) {
        merged.subChars = mergeSubCharsSafely(prev.subChars, inc.subChars, false);
      }
      map.set(key, merged);
    }
  });

  return order.map(k => map.get(k));
}

function parseShugoRegionAndName(raw) {
  const m = String(raw || "").match(/shugo\.gg\/(?:[^\/]+\/)*([a-z]{2,4}-[a-z0-9-]+)\/([^\/\?#]+)/i);
  if (!m) return null;
  let name = m[2];
  try { name = decodeURIComponent(name); } catch (e) {}
  return { region: m[1].toLowerCase(), name: name };
}

function inspectShugoUrlRegionGas(raw) {
  const str = String(raw || "").trim();
  const match = str.match(/https?:\/\/(?:www\.)?shugo\.gg\/(?:[^\/\s?#]+\/)*([a-z]{2,4}-[a-z0-9-]+)\/([^\/\?#]+)/i);
  if (!match) return { hasUrl: false, region: "", isMismatch: false };
  const region = match[1].toLowerCase();
  return { hasUrl: true, region: region, isMismatch: region !== "as-ariel" };
}

function normalizeShugoRegion(regionOrServer, searchName) {
  const parsed = parseShugoRegionAndName(searchName);
  if (parsed && parsed.region) return parsed.region;

  const raw = String(regionOrServer || "").trim().toLowerCase();
  if (!raw) return "as-ariel";
  if (/^[a-z]{2,4}-[a-z0-9-]+$/.test(raw)) return raw;
  return "as-ariel";
}

function resolvePureCharNameByRegion(displayName, searchName, memberObj) {
  const m = memberObj || {};
  const preferDisplay =
    m.cpSource === "display" ||
    m.useDisplayNameForCP === true ||
    m.ignoreSearchNameForCP === true;

  let raw = preferDisplay ? "" : String(searchName || "").trim();
  if (raw) {
    const parsed = parseShugoRegionAndName(raw);
    if (parsed && parsed.name) {
      return String(parsed.name).replace(/[\(（][^\)）]*[\)）]\s*$/g, "").trim();
    }
    return raw.replace(/[\(（][^\)）]*[\)）]\s*$/g, "").trim();
  }
  return String(displayName || "")
    .replace(/[\(（][^\)）]*[\)）]\s*$/g, "")
    .trim();
}

function fetchCharacterStats(displayName, searchName, memberObj) {
  const m = memberObj || {};
  const region = normalizeShugoRegion(
    m.shugoRegion || m.region || m.server,
    searchName
  );
  const pureName = resolvePureCharNameByRegion(displayName, searchName, m);
  if (!pureName) return null;

  const encodedName = encodeURIComponent(pureName);
  const url = `https://shugo.gg/ja/character/global/${region}/${encodedName}`;

  try {
    const res = UrlFetchApp.fetch(url, {
      muteHttpExceptions: true,
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
      }
    });
    if (res.getResponseCode() !== 200) return null;
    const html = res.getContentText();
    const gsMatch = html.match(/(\d{1,3}(?:,\d{3})*|\d+)\s*GS/i);
    const cpMatch = html.match(/(?:戦闘力|CP)[^\d]{0,15}(\d{1,3}(?:,\d{3})+|\d{4,7})/i);

    if (!gsMatch && !cpMatch) return null;
    return {
      gs: gsMatch ? gsMatch[1] : "",
      cp: cpMatch ? cpMatch[1] : "",
      region: region
    };
  } catch (e) {
    return null;
  }
}

function buildUpdateCPOptions(source) {
  const src = source || {};
  const opts = {};
  if (src.startIndex !== undefined && src.startIndex !== "") opts.startIndex = Number(src.startIndex);
  if (src.maxItems !== undefined && src.maxItems !== "") opts.maxItems = Number(src.maxItems);
  if (src.timeBudgetMs !== undefined && src.timeBudgetMs !== "") opts.timeBudgetMs = Number(src.timeBudgetMs);
  return opts;
}

function updateAllCharactersCP(options, existingLock) {
  const opts = options || {};
  const startIndex = Math.max(0, Number(opts.startIndex) || 0);
  const maxItems = Math.max(1, Number(opts.maxItems) || 25);
  const timeBudgetMs = Math.max(30000, Number(opts.timeBudgetMs) || 270000);
  const startedAt = Date.now();

  const sheet = getOrCreateSheet();
  const baseMembers = readLatestMembers(sheet);
  if (!baseMembers.length) return { ok: false, error: "EMPTY_MEMBERS" };
  if (startIndex >= baseMembers.length) {
    return { ok: true, updatedCount: 0, processedCount: 0, nextIndex: 0, remainingCount: 0, partial: false };
  }

  const nowStr = Utilities.formatDate(new Date(), "Asia/Tokyo", "yyyy/MM/dd HH:mm:ss");
  const patches = [];
  let updatedCount = 0;
  let processedCount = 0;
  let nextIndex = baseMembers.length;
  let partial = false;

  for (let i = startIndex; i < baseMembers.length; i++) {
    if (processedCount >= maxItems || (Date.now() - startedAt) >= timeBudgetMs) {
      nextIndex = i;
      partial = true;
      break;
    }

    const m = baseMembers[i];
    const mainRegion = normalizeShugoRegion(
      m.shugoRegion || m.region || m.server,
      m.searchName
    );
    const urlInfo = inspectShugoUrlRegionGas(m.searchName);
    if (urlInfo.isMismatch) {
      Logger.log("[WARN] 別リージョンURL検知: " + m.name + " (" + urlInfo.region + ")");
    }

    const mainStats = fetchCharacterStats(m.name, m.searchName, Object.assign({}, m, { region: mainRegion }));
    const subPatches = [];

    if (Array.isArray(m.subChars)) {
      for (let j = 0; j < m.subChars.length; j++) {
        const s = m.subChars[j];
        const subRegion = normalizeShugoRegion(
          s.shugoRegion || s.region || s.server || mainRegion,
          s.searchName
        );
        const subStats = fetchCharacterStats(s.name, s.searchName, Object.assign({}, s, { region: subRegion }));
        subPatches.push({
          id: s.id,
          name: s.name,
          region: subRegion,
          gs: subStats && subStats.gs ? subStats.gs : s.gs,
          cp: subStats && subStats.cp ? subStats.cp : s.cp,
          cpError: !subStats,
          cpUpdatedAt: subStats ? nowStr : s.cpUpdatedAt
        });
        if (subStats) updatedCount++;
        Utilities.sleep(600);
      }
    }

    patches.push({
      id: m.id,
      name: m.name,
      region: mainRegion,
      gs: mainStats && mainStats.gs ? mainStats.gs : m.gs,
      cp: mainStats && mainStats.cp ? mainStats.cp : m.cp,
      cpError: !mainStats,
      cpUpdatedAt: mainStats ? nowStr : m.cpUpdatedAt,
      subChars: subPatches
    });
    if (mainStats) updatedCount++;
    processedCount++;
    Utilities.sleep(600);
  }

  const ownsLock = !existingLock;
  const lock = existingLock || LockService.getScriptLock();
  if (ownsLock) {
    lock.waitLock(15000);
  }
  try {
    const latest = readLatestMembers(sheet);
    if (!latest.length) return { ok: false, error: "EMPTY_MEMBERS_ON_MERGE" };
    upsertKey(sheet, "BACKUP_MEMBERS", latest, nowStr);
    const merged = mergeMembersSafely(latest, patches, { statsOnly: true, allowAdd: false });
    upsertKey(sheet, "members", merged, nowStr);
    const remainingCount = Math.max(0, latest.length - nextIndex);
    return {
      ok: true,
      updatedCount: updatedCount,
      processedCount: processedCount,
      startIndex: startIndex,
      nextIndex: partial ? nextIndex : 0,
      remainingCount: partial ? remainingCount : 0,
      partial: partial,
      updatedAt: nowStr
    };
  } catch (err) {
    return { ok: false, error: String(err) };
  } finally {
    if (ownsLock) {
      lock.releaseLock();
    }
  }
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  if (!e || !e.parameter || e.parameter.pass !== PASS_CODE) {
    return jsonResponse({ ok: false, error: "AUTH_ERROR" });
  }
  if (e.parameter.action === "updateCP") {
    const result = updateAllCharactersCP(buildUpdateCPOptions(e.parameter));
    return jsonResponse(result);
  }

  const sheet = getOrCreateSheet();
  const lastRow = sheet.getLastRow();
  const res = { ok: true, updatedAt: "" };
  if (lastRow >= 2) {
    const rows = sheet.getRange(2, 1, lastRow - 1, 3).getValues();
    rows.forEach(r => {
      const k = String(r[0]).trim();
      if (!r[1]) return;
      try {
        if (k === "members") res.members = JSON.parse(r[1]);
        if (k === "helpers") res.helpers = JSON.parse(r[1]);
        if (k === "raid" || k === "raids") {
          const parsed = JSON.parse(r[1]);
          res.raid = parsed;
          res.raids = parsed;
        }
        if (k === "logs") res.logs = JSON.parse(r[1]);
        if (k === "admins") res.admins = JSON.parse(r[1]);
        if (k.indexOf("BACKUP_") !== 0 && r[2] && String(r[2]) > res.updatedAt) {
          res.updatedAt = String(r[2]);
        }
      } catch (err) {}
    });
  }
  return jsonResponse(res);
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse({ ok: false, error: "EMPTY_BODY" });
    }
    const body = JSON.parse(e.postData.contents);
    const src = (body && body.data && typeof body.data === "object") ? body.data : body;
    const reqPass = body.pass || src.pass;

    // 互換維持：旧クライアントが pass を省略した場合のみ許可し、誤った pass は拒否
    if (reqPass !== undefined && reqPass !== "" && reqPass !== PASS_CODE) {
      return jsonResponse({ ok: false, error: "AUTH_ERROR" });
    }

    if (body.action === "updateCP") {
      const result = updateAllCharactersCP(buildUpdateCPOptions(body), lock);
      return jsonResponse(result);
    }

    const sheet = getOrCreateSheet();
    const latestUpdatedAt = getLatestUpdatedAt(sheet);
    const baseUpdatedAt = String(body.baseUpdatedAt || "").trim();

    if (baseUpdatedAt && latestUpdatedAt && baseUpdatedAt !== latestUpdatedAt) {
      return jsonResponse({
        ok: false,
        conflict: true,
        updatedAt: latestUpdatedAt,
        error: "CONFLICT"
      });
    }

    const nowStr = Utilities.formatDate(new Date(), "Asia/Tokyo", "yyyy/MM/dd HH:mm:ss");
    const pendingDeleted = Array.isArray(body.pendingDeletedMemberIds)
      ? body.pendingDeletedMemberIds
      : (Array.isArray(body.deletedMemberIds) ? body.deletedMemberIds : []);
    const hasDeletedIds = pendingDeleted.length > 0;
    const allowRaidReset = body.allowRaidReset === true;
    const section = String(body.section || "all");

    const membersInput = Array.isArray(src.members) ? src.members : body.members;
    const helpersInput = Array.isArray(src.helpers) ? src.helpers : body.helpers;
    const raidData = (src.raids !== undefined ? src.raids : src.raid) !== undefined
      ? (src.raids !== undefined ? src.raids : src.raid)
      : (body.raids !== undefined ? body.raids : body.raid);
    const logsInput = Array.isArray(src.logs) ? src.logs : body.logs;
    const adminsInput = Array.isArray(src.admins) ? src.admins : body.admins;

    if ((section === "all" || section === "members") && (Array.isArray(membersInput) || hasDeletedIds)) {
      const currentMembers = readLatestMembers(sheet);
      if (currentMembers.length > 0) {
        upsertKey(sheet, "BACKUP_MEMBERS", currentMembers, nowStr);
      }
      let nextMembers = Array.isArray(membersInput) && membersInput.length > 0
        ? mergeMembersSafely(currentMembers, membersInput, { statsOnly: false, allowAdd: true })
        : currentMembers.slice();

      if (Array.isArray(membersInput) && !hasDeletedIds && currentMembers.length > 0) {
        // クライアント側で削除・編集された配列を基準に同期（ただし既存名簿が大幅減少する誤送信は保護）
        const incomingKeys = new Set(membersInput.map(getMemberKey).filter(Boolean));
        if (incomingKeys.size > 0) {
          nextMembers = nextMembers.filter(m => incomingKeys.has(getMemberKey(m)));
        }
      }

      if (hasDeletedIds) {
        const delSet = new Set(pendingDeleted.map(x => String(x).trim().toLowerCase()));
        nextMembers = nextMembers.filter(m => !delSet.has(getMemberKey(m)));
      }
      upsertKey(sheet, "members", nextMembers, nowStr);
    }

    if (Array.isArray(helpersInput)) {
      upsertKey(sheet, "helpers", helpersInput, nowStr);
    }

    let raidBlocked = false;
    let raidBlockedReason = "";
    if ((section === "all" || section === "raids") && raidData !== undefined) {
      const currentRaid = readLatestRaid(sheet);
      const guard = isDangerousRaidOverwrite(currentRaid, raidData, allowRaidReset);
      if (guard.blocked) {
        raidBlocked = true;
        raidBlockedReason = guard.reason;
      } else {
        if (currentRaid) {
          upsertKey(sheet, "BACKUP_RAID", currentRaid, nowStr);
        }
        const targetTeam = String(body.targetTeam || body.teamKey || "").trim();
        const mergedRaid = mergeRaidTeamsSafely(currentRaid, raidData, {
          allowReset: allowRaidReset,
          targetTeam: targetTeam
        });
        upsertKey(sheet, "raid", mergedRaid, nowStr);
      }
    }

    if ((section === "all" || section === "logs") && Array.isArray(logsInput)) {
      upsertKey(sheet, "logs", logsInput, nowStr);
    }

    if ((section === "all" || section === "admins") && Array.isArray(adminsInput) && adminsInput.length > 0) {
      upsertKey(sheet, "admins", adminsInput, nowStr);
    }

    return jsonResponse({
      ok: !raidBlocked,
      updatedAt: nowStr,
      raidBlocked: raidBlocked,
      ackedDeletedMemberIds: raidBlocked ? [] : pendingDeleted,
      error: raidBlocked ? raidBlockedReason : ""
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}