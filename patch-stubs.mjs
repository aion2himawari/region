import fs from "fs";

const target = "script.js";
let src = fs.readFileSync(target, "utf8");

const anchor = "window.hmwEnqueueRaidPatch = hmwEnqueueRaidPatch;";
if (!src.includes(anchor)) {
  console.error("Anchor not found");
  process.exit(1);
}

const stub = `
if (typeof hmwEnqueueRaidPatch !== "function") {
  var hmwEnqueueRaidPatch = function (patch) {
    if (patch && Array.isArray(hmwPendingRaidPatches)) {
      hmwPendingRaidPatches.push(patch);
    }
  };
}
if (typeof hmwFlushRaidPatches !== "function") {
  var hmwFlushRaidPatches = async function () {
    return { ok: true, skipped: true };
  };
}
if (typeof hmwApplyServerRaidsPreservingView !== "function") {
  var hmwApplyServerRaidsPreservingView = function (nextRaids) {
    if (nextRaids && typeof nextRaids === "object") {
      state.raids = Object.assign({}, state.raids, nextRaids);
    }
  };
}
`;

if (!src.includes("var hmwEnqueueRaidPatch = function")) {
  src = src.replace(anchor, stub + "\n" + anchor);
  fs.writeFileSync(target, src, "utf8");
  console.log("Inserted fallback definitions");
}
