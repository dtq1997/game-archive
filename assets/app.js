import { coverUrl, fallbackCoverUrl, isPortraitHint, coverMediaRole, iconUrl, monogramText } from "./cdn.js?v=20261202-2";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtNum = n => Number(n ?? 0).toLocaleString("zh-CN");
const normSearch = s => String(s ?? "").normalize("NFKC").toLowerCase().trim();

const GLOBAL_REGIONS_LIST = [
  { code: "cn", cc: "CN", cur: "CNY", name: "中国大陆", sym: "¥", idx: 4, shift: 0, whole: false, aliases: "国区 大陆 人民币 rmb" },
  { code: "hk", cc: "HK", cur: "HKD", name: "中国香港", sym: "HK$", idx: 5, shift: 2, whole: false, aliases: "港区 香港 港币" },
  { code: "tw", cc: "TW", cur: "TWD", name: "中国台湾", sym: "NT$", idx: -1, shift: -1, whole: true, aliases: "台区 台湾 新台币" },
  { code: "jp", cc: "JP", cur: "JPY", name: "日本", sym: "JP¥", idx: 6, shift: 4, whole: true, aliases: "日区 日元" },
  { code: "kr", cc: "KR", cur: "KRW", name: "韩国", sym: "₩", idx: -1, shift: -1, whole: true, aliases: "韩区 韩元" },
  { code: "us", cc: "US", cur: "USD", name: "美国", sym: "$", idx: 7, shift: 6, whole: false, aliases: "美区 美元" },
  { code: "eu", cc: "DE", cur: "EUR", name: "欧元区", sym: "€", idx: -1, shift: -1, whole: false, aliases: "欧洲 德国 欧元" },
  { code: "gb", cc: "GB", cur: "GBP", name: "英国", sym: "£", idx: -1, shift: -1, whole: false, aliases: "英区 英镑" },
  { code: "ru", cc: "RU", cur: "RUB", name: "俄罗斯", sym: "₽", idx: -1, shift: -1, whole: true, aliases: "俄区 卢布" },
  { code: "ua", cc: "UA", cur: "UAH", name: "乌克兰", sym: "₴", idx: -1, shift: -1, whole: true, aliases: "乌区 格里夫纳" },
  { code: "tr", cc: "TR", cur: "USD", name: "土耳其", sym: "$", idx: -1, shift: -1, whole: false, aliases: "土区 中东美元 mena-usd" },
  { code: "ar", cc: "AR", cur: "USD", name: "阿根廷", sym: "$", idx: -1, shift: -1, whole: false, aliases: "阿区 拉美美元 latam-usd" },
  { code: "sg", cc: "SG", cur: "SGD", name: "新加坡", sym: "S$", idx: -1, shift: -1, whole: false, aliases: "新元" },
  { code: "my", cc: "MY", cur: "MYR", name: "马来西亚", sym: "RM", idx: -1, shift: -1, whole: false, aliases: "大马 令吉" },
  { code: "th", cc: "TH", cur: "THB", name: "泰国", sym: "฿", idx: -1, shift: -1, whole: false, aliases: "泰铢" },
  { code: "vn", cc: "VN", cur: "VND", name: "越南", sym: "₫", idx: -1, shift: -1, whole: true, aliases: "越南盾" },
  { code: "id", cc: "ID", cur: "IDR", name: "印尼", sym: "Rp", idx: -1, shift: -1, whole: true, aliases: "印度尼西亚 印尼盾" },
  { code: "ph", cc: "PH", cur: "PHP", name: "菲律宾", sym: "₱", idx: -1, shift: -1, whole: false, aliases: "比索" },
  { code: "in", cc: "IN", cur: "INR", name: "印度", sym: "₹", idx: -1, shift: -1, whole: true, aliases: "卢比" },
  { code: "pk", cc: "PK", cur: "USD", name: "巴基斯坦", sym: "$", idx: -1, shift: -1, whole: false, aliases: "南亚美元区 sasia-usd" },
  { code: "au", cc: "AU", cur: "AUD", name: "澳大利亚", sym: "A$", idx: -1, shift: -1, whole: false, aliases: "澳区 澳元" },
  { code: "nz", cc: "NZ", cur: "NZD", name: "新西兰", sym: "NZ$", idx: -1, shift: -1, whole: false, aliases: "纽元" },
  { code: "ca", cc: "CA", cur: "CAD", name: "加拿大", sym: "CA$", idx: -1, shift: -1, whole: false, aliases: "加区 加元" },
  { code: "mx", cc: "MX", cur: "MXN", name: "墨西哥", sym: "Mex$", idx: -1, shift: -1, whole: false, aliases: "墨区" },
  { code: "br", cc: "BR", cur: "BRL", name: "巴西", sym: "R$", idx: -1, shift: -1, whole: false, aliases: "雷亚尔" },
  { code: "cl", cc: "CL", cur: "CLP", name: "智利", sym: "CLP$", idx: -1, shift: -1, whole: true, aliases: "" },
  { code: "co", cc: "CO", cur: "COP", name: "哥伦比亚", sym: "COL$", idx: -1, shift: -1, whole: true, aliases: "" },
  { code: "pe", cc: "PE", cur: "PEN", name: "秘鲁", sym: "S/.", idx: -1, shift: -1, whole: false, aliases: "索尔" },
  { code: "uy", cc: "UY", cur: "UYU", name: "乌拉圭", sym: "$U", idx: -1, shift: -1, whole: true, aliases: "" },
  { code: "cr", cc: "CR", cur: "CRC", name: "哥斯达黎加", sym: "₡", idx: -1, shift: -1, whole: true, aliases: "" },
  { code: "ch", cc: "CH", cur: "CHF", name: "瑞士", sym: "CHF", idx: -1, shift: -1, whole: false, aliases: "瑞郎" },
  { code: "no", cc: "NO", cur: "NOK", name: "挪威", sym: "kr", idx: -1, shift: -1, whole: false, aliases: "挪威克朗" },
  { code: "pl", cc: "PL", cur: "PLN", name: "波兰", sym: "zł", idx: -1, shift: -1, whole: false, aliases: "兹罗提" },
  { code: "kz", cc: "KZ", cur: "KZT", name: "哈萨克斯坦", sym: "₸", idx: -1, shift: -1, whole: true, aliases: "哈区 坚戈" },
  { code: "by", cc: "BY", cur: "USD", name: "白俄罗斯", sym: "$", idx: -1, shift: -1, whole: false, aliases: "独联体美元区 cis-usd" },
  { code: "il", cc: "IL", cur: "ILS", name: "以色列", sym: "₪", idx: -1, shift: -1, whole: false, aliases: "谢克尔" },
  { code: "sa", cc: "SA", cur: "SAR", name: "沙特", sym: "SR", idx: -1, shift: -1, whole: false, aliases: "沙特阿拉伯 里亚尔" },
  { code: "ae", cc: "AE", cur: "AED", name: "阿联酋", sym: "AED", idx: -1, shift: -1, whole: false, aliases: "迪拉姆" },
  { code: "qa", cc: "QA", cur: "QAR", name: "卡塔尔", sym: "QR", idx: -1, shift: -1, whole: false, aliases: "" },
  { code: "kw", cc: "KW", cur: "KWD", name: "科威特", sym: "KD", idx: -1, shift: -1, whole: false, aliases: "第纳尔" },
  { code: "za", cc: "ZA", cur: "ZAR", name: "南非", sym: "R", idx: -1, shift: -1, whole: false, aliases: "兰特" },
];
const REGION_TOTAL_COUNT = GLOBAL_REGIONS_LIST.length;
const REGION_META = Object.fromEntries(GLOBAL_REGIONS_LIST.map(r => [r.code, r]));
const REGION_KEYS = ["cn", "hk", "jp", "us"];
const QUICK_REGION_KEYS = ["cn", "hk", "tw", "jp", "us", "eu", "gb", "kr", "ua", "tr", "ar", "ru"];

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
  inductee: "入选",
  runner_up: "亚军",
  third_place: "季军",
  finalist: "入围",
  jury_selection: "评审推荐",
  honorable_mention: "荣誉提及",
};

const EDITION_KIND_LABELS = {
  original: "原版",
  port: "平台移植版",
  remaster: "高清复刻版",
  complete_edition: "完全版或合集版",
  vr_edition: "VR 版本",
  upgrade_pack: "版本升级包",
};

const REL_LABELS = {
  remake_of: ["原作", "重制或复刻版"],
  sequel_to: ["前作", "续作"],
  spinoff_of: ["原作", "衍生作"],
  expansion_of: ["所属游戏", "资料片"],
  dlc_of: ["所属游戏", "DLC"],
  soundtrack_of: ["对应游戏", "游戏原声带"],
  requires: ["依赖原作", "玩家自制战役或模组"],
  inspired_by: ["设计灵感来源", "受本作启发"],
};

const OFFER_KIND_LABELS = {
  game: "游戏本体",
  bundle: "合集或完全版",
  edition_bundle: "豪华版或套装",
  dlc_work: "独立参评 DLC",
  dlc: "DLC 与扩展",
  dlc_substantive: "玩法扩展与剧情 DLC",
  dlc_minor: "外观与附加道具",
  soundtrack: "游戏原声带",
  demo: "试玩版",
  other: "其他内容",
};

const RELEASE_KIND_BADGES = {
  game: ["游戏本体", "badge-steam-link"],
  dlc_substantive: ["玩法扩展与剧情 DLC", "badge-dlc"],
  soundtrack: ["游戏原声带", "badge-music"],
  bundle: ["合集与捆绑包", "badge-bundle"],
  dlc_minor: ["外观与附加道具", "badge-subtle"],
  demo: ["试玩版", "badge-nom"],
};

const ADDON_KIND_BADGES = {
  dlc_substantive: ["玩法扩展与剧情 DLC", "badge-dlc"],
  soundtrack: ["游戏原声带", "badge-music"],
  dlc_minor: ["外观与附加道具", "badge-subtle"],
};

const DOM_KEYS = [
  "goty_grand", "design_innovation", "narrative_character", "visual_art",
  "audio_performance", "tech_engineering", "indie_impact", "genre_platform",
];
const DOM_INDEX = Object.fromEntries(DOM_KEYS.map((k, i) => [k, i]));
const DOM_SHORT_ZH = ["综合大奖", "游戏设计", "叙事", "美术", "音乐", "技术", "独立与社会议题", "类型与平台"];

const SPEC_TAG_DEFS = [
  ["puzzle_craft", "谜题设计"],
  ["control_feel", "操控与手感"],
  ["system_altctrl", "系统机制与特殊控制器"],
  ["interactive_music", "互动配乐与音效"],
  ["horror", "恐怖与惊悚游戏"],
  ["vr_xr", "VR 与扩展现实"],
  ["tabletop_strategy", "数字桌游与策略游戏"],
  ["adventure_if", "互动小说与冒险游戏"],
  ["rpg_craft", "角色扮演游戏"],
  ["accessibility", "无障碍设计"],
  ["localization", "翻译与本地化"],
  ["underrated_youth", "被低估作品与少儿评选"],
];
const SPEC_TAG_INDEX = Object.fromEntries(SPEC_TAG_DEFS.map(([k], i) => [k, i]));

const POOL_MASK_BITS = {
  igf_entered: 1,
  igf_snubbed: 2,
  igf_multi: 4,
  showcase_any: 8,
  day_of_devs_megabooth: 16,
  ludonarracon_wholesome: 32,
  cerebral_warp: 64,
  thinky_essential: 128,
  thinky_favorite: 256,
  ifdb_alltime: 512,
  designer_lineage: 1024 | 2048,
};

const ACQ_STORE_BITS = {
  itch: 1,
  gog: 2,
  epic: 4,
  nintendo_eshop: 8,
  playstation_store: 16,
  xbox_store: 32,
  web_free: 64,
  mobile: 128,
  vn_store: 256,
  retro_archival: 512 | 1024,
  steam_lineage: 2048,
  ea_app: 4096,
};

const STORE_CHIP_LABELS = {
  steam: "Steam",
  itch: "itch.io",
  gog: "GOG",
  epic: "Epic",
  web_free: "网页版或免费下载",
  nintendo_eshop: "Switch",
  playstation_store: "PlayStation",
  xbox_store: "Xbox",
  mobile: "iOS / Android",
  vn_store: "DLsite 等商店",
  ea_app: "EA / PC 启动器",
  no_steam: "无 Steam 版",
  steam_lineage: "重制或续作在 Steam",
  retro_archival: "老主机与历史作品",
};

const FACET_CHIP_LABELS = {
  award: {
    any_award: "有奖项记录",
    winner: "获奖或入选",
    finalist: "提名或入围",
    mention: "荣誉提及",
    multi: "多项获奖",
    prerelease: "发售前获选",
    none: "无奖项记录",
  },
  dom: {
    "cons:any": "同类别获 ≥2 个奖项认可",
    "cons:design_innovation": "设计获 ≥2 个奖项认可",
    "cons:narrative_character": "叙事获 ≥2 个奖项认可",
    "cons:visual_art": "美术获 ≥2 个奖项认可",
    "cons:audio_performance": "音乐获 ≥2 个奖项认可",
    "cons:goty_grand": "综合大奖获 ≥2 个奖项认可",
    "dom:design_innovation": "类别：设计与创新",
    "dom:narrative_character": "类别：叙事与角色",
    "dom:visual_art": "类别：美术与动画",
    "dom:audio_performance": "类别：音乐与表演",
    "dom:tech_engineering": "类别：技术与工程",
    "dom:indie_impact": "类别：独立与社会议题",
    "dom:goty_grand": "类别：综合大奖",
    "pool:igf_snubbed": "曾报名 IGF 但未入围",
    "pool:igf_multi": "参加过至少两届 IGF",
    "pool:igf_entered": "有 IGF 报名记录",
    "pool:not_igf": "无 IGF 报名记录",
    "pool:curated_zero_award": "无正式奖项 · 入选展会或推荐",
    "pool:showcase_any": "入选独立游戏展或展映",
    "pool:day_of_devs_megabooth": "Day of the Devs 或 Indie MEGABOOTH",
    "pool:ludonarracon_wholesome": "LudoNarraCon 或 Wholesome Direct",
    "pool:cerebral_warp": "Cerebral 解谜节或 Warp Door",
    "pool:thinky_essential": "Thinky 入门推荐代表作",
    "pool:ifdb_alltime": "互动小说票选 Top 50",
    "pool:designer_lineage": "设计灵感与玩家自制战役",
    ...Object.fromEntries(SPEC_TAG_DEFS.map(([k, v]) => [`tag:${k}`, `方向：${v}`])),
  },
  qual: {
    thinky: "Thinky 解谜",
    steam_overwhelming: "Steam 好评如潮",
    mc_90: "Metacritic ≥ 90",
    mc_85: "Metacritic ≥ 85",
    oc_90: "OpenCritic ≥ 90",
    oc_85: "OpenCritic ≥ 85",
    vndb_85: "VNDB ≥ 8.5",
    vndb_80: "VNDB ≥ 8.0",
    recognized_any: "有奖项或高评价",
  },
  rkind: {
    game: "游戏本体",
    dlc_substantive: "玩法扩展与剧情 DLC",
    soundtrack: "游戏原声带",
    bundle: "合集与捆绑包",
    dlc_minor: "外观与附加道具",
    demo: "试玩版",
  },
  prod: {
    game: "单独发售",
    dlc: "作为 DLC 发售",
    comp: "收录于合集",
  },
  deal: {
    sale: "打折中",
    sale_50: "≥50% OFF",
    sale_75: "≥75% OFF",
    free: "免费",
    priced: "付费",
  },
  own: {
    owned: "已拥有",
    unowned: "未拥有",
    share_any: "支持共享",
    steam_family: "Steam 家庭共享",
    switch_card: "Switch 虚拟游戏卡",
    gog_drm_free: "GOG 无 DRM",
    borrowed: "家庭共享借入",
  },
};

let CATALOG = null;
let LIVE = null;
let AWARDS = null;
let POOLS = null;
let COLLECTION = null;
let RELEASES = null;
let VN_LOADED = false;
let ALL_WORKS = [];
let MAINSTREAM_WORKS = [];
let WORK_BY_ID = new Map();
let WORK_BY_STEAM_AID = new Map();
let RELEASE_BY_ID = new Map();
let SERIES_SHORT_MAP = new Map();
const SHARD_CACHE = new Map();
const STEAM_URL_AID_RE = /store\.steampowered\.com\/app\/(\d+)/;
const STEAM_URL_BUNDLE_RE = /store\.steampowered\.com\/bundle\/(\d+)/;

const EDGE_API = "https://game-archive-live.dtq-game-archive.workers.dev";
const LIVE_OWNED_MAP = new Map();       // aid -> { acqAt, shareable }
const LIVE_APPLIED_OWNED = new Set();   // aids dynamically added to in-memory works/stats
const EDGE_DELTA_APPS = new Map();      // aid -> formatted delta item from D1/live
const LIVE_CCU_BY_AID = new Map();      // aid -> current concurrent players
const LIVE_HDR_BY_AID = new Map();      // aid -> SHA1 header subpath
const LIVE_EXTRA_REGIONS = new Map();   // `${aid}:${reg}` -> raw region price tuple or state int
const ALL_REGIONS_CACHE = new Map();    // `app:${aid}` | `bundle:${bid}` -> /v1/all-regions payload
const BUNDLE_PRICE_MAP = new Map();     // bid -> { stCode, disc, cn, us }
let BUNDLES_LOADED = false;
let BUNDLES_PROMISE = null;
const STEAM_BUCKET_CACHE = new Map();   // hexBucket -> Promise<Array>
let STEAM_LONGTAIL_IDX = null;          // lazy-loaded searchable Steam index
let STEAM_LONGTAIL_PROMISE = null;
const FRESH_ITEM_TS = new Map();        // `${aid}:${scope}` -> unix ms last live-checked
let EDGE_SYNC_STAMP = "";
let offCorePaintTimer = null;

function makeReleaseId(store, extId) {
  const s = String(extId ?? "");
  if (store === "steam") {
    if (s.startsWith("b:")) return `steam:bundle:${s.slice(2)}`;
    if (s.startsWith("bundle:")) return `steam:bundle:${s.slice(7)}`;
    return `steam:app:${s}`;
  }
  return `${store}:${s}`;
}

let activeRegion = localStorage.getItem("ga_region") || "cn";
if (!REGION_META[activeRegion]) activeRegion = "cn";

let currentLayout = "grid";
let objMode = "works"; // "works" | "releases"
let facetDrawerOpen = false;
let awardMode = "overview";
let collMode = "works";
let lastListHash = "#works";

async function loadJson(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`HTTP ${res.status} loading ${path}`);
  return res.json();
}

function extractSteamAid(url) {
  const m = url ? STEAM_URL_AID_RE.exec(url) : null;
  return m ? Number(m[1]) : null;
}

function extractSteamBundleId(url) {
  const m = url ? STEAM_URL_BUNDLE_RE.exec(url) : null;
  return m ? Number(m[1]) : null;
}

/* ==================== CLOUD EDGE REAL-TIME & 285K STEAM SHARD ENGINE ==================== */

function ensureLiveContainer() {
  if (!LIVE || typeof LIVE !== "object") {
    LIVE = { v: 3, updated_at: "", stats: {}, steam: {}, works: {} };
  }
  if ((LIVE.v ?? 1) < 3) LIVE.v = 3;
  if (!LIVE.steam) LIVE.steam = {};
}

function mergeEdgeItemIntoLive(rawId, rec) {
  if (!rawId || !rec) return false;
  const sRaw = String(rawId).trim().toLowerCase();
  const isBundle = sRaw.startsWith("b:");
  const aid = isBundle ? 0 : Number(sRaw);
  const key = isBundle ? sRaw : String(aid);
  if ((!isBundle && !aid) || (isBundle && !Number(sRaw.slice(2)))) return false;
  ensureLiveContainer();
  const prev = Array.isArray(LIVE.steam[key]) && LIVE.steam[key].length >= 8 ? LIVE.steam[key] : null;
  const rok = rec.rok ?? 15;
  const srcMask = rec.m8 ?? rec.v3?.[0] ?? 85;
  const prevMask = prev ? (prev[0] ?? 0) : 0;

  let nextMask = 0;
  const regPrices = [0, 0, 0, 0];
  const regBits = [
    ["cn", 1, 0, 4],
    ["hk", 2, 2, 5],
    ["jp", 4, 4, 6],
    ["us", 8, 6, 7],
  ];
  for (let i = 0; i < 4; i++) {
    const [rk, okBit, shift, pIdx] = regBits[i];
    if (rok & okBit) {
      const st2 = (srcMask >> shift) & 3;
      nextMask |= (st2 << shift);
      let np = rec.p?.[rk] ?? rec.v3?.[pIdx] ?? 0;
      // Preserve historical low flag if price matches or beats prior low
      const prevP = prev?.[pIdx];
      if (Array.isArray(np) && Array.isArray(prevP) && prevP[4] && np[0] <= prevP[0] && np.length === 4) {
        np = [...np, 1];
      }
      regPrices[i] = np ?? 0;
    } else {
      nextMask |= (((prevMask >> shift) & 3) << shift);
      regPrices[i] = prev ? prev[pIdx] : 0;
    }
  }

  const spct = rec.rv?.[0] ?? rec.v3?.[1] ?? prev?.[1] ?? 0;
  const scnt = rec.rv?.[1] ?? rec.v3?.[2] ?? prev?.[2] ?? 0;
  const deckV3 = rec.dk ?? rec.v3?.[3] ?? prev?.[3] ?? 0;

  LIVE.steam[key] = [nextMask, spct, scnt, deckV3, regPrices[0], regPrices[1], regPrices[2], regPrices[3]];
  if (rec.px && typeof rec.px === "object") {
    for (const [rk, rv] of Object.entries(rec.px)) {
      if (!REGION_KEYS.includes(rk) && REGION_META[rk] && rv && rv.st !== -1) {
        LIVE_EXTRA_REGIONS.set(`${key}:${rk}`, rv);
      }
    }
  }
  if (rec.p && typeof rec.p === "object") {
    for (const [rk, rv] of Object.entries(rec.p)) {
      if (!REGION_KEYS.includes(rk) && REGION_META[rk] && rv !== null && rv !== undefined) {
        LIVE_EXTRA_REGIONS.set(`${key}:${rk}`, rv);
      }
    }
  }
  if (isBundle) return true;
  if (rec.ccu != null) LIVE_CCU_BY_AID.set(aid, Number(rec.ccu));
  if (rec.hd) LIVE_HDR_BY_AID.set(aid, rec.hd);
  if (rec.nm || rec.zh) EDGE_DELTA_APPS.set(aid, { ...EDGE_DELTA_APPS.get(aid), ...rec, a: aid });

  const w = WORK_BY_STEAM_AID.get(aid);
  if (w) applyLiveToWork(w);
  const rel = RELEASE_BY_ID.get(`steam:app:${aid}`);
  if (rel) {
    if (spct > 0) { rel.spct = spct; rel.scnt = scnt; }
    if (deckV3 === 2) rel.deck = "verified";
    else if (!rel.deck && deckV3 === 1) rel.deck = "playable";
    if (rec.hd && (!rel.cov || rel.cov === `st:${aid}`)) rel.cov = `st:${aid}/${rec.hd}`;
  }
  return true;
}

function hydrateShardedSteamTuple(row) {
  // [0:aid, 1:name, 2:name_zh, 3:kindCode(0=game,1=dlc,2=music,3=other), 4:stCode(1/4/2/3), 5:yr, 6:parentAid, 7:platMask, 8:isFree, 9:hdrSub]
  const aid = Number(row[0]);
  const name = row[1] || `Steam App ${aid}`;
  const zh = row[2] || "";
  const kindCode = row[3] ?? 0;
  const stCode = row[4] ?? 1;
  const yr = row[5] || null;
  const parentAid = row[6] || 0;
  const pm = row[7] ?? 0;
  const hdrSub = LIVE_HDR_BY_AID.get(aid) || row[9] || "";

  const kind = kindCode === 1 ? "dlc_substantive" : kindCode === 2 ? "soundtrack" : kindCode === 3 ? "demo" : "game";
  const prodFlags = kindCode === 1 ? 1 : kindCode === 2 ? 2 : 0;
  const systems = [];
  if (pm & 1) systems.push("Windows");
  if (pm & 2) systems.push("macOS");
  if (pm & 4) systems.push("Linux");
  if (!systems.length && kind === "game") systems.push("Windows");

  const parentWork = parentAid > 0 ? (WORK_BY_STEAM_AID.get(parentAid) || null) : (WORK_BY_STEAM_AID.get(aid) || null);
  const liveOwn = LIVE_OWNED_MAP.get(aid);
  const inf = getSteamRegionInfo(aid, "cn", stCode);
  const dispTitle = zh || name;
  const secName = zh && zh !== name ? name : null;

  return {
    id: `steam:app:${aid}`,
    store: "steam",
    extId: String(aid),
    kind,
    prodFlags,
    name: dispTitle,
    secName,
    year: yr ?? parentWork?.year ?? null,
    saleCode: stCode,
    ownSt: liveOwn ? "owned" : null,
    shareMode: liveOwn ? (liveOwn.shareable ? "steam_family" : "none") : "none",
    acqAt: liveOwn?.acqAt || null,
    acqOrd: null,
    acqPrec: liveOwn?.acqAt ? "day" : "unknown",
    systems,
    workIds: parentWork ? [parentWork.id] : [],
    primaryWork: parentWork,
    allWorks: parentWork ? [parentWork] : [],
    deck: inf?.deck || null,
    spct: inf?.spct ?? null,
    scnt: inf?.scnt ?? null,
    cov: hdrSub ? `st:${aid}/${hdrSub}` : `st:${aid}`,
    url: `https://store.steampowered.com/app/${aid}/`,
    isShardedSteam: true,
    search: normSearch([dispTitle, secName, String(aid), parentWork?.title].filter(Boolean).join(" ")),
  };
}

function buildReleaseFromEdgeObj(aidNum, rec) {
  const aid = Number(aidNum);
  if (!rec || (!rec.nm && !rec.zh)) return null;
  const hdr = rec.hd || LIVE_HDR_BY_AID.get(aid) || "";
  return hydrateShardedSteamTuple([
    aid,
    rec.nm || rec.zh || `Steam App ${aid}`,
    rec.zh || "",
    rec.t ?? 0,
    rec.st ?? 1,
    rec.yr || 0,
    0,
    rec.pm ?? 1,
    rec.f ?? 0,
    hdr,
  ]);
}

async function lookupSteamShardRelease(aidNum) {
  const aid = Number(aidNum);
  if (!Number.isInteger(aid) || aid <= 0) return null;
  const existing = RELEASE_BY_ID.get(`steam:app:${aid}`);
  if (existing) return existing;
  if (EDGE_DELTA_APPS.has(aid)) {
    const dRel = buildReleaseFromEdgeObj(aid, EDGE_DELTA_APPS.get(aid));
    if (dRel) return dRel;
  }
  const hex = (aid & 0xff).toString(16).padStart(2, "0");
  if (!STEAM_BUCKET_CACHE.has(hex)) {
    STEAM_BUCKET_CACHE.set(
      hex,
      loadJson(`./data/steam/b${hex}.json`).catch(() => [])
    );
  }
  const bucket = await STEAM_BUCKET_CACHE.get(hex);
  const found = bucket.find(r => r[0] === aid);
  return found ? hydrateShardedSteamTuple(found) : null;
}

async function ensureSteamLongtailIndex() {
  if (STEAM_LONGTAIL_IDX) return STEAM_LONGTAIL_IDX;
  if (!STEAM_LONGTAIL_PROMISE) {
    STEAM_LONGTAIL_PROMISE = loadJson("./data/steam/delisted.json")
      .then(d => {
        STEAM_LONGTAIL_IDX = (d?.items || []).map(r => ({
          r,
          s: normSearch(`${r[1]} ${r[2] || ""} ${r[0]}`),
        }));
        return STEAM_LONGTAIL_IDX;
      })
      .catch(() => {
        STEAM_LONGTAIL_IDX = [];
        return STEAM_LONGTAIL_IDX;
      });
  }
  return STEAM_LONGTAIL_PROMISE;
}

async function ensureSteamBundlesLoaded() {
  if (BUNDLES_LOADED) return;
  if (!BUNDLES_PROMISE) {
    BUNDLES_PROMISE = loadJson("./data/steam/bundles.json")
      .then(d => {
        const items = d?.items || [];
        for (const b of items) {
          // [0:bundleid, 1:name_en, 2:name_zh, 3:sample_appid, 4:sale_code, 5:disc_pct, 6:cn_cents, 7:us_cents]
          const bid = Number(b[0]);
          if (!bid) continue;
          BUNDLE_PRICE_MAP.set(bid, { stCode: b[4] ?? 1, disc: b[5] ?? 0, cn: b[6] ?? 0, us: b[7] ?? 0 });
          const rid = `steam:bundle:${bid}`;
          if (RELEASE_BY_ID.has(rid)) continue;
          const sampAid = Number(b[3] || 0);
          const parentWork = sampAid ? (WORK_BY_STEAM_AID.get(sampAid) || null) : null;
          const dispTitle = b[2] || b[1] || `Steam Bundle #${bid}`;
          const secName = b[2] && b[1] && b[2] !== b[1] ? b[1] : null;
          const hdr = sampAid ? (LIVE_HDR_BY_AID.get(sampAid) || "") : "";
          const relObj = {
            id: rid,
            store: "steam",
            extId: `b:${bid}`,
            kind: "bundle",
            prodFlags: 4,
            name: dispTitle,
            secName,
            year: parentWork?.year ?? null,
            saleCode: b[4] ?? 1,
            ownSt: null,
            shareMode: "none",
            acqAt: null,
            acqOrd: null,
            acqPrec: "unknown",
            systems: ["Windows"],
            workIds: parentWork ? [parentWork.id] : [],
            primaryWork: parentWork,
            allWorks: parentWork ? [parentWork] : [],
            deck: parentWork?.deck || null,
            spct: null,
            scnt: null,
            cov: sampAid ? (hdr ? `st:${sampAid}/${hdr}` : `st:${sampAid}`) : (parentWork?.cov || null),
            url: `https://store.steampowered.com/bundle/${bid}/`,
            isShardedBundle: true,
            search: normSearch([dispTitle, secName, `bundle ${bid}`, String(bid), parentWork?.title].filter(Boolean).join(" ")),
          };
          RELEASE_BY_ID.set(rid, relObj);
          if (RELEASES) RELEASES.push(relObj);
        }
        BUNDLES_LOADED = true;
      })
      .catch(() => {
        BUNDLES_LOADED = true;
      });
  }
  return BUNDLES_PROMISE;
}

async function fetchEdgeLiveItems(rawIds, includePlayers = false, forceNoCache = false) {
  const now = Date.now();
  const isOffCore = !REGION_KEYS.includes(activeRegion);
  const regScope = isOffCore ? activeRegion : "core";
  const normTokens = [];
  const seenTok = new Set();
  for (const x of (rawIds || [])) {
    const s = String(x ?? "").trim().toLowerCase();
    if (s.startsWith("b:")) {
      const bid = parseInt(s.slice(2), 10);
      const k = `b:${bid}`;
      if (Number.isInteger(bid) && bid > 0 && !seenTok.has(k)) { seenTok.add(k); normTokens.push(k); }
    } else {
      const aid = parseInt(s, 10);
      const k = String(aid);
      if (Number.isInteger(aid) && aid > 0 && !seenTok.has(k)) { seenTok.add(k); normTokens.push(k); }
    }
  }
  const clean = normTokens.filter(tok => {
    if (forceNoCache || includePlayers) return true;
    const prevTs = FRESH_ITEM_TS.get(`${tok}:${regScope}`) || 0;
    return now - prevTs > 45000;
  }).slice(0, 60);
  if (!clean.length) return {};

  try {
    const qs = new URLSearchParams({ ids: clean.join(",") });
    if (isOffCore) qs.set("cc", activeRegion);
    if (includePlayers) qs.set("players", "1");
    if (forceNoCache) qs.set("nocache", "1");
    const resp = await fetch(`${EDGE_API}/v1/items?${qs.toString()}`, {
      signal: AbortSignal.timeout(5500),
    });
    if (!resp.ok) return {};
    const data = await resp.json();
    const items = data?.items || {};
    let gotLiveUpdate = false;
    for (const [k, rec] of Object.entries(items)) {
      const tok = String(k).toLowerCase().startsWith("b:") ? String(k).toLowerCase() : String(Number(k));
      if (!isOffCore || data.extra_ok !== false) {
        FRESH_ITEM_TS.set(`${tok}:${regScope}`, now);
      }
      if (regScope !== "core" && data.reg_ok === 15) FRESH_ITEM_TS.set(`${tok}:core`, now);
      mergeEdgeItemIntoLive(tok, rec);
      if (isOffCore && (rec.px?.[activeRegion]?.st !== undefined || rec.p?.[activeRegion] !== undefined)) {
        gotLiveUpdate = true;
      } else if (tok.startsWith("b:")) {
        gotLiveUpdate = true;
      }
    }
    if (Object.keys(items).length > 0) {
      updateRegionUI();
    }
    if (gotLiveUpdate && !$("#view-catalog").hidden) {
      clearTimeout(offCorePaintTimer);
      offCorePaintTimer = setTimeout(() => { void route(true); }, 90);
    }
    return items;
  } catch {
    return {};
  }
}

