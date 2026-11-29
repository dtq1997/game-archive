import { coverUrl, fallbackCoverUrl, iconUrl, monogramText } from "./cdn.js?v=20261129-6";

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
  inductee: "永久收藏 / 名人堂",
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
  dlc_substantive: "实质性 DLC",
  dlc_minor: "非实质性 DLC",
  soundtrack: "原声音轨",
  demo: "试玩 / 测试版",
  other: "其他",
};

const ADDON_KIND_BADGES = {
  dlc_substantive: ["实质性 DLC", "badge-dlc"],
  soundtrack: ["原声音轨 · Music", "badge-music"],
  dlc_minor: ["非实质性 DLC", "badge-subtle"],
};

let CATALOG = null;
let LIVE = null;
let AWARDS = null;
let COLLECTION = null;
let ADDONS = null;
let VN_LOADED = false;
let ALL_WORKS = [];
let MAINSTREAM_WORKS = [];
let WORK_BY_ID = new Map();
const SHARD_CACHE = new Map();
const STEAM_URL_AID_RE = /store\.steampowered\.com\/app\/(\d+)/;

let currentLayout = "grid";
let awardMode = "overview";
let collMode = "works";
let lastListHash = "#catalog";

async function loadJson(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`HTTP ${res.status} loading ${path}`);
  return res.json();
}

/**
 * Resolve real-time Steam metrics & price for an AppID with exact-second sale expiration guard.
 * Tuple in LIVE.steam[appid]:
 *   [0:st_code, 1:cur(0=free,1=CNY,2=USD,3=noprice), 2:final_cents, 3:spct, 4:scnt,
 *    5:deck_code(0=none,1=playable,2=verified), 6:orig_cents, 7:disc_pct, 8:end_ts, 9:low_flag]
 */
function getLiveSteam(aid) {
  if (!LIVE?.steam || !aid) return null;
  const row = LIVE.steam[String(aid)];
  if (!row) return null;
  const stCode = row[0] ?? 1;
  const cur = row[1] ?? 3;
  let finalCents = row[2] ?? 0;
  const spct = row[3] || null;
  const scnt = row[4] || null;
  const deck = row[5] === 2 ? "verified" : row[5] === 1 ? "playable" : null;
  let origCents = row[6] ?? 0;
  let discPct = row[7] ?? 0;
  let endTs = row[8] ?? 0;
  let lowFlag = row[9] ?? 0;

  if (discPct > 0 && endTs > 0 && endTs <= Math.floor(Date.now() / 1000)) {
    finalCents = origCents > 0 ? origCents : finalCents;
    origCents = 0;
    discPct = 0;
    endTs = 0;
    lowFlag = 0;
  }
  return { stCode, cur, finalCents, origCents, discPct, endTs, lowFlag, spct, scnt, deck };
}

function fmtPrice(cur, cents) {
  if (cur === 0) return "免费";
  if (cur === 3 || cents == null || cents <= 0) return "";
  const v = cents / 100;
  if (cur === 1) return `¥${Number.isInteger(v) ? v : v.toFixed(2).replace(/0$/, "")}`;
  if (cur === 2) return `$${v.toFixed(2)}`;
  return "";
}

function fmtSaleEnd(endTs) {
  if (!endTs) return "";
  const d = new Date(endTs * 1000);
  const pad = n => String(n).padStart(2, "0");
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function normCnyCents(ls) {
  if (!ls || (ls.stCode !== 1 && ls.stCode !== 4)) return null;
  if (ls.cur === 0) return 0;
  if (ls.cur === 1 && ls.finalCents > 0) return ls.finalCents;
  if (ls.cur === 2 && ls.finalCents > 0) return Math.round(ls.finalCents * 7.2);
  return null;
}

function extractSteamAid(url) {
  const m = url ? STEAM_URL_AID_RE.exec(url) : null;
  return m ? Number(m[1]) : null;
}

function applyLiveToWork(w) {
  if (!LIVE || !w) return w;
  const lw = LIVE.works?.[w.id];
  if (lw) {
    if (lw.mc != null) w.mc = lw.mc;
    if (lw.oc != null) w.oc = lw.oc;
    if (lw.vn != null) {
      w.vndb_v = lw.vnv ?? w.vndb_v;
      if ((lw.vnv ?? 99) >= 15) w.vndb = lw.vn;
    }
    if (lw.thinky != null) w.thinky = lw.thinky ? 1 : 0;
    w.liveExtra = lw;
  }
  if (w.st?.[0]) {
    const ls = getLiveSteam(w.st[0]);
    if (ls) {
      w.st[1] = ls.stCode;
      if (ls.spct != null) w.spct = ls.spct;
      if (ls.scnt != null) w.scnt = ls.scnt;
      if (ls.deck === "verified") w.deck = "verified";
      else if (!w.deck && ls.deck === "playable") w.deck = "playable";
    }
  }
  return w;
}

/*
 * Version tuple v:
 *   [0:store, 1:systems, 2:share_mode, 3:deck_st, 4:acquired_at, 5:acquired_order, 6:acq_prec, 7:edition_label, 8:own_st, 9:prod_kind]
 * Steam availability tuple st:
 *   [0:best_appid, 1:status_code (1=live, 2=delisted, 3=upcoming, 4=cn_locked), 2:via_role (0=standalone, 1=compilation),
 *    3:note_label, 4:steam_systems, 5:steam_prod_code (0=game, 1=dlc, 2=music)]
 */
function hydrateWork(row, isVnSpecialist = false) {
  if (isVnSpecialist) {
    const [id, title, subtitle, year, cov, dev, plats, shard, vndb] = row;
    return {
      id, title, subtitle, year, cov, icon: null,
      genres: ["视觉小说"], plats: plats ?? [], dev,
      wins: 0, noms: 0, vers: [], ownVers: [], borrowedVers: [],
      deck: null, spct: null, scnt: null, mc: null, oc: null, vndb: vndb ?? null, vndb_v: null, thinky: 0,
      liveExtra: null, shard, st: null, awMask: 0, hl: [],
      tier: "specialist_vn",
      search: normSearch([title, subtitle, dev].filter(Boolean).join(" ")),
    };
  }
  const [id, title, subtitle, year, cov, icon, genres, plats, dev, wins, noms, vers, deck, spct, mc, shard, st, awMask, hl, scnt, vndb, thinky] = row;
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
    deck, spct, scnt: scnt ?? null, mc, oc: null,
    vndb: vndb ?? null, vndb_v: null, thinky: thinky ? 1 : 0,
    liveExtra: null, shard, st: st ?? null,
    awMask: awMask ?? 0,
    hl: hlList,
    tier: "mainstream",
    search: normSearch([title, subtitle, dev, stNote, ...hlList, ...(genres ?? [])].filter(Boolean).join(" ")),
  };
}

function hydrateAddon(row) {
  const [extId, store, kind, name, secName, year, saleCode, ownSt, acqAt, parentWid, systems, cov, nonSteamUrl] = row;
  const parent = WORK_BY_ID.get(parentWid) || null;
  const url = store === "steam" ? `https://store.steampowered.com/app/${extId}/` : (nonSteamUrl || null);
  const ls = store === "steam" ? getLiveSteam(extId) : null;
  return {
    id: `${store}:${extId}:${parentWid}`,
    extId, store, kind, name, secName: secName || null,
    year: year ?? parent?.year ?? null,
    saleCode: ls?.stCode ?? saleCode ?? 1,
    spct: ls?.spct ?? null,
    scnt: ls?.scnt ?? null,
    ownSt: ownSt || null,
    acqAt: acqAt || null,
    parentWid, parent,
    systems: systems ?? ["Windows"],
    cov: cov || parent?.cov || null,
    url,
    search: normSearch([name, secName, parent?.title, parent?.subtitle, parent?.dev].filter(Boolean).join(" ")),
  };
}

function matchesHonor(w, honor) {
  if (!honor) return true;
  if (!w) return false;
  if (honor === "any_award") return w.noms > 0;
  if (honor === "winner") return w.wins > 0;
  if (honor === "finalist") return (w.awMask & 2) !== 0;
  if (honor === "mention") return (w.awMask & 4) !== 0;
  if (honor === "multi") return w.wins >= 2;
  if (honor === "steam_overwhelming") return (w.spct ?? 0) >= 95 && (w.scnt ?? 0) >= 500;
  if (honor === "mc_90") return (w.mc ?? 0) >= 90;
  if (honor === "mc_85") return (w.mc ?? 0) >= 85;
  if (honor === "oc_90") return (w.oc ?? 0) >= 90;
  if (honor === "oc_85") return (w.oc ?? 0) >= 85;
  if (honor === "vndb_85") return (w.vndb ?? 0) >= 850;
  if (honor === "vndb_80") return (w.vndb ?? 0) >= 800;
  if (honor === "thinky") return Boolean(w.thinky);
  if (honor === "recognized_any") {
    return w.noms > 0
      || ((w.spct ?? 0) >= 95 && (w.scnt ?? 0) >= 500)
      || (w.mc ?? 0) >= 85
      || (w.oc ?? 0) >= 85
      || (w.vndb ?? 0) >= 800
      || Boolean(w.thinky);
  }
  return true;
}

function matchesYearFilter(yr, yearParam) {
  if (!yearParam) return true;
  if (!yr) return false;
  if (yearParam.startsWith("decade:")) {
    const dec = yearParam.slice(7);
    if (dec === "2020s") return yr >= 2020;
    if (dec === "2010s") return yr >= 2010 && yr <= 2019;
    if (dec === "2000s") return yr >= 2000 && yr <= 2009;
    if (dec === "1990s") return yr >= 1990 && yr <= 1999;
    if (dec === "classic") return yr < 1990;
    return true;
  }
  return yr === Number(yearParam);
}

/**
 * Filter concrete playable versions v of game w that satisfy all active predicates simultaneously.
 */
