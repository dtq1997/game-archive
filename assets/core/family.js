/**
 * Universal Family Group & Shared Library state store for Ludex.
 *
 * Strictly authenticated: zero network calls in guest, Steam preview, or
 * public profile modes. Separates `shareableCopies` from `totalCopies` using
 * dual-layer Steam Family Sharing (category 62) truth: Worker D1 cache first,
 * catalog static bit 8 (`work.support & 256`) fallback.
 */

import {
  defaultSession,
  isOwner,
  onSessionChange,
  parseSteamIdentifier,
} from "./session.js";
import { esc, SHARE_LABELS } from "./format.js";

const STEAM_FAMILY_BIT = 256; // work.support bit 8 from export_site_data.py
const INVITE_CODE_RE = /^[A-Z2-9]{6,16}$/;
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

const listeners = new Set();

const state = {
  loaded: false,
  loading: false,
  busy: false,
  error: "",
  notice: "",
  groups: [],
  activeGroupId: null,
  gamesBySteam: {},
  gamesByWork: {},
  recentGames: [],
  summary: { total_steam: 0, total_non_steam_works: 0, recent_count: 0 },
  seq: 0,
  lastFetchedAt: 0,
};

let memberById = new Map();
let workInfoCache = new Map();
let inFlightLoad = null;
let authGeneration = 0;

function activeGroup() {
  if (!state.groups.length) return null;
  return state.groups.find(g => g.id === state.activeGroupId) || state.groups[0] || null;
}

function rebuildMemberLookup() {
  memberById = new Map();
  const g = activeGroup();
  if (!g?.members) return;
  for (let i = 0; i < g.members.length; i += 1) {
    const m = g.members[i];
    memberById.set(m.id, { ...m, order: i });
  }
}

function emit() {
  state.seq += 1;
  workInfoCache.clear();
  const snap = getFamilyState();
  for (const fn of listeners) {
    try { fn(snap); } catch { /* isolate subscriber errors */ }
  }
}

function resetState({ notify = true } = {}) {
  inFlightLoad = null;
  const hadData = state.loaded || state.groups.length > 0 || state.error || state.notice;
  state.loaded = false;
  state.loading = false;
  state.busy = false;
  state.error = "";
  state.notice = "";
  state.groups = [];
  state.activeGroupId = null;
  state.gamesBySteam = {};
  state.gamesByWork = {};
  state.recentGames = [];
  state.summary = { total_steam: 0, total_non_steam_works: 0, recent_count: 0 };
  state.lastFetchedAt = 0;
  memberById.clear();
  workInfoCache.clear();
  if (notify && hadData) emit();
}

function applyPayload(data) {
  state.groups = Array.isArray(data?.groups) ? data.groups : [];
  state.activeGroupId = data?.active_group_id || state.groups[0]?.id || null;
  state.gamesBySteam = data?.games_by_steam && typeof data.games_by_steam === "object" ? data.games_by_steam : {};
  state.gamesByWork = data?.games_by_work && typeof data.games_by_work === "object" ? data.games_by_work : {};
  state.recentGames = Array.isArray(data?.recent_games) ? data.recent_games : [];
  state.summary = data?.summary || { total_steam: 0, total_non_steam_works: 0, recent_count: 0 };
  state.loaded = true;
  state.lastFetchedAt = Date.now();
  rebuildMemberLookup();
}

function isAuthed() {
  const st = defaultSession.getSessionState();
  return st.mode === "authenticated" && Boolean(defaultSession.getAuthToken());
}

function mapFamilyError(code, fallbackMsg, retryAfter = 0) {
  switch (code) {
    case "invalid_group_name": return "请输入 1 至 60 字的家庭组名称.";
    case "invalid_invite_code": return "邀请码无效或已重置, 请向创建者获取新链接.";
    case "group_not_found": return "未找到该家庭组, 可能已被解散或无权访问.";
    case "group_full": return "该家庭组成员人数已达上限 (最多 8 人).";
    case "max_groups_reached": return "已达到可加入或创建的家庭组数量上限.";
    case "member_already_exists": return "该 Steam 账号已在当前家庭组中.";
    case "creator_required": return "仅家庭组创建者可执行此操作.";
    case "creator_must_dissolve": return "创建者不能直接退出, 如需结束请解散家庭组.";
    case "invalid_id": return "请输入有效的 17 位 Steam ID 或 Steam 个人主页链接.";
    case "private_library": return "对方 Steam 游戏详情未设为公开, 暂时无法读取.";
    case "vanity_not_found": return "未找到对应的 Steam 主页, 请检查链接或 17 位 Steam ID.";
    case "sync_cooldown":
    case "rate_limited":
      return retryAfter > 0 ? `操作过于频繁, 请在 ${retryAfter} 秒后重试.` : "操作过于频繁, 请稍后重试.";
    case "owner_role_required": return "当前账号无权修改此项设置.";
    default: return fallbackMsg || "操作未能完成, 请稍后重试.";
  }
}

