import {
  CATALOG, COLLECTION, GAME_SERIES_LIST, WORK_BY_ID,
  mainWorks, releaseById, bootstrap, makeReleaseId, setOwnershipHook
} from "./data.js";
import { EDGE } from "./regional.js";
import { markDirtyWork } from "./overlay.js";
import { defaultSession, canMutateCollection, onSessionChange } from "./session.js";

const NON_BASE_KINDS = new Set(["demo", "soundtrack", "dlc", "dlc_minor", "dlc_substantive", "other"]);

let syncing = false;
let syncStamp = "";
let syncSeq = 0;
let resetTimer = null;
let latestDelta = null;

// Only apply sync delta while authenticated as self; drop on logout so lazy loads stay clean.
const activeDelta = () => (canMutateCollection() ? latestDelta : null);
onSessionChange(s => { if (!s.user) latestDelta = null; });

export const getSyncStamp = () => syncStamp;
export const getSyncSeq = () => syncSeq;

function updateButtons(mode, text = "") {
  for (const btn of document.querySelectorAll("[data-live-sync]")) {
    const isFull = btn.dataset.liveSync === "full";
    btn.disabled = mode === "busy";
    btn.classList.toggle("is-synced", mode === "ok");
    const span = btn.querySelector("span");
    const label = text || (isFull ? "同步收藏" : "同步");
    if (span) span.textContent = label;
    else btn.textContent = label;
  }
}

function findWorksBySteamAid(aid) {
  const hits = [];
  for (const w of mainWorks) {
    if (w.stAll.some(s => Number(s[0]) === aid)) hits.push(w);
  }
  return hits;
}

function findWorksByMs(store, extId) {
  const hits = [];
  for (const w of mainWorks) {
    if (w.msAll.some(m => m[0] === store && String(m[1]) === extId)) hits.push(w);
  }
  return hits;
}

function parseDelta(data) {
  const steamRevoked = new Set((data.owned_revoked || []).map(Number).filter(Boolean));
  const steamOwned = new Map();
  for (const row of data.owned_delta || []) {
    const aid = Array.isArray(row) ? Number(row[0]) : Number(row);
    const shareFlag = Array.isArray(row) ? Boolean(row[2]) : false;
    if (!aid || steamRevoked.has(aid)) continue;
    steamOwned.set(aid, { aid, shareMode: shareFlag ? "steam_family" : "none" });
  }
  const msRevoked = new Set((data.multistore_owned_revoked || []).map(String).filter(Boolean));
  const msOwned = new Map();
  for (const row of data.multistore_owned_delta || []) {
    if (!Array.isArray(row) || row.length < 2) continue;
    const [rawStore, rawExtId, , shareFlag, rawTitle = "", rawKind = "game"] = row;
    const store = String(rawStore || "").trim();
    const extId = String(rawExtId || "").trim();
    const key = `${store}:${extId}`;
    if (!store || !extId || msRevoked.has(key)) continue;
    const kind = String(rawKind || "game").trim().toLowerCase();
    const nonBase = NON_BASE_KINDS.has(kind);
    const shareMode = nonBase ? "none"
      : store === "gog" && shareFlag ? "gog_drm_free"
      : store === "nintendo_eshop" && shareFlag ? "switch_virtual_card" : "none";
    msOwned.set(key, { store, extId, shareMode, title: String(rawTitle || ""), kind, nonBase });
  }
  return { steamOwned, steamRevoked, msOwned, msRevoked };
}

