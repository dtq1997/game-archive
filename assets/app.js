import { coverUrl, fallbackCoverUrl, iconUrl, monogramText } from "./cdn.js?v=20261129-4";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtNum = n => Number(n ?? 0).toLocaleString("zh-CN");
const normSearch = s => String(s ?? "").normalize("NFKC").toLowerCase().trim();

const SHARE_LABELS = {
  steam_family: "Steam 家庭共享",
  switch_virtual_card: "Switch 虚拟游戏卡",
  gog_drm_free: "GOG 无 DRM",
};

const SYS_SHORT = {
  "Windows": "Win",
  "macOS": "Mac",
  "Linux": "Linux",
  "Nintendo Switch": "Switch",
  "Nintendo Switch 2": "Switch 2",
  "PlayStation 5": "PS5",
  "PlayStation 4": "PS4",
  "Xbox One": "Xbox",
  "Xbox Series X|S": "XSX|S",
};

const RESULT_LABELS = {
  winner: "获奖",
  inductee: "入选名人堂",
  runner_up: "亚军 / 银赏",
  third_place: "季军 / 铜赏",
  finalist: "提名 / 入围",
  jury_selection: "评审委员会推荐",
  honorable_mention: "荣誉提及",
};

const EDITION_KIND_LABELS = {
  original: "原版",
  port: "平台移植版",
  remaster: "高清复刻 / 升级版",
  complete_edition: "完全版 / 合集版",
  vr_edition: "VR 版本",
  upgrade_pack: "版本升级包",
};

const REL_LABELS = {
  remake_of: ["重做自原作", "完全重做作品"],
  sequel_to: ["前作", "续作"],
  spinoff_of: ["本篇原作", "衍生作品"],
  expansion_of: ["所属本体", "扩展资料片"],
  dlc_of: ["所属本体", "DLC 内容"],
  soundtrack_of: ["对应游戏", "原声音轨"],
  requires: ["依赖游戏", "关联内容"],
};

const OFFER_KIND_LABELS = {
  game: "游戏本体",
  edition_bundle: "套装 / 豪华版",
  dlc: "DLC / 扩展",
  soundtrack: "原声音轨",
  demo: "试玩 / 测试版",
  other: "其他",
};

let CATALOG = null;
let AWARDS = null;
let COLLECTION = null;
let VN_LOADED = false;
let ALL_WORKS = [];
let MAINSTREAM_WORKS = [];
let WORK_BY_ID = new Map();
const SHARD_CACHE = new Map();

let currentLayout = "grid";
let catalogScope = "mainstream";
let awardMode = "overview";
let collMode = "works";
let lastListHash = "#catalog";

async function loadJson(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`HTTP ${res.status} loading ${path}`);
  return res.json();
}

/*
 * Version tuple v:
 *   [0:store, 1:systems, 2:share_mode, 3:deck_st, 4:acquired_at, 5:acquired_order, 6:acq_prec, 7:edition_label, 8:own_st]
 * Steam availability tuple st:
 *   [0:best_appid, 1:status_code (1=live, 2=delisted, 3=upcoming, 4=cn_locked), 2:via_role (0=standalone, 1=compilation), 3:note_label, 4:steam_systems]
 */
function hydrateWork(row, isVnSpecialist = false) {
  if (isVnSpecialist) {
    const [id, title, subtitle, year, cov, dev, plats, shard] = row;
    return {
      id, title, subtitle, year, cov, icon: null,
      genres: ["视觉小说"], plats: plats ?? [], dev,
      wins: 0, noms: 0, vers: [], ownVers: [], borrowedVers: [],
      deck: null, spct: null, mc: null, shard, st: null, awMask: 0, hl: [],
      tier: "specialist_vn",
      search: normSearch([title, subtitle, dev].filter(Boolean).join(" ")),
    };
  }
  const [id, title, subtitle, year, cov, icon, genres, plats, dev, wins, noms, vers, deck, spct, mc, shard, st, awMask, hl] = row;
  const vList = vers ?? [];
  const ownVers = vList.filter(v => v[8] === "owned");
  const borrowedVers = vList.filter(v => v[8] === "borrowed_family");
  const stNote = st?.[3] || "";
  const hlList = hl ?? [];
  return {
    id, title, subtitle, year, cov, icon,
    genres: genres ?? [], plats: plats ?? [], dev,
    wins: wins ?? 0, noms: noms ?? 0,
    vers: vList, ownVers, borrowedVers,
    deck, spct, mc, shard,
    st: st ?? null,
    awMask: awMask ?? 0,
    hl: hlList,
    tier: "mainstream",
    search: normSearch([title, subtitle, dev, stNote, ...hlList, ...(genres ?? [])].filter(Boolean).join(" ")),
  };
}

/**
 * Filter concrete playable versions v of game w that satisfy all active predicates simultaneously.
 */
function matchingVersions(w, pred = {}) {
  const pool = pred.onlyBorrowed ? w.borrowedVers : w.ownVers;
  if (!pool.length) return [];
  return pool.filter(v => {
    const [store, systems, share, deck, acq] = v;
    if (pred.store && store !== pred.store) return false;
    if (pred.shareable && share === "none") return false;
    if (pred.share) {
      if ((pred.share === "any" || pred.share === "share_any") && share === "none") return false;
      if (pred.share === "steam_family" && share !== "steam_family") return false;
      if ((pred.share === "switch_card" || pred.share === "switch_virtual_card") && share !== "switch_virtual_card") return false;
      if (pred.share === "gog_drm_free" && share !== "gog_drm_free") return false;
    }
    if (pred.mac && !systems.includes("macOS")) return false;
    if (pred.deck && deck !== "verified" && deck !== "playable") return false;
    if (pred.system) {
      if (pred.system === "__deck") {
        if (deck !== "verified" && deck !== "playable") return false;
      } else if (!systems.includes(pred.system)) {
        return false;
      }
    }
    if (pred.acqYear) {
      if (pred.acqYear === "dated") {
        if (!acq) return false;
      } else if (pred.acqYear === "switch_order") {
        if (v[6] !== "purchase_order") return false;
      } else if (pred.acqYear === "older") {
        if (!acq || Number(acq.slice(0, 4)) > 2017) return false;
      } else if (!acq || !acq.startsWith(pred.acqYear)) {
        return false;
      }
    }
    return true;
  });
}

/**
 * Symmetric Store Availability + Version Ownership matcher used identically across Catalog and Awards!
 */
function matchesStoreAndOwnership(w, { store = "", ownState = "", shareMode = "", shareable = false, mac = false, system = "" }) {
  const st = w.st; // [aid, status_code (1=live, 2=delisted, 3=upcoming, 4=cn_locked), via_role (0=standalone, 1=comp), note_label, st_sys]
  const isSteamScope = store.startsWith("steam_");

  // 1. Dynamic Storefront availability check
  if (store === "steam_any" && !st) return { ok: false, vers: [] };
  if (store === "steam_live" && (!st || (st[1] !== 1 && st[1] !== 4))) return { ok: false, vers: [] };
  if (store === "steam_cn" && (!st || st[1] !== 1)) return { ok: false, vers: [] };
  if (store === "steam_upcoming" && (!st || st[1] !== 3)) return { ok: false, vers: [] };
  if (store === "steam_delisted" && (!st || st[1] !== 2)) return { ok: false, vers: [] };
  if (store === "steam_comp" && (!st || st[2] !== 1)) return { ok: false, vers: [] };
  if (store === "no_steam" && st) return { ok: false, vers: [] };

  const targetStore = isSteamScope ? "steam" : "";

  // 2. Positive ownership / sharing check
  if (ownState === "owned" || ownState === "borrowed" || shareable || shareMode) {
    const mv = matchingVersions(w, {
      store: targetStore,
      onlyBorrowed: ownState === "borrowed",
      shareable: shareable || ownState === "shareable",
      share: shareMode,
      mac,
      system,
    });
    return { ok: mv.length > 0, vers: mv };
  }

  // 3. Symmetric Complement: Unowned ("未拥有对应渠道/系统版本")
  if (ownState === "unowned") {
    if (isSteamScope) {
      // First verify the available Steam version itself supports the requested OS/Deck
      const stSys = st[4] ?? ["Windows"];
      if (mac && !stSys.includes("macOS")) return { ok: false, vers: [] };
      if (system === "__deck" && !w.deck) return { ok: false, vers: [] };
      if (system && system !== "__deck" && !stSys.includes(system)) return { ok: false, vers: [] };
      // Check if user already owns a Steam version satisfying the OS/Deck predicate
      const ownedSteam = matchingVersions(w, { store: "steam", mac, system });
      if (ownedSteam.length > 0) return { ok: false, vers: [] };
      return { ok: true, vers: [] };
    }
    // General unowned across all stores
    if (mac && !w.plats.includes("macOS")) return { ok: false, vers: [] };
    if (system === "__deck" && !w.deck) return { ok: false, vers: [] };
    if (system && system !== "__deck" && !w.plats.includes(system)) return { ok: false, vers: [] };
    const ownedAny = matchingVersions(w, { mac, system });
    return { ok: ownedAny.length === 0, vers: [] };
  }

  // 4. Neutral ownership ("不限是否拥有")
  if (isSteamScope) {
    const stSys = st[4] ?? ["Windows"];
    if (mac && !stSys.includes("macOS")) return { ok: false, vers: [] };
    if (system === "__deck" && !w.deck) return { ok: false, vers: [] };
    if (system && system !== "__deck" && !stSys.includes(system)) return { ok: false, vers: [] };
    return { ok: true, vers: w.ownVers.filter(v => v[0] === "steam") };
  }
  if (mac && !w.plats.includes("macOS")) return { ok: false, vers: [] };
  if (system === "__deck" && !w.deck) return { ok: false, vers: [] };
  if (system && system !== "__deck" && !w.plats.includes(system)) return { ok: false, vers: [] };
  return { ok: true, vers: w.ownVers };
}

function formatAcqLabel(acq, ord, prec, forCard = false) {
  if (acq) return `${acq} 入库`;
  if (prec === "purchase_order" && ord != null) return `Switch 购入顺位 #${ord}`;
  return forCard ? "" : "已入库 (日期未记录)";
}

function formatOwnedVersionPill(v) {
  const [store, systems, , , , , , edLabel] = v;
  if (store === "nintendo_eshop") {
    if (edLabel?.includes("Switch 2 Edition")) return "Switch 2 升级版";
    if (systems.includes("Nintendo Switch 2") && !systems.includes("Nintendo Switch")) return "Switch 2 版";
    return "Switch 版";
  }
  if (store === "playstation_store") {
    return systems.includes("PlayStation 4") && systems.includes("PlayStation 5") ? "PS4/PS5 版"
      : systems.includes("PlayStation 5") ? "PS5 版" : "PS4 版";
  }
  if (store === "xbox_store") {
    return systems.includes("Windows") ? "Xbox/Win 版" : "Xbox 主机版";
  }
  if (store === "steam" && edLabel?.includes("合集收录")) {
    return "Steam 合集版";
  }
  const stName = CATALOG.stores[store] || store;
  const sysCompact = systems.map(s => SYS_SHORT[s] || s).join("·");
  return sysCompact ? `${stName} 版 (${sysCompact})` : `${stName} 版`;
}

function summarizeOwnedVersions(vers, maxShow = 2) {
  if (!vers.length) return { text: "", fullTitle: "", cardAcq: null, tableAcq: null };
  const labels = [...new Set(vers.map(formatOwnedVersionPill))];
  const shown = labels.slice(0, maxShow).join(" / ") + (labels.length > maxShow ? ` +${labels.length - maxShow}` : "");
  const fullTitle = vers.map(v => `${v[7]} [${v[1].join("/")}] · ${formatAcqLabel(v[4], v[5], v[6], false)}`).join("\n");
  const dated = vers.filter(v => v[4]).sort((a, b) => b[4].localeCompare(a[4]));
  const ordered = vers.filter(v => v[5] != null).sort((a, b) => a[5] - b[5]);
  const bestV = dated[0] || ordered[0] || vers[0];
  return {
    text: shown,
    fullTitle,
    cardAcq: bestV ? formatAcqLabel(bestV[4], bestV[5], bestV[6], true) : null,
    tableAcq: bestV ? formatAcqLabel(bestV[4], bestV[5], bestV[6], false) : null,
  };
}

