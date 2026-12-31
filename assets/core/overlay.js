/**
 * Multi-user ownership overlay engine for Ludex (游典).
 *
 * Pure ES module with zero external dependencies. Operates directly on the
 * hydrated catalog structures (`CATALOG`, `WORK_BY_ID`, `GAME_SERIES_LIST`,
 * `TAXON_BY_ID`, `RELEASES`) produced by `assets/core/data.js`.
 */

export const VALID_PLAY_STATES = new Set(["wishlist", "playing", "completed", "dropped"]);

const SHAREABLE_MODES = new Set(["steam_family", "switch_virtual_card", "gog_drm_free"]);

const PERSONAL_STAT_KEYS = [
  "owned_works",
  "shareable_works",
  "mac_owned_works",
  "mac_shareable_works",
  "deck_owned_works",
  "awarded_owned_works",
  "awarded_steam_owned",
  "awarded_steam_unowned",
  "awarded_steam_unowned_live",
  "awarded_steam_unowned_cn_locked",
  "awarded_steam_unowned_upcoming",
  "awarded_steam_unowned_delisted",
  "dated_owned_works",
];

const MS_SYS_LIST_BITS = [
  [1, "Windows"],
  [2, "macOS"],
  [4, "Linux"],
  [8, "Nintendo Switch"],
  [16, "Nintendo Switch 2"],
  [32, "PlayStation 4"],
  [64, "PlayStation 5"],
  [128, "Xbox One"],
  [256, "Xbox Series X|S"],
];

const STORE_ALIAS_MAP = {
  steam: "steam",
  switch: "nintendo_eshop",
  ns: "nintendo_eshop",
  nintendo: "nintendo_eshop",
  nintendo_switch: "nintendo_eshop",
  nintendo_eshop: "nintendo_eshop",
  "nintendo switch": "nintendo_eshop",
  "nintendo switch 2": "nintendo_eshop",
  switch2: "nintendo_eshop",
  ps: "playstation_store",
  ps4: "playstation_store",
  ps5: "playstation_store",
  psn: "playstation_store",
  playstation: "playstation_store",
  playstation_store: "playstation_store",
  "playstation 4": "playstation_store",
  "playstation 5": "playstation_store",
  xbox: "xbox_store",
  xsx: "xbox_store",
  xbox_store: "xbox_store",
  "xbox one": "xbox_store",
  "xbox series x|s": "xbox_store",
  gog: "gog",
  epic: "epic",
  epic_games: "epic",
  "epic games": "epic",
  ea: "ea_app",
  ea_app: "ea_app",
  origin: "ea_app",
  itch: "itch",
  "itch.io": "itch",
  ubisoft: "ubisoft_store",
  ubisoft_store: "ubisoft_store",
  uplay: "ubisoft_store",
  physical: "physical",
  "实体": "physical",
  "实体盘": "physical",
  "实体版": "physical",
  "实体卡带": "physical",
};

const STORE_DEFAULT_SYSTEMS = {
  steam: ["Windows"],
  nintendo_eshop: ["Nintendo Switch"],
  playstation_store: ["PlayStation 5"],
  xbox_store: ["Xbox Series X|S"],
  gog: ["Windows"],
  epic: ["Windows"],
  ea_app: ["Windows"],
  itch: ["Windows"],
  ubisoft_store: ["Windows"],
  physical: [],
};

const STORE_DEFAULT_LABELS = {
  steam: "Steam",
  nintendo_eshop: "Nintendo Switch",
  playstation_store: "PlayStation",
  xbox_store: "Xbox",
  gog: "GOG",
  epic: "Epic Games Store",
  ea_app: "EA app",
  itch: "itch.io",
  ubisoft_store: "Ubisoft Connect",
  physical: "实体版",
};

const offerIndexCache = new WeakMap();
const dirtyWorksByMap = new WeakMap();

function stripSingleWork(w) {
  if (w.vers && w.vers.length) w.vers.length = 0;
  if (w.ownVers && w.ownVers.length) w.ownVers.length = 0;
  if (w.borrowedVers && w.borrowedVers.length) w.borrowedVers.length = 0;
  const stAll = w.stAll;
  if (stAll && stAll.length) {
    for (let i = 0; i < stAll.length; i += 1) {
      if (stAll[i][6]) stAll[i][6] = 0;
    }
  }
  if (w.st && w.st.length > 6 && w.st[6]) w.st[6] = 0;
  const msAll = w.msAll;
  if (msAll && msAll.length) {
    for (let i = 0; i < msAll.length; i += 1) {
      if (msAll[i][3]) msAll[i][3] = 0;
    }
  }
}