function applyWorksDelta(delta) {
  let changed = false;
  for (const aid of delta.steamRevoked) {
    for (const w of findWorksBySteamAid(aid)) {
      const hadAny = w.ownVers.length > 0;
      const hadSteam = w.ownVers.some(v => v[0] === "steam");
      const before = w.vers.length;
      w.vers = w.vers.filter(v => !(v[0] === "steam" && v[8] === "owned"
        && (String(v[10] || "") === String(aid) || (!v[10] && w.stAll.length <= 1))));
      if (w.vers.length !== before) {
        w.ownVers = w.vers.filter(v => v[8] === "owned");
        w.borrowedVers = w.vers.filter(v => v[8] === "borrowed_family");
        for (const s of w.stAll) if (Number(s[0]) === aid) s[6] = 0;
        markDirtyWork(WORK_BY_ID, w);
        if (CATALOG?.stats) {
          if (hadAny && !w.ownVers.length) CATALOG.stats.owned_works = Math.max(0, CATALOG.stats.owned_works - 1);
          if (w.noms > 0 && hadSteam && !w.ownVers.some(v => v[0] === "steam")) {
            CATALOG.stats.awarded_steam_owned = Math.max(0, (CATALOG.stats.awarded_steam_owned || 0) - 1);
          }
        }
        changed = true;
      }
    }
  }
  for (const { aid, shareMode } of delta.steamOwned.values()) {
    const rel = releaseById.get(`steam:app:${aid}`);
    const relNonBase = Boolean(rel && NON_BASE_KINDS.has(rel.kind));
    if (relNonBase) continue;
    for (const w of findWorksBySteamAid(aid)) {
      const stEntry = w.stAll.find(s => Number(s[0]) === aid);
      if (stEntry && (stEntry[5] === 1 || stEntry[5] === 2)) continue;
      const hadAny = w.ownVers.length > 0;
      const hadSteam = w.ownVers.some(v => v[0] === "steam");
      const existing = w.ownVers.find(v => v[0] === "steam" && (String(v[10] || "") === String(aid) || (!v[10] && w.stAll.length <= 1)));
      if (existing) {
        if (existing[2] !== shareMode && existing._edgeAdded) {
          existing[2] = shareMode;
          changed = true;
        }
      } else {
        const newVer = ["steam", stEntry?.[4] || ["Windows"], shareMode, w.deck, null, null, "snapshot_baseline", `Steam (AppID ${aid})`, "owned", "game", String(aid), stEntry?.[7] || w.mpPacked || 0];
        newVer._edgeAdded = true;
        w.vers.unshift(newVer);
        w.ownVers = w.vers.filter(v => v[8] === "owned");
        w.borrowedVers = w.vers.filter(v => v[8] === "borrowed_family");
        if (stEntry) stEntry[6] = 1;
        markDirtyWork(WORK_BY_ID, w);
        if (CATALOG?.stats) {
          if (!hadAny) CATALOG.stats.owned_works += 1;
          if (w.noms > 0 && !hadSteam) CATALOG.stats.awarded_steam_owned = (CATALOG.stats.awarded_steam_owned || 0) + 1;
        }
        changed = true;
      }
    }
  }

  for (const key of delta.msRevoked) {
    const [store, ...rest] = key.split(":");
    const extId = rest.join(":");
    if (!store || !extId) continue;
    for (const w of findWorksByMs(store, extId)) {
      const hadAny = w.ownVers.length > 0;
      const before = w.vers.length;
      w.vers = w.vers.filter(v => !(v[0] === store && v[8] === "owned" && (!v[10] || String(v[10]) === extId)));
      if (w.vers.length !== before) {
        w.ownVers = w.vers.filter(v => v[8] === "owned");
        w.borrowedVers = w.vers.filter(v => v[8] === "borrowed_family");
        for (const m of w.msAll) if (m[0] === store && String(m[1]) === extId) m[3] = 0;
        markDirtyWork(WORK_BY_ID, w);
        if (CATALOG?.stats && hadAny && !w.ownVers.length) CATALOG.stats.owned_works = Math.max(0, CATALOG.stats.owned_works - 1);
        changed = true;
      }
    }
  }
  for (const { store, extId, shareMode, nonBase } of delta.msOwned.values()) {
    if (nonBase) continue;
    for (const w of findWorksByMs(store, extId)) {
      const hadAny = w.ownVers.length > 0;
      const existing = w.ownVers.find(v => v[0] === store && (!v[10] || String(v[10]) === extId));
      if (existing) {
        if (existing[2] !== shareMode && existing._edgeAdded) {
          existing[2] = shareMode;
          changed = true;
        }
      } else {
        const newVer = [store, store === "nintendo_eshop" ? ["Nintendo Switch"] : ["Windows"], shareMode, null, null, null, "snapshot_baseline", `${CATALOG?.stores?.[store] || store} 版`, "owned", "game", extId, w.mpPacked || 0];
        newVer._edgeAdded = true;
        w.vers.unshift(newVer);
        w.ownVers = w.vers.filter(v => v[8] === "owned");
        w.borrowedVers = w.vers.filter(v => v[8] === "borrowed_family");
        for (const m of w.msAll) if (m[0] === store && String(m[1]) === extId) m[3] = 1;
        markDirtyWork(WORK_BY_ID, w);
        if (CATALOG?.stats && !hadAny) CATALOG.stats.owned_works += 1;
        changed = true;
      }
    }
  }
  if (changed) {
    for (const s of GAME_SERIES_LIST) {
      s.own = [...s.allWorkSet].filter(id => WORK_BY_ID.get(id)?.ownVers.length).length;
    }
  }
  return changed;
}