async function familyFetch(endpoint, { method = "GET", body = null } = {}) {
  if (!isAuthed()) {
    throw new Error("请先登录后再操作.");
  }
  const apiBase = defaultSession.getApiBase();
  const fetchImpl = defaultSession.getFetchImpl();
  const timeoutMs = defaultSession.getTimeoutMs();
  const token = defaultSession.getAuthToken();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(timeoutMs, 20_000));
  const headers = { Accept: "application/json", Authorization: `Bearer ${token}` };
  if (body !== null) headers["Content-Type"] = "application/json";
  try {
    const res = await fetchImpl(`${apiBase}${endpoint}`, {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined,
      credentials: "omit",
      signal: controller.signal,
    });
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    if (!res.ok || data?.ok === false) {
      const retry = Number(data?.retry_after_sec || res.headers?.get?.("retry-after") || 0) || 0;
      const err = new Error(mapFamilyError(data?.error, data?.message, retry));
      err.code = data?.error || `HTTP_${res.status}`;
      err.status = res.status;
      err.retryAfterSec = retry;
      throw err;
    }
    return data || { ok: true };
  } catch (err) {
    if (controller.signal.aborted || err?.name === "AbortError") {
      throw new Error("连接超时, 请稍后重试.");
    }
    if (err instanceof TypeError) {
      throw new Error("网络连接失败, 请检查网络后重试.");
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export function extractInviteCode(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  let cand = s;
  const joinMatch = /[?&#]join=([A-Za-z0-9_-]{6,24})/i.exec(s);
  if (joinMatch) cand = joinMatch[1];
  const norm = cand.toUpperCase().replace(/[\s-]+/g, "");
  return INVITE_CODE_RE.test(norm) ? norm : "";
}

export function getFamilyState() {
  const g = activeGroup();
  return {
    loaded: state.loaded,
    loading: state.loading,
    busy: state.busy,
    error: state.error,
    notice: state.notice,
    groups: state.groups,
    group: g,
    activeGroupId: g?.id || null,
    myMemberId: g?.my_member_id || null,
    recentGames: state.recentGames,
    summary: state.summary,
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

export async function loadFamilyGroup({ force = false, groupId = null } = {}) {
  if (!isAuthed()) {
    resetState({ notify: false });
    return getFamilyState();
  }
  const targetGid = groupId || state.activeGroupId;
  if (!force && state.loaded && (!groupId || groupId === state.activeGroupId)) {
    return getFamilyState();
  }
  if (inFlightLoad && !force && !groupId) return inFlightLoad;
  const gen = authGeneration;
  state.loading = true;
  state.error = "";
  const qs = targetGid ? `?group_id=${encodeURIComponent(targetGid)}` : "";
  const task = (async () => {
    try {
      const data = await familyFetch(`/v1/me/family${qs}`);
      if (gen !== authGeneration || !isAuthed()) return getFamilyState();
      applyPayload(data);
      return getFamilyState();
    } catch (err) {
      if (gen !== authGeneration) return getFamilyState();
      if (err?.status === 404 && targetGid) {
        state.activeGroupId = null;
        try {
          const fallback = await familyFetch("/v1/me/family");
          if (gen === authGeneration && isAuthed()) applyPayload(fallback);
          return getFamilyState();
        } catch { /* fall through */ }
      }
      state.error = err?.message || "家庭组数据加载失败, 请稍后重试.";
      return getFamilyState();
    } finally {
      if (gen === authGeneration) {
        state.loading = false;
        inFlightLoad = null;
        emit();
      }
    }
  })();
  inFlightLoad = task;
  return task;
}

async function runMutation(fn) {
  if (!isAuthed()) throw new Error("请先登录后再操作.");
  const gen = authGeneration;
  state.busy = true;
  state.error = "";
  state.notice = "";
  emit();
  try {
    const out = await fn(gen);
    return out;
  } catch (err) {
    if (gen === authGeneration) state.error = err?.message || "操作失败, 请稍后重试.";
    throw err;
  } finally {
    if (gen === authGeneration) {
      state.busy = false;
      emit();
    }
  }
}

export async function selectFamilyGroup(groupId) {
  if (!groupId || groupId === state.activeGroupId) return getFamilyState();
  state.activeGroupId = groupId;
  return loadFamilyGroup({ force: true, groupId });
}

export async function createFamilyGroup(rawName) {
  const name = String(rawName || "").trim();
  if (!name) throw new Error("请输入家庭组名称.");
  return runMutation(async gen => {
    const res = await familyFetch("/v1/me/family", { method: "POST", body: { name } });
    if (gen !== authGeneration) return getFamilyState();
    const gid = res.group?.id || null;
    if (gid) {
      state.activeGroupId = gid;
      try { await familyFetch(`/v1/me/family/${encodeURIComponent(gid)}/sync`, { method: "POST", body: {} }); } catch { /* non-fatal initial sync */ }
    }
    const fresh = await familyFetch(gid ? `/v1/me/family?group_id=${encodeURIComponent(gid)}` : "/v1/me/family");
    if (gen === authGeneration) {
      applyPayload(fresh);
      state.notice = "家庭组已创建, 并已同步你的游戏库.";
    }
    return getFamilyState();
  });
}

export async function joinFamilyGroup(rawCodeOrUrl) {
  const code = extractInviteCode(rawCodeOrUrl);
  if (!code) throw new Error("请输入有效的邀请码或邀请链接.");
  return runMutation(async gen => {
    const res = await familyFetch("/v1/me/family/join", { method: "POST", body: { invite_code: code } });
    if (gen !== authGeneration) return getFamilyState();
    const gid = res.group_id || null;
    if (gid) {
      state.activeGroupId = gid;
      if (!res.already_member) {
        try { await familyFetch(`/v1/me/family/${encodeURIComponent(gid)}/sync`, { method: "POST", body: {} }); } catch { /* ignore cooldown */ }
      }
    }
    const fresh = await familyFetch(gid ? `/v1/me/family?group_id=${encodeURIComponent(gid)}` : "/v1/me/family");
    if (gen === authGeneration) {
      applyPayload(fresh);
      state.notice = res.already_member ? "你已在该家庭组中." : "已加入家庭组.";
    }
    return getFamilyState();
  });
}

export async function refreshFamilyGroup() {
  const g = activeGroup();
  if (!g) throw new Error("当前未加入任何家庭组.");
  return runMutation(async gen => {
    const prevTotal = Object.keys(state.gamesBySteam).length + Object.keys(state.gamesByWork).length;
    await familyFetch(`/v1/me/family/${encodeURIComponent(g.id)}/sync`, { method: "POST", body: {} });
    if (gen !== authGeneration) return getFamilyState();
    const fresh = await familyFetch(`/v1/me/family?group_id=${encodeURIComponent(g.id)}`);
    if (gen === authGeneration) {
      applyPayload(fresh);
      const nextTotal = Object.keys(state.gamesBySteam).length + Object.keys(state.gamesByWork).length;
      const diff = Math.max(0, nextTotal - prevTotal);
      state.notice = diff > 0 ? `已刷新全组游戏库, 新增 ${diff} 项.` : "已刷新全组游戏库.";
    }
    return getFamilyState();
  });
}

export async function addFamilyMember(rawSteamInput, displayName = "") {
  const g = activeGroup();
  if (!g) throw new Error("当前未加入任何家庭组.");
  const cleaned = parseSteamIdentifier(rawSteamInput);
  if (!cleaned) throw new Error("请输入有效的 17 位 Steam ID 或 Steam 个人主页链接.");
  return runMutation(async gen => {
    const body = { id: rawSteamInput.trim() };
    if (displayName.trim()) body.display_name = displayName.trim();
    const res = await familyFetch(`/v1/me/family/${encodeURIComponent(g.id)}/members`, {
      method: "POST",
      body,
    });
    if (gen !== authGeneration) return getFamilyState();
    const fresh = await familyFetch(`/v1/me/family?group_id=${encodeURIComponent(g.id)}`);
    if (gen === authGeneration) {
      applyPayload(fresh);
      const nm = res.member?.display_name || "新成员";
      state.notice = `已添加成员「${nm}」, 读取到 ${res.added_games ?? 0} 款 Steam 作品.`;
    }
    return getFamilyState();
  });
}

export async function removeFamilyMember(memberId) {
  const g = activeGroup();
  if (!g || !memberId) throw new Error("无法识别目标成员.");
  return runMutation(async gen => {
    await familyFetch(`/v1/me/family/${encodeURIComponent(g.id)}/members/${encodeURIComponent(memberId)}`, {
      method: "DELETE",
    });
    if (gen !== authGeneration) return getFamilyState();
    const fresh = await familyFetch(`/v1/me/family?group_id=${encodeURIComponent(g.id)}`);
    if (gen === authGeneration) {
      applyPayload(fresh);
      state.notice = "已移除该成员.";
    }
    return getFamilyState();
  });
}

export async function resetFamilyInviteCode() {
  const g = activeGroup();
  if (!g) throw new Error("当前未加入任何家庭组.");
  return runMutation(async gen => {
    await familyFetch(`/v1/me/family/${encodeURIComponent(g.id)}`, {
      method: "PATCH",
      body: { reset_invite_code: true },
    });
    if (gen !== authGeneration) return getFamilyState();
    const fresh = await familyFetch(`/v1/me/family?group_id=${encodeURIComponent(g.id)}`);
    if (gen === authGeneration) {
      applyPayload(fresh);
      state.notice = "邀请链接已重置, 旧链接已失效.";
    }
    return getFamilyState();
  });
}

export async function updateFamilySettings({ name, include_owner_vault } = {}) {
  const g = activeGroup();
  if (!g) throw new Error("当前未加入任何家庭组.");
  const body = {};
  if (name !== undefined) body.name = String(name).trim();
  if (include_owner_vault !== undefined && isOwner()) body.include_owner_vault = Boolean(include_owner_vault);
  return runMutation(async gen => {
    await familyFetch(`/v1/me/family/${encodeURIComponent(g.id)}`, { method: "PATCH", body });
    if (gen !== authGeneration) return getFamilyState();
    const fresh = await familyFetch(`/v1/me/family?group_id=${encodeURIComponent(g.id)}`);
    if (gen === authGeneration) {
      applyPayload(fresh);
      state.notice = include_owner_vault !== undefined
        ? (include_owner_vault ? "已将多平台收藏纳入当前家庭组共享库." : "已关闭多平台库共享.")
        : "家庭组设置已保存.";
    }
    return getFamilyState();
  });
}

export async function leaveFamilyGroup() {
  const g = activeGroup();
  if (!g) throw new Error("当前未加入任何家庭组.");
  return runMutation(async gen => {
    await familyFetch(`/v1/me/family/${encodeURIComponent(g.id)}/members/me`, { method: "DELETE" });
    if (gen !== authGeneration) return getFamilyState();
    state.activeGroupId = null;
    const fresh = await familyFetch("/v1/me/family");
    if (gen === authGeneration) {
      applyPayload(fresh);
      state.notice = "已退出该家庭组.";
    }
    return getFamilyState();
  });
}

export async function dissolveFamilyGroup() {
  const g = activeGroup();
  if (!g) throw new Error("当前未加入任何家庭组.");
  return runMutation(async gen => {
    await familyFetch(`/v1/me/family/${encodeURIComponent(g.id)}`, { method: "DELETE" });
    if (gen !== authGeneration) return getFamilyState();
    state.activeGroupId = null;
    const fresh = await familyFetch("/v1/me/family");
    if (gen === authGeneration) {
      applyPayload(fresh);
      state.notice = "家庭组已解散.";
    }
    return getFamilyState();
  });
}

/**
 * Resolve full family holdings for a catalog work `w`.
 * Enforces strict Steam Family Sharing (cat 62) separation between
 * `shareableCopies` and `totalCopies`.
 */
export function getWorkFamilyInfo(w) {
  if (!w || !isAuthed()) return null;
  const g = activeGroup();
  if (!g) return null;
  const cached = workInfoCache.get(w.id);
  if (cached !== undefined) return cached;

  const myMemberId = g.my_member_id || "";
  const catalogSteamShareable = Boolean((w.support || 0) & STEAM_FAMILY_BIT);
  const allOwners = new Set();
  const shareableOwners = new Set();
  const shareModes = new Set();
  const modesByMember = new Map();
  let hasRecent = false;
  let latestAddedAt = 0;

  const addMemberMode = (mid, mode) => {
    if (!modesByMember.has(mid)) modesByMember.set(mid, new Set());
    if (mode && SHAREABLE_MODES.has(mode)) modesByMember.get(mid).add(mode);
  };

  // 1. Steam holdings matched through work.stAll AppIDs
  const stAll = Array.isArray(w.stAll) ? w.stAll : [];
  for (let i = 0; i < stAll.length; i += 1) {
    const aidStr = String(stAll[i]?.[0] ?? "");
    if (!/^\d+$/.test(aidStr)) continue;
    const slot = state.gamesBySteam[aidStr];
    if (!slot) continue;
    const isSteamShareable = slot.steam_shareable === false
      ? false
      : slot.steam_shareable === true
        ? true
        : catalogSteamShareable;
    const slotOwners = Array.isArray(slot.owners) ? slot.owners : [];
    for (const mid of slotOwners) {
      allOwners.add(mid);
      if (isSteamShareable) {
        shareableOwners.add(mid);
        shareModes.add("steam_family");
        addMemberMode(mid, "steam_family");
      }
    }
    if (slot.is_recent) {
      hasRecent = true;
      if (Number(slot.latest_added_at || 0) > latestAddedAt) latestAddedAt = Number(slot.latest_added_at);
    }
  }

  // 2. Non-Steam holdings matched directly by work_id
  const wSlot = state.gamesByWork[w.id];
  if (wSlot) {
    const wOwners = Array.isArray(wSlot.owners) ? wSlot.owners : [];
    const wShareOwners = new Set(Array.isArray(wSlot.shareable_owners) ? wSlot.shareable_owners : []);
    const wModes = Array.isArray(wSlot.share_modes) ? wSlot.share_modes.filter(m => SHAREABLE_MODES.has(m)) : [];
    for (const mid of wOwners) {
      allOwners.add(mid);
      if (wShareOwners.has(mid)) {
        shareableOwners.add(mid);
        for (const m of wModes) {
          shareModes.add(m);
          addMemberMode(mid, m);
        }
      }
    }
    if (wSlot.is_recent) {
      hasRecent = true;
      if (Number(wSlot.latest_added_at || 0) > latestAddedAt) latestAddedAt = Number(wSlot.latest_added_at);
    }
  }

  if (allOwners.size === 0) {
    workInfoCache.set(w.id, null);
    return null;
  }

  const ownerList = [...allOwners]
    .map(mid => {
      const m = memberById.get(mid);
      return {
        id: mid,
        name: m?.display_name || "成员",
        isMe: Boolean(m?.is_me || mid === myMemberId),
        order: m ? m.order : 999,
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
    hasRecent,
    latestAddedAt,
  };
  workInfoCache.set(w.id, info);
  return info;
}

/**
 * Cross-site indicator guard: returns borrowable family info ONLY when
 * authenticated, in a group, user does NOT own the work, and >= 1 OTHER member
 * holds a genuinely shareable copy.
 */
export function getShareableFamilyInfoForWork(w) {
  if (!w || !isAuthed()) return null;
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
  if (!isAuthed() || !activeGroup() || !Array.isArray(works)) return map;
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
  if (!w || !isAuthed() || !activeGroup()) return "";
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

  // Honest non-shareable note when peer owns e.g. RDR2 / GTA V / PS5-only
  const holders = info.otherOwners.map(o => esc(o.name)).join("、");
  return `<section class="infobox-family is-nonshareable">
    <h3>家庭组</h3>
    <dl>
      <dt>共享状态</dt><dd>组员持有 · 不支持家庭共享</dd>
      <dt>持有成员</dt><dd>${holders}</dd>
    </dl>
  </section>`;
}

// Keep family store synchronized with session auth lifecycle
onSessionChange(st => {
  if (st.mode !== "authenticated") {
    authGeneration += 1;
    resetState({ notify: true });
    return;
  }
  if (!state.loaded && !state.loading) {
    void loadFamilyGroup();
  }
});