function recordDirtyWorks(workById, worksIterable) {
  if (!workById) return;
  const arr = Array.isArray(worksIterable) ? worksIterable.slice() : [...worksIterable];
  dirtyWorksByMap.set(workById, { size: workById.size, dirty: arr });
}

export function normalizeStoreKey(raw) {
  const cleaned = String(raw || "").trim().toLowerCase();
  if (!cleaned) return "other_store";
  return STORE_ALIAS_MAP[cleaned] || cleaned;
}

function decodeMsSysMask(mask, store) {
  const m = Number(mask) || 0;
  if (!m) return (STORE_DEFAULT_SYSTEMS[store] || ["Windows"]).slice();
  const out = [];
  for (let i = 0; i < MS_SYS_LIST_BITS.length; i += 1) {
    if (m & MS_SYS_LIST_BITS[i][0]) out.push(MS_SYS_LIST_BITS[i][1]);
  }
  return out.length ? out : (STORE_DEFAULT_SYSTEMS[store] || ["Windows"]).slice();
}

function resolveManualPlatform(token, storeNames, shareMode = "") {
  const raw = String(token || "").trim();
  const low = raw.toLowerCase();
  const store = normalizeStoreKey(raw);
  let systems = (STORE_DEFAULT_SYSTEMS[store] || []).slice();
  if (shareMode === "switch_cartridge") systems = ["Nintendo Switch"];
  else if (low === "switch2" || low === "nintendo switch 2") systems = ["Nintendo Switch 2"];
  else if (low === "ps4" || low === "playstation 4") systems = ["PlayStation 4"];
  else if (low === "ps5" || low === "playstation 5") systems = ["PlayStation 5"];
  else if (low === "xbox one") systems = ["Xbox One"];
  else if (low === "macos" || low === "mac") systems = ["macOS"];
  else if (low === "linux") systems = ["Linux"];
  const display = storeNames?.[store] || STORE_DEFAULT_LABELS[store] || raw || store;
  let label = `${display} 版`;
  if (shareMode === "switch_virtual_card") label = "Switch 数字版 · 虚拟游戏卡";
  else if (shareMode === "switch_cartridge") label = "Switch 实体卡带";
  else if (store === "physical") label = "实体版";
  return { store, systems, label };
}

function getOfferIndex(workById) {
  if (!workById) return { size: 0, steamMap: new Map(), msMap: new Map() };
  const cached = offerIndexCache.get(workById);
  if (cached && cached.size === workById.size) return cached;

  const steamMap = new Map();
  const msMap = new Map();
  workById.forEach(w => {
    const stAll = w.stAll;
    if (stAll && stAll.length) {
      for (let i = 0; i < stAll.length; i += 1) {
        const entry = stAll[i];
        if (entry[5] === 2 || entry[5] === 4) continue;
        const aid = Number(entry[0]);
        if (!Number.isFinite(aid) || aid <= 0) continue;
        let bucket = steamMap.get(aid);
        if (!bucket) {
          bucket = [];
          steamMap.set(aid, bucket);
        }
        bucket.push({ work: w, entry });
      }
    }
    const msAll = w.msAll;
    if (msAll && msAll.length) {
      for (let i = 0; i < msAll.length; i += 1) {
        const entry = msAll[i];
        if (entry[5] === 2 || entry[5] === 4) continue;
        const key = `${normalizeStoreKey(entry[0])}:${String(entry[1])}`;
        let bucket = msMap.get(key);
        if (!bucket) {
          bucket = [];
          msMap.set(key, bucket);
        }
        bucket.push({ work: w, entry });
      }
    }
  });
  const index = { size: workById.size, steamMap, msMap };
  offerIndexCache.set(workById, index);
  return index;
}

export function markDirtyWork(workById, work) {
  if (!workById || !work) return;
  const tracked = dirtyWorksByMap.get(workById);
  if (tracked) tracked.dirty.push(work);
}

/**
 * Strip all personal ownership fields from in-memory catalog objects to produce
 * a pure public encyclopedia state (`guest`). Runs in <= 15 ms on 140k+ works.
 */