/**
 * Render direct Steam store pill with 4-state live storefront status (live, cn_locked, upcoming, delisted).
 */
function steamStoreLinkHtml(w, compact = false) {
  if (!w?.st) return "";
  const [aid, stCode, viaRole, noteLabel] = w.st;
  const ownsSteam = w.ownVers.some(v => v[0] === "steam");
  const url = `https://store.steampowered.com/app/${aid}/`;

  if (ownsSteam && compact) return "";

  let label = "Steam 商店";
  let cls = "badge-steam-link";
  let tip = `打开 Steam 商店页面 (AppID: ${aid})`;

  if (stCode === 2) {
    label = "Steam 已下架";
    cls = "badge-delisted";
    tip = `该作曾上架 Steam，目前已停售下架 (AppID: ${aid}${noteLabel ? ` · ${noteLabel}` : ""})`;
  } else if (stCode === 3) {
    label = "Steam 未发售";
    cls = "badge-upcoming";
    tip = `Steam 商店页面已开启，尚未正式发售 (AppID: ${aid}${noteLabel ? ` · ${noteLabel}` : ""})`;
  } else if (stCode === 4) {
    cls = "badge-cn-locked";
    if (viaRole === 1) {
      label = compact ? "Steam 合集 (锁国区)" : `Steam 合集 (锁国区): ${noteLabel || aid}`;
    } else {
      label = compact ? "Steam 在售 (锁国区)" : `Steam 在售 · 锁国区${noteLabel ? `: ${noteLabel}` : ""}`;
    }
    tip = `外区 Steam 当前在售，国区商店锁区 (AppID: ${aid}${noteLabel ? ` · ${noteLabel}` : ""})`;
  } else if (viaRole === 1) {
    label = compact ? "Steam 合集收录" : `Steam 合集: ${noteLabel || aid}`;
    tip = `收录于 Steam 合集《${noteLabel || aid}》(AppID: ${aid})`;
  } else if (noteLabel && !ownsSteam) {
    label = compact ? "Steam 在售 (改名/新版)" : `Steam: ${noteLabel}`;
    tip = `Steam 当前商店名: ${noteLabel} (AppID: ${aid})`;
  } else if (!ownsSteam) {
    label = "Steam 在售";
  }

  if (label.length > 26) label = label.slice(0, 25) + "…";
  return `<a class="badge ${cls}" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(tip)}">${esc(label)} ↗</a>`;
}

function versionAcqSortTuple(vers, direction = "desc") {
  if (!vers.length) return [3, 0, 999999];
  const dated = vers.filter(v => v[4]).map(v => Number(v[4].replaceAll("-", "")));
  if (dated.length) {
    const target = direction === "desc" ? Math.max(...dated) : Math.min(...dated);
    return [0, direction === "desc" ? -target : target, 0];
  }
  const ordered = vers.filter(v => v[5] != null).map(v => v[5]);
  if (ordered.length) {
    const rank = direction === "desc" ? Math.min(...ordered) : -Math.max(...ordered);
    return [1, 0, rank];
  }
  return [2, 0, 999999];
}

async function ensureVnLoaded() {
  if (VN_LOADED || !CATALOG?.vn_chunks?.length) return;
  const chunks = await Promise.all(CATALOG.vn_chunks.map(p => loadJson(`./${p}`)));
  const vnItems = chunks.flat().map(r => hydrateWork(r, true));
  ALL_WORKS = [...MAINSTREAM_WORKS, ...vnItems];
  for (const w of vnItems) WORK_BY_ID.set(w.id, w);
  VN_LOADED = true;
}

async function ensureAwardsLoaded() {
  if (!AWARDS) {
    AWARDS = await loadJson("./data/awards.json");
    initAwardsUI();
  }
}

async function ensureCollectionLoaded() {
  if (!COLLECTION) {
    COLLECTION = await loadJson("./data/collection.json");
    initCollectionUI();
  }
}

async function fetchWorkDetail(workId, shardId) {
  if (!SHARD_CACHE.has(shardId)) {
    const data = await loadJson(`./data/works/${shardId}.json`);
    SHARD_CACHE.set(shardId, data);
  }
  return SHARD_CACHE.get(shardId)?.[workId] ?? null;
}

/* Cover & Icon HTML */
function renderCoverHtml(covCode, title, mode = "card") {
  const url = coverUrl(covCode, mode);
  const fb = fallbackCoverUrl(covCode) || "";
  const mono = esc(monogramText(title));
  const isPortrait = covCode && (covCode.startsWith("ig:") || covCode.startsWith("vn:") || covCode.startsWith("ns:"));
  if (!url) {
    return `<div class="card-cover"><span class="monogram">${mono}</span></div>`;
  }
  return `<div class="card-cover${isPortrait && mode === "card" ? " is-portrait" : ""}">
    <img src="${esc(url)}" data-fb="${esc(fb)}" data-mono="${mono}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">
  </div>`;
}

document.addEventListener("error", e => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement)) return;
  const fb = img.dataset.fb;
  if (fb && img.src !== fb) {
    img.src = fb;
    img.dataset.fb = "";
    return;
  }
  const mono = img.dataset.mono;
  if (mono && img.parentElement) {
    img.parentElement.classList.remove("is-portrait");
    img.replaceWith(Object.assign(document.createElement("span"), { className: "monogram", textContent: mono }));
  } else {
    img.remove();
  }
}, true);

function shareBadgeFromVers(vers, borrowedOnly = false) {
  if (borrowedOnly) {
    return `<span class="badge badge-subtle" title="通过 Steam 家庭组借入可玩，非本人购买">家庭借入</span>`;
  }
  if (!vers?.length) return "";
  const shares = [...new Set(vers.map(v => v[2]).filter(s => s && s !== "none"))];
  if (shares.length) {
    const label = shares.includes("steam_family") ? "★ 可家庭共享"
      : shares.includes("switch_virtual_card") ? "★ 虚拟卡可借"
      : "★ 无 DRM";
    return `<span class="badge badge-share" title="${esc(shares.map(s => SHARE_LABELS[s] || s).join(" · "))}">${esc(label)}</span>`;
  }
  return `<span class="badge badge-owned">个人收藏</span>`;
}

function awardBadgeHtml(wins, noms, awMask = 0) {
  if (wins > 0) return `<span class="badge badge-gold">🏆 获奖 ×${fmtNum(wins)}</span>`;
  if (noms > 0) {
    if (awMask === 4) return `<span class="badge badge-mention">荣誉提及 ×${fmtNum(noms)}</span>`;
    return `<span class="badge badge-nom">提名 ×${fmtNum(noms)}</span>`;
  }
  return "";
}

function resultBadgeClass(res, place) {
  if (res === "winner" || res === "inductee") return "badge-gold";
  if (res === "runner_up" || res === "third_place" || place === 2 || place === 3) return "badge-podium";
  if (res === "honorable_mention" || res === "jury_selection") return "badge-mention";
  return "badge-nom";
}

function renderCardAwardBox(w) {
  if (!w.hl?.length) return "";
  const extraCnt = Math.max(0, w.noms - w.hl.length);
  const fullTip = [...w.hl, extraCnt > 0 ? `另有 ${extraCnt} 项获奖或提名记录` : ""].filter(Boolean).join(" / ");
  return `<div class="card-award-box${w.wins > 0 ? " is-win" : ""}" title="${esc(fullTip)}">
    <div class="card-award-line">${w.wins > 0 ? "🏆 " : ""}${esc(w.hl[0])}</div>
    ${w.hl[1]
      ? `<div class="card-award-line" style="font-weight:450;opacity:0.9">${esc(w.hl[1])}${extraCnt > 0 ? ` · 另 ${extraCnt} 项` : ""}</div>`
      : extraCnt > 0 ? `<div class="card-award-more">另有 ${extraCnt} 项记录</div>` : ""}
  </div>`;
}

function renderGameCard(w, activeVers = null, showAcq = false) {
  const versToDisplay = activeVers !== null ? activeVers : w.ownVers;
  const borrowedOnly = !versToDisplay.length && !w.ownVers.length && w.borrowedVers.length > 0;
  const ownsOtherPlatformOnly = activeVers !== null && !activeVers.length && w.ownVers.length > 0;
  const icon = iconUrl(w.icon);
  const topLeft = awardBadgeHtml(w.wins, w.noms, w.awMask);
  const topRight = ownsOtherPlatformOnly
    ? `<span class="badge badge-subtle" title="已持有其他平台版本，尚未拥有当前所选商店版本">仅其他平台版</span>`
    : shareBadgeFromVers(versToDisplay, borrowedOnly);
  const verSummary = summarizeOwnedVersions(ownsOtherPlatformOnly ? w.ownVers : versToDisplay);
  const deckOwned = versToDisplay.find(v => v[3] === "verified" || v[3] === "playable")?.[3];
  const deckToShow = versToDisplay.length ? deckOwned : w.deck;
  const platText = w.plats.slice(0, 3).map(p => SYS_SHORT[p] || p).join(" · ") + (w.plats.length > 3 ? ` +${w.plats.length - 3}` : "");
  const hasCardAcq = Boolean(showAcq && verSummary.cardAcq);
  const rightMeta = hasCardAcq
    ? verSummary.cardAcq
    : (w.mc ? `MC ${w.mc}` : w.spct != null ? `好评 ${w.spct}%` : platText);

  const stLink = !versToDisplay.some(v => v[0] === "steam") ? steamStoreLinkHtml(w, true) : "";

  return `<article class="game-card">
    <a href="#work?id=${encodeURIComponent(w.id)}" class="card-cover-link">
      ${renderCoverHtml(w.cov, w.title, "card")}
      ${(topLeft || topRight) ? `<div class="cover-badges"><span>${topLeft}</span><span>${topRight}</span></div>` : ""}
    </a>
    <div class="card-body">
      <div class="card-title-row">
        ${icon ? `<img class="game-icon" src="${esc(icon)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : ""}
        <a class="card-title" href="#work?id=${encodeURIComponent(w.id)}">${esc(w.title)}</a>
      </div>
      ${w.subtitle ? `<div class="card-sub" title="${esc(w.subtitle)}">${esc(w.subtitle)}</div>` : ""}
      ${renderCardAwardBox(w)}
      <div class="card-tags">
        ${verSummary.text ? `<span class="badge badge-ver" title="${esc(verSummary.fullTitle)}">已拥有: ${esc(verSummary.text)}</span>` : ""}
        ${stLink}
        ${deckToShow === "verified" ? `<span class="badge badge-deck">Deck 绿标</span>` : deckToShow === "playable" ? `<span class="badge badge-subtle">Deck 可玩</span>` : ""}
        ${w.genres.slice(0, (verSummary.text || stLink) ? 1 : 2).map(g => `<span class="badge badge-subtle">${esc(g)}</span>`).join("")}
      </div>
      <div class="card-meta">
        <span>${w.year ?? "年份未知"}${w.dev ? ` · ${esc(w.dev)}` : ""}</span>
        <span class="${hasCardAcq ? "acq-stamp" : ""}">${esc(rightMeta)}</span>
      </div>
    </div>
  </article>`;
}

function renderGameTable(items, getVers = w => w.ownVers) {
  const rows = items.map(w => {
    const thumb = coverUrl(w.cov, "card");
    const vers = getVers(w);
    const borrowedOnly = !vers.length && !w.ownVers.length && w.borrowedVers.length > 0;
    const verSummary = summarizeOwnedVersions(vers.length ? vers : w.ownVers, 3);
    const stLink = steamStoreLinkHtml(w, false);
    const hlHtml = (w.hl ?? []).map(h => `<div class="table-award-hl">${esc(h)}</div>`).join("");
    return `<tr>
      <td>
        <a href="#work?id=${encodeURIComponent(w.id)}" class="table-work-cell">
          ${thumb ? `<img class="table-thumb" src="${esc(thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}
          <span class="table-title-stack">
            <strong>${esc(w.title)}</strong>
            ${w.subtitle || w.dev ? `<small>${esc([w.subtitle, w.dev].filter(Boolean).join(" · "))}</small>` : ""}
          </span>
        </a>
      </td>
      <td>${w.year ?? "—"}</td>
      <td>${esc(w.plats.slice(0, 4).map(p => SYS_SHORT[p] || p).join("、")) || "—"}</td>
      <td>${awardBadgeHtml(w.wins, w.noms, w.awMask) || "—"}${hlHtml}</td>
      <td>
        <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center">
          ${vers.length ? shareBadgeFromVers(vers, borrowedOnly) : `<span style="color:#64748b;font-size:0.82rem">未拥有该渠道</span>`}
          ${!vers.some(v => v[0] === "steam") ? stLink : ""}
        </div>
        ${verSummary.text ? `<div style="font-size:0.78rem;color:#1e3a8a;margin-top:2px" title="${esc(verSummary.fullTitle)}">持有: ${esc(verSummary.text)}</div>` : ""}
      </td>
      <td style="white-space:nowrap;font-variant-numeric:tabular-nums;font-size:0.82rem;color:#475569">${esc(vers.length ? (verSummary.tableAcq || "—") : "—")}</td>
    </tr>`;
  }).join("");
  return `<div class="data-table-wrap"><table class="data-table">
    <thead><tr><th>游戏名称</th><th>首发年</th><th>已发行平台</th><th>奖项记录</th><th>商店版本与个人收藏</th><th>入库时间</th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>`;
}

