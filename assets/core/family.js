/**
 * Local-First Family Group & Shared Library state store for Ludex.
 *
 * Valve restricts direct access to Steam Family Groups (IFamilyGroupsService)
 * behind private account credentials. Rather than requesting user cookies or
 * maintaining a server-side invite group, members are entered manually (one per
 * line), fetched via the existing public Steam library proxy
 * (`/v1/public-steam-library?id=...`), and persisted strictly in localStorage.
 *
 * Enforces strict Steam Family Sharing (category 62) separation via catalog
 * static bit 8 (`work.support & 256`) so non-shareable titles (e.g. RDR2,
 * GTA V) are honestly marked and never leak into borrowable views or badges.
 */

import { defaultSession, onSessionChange } from "./session.js";
import { esc, SHARE_LABELS } from "./format.js";

const STORAGE_KEY = "ga_v3_local_family_v1";
const STEAM_FAMILY_BIT = 256; // work.support bit 8 from export_site_data.py
const STEAM_ID64_BASE = 0x0110000100000000n; // Universe 1 | AccountType Individual | Instance Desktop
const MAX_LOCAL_MEMBERS = 10;
const FETCH_CONCURRENCY = 2;

const SHAREABLE_MODES = new Set([
  "steam_family",
  "switch_virtual_card",
  "switch_cartridge",
  "gog_drm_free",
]);

const MODE_LABELS = {
  steam_family: SHARE_LABELS?.steam_family || "Steam 家庭共享",
  switch_virtual_card: SHARE_LABELS?.switch_virtual_card || "Switch 虚拟游戏卡",
  switch_cartridge: SHARE_LABELS?.switch_cartridge || "Switch 实体卡带",
  gog_drm_free: SHARE_LABELS?.gog_drm_free || "GOG 无 DRM",
};