function reconcileReleases(delta = activeDelta()) {
  if (!delta || !releaseById.size) return;
  for (const aid of delta.steamRevoked) {
    const rel = releaseById.get(`steam:app:${aid}`);
    if (rel && rel.ownSt === "owned") {
      rel.ownSt = null;
      rel.shareMode = "none";
    }
  }
  for (const { aid, shareMode } of delta.steamOwned.values()) {
    const rel = releaseById.get(`steam:app:${aid}`);
    if (rel) {
      rel.ownSt = "owned";
      rel.shareMode = NON_BASE_KINDS.has(rel.kind) ? "none" : shareMode;
    }
  }
  for (const key of delta.msRevoked) {
    const [store, ...rest] = key.split(":");
    const rel = releaseById.get(makeReleaseId(store, rest.join(":")));
    if (rel && rel.ownSt === "owned") {
      rel.ownSt = null;
      rel.shareMode = "none";
    }
  }
  for (const { store, extId, shareMode } of delta.msOwned.values()) {
    const rel = releaseById.get(makeReleaseId(store, extId));
    if (rel) {
      rel.ownSt = "owned";
      rel.shareMode = NON_BASE_KINDS.has(rel.kind) ? "none" : shareMode;
    }
  }
}

function reconcileCollection(delta = activeDelta()) {
  if (!delta || !COLLECTION?.offers) return;
  const revokedRids = new Set();
  for (const aid of delta.steamRevoked) revokedRids.add(`steam:app:${aid}`);
  for (const key of delta.msRevoked) {
    const [store, ...rest] = key.split(":");
    if (store && rest.length) revokedRids.add(makeReleaseId(store, rest.join(":")));
  }
  if (revokedRids.size) {
    COLLECTION.offers = COLLECTION.offers.filter(o => !(revokedRids.has(o[16]) && o[7] === "owned"));
  }
  const byRid = new Map(COLLECTION.offers.map(o => [o[16], o]));
  for (const { aid, shareMode } of delta.steamOwned.values()) {
    const rid = `steam:app:${aid}`;
    const existing = byRid.get(rid);
    if (existing) {
      existing[7] = "owned";
      if (!NON_BASE_KINDS.has(existing[1])) existing[8] = shareMode;
      continue;
    }
    const rel = releaseById.get(rid);
    const works = findWorksBySteamAid(aid);
    const w = works[0] || null;
    const row = [
      "steam", rel?.kind || "game", rel?.name || w?.title || `Steam App ${aid}`, rel?.secName || null,
      rel?.year || w?.year || null, rel?.systems || ["Windows"], rel?.deck || w?.deck || null, "owned",
      rel && NON_BASE_KINDS.has(rel.kind) ? "none" : shareMode, `https://store.steampowered.com/app/${aid}/`,
      rel?.cov || w?.cov || `st:${aid}`, w?.id || null, null, null, "snapshot_baseline", null, rid,
      works.map(x => x.id), w?.mpPacked || 0, 0
    ];
    COLLECTION.offers.unshift(row);
    byRid.set(rid, row);
  }
  for (const { store, extId, shareMode, title, kind, nonBase } of delta.msOwned.values()) {
    const rid = makeReleaseId(store, extId);
    const existing = byRid.get(rid);
    if (existing) {
      existing[7] = "owned";
      if (!nonBase && !NON_BASE_KINDS.has(existing[1])) existing[8] = shareMode;
      continue;
    }
    const rel = releaseById.get(rid);
    const works = findWorksByMs(store, extId);
    const w = works[0] || null;
    const row = [
      store, kind || rel?.kind || "game", title || rel?.name || w?.title || extId, rel?.secName || null,
      rel?.year || w?.year || null, rel?.systems || (store === "nintendo_eshop" ? ["Nintendo Switch"] : ["Windows"]),
      null, "owned", shareMode, rel?.url || null, rel?.cov || w?.cov || null,
      w?.id || null, null, null, "snapshot_baseline", null, rid, works.map(x => x.id), w?.mpPacked || 0, 0
    ];
    COLLECTION.offers.unshift(row);
    byRid.set(rid, row);
  }
}