function paginateList(list, page, perPage = 36) {
  const totalPages = Math.max(1, Math.ceil(list.length / perPage));
  const cur = Math.min(Math.max(1, Number(page) || 1), totalPages);
  const start = (cur - 1) * perPage;
  return { slice: list.slice(start, start + perPage), page: cur, totalPages, total: list.length };
}

function renderPagination(el, page, totalPages, onPage) {
  if (totalPages <= 1) {
    el.innerHTML = "";
    return;
  }
  const nums = new Set([1, totalPages, page - 1, page, page + 1].filter(n => n >= 1 && n <= totalPages));
  const sorted = [...nums].sort((a, b) => a - b);
  let html = `<button type="button" class="page-btn" data-p="${page - 1}" ${page <= 1 ? "disabled" : ""}>上一页</button>`;
  let prev = 0;
  for (const n of sorted) {
    if (n - prev > 1) html += `<span style="padding:0 4px;color:#64748b">…</span>`;
    html += `<button type="button" class="page-btn" data-p="${n}" ${n === page ? 'aria-current="page"' : ""}>${n}</button>`;
    prev = n;
  }
  html += `<button type="button" class="page-btn" data-p="${page + 1}" ${page >= totalPages ? "disabled" : ""}>下一页</button>`;
  el.innerHTML = html;
  el.onclick = e => {
    const btn = e.target.closest("button[data-p]");
    if (btn && !btn.disabled) onPage(Number(btn.dataset.p));
  };
}

function sortWorks(list, mode, getVers = w => w.ownVers) {
  const copy = [...list];
  if (mode === "acq_desc" || mode === "acq_asc") {
    const dir = mode === "acq_desc" ? "desc" : "asc";
    copy.sort((a, b) => {
      const ta = versionAcqSortTuple(getVers(a), dir);
      const tb = versionAcqSortTuple(getVers(b), dir);
      return ta[0] - tb[0] || ta[1] - tb[1] || ta[2] - tb[2] || (b.wins - a.wins) || a.title.localeCompare(b.title, "zh-CN");
    });
  } else if (mode === "newest") {
    copy.sort((a, b) => Number(!a.year) - Number(!b.year) || (b.year ?? 0) - (a.year ?? 0) || a.title.localeCompare(b.title, "zh-CN"));
  } else if (mode === "oldest") {
    copy.sort((a, b) => Number(!a.year) - Number(!b.year) || (a.year ?? 0) - (b.year ?? 0) || a.title.localeCompare(b.title, "zh-CN"));
  } else if (mode === "rating") {
    copy.sort((a, b) => (b.mc ?? b.spct ?? -1) - (a.mc ?? a.spct ?? -1) || b.wins - a.wins);
  } else if (mode === "title") {
    copy.sort((a, b) => a.title.localeCompare(b.title, "zh-CN"));
  } else {
    copy.sort((a, b) => (b.wins * 5 + b.noms) - (a.wins * 5 + a.noms) || (b.ownVers.length ? 1 : 0) - (a.ownVers.length ? 1 : 0) || (b.spct ?? 0) - (a.spct ?? 0));
  }
  return copy;
}

/* ==================== 1. CATALOG VIEW ==================== */
function initCatalogFilters() {
  const s = CATALOG.stats;
  $("#catalog-hero-stats").innerHTML = `
    <div class="stat-pill"><strong>${fmtNum(s.total_works)}</strong><span>收录游戏总数</span></div>
    <div class="stat-pill"><strong>${fmtNum(s.owned_works)}</strong><span>个人已收藏</span></div>
    <div class="stat-pill"><strong>${fmtNum(s.shareable_works)}</strong><span>★ 可共享 / 可出借</span></div>
    <div class="stat-pill"><strong>${fmtNum(s.awarded_steam_owned)} / ${fmtNum(s.awarded_steam_works)}</strong><span>Steam 有奖作收集进度</span></div>
  `;
  $("#footer-sync-stamp").textContent = `最近自动更新: ${CATALOG.updated}`;

  const platCounts = new Map();
  const genreCounts = new Map();
  const years = new Set();
  for (const w of MAINSTREAM_WORKS) {
    for (const p of w.plats) platCounts.set(p, (platCounts.get(p) ?? 0) + 1);
    for (const g of w.genres) genreCounts.set(g, (genreCounts.get(g) ?? 0) + 1);
    if (w.year) years.add(w.year);
  }

  const platSel = $("#cat-platform");
  platSel.innerHTML = `<option value="">全部平台</option>` +
    `<option value="__deck">Steam Deck 验证 / 可玩</option>` +
    [...platCounts.entries()].sort((a, b) => b[1] - a[1]).map(([p, c]) => `<option value="${esc(p)}">${esc(p)} (${fmtNum(c)})</option>`).join("");

  const genreSel = $("#cat-genre");
  genreSel.innerHTML = `<option value="">全部类型</option>` +
    [...genreCounts.entries()].sort((a, b) => b[1] - a[1]).map(([g, c]) => `<option value="${esc(g)}">${esc(g)} (${fmtNum(c)})</option>`).join("");

  const yrSel = $("#cat-year");
  yrSel.innerHTML = `<option value="">全部年份</option>` +
    [...years].sort((a, b) => b - a).map(y => `<option value="${y}">${y} 年</option>`).join("");
}

async function renderCatalog(params) {
  catalogScope = params.get("scope") === "all" ? "all" : "mainstream";
  $$("[data-scope]").forEach(b => b.classList.toggle("active", b.dataset.scope === catalogScope));
  if (catalogScope === "all" && !VN_LOADED) {
    $("#cat-count").textContent = "正在按需载入 6 万部视觉小说库索引…";
    await ensureVnLoaded();
  }

  const form = $("#catalog-form");
  const q = params.get("q") ?? "";
  form.elements.q.value = q;
  for (const cb of ["shareable", "owned", "mac", "awarded"]) {
    form.elements[cb].checked = params.get(cb) === "1";
  }
  for (const sel of ["store", "ownership", "platform", "genre", "honor", "decade", "year"]) {
    form.elements[sel].value = params.get(sel) ?? "";
  }
  const sort = params.get("sort") || "prestige";
  $("#cat-sort").value = sort;

  const tokens = normSearch(q).split(/\s+/).filter(Boolean);
  const fShare = form.elements.shareable.checked;
  const fOwned = form.elements.owned.checked;
  const fMac = form.elements.mac.checked;
  const fAwarded = form.elements.awarded.checked;
  const store = form.elements.store.value;
  const ownSel = form.elements.ownership.value;
  const plat = form.elements.platform.value;
  const genre = form.elements.genre.value;
  const honor = form.elements.honor.value;
  const decade = form.elements.decade.value;
  const year = form.elements.year.value ? Number(form.elements.year.value) : null;

  // Map UI controls into unified symmetric (ownState, shareMode)
  let ownState = "";
  let shareMode = "";
  if (ownSel === "unowned") ownState = "unowned";
  else if (ownSel === "borrowed") ownState = "borrowed";
  else if (["steam_family", "switch_card", "gog_drm_free"].includes(ownSel)) {
    ownState = "owned";
    shareMode = ownSel;
  } else if (ownSel === "share_any") {
    ownState = "owned";
  } else if (ownSel === "owned" || fOwned) {
    ownState = "owned";
  }

  const isScoped = Boolean(store || ownState || fShare);
  $("#cat-plat-label").textContent = isScoped ? "对应版本支持系统" : "运行系统与掌机";
  const hintEl = $("#cat-version-hint");
  if (store.startsWith("steam_") && ownState === "unowned") {
    hintEl.hidden = false;
    const stDesc = store === "steam_live" ? "当前在 Steam 正常在售（含锁国区，立即可入）"
      : store === "steam_cn" ? "当前在 Steam 国区直接可买"
      : store === "steam_upcoming" ? "已在 Steam 开启商店页但尚未正式发售"
      : store === "steam_delisted" ? "曾上架 Steam 但目前已下架停售"
      : "在 Steam 上有发行记录（含在售、未发售、已下架与合集收录）";
    hintEl.textContent = `当前展示${stDesc}且你尚未拥有 Steam 版本的游戏；若你仅持有主机版或其他平台版，仍会列在此处以便查漏补缺。`;
  } else if ((ownState === "owned" || fShare) && (fMac || plat || store)) {
    hintEl.hidden = false;
    hintEl.textContent = "当前按手里实际拥有的版本筛选：只有实际持有的那一份版本同时满足所选商店、系统与共享条件时才会显示。";
  } else {
    hintEl.hidden = true;
  }

  const hasFilter = Boolean(q || fShare || fOwned || fMac || fAwarded || store || ownSel || plat || genre || honor || decade || year);
  $("#cat-reset").hidden = !hasFilter;

  const matchedVersMap = new Map();
  const pool = catalogScope === "all" ? ALL_WORKS : MAINSTREAM_WORKS;
  const filtered = pool.filter(w => {
    const res = matchesStoreAndOwnership(w, {
      store,
      ownState,
      shareMode,
      shareable: fShare || ownSel === "share_any",
      mac: fMac,
      system: plat,
    });
    if (!res.ok) return false;
    if (isScoped) matchedVersMap.set(w.id, res.vers);

    if ((fAwarded || honor === "any_award") && w.noms === 0) return false;
    if (honor === "winner" && w.wins === 0) return false;
    if (honor === "finalist" && (w.awMask & 2) === 0) return false;
    if (honor === "mention" && (w.awMask & 4) === 0) return false;
    if (honor === "multi" && w.wins < 2) return false;
    if (genre && !w.genres.includes(genre)) return false;
    if (year && w.year !== year) return false;
    if (decade) {
      if (!w.year) return false;
      if (decade === "2020s" && w.year < 2020) return false;
      if (decade === "2010s" && (w.year < 2010 || w.year > 2019)) return false;
      if (decade === "2000s" && (w.year < 2000 || w.year > 2009)) return false;
      if (decade === "1990s" && (w.year < 1990 || w.year > 1999)) return false;
      if (decade === "classic" && w.year >= 1990) return false;
    }
    if (tokens.length && !tokens.every(t => w.search.includes(t))) return false;
    return true;
  });

  const getVers = w => matchedVersMap.has(w.id) ? matchedVersMap.get(w.id) : w.ownVers;
  const showAcqOnCards = sort === "acq_desc" || sort === "acq_asc";
  const sorted = sortWorks(filtered, sort, getVers);
  const pg = paginateList(sorted, params.get("page"), currentLayout === "grid" ? 36 : 50);
  $("#cat-count").innerHTML = `共找到 <strong>${fmtNum(pg.total)}</strong> 款游戏 (第 ${pg.page} / ${pg.totalPages} 页)`;
  $("#cat-results").innerHTML = pg.slice.length
    ? (currentLayout === "grid"
      ? `<div class="cards-grid">${pg.slice.map(w => renderGameCard(w, matchedVersMap.has(w.id) ? matchedVersMap.get(w.id) : null, showAcqOnCards)).join("")}</div>`
      : renderGameTable(pg.slice, getVers))
    : `<div class="empty-state">没有符合当前筛选条件的游戏，可以尝试调整筛选条件。</div>`;

  renderPagination($("#cat-pagination"), pg.page, pg.totalPages, nextP => {
    const next = new URLSearchParams(params);
    next.set("page", String(nextP));
    navigate("catalog", next, false);
  });
  lastListHash = location.hash || "#catalog";
}

