/**
 * Multi-user session state machine for Ludex (游典).
 *
 * States:
 *   - `guest`                  Default 100% pure public encyclopedia (zero curator ownership)
 *   - `preview_steam`          No-login public Steam ID / URL preview (IndexedDB 30-min cache)
 *   - `authenticated`          Logged-in user via Steam OpenID 2.0 Bearer token
 *                              (role === 'owner' transparently hydrates 9-platform Cloud Vault)
 *   - `viewing_public_profile` Read-only view of `#u/<handle>` preserving underlying viewer session
 */

import {
  applyOwnerVaultWorks,
  applyUserOverlay,
  normalizeStoreKey,
  stripCuratorBake,
  VALID_PLAY_STATES,
} from "./overlay.js";

export const DEFAULT_API_BASE = "https://game-archive-live.dtq-game-archive.workers.dev";
export const REQUEST_TIMEOUT_MS = 15_000;
export const DEFAULT_PREVIEW_TTL_MS = 30 * 60 * 1000;
export const MAX_IMPORT_ITEMS = 20_000;

const TOKEN_STORAGE_KEY = "ga_v3_auth_token";
const ROLE_HINT_KEY = "ga_v3_role_hint";
const PENDING_AUTH_NEXT_KEY = "ga_v3_pending_auth_next";
const PENDING_AUTH_NEXT_TTL_MS = 15 * 60 * 1000;
const IDB_NAME = "game_archive_multiuser_v1";
const IDB_STORE = "steam_preview_cache";
const HANDLE_RE = /^[a-z0-9][a-z0-9_-]{2,29}$/i;

export class SessionHttpError extends Error {
  constructor(message, { code = "HTTP_ERROR", status = 0, retryAfterSec = 0, cause = null } = {}) {
    super(message);
    this.name = "SessionHttpError";
    this.code = code;
    this.status = status;
    this.retryAfterSec = retryAfterSec;
    if (cause) this.cause = cause;
  }
}

export function normalizeApiBase(raw) {
  return String(raw || DEFAULT_API_BASE).trim().replace(/\/+$/, "").replace(/\/v1$/i, "");
}

export function parseSteamIdentifier(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  const prof = /steamcommunity\.com\/profiles\/(\d{17})(?:\/|$|\?)/i.exec(s);
  if (prof) return prof[1];
  const vanity = /steamcommunity\.com\/id\/([a-zA-Z0-9_-]{2,64})(?:\/|$|\?)/i.exec(s);
  if (vanity) return vanity[1];
  if (/^\d{17}$/.test(s)) return s;
  const cleaned = s.replace(/^@/, "");
  return /^[a-zA-Z0-9_-]{2,64}$/.test(cleaned) ? cleaned : "";
}

export function parseAuthCallbackHash(rawHash) {
  const hash = String(rawHash || "");
  if (!/^#?auth-callback(?:\?|$)/i.test(hash)) return null;
  const qIdx = hash.indexOf("?");
  const params = new URLSearchParams(qIdx >= 0 ? hash.slice(qIdx + 1) : "");
  return {
    code: (params.get("code") || "").trim(),
    error: (params.get("error") || "").trim(),
    next: (params.get("next") || "").trim(),
  };
}

export function parsePublicProfileHash(rawHash) {
  const [routePart] = String(rawHash || "").replace(/^#/, "").split("?");
  const match = /^u\/([a-z0-9][a-z0-9_-]{2,29})$/i.exec(routePart);
  return match ? match[1].toLowerCase() : "";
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
      try { pick()?.setItem(key, val); } catch { /* private mode / quota */ }
    },
    remove(key) {
      mem.delete(key);
      try { pick()?.removeItem(key); } catch { /* ignore */ }
    },
  };
}