export function stripCuratorBake(catalog, workById, seriesList, options = {}) {
  if (workById) {
    const tracked = !options.fullScan ? dirtyWorksByMap.get(workById) : null;
    if (tracked && tracked.size === workById.size) {
      const arr = tracked.dirty;
      for (let i = 0; i < arr.length; i += 1) stripSingleWork(arr[i]);
      arr.length = 0;
    } else {
      workById.forEach(stripSingleWork);
      dirtyWorksByMap.set(workById, { size: workById.size, dirty: [] });
    }
  }

  if (Array.isArray(seriesList)) {
    for (let i = 0; i < seriesList.length; i += 1) {
      const s = seriesList[i];
      if (s.own) s.own = 0;
      const sw = s.works;
      if (sw && sw.length) {
        for (let j = 0; j < sw.length; j += 1) {
          if (sw[j].length > 5 && sw[j][5]) sw[j][5] = 0;
        }
      }
    }
  }

  if (options.taxonById) {
    for (const node of options.taxonById.values()) node.ownCnt = 0;
  }

  if (catalog?.stats) {
    for (let i = 0; i < PERSONAL_STAT_KEYS.length; i += 1) {
      catalog.stats[PERSONAL_STAT_KEYS[i]] = 0;
    }
    if (catalog.stats.awarded_steam_works != null) {
      catalog.stats.awarded_steam_unowned = catalog.stats.awarded_steam_works;
    }
  }

  return {
    userOwnedWorkIds: new Set(),
    borrowedWorkIds: new Set(),
    userWorkStatus: new Map(),
    playStateCounts: { wishlist: 0, playing: 0, completed: 0, dropped: 0 },
    stats: catalog?.stats ? { ...catalog.stats } : {},
  };
}

function parseSteamItem(raw, defaultStatus = "owned") {
  if (Array.isArray(raw)) {
    const aid = Number(raw[0]);
    const shareMode = SHAREABLE_MODES.has(raw[1]) ? raw[1] : "none";
    const acqAt = raw[2] ? String(raw[2]) : null;
    const status = raw[3] === "borrowed_family" || raw[3] === "borrowed" ? "borrowed_family" : defaultStatus;
    return { aid, shareMode, acqAt, status };
  }
  if (raw && typeof raw === "object") {
    const aid = Number(raw.appid ?? raw.ext_id ?? raw.id);
    const shareMode = SHAREABLE_MODES.has(raw.share_mode) ? raw.share_mode : "none";
    const acqAt = raw.acquired_at ? String(raw.acquired_at) : null;
    const status = raw.status === "borrowed_family" || raw.status === "borrowed" ? "borrowed_family" : defaultStatus;
    return { aid, shareMode, acqAt, status };
  }
  return { aid: Number(raw), shareMode: "none", acqAt: null, status: defaultStatus };
}

function parseMsItem(raw) {
  if (Array.isArray(raw) && raw.length >= 2) {
    const store = normalizeStoreKey(raw[0]);
    const extId = String(raw[1] ?? "").trim();
    const shareMode = raw[2] ? String(raw[2]) : "none";
    const acqAt = raw[3] ? String(raw[3]) : null;
    const status = raw[4] === "borrowed_family" || raw[4] === "borrowed" ? "borrowed_family" : "owned";
    return { store, extId, workId: null, shareMode, acqAt, status };
  }
  if (raw && typeof raw === "object") {
    const store = normalizeStoreKey(raw.store);
    const extId = String(raw.ext_id ?? raw.extId ?? "").trim();
    const workId = raw.work_id ? String(raw.work_id) : null;
    const shareMode = raw.share_mode ? String(raw.share_mode) : "none";
    const acqAt = raw.acquired_at ? String(raw.acquired_at) : null;
    const status = raw.status === "borrowed_family" || raw.status === "borrowed" ? "borrowed_family" : "owned";
    return { store, extId, workId, shareMode, acqAt, status };
  }
  return null;
}