function syncCatalogFromForm(changedTarget = null) {
  const form = $("#catalog-form");
  // Prevent contradictory quick-checkbox 'owned' + dropdown 'unowned'
  if (changedTarget?.name === "ownership" && form.elements.ownership.value === "unowned") {
    form.elements.owned.checked = false;
    form.elements.shareable.checked = false;
  } else if ((changedTarget?.name === "owned" || changedTarget?.name === "shareable") && changedTarget.checked && form.elements.ownership.value === "unowned") {
    form.elements.ownership.value = "";
  }

  const next = new URLSearchParams();
  if (catalogScope === "all") next.set("scope", "all");
  const q = form.elements.q.value.trim();
  if (q) next.set("q", q);
  for (const cb of ["shareable", "owned", "mac", "awarded"]) {
    if (form.elements[cb].checked) next.set(cb, "1");
  }
  for (const sel of ["store", "ownership", "platform", "genre", "honor", "decade", "year"]) {
    if (form.elements[sel].value) next.set(sel, form.elements[sel].value);
  }
  const sort = $("#cat-sort").value;
  if (sort && sort !== "prestige") next.set("sort", sort);
  navigate("catalog", next, true);
}

/* ==================== 2. AWARDS VIEW ==================== */
let SERIES_BY_ID = new Map();
let EDITIONS_BY_SERIES = new Map();
let EDITION_BY_ID = new Map();

/*
 * Edition tuple ed:
 *   [0:ed_id, 1:sid, 2:yr, 3:ed_label, 4:hname, 5:cdate, 6:enote, 7:comp, 8:cnote, 9:url, 10:cnt]
 */
function initAwardsUI() {
  const s = CATALOG.stats;
  $("#awards-hero-stats").innerHTML = `
    <div class="stat-pill"><strong>${fmtNum(s.award_series)}</strong><span>奖项与赛事系列</span></div>
    <div class="stat-pill"><strong>${fmtNum(s.award_editions)}</strong><span>历年届次</span></div>
    <div class="stat-pill"><strong>${fmtNum(s.award_records)}</strong><span>获奖与提名记录</span></div>
    <div class="stat-pill"><strong>${fmtNum(s.awarded_steam_owned)} / ${fmtNum(s.awarded_steam_works)}</strong><span>Steam 有奖作收集</span></div>
  `;

  SERIES_BY_ID = new Map(AWARDS.series.map(sr => [sr.id, sr]));
  EDITIONS_BY_SERIES = new Map();
  EDITION_BY_ID = new Map();
  AWARDS.editions.forEach((ed, idx) => {
    const [eid, sid] = ed;
    EDITION_BY_ID.set(eid, { idx, ed });
    if (!EDITIONS_BY_SERIES.has(sid)) EDITIONS_BY_SERIES.set(sid, []);
    EDITIONS_BY_SERIES.get(sid).push({ idx, ed });
  });

  const html = AWARDS.sectors.map(sec => {
    const secSeries = AWARDS.series.filter(sr => sr.sector === sec.id);
    const cards = secSeries.map(sr => {
      const eds = EDITIONS_BY_SERIES.get(sr.id) ?? [];
      const recTotal = eds.reduce((acc, x) => acc + (x.ed[10] ?? 0), 0);
      const lineageNote = sr.parent && SERIES_BY_ID.get(sr.parent)
        ? `<span class="badge badge-subtle">${esc(SERIES_BY_ID.get(sr.parent).short)} ${sr.lineage === "predecessor_of" ? "历史前身" : "分支赛事"}</span>`
        : "";
      const chips = eds.map(({ ed }) => {
        const chipLabel = sr.id === "ludum-dare" ? ed[3] : String(ed[2]);
        const chipTip = [ed[4], ed[5], ed[8]].filter(Boolean).join(" · ");
        return `<a class="year-chip" href="#awards?mode=explorer&series=${encodeURIComponent(sr.id)}&edition=${encodeURIComponent(ed[0])}"${chipTip ? ` title="${esc(chipTip)}"` : ""}>${esc(chipLabel)}</a>`;
      }).join("");
      return `<article class="series-card">
        <div class="series-card-head">
          <div>
            <h3><a href="#awards?mode=explorer&series=${encodeURIComponent(sr.id)}">${esc(sr.name)}</a></h3>
            <small>${esc(sr.orig)} · ${esc(sr.organizer)}</small>
          </div>
          <div style="text-align:right">
            <span class="badge badge-gold">${eds.length} 届 · ${fmtNum(recTotal)} 条</span>
            ${lineageNote}
          </div>
        </div>
        <p class="series-desc">${esc(sr.desc || "")}</p>
        <div class="year-chips">${chips}</div>
      </article>`;
    }).join("");
    return `<section class="sector-block">
      <div class="sector-heading">
        <h2>${esc(sec.name)}</h2>
        <span style="font-size:0.84rem;color:#64748b">${secSeries.length} 个系列</span>
      </div>
      <div class="sector-grid">${cards}</div>
    </section>`;
  }).join("");
  $("#awards-overview").innerHTML = html;

  $("#aw-sector").innerHTML = `<option value="">全部分组</option>` +
    AWARDS.sectors.map(sc => `<option value="${sc.id}">${esc(sc.name)}</option>`).join("");
  $("#aw-domain").innerHTML = `<option value="">全部类别方向</option>` +
    Object.entries(AWARDS.domains).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("");
}

function renderAwardsView(params) {
  const hasQuery = ["series", "edition", "year", "domain", "sector", "q", "result", "store", "own_state", "mac"].some(k => params.get(k));
  awardMode = params.get("mode") === "explorer" || hasQuery ? "explorer" : "overview";
  $$("[data-award-mode]").forEach(b => b.classList.toggle("active", b.dataset.awardMode === awardMode));
  $("#awards-overview").hidden = awardMode !== "overview";
  $("#awards-explorer").hidden = awardMode !== "explorer";
  lastListHash = location.hash || "#awards";
  if (awardMode === "overview") return;

  const form = $("#award-form");
  const sector = params.get("sector") ?? "";
  const series = params.get("series") ?? "";
  const rawEdParam = params.get("edition") ?? "";
  const legacyYear = params.get("year") ? Number(params.get("year")) : null;
  const domain = params.get("domain") ?? "";
  const category = params.get("category") ?? "";
  const resultF = params.get("result") ?? "";
  const store = params.get("store") ?? "";
  const ownState = params.get("own_state") ?? "";
  const q = params.get("q") ?? "";

  form.elements.sector.value = sector;
  form.elements.q.value = q;
  form.elements.domain.value = domain;
  form.elements.result.value = resultF;
  form.elements.store.value = store;
  form.elements.own_state.value = ownState;
  form.elements.mac.checked = params.get("mac") === "1";

  const availSeries = AWARDS.series.filter(s => !sector || s.sector === sector);
  $("#aw-series").innerHTML = `<option value="">全部奖项系列</option>` +
    availSeries.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join("");
  form.elements.series.value = availSeries.some(s => s.id === series) ? series : "";
  const activeSeries = form.elements.series.value;

  const edSel = $("#aw-edition");
  let activeEditionId = "";
  let activeYearOnly = null;

  if (activeSeries) {
    const sEds = (EDITIONS_BY_SERIES.get(activeSeries) ?? []).map(x => x.ed);
    edSel.innerHTML = `<option value="">全部届次 (${sEds.length} 届)</option>` + sEds.map(ed => {
      const [eid, , yr, edLbl, hname] = ed;
      let optText = activeSeries === "ludum-dare" ? `${edLbl} (${yr})` : edLbl;
      if (activeSeries === "ludum-dare" && hname?.includes("主题")) {
        optText += " · " + hname.split("·").slice(1).join("·").trim();
      } else if (hname && hname !== SERIES_BY_ID.get(activeSeries)?.name) {
        optText += ` (${hname})`;
      }
      return `<option value="${esc(eid)}">${esc(optText)}</option>`;
    }).join("");
    let targetEid = rawEdParam;
    if (!targetEid && legacyYear) {
      targetEid = sEds.find(e => e[2] === legacyYear)?.[0] || "";
    }
    edSel.value = sEds.some(e => e[0] === targetEid) ? targetEid : "";
    activeEditionId = edSel.value;
  } else {
    const availYears = [...new Set(
      AWARDS.editions
        .filter(e => !sector || SERIES_BY_ID.get(e[1])?.sector === sector)
        .map(e => e[2])
    )].sort((a, b) => b - a);
    edSel.innerHTML = `<option value="">全部年份</option>` +
      availYears.map(y => `<option value="yr:${y}">${y} 年</option>`).join("");
    const yrCandidate = rawEdParam.startsWith("yr:") ? Number(rawEdParam.slice(3)) : legacyYear;
    edSel.value = (yrCandidate && availYears.includes(yrCandidate)) ? `yr:${yrCandidate}` : "";
    activeYearOnly = edSel.value ? Number(edSel.value.slice(3)) : null;
  }

  // Render quick edition switcher strip when a series is selected
  const stripEl = $("#aw-edition-strip");
  if (activeSeries) {
    const sEds = (EDITIONS_BY_SERIES.get(activeSeries) ?? []).map(x => x.ed);
    const makeEdHref = eid => {
      const p = new URLSearchParams(params);
      p.set("mode", "explorer");
      p.delete("year");
      p.delete("category");
      p.delete("page");
      if (eid) p.set("edition", eid);
      else p.delete("edition");
      return `#awards?${p.toString()}`;
    };
    stripEl.hidden = false;
    stripEl.innerHTML = `<span class="edition-strip-label">切换届次</span>` +
      `<a class="edition-pill${!activeEditionId ? " active" : ""}" href="${esc(makeEdHref(""))}">全部</a>` +
      sEds.map(ed => {
        const pillLbl = activeSeries === "ludum-dare" ? ed[3] : String(ed[2]);
        const tip = [ed[4], ed[5]].filter(Boolean).join(" · ");
        return `<a class="edition-pill${ed[0] === activeEditionId ? " active" : ""}" href="${esc(makeEdHref(ed[0]))}"${tip ? ` title="${esc(tip)}"` : ""}>${esc(pillLbl)}</a>`;
      }).join("");
  } else {
    stripEl.hidden = true;
  }

  const baseMatches = AWARDS.records.filter(r => {
    const ed = AWARDS.editions[r[0]];
    const [eid, sid, yr] = ed;
    if (sector && SERIES_BY_ID.get(sid)?.sector !== sector) return false;
    if (activeSeries && sid !== activeSeries) return false;
    if (activeEditionId && eid !== activeEditionId) return false;
    if (activeYearOnly && yr !== activeYearOnly) return false;
    if (domain && r[3] !== domain) return false;
    return true;
  });

  const cats = [...new Set(baseMatches.map(r => r[1]))].sort((a, b) => a.localeCompare(b, "zh-CN"));
  $("#aw-category").innerHTML = `<option value="">全部具体奖项 (${cats.length})</option>` +
    cats.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
  form.elements.category.value = cats.includes(category) ? category : "";
  const activeCat = form.elements.category.value;

  const fMac = form.elements.mac.checked;
  const needWorkCheck = Boolean(store || ownState || fMac);
  const tokens = normSearch(q).split(/\s+/).filter(Boolean);
  $("#aw-reset").hidden = !(sector || activeSeries || activeEditionId || activeYearOnly || domain || activeCat || resultF || q || needWorkCheck);

  const finalMatches = baseMatches.filter(r => {
    if (activeCat && r[1] !== activeCat) return false;
    const res = r[8];
    if (resultF === "win_only" && !["winner", "inductee"].includes(res)) return false;
    if (resultF === "top3" && !["winner", "inductee", "runner_up", "third_place"].includes(res)) return false;
    if (resultF === "finalist" && res !== "finalist") return false;
    if (resultF === "mention" && !["honorable_mention", "jury_selection"].includes(res)) return false;

    const w = r[5] ? WORK_BY_ID.get(r[5]) : null;
    if (needWorkCheck) {
      if (!w) return false;
      const mRes = matchesStoreAndOwnership(w, {
        store,
        ownState,
        shareable: ownState === "shareable",
        mac: fMac,
      });
      if (!mRes.ok) return false;
    }
    if (tokens.length) {
      const hay = normSearch([r[1], r[2], r[6], r[7], w?.title, w?.subtitle, w?.st?.[3]].filter(Boolean).join(" "));
      if (!tokens.every(t => hay.includes(t))) return false;
    }
    return true;
  });

  const banner = $("#aw-edition-banner");
  const activeEdObj = activeEditionId ? EDITION_BY_ID.get(activeEditionId)?.ed : null;
  if (activeSeries && activeEdObj) {
    const sr = SERIES_BY_ID.get(activeSeries);
    const [, , yr, edLbl, hname, cdate, enote, comp, cnote, url] = activeEdObj;
    const compLabel = {
      complete: "榜单完整",
      winners_complete: "获奖名单完整",
      partial: "历史记录说明",
      upcoming: "已公布入围 · 待颁奖",
    }[comp] || comp;
    const headingTitle = activeSeries === "ludum-dare"
      ? `${edLbl} (${yr}) · ${sr.name}`
      : `${edLbl} ${sr.name}`;
    banner.hidden = false;
    banner.innerHTML = `<div>
      <h2>${esc(headingTitle)} ${hname && hname !== sr.name ? `<small style="font-weight:450;color:#475569">(${esc(hname)})</small>` : ""}</h2>
      <p>${[enote, cdate ? `举办时间: ${cdate}` : "", cnote].filter(Boolean).map(esc).join(" · ")}</p>
    </div>
    <div style="display:flex;gap:8px;align-items:center">
      <span class="badge badge-subtle">${esc(compLabel)}</span>
      ${url ? `<a class="btn-ghost" style="display:inline-flex;align-items:center" href="${esc(url)}" target="_blank" rel="noopener noreferrer">官方榜单页 ↗</a>` : ""}
    </div>`;
  } else {
    banner.hidden = true;
  }

  const distinctGames = new Set(finalMatches.map(r => r[5]).filter(Boolean)).size;
  $("#aw-count").innerHTML = `共 <strong>${fmtNum(finalMatches.length)}</strong> 条奖项记录` +
    (distinctGames ? `（涉及 <strong>${fmtNum(distinctGames)}</strong> 款游戏）` : "");

  if (activeEdObj && activeEdObj[10] === 0 && activeEdObj[8]) {
    $("#aw-pagination").innerHTML = "";
    $("#aw-results").innerHTML = `<div class="empty-state">${esc(activeEdObj[8])}，可点击右上角「官方榜单页 ↗」查看当届原始参赛页。</div>`;
    return;
  }

  if (activeSeries && activeEditionId && finalMatches.length > 0 && finalMatches.length <= 360) {
    $("#aw-pagination").innerHTML = "";
    $("#aw-results").innerHTML = renderCeremonyBallot(finalMatches, activeSeries);
    return;
  }

  const pg = paginateList(finalMatches, params.get("page"), 45);
  $("#aw-results").innerHTML = pg.slice.length ? renderAwardsTable(pg.slice) : `<div class="empty-state">未找到符合条件的奖项记录。</div>`;
  renderPagination($("#aw-pagination"), pg.page, pg.totalPages, nextP => {
    const next = new URLSearchParams(params);
    next.set("mode", "explorer");
    next.set("page", String(nextP));
    navigate("awards", next, false);
  });
}