async function searchFullSteamUniverse(rawQuery) {
  const q = String(rawQuery || "").trim();
  if (!q) return [];
  const tokens = normSearch(q).split(/\s+/).filter(Boolean);
  const outByAid = new Map();

  if (/^\d{1,10}$/.test(q)) {
    const aid = Number(q);
    const [shRel, liveItems] = await Promise.all([
      lookupSteamShardRelease(aid),
      fetchEdgeLiveItems([aid], false, false),
    ]);
    const rel = shRel || buildReleaseFromEdgeObj(aid, liveItems?.[aid]);
    if (rel && !RELEASE_BY_ID.has(rel.id) && !WORK_BY_STEAM_AID.has(aid)) {
      outByAid.set(aid, rel);
    }
    return [...outByAid.values()];
  }

  const liveSearchPromise = fetch(`${EDGE_API}/v1/search?${new URLSearchParams({ q }).toString()}`, {
    signal: AbortSignal.timeout(3200),
  })
    .then(r => (r.ok ? r.json() : null))
    .then(j => j?.items || [])
    .catch(() => []);

  const [idxList, liveMatches] = await Promise.all([
    ensureSteamLongtailIndex(),
    liveSearchPromise,
  ]);

  for (const it of liveMatches) {
    const aid = Number(it.appid || it.a);
    if (!aid) continue;
    mergeEdgeItemIntoLive(aid, it);
    if (!RELEASE_BY_ID.has(`steam:app:${aid}`)) {
      const rel = buildReleaseFromEdgeObj(aid, it);
      if (rel) outByAid.set(aid, rel);
    }
  }

  for (const entry of idxList) {
    if (outByAid.size >= 80) break;
    if (tokens.every(t => entry.s.includes(t))) {
      const aid = entry.r[0];
      if (!outByAid.has(aid) && !RELEASE_BY_ID.has(`steam:app:${aid}`)) {
        const hdr = LIVE_HDR_BY_AID.get(aid) || "";
        outByAid.set(aid, hydrateShardedSteamTuple([aid, entry.r[1], entry.r[2], entry.r[3], entry.r[4], entry.r[5], 0, 1, 0, hdr]));
      }
    }
  }
  return [...outByAid.values()];
}

function applyEdgeOwnershipDelta(ownedDelta = [], ownedRevoked = []) {
  let changed = false;
  const revSet = new Set((ownedRevoked || []).map(Number));

  for (const revAid of revSet) {
    if (LIVE_OWNED_MAP.has(revAid)) {
      LIVE_OWNED_MAP.delete(revAid);
      changed = true;
    }
    if (LIVE_APPLIED_OWNED.has(revAid)) {
      LIVE_APPLIED_OWNED.delete(revAid);
      const w = WORK_BY_STEAM_AID.get(revAid);
      if (w) {
        w.vers = w.vers.filter(v => !(v[0] === "steam" && v[7] === String(revAid) && v._edgeAdded));
        w.ownVers = w.vers.filter(v => v[8] === "owned");
        for (const s of w.stAll) { if (Number(s[0]) === revAid) s[6] = 0; }
        if (!w.ownVers.length && CATALOG?.stats) CATALOG.stats.owned_works = Math.max(0, CATALOG.stats.owned_works - 1);
      }
      const rel = RELEASE_BY_ID.get(`steam:app:${revAid}`);
      if (rel && rel._edgeOwned) {
        rel.ownSt = null;
        rel.shareMode = "none";
        rel._edgeOwned = false;
      }
      changed = true;
    }
  }

  for (const [rawAid, acqAt, shareFlag] of (ownedDelta || [])) {
    const aid = Number(rawAid);
    if (!aid || revSet.has(aid)) continue;
    const shareable = Boolean(shareFlag);
    LIVE_OWNED_MAP.set(aid, { acqAt, shareable });

    if (!LIVE_APPLIED_OWNED.has(aid)) {
      const w = WORK_BY_STEAM_AID.get(aid);
      if (w) {
        const alreadyOwnsAny = w.ownVers.length > 0;
        const alreadyOwnsSteam = w.ownVers.some(v => v[0] === "steam");
        if (!alreadyOwnsSteam) {
          const newVer = ["steam", ["Windows"], shareable ? "steam_family" : "none", w.deck, acqAt, null, "exact_date", `Steam (AppID ${aid})`, "owned", "game"];
          newVer._edgeAdded = true;
          w.vers.unshift(newVer);
          w.ownVers = w.vers.filter(v => v[8] === "owned");
          for (const s of w.stAll) { if (Number(s[0]) === aid) s[6] = 1; }
          if (CATALOG?.stats) {
            if (!alreadyOwnsAny) CATALOG.stats.owned_works += 1;
            if (w.noms > 0) {
              CATALOG.stats.awarded_steam_owned += 1;
              CATALOG.stats.awarded_steam_unowned = Math.max(0, CATALOG.stats.awarded_steam_unowned - 1);
            }
          }
          LIVE_APPLIED_OWNED.add(aid);
          changed = true;
        }
      }
      if (RELEASES) {
        let rel = RELEASE_BY_ID.get(`steam:app:${aid}`);
        if (rel && rel.ownSt !== "owned") {
          rel.ownSt = "owned";
          rel.acqAt = rel.acqAt || acqAt;
          rel.acqPrec = "day";
          rel.shareMode = shareable ? "steam_family" : "none";
          rel._edgeOwned = true;
          LIVE_APPLIED_OWNED.add(aid);
          changed = true;
        } else if (!rel && EDGE_DELTA_APPS.has(aid)) {
          rel = buildReleaseFromEdgeObj(aid, EDGE_DELTA_APPS.get(aid));
          if (rel) {
            rel._edgeOwned = true;
            RELEASES.unshift(rel);
            RELEASE_BY_ID.set(rel.id, rel);
            LIVE_APPLIED_OWNED.add(aid);
            changed = true;
          }
        }
      }
    }
  }
  return changed;
}

async function initEdgeBootstrap() {
  try {
    let cursorTs = 0;
    let cursorAid = 0;
    let totalOwnedDelta = [];
    let totalRevoked = [];
    for (let page = 0; page < 8; page++) {
      const resp = await fetch(`${EDGE_API}/v1/bootstrap?after_ts=${cursorTs}&after_appid=${cursorAid}`, {
        signal: AbortSignal.timeout(3500),
      });
      if (!resp.ok) break;
      const data = await resp.json();
      if (page === 0) {
        totalOwnedDelta = data.owned_delta || [];
        totalRevoked = data.owned_revoked || [];
        if (data.synced_at) EDGE_SYNC_STAMP = data.synced_at.slice(0, 16).replace("T", " ");
      }
      for (const appRec of (data.apps_delta || [])) {
        mergeEdgeItemIntoLive(appRec.a, appRec);
      }
      const nextTs = Number(data.next_after_ts || 0);
      const nextAid = Number(data.next_after_appid || 0);
      if (!data.has_more_apps || (nextTs < cursorTs) || (nextTs === cursorTs && nextAid <= cursorAid)) break;
      cursorTs = nextTs;
      cursorAid = nextAid;
    }
    const ownChanged = applyEdgeOwnershipDelta(totalOwnedDelta, totalRevoked);
    updateRegionUI();
    if (ownChanged) {
      void route(true);
    }
  } catch {
    // Graceful offline / static fallback
  }
}

async function triggerManualLiveSync() {
  const btn = $("#btn-live-sync");
  if (!btn || btn.disabled) return;
  btn.disabled = true;
  btn.classList.remove("is-synced");
  btn.textContent = "正在同步…";
  try {
    FRESH_ITEM_TS.clear();
    const resp = await fetch(`${EDGE_API}/v1/sync-owned`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(6500),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    if (data?.ok === false) throw new Error("sync incomplete");
    const addedCnt = (data.newly_added || []).length;
    if (data.synced_at) EDGE_SYNC_STAMP = data.synced_at.slice(0, 16).replace("T", " ");
    applyEdgeOwnershipDelta(data.owned_delta || [], data.owned_revoked || []);
    updateRegionUI();
    await route(true);
    btn.classList.add("is-synced");
    btn.textContent = addedCnt > 0 ? `✓ 新增 ${addedCnt} 项` : "✓ 已是最新";
    setTimeout(() => {
      btn.classList.remove("is-synced");
      btn.textContent = "↻ 同步收藏";
    }, 2800);
  } catch {
    btn.textContent = "暂时无法同步";
    setTimeout(() => {
      btn.textContent = "↻ 同步收藏";
    }, 2800);
  } finally {
    btn.disabled = false;
  }
}

/* ==================== 4-REGION LIVE STEAM ENGINE ==================== */

function fmtRegPrice(reg, val, allowFree = true) {
  const meta = REGION_META[reg] || REGION_META.cn;
  if (val == null || !Number.isFinite(Number(val)) || val < 0) return "";
  if (val === 0) return allowFree ? "免费" : "";
  if (meta.whole) {
    return `${meta.sym}${Math.round(val).toLocaleString("en-US")}`;
  }
  const num = val / 100;
  if (reg === "us") return `$${num.toFixed(2)}`;
  return `${meta.sym}${Number.isInteger(num) ? num : num.toFixed(2).replace(/0$/, "")}`;
}

function fmtSaleEnd(endTs) {
  if (!endTs) return "";
  const d = new Date(endTs * 1000);
  const pad = n => String(n).padStart(2, "0");
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Resolve Steam item status & price in ANY of the 40 official global pricing regions.
 * Enforces strict global semantics:
 * - `delisted` iff NO region globally has a purchasable/free offer (and not upcoming)
 * - `locked` iff >=1 other region is live while `reg` has no price/offer
 */
function getSteamRegionInfo(aid, reg = activeRegion, fallbackStCode = 1) {
  if (!aid) return null;
  const sAid = String(aid).trim().toLowerCase();
  const isBundle = sAid.startsWith("b:");
  const row = LIVE?.steam?.[sAid];
  const extraRaw = !REGION_KEYS.includes(reg) ? LIVE_EXTRA_REGIONS.get(`${sAid}:${reg}`) : undefined;

  if (isBundle && !row && extraRaw === undefined) {
    const bid = Number(sAid.slice(2));
    const bInf = BUNDLE_PRICE_MAP.get(bid);
    const stCode = bInf?.stCode ?? fallbackStCode;
    if (stCode === 2) return { reg, status: "delisted", onlyHere: false, anyLive: false, priceKind: "none", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct: null, scnt: null, deck: null };
    if (stCode === 3) return { reg, status: "upcoming", onlyHere: false, anyLive: false, priceKind: "none", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct: null, scnt: null, deck: null };
    if (reg === "cn" && stCode === 4) return { reg, status: "locked", onlyHere: false, anyLive: true, priceKind: "none", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct: null, scnt: null, deck: null };
    if (reg === "cn" && bInf?.cn > 0) return { reg, status: "live", onlyHere: false, anyLive: true, priceKind: bInf.disc > 0 ? "sale" : "regular", finalVal: bInf.cn, origVal: null, discPct: bInf.disc || 0, endTs: 0, lowFlag: 0, spct: null, scnt: null, deck: null };
    if (reg === "us" && bInf?.us > 0) return { reg, status: "live", onlyHere: false, anyLive: true, priceKind: bInf.disc > 0 ? "sale" : "regular", finalVal: bInf.us, origVal: null, discPct: bInf.disc || 0, endTs: 0, lowFlag: 0, spct: null, scnt: null, deck: null };
    return { reg, status: "live", onlyHere: false, anyLive: true, priceKind: "unknown", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct: null, scnt: null, deck: null };
  }

  const meta = REGION_META[reg] || REGION_META.cn;

  // Off-core dynamic region (one of the other 37 official pricing regions)
  const cachedAllReg = ALL_REGIONS_CACHE.get(String(aid ?? "").startsWith("b:") ? `bundle:${String(aid).slice(2)}` : `app:${String(aid ?? "")}`);
  const allRegAnyLive = (cachedAllReg?.liveCount ?? 0) > 0;
  const allRegUpcoming = cachedAllReg?.globalStatus === "upcoming";
  const confirmedOnlyHere = Boolean(
    cachedAllReg
    && (cachedAllReg.okCount ?? 0) === (cachedAllReg.totalRegions || REGION_TOTAL_COUNT)
    && cachedAllReg.liveCount === 1
    && (cachedAllReg.regions?.[reg]?.st === 1 || cachedAllReg.regions?.[reg]?.st === "live")
  );

  if (!REGION_KEYS.includes(reg)) {
    const mask = Array.isArray(row) && (LIVE?.v ?? 1) >= 3 ? (row[0] ?? 0) : null;
    const coreStates = mask !== null ? [mask & 3, (mask >> 2) & 3, (mask >> 4) & 3, (mask >> 6) & 3] : [];
    const coreAnyLive = (mask !== null ? coreStates.includes(1) : (fallbackStCode !== 2 && fallbackStCode !== 3)) || allRegAnyLive;
    const coreAnyUpcoming = (mask !== null ? coreStates.includes(3) : (fallbackStCode === 3)) || allRegUpcoming;
    const spct = row?.[1] || null;
    const scnt = row?.[2] || null;
    const deck = row?.[3] === 2 ? "verified" : row?.[3] === 1 ? "playable" : null;

    if (extraRaw !== undefined) {
      if (extraRaw && typeof extraRaw === "object" && !Array.isArray(extraRaw)) {
        const exSt = extraRaw.st;
        if (exSt === 2 || exSt === "delisted") {
          return { reg, status: "delisted", onlyHere: false, anyLive: false, priceKind: "none", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct, scnt, deck };
        }
        if (exSt === 3 || exSt === "upcoming") {
          return { reg, status: "upcoming", onlyHere: false, anyLive: coreAnyLive, priceKind: "none", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct, scnt, deck };
        }
        if (exSt === 0 || exSt === "locked") {
          return { reg, status: coreAnyLive ? "locked" : coreAnyUpcoming ? "upcoming" : "delisted", onlyHere: false, anyLive: coreAnyLive, priceKind: "none", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct, scnt, deck };
        }
        if (exSt === 1 || exSt === "live") {
          if (extraRaw.pk === "free" || extraRaw.free) {
            return { reg, status: "live", onlyHere: confirmedOnlyHere, anyLive: true, priceKind: "free", finalVal: 0, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct, scnt, deck };
          }
          if ((extraRaw.pk === "sale" || extraRaw.pk === "regular") && extraRaw.f > 0) {
            let fv = extraRaw.f, ov = extraRaw.o > 0 ? extraRaw.o : null, dv = extraRaw.d ?? 0, ev = extraRaw.e ?? 0;
            if (dv > 0 && ev > 0 && ev <= Math.floor(Date.now() / 1000)) { fv = ov > 0 ? ov : fv; ov = null; dv = 0; ev = 0; }
            return { reg, status: "live", onlyHere: confirmedOnlyHere, anyLive: true, priceKind: dv > 0 ? "sale" : "regular", finalVal: fv, origVal: ov, discPct: dv, endTs: ev, lowFlag: 0, spct, scnt, deck };
          }
          return { reg, status: "live", onlyHere: confirmedOnlyHere, anyLive: true, priceKind: extraRaw.pk === "noprice" ? "noprice" : "unknown", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct, scnt, deck };
        }
      }
      if (extraRaw === 0) {
        const status = coreAnyLive ? "locked" : coreAnyUpcoming ? "upcoming" : "delisted";
        return { reg, status, onlyHere: false, anyLive: coreAnyLive, priceKind: "none", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct, scnt, deck };
      }
      if (extraRaw === 3) {
        return { reg, status: "upcoming", onlyHere: false, anyLive: coreAnyLive, priceKind: "none", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct, scnt, deck };
      }
      if (extraRaw === 1) {
        return { reg, status: "live", onlyHere: confirmedOnlyHere, anyLive: true, priceKind: "free", finalVal: 0, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct, scnt, deck };
      }
      if (extraRaw === 2) {
        return { reg, status: "live", onlyHere: confirmedOnlyHere, anyLive: true, priceKind: "noprice", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct, scnt, deck };
      }
      if (Array.isArray(extraRaw) && extraRaw[0]) {
        const d = extraRaw[2] ?? 0;
        const ov = extraRaw[1] > 0 ? extraRaw[1] : null;
        return { reg, status: "live", onlyHere: confirmedOnlyHere, anyLive: true, priceKind: d > 0 ? "sale" : "regular", finalVal: extraRaw[0], origVal: ov, discPct: d, endTs: extraRaw[3] ?? 0, lowFlag: 0, spct, scnt, deck };
      }
    }
    const baseSt = !coreAnyLive && !coreAnyUpcoming ? "delisted" : (!coreAnyLive && coreAnyUpcoming ? "upcoming" : "live");
    return { reg, status: baseSt, onlyHere: false, anyLive: coreAnyLive, priceKind: "unknown", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct, scnt, deck };
  }

  // Fallback when LIVE is absent or still v1 format
  if (!row) {
    const status = fallbackStCode === 2 ? "delisted"
      : fallbackStCode === 3 ? "upcoming"
      : (fallbackStCode === 4 && reg === "cn") ? "locked"
      : "live";
    return {
      reg, status, onlyHere: false, anyLive: status === "live" || fallbackStCode === 4,
      priceKind: "unknown", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0,
      spct: null, scnt: null, deck: null,
    };
  }

  if ((LIVE.v ?? 1) < 3) {
    // Legacy v1 compatibility: [0:st_code, 1:cur(0=free,1=CNY,2=USD,3=noprice), 2:final, 3:spct, 4:scnt, 5:deck, 6:orig, 7:disc, 8:end, 9:low]
    const st1 = row[0] ?? 1;
    const cur1 = row[1] ?? 3;
    const deck1 = row[5] === 2 ? "verified" : row[5] === 1 ? "playable" : null;
    let status = "live";
    if (st1 === 2) status = "delisted";
    else if (st1 === 3) status = "upcoming";
    else if (st1 === 4 && reg === "cn") status = "locked";
    const matchesCur = (reg === "cn" && cur1 === 1) || (reg === "us" && cur1 === 2) || cur1 === 0 || cur1 === 3;
    if (status !== "live" || !matchesCur) {
      return {
        reg, status, onlyHere: false, anyLive: st1 === 1 || st1 === 4,
        priceKind: "unknown", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0,
        spct: row[3] || null, scnt: row[4] || null, deck: deck1,
      };
    }
    if (cur1 === 0) {
      return { reg, status: "live", onlyHere: false, anyLive: true, priceKind: "free", finalVal: 0, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct: row[3] || null, scnt: row[4] || null, deck: deck1 };
    }
    if (cur1 === 3 || !row[2]) {
      return { reg, status: "live", onlyHere: false, anyLive: true, priceKind: "noprice", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct: row[3] || null, scnt: row[4] || null, deck: deck1 };
    }
    let f = row[2], o = row[6] > 0 ? row[6] : null, d = row[7] ?? 0, e = row[8] ?? 0, l = row[9] ?? 0;
    if (d > 0 && e > 0 && e <= Math.floor(Date.now() / 1000)) { f = o > 0 ? o : f; o = null; d = 0; e = 0; l = 0; }
    return { reg, status: "live", onlyHere: false, anyLive: true, priceKind: d > 0 ? "sale" : "regular", finalVal: f, origVal: o, discPct: d, endTs: e, lowFlag: l, spct: row[3] || null, scnt: row[4] || null, deck: deck1 };
  }

  // v3 4-Region schema: [0:mask8(cn|hk<<2|jp<<4|us<<6), 1:spct, 2:scnt, 3:deck, 4:cn_p, 5:hk_p, 6:jp_p, 7:us_p]
  const mask = row[0] ?? 0;
  const states = {
    cn: mask & 3,
    hk: (mask >> 2) & 3,
    jp: (mask >> 4) & 3,
    us: (mask >> 6) & 3,
  };
  const regSt = states[reg];
  const anyLive = REGION_KEYS.some(k => states[k] === 1) || allRegAnyLive;
  const otherLive = REGION_KEYS.some(k => k !== reg && states[k] === 1) || (regSt === 1 ? (cachedAllReg?.liveCount ?? 0) > 1 : allRegAnyLive);
  const anyUpcoming = REGION_KEYS.some(k => states[k] === 3) || allRegUpcoming;

  let status = "delisted";
  if (regSt === 1) status = "live";
  else if (regSt === 0 && otherLive) status = "locked";
  else if (regSt === 3 || (regSt === 0 && anyUpcoming)) status = "upcoming";
  else if (regSt === 2 && otherLive) status = "locked";

  const onlyHere = regSt === 1 && confirmedOnlyHere;
  const spct = row[1] || null;
  const scnt = row[2] || null;
  const deck = row[3] === 2 ? "verified" : row[3] === 1 ? "playable" : null;

  if (status !== "live") {
    return { reg, status, onlyHere: false, anyLive, priceKind: "none", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct, scnt, deck };
  }

  const rawP = row[meta.idx] ?? 0;
  if (rawP === 1) {
    return { reg, status: "live", onlyHere, anyLive, priceKind: "free", finalVal: 0, origVal: 0, discPct: 0, endTs: 0, lowFlag: 0, spct, scnt, deck };
  }
  if (rawP === 2) {
    return { reg, status: "live", onlyHere, anyLive, priceKind: "noprice", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct, scnt, deck };
  }
  if (typeof rawP === "number" && rawP > 2) {
    return { reg, status: "live", onlyHere, anyLive, priceKind: "regular", finalVal: rawP, origVal: 0, discPct: 0, endTs: 0, lowFlag: 0, spct, scnt, deck };
  }
  if (!Array.isArray(rawP) || !rawP[0]) {
    return { reg, status: "live", onlyHere, anyLive, priceKind: "unknown", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct, scnt, deck };
  }

  let finalVal = rawP[0];
  let origVal = rawP[1] > 0 ? rawP[1] : null;
  let discPct = rawP[2] ?? 0;
  let endTs = rawP[3] ?? 0;
  let lowFlag = rawP[4] ?? 0;

  if (discPct > 0 && endTs > 0 && endTs <= Math.floor(Date.now() / 1000)) {
    finalVal = origVal > 0 ? origVal : finalVal;
    origVal = null;
    discPct = 0;
    endTs = 0;
    lowFlag = 0;
  }

  return {
    reg, status: "live", onlyHere, anyLive,
    priceKind: discPct > 0 ? "sale" : "regular",
    finalVal, origVal, discPct, endTs, lowFlag,
    spct, scnt, deck,
  };
}

/**
 * Pure regional comparable numeric value for strict regional sorting (no cross-currency mixing!).
 * Returns null if item has no valid price in `reg`.
 */
function regComparableVal(info) {
  if (!info || info.status !== "live") return null;
  if (info.priceKind === "free") return 0;
  if ((info.priceKind === "regular" || info.priceKind === "sale") && info.finalVal != null) return info.finalVal;
  return null;
}

function otherUnlockedSummary(aid, excludeReg = activeRegion) {
  const parts = [];
  for (const rk of REGION_KEYS) {
    if (rk === excludeReg) continue;
    const inf = getSteamRegionInfo(aid, rk, 1);
    if (inf?.status === "live") {
      const m = REGION_META[rk];
      if (inf.priceKind === "free") parts.push(`${m.name} 免费`);
      else if (inf.priceKind === "sale") parts.push(`${m.name} ${fmtRegPrice(rk, inf.finalVal)} (-${inf.discPct}%)`);
      else if (inf.priceKind === "regular") parts.push(`${m.name} ${fmtRegPrice(rk, inf.finalVal)}`);
      else parts.push(`${m.name}有售`);
    }
  }
  return parts.join(" / ");
}

function renderFourRegionMatrixHtml(aid, fallbackStCode = 1) {
  if (!aid || String(aid).startsWith("b:") || !LIVE?.steam?.[String(aid)] || (LIVE.v ?? 1) < 3) return "";
  const showKeys = REGION_KEYS.includes(activeRegion) ? REGION_KEYS : [activeRegion, ...REGION_KEYS];
  const cells = showKeys.map(rk => {
    const m = REGION_META[rk];
    const inf = getSteamRegionInfo(aid, rk, fallbackStCode);
    const isAct = rk === activeRegion;
    if (!inf || inf.status === "locked") {
      return `<span class="reg-cell is-locked${isAct ? " is-active-reg" : ""}" title="${m.name}暂不提供购买">${m.name} 未上架</span>`;
    }
    if (inf.status === "upcoming") {
      return `<span class="reg-cell${isAct ? " is-active-reg" : ""}">${m.name} 未发售</span>`;
    }
    if (inf.status === "delisted") {
      return `<span class="reg-cell is-locked${isAct ? " is-active-reg" : ""}">${m.name} 已下架</span>`;
    }
    if (inf.priceKind === "free") {
      return `<span class="reg-cell${isAct ? " is-active-reg" : ""}">${m.name} 免费</span>`;
    }
    if (inf.priceKind === "noprice") {
      return `<span class="reg-cell${isAct ? " is-active-reg" : ""}">${m.name} 无单独售价</span>`;
    }
    if (inf.priceKind === "sale") {
      return `<span class="reg-cell is-sale${isAct ? " is-active-reg" : ""}" title="原价 ${fmtRegPrice(rk, inf.origVal)}">${m.name} -${inf.discPct}% ${fmtRegPrice(rk, inf.finalVal)}</span>`;
    }
    if (inf.priceKind === "regular") {
      return `<span class="reg-cell${isAct ? " is-active-reg" : ""}">${m.name} ${fmtRegPrice(rk, inf.finalVal)}</span>`;
    }
    return `<span class="reg-cell${isAct ? " is-active-reg" : ""}">${m.name} 待查询</span>`;
  }).join("");
  return `<div class="region-matrix-row">${cells}</div>`;
}

/* ==================== DATA HYDRATION & TWO-OBJECT MODEL ==================== */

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
  }
  for (const sOff of w.stAll) {
    const inf = getSteamRegionInfo(sOff[0], "cn", sOff[1]);
    if (inf) {
      if (inf.spct != null && (inf.scnt ?? 0) >= (w.scnt ?? 0)) {
        w.spct = inf.spct;
        w.scnt = inf.scnt;
      }
      if (inf.deck === "verified") w.deck = "verified";
      else if (!w.deck && inf.deck === "playable") w.deck = "playable";
    }
  }
  return w;
}

function hydrateWork(row, isVnSpecialist = false) {
  if (isVnSpecialist) {
    const [id, title, subtitle, year, cov, dev, plats, shard, vndb, acq, acqMask] = row;
    return {
      id, title, subtitle, year, cov, icon: null,
      genres: ["视觉小说"], plats: plats ?? [], dev,
      wins: 0, noms: 0, vers: [], ownVers: [], borrowedVers: [],
      deck: null, spct: null, scnt: null, mc: null, oc: null, vndb: vndb ?? null, vndb_v: null, thinky: 0,
      shard, st: null, stAll: [], awMask: 0, seriesIds: [], domCounts: null, maxDomOrgs: 0, hl: [],
      specMask: 0, specHl: null, poolMask: 0, poolTags: [],
      acq: acq ?? null, acqMask: acqMask ?? 0,
      tier: "specialist_vn",
      search: normSearch([title, subtitle, dev, acq?.[1]].filter(Boolean).join(" ")),
    };
  }
  const [id, title, subtitle, year, cov, icon, genres, plats, dev, wins, noms, vers, deck, spct, mc, shard, st, awMask, hl, scnt, vndb, thinky, stAllRaw, seriesIds, domCounts, specMask, specHl, poolMask, poolTags, acq, acqMask, linAw] = row;
  const vList = vers ?? [];
  const ownVers = vList.filter(v => v[8] === "owned");
  const borrowedVers = vList.filter(v => v[8] === "borrowed_family");
  const ownsSteamAny = ownVers.some(v => v[0] === "steam");
  // Normalize all Steam offers of this Work: [0:aid, 1:stCode, 2:viaRole, 3:noteLabel, 4:stSys, 5:prodCode, 6:isOwned]
  const stAll = stAllRaw?.length
    ? stAllRaw
    : (st ? [[st[0], st[1], st[2], st[3], st[4], st[5] ?? 0, st[6] ?? (ownsSteamAny ? 1 : 0)]] : []);
  const stNotes = stAll.map(s => s[3]).filter(Boolean);
  const hlList = hl ?? [];
  const specHlVals = specHl ? Object.values(specHl) : [];
  const pTags = poolTags ?? [];
  const maxDomOrgs = domCounts ? Math.max(...domCounts) : 0;
  const acqSearchBits = acq ? [acq[1], acq[3]?.[3]] : [];
  return {
    id, title, subtitle, year, cov, icon,
    genres: genres ?? [], plats: plats ?? [], dev,
    wins: wins ?? 0, noms: noms ?? 0,
    vers: vList, ownVers, borrowedVers,
    deck, spct, scnt: scnt ?? null, mc, oc: null,
    vndb: vndb ?? null, vndb_v: null, thinky: thinky ? 1 : 0,
    shard, st: st ?? null, stAll,
    awMask: awMask ?? 0,
    seriesIds: seriesIds ?? [],
    domCounts: domCounts ?? null,
    maxDomOrgs,
    hl: hlList,
    specMask: specMask ?? 0,
    specHl: specHl ?? null,
    poolMask: poolMask ?? 0,
    poolTags: pTags,
    acq: acq ?? null,
    acqMask: acqMask ?? 0,
    linAw: linAw ?? null,
    tier: "mainstream",
    search: normSearch([title, subtitle, dev, linAw?.[1], ...stNotes, ...hlList, ...specHlVals, ...pTags, ...acqSearchBits, ...(genres ?? []), ...(plats ?? [])].filter(Boolean).join(" ")),
  };
}

function hydrateRelease(row, meta) {
  // [0:storeIdx, 1:extId, 2:kindIdx, 3:name, 4:secOrEd, 5:year, 6:saleCode, 7:ownCode, 8:shareIdx, 9:acqAt, 10:acqOrd, 11:systems, 12:workIds, 13:deckCode, 14:cov, 15:nonSteamUrl, 16:prodFlags]
  const store = meta.stores[row[0]] || "steam";
  const extId = row[1];
  const kind = meta.kinds[row[2]] || "game";
  const name = row[3];
  const secName = row[4] || null;
  const saleCode = row[6] ?? 1;
  const ownCode = row[7] ?? 0;
  const ownSt = ownCode === 1 ? "owned" : ownCode === 2 ? "borrowed_family" : null;
  const shareMode = meta.shares[row[8] ?? 0] || "none";
  const acqAt = row[9] || null;
  const acqOrd = row[10] ?? null;
  const systems = row[11] ?? [];
  const workIds = row[12] ?? [];
  const primaryWork = workIds.length ? WORK_BY_ID.get(workIds[0]) || null : null;
  const allWorks = workIds.map(wid => WORK_BY_ID.get(wid)).filter(Boolean);
  const rawDeck = row[13] === 2 ? "verified" : row[13] === 1 ? "playable" : null;
  const isStBundle = store === "steam" && String(extId ?? "").startsWith("b:");
  const url = store === "steam" && extId
    ? (isStBundle ? `https://store.steampowered.com/bundle/${String(extId).slice(2)}/` : `https://store.steampowered.com/app/${extId}/`)
    : (row[15] || null);
  const prodFlags = row[16] ?? 0;
  const inf = store === "steam" && extId && !isStBundle ? getSteamRegionInfo(extId, "cn", saleCode) : null;

  return {
    id: makeReleaseId(store, extId),
    store, extId, kind, prodFlags, name, secName,
    year: row[5] ?? primaryWork?.year ?? null,
    saleCode,
    ownSt, shareMode, acqAt, acqOrd,
    acqPrec: acqOrd != null && !acqAt ? "purchase_order" : (acqAt ? "day" : "unknown"),
    systems,
    workIds, primaryWork, allWorks,
    deck: inf?.deck || rawDeck || primaryWork?.deck || null,
    spct: inf?.spct ?? null,
    scnt: inf?.scnt ?? null,
    cov: row[14] || primaryWork?.cov || null,
    url,
    search: normSearch([
      name, secName, extId,
      ...allWorks.slice(0, 4).flatMap(w => [w.title, w.subtitle, w.dev]),
    ].filter(Boolean).join(" ")),
  };
}

/* ==================== ORTHOGONAL PREDICATE ENGINE (WORK <-> RELEASE) ==================== */