function matchingVersions(w, pred = {}) {
  const pool = pred.onlyBorrowed ? w.borrowedVers : w.ownVers;
  if (!pool.length) return [];
  return pool.filter(v => {
    const [store, systems, share, deck, acq, , prec, , , prodKind] = v;
    if (pred.store && store !== pred.store) return false;
    if (pred.steamProdKind && store === "steam" && (prodKind || "game") !== pred.steamProdKind) return false;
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
        if (prec !== "purchase_order") return false;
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
 * Symmetric Store Availability + Live Discount + Version Ownership matcher across Catalog and Awards.
 */
function matchesStoreAndOwnership(w, { store = "", ownState = "", shareMode = "", shareable = false, mac = false, system = "" }) {
  const st = w.st; // [aid, stCode, viaRole, noteLabel, stSys, prodCode(0=game,1=dlc,2=music)]
  const ls = st?.[0] ? getLiveSteam(st[0]) : null;
  const effStCode = ls?.stCode ?? st?.[1];
  const isSteamScope = store.startsWith("steam_");
  const isOtherStoreScope = Boolean(store && !isSteamScope && store !== "no_steam");

  if (store === "steam_any" && !st) return { ok: false, vers: [] };
  if (store === "steam_live" && (!st || (effStCode !== 1 && effStCode !== 4))) return { ok: false, vers: [] };
  if (store === "steam_cn" && (!st || effStCode !== 1)) return { ok: false, vers: [] };
  if (store === "steam_cn_locked" && (!st || effStCode !== 4)) return { ok: false, vers: [] };
  if (store === "steam_upcoming" && (!st || effStCode !== 3)) return { ok: false, vers: [] };
  if (store === "steam_delisted" && (!st || effStCode !== 2)) return { ok: false, vers: [] };
  if (store === "steam_sale" && (!st || (effStCode !== 1 && effStCode !== 4) || (ls?.discPct ?? 0) <= 0)) return { ok: false, vers: [] };
  if (store === "steam_sale_50" && (!st || (effStCode !== 1 && effStCode !== 4) || (ls?.discPct ?? 0) < 50)) return { ok: false, vers: [] };
  if (store === "steam_sale_75" && (!st || (effStCode !== 1 && effStCode !== 4) || (ls?.discPct ?? 0) < 75)) return { ok: false, vers: [] };
  if (store === "steam_free" && (!st || (effStCode !== 1 && effStCode !== 4) || ls?.cur !== 0)) return { ok: false, vers: [] };
  if (store === "steam_dlc_type" && (!st || st[5] !== 1)) return { ok: false, vers: [] };
  if (store === "steam_game_type" && (!st || (st[5] ?? 0) !== 0)) return { ok: false, vers: [] };
  if (store === "steam_comp" && (!st || st[2] !== 1)) return { ok: false, vers: [] };
  if (store === "no_steam" && st) return { ok: false, vers: [] };

  const targetStore = isSteamScope ? "steam" : isOtherStoreScope ? store : "";
  const steamProdKind = store === "steam_dlc_type" ? "dlc" : store === "steam_game_type" ? "game" : "";

  if (ownState === "owned" || ownState === "borrowed" || shareable || shareMode || (isOtherStoreScope && ownState !== "unowned")) {
    const mv = matchingVersions(w, {
      store: targetStore,
      steamProdKind,
      onlyBorrowed: ownState === "borrowed",
      shareable: shareable || ownState === "shareable",
      share: shareMode,
      mac,
      system,
    });
    return { ok: mv.length > 0, vers: mv };
  }

  if (ownState === "unowned") {
    if (isSteamScope) {
      const stSys = st[4] ?? ["Windows"];
      if (mac && !stSys.includes("macOS")) return { ok: false, vers: [] };
      if (system === "__deck" && !w.deck) return { ok: false, vers: [] };
      if (system && system !== "__deck" && !stSys.includes(system)) return { ok: false, vers: [] };
      const ownedSteam = matchingVersions(w, { store: "steam", mac, system });
      if (ownedSteam.length > 0) return { ok: false, vers: [] };
      return { ok: true, vers: [] };
    }
    if (isOtherStoreScope) {
      const ownedThatStore = matchingVersions(w, { store: targetStore, mac, system });
      return { ok: ownedThatStore.length === 0, vers: [] };
    }
    if (mac && !w.plats.includes("macOS")) return { ok: false, vers: [] };
    if (system === "__deck" && !w.deck) return { ok: false, vers: [] };
    if (system && system !== "__deck" && !w.plats.includes(system)) return { ok: false, vers: [] };
    const ownedAny = matchingVersions(w, { mac, system });
    return { ok: ownedAny.length === 0, vers: [] };
  }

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
  return forCard ? "" : "已入库";
}

function formatOwnedVersionPill(v) {
  const [store, systems, , , , , , edLabel, , prodKind] = v;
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
  if (store === "steam") {
    if (edLabel?.includes("合集收录")) return prodKind === "dlc" ? "Steam 合集 (DLC)" : "Steam 合集版";
    if (prodKind === "dlc") return "Steam 版 (DLC)";
  }
  const stName = CATALOG.stores[store] || store;
  const sysCompact = systems.map(s => SYS_SHORT[s] || s).join("·");
  return sysCompact ? `${stName} (${sysCompact})` : `${stName} 版`;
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
 * Render direct Steam store pill with 4-state live status, live price/discount, and Game vs DLC product type.
 */
function steamStoreLinkHtml(w, compact = false, showOwnedPrice = false) {
  if (!w?.st) return "";
  const [aid, rawStCode, viaRole, noteLabel, , prodCode] = w.st;
  const ls = getLiveSteam(aid);
  const stCode = ls?.stCode ?? rawStCode;
  const isDlcProd = prodCode === 1;
  const prodSuffix = isDlcProd ? " · DLC" : "";
  const ownsSteam = w.ownVers.some(v => v[0] === "steam");
  const url = `https://store.steampowered.com/app/${aid}/`;

  if (ownsSteam && compact && !isDlcProd && !showOwnedPrice) return "";

  if ((stCode === 1 || stCode === 4) && (ls?.discPct ?? 0) > 0) {
    const finalStr = fmtPrice(ls.cur, ls.finalCents);
    const origStr = fmtPrice(ls.cur, ls.origCents);
    const endStr = fmtSaleEnd(ls.endTs);
    const tagPrefix = stCode === 4
      ? (isDlcProd ? "锁区·DLC" : "锁区")
      : isDlcProd
        ? "DLC"
        : viaRole === 1
          ? "合集"
          : "Steam";
    const lowHtml = ls.lowFlag ? `<span class="sale-low-dot">·新低</span>` : "";
    const tipParts = [
      `Steam 实时特卖 -${ls.discPct}%：现价 ${finalStr}${origStr ? `（原价 ${origStr}）` : ""}`,
      endStr ? `特卖截止 ${endStr}` : "",
      ls.lowFlag ? "处于观测最低价 / 精选高性价比区间" : "",
      noteLabel ? `商品名：${noteLabel}` : "",
      `AppID: ${aid}`,
    ].filter(Boolean).join(" · ");
    if (compact) {
      return `<a class="badge badge-steam-sale" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(tipParts)}"><span class="sale-chip">-${ls.discPct}%</span><span>${esc(tagPrefix)} ${esc(finalStr)}</span>${lowHtml} ↗</a>`;
    }
    return `<a class="badge badge-steam-sale" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(tipParts)}"><span class="sale-chip">-${ls.discPct}%</span><span>${esc(tagPrefix)}</span>${origStr ? ` <del class="orig-price">${esc(origStr)}</del>` : ""} <strong>${esc(finalStr)}</strong>${lowHtml} ↗</a>`;
  }

  const priceStr = (stCode === 1 || stCode === 4) && ls ? fmtPrice(ls.cur, ls.finalCents) : "";
  const priceTail = priceStr ? ` · ${priceStr}` : "";

  let label = `Steam 商店${prodSuffix}${priceTail}`;
  let cls = isDlcProd ? "badge-dlc" : "badge-steam-link";
  let tip = `打开 Steam 商店页面 (AppID: ${aid}${isDlcProd ? " · Steam 售卖形态为 DLC" : ""}${priceStr ? ` · 当前价格 ${priceStr}` : ""})`;

  if (stCode === 2) {
    label = `Steam 已下架${prodSuffix}`;
    cls = "badge-delisted";
    tip = `曾上架 Steam，目前已停售下架 (AppID: ${aid}${noteLabel ? ` · ${noteLabel}` : ""})`;
  } else if (stCode === 3) {
    label = `Steam 未发售${prodSuffix}`;
    cls = "badge-upcoming";
    tip = `Steam 商店页面已开启，尚未发售 (AppID: ${aid}${noteLabel ? ` · ${noteLabel}` : ""})`;
  } else if (stCode === 4) {
    cls = "badge-cn-locked";
    if (viaRole === 1) {
      label = compact ? `Steam 合集 (锁区${isDlcProd ? "·DLC" : ""})${priceTail}` : `Steam 合集 (锁国区${prodSuffix})${priceTail}`;
    } else {
      label = compact ? `Steam 锁国区${prodSuffix}${priceTail}` : `Steam 在售 · 锁国区${prodSuffix}${priceTail}`;
    }
    tip = `外区 Steam 当前在售，国区锁区 (AppID: ${aid}${priceStr ? ` · 美区 ${priceStr}` : ""}${noteLabel ? ` · ${noteLabel}` : ""})`;
  } else if (viaRole === 1) {
    label = compact ? `Steam 合集${prodSuffix}${priceTail}` : `Steam 合集${prodSuffix}: ${noteLabel || aid}${priceTail}`;
    tip = `收录于 Steam《${noteLabel || aid}》(AppID: ${aid}${isDlcProd ? " · DLC 形态" : ""}${priceStr ? ` · ${priceStr}` : ""})`;
  } else if (ownsSteam && isDlcProd && !showOwnedPrice) {
    label = `Steam 形态: DLC${priceTail}`;
  } else if (noteLabel && !ownsSteam && !priceStr) {
    label = compact ? `Steam 在售${prodSuffix}` : `Steam${prodSuffix}: ${noteLabel}`;
    tip = `Steam 当前商品名: ${noteLabel} (AppID: ${aid})`;
  } else if (!ownsSteam) {
    label = priceStr ? `Steam${prodSuffix} · ${priceStr}` : `Steam 在售${prodSuffix}`;
  }

  if (label.length > 28) label = label.slice(0, 27) + "…";
  return `<a class="badge ${cls}" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(tip)}">${esc(label)} ↗</a>`;
}

function addonSteamBadgeHtml(ad, compact = false) {
  if (ad.store !== "steam") {
    const stLbl = CATALOG.stores[ad.store] || ad.store;
    return ad.url
      ? `<a class="badge badge-subtle" href="${esc(ad.url)}" target="_blank" rel="noopener noreferrer">${esc(stLbl)} ↗</a>`
      : `<span class="badge badge-subtle">${esc(stLbl)}</span>`;
  }
  const prodTag = ad.kind === "soundtrack" ? "Music" : "DLC";
  const ls = getLiveSteam(ad.extId);
  const stCode = ls?.stCode ?? ad.saleCode;

  if ((stCode === 1 || stCode === 4) && (ls?.discPct ?? 0) > 0) {
    const finalStr = fmtPrice(ls.cur, ls.finalCents);
    const origStr = fmtPrice(ls.cur, ls.origCents);
    const endStr = fmtSaleEnd(ls.endTs);
    const prefix = stCode === 4 ? `锁区·${prodTag}` : prodTag;
    const lowHtml = ls.lowFlag ? `<span class="sale-low-dot">·新低</span>` : "";
    const tip = [
      `Steam 实时特卖 -${ls.discPct}%：现价 ${finalStr}${origStr ? `（原价 ${origStr}）` : ""}`,
      endStr ? `截止 ${endStr}` : "",
      `AppID: ${ad.extId}`,
    ].filter(Boolean).join(" · ");
    if (compact) {
      return `<a class="badge badge-steam-sale" href="${esc(ad.url)}" target="_blank" rel="noopener noreferrer" title="${esc(tip)}"><span class="sale-chip">-${ls.discPct}%</span><span>${esc(prefix)} ${esc(finalStr)}</span>${lowHtml} ↗</a>`;
    }
    return `<a class="badge badge-steam-sale" href="${esc(ad.url)}" target="_blank" rel="noopener noreferrer" title="${esc(tip)}"><span class="sale-chip">-${ls.discPct}%</span><span>${esc(prefix)}</span>${origStr ? ` <del class="orig-price">${esc(origStr)}</del>` : ""} <strong>${esc(finalStr)}</strong>${lowHtml} ↗</a>`;
  }

  const priceStr = (stCode === 1 || stCode === 4) && ls ? fmtPrice(ls.cur, ls.finalCents) : "";
  const priceTail = priceStr ? ` · ${priceStr}` : "";
  let label = priceStr ? `Steam ${prodTag}${priceTail}` : `Steam 在售 · ${prodTag}`;
  let cls = ad.kind === "soundtrack" ? "badge-music" : "badge-dlc";
  if (stCode === 2) {
    label = `Steam 已下架 · ${prodTag}`;
    cls = "badge-delisted";
  } else if (stCode === 3) {
    label = `Steam 未发售 · ${prodTag}`;
    cls = "badge-upcoming";
  } else if (stCode === 4) {
    label = compact ? `锁区 · ${prodTag}${priceTail}` : `Steam 锁国区 · ${prodTag}${priceTail}`;
    cls = "badge-cn-locked";
  }
  return `<a class="badge ${cls}" href="${esc(ad.url)}" target="_blank" rel="noopener noreferrer" title="AppID: ${esc(ad.extId)}${priceStr ? ` · ${priceStr}` : ""}">${esc(label)} ↗</a>`;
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
  const vnItems = chunks.flat().map(r => applyLiveToWork(hydrateWork(r, true)));
  ALL_WORKS = [...MAINSTREAM_WORKS, ...vnItems];
  for (const w of vnItems) WORK_BY_ID.set(w.id, w);
  VN_LOADED = true;
}

async function ensureAddonsLoaded() {
  if (!ADDONS) {
    const raw = await loadJson("./data/addons.json");
    ADDONS = (raw.items ?? []).map(hydrateAddon);
  }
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
    return `<span class="badge badge-subtle" title="通过 Steam 家庭组借入可玩">家庭借入</span>`;
  }
  if (!vers?.length) return "";
  const shares = [...new Set(vers.map(v => v[2]).filter(s => s && s !== "none"))];
  if (shares.length) {
    const label = shares.includes("steam_family") ? "★ 可家庭共享"
      : shares.includes("switch_virtual_card") ? "★ 虚拟卡可借"
      : "★ 无 DRM";
    return `<span class="badge badge-share" title="${esc(shares.map(s => SHARE_LABELS[s] || s).join(" · "))}">${esc(label)}</span>`;
  }
  return `<span class="badge badge-owned">已拥有</span>`;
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
  if (!w?.hl?.length) return "";
  const extraCnt = Math.max(0, w.noms - w.hl.length);
  const fullTip = [...w.hl, extraCnt > 0 ? `另有 ${extraCnt} 项获奖或提名记录` : ""].filter(Boolean).join(" / ");
  return `<div class="card-award-box${w.wins > 0 ? " is-win" : ""}" title="${esc(fullTip)}">
    <div class="card-award-line">${w.wins > 0 ? "🏆 " : ""}${esc(w.hl[0])}</div>
    ${w.hl[1]
      ? `<div class="card-award-line" style="font-weight:450;opacity:0.9">${esc(w.hl[1])}${extraCnt > 0 ? ` · 另 ${extraCnt} 项` : ""}</div>`
      : extraCnt > 0 ? `<div class="card-award-more">另有 ${extraCnt} 项记录</div>` : ""}
  </div>`;
}

function formatQualityMeta(w, platFallback = "") {
  const critic = w.mc ? `MC ${w.mc}` : w.oc ? `OC ${w.oc}` : "";
  if (critic && w.spct != null) return `${critic} · ${w.spct}%`;
  if (critic) return critic;
  if (w.vndb) return `VNDB ${(w.vndb / 100).toFixed(2)}`;
  if (w.spct != null) return `好评 ${w.spct}%`;
  return platFallback;
}

function renderGameCard(w, activeVers = null, showAcq = false, showOwnedPrice = false) {
  const versToDisplay = activeVers !== null ? activeVers : w.ownVers;
  const borrowedOnly = !versToDisplay.length && !w.ownVers.length && w.borrowedVers.length > 0;
  const ownsOtherPlatformOnly = activeVers !== null && !activeVers.length && w.ownVers.length > 0;
  const icon = iconUrl(w.icon);
  const topLeft = awardBadgeHtml(w.wins, w.noms, w.awMask)
    || (w.thinky ? `<span class="badge badge-thinky">Thinky 精选</span>` : "");
  const topRight = ownsOtherPlatformOnly
    ? `<span class="badge badge-subtle" title="已持有其他平台版本，尚未拥有当前所选渠道版本">仅他平台版</span>`
    : shareBadgeFromVers(versToDisplay, borrowedOnly);
  const verSummary = summarizeOwnedVersions(ownsOtherPlatformOnly ? w.ownVers : versToDisplay);
  const deckOwned = versToDisplay.find(v => v[3] === "verified" || v[3] === "playable")?.[3];
  const deckToShow = versToDisplay.length ? deckOwned : w.deck;
  const platText = w.plats.slice(0, 3).map(p => SYS_SHORT[p] || p).join(" · ") + (w.plats.length > 3 ? ` +${w.plats.length - 3}` : "");
  const hasCardAcq = Boolean(showAcq && verSummary.cardAcq);
  const rightMeta = hasCardAcq ? verSummary.cardAcq : formatQualityMeta(w, platText);
  const stLink = steamStoreLinkHtml(w, true, showOwnedPrice);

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
    const qualTag = formatQualityMeta(w, "");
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
      <td>
        ${awardBadgeHtml(w.wins, w.noms, w.awMask) || (w.thinky ? `<span class="badge badge-thinky">Thinky 精选</span>` : "") || (qualTag ? `<span class="badge badge-subtle">${esc(qualTag)}</span>` : "—")}
        ${hlHtml}
      </td>
      <td>
        <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center">
          ${vers.length ? shareBadgeFromVers(vers, borrowedOnly) : `<span style="color:#64748b;font-size:0.8rem">未拥有</span>`}
          ${stLink}
        </div>
        ${verSummary.text ? `<div style="font-size:0.77rem;color:#1e3a8a;margin-top:2px" title="${esc(verSummary.fullTitle)}">持有: ${esc(verSummary.text)}</div>` : ""}
      </td>
      <td style="white-space:nowrap;font-variant-numeric:tabular-nums;font-size:0.81rem;color:#475569">${esc(vers.length ? (verSummary.tableAcq || "—") : "—")}</td>
    </tr>`;
  }).join("");
  return `<div class="data-table-wrap"><table class="data-table">
    <thead><tr><th>作品名称</th><th>首发年</th><th>平台</th><th>奖项与口碑</th><th>商店形态与个人收藏</th><th>入库时间</th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>`;
}

function renderAddonCard(ad) {
  const [kindLbl, kindCls] = ADDON_KIND_BADGES[ad.kind] || ["附加内容", "badge-subtle"];
  const p = ad.parent;
  const topLeft = `<span class="badge ${kindCls}">${esc(kindLbl)}</span>`;
  const topRight = ad.ownSt === "owned"
    ? `<span class="badge badge-owned">已拥有</span>`
    : ad.ownSt === "borrowed_family"
      ? `<span class="badge badge-subtle">家庭借入</span>`
      : "";
  const stBadge = addonSteamBadgeHtml(ad, true);
  const href = p ? `#work?id=${encodeURIComponent(p.id)}` : (ad.url || "#catalog");

  return `<article class="game-card">
    <a href="${esc(href)}" class="card-cover-link">
      ${renderCoverHtml(ad.cov, ad.name, "card")}
      <div class="cover-badges"><span>${topLeft}</span><span>${topRight}</span></div>
    </a>
    <div class="card-body">
      <div class="card-title-row">
        <a class="card-title" href="${esc(href)}">${esc(ad.name)}</a>
      </div>
      ${p ? `<div class="card-sub" title="所属本体：${esc(p.title)}">本体：${esc(p.title)}</div>` : (ad.secName ? `<div class="card-sub">${esc(ad.secName)}</div>` : "")}
      ${p ? renderCardAwardBox(p) : ""}
      <div class="card-tags">
        ${stBadge}
      </div>
      <div class="card-meta">
        <span>${ad.year ?? "—"}${p?.dev ? ` · ${esc(p.dev)}` : ""}</span>
        <span class="${ad.acqAt ? "acq-stamp" : ""}">${esc(ad.acqAt ? `${ad.acqAt} 入库` : ad.ownSt === "owned" ? "已入库" : ad.spct != null ? `好评 ${ad.spct}%` : "未拥有")}</span>
      </div>
    </div>
  </article>`;
}

function renderAddonTable(items) {
  const rows = items.map(ad => {
    const [kindLbl, kindCls] = ADDON_KIND_BADGES[ad.kind] || ["附加内容", "badge-subtle"];
    const p = ad.parent;
    const thumb = coverUrl(ad.cov, "card");
    const stBadge = addonSteamBadgeHtml(ad, false);
    const ownBadge = ad.ownSt === "owned"
      ? `<span class="badge badge-owned">已拥有</span>`
      : ad.ownSt === "borrowed_family"
        ? `<span class="badge badge-subtle">家庭借入</span>`
        : `<span style="color:#64748b;font-size:0.8rem">未拥有</span>`;
    return `<tr>
      <td>
        <div class="table-work-cell">
          ${thumb ? `<img class="table-thumb" src="${esc(thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}
          <span class="table-title-stack">
            ${ad.url ? `<a href="${esc(ad.url)}" target="_blank" rel="noopener noreferrer"><strong>${esc(ad.name)}</strong></a>` : `<strong>${esc(ad.name)}</strong>`}
            ${ad.secName ? `<small>${esc(ad.secName)}</small>` : ""}
          </span>
        </div>
      </td>
      <td><span class="badge ${kindCls}">${esc(kindLbl)}</span></td>
      <td>
        ${p ? `<a href="#work?id=${encodeURIComponent(p.id)}"><strong>${esc(p.title)}</strong></a>` : "—"}
        ${p?.hl?.[0] ? `<div class="table-award-hl">${esc(p.hl[0])}</div>` : ""}
      </td>
      <td>${ad.year ?? "—"}</td>
      <td><div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center">${ownBadge} ${stBadge}</div></td>
      <td style="white-space:nowrap;font-variant-numeric:tabular-nums;font-size:0.81rem;color:#475569">${esc(ad.acqAt ? `${ad.acqAt} 入库` : "—")}</td>
    </tr>`;
  }).join("");
  return `<div class="data-table-wrap"><table class="data-table">
    <thead><tr><th>附加内容名称</th><th>分类</th><th>关联游戏本体与奖项</th><th>年份</th><th>持有与商店状态</th><th>入库时间</th></tr></thead>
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
  if (mode === "disc_desc") {
    copy.sort((a, b) => {
      const la = a.st?.[0] ? getLiveSteam(a.st[0]) : null;
      const lb = b.st?.[0] ? getLiveSteam(b.st[0]) : null;
      const da = (la && (la.stCode === 1 || la.stCode === 4)) ? (la.discPct ?? 0) : 0;
      const db = (lb && (lb.stCode === 1 || lb.stCode === 4)) ? (lb.discPct ?? 0) : 0;
      if ((db > 0) !== (da > 0)) return (db > 0 ? 1 : 0) - (da > 0 ? 1 : 0);
      if (db !== da) return db - da;
      const pa = a.wins * 5 + a.noms;
      const pb = b.wins * 5 + b.noms;
      if (pb !== pa) return pb - pa;
      return (normCnyCents(la) ?? 9e9) - (normCnyCents(lb) ?? 9e9);
    });
  } else if (mode === "price_asc") {
    copy.sort((a, b) => {
      const la = a.st?.[0] ? getLiveSteam(a.st[0]) : null;
      const lb = b.st?.[0] ? getLiveSteam(b.st[0]) : null;
      const ca = normCnyCents(la);
      const cb = normCnyCents(lb);
      if ((ca !== null) !== (cb !== null)) return (ca !== null ? 0 : 1) - (cb !== null ? 0 : 1);
      if (ca !== cb) return (ca ?? 9e9) - (cb ?? 9e9);
      return (lb?.discPct ?? 0) - (la?.discPct ?? 0) || (b.wins * 5 + b.noms) - (a.wins * 5 + a.noms);
    });
  } else if (mode === "acq_desc" || mode === "acq_asc") {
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
    const scoreOf = w => Math.max(
      w.mc ?? -1,
      w.oc ?? -1,
      w.vndb ? w.vndb / 10 : -1,
      (w.scnt ?? 0) >= 50 ? (w.spct ?? -1) : -1,
    );
    copy.sort((a, b) => scoreOf(b) - scoreOf(a) || b.wins - a.wins || (b.scnt ?? 0) - (a.scnt ?? 0));
  } else if (mode === "title") {
    copy.sort((a, b) => a.title.localeCompare(b.title, "zh-CN"));
  } else {
    copy.sort((a, b) => (b.wins * 5 + b.noms) - (a.wins * 5 + a.noms) || (b.ownVers.length ? 1 : 0) - (a.ownVers.length ? 1 : 0) || (b.spct ?? 0) - (a.spct ?? 0));
  }
  return copy;
}

function sortAddons(list, mode) {
  const copy = [...list];
  const kindPrio = { dlc_substantive: 0, soundtrack: 1, dlc_minor: 2 };
  if (mode === "disc_desc") {
    copy.sort((a, b) => {
      const la = a.store === "steam" ? getLiveSteam(a.extId) : null;
      const lb = b.store === "steam" ? getLiveSteam(b.extId) : null;
      const da = (la && (la.stCode === 1 || la.stCode === 4)) ? (la.discPct ?? 0) : 0;
      const db = (lb && (lb.stCode === 1 || lb.stCode === 4)) ? (lb.discPct ?? 0) : 0;
      if ((db > 0) !== (da > 0)) return (db > 0 ? 1 : 0) - (da > 0 ? 1 : 0);
      if (db !== da) return db - da;
      const pa = (a.parent?.wins ?? 0) * 5 + (a.parent?.noms ?? 0);
      const pb = (b.parent?.wins ?? 0) * 5 + (b.parent?.noms ?? 0);
      return pb - pa || (normCnyCents(la) ?? 9e9) - (normCnyCents(lb) ?? 9e9);
    });
  } else if (mode === "price_asc") {
    copy.sort((a, b) => {
      const la = a.store === "steam" ? getLiveSteam(a.extId) : null;
      const lb = b.store === "steam" ? getLiveSteam(b.extId) : null;
      const ca = normCnyCents(la);
      const cb = normCnyCents(lb);
      if ((ca !== null) !== (cb !== null)) return (ca !== null ? 0 : 1) - (cb !== null ? 0 : 1);
      if (ca !== cb) return (ca ?? 9e9) - (cb ?? 9e9);
      return (lb?.discPct ?? 0) - (la?.discPct ?? 0) || a.name.localeCompare(b.name, "zh-CN");
    });
  } else if (mode === "rating") {
    const scoreOf = ad => (ad.scnt ?? 0) >= 10 ? (ad.spct ?? -1) : -1;
    copy.sort((a, b) => scoreOf(b) - scoreOf(a) || (b.scnt ?? 0) - (a.scnt ?? 0) || a.name.localeCompare(b.name, "zh-CN"));
  } else if (mode === "acq_desc" || mode === "acq_asc") {
    const dir = mode === "acq_desc" ? -1 : 1;
    copy.sort((a, b) => {
      const hasA = a.acqAt ? 0 : a.ownSt === "owned" ? 1 : 2;
      const hasB = b.acqAt ? 0 : b.ownSt === "owned" ? 1 : 2;
      if (hasA !== hasB) return hasA - hasB;
      if (hasA === 0) return dir * a.acqAt.localeCompare(b.acqAt) || a.name.localeCompare(b.name, "zh-CN");
      return a.name.localeCompare(b.name, "zh-CN");
    });
  } else if (mode === "newest") {
    copy.sort((a, b) => Number(!a.year) - Number(!b.year) || (b.year ?? 0) - (a.year ?? 0) || a.name.localeCompare(b.name, "zh-CN"));
  } else if (mode === "oldest") {
    copy.sort((a, b) => Number(!a.year) - Number(!b.year) || (a.year ?? 0) - (b.year ?? 0) || a.name.localeCompare(b.name, "zh-CN"));
  } else if (mode === "title") {
    copy.sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
  } else {
    copy.sort((a, b) => {
      const pa = (a.parent?.wins ?? 0) * 5 + (a.parent?.noms ?? 0);
      const pb = (b.parent?.wins ?? 0) * 5 + (b.parent?.noms ?? 0);
      return (kindPrio[a.kind] ?? 9) - (kindPrio[b.kind] ?? 9) || pb - pa || (b.year ?? 0) - (a.year ?? 0);
    });
  }
  return copy;
}

/* ==================== 1. CATALOG VIEW ==================== */
function initCatalogFilters() {
  const s = CATALOG.stats;
  const liveSaleCnt = LIVE?.stats?.steam_on_sale;
  const liveStamp = LIVE?.updated_at ? LIVE.updated_at.slice(0, 16).replace("T", " ") : "";
  $("#topbar-stats").innerHTML = `
    <span>已收藏 <strong>${fmtNum(s.owned_works)}</strong></span>
    <span>可共享 <strong>${fmtNum(s.shareable_works)}</strong></span>
    <span>Steam 有奖 <strong>${fmtNum(s.awarded_steam_owned)}/${fmtNum(s.awarded_steam_works)}</strong></span>
    ${liveSaleCnt != null
      ? `<a class="topbar-sale-link" href="#catalog?store=steam_sale&ownership=unowned&honor=any_award&sort=disc_desc" title="点击查看当前打折中的未拥有有奖游戏（动态指标更新于 ${esc(liveStamp)}）">特卖中 <strong>${fmtNum(liveSaleCnt)}</strong></a>`
      : `<span>奖项 <strong>${fmtNum(s.award_series)}</strong> 系列</span>`}
  `;
  $("#footer-sync-stamp").textContent = liveStamp
    ? `收藏同步: ${CATALOG.updated} · 动态价格与口碑刷新: ${liveStamp}`
    : `最近同步: ${CATALOG.updated}`;

  const platCounts = new Map();
  const genreCounts = new Map();
  const years = new Set();
  for (const w of MAINSTREAM_WORKS) {
    for (const p of w.plats) platCounts.set(p, (platCounts.get(p) ?? 0) + 1);
    for (const g of w.genres) genreCounts.set(g, (genreCounts.get(g) ?? 0) + 1);
    if (w.year) years.add(w.year);
  }

  $("#cat-platform").innerHTML = `<option value="">全部平台</option>` +
    `<option value="__deck">Steam Deck 验证 / 可玩</option>` +
    [...platCounts.entries()].sort((a, b) => b[1] - a[1]).map(([p, c]) => `<option value="${esc(p)}">${esc(p)} (${fmtNum(c)})</option>`).join("");

  $("#cat-genre").innerHTML = `<option value="">全部类型</option>` +
    [...genreCounts.entries()].sort((a, b) => b[1] - a[1]).map(([g, c]) => `<option value="${esc(g)}">${esc(g)} (${fmtNum(c)})</option>`).join("");

  $("#cat-year").innerHTML = `<option value="">全部年份</option>` +
    `<optgroup label="按年代分段">` +
    `<option value="decade:2020s">2020 年代 (2020–)</option>` +
    `<option value="decade:2010s">2010 年代 (2010–2019)</option>` +
    `<option value="decade:2000s">2000 年代 (2000–2009)</option>` +
    `<option value="decade:1990s">1990 年代 (1990–1999)</option>` +
    `<option value="decade:classic">1980 年代及更早</option>` +
    `</optgroup><optgroup label="具体年份">` +
    [...years].sort((a, b) => b - a).map(y => `<option value="${y}">${y} 年</option>`).join("") +
    `</optgroup>`;
}

async function renderCatalog(params) {
  const form = $("#catalog-form");

  // Transparently map legacy URL params (?scope=all, ?owned=1, ?shareable=1, ?mac=1, ?awarded=1, ?decade=...)
  let kindVal = params.get("kind") || (params.get("scope") === "all" ? "all_vn" : "");
  let storeVal = params.get("store") ?? "";
  let ownSel = params.get("ownership") || (params.get("shareable") === "1" ? "share_any" : params.get("owned") === "1" ? "owned" : "");
  let honorVal = params.get("honor") || (params.get("awarded") === "1" ? "any_award" : "");
  let platVal = params.get("platform") || (params.get("mac") === "1" ? "macOS" : "");
  let genreVal = params.get("genre") ?? "";
  let yearVal = params.get("year") || (params.get("decade") ? `decade:${params.get("decade")}` : "");
  const q = params.get("q") ?? "";
  const sort = params.get("sort") || "prestige";

  form.elements.q.value = q;
  form.elements.kind.value = kindVal;
  form.elements.store.value = storeVal;
  form.elements.ownership.value = ownSel;
  form.elements.honor.value = honorVal;
  form.elements.platform.value = platVal;
  form.elements.genre.value = genreVal;
  form.elements.year.value = yearVal;
  $("#cat-sort").value = sort;

  const isAddonMode = ["addons_core", "dlc_substantive", "soundtrack", "dlc_minor", "addons_all"].includes(kindVal);
  const tokens = normSearch(q).split(/\s+/).filter(Boolean);
  const hasFilter = Boolean(q || kindVal || storeVal || ownSel || honorVal || platVal || genreVal || yearVal);
  $("#cat-reset").hidden = !hasFilter;

  if (isAddonMode) {
    if (!ADDONS) {
      $("#cat-count").textContent = "正在载入 DLC 与原声音轨索引…";
      await ensureAddonsLoaded();
    }
    const filteredAddons = ADDONS.filter(ad => {
      if (kindVal === "addons_core" && ad.kind !== "dlc_substantive" && ad.kind !== "soundtrack") return false;
      if (kindVal === "dlc_substantive" && ad.kind !== "dlc_substantive") return false;
      if (kindVal === "soundtrack" && ad.kind !== "soundtrack") return false;
      if (kindVal === "dlc_minor" && ad.kind !== "dlc_minor") return false;

      const ls = ad.store === "steam" ? getLiveSteam(ad.extId) : null;
      const effSaleCode = ls?.stCode ?? ad.saleCode;

      if (storeVal === "steam_any" && ad.store !== "steam") return false;
      if (storeVal === "steam_live" && (ad.store !== "steam" || (effSaleCode !== 1 && effSaleCode !== 4))) return false;
      if (storeVal === "steam_cn" && (ad.store !== "steam" || effSaleCode !== 1)) return false;
      if (storeVal === "steam_cn_locked" && (ad.store !== "steam" || effSaleCode !== 4)) return false;
      if (storeVal === "steam_upcoming" && (ad.store !== "steam" || effSaleCode !== 3)) return false;
      if (storeVal === "steam_delisted" && (ad.store !== "steam" || effSaleCode !== 2)) return false;
      if (storeVal === "steam_sale" && (ad.store !== "steam" || (effSaleCode !== 1 && effSaleCode !== 4) || (ls?.discPct ?? 0) <= 0)) return false;
      if (storeVal === "steam_sale_50" && (ad.store !== "steam" || (effSaleCode !== 1 && effSaleCode !== 4) || (ls?.discPct ?? 0) < 50)) return false;
      if (storeVal === "steam_sale_75" && (ad.store !== "steam" || (effSaleCode !== 1 && effSaleCode !== 4) || (ls?.discPct ?? 0) < 75)) return false;
      if (storeVal === "steam_free" && (ad.store !== "steam" || (effSaleCode !== 1 && effSaleCode !== 4) || ls?.cur !== 0)) return false;
      if (storeVal === "steam_dlc_type" && (ad.store !== "steam" || ad.kind === "soundtrack")) return false;
      if (storeVal === "steam_game_type") return false;
      if (storeVal === "no_steam" && ad.store === "steam") return false;
      if (storeVal && !storeVal.startsWith("steam_") && storeVal !== "no_steam" && ad.store !== storeVal) return false;

      if (ownSel === "owned" && ad.ownSt !== "owned") return false;
      if (ownSel === "unowned" && ad.ownSt === "owned") return false;
      if (ownSel === "borrowed" && ad.ownSt !== "borrowed_family") return false;
      if (["share_any", "steam_family", "switch_card", "gog_drm_free"].includes(ownSel) && ad.ownSt !== "owned") return false;

      if (honorVal && !matchesHonor(ad.parent, honorVal)) return false;
      if (platVal === "__deck" && !ad.parent?.deck) return false;
      if (platVal && platVal !== "__deck" && !ad.systems.includes(platVal)) return false;
      if (genreVal && !(ad.parent?.genres ?? []).includes(genreVal)) return false;
      if (yearVal && !matchesYearFilter(ad.year, yearVal)) return false;
      if (tokens.length && !tokens.every(t => ad.search.includes(t))) return false;
      return true;
    });

    const sortedAd = sortAddons(filteredAddons, sort);
    const pg = paginateList(sortedAd, params.get("page"), currentLayout === "grid" ? 36 : 50);
    $("#cat-count").innerHTML = `共 <strong>${fmtNum(pg.total)}</strong> 项附加内容`;
    $("#cat-results").innerHTML = pg.slice.length
      ? (currentLayout === "grid"
        ? `<div class="cards-grid">${pg.slice.map(renderAddonCard).join("")}</div>`
        : renderAddonTable(pg.slice))
      : `<div class="empty-state">没有符合当前条件的 DLC 或原声音轨。</div>`;
    renderPagination($("#cat-pagination"), pg.page, pg.totalPages, nextP => {
      const next = new URLSearchParams(params);
      next.set("page", String(nextP));
      navigate("catalog", next, false);
    });
    lastListHash = location.hash || "#catalog";
    return;
  }

  if (kindVal === "all_vn" && !VN_LOADED) {
    $("#cat-count").textContent = "正在载入未上架视觉小说索引…";
    await ensureVnLoaded();
  }

  let ownState = "";
  let shareMode = "";
  if (ownSel === "unowned") ownState = "unowned";
  else if (ownSel === "borrowed") ownState = "borrowed";
  else if (["steam_family", "switch_card", "gog_drm_free"].includes(ownSel)) {
    ownState = "owned";
    shareMode = ownSel;
  } else if (ownSel === "share_any" || ownSel === "owned") {
    ownState = "owned";
  }

  const isScoped = Boolean(storeVal || ownState);
  $("#cat-plat-label").textContent = isScoped ? "对应版本系统" : "系统与掌机";

  const matchedVersMap = new Map();
  const pool = kindVal === "all_vn" ? ALL_WORKS : MAINSTREAM_WORKS;
  const filtered = pool.filter(w => {
    const res = matchesStoreAndOwnership(w, {
      store: storeVal,
      ownState,
      shareMode,
      shareable: ownSel === "share_any",
      system: platVal,
    });
    if (!res.ok) return false;
    if (isScoped) matchedVersMap.set(w.id, res.vers);
    if (!matchesHonor(w, honorVal)) return false;
    if (genreVal && !w.genres.includes(genreVal)) return false;
    if (!matchesYearFilter(w.year, yearVal)) return false;
    if (tokens.length && !tokens.every(t => w.search.includes(t))) return false;
    return true;
  });

  const getVers = w => matchedVersMap.has(w.id) ? matchedVersMap.get(w.id) : w.ownVers;
  const showAcqOnCards = sort === "acq_desc" || sort === "acq_asc";
  const showOwnedPrice = storeVal.startsWith("steam_sale") || storeVal === "steam_free" || sort === "disc_desc" || sort === "price_asc";
  const sorted = sortWorks(filtered, sort, getVers);
  const pg = paginateList(sorted, params.get("page"), currentLayout === "grid" ? 36 : 50);
  $("#cat-count").innerHTML = `共 <strong>${fmtNum(pg.total)}</strong> 款作品`;
  $("#cat-results").innerHTML = pg.slice.length
    ? (currentLayout === "grid"
      ? `<div class="cards-grid">${pg.slice.map(w => renderGameCard(w, matchedVersMap.has(w.id) ? matchedVersMap.get(w.id) : null, showAcqOnCards, showOwnedPrice)).join("")}</div>`
      : renderGameTable(pg.slice, getVers))
    : `<div class="empty-state">没有符合当前筛选条件的作品。</div>`;

  renderPagination($("#cat-pagination"), pg.page, pg.totalPages, nextP => {
    const next = new URLSearchParams(params);
    next.set("page", String(nextP));
    navigate("catalog", next, false);
  });
  lastListHash = location.hash || "#catalog";
}

function syncCatalogFromForm() {
  const form = $("#catalog-form");
  const next = new URLSearchParams();
  const q = form.elements.q.value.trim();
  if (q) next.set("q", q);
  for (const sel of ["kind", "store", "ownership", "honor", "platform", "genre", "year"]) {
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

function initAwardsUI() {
  const s = CATALOG.stats;
  $("#awards-inline-stats").innerHTML = `共 <strong>${fmtNum(s.award_series)}</strong> 个奖项系列 · <strong>${fmtNum(s.award_editions)}</strong> 届 · <strong>${fmtNum(s.award_records)}</strong> 条记录`;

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
        ? `<span class="badge badge-subtle">${esc(SERIES_BY_ID.get(sr.parent).short)} ${sr.lineage === "predecessor_of" ? "前身" : "分支"}</span>`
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
        <span style="font-size:0.82rem;color:#64748b">${secSeries.length} 个系列</span>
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
  let ownRaw = params.get("own_state") ?? "";
  if (!ownRaw && params.get("mac") === "1") ownRaw = "owned_mac";
  const q = params.get("q") ?? "";

  form.elements.sector.value = sector;
  form.elements.q.value = q;
  form.elements.domain.value = domain;
  form.elements.result.value = resultF;
  form.elements.store.value = store;
  form.elements.own_state.value = ownRaw;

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
    let targetEid = rawEdParam || (legacyYear ? sEds.find(e => e[2] === legacyYear)?.[0] || "" : "");
    edSel.value = sEds.some(e => e[0] === targetEid) ? targetEid : "";
    activeEditionId = edSel.value;
  } else {
    const availYears = [...new Set(
      AWARDS.editions.filter(e => !sector || SERIES_BY_ID.get(e[1])?.sector === sector).map(e => e[2])
    )].sort((a, b) => b - a);
    edSel.innerHTML = `<option value="">全部年份</option>` + availYears.map(y => `<option value="yr:${y}">${y} 年</option>`).join("");
    const yrCandidate = rawEdParam.startsWith("yr:") ? Number(rawEdParam.slice(3)) : legacyYear;
    edSel.value = (yrCandidate && availYears.includes(yrCandidate)) ? `yr:${yrCandidate}` : "";
    activeYearOnly = edSel.value ? Number(edSel.value.slice(3)) : null;
  }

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
    stripEl.innerHTML = `<span class="edition-strip-label">届次</span>` +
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
    const [eid, sid, yr] = AWARDS.editions[r[0]];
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

  const needWorkCheck = Boolean(store || ownRaw);
  const tokens = normSearch(q).split(/\s+/).filter(Boolean);
  $("#aw-reset").hidden = !(sector || activeSeries || activeEditionId || activeYearOnly || domain || activeCat || resultF || q || needWorkCheck);

  const ownStateMapped = ownRaw === "owned_mac" ? "owned" : ownRaw === "unowned_mac" ? "unowned" : ownRaw;
  const macMapped = ownRaw === "owned_mac" || ownRaw === "unowned_mac";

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
        ownState: ownStateMapped,
        shareable: ownStateMapped === "shareable",
        mac: macMapped,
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
    const headingTitle = activeSeries === "ludum-dare" ? `${edLbl} (${yr}) · ${sr.name}` : `${edLbl} ${sr.name}`;
    banner.hidden = false;
    banner.innerHTML = `<div>
      <h2>${esc(headingTitle)} ${hname && hname !== sr.name ? `<small style="font-weight:450;color:#475569">(${esc(hname)})</small>` : ""}</h2>
      <p>${[enote, cdate ? `时间: ${cdate}` : "", cnote].filter(Boolean).map(esc).join(" · ")}</p>
    </div>
    <div style="display:flex;gap:8px;align-items:center">
      <span class="badge badge-subtle">${esc(compLabel)}</span>
      ${url ? `<a class="btn-ghost" style="display:inline-flex;align-items:center" href="${esc(url)}" target="_blank" rel="noopener noreferrer">官方榜单页 ↗</a>` : ""}
    </div>`;
  } else {
    banner.hidden = true;
  }

  const distinctGames = new Set(finalMatches.map(r => r[5]).filter(Boolean)).size;
  $("#aw-count").innerHTML = `<strong>${fmtNum(finalMatches.length)}</strong> 条记录` +
    (distinctGames ? `（<strong>${fmtNum(distinctGames)}</strong> 款作品）` : "");

  if (activeEdObj && activeEdObj[10] === 0 && activeEdObj[8]) {
    $("#aw-pagination").innerHTML = "";
    $("#aw-results").innerHTML = `<div class="empty-state">${esc(activeEdObj[8])}，可点击右上角「官方榜单页 ↗」查看原始记录。</div>`;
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
        const stLink = w ? steamStoreLinkHtml(w, true) : "";
        const rankText = place
          ? `${isWin ? "🏆 " : ""}第 ${place} 名${tied ? " (并列)" : ""}`
          : `${isWin ? "🏆 " : ""}${RESULT_LABELS[res] || res}`;
        const badgeCls = resultBadgeClass(res, place);
        const titleHtml = wid
          ? `<a href="#work?id=${encodeURIComponent(wid)}"><strong>${esc(w?.title || disp)}</strong></a>`
          : `<strong>${esc(disp)}</strong>`;
        return `<li class="nominee-item${isWin ? " is-winner" : ""}">
          <div class="nominee-left">
            ${wid ? `<a href="#work?id=${encodeURIComponent(wid)}" tabindex="-1">${thumbHtml}</a>` : thumbHtml}
            <div style="min-width:0">
              ${titleHtml}
              ${roleNote ? `<div style="font-size:0.76rem;color:#475569">${esc(roleNote)}</div>` : ""}
              ${(w?.ownVers.length || stLink) ? `<div style="margin-top:3px;display:flex;gap:4px;flex-wrap:wrap">${w?.ownVers.length ? `${shareBadgeFromVers(w.ownVers)} <span class="badge badge-ver">${esc(verSum.text)}</span>` : ""}${stLink}</div>` : ""}
            </div>
          </div>
          <div style="text-align:right;flex-shrink:0">
            <span class="badge ${badgeCls}">${esc(rankText)}</span>
            ${score ? `<div class="nominee-score">${esc(score)} 分</div>` : ""}
            ${curl ? `<div style="margin-top:2px;font-size:0.72rem"><a href="${esc(curl)}" target="_blank" rel="noopener noreferrer">来源 ↗</a></div>` : ""}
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
    const stLink = w ? steamStoreLinkHtml(w, false) : "";
    const isWin = res === "winner" || res === "inductee";
    const rankText = place
      ? `${isWin ? "🏆 " : ""}第 ${place} 名${tied ? " (并列)" : ""}`
      : `${isWin ? "🏆 " : ""}${RESULT_LABELS[res] || res}`;
    const edDisp = sid === "ludum-dare" ? `${edLbl} (${yr})` : `${edLbl} · ${sr?.short || sid}`;
    return `<tr>
      <td><a href="#awards?mode=explorer&series=${encodeURIComponent(sid)}&edition=${encodeURIComponent(eid)}"><strong>${esc(edDisp)}</strong></a></td>
      <td>
        ${wid ? `<a href="#work?id=${encodeURIComponent(wid)}"><strong>${esc(w?.title || disp)}</strong></a>` : `<strong>${esc(disp)}</strong>`}
        ${roleNote ? `<div style="font-size:0.76rem;color:#64748b">${esc(roleNote)}</div>` : ""}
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
          ${stLink || (!w?.ownVers.length ? `<span style="color:#94a3b8;font-size:0.79rem">未上架 Steam</span>` : "")}
        </div>
        ${w?.ownVers.length ? `<div style="font-size:0.75rem;color:#1e3a8a;margin-top:2px">已拥有: ${esc(verSum.text)}</div>` : ""}
      </td>
      <td>${curl ? `<a href="${esc(curl)}" target="_blank" rel="noopener noreferrer">来源 ↗</a>` : "—"}</td>
    </tr>`;
  }).join("");
  return `<div class="data-table-wrap"><table class="data-table">
    <thead><tr><th>届次</th><th>获奖或提名对象</th><th>奖项与类别</th><th>结果</th><th>商店形态与个人收藏</th><th>来源</th></tr></thead>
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
  navigate("awards", next, true);
}

/* ==================== 3. PERSONAL COLLECTION VIEW ==================== */
function initCollectionUI() {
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
  $("#coll-system").innerHTML = `<option value="">全部系统或掌机</option>` +
    `<option value="__deck">Steam Deck 验证 / 可玩</option>` +
    [...sysSet].sort().map(sys => `<option value="${esc(sys)}">${esc(sys)}</option>`).join("");

  const sortedAcqYears = [...acqYears].sort((a, b) => Number(b) - Number(a));
  $("#coll-acq-year").innerHTML = `<option value="">全部入库记录</option>` +
    `<option value="dated">有确切入库日期 (YYYY-MM-DD)</option>` +
    sortedAcqYears.map(y => `<option value="${y}">${y} 年入库</option>`).join("") +
    `<option value="older">2017 年及更早入库</option>` +
    `<option value="switch_order">Switch 购入顺位记录</option>`;

  $("#coll-store-cards").innerHTML = storeEntries.map(([st, offerCnt]) => {
    const gCnt = storeGameCounts.get(st) ?? 0;
    return `<button type="button" class="store-card" data-pick-store="${st}">
      <strong>${esc(COLLECTION.stores[st] || st)}</strong>
      <span>${fmtNum(gCnt)} 款游戏</span>
      <small>共 ${fmtNum(offerCnt)} 个已入库条目</small>
    </button>`;
  }).join("");

  $("#coll-store-cards").onclick = e => {
    const card = e.target.closest("[data-pick-store]");
    if (!card) return;
    const st = card.dataset.pickStore;
    $("#coll-store").value = $("#coll-store").value === st ? "" : st;
    syncCollFromForm();
  };
}

function renderCollectionView(params) {
  const form = $("#coll-form");
  const kind = params.get("kind") ?? "";
  // Auto-switch to offers mode when filtering specific non-game add-on types!
  collMode = (params.get("mode") === "offers" || (kind && kind !== "game")) ? "offers" : "works";
  $$("[data-coll-mode]").forEach(b => b.classList.toggle("active", b.dataset.collMode === collMode));
  lastListHash = location.hash || "#collection";

  const q = params.get("q") ?? "";
  const store = params.get("store") ?? "";
  const share = params.get("share") || (params.get("shareable") === "1" ? "any" : "");
  const system = params.get("system") || (params.get("deck") === "1" ? "__deck" : params.get("mac") === "1" ? "macOS" : "");
  const acqYear = params.get("acq_year") ?? "";
  const honor = params.get("honor") || (params.get("awarded") === "1" ? "any_award" : "");
  const sort = params.get("sort") || "acq_desc";

  form.elements.q.value = q;
  form.elements.store.value = store;
  form.elements.share.value = share;
  form.elements.kind.value = kind;
  form.elements.system.value = system;
  form.elements.acq_year.value = acqYear;
  form.elements.honor.value = honor;
  $("#coll-sort").value = sort;

  $$(".store-card").forEach(c => c.classList.toggle("active", c.dataset.pickStore === store));

  const tokens = normSearch(q).split(/\s+/).filter(Boolean);
  $("#coll-reset").hidden = !(q || store || share || kind || system || acqYear || honor);

  if (collMode === "works") {
    const verPred = { store, share, system, acqYear };
    const matchedVersMap = new Map();
    const ownedPool = MAINSTREAM_WORKS.filter(w => {
      const mv = matchingVersions(w, verPred);
      if (!mv.length) return false;
      if (!matchesHonor(w, honor)) return false;
      if (tokens.length && !tokens.every(t => w.search.includes(t))) return false;
      matchedVersMap.set(w.id, mv);
      return true;
    });

    const getVers = w => matchedVersMap.get(w.id) ?? w.ownVers;
    const sorted = sortWorks(ownedPool, sort, getVers);
    const pg = paginateList(sorted, params.get("page"), 36);
    $("#coll-count").innerHTML = `共 <strong>${fmtNum(pg.total)}</strong> 款已收藏游戏`;
    $("#coll-results").innerHTML = pg.slice.length
      ? `<div class="cards-grid">${pg.slice.map(w => renderGameCard(w, matchedVersMap.get(w.id), true)).join("")}</div>`
      : `<div class="empty-state">个人收藏中没有同时满足当前条件的游戏。</div>`;
    renderPagination($("#coll-pagination"), pg.page, pg.totalPages, nextP => {
      const next = new URLSearchParams(params);
      next.set("page", String(nextP));
      navigate("collection", next, false);
    });
    return;
  }

  // Offers mode (games, substantive DLCs, minor DLCs, soundtracks, demos)
  const matchedOffers = COLLECTION.offers.filter(o => {
    const [oStore, oKind, oName, oSec, , oSys, oDeck, oStatus, oShare, , , wid, oAcq, , oPrec] = o;
    if (oStatus !== "owned" && !kind) {
      if (!q && oStatus === "historical") return false;
    }
    if (store && oStore !== store) return false;
    if (kind === "game" && oKind !== "game" && oKind !== "edition_bundle") return false;
    if (kind === "dlc_any" && !["dlc", "dlc_substantive", "dlc_minor"].includes(oKind)) return false;
    if (kind && kind !== "game" && kind !== "dlc_any" && oKind !== kind) return false;
    if (share === "any" && oShare === "none") return false;
    if (share && share !== "any" && oShare !== share) return false;
    if (system === "__deck" && oDeck !== "verified" && oDeck !== "playable") return false;
    if (system && system !== "__deck" && !(oSys ?? []).includes(system)) return false;
    const w = wid ? WORK_BY_ID.get(wid) : null;
    if (honor && !matchesHonor(w, honor)) return false;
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
  $("#coll-count").innerHTML = `共 <strong>${fmtNum(pg.total)}</strong> 个已入库条目`;
  const rowsHtml = pg.slice.map(o => {
    const [oStore, oKind, oName, oSec, oYear, oSys, oDeck, oStatus, oShare, oUrl, oCov, wid, oAcq, oOrd, oPrec, oEd] = o;
    const thumb = coverUrl(oCov, "card");
    const shareTag = oShare !== "none"
      ? `<span class="badge badge-share">★ ${esc(SHARE_LABELS[oShare] || oShare)}</span>`
      : oStatus === "borrowed_family" ? `<span class="badge badge-subtle">家庭借入</span>`
      : oStatus === "historical" ? `<span class="badge badge-subtle">历史记录</span>`
      : oKind === "demo" ? `<span class="badge badge-nom">仅试玩/测试</span>`
      : `<span class="badge badge-owned">已拥有</span>`;
    const kindCls = oKind === "dlc_substantive" ? "badge-dlc"
      : oKind === "soundtrack" ? "badge-music"
      : oKind === "demo" ? "badge-nom"
      : "badge-subtle";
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
        <span class="badge ${kindCls}">${esc(OFFER_KIND_LABELS[oKind] || oKind)}</span>
        ${oDeck === "verified" ? `<span class="badge badge-deck">Deck 绿标</span>` : ""}
      </td>
      <td style="white-space:nowrap;font-variant-numeric:tabular-nums;font-size:0.82rem">${esc(formatAcqLabel(oAcq, oOrd, oPrec, false))}</td>
      <td>${shareTag}</td>
      <td>${oUrl ? `<a href="${esc(oUrl)}" target="_blank" rel="noopener noreferrer">商店页 ↗</a>` : `<span>${oYear ?? "—"}</span>`}</td>
    </tr>`;
  }).join("");

  $("#coll-results").innerHTML = pg.slice.length
    ? `<div class="data-table-wrap"><table class="data-table">
        <thead><tr><th>条目名称与对应版本</th><th>平台与支持系统</th><th>内容形态</th><th>入库时间</th><th>持有与共享</th><th>商店链接</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table></div>`
    : `<div class="empty-state">没有符合条件的入库条目。</div>`;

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
  const kindV = form.elements.kind.value;
  if (collMode === "offers" || (kindV && kindV !== "game")) next.set("mode", "offers");
  const q = form.elements.q.value.trim();
  if (q) next.set("q", q);
  for (const sel of ["store", "share", "kind", "system", "acq_year", "honor"]) {
    if (form.elements[sel].value) next.set(sel, form.elements[sel].value);
  }
  const sort = $("#coll-sort").value;
  if (sort && sort !== "acq_desc") next.set("sort", sort);
  navigate("collection", next, true);
}

/* ==================== 4. UNIFIED WORK DETAIL VIEW ==================== */
function renderDetailSteamSaleBadge(ls, fallbackStCode, url) {
  const stCode = ls?.stCode ?? fallbackStCode ?? 1;
  if (stCode === 2) return `<span class="badge badge-delisted">已下架</span>`;
  if (stCode === 3) return `<span class="badge badge-upcoming">未发售</span>`;
  if ((stCode === 1 || stCode === 4) && (ls?.discPct ?? 0) > 0) {
    const finalStr = fmtPrice(ls.cur, ls.finalCents);
    const origStr = fmtPrice(ls.cur, ls.origCents);
    const endStr = fmtSaleEnd(ls.endTs);
    const lockTag = stCode === 4 ? "锁区 " : "";
    const lowHtml = ls.lowFlag ? `<span class="sale-low-dot">·新低</span>` : "";
    const tip = [
      `特卖 -${ls.discPct}%：现价 ${finalStr}${origStr ? `（原价 ${origStr}）` : ""}`,
      endStr ? `截止 ${endStr}` : "",
    ].filter(Boolean).join(" · ");
    const inner = `<span class="sale-chip">-${ls.discPct}%</span><span>${esc(lockTag)}</span>${origStr ? ` <del class="orig-price">${esc(origStr)}</del>` : ""} <strong>${esc(finalStr)}</strong>${lowHtml}`;
    return url
      ? `<a class="badge badge-steam-sale" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(tip)}">${inner} ↗</a>`
      : `<span class="badge badge-steam-sale" title="${esc(tip)}">${inner}</span>`;
  }
  const priceStr = ls ? fmtPrice(ls.cur, ls.finalCents) : "";
  if (stCode === 4) {
    return `<span class="badge badge-cn-locked">锁国区在售${priceStr ? ` · ${esc(priceStr)}` : ""}</span>`;
  }
  return `<span class="badge badge-steam-link">在售${priceStr ? ` · ${esc(priceStr)}` : ""}</span>`;
}

function renderDetailAddonRows(list) {
  return list.map(a => {
    const [extId, store, aKind, name, yr, rawStCode, ownSt, acqAt, rawUrl] = a;
    const [kindLbl, kindCls] = ADDON_KIND_BADGES[aKind] || ["附加内容", "badge-subtle"];
    const url = store === "steam" ? `https://store.steampowered.com/app/${extId}/` : rawUrl;
    const ls = store === "steam" ? getLiveSteam(extId) : null;
    const saleBadge = store === "steam"
      ? renderDetailSteamSaleBadge(ls, rawStCode, url)
      : (rawStCode === 2 ? `<span class="badge badge-delisted">已下架</span>` : `<span class="badge badge-steam-link">在售</span>`);
    const revStr = ls?.spct != null ? `<small style="display:block;color:#64748b;margin-top:1px">Steam 好评 ${ls.spct}% (${fmtNum(ls.scnt)})</small>` : "";
    const ownBadge = ownSt === "owned"
      ? `<span class="badge badge-owned">已拥有${acqAt ? ` · ${esc(acqAt)}` : ""}</span>`
      : ownSt === "borrowed_family"
        ? `<span class="badge badge-subtle">家庭借入</span>`
        : `<span style="color:#64748b;font-size:0.8rem">未拥有</span>`;
    return `<tr>
      <td><strong>${esc(name)}</strong>${revStr}</td>
      <td><span class="badge ${kindCls}">${esc(kindLbl)}</span></td>
      <td>${yr ?? "—"}</td>
      <td>${saleBadge}</td>
      <td>${ownBadge}</td>
      <td>${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">打开商店 ↗</a>` : "—"}</td>
    </tr>`;
  }).join("");
}

async function renderWorkDetail(workId) {
  const container = $("#work-detail-container");
  container.innerHTML = `<div class="empty-state">正在读取详情…</div>`;

  let summary = WORK_BY_ID.get(workId);
  if (!summary && !VN_LOADED) {
    await ensureVnLoaded();
    summary = WORK_BY_ID.get(workId);
  }
  if (!summary) {
    container.innerHTML = `<div class="detail-back-bar"><a href="${esc(lastListHash)}">← 返回列表</a></div><div class="empty-state">未找到编号为 ${esc(workId)} 的记录。</div>`;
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
  const deckOwned = ownVers.find(v => v[3] === "verified" || v[3] === "playable")?.[3] || summary.deck;
  const effMc = summary.mc ?? detail.mc;
  const effOc = summary.oc ?? null;
  const effVndb = summary.vndb ?? detail.vndb;
  const effVndbV = summary.vndb_v ?? detail.vndb_v;
  const effSpct = summary.spct ?? detail.spct;
  const effScnt = summary.scnt ?? detail.scnt;
  const effThinky = summary.thinky || detail.thinky;

  const badges = [
    awardBadgeHtml(summary.wins, summary.noms, summary.awMask),
    effThinky ? `<span class="badge badge-thinky">Thinky 精选解谜</span>` : "",
    shareBadgeFromVers(ownVers, borrowedOnly),
    steamStoreLinkHtml(summary, false, true),
    detail.addon_only?.length ? `<span class="badge badge-nom">仅持有${detail.addon_only.map(k => OFFER_KIND_LABELS[k] || k).join("/")} (未拥有本体)</span>` : "",
    deckOwned === "verified" ? `<span class="badge badge-deck">Steam Deck 验证</span>` : deckOwned === "playable" ? `<span class="badge badge-subtle">Steam Deck 可玩</span>` : "",
    effMc ? `<span class="badge badge-subtle">Metacritic ${effMc}</span>` : "",
    effOc ? `<span class="badge badge-subtle">OpenCritic ${effOc}</span>` : "",
    effVndb ? `<span class="badge badge-subtle">VNDB ${(effVndb / 100).toFixed(2)}${effVndbV ? ` (${fmtNum(effVndbV)} 票)` : ""}</span>` : "",
    effSpct != null ? `<span class="badge badge-subtle">Steam 好评 ${effSpct}% (${fmtNum(effScnt)})</span>` : "",
    detail.hltb ? `<span class="badge badge-subtle">主线约 ${detail.hltb.toFixed(1)} 小时</span>` : "",
  ].filter(Boolean).join("");

  const ownedSummaryLine = ownVers.length
    ? ownVers.map(v => `${v[7]}（支持 ${v[1].join(" / ")}${v[2] !== "none" ? ` · ★${SHARE_LABELS[v[2]] || v[2]}` : ""} · ${formatAcqLabel(v[4], v[5], v[6], false)}）`).join("；")
    : detail.addon_only?.length
      ? `未拥有游戏本体（账号内仅有 ${detail.addon_only.map(k => OFFER_KIND_LABELS[k] || k).join("、")}）`
      : borrowedOnly
        ? "通过 Steam 家庭共享借入可玩"
        : "尚未入库";

  // 1. Playable Editions & Storefront Offers Panel
  let offersHtml = "";
  if (detail.offers?.length) {
    const oRows = detail.offers.map(o => {
      const oAid = o.store === "steam" ? extractSteamAid(o.url) : null;
      const ls = oAid ? getLiveSteam(oAid) : null;
      const saleSt = ls
        ? ({ 1: "live", 2: "delisted", 3: "upcoming", 4: "cn_locked" }[ls.stCode] || "live")
        : (o.sale || (o.delisted ? "delisted" : "live"));
      const storeTag = saleSt === "delisted" ? ` <span class="badge badge-delisted">已下架</span>`
        : saleSt === "upcoming" ? ` <span class="badge badge-upcoming">未发售</span>`
        : saleSt === "cn_locked" ? ` <span class="badge badge-cn-locked">锁国区</span>`
        : "";
      const livePriceBadge = (o.store === "steam" && ls && (ls.stCode === 1 || ls.stCode === 4))
        ? ` ${renderDetailSteamSaleBadge(ls, ls.stCode, o.url)}`
        : "";
      let statusBadge = "";
      if (o.status === "unowned") {
        statusBadge = saleSt === "delisted" ? `<span class="badge badge-delisted">未拥有 · 已下架</span>`
          : saleSt === "upcoming" ? `<span class="badge badge-upcoming">未拥有 · 未发售</span>`
          : `<span style="color:#64748b;font-size:0.8rem">未拥有</span>${livePriceBadge}`;
      } else if (o.share && o.share !== "none") {
        statusBadge = `<span class="badge badge-share">★ ${esc(SHARE_LABELS[o.share] || o.share)}</span>${livePriceBadge}`;
      } else if (o.status === "borrowed_family") {
        statusBadge = `<span class="badge badge-subtle">家庭借入</span>${livePriceBadge}`;
      } else if (o.status === "historical") {
        statusBadge = `<span class="badge badge-subtle">历史记录</span>`;
      } else if (o.kind === "demo") {
        statusBadge = `<span class="badge badge-nom">仅试玩/测试</span>`;
      } else {
        statusBadge = `<span class="badge badge-owned">已拥有</span>${livePriceBadge}`;
      }

      const acqCell = o.status === "unowned" ? "—" : formatAcqLabel(o.acq, o.ord, o.prec, false);
      const prodLabel = o.role === "included_work"
        ? (o.prod_kind === "dlc" ? "合集收录 (Steam DLC)" : "合集收录")
        : o.prod_kind === "dlc"
          ? "DLC 形态售卖"
          : (OFFER_KIND_LABELS[o.kind] || "游戏本体");
      return `<tr>
        <td><strong>${esc(o.name)}</strong>${storeTag}</td>
        <td>${esc(o.edition || "标准版")}</td>
        <td>${esc(CATALOG.stores[o.store] || o.store)}</td>
        <td>${ o.prod_kind === "dlc" ? `<span class="badge badge-dlc">${esc(prodLabel)}</span>` : esc(prodLabel) }</td>
        <td>${esc((o.systems ?? []).join(" / ")) || "—"}</td>
        <td style="white-space:nowrap;font-variant-numeric:tabular-nums">${esc(acqCell)}</td>
        <td>${statusBadge}</td>
        <td>${o.url ? `<a href="${esc(o.url)}" target="_blank" rel="noopener noreferrer">打开商店 ↗</a>` : "—"}</td>
      </tr>`;
    }).join("");
    offersHtml = `<section class="panel-box">
      <h2>商店版本与售卖形态 (${detail.offers.length} 项)</h2>
      <div class="data-table-wrap"><table class="data-table">
        <thead><tr><th>商店商品名称</th><th>对应版本</th><th>商店平台</th><th>售卖形态</th><th>支持系统</th><th>入库时间</th><th>收藏与在售状态</th><th>商店链接</th></tr></thead>
        <tbody>${oRows}</tbody>
      </table></div>
    </section>`;
  }

  // 2. Linked Add-ons Panel (Substantive DLC + Soundtrack + Collapsible Minor DLC)
  let addonsHtml = "";
  if (detail.addons?.length) {
    const subList = detail.addons.filter(a => a[2] === "dlc_substantive");
    const ostList = detail.addons.filter(a => a[2] === "soundtrack");
    const minList = detail.addons.filter(a => a[2] === "dlc_minor");
    const coreList = [...subList, ...ostList];
    const ownSub = subList.filter(a => a[6] === "owned").length;
    const ownOst = ostList.filter(a => a[6] === "owned").length;
    const ownMin = minList.filter(a => a[6] === "owned").length;

    addonsHtml = `<section class="panel-box">
      <h2>关联 DLC、资料片与原声音轨 (${detail.addons.length} 项)</h2>
      <div class="award-summary-bar">
        ${subList.length ? `<span class="badge badge-dlc">实质性 DLC：已拥有 ${ownSub} / ${subList.length}</span>` : ""}
        ${ostList.length ? `<span class="badge badge-music">原声音轨：已拥有 ${ownOst} / ${ostList.length}</span>` : ""}
        ${minList.length ? `<span class="badge badge-subtle">非实质性外观与杂项：已拥有 ${ownMin} / ${minList.length}</span>` : ""}
      </div>
      ${coreList.length ? `<div class="data-table-wrap"><table class="data-table">
        <thead><tr><th>名称</th><th>分类</th><th>年份</th><th>在售状态</th><th>个人收藏</th><th>商店链接</th></tr></thead>
        <tbody>${renderDetailAddonRows(coreList)}</tbody>
      </table></div>` : ""}
      ${minList.length ? `<details class="minor-addons-fold"${!coreList.length ? " open" : ""}>
        <summary>展开非实质性 DLC（外观、贴纸、设定集与预购道具，共 ${minList.length} 项${ownMin ? `，已拥有 ${ownMin} 项` : ""}）</summary>
        <div class="data-table-wrap" style="border:0;border-radius:0;box-shadow:none"><table class="data-table">
          <thead><tr><th>名称</th><th>分类</th><th>年份</th><th>在售状态</th><th>个人收藏</th><th>商店链接</th></tr></thead>
          <tbody>${renderDetailAddonRows(minList)}</tbody>
        </table></div>
      </details>` : ""}
    </section>`;
  }

  // 3. Awards History Panel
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
            ${roleNote ? `<div style="font-size:0.77rem;color:#475569;margin-top:2px">${esc(roleNote)}</div>` : ""}
          </div>
          <div style="text-align:right;flex-shrink:0">
            <span class="badge ${resultBadgeClass(res, place)}">${esc(rankText)}</span>
            ${score ? `<div class="nominee-score">${esc(score)} 分</div>` : ""}
            ${curl ? `<div style="margin-top:2px;font-size:0.72rem"><a href="${esc(curl)}" target="_blank" rel="noopener noreferrer">来源 ↗</a></div>` : ""}
          </div>
        </li>`;
      }).join("");
      return `<div class="award-series-group">
        <div class="award-series-group-head">
          <a href="#awards?mode=explorer&series=${encodeURIComponent(sid)}&edition=${encodeURIComponent(eid)}"><strong>${esc(headTitle)}</strong></a>
          <span style="font-size:0.77rem;color:#64748b">查看当届完整榜单 →</span>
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

  // 4. Editions & Related Works Panel
  let editionsHtml = "";
  if (detail.editions?.length > 1 || detail.rels?.length) {
    const edItems = (detail.editions ?? []).map(([ename, ekind, edate]) =>
      `<li><strong>${esc(ename)}</strong> · <span style="color:#475569">${esc(EDITION_KIND_LABELS[ekind] || ekind)}</span>${edate ? ` (${esc(edate)})` : ""}</li>`
    ).join("");
    const relItems = (detail.rels ?? []).map(([targetId, targetTitle, relKey, inv]) => {
      const label = REL_LABELS[relKey]?.[inv] || "关联作品";
      return `<li><span class="badge badge-subtle">${esc(label)}</span> <a href="#work?id=${encodeURIComponent(targetId)}"><strong>${esc(targetTitle)}</strong></a></li>`;
    }).join("");
    editionsHtml = `<section class="panel-box">
      <h2>版本与系列关联</h2>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px">
        ${edItems ? `<div><h3 style="font-size:0.93rem;margin:0 0 8px">包含版本</h3><ul style="margin:0;padding-left:18px">${edItems}</ul></div>` : ""}
        ${relItems ? `<div><h3 style="font-size:0.93rem;margin:0 0 8px">重做、续作与扩展</h3><ul style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px">${relItems}</ul></div>` : ""}
      </div>
    </section>`;
  }

  // 5. External Catalogs Panel
  let extHtml = "";
  if (detail.ext?.length) {
    const extLabels = {
      igdb: "IGDB", steam_app: "Steam AppID", vndb: "VNDB",
      wikidata: "Wikidata", thinky: "Thinky Games", eshop: "Nintendo 编号",
      gog: "GOG 编号", epic: "Epic 编号", dice: "D.I.C.E.", xbox_bigid: "Xbox 编号",
      ldjam: "Ludum Dare 参赛页",
    };
    const links = detail.ext.map(([prov, eid, eurl]) => {
      const text = `${extLabels[prov] || prov}: ${eid}`;
      return eurl
        ? `<a class="badge badge-subtle" style="padding:4px 9px" href="${esc(eurl)}" target="_blank" rel="noopener noreferrer">${esc(text)} ↗</a>`
        : `<span class="badge badge-subtle" style="padding:4px 9px">${esc(text)}</span>`;
    }).join(" ");
    extHtml = `<section class="panel-box"><h2>外部数据库索引</h2><div style="display:flex;gap:7px;flex-wrap:wrap">${links}</div></section>`;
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
          <div><dt>作品类型</dt><dd>${esc((detail.genres ?? []).join("、") || "电子游戏")}</dd></div>
          <div style="grid-column: 1 / -1"><dt>发行平台</dt><dd>${esc((detail.plats ?? []).join(" · ") || "未公开")}</dd></div>
          <div style="grid-column: 1 / -1"><dt>个人收藏版本</dt><dd class="owned-kv-highlight">${esc(ownedSummaryLine)}</dd></div>
        </dl>
      </div>
    </div>
    <div class="detail-panels">
      ${offersHtml}
      ${addonsHtml}
      ${awardsHtml}
      ${editionsHtml}
      ${extHtml}
    </div>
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
  const view = ["catalog", "awards", "collection", "work"].includes(viewName) ? viewName : "catalog";
  const params = new URLSearchParams(queryStr);

  for (const v of ["catalog", "awards", "collection", "work"]) {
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
  }

  if (!keepScroll) window.scrollTo({ top: 0, behavior: "instant" });
}

async function boot() {
  try {
    const [catData, liveData] = await Promise.all([
      loadJson("./data/catalog.json"),
      loadJson(`./data/live.json?t=${Math.floor(Date.now() / 300000)}`).catch(() => null),
    ]);
    CATALOG = catData;
    LIVE = liveData;
    MAINSTREAM_WORKS = CATALOG.works.map(r => applyLiveToWork(hydrateWork(r, false)));
    ALL_WORKS = MAINSTREAM_WORKS;
    for (const w of MAINSTREAM_WORKS) WORK_BY_ID.set(w.id, w);
    initCatalogFilters();

    const catForm = $("#catalog-form");
    let qTimer;
    catForm.elements.q.addEventListener("input", e => {
      if (e.isComposing) return;
      clearTimeout(qTimer);
      qTimer = setTimeout(() => syncCatalogFromForm(), 160);
    });
    catForm.elements.q.addEventListener("compositionend", () => syncCatalogFromForm());
    catForm.addEventListener("change", e => { if (e.target.name !== "q") syncCatalogFromForm(); });
    catForm.addEventListener("submit", e => e.preventDefault());
    catForm.addEventListener("reset", e => {
      e.preventDefault();
      navigate("catalog", new URLSearchParams(), false);
    });
    $("#cat-sort").addEventListener("change", () => syncCatalogFromForm());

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
      const next = new URLSearchParams();
      if (collMode === "offers") next.set("mode", "offers");
      navigate("collection", next, false);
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