function renderCeremonyBallot(records, activeSeries = "") {
  const isLd = activeSeries === "ludum-dare";
  const ldTrackNames = {
    "Compo 单人组": "Compo 单人组（48 小时独立创作）",
    "Jam 团队组": "Jam 团队组（72 小时开放创作）",
    "Extra 扩展组": "Extra 扩展组",
  };
  const groupOrder = isLd ? ["Compo 单人组", "Jam 团队组", "Extra 扩展组", "其他组别"] : Object.keys(AWARDS.domains);
  const byGroup = new Map();

  for (const r of records) {
    const catZh = r[1];
    let grpKey = r[3];
    if (isLd) {
      const prefix = catZh.split(" · ")[0];
      grpKey = ldTrackNames[prefix] ? prefix : "其他组别";
    }
    if (!byGroup.has(grpKey)) byGroup.set(grpKey, new Map());
    if (!byGroup.get(grpKey).has(catZh)) byGroup.get(grpKey).set(catZh, { orig: r[2], dom: r[3], items: [] });
    byGroup.get(grpKey).get(catZh).items.push(r);
  }

  return groupOrder.filter(g => byGroup.has(g)).map(grp => {
    const catsMap = byGroup.get(grp);
    const groupTitle = isLd ? (ldTrackNames[grp] || grp) : AWARDS.domains[grp];
    const cards = [...catsMap.entries()].map(([catZh, { orig, dom, items }]) => {
      const lis = items.map(r => {
        const [, , , , , wid, disp, roleNote, res, place, tied, score, curl] = r;
        const isWin = res === "winner" || res === "inductee";
        const w = wid ? WORK_BY_ID.get(wid) : null;
        const thumbUrl = w?.cov ? coverUrl(w.cov, "card") : null;
        const mono = esc(monogramText(w?.title || disp));
        const thumbHtml = thumbUrl
          ? `<img class="nominee-thumb" src="${esc(thumbUrl)}" data-mono="${mono}" alt="" loading="lazy" referrerpolicy="no-referrer">`
          : `<span class="nominee-thumb">${mono}</span>`;
        const verSum = w ? summarizeOwnedVersions(w.ownVers, 2) : null;
        const stLink = w && !w.ownVers.some(v => v[0] === "steam") ? steamStoreLinkHtml(w, true) : "";
        const rankText = place
          ? `${isWin ? "🏆 " : ""}第 ${place} 名${tied ? " (并列)" : ""}`
          : `${isWin ? "🏆 " : ""}${RESULT_LABELS[res] || res}`;
        const badgeCls = resultBadgeClass(res, place);
        const titleHtml = wid
          ? `<a href="#work?id=${encodeURIComponent(wid)}"><strong>${esc(w?.title || disp)}</strong></a>`
          : `<strong>${esc(disp)}</strong>`;
        const dispCatTitle = isLd && catZh.includes(" · ") ? catZh.split(" · ").slice(1).join(" · ") : catZh;
        void dispCatTitle;
        return `<li class="nominee-item${isWin ? " is-winner" : ""}">
          <div class="nominee-left">
            ${wid ? `<a href="#work?id=${encodeURIComponent(wid)}" tabindex="-1">${thumbHtml}</a>` : thumbHtml}
            <div style="min-width:0">
              ${titleHtml}
              ${roleNote ? `<div style="font-size:0.77rem;color:#475569">${esc(roleNote)}</div>` : ""}
              ${(w?.ownVers.length || stLink) ? `<div style="margin-top:4px;display:flex;gap:4px;flex-wrap:wrap">${w?.ownVers.length ? `${shareBadgeFromVers(w.ownVers)} <span class="badge badge-ver">${esc(verSum.text)}</span>` : ""}${stLink}</div>` : ""}
            </div>
          </div>
          <div style="text-align:right;flex-shrink:0">
            <span class="badge ${badgeCls}">${esc(rankText)}</span>
            ${score ? `<div class="nominee-score">${esc(score)} 分</div>` : ""}
            ${curl ? `<div style="margin-top:2px;font-size:0.73rem"><a href="${esc(curl)}" target="_blank" rel="noopener noreferrer">来源 ↗</a></div>` : ""}
          </div>
        </li>`;
      }).join("");
      const cardHeading = isLd && catZh.includes(" · ") ? catZh.split(" · ").slice(1).join(" · ") : catZh;
      return `<div class="category-card${dom === "goty_grand" ? " is-grand" : ""}">
        <h4>${esc(cardHeading)}${orig ? `<small>${esc(orig)}</small>` : ""}</h4>
        <ul class="nominee-list">${lis}</ul>
      </div>`;
    }).join("");

    return `<section class="domain-section">
      <h3 class="domain-title">${esc(groupTitle)}</h3>
      <div class="ballot-grid">${cards}</div>
    </section>`;
  }).join("");
}

function renderAwardsTable(records) {
  const rows = records.map(r => {
    const [edIdx, catZh, catOrig, dom, , wid, disp, roleNote, res, place, tied, score, curl] = r;
    const [eid, sid, yr, edLbl] = AWARDS.editions[edIdx];
    const sr = SERIES_BY_ID.get(sid);
    const w = wid ? WORK_BY_ID.get(wid) : null;
    const verSum = w ? summarizeOwnedVersions(w.ownVers, 2) : null;
    const stLink = w && !w.ownVers.some(v => v[0] === "steam") ? steamStoreLinkHtml(w, false) : "";
    const isWin = res === "winner" || res === "inductee";
    const rankText = place
      ? `${isWin ? "🏆 " : ""}第 ${place} 名${tied ? " (并列)" : ""}`
      : `${isWin ? "🏆 " : ""}${RESULT_LABELS[res] || res}`;
    const edDisp = sid === "ludum-dare" ? `${edLbl} (${yr})` : `${edLbl} · ${sr?.short || sid}`;
    return `<tr>
      <td><a href="#awards?mode=explorer&series=${encodeURIComponent(sid)}&edition=${encodeURIComponent(eid)}"><strong>${esc(edDisp)}</strong></a></td>
      <td>
        ${wid ? `<a href="#work?id=${encodeURIComponent(wid)}"><strong>${esc(w?.title || disp)}</strong></a>` : `<strong>${esc(disp)}</strong>`}
        ${roleNote ? `<div style="font-size:0.78rem;color:#64748b">${esc(roleNote)}</div>` : ""}
      </td>
      <td>
        <div>${esc(catZh)}</div>
        <small style="color:#64748b">${esc(AWARDS.domains[dom] || "")}${catOrig ? ` · ${esc(catOrig)}` : ""}</small>
      </td>
      <td>
        <span class="badge ${resultBadgeClass(res, place)}">${esc(rankText)}</span>
        ${score ? `<div class="nominee-score">${esc(score)} 分</div>` : ""}
      </td>
      <td>
        <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center">
          ${w?.ownVers.length ? shareBadgeFromVers(w.ownVers) : ""}
          ${stLink || (!w?.ownVers.length ? `<span style="color:#94a3b8;font-size:0.8rem">未上架 Steam</span>` : "")}
        </div>
        ${w?.ownVers.length ? `<div style="font-size:0.76rem;color:#1e3a8a;margin-top:2px">已拥有: ${esc(verSum.text)}</div>` : ""}
      </td>
      <td>${curl ? `<a href="${esc(curl)}" target="_blank" rel="noopener noreferrer">查看来源 ↗</a>` : "—"}</td>
    </tr>`;
  }).join("");
  return `<div class="data-table-wrap"><table class="data-table">
    <thead><tr><th>颁奖届次</th><th>获奖或提名对象</th><th>具体奖项与类别</th><th>结果与评分</th><th>商店版本与个人收藏</th><th>来源链接</th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>`;
}

function syncAwardsFromForm(changedName) {
  const form = $("#award-form");
  const next = new URLSearchParams();
  next.set("mode", "explorer");
  for (const k of ["sector", "series", "edition", "domain", "category", "result", "store", "own_state"]) {
    if (changedName === "sector" && (k === "series" || k === "edition" || k === "category")) continue;
    if (changedName === "series" && (k === "edition" || k === "category")) continue;
    if (changedName === "edition" && k === "category") continue;
    if (form.elements[k].value) next.set(k, form.elements[k].value);
  }
  const q = form.elements.q.value.trim();
  if (q) next.set("q", q);
  if (form.elements.mac.checked) next.set("mac", "1");
  navigate("awards", next, true);
}