function matchesSingleWorkPreds(w, f) {
  if (!w) return false;
  if (f.award === "any_award" && w.noms <= 0) return false;
  if (f.award === "winner" && w.wins <= 0) return false;
  if (f.award === "finalist" && (w.awMask & 2) === 0) return false;
  if (f.award === "mention" && (w.awMask & 4) === 0) return false;
  if (f.award === "multi" && w.wins < 2) return false;
  if (f.award === "prerelease" && (w.awMask & 8) === 0) return false;
  if (f.award === "none" && w.noms > 0) return false;

  if (f.series && !w.seriesIds.includes(f.series)) return false;
  if (f.dom) {
    if (f.dom === "cons:any") {
      if ((w.maxDomOrgs ?? 0) < 2) return false;
    } else if (f.dom.startsWith("cons:")) {
      const di = DOM_INDEX[f.dom.slice(5)];
      if (di == null || (w.domCounts?.[di] ?? 0) < 2) return false;
    } else if (f.dom.startsWith("dom:")) {
      const di = DOM_INDEX[f.dom.slice(4)];
      if (di == null || (w.domCounts?.[di] ?? 0) < 1) return false;
    } else if (f.dom.startsWith("tag:")) {
      const ti = SPEC_TAG_INDEX[f.dom.slice(4)];
      if (ti == null || ((w.specMask ?? 0) & (1 << ti)) === 0) return false;
    } else if (f.dom.startsWith("pool:")) {
      const pk = f.dom.slice(5);
      const pm = w.poolMask ?? 0;
      if (pk === "not_igf") {
        if ((pm & 1) !== 0) return false;
      } else if (pk === "curated_zero_award") {
        if (w.noms > 0 || (pm & ~7) === 0) return false;
      } else {
        const reqBits = POOL_MASK_BITS[pk];
        if (!reqBits || (pm & reqBits) === 0) return false;
      }
    }
  }

  for (const q of f.quals) {
    if (q === "thinky" && !w.thinky) return false;
    if (q === "steam_overwhelming" && !((w.spct ?? 0) >= 95 && (w.scnt ?? 0) >= 500)) return false;
    if (q === "mc_90" && (w.mc ?? 0) < 90) return false;
    if (q === "mc_85" && (w.mc ?? 0) < 85) return false;
    if (q === "oc_90" && (w.oc ?? 0) < 90) return false;
    if (q === "oc_85" && (w.oc ?? 0) < 85) return false;
    if (q === "vndb_85" && (w.vndb ?? 0) < 850) return false;
    if (q === "vndb_80" && (w.vndb ?? 0) < 800) return false;
    if (q === "recognized_any") {
      const ok = w.noms > 0
        || ((w.spct ?? 0) >= 95 && (w.scnt ?? 0) >= 500)
        || (w.mc ?? 0) >= 85
        || (w.oc ?? 0) >= 85
        || (w.vndb ?? 0) >= 800
        || Boolean(w.thinky);
      if (!ok) return false;
    }
  }

  if (f.genre && !w.genres.includes(f.genre)) return false;
  if (f.year && !matchesYearFilter(w.year, f.year)) return false;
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

function matchesSteamAvailAndDeal(inf, avail, deal) {
  if (!inf) return false;
  if (avail === "live" && inf.status !== "live") return false;
  if (avail === "locked" && inf.status !== "locked") return false;
  if (avail === "any_live" && !inf.anyLive) return false;
  if (avail === "only_here" && !inf.onlyHere) return false;
  if (avail === "upcoming" && inf.status !== "upcoming") return false;
  if (avail === "delisted" && inf.status !== "delisted") return false;
  if (avail === "noprice" && !(inf.status === "live" && inf.priceKind === "noprice")) return false;

  if (deal === "sale" && !(inf.status === "live" && inf.discPct > 0)) return false;
  if (deal === "sale_50" && !(inf.status === "live" && inf.discPct >= 50)) return false;
  if (deal === "sale_75" && !(inf.status === "live" && inf.discPct >= 75)) return false;
  if (deal === "free" && !(inf.status === "live" && inf.priceKind === "free")) return false;
  if (deal === "priced" && !(inf.status === "live" && (inf.priceKind === "regular" || inf.priceKind === "sale") && (inf.finalVal ?? 0) > 0)) return false;
  return true;
}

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
    if (pred.system) {
      if (pred.system === "__deck") {
        if (deck !== "verified" && deck !== "playable") return false;
      } else if (!systems.includes(pred.system)) {
        return false;
      }
    }
    if (pred.acqYear) {
      if (pred.acqYear === "dated" && !acq) return false;
      else if (pred.acqYear === "switch_order" && prec !== "purchase_order") return false;
      else if (pred.acqYear === "older" && (!acq || Number(acq.slice(0, 4)) > 2017)) return false;
      else if (!["dated", "switch_order", "older"].includes(pred.acqYear) && (!acq || !acq.startsWith(pred.acqYear))) return false;
    }
    return true;
  });
}

/**
 * Evaluate existential Release predicate (∃r ∈ π⁻¹(w)) across ALL offers of Work w in `reg`.
 * Eliminates the static single-offer bias ("默认选一个").
 */
function matchWorkReleases(w, f, reg = activeRegion) {
  if (f.store === "no_steam") {
    if (w.stAll.length > 0) return { ok: false, vers: [], steamOff: null };
  }

  const impliesSteam = f.store === "steam" || Boolean(f.prod || f.avail || f.deal);
  const isOtherStore = Boolean(f.store && f.store !== "steam" && f.store !== "no_steam");
  const ownMode = f.own || "";
  const sharePred = ["share_any", "steam_family", "switch_card", "gog_drm_free"].includes(ownMode) ? ownMode : "";
  const effOwn = ownMode === "unowned" ? "unowned" : ownMode === "borrowed" ? "borrowed" : (ownMode ? "owned" : "");

  // Case 1: Steam release predicates active — check across ALL Steam offers w.stAll!
  if (impliesSteam) {
    if (!w.stAll.length) return { ok: false, vers: [], steamOff: null };
    if (effOwn === "unowned") {
      // Work is unowned on Steam iff user does not already own a matching Steam version of w
      const ownedSt = matchingVersions(w, { store: "steam", system: f.system });
      if (ownedSt.length > 0) return { ok: false, vers: [], steamOff: null };
    }
    let matchedVers = [];
    if (effOwn === "owned" || effOwn === "borrowed") {
      matchedVers = matchingVersions(w, {
        store: "steam",
        steamProdKind: f.prod === "dlc" ? "dlc" : f.prod === "game" ? "game" : "",
        onlyBorrowed: effOwn === "borrowed",
        shareable: sharePred === "share_any",
        share: sharePred,
        system: f.system,
      });
      if (!matchedVers.length) return { ok: false, vers: [], steamOff: null };
    }

    const candidates = w.stAll.filter(sOff => {
      const [aid, baseSt, viaRole, , stSys, prodCode] = sOff;
      if (f.prod === "dlc" && prodCode !== 1) return false;
      if (f.prod === "game" && prodCode !== 0) return false;
      if (f.prod === "comp" && viaRole !== 1) return false;
      const inf = getSteamRegionInfo(aid, reg, baseSt);
      if ((f.avail || f.deal) && !matchesSteamAvailAndDeal(inf, f.avail, f.deal)) return false;
      if (f.system) {
        if (f.system === "__deck") {
          const dk = inf?.deck || w.deck;
          if (dk !== "verified" && dk !== "playable") return false;
        } else if (!(stSys ?? ["Windows"]).includes(f.system)) {
          return false;
        }
      }
      return true;
    });

    if (!candidates.length) return { ok: false, vers: [], steamOff: null };
    return {
      ok: true,
      vers: effOwn ? matchedVers : w.ownVers.filter(v => v[0] === "steam"),
      steamOff: pickBestSteamOfferFromList(candidates, reg, f.sort),
    };
  }

  // Case 2: Specific non-Steam channel / store / preservation category selected
  if (isOtherStore) {
    const reqBit = ACQ_STORE_BITS[f.store] ?? 0;
    const isPersonalStoreKey = ["nintendo_eshop", "playstation_store", "gog", "epic", "ea_app", "xbox_store"].includes(f.store);
    const hasChannelAvail = reqBit ? ((w.acqMask ?? 0) & reqBit) !== 0 : false;
    if (f.system === "__deck" && !w.deck) return { ok: false, vers: [], steamOff: null };
    if (f.system && f.system !== "__deck" && !w.plats.includes(f.system)) return { ok: false, vers: [], steamOff: null };

    if (effOwn === "owned" || effOwn === "borrowed") {
      const mv = matchingVersions(w, {
        store: isPersonalStoreKey ? f.store : "",
        onlyBorrowed: effOwn === "borrowed",
        shareable: sharePred === "share_any",
        share: sharePred,
        system: f.system,
      });
      if (!mv.length) return { ok: false, vers: [], steamOff: null };
      if (!isPersonalStoreKey && !hasChannelAvail) return { ok: false, vers: [], steamOff: null };
      return { ok: true, vers: mv, steamOff: pickBestSteamOfferFromList(w.stAll, reg, f.sort) };
    }
    if (!hasChannelAvail) return { ok: false, vers: [], steamOff: null };
    if (effOwn === "unowned") {
      const ownedStore = matchingVersions(w, { store: isPersonalStoreKey ? f.store : "", system: f.system });
      return { ok: ownedStore.length === 0, vers: [], steamOff: pickBestSteamOfferFromList(w.stAll, reg, f.sort) };
    }
    const mvAny = isPersonalStoreKey ? w.ownVers.filter(v => v[0] === f.store) : w.ownVers;
    return { ok: true, vers: mvAny, steamOff: pickBestSteamOfferFromList(w.stAll, reg, f.sort) };
  }

  // Case 3: Store = Any (or no_steam)
  if (effOwn === "owned" || effOwn === "borrowed") {
    const mv = matchingVersions(w, {
      onlyBorrowed: effOwn === "borrowed",
      shareable: sharePred === "share_any",
      share: sharePred,
      system: f.system,
    });
    return { ok: mv.length > 0, vers: mv, steamOff: pickBestSteamOfferFromList(w.stAll, reg, f.sort) };
  }

  if (effOwn === "unowned") {
    if (f.system === "__deck" && !w.deck) return { ok: false, vers: [], steamOff: null };
    if (f.system && f.system !== "__deck" && !w.plats.includes(f.system)) return { ok: false, vers: [], steamOff: null };
    const ownedAny = matchingVersions(w, { system: f.system });
    return { ok: ownedAny.length === 0, vers: [], steamOff: pickBestSteamOfferFromList(w.stAll, reg, f.sort) };
  }

  if (f.system === "__deck" && !w.deck) return { ok: false, vers: [], steamOff: null };
  if (f.system && f.system !== "__deck" && !w.plats.includes(f.system)) return { ok: false, vers: [], steamOff: null };
  return { ok: true, vers: w.ownVers, steamOff: pickBestSteamOfferFromList(w.stAll, reg, f.sort) };
}

function pickBestSteamOfferFromList(stList, reg = activeRegion, sortMode = "prestige") {
  if (!stList?.length) return null;
  if (stList.length === 1) return stList[0];
  const scored = stList.map(sOff => {
    const inf = getSteamRegionInfo(sOff[0], reg, sOff[1]);
    const compVal = regComparableVal(inf);
    const stPrio = inf?.status === "live" ? 0 : inf?.status === "locked" ? 1 : inf?.status === "upcoming" ? 2 : 3;
    return { sOff, inf, compVal, stPrio };
  });
  scored.sort((a, b) => {
    if (sortMode === "disc_desc") {
      const da = a.inf?.status === "live" ? (a.inf.discPct ?? 0) : 0;
      const db = b.inf?.status === "live" ? (b.inf.discPct ?? 0) : 0;
      if (db !== da) return db - da;
    } else if (sortMode === "price_asc") {
      const hasA = a.compVal !== null ? 0 : 1;
      const hasB = b.compVal !== null ? 0 : 1;
      if (hasA !== hasB) return hasA - hasB;
      if (a.compVal !== b.compVal) return (a.compVal ?? 0) - (b.compVal ?? 0);
    } else if (sortMode === "price_desc") {
      const hasA = a.compVal !== null ? 0 : 1;
      const hasB = b.compVal !== null ? 0 : 1;
      if (hasA !== hasB) return hasA - hasB;
      if (a.compVal !== b.compVal) return (b.compVal ?? 0) - (a.compVal ?? 0);
    }
    return a.stPrio - b.stPrio || (a.sOff[5] - b.sOff[5]) || (a.sOff[2] - b.sOff[2]);
  });
  return scored[0].sOff;
}

/* ==================== URL <-> FACET STATE PARSER ==================== */

const VALID_RKINDS = ["game", "dlc_substantive", "soundtrack", "bundle", "dlc_minor", "demo"];

function expandRkindParam(rawStr) {
  const out = new Set();
  let impliedProd = "";
  for (const tok of (rawStr || "").split(",").map(s => s.trim()).filter(Boolean)) {
    if (tok === "all") return { rkinds: new Set(), impliedProd: "" };
    if (tok === "addons_core") {
      out.add("dlc_substantive");
      out.add("soundtrack");
    } else if (tok === "game_only") {
      out.add("game");
    } else if (tok === "dlc_work") {
      out.add("dlc_substantive");
      impliedProd = "dlc";
    } else if (VALID_RKINDS.includes(tok)) {
      out.add(tok);
    }
  }
  return { rkinds: out, impliedProd };
}

function parseFacetsFromParams(viewName, params) {
  const parsedRk = expandRkindParam(params.get("rkind") ?? "");
  const f = {
    q: params.get("q") ?? "",
    sort: params.get("sort") || "prestige",
    rkinds: parsedRk.rkinds,
    award: params.get("award") ?? "",
    series: params.get("series") ?? "",
    dom: params.get("dom") ?? "",
    quals: new Set((params.get("qual") || "").split(",").map(s => s.trim()).filter(Boolean)),
    genre: params.get("genre") ?? "",
    year: params.get("year") || (params.get("decade") ? `decade:${params.get("decade")}` : ""),
    incVn: params.get("vn") === "1" || params.get("scope") === "all",
    store: params.get("store") ?? "",
    prod: params.get("prod") || parsedRk.impliedProd || "",
    avail: params.get("avail") ?? "",
    deal: params.get("deal") ?? "",
    own: params.get("own") || params.get("ownership") || "",
    system: params.get("system") || params.get("platform") || (params.get("mac") === "1" ? "macOS" : ""),
  };

  // Seamless backward compatibility with legacy `?kind=...`, `?honor=...`, `?store=steam_...`, `?owned=1` URLs
  const legacyKind = params.get("kind") ?? "";
  let mode = viewName === "releases" ? "releases" : "works";
  if (["addons_core", "dlc_substantive", "soundtrack", "dlc_minor", "addons_all"].includes(legacyKind)) {
    mode = "releases";
    if (legacyKind === "addons_all") {
      f.rkinds = new Set(["dlc_substantive", "soundtrack", "dlc_minor"]);
    } else {
      f.rkinds = expandRkindParam(legacyKind).rkinds;
    }
  } else if (legacyKind === "all_vn") {
    f.incVn = true;
  }

  if (!f.own) {
    if (params.get("shareable") === "1") f.own = "share_any";
    else if (params.get("owned") === "1") f.own = "owned";
  }

  const legacyHonor = params.get("honor") || (params.get("awarded") === "1" ? "any_award" : "");
  if (legacyHonor) {
    if (["any_award", "winner", "finalist", "mention", "multi", "none"].includes(legacyHonor)) {
      f.award = legacyHonor;
    } else {
      f.quals.add(legacyHonor);
    }
  }

  const rawStore = f.store;
  if (rawStore.startsWith("steam_") && rawStore !== "steam_lineage") {
    f.store = "steam";
    if (rawStore === "steam_live") f.avail = "any_live";
    else if (rawStore === "steam_cn") f.avail = "live";
    else if (rawStore === "steam_cn_locked") f.avail = "locked";
    else if (rawStore === "steam_upcoming") f.avail = "upcoming";
    else if (rawStore === "steam_delisted") f.avail = "delisted";
    else if (rawStore === "steam_dlc_type") f.prod = "dlc";
    else if (rawStore === "steam_game_type") f.prod = "game";
    else if (rawStore === "steam_comp") f.prod = "comp";
    else if (rawStore === "steam_sale") f.deal = "sale";
    else if (rawStore === "steam_sale_50") f.deal = "sale_50";
    else if (rawStore === "steam_sale_75") f.deal = "sale_75";
    else if (rawStore === "steam_free") f.deal = "free";
  }

  return { mode, f };
}

function facetsToParams(f, mode) {
  const p = new URLSearchParams();
  if (activeRegion !== "cn") p.set("reg", activeRegion);
  if (f.q.trim()) p.set("q", f.q.trim());
  if (mode === "releases" && f.rkinds.size) p.set("rkind", [...f.rkinds].join(","));
  if (f.award) p.set("award", f.award);
  if (f.series) p.set("series", f.series);
  if (f.dom) p.set("dom", f.dom);
  if (f.quals.size) p.set("qual", [...f.quals].join(","));
  if (f.genre) p.set("genre", f.genre);
  if (f.year) p.set("year", f.year);
  if (mode === "works" && f.incVn) p.set("vn", "1");
  if (f.store) p.set("store", f.store);
  if (f.prod) p.set("prod", f.prod);
  if (f.avail) p.set("avail", f.avail);
  if (f.deal) p.set("deal", f.deal);
  if (f.own) p.set("own", f.own);
  if (f.system) p.set("system", f.system);
  if (f.sort && f.sort !== "prestige") p.set("sort", f.sort);
  return p;
}

/* ==================== CLEAN STORE & PRICE PILL RENDERING ==================== */

function renderSteamOfferPill(aid, baseStCode, { viaRole = 0, noteLabel = null, prodCode = 0, compact = false, ownsSteam = false, forcePrice = false } = {}) {
  if (!aid) return "";
  const sAid = String(aid);
  const isBundle = sAid.startsWith("b:");
  const isDlcProd = prodCode === 1;
  const isMusicProd = prodCode === 2;
  const url = isBundle
    ? `https://store.steampowered.com/bundle/${sAid.slice(2)}/`
    : `https://store.steampowered.com/app/${sAid}/`;
  if (ownsSteam && compact && !isDlcProd && !forcePrice) {
    return `<a class="badge badge-steam-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="打开 Steam 商店页 (${isBundle ? `Bundle ${sAid.slice(2)}` : `AppID: ${sAid}`})">Steam ↗</a>`;
  }
  const regMeta = REGION_META[activeRegion] || REGION_META.cn;
  const inf = getSteamRegionInfo(aid, activeRegion, baseStCode);
  const prodTag = isBundle ? "捆绑包" : isMusicProd ? "原声带" : isDlcProd ? "DLC" : viaRole === 1 ? "合集" : "";

  if (inf?.status === "delisted") {
    const lbl = `Steam 已下架${prodTag ? ` · ${prodTag}` : ""}`;
    return `<a class="badge badge-delisted" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="Steam 已停售下架 (AppID: ${aid})">${esc(lbl)} ↗</a>`;
  }
  if (inf?.status === "upcoming") {
    const lbl = `Steam 未发售${prodTag ? ` · ${prodTag}` : ""}`;
    return `<a class="badge badge-upcoming" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="Steam 商店页面已开放，尚未发售 (AppID: ${aid})">${esc(lbl)} ↗</a>`;
  }
  if (inf?.status === "locked") {
    const otherStr = otherUnlockedSummary(aid, activeRegion);
    const lbl = `Steam 当前区不可购买${prodTag ? ` · ${prodTag}` : ""}`;
    const tip = `${regMeta.name}暂不提供购买${otherStr ? ` · 其他地区：${otherStr}` : ""} · AppID: ${aid}`;
    return `<a class="badge badge-cn-locked" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(tip)}">${esc(lbl)} ↗</a>`;
  }

  // Live in activeRegion!
  if (inf?.priceKind === "sale" && inf.discPct > 0) {
    const finalStr = fmtRegPrice(activeRegion, inf.finalVal);
    const origStr = fmtRegPrice(activeRegion, inf.origVal, false);
    const endStr = fmtSaleEnd(inf.endTs);
    const prefix = prodTag || (inf.onlyHere ? `仅${regMeta.name}` : "Steam");
    const tip = [
      `Steam（${regMeta.name}）-${inf.discPct}%：现价 ${finalStr}${origStr ? `，原价 ${origStr}` : ""}`,
      endStr ? `优惠至 ${endStr}` : "",
      inf.onlyHere ? `仅${regMeta.name}有售` : "",
      noteLabel ? `商品名：${noteLabel}` : "",
      `AppID: ${aid}`,
    ].filter(Boolean).join(" · ");
    if (compact) {
      return `<a class="badge badge-steam-sale" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(tip)}"><span class="sale-chip">-${inf.discPct}%</span><span>${esc(prefix)} ${esc(finalStr)}</span> ↗</a>`;
    }
    return `<a class="badge badge-steam-sale" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(tip)}"><span class="sale-chip">-${inf.discPct}%</span><span>${esc(prefix)}</span>${origStr ? ` <del class="orig-price">${esc(origStr)}</del>` : ""} <strong>${esc(finalStr)}</strong> ↗</a>`;
  }

  let priceTail = "";
  if (inf?.priceKind === "free") priceTail = " · 免费";
  else if (inf?.priceKind === "regular") priceTail = ` · ${fmtRegPrice(activeRegion, inf.finalVal)}`;
  else if (inf?.priceKind === "noprice") priceTail = " · 无单独售价";

  const cls = isMusicProd ? "badge-music" : isDlcProd ? "badge-dlc" : "badge-steam-link";
  let label = `Steam${prodTag ? ` · ${prodTag}` : ""}${priceTail || (inf?.priceKind === "unknown" ? "" : " 在售")}`;
  if (ownsSteam && isDlcProd && !forcePrice && !priceTail) {
    label = "Steam · DLC";
  }
  const tip = [
    `Steam（${regMeta.name}）`,
    inf?.onlyHere ? `仅${regMeta.name}有售` : "",
    inf?.priceKind === "noprice" ? "仅随合集出售或附赠，无单独售价" : "",
    inf?.priceKind === "unknown" ? "点击前往商店页查看当地价格" : "",
    noteLabel ? `商品名：${noteLabel}` : "",
    `AppID: ${aid}`,
  ].filter(Boolean).join(" · ");

  if (label.length > 28) label = label.slice(0, 27) + "…";
  return `<a class="badge ${cls}" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(tip)}">${esc(label)} ↗</a>`;
}

function steamStoreLinkHtml(w, compact = false, showOwnedPrice = false, explicitOffer = null) {
  const sOff = explicitOffer || pickBestSteamOfferFromList(w?.stAll, activeRegion, "prestige");
  if (!sOff) return "";
  const [aid, baseSt, viaRole, noteLabel, , prodCode] = sOff;
  const ownsSteam = w.ownVers.some(v => v[0] === "steam");
  return renderSteamOfferPill(aid, baseSt, { viaRole, noteLabel, prodCode, compact, ownsSteam, forcePrice: showOwnedPrice });
}

const ACQ_CODE_CLASSES = {
  itch: "badge-itch",
  vn_dl: "badge-itch",
  web: "badge-web-free",
  free_dl: "badge-web-free",
  gog: "badge-console-ext",
  epic: "badge-console-ext",
  switch: "badge-console-ext",
  psn: "badge-console-ext",
  xbox: "badge-console-ext",
  mobile: "badge-console-ext",
  vr: "badge-console-ext",
  launcher: "badge-console-ext",
  retro: "badge-retro",
  abandon: "badge-retro",
  disc: "badge-delisted",
  unrel: "badge-upcoming",
  inst: "badge-subtle",
};

function nonSteamAcquisitionHtml(w, compact = false) {
  if (!w?.acq) return "";
  const [code, rawLbl, url, lin] = w.acq;
  const cls = ACQ_CODE_CLASSES[code] || "badge-subtle";
  let lbl = rawLbl || "其他平台";
  if (compact && lbl.length > 18) lbl = lbl.slice(0, 17) + "…";
  const tip = url
    ? `无 Steam 版 · 前往 ${rawLbl}`
    : `无 Steam 版 · ${rawLbl}`;
  const mainPill = url
    ? `<a class="badge ${cls}" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(tip)}">${esc(lbl)} ↗</a>`
    : `<span class="badge ${cls}" title="${esc(tip)}">${esc(lbl)}</span>`;
  if (!lin) return mainPill;
  const [relWid, relAid, relCode, relTitle] = lin;
  const relTag = relCode === 1 ? "重制版在 Steam" : relCode === 2 ? "续作在 Steam" : "衍生作在 Steam";
  const linTip = `原作未在 Steam 发行，相关作品《${relTitle || ""}》（AppID: ${relAid}）已在 Steam 上架`;
  const linPill = `<a class="badge badge-lineage" href="#work?id=${encodeURIComponent(relWid)}" title="${esc(linTip)}">${esc(relTag)} →</a>`;
  return `${mainPill} ${linPill}`;
}

function workAcquisitionHtml(w, compact = false, showOwnedPrice = false, explicitOffer = null) {
  if (!w) return "";
  if (w.stAll?.length) {
    const stHtml = steamStoreLinkHtml(w, compact, showOwnedPrice, explicitOffer);
    const activeSt = ACTIVE_FACETS?.store || "";
    const activeBit = ACQ_STORE_BITS[activeSt] || 0;
    if (activeBit && activeSt !== "steam_lineage" && activeSt !== "retro_archival" && ((w.acqMask ?? 0) & activeBit) !== 0) {
      const chCls = (activeSt === "itch" || activeSt === "vn_store")
        ? "badge-itch"
        : activeSt === "web_free"
          ? "badge-web-free"
          : "badge-console-ext";
      const chTag = STORE_CHIP_LABELS[activeSt] || activeSt;
      return `${stHtml} <span class="badge ${chCls}">含 ${esc(chTag)}</span>`;
    }
    return stHtml;
  }
  return nonSteamAcquisitionHtml(w, compact);
}

function releaseStoreBadgeHtml(rel, compact = false) {
  if (rel.store !== "steam") {
    const stLbl = CATALOG.stores[rel.store] || rel.store;
    return rel.url
      ? `<a class="badge badge-subtle" href="${esc(rel.url)}" target="_blank" rel="noopener noreferrer">${esc(stLbl)} ↗</a>`
      : `<span class="badge badge-subtle">${esc(stLbl)}</span>`;
  }
  const prodCode = ((rel.prodFlags & 2) || rel.kind === "soundtrack")
    ? 2
    : (((rel.prodFlags & 1) || rel.kind.startsWith("dlc")) ? 1 : 0);
  const viaRole = (rel.prodFlags & 4) ? 1 : 0;
  return renderSteamOfferPill(rel.extId, rel.saleCode, {
    viaRole,
    prodCode,
    compact,
    ownsSteam: false,
    forcePrice: true,
  });
}

/* ==================== SHARED HELPERS & CARDS / TABLES ==================== */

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
    return systems.includes("PlayStation 4") && systems.includes("PlayStation 5") ? "PS4 与 PS5 版"
      : systems.includes("PlayStation 5") ? "PS5 版" : "PS4 版";
  }
  if (store === "xbox_store") {
    return systems.includes("Windows") ? "Xbox 与 Win 版" : "Xbox 主机版";
  }
  if (store === "steam") {
    if (edLabel?.includes("合集收录") || edLabel?.includes("收录于")) return prodKind === "dlc" ? "Steam 合集 (DLC)" : "Steam 合集版";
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

async function ensureReleasesLoaded() {
  if (!RELEASES) {
    const raw = await loadJson("./data/releases.json");
    RELEASES = (raw.items ?? []).map(r => hydrateRelease(r, raw));
    RELEASE_BY_ID = new Map();
    for (const rel of RELEASES) {
      if (!RELEASE_BY_ID.has(rel.id)) RELEASE_BY_ID.set(rel.id, rel);
    }
    if (LIVE_OWNED_MAP.size > 0) {
      for (const [aid, info] of LIVE_OWNED_MAP.entries()) {
        let rel = RELEASE_BY_ID.get(`steam:app:${aid}`);
        if (rel && rel.ownSt !== "owned") {
          rel.ownSt = "owned";
          rel.acqAt = rel.acqAt || info.acqAt;
          rel.acqPrec = "day";
          rel.shareMode = info.shareable ? "steam_family" : "none";
          rel._edgeOwned = true;
        } else if (!rel && EDGE_DELTA_APPS.has(aid)) {
          rel = buildReleaseFromEdgeObj(aid, EDGE_DELTA_APPS.get(aid));
          if (rel) {
            rel._edgeOwned = true;
            RELEASES.unshift(rel);
            RELEASE_BY_ID.set(rel.id, rel);
          }
        }
      }
    }
  }
}

async function ensureAwardsLoaded() {
  if (!AWARDS) {
    AWARDS = await loadJson("./data/awards.json");
    initAwardsUI();
  }
}

async function ensurePoolsLoaded() {
  if (!POOLS) {
    POOLS = await loadJson("./data/pools.json");
    initPoolsUI();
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

function buildArchivalPlateInner(covCode, title, metaObj = null) {
  let cls = "archival-plate";
  let kicker = "暂无封面";
  let metaLine = "";
  if (covCode === "nsfw") {
    cls += " is-nsfw";
    kicker = "成人内容封面已隐藏";
  } else if (metaObj) {
    const genres = metaObj.genres || [];
    const acqKind = metaObj.acq?.[0] || metaObj.state || "";
    if (genres.includes("交互小说") || metaObj.acq?.[1]?.includes("IFDB")) {
      cls += " is-if";
      kicker = "交互小说";
    } else if (acqKind === "inst" || acqKind === "installation") {
      cls += " is-lost";
      kicker = "现场装置作品";
    } else if (acqKind === "unrel" || acqKind === "unreleased") {
      cls += " is-lost";
      kicker = "参赛原型";
    } else if (acqKind === "disc" || acqKind === "discontinued" || acqKind === "lost_media" || acqKind === "abandon") {
      cls += " is-lost";
      kicker = "暂无封面";
    }
    const yr = metaObj.year || metaObj.yr || "";
    const dev = metaObj.dev || metaObj.devs?.[0] || "";
    metaLine = [yr, dev].filter(Boolean).join(" · ");
  }
  return `<div class="${cls}">
    <span class="archival-plate-kicker">${esc(kicker)}</span>
    <div class="archival-plate-title">${esc(title || "")}</div>
    ${metaLine ? `<div class="archival-plate-meta">${esc(metaLine)}</div>` : ""}
  </div>`;
}

function renderCoverHtml(covCode, title, mode = "card", metaObj = null, backupCovCode = null) {
  const effCode = (covCode && covCode !== "nsfw") ? covCode : (backupCovCode && backupCovCode !== "nsfw" ? backupCovCode : covCode);
  const url = coverUrl(effCode, mode);
  const fb = fallbackCoverUrl(effCode, mode, backupCovCode);
  const mono = esc(monogramText(title));
  const isPortrait = isPortraitHint(effCode);
  if (!url) {
    return `<div class="card-cover">${buildArchivalPlateInner(covCode, title, metaObj)}</div>`;
  }
  return `<div class="card-cover${isPortrait && mode === "card" ? " is-portrait" : ""}">
    <img src="${esc(url)}" data-fb="${esc(fb)}" data-mono="${mono}" data-title="${esc(title || "")}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">
  </div>`;
}

function renderHeroCoverBoxHtml(covCode, title, metaObj = null, backupCovCode = null) {
  const effCode = (covCode && covCode !== "nsfw") ? covCode : (backupCovCode && backupCovCode !== "nsfw" ? backupCovCode : covCode);
  const url = coverUrl(effCode, "hero");
  const fb = fallbackCoverUrl(effCode, "hero", backupCovCode);
  const mono = esc(monogramText(title));
  const roleTag = coverMediaRole(effCode);
  const isLandscape = Boolean(effCode && !isPortraitHint(effCode));
  if (!url) {
    return `<div class="detail-cover-box is-landscape">${buildArchivalPlateInner(covCode, title, metaObj)}</div>`;
  }
  return `<div class="detail-cover-box${isLandscape ? " is-landscape" : ""}">
    <img src="${esc(url)}" data-fb="${esc(fb)}" data-mono="${mono}" data-title="${esc(title || "")}" alt="" referrerpolicy="no-referrer">
    ${roleTag ? `<span class="cover-role-tag">${esc(roleTag)}</span>` : ""}
  </div>`;
}

document.addEventListener("load", e => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement)) return;
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (!w || !h) return;
  const ratio = w / h;
  const cardBox = img.closest(".card-cover");
  if (cardBox) {
    cardBox.classList.toggle("is-portrait", ratio < 1.28);
    return;
  }
  const heroBox = img.closest(".detail-cover-box");
  if (heroBox) {
    heroBox.classList.toggle("is-landscape", ratio > 1.15);
  }
}, true);

document.addEventListener("error", e => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement)) return;
  const fbRaw = img.dataset.fb || "";
  if (fbRaw) {
    const parts = fbRaw.split("|").filter(Boolean);
    const nextUrl = parts.shift();
    img.dataset.fb = parts.join("|");
    if (nextUrl && nextUrl !== img.src) {
      img.src = nextUrl;
      return;
    }
  }
  const parent = img.parentElement;
  const tText = img.dataset.title;
  const mono = img.dataset.mono;
  if (parent && (parent.classList.contains("card-cover") || parent.classList.contains("detail-cover-box")) && tText) {
    parent.classList.remove("is-portrait");
    if (parent.classList.contains("detail-cover-box")) parent.classList.add("is-landscape");
    parent.innerHTML = buildArchivalPlateInner(null, tText, null);
  } else if (mono && parent) {
    parent.classList.remove("is-portrait");
    img.replaceWith(Object.assign(document.createElement("span"), { className: "monogram", textContent: mono }));
  } else {
    img.remove();
  }
}, true);

function shareBadgeFromVers(vers, borrowedOnly = false) {
  if (borrowedOnly) {
    return `<span class="badge badge-subtle" title="通过 Steam 家庭共享借入">家庭共享借入</span>`;
  }
  if (!vers?.length) return "";
  const shares = [...new Set(vers.map(v => v[2]).filter(s => s && s !== "none"))];
  if (shares.length) {
    const shareShort = shares.includes("steam_family") ? "可共享"
      : shares.includes("switch_virtual_card") ? "虚拟卡"
      : "无DRM";
    return `<span class="badge badge-owned" title="已拥有 · ${esc(shares.map(s => SHARE_LABELS[s] || s).join(" / "))}">✓ 已拥有 · ${esc(shareShort)}</span>`;
  }
  return `<span class="badge badge-owned">✓ 已拥有</span>`;
}