const BOILERPLATE_LABEL_RE = /^(?:steam|steam\s*id|steamid|steamid64|id|url|link|profile|好友代码|好友码|主页|个人主页|主页地址|主页链接|链接|地址|账号|成员|用户)$/i;
const STEAM_URL_GLOBAL_RE = /(?:steam:\/\/openurl\/)?(?:https?:\/\/)?(?:www\.)?steamcommunity\.com\/(profiles|id)\/([^\s/?#,，;；<>()（）[\]【】"'`]+)/gi;
const STEAM_ID64_GLOBAL_RE = /(?<!\d)(\d{17})(?!\d)/g;
const STEAM_INVITE_SHORT_RE = /(?:https?:\/\/)?(?:www\.)?s\.team\/p\/[^\s]+/i;
const STEAM3_RE = /\[?U:1:(\d{1,10})\]?/i;
const STEAM2_RE = /STEAM_[0-5]:([01]):(\d{1,10})/i;
const VANITY_TOKEN_RE = /^@?([A-Za-z0-9_-]{2,64})$/;
const OTHER_URL_RE = /(?:https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|net|org|cn|gg|io|tv|me|jp|co)\/)/i;

const listeners = new Set();

const state = {
  loaded: false,
  busy: false,
  progressDone: 0,
  progressTotal: 0,
  error: "",
  notice: "",
  rawText: "",
  members: [],
  parseErrors: [],
  updatedAt: "",
  seq: 0,
};

let memberAppSets = new Map();
let workInfoCache = new Map();
let opSeq = 0;

function readStorage(key) {
  try {
    return typeof globalThis.localStorage !== "undefined" ? globalThis.localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function writeStorage(key, val) {
  try {
    if (typeof globalThis.localStorage === "undefined") return false;
    globalThis.localStorage.setItem(key, val);
    return true;
  } catch {
    return false;
  }
}

function removeStorage(key) {
  try {
    if (typeof globalThis.localStorage !== "undefined") globalThis.localStorage.removeItem(key);
  } catch { /* ignore */ }
}

function emit() {
  state.seq += 1;
  workInfoCache.clear();
  const snap = getFamilyState();
  for (const fn of listeners) {
    try { fn(snap); } catch { /* isolate subscriber errors */ }
  }
}

function rebuildAppSets() {
  memberAppSets = new Map();
  for (const m of state.members) {
    if (m.status === "ok" && Array.isArray(m.appIds) && m.appIds.length > 0) {
      memberAppSets.set(m.id, new Set(m.appIds.map(n => String(n))));
    }
  }
  workInfoCache.clear();
}

function persistLocalState() {
  if (!state.members.length && !state.rawText.trim()) {
    removeStorage(STORAGE_KEY);
    return true;
  }
  const payload = {
    v: 1,
    rawText: state.rawText,
    updatedAt: state.updatedAt,
    members: state.members.map(m => ({
      id: m.id,
      input: m.input,
      query: m.query,
      kind: m.kind,
      steamId: m.steamId || "",
      label: m.label,
      customLabel: m.customLabel || "",
      fallbackLabel: m.fallbackLabel || "",
      appIds: Array.isArray(m.appIds) ? m.appIds : [],
      gameCount: Number(m.gameCount || 0),
      status: m.status,
      errorCode: m.errorCode || "",
      error: m.error || "",
      syncedAt: m.syncedAt || "",
    })),
  };
  return writeStorage(STORAGE_KEY, JSON.stringify(payload));
}

function hydrateFromStorage() {
  if (state.loaded) return;
  state.loaded = true;
  const raw = readStorage(STORAGE_KEY);
  if (!raw) return;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return;
    state.rawText = typeof parsed.rawText === "string" ? parsed.rawText : "";
    state.updatedAt = typeof parsed.updatedAt === "string" ? parsed.updatedAt : "";
    state.members = Array.isArray(parsed.members)
      ? parsed.members
          .filter(m => m && typeof m === "object" && m.id && m.query)
          .slice(0, MAX_LOCAL_MEMBERS)
          .map(m => ({
            id: String(m.id),
            input: String(m.input || m.query),
            query: String(m.query),
            kind: String(m.kind || "vanity"),
            steamId: String(m.steamId || ""),
            label: String(m.label || m.customLabel || m.fallbackLabel || m.query),
            customLabel: String(m.customLabel || ""),
            fallbackLabel: String(m.fallbackLabel || ""),
            appIds: Array.isArray(m.appIds) ? m.appIds.map(Number).filter(n => Number.isInteger(n) && n > 0) : [],
            gameCount: Number(m.gameCount || 0),
            status: m.status === "ok" ? "ok" : "error",
            errorCode: String(m.errorCode || ""),
            error: String(m.error || ""),
            syncedAt: String(m.syncedAt || ""),
          }))
      : [];
    rebuildAppSets();
  } catch {
    state.members = [];
    state.rawText = "";
    state.updatedAt = "";
  }
}

function cleanLabelFragment(raw) {
  let s = String(raw || "")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/^\s*(?:\d{1,2}\s*[.、)\]]|[-*•·])\s*/, "")
    .trim();
  // Strip outer quotes, brackets, arrows, and separator punctuation repeatedly
  let prev = "";
  while (s && s !== prev) {
    prev = s;
    s = s
      .replace(/^(?:->|=>|→|➜)+/, "")
      .replace(/(?:->|=>|→|➜)+$/, "")
      .replace(/^[\s:：\-—–|｜,，;；、"'`<>（）()[\]【】=]+/, "")
      .replace(/[\s:：\-—–|｜,，;；、"'`<>（）()[\]【】=]+$/, "")
      .trim();
  }
  if (!s || BOILERPLATE_LABEL_RE.test(s)) return "";
  return s.slice(0, 40);
}

function defaultSteamLabel(steamId) {
  const s = String(steamId || "");
  return /^\d{17}$/.test(s) ? `Steam …${s.slice(-4)}` : (s || "家庭成员");
}

function parseSingleEntry(rawLine, lineNo) {
  const cleaned = String(rawLine || "")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .trim();
  if (!cleaned || cleaned.startsWith("#") || cleaned.startsWith("//")) {
    return { skip: true };
  }

  if (STEAM_INVITE_SHORT_RE.test(cleaned)) {
    return {
      error: {
        lineNo,
        raw: cleaned,
        reason: "暂不支持 s.team 好友邀请短链，请改贴对方的 Steam 主页链接、17 位 SteamID 或好友代码。",
      },
    };
  }

  // 1. Steam profile / vanity URL (full, scheme-less, or steam://openurl/...)
  STEAM_URL_GLOBAL_RE.lastIndex = 0;
  const urlMatch = STEAM_URL_GLOBAL_RE.exec(cleaned);
  if (urlMatch) {
    const kindSeg = urlMatch[1].toLowerCase();
    let ident = "";
    try { ident = decodeURIComponent(urlMatch[2]).trim(); } catch { ident = urlMatch[2].trim(); }
    ident = ident.replace(/[.,;!?]+$/, "");
    // Remove the full URL (including trailing path/query such as /games/?tab=all) from leftover label text
    const urlStart = urlMatch.index;
    const afterStart = cleaned.slice(urlStart);
    const fullUrlToken = /^[^\s,，;；<>()（）[\]【】"'`]+/.exec(afterStart)?.[0] || urlMatch[0];
    const leftover = `${cleaned.slice(0, urlStart)} ${cleaned.slice(urlStart + fullUrlToken.length)}`;
    const customLabel = cleanLabelFragment(leftover);
    if (kindSeg === "profiles" && /^\d{17}$/.test(ident)) {
      return {
        entry: {
          lineNo,
          raw: cleaned,
          kind: "steamid64",
          query: ident,
          steamId: ident,
          customLabel,
          fallbackLabel: defaultSteamLabel(ident),
        },
      };
    }
    if (kindSeg === "id" && /^[A-Za-z0-9_-]{2,64}$/.test(ident) && !/^\d+$/.test(ident)) {
      return {
        entry: {
          lineNo,
          raw: cleaned,
          kind: "vanity",
          query: ident,
          steamId: "",
          customLabel,
          fallbackLabel: ident,
        },
      };
    }
    return {
      error: {
        lineNo,
        raw: cleaned,
        reason: "Steam 主页链接格式不完整，请确认包含 /profiles/17位数字 或 /id/自定义名。",
      },
    };
  }

  // 2. Steam3 [U:1:accountId] or Steam2 STEAM_X:Y:Z
  const s3 = STEAM3_RE.exec(cleaned);
  if (s3) {
    const acc = BigInt(s3[1]);
    if (acc >= 1n && acc <= 4294967294n) {
      const sid = (STEAM_ID64_BASE + acc).toString();
      const leftover = cleaned.replace(s3[0], " ");
      return {
        entry: {
          lineNo,
          raw: cleaned,
          kind: "steam3",
          query: sid,
          steamId: sid,
          customLabel: cleanLabelFragment(leftover),
          fallbackLabel: defaultSteamLabel(sid),
        },
      };
    }
  }
  const s2 = STEAM2_RE.exec(cleaned);
  if (s2) {
    const acc = BigInt(s2[2]) * 2n + BigInt(s2[1]);
    if (acc >= 1n && acc <= 4294967294n) {
      const sid = (STEAM_ID64_BASE + acc).toString();
      const leftover = cleaned.replace(s2[0], " ");
      return {
        entry: {
          lineNo,
          raw: cleaned,
          kind: "steam2",
          query: sid,
          steamId: sid,
          customLabel: cleanLabelFragment(leftover),
          fallbackLabel: defaultSteamLabel(sid),
        },
      };
    }
  }

  // 3. 17-digit SteamID64 anywhere on the line
  STEAM_ID64_GLOBAL_RE.lastIndex = 0;
  const sidMatch = STEAM_ID64_GLOBAL_RE.exec(cleaned);
  if (sidMatch) {
    const sid = sidMatch[1];
    const leftover = `${cleaned.slice(0, sidMatch.index)} ${cleaned.slice(sidMatch.index + sid.length)}`;
    return {
      entry: {
        lineNo,
        raw: cleaned,
        kind: "steamid64",
        query: sid,
        steamId: sid,
        customLabel: cleanLabelFragment(leftover),
        fallbackLabel: defaultSteamLabel(sid),
      },
    };
  }

  // Reject unrelated non-Steam URLs clearly
  if (OTHER_URL_RE.test(cleaned)) {
    return {
      error: {
        lineNo,
        raw: cleaned,
        reason: "仅支持 Steam 主页链接、17 位 SteamID、好友代码或自定义 ID。",
      },
    };
  }

  // Strip leading list bullet/number (e.g. "1. ", "2、", "- ") before token checks
  const body = cleaned.replace(/^\s*(?:\d{1,2}\s*[.、)\]]|[-*•·])\s*/, "").trim();
  if (!body) return { skip: true };

  // 4. Steam 32-bit friend code (5-10 standalone digits in [10000, 4294967294])
  const fcMatch = /(?:^|[\s:：\-—–|｜,，;；、"'`<>（）()[\]【】=→➜])(\d{5,10})(?=$|[\s:：\-—–|｜,，;；、"'`<>（）()[\]【】=→➜])/.exec(body);
  if (fcMatch) {
    const digits = fcMatch[1];
    const acc = BigInt(digits);
    if (acc >= 10000n && acc <= 4294967294n) {
      const sid = (STEAM_ID64_BASE + acc).toString();
      const digitStart = fcMatch.index + fcMatch[0].indexOf(digits);
      const leftover = `${body.slice(0, digitStart)} ${body.slice(digitStart + digits.length)}`;
      return {
        entry: {
          lineNo,
          raw: cleaned,
          kind: "friend_code",
          query: sid,
          steamId: sid,
          customLabel: cleanLabelFragment(leftover),
          fallbackLabel: defaultSteamLabel(sid),
        },
      };
    }
  }

  // 5. Bare vanity handle (optionally paired with a custom nickname on the same line)
  const singleVanity = VANITY_TOKEN_RE.exec(body.replace(/^["'`<>]+|["'`<>]+$/g, ""));
  if (singleVanity && !/^\d+$/.test(singleVanity[1])) {
    return {
      entry: {
        lineNo,
        raw: cleaned,
        kind: "vanity",
        query: singleVanity[1],
        steamId: "",
        customLabel: "",
        fallbackLabel: singleVanity[1],
      },
    };
  }

  // Explicit delimiter split (e.g. "小明：iamcxds", "杨成浪:iamcxds", "Alice - alice_id", "小王\tiamcxds", "小王->iamcxds")
  const explicitParts = body.split(/\s*(?:[:：=|｜,，\t]|->|=>|→|➜|—|–|\s-\s)\s*/).map(s => s.trim()).filter(Boolean);
  if (explicitParts.length === 2) {
    const [left, right] = explicitParts;
    const rightMatch = VANITY_TOKEN_RE.exec(right);
    const leftMatch = VANITY_TOKEN_RE.exec(left);
    if (rightMatch && !/^\d+$/.test(rightMatch[1])) {
      return {
        entry: {
          lineNo,
          raw: cleaned,
          kind: "vanity",
          query: rightMatch[1],
          steamId: "",
          customLabel: cleanLabelFragment(left),
          fallbackLabel: rightMatch[1],
        },
      };
    }
    if (leftMatch && !/^\d+$/.test(leftMatch[1])) {
      return {
        entry: {
          lineNo,
          raw: cleaned,
          kind: "vanity",
          query: leftMatch[1],
          steamId: "",
          customLabel: cleanLabelFragment(right),
          fallbackLabel: leftMatch[1],
        },
      };
    }
  }

  // Non-ASCII custom name joined directly to an ASCII vanity by hyphen (e.g. "小王-iamcxds")
  const cjkHyphenMatch = /^([^\x00-\x7F].*?)\s*[-—–]\s*@?([A-Za-z][A-Za-z0-9_-]{1,63})$/.exec(body);
  if (cjkHyphenMatch) {
    return {
      entry: {
        lineNo,
        raw: cleaned,
        kind: "vanity",
        query: cjkHyphenMatch[2],
        steamId: "",
        customLabel: cleanLabelFragment(cjkHyphenMatch[1]),
        fallbackLabel: cjkHyphenMatch[2],
      },
    };
  }

  // Whitespace-separated label + ASCII vanity handle (e.g. "小明 gabelogannewell" or "gabelogannewell (小明)")
  const wsTokens = body.split(/\s+/).filter(Boolean);
  if (wsTokens.length >= 2) {
    const vanityHits = [];
    for (let i = 0; i < wsTokens.length; i += 1) {
      const stripped = wsTokens[i].replace(/^["'`<>]+|["'`<>.,;]+$/g, "");
      const m = VANITY_TOKEN_RE.exec(stripped);
      if (m && /[A-Za-z]/.test(m[1]) && !BOILERPLATE_LABEL_RE.test(m[1])) {
        vanityHits.push({ idx: i, val: m[1] });
      }
    }
    if (vanityHits.length === 1) {
      const hit = vanityHits[0];
      const rest = wsTokens.filter((_, idx) => idx !== hit.idx).join(" ");
      return {
        entry: {
          lineNo,
          raw: cleaned,
          kind: "vanity",
          query: hit.val,
          steamId: "",
          customLabel: cleanLabelFragment(rest),
          fallbackLabel: hit.val,
        },
      };
    }
  }

  return {
    error: {
      lineNo,
      raw: cleaned,
      reason: "未能识别为 Steam 主页链接、17 位 SteamID、好友代码或自定义 ID。",
    },
  };
}

/**
 * Parse forgiving multi-line family member input.
 * Supports full/scheme-less Steam profile URLs, 17-digit SteamID64, Steam
 * friend codes, Steam2/Steam3 IDs, bare vanity handles, optional nicknames
 * before/after the identifier, and accidental multi-URL paste on a single line.
 */
export function parseFamilyMemberLines(rawText) {
  const lines = String(rawText || "").replace(/\r\n?/g, "\n").split("\n");
  const entries = [];
  const errors = [];
  const seenKeys = new Set();
  let truncatedCount = 0;

  const pushParsed = parsed => {
    if (parsed.skip) return;
    if (parsed.error) {
      errors.push(parsed.error);
      return;
    }
    const e = parsed.entry;
    const dedupKey = e.steamId ? `sid:${e.steamId}` : `vanity:${e.query.toLowerCase()}`;
    if (seenKeys.has(dedupKey)) return;
    seenKeys.add(dedupKey);
    if (entries.length >= MAX_LOCAL_MEMBERS) {
      truncatedCount += 1;
      return;
    }
    entries.push(e);
  };

  for (let i = 0; i < lines.length; i += 1) {
    const lineNo = i + 1;
    const rawLine = lines[i].replace(/[\u200B-\u200D\uFEFF]/g, "").trim();
    if (!rawLine || rawLine.startsWith("#") || rawLine.startsWith("//")) continue;

    // Handle accidental paste of multiple Steam URLs or multiple 17-digit IDs on one line,
    // preserving any preceding custom name before each URL/ID (e.g. "小明：url1 小红：url2")
    const urlMatches = [...rawLine.matchAll(STEAM_URL_GLOBAL_RE)];
    if (urlMatches.length >= 2) {
      let prevEnd = 0;
      for (const m of urlMatches) {
        const afterStart = rawLine.slice(m.index);
        const fullUrl = /^[^\s,，;；<>()（）[\]【】"'`]+/.exec(afterStart)?.[0] || m[0];
        const seg = rawLine.slice(prevEnd, m.index + fullUrl.length).trim();
        prevEnd = m.index + fullUrl.length;
        pushParsed(parseSingleEntry(seg, lineNo));
      }
      continue;
    }
    const sidMatches = [...rawLine.matchAll(STEAM_ID64_GLOBAL_RE)];
    if (sidMatches.length >= 2 && urlMatches.length === 0) {
      let prevEnd = 0;
      for (const m of sidMatches) {
        const seg = rawLine.slice(prevEnd, m.index + m[1].length).trim();
        prevEnd = m.index + m[1].length;
        pushParsed(parseSingleEntry(seg, lineNo));
      }
      continue;
    }
    pushParsed(parseSingleEntry(rawLine, lineNo));
  }

  return { entries, errors, truncatedCount, maxMembers: MAX_LOCAL_MEMBERS };
}

function getCurrentUserSteamId() {
  const st = defaultSession.getSessionState();
  if (st.mode === "authenticated") {
    const u = st.user;
    if (u?.steam_id && /^\d{17}$/.test(String(u.steam_id))) return String(u.steam_id);
    if (Array.isArray(u?.identities)) {
      const steamIdent = u.identities.find(x => x?.provider === "steam" && /^\d{17}$/.test(String(x.provider_uid || "")));
      if (steamIdent) return String(steamIdent.provider_uid);
    }
    return "";
  }
  if (st.mode === "preview_steam") {
    const sid = String(st.previewSteam?.steamId || "");
    return /^\d{17}$/.test(sid) ? sid : "";
  }
  return "";
}

function shouldIncludeCurrentSessionAsMe() {
  const st = defaultSession.getSessionState();
  return st.mode === "authenticated" || st.mode === "preview_steam";
}

function currentSessionDisplayName() {
  const st = defaultSession.getSessionState();
  if (st.mode === "authenticated") return st.user?.display_name || st.user?.handle || "我";
  if (st.mode === "preview_steam") return st.previewSteam?.displayName || st.previewSteam?.steamId || "我";
  return "我";
}

function mapLookupError(code, retryAfter = 0) {
  switch (code) {
    case "private_or_empty":
      return "Steam 游戏详情未公开（或库内暂无可见作品）";
    case "invalid_id":
      return "未找到对应的 Steam 主页，请检查链接或 ID";
    case "rate_limited":
      return retryAfter > 0 ? `请求过于频繁，请 ${retryAfter} 秒后重试` : "请求过于频繁，请稍后重试";
    case "upstream_timeout":
      return "连接 Steam 超时，请稍后重试";
    case "network_error":
      return "网络连接失败，请稍后重试";
    default:
      return "暂时无法读取该成员的 Steam 游戏库";
  }
}

async function fetchPublicSteamLibrary(query) {
  const apiBase = defaultSession.getApiBase();
  const fetchImpl = defaultSession.getFetchImpl();
  const timeoutMs = Math.max(defaultSession.getTimeoutMs(), 15_000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(`${apiBase}/v1/public-steam-library?id=${encodeURIComponent(query)}`, {
      method: "GET",
      headers: { Accept: "application/json" },
      credentials: "omit",
      signal: controller.signal,
    });
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    if (!res.ok || data?.ok === false) {
      const retry = Number(data?.retry_after_sec || res.headers?.get?.("retry-after") || 0) || 0;
      const code = data?.error || `HTTP_${res.status}`;
      return {
        ok: false,
        steamId: String(data?.steam_id || data?.steamid || ""),
        errorCode: code,
        error: mapLookupError(code, retry),
      };
    }
    const rawIds = Array.isArray(data?.app_ids)
      ? data.app_ids
      : (Array.isArray(data?.owned_steam) ? data.owned_steam : (Array.isArray(data?.appids) ? data.appids : []));
    const appIds = [...new Set(rawIds.map(Number).filter(n => Number.isInteger(n) && n > 0 && n < 4294967295))];
    return {
      ok: true,
      steamId: String(data?.steam_id || data?.steamid || ""),
      displayName: String(data?.display_name || data?.persona_name || "").trim(),
      appIds,
      gameCount: appIds.length,
      syncedAt: String(data?.fetched_at || new Date().toISOString()),
    };
  } catch (err) {
    if (controller.signal.aborted || err?.name === "AbortError") {
      return { ok: false, steamId: "", errorCode: "upstream_timeout", error: mapLookupError("upstream_timeout") };
    }
    return { ok: false, steamId: "", errorCode: "network_error", error: mapLookupError("network_error") };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchEntriesWithConcurrency(entries, mySeq) {
  const results = new Array(entries.length);
  let cursor = 0;
  const worker = async () => {
    while (cursor < entries.length) {
      const idx = cursor;
      cursor += 1;
      if (mySeq !== opSeq) return;
      const entry = entries[idx];
      const resp = await fetchPublicSteamLibrary(entry.query);
      if (mySeq !== opSeq) return;
      const steamId = resp.steamId || entry.steamId || "";
      const label = entry.customLabel || resp.displayName || entry.fallbackLabel || defaultSteamLabel(steamId || entry.query);
      results[idx] = {
        id: `lm-${idx + 1}`,
        input: entry.raw,
        query: entry.query,
        kind: entry.kind,
        steamId,
        label,
        customLabel: entry.customLabel || "",
        fallbackLabel: entry.fallbackLabel || "",
        appIds: resp.ok ? resp.appIds : [],
        gameCount: resp.ok ? resp.gameCount : 0,
        status: resp.ok ? "ok" : "error",
        errorCode: resp.ok ? "" : resp.errorCode,
        error: resp.ok ? "" : resp.error,
        syncedAt: resp.ok ? resp.syncedAt : new Date().toISOString(),
      };
      state.progressDone += 1;
      emit();
    }
  };
  const nWorkers = Math.min(FETCH_CONCURRENCY, Math.max(1, entries.length));
  await Promise.all(Array.from({ length: nWorkers }, () => worker()));
  return results.filter(Boolean);
}

function deduplicateResolvedMembers(rawMembers) {
  const out = [];
  const bySteamId = new Map();
  for (const m of rawMembers) {
    if (m.steamId) {
      const existing = bySteamId.get(m.steamId);
      if (existing) {
        if (!existing.customLabel && m.customLabel) {
          existing.customLabel = m.customLabel;
          existing.label = m.customLabel;
        }
        if (existing.status !== "ok" && m.status === "ok") {
          existing.appIds = m.appIds;
          existing.gameCount = m.gameCount;
          existing.status = "ok";
          existing.error = "";
          existing.errorCode = "";
          existing.syncedAt = m.syncedAt;
        }
        continue;
      }
      bySteamId.set(m.steamId, m);
    }
    out.push(m);
  }
  return out.map((m, idx) => ({ ...m, id: `lm-${idx + 1}` }));
}

function getEffectiveMembers() {
  hydrateFromStorage();
  const st = defaultSession.getSessionState();
  if (st.mode === "viewing_public_profile") return [];
  const mySteamId = getCurrentUserSteamId();
  const includeMe = shouldIncludeCurrentSessionAsMe();
  const selfEntry = includeMe && mySteamId
    ? state.members.find(m => m.steamId && m.steamId === mySteamId)
    : null;
  const out = [];
  if (includeMe && state.members.length > 0) {
    out.push({
      id: "me",
      label: selfEntry?.customLabel || currentSessionDisplayName(),
      isMe: true,
      steamId: mySteamId,
      query: selfEntry?.query || mySteamId,
      status: "ok",
      error: "",
      errorCode: "",
      gameCount: defaultSession.getActiveOwnedWorkIds().size,
    });
  }
  for (const m of state.members) {
    if (includeMe && mySteamId && m.steamId && m.steamId === mySteamId) {
      // Already represented by `me` (preserve user's own full multi-platform library without double-counting)
      continue;
    }
    out.push({
      id: m.id,
      label: m.label,
      isMe: false,
      steamId: m.steamId,
      query: m.query,
      input: m.input,
      status: m.status,
      error: m.error,
      errorCode: m.errorCode,
      gameCount: m.gameCount,
      syncedAt: m.syncedAt,
    });
  }
  return out;
}

export function hasLocalFamily() {
  hydrateFromStorage();
  return state.members.length > 0;
}

export function getFamilyState() {
  hydrateFromStorage();
  const effectiveMembers = getEffectiveMembers();
  const okCount = state.members.filter(m => m.status === "ok").length;
  const errCount = state.members.filter(m => m.status !== "ok").length;
  return {
    loaded: state.loaded,
    busy: state.busy,
    progressDone: state.progressDone,
    progressTotal: state.progressTotal,
    error: state.error,
    notice: state.notice,
    rawText: state.rawText,
    members: effectiveMembers,
    savedMembers: state.members,
    hasMembers: state.members.length > 0,
    okMemberCount: okCount,
    errorMemberCount: errCount,
    parseErrors: state.parseErrors,
    updatedAt: state.updatedAt,
    seq: state.seq,
  };
}

export function onFamilyChange(fn) {
  if (typeof fn !== "function") return () => {};
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function clearFamilyNotice() {
  if (!state.notice && !state.error) return;
  state.notice = "";
  state.error = "";
  emit();
}

export function loadFamilyGroup() {
  hydrateFromStorage();
  return getFamilyState();
}

function findCachedOkMember(entry) {
  const qLow = entry.query.toLowerCase();
  for (const prev of state.members) {
    if (prev.status !== "ok") continue;
    if (entry.steamId && prev.steamId && prev.steamId === entry.steamId) return prev;
    if (prev.query && prev.query.toLowerCase() === qLow) return prev;
  }
  return null;
}

export async function saveLocalFamilyLines(rawText, { forceRefresh = false } = {}) {
  hydrateFromStorage();
  const text = String(rawText || "");
  const parsed = parseFamilyMemberLines(text);
  state.rawText = text;
  state.parseErrors = parsed.errors;

  if (!parsed.entries.length) {
    state.error = parsed.errors.length
      ? `第 ${parsed.errors[0].lineNo} 行无法识别：${parsed.errors[0].reason}`
      : "请至少输入一位家庭成员（例如「小明：https://steamcommunity.com/id/ming」，一行一个）。";
    state.notice = "";
    emit();
    return getFamilyState();
  }

  // Reuse already-loaded ok libraries when the user only edited member names or added someone new
  const reusedByIdx = new Map();
  const toFetchEntries = [];
  const toFetchIndices = [];
  for (let i = 0; i < parsed.entries.length; i += 1) {
    const entry = parsed.entries[i];
    const cached = !forceRefresh ? findCachedOkMember(entry) : null;
    if (cached) {
      const steamId = cached.steamId || entry.steamId || "";
      const label = entry.customLabel || (cached.customLabel ? entry.fallbackLabel : cached.label) || entry.fallbackLabel || defaultSteamLabel(steamId || entry.query);
      reusedByIdx.set(i, {
        ...cached,
        id: `lm-${i + 1}`,
        input: entry.raw,
        query: entry.query,
        kind: entry.kind,
        steamId,
        label,
        customLabel: entry.customLabel || "",
        fallbackLabel: entry.fallbackLabel || "",
      });
    } else {
      toFetchEntries.push(entry);
      toFetchIndices.push(i);
    }
  }

  const mySeq = ++opSeq;
  if (toFetchEntries.length > 0) {
    state.busy = true;
    state.progressDone = 0;
    state.progressTotal = toFetchEntries.length;
    state.error = "";
    state.notice = "";
    emit();
  }

  try {
    const fetchedList = toFetchEntries.length > 0
      ? await fetchEntriesWithConcurrency(toFetchEntries, mySeq)
      : [];
    if (mySeq !== opSeq) return getFamilyState();

    const merged = new Array(parsed.entries.length);
    for (const [idx, m] of reusedByIdx.entries()) merged[idx] = m;
    for (let k = 0; k < toFetchIndices.length; k += 1) merged[toFetchIndices[k]] = fetchedList[k];

    const deduped = deduplicateResolvedMembers(merged.filter(Boolean));
    state.members = deduped;
    state.updatedAt = new Date().toISOString();
    rebuildAppSets();
    const savedOk = persistLocalState();

    const okCount = deduped.filter(m => m.status === "ok").length;
    const failCount = deduped.length - okCount;
    const parts = [];
    if (toFetchEntries.length === 0 && okCount > 0) {
      parts.push(`已更新 ${okCount} 位成员信息`);
    } else if (okCount > 0) {
      parts.push(`已读取 ${okCount} 位成员的公开 Steam 游戏库`);
    }
    if (failCount > 0) parts.push(`${failCount} 位成员暂未读取成功`);
    if (parsed.errors.length > 0) parts.push(`${parsed.errors.length} 行格式未识别`);
    if (parsed.truncatedCount > 0) parts.push(`超出上限的 ${parsed.truncatedCount} 行已忽略（最多 ${MAX_LOCAL_MEMBERS} 位）`);
    if (!savedOk) parts.push("浏览器存储空间不足，本次记录仅在当前页面生效");

    if (okCount === 0) {
      const firstErr = deduped.find(m => m.status !== "ok");
      state.error = firstErr
        ? `未能读取到任何公开游戏库：「${firstErr.label}」${firstErr.error}。`
        : "未能读取到任何公开游戏库，请检查成员链接或隐私设置。";
      state.notice = "";
    } else {
      state.notice = `${parts.join("，")}。相关信息仅存储于本地。`;
      state.error = "";
    }
    return getFamilyState();
  } finally {
    if (mySeq === opSeq) {
      state.busy = false;
      emit();
    }
  }
}

export async function refreshLocalFamily() {
  hydrateFromStorage();
  if (!state.rawText.trim() && !state.members.length) return getFamilyState();
  const text = state.rawText.trim() || state.members.map(m => m.input || m.query).join("\n");
  return saveLocalFamilyLines(text, { forceRefresh: true });
}

export function clearLocalFamily() {
  opSeq += 1;
  state.busy = false;
  state.progressDone = 0;
  state.progressTotal = 0;
  state.rawText = "";
  state.members = [];
  state.parseErrors = [];
  state.updatedAt = "";
  state.error = "";
  state.notice = "已清空本地家庭组信息。";
  memberAppSets.clear();
  workInfoCache.clear();
  removeStorage(STORAGE_KEY);
  emit();
  return getFamilyState();
}

/**
 * Resolve full family holdings for a catalog work `w`.
 * Combines current active session's own holdings (if signed in / previewing)
 * with all synced local family members. Strictly enforces Steam Family Sharing
 * (category 62, `work.support & 256`) to separate `shareableCopies` from
 * `totalCopies`.
 */
export function getWorkFamilyInfo(w) {
  if (!w) return null;
  hydrateFromStorage();
  if (!state.members.length) return null;
  const st = defaultSession.getSessionState();
  if (st.mode === "viewing_public_profile") return null;

  const cached = workInfoCache.get(w.id);
  if (cached !== undefined) return cached;

  const catalogSteamShareable = Boolean((w.support || 0) & STEAM_FAMILY_BIT);
  const effectiveMembers = getEffectiveMembers();
  const mySteamId = getCurrentUserSteamId();
  const includeMe = shouldIncludeCurrentSessionAsMe();

  const allOwners = new Set();
  const shareableOwners = new Set();
  const shareModes = new Set();
  const modesByMember = new Map();
  const memberMeta = new Map();

  for (let i = 0; i < effectiveMembers.length; i += 1) {
    memberMeta.set(effectiveMembers[i].id, { ...effectiveMembers[i], order: i });
  }

  const addMode = (mid, mode) => {
    if (!modesByMember.has(mid)) modesByMember.set(mid, new Set());
    if (mode && SHAREABLE_MODES.has(mode)) {
      modesByMember.get(mid).add(mode);
      shareModes.add(mode);
    }
  };

  // 1. Current user's own holdings (Steam + Switch virtual card / cartridge + GOG DRM-free)
  if (includeMe && Array.isArray(w.ownVers) && w.ownVers.length > 0) {
    allOwners.add("me");
    for (const v of w.ownVers) {
      const store = v[0];
      const sm = v[2];
      if (store === "steam") {
        if (sm === "steam_family" || catalogSteamShareable) {
          shareableOwners.add("me");
          addMode("me", "steam_family");
        }
      } else if (sm && SHAREABLE_MODES.has(sm)) {
        shareableOwners.add("me");
        addMode("me", sm);
      } else if (store === "nintendo_eshop") {
        shareableOwners.add("me");
        addMode("me", "switch_virtual_card");
      } else if (store === "gog") {
        shareableOwners.add("me");
        addMode("me", "gog_drm_free");
      }
    }
  }

  // 2. Local family members matched via w.stAll Steam AppIDs
  const stAll = Array.isArray(w.stAll) ? w.stAll : [];
  if (stAll.length > 0) {
    for (const m of state.members) {
      if (m.status !== "ok") continue;
      if (includeMe && mySteamId && m.steamId && m.steamId === mySteamId) continue;
      const appSet = memberAppSets.get(m.id);
      if (!appSet || appSet.size === 0) continue;
      let ownsSteam = false;
      for (let i = 0; i < stAll.length; i += 1) {
        const aidStr = String(stAll[i]?.[0] ?? "");
        if (aidStr && appSet.has(aidStr)) {
          ownsSteam = true;
          break;
        }
      }
      if (!ownsSteam) continue;
      allOwners.add(m.id);
      if (catalogSteamShareable) {
        shareableOwners.add(m.id);
        addMode(m.id, "steam_family");
      }
    }
  }

  if (allOwners.size === 0) {
    workInfoCache.set(w.id, null);
    return null;
  }

  const ownerList = [...allOwners]
    .map(mid => {
      const meta = memberMeta.get(mid);
      return {
        id: mid,
        name: meta?.label || (mid === "me" ? "我" : "成员"),
        isMe: mid === "me",
        order: meta ? meta.order : 999,
        shareable: shareableOwners.has(mid),
        modes: [...(modesByMember.get(mid) || [])],
      };
    })
    .sort((a, b) => Number(b.isMe) - Number(a.isMe) || a.order - b.order);

  const otherOwners = ownerList.filter(o => !o.isMe);
  const otherShareableOwners = otherOwners.filter(o => o.shareable);

  const info = {
    totalCopies: allOwners.size,
    shareableCopies: shareableOwners.size,
    otherTotalCopies: otherOwners.length,
    otherShareableCopies: otherShareableOwners.length,
    nonShareableOnly: shareableOwners.size === 0,
    ownerIds: allOwners,
    shareableOwnerIds: shareableOwners,
    owners: ownerList,
    otherOwners,
    otherShareableOwners,
    shareModes: [...shareModes],
    hasRecent: false,
    latestAddedAt: 0,
  };
  workInfoCache.set(w.id, info);
  return info;
}

/**
 * Cross-site indicator guard: returns borrowable family info ONLY when a local
 * family list is saved, user does NOT own the work, and >= 1 OTHER member holds
 * a genuinely shareable copy (Cat-62 verified).
 */
export function getShareableFamilyInfoForWork(w) {
  if (!w) return null;
  hydrateFromStorage();
  if (!state.members.length) return null;
  if (defaultSession.getSessionState().mode === "viewing_public_profile") return null;
  if (w.ownVers?.length > 0 || defaultSession.getActiveOwnedWorkIds().has(w.id)) return null;
  const info = getWorkFamilyInfo(w);
  if (!info || info.otherShareableCopies < 1) return null;
  return {
    copies: info.otherShareableCopies,
    owners: info.otherShareableOwners,
    shareModes: info.shareModes,
  };
}

export function buildFamilyCatalogIndex(works) {
  const map = new Map();
  hydrateFromStorage();
  if (!state.members.length || !Array.isArray(works)) return map;
  if (defaultSession.getSessionState().mode === "viewing_public_profile") return map;
  for (let i = 0; i < works.length; i += 1) {
    const w = works[i];
    if (!w) continue;
    const info = getWorkFamilyInfo(w);
    if (info) map.set(w.id, info);
  }
  return map;
}

export function formatShareModeLabel(mode) {
  return MODE_LABELS[mode] || mode;
}

export function renderFamilyPill(shareInfo, { inline = false, hero = false } = {}) {
  if (!shareInfo || shareInfo.copies < 1) return "";
  const names = shareInfo.owners.map(o => o.name).slice(0, 4).join("、");
  const extra = shareInfo.owners.length > 4 ? ` 等 ${shareInfo.owners.length} 人` : "";
  const tip = `家庭组可借玩：${names}${extra}`;
  const cls = [
    "badge-family",
    shareInfo.copies >= 2 ? "is-multi" : "",
    inline ? "is-inline" : "",
    hero ? "is-hero" : "",
  ].filter(Boolean).join(" ");
  return `<span class="${cls}" title="${esc(tip)}">家庭组 ×${shareInfo.copies} 份</span>`;
}

export function renderWorkHeroFamilyBadge(w) {
  const info = getShareableFamilyInfoForWork(w);
  if (!info) return "";
  return renderFamilyPill(info, { hero: true });
}

export function renderWorkInfoboxFamily(w) {
  if (!w) return "";
  hydrateFromStorage();
  if (!state.members.length) return "";
  if (defaultSession.getSessionState().mode === "viewing_public_profile") return "";
  if (w.ownVers?.length > 0 || defaultSession.getActiveOwnedWorkIds().has(w.id)) return "";
  const info = getWorkFamilyInfo(w);
  if (!info || info.otherTotalCopies < 1) return "";

  if (info.otherShareableCopies >= 1) {
    const holders = info.otherShareableOwners
      .map(o => {
        const modeTxt = o.modes.map(formatShareModeLabel).join(" / ");
        return modeTxt ? `${esc(o.name)} <small>(${esc(modeTxt)})</small>` : esc(o.name);
      })
      .join("<br>");
    const copyTxt = info.otherShareableCopies >= 2
      ? `×${info.otherShareableCopies} 份 · 可同时游玩`
      : "×1 份";
    return `<section class="infobox-family">
      <h3>家庭组共享</h3>
      <dl>
        <dt>可借份数</dt><dd>${esc(copyTxt)}</dd>
        <dt>持有成员</dt><dd>${holders}</dd>
      </dl>
      <a class="infobox-family-link" href="#collection?mode=family">打开家庭组共享库 →</a>
    </section>`;
  }

  const holders = info.otherOwners.map(o => esc(o.name)).join("、");
  return `<section class="infobox-family is-nonshareable">
    <h3>家庭组</h3>
    <dl>
      <dt>共享状态</dt><dd>组员持有 · 不支持家庭共享</dd>
      <dt>持有成员</dt><dd>${holders}</dd>
    </dl>
  </section>`;
}

// Recompute cached family work lookups whenever session ownership changes
onSessionChange(() => {
  workInfoCache.clear();
  if (state.members.length > 0) emit();
});