function applySteamEntries(entries, defaultStatus, steamMap, touchedWorks, unmatchedSteam) {
  if (!Array.isArray(entries) || !entries.length) return;
  for (let i = 0; i < entries.length; i += 1) {
    const { aid, shareMode, acqAt, status } = parseSteamItem(entries[i], defaultStatus);
    if (!Number.isFinite(aid) || aid <= 0) continue;
    const matches = steamMap.get(aid);
    if (!matches || !matches.length) {
      unmatchedSteam.push(aid);
      continue;
    }
    const extStr = String(aid);
    for (let j = 0; j < matches.length; j += 1) {
      const { work, entry } = matches[j];
      const dup = work.vers.some(v => v[0] === "steam" && String(v[10] || "") === extStr && v[8] === status);
      if (!dup) {
        const systems = Array.isArray(entry[4]) && entry[4].length ? entry[4].slice() : ["Windows"];
        const prodKind = entry[5] === 1 ? "dlc" : entry[5] === 3 ? "bundle" : "game";
        work.vers.push([
          "steam",
          systems,
          shareMode,
          work.deck || null,
          acqAt,
          null,
          acqAt ? "exact_date" : "user_overlay",
          "Steam 版",
          status,
          prodKind,
          extStr,
          entry[7] || work.mpPacked || 0,
        ]);
      }
      if (status === "owned") {
        entry[6] = 1;
        if (work.st && Number(work.st[0]) === aid && work.st.length > 6) work.st[6] = 1;
      }
      touchedWorks.add(work);
    }
  }
}

function applyMsEntries(ownedMs, msMap, workById, catalog, touchedWorks, unmatchedMs) {
  if (!Array.isArray(ownedMs) || !ownedMs.length) return;
  const storeNames = catalog?.stores;
  const redirects = catalog?.work_redirects;
  for (let i = 0; i < ownedMs.length; i += 1) {
    const parsed = parseMsItem(ownedMs[i]);
    if (!parsed || !parsed.store || !parsed.extId) continue;
    const key = `${parsed.store}:${parsed.extId}`;
    const matches = msMap.get(key);
    if (matches && matches.length) {
      const storeLabel = storeNames?.[parsed.store] || STORE_DEFAULT_LABELS[parsed.store] || parsed.store;
      const editionLabel = parsed.shareMode === "switch_virtual_card"
        ? "Switch 数字版 · 虚拟游戏卡"
        : `${storeLabel} 版`;
      for (let j = 0; j < matches.length; j += 1) {
        const { work, entry } = matches[j];
        const dup = work.vers.some(v => v[0] === parsed.store && String(v[10] || "") === parsed.extId && v[8] === parsed.status);
        if (!dup) {
          const systems = decodeMsSysMask(entry[4], parsed.store);
          const prodKind = entry[5] === 1 ? "dlc" : entry[5] === 3 ? "bundle" : "game";
          work.vers.push([
            parsed.store,
            systems,
            parsed.shareMode,
            null,
            parsed.acqAt,
            null,
            parsed.acqAt ? "exact_date" : "user_overlay",
            editionLabel,
            parsed.status,
            prodKind,
            parsed.extId,
            entry[7] || work.mpPacked || 0,
          ]);
        }
        if (parsed.status === "owned") entry[3] = 1;
        touchedWorks.add(work);
      }
    } else if (parsed.workId) {
      const wid = redirects?.[parsed.workId] || parsed.workId;
      const work = workById.get(wid);
      if (work) {
        const { store, systems, label } = resolveManualPlatform(parsed.store, storeNames, parsed.shareMode);
        const dup = work.vers.some(v => v[0] === store && String(v[10] || "") === parsed.extId && v[2] === parsed.shareMode && v[8] === parsed.status);
        if (!dup) {
          work.vers.push([
            store,
            systems.length ? systems : (work.plats?.slice(0, 2) || []),
            parsed.shareMode || "none",
            null,
            parsed.acqAt,
            null,
            parsed.acqAt ? "exact_date" : "manual",
            label,
            parsed.status,
            "game",
            parsed.extId,
            work.mpPacked || 0,
          ]);
          touchedWorks.add(work);
        }
      }
    } else {
      unmatchedMs.push([parsed.store, parsed.extId]);
    }
  }
}