function ballotOwnedPillHtml(w) {
  if (!w?.ownVers?.length) {
    if (w?.borrowedVers?.length) return `<span class="badge badge-subtle" title="通过 Steam 家庭共享借入">家庭共享借入</span>`;
    return "";
  }
  const storeShortMap = {
    steam: "Steam", nintendo_eshop: "Switch", playstation_store: "PS",
    xbox_store: "Xbox", gog: "GOG", epic: "Epic", ea_app: "EA",
  };
  const stores = [...new Set(w.ownVers.map(v => {
    if (v[0] === "nintendo_eshop" && v[1]?.includes("Nintendo Switch 2")) return "Switch 2";
    return storeShortMap[v[0]] || v[0];
  }))];
  const shares = [...new Set(w.ownVers.map(v => v[2]).filter(s => s && s !== "none"))];
  const shareTail = shares.includes("steam_family") ? " · 可共享"
    : shares.includes("switch_virtual_card") ? " · 虚拟卡"
    : shares.length ? " · 无DRM" : "";
  const verSum = summarizeOwnedVersions(w.ownVers, 3);
  return `<span class="badge badge-owned" title="${esc(verSum.fullTitle)}">✓ 已拥有: ${esc(stores.slice(0, 2).join("/"))}${esc(shareTail)}</span>`;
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

function formatConsensusSummary(w, maxParts = 2) {
  if (!w?.domCounts) return "";
  const pairs = [];
  for (const idx of [1, 2, 3, 4, 5, 6, 0]) {
    const cnt = w.domCounts[idx] ?? 0;
    if (cnt >= 2) pairs.push({ idx, cnt, label: `${DOM_SHORT_ZH[idx]}获 ${cnt} 个奖项认可` });
  }
  pairs.sort((a, b) => b.cnt - a.cnt);
  return pairs.slice(0, maxParts).map(p => p.label).join(" · ");
}

function matchingPoolTagForDom(w, dom) {
  const tags = w?.poolTags;
  if (!tags?.length || !dom?.startsWith("pool:")) return null;
  const pk = dom.slice(5);
  if (pk.startsWith("igf_")) return tags.find(t => t.startsWith("IGF ")) || tags[0];
  if (["showcase_any", "day_of_devs_megabooth", "ludonarracon_wholesome", "cerebral_warp"].includes(pk)) {
    return tags.find(t => t.startsWith("参展与推荐：") || t.startsWith("官方选片：")) || tags[0];
  }
  if (pk === "thinky_essential") return tags.find(t => t.startsWith("Thinky ")) || tags[0];
  if (pk === "ifdb_alltime") return tags.find(t => t.startsWith("intfiction.org ")) || tags[0];
  if (pk === "designer_lineage") {
    return tags.find(t => !t.startsWith("IGF ") && !t.startsWith("参展与推荐：") && !t.startsWith("官方选片：") && !t.startsWith("Thinky ") && !t.startsWith("intfiction.org ")) || tags[0];
  }
  if (pk === "curated_zero_award") return tags[0];
  return null;
}

function effectiveWorkAwardLines(w) {
  const base = w?.hl ?? [];
  const activeDom = ACTIVE_FACETS?.dom || "";
  if (activeDom.startsWith("tag:")) {
    const ti = SPEC_TAG_INDEX[activeDom.slice(4)];
    const specLine = ti != null ? w?.specHl?.[String(ti)] : null;
    if (specLine && specLine !== base[0]) {
      return [specLine, base[0]].filter(Boolean);
    }
  } else if (activeDom.startsWith("pool:") && activeDom !== "pool:not_igf") {
    const pLine = matchingPoolTagForDom(w, activeDom);
    if (pLine && pLine !== base[0]) {
      return [pLine, base[0] || w?.poolTags?.find(t => t !== pLine)].filter(Boolean);
    }
  }
  if (!base.length && w?.poolTags?.length) {
    return w.poolTags.slice(0, 2);
  }
  return base;
}

function renderCardAwardBox(w) {
  const lines = effectiveWorkAwardLines(w);
  if (!lines.length) return "";
  const extraCnt = w.noms > 0 ? Math.max(0, w.noms - (w.hl?.length ?? 0)) : 0;
  const consText = formatConsensusSummary(w, 1);
  const preTag = (w.awMask & 8) ? "发售前获选" : "";
  const extraPoolHint = (w.noms > 0 && w.poolTags?.length && !lines.includes(w.poolTags[0])) ? w.poolTags[0] : "";
  const tailMeta = [consText, !consText && preTag ? preTag : "", !consText && !preTag && extraPoolHint ? extraPoolHint : "", extraCnt > 0 ? `另 ${extraCnt} 项` : ""].filter(Boolean).join(" · ");
  const fullTip = [
    ...lines,
    ...(w.poolTags ?? []).filter(t => !lines.includes(t)),
    formatConsensusSummary(w, 3),
    preTag ? "正式商业发售前已在节展/资助中获选" : "",
    extraCnt > 0 ? `另有 ${extraCnt} 项获奖或提名记录` : "",
  ].filter(Boolean).join(" / ");
  const firstIsWin = lines[0]?.endsWith("· 获奖") || lines[0]?.endsWith("· 入选") || lines[0]?.includes("第 1 名") || (lines[0] === w.hl?.[0] && w.wins > 0);
  const firstIsPool = w.noms === 0 && w.poolTags?.includes(lines[0]);
  return `<div class="card-award-box${w.wins > 0 ? " is-win" : ""}" title="${esc(fullTip)}">
    <div class="card-award-line">${firstIsWin ? "🏆 " : firstIsPool ? "✦ " : ""}${esc(lines[0])}</div>
    ${lines[1]
      ? `<div class="card-award-line" style="font-weight:450;opacity:0.9">${esc(lines[1])}${tailMeta ? ` · ${esc(tailMeta)}` : ""}</div>`
      : tailMeta ? `<div class="card-award-more">${esc(tailMeta)}</div>` : ""}
  </div>`;
}

function formatQualityMeta(w, platFallback = "") {
  const critic = w.mc ? `MC ${w.mc}` : w.oc ? `OC ${w.oc}` : "";
  if (critic && w.spct != null) return `${critic} · 好评 ${w.spct}%`;
  if (critic) return critic;
  if (w.vndb) return `VNDB ${(w.vndb / 100).toFixed(2)}`;
  if (w.spct != null) return `好评 ${w.spct}%`;
  return platFallback;
}

function renderCardLineageBox(w) {
  if (!w?.linAw) return "";
  const [relLbl, otherTitle, otherWins, otherNoms, otherOwn, otherWid] = w.linAw;
  const parts = [];
  const otherNonWin = Math.max(0, (otherNoms ?? 0) - (otherWins ?? 0));
  if (otherWins > 0) parts.push(`🏆 获奖 ×${fmtNum(otherWins)}`);
  else if (otherNonWin > 0) parts.push(`提名 ×${fmtNum(otherNonWin)}`);
  if (otherOwn && !w.ownVers?.length) parts.push("✓ 已拥有");
  if (!parts.length) return "";
  const txt = `${relLbl}《${otherTitle}》· ${parts.join(" · ")}`;
  return `<a class="card-lineage-box" href="#work?id=${encodeURIComponent(otherWid)}" title="${esc(`查看相关作品《${otherTitle}》`)}">${esc(txt)}</a>`;
}

function renderGameCard(w, activeVers = null, showAcq = false, showOwnedPrice = false, matchedSteamOff = null) {
  const versToDisplay = activeVers !== null ? activeVers : w.ownVers;
  const borrowedOnly = !versToDisplay.length && !w.ownVers.length && w.borrowedVers.length > 0;
  const ownsOtherPlatformOnly = activeVers !== null && !activeVers.length && w.ownVers.length > 0;
  const icon = iconUrl(w.icon);
  const topLeft = awardBadgeHtml(w.wins, w.noms, w.awMask)
    || (w.thinky ? `<span class="badge badge-thinky">Thinky 精选</span>` : "");
  const topRight = ownsOtherPlatformOnly
    ? `<span class="badge badge-subtle" title="已拥有其他平台版本，尚未拥有当前筛选条件对应的版本">已拥有其他平台版</span>`
    : shareBadgeFromVers(versToDisplay, borrowedOnly);
  const verSummary = summarizeOwnedVersions(ownsOtherPlatformOnly ? w.ownVers : versToDisplay);
  const deckOwned = versToDisplay.find(v => v[3] === "verified" || v[3] === "playable")?.[3];
  const deckToShow = versToDisplay.length ? deckOwned : w.deck;
  const platText = w.plats.slice(0, 3).map(p => SYS_SHORT[p] || p).join(" · ") + (w.plats.length > 3 ? ` +${w.plats.length - 3}` : "");
  const hasCardAcq = Boolean(showAcq && verSummary.cardAcq);
  const rightMeta = hasCardAcq ? verSummary.cardAcq : formatQualityMeta(w, platText);
  const stLink = workAcquisitionHtml(w, true, showOwnedPrice, matchedSteamOff);
  const multiSteamBadge = w.stAll.length > 1 ? `<span class="badge badge-subtle" title="关联 ${w.stAll.length} 个 Steam 版本或合集商品">${w.stAll.length} 个 Steam 商品</span>` : "";

  return `<article class="game-card">
    <a href="#work?id=${encodeURIComponent(w.id)}" class="card-cover-link">
      ${renderCoverHtml(w.cov, w.title, "card", w)}
      ${(topLeft || topRight) ? `<div class="cover-badges"><span>${topLeft}</span><span>${topRight}</span></div>` : ""}
    </a>
    <div class="card-body">
      <div class="card-title-row">
        ${icon ? `<img class="game-icon" src="${esc(icon)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : ""}
        <a class="card-title" href="#work?id=${encodeURIComponent(w.id)}">${esc(w.title)}</a>
      </div>
      ${w.subtitle ? `<div class="card-sub" title="${esc(w.subtitle)}">${esc(w.subtitle)}</div>` : ""}
      ${renderCardAwardBox(w)}
      ${renderCardLineageBox(w)}
      <div class="card-tags">
        ${verSummary.text ? `<span class="badge badge-ver" title="${esc(verSummary.fullTitle)}">已拥有: ${esc(verSummary.text)}</span>` : ""}
        ${stLink}
        ${multiSteamBadge}
        ${deckToShow === "verified" ? `<span class="badge badge-deck">Deck 已验证</span>` : deckToShow === "playable" ? `<span class="badge badge-subtle">Deck 可玩</span>` : ""}
        ${w.genres.slice(0, (verSummary.text || stLink) ? 1 : 2).map(g => `<span class="badge badge-subtle">${esc(g)}</span>`).join("")}
      </div>
      <div class="card-meta">
        <span>${w.year ?? "年份不详"}${w.dev ? ` · ${esc(w.dev)}` : ""}</span>
        <span class="${hasCardAcq ? "acq-stamp" : ""}">${esc(rightMeta)}</span>
      </div>
    </div>
  </article>`;
}

function renderGameTable(items, getVers = w => w.ownVers, getSteamOff = () => null) {
  const rows = items.map(w => {
    const thumb = coverUrl(w.cov, "card");
    const vers = getVers(w);
    const borrowedOnly = !vers.length && !w.ownVers.length && w.borrowedVers.length > 0;
    const verSummary = summarizeOwnedVersions(vers.length ? vers : w.ownVers, 3);
    const stLink = workAcquisitionHtml(w, false, true, getSteamOff(w));
    const hlHtml = effectiveWorkAwardLines(w).map(h => `<div class="table-award-hl">${esc(h)}</div>`).join("");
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
    <thead><tr><th>作品名称</th><th>发行年</th><th>平台</th><th>奖项与评价</th><th>收藏与商店价格</th><th>收藏时间</th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>`;
}

function renderReleaseCard(rel) {
  const [kindLbl, kindCls] = RELEASE_KIND_BADGES[rel.kind] || ["数字版", "badge-subtle"];
  const p = rel.primaryWork;
  const topLeft = `<span class="badge ${kindCls}">${esc(kindLbl)}</span>`;
  const topRight = rel.ownSt === "owned"
    ? (rel.shareMode !== "none"
      ? `<span class="badge badge-share">★ ${esc(SHARE_LABELS[rel.shareMode] || "可共享")}</span>`
      : `<span class="badge badge-owned">已拥有</span>`)
    : rel.ownSt === "borrowed_family"
      ? `<span class="badge badge-subtle">家庭共享借入</span>`
      : "";
  const stBadge = releaseStoreBadgeHtml(rel, true);
  const href = `#release?id=${encodeURIComponent(rel.id)}`;
  const sysText = rel.systems.slice(0, 3).map(s => SYS_SHORT[s] || s).join("·");
  const rightMeta = rel.acqAt
    ? `${rel.acqAt} 入库`
    : rel.acqOrd != null
      ? `Switch 顺位 #${rel.acqOrd}`
      : rel.spct != null
        ? `好评 ${rel.spct}%`
        : (sysText || (rel.ownSt === "owned" ? "已入库" : "未拥有"));

  const relRolePrefix = rel.kind === "bundle" || rel.workIds.length > 1 ? "收录作品" : rel.kind === "game" ? "所属作品" : "对应游戏";
  const subLine = p && normSearch(p.title) !== normSearch(rel.name)
    ? `${relRolePrefix}：${p.title}${rel.workIds.length > 1 ? ` 等 ${rel.workIds.length} 部` : ""}`
    : (rel.secName || (p?.dev ? `开发：${p.dev}` : ""));

  return `<article class="game-card">
    <a href="${esc(href)}" class="card-cover-link">
      ${renderCoverHtml(rel.cov, rel.name, "card", p, p?.cov)}
      <div class="cover-badges"><span>${topLeft}</span><span>${topRight}</span></div>
    </a>
    <div class="card-body">
      <div class="card-title-row">
        <a class="card-title" href="${esc(href)}">${esc(rel.name)}</a>
      </div>
      ${p
        ? `<div class="card-sub" title="${esc(subLine || p.title)}"><a href="#work?id=${encodeURIComponent(p.id)}" style="color:inherit">${esc(subLine || `查看作品：${p.title}`)}</a></div>`
        : (subLine ? `<div class="card-sub" title="${esc(subLine)}">${esc(subLine)}</div>` : "")}
      ${p ? renderCardAwardBox(p) : ""}
      <div class="card-tags">
        ${stBadge}
        ${rel.deck === "verified" ? `<span class="badge badge-deck">Deck 已验证</span>` : rel.deck === "playable" ? `<span class="badge badge-subtle">Deck 可玩</span>` : ""}
      </div>
      <div class="card-meta">
        <span>${rel.year ?? "—"}${sysText ? ` · ${esc(sysText)}` : ""}</span>
        <span class="${rel.acqAt || rel.acqOrd != null ? "acq-stamp" : ""}">${esc(rightMeta)}</span>
      </div>
    </div>
  </article>`;
}

function renderReleaseTable(items) {
  const rows = items.map(rel => {
    const [kindLbl, kindCls] = RELEASE_KIND_BADGES[rel.kind] || ["数字版", "badge-subtle"];
    const p = rel.primaryWork;
    const thumb = coverUrl(rel.cov, "card");
    const stBadge = releaseStoreBadgeHtml(rel, false);
    const ownBadge = rel.ownSt === "owned"
      ? (rel.shareMode !== "none"
        ? `<span class="badge badge-share">★ ${esc(SHARE_LABELS[rel.shareMode] || "可共享")}</span>`
        : `<span class="badge badge-owned">已拥有</span>`)
      : rel.ownSt === "borrowed_family"
        ? `<span class="badge badge-subtle">家庭共享借入</span>`
        : `<span style="color:#64748b;font-size:0.8rem">未拥有</span>`;
    const relHref = `#release?id=${encodeURIComponent(rel.id)}`;
    return `<tr>
      <td>
        <div class="table-work-cell">
          ${thumb ? `<img class="table-thumb" src="${esc(thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}
          <span class="table-title-stack">
            <a href="${esc(relHref)}"><strong>${esc(rel.name)}</strong></a>
            ${rel.secName ? `<small>${esc(rel.secName)}</small>` : ""}
          </span>
        </div>
      </td>
      <td><span class="badge ${kindCls}">${esc(kindLbl)}</span></td>
      <td>
        ${p ? `<a href="#work?id=${encodeURIComponent(p.id)}"><strong>${esc(p.title)}</strong></a>${rel.workIds.length > 1 ? ` <small style="color:#64748b">+${rel.workIds.length - 1}</small>` : ""}` : "—"}
        ${p?.hl?.[0] ? `<div class="table-award-hl">${esc(p.hl[0])}</div>` : ""}
      </td>
      <td>${esc(rel.systems.map(s => SYS_SHORT[s] || s).join("·") || "—")}</td>
      <td><div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center">${ownBadge} ${stBadge}</div></td>
      <td style="white-space:nowrap;font-variant-numeric:tabular-nums;font-size:0.81rem;color:#475569">${esc(formatAcqLabel(rel.acqAt, rel.acqOrd, rel.acqPrec, true) || "—")}</td>
    </tr>`;
  }).join("");
  return `<div class="data-table-wrap"><table class="data-table">
    <thead><tr><th>版本或商品名称</th><th>类型</th><th>对应作品与奖项</th><th>支持系统</th><th>收藏与商店价格</th><th>收藏时间</th></tr></thead>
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

/* ==================== STRICT REGIONAL SORTING (WORKS & RELEASES) ==================== */

function sortWorks(list, mode, getVers = w => w.ownVers, getSteamOff = w => pickBestSteamOfferFromList(w.stAll, activeRegion, mode)) {
  const copy = [...list];
  if (mode === "disc_desc") {
    copy.sort((a, b) => {
      const sa = getSteamOff(a);
      const sb = getSteamOff(b);
      const ia = sa ? getSteamRegionInfo(sa[0], activeRegion, sa[1]) : null;
      const ib = sb ? getSteamRegionInfo(sb[0], activeRegion, sb[1]) : null;
      const da = ia?.status === "live" ? (ia.discPct ?? 0) : 0;
      const db = ib?.status === "live" ? (ib.discPct ?? 0) : 0;
      if ((db > 0) !== (da > 0)) return (db > 0 ? 1 : 0) - (da > 0 ? 1 : 0);
      if (db !== da) return db - da;
      const pa = a.wins * 5 + a.noms;
      const pb = b.wins * 5 + b.noms;
      if (pb !== pa) return pb - pa;
      return (regComparableVal(ia) ?? 9e12) - (regComparableVal(ib) ?? 9e12);
    });
  } else if (mode === "price_asc" || mode === "price_desc") {
    const dir = mode === "price_asc" ? 1 : -1;
    copy.sort((a, b) => {
      const sa = getSteamOff(a);
      const sb = getSteamOff(b);
      const va = sa ? regComparableVal(getSteamRegionInfo(sa[0], activeRegion, sa[1])) : null;
      const vb = sb ? regComparableVal(getSteamRegionInfo(sb[0], activeRegion, sb[1])) : null;
      if ((va !== null) !== (vb !== null)) return (va !== null ? 0 : 1) - (vb !== null ? 0 : 1);
      if (va !== vb) return dir * ((va ?? 0) - (vb ?? 0));
      return (b.wins * 5 + b.noms) - (a.wins * 5 + a.noms);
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
  } else if (mode === "consensus") {
    const consScore = w => {
      const craftMax = w.domCounts ? Math.max(...[1, 2, 3, 4, 5, 6].map(i => w.domCounts[i] ?? 0)) : 0;
      const multiCnt = w.domCounts ? w.domCounts.filter(c => c >= 2).length : 0;
      return [craftMax >= 2 ? 1 : (w.maxDomOrgs >= 2 ? 0 : -1), Math.max(craftMax, w.maxDomOrgs ?? 0), multiCnt, w.seriesIds.length, w.wins * 5 + w.noms];
    };
    copy.sort((a, b) => {
      const sa = consScore(a), sb = consScore(b);
      for (let i = 0; i < sa.length; i++) if (sb[i] !== sa[i]) return sb[i] - sa[i];
      return a.title.localeCompare(b.title, "zh-CN");
    });
  } else if (mode === "title") {
    copy.sort((a, b) => a.title.localeCompare(b.title, "zh-CN"));
  } else {
    copy.sort((a, b) => (b.wins * 5 + b.noms) - (a.wins * 5 + a.noms) || (b.ownVers.length ? 1 : 0) - (a.ownVers.length ? 1 : 0) || (b.spct ?? 0) - (a.spct ?? 0));
  }
  return copy;
}

function sortReleases(list, mode) {
  const copy = [...list];
  const kindPrio = { game: 0, dlc_substantive: 1, soundtrack: 2, dlc_minor: 3, demo: 4 };
  if (mode === "disc_desc") {
    copy.sort((a, b) => {
      const ia = a.store === "steam" ? getSteamRegionInfo(a.extId, activeRegion, a.saleCode) : null;
      const ib = b.store === "steam" ? getSteamRegionInfo(b.extId, activeRegion, b.saleCode) : null;
      const da = ia?.status === "live" ? (ia.discPct ?? 0) : 0;
      const db = ib?.status === "live" ? (ib.discPct ?? 0) : 0;
      if ((db > 0) !== (da > 0)) return (db > 0 ? 1 : 0) - (da > 0 ? 1 : 0);
      if (db !== da) return db - da;
      const pa = (a.primaryWork?.wins ?? 0) * 5 + (a.primaryWork?.noms ?? 0);
      const pb = (b.primaryWork?.wins ?? 0) * 5 + (b.primaryWork?.noms ?? 0);
      return pb - pa || (regComparableVal(ia) ?? 9e12) - (regComparableVal(ib) ?? 9e12);
    });
  } else if (mode === "price_asc" || mode === "price_desc") {
    const dir = mode === "price_asc" ? 1 : -1;
    copy.sort((a, b) => {
      const va = a.store === "steam" ? regComparableVal(getSteamRegionInfo(a.extId, activeRegion, a.saleCode)) : null;
      const vb = b.store === "steam" ? regComparableVal(getSteamRegionInfo(b.extId, activeRegion, b.saleCode)) : null;
      if ((va !== null) !== (vb !== null)) return (va !== null ? 0 : 1) - (vb !== null ? 0 : 1);
      if (va !== vb) return dir * ((va ?? 0) - (vb ?? 0));
      return a.name.localeCompare(b.name, "zh-CN");
    });
  } else if (mode === "rating") {
    const scoreOf = r => (r.scnt ?? 0) >= 15 ? (r.spct ?? -1) : (r.primaryWork?.mc ?? r.primaryWork?.oc ?? -1);
    copy.sort((a, b) => scoreOf(b) - scoreOf(a) || (b.scnt ?? 0) - (a.scnt ?? 0) || a.name.localeCompare(b.name, "zh-CN"));
  } else if (mode === "acq_desc" || mode === "acq_asc") {
    const dir = mode === "acq_desc" ? -1 : 1;
    copy.sort((a, b) => {
      const ba = a.acqAt ? 0 : a.acqOrd != null ? 1 : a.ownSt === "owned" ? 2 : 3;
      const bb = b.acqAt ? 0 : b.acqOrd != null ? 1 : b.ownSt === "owned" ? 2 : 3;
      if (ba !== bb) return ba - bb;
      if (ba === 0) return dir * a.acqAt.localeCompare(b.acqAt) || a.name.localeCompare(b.name, "zh-CN");
      if (ba === 1) return -dir * (a.acqOrd - b.acqOrd);
      return a.name.localeCompare(b.name, "zh-CN");
    });
  } else if (mode === "newest") {
    copy.sort((a, b) => Number(!a.year) - Number(!b.year) || (b.year ?? 0) - (a.year ?? 0) || a.name.localeCompare(b.name, "zh-CN"));
  } else if (mode === "oldest") {
    copy.sort((a, b) => Number(!a.year) - Number(!b.year) || (a.year ?? 0) - (b.year ?? 0) || a.name.localeCompare(b.name, "zh-CN"));
  } else if (mode === "consensus") {
    const consRelScore = r => {
      const w = r.primaryWork;
      if (!w) return [-1, 0, 0, 0, 0];
      const craftMax = w.domCounts ? Math.max(...[1, 2, 3, 4, 5, 6].map(i => w.domCounts[i] ?? 0)) : 0;
      const multiCnt = w.domCounts ? w.domCounts.filter(c => c >= 2).length : 0;
      return [craftMax >= 2 ? 1 : (w.maxDomOrgs >= 2 ? 0 : -1), Math.max(craftMax, w.maxDomOrgs ?? 0), multiCnt, w.seriesIds.length, w.wins * 5 + w.noms];
    };
    copy.sort((a, b) => {
      const sa = consRelScore(a), sb = consRelScore(b);
      for (let i = 0; i < sa.length; i++) if (sb[i] !== sa[i]) return sb[i] - sa[i];
      return a.name.localeCompare(b.name, "zh-CN");
    });
  } else if (mode === "title") {
    copy.sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
  } else {
    copy.sort((a, b) => {
      const pa = (a.primaryWork?.wins ?? 0) * 5 + (a.primaryWork?.noms ?? 0);
      const pb = (b.primaryWork?.wins ?? 0) * 5 + (b.primaryWork?.noms ?? 0);
      return (kindPrio[a.kind] ?? 9) - (kindPrio[b.kind] ?? 9) || pb - pa || (b.ownSt === "owned" ? 1 : 0) - (a.ownSt === "owned" ? 1 : 0) || (b.year ?? 0) - (a.year ?? 0);
    });
  }
  return copy;
}

/* ==================== 1. UNIFIED TWO-OBJECT BROWSER (WORKS & RELEASES) ==================== */

let ACTIVE_FACETS = null;

function renderRegionPickerLists(filterQ = "") {
  const quickEl = $("#region-quick-grid");
  const allEl = $("#region-all-list");
  if (!quickEl || !allEl) return;
  const q = normSearch(filterQ);
  quickEl.innerHTML = QUICK_REGION_KEYS.map(rk => {
    const r = REGION_META[rk];
    return `<button type="button" class="reg-opt-btn${rk === activeRegion ? " active" : ""}" data-region="${esc(rk)}">
      <span>${esc(r.name)}</span><small>${esc(r.sym)}</small>
    </button>`;
  }).join("");
  const filtered = q
    ? GLOBAL_REGIONS_LIST.filter(r => normSearch(`${r.name} ${r.code} ${r.cc} ${r.cur} ${r.sym} ${r.aliases || ""}`).includes(q))
    : GLOBAL_REGIONS_LIST;
  allEl.innerHTML = filtered.length
    ? filtered.map(r => `<button type="button" class="reg-opt-btn${r.code === activeRegion ? " active" : ""}" data-region="${esc(r.code)}">
        <span>${esc(r.name)}</span><small>${esc(r.cur)}</small>
      </button>`).join("")
    : `<div style="grid-column:1/-1;color:#94a3b8;font-size:0.75rem;padding:6px">没有找到匹配的地区</div>`;
}

function updateRegionUI() {
  const regMeta = REGION_META[activeRegion] || REGION_META.cn;
  const trigLbl = $("#region-trigger-label");
  if (trigLbl) trigLbl.textContent = `${regMeta.name} ${regMeta.sym}`;
  const allTitleEl = $("#region-pop-all-title");
  if (allTitleEl) allTitleEl.textContent = "所有地区";
  renderRegionPickerLists($("#region-filter-q")?.value || "");
  $("#f-reg-avail-label").textContent = "在售状态";
  $("#f-reg-deal-label").textContent = "价格与折扣";
  $("#fpill-reg-live").textContent = "当前地区在售";
  $("#fpill-reg-live").title = `当前所选地区（${regMeta.name}）在售`;
  $("#fpill-reg-locked").textContent = "当前地区不可购买";
  $("#fpill-reg-locked").title = `其他地区有售，但当前所选地区（${regMeta.name}）暂不提供购买`;
  $("#fpill-reg-only").textContent = "仅当前地区在售";
  $("#fpill-reg-only").title = `已确认仅在当前所选地区（${regMeta.name}）在售`;

  if (CATALOG) {
    const s = CATALOG.stats;
    let unownedAwardedSaleCnt = null;
    if (LIVE?.steam && Object.keys(LIVE.steam).length > 0 && MAINSTREAM_WORKS.length && REGION_KEYS.includes(activeRegion)) {
      unownedAwardedSaleCnt = MAINSTREAM_WORKS.filter(w =>
        w.noms > 0
        && !w.ownVers.some(v => v[0] === "steam")
        && w.stAll.some(st => getSteamRegionInfo(st[0], activeRegion, st[1])?.priceKind === "sale")
      ).length;
    }
    const liveStamp = EDGE_SYNC_STAMP || (LIVE?.updated_at ? LIVE.updated_at.slice(0, 16).replace("T", " ") : "");
    $("#topbar-stats").innerHTML = `
      <span>收藏 <strong>${fmtNum(s.owned_works)}</strong></span>
      <span title="有正式奖项或提名记录的 Steam 作品：已拥有 / 总数">有奖记录已拥有 <strong>${fmtNum(s.awarded_steam_owned)}/${fmtNum(s.awarded_steam_works)}</strong></span>
      ${unownedAwardedSaleCnt != null
        ? `<a class="topbar-sale-link" href="#works?award=any_award&store=steam&deal=sale&own=unowned&sort=disc_desc" title="查看${esc(regMeta.name)}打折中、尚未拥有的有奖或提名作品">未入库特卖 <strong>${fmtNum(unownedAwardedSaleCnt)}</strong></a>`
        : `<a class="topbar-sale-link" href="#works?award=any_award&store=steam&deal=sale&own=unowned&sort=disc_desc" title="查看${esc(regMeta.name)}打折中、尚未拥有的有奖或提名作品">未入库特卖</a>`}
    `;
    $("#footer-sync-stamp").textContent = liveStamp
      ? `数据更新：${liveStamp}`
      : `数据更新：${CATALOG.updated}`;
  }
}

function initCatalogFilters() {
  const srList = CATALOG.award_series_list ?? [];
  SERIES_SHORT_MAP = new Map(srList.map(sr => [sr.id, sr]));
  $("#f-award-series").innerHTML = `<option value="">全部 ${srList.length} 个奖项系列</option>` +
    srList.map(sr => `<option value="${esc(sr.id)}">${esc(sr.name)}</option>`).join("");

  const platCounts = new Map();
  const genreCounts = new Map();
  const years = new Set();
  for (const w of MAINSTREAM_WORKS) {
    for (const p of w.plats) platCounts.set(p, (platCounts.get(p) ?? 0) + 1);
    for (const g of w.genres) genreCounts.set(g, (genreCounts.get(g) ?? 0) + 1);
    if (w.year) years.add(w.year);
  }

  $("#f-system").innerHTML = `<option value="">全部系统与掌机</option>` +
    `<option value="__deck">Steam Deck 验证 / 可玩</option>` +
    [...platCounts.entries()].sort((a, b) => b[1] - a[1]).map(([p, c]) => `<option value="${esc(p)}">${esc(p)} (${fmtNum(c)})</option>`).join("");

  $("#f-genre").innerHTML = `<option value="">全部游戏类型</option>` +
    [...genreCounts.entries()].sort((a, b) => b[1] - a[1]).map(([g, c]) => `<option value="${esc(g)}">${esc(g)} (${fmtNum(c)})</option>`).join("");

  $("#f-year").innerHTML = `<option value="">全部发行年份</option>` +
    `<optgroup label="按年代分段">` +
    `<option value="decade:2020s">2020 年代 (2020–)</option>` +
    `<option value="decade:2010s">2010 年代 (2010–2019)</option>` +
    `<option value="decade:2000s">2000 年代 (2000–2009)</option>` +
    `<option value="decade:1990s">1990 年代 (1990–1999)</option>` +
    `<option value="decade:classic">1980 年代及更早</option>` +
    `</optgroup><optgroup label="具体年份">` +
    [...years].sort((a, b) => b - a).map(y => `<option value="${y}">${y} 年</option>`).join("") +
    `</optgroup>`;

  updateRegionUI();
}

function syncFacetControlsUI(f, mode) {
  const regName = REGION_META[activeRegion].name;
  $("#cat-q").value = f.q;
  $("#cat-sort").value = f.sort;
  $("#cat-q").placeholder = mode === "releases"
    ? "搜索游戏、版本、DLC、原声带或 Steam 商品编号…"
    : "搜索游戏名称、开发团队或关联版本…";

  $("#f-rkind-row").hidden = mode !== "releases";
  if (mode === "releases") {
    $$("#f-rkind-pills .fpill").forEach(b => {
      const rk = b.dataset.rkind;
      b.classList.toggle("active", rk === "" ? f.rkinds.size === 0 : f.rkinds.has(rk));
    });
  }

  $("#f-include-vn").hidden = mode !== "works";
  $("#f-include-vn").classList.toggle("active", Boolean(f.incVn));

  for (const key of ["award", "store", "prod", "avail", "deal", "own"]) {
    $$(`[data-facet="${key}"] .fpill`).forEach(b => b.classList.toggle("active", b.dataset.val === (f[key] || "")));
  }
  $$("#f-qual-pills .fpill").forEach(b => b.classList.toggle("active", f.quals.has(b.dataset.qual)));
  $("#f-award-series").value = f.series;
  $("#f-domain").value = f.dom;
  $("#f-genre").value = f.genre;
  $("#f-year").value = f.year;
  $("#f-system").value = f.system;

  // Build active removable filter chips
  const chips = [];
  if (mode === "releases" && f.rkinds.size) {
    for (const rk of f.rkinds) {
      chips.push({ label: FACET_CHIP_LABELS.rkind[rk] || rk, clear: () => { f.rkinds.delete(rk); } });
    }
  }
  if (f.award) chips.push({ label: FACET_CHIP_LABELS.award[f.award] || f.award, clear: () => { f.award = ""; } });
  if (f.series) {
    const srName = SERIES_SHORT_MAP.get(f.series)?.short || f.series;
    chips.push({ label: `奖项系列: ${srName}`, clear: () => { f.series = ""; } });
  }
  if (f.dom) {
    chips.push({ label: FACET_CHIP_LABELS.dom[f.dom] || f.dom, clear: () => { f.dom = ""; } });
  }
  for (const qv of f.quals) {
    chips.push({ label: FACET_CHIP_LABELS.qual[qv] || qv, clear: () => { f.quals.delete(qv); } });
  }
  if (f.genre) chips.push({ label: `类型：${f.genre}`, clear: () => { f.genre = ""; } });
  if (f.year) {
    const yrDisp = f.year === "decade:classic"
      ? "1980 年代及更早"
      : f.year.startsWith("decade:")
        ? `${f.year.slice(7).replace(/s$/, "")} 年代`
        : `${f.year} 年`;
    chips.push({ label: `年份：${yrDisp}`, clear: () => { f.year = ""; } });
  }
  if (mode === "works" && f.incVn) chips.push({ label: "显示更多视觉小说", clear: () => { f.incVn = false; } });
  if (f.store) {
    const stName = STORE_CHIP_LABELS[f.store] || CATALOG.stores[f.store] || f.store;
    chips.push({ label: `渠道：${stName}`, clear: () => { f.store = ""; } });
  }
  if (f.prod) chips.push({ label: FACET_CHIP_LABELS.prod[f.prod] || f.prod, clear: () => { f.prod = ""; } });
  if (f.avail) {
    const availMap = {
      live: `${regName}在售`, locked: `${regName}未上架`, any_live: "任一地区在售",
      only_here: `仅${regName}在售`, upcoming: "即将发售", delisted: "已下架", noprice: "无单独售价",
    };
    chips.push({ label: availMap[f.avail] || f.avail, clear: () => { f.avail = ""; } });
  }
  if (f.deal) chips.push({ label: `${regName} · ${FACET_CHIP_LABELS.deal[f.deal] || f.deal}`, clear: () => { f.deal = ""; } });
  if (f.own) chips.push({ label: FACET_CHIP_LABELS.own[f.own] || f.own, clear: () => { f.own = ""; } });
  if (f.system) chips.push({ label: `系统：${f.system === "__deck" ? "Steam Deck" : f.system}`, clear: () => { f.system = ""; } });

  const badgeEl = $("#facet-badge-count");
  badgeEl.hidden = chips.length === 0;
  badgeEl.textContent = String(chips.length);
  $("#btn-toggle-facets").classList.toggle("has-active", chips.length > 0);
  $("#btn-toggle-facets").setAttribute("aria-expanded", String(facetDrawerOpen));
  $("#facet-drawer").hidden = !facetDrawerOpen;

  const chipsBar = $("#active-chips-bar");
  if (!chips.length && !f.q.trim()) {
    chipsBar.hidden = true;
    chipsBar.innerHTML = "";
  } else {
    chipsBar.hidden = false;
    chipsBar.innerHTML = `<span style="color:#64748b">当前条件：</span>` +
      (f.q.trim() ? `<button type="button" class="active-chip" data-chip-idx="q">关键词: ${esc(f.q.trim())} ×</button>` : "") +
      chips.map((c, idx) => `<button type="button" class="active-chip" data-chip-idx="${idx}">${esc(c.label)} ×</button>`).join("") +
      `<button type="button" class="active-chip-clear" data-chip-idx="all">清空全部</button>`;
    chipsBar.onclick = e => {
      const btn = e.target.closest("[data-chip-idx]");
      if (!btn) return;
      const k = btn.dataset.chipIdx;
      if (k === "all") {
        navigate(objMode, activeRegion !== "cn" ? new URLSearchParams(`reg=${activeRegion}`) : new URLSearchParams(), false);
        return;
      }
      if (k === "q") f.q = "";
      else chips[Number(k)]?.clear();
      pushFacetState();
    };
  }
}

function pushFacetState() {
  if (!ACTIVE_FACETS) return;
  navigate(objMode, facetsToParams(ACTIVE_FACETS, objMode), true);
}

async function renderUnifiedBrowser(viewName, params, seq = ROUTE_SEQ) {
  const { mode, f } = parseFacetsFromParams(viewName, params);
  objMode = mode;
  ACTIVE_FACETS = f;
  syncFacetControlsUI(f, mode);

  const tokens = normSearch(f.q).split(/\s+/).filter(Boolean);

  if (mode === "releases") {
    if (!RELEASES) {
      $("#cat-count").textContent = "正在加载版本与商品…";
      await ensureReleasesLoaded();
      if (seq !== ROUTE_SEQ) return;
    }
    if (!BUNDLES_LOADED) {
      await ensureSteamBundlesLoaded();
      if (seq !== ROUTE_SEQ) return;
    }
    const ownMode = f.own || "";
    const filterReleasePool = (poolList) => poolList.filter(rel => {
      // 1. Disjoint 5-basis content role filter (empty = 不限)
      if (f.rkinds.size > 0 && !f.rkinds.has(rel.kind)) return false;

      // 2. Store, Store Packaging (prod), Region Availability & Deal
      if (f.store === "no_steam") {
        if (rel.store === "steam") return false;
      } else if (f.store && f.store !== "steam") {
        if (CATALOG.stores[f.store]) {
          if (rel.store !== f.store) return false;
        } else if (ACQ_STORE_BITS[f.store]) {
          if (rel.store === "steam" || !rel.allWorks.some(w => (w.acqMask & ACQ_STORE_BITS[f.store]) !== 0)) return false;
        }
      } else if (f.store === "steam" && rel.store !== "steam") {
        return false;
      }
      if (f.prod) {
        const isDlcPkg = Boolean((rel.prodFlags & 1) || rel.kind.startsWith("dlc"));
        const isMusicPkg = Boolean((rel.prodFlags & 2) || rel.kind === "soundtrack");
        const isCompPkg = Boolean(rel.prodFlags & 4);
        if (f.prod === "dlc" && !(rel.store === "steam" && isDlcPkg)) return false;
        if (f.prod === "game" && (isDlcPkg || isMusicPkg)) return false;
        if (f.prod === "comp" && !isCompPkg) return false;
      }
      if (f.avail || f.deal) {
        if (rel.store !== "steam") return false;
        const inf = getSteamRegionInfo(rel.extId, activeRegion, rel.saleCode);
        if (!matchesSteamAvailAndDeal(inf, f.avail, f.deal)) return false;
      }

      // 3. Ownership & Sharing
      if (ownMode === "owned" && rel.ownSt !== "owned") return false;
      if (ownMode === "unowned" && rel.ownSt === "owned") return false;
      if (ownMode === "borrowed" && rel.ownSt !== "borrowed_family") return false;
      if (ownMode === "share_any" && (rel.ownSt !== "owned" || rel.shareMode === "none")) return false;
      if (ownMode === "steam_family" && (rel.ownSt !== "owned" || rel.shareMode !== "steam_family")) return false;
      if (ownMode === "switch_card" && (rel.ownSt !== "owned" || rel.shareMode !== "switch_virtual_card")) return false;
      if (ownMode === "gog_drm_free" && (rel.ownSt !== "owned" || rel.shareMode !== "gog_drm_free")) return false;

      // 4. System & Handheld
      if (f.system === "__deck" && rel.deck !== "verified" && rel.deck !== "playable") return false;
      if (f.system && f.system !== "__deck" && !rel.systems.includes(f.system)) return false;

      // 5. Pullback of Work predicates along π(rel): matches if ANY linked Work satisfies Work predicates!
      const hasWorkFilter = Boolean(f.award || f.series || f.dom || f.quals.size || f.genre);
      if (hasWorkFilter) {
        if (!rel.allWorks.length || !rel.allWorks.some(w => matchesSingleWorkPreds(w, { ...f, year: "" }))) return false;
      }
      if (f.year && !matchesYearFilter(rel.year, f.year)) return false;
      if (tokens.length && !tokens.every(t => rel.search.includes(t))) return false;
      return true;
    });

    const paintReleases = (filteredRel) => {
      const sortedRel = sortReleases(filteredRel, f.sort);
      const pg = paginateList(sortedRel, params.get("page"), currentLayout === "grid" ? 36 : 50);
      $("#cat-count").innerHTML = `共 <strong>${fmtNum(pg.total)}</strong> 项版本与商品`;
      $("#cat-results").innerHTML = pg.slice.length
        ? (currentLayout === "grid"
          ? `<div class="cards-grid">${pg.slice.map(renderReleaseCard).join("")}</div>`
          : renderReleaseTable(pg.slice))
        : `<div class="empty-state">没有找到符合条件的版本或商品。</div>`;
      renderPagination($("#cat-pagination"), pg.page, pg.totalPages, nextP => {
        const next = facetsToParams(f, "releases");
        next.set("page", String(nextP));
        navigate("releases", next, false);
      });
      const visSteamIds = pg.slice.filter(r => r.store === "steam" && r.extId).map(r => String(r.extId));
      const needsOffCorePrefetch = (!REGION_KEYS.includes(activeRegion) || f.rkinds.has("bundle")) && (f.deal || f.avail || f.sort === "price_asc" || f.sort === "price_desc" || f.sort === "disc_desc");
      if (needsOffCorePrefetch && visSteamIds.length < 36) {
        const preCands = RELEASES.filter(r => {
          if (r.store !== "steam" || !r.extId) return false;
          if (f.rkinds.size > 0 && !f.rkinds.has(r.kind)) return false;
          if (ownMode === "owned" && r.ownSt !== "owned") return false;
          if (ownMode === "unowned" && r.ownSt === "owned") return false;
          const hasWorkFilter = Boolean(f.award || f.series || f.dom || f.quals.size || f.genre);
          if (hasWorkFilter && (!r.allWorks.length || !r.allWorks.some(w => matchesSingleWorkPreds(w, { ...f, year: "" })))) return false;
          if (tokens.length && !tokens.every(t => r.search.includes(t))) return false;
          const k = String(r.extId).toLowerCase();
          return !REGION_KEYS.includes(activeRegion) ? !LIVE_EXTRA_REGIONS.has(`${k}:${activeRegion}`) : !LIVE?.steam?.[k];
        }).slice(0, 60).map(r => String(r.extId));
        for (const pid of preCands) {
          if (visSteamIds.length < 60 && !visSteamIds.includes(pid)) visSteamIds.push(pid);
        }
      }
      if (visSteamIds.length) {
        void fetchEdgeLiveItems(visSteamIds, false, false);
      }
    };

    // Instant 0ms synchronous render of core releases
    paintReleases(filterReleasePool(RELEASES));
    lastListHash = location.hash || "#releases";

    // Progressive expansion across full 285k+ Steam shards & live search
    if (f.q.trim() && f.store !== "no_steam" && (!f.store || f.store === "steam")) {
      void (async () => {
        const extraSteam = await searchFullSteamUniverse(f.q.trim());
        if (seq !== ROUTE_SEQ || !extraSteam.length) return;
        const matchedExtra = filterReleasePool(extraSteam);
        if (matchedExtra.length) {
          paintReleases([...filterReleasePool(RELEASES), ...matchedExtra]);
        }
      })();
    }
    return;
  }

  // Works Mode ("作品")
  if (f.incVn && !VN_LOADED) {
    $("#cat-count").textContent = "正在加载更多视觉小说…";
    await ensureVnLoaded();
    if (seq !== ROUTE_SEQ) return;
  }

  const isRelScoped = Boolean(f.store || f.prod || f.avail || f.deal || f.own || f.system);
  const matchedVersMap = new Map();
  const matchedSteamOffMap = new Map();
  const pool = f.incVn ? ALL_WORKS : MAINSTREAM_WORKS;

  const filteredWorks = pool.filter(w => {
    if (!matchesSingleWorkPreds(w, f)) return false;
    const relRes = matchWorkReleases(w, f, activeRegion);
    if (!relRes.ok) return false;
    if (isRelScoped) matchedVersMap.set(w.id, relRes.vers);
    if (relRes.steamOff) matchedSteamOffMap.set(w.id, relRes.steamOff);
    if (tokens.length && !tokens.every(t => w.search.includes(t))) return false;
    return true;
  });

  const getVers = w => matchedVersMap.has(w.id) ? matchedVersMap.get(w.id) : w.ownVers;
  const getSteamOff = w => matchedSteamOffMap.get(w.id) || pickBestSteamOfferFromList(w.stAll, activeRegion, f.sort);
  const showAcqOnCards = f.sort === "acq_desc" || f.sort === "acq_asc";
  const showOwnedPrice = Boolean(f.deal || f.avail || f.sort === "disc_desc" || f.sort === "price_asc" || f.sort === "price_desc");

  const sortedWorks = sortWorks(filteredWorks, f.sort, getVers, getSteamOff);
  const pg = paginateList(sortedWorks, params.get("page"), currentLayout === "grid" ? 36 : 50);
  $("#cat-count").innerHTML = `共 <strong>${fmtNum(pg.total)}</strong> 部作品`;
  $("#cat-results").innerHTML = pg.slice.length
    ? (currentLayout === "grid"
      ? `<div class="cards-grid">${pg.slice.map(w => renderGameCard(w, matchedVersMap.has(w.id) ? matchedVersMap.get(w.id) : null, showAcqOnCards, showOwnedPrice, getSteamOff(w))).join("")}</div>`
      : renderGameTable(pg.slice, getVers, getSteamOff))
    : `<div class="empty-state">没有找到符合条件的作品。</div>`;

  renderPagination($("#cat-pagination"), pg.page, pg.totalPages, nextP => {
    const next = facetsToParams(f, "works");
    next.set("page", String(nextP));
    navigate("works", next, false);
  });
  lastListHash = location.hash || "#works";
  const visWorkSteamIds = pg.slice.map(w => getSteamOff(w)?.[0]).filter(Boolean).map(String);
  if (!REGION_KEYS.includes(activeRegion) && (f.deal || f.avail || f.sort === "price_asc" || f.sort === "price_desc" || f.sort === "disc_desc") && visWorkSteamIds.length < 36) {
    const looseF = { ...f, deal: "", avail: "" };
    for (const w of pool) {
      if (visWorkSteamIds.length >= 60) break;
      if (!w.stAll.length || !matchesSingleWorkPreds(w, looseF)) continue;
      if (tokens.length && !tokens.every(t => w.search.includes(t))) continue;
      const relLoose = matchWorkReleases(w, looseF, activeRegion);
      if (!relLoose.ok) continue;
      const sOff = relLoose.steamOff || w.stAll[0];
      const sKey = String(sOff?.[0] || "");
      if (sKey && !LIVE_EXTRA_REGIONS.has(`${sKey}:${activeRegion}`) && !visWorkSteamIds.includes(sKey)) {
        visWorkSteamIds.push(sKey);
      }
    }
  }
  if (visWorkSteamIds.length) {
    void fetchEdgeLiveItems(visWorkSteamIds, false, false);
  }

  const hasStrictWorkOnlyPred = Boolean(f.award || f.series || f.dom || f.quals.size || f.genre || f.store === "no_steam" || (f.system && !["Windows", "macOS", "Linux", "__deck"].includes(f.system)));
  if (f.q.trim() && !hasStrictWorkOnlyPred && (!f.store || f.store === "steam")) {
    void (async () => {
      const rawExtra = await searchFullSteamUniverse(f.q.trim());
      if (seq !== ROUTE_SEQ) return;
      const extraSteamRels = rawExtra
        .filter(rel => {
          if (f.own === "owned" && rel.ownSt !== "owned") return false;
          if (f.own === "unowned" && rel.ownSt === "owned") return false;
          if (f.avail || f.deal) {
            const inf = getSteamRegionInfo(rel.extId, activeRegion, rel.saleCode);
            if (!matchesSteamAvailAndDeal(inf, f.avail, f.deal)) return false;
          }
          return true;
        })
        .slice(0, 18);
      if (!extraSteamRels.length || seq !== ROUTE_SEQ) return;
      const extraHtml = `<section class="steam-universe-section">
        <div class="steam-universe-head">
          <h3>更多 Steam 商品 (${extraSteamRels.length} 项)</h3>
        </div>
        <div class="cards-grid">${extraSteamRels.map(renderReleaseCard).join("")}</div>
      </section>`;
      const container = $("#cat-results");
      if (!pg.slice.length) {
        container.innerHTML = extraHtml;
      } else {
        container.querySelector(".steam-universe-section")?.remove();
        container.insertAdjacentHTML("beforeend", extraHtml);
      }
    })();
  }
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
            <small>${sr.orig && sr.orig !== sr.name ? `${esc(sr.orig)} · ` : ""}${esc(sr.organizer)}</small>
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
  $("#aw-domain").innerHTML = `<option value="">全部类别</option>` +
    `<optgroup label="按奖项大类">` +
    Object.entries(AWARDS.domains).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("") +
    `</optgroup><optgroup label="按细分方向与题材">` +
    SPEC_TAG_DEFS.map(([k, v]) => `<option value="tag:${k}">${esc(v)}</option>`).join("") +
    `</optgroup>`;
}

function renderAwardsView(params) {
  const isPools = params.get("mode") === "pools" || Boolean(params.get("pool"));
  const hasQuery = ["series", "edition", "year", "domain", "sector", "q", "result", "store", "own_state", "mac"].some(k => params.get(k));
  awardMode = isPools ? "pools" : (params.get("mode") === "explorer" || hasQuery ? "explorer" : "overview");
  $$("[data-award-mode]").forEach(b => b.classList.toggle("active", b.dataset.awardMode === awardMode));
  $("#awards-overview").hidden = awardMode !== "overview";
  $("#awards-explorer").hidden = awardMode !== "explorer";
  $("#awards-pools").hidden = awardMode !== "pools";
  lastListHash = location.hash || "#awards";
  if (awardMode === "overview") return;
  if (awardMode === "pools") {
    renderPoolsView(params);
    return;
  }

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
    if (domain) {
      if (domain.startsWith("tag:")) {
        const ti = SPEC_TAG_INDEX[domain.slice(4)];
        if (ti == null || ((r[13] ?? 0) & (1 << ti)) === 0) return false;
      } else if (r[3] !== domain) {
        return false;
      }
    }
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

  const subParams = new URLSearchParams();
  if (store) subParams.set("store", store);
  if (ownRaw === "owned_mac") { subParams.set("own", "owned"); subParams.set("system", "macOS"); }
  else if (ownRaw === "unowned_mac") { subParams.set("own", "unowned"); subParams.set("system", "macOS"); }
  else if (ownRaw === "shareable") subParams.set("own", "share_any");
  else if (ownRaw) subParams.set("own", ownRaw);
  const { f: awRelFacets } = parseFacetsFromParams("works", subParams);

  const finalMatches = baseMatches.filter(r => {
    if (activeCat && r[1] !== activeCat) return false;
    const res = r[8];
    if (resultF === "win_only" && !["winner", "inductee"].includes(res)) return false;
    if (resultF === "top3" && !["winner", "inductee", "runner_up", "third_place"].includes(res)) return false;
    if (resultF === "finalist" && res !== "finalist") return false;
    if (resultF === "mention" && !["honorable_mention", "jury_selection"].includes(res)) return false;

    const w = r[5] ? WORK_BY_ID.get(r[5]) : null;
    if (needWorkCheck) {
      if (!w || !matchWorkReleases(w, awRelFacets, activeRegion).ok) return false;
    }
    if (tokens.length) {
      const hay = normSearch([r[1], r[2], r[6], r[7], w?.title, w?.subtitle].filter(Boolean).join(" "));
      if (!tokens.every(t => hay.includes(t))) return false;
    }
    return true;
  });

  const banner = $("#aw-edition-banner");
  const activeEdObj = activeEditionId ? EDITION_BY_ID.get(activeEditionId)?.ed : null;
  if (activeSeries && activeEdObj) {
    const sr = SERIES_BY_ID.get(activeSeries);
    const [, , yr, edLbl, hname, cdate, , comp, cnote, url] = activeEdObj;
    const compLabel = {
      complete: "名单完整",
      winners_complete: "获奖名单完整",
      partial: "收录部分奖项",
      upcoming: "已公布入围 · 待颁奖",
    }[comp] || comp;
    const headingTitle = activeSeries === "ludum-dare" ? `${edLbl} (${yr}) · ${sr.name}` : `${edLbl} ${sr.name}`;
    const edWorks = [...new Set(finalMatches.map(r => r[5]).filter(Boolean))].map(wid => WORK_BY_ID.get(wid)).filter(Boolean);
    const edOwnedCnt = edWorks.filter(w => w.ownVers.length > 0).length;
    const edSteamCnt = edWorks.filter(w => w.stAll.length > 0).length;
    const edNonSteamLiveCnt = edWorks.filter(w => !w.stAll.length && (w.acqMask & (1 | 2 | 4 | 8 | 16 | 32 | 64 | 128 | 256 | 4096))).length;
    const edAcqStat = edWorks.length
      ? [
          `共 ${edWorks.length} 部作品`,
          edOwnedCnt ? `已拥有 ${edOwnedCnt} 部` : "",
          `Steam 收录 ${edSteamCnt} 部`,
          edNonSteamLiveCnt ? `其他平台或渠道 ${edNonSteamLiveCnt} 部` : "",
        ].filter(Boolean).join(" · ")
      : "";
    const isWikiRef = Boolean(url && url.includes("wikipedia.org"));
    const srcBtnLbl = isWikiRef ? "查看参考来源 ↗" : "查看来源页面 ↗";
    banner.hidden = false;
    banner.innerHTML = `<div>
      <h2>${esc(headingTitle)} ${hname && hname !== sr.name ? `<small style="font-weight:450;color:#475569">(${esc(hname)})</small>` : ""}</h2>
      <p>${[cdate ? `时间：${cdate}` : "", edAcqStat, cnote].filter(Boolean).map(esc).join(" · ")}</p>
    </div>
    <div style="display:flex;gap:8px;align-items:center">
      <span class="badge badge-subtle">${esc(compLabel)}</span>
      ${url ? `<a class="btn-ghost" style="display:inline-flex;align-items:center" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${srcBtnLbl}</a>` : ""}
    </div>`;
  } else {
    banner.hidden = true;
  }

  const distinctGames = new Set(finalMatches.map(r => r[5]).filter(w => w && WORK_BY_ID.has(w))).size;
  $("#aw-count").innerHTML = `<strong>${fmtNum(finalMatches.length)}</strong> 条记录` +
    (distinctGames ? `（<strong>${fmtNum(distinctGames)}</strong> 部游戏）` : "");

  if (activeEdObj && activeEdObj[10] === 0 && activeEdObj[8]) {
    $("#aw-pagination").innerHTML = "";
    $("#aw-results").innerHTML = `<div class="empty-state">${esc(activeEdObj[8])}，可点击右上角来源链接查看详情。</div>`;
    return;
  }

  if (activeSeries && activeEditionId && finalMatches.length > 0 && finalMatches.length <= 360) {
    $("#aw-pagination").innerHTML = "";
    $("#aw-results").innerHTML = renderCeremonyBallot(finalMatches, activeSeries, activeEdObj?.[9] || "");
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

function formatAwardScore(rawScore) {
  if (rawScore == null) return "";
  const s = String(rawScore).trim().replace(/％/g, "%");
  if (!s || s === "NaN") return "";
  const mPt = s.match(/^([+-]?\d+(?:\.\d+)?)\s*(?:点|pts?|points?)$/i);
  if (mPt) return `${mPt[1]} 分`;
  if (/^[+-]?\d+(?:\.\d+)?$/.test(s)) return `${s} 分`;
  return s;
}

function renderCeremonyBallot(records, activeSeries = "", editionUrl = "") {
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

  let totalCatCards = 0;
  for (const m of byGroup.values()) totalCatCards += m.size;
  const curlFreq = new Map();
  for (const r of records) {
    if (r[12]) curlFreq.set(r[12], (curlFreq.get(r[12]) ?? 0) + 1);
  }

  const buildCardHtml = (catZh, { orig, dom, items }) => {
    const allWinsShowcase = items.length >= 6 && items.every(r => r[8] === "winner" || r[8] === "inductee" || r[8] === "jury_selection");
    const lis = items.map(r => {
      const [, , , , tkind, wid, disp, roleNote, res, place, tied, score, curl] = r;
      const isWin = res === "winner" || res === "inductee";
      const w = wid ? WORK_BY_ID.get(wid) : null;
      const isGameWork = Boolean(w);
      const thumbUrl = w?.cov ? coverUrl(w.cov, "card") : null;
      const mono = esc(monogramText(w?.title || disp));
      const thumbHtml = isGameWork
        ? (thumbUrl
            ? `<img class="nominee-thumb" src="${esc(thumbUrl)}" data-mono="${mono}" alt="" loading="lazy" referrerpolicy="no-referrer">`
            : `<span class="nominee-thumb">${mono}</span>`)
        : "";
      const ownPill = w ? ballotOwnedPillHtml(w) : "";
      let stLink = "";
      if (w) {
        if (w.stAll.length > 0 || !w.ownVers.length || w.acq?.[2] || w.acq?.[3]) {
          stLink = workAcquisitionHtml(w, true);
        }
      }
      const rankText = place
        ? `${isWin ? "🏆 " : ""}第 ${place} 名${tied ? " (并列)" : ""}`
        : `${isWin ? "🏆 " : ""}${RESULT_LABELS[res] || res}`;
      const badgeCls = resultBadgeClass(res, place);
      const titleHtml = (wid && isGameWork)
        ? `<a href="#work?id=${encodeURIComponent(wid)}"><strong>${esc(w?.title || disp)}</strong></a>`
        : `<strong>${esc(disp)}</strong>`;
      const subLine = roleNote || (w?.dev && tkind === "work" ? w.dev : "");
      const showItemSource = Boolean(curl && curl !== editionUrl && (curlFreq.get(curl) ?? 0) < 4);
      const scoreStr = formatAwardScore(score);
      return `<li class="nominee-item${isWin && !allWinsShowcase ? " is-winner" : ""}">
        <div class="nominee-left">
          ${thumbHtml ? ((wid && isGameWork) ? `<a href="#work?id=${encodeURIComponent(wid)}" tabindex="-1">${thumbHtml}</a>` : thumbHtml) : ""}
          <div style="min-width:0">
            ${titleHtml}
            ${subLine ? `<div class="nominee-dev">${esc(subLine)}</div>` : ""}
            ${(ownPill || stLink) ? `<div style="margin-top:3px;display:flex;gap:4px;flex-wrap:wrap">${ownPill}${stLink}</div>` : ""}
          </div>
        </div>
        <div style="text-align:right;flex-shrink:0">
          <span class="badge ${badgeCls}">${esc(rankText)}</span>
          ${scoreStr ? `<div class="nominee-score">${esc(scoreStr)}</div>` : ""}
          ${showItemSource ? `<div style="margin-top:2px;font-size:0.72rem"><a href="${esc(curl)}" target="_blank" rel="noopener noreferrer">来源 ↗</a></div>` : ""}
        </div>
      </li>`;
    }).join("");
    const cardHeading = isLd && catZh.includes(" · ") ? catZh.split(" · ").slice(1).join(" · ") : catZh;
    const showOrig = orig && orig.toLowerCase() !== cardHeading.toLowerCase() && orig !== "未注明类别";
    return `<div class="category-card${dom === "goty_grand" && !allWinsShowcase ? " is-grand" : ""}">
      <h4>${esc(cardHeading)}${showOrig ? `<small>${esc(orig)}</small>` : ""}</h4>
      <ul class="nominee-list">${lis}</ul>
    </div>`;
  };

  // Compact ceremonies (<= 14 categories, e.g. IGF, GDCA, Hugo, IndiePlay, BitSummit): unified multi-column grid without 1-card empty rows!
  if (!isLd && totalCatCards <= 14) {
    const orderedEntries = [];
    for (const grp of groupOrder) {
      if (!byGroup.has(grp)) continue;
      for (const entry of byGroup.get(grp).entries()) orderedEntries.push(entry);
    }
    orderedEntries.sort((a, b) => {
      const aGrand = a[1].dom === "goty_grand" && a[0] !== "主竞赛入围作品" ? 0 : (a[0] === "主竞赛入围作品" ? 1 : 2);
      const bGrand = b[1].dom === "goty_grand" && b[0] !== "主竞赛入围作品" ? 0 : (b[0] === "主竞赛入围作品" ? 1 : 2);
      if (aGrand !== bGrand) return aGrand - bGrand;
      const aShowcase = a[1].items.length >= 8 ? 1 : 0;
      const bShowcase = b[1].items.length >= 8 ? 1 : 0;
      return aShowcase - bShowcase;
    });
    return `<div class="ballot-grid">${orderedEntries.map(([k, v]) => buildCardHtml(k, v)).join("")}</div>`;
  }

  return groupOrder.filter(g => byGroup.has(g)).map(grp => {
    const catsMap = byGroup.get(grp);
    const groupTitle = isLd ? (ldTrackNames[grp] || grp) : AWARDS.domains[grp];
    const cards = [...catsMap.entries()].map(([catZh, obj]) => buildCardHtml(catZh, obj)).join("");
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
    const ownPill = w ? ballotOwnedPillHtml(w) : "";
    const stLink = w ? workAcquisitionHtml(w, false, true) : "";
    const isWin = res === "winner" || res === "inductee";
    const rankText = place
      ? `${isWin ? "🏆 " : ""}第 ${place} 名${tied ? " (并列)" : ""}`
      : `${isWin ? "🏆 " : ""}${RESULT_LABELS[res] || res}`;
    const edDisp = sid === "ludum-dare" ? `${edLbl} (${yr})` : `${edLbl} · ${sr?.short || sid}`;
    const subLine = roleNote || w?.dev || "";
    const scoreStr = formatAwardScore(score);
    return `<tr>
      <td><a href="#awards?mode=explorer&series=${encodeURIComponent(sid)}&edition=${encodeURIComponent(eid)}"><strong>${esc(edDisp)}</strong></a></td>
      <td>
        ${(wid && w) ? `<a href="#work?id=${encodeURIComponent(wid)}"><strong>${esc(w.title || disp)}</strong></a>` : `<strong>${esc(disp)}</strong>`}
        ${subLine ? `<div style="font-size:0.76rem;color:#64748b">${esc(subLine)}</div>` : ""}
      </td>
      <td>
        <div>${esc(catZh)}</div>
        <small style="color:#64748b">${esc(AWARDS.domains[dom] || "")}${catOrig && catOrig !== "未注明类别" ? ` · ${esc(catOrig)}` : ""}</small>
      </td>
      <td>
        <span class="badge ${resultBadgeClass(res, place)}">${esc(rankText)}</span>
        ${scoreStr ? `<div class="nominee-score">${esc(scoreStr)}</div>` : ""}
      </td>
      <td>
        <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center">
          ${ownPill}
          ${stLink || (!w ? `<span style="color:#94a3b8;font-size:0.79rem">—</span>` : "")}
        </div>
      </td>
      <td>${curl ? `<a href="${esc(curl)}" target="_blank" rel="noopener noreferrer">来源 ↗</a>` : "—"}</td>
    </tr>`;
  }).join("");
  return `<div class="data-table-wrap"><table class="data-table">
    <thead><tr><th>年份或届次</th><th>作品或参评者</th><th>奖项与类别</th><th>结果</th><th>收藏与商店价格</th><th>来源</th></tr></thead>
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

let POOL_SERIES_BY_ID = new Map();

function initPoolsUI() {
  if (!POOLS) return;
  POOL_SERIES_BY_ID = new Map(POOLS.series.map((ps, idx) => [ps.id, { ...ps, idx }]));
  const kindGroups = [
    ["submission_pool", "比赛历届报名名单"],
    ["curated_showcase", "独立游戏展与线上展映"],
    ["canonical_poll", "编辑推荐与读者历届票选"],
    ["designer_lineage", "开发者访谈、案例与玩家模组"],
  ];
  $("#pl-pool").innerHTML = `<option value="">全部 ${POOLS.series.length} 份名单 (${fmtNum(POOLS.items.length)} 条)</option>` +
    kindGroups.map(([gk, glbl]) => {
      const grp = POOLS.series.filter(ps => ps.kind === gk);
      if (!grp.length) return "";
      return `<optgroup label="${esc(glbl)}">` +
        grp.map(ps => `<option value="${esc(ps.id)}">${esc(ps.name)} (${fmtNum(ps.count)})</option>`).join("") +
        `</optgroup>`;
    }).join("");
}

function renderPoolsView(params) {
  if (!POOLS) return;
  const form = $("#pool-form");
  const poolId = params.get("pool") ?? "";
  const yrParam = params.get("year") ? Number(params.get("year")) : null;
  const outcome = params.get("outcome") ?? "";
  const store = params.get("store") ?? "";
  const ownRaw = params.get("own_state") ?? "";
  const q = params.get("q") ?? "";

  form.elements.pool.value = POOL_SERIES_BY_ID.has(poolId) ? poolId : "";
  const activePoolId = form.elements.pool.value;
  const activePoolMeta = activePoolId ? POOL_SERIES_BY_ID.get(activePoolId) : null;
  form.elements.outcome.value = outcome;
  form.elements.store.value = store;
  form.elements.own_state.value = ownRaw;
  form.elements.q.value = q;

  const availYears = [...new Set(
    POOLS.items
      .filter(it => !activePoolMeta || it[0] === activePoolMeta.idx)
      .map(it => it[1])
      .filter(Boolean)
  )].sort((a, b) => b - a);
  const yrSel = $("#pl-year");
  yrSel.innerHTML = `<option value="">全部年份${availYears.length ? ` (${availYears.length})` : ""}</option>` +
    availYears.map(y => `<option value="${y}">${y} 年</option>`).join("");
  yrSel.value = (yrParam && availYears.includes(yrParam)) ? String(yrParam) : "";
  const activeYr = yrSel.value ? Number(yrSel.value) : null;

  const isAnnualPool = Boolean(activePoolId && ["igf-entrants", "js13k-entrants", "wodicon-entrants", "ifdb-top50", "bitsummit-selection", "tgs-indie-house"].includes(activePoolId));
  const stripEl = $("#pl-year-strip");
  if (activePoolMeta && availYears.length > 1) {
    const makeYrHref = y => {
      const p = new URLSearchParams(params);
      p.set("mode", "pools");
      p.set("pool", activePoolId);
      p.delete("page");
      if (y) p.set("year", String(y));
      else p.delete("year");
      return `#awards?${p.toString()}`;
    };
    stripEl.hidden = false;
    stripEl.innerHTML = `<span class="edition-strip-label">${isAnnualPool ? "年份" : "发行年"}</span>` +
      `<a class="edition-pill${!activeYr ? " active" : ""}" href="${esc(makeYrHref(null))}">全部</a>` +
      availYears.map(y => `<a class="edition-pill${y === activeYr ? " active" : ""}" href="${esc(makeYrHref(y))}">${y}</a>`).join("");
  } else {
    stripEl.hidden = true;
  }

  const bannerEl = $("#pl-banner");
  if (activePoolMeta) {
    bannerEl.hidden = false;
    bannerEl.innerHTML = `<div>
      <h2>${activeYr ? `${activeYr} · ` : ""}${esc(activePoolMeta.name)}</h2>
      <p>${esc(activePoolMeta.organizer)} · ${esc(activePoolMeta.desc || "")}</p>
    </div>
    <div style="display:flex;gap:8px;align-items:center;flex-shrink:0">
      <span class="badge badge-subtle">共 ${fmtNum(activePoolMeta.count)} 条记录 · 已关联作品页 ${fmtNum(activePoolMeta.linked)} 条</span>
      ${activePoolMeta.url ? `<a class="btn-ghost" style="display:inline-flex;align-items:center" href="${esc(activePoolMeta.url)}" target="_blank" rel="noopener noreferrer">查看来源 ↗</a>` : ""}
    </div>`;
  } else {
    bannerEl.hidden = true;
  }

  const hasAnyFilter = Boolean(activePoolId || activeYr || outcome || store || ownRaw || q.trim());
  $("#pl-reset").hidden = !hasAnyFilter;

  // Overview grid when no specific pool or filter is active
  if (!hasAnyFilter) {
    $("#pl-count").innerHTML = `共 <strong>${POOLS.series.length}</strong> 份名单 · <strong>${fmtNum(POOLS.items.length)}</strong> 条记录`;
    $("#pl-pagination").innerHTML = "";
    const kindLabels = {
      submission_pool: "比赛历届报名名单",
      curated_showcase: "独立游戏展与线上展映",
      canonical_poll: "编辑推荐与读者历届票选",
      designer_lineage: "开发者访谈、案例与玩家自制战役",
    };
    const blocksHtml = Object.entries(kindLabels).map(([gk, gtitle]) => {
      const list = POOLS.series.filter(ps => ps.kind === gk);
      if (!list.length) return "";
      const cards = list.map(ps => `<article class="series-card">
        <div class="series-card-head">
          <div>
            <h3><a href="#awards?mode=pools&pool=${encodeURIComponent(ps.id)}">${esc(ps.name)}</a></h3>
            <small>${esc(ps.organizer)}</small>
          </div>
          <div style="text-align:right">
            <span class="badge badge-gold">${fmtNum(ps.count)} 条</span>
            <span class="badge badge-subtle">已关联作品页 ${fmtNum(ps.linked)} 条</span>
          </div>
        </div>
        <p class="series-desc">${esc(ps.desc || "")}</p>
      </article>`).join("");
      return `<section class="sector-block">
        <div class="sector-heading"><h2>${esc(gtitle)}</h2><span style="font-size:0.82rem;color:#64748b">${list.length} 份名单</span></div>
        <div class="sector-grid">${cards}</div>
      </section>`;
    }).join("");
    $("#pl-results").innerHTML = blocksHtml;
    return;
  }

  const needWorkCheck = Boolean(store || ownRaw);
  const subParams = new URLSearchParams();
  if (store) subParams.set("store", store);
  if (ownRaw === "shareable") subParams.set("own", "share_any");
  else if (ownRaw) subParams.set("own", ownRaw);
  const { f: plRelFacets } = parseFacetsFromParams("works", subParams);
  const tokens = normSearch(q).split(/\s+/).filter(Boolean);

  const matches = POOLS.items.filter(it => {
    const [pIdx, yr, trk, , title, creator, wid, note, , outCode] = it;
    if (activePoolMeta && pIdx !== activePoolMeta.idx) return false;
    if (activeYr && yr !== activeYr) return false;
    const oc = outCode ?? (wid ? 1 : 0);
    if (outcome === "snubbed_linked" && oc !== 1) return false;
    if (outcome === "placed" && oc !== 2) return false;
    if (outcome === "linked_any" && !wid) return false;
    if (outcome === "prototype_only" && Boolean(wid)) return false;

    const w = wid ? WORK_BY_ID.get(wid) : null;
    if (needWorkCheck) {
      if (store === "no_steam" && !w) {
        if (ownRaw) return false;
      } else if (!w || !matchWorkReleases(w, plRelFacets, activeRegion).ok) {
        return false;
      }
    }
    if (tokens.length) {
      const hay = normSearch([title, creator, trk, note, w?.title, w?.subtitle].filter(Boolean).join(" "));
      if (!tokens.every(t => hay.includes(t))) return false;
    }
    return true;
  });

  const linkedSet = new Set(matches.map(it => it[6]).filter(Boolean));
  $("#pl-count").innerHTML = `<strong>${fmtNum(matches.length)}</strong> 条记录` +
    (linkedSet.size ? `（其中 <strong>${fmtNum(linkedSet.size)}</strong> 部已有作品页）` : "");

  const alnumCompare = s => normSearch(s).replace(/[^\p{L}\p{N}]+/gu, "");
  const pg = paginateList(matches, params.get("page"), 50);
  const rowsHtml = pg.slice.map(it => {
    const [pIdx, yr, trk, rk, title, creator, wid, note, url, outCode, pCov] = it;
    const ps = POOLS.series[pIdx];
    const w = wid ? WORK_BY_ID.get(wid) : null;
    const effPoolCov = w?.cov || pCov || null;
    const poolThumb = coverUrl(effPoolCov, "card");
    const poolFb = fallbackCoverUrl(effPoolCov, "card");
    const ownPill = w ? ballotOwnedPillHtml(w) : "";
    const stLink = w ? workAcquisitionHtml(w, false, true) : "";
    const oc = outCode ?? (wid ? 1 : 0);
    const rankOrOutBadge = rk
      ? `<span class="badge ${rk <= 10 ? "badge-gold" : "badge-nom"}">第 ${rk} 名</span>`
      : oc === 2
        ? `<span class="badge badge-gold">${ps.id === "igf-entrants" ? "已获 IGF 奖项或提名" : "另有正式奖项"}</span>`
        : note === "当届主竞赛入围"
          ? `<span class="badge badge-gold">当届入围</span>`
          : `<span class="badge badge-subtle">${ps.id === "igf-entrants" ? "报名未入围" : ps.kind === "submission_pool" ? "参赛作品" : "入选名单"}</span>`;
    let unlinkedStoreHtml = `<span style="color:#94a3b8;font-size:0.79rem">暂无现售数字版</span>`;
    if (!w && url) {
      const lowU = url.toLowerCase();
      if (lowU.includes("itch.io")) {
        unlinkedStoreHtml = `<a class="badge badge-itch" href="${esc(url)}" target="_blank" rel="noopener noreferrer">itch.io ↗</a>`;
      } else if (lowU.includes("digipen.edu")) {
        unlinkedStoreHtml = `<a class="badge badge-web-free" href="${esc(url)}" target="_blank" rel="noopener noreferrer">DigiPen 免费版 ↗</a>`;
      } else if (lowU.includes("js13kgames.com")) {
        unlinkedStoreHtml = `<a class="badge badge-web-free" href="${esc(url)}" target="_blank" rel="noopener noreferrer">13KB 网页即玩 ↗</a>`;
      } else if (lowU.includes("silversecond.com")) {
        unlinkedStoreHtml = `<a class="badge badge-web-free" href="${esc(url)}" target="_blank" rel="noopener noreferrer">ウディコン参赛页 ↗</a>`;
      } else if (lowU.includes("ldjam.com") || lowU.includes("ldj.am")) {
        unlinkedStoreHtml = `<a class="badge badge-web-free" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Ludum Dare 页 ↗</a>`;
      }
    }
    const showDiffTitle = Boolean(wid && w?.title && alnumCompare(w.title) !== alnumCompare(title));
    const displayNote = note === "当届主竞赛入围" ? "" : note;
    const isPoolEventYr = ["igf-entrants", "js13k-entrants", "wodicon-entrants", "ifdb-top50", "bitsummit-selection", "tgs-indie-house"].includes(ps.id);
    const yrDispTxt = yr ? (isPoolEventYr ? ` ${yr}` : `（${yr} 年）`) : "";
    return `<tr>
      <td style="white-space:nowrap">
        <a href="#awards?mode=pools&pool=${encodeURIComponent(ps.id)}${yr ? `&year=${yr}` : ""}"><strong>${esc(ps.short)}${esc(yrDispTxt)}</strong></a>
        ${trk ? `<div style="font-size:0.75rem;color:#64748b">${esc(trk)}</div>` : ""}
      </td>
      <td>
        <div class="ver-row-cell">
          ${poolThumb ? `<img class="pool-row-thumb" src="${esc(poolThumb)}" data-fb="${esc(poolFb)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}
          <div>
            ${wid ? `<a href="#work?id=${encodeURIComponent(wid)}"><strong>${esc(w?.title || title)}</strong></a>` : `<strong>${esc(title)}</strong>`}
            ${showDiffTitle ? `<small style="color:#64748b;margin-left:4px">（参赛名：${esc(title)}）</small>` : ""}
            ${creator ? `<div style="font-size:0.76rem;color:#64748b">${esc(creator)}</div>` : ""}
          </div>
        </div>
      </td>
      <td>
        ${rankOrOutBadge}
        ${displayNote ? `<div style="font-size:0.76rem;color:#475569;margin-top:3px">${esc(displayNote)}</div>` : ""}
      </td>
      <td>
        <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center">
          ${ownPill}
          ${stLink || (!w ? unlinkedStoreHtml : "")}
        </div>
      </td>
      <td>${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">来源 ↗</a>` : "—"}</td>
    </tr>`;
  }).join("");

  $("#pl-results").innerHTML = pg.slice.length
    ? `<div class="data-table-wrap"><table class="data-table">
        <thead><tr><th>来源与年份</th><th>作品与开发团队</th><th>状态与说明</th><th>收藏与商店价格</th><th>来源</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table></div>`
    : `<div class="empty-state">没有找到符合条件的记录。</div>`;

  renderPagination($("#pl-pagination"), pg.page, pg.totalPages, nextP => {
    const next = new URLSearchParams(params);
    next.set("mode", "pools");
    next.set("page", String(nextP));
    navigate("awards", next, false);
  });
}

function syncPoolsFromForm(changedName) {
  const form = $("#pool-form");
  const next = new URLSearchParams();
  next.set("mode", "pools");
  for (const k of ["pool", "year", "outcome", "store", "own_state"]) {
    if (changedName === "pool" && k === "year") continue;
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
  $("#coll-store").innerHTML = `<option value="">全部平台</option>` +
    storeEntries.map(([st]) => `<option value="${st}">${esc(COLLECTION.stores[st] || st)} (${fmtNum(storeGameCounts.get(st) ?? 0)} 部作品)</option>`).join("");

  const sysSet = new Set();
  for (const w of MAINSTREAM_WORKS) {
    for (const v of w.ownVers) {
      for (const sys of v[1]) sysSet.add(sys);
    }
  }
  $("#coll-system").innerHTML = `<option value="">全部系统与掌机</option>` +
    `<option value="__deck">Steam Deck 已验证或可玩</option>` +
    [...sysSet].sort().map(sys => `<option value="${esc(sys)}">${esc(sys)}</option>`).join("");

  const sortedAcqYears = [...acqYears].sort((a, b) => Number(b) - Number(a));
  $("#coll-acq-year").innerHTML = `<option value="">全部记录</option>` +
    `<option value="dated">有入库日期</option>` +
    sortedAcqYears.map(y => `<option value="${y}">${y} 年入库</option>`).join("") +
    `<option value="older">2017 年及更早入库</option>` +
    `<option value="switch_order">Switch 购买顺序记录</option>`;

  $("#coll-store-cards").innerHTML = storeEntries.map(([st, offerCnt]) => {
    const gCnt = storeGameCounts.get(st) ?? 0;
    return `<button type="button" class="store-card" data-pick-store="${st}">
      <strong>${esc(COLLECTION.stores[st] || st)}</strong>
      <span>${fmtNum(gCnt)} 部作品</span>
      <small>共 ${fmtNum(offerCnt)} 项版本与附加内容</small>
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

function matchesCollHonor(w, honor) {
  if (!honor) return true;
  if (!w) return false;
  if (honor === "any_award") return w.noms > 0;
  if (honor === "winner") return w.wins > 0;
  return matchesSingleWorkPreds(w, { award: "", series: "", quals: new Set(["recognized_any"]), genre: "", year: "" });
}

function renderCollectionView(params) {
  const form = $("#coll-form");
  const kind = params.get("kind") ?? "";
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
      if (!matchesCollHonor(w, honor)) return false;
      if (tokens.length && !tokens.every(t => w.search.includes(t))) return false;
      matchedVersMap.set(w.id, mv);
      return true;
    });

    const getVers = w => matchedVersMap.get(w.id) ?? w.ownVers;
    const sorted = sortWorks(ownedPool, sort, getVers);
    const pg = paginateList(sorted, params.get("page"), 36);
    $("#coll-count").innerHTML = `共 <strong>${fmtNum(pg.total)}</strong> 部收藏作品`;
    $("#coll-results").innerHTML = pg.slice.length
      ? `<div class="cards-grid">${pg.slice.map(w => renderGameCard(w, matchedVersMap.get(w.id), true)).join("")}</div>`
      : `<div class="empty-state">收藏中没有同时满足当前条件的作品。</div>`;
    renderPagination($("#coll-pagination"), pg.page, pg.totalPages, nextP => {
      const next = new URLSearchParams(params);
      next.set("page", String(nextP));
      navigate("collection", next, false);
    });
    return;
  }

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
    if (honor && !matchesCollHonor(w, honor)) return false;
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
  $("#coll-count").innerHTML = `共 <strong>${fmtNum(pg.total)}</strong> 项已入库版本与附加内容`;
  const rowsHtml = pg.slice.map(o => {
    const [oStore, oKind, oName, oSec, oYear, oSys, oDeck, oStatus, oShare, oUrl, oCov, wid, oAcq, oOrd, oPrec, oEd, oRid] = o;
    const thumb = coverUrl(oCov, "card");
    const relHref = oRid ? `#release?id=${encodeURIComponent(oRid)}` : (wid ? `#work?id=${encodeURIComponent(wid)}` : "");
    const shareTag = oShare !== "none"
      ? `<span class="badge badge-share">★ ${esc(SHARE_LABELS[oShare] || oShare)}</span>`
      : oStatus === "borrowed_family" ? `<span class="badge badge-subtle">家庭共享借入</span>`
      : oStatus === "historical" ? `<span class="badge badge-subtle">历史记录</span>`
      : oKind === "demo" ? `<span class="badge badge-nom">仅有试玩版</span>`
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
            ${relHref ? `<a href="${esc(relHref)}"><strong>${esc(oName)}</strong></a>` : `<strong>${esc(oName)}</strong>`}
            <small>${[
              oEd ? esc(oEd) : "",
              oSec ? esc(oSec) : "",
              wid ? `<a href="#work?id=${encodeURIComponent(wid)}">作品页 →</a>` : "",
            ].filter(Boolean).join(" · ")}</small>
          </span>
        </div>
      </td>
      <td><strong>${esc(COLLECTION.stores[oStore] || oStore)}</strong><br><small style="color:#64748b">${esc((oSys ?? []).join(" / ") || "—")}</small></td>
      <td>
        <span class="badge ${kindCls}">${esc(OFFER_KIND_LABELS[oKind] || oKind)}</span>
        ${oDeck === "verified" ? `<span class="badge badge-deck">Deck 已验证</span>` : ""}
      </td>
      <td style="white-space:nowrap;font-variant-numeric:tabular-nums;font-size:0.82rem">${esc(formatAcqLabel(oAcq, oOrd, oPrec, false))}</td>
      <td>${shareTag}</td>
      <td>${oUrl ? `<a href="${esc(oUrl)}" target="_blank" rel="noopener noreferrer">商店页 ↗</a>` : `<span>${oYear ?? "—"}</span>`}</td>
    </tr>`;
  }).join("");

  $("#coll-results").innerHTML = pg.slice.length
    ? `<div class="data-table-wrap"><table class="data-table">
        <thead><tr><th>名称</th><th>平台与系统</th><th>内容类型</th><th>入库时间</th><th>持有与共享</th><th>商店链接</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table></div>`
    : `<div class="empty-state">没有符合条件的入库记录。</div>`;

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

/* ==================== 4 & 5. DUAL WORK (#work) <-> RELEASE (#release) DETAIL VIEWS ==================== */

const ACCESS_STATE_LABELS = {
  commercial_live: "数字版在售",
  free_live: "官网免费下载",
  web_playable: "可在浏览器中游玩",
  console_retro: "老主机或街机独占",
  abandonware: "暂无现售数字版",
  discontinued: "在线服务已停服",
  unreleased: "尚未正式发售",
  installation: "现场装置作品",
  lost_media: "暂无可玩版本",
};

function renderDetailAddonRows(list, currentRid = "") {
  return list.map(a => {
    const [extId, store, aKind, name, yr, rawStCode, ownSt, acqAt, rawUrl] = a;
    const rid = makeReleaseId(store, extId);
    const isCur = currentRid && rid === currentRid;
    const [kindLbl, kindCls] = ADDON_KIND_BADGES[aKind] || ["附加内容", "badge-subtle"];
    const url = store === "steam" ? `https://store.steampowered.com/app/${extId}/` : rawUrl;
    const inf = store === "steam" ? getSteamRegionInfo(extId, activeRegion, rawStCode) : null;
    const prodCode = aKind === "soundtrack" ? 2 : 1;
    const saleBadge = store === "steam"
      ? renderSteamOfferPill(extId, rawStCode, { prodCode, compact: false, ownsSteam: false, forcePrice: true })
      : (rawStCode === 2 ? `<span class="badge badge-delisted">已下架</span>` : `<span class="badge badge-steam-link">在售</span>`);
    const regMatrix = store === "steam" ? renderFourRegionMatrixHtml(extId, rawStCode) : "";
    const revStr = inf?.spct != null ? `<small style="display:block;color:#64748b;margin-top:2px">Steam 好评率 ${inf.spct}%（共 ${fmtNum(inf.scnt)} 篇评测）</small>` : "";
    const ownBadge = ownSt === "owned"
      ? `<span class="badge badge-owned">已拥有${acqAt ? ` · ${esc(acqAt)}` : ""}</span>`
      : ownSt === "borrowed_family"
        ? `<span class="badge badge-subtle">家庭共享借入</span>`
        : `<span style="color:#64748b;font-size:0.8rem">未拥有</span>`;
    return `<tr${isCur ? ' class="ver-current-row"' : ""}>
      <td><a href="#release?id=${encodeURIComponent(rid)}"><strong>${esc(name)}</strong></a>${revStr}${regMatrix}</td>
      <td><span class="badge ${kindCls}">${esc(kindLbl)}</span></td>
      <td>${yr ?? "—"}</td>
      <td>${saleBadge}</td>
      <td>${ownBadge}</td>
      <td style="white-space:nowrap">
        <a class="release-detail-link" href="#release?id=${encodeURIComponent(rid)}">${isCur ? "当前查看" : "版本页 →"}</a>
        ${url ? ` · <a href="${esc(url)}" target="_blank" rel="noopener noreferrer">商店 ↗</a>` : ""}
      </td>
    </tr>`;
  }).join("");
}

function renderAwardGroupsHtml(rawRecs, edNameById = new Map()) {
  if (!rawRecs?.length || !AWARDS) return { groupsHtml: "", winCnt: 0, nomCnt: 0, mentionCnt: 0, seriesCount: 0 };
  const winCnt = rawRecs.filter(r => r[8] === "winner" || r[8] === "inductee").length;
  const mentionCnt = rawRecs.filter(r => r[8] === "honorable_mention" || r[8] === "jury_selection").length;
  const nomCnt = rawRecs.length - winCnt - mentionCnt;
  const byEdGroup = new Map();
  const seriesSeen = new Set();
  for (const r of rawRecs) {
    const ed = AWARDS.editions[r[0]];
    if (!ed) continue;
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
      const [, catZh, catOrig, dom, , , , roleNote, res, place, tied, score, curl, , nomEdRef] = r;
      const isWin = res === "winner" || res === "inductee";
      const rankText = place
        ? `${isWin ? "🏆 " : ""}第 ${place} 名${tied ? " (并列)" : ""}`
        : `${isWin ? "🏆 " : ""}${RESULT_LABELS[res] || res}`;
      const edRefLabel = nomEdRef ? (edNameById.get(nomEdRef) || "参评版本") : "";
      const scoreStr = formatAwardScore(score);
      return `<li class="nominee-item${isWin ? " is-winner" : ""}">
        <div>
          <strong>${esc(catZh)}</strong> ${catOrig ? `<small style="color:#64748b">(${esc(catOrig)})</small>` : ""}
          <span class="badge badge-subtle" style="margin-left:6px">${esc(AWARDS.domains[dom] || "")}</span>
          ${nomEdRef ? `<a class="badge badge-ver" style="margin-left:5px" href="#release?id=${encodeURIComponent(nomEdRef)}" title="查看参评版本的详情页">版本：${esc(edRefLabel)} →</a>` : ""}
          ${roleNote ? `<div style="font-size:0.77rem;color:#475569;margin-top:2px">${esc(roleNote)}</div>` : ""}
        </div>
        <div style="text-align:right;flex-shrink:0">
          <span class="badge ${resultBadgeClass(res, place)}">${esc(rankText)}</span>
          ${scoreStr ? `<div class="nominee-score">${esc(scoreStr)}</div>` : ""}
          ${curl ? `<div style="margin-top:2px;font-size:0.72rem"><a href="${esc(curl)}" target="_blank" rel="noopener noreferrer">来源 ↗</a></div>` : ""}
        </div>
      </li>`;
    }).join("");
    return `<div class="award-series-group">
      <div class="award-series-group-head">
        <a href="#awards?mode=explorer&series=${encodeURIComponent(sid)}&edition=${encodeURIComponent(eid)}"><strong>${esc(headTitle)}</strong></a>
        <span style="font-size:0.77rem;color:#64748b">查看当届名单 →</span>
      </div>
      <ul class="nominee-list">${itemsHtml}</ul>
    </div>`;
  }).join("");
  return { groupsHtml, winCnt, nomCnt, mentionCnt, seriesCount: seriesSeen.size };
}

function renderVersionsComparisonTable(detail, currentRid = "") {
  const offers = detail?.offers ?? [];
  const rawEditions = detail?.editions ?? [];
  const offerEdIds = new Set(offers.map(o => o.ed_id).filter(Boolean));
  const extraEditions = rawEditions.filter(ed => {
    const eid = Array.isArray(ed) && ed.length >= 4 ? ed[0] : "";
    return eid && !offerEdIds.has(eid);
  });
  if (!offers.length && !extraEditions.length) return "";

  const oRows = offers.map(o => {
    const rid = o.rid || makeReleaseId(o.store, extractSteamAid(o.url) || o.name);
    const isCur = Boolean(currentRid && (rid === currentRid || o.ed_id === currentRid));
    const oAid = o.store === "steam" ? extractSteamAid(o.url) : null;
    const oBid = o.store === "steam" && !oAid ? extractSteamBundleId(o.url) : null;
    const oRefId = oAid || (oBid ? `b:${oBid}` : null);
    const baseCode = { live: 1, delisted: 2, upcoming: 3, cn_locked: 4 }[o.sale] ?? (o.delisted ? 2 : 1);
    const stPill = oRefId
      ? renderSteamOfferPill(oRefId, baseCode, {
          viaRole: o.role === "included_work" ? 1 : 0,
          prodCode: o.prod_kind === "dlc" ? 1 : 0,
          compact: false,
          ownsSteam: false,
          forcePrice: true,
        })
      : "";
    const regMatrix = oAid ? renderFourRegionMatrixHtml(oAid, baseCode) : "";

    let ownBadge = "";
    if (o.status === "unowned") {
      ownBadge = `<span style="color:#64748b;font-size:0.8rem">未拥有</span>`;
    } else if (o.share && o.share !== "none") {
      ownBadge = `<span class="badge badge-share">★ ${esc(SHARE_LABELS[o.share] || o.share)}</span>`;
    } else if (o.status === "borrowed_family") {
      ownBadge = `<span class="badge badge-subtle">家庭共享借入</span>`;
    } else if (o.status === "historical") {
      ownBadge = `<span class="badge badge-subtle">历史记录</span>`;
    } else if (o.kind === "demo") {
      ownBadge = `<span class="badge badge-nom">仅有试玩版</span>`;
    } else {
      ownBadge = `<span class="badge badge-owned">已拥有</span>`;
    }

    const acqCell = o.status === "unowned" ? "—" : formatAcqLabel(o.acq, o.ord, o.prec, false);
    const prodLabel = o.role === "included_work"
      ? (o.prod_kind === "dlc" ? "收录于合集 (DLC)" : "收录于合集")
      : o.prod_kind === "dlc"
        ? "作为 DLC 发售"
        : (OFFER_KIND_LABELS[o.kind] || "游戏本体");
    const oCovCode = (o.cov && o.cov !== "nsfw") ? o.cov : detail.cov;
    const oThumb = coverUrl(oCovCode, "card");
    const oFb = fallbackCoverUrl(oCovCode, "card", detail.cov);
    return `<tr${isCur ? ' class="ver-current-row"' : ""}>
      <td>
        <div class="ver-row-cell">
          ${oThumb ? `<img class="ver-row-thumb" src="${esc(oThumb)}" data-fb="${esc(oFb)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}
          <div>
            <a href="#release?id=${encodeURIComponent(rid)}"><strong>${esc(o.name)}</strong></a>
            ${o.year ? `<small style="color:#64748b;margin-left:5px">(${o.year})</small>` : ""}
            ${regMatrix}
          </div>
        </div>
      </td>
      <td>${esc(o.edition || "标准版")}</td>
      <td>${esc(CATALOG.stores[o.store] || o.store)}</td>
      <td>${o.prod_kind === "dlc" ? `<span class="badge badge-dlc">${esc(prodLabel)}</span>` : esc(prodLabel)}</td>
      <td>${esc((o.systems ?? []).join(" / ")) || "—"}</td>
      <td style="white-space:nowrap;font-variant-numeric:tabular-nums">${esc(acqCell)}</td>
      <td><div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center">${ownBadge} ${stPill}</div></td>
      <td style="white-space:nowrap">
        <a class="release-detail-link" href="#release?id=${encodeURIComponent(rid)}">${isCur ? "当前查看" : "版本页 →"}</a>
        ${o.url ? ` · <a href="${esc(o.url)}" target="_blank" rel="noopener noreferrer">商店 ↗</a>` : ""}
      </td>
    </tr>`;
  }).join("");

  const edRows = extraEditions.map(ed => {
    const [eid, ename, ekind, edate, edPlats, edCov] = ed;
    const isCur = Boolean(currentRid && eid === currentRid);
    const yrTxt = edate ? edate.slice(0, 4) : "";
    const platsArr = edPlats?.length ? edPlats : (detail.plats ?? []);
    const eCovCode = edCov || detail.cov;
    const eThumb = coverUrl(eCovCode, "card");
    const eFb = fallbackCoverUrl(eCovCode, "card", detail.cov);
    return `<tr${isCur ? ' class="ver-current-row"' : ""}>
      <td>
        <div class="ver-row-cell">
          ${eThumb ? `<img class="ver-row-thumb" src="${esc(eThumb)}" data-fb="${esc(eFb)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}
          <div>
            <a href="#release?id=${encodeURIComponent(eid)}"><strong>${esc(ename)}</strong></a>
            ${edate ? `<small style="color:#64748b;margin-left:5px">(${esc(edate)})</small>` : ""}
          </div>
        </div>
      </td>
      <td>${esc(EDITION_KIND_LABELS[ekind] || ekind)}</td>
      <td>老主机或历史版本</td>
      <td><span class="badge badge-subtle">${esc(yrTxt ? `${yrTxt} 年版` : "历史版本")}</span></td>
      <td>${esc(platsArr.join(" / ") || "—")}</td>
      <td>—</td>
      <td><span style="color:#64748b;font-size:0.8rem">—</span></td>
      <td style="white-space:nowrap">
        <a class="release-detail-link" href="#release?id=${encodeURIComponent(eid)}">${isCur ? "当前查看" : "版本页 →"}</a>
      </td>
    </tr>`;
  }).join("");

  return `<div class="data-table-wrap"><table class="data-table">
    <thead><tr><th>版本或商品名称</th><th>版本类型</th><th>商店或载体</th><th>发售方式</th><th>支持平台</th><th>收藏时间</th><th>收藏与价格</th><th>链接</th></tr></thead>
    <tbody>${oRows}${edRows}</tbody>
  </table></div>`;
}

function countRelWorkOutcomes(rw) {
  if (rw?.aws?.length && AWARDS) {
    let w = 0, n = 0, m = 0;
    for (const idx of rw.aws) {
      const r = AWARDS.records[idx];
      if (!r) continue;
      if (r[8] === "winner" || r[8] === "inductee") w++;
      else if (r[8] === "honorable_mention" || r[8] === "jury_selection") m++;
      else n++;
    }
    return { w, n, m, exact: true };
  }
  const w = rw?.w ?? 0;
  const rest = Math.max(0, (rw?.n ?? 0) - w);
  return { w, n: 0, m: 0, other: rest, exact: false };
}

function renderRelatedWorksSection(relWorks, headingTitle = "相关作品与获奖记录") {
  if (!relWorks?.length) return "";
  const cardsHtml = relWorks.map(rw => {
    const rwWork = WORK_BY_ID.get(rw.id);
    const relLabel = REL_LABELS[rw.rel]?.[rw.inv ?? 0] || "相关作品";
    const thumb = coverUrl(rw.cov || rwWork?.cov, "card");
    const mono = esc(monogramText(rw.t));
    const wins = rw.w ?? rwWork?.wins ?? 0;
    const noms = rw.n ?? rwWork?.noms ?? 0;
    const awPill = awardBadgeHtml(wins, noms, rwWork?.awMask ?? (wins > 0 ? 1 : noms > 0 ? 2 : 0));
    const ownPill = rwWork
      ? ballotOwnedPillHtml(rwWork)
      : (rw.own?.length ? `<span class="badge badge-owned">✓ 已拥有: ${esc(rw.own.map(s => STORE_CHIP_LABELS[s] || s).join("/"))}</span>` : "");
    const storePill = rwWork
      ? workAcquisitionHtml(rwWork, true, false)
      : (rw.st ? renderSteamOfferPill(rw.st[0], rw.st[1], { viaRole: rw.st[2] || 0, prodCode: rw.st[5] || 0, compact: true }) : "");
    const topLines = rw.top ?? rwWork?.hl ?? [];
    let inlineAwardsFold = "";
    if (rw.aws?.length && AWARDS) {
      const rwRecs = rw.aws.map(idx => AWARDS.records[idx]).filter(Boolean);
      if (rwRecs.length) {
        const { groupsHtml } = renderAwardGroupsHtml(rwRecs);
        inlineAwardsFold = `<details class="lineage-awards-fold">
          <summary>展开查看《${esc(rw.t)}》的 ${fmtNum(rwRecs.length)} 项获奖与提名记录</summary>
          <div style="margin-top:8px">${groupsHtml}</div>
        </details>`;
      }
    }
    return `<article class="rel-work-card${noms > 0 ? " is-awarded" : ""}">
      <div class="rel-work-head">
        <a href="#work?id=${encodeURIComponent(rw.id)}" class="rel-work-thumb">
          ${thumb ? `<img src="${esc(thumb)}" data-mono="${mono}" alt="" loading="lazy" referrerpolicy="no-referrer" style="width:100%;height:100%;object-fit:cover;border-radius:5px">` : mono}
        </a>
        <div class="rel-work-body">
          <div class="rel-work-title-line">
            <span class="badge badge-lineage">${esc(relLabel)}</span>
            <a href="#work?id=${encodeURIComponent(rw.id)}">${esc(rw.t)}</a>
            ${rw.yr ? `<small style="color:#64748b">(${rw.yr})</small>` : ""}
          </div>
          ${rw.sub ? `<div style="font-size:0.76rem;color:#64748b;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(rw.sub)}</div>` : ""}
          <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;margin-top:2px">
            ${awPill || `<span style="font-size:0.75rem;color:#64748b">暂无奖项记录</span>`}
            ${ownPill}
            ${storePill}
          </div>
          ${topLines.length ? `<div style="font-size:0.76rem;color:#475569;margin-top:2px">${esc(topLines.join(" · "))}</div>` : ""}
        </div>
      </div>
      ${inlineAwardsFold}
    </article>`;
  }).join("");

  const awardedRelCnt = relWorks.filter(rw => (rw.n ?? 0) > 0).length;
  let totalRelWins = 0, totalRelNoms = 0, totalRelMentions = 0, totalRelOther = 0;
  for (const rw of relWorks) {
    const c = countRelWorkOutcomes(rw);
    totalRelWins += c.w;
    totalRelNoms += c.n;
    totalRelMentions += c.m;
    totalRelOther += (c.other || 0);
  }
  const relStatParts = [];
  if (totalRelWins > 0) relStatParts.push(`<strong>🏆 ${fmtNum(totalRelWins)}</strong> 项获奖`);
  if (totalRelNoms > 0) relStatParts.push(`<strong>${fmtNum(totalRelNoms)}</strong> 项提名或入围`);
  if (totalRelMentions > 0) relStatParts.push(`<strong>${fmtNum(totalRelMentions)}</strong> 项荣誉提及或推荐`);
  if (totalRelOther > 0) relStatParts.push(`<strong>${fmtNum(totalRelOther)}</strong> 项其他奖项记录`);
  return `<section class="panel-box">
    <h2>${esc(headingTitle)} (${relWorks.length} 部)</h2>
    ${relStatParts.length ? `<div class="award-summary-bar">
      <span>其中 <strong>${awardedRelCnt}</strong> 部相关作品有奖项记录（合计 ${relStatParts.join("、")}），点击卡片下方可展开查看明细。</span>
    </div>` : ""}
    <div class="rel-works-grid">${cardsHtml}</div>
  </section>`;
}

async function renderWorkDetail(workId, seq = ROUTE_SEQ) {
  const container = $("#work-detail-container");
  container.innerHTML = `<div class="empty-state">正在加载作品详情…</div>`;

  let summary = WORK_BY_ID.get(workId);
  if (!summary && !VN_LOADED) {
    await ensureVnLoaded();
    if (seq !== ROUTE_SEQ) return;
    summary = WORK_BY_ID.get(workId);
  }
  if (!summary) {
    container.innerHTML = `<div class="detail-back-bar"><a href="${esc(lastListHash)}">← 返回列表</a></div><div class="empty-state">没有找到这部作品。</div>`;
    return;
  }

  const detail = await fetchWorkDetail(workId, summary.shard);
  if (seq !== ROUTE_SEQ) return;
  if (!detail) {
    container.innerHTML = `<div class="detail-back-bar"><a href="${esc(lastListHash)}">← 返回列表</a></div><div class="empty-state">暂时无法读取作品详情。</div>`;
    return;
  }

  const needsAwards = summary.noms > 0 || Boolean(detail.awards?.length) || Boolean(detail.rel_works?.some(rw => rw.aws?.length));
  const workSteamAids = [...new Set((summary.stAll ?? []).map(s => Number(s[0])).filter(Boolean))];
  await Promise.all([
    needsAwards ? ensureAwardsLoaded() : Promise.resolve(),
    workSteamAids.length ? fetchEdgeLiveItems(workSteamAids.slice(0, 4), true, false) : Promise.resolve(),
  ]);
  if (seq !== ROUTE_SEQ) return;

  const edNameById = new Map();
  for (const ed of (detail.editions ?? [])) {
    if (Array.isArray(ed) && ed.length >= 4 && ed[0]) edNameById.set(ed[0], ed[1]);
  }
  for (const o of (detail.offers ?? [])) {
    if (o.ed_id && o.edition) edNameById.set(o.ed_id, o.edition);
  }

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

  const primaryWorkAid = workSteamAids[0] || null;
  const workLiveCcu = primaryWorkAid && LIVE_CCU_BY_AID.has(primaryWorkAid) ? LIVE_CCU_BY_AID.get(primaryWorkAid) : null;

  const badges = [
    awardBadgeHtml(summary.wins, summary.noms, summary.awMask),
    effThinky ? `<span class="badge badge-thinky">Thinky 精选解谜</span>` : "",
    shareBadgeFromVers(ownVers, borrowedOnly),
    workAcquisitionHtml(summary, false, true),
    workLiveCcu != null && workLiveCcu > 0 ? `<span class="live-ccu-badge"><span class="live-ccu-dot"></span>当前在线 ${fmtNum(workLiveCcu)} 人</span>` : "",
    detail.addon_only?.length ? `<span class="badge badge-nom">仅拥有${esc(detail.addon_only.map(k => OFFER_KIND_LABELS[k] || k).join("/"))}（未入库本体）</span>` : "",
    deckOwned === "verified" ? `<span class="badge badge-deck">Steam Deck 已验证</span>` : deckOwned === "playable" ? `<span class="badge badge-subtle">Steam Deck 可玩</span>` : "",
    effMc ? `<span class="badge badge-subtle">Metacritic ${effMc}</span>` : "",
    effOc ? `<span class="badge badge-subtle">OpenCritic ${effOc}</span>` : "",
    effVndb ? `<span class="badge badge-subtle">VNDB ${(effVndb / 100).toFixed(2)}${effVndbV ? `（${fmtNum(effVndbV)} 人评分）` : ""}</span>` : "",
    effSpct != null ? `<span class="badge badge-subtle">Steam 好评率 ${effSpct}%（${fmtNum(effScnt)} 篇评测）</span>` : "",
    detail.hltb ? `<span class="badge badge-subtle">主线约 ${detail.hltb.toFixed(1)} 小时</span>` : "",
  ].filter(Boolean).join("");

  const ownedSummaryLine = ownVers.length
    ? ownVers.map(v => `${v[7]}（支持 ${v[1].join(" / ")}${v[2] !== "none" ? ` · ★${SHARE_LABELS[v[2]] || v[2]}` : ""} · ${formatAcqLabel(v[4], v[5], v[6], false)}）`).join("；")
    : detail.addon_only?.length
      ? `未拥有游戏本体（账号内仅有 ${detail.addon_only.map(k => OFFER_KIND_LABELS[k] || k).join("、")}）`
      : borrowedOnly
        ? "通过 Steam 家庭共享借入"
        : "尚未收藏";

  const lineageHeroLinks = (detail.rel_works ?? [])
    .filter(rw => (rw.n ?? 0) > 0 || rw.own?.length)
    .slice(0, 4)
    .map(rw => {
      const rLbl = REL_LABELS[rw.rel]?.[rw.inv ?? 0] || "相关作品";
      const statBits = [];
      const oc = countRelWorkOutcomes(rw);
      if (oc.w > 0) statBits.push(`🏆 ${oc.w} 获奖`);
      if (oc.n > 0) statBits.push(`${oc.n} 提名`);
      if (oc.m > 0) statBits.push(`${oc.m} 推荐`);
      if (oc.other > 0) statBits.push(`${oc.other} 项其他记录`);
      if (rw.own?.length) statBits.push("✓ 已拥有");
      return `${esc(rLbl)} <a href="#work?id=${encodeURIComponent(rw.id)}"><strong>《${esc(rw.t)}》</strong></a>${rw.yr ? ` (${rw.yr})` : ""}${statBits.length ? ` [${esc(statBits.join(" · "))}]` : ""}`;
    })
    .join(" ； ");

  // 1. Unified Editions, Digital Store Releases & Non-Steam Channels Panel
  let offersHtml = "";
  const verTableHtml = renderVersionsComparisonTable(detail, "");
  const hasChannels = Boolean(detail.channels?.length);
  const steamRelBanner = detail.steam_rel ? (() => {
    const [relWid, relAid, relCode, relTitle] = detail.steam_rel;
    const relNoun = relCode === 1 ? "重制版或复刻版" : relCode === 2 ? "续作或正式版" : "衍生作品";
    return `<div class="award-summary-bar" style="margin-bottom:10px">
      <span class="badge badge-lineage">${esc(relNoun)}已上架 Steam</span>
      <span>本作原版未上架 Steam，其${esc(relNoun)} <a href="#work?id=${encodeURIComponent(relWid)}"><strong>《${esc(relTitle)}》</strong></a>（<a href="#release?id=${encodeURIComponent(`steam:app:${relAid}`)}">查看 Steam 版本 →</a>）已在 Steam 发售。</span>
    </div>`;
  })() : "";

  if (verTableHtml || hasChannels || detail.state) {
    let chHtml = "";
    if (hasChannels) {
      const chBadges = detail.channels.map(([chKey, chLbl, chUrl, isFr]) => {
        const chCls = (chKey === "itch" || chKey === "dlsite" || chKey === "dmm" || chKey === "vn_store")
          ? "badge-itch"
          : (chKey === "web_play" || chKey === "ifdb_play" || chKey === "ldjam" || chKey === "digipen" || chKey === "moddb" || chKey === "freem_wodicon" || chKey === "official_dl")
            ? "badge-web-free"
            : chKey === "archive_org"
              ? "badge-retro"
              : "badge-console-ext";
        const tag = `${chLbl}${isFr ? " · 免费" : ""}`;
        return chUrl
          ? `<a class="badge ${chCls}" style="padding:5px 10px" href="${esc(chUrl)}" target="_blank" rel="noopener noreferrer">${esc(tag)} ↗</a>`
          : `<span class="badge ${chCls}" style="padding:5px 10px">${esc(tag)}</span>`;
      }).join(" ");
      chHtml = `<div style="${verTableHtml ? "margin-top:12px" : ""}"><div style="font-size:0.81rem;color:#475569;margin-bottom:6px">${verTableHtml ? "其他商店、主机与在线游玩渠道：" : "获取渠道与在线游玩入口："}</div><div style="display:flex;gap:7px;flex-wrap:wrap">${chBadges}</div></div>`;
    } else if (!verTableHtml && detail.state) {
      const stDesc = ACCESS_STATE_LABELS[detail.state] || detail.state;
      chHtml = `<div style="font-size:0.86rem;color:#475569">发行状态：<strong>${esc(stDesc)}</strong>${detail.plats?.length ? `（平台：${esc(detail.plats.join(" · "))}）` : ""}</div>`;
    }

    const primarySteamOffer = (detail.offers ?? []).find(o => primaryWorkAid && String(extractSteamAid(o.url) || o.ext_id || "") === String(primaryWorkAid));
    const primaryBundleOffer = !primaryWorkAid ? (detail.offers ?? []).find(o => extractSteamBundleId(o.url)) : null;
    const primaryBundleId = primaryBundleOffer ? extractSteamBundleId(primaryBundleOffer.url) : null;
    const compareTargetName = primarySteamOffer?.name || primaryBundleOffer?.name || detail.t;
    const allRegFoldHtml = primaryWorkAid
      ? renderAllRegionsFoldHtml({ appid: primaryWorkAid, label: compareTargetName })
      : (primaryBundleId ? renderAllRegionsFoldHtml({ bundleid: primaryBundleId, label: compareTargetName }) : "");
    offersHtml = `<section class="panel-box">
      <h2>发行版本与获取渠道</h2>
      ${steamRelBanner}
      ${verTableHtml}
      ${allRegFoldHtml}
      ${chHtml}
    </section>`;
  }

  // 2. Linked Add-ons Panel (Gameplay/Story DLC + Soundtrack + Collapsible Minor DLC)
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
      <h2>DLC、资料片与原声带 (${detail.addons.length} 项)</h2>
      <div class="award-summary-bar">
        ${subList.length ? `<span class="badge badge-dlc">玩法扩展与剧情 DLC：已拥有 ${ownSub} / ${subList.length}</span>` : ""}
        ${ostList.length ? `<span class="badge badge-music">游戏原声带：已拥有 ${ownOst} / ${ostList.length}</span>` : ""}
        ${minList.length ? `<span class="badge badge-subtle">外观与附加道具：已拥有 ${ownMin} / ${minList.length}</span>` : ""}
      </div>
      ${coreList.length ? `<div class="data-table-wrap"><table class="data-table">
        <thead><tr><th>名称</th><th>类型</th><th>年份</th><th>当前价格</th><th>收藏状态</th><th>链接</th></tr></thead>
        <tbody>${renderDetailAddonRows(coreList)}</tbody>
      </table></div>` : ""}
      ${minList.length ? `<details class="minor-addons-fold"${!coreList.length ? " open" : ""}>
        <summary>展开外观、设定集与其他附加内容（共 ${minList.length} 项${ownMin ? `，已拥有 ${ownMin} 项` : ""}）</summary>
        <div class="data-table-wrap" style="border:0;border-radius:0;box-shadow:none"><table class="data-table">
          <thead><tr><th>名称</th><th>类型</th><th>年份</th><th>当前价格</th><th>收藏状态</th><th>链接</th></tr></thead>
          <tbody>${renderDetailAddonRows(minList)}</tbody>
        </table></div>
      </details>` : ""}
    </section>`;
  }

  // 3. Awards History Panel
  let awardsHtml = "";
  if (detail.awards?.length && AWARDS) {
    const rawRecs = detail.awards.map(idx => AWARDS.records[idx]).filter(Boolean);
    const { groupsHtml, winCnt, nomCnt, mentionCnt, seriesCount } = renderAwardGroupsHtml(rawRecs, edNameById);
    const consSummary = formatConsensusSummary(summary, 3);
    awardsHtml = `<section class="panel-box">
      <h2>获奖与提名记录 (${rawRecs.length} 项)</h2>
      <div class="award-summary-bar">
        <span>涉及 <strong>${seriesCount}</strong> 个奖项系列：</span>
        ${winCnt > 0 ? `<span class="badge badge-gold">🏆 获奖 / 榜首 ×${winCnt}</span>` : ""}
        ${nomCnt > 0 ? `<span class="badge badge-nom">提名 / 入围 ×${nomCnt}</span>` : ""}
        ${mentionCnt > 0 ? `<span class="badge badge-mention">荣誉提及 / 推荐 ×${mentionCnt}</span>` : ""}
        ${consSummary ? `<span class="badge badge-thinky" title="多个奖项在同一类奖项上给出认可">${esc(consSummary)}</span>` : ""}
        ${(summary.awMask & 8) ? `<span class="badge badge-subtle" title="正式发售前已在独立游戏节、试玩展或扶持计划中入选">发售前入选</span>` : ""}
      </div>
      ${groupsHtml}
    </section>`;
  }

  // 3a. Related Works & Honors Panel
  const relWorksHtml = renderRelatedWorksSection(detail.rel_works);

  // 3b. Submission Pools, Showcases & Polls Panel
  let poolsHtml = "";
  if (detail.pools?.length) {
    const pItemsHtml = detail.pools.map(pRow => {
      const [pid, pshort, pyr, ptrk, prk, diffTitle, pnote, purl] = pRow;
      const poolLink = `#awards?mode=pools&pool=${encodeURIComponent(pid)}${pyr && pid !== "ifdb-top50" ? `&year=${pyr}` : ""}`;
      const badgeCls = prk && prk <= 10 ? "badge-gold" : (pid === "thinky-essentials" || pid === "designer-lineage" || pid === "creative-ecosystem") ? "badge-thinky" : "badge-subtle";
      return `<li class="nominee-item">
        <div>
          <a href="${esc(poolLink)}"><strong>${esc(pshort)}${pyr && pid !== "ifdb-top50" ? ` ${pyr}` : ""}</strong></a>
          ${ptrk ? `<span class="badge ${badgeCls}" style="margin-left:6px">${esc(ptrk)}</span>` : ""}
          ${diffTitle ? `<small style="color:#64748b;margin-left:6px">（参赛原名：${esc(diffTitle)}）</small>` : ""}
          ${pnote ? `<div style="font-size:0.8rem;color:#334155;margin-top:3px;line-height:1.45">${esc(pnote)}</div>` : ""}
        </div>
        <div style="text-align:right;flex-shrink:0">
          ${prk ? `<span class="badge ${prk <= 10 ? "badge-gold" : "badge-nom"}">第 ${prk} 名</span>` : ""}
          ${purl ? `<div style="margin-top:2px;font-size:0.73rem"><a href="${esc(purl)}" target="_blank" rel="noopener noreferrer">来源 ↗</a></div>` : ""}
        </div>
      </li>`;
    }).join("");
    poolsHtml = `<section class="panel-box">
      <h2>参赛、参展与推荐记录 (${detail.pools.length} 项)</h2>
      <ul class="nominee-list">${pItemsHtml}</ul>
    </section>`;
  }

  // 5. External Catalogs Panel
  let extHtml = "";
  if (detail.ext?.length) {
    const extLabels = {
      igdb: "IGDB", steam_app: "Steam AppID", vndb: "VNDB",
      wikidata: "Wikidata", thinky: "Thinky Games", eshop: "Nintendo 编号",
      gog: "GOG 编号", epic: "Epic 编号", dice: "D.I.C.E.", xbox_bigid: "Xbox 编号",
      ldjam: "Ludum Dare 参赛页", ifdb: "IFDB 互动小说库", madb: "日本文化厅 MADB",
      "strong-hof": "世界游戏名人堂", wikipedia: "维基百科", mobygames: "MobyGames",
      bangumi: "Bangumi", official_site: "官方网站",
    };
    const directRefProvs = new Set(["wikipedia", "mobygames", "bangumi", "official_site", "strong-hof"]);
    const links = detail.ext.map(([prov, eid, eurl]) => {
      const lbl = extLabels[prov] || prov;
      const text = (directRefProvs.has(prov) || !eid || eid === lbl) ? lbl : `${lbl}: ${eid}`;
      return eurl
        ? `<a class="badge badge-subtle" style="padding:4px 9px" href="${esc(eurl)}" target="_blank" rel="noopener noreferrer">${esc(text)} ↗</a>`
        : `<span class="badge badge-subtle" style="padding:4px 9px">${esc(text)}</span>`;
    }).join(" ");
    extHtml = `<section class="panel-box"><h2>相关链接与资料</h2><div style="display:flex;gap:7px;flex-wrap:wrap">${links}</div></section>`;
  }

  container.innerHTML = `
    <div class="detail-back-bar"><a href="${esc(lastListHash)}">← 返回上一页</a></div>
    <div class="detail-hero">
      ${renderHeroCoverBoxHtml(detail.cov || summary.cov, detail.t, { ...detail, year: summary.year, acq: summary.acq })}
      <div class="detail-main-info">
        <h1>${esc(detail.t)}</h1>
        ${uniqNames.length ? `<p class="detail-subtitles">${esc(uniqNames.join(" / "))}</p>` : ""}
        <div class="detail-badges">${badges}</div>
        <dl class="kv-grid">
          <div><dt>首发日期</dt><dd>${esc(String(detail.date || summary.year || "日期不详").replace(/T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?$/i, ""))}</dd></div>
          <div><dt>开发团队</dt><dd>${esc((detail.devs ?? []).join("、") || "未注明")}</dd></div>
          <div><dt>发行方</dt><dd>${esc((detail.pubs ?? []).join("、") || "未注明")}</dd></div>
          <div><dt>作品类型</dt><dd>${esc((detail.genres ?? []).join("、") || "电子游戏")}</dd></div>
          ${detail.school ? `<div style="grid-column: 1 / -1"><dt>学校或机构</dt><dd>${esc(detail.school)}</dd></div>` : ""}
          ${detail.origin ? `<div style="grid-column: 1 / -1"><dt>创作背景与曾用名</dt><dd>${esc(detail.origin)}</dd></div>` : ""}
          <div style="grid-column: 1 / -1"><dt>发行平台</dt><dd>${esc((detail.plats ?? []).join(" · ") || "平台不详")}</dd></div>
          <div style="grid-column: 1 / -1"><dt>收藏状态</dt><dd class="owned-kv-highlight">${esc(ownedSummaryLine)}</dd></div>
          ${lineageHeroLinks ? `<div style="grid-column: 1 / -1"><dt>相关作品</dt><dd>${lineageHeroLinks}</dd></div>` : ""}
        </dl>
      </div>
    </div>
    <div class="detail-panels">
      ${offersHtml}
      ${awardsHtml}
      ${relWorksHtml}
      ${addonsHtml}
      ${poolsHtml}
      ${extHtml}
    </div>
  `;
}

function renderAllRegionsFoldHtml({ appid = null, bundleid = null, label = "" } = {}) {
  if (!appid && !bundleid) return "";
  return `<details class="all-regions-fold" data-allreg-appid="${appid || ""}" data-allreg-bundleid="${bundleid || ""}">
    <summary>
      <span>查看各地区价格${label ? ` · ${esc(label)}` : ""}</span>
      <small class="all-reg-inline-stat" style="color:#475569;font-weight:500">正在查询各地区价格… ▾</small>
    </summary>
    <div class="all-regions-body"><div style="color:#64748b;font-size:0.8rem">正在查询各地区价格…</div></div>
  </details>`;
}

async function loadAllRegionsIntoFold(foldEl, forceRefresh = false) {
  if (!foldEl || (foldEl.dataset.loaded === "1" && !forceRefresh)) return;
  const appid = foldEl.dataset.allregAppid || "";
  const bundleid = foldEl.dataset.allregBundleid || "";
  const bodyEl = $(".all-regions-body", foldEl);
  const inlineStatEl = $(".all-reg-inline-stat", foldEl);
  if (!bodyEl || (!appid && !bundleid)) return;
  const cacheKey = appid ? `app:${appid}` : `bundle:${bundleid}`;
  if (forceRefresh) ALL_REGIONS_CACHE.delete(cacheKey);
  foldEl.dataset.loaded = "1";
  try {
    let data = ALL_REGIONS_CACHE.get(cacheKey);
    if (!data) {
      const baseQs = appid ? `appid=${encodeURIComponent(appid)}` : `bundleid=${encodeURIComponent(bundleid)}`;
      const qs = forceRefresh ? `${baseQs}&nocache=1` : baseQs;
      const resp = await fetch(`${EDGE_API}/v1/all-regions?${qs}`, { signal: AbortSignal.timeout(12000) });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      data = await resp.json();
      if (data?.ok && (data.okCount ?? 0) === (data.totalRegions || REGION_TOTAL_COUNT)) {
        ALL_REGIONS_CACHE.set(cacheKey, data);
      } else if (data?.ok && !ALL_REGIONS_CACHE.has(cacheKey)) {
        ALL_REGIONS_CACHE.set(cacheKey, data);
      }
    }
    const regs = data?.regions || {};
    const sLiveKey = bundleid ? `b:${bundleid}` : String(appid);
    ensureLiveContainer();
    for (const [rk, rv] of Object.entries(regs)) {
      if (!rv || rv.st === -1) continue;
      if (!REGION_KEYS.includes(rk) && REGION_META[rk]) {
        LIVE_EXTRA_REGIONS.set(`${sLiveKey}:${rk}`, rv);
      }
    }
    const toCompactP = rv => {
      if (!rv || rv.st !== 1) return 0;
      if (rv.pk === "free") return 1;
      if (rv.pk === "sale" || rv.pk === "regular") return rv.d > 0 ? [rv.f, rv.o || 0, rv.d, rv.e || 0] : [rv.f];
      return 2;
    };
    if (regs.cn && regs.hk && regs.jp && regs.us && [regs.cn.st, regs.hk.st, regs.jp.st, regs.us.st].every(x => x !== -1)) {
      const prevL = Array.isArray(LIVE.steam[sLiveKey]) ? LIVE.steam[sLiveKey] : [0, 0, 0, 0, 0, 0, 0, 0];
      const normCoreSt = (stVal, hasOtherLive) => (stVal === 2 && hasOtherLive ? 0 : stVal);
      const anyRegLive = (data.liveCount ?? 0) > 0;
      const m8 = ((normCoreSt(regs.cn.st, anyRegLive) & 3)) | ((normCoreSt(regs.hk.st, anyRegLive) & 3) << 2) | ((normCoreSt(regs.jp.st, anyRegLive) & 3) << 4) | ((normCoreSt(regs.us.st, anyRegLive) & 3) << 6);
      LIVE.steam[sLiveKey] = [m8, prevL[1] || 0, prevL[2] || 0, prevL[3] || 0, toCompactP(regs.cn), toCompactP(regs.hk), toCompactP(regs.jp), toCompactP(regs.us)];
    }
    const parentPanel = foldEl.closest(".panel-box");
    const gridEl = parentPanel ? $(".reg-price-grid", parentPanel) : null;
    if (gridEl && gridEl.dataset.aid) {
      gridEl.innerHTML = renderFourRegionCardsInnerHtml(gridEl.dataset.aid, Number(gridEl.dataset.baseSt || 1));
    }
    const totR = data.totalRegions || REGION_TOTAL_COUNT;
    const okR = data.okCount ?? totR;
    const low = data.lowest;
    const allCheckedLive = okR === totR && (data.liveCount ?? 0) === totR;
    const lowPrefix = okR === totR ? "最低付费价" : "已查地区最低价";
    if (inlineStatEl) {
      if (data.globalStatus === "delisted") {
        inlineStatEl.innerHTML = `各地区均已下架 · 展开查看 ▾`;
      } else if (data.globalStatus === "upcoming") {
        inlineStatEl.innerHTML = `${okR === totR ? "各地区即将发售" : "部分地区即将发售"} · 展开查看 ▾`;
      } else if (data.globalStatus === "unknown") {
        inlineStatEl.innerHTML = `暂未查到在售价格 · 展开查看 ▾`;
      } else {
        const liveHead = allCheckedLive ? "所查地区均在售" : `${data.liveCount ?? 0} 个地区在售`;
        const lowInline = low ? ` · ${lowPrefix}：${esc(low.name)} ${esc(low.fmt)}（约 ¥${Number(low.cny).toFixed(1)}）` : "";
        inlineStatEl.innerHTML = `${liveHead}${lowInline} · 展开查看 ▾`;
      }
    }

    const statusBadge = data.globalStatus === "delisted"
      ? `<span class="badge badge-delisted">所查地区均无在售价格</span>`
      : data.globalStatus === "upcoming"
        ? `<span class="badge badge-upcoming">${okR === totR ? "即将发售（暂未公布价格）" : "部分地区即将发售"}</span>`
        : data.globalStatus === "unknown"
          ? `<span class="badge badge-retro">已查询地区暂无价格（部分地区未返回结果）</span>`
          : allCheckedLive
            ? `<span class="badge badge-steam-link">所查地区均在售</span>`
            : `<span class="badge badge-steam-link">${data.liveCount ?? 0} 个地区在售</span>`;
    const lockBadge = (data.lockedCount ?? 0) > 0 && data.globalStatus === "live"
      ? `<span class="badge badge-cn-locked">${data.lockedCount} 个地区不可购买</span>`
      : "";
    const lowBadge = low
      ? `<span class="badge badge-share" title="按参考汇率折算人民币价格">${lowPrefix}：${esc(low.name)} ${esc(low.fmt)}（约 ¥${Number(low.cny).toFixed(1)}${low.d ? ` · -${low.d}%` : ""}）</span>`
      : "";
    const retryBtn = okR < totR
      ? `<button type="button" class="btn-retry-allreg badge badge-subtle" style="cursor:pointer">↻ 重新查询</button>`
      : "";

    const normSt = s => (s === 1 || s === "live" ? "live" : s === 3 || s === "upcoming" ? "upcoming" : s === 2 || s === "delisted" ? "delisted" : s === 0 || s === "locked" ? "locked" : "unknown");
    const rows = GLOBAL_REGIONS_LIST.map(rm => {
      const rawCell = regs[rm.code] || { st: -1 };
      return { rm, cell: { ...rawCell, stNorm: normSt(rawCell.st) } };
    });
    rows.sort((a, b) => {
      const actA = a.rm.code === activeRegion ? 0 : 1;
      const actB = b.rm.code === activeRegion ? 0 : 1;
      if (actA !== actB) return actA - actB;
      const stOrder = { live: 0, upcoming: 1, locked: 2, delisted: 3, unknown: 4 };
      const sa = stOrder[a.cell.stNorm] ?? 4;
      const sb = stOrder[b.cell.stNorm] ?? 4;
      if (sa !== sb) return sa - sb;
      const isFreeA = a.cell.pk === "free" || a.cell.free;
      const isFreeB = b.cell.pk === "free" || b.cell.free;
      const ca = a.cell.cny ?? (isFreeA ? 0 : 999999);
      const cb = b.cell.cny ?? (isFreeB ? 0 : 999999);
      return ca - cb;
    });

    const cellsHtml = rows.map(({ rm, cell }) => {
      const isCur = rm.code === activeRegion;
      const isLow = Boolean(low && low.reg === rm.code);
      const isLock = cell.stNorm === "locked" || cell.stNorm === "delisted" || cell.stNorm === "unknown";
      let rightHtml = cell.stNorm === "unknown"
        ? `<span style="color:#d97706">暂未查到价格</span>`
        : cell.stNorm === "delisted"
          ? `<span style="color:#94a3b8">已下架</span>`
          : `<span style="color:#94a3b8">该地区未上架</span>`;
      if (cell.stNorm === "upcoming") {
        rightHtml = `<span style="color:#64748b">即将发售</span>`;
      } else if (cell.stNorm === "live") {
        if (cell.pk === "free" || cell.free) {
          rightHtml = `<strong>免费</strong>`;
        } else if (cell.fmt) {
          const discTxt = cell.d ? `<span class="badge badge-share" style="padding:1px 5px;font-size:0.68rem;margin-right:3px">-${cell.d}%</span>` : "";
          const cnyTxt = cell.cny != null && rm.code !== "cn" ? `<small title="按参考汇率折算">约 ¥${Number(cell.cny).toFixed(1)}</small>` : "";
          rightHtml = `${discTxt}<strong>${esc(cell.fmt)}</strong>${cnyTxt}`;
        } else if (cell.pk === "noprice") {
          rightHtml = `<span style="color:#64748b">无单独售价</span>`;
        } else {
          rightHtml = `<span style="color:#64748b">暂未查到价格</span>`;
        }
      }
      return `<div class="all-reg-item${isCur ? " is-cur" : ""}${isLow ? " is-low" : ""}${isLock ? " is-lock" : ""}">
        <div class="all-reg-name">${esc(rm.name)}<small>${esc(rm.cur)}</small>${isCur ? ` <span class="badge badge-subtle" style="padding:0 4px;font-size:0.66rem">当前</span>` : ""}</div>
        <div class="all-reg-price">${rightHtml}</div>
      </div>`;
    }).join("");

    bodyEl.innerHTML = `
      <div class="all-regions-meta">${statusBadge}${lockBadge}${lowBadge}${retryBtn}<span style="font-size:0.73rem;color:#94a3b8">人民币金额按参考汇率折算</span></div>
      <div class="all-regions-grid">${cellsHtml}</div>
    `;
    $(".btn-retry-allreg", bodyEl)?.addEventListener("click", () => {
      void loadAllRegionsIntoFold(foldEl, true);
    });
  } catch {
    foldEl.dataset.loaded = "0";
    if (inlineStatEl) inlineStatEl.textContent = "重新查询价格 ▾";
    bodyEl.innerHTML = `<div style="color:#b91c1c;font-size:0.8rem">暂时无法获取各地区价格，<button type="button" class="btn-retry-allreg badge badge-subtle" style="cursor:pointer">重新查询</button></div>`;
    $(".btn-retry-allreg", bodyEl)?.addEventListener("click", () => {
      void loadAllRegionsIntoFold(foldEl, true);
    });
  }
}

function renderFourRegionCardsInnerHtml(aid, baseStCode) {
  const showKeys = REGION_KEYS.includes(activeRegion) ? REGION_KEYS : [activeRegion, ...REGION_KEYS];
  return showKeys.map(rk => {
    const m = REGION_META[rk] || REGION_META.cn;
    const inf = getSteamRegionInfo(aid, rk, baseStCode);
    const isAct = rk === activeRegion;
    let stateLine = "在售";
    let priceLine = "—";
    let subLine = "";
    let isSale = false;
    if (!inf || inf.status === "delisted") {
      stateLine = "已下架";
    } else if (inf.status === "upcoming") {
      stateLine = "即将发售";
    } else if (inf.status === "locked") {
      stateLine = `${m.name}不可购买`;
    } else if (inf.priceKind === "free") {
      stateLine = "在售";
      priceLine = "免费";
    } else if (inf.priceKind === "noprice") {
      stateLine = "暂无单独售价";
    } else if (inf.priceKind === "sale") {
      isSale = true;
      stateLine = `特卖 -${inf.discPct}%`;
      priceLine = fmtRegPrice(rk, inf.finalVal);
      const origS = fmtRegPrice(rk, inf.origVal, false);
      const endS = fmtSaleEnd(inf.endTs);
      subLine = [origS ? `原价 ${origS}` : "", endS ? `截止 ${endS}` : ""].filter(Boolean).join(" · ");
    } else if (inf.priceKind === "regular") {
      stateLine = inf.onlyHere ? `仅${m.name}在售` : "在售";
      priceLine = fmtRegPrice(rk, inf.finalVal);
    } else {
      priceLine = "待查询";
      stateLine = "展开下方查看各地区价格";
    }
    return `<div class="reg-price-card${isAct ? " is-active" : ""}${isSale ? " is-sale" : ""}">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <strong>${esc(m.name)} (${esc(m.cur)})</strong>
        ${isAct ? `<span class="badge badge-subtle">当前地区</span>` : ""}
      </div>
      <div style="font-size:1.1rem;font-weight:700;color:var(--ink);font-variant-numeric:tabular-nums">${esc(priceLine)}</div>
      <div style="font-size:0.78rem;color:var(--ink-secondary)">${esc(stateLine)}</div>
      ${subLine ? `<div style="font-size:0.73rem;color:var(--ink-muted)">${esc(subLine)}</div>` : ""}
    </div>`;
  }).join("");
}

function renderReleaseFourRegionCards(aid, baseStCode) {
  const sAid = String(aid ?? "");
  const isBundle = sAid.startsWith("b:");
  const bid = isBundle ? sAid.slice(2) : null;
  const cards = renderFourRegionCardsInnerHtml(aid, baseStCode);
  const foldHtml = isBundle
    ? renderAllRegionsFoldHtml({ bundleid: bid })
    : renderAllRegionsFoldHtml({ appid: sAid });
  return `<section class="panel-box">
    <h2>Steam 各地区价格</h2>
    <div class="reg-price-grid" data-aid="${esc(sAid)}" data-base-st="${esc(String(baseStCode ?? 1))}">${cards}</div>
    ${foldHtml}
  </section>`;
}

async function renderReleaseDetail(rawReleaseId, seq = ROUTE_SEQ) {
  const container = $("#release-detail-container");
  container.innerHTML = `<div class="empty-state">正在加载版本详情…</div>`;
  const releaseId = String(rawReleaseId ?? "").trim();
  if (!releaseId) {
    container.innerHTML = `<div class="detail-back-bar"><a href="#releases">← 返回发行版本列表</a></div><div class="empty-state">未指定要查看的版本。</div>`;
    return;
  }

  // Case A: Historical / Console / Original Edition (`ed:<workId>:<suffix>`)
  if (releaseId.startsWith("ed:")) {
    const lastColon = releaseId.lastIndexOf(":");
    const parentWid = lastColon > 3 ? releaseId.slice(3, lastColon) : "";
    let wSum = WORK_BY_ID.get(parentWid);
    if (!wSum && !VN_LOADED) {
      await ensureVnLoaded();
      if (seq !== ROUTE_SEQ) return;
      wSum = WORK_BY_ID.get(parentWid);
    }
    if (!wSum) {
      container.innerHTML = `<div class="detail-back-bar"><a href="${esc(lastListHash)}">← 返回列表</a></div><div class="empty-state">没有找到这个历史版本。</div>`;
      return;
    }
    const [detail] = await Promise.all([
      fetchWorkDetail(parentWid, wSum.shard),
      ensureAwardsLoaded(),
    ]);
    if (seq !== ROUTE_SEQ) return;
    if (!detail) {
      container.innerHTML = `<div class="detail-back-bar"><a href="#work?id=${encodeURIComponent(parentWid)}">← 返回作品页</a></div><div class="empty-state">暂时无法读取版本详情。</div>`;
      return;
    }
    const edTuple = (detail.editions ?? []).find(e => e[0] === releaseId);
    const matchOffer = (detail.offers ?? []).find(o => o.ed_id === releaseId);
    const edName = edTuple?.[1] || matchOffer?.edition || matchOffer?.name || releaseId;
    const edKind = edTuple?.[2] || "original";
    const edDate = edTuple?.[3] || (matchOffer?.year ? String(matchOffer.year) : detail.date);
    const edPlats = edTuple?.[4] || matchOffer?.systems || detail.plats || [];

    const edNameById = new Map();
    for (const ed of (detail.editions ?? [])) {
      if (ed[0]) edNameById.set(ed[0], ed[1]);
    }
    const allWorkRecs = (detail.awards ?? []).map(idx => AWARDS?.records[idx]).filter(Boolean);
    const edRecs = allWorkRecs.filter(r => r[14] === releaseId);
    const otherWorkRecs = allWorkRecs.filter(r => r[14] !== releaseId);

    const pThumb = coverUrl(detail.cov || wSum.cov, "card");
    const pMono = esc(monogramText(detail.t));
    const parentWorkCard = `<section class="panel-box">
      <h2>所属作品</h2>
      <div class="rel-works-grid">
        <article class="rel-work-card${wSum.noms > 0 ? " is-awarded" : ""}">
          <div class="rel-work-head">
            <a href="#work?id=${encodeURIComponent(parentWid)}" class="rel-work-thumb">
              ${pThumb ? `<img src="${esc(pThumb)}" data-mono="${pMono}" alt="" loading="lazy" referrerpolicy="no-referrer" style="width:100%;height:100%;object-fit:cover;border-radius:5px">` : pMono}
            </a>
            <div class="rel-work-body">
              <div class="rel-work-title-line">
                <span class="badge badge-ver">所属作品</span>
                <a href="#work?id=${encodeURIComponent(parentWid)}">${esc(detail.t)}</a>
                ${wSum.year ? `<small style="color:#64748b">(${wSum.year})</small>` : ""}
              </div>
              ${(detail.en || detail.orig) ? `<div style="font-size:0.76rem;color:#64748b">${esc(detail.en || detail.orig)}</div>` : ""}
              <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;margin-top:2px">
                ${awardBadgeHtml(wSum.wins, wSum.noms, wSum.awMask) || `<span style="font-size:0.75rem;color:#64748b">暂无奖项记录</span>`}
                ${ballotOwnedPillHtml(wSum)}
                <a class="release-detail-link" href="#work?id=${encodeURIComponent(parentWid)}">查看作品页 →</a>
              </div>
              ${wSum.hl?.length ? `<div style="font-size:0.76rem;color:#475569;margin-top:2px">${esc(wSum.hl.join(" · "))}</div>` : ""}
            </div>
          </div>
        </article>
      </div>
    </section>`;

    const siblingTable = renderVersionsComparisonTable(detail, releaseId);
    let edAwardsHtml = "";
    if (edRecs.length) {
      const { groupsHtml, winCnt, nomCnt } = renderAwardGroupsHtml(edRecs, edNameById);
      edAwardsHtml = `<section class="panel-box">
        <h2>这个版本的奖项记录 (${edRecs.length} 项)</h2>
        <div class="award-summary-bar">
          <span class="badge badge-ver">归属本版本</span>
          ${winCnt > 0 ? `<span class="badge badge-gold">🏆 获奖 ×${winCnt}</span>` : ""}
          ${nomCnt > 0 ? `<span class="badge badge-nom">提名 ×${nomCnt}</span>` : ""}
        </div>
        ${groupsHtml}
      </section>`;
    }
    let otherAwardsHtml = "";
    if (otherWorkRecs.length) {
      const { groupsHtml } = renderAwardGroupsHtml(otherWorkRecs, edNameById);
      otherAwardsHtml = `<section class="panel-box">
        <h2>《${esc(detail.t)}》的其他奖项记录 (${otherWorkRecs.length} 项)</h2>
        ${groupsHtml}
      </section>`;
    }

    container.innerHTML = `
      <div class="detail-back-bar">
        <a href="#work?id=${encodeURIComponent(parentWid)}">← 返回《${esc(detail.t)}》</a>
        <span style="margin:0 8px;color:#cbd5e1">|</span>
        <a href="#releases">浏览全部发行版本</a>
      </div>
      <div class="detail-hero">
        ${renderHeroCoverBoxHtml(edTuple?.[5] || matchOffer?.cov || detail.cov || wSum.cov, edName, detail, detail.cov || wSum.cov)}
        <div class="detail-main-info">
          <div style="margin-bottom:6px"><span class="badge badge-ver">历史与主机版本</span></div>
          <h1>${esc(edName)}</h1>
          <p class="detail-subtitles">所属作品：<a href="#work?id=${encodeURIComponent(parentWid)}"><strong>${esc(detail.t)}</strong></a>${detail.en && detail.en !== detail.t ? ` (${esc(detail.en)})` : ""}</p>
          <div class="detail-badges">
            <span class="badge badge-subtle">${esc(EDITION_KIND_LABELS[edKind] || edKind)}</span>
            ${edRecs.length ? `<span class="badge badge-gold">本版本关联奖项 ×${edRecs.length}</span>` : ""}
            ${edPlats.map(p => `<span class="badge badge-console-ext">${esc(p)}</span>`).join("")}
          </div>
          <dl class="kv-grid">
            <div><dt>发行日期</dt><dd>${esc(String(edDate || "日期不详").replace(/T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?$/i, ""))}</dd></div>
            <div><dt>版本类型</dt><dd>${esc(EDITION_KIND_LABELS[edKind] || edKind)}</dd></div>
            <div><dt>支持平台</dt><dd>${esc(edPlats.join(" · ") || "平台不详")}</dd></div>
            <div><dt>开发团队</dt><dd>${esc((detail.devs ?? []).join("、") || "未注明")}</dd></div>
            <div><dt>发行方</dt><dd>${esc((detail.pubs ?? []).join("、") || "未注明")}</dd></div>
          </dl>
        </div>
      </div>
      <div class="detail-panels">
        ${parentWorkCard}
        ${siblingTable ? `<section class="panel-box"><h2>《${esc(detail.t)}》的其他发行版本</h2>${siblingTable}</section>` : ""}
        ${edAwardsHtml}
        ${otherAwardsHtml}
        ${renderRelatedWorksSection(detail.rel_works)}
      </div>
    `;
    return;
  }

  // Case B: Concrete Digital Store Release (`steam:app:...`, `nintendo_eshop:...`, `gog:...`, etc.)
  await Promise.all([ensureReleasesLoaded(), ensureAwardsLoaded()]);
  if (seq !== ROUTE_SEQ) return;
  let normId = releaseId;
  if (/^steam:\d+$/.test(normId)) normId = `steam:app:${normId.slice(6)}`;
  let rel = RELEASE_BY_ID.get(normId) || null;
  let relSteamAid = null;

  if (normId.startsWith("steam:bundle:")) {
    if (!rel && !BUNDLES_LOADED) {
      await ensureSteamBundlesLoaded();
      if (seq !== ROUTE_SEQ) return;
      rel = RELEASE_BY_ID.get(normId) || null;
    }
  } else if (normId.startsWith("steam:app:")) {
    const parsedAid = Number(normId.slice(10));
    if (Number.isInteger(parsedAid) && parsedAid > 0) {
      relSteamAid = parsedAid;
      const [shRel, liveBatch] = await Promise.all([
        rel ? Promise.resolve(rel) : lookupSteamShardRelease(parsedAid),
        fetchEdgeLiveItems([parsedAid], true, false),
      ]);
      if (seq !== ROUTE_SEQ) return;
      const liveRec = liveBatch?.[parsedAid] || EDGE_DELTA_APPS.get(parsedAid) || null;
      if (!rel) {
        rel = shRel || buildReleaseFromEdgeObj(parsedAid, liveRec);
      }
      if (rel && liveRec) {
        if (liveRec.zh && rel.isShardedSteam) {
          rel.name = liveRec.zh;
          if (liveRec.nm && liveRec.nm !== liveRec.zh) rel.secName = liveRec.nm;
        }
        if (!rel.year && liveRec.yr) rel.year = liveRec.yr;
        if (liveRec.hd && (!rel.cov || rel.cov === `st:${parsedAid}`)) {
          rel.cov = `st:${parsedAid}/${liveRec.hd}`;
        }
      }
    }
  }

  if (!rel) {
    container.innerHTML = `<div class="detail-back-bar"><a href="#releases">← 返回发行版本列表</a></div><div class="empty-state">没有找到这个发行版本。</div>`;
    return;
  }

  const linkedWorks = [];
  for (const wid of rel.workIds) {
    let w = WORK_BY_ID.get(wid);
    if (!w && !VN_LOADED) {
      await ensureVnLoaded();
      if (seq !== ROUTE_SEQ) return;
      w = WORK_BY_ID.get(wid);
    }
    if (w) linkedWorks.push(w);
  }
  const workDetails = await Promise.all(linkedWorks.slice(0, 12).map(w => fetchWorkDetail(w.id, w.shard)));
  if (seq !== ROUTE_SEQ) return;
  const primaryWork = linkedWorks[0] || null;
  const primaryDetail = workDetails[0] || null;

  const [kindLbl, kindCls] = RELEASE_KIND_BADGES[rel.kind] || ["发行版本", "badge-subtle"];
  const storeName = CATALOG.stores[rel.store] || rel.store;

  const isComp = Boolean((rel.prodFlags & 4) || linkedWorks.length > 1);
  const isDlcPkg = Boolean(rel.prodFlags & 1);
  const isMusicPkg = Boolean(rel.prodFlags & 2);
  const pkgDesc = isComp
    ? `多作品合集（本站收录其中 ${linkedWorks.length} 部）`
    : isMusicPkg
      ? "游戏原声带"
      : isDlcPkg
        ? (rel.kind === "game" ? "本作在 Steam 作为 DLC 发售" : "附加内容 (DLC)")
        : (OFFER_KIND_LABELS[rel.kind] || "游戏本体");

  const ownBadge = rel.ownSt === "owned"
    ? (rel.shareMode !== "none"
      ? `<span class="badge badge-share">✓ 已拥有 · ★ ${esc(SHARE_LABELS[rel.shareMode] || "可共享")}</span>`
      : `<span class="badge badge-owned">✓ 已拥有</span>`)
    : rel.ownSt === "borrowed_family"
      ? `<span class="badge badge-subtle">家庭共享借入</span>`
      : `<span class="badge badge-subtle">未拥有</span>`;

  const ownDetailLine = rel.ownSt === "owned"
    ? `${formatAcqLabel(rel.acqAt, rel.acqOrd, rel.acqPrec, false)}${rel.shareMode !== "none" ? ` · 支持 ${SHARE_LABELS[rel.shareMode] || rel.shareMode}` : ""}`
    : rel.ownSt === "borrowed_family"
      ? "通过 Steam 家庭共享借入"
      : "尚未收藏";

  const stPill = releaseStoreBadgeHtml(rel, false);
  const regionCardsHtml = rel.store === "steam" && rel.extId ? renderReleaseFourRegionCards(rel.extId, rel.saleCode) : "";

  // Contained / Parent Works Section
  let containedWorksHtml = "";
  if (linkedWorks.length) {
    const cwCards = linkedWorks.map((w, idx) => {
      const wd = workDetails[idx];
      const matchOff = wd?.offers?.find(o => o.rid === rel.id);
      const roleTag = rel.kind === "soundtrack"
        ? "所属作品"
        : rel.kind.startsWith("dlc")
          ? (w.id === primaryWork?.id && wd?.kind !== "game" ? "对应资料片" : "所属作品")
          : matchOff?.role === "included_work"
            ? "收录作品"
            : idx === 0
              ? "对应游戏"
              : "收录作品";
      const wThumb = coverUrl(w.cov, "card");
      const wMono = esc(monogramText(w.title));
      return `<article class="rel-work-card${w.noms > 0 ? " is-awarded" : ""}">
        <div class="rel-work-head">
          <a href="#work?id=${encodeURIComponent(w.id)}" class="rel-work-thumb">
            ${wThumb ? `<img src="${esc(wThumb)}" data-mono="${wMono}" alt="" loading="lazy" referrerpolicy="no-referrer" style="width:100%;height:100%;object-fit:cover;border-radius:5px">` : wMono}
          </a>
          <div class="rel-work-body">
            <div class="rel-work-title-line">
              <span class="badge badge-ver">${esc(roleTag)}</span>
              <a href="#work?id=${encodeURIComponent(w.id)}">${esc(w.title)}</a>
              ${w.year ? `<small style="color:#64748b">(${w.year})</small>` : ""}
            </div>
            ${w.subtitle || w.dev ? `<div style="font-size:0.76rem;color:#64748b">${esc([w.subtitle, w.dev].filter(Boolean).join(" · "))}</div>` : ""}
            <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;margin-top:2px">
              ${awardBadgeHtml(w.wins, w.noms, w.awMask) || `<span style="font-size:0.75rem;color:#64748b">暂无奖项记录</span>`}
              ${ballotOwnedPillHtml(w)}
              <a class="release-detail-link" href="#work?id=${encodeURIComponent(w.id)}">查看作品页 →</a>
            </div>
            ${w.hl?.length ? `<div style="font-size:0.76rem;color:#475569;margin-top:2px">${esc(w.hl.join(" · "))}</div>` : ""}
          </div>
        </div>
      </article>`;
    }).join("");
    const cwHeading = linkedWorks.length > 1 ? `收录作品 (${linkedWorks.length} 部)` : "所属作品";
    containedWorksHtml = `<section class="panel-box">
      <h2>${esc(cwHeading)}</h2>
      <div class="rel-works-grid">${cwCards}</div>
    </section>`;
  }

  // Sibling Versions Table (from primaryDetail)
  let siblingVersionsHtml = "";
  if (primaryDetail) {
    if (rel.kind === "game") {
      const sibTable = renderVersionsComparisonTable(primaryDetail, rel.id);
      if (sibTable) {
        siblingVersionsHtml = `<section class="panel-box">
          <h2>《${esc(primaryDetail.t)}》的其他发行版本</h2>
          ${sibTable}
        </section>`;
      }
    } else if (primaryDetail.addons?.length) {
      siblingVersionsHtml = `<section class="panel-box">
        <h2>《${esc(primaryDetail.t)}》的其他 DLC 与原声带 (${primaryDetail.addons.length} 项)</h2>
        <div class="data-table-wrap"><table class="data-table">
          <thead><tr><th>名称</th><th>类型</th><th>年份</th><th>当前价格</th><th>收藏状态</th><th>链接</th></tr></thead>
          <tbody>${renderDetailAddonRows(primaryDetail.addons.slice(0, 40), rel.id)}</tbody>
        </table></div>
      </section>`;
    }
  }

  // Awards of Contained Work(s) + Lineage Honors
  let relAwardsHtml = "";
  if (primaryDetail?.awards?.length && AWARDS && rel.kind === "game") {
    const edNameById = new Map();
    for (const ed of (primaryDetail.editions ?? [])) {
      if (ed[0]) edNameById.set(ed[0], ed[1]);
    }
    const rawRecs = primaryDetail.awards.map(idx => AWARDS.records[idx]).filter(Boolean);
    const { groupsHtml, winCnt, nomCnt, mentionCnt, seriesCount } = renderAwardGroupsHtml(rawRecs, edNameById);
    relAwardsHtml = `<section class="panel-box">
      <h2>《${esc(primaryDetail.t)}》的获奖与提名记录 (${rawRecs.length} 项)</h2>
      <div class="award-summary-bar">
        <span>涉及 <strong>${seriesCount}</strong> 个奖项系列：</span>
        ${winCnt > 0 ? `<span class="badge badge-gold">🏆 获奖 / 榜首 ×${winCnt}</span>` : ""}
        ${nomCnt > 0 ? `<span class="badge badge-nom">提名 / 入围 ×${nomCnt}</span>` : ""}
        ${mentionCnt > 0 ? `<span class="badge badge-mention">荣誉提及 / 推荐 ×${mentionCnt}</span>` : ""}
      </div>
      ${groupsHtml}
    </section>`;
  }

  const lineageHtml = primaryDetail?.rel_works?.length
    ? renderRelatedWorksSection(primaryDetail.rel_works, `《${primaryDetail.t}》的相关作品与获奖记录`)
    : "";

  const extIdLabel = rel.extId
    ? (rel.store === "steam"
      ? (String(rel.extId).startsWith("b:") ? `Bundle ${String(rel.extId).slice(2)}` : `AppID ${rel.extId}`)
      : rel.extId)
    : "";

  container.innerHTML = `
    <div class="detail-back-bar">
      <a href="${esc(lastListHash.startsWith("#release") ? "#releases" : lastListHash)}">← 返回上一页</a>
      ${primaryWork ? `<span style="margin:0 8px;color:#cbd5e1">|</span><a href="#work?id=${encodeURIComponent(primaryWork.id)}">查看《${esc(primaryWork.title)}》 →</a>` : ""}
    </div>
    <div class="detail-hero">
      ${renderHeroCoverBoxHtml(rel.cov, rel.name, primaryDetail || primaryWork, primaryDetail?.cov || primaryWork?.cov)}
      <div class="detail-main-info">
        <div style="margin-bottom:6px;display:flex;gap:6px;flex-wrap:wrap;align-items:center">
          <span class="badge ${kindCls}">${esc(kindLbl)}</span>
          ${isComp ? `<span class="badge badge-lineage">多作品合集</span>` : ""}
          <span class="badge badge-subtle">${esc(storeName)}</span>
        </div>
        <h1>${esc(rel.name)}</h1>
        ${rel.secName && rel.secName !== rel.name ? `<p class="detail-subtitles">${esc(rel.secName)}</p>` : ""}
        <div class="detail-badges">
          ${ownBadge}
          ${stPill}
          ${relSteamAid && LIVE_CCU_BY_AID.has(relSteamAid) && LIVE_CCU_BY_AID.get(relSteamAid) > 0 ? `<span class="live-ccu-badge"><span class="live-ccu-dot"></span>当前在线 ${fmtNum(LIVE_CCU_BY_AID.get(relSteamAid))} 人</span>` : ""}
          ${rel.deck === "verified" ? `<span class="badge badge-deck">Steam Deck 已验证</span>` : rel.deck === "playable" ? `<span class="badge badge-subtle">Steam Deck 可玩</span>` : ""}
          ${rel.spct != null ? `<span class="badge badge-subtle">Steam 好评率 ${rel.spct}%（${fmtNum(rel.scnt)} 篇评测）</span>` : ""}
          ${rel.url ? `<a class="badge badge-steam-link" href="${esc(rel.url)}" target="_blank" rel="noopener noreferrer">前往商店页 ↗</a>` : ""}
        </div>
        <dl class="kv-grid">
          <div><dt>商店与商品编号</dt><dd>${esc(storeName)}${extIdLabel ? ` · ${esc(extIdLabel)}` : ""}</dd></div>
          <div><dt>发售年份</dt><dd>${esc(rel.year ?? "年份不详")}</dd></div>
          <div><dt>支持系统</dt><dd>${esc(rel.systems.join(" · ") || "系统不详")}</dd></div>
          <div style="grid-column: 1 / -1"><dt>发售类型</dt><dd>${esc(pkgDesc)}</dd></div>
          <div style="grid-column: 1 / -1"><dt>收藏状态</dt><dd class="owned-kv-highlight">${esc(ownDetailLine)}</dd></div>
        </dl>
      </div>
    </div>
    <div class="detail-panels">
      ${regionCardsHtml}
      ${containedWorksHtml}
      ${siblingVersionsHtml}
      ${relAwardsHtml}
      ${lineageHtml}
    </div>
  `;
}

/* ==================== ROUTER & INTERACTIVE WIRING ==================== */

let ROUTE_SEQ = 0;

function navigate(view, params = new URLSearchParams(), replace = false) {
  const qs = params.toString();
  const nextHash = `#${view}${qs ? `?${qs}` : ""}`;
  if (replace) {
    history.replaceState(null, "", nextHash);
    void route(true);
  } else if (location.hash === nextHash) {
    void route(false);
  } else {
    location.hash = nextHash;
  }
}

async function route(keepScroll = false) {
  const seq = ++ROUTE_SEQ;
  const raw = location.hash.slice(1) || "works";
  const [rawViewName, queryStr = ""] = raw.split("?");
  const params = new URLSearchParams(queryStr);

  if (params.get("reg") && REGION_META[params.get("reg")]) {
    activeRegion = params.get("reg");
    localStorage.setItem("ga_region", activeRegion);
    updateRegionUI();
  }

  let view = rawViewName;
  if (!["works", "catalog", "releases", "awards", "collection", "work", "release"].includes(view)) {
    view = "works";
  }

  const isBrowserView = view === "works" || view === "catalog" || view === "releases";
  const resolvedMode = isBrowserView ? parseFacetsFromParams(view, params).mode : null;
  const activeNavKey = isBrowserView ? resolvedMode : (view === "release" ? "releases" : view === "work" ? "works" : view);

  $("#view-catalog").hidden = !isBrowserView;
  $("#view-awards").hidden = view !== "awards";
  $("#view-collection").hidden = view !== "collection";
  $("#view-work").hidden = view !== "work";
  $("#view-release").hidden = view !== "release";

  $$(".main-nav a").forEach(a => {
    if (a.dataset.nav === activeNavKey) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });

  if (isBrowserView) {
    await renderUnifiedBrowser(view, params, seq);
  } else if (view === "awards") {
    await ensureAwardsLoaded();
    if (seq !== ROUTE_SEQ) return;
    if (params.get("mode") === "pools" || params.get("pool")) {
      await ensurePoolsLoaded();
      if (seq !== ROUTE_SEQ) return;
    }
    renderAwardsView(params);
  } else if (view === "collection") {
    await ensureCollectionLoaded();
    if (seq !== ROUTE_SEQ) return;
    renderCollectionView(params);
  } else if (view === "work") {
    await renderWorkDetail(params.get("id") || "", seq);
    if (seq === ROUTE_SEQ) {
      const wf = $("#work-detail-container .all-regions-fold");
      if (wf) void loadAllRegionsIntoFold(wf);
    }
  } else if (view === "release") {
    await renderReleaseDetail(params.get("id") || "", seq);
    if (seq === ROUTE_SEQ) {
      const rf = $("#release-detail-container .all-regions-fold");
      if (rf) void loadAllRegionsIntoFold(rf);
    }
  }

  if (seq !== ROUTE_SEQ) return;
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
    for (const w of MAINSTREAM_WORKS) {
      WORK_BY_ID.set(w.id, w);
      for (const s of w.stAll) {
        if (s[0]) WORK_BY_STEAM_AID.set(Number(s[0]), w);
      }
    }
    initCatalogFilters();
    $("#btn-live-sync")?.addEventListener("click", () => void triggerManualLiveSync());

    // Global 40-region compact dropdown picker
    const regPicker = $("#region-picker");
    const regTrigger = $("#btn-region-trigger");
    const regPopover = $("#region-popover");
    const regFilterQ = $("#region-filter-q");
    const closeRegPopover = () => {
      if (!regPopover || regPopover.hidden) return;
      regPopover.hidden = true;
      regTrigger?.setAttribute("aria-expanded", "false");
    };
    regTrigger?.addEventListener("click", e => {
      e.stopPropagation();
      const willOpen = Boolean(regPopover?.hidden);
      if (regPopover) regPopover.hidden = !willOpen;
      regTrigger.setAttribute("aria-expanded", String(willOpen));
      if (willOpen && regFilterQ) {
        regFilterQ.value = "";
        renderRegionPickerLists("");
      }
    });
    regFilterQ?.addEventListener("input", e => {
      renderRegionPickerLists(e.target.value);
    });
    regPopover?.addEventListener("click", e => {
      const btn = e.target.closest("button[data-region]");
      if (!btn || !REGION_META[btn.dataset.region]) return;
      activeRegion = btn.dataset.region;
      localStorage.setItem("ga_region", activeRegion);
      closeRegPopover();
      updateRegionUI();
      if (!$("#view-catalog").hidden && ACTIVE_FACETS) {
        pushFacetState();
      } else {
        const rawH = location.hash.slice(1) || "works";
        const [vName, qStr = ""] = rawH.split("?");
        const hp = new URLSearchParams(qStr);
        if (hp.has("reg")) {
          if (activeRegion && activeRegion !== "cn") hp.set("reg", activeRegion);
          else hp.delete("reg");
          const nq = hp.toString();
          history.replaceState(null, "", `#${vName}${nq ? `?${nq}` : ""}`);
        }
        void route(true);
      }
    });
    document.addEventListener("click", e => {
      if (regPopover && !regPopover.hidden && !regPicker?.contains(e.target)) {
        closeRegPopover();
      }
    });
    document.addEventListener("keydown", e => {
      if (e.key === "Escape") closeRegPopover();
    });
    document.addEventListener("toggle", e => {
      const el = e.target;
      if (el instanceof HTMLDetailsElement && el.classList.contains("all-regions-fold") && el.open) {
        void loadAllRegionsIntoFold(el);
      }
    }, true);

    // Facet drawer toggle & facet pill handlers
    $("#btn-toggle-facets").addEventListener("click", () => {
      facetDrawerOpen = !facetDrawerOpen;
      $("#facet-drawer").hidden = !facetDrawerOpen;
      $("#btn-toggle-facets").setAttribute("aria-expanded", String(facetDrawerOpen));
    });

    $("#facet-drawer").addEventListener("click", e => {
      const pill = e.target.closest("button.fpill");
      if (!pill || !ACTIVE_FACETS) return;
      if (pill.id === "f-include-vn") {
        ACTIVE_FACETS.incVn = !ACTIVE_FACETS.incVn;
        pushFacetState();
        return;
      }
      if (pill.dataset.rkind !== undefined) {
        const rk = pill.dataset.rkind;
        if (rk === "") {
          ACTIVE_FACETS.rkinds.clear();
        } else {
          if (ACTIVE_FACETS.rkinds.has(rk)) ACTIVE_FACETS.rkinds.delete(rk);
          else ACTIVE_FACETS.rkinds.add(rk);
          if (ACTIVE_FACETS.rkinds.size >= VALID_RKINDS.length) ACTIVE_FACETS.rkinds.clear();
        }
        pushFacetState();
        return;
      }
      if (pill.dataset.qual) {
        const qk = pill.dataset.qual;
        if (ACTIVE_FACETS.quals.has(qk)) {
          ACTIVE_FACETS.quals.delete(qk);
        } else {
          const fam = qk.startsWith("mc_") ? "mc_" : qk.startsWith("oc_") ? "oc_" : qk.startsWith("vndb_") ? "vndb_" : "";
          if (fam) {
            for (const ex of [...ACTIVE_FACETS.quals]) {
              if (ex.startsWith(fam)) ACTIVE_FACETS.quals.delete(ex);
            }
          }
          ACTIVE_FACETS.quals.add(qk);
        }
        pushFacetState();
        return;
      }
      const group = pill.closest("[data-facet]");
      if (group) {
        const fk = group.dataset.facet;
        const val = pill.dataset.val;
        ACTIVE_FACETS[fk] = (ACTIVE_FACETS[fk] === val && val !== "") ? "" : val;
        pushFacetState();
      }
    });

    $("#f-award-series").addEventListener("change", e => { if (ACTIVE_FACETS) { ACTIVE_FACETS.series = e.target.value; pushFacetState(); } });
    $("#f-domain").addEventListener("change", e => { if (ACTIVE_FACETS) { ACTIVE_FACETS.dom = e.target.value; pushFacetState(); } });
    $("#f-genre").addEventListener("change", e => { if (ACTIVE_FACETS) { ACTIVE_FACETS.genre = e.target.value; pushFacetState(); } });
    $("#f-year").addEventListener("change", e => { if (ACTIVE_FACETS) { ACTIVE_FACETS.year = e.target.value; pushFacetState(); } });
    $("#f-system").addEventListener("change", e => { if (ACTIVE_FACETS) { ACTIVE_FACETS.system = e.target.value; pushFacetState(); } });

    let qTimer;
    const catQ = $("#cat-q");
    catQ.addEventListener("input", e => {
      if (e.isComposing) return;
      clearTimeout(qTimer);
      qTimer = setTimeout(() => {
        if (ACTIVE_FACETS) { ACTIVE_FACETS.q = catQ.value; pushFacetState(); }
      }, 160);
    });
    catQ.addEventListener("compositionend", () => {
      if (ACTIVE_FACETS) { ACTIVE_FACETS.q = catQ.value; pushFacetState(); }
    });
    $("#cat-sort").addEventListener("change", e => {
      if (ACTIVE_FACETS) { ACTIVE_FACETS.sort = e.target.value; pushFacetState(); }
    });

    $$("[data-layout]").forEach(btn => btn.addEventListener("click", () => {
      currentLayout = btn.dataset.layout;
      $$("[data-layout]").forEach(b => b.classList.toggle("active", b.dataset.layout === currentLayout));
      void route(true);
    }));

    $$("[data-award-mode]").forEach(btn => btn.addEventListener("click", () => {
      const m = btn.dataset.awardMode;
      const next = new URLSearchParams();
      if (m === "explorer" || m === "pools") next.set("mode", m);
      navigate("awards", next, false);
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

    const plForm = $("#pool-form");
    plForm.elements.q.addEventListener("input", e => {
      if (e.isComposing) return;
      clearTimeout(qTimer);
      qTimer = setTimeout(() => syncPoolsFromForm("q"), 160);
    });
    plForm.addEventListener("change", e => { if (e.target.name !== "q") syncPoolsFromForm(e.target.name); });
    plForm.addEventListener("submit", e => e.preventDefault());
    plForm.addEventListener("reset", e => {
      e.preventDefault();
      navigate("awards", new URLSearchParams("mode=pools"), false);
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
    void initEdgeBootstrap();
  } catch {
    $("#cat-results").innerHTML = `<div class="empty-state">暂时无法加载页面数据，请刷新重试。</div>`;
  }
}

void boot();