function reconcileWorkOffers(offers, delta = activeDelta()) {
  if (!delta || !Array.isArray(offers)) return offers;
  return offers.map(o => {
    if (o.store === "steam" && o.ext && !String(o.ext).startsWith("b:")) {
      const aid = Number(o.ext);
      if (delta.steamRevoked.has(aid) && o.status === "owned") return { ...o, status: null, share: "none" };
      const hit = delta.steamOwned.get(aid);
      if (hit) return { ...o, status: "owned", share: hit.shareMode };
    } else if (o.store && o.ext) {
      const key = `${o.store}:${o.ext}`;
      if (delta.msRevoked.has(key) && o.status === "owned") return { ...o, status: null, share: "none" };
      const hit = delta.msOwned.get(key);
      if (hit) return { ...o, status: "owned", share: hit.shareMode };
    }
    return o;
  });
}

setOwnershipHook({ reconcileCollection, reconcileReleases, reconcileWorkOffers });

export async function triggerSync(onRefresh) {
  if (syncing) return;
  const authToken = defaultSession.getAuthToken() || "";
  if (!authToken || !canMutateCollection()) {
    if (resetTimer) clearTimeout(resetTimer);
    updateButtons("err", "请先登录");
    resetTimer = setTimeout(() => { resetTimer = null; updateButtons("idle"); }, 2800);
    return;
  }
  syncing = true;
  if (resetTimer) {
    clearTimeout(resetTimer);
    resetTimer = null;
  }
  updateButtons("busy", "正在同步…");
  try {
    const headers = { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` };
    const syncCtrl = new AbortController();
    const syncTimer = setTimeout(() => syncCtrl.abort(), 15000);
    let resp;
    try {
      resp = await fetch(`${EDGE}sync-owned`, {
        method: "POST",
        headers,
        body: "{}",
        signal: syncCtrl.signal,
      });
    } finally {
      clearTimeout(syncTimer);
    }
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    const steamOk = data?.steam_ok !== false;
    const gogOk = data?.gog_ok !== false;
    if (data?.ok === false && !steamOk && !gogOk) throw new Error("sync incomplete");
    if (data.synced_at) syncStamp = String(data.synced_at).slice(0, 16).replace("T", " ");
    await bootstrap();
    if (defaultSession.getAuthToken() !== authToken || !canMutateCollection()) {
      updateButtons("idle");
      return;
    }
    latestDelta = parseDelta(data);
    applyWorksDelta(latestDelta);
    reconcileReleases(latestDelta);
    reconcileCollection(latestDelta);
    syncSeq += 1;
    const addedCnt = (data.newly_added || []).length;
    if (typeof onRefresh === "function") await onRefresh();
    const msg = data?.ok === false
      ? (addedCnt > 0 ? `✓ 新增 ${addedCnt} 项, 部分未同步` : (!steamOk ? "✓ 仅 GOG 已同步" : "✓ 仅 Steam 已同步"))
      : (addedCnt > 0 ? `✓ 新增 ${addedCnt} 项` : "✓ 已是最新");
    updateButtons("ok", msg);
    resetTimer = setTimeout(() => { resetTimer = null; updateButtons("idle"); }, 2800);
  } catch {
    updateButtons("err", "暂时无法同步");
    resetTimer = setTimeout(() => { resetTimer = null; updateButtons("idle"); }, 2800);
  } finally {
    syncing = false;
  }
}