function applyManualWorks(manualWorks, catalog, workById, touchedWorks) {
  if (!manualWorks) return;
  const storeNames = catalog?.stores;
  const redirects = catalog?.work_redirects;

  const applyOne = (rawWid, rawPlatform, shareMode = "none", rawExtId = "", acqAt = null) => {
    const wid = redirects?.[rawWid] || rawWid;
    const work = workById.get(wid);
    if (!work) return;
    const { store, systems, label } = resolveManualPlatform(rawPlatform, storeNames, shareMode);
    const normShare = shareMode || "none";
    const extHint = String(rawExtId || "");
    if (work.vers.some(v => v[0] === store && v[8] === "owned" && ((v[2] || "none") === normShare || (!extHint && !v[10])))) return;
    let extId = extHint;
    if (!extId && store === "steam" && work.stAll && work.stAll.length) {
      const primary = work.stAll.find(s => s[5] !== 2 && s[5] !== 4) || work.stAll[0];
      primary[6] = 1;
      extId = String(primary[0]);
      if (work.st && Number(work.st[0]) === Number(primary[0]) && work.st.length > 6) work.st[6] = 1;
    } else if (!extId && work.msAll && work.msAll.length) {
      const matchMs = work.msAll.find(m => normalizeStoreKey(m[0]) === store && m[5] !== 2 && m[5] !== 4);
      if (matchMs) {
        matchMs[3] = 1;
        extId = String(matchMs[1]);
      }
    }
    work.vers.push([
      store,
      systems.length ? systems : (work.plats?.slice(0, 2) || []),
      normShare,
      store === "steam" ? (work.deck || null) : null,
      acqAt || null,
      null,
      acqAt ? "exact_date" : "manual",
      label,
      "owned",
      "game",
      extId,
      work.mpPacked || 0,
    ]);
    touchedWorks.add(work);
  };

  if (Array.isArray(manualWorks)) {
    for (let i = 0; i < manualWorks.length; i += 1) {
      const item = manualWorks[i];
      if (!item || typeof item !== "object" || !item.work_id) continue;
      applyOne(item.work_id, item.store || "other_store", item.share_mode || "none", item.ext_id || "", item.acquired_at || null);
    }
    return;
  }

  if (typeof manualWorks === "object") {
    const entries = manualWorks instanceof Map ? [...manualWorks.entries()] : Object.entries(manualWorks);
    for (let i = 0; i < entries.length; i += 1) {
      const [rawWid, rawPlatforms] = entries[i];
      const platList = Array.isArray(rawPlatforms) ? rawPlatforms : (rawPlatforms ? [rawPlatforms] : []);
      for (let j = 0; j < platList.length; j += 1) {
        const p = platList[j];
        if (p && typeof p === "object") {
          applyOne(rawWid, p.store || "other_store", p.share_mode || "none", p.ext_id || "", p.acquired_at || null);
        } else {
          applyOne(rawWid, p);
        }
      }
    }
  }
}

function parseWorkStatuses(rawMap, catalog) {
  const userWorkStatus = new Map();
  const playStateCounts = { wishlist: 0, playing: 0, completed: 0, dropped: 0 };
  if (!rawMap || typeof rawMap !== "object") return { userWorkStatus, playStateCounts };

  const entries = rawMap instanceof Map ? [...rawMap.entries()] : Object.entries(rawMap);
  const redirects = catalog?.work_redirects;
  for (let i = 0; i < entries.length; i += 1) {
    const [rawWid, val] = entries[i];
    if (!val || typeof val !== "object") continue;
    const wid = redirects?.[rawWid] || rawWid;
    const playState = VALID_PLAY_STATES.has(val.play_state) ? val.play_state : null;
    const rawRating = val.rating_10 != null && val.rating_10 !== "" ? Number(val.rating_10) : null;
    const rating10 = rawRating != null && Number.isFinite(rawRating)
      ? Math.max(1, Math.min(10, Math.round(rawRating * 10) / 10))
      : null;
    const noteShort = typeof val.note_short === "string" ? val.note_short.trim().slice(0, 280) : "";
    if (!playState && rating10 == null && !noteShort) continue;
    const prev = userWorkStatus.get(wid);
    if (prev?.play_state) playStateCounts[prev.play_state] -= 1;
    userWorkStatus.set(wid, {
      play_state: playState,
      rating_10: rating10,
      note_short: noteShort,
      updated_ts: val.updated_ts ?? null,
    });
    if (playState) playStateCounts[playState] += 1;
  }
  return { userWorkStatus, playStateCounts };
}

function updateSeriesAndTaxon(seriesList, taxonById, workById, userOwnedWorkIds) {
  if (Array.isArray(seriesList)) {
    for (let i = 0; i < seriesList.length; i += 1) {
      const s = seriesList[i];
      let own = 0;
      if (s.allWorkSet) {
        for (const wid of s.allWorkSet) {
          if (userOwnedWorkIds.has(wid)) own += 1;
        }
      }
      s.own = own;
      const sw = s.works;
      if (sw && sw.length) {
        for (let j = 0; j < sw.length; j += 1) {
          if (userOwnedWorkIds.has(sw[j][0])) sw[j][5] = 1;
          else if (sw[j].length > 5 && sw[j][5]) sw[j][5] = 0;
        }
      }
    }
  }
  if (taxonById && workById) {
    reconcileTaxonCounts(taxonById, workById, userOwnedWorkIds);
  }
}