function createPreviewCache(idbFactory, ttlMs) {
  const mem = new Map();
  let dbPromise = null;

  function openDb() {
    if (dbPromise) return dbPromise;
    let factory = null;
    try {
      factory = idbFactory !== undefined
        ? idbFactory
        : (typeof globalThis.indexedDB !== "undefined" ? globalThis.indexedDB : null);
    } catch { factory = null; }
    if (!factory || typeof factory.open !== "function") {
      dbPromise = Promise.resolve(null);
      return dbPromise;
    }
    dbPromise = new Promise(resolve => {
      try {
        const req = factory.open(IDB_NAME, 1);
        req.onupgradeneeded = () => {
          if (!req.result.objectStoreNames.contains(IDB_STORE)) {
            req.result.createObjectStore(IDB_STORE, { keyPath: "key" });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch { resolve(null); }
    });
    return dbPromise;
  }

  async function runStore(mode, fn, fallback = null) {
    const db = await openDb();
    if (!db) return fallback;
    return new Promise(resolve => {
      try {
        const tx = db.transaction(IDB_STORE, mode);
        const req = fn(tx.objectStore(IDB_STORE));
        if (mode === "readonly" && req) {
          req.onsuccess = () => resolve(req.result ?? fallback);
          req.onerror = () => resolve(fallback);
        } else {
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(fallback);
          tx.onabort = () => resolve(fallback);
        }
      } catch { resolve(fallback); }
    });
  }

  return {
    async get(rawKey) {
      const key = String(rawKey || "").toLowerCase();
      const now = Date.now();
      const memHit = mem.get(key);
      if (memHit) {
        if (memHit.expiresAt > now) return memHit;
        mem.delete(key);
      }
      const dbHit = await runStore("readonly", s => s.get(key), null);
      if (!dbHit) return null;
      if (dbHit.expiresAt > now) {
        mem.set(key, dbHit);
        return dbHit;
      }
      await runStore("readwrite", s => s.delete(key), false);
      return null;
    },
    async set(rawKey, value) {
      const key = String(rawKey || "").toLowerCase();
      const now = Date.now();
      const record = { ...value, key, fetchedAt: now, expiresAt: now + ttlMs };
      mem.set(key, record);
      await runStore("readwrite", s => s.put(record), false);
      return record;
    },
    async clear() {
      mem.clear();
      await runStore("readwrite", s => s.clear(), false);
    },
  };
}

function normalizeOverlayPayload(raw) {
  const src = raw && typeof raw === "object" ? (raw.overlay && typeof raw.overlay === "object" ? raw.overlay : raw) : {};
  const ownedSteam = Array.isArray(src.owned_steam)
    ? src.owned_steam
    : Array.isArray(src.app_ids) ? src.app_ids : Array.isArray(src.appids) ? src.appids : [];
  const borrowedSteam = Array.isArray(src.borrowed_steam) ? src.borrowed_steam : [];
  const manualWorks = Array.isArray(src.manual_works)
    ? src.manual_works.slice()
    : (src.manual_works && typeof src.manual_works === "object" ? { ...src.manual_works } : []);
  return {
    owned_steam: ownedSteam.slice(),
    borrowed_steam: borrowedSteam.slice(),
    owned_ms: Array.isArray(src.owned_ms) ? src.owned_ms.slice() : [],
    manual_works: manualWorks,
    work_status: src.work_status && typeof src.work_status === "object" ? { ...src.work_status } : {},
    acq: src.acq && typeof src.acq === "object" ? { ...src.acq } : null,
    updated_ts: src.updated_ts ?? raw?.updated_ts ?? null,
  };
}

function cleanHashInBrowser(targetHash, onCleanUrl) {
  if (typeof onCleanUrl === "function") {
    onCleanUrl(targetHash);
    return;
  }
  try {
    if (typeof globalThis.history !== "undefined" && typeof globalThis.location !== "undefined") {
      globalThis.history.replaceState(null, "", `${globalThis.location.pathname}${globalThis.location.search}${targetHash}`);
    }
  } catch { /* sandboxed frame */ }
}

function buildDisplayBadge(state) {
  const mk = (mode, label, sublabel, tone, avatarUrl = "", handle = "", canReturnToSelf = false) =>
    ({ mode, label, sublabel, avatarUrl, tone, handle, canReturnToSelf });
  if (state.mode === "authenticated") {
    return mk("authenticated", state.user?.display_name || state.user?.handle || "我的账号", state.user?.role === "owner" ? "站长账号" : "已登录", "auth", state.user?.avatar_url || "", state.user?.handle || "");
  }
  if (state.mode === "viewing_public_profile") {
    const h = state.publicProfile?.handle || "";
    return mk("viewing_public_profile", state.publicProfile?.display_name || h || "公开收藏", "公开收藏", "public", state.publicProfile?.avatar_url || "", h, true);
  }
  if (state.mode === "preview_steam") {
    return mk("preview_steam", state.previewSteam?.displayName || state.previewSteam?.steamId || "Steam 预览", "Steam 预览", "preview", state.previewSteam?.avatarUrl || "");
  }
  return mk("guest", "登录", "公共目录", "neutral");
}

async function fetchWorkerJson({ apiBase, fetchImpl, timeoutMs, endpoint, method = "GET", body = null, bearer = null }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const headers = { Accept: "application/json" };
  if (body !== null) headers["Content-Type"] = "application/json";
  if (bearer) headers.Authorization = `Bearer ${bearer}`;

  try {
    const res = await fetchImpl(`${apiBase}${endpoint}`, {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined,
      credentials: "omit",
      signal: controller.signal,
    });
    const contentType = res.headers?.get?.("content-type") || "";
    if (!contentType.toLowerCase().includes("json")) {
      throw new SessionHttpError("数据加载异常, 请稍后重试.", { code: "INVALID_RESPONSE", status: res.status });
    }
    let data;
    try { data = await res.json(); } catch (err) {
      throw new SessionHttpError("数据加载不完整, 请稍后重试.", { code: "INVALID_RESPONSE", status: res.status, cause: err });
    }
    if (res.status === 401) {
      throw new SessionHttpError(data?.error || data?.message || "登录状态已失效, 请重新登录.", { code: "UNAUTHORIZED", status: 401 });
    }
    if (res.status === 429) {
      const retrySec = Number(data?.retry_after_sec || data?.retry_after || res.headers?.get?.("retry-after") || 0) || 0;
      const msg = retrySec > 0 ? `操作过于频繁, 请在 ${retrySec} 秒后重试.` : (data?.error || "操作过于频繁, 请稍后重试.");
      throw new SessionHttpError(msg, { code: "RATE_LIMITED", status: 429, retryAfterSec: retrySec });
    }
    if (res.status === 404) {
      throw new SessionHttpError(data?.error || data?.message || "未找到该收藏, 或对方尚未公开.", { code: "NOT_FOUND", status: 404 });
    }
    if (!res.ok || data?.ok === false) {
      throw new SessionHttpError(data?.error || data?.message || `操作未能完成, 请稍后重试 (错误码 ${res.status}).`, { code: "HTTP_ERROR", status: res.status });
    }
    return data;
  } catch (err) {
    if (err instanceof SessionHttpError) throw err;
    if (controller.signal.aborted || err?.name === "AbortError") {
      throw new SessionHttpError("连接超时, 请稍后重试.", { code: "TIMEOUT", cause: err });
    }
    if (err instanceof TypeError) {
      throw new SessionHttpError("网络连接失败, 请检查网络后重试.", { code: "NETWORK", cause: err });
    }
    throw new SessionHttpError(err?.message || "发生未知错误, 请稍后重试.", { code: "UNKNOWN", cause: err });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchOwnerVaultJson({ apiBase, fetchImpl, timeoutMs, vaultKey, bearer }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(timeoutMs, 25_000));
  try {
    const res = await fetchImpl(`${apiBase}/v1/me/owner-vault/${encodeURIComponent(vaultKey)}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${bearer}` },
      credentials: "omit",
      signal: controller.signal,
    });
    if (res.status === 404 || res.status === 403 || res.status === 401) return null;
    if (!res.ok) throw new SessionHttpError(`个人收藏加载失败, 请稍后重试 (错误码 ${res.status}).`, { code: "HTTP_ERROR", status: res.status });
    const enc = (res.headers?.get?.("x-vault-encoding") || "gzip").toLowerCase();
    if (enc === "gzip") {
      if (typeof DecompressionStream !== "function" || !res.body) {
        throw new SessionHttpError("当前浏览器版本较旧, 无法解压完整收藏数据, 请升级浏览器后重试.", { code: "UNSUPPORTED" });
      }
      const ds = new DecompressionStream("gzip");
      const text = await new Response(res.body.pipeThrough(ds)).text();
      return JSON.parse(text);
    }
    return JSON.parse(await res.text());
  } catch (err) {
    if (err instanceof SessionHttpError) throw err;
    if (controller.signal.aborted || err?.name === "AbortError") {
      throw new SessionHttpError("个人收藏加载超时, 请稍后重试.", { code: "TIMEOUT", cause: err });
    }
    if (err instanceof TypeError) {
      throw new SessionHttpError("网络连接失败, 请检查网络后重试.", { code: "NETWORK", cause: err });
    }
    throw new SessionHttpError("个人收藏数据读取失败, 请稍后重试.", { code: "INVALID_RESPONSE", cause: err });
  } finally {
    clearTimeout(timer);
  }
}

export function createSessionController(initialConfig = {}) {
  let apiBase = normalizeApiBase(initialConfig.apiBase || DEFAULT_API_BASE);
  let timeoutMs = Number(initialConfig.timeoutMs) > 0 ? Number(initialConfig.timeoutMs) : REQUEST_TIMEOUT_MS;
  let fetchImpl = initialConfig.fetchImpl || ((...args) => globalThis.fetch(...args));
  let storage = createSafeStorage(initialConfig.storage);
  let previewCache = createPreviewCache(
    initialConfig.indexedDB,
    Number(initialConfig.previewTtlMs) > 0 ? Number(initialConfig.previewTtlMs) : DEFAULT_PREVIEW_TTL_MS
  );
  let onCleanUrl = initialConfig.onCleanUrl || null;
  let catalogCtx = initialConfig.catalogContext || { catalog: null, workById: null, seriesList: null, taxonById: null };
  const listeners = new Set();
  // authEpoch increments on logout / guest switch; stale auth & self-overlay responses are dropped.
  // viewSeq increments on every profile/preview/guest view switch; only the latest navigation commits.
  let authEpoch = 0;
  let viewSeq = 0;

  const state = {
    mode: "guest", token: null, user: null, overlayPayload: null,
    ownerVaultWorks: null, ownerVaultCollection: null,
    previewSteam: null, publicProfile: null, publicProfileOverlay: null, savedBaseSession: null,
    userOwnedWorkIds: new Set(), borrowedWorkIds: new Set(), userWorkStatus: new Map(),
    playStateCounts: { wishlist: 0, playing: 0, completed: 0, dropped: 0 },
    busy: false, pendingAction: null, error: null, overlaySeq: 0, lastSyncAt: null,
  };

  const isGuest = () => state.mode === "guest";
  const isOwner = () => state.mode === "authenticated" && state.user?.role === "owner";
  const isReadOnlyProfile = () => state.mode === "viewing_public_profile" || state.mode === "preview_steam";
  const canMutateCollection = () => state.mode === "authenticated";
  const getDisplayBadge = () => buildDisplayBadge(state);

  const getSessionState = () => ({
    mode: state.mode,
    user: state.user ? { ...state.user } : null,
    previewSteam: state.previewSteam ? { ...state.previewSteam } : null,
    publicProfile: state.publicProfile ? { ...state.publicProfile } : null,
    hasSavedBaseSession: Boolean(state.savedBaseSession),
    savedBaseMode: state.savedBaseSession?.mode || null,
    userOwnedWorkIds: state.userOwnedWorkIds,
    borrowedWorkIds: state.borrowedWorkIds,
    userWorkStatus: state.userWorkStatus,
    playStateCounts: { ...state.playStateCounts },
    busy: state.busy, pendingAction: state.pendingAction, error: state.error,
    overlaySeq: state.overlaySeq, lastSyncAt: state.lastSyncAt,
    isGuest: isGuest(), isOwner: isOwner(), isReadOnlyProfile: isReadOnlyProfile(),
    canMutateCollection: canMutateCollection(), badge: getDisplayBadge(),
  });

  function emit() {
    const snap = getSessionState();
    for (const fn of listeners) {
      try { fn(snap); } catch { /* isolate subscriber error */ }
    }
  }

  function onSessionChange(fn) {
    if (typeof fn !== "function") return () => {};
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function configure(nextConfig = {}) {
    if (nextConfig.apiBase !== undefined) apiBase = normalizeApiBase(nextConfig.apiBase);
    if (Number(nextConfig.timeoutMs) > 0) timeoutMs = Number(nextConfig.timeoutMs);
    if (typeof nextConfig.fetchImpl === "function") fetchImpl = nextConfig.fetchImpl;
    if (nextConfig.storage !== undefined) storage = createSafeStorage(nextConfig.storage);
    if (nextConfig.indexedDB !== undefined || nextConfig.previewTtlMs !== undefined) {
      previewCache = createPreviewCache(
        nextConfig.indexedDB,
        Number(nextConfig.previewTtlMs) > 0 ? Number(nextConfig.previewTtlMs) : DEFAULT_PREVIEW_TTL_MS
      );
    }
    if (nextConfig.onCleanUrl !== undefined) onCleanUrl = nextConfig.onCleanUrl;
    if (nextConfig.catalogContext) catalogCtx = nextConfig.catalogContext;
  }

  function applyOverlayResult(res) {
    state.userOwnedWorkIds = res.userOwnedWorkIds || new Set();
    state.borrowedWorkIds = res.borrowedWorkIds || new Set();
    state.userWorkStatus = res.userWorkStatus || new Map();
    state.playStateCounts = res.playStateCounts || { wishlist: 0, playing: 0, completed: 0, dropped: 0 };
    state.overlaySeq += 1;
  }

  const ctxOpts = () => ({ taxonById: catalogCtx.taxonById, isFullCatalog: catalogCtx.isFullCatalog !== false });
  const applyGuestToCatalog = () =>
    applyOverlayResult(stripCuratorBake(catalogCtx.catalog, catalogCtx.workById, catalogCtx.seriesList, { ...ctxOpts(), fullScan: true }));

  function setCatalogContext(nextCatalogCtx) {
    if (nextCatalogCtx) catalogCtx = nextCatalogCtx;
  }

  function reapplyToCatalog(nextCatalogCtx = null) {
    if (nextCatalogCtx) catalogCtx = nextCatalogCtx;
    if (!catalogCtx?.workById) return getSessionState();
    if (state.mode === "authenticated") {
      applyPayloadToCatalog(state.overlayPayload || {}, isOwner());
    } else if (state.mode === "preview_steam" && state.overlayPayload) {
      applyPayloadToCatalog(state.overlayPayload, false);
    } else if (state.mode === "viewing_public_profile" && state.publicProfileOverlay) {
      applyPayloadToCatalog(state.publicProfileOverlay, false);
    } else {
      applyGuestToCatalog();
    }
    emit();
    return getSessionState();
  }

  const applyPayloadToCatalog = (payload, useOwnerVault = false) => {
    const normalized = normalizeOverlayPayload(payload);
    const res = useOwnerVault && state.ownerVaultWorks
      ? applyOwnerVaultWorks(catalogCtx.catalog, catalogCtx.workById, catalogCtx.seriesList, state.ownerVaultWorks, normalized, ctxOpts())
      : applyUserOverlay(catalogCtx.catalog, catalogCtx.workById, catalogCtx.seriesList, normalized, ctxOpts());
    applyOverlayResult(res);
    return { normalized, res };
  };

  // Commit own overlay only if still in the same auth epoch; while viewing another user's public
  // profile, update savedBaseSession instead of clobbering the active public catalog view.
  function commitOwnOverlay(overlayData, epoch) {
    if (epoch !== authEpoch) return null;
    if (state.mode === "authenticated") {
      const { normalized } = applyPayloadToCatalog(overlayData, isOwner());
      state.overlayPayload = normalized;
      return normalized;
    }
    if (state.savedBaseSession?.mode === "authenticated") {
      return (state.savedBaseSession.overlayPayload = normalizeOverlayPayload(overlayData));
    }
    return null;
  }

  const requestWorker = (endpoint, { method = "GET", body = null, auth = false, tokenOverride = null } = {}) =>
    fetchWorkerJson({ apiBase, fetchImpl, timeoutMs, endpoint, method, body, bearer: tokenOverride ?? (auth ? state.token : null) });

  async function runAction(actionName, fn) {
    state.busy = true;
    state.pendingAction = actionName;
    state.error = null;
    emit();
    try { return await fn(); } catch (err) {
      state.error = err?.message || "操作失败, 请稍后重试.";
      throw err;
    } finally {
      state.busy = false;
      state.pendingAction = null;
      emit();
    }
  }

  function clearAuthCredentials() {
    storage.remove(TOKEN_STORAGE_KEY);
    storage.remove(ROLE_HINT_KEY);
    state.token = null;
    state.user = null;
    state.overlayPayload = null;
    state.ownerVaultWorks = null;
    state.ownerVaultCollection = null;
    state.lastSyncAt = null;
  }

  function prefetchAuth() {
    const token = state.token || storage.get(TOKEN_STORAGE_KEY);
    if (!token) return null;
    const roleHint = storage.get(ROLE_HINT_KEY);
    const mePromise = requestWorker("/v1/me", { auth: true, tokenOverride: token });
    const overlayPromise = requestWorker("/v1/me/overlay", { auth: true, tokenOverride: token });
    const vaultPromise = roleHint === "owner" && !state.ownerVaultWorks
      ? fetchOwnerVaultJson({ apiBase, fetchImpl, timeoutMs, vaultKey: "owner_works_v1", bearer: token }).catch(() => null)
      : null;
    // Prevent unhandled rejection noise if caller exits early
    mePromise.catch(() => {});
    overlayPromise.catch(() => {});
    return { token, mePromise, overlayPromise, vaultPromise };
  }

  function setPendingPostLoginHash(rawHash) {
    const h = String(rawHash || "").trim();
    if (!h || !/^#[a-zA-Z0-9_/?=&:%.,+-]{1,240}$/.test(h)) return;
    try {
      storage.set(PENDING_AUTH_NEXT_KEY, JSON.stringify({ hash: h, ts: Date.now() }));
    } catch { /* ignore */ }
  }

  function consumePendingPostLoginHash() {
    const raw = storage.get(PENDING_AUTH_NEXT_KEY);
    storage.remove(PENDING_AUTH_NEXT_KEY);
    if (!raw) return "";
    try {
      const parsed = JSON.parse(raw);
      const h = String(parsed?.hash || "").trim();
      const ts = Number(parsed?.ts || 0);
      if (h.startsWith("#") && ts > 0 && Date.now() - ts <= PENDING_AUTH_NEXT_TTL_MS) return h;
    } catch { /* ignore */ }
    return "";
  }

  function getLoginUrl(provider = "steam", returnTo = "") {
    const safeProvider = ["steam", "google", "github"].includes(provider) ? provider : "steam";
    let target = returnTo;
    if (!target && typeof globalThis.location !== "undefined") {
      target = `${globalThis.location.origin}${globalThis.location.pathname}`;
    }
    return `${apiBase}/v1/auth/${safeProvider}/login${target ? `?return_to=${encodeURIComponent(target)}` : ""}`;
  }

  async function hydrateAuthenticatedUser(token, userObj, overlayData, epoch, prefetchedVault = null) {
    if (epoch !== authEpoch) return false;
    let vault = null;
    if (userObj?.role === "owner") {
      if (state.ownerVaultWorks) {
        vault = state.ownerVaultWorks;
      } else {
        try {
          vault = prefetchedVault
            ? await prefetchedVault
            : await fetchOwnerVaultJson({
                apiBase, fetchImpl, timeoutMs, vaultKey: "owner_works_v1", bearer: token,
              });
        } catch {
          vault = null;
        }
        if (epoch !== authEpoch) return false;
      }
    }
    state.token = token;
    state.user = userObj;
    state.ownerVaultWorks = userObj?.role === "owner" ? vault : null;
    if (userObj?.role !== "owner") state.ownerVaultCollection = null;
    const { normalized } = applyPayloadToCatalog(overlayData, userObj?.role === "owner");
    state.overlayPayload = normalized;
    state.previewSteam = null;
    state.publicProfile = null;
    state.publicProfileOverlay = null;
    state.savedBaseSession = null;
    state.mode = "authenticated";
    state.lastSyncAt = overlayData?.updated_ts ?? state.ownerVaultWorks?.updated ?? null;
    storage.set(TOKEN_STORAGE_KEY, token);
    storage.set(ROLE_HINT_KEY, userObj?.role === "owner" ? "owner" : "user");
    return true;
  }

  async function loadOwnerCollection() {
    if (!isOwner() || !state.token) return null;
    if (state.ownerVaultCollection) return state.ownerVaultCollection;
    const epoch = authEpoch;
    const data = await fetchOwnerVaultJson({
      apiBase, fetchImpl, timeoutMs, vaultKey: "owner_collection_v1", bearer: state.token,
    });
    if (epoch !== authEpoch || !isOwner()) return null;
    if (data && Array.isArray(data.offers)) state.ownerVaultCollection = data;
    return state.ownerVaultCollection;
  }

  async function init(nextCatalogCtx, options = {}) {
    if (nextCatalogCtx) catalogCtx = nextCatalogCtx;
    if (catalogCtx.workById) applyGuestToCatalog();
    state.mode = "guest";
    state.error = null;
    const rawHash = options.hash !== undefined
      ? options.hash
      : (typeof globalThis.location !== "undefined" ? globalThis.location.hash : "");

    if (parseAuthCallbackHash(rawHash)) {
      try { await handleAuthCallback(rawHash); } catch { /* state.error populated, stay guest */ }
      return getSessionState();
    }
    const storedToken = storage.get(TOKEN_STORAGE_KEY);
    if (storedToken) {
      try { await restoreAuthenticatedSession(storedToken, options.prefetchedAuth || null); } catch (err) {
        if (err?.code === "UNAUTHORIZED") {
          clearAuthCredentials();
          applyGuestToCatalog();
          state.mode = "guest";
        }
      }
    }
    const publicHandle = options.skipPublicHash ? null : parsePublicProfileHash(rawHash);
    if (publicHandle) {
      try { await viewPublicProfile(publicHandle); } catch { /* state.error populated */ }
    }
    emit();
    return getSessionState();
  }

  function cancelPendingView() {
    viewSeq += 1;
  }

  function hasStoredAuthToken() {
    return Boolean(storage.get(TOKEN_STORAGE_KEY));
  }

  function enterGuestMode() {
    authEpoch += 1;
    viewSeq += 1;
    state.publicProfile = state.publicProfileOverlay = state.savedBaseSession = state.previewSteam = state.overlayPayload = state.lastSyncAt = state.error = null;
    state.mode = "guest";
    applyGuestToCatalog();
    emit();
    return getSessionState();
  }

  async function previewSteamLibrary(rawInput, { forceRefresh = false } = {}) {
    const query = parseSteamIdentifier(rawInput);
    if (!query) {
      const err = new SessionHttpError("请输入有效的 17 位 Steam ID 或 Steam 个人主页链接.", { code: "INVALID_INPUT" });
      state.error = err.message;
      emit();
      throw err;
    }
    const seq = ++viewSeq;
    return runAction("preview_steam", async () => {
      let cached = !forceRefresh ? await previewCache.get(query) : null;
      if (!cached) {
        const data = await requestWorker(`/v1/public-steam-library?id=${encodeURIComponent(query)}`);
        const rawIds = Array.isArray(data.owned_steam) ? data.owned_steam : (Array.isArray(data.app_ids) ? data.app_ids : (data.appids || []));
        cached = await previewCache.set(query, {
          query,
          steamId: String(data.steam_id || data.steamid || query),
          displayName: String(data.display_name || data.persona_name || query),
          avatarUrl: String(data.avatar_url || ""),
          appIds: rawIds.map(Number).filter(n => Number.isFinite(n) && n > 0),
          updatedTs: data.updated_ts || Math.floor(Date.now() / 1000),
        });
      }
      if (seq !== viewSeq) return getSessionState();
      if (state.token && state.mode !== "guest") clearAuthCredentials();
      const { normalized } = applyPayloadToCatalog({ owned_steam: cached.appIds, updated_ts: cached.updatedTs }, false);
      state.publicProfile = null;
      state.publicProfileOverlay = null;
      state.savedBaseSession = null;
      state.overlayPayload = normalized;
      state.previewSteam = {
        query: cached.query,
        steamId: cached.steamId,
        displayName: cached.displayName,
        avatarUrl: cached.avatarUrl,
        appCount: cached.appIds.length,
        fetchedAt: cached.fetchedAt,
      };
      state.mode = "preview_steam";
      return getSessionState();
    });
  }

  async function restoreAuthenticatedSession(tokenOverride = null, prefetchedAuth = null) {
    const token = tokenOverride || state.token || storage.get(TOKEN_STORAGE_KEY);
    if (!token) throw new SessionHttpError("尚未登录.", { code: "UNAUTHORIZED", status: 401 });
    const epoch = authEpoch;
    return runAction("restore_auth", async () => {
      try {
        const usePre = prefetchedAuth && prefetchedAuth.token === token;
        const [meData, overlayData] = await Promise.all([
          usePre ? prefetchedAuth.mePromise : requestWorker("/v1/me", { auth: true, tokenOverride: token }),
          usePre ? prefetchedAuth.overlayPromise : requestWorker("/v1/me/overlay", { auth: true, tokenOverride: token }),
        ]);
        const resolvedUser = meData?.user
          ? { ...meData.user, ...(Array.isArray(meData.identities) ? { identities: meData.identities } : {}) }
          : meData;
        await hydrateAuthenticatedUser(token, resolvedUser, overlayData, epoch, usePre ? prefetchedAuth.vaultPromise : null);
        return getSessionState();
      } catch (err) {
        if (err?.code === "UNAUTHORIZED" && epoch === authEpoch) {
          clearAuthCredentials();
          applyGuestToCatalog();
          state.mode = "guest";
        }
        throw err;
      }
    });
  }

  async function handleAuthCallback(rawHash) {
    const parsed = parseAuthCallbackHash(rawHash);
    if (!parsed) return null;
    const pendingHash = consumePendingPostLoginHash();
    const redirectHash = parsed.next && parsed.next.startsWith("#") ? parsed.next : (pendingHash || "#collection");
    cleanHashInBrowser(redirectHash, onCleanUrl);
    if (parsed.error || !parsed.code) {
      const msg = parsed.error ? "登录未能完成, 请重新登录." : "登录验证信息不完整, 请重新登录.";
      const err = new SessionHttpError(msg, { code: "AUTH_CALLBACK_ERROR" });
      state.error = err.message;
      emit();
      throw err;
    }
    const epoch = authEpoch;
    return runAction("auth_exchange", async () => {
      const exchanged = await requestWorker("/v1/auth/exchange", { method: "POST", body: { code: parsed.code } });
      const token = String(exchanged?.token || exchanged?.access_token || "").trim();
      if (!token) throw new SessionHttpError("登录凭证获取失败, 请重新登录.", { code: "INVALID_RESPONSE" });
      if (epoch !== authEpoch) return getSessionState();
      storage.set(TOKEN_STORAGE_KEY, token);
      state.token = token;
      const [meData, overlayData] = await Promise.all([
        exchanged.user ? Promise.resolve({ user: exchanged.user }) : requestWorker("/v1/me", { auth: true, tokenOverride: token }),
        requestWorker("/v1/me/overlay", { auth: true, tokenOverride: token }),
      ]);
      if (epoch !== authEpoch) return getSessionState();
      await hydrateAuthenticatedUser(token, meData?.user || meData, overlayData, epoch);
      return getSessionState();
    });
  }

  async function viewPublicProfile(rawHandle) {
    const handle = String(rawHandle || "").trim().toLowerCase();
    if (!HANDLE_RE.test(handle)) {
      const err = new SessionHttpError("公开主页短址无效.", { code: "INVALID_INPUT" });
      state.error = err.message;
      emit();
      throw err;
    }
    const seq = ++viewSeq;
    return runAction("view_public_profile", async () => {
      const data = await requestWorker(`/v1/u/${encodeURIComponent(handle)}/overlay`);
      if (seq !== viewSeq) return getSessionState();
      if (state.mode !== "viewing_public_profile") {
        state.savedBaseSession = {
          mode: state.mode,
          token: state.token,
          user: state.user ? { ...state.user } : null,
          overlayPayload: state.overlayPayload ? normalizeOverlayPayload(state.overlayPayload) : null,
          previewSteam: state.previewSteam ? { ...state.previewSteam } : null,
          lastSyncAt: state.lastSyncAt,
        };
      }
      const { normalized, res } = applyPayloadToCatalog(data, false);
      const profile = data.profile || data.user || {};
      state.publicProfileOverlay = normalized;
      state.publicProfile = {
        handle: profile.handle || handle,
        display_name: profile.display_name || handle,
        avatar_url: profile.avatar_url || "",
        owned_count: res.userOwnedWorkIds.size,
        updated_ts: data.updated_ts ?? null,
      };
      state.lastSyncAt = data.updated_ts ?? null;
      state.mode = "viewing_public_profile";
      return getSessionState();
    });
  }

  function exitPublicProfile() {
    if (state.mode !== "viewing_public_profile") return getSessionState();
    viewSeq += 1;
    const base = state.savedBaseSession;
    state.publicProfile = null;
    state.publicProfileOverlay = null;
    state.savedBaseSession = null;
    state.error = null;
    if (base?.mode === "authenticated") {
      state.token = base.token;
      state.user = base.user;
      state.overlayPayload = base.overlayPayload;
      state.lastSyncAt = base.lastSyncAt;
      state.mode = "authenticated";
      applyPayloadToCatalog(base.overlayPayload || {}, base.user?.role === "owner");
    } else if (base?.mode === "preview_steam") {
      state.previewSteam = base.previewSteam;
      state.overlayPayload = base.overlayPayload;
      state.mode = "preview_steam";
      applyPayloadToCatalog(base.overlayPayload || {}, false);
    } else {
      state.mode = "guest";
      applyGuestToCatalog();
    }
    emit();
    return getSessionState();
  }

  function assertAuthenticated() {
    if (!canMutateCollection() || !state.token) {
      throw new SessionHttpError("请先登录后再操作.", { code: "UNAUTHORIZED", status: 401 });
    }
  }

  async function refreshOverlay() {
    assertAuthenticated();
    const epoch = authEpoch;
    return runAction("refresh_overlay", async () => {
      const overlayData = await requestWorker("/v1/me/overlay", { auth: true });
      const normalized = commitOwnOverlay(overlayData, epoch);
      if (normalized && state.mode === "authenticated") {
        state.lastSyncAt = normalized.updated_ts ?? state.lastSyncAt;
      }
      return getSessionState();
    });
  }

  async function syncLibrary() {
    assertAuthenticated();
    const epoch = authEpoch;
    return runAction("sync_library", async () => {
      const syncResp = await requestWorker("/v1/me/sync", { method: "POST", body: {}, auth: true });
      if (epoch !== authEpoch) return { state: getSessionState(), sync: syncResp };
      const overlayData = await requestWorker("/v1/me/overlay", { auth: true });
      const normalized = commitOwnOverlay(overlayData, epoch);
      if (normalized && state.mode === "authenticated") {
        state.lastSyncAt = syncResp?.synced_at ?? normalized.updated_ts ?? Math.floor(Date.now() / 1000);
      }
      return { state: getSessionState(), sync: syncResp };
    });
  }

  async function setWorkEntitlement({ work_id, store, ext_id = "", status = "manual_owned", share_mode = null, revoked = false }) {
    assertAuthenticated();
    const epoch = authEpoch;
    const normStore = normalizeStoreKey(store);
    const cleanExt = String(ext_id || "").trim();
    return runAction("set_entitlement", async () => {
      if (revoked) {
        await requestWorker("/v1/me/entitlement", {
          method: "DELETE",
          auth: true,
          body: { work_id, store: normStore, ext_id: cleanExt },
        });
      } else {
        await requestWorker("/v1/me/entitlement", {
          method: "PUT",
          auth: true,
          body: { work_id, store: normStore, ext_id: cleanExt, status, share_mode },
        });
      }
      if (epoch !== authEpoch) return getSessionState();
      const overlayData = await requestWorker("/v1/me/overlay", { auth: true });
      commitOwnOverlay(overlayData, epoch);
      return getSessionState();
    });
  }

  async function setWorkStatus(workId, { play_state = null, rating_10 = null, note_short = "" } = {}) {
    assertAuthenticated();
    const epoch = authEpoch;
    const safeState = VALID_PLAY_STATES.has(play_state) ? play_state : null;
    const safeRating = rating_10 != null && rating_10 !== "" ? Number(rating_10) : null;
    const safeNote = typeof note_short === "string" ? note_short.trim().slice(0, 280) : "";
    return runAction("set_work_status", async () => {
      await requestWorker("/v1/me/work-status", {
        method: "PUT",
        auth: true,
        body: { work_id: workId, play_state: safeState, rating_10: safeRating, note_short: safeNote },
      });
      if (epoch !== authEpoch) return getSessionState();
      const next = normalizeOverlayPayload(
        state.mode === "authenticated" ? state.overlayPayload : state.savedBaseSession?.overlayPayload
      );
      if (!safeState && safeRating == null && !safeNote) delete next.work_status[workId];
      else next.work_status[workId] = { play_state: safeState, rating_10: safeRating, note_short: safeNote, updated_ts: Math.floor(Date.now() / 1000) };
      commitOwnOverlay(next, epoch);
      return getSessionState();
    });
  }

  async function importCollection(items) {
    assertAuthenticated();
    const epoch = authEpoch;
    if (!Array.isArray(items) || !items.length) throw new SessionHttpError("导入清单为空.", { code: "INVALID_INPUT" });
    if (items.length > MAX_IMPORT_ITEMS) throw new SessionHttpError(`单次导入上限为 ${MAX_IMPORT_ITEMS} 条, 请分批导入.`, { code: "INVALID_INPUT" });
    return runAction("import_collection", async () => {
      const resp = await requestWorker("/v1/me/import", { method: "POST", auth: true, body: { format: "json", items } });
      if (epoch !== authEpoch) return { state: getSessionState(), result: resp };
      const overlayData = await requestWorker("/v1/me/overlay", { auth: true });
      commitOwnOverlay(overlayData, epoch);
      return { state: getSessionState(), result: resp };
    });
  }

  async function updateProfileSettings({ handle, display_name, is_public_profile } = {}) {
    assertAuthenticated();
    const epoch = authEpoch;
    const body = {};
    if (handle !== undefined) {
      const h = String(handle).trim().toLowerCase();
      if (h && !HANDLE_RE.test(h)) throw new SessionHttpError("主页短址须为 3 至 30 位小写字母、数字或短横线.", { code: "INVALID_INPUT" });
      body.handle = h;
    }
    if (display_name !== undefined) body.display_name = String(display_name).trim().slice(0, 60);
    if (is_public_profile !== undefined) body.is_public_profile = Boolean(is_public_profile);
    return runAction("update_profile", async () => {
      const resp = await requestWorker("/v1/me", { method: "PATCH", auth: true, body });
      if (epoch !== authEpoch) return getSessionState();
      const updatedUser = resp?.user || { ...(state.user || {}), ...body };
      if (state.mode === "authenticated") state.user = updatedUser;
      else if (state.savedBaseSession?.mode === "authenticated") state.savedBaseSession.user = updatedUser;
      return getSessionState();
    });
  }

  async function logout() {
    authEpoch += 1;
    viewSeq += 1;
    const activeToken = state.token || state.savedBaseSession?.token || storage.get(TOKEN_STORAGE_KEY);
    // Clear local session & catalog ownership immediately so weak network never keeps private state visible.
    clearAuthCredentials();
    storage.remove(PENDING_AUTH_NEXT_KEY);
    state.previewSteam = null;
    state.publicProfile = null;
    state.publicProfileOverlay = null;
    state.savedBaseSession = null;
    state.mode = "guest";
    state.error = null;
    applyGuestToCatalog();
    emit();
    if (activeToken) {
      void requestWorker("/v1/auth/logout", { method: "POST", body: {}, tokenOverride: activeToken }).catch(() => {});
    }
    return getSessionState();
  }

  return {
    configure, init, setCatalogContext, reapplyToCatalog, prefetchAuth,
    cancelPendingView, hasStoredAuthToken,
    setPendingPostLoginHash, consumePendingPostLoginHash,
    getApiBase: () => apiBase,
    getFetchImpl: () => fetchImpl,
    getTimeoutMs: () => timeoutMs,
    getSessionState, onSessionChange, isGuest, isOwner, isReadOnlyProfile, canMutateCollection,
    getDisplayBadge, getLoginUrl, loadOwnerCollection,
    getAuthToken: () => state.token,
    getWorkStatus: wid => state.userWorkStatus.get(wid) || null,
    getActiveOwnedWorkIds: () => state.userOwnedWorkIds,
    getActiveUserWorkStatus: () => state.userWorkStatus,
    getOverlaySeq: () => state.overlaySeq,
    enterGuestMode, previewSteamLibrary, handleAuthCallback, restoreAuthenticatedSession,
    viewPublicProfile, exitPublicProfile, refreshOverlay, syncLibrary, setWorkEntitlement, setWorkStatus,
    importCollection, updateProfileSettings, logout,
    clearPreviewCache: () => previewCache.clear(),
  };
}

export const defaultSession = createSessionController();
export const configureSession = (...a) => defaultSession.configure(...a);
export const initSession = (...a) => defaultSession.init(...a);
export const prefetchAuth = () => defaultSession.prefetchAuth();
export const cancelPendingView = () => defaultSession.cancelPendingView();
export const hasStoredAuthToken = () => defaultSession.hasStoredAuthToken();
export const getSessionState = () => defaultSession.getSessionState();
export const onSessionChange = fn => defaultSession.onSessionChange(fn);
export const isGuest = () => defaultSession.isGuest();
export const isOwner = () => defaultSession.isOwner();
export const isReadOnlyProfile = () => defaultSession.isReadOnlyProfile();
export const canMutateCollection = () => defaultSession.canMutateCollection();
export const getDisplayBadge = () => defaultSession.getDisplayBadge();
export const getLoginUrl = (...a) => defaultSession.getLoginUrl(...a);
export const getWorkStatus = wid => defaultSession.getWorkStatus(wid);
export const getActiveOwnedWorkIds = () => defaultSession.getActiveOwnedWorkIds();
export const getActiveUserWorkStatus = () => defaultSession.getActiveUserWorkStatus();
export const getOverlaySeq = () => defaultSession.getOverlaySeq();
export const enterGuestMode = () => defaultSession.enterGuestMode();
export const previewSteamLibrary = (...a) => defaultSession.previewSteamLibrary(...a);
export const handleAuthCallback = (...a) => defaultSession.handleAuthCallback(...a);
export const restoreAuthenticatedSession = (...a) => defaultSession.restoreAuthenticatedSession(...a);
export const viewPublicProfile = (...a) => defaultSession.viewPublicProfile(...a);
export const exitPublicProfile = () => defaultSession.exitPublicProfile();
export const refreshOverlay = () => defaultSession.refreshOverlay();
export const syncLibrary = () => defaultSession.syncLibrary();
export const setWorkEntitlement = (...a) => defaultSession.setWorkEntitlement(...a);
export const setWorkStatus = (...a) => defaultSession.setWorkStatus(...a);
export const importCollection = (...a) => defaultSession.importCollection(...a);
export const updateProfileSettings = (...a) => defaultSession.updateProfileSettings(...a);
export const logout = () => defaultSession.logout();
