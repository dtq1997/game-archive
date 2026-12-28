/**
 * Collection scope & saved filter views engine for Ludex (UI v3).
 *
 * Persists user preferences locally in `localStorage` (`ga_v3_prefs_v1`).
 * Fully self-contained for static deployment and compatible with future
 * Cloudflare Worker `GET/PUT /v1/me/prefs` synchronization.
 */

export const PREFS_STORAGE_KEY = "ga_v3_prefs_v1";
export const MAX_TOPBAR_PINS = 2;
export const MAX_SAVED_VIEWS = 24;
export const MAX_PREFS_BYTES = 16 * 1024;

export const DEFAULT_COLLECTION_SCOPE = Object.freeze({
  label: "总收藏",
  exclude_free_games: false,
  exclude_free_acquisition: false,
  mainstream_only: false,
  stores: [],
});

export const DEFAULT_PRESET_VIEW = Object.freeze({
  id: "preset_awarded_steam",
  name: "重点收藏",
  sale_label: "折扣数目",
  query: "award=any_award&store=steam",
  track_progress: true,
  watch_sales: true,
  pin_topbar: true,
  is_preset: true,
});

const STORE_ALIASES = {
  steam: "steam",
  gog: "gog",
  epic: "epic",
  epic_games: "epic",
  itch: "itch",
  itchio: "itch",
  nintendo: "nintendo_eshop",
  switch: "nintendo_eshop",
  eshop: "nintendo_eshop",
  nintendo_eshop: "nintendo_eshop",
  psn: "playstation_store",
  playstation: "playstation_store",
  playstation_store: "playstation_store",
  xbox: "xbox_store",
  xbox_store: "xbox_store",
  ea: "ea_app",
  ea_app: "ea_app",
  ubisoft: "ubisoft_store",
  ubisoft_store: "ubisoft_store",
  physical: "physical",
};

const FREE_ACQ_CHANNELS = new Set(["complimentary", "free_promo", "giveaway", "free_claim"]);
const REGION_LIVE_IDX = { cn: 4, us: 5, jp: 6, hk: 7 };