export function reconcileTaxonCounts(taxonById, workById, userOwnedWorkIds) {
  if (!taxonById) return;
  for (const node of taxonById.values()) node.ownCnt = 0;
  if (!workById || !userOwnedWorkIds || !userOwnedWorkIds.size) return;
  for (const wid of userOwnedWorkIds) {
    const w = workById.get(wid);
    if (!w || !w.taxSet || !w.taxSet.size) continue;
    for (const tid of w.taxSet) {
      const node = taxonById.get(tid);
      if (node) node.ownCnt += 1;
    }
  }
}

function recomputeStatsFromOwned(catalog, workById, userOwnedWorkIds) {
  if (!catalog?.stats) return {};
  let shareable = 0;
  let macOwned = 0;
  let macShareable = 0;
  let deckOwned = 0;
  let awardedOwned = 0;
  let awardedSteamOwned = 0;
  let datedOwned = 0;

  for (const wid of userOwnedWorkIds) {
    const w = workById.get(wid);
    if (!w || !w.ownVers.length) continue;
    let isShareable = false;
    let isMac = false;
    let isMacShare = false;
    let isDeck = false;
    let isSteam = false;
    let isDated = false;

    for (let i = 0; i < w.ownVers.length; i += 1) {
      const v = w.ownVers[i];
      const vShare = SHAREABLE_MODES.has(v[2]);
      const vMac = Array.isArray(v[1]) && v[1].includes("macOS");
      if (vShare) isShareable = true;
      if (vMac) {
        isMac = true;
        if (vShare) isMacShare = true;
      }
      if (v[3] === "verified" || v[3] === "playable") isDeck = true;
      if (v[0] === "steam") {
        isSteam = true;
        if (w.deck === "verified" || w.deck === "playable") isDeck = true;
      }
      if (v[4]) isDated = true;
    }

    if (isShareable) shareable += 1;
    if (isMac) macOwned += 1;
    if (isMacShare) macShareable += 1;
    if (isDeck) deckOwned += 1;
    if ((w.noms || 0) > 0) {
      awardedOwned += 1;
      if (isSteam) awardedSteamOwned += 1;
    }
    if (isDated) datedOwned += 1;
  }

  const s = catalog.stats;
  s.owned_works = userOwnedWorkIds.size;
  s.shareable_works = shareable;
  s.mac_owned_works = macOwned;
  s.mac_shareable_works = macShareable;
  s.deck_owned_works = deckOwned;
  s.awarded_owned_works = awardedOwned;
  s.awarded_steam_owned = awardedSteamOwned;
  s.awarded_steam_unowned = Math.max(0, (s.awarded_steam_works || 0) - awardedSteamOwned);
  s.dated_owned_works = datedOwned;
  return { ...s };
}

/**
 * Hydrate the Curator's authenticated 9-platform Cloud Vault (`owner_works_v1`),
 * then layer any newer D1 user entitlements & work statuses cleanly on top.
 */