/* ==================== 3. PERSONAL COLLECTION VIEW ==================== */
function initCollectionUI() {
  const s = CATALOG.stats;
  $("#coll-hero-stats").innerHTML = `
    <div class="stat-pill"><strong>${fmtNum(s.owned_works)}</strong><span>已拥有游戏</span></div>
    <div class="stat-pill"><strong>${fmtNum(s.shareable_works)}</strong><span>★ 可共享 / 可出借</span></div>
    <div class="stat-pill"><strong>${fmtNum(s.mac_owned_works)}</strong><span>已拥有 macOS 版</span></div>
    <div class="stat-pill"><strong>${fmtNum(s.mac_shareable_works)}</strong><span>★ Mac 可共享版</span></div>
    <div class="stat-pill"><strong>${fmtNum(s.dated_owned_works)}</strong><span>含确切入库日期</span></div>
  `;

  const storeGameCounts = new Map();
  const storeOfferCounts = new Map();
  for (const w of MAINSTREAM_WORKS) {
    const ownStores = new Set(w.ownVers.map(v => v[0]));
    for (const st of ownStores) storeGameCounts.set(st, (storeGameCounts.get(st) ?? 0) + 1);
  }
  const acqYears = new Set();
  for (const o of COLLECTION.offers) {
    if (o[7] === "owned") {
      storeOfferCounts.set(o[0], (storeOfferCounts.get(o[0]) ?? 0) + 1);
    }
    if (o[12] && Number(o[12].slice(0, 4)) >= 2018) {
      acqYears.add(o[12].slice(0, 4));
    }
  }

  const storeEntries = [...storeOfferCounts.entries()].sort((a, b) => b[1] - a[1]);
  $("#coll-store").innerHTML = `<option value="">全部七个平台</option>` +
    storeEntries.map(([st]) => `<option value="${st}">${esc(COLLECTION.stores[st] || st)} (${fmtNum(storeGameCounts.get(st) ?? 0)} 款游戏)</option>`).join("");

  const sysSet = new Set();
  for (const w of MAINSTREAM_WORKS) {
    for (const v of w.ownVers) {
      for (const sys of v[1]) sysSet.add(sys);
    }
  }
  $("#coll-system").innerHTML = `<option value="">全部系统或主机</option>` +
    [...sysSet].sort().map(sys => `<option value="${esc(sys)}">${esc(sys)}</option>`).join("");

  const sortedAcqYears = [...acqYears].sort((a, b) => Number(b) - Number(a));
  $("#coll-acq-year").innerHTML = `<option value="">全部入库记录</option>` +
    `<option value="dated">仅看有确切入库日期 (YYYY-MM-DD)</option>` +
    sortedAcqYears.map(y => `<option value="${y}">${y} 年入库</option>`).join("") +
    `<option value="older">2017 年及更早入库</option>` +
    `<option value="switch_order">Switch 购入顺位记录</option>`;

  $("#coll-store-cards").innerHTML = storeEntries.map(([st, offerCnt]) => {
    const gCnt = storeGameCounts.get(st) ?? 0;
    return `<button type="button" class="store-card" data-pick-store="${st}">
      <strong>${esc(COLLECTION.stores[st] || st)}</strong>
      <span>${fmtNum(gCnt)} 款已拥有游戏</span>
      <small>共 ${fmtNum(offerCnt)} 个已入库条目</small>
    </button>`;
  }).join("");

  $("#coll-store-cards").onclick = e => {
    const card = e.target.closest("[data-pick-store]");
    if (!card) return;
    const st = card.dataset.pickStore;
    const cur = $("#coll-store").value;
    $("#coll-store").value = cur === st ? "" : st;
    syncCollFromForm();
  };
}

