/**
 * Editorial multi-user UI components for Ludex (游典):
 *   - Topbar account trigger & dropdown menu
 *   - Login & 3-second public Steam ID preview dialog (zero curator data leak)
 *   - Authenticated import/export (Playnite / Deku Deals / CSV / JSON + offline
 *     Nintendo Switch local export guide) & public collection settings dialog
 *   - Public collection / Steam preview top banner & #collection guest welcome
 *   - Work detail quick platform (incl. Switch virtual game card & physical
 *     cartridge) & play-state bar
 *
 * Strictly Mainland zh-Hans, zero backend jargon, zero English modal kickers.
 */

import { MAX_IMPORT_ITEMS, defaultSession } from "../core/session.js";
import { normalizeStoreKey, VALID_PLAY_STATES } from "../core/overlay.js";
import { ALL_WORKS } from "../core/data.js";
import { esc, fmtNum, normSearch } from "../core/format.js";

export const PLAY_STATE_META = [
  ["wishlist", "想玩"],
  ["playing", "在玩"],
  ["completed", "已通关"],
  ["dropped", "搁置"],
];
export const PLAY_STATE_LABEL = Object.fromEntries(PLAY_STATE_META);

export const QUICK_PLATFORMS = [
  { id: "steam", store: "steam", label: "Steam", shareMode: null, extPrefix: "" },
  { id: "switch_vcard", store: "nintendo_eshop", label: "Switch 数字版 · 虚拟游戏卡", shareMode: "switch_virtual_card", extPrefix: "" },
  { id: "switch_cart", store: "physical", label: "Switch 实体卡带", shareMode: "switch_cartridge", extPrefix: "switch_cart:" },
  { id: "playstation_store", store: "playstation_store", label: "PlayStation", shareMode: null, extPrefix: "" },
  { id: "xbox_store", store: "xbox_store", label: "Xbox", shareMode: null, extPrefix: "" },
  { id: "gog", store: "gog", label: "GOG", shareMode: null, extPrefix: "" },
  { id: "epic", store: "epic", label: "Epic", shareMode: null, extPrefix: "" },
  { id: "physical", store: "physical", label: "其他实体版", shareMode: null, extPrefix: "" },
];

const PLAYNITE_PLUGIN_MAP = {
  "cb91dfc9-b977-43bf-8e70-55f46e410fab": "steam",
  "aebe8b7c-6dc3-4a66-af31-e7375c6b5e9e": "gog",
  "00000002-dbd1-46c6-b5d0-b1ba559d10e4": "epic",
  "85dd7072-2f20-4e76-a007-41035e390724": "ea_app",
  "c2f038e5-8b92-4877-91f1-da9094155fc5": "ubisoft_store",
  "e4ac81cb-1b1a-4ec9-8639-9a9633989a71": "playstation_store",
  "7e4fbb5e-2ae3-48d4-8ba0-6b30e7a4e287": "xbox_store",
  "00000001-ebe8-4996-9672-4d3085751142": "itch",
};

const PLAYNITE_STATUS_MAP = {
  playing: "playing", "in progress": "playing", "currently playing": "playing",
  completed: "completed", beaten: "completed", "completed main story": "completed",
  "plan to play": "wishlist", wishlist: "wishlist", "want to play": "wishlist",
  "not played": "", owned: "",
  abandoned: "dropped", "on hold": "dropped", dropped: "dropped",
};

const resolveState = x => (!x ? defaultSession.getSessionState() : typeof x.getSessionState === "function" ? x.getSessionState() : x);
const resolveSession = x => (x && typeof x.getSessionState === "function" ? x : defaultSession);

function mapPlayState(raw) {
  const key = String(raw || "").trim().toLowerCase();
  if (VALID_PLAY_STATES.has(key)) return key;
  if (Object.hasOwn(PLAYNITE_STATUS_MAP, key)) return PLAYNITE_STATUS_MAP[key] || null;
  if (key === "想玩") return "wishlist";
  if (key === "在玩") return "playing";
  if (key === "已通关" || key === "通关") return "completed";
  if (key === "搁置" || key === "弃坑") return "dropped";
  return null;
}

function buildTitleIndex() {
  const map = new Map();
  for (let i = 0; i < ALL_WORKS.length; i += 1) {
    const w = ALL_WORKS[i];
    if (!w) continue;
    for (const rawName of [w.title, w.subtitle]) {
      const k = normSearch(rawName);
      if (k && !map.has(k)) map.set(k, w.id);
    }
  }
  return map;
}