export function applyOwnerVaultWorks(catalog, workById, seriesList, vaultPayload, extraOverlay = null, options = {}) {
  stripCuratorBake(catalog, workById, seriesList, options);
  const touchedWorks = new Set();
  const unmatchedSteam = [];
  const unmatchedMs = [];

  try {
    if (workById && Array.isArray(vaultPayload?.works)) {
      const rows = vaultPayload.works;
      for (let i = 0; i < rows.length; i += 1) {
        const row = rows[i];
        if (!Array.isArray(row)) continue;
        const wid = row[0];
        const w = workById.get(wid);
        if (!w) continue;
        touchedWorks.add(w);
        const vers = Array.isArray(row[1]) ? row[1].filter(Array.isArray).map(v => v.slice()) : [];
        w.vers = vers;
        const stOwnedIdx = row[2];
        const stFlag = row[3];
        const msOwnedIdx = row[4];
        if (Array.isArray(stOwnedIdx) && w.stAll) {
          for (let k = 0; k < stOwnedIdx.length; k += 1) {
            if (w.stAll[stOwnedIdx[k]]) w.stAll[stOwnedIdx[k]][6] = 1;
          }
        }
        if (stFlag && w.st && w.st.length > 6) w.st[6] = 1;
        if (Array.isArray(msOwnedIdx) && w.msAll) {
          for (let k = 0; k < msOwnedIdx.length; k += 1) {
            if (w.msAll[msOwnedIdx[k]]) w.msAll[msOwnedIdx[k]][3] = 1;
          }
        }
      }
    }

    if (extraOverlay && typeof extraOverlay === "object") {
      const { steamMap, msMap } = getOfferIndex(workById);
      applySteamEntries(extraOverlay.owned_steam, "owned", steamMap, touchedWorks, unmatchedSteam);
      applySteamEntries(extraOverlay.borrowed_steam, "borrowed_family", steamMap, touchedWorks, unmatchedSteam);
      applyMsEntries(extraOverlay.owned_ms, msMap, workById, catalog, touchedWorks, unmatchedMs);
      applyManualWorks(extraOverlay.manual_works, catalog, workById, touchedWorks);
    }
  } finally {
    recordDirtyWorks(workById, touchedWorks);
  }

  const isFull = options.isFullCatalog !== false;
  const userOwnedWorkIds = new Set();
  const borrowedWorkIds = new Set();
  if (Array.isArray(vaultPayload?.works)) {
    for (const row of vaultPayload.works) {
      if (!Array.isArray(row) || !Array.isArray(row[1])) continue;
      for (const v of row[1]) {
        if (v?.[8] === "owned") userOwnedWorkIds.add(row[0]);
        else if (v?.[8] === "borrowed_family") borrowedWorkIds.add(row[0]);
      }
    }
  }
  for (const w of touchedWorks) {
    w.ownVers = w.vers.filter(v => v[8] === "owned");
    w.borrowedVers = w.vers.filter(v => v[8] === "borrowed_family");
    if (w.ownVers.length) userOwnedWorkIds.add(w.id);
    if (w.borrowedVers.length) borrowedWorkIds.add(w.id);
  }

  updateSeriesAndTaxon(seriesList, options.taxonById, workById, userOwnedWorkIds);
  if (catalog?.stats && vaultPayload?.stats) {
    Object.assign(catalog.stats, vaultPayload.stats);
  }
  const stats = isFull
    ? recomputeStatsFromOwned(catalog, workById, userOwnedWorkIds)
    : (catalog?.stats
      ? (catalog.stats.owned_works = Math.max(catalog.stats.owned_works || 0, userOwnedWorkIds.size), { ...catalog.stats })
      : {});
  const { userWorkStatus, playStateCounts } = parseWorkStatuses(extraOverlay?.work_status, catalog);

  return {
    userOwnedWorkIds,
    borrowedWorkIds,
    userWorkStatus,
    playStateCounts,
    stats,
    unmatchedSteam,
    unmatchedMs,
    updatedTs: extraOverlay?.updated_ts ?? null,
  };
}

/**
 * Apply a compact user overlay payload cleanly onto in-memory `WORK_BY_ID`,
 * `GAME_SERIES_LIST`, `TAXON_BY_ID`, and `CATALOG.stats`.
 */
export function applyUserOverlay(catalog, workById, seriesList, overlayPayload, options = {}) {
  stripCuratorBake(catalog, workById, seriesList, options);
  const payload = overlayPayload && typeof overlayPayload === "object" ? overlayPayload : {};
  const { steamMap, msMap } = getOfferIndex(workById);
  const touchedWorks = new Set();
  const unmatchedSteam = [];
  const unmatchedMs = [];

  try {
    applySteamEntries(payload.owned_steam, "owned", steamMap, touchedWorks, unmatchedSteam);
    applySteamEntries(payload.borrowed_steam, "borrowed_family", steamMap, touchedWorks, unmatchedSteam);
    applyMsEntries(payload.owned_ms, msMap, workById, catalog, touchedWorks, unmatchedMs);
    applyManualWorks(payload.manual_works, catalog, workById, touchedWorks);
  } finally {
    recordDirtyWorks(workById, touchedWorks);
  }

  const userOwnedWorkIds = new Set();
  const borrowedWorkIds = new Set();
  for (const w of touchedWorks) {
    w.ownVers = w.vers.filter(v => v[8] === "owned");
    w.borrowedVers = w.vers.filter(v => v[8] === "borrowed_family");
    if (w.ownVers.length) userOwnedWorkIds.add(w.id);
    if (w.borrowedVers.length) borrowedWorkIds.add(w.id);
  }

  updateSeriesAndTaxon(seriesList, options.taxonById, workById, userOwnedWorkIds);
  const stats = recomputeStatsFromOwned(catalog, workById, userOwnedWorkIds);
  const { userWorkStatus, playStateCounts } = parseWorkStatuses(payload.work_status, catalog);

  return {
    userOwnedWorkIds,
    borrowedWorkIds,
    userWorkStatus,
    playStateCounts,
    stats,
    unmatchedSteam,
    unmatchedMs,
    updatedTs: payload.updated_ts ?? null,
  };
}