function renderCollectionView(params) {
  collMode = params.get("mode") === "offers" ? "offers" : "works";
  $$("[data-coll-mode]").forEach(b => b.classList.toggle("active", b.dataset.collMode === collMode));
  lastListHash = location.hash || "#collection";

  const form = $("#coll-form");
  const q = params.get("q") ?? "";
  const store = params.get("store") ?? "";
  const share = params.get("share") ?? "";
  const kind = params.get("kind") ?? "";
  const system = params.get("system") ?? "";
  const acqYear = params.get("acq_year") ?? "";
  const sort = params.get("sort") || "acq_desc";

  form.elements.q.value = q;
  form.elements.store.value = store;
  form.elements.share.value = share;
  form.elements.kind.value = kind;
  form.elements.system.value = system;
  form.elements.acq_year.value = acqYear;
  form.elements.shareable.checked = params.get("shareable") === "1";
  form.elements.mac.checked = params.get("mac") === "1";
  form.elements.deck.checked = params.get("deck") === "1";
  form.elements.awarded.checked = params.get("awarded") === "1";
  $("#coll-sort").value = sort;

  $$(".store-card").forEach(c => c.classList.toggle("active", c.dataset.pickStore === store));

  const fShare = form.elements.shareable.checked;
  const fMac = form.elements.mac.checked;
  const fDeck = form.elements.deck.checked;
  const fAwarded = form.elements.awarded.checked;
  const tokens = normSearch(q).split(/\s+/).filter(Boolean);
  $("#coll-reset").hidden = !(q || store || share || kind || system || acqYear || fShare || fMac || fDeck || fAwarded);

  if (collMode === "works") {
    const verPred = { store, shareable: fShare, share, mac: fMac, deck: fDeck, system, acqYear };
    const matchedVersMap = new Map();
    const ownedPool = MAINSTREAM_WORKS.filter(w => {
      const mv = matchingVersions(w, verPred);
      if (!mv.length) return false;
      if (fAwarded && w.noms === 0) return false;
      if (tokens.length && !tokens.every(t => w.search.includes(t))) return false;
      matchedVersMap.set(w.id, mv);
      return true;
    });

    const getVers = w => matchedVersMap.get(w.id) ?? w.ownVers;
    const sorted = sortWorks(ownedPool, sort, getVers);
    const pg = paginateList(sorted, params.get("page"), 36);
    $("#coll-count").innerHTML = `共筛选出 <strong>${fmtNum(pg.total)}</strong> 款个人已收藏游戏`;
    $("#coll-results").innerHTML = pg.slice.length
      ? `<div class="cards-grid">${pg.slice.map(w => renderGameCard(w, matchedVersMap.get(w.id), true)).join("")}</div>`
      : `<div class="empty-state">个人收藏中没有同时满足当前版本、系统与入库时间条件的游戏。</div>`;
    renderPagination($("#coll-pagination"), pg.page, pg.totalPages, nextP => {
      const next = new URLSearchParams(params);
      next.set("page", String(nextP));
      navigate("collection", next, false);
    });
    return;
  }

  // Offers mode
  const matchedOffers = COLLECTION.offers.filter(o => {
    const [oStore, oKind, oName, oSec, , oSys, oDeck, oStatus, oShare, , , wid, oAcq, , oPrec] = o;
    if (oStatus !== "owned" && !kind) {
      if (!q && oStatus === "historical") return false;
    }
    if (store && oStore !== store) return false;
    if (kind === "game" && oKind !== "game" && oKind !== "edition_bundle") return false;
    if (kind && kind !== "game" && oKind !== kind) return false;
    if (fShare && oShare === "none") return false;
    if (share === "any" && oShare === "none") return false;
    if (share && share !== "any" && oShare !== share) return false;
    if (fMac && !(oSys ?? []).includes("macOS")) return false;
    if (fDeck && oDeck !== "verified" && oDeck !== "playable") return false;
    const w = wid ? WORK_BY_ID.get(wid) : null;
    if (fAwarded && (!w || w.noms === 0)) return false;
    if (system && !(oSys ?? []).includes(system)) return false;
    if (acqYear) {
      if (acqYear === "dated" && !oAcq) return false;
      else if (acqYear === "switch_order" && oPrec !== "purchase_order") return false;
      else if (acqYear === "older" && (!oAcq || Number(oAcq.slice(0, 4)) > 2017)) return false;
      else if (!["dated", "switch_order", "older"].includes(acqYear) && (!oAcq || !oAcq.startsWith(acqYear))) return false;
    }
    if (tokens.length) {
      const hay = normSearch([oName, oSec, w?.title].filter(Boolean).join(" "));
      if (!tokens.every(t => hay.includes(t))) return false;
    }
    return true;
  });

  if (sort === "acq_desc" || sort === "acq_asc") {
    const dir = sort === "acq_desc" ? 1 : -1;
    matchedOffers.sort((a, b) => {
      const ba = a[12] ? 0 : a[13] != null ? 1 : 2;
      const bb = b[12] ? 0 : b[13] != null ? 1 : 2;
      if (ba !== bb) return ba - bb;
      if (ba === 0) return dir * b[12].localeCompare(a[12]) || a[2].localeCompare(b[2], "zh-CN");
      if (ba === 1) return dir * (a[13] - b[13]);
      return a[2].localeCompare(b[2], "zh-CN");
    });
  } else if (sort === "newest") {
    matchedOffers.sort((a, b) => Number(!a[4]) - Number(!b[4]) || (b[4] ?? 0) - (a[4] ?? 0) || a[2].localeCompare(b[2], "zh-CN"));
  } else if (sort === "title") {
    matchedOffers.sort((a, b) => a[2].localeCompare(b[2], "zh-CN"));
  }

  const pg = paginateList(matchedOffers, params.get("page"), 50);
  $("#coll-count").innerHTML = `共筛选出 <strong>${fmtNum(pg.total)}</strong> 个已入库条目`;
  const rowsHtml = pg.slice.map(o => {
    const [oStore, oKind, oName, oSec, oYear, oSys, oDeck, oStatus, oShare, oUrl, oCov, wid, oAcq, oOrd, oPrec, oEd] = o;
    const thumb = coverUrl(oCov, "card");
    const shareTag = oShare !== "none"
      ? `<span class="badge badge-share">★ ${esc(SHARE_LABELS[oShare] || oShare)}</span>`
      : oStatus === "borrowed_family" ? `<span class="badge badge-subtle">家庭借入</span>`
      : oStatus === "historical" ? `<span class="badge badge-subtle">历史记录</span>`
      : oKind === "demo" ? `<span class="badge badge-nom">仅试玩/测试</span>`
      : `<span class="badge badge-owned">已拥有</span>`;
    return `<tr>
      <td>
        <div class="table-work-cell">
          ${thumb ? `<img class="table-thumb" src="${esc(thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}
          <span class="table-title-stack">
            ${wid ? `<a href="#work?id=${encodeURIComponent(wid)}"><strong>${esc(oName)}</strong></a>` : `<strong>${esc(oName)}</strong>`}
            ${oSec || oEd ? `<small>${esc([oEd, oSec].filter(Boolean).join(" · "))}</small>` : ""}
          </span>
        </div>
      </td>
      <td><strong>${esc(COLLECTION.stores[oStore] || oStore)}</strong><br><small style="color:#64748b">${esc((oSys ?? []).join(" / ") || "—")}</small></td>
      <td>
        <span class="badge ${oKind === "demo" ? "badge-nom" : "badge-subtle"}">${esc(OFFER_KIND_LABELS[oKind] || oKind)}</span>
        ${oDeck === "verified" ? `<span class="badge badge-deck">Deck 绿标</span>` : ""}
      </td>
      <td style="white-space:nowrap;font-variant-numeric:tabular-nums;font-size:0.84rem">${esc(formatAcqLabel(oAcq, oOrd, oPrec, false))}</td>
      <td>${shareTag}</td>
      <td>${oUrl ? `<a href="${esc(oUrl)}" target="_blank" rel="noopener noreferrer">商店页面 ↗</a>` : `<span>${oYear ?? "—"}</span>`}</td>
    </tr>`;
  }).join("");

  $("#coll-results").innerHTML = pg.slice.length
    ? `<div class="data-table-wrap"><table class="data-table">
        <thead><tr><th>条目名称与对应版本</th><th>所属平台与该版系统</th><th>内容类型</th><th>入库时间</th><th>持有与共享状态</th><th>商店链接</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table></div>`
    : `<div class="empty-state">没有符合条件的平台条目。</div>`;

  renderPagination($("#coll-pagination"), pg.page, pg.totalPages, nextP => {
    const next = new URLSearchParams(params);
    next.set("mode", "offers");
    next.set("page", String(nextP));
    navigate("collection", next, false);
  });
}

function syncCollFromForm() {
  const form = $("#coll-form");
  const next = new URLSearchParams();
  if (collMode === "offers") next.set("mode", "offers");
  const q = form.elements.q.value.trim();
  if (q) next.set("q", q);
  for (const sel of ["store", "share", "kind", "system", "acq_year"]) {
    if (form.elements[sel].value) next.set(sel, form.elements[sel].value);
  }
  for (const cb of ["shareable", "mac", "deck", "awarded"]) {
    if (form.elements[cb].checked) next.set(cb, "1");
  }
  const sort = $("#coll-sort").value;
  if (sort && sort !== "acq_desc") next.set("sort", sort);
  navigate("collection", next, true);
}

/* ==================== 4. UNIFIED WORK DETAIL VIEW ==================== */
async function renderWorkDetail(workId) {
  const container = $("#work-detail-container");
  container.innerHTML = `<div class="empty-state">正在读取游戏详情…</div>`;

  let summary = WORK_BY_ID.get(workId);
  if (!summary && !VN_LOADED) {
    await ensureVnLoaded();
    summary = WORK_BY_ID.get(workId);
  }
  if (!summary) {
    container.innerHTML = `<div class="detail-back-bar"><a href="${esc(lastListHash)}">← 返回列表</a></div><div class="empty-state">未找到编号为 ${esc(workId)} 的游戏记录。</div>`;
    return;
  }

  const [detail] = await Promise.all([
    fetchWorkDetail(workId, summary.shard),
    summary.noms > 0 ? ensureAwardsLoaded() : Promise.resolve(),
  ]);

  if (!detail) {
    container.innerHTML = `<div class="detail-back-bar"><a href="${esc(lastListHash)}">← 返回列表</a></div><div class="empty-state">详情数据暂不可读。</div>`;
    return;
  }

  const heroCov = coverUrl(detail.cov || summary.cov, "hero");
  const mono = esc(monogramText(detail.t));
  const otherNames = [detail.orig, detail.en, detail.ja, ...(detail.aliases ?? [])].filter(x => x && x !== detail.t);
  const uniqNames = [...new Set(otherNames)];

  const ownVers = summary.ownVers ?? [];
  const borrowedOnly = !ownVers.length && (summary.borrowedVers?.length > 0);
  const deckOwned = ownVers.find(v => v[3] === "verified" || v[3] === "playable")?.[3];

  const badges = [
    awardBadgeHtml(summary.wins, summary.noms, summary.awMask),
    shareBadgeFromVers(ownVers, borrowedOnly),
    !ownVers.some(v => v[0] === "steam") ? steamStoreLinkHtml(summary, false) : "",
    detail.addon_only?.length ? `<span class="badge badge-nom">仅持有${detail.addon_only.map(k => OFFER_KIND_LABELS[k] || k).join("/")} (未拥有本体)</span>` : "",
    deckOwned === "verified" ? `<span class="badge badge-deck">已拥有版 Steam Deck 验证</span>` : deckOwned === "playable" ? `<span class="badge badge-subtle">已拥有版 Steam Deck 可玩</span>` : "",
    detail.mc ? `<span class="badge badge-subtle">Metacritic ${detail.mc}</span>` : "",
    detail.spct != null ? `<span class="badge badge-subtle">Steam 好评 ${detail.spct}% (${fmtNum(detail.scnt)})</span>` : "",
    detail.hltb ? `<span class="badge badge-subtle">主线通关约 ${detail.hltb.toFixed(1)} 小时</span>` : "",
  ].filter(Boolean).join("");

  const ownedSummaryLine = ownVers.length
    ? ownVers.map(v => `${v[7]}（支持 ${v[1].join(" / ")}${v[2] !== "none" ? ` · ★${SHARE_LABELS[v[2]] || v[2]}` : ""} · ${formatAcqLabel(v[4], v[5], v[6], false)}）`).join("；")
    : detail.addon_only?.length
      ? `未拥有游戏本体（账号内仅有 ${detail.addon_only.map(k => OFFER_KIND_LABELS[k] || k).join("、")}）`
      : borrowedOnly
        ? "通过 Steam 家庭共享借入可玩（非本人账号购买）"
        : "尚未入库";

  // 1. Store Offers & Personal Collection Panel (includes 4-state live Steam status!)
  let offersHtml = "";
  if (detail.offers?.length) {
    const oRows = detail.offers.map(o => {
      const saleSt = o.sale || (o.delisted ? "delisted" : "live");
      const storeTag = saleSt === "delisted" ? ` <span class="badge badge-delisted">已下架</span>`
        : saleSt === "upcoming" ? ` <span class="badge badge-upcoming">未发售</span>`
        : saleSt === "cn_locked" ? ` <span class="badge badge-cn-locked">锁国区</span>`
        : "";
      let statusBadge = "";
      if (o.status === "unowned") {
        statusBadge = saleSt === "delisted" ? `<span class="badge badge-delisted">未拥有 · Steam 已下架</span>`
          : saleSt === "upcoming" ? `<span class="badge badge-upcoming">未拥有 · Steam 未发售</span>`
          : saleSt === "cn_locked" ? `<span class="badge badge-cn-locked">未拥有 · Steam 在售 (锁国区)</span>`
          : `<span class="badge badge-steam-link">未拥有 · Steam 在售</span>`;
      } else if (o.share && o.share !== "none") {
        statusBadge = `<span class="badge badge-share">★ ${esc(SHARE_LABELS[o.share] || o.share)}</span>`;
      } else if (o.status === "borrowed_family") {
        statusBadge = `<span class="badge badge-subtle">家庭共享借入</span>`;
      } else if (o.status === "historical") {
        statusBadge = `<span class="badge badge-subtle">历史记录</span>`;
      } else if (o.kind === "demo") {
        statusBadge = `<span class="badge badge-nom">仅试玩/测试</span>`;
      } else {
        statusBadge = `<span class="badge badge-owned">已拥有</span>`;
      }

      const acqCell = o.status === "unowned" ? "—" : formatAcqLabel(o.acq, o.ord, o.prec, false);
      const roleNote = o.role === "included_work" ? "合集收录" : (OFFER_KIND_LABELS[o.kind] || o.kind);
      return `<tr>
        <td><strong>${esc(o.name)}</strong>${storeTag}</td>
        <td>${esc(o.edition || "附加内容 / 试玩")}</td>
        <td>${esc(CATALOG.stores[o.store] || o.store)}</td>
        <td>${esc(roleNote)}</td>
        <td>${esc((o.systems ?? []).join(" / ")) || "—"}</td>
        <td style="white-space:nowrap;font-variant-numeric:tabular-nums">${esc(acqCell)}</td>
        <td>${statusBadge}</td>
        <td>${o.url ? `<a href="${esc(o.url)}" target="_blank" rel="noopener noreferrer">打开商店 ↗</a>` : "—"}</td>
      </tr>`;
    }).join("");
    offersHtml = `<section class="panel-box">
      <h2>商店版本与个人收藏明细 (${detail.offers.length} 项)</h2>
      <div class="data-table-wrap"><table class="data-table">
        <thead><tr><th>商店条目名称</th><th>对应版本</th><th>商店平台</th><th>发行形式</th><th>该版本支持系统</th><th>入库时间</th><th>收藏与在售状态</th><th>商店链接</th></tr></thead>
        <tbody>${oRows}</tbody>
      </table></div>
    </section>`;
  }

  // 2. Awards History Panel (Grouped by Ceremony / Series with Summary Ribbon)
  let awardsHtml = "";
  if (detail.awards?.length && AWARDS) {
    const rawRecs = detail.awards.map(idx => AWARDS.records[idx]).filter(Boolean);
    const winCnt = rawRecs.filter(r => r[8] === "winner" || r[8] === "inductee").length;
    const mentionCnt = rawRecs.filter(r => r[8] === "honorable_mention" || r[8] === "jury_selection").length;
    const nomCnt = rawRecs.length - winCnt - mentionCnt;
    const byEdGroup = new Map();
    const seriesSeen = new Set();
    for (const r of rawRecs) {
      const ed = AWARDS.editions[r[0]];
      const [eid, sid] = ed;
      seriesSeen.add(sid);
      if (!byEdGroup.has(eid)) byEdGroup.set(eid, { ed, list: [] });
      byEdGroup.get(eid).list.push(r);
    }
    const groupsHtml = [...byEdGroup.values()].map(({ ed, list }) => {
      const [eid, sid, yr, edLbl, hname] = ed;
      const sr = SERIES_BY_ID.get(sid);
      const headTitle = sid === "ludum-dare"
        ? `${edLbl} (${yr}) · ${sr?.name || sid}${hname?.includes("主题") ? " · " + hname.split("·").slice(1).join("·").trim() : ""}`
        : `${edLbl} ${sr?.name || sid}`;
      const itemsHtml = list.map(r => {
        const [, catZh, catOrig, dom, , , , roleNote, res, place, tied, score, curl] = r;
        const isWin = res === "winner" || res === "inductee";
        const rankText = place
          ? `${isWin ? "🏆 " : ""}第 ${place} 名${tied ? " (并列)" : ""}`
          : `${isWin ? "🏆 " : ""}${RESULT_LABELS[res] || res}`;
        return `<li class="nominee-item${isWin ? " is-winner" : ""}">
          <div>
            <strong>${esc(catZh)}</strong> ${catOrig ? `<small style="color:#64748b">(${esc(catOrig)})</small>` : ""}
            <span class="badge badge-subtle" style="margin-left:6px">${esc(AWARDS.domains[dom] || "")}</span>
            ${roleNote ? `<div style="font-size:0.78rem;color:#475569;margin-top:2px">${esc(roleNote)}</div>` : ""}
          </div>
          <div style="text-align:right;flex-shrink:0">
            <span class="badge ${resultBadgeClass(res, place)}">${esc(rankText)}</span>
            ${score ? `<div class="nominee-score">${esc(score)} 分</div>` : ""}
            ${curl ? `<div style="margin-top:2px;font-size:0.73rem"><a href="${esc(curl)}" target="_blank" rel="noopener noreferrer">来源 ↗</a></div>` : ""}
          </div>
        </li>`;
      }).join("");
      return `<div class="award-series-group">
        <div class="award-series-group-head">
          <a href="#awards?mode=explorer&series=${encodeURIComponent(sid)}&edition=${encodeURIComponent(eid)}"><strong>${esc(headTitle)}</strong></a>
          <span style="font-size:0.78rem;color:#64748b">查看当届完整榜单 →</span>
        </div>
        <ul class="nominee-list">${itemsHtml}</ul>
      </div>`;
    }).join("");

    awardsHtml = `<section class="panel-box">
      <h2>获奖与提名记录 (${rawRecs.length} 项)</h2>
      <div class="award-summary-bar">
        <span>涉及 <strong>${seriesSeen.size}</strong> 个奖项系列：</span>
        ${winCnt > 0 ? `<span class="badge badge-gold">🏆 获奖 / 榜首 ×${winCnt}</span>` : ""}
        ${nomCnt > 0 ? `<span class="badge badge-nom">提名 / 入围 ×${nomCnt}</span>` : ""}
        ${mentionCnt > 0 ? `<span class="badge badge-mention">荣誉提及 / 推荐 ×${mentionCnt}</span>` : ""}
      </div>
      ${groupsHtml}
    </section>`;
  }

  // 3. Editions & Related Works Panel
  let editionsHtml = "";
  if (detail.editions?.length > 1 || detail.rels?.length) {
    const edItems = (detail.editions ?? []).map(([ename, ekind, edate]) =>
      `<li><strong>${esc(ename)}</strong> · <span style="color:#475569">${esc(EDITION_KIND_LABELS[ekind] || ekind)}</span>${edate ? ` (${esc(edate)})` : ""}</li>`
    ).join("");
    const relItems = (detail.rels ?? []).map(([targetId, targetTitle, relKey, inv]) => {
      const label = REL_LABELS[relKey]?.[inv] || "关联游戏";
      return `<li><span class="badge badge-subtle">${esc(label)}</span> <a href="#work?id=${encodeURIComponent(targetId)}"><strong>${esc(targetTitle)}</strong></a></li>`;
    }).join("");
    editionsHtml = `<section class="panel-box">
      <h2>包含版本与系列关联</h2>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px">
        ${edItems ? `<div><h3 style="font-size:0.95rem;margin:0 0 8px">游戏版本</h3><ul style="margin:0;padding-left:18px">${edItems}</ul></div>` : ""}
        ${relItems ? `<div><h3 style="font-size:0.95rem;margin:0 0 8px">重做、续作与扩展</h3><ul style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px">${relItems}</ul></div>` : ""}
      </div>
    </section>`;
  }

  // 4. External Catalogs Panel
  let extHtml = "";
  if (detail.ext?.length) {
    const extLabels = {
      igdb: "IGDB", steam_app: "Steam 商店", vndb: "VNDB",
      wikidata: "Wikidata", thinky: "Thinky Games", eshop: "Nintendo 编号",
      gog: "GOG 编号", epic: "Epic 编号", dice: "D.I.C.E. 页面", xbox_bigid: "Xbox 编号",
      ldjam: "Ludum Dare 参赛页",
    };
    const links = detail.ext.map(([prov, eid, eurl]) => {
      const text = `${extLabels[prov] || prov}: ${eid}`;
      return eurl
        ? `<a class="badge badge-subtle" style="padding:5px 10px" href="${esc(eurl)}" target="_blank" rel="noopener noreferrer">${esc(text)} ↗</a>`
        : `<span class="badge badge-subtle" style="padding:5px 10px">${esc(text)}</span>`;
    }).join(" ");
    extHtml = `<section class="panel-box"><h2>外部数据库与商店链接</h2><div style="display:flex;gap:8px;flex-wrap:wrap">${links}</div></section>`;
  }

  container.innerHTML = `
    <div class="detail-back-bar"><a href="${esc(lastListHash)}">← 返回上一列表</a></div>
    <div class="detail-hero">
      <div class="detail-cover-box">
        ${heroCov ? `<img src="${esc(heroCov)}" data-mono="${mono}" alt="" referrerpolicy="no-referrer">` : `<span class="monogram">${mono}</span>`}
      </div>
      <div class="detail-main-info">
        <h1>${esc(detail.t)}</h1>
        ${uniqNames.length ? `<p class="detail-subtitles">${esc(uniqNames.join(" / "))}</p>` : ""}
        <div class="detail-badges">${badges}</div>
        <dl class="kv-grid">
          <div><dt>首发日期</dt><dd>${esc(detail.date || summary.year || "未公开")}</dd></div>
          <div><dt>开发团队</dt><dd>${esc((detail.devs ?? []).join("、") || "未注明")}</dd></div>
          <div><dt>发行方</dt><dd>${esc((detail.pubs ?? []).join("、") || "未注明")}</dd></div>
          <div><dt>游戏类型</dt><dd>${esc((detail.genres ?? []).join("、") || "电子游戏")}</dd></div>
          <div style="grid-column: 1 / -1"><dt>全平台发行范围</dt><dd>${esc((detail.plats ?? []).join(" · ") || "未公开")}</dd></div>
          <div style="grid-column: 1 / -1"><dt>个人收藏版本</dt><dd class="owned-kv-highlight">${esc(ownedSummaryLine)}</dd></div>
        </dl>
      </div>
    </div>
    <div class="detail-panels">
      ${offersHtml}
      ${awardsHtml}
      ${editionsHtml}
      ${extHtml}
    </div>
  `;
}

/* ==================== 5. ABOUT VIEW ==================== */
function renderAbout() {
  const s = CATALOG.stats;
  $("#about-content").innerHTML = `
    <section class="panel-box">
      <h2>Steam 动态在售状态、改名合集识别与精确对齐</h2>
      <p>全库整理了 <strong>${fmtNum(s.total_works)}</strong> 款游戏，通过制作团队与作者核验排除重名干扰，并按日动态刷新 Steam 国区与外区商店状态：</p>
      <ul>
        <li><strong>四态动态标记</strong>：自动向 Steam 官方商店接口核验全部关联商品，区分「国区在售」「在售（锁国区）」「未发售 / 即将推出」与「已下架 / 停售」。</li>
        <li><strong>改名、复刻、参赛原型与合集收录对齐</strong>：针对颁奖或参赛时的名称与当前 Steam 商店名不同的情况（如原地改名的《Counter-Strike 2》《PUBG》《Overwatch》，由 Ludum Dare 参赛原型发展为商业版的《Inscryption》《Broforce》《Mini Metro》，以及塞进多合一合集发行的《Halo: The Master Chief Collection》《UNCHARTED: 盗贼传奇合辑》《BALDR SKY》《逆转裁判三部曲》等），均已关联至对应作品。</li>
        <li><strong>按具体商店版本对称筛选</strong>：目前全部有奖记录作品中，已在 Steam 发行或开启商店页的共 <strong>${fmtNum(s.awarded_steam_works)}</strong> 款（已拥有 Steam 版 <strong>${fmtNum(s.awarded_steam_owned)}</strong> 款；尚未拥有 Steam 版 <strong>${fmtNum(s.awarded_steam_unowned)}</strong> 款，其中当前在售可入 <strong>${fmtNum(s.awarded_steam_unowned_live ?? 0)}</strong> 款、未发售 <strong>${fmtNum(s.awarded_steam_unowned_upcoming ?? 0)}</strong> 款、已下架 <strong>${fmtNum(s.awarded_steam_unowned_delisted ?? 0)}</strong> 款）。</li>
      </ul>
    </section>
    <section class="panel-box">
      <h2>版本级个人收藏与入库日期</h2>
      <p>个人收藏由本机每日定时同步七个数字平台（Steam、Nintendo、PlayStation、GOG、Epic Games Store、EA app、Xbox），导出前自动过滤全部账号 ID 与隐私信息：</p>
      <ul>
        <li><strong>按所持具体版本过滤系统与共享</strong>：目前拥有 macOS 原生版共 <strong>${fmtNum(s.mac_owned_works)}</strong> 款，其中可家庭共享或无 DRM 的 Mac 版共 <strong>${fmtNum(s.mac_shareable_works)}</strong> 款；免费试玩版、开发工具、单独持有的 DLC、原声带与家庭借入均与本人拥有的 <strong>${fmtNum(s.owned_works)}</strong> 款游戏分开计算。</li>
        <li><strong>入库日期与购入顺位</strong>：Steam 历史授权记录与 GOG、Epic、Xbox 购买记录直接提取精确到日的入库日期（共 <strong>${fmtNum(s.dated_owned_works)}</strong> 款）；Switch 虚拟游戏卡保留官方购入顺位，无确切日期的早期条目如实留空。</li>
      </ul>
    </section>
    <section class="panel-box">
      <h2>历届奖项与创作赛事收录范围</h2>
      <p>共整理五大分组 <strong>${fmtNum(s.award_series)}</strong> 个游戏奖项与创作赛事系列、<strong>${fmtNum(s.award_editions)}</strong> 届共 <strong>${fmtNum(s.award_records)}</strong> 条获奖、提名入围与荣誉提及记录：</p>
      <ul>
        <li>涵盖 TGA（含前身 Spike VGA）、D.I.C.E.、GDCA（含前身 Spotlight 与历届 Honorable Mentions）、BAFTA、金摇杆，独立与解谜叙事领域的 IGF（含全部 Honorable Mentions）、IndieCade、Ludum Dare（自 2002 年 LD0 至 LD60 共 63 届完整档案）、Thinky、IFComp、XYZZY，日本游戏大赏、文化厅媒体艺术祭、Fami 通大赏，视觉小说领域的萌系大赏与 Getchu 大赏（21 届全榜），以及世界电子游戏名人堂、雨果奖、星云奖、皮博迪奖与 Steam 大奖。</li>
      </ul>
    </section>
  `;
}

/* ==================== ROUTER & WIRING ==================== */
function navigate(view, params = new URLSearchParams(), replace = false) {
  const qs = params.toString();
  const nextHash = `#${view}${qs ? `?${qs}` : ""}`;
  if (replace) history.replaceState(null, "", nextHash);
  else location.hash = nextHash;
  void route(replace);
}

async function route(keepScroll = false) {
  const raw = location.hash.slice(1) || "catalog";
  const [viewName, queryStr = ""] = raw.split("?");
  const view = ["catalog", "awards", "collection", "work", "about"].includes(viewName) ? viewName : "catalog";
  const params = new URLSearchParams(queryStr);

  for (const v of ["catalog", "awards", "collection", "work", "about"]) {
    $(`#view-${v}`).hidden = v !== view;
  }
  $$(".main-nav a").forEach(a => {
    if (a.dataset.nav === view) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });

  if (view === "catalog") await renderCatalog(params);
  else if (view === "awards") {
    await ensureAwardsLoaded();
    renderAwardsView(params);
  } else if (view === "collection") {
    await ensureCollectionLoaded();
    renderCollectionView(params);
  } else if (view === "work") {
    await renderWorkDetail(params.get("id") || "");
  } else if (view === "about") {
    renderAbout();
  }

  if (!keepScroll) window.scrollTo({ top: 0, behavior: "instant" });
}

async function boot() {
  try {
    CATALOG = await loadJson("./data/catalog.json");
    MAINSTREAM_WORKS = CATALOG.works.map(r => hydrateWork(r, false));
    ALL_WORKS = MAINSTREAM_WORKS;
    for (const w of MAINSTREAM_WORKS) WORK_BY_ID.set(w.id, w);
    initCatalogFilters();

    const catForm = $("#catalog-form");
    let qTimer;
    catForm.elements.q.addEventListener("input", e => {
      if (e.isComposing) return;
      clearTimeout(qTimer);
      qTimer = setTimeout(() => syncCatalogFromForm(e.target), 160);
    });
    catForm.elements.q.addEventListener("compositionend", e => syncCatalogFromForm(e.target));
    catForm.addEventListener("change", e => { if (e.target.name !== "q") syncCatalogFromForm(e.target); });
    catForm.addEventListener("submit", e => e.preventDefault());
    catForm.addEventListener("reset", e => {
      e.preventDefault();
      navigate("catalog", catalogScope === "all" ? new URLSearchParams("scope=all") : new URLSearchParams(), false);
    });
    $("#cat-sort").addEventListener("change", () => syncCatalogFromForm());

    $$("[data-scope]").forEach(btn => btn.addEventListener("click", () => {
      catalogScope = btn.dataset.scope;
      syncCatalogFromForm();
    }));
    $$("[data-layout]").forEach(btn => btn.addEventListener("click", () => {
      currentLayout = btn.dataset.layout;
      $$("[data-layout]").forEach(b => b.classList.toggle("active", b.dataset.layout === currentLayout));
      void route(true);
    }));

    $$("[data-award-mode]").forEach(btn => btn.addEventListener("click", () => {
      const m = btn.dataset.awardMode;
      navigate("awards", m === "explorer" ? new URLSearchParams("mode=explorer") : new URLSearchParams(), false);
    }));
    const awForm = $("#award-form");
    awForm.elements.q.addEventListener("input", e => {
      if (e.isComposing) return;
      clearTimeout(qTimer);
      qTimer = setTimeout(() => syncAwardsFromForm("q"), 160);
    });
    awForm.addEventListener("change", e => { if (e.target.name !== "q") syncAwardsFromForm(e.target.name); });
    awForm.addEventListener("submit", e => e.preventDefault());
    awForm.addEventListener("reset", e => {
      e.preventDefault();
      navigate("awards", new URLSearchParams("mode=explorer"), false);
    });

    $$("[data-coll-mode]").forEach(btn => btn.addEventListener("click", () => {
      collMode = btn.dataset.collMode;
      syncCollFromForm();
    }));
    const collForm = $("#coll-form");
    collForm.elements.q.addEventListener("input", e => {
      if (e.isComposing) return;
      clearTimeout(qTimer);
      qTimer = setTimeout(syncCollFromForm, 160);
    });
    collForm.addEventListener("change", e => { if (e.target.name !== "q") syncCollFromForm(); });
    collForm.addEventListener("submit", e => e.preventDefault());
    collForm.addEventListener("reset", e => {
      e.preventDefault();
      navigate("collection", collMode === "offers" ? new URLSearchParams("mode=offers") : new URLSearchParams(), false);
    });
    $("#coll-sort").addEventListener("change", syncCollFromForm);

    window.addEventListener("hashchange", () => void route(false));
    await route(false);
  } catch (err) {
    $("#cat-results").innerHTML = `<div class="empty-state">加载数据库索引失败：${esc(err.message)}</div>`;
  }
}

void boot();