function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;
  const src = String(text || "").replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i += 1; }
      else if (ch === '"') inQuotes = false;
      else cell += ch;
      continue;
    }
    if (ch === '"') inQuotes = true;
    else if (ch === ",") { row.push(cell.trim()); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i += 1;
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

function inferSwitchMedia(storeRaw, formatRaw) {
  const st = normalizeStoreKey(storeRaw);
  const fmt = String(formatRaw || "").trim().toLowerCase();
  if (st === "nintendo_eshop") {
    if (fmt.includes("physical") || fmt.includes("实体") || fmt.includes("卡带") || fmt.includes("cartridge")) {
      return { store: "physical", share_mode: "switch_cartridge", extPrefix: "switch_cart:" };
    }
    return { store: "nintendo_eshop", share_mode: "switch_virtual_card", extPrefix: "" };
  }
  return { store: st, share_mode: null, extPrefix: "" };
}

function normalizePlayniteItem(obj) {
  const pluginKey = String(obj.PluginId || "").toLowerCase();
  const sourceName = typeof obj.Source === "string" ? obj.Source : (obj.Source?.Name || "");
  const platName = Array.isArray(obj.Platforms) && obj.Platforms.length
    ? (typeof obj.Platforms[0] === "string" ? obj.Platforms[0] : obj.Platforms[0]?.Name || "")
    : "";
  const statusName = typeof obj.CompletionStatus === "string" ? obj.CompletionStatus : (obj.CompletionStatus?.Name || "");
  const userScore = obj.UserScore != null && Number.isFinite(Number(obj.UserScore))
    ? Math.max(1, Math.min(10, Math.round(Number(obj.UserScore) / 10)))
    : null;
  const store = PLAYNITE_PLUGIN_MAP[pluginKey] || normalizeStoreKey(sourceName || platName || "other");
  return {
    store,
    ext_id: String(obj.GameId ?? "").trim(),
    work_id: "",
    title: String(obj.Name || "").trim(),
    share_mode: store === "nintendo_eshop" ? "switch_virtual_card" : null,
    play_state: mapPlayState(statusName),
    rating_10: userScore,
    note_short: typeof obj.Notes === "string" ? obj.Notes.trim().slice(0, 280) : "",
    status: "owned",
  };
}

function parseJsonImport(parsed) {
  const items = [];
  if (Array.isArray(parsed)) {
    for (const row of parsed) {
      if (typeof row === "number" || (typeof row === "string" && /^\d+$/.test(row.trim()))) {
        items.push({ store: "steam", ext_id: String(row).trim(), work_id: "", title: "", status: "owned" });
      } else if (row && typeof row === "object") {
        if ("PluginId" in row || "GameId" in row || ("Name" in row && !("title" in row))) {
          items.push(normalizePlayniteItem(row));
        } else {
          const media = inferSwitchMedia(row.store || row.platform || "other", row.format || row.media || "");
          items.push({
            store: media.store,
            ext_id: String(row.ext_id ?? row.appid ?? "").trim(),
            work_id: String(row.work_id ?? row.id ?? "").trim(),
            title: String(row.title ?? row.name ?? "").trim(),
            share_mode: row.share_mode || media.share_mode,
            extPrefix: media.extPrefix,
            play_state: mapPlayState(row.play_state ?? row.status),
            rating_10: row.rating_10 != null ? Number(row.rating_10) : null,
            note_short: String(row.note_short ?? row.note ?? "").trim().slice(0, 280),
            status: "owned",
          });
        }
      }
    }
    return { format: "json", items, warnings: [] };
  }
  if (!parsed || typeof parsed !== "object") throw new Error("JSON 内容格式无法识别.");
  for (const aid of parsed.owned_steam || []) {
    const n = Number(Array.isArray(aid) ? aid[0] : aid);
    if (Number.isFinite(n) && n > 0) items.push({ store: "steam", ext_id: String(n), work_id: "", title: "", status: "owned" });
  }
  for (const ms of parsed.owned_ms || []) {
    if (Array.isArray(ms) && ms.length >= 2) {
      items.push({ store: normalizeStoreKey(ms[0]), ext_id: String(ms[1]), work_id: "", title: "", status: "owned" });
    } else if (ms && typeof ms === "object") {
      items.push({ store: normalizeStoreKey(ms.store), ext_id: String(ms.ext_id || ""), work_id: String(ms.work_id || ""), title: "", share_mode: ms.share_mode || null, status: "owned" });
    }
  }
  if (Array.isArray(parsed.manual_works)) {
    for (const mw of parsed.manual_works) {
      if (mw && mw.work_id) items.push({ store: normalizeStoreKey(mw.store), ext_id: String(mw.ext_id || ""), work_id: String(mw.work_id), share_mode: mw.share_mode || null, title: "", status: "manual_owned" });
    }
  } else {
    for (const [wid, stores] of Object.entries(parsed.manual_works || {})) {
      for (const st of Array.isArray(stores) ? stores : [stores]) {
        items.push({ store: normalizeStoreKey(st), ext_id: "", work_id: wid, title: "", status: "manual_owned" });
      }
    }
  }
  for (const w of parsed.works || parsed.items || parsed.entitlements || []) {
    if (!w || typeof w !== "object") continue;
    const stores = Array.isArray(w.stores) && w.stores.length ? w.stores : [w.store || w.platform || "other"];
    for (const st of stores) {
      const media = inferSwitchMedia(st, w.format || "");
      items.push({
        store: media.store,
        ext_id: String(w.ext_id ?? "").trim(),
        work_id: String(w.work_id ?? w.id ?? "").trim(),
        title: String(w.title ?? w.name ?? "").trim(),
        share_mode: w.share_mode || media.share_mode,
        extPrefix: media.extPrefix,
        play_state: mapPlayState(w.play_state),
        rating_10: w.rating_10 != null ? Number(w.rating_10) : null,
        note_short: String(w.note_short ?? "").trim().slice(0, 280),
        status: "owned",
      });
    }
  }
  return { format: "json", items, warnings: [] };
}

function parseCsvImport(text) {
  const rows = parseCsvRows(text);
  if (rows.length < 2) throw new Error("CSV 内容至少需要包含表头和一行数据.");
  const header = rows[0].map(h => h.toLowerCase().replace(/\s+/g, "_"));
  const idx = (...names) => names.map(n => header.indexOf(n)).find(i => i >= 0) ?? -1;
  const iStore = idx("store", "platform", "source", "stores", "system");
  const iFmt = idx("format", "media", "edition_type", "介质");
  const iExt = idx("ext_id", "appid", "steam_appid", "game_id", "nsuid");
  const iWid = idx("work_id", "id");
  const iTitle = idx("title", "name", "game", "游戏名");
  const iState = idx("play_state", "status", "completion_status", "list");
  const iRating = idx("rating_10", "rating", "score");
  const iNote = idx("note_short", "note", "notes");
  const items = [];
  for (let r = 1; r < rows.length; r += 1) {
    const cols = rows[r];
    const storeRaw = iStore >= 0 ? cols[iStore] : (iExt >= 0 ? "steam" : "other");
    const fmtRaw = iFmt >= 0 ? cols[iFmt] : "";
    const parts = String(storeRaw || "other").split(/[|/;]/).map(s => s.trim()).filter(Boolean);
    const rawRating = iRating >= 0 && cols[iRating] ? Number(cols[iRating]) : null;
    for (const st of parts.length ? parts : ["other"]) {
      const media = inferSwitchMedia(st, fmtRaw);
      items.push({
        store: media.store,
        ext_id: iExt >= 0 ? (cols[iExt] || "") : "",
        work_id: iWid >= 0 ? (cols[iWid] || "") : "",
        title: iTitle >= 0 ? (cols[iTitle] || "") : "",
        share_mode: media.share_mode,
        extPrefix: media.extPrefix,
        play_state: iState >= 0 ? mapPlayState(cols[iState]) : null,
        rating_10: rawRating != null && Number.isFinite(rawRating) ? rawRating : null,
        note_short: iNote >= 0 ? String(cols[iNote] || "").slice(0, 280) : "",
        status: "owned",
      });
    }
  }
  return { format: "csv", items, warnings: [] };
}

export function parseImportText(rawText, formatHint = "auto") {
  const text = String(rawText || "").trim();
  if (!text) throw new Error("请粘贴清单内容, 或选择要导入的文件.");
  const tryJson = formatHint === "json" || formatHint === "playnite"
    || (formatHint === "auto" && (text.startsWith("[") || text.startsWith("{")));
  let result;
  if (tryJson) {
    let parsed;
    try { parsed = JSON.parse(text); } catch { throw new Error("JSON 格式有误, 请检查内容是否完整."); }
    result = parseJsonImport(parsed);
  } else {
    result = parseCsvImport(text);
  }

  let titleIndex = null;
  let matchedByTitle = 0;
  const resolved = [];
  for (const it of result.items) {
    let wid = it.work_id;
    if (!wid && !it.ext_id && it.title) {
      titleIndex ??= buildTitleIndex();
      const found = titleIndex.get(normSearch(it.title));
      if (found) {
        wid = found;
        matchedByTitle += 1;
      }
    }
    const ext = it.ext_id || (wid ? `${it.extPrefix || ""}work:${wid}` : "");
    if (!ext && !wid) continue;
    resolved.push({
      store: it.store === "other_store" ? "other" : it.store,
      ext_id: ext,
      work_id: wid || null,
      share_mode: it.share_mode || null,
      play_state: it.play_state || null,
      rating_10: it.rating_10 ?? null,
      note_short: it.note_short || "",
      status: wid && !it.ext_id ? "manual_owned" : (it.status || "owned"),
    });
  }
  if (resolved.length > MAX_IMPORT_ITEMS) {
    throw new Error(`共读取到 ${fmtNum(resolved.length)} 条记录, 超出单次 ${fmtNum(MAX_IMPORT_ITEMS)} 条上限, 请分批导入.`);
  }
  return { format: result.format, items: resolved, matchedByTitle, totalParsed: resolved.length };
}

function csvCell(val) {
  const s = String(val ?? "");
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

export function serializeCollectionExport(works = [], userWorkStatus = new Map(), format = "json") {
  const statusMap = userWorkStatus instanceof Map ? userWorkStatus : new Map(Object.entries(userWorkStatus || {}));
  const workById = new Map();
  for (const w of works) if (w?.id) workById.set(w.id, w);
  const rows = [];
  for (const wid of new Set([...workById.keys(), ...statusMap.keys()])) {
    const w = workById.get(wid);
    const st = statusMap.get(wid);
    const stores = w?.ownVers?.length ? [...new Set(w.ownVers.map(v => v[0]))] : [];
    if (!stores.length && !st) continue;
    rows.push({
      work_id: wid, title: w?.title || "", year: w?.year ?? "", stores,
      play_state: st?.play_state || "", rating_10: st?.rating_10 ?? "", note_short: st?.note_short || "",
    });
  }
  if (format === "csv") {
    const header = "work_id,title,year,stores,play_state,rating_10,note_short";
    const body = rows.map(r => [r.work_id, r.title, r.year, r.stores.join("|"), r.play_state, r.rating_10, r.note_short].map(csvCell).join(","));
    return "\uFEFF" + [header, ...body].join("\n");
  }
  return JSON.stringify({ schema: "ludex-collection-v1", exported_at: new Date().toISOString(), total_works: rows.length, works: rows }, null, 2);
}

export function renderAccountTrigger(sessionOrState) {
  const st = resolveState(sessionOrState);
  const badge = st.badge;
  if (st.mode === "guest") {
    return `<div class="acct-slot" id="account-slot"><button type="button" class="acct-login-btn" data-acct-open="auth" aria-haspopup="dialog">登录</button></div>`;
  }
  const avatar = badge.avatarUrl && /^https?:\/\//i.test(badge.avatarUrl)
    ? `<img class="acct-avatar" src="${esc(badge.avatarUrl)}" alt="" referrerpolicy="no-referrer">`
    : `<span class="acct-avatar acct-avatar-mono" aria-hidden="true">${esc(String(badge.label || "我").slice(0, 1))}</span>`;
  const publicOn = Boolean(st.user?.is_public_profile);
  const menuItems = st.mode === "authenticated"
    ? `<a class="acct-menu-item" href="#collection" data-acct-close-menu>我的收藏 <b>${fmtNum(st.userOwnedWorkIds.size)}</b></a>
       <button type="button" class="acct-menu-item" data-acct-action="sync" ${st.busy ? "disabled" : ""}>同步 Steam 库</button>
       <button type="button" class="acct-menu-item" data-acct-open="manage" data-acct-tab="import">导入 / 导出清单</button>
       <button type="button" class="acct-menu-item" data-acct-open="manage" data-acct-tab="profile">公开收藏设置 <small>${publicOn ? "已公开" : "私密"}</small></button>
       <hr class="acct-menu-sep">
       <button type="button" class="acct-menu-item is-danger" data-acct-action="logout">退出登录</button>`
    : st.mode === "viewing_public_profile"
      ? `<button type="button" class="acct-menu-item" data-acct-action="exit-public">${st.hasSavedBaseSession ? "返回我的收藏" : "返回公共目录"}</button>
         <button type="button" class="acct-menu-item" data-acct-open="auth">登录账号</button>`
      : `<a class="acct-menu-item" href="#collection" data-acct-close-menu>查看试用收藏 <b>${fmtNum(st.userOwnedWorkIds.size)}</b></a>
         <button type="button" class="acct-menu-item" data-acct-open="auth">登录保存记录</button>
         <hr class="acct-menu-sep">
         <button type="button" class="acct-menu-item" data-acct-action="exit-preview">退出试用</button>`;
  return `<div class="acct-slot" id="account-slot">
    <button type="button" class="acct-chip is-${esc(badge.tone)}" id="btn-acct-menu" aria-haspopup="menu" aria-expanded="false">
      ${avatar}<span class="acct-chip-name">${esc(badge.label)}</span><span class="acct-chip-caret" aria-hidden="true">▾</span>
    </button>
    <div class="acct-menu" id="acct-menu" role="menu" hidden>
      <div class="acct-menu-head"><strong>${esc(badge.label)}</strong><small>${esc(badge.sublabel)} · 已拥有 ${fmtNum(st.userOwnedWorkIds.size)} 部</small></div>
      ${menuItems}
    </div>
  </div>`;
}

export function renderPublicProfileBanner(sessionOrState) {
  const st = resolveState(sessionOrState);
  if (st.mode === "viewing_public_profile") {
    const name = st.publicProfile?.display_name || st.publicProfile?.handle || "用户";
    return `<div class="acct-mode-banner is-public" role="region" aria-label="公开收藏浏览提示">
      <div class="wrap acct-mode-banner-inner">
        <span>正在浏览「<strong>${esc(name)}</strong>」的公开收藏 <small>(共 ${fmtNum(st.userOwnedWorkIds.size)} 部 · 只读)</small></span>
        <button type="button" class="acct-banner-btn" data-acct-action="exit-public">${st.hasSavedBaseSession ? "返回我的收藏" : "返回公共目录"}</button>
      </div>
    </div>`;
  }
  if (st.mode === "preview_steam") {
    const name = st.previewSteam?.displayName || st.previewSteam?.steamId || "Steam";
    return `<div class="acct-mode-banner is-preview" role="region" aria-label="Steam 试用提示">
      <div class="wrap acct-mode-banner-inner">
        <span>正在免登录试用「<strong>${esc(name)}</strong>」的公开 Steam 库 <small>(匹配 ${fmtNum(st.userOwnedWorkIds.size)} 部)</small></span>
        <span class="acct-banner-actions">
          <button type="button" class="acct-banner-link" data-acct-open="auth">登录永久保存</button>
          <button type="button" class="acct-banner-btn" data-acct-action="exit-preview">退出试用</button>
        </span>
      </div>
    </div>`;
  }
  return "";
}

export function renderCollectionGuestView(stats = {}) {
  const totalWorks = stats?.total_works ? fmtNum(stats.total_works) : "140,000+";
  const awardWorks = stats?.awarded_steam_works ? fmtNum(stats.awarded_steam_works) : "3,800+";
  return `<section class="coll-guest-card" aria-label="个人收藏引导">
    <p class="eyebrow">个人收藏</p>
    <h1>建立你的跨平台游戏收藏</h1>
    <p class="coll-guest-lead">在全站 ${esc(totalWorks)} 部作品中记录你的 Steam、Nintendo Switch (含虚拟游戏卡、实体卡带)、PlayStation、Xbox、GOG、Epic 及实体版收藏, 追踪 ${esc(awardWorks)} 部获奖作品的收藏进度及未拥有史低优惠, 并管理个人游玩清单.</p>
    <div class="coll-guest-grid">
      <article class="coll-guest-tier is-primary">
        <h2>Steam 一键登录</h2>
        <p>通过 Steam 官方 OpenID 安全登录, 跨设备同步 Steam 游戏库、各主机手动标记及游玩清单.</p>
        <button type="button" class="acct-btn-primary" data-acct-action="login-steam">用 Steam 账号登录</button>
      </article>
      <article class="coll-guest-tier">
        <h2>免登录 3 秒试用</h2>
        <p>输入公开 Steam 主页链接或 17 位 Steam ID, 仅在当前浏览器点亮全站已拥有标记, 无需注册.</p>
        <button type="button" class="acct-btn-outline" data-acct-open="auth" data-acct-focus="steam-preview">输入公开 Steam ID</button>
      </article>
      <article class="coll-guest-tier">
        <h2>Switch 等多平台记录</h2>
        <p>登录后可在任意作品页一键勾选 Switch 虚拟游戏卡、实体卡带及其他主机平台, 或导入 Playnite / Deku Deals / CSV / JSON 清单. 本站绝不索要任天堂账号密码或 Cookie.</p>
        <button type="button" class="acct-btn-outline" data-acct-open="auth">登录后导入清单</button>
      </article>
    </div>
  </section>`;
}

function isPlatformOwned(plat, ownVers) {
  if (!Array.isArray(ownVers) || !ownVers.length) return false;
  if (plat.id === "switch_vcard") {
    return ownVers.some(v => v[0] === "nintendo_eshop");
  }
  if (plat.id === "switch_cart") {
    return ownVers.some(v => v[0] === "physical" && (v[2] === "switch_cartridge" || String(v[10] || "").startsWith("switch_cart:")));
  }
  if (plat.id === "physical") {
    return ownVers.some(v => v[0] === "physical" && v[2] !== "switch_cartridge" && !String(v[10] || "").startsWith("switch_cart:"));
  }
  return ownVers.some(v => v[0] === plat.store);
}

export function renderWorkCollectionBar(workId, sessionOrState, options = {}) {
  const st = resolveState(sessionOrState);
  const ownVers = Array.isArray(options.ownedVers) ? options.ownedVers : [];
  const status = st.userWorkStatus?.get?.(workId) || null;
  if (st.mode === "guest") {
    return `<div class="work-coll-bar is-guest" data-work-coll="${esc(workId)}">
      <button type="button" class="work-coll-cta" data-acct-open="auth">+ 加入收藏 / 标记想玩</button>
      <span class="work-coll-hint">登录后可标记各平台拥有记录 (含 Switch 虚拟游戏卡、实体卡带) 及游玩进度</span>
    </div>`;
  }
  if (st.isReadOnlyProfile) {
    const platLabels = QUICK_PLATFORMS.filter(pl => isPlatformOwned(pl, ownVers)).map(pl => pl.label);
    const playLbl = status?.play_state ? PLAY_STATE_LABEL[status.play_state] : "";
    const parts = [
      platLabels.length ? `已拥有：${platLabels.join(" / ")}` : "",
      playLbl ? `状态：${playLbl}` : "",
      status?.rating_10 ? `评分 ${status.rating_10} / 10` : "",
    ].filter(Boolean);
    return `<div class="work-coll-bar is-readonly" data-work-coll="${esc(workId)}">
      <span class="work-coll-summary">${esc(parts.length ? parts.join(" · ") : "当前收藏中未记录此作品")}</span>
      ${st.mode === "viewing_public_profile"
        ? `<button type="button" class="work-coll-link" data-acct-action="exit-public">${st.hasSavedBaseSession ? "返回我的收藏" : "返回公共目录"}</button>`
        : `<button type="button" class="work-coll-link" data-acct-open="auth">登录后编辑</button>`}
    </div>`;
  }
  const platBtns = QUICK_PLATFORMS.map(pl => {
    const active = isPlatformOwned(pl, ownVers);
    const extId = pl.extPrefix ? `${pl.extPrefix}work:${workId}` : "";
    return `<button type="button" class="wc-pill${active ? " is-active" : ""}" data-wc-store="${esc(pl.store)}" data-wc-share="${esc(pl.shareMode || "")}" data-wc-ext="${esc(extId)}" data-wc-owned="${active ? "1" : "0"}" aria-pressed="${active}">${active ? "✓ " : "+ "}${esc(pl.label)}</button>`;
  }).join("");
  const stateBtns = PLAY_STATE_META.map(([key, label]) => {
    const active = status?.play_state === key;
    return `<button type="button" class="wc-state-btn${active ? " is-active" : ""}" data-wc-state="${esc(key)}" aria-pressed="${active}">${esc(label)}</button>`;
  }).join("");
  const ratingOpts = [`<option value="">未评分</option>`]
    .concat([10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map(n => `<option value="${n}"${Number(status?.rating_10) === n ? " selected" : ""}>${n} 分</option>`)).join("");
  return `<section class="work-coll-bar is-auth" data-work-coll="${esc(workId)}" aria-label="个人收藏状态">
    <div class="wc-row"><span class="wc-label">游玩进度</span><div class="wc-states" role="group" aria-label="游玩进度">${stateBtns}</div><select class="wc-rating" data-wc-rating aria-label="个人评分">${ratingOpts}</select></div>
    <div class="wc-row"><span class="wc-label">持有平台</span><div class="wc-plats" role="group" aria-label="持有平台">${platBtns}</div></div>
  </section>`;
}

export function renderAuthModal(sessionOrState, options = {}) {
  const st = resolveState(sessionOrState);
  const providers = options.providers || {};
  const errHtml = st.error ? `<p class="acct-alert" role="alert">${esc(st.error)}</p>` : "";
  return `<dialog id="acct-auth-dialog" class="acct-dialog" aria-labelledby="acct-auth-title">
    <div class="acct-dialog-head">
      <h2 id="acct-auth-title">登录或试用个人收藏</h2>
      <button type="button" class="acct-close-btn" data-acct-close aria-label="关闭窗口">✕</button>
    </div>
    <div class="acct-dialog-body">
      ${errHtml}
      <section class="acct-tier is-featured">
        <h3>1. Steam 一键登录</h3>
        <p>使用 Steam 官方 OpenID 登录, 自动保存你的 Steam 游戏库、各主机手动收藏及游玩进度.</p>
        <div class="acct-provider-row">
          <button type="button" class="acct-btn-primary" data-acct-action="login-steam" ${st.busy ? "disabled" : ""}>用 Steam 账号登录</button>
          ${providers.google ? `<button type="button" class="acct-btn-outline" data-acct-action="login-google" ${st.busy ? "disabled" : ""}>Google 登录</button>` : ""}
          ${providers.github ? `<button type="button" class="acct-btn-outline" data-acct-action="login-github" ${st.busy ? "disabled" : ""}>GitHub 登录</button>` : ""}
        </div>
      </section>
      <section class="acct-tier">
        <h3>2. 免登录 3 秒试用 (公开 Steam ID)</h3>
        <p>输入公开 Steam 个人主页链接、自定义 ID 或 17 位 Steam ID, 仅在当前浏览器暂存, 无需登录.</p>
        <form class="acct-inline-form" data-acct-form="steam-preview">
          <input type="text" name="steam_id" id="acct-steam-preview-input" placeholder="例如：76561198… 或 steamcommunity.com/id/…" autocomplete="off" required>
          <button type="submit" class="acct-btn-outline" ${st.busy ? "disabled" : ""}>${st.pendingAction === "preview_steam" ? "读取中…" : "开始试用"}</button>
        </form>
      </section>
      <p class="muted acct-privacy-note">隐私说明：未登录时全站仅展示公开游戏资料. 本站绝不索要任何 Steam、任天堂或其他主机账号密码及 Cookie.</p>
    </div>
  </dialog>`;
}

export function renderManageModal(sessionOrState, activeTab = "import") {
  const st = resolveState(sessionOrState);
  const user = st.user || {};
  const handle = user.handle || "";
  const errHtml = st.error ? `<p class="acct-alert" role="alert">${esc(st.error)}</p>` : "";
  return `<dialog id="acct-manage-dialog" class="acct-dialog" aria-labelledby="acct-manage-title">
    <div class="acct-dialog-head">
      <h2 id="acct-manage-title">收藏导入、导出及公开设置</h2>
      <button type="button" class="acct-close-btn" data-acct-close aria-label="关闭窗口">✕</button>
    </div>
    <div class="acct-dialog-tabs" role="tablist">
      <button type="button" role="tab" data-acct-switch-tab="import" aria-selected="${activeTab === "import"}">导入 / 导出</button>
      <button type="button" role="tab" data-acct-switch-tab="profile" aria-selected="${activeTab === "profile"}">公开收藏设置</button>
    </div>
    <div class="acct-dialog-body">
      ${errHtml}
      <div class="acct-tab-panel" data-tab-panel="import"${activeTab === "import" ? "" : " hidden"}>
        <div class="acct-subblock">
          <h3>导出当前收藏</h3>
          <p>将你的跨平台收藏清单、游玩状态、评分及短评导出为本地备份文件.</p>
          <div class="acct-btn-row">
            <button type="button" class="acct-btn-outline" data-acct-action="export-json">导出 JSON</button>
            <button type="button" class="acct-btn-outline" data-acct-action="export-csv">导出 CSV</button>
          </div>
        </div>
        <div class="acct-subblock">
          <h3>导入外部清单 (Playnite / Deku Deals / JSON / CSV)</h3>
          <p>支持 Playnite 导出的 JSON、Deku Deals 导出的 Switch 清单、本站备份 JSON 或标准 CSV 表格 (单次上限 ${fmtNum(MAX_IMPORT_ITEMS)} 条). 仅含游戏名的清单会在本地自动匹配对应条目.</p>
          <details class="acct-switch-guide">
            <summary>Nintendo Switch 纯本地离线导表指引 (绝不索要密码或 Cookie)</summary>
            <ol>
              <li>方式一 (推荐)：在 Deku Deals 或 Playnite 中整理 Switch 游戏后导出 CSV / JSON, 直接在本页选择文件导入. 若 CSV 含 <code>Platform=Nintendo Switch</code> 及 <code>Format=Digital/Physical</code>, 会自动区分虚拟游戏卡和实体卡带.</li>
              <li>方式二 (单作顺手勾选)：打开任意作品页, 直接点击「Switch 数字版 · 虚拟游戏卡」或「Switch 实体卡带」按钮即可实时保存.</li>
              <li>方式三 (纯本地自备表格)：在自己电脑上新建 CSV, 首行写 <code>title,platform,format,play_state</code> (如 <code>塞尔达传说 旷野之息,Nintendo Switch,Physical,completed</code>), 离线保存后在本页选择导入.</li>
            </ol>
          </details>
          <form class="acct-import-form" data-acct-form="import">
            <div class="acct-file-row">
              <input type="file" id="acct-import-file" accept=".json,.csv,application/json,text/csv">
              <select name="format" aria-label="导入格式">
                <option value="auto">自动识别格式</option><option value="playnite">Playnite JSON</option>
                <option value="json">通用 JSON</option><option value="csv">CSV 表格 (含 Deku Deals)</option>
              </select>
            </div>
            <textarea name="payload" id="acct-import-text" rows="5" placeholder="可直接粘贴 JSON / CSV 内容, 或通过上方按钮选择文件…"></textarea>
            <div class="acct-import-foot">
              <small id="acct-import-preview" class="muted">尚未读取文件</small>
              <button type="submit" class="acct-btn-primary" ${st.busy ? "disabled" : ""}>${st.pendingAction === "import_collection" ? "导入中…" : "确认导入"}</button>
            </div>
          </form>
        </div>
      </div>
      <div class="acct-tab-panel" data-tab-panel="profile"${activeTab === "profile" ? "" : " hidden"}>
        <form class="acct-profile-form" data-acct-form="profile">
          <label class="acct-check-row">
            <input type="checkbox" name="is_public_profile" ${user.is_public_profile ? "checked" : ""}>
            <span><strong>开启公开收藏主页</strong><small>默认关闭. 开启后他人可通过分享链接只读浏览你的公开收藏, 绝不公开入库时间、获取方式或个人短评.</small></span>
          </label>
          <label class="acct-field">
            <span>公开主页短址</span>
            <input type="text" name="handle" value="${esc(handle)}" pattern="[a-zA-Z0-9][a-zA-Z0-9_-]{2,29}" placeholder="例如：alice-games" autocomplete="off">
            <small>主页链接：<code id="acct-handle-preview">${esc(handle ? `#u/${handle}` : "#u/<你的短址>")}</code></small>
          </label>
          <label class="acct-field">
            <span>展示名称</span>
            <input type="text" name="display_name" value="${esc(user.display_name || "")}" maxlength="60" placeholder="用于公开收藏页标题">
          </label>
          <div class="acct-import-foot">
            <small class="muted" id="acct-profile-status"></small>
            <button type="submit" class="acct-btn-primary" ${st.busy ? "disabled" : ""}>保存设置</button>
          </div>
        </form>
      </div>
    </div>
  </dialog>`;
}

function mountDialog(id, html) {
  if (typeof document === "undefined") return null;
  document.getElementById(id)?.remove();
  const host = document.createElement("div");
  host.innerHTML = html;
  const dialog = host.firstElementChild;
  document.body.append(dialog);
  if (typeof dialog.showModal === "function") dialog.showModal();
  else dialog.setAttribute("open", "");
  return dialog;
}

export function closeAccountModals() {
  if (typeof document === "undefined") return;
  for (const id of ["acct-auth-dialog", "acct-manage-dialog"]) {
    const dlg = document.getElementById(id);
    if (!dlg) continue;
    if (dlg.open && typeof dlg.close === "function") dlg.close();
    dlg.remove();
  }
}

export function openAuthModal(session = defaultSession, options = {}) {
  const dlg = mountDialog("acct-auth-dialog", renderAuthModal(session, options));
  if (dlg && options.focus === "steam-preview") dlg.querySelector("#acct-steam-preview-input")?.focus();
  return dlg;
}

export function openManageModal(session = defaultSession, tab = "import") {
  return mountDialog("acct-manage-dialog", renderManageModal(session, tab));
}

function triggerFileDownload(content, filename, mimeType) {
  if (typeof document === "undefined" || typeof Blob === "undefined" || typeof URL === "undefined") return;
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
  try {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function closeAccountMenu() {
  const menu = document.getElementById("acct-menu");
  if (menu) menu.hidden = true;
  document.getElementById("btn-acct-menu")?.setAttribute("aria-expanded", "false");
}

async function handleAccountAction(action, session, callbacks) {
  const refresh = () => callbacks.onRouteRefresh?.();
  const navigate = hash => (typeof callbacks.onNavigate === "function" ? callbacks.onNavigate(hash) : (typeof location !== "undefined" && (location.hash = hash)));
  if (action.startsWith("login-")) {
    const url = session.getLoginUrl(action.slice(6));
    if (typeof callbacks.onExternalRedirect === "function") callbacks.onExternalRedirect(url);
    else if (typeof location !== "undefined") location.assign(url);
  } else if (action === "exit-preview") {
    session.enterGuestMode();
    refresh();
  } else if (action === "exit-public") {
    session.exitPublicProfile();
    navigate("#works");
    refresh();
  } else if (action === "sync") {
    try { await session.syncLibrary(); refresh(); } catch { openAuthModal(session, { providers: callbacks.providers }); }
  } else if (action === "logout") {
    await session.logout();
    closeAccountModals();
    refresh();
  } else if (action === "export-json" || action === "export-csv") {
    const fmt = action === "export-csv" ? "csv" : "json";
    const data = callbacks.getExportData?.() || { works: [], userWorkStatus: session.getActiveUserWorkStatus() };
    const text = serializeCollectionExport(data.works, data.userWorkStatus, fmt);
    const mime = fmt === "csv" ? "text/csv;charset=utf-8" : "application/json;charset=utf-8";
    triggerFileDownload(text, `ludex-collection-${new Date().toISOString().slice(0, 10)}.${fmt}`, mime);
  }
}

async function handleWorkBarClick(target, session, callbacks) {
  const storeBtn = target.closest("[data-wc-store]");
  if (storeBtn) {
    const wid = storeBtn.closest("[data-work-coll]")?.dataset.workColl;
    if (!wid) return false;
    storeBtn.disabled = true;
    try {
      await session.setWorkEntitlement({
        work_id: wid,
        store: storeBtn.dataset.wcStore,
        ext_id: storeBtn.dataset.wcExt || "",
        share_mode: storeBtn.dataset.wcShare || null,
        revoked: storeBtn.dataset.wcOwned === "1",
      });
      callbacks.onRouteRefresh?.();
    } finally { storeBtn.disabled = false; }
    return true;
  }
  const stateBtn = target.closest("[data-wc-state]");
  if (stateBtn) {
    const wid = stateBtn.closest("[data-work-coll]")?.dataset.workColl;
    if (!wid) return false;
    const cur = session.getWorkStatus(wid);
    const nextState = cur?.play_state === stateBtn.dataset.wcState ? null : stateBtn.dataset.wcState;
    stateBtn.disabled = true;
    try {
      await session.setWorkStatus(wid, { play_state: nextState, rating_10: cur?.rating_10 ?? null, note_short: cur?.note_short || "" });
      callbacks.onRouteRefresh?.();
    } finally { stateBtn.disabled = false; }
    return true;
  }
  return false;
}

async function handleAccountFormSubmit(form, session, callbacks) {
  const kind = form.dataset.acctForm;
  if (kind === "steam-preview") {
    try {
      await session.previewSteamLibrary(form.elements.steam_id?.value || "");
      closeAccountModals();
      callbacks.onRouteRefresh?.();
    } catch { openAuthModal(session, { focus: "steam-preview", providers: callbacks.providers }); }
  } else if (kind === "import") {
    const preview = document.getElementById("acct-import-preview");
    try {
      const parsed = parseImportText(form.elements.payload?.value || "", form.elements.format?.value || "auto");
      await session.importCollection(parsed.items);
      closeAccountModals();
      callbacks.onRouteRefresh?.();
    } catch (err) { if (preview) preview.textContent = err.message; }
  } else if (kind === "profile") {
    const statusEl = document.getElementById("acct-profile-status");
    try {
      await session.updateProfileSettings({
        is_public_profile: Boolean(form.elements.is_public_profile?.checked),
        handle: form.elements.handle?.value || "",
        display_name: form.elements.display_name?.value || "",
      });
      if (statusEl) statusEl.textContent = "已保存设置.";
      callbacks.onRouteRefresh?.();
    } catch (err) { if (statusEl) statusEl.textContent = err.message; }
  }
}

const boundDocuments = new WeakSet();

export function bindAccountModal(sessionOrNull = defaultSession, callbacks = {}) {
  if (typeof document === "undefined" || boundDocuments.has(document)) return;
  boundDocuments.add(document);
  const session = resolveSession(sessionOrNull);

  document.addEventListener("click", async e => {
    const menuTrig = e.target.closest("#btn-acct-menu");
    if (menuTrig) {
      const menu = document.getElementById("acct-menu");
      if (!menu) return;
      const open = menu.hidden;
      menu.hidden = !open;
      menuTrig.setAttribute("aria-expanded", String(open));
      return;
    }
    if (!e.target.closest("#account-slot") || e.target.closest("[data-acct-close-menu]")) closeAccountMenu();
    if (e.target.closest("[data-acct-close]")) { closeAccountModals(); return; }
    if (e.target.matches?.("dialog.acct-dialog")) {
      const r = e.target.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeAccountModals();
      return;
    }
    const openBtn = e.target.closest("[data-acct-open]");
    if (openBtn) {
      closeAccountMenu();
      if (openBtn.dataset.acctOpen === "auth") openAuthModal(session, { focus: openBtn.dataset.acctFocus || "", providers: callbacks.providers });
      else if (openBtn.dataset.acctOpen === "manage") openManageModal(session, openBtn.dataset.acctTab || "import");
      return;
    }
    const switchTab = e.target.closest("[data-acct-switch-tab]");
    if (switchTab) {
      const targetTab = switchTab.dataset.acctSwitchTab;
      const modal = switchTab.closest("dialog");
      for (const b of modal?.querySelectorAll("[data-acct-switch-tab]") || []) b.setAttribute("aria-selected", String(b.dataset.acctSwitchTab === targetTab));
      for (const p of modal?.querySelectorAll("[data-tab-panel]") || []) p.hidden = p.dataset.tabPanel !== targetTab;
      return;
    }
    const actionBtn = e.target.closest("[data-acct-action]");
    if (actionBtn) { closeAccountMenu(); await handleAccountAction(actionBtn.dataset.acctAction, session, callbacks); return; }
    await handleWorkBarClick(e.target, session, callbacks);
  });

  document.addEventListener("change", async e => {
    if (e.target.matches("#acct-import-file")) {
      const file = e.target.files?.[0];
      if (!file) return;
      const text = await file.text();
      const area = document.getElementById("acct-import-text");
      if (area) area.value = text;
      const preview = document.getElementById("acct-import-preview");
      try {
        const parsed = parseImportText(text, "auto");
        const titleHint = parsed.matchedByTitle ? ` (含 ${fmtNum(parsed.matchedByTitle)} 条按游戏名匹配)` : "";
        if (preview) preview.textContent = `已识别 ${parsed.format.toUpperCase()} 格式, 共 ${fmtNum(parsed.totalParsed)} 条可导入记录${titleHint}.`;
      } catch (err) { if (preview) preview.textContent = err.message; }
    } else if (e.target.matches("[data-wc-rating]")) {
      const wid = e.target.closest("[data-work-coll]")?.dataset.workColl;
      if (!wid) return;
      const cur = session.getWorkStatus(wid);
      e.target.disabled = true;
      try {
        await session.setWorkStatus(wid, { play_state: cur?.play_state || null, rating_10: e.target.value ? Number(e.target.value) : null, note_short: cur?.note_short || "" });
        callbacks.onRouteRefresh?.();
      } finally { e.target.disabled = false; }
    }
  });

  document.addEventListener("input", e => {
    if (e.target.matches('form[data-acct-form="profile"] input[name="handle"]')) {
      const preview = document.getElementById("acct-handle-preview");
      const val = e.target.value.trim().toLowerCase();
      if (preview) preview.textContent = val ? `#u/${val}` : "#u/<你的短址>";
    }
  });

  document.addEventListener("submit", async e => {
    const form = e.target.closest("[data-acct-form]");
    if (!form) return;
    e.preventDefault();
    await handleAccountFormSubmit(form, session, callbacks);
  });

  document.addEventListener("keydown", e => {
    if (e.key === "Escape") closeAccountMenu();
  });
}