/**
 * Dynamic O(k) owned counter for cross-view lists (#people, #companies,
 * #series, #awards, #pools, #resources) so pages never show stale baked counts.
 */
export function countOwnedForIds(workIds, userOwnedWorkIds) {
  if (!workIds || !userOwnedWorkIds) return 0;
  const ownedSet = userOwnedWorkIds instanceof Set ? userOwnedWorkIds : new Set(userOwnedWorkIds);
  if (ownedSet.size === 0) return 0;
  let count = 0;
  for (const id of workIds) {
    if (ownedSet.has(id)) count += 1;
  }
  return count;
}

/**
 * Reconcile a work detail page's `offers` array against the active in-memory
 * `WORK_BY_ID` ownership state so detail matrices never display stale baked
 * curator ownership.
 */
export function reconcileWorkOffersWithWork(offers, work) {
  if (!Array.isArray(offers)) return [];
  const ownVers = work?.ownVers || [];
  const borrowedVers = work?.borrowedVers || [];
  return offers.map(o => {
    const store = normalizeStoreKey(o.store);
    const ext = o.ext != null ? String(o.ext) : "";
    const exactOwn = ownVers.find(v => v[0] === store && (v[10] ? String(v[10]) === ext : !ext));
    const storeOwn = exactOwn || ownVers.find(v => v[0] === store && !v[10]);
    if (storeOwn) {
      return { ...o, status: "owned", share: storeOwn[2] || "none", acq: storeOwn[4] ?? null, ord: storeOwn[5] ?? null };
    }
    const exactBorrow = borrowedVers.find(v => v[0] === store && (v[10] ? String(v[10]) === ext : !ext));
    if (exactBorrow) {
      return { ...o, status: "borrowed_family", share: exactBorrow[2] || "none", acq: exactBorrow[4] ?? null, ord: exactBorrow[5] ?? null };
    }
    if (o.status === "owned" || o.status === "borrowed_family" || o.acq != null || o.ord != null) {
      return { ...o, status: null, share: "none", acq: null, ord: null };
    }
    return o;
  });
}

/**
 * Reconcile hydrated release objects (array or Map.values() iterable) against
 * the active in-memory `WORK_BY_ID` ownership state (covers guests, regular
 * users, and authenticated owner).
 */
export function reconcileReleasesWithWorks(releasesList, workById) {
  if (!releasesList || typeof releasesList[Symbol.iterator] !== "function") return;
  for (const r of releasesList) {
    if (!r) continue;
    const wids = r.workIds || [];
    const primaryId = (!r.editionId && r.addonHostIds?.length > 1 && r.addonHostIds.includes(wids[0]))
      ? null
      : ((r.prodFlags & 4) && !(r.prodFlags & 8) && !r.editionId)
        ? null
        : (wids[0] || null);
    const w = (primaryId ? workById?.get(primaryId) : null)
      || (r.primaryWork?.id ? workById?.get(r.primaryWork.id) : null)
      || (wids[0] ? workById?.get(wids[0]) : null)
      || r.primaryWork
      || null;
    const store = normalizeStoreKey(r.store);
    const ext = r.extId != null ? String(r.extId) : "";
    const sameRel = v => v[0] === store && (v[10] ? String(v[10]) === ext : r.kind === "game");
    const matchOwn = w?.ownVers?.find(sameRel);
    const matchBorrow = !matchOwn && w?.borrowedVers?.find(sameRel);
    if (matchOwn) {
      r.ownSt = "owned";
      r.shareMode = matchOwn[2] || "none";
      r.acqAt = matchOwn[4] || null;
      r.acqOrd = matchOwn[5] ?? null;
    } else if (matchBorrow) {
      r.ownSt = "borrowed_family";
      r.shareMode = matchBorrow[2] || "none";
      r.acqAt = matchBorrow[4] || null;
      r.acqOrd = matchBorrow[5] ?? null;
    } else {
      r.ownSt = null;
      r.shareMode = "none";
      r.acqAt = null;
      r.acqOrd = null;
    }
  }
}