export function normalizeStoreKey(raw) {
  const k = String(raw || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  return STORE_ALIASES[k] || k || "other_store";
}

export function createDefaultPrefs() {
  return {
    collection_scope: {
      ...DEFAULT_COLLECTION_SCOPE,
      stores: [],
    },
    saved_views: [{ ...DEFAULT_PRESET_VIEW }],
    updated_ts: 0,
  };
}

export function resolveCollectionScopeLabel(scope) {
  const raw = String(scope?.label || "").trim();
  const excludingFree = Boolean(scope?.exclude_free_games || scope?.exclude_free_acquisition);
  if (raw && raw !== "总收藏" && raw !== "付费收藏") return raw;
  return excludingFree ? "付费收藏" : "总收藏";
}

export function cleanQueryString(rawQuery) {
  const raw = String(rawQuery || "").trim().replace(/^[?#]+/, "");
  const params = new URLSearchParams(raw);
  for (const drop of ["page", "layout", "reg"]) params.delete(drop);
  return params.toString().replaceAll("%3A", ":");
}

function normalizeViewItem(raw, idx) {
  if (!raw || typeof raw !== "object") return null;
  const query = cleanQueryString(raw.query);
  if (!query) return null;
  const id = String(raw.id || `view_${idx + 1}`).trim().slice(0, 64);
  const name = String(raw.name || "自定义视图").trim().slice(0, 28) || "自定义视图";
  return {
    id,
    name,
    sale_label: String(raw.sale_label || "折扣数目").trim().slice(0, 20) || "折扣数目",
    query,
    track_progress: Boolean(raw.track_progress),
    watch_sales: Boolean(raw.watch_sales),
    pin_topbar: Boolean(raw.pin_topbar),
    is_preset: Boolean(raw.is_preset),
  };
}

export function normalizePrefs(raw) {
  const base = createDefaultPrefs();
  if (!raw || typeof raw !== "object") return base;

  const sc = raw.collection_scope && typeof raw.collection_scope === "object" ? raw.collection_scope : {};
  const stores = Array.isArray(sc.stores)
    ? [...new Set(sc.stores.map(normalizeStoreKey).filter(s => s && s !== "other_store"))]
    : [];
  const scope = {
    label: "",
    exclude_free_games: Boolean(sc.exclude_free_games),
    exclude_free_acquisition: Boolean(sc.exclude_free_acquisition),
    mainstream_only: Boolean(sc.mainstream_only),
    stores,
  };
  scope.label = resolveCollectionScopeLabel({ ...scope, label: sc.label });

  const rawViews = Array.isArray(raw.saved_views) ? raw.saved_views : base.saved_views;
  const seenIds = new Set();
  const views = [];
  let pinCount = 0;
  for (let i = 0; i < rawViews.length && views.length < MAX_SAVED_VIEWS; i += 1) {
    const item = normalizeViewItem(rawViews[i], i);
    if (!item || seenIds.has(item.id)) continue;
    seenIds.add(item.id);
    if (item.pin_topbar) {
      if (pinCount < MAX_TOPBAR_PINS) pinCount += 1;
      else item.pin_topbar = false;
    }
    views.push(item);
  }

  return {
    collection_scope: scope,
    saved_views: views,
    updated_ts: Number(raw.updated_ts) || 0,
  };
}

function utf8ByteLength(str) {
  if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(str).length;
  return str.length * 2;
}

function createSafeStorage(storageImpl) {
  const mem = new Map();
  const pick = () => {
    if (storageImpl) return storageImpl;
    try { return typeof globalThis.localStorage !== "undefined" ? globalThis.localStorage : null; } catch { return null; }
  };
  return {
    get(key) {
      try { const v = pick()?.getItem(key); if (v != null) return v; } catch { /* fallback */ }
      return mem.get(key) ?? null;
    },
    set(key, val) {
      mem.set(key, val);
      try { pick()?.setItem(key, val); } catch { /* ignore */ }
    },
  };
}

export function classifySteamFreeState(aid, live) {
  const row = live?.steam?.[String(aid)];
  if (!Array.isArray(row)) return null;
  let sawFree = false;
  let sawPaid = false;
  for (let i = 4; i <= 7; i += 1) {
    const val = row[i];
    if (val === 1) sawFree = true;
    else if (typeof val === "number" && val > 2) sawPaid = true;
    else if (Array.isArray(val)) {
      if (val[0] > 0) sawPaid = true;
      else if (val[0] === 0) sawFree = true;
    }
  }
  if (sawPaid) return false;
  if (sawFree) return true;
  return null;
}

export function classifyMsFreeState(store, extId, multistorePrices) {
  const key = String(extId || "");
  if (!key) return null;
  if (store === "gog") {
    const r = multistorePrices?.gog?.[key];
    if (!Array.isArray(r)) return null;
    const vals = [r[1], r[4]].filter(v => v != null);
    if (vals.some(v => v > 0)) return false;
    if (vals.some(v => v === 0)) return true;
    return null;
  }
  if (store === "nintendo_eshop") {
    const r = multistorePrices?.switch?.[key];
    if (!Array.isArray(r)) return null;
    const vals = [r[1], r[4], r[7]].filter(v => v != null);
    if (vals.some(v => v > 0)) return false;
    if (vals.some(v => v === 0)) return true;
    return null;
  }
  return null;
}

export function isWorkFreeOnly(work, priceSources = {}) {
  if (!work) return false;
  if (work.isFree === true) return true;
  const { live, multistorePrices } = priceSources;
  const vers = work.ownVers?.length ? work.ownVers : [];
  if (!vers.length) {
    return (work.acqMask || 0) === 64 && !work.stAll?.length && !work.msAll?.length;
  }
  let sawFree = false;
  for (let i = 0; i < vers.length; i += 1) {
    const v = vers[i];
    const store = v[0];
    const ext = v[10];
    if (store === "steam" && ext) {
      const f = classifySteamFreeState(ext, live);
      if (f === false || f === null) return false;
      sawFree = true;
    } else if ((store === "gog" || store === "nintendo_eshop") && ext) {
      const f = classifyMsFreeState(store, ext, multistorePrices);
      if (f === false || f === null) return false;
      sawFree = true;
    } else {
      return false;
    }
  }
  return sawFree;
}

function isWorkFreeAcquisitionOnly(work) {
  const vers = work?.ownVers || [];
  if (!vers.length) return false;
  for (let i = 0; i < vers.length; i += 1) {
    const v = vers[i];
    const ch = String(v._acqChannel || v[6] || "").toLowerCase();
    if (!FREE_ACQ_CHANNELS.has(ch) && ch !== "free_acquisition") return false;
  }
  return true;
}

function iterateWorks(works) {
  if (!works) return [];
  if (works instanceof Map) return works.values();
  return works;
}

export function computeCollectionScopeIds(works, userOwnedWorkIds, scope = DEFAULT_COLLECTION_SCOPE, priceSources = {}) {
  const ownedSet = userOwnedWorkIds instanceof Set ? userOwnedWorkIds : new Set(userOwnedWorkIds || []);
  const scopedOwnedIds = new Set();
  const storeFilter = Array.isArray(scope?.stores) && scope.stores.length ? new Set(scope.stores.map(normalizeStoreKey)) : null;
  const byId = works instanceof Map ? works : new Map([...iterateWorks(works)].map(w => [w.id, w]));

  let excludedFreeCount = 0;
  let excludedFreeAcqCount = 0;

  for (const wid of ownedSet) {
    const w = byId.get(wid);
    if (!w) continue;
    if (scope?.mainstream_only && (w.tier === "specialist_vn" || w.isNonGame)) continue;
    if (storeFilter && !w.ownVers?.some(v => storeFilter.has(normalizeStoreKey(v[0])))) continue;
    if (scope?.exclude_free_games && isWorkFreeOnly(w, priceSources)) {
      excludedFreeCount += 1;
      continue;
    }
    if (scope?.exclude_free_acquisition && isWorkFreeAcquisitionOnly(w)) {
      excludedFreeAcqCount += 1;
      continue;
    }
    scopedOwnedIds.add(wid);
  }

  return {
    scopedOwnedIds,
    totalOwnedCount: ownedSet.size,
    excludedFreeCount,
    excludedFreeAcqCount,
    label: resolveCollectionScopeLabel(scope),
  };
}

function workOwnedInQueryScope(w, ownedSet, params) {
  if (!ownedSet.has(w.id)) return false;
  const store = params.get("store");
  if (!store) return true;
  const stores = new Set(store.split(",").map(normalizeStoreKey).filter(Boolean));
  if (!stores.size) return true;
  return Boolean(w.ownVers?.some(v => stores.has(normalizeStoreKey(v[0]))));
}

export function computeSavedViewProgress(view, works, userOwnedWorkIds, filterFn) {
  const ownedSet = userOwnedWorkIds instanceof Set ? userOwnedWorkIds : new Set(userOwnedWorkIds || []);
  const params = new URLSearchParams(cleanQueryString(view?.query));
  params.delete("own");
  params.delete("xown");
  params.delete("sort");

  const matchedWorks = filterFn(works, params);
  let ownedCount = 0;
  for (let i = 0; i < matchedWorks.length; i += 1) {
    const w = matchedWorks[i];
    if (w && workOwnedInQueryScope(w, ownedSet, params)) ownedCount += 1;
  }
  const totalCount = matchedWorks.length;
  return {
    id: view?.id || "",
    name: view?.name || "",
    query: view?.query || "",
    ownedCount,
    totalCount,
    pct: totalCount > 0 ? Math.round((ownedCount / totalCount) * 1000) / 10 : 0,
  };
}

function isWorkOnSaleInRegion(w, params, regionPrices) {
  if (typeof regionPrices === "function") return Boolean(regionPrices(w, params));
  const { live, multistorePrices, region = "cn" } = regionPrices || {};
  const stores = params.get("store") ? new Set(params.get("store").split(",").map(normalizeStoreKey)) : null;
  const nowSec = Date.now() / 1000;

  if (!stores || stores.has("steam")) {
    const idx = REGION_LIVE_IDX[region] ?? 4;
    for (const st of w.stAll || []) {
      if (st[5] === 2 || st[5] === 4) continue;
      const row = live?.steam?.[String(st[0])];
      const cell = row?.[idx];
      if (Array.isArray(cell) && cell[2] > 0 && (!cell[3] || cell[3] > nowSec)) return true;
    }
  }
  for (const m of w.msAll || []) {
    if (m[5] === 2 || m[5] === 4) continue;
    const msStore = normalizeStoreKey(m[0]);
    if (stores && !stores.has(msStore)) continue;
    if (msStore === "gog") {
      const r = multistorePrices?.gog?.[String(m[1])];
      const off = region === "us" ? 4 : 1;
      if (r && r[off + 2] > 0) return true;
    } else if (msStore === "nintendo_eshop") {
      const r = multistorePrices?.switch?.[String(m[1])];
      const off = region === "jp" ? 4 : region === "us" ? 7 : 1;
      if (r && r[off + 2] > 0) return true;
    }
  }
  return false;
}

export function computeWatchedSales(savedViews, works, userOwnedWorkIds, regionPrices, filterFn) {
  const ownedSet = userOwnedWorkIds instanceof Set ? userOwnedWorkIds : new Set(userOwnedWorkIds || []);
  const watched = (savedViews || []).filter(v => v?.watch_sales);
  const unionWorkIds = new Set();

  for (let i = 0; i < watched.length; i += 1) {
    const view = watched[i];
    const params = new URLSearchParams(cleanQueryString(view.query));
    params.delete("own");
    params.delete("xown");
    params.delete("sort");
    const matchedWorks = filterFn(works, params);
    for (let j = 0; j < matchedWorks.length; j += 1) {
      const w = matchedWorks[j];
      if (!w || workOwnedInQueryScope(w, ownedSet, params)) continue;
      if (isWorkOnSaleInRegion(w, params, regionPrices)) unionWorkIds.add(w.id);
    }
  }
  return { totalSaleCount: unionWorkIds.size, unionWorkIds };
}

export function isDefaultScope(scope) {
  return !scope?.exclude_free_games
    && !scope?.exclude_free_acquisition
    && !scope?.mainstream_only
    && !(scope?.stores?.length);
}

export function createSavedViewsStore(config = {}) {
  let storage = createSafeStorage(config.storage);
  const listeners = new Set();
  let rev = 0;
  let prefs = loadFromStorage();

  function loadFromStorage() {
    const raw = storage.get(PREFS_STORAGE_KEY);
    if (!raw) return createDefaultPrefs();
    try { return normalizePrefs(JSON.parse(raw)); } catch { return createDefaultPrefs(); }
  }

  function persistLocal() {
    const json = JSON.stringify(prefs);
    if (utf8ByteLength(json) > MAX_PREFS_BYTES) {
      throw new Error("偏好配置体积超出 16 KB 上限, 请精简保存视图数量.");
    }
    storage.set(PREFS_STORAGE_KEY, json);
  }

  function emit() {
    const snap = getPrefs();
    for (const fn of listeners) {
      try { fn(snap); } catch { /* isolate */ }
    }
  }

  function getPrefs() {
    return {
      collection_scope: { ...prefs.collection_scope, stores: prefs.collection_scope.stores.slice() },
      saved_views: prefs.saved_views.map(v => ({ ...v })),
      updated_ts: prefs.updated_ts,
    };
  }

  function commit(nextPrefs) {
    const normalized = normalizePrefs({ ...nextPrefs, updated_ts: Math.floor(Date.now() / 1000) });
    const serialized = JSON.stringify(normalized);
    if (utf8ByteLength(serialized) > MAX_PREFS_BYTES) {
      throw new Error("偏好配置体积超出 16 KB 上限, 请删减部分视图.");
    }
    prefs = normalized;
    rev += 1;
    persistLocal();
    emit();
    return getPrefs();
  }

  function updateCollectionScope(patch = {}) {
    const cur = prefs.collection_scope;
    const nextScope = {
      ...cur,
      ...patch,
      stores: patch.stores !== undefined ? patch.stores : cur.stores.slice(),
    };
    if (patch.label === undefined) {
      nextScope.label = resolveCollectionScopeLabel({
        ...nextScope,
        label: cur.label === "总收藏" || cur.label === "付费收藏" ? "" : cur.label,
      });
    } else {
      nextScope.label = resolveCollectionScopeLabel(nextScope);
    }
    return commit({ ...prefs, collection_scope: nextScope });
  }

  function addSavedView({ name, query, track_progress = true, watch_sales = true, pin_topbar = false }) {
    const cleanedQuery = cleanQueryString(query);
    if (!cleanedQuery) throw new Error("当前没有可保存的筛选条件.");
    if (prefs.saved_views.length >= MAX_SAVED_VIEWS) {
      throw new Error(`最多可保存 ${MAX_SAVED_VIEWS} 个筛选视图.`);
    }
    const pinnedCount = prefs.saved_views.filter(v => v.pin_topbar).length;
    if (pin_topbar && pinnedCount >= MAX_TOPBAR_PINS) {
      throw new Error(`顶栏最多钉选 ${MAX_TOPBAR_PINS} 个视图, 请先取消一项再钉选.`);
    }
    const id = `sv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const nextItem = {
      id,
      name: String(name || "").trim().slice(0, 28) || "自定义筛选",
      query: cleanedQuery,
      track_progress: Boolean(track_progress),
      watch_sales: Boolean(watch_sales),
      pin_topbar: Boolean(pin_topbar),
      is_preset: false,
    };
    return commit({ ...prefs, saved_views: [...prefs.saved_views, nextItem] });
  }

  function updateSavedView(id, patch = {}) {
    const idx = prefs.saved_views.findIndex(v => v.id === id);
    if (idx < 0) throw new Error("未找到指定的保存视图.");
    const cur = prefs.saved_views[idx];
    if (patch.pin_topbar === true && !cur.pin_topbar) {
      const pinnedCount = prefs.saved_views.filter(v => v.pin_topbar).length;
      if (pinnedCount >= MAX_TOPBAR_PINS) {
        throw new Error(`顶栏最多钉选 ${MAX_TOPBAR_PINS} 个视图, 请先取消一项.`);
      }
    }
    const nextViews = prefs.saved_views.slice();
    nextViews[idx] = {
      ...cur,
      ...(patch.name !== undefined ? { name: String(patch.name).trim().slice(0, 28) || cur.name } : {}),
      ...(patch.query !== undefined ? { query: cleanQueryString(patch.query) || cur.query } : {}),
      ...(patch.track_progress !== undefined ? { track_progress: Boolean(patch.track_progress) } : {}),
      ...(patch.watch_sales !== undefined ? { watch_sales: Boolean(patch.watch_sales) } : {}),
      ...(patch.pin_topbar !== undefined ? { pin_topbar: Boolean(patch.pin_topbar) } : {}),
    };
    return commit({ ...prefs, saved_views: nextViews });
  }

  function deleteSavedView(id) {
    return commit({ ...prefs, saved_views: prefs.saved_views.filter(v => v.id !== id) });
  }

  function resetToDefaults() {
    return commit(createDefaultPrefs());
  }

  return {
    getPrefs,
    onPrefsChange(fn) {
      if (typeof fn !== "function") return () => {};
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    updateCollectionScope,
    addSavedView,
    updateSavedView,
    deleteSavedView,
    resetToDefaults,
    getRevision: () => rev,
    getPinnedViews: () => prefs.saved_views.filter(v => v.pin_topbar).slice(0, MAX_TOPBAR_PINS),
  };
}

export const defaultSavedViews = createSavedViewsStore();
