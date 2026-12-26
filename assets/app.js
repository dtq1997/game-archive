import { coverUrl, fallbackCoverUrl, isPortraitHint, coverMediaRole, iconUrl, monogramText } from "./cdn.js?v=20261203-1";
import { initScoring, seedBootScores, attachVnVotes, hasScoringConfig, isValidScoringConfig, getWorkRankScore, getWorkRatingScore, computeReleaseRatingScore } from "./scoring.js?v=20261226-r15";

const ASSET_VER = (() => {
  try {
    return new URL(import.meta.url).searchParams.get("v") || "";
  } catch {
    return "";
  }
})();

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtNum = n => Number(n ?? 0).toLocaleString("zh-CN");
const normSearch = s => String(s ?? "").normalize("NFKC").toLowerCase().trim();
const ZH_COLLATOR = typeof Intl !== "undefined" ? new Intl.Collator("zh-CN") : null;
const cmpZh = (a, b) => ZH_COLLATOR
  ? ZH_COLLATOR.compare(String(a || ""), String(b || ""))
  : String(a || "").localeCompare(String(b || ""), "zh-CN");

function offerInfoSig(inf) {
  if (!inf) return "";
  return `${inf.status || ""}|${inf.localStatus || ""}|${inf.priceKind || ""}|${inf.finalVal ?? ""}|${inf.discPct ?? ""}|${inf.mktNote || ""}|${inf.onlyHere ? 1 : 0}|${inf.isCatalogFallback ? 1 : 0}|${inf.livePendingOrFailed ? 1 : 0}`;
}

function workSearchText(w) {
  if (!w) return "";
  if (w._search != null) return w._search;
  if (w.search != null) {
    w._search = w.search;
    return w._search;
  }
  const parts = w._searchParts
    ? [...w._searchParts]
    : [w.title, w.subtitle, w.dev, ...(w.hl ?? []), ...(w.poolTags ?? []), ...(w.genres ?? []), ...(w.plats ?? [])];
  if (w.taxSet?.size && TAXON_BY_ID.size) {
    for (const tid of w.taxSet) {
      const n = TAXON_BY_ID.get(tid);
      if (n && n.facet !== "device") parts.push(n.nameZh, n.shortZh, n.nameEn);
    }
  }
  w._search = normSearch(parts.filter(Boolean).join(" "));
  return w._search;
}

function releaseSearchText(rel) {
  if (!rel) return "";
  if (rel._search != null) return rel._search;
  if (rel.search != null) {
    rel._search = rel.search;
    return rel._search;
  }
  const parts = rel._searchParts
    ? rel._searchParts
    : [rel.name, rel.secName, rel.extId, ...(rel.allWorks || []).slice(0, 4).flatMap(w => [w.title, w.subtitle, w.dev])];
  rel._search = normSearch(parts.filter(Boolean).join(" "));
  return rel._search;
}

const GLOBAL_REGIONS_LIST = [
  { code: "cn", cc: "CN", cur: "CNY", name: "中国大陆", sym: "¥", idx: 4, shift: 0, whole: false, aliases: "国区 大陆 人民币 rmb" },
  { code: "hk", cc: "HK", cur: "HKD", name: "中国香港", sym: "HK$", idx: 5, shift: 2, whole: false, aliases: "港区 香港 港币" },
  { code: "tw", cc: "TW", cur: "TWD", name: "中国台湾", sym: "NT$", idx: -1, shift: -1, whole: true, aliases: "台区 台湾 新台币" },
  { code: "jp", cc: "JP", cur: "JPY", name: "日本", sym: "JP¥", idx: 6, shift: 4, whole: true, aliases: "日区 日元" },
  { code: "kr", cc: "KR", cur: "KRW", name: "韩国", sym: "₩", idx: -1, shift: -1, whole: true, aliases: "韩区 韩元" },
  { code: "us", cc: "US", cur: "USD", name: "美国", sym: "$", idx: 7, shift: 6, whole: false, aliases: "美区 美元" },
  { code: "eu", cc: "DE", cur: "EUR", name: "欧元区（德国）", sym: "€", idx: -1, shift: -1, whole: false, aliases: "欧洲 德国 欧元 eu de" },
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
  { code: "se", cc: "SE", cur: "SEK", name: "瑞典", sym: "kr", idx: -1, shift: -1, whole: false, aliases: "瑞典克朗 北欧" },
  { code: "dk", cc: "DK", cur: "DKK", name: "丹麦", sym: "kr", idx: -1, shift: -1, whole: false, aliases: "丹麦克朗 北欧" },
  { code: "pl", cc: "PL", cur: "PLN", name: "波兰", sym: "zł", idx: -1, shift: -1, whole: false, aliases: "兹罗提" },
  { code: "cz", cc: "CZ", cur: "CZK", name: "捷克", sym: "Kč", idx: -1, shift: -1, whole: false, aliases: "捷克克朗" },
  { code: "hu", cc: "HU", cur: "EUR", name: "匈牙利", sym: "€", idx: -1, shift: -1, whole: false, aliases: "福林 huf" },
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
const WHOLE_UNIT_CURS = new Set([
  ...GLOBAL_REGIONS_LIST.filter(r => r.whole).map(r => r.cur),
  "ARS",
  "HUF",
]);
const REGION_KEYS = ["cn", "hk", "jp", "us"];
const QUICK_REGION_KEYS = ["cn", "hk", "tw", "jp", "us", "eu", "gb", "kr", "pl", "no", "tr", "ar"];
const STEAM_EUR_FALLBACK_REGS = new Set(["se", "dk", "cz", "hu"]);
const STEAM_NATIVE_REGS = new Set(GLOBAL_REGIONS_LIST.map(r => r.code).filter(c => !STEAM_EUR_FALLBACK_REGS.has(c)));
const SWITCH_NATIVE_REGS = new Set([
  "hk", "tw", "jp", "kr",
  "us", "ca", "mx", "br", "ar", "cl", "co", "pe",
  "eu", "gb", "au", "nz", "pl", "no", "se", "dk", "cz", "hu", "ch", "za", "il",
]);
const SWITCH_UNINTEGRATED_OFFICIAL = new Set(["sg", "my", "th"]);
const SWITCH_CUR_BY_REG = { ar: "ARS" };
const effSteamLiveReg = rk => (STEAM_NATIVE_REGS.has(rk) ? rk : "eu");
const NSO_CLASSIC_EXT_RE = /^(?:CLV-|HVC-|[SNAMDCGV]-\d{3,5})/i;
let activeRegStoreFilter = "";
let ALLREG_REQ_SEQ = 0;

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
  ranked: "榜单名次",
  jury_selection: "评审推荐",
  honorable_mention: "荣誉提及",
};

const EDITION_KIND_LABELS = {
  original: "首发版",
  port: "平台移植版",
  remaster: "高清复刻版",
  complete_edition: "完全版或合集版",
  vr_edition: "VR 版本",
  upgrade_pack: "版本升级包",
};

const REL_LABELS = {
  remake_of: ["原作", "重制版"],
  remaster_of: ["原作", "高清复刻版"],
  prototype_of: ["早期原型", "正式版"],
  expanded_edition_of: ["原作", "扩充加强版"],
  edition_of: ["原作版本", "衍生版本"],
  compilation_of: ["收录单作", "收录合集"],
  sequel_to: ["前作", "续作"],
  prequel_to: ["本篇", "前传"],
  spinoff_of: ["本篇", "外传"],
  fandisc_of: ["本篇", "粉丝盘"],
  expansion_of: ["本体", "资料片"],
  dlc_of: ["本体", "追加内容 (DLC)"],
  orig_expansion: ["原作重制版", "原作资料片"],
  orig_sequel: ["原作重制版", "原作续作"],
  series_prev: ["系列前作", "系列后续作品"],
  soundtrack_of: ["对应作品", "游戏原声带"],
  requires: ["所基于的原作", "社区自制模组"],
  inspired_by: ["设计灵感来源", "受本作启发"],
};

const OFFER_KIND_LABELS = {
  game: "游戏本体",
  bundle: "合集或完全版",
  edition_bundle: "豪华版或套装",
  dlc_work: "独立参评 DLC",
  dlc: "追加内容",
  dlc_substantive: "扩展 DLC",
  dlc_minor: "外观道具",
  soundtrack: "游戏原声带",
  demo: "试玩版",
  other: "其他商品",
};

const RELEASE_KIND_BADGES = {
  game: ["游戏本体", "badge-steam-link"],
  dlc_substantive: ["扩展 DLC", "badge-dlc"],
  dlc: ["追加内容", "badge-dlc"],
  soundtrack: ["游戏原声带", "badge-music"],
  bundle: ["合集包", "badge-bundle"],
  dlc_minor: ["外观道具", "badge-subtle"],
  demo: ["试玩版", "badge-nom"],
  other: ["其他商品", "badge-subtle"],
};

const ADDON_KIND_BADGES = {
  dlc_substantive: ["扩展 DLC", "badge-dlc"],
  soundtrack: ["游戏原声带", "badge-music"],
  dlc_minor: ["外观道具", "badge-subtle"],
};

const DOM_KEYS = [
  "goty_grand", "design_innovation", "narrative_character", "visual_art",
  "audio_performance", "tech_engineering", "indie_impact", "genre_platform",
];
const DOM_INDEX = Object.fromEntries(DOM_KEYS.map((k, i) => [k, i]));
const DOM_SHORT_ZH = ["综合大奖", "玩法设计", "剧本角色", "美术动画", "音乐演出", "技术工程", "独立游戏 / 首作 / 社会议题", "分类奖"];

const SPEC_TAG_DEFS = [
  ["puzzle_craft", "谜题设计"],
  ["control_feel", "操控手感"],
  ["system_altctrl", "系统机制 / 特殊控制器"],
  ["interactive_music", "互动音频"],
  ["horror", "恐怖惊悚游戏"],
  ["vr_xr", "VR / XR"],
  ["tabletop_strategy", "数字桌游 / 策略游戏"],
  ["adventure_if", "互动小说 / 冒险游戏"],
  ["rpg_craft", "角色扮演游戏"],
  ["accessibility", "无障碍设计"],
  ["localization", "本地化"],
  ["underrated_youth", "被低估作品 / 少儿评选"],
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
  nintendo_nso: 8192,
  ubisoft_store: 16384,
};

const STORE_CHIP_LABELS = {
  steam: "Steam",
  itch: "itch.io",
  ubisoft_store: "Ubisoft Connect",
  gog: "GOG",
  epic: "Epic",
  web_free: "网页版或免费下载",
  nintendo_eshop: "Switch",
  nintendo_nso: "Switch 会员库",
  playstation_store: "PlayStation",
  xbox_store: "Xbox",
  mobile: "iOS / Android",
  vn_store: "DLsite 等商店",
  ea_app: "EA / PC 启动器",
  no_steam: "无 Steam 版",
  steam_lineage: "重制或续作在 Steam",
  retro_archival: "历史老主机",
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
    "cons:design_innovation": "玩法设计获 ≥2 个奖项认可",
    "cons:narrative_character": "剧本角色获 ≥2 个奖项认可",
    "cons:visual_art": "美术动画获 ≥2 个奖项认可",
    "cons:audio_performance": "音乐演出获 ≥2 个奖项认可",
    "cons:goty_grand": "综合大奖获 ≥2 个奖项认可",
    "dom:design_innovation": "类别：玩法设计",
    "dom:narrative_character": "类别：剧本角色",
    "dom:visual_art": "类别：美术动画",
    "dom:audio_performance": "类别：音乐演出",
    "dom:tech_engineering": "类别：技术工程",
    "dom:indie_impact": "类别：独立游戏 / 首作 / 社会议题",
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
    "pool:designer_lineage": "设计灵感 / 自制战役",
    ...Object.fromEntries(SPEC_TAG_DEFS.map(([k, v]) => [`tag:${k}`, `方向：${v}`])),
  },
  qual: {
    has_desc: "有作品介绍",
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
    dlc_substantive: "扩展 DLC",
    soundtrack: "游戏原声带",
    bundle: "合集包",
    dlc_minor: "外观道具",
    demo: "试玩版",
    other: "其他商品",
  },
  prod: {
    game: "单独发售",
    dlc: "作为 DLC 发售",
    comp: "收录于合集",
  },
  lang: { hans: "官方简中", hant: "官方繁中", audio: "中文配音", zh: "含中文" },
  drm: {
    free: "有无 DRM 版本",
    no_denuvo: "排除已知 Denuvo",
    offline: "排除已知全程联网",
  },
  deal: {
    low: "平史低或新史低",
    sale: "打折中",
    sale_50: "五折及以下",
    sale_75: "二五折及以下",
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
  res: {
    "grp:study": "深度报告或拆解",
    "grp:dev_talk": "GDC 等开发报告",
    "grp:design_essay": "GMTK 等视频拆解",
    "grp:monograph_canon": "典藏书目",
    "grp:som": "谜之声",
    "grp:dunkey": "游戏驴子",
    "grp:connoisseur_pick": "播主视频推荐",
    "grp:showcase_direct": "直面会 / 独立展映",
    "grp:any": "任一专题、书单或视频收录",
  },
  mp: {
    couch: "同屏本地多人",
    local_coop: "本地合作",
    local_vs: "本地对抗",
    local_coop_pure: "仅本地合作（非对抗）",
    couch_4p: "本地 4 人+",
    lan_wireless: "多机无线 / 局域网",
    remote_share: "远程同乐 / 游戏分享",
    online_coop: "在线合作",
    online_vs: "在线对战",
    single: "单人可玩",
    single_only: "纯单人作品",
  },
  dur: {
    short: "短篇 (<5h)",
    medium: "中短篇 (5–15h)",
    long: "中长篇 (15–40h)",
    xlong: "长篇 (40h+)",
    open: "无固定时长",
  },
  reach: {
    famous: "广为人知",
    known: "较有名气",
    modest: "小有名气",
    niche: "比较冷门",
    unknown: "资料不足",
  },
};

const REACH_KEY_BY_TIER = ["unknown", "niche", "modest", "known", "famous"];
const REACH_LABEL_BY_TIER = { 4: "广为人知", 3: "较有名气", 2: "小有名气", 1: "比较冷门", 0: "资料不足" };

const MP_BITS = {
  SINGLE: 1,
  COUCH: 2,
  LOCAL_COOP: 4,
  LOCAL_VS: 8,
  LAN_WIRELESS: 16,
  ONLINE: 32,
  ONLINE_COOP: 64,
  ONLINE_VS: 128,
  SPLITSCREEN: 256,
  REMOTE_SHARE: 512,
  COOP_MANDATORY: 1024,
  CROSSPLAY: 2048,
};

function matchesMpVal(packed, val) {
  if (!val) return true;
  const p = packed || 0;
  if (!p) return false;
  const m = p & 0xfff;
  const cMax = (p >> 12) & 0xf;
  if (val === "couch") return (m & MP_BITS.COUCH) !== 0;
  if (val === "local_coop") return (m & MP_BITS.LOCAL_COOP) !== 0;
  if (val === "local_vs") return (m & MP_BITS.LOCAL_VS) !== 0;
  if (val === "local_coop_pure") return (m & MP_BITS.LOCAL_COOP) !== 0 && (m & MP_BITS.LOCAL_VS) === 0;
  if (val === "couch_4p") return (m & MP_BITS.COUCH) !== 0 && cMax >= 4;
  if (val === "lan_wireless") return (m & MP_BITS.LAN_WIRELESS) !== 0;
  if (val === "remote_share") return (m & MP_BITS.REMOTE_SHARE) !== 0;
  if (val === "online_coop") return (m & MP_BITS.ONLINE_COOP) !== 0;
  if (val === "online_vs") return (m & MP_BITS.ONLINE_VS) !== 0;
  if (val === "single") return (m & MP_BITS.SINGLE) !== 0;
  if (val === "single_only") return m === MP_BITS.SINGLE;
  return true;
}

function matchesMpSets(packed, mps, xmps) {
  if (mps?.size > 0) {
    for (const v of mps) {
      if (!matchesMpVal(packed, v)) return false;
    }
  }
  if (xmps?.size > 0) {
    for (const xv of xmps) {
      if (xv === "single" && !packed) return false;
      if (matchesMpVal(packed, xv)) return false;
    }
  }
  return true;
}

function formatSwitchPlayModes(swM) {
  if (!(swM & 7)) return "";
  const arr = [];
  if (swM & 1) arr.push("TV");
  if (swM & 2) arr.push("桌面");
  if (swM & 4) arr.push("掌机");
  return arr.join(" / ");
}

function formatMpCompactBadge(mpPacked, activeMps = null) {
  const p = mpPacked || 0;
  if (!p) return "";
  const m = p & 0xfff;
  const cMax = (p >> 12) & 0xf;
  const wMax = (p >> 16) & 0xf;
  if (m & MP_BITS.COUCH) {
    const isCoop = (m & MP_BITS.LOCAL_COOP) !== 0;
    const isVs = (m & MP_BITS.LOCAL_VS) !== 0;
    const isMand = (m & MP_BITS.COOP_MANDATORY) !== 0 && !(m & MP_BITS.SINGLE);
    const cMaxDisp = cMax >= 15 ? "15+" : String(cMax);
    const wMaxDisp = wMax >= 15 ? "15+" : String(wMax);
    const cntStr = cMax >= 2 ? (isMand ? `${cMaxDisp} 人` : `1–${cMaxDisp} 人`) : "";
    let lbl = "";
    let cls = "badge-mp-both";
    if (isCoop && isVs) {
      lbl = cntStr ? `同屏合作·对抗 ${cntStr}` : "同屏合作·对抗";
      cls = "badge-mp-both";
    } else if (isCoop) {
      lbl = isMand && cMax === 2 ? "双人同屏合作" : (cntStr ? `同屏合作 ${cntStr}` : "同屏合作");
      cls = "badge-mp-coop";
    } else if (isVs) {
      lbl = cntStr ? `同屏对抗 ${cntStr}` : "同屏对抗";
      cls = "badge-mp-vs";
    } else {
      lbl = cntStr ? `同屏多人 ${cntStr}` : "同屏本地多人";
      cls = "badge-mp-both";
    }
    const tipParts = [lbl];
    if (m & MP_BITS.SPLITSCREEN) tipParts.push("支持分屏");
    if (m & MP_BITS.LAN_WIRELESS) tipParts.push(`多机无线${wMax >= 2 ? ` 2–${wMaxDisp} 人` : ""}`);
    if (m & MP_BITS.REMOTE_SHARE) tipParts.push("支持远程同乐或游戏分享");
    return `<span class="badge ${cls}" title="${esc(tipParts.join(" · "))}">${esc(lbl)}</span>`;
  }
  const mpSet = activeMps instanceof Set ? activeMps : (typeof activeMps === "string" && activeMps ? new Set([activeMps]) : null);
  if (!mpSet || !mpSet.size) return "";
  if (mpSet.has("lan_wireless") && (m & MP_BITS.LAN_WIRELESS)) {
    const wMaxDisp = wMax >= 15 ? "15+" : String(wMax);
    return `<span class="badge badge-subtle">多机无线${wMax >= 2 ? ` 2–${wMaxDisp} 人` : ""}</span>`;
  }
  if (mpSet.has("remote_share") && (m & MP_BITS.REMOTE_SHARE)) {
    return `<span class="badge badge-subtle">远程同乐 / 游戏分享</span>`;
  }
  if (mpSet.has("online_coop") && (m & MP_BITS.ONLINE_COOP)) {
    return `<span class="badge badge-subtle">在线合作</span>`;
  }
  if (mpSet.has("online_vs") && (m & MP_BITS.ONLINE_VS)) {
    return `<span class="badge badge-subtle">在线对战</span>`;
  }
  return "";
}

function formatOfferMpLine(offer, fallbackPacked = 0) {
  const p = offer?.mp ?? fallbackPacked ?? 0;
  if (!p) return "";
  const m = p & 0xfff;
  const cMin = offer?.mp_c?.[0] || ((m & MP_BITS.COOP_MANDATORY) ? 2 : 1);
  const cMax = offer?.mp_c?.[1] || ((p >> 12) & 0xf);
  const wMax = offer?.mp_w || ((p >> 16) & 0xf);
  const oMax = offer?.mp_o || 0;
  const swM = offer?.sw_m || 0;
  if (m === MP_BITS.SINGLE) {
    const parts = ["单人"];
    const swPlay = formatSwitchPlayModes(swM);
    if (swPlay) parts.push(`Switch 模式：${swPlay}`);
    return parts.join(" · ");
  }
  const parts = [];
  if (m & MP_BITS.COUCH) {
    const cnt = cMax >= 2 ? (cMin >= 2 && cMin === cMax ? `${cMax} 人` : `${cMin}–${cMax} 人`) : "多人";
    const modes = [];
    if (m & MP_BITS.LOCAL_COOP) modes.push("本地合作");
    if (m & MP_BITS.LOCAL_VS) modes.push("本地对抗");
    if (m & MP_BITS.SPLITSCREEN) modes.push("分屏");
    parts.push(`同屏本地多人 ${cnt}${modes.length ? `（${modes.join(" / ")}）` : ""}`);
  } else if (m & MP_BITS.SINGLE) {
    parts.push("单机仅 1 人");
  }
  if (m & MP_BITS.LAN_WIRELESS) {
    const isSw = offer?.store === "nintendo_eshop";
    parts.push(isSw ? `多机本地无线${wMax >= 2 ? ` 2–${wMax} 人` : ""}` : `局域网联机${wMax >= 2 ? ` 2–${wMax} 人` : ""}`);
  }
  if (m & MP_BITS.ONLINE) {
    const om = [];
    if (m & MP_BITS.ONLINE_COOP) om.push("合作");
    if (m & MP_BITS.ONLINE_VS) om.push("对战");
    parts.push(`在线${om.length ? om.join("·") : "多人"}${oMax >= 2 ? `（最多 ${oMax} 人）` : ""}`);
  }
  if (m & MP_BITS.REMOTE_SHARE) {
    if (swM & (8 | 16)) {
      const gs = [];
      if (swM & 8) gs.push("本地游戏分享");
      if (swM & 16) gs.push("语音游戏分享");
      parts.push(`Switch 2 ${gs.join(" / ")}`);
    } else {
      parts.push("Steam 远程同乐");
    }
  }
  if (m & MP_BITS.CROSSPLAY) parts.push("跨平台联机");
  const swPlay = formatSwitchPlayModes(swM);
  if (swPlay) parts.push(`Switch 模式：${swPlay}`);
  return parts.join(" · ");
}

function renderWorkMpSideCard(detail) {
  const mp = detail?.mp;
  if (!mp || ((mp.m || 0) & ~MP_BITS.SINGLE) === 0) return "";
  const m = mp.m || 0;
  const rows = Array.isArray(mp.rows) ? mp.rows : [];
  const hasSwGameShare = rows.some(r => ((r[7] || 0) & (8 | 16)) !== 0);
  const hasSteamRemote = rows.some(r => r[0] === "steam" && ((r[2] || 0) & MP_BITS.REMOTE_SHARE) !== 0);

  const verdictPills = [];
  if (m & MP_BITS.COUCH) {
    const isCoop = (m & MP_BITS.LOCAL_COOP) !== 0;
    const isVs = (m & MP_BITS.LOCAL_VS) !== 0;
    const isMand = (m & MP_BITS.COOP_MANDATORY) !== 0 && !(m & MP_BITS.SINGLE);
    if (isCoop) verdictPills.push(`<span class="badge badge-mp-coop">${isMand ? "仅限双人合作" : "本地合作"}</span>`);
    if (isVs) verdictPills.push(`<span class="badge badge-mp-vs">本地对抗</span>`);
    if (!isCoop && !isVs) verdictPills.push(`<span class="badge badge-mp-both">同屏本地多人</span>`);
    if (m & MP_BITS.SPLITSCREEN) verdictPills.push(`<span class="badge badge-subtle">支持分屏</span>`);
  } else if (m & MP_BITS.LAN_WIRELESS) {
    verdictPills.push(`<span class="badge badge-subtle">无单机同屏 · 需多机无线</span>`);
  } else if (m & MP_BITS.ONLINE) {
    const om = [];
    if (m & MP_BITS.ONLINE_COOP) om.push("在线合作");
    if (m & MP_BITS.ONLINE_VS) om.push("在线对战");
    verdictPills.push(`<span class="badge badge-subtle">${om.length ? om.join(" · ") : "仅在线多人"}</span>`);
  }
  if (m & MP_BITS.REMOTE_SHARE) {
    if (hasSwGameShare && hasSteamRemote) verdictPills.push(`<span class="badge badge-subtle">远程同乐 / 游戏分享</span>`);
    else if (hasSwGameShare) verdictPills.push(`<span class="badge badge-subtle">Switch 2 游戏分享</span>`);
    else verdictPills.push(`<span class="badge badge-subtle">Steam 远程同乐</span>`);
  }
  if (m & MP_BITS.CROSSPLAY) {
    verdictPills.push(`<span class="badge badge-subtle">跨平台联机</span>`);
  }

  const rowsHtml = rows.map(r => {
    const [pKey, pLbl, rMask, cMin, cMax, wMax, oMax, swM, extraF] = r;
    const isCouch = (rMask & MP_BITS.COUCH) !== 0;
    const isSwitchRow = pKey === "switch" || pKey === "switch2" || pKey === "nso";
    const countText = isCouch
      ? (cMin >= 2 && cMin === cMax ? `同屏 ${cMax} 人` : `同屏 ${cMin || 1}–${cMax || 2} 人`)
      : (rMask & MP_BITS.SINGLE ? "单机仅 1 人" : "无单机同屏");

    const subParts = [];
    if (isCouch) {
      const lm = [];
      if (rMask & MP_BITS.LOCAL_COOP) lm.push("本地合作");
      if (rMask & MP_BITS.LOCAL_VS) lm.push("本地对抗");
      if (lm.length) subParts.push(lm.join(" / "));
      if (rMask & MP_BITS.SPLITSCREEN) subParts.push("分屏");
      if ((rMask & MP_BITS.COOP_MANDATORY) && !(rMask & MP_BITS.SINGLE)) subParts.push("不可单人");
      if (extraF & 2) subParts.push("主线可合作");
      if (extraF & 1) subParts.push("随时加入");
    }
    if (rMask & MP_BITS.LAN_WIRELESS) {
      subParts.push(`${isSwitchRow ? "多机无线" : "局域网"}${wMax >= 2 ? ` 2–${wMax} 人` : ""}`);
    }
    if (rMask & MP_BITS.ONLINE) {
      const om = [];
      if (rMask & MP_BITS.ONLINE_COOP) om.push("合作");
      if (rMask & MP_BITS.ONLINE_VS) om.push("对战");
      subParts.push(`在线${om.length ? om.join("·") : "多人"}${oMax >= 2 ? ` ${oMax} 人` : ""}`);
    }
    if (rMask & MP_BITS.REMOTE_SHARE) {
      if (swM & (8 | 16)) {
        const gs = [];
        if (swM & 8) gs.push("本地分享");
        if (swM & 16) gs.push("语音分享");
        subParts.push(`游戏分享 (${gs.join("/")})`);
      } else if (pKey === "steam") {
        subParts.push("远程同乐");
      }
    }
    const swPlay = formatSwitchPlayModes(swM);
    return `<div class="mp-plat-row${isCouch ? " is-couch" : ""}">
      <div class="mp-plat-top">
        <span class="mp-plat-name">${esc(pLbl)}</span>
        <span class="mp-plat-count${isCouch ? "" : " is-solo"}">${esc(countText)}</span>
      </div>
      ${subParts.length ? `<div class="mp-plat-sub">${esc(subParts.join(" · "))}</div>` : ""}
      ${swPlay ? `<div class="mp-plat-note">支持 ${esc(swPlay)} 模式</div>` : ""}
    </div>`;
  }).join("");

  return `<aside class="mp-side-card" aria-label="多人游玩">
    <div class="mp-side-head">
      <strong>多人游玩</strong>
      ${mp.diff ? `<span class="mp-diff-pill" title="不同平台版本的单机本地多人支持存在差异，请以各平台条目为准">各平台有差异</span>` : ""}
    </div>
    ${verdictPills.length ? `<div class="mp-verdict-pills">${verdictPills.join("")}</div>` : ""}
    ${rowsHtml ? `<div class="mp-plat-list">${rowsHtml}</div>` : ""}
  </aside>`;
}

function renderOfferMpRowTag(o, showAlways = false) {
  if (!showAlways || !o?.mp) return "";
  const m = o.mp & 0xfff;
  const cMin = o.mp_c?.[0] || ((m & MP_BITS.COOP_MANDATORY) ? 2 : 1);
  const cMax = o.mp_c?.[1] || ((o.mp >> 12) & 0xf);
  if (m & MP_BITS.COUCH) {
    const cnt = cMax >= 2 ? (cMin >= 2 && cMin === cMax ? `${cMax} 人` : `${cMin}–${cMax} 人`) : "多人";
    return `<span class="mp-row-tag">同屏 ${esc(cnt)}</span>`;
  }
  if (m & MP_BITS.SINGLE) {
    return `<span class="mp-row-tag is-solo">单机 1 人</span>`;
  }
  return "";
}

const RES_GROUP_LABELS = {
  dev_talk: "开发回顾",
  design_essay: "机制解析",
  monograph_canon: "典藏书目",
  connoisseur_pick: "播主推荐",
  showcase_direct: "直面会 / 独立展映",
};
const RES_GROUP_BITS = {
  dev_talk: 1,
  design_essay: 2,
  monograph_canon: 4,
  connoisseur_pick: 8,
  showcase_direct: 16,
  som: 32,
  study: 64,
  dunkey: 128,
};
const RES_ROLE_LABELS = ["以本作为主题", "重点案例", "入选记录", "实况或评测推荐", "片段提及"];

let CATALOG = null;
let CATALOG_PARTIAL = false;
let FULL_CATALOG_PROMISE = null;
let OVERLAYS_PROMISE = null;
let MS_PRICES_PROMISE = null;
let LIVE = null;
let OVERLAYS_SETTLED = false;
let MULTISTORE_PRICES = { gog: {}, switch: {} };
let AWARDS = null;
let POOLS = null;
let RESOURCES = null;
let PRICE_LOWS = null;
let COLLECTION = null;
let RELEASES = null;
let VN_LOADED = false;
let VN_LOAD_PROMISE = null;
let SCORING_CFG_OBJ = null;
let SCORING_CFG_PROMISE = null;
let SCORING_RETRY_TIMER = null;
let LAST_WORK_DETAIL_CTX = null;
let ALL_WORKS = [];
let MAINSTREAM_WORKS = [];
let BOOT_WORKS_SUBSET = null;
let WORK_BY_ID = new Map();
let WORK_BY_STEAM_AID = new Map();
let WORKS_BY_STEAM_AID = new Map();
let WORKS_BY_MS_KEY = new Map();
let WORK_BY_NORM_TITLE = new Map();
let AMBIGUOUS_NORM_TITLES = new Set();
let WORK_NORM_TITLE_BUILT = false;
let SWITCH_EXT_BY_NSUID = new Map();
let DESC_WID_SET = new Set();
let NON_GAME_WID_SET = new Set();
let RELEASE_BY_ID = new Map();
let RELEASES_BY_STORE = new Map();
let RELEASES_PROMISE = null;
let AWARDS_PROMISE = null;
let POOLS_PROMISE = null;
let RESOURCES_PROMISE = null;
let PRICE_LOWS_PROMISE = null;
let COLLECTION_PROMISE = null;
let LIVE_SALE_VER = 0;
let UNOWNED_SALE_CNT_CACHE = { key: "", val: null };
let SERIES_SHORT_MAP = new Map();
let RES_SERIES_LIST = [];
let RES_SERIES_BY_ID = new Map();

function indexReleaseByStore(rel, unshift = false) {
  if (!rel || !rel.store) return;
  let arr = RELEASES_BY_STORE.get(rel.store);
  if (!arr) {
    arr = [];
    RELEASES_BY_STORE.set(rel.store, arr);
  }
  if (unshift) arr.unshift(rel);
  else arr.push(rel);
}
const OPEN_ALLREG_KEYS = new Set();
const SHARD_CACHE = new Map();
const STEAM_URL_AID_RE = /store\.steampowered\.com\/app\/(\d+)/;
const STEAM_URL_BUNDLE_RE = /store\.steampowered\.com\/bundle\/(\d+)/;

const MS_STORE_BY_CODE = {
  1: "nintendo_eshop",
  2: "gog",
  3: "epic",
  4: "playstation_store",
  5: "xbox_store",
  6: "ea_app",
};
const MS_SYS_BITS = {
  "Windows": 1,
  "macOS": 2,
  "Linux": 4,
  "Nintendo Switch": 8,
  "Nintendo Switch 2": 16,
  "PlayStation 4": 32,
  "PlayStation 5": 64,
  "Xbox One": 128,
  "Xbox Series X|S": 256,
};
const LIVE_MS_CACHE = new Map();        // `${store}:${extId}:${reg}` -> live Worker price info
const LIVE_MS_STAMPS = new Map();       // `${store}:${extId}:${reg}` -> monotonic { ts, seq, wallMs }
const LIVE_MS_FAILED = new Map();       // `${store}:${extId}:${reg}` -> stamp when expired or failed live lookup
const LIVE_MS_RETAIL_SET = new Set();   // `${store}:${extId}` confirmed retail_only / noprice_or_retail
const FRESH_MS_TS = new Map();          // `${store}:${extId}:${reg}` -> unix ms last checked

const EDGE_API = "https://game-archive-live.dtq-game-archive.workers.dev";
const LIVE_OWNED_MAP = new Map();       // aid -> { shareable }
const LIVE_APPLIED_OWNED = new Set();   // aids dynamically added to in-memory works/stats
const LIVE_REVOKED_SET = new Set();     // aids revoked via live edge sync
const LIVE_MS_OWNED_MAP = new Map();    // `${store}:${extId}` -> { store, extId, shareable, shareMode, title, kind }
const LIVE_APPLIED_MS_OWNED = new Set();// `${store}:${extId}` dynamically added to in-memory works/stats
const LIVE_MS_REVOKED_SET = new Set();  // `${store}:${extId}` revoked via live edge sync
let EDGE_OWNERSHIP_SEQ = 0;
const EDGE_DELTA_APPS = new Map();      // aid -> formatted delta item from D1/live
const LIVE_CCU_BY_AID = new Map();      // aid -> current concurrent players
const LIVE_HDR_BY_AID = new Map();      // aid -> SHA1 header subpath
const LIVE_GLOBAL_ST = new Map();       // key -> Worker global st (1=live, 2=delisted, 3=upcoming, 4=cn_locked)
const LIVE_DELIST_STAMP = new Map();    // key -> latest confirmed global delist { ts, seq } monotonic floor
const LIVE_EXTRA_ANY_LIVE = new Set();  // key -> confirmed live in >=1 non-core region
const LIVE_EXTRA_REGIONS = new Map();   // `${aid}:${reg}` -> raw region price tuple or state int
const LIVE_STEAM_FETCH_FAILED = new Map(); // `${tok}:${reg}` -> stamp when a live Steam lookup failed
const EDGE_DELTA_MS = new Map();        // `${store}:${extId}` -> multistore delta release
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

function extractStoreExtFromRid(store, rid) {
  const s = String(rid ?? "").trim();
  if (!s) return null;
  if (store === "steam") {
    if (s.startsWith("steam:app:")) return s.slice(10) || null;
    if (s.startsWith("steam:bundle:")) return `b:${s.slice(13)}`;
  }
  const pfx = `${store}:`;
  if (store && s.startsWith(pfx)) return s.slice(pfx.length) || null;
  const idx = s.indexOf(":");
  return idx >= 0 ? (s.slice(idx + 1) || null) : s;
}

function defaultSystemsForStore(store, extId = "") {
  if (store === "nintendo_eshop") {
    return String(extId || "").toLowerCase().startsWith("0400") ? ["Nintendo Switch 2"] : ["Nintendo Switch"];
  }
  if (store === "playstation_store") return ["PlayStation 5"];
  if (store === "xbox_store") return ["Xbox One"];
  return ["Windows"];
}

function systemsFromSteamMask(pm) {
  const out = [];
  if (pm & 1) out.push("Windows");
  if (pm & 2) out.push("macOS");
  if (pm & 4) out.push("Linux");
  return out;
}

function safeStorageGet(key) {
  try {
    return window.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function safeStorageSet(key, val) {
  try {
    window.localStorage?.setItem(key, val);
  } catch {
    // Ignore SecurityError / QuotaExceededError in private or restricted browsers
  }
}

let activeRegion = safeStorageGet("ga_region") || "cn";
if (!REGION_META[activeRegion]) activeRegion = "cn";

let currentLayout = "grid";
let objMode = "works"; // "works" | "releases"
let facetDrawerOpen = false;
let awardMode = "overview";
let collMode = "works";
let lastListHash = "#works";
const ROUTE_STACK = [];

function resolveDataUrl(path) {
  let url = path;
  if (ASSET_VER && typeof url === "string" && url.startsWith("./data/") && !/[?&](?:v|t)=/.test(url)) {
    url += (url.includes("?") ? "&" : "?") + `v=${encodeURIComponent(ASSET_VER)}`;
  }
  return url;
}

async function loadJson(path, timeoutMs = 45000) {
  const res = await fetch(resolveDataUrl(path), { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status} loading ${path}`);
  return res.json();
}

async function loadText(path, timeoutMs = 45000) {
  const res = await fetch(resolveDataUrl(path), { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status} loading ${path}`);
  return res.text();
}

function initGithubPagesAutoUpgrade() {
  if (typeof window === "undefined" || typeof location === "undefined" || !ASSET_VER) return;
  if (!/\.github\.io$/i.test(location.hostname)) return;
  let lastCheckTs = 0;
  let checking = false;
  let attemptedUpgradeVer = "";
  const checkRemoteVersion = async () => {
    if (checking || document.visibilityState === "hidden") return;
    const now = Date.now();
    if (now - lastCheckTs < 30000) return;
    lastCheckTs = now;
    checking = true;
    try {
      const res = await fetch(`./index.html?_=${now}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) return;
      const html = await res.text();
      const m = /assets\/app\.js\?v=([A-Za-z0-9._-]+)/.exec(html);
      const remoteVer = m?.[1] || "";
      if (remoteVer && remoteVer !== ASSET_VER) {
        const nextUrl = new URL(location.href);
        if (nextUrl.searchParams.get("v") === remoteVer) return;
        if (attemptedUpgradeVer === remoteVer) return;
        attemptedUpgradeVer = remoteVer;
        try {
          if (sessionStorage.getItem("ga_upgraded_ver") === remoteVer) return;
          sessionStorage.setItem("ga_upgraded_ver", remoteVer);
        } catch {
          // sessionStorage unavailable; in-memory attemptedUpgradeVer + URL ?v= check still prevent loops
        }
        nextUrl.searchParams.set("v", remoteVer);
        location.replace(nextUrl.toString());
      }
    } catch {
      // Offline or transient network error
    } finally {
      checking = false;
    }
  };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void checkRemoteVersion();
  });
  window.addEventListener("focus", () => void checkRemoteVersion());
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

let EDGE_MUT_SEQ = 0;
const LIVE_FIELD_STAMPS = new Map();
const SHARDED_STEAM_REL_BY_ID = new Map();

function getKnownReleaseById(id) {
  if (!id) return null;
  return RELEASE_BY_ID.get(id) || SHARDED_STEAM_REL_BY_ID.get(id) || null;
}

function getSteamLiveTokenForRelease(rel) {
  if (!rel || rel.store !== "steam") return null;
  const raw = String(rel.extId ?? "").trim().toLowerCase();
  if (!raw) return null;
  if (raw.startsWith("b:")) return raw;
  if (rel.kind === "bundle" || String(rel.id || "").startsWith("steam:bundle:")) return `b:${raw}`;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? String(n) : null;
}

function isStampNewer(a, b) {
  if (!a) return false;
  if (!b) return true;
  const aTs = Number(a.ts || 0);
  const bTs = Number(b.ts || 0);
  if (aTs > 0 && bTs > 0) {
    if (aTs !== bTs) return aTs > bTs;
    return Number(a.seq || 0) > Number(b.seq || 0);
  }
  return Number(a.seq || 0) > Number(b.seq || 0);
}

const LIVE_QUOTE_TTL_MS = 300000;

function effectiveEdgeWallMs(serverTsSec, nowMs = Date.now()) {
  if (serverTsSec === undefined || serverTsSec === null || serverTsSec === "" || serverTsSec === 0) {
    return nowMs;
  }
  const tsNum = Number(serverTsSec);
  if (!Number.isFinite(tsNum) || tsNum <= 0) {
    return nowMs - LIVE_QUOTE_TTL_MS - 1000;
  }
  const sMs = tsNum * 1000;
  const ageMs = nowMs - sMs;
  if (ageMs < -60000) {
    return nowMs - LIVE_QUOTE_TTL_MS - 1000;
  }
  if (ageMs < 0) {
    return nowMs;
  }
  return sMs;
}

let PROMO_EXPIRY_TIMER = null;
let PROMO_EXPIRY_TARGET_MS = 0;

function schedulePromoExpiryRefresh(endTsSec) {
  const eSec = Number(endTsSec || 0);
  if (!(eSec > 0)) return;
  const nowMs = Date.now();
  const fireAtMs = eSec * 1000 + 200;
  const delayMs = fireAtMs - nowMs;
  if (!(delayMs > 0 && delayMs <= 6 * 3600 * 1000)) return;
  if (PROMO_EXPIRY_TIMER && PROMO_EXPIRY_TARGET_MS > 0 && PROMO_EXPIRY_TARGET_MS <= fireAtMs) return;
  if (PROMO_EXPIRY_TIMER) clearTimeout(PROMO_EXPIRY_TIMER);
  PROMO_EXPIRY_TARGET_MS = fireAtMs;
  PROMO_EXPIRY_TIMER = setTimeout(() => {
    PROMO_EXPIRY_TIMER = null;
    PROMO_EXPIRY_TARGET_MS = 0;
    const nowSec = Math.floor(Date.now() / 1000);
    for (const [k, rec] of [...LIVE_MS_CACHE.entries()]) {
      if (!rec || typeof rec !== "object") continue;
      const rk = k.split(":").pop() || activeRegion;
      const normRec = normalizeMultiStorePriceObj(rec, rk, nowSec);
      if (normRec !== rec) {
        LIVE_MS_CACHE.set(k, normRec);
      } else if ((rec.d ?? 0) > 0 && (rec.e ?? 0) > nowSec) {
        schedulePromoExpiryRefresh(rec.e);
      }
    }
    LIVE_SALE_VER += 1;
    const rEl = $("#release-detail-container");
    if (rEl && !$("#view-release")?.hidden) {
      const rid = rEl.dataset?.renderedReleaseId || "";
      const activeR = rid
        ? (getKnownReleaseById(rid) || (rEl._renderedRelObj?.id === rid ? rEl._renderedRelObj : null))
        : null;
      if (activeR) {
        if (activeR.store === "steam") {
          const tok = getSteamLiveTokenForRelease(activeR);
          if (tok) syncVisibleSteamPricePanels(tok, true);
        } else if (activeR.extId) {
          syncVisibleMultiStorePricePanels(activeR.store, activeR.extId, true);
        }
      }
      refreshLoadedAllRegionsFoldsInRoot(rEl);
      updateRegionUI();
    }
    const wEl = $("#work-detail-container");
    if (wEl && !$("#view-work")?.hidden) {
      refreshLoadedAllRegionsFoldsInRoot(wEl);
      for (const msGridEl of $$(".ms-reg-price-grid[data-msid]", wEl)) {
        if (msGridEl.dataset.store && msGridEl.dataset.msid) {
          syncVisibleMultiStorePricePanels(msGridEl.dataset.store, msGridEl.dataset.msid, false);
        }
      }
      for (const stGridEl of $$(".reg-price-grid[data-aid]", wEl)) {
        if (stGridEl.dataset.aid) {
          syncVisibleSteamPricePanels(stGridEl.dataset.aid, true);
        }
      }
      SUPPRESS_BG_LIVE_SEQ = ROUTE_SEQ + 1;
      void route(true);
    }
    const listViewVisible = Boolean(
      !$("#view-catalog")?.hidden
      || !$("#view-collection")?.hidden
      || !$("#view-series")?.hidden
      || !$("#view-tag")?.hidden
    );
    if (listViewVisible) {
      const catBox = $("#cat-results");
      if (catBox) catBox._lastListSig = "";
      const collBox = $("#coll-results");
      if (collBox) collBox._lastListSig = "";
      updateRegionUI();
      SUPPRESS_BG_LIVE_SEQ = ROUTE_SEQ + 1;
      void route(true);
    }
  }, Math.max(50, fireAtMs - Date.now()));
}

let QUOTE_TTL_TIMER = null;
let QUOTE_TTL_TARGET_MS = 0;

function onQuoteTtlExpiredTick() {
  const nowTickMs = Date.now();
  const activeRoots = [];
  const rEl = $("#release-detail-container");
  if (rEl && !$("#view-release")?.hidden) activeRoots.push(rEl);
  const wEl = $("#work-detail-container");
  if (wEl && !$("#view-work")?.hidden) activeRoots.push(wEl);
  let nextEarliestBirthMs = 0;
  const trackNextBirth = (bMs) => {
    const n = Number(bMs || 0);
    if (n > 0 && (nowTickMs - n) <= LIVE_QUOTE_TTL_MS) {
      if (!nextEarliestBirthMs || n < nextEarliestBirthMs) nextEarliestBirthMs = n;
    }
  };
  let touchedDetail = false;
  for (const root of activeRoots) {
    for (const foldEl of $$(".all-regions-fold[open]", root)) {
      const foldStore = foldEl.dataset.allregStore || "steam";
      const msid = foldEl.dataset.allregMsid || "";
      const appid = foldEl.dataset.allregAppid || "";
      const bundleid = foldEl.dataset.allregBundleid || "";
      const curKey = foldEl.dataset.allregKey || "";
      const cEnt = curKey ? ALL_REGIONS_CACHE.get(curKey) : null;
      const isSteamF = foldStore === "steam" && !msid;
      let foldExpired = false;
      if (isSteamF) {
        const sTok = bundleid ? `b:${bundleid}` : String(appid);
        const snap = foldEl._steamAllRegSnap;
        const cAt = Number(cEnt?._cachedAt || snap?.data?._cachedAt || snap?.stamp?.wallMs || 0);
        if (cAt > 0 && (nowTickMs - cAt) > LIVE_QUOTE_TTL_MS) foldExpired = true;
        else if (cEnt && Object.values(cEnt._regStamps || {}).some(st => isRegStampWallExpired(st, nowTickMs))) foldExpired = true;
        else if (cEnt && hasExpiredOrUnknownSteamPriceInCache(cEnt, sTok, nowTickMs).anyPriceExpired) foldExpired = true;
        else if (cAt > 0) {
          trackNextBirth(cAt);
          for (const st of Object.values(cEnt?._regStamps || {})) trackNextBirth(st?.wallMs);
        }
      } else {
        const snap = foldEl._msAllRegSnap;
        const cAt = Number(cEnt?._cachedAt || snap?._cachedAt || snap?.data?._cachedAt || 0);
        if (cAt > 0 && (nowTickMs - cAt) > LIVE_QUOTE_TTL_MS) foldExpired = true;
        else if (cEnt && Object.values(cEnt._regStamps || {}).some(st => isRegStampWallExpired(st, nowTickMs))) foldExpired = true;
        else if (cAt > 0) {
          trackNextBirth(cAt);
          for (const st of Object.values(cEnt?._regStamps || {})) trackNextBirth(st?.wallMs);
        }
      }
      if (foldExpired && foldEl.dataset.loaded === "1") {
        touchedDetail = true;
        if (!curKey || foldEl.dataset.inflightKey !== curKey) {
          void loadAllRegionsIntoFold(foldEl, false);
        } else {
          if (isSteamF) {
            const sTok = bundleid ? `b:${bundleid}` : String(appid);
            const topExp = !cEnt || (nowTickMs - (cEnt._cachedAt || 0) > LIVE_QUOTE_TTL_MS);
            if (topExp) {
              if (curKey) ALL_REGIONS_CACHE.delete(curKey);
              delete foldEl._steamAllRegSnap;
              const inl = $(".all-reg-inline-stat", foldEl);
              if (inl) inl.textContent = "正在查询各地区价格… ▾";
              const bdy = $(".all-regions-body", foldEl);
              if (bdy) bdy.innerHTML = `<div style="color:#64748b;font-size:0.8rem">正在查询各地区价格…</div>`;
            } else {
              syncLiveOverlayIntoAllRegCache(sTok);
              const upd = curKey ? ALL_REGIONS_CACHE.get(curKey) : null;
              if (upd?.regions) renderAllRegionsFoldDom(foldEl, "steam", upd, { ...upd.regions }, sTok, null);
            }
            syncVisibleSteamPricePanels(sTok, true);
          } else {
            if (msid) evictExpiredMultiStoreCache(foldStore, msid, nowTickMs);
            const topExp = !cEnt || (nowTickMs - (cEnt._cachedAt || 0) > LIVE_QUOTE_TTL_MS);
            if (topExp) {
              if (curKey) ALL_REGIONS_CACHE.delete(curKey);
              delete foldEl._msAllRegSnap;
              const inl = $(".all-reg-inline-stat", foldEl);
              if (inl) inl.textContent = "正在查询各地区价格… ▾";
              const bdy = $(".all-regions-body", foldEl);
              if (bdy) bdy.innerHTML = `<div style="color:#64748b;font-size:0.8rem">正在查询各地区价格…</div>`;
            } else if (cEnt && msid) {
              const overlaid = overlayLiveMsOntoNonSteamAllRegData(foldStore, msid, cEnt, null, nowTickMs);
              if (overlaid?.regions) {
                if (curKey) ALL_REGIONS_CACHE.set(curKey, overlaid);
                renderAllRegionsFoldDom(foldEl, foldStore, overlaid, { ...overlaid.regions }, "", null);
              }
            }
            if (msid) syncVisibleMultiStorePricePanels(foldStore, msid, false);
          }
        }
      }
    }
    for (const msGridEl of $$(".ms-reg-price-grid[data-msid]", root)) {
      const stName = msGridEl.dataset.store;
      const msIdVal = msGridEl.dataset.msid;
      if (!stName || !msIdVal) continue;
      const pfx = `${stName}:${msIdVal}:`;
      let hadExp = false;
      for (const [k, rec] of [...LIVE_MS_CACHE.entries()]) {
        if (!k.startsWith(pfx)) continue;
        const recW = Number(rec?._wallMs ?? rec?._ts ?? 0);
        if (recW > 0 && (nowTickMs - recW) > LIVE_QUOTE_TTL_MS) hadExp = true;
        else trackNextBirth(recW);
      }
      if (hadExp) {
        touchedDetail = true;
        evictExpiredMultiStoreCache(stName, msIdVal, nowTickMs);
        syncVisibleMultiStorePricePanels(stName, msIdVal, false);
      }
    }
    for (const stGridEl of $$(".reg-price-grid[data-aid]", root)) {
      const aidVal = stGridEl.dataset.aid;
      if (!aidVal) continue;
      const pfx = `${aidVal}:`;
      let hadExp = false;
      for (const [k, st] of LIVE_FIELD_STAMPS.entries()) {
        if (!k.startsWith(pfx)) continue;
        if (isRegStampWallExpired(st, nowTickMs)) hadExp = true;
        else trackNextBirth(st?.wallMs);
      }
      if (hadExp) {
        touchedDetail = true;
        syncVisibleSteamPricePanels(aidVal, true);
      }
    }
  }
  let anyGlobalExpired = false;
  const expiredMsPairs = new Set();
  for (const [k, rec] of [...LIVE_MS_CACHE.entries()]) {
    const recW = Number(rec?._wallMs ?? rec?._ts ?? 0);
    if (recW > 0 && (nowTickMs - recW) > LIVE_QUOTE_TTL_MS) {
      const parts = k.split(":");
      if (parts.length >= 3) {
        expiredMsPairs.add(`${parts[0]}|${parts.slice(1, -1).join(":")}`);
      } else {
        LIVE_MS_CACHE.delete(k);
      }
      anyGlobalExpired = true;
    } else {
      trackNextBirth(recW);
    }
  }
  for (const pair of expiredMsPairs) {
    const sep = pair.indexOf("|");
    evictExpiredMultiStoreCache(pair.slice(0, sep), pair.slice(sep + 1), nowTickMs);
  }
  for (const [, st] of LIVE_FIELD_STAMPS.entries()) {
    if (isRegStampWallExpired(st, nowTickMs)) {
      if (!st._ttlNotified) {
        st._ttlNotified = true;
        anyGlobalExpired = true;
      }
    } else {
      trackNextBirth(st?.wallMs);
    }
  }
  for (const [ck, cEnt] of [...ALL_REGIONS_CACHE.entries()]) {
    const cAt = Number(cEnt?._cachedAt || 0);
    if (cAt > 0 && (nowTickMs - cAt) > LIVE_QUOTE_TTL_MS) {
      ALL_REGIONS_CACHE.delete(ck);
      anyGlobalExpired = true;
    } else {
      trackNextBirth(cAt);
      for (const st of Object.values(cEnt?._regStamps || {})) {
        if (isRegStampWallExpired(st, nowTickMs)) {
          if (!st._ttlNotified) {
            st._ttlNotified = true;
            anyGlobalExpired = true;
          }
        } else {
          trackNextBirth(st?.wallMs);
        }
      }
    }
  }
  if (touchedDetail || anyGlobalExpired) {
    LIVE_SALE_VER += 1;
    updateRegionUI();
    const listViewVisible = Boolean(
      !$("#view-catalog")?.hidden
      || !$("#view-collection")?.hidden
      || !$("#view-series")?.hidden
      || !$("#view-tag")?.hidden
    );
    if (listViewVisible) {
      const catBox = $("#cat-results");
      if (catBox) catBox._lastListSig = "";
      const collBox = $("#coll-results");
      if (collBox) collBox._lastListSig = "";
      SUPPRESS_BG_LIVE_SEQ = ROUTE_SEQ + 1;
      void route(true);
    }
  }
  if (nextEarliestBirthMs > 0) {
    scheduleQuoteTtlExpiryRefresh(nextEarliestBirthMs);
  }
}

function scheduleQuoteTtlExpiryRefresh(birthWallMs) {
  const bMs = Number(birthWallMs || 0);
  if (!(bMs > 0)) return;
  const nowMs = Date.now();
  const fireAtMs = bMs + LIVE_QUOTE_TTL_MS + 150;
  const delayMs = fireAtMs - nowMs;
  if (!(delayMs > 0 && delayMs <= LIVE_QUOTE_TTL_MS + 5000)) return;
  if (QUOTE_TTL_TIMER && QUOTE_TTL_TARGET_MS > 0 && QUOTE_TTL_TARGET_MS <= fireAtMs) return;
  if (QUOTE_TTL_TIMER) clearTimeout(QUOTE_TTL_TIMER);
  QUOTE_TTL_TARGET_MS = fireAtMs;
  QUOTE_TTL_TIMER = setTimeout(() => {
    QUOTE_TTL_TIMER = null;
    QUOTE_TTL_TARGET_MS = 0;
    onQuoteTtlExpiredTick();
  }, Math.max(50, fireAtMs - Date.now()));
}

function isRegStampWallExpired(st, nowMs = Date.now()) {
  if (!st) return false;
  const w = Number(st.wallMs || 0);
  return w > 0 && (nowMs - w) > LIVE_QUOTE_TTL_MS;
}

function shouldApplyMsField(fieldKey, stamp) {
  if (!stamp) return true;
  const prev = LIVE_MS_STAMPS.get(fieldKey);
  if (prev && !isStampNewer(stamp, prev)) return false;
  const effWallMs = Number(stamp.wallMs || 0) > 0 ? Number(stamp.wallMs) : Date.now();
  LIVE_MS_STAMPS.set(fieldKey, {
    ts: Number(stamp.ts || 0),
    seq: Number(stamp.seq || 0),
    wallMs: effWallMs,
  });
  scheduleQuoteTtlExpiryRefresh(effWallMs);
  return true;
}

function normalizeMultiStorePriceObj(rec, rk, nowSec = Math.floor(Date.now() / 1000)) {
  if (!rec || typeof rec !== "object") return rec;
  if ((rec.d ?? 0) > 0 && (rec.e ?? 0) > 0 && Number(rec.e) <= nowSec) {
    const origF = (rec.o != null && rec.o > 0) ? rec.o : rec.f;
    const pReg = rec.priceReg || rec.market || rk;
    const curC = String(rec.cur || REGION_META[pReg]?.cur || "USD").toUpperCase();
    const isW = rec.cur ? WHOLE_UNIT_CURS.has(curC) : Boolean(REGION_META[pReg]?.whole);
    const mainAmt = origF != null ? (isW ? origF : origF / 100) : null;
    const nextFmt = rec.fmtOrig || (origF != null ? fmtRegPrice(pReg, origF) : "");
    const nextCny = mainAmt != null
      ? (pReg === "cn" ? Number(mainAmt.toFixed(2)) : Number((mainAmt * (APPROX_CNY_BY_CUR[curC] ?? 7.24)).toFixed(2)))
      : null;
    return {
      ...rec,
      pk: "regular",
      f: origF,
      o: null,
      d: 0,
      e: 0,
      fmt: nextFmt,
      fmtOrig: "",
      cny: nextCny,
    };
  }
  return rec;
}

function getFreshLiveMsRec(store, extId, reg, nowMs = Date.now()) {
  const key = `${store}:${extId}:${reg}`;
  const rec = LIVE_MS_CACHE.get(key);
  if (!rec) return null;
  const recWall = Number(rec._wallMs ?? rec._ts ?? 0);
  if (recWall > 0 && (nowMs - recWall) > LIVE_QUOTE_TTL_MS) {
    LIVE_MS_CACHE.delete(key);
    LIVE_MS_FAILED.set(key, rec._stamp || { ts: 0, seq: 0, wallMs: recWall });
    return null;
  }
  const normRec = normalizeMultiStorePriceObj(rec, reg, Math.floor(nowMs / 1000));
  if (normRec !== rec) {
    LIVE_MS_CACHE.set(key, normRec);
  }
  return normRec;
}

function evictExpiredMultiStoreCache(store, extId, nowMs = Date.now()) {
  if (!store || !extId) return;
  const prefix = `${store}:${extId}:`;
  for (const k of [...LIVE_MS_CACHE.keys()]) {
    if (k.startsWith(prefix)) {
      const rk = k.slice(prefix.length);
      getFreshLiveMsRec(store, extId, rk, nowMs);
    }
  }
}

function shouldApplyLiveField(fieldKey, stamp) {
  if (!stamp) return true;
  const sTs = Number(stamp.ts || 0);
  const sSeq = Number(stamp.seq || 0);
  const prev = LIVE_FIELD_STAMPS.get(fieldKey);
  if (prev) {
    if (sTs > 0 && prev.ts > 0) {
      if (sTs < prev.ts) return false;
      if (sTs === prev.ts && sSeq < prev.seq) return false;
    } else if (sSeq < prev.seq) {
      return false;
    }
  }
  const effWallMs = Number(stamp.wallMs || 0) > 0 ? Number(stamp.wallMs) : Date.now();
  LIVE_FIELD_STAMPS.set(fieldKey, {
    ts: sTs > 0 ? sTs : (prev?.ts || 0),
    seq: sSeq,
    wallMs: effWallMs,
  });
  scheduleQuoteTtlExpiryRefresh(effWallMs);
  return true;
}

function mergeEdgeItemIntoLive(rawId, rec, stamp = null) {
  if (!rawId || !rec) return false;
  const sRaw = String(rawId).trim().toLowerCase();
  const isBundle = sRaw.startsWith("b:");
  const aid = isBundle ? 0 : Number(sRaw);
  const key = isBundle ? sRaw : String(aid);
  if ((!isBundle && !aid) || (isBundle && !Number(sRaw.slice(2)))) return false;
  ensureLiveContainer();
  let appliedDelistFloor = null;
  if (Number(rec.st) === 2 && stamp) {
    const delCandidate = {
      ts: Number(stamp.ts || 0),
      seq: Number(stamp.seq || 0),
      wallMs: Number(stamp.wallMs || 0) > 0 ? Number(stamp.wallMs) : Date.now(),
    };
    const prevDel = LIVE_DELIST_STAMP.get(key);
    if (!prevDel || isStampNewer(delCandidate, prevDel)) {
      LIVE_DELIST_STAMP.set(key, delCandidate);
    }
    appliedDelistFloor = LIVE_DELIST_STAMP.get(key);
    const curGlobPre = LIVE_GLOBAL_ST.get(key);
    const curGlobStampPre = LIVE_FIELD_STAMPS.get(`${key}:st`);
    const newerPartialRelist = Boolean(
      curGlobPre === 4
      && curGlobStampPre
      && isStampNewer(curGlobStampPre, appliedDelistFloor)
    );
    for (const rk of STEAM_NATIVE_REGS) {
      if (REGION_KEYS.includes(rk)) continue;
      const exSt = LIVE_FIELD_STAMPS.get(`${key}:ext:${rk}`);
      if (!isStampNewer(exSt, appliedDelistFloor)) {
        if (newerPartialRelist) {
          LIVE_EXTRA_REGIONS.delete(`${key}:${rk}`);
        } else {
          LIVE_EXTRA_REGIONS.set(`${key}:${rk}`, { st: 2 });
        }
        shouldApplyLiveField(`${key}:ext:${rk}`, appliedDelistFloor);
      }
    }
  }
  if (rec.st != null && rec.st !== -1 && shouldApplyLiveField(`${key}:st`, stamp)) {
    const stNum = Number(rec.st);
    const appliedStStamp = LIVE_FIELD_STAMPS.get(`${key}:st`) || stamp;
    LIVE_GLOBAL_ST.set(key, stNum);
    if (stNum === 1 || stNum === 4) {
      LIVE_EXTRA_ANY_LIVE.add(key);
      if (stNum === 4) {
        for (const rk of STEAM_NATIVE_REGS) {
          if (REGION_KEYS.includes(rk)) continue;
          const exPrev = LIVE_EXTRA_REGIONS.get(`${key}:${rk}`);
          const exSt = LIVE_FIELD_STAMPS.get(`${key}:ext:${rk}`);
          if (exPrev && (exPrev.st === 2 || exPrev.st === "delisted") && isStampNewer(appliedStStamp, exSt)) {
            LIVE_EXTRA_REGIONS.delete(`${key}:${rk}`);
          }
        }
      }
    } else if (stNum === 2) {
      LIVE_EXTRA_ANY_LIVE.delete(key);
    }
  }
  if (appliedDelistFloor) {
    const curGlob = LIVE_GLOBAL_ST.get(key);
    if (curGlob !== 1 && curGlob !== 4) {
      let anyOffCoreLive = false;
      for (const rk of STEAM_NATIVE_REGS) {
        if (REGION_KEYS.includes(rk)) continue;
        const ex = LIVE_EXTRA_REGIONS.get(`${key}:${rk}`);
        if (ex && (ex.st === 1 || ex.st === "live" || Array.isArray(ex) || ex === 1 || ex === 2 || (typeof ex === "number" && ex > 2))) {
          anyOffCoreLive = true;
          break;
        }
      }
      if (!anyOffCoreLive) LIVE_EXTRA_ANY_LIVE.delete(key);
    }
  }
  const curDelistStamp = LIVE_DELIST_STAMP.get(key) || null;
  const blockedByDelistFloor = Boolean(curDelistStamp && stamp && isStampNewer(curDelistStamp, stamp));

  const prev = Array.isArray(LIVE.steam[key]) && LIVE.steam[key].length >= 8 ? LIVE.steam[key] : null;
  const prevKnown = prev ? (prev.length >= 9 ? (prev[8] ?? 15) : 15) : 0;
  const hasExplicitPricePayload = Boolean(rec.v3 || rec.p !== undefined || rec.m8 !== undefined);
  const rok = hasExplicitPricePayload ? (rec.rok ?? 15) : 0;
  const prevMask = prev ? (prev[0] ?? 0) : 0;
  const srcMask = rec.m8 ?? rec.v3?.[0] ?? prevMask;

  let nextMask = 0;
  let nextKnown = 0;
  const regPrices = [0, 0, 0, 0];
  const regBits = [
    ["cn", 1, 0, 4],
    ["hk", 2, 2, 5],
    ["jp", 4, 4, 6],
    ["us", 8, 6, 7],
  ];
  for (let i = 0; i < 4; i++) {
    const [rk, okBit, shift, pIdx] = regBits[i];
    const hasPObj = Boolean(rec.p && typeof rec.p === "object");
    const hasOwnP = Boolean(hasPObj && Object.prototype.hasOwnProperty.call(rec.p, rk) && rec.p[rk] !== undefined);
    const v3Val = Array.isArray(rec.v3) ? rec.v3[pIdx] : undefined;
    const hasRegState = Boolean(!blockedByDelistFloor && (rok & okBit) && (rec.v3 || rec.m8 !== undefined || hasOwnP));
    let st2 = (prevMask >> shift) & 3;
    let st2Applied = false;
    if (hasRegState && shouldApplyLiveField(`${key}:st2:${rk}`, stamp)) {
      st2Applied = true;
      nextKnown |= okBit;
      if (rec.v3 || rec.m8 !== undefined) {
        st2 = (srcMask >> shift) & 3;
      } else {
        const rawP = rec.p?.[rk];
        st2 = (Array.isArray(rawP) || (typeof rawP === "number" && rawP > 0))
          ? 1
          : ((prevKnown & okBit) ? ((prevMask >> shift) & 3) : 1);
      }
    } else if (appliedDelistFloor && !isStampNewer(LIVE_FIELD_STAMPS.get(`${key}:st2:${rk}`), appliedDelistFloor)) {
      st2Applied = true;
      nextKnown |= okBit;
      st2 = 2;
      shouldApplyLiveField(`${key}:st2:${rk}`, appliedDelistFloor);
      shouldApplyLiveField(`${key}:p:${rk}`, appliedDelistFloor);
    } else {
      if (prevKnown & okBit) nextKnown |= okBit;
    }
    nextMask |= (st2 << shift);
    // When rec.p is present (e.g. D1 delta rows that also zero-pad v3), only keys present in rec.p are explicit prices;
    // when v3 is sent alone without rec.p, v3[pIdx] === 0 under st2 === 1 denotes unknown/unfetched rather than wiping a known price.
    const hasExplicitRegPrice = !blockedByDelistFloor && (hasPObj
      ? hasOwnP
      : (v3Val !== undefined && (v3Val !== 0 || st2 !== 1)));
    if (st2 !== 1) {
      if (st2Applied) {
        shouldApplyLiveField(`${key}:p:${rk}`, appliedDelistFloor || stamp);
        shouldApplyLiveField(`${key}:nonlive:${rk}`, appliedDelistFloor || stamp);
        LIVE_STEAM_FETCH_FAILED.delete(`${key}:${rk}`);
      }
      regPrices[i] = 0;
    } else if ((rok & okBit) && hasExplicitRegPrice && shouldApplyLiveField(`${key}:p:${rk}`, stamp)) {
      LIVE_STEAM_FETCH_FAILED.delete(`${key}:${rk}`);
      let np = hasOwnP ? rec.p[rk] : v3Val;
      // Preserve historical low flag if price matches or beats prior low
      const prevP = prev?.[pIdx];
      if (Array.isArray(np) && Array.isArray(prevP) && prevP[4] && np[0] <= prevP[0] && np.length === 4) {
        np = [...np, 1];
      }
      regPrices[i] = np ?? 0;
    } else {
      const prevPSt = LIVE_FIELD_STAMPS.get(`${key}:p:${rk}`);
      if (curDelistStamp && (!prevPSt || isStampNewer(curDelistStamp, prevPSt))) {
        regPrices[i] = 0;
        shouldApplyLiveField(`${key}:p:${rk}`, curDelistStamp);
      } else {
        regPrices[i] = prev ? (prev[pIdx] ?? 0) : 0;
      }
    }
  }

  let spct = prev?.[1] ?? 0;
  let scnt = prev?.[2] ?? 0;
  const hasExplicitRv = Boolean(
    (Array.isArray(rec.rv) && rec.rv.length >= 2 && (rec.rv[1] ?? 0) > 0)
    || (rec.rv === undefined && Array.isArray(rec.v3) && (rec.v3[2] ?? 0) > 0)
  );
  if (hasExplicitRv) {
    if (shouldApplyLiveField(`${key}:rv`, stamp)) {
      spct = rec.rv?.[0] ?? rec.v3?.[1] ?? spct;
      scnt = rec.rv?.[1] ?? rec.v3?.[2] ?? scnt;
    }
  }
  let deckV3 = prev?.[3] ?? 0;
  if (rec.dk !== undefined || rec.v3?.[3] !== undefined) {
    if (shouldApplyLiveField(`${key}:dk`, stamp)) {
      deckV3 = rec.dk ?? rec.v3?.[3] ?? deckV3;
    }
  }

  LIVE.steam[key] = nextKnown === 15
    ? [nextMask, spct, scnt, deckV3, regPrices[0], regPrices[1], regPrices[2], regPrices[3]]
    : [nextMask, spct, scnt, deckV3, regPrices[0], regPrices[1], regPrices[2], regPrices[3], nextKnown];
  if (!blockedByDelistFloor && rec.px && typeof rec.px === "object") {
    for (const [rk, rv] of Object.entries(rec.px)) {
      if (!REGION_KEYS.includes(rk) && REGION_META[rk] && rv && rv.st !== -1 && shouldApplyLiveField(`${key}:ext:${rk}`, stamp)) {
        LIVE_EXTRA_REGIONS.set(`${key}:${rk}`, rv);
        LIVE_STEAM_FETCH_FAILED.delete(`${key}:${rk}`);
        if (rv.st === 1 || rv.st === "live") {
          LIVE_EXTRA_ANY_LIVE.add(key);
        } else {
          shouldApplyLiveField(`${key}:nonlive:${rk}`, stamp);
        }
        if (Object.prototype.hasOwnProperty.call(rv, "subId")) {
          shouldApplyLiveField(`${key}:sub:${rk}`, stamp);
        }
      }
    }
  }
  if (!blockedByDelistFloor && rec.p && typeof rec.p === "object") {
    for (const [rk, rv] of Object.entries(rec.p)) {
      if (!REGION_KEYS.includes(rk) && REGION_META[rk] && rv !== null && rv !== undefined && shouldApplyLiveField(`${key}:ext:${rk}`, stamp)) {
        LIVE_EXTRA_REGIONS.set(`${key}:${rk}`, rv);
        LIVE_STEAM_FETCH_FAILED.delete(`${key}:${rk}`);
        if (Array.isArray(rv) || rv === 1 || rv === 2 || (typeof rv === "number" && rv > 2) || rv?.st === 1) {
          LIVE_EXTRA_ANY_LIVE.add(key);
        }
      }
    }
  }
  syncLiveOverlayIntoAllRegCache(key);
  if (isBundle) {
    LIVE_SALE_VER += 1;
    return true;
  }
  if (rec.ccu != null && shouldApplyLiveField(`${key}:ccu`, stamp)) LIVE_CCU_BY_AID.set(aid, Number(rec.ccu));
  const applyHd = Boolean(rec.hd && shouldApplyLiveField(`${key}:hd`, stamp));
  if (applyHd) LIVE_HDR_BY_AID.set(aid, rec.hd);
  const applyZh = Boolean(rec.zh && shouldApplyLiveField(`${key}:zh`, stamp));
  const applyNm = Boolean(rec.nm && shouldApplyLiveField(`${key}:nm`, stamp));
  const applyYr = Boolean(rec.yr && shouldApplyLiveField(`${key}:yr`, stamp));
  if (applyZh || applyNm || applyYr) {
    const prevEdge = EDGE_DELTA_APPS.get(aid) || {};
    EDGE_DELTA_APPS.set(aid, {
      ...prevEdge,
      ...rec,
      a: aid,
      zh: applyZh ? rec.zh : (prevEdge.zh || ""),
      nm: applyNm ? rec.nm : (prevEdge.nm || ""),
      yr: applyYr ? rec.yr : (prevEdge.yr || null),
    });
  }

  const w = WORK_BY_STEAM_AID.get(aid);
  if (w) applyLiveToWork(w);
  const rel = getKnownReleaseById(`steam:app:${aid}`);
  if (rel) {
    if (spct != null && scnt > 0) { rel.spct = spct; rel.scnt = scnt; }
    if (rel.kind !== "soundtrack") {
      if (deckV3 === 2) rel.deck = "verified";
      else if (deckV3 === 1) rel.deck = "playable";
    }
    if (applyHd && (!rel.cov || rel.cov === `st:${aid}`)) rel.cov = `st:${aid}/${rec.hd}`;
    if (applyYr && (!rel.year || rel._yrFromLive)) {
      rel.year = rec.yr;
      rel._yrFromLive = true;
    }
    if (rel.isShardedSteam) {
      if (applyZh) {
        const prevOrig = rel.secName || rel.name;
        rel.name = rec.zh;
        if (applyNm && rec.nm !== rec.zh) rel.secName = rec.nm;
        else if (prevOrig && prevOrig !== rec.zh) rel.secName = prevOrig;
        rel._search = null;
        if (Array.isArray(rel._searchParts) && !rel._searchParts.includes(rec.zh)) rel._searchParts.push(rec.zh);
      } else if (applyNm) {
        if (/^Steam App \d+$/.test(rel.name || "")) {
          rel.name = rec.nm;
          rel._search = null;
        } else if (rel.name !== rec.nm && !rel.secName) {
          rel.secName = rec.nm;
        }
      }
    }
  }
  if (COLLECTION?.offers && (deckV3 === 2 || deckV3 === 1)) {
    const ridKey = `steam:app:${aid}`;
    const nextDeck = deckV3 === 2 ? "verified" : "playable";
    for (const o of COLLECTION.offers) {
      if (o[16] === ridKey && o[1] !== "soundtrack" && o[6] !== nextDeck) {
        o[6] = nextDeck;
      }
    }
  }
  LIVE_SALE_VER += 1;
  return true;
}

function hydrateShardedSteamTuple(row) {
  // [0:aid, 1:name, 2:name_zh, 3:kindCode(0=game,1=dlc,2=music,3=demo,4=other), 4:stCode(1/4/2/3), 5:yr, 6:parentAid, 7:platMask, 8:isFree, 9:hdrSub]
  const aid = Number(row[0]);
  const name = row[1] || `Steam App ${aid}`;
  const zh = row[2] || "";
  const kindCode = row[3] ?? 0;
  const stCode = row[4] ?? 1;
  const yr = row[5] || null;
  const parentAid = row[6] || 0;
  const pm = row[7] ?? 0;
  const hdrSub = LIVE_HDR_BY_AID.get(aid) || row[9] || "";

  const kind = kindCode === 1 ? "dlc" : kindCode === 2 ? "soundtrack" : kindCode === 3 ? "demo" : kindCode === 4 ? "other" : "game";
  const prodFlags = kindCode === 1 ? 1 : kindCode === 2 ? 2 : 0;
  const systems = [];
  if (pm & 1) systems.push("Windows");
  if (pm & 2) systems.push("macOS");
  if (pm & 4) systems.push("Linux");

  const selfWork = WORK_BY_STEAM_AID.get(aid) || null;
  const hostWork = parentAid > 0 ? (WORK_BY_STEAM_AID.get(parentAid) || null) : null;
  const primaryWork = selfWork || hostWork;
  const allWorks = [selfWork, hostWork].filter((v, idx, arr) => v && arr.indexOf(v) === idx);
  if (!systems.length && selfWork?.plats?.length) {
    for (const pl of selfWork.plats) {
      if (["Windows", "macOS", "Linux"].includes(pl)) systems.push(pl);
    }
  }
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
    year: releaseYear(kind, yr, primaryWork?.year),
    saleCode: stCode,
    ownSt: liveOwn ? "owned" : null,
    shareMode: liveOwn ? (liveOwn.shareable ? "steam_family" : "none") : "none",
    acqAt: null,
    acqOrd: null,
    acqPrec: "unknown",
    systems,
    workIds: allWorks.map(w => w.id),
    primaryWork,
    allWorks,
    deck: kind === "soundtrack" ? null : (inf?.deck || (kind === "game" ? selfWork?.deck : null) || null),
    spct: inf?.spct ?? selfWork?.spct ?? null,
    scnt: inf?.scnt ?? selfWork?.scnt ?? null,
    cov: hdrSub ? `st:${aid}/${hdrSub}` : `st:${aid}`,
    url: `https://store.steampowered.com/app/${aid}/`,
    isShardedSteam: true,
    _search: null,
    _searchParts: [dispTitle, secName, String(aid), ...allWorks.map(w => w.title)],
  };
}

function buildReleaseFromEdgeObj(aidNum, rec) {
  const aid = Number(aidNum);
  if (!rec || (!rec.nm && !rec.zh)) return null;
  const hdr = rec.hd || LIVE_HDR_BY_AID.get(aid) || "";
  const built = hydrateShardedSteamTuple([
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
  if (built && rec.yr) built._yrFromLive = true;
  return built;
}

async function lookupSteamShardRelease(aidNum) {
  const aid = Number(aidNum);
  if (!Number.isInteger(aid) || aid <= 0) return null;
  const existing = getKnownReleaseById(`steam:app:${aid}`);
  if (existing) return existing;
  if (EDGE_DELTA_APPS.has(aid)) {
    const dRel = buildReleaseFromEdgeObj(aid, EDGE_DELTA_APPS.get(aid));
    if (dRel) {
      SHARDED_STEAM_REL_BY_ID.set(dRel.id, dRel);
      return dRel;
    }
  }
  const hex = (aid & 0xff).toString(16).padStart(2, "0");
  if (!STEAM_BUCKET_CACHE.has(hex)) {
    STEAM_BUCKET_CACHE.set(
      hex,
      loadJson(`./data/steam/b${hex}.json`).catch(() => {
        STEAM_BUCKET_CACHE.delete(hex);
        return [];
      })
    );
  }
  const bucket = await STEAM_BUCKET_CACHE.get(hex);
  const found = bucket.find(r => r[0] === aid);
  if (!found) return null;
  const hydrated = hydrateShardedSteamTuple(found);
  if (hydrated) SHARDED_STEAM_REL_BY_ID.set(hydrated.id, hydrated);
  return hydrated;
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
        STEAM_LONGTAIL_PROMISE = null;
        return [];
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
            _search: null,
            _searchParts: [dispTitle, secName, `bundle ${bid}`, String(bid), parentWork?.title],
          };
          RELEASE_BY_ID.set(rid, relObj);
          if (RELEASES) {
            RELEASES.push(relObj);
            indexReleaseByStore(relObj, false);
          }
        }
        BUNDLES_LOADED = true;
      })
      .catch(() => {
        BUNDLES_PROMISE = null;
      });
  }
  return BUNDLES_PROMISE;
}

let SUPPRESS_BG_LIVE_SEQ = -1;

async function fetchEdgeLiveItems(rawIds, includePlayers = false, forceNoCache = false, callerSeq = null) {
  const now = Date.now();
  const effSteamReg = STEAM_NATIVE_REGS.has(activeRegion) ? activeRegion : "eu";
  const isOffCore = !REGION_KEYS.includes(effSteamReg);
  const regScope = isOffCore ? effSteamReg : "core";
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

  const hadExpiredPrior = clean.some((tok) => {
    const st = REGION_KEYS.includes(effSteamReg)
      ? LIVE_FIELD_STAMPS.get(`${tok}:p:${effSteamReg}`)
      : LIVE_FIELD_STAMPS.get(`${tok}:ext:${effSteamReg}`);
    return isRegStampWallExpired(st, now);
  });
  const markSteamFetchFailed = (failSeq) => {
    const failWallMs = Date.now();
    const failedRegs = isOffCore ? [...REGION_KEYS, effSteamReg] : REGION_KEYS;
    let anyMarked = false;
    for (const tok of clean) {
      let tokMarked = false;
      for (const rk of failedRegs) {
        const pSt = REGION_KEYS.includes(rk)
          ? LIVE_FIELD_STAMPS.get(`${tok}:p:${rk}`)
          : LIVE_FIELD_STAMPS.get(`${tok}:ext:${rk}`);
        if (!pSt || isRegStampWallExpired(pSt, failWallMs)) {
          LIVE_STEAM_FETCH_FAILED.set(`${tok}:${rk}`, { ts: 0, seq: failSeq, wallMs: failWallMs });
          tokMarked = true;
          anyMarked = true;
        }
      }
      if (tokMarked) {
        syncVisibleSteamPricePanels(tok, true);
      }
    }
    if (anyMarked) updateRegionUI();
  };
  let reqSeq = ++EDGE_MUT_SEQ;
  try {
    const fetchOnce = async (useNoCache) => {
      const qs = new URLSearchParams({ ids: clean.join(",") });
      if (isOffCore) qs.set("cc", effSteamReg);
      if (includePlayers) qs.set("players", "1");
      if (useNoCache) qs.set("nocache", "1");
      return fetch(`${EDGE_API}/v1/items?${qs.toString()}`, {
        signal: AbortSignal.timeout(5500),
      });
    };
    let usedNoCache = Boolean(forceNoCache || hadExpiredPrior);
    let resp = await fetchOnce(usedNoCache);
    if (!resp.ok) {
      markSteamFetchFailed(reqSeq);
      return {};
    }
    let data = await resp.json();
    if (data?.ok === false) {
      markSteamFetchFailed(reqSeq);
      return {};
    }
    const probeHasRawTs = data?.ts !== undefined || data?.synced_ts !== undefined;
    const probeRawTs = data?.ts ?? data?.synced_ts;
    const probeWallMs = effectiveEdgeWallMs(probeRawTs, Date.now());
    if (!usedNoCache && probeHasRawTs && (Date.now() - probeWallMs) > LIVE_QUOTE_TTL_MS) {
      usedNoCache = true;
      reqSeq = ++EDGE_MUT_SEQ;
      resp = await fetchOnce(true);
      if (!resp.ok) {
        markSteamFetchFailed(reqSeq);
        return {};
      }
      data = await resp.json();
      if (data?.ok === false) {
        markSteamFetchFailed(reqSeq);
        return {};
      }
    }
    const finalRawTs = data?.ts ?? data?.synced_ts;
    const finalTsNum = Number(finalRawTs || 0);
    const stamp = {
      ts: Number.isFinite(finalTsNum) && finalTsNum > 0 ? finalTsNum : 0,
      seq: reqSeq,
      wallMs: effectiveEdgeWallMs(finalRawTs, Date.now()),
    };
    const items = data?.items || {};
    let gotLiveUpdate = false;
    let anyActivePriceChanged = false;
    let anyRegionCardPriceChanged = false;
    let anyItemVisualChanged = false;
    const changedVisualToks = new Set();
    const changedPriceToks = new Set();
    const allCoreSig = (t) => REGION_KEYS.map(rk => offerInfoSig(getSteamRegionInfo(t, rk))).join("||");
    for (const [k, rec] of Object.entries(items)) {
      const tok = String(k).toLowerCase().startsWith("b:") ? String(k).toLowerCase() : String(Number(k));
      const hasFreshReg = Boolean(rec && (rec.v3 != null || rec.p !== undefined || rec.m8 !== undefined || (rec.rok != null && rec.rok > 0)));
      if (hasFreshReg && (!isOffCore || data.extra_ok !== false)) {
        FRESH_ITEM_TS.set(`${tok}:${regScope}`, now);
      }
      if (hasFreshReg && regScope !== "core" && data.reg_ok === 15) FRESH_ITEM_TS.set(`${tok}:core`, now);
      const prevSig = offerInfoSig(getSteamRegionInfo(tok, activeRegion));
      const prevCoreSig = allCoreSig(tok);
      const prevRow = LIVE?.steam?.[tok];
      const prevDeck = Array.isArray(prevRow) ? (prevRow[3] ?? null) : null;
      const prevSpct = Array.isArray(prevRow) ? (prevRow[1] ?? null) : null;
      const prevScnt = Array.isArray(prevRow) ? (prevRow[2] ?? null) : null;
      const prevCcu = !tok.startsWith("b:") ? (LIVE_CCU_BY_AID.get(Number(tok)) ?? null) : null;
      const trackedRel = !tok.startsWith("b:") ? getKnownReleaseById(`steam:app:${tok}`) : null;
      const prevTitleSig = trackedRel ? `${trackedRel.name || ""}|${trackedRel.secName || ""}|${trackedRel.year || ""}` : "";
      mergeEdgeItemIntoLive(tok, rec, stamp);
      const nextSig = offerInfoSig(getSteamRegionInfo(tok, activeRegion));
      const nextCoreSig = allCoreSig(tok);
      const nextRow = LIVE?.steam?.[tok];
      const nextDeck = Array.isArray(nextRow) ? (nextRow[3] ?? null) : null;
      const nextSpct = Array.isArray(nextRow) ? (nextRow[1] ?? null) : null;
      const nextScnt = Array.isArray(nextRow) ? (nextRow[2] ?? null) : null;
      const nextCcu = !tok.startsWith("b:") ? (LIVE_CCU_BY_AID.get(Number(tok)) ?? null) : null;
      const nextTitleSig = trackedRel ? `${trackedRel.name || ""}|${trackedRel.secName || ""}|${trackedRel.year || ""}` : "";
      if (nextDeck !== prevDeck || nextSpct !== prevSpct || nextScnt !== prevScnt || nextCcu !== prevCcu) {
        anyItemVisualChanged = true;
        changedVisualToks.add(tok);
      }
      if (nextTitleSig !== prevTitleSig) {
        anyRegionCardPriceChanged = true;
        anyItemVisualChanged = true;
        changedPriceToks.add(tok);
        changedVisualToks.add(tok);
      }
      if (nextCoreSig !== prevCoreSig) {
        anyRegionCardPriceChanged = true;
        anyItemVisualChanged = true;
        changedPriceToks.add(tok);
        changedVisualToks.add(tok);
      }
      if (nextSig !== prevSig) {
        anyActivePriceChanged = true;
        anyRegionCardPriceChanged = true;
        anyItemVisualChanged = true;
        changedPriceToks.add(tok);
        changedVisualToks.add(tok);
        if (isOffCore || tok.startsWith("b:")) {
          gotLiveUpdate = true;
        }
      }
    }
    const regOkBits = Number(data?.reg_ok ?? 15);
    const extraWasOk = data?.extra_ok !== false;
    if (regOkBits < 15 || (isOffCore && !extraWasOk)) {
      const failPartWallMs = Date.now();
      const missingRegs = [];
      for (const [rk, bit] of [["cn", 1], ["hk", 2], ["jp", 4], ["us", 8]]) {
        if (!(regOkBits & bit)) missingRegs.push(rk);
      }
      if (isOffCore && !extraWasOk) missingRegs.push(effSteamReg);
      for (const tok of clean) {
        let tokPartMarked = false;
        for (const rk of missingRegs) {
          const pSt = REGION_KEYS.includes(rk)
            ? LIVE_FIELD_STAMPS.get(`${tok}:p:${rk}`)
            : LIVE_FIELD_STAMPS.get(`${tok}:ext:${rk}`);
          if (!pSt || isRegStampWallExpired(pSt, failPartWallMs)) {
            LIVE_STEAM_FETCH_FAILED.set(`${tok}:${rk}`, { ts: 0, seq: reqSeq, wallMs: failPartWallMs });
            tokPartMarked = true;
            anyActivePriceChanged = true;
            changedPriceToks.add(tok);
          }
        }
        if (tokPartMarked) syncVisibleSteamPricePanels(tok, true);
      }
    }
    if (anyActivePriceChanged) {
      updateRegionUI();
    }
    const mergedToks = new Set();
    for (const k of Object.keys(items)) {
      const mTok = String(k).toLowerCase().startsWith("b:") ? String(k).toLowerCase() : String(Number(k));
      if (mTok && mTok !== "0" && mTok !== "NaN") mergedToks.add(mTok);
    }
    for (const mTok of mergedToks) {
      syncVisibleSteamPricePanels(mTok, changedPriceToks.has(mTok));
    }
    const isActiveBlockingCaller = callerSeq != null && callerSeq === ROUTE_SEQ;
    if (!isActiveBlockingCaller) {
      if ((gotLiveUpdate || anyActivePriceChanged || anyItemVisualChanged) && (!$("#view-catalog").hidden || !$("#view-collection").hidden)) {
        clearTimeout(offCorePaintTimer);
        offCorePaintTimer = setTimeout(() => { void route(true); }, 60);
      } else if (anyItemVisualChanged && !$("#view-work").hidden) {
        const wEl = $("#work-detail-container");
        const activeW = wEl?.dataset?.renderedWorkId ? WORK_BY_ID.get(wEl.dataset.renderedWorkId) : null;
        if (activeW) {
          const wToks = (activeW.stAll ?? []).map(s => String(Number(s[0]))).filter(x => x && x !== "0" && x !== "NaN");
          const touchesWorkVisual = wToks.some(t => changedVisualToks.has(t));
          const touchesWorkPrice = wToks.some(t => changedPriceToks.has(t));
          if (touchesWorkVisual) {
            const freshDeck = (activeW.ownVers ?? []).find(v => v[3] === "verified" || v[3] === "playable")?.[3] || activeW.deck;
            const primaryAid = (activeW.stAll ?? []).map(s => Number(s[0])).find(Boolean) || null;
            syncDetailSteamMetaInPlace(wEl, {
              deckVal: freshDeck,
              spct: activeW.spct,
              scnt: activeW.scnt,
              ccu: primaryAid && LIVE_CCU_BY_AID.has(primaryAid) ? LIVE_CCU_BY_AID.get(primaryAid) : null,
            });
            if (touchesWorkPrice) {
              SUPPRESS_BG_LIVE_SEQ = ROUTE_SEQ + 1;
              void route(true);
            }
          }
        }
      } else if (anyItemVisualChanged && !$("#view-release").hidden) {
        const rEl = $("#release-detail-container");
        const renderedRid = rEl?.dataset?.renderedReleaseId || "";
        const activeR = renderedRid
          ? (getKnownReleaseById(renderedRid) || (rEl?._renderedRelObj?.id === renderedRid ? rEl._renderedRelObj : null))
          : null;
        const rTok = getSteamLiveTokenForRelease(activeR);
        if (activeR && rTok) {
          if (changedVisualToks.has(rTok)) {
            const rAid = !rTok.startsWith("b:") ? Number(rTok) : null;
            syncDetailSteamMetaInPlace(rEl, {
              deckVal: activeR.deck,
              spct: activeR.spct,
              scnt: activeR.scnt,
              ccu: rAid && LIVE_CCU_BY_AID.has(rAid) ? LIVE_CCU_BY_AID.get(rAid) : null,
              relObj: activeR,
            });
            if (changedPriceToks.has(rTok)) {
              SUPPRESS_BG_LIVE_SEQ = ROUTE_SEQ + 1;
              void route(true);
            }
          }
        }
      }
    }
    return items;
  } catch {
    markSteamFetchFailed(reqSeq);
    return {};
  }
}

function switchNsuidForMarket(row, reg) {
  if (!row) return null;
  if (reg === "hk" || reg === "tw") return row[10];
  if (reg === "jp") return row[11];
  if (AMERICAS_SWITCH_CC[reg]) return row[12];
  if (PAL_SWITCH_MKTS[reg]) return row[13];
  if (reg === "kr") return row[14];
  return null;
}

// Refresh the actual storefront used for each reference price. A US-only
// NSUID sent to the HK price endpoint can otherwise look unavailable.
async function refreshSwitchDetail(ids) {
  const groups = new Map();
  for (const id of ids) {
    const info = getMultiStoreOfferInfo("nintendo_eshop", id, activeRegion);
    if (info?.status === "retail_only") continue;
    let market = activeRegion;
    if (!SWITCH_NATIVE_REGS.has(market)) {
      const ns = info?.nsuids;
      market = ["hk", "jp", "us"].find(r => ns?.[r] && r === info?.priceReg)
        || ["hk", "jp", "us"].find(r => ns?.[r]) || activeRegion;
    }
    if (!groups.has(market)) groups.set(market, []);
    groups.get(market).push(id);
  }
  await Promise.all([...groups].map(([market, keys]) => fetchEdgeMultiStoreItems("nintendo_eshop", keys, false, market)));
}

async function fetchEdgeMultiStoreItems(store, rawIds, forceNoCache = false, reg = activeRegion) {
  if (store !== "nintendo_eshop" && store !== "gog") return {};
  const now = Date.now();
  const queryIds = [];
  const queryToExtKeys = new Map();
  const seenExt = new Set();

  for (const x of (rawIds || [])) {
    const extK = String(x ?? "").trim();
    if (!extK || seenExt.has(extK)) continue;
    seenExt.add(extK);
    if (!forceNoCache && now - (FRESH_MS_TS.get(`${store}:${extK}:${reg}`) || 0) <= 60000) continue;

    let qId = extK;
    if (store === "nintendo_eshop") {
      const sp = MULTISTORE_PRICES?.switch?.[extK];
      const knownNs = switchNsuidForMarket(sp, reg) || (!SWITCH_NATIVE_REGS.has(reg) ? sp?.[10] : null);
      if (knownNs && /^700\d{11}$/.test(String(knownNs))) {
        qId = String(knownNs);
      } else if (/^0[14]00[0-9a-f]{12}$/i.test(extK)) {
        // Check 16-hex Switch/Switch 2 title_id BEFORE digit test so all-digit title_ids (e.g. 0100000000010000 Super Mario Odyssey) resolve regional NSUIDs!
        qId = extK.toLowerCase();
      } else if (/^700\d{11}$/.test(extK) || /^\d{10,15}$/.test(extK)) {
        qId = extK;
      } else {
        FRESH_MS_TS.set(`${store}:${extK}:${reg}`, now);
        continue;
      }
    }
    if (!queryToExtKeys.has(qId)) {
      queryToExtKeys.set(qId, []);
      queryIds.push(qId);
    }
    queryToExtKeys.get(qId).push(extK);
    if (queryIds.length >= 24) break;
  }
  if (!queryIds.length) return {};
  const mergedOut = {};
  let gotUpdate = false;
  for (let i = 0; i < queryIds.length; i += 12) {
    const batchIds = queryIds.slice(i, i + 12);
    try {
      const batchHadExpiredPrior = batchIds.some((qId) =>
        (queryToExtKeys.get(qId) || [qId]).some((extK) => {
          const mk = `${store}:${extK}:${reg}`;
          return isRegStampWallExpired(LIVE_MS_STAMPS.get(mk), Date.now())
            || isRegStampWallExpired(LIVE_MS_FAILED.get(mk), Date.now());
        })
      );
      const fetchBatchOnce = async (useNoCache) => {
        const seqVal = ++EDGE_MUT_SEQ;
        const qs = new URLSearchParams({ store, ids: batchIds.join(","), cc: reg });
        if (useNoCache) qs.set("nocache", "1");
        const r = await fetch(`${EDGE_API}/v1/multistore-items?${qs.toString()}`, {
          signal: AbortSignal.timeout(5500),
        });
        return { seqVal, r };
      };
      let usedNoCache = Boolean(forceNoCache || batchHadExpiredPrior);
      let { seqVal: reqMutSeq, r: resp } = await fetchBatchOnce(usedNoCache);
      let data = null;
      if (resp.ok) {
        data = await resp.json();
        const probeHasRawTs = data?.ts !== undefined || data?.synced_ts !== undefined;
        const probeRawTs = data?.ts ?? data?.synced_ts;
        const probeWallMs = effectiveEdgeWallMs(probeRawTs, Date.now());
        if (!usedNoCache && probeHasRawTs && (Date.now() - probeWallMs) > LIVE_QUOTE_TTL_MS) {
          usedNoCache = true;
          const retryRes = await fetchBatchOnce(true);
          reqMutSeq = retryRes.seqVal;
          resp = retryRes.r;
          data = resp.ok ? await resp.json() : null;
        }
      }
      if (!resp.ok || !data) {
        const failWallMs = Date.now();
        const failStamp = { ts: 0, seq: reqMutSeq, wallMs: failWallMs };
        for (const qId of batchIds) {
          for (const extK of (queryToExtKeys.get(qId) || [qId])) {
            const msKey = `${store}:${extK}:${reg}`;
            if (!getFreshLiveMsRec(store, extK, reg, failWallMs)) {
              LIVE_MS_FAILED.set(msKey, failStamp);
              syncVisibleMultiStorePricePanels(store, extK, false);
            }
          }
        }
        continue;
      }
      const items = data?.items || {};
      const respMarket = data?.market || reg;
      const respIsRef = Boolean(data?.is_ref_market);
      const batchHasRawTs = data?.ts !== undefined || data?.synced_ts !== undefined;
      const batchRawTs = data?.ts ?? data?.synced_ts;
      const batchSrvTsNum = Number(batchRawTs || 0);
      const batchSrvTs = Number.isFinite(batchSrvTsNum) && batchSrvTsNum > 0 ? batchSrvTsNum : 0;
      const batchNowMs = Date.now();
      const batchWallMs = effectiveEdgeWallMs(batchRawTs, batchNowMs);
      const batchIsExpired = batchHasRawTs && (batchNowMs - batchWallMs) > LIVE_QUOTE_TTL_MS;
      const batchStamp = { ts: batchSrvTs, seq: reqMutSeq, wallMs: batchWallMs };
      Object.assign(mergedOut, items);
      for (const qId of batchIds) {
        const extList = queryToExtKeys.get(qId) || [qId];
        const rec = items[qId];
        const isUnverifiedGogLock = Boolean(store === "gog" && data?.ok === false && rec?.st === 0 && !rec?.anyLive);
        for (const extK of extList) {
          if (!batchIsExpired && !isUnverifiedGogLock && rec && typeof rec === "object" && rec.st !== -1) {
            const msKey = `${store}:${extK}:${reg}`;
            const prevSig = offerInfoSig(getMultiStoreOfferInfo(store, extK, reg));
            FRESH_MS_TS.set(msKey, batchWallMs);
            const effPriceReg = rec.priceReg || rec.market || respMarket || reg;
            const isRef = Boolean(rec.isRefMarket ?? respIsRef ?? (effPriceReg !== reg));
            const directKey = (isRef && effPriceReg && effPriceReg !== reg) ? `${store}:${extK}:${effPriceReg}` : "";
            const prevDirectStamp = directKey ? LIVE_MS_STAMPS.get(directKey) : null;
            const blockedByNewerDirect = Boolean(directKey && prevDirectStamp && !isStampNewer(batchStamp, prevDirectStamp));
            if (blockedByNewerDirect) {
              const prevRefRec = LIVE_MS_CACHE.get(msKey);
              if (prevRefRec && prevRefRec.isRefMarket && prevRefRec.priceReg === effPriceReg && !isStampNewer(prevRefRec._stamp, prevDirectStamp)) {
                LIVE_MS_CACHE.delete(msKey);
              }
            } else {
              if (shouldApplyMsField(msKey, batchStamp)) {
                LIVE_MS_CACHE.set(msKey, {
                  ...rec,
                  priceReg: effPriceReg,
                  isRefMarket: isRef,
                  localSt: rec.localSt ?? (isRef ? -1 : rec.st),
                  _ts: batchWallMs,
                  _wallMs: batchWallMs,
                  _stamp: batchStamp,
                });
                LIVE_MS_FAILED.delete(msKey);
              }
              if (directKey && shouldApplyMsField(directKey, batchStamp)) {
                LIVE_MS_CACHE.set(directKey, {
                  ...rec,
                  priceReg: effPriceReg,
                  isRefMarket: false,
                  localSt: rec.st,
                  mktNote: "",
                  _ts: batchWallMs,
                  _wallMs: batchWallMs,
                  _stamp: batchStamp,
                });
                LIVE_MS_FAILED.delete(directKey);
              }
            }
            const nextSig = offerInfoSig(getMultiStoreOfferInfo(store, extK, reg));
            if (nextSig !== prevSig) {
              gotUpdate = true;
              syncVisibleMultiStorePricePanels(store, extK);
            }
          } else {
            const failKey = `${store}:${extK}:${reg}`;
            FRESH_MS_TS.set(failKey, batchIsExpired ? batchWallMs : (now - 40000));
            if (!getFreshLiveMsRec(store, extK, reg, Date.now())) {
              LIVE_MS_FAILED.set(failKey, { ts: batchSrvTs, seq: reqMutSeq, wallMs: batchIsExpired ? batchWallMs : Date.now() });
              syncVisibleMultiStorePricePanels(store, extK, false);
            }
          }
        }
      }
    } catch {
      const failWallMs = Date.now();
      const failStamp = { ts: 0, seq: ++EDGE_MUT_SEQ, wallMs: failWallMs };
      for (const qId of batchIds) {
        for (const extK of (queryToExtKeys.get(qId) || [qId])) {
          const msKey = `${store}:${extK}:${reg}`;
          if (!getFreshLiveMsRec(store, extK, reg, failWallMs)) {
            LIVE_MS_FAILED.set(msKey, failStamp);
            syncVisibleMultiStorePricePanels(store, extK, false);
          }
        }
      }
    }
  }
  if (gotUpdate && !$("#view-catalog").hidden) {
    clearTimeout(offCorePaintTimer);
    offCorePaintTimer = setTimeout(() => { void route(true); }, 90);
  }
  return mergedOut;
}

function compactAlnumKey(s) {
  return String(s || "").toLowerCase().replace(/[^0-9a-z\u4e00-\u9fff\u3040-\u30ff]+/g, "");
}

function addWorkToListMap(map, key, w) {
  if (!key || !w) return;
  let arr = map.get(key);
  if (!arr) {
    arr = [];
    map.set(key, arr);
  }
  if (!arr.includes(w)) arr.push(w);
}

function addWorkToSteamListMap(aid, w, isBase) {
  if (!aid || !w) return;
  let arr = WORKS_BY_STEAM_AID.get(aid);
  if (!arr) {
    arr = [];
    arr._baseCnt = 0;
    WORKS_BY_STEAM_AID.set(aid, arr);
  }
  const existingIdx = arr.indexOf(w);
  if (existingIdx >= 0) {
    if (isBase && existingIdx >= (arr._baseCnt || 0)) {
      arr.splice(existingIdx, 1);
      arr.splice(arr._baseCnt || 0, 0, w);
      arr._baseCnt = (arr._baseCnt || 0) + 1;
    }
  } else if (isBase) {
    arr.splice(arr._baseCnt || 0, 0, w);
    arr._baseCnt = (arr._baseCnt || 0) + 1;
  } else {
    arr.push(w);
  }
  WORK_BY_STEAM_AID.set(aid, arr[0]);
}

function indexWorkIntoLookupMaps(w) {
  if (!w) return;
  WORK_BY_ID.set(w.id, w);
  WORK_NORM_TITLE_BUILT = false;
  for (const s of (w.stAll || [])) {
    if (s[0]) {
      const aid = Number(s[0]);
      addWorkToSteamListMap(aid, w, !s[2]);
    }
  }
  for (const m of (w.msAll || [])) {
    if (m[0] && m[1]) addWorkToListMap(WORKS_BY_MS_KEY, `${m[0]}:${m[1]}`, w);
  }
  for (const v of (w.vers || [])) {
    if (v[0] && v[0] !== "steam" && v[10]) addWorkToListMap(WORKS_BY_MS_KEY, `${v[0]}:${v[10]}`, w);
  }
}

function rebuildAllWorkLookupMaps() {
  WORK_BY_ID = new Map();
  WORK_BY_STEAM_AID = new Map();
  WORKS_BY_STEAM_AID = new Map();
  WORKS_BY_MS_KEY = new Map();
  WORK_NORM_TITLE_BUILT = false;
  for (const w of ALL_WORKS) indexWorkIntoLookupMaps(w);
}

function ensureWorkNormTitleIndex() {
  if (WORK_NORM_TITLE_BUILT) return;
  WORK_BY_NORM_TITLE = new Map();
  AMBIGUOUS_NORM_TITLES = new Set();
  for (const w of ALL_WORKS) {
    for (const rawT of [w.title, w.subtitle]) {
      const tk = compactAlnumKey(rawT);
      if (!tk) continue;
      const prev = WORK_BY_NORM_TITLE.get(tk);
      if (prev && prev.id !== w.id) {
        AMBIGUOUS_NORM_TITLES.add(tk);
      } else if (!prev) {
        WORK_BY_NORM_TITLE.set(tk, w);
      }
    }
  }
  WORK_NORM_TITLE_BUILT = true;
}

function lookupUniqueWorkByTitle(rawTitle) {
  ensureWorkNormTitleIndex();
  const tk = compactAlnumKey(rawTitle);
  if (!tk || AMBIGUOUS_NORM_TITLES.has(tk)) return null;
  return WORK_BY_NORM_TITLE.get(tk) || null;
}

function registerMultiStoreSearchOrDeltaObj(ms) {
  const st = ms.store || ms.s;
  let extId = String(ms.ext_id || ms.id || "").trim();
  if (!st || !extId) return null;
  if (st === "nintendo_eshop" && NSO_CLASSIC_EXT_RE.test(extId)) return null;
  if (st === "nintendo_eshop" && SWITCH_EXT_BY_NSUID.has(extId)) {
    extId = SWITCH_EXT_BY_NSUID.get(extId);
  }
  const rid = makeReleaseId(st, extId);
  const switchRow = st === "nintendo_eshop" ? MULTISTORE_PRICES?.switch?.[extId] : null;
  if (ms.prices || ms.p) {
    for (const [rk, rv] of Object.entries(ms.prices || ms.p || {})) {
      // A search for the US ID can return "not_found" for Japan. It says
      // nothing about a different Japanese ID attached to the same game.
      const expected = switchNsuidForMarket(switchRow, rk);
      const requestedId = String(ms.ext_id || ms.id || "");
      const nsuid = rv?.nsuid || (/^700\d{11}$/.test(requestedId) ? requestedId : null);
      if (switchRow && nsuid && String(expected || "") !== String(nsuid)) continue;
      const wallMs = ms.u > 0 ? Number(ms.u) * 1000 : Date.now();
      if (Date.now() - wallMs > LIVE_QUOTE_TTL_MS || getFreshLiveMsRec(st, extId, rk)) continue;
      if (Array.isArray(rv)) {
        const [fVal, oVal, dVal] = rv;
        if (fVal != null) {
          const defCur = rk === "jp" ? "JPY" : rk === "hk" ? "HKD" : rk === "us" ? "USD" : (REGION_META[rk]?.cur || "CNY");
          LIVE_MS_CACHE.set(`${st}:${extId}:${rk}`, {
            _wallMs: wallMs, nsuid,
            st: 1,
            cur: defCur,
            market: rk,
            priceReg: rk,
            isRefMarket: false,
            pk: fVal === 0 ? "free" : (dVal || 0) > 0 ? "sale" : "regular",
            f: fVal,
            o: oVal ?? fVal,
            d: dVal || 0,
          });
        }
      } else if (rv && typeof rv === "object") {
        LIVE_MS_CACHE.set(`${st}:${extId}:${rk}`, {
          st: rv.st ?? 1,
          ...rv,
          _wallMs: wallMs, nsuid,
          priceReg: rv.priceReg || rv.market || rk,
          isRefMarket: (rv.priceReg || rv.market || rk) !== rk,
        });
      }
    }
  }
  const rawTitle = ms.title || ms.zh || ms.nm || ms.name || extId;
  const rawOrig = ms.sec_title || (ms.zh && ms.nm && ms.zh !== ms.nm ? ms.nm : null);
  const rawKind = ms.kind || ms.kd || "game";
  const normKind = rawKind === "dlc" ? "dlc_minor" : rawKind;
  const prodFlags = normKind === "bundle" ? 4 : normKind.startsWith("dlc") ? 1 : normKind === "soundtrack" ? 2 : 0;
  const sys = Array.isArray(ms.systems || ms.sys) && (ms.systems || ms.sys).length
    ? (ms.systems || ms.sys)
    : defaultSystemsForStore(st, extId);
  const strippedBase = String(rawTitle || "").replace(/\s*(?:[-–—:：]?\s*)?(?:nintendo\s+switch\s*2?\s+edition|for\s+nintendo\s+switch|switch\s+edition|deluxe\s+edition|complete\s+edition)\s*$/i, "").trim();
  const knownWorks = WORKS_BY_MS_KEY.get(`${st}:${extId}`) || [];
  const matchedWork = knownWorks[0]
    || (normKind === "game" ? (
      lookupUniqueWorkByTitle(rawTitle)
      || (rawOrig ? lookupUniqueWorkByTitle(rawOrig) : null)
      || (strippedBase ? lookupUniqueWorkByTitle(strippedBase) : null)
    ) : null)
    || null;
  const allMatched = knownWorks.length ? knownWorks : (matchedWork ? [matchedWork] : []);
  return {
    id: rid,
    store: st,
    extId,
    kind: normKind,
    prodFlags,
    name: rawTitle,
    secName: rawOrig,
    year: releaseYear(normKind, ms.yr || null, matchedWork?.year),
    saleCode: ms.st ?? 1,
    ownSt: null,
    shareMode: st === "gog" && normKind === "game" ? "gog_drm_free" : "none",
    acqAt: null,
    acqOrd: null,
    acqPrec: "unknown",
    systems: sys,
    workIds: allMatched.map(w => w.id),
    primaryWork: matchedWork,
    allWorks: allMatched,
    deck: null,
    spct: null,
    scnt: null,
    cov: ms.cov || matchedWork?.cov || null,
    url: ms.url || null,
    _search: null,
    _searchParts: [rawTitle, rawOrig, extId],
  };
}

async function searchFullSteamUniverse(rawQuery) {
  const q = String(rawQuery || "").trim();
  if (!q) return [];
  const tokens = normSearch(q).split(/\s+/).filter(Boolean);
  const outById = new Map();

  if (/^\d{1,10}$/.test(q)) {
    const aid = Number(q);
    const [shRel, liveItems] = await Promise.all([
      lookupSteamShardRelease(aid),
      fetchEdgeLiveItems([aid], false, false),
    ]);
    const rel = shRel || buildReleaseFromEdgeObj(aid, liveItems?.[aid]);
    if (rel && !RELEASE_BY_ID.has(rel.id)) {
      outById.set(rel.id, rel);
    }
    return [...outById.values()];
  }

  const liveSearchPromise = fetch(`${EDGE_API}/v1/search?${new URLSearchParams({ q }).toString()}`, {
    signal: AbortSignal.timeout(3200),
  })
    .then(r => (r.ok ? r.json() : null))
    .catch(() => null);

  const [idxList, searchData] = await Promise.all([
    ensureSteamLongtailIndex(),
    liveSearchPromise,
  ]);
  const liveMatches = searchData?.items || [];
  const msMatches = searchData?.multistore_items || [];

  for (const it of liveMatches) {
    const aid = Number(it.appid || it.a);
    if (!aid) continue;
    mergeEdgeItemIntoLive(aid, it, { ts: Number(it.u || searchData?.ts || 0), seq: ++EDGE_MUT_SEQ });
    if (!RELEASE_BY_ID.has(`steam:app:${aid}`)) {
      const rel = buildReleaseFromEdgeObj(aid, it);
      if (rel) outById.set(rel.id, rel);
    }
  }

  for (const ms of msMatches) {
    const rel = registerMultiStoreSearchOrDeltaObj(ms);
    if (rel && !RELEASE_BY_ID.has(rel.id) && !outById.has(rel.id)) {
      outById.set(rel.id, rel);
    }
  }

  for (const entry of idxList) {
    if (outById.size >= 85) break;
    if (tokens.every(t => entry.s.includes(t))) {
      const aid = entry.r[0];
      const rid = `steam:app:${aid}`;
      if (!outById.has(rid) && !RELEASE_BY_ID.has(rid)) {
        const hdr = LIVE_HDR_BY_AID.get(aid) || "";
        outById.set(rid, hydrateShardedSteamTuple([aid, entry.r[1], entry.r[2], entry.r[3], entry.r[4], entry.r[5], 0, 1, 0, hdr]));
      }
    }
  }
  return [...outById.values()];
}

function synthesizeEdgeWork({ id, title, subtitle = null, year = null, cov = null, plats = [], deck = null, stEntry = null, msEntry = null }) {
  if (!id || !title) return null;
  if (WORK_BY_ID.has(id)) return WORK_BY_ID.get(id);
  const w = {
    id,
    title,
    subtitle: subtitle && subtitle !== title ? subtitle : null,
    year: year || null,
    cov: cov || null,
    icon: null,
    genres: [],
    plats: Array.isArray(plats) && plats.length ? [...plats] : ["Windows"],
    dev: "",
    wins: 0,
    noms: 0,
    vers: [],
    ownVers: [],
    borrowedVers: [],
    deck: deck || null,
    spct: null,
    scnt: null,
    mc: null,
    oc: null,
    vndb: null,
    vndb_v: null,
    thinky: 0,
    shard: null,
    st: stEntry || null,
    stAll: stEntry ? [stEntry] : [],
    msAll: msEntry ? [msEntry] : [],
    nso: [],
    awMask: 0,
    awBrk: null,
    seriesIds: [],
    seriesMasks: {},
    domCounts: null,
    maxDomOrgs: 0,
    hl: [],
    specMask: 0,
    specHl: null,
    poolMask: 0,
    poolTags: [],
    resSeriesIds: [],
    resGroupMask: 0,
    acq: null,
    acqMask: 0,
    tier: "mainstream",
    _edgeSynthesized: true,
    _search: null,
    _searchParts: [title, subtitle, stEntry?.[0] ? String(stEntry[0]) : null, msEntry?.[1] ? String(msEntry[1]) : null],
  };
  MAINSTREAM_WORKS.unshift(w);
  if (ALL_WORKS !== MAINSTREAM_WORKS) ALL_WORKS.unshift(w);
  indexWorkIntoLookupMaps(w);
  return w;
}

function removeSynthesizedEdgeWork(w) {
  if (!w || !w._edgeSynthesized) return;
  const idxM = MAINSTREAM_WORKS.indexOf(w);
  if (idxM >= 0) MAINSTREAM_WORKS.splice(idxM, 1);
  if (ALL_WORKS !== MAINSTREAM_WORKS) {
    const idxA = ALL_WORKS.indexOf(w);
    if (idxA >= 0) ALL_WORKS.splice(idxA, 1);
  }
  WORK_BY_ID.delete(w.id);
  for (const s of (w.stAll || [])) {
    const aid = Number(s[0]);
    const arr = WORKS_BY_STEAM_AID.get(aid);
    if (arr) {
      const i = arr.indexOf(w);
      if (i >= 0) {
        if (i < (arr._baseCnt || 0)) arr._baseCnt = Math.max(0, (arr._baseCnt || 0) - 1);
        arr.splice(i, 1);
      }
      if (!arr.length) {
        WORKS_BY_STEAM_AID.delete(aid);
        WORK_BY_STEAM_AID.delete(aid);
      } else {
        WORK_BY_STEAM_AID.set(aid, arr[0]);
      }
    } else if (WORK_BY_STEAM_AID.get(aid) === w) {
      WORK_BY_STEAM_AID.delete(aid);
    }
  }
  for (const m of (w.msAll || [])) {
    const mk = `${m[0]}:${m[1]}`;
    const arr = WORKS_BY_MS_KEY.get(mk);
    if (arr) {
      const i = arr.indexOf(w);
      if (i >= 0) arr.splice(i, 1);
      if (!arr.length) WORKS_BY_MS_KEY.delete(mk);
    }
  }
  WORK_NORM_TITLE_BUILT = false;
}

async function prefetchUnknownEdgeSteamApps(ownedDelta = []) {
  const unknown = [];
  const seen = new Set();
  for (const row of (ownedDelta || [])) {
    const aid = Number(Array.isArray(row) ? row[0] : row);
    if (!Number.isInteger(aid) || aid <= 0 || seen.has(aid)) continue;
    if (WORK_BY_STEAM_AID.has(aid) || WORKS_BY_STEAM_AID.has(aid) || RELEASE_BY_ID.has(`steam:app:${aid}`) || EDGE_DELTA_APPS.has(aid)) {
      continue;
    }
    seen.add(aid);
    unknown.push(aid);
  }
  if (!unknown.length) return;
  for (let i = 0; i < Math.min(unknown.length, 180); i += 60) {
    try {
      await fetchEdgeLiveItems(unknown.slice(i, i + 60), false, false);
    } catch {
      // Best-effort prefetch
    }
  }
}

function syncLiveIntoCollectionOffers() {
  if (!COLLECTION?.offers) return false;
  let collChanged = false;
  const existingByRid = new Map();
  for (const o of COLLECTION.offers) {
    if (o[16]) existingByRid.set(o[16], o);
  }
  if ((LIVE?.v ?? 1) >= 3 && LIVE?.steam) {
    for (const o of COLLECTION.offers) {
      if (o[0] !== "steam" || o[1] === "soundtrack" || !o[16]?.startsWith("steam:app:")) continue;
      const lRow = LIVE.steam[o[16].slice(10)];
      if (Array.isArray(lRow)) {
        const ld = lRow[3] === 2 ? "verified" : lRow[3] === 1 ? "playable" : null;
        if (ld && o[6] !== ld) {
          o[6] = ld;
          collChanged = true;
        }
      }
    }
  }

  for (const [aid, info] of LIVE_OWNED_MAP.entries()) {
    const rid = `steam:app:${aid}`;
    const shareMode = info.shareable ? "steam_family" : "none";
    const existing = existingByRid.get(rid);
    if (existing) {
      if (existing[7] !== "owned") {
        if (existing._origStatus === undefined) {
          existing._origStatus = existing[7];
          existing._origShare = existing[8];
        }
        existing[7] = "owned";
        existing[8] = shareMode;
        collChanged = true;
      } else if (existing[8] !== shareMode && (existing._edgeAdded || existing._origStatus !== undefined)) {
        existing[8] = shareMode;
        collChanged = true;
      }
      continue;
    }
    const rel = RELEASE_BY_ID.get(rid);
    const w = (WORKS_BY_STEAM_AID.get(aid) || [])[0] || WORK_BY_STEAM_AID.get(aid) || null;
    const rec = EDGE_DELTA_APPS.get(aid);
    // Only add identified products. The live library also reports tools and private playtests.
    if (rel?.kind === "other" || Number(rec?.t) === 4) continue;
    if (!rel && !w && !(rec?.nm || rec?.zh)) continue;
    const title = rel?.name || rec?.zh || rec?.nm || w?.title || `Steam AppID ${aid}`;
    const kind = rel?.kind || (rec?.t === 1 ? "dlc_minor" : rec?.t === 2 ? "soundtrack" : rec?.t === 3 ? "demo" : rec?.t === 4 ? "other" : "game");
    const pmSys = rec?.pm ? systemsFromSteamMask(rec.pm) : [];
    const stEntry = w ? (w.stAll || []).find(s => Number(s[0]) === aid) : null;
    const sys = rel?.systems?.length ? rel.systems : (pmSys.length ? pmSys : (stEntry?.[4]?.length ? stEntry[4] : ["Windows"]));
    const deck = rec?.dk === 2 ? "verified" : rec?.dk === 1 ? "playable" : (rel?.deck || null);
    const cov = rel?.cov || (rec?.hd ? `st:${aid}/${rec.hd}` : null) || w?.cov || `st:${aid}`;
    const stMp = rel?.mpPacked || stEntry?.[7] || w?.mpPacked || 0;
    const row = [
      "steam", kind, title, rel?.secName || (rec?.zh && rec?.nm && rec.zh !== rec.nm ? rec.nm : null), rel?.year || rec?.yr || w?.year || null,
      sys, deck,
      "owned", shareMode,
      `https://store.steampowered.com/app/${aid}/`, cov, w?.id || null,
      null, null, "unknown", `Steam (AppID ${aid})`, rid,
      null, stMp,
    ];
    row._edgeAdded = true;
    COLLECTION.offers.unshift(row);
    existingByRid.set(rid, row);
    collChanged = true;
  }

  for (const [, info] of LIVE_MS_OWNED_MAP.entries()) {
    const rid = makeReleaseId(info.store, info.extId);
    const shareMode = info.shareMode || "none";
    const existing = existingByRid.get(rid);
    if (existing) {
      if (existing[7] !== "owned") {
        if (existing._origStatus === undefined) {
          existing._origStatus = existing[7];
          existing._origShare = existing[8];
        }
        existing[7] = "owned";
        existing[8] = shareMode;
        collChanged = true;
      } else if (existing[8] !== shareMode && (existing._edgeAdded || existing._origStatus !== undefined)) {
        existing[8] = shareMode;
        collChanged = true;
      }
      continue;
    }
    const rel = RELEASE_BY_ID.get(rid) || EDGE_DELTA_MS.get(rid);
    const w = (WORKS_BY_MS_KEY.get(`${info.store}:${info.extId}`) || [])[0] || null;
    const defaultSys = defaultSystemsForStore(info.store, info.extId);
    const msEntry = w ? (w.msAll || []).find(m => m[0] === info.store && String(m[1]) === info.extId) : null;
    const msMp = rel?.mpPacked || msEntry?.[7] || w?.mpPacked || 0;
    const row = [
      info.store, info.kind || rel?.kind || "game", info.title || rel?.name || w?.title || info.extId,
      rel?.secName || null, rel?.year || w?.year || null, rel?.systems || defaultSys, null,
      "owned", shareMode, rel?.url || defaultMultiStoreUrl(info.store, info.extId),
      rel?.cov || w?.cov || null, w?.id || null,
      null, null, "unknown",
      `${CATALOG?.stores?.[info.store] || info.store} 版`, rid,
      null, msMp,
    ];
    row._edgeAdded = true;
    COLLECTION.offers.unshift(row);
    existingByRid.set(rid, row);
    collChanged = true;
  }

  if (collChanged) initCollectionUI();
  return collChanged;
}

function applyEdgeOwnershipDelta(ownedDelta = [], ownedRevoked = [], msOwnedDelta = [], msOwnedRevoked = []) {
  let changed = false;
  const revSet = new Set((ownedRevoked || []).map(Number).filter(n => Number.isInteger(n) && n > 0));
  const msRevSet = new Set((msOwnedRevoked || []).map(x => String(x || "").trim()).filter(Boolean));

  for (const revAid of revSet) {
    const newlyRevokedMark = !LIVE_REVOKED_SET.has(revAid);
    LIVE_REVOKED_SET.add(revAid);
    if (LIVE_OWNED_MAP.has(revAid)) {
      LIVE_OWNED_MAP.delete(revAid);
      changed = true;
    }
    const wasApplied = LIVE_APPLIED_OWNED.delete(revAid);
    const rid = `steam:app:${revAid}`;
    const worksForAid = [...(WORKS_BY_STEAM_AID.get(revAid) || (WORK_BY_STEAM_AID.get(revAid) ? [WORK_BY_STEAM_AID.get(revAid)] : []))];
    if (wasApplied || newlyRevokedMark || worksForAid.some(w => w.ownVers.some(v => v[0] === "steam"))) {
      for (const w of worksForAid) {
        const hadAnyOwned = w.ownVers.length > 0;
        const hadSteamOwned = w.ownVers.some(v => v[0] === "steam");
        const prevLen = w.vers.length;
        w.vers = w.vers.filter(v => {
          if (v[0] !== "steam" || v[8] !== "owned") return true;
          if (v._edgeAdded) {
            return !(v._edgeAid === revAid || String(v[10] || "") === String(revAid) || v[7] === `Steam (AppID ${revAid})` || v[7] === String(revAid));
          }
          if (v[10]) return String(v[10]) !== String(revAid);
          return (w.stAll || []).length > 1;
        });
        if (w.vers.length !== prevLen) {
          w.ownVers = w.vers.filter(v => v[8] === "owned");
          w.borrowedVers = w.vers.filter(v => v[8] === "borrowed_family");
          for (const s of w.stAll) { if (Number(s[0]) === revAid) s[6] = 0; }
          const stillOwnsSteam = w.ownVers.some(v => v[0] === "steam");
          if (CATALOG?.stats) {
            if (hadAnyOwned && !w.ownVers.length) CATALOG.stats.owned_works = Math.max(0, CATALOG.stats.owned_works - 1);
            if (w.noms > 0 && hadSteamOwned && !stillOwnsSteam) {
              CATALOG.stats.awarded_steam_owned = Math.max(0, CATALOG.stats.awarded_steam_owned - 1);
              CATALOG.stats.awarded_steam_unowned += 1;
            }
          }
          if (w._edgeSynthesized && !w.ownVers.length && !w.borrowedVers.length) {
            removeSynthesizedEdgeWork(w);
          }
          changed = true;
        }
      }
      const rel = RELEASE_BY_ID.get(rid);
      if (rel && rel.ownSt === "owned") {
        rel.ownSt = rel._origOwnSt !== undefined ? rel._origOwnSt : null;
        rel.shareMode = rel._origShareMode !== undefined ? rel._origShareMode : "none";
        rel._edgeOwned = false;
        changed = true;
      }
      if (COLLECTION?.offers) {
        let collMut = false;
        const nextOffers = [];
        for (const o of COLLECTION.offers) {
          if (o[16] === rid) {
            if (o._edgeAdded) {
              collMut = true;
              continue;
            }
            if (o._origStatus !== undefined) {
              o[7] = o._origStatus;
              o[8] = o._origShare || "none";
              delete o._origStatus;
              delete o._origShare;
              collMut = true;
            } else if (o[7] === "owned") {
              collMut = true;
              continue;
            }
          }
          nextOffers.push(o);
        }
        if (collMut) {
          COLLECTION.offers = nextOffers;
          initCollectionUI();
          changed = true;
        }
      }
    }
  }

  // The live service provides an observation date, not proof of acquisition.
  // Only the canonical library export can supply a grant date.
  for (const [rawAid, , shareFlag] of (ownedDelta || [])) {
    const aid = Number(rawAid);
    if (!aid || revSet.has(aid)) continue;
    LIVE_REVOKED_SET.delete(aid);
    const shareable = Boolean(shareFlag);
    const shareMode = shareable ? "steam_family" : "none";
    const prevLive = LIVE_OWNED_MAP.get(aid);
    const shareChanged = Boolean(prevLive && prevLive.shareable !== shareable);
    LIVE_OWNED_MAP.set(aid, { shareable });

    const rid = `steam:app:${aid}`;
    const existingRel = RELEASE_BY_ID.get(rid);
    const rec = EDGE_DELTA_APPS.get(aid);
    let worksForAid = WORKS_BY_STEAM_AID.get(aid) || (WORK_BY_STEAM_AID.get(aid) ? [WORK_BY_STEAM_AID.get(aid)] : []);
    const isNonBaseByStAll = worksForAid.length > 0 && worksForAid.every(w => {
      const m = (w.stAll || []).find(s => Number(s[0]) === aid);
      return Boolean(m && (m[5] === 1 || m[5] === 2));
    });
    const isAddonOrDemo = Boolean(
      (existingRel && ["demo", "soundtrack", "dlc", "dlc_minor", "dlc_substantive", "other"].includes(existingRel.kind))
      || (rec && [1, 2, 3, 4].includes(Number(rec.t)))
      || isNonBaseByStAll
    );

    const pmSys = rec?.pm ? systemsFromSteamMask(rec.pm) : [];
    const stEntryMatch = worksForAid.length ? (worksForAid[0].stAll || []).find(s => Number(s[0]) === aid) : null;
    const aidSystems = existingRel?.systems?.length
      ? [...existingRel.systems]
      : (pmSys.length ? pmSys : (stEntryMatch?.[4]?.length ? [...stEntryMatch[4]] : ["Windows"]));
    const aidDeck = rec?.dk === 2
      ? "verified"
      : rec?.dk === 1
        ? "playable"
        : (existingRel?.deck || (worksForAid.length === 1 && (worksForAid[0].stAll || []).length <= 1 ? worksForAid[0].deck : null));

    if (!LIVE_APPLIED_OWNED.has(aid) || shareChanged || (!worksForAid.length && !isAddonOrDemo && (rec?.nm || rec?.zh || existingRel?.name))) {
      if (!worksForAid.length && !isAddonOrDemo && (rec?.nm || rec?.zh || existingRel?.name)) {
        const wTitle = rec?.zh || rec?.nm || existingRel?.name;
        const wSub = rec?.zh && rec?.nm && rec.zh !== rec.nm ? rec.nm : (existingRel?.secName || null);
        const wCov = (rec?.hd ? `st:${aid}/${rec.hd}` : null) || existingRel?.cov || `st:${aid}`;
        const stTuple = [aid, rec?.st ?? existingRel?.saleCode ?? 1, 0, null, aidSystems, 0, 1];
        const synthW = synthesizeEdgeWork({
          id: `work:edge-steam-${aid}`,
          title: wTitle,
          subtitle: wSub,
          year: rec?.yr || existingRel?.year || null,
          cov: wCov,
          plats: aidSystems,
          deck: aidDeck,
          stEntry: stTuple,
        });
        if (synthW) {
          worksForAid = [synthW];
          if (existingRel && !existingRel.workIds.includes(synthW.id)) {
            existingRel.workIds.unshift(synthW.id);
            existingRel.allWorks.unshift(synthW);
            if (!existingRel.primaryWork) existingRel.primaryWork = synthW;
          }
          changed = true;
        }
      }
      if (!isAddonOrDemo) {
        for (const w of worksForAid) {
          const alreadyOwnsAny = w.ownVers.length > 0;
          const existingVer = w.ownVers.find(v => v[0] === "steam" && (String(v[10] || "") === String(aid) || (!v[10] && (w.stAll || []).length <= 1)));
          const hadSteamOwned = w.ownVers.some(v => v[0] === "steam");
          if (existingVer) {
            if (existingVer[2] !== shareMode && (existingVer._edgeAdded || shareChanged)) {
              existingVer[2] = shareMode;
              changed = true;
            }
          } else {
            const stEntryForMp = (w.stAll || []).find(s => Number(s[0]) === aid);
            const verMp = existingRel?.mpPacked || stEntryForMp?.[7] || w.mpPacked || 0;
            const newVer = ["steam", aidSystems, shareMode, aidDeck, null, null, "snapshot_baseline", `Steam (AppID ${aid})`, "owned", "game", String(aid), verMp];
            newVer._edgeAdded = true;
            newVer._edgeAid = aid;
            newVer._edgeRid = rid;
            w.vers.unshift(newVer);
            w.ownVers = w.vers.filter(v => v[8] === "owned");
            w.borrowedVers = w.vers.filter(v => v[8] === "borrowed_family");
            for (const s of w.stAll) { if (Number(s[0]) === aid) s[6] = 1; }
            if (CATALOG?.stats) {
              if (!alreadyOwnsAny) CATALOG.stats.owned_works += 1;
              if (w.noms > 0 && !hadSteamOwned) {
                CATALOG.stats.awarded_steam_owned += 1;
                CATALOG.stats.awarded_steam_unowned = Math.max(0, CATALOG.stats.awarded_steam_unowned - 1);
              }
            }
            changed = true;
          }
        }
      }
      if (RELEASES) {
        let rel = RELEASE_BY_ID.get(rid);
        if (rel) {
          if (rel.ownSt !== "owned") {
            if (rel._origOwnSt === undefined) {
              rel._origOwnSt = rel.ownSt;
              rel._origShareMode = rel.shareMode;
            }
            rel.ownSt = "owned";
            rel.shareMode = shareMode;
            rel._edgeOwned = true;
            changed = true;
          } else if (rel.shareMode !== shareMode && (rel._edgeOwned || shareChanged)) {
            rel.shareMode = shareMode;
            changed = true;
          }
        } else if (EDGE_DELTA_APPS.has(aid)) {
          rel = buildReleaseFromEdgeObj(aid, EDGE_DELTA_APPS.get(aid));
          if (rel) {
            rel.ownSt = "owned";
            rel.shareMode = shareMode;
            rel._edgeOwned = true;
            RELEASES.unshift(rel);
            RELEASE_BY_ID.set(rel.id, rel);
            indexReleaseByStore(rel, true);
            changed = true;
          }
        }
      }
      LIVE_APPLIED_OWNED.add(aid);
    }
  }

  // Multi-store live ownership sync (GOG, Switch / Switch 2, PSN, Epic, EA, Xbox)
  for (const revKey of msRevSet) {
    const newlyRevokedMark = !LIVE_MS_REVOKED_SET.has(revKey);
    LIVE_MS_REVOKED_SET.add(revKey);
    if (LIVE_MS_OWNED_MAP.has(revKey)) {
      LIVE_MS_OWNED_MAP.delete(revKey);
      changed = true;
    }
    const wasApplied = LIVE_APPLIED_MS_OWNED.delete(revKey);
    const [st, ...rest] = revKey.split(":");
    const extId = rest.join(":");
    const rid = makeReleaseId(st, extId);
    const targetWorks = [...(WORKS_BY_MS_KEY.get(revKey) || [])];
    if (wasApplied || newlyRevokedMark || targetWorks.some(w => w.ownVers.some(v => v[0] === st))) {
      for (const w of targetWorks) {
        const hadAnyOwned = w.ownVers.length > 0;
        const prevLen = w.vers.length;
        w.vers = w.vers.filter(v => {
          if (v[0] !== st || v[8] !== "owned") return true;
          if (v._edgeAdded) return v._edgeMsKey !== revKey;
          if (v[10]) return String(v[10]) !== extId;
          return true;
        });
        if (w.vers.length !== prevLen) {
          w.ownVers = w.vers.filter(v => v[8] === "owned");
          w.borrowedVers = w.vers.filter(v => v[8] === "borrowed_family");
          for (const m of w.msAll) { if (m[0] === st && String(m[1]) === extId) m[3] = 0; }
          if (CATALOG?.stats && hadAnyOwned && !w.ownVers.length) {
            CATALOG.stats.owned_works = Math.max(0, CATALOG.stats.owned_works - 1);
          }
          if (w._edgeSynthesized && !w.ownVers.length && !w.borrowedVers.length) {
            removeSynthesizedEdgeWork(w);
          }
          changed = true;
        }
      }
      const rel = RELEASE_BY_ID.get(rid);
      if (rel && rel.ownSt === "owned") {
        rel.ownSt = rel._origOwnSt !== undefined ? rel._origOwnSt : null;
        rel.shareMode = rel._origShareMode !== undefined ? rel._origShareMode : "none";
        rel._edgeOwned = false;
        changed = true;
      }
      if (COLLECTION?.offers) {
        let collMut = false;
        const nextOffers = [];
        for (const o of COLLECTION.offers) {
          if (o[16] === rid) {
            if (o._edgeAdded) {
              collMut = true;
              continue;
            }
            if (o._origStatus !== undefined) {
              o[7] = o._origStatus;
              o[8] = o._origShare || "none";
              delete o._origStatus;
              delete o._origShare;
              collMut = true;
            } else if (o[7] === "owned") {
              collMut = true;
              continue;
            }
          }
          nextOffers.push(o);
        }
        if (collMut) {
          COLLECTION.offers = nextOffers;
          initCollectionUI();
          changed = true;
        }
      }
    }
  }

  for (const row of (msOwnedDelta || [])) {
    if (!Array.isArray(row) || row.length < 2) continue;
    const [rawStore, rawExtId, , shareFlag, rawTitle = "", rawItemKind = "game"] = row;
    const st = String(rawStore || "").trim();
    const extId = String(rawExtId || "").trim();
    if (!st || !extId) continue;
    const msKey = `${st}:${extId}`;
    if (msRevSet.has(msKey)) continue;
    LIVE_MS_REVOKED_SET.delete(msKey);
    const rid = makeReleaseId(st, extId);
    const existingRel = RELEASE_BY_ID.get(rid) || EDGE_DELTA_MS.get(rid);
    const itemKind = String(rawItemKind || existingRel?.kind || "game").trim().toLowerCase();
    const isNonBaseKind = ["demo", "soundtrack", "dlc", "dlc_minor", "dlc_substantive", "other"].includes(itemKind)
      || Boolean(existingRel && ["demo", "soundtrack", "dlc", "dlc_minor", "dlc_substantive", "other"].includes(existingRel.kind));
    const shareable = Boolean(shareFlag) && !isNonBaseKind;
    const shareMode = st === "gog" && shareable
      ? "gog_drm_free"
      : st === "nintendo_eshop" && shareable
        ? "switch_virtual_card"
        : "none";
    const prevMs = LIVE_MS_OWNED_MAP.get(msKey);
    const shareChanged = Boolean(prevMs && prevMs.shareMode !== shareMode);
    LIVE_MS_OWNED_MAP.set(msKey, { store: st, extId, shareable, shareMode, title: rawTitle, kind: isNonBaseKind ? itemKind : (itemKind === "bundle" || itemKind === "edition_bundle" ? itemKind : "game") });

    if (!LIVE_APPLIED_MS_OWNED.has(msKey) || shareChanged) {
      const stripped = String(rawTitle || "").replace(/\s*(?:[-–—:：]?\s*)?(?:nintendo\s+switch\s*2?\s+edition|for\s+nintendo\s+switch|switch\s+edition|deluxe\s+edition|complete\s+edition|gold\s+edition)\s*$/i, "").trim();
      let targetWorks = WORKS_BY_MS_KEY.get(msKey) || [];
      if (!targetWorks.length && !isNonBaseKind) {
        const uWork = (rawTitle ? lookupUniqueWorkByTitle(rawTitle) : null) || (stripped ? lookupUniqueWorkByTitle(stripped) : null);
        if (uWork) {
          addWorkToListMap(WORKS_BY_MS_KEY, msKey, uWork);
          targetWorks = WORKS_BY_MS_KEY.get(msKey) || [uWork];
        }
      }
      const defaultSys = defaultSystemsForStore(st, extId);
      const effSys = existingRel?.systems?.length ? existingRel.systems : defaultSys;
      if (!targetWorks.length && !isNonBaseKind && (rawTitle || existingRel?.name)) {
        const smask = effSys.reduce((acc, sn) => acc | (MS_SYS_BITS[sn] || 0), 0);
        const synthW = synthesizeEdgeWork({
          id: `work:edge-${st}-${extId}`,
          title: rawTitle || existingRel?.name,
          subtitle: existingRel?.secName || null,
          year: existingRel?.year || null,
          cov: existingRel?.cov || null,
          plats: effSys,
          msEntry: [st, extId, existingRel?.saleCode ?? 1, 1, smask, 0],
        });
        if (synthW) {
          targetWorks = [synthW];
          if (existingRel && !existingRel.workIds.includes(synthW.id)) {
            existingRel.workIds.unshift(synthW.id);
            existingRel.allWorks.unshift(synthW);
            if (!existingRel.primaryWork) existingRel.primaryWork = synthW;
          }
          changed = true;
        }
      }
      if (!isNonBaseKind && targetWorks.length) {
        const verLbl = st === "nintendo_eshop"
          ? (extId.toLowerCase().startsWith("0400") ? "Nintendo Switch 2 版" : "Nintendo Switch 版")
          : `${CATALOG?.stores?.[st] || st} 版`;
        for (const w of targetWorks) {
          const alreadyOwnsAny = w.ownVers.length > 0;
          const existingVer = w.ownVers.find(v => v[0] === st && (!v[10] || String(v[10]) === extId));
          if (existingVer) {
            if (existingVer[2] !== shareMode && (existingVer._edgeAdded || shareChanged)) {
              existingVer[2] = shareMode;
              changed = true;
            }
          } else {
            const msEntryForMp = (w.msAll || []).find(m => m[0] === st && String(m[1]) === extId);
            const verMp = existingRel?.mpPacked || msEntryForMp?.[7] || w.mpPacked || 0;
            const newVer = [st, effSys, shareMode, null, null, null, "snapshot_baseline", verLbl, "owned", "game", extId, verMp];
            newVer._edgeAdded = true;
            newVer._edgeMsKey = msKey;
            newVer._edgeRid = rid;
            w.vers.unshift(newVer);
            w.ownVers = w.vers.filter(v => v[8] === "owned");
            w.borrowedVers = w.vers.filter(v => v[8] === "borrowed_family");
            let hasMsEntry = false;
            for (const m of w.msAll) {
              if (m[0] === st && String(m[1]) === extId) {
                m[3] = 1;
                hasMsEntry = true;
              }
            }
            if (!hasMsEntry) {
              const smask = effSys.reduce((acc, sn) => acc | (MS_SYS_BITS[sn] || 0), 0);
              w.msAll.unshift([st, extId, 1, 1, smask, 0, 0, verMp]);
            }
            if (CATALOG?.stats && !alreadyOwnsAny) CATALOG.stats.owned_works += 1;
            changed = true;
          }
        }
      }
      if (RELEASES) {
        let rel = RELEASE_BY_ID.get(rid);
        if (rel) {
          if (rel.ownSt !== "owned") {
            if (rel._origOwnSt === undefined) {
              rel._origOwnSt = rel.ownSt;
              rel._origShareMode = rel.shareMode;
            }
            rel.ownSt = "owned";
            rel.shareMode = shareMode;
            rel._edgeOwned = true;
            changed = true;
          } else if (rel.shareMode !== shareMode && (rel._edgeOwned || shareChanged)) {
            rel.shareMode = shareMode;
            changed = true;
          }
        } else if (EDGE_DELTA_MS.has(rid) || rawTitle) {
          rel = EDGE_DELTA_MS.get(rid) || registerMultiStoreSearchOrDeltaObj({ store: st, ext_id: extId, title: rawTitle || extId, kind: itemKind });
          if (rel) {
            rel.ownSt = "owned";
            rel.shareMode = shareMode;
            rel._edgeOwned = true;
            RELEASES.unshift(rel);
            RELEASE_BY_ID.set(rel.id, rel);
            indexReleaseByStore(rel, true);
            changed = true;
          }
        }
      }
      LIVE_APPLIED_MS_OWNED.add(msKey);
    }
  }
  if (syncLiveIntoCollectionOffers()) changed = true;
  if (changed) LIVE_SALE_VER += 1;
  return changed;
}

async function initEdgeBootstrap() {
  const bootSeq = EDGE_OWNERSHIP_SEQ;
  try {
    let cursorTs = CATALOG?.updated ? (Math.floor(Date.parse(CATALOG.updated) / 1000) - 86400) : 0;
    if (!Number.isFinite(cursorTs) || cursorTs < 0) cursorTs = 0;
    let cursorAid = 0;
    let totalOwnedDelta = [];
    let totalRevoked = [];
    let totalMsOwnedDelta = [];
    let totalMsRevoked = [];
    let msChanged = false;
    let appsDeltaChanged = false;
    const changedDeltaToks = new Set();
    const addedMsRels = [];
    let gotAnyPage = false;
    for (let page = 0; page < 8; page++) {
      let data = null;
      const bootPageSeq = ++EDGE_MUT_SEQ;
      try {
        const resp = await fetch(`${EDGE_API}/v1/bootstrap?after_ts=${cursorTs}&after_appid=${cursorAid}`, {
          signal: AbortSignal.timeout(3500),
        });
        if (!resp.ok) break;
        data = await resp.json();
      } catch {
        break;
      }
      if (!data || typeof data !== "object") break;
      gotAnyPage = true;
      if (page === 0) {
        totalOwnedDelta = data.owned_delta || [];
        totalRevoked = data.owned_revoked || [];
        totalMsOwnedDelta = data.multistore_owned_delta || [];
        totalMsRevoked = data.multistore_owned_revoked || [];
        if (data.synced_at) EDGE_SYNC_STAMP = data.synced_at.slice(0, 16).replace("T", " ");
        for (const msRec of (data.multistore_delta || [])) {
          const msRel = registerMultiStoreSearchOrDeltaObj(msRec);
          if (msRel) {
            EDGE_DELTA_MS.set(msRel.id, msRel);
            if (RELEASES && !RELEASE_BY_ID.has(msRel.id)) {
              RELEASES.unshift(msRel);
              RELEASE_BY_ID.set(msRel.id, msRel);
              indexReleaseByStore(msRel, true);
              addedMsRels.push(msRel);
              msChanged = true;
            }
          }
        }
      }
      for (const appRec of (data.apps_delta || [])) {
        const tok = String(appRec.a);
        const prevSig = offerInfoSig(getSteamRegionInfo(tok, activeRegion));
        const prevCoreSig = REGION_KEYS.map(rk => offerInfoSig(getSteamRegionInfo(tok, rk))).join("||");
        const prevRow = LIVE?.steam?.[tok];
        const prevDeck = Array.isArray(prevRow) ? (prevRow[3] ?? null) : null;
        const prevSpct = Array.isArray(prevRow) ? (prevRow[1] ?? null) : null;
        const prevScnt = Array.isArray(prevRow) ? (prevRow[2] ?? null) : null;
        const trackedRel = getKnownReleaseById(`steam:app:${tok}`);
        const prevTitleSig = trackedRel ? `${trackedRel.name || ""}|${trackedRel.secName || ""}` : "";
        mergeEdgeItemIntoLive(appRec.a, appRec, { ts: Number(appRec.u || data?.synced_ts || 0), seq: bootPageSeq });
        const nextSig = offerInfoSig(getSteamRegionInfo(tok, activeRegion));
        const nextCoreSig = REGION_KEYS.map(rk => offerInfoSig(getSteamRegionInfo(tok, rk))).join("||");
        const nextRow = LIVE?.steam?.[tok];
        const nextDeck = Array.isArray(nextRow) ? (nextRow[3] ?? null) : null;
        const nextSpct = Array.isArray(nextRow) ? (nextRow[1] ?? null) : null;
        const nextScnt = Array.isArray(nextRow) ? (nextRow[2] ?? null) : null;
        const nextTitleSig = trackedRel ? `${trackedRel.name || ""}|${trackedRel.secName || ""}` : "";
        if (nextSig !== prevSig || nextCoreSig !== prevCoreSig || nextDeck !== prevDeck || nextSpct !== prevSpct || nextScnt !== prevScnt || nextTitleSig !== prevTitleSig) {
          appsDeltaChanged = true;
          changedDeltaToks.add(tok);
        }
      }
      const nextTs = Number(data.next_after_ts || 0);
      const nextAid = Number(data.next_after_appid || 0);
      if (!data.has_more_apps || (nextTs < cursorTs) || (nextTs === cursorTs && nextAid <= cursorAid)) break;
      cursorTs = nextTs;
      cursorAid = nextAid;
    }
    if (!gotAnyPage) return;
    await prefetchUnknownEdgeSteamApps(totalOwnedDelta);
    if (bootSeq !== EDGE_OWNERSHIP_SEQ) return;
    const activeWorkId = !$("#view-work").hidden ? $("#work-detail-container")?.dataset?.renderedWorkId : null;
    const activeRelId = !$("#view-release").hidden ? $("#release-detail-container")?.dataset?.renderedReleaseId : null;
    const prevActiveWorkSig = activeWorkId && WORK_BY_ID.get(activeWorkId)
      ? `${WORK_BY_ID.get(activeWorkId).ownVers.length}:${WORK_BY_ID.get(activeWorkId).ownVers.map(v => `${v[0]}:${v[2]}:${v[10] || ""}`).join(",")}`
      : null;
    const prevActiveRelObj = activeRelId ? getKnownReleaseById(activeRelId) : null;
    const prevActiveRelSig = prevActiveRelObj
      ? `${prevActiveRelObj.ownSt}:${prevActiveRelObj.shareMode}`
      : null;
    const visibleCatalogWids = !$("#view-catalog").hidden && objMode === "works"
      ? $$("#cat-results .game-card[data-wid]").map(el => el.dataset.wid).filter(Boolean)
      : [];
    const prevCatalogOwnSigs = visibleCatalogWids.length
      ? new Map(visibleCatalogWids.map(wid => {
          const w = WORK_BY_ID.get(wid);
          return [wid, w ? `${w.ownVers.length}:${w.ownVers.map(v => `${v[0]}:${v[2]}:${v[10] || ""}`).join(",")}` : ""];
        }))
      : null;
    const ownChanged = applyEdgeOwnershipDelta(totalOwnedDelta, totalRevoked, totalMsOwnedDelta, totalMsRevoked);
    updateRegionUI();
    const msAffectsActiveView = Boolean(
      msChanged
      && !$("#view-catalog").hidden
      && objMode === "releases"
      && addedMsRels.length > 0
      && (!ACTIVE_FACETS?.stores?.size || addedMsRels.some(r => ACTIVE_FACETS.stores.has(r.store)))
    );
    let ownAffectsActiveView = ownChanged;
    if (ownChanged && activeWorkId) {
      const curW = WORK_BY_ID.get(activeWorkId);
      const nextSig = curW ? `${curW.ownVers.length}:${curW.ownVers.map(v => `${v[0]}:${v[2]}:${v[10] || ""}`).join(",")}` : null;
      ownAffectsActiveView = nextSig !== prevActiveWorkSig;
    } else if (ownChanged && activeRelId) {
      const curR = getKnownReleaseById(activeRelId);
      const nextSig = curR ? `${curR.ownSt}:${curR.shareMode}` : null;
      ownAffectsActiveView = nextSig !== prevActiveRelSig;
    } else if (ownChanged && prevCatalogOwnSigs && !ACTIVE_FACETS?.owns?.size && !ACTIVE_FACETS?.xowns?.size && !["acq_desc", "acq_asc"].includes(ACTIVE_FACETS?.sort)) {
      ownAffectsActiveView = visibleCatalogWids.some(wid => {
        const w = WORK_BY_ID.get(wid);
        const nextSig = w ? `${w.ownVers.length}:${w.ownVers.map(v => `${v[0]}:${v[2]}:${v[10] || ""}`).join(",")}` : "";
        return nextSig !== prevCatalogOwnSigs.get(wid);
      });
    } else if (ownChanged && (!$("#view-taxonomy")?.hidden || !$("#view-tag")?.hidden || !$("#view-awards")?.hidden)) {
      ownAffectsActiveView = false;
    } else if (ownChanged && ((!$("#view-work").hidden && !activeWorkId) || (!$("#view-release").hidden && !activeRelId))) {
      ownAffectsActiveView = false;
    }
    let deltaAffectsActiveView = false;
    if (appsDeltaChanged) {
      if (!$("#view-catalog").hidden || !$("#view-collection").hidden) {
        deltaAffectsActiveView = true;
      } else if (!$("#view-work").hidden && activeWorkId) {
        const curW = WORK_BY_ID.get(activeWorkId);
        const wToks = (curW?.stAll ?? []).map(s => String(Number(s[0]))).filter(x => x && x !== "0" && x !== "NaN");
        deltaAffectsActiveView = wToks.some(t => changedDeltaToks.has(t));
      } else if (!$("#view-release").hidden && activeRelId) {
        const curR = getKnownReleaseById(activeRelId);
        const rTok = getSteamLiveTokenForRelease(curR);
        if (rTok) {
          deltaAffectsActiveView = changedDeltaToks.has(rTok);
        }
      }
    }
    for (const dTok of changedDeltaToks) {
      syncVisibleSteamPricePanels(dTok);
    }
    if (ownAffectsActiveView || msAffectsActiveView || deltaAffectsActiveView) {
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
    FRESH_MS_TS.clear();
    const resp = await fetch(`${EDGE_API}/v1/sync-owned`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(15000),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    const steamOk = data?.steam_ok !== false;
    const gogOk = data?.gog_ok !== false;
    if (data?.ok === false && !steamOk && !gogOk) throw new Error("sync incomplete");
    const addedCnt = (data.newly_added || []).length;
    if (data.synced_at) EDGE_SYNC_STAMP = data.synced_at.slice(0, 16).replace("T", " ");
    if (CATALOG_PARTIAL) {
      await ensureFullCatalogLoaded();
    }
    EDGE_OWNERSHIP_SEQ += 1;
    await prefetchUnknownEdgeSteamApps(data.owned_delta || []);
    applyEdgeOwnershipDelta(
      data.owned_delta || [],
      data.owned_revoked || [],
      data.multistore_owned_delta || [],
      data.multistore_owned_revoked || [],
    );
    updateRegionUI();
    await route(true);
    btn.classList.add("is-synced");
    if (data?.ok === false) {
      const degradedLabel = !steamOk ? "Steam 暂不可用，GOG 已同步" : "GOG 暂不可用，Steam 已同步";
      btn.textContent = addedCnt > 0 ? `✓ 新增 ${addedCnt} 项（部分）` : `✓ ${degradedLabel}`;
    } else {
      btn.textContent = addedCnt > 0 ? `✓ 新增 ${addedCnt} 项` : "✓ 已是最新";
    }
    setTimeout(() => {
      btn.classList.remove("is-synced");
      btn.textContent = "↻ 同步收藏";
    }, 2800);
  } catch {
    btn.textContent = "暂时无法同步";
    setTimeout(() => {
      btn.classList.remove("is-synced");
    }, 0);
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
  const effReg = STEAM_NATIVE_REGS.has(reg) ? reg : "eu";
  const sAid = String(aid).trim().toLowerCase();
  const isBundle = sAid.startsWith("b:");
  const row = LIVE?.steam?.[sAid];
  const extraRaw = !REGION_KEYS.includes(effReg) ? LIVE_EXTRA_REGIONS.get(`${sAid}:${effReg}`) : undefined;
  const nowInfoMs = Date.now();
  const rawCachedAllReg = ALL_REGIONS_CACHE.get(isBundle ? `bundle:${sAid.slice(2)}` : `app:${sAid}`);
  const cachedAllReg = (rawCachedAllReg && (nowInfoMs - (rawCachedAllReg._cachedAt || 0)) <= LIVE_QUOTE_TTL_MS)
    ? rawCachedAllReg
    : null;
  const allRegFailedHere = Boolean(
    cachedAllReg?.regions
    && (!cachedAllReg.regions[effReg] || cachedAllReg.regions[effReg].st === -1)
  );

  if (isBundle && !row && extraRaw === undefined) {
    const bid = Number(sAid.slice(2));
    const bInf = BUNDLE_PRICE_MAP.get(bid);
    const stCode = bInf?.stCode ?? fallbackStCode;
    if (stCode === 2) return { reg, priceReg: effReg, status: "delisted", onlyHere: false, anyLive: false, priceKind: "none", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct: null, scnt: null, deck: null };
    if (stCode === 3) return { reg, priceReg: effReg, status: "upcoming", onlyHere: false, anyLive: false, priceKind: "none", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct: null, scnt: null, deck: null };
    if (effReg === "cn" && stCode === 4) return { reg, priceReg: effReg, status: "locked", onlyHere: false, anyLive: true, priceKind: "none", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct: null, scnt: null, deck: null };
    const isBundleSnapFb = Boolean(!LIVE_FIELD_STAMPS.get(`${sAid}:p:${effReg}`) && LIVE_STEAM_FETCH_FAILED.has(`${sAid}:${effReg}`));
    if (effReg === "cn" && bInf?.cn > 0 && !allRegFailedHere) return { reg, priceReg: effReg, status: "live", onlyHere: false, anyLive: true, priceKind: bInf.disc > 0 ? "sale" : "regular", isCatalogFallback: isBundleSnapFb, finalVal: bInf.cn, origVal: null, discPct: bInf.disc || 0, endTs: 0, lowFlag: 0, spct: null, scnt: null, deck: null };
    if (effReg === "us" && bInf?.us > 0 && !allRegFailedHere) return { reg, priceReg: effReg, status: "live", onlyHere: false, anyLive: true, priceKind: bInf.disc > 0 ? "sale" : "regular", isCatalogFallback: isBundleSnapFb, finalVal: bInf.us, origVal: null, discPct: bInf.disc || 0, endTs: 0, lowFlag: 0, spct: null, scnt: null, deck: null };
    return { reg, priceReg: effReg, status: "live", onlyHere: false, anyLive: true, priceKind: "unknown", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct: null, scnt: null, deck: null };
  }

  const meta = REGION_META[effReg] || REGION_META.cn;

  // Off-core dynamic region (one of the other 37 official pricing regions)
  const globSt = LIVE_GLOBAL_ST.get(sAid);
  const effFallbackSt = fallbackStCode
    ?? (isBundle ? BUNDLE_PRICE_MAP.get(Number(sAid.slice(2)))?.stCode : getKnownReleaseById(`steam:app:${sAid}`)?.saleCode)
    ?? 1;
  const resolveCoreStates = (rArr) => {
    const m = rArr?.[0] ?? 0;
    const kb = (Array.isArray(rArr) && rArr.length >= 9) ? (rArr[8] ?? 15) : 15;
    const fb = (rk) => (
      effFallbackSt === 2 ? 2
        : effFallbackSt === 3 ? 3
        : (effFallbackSt === 4 && rk === "cn") ? 0
        : 1
    );
    const resolveOne = (rk, bit, shift) => {
      const st2Field = LIVE_FIELD_STAMPS.get(`${sAid}:st2:${rk}`);
      const st2Expired = isRegStampWallExpired(st2Field, nowInfoMs);
      const rkFailedInCache = Boolean(
        cachedAllReg?.regions
        && (!cachedAllReg.regions[rk] || cachedAllReg.regions[rk].st === -1)
      );
      if ((kb & bit) && !st2Expired && !(rkFailedInCache && !st2Field)) {
        return (m >> shift) & 3;
      }
      if (st2Expired || rkFailedInCache) return -1;
      return fb(rk);
    };
    return {
      cn: resolveOne("cn", 1, 0),
      hk: resolveOne("hk", 2, 2),
      jp: resolveOne("jp", 4, 4),
      us: resolveOne("us", 8, 6),
    };
  };
  const coreObj = Array.isArray(row) && (LIVE?.v ?? 1) >= 3 ? resolveCoreStates(row) : null;
  const cachedStamp = cachedAllReg ? { ts: cachedAllReg._serverTs || 0, seq: cachedAllReg._reqMutSeq || 0, wallMs: cachedAllReg._cachedAt || 0 } : null;
  const stStamp = LIVE_FIELD_STAMPS.get(`${sAid}:st`);
  const delistStamp = LIVE_DELIST_STAMP.get(sAid) || null;
  const globStNewer = Boolean(globSt != null && cachedStamp && isStampNewer(stStamp, cachedStamp));
  const effCacheLiveRegs = new Set();
  let effCacheUpcomingCount = 0;
  let effCacheValidCount = 0;
  if (cachedAllReg && cachedAllReg.regions) {
    for (const rk of STEAM_NATIVE_REGS) {
      let effSt = cachedAllReg.regions[rk]?.st;
      if (effSt === "live") effSt = 1;
      else if (effSt === "locked") effSt = 0;
      else if (effSt === "delisted") effSt = 2;
      else if (effSt === "upcoming") effSt = 3;
      let hasRawCell = effSt != null && effSt !== -1;
      let regCachedStamp = (hasRawCell ? cachedAllReg._regStamps?.[rk] : null) || cachedStamp;
      if (hasRawCell && isRegStampWallExpired(regCachedStamp, nowInfoMs)) {
        effSt = -1;
        hasRawCell = false;
        regCachedStamp = cachedStamp;
      }
      if (delistStamp && isStampNewer(delistStamp, regCachedStamp)) {
        effSt = 2;
        regCachedStamp = delistStamp;
      }
      const regGlobDelist = Boolean(globSt === 2 && stStamp && isStampNewer(stStamp, regCachedStamp));
      if (REGION_KEYS.includes(rk)) {
        const coreStStamp = LIVE_FIELD_STAMPS.get(`${sAid}:st2:${rk}`);
        if (coreObj && coreObj[rk] !== -1 && coreStStamp && isStampNewer(coreStStamp, regCachedStamp) && (!delistStamp || !isStampNewer(delistStamp, coreStStamp))) {
          effSt = coreObj[rk];
        } else if (regGlobDelist && !isStampNewer(coreStStamp, stStamp)) {
          effSt = 2;
        }
      } else {
        const ex = LIVE_EXTRA_REGIONS.get(`${sAid}:${rk}`);
        const extRkStamp = LIVE_FIELD_STAMPS.get(`${sAid}:ext:${rk}`);
        if (ex !== undefined && extRkStamp && !isRegStampWallExpired(extRkStamp, nowInfoMs) && isStampNewer(extRkStamp, regCachedStamp) && (!delistStamp || !isStampNewer(delistStamp, extRkStamp))) {
          if (ex && typeof ex === "object" && !Array.isArray(ex)) {
            effSt = ex.st === "live" ? 1 : ex.st === "locked" ? 0 : ex.st === "delisted" ? 2 : ex.st === "upcoming" ? 3 : ex.st;
          } else if (Array.isArray(ex) || ex === 1 || ex === 2 || (typeof ex === "number" && ex > 2)) {
            effSt = 1;
          } else if (ex === 3) {
            effSt = 3;
          } else if (ex === 0) {
            effSt = 0;
          }
        } else if (regGlobDelist && !isStampNewer(extRkStamp, stStamp)) {
          effSt = 2;
        }
      }
      if (effSt != null && effSt !== -1) effCacheValidCount += 1;
      if (effSt === 1) effCacheLiveRegs.add(rk);
      else if (effSt === 3) effCacheUpcomingCount += 1;
    }
  }
  const hasCompleteCache = Boolean(
    cachedAllReg
    && effCacheValidCount >= (cachedAllReg.totalRegions || STEAM_NATIVE_REGS.size)
  );
  const cacheSaysLive = cachedAllReg ? effCacheLiveRegs.size > 0 : false;
  const cacheSaysUpcoming = cachedAllReg
    ? (effCacheLiveRegs.size === 0 && (effCacheUpcomingCount > 0 || (!globStNewer && cachedAllReg.globalStatus === "upcoming")))
    : false;
  const allRegAnyLive = cacheSaysLive || globSt === 1 || globSt === 4 || LIVE_EXTRA_ANY_LIVE.has(sAid);
  const globUpcomingActive = Boolean(
    globSt === 3
    && !isRegStampWallExpired(stStamp, nowInfoMs)
    && (!cachedStamp || !stStamp || !isStampNewer(cachedStamp, stStamp) || cachedAllReg?.globalStatus === "upcoming")
  );
  const allRegUpcoming = cacheSaysUpcoming || globUpcomingActive;
  const cacheHasUnchecked = Boolean(cachedAllReg && !hasCompleteCache && cachedAllReg.globalStatus !== "delisted");
  const someCoreUnknown = coreObj ? [coreObj.cn, coreObj.hk, coreObj.jp, coreObj.us].includes(-1) : false;
  const hasUncheckedPossibleLive = cacheHasUnchecked || someCoreUnknown;
  const confirmedOnlyHere = Boolean(
    effReg === reg
    && hasCompleteCache
    && effCacheLiveRegs.size === 1
    && effCacheLiveRegs.has(effReg)
  );

  if (!REGION_KEYS.includes(effReg)) {
    const coreStates = coreObj ? [coreObj.cn, coreObj.hk, coreObj.jp, coreObj.us] : [];
    const allCoreUnknown = coreObj ? coreStates.every(s => s === -1) : false;
    const coreAnyLive = (coreObj ? coreStates.includes(1) : (effFallbackSt !== 2 && effFallbackSt !== 3)) || allRegAnyLive;
    const coreAnyUpcoming = (coreObj ? coreStates.includes(3) : (effFallbackSt === 3)) || allRegUpcoming;
    const hasRevEx = row?.[1] != null && (row?.[2] ?? 0) > 0;
    const spct = hasRevEx ? row[1] : null;
    const scnt = hasRevEx ? row[2] : null;
    const deck = row?.[3] === 2 ? "verified" : row?.[3] === 1 ? "playable" : null;
    const extEffStamp = LIVE_FIELD_STAMPS.get(`${sAid}:ext:${effReg}`);
    const newerGlobDelist = Boolean(globSt === 2 && stStamp && (!cachedStamp || isStampNewer(stStamp, cachedStamp)));
    if (globSt === 2 && stStamp && isStampNewer(stStamp, extEffStamp) && !coreAnyLive && !coreAnyUpcoming && !(allRegFailedHere && !newerGlobDelist)) {
      return { reg, priceReg: effReg, status: "delisted", onlyHere: false, anyLive: false, priceKind: "none", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct, scnt, deck };
    }

    const validExtraRaw = (!isRegStampWallExpired(extEffStamp, nowInfoMs) && !(allRegFailedHere && !extEffStamp))
      ? extraRaw
      : undefined;
    if (validExtraRaw !== undefined) {
      if (validExtraRaw && typeof validExtraRaw === "object" && !Array.isArray(validExtraRaw)) {
        const exSt = validExtraRaw.st;
        if (exSt === 2 || exSt === "delisted") {
          const status = (coreAnyLive || coreAnyUpcoming) ? "locked" : "delisted";
          return { reg, priceReg: effReg, status, onlyHere: false, anyLive: coreAnyLive, priceKind: "none", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct, scnt, deck };
        }
        if (exSt === 3 || exSt === "upcoming") {
          return { reg, priceReg: effReg, status: "upcoming", onlyHere: false, anyLive: coreAnyLive, priceKind: "none", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct, scnt, deck };
        }
        if (exSt === 0 || exSt === "locked") {
          return { reg, priceReg: effReg, status: (coreAnyLive || coreAnyUpcoming || hasUncheckedPossibleLive) ? "locked" : "delisted", onlyHere: false, anyLive: coreAnyLive, priceKind: "none", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct, scnt, deck };
        }
        if (exSt === 1 || exSt === "live") {
          const exOnlyHere = confirmedOnlyHere;
          const exCur = String(validExtraRaw.cur || REGION_META[effReg]?.cur || "USD").toUpperCase();
          const exWhole = validExtraRaw.cur ? WHOLE_UNIT_CURS.has(exCur) : Boolean(REGION_META[effReg]?.whole);
          if (validExtraRaw.pk === "free" || validExtraRaw.free) {
            return { reg, priceReg: effReg, curCode: exCur, whole: exWhole, cnyOverride: 0, status: "live", onlyHere: exOnlyHere, anyLive: true, priceKind: "free", finalVal: 0, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct, scnt, deck };
          }
          if ((validExtraRaw.pk === "sale" || validExtraRaw.pk === "regular") && validExtraRaw.f > 0) {
            let fv = validExtraRaw.f, ov = validExtraRaw.o > 0 ? validExtraRaw.o : null, dv = validExtraRaw.d ?? 0, ev = validExtraRaw.e ?? 0;
            if (dv > 0 && ev > 0 && ev <= Math.floor(Date.now() / 1000)) { fv = ov > 0 ? ov : fv; ov = null; dv = 0; ev = 0; }
            else if (dv > 0 && ev > 0) { schedulePromoExpiryRefresh(ev); }
            return { reg, priceReg: effReg, curCode: exCur, whole: exWhole, cnyOverride: dv > 0 ? (validExtraRaw.cny ?? null) : null, status: "live", onlyHere: exOnlyHere, anyLive: true, priceKind: dv > 0 ? "sale" : "regular", finalVal: fv, origVal: ov, discPct: dv, endTs: ev, lowFlag: 0, spct, scnt, deck };
          }
          return { reg, priceReg: effReg, curCode: exCur, whole: exWhole, status: "live", onlyHere: exOnlyHere, anyLive: true, priceKind: validExtraRaw.pk === "noprice" ? "noprice" : "unknown", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct, scnt, deck };
        }
      }
      if (validExtraRaw === 0) {
        const status = (coreAnyLive || coreAnyUpcoming || hasUncheckedPossibleLive) ? "locked" : "delisted";
        return { reg, priceReg: effReg, status, onlyHere: false, anyLive: coreAnyLive, priceKind: "none", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct, scnt, deck };
      }
      if (validExtraRaw === 3) {
        return { reg, priceReg: effReg, status: "upcoming", onlyHere: false, anyLive: coreAnyLive, priceKind: "none", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct, scnt, deck };
      }
      const exOnlyHereCompact = confirmedOnlyHere;
      if (validExtraRaw === 1) {
        return { reg, priceReg: effReg, curCode: REGION_META[effReg]?.cur || "USD", whole: Boolean(REGION_META[effReg]?.whole), status: "live", onlyHere: exOnlyHereCompact, anyLive: true, priceKind: "free", finalVal: 0, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct, scnt, deck };
      }
      if (validExtraRaw === 2) {
        return { reg, priceReg: effReg, status: "live", onlyHere: exOnlyHereCompact, anyLive: true, priceKind: "noprice", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct, scnt, deck };
      }
      if (Array.isArray(validExtraRaw) && validExtraRaw[0]) {
        let fv = validExtraRaw[0], ov = validExtraRaw[1] > 0 ? validExtraRaw[1] : null, dv = validExtraRaw[2] ?? 0, ev = validExtraRaw[3] ?? 0;
        if (dv > 0 && ev > 0 && ev <= Math.floor(Date.now() / 1000)) { fv = ov > 0 ? ov : fv; ov = null; dv = 0; ev = 0; }
        else if (dv > 0 && ev > 0) { schedulePromoExpiryRefresh(ev); }
        return { reg, priceReg: effReg, curCode: REGION_META[effReg]?.cur || "USD", whole: Boolean(REGION_META[effReg]?.whole), status: "live", onlyHere: exOnlyHereCompact, anyLive: true, priceKind: dv > 0 ? "sale" : "regular", finalVal: fv, origVal: ov, discPct: dv, endTs: ev, lowFlag: 0, spct, scnt, deck };
      }
    }
    const baseSt = ((allRegFailedHere || allCoreUnknown) && !newerGlobDelist)
      ? "live"
      : (!coreAnyLive && !coreAnyUpcoming ? "delisted" : (!coreAnyLive && coreAnyUpcoming ? "upcoming" : "live"));
    return { reg, priceReg: effReg, status: baseSt, onlyHere: false, anyLive: coreAnyLive, priceKind: "unknown", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct, scnt, deck };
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
    const hasRev1 = row[3] != null && (row[4] ?? 0) > 0;
    const spct1 = hasRev1 ? row[3] : null;
    const scnt1 = hasRev1 ? row[4] : null;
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
        spct: spct1, scnt: scnt1, deck: deck1,
      };
    }
    if (cur1 === 0) {
      return { reg, status: "live", onlyHere: false, anyLive: true, priceKind: "free", finalVal: 0, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct: spct1, scnt: scnt1, deck: deck1 };
    }
    if (cur1 === 3 || !row[2]) {
      return { reg, status: "live", onlyHere: false, anyLive: true, priceKind: "noprice", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct: spct1, scnt: scnt1, deck: deck1 };
    }
    let f = row[2], o = row[6] > 0 ? row[6] : null, d = row[7] ?? 0, e = row[8] ?? 0, l = row[9] ?? 0;
    if (d > 0 && e > 0 && e <= Math.floor(Date.now() / 1000)) { f = o > 0 ? o : f; o = null; d = 0; e = 0; l = 0; }
    return { steamId: sAid, reg, status: "live", onlyHere: false, anyLive: true, priceKind: d > 0 ? "sale" : "regular", finalVal: f, origVal: o, discPct: d, endTs: e, lowFlag: l, spct: spct1, scnt: scnt1, deck: deck1 };
  }

  // v3 4-Region schema: [0:mask8(cn|hk<<2|jp<<4|us<<6), 1:spct, 2:scnt, 3:deck, 4:cn_p, 5:hk_p, 6:jp_p, 7:us_p, ?8:knownBits]
  const states = coreObj || resolveCoreStates(row);
  const regSt = states[reg];
  const otherCoreLive = REGION_KEYS.some(k => k !== reg && states[k] === 1);
  const anyLive = REGION_KEYS.some(k => states[k] === 1) || allRegAnyLive;
  const otherCacheLive = [...effCacheLiveRegs].some(k => k !== reg);
  const otherLive = otherCoreLive || (regSt === 1 ? otherCacheLive : allRegAnyLive);
  const anyUpcoming = REGION_KEYS.some(k => states[k] === 3) || allRegUpcoming;

  let status = "delisted";
  if (regSt === -1) {
    if (globSt === 2 && !anyLive && !anyUpcoming && !allRegFailedHere) status = "delisted";
    else if (globSt === 3 && !anyLive && !allRegFailedHere) status = "upcoming";
    else status = "live";
  } else if (regSt === 1) status = "live";
  else if (regSt === 3) status = "upcoming";
  else if (regSt === 0 && (otherLive || anyUpcoming || hasUncheckedPossibleLive)) status = "locked";
  else if (regSt === 2 && (otherLive || anyUpcoming)) status = "locked";

  const onlyHere = regSt === 1 && confirmedOnlyHere && !otherCoreLive;
  const hasRev = row[1] != null && (row[2] ?? 0) > 0;
  const spct = hasRev ? row[1] : null;
  const scnt = hasRev ? row[2] : null;
  const deck = row[3] === 2 ? "verified" : row[3] === 1 ? "playable" : null;

  if (status !== "live") {
    return { reg, status, onlyHere: false, anyLive, priceKind: "none", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct, scnt, deck };
  }
  if (regSt === -1) {
    return { reg, status: "live", onlyHere: false, anyLive, priceKind: "unknown", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct, scnt, deck };
  }

  const pFieldSt = LIVE_FIELD_STAMPS.get(`${sAid}:p:${reg}`);
  if (isRegStampWallExpired(pFieldSt, nowInfoMs) || (allRegFailedHere && !pFieldSt)) {
    return { reg, status: "live", onlyHere, anyLive, priceKind: "unknown", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct, scnt, deck };
  }
  const isSnapFallback = Boolean(!pFieldSt && LIVE_STEAM_FETCH_FAILED.has(`${sAid}:${reg}`));

  const rawP = row[meta.idx] ?? 0;
  if (rawP === 1) {
    return { reg, status: "live", onlyHere, anyLive, priceKind: "free", isCatalogFallback: isSnapFallback, finalVal: 0, origVal: 0, discPct: 0, endTs: 0, lowFlag: 0, spct, scnt, deck };
  }
  if (rawP === 2) {
    return { reg, status: "live", onlyHere, anyLive, priceKind: "noprice", finalVal: null, origVal: null, discPct: 0, endTs: 0, lowFlag: 0, spct, scnt, deck };
  }
  if (typeof rawP === "number" && rawP > 2) {
    return { reg, status: "live", onlyHere, anyLive, priceKind: "regular", isCatalogFallback: isSnapFallback, finalVal: rawP, origVal: 0, discPct: 0, endTs: 0, lowFlag: 0, spct, scnt, deck };
  }
  if (!Array.isArray(rawP) || !rawP[0]) {
    if (isBundle && !allRegFailedHere) {
      const kb = row.length >= 9 ? (row[8] ?? 15) : 15;
      const regOkBit = reg === "cn" ? 1 : reg === "hk" ? 2 : reg === "jp" ? 4 : reg === "us" ? 8 : 0;
      if (!(kb & regOkBit)) {
        const bInf = BUNDLE_PRICE_MAP.get(Number(sAid.slice(2)));
        if (reg === "cn" && bInf?.cn > 0) {
          return { reg, status: "live", onlyHere, anyLive, priceKind: bInf.disc > 0 ? "sale" : "regular", isCatalogFallback: isSnapFallback, finalVal: bInf.cn, origVal: null, discPct: bInf.disc || 0, endTs: 0, lowFlag: 0, spct, scnt, deck };
        }
        if (reg === "us" && bInf?.us > 0) {
          return { reg, status: "live", onlyHere, anyLive, priceKind: bInf.disc > 0 ? "sale" : "regular", isCatalogFallback: isSnapFallback, finalVal: bInf.us, origVal: null, discPct: bInf.disc || 0, endTs: 0, lowFlag: 0, spct, scnt, deck };
        }
      }
    }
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
  } else if (discPct > 0 && endTs > 0) {
    schedulePromoExpiryRefresh(endTs);
  }

  return {
    reg, status: "live", onlyHere, anyLive,
    priceKind: discPct > 0 ? "sale" : "regular",
    isCatalogFallback: isSnapFallback,
    steamId: sAid, finalVal, origVal, discPct, endTs, lowFlag,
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

const APPROX_CNY_BY_CUR = {
  CNY: 1, USD: 7.24, HKD: 0.93, JPY: 0.048, EUR: 7.65, GBP: 9.18, PLN: 1.78, TRY: 0.21,
  UAH: 0.174, ARS: 0.0071, RUB: 0.072, KZT: 0.0145, KRW: 0.0052, TWD: 0.225, SGD: 5.4,
  CAD: 5.2, AUD: 4.72, NZD: 4.28, MXN: 0.36, BRL: 1.25, CLP: 0.0075, COP: 0.00165,
  PEN: 1.93, CHF: 8.18, NOK: 0.655, SEK: 0.66, DKK: 1.03, CZK: 0.305, HUF: 0.019,
  CRC: 0.014, ZAR: 0.40, ILS: 1.98, INR: 0.086, IDR: 0.00046,
  MYR: 1.62, PHP: 0.125, THB: 0.21, VND: 0.00029, SAR: 1.93, AED: 1.97, QAR: 1.99,
  KWD: 23.6, UYU: 0.17,
};

function resolvePriceUnitMeta(info) {
  const pReg = info?.priceReg || info?.reg || activeRegion;
  const regMeta = REGION_META[pReg] || REGION_META[activeRegion] || REGION_META.cn;
  const curCode = String(info?.curCode || regMeta?.cur || "CNY").toUpperCase();
  const whole = info?.whole != null ? Boolean(info.whole) : (info?.curCode ? WHOLE_UNIT_CURS.has(curCode) : Boolean(regMeta?.whole));
  return { curCode, whole };
}

function approxCnyComparable(info) {
  if (info?.status === "live" && info.cnyOverride != null && Number.isFinite(Number(info.cnyOverride))) {
    return Math.round(Number(info.cnyOverride) * 100);
  }
  const raw = regComparableVal(info);
  if (raw === null) return null;
  if (raw === 0) return 0;
  const { curCode, whole } = resolvePriceUnitMeta(info);
  const mainAmt = whole ? raw : raw / 100;
  const rate = APPROX_CNY_BY_CUR[curCode] ?? 7.24;
  return Math.round(mainAmt * rate * 100);
}

/**
 * Resolve Nintendo eShop / GOG / Epic / console store status & price in `reg`.
 * Never mislabels HK/JP/US Switch eShop prices as Mainland CNY (`mktNote` explicitly marks `港服` / `日服` / `美服` when `reg === "cn"`).
 */
function switchCatalogRow(key) {
  const row = MULTISTORE_PRICES?.switch?.[key];
  if (!row || !(row[3] || row[6] || row[9])) return row;
  const now = Date.now() / 1000;
  let result = row;
  for (const [cc, off, id] of [["hk", 1, 10], ["jp", 4, 11], ["us", 7, 12]]) {
    if (!row[off + 2]) continue;
    const end = MULTISTORE_PRICES?.switchRegion?.[cc]?.[row[id]]?.[1];
    if (end > now) continue;
    if (result === row) result = row.slice();
    result[off] = row[off + 1] ?? null;
    result[off + 1] = null;
    result[off + 2] = 0;
  }
  return result;
}

function getMultiStoreOfferInfo(store, extId, reg = activeRegion, fallbackStCode = 1) {
  const k = String(extId ?? "").trim();
  if (!store || !k) return null;
  const spStatic = store === "nintendo_eshop" ? switchCatalogRow(k) : null;
  const gpStatic = store === "gog" ? MULTISTORE_PRICES?.gog?.[k] : null;
  const staticSwNsuids = spStatic
    ? { hk: spStatic[10] || null, jp: spStatic[11] || null, us: spStatic[12] || null, eu: spStatic[13] || null, kr: spStatic[14] || null }
    : undefined;
  const isKnownRetailOnly = fallbackStCode === 5 || spStatic?.[0] === 5 || LIVE_MS_RETAIL_SET.has(`${store}:${k}`);
  const expectedNsForReg = switchNsuidForMarket(spStatic, reg);

  const isConfirmedNonLiveMs = (candReg) => {
    const r = getFreshLiveMsRec(store, k, candReg);
    return Boolean(r && r.st !== -1 && r.st !== 1 && r.st !== "live");
  };

  const rawLiveRec = getFreshLiveMsRec(store, k, reg);
  let liveRec = rawLiveRec && expectedNsForReg && rawLiveRec.nsuid && String(rawLiveRec.nsuid) !== String(expectedNsForReg)
    ? null
    : rawLiveRec;
  if (liveRec && (store === "nintendo_eshop" || store === "gog") && liveRec.isRefMarket && liveRec.priceReg && liveRec.priceReg !== reg) {
    const refDirect = getFreshLiveMsRec(store, k, liveRec.priceReg);
    if (refDirect && !isStampNewer(liveRec._stamp, refDirect._stamp)) {
      if (refDirect.st === 1 || refDirect.st === "live") {
        if (isStampNewer(refDirect._stamp, liveRec._stamp)) {
          const refNote = liveRec.mktNote || (
            store === "nintendo_eshop"
              ? (liveRec.priceReg === "hk" ? "港服" : `${REGION_META[liveRec.priceReg]?.name || liveRec.priceReg}服`)
              : `${REGION_META[liveRec.priceReg]?.name || liveRec.priceReg}参考`
          );
          liveRec = {
            ...refDirect,
            priceReg: liveRec.priceReg,
            isRefMarket: true,
            localSt: liveRec.localSt ?? -1,
            mktNote: refNote,
            _ts: refDirect._ts,
            _wallMs: refDirect._wallMs,
            _stamp: refDirect._stamp,
          };
          LIVE_MS_CACHE.set(`${store}:${k}:${reg}`, liveRec);
          if (refDirect._stamp) LIVE_MS_STAMPS.set(`${store}:${k}:${reg}`, refDirect._stamp);
        }
      } else if (refDirect.st !== -1) {
        LIVE_MS_CACHE.delete(`${store}:${k}:${reg}`);
        liveRec = null;
      }
    }
  }
  const msKey = `${store}:${k}:${reg}`;
  if ((!liveRec || liveRec.st === -1) && store === "nintendo_eshop" && !SWITCH_NATIVE_REGS.has(reg) && !isKnownRetailOnly) {
    const refCandidates = [["hk", "港服"], ["jp", "日服"], ["us", "美服"]];
    for (const [candReg, candNote] of refCandidates) {
      const candRec = getFreshLiveMsRec(store, k, candReg);
      if (candRec && (candRec.st === 1 || candRec.st === "live")) {
        liveRec = {
          ...candRec,
          priceReg: candReg,
          isRefMarket: true,
          localSt: -1,
          mktNote: candNote,
        };
        break;
      }
    }
  }
  if (!liveRec || liveRec.st === -1) {
    if (isKnownRetailOnly) {
      return { store, reg, priceReg: reg, isRefMarket: false, localStatus: "retail_only", mktNote: "", status: "retail_only", onlyHere: false, anyLive: true, priceKind: "none", finalVal: null, origVal: null, discPct: 0, endTs: 0, nsuids: staticSwNsuids };
    }
    const local = MULTISTORE_PRICES?.switchRegion?.[reg]?.[expectedNsForReg]?.[0];
    if (store === "nintendo_eshop" && local != null && local !== 1 && !LIVE_MS_STAMPS.has(msKey)) {
      const status = local === 2 ? "delisted" : local === 3 ? "upcoming" : "locked";
      return { store, reg, priceReg: reg, isRefMarket: false, localStatus: status, mktNote: "", status,
        onlyHere: false, anyLive: spStatic[0] === 1, priceKind: "none", finalVal: null, origVal: null,
        discPct: 0, endTs: 0, nsuids: staticSwNsuids };
    }
    const hasStaticCatPriceForReg = store === "nintendo_eshop"
      ? Boolean(spStatic && spStatic[0] === 1 && (
          (reg === "hk" && spStatic[1] != null)
          || (reg === "jp" && spStatic[4] != null)
          || (reg === "us" && spStatic[7] != null)
          || (!SWITCH_NATIVE_REGS.has(reg) && [["hk", spStatic[1]], ["jp", spStatic[4]], ["us", spStatic[7]]].some(([cr, fv]) => fv != null && !isConfirmedNonLiveMs(cr)))
        ))
      : store === "gog"
        ? Boolean(gpStatic && gpStatic[0] !== 2 && gpStatic[0] !== 3 && (
            (reg === "cn" && gpStatic[0] !== 4 && gpStatic[1] != null)
            || (reg === "us" && gpStatic[4] != null)
          ))
        : false;
    if (LIVE_MS_STAMPS.has(msKey) || (LIVE_MS_FAILED.has(msKey) && !hasStaticCatPriceForReg)) {
      return {
        store,
        reg,
        priceReg: reg,
        isRefMarket: false,
        localStatus: "unknown",
        mktNote: "",
        status: "live",
        onlyHere: false,
        anyLive: true,
        priceKind: "unknown",
        livePendingOrFailed: true,
        finalVal: null,
        origVal: null,
        discPct: 0,
        endTs: 0,
        nsuids: staticSwNsuids,
      };
    }
  }
  if (liveRec && liveRec.st !== -1) {
    let st = liveRec.st === 1 || liveRec.st === "live"
      ? "live"
      : liveRec.st === 5 || liveRec.st === "retail_only"
        ? "retail_only"
        : liveRec.st === 3 || liveRec.st === "upcoming"
          ? "upcoming"
          : liveRec.st === 0 || liveRec.st === "locked"
            ? "locked"
            : "delisted";
    const hasDigitalPrice = st === "live" && (
      liveRec.pk === "free"
      || liveRec.pk === "sale"
      || liveRec.pk === "regular"
      || (liveRec.f != null && liveRec.f >= 0 && liveRec.pk !== "noprice")
    );
    if (isKnownRetailOnly && !hasDigitalPrice && st !== "upcoming") {
      st = "retail_only";
    }
    const pReg = liveRec.priceReg || liveRec.market || reg;
    const isRef = Boolean(liveRec.isRefMarket ?? (pReg !== reg));
    const localStatus = st === "retail_only"
      ? "retail_only"
      : isRef
        ? (liveRec.localSt === 0 ? "locked" : "unknown")
        : st;
    const pk = liveRec.pk || (liveRec.free ? "free" : liveRec.d > 0 ? "sale" : liveRec.f > 0 ? "regular" : "unknown");
    const recCur = String(liveRec.cur || REGION_META[pReg]?.cur || "USD").toUpperCase();
    const recWhole = liveRec.cur ? WHOLE_UNIT_CURS.has(recCur) : Boolean(REGION_META[pReg]?.whole);
    const mergedNsuids = staticSwNsuids
      ? { ...staticSwNsuids, ...(liveRec.nsuid ? { [reg]: liveRec.nsuid, [pReg]: liveRec.nsuid } : {}) }
      : (liveRec.nsuid ? { [reg]: liveRec.nsuid, [pReg]: liveRec.nsuid } : undefined);
    const outDisc = liveRec.d ?? 0;
    const outEnd = liveRec.e ?? 0;
    if (st === "live" && outDisc > 0 && outEnd > 0) {
      schedulePromoExpiryRefresh(outEnd);
    }
    return {
      store,
      reg,
      priceReg: pReg,
      curCode: recCur,
      whole: recWhole,
      isRefMarket: isRef,
      localStatus,
      mktNote: liveRec.mktNote || "",
      status: st,
      onlyHere: false,
      anyLive: st === "live" || st === "retail_only" || Boolean(liveRec.anyLive),
      priceKind: st === "live" ? pk : "none",
      finalVal: liveRec.f ?? (pk === "free" ? 0 : null),
      origVal: liveRec.o ?? null,
      discPct: outDisc,
      endTs: outEnd,
      fmtOverride: liveRec.fmt || "",
      fmtOrigOverride: liveRec.fmtOrig || "",
      cnyOverride: liveRec.cny ?? null,
      nsuids: mergedNsuids,
    };
  }

  if (store === "gog") {
    const gp = gpStatic;
    const stCode = gp?.[0] ?? fallbackStCode;
    if (stCode === 2) {
      return { store, reg, priceReg: reg, isRefMarket: false, localStatus: "delisted", mktNote: "", status: "delisted", onlyHere: false, anyLive: false, priceKind: "none", finalVal: null, origVal: null, discPct: 0, endTs: 0 };
    }
    if (stCode === 3) {
      return { store, reg, priceReg: reg, isRefMarket: false, localStatus: "upcoming", mktNote: "", status: "upcoming", onlyHere: false, anyLive: false, priceKind: "none", finalVal: null, origVal: null, discPct: 0, endTs: 0 };
    }
    const cnF = gp?.[1] ?? null, cnO = gp?.[2] ?? null, cnD = gp?.[3] ?? 0;
    const usF = gp?.[4] ?? null, usO = gp?.[5] ?? null, usD = gp?.[6] ?? 0;
    const anyLive = stCode !== 2 && (cnF != null || usF != null || stCode === 1 || stCode === 4);
    const isGogCatFallback = Boolean(!LIVE_MS_STAMPS.has(msKey) && LIVE_MS_FAILED.has(msKey));
    if (reg === "cn") {
      if (stCode === 4) {
        return { store, reg, priceReg: "cn", isRefMarket: false, localStatus: "locked", mktNote: "", status: "locked", onlyHere: false, anyLive: true, priceKind: "none", finalVal: null, origVal: null, discPct: 0, endTs: 0 };
      }
      if (cnF === 0) {
        return { store, reg, priceReg: "cn", isRefMarket: false, localStatus: "live", mktNote: "", status: "live", onlyHere: false, anyLive: true, priceKind: "free", isCatalogFallback: isGogCatFallback, finalVal: 0, origVal: null, discPct: 0, endTs: 0 };
      }
      if (cnF != null && cnF > 0) {
        return { store, reg, priceReg: "cn", isRefMarket: false, localStatus: "live", mktNote: "", status: "live", onlyHere: false, anyLive: true, priceKind: cnD > 0 ? "sale" : "regular", isCatalogFallback: isGogCatFallback, finalVal: cnF, origVal: cnO > 0 ? cnO : null, discPct: cnD, endTs: 0 };
      }
    } else if (reg === "us") {
      if (usF === 0) {
        return { store, reg, priceReg: "us", isRefMarket: false, localStatus: "live", mktNote: "", status: "live", onlyHere: false, anyLive: true, priceKind: "free", isCatalogFallback: isGogCatFallback, finalVal: 0, origVal: null, discPct: 0, endTs: 0 };
      }
      if (usF != null && usF > 0) {
        return { store, reg, priceReg: "us", isRefMarket: false, localStatus: "live", mktNote: "", status: "live", onlyHere: false, anyLive: true, priceKind: usD > 0 ? "sale" : "regular", isCatalogFallback: isGogCatFallback, finalVal: usF, origVal: usO > 0 ? usO : null, discPct: usD, endTs: 0 };
      }
    }
    return { store, reg, priceReg: reg, isRefMarket: false, localStatus: anyLive ? "unknown" : "delisted", mktNote: "", status: anyLive ? "live" : "delisted", onlyHere: false, anyLive, priceKind: "unknown", finalVal: null, origVal: null, discPct: 0, endTs: 0 };
  }

  if (store === "nintendo_eshop") {
    const sp = spStatic;
    const stCode = sp?.[0] ?? fallbackStCode;
    const nsuidHk = sp?.[10] || null, nsuidJp = sp?.[11] || null, nsuidUs = sp?.[12] || null, nsuidEu = sp?.[13] || null, nsuidKr = sp?.[14] || null;
    const allSwNsuids = { hk: nsuidHk, jp: nsuidJp, us: nsuidUs, eu: nsuidEu, kr: nsuidKr };
    if (stCode === 5) {
      return { store, reg, priceReg: reg, isRefMarket: false, localStatus: "retail_only", mktNote: "", status: "retail_only", onlyHere: false, anyLive: true, priceKind: "none", finalVal: null, origVal: null, discPct: 0, endTs: 0, nsuids: allSwNsuids };
    }
    if (stCode === 2) {
      return { store, reg, priceReg: reg, isRefMarket: false, localStatus: "delisted", mktNote: "", status: "delisted", onlyHere: false, anyLive: false, priceKind: "none", finalVal: null, origVal: null, discPct: 0, endTs: 0 };
    }
    if (stCode === 3) {
      return { store, reg, priceReg: reg, isRefMarket: false, localStatus: "upcoming", mktNote: "", status: "upcoming", onlyHere: false, anyLive: false, priceKind: "none", finalVal: null, origVal: null, discPct: 0, endTs: 0 };
    }
    const hkF = sp?.[1] ?? null, hkO = sp?.[2] ?? null, hkD = sp?.[3] ?? 0;
    const jpF = sp?.[4] ?? null, jpO = sp?.[5] ?? null, jpD = sp?.[6] ?? 0;
    const usF = sp?.[7] ?? null, usO = sp?.[8] ?? null, usD = sp?.[9] ?? 0;
    const hasHk = hkF != null || Boolean(nsuidHk);
    const hasJp = jpF != null || Boolean(nsuidJp);
    const hasUs = usF != null || Boolean(nsuidUs);
    const anyPriced = hkF != null || jpF != null || usF != null;
    const anyLive = stCode === 1 || hasHk || hasJp || hasUs;

    const buildMkt = (pReg, mNote, fVal, oVal, dVal, hasMkt, isRef = false) => {
      const endTs = MULTISTORE_PRICES?.switchRegion?.[pReg]?.[allSwNsuids[pReg]]?.[1] || 0;
      if (dVal > 0 && endTs) schedulePromoExpiryRefresh(endTs);
      const pRegKey = `${store}:${k}:${pReg}`;
      const isCatFallbackAfterFail = Boolean(
        (!LIVE_MS_STAMPS.has(msKey) && LIVE_MS_FAILED.has(msKey))
        || (isRef && !LIVE_MS_STAMPS.has(pRegKey) && LIVE_MS_FAILED.has(pRegKey))
      );
      if (fVal === 0) {
        return { store, reg, priceReg: pReg, isRefMarket: isRef, localStatus: isRef ? "unknown" : "live", mktNote: mNote, status: "live", onlyHere: false, anyLive: true, priceKind: "free", isCatalogFallback: isCatFallbackAfterFail, finalVal: 0, origVal: null, discPct: 0, endTs: 0, nsuids: allSwNsuids };
      }
      if (fVal != null && fVal > 0) {
        return { store, reg, priceReg: pReg, isRefMarket: isRef, localStatus: isRef ? "unknown" : "live", mktNote: mNote, status: "live", onlyHere: false, anyLive: true, priceKind: dVal > 0 ? "sale" : "regular", isCatalogFallback: isCatFallbackAfterFail, finalVal: fVal, origVal: oVal > 0 ? oVal : null, discPct: dVal || 0, endTs, nsuids: allSwNsuids };
      }
      if (!hasMkt && anyPriced) {
        return { store, reg, priceReg: pReg, isRefMarket: isRef, localStatus: "unknown", mktNote: mNote, status: "unindexed", onlyHere: false, anyLive: true, priceKind: "unknown", finalVal: null, origVal: null, discPct: 0, endTs: 0, nsuids: allSwNsuids };
      }
      return { store, reg, priceReg: pReg, isRefMarket: isRef, localStatus: anyLive ? (hasMkt && !isRef ? "live" : "unknown") : "delisted", mktNote: mNote, status: anyLive ? "live" : "delisted", onlyHere: false, anyLive, priceKind: "unknown", finalVal: null, origVal: null, discPct: 0, endTs: 0, nsuids: allSwNsuids };
    };

    if (reg === "hk") return buildMkt("hk", "", hkF, hkO, hkD, hasHk, false);
    if (reg === "jp") return buildMkt("jp", "", jpF, jpO, jpD, hasJp, false);
    if (reg === "us") return buildMkt("us", "", usF, usO, usD, hasUs, false);
    if (!SWITCH_NATIVE_REGS.has(reg)) {
      if (hkF != null && !isConfirmedNonLiveMs("hk")) return buildMkt("hk", "港服", hkF, hkO, hkD, true, true);
      if (jpF != null && !isConfirmedNonLiveMs("jp")) return buildMkt("jp", "日服", jpF, jpO, jpD, true, true);
      if (usF != null && !isConfirmedNonLiveMs("us")) return buildMkt("us", "美服", usF, usO, usD, true, true);
      const anyConfirmedNonLive = isConfirmedNonLiveMs("hk") || isConfirmedNonLiveMs("jp") || isConfirmedNonLiveMs("us");
      if (anyConfirmedNonLive) {
        return { store, reg, priceReg: reg, isRefMarket: false, localStatus: "unknown", mktNote: "", status: "live", onlyHere: false, anyLive: true, priceKind: "unknown", livePendingOrFailed: true, finalVal: null, origVal: null, discPct: 0, endTs: 0, nsuids: allSwNsuids };
      }
      return buildMkt("hk", "港服", null, null, 0, hasHk, true);
    }
    return { store, reg, priceReg: reg, isRefMarket: false, localStatus: anyLive ? "unknown" : "delisted", mktNote: "", status: anyLive ? "live" : "delisted", onlyHere: false, anyLive, priceKind: "unknown", finalVal: null, origVal: null, discPct: 0, endTs: 0, nsuids: allSwNsuids };
  }

  const st = fallbackStCode === 5 ? "retail_only" : fallbackStCode === 2 ? "delisted" : fallbackStCode === 3 ? "upcoming" : "live";
  return { store, reg, priceReg: reg, isRefMarket: false, localStatus: st === "live" ? "unknown" : st, mktNote: "", status: st, onlyHere: false, anyLive: st === "live" || st === "retail_only", priceKind: "unknown", finalVal: null, origVal: null, discPct: 0, endTs: 0 };
}

function otherUnlockedSummary(aid, excludeReg = activeRegion, baseStCode = undefined) {
  const parts = [];
  for (const rk of REGION_KEYS) {
    if (rk === excludeReg) continue;
    const inf = getSteamRegionInfo(aid, rk, baseStCode);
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
      const pReg = inf.priceReg || rk;
      const dPct = Math.max(0, Math.round(Number(inf.discPct) || 0));
      return `<span class="reg-cell is-sale${isAct ? " is-active-reg" : ""}" title="原价 ${fmtRegPrice(pReg, inf.origVal)}">${m.name} -${dPct}% ${fmtRegPrice(pReg, inf.finalVal)}</span>`;
    }
    if (inf.priceKind === "regular") {
      const pReg = inf.priceReg || rk;
      return `<span class="reg-cell${isAct ? " is-active-reg" : ""}">${m.name} ${fmtRegPrice(pReg, inf.finalVal)}</span>`;
    }
    return `<span class="reg-cell${isAct ? " is-active-reg" : ""}">${m.name} 待查询</span>`;
  }).join("");
  return `<div class="region-matrix-row">${cells}</div>`;
}

function renderMultiStoreRegionMatrixHtml(store, extId, fallbackStCode = 1, nsuids = null) {
  if (!extId) return "";
  const k = String(extId);
  if (store === "nintendo_eshop") {
    const sp = MULTISTORE_PRICES?.switch?.[k];
    if (!sp && !nsuids) return "";
    if (fallbackStCode === 5 || sp?.[0] === 5) return "";
    const hasHk = Boolean(nsuids?.hk || sp?.[10] || sp?.[1] != null);
    const hasJp = Boolean(nsuids?.jp || sp?.[11] || sp?.[4] != null);
    const hasUs = Boolean(nsuids?.us || sp?.[12] || sp?.[7] != null);
    const anyKnownMkt = hasHk || hasJp || hasUs;
    const cells = ["hk", "jp", "us"].map(rk => {
      const m = REGION_META[rk];
      const hasMkt = rk === "hk" ? hasHk : rk === "jp" ? hasJp : hasUs;
      const inf = getMultiStoreOfferInfo("nintendo_eshop", k, rk, fallbackStCode);
      const isAct = rk === activeRegion;
      const hasLiveOffer = Boolean(
        inf && inf.status === "live"
        && (inf.priceKind === "free" || inf.priceKind === "sale" || inf.priceKind === "regular" || inf.localStatus === "live")
      );
      if (!hasLiveOffer && inf?.status === "locked") {
        return `<span class="reg-cell is-locked${isAct ? " is-active-reg" : ""}" title="${esc(`此版本编号未在${m.name} eShop 上架`)}">${esc(m.name)} 未上架</span>`;
      }
      if (!hasLiveOffer && anyKnownMkt && !hasMkt) {
        return `<span class="reg-cell${isAct ? " is-active-reg" : ""}" title="${esc(`暂未收录${m.name}商店链接与标价`)}">${esc(m.name)} 暂未收录</span>`;
      }
      if (inf?.status === "delisted") {
        return `<span class="reg-cell is-locked${isAct ? " is-active-reg" : ""}">${esc(m.name)} 已下架</span>`;
      }
      if (inf?.status === "upcoming") {
        return `<span class="reg-cell${isAct ? " is-active-reg" : ""}">${esc(m.name)} 即将发售</span>`;
      }
      if (inf?.priceKind === "free") {
        return `<span class="reg-cell${isAct ? " is-active-reg" : ""}">${esc(m.name)} 免费</span>`;
      }
      if (inf?.priceKind === "sale") {
        const dPct = Math.max(0, Math.round(Number(inf.discPct) || 0));
        const pStr = inf.fmtOverride || fmtRegPrice(inf.priceReg || rk, inf.finalVal);
        const origS = inf.fmtOrigOverride || fmtRegPrice(inf.priceReg || rk, inf.origVal);
        return `<span class="reg-cell is-sale${isAct ? " is-active-reg" : ""}" title="${esc(origS ? `原价 ${origS}` : "")}">${esc(m.name)} -${dPct}% ${esc(pStr)}</span>`;
      }
      if (inf?.priceKind === "regular") {
        const pStr = inf.fmtOverride || fmtRegPrice(inf.priceReg || rk, inf.finalVal);
        return `<span class="reg-cell${isAct ? " is-active-reg" : ""}">${esc(m.name)} ${esc(pStr)}</span>`;
      }
      if (hasMkt || hasLiveOffer) {
        return `<span class="reg-cell${isAct ? " is-active-reg" : ""}">${esc(m.name)} 在售</span>`;
      }
      return "";
    }).filter(Boolean).join("");
    return cells ? `<div class="region-matrix-row">${cells}</div>` : "";
  }
  if (store === "gog") {
    const gp = MULTISTORE_PRICES?.gog?.[k];
    if (!gp) return "";
    const cells = ["cn", "us"].map(rk => {
      const m = REGION_META[rk];
      const inf = getMultiStoreOfferInfo("gog", k, rk, fallbackStCode);
      const isAct = rk === activeRegion;
      if (!inf || inf.status === "locked") {
        return `<span class="reg-cell is-locked${isAct ? " is-active-reg" : ""}" title="${esc(`${m.name}暂不提供购买`)}">${esc(m.name)} 未上架</span>`;
      }
      if (inf.status === "delisted") {
        return `<span class="reg-cell is-locked${isAct ? " is-active-reg" : ""}">${esc(m.name)} 已下架</span>`;
      }
      if (inf.status === "upcoming") {
        return `<span class="reg-cell${isAct ? " is-active-reg" : ""}">${esc(m.name)} 即将发售</span>`;
      }
      if (inf.priceKind === "free") {
        return `<span class="reg-cell${isAct ? " is-active-reg" : ""}">${esc(m.name)} 免费</span>`;
      }
      if (inf.priceKind === "sale") {
        const dPct = Math.max(0, Math.round(Number(inf.discPct) || 0));
        const pStr = inf.fmtOverride || fmtRegPrice(inf.priceReg || rk, inf.finalVal);
        return `<span class="reg-cell is-sale${isAct ? " is-active-reg" : ""}">${esc(m.name)} -${dPct}% ${esc(pStr)}</span>`;
      }
      if (inf.priceKind === "regular") {
        const pStr = inf.fmtOverride || fmtRegPrice(inf.priceReg || rk, inf.finalVal);
        return `<span class="reg-cell${isAct ? " is-active-reg" : ""}">${esc(m.name)} ${esc(pStr)}</span>`;
      }
      return "";
    }).filter(Boolean).join("");
    return cells ? `<div class="region-matrix-row">${cells}</div>` : "";
  }
  return "";
}

/* ==================== DATA HYDRATION & TWO-OBJECT MODEL ==================== */

function applyLiveToWork(w) {
  if (!LIVE || !w) return w;
  const lw = LIVE.works?.[w.id];
  if (lw && w.thinky == null && lw.thinky != null) {
    w.thinky = lw.thinky ? 1 : 0;
  }
  if (w._staticDeck === undefined) {
    w._staticDeck = w.deck ?? null;
  }
  const deckByAid = new Map();
  let liveAny = false;
  let allStHaveLiveDeck = w.stAll.length > 0;
  let bestLiveDeck = null;
  for (const sOff of w.stAll) {
    const aidKey = String(sOff[0]);
    const lRow = (LIVE?.v ?? 1) >= 3 ? LIVE?.steam?.[aidKey] : null;
    let ld = null;
    if (Array.isArray(lRow) && (lRow[3] === 2 || lRow[3] === 1)) {
      ld = lRow[3] === 2 ? "verified" : "playable";
    } else {
      const inf = getSteamRegionInfo(sOff[0], "cn", sOff[1]);
      if (inf && (inf.deck === "verified" || inf.deck === "playable")) ld = inf.deck;
    }
    if (ld) {
      liveAny = true;
      deckByAid.set(aidKey, ld);
      if (ld === "verified") bestLiveDeck = "verified";
      else if (!bestLiveDeck && ld === "playable") bestLiveDeck = "playable";
    } else {
      allStHaveLiveDeck = false;
    }
  }
  if (liveAny) {
    if (bestLiveDeck === "verified") {
      w.deck = "verified";
    } else if (allStHaveLiveDeck) {
      w.deck = bestLiveDeck;
    } else if (!w._staticDeck && bestLiveDeck === "playable") {
      w.deck = "playable";
    }
  }
  if (deckByAid.size && Array.isArray(w.vers)) {
    for (const v of w.vers) {
      if (v[0] !== "steam") continue;
      const aidKey = v[10] ? String(v[10]) : (w.stAll.length === 1 ? String(w.stAll[0][0]) : "");
      const ld = aidKey ? deckByAid.get(aidKey) : null;
      if (ld === "verified" || ld === "playable") v[3] = ld;
    }
  }
  return w;
}

function applyLiveToRelease(r) {
  if (!r) return r;
  if (r.kind === "soundtrack") {
    r.deck = null;
  }
  if (r.store !== "steam" || !r.extId || String(r.extId).startsWith("b:")) return r;
  if ((LIVE?.v ?? 1) >= 3) {
    const lRow = LIVE?.steam?.[String(r.extId)];
    if (Array.isArray(lRow)) {
      if (lRow[1] != null && (lRow[2] ?? 0) > 0) {
        r.spct = lRow[1];
        r.scnt = lRow[2] ?? 0;
      }
      if (r.kind !== "soundtrack") {
        if (lRow[3] === 2) r.deck = "verified";
        else if (lRow[3] === 1) r.deck = "playable";
      }
    }
  }
  return r;
}

function hydrateWork(row, isVnSpecialist = false, reachPackedArg = 0) {
  const reconstructTax = (rawNums, mpPackedVal, isVnSpec) => {
    const nums = Array.isArray(rawNums) ? rawNums : [];
    const taxSet = new Set();
    const primaryPlay = [];
    // Safe fallback if taxonomy.json failed to load
    if (TAXON_BY_NUM.size === 0) {
      return {
        taxSet,
        primaryPlay,
        displayGenres: isVnSpec ? ["视觉小说"] : [],
      };
    }
    let hasExplicitPrimary = false;
    for (const rawNum of nums) {
      const isPri = rawNum < 0;
      const numId = Math.abs(rawNum);
      const node = TAXON_BY_NUM.get(numId);
      if (!node) continue;
      taxSet.add(node.id);
      if (node.parentId) taxSet.add(node.parentId);
      if (isPri) {
        hasExplicitPrimary = true;
        if (node.facet === "gameplay" && primaryPlay.length < 2) primaryPlay.push(node);
      }
    }
    if (isVnSpec) {
      taxSet.add("visual_novel");
      taxSet.add("persp.text_sprite");
      if (!hasExplicitPrimary && !primaryPlay.length) {
        const vnN = TAXON_BY_ID.get("visual_novel");
        if (vnN) primaryPlay.push(vnN);
      }
    }
    const mpBits = (mpPackedVal || 0) & 0xfff;
    if (mpBits & MP_BITS.SINGLE) taxSet.add("dev.single_player");
    if (mpBits & MP_BITS.LOCAL_COOP) taxSet.add("dev.couch_coop");
    if (mpBits & MP_BITS.LOCAL_VS) taxSet.add("dev.couch_vs");
    if (mpBits & MP_BITS.LAN_WIRELESS) taxSet.add("dev.lan_wireless");
    if (mpBits & MP_BITS.ONLINE_COOP) taxSet.add("dev.online_coop");
    if (mpBits & MP_BITS.ONLINE_VS) taxSet.add("dev.online_vs");
    if (mpBits & MP_BITS.COOP_MANDATORY) taxSet.add("dev.coop_mandatory");

    const displayGenres = primaryPlay.map(n => n.shortZh);
    return { taxSet, primaryPlay, displayGenres };
  };

  if (isVnSpecialist) {
    const [id, title, subtitle, year, cov, dev, plats, shard, vndb, acq, acqMask, mpPackedRaw, taxNumsRaw, ptRaw, reachRaw] = row;
    const mpPacked = mpPackedRaw ?? 0;
    const reachPacked = Number(reachPackedArg || reachRaw || 0) || 0;
    const reachTier = Math.floor(reachPacked / 1099511627776) & 7;
    const reachScore = reachTier > 0 ? ((Math.floor(reachPacked / 1024) % 1073741824) / 1e7) : -1;
    const reachNh = (reachPacked % 1024) / 10;
    const ptFlags = Array.isArray(ptRaw) ? (ptRaw[1] || 0) : 0;
    const ptMain = Array.isArray(ptRaw) && ptRaw[0] > 0 ? ptRaw[0] / 100 : null;
    const ptMode = ptFlags & 7;
    const ptBucket = (ptFlags >> 3) & 7;
    const ptLow = Boolean(ptFlags & 64);
    const ptSig = Array.isArray(ptRaw) ? `${ptRaw[0]}:${ptRaw[1]}` : "";
    const { taxSet, displayGenres } = reconstructTax(taxNumsRaw, mpPacked, true);
    return {
      id, title, subtitle, year, cov, icon: null,
      genres: displayGenres.length ? displayGenres : ["视觉小说"],
      taxSet,
      _rawTaxNums: Array.isArray(taxNumsRaw) ? taxNumsRaw : [],
      plats: plats ?? [], dev,
      wins: 0, noms: 0, vers: [], ownVers: [], borrowedVers: [],
      deck: null, spct: null, scnt: null, mc: null, oc: null, vndb: vndb ?? null, vndb_v: null, thinky: 0,
      hasDesc: DESC_WID_SET.has(id),
      isNonGame: false,
      shard, st: null, stAll: [], msAll: [], nso: [], awMask: 0, seriesIds: [], domCounts: null, maxDomOrgs: 0, hl: [],
      specMask: 0, specHl: null, poolMask: 0, poolTags: [],
      resSeriesIds: [], resGroupMask: 0,
      mpPacked, support: row[15] || 0,
      ptMain, ptMode, ptBucket, ptLow, ptSig,
      reachPacked, reachTier, reachScore, reachNh,
      acq: acq ?? null, acqMask: acqMask ?? 0,
      tier: "specialist_vn",
      _search: null,
      _searchParts: [title, subtitle, dev, acq?.[1]],
    };
  }
  const [id, title, subtitle, year, cov, icon, taxOrGenresRaw, plats, dev, wins, noms, vers, deck, spct, mc, shard, st, awMask, hl, scnt, vndb, thinky, stAllRaw, rawSeriesIds, domCounts, specMask, specHl, poolMask, poolTags, acq, acqMask, awBrk, msAllRaw, nsoRaw, resRaw, ocStatic, mpPackedRaw, ptRaw] = row;
  const mpPacked = mpPackedRaw ?? 0;
  const reachPacked = Number(reachPackedArg || 0) || 0;
  const reachTier = Math.floor(reachPacked / 1099511627776) & 7;
  const reachScore = reachTier > 0 ? ((Math.floor(reachPacked / 1024) % 1073741824) / 1e7) : -1;
  const reachNh = (reachPacked % 1024) / 10;
  const ptFlags = Array.isArray(ptRaw) ? (ptRaw[1] || 0) : 0;
  const ptMain = Array.isArray(ptRaw) && ptRaw[0] > 0 ? ptRaw[0] / 100 : null;
  const ptMode = ptFlags & 7;
  const ptBucket = (ptFlags >> 3) & 7;
  const ptLow = Boolean(ptFlags & 64);
  const ptSig = Array.isArray(ptRaw) ? `${ptRaw[0]}:${ptRaw[1]}` : "";
  const isTaxNums = Array.isArray(taxOrGenresRaw) && (taxOrGenresRaw.length === 0 || typeof taxOrGenresRaw[0] === "number");
  const { taxSet, displayGenres } = isTaxNums
    ? reconstructTax(taxOrGenresRaw, mpPacked, false)
    : { taxSet: new Set(), displayGenres: taxOrGenresRaw ?? [] };
  const legacyGenreSearch = isTaxNums ? [] : (taxOrGenresRaw ?? []);
  const genres = displayGenres;
  const vList = vers ?? [];
  const ownVers = vList.filter(v => v[8] === "owned");
  const borrowedVers = vList.filter(v => v[8] === "borrowed_family");
  const ownsSteamAny = ownVers.some(v => v[0] === "steam");
  // Normalize all Steam offers of this Work: [0:aid, 1:stCode, 2:viaRole, 3:noteLabel, 4:stSys, 5:prodCode, 6:isOwned, 7:mpPacked]
  const stAll = stAllRaw?.length
    ? stAllRaw
    : (st ? [[st[0], st[1], st[2], st[3], st[4], st[5] ?? 0, st[6] ?? (ownsSteamAny ? 1 : 0), st[7] ?? 0]] : []);
  // Normalize all non-Steam store offers: [0:store, 1:extId, 2:stCode, 3:isOwned, 4:sysMask, 5:prodCode, 6:metaBits, 7:mpPacked]
  const msAll = (msAllRaw ?? []).map(m => [
    MS_STORE_BY_CODE[m[0]] || "other_store",
    String(m[1]),
    m[2] ?? 1,
    m[3] ?? 0,
    m[4] ?? 0,
    m[5] ?? 0,
    m[6] ?? 0,
    m[7] ?? 0,
  ]);
  const nso = Array.isArray(nsoRaw) ? nsoRaw : [];
  const stNotes = stAll.map(s => s[3]).filter(Boolean);
  const hlList = hl ?? [];
  const specHlVals = specHl ? Object.values(specHl) : [];
  const pTags = poolTags ?? [];
  const maxDomOrgs = domCounts ? Math.max(...domCounts) : 0;
  const seriesIds = [];
  const seriesMasks = {};
  for (const rawS of (rawSeriesIds ?? [])) {
    const [sidKey, mStr] = String(rawS).split(":");
    if (!sidKey) continue;
    seriesIds.push(sidKey);
    seriesMasks[sidKey] = mStr ? Number(mStr) : (awMask || 7);
  }
  const acqSearchBits = acq && acq[0] !== "abandon" ? [acq[1]] : [];
  const nsoSearchBits = nso.length ? ["nso", "switch online", "会员库", ...nso.map(n => n[1])] : [];
  const resSeriesIds = [];
  let resGroupMask = 0;
  if (Array.isArray(resRaw) && resRaw.length) {
    for (const enc of resRaw) {
      const ridx = enc >> 3;
      const rbits = enc & 7;
      const rSer = RES_SERIES_LIST[ridx];
      if (!rSer) continue;
      resSeriesIds.push(rSer.id);
      const gBit = RES_GROUP_BITS[rSer.group] || 0;
      resGroupMask |= gBit;
      if (rSer.id === "som-video") resGroupMask |= RES_GROUP_BITS.som;
      if (rSer.id === "videogamedunkey") resGroupMask |= RES_GROUP_BITS.dunkey;
      if (rSer.group === "dev_talk" || rSer.group === "design_essay" || (rSer.group === "monograph_canon" && (rbits & 1))) {
        resGroupMask |= RES_GROUP_BITS.study;
      }
    }
  }
  return {
    id, title, subtitle, year, cov, icon,
    genres, taxSet, _rawTaxNums: isTaxNums ? taxOrGenresRaw : null, plats: plats ?? [], dev,
    wins: wins ?? 0, noms: noms ?? 0,
    vers: vList, ownVers, borrowedVers,
    deck, spct, scnt: scnt ?? null, mc, oc: ocStatic ?? null,
    vndb: vndb ?? null, vndb_v: null, thinky: thinky ? 1 : 0,
    isNonGame: NON_GAME_WID_SET.has(id),
    hasDesc: DESC_WID_SET.has(id),
    shard, st: st ?? null, stAll, msAll, nso,
    awMask: awMask ?? 0,
    awBrk: Array.isArray(awBrk) ? awBrk : null,
    seriesIds,
    seriesMasks,
    domCounts: domCounts ?? null,
    maxDomOrgs,
    hl: hlList,
    specMask: specMask ?? 0,
    specHl: specHl ?? null,
    poolMask: poolMask ?? 0,
    poolTags: pTags,
    resSeriesIds,
    resGroupMask,
    mpPacked, support: row[38] || 0,
    ptMain, ptMode, ptBucket, ptLow, ptSig,
    reachPacked, reachTier, reachScore, reachNh,
    acq: acq ?? null,
    acqMask: acqMask ?? 0,
    tier: "mainstream",
    _search: null,
    _searchParts: [title, subtitle, dev, ...stNotes, ...hlList, ...specHlVals, ...pTags, ...acqSearchBits, ...nsoSearchBits, ...legacyGenreSearch, ...(plats ?? [])],
  };
}

const STORE_MIN_LAUNCH_YEAR = {
  steam: 2003,
  gog: 2008,
  nintendo_eshop: 2017,
  epic: 2018,
};

// A multi-work release can have its own collection record (bit 8) or
// a specific base edition. Otherwise the first member is just a member.
function releasePrimaryId(workIds, prodFlags, editionId, hostIds) {
  if (!editionId && hostIds?.length > 1 && hostIds.includes(workIds[0])) return null;
  if ((prodFlags & 4) && !(prodFlags & 8) && !editionId) return null;
  return workIds[0] || null;
}

function releaseYear(kind, year, workYear) {
  return year ?? (kind === "demo" ? null : workYear ?? null);
}

function hydrateRelease(row, meta) {
  // [0:storeIdx, 1:extId, 2:kindIdx, 3:name, 4:secOrEd, 5:year, 6:saleCode, 7:ownCode, 8:shareIdx, 9:acqAt, 10:acqOrd, 11:systems, 12:workIds, 13:deckCode, 14:cov, 15:nonSteamUrl, 16:prodFlags, 17:mpPacked, 18:rtaxMask, 19:editionId, 20:addonHostIds]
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
  const primaryWork = WORK_BY_ID.get(releasePrimaryId(workIds, row[16], row[19], row[20])) || null;
  const allWorks = workIds.length
    ? (workIds.length === 1 ? (primaryWork ? [primaryWork] : []) : workIds.map(wid => WORK_BY_ID.get(wid)).filter(Boolean))
    : [];
  const rawDeck = row[13] === 2 ? "verified" : row[13] === 1 ? "playable" : null;
  const isStBundle = store === "steam" && String(extId ?? "").startsWith("b:");
  const url = store === "steam" && extId
    ? (isStBundle ? `https://store.steampowered.com/bundle/${String(extId).slice(2)}/` : `https://store.steampowered.com/app/${extId}/`)
    : (row[15] || null);
  const prodFlags = row[16] ?? 0;
  const mpPacked = row[17] ?? 0;
  const rtaxMask = row[18] ?? 0;
  const editionId = row[19] || null;
  const isSw2Rel = store === "nintendo_eshop" && (/^0400[0-9a-f]{12}$/i.test(String(extId ?? "")) || (systems || []).includes("Nintendo Switch 2"));
  const minRelStoreYr = isSw2Rel ? 2025 : (STORE_MIN_LAUNCH_YEAR[store] || 0);
  const safeRowYr = (row[5] != null && (!minRelStoreYr || Number(row[5]) >= minRelStoreYr)) ? Number(row[5]) : null;
  const safeWorkYr = (primaryWork?.year != null && (!minRelStoreYr || Number(primaryWork.year) >= minRelStoreYr)) ? Number(primaryWork.year) : null;

  const rel = {
    id: makeReleaseId(store, extId),
    store, extId, kind, prodFlags, mpPacked, rtaxMask, editionId, name, secName,
    addonHostIds: row[20],
    year: releaseYear(kind, safeRowYr, safeWorkYr),
    saleCode,
    ownSt, shareMode, acqAt, acqOrd,
    acqPrec: acqOrd != null && !acqAt ? "purchase_order" : (acqAt ? "day" : "unknown"),
    systems,
    workIds, primaryWork, allWorks,
    deck: store === "steam"
      ? (kind === "game" ? (rawDeck || primaryWork?.deck || null) : (kind !== "soundtrack" ? (rawDeck || null) : null))
      : null,
    spct: null,
    scnt: null,
    cov: row[14] || primaryWork?.cov || null,
    url,
    _search: null,
  };
  return applyLiveToRelease(rel);
}

/* ==================== ORTHOGONAL + INCLUDE/EXCLUDE PREDICATE ENGINE ==================== */

function firstSetVal(s) {
  if (!s || !s.size) return "";
  return s.values().next().value || "";
}

function matchesAwardVal(w, awVal, seriesScope = "") {
  const effMask = seriesScope ? (w.seriesMasks?.[seriesScope] ?? 0) : (w.awMask ?? 0);
  if (awVal === "any_award") return seriesScope ? effMask !== 0 : w.noms > 0;
  if (awVal === "winner") return seriesScope ? (effMask & 1) !== 0 : w.wins > 0;
  if (awVal === "finalist") return (effMask & 2) !== 0;
  if (awVal === "mention") return (effMask & 4) !== 0;
  if (awVal === "multi") return seriesScope ? (effMask & 16) !== 0 : w.wins >= 2;
  if (awVal === "prerelease") return (effMask & 8) !== 0;
  if (awVal === "none") return w.noms === 0;
  return true;
}

function matchesDomVal(w, domVal) {
  if (!domVal) return true;
  if (domVal === "cons:any") return (w.maxDomOrgs ?? 0) >= 2;
  if (domVal.startsWith("cons:")) {
    const di = DOM_INDEX[domVal.slice(5)];
    return di != null && (w.domCounts?.[di] ?? 0) >= 2;
  }
  if (domVal.startsWith("dom:")) {
    const di = DOM_INDEX[domVal.slice(4)];
    return di != null && (w.domCounts?.[di] ?? 0) >= 1;
  }
  if (domVal.startsWith("tag:")) {
    const ti = SPEC_TAG_INDEX[domVal.slice(4)];
    return ti != null && ((w.specMask ?? 0) & (1 << ti)) !== 0;
  }
  if (domVal.startsWith("pool:")) {
    const pk = domVal.slice(5);
    const pm = w.poolMask ?? 0;
    if (pk === "not_igf") return (pm & 1) === 0;
    if (pk === "curated_zero_award") return w.noms === 0 && (pm & ~7) !== 0;
    const reqBits = POOL_MASK_BITS[pk];
    return Boolean(reqBits && (pm & reqBits) !== 0);
  }
  return true;
}

function matchesQualVal(w, q) {
  if (q === "has_desc") return Boolean(w.hasDesc);
  if (q === "thinky") return Boolean(w.thinky);
  if (q === "steam_overwhelming") return (w.spct ?? 0) >= 95 && (w.scnt ?? 0) >= 500;
  if (q === "mc_90") return (w.mc ?? 0) >= 90;
  if (q === "mc_85") return (w.mc ?? 0) >= 85;
  if (q === "oc_90") return (w.oc ?? 0) >= 90;
  if (q === "oc_85") return (w.oc ?? 0) >= 85;
  if (q === "vndb_85") return (w.vndb ?? 0) >= 850;
  if (q === "vndb_80") return (w.vndb ?? 0) >= 800;
  if (q === "recognized_any") {
    return w.noms > 0
      || ((w.spct ?? 0) >= 95 && (w.scnt ?? 0) >= 500)
      || (w.mc ?? 0) >= 85
      || (w.oc ?? 0) >= 85
      || (w.vndb ?? 0) >= 800
      || Boolean(w.thinky);
  }
  return true;
}

function matchesResVal(w, rv) {
  if (!rv) return true;
  if (rv === "grp:any") return (w.resGroupMask ?? 0) !== 0;
  if (rv.startsWith("grp:")) {
    const bit = RES_GROUP_BITS[rv.slice(4)] || 0;
    return bit !== 0 && ((w.resGroupMask ?? 0) & bit) !== 0;
  }
  return Boolean(w.resSeriesIds?.includes(rv));
}

const VN_BUCKET_LABELS = {
  1: "2 小时以内",
  2: "约 2–10 小时",
  3: "约 10–30 小时",
  4: "约 30–50 小时",
  5: "50 小时以上",
};
const VN_BUCKET_SHORT = {
  1: "<2h",
  2: "2–10h",
  3: "10–30h",
  4: "30–50h",
  5: "50h+",
};

function fmtPlaytimeHours(h) {
  if (!(h > 0)) return "";
  if (h < 1) {
    const mins = Math.max(5, Math.round((h * 60) / 5) * 5);
    return `约 ${mins} 分钟`;
  }
  if (h < 20) {
    const r = Math.round(h * 2) / 2;
    return `${Number.isInteger(r) ? r : r.toFixed(1)} 小时`;
  }
  return `${Math.round(h)} 小时`;
}

function formatCardPlaytime(w, verbose = false) {
  if (!w || !w.ptMode) return "";
  if ((w.ptMode === 1 || w.ptMode === 2 || w.ptMode === 3) && w.ptMain > 0) {
    if (verbose) {
      return w.ptMain < 1 ? fmtPlaytimeHours(w.ptMain) : `约 ${fmtPlaytimeHours(w.ptMain)}`;
    }
    if (w.ptMain < 1) {
      const mins = Math.max(5, Math.round((w.ptMain * 60) / 5) * 5);
      return `约${mins}分`;
    }
    if (w.ptMain < 20) {
      const r = Math.round(w.ptMain * 2) / 2;
      return `${Number.isInteger(r) ? r : r.toFixed(1)}h`;
    }
    return `${Math.round(w.ptMain)}h`;
  }
  if (w.ptMode === 4 && w.ptBucket > 0) {
    return verbose ? (VN_BUCKET_LABELS[w.ptBucket] || "") : (VN_BUCKET_SHORT[w.ptBucket] || "");
  }
  if (w.ptMode === 5) {
    return verbose ? "无固定时长" : "";
  }
  return "";
}

function matchesDurVal(w, dv) {
  if (!dv) return true;
  if (!w || !w.ptMode) return false;
  if (dv === "open") return w.ptMode === 5;
  if ((w.ptMode === 1 || w.ptMode === 2 || w.ptMode === 3) && w.ptMain > 0) {
    if (dv === "short") return w.ptMain < 5;
    if (dv === "medium") return w.ptMain >= 5 && w.ptMain < 15;
    if (dv === "long") return w.ptMain >= 15 && w.ptMain < 40;
    if (dv === "xlong") return w.ptMain >= 40;
    return false;
  }
  if (w.ptMode === 4 && w.ptBucket > 0) {
    if (dv === "short") return w.ptBucket === 1;
    if (dv === "xlong") return w.ptBucket === 5;
    return false;
  }
  return false;
}

function workDurSortTuple(w, dir) {
  if (!w || !w.ptMode) return [3, 0, -getWorkRankScore(w)];
  if ((w.ptMode === 1 || w.ptMode === 2 || w.ptMode === 3) && w.ptMain > 0) {
    return [w.ptLow ? 1 : 0, dir * w.ptMain, -getWorkRankScore(w)];
  }
  if (w.ptMode === 4 && w.ptBucket > 0) {
    return [2, dir * w.ptBucket, -getWorkRankScore(w)];
  }
  return [3, 0, -getWorkRankScore(w)];
}

function pickReleasePlaytimeWork(rel, activeDurs = null, dir = 1) {
  if (!rel || rel.kind !== "game") return null;
  const works = Array.isArray(rel.allWorks) && rel.allWorks.length
    ? rel.allWorks
    : (rel.primaryWork ? [rel.primaryWork] : []);
  if (!works.length) return null;
  const durList = activeDurs && activeDurs.size ? [...activeDurs] : null;
  const cands = durList
    ? works.filter(w => durList.some(dv => matchesDurVal(w, dv)))
    : works;
  const pool = cands.length ? cands : works;
  if (rel.primaryWork && pool.includes(rel.primaryWork) && rel.primaryWork.ptMode > 0) {
    return rel.primaryWork;
  }
  let bestW = null;
  let bestT = null;
  for (const w of pool) {
    if (!w || !w.ptMode) continue;
    const t = workDurSortTuple(w, dir);
    if (!bestT || t[0] < bestT[0] || (t[0] === bestT[0] && (t[1] < bestT[1] || (t[1] === bestT[1] && t[2] < bestT[2])))) {
      bestT = t;
      bestW = w;
    }
  }
  return bestW || rel.primaryWork || null;
}

function renderWorkPlaytimeHtml(detail, summary) {
  const pt = detail?.pt || null;
  if (!pt) {
    if (summary?.ptMode === 5) {
      return {
        stripHtml: "",
        kvRowHtml: `<div style="grid-column: 1 / -1"><dt>游玩时长</dt><dd>无固定通关时长 <span class="pt-inline-note">（按单局或自由游玩计）</span></dd></div>`,
      };
    }
    return { stripHtml: "", kvRowHtml: "" };
  }
  if (pt.m === "open") {
    return {
      stripHtml: "",
      kvRowHtml: `<div style="grid-column: 1 / -1"><dt>游玩时长</dt><dd>无固定通关时长 <span class="pt-inline-note">（按单局或自由游玩计）</span></dd></div>`,
    };
  }
  if (pt.m === "vn_est") {
    const bText = VN_BUCKET_LABELS[pt.b] || "";
    if (!bText) return { stripHtml: "", kvRowHtml: "" };
    return {
      stripHtml: "",
      kvRowHtml: `<div style="grid-column: 1 / -1"><dt>游玩时长</dt><dd>${esc(bText)} <span class="pt-inline-note">（VNDB 估计范围，暂无通关投票）</span></dd></div>`,
    };
  }
  const cells = [];
  const isVndbVn = pt.m === "vn" && pt.s === "vndb";
  if (isVndbVn) {
    if (pt.t1 > 0) cells.push(["平均", fmtPlaytimeHours(pt.t1), true]);
    if (pt.tf > 0) cells.push(["快读", fmtPlaytimeHours(pt.tf), false]);
    if (pt.t2 > 0) cells.push(["正常阅读", fmtPlaytimeHours(pt.t2), false]);
    if (pt.t3 > 0) cells.push(["慢读", fmtPlaytimeHours(pt.t3), false]);
  } else if (pt.m === "loop") {
    if (pt.t1 > 0) cells.push(["首次通关", fmtPlaytimeHours(pt.t1), true]);
    if (pt.t2 > 0) cells.push(["深入游玩", fmtPlaytimeHours(pt.t2), !(pt.t1 > 0)]);
    if (pt.t3 > 0) cells.push(["全收集", fmtPlaytimeHours(pt.t3), false]);
  } else {
    if (pt.t1 > 0) cells.push(["主线", fmtPlaytimeHours(pt.t1), true]);
    if (pt.t2 > 0) cells.push(["主线 + 支线", fmtPlaytimeHours(pt.t2), !(pt.t1 > 0)]);
    if (pt.t3 > 0) cells.push(["全收集", fmtPlaytimeHours(pt.t3), false]);
  }
  if (!cells.length) return { stripHtml: "", kvRowHtml: "" };
  let srcNote = pt.s === "curated" ? "参考估算" : "玩家通关统计";
  if (pt.s === "vndb") {
    srcNote = pt.n ? `VNDB ${fmtNum(pt.n)} 人投票${pt.low ? " · 样本较少" : ""}` : "VNDB 玩家投票";
  } else if (pt.s === "hltb") {
    srcNote = "HowLongToBeat 统计";
  } else if (pt.s === "igdb") {
    srcNote = `${pt.n ? `IGDB ${fmtNum(pt.n)} 人统计` : "IGDB 玩家统计"}${pt.low ? " · 样本较少" : ""}`;
  }
  if (cells.length === 1) {
    const valStr = isVndbVn
      ? (cells[0][1].startsWith("约") ? cells[0][1] : `约 ${cells[0][1]}`)
      : `${cells[0][0]} ${cells[0][1]}`;
    return {
      stripHtml: "",
      kvRowHtml: `<div style="grid-column: 1 / -1"><dt>游玩时长</dt><dd><strong>${esc(valStr)}</strong> <span class="pt-inline-note">（${esc(srcNote)}）</span></dd></div>`,
    };
  }
  return {
    stripHtml: `<div class="playtime-strip" aria-label="游玩时长参考">
      <div class="playtime-strip-head">
        <span class="playtime-strip-title">游玩时长</span>
        <span class="playtime-strip-src">${esc(srcNote)}</span>
      </div>
      <div class="playtime-strip-grid">
        ${cells.map(([lbl, val, isPri]) => `<div class="playtime-cell${isPri ? " is-primary" : ""}"><span class="playtime-cell-lbl">${esc(lbl)}</span><strong class="playtime-cell-val">${esc(val)}</strong></div>`).join("")}
      </div>
    </div>`,
    kvRowHtml: "",
  };
}

function matchesReachVal(w, rv) {
  if (!w || !rv) return true;
  return REACH_KEY_BY_TIER[w.reachTier || 0] === rv;
}

function fmtReachCount(n) {
  const v = Math.max(0, Math.round(Number(n) || 0));
  if (v >= 10000) return fmtApproxScale(v, "").trim();
  return fmtNum(v);
}

function fmtApproxScale(n, unit) {
  const v = Math.max(0, Math.round(Number(n) || 0));
  if (v >= 100000000) {
    if (v < 1000000000) {
      const y10 = Math.floor((v + 5000000) / 10000000);
      const y = Math.floor(y10 / 10);
      const d = y10 % 10;
      return d === 0 ? `${fmtNum(y)} 亿${unit}` : `${fmtNum(y)}.${d} 亿${unit}`;
    }
    if (v >= 10000000000) {
      const bv = BigInt(v);
      const digits = bv.toString().length;
      const step = 10n ** BigInt(digits - 2);
      const rounded = ((bv + step / 2n) / step) * step;
      return `${fmtNum(Number(rounded / 100000000n))} 亿${unit}`;
    }
    const yi = Math.floor((v + 50000000) / 100000000);
    return `${fmtNum(yi)} 亿${unit}`;
  }
  if (v >= 10000000) {
    const w100 = Math.floor((v + 500000) / 1000000) * 100;
    if (w100 >= 10000) return `1 亿${unit}`;
    return `${fmtNum(w100)} 万${unit}`;
  }
  if (v >= 1000000) {
    const w10 = Math.floor((v + 50000) / 100000) * 10;
    return `${fmtNum(w10)} 万${unit}`;
  }
  if (v >= 100000) {
    const w = Math.floor((v + 5000) / 10000);
    return `${fmtNum(w)} 万${unit}`;
  }
  if (v >= 10000) {
    const k = Math.floor((v + 500) / 1000);
    const w = Math.floor(k / 10);
    const d = k % 10;
    return d === 0 ? `${fmtNum(w)} 万${unit}` : `${fmtNum(w)}.${d} 万${unit}`;
  }
  const h = Math.floor((v + 50) / 100) * 100;
  if (h >= 10000) return `1 万${unit}`;
  return `${fmtNum(h)} ${unit}`;
}

function renderWorkReachKvHtml(detail, summary) {
  if (detail?.kind && ["hardware", "soundtrack", "project"].includes(detail.kind)) return "";
  const rch = detail?.rch || null;
  const tier = rch?.t ?? summary?.reachTier ?? 0;
  if (!(tier >= 1 && tier <= 4)) {
    return `<div style="grid-column: 1 / -1"><dt>知名度</dt><dd style="color:#64748b">资料不足（现有公开记录暂不足以判断知名度）</dd></div>`;
  }
  const lbl = REACH_LABEL_BY_TIER[tier] || "";
  const facts = [];
  if ((rch?.w ?? 0) > 0) facts.push(`${fmtNum(rch.w)} 个语种的维基百科设有独立词条`);
  if ((rch?.gs ?? 0) >= 1000) {
    if (rch.gf) facts.push(`Steam 估算入库约 ${fmtApproxScale(rch.gs, "人")}`);
    else if (rch.pl) facts.push(`Steam 移植版估算销量约 ${fmtApproxScale(rch.gs, "份")}`);
    else facts.push(`Steam 估算销量约 ${fmtApproxScale(rch.gs, "份")}`);
  }
  if ((rch?.st ?? 0) > 0) {
    facts.push(rch.pl ? `Steam 移植版 ${fmtReachCount(rch.st)} 篇评测` : `Steam ${fmtReachCount(rch.st)} 篇评测`);
  }
  if ((rch?.vn ?? 0) > 0 && facts.length < 4) facts.push(`VNDB ${fmtReachCount(rch.vn)} 人投票`);
  if ((rch?.ig ?? 0) > 0 && facts.length < 4) facts.push(`IGDB ${fmtReachCount(rch.ig)} 人评分`);
  if ((rch?.aw ?? 0) > 0 && facts.length < 4) facts.push(`${fmtNum(rch.aw)} 家重要奖项提名或获奖`);
  if ((rch?.cn ?? 0) > 0 && facts.length < 4) facts.push(`${fmtNum(rch.cn)} 项书单、名人堂或专题收录`);
  const tail = facts.length ? ` <span style="color:#475569">（${esc(facts.slice(0, 4).join(" · "))}）</span>` : "";
  return `<div style="grid-column: 1 / -1"><dt>知名度</dt><dd><strong>${esc(lbl)}</strong>${tail}</dd></div>`;
}

function matchesSupport(bits, f) {
  const lang = v => Boolean(bits & ({ hans: 1, hant: 2, audio: 4, zh: 15 }[v] || 0));
  const drm = v => v === "free" ? Boolean(bits & 16)
    : v === "no_denuvo" ? !(bits & 32) : v === "offline" && !(bits & 128);
  return (!f.langs?.size || [...f.langs].some(lang)) && (!f.xlangs?.size || ![...f.xlangs].some(lang))
    && (!f.drms?.size || [...f.drms].every(drm)) && (!f.xdrms?.size || [...f.xdrms].every(v => !drm(v)));
}

function matchesSingleWorkPreds(w, f, skipYear = false) {
  if (!w || !matchesSupport(w.support, f)) return false;
  const serSet = f.seriesSet instanceof Set ? f.seriesSet : (f.series ? new Set([f.series]) : new Set());
  const xserSet = f.xseries instanceof Set ? f.xseries : new Set();
  const awSet = f.awards instanceof Set ? f.awards : (f.award ? new Set([f.award]) : new Set());
  const xawSet = f.xawards instanceof Set ? f.xawards : new Set();
  const domSet = f.doms instanceof Set ? f.doms : (f.dom ? new Set([f.dom]) : new Set());
  const xdomSet = f.xdoms instanceof Set ? f.xdoms : new Set();
  const qualSet = f.quals instanceof Set ? f.quals : new Set();
  const xqualSet = f.xquals instanceof Set ? f.xquals : new Set();
  const resSet = f.resSet instanceof Set ? f.resSet : (f.res ? new Set([f.res]) : new Set());
  const xresSet = f.xres instanceof Set ? f.xres : new Set();
  const genSet = f.genres instanceof Set ? f.genres : (f.genre ? new Set([f.genre]) : new Set());
  const xgenSet = f.xgenres instanceof Set ? f.xgenres : new Set();
  const gserSet = f.gseriesSet instanceof Set ? f.gseriesSet : new Set();
  const xgserSet = f.xgseries instanceof Set ? f.xgseries : new Set();
  const yrSet = skipYear ? new Set() : (f.years instanceof Set ? f.years : (f.year ? new Set([f.year]) : new Set()));
  const xyrSet = skipYear ? new Set() : (f.xyears instanceof Set ? f.xyears : new Set());
  const durSet = f.durs instanceof Set ? f.durs : (f.dur ? new Set([f.dur]) : new Set());
  const xdurSet = f.xdurs instanceof Set ? f.xdurs : new Set();
  const rchSet = f.reaches instanceof Set ? f.reaches : (f.reach ? new Set([f.reach]) : new Set());
  const xrchSet = f.xreaches instanceof Set ? f.xreaches : new Set();

  // 1. Series + Award (preserve exact joint series+award semantics when both positive sets are active!)
  if (serSet.size > 0) {
    const matchedSer = [...serSet].filter(s => w.seriesIds.includes(s));
    if (!matchedSer.length) return false;
    if (awSet.size > 0) {
      const okJoint = matchedSer.some(s => [...awSet].some(av => matchesAwardVal(w, av, s)));
      if (!okJoint) return false;
    }
  } else if (awSet.size > 0) {
    if (![...awSet].some(av => matchesAwardVal(w, av, ""))) return false;
  }
  for (const xs of xserSet) {
    if (w.seriesIds.includes(xs)) return false;
  }
  for (const xav of xawSet) {
    if (matchesAwardVal(w, xav, serSet.size === 1 ? firstSetVal(serSet) : "")) return false;
  }

  // 2. Award domain / specialty tag / pool
  if (domSet.size > 0 && ![...domSet].some(dv => matchesDomVal(w, dv))) return false;
  for (const xdv of xdomSet) {
    if (matchesDomVal(w, xdv)) return false;
  }

  // 3. Quality ratings (positive = AND across thresholds; negative = AND NOT)
  for (const q of qualSet) {
    if (!matchesQualVal(w, q)) return false;
  }
  for (const xq of xqualSet) {
    if (matchesQualVal(w, xq)) return false;
  }

  // 3b. Verified in-depth studies, canons & connoisseur picks (positive = OR; negative = AND NOT)
  if (resSet.size > 0 && ![...resSet].some(rv => matchesResVal(w, rv))) return false;
  for (const xrv of xresSet) {
    if (matchesResVal(w, xrv)) return false;
  }

  // 4. Canonical Taxon / Genre, Game Series & Year (strict intersection across selected tags + hierarchical parent closure via w.taxSet)
  if (genSet.size > 0 && ![...genSet].every(g => matchesWorkTaxon(w, g))) return false;
  for (const xg of xgenSet) {
    if (matchesWorkTaxon(w, xg)) return false;
  }
  if (gserSet.size > 0 && ![...gserSet].some(gs => workMatchesGameSeries(w.id, gs))) return false;
  for (const xgs of xgserSet) {
    if (workMatchesGameSeries(w.id, xgs)) return false;
  }
  if (yrSet.size > 0 && ![...yrSet].some(y => matchesYearFilter(w.year, y))) return false;
  for (const xy of xyrSet) {
    if (matchesYearFilter(w.year, xy)) return false;
  }
  if (durSet.size > 0 && ![...durSet].some(dv => matchesDurVal(w, dv))) return false;
  for (const xdv of xdurSet) {
    if (matchesDurVal(w, xdv)) return false;
  }
  if (rchSet.size > 0 && ![...rchSet].some(rv => matchesReachVal(w, rv))) return false;
  for (const xrv of xrchSet) {
    if (matchesReachVal(w, xrv)) return false;
  }
  return true;
}

function hasAnyNegWorkFilter(f) {
  return Boolean(
    f.xawards?.size || f.xseries?.size || f.xdoms?.size
    || f.xquals?.size || f.xres?.size || f.xgenres?.size || f.xgseries?.size || f.xdurs?.size || f.xreaches?.size
  );
}

function matchesNegWorkVeto(w, f) {
  if (!w) return false;
  const serScope = f.seriesSet?.size === 1 ? firstSetVal(f.seriesSet) : "";
  for (const xs of (f.xseries || [])) if (w.seriesIds.includes(xs)) return true;
  for (const xav of (f.xawards || [])) if (matchesAwardVal(w, xav, serScope)) return true;
  for (const xdv of (f.xdoms || [])) if (matchesDomVal(w, xdv)) return true;
  for (const xq of (f.xquals || [])) if (matchesQualVal(w, xq)) return true;
  for (const xrv of (f.xres || [])) if (matchesResVal(w, xrv)) return true;
  for (const xg of (f.xgenres || [])) if (matchesWorkTaxon(w, xg)) return true;
  for (const xgs of (f.xgseries || [])) if (workMatchesGameSeries(w.id, xgs)) return true;
  for (const xdur of (f.xdurs || [])) if (matchesDurVal(w, xdur)) return true;
  for (const xrch of (f.xreaches || [])) if (matchesReachVal(w, xrch)) return true;
  return false;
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

function matchesAvailVal(inf, avail) {
  if (!avail) return true;
  if (!inf) return false;
  const locSt = inf.localStatus ?? inf.status;
  if (avail === "live") return locSt === "live";
  if (avail === "locked") return locSt === "locked";
  if (avail === "any_live") return Boolean(inf.anyLive);
  if (avail === "only_here") return Boolean(inf.onlyHere);
  if (avail === "retail_only") return inf.status === "retail_only" || locSt === "retail_only";
  if (avail === "upcoming") return inf.status === "upcoming";
  if (avail === "delisted") return inf.status === "delisted";
  if (avail === "noprice") return locSt === "live" && inf.priceKind === "noprice";
  return true;
}

function matchesDealVal(inf, deal, allowRefMarket = false) {
  if (!deal) return true;
  if (!inf) return false;
  const effLive = allowRefMarket ? inf.status === "live" : (inf.localStatus ?? inf.status) === "live";
  if (!effLive) return false;
  if (deal === "low") {
    const low = inf.steamId && PRICE_LOWS?.steam?.[inf.steamId]?.[inf.reg]?.[0];
    return !inf.isCatalogFallback && inf.discPct > 0 && inf.finalVal > 0
      && Number.isFinite(low) && inf.finalVal <= low;
  }
  if (deal === "sale") return inf.discPct > 0;
  if (deal === "sale_50") return inf.discPct >= 50;
  if (deal === "sale_75") return inf.discPct >= 75;
  if (deal === "free") return inf.priceKind === "free";
  if (deal === "priced") return (inf.priceKind === "regular" || inf.priceKind === "sale") && (inf.finalVal ?? 0) > 0;
  return true;
}

function matchesSteamAvailAndDeal(inf, avail, deal) {
  return matchesAvailVal(inf, avail) && matchesDealVal(inf, deal, false);
}

function matchesAvailAndDealSets(inf, avails, xavails, deals, xdeals, allowRefMarket = false) {
  if (!inf) return false;
  if (avails?.size > 0 && ![...avails].some(a => matchesAvailVal(inf, a))) return false;
  for (const xa of (xavails || [])) {
    if (matchesAvailVal(inf, xa)) return false;
  }
  if (deals?.size > 0 && ![...deals].some(d => matchesDealVal(inf, d, allowRefMarket))) return false;
  for (const xd of (xdeals || [])) {
    if (matchesDealVal(inf, xd, allowRefMarket)) return false;
  }
  return true;
}

/**
 * Purchasing-grade store presence check for universal `−Store` exclusion (`xstores`):
 * - `hasObtainableSteam(w)` is true iff `w` is already owned on Steam OR has any deliverable Steam offer
 *   (`game` / `dlc` / `bundle`, excluding OST/demo/tool) that is live in >=1 global region or upcoming on Steam!
 *   Unowned games whose ONLY Steam record is globally delisted stay visible so users can still find Switch/GOG editions.
 */
function hasObtainableSteam(w) {
  if (!w) return false;
  if (w.ownVers?.some(v => v[0] === "steam")) return true;
  for (const sOff of (w.stAll ?? [])) {
    const [aid, baseSt, , , , prodCode] = sOff;
    if (prodCode === 2 || prodCode === 4) continue;
    const sKey = String(aid).trim().toLowerCase();
    const gSt = LIVE_GLOBAL_ST.get(sKey);
    if (gSt === 1 || gSt === 3 || gSt === 4 || LIVE_EXTRA_ANY_LIVE.has(sKey)) return true;
    const inf = getSteamRegionInfo(aid, "us", baseSt);
    if (inf) {
      if (inf.status === "delisted" && !inf.anyLive) continue;
      if (inf.anyLive || inf.status === "live" || inf.status === "upcoming") return true;
    } else if (baseSt !== 2) {
      return true;
    }
  }
  return false;
}

function hasObtainableStore(w, storeKey) {
  if (!w || !storeKey) return false;
  if (storeKey === "steam") return hasObtainableSteam(w);
  if (storeKey === "nintendo_nso") return Boolean(w.nso?.length || ((w.acqMask ?? 0) & 8192) !== 0);
  if (["nintendo_eshop", "gog", "epic", "playstation_store", "xbox_store", "ea_app"].includes(storeKey)) {
    if (w.ownVers?.some(v => v[0] === storeKey)) return true;
    if (w.msAll?.some(m => m[0] === storeKey && m[2] !== 2 && m[5] !== 2 && m[5] !== 4)) return true;
    const bit = ACQ_STORE_BITS[storeKey] || 0;
    return bit ? ((w.acqMask ?? 0) & bit) !== 0 : false;
  }
  const bit = ACQ_STORE_BITS[storeKey] || 0;
  return bit ? ((w.acqMask ?? 0) & bit) !== 0 : false;
}

function isSteamUnavailableInReg(w, reg = activeRegion) {
  if (!w) return false;
  if (w.ownVers?.some(v => v[0] === "steam")) return false;
  const deliv = (w.stAll ?? []).filter(s => s[5] !== 2 && s[5] !== 4);
  if (!deliv.length) return true;
  return deliv.every(s => {
    const inf = getSteamRegionInfo(s[0], reg, s[1]);
    return Boolean(inf && (inf.status === "locked" || inf.status === "delisted"));
  });
}

function hasNonSteamPlayableAlt(w, reg = activeRegion) {
  if (!w) return false;
  if (w.nso?.length > 0) return true;
  if (w.ownVers?.some(v => v[0] !== "steam" && v[9] !== "soundtrack")) return true;
  if (w.borrowedVers?.some(v => v[0] !== "steam" && v[9] !== "soundtrack")) return true;
  for (const mOff of (w.msAll ?? [])) {
    if (mOff[5] === 2 || mOff[5] === 4) continue;
    if (mOff[3]) return true;
    const inf = getMultiStoreOfferInfo(mOff[0], mOff[1], reg, mOff[2]);
    if (inf && (inf.status === "live" || inf.status === "retail_only")) return true;
  }
  const nonSteamChannelBits = 1 | 2 | 4 | 8 | 16 | 32 | 64 | 128 | 256 | 4096 | 8192 | 16384;
  const hasConcreteMsStores = new Set((w.msAll ?? []).map(m => m[0]));
  let effMask = (w.acqMask ?? 0) & nonSteamChannelBits;
  if (hasConcreteMsStores.has("nintendo_eshop")) effMask &= ~8;
  if (hasConcreteMsStores.has("gog")) effMask &= ~2;
  return effMask !== 0;
}

function matchingVersions(w, pred = {}) {
  const pool = pred.onlyBorrowed ? w.borrowedVers : w.ownVers;
  if (!pool.length) return [];
  return pool.filter(v => {
    const [store, systems, share, deck, acq, ord, prec, , , prodKind, vExtId, vMp] = v;
    if (pred.store && store !== pred.store) return false;
    if (pred.stores?.size && !pred.stores.has(store)) return false;
    if (pred.xstores?.size && pred.xstores.has(store)) return false;
    if (pred.extId && (!vExtId || vExtId !== String(pred.extId))) return false;
    if (pred.steamProdKind && store === "steam" && (prodKind || "game") !== pred.steamProdKind) return false;
    if (pred.mp && !matchesMpVal(vMp ?? 0, pred.mp)) return false;
    if ((pred.mps?.size || pred.xmps?.size) && !matchesMpSets(vMp ?? 0, pred.mps, pred.xmps)) return false;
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
    if (pred.systems?.size) {
      const okSys = [...pred.systems].some(sys => sys === "__deck" ? (deck === "verified" || deck === "playable") : systems.includes(sys));
      if (!okSys) return false;
    }
    if (pred.xsystems?.size) {
      const badSys = [...pred.xsystems].some(sys => sys === "__deck" ? (deck === "verified" || deck === "playable") : systems.includes(sys));
      if (badSys) return false;
    }
    if (pred.acqYear) {
      if (pred.acqYear === "dated" && !acq) return false;
      else if (pred.acqYear === "switch_order" && !(prec === "purchase_order" || (store === "nintendo_eshop" && ord != null))) return false;
      else if (pred.acqYear === "older" && (!acq || Number(acq.slice(0, 4)) > 2017)) return false;
      else if (!["dated", "switch_order", "older"].includes(pred.acqYear) && (!acq || !acq.startsWith(pred.acqYear))) return false;
    }
    return true;
  });
}

function msSysListFromMask(smask) {
  const out = [];
  for (const [sName, bit] of Object.entries(MS_SYS_BITS)) {
    if (smask & bit) out.push(sName);
  }
  return out;
}

function pickBestMsOfferFromList(msList, reg = activeRegion, sortMode = "prestige") {
  if (!msList?.length) return null;
  if (msList.length === 1) return msList[0];
  const scored = msList.map(mOff => {
    const inf = getMultiStoreOfferInfo(mOff[0], mOff[1], reg, mOff[2]);
    const cnyVal = approxCnyComparable(inf);
    const stPrio = inf?.status === "live"
      ? 0
      : inf?.status === "retail_only"
        ? 1
        : inf?.status === "unindexed"
          ? 2
          : inf?.status === "locked"
            ? 3
            : inf?.status === "upcoming"
              ? 4
              : 5;
    const storePrio = mOff[0] === "nintendo_eshop" ? 0 : mOff[0] === "gog" ? 1 : 2;
    let edPrio = 2;
    if (mOff[0] === "nintendo_eshop") {
      const metaBits = mOff[6] ?? 0;
      const lcode = metaBits & 7;
      const mmask = (metaBits >> 3) & 7;
      if (["cn", "hk", "tw"].includes(reg)) {
        edPrio = lcode === 1 ? ((mmask & 1) ? 0 : 1) : (lcode === 0 ? 2 : 3);
      } else if (reg === "jp") {
        edPrio = (mmask & 2) ? 0 : 2;
      } else {
        edPrio = (mmask & 4) ? 0 : (lcode === 3 ? 1 : 2);
      }
    }
    const baseFirst = (mOff[5] === 0 ? 0 : 1);
    return { mOff, inf, cnyVal, stPrio, storePrio, edPrio, baseFirst };
  });
  scored.sort((a, b) => {
    if (sortMode === "disc_desc") {
      const da = a.inf?.status === "live" ? (a.inf.discPct ?? 0) : 0;
      const db = b.inf?.status === "live" ? (b.inf.discPct ?? 0) : 0;
      if (db !== da) return db - da;
    } else if (sortMode === "price_asc" || sortMode === "price_desc") {
      const dir = sortMode === "price_asc" ? 1 : -1;
      const hasA = a.cnyVal !== null ? 0 : 1;
      const hasB = b.cnyVal !== null ? 0 : 1;
      if (hasA !== hasB) return hasA - hasB;
      if (a.cnyVal !== b.cnyVal) return dir * ((a.cnyVal ?? 0) - (b.cnyVal ?? 0));
    }
    return a.stPrio - b.stPrio
      || a.storePrio - b.storePrio
      || a.edPrio - b.edPrio
      || (a.cnyVal !== null ? 0 : 1) - (b.cnyVal !== null ? 0 : 1)
      || a.baseFirst - b.baseFirst;
  });
  return scored[0].mOff;
}

/**
 * Evaluate existential + universal Release predicates across ALL Steam & Multi-Store offers of Work w in `reg`.
 * Enforces strict single-offer joint satisfaction: `(store, prod, avail, deal, own, system)` MUST hold on THE SAME concrete offer!
 */
function matchWorkReleases(w, f, reg = activeRegion) {
  const stores = f.stores instanceof Set ? f.stores : (f.store ? new Set([f.store]) : new Set());
  const xstores = f.xstores instanceof Set ? new Set(f.xstores) : new Set();
  if (stores.has("no_steam")) {
    stores.delete("no_steam");
    xstores.add("steam");
  }
  const prods = f.prods instanceof Set ? f.prods : (f.prod ? new Set([f.prod]) : new Set());
  const xprods = f.xprods instanceof Set ? f.xprods : new Set();
  const avails = f.avails instanceof Set ? f.avails : (f.avail ? new Set([f.avail]) : new Set());
  const xavails = f.xavails instanceof Set ? f.xavails : new Set();
  const deals = f.deals instanceof Set ? f.deals : (f.deal ? new Set([f.deal]) : new Set());
  const xdeals = f.xdeals instanceof Set ? f.xdeals : new Set();
  const owns = f.owns instanceof Set ? f.owns : (f.own ? new Set([f.own]) : new Set());
  const xowns = f.xowns instanceof Set ? f.xowns : new Set();
  const systems = f.systems instanceof Set ? f.systems : (f.system ? new Set([f.system]) : new Set());
  const xsystems = f.xsystems instanceof Set ? f.xsystems : new Set();
  const mps = f.mps instanceof Set ? f.mps : (f.mp ? new Set([f.mp]) : new Set());
  const xmps = f.xmps instanceof Set ? f.xmps : new Set();

  // 1. Universal Negative Store Vetoes (`−Steam`, `−Switch`, `−GOG`, etc.)
  for (const xs of xstores) {
    if (hasObtainableStore(w, xs)) {
      return { ok: false, vers: [], steamOff: null, msOff: null };
    }
  }

  // 2. Universal Negative System Vetoes
  if (xsystems.size > 0) {
    for (const xsys of xsystems) {
      if (xsys === "__deck" && (w.deck === "verified" || w.deck === "playable")) {
        return { ok: false, vers: [], steamOff: null, msOff: null };
      }
      if (xsys !== "__deck" && w.plats.includes(xsys)) {
        return { ok: false, vers: [], steamOff: null, msOff: null };
      }
    }
  }

  // 3. Work-level Ownership & Negative Ownership Check (for pure ownership browsing without concrete offer predicates, AND global xown veto)
  const personalStoreKeys = ["steam", "nintendo_eshop", "playstation_store", "gog", "epic", "ea_app", "xbox_store", "itch", "ubisoft_store"];
  const scopedPersonalStores = new Set([...stores].filter(s => personalStoreKeys.includes(s)));
  const scopeOwnToStores = stores.size > 0;
  const scopedOwnFilterSet = scopeOwnToStores ? stores : null;
  const allowSwitchRefDeal = !SWITCH_NATIVE_REGS.has(reg) && stores.size === 1 && stores.has("nintendo_eshop");

  const checkWorkOwnExclusions = () => {
    for (const xo of xowns) {
      if (xo === "owned") {
        const ov = matchingVersions(w, { stores: scopedOwnFilterSet, systems });
        if (ov.length > 0) return false;
      } else if (xo === "unowned") {
        const ov = matchingVersions(w, { stores: scopedOwnFilterSet, systems });
        if (ov.length === 0) return false;
      } else if (xo === "borrowed") {
        const bv = matchingVersions(w, { stores: scopedOwnFilterSet, onlyBorrowed: true, systems });
        if (bv.length > 0) return false;
      } else if (["share_any", "steam_family", "switch_card", "gog_drm_free"].includes(xo)) {
        if (matchingVersions(w, { stores: scopedOwnFilterSet, share: xo }).length > 0) return false;
      }
    }
    return true;
  };
  if (!checkWorkOwnExclusions()) return { ok: false, vers: [], steamOff: null, msOff: null };

  const reqUnowned = owns.has("unowned") && owns.size === 1;
  let matchedOwnVers = w.ownVers;
  if (owns.size > 0) {
    const ownMatchedUnion = [];
    let anyOwnBranchOk = false;
    for (const om of owns) {
      if (om === "unowned") {
        const ov = matchingVersions(w, { stores: scopedOwnFilterSet, systems });
        if (ov.length === 0) anyOwnBranchOk = true;
      } else if (om === "borrowed") {
        const bv = matchingVersions(w, { stores: scopedOwnFilterSet, onlyBorrowed: true, systems, mps, xmps });
        if (bv.length > 0) {
          anyOwnBranchOk = true;
          for (const v of bv) if (!ownMatchedUnion.includes(v)) ownMatchedUnion.push(v);
        }
      } else {
        const sp = ["share_any", "steam_family", "switch_card", "gog_drm_free"].includes(om) ? om : "";
        const ov = matchingVersions(w, {
          stores: scopedOwnFilterSet,
          shareable: sp === "share_any",
          share: sp,
          systems,
          mps,
          xmps,
        });
        if (ov.length > 0) {
          anyOwnBranchOk = true;
          for (const v of ov) if (!ownMatchedUnion.includes(v)) ownMatchedUnion.push(v);
        }
      }
    }
    if (!anyOwnBranchOk) return { ok: false, vers: [], steamOff: null, msOff: null };
    matchedOwnVers = reqUnowned ? [] : ownMatchedUnion;
  } else if (scopeOwnToStores || mps.size || xmps.size) {
    matchedOwnVers = matchingVersions(w, { stores: scopedOwnFilterSet, systems, mps, xmps });
  }

  // 4. Evaluate Concrete Offer Predicates Jointly on EACH Individual Offer (`w.stAll`, `w.msAll`)
  const needSteamAltPred = avails.has("steam_unavail_alt") || xavails.has("steam_unavail_alt");
  const isSteamUnavailHere = needSteamAltPred ? isSteamUnavailableInReg(w, reg) : false;
  const workIsAltPlayable = isSteamUnavailHere && hasNonSteamPlayableAlt(w, reg);
  if (xavails.has("steam_unavail_alt") && workIsAltPlayable) {
    return { ok: false, vers: [], steamOff: null, msOff: null };
  }
  const onlyAltAvail = avails.size === 1 && avails.has("steam_unavail_alt");
  if (onlyAltAvail && !workIsAltPlayable) {
    return { ok: false, vers: [], steamOff: null, msOff: null };
  }
  const effXAvails = xavails.has("steam_unavail_alt") ? new Set([...xavails].filter(a => a !== "steam_unavail_alt")) : xavails;

  const hasOfferPreds = Boolean(
    stores.size || prods.size || xprods.size || avails.size || effXAvails.size || deals.size || xdeals.size || systems.size || mps.size || xmps.size
  );
  if (!hasOfferPreds) {
    const defaultSteam = !xstores.has("steam") ? pickBestSteamOfferFromList(w.stAll, reg, f.sort) : null;
    const defaultMs = !defaultSteam ? pickBestMsOfferFromList(w.msAll, reg, f.sort) : null;
    return { ok: true, vers: matchedOwnVers, steamOff: defaultSteam, msOff: defaultMs, scopedOffer: false };
  }

  const checkProdCode = (prodCode, viaRole) => {
    const matchP = p => (p === "dlc" ? prodCode === 1 : p === "game" ? prodCode === 0 : p === "comp" ? (viaRole === 1 || prodCode === 3) : true);
    if (prods.size > 0 && ![...prods].some(matchP)) return false;
    for (const xp of xprods) if (matchP(xp)) return false;
    return true;
  };

  // Per-offer ownership check so `Switch + 已拥有 + 打折` (It Takes Two) requires THE SAME offer to be owned AND discounted!
  const checkSingleOfferOwn = (storeKey, extStr, isOwnedFlag) => {
    if (owns.size === 0 && xowns.size === 0) return true;
    const exactOwnVers = matchingVersions(w, { store: storeKey, extId: extStr });
    const exactBorrowVers = matchingVersions(w, { store: storeKey, extId: extStr, onlyBorrowed: true });
    const isExactOwned = Boolean(isOwnedFlag || exactOwnVers.length > 0);
    const matchOneOwn = om => {
      if (om === "owned") return isExactOwned;
      if (om === "unowned") return !isExactOwned && matchingVersions(w, { store: storeKey }).length === 0;
      if (om === "borrowed") return exactBorrowVers.length > 0;
      if (["share_any", "steam_family", "switch_card", "gog_drm_free"].includes(om)) {
        return isExactOwned && matchingVersions(w, { store: storeKey, extId: extStr, shareable: om === "share_any", share: om }).length > 0;
      }
      return true;
    };
    if (owns.size > 0 && ![...owns].some(matchOneOwn)) return false;
    for (const xo of xowns) {
      if (matchOneOwn(xo)) return false;
    }
    return true;
  };

  const checkWorkOfferAvailAndDeal = (inf, isAltOffer, allowRef) => {
    if (!inf && !(avails.size === 1 && avails.has("steam_unavail_alt") && isAltOffer && deals.size === 0 && xdeals.size === 0 && effXAvails.size === 0)) {
      return false;
    }
    if (avails.size > 0 && ![...avails].some(a => a === "steam_unavail_alt" ? isAltOffer : matchesAvailVal(inf, a))) {
      return false;
    }
    for (const xa of effXAvails) {
      if (matchesAvailVal(inf, xa)) return false;
    }
    if (deals.size > 0 && ![...deals].some(d => matchesDealVal(inf, d, allowRef))) return false;
    for (const xd of xdeals) {
      if (matchesDealVal(inf, xd, allowRef)) return false;
    }
    return true;
  };

  // Universal negation (`¬∃ = ∀¬`) for positive-capability exclusions (`xavail=live|any_live|upcoming`, `xdeal=*`):
  // e.g. excluding `live` on Switch in HK must veto Breath of the Wild even if a secondary JP-only bundle is absent in HK!
  const univNegAvails = [...effXAvails].filter(a => ["live", "any_live", "upcoming", "only_here", "retail_only"].includes(a));
  const univNegDeals = [...xdeals];
  const univNegMps = [...xmps];
  if (univNegAvails.length > 0 || univNegDeals.length > 0 || univNegMps.length > 0) {
    const hasOwnScope = owns.size > 0 || xowns.size > 0;
    if (!onlyAltAvail && !xstores.has("steam") && (stores.size === 0 || stores.has("steam"))) {
      for (const sOff of (w.stAll ?? [])) {
        if (sOff[5] === 2 || sOff[5] === 4) continue;
        if (hasOwnScope && !checkSingleOfferOwn("steam", String(sOff[0]), Boolean(sOff[6] || LIVE_OWNED_MAP.has(Number(sOff[0]))))) continue;
        const inf = getSteamRegionInfo(sOff[0], reg, sOff[1]);
        if (
          univNegAvails.some(xa => matchesAvailVal(inf, xa))
          || univNegDeals.some(xd => matchesDealVal(inf, xd, false))
          || univNegMps.some(xmp => matchesMpVal(sOff[7] ?? 0, xmp))
        ) {
          return { ok: false, vers: [], steamOff: null, msOff: null };
        }
      }
    }
    for (const mOff of (w.msAll ?? [])) {
      const [mStore, mExt, mBaseSt, mIsOwned, , mProdCode] = mOff;
      if (mProdCode === 2 || mProdCode === 4) continue;
      if (xstores.has(mStore) || (stores.size > 0 && !stores.has(mStore))) continue;
      if (hasOwnScope && !checkSingleOfferOwn(mStore, String(mExt), Boolean(mIsOwned))) continue;
      const inf = getMultiStoreOfferInfo(mStore, mExt, reg, mBaseSt);
      const allowRef = allowSwitchRefDeal && mStore === "nintendo_eshop";
      if (
        univNegAvails.some(xa => matchesAvailVal(inf, xa))
        || univNegDeals.some(xd => matchesDealVal(inf, xd, allowRef))
        || univNegMps.some(xmp => matchesMpVal(mOff[7] ?? 0, xmp))
      ) {
        return { ok: false, vers: [], steamOff: null, msOff: null };
      }
    }
  }

  const matchedSteamOffers = [];
  if (!onlyAltAvail && !xstores.has("steam") && (stores.size === 0 || stores.has("steam"))) {
    for (const sOff of (w.stAll ?? [])) {
      const [aid, baseSt, viaRole, , stSys, prodCode, sIsOwned] = sOff;
      const isOwnSt = Boolean(sIsOwned || LIVE_OWNED_MAP.has(Number(aid)));
      if (!checkSingleOfferOwn("steam", String(aid), isOwnSt)) continue;
      if (!checkProdCode(prodCode ?? 0, viaRole ?? 0)) continue;
      if ((mps.size || xmps.size) && !matchesMpSets(sOff[7] ?? 0, mps, xmps)) continue;
      const inf = getSteamRegionInfo(aid, reg, baseSt);
      if ((avails.size || effXAvails.size || deals.size || xdeals.size) && !checkWorkOfferAvailAndDeal(inf, false, false)) continue;
      if (systems.size > 0) {
        const dk = inf?.deck || w.deck;
        const sList = stSys ?? ["Windows"];
        const okS = [...systems].some(sys => sys === "__deck" ? (dk === "verified" || dk === "playable") : sList.includes(sys));
        if (!okS) continue;
      }
      matchedSteamOffers.push(sOff);
    }
  }

  const matchedMsOffers = [];
  const concreteMsStoresPresent = new Set();
  for (const mOff of (w.msAll ?? [])) {
    const [mStore, mExt, mBaseSt, mIsOwned, mSysMask, mProdCode] = mOff;
    concreteMsStoresPresent.add(mStore);
    if (xstores.has(mStore)) continue;
    if (stores.size > 0 && !stores.has(mStore)) continue;
    const isOwnMs = Boolean(
      mIsOwned
      || matchingVersions(w, { store: mStore, extId: String(mExt) }).length > 0
      || matchingVersions(w, { store: mStore, extId: String(mExt), onlyBorrowed: true }).length > 0
    );
    if (!checkSingleOfferOwn(mStore, String(mExt), Boolean(mIsOwned))) continue;
    if (!checkProdCode(mProdCode === 3 ? 3 : mProdCode, mProdCode === 3 ? 1 : 0)) continue;
    if ((mps.size || xmps.size) && !matchesMpSets(mOff[7] ?? 0, mps, xmps)) continue;
    const inf = getMultiStoreOfferInfo(mStore, mExt, reg, mBaseSt);
    const isPlayableAltMs = isSteamUnavailHere && mProdCode !== 2 && mProdCode !== 4 && Boolean((inf && (inf.status === "live" || inf.status === "retail_only")) || isOwnMs);
    const allowRef = allowSwitchRefDeal && mStore === "nintendo_eshop";
    if ((avails.size || effXAvails.size || deals.size || xdeals.size) && !checkWorkOfferAvailAndDeal(inf, isPlayableAltMs, allowRef)) continue;
    if (systems.size > 0) {
      const mSysList = msSysListFromMask(mSysMask);
      const okS = [...systems].some(sys => sys === "__deck" ? false : mSysList.includes(sys));
      if (!okS) continue;
    }
    matchedMsOffers.push(mOff);
  }

  // Channel-only fallback is strictly prohibited whenever ANY price/availability/packaging predicate (+ or -) is active
  // (except `avail=steam_unavail_alt` checking NSO / non-msAll owned / playable channels),
  // AND never rescues a store (`nintendo_eshop` / `gog`) whose concrete `w.msAll` offers already failed!
  const nonAltAvails = new Set([...avails].filter(a => a !== "steam_unavail_alt"));
  const anyStrictOfferPricePred = Boolean(
    (avails.size > 0 && !avails.has("steam_unavail_alt")) || effXAvails.size || deals.size || xdeals.size || prods.size || xprods.size
  );
  let matchedChannelOnly = false;
  if (!anyStrictOfferPricePred) {
    const channelSysCaps = {
      nintendo_eshop: ["Nintendo Switch", "Nintendo Switch 2"],
      nintendo_nso: w.nso?.length && w.nso.every(n => n[0] === 3) ? ["Nintendo Switch 2"] : ["Nintendo Switch", "Nintendo Switch 2"],
      playstation_store: ["PlayStation 4", "PlayStation 5", "PlayStation Vita", "PlayStation 3"],
      xbox_store: ["Xbox One", "Xbox Series X|S", "Xbox 360"],
      gog: ["Windows", "macOS", "Linux"],
      epic: ["Windows", "macOS"],
      ea_app: ["Windows", "macOS"],
      itch: ["Windows", "macOS", "Linux", "网页浏览器"],
      ubisoft_store: ["Windows"],
      mobile: ["iOS", "Android"],
    };
    const channelSatisfiesOwn = ch => {
      if (owns.size === 0 && xowns.size === 0) return true;
      const chOwnVers = matchingVersions(w, { store: ch, systems });
      const chBorrowVers = matchingVersions(w, { store: ch, onlyBorrowed: true, systems });
      const matchChO = om => {
        if (om === "owned") return chOwnVers.length > 0;
        if (om === "unowned") return chOwnVers.length === 0;
        if (om === "borrowed") return chBorrowVers.length > 0;
        if (["share_any", "steam_family", "switch_card", "gog_drm_free"].includes(om)) {
          return matchingVersions(w, { store: ch, shareable: om === "share_any", share: om, systems }).length > 0;
        }
        return true;
      };
      if (owns.size > 0 && ![...owns].some(matchChO)) return false;
      for (const xo of xowns) if (matchChO(xo)) return false;
      return true;
    };
    const channelSatisfiesMp = ch => {
      if (!mps.size && !xmps.size) return true;
      if (ch === "nintendo_nso") {
        return (w.nso ?? []).some(n => matchesMpSets(n[4] ?? 0, mps, xmps));
      }
      // Never borrow another platform's work-wide mpPacked for concrete-catalog stores with zero offers on that store
      if (ch === "nintendo_eshop" || ch === "gog" || ch === "steam") {
        return false;
      }
      return matchesMpSets(w.mpPacked ?? 0, mps, xmps);
    };
    if (stores.size === 0) {
      if (avails.has("steam_unavail_alt") && isSteamUnavailHere) {
        if (!matchedMsOffers.length) {
          const playableChKeys = ["nintendo_nso", "itch", "ubisoft_store", "gog", "epic", "nintendo_eshop", "playstation_store", "xbox_store", "web_free", "mobile", "vn_store", "ea_app"]
            .filter(k => !xstores.has(k));
          for (const ch of playableChKeys) {
            const hasNonMsOwn = matchingVersions(w, { store: ch, systems, mps, xmps }).some(v => v[9] !== "soundtrack")
              || matchingVersions(w, { store: ch, onlyBorrowed: true, systems, mps, xmps }).some(v => v[9] !== "soundtrack");
            if (concreteMsStoresPresent.has(ch) && !hasNonMsOwn) continue;
            if (!hasNonMsOwn && !hasObtainableStore(w, ch)) continue;
            if (!channelSatisfiesOwn(ch)) continue;
            if (!hasNonMsOwn && !channelSatisfiesMp(ch)) continue;
            const cap = channelSysCaps[ch];
            const okSys = systems.size === 0 || [...systems].some(sys => sys === "__deck" ? false : (!cap || cap.includes(sys)) && (w.plats.includes(sys) || (ch === "nintendo_nso" && cap.includes(sys))));
            if (okSys) { matchedChannelOnly = true; break; }
          }
        }
      } else if (!nonAltAvails.size && !w.stAll?.length && !w.msAll?.length) {
        const okSys = systems.size === 0 || [...systems].some(sys => sys === "__deck" ? false : w.plats.includes(sys));
        const okMp = (!mps.size && !xmps.size)
          || matchesMpSets(w.mpPacked ?? 0, mps, xmps)
          || (w.nso ?? []).some(n => matchesMpSets(n[4] ?? 0, mps, xmps));
        if (okSys && okMp) matchedChannelOnly = true;
      } else if (!nonAltAvails.size && !matchedSteamOffers.length && !matchedMsOffers.length && w.nso?.length && !xstores.has("nintendo_nso") && (mps.size || xmps.size)) {
        const okSys = systems.size === 0 || [...systems].some(sys => sys === "Nintendo Switch" || sys === "Nintendo Switch 2");
        if (okSys && channelSatisfiesOwn("nintendo_nso") && channelSatisfiesMp("nintendo_nso")) {
          matchedChannelOnly = true;
        }
      }
    } else if (!avails.has("steam_unavail_alt") || isSteamUnavailHere) {
      const checkableChannels = [...stores].filter(s => s !== "steam" && ACQ_STORE_BITS[s] && !concreteMsStoresPresent.has(s));
      for (const ch of checkableChannels) {
        if (!hasObtainableStore(w, ch)) continue;
        if (!channelSatisfiesOwn(ch)) continue;
        if (!channelSatisfiesMp(ch)) continue;
        const cap = channelSysCaps[ch];
        const okSys = systems.size === 0 || [...systems].some(sys => {
          if (sys === "__deck") return false;
          if (cap && !cap.includes(sys)) return false;
          return w.plats.includes(sys) || (ch === "nintendo_nso" && cap.includes(sys));
        });
        if (okSys) {
          matchedChannelOnly = true;
          break;
        }
      }
      if (!matchedSteamOffers.length && !matchedMsOffers.length && !matchedChannelOnly && !reqUnowned) {
        const nonMsPersonal = new Set([...scopedPersonalStores].filter(s => s !== "steam" && !concreteMsStoresPresent.has(s)));
        if (nonMsPersonal.size > 0 && matchingVersions(w, { stores: nonMsPersonal, systems, mps, xmps }).some(v => !avails.has("steam_unavail_alt") || v[9] !== "soundtrack")) {
          matchedChannelOnly = true;
        }
      }
    }
  }

  if (!matchedSteamOffers.length && !matchedMsOffers.length && !matchedChannelOnly) {
    return { ok: false, vers: [], steamOff: null, msOff: null };
  }

  const bestSteam = matchedSteamOffers.length
    ? pickBestSteamOfferFromList(matchedSteamOffers, reg, f.sort)
    : (matchedChannelOnly && !onlyAltAvail && !xstores.has("steam") && !anyStrictOfferPricePred && !matchedMsOffers.length
      ? pickBestSteamOfferFromList(w.stAll, reg, f.sort)
      : null);
  const bestMs = matchedMsOffers.length
    ? pickBestMsOfferFromList(matchedMsOffers, reg, f.sort)
    : (matchedChannelOnly && !bestSteam && !anyStrictOfferPricePred && !onlyAltAvail
      ? pickBestMsOfferFromList(w.msAll, reg, f.sort)
      : null);

  return {
    ok: true,
    vers: matchedOwnVers,
    steamOff: bestSteam,
    msOff: bestMs,
    scopedOffer: !matchedChannelOnly || onlyAltAvail,
  };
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

const VALID_RKINDS = ["game", "dlc_substantive", "dlc", "soundtrack", "bundle", "dlc_minor", "demo", "other"];

function splitCsvSet(rawStr) {
  return new Set((rawStr || "").split(",").map(s => s.trim()).filter(Boolean));
}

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
  const parsedXRk = expandRkindParam(params.get("xrkind") ?? "");
  const rawYr = params.get("year") || (params.get("decade") ? `decade:${params.get("decade")}` : "");
  const rawOwn = params.get("own") || params.get("ownership") || "";
  const rawSys = params.get("system") || params.get("platform") || (params.get("mac") === "1" ? "macOS" : "");

  const f = {
    q: params.get("q") ?? "",
    sort: params.get("sort") || "prestige",
    incVn: params.get("vn") === "1" || params.get("scope") === "all",

    rkinds: parsedRk.rkinds,
    xrkinds: parsedXRk.rkinds,
    awards: splitCsvSet(params.get("award")),
    xawards: splitCsvSet(params.get("xaward")),
    seriesSet: splitCsvSet(params.get("series")),
    xseries: splitCsvSet(params.get("xseries")),
    gseriesSet: splitCsvSet(params.get("gseries")),
    xgseries: splitCsvSet(params.get("xgseries")),
    doms: splitCsvSet(params.get("dom")),
    xdoms: splitCsvSet(params.get("xdom")),
    quals: splitCsvSet(params.get("qual")),
    xquals: splitCsvSet(params.get("xqual")),
    resSet: splitCsvSet(params.get("res")),
    xres: splitCsvSet(params.get("xres")),
    genres: new Set([...splitCsvSet(params.get("tag")), ...splitCsvSet(params.get("genre"))].map(resolveTaxonFilterKey).filter(Boolean)),
    xgenres: new Set([...splitCsvSet(params.get("xtag")), ...splitCsvSet(params.get("xgenre"))].map(resolveTaxonFilterKey).filter(Boolean)),
    years: splitCsvSet(rawYr),
    xyears: splitCsvSet(params.get("xyear")),
    durs: splitCsvSet(params.get("dur")),
    xdurs: splitCsvSet(params.get("xdur")),
    reaches: splitCsvSet(params.get("reach")),
    xreaches: splitCsvSet(params.get("xreach")),

    stores: splitCsvSet(params.get("store")),
    xstores: splitCsvSet(params.get("xstore")),
    prods: splitCsvSet(params.get("prod") || parsedRk.impliedProd),
    xprods: splitCsvSet(params.get("xprod")),
    avails: splitCsvSet(params.get("avail")),
    xavails: splitCsvSet(params.get("xavail")),
    langs: splitCsvSet(params.get("lang")),
    xlangs: splitCsvSet(params.get("xlang")),
    drms: splitCsvSet(params.get("drm")),
    xdrms: splitCsvSet(params.get("xdrm")),
    deals: splitCsvSet(params.get("deal")),
    xdeals: splitCsvSet(params.get("xdeal")),
    owns: splitCsvSet(rawOwn),
    xowns: splitCsvSet(params.get("xown")),
    mps: splitCsvSet(params.get("mp")),
    xmps: splitCsvSet(params.get("xmp")),
    systems: splitCsvSet(rawSys),
    xsystems: splitCsvSet(params.get("xsystem")),
  };

  // Seamless backward compatibility with legacy `?kind=...`, `?honor=...`, `?store=steam_...`, `?store=no_steam`, `?owned=1` URLs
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

  if (!f.owns.size) {
    if (params.get("shareable") === "1") f.owns.add("share_any");
    else if (params.get("owned") === "1") f.owns.add("owned");
  }

  const legacyHonor = params.get("honor") || (params.get("awarded") === "1" ? "any_award" : "");
  if (legacyHonor) {
    if (["any_award", "winner", "finalist", "mention", "multi", "none"].includes(legacyHonor)) {
      f.awards.add(legacyHonor);
    } else {
      f.quals.add(legacyHonor);
    }
  }

  for (const rawStore of [...f.stores]) {
    if (rawStore === "no_steam") {
      f.stores.delete(rawStore);
      f.xstores.add("steam");
    } else if (rawStore === "switch_no_steam") {
      f.stores.delete(rawStore);
      f.stores.add("nintendo_eshop");
      f.xstores.add("steam");
    } else if (rawStore === "gog_no_steam") {
      f.stores.delete(rawStore);
      f.stores.add("gog");
      f.xstores.add("steam");
    } else if (rawStore === "steam_unavail_alt") {
      f.stores.delete(rawStore);
      f.avails.add("steam_unavail_alt");
    } else if (rawStore === "steam_any") {
      f.stores.delete(rawStore);
      f.stores.add("steam");
    } else if (rawStore.startsWith("steam_") && rawStore !== "steam_lineage") {
      f.stores.delete(rawStore);
      f.stores.add("steam");
      if (rawStore === "steam_live") f.avails.add("any_live");
      else if (rawStore === "steam_cn") f.avails.add("live");
      else if (rawStore === "steam_cn_locked") f.avails.add("locked");
      else if (rawStore === "steam_upcoming") f.avails.add("upcoming");
      else if (rawStore === "steam_delisted") f.avails.add("delisted");
      else if (rawStore === "steam_dlc_type") f.prods.add("dlc");
      else if (rawStore === "steam_game_type") f.prods.add("game");
      else if (rawStore === "steam_comp") f.prods.add("comp");
      else if (rawStore === "steam_sale") f.deals.add("sale");
      else if (rawStore === "steam_sale_50") f.deals.add("sale_50");
      else if (rawStore === "steam_sale_75") f.deals.add("sale_75");
      else if (rawStore === "steam_free") f.deals.add("free");
    }
  }

  if (mode !== "works") {
    for (const set of [f.langs, f.xlangs, f.drms, f.xdrms]) set.clear();
    f.deals.delete("low");
    f.xdeals.delete("low");
  }
  // Ensure disjoint positive vs negative within each facet (negative wins if both supplied)
  for (const [pos, neg] of [
    [f.rkinds, f.xrkinds], [f.awards, f.xawards], [f.seriesSet, f.xseries], [f.gseriesSet, f.xgseries], [f.doms, f.xdoms],
    [f.quals, f.xquals], [f.resSet, f.xres], [f.genres, f.xgenres], [f.years, f.xyears], [f.durs, f.xdurs], [f.reaches, f.xreaches], [f.stores, f.xstores],
    [f.langs, f.xlangs], [f.drms, f.xdrms], [f.prods, f.xprods], [f.avails, f.xavails], [f.deals, f.xdeals], [f.owns, f.xowns], [f.mps, f.xmps], [f.systems, f.xsystems],
  ]) {
    for (const x of neg) pos.delete(x);
  }

  // Convenience single-value mirrors for display helpers
  syncSingleFacetMirrors(f);
  return { mode, f };
}

function syncSingleFacetMirrors(f) {
  f.award = firstSetVal(f.awards);
  f.series = firstSetVal(f.seriesSet);
  f.dom = firstSetVal(f.doms);
  f.res = firstSetVal(f.resSet);
  f.genre = firstSetVal(f.genres);
  f.year = firstSetVal(f.years);
  f.dur = firstSetVal(f.durs);
  f.reach = firstSetVal(f.reaches);
  f.store = firstSetVal(f.stores);
  f.prod = firstSetVal(f.prods);
  f.avail = firstSetVal(f.avails);
  f.deal = firstSetVal(f.deals);
  f.own = firstSetVal(f.owns);
  f.mp = firstSetVal(f.mps);
  f.system = firstSetVal(f.systems);
  return f;
}

function facetsToParams(f, mode) {
  syncSingleFacetMirrors(f);
  const p = new URLSearchParams();
  if (activeRegion !== "cn") p.set("reg", activeRegion);
  if (f.q.trim()) p.set("q", f.q.trim());
  if (mode === "releases") {
    if (f.rkinds.size) p.set("rkind", [...f.rkinds].join(","));
    if (f.xrkinds.size) p.set("xrkind", [...f.xrkinds].join(","));
  }
  const emitPair = (pKey, nKey, pos, neg) => {
    if (pos?.size) p.set(pKey, [...pos].join(","));
    if (neg?.size) p.set(nKey, [...neg].join(","));
  };
  emitPair("award", "xaward", f.awards, f.xawards);
  emitPair("series", "xseries", f.seriesSet, f.xseries);
  emitPair("gseries", "xgseries", f.gseriesSet, f.xgseries);
  emitPair("dom", "xdom", f.doms, f.xdoms);
  emitPair("qual", "xqual", f.quals, f.xquals);
  emitPair("res", "xres", f.resSet, f.xres);
  emitPair("tag", "xtag", f.genres, f.xgenres);
  emitPair("year", "xyear", f.years, f.xyears);
  emitPair("dur", "xdur", f.durs, f.xdurs);
  emitPair("reach", "xreach", f.reaches, f.xreaches);
  if (mode === "works" && f.incVn) p.set("vn", "1");
  emitPair("store", "xstore", f.stores, f.xstores);
  emitPair("prod", "xprod", f.prods, f.xprods);
  emitPair("avail", "xavail", f.avails, f.xavails);
  emitPair("lang", "xlang", f.langs, f.xlangs);
  emitPair("drm", "xdrm", f.drms, f.xdrms);
  emitPair("deal", "xdeal", f.deals, f.xdeals);
  emitPair("own", "xown", f.owns, f.xowns);
  emitPair("mp", "xmp", f.mps, f.xmps);
  emitPair("system", "xsystem", f.systems, f.xsystems);
  if (f.sort && f.sort !== "prestige") p.set("sort", f.sort);
  return p;
}

/* ==================== CLEAN STORE & PRICE PILL RENDERING ==================== */

const PAL_SWITCH_MKTS = {
  gb: { cc: "GB", lang: "en" },
  eu: { cc: "DE", lang: "de" },
  au: { cc: "AU", lang: "en" },
  nz: { cc: "NZ", lang: "en" },
  pl: { cc: "PL", lang: "pl" },
  no: { cc: "NO", lang: "no" },
  se: { cc: "SE", lang: "sv" },
  dk: { cc: "DK", lang: "da" },
  cz: { cc: "CZ", lang: "cs" },
  hu: { cc: "HU", lang: "hu" },
  ch: { cc: "CH", lang: "de" },
  za: { cc: "ZA", lang: "en" },
  il: { cc: "IL", lang: "en" },
};
const AMERICAS_SWITCH_CC = { us: "US", ca: "CA", mx: "MX", br: "BR", ar: "AR", cl: "CL", co: "CO", pe: "PE" };

function nintendoEcUrl(cc, language, nsuid) {
  const section = String(nsuid).startsWith("7005") ? "aocs" : String(nsuid).startsWith("7007") ? "bundles" : "titles";
  return `https://ec.nintendo.com/${cc}/${language}/${section}/${nsuid}`;
}

function defaultMultiStoreUrl(store, extId, inf = null) {
  const k = String(extId ?? "").trim();
  if (!k) return null;
  if (store === "nintendo_eshop") {
    const pReg = inf?.priceReg || activeRegion;
    const ns = inf?.nsuids || {};
    const regNs = ns[pReg] || (pReg === "tw" ? ns.hk : null);
    const isHexTid = k.length === 16 && /^[0-9a-f]+$/i.test(k);
    if (pReg === "jp" && ns.jp) return `https://store-jp.nintendo.com/item/software/D${ns.jp}`;
    if (pReg === "tw" && (ns.tw || ns.hk)) return nintendoEcUrl("TW", "zh", ns.tw || ns.hk);
    if (pReg === "hk" && ns.hk) return nintendoEcUrl("HK", "zh", ns.hk);
    if (pReg === "kr" && ns.kr) return `https://store.nintendo.co.kr/${ns.kr}`;
    if (AMERICAS_SWITCH_CC[pReg] && (regNs || ns.us) && /^700\d{11}$/.test(String(regNs || ns.us))) {
      return `https://www.nintendo.com/us/pos-redirect/${regNs || ns.us}/?c=${AMERICAS_SWITCH_CC[pReg]}&l=en`;
    }
    if (PAL_SWITCH_MKTS[pReg]) {
      const { cc, lang } = PAL_SWITCH_MKTS[pReg];
      const palNs = regNs || ns.eu;
      if ((pReg === "au" || pReg === "nz") && palNs && /^700\d{11}$/.test(String(palNs))) {
        return nintendoEcUrl(cc, "en", palNs);
      }
      if (isHexTid) return `https://ec.nintendo.com/apps/${k.toLowerCase()}/${cc}`;
      if (palNs && /^700\d{11}$/.test(String(palNs))) {
        return nintendoEcUrl(cc, lang, palNs);
      }
    }
    if (isHexTid) {
      const cc = pReg === "jp" ? "JP"
        : pReg === "tw" ? "TW"
        : pReg === "kr" ? "KR"
        : AMERICAS_SWITCH_CC[pReg] ? AMERICAS_SWITCH_CC[pReg]
        : PAL_SWITCH_MKTS[pReg] ? PAL_SWITCH_MKTS[pReg].cc
        : "HK";
      return `https://ec.nintendo.com/apps/${k.toLowerCase()}/${cc}`;
    }
    const isRegConfirmedNonLive = (cr) => {
      const r = getFreshLiveMsRec("nintendo_eshop", k, cr);
      return Boolean(r && r.st !== -1 && r.st !== 1 && r.st !== "live");
    };
    if (ns.hk && !isRegConfirmedNonLive("hk")) return nintendoEcUrl("HK", "zh", ns.hk);
    if (ns.tw && !isRegConfirmedNonLive("tw")) return nintendoEcUrl("TW", "zh", ns.tw);
    if (ns.jp && !isRegConfirmedNonLive("jp")) return `https://store-jp.nintendo.com/item/software/D${ns.jp}`;
    if (ns.us && /^700\d{11}$/.test(String(ns.us)) && !isRegConfirmedNonLive("us")) return `https://www.nintendo.com/us/pos-redirect/${ns.us}/?c=US&l=en`;
    if (ns.eu && /^700\d{11}$/.test(String(ns.eu)) && !isRegConfirmedNonLive("eu")) return nintendoEcUrl("GB", "en", ns.eu);
    if (ns.hk) return nintendoEcUrl("HK", "zh", ns.hk);
    if (ns.tw) return nintendoEcUrl("TW", "zh", ns.tw);
    if (ns.jp) return `https://store-jp.nintendo.com/item/software/D${ns.jp}`;
    if (ns.us && /^700\d{11}$/.test(String(ns.us))) return `https://www.nintendo.com/us/pos-redirect/${ns.us}/?c=US&l=en`;
    if (/^700\d{11}$/.test(k)) {
      const spK = MULTISTORE_PRICES?.switch?.[k];
      if (spK?.[12] && !spK?.[10] && !spK?.[11]) return `https://www.nintendo.com/us/pos-redirect/${k}/?c=US&l=en`;
      if (pReg === "jp") return `https://store-jp.nintendo.com/item/software/D${k}`;
      if (pReg === "tw") return nintendoEcUrl("TW", "zh", k);
      return nintendoEcUrl("HK", "zh", k);
    }
    return null;
  }
  if (store === "gog") {
    return "https://www.gog.com/";
  }
  return null;
}

function formatNsoPillText(nsoEntry, compact = false) {
  if (!Array.isArray(nsoEntry)) return "";
  const [svcCode, consoleLbl, scopeCode] = nsoEntry;
  const scopeTag = scopeCode === 1 ? "（欧美服）" : scopeCode === 2 ? "（日服）" : "";
  const tierPart = svcCode === 3
    ? (compact ? "Switch 2 · NSO 扩充包" : "Switch 2 · NSO + 扩充包")
    : svcCode === 2
      ? (compact ? "Switch · NSO 扩充包" : "Switch · NSO + 扩充包")
      : "Switch · NSO 会员库";
  return `${tierPart}${consoleLbl ? ` · ${consoleLbl}` : ""}${scopeTag}`;
}

function renderNsoOfferPill(w, compact = false) {
  if (!w?.nso?.length) return "";
  const primary = w.nso[0];
  const [, , scopeCode, nsoUrl] = primary;
  const label = formatNsoPillText(primary, compact) + (w.nso.length > 1 ? ` +${w.nso.length - 1}` : "");
  const tipLines = w.nso.map(n => formatNsoPillText(n, false));
  const tip = `收录于 Nintendo Switch Online 经典主机游戏库：${tipLines.join(" / ")}${scopeCode === 1 ? "（欧美服会员库收录）" : scopeCode === 2 ? "（日服会员库收录）" : ""}`;
  return nsoUrl
    ? `<a class="badge badge-nso" href="${esc(nsoUrl)}" target="_blank" rel="noopener noreferrer" title="${esc(tip)}">${esc(label)} ↗</a>`
    : `<span class="badge badge-nso" title="${esc(tip)}">${esc(label)}</span>`;
}

function renderMultiStoreOfferPill(store, extId, baseStCode = 1, { url = null, prodCode = 0, compact = false, isOwned = false, forcePrice = false } = {}) {
  const stShort = STORE_CHIP_LABELS[store] || CATALOG?.stores?.[store] || store;
  const inf = getMultiStoreOfferInfo(store, extId, activeRegion, baseStCode);
  const pReg = inf?.priceReg || activeRegion;
  const swK = String(extId ?? "").trim();
  const nsInf = inf?.nsuids || {};
  const hasMatchedSwitchRegUrl = store === "nintendo_eshop" && Boolean(
    (swK.length === 16 && /^[0-9a-f]+$/i.test(swK))
    || (pReg === "jp" && nsInf.jp)
    || (pReg === "tw" && (nsInf.tw || nsInf.hk))
    || (pReg === "hk" && nsInf.hk)
    || (pReg === "kr" && nsInf.kr)
    || (AMERICAS_SWITCH_CC[pReg] && (nsInf[pReg] || nsInf.us))
    || (PAL_SWITCH_MKTS[pReg] && (nsInf[pReg] || nsInf.eu))
  );
  const href = hasMatchedSwitchRegUrl
    ? (defaultMultiStoreUrl(store, extId, inf) || url)
    : (url || defaultMultiStoreUrl(store, extId, inf));
  const prodTag = prodCode === 3 ? "合集" : prodCode === 1 ? "DLC" : "";
  const mktTag = inf?.mktNote ? ` · ${inf.mktNote}` : "";
  const regMeta = REGION_META[pReg] || REGION_META.cn;

  const wrapLink = (cls, innerHtml, tip) => href
    ? `<a class="badge ${cls}" href="${esc(href)}" target="_blank" rel="noopener noreferrer" title="${esc(tip)}">${innerHtml} ↗</a>`
    : `<span class="badge ${cls}" title="${esc(tip)}">${innerHtml}</span>`;

  if (isOwned && compact && !forcePrice) {
    return wrapLink("badge-console-ext", esc(stShort), `打开 ${stShort} 商店页`);
  }
  if (inf?.status === "retail_only") {
    return wrapLink("badge-retail", esc(`${stShort} · 实体版或套装`), `${stShort} 发行实体卡带、外设套装或合集同捆，数字商店无单独标价`);
  }
  if (inf?.status === "delisted") {
    return wrapLink("badge-delisted", esc(`${stShort} 已下架`), `${stShort} 已停售下架`);
  }
  if (inf?.status === "upcoming") {
    return wrapLink("badge-upcoming", esc(`${stShort} 未发售`), `${stShort} 即将发售`);
  }
  if (inf?.status === "locked") {
    return wrapLink("badge-cn-locked", esc(`${stShort} 当前区不可购买`), `${stShort} 当前所选地区暂不提供购买`);
  }
  if (inf?.priceKind === "sale" && inf.discPct > 0) {
    const finalStr = inf.fmtOverride || fmtRegPrice(pReg, inf.finalVal);
    const origStr = inf.fmtOrigOverride || fmtRegPrice(pReg, inf.origVal, false);
    const catPrefix = inf.isCatalogFallback ? "目录价 " : "";
    const head = `${stShort}${mktTag}${prodTag ? ` · ${prodTag}` : ""}`;
    const tip = `${head}（${regMeta.name}${inf.isCatalogFallback ? " · 目录参考价，实时查询未返回" : ""}）-${inf.discPct}%：现价 ${finalStr}${origStr ? `，原价 ${origStr}` : ""}`;
    if (compact) {
      return wrapLink("badge-steam-sale", `<span class="sale-chip">-${inf.discPct}%</span><span>${esc(head)} ${esc(catPrefix + finalStr)}</span>`, tip);
    }
    return wrapLink("badge-steam-sale", `<span class="sale-chip">-${inf.discPct}%</span><span>${esc(head)}</span>${origStr ? ` <del class="orig-price">${esc(origStr)}</del>` : ""} <strong>${esc(catPrefix + finalStr)}</strong>`, tip);
  }

  let tail = "";
  const catTag = inf?.isCatalogFallback ? "目录价 " : "";
  if (inf?.priceKind === "free") tail = ` · ${catTag}免费`;
  else if (inf?.priceKind === "regular") tail = ` · ${catTag}${inf.fmtOverride || fmtRegPrice(pReg, inf.finalVal)}`;

  const cls = store === "gog" || store === "nintendo_eshop" ? "badge-console-ext" : "badge-subtle";
  let label = `${stShort}${mktTag}${prodTag ? ` · ${prodTag}` : ""}${tail}`;
  if (label.length > 28) label = label.slice(0, 27) + "…";
  const tip = `${stShort}${inf?.mktNote ? `（${inf.mktNote}）` : ""}${tail}${inf?.isCatalogFallback ? "（目录参考价，实时查询未返回）" : ""}`;
  return wrapLink(cls, esc(label), tip);
}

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
  const pReg = inf?.priceReg || activeRegion;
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
    const otherStr = otherUnlockedSummary(aid, activeRegion, baseStCode);
    const lbl = `Steam 当前区不可购买${prodTag ? ` · ${prodTag}` : ""}`;
    const tip = `${regMeta.name}暂不提供购买${otherStr ? ` · 其他地区：${otherStr}` : ""} · AppID: ${aid}`;
    return `<a class="badge badge-cn-locked" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(tip)}">${esc(lbl)} ↗</a>`;
  }

  // Live in activeRegion!
  if (inf?.priceKind === "sale" && inf.discPct > 0) {
    const finalStr = fmtRegPrice(pReg, inf.finalVal);
    const origStr = fmtRegPrice(pReg, inf.origVal, false);
    const endStr = fmtSaleEnd(inf.endTs);
    const snapPrefix = inf.isCatalogFallback ? "快照价 " : "";
    const prefix = prodTag || (inf.onlyHere ? `仅${regMeta.name}` : "Steam");
    const tip = [
      `Steam（${regMeta.name}${inf.isCatalogFallback ? " · 快照参考价，实时查询未返回" : ""}）-${inf.discPct}%：现价 ${finalStr}${origStr ? `，原价 ${origStr}` : ""}`,
      endStr ? `优惠至 ${endStr}` : "",
      inf.onlyHere ? `仅${regMeta.name}有售` : "",
      noteLabel ? `商品名：${noteLabel}` : "",
      `AppID: ${aid}`,
    ].filter(Boolean).join(" · ");
    if (compact) {
      return `<a class="badge badge-steam-sale" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(tip)}"><span class="sale-chip">-${inf.discPct}%</span><span>${esc(prefix)} ${esc(snapPrefix + finalStr)}</span> ↗</a>`;
    }
    return `<a class="badge badge-steam-sale" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(tip)}"><span class="sale-chip">-${inf.discPct}%</span><span>${esc(prefix)}</span>${origStr ? ` <del class="orig-price">${esc(origStr)}</del>` : ""} <strong>${esc(snapPrefix + finalStr)}</strong> ↗</a>`;
  }

  let priceTail = "";
  const snapTag = inf?.isCatalogFallback ? "快照价 " : "";
  if (inf?.priceKind === "free") priceTail = ` · ${snapTag}免费`;
  else if (inf?.priceKind === "regular") priceTail = ` · ${snapTag}${fmtRegPrice(pReg, inf.finalVal)}`;
  else if (inf?.priceKind === "noprice") priceTail = " · 无单独售价";

  const cls = isMusicProd ? "badge-music" : isDlcProd ? "badge-dlc" : "badge-steam-link";
  let label = `Steam${prodTag ? ` · ${prodTag}` : ""}${priceTail || (inf?.priceKind === "unknown" ? "" : " 在售")}`;
  if (ownsSteam && isDlcProd && !forcePrice && !priceTail) {
    label = "Steam · DLC";
  }
  const tip = [
    `Steam（${regMeta.name}）`,
    inf?.isCatalogFallback ? "快照参考价，实时查询未返回" : "",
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
  nso: "badge-nso",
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
  const nsoPill = w?.nso?.length ? renderNsoOfferPill(w, compact) : "";
  if (!w?.acq) return nsoPill;
  const [code, rawLbl, url, lin] = w.acq;
  const cls = ACQ_CODE_CLASSES[code] || "badge-subtle";
  let lbl = rawLbl || "其他平台";
  if (compact && lbl.length > 20) lbl = lbl.slice(0, 19) + "…";
  const hideFallbackOnCard = compact && (code === "abandon" || code === "retro") && Boolean(nsoPill || !url);
  const tip = url
    ? `前往 ${rawLbl}`
    : `${rawLbl}`;
  const mainPill = (code === "nso" && nsoPill)
    ? nsoPill
    : hideFallbackOnCard
      ? ""
      : url
        ? `<a class="badge ${cls}" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(tip)}">${esc(lbl)} ↗</a>`
        : `<span class="badge ${cls}" title="${esc(tip)}">${esc(lbl)}</span>`;
  const parts = [nsoPill && mainPill !== nsoPill ? nsoPill : "", mainPill].filter(Boolean);
  if (!lin) return parts.join(" ");
  const [relWid, relAid, relCode, relTitle, relStCode] = lin;
  const isUp = relStCode === 3;
  const relTag = relCode === 1
    ? (isUp ? "重制版待发售" : "重制版在 Steam")
    : relCode === 5
      ? (isUp ? "加强版待发售" : "加强版在 Steam")
      : relCode === 4
        ? (isUp ? "正式版待发售" : "正式版在 Steam")
        : (isUp ? "续作待发售" : "续作在 Steam");
  const relNoun = relCode === 1 ? "重制版" : relCode === 5 ? "加强版" : relCode === 4 ? "正式版" : "续作";
  const linTip = isUp
    ? `本作未在 Steam 发行，${relNoun}《${relTitle || ""}》（AppID: ${relAid}）已在 Steam 开放商店页（即将发售）`
    : `本作未在 Steam 发行，${relNoun}《${relTitle || ""}》（AppID: ${relAid}）已在 Steam 上架`;
  const linPill = `<a class="badge badge-lineage" href="#work?id=${encodeURIComponent(relWid)}" title="${esc(linTip)}">${esc(relTag)} →</a>`;
  return [...parts, linPill].filter(Boolean).join(" ");
}

function extraChannelBadgesHtml(w, baseHtml = "", renderedStores = new Set()) {
  const posStores = ACTIVE_FACETS?.stores;
  if (!posStores?.size || !w) return "";
  const parts = [];
  for (const st of posStores) {
    if (renderedStores.has(st)) continue;
    const bit = ACQ_STORE_BITS[st] || 0;
    if (!bit || st === "steam_lineage" || st === "retro_archival") continue;
    if (!hasObtainableStore(w, st)) continue;
    if (st === "nintendo_nso" && w.nso?.length) {
      if (!baseHtml.includes("badge-nso")) parts.push(renderNsoOfferPill(w, true));
      continue;
    }
    if ((st === "itch" || st === "vn_store") && baseHtml.includes("badge-itch")) continue;
    if (st === "web_free" && baseHtml.includes("badge-web-free")) continue;
    const chCls = (st === "itch" || st === "vn_store")
      ? "badge-itch"
      : st === "web_free"
        ? "badge-web-free"
        : st === "nintendo_nso"
          ? "badge-nso"
          : "badge-console-ext";
    const chTag = STORE_CHIP_LABELS[st] || st;
    if (baseHtml.includes(chTag)) continue;
    parts.push(`<span class="badge ${chCls}">${esc(chTag)}</span>`);
  }
  return parts.join(" ");
}

function bestNonSteamSubstitutePill(w, compact = false, showOwnedPrice = false, explicitMsOffer = null) {
  if (!w) return { pill: "", storeKey: "" };
  const sortMode = ACTIVE_FACETS?.sort || "prestige";
  const liveMs = (w.msAll ?? []).filter(m => {
    if (m[5] === 2 || m[5] === 4) return false;
    const inf = getMultiStoreOfferInfo(m[0], m[1], activeRegion, m[2]);
    return inf && (inf.status === "live" || inf.status === "retail_only");
  });
  const mOff = (explicitMsOffer && ["live", "retail_only"].includes(getMultiStoreOfferInfo(explicitMsOffer[0], explicitMsOffer[1], activeRegion, explicitMsOffer[2])?.status))
    ? explicitMsOffer
    : pickBestMsOfferFromList(liveMs, activeRegion, sortMode);
  if (mOff) {
    const ownsMs = Boolean(mOff[3]) || w.ownVers.some(v => v[0] === mOff[0]);
    const msUrl = (w.acq?.[0] === "switch" && mOff[0] === "nintendo_eshop") || (w.acq?.[0] === "gog" && mOff[0] === "gog") ? w.acq[2] : null;
    return {
      pill: renderMultiStoreOfferPill(mOff[0], mOff[1], mOff[2], {
        url: msUrl,
        prodCode: mOff[5],
        compact,
        isOwned: ownsMs,
        forcePrice: showOwnedPrice || true,
      }),
      storeKey: mOff[0],
    };
  }
  if (w.nso?.length) {
    return { pill: renderNsoOfferPill(w, compact), storeKey: "nintendo_nso" };
  }
  if (w.acq && ["itch", "vn_dl", "web", "free_dl", "gog", "epic", "switch", "psn", "xbox", "mobile"].includes(w.acq[0])) {
    const [code, rawLbl, url] = w.acq;
    const cls = ACQ_CODE_CLASSES[code] || "badge-console-ext";
    const lbl = compact && rawLbl && rawLbl.length > 18 ? rawLbl.slice(0, 17) + "…" : (rawLbl || "其他平台");
    const pill = url
      ? `<a class="badge ${cls}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(lbl)} ↗</a>`
      : `<span class="badge ${cls}">${esc(lbl)}</span>`;
    return { pill, storeKey: code };
  }
  return { pill: "", storeKey: "" };
}

function workAcquisitionHtml(w, compact = false, showOwnedPrice = false, explicitOffer = null, explicitMsOffer = null) {
  if (!w) return "";
  const steamExcluded = Boolean(ACTIVE_FACETS?.xstores?.has("steam"));
  const reqSteamAlt = Boolean(ACTIVE_FACETS?.avails?.has("steam_unavail_alt"));
  const posStores = ACTIVE_FACETS?.stores;
  const sortMode = ACTIVE_FACETS?.sort || "prestige";
  const wantsNso = Boolean(posStores?.has("nintendo_nso") && w.nso?.length);
  const wantsMsStore = Boolean(posStores?.size && [...posStores].some(s => ["nintendo_eshop", "gog", "epic", "playstation_store", "xbox_store", "ea_app"].includes(s)));
  const matchedMsOnly = Boolean(explicitMsOffer && !explicitOffer && !reqSteamAlt);
  let preferMsBySort = false;
  if (explicitMsOffer && explicitOffer && (sortMode === "disc_desc" || sortMode === "price_asc" || sortMode === "price_desc")) {
    const sInf = getSteamRegionInfo(explicitOffer[0], activeRegion, explicitOffer[1]);
    const mInf = getMultiStoreOfferInfo(explicitMsOffer[0], explicitMsOffer[1], activeRegion, explicitMsOffer[2]);
    if (sortMode === "disc_desc") {
      preferMsBySort = ((mInf?.localStatus ?? mInf?.status) === "live" ? (mInf?.discPct ?? 0) : 0) > (sInf?.status === "live" ? (sInf?.discPct ?? 0) : 0);
    } else {
      const sc = approxCnyComparable(sInf), mc = approxCnyComparable(mInf);
      if (mc !== null && sc !== null) preferMsBySort = sortMode === "price_asc" ? mc < sc : mc > sc;
      else if (mc !== null && sc === null) preferMsBySort = true;
    }
  }
  const prefersDirectFreeOrItch = !wantsMsStore && !wantsNso && !matchedMsOnly && !preferMsBySort && ["itch", "vn_dl", "web", "free_dl"].includes(w.acq?.[0] || "");

  if (wantsNso && !wantsMsStore && (steamExcluded || !w.stAll?.length)) {
    const nsoHtml = renderNsoOfferPill(w, compact);
    const extraCh = extraChannelBadgesHtml(w, nsoHtml, new Set(["nintendo_nso"]));
    return [nsoHtml, extraCh].filter(Boolean).join(" ");
  }

  // When a multi-store offer matched the active filter (e.g. GOG discount while Steam is full price), or Switch/GOG is filtered, or Steam is excluded/absent, show the multi-store price pill!
  if ((wantsMsStore || matchedMsOnly || preferMsBySort || ((steamExcluded || !w.stAll?.length) && !prefersDirectFreeOrItch)) && (explicitMsOffer || w.msAll?.length)) {
    const msPosStores = posStores?.size ? new Set([...posStores].filter(s => s !== "nintendo_nso")) : null;
    const candMs = msPosStores?.size ? w.msAll.filter(m => msPosStores.has(m[0])) : w.msAll;
    const mOff = (explicitMsOffer && (!msPosStores?.size || msPosStores.has(explicitMsOffer[0])))
      ? explicitMsOffer
      : pickBestMsOfferFromList(candMs, activeRegion, sortMode);
    if (mOff) {
      const ownsMs = Boolean(mOff[3]) || w.ownVers.some(v => v[0] === mOff[0]);
      const msUrl = (w.acq?.[0] === "switch" && mOff[0] === "nintendo_eshop") || (w.acq?.[0] === "gog" && mOff[0] === "gog") ? w.acq[2] : null;
      const msPill = renderMultiStoreOfferPill(mOff[0], mOff[1], mOff[2], {
        url: msUrl,
        prodCode: mOff[5],
        compact,
        isOwned: ownsMs,
        forcePrice: showOwnedPrice || wantsMsStore || matchedMsOnly || preferMsBySort || reqSteamAlt,
      });
      const renderedSet = new Set([mOff[0]]);
      const nsoExtra = (wantsNso || (!compact && w.nso?.length)) ? renderNsoOfferPill(w, compact) : "";
      if (nsoExtra) renderedSet.add("nintendo_nso");
      const extraCh = extraChannelBadgesHtml(w, `${msPill} ${nsoExtra}`, renderedSet);
      const msBase = [msPill, nsoExtra, extraCh].filter(Boolean).join(" ");
      const lin = w.acq?.[3];
      if (!w.stAll?.length && lin) {
        const [relWid, relAid, relCode, relTitle, relStCode] = lin;
        const isUp = relStCode === 3;
        const relTag = relCode === 1 ? (isUp ? "重制版待发售" : "重制版在 Steam") : relCode === 5 ? (isUp ? "加强版待发售" : "加强版在 Steam") : relCode === 4 ? (isUp ? "正式版待发售" : "正式版在 Steam") : (isUp ? "续作待发售" : "续作在 Steam");
        const linPill = `<a class="badge badge-lineage" href="#work?id=${encodeURIComponent(relWid)}" title="《${esc(relTitle || "")}》（AppID: ${relAid}）">${esc(relTag)} →</a>`;
        return `${msBase} ${linPill}`;
      }
      if (!steamExcluded && !matchedMsOnly && w.stAll?.length) {
        const stHtml = steamStoreLinkHtml(w, compact, showOwnedPrice, explicitOffer);
        if (reqSteamAlt) return `${stHtml} ${msBase}`;
        return compact ? msBase : `${msBase} ${stHtml}`;
      }
      return msBase;
    }
  }

  if (w.stAll?.length && !steamExcluded) {
    const chosenSt = explicitOffer || pickBestSteamOfferFromList(w.stAll, activeRegion, sortMode);
    const stHtml = steamStoreLinkHtml(w, compact, showOwnedPrice, chosenSt);
    const renderedSet = new Set(["steam"]);
    let subHtml = "";
    if (chosenSt && !w.ownVers.some(v => v[0] === "steam")) {
      const stInf = getSteamRegionInfo(chosenSt[0], activeRegion, chosenSt[1]);
      if (stInf && (stInf.status === "locked" || stInf.status === "delisted")) {
        const sub = bestNonSteamSubstitutePill(w, compact, showOwnedPrice, explicitMsOffer);
        if (sub.pill) {
          subHtml = sub.pill;
          if (sub.storeKey) renderedSet.add(sub.storeKey);
        }
      }
    }
    const extraCh = extraChannelBadgesHtml(w, `${stHtml} ${subHtml}`, renderedSet);
    return [stHtml, subHtml, extraCh].filter(Boolean).join(" ");
  }
  const nonStHtml = nonSteamAcquisitionHtml(w, compact);
  const renderedSet = new Set(w.nso?.length ? ["nintendo_nso"] : []);
  const extraCh = extraChannelBadgesHtml(w, nonStHtml, renderedSet);
  return [nonStHtml, extraCh].filter(Boolean).join(" ");
}

function releaseStoreBadgeHtml(rel, compact = false) {
  if (rel.store === "nintendo_eshop" || rel.store === "gog") {
    const prodCode = (rel.prodFlags & 4) || rel.kind === "bundle" ? 3 : ((rel.prodFlags & 1) || rel.kind.startsWith("dlc") ? 1 : 0);
    return renderMultiStoreOfferPill(rel.store, rel.extId, rel.saleCode, {
      url: rel.url,
      prodCode,
      compact,
      isOwned: false,
      forcePrice: true,
    });
  }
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

let SWITCH_ORD_ANCHORS = [];
const SWITCH_LAUNCH_DAYS = Math.floor(Date.UTC(2017, 2, 3) / 86400000);

function ymdToEpochDays(ymdStr) {
  if (!ymdStr || ymdStr.length < 10) return null;
  const y = Number(ymdStr.slice(0, 4));
  const m = Number(ymdStr.slice(5, 7));
  const d = Number(ymdStr.slice(8, 10));
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

function epochDaysToYmdNum(days) {
  const dt = new Date(Math.round(days) * 86400000);
  return dt.getUTCFullYear() * 10000 + (dt.getUTCMonth() + 1) * 100 + dt.getUTCDate();
}

function rebuildSwitchOrdAnchors() {
  const byOrd = new Map();
  const record = (ord, acqStr) => {
    if (ord == null || !acqStr) return;
    const days = ymdToEpochDays(acqStr);
    if (days == null) return;
    const prev = byOrd.get(ord);
    if (prev == null || days < prev) byOrd.set(ord, days);
  };
  for (const w of ALL_WORKS) {
    for (const v of (w.ownVers || [])) {
      if (v[0] === "nintendo_eshop" && v[4] && v[5] != null) record(v[5], v[4]);
    }
  }
  if (Array.isArray(RELEASES)) {
    for (const r of RELEASES) {
      if (r.store === "nintendo_eshop" && r.acqAt && r.acqOrd != null) record(r.acqOrd, r.acqAt);
    }
  }
  if (Array.isArray(COLLECTION?.offers)) {
    for (const o of COLLECTION.offers) {
      if (o[0] === "nintendo_eshop" && o[12] && o[13] != null) record(o[13], o[12]);
    }
  }
  const raw = [...byOrd.entries()].sort((a, b) => a[0] - b[0]);
  const mono = [];
  let runMax = -Infinity;
  for (const [ord, days] of raw) {
    const eff = Math.max(days, runMax);
    runMax = eff;
    mono.push([ord, eff]);
  }
  SWITCH_ORD_ANCHORS = mono;
}

function switchOrdComparableYmd(ord, useHardwareFloor = false) {
  if (ord == null || !SWITCH_ORD_ANCHORS.length) return null;
  const first = SWITCH_ORD_ANCHORS[0];
  const last = SWITCH_ORD_ANCHORS[SWITCH_ORD_ANCHORS.length - 1];
  if (ord < first[0]) {
    if (!useHardwareFloor) return null;
    const span = Math.max(1, first[0] - 1);
    const ratio = Math.max(0, Math.min(1, (ord - 1) / span));
    const days = SWITCH_LAUNCH_DAYS + ratio * Math.max(0, first[1] - SWITCH_LAUNCH_DAYS);
    return epochDaysToYmdNum(days);
  }
  if (ord > last[0]) {
    return useHardwareFloor ? epochDaysToYmdNum(last[1] + (ord - last[0])) : null;
  }
  let lo = 0;
  let hi = SWITCH_ORD_ANCHORS.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (SWITCH_ORD_ANCHORS[mid][0] === ord) return epochDaysToYmdNum(SWITCH_ORD_ANCHORS[mid][1]);
    if (SWITCH_ORD_ANCHORS[mid][0] < ord) lo = mid + 1;
    else hi = mid - 1;
  }
  const aLo = SWITCH_ORD_ANCHORS[Math.max(0, hi)];
  const aHi = SWITCH_ORD_ANCHORS[Math.min(SWITCH_ORD_ANCHORS.length - 1, lo)];
  if (aLo[0] === aHi[0]) return epochDaysToYmdNum(aLo[1]);
  const ratio = (ord - aLo[0]) / (aHi[0] - aLo[0]);
  return epochDaysToYmdNum(aLo[1] + ratio * (aHi[1] - aLo[1]));
}

function formatAcqLabel(acq, ord, prec, forCard = false) {
  if (acq) {
    if (!forCard && ord != null) return `${acq} 入库 · 购入次序 #${ord}`;
    return `${acq} 入库`;
  }
  if (ord != null) return `购入次序 #${ord}`;
  return forCard ? "" : "日期未记录";
}

function formatOwnedVersionPill(v) {
  const [store, systems, , , , , , edLabel, , prodKind] = v;
  if (store === "nintendo_eshop") {
    if (edLabel?.includes("Switch 2 Edition")) return "Switch 2 升级版";
    if (systems.includes("Nintendo Switch 2") && !systems.includes("Nintendo Switch")) return "Switch 2 版";
    return "Switch 版";
  }
  if (store === "playstation_store") {
    return systems.includes("PlayStation 4") && systems.includes("PlayStation 5") ? "PS4 / PS5 版"
      : systems.includes("PlayStation 5") ? "PS5 版" : "PS4 版";
  }
  if (store === "xbox_store") {
    return systems.includes("Windows") ? "Xbox / Windows 版" : "Xbox 主机版";
  }
  if (store === "steam") {
    if (edLabel?.includes("合集收录") || edLabel?.includes("收录于")) return prodKind === "dlc" ? "Steam 合集 (DLC)" : "Steam 合集版";
    if (prodKind === "dlc") return "Steam 版 (DLC)";
  }
  const stName = CATALOG.stores[store] || store;
  const sysCompact = systems.map(s => SYS_SHORT[s] || s).join("·");
  return sysCompact ? `${stName} (${sysCompact})` : `${stName} 版`;
}

function summarizeOwnedVersions(vers, maxShow = 2, preferEarliest = false) {
  if (!vers.length) return { text: "", fullTitle: "", cardAcq: null, tableAcq: null };
  const labels = [...new Set(vers.map(formatOwnedVersionPill))];
  const shown = labels.slice(0, maxShow).join(" / ") + (labels.length > maxShow ? ` +${labels.length - maxShow}` : "");
  const fullTitle = vers.map(v => `${v[7]} [${v[1].join("/")}] · ${formatAcqLabel(v[4], v[5], v[6], false)}`).join("\n");
  const bestV = versionAcqSortTuple(vers, preferEarliest ? "asc" : "desc")[3];
  return {
    text: shown,
    fullTitle,
    cardAcq: bestV ? formatAcqLabel(bestV[4], bestV[5], bestV[6], true) : null,
    tableAcq: bestV ? formatAcqLabel(bestV[4], bestV[5], bestV[6], false) : null,
  };
}

function versionAcqSortTuple(vers, direction = "desc", useHardwareFloor = false) {
  if (!vers.length) return [3, 0, 999999];
  // Use the same version for the sort key and the visible date, including
  // ascending multi-platform results and undated Switch purchase order.
  const desc = direction === "desc";
  let best = null;
  for (const v of vers) {
    const day = v[4] ? Number(v[4].replaceAll("-", "")) : (v[5] != null ? switchOrdComparableYmd(v[5], useHardwareFloor) : null);
    const bucket = day != null ? 0 : v[5] != null ? 1 : 2;
    const key = (day ?? 0) * (desc ? -1 : 1);
    const rank = desc ? -(v[5] ?? -1) : v[5] ?? 999999;
    if (!best || bucket < best[0] || (bucket === best[0] && (key < best[1] || (key === best[1] && rank < best[2])))) {
      best = [bucket, key, rank, v];
    }
  }
  return best;
}

async function ensureVnLoaded() {
  if (VN_LOADED || !CATALOG?.vn_chunks?.length) return;
  if (!VN_LOAD_PROMISE) {
    VN_LOAD_PROMISE = (async () => {
      if (CATALOG_PARTIAL) await ensureFullCatalogLoaded();
      const [vnVotes, ...chunks] = await Promise.all([
        loadJson("./data/vn_votes.json", 20000).catch(() => null),
        ...CATALOG.vn_chunks.map(p => loadJson(`./${p}`)),
      ]);
      if (vnVotes) attachVnVotes(vnVotes);
      const vnItems = chunks.flat().map(r => {
        const w = hydrateWork(r, true, r[14] || 0);
        if (w.vndb_v == null && vnVotes?.[w.id] != null) w.vndb_v = vnVotes[w.id];
        return applyLiveToWork(w);
      });
      ALL_WORKS = [...MAINSTREAM_WORKS, ...vnItems];
      backfillWorksTaxonomy(vnItems);
      for (const w of vnItems) indexWorkIntoLookupMaps(w);
      if (Array.isArray(RELEASES)) {
        for (const rel of RELEASES) {
          if (rel.workIds?.length && rel.allWorks.length < rel.workIds.length) {
            rel.primaryWork = WORK_BY_ID.get(releasePrimaryId(rel.workIds, rel.prodFlags, rel.editionId, rel.addonHostIds)) || null;
            rel.allWorks = rel.workIds.map(id => WORK_BY_ID.get(id)).filter(Boolean);
          }
        }
      }
      VN_LOADED = true;
    })().catch(err => {
      VN_LOAD_PROMISE = null;
      throw err;
    });
  }
  return VN_LOAD_PROMISE;
}

function canMatchSteamBundles(f) {
  if (!f) return true;
  if (f.xstores?.has("steam")) return false;
  if (f.stores?.size > 0 && !f.stores.has("steam")) return false;
  if (f.rkinds?.size > 0 && !f.rkinds.has("bundle")) return false;
  if (f.prods?.size > 0 && !f.prods.has("comp")) return false;
  return true;
}

async function ensureReleasesLoaded(preloadedRawPromise = null) {
  if (RELEASES) return;
  if (!RELEASES_PROMISE) {
    RELEASES_PROMISE = (async () => {
      const rawP = preloadedRawPromise
        ? preloadedRawPromise.then(d => d || loadJson("./data/releases.json"))
        : loadJson("./data/releases.json");
      const [raw] = await Promise.all([
        rawP,
        CATALOG_PARTIAL ? ensureFullCatalogLoaded() : Promise.resolve(),
      ]);
      const rawItems = raw.items ?? [];
      RELEASES = new Array(rawItems.length);
      RELEASE_BY_ID = new Map();
      RELEASES_BY_STORE = new Map();
      for (let i = 0; i < rawItems.length; i++) {
        const rel = hydrateRelease(rawItems[i], raw);
        RELEASES[i] = rel;
        if (!RELEASE_BY_ID.has(rel.id)) RELEASE_BY_ID.set(rel.id, rel);
        indexReleaseByStore(rel, false);
      }
      rebuildSwitchOrdAnchors();
      if (LIVE_REVOKED_SET.size > 0) {
        for (const revAid of LIVE_REVOKED_SET) {
          const rel = RELEASE_BY_ID.get(`steam:app:${revAid}`);
          if (rel && rel.ownSt === "owned") {
            rel._origOwnSt = rel._origOwnSt ?? rel.ownSt;
            rel._origShareMode = rel._origShareMode ?? rel.shareMode;
            rel.ownSt = null;
            rel.shareMode = "none";
          }
        }
      }
      if (LIVE_MS_REVOKED_SET.size > 0) {
        for (const revKey of LIVE_MS_REVOKED_SET) {
          const [st, ...rest] = revKey.split(":");
          const rel = RELEASE_BY_ID.get(makeReleaseId(st, rest.join(":")));
          if (rel && rel.ownSt === "owned") {
            rel._origOwnSt = rel._origOwnSt ?? rel.ownSt;
            rel._origShareMode = rel._origShareMode ?? rel.shareMode;
            rel.ownSt = null;
            rel.shareMode = "none";
          }
        }
      }
      if (LIVE_OWNED_MAP.size > 0) {
        for (const [aid, info] of LIVE_OWNED_MAP.entries()) {
          let rel = RELEASE_BY_ID.get(`steam:app:${aid}`);
          if (rel) {
            if (rel.ownSt !== "owned") {
              rel._origOwnSt = rel._origOwnSt ?? rel.ownSt;
              rel._origShareMode = rel._origShareMode ?? rel.shareMode;
              rel.ownSt = "owned";
              rel.shareMode = info.shareable ? "steam_family" : "none";
              rel._edgeOwned = true;
            }
          } else if (EDGE_DELTA_APPS.has(aid)) {
            rel = buildReleaseFromEdgeObj(aid, EDGE_DELTA_APPS.get(aid));
            if (rel) {
              rel.ownSt = "owned";
              rel.shareMode = info.shareable ? "steam_family" : "none";
              rel._edgeOwned = true;
              RELEASES.unshift(rel);
              RELEASE_BY_ID.set(rel.id, rel);
              indexReleaseByStore(rel, true);
            }
          }
        }
      }
      if (LIVE_MS_OWNED_MAP.size > 0) {
        for (const [, info] of LIVE_MS_OWNED_MAP.entries()) {
          const rid = makeReleaseId(info.store, info.extId);
          let rel = RELEASE_BY_ID.get(rid);
          if (rel) {
            if (rel.ownSt !== "owned") {
              rel._origOwnSt = rel._origOwnSt ?? rel.ownSt;
              rel._origShareMode = rel._origShareMode ?? rel.shareMode;
              rel.ownSt = "owned";
              rel.shareMode = info.shareMode || "none";
              rel._edgeOwned = true;
            }
          } else if (EDGE_DELTA_MS.has(rid) || info.title) {
            rel = EDGE_DELTA_MS.get(rid) || registerMultiStoreSearchOrDeltaObj({
              store: info.store,
              ext_id: info.extId,
              title: info.title || info.extId,
              kind: info.kind || "game",
            });
            if (rel) {
              rel.ownSt = "owned";
              rel.shareMode = info.shareMode || "none";
              rel._edgeOwned = true;
              RELEASES.unshift(rel);
              RELEASE_BY_ID.set(rel.id, rel);
              indexReleaseByStore(rel, true);
            }
          }
        }
      }
      if (EDGE_DELTA_MS.size > 0) {
        for (const [rid, msRel] of EDGE_DELTA_MS.entries()) {
          if (!RELEASE_BY_ID.has(rid)) {
            RELEASES.unshift(msRel);
            RELEASE_BY_ID.set(rid, msRel);
            indexReleaseByStore(msRel, true);
          }
        }
      }
    })().catch(err => {
      RELEASES_PROMISE = null;
      throw err;
    });
  }
  return RELEASES_PROMISE;
}

async function ensureAwardsLoaded(preloadedRawPromise = null) {
  if (AWARDS) return;
  if (!AWARDS_PROMISE) {
    AWARDS_PROMISE = (async () => {
      AWARDS = (preloadedRawPromise ? await preloadedRawPromise : null) || await loadJson("./data/awards.json");
      initAwardsUI();
    })().catch(err => {
      AWARDS_PROMISE = null;
      throw err;
    });
  }
  return AWARDS_PROMISE;
}

async function ensurePoolsLoaded(preloadedRawPromise = null) {
  if (POOLS) return;
  if (!POOLS_PROMISE) {
    POOLS_PROMISE = (async () => {
      POOLS = (preloadedRawPromise ? await preloadedRawPromise : null) || await loadJson("./data/pools.json");
      initPoolsUI();
    })().catch(err => {
      POOLS_PROMISE = null;
      throw err;
    });
  }
  return POOLS_PROMISE;
}

async function ensureResourcesLoaded(preloadedRawPromise = null) {
  if (RESOURCES) return;
  if (!RESOURCES_PROMISE) {
    RESOURCES_PROMISE = (async () => {
      RESOURCES = (preloadedRawPromise ? await preloadedRawPromise : null) || await loadJson("./data/resources.json");
      initResourcesUI();
    })().catch(err => {
      RESOURCES_PROMISE = null;
      throw err;
    });
  }
  return RESOURCES_PROMISE;
}

async function ensurePriceLowsLoaded() {
  if (PRICE_LOWS) return PRICE_LOWS;
  if (!PRICE_LOWS_PROMISE) {
    PRICE_LOWS_PROMISE = loadJson("./data/price_lows.json")
      .then(data => { PRICE_LOWS = data; return data; })
      .catch(() => { PRICE_LOWS_PROMISE = null; return null; });
  }
  return PRICE_LOWS_PROMISE;
}

function formatSteamPriceLowNote(aid, reg = activeRegion) {
  if (!PRICE_LOWS?.steam || !aid) return "";
  const rec = PRICE_LOWS.steam[String(aid)];
  if (!rec) return "";
  const targetReg = rec[reg] ? reg : (rec.cn ? "cn" : (rec.us ? "us" : Object.keys(rec)[0]));
  const lowArr = targetReg ? rec[targetReg] : null;
  if (!Array.isArray(lowArr) || lowArr[0] == null) return "";
  const [lowVal, maxPct, lowDt] = lowArr;
  const priceTxt = fmtRegPrice(targetReg, lowVal, false);
  if (!priceTxt) return "";
  const sinceTxt = String(PRICE_LOWS.since || lowDt || "").slice(0, 7);
  const regLabel = targetReg === activeRegion ? "" : `${REGION_META[targetReg]?.name || targetReg.toUpperCase()} `;
  const pctTxt = maxPct > 0 ? `（最高 -${maxPct}%）` : "";
  const dtTxt = lowDt ? `，记录于 ${lowDt}` : "";
  return `自 ${sinceTxt || "2026-11"} 起${regLabel}本站记录最低价：${priceTxt}${pctTxt}${dtTxt}`;
}

async function ensureCollectionLoaded(preloadedRawPromise = null) {
  if (!COLLECTION) {
    if (!COLLECTION_PROMISE) {
      COLLECTION_PROMISE = (async () => {
        // Per-store counts and systems depend on all works, even when the
        // smaller collection request finishes before the complete catalog.
        const collection = (preloadedRawPromise ? await preloadedRawPromise : null) || await loadJson("./data/collection.json");
        if (CATALOG_PARTIAL) await ensureFullCatalogLoaded();
        COLLECTION = collection;
        rebuildSwitchOrdAnchors();
        if (!syncLiveIntoCollectionOffers()) {
          initCollectionUI();
        }
      })().catch(err => {
        COLLECTION_PROMISE = null;
        throw err;
      });
    }
    return COLLECTION_PROMISE;
  }
  syncLiveIntoCollectionOffers();
}

async function fetchWorkDetail(workId, shardId) {
  const synthW = WORK_BY_ID.get(workId);
  if ((shardId == null || shardId === "") && synthW) {
    const offers = (synthW.vers || []).map(v => {
      const [st, sys, sh, dk, acq, ord, prec, edLbl, ownSt, prodKind, extId] = v;
      const rid = makeReleaseId(st, extId || "");
      const rel = RELEASE_BY_ID.get(rid);
      return {
        rid,
        ext: extId || null,
        ed_id: null,
        store: st,
        kind: rel?.kind || "game",
        prod_kind: prodKind || "game",
        role: "base_game",
        edition: edLbl || `${CATALOG?.stores?.[st] || st} 版`,
        name: rel?.name || synthW.title,
        sec: rel?.secName || synthW.subtitle || null,
        url: rel?.url || (st === "steam" && extId ? `https://store.steampowered.com/app/${extId}/` : defaultMultiStoreUrl(st, extId)),
        year: releaseYear(rel?.kind, rel?.year, synthW.year),
        delisted: rel?.saleCode === 2 ? 1 : 0,
        sale: rel?.saleCode === 2 ? "delisted" : rel?.saleCode === 4 ? "cn_locked" : rel?.saleCode === 3 ? "upcoming" : "live",
        systems: sys || ["Windows"],
        deck: dk || null,
        status: ownSt || "owned",
        share: sh || "none",
        acq: acq || null,
        ord: ord ?? null,
        prec: prec || null,
        cov: rel?.cov || synthW.cov || null,
      };
    });
    return {
      id: workId,
      kind: "game",
      t: synthW.title,
      en: synthW.subtitle || null,
      yr: synthW.year || null,
      cov: synthW.cov || null,
      plats: synthW.plats || [],
      devs: synthW.dev ? [synthW.dev] : [],
      pubs: [],
      desc: "",
      editions: [],
      offers,
      addons: [],
      awards: [],
      rel_works: [],
    };
  }
  if (!SHARD_CACHE.has(shardId)) {
    SHARD_CACHE.set(
      shardId,
      loadJson(`./data/works/${shardId}.json`).catch(err => {
        SHARD_CACHE.delete(shardId);
        throw err;
      })
    );
  }
  const data = await SHARD_CACHE.get(shardId);
  const raw = data?.[workId] ?? null;
  return raw ? { id: workId, ...raw } : null;
}

function buildArchivalPlateInner(covCode, title, metaObj = null) {
  let cls = "archival-plate";
  let kicker = "";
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
      kicker = "";
    }
    const yr = metaObj.year || metaObj.yr || "";
    const dev = metaObj.dev || metaObj.devs?.[0] || "";
    metaLine = [yr, dev].filter(Boolean).join(" · ");
  }
  return `<div class="${cls}">
    ${kicker ? `<span class="archival-plate-kicker">${esc(kicker)}</span>` : ""}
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
    const wantPortrait = ratio < 1.28;
    if (cardBox.classList.contains("is-portrait") !== wantPortrait) {
      cardBox.classList.toggle("is-portrait", wantPortrait);
    }
    cardBox.dataset.ratioLocked = "1";
    return;
  }
  const heroBox = img.closest(".detail-cover-box");
  if (heroBox) {
    // Keep hero cover aspect-ratio locked after paint to avoid 170px vertical layout jumps.
    if (heroBox.classList.contains("is-landscape") && ratio <= 1.15) {
      img.style.objectFit = "contain";
    }
    heroBox.dataset.ratioLocked = "1";
  }
}, true);

document.addEventListener("error", e => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement)) return;
  if (!img.dataset.origSrc) img.dataset.origSrc = img.getAttribute("src") || "";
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
  if (parent) {
    parent.dataset.imgFallback = img.dataset.origSrc || img.getAttribute("src") || "1";
    const staleRole = parent.querySelector(".cover-role-tag");
    if (staleRole) staleRole.remove();
  }
  const tText = img.dataset.title;
  const mono = img.dataset.mono;
  if (parent && (parent.classList.contains("card-cover") || parent.classList.contains("detail-cover-box")) && tText) {
    parent.classList.remove("is-portrait");
    parent.innerHTML = buildArchivalPlateInner(null, tText, null);
  } else if (mono && parent) {
    parent.classList.remove("is-portrait");
    img.replaceWith(Object.assign(document.createElement("span"), { className: "monogram", textContent: mono }));
  } else {
    img.hidden = true;
    img.dataset.failedIcon = "1";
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
    return storeShortMap[v[0]] || STORE_CHIP_LABELS[v[0]] || v[0];
  }))];
  const shares = [...new Set(w.ownVers.map(v => v[2]).filter(s => s && s !== "none"))];
  const shareTail = shares.includes("steam_family") ? " · 可共享"
    : shares.includes("switch_virtual_card") ? " · 虚拟卡"
    : shares.length ? " · 无DRM" : "";
  const verSum = summarizeOwnedVersions(w.ownVers, 3);
  return `<span class="badge badge-owned" title="${esc(verSum.fullTitle)}">✓ 已拥有: ${esc(stores.slice(0, 2).join("/"))}${esc(shareTail)}</span>`;
}

function awardBadgeHtml(wins, noms, awMask = 0, awBrk = null) {
  if (Array.isArray(awBrk) && awBrk.length >= 5) {
    const [bWin, bInd, bNom, bRnk, bMen] = awBrk;
    if (bWin > 0 && bInd > 0) return `<span class="badge badge-gold">获奖 ×${fmtNum(bWin)} · 入选 ×${fmtNum(bInd)}</span>`;
    if (bWin > 0) return `<span class="badge badge-gold">获奖 ×${fmtNum(bWin)}</span>`;
    if (bInd > 0) return `<span class="badge badge-gold">入选 ×${fmtNum(bInd)}</span>`;
    if (bNom > 0) return `<span class="badge badge-nom">提名 ×${fmtNum(bNom)}</span>`;
    if (bRnk > 0) return `<span class="badge badge-nom">上榜 ×${fmtNum(bRnk)}</span>`;
    if (bMen > 0) return `<span class="badge badge-mention">荣誉提及 ×${fmtNum(bMen)}</span>`;
    return "";
  }
  if (wins > 0) return `<span class="badge badge-gold">获奖 ×${fmtNum(wins)}</span>`;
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
    if (cnt >= 2) pairs.push({ idx, cnt, label: `${DOM_SHORT_ZH[idx]}见于 ${cnt} 个奖项系列` });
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
    return tags.find(t => t.startsWith("展映推荐：") || t.startsWith("官方选片：")) || tags[0];
  }
  if (pk === "thinky_essential") return tags.find(t => t.startsWith("Thinky ")) || tags[0];
  if (pk === "ifdb_alltime") return tags.find(t => t.startsWith("intfiction.org ")) || tags[0];
  if (pk === "designer_lineage") {
    return tags.find(t => !t.startsWith("IGF ") && !t.startsWith("展映推荐：") && !t.startsWith("官方选片：") && !t.startsWith("Thinky ") && !t.startsWith("intfiction.org ")) || tags[0];
  }
  if (pk === "curated_zero_award") return tags[0];
  return null;
}

function formatWorkResHighlight(w) {
  const ids = w?.resSeriesIds;
  if (!ids?.length) return "";
  const prio = id => {
    const s = RES_SERIES_BY_ID.get(id);
    if (!s) return 9;
    if (ACTIVE_FACETS?.resSet?.has(id)) return -1;
    if (ACTIVE_FACETS?.resSet?.has("grp:som") && id === "som-video") return -1;
    if (ACTIVE_FACETS?.resSet?.has("grp:dunkey") && id === "videogamedunkey") return -1;
    if (s.group === "dev_talk") return 0;
    if (s.group === "design_essay") return 1;
    if (s.group === "monograph_canon") return 2;
    if (s.group === "connoisseur_pick") return 3;
    return 4;
  };
  const sorted = [...ids].sort((a, b) => prio(a) - prio(b));
  const labels = sorted.slice(0, 2).map(id => RES_SERIES_BY_ID.get(id)?.short || id);
  const extra = sorted.length > 2 ? ` 等 ${sorted.length} 项` : "";
  return `专题推荐：${labels.join(" · ")}${extra}`;
}

function effectiveWorkAwardLines(w) {
  const base = w?.hl ?? [];
  const activeDom = ACTIVE_FACETS?.dom || "";
  if (ACTIVE_FACETS?.resSet?.size > 0 && w?.resSeriesIds?.length) {
    const rLine = formatWorkResHighlight(w);
    if (rLine) return [rLine, base[0]].filter(Boolean);
  }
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
  if (!base.length && w?.resSeriesIds?.length) {
    const rLine = formatWorkResHighlight(w);
    if (rLine) return [rLine];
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
    <div class="card-award-line">${esc(lines[0])}</div>
    ${lines[1]
      ? `<div class="card-award-line" style="font-weight:450;opacity:0.9">${esc(lines[1])}${tailMeta ? ` · ${esc(tailMeta)}` : ""}</div>`
      : tailMeta ? `<div class="card-award-more">${esc(tailMeta)}</div>` : ""}
  </div>`;
}

function formatQualityMeta(w, platFallback = "") {
  const critic = w.mc ? `MC ${w.mc}` : w.oc ? `OC ${w.oc}` : "";
  const hasSteamPct = w.spct != null && (w.scnt ?? 0) > 0;
  if (critic && hasSteamPct) return `${critic} · 好评 ${w.spct}%`;
  if (critic) return critic;
  if (w.vndb) return `VNDB ${(w.vndb / 100).toFixed(2)}`;
  if (hasSteamPct) return `好评 ${w.spct}%`;
  return platFallback;
}

function renderGameCard(w, activeVers = null, showAcq = false, showOwnedPrice = false, matchedSteamOff = null, matchedMsOff = null, acqDir = "desc") {
  const versToDisplay = activeVers !== null ? activeVers : w.ownVers;
  const directVers = versToDisplay.filter(v => v[8] === "owned");
  const borrowedMatched = versToDisplay.filter(v => v[8] === "borrowed_family");
  const borrowedOnly = !directVers.length && (borrowedMatched.length > 0 || (!w.ownVers.length && w.borrowedVers.length > 0));
  const ownsOtherPlatformOnly = activeVers !== null && !directVers.length && !borrowedMatched.length && w.ownVers.length > 0;
  const icon = iconUrl(w.icon);
  const topLeft = awardBadgeHtml(w.wins, w.noms, w.awMask, w.awBrk)
    || (w.thinky ? `<span class="badge badge-thinky">Thinky 精选</span>` : "");
  const topRight = ownsOtherPlatformOnly
    ? `<span class="badge badge-subtle" title="已拥有其他平台版本，尚未拥有当前筛选条件对应的版本">已拥有其他平台版</span>`
    : shareBadgeFromVers(directVers, borrowedOnly);
  const verSummary = summarizeOwnedVersions(ownsOtherPlatformOnly ? w.ownVers : directVers, 2, acqDir === "asc");
  const deckOwned = versToDisplay.find(v => v[3] === "verified" || v[3] === "playable")?.[3];
  const deckToShow = versToDisplay.length ? deckOwned : w.deck;
  const platText = w.plats.slice(0, 3).map(p => SYS_SHORT[p] || p).join(" · ") + (w.plats.length > 3 ? ` +${w.plats.length - 3}` : "");
  const hasCardAcq = Boolean(showAcq && verSummary.cardAcq);
  const inCollView = $("#view-collection")?.hidden === false;
  const activeSortNow = inCollView ? ($("#coll-sort")?.value || "") : (ACTIVE_FACETS?.sort || "");
  const durSortActive = activeSortNow === "dur_asc" || activeSortNow === "dur_desc";
  const durFilterActive = inCollView ? Boolean($("#coll-dur")?.value || parseHash().params.get("dur")) : Boolean(ACTIVE_FACETS?.durs?.size);
  const reachSortActive = activeSortNow === "reach";
  const reachFilterActive = inCollView ? Boolean($("#coll-reach")?.value || parseHash().params.get("reach")) : Boolean(ACTIVE_FACETS?.reaches?.size);
  const qualMetaText = formatQualityMeta(w, platText);
  let rightMeta = "";
  if (durSortActive || durFilterActive) {
    const ptVerbose = formatCardPlaytime(w, true);
    const qBrief = w.mc ? `MC ${w.mc}` : w.oc ? `OC ${w.oc}` : w.vndb ? `VNDB ${(w.vndb / 100).toFixed(2)}` : (w.spct != null && (w.scnt ?? 0) > 0) ? `好评 ${w.spct}%` : "";
    rightMeta = ptVerbose ? (qBrief ? `${ptVerbose} · ${qBrief}` : ptVerbose) : (hasCardAcq ? verSummary.cardAcq : qualMetaText);
  } else if (reachSortActive || reachFilterActive) {
    const rLbl = REACH_LABEL_BY_TIER[w.reachTier || 0] || "资料不足";
    rightMeta = qualMetaText ? `${rLbl} · ${qualMetaText}` : rLbl;
  } else if (hasCardAcq) {
    rightMeta = verSummary.cardAcq;
  } else {
    const ptShort = (!w.ptLow || w.ptMode === 4) ? formatCardPlaytime(w, false) : "";
    rightMeta = ptShort ? (qualMetaText ? `${qualMetaText} · ${ptShort}` : ptShort) : qualMetaText;
  }
  const stLink = workAcquisitionHtml(w, true, showOwnedPrice, matchedSteamOff, matchedMsOff);
  const multiSteamBadge = (!ACTIVE_FACETS?.xstores?.has("steam") && w.stAll.length > 1) ? `<span class="badge badge-subtle" title="关联 ${w.stAll.length} 个 Steam 版本或合集商品">${w.stAll.length} 个 Steam 商品</span>` : "";
  const inCatalogView = $("#view-catalog")?.hidden === false;
  const offerScopedFilter = Boolean(
    inCatalogView && ACTIVE_FACETS && (
      ACTIVE_FACETS.deals?.size || ACTIVE_FACETS.xdeals?.size
      || ACTIVE_FACETS.avails?.size || ACTIVE_FACETS.xavails?.size
      || ACTIVE_FACETS.prods?.size || ACTIVE_FACETS.xprods?.size
    )
  );
  const preferMsOff = Boolean(
    matchedMsOff && (!matchedSteamOff || (ACTIVE_FACETS?.stores?.size && !ACTIVE_FACETS.stores.has("steam")) || ACTIVE_FACETS?.xstores?.has("steam"))
  );
  let cardMpPacked = w.mpPacked || 0;
  if (offerScopedFilter && (preferMsOff || matchedSteamOff)) {
    cardMpPacked = preferMsOff ? (matchedMsOff[7] ?? 0) : (matchedSteamOff[7] ?? 0);
  } else if (activeVers !== null && directVers.length > 0) {
    let uM = 0, uC = 0, uW = 0;
    for (const v of directVers) {
      const vp = v[11] ?? 0;
      uM |= (vp & 0xfff);
      uC = Math.max(uC, (vp >> 12) & 0xf);
      uW = Math.max(uW, (vp >> 16) & 0xf);
    }
    cardMpPacked = uM | (uC << 12) | (uW << 16);
  } else if (preferMsOff) {
    cardMpPacked = matchedMsOff[7] ?? 0;
  } else if (matchedSteamOff) {
    cardMpPacked = matchedSteamOff[7] ?? 0;
  }
  const activeMpScope = $("#view-collection")?.hidden === false ? ($("#coll-mp")?.value || null) : (ACTIVE_FACETS?.mps || null);
  const mpBadge = formatMpCompactBadge(cardMpPacked, activeMpScope);

  return `<article class="game-card" data-wid="${esc(w.id)}">
    <a href="#work?id=${encodeURIComponent(w.id)}" class="card-cover-link" aria-label="${esc(w.title)}">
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
      <div class="card-tags">
        ${renderCardLineagePillHtml(w.id)}
        ${verSummary.text ? `<span class="badge badge-ver" title="${esc(verSummary.fullTitle)}">已拥有: ${esc(verSummary.text)}</span>` : ""}
        ${stLink}
        ${mpBadge}
        ${multiSteamBadge}
        ${deckToShow === "verified" ? `<span class="badge badge-deck">Deck 已验证</span>` : deckToShow === "playable" ? `<span class="badge badge-subtle">Deck 可玩</span>` : ""}
        ${w.genres.slice(0, (verSummary.text || stLink || mpBadge) ? 1 : 2).map(g => `<span class="badge badge-subtle">${esc(g)}</span>`).join("")}
      </div>
      <div class="card-meta">
        <span>${w.year ?? "年份不详"}${w.dev ? ` · ${esc(w.dev)}` : ""}</span>
        <span class="${hasCardAcq ? "acq-stamp" : ""}">${esc(rightMeta)}</span>
      </div>
    </div>
  </article>`;
}

function renderGameTable(items, getVers = w => w.ownVers, getSteamOff = () => null, getMsOff = () => null) {
  const rows = items.map(w => {
    const thumb = coverUrl(w.cov, "card");
    const rawVers = getVers(w);
    const directVers = rawVers.filter(v => v[8] === "owned");
    const borrowedMatched = rawVers.filter(v => v[8] === "borrowed_family");
    const borrowedOnly = !directVers.length && (borrowedMatched.length > 0 || (!w.ownVers.length && w.borrowedVers.length > 0));
    const ownsOtherOnly = !directVers.length && !borrowedMatched.length && w.ownVers.length > 0;
    const verSummary = summarizeOwnedVersions(directVers.length ? directVers : (ownsOtherOnly ? w.ownVers : []), 3, ACTIVE_FACETS?.sort === "acq_asc");
    const stLink = workAcquisitionHtml(w, false, true, getSteamOff(w), getMsOff(w));
    const hlHtml = effectiveWorkAwardLines(w).map(h => `<div class="table-award-hl">${esc(h)}</div>`).join("");
    const qualTag = formatQualityMeta(w, "");
    const ptTableLbl = formatCardPlaytime(w, true);
    const showReachTbl = ACTIVE_FACETS?.sort === "reach" || Boolean(ACTIVE_FACETS?.reaches?.size);
    const rchTableLbl = showReachTbl ? (REACH_LABEL_BY_TIER[w.reachTier || 0] || "资料不足") : "";
    const ownStatusPill = directVers.length
      ? shareBadgeFromVers(directVers, false)
      : ownsOtherOnly
        ? `<span class="badge badge-subtle">已拥有其他平台版</span>`
        : borrowedOnly
          ? shareBadgeFromVers([], true)
          : `<span style="color:#64748b;font-size:0.8rem">未拥有</span>`;
    return `<tr data-wid="${esc(w.id)}">
      <td>
        <a href="#work?id=${encodeURIComponent(w.id)}" class="table-work-cell">
          ${thumb ? `<img class="table-thumb" src="${esc(thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}
          <span class="table-title-stack">
            <strong>${esc(w.title)} ${renderCardLineagePillHtml(w.id)}</strong>
            ${w.subtitle || w.dev ? `<small>${esc([w.subtitle, w.dev].filter(Boolean).join(" · "))}</small>` : ""}
          </span>
        </a>
      </td>
      <td>${w.year ?? "—"}${ptTableLbl ? `<div style="font-size:0.74rem;color:#64748b;margin-top:2px;white-space:nowrap">${esc(ptTableLbl)}</div>` : ""}${rchTableLbl ? `<div style="font-size:0.74rem;color:#475569;margin-top:2px;white-space:nowrap">${esc(rchTableLbl)}</div>` : ""}</td>
      <td>${esc(w.plats.slice(0, 4).map(p => SYS_SHORT[p] || p).join("、")) || "—"}</td>
      <td>
        ${awardBadgeHtml(w.wins, w.noms, w.awMask, w.awBrk) || (w.thinky ? `<span class="badge badge-thinky">Thinky 精选</span>` : "") || (qualTag ? `<span class="badge badge-subtle">${esc(qualTag)}</span>` : "—")}
        ${hlHtml}
      </td>
      <td>
        <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center">
          ${ownStatusPill}
          ${stLink}
        </div>
        ${verSummary.text ? `<div style="font-size:0.77rem;color:#1e3a8a;margin-top:2px" title="${esc(verSummary.fullTitle)}">持有: ${esc(verSummary.text)}</div>` : ""}
      </td>
      <td style="white-space:nowrap;font-variant-numeric:tabular-nums;font-size:0.81rem;color:#475569">${esc(directVers.length ? (verSummary.tableAcq || "—") : "—")}</td>
    </tr>`;
  }).join("");
  return `<div class="data-table-wrap"><table class="data-table">
    <thead><tr><th>作品名称</th><th>发行年</th><th>平台</th><th>荣誉评价</th><th>价格</th><th>入库时间</th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>`;
}

function releaseOwnedBadgeHtml(rel, emptyFallback = "") {
  if (!rel) return emptyFallback;
  if (rel.ownSt === "owned") {
    const shortMap = { steam_family: "可共享", switch_virtual_card: "虚拟卡", gog_drm_free: "无DRM" };
    const hasShare = Boolean(rel.shareMode && rel.shareMode !== "none");
    const tail = hasShare ? ` · ${shortMap[rel.shareMode] || SHARE_LABELS[rel.shareMode] || "可共享"}` : "";
    const tip = hasShare ? `已拥有 · ${SHARE_LABELS[rel.shareMode] || rel.shareMode}` : "已拥有此版本";
    return `<span class="badge badge-owned" title="${esc(tip)}">✓ 已拥有${esc(tail)}</span>`;
  }
  if (rel.ownSt === "borrowed_family") {
    return `<span class="badge badge-subtle" title="通过 Steam 家庭共享借入">家庭共享借入</span>`;
  }
  if (rel.kind === "game" && rel.allWorks?.length) {
    const ownedWorks = rel.allWorks.filter(w => w.ownVers?.length > 0);
    if (ownedWorks.length > 0) {
      if (ownedWorks.some(w => w.ownVers.some(v => v[0] === rel.store))) {
        return `<span class="badge badge-ver" title="已拥有本作同商店其他版本或区服编号">已拥有同店其他版</span>`;
      }
      const verText = summarizeOwnedVersions(ownedWorks[0].ownVers, 2).text;
      return `<span class="badge badge-subtle" title="已拥有本作其他平台版本${verText ? `（${esc(verText)}）` : ""}">已拥有其他平台版</span>`;
    }
  }
  return emptyFallback;
}

// The collection has its own page, but does not add a game to the box.
function releaseMembers(rel) {
  if (rel.prodFlags & 8) return rel.workIds.slice(1);
  if (rel.prodFlags & 4) return rel.workIds;
  if ((rel.prodFlags & 3) || rel.kind.startsWith("dlc") || rel.kind === "soundtrack") {
    return rel.workIds.slice(0, 1);
  }
  return rel.workIds;
}

function renderReleaseCard(rel) {
  const [kindLbl, kindCls] = RELEASE_KIND_BADGES[rel.kind] || ["数字版", "badge-subtle"];
  const shown = releaseMembers(rel);
  const p = WORK_BY_ID.get(shown[0]) || rel.primaryWork;
  const topLeft = `<span class="badge ${kindCls}">${esc(kindLbl)}</span>`;
  const topRight = releaseOwnedBadgeHtml(rel, "");
  const stBadge = releaseStoreBadgeHtml(rel, true);
  const relMpBadge = formatMpCompactBadge(rel.mpPacked, ACTIVE_FACETS?.mps || null);
  const href = `#release?id=${encodeURIComponent(rel.id)}`;
  const sysText = rel.systems.slice(0, 3).map(s => SYS_SHORT[s] || s).join("·");
  const relDurDir = ACTIVE_FACETS?.sort === "dur_desc" ? -1 : 1;
  const relDurActive = ACTIVE_FACETS?.sort === "dur_asc" || ACTIVE_FACETS?.sort === "dur_desc" || Boolean(ACTIVE_FACETS?.durs?.size);
  const relPtW = pickReleasePlaytimeWork(rel, ACTIVE_FACETS?.durs || null, relDurDir);
  const relPtVerbose = relPtW ? formatCardPlaytime(relPtW, true) : "";
  const relPtShort = (relPtW && (!relPtW.ptLow || relPtW.ptMode === 4)) ? formatCardPlaytime(relPtW, false) : "";
  const relHasSpct = rel.spct != null && (rel.scnt ?? 0) > 0;
  let rightMeta = "";
  if (relDurActive && relPtVerbose) {
    rightMeta = relHasSpct ? `${relPtVerbose} · 好评 ${rel.spct}%` : relPtVerbose;
  } else if (rel.acqAt) {
    rightMeta = `${rel.acqAt} 入库`;
  } else if (rel.acqOrd != null) {
    rightMeta = `购入次序 #${rel.acqOrd}`;
  } else if (relHasSpct) {
    rightMeta = relPtShort ? `好评 ${rel.spct}% · ${relPtShort}` : `好评 ${rel.spct}%`;
  } else {
    rightMeta = relPtVerbose || sysText || (rel.ownSt === "owned" ? "已入库" : "未拥有");
  }

  const relRolePrefix = rel.kind === "bundle" || shown.length > 1 ? "收录作品" : rel.kind === "game" ? "所属作品" : "对应作品";
  const subLine = p && String(p.title || "").trim().toLowerCase() !== String(rel.name || "").trim().toLowerCase()
    ? `${relRolePrefix}：${p.title}${shown.length > 1 ? ` 等 ${shown.length} 部` : ""}`
    : (rel.secName || (p?.dev ? `开发：${p.dev}` : ""));
  const showDirectWorkAwards = Boolean(rel.primaryWork && rel.kind === "game");

  return `<article class="game-card" data-rid="${esc(rel.id)}">
    <a href="${esc(href)}" class="card-cover-link" aria-label="${esc(rel.name)}">
      ${renderCoverHtml(rel.cov, rel.name, "card", rel.primaryWork, rel.primaryWork?.cov)}
      <div class="cover-badges"><span>${topLeft}</span><span>${topRight}</span></div>
    </a>
    <div class="card-body">
      <div class="card-title-row">
        <a class="card-title" href="${esc(href)}">${esc(rel.name)}</a>
      </div>
      ${p
        ? `<div class="card-sub" title="${esc(subLine || p.title)}"><a href="#work?id=${encodeURIComponent(p.id)}" style="color:inherit">${esc(subLine || `查看作品：${p.title}`)}</a></div>`
        : (subLine ? `<div class="card-sub" title="${esc(subLine)}">${esc(subLine)}</div>` : "")}
      ${showDirectWorkAwards ? renderCardAwardBox(rel.primaryWork) : ""}
      <div class="card-tags">
        ${rel.kind === "game" && rel.primaryWork ? renderCardLineagePillHtml(rel.primaryWork.id) : ""}
        ${rel.ownSt === "owned" ? `<span class="badge badge-ver">✓ 已入库</span>` : ""}
        ${stBadge}
        ${relMpBadge}
        ${rel.deck === "verified" ? `<span class="badge badge-deck">Deck 已验证</span>` : rel.deck === "playable" ? `<span class="badge badge-subtle">Deck 可玩</span>` : ""}
      </div>
      <div class="card-meta">
        <span>${rel.year ?? "—"}${sysText ? ` · ${esc(sysText)}` : ""}</span>
        <span class="${(!relDurActive && (rel.acqAt || rel.acqOrd != null)) ? "acq-stamp" : ""}">${esc(rightMeta)}</span>
      </div>
    </div>
  </article>`;
}

function renderReleaseTable(items) {
  const rows = items.map(rel => {
    const [kindLbl, kindCls] = RELEASE_KIND_BADGES[rel.kind] || ["数字版", "badge-subtle"];
    const shown = releaseMembers(rel);
    const p = WORK_BY_ID.get(shown[0]) || rel.primaryWork;
    const thumb = coverUrl(rel.cov, "card");
    const stBadge = releaseStoreBadgeHtml(rel, false);
    const ownBadge = releaseOwnedBadgeHtml(rel, `<span style="color:#64748b;font-size:0.8rem">未拥有</span>`);
    const relHref = `#release?id=${encodeURIComponent(rel.id)}`;
    const relPtW = pickReleasePlaytimeWork(rel, ACTIVE_FACETS?.durs || null, ACTIVE_FACETS?.sort === "dur_desc" ? -1 : 1);
    const relPtLbl = relPtW ? formatCardPlaytime(relPtW, true) : "";
    return `<tr data-rid="${esc(rel.id)}">
      <td>
        <div class="table-work-cell">
          ${thumb ? `<img class="table-thumb" src="${esc(thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}
          <span class="table-title-stack">
            <a href="${esc(relHref)}"><strong>${esc(rel.name)}</strong></a>
            ${rel.secName ? `<small>${esc(rel.secName)}</small>` : ""}
          </span>
        </div>
      </td>
      <td><span class="badge ${kindCls}">${esc(kindLbl)}</span>${relPtLbl ? `<div style="font-size:0.74rem;color:#64748b;margin-top:2px;white-space:nowrap">${esc(relPtLbl)}</div>` : ""}</td>
      <td>
        ${p ? `<a href="#work?id=${encodeURIComponent(p.id)}"><strong>${esc(p.title)}</strong></a>${shown.length > 1 ? ` <small style="color:#64748b">+${shown.length - 1}</small>` : ""}` : "—"}
        ${(rel.kind === "game" && rel.primaryWork?.hl?.[0]) ? `<div class="table-award-hl">${esc(rel.primaryWork.hl[0])}</div>` : ""}
      </td>
      <td>${esc(rel.systems.map(s => SYS_SHORT[s] || s).join("·") || "—")}</td>
      <td><div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center">${ownBadge} ${stBadge}</div></td>
      <td style="white-space:nowrap;font-variant-numeric:tabular-nums;font-size:0.81rem;color:#475569">${esc((rel.acqAt || rel.acqOrd != null) ? formatAcqLabel(rel.acqAt, rel.acqOrd, rel.acqPrec, false) : "—")}</td>
    </tr>`;
  }).join("");
  return `<div class="data-table-wrap"><table class="data-table">
    <thead><tr><th>版本名称</th><th>类型</th><th>所属作品</th><th>支持系统</th><th>价格</th><th>入库时间</th></tr></thead>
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
  if (!el) return;
  if (totalPages <= 1) {
    if (el._lastPagHtml !== "") {
      el.innerHTML = "";
      el._lastPagHtml = "";
    }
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
  if (el._lastPagHtml !== html) {
    el.innerHTML = html;
    el._lastPagHtml = html;
  }
  el.onclick = e => {
    const btn = e.target.closest("button[data-p]");
    if (btn && !btn.disabled) onPage(Number(btn.dataset.p));
  };
}

function parseHtmlToContainer(html) {
  const tpl = document.createElement("template");
  tpl.innerHTML = html;
  if (tpl.content && (tpl.content.childNodes?.length || !String(html || "").trim())) {
    return tpl.content;
  }
  const div = document.createElement("div");
  div.innerHTML = html;
  return div;
}

function syncElementAttrs(oldEl, newEl, preserveOpen = false) {
  const newAttrs = newEl.attributes ? Array.from(newEl.attributes) : [];
  const oldAttrs = oldEl.attributes ? Array.from(oldEl.attributes) : [];
  const newMap = new Map(newAttrs.map(a => [a.name, a.value]));
  for (const a of oldAttrs) {
    if (preserveOpen && a.name === "open") continue;
    if (a.name === "data-rendered-work-id" || a.name === "data-rendered-release-id" || a.name === "data-loaded" || a.name === "data-req-seq") continue;
    if (!newMap.has(a.name)) oldEl.removeAttribute(a.name);
  }
  for (const [k, v] of newMap) {
    if (preserveOpen && k === "open") continue;
    if (oldEl.tagName === "IMG" && k === "src" && oldEl.getAttribute("src") === v) continue;
    if (oldEl.getAttribute(k) !== v) oldEl.setAttribute(k, v);
  }
}

function getDetailPanelKey(el) {
  if (!el || el.nodeType !== 1) return null;
  if (el.classList?.contains("work-desc-panel")) return "panel:desc";
  if (el.classList?.contains("series-strip-nav")) return "panel:series";
  if (el.classList?.contains("work-credits-panel")) return "panel:credits";
  if (el.classList?.contains("ver-web-box")) return "panel:ver-web";
  const h2 = el.querySelector?.("h2");
  if (h2?.textContent) return `h2:${h2.textContent.replace(/\s*[（(]\d+.*?[）)]\s*$/, "").trim()}`;
  return null;
}

function getKeyedChildMatcher(oldParent, newParent) {
  if (oldParent.nodeType !== 1 || newParent.nodeType !== 1) return null;
  if (oldParent.classList?.contains("detail-panels")) return getDetailPanelKey;
  if (oldParent.classList?.contains("cards-grid") && newParent.classList?.contains("cards-grid")) {
    return el => (el?.dataset?.wid ? `w:${el.dataset.wid}` : (el?.dataset?.rid ? `r:${el.dataset.rid}` : null));
  }
  if (oldParent.tagName === "TBODY" && newParent.tagName === "TBODY") {
    const hasKey = Array.from(oldParent.children || []).some(c => c?.dataset?.wid || c?.dataset?.rid)
      || Array.from(newParent.children || []).some(c => c?.dataset?.wid || c?.dataset?.rid);
    if (hasKey) {
      return el => (el?.dataset?.wid ? `w:${el.dataset.wid}` : (el?.dataset?.rid ? `r:${el.dataset.rid}` : null));
    }
  }
  return null;
}

function syncDomChildren(oldParent, newParent) {
  const keyFn = getKeyedChildMatcher(oldParent, newParent);
  if (keyFn) {
    const oldKids = Array.from(oldParent.children || []);
    const newKids = Array.from(newParent.children || []);
    const oldByKey = new Map();
    for (const ok of oldKids) {
      const k = keyFn(ok);
      if (k && !oldByKey.has(k)) oldByKey.set(k, ok);
    }
    const usedOld = new Set();
    let cursor = oldParent.firstElementChild || null;
    for (const nk of newKids) {
      const k = keyFn(nk);
      const matched = (k && oldByKey.has(k) && !usedOld.has(oldByKey.get(k))) ? oldByKey.get(k) : null;
      if (matched) {
        usedOld.add(matched);
        if (matched !== cursor) {
          oldParent.insertBefore(matched, cursor);
        } else {
          cursor = matched.nextElementSibling || null;
        }
        syncDomElement(matched, nk);
      } else {
        const clone = nk.cloneNode(true);
        oldParent.insertBefore(clone, cursor);
      }
    }
    for (const ok of oldKids) {
      if (!usedOld.has(ok) && ok.parentNode === oldParent) {
        oldParent.removeChild(ok);
      }
    }
    return;
  }

  const oldNodes = Array.from(oldParent.childNodes || []);
  const newNodes = Array.from(newParent.childNodes || []);
  const oldTexts = oldNodes.filter(n => n.nodeType === 3);
  const oldElems = oldNodes.filter(n => n.nodeType === 1);
  let textIdx = 0;
  let elemIdx = 0;
  const kept = new Set();
  const desired = [];
  for (const newN of newNodes) {
    if (newN.nodeType === 3) {
      if (textIdx < oldTexts.length) {
        const reuseT = oldTexts[textIdx++];
        if (reuseT.nodeValue !== newN.nodeValue) reuseT.nodeValue = newN.nodeValue;
        kept.add(reuseT);
        desired.push(reuseT);
      } else {
        desired.push(newN.cloneNode(true));
      }
    } else if (newN.nodeType === 1) {
      let matched = null;
      for (let j = elemIdx; j < oldElems.length; j++) {
        if (oldElems[j].tagName === newN.tagName) {
          matched = oldElems[j];
          elemIdx = j + 1;
          break;
        }
      }
      if (matched) {
        syncDomElement(matched, newN);
        kept.add(matched);
        desired.push(matched);
      } else {
        desired.push(newN.cloneNode(true));
      }
    } else {
      desired.push(newN.cloneNode(true));
    }
  }
  for (const oldN of oldNodes) {
    if (!kept.has(oldN) && oldN.parentNode === oldParent) {
      oldParent.removeChild(oldN);
    }
  }
  let cursor = oldParent.firstChild;
  for (const node of desired) {
    if (node === cursor) {
      cursor = cursor.nextSibling;
    } else {
      oldParent.insertBefore(node, cursor);
    }
  }
}

function syncDomElement(oldEl, newEl) {
  if (oldEl.tagName === "DETAILS" && newEl.tagName === "DETAILS") {
    if (
      (oldEl.classList?.contains("all-regions-fold") || oldEl.classList?.contains("allreg-fold"))
      && (oldEl.dataset?.loaded === "1" || oldEl.dataset?.inflightKey || oldEl.querySelector?.(".btn-retry-allreg"))
    ) {
      return;
    }
    const wasOpen = Boolean(oldEl.open || oldEl.hasAttribute?.("open"));
    syncElementAttrs(oldEl, newEl, wasOpen);
    syncDomChildren(oldEl, newEl);
    if (wasOpen) {
      oldEl.open = true;
      if (!oldEl.hasAttribute?.("open")) oldEl.setAttribute?.("open", "");
    }
    return;
  }
  if (
    oldEl.classList?.contains("edition-allreg-group")
    && newEl.classList?.contains("edition-allreg-group")
    && oldEl.querySelector?.('.all-regions-fold[data-loaded="1"], .all-regions-fold[data-inflight-key], .all-regions-fold .btn-retry-allreg')
  ) {
    return;
  }
  if (
    (oldEl.classList?.contains("card-cover") && newEl.classList?.contains("card-cover"))
    || (oldEl.classList?.contains("detail-cover-box") && newEl.classList?.contains("detail-cover-box"))
  ) {
    const newSrc = newEl.querySelector?.("img")?.getAttribute("src") || "";
    const oldImg = oldEl.querySelector?.("img");
    const oldSrc = oldEl.dataset?.imgFallback || oldImg?.dataset?.origSrc || oldImg?.getAttribute("src") || "";
    if (newSrc && oldSrc === newSrc) {
      return;
    }
  }
  if (
    oldEl.classList?.contains("card-title-row")
    && newEl.classList?.contains("card-title-row")
    && oldEl.dataset?.imgFallback
  ) {
    const oldA = oldEl.querySelector?.("a.card-title");
    const newA = newEl.querySelector?.("a.card-title");
    if (oldA && newA) {
      syncDomElement(oldA, newA);
      return;
    }
  }
  if (
    oldEl.tagName === "IMG"
    && newEl.tagName === "IMG"
    && (
      oldEl.getAttribute("src") === newEl.getAttribute("src")
      || (oldEl.dataset?.origSrc && oldEl.dataset.origSrc === newEl.getAttribute("src"))
      || (oldEl.dataset?.failedIcon === "1" && oldEl.getAttribute("src") === newEl.getAttribute("src"))
    )
  ) {
    return;
  }
  if (typeof oldEl.outerHTML === "string" && typeof newEl.outerHTML === "string" && oldEl.outerHTML === newEl.outerHTML) {
    return;
  }
  syncElementAttrs(oldEl, newEl, false);
  const oldKids = oldEl.children || [];
  const newKids = newEl.children || [];
  if (oldKids.length === 0 && newKids.length === 0) {
    const nextTxt = newEl.textContent ?? "";
    if (oldEl.childNodes.length === 1 && oldEl.firstChild.nodeType === 3) {
      if (oldEl.firstChild.nodeValue !== nextTxt) oldEl.firstChild.nodeValue = nextTxt;
    } else if (oldEl.textContent !== nextTxt) {
      oldEl.textContent = nextTxt;
    }
    return;
  }
  syncDomChildren(oldEl, newEl);
}

function patchDomChildrenInPlace(liveRoot, nextHtml) {
  const frag = parseHtmlToContainer(nextHtml);
  syncDomChildren(liveRoot, frag);
}

function setCatalogCountHtml(nextHtml) {
  const el = $("#cat-count");
  if (!el || el._lastCountHtml === nextHtml) return;
  el.innerHTML = nextHtml;
  el._lastCountHtml = nextHtml;
}

function setCatalogResultsHtml(nextHtml, sig) {
  const el = $("#cat-results");
  if (!el) return;
  const layoutKey = sig ? sig.split("|").slice(0, 3).join("|") : "";
  if (layoutKey && el._renderedLayoutKey === layoutKey && (el.children?.length || 0) > 0) {
    if (el._lastResultsHtml === nextHtml) return;
    patchDomChildrenInPlace(el, nextHtml);
    el._renderedSig = sig;
    el._lastResultsHtml = nextHtml;
    return;
  }
  el.innerHTML = nextHtml;
  el._renderedSig = sig || "";
  el._renderedLayoutKey = layoutKey;
  el._lastResultsHtml = nextHtml;
}

/* ==================== STRICT REGIONAL SORTING (WORKS & RELEASES) ==================== */

function bestWorkPriceInfo(w, getSteamOff, getMsOff) {
  const steamExcluded = Boolean(ACTIVE_FACETS?.xstores?.has("steam"));
  const posStores = ACTIVE_FACETS?.stores;
  const sortMode = ACTIVE_FACETS?.sort || "prestige";
  const preferMs = Boolean(posStores?.size && !posStores.has("steam")) || steamExcluded;
  const sOff = !steamExcluded ? getSteamOff(w) : null;
  const mOff = getMsOff(w);
  const sInf = sOff ? getSteamRegionInfo(sOff[0], activeRegion, sOff[1]) : null;
  const mInf = mOff ? getMultiStoreOfferInfo(mOff[0], mOff[1], activeRegion, mOff[2]) : null;
  if (preferMs || !sInf) return mInf;
  if (!mInf) return sInf;
  if (sortMode === "disc_desc") {
    const sd = sInf.status === "live" ? (sInf.discPct ?? 0) : 0;
    const md = (mInf.localStatus ?? mInf.status) === "live" ? (mInf.discPct ?? 0) : 0;
    return md > sd ? mInf : sInf;
  }
  if (sortMode === "price_asc" || sortMode === "price_desc") {
    const sc = approxCnyComparable(sInf);
    const mc = approxCnyComparable(mInf);
    if (mc !== null && sc !== null) return (sortMode === "price_asc" ? mc < sc : mc > sc) ? mInf : sInf;
    if (mc !== null) return mInf;
  }
  return sInf;
}

function releasePriceInfo(rel) {
  if (!rel) return null;
  if (rel.store === "steam") return getSteamRegionInfo(rel.extId, activeRegion, rel.saleCode);
  return getMultiStoreOfferInfo(rel.store, rel.extId, activeRegion, rel.saleCode);
}

function sortWorks(list, mode, getVers = w => w.ownVers, getSteamOff = w => pickBestSteamOfferFromList(w.stAll, activeRegion, mode), getMsOff = w => pickBestMsOfferFromList(w.msAll, activeRegion, mode)) {
  const copy = [...list];
  if (mode === "disc_desc") {
    copy.sort((a, b) => {
      const ia = bestWorkPriceInfo(a, getSteamOff, getMsOff);
      const ib = bestWorkPriceInfo(b, getSteamOff, getMsOff);
      const da = ia?.status === "live" ? (ia.discPct ?? 0) : 0;
      const db = ib?.status === "live" ? (ib.discPct ?? 0) : 0;
      if ((db > 0) !== (da > 0)) return (db > 0 ? 1 : 0) - (da > 0 ? 1 : 0);
      if (db !== da) return db - da;
      const pa = getWorkRankScore(a);
      const pb = getWorkRankScore(b);
      if (pb !== pa) return pb - pa;
      return (approxCnyComparable(ia) ?? 9e12) - (approxCnyComparable(ib) ?? 9e12);
    });
  } else if (mode === "price_asc" || mode === "price_desc") {
    const dir = mode === "price_asc" ? 1 : -1;
    const infos = new Map(copy.map(w => [w.id, bestWorkPriceInfo(w, getSteamOff, getMsOff)]));
    const curScales = new Set(
      [...infos.values()]
        .filter(i => regComparableVal(i) !== null && i?.priceKind !== "free")
        .map(i => {
          const u = resolvePriceUnitMeta(i);
          return `${u.curCode}:${u.whole ? 1 : 0}`;
        })
    );
    const useHomogeneous = curScales.size <= 1;
    copy.sort((a, b) => {
      const ia = infos.get(a.id);
      const ib = infos.get(b.id);
      const va = useHomogeneous ? regComparableVal(ia) : approxCnyComparable(ia);
      const vb = useHomogeneous ? regComparableVal(ib) : approxCnyComparable(ib);
      if ((va !== null) !== (vb !== null)) return (va !== null ? 0 : 1) - (vb !== null ? 0 : 1);
      if (va !== vb) return dir * ((va ?? 0) - (vb ?? 0));
      return getWorkRankScore(b) - getWorkRankScore(a);
    });
  } else if (mode === "acq_desc" || mode === "acq_asc") {
    const dir = mode === "acq_desc" ? "desc" : "asc";
    const isSwitchOnly = copy.some(w => {
      const vs = getVers(w);
      return vs.length > 0 && vs.every(v => v[0] === "nintendo_eshop" && v[5] != null);
    }) && copy.every(w => {
      const vs = getVers(w);
      return !vs.length || vs.every(v => v[0] === "nintendo_eshop" && v[5] != null);
    });
    const dates = new Map(copy.map(w => [w, versionAcqSortTuple(getVers(w), dir, isSwitchOnly)]));
    copy.sort((a, b) => {
      const ta = dates.get(a);
      const tb = dates.get(b);
      return ta[0] - tb[0] || ta[1] - tb[1] || ta[2] - tb[2] || (b.wins - a.wins) || cmpZh(a.title, b.title);
    });
  } else if (mode === "newest") {
    copy.sort((a, b) => Number(!a.year) - Number(!b.year) || (b.year ?? 0) - (a.year ?? 0) || cmpZh(a.title, b.title));
  } else if (mode === "oldest") {
    copy.sort((a, b) => Number(!a.year) - Number(!b.year) || (a.year ?? 0) - (b.year ?? 0) || cmpZh(a.title, b.title));
  } else if (mode === "rating") {
    copy.sort((a, b) => getWorkRatingScore(b) - getWorkRatingScore(a) || cmpZh(a.title, b.title) || a.id.localeCompare(b.id));
  } else if (mode === "reach") {
    copy.sort((a, b) => ((a.reachTier || 0) > 0 ? 0 : 1) - ((b.reachTier || 0) > 0 ? 0 : 1) || (b.reachScore ?? -1) - (a.reachScore ?? -1) || cmpZh(a.title, b.title) || a.id.localeCompare(b.id));
  } else if (mode === "dur_asc" || mode === "dur_desc") {
    const dir = mode === "dur_asc" ? 1 : -1;
    copy.sort((a, b) => {
      const ta = workDurSortTuple(a, dir);
      const tb = workDurSortTuple(b, dir);
      return ta[0] - tb[0] || ta[1] - tb[1] || ta[2] - tb[2] || cmpZh(a.title, b.title);
    });
  } else if (mode === "awards") {
    copy.sort((a, b) => (b.wins * 5 + b.noms) - (a.wins * 5 + a.noms) || (b.ownVers.length ? 1 : 0) - (a.ownVers.length ? 1 : 0) || getWorkRankScore(b) - getWorkRankScore(a) || cmpZh(a.title, b.title));
  } else if (mode === "consensus") {
    const consScore = w => {
      const craftMax = w.domCounts ? Math.max(...[1, 2, 3, 4, 5, 6].map(i => w.domCounts[i] ?? 0)) : 0;
      const multiCnt = w.domCounts ? w.domCounts.filter(c => c >= 2).length : 0;
      return [craftMax >= 2 ? 1 : (w.maxDomOrgs >= 2 ? 0 : -1), Math.max(craftMax, w.maxDomOrgs ?? 0), multiCnt, w.seriesIds.length, w.wins * 5 + w.noms];
    };
    copy.sort((a, b) => {
      const sa = consScore(a), sb = consScore(b);
      for (let i = 0; i < sa.length; i++) if (sb[i] !== sa[i]) return sb[i] - sa[i];
      return cmpZh(a.title, b.title);
    });
  } else if (mode === "title") {
    copy.sort((a, b) => cmpZh(a.title, b.title));
  } else {
    copy.sort((a, b) => getWorkRankScore(b) - getWorkRankScore(a) || (b.wins * 5 + b.noms) - (a.wins * 5 + a.noms) || cmpZh(a.title, b.title));
  }
  return copy;
}

function sortReleases(list, mode) {
  const copy = [...list];
  const kindPrio = { game: 0, dlc_substantive: 1, dlc: 1, soundtrack: 2, bundle: 2, dlc_minor: 3, demo: 4, other: 5 };
  if (mode === "disc_desc") {
    copy.sort((a, b) => {
      const ia = releasePriceInfo(a);
      const ib = releasePriceInfo(b);
      const da = ia?.status === "live" ? (ia.discPct ?? 0) : 0;
      const db = ib?.status === "live" ? (ib.discPct ?? 0) : 0;
      if ((db > 0) !== (da > 0)) return (db > 0 ? 1 : 0) - (da > 0 ? 1 : 0);
      if (db !== da) return db - da;
      const pa = a.primaryWork ? getWorkRankScore(a.primaryWork) : -1;
      const pb = b.primaryWork ? getWorkRankScore(b.primaryWork) : -1;
      return pb - pa || (approxCnyComparable(ia) ?? 9e12) - (approxCnyComparable(ib) ?? 9e12);
    });
  } else if (mode === "price_asc" || mode === "price_desc") {
    const dir = mode === "price_asc" ? 1 : -1;
    const infos = new Map(copy.map(r => [r.id, releasePriceInfo(r)]));
    const curScales = new Set(
      [...infos.values()]
        .filter(i => regComparableVal(i) !== null && i?.priceKind !== "free")
        .map(i => {
          const u = resolvePriceUnitMeta(i);
          return `${u.curCode}:${u.whole ? 1 : 0}`;
        })
    );
    const useHomogeneous = curScales.size <= 1;
    copy.sort((a, b) => {
      const ia = infos.get(a.id);
      const ib = infos.get(b.id);
      const va = useHomogeneous ? regComparableVal(ia) : approxCnyComparable(ia);
      const vb = useHomogeneous ? regComparableVal(ib) : approxCnyComparable(ib);
      if ((va !== null) !== (vb !== null)) return (va !== null ? 0 : 1) - (vb !== null ? 0 : 1);
      if (va !== vb) return dir * ((va ?? 0) - (vb ?? 0));
      return cmpZh(a.name, b.name);
    });
  } else if (mode === "rating") {
    copy.sort((a, b) => computeReleaseRatingScore(b) - computeReleaseRatingScore(a) || (b.scnt ?? 0) - (a.scnt ?? 0) || cmpZh(a.name, b.name));
  } else if (mode === "reach") {
    const relReachTup = r => {
      const w = r.primaryWork;
      return [kindPrio[r.kind] ?? 9, (w?.reachTier || 0) > 0 ? 0 : 1, -(w?.reachScore ?? -1)];
    };
    copy.sort((a, b) => {
      const ta = relReachTup(a), tb = relReachTup(b);
      return ta[0] - tb[0] || ta[1] - tb[1] || ta[2] - tb[2] || cmpZh(a.name, b.name);
    });
  } else if (mode === "dur_asc" || mode === "dur_desc") {
    const dir = mode === "dur_asc" ? 1 : -1;
    const activeDurs = ACTIVE_FACETS?.durs?.size ? ACTIVE_FACETS.durs : null;
    const relDurTup = r => {
      if (r.kind !== "game") return [4, kindPrio[r.kind] ?? 9, 0];
      const w = pickReleasePlaytimeWork(r, activeDurs, dir);
      return w ? workDurSortTuple(w, dir) : [3, 0, 0];
    };
    copy.sort((a, b) => {
      const ta = relDurTup(a);
      const tb = relDurTup(b);
      return ta[0] - tb[0] || ta[1] - tb[1] || ta[2] - tb[2] || cmpZh(a.name, b.name);
    });
  } else if (mode === "awards") {
    copy.sort((a, b) => {
      const pa = (a.primaryWork?.wins ?? 0) * 5 + (a.primaryWork?.noms ?? 0);
      const pb = (b.primaryWork?.wins ?? 0) * 5 + (b.primaryWork?.noms ?? 0);
      return (kindPrio[a.kind] ?? 9) - (kindPrio[b.kind] ?? 9) || pb - pa || (b.ownSt === "owned" ? 1 : 0) - (a.ownSt === "owned" ? 1 : 0) || (b.year ?? 0) - (a.year ?? 0);
    });
  } else if (mode === "acq_desc" || mode === "acq_asc") {
    const isDesc = mode === "acq_desc";
    const dir = isDesc ? -1 : 1;
    const isSwitchOnly = copy.some(r => r.store === "nintendo_eshop" && r.acqOrd != null)
      && copy.every(r => !r.ownSt || (r.store === "nintendo_eshop" && r.acqOrd != null));
    const effYmd = r => r.acqAt ? Number(r.acqAt.replaceAll("-", "")) : (r.acqOrd != null ? switchOrdComparableYmd(r.acqOrd, isSwitchOnly) : null);
    const ordFallback = isDesc ? -1 : 999999;
    copy.sort((a, b) => {
      const ea = effYmd(a);
      const eb = effYmd(b);
      const ba = ea != null ? 0 : a.acqOrd != null ? 1 : a.ownSt === "owned" ? 2 : 3;
      const bb = eb != null ? 0 : b.acqOrd != null ? 1 : b.ownSt === "owned" ? 2 : 3;
      if (ba !== bb) return ba - bb;
      if (ba === 0) return dir * (ea - eb) || dir * ((a.acqOrd ?? ordFallback) - (b.acqOrd ?? ordFallback)) || cmpZh(a.name, b.name);
      if (ba === 1) return dir * (a.acqOrd - b.acqOrd) || cmpZh(a.name, b.name);
      return cmpZh(a.name, b.name);
    });
  } else if (mode === "newest") {
    copy.sort((a, b) => Number(!a.year) - Number(!b.year) || (b.year ?? 0) - (a.year ?? 0) || cmpZh(a.name, b.name));
  } else if (mode === "oldest") {
    copy.sort((a, b) => Number(!a.year) - Number(!b.year) || (a.year ?? 0) - (b.year ?? 0) || cmpZh(a.name, b.name));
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
      return cmpZh(a.name, b.name);
    });
  } else if (mode === "title") {
    copy.sort((a, b) => cmpZh(a.name, b.name));
  } else {
    copy.sort((a, b) => {
      const pa = a.primaryWork ? getWorkRankScore(a.primaryWork) : -1;
      const pb = b.primaryWork ? getWorkRankScore(b.primaryWork) : -1;
      return (kindPrio[a.kind] ?? 9) - (kindPrio[b.kind] ?? 9) || pb - pa || (b.ownSt === "owned" ? 1 : 0) - (a.ownSt === "owned" ? 1 : 0) || (b.year ?? 0) - (a.year ?? 0);
    });
  }
  return copy;
}

/* ==================== 1. UNIFIED TWO-OBJECT BROWSER (WORKS & RELEASES) ==================== */

let ACTIVE_FACETS = null;

function regionMatchesStoreTab(code, storeTab = activeRegStoreFilter) {
  if (!storeTab) return true;
  if (storeTab === "steam") return STEAM_NATIVE_REGS.has(code);
  if (storeTab === "switch") return SWITCH_NATIVE_REGS.has(code);
  if (storeTab === "gog") return true;
  return true;
}

function renderRegionStoreTagsHtml(code) {
  const sNat = STEAM_NATIVE_REGS.has(code);
  const swNat = SWITCH_NATIVE_REGS.has(code);
  return `<span class="reg-plat-tags">` +
    `<span class="reg-plat-tag${sNat ? " is-native" : ""}" title="${sNat ? "Steam 官方本地定价区" : "Steam 按欧元区（EUR）定价"}">S</span>` +
    (swNat ? `<span class="reg-plat-tag is-native" title="Switch 官方直连商店区">NS</span>` : "") +
    `<span class="reg-plat-tag is-native" title="GOG 官方直连支持地区">G</span>` +
    `</span>`;
}

function formatRegionStoreNoteHtml(code = activeRegion) {
  const r = REGION_META[code] || REGION_META.cn;
  const steamPart = STEAM_NATIVE_REGS.has(code)
    ? `Steam 官方直连（${r.cur}）`
    : `Steam 按欧元区（EUR）计价`;
  const swCur = SWITCH_CUR_BY_REG[code] || r.cur;
  const switchPart = SWITCH_NATIVE_REGS.has(code)
    ? `Switch 官方直连（${swCur}）`
    : SWITCH_UNINTEGRATED_OFFICIAL.has(code)
      ? `Switch 已设本地商店，本站暂展示港服参考价`
      : `Switch 无本地商店，展示港服参考价`;
  return `<strong>${esc(r.name)}：</strong>${esc(steamPart)}，${esc(switchPart)}，GOG 官方直连。`;
}

function renderRegionPickerLists(filterQ = "") {
  const quickEl = $("#region-quick-grid");
  const allEl = $("#region-all-list");
  if (!quickEl || !allEl) return;
  $$("#region-store-tabs button[data-reg-store]").forEach(b => {
    b.classList.toggle("active", (b.dataset.regStore || "") === activeRegStoreFilter);
  });
  const noteEl = $("#region-store-note");
  if (noteEl) noteEl.innerHTML = formatRegionStoreNoteHtml(activeRegion);
  const allTitleEl = $("#region-pop-all-title");
  if (allTitleEl) {
    allTitleEl.textContent = activeRegStoreFilter === "steam"
      ? `Steam 官方定价区 (${STEAM_NATIVE_REGS.size})`
      : activeRegStoreFilter === "switch"
        ? `Switch 官方商店区 (${SWITCH_NATIVE_REGS.size})`
        : activeRegStoreFilter === "gog"
          ? `GOG 支持地区 (${REGION_TOTAL_COUNT})`
          : `所有地区 (${REGION_TOTAL_COUNT})`;
  }
  const q = normSearch(filterQ);
  const quickPool = QUICK_REGION_KEYS.filter(rk => regionMatchesStoreTab(rk, activeRegStoreFilter));
  quickEl.innerHTML = quickPool.map(rk => {
    const r = REGION_META[rk];
    return `<button type="button" class="reg-opt-btn${rk === activeRegion ? " active" : ""}" data-region="${esc(rk)}">
      <span>${esc(r.name)}</span><small>${esc(r.sym)}</small>
    </button>`;
  }).join("");
  const storeFiltered = GLOBAL_REGIONS_LIST.filter(r => regionMatchesStoreTab(r.code, activeRegStoreFilter));
  const filtered = q
    ? storeFiltered.filter(r => normSearch(`${r.name} ${r.code} ${r.cc} ${r.cur} ${r.sym} ${r.aliases || ""}`).includes(q))
    : storeFiltered;
  allEl.innerHTML = filtered.length
    ? filtered.map(r => `<button type="button" class="reg-opt-btn${r.code === activeRegion ? " active" : ""}" data-region="${esc(r.code)}">
        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.name)} <small>${esc(r.cur)}</small></span>${renderRegionStoreTagsHtml(r.code)}
      </button>`).join("")
    : `<div style="grid-column:1/-1;color:#94a3b8;font-size:0.75rem;padding:6px">没有找到匹配的地区</div>`;
}

function updateRegionUI() {
  const regMeta = REGION_META[activeRegion] || REGION_META.cn;
  const trigLbl = $("#region-trigger-label");
  if (trigLbl) trigLbl.textContent = `${regMeta.name} ${regMeta.sym}`;
  const allTitleEl = $("#region-pop-all-title");
  if (allTitleEl) allTitleEl.textContent = "所有地区";
  const regPop = $("#region-popover");
  if (regPop && !regPop.hidden) {
    renderRegionPickerLists($("#region-filter-q")?.value || "");
  }
  $("#f-reg-avail-label").textContent = "在售状态";
  $("#f-reg-deal-label").textContent = "价格优惠";
  $("#fpill-reg-live").textContent = "当前地区在售";
  $("#fpill-reg-live").title = `当前所选地区（${regMeta.name}）在售`;
  $("#fpill-reg-locked").textContent = "当前地区不可购买";
  $("#fpill-reg-locked").title = `其他地区有售，但当前所选地区（${regMeta.name}）暂不提供购买`;
  $("#fpill-reg-only").textContent = "仅当前地区在售";
  $("#fpill-reg-only").title = `已确认仅在当前所选地区（${regMeta.name}）在售`;

  if (CATALOG) {
    const s = CATALOG.stats;
    let unownedAwardedSaleCnt = null;
    if (!CATALOG_PARTIAL && LIVE?.steam && MAINSTREAM_WORKS.length && REGION_KEYS.includes(activeRegion)) {
      const cacheKey = `${activeRegion}:${LIVE_SALE_VER}`;
      if (UNOWNED_SALE_CNT_CACHE.key === cacheKey) {
        unownedAwardedSaleCnt = UNOWNED_SALE_CNT_CACHE.val;
      } else if (Object.keys(LIVE.steam).length > 0) {
        let cnt = 0;
        for (const w of MAINSTREAM_WORKS) {
          if (w.noms <= 0) continue;
          if (w.ownVers.some(v => v[0] === "steam")) continue;
          if (w.stAll.some(st => getSteamRegionInfo(st[0], activeRegion, st[1])?.priceKind === "sale")) cnt += 1;
        }
        unownedAwardedSaleCnt = cnt;
        UNOWNED_SALE_CNT_CACHE = { key: cacheKey, val: cnt };
      }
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
      ? `目录更新：${CATALOG.updated} · 价格更新于 ${liveStamp}`
      : `目录更新：${CATALOG.updated}`;
  }
  if (!$("#view-release")?.hidden) refreshLoadedAllRegionsFoldsInRoot($("#release-detail-container"));
  if (!$("#view-work")?.hidden) refreshLoadedAllRegionsFoldsInRoot($("#work-detail-container"));
}

function initCatalogFilters() {
  const srList = CATALOG.award_series_list ?? [];
  SERIES_SHORT_MAP = new Map(srList.map(sr => [sr.id, sr]));
  $("#f-award-series").innerHTML = `<option value="">全部 ${srList.length} 个奖项系列</option>` +
    srList.map(sr => `<option value="${esc(sr.id)}">${esc(sr.name)}</option>`).join("");

  const resSel = $("#f-resource");
  if (resSel && RES_SERIES_LIST.length) {
    const grpOrder = ["dev_talk", "design_essay", "monograph_canon", "connoisseur_pick", "showcase_direct"];
    resSel.innerHTML = `<option value="">全部 ${RES_SERIES_LIST.length} 个专题来源</option>` +
      grpOrder.map(gk => {
        const list = RES_SERIES_LIST.filter(s => s.group === gk && s.linked > 0);
        if (!list.length) return "";
        return `<optgroup label="${esc(RES_GROUP_LABELS[gk] || gk)}">` +
          list.map(s => `<option value="${esc(s.id)}">${esc(s.name)} (${fmtNum(s.linked)})</option>`).join("") +
          `</optgroup>`;
      }).join("");
  }

  const platEntries = Array.isArray(CATALOG.plat_counts) && CATALOG.plat_counts.length
    ? CATALOG.plat_counts
    : (() => {
        const m = new Map();
        for (const w of MAINSTREAM_WORKS) {
          for (const p of w.plats) m.set(p, (m.get(p) ?? 0) + 1);
        }
        return [...m.entries()].sort((a, b) => b[1] - a[1]);
      })();
  const sortedYears = Array.isArray(CATALOG.years) && CATALOG.years.length
    ? CATALOG.years
    : (() => {
        const ys = new Set();
        for (const w of MAINSTREAM_WORKS) if (w.year) ys.add(w.year);
        return [...ys].sort((a, b) => b - a);
      })();

  $("#f-system").innerHTML = `<option value="">全部系统</option>` +
    `<option value="__deck">Steam Deck 验证 / 可玩</option>` +
    platEntries.map(([p, c]) => `<option value="${esc(p)}">${esc(p)} (${fmtNum(c)})</option>`).join("");

  $("#f-genre").innerHTML = buildTaxonSelectOptionsHtml("main_cnt", "全部分类");
  const collTagSel = $("#coll-tag");
  if (collTagSel) collTagSel.innerHTML = buildTaxonSelectOptionsHtml("own_cnt", "全部分类");

  $("#f-year").innerHTML = `<option value="">全部发行年份</option>` +
    `<optgroup label="按年代分段">` +
    `<option value="decade:2020s">2020 年代 (2020–)</option>` +
    `<option value="decade:2010s">2010 年代 (2010–2019)</option>` +
    `<option value="decade:2000s">2000 年代 (2000–2009)</option>` +
    `<option value="decade:1990s">1990 年代 (1990–1999)</option>` +
    `<option value="decade:classic">1980 年代及更早</option>` +
    `</optgroup><optgroup label="具体年份">` +
    sortedYears.map(y => `<option value="${y}">${y} 年</option>`).join("") +
    `</optgroup>`;

  updateRegionUI();
}

function syncFacetControlsUI(f, mode) {
  syncSingleFacetMirrors(f);
  const regName = REGION_META[activeRegion].name;
  $("#cat-q").value = f.q;
  $("#cat-sort").value = f.sort;
  $("#cat-q").placeholder = mode === "releases"
    ? "搜索游戏、版本、DLC、原声带或商品编号…"
    : "搜索游戏名称、开发团队或关联版本…";

  const applyPillAria = (b, isInc, isExc, isResetPill = false) => {
    if (!b.dataset.baseLabel) b.dataset.baseLabel = (b.textContent || "").trim();
    b.classList.toggle("active", isInc);
    b.classList.toggle("is-exc", isExc);
    b.setAttribute("aria-pressed", isInc ? "true" : isExc ? "mixed" : "false");
    if (!isResetPill) {
      b.setAttribute("aria-label", isExc ? `排除：${b.dataset.baseLabel}` : isInc ? `包含：${b.dataset.baseLabel}` : b.dataset.baseLabel);
    }
  };

  $("#f-rkind-row").hidden = mode !== "releases";
  if (mode === "releases") {
    $$("#f-rkind-pills .fpill").forEach(b => {
      const rk = b.dataset.rkind;
      if (rk === "") applyPillAria(b, f.rkinds.size === 0 && f.xrkinds.size === 0, false, true);
      else applyPillAria(b, f.rkinds.has(rk), f.xrkinds.has(rk));
    });
  }

  $$("[data-works-only]").forEach(el => { el.hidden = mode !== "works"; });
  $("#f-include-vn").hidden = mode !== "works";
  $("#f-include-vn").classList.toggle("active", Boolean(f.incVn));
  $("#f-include-vn").setAttribute("aria-pressed", f.incVn ? "true" : "false");

  const facetSetPairs = {
    award: [f.awards, f.xawards],
    res: [f.resSet, f.xres],
    dur: [f.durs, f.xdurs],
    reach: [f.reaches, f.xreaches],
    store: [f.stores, f.xstores],
    prod: [f.prods, f.xprods],
    avail: [f.avails, f.xavails],
    lang: [f.langs, f.xlangs],
    drm: [f.drms, f.xdrms],
    deal: [f.deals, f.xdeals],
    own: [f.owns, f.xowns],
    mp: [f.mps, f.xmps],
  };
  for (const [key, [posSet, negSet]] of Object.entries(facetSetPairs)) {
    $$(`[data-facet="${key}"] .fpill`).forEach(b => {
      const v = b.dataset.val;
      if (v === "") applyPillAria(b, posSet.size === 0 && negSet.size === 0, false, true);
      else applyPillAria(b, posSet.has(v), negSet.has(v));
    });
  }
  $$("#facet-drawer .fpill[data-qual]").forEach(b => {
    const qk = b.dataset.qual;
    applyPillAria(b, f.quals.has(qk), f.xquals.has(qk));
  });
  $("#f-award-series").value = f.seriesSet.size === 1 ? firstSetVal(f.seriesSet) : "";
  $("#f-domain").value = f.doms.size === 1 ? firstSetVal(f.doms) : "";
  const fResEl = $("#f-resource");
  if (fResEl) {
    const onlyRes = f.resSet.size === 1 ? firstSetVal(f.resSet) : "";
    fResEl.value = onlyRes && !onlyRes.startsWith("grp:") ? onlyRes : "";
  }
  const fGenreEl = $("#f-genre");
  if (fGenreEl) {
    for (const opt of fGenreEl.options) {
      if (opt.dataset.baseLabel === undefined) opt.dataset.baseLabel = opt.textContent || "";
      if (!opt.value) {
        opt.textContent = f.genres.size >= 1
          ? `+ 继续叠加分类 / 视角 / 结构 / 题材（已选 ${f.genres.size} 项）`
          : "全部分类";
      } else if (f.genres.has(opt.value)) {
        opt.textContent = `✓ ${opt.dataset.baseLabel}`;
      } else if (f.xgenres.has(opt.value)) {
        opt.textContent = `✕ ${opt.dataset.baseLabel}`;
      } else {
        opt.textContent = opt.dataset.baseLabel;
      }
    }
    fGenreEl.value = "";
  }
  $("#f-year").value = f.years.size === 1 ? firstSetVal(f.years) : "";
  $("#f-system").value = f.systems.size === 1 ? firstSetVal(f.systems) : "";

  const fmtYearDisp = yrStr => yrStr === "decade:classic"
    ? "1980 年代及更早"
    : yrStr.startsWith("decade:")
      ? `${yrStr.slice(7).replace(/s$/, "")} 年代`
      : `${yrStr} 年`;
  const availMap = {
    live: `${regName}在售`,
    locked: `${regName}不可购买`,
    steam_unavail_alt: `Steam ${regName}买不到 · 他处可玩`,
    any_live: "任一地区在售",
    only_here: `仅${regName}在售`,
    retail_only: "实体版或套装",
    upcoming: "即将发售",
    delisted: "已下架",
    noprice: "无单独售价",
  };

  // Build active flippable & removable filter chips (both positive & excluded!)
  const chips = [];
  const pushSetChips = (posSet, negSet, fmtLabel) => {
    for (const v of posSet) {
      chips.push({
        label: fmtLabel(v),
        exc: false,
        flip: () => { posSet.delete(v); negSet.add(v); },
        clear: () => { posSet.delete(v); },
      });
    }
    for (const v of negSet) {
      chips.push({
        label: fmtLabel(v),
        exc: true,
        flip: () => { negSet.delete(v); posSet.add(v); },
        clear: () => { negSet.delete(v); },
      });
    }
  };

  if (mode === "releases") {
    pushSetChips(f.rkinds, f.xrkinds, rk => FACET_CHIP_LABELS.rkind[rk] || rk);
  }
  pushSetChips(f.awards, f.xawards, v => FACET_CHIP_LABELS.award[v] || v);
  pushSetChips(f.seriesSet, f.xseries, v => `奖项系列：${SERIES_SHORT_MAP.get(v)?.short || v}`);
  pushSetChips(f.gseriesSet, f.xgseries, v => `游戏系列：${GAME_SERIES_BY_ID.get(v)?.disp || v}`);
  pushSetChips(f.doms, f.xdoms, v => FACET_CHIP_LABELS.dom[v] || v);
  pushSetChips(f.quals, f.xquals, v => FACET_CHIP_LABELS.qual[v] || v);
  pushSetChips(f.resSet, f.xres, v => FACET_CHIP_LABELS.res[v] || `专题：${RES_SERIES_BY_ID.get(v)?.short || v}`);
  pushSetChips(f.genres, f.xgenres, v => {
    const tn = TAXON_BY_ID.get(v);
    if (!tn) return `类型：${v}`;
    const fLbl = FACET_CHIP_PREFIX[tn.facet] || "属性";
    return `${fLbl}：${tn.nameZh}`;
  });
  pushSetChips(f.years, f.xyears, v => `年份：${fmtYearDisp(v)}`);
  pushSetChips(f.durs, f.xdurs, v => `时长：${FACET_CHIP_LABELS.dur[v] || v}`);
  pushSetChips(f.reaches, f.xreaches, v => `知名度：${FACET_CHIP_LABELS.reach[v] || v}`);
  if (mode === "works" && f.incVn) {
    chips.push({ label: "显示更多视觉小说", exc: false, flip: null, clear: () => { f.incVn = false; } });
  }
  pushSetChips(f.stores, f.xstores, v => `渠道：${STORE_CHIP_LABELS[v] || CATALOG.stores[v] || v}`);
  pushSetChips(f.prods, f.xprods, v => FACET_CHIP_LABELS.prod[v] || v);
  pushSetChips(f.avails, f.xavails, v => availMap[v] || v);
  pushSetChips(f.langs, f.xlangs, v => FACET_CHIP_LABELS.lang[v] || v);
  pushSetChips(f.drms, f.xdrms, v => FACET_CHIP_LABELS.drm[v] || v);
  pushSetChips(f.deals, f.xdeals, v => `${regName} · ${FACET_CHIP_LABELS.deal[v] || v}`);
  pushSetChips(f.owns, f.xowns, v => FACET_CHIP_LABELS.own[v] || v);
  pushSetChips(f.mps, f.xmps, v => FACET_CHIP_LABELS.mp[v] || v);
  pushSetChips(f.systems, f.xsystems, v => `平台：${v === "__deck" ? "Steam Deck" : v}`);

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
      (f.q.trim() ? `<span class="active-chip"><button type="button" class="active-chip-flip" data-chip-idx="q">关键词：${esc(f.q.trim())}</button><button type="button" class="active-chip-del" data-chip-idx="q" aria-label="清除关键词">×</button></span>` : "") +
      chips.map((c, idx) => {
        const textLbl = c.exc ? `排除 · ${c.label}` : c.label;
        const flipTip = c.flip ? (c.exc ? "点击切换回「包含」" : "点击切换为「排除」") : "移除此筛选条件";
        return `<span class="active-chip${c.exc ? " is-exc" : ""}">` +
          `<button type="button" class="active-chip-flip" data-chip-flip="${c.flip ? idx : ""}" data-chip-idx="${c.flip ? "" : idx}" title="${esc(flipTip)}">${esc(textLbl)}</button>` +
          `<button type="button" class="active-chip-del" data-chip-idx="${idx}" title="移除此筛选条件" aria-label="移除">×</button>` +
        `</span>`;
      }).join("") +
      `<button type="button" class="active-chip-clear" data-chip-idx="all">清空全部</button>`;
    chipsBar.onclick = e => {
      const flipBtn = e.target.closest("[data-chip-flip]");
      if (flipBtn && flipBtn.dataset.chipFlip !== "") {
        chips[Number(flipBtn.dataset.chipFlip)]?.flip?.();
        pushFacetState();
        return;
      }
      const btn = e.target.closest("[data-chip-idx]");
      if (!btn || btn.dataset.chipIdx === "") return;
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

function canServeFromBootSubset(f, rawPage) {
  if (f.incVn || f.q.trim() || f.langs.size || f.xlangs.size || f.drms.size || f.xdrms.size) return false;
  if (
    f.awards.size || f.xawards.size || f.seriesSet.size || f.xseries.size
    || f.gseriesSet.size || f.xgseries.size || f.doms.size || f.xdoms.size
    || f.resSet.size || f.xres.size || f.genres.size || f.xgenres.size
    || f.years.size || f.xyears.size || f.durs.size || f.xdurs.size || f.reaches.size || f.xreaches.size || f.stores.size || f.xstores.size
    || f.prods.size || f.xprods.size || f.avails.size || f.xavails.size
    || f.deals.size || f.xdeals.size || f.owns.size || f.xowns.size
    || f.systems.size || f.xsystems.size || f.mps.size || f.xmps.size
    || f.xquals.size
  ) return false;
  if (f.quals.size === 1 && f.quals.has("has_desc")) {
    return DESC_WID_SET.size > 0 && [...DESC_WID_SET].every(id => WORK_BY_ID.has(id));
  }
  if (f.quals.size > 0) return false;
  const perPage = currentLayout === "grid" ? 36 : 50;
  const pNum = Math.max(1, Number(rawPage) || 1);
  const bootLimit = f.sort === "prestige"
    ? 180
    : (["awards", "rating", "reach", "consensus", "newest", "oldest"].includes(f.sort)
      ? 144
      : (["dur_asc", "dur_desc"].includes(f.sort) ? 72 : 0));
  return bootLimit > 0 && pNum * perPage <= bootLimit;
}

function isBootableWorksView(f, rawPage) {
  return CATALOG_PARTIAL && canServeFromBootSubset(f, rawPage);
}

async function renderUnifiedBrowser(viewName, params, seq = ROUTE_SEQ) {
  const { mode, f } = parseFacetsFromParams(viewName, params);
  objMode = mode;
  document.title = mode === "works" ? "游戏数据库" : "发行版本 · 游戏数据库";
  ACTIVE_FACETS = f;
  syncFacetControlsUI(f, mode);
  if (f.deals.has("low") || f.xdeals.has("low")) {
    const [live, lows] = await Promise.all([ensureStaticLiveLoaded(), ensurePriceLowsLoaded()]);
    if (seq !== ROUTE_SEQ) return;
    if (!live || !lows?.steam) throw new Error("价格记录加载失败");
  }

  const tokens = normSearch(f.q).split(/\s+/).filter(Boolean);
  if ((f.gseriesSet.size || f.xgseries.size) && !GAME_SERIES_DATA) {
    await ensureSeriesLoaded();
    if (seq !== ROUTE_SEQ) return;
    syncFacetControlsUI(f, mode);
    if (!GAME_SERIES_DATA) {
      setCatalogCountHtml("加载失败");
      setCatalogResultsHtml(
        `<div class="empty-state">页面数据加载失败，请检查网络后 <button type="button" class="btn-facets" style="margin-left:8px" data-retry-route="1">重新加载</button></div>`,
        "",
      );
      const box = $("#cat-results");
      if (box) {
        box._lastListSig = "";
        box.querySelector("[data-retry-route]")?.addEventListener("click", () => void route(true));
      }
      $("#cat-pagination").innerHTML = "";
      return;
    }
  }
  if ((f.genres.size || f.xgenres.size) && (!TAXONOMY || TAXON_BY_ID.size === 0)) {
    setCatalogCountHtml("正在加载分类目录…");
    await ensureTaxonomyLoaded();
    if (seq !== ROUTE_SEQ) return;
    if (!TAXONOMY || TAXON_BY_ID.size === 0) {
      setCatalogCountHtml("加载失败");
      setCatalogResultsHtml(
        `<div class="empty-state">分类目录加载失败，请检查网络后 <button type="button" class="btn-facets" style="margin-left:8px" data-retry-route="1">重新加载</button></div>`,
        "",
      );
      const box = $("#cat-results");
      if (box) {
        box._lastListSig = "";
        box.querySelector("[data-retry-route]")?.addEventListener("click", () => void route(true));
      }
      $("#cat-pagination").innerHTML = "";
      return;
    }
    const reparsed = parseFacetsFromParams(viewName, params);
    f.genres = reparsed.f.genres;
    f.xgenres = reparsed.f.xgenres;
    f.genre = reparsed.f.genre;
    syncFacetControlsUI(f, mode);
  }

  if (mode === "releases") {
    if (!RELEASES) {
      setCatalogCountHtml("正在加载发行版本…");
      await ensureReleasesLoaded();
      if (seq !== ROUTE_SEQ) return;
    }
    if (!BUNDLES_LOADED && canMatchSteamBundles(f)) {
      await ensureSteamBundlesLoaded();
      if (seq !== ROUTE_SEQ) return;
    }
  }

  const matchesOwnModeRel = (rel, om) => {
    if (om === "owned") return rel.ownSt === "owned";
    if (om === "unowned") return rel.ownSt !== "owned";
    if (om === "borrowed") return rel.ownSt === "borrowed_family";
    if (om === "share_any") return rel.ownSt === "owned" && rel.shareMode !== "none";
    if (om === "steam_family") return rel.ownSt === "owned" && rel.shareMode === "steam_family";
    if (om === "switch_card") return rel.ownSt === "owned" && rel.shareMode === "switch_virtual_card";
    if (om === "gog_drm_free") return rel.ownSt === "owned" && rel.shareMode === "gog_drm_free";
    return true;
  };
  const matchesStoreModeRel = (rel, stVal) => {
    if (stVal === "no_steam") return rel.store !== "steam";
    return rel.store === stVal;
  };
  const matchesProdModeRel = (rel, pVal) => {
    const isDlcPkg = Boolean((rel.prodFlags & 1) || rel.kind.startsWith("dlc"));
    const isMusicPkg = Boolean((rel.prodFlags & 2) || rel.kind === "soundtrack");
    const isCompPkg = Boolean((rel.prodFlags & 4) || rel.kind === "bundle");
    if (pVal === "dlc") return isDlcPkg;
    if (pVal === "game") return !isDlcPkg && !isMusicPkg && !isCompPkg;
    if (pVal === "comp") return isCompPkg;
    return true;
  };

  // Hoist invariant arrays, sets & per-render work memos outside the 160k release loop!
  const storesArr = f.stores.size > 0 ? [...f.stores] : null;
  const xstoresArr = f.xstores.size > 0 ? [...f.xstores] : null;
  const prodsArr = f.prods.size > 0 ? [...f.prods] : null;
  const xprodsArr = f.xprods.size > 0 ? [...f.xprods] : null;
  const ownsArr = f.owns.size > 0 ? [...f.owns] : null;
  const xownsArr = f.xowns.size > 0 ? [...f.xowns] : null;
  const systemsArr = f.systems.size > 0 ? [...f.systems] : null;
  const xsystemsArr = f.xsystems.size > 0 ? [...f.xsystems] : null;
  const yearsArr = f.years.size > 0 ? [...f.years] : null;
  const xyearsArr = f.xyears.size > 0 ? [...f.xyears] : null;
  const relNatureTags = [...f.genres].filter(t => t.startsWith("rel."));
  const xRelNatureTags = [...f.xgenres].filter(t => t.startsWith("rel."));
  const workOnlyGenres = new Set([...f.genres].filter(t => !t.startsWith("rel.")));
  const workOnlyXGenres = new Set([...f.xgenres].filter(t => !t.startsWith("rel.")));
  const hasPosWorkFilter = Boolean(f.awards.size || f.seriesSet.size || f.gseriesSet.size || f.doms.size || f.quals.size || f.resSet.size || workOnlyGenres.size || f.durs.size || f.reaches.size);
  const posWorkOnly = hasPosWorkFilter
    ? { ...f, genres: workOnlyGenres, xawards: new Set(), xseries: new Set(), xgseries: new Set(), xdoms: new Set(), xquals: new Set(), xres: new Set(), xgenres: new Set(), xdurs: new Set(), xreaches: new Set() }
    : null;
  const negWorkOnly = { ...f, xgenres: workOnlyXGenres };
  const hasNegWork = hasAnyNegWorkFilter(negWorkOnly);
  const hasStrictWorkOnlyPred = Boolean(
    f.awards.size || f.seriesSet.size || f.gseriesSet.size || f.doms.size || f.quals.size
    || f.resSet.size || workOnlyGenres.size || f.durs.size || f.reaches.size || f.xreaches.has("unknown")
  );
  const allowRefSwitchRel = !SWITCH_NATIVE_REGS.has(activeRegion) && f.stores.size === 1 && f.stores.has("nintendo_eshop");
  const obtainableMemo = new Map();
  const steamUnavailMemo = new Map();
  const workHasStoreMemo = (w, xs) => {
    const mk = `${xs}:${w.id}`;
    let res = obtainableMemo.get(mk);
    if (res === undefined) {
      res = hasObtainableStore(w, xs);
      obtainableMemo.set(mk, res);
    }
    return res;
  };
  const workSteamUnavailMemo = w => {
    let res = steamUnavailMemo.get(w.id);
    if (res === undefined) {
      res = isSteamUnavailableInReg(w, activeRegion);
      steamUnavailMemo.set(w.id, res);
    }
    return res;
  };

  const matchesReleaseAgainstFacets = (rel, tokList = tokens, checkRkinds = true) => {
    if (storesArr && !storesArr.some(st => matchesStoreModeRel(rel, st))) return false;
    if (checkRkinds) {
      if (f.rkinds.size > 0 && !f.rkinds.has(rel.kind) && !(rel.kind === "dlc" && f.rkinds.has("dlc_substantive"))) return false;
      for (const xrk of f.xrkinds) {
        if (rel.kind === xrk || (xrk === "dlc_substantive" && rel.kind === "dlc")) return false;
      }
    }
    if (prodsArr && !prodsArr.some(p => matchesProdModeRel(rel, p))) return false;
    if (xprodsArr) {
      for (const xp of xprodsArr) if (matchesProdModeRel(rel, xp)) return false;
    }
    if (ownsArr && !ownsArr.some(om => matchesOwnModeRel(rel, om))) return false;
    if (xownsArr) {
      for (const xom of xownsArr) if (matchesOwnModeRel(rel, xom)) return false;
    }
    if (yearsArr && !yearsArr.some(y => matchesYearFilter(rel.year, y))) return false;
    if (xyearsArr) {
      for (const xy of xyearsArr) if (matchesYearFilter(rel.year, xy)) return false;
    }
    if (systemsArr && !systemsArr.some(sys => sys === "__deck" ? (rel.deck === "verified" || rel.deck === "playable") : rel.systems.includes(sys))) return false;
    if (xsystemsArr) {
      for (const xsys of xsystemsArr) {
        if (xsys === "__deck" ? (rel.deck === "verified" || rel.deck === "playable") : rel.systems.includes(xsys)) return false;
      }
    }
    if ((f.mps.size || f.xmps.size) && !matchesMpSets(rel.mpPacked, f.mps, f.xmps)) return false;

    if (xstoresArr) {
      for (const xs of xstoresArr) {
        if (matchesStoreModeRel(rel, xs)) return false;
        if (rel.allWorks.length && rel.allWorks.some(w => workHasStoreMemo(w, xs))) return false;
        // Do not let unlinked releases/packs/DLCs with unverified Work identity claim `−Steam` exclusivity
        if (xs === "steam" && !rel.allWorks.length) return false;
      }
    }

    if (relNatureTags.length && !relNatureTags.every(rt => Boolean((rel.rtaxMask || 0) & (RTAX_BIT_BY_ID.get(rt) || 0)))) return false;
    if (xRelNatureTags.length && xRelNatureTags.some(rt => Boolean((rel.rtaxMask || 0) & (RTAX_BIT_BY_ID.get(rt) || 0)))) return false;

    if (hasPosWorkFilter) {
      if (f.durs.size > 0 && rel.kind !== "game") return false;
      if (!rel.allWorks.length || !rel.allWorks.some(w => matchesSingleWorkPreds(w, posWorkOnly, true))) return false;
    }
    if (hasNegWork && rel.allWorks.some(w => matchesNegWorkVeto(w, negWorkOnly))) return false;
    if (f.xreaches.has("unknown") && !rel.allWorks.length) return false;

    if (f.avails.size > 0 || f.xavails.size > 0 || f.deals.size > 0 || f.xdeals.size > 0) {
      const inf = releasePriceInfo(rel);
      const needRelSteamAlt = f.avails.has("steam_unavail_alt") || f.xavails.has("steam_unavail_alt");
      let isRelSteamAlt = false;
      if (needRelSteamAlt) {
        const isPlayableRelContent = rel.store !== "steam"
          && rel.kind !== "soundtrack"
          && rel.kind !== "demo"
          && rel.kind !== "other"
          && (rel.prodFlags & 2) === 0;
        const isRelOwnedOrLive = Boolean(
          (inf && (inf.status === "live" || inf.status === "retail_only"))
          || rel.ownSt === "owned"
          || rel.ownSt === "borrowed_family"
        );
        isRelSteamAlt = isPlayableRelContent
          && isRelOwnedOrLive
          && rel.allWorks.length > 0
          && rel.allWorks.some(w => workSteamUnavailMemo(w) && (!hasPosWorkFilter || matchesSingleWorkPreds(w, posWorkOnly, true)));
      }

      if (f.avails.size > 0 && ![...f.avails].some(a => a === "steam_unavail_alt" ? isRelSteamAlt : matchesAvailVal(inf, a))) {
        return false;
      }
      for (const xa of f.xavails) {
        if (xa === "steam_unavail_alt" ? isRelSteamAlt : matchesAvailVal(inf, xa)) return false;
      }
      const allowRef = allowRefSwitchRel && rel.store === "nintendo_eshop";
      if (f.deals.size > 0 && ![...f.deals].some(d => matchesDealVal(inf, d, allowRef))) return false;
      for (const xd of f.xdeals) {
        if (matchesDealVal(inf, xd, allowRef)) return false;
      }
    }

    if (tokList.length) {
      const hay = releaseSearchText(rel);
      if (!tokList.every(t => hay.includes(t))) return false;
    }
    return true;
  };

  if (objMode === "releases") {
    if ((hasPosWorkFilter || hasNegWork || f.sort === "reach" || f.sort === "rating") && !VN_LOADED && RELEASES.some(r => r.workIds?.length && r.allWorks.length < r.workIds.length)) {
      await ensureVnLoaded();
      if (seq !== ROUTE_SEQ) return;
    }
    const coreRelPool = (f.stores.size === 1 && !f.stores.has("no_steam"))
      ? (RELEASES_BY_STORE.get(firstSetVal(f.stores)) || [])
      : RELEASES;
    const filterReleasePool = poolList => poolList.filter(rel => matchesReleaseAgainstFacets(rel, tokens, true));

    const paintReleases = (filteredRel) => {
      const sortedRel = sortReleases(filteredRel, f.sort);
      const pg = paginateList(sortedRel, params.get("page"), currentLayout === "grid" ? 36 : 50);
      setCatalogCountHtml(`共 <strong>${fmtNum(pg.total)}</strong> 项发行版本`);
      const nextRelListHtml = pg.slice.length
        ? (currentLayout === "grid"
          ? `<div class="cards-grid">${pg.slice.map(renderReleaseCard).join("")}</div>`
          : renderReleaseTable(pg.slice))
        : `<div class="empty-state">没有找到符合条件的发行版本。</div>`;
      const relListSig = pg.slice.length ? `rel|${currentLayout}|0|${pg.slice.map(r => r.id).join(",")}` : "";
      setCatalogResultsHtml(nextRelListHtml, relListSig);
      renderPagination($("#cat-pagination"), pg.page, pg.totalPages, nextP => {
        const next = facetsToParams(f, "releases");
        next.set("page", String(nextP));
        navigate("releases", next, false);
      });
      const hasPriceOrAvailFilter = Boolean(f.deals.size || f.xdeals.size || f.avails.size || f.xavails.size || f.sort === "price_asc" || f.sort === "price_desc" || f.sort === "disc_desc");
      const visSteamIds = pg.slice.filter(r => r.store === "steam" && r.extId).map(r => String(r.extId));
      const visSwitchIds = pg.slice.filter(r => r.store === "nintendo_eshop" && r.extId).slice(0, 12).map(r => String(r.extId));
      const visGogIds = pg.slice.filter(r => r.store === "gog" && r.extId).slice(0, 12).map(r => String(r.extId));
      if (hasPriceOrAvailFilter) {
        const savedDeals = f.deals, savedXDeals = f.xdeals, savedAvails = f.avails, savedXAvails = f.xavails;
        f.deals = new Set(); f.xdeals = new Set(); f.avails = new Set(); f.xavails = new Set();
        try {
          const effSReg = effSteamLiveReg(activeRegion);
          const needSteamCold = (!REGION_KEYS.includes(effSReg) || f.rkinds.has("bundle")) && !f.xstores.has("steam") && visSteamIds.length < 36;
          const needSwitchCold = !f.xstores.has("nintendo_eshop") && !["hk", "jp", "us"].includes(activeRegion) && visSwitchIds.length < 12;
          const needGogCold = !f.xstores.has("gog") && !["cn", "us"].includes(activeRegion) && visGogIds.length < 12;
          if (needSteamCold || needSwitchCold || needGogCold) {
            for (const r of coreRelPool) {
              if (!r.extId) continue;
              if (r.store === "steam" && needSteamCold && visSteamIds.length < 60) {
                const k = String(r.extId).toLowerCase();
                const uncached = !REGION_KEYS.includes(effSReg) ? !LIVE_EXTRA_REGIONS.has(`${k}:${effSReg}`) : !LIVE?.steam?.[k];
                if (uncached && !visSteamIds.includes(String(r.extId)) && matchesReleaseAgainstFacets(r, tokens, true)) {
                  visSteamIds.push(String(r.extId));
                }
              } else if (r.store === "nintendo_eshop" && needSwitchCold && visSwitchIds.length < 12) {
                const extK = String(r.extId);
                if (!getFreshLiveMsRec("nintendo_eshop", extK, activeRegion) && !visSwitchIds.includes(extK) && matchesReleaseAgainstFacets(r, tokens, true)) {
                  visSwitchIds.push(extK);
                }
              } else if (r.store === "gog" && needGogCold && visGogIds.length < 12) {
                const extK = String(r.extId);
                if (!getFreshLiveMsRec("gog", extK, activeRegion) && !visGogIds.includes(extK) && matchesReleaseAgainstFacets(r, tokens, true)) {
                  visGogIds.push(extK);
                }
              }
              if ((!needSteamCold || visSteamIds.length >= 60) && (!needSwitchCold || visSwitchIds.length >= 12) && (!needGogCold || visGogIds.length >= 12)) break;
            }
          }
        } finally {
          f.deals = savedDeals; f.xdeals = savedXDeals; f.avails = savedAvails; f.xavails = savedXAvails;
        }
      }
  const effSRegRel = effSteamLiveReg(activeRegion);
  const isCoreSteamRel = REGION_KEYS.includes(effSRegRel);
  const hasStaticLiveRel = Boolean(LIVE?.steam && Object.keys(LIVE.steam).length);
  const needEdgeSteamRel = visSteamIds.filter(id => !isCoreSteamRel || String(id).startsWith("b:") || (OVERLAYS_SETTLED && (!hasStaticLiveRel || !LIVE?.steam?.[String(id)])));
  if (needEdgeSteamRel.length) {
    void fetchEdgeLiveItems(needEdgeSteamRel, false, false);
  }
  const needEdgeSwRel = !["cn", "hk", "jp", "us"].includes(activeRegion) || (OVERLAYS_SETTLED && !(MULTISTORE_PRICES?.switch && Object.keys(MULTISTORE_PRICES.switch).length));
  const needEdgeGogRel = !["cn", "us"].includes(activeRegion) || (OVERLAYS_SETTLED && !(MULTISTORE_PRICES?.gog && Object.keys(MULTISTORE_PRICES.gog).length));
      if (visSwitchIds.length && needEdgeSwRel) void fetchEdgeMultiStoreItems("nintendo_eshop", visSwitchIds, false);
      if (visGogIds.length && needEdgeGogRel) void fetchEdgeMultiStoreItems("gog", visGogIds, false);
    };

    // Instant 0ms synchronous render of core releases
    paintReleases(filterReleasePool(coreRelPool));
    lastListHash = location.hash || "#releases";

    // Progressive expansion across full 307k+ Steam shards & federated multi-store live search
    if (f.q.trim() && !hasStrictWorkOnlyPred) {
      void (async () => {
        const extraItems = await searchFullSteamUniverse(f.q.trim());
        if (seq !== ROUTE_SEQ || !extraItems.length) return;
        const matchedExtra = filterReleasePool(extraItems);
        if (matchedExtra.length) {
          paintReleases([...filterReleasePool(coreRelPool), ...matchedExtra]);
        }
      })();
    }
    return;
  }

  // Works Mode ("作品")
  const canBootSubset = canServeFromBootSubset(f, params.get("page"));
  const isBootableView = CATALOG_PARTIAL && canBootSubset;
  const usingBootSubset = isBootableView;
  const needsSeriesNow = Boolean((tokens.length || f.gseries) && !GAME_SERIES_DATA);
  if ((CATALOG_PARTIAL && !isBootableView) || needsSeriesNow) {
    if (CATALOG_PARTIAL && !isBootableView) setCatalogCountHtml("正在加载完整作品目录…");
    await Promise.all([
      (CATALOG_PARTIAL && !isBootableView) ? ensureFullCatalogLoaded() : Promise.resolve(),
      needsSeriesNow ? ensureSeriesLoaded() : Promise.resolve(),
    ]);
    if (seq !== ROUTE_SEQ) return;
  }
  if (!CATALOG_PARTIAL && !hasScoringConfig()) {
    void ensureScoringConfigLoaded().then(cfg => {
      if (cfg && ROUTE_SEQ > 0) void route(true);
    }).catch(() => {});
  }
  const needVnByTag = [...f.genres].some(t => t === "visual_novel" || t.startsWith("vn."));
  const needFetchVnForDesc = f.quals.has("has_desc") && !CATALOG_PARTIAL && !VN_LOADED && [...DESC_WID_SET].some(id => !WORK_BY_ID.has(id));
  if ((f.incVn || needVnByTag || needFetchVnForDesc) && !VN_LOADED) {
    setCatalogCountHtml("正在加载更多视觉小说…");
    await ensureVnLoaded();
    if (seq !== ROUTE_SEQ) return;
  }
  const hasLoadedSpecDescWork = f.quals.has("has_desc") && VN_LOADED && [...DESC_WID_SET].some(id => WORK_BY_ID.get(id)?.tier === "specialist_vn");
  const effIncVn = Boolean(f.incVn || needVnByTag || hasLoadedSpecDescWork);

  const isRelScoped = Boolean(
    f.stores.size || f.xstores.size || f.prods.size || f.xprods.size || f.avails.size || f.xavails.size
    || f.deals.size || f.xdeals.size || f.owns.size || f.xowns.size || f.systems.size || f.xsystems.size
    || f.mps.size || f.xmps.size
  );
  const matchedVersMap = new Map();
  const matchedSteamOffMap = new Map();
  const matchedMsOffMap = new Map();
  const pool = effIncVn
    ? ALL_WORKS
    : (usingBootSubset && !CATALOG_PARTIAL && BOOT_WORKS_SUBSET ? BOOT_WORKS_SUBSET : MAINSTREAM_WORKS);

  const filteredWorks = pool.filter(w => {
    if (w.isNonGame) return false;
    if (!matchesSingleWorkPreds(w, f)) return false;
    const relRes = matchWorkReleases(w, f, activeRegion);
    if (!relRes.ok) return false;
    if (isRelScoped) {
      matchedVersMap.set(w.id, relRes.vers);
      if (relRes.scopedOffer) {
        matchedSteamOffMap.set(w.id, relRes.steamOff ?? null);
        matchedMsOffMap.set(w.id, relRes.msOff ?? null);
      }
    }
    if (tokens.length) {
      const hay = workSearchText(w);
      if (!tokens.every(t => hay.includes(t))) {
        const wSers = WORK_SERIES_MAP.get(w.id);
        const serHit = Boolean(
          wSers?.length
          && tokens.every(t => wSers.some(s => s.zh && !/^series:(?:igdb|wd|fran|vn)-/.test(s.id) && s.zh.toLowerCase().includes(t)))
        );
        if (!serHit) return false;
      }
    }
    return true;
  });

  const getVers = w => matchedVersMap.has(w.id) ? matchedVersMap.get(w.id) : w.ownVers;
  const getSteamOff = w => matchedSteamOffMap.has(w.id)
    ? matchedSteamOffMap.get(w.id)
    : (!f.xstores.has("steam") ? pickBestSteamOfferFromList(w.stAll, activeRegion, f.sort) : null);
  const getMsOff = w => matchedMsOffMap.has(w.id)
    ? matchedMsOffMap.get(w.id)
    : pickBestMsOfferFromList(w.msAll, activeRegion, f.sort);
  const showAcqOnCards = f.sort === "acq_desc" || f.sort === "acq_asc";
  const showOwnedPrice = Boolean(f.deals.size || f.avails.size || f.sort === "disc_desc" || f.sort === "price_asc" || f.sort === "price_desc");

  const sortedWorks = sortWorks(filteredWorks, f.sort, getVers, getSteamOff, getMsOff);
  const perPage = currentLayout === "grid" ? 36 : 50;
  const pg = paginateList(sortedWorks, params.get("page"), perPage);
  const bootWorksTotal = CATALOG?.stats?.mainstream_games ?? CATALOG?.stats?.mainstream_works;
  const displayTotal = (usingBootSubset && f.quals.size === 0 && bootWorksTotal)
    ? bootWorksTotal
    : pg.total;
  const displayTotalPages = Math.max(1, Math.ceil(displayTotal / perPage));
  const matchedSeriesHits = f.q.trim() ? findMatchingGameSeries(f.q.trim(), 4) : [];
  const seriesBannerHtml = matchedSeriesHits.length
    ? `<div class="series-match-banner">
        <strong>匹配游戏系列：</strong>
        ${matchedSeriesHits.map(s => `<a class="series-match-chip" href="#series?id=${encodeURIComponent(s.id)}">《${esc(s.disp)}》系列（${s.allWorkSet.size} 部）→</a>`).join("")}
      </div>`
    : "";
  if (f.q.trim() && !PEOPLE_INDEX_DATA) {
    const qSnap = f.q.trim();
    const hSnap = location.hash || "";
    void ensurePeopleIndexLoaded().then(loaded => {
      if (loaded && seq === ROUTE_SEQ && (location.hash || "") === hSnap && findMatchingPeople(qSnap, 1).length) {
        void renderUnifiedBrowser(viewName, params, seq);
      }
    });
  }
  const matchedPeopleHits = f.q.trim() ? findMatchingPeople(f.q.trim(), 5) : [];
  const peopleBannerHtml = matchedPeopleHits.length
    ? `<div class="people-match-banner">
        <strong>匹配创作者：</strong>
        ${matchedPeopleHits.map(p => `<a class="people-match-chip" href="#person?id=${encodeURIComponent(p.id)}">${esc(p.disp)}${p.sub ? ` (${esc(p.sub)})` : ""} · ${p.totW} 部 →</a>`).join("")}
      </div>`
    : "";
  setCatalogCountHtml(`共 <strong>${fmtNum(displayTotal)}</strong> 部作品`);
  const nextWorksListHtml = seriesBannerHtml + peopleBannerHtml + (pg.slice.length
    ? (currentLayout === "grid"
      ? `<div class="cards-grid">${pg.slice.map(w => renderGameCard(w, matchedVersMap.has(w.id) ? matchedVersMap.get(w.id) : null, showAcqOnCards, showOwnedPrice, getSteamOff(w), getMsOff(w), f.sort === "acq_asc" ? "asc" : "desc")).join("")}</div>`
      : renderGameTable(pg.slice, getVers, getSteamOff, getMsOff))
    : `<div class="empty-state">没有找到符合条件的作品。</div>`);
  const worksListSig = pg.slice.length
    ? `works|${currentLayout}|${seriesBannerHtml ? "1" : "0"}${peopleBannerHtml ? "1" : "0"}|${pg.slice.map(w => w.id).join(",")}`
    : "";
  setCatalogResultsHtml(nextWorksListHtml, worksListSig);

  renderPagination($("#cat-pagination"), pg.page, displayTotalPages, nextP => {
    const next = facetsToParams(f, "works");
    next.set("page", String(nextP));
    navigate("works", next, false);
  });
  lastListHash = location.hash || "#works";
  const visWorkSteamIds = !f.xstores.has("steam")
    ? pg.slice.map(w => getSteamOff(w)?.[0]).filter(Boolean).map(String)
    : [];
  const visSwIds = pg.slice.map(w => getMsOff(w)).filter(m => m?.[0] === "nintendo_eshop").slice(0, 12).map(m => String(m[1]));
  const visGgIds = pg.slice.map(w => getMsOff(w)).filter(m => m?.[0] === "gog").slice(0, 12).map(m => String(m[1]));
  const hasWorkPricePred = Boolean(f.deals.size || f.xdeals.size || f.avails.size || f.xavails.size || f.sort === "price_asc" || f.sort === "price_desc" || f.sort === "disc_desc");
  if (hasWorkPricePred) {
    const effSRegW = effSteamLiveReg(activeRegion);
    const needSteamColdW = !f.xstores.has("steam") && !REGION_KEYS.includes(effSRegW) && visWorkSteamIds.length < 36;
    const needSwColdW = !f.xstores.has("nintendo_eshop") && !["hk", "jp", "us"].includes(activeRegion) && visSwIds.length < 12;
    const needGgColdW = !f.xstores.has("gog") && !["cn", "us"].includes(activeRegion) && visGgIds.length < 12;
    if (needSteamColdW || needSwColdW || needGgColdW) {
      const looseF = { ...f, deals: new Set(), xdeals: new Set(), avails: new Set(), xavails: new Set() };
      for (const w of pool) {
        if (!matchesSingleWorkPreds(w, looseF)) continue;
        if (tokens.length && !tokens.every(t => workSearchText(w).includes(t))) continue;
        const relLoose = matchWorkReleases(w, looseF, activeRegion);
        if (!relLoose.ok) continue;
        if (needSteamColdW && w.stAll.length && visWorkSteamIds.length < 60) {
          const sOff = relLoose.steamOff || w.stAll[0];
          const sKey = String(sOff?.[0] || "");
          if (sKey && !LIVE_EXTRA_REGIONS.has(`${sKey}:${effSRegW}`) && !visWorkSteamIds.includes(sKey)) {
            visWorkSteamIds.push(sKey);
          }
        }
        if (needSwColdW && w.msAll.length && visSwIds.length < 12) {
          const swOff = (relLoose.msOff?.[0] === "nintendo_eshop" ? relLoose.msOff : null) || w.msAll.find(m => m[0] === "nintendo_eshop");
          const swKey = String(swOff?.[1] || "");
          if (swKey && !getFreshLiveMsRec("nintendo_eshop", swKey, activeRegion) && !visSwIds.includes(swKey)) {
            visSwIds.push(swKey);
          }
        }
        if (needGgColdW && w.msAll.length && visGgIds.length < 12) {
          const ggOff = (relLoose.msOff?.[0] === "gog" ? relLoose.msOff : null) || w.msAll.find(m => m[0] === "gog");
          const ggKey = String(ggOff?.[1] || "");
          if (ggKey && !getFreshLiveMsRec("gog", ggKey, activeRegion) && !visGgIds.includes(ggKey)) {
            visGgIds.push(ggKey);
          }
        }
        if ((!needSteamColdW || visWorkSteamIds.length >= 60) && (!needSwColdW || visSwIds.length >= 12) && (!needGgColdW || visGgIds.length >= 12)) break;
      }
    }
  }
  const effSRegWork = effSteamLiveReg(activeRegion);
  const isCoreSteamWork = REGION_KEYS.includes(effSRegWork);
  const hasStaticLiveWork = Boolean(LIVE?.steam && Object.keys(LIVE.steam).length);
  const needEdgeSteamWork = visWorkSteamIds.filter(id => !isCoreSteamWork || String(id).startsWith("b:") || (OVERLAYS_SETTLED && (!hasStaticLiveWork || !LIVE?.steam?.[String(id)])));
  if (needEdgeSteamWork.length) {
    void fetchEdgeLiveItems(needEdgeSteamWork, false, false);
  }
  const needEdgeSwWork = !["cn", "hk", "jp", "us"].includes(activeRegion) || (OVERLAYS_SETTLED && !(MULTISTORE_PRICES?.switch && Object.keys(MULTISTORE_PRICES.switch).length));
  const needEdgeGogWork = !["cn", "us"].includes(activeRegion) || (OVERLAYS_SETTLED && !(MULTISTORE_PRICES?.gog && Object.keys(MULTISTORE_PRICES.gog).length));
  if (visSwIds.length && needEdgeSwWork) void fetchEdgeMultiStoreItems("nintendo_eshop", visSwIds, false);
  if (visGgIds.length && needEdgeGogWork) void fetchEdgeMultiStoreItems("gog", visGgIds, false);

  if (f.q.trim() && !hasStrictWorkOnlyPred && !f.genres.size) {
    void (async () => {
      const rawExtra = await searchFullSteamUniverse(f.q.trim());
      if (seq !== ROUTE_SEQ) return;
      const extraRels = rawExtra.filter(rel => matchesReleaseAgainstFacets(rel, [], false)).slice(0, 18);
      if (!extraRels.length || seq !== ROUTE_SEQ) return;
      const extraHtml = `<section class="steam-universe-section">
        <div class="steam-universe-head">
          <h3>更多商店商品 (${extraRels.length} 项)</h3>
        </div>
        <div class="cards-grid">${extraRels.map(renderReleaseCard).join("")}</div>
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
    `</optgroup><optgroup label="按细分方向">` +
    SPEC_TAG_DEFS.map(([k, v]) => `<option value="tag:${k}">${esc(v)}</option>`).join("") +
    `</optgroup>`;
}

function renderAwardsView(params) {
  const isRes = params.get("mode") === "resources" || Boolean(params.get("rseries"));
  const isPools = !isRes && (params.get("mode") === "pools" || Boolean(params.get("pool")));
  const hasQuery = ["series", "edition", "year", "domain", "sector", "q", "result", "store", "own_state", "mac"].some(k => params.get(k));
  awardMode = isRes ? "resources" : isPools ? "pools" : (params.get("mode") === "explorer" || hasQuery ? "explorer" : "overview");
  $$("[data-award-mode]").forEach(b => b.classList.toggle("active", b.dataset.awardMode === awardMode));
  $("#awards-overview").hidden = awardMode !== "overview";
  $("#awards-explorer").hidden = awardMode !== "explorer";
  $("#awards-pools").hidden = awardMode !== "pools";
  const resViewEl = $("#awards-resources");
  if (resViewEl) resViewEl.hidden = awardMode !== "resources";
  lastListHash = location.hash || "#awards";
  if (awardMode === "overview") return;
  if (awardMode === "pools") {
    renderPoolsView(params);
    return;
  }
  if (awardMode === "resources") {
    renderResourcesView(params);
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

  const xstoreParam = params.get("xstore") ?? "";
  const needWorkCheck = Boolean(store || xstoreParam || ownRaw);
  const tokens = normSearch(q).split(/\s+/).filter(Boolean);
  $("#aw-reset").hidden = !(sector || activeSeries || activeEditionId || activeYearOnly || domain || activeCat || resultF || q || needWorkCheck);

  const subParams = new URLSearchParams();
  if (store) subParams.set("store", store);
  if (xstoreParam) subParams.set("xstore", xstoreParam);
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
    if (resultF === "ranked" && res !== "ranked") return false;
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
    const edNonSteamLiveCnt = edWorks.filter(w => !w.stAll.length && (w.acqMask & (1 | 2 | 4 | 8 | 16 | 32 | 64 | 128 | 256 | 4096 | 16384))).length;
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
      const [, , , , tkind, wid, disp, roleNote, res, place, tied, score, curl, , , isRev] = r;
      const isRevoked = Boolean(isRev);
      const isWin = !isRevoked && (res === "winner" || res === "inductee");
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
        ? `第 ${place} 名${tied ? " (并列)" : ""}`
        : `${RESULT_LABELS[res] || res}`;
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
          ${isRevoked ? `<span class="badge badge-revoked" title="官方后续取消或撤销此项奖项">已撤销</span> ` : ""}<span class="badge ${isRevoked ? "badge-subtle" : badgeCls}">${esc(rankText)}</span>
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
    const [edIdx, catZh, catOrig, dom, , wid, disp, roleNote, res, place, tied, score, curl, , , isRev] = r;
    const isRevoked = Boolean(isRev);
    const [eid, sid, yr, edLbl] = AWARDS.editions[edIdx];
    const sr = SERIES_BY_ID.get(sid);
    const w = wid ? WORK_BY_ID.get(wid) : null;
    const ownPill = w ? ballotOwnedPillHtml(w) : "";
    const stLink = w ? workAcquisitionHtml(w, false, true) : "";
    const isWin = res === "winner" || res === "inductee";
    const rankText = place
      ? `第 ${place} 名${tied ? " (并列)" : ""}`
      : `${RESULT_LABELS[res] || res}`;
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
        ${isRevoked ? `<span class="badge badge-revoked" title="官方后续取消或撤销此项奖项">已撤销</span> ` : ""}<span class="badge ${isRevoked ? "badge-subtle" : resultBadgeClass(res, place)}">${esc(rankText)}</span>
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
    <thead><tr><th>评选届次</th><th>作品</th><th>奖项</th><th>结果</th><th>价格</th><th>来源</th></tr></thead>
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
    ["curated_showcase", "独立游戏展映"],
    ["canonical_poll", "编辑推荐 / 读者票选"],
    ["designer_lineage", "开发访谈 / 玩家模组"],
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

function poolWork(id) {
  const work = WORK_BY_ID.get(id) || WORK_BY_ID.get(CATALOG.work_redirects?.[id]);
  return work?._edgeSynthesized ? null : work;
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
      curated_showcase: "独立游戏展映",
      canonical_poll: "编辑推荐 / 读者票选",
      designer_lineage: "开发访谈 / 玩家模组",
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
    const w = poolWork(wid);
    const oc = outCode ?? (w ? 1 : 0);
    if (outcome === "snubbed_linked" && (!w || oc !== 1)) return false;
    if (outcome === "placed" && oc !== 2) return false;
    if (outcome === "linked_any" && !w) return false;
    if (outcome === "prototype_only" && w) return false;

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

  const linkedSet = new Set(matches.map(it => poolWork(it[6])?.id).filter(Boolean));
  $("#pl-count").innerHTML = `<strong>${fmtNum(matches.length)}</strong> 条记录` +
    (linkedSet.size ? `（其中 <strong>${fmtNum(linkedSet.size)}</strong> 部已有作品页）` : "");

  const alnumCompare = s => normSearch(s).replace(/[^\p{L}\p{N}]+/gu, "");
  const pg = paginateList(matches, params.get("page"), 50);
  const rowsHtml = pg.slice.map(it => {
    const [pIdx, yr, trk, rk, title, creator, id, note, url, outCode, pCov] = it;
    const ps = POOLS.series[pIdx];
    const w = poolWork(id);
    const wid = w?.id;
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
          : `<span class="badge badge-subtle">${ps.id === "igf-entrants" ? (wid ? "参赛记录" : "历届报名记录") : ps.kind === "submission_pool" ? "参赛记录" : "收录记录"}</span>`;
    let unlinkedStoreHtml = `<span style="color:#94a3b8;font-size:0.79rem;white-space:nowrap">暂未收录商店页</span>`;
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
            ${w ? `<a href="#work?id=${encodeURIComponent(w.id)}"><strong>${esc(w.title || title)}</strong></a>` : `<strong>${esc(title)}</strong>`}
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
      <td style="white-space:nowrap">${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">来源 ↗</a>` : "—"}</td>
    </tr>`;
  }).join("");

  $("#pl-results").innerHTML = pg.slice.length
    ? `<div class="data-table-wrap"><table class="data-table">
        <thead><tr><th>展映来源</th><th>作品</th><th>入选情况</th><th>价格</th><th>链接</th></tr></thead>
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

let RESOURCES_SERIES_BY_ID = new Map();

function initResourcesUI() {
  if (!RESOURCES) return;
  RESOURCES_SERIES_BY_ID = new Map(RESOURCES.series.map((rs, idx) => [rs.id, { ...rs, idx }]));
  const grpOrder = ["dev_talk", "design_essay", "monograph_canon", "connoisseur_pick", "showcase_direct"];
  const serSel = $("#res-series");
  if (serSel) {
    serSel.innerHTML = `<option value="">全部 ${RESOURCES.series.length} 个来源 (${fmtNum(RESOURCES.items.length)} 条)</option>` +
      grpOrder.map(gk => {
        const list = RESOURCES.series.filter(rs => rs.group === gk && rs.count > 0);
        if (!list.length) return "";
        return `<optgroup label="${esc(RES_GROUP_LABELS[gk] || gk)}">` +
          list.map(rs => `<option value="${esc(rs.id)}">${esc(rs.name)} (${fmtNum(rs.count)})</option>`).join("") +
          `</optgroup>`;
      }).join("");
  }
}

function formatTsLinkText(tsSec) {
  if (!tsSec || tsSec <= 0) return "查看来源 ↗";
  const m = Math.floor(tsSec / 60);
  const s = tsSec % 60;
  return `空降 ${m}:${String(s).padStart(2, "0")} ↗`;
}

function renderResourcesView(params) {
  if (!RESOURCES) return;
  const form = $("#res-form");
  if (!form) return;
  const groupF = params.get("group") ?? "";
  const rseriesF = params.get("rseries") ?? "";
  const roleF = params.get("role") ?? "";
  const storeF = params.get("store") ?? "";
  const ownRaw = params.get("own_state") ?? "";
  const q = params.get("q") ?? "";

  form.elements.group.value = groupF;
  const grpOrder = ["dev_talk", "design_essay", "monograph_canon", "connoisseur_pick", "showcase_direct"];
  const availSeries = RESOURCES.series.filter(rs => rs.count > 0 && (!groupF || rs.group === groupF));
  $("#res-series").innerHTML = `<option value="">全部来源 (${availSeries.length})</option>` +
    grpOrder.filter(gk => !groupF || gk === groupF).map(gk => {
      const list = availSeries.filter(rs => rs.group === gk);
      if (!list.length) return "";
      return `<optgroup label="${esc(RES_GROUP_LABELS[gk] || gk)}">` +
        list.map(rs => `<option value="${esc(rs.id)}">${esc(rs.name)} (${fmtNum(rs.count)})</option>`).join("") +
        `</optgroup>`;
    }).join("");
  form.elements.rseries.value = availSeries.some(rs => rs.id === rseriesF) ? rseriesF : "";
  const activeSerId = form.elements.rseries.value;
  const activeSerMeta = activeSerId ? RESOURCES_SERIES_BY_ID.get(activeSerId) : null;
  form.elements.role.value = roleF;
  form.elements.store.value = storeF;
  form.elements.own_state.value = ownRaw;
  form.elements.q.value = q;

  const bannerEl = $("#res-banner");
  if (activeSerMeta) {
    bannerEl.hidden = false;
    bannerEl.innerHTML = `<div>
      <h2>${esc(activeSerMeta.name)}</h2>
      <p>${esc(activeSerMeta.creator)} · ${esc(activeSerMeta.desc || "")}</p>
    </div>
    <div style="display:flex;gap:8px;align-items:center;flex-shrink:0;flex-wrap:wrap">
      <span class="badge badge-subtle">共 ${fmtNum(activeSerMeta.count)} 条 · 已关联作品页 ${fmtNum(activeSerMeta.linked)} 条</span>
      <a class="btn-ghost" style="display:inline-flex;align-items:center" href="#works?res=${encodeURIComponent(activeSerMeta.id)}">在作品库筛选 →</a>
      ${activeSerMeta.url ? `<a class="btn-ghost" style="display:inline-flex;align-items:center" href="${esc(activeSerMeta.url)}" target="_blank" rel="noopener noreferrer">频道或原页 ↗</a>` : ""}
    </div>`;
  } else {
    bannerEl.hidden = true;
  }

  const hasAnyFilter = Boolean(groupF || activeSerId || roleF !== "" || storeF || ownRaw || q.trim());
  $("#res-reset").hidden = !hasAnyFilter;

  if (!hasAnyFilter) {
    const activeCount = RESOURCES.series.filter(rs => rs.count > 0).length;
    $("#res-count").innerHTML = `共 <strong>${activeCount}</strong> 个专题来源 · <strong>${fmtNum(RESOURCES.items.length)}</strong> 条收录`;
    $("#res-pagination").innerHTML = "";
    const blocksHtml = grpOrder.map(gk => {
      const list = RESOURCES.series.filter(rs => rs.group === gk && rs.count > 0);
      if (!list.length) return "";
      const cards = list.map(rs => `<article class="series-card">
        <div class="series-card-head">
          <div>
            <h3><a href="#awards?mode=resources&rseries=${encodeURIComponent(rs.id)}">${esc(rs.name)}</a></h3>
            <small>${esc(rs.creator)}</small>
          </div>
          <div style="text-align:right">
            <span class="badge badge-res">${fmtNum(rs.count)} 条</span>
            <span class="badge badge-subtle">作品页 ${fmtNum(rs.linked)}</span>
          </div>
        </div>
        <p class="series-desc">${esc(rs.desc || "")}</p>
        <div style="margin-top:8px;display:flex;gap:8px;font-size:0.78rem">
          <a href="#awards?mode=resources&rseries=${encodeURIComponent(rs.id)}">浏览目录 →</a>
          ${rs.linked > 0 ? `<a href="#works?res=${encodeURIComponent(rs.id)}">在作品库筛选 →</a>` : ""}
        </div>
      </article>`).join("");
      return `<section class="sector-block">
        <div class="sector-heading"><h2>${esc(RES_GROUP_LABELS[gk] || gk)}</h2><span style="font-size:0.82rem;color:#64748b">${list.length} 个来源</span></div>
        <div class="sector-grid">${cards}</div>
      </section>`;
    }).join("");
    $("#res-results").innerHTML = blocksHtml;
    return;
  }

  const needWorkCheck = Boolean(storeF || ownRaw);
  const subParams = new URLSearchParams();
  if (storeF) subParams.set("store", storeF);
  if (ownRaw === "shareable") subParams.set("own", "share_any");
  else if (ownRaw) subParams.set("own", ownRaw);
  const { f: resRelFacets } = parseFacetsFromParams("works", subParams);
  const tokens = normSearch(q).split(/\s+/).filter(Boolean);
  const roleNum = roleF !== "" ? Number(roleF) : null;

  const matches = RESOURCES.items.filter(it => {
    const [ridx, rc, aspect, title, speaker, , , , note, wid, rawGame] = it;
    const rs = RESOURCES.series[ridx];
    if (!rs) return false;
    if (groupF && rs.group !== groupF) return false;
    if (activeSerMeta && ridx !== activeSerMeta.idx) return false;
    if (roleNum !== null && rc !== roleNum) return false;
    const w = wid ? WORK_BY_ID.get(wid) : null;
    if (needWorkCheck) {
      if (storeF === "no_steam" && !w) {
        if (ownRaw) return false;
      } else if (!w || !matchWorkReleases(w, resRelFacets, activeRegion).ok) {
        return false;
      }
    }
    if (tokens.length) {
      const hay = normSearch([title, speaker, aspect, note, rawGame, rs.name, rs.short, w?.title, w?.subtitle].filter(Boolean).join(" "));
      if (!tokens.every(t => hay.includes(t))) return false;
    }
    return true;
  });

  const linkedWids = new Set(matches.map(it => it[9]).filter(Boolean));
  $("#res-count").innerHTML = `<strong>${fmtNum(matches.length)}</strong> 条收录` +
    (linkedWids.size ? `（涉及 <strong>${fmtNum(linkedWids.size)}</strong> 部作品）` : "");

  const pg = paginateList(matches, params.get("page"), 50);
  const rowsHtml = pg.slice.map(it => {
    const [ridx, rc, aspect, title, speaker, yr, url, tsSec, note, wid, rawGame] = it;
    const rs = RESOURCES.series[ridx];
    const w = wid ? WORK_BY_ID.get(wid) : null;
    const ownPill = w ? ballotOwnedPillHtml(w) : "";
    const stLink = w ? workAcquisitionHtml(w, false, true) : "";
    const roleLbl = RES_ROLE_LABELS[rc] || "收录";
    const roleCls = rc === 0 ? "badge-gold" : rc === 1 ? "badge-res" : rc === 2 ? "badge-thinky" : "badge-subtle";
    const showAspectOnly = rc === 2 && Boolean(aspect);
    const gameLabel = w?.title || rawGame || title;
    return `<tr>
      <td style="white-space:nowrap">
        <a href="#awards?mode=resources&rseries=${encodeURIComponent(rs.id)}"><strong>${esc(rs.short)}</strong></a>
        ${yr ? `<div style="font-size:0.75rem;color:#64748b">${yr} 年</div>` : ""}
      </td>
      <td>
        ${wid && w ? `<a href="#work?id=${encodeURIComponent(wid)}"><strong>${esc(gameLabel)}</strong></a>` : `<strong>${esc(gameLabel)}</strong>`}
        ${w?.year ? `<small style="color:#64748b;margin-left:4px">(${w.year})</small>` : ""}
        ${w?.dev ? `<div style="font-size:0.75rem;color:#64748b">${esc(w.dev)}</div>` : ""}
      </td>
      <td>
        <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;margin-bottom:2px">
          <span class="badge ${roleCls}">${esc(showAspectOnly ? aspect : roleLbl)}</span>
          ${!showAspectOnly && aspect ? `<span class="badge badge-subtle">${esc(aspect)}</span>` : ""}
        </div>
        <div style="font-size:0.84rem;font-weight:500">${esc(title)}</div>
        ${speaker && speaker !== rs.creator ? `<div style="font-size:0.75rem;color:#64748b">${esc(speaker)}</div>` : ""}
        ${note ? `<div style="font-size:0.75rem;color:#475569;margin-top:2px">${esc(note)}</div>` : ""}
      </td>
      <td>
        <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center">
          ${ownPill}
          ${stLink || (!w ? `<span style="color:#94a3b8;font-size:0.78rem">—</span>` : "")}
        </div>
      </td>
      <td style="white-space:nowrap">${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(formatTsLinkText(tsSec))}</a>` : "—"}</td>
    </tr>`;
  }).join("");

  $("#res-results").innerHTML = pg.slice.length
    ? `<div class="data-table-wrap"><table class="data-table">
        <thead><tr><th>专题来源</th><th>作品</th><th>专题内容</th><th>价格</th><th>链接</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table></div>`
    : `<div class="empty-state">没有找到符合条件的专题解析或书单记录。</div>`;

  renderPagination($("#res-pagination"), pg.page, pg.totalPages, nextP => {
    const next = new URLSearchParams(params);
    next.set("mode", "resources");
    next.set("page", String(nextP));
    navigate("awards", next, false);
  });
}

function syncResourcesFromForm(changedName) {
  const form = $("#res-form");
  const next = new URLSearchParams();
  next.set("mode", "resources");
  for (const k of ["group", "rseries", "role", "store", "own_state"]) {
    if (changedName === "group" && k === "rseries") continue;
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
  $("#coll-system").innerHTML = `<option value="">全部系统</option>` +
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
      <small>共 ${fmtNum(offerCnt)} 项入库内容</small>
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

function syncDynamicSelectOption(selEl, activeSet, exclSet, labelFn) {
  if (!selEl) return;
  selEl.querySelectorAll('option[data-dyn-opt="1"]').forEach(opt => opt.remove());
  const posArr = [...(activeSet || [])];
  const negArr = [...(exclSet || [])];
  if (posArr.length === 1 && negArr.length === 0) {
    const v = posArr[0];
    if ([...selEl.options].some(o => o.value === v)) {
      selEl.value = v;
      return;
    }
  }
  if (posArr.length === 0 && negArr.length === 0) {
    selEl.value = "";
    return;
  }
  const parts = [];
  if (posArr.length) parts.push(`已选：${posArr.map(labelFn).join(" / ")}`);
  if (negArr.length) parts.push(`排除：${negArr.map(labelFn).join(" / ")}`);
  const opt = document.createElement("option");
  opt.value = "__dyn__";
  opt.dataset.dynOpt = "1";
  opt.textContent = parts.join(" · ");
  selEl.insertBefore(opt, selEl.firstChild);
  selEl.value = "__dyn__";
}

function renderCollectionView(params) {
  document.title = `${$('[data-nav="collection"]').textContent} · 游戏数据库`;
  const form = $("#coll-form");
  const kind = params.get("kind") ?? "";
  collMode = (params.get("mode") === "offers" || (kind && kind !== "game")) ? "offers" : "works";
  $$("[data-coll-mode]").forEach(b => b.classList.toggle("active", b.dataset.collMode === collMode));
  lastListHash = location.hash || "#collection";

  const q = params.get("q") ?? "";
  const store = params.get("store") ?? "";
  const tagParam = resolveTaxonFilterKey(params.get("tag") || params.get("genre") || "");
  const collTags = new Set([...splitCsvSet(params.get("tag")), ...splitCsvSet(params.get("genre"))].map(resolveTaxonFilterKey).filter(Boolean));
  const collXTags = new Set([...splitCsvSet(params.get("xtag")), ...splitCsvSet(params.get("xgenre"))].map(resolveTaxonFilterKey).filter(Boolean));
  for (const xt of collXTags) collTags.delete(xt);
  const share = params.get("share") || (params.get("shareable") === "1" ? "any" : "");
  const system = params.get("system") || (params.get("deck") === "1" ? "__deck" : params.get("mac") === "1" ? "macOS" : "");
  const acqYear = params.get("acq_year") ?? "";
  const honor = params.get("honor") || (params.get("awarded") === "1" ? "any_award" : "");
  const mp = params.get("mp") ?? "";
  const xmps = splitCsvSet(params.get("xmp"));
  const durs = splitCsvSet(params.get("dur"));
  const xdurs = splitCsvSet(params.get("xdur"));
  for (const xd of xdurs) durs.delete(xd);
  const reaches = splitCsvSet(params.get("reach"));
  const xreaches = splitCsvSet(params.get("xreach"));
  for (const xr of xreaches) reaches.delete(xr);
  const VALID_COLL_SORTS = new Set([
    "acq_desc", "acq_asc", "prestige", "awards", "consensus", "rating", "reach",
    "dur_asc", "dur_desc", "disc_desc", "price_asc", "price_desc", "newest", "oldest", "title",
  ]);
  const rawSort = params.get("sort") || "acq_desc";
  const sort = VALID_COLL_SORTS.has(rawSort) ? rawSort : "acq_desc";

  form.elements.q.value = q;
  form.elements.store.value = store;
  syncDynamicSelectOption(form.elements.tag, collTags, collXTags, t => TAXON_BY_ID.get(t)?.shortZh || TAXON_BY_ID.get(t)?.nameZh || t);
  form.elements.share.value = share;
  form.elements.kind.value = kind;
  form.elements.system.value = system;
  form.elements.acq_year.value = acqYear;
  form.elements.honor.value = honor;
  if (form.elements.mp) form.elements.mp.value = mp;
  syncDynamicSelectOption(form.elements.dur, durs, xdurs, v => FACET_CHIP_LABELS.dur[v] || v);
  if (form.elements.reach) syncDynamicSelectOption(form.elements.reach, reaches, xreaches, v => FACET_CHIP_LABELS.reach[v] || v);
  $("#coll-sort").value = sort;

  $$(".store-card").forEach(c => c.classList.toggle("active", c.dataset.pickStore === store));

  const tokens = normSearch(q).split(/\s+/).filter(Boolean);
  $("#coll-reset").hidden = !(q || store || collTags.size || collXTags.size || share || kind || system || acqYear || honor || mp || xmps.size || durs.size || xdurs.size || reaches.size || xreaches.size);

  if (collMode === "works") {
    const verPred = { store, share, system, acqYear, mp, xmps };
    const matchedVersMap = new Map();
    const ownedPool = MAINSTREAM_WORKS.filter(w => {
      const mv = matchingVersions(w, verPred);
      if (!mv.length) return false;
      if (collTags.size && ![...collTags].every(t => matchesWorkTaxon(w, t))) return false;
      if (collXTags.size && [...collXTags].some(xt => matchesWorkTaxon(w, xt))) return false;
      if (!matchesCollHonor(w, honor)) return false;
      if (durs.size && ![...durs].some(dv => matchesDurVal(w, dv))) return false;
      if (xdurs.size && [...xdurs].some(xd => matchesDurVal(w, xd))) return false;
      if (reaches.size && ![...reaches].some(rv => matchesReachVal(w, rv))) return false;
      if (xreaches.size && [...xreaches].some(xr => matchesReachVal(w, xr))) return false;
      if (tokens.length && !tokens.every(t => workSearchText(w).includes(t))) return false;
      matchedVersMap.set(w.id, mv);
      return true;
    });

    const getVers = w => matchedVersMap.get(w.id) ?? w.ownVers;
    const sorted = sortWorks(ownedPool, sort, getVers);
    const pg = paginateList(sorted, params.get("page"), 36);
    $("#coll-count").innerHTML = `共 <strong>${fmtNum(pg.total)}</strong> 部收藏作品`;
    $("#coll-results").innerHTML = pg.slice.length
      ? `<div class="cards-grid">${pg.slice.map(w => renderGameCard(w, matchedVersMap.get(w.id), true, false, null, null, sort === "acq_asc" ? "asc" : "desc")).join("")}</div>`
      : `<div class="empty-state">收藏中没有同时满足当前条件的作品。</div>`;
    renderPagination($("#coll-pagination"), pg.page, pg.totalPages, nextP => {
      const next = new URLSearchParams(params);
      next.set("page", String(nextP));
      navigate("collection", next, false);
    });
    return;
  }

  const relInclude = [...collTags].filter(t => RTAX_BIT_BY_ID.has(t));
  const workInclude = [...collTags].filter(t => !RTAX_BIT_BY_ID.has(t));
  const relExclude = [...collXTags].filter(t => RTAX_BIT_BY_ID.has(t));
  const workExclude = [...collXTags].filter(t => !RTAX_BIT_BY_ID.has(t));

  const matchedOffers = COLLECTION.offers.filter(o => {
    const [oStore, oKind, oName, oSec, , oSys, oDeck, oStatus, oShare, , , wid, oAcq, oOrd, oPrec] = o;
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
    const oRtax = Number(o[19] ?? 0);
    if (relInclude.length && !relInclude.every(t => (oRtax & (RTAX_BIT_BY_ID.get(t) || 0)) !== 0)) return false;
    if (relExclude.length && relExclude.some(t => (oRtax & (RTAX_BIT_BY_ID.get(t) || 0)) !== 0)) return false;
    const linkedWids = Array.isArray(o[17]) && o[17].length ? o[17] : (wid ? [wid] : []);
    const linkedWorks = linkedWids.map(id => WORK_BY_ID.get(id)).filter(Boolean);
    if (workInclude.length && !linkedWorks.some(lw => workInclude.every(t => matchesWorkTaxon(lw, t)))) return false;
    if (workExclude.length && linkedWorks.some(lw => workExclude.some(xt => matchesWorkTaxon(lw, xt)))) return false;
    if (honor && !linkedWorks.some(lw => matchesCollHonor(lw, honor))) return false;
    if (durs.size && (oKind !== "game" || !linkedWorks.some(lw => [...durs].some(dv => matchesDurVal(lw, dv))))) return false;
    if (xdurs.size && linkedWorks.some(lw => [...xdurs].some(xd => matchesDurVal(lw, xd)))) return false;
    if (reaches.size && !linkedWorks.some(lw => [...reaches].some(rv => matchesReachVal(lw, rv)))) return false;
    if (xreaches.size && linkedWorks.some(lw => [...xreaches].some(xr => matchesReachVal(lw, xr)))) return false;
    if ((mp || xmps.size) && !matchesMpSets(o[18] ?? 0, mp ? new Set([mp]) : null, xmps)) return false;
    if (acqYear) {
      if (acqYear === "dated" && !oAcq) return false;
      else if (acqYear === "switch_order" && !(oPrec === "purchase_order" || (oStore === "nintendo_eshop" && oOrd != null))) return false;
      else if (acqYear === "older" && (!oAcq || Number(oAcq.slice(0, 4)) > 2017)) return false;
      else if (!["dated", "switch_order", "older"].includes(acqYear) && (!oAcq || !oAcq.startsWith(acqYear))) return false;
    }
    if (tokens.length) {
      const hay = normSearch([oName, oSec, ...linkedWorks.map(lw => lw.title)].filter(Boolean).join(" "));
      if (!tokens.every(t => hay.includes(t))) return false;
    }
    return true;
  });

  const collOfferExtId = (oStore, oRid) => {
    if (!oRid) return null;
    if (oStore === "steam") {
      if (oRid.startsWith("steam:app:")) return oRid.slice(10);
      if (oRid.startsWith("steam:bundle:")) return "b:" + oRid.slice(13);
      return null;
    }
    const pref = `${oStore}:`;
    return oRid.startsWith(pref) ? oRid.slice(pref.length) : null;
  };
  const collOfferPriceInfo = o => {
    const oStore = o[0];
    const extId = collOfferExtId(oStore, o[16]);
    if (!extId) return null;
    return oStore === "steam"
      ? getSteamRegionInfo(extId, activeRegion, 1)
      : getMultiStoreOfferInfo(oStore, extId, activeRegion, 1);
  };

  const pickCollOfferPlaytimeWork = (o, dir = 1) => {
    if (!o || o[1] !== "game") return null;
    const wids = Array.isArray(o[17]) && o[17].length ? o[17] : (o[11] ? [o[11]] : []);
    const allWorks = wids.map(id => WORK_BY_ID.get(id)).filter(Boolean);
    const primaryWork = (o[11] ? WORK_BY_ID.get(o[11]) : null) || allWorks[0] || null;
    return pickReleasePlaytimeWork({ kind: o[1], primaryWork, allWorks }, durs.size ? durs : null, dir);
  };

  if (sort === "acq_desc" || sort === "acq_asc") {
    const isDesc = sort === "acq_desc";
    const dir = isDesc ? 1 : -1;
    const isSwitchOnly = matchedOffers.length > 0 && matchedOffers.every(o => o[0] === "nintendo_eshop" && o[13] != null);
    const effYmd = o => o[12] ? Number(o[12].replaceAll("-", "")) : (o[13] != null ? switchOrdComparableYmd(o[13], isSwitchOnly) : null);
    const ordFallback = isDesc ? -1 : 999999;
    matchedOffers.sort((a, b) => {
      const ea = effYmd(a);
      const eb = effYmd(b);
      const ba = ea != null ? 0 : a[13] != null ? 1 : 2;
      const bb = eb != null ? 0 : b[13] != null ? 1 : 2;
      if (ba !== bb) return ba - bb;
      if (ba === 0) return dir * (eb - ea) || dir * ((b[13] ?? ordFallback) - (a[13] ?? ordFallback)) || cmpZh(a[2], b[2]);
      if (ba === 1) return dir * (b[13] - a[13]) || cmpZh(a[2], b[2]);
      return cmpZh(a[2], b[2]);
    });
  } else if (sort === "newest") {
    matchedOffers.sort((a, b) => Number(!a[4]) - Number(!b[4]) || (b[4] ?? 0) - (a[4] ?? 0) || cmpZh(a[2], b[2]));
  } else if (sort === "oldest") {
    matchedOffers.sort((a, b) => Number(!a[4]) - Number(!b[4]) || (a[4] ?? 0) - (b[4] ?? 0) || cmpZh(a[2], b[2]));
  } else if (sort === "title") {
    matchedOffers.sort((a, b) => cmpZh(a[2], b[2]));
  } else if (sort === "prestige") {
    const offerScore = o => {
      const wids = Array.isArray(o[17]) && o[17].length ? o[17] : (o[11] ? [o[11]] : []);
      let best = -1;
      for (const id of wids) {
        const w = WORK_BY_ID.get(id);
        if (w) best = Math.max(best, getWorkRankScore(w));
      }
      return best;
    };
    matchedOffers.sort((a, b) => offerScore(b) - offerScore(a) || cmpZh(a[2], b[2]));
  } else if (sort === "awards") {
    const offerAwards = o => {
      const wids = Array.isArray(o[17]) && o[17].length ? o[17] : (o[11] ? [o[11]] : []);
      let best = 0;
      for (const id of wids) {
        const w = WORK_BY_ID.get(id);
        if (w) best = Math.max(best, w.wins * 5 + w.noms);
      }
      return best;
    };
    matchedOffers.sort((a, b) => offerAwards(b) - offerAwards(a) || cmpZh(a[2], b[2]));
  } else if (sort === "consensus") {
    const offerCons = o => {
      const wids = Array.isArray(o[17]) && o[17].length ? o[17] : (o[11] ? [o[11]] : []);
      let best = [-1, 0, 0, 0, 0];
      for (const id of wids) {
        const w = WORK_BY_ID.get(id);
        if (!w) continue;
        const craftMax = w.domCounts ? Math.max(...[1, 2, 3, 4, 5, 6].map(i => w.domCounts[i] ?? 0)) : 0;
        const multiCnt = w.domCounts ? w.domCounts.filter(c => c >= 2).length : 0;
        const cur = [craftMax >= 2 ? 1 : (w.maxDomOrgs >= 2 ? 0 : -1), Math.max(craftMax, w.maxDomOrgs ?? 0), multiCnt, w.seriesIds.length, w.wins * 5 + w.noms];
        for (let i = 0; i < cur.length; i++) {
          if (cur[i] !== best[i]) {
            if (cur[i] > best[i]) best = cur;
            break;
          }
        }
      }
      return best;
    };
    matchedOffers.sort((a, b) => {
      const sa = offerCons(a), sb = offerCons(b);
      for (let i = 0; i < sa.length; i++) if (sb[i] !== sa[i]) return sb[i] - sa[i];
      return cmpZh(a[2], b[2]);
    });
  } else if (sort === "rating") {
    const offerRating = o => {
      const oStore = o[0];
      const oKind = o[1] || "game";
      const extId = collOfferExtId(oStore, o[16]);
      let spct = null;
      let scnt = null;
      if (oStore === "steam" && extId && !extId.startsWith("b:") && (LIVE?.v ?? 1) >= 3) {
        const lRow = LIVE?.steam?.[extId];
        if (Array.isArray(lRow) && lRow[1] != null && (lRow[2] ?? 0) > 0) {
          spct = lRow[1];
          scnt = lRow[2] ?? 0;
        }
      }
      const wids = Array.isArray(o[17]) && o[17].length ? o[17] : (o[11] ? [o[11]] : []);
      let primaryWork = null;
      let bestWr = -2;
      for (const id of wids) {
        const w = WORK_BY_ID.get(id);
        if (w) {
          const wr = getWorkRatingScore(w);
          if (!primaryWork || wr > bestWr) {
            primaryWork = w;
            bestWr = wr;
          }
        }
      }
      return computeReleaseRatingScore({ store: oStore, kind: oKind, spct, scnt, primaryWork });
    };
    matchedOffers.sort((a, b) => offerRating(b) - offerRating(a) || cmpZh(a[2], b[2]));
  } else if (sort === "reach") {
    const offerReachTup = o => {
      const wids = Array.isArray(o[17]) && o[17].length ? o[17] : (o[11] ? [o[11]] : []);
      let bestTier = 0, bestScore = -1;
      for (const id of wids) {
        const w = WORK_BY_ID.get(id);
        if (w && (w.reachTier || 0) > 0 && (w.reachScore ?? -1) > bestScore) {
          bestTier = w.reachTier;
          bestScore = w.reachScore;
        }
      }
      return [o[1] === "game" ? 0 : 1, bestTier > 0 ? 0 : 1, -bestScore];
    };
    matchedOffers.sort((a, b) => {
      const ta = offerReachTup(a), tb = offerReachTup(b);
      return ta[0] - tb[0] || ta[1] - tb[1] || ta[2] - tb[2] || cmpZh(a[2], b[2]);
    });
  } else if (sort === "dur_asc" || sort === "dur_desc") {
    const dir = sort === "dur_asc" ? 1 : -1;
    const offerDurTup = o => {
      if (o[1] !== "game") return [4, 0, 0];
      const w = pickCollOfferPlaytimeWork(o, dir);
      return w ? workDurSortTuple(w, dir) : [3, 0, 0];
    };
    matchedOffers.sort((a, b) => {
      const ta = offerDurTup(a);
      const tb = offerDurTup(b);
      return ta[0] - tb[0] || ta[1] - tb[1] || ta[2] - tb[2] || cmpZh(a[2], b[2]);
    });
  } else if (sort === "disc_desc") {
    const infos = new Map(matchedOffers.map(o => [o, collOfferPriceInfo(o)]));
    matchedOffers.sort((a, b) => {
      const ia = infos.get(a);
      const ib = infos.get(b);
      const da = ia?.status === "live" ? (ia.discPct ?? 0) : 0;
      const db = ib?.status === "live" ? (ib.discPct ?? 0) : 0;
      if ((db > 0) !== (da > 0)) return (db > 0 ? 1 : 0) - (da > 0 ? 1 : 0);
      if (db !== da) return db - da;
      return (approxCnyComparable(ia) ?? 9e12) - (approxCnyComparable(ib) ?? 9e12) || cmpZh(a[2], b[2]);
    });
  } else if (sort === "price_asc" || sort === "price_desc") {
    const dir = sort === "price_asc" ? 1 : -1;
    const infos = new Map(matchedOffers.map(o => [o, collOfferPriceInfo(o)]));
    const curScales = new Set(
      [...infos.values()]
        .filter(i => regComparableVal(i) !== null && i?.priceKind !== "free")
        .map(i => {
          const u = resolvePriceUnitMeta(i);
          return `${u.curCode}:${u.whole ? 1 : 0}`;
        })
    );
    const useHomogeneous = curScales.size <= 1;
    matchedOffers.sort((a, b) => {
      const ia = infos.get(a);
      const ib = infos.get(b);
      const va = useHomogeneous ? regComparableVal(ia) : approxCnyComparable(ia);
      const vb = useHomogeneous ? regComparableVal(ib) : approxCnyComparable(ib);
      if ((va !== null) !== (vb !== null)) return (va !== null ? 0 : 1) - (vb !== null ? 0 : 1);
      if (va !== vb) return dir * ((va ?? 0) - (vb ?? 0));
      return cmpZh(a[2], b[2]);
    });
  }

  const pg = paginateList(matchedOffers, params.get("page"), 50);
  const directOwnedCnt = matchedOffers.filter(o => o[7] === "owned").length;
  const borrowedCnt = matchedOffers.filter(o => o[7] === "borrowed_family").length;
  $("#coll-count").innerHTML = borrowedCnt > 0
    ? `已入库 <strong>${fmtNum(directOwnedCnt)}</strong> 项（另含家庭共享借入 <strong>${fmtNum(borrowedCnt)}</strong> 项）`
    : `共 <strong>${fmtNum(pg.total)}</strong> 项入库内容`;
  const rowsHtml = pg.slice.map(o => {
    const [oStore, oKind, oName, oSec, oYear, oSys, oDeck, oStatus, oShare, oUrl, oCov, wid, oAcq, oOrd, oPrec, oEd, oRid] = o;
    const thumb = coverUrl(oCov, "card");
    const relHref = oRid ? `#release?id=${encodeURIComponent(oRid)}` : (wid ? `#work?id=${encodeURIComponent(wid)}` : "");
    const shareTag = oStatus === "borrowed_family"
      ? `<span class="badge badge-subtle">家庭共享借入</span>`
      : oStatus === "historical"
        ? `<span class="badge badge-subtle">历史记录</span>`
        : oKind === "demo"
          ? `<span class="badge badge-nom">仅有试玩版</span>`
          : oShare !== "none"
            ? `<span class="badge badge-owned">✓ 已拥有 · ${esc(SHARE_LABELS[oShare] || oShare)}</span>`
            : `<span class="badge badge-owned">✓ 已拥有</span>`;
    const kindCls = oKind === "dlc_substantive" ? "badge-dlc"
      : oKind === "soundtrack" ? "badge-music"
      : oKind === "demo" ? "badge-nom"
      : "badge-subtle";
    const offerPtW = pickCollOfferPlaytimeWork(o, sort === "dur_desc" ? -1 : 1);
    const offerPtLbl = offerPtW ? formatCardPlaytime(offerPtW, true) : "";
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
        ${oDeck === "verified" ? `<span class="badge badge-deck">Deck 已验证</span>` : oDeck === "playable" ? `<span class="badge badge-subtle">Deck 可玩</span>` : ""}
        ${offerPtLbl ? `<div style="font-size:0.74rem;color:#64748b;margin-top:2px;white-space:nowrap">${esc(offerPtLbl)}</div>` : ""}
      </td>
      <td style="white-space:nowrap;font-variant-numeric:tabular-nums;font-size:0.82rem">${esc(formatAcqLabel(oAcq, oOrd, oPrec, false))}</td>
      <td>${shareTag}</td>
      <td>${oUrl ? `<a href="${esc(oUrl)}" target="_blank" rel="noopener noreferrer">商店页 ↗</a>` : `<span>${oYear ?? "—"}</span>`}</td>
    </tr>`;
  }).join("");

  $("#coll-results").innerHTML = pg.slice.length
    ? `<div class="data-table-wrap"><table class="data-table">
        <thead><tr><th>名称</th><th>游戏平台</th><th>内容类型</th><th>入库时间</th><th>收藏状态</th><th>链接</th></tr></thead>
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

function syncCollFromForm(changedField = "") {
  const form = $("#coll-form");
  const curParams = parseHash().params;
  const next = new URLSearchParams();
  const kindV = form.elements.kind.value;
  if (collMode === "offers" || (kindV && kindV !== "game")) next.set("mode", "offers");
  const q = form.elements.q.value.trim();
  if (q) next.set("q", q);
  for (const sel of ["store", "share", "kind", "system", "acq_year", "honor", "mp"]) {
    if (form.elements[sel]?.value) next.set(sel, form.elements[sel].value);
  }
  if (changedField === "dur") {
    const dv = form.elements.dur?.value || "";
    if (dv === "__dyn__") {
      if (curParams.get("dur")) next.set("dur", curParams.get("dur"));
      if (curParams.get("xdur")) next.set("xdur", curParams.get("xdur"));
    } else if (dv) {
      next.set("dur", dv);
    }
  } else {
    const prevDur = curParams.get("dur") || "";
    const dv = form.elements.dur?.value || "";
    if (prevDur) next.set("dur", prevDur);
    else if (dv && dv !== "__dyn__") next.set("dur", dv);
    if (curParams.get("xdur")) next.set("xdur", curParams.get("xdur"));
  }
  if (changedField === "reach") {
    const rv = form.elements.reach?.value || "";
    if (rv === "__dyn__") {
      if (curParams.get("reach")) next.set("reach", curParams.get("reach"));
      if (curParams.get("xreach")) next.set("xreach", curParams.get("xreach"));
    } else if (rv) {
      next.set("reach", rv);
    }
  } else {
    const prevReach = curParams.get("reach") || "";
    const rv = form.elements.reach?.value || "";
    if (prevReach) next.set("reach", prevReach);
    else if (rv && rv !== "__dyn__") next.set("reach", rv);
    if (curParams.get("xreach")) next.set("xreach", curParams.get("xreach"));
  }
  if (changedField === "tag") {
    const tv = form.elements.tag?.value || "";
    const prevTags = curParams.get("tag") || curParams.get("genre") || "";
    const prevXTags = curParams.get("xtag") || curParams.get("xgenre") || "";
    if (tv === "__dyn__") {
      if (prevTags) next.set("tag", prevTags);
      if (prevXTags) next.set("xtag", prevXTags);
    } else if (tv) {
      next.set("tag", tv);
      const remX = splitCsvSet(prevXTags);
      remX.delete(tv);
      if (remX.size) next.set("xtag", [...remX].join(","));
    }
  } else {
    const prevTags = curParams.get("tag") || curParams.get("genre") || "";
    const prevXTags = curParams.get("xtag") || curParams.get("xgenre") || "";
    const tv = form.elements.tag?.value || "";
    if (prevTags) next.set("tag", prevTags);
    else if (tv && tv !== "__dyn__") next.set("tag", tv);
    if (prevXTags) next.set("xtag", prevXTags);
  }
  if (curParams.get("xmp")) next.set("xmp", curParams.get("xmp"));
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

function effectiveAddonOwnInfo(a) {
  const [extId, store, , , , , rawOwnSt, rawAcqAt] = a;
  if (store === "steam") {
    const aid = Number(extId);
    if (aid && LIVE_REVOKED_SET.has(aid)) return { ownSt: "unowned", acqAt: null };
    const dyn = aid ? LIVE_OWNED_MAP.get(aid) : null;
    if (dyn) return { ownSt: "owned", acqAt: rawAcqAt || null };
  } else if (store && extId) {
    const mk = `${store}:${extId}`;
    if (LIVE_MS_REVOKED_SET.has(mk)) return { ownSt: "unowned", acqAt: null };
    const dyn = LIVE_MS_OWNED_MAP.get(mk);
    if (dyn) return { ownSt: "owned", acqAt: rawAcqAt || null };
  }
  return { ownSt: rawOwnSt, acqAt: rawAcqAt };
}

function renderDetailAddonRows(list, currentRid = "") {
  return list.map(a => {
    const [extId, store, aKind, name, yr, rawStCode, , , rawUrl] = a;
    const { ownSt, acqAt } = effectiveAddonOwnInfo(a);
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
  if (!rawRecs?.length || !AWARDS) return { groupsHtml: "", winCnt: 0, inductCnt: 0, nomCnt: 0, rankCnt: 0, mentionCnt: 0, revokedCnt: 0, seriesCount: 0 };
  const activeRecs = rawRecs.filter(r => !r[15]);
  const revokedCnt = rawRecs.length - activeRecs.length;
  const winCnt = activeRecs.filter(r => r[8] === "winner").length;
  const inductCnt = activeRecs.filter(r => r[8] === "inductee").length;
  const rankCnt = activeRecs.filter(r => r[8] === "ranked").length;
  const mentionCnt = activeRecs.filter(r => r[8] === "honorable_mention" || r[8] === "jury_selection").length;
  const nomCnt = activeRecs.length - winCnt - inductCnt - rankCnt - mentionCnt;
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
      const [, catZh, catOrig, dom, , , , roleNote, res, place, tied, score, curl, , nomEdRef, isRev] = r;
      const isRevoked = Boolean(isRev);
      const isWin = !isRevoked && (res === "winner" || res === "inductee");
      const rankText = place
        ? `第 ${place} 名${tied ? " (并列)" : ""}`
        : `${RESULT_LABELS[res] || res}`;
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
          ${isRevoked ? `<span class="badge badge-revoked" title="官方后续取消或撤销此项奖项">已撤销</span> ` : ""}<span class="badge ${isRevoked ? "badge-subtle" : resultBadgeClass(res, place)}">${esc(rankText)}</span>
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
  return { groupsHtml, winCnt, inductCnt, nomCnt, rankCnt, mentionCnt, revokedCnt, seriesCount: seriesSeen.size };
}

const LANG_TOKEN_LABELS = [
  [/^zh[-_](?:hans|cn|sg)/i, "简中"],
  [/^zh[-_](?:hant|tw|hk)/i, "繁中"],
  [/^zh\b/i, "中文"],
  [/^ja\b/i, "日文"],
  [/^en\b/i, "英文"],
  [/^ko\b/i, "韩文"],
  [/^fr\b/i, "法"],
  [/^de\b/i, "德"],
  [/^es\b/i, "西"],
  [/^ru\b/i, "俄"],
  [/^it\b/i, "意"],
  [/^pt\b/i, "葡"],
];

function extractOfferLangLabels(o) {
  const out = [];
  for (const raw of (o?.langs ?? [])) {
    const s = String(raw || "").trim();
    if (!s) continue;
    let mapped = "";
    for (const [re, lbl] of LANG_TOKEN_LABELS) {
      if (re.test(s)) {
        mapped = lbl;
        break;
      }
    }
    if (mapped && !out.includes(mapped)) out.push(mapped);
  }
  if (out.includes("简中") && out.includes("繁中") && out.includes("中文")) {
    return out.filter(x => x !== "中文");
  }
  return out;
}

function formatOfferLangSummary(o) {
  const tags = extractOfferLangLabels(o);
  if (tags.length) {
    const head = tags.slice(0, 5).join(" / ");
    return tags.length > 5 ? `${head} 等 ${tags.length} 种语言` : head;
  }
  if (o?.lcode === 1) return "支持中文";
  if (o?.lcode === 2) return "日文（无中文）";
  if (o?.lcode === 3) return "英文等（无中文）";
  if (o?.lcode === 4) return "无中文";
  return "";
}

function renderOfferLangPillsHtml(o, editionText = "") {
  const tags = extractOfferLangLabels(o);
  if (tags.length) {
    const core = tags.filter(t => ["简中", "繁中", "中文", "日文", "英文", "韩文"].includes(t));
    const restCnt = tags.length - core.length;
    const shown = core.length ? core : tags.slice(0, 3);
    return shown.map(t => {
      const isZh = t === "简中" || t === "繁中" || t === "中文";
      return `<span class="badge ${isZh ? "badge-thinky" : "badge-subtle"}" style="font-size:0.67rem;padding:1px 5px">${esc(t)}</span>`;
    }).join(" ") + (restCnt > 0 && core.length ? ` <span class="badge badge-subtle" style="font-size:0.67rem;padding:1px 5px">+${restCnt} 语</span>` : "");
  }
  const edStr = String(editionText || "");
  if (o?.lcode === 1 && !edStr.includes("中文")) {
    return `<span class="badge badge-thinky" style="font-size:0.68rem;padding:1px 5px">支持中文</span>`;
  }
  if (o?.lcode === 2 && !edStr.includes("日文")) {
    return `<span class="badge badge-subtle" style="font-size:0.68rem;padding:1px 5px">日文</span>`;
  }
  if (o?.lcode === 3 && !edStr.includes("英文") && !edStr.includes("无中文")) {
    return `<span class="badge badge-subtle" style="font-size:0.68rem;padding:1px 5px">英文等</span>`;
  }
  if (o?.lcode === 4 && !edStr.includes("无中文")) {
    return `<span class="badge badge-subtle" style="font-size:0.68rem;padding:1px 5px">无中文</span>`;
  }
  return "";
}

const RETRO_PLATFORM_SET = new Set([
  "Famicom / NES", "Super Famicom / SNES", "Nintendo 64", "Nintendo GameCube", "Wii", "Wii U", "Virtual Boy",
  "Game Boy", "Game Boy Color", "Game Boy Advance", "Nintendo DS", "Nintendo DSi", "Nintendo 3DS",
  "PlayStation", "PlayStation 2", "PlayStation 3", "PSP", "PlayStation Portable", "PlayStation Vita",
  "Xbox", "Xbox 360", "Dreamcast", "Sega Saturn", "Mega Drive / Genesis", "Master System", "Game Gear",
  "Sega CD", "Sega 32X", "街机", "PC Engine", "TurboGrafx-16 / PC Engine", "Neo Geo", "3DO",
  "WonderSwan", "WonderSwan Color", "Atari 2600", "Atari 5200", "Atari 7800", "Atari 8-bit", "Atari ST",
  "Atari Jaguar", "Atari Lynx", "ColecoVision", "Intellivision", "Commodore 64", "Amiga", "ZX Spectrum",
  "MSX", "Apple II", "FM Towns", "PC-88", "Sharp X68000",
]);

function classifyHistoricalMediumLabel(ekind, platsArr, edYear, workYear) {
  const ps = new Set(platsArr || []);
  const modernConsoleSet = new Set(["PlayStation 5", "PlayStation 4", "Nintendo Switch", "Nintendo Switch 2", "Xbox Series X|S", "Xbox One"]);
  const pcSet = new Set(["Windows", "PC (Microsoft Windows)", "macOS", "Linux", "DOS", "PC-98"]);
  const mobSet = new Set(["iOS", "Android"]);
  const hasRetro = [...ps].some(p => RETRO_PLATFORM_SET.has(p));
  const hasModernCon = [...ps].some(p => modernConsoleSet.has(p));
  const hasPc = [...ps].some(p => pcSet.has(p));
  const hasMob = [...ps].some(p => mobSet.has(p));
  if (hasRetro && !hasModernCon && !hasPc) return "经典主机或街机";
  if (hasPc && !hasModernCon && !hasRetro && !hasMob) {
    return (edYear && edYear <= 2008) || (workYear && workYear <= 2008 && ekind === "original") ? "PC 早期发行版" : "PC 发行版";
  }
  if (hasModernCon && !hasPc) return "主机发行版";
  if (hasMob && !hasModernCon && !hasPc) return "移动平台版";
  if (hasModernCon && hasPc) return "跨平台发行";
  return hasRetro ? "经典平台发行" : "其他平台版";
}

const EDITION_CHANNEL_PLAT_MAP = {
  ios: new Set(["iOS"]),
  android: new Set(["Android"]),
  playstation_store: new Set(["PlayStation 5", "PlayStation 4", "PlayStation 3", "PlayStation Vita", "PSP", "PlayStation Portable", "PlayStation", "PlayStation VR", "PlayStation VR2"]),
  xbox_store: new Set(["Xbox Series X|S", "Xbox One", "Xbox 360", "Xbox"]),
  nintendo_eshop: new Set(["Nintendo Switch", "Nintendo Switch 2", "Wii U", "Nintendo 3DS"]),
  nintendo_nso: new Set(["Nintendo Switch", "Nintendo Switch 2", "Famicom / NES", "Super Famicom / SNES", "Nintendo 64", "Nintendo GameCube", "Game Boy", "Game Boy Color", "Game Boy Advance", "Mega Drive / Genesis"]),
  vr_store: new Set(["Meta Quest", "VR 设备", "PlayStation VR", "PlayStation VR2"]),
  dlsite: new Set(["Windows", "PC (Microsoft Windows)", "macOS", "Linux", "DOS", "PC-98"]),
  dmm: new Set(["Windows", "PC (Microsoft Windows)", "macOS", "Linux", "DOS", "PC-98"]),
  vn_store: new Set(["Windows", "PC (Microsoft Windows)", "macOS", "Linux", "DOS", "PC-98"]),
  itch: new Set(["Windows", "PC (Microsoft Windows)", "macOS", "Linux", "网页浏览器"]),
  gog: new Set(["Windows", "PC (Microsoft Windows)", "macOS", "Linux"]),
  epic: new Set(["Windows", "PC (Microsoft Windows)", "macOS"]),
  humble: new Set(["Windows", "PC (Microsoft Windows)", "macOS", "Linux"]),
  ea_app: new Set(["Windows", "PC (Microsoft Windows)", "macOS"]),
  ubisoft: new Set(["Windows", "PC (Microsoft Windows)"]),
  ubisoft_store: new Set(["Windows", "PC (Microsoft Windows)"]),
  battle_net: new Set(["Windows", "PC (Microsoft Windows)", "macOS"]),
  web_play: new Set(["Windows", "PC (Microsoft Windows)", "macOS", "Linux", "网页浏览器"]),
  ifdb_play: new Set(["Windows", "PC (Microsoft Windows)", "macOS", "Linux", "网页浏览器"]),
  ldjam: new Set(["Windows", "PC (Microsoft Windows)", "macOS", "Linux", "网页浏览器"]),
  digipen: new Set(["Windows", "PC (Microsoft Windows)", "macOS", "Linux"]),
  moddb: new Set(["Windows", "PC (Microsoft Windows)", "macOS", "Linux"]),
  freem_wodicon: new Set(["Windows", "PC (Microsoft Windows)", "macOS", "Linux"]),
  official_dl: new Set(["Windows", "PC (Microsoft Windows)", "macOS", "Linux", "网页浏览器"]),
  archive_org: new Set(["Windows", "PC (Microsoft Windows)", "DOS", "PC-98", "网页浏览器"]),
};

const GENERIC_EDITION_NAMES = new Set(["原版", "后续平台移植版", "平台移植版", "首发版"]);

function shortChannelPillName(lbl) {
  return String(lbl || "")
    .replace("DMM / FANZA", "DMM")
    .replace("iOS App Store", "App Store")
    .replace("PlayStation 商店", "PlayStation")
    .replace("Xbox 商店", "Xbox")
    .replace("Epic 商店", "Epic")
    .replace("Meta Quest 商店", "Meta Quest")
    .trim();
}

let SW2_NS_EXT_SET = new Set();

function isSwitch2OnlyNsExt(extPart) {
  const s = String(extPart || "");
  if (!s) return false;
  if (/^0400/i.test(s)) return true;
  if (SW2_NS_EXT_SET.has(s)) return true;
  if (Array.isArray(CATALOG?.sw2_ns) && CATALOG.sw2_ns.includes(s)) {
    SW2_NS_EXT_SET.add(s);
    return true;
  }
  if (typeof RELEASE_BY_ID !== "undefined" && RELEASE_BY_ID instanceof Map) {
    const rel = RELEASE_BY_ID.get(makeReleaseId("nintendo_eshop", s));
    if (rel?.systems?.includes("Nintendo Switch 2") && !rel.systems.includes("Nintendo Switch")) return true;
  }
  return false;
}

function storeMinLaunchYearForEditionId(eid, plats = null) {
  const s = String(eid || "");
  if (Array.isArray(plats) && plats.includes("Nintendo Switch 2") && !plats.includes("Nintendo Switch")) return 2025;
  if (/:gog-[^:]+$/.test(s)) return STORE_MIN_LAUNCH_YEAR.gog;
  if (/:(?:stcat|steam-comp|steam|stbun)-[^:]+$/.test(s)) return STORE_MIN_LAUNCH_YEAR.steam;
  const nsMatch = s.match(/:ns-([^:]+)$/);
  if (nsMatch) {
    return isSwitch2OnlyNsExt(nsMatch[1]) ? 2025 : STORE_MIN_LAUNCH_YEAR.nintendo_eshop;
  }
  if (/:epic-[^:]+$/.test(s)) return STORE_MIN_LAUNCH_YEAR.epic;
  return 0;
}

function inferStoreAutoEditionPlats(eid, detail) {
  const s = String(eid || "");
  const m = s.match(/:(stcat|steam-comp|steam|stbun|ns|gog|epic)-([^:]+)$/);
  if (!m) return detail?.plats ?? [];
  const [, tag, extPart] = m;
  const targetStore = tag === "ns" ? "nintendo_eshop" : (tag === "gog" ? "gog" : (tag === "epic" ? "epic" : "steam"));
  for (const o of (detail?.offers ?? [])) {
    if (!o?.systems?.length) continue;
    if (o.ed_id === s || (o.store === targetStore && String(o.ext ?? "") === extPart)) {
      return o.systems;
    }
  }
  if (typeof RELEASE_BY_ID !== "undefined" && RELEASE_BY_ID instanceof Map) {
    const relKeys = tag === "stbun"
      ? [`steam:bundle:${extPart}`, `steam:app:${extPart}`]
      : [makeReleaseId(targetStore, extPart)];
    for (const rk of relKeys) {
      const rel = RELEASE_BY_ID.get(rk);
      if (rel?.systems?.length) return rel.systems;
    }
  }
  return tag === "ns" ? ["Nintendo Switch"] : ["Windows"];
}

function resolveEditionPresentation(edTuple, detail, context = {}) {
  const [eid, ename, ekind, edate, rawPlatsArr, edCov, edRels] = edTuple;
  const normSys = p => (p === "PC (Microsoft Windows)" ? "Windows" : p);
  const storeFallbackPlats = inferStoreAutoEditionPlats(eid, detail);
  const uniqPlats = [...new Set((rawPlatsArr?.length ? rawPlatsArr : storeFallbackPlats).map(normSys))];
  const platSet = new Set(uniqPlats);
  const allRelRows = Array.isArray(edRels) ? edRels : [];
  const relRowsForPlats = uniqPlats.length ? allRelRows.filter(r => platSet.has(normSys(r[0]))) : allRelRows;
  const isNarrowedPlats = Boolean(rawPlatsArr?.length && detail?.plats?.length && uniqPlats.length < detail.plats.length);
  const relRows = relRowsForPlats.length ? relRowsForPlats : (isNarrowedPlats ? [] : allRelRows);
  const minEdStoreYr = storeMinLaunchYearForEditionId(eid, uniqPlats);
  const rawCleanEdDate0 = edate ? String(edate).replace(/T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?$/i, "") : "";
  const rawCleanEdDate = (minEdStoreYr && rawCleanEdDate0 && Number(rawCleanEdDate0.slice(0, 4)) < minEdStoreYr) ? "" : rawCleanEdDate0;
  const earliestPlatDate0 = isNarrowedPlats ? (relRowsForPlats.map(r => r[1]).filter(Boolean).sort()[0] || "") : "";
  const earliestPlatDate = (minEdStoreYr && earliestPlatDate0 && Number(earliestPlatDate0.slice(0, 4)) < minEdStoreYr) ? "" : earliestPlatDate0;
  const cleanEdDate = earliestPlatDate || rawCleanEdDate;
  const edYr = cleanEdDate ? Number(cleanEdDate.slice(0, 4)) : null;
  const workYear = context.workYear ?? (detail?.date ? Number(String(detail.date).slice(0, 4)) : null);
  const medLabel = classifyHistoricalMediumLabel(ekind, uniqPlats, edYr, workYear);

  const isGenericName = !ename || GENERIC_EDITION_NAMES.has(ename) || ename === eid;
  const displayTitle = isGenericName ? (detail?.t || ename || eid) : ename;

  const baseOffers = (detail?.offers ?? []).filter(o => o.role !== "included_work" && o.kind !== "bundle" && o.kind !== "demo");
  const offerStoreSet = new Set((detail?.offers ?? []).map(o => o.store).filter(Boolean));
  const baseOfferYears = context.baseOfferYears?.length
    ? context.baseOfferYears
    : baseOffers.map(o => Number(o.year)).filter(Boolean);
  const hasOffers = baseOffers.length > 0;
  const minOfferYr = baseOfferYears.length ? Math.min(...baseOfferYears) : null;
  const strictlyEarlier = Boolean(hasOffers && edYr && minOfferYr && (minOfferYr - edYr) >= 1);
  const sameOrLaterEra = Boolean(hasOffers && !strictlyEarlier);

  const modernConSet = new Set(["PlayStation 5", "PlayStation 4", "Nintendo Switch", "Nintendo Switch 2", "Xbox Series X|S", "Xbox One"]);
  const pcSet = new Set(["Windows", "macOS", "Linux", "DOS", "PC-98"]);
  const mobSet = new Set(["iOS", "Android"]);
  const vrSet = new Set(["Meta Quest", "VR 设备", "PlayStation VR", "PlayStation VR2"]);
  const hasRetro = uniqPlats.some(p => RETRO_PLATFORM_SET.has(p));
  const hasModernCon = uniqPlats.some(p => modernConSet.has(p));
  const hasPc = uniqPlats.some(p => pcSet.has(p));
  const hasMob = uniqPlats.some(p => mobSet.has(p));
  const hasVr = uniqPlats.some(p => vrSet.has(p));

  const matchedChannels = (detail?.channels ?? []).filter(([chKey]) => {
    if (offerStoreSet.has(chKey)) return false;
    const chPlats = EDITION_CHANNEL_PLAT_MAP[chKey];
    if (!chPlats || !uniqPlats.length) return true;
    return uniqPlats.some(p => chPlats.has(p));
  });
  const officialSite = (detail?.ext ?? []).find(e => e[0] === "official_site" && e[2]) || null;

  const shortPlats = uniqPlats.slice(0, 2).map(p => SYS_SHORT[p] || p).join(" / ") + (uniqPlats.length > 2 ? " 等" : "");
  const chPillSummary = matchedChannels.length
    ? `${matchedChannels.slice(0, 2).map(c => shortChannelPillName(c[1])).join(" / ")}${matchedChannels.length > 2 ? " 等" : ""}`
    : "";

  let posLabel = "";
  let pillLabel = "";
  if (!isGenericName) {
    posLabel = EDITION_KIND_LABELS[ekind] || "其他版本";
    pillLabel = ename.length > 24 ? `${ename.slice(0, 24)}…` : ename;
  } else if (eid.endsWith(":ports") || ekind === "port") {
    if (hasMob && !hasPc && !hasModernCon) posLabel = "移动平台移植版";
    else if (hasModernCon && !hasPc) posLabel = "主机移植版";
    else if (uniqPlats.length === 1) posLabel = hasRetro ? "经典平台移植版" : "平台移植版";
    else posLabel = "跨平台移植版";
    pillLabel = shortPlats ? `${shortPlats} 移植版` : "平台移植版";
  } else if (sameOrLaterEra) {
    if (hasMob && !hasModernCon && !hasPc && !hasVr) {
      posLabel = "移动平台版";
      pillLabel = shortPlats ? `${shortPlats} 版` : "移动平台版";
    } else if (hasVr && !hasModernCon && !hasPc) {
      posLabel = "VR 平台版";
      pillLabel = shortPlats ? `${shortPlats} 版` : "VR 平台版";
    } else if (hasModernCon && !hasPc && !hasMob) {
      posLabel = "主机平台版";
      pillLabel = shortPlats ? `${shortPlats} 版` : "主机平台版";
    } else if (hasRetro && !hasModernCon && !hasPc) {
      posLabel = "经典平台版";
      pillLabel = shortPlats ? `${shortPlats} 版` : "经典平台版";
    } else {
      posLabel = "其他平台版";
      pillLabel = chPillSummary || (shortPlats ? `${shortPlats} 版` : "其他平台版");
    }
  } else if (strictlyEarlier) {
    if (hasRetro && !hasModernCon && !hasPc) posLabel = "经典平台首发版";
    else if (hasPc && hasMob) posLabel = "首发多平台版";
    else if (hasModernCon && !hasPc) posLabel = "主机首发版";
    else if (hasMob && !hasPc && !hasModernCon) posLabel = "移动平台首发版";
    else posLabel = "早期首发版";
    pillLabel = chPillSummary ? `${chPillSummary}${chPillSummary.endsWith("等") ? "首发版" : " 首发版"}` : posLabel;
  } else {
    if (hasRetro && !hasModernCon && !hasPc) {
      posLabel = "经典平台版";
      pillLabel = shortPlats ? `${shortPlats} 版` : "经典平台版";
    } else if (hasModernCon && !hasPc) {
      posLabel = "主机发行版";
      pillLabel = shortPlats ? `${shortPlats} 版` : "主机发行版";
    } else if (hasMob && !hasPc && !hasModernCon) {
      posLabel = "移动平台版";
      pillLabel = shortPlats ? `${shortPlats} 版` : "移动平台版";
    } else if (hasVr && !hasPc && !hasModernCon) {
      posLabel = "VR 平台版";
      pillLabel = shortPlats ? `${shortPlats} 版` : "VR 平台版";
    } else {
      posLabel = medLabel;
      pillLabel = matchedChannels.length ? `${shortChannelPillName(matchedChannels[0][1])} 发行版` : (shortPlats ? `${shortPlats} 版` : medLabel);
    }
  }

  const channelLine = matchedChannels.length
    ? `${matchedChannels.slice(0, 3).map(c => shortChannelPillName(c[1])).join(" · ")}${matchedChannels.length > 3 ? " 等" : ""}`
    : (officialSite ? "官方网站" : medLabel);

  const hasFreeCh = matchedChannels.some(c => Boolean(c[3]));
  const hasUrlCh = matchedChannels.some(c => Boolean(c[2]));
  const availStatusHtml = hasFreeCh
    ? `<span class="badge badge-web-free">免费获取</span>`
    : hasUrlCh
      ? `<span style="color:#334155;font-size:0.8rem">其他渠道版本</span>`
      : hasRetro && !hasModernCon
        ? `<span style="color:#64748b;font-size:0.8rem">历史老主机</span>`
        : `<span style="color:#64748b;font-size:0.8rem">${esc(medLabel)}</span>`;

  const firstLinkedCh = matchedChannels.find(c => Boolean(c[2]));
  const primaryExtLink = firstLinkedCh
    ? { label: shortChannelPillName(firstLinkedCh[1]), url: firstLinkedCh[2] }
    : (officialSite ? { label: "官网", url: officialSite[2] } : null);

  const edPubs = dedupCaseInsensitiveList(relRows.map(r => r[2]).filter(Boolean));
  const pubs = edPubs.length ? edPubs : dedupCaseInsensitiveList(detail?.pubs);

  return {
    eid,
    ekind,
    isGenericName,
    displayTitle,
    cleanEdDate,
    edYr,
    uniqPlats,
    edCov,
    medLabel,
    posLabel,
    pillLabel,
    matchedChannels,
    officialSite,
    channelLine,
    availStatusHtml,
    primaryExtLink,
    relRows,
    pubs,
  };
}

function collectConsolidatedWorkVersions(detail) {
  const staticOffers = detail?.offers ?? [];
  const offers = staticOffers.map(o => ({ ...o }));
  const wMem = detail?.id ? WORK_BY_ID.get(detail.id) : null;
  if (wMem?.vers?.length) {
    const knownRids = new Set(offers.map(o => o.rid).filter(Boolean));
    for (const v of wMem.vers) {
      if (!v?._edgeAdded || !v[10]) continue;
      const synRid = v._edgeRid || makeReleaseId(v[0], v[10]);
      if (knownRids.has(synRid)) continue;
      knownRids.add(synRid);
      offers.unshift({
        rid: synRid,
        store: v[0],
        name: detail.t || wMem.title,
        edition: v[7],
        year: detail.yr || wMem.year || null,
        sale: "live",
        systems: v[1] || [],
        status: v[8] || "owned",
        share: v[2] || "none",
        kind: v[9] || "game",
        prod_kind: "game",
        role: "base_game",
        acq: v[4] || null,
        ord: v[5] ?? null,
        prec: v[6] || null,
        url: v[0] === "steam" ? `https://store.steampowered.com/app/${v[10]}/` : defaultMultiStoreUrl(v[0], v[10]),
      });
    }
  }

  const rawEditions = detail?.editions ?? [];
  const edById = new Map();
  for (const ed of rawEditions) {
    if (Array.isArray(ed) && ed.length >= 4 && ed[0]) edById.set(ed[0], ed);
  }
  const absorbedEdIds = new Set();
  const normEdKey = s => normSearch(s).replace(/[^\p{L}\p{N}]+/gu, "");

  const normSysName = p => (p === "PC (Microsoft Windows)" ? "Windows" : p);
  const offerTargetPlats = o => {
    const direct = (o.systems ?? []).map(normSysName).filter(Boolean);
    if (direct.length) return [...new Set(direct)];
    if (o.store === "nintendo_eshop") return ["Nintendo Switch", "Nintendo Switch 2"];
    if (["steam", "gog", "epic", "ea_app", "itch", "dlsite"].includes(o.store)) return ["Windows", "macOS", "Linux"];
    if (o.store === "playstation_store") return ["PlayStation 5", "PlayStation 4", "PlayStation 3", "PlayStation Vita"];
    if (o.store === "xbox_store") return ["Xbox Series X|S", "Xbox One", "Xbox 360"];
    return [];
  };

  const pickEditionPlatformDate = (ed, oPlats, oYear) => {
    const rels = Array.isArray(ed?.[6]) ? ed[6] : [];
    let bestPlat = "";
    let bestPlatYr = "";
    for (const rr of rels) {
      if (!Array.isArray(rr) || !rr[0] || !rr[1]) continue;
      const pn = normSysName(rr[0]);
      if (oPlats.length && !oPlats.includes(pn)) continue;
      const rd = String(rr[1]).replace(/T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?$/i, "");
      if (!/^\d{4}/.test(rd)) continue;
      if (!bestPlat || rd < bestPlat) bestPlat = rd;
      if (oYear && Number(rd.slice(0, 4)) === Number(oYear) && (!bestPlatYr || rd < bestPlatYr)) {
        bestPlatYr = rd;
      }
    }
    if (bestPlatYr) return bestPlatYr;
    const rawEdDate = ed?.[3] ? String(ed[3]).replace(/T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?$/i, "") : "";
    if (oYear && Number(oYear) > 0) {
      if (rawEdDate && /^\d{4}/.test(rawEdDate) && Number(rawEdDate.slice(0, 4)) === Number(oYear)) {
        const edHasOtherPlatDate = rels.length > 0 && rels.some(rr => rr?.[0] && rr?.[1] && !oPlats.includes(normSysName(rr[0])) && String(rr[1]).startsWith(rawEdDate.slice(0, 10)));
        if (!edHasOtherPlatDate) return rawEdDate;
      }
      return "";
    }
    if (bestPlat) return bestPlat;
    return rawEdDate;
  };

  for (const o of offers) {
    const oPlats = offerTargetPlats(o);
    const directEd = o.ed_id ? edById.get(o.ed_id) : null;
    if (directEd) {
      const directHasDistinctDiff = Boolean(o.diff && directEd[7] && o.diff !== directEd[7]);
      if (!directHasDistinctDiff) absorbedEdIds.add(directEd[0]);
      if (!o.date) {
        const pickedDt = pickEditionPlatformDate(directEd, oPlats, o.year);
        if (pickedDt) o.date = pickedDt;
      }
      if (!o.cov && directEd[5]) o.cov = directEd[5];
      if (!o.diff && directEd[7]) o.diff = directEd[7];
    }
    const oKey = normEdKey(o.name);
    if (oKey.length >= 4) {
      for (const ed of rawEditions) {
        const [eid, ename, ekind, edate, edPlats, edCov, , edDiff] = ed;
        if (!eid || eid.endsWith(":original") || eid.endsWith(":ports")) continue;
        if (o.diff && edDiff && o.diff !== edDiff) continue;
        const edPlatsNorm = (edPlats ?? []).map(normSysName).filter(Boolean);
        const platCompat = !edPlatsNorm.length || !oPlats.length || edPlatsNorm.some(p => oPlats.includes(p));
        const pickedSecDate = pickEditionPlatformDate(ed, oPlats, o.year);
        const effEdDate = pickedSecDate || (edate ? String(edate).replace(/T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?$/i, "") : "");
        const dateCompat = !o.year || !effEdDate || Math.abs(Number(o.year) - Number(effEdDate.slice(0, 4))) <= 1;
        if (platCompat && normEdKey(ename) === oKey && dateCompat) {
          absorbedEdIds.add(eid);
          if (!o.date && pickedSecDate && (!o.year || Number(pickedSecDate.slice(0, 4)) === Number(o.year))) o.date = pickedSecDate;
          if (!o.cov && edCov) o.cov = edCov;
          if (!o.diff && edDiff) o.diff = edDiff;
          if ((!o.edition || o.edition === "Steam 版" || o.edition === "Switch 数字版") && ekind === "remaster") {
            o.edition = `${o.store === "steam" ? "Steam " : o.store === "nintendo_eshop" ? "Switch " : ""}高清复刻版`;
          }
        }
      }
    }
  }

  const coveredOfferSystems = new Set();
  const baseOfferYears = [];
  for (const o of offers) {
    if (o.role === "included_work" || o.kind === "bundle" || o.kind === "demo") continue;
    for (const s of (o.systems ?? [])) coveredOfferSystems.add(normSysName(s));
    if (o.store === "nintendo_eshop") coveredOfferSystems.add("Nintendo Switch");
    if (o.year) baseOfferYears.push(Number(o.year));
  }
  const origDateClean = detail?.date ? String(detail.date).replace(/T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?$/i, "") : "";
  const origYearNum = origDateClean ? Number(origDateClean.slice(0, 4)) : (wMem?.year || null);

  const platMinDate = new Map();
  for (const ed of rawEditions) {
    for (const rr of (ed?.[6] ?? [])) {
      if (!Array.isArray(rr) || !rr[0] || !rr[1]) continue;
      const pn = normSysName(rr[0]);
      const rd = String(rr[1]).replace(/T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?$/i, "");
      if (/^\d{4}-\d{2}-\d{2}/.test(rd)) {
        const prev = platMinDate.get(pn);
        if (!prev || rd < prev) platMinDate.set(pn, rd);
      }
    }
  }

  for (const o of offers) {
    const minStoreYr = STORE_MIN_LAUNCH_YEAR[o.store] || 0;
    if (minStoreYr) {
      if (o.year && Number(o.year) < minStoreYr) o.year = null;
      if (o.date && Number(String(o.date).slice(0, 4)) < minStoreYr) o.date = "";
    }
    if (o.date || o.role !== "base_game") continue;
    const oPlats = offerTargetPlats(o);
    let matchedPlatDate = "";
    if (o.year) {
      for (const p of oPlats) {
        const pd = platMinDate.get(p);
        if (pd && Number(pd.slice(0, 4)) === Number(o.year) && (!minStoreYr || Number(pd.slice(0, 4)) >= minStoreYr)) {
          if (!matchedPlatDate || pd < matchedPlatDate) matchedPlatDate = pd;
        }
      }
    }
    if (matchedPlatDate) {
      o.date = matchedPlatDate;
    } else if (
      origDateClean && origDateClean.length >= 7 && o.year && origYearNum && Number(o.year) === origYearNum
      && (!minStoreYr || origYearNum >= minStoreYr)
    ) {
      const platHasOtherYear = oPlats.some(p => platMinDate.has(p) && Number(platMinDate.get(p).slice(0, 4)) !== origYearNum);
      if (!platHasOtherYear) {
        o.date = origDateClean;
      }
    }
  }

  const offerStoreSet = new Set(offers.map(o => o.store).filter(Boolean));
  const hasDistinctPcChannel = (detail?.channels ?? []).some(
    ([chKey]) => ["dlsite", "dmm", "vn_store", "itch"].includes(chKey) && !offerStoreSet.has(chKey)
  );
  const canonOrigId = detail?.id ? `ed:${detail.id}:original` : "";
  const canonOrigEd = canonOrigId ? rawEditions.find(e => e?.[0] === canonOrigId) : null;
  const canonOrigPlats = new Set(((canonOrigEd?.[4]?.length ? canonOrigEd[4] : [])).map(normSysName));
  const pcOrigSet = new Set(["Windows", "macOS", "Linux", "DOS", "PC-98"]);

  const keptEditions = [];
  for (const ed of rawEditions) {
    const [eid, ename, ekind, edate, edPlats, edCov, edRels, edDiff] = ed;
    if (!eid || absorbedEdIds.has(eid)) continue;
    const storeFallbackPlats = inferStoreAutoEditionPlats(eid, detail);
    const rawPlats = (edPlats?.length ? edPlats : storeFallbackPlats).map(normSysName);
    const uniqPlats = [...new Set(rawPlats)];
    const edYr = edate ? Number(String(edate).slice(0, 4)) : null;
    const pushEd = platsArr => {
      keptEditions.push(edDiff ? [eid, ename, ekind, edate, platsArr, edCov, edRels, edDiff] : [eid, ename, ekind, edate, platsArr, edCov, edRels]);
    };
    if (eid.endsWith(":ports")) {
      const uncoveredPorts = uniqPlats.filter(p => !coveredOfferSystems.has(p));
      if (!uncoveredPorts.length && !edDiff) continue;
      pushEd(uncoveredPorts.length ? uncoveredPorts : uniqPlats);
      continue;
    }
    if (eid.endsWith(":original") && canonOrigEd && eid !== canonOrigId && GENERIC_EDITION_NAMES.has(ename)) {
      const extraMergedPlats = uniqPlats.filter(p => !coveredOfferSystems.has(p) && !canonOrigPlats.has(p));
      if (!extraMergedPlats.length && !edDiff) continue;
      pushEd(extraMergedPlats.length ? extraMergedPlats : uniqPlats);
      continue;
    }
    if (eid.endsWith(":original") && offers.length > 0) {
      const uncoveredOrig = uniqPlats.filter(p => !coveredOfferSystems.has(p));
      const sameLaunchEra = edYr && baseOfferYears.some(y => Math.abs(y - edYr) <= 1);
      if (!uncoveredOrig.length && sameLaunchEra) {
        const pcPlats = uniqPlats.filter(p => pcOrigSet.has(p));
        if (hasDistinctPcChannel && pcPlats.length) {
          pushEd(pcPlats);
        } else if (edDiff) {
          pushEd(pcPlats.length ? pcPlats : uniqPlats);
        }
        continue;
      }
      const effOrigPlats = (uncoveredOrig.length && sameLaunchEra) ? uncoveredOrig : uniqPlats;
      pushEd(effOrigPlats);
      continue;
    }
    pushEd(uniqPlats);
  }

  const sortDateKey = (dateStr, yrNum) => {
    if (dateStr && /^\d{4}-\d{2}-\d{2}/.test(String(dateStr))) return String(dateStr).slice(0, 10);
    if (dateStr && /^\d{4}/.test(String(dateStr))) return `${String(dateStr).slice(0, 4)}-99-99`;
    if (yrNum) return `${yrNum}-99-99`;
    return "9999-99-99";
  };

  const items = [];
  for (const o of offers) {
    const rid = o.rid || makeReleaseId(o.store, extractSteamAid(o.url) || o.name);
    items.push({
      type: "offer",
      rid,
      sortKey: sortDateKey(o.date, o.year),
      roleOrd: o.role === "included_work" || o.kind === "bundle" ? 2 : (o.kind === "demo" ? 3 : 0),
      storeOrd: o.store === "steam" ? 0 : o.store === "gog" ? 1 : o.store === "nintendo_eshop" ? 2 : 3,
      offer: o,
    });
  }
  for (const ed of keptEditions) {
    const presSort = resolveEditionPresentation(ed, detail, { workYear: origYearNum, baseOfferYears });
    const rawDateStr = ed[3] ? String(ed[3]).replace(/T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?$/i, "") : "";
    const isNarrowedLater = Boolean(presSort.cleanEdDate && rawDateStr && presSort.cleanEdDate !== rawDateStr);
    items.push({
      type: "edition",
      rid: ed[0],
      sortKey: sortDateKey(presSort.cleanEdDate || ed[3], null),
      roleOrd: (ed[2] === "original" && !isNarrowedLater) ? -1 : 1,
      storeOrd: 4,
      edition: ed,
    });
  }
  for (const s of (detail?.subs ?? [])) {
    items.push({
      type: "nso",
      rid: "",
      sortKey: "9998-00-00",
      roleOrd: 1,
      storeOrd: 5,
      sub: s,
    });
  }

  items.sort((a, b) => {
    if (a.sortKey !== b.sortKey) return a.sortKey.localeCompare(b.sortKey);
    if (a.roleOrd !== b.roleOrd) return a.roleOrd - b.roleOrd;
    return a.storeOrd - b.storeOrd;
  });
  return { items, workYear: origYearNum, baseOfferYears };
}

function renderVersionsComparisonTable(detail, currentRid = "") {
  const { items, workYear, baseOfferYears } = collectConsolidatedWorkVersions(detail);
  if (!items.length) return "";

  const rowsHtml = items.map(entry => {
    if (entry.type === "nso") {
      const s = entry.sub;
      const tierLbl = s[0] === 3 ? "Switch 2 · NSO + 扩充包" : s[0] === 2 ? "Switch · NSO + 扩充包" : "Switch · NSO 会员库";
      const scopeNote = s[2] === 1 ? "欧美服会员库" : s[2] === 2 ? "日服会员库" : "港 / 日 / 欧美服会员库";
      const playSys = s[0] === 3 ? "Nintendo Switch 2" : "Switch / Switch 2";
      const nsoUrl = s[3] || "";
      return `<tr>
        <td style="white-space:nowrap;font-variant-numeric:tabular-nums;color:#475569;font-size:0.81rem">持续收录</td>
        <td>
          <div class="ver-row-cell">
            <div>
              <strong>${esc(detail.t)}（${esc(s[1])} 经典版）</strong>
              <div style="font-size:0.73rem;color:#64748b;margin-top:2px">${esc(scopeNote)} · 订阅期内可直接游玩</div>
            </div>
          </div>
        </td>
        <td><span class="badge badge-nso">${esc(tierLbl)}</span></td>
        <td>${esc(playSys)}</td>
        <td>—</td>
        <td><span class="badge badge-nso">${esc(formatNsoPillText(s, false))}</span></td>
        <td style="white-space:nowrap">${nsoUrl ? `<a href="${esc(nsoUrl)}" target="_blank" rel="noopener noreferrer">阵容页 ↗</a>` : "—"}</td>
      </tr>`;
    }

    if (entry.type === "edition") {
      const ed = entry.edition;
      const eid = ed[0];
      const isCur = Boolean(currentRid && eid === currentRid);
      const pres = resolveEditionPresentation(ed, detail, { workYear, baseOfferYears });
      const eCovCode = pres.edCov || detail.cov;
      const eThumb = coverUrl(eCovCode, "card");
      const eFb = fallbackCoverUrl(eCovCode, "card", detail.cov);
      const subParts = [
        pres.isGenericName && detail.en && detail.en !== detail.t ? detail.en : "",
        pres.pubs.length ? `发行：${pres.pubs.slice(0, 2).join("、")}` : "",
      ].filter(Boolean);
      const sysShortStr = pres.uniqPlats.map(p => SYS_SHORT[p] || p).join(" / ") || "—";
      return `<tr${isCur ? ' class="ver-current-row"' : ""}>
        <td style="white-space:nowrap;font-variant-numeric:tabular-nums;color:#475569;font-size:0.81rem">${esc(pres.cleanEdDate || "—")}</td>
        <td>
          <div class="ver-row-cell">
            ${eThumb ? `<img class="ver-row-thumb" src="${esc(eThumb)}" data-fb="${esc(eFb)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}
            <div>
              <a href="#release?id=${encodeURIComponent(eid)}"><strong>${esc(pres.displayTitle)}</strong></a>
              ${subParts.length ? `<div style="font-size:0.73rem;color:#64748b;margin-top:2px">${esc(subParts.join(" · "))}</div>` : ""}
            </div>
          </div>
        </td>
        <td>
          <div style="font-weight:550">${esc(pres.posLabel)}</div>
          ${ed[7] && !isCur ? `<div class="ver-diff-note">${esc(ed[7])}</div>` : ""}
        </td>
        <td>
          <div>${esc(pres.channelLine)}</div>
          <div style="font-size:0.73rem;color:#64748b">${esc(sysShortStr)}</div>
        </td>
        <td>—</td>
        <td>${pres.availStatusHtml}</td>
        <td style="white-space:nowrap">
          <a class="release-detail-link" href="#release?id=${encodeURIComponent(eid)}">${isCur ? "当前查看" : "版本页 →"}</a>
          ${pres.primaryExtLink ? ` · <a href="${esc(pres.primaryExtLink.url)}" target="_blank" rel="noopener noreferrer">${esc(pres.primaryExtLink.label)} ↗</a>` : ""}
        </td>
      </tr>`;
    }

    const o = entry.offer;
    const rid = entry.rid;
    const isCur = Boolean(currentRid && (rid === currentRid || o.ed_id === currentRid));
    const oAid = o.store === "steam" ? extractSteamAid(o.url) : null;
    const oBid = o.store === "steam" && !oAid ? extractSteamBundleId(o.url) : null;
    const oRefId = oAid || (oBid ? `b:${oBid}` : null);
    const msAnyExtId = o.store !== "steam" ? (o.ext || extractStoreExtFromRid(o.store, rid)) : null;
    const msExtId = (o.store === "nintendo_eshop" || o.store === "gog") ? msAnyExtId : null;
    const dynSteamOwn = oAid ? LIVE_OWNED_MAP.get(Number(oAid)) : null;
    const dynSteamRev = Boolean(oAid && LIVE_REVOKED_SET.has(Number(oAid)));
    const dynMsOwn = msAnyExtId ? LIVE_MS_OWNED_MAP.get(`${o.store}:${msAnyExtId}`) : null;
    const dynMsRev = Boolean(msAnyExtId && LIVE_MS_REVOKED_SET.has(`${o.store}:${msAnyExtId}`));
    const effStatus = (dynSteamRev || dynMsRev)
      ? (o.status === "borrowed_family" ? "borrowed_family" : "unowned")
      : ((o.status === "unowned" || o.status === "borrowed_family") && (dynSteamOwn || dynMsOwn))
        ? "owned"
        : o.status;
    const effShare = effStatus === "owned"
      ? (dynSteamOwn ? (dynSteamOwn.shareable ? "steam_family" : "none") : (dynMsOwn ? (dynMsOwn.shareMode || "none") : o.share))
      : "none";
    const effAcq = effStatus === "unowned" ? null : (o.acq || null);
    const effPrec = o.prec || (effAcq ? "observed_sync" : null);
    const baseCode = { live: 1, delisted: 2, upcoming: 3, cn_locked: 4, retail_only: 5 }[o.sale] ?? (o.delisted ? 2 : 1);
    const stPill = oRefId
      ? renderSteamOfferPill(oRefId, baseCode, {
          viaRole: o.role === "included_work" ? 1 : 0,
          prodCode: o.prod_kind === "dlc" ? 1 : 0,
          compact: false,
          ownsSteam: false,
          forcePrice: true,
        })
      : (msExtId
        ? renderMultiStoreOfferPill(o.store, msExtId, baseCode, {
            url: o.url,
            prodCode: o.role === "included_work" || o.kind === "bundle" ? 3 : (o.prod_kind === "dlc" ? 1 : 0),
            compact: false,
            isOwned: false,
            forcePrice: true,
          })
        : "");
    const regMatrix = oAid
      ? renderFourRegionMatrixHtml(oAid, baseCode)
      : (msExtId ? renderMultiStoreRegionMatrixHtml(o.store, msExtId, baseCode, o.nsuids) : "");

    let ownBadge = "";
    if (effStatus === "unowned") {
      ownBadge = `<span style="color:#64748b;font-size:0.8rem">未拥有</span>`;
    } else if (effShare && effShare !== "none") {
      ownBadge = `<span class="badge badge-share">${esc(SHARE_LABELS[effShare] || effShare)}</span>`;
    } else if (effStatus === "borrowed_family") {
      ownBadge = `<span class="badge badge-subtle">家庭共享借入</span>`;
    } else if (effStatus === "historical") {
      ownBadge = `<span class="badge badge-subtle">历史记录</span>`;
    } else if (o.kind === "demo") {
      ownBadge = `<span class="badge badge-nom">仅有试玩版</span>`;
    } else {
      ownBadge = `<span class="badge badge-owned">已拥有</span>`;
    }

    const acqCell = effStatus === "unowned" ? "—" : formatAcqLabel(effAcq, o.ord, effPrec, false);
    const edText = o.edition || "标准版";
    const prodBadge = o.role === "included_work"
      ? `<span class="badge badge-bundle" style="font-size:0.68rem;padding:1px 5px">收录于合集</span>`
      : o.prod_kind === "dlc"
        ? `<span class="badge badge-dlc" style="font-size:0.68rem;padding:1px 5px">DLC 发售</span>`
        : o.kind === "bundle"
          ? `<span class="badge badge-bundle" style="font-size:0.68rem;padding:1px 5px">同捆套装</span>`
          : "";
    const langPills = renderOfferLangPillsHtml(o, edText);
    const mpRowTag = renderOfferMpRowTag(o, Boolean(detail?.mp?.diff));
    const rtaxPills = renderReleaseNaturePillsHtml(o.rtax || 0, true);
    const oCovCode = (o.cov && o.cov !== "nsfw") ? o.cov : detail.cov;
    const oThumb = coverUrl(oCovCode, "card");
    const oFb = fallbackCoverUrl(oCovCode, "card", detail.cov);
    const skuNoteParts = [
      o.pub ? `发行：${o.pub}` : "",
      oAid ? `AppID ${oAid}` : (oBid ? `Bundle ${oBid}` : (msExtId && o.store === "nintendo_eshop" ? (/^0[14]00[0-9a-f]{12}$/i.test(msExtId) ? `编号 ${msExtId.toUpperCase()}` : `eShop #${msExtId}`) : (msExtId && o.store === "gog" ? `GOG #${msExtId}` : ""))),
    ].filter(Boolean);
    const skuSubHtml = skuNoteParts.length ? `<div style="font-size:0.73rem;color:#64748b;margin-top:2px;font-variant-numeric:tabular-nums">${esc(skuNoteParts.join(" · "))}</div>` : "";
    const dateCell = o.date || (o.year ? String(o.year) : "—");
    const sysShortStr = (o.systems ?? []).map(p => SYS_SHORT[p] || p).join(" / ") || "—";
    const storeName = CATALOG.stores[o.store] || STORE_CHIP_LABELS[o.store] || o.store;

    return `<tr${isCur ? ' class="ver-current-row"' : ""}>
      <td style="white-space:nowrap;font-variant-numeric:tabular-nums;color:#475569;font-size:0.81rem">${esc(dateCell)}</td>
      <td>
        <div class="ver-row-cell">
          ${oThumb ? `<img class="ver-row-thumb" src="${esc(oThumb)}" data-fb="${esc(oFb)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}
          <div>
            <a href="#release?id=${encodeURIComponent(rid)}"><strong>${esc(o.name)}</strong></a>
            ${o.sec && o.sec !== o.name ? `<small style="color:#64748b;margin-left:5px">${esc(o.sec)}</small>` : ""}
            ${skuSubHtml}
            ${regMatrix}
          </div>
        </div>
      </td>
      <td>
        <div style="font-weight:550">${esc(edText)}</div>
        ${(rtaxPills || prodBadge || langPills || mpRowTag) ? `<div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:3px">${rtaxPills}${prodBadge}${langPills}${mpRowTag}</div>` : ""}
        ${o.diff && !isCur ? `<div class="ver-diff-note">${esc(o.diff)}</div>` : ""}
      </td>
      <td>
        <div>${esc(storeName)}</div>
        <div style="font-size:0.73rem;color:#64748b">${esc(sysShortStr)}</div>
      </td>
      <td style="white-space:nowrap;font-variant-numeric:tabular-nums">${esc(acqCell)}</td>
      <td><div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center">${ownBadge} ${stPill}</div></td>
      <td style="white-space:nowrap">
        <a class="release-detail-link" href="#release?id=${encodeURIComponent(rid)}">${isCur ? "当前查看" : "版本页 →"}</a>
        ${o.url ? ` · <a href="${esc(o.url)}" target="_blank" rel="noopener noreferrer">商店 ↗</a>` : ""}
      </td>
    </tr>`;
  }).join("");

  return `<div class="data-table-wrap"><table class="data-table">
    <thead><tr><th>发售日期</th><th>版本名称</th><th>版本介绍</th><th>游戏平台</th><th>入库时间</th><th>价格</th><th>链接</th></tr></thead>
    <tbody>${rowsHtml}</tbody>
  </table></div>`;
}

function renderReleaseWebNavHtml(detail, wSum, currentRid = "") {
  if (!detail || !wSum) return "";
  const { items, workYear, baseOfferYears } = collectConsolidatedWorkVersions(detail);
  const navNodes = items.filter(it => it.rid);
  const pThumb = coverUrl(detail.cov || wSum.cov, "card");
  const pMono = esc(monogramText(detail.t));
  const subTxt = [wSum.subtitle || detail.zh || detail.en, (detail.devs ?? []).slice(0, 2).join("、") || wSum.dev].filter(x => x && x !== detail.t).join(" · ");

  const pillsHtml = navNodes.length > 1 ? navNodes.map(it => {
    const rid = it.rid;
    const isCur = Boolean(currentRid && (rid === currentRid || (it.type === "offer" && it.offer.ed_id === currentRid)));
    let lbl = "";
    let meta = "";
    let isOwned = false;
    if (it.type === "offer") {
      const o = it.offer;
      const storeShort = STORE_CHIP_LABELS[o.store] || CATALOG.stores[o.store] || o.store;
      lbl = o.edition && o.edition !== `${storeShort} 版` ? o.edition : `${storeShort} 版`;
      const knownWorkTitles = [detail.t, detail.zh, detail.en, detail.orig, detail.ja].filter(Boolean).map(normSearch);
      if (o.name && !knownWorkTitles.includes(normSearch(o.name)) && lbl === `${storeShort} 版`) {
        lbl = `${storeShort} · ${o.name.length > 22 ? `${o.name.slice(0, 22)}…` : o.name}`;
      }
      const oAid = o.store === "steam" ? extractSteamAid(o.url) : null;
      const msExt = o.store !== "steam" ? (o.ext || extractStoreExtFromRid(o.store, rid)) : null;
      const isRev = Boolean((oAid && LIVE_REVOKED_SET.has(Number(oAid))) || (msExt && LIVE_MS_REVOKED_SET.has(`${o.store}:${msExt}`)));
      isOwned = !isRev && (o.status === "owned" || Boolean(oAid && LIVE_OWNED_MAP.has(Number(oAid))) || Boolean(msExt && LIVE_MS_OWNED_MAP.has(`${o.store}:${msExt}`)));
      meta = [o.pub || "", o.date || o.year || ""].filter(Boolean).join(" · ");
    } else if (it.type === "edition") {
      const pres = resolveEditionPresentation(it.edition, detail, { workYear, baseOfferYears });
      lbl = pres.pillLabel;
      meta = [pres.cleanEdDate, pres.uniqPlats.slice(0, 2).map(p => SYS_SHORT[p] || p).join("/") + (pres.uniqPlats.length > 2 ? " 等" : "")].filter(Boolean).join(" · ");
    }
    return `<a href="#release?id=${encodeURIComponent(rid)}" class="ver-web-pill${isCur ? " active" : ""}">
      <span class="ver-web-pill-top">
        <strong>${esc(lbl)}</strong>
        ${isCur ? `<span class="badge badge-subtle" style="padding:0 4px;font-size:0.65rem">当前</span>` : (isOwned ? `<span class="badge badge-owned" style="padding:0 4px;font-size:0.65rem">✓ 已拥有</span>` : "")}
      </span>
      ${meta ? `<small>${esc(meta)}</small>` : ""}
    </a>`;
  }).join("") : "";

  const addonsCnt = detail.addons?.length || 0;
  const relWorksCnt = detail.rel_works?.length || 0;

  return `<section class="panel-box ver-web-box">
    <div class="ver-web-parent">
      <a href="#work?id=${encodeURIComponent(wSum.id)}" class="ver-web-thumb" aria-label="${esc(detail.t)}">
        ${pThumb ? `<img src="${esc(pThumb)}" data-mono="${pMono}" alt="" loading="lazy" referrerpolicy="no-referrer">` : pMono}
      </a>
      <div class="ver-web-parent-body">
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:baseline">
          <span class="badge badge-ver">所属作品</span>
          <a href="#work?id=${encodeURIComponent(wSum.id)}" style="font-weight:700;font-size:1.02rem;color:var(--ink)">${esc(detail.t)}</a>
          ${wSum.year ? `<small style="color:#64748b">${wSum.year} 年</small>` : ""}
          <a class="release-detail-link" href="#work?id=${encodeURIComponent(wSum.id)}" style="margin-left:auto">作品主页（全版本 · 奖项${relWorksCnt ? ` · ${relWorksCnt} 部关联作` : ""}${addonsCnt ? ` · ${addonsCnt} 项扩展` : ""}） →</a>
        </div>
        ${subTxt ? `<div style="font-size:0.78rem;color:#64748b;margin-top:2px">${esc(subTxt)}</div>` : ""}
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:4px">
          ${awardBadgeHtml(wSum.wins, wSum.noms, wSum.awMask, wSum.awBrk) || ""}
          ${ballotOwnedPillHtml(wSum)}
          ${workAcquisitionHtml(wSum, true, false)}
        </div>
      </div>
    </div>
    ${pillsHtml ? `<div class="ver-web-siblings">
      <div class="ver-web-sib-label">本作各版本（共 ${navNodes.length} 个，点击切换）：</div>
      <div class="ver-web-pill-list">${pillsHtml}</div>
    </div>` : ""}
  </section>`;
}

function formatRelWorkHonorSummary(rw, rwWork) {
  const brk = rw?.brk ?? rwWork?.awBrk ?? null;
  if (Array.isArray(brk) && brk.length >= 5) {
    const [bWin, bInd, bNom, bRnk, bMen] = brk;
    const parts = [];
    if (bWin > 0) parts.push(`获奖 ${fmtNum(bWin)} 项`);
    if (bInd > 0) parts.push(`入选 ${fmtNum(bInd)} 项`);
    if (bNom > 0) parts.push(`提名 ${fmtNum(bNom)} 项`);
    if (bRnk > 0) parts.push(`榜单名次 ${fmtNum(bRnk)} 次`);
    if (bMen > 0) parts.push(`荣誉提及 ${fmtNum(bMen)} 项`);
    return parts.join(" · ");
  }
  const wins = rw?.w ?? rwWork?.wins ?? 0;
  const noms = rw?.n ?? rwWork?.noms ?? 0;
  if (wins > 0) return `获奖 ${fmtNum(wins)} 项`;
  if (noms > 0) return `有奖项记录 ${fmtNum(noms)} 项`;
  return "";
}

function renderSingleRelatedWorkCard(rw) {
  const rwWork = WORK_BY_ID.get(rw.id);
  const isModTool = rw.rel === "requires" && (rw.inv ?? 0) === 1 && /tmodloader/i.test(rw.t || "");
  const relLabel = isModTool ? "模组加载工具" : (REL_LABELS[rw.rel]?.[rw.inv ?? 0] || "关联作品");
  const rwCovCode = rw.cov || rwWork?.cov;
  const thumb = coverUrl(rwCovCode, "card");
  const thumbFb = fallbackCoverUrl(rwCovCode, "card");
  const mono = esc(monogramText(rw.t));
  const honorText = formatRelWorkHonorSummary(rw, rwWork);
  const ownPill = rwWork
    ? ballotOwnedPillHtml(rwWork)
    : (rw.own?.length ? `<span class="badge badge-owned">✓ 已拥有: ${esc(rw.own.map(s => STORE_CHIP_LABELS[s] || s).join("/"))}</span>` : "");
  const storePill = rwWork
    ? workAcquisitionHtml(rwWork, true, false)
    : (rw.st ? renderSteamOfferPill(rw.st[0], rw.st[1], { viaRole: rw.st[2] || 0, prodCode: rw.st[5] || 0, compact: true }) : "");
  const topLines = rw.top ?? rwWork?.hl ?? [];
  const rawPlats = rw.plats ?? rwWork?.plats ?? [];
  const platStr = rawPlats.slice(0, 3).map(p => SYS_SHORT[p] || p).join(" · ") + (rawPlats.length > 3 ? ` +${rawPlats.length - 3}` : "");
  const devStr = rw.devs?.length ? dedupCaseInsensitiveList(rw.devs).join("、") : (rwWork?.dev || "");
  const metaParts = [rw.sub, platStr, devStr].filter(Boolean);
  let inlineAwardsFold = "";
  if (rw.aws?.length && AWARDS) {
    const rwRecs = rw.aws.map(idx => AWARDS.records[idx]).filter(Boolean);
    if (rwRecs.length) {
      const { groupsHtml } = renderAwardGroupsHtml(rwRecs);
      inlineAwardsFold = `<details class="lineage-awards-fold">
        <summary>查看《${esc(rw.t)}》的奖项明细（${fmtNum(rwRecs.length)} 项）</summary>
        <div style="margin-top:8px">${groupsHtml}</div>
      </details>`;
    }
  }
  return `<article class="rel-work-card${honorText ? " is-awarded" : ""}">
    <div class="rel-work-head">
      <a href="#work?id=${encodeURIComponent(rw.id)}" class="rel-work-thumb" aria-label="${esc(rw.t)}">
        ${thumb ? `<img src="${esc(thumb)}" data-fb="${esc(thumbFb)}" data-mono="${mono}" alt="" referrerpolicy="no-referrer" style="width:100%;height:100%;object-fit:cover;border-radius:5px">` : mono}
      </a>
      <div class="rel-work-body">
        <div class="rel-work-title-line">
          <span class="badge badge-lineage">${esc(relLabel)}</span>
          <a href="#work?id=${encodeURIComponent(rw.id)}">${esc(rw.t)}</a>
          ${rw.yr ? `<small style="color:#64748b">${rw.yr} 年</small>` : ""}
        </div>
        ${metaParts.length ? `<div style="font-size:0.76rem;color:#64748b;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(metaParts.join(" · "))}</div>` : ""}
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:2px">
          ${honorText ? `<span style="font-size:0.78rem;color:#334155;font-weight:550">${esc(honorText)}</span>` : ""}
          ${ownPill}
          ${storePill}
        </div>
        ${topLines.length ? `<div style="font-size:0.76rem;color:#475569;margin-top:2px">${esc(topLines.join(" · "))}</div>` : ""}
      </div>
    </div>
    ${inlineAwardsFold}
  </article>`;
}

function renderRelatedGroupHtml(items, foldThreshold = 12) {
  const headItems = items.slice(0, foldThreshold);
  const restItems = items.slice(foldThreshold);
  const headGrid = `<div class="rel-works-grid">${headItems.map(renderSingleRelatedWorkCard).join("")}</div>`;
  if (!restItems.length) return headGrid;
  return `${headGrid}
    <details class="minor-addons-fold" style="margin-top:12px">
      <summary>展开其余 ${restItems.length} 部关联作品</summary>
      <div style="padding:12px"><div class="rel-works-grid">${restItems.map(renderSingleRelatedWorkCard).join("")}</div></div>
    </details>`;
}

function renderRelatedWorksSection(relWorks, headingTitle = "相关作品", compilationOffers = []) {
  const compRows = (compilationOffers ?? []).filter(o => o.role === "included_work" || o.kind === "bundle");
  if (!relWorks?.length && !compRows.length) return "";
  const communityChildren = (relWorks ?? []).filter(rw => rw.rel === "requires" && (rw.inv ?? 0) === 1);
  const inspirationWorks = (relWorks ?? []).filter(rw => rw.rel === "inspired_by");
  const officialSeries = (relWorks ?? []).filter(rw => !(rw.rel === "requires" && (rw.inv ?? 0) === 1) && rw.rel !== "inspired_by");

  const bucketDefs = [
    ["相关版本", rw => ["remake_of", "remaster_of", "prototype_of", "expanded_edition_of", "edition_of"].includes(rw.rel)],
    ["前后作品", rw => ["sequel_to", "prequel_to", "series_prev", "orig_sequel"].includes(rw.rel)],
    ["所属合集", rw => rw.rel === "compilation_of"],
    ["外传扩展", rw => !["remake_of", "remaster_of", "prototype_of", "expanded_edition_of", "edition_of", "compilation_of", "sequel_to", "prequel_to", "series_prev", "orig_sequel"].includes(rw.rel)],
  ];
  const activeBuckets = bucketDefs
    .map(([bTitle, pred]) => [bTitle, officialSeries.filter(pred)])
    .filter(([, arr]) => arr.length > 0);

  let compSubHtml = "";
  if (compRows.length) {
    const compPills = compRows.map(o => {
      const rid = o.rid || makeReleaseId(o.store, extractSteamAid(o.url) || o.name);
      const stShort = STORE_CHIP_LABELS[o.store] || CATALOG.stores[o.store] || o.store;
      return `<a class="ver-web-pill" href="#release?id=${encodeURIComponent(rid)}">
        <span class="ver-web-pill-top">
          <span class="badge badge-bundle" style="padding:0 5px;font-size:0.66rem">收录于</span>
          <strong>${esc(o.name)}</strong>
        </span>
        <small>${esc([stShort, o.year ? `${o.year} 年` : "", o.status === "owned" ? "✓ 已拥有" : ""].filter(Boolean).join(" · "))}</small>
      </a>`;
    }).join("");
    compSubHtml = `<div class="rel-subsec">
      <h3 class="rel-subsec-title">所属合集 (${compRows.length})</h3>
      <div class="ver-web-pill-list">${compPills}</div>
    </div>`;
  }

  const sections = [];
  if (activeBuckets.length || compSubHtml) {
    const showBucketHeaders = activeBuckets.length > 1 || Boolean(compSubHtml);
    const innerHtml = activeBuckets.map(([bTitle, bItems]) => showBucketHeaders
      ? `<div class="rel-subsec"><h3 class="rel-subsec-title">${esc(bTitle)} (${bItems.length})</h3>${renderRelatedGroupHtml(bItems, 12)}</div>`
      : renderRelatedGroupHtml(bItems, 12)
    ).join("") + compSubHtml;
    const totalCnt = officialSeries.length + compRows.length;
    sections.push(`<section class="panel-box">
      <h2>${esc(headingTitle)} (${totalCnt})</h2>
      ${innerHtml}
    </section>`);
  }
  if (inspirationWorks.length) {
    sections.push(`<section class="panel-box">
      <h2>设计渊源 (${inspirationWorks.length})</h2>
      ${renderRelatedGroupHtml(inspirationWorks, 8)}
    </section>`);
  }
  if (communityChildren.length) {
    sections.push(`<section class="panel-box">
      <h2>社区模组 (${communityChildren.length} 项)</h2>
      ${renderRelatedGroupHtml(communityChildren, 12)}
    </section>`);
  }
  return sections.join("");
}

function dedupCaseInsensitiveList(arr) {
  const out = [];
  const seen = new Set();
  for (const raw of (arr ?? [])) {
    const s = String(raw || "").trim();
    if (!s) continue;
    const k = s.toLowerCase().replace(/[\s.,]+(?:inc|llc|ltd|corp|corporation|co)\.?$/i, "").trim();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(s);
  }
  return out;
}

function renderDetailBackBarHtml(fallbackHash, ccu = null) {
  const targetBack = ROUTE_STACK.length >= 2 ? ROUTE_STACK[ROUTE_STACK.length - 2] : fallbackHash;
  const showCatalogJump = targetBack !== fallbackHash && (targetBack.startsWith("#work?") || targetBack.startsWith("#release?"));
  const ccuHtml = ccu != null && ccu > 0
    ? `<span class="live-ccu-badge"><span class="live-ccu-dot"></span>当前在线 ${fmtNum(ccu)} 人</span>`
    : "";
  return `<div class="detail-back-bar">
    <div class="detail-back-links">
      <a href="${esc(targetBack)}">← 返回上一页</a>
      ${showCatalogJump ? `<span style="margin:0 8px;color:#cbd5e1">|</span><a class="detail-back-work-link" href="${esc(fallbackHash)}">返回列表</a>` : ""}
    </div>
    ${ccuHtml}
  </div>`;
}

function syncDetailSteamMetaInPlace(container, { deckVal, spct, scnt, ccu = null, relObj = null } = {}) {
  if (!container) return;
  let mutated = false;
  const badgeBar = $(".detail-badges", container);
  if (badgeBar) {
    const existingDeck = $('[data-deck-badge="1"]', badgeBar);
    if (deckVal === "verified" || deckVal === "playable") {
      const cls = deckVal === "verified" ? "badge badge-deck" : "badge badge-subtle";
      const lbl = deckVal === "verified" ? "Steam Deck 已验证" : "Steam Deck 可玩";
      if (existingDeck) {
        if (existingDeck.className !== cls || existingDeck.textContent !== lbl) {
          existingDeck.className = cls;
          existingDeck.textContent = lbl;
          mutated = true;
        }
      } else {
        const sp = document.createElement("span");
        sp.className = cls;
        sp.dataset.deckBadge = "1";
        sp.textContent = lbl;
        const anchor = $('[data-steam-rev-badge="1"]', badgeBar) || $(".badge-steam-link", badgeBar);
        if (anchor) badgeBar.insertBefore(sp, anchor);
        else badgeBar.appendChild(sp);
        mutated = true;
      }
    } else if (existingDeck) {
      existingDeck.remove();
      mutated = true;
    }

    const existingRev = $('[data-steam-rev-badge="1"]', badgeBar);
    const showRev = spct != null && (relObj ? true : (scnt ?? 0) > 0);
    if (showRev) {
      const revLbl = `Steam 好评率 ${spct}%（${fmtNum(scnt)} 篇评测）`;
      if (existingRev) {
        if (existingRev.textContent !== revLbl) {
          existingRev.textContent = revLbl;
          mutated = true;
        }
      } else {
        const sp = document.createElement("span");
        sp.className = "badge badge-subtle";
        sp.dataset.steamRevBadge = "1";
        sp.textContent = revLbl;
        const anchor = $(".badge-steam-link", badgeBar);
        if (anchor) badgeBar.insertBefore(sp, anchor);
        else badgeBar.appendChild(sp);
        mutated = true;
      }
    } else if (existingRev) {
      existingRev.remove();
      mutated = true;
    }
  }
  const backBar = $(".detail-back-bar", container);
  if (backBar) {
    const existingCcu = $(".live-ccu-badge", backBar);
    if (ccu != null && ccu > 0) {
      const ccuHtml = `<span class="live-ccu-dot"></span>当前在线 ${fmtNum(ccu)} 人`;
      if (existingCcu) {
        if (existingCcu.innerHTML !== ccuHtml) {
          existingCcu.innerHTML = ccuHtml;
          mutated = true;
        }
      } else {
        const span = document.createElement("span");
        span.className = "live-ccu-badge";
        span.innerHTML = ccuHtml;
        backBar.appendChild(span);
        mutated = true;
      }
    } else if (existingCcu && ccu != null && ccu <= 0) {
      existingCcu.remove();
      mutated = true;
    }
  }
  if (relObj) {
    const pillWrap = $(".rel-live-store-pill", container);
    if (pillWrap) {
      const nextPillHtml = releaseStoreBadgeHtml(relObj, false);
      if (pillWrap._lastPillHtml !== nextPillHtml && pillWrap.innerHTML !== nextPillHtml) {
        pillWrap.innerHTML = nextPillHtml;
        pillWrap._lastPillHtml = nextPillHtml;
        mutated = true;
      }
    }
  }
  if (mutated) container._lastRenderedHtml = null;
}

function setDetailContainerHtml(container, nextHtml, idKey, idVal) {
  if (container.dataset[idKey] === idVal) {
    if (container._lastRenderedHtml === nextHtml) return false;
    patchDomChildrenInPlace(container, nextHtml);
    container._lastRenderedHtml = nextHtml;
    return true;
  }
  container.innerHTML = nextHtml;
  container._lastRenderedHtml = nextHtml;
  container.dataset[idKey] = idVal;
  return true;
}

// Normalized attribution keys. The browser test checks parity with the exporter.
const companyPlaceholders = new Set([
  "", "anonymous", "freelancer", "freeware", "i", "independent", "independentdeveloper",
  "independentpublisher", "indie", "indiedev", "indiedeveloper", "indiepublisher", "individual", "justsomeguy",
  "me", "myself", "na", "nil", "nobody", "nodeveloper", "none",
  "noone", "nooneimportant", "nopublisher", "notapplicable", "notavailable", "notdisclosed",
  "noway,we'reindiebabyofcoursewedon'thaveapublisher", "null",
  "opensource", "other", "others", "owner", "ps4xboxonepc", "publicdomain", "self",
  "selfdeveloped", "selfpublish", "selfpublished", "selfpublisher", "selfpublishing", "solo", "solodeveloper",
  "someone", "steamgreenlight", "tba", "tbd", "test", "tobeannounced", "tobedetermined",
  "uncredited", "unknown", "unspecified", "various", "variousartists", "variousdevelopers", "you",
  "なし", "不公开", "不明", "不详", "不重要", "个人", "个人制作",
  "个人发行", "个人开发", "其他", "其它", "匿名", "待定", "无",
  "无发行商", "无开发商", "暂无", "未公开", "未定", "未知", "本人",
  "没有", "测试", "测试版个人代理发行", "独立", "独立制作", "独立发行", "独立开发",
  "独立游戏", "独资个人", "自制", "自己", "自行发行", "自行开发",
  "非发行商", "非开发商",
]);
const attributionChars = { 獨: "独", 遊: "游", 戲: "戏", 個: "个", 無: "无", 開: "开", 發: "发", 製: "制", 暫: "暂", 資: "资", 測: "测", 試: "试", 詳: "详" };
const validCompanyName = name => typeof name === "string"
  && !companyPlaceholders.has(name.normalize("NFKC").toLowerCase()
    .replace(/\p{Script=Han}/gu, c => attributionChars[c] || c)
    .replace(/[\s\u200b-\u200d\ufeff./\\:_?()‐‑–—-]+/gu, ""));

function workCompanyRow(label, names, companies, role) {
  const links = (companies || []).filter(([cid, name, bits]) => cid && (bits & role) && validCompanyName(name));
  const key = name => normSearch(name.replace(/[\s.,]+(?:inc|llc|ltd|corp|corporation|co)\.?$/i, ""));
  const rendered = new Set();
  const entries = [];
  const anchor = (cid, name) => `<a href="#company?id=${encodeURIComponent(cid)}">${esc(name)}</a>`;
  for (const name of (names || []).filter(validCompanyName)) {
    const match = links.find(row => key(row[1]) === key(name));
    if (!match) entries.push(esc(name));
    else if (!rendered.has(match[0])) {
      entries.push(anchor(match[0], name));
      rendered.add(match[0]);
    }
  }
  for (const [cid, name] of links) if (!rendered.has(cid)) entries.push(anchor(cid, name));
  return entries.length ? `<div><dt>${label}</dt><dd>${entries.join("、")}</dd></div>` : "";
}

const voiceLabel = code => ({ ja: "日配", en: "英配", zh: "中配" }[code] || "");
const languageNames = new Intl.DisplayNames(["zh-CN"], { type: "language", fallback: "none" });
const languageLabels = {
  "zh-hans": "简中", "zh-hant": "繁中", zh: "中文", ja: "日语", en: "英语",
  "pt-br": "巴西葡萄牙语", "pt-pt": "欧洲葡萄牙语",
  "es-419": "拉美西班牙语", "es-mx": "拉美西班牙语",
  "en-us": "美式英语", "en-gb": "英式英语", "fr-ca": "加拿大法语",
};

function languageLabel(code) {
  if (Object.hasOwn(languageLabels, code)) return languageLabels[code];
  try {
    return languageNames.of(code);
  } catch (err) {
    if (err instanceof RangeError) return "";
    throw err;
  }
}

function workLanguageTags(rows) {
  const priority = ["zh-hans", "zh-hant", "zh", "ja", "en", "ko"];
  const rank = ([code]) => {
    const index = priority.indexOf(code.toLowerCase());
    return index < 0 ? priority.length : index;
  };
  const tags = new Set();
  const shown = new Map();
  for (const [raw, ui, sub, voiced] of [...rows].sort((a, b) => rank(a) - rank(b))) {
    const code = raw.toLowerCase();
    const lang = languageLabel(code);
    if (!lang) continue;
    if (code === "zh" && !ui && !sub && !voiced && rows.some(r => r[0].startsWith("zh-"))) continue;
    const modes = (ui ? 1 : 0) | (sub ? 2 : 0);
    const previous = shown.get(lang) || 0;
    const extra = modes & ~previous;
    if (extra) {
      shown.set(lang, previous | modes);
      tags.add(lang + ["", "界面", "字幕", "界面·字幕"][extra]);
    } else if (!modes && !voiced && !previous) {
      tags.add(lang);
    }
    if (voiced) tags.add((code.startsWith("zh") ? "中文" : lang) + "配音");
  }
  return [...tags];
}

function renderWorkSupport(detail) {
  const { e, d, o, drm_free_available } = detail.tech || {};
  const tags = workLanguageTags(detail.lang || []);
  const gog = detail.offers?.some(item => item.store === "gog" && ["live","cn_locked"].includes(item.sale)
    && ["base_game","included_work"].includes(item.role));
  const protection = { drm_free_available: gog ? "GOG 无 DRM" : "有无 DRM 版本",
    denuvo: "Steam 含 Denuvo", third_party_launcher: "需第三方启动器" }[d];
  const facts = [e && "引擎：" + e, drm_free_available && "GOG 无 DRM", protection,
    (o || d === "always_online_drm") && "需全程联网"].filter(Boolean);
  if (!tags.length && !facts.length) return "";
  const chips = items => items.map(t => `<span>${esc(t)}</span>`).join("");
  return `<section class="panel-box work-support"><h2>语言 / 技术</h2>
    ${tags.length ? `<div class="language-list">${chips(tags.slice(0, 8))}</div>` : ""}
    ${tags.length > 8 ? `<details><summary>更多语言</summary><div class="language-list">${chips(tags.slice(8))}</div></details>` : ""}
    ${facts.length ? `<div class="tech-list">${chips(facts)}</div>` : ""}
  </section>`;
}

async function renderWorkDetail(workId, seq = ROUTE_SEQ) {
  const container = $("#work-detail-container");
  if (container.dataset.renderedWorkId !== workId) {
    delete container.dataset.renderedWorkId;
    container.innerHTML = `<div class="empty-state">正在加载作品详情…</div>`;
  }

  let detail = null;
  let workCredits = null;
  let summary = WORK_BY_ID.get(workId);
  let needBlockingSteam = false;
  try {
    if (!summary && CATALOG_PARTIAL) {
      await ensureFullCatalogLoaded();
      if (seq !== ROUTE_SEQ) return;
      summary = WORK_BY_ID.get(workId);
    }
    if (!summary && Object.hasOwn(CATALOG?.work_redirects ?? {}, workId)) {
      workId = CATALOG.work_redirects[workId];
      summary = WORK_BY_ID.get(workId);
    }
    if (!summary && !VN_LOADED) {
      await ensureVnLoaded();
      if (seq !== ROUTE_SEQ) return;
      summary = WORK_BY_ID.get(workId);
    }
    // When a product becomes a bundle, demo or bonus, its old bookmark
    // still identifies that release, never an arbitrary member or parent.
    const legacy = !summary && /^work:(?:(steam|gog)-([1-9][0-9]*)|switch-(?:ns_jp-)?([0-9a-f]{16}|700[0-9]{11}))$/.exec(workId);
    if (legacy) {
      const rid = makeReleaseId(legacy[1] || "nintendo_eshop", legacy[2] || legacy[3]);
      await ensureReleasesLoaded();
      if (seq !== ROUTE_SEQ) return;
      if (RELEASE_BY_ID.has(rid)) {
        location.replace(`#release?id=${encodeURIComponent(rid)}`);
        return;
      }
    }
    if (!summary) {
      delete container.dataset.renderedWorkId;
      container.innerHTML = `<div class="detail-back-bar"><a href="${esc(lastListHash)}">← 返回列表</a></div><div class="empty-state">没有找到这部作品。</div>`;
      return;
    }

    [detail, workCredits] = await Promise.all([
      fetchWorkDetail(workId, summary.shard),
      fetchWorkCredits(workId).catch(() => null),
    ]);
    if (seq !== ROUTE_SEQ) return;
    if (!detail) {
      delete container.dataset.renderedWorkId;
      container.innerHTML = `<div class="detail-back-bar"><a href="${esc(lastListHash)}">← 返回列表</a></div><div class="empty-state">暂时无法读取作品详情。<button type="button" class="btn-facets" style="margin-left:8px" data-retry-route="1">重新加载</button></div>`;
      container.querySelector("[data-retry-route]")?.addEventListener("click", () => void route(true));
      return;
    }

    const needsAwards = summary.noms > 0 || Boolean(detail.awards?.length) || Boolean(detail.rel_works?.some(rw => rw.aws?.length));
    const workSteamAids = [...new Set((summary.stAll ?? []).map(s => Number(s[0])).filter(Boolean))];
    const workSwitchIds = [...new Set([
      ...(summary.msAll ?? []).filter(m => m[0] === "nintendo_eshop").map(m => String(m[1])),
      ...(detail.offers ?? []).filter(o => o.store === "nintendo_eshop" && (o.ext || o.rid)).map(o => o.ext || extractStoreExtFromRid("nintendo_eshop", o.rid)),
    ].filter(Boolean))];
    const workGogIds = [...new Set([
      ...(summary.msAll ?? []).filter(m => m[0] === "gog").map(m => String(m[1])),
      ...(detail.offers ?? []).filter(o => o.store === "gog" && (o.ext || o.rid)).map(o => o.ext || extractStoreExtFromRid("gog", o.rid)),
    ].filter(Boolean))];
    const effSteamRegD = effSteamLiveReg(activeRegion);
    needBlockingSteam = workSteamAids.length > 0 && (!REGION_KEYS.includes(effSteamRegD) || (OVERLAYS_SETTLED && !(LIVE?.steam && Object.keys(LIVE.steam).length)));
    const needBlockingSwitch = workSwitchIds.length > 0 && (!["cn", "hk", "jp", "us"].includes(activeRegion) || (OVERLAYS_SETTLED && !(MULTISTORE_PRICES?.switch && Object.keys(MULTISTORE_PRICES.switch).length)));
    const needBlockingGog = workGogIds.length > 0 && (!["cn", "us"].includes(activeRegion) || (OVERLAYS_SETTLED && !(MULTISTORE_PRICES?.gog && Object.keys(MULTISTORE_PRICES.gog).length)));
    await Promise.all([
      needsAwards ? ensureAwardsLoaded() : Promise.resolve(),
      !GAME_SERIES_DATA ? ensureSeriesLoaded() : Promise.resolve(),
      workSteamAids.length ? ensurePriceLowsLoaded() : Promise.resolve(),
      needBlockingSteam ? fetchEdgeLiveItems(workSteamAids.slice(0, 4), true, false, seq) : Promise.resolve(),
      needBlockingSwitch ? refreshSwitchDetail(workSwitchIds.slice(0, 6)) : Promise.resolve(),
      needBlockingGog ? fetchEdgeMultiStoreItems("gog", workGogIds.slice(0, 6), false) : Promise.resolve(),
    ]);
    if (!needBlockingSwitch && workSwitchIds.length && seq === ROUTE_SEQ) void refreshSwitchDetail(workSwitchIds.slice(0, 6));
  } catch (err) {
    if (seq !== ROUTE_SEQ) return;
    delete container.dataset.renderedWorkId;
    container.innerHTML = `<div class="detail-back-bar"><a href="${esc(lastListHash)}">← 返回列表</a></div><div class="empty-state">读取作品详情失败，请稍后重试。<button type="button" class="btn-facets" style="margin-left:8px" data-retry-route="1">重新加载</button></div>`;
    container.querySelector("[data-retry-route]")?.addEventListener("click", () => void route(true));
    return;
  }
  if (seq !== ROUTE_SEQ) return;
  const workSteamAids = [...new Set((summary.stAll ?? []).map(s => Number(s[0])).filter(Boolean))];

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
  const effOc = summary.oc ?? detail.oc ?? null;
  const effVndb = summary.vndb ?? detail.vndb;
  const effVndbV = summary.vndb_v ?? detail.vndb_v;
  const effSpct = summary.spct ?? detail.spct;
  const effScnt = summary.scnt ?? detail.scnt;
  const effThinky = summary.thinky || detail.thinky;

  const primaryWorkAid = workSteamAids[0] || null;
  const workLiveCcu = primaryWorkAid && LIVE_CCU_BY_AID.has(primaryWorkAid) ? LIVE_CCU_BY_AID.get(primaryWorkAid) : null;
  const willFetchBgWorkCcu = seq !== SUPPRESS_BG_LIVE_SEQ && !needBlockingSteam && workSteamAids.length > 0 && Boolean(primaryWorkAid);

  const badges = [
    awardBadgeHtml(summary.wins, summary.noms, summary.awMask, summary.awBrk),
    effThinky ? `<span class="badge badge-thinky">Thinky 精选解谜</span>` : "",
    shareBadgeFromVers(ownVers, borrowedOnly),
    workAcquisitionHtml(summary, false, true),
    !ownVers.length && detail.addon_only?.length ? `<span class="badge badge-nom">仅拥有${esc(detail.addon_only.map(k => OFFER_KIND_LABELS[k] || k).join("/"))}（未入库本体）</span>` : "",
    deckOwned === "verified" ? `<span class="badge badge-deck" data-deck-badge="1">Steam Deck 已验证</span>` : deckOwned === "playable" ? `<span class="badge badge-subtle" data-deck-badge="1">Steam Deck 可玩</span>` : "",
    effMc ? `<span class="badge badge-subtle">Metacritic ${effMc}</span>` : "",
    effOc ? `<span class="badge badge-subtle">OpenCritic ${effOc}</span>` : "",
    effVndb ? `<span class="badge badge-subtle">VNDB ${(effVndb / 100).toFixed(2)}${effVndbV ? `（${fmtNum(effVndbV)} 人评分）` : ""}</span>` : "",
    (effSpct != null && (effScnt ?? 0) > 0) ? `<span class="badge badge-subtle" data-steam-rev-badge="1">Steam 好评率 ${effSpct}%（${fmtNum(effScnt)} 篇评测）</span>` : "",
  ].filter(Boolean).join("");

  const ownedStoreNames = [...new Set(ownVers.map(v => STORE_CHIP_LABELS[v[0]] || CATALOG.stores[v[0]] || v[0]))];
  const ownedSummaryLine = ownVers.length
    ? `已入库（${ownedStoreNames.join("、")}，详见下方版本表）`
    : detail.addon_only?.length
      ? `未入库游戏本体（已入库 ${detail.addon_only.map(k => OFFER_KIND_LABELS[k] || k).join("、")}）`
      : borrowedOnly
        ? "通过 Steam 家庭共享借入"
        : "尚未入库";

  // 1. Unified Editions, Digital Store Releases & Non-Steam Channels Panel
  let offersHtml = "";
  const verTableHtml = renderVersionsComparisonTable(detail, "");
  const hasChannels = Boolean(detail.channels?.length);
  const steamRelBanner = detail.steam_rel ? (() => {
    const [relWid, relAid, relCode, relTitle, relStCode] = detail.steam_rel;
    const isUp = relStCode === 3;
    const relNoun = relCode === 1 ? "重制版" : relCode === 5 ? "加强版" : relCode === 4 ? "正式版" : "系列续作";
    const statusTail = isUp ? "已在 Steam 开放商店页（即将发售）" : "已在 Steam 上架发售";
    return `<div class="award-summary-bar" style="margin-bottom:10px">
      <span class="badge badge-lineage">${esc(relNoun)}${isUp ? "待发售" : "在 Steam"}</span>
      <span>本作未在 Steam 发行，${esc(relNoun)} <a href="#work?id=${encodeURIComponent(relWid)}"><strong>《${esc(relTitle)}》</strong></a>（<a href="#release?id=${encodeURIComponent(`steam:app:${relAid}`)}">查看 Steam 商品页 →</a>）${statusTail}。</span>
    </div>`;
  })() : "";

  const nsoSubsBanner = detail.subs?.length ? (() => {
    const subPills = detail.subs.map(s => `<span class="badge badge-nso">${esc(formatNsoPillText(s, false))}</span>`).join(" ");
    const onlySw2 = detail.subs.every(s => s[0] === 3);
    const nsoUrl = detail.subs.find(s => s[3])?.[3] || "";
    return `<div class="nso-subs-banner">
      ${subPills}
      <span>收录于任天堂经典主机会员游戏库，订阅对应会员后可在 ${onlySw2 ? "Nintendo Switch 2" : "Nintendo Switch / Switch 2"} 直接游玩（无需单独购买数字版）。</span>
      ${nsoUrl ? `<a href="${esc(nsoUrl)}" target="_blank" rel="noopener noreferrer" style="margin-left:auto;font-weight:600;white-space:nowrap">官方阵容页 ↗</a>` : ""}
    </div>`;
  })() : "";

  if (verTableHtml || hasChannels || nsoSubsBanner || detail.state) {
    const offerStoreSet = new Set((detail.offers ?? []).map(o => o.store).filter(Boolean));
    let chHtml = "";
    if (hasChannels) {
      const chBadges = detail.channels
        .filter(([chKey]) => !(chKey === "nintendo_nso" && nsoSubsBanner) && !offerStoreSet.has(chKey))
        .map(([chKey, chLbl, chUrl, isFr]) => {
          const chCls = (chKey === "itch" || chKey === "dlsite" || chKey === "dmm" || chKey === "vn_store")
            ? "badge-itch"
            : (chKey === "web_play" || chKey === "ifdb_play" || chKey === "ldjam" || chKey === "digipen" || chKey === "moddb" || chKey === "freem_wodicon" || chKey === "official_dl")
              ? "badge-web-free"
              : chKey === "nintendo_nso"
                ? "badge-nso"
                : chKey === "archive_org"
                  ? "badge-retro"
                  : "badge-console-ext";
          const tag = `${chLbl}${isFr ? " · 免费" : ""}`;
          return chUrl
            ? `<a class="badge ${chCls}" style="padding:5px 10px" href="${esc(chUrl)}" target="_blank" rel="noopener noreferrer">${esc(tag)} ↗</a>`
            : `<span class="badge ${chCls}" style="padding:5px 10px">${esc(tag)}</span>`;
        }).join(" ");
      if (chBadges) {
        chHtml = `<div style="${verTableHtml ? "margin-top:12px" : ""}"><div style="font-size:0.81rem;color:#475569;margin-bottom:6px">${verTableHtml ? "其他游玩渠道" : "游玩渠道"}</div><div style="display:flex;gap:7px;flex-wrap:wrap">${chBadges}</div></div>`;
      }
    } else if (!verTableHtml && !nsoSubsBanner && detail.state) {
      const stDesc = ACCESS_STATE_LABELS[detail.state] || detail.state;
      chHtml = `<div style="font-size:0.86rem;color:#475569">发行状态：<strong>${esc(stDesc)}</strong>${detail.plats?.length ? `（平台：${esc(detail.plats.join(" · "))}）` : ""}</div>`;
    }

    const allRegFoldHtml = renderWorkAllRegionsSectionHtml(detail, summary);
    const workPriceLowNote = primaryWorkAid ? formatSteamPriceLowNote(primaryWorkAid, activeRegion) : "";
    offersHtml = `<section class="panel-box">
      <h2>发行版本</h2>
      ${steamRelBanner}
      ${nsoSubsBanner}
      ${verTableHtml}
      ${workPriceLowNote ? `<div class="price-low-note">${esc(workPriceLowNote)}</div>` : ""}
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
    const ownSub = subList.filter(a => effectiveAddonOwnInfo(a).ownSt === "owned").length;
    const ownOst = ostList.filter(a => effectiveAddonOwnInfo(a).ownSt === "owned").length;
    const ownMin = minList.filter(a => effectiveAddonOwnInfo(a).ownSt === "owned").length;

    addonsHtml = `<section class="panel-box">
      <h2>附加内容 (${detail.addons.length} 项)</h2>
      <div class="award-summary-bar">
        ${subList.length ? `<span class="badge badge-dlc">扩展 DLC：已拥有 ${ownSub} / ${subList.length}</span>` : ""}
        ${ostList.length ? `<span class="badge badge-music">游戏原声带：已拥有 ${ownOst} / ${ostList.length}</span>` : ""}
        ${minList.length ? `<span class="badge badge-subtle">外观道具：已拥有 ${ownMin} / ${minList.length}</span>` : ""}
      </div>
      ${coreList.length ? `<div class="data-table-wrap"><table class="data-table">
        <thead><tr><th>名称</th><th>类型</th><th>年份</th><th>价格</th><th>收藏状态</th><th>链接</th></tr></thead>
        <tbody>${renderDetailAddonRows(coreList)}</tbody>
      </table></div>` : ""}
      ${minList.length ? `<details class="minor-addons-fold"${!coreList.length ? " open" : ""}>
        <summary>展开其余附加内容（共 ${minList.length} 项${ownMin ? `，已拥有 ${ownMin} 项` : ""}）</summary>
        <div class="data-table-wrap" style="border:0;border-radius:0;box-shadow:none"><table class="data-table">
          <thead><tr><th>名称</th><th>类型</th><th>年份</th><th>价格</th><th>收藏状态</th><th>链接</th></tr></thead>
          <tbody>${renderDetailAddonRows(minList)}</tbody>
        </table></div>
      </details>` : ""}
    </section>`;
  }

  // 3. Awards History Panel
  let awardsHtml = "";
  if (detail.awards?.length && AWARDS) {
    const rawRecs = detail.awards.map(idx => AWARDS.records[idx]).filter(Boolean);
    const { groupsHtml, winCnt, inductCnt, nomCnt, rankCnt, mentionCnt, revokedCnt, seriesCount } = renderAwardGroupsHtml(rawRecs, edNameById);
    const consSummary = formatConsensusSummary(summary, 3);
    awardsHtml = `<section class="panel-box">
      <h2>奖项记录 (${rawRecs.length} 项)</h2>
      <div class="award-summary-bar">
        <span>涉及 <strong>${seriesCount}</strong> 个奖项系列：</span>
        ${winCnt > 0 ? `<span class="badge badge-gold">获奖 ×${winCnt}</span>` : ""}
        ${inductCnt > 0 ? `<span class="badge badge-gold">入选 ×${inductCnt}</span>` : ""}
        ${nomCnt > 0 ? `<span class="badge badge-nom">提名 / 入围 ×${nomCnt}</span>` : ""}
        ${rankCnt > 0 ? `<span class="badge badge-nom">榜单名次 ×${rankCnt}</span>` : ""}
        ${mentionCnt > 0 ? `<span class="badge badge-mention">荣誉提及 / 评审推荐 ×${mentionCnt}</span>` : ""}
        ${revokedCnt > 0 ? `<span class="badge badge-revoked">已撤销 ×${revokedCnt}</span>` : ""}
        ${consSummary ? `<span class="badge badge-thinky" title="多个奖项系列在同一类目留有记录">${esc(consSummary)}</span>` : ""}
        ${(summary.awMask & 8) ? `<span class="badge badge-subtle" title="正式商业发售前已在节展、试玩奖或期待榜中获选">发售前获选</span>` : ""}
      </div>
      ${groupsHtml}
    </section>`;
  }

  // 0. Curated Work Description Panel (shown on #work only — NEVER duplicated on #release!)
  const descParas = detail.desc
    ? String(detail.desc).split(/\n{2,}/).map(s => s.trim()).filter(Boolean)
    : [];
  const descHtml = descParas.length
    ? `<section class="panel-box work-desc-panel"><h2>作品介绍</h2><div class="work-desc-body">${descParas.map(p => `<p class="work-desc-text">${esc(p)}</p>`).join("")}</div></section>`
    : "";

  // 3a. Related Works & Honors Panel (Default-expanded upper panel per PROJECT.md §11)
  const relWorksHtml = renderRelatedWorksSection(detail.rel_works, "相关作品", detail.offers);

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
      <h2>参展记录 (${detail.pools.length} 项)</h2>
      <ul class="nominee-list">${pItemsHtml}</ul>
    </section>`;
  }

  // 3c. In-Depth Studies, Video Essays, Developer Talks, Canon Books & Public Connoisseur Picks (PROJECT.md §12)
  let resourcesHtml = "";
  if (detail.resources?.length && RES_SERIES_LIST.length) {
    const resSections = [
      { key: "study", title: "开发解析", groups: new Set(["dev_talk", "design_essay"]), rows: [] },
      { key: "canon", title: "典藏书目", groups: new Set(["monograph_canon"]), rows: [] },
      { key: "pick", title: "视频推荐", groups: new Set(["connoisseur_pick", "showcase_direct"]), rows: [] },
    ];
    for (const rRow of detail.resources) {
      const rs = RES_SERIES_LIST[rRow[0]];
      if (!rs) continue;
      const bucket = resSections.find(s => s.groups.has(rs.group)) || resSections[2];
      bucket.rows.push({ rs, rRow });
    }
    const blocksHtml = resSections.filter(s => s.rows.length > 0).map(sec => {
      const itemsHtml = sec.rows.map(({ rs, rRow }) => {
        const [, rc, aspect, rTitle, speaker, rYr, rUrl, tsSec, rNote] = rRow;
        const roleLbl = RES_ROLE_LABELS[rc] || "收录";
        const roleCls = rc === 0 ? "badge-gold" : rc === 1 ? "badge-res" : rc === 2 ? "badge-thinky" : "badge-subtle";
        const showAspectOnly = rc === 2 && Boolean(aspect);
        const serHref = `#awards?mode=resources&rseries=${encodeURIComponent(rs.id)}`;
        return `<li class="nominee-item">
          <div>
            <a href="${esc(serHref)}"><strong>${esc(rs.short)}</strong></a>${rYr ? ` <small style="color:#64748b">(${rYr})</small>` : ""}
            <span class="badge ${roleCls}" style="margin-left:5px">${esc(showAspectOnly ? aspect : roleLbl)}</span>
            ${!showAspectOnly && aspect ? `<span class="badge badge-subtle" style="margin-left:4px">${esc(aspect)}</span>` : ""}
            <div style="font-size:0.86rem;margin-top:3px;color:var(--ink)">${esc(rTitle)}</div>
            ${speaker && speaker !== rs.creator ? `<div style="font-size:0.76rem;color:#64748b">${esc(speaker)}</div>` : ""}
            ${rNote ? `<div style="font-size:0.77rem;color:#475569;margin-top:2px;line-height:1.45">${esc(rNote)}</div>` : ""}
          </div>
          <div style="text-align:right;flex-shrink:0">
            ${rUrl ? `<a class="release-detail-link" href="${esc(rUrl)}" target="_blank" rel="noopener noreferrer">${esc(formatTsLinkText(tsSec))}</a>` : ""}
          </div>
        </li>`;
      }).join("");
      return `<div class="res-group-block">
        <h3 class="res-subhead">${esc(sec.title)} (${sec.rows.length})</h3>
        <ul class="nominee-list">${itemsHtml}</ul>
      </div>`;
    }).join("");
    if (blocksHtml) {
      resourcesHtml = `<section class="panel-box">
        <h2>专题解析 (${detail.resources.length} 项)</h2>
        ${blocksHtml}
      </section>`;
    }
  }

  // 5. External Catalogs Panel
  let extHtml = "";
  if (detail.ext?.length) {
    const extLabels = {
      igdb: "IGDB", steam_app: "Steam AppID", vndb: "VNDB",
      wikidata: "Wikidata", thinky: "Thinky Games", eshop: "Nintendo 编号",
      gog: "GOG 商店", epic: "Epic 商店", dice: "D.I.C.E.", xbox_bigid: "Xbox 商店",
      ldjam: "Ludum Dare 参赛页", ifdb: "IFDB 互动小说库", ifdb_ref: "IFDB 资料检索", madb: "日本文化厅 MADB",
      "strong-hof": "世界游戏名人堂", wikipedia: "维基百科", mobygames: "MobyGames",
      bangumi: "Bangumi", game_wiki: "游戏维基资料", official_site: "官方网站",
    };
    const directRefProvs = new Set(["wikipedia", "mobygames", "bangumi", "ifdb_ref", "game_wiki", "official_site", "strong-hof"]);
    const seenExtLabels = new Set();
    const links = detail.ext.map(([prov, eid, eurl]) => {
      const lbl = extLabels[prov] || prov;
      const isOpaqueUuid = Boolean(eid && (/^[0-9a-f-]{20,}$/i.test(String(eid)) || (prov === "eshop" && String(eid).length >= 14)));
      const text = (directRefProvs.has(prov) || !eid || eid === lbl || isOpaqueUuid) ? lbl : `${lbl}: ${eid}`;
      const dedupKey = `${text}|${eurl || ""}`;
      if (isOpaqueUuid && !eurl) return "";
      if (seenExtLabels.has(isOpaqueUuid ? lbl : dedupKey)) return "";
      seenExtLabels.add(isOpaqueUuid ? lbl : dedupKey);
      return eurl
        ? `<a class="badge badge-subtle" style="padding:4px 9px" href="${esc(eurl)}" target="_blank" rel="noopener noreferrer">${esc(text)} ↗</a>`
        : `<span class="badge badge-subtle" style="padding:4px 9px">${esc(text)}</span>`;
    }).filter(Boolean).join(" ");
    if (links) {
      extHtml = `<section class="panel-box"><h2>外部链接</h2><div style="display:flex;gap:7px;flex-wrap:wrap">${links}</div></section>`;
    }
  }

  const cleanDevs = dedupCaseInsensitiveList(detail.devs);
  const cleanPubs = dedupCaseInsensitiveList(detail.pubs);
  const cleanNames = dedupCaseInsensitiveList(uniqNames).filter(n => n.toLowerCase() !== String(detail.t || "").toLowerCase());
  const mpSideHtml = renderWorkMpSideCard(detail);
  const isPureSinglePlayer = Boolean(!mpSideHtml && detail.mp && ((detail.mp.m || 0) & MP_BITS.SINGLE));
  const workTaxPanelHtml = renderWorkTaxonomyPanelHtml(detail, summary);
  const workPt = renderWorkPlaytimeHtml(detail, summary);
  const workLineageCtx = buildWorkLineageContextHtml(detail, summary, workId);
  const seriesStripHtml = renderSeriesStripNavHtml(detail, workId);
  document.title = `${detail.t} · 游戏数据库`;
  const nextWorkHtml = `
    ${renderDetailBackBarHtml(lastListHash, workLiveCcu)}
    <div class="detail-hero${mpSideHtml ? " has-mp-side" : ""}">
      ${renderHeroCoverBoxHtml(detail.cov || summary.cov, detail.t, { ...detail, year: summary.year, acq: summary.acq })}
      <div class="detail-main-info">
        <h1>${esc(detail.t)}</h1>
        ${cleanNames.length ? `<p class="detail-subtitles">${esc(cleanNames.join(" / "))}</p>` : ""}
        <div class="detail-badges">${badges}</div>
        ${workTaxPanelHtml}
        ${workPt.stripHtml}
        <dl class="kv-grid">
          <div><dt>首发日期</dt><dd>${esc(String(detail.date || summary.year || "日期不详").replace(/T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?$/i, ""))}</dd></div>
          ${workCompanyRow("开发团队", cleanDevs, detail.companies, 1)}
          ${workCompanyRow("发行方", cleanPubs, detail.companies, 2)}
          ${isPureSinglePlayer ? `<div><dt>游玩人数</dt><dd>单人</dd></div>` : ""}
          ${workPt.kvRowHtml}
          ${renderWorkReachKvHtml(detail, summary)}
          ${workLineageCtx.kvRowsHtml}
          ${detail.school ? `<div style="grid-column: 1 / -1"><dt>创作院校</dt><dd>${esc(detail.school)}</dd></div>` : ""}
          ${detail.origin ? `<div style="grid-column: 1 / -1"><dt>创作背景</dt><dd>${esc(detail.origin)}</dd></div>` : ""}
          ${detail.plats?.length ? `<div style="grid-column: 1 / -1"><dt>发行平台</dt><dd>${esc(detail.plats.join(" · "))}</dd></div>` : ""}
          <div style="grid-column: 1 / -1"><dt>个人收藏</dt><dd class="owned-kv-highlight">${esc(ownedSummaryLine)}</dd></div>
        </dl>
      </div>
      ${mpSideHtml}
    </div>
    <div class="detail-panels">
      ${descHtml}
      ${seriesStripHtml}
      ${offersHtml}
      ${renderWorkSupport(detail)}
      ${renderWorkCreditsSectionHtml(workCredits)}
      ${relWorksHtml}
      ${addonsHtml}
      ${awardsHtml}
      ${poolsHtml}
      ${resourcesHtml}
      ${extHtml}
    </div>
  `;
  setDetailContainerHtml(container, nextWorkHtml, "renderedWorkId", workId);
  LAST_WORK_DETAIL_CTX = { workId, detail };
  if (willFetchBgWorkCcu) {
    void fetchEdgeLiveItems(workSteamAids.slice(0, 4), true, false).then(() => {
      if (seq !== ROUTE_SEQ || container.dataset.renderedWorkId !== workId) return;
      const freshDeck = (summary.ownVers ?? []).find(v => v[3] === "verified" || v[3] === "playable")?.[3] || summary.deck;
      syncDetailSteamMetaInPlace(container, {
        deckVal: freshDeck,
        spct: summary.spct ?? detail.spct,
        scnt: summary.scnt ?? detail.scnt,
        ccu: LIVE_CCU_BY_AID.has(primaryWorkAid) ? LIVE_CCU_BY_AID.get(primaryWorkAid) : null,
      });
    });
  }
}

function buildAllRegCacheKey({ store = "steam", msid = "", appid = "", bundleid = "", nsuidHk = "", nsuidJp = "", nsuidUs = "", nsuidEu = "", nsuidKr = "", strictNsuids = false } = {}) {
  if (msid) {
    if (store === "nintendo_eshop") {
      return `${store}:${msid}:s=${strictNsuids ? 1 : 0}:hk=${nsuidHk || ""}:jp=${nsuidJp || ""}:us=${nsuidUs || ""}:eu=${nsuidEu || ""}:kr=${nsuidKr || ""}`;
    }
    return `${store}:${msid}`;
  }
  return appid ? `app:${appid}` : `bundle:${bundleid}`;
}

function renderWorkAllRegionsSectionHtml(detail, summary) {
  const offers = detail?.offers ?? [];
  const blocks = [];
  const companionOrDemoRe = /(?:\b(?:demo|playtest|friend'?s\s+pass)\b|试玩版|体验版|體驗版|体験版|好友通行证|好友通行證|フレンドパス)/i;
  const nonMainKinds = new Set(["dlc", "dlc_minor", "dlc_substantive", "soundtrack", "music", "demo", "other"]);

  // 1. Steam Edition(s) (`AppID` / `BundleID` strictly separated when multiple regional/publisher editions exist!)
  const steamCandsRaw = [];
  const seenSteamRefs = new Set();
  for (const o of offers) {
    if (o.store !== "steam" || nonMainKinds.has(o.prod_kind) || nonMainKinds.has(o.kind)) continue;
    const aid = extractSteamAid(o.url) || (o.ext && /^\d+$/.test(String(o.ext)) && o.kind !== "bundle" ? Number(o.ext) : null);
    const bid = !aid ? extractSteamBundleId(o.url) : null;
    const refKey = aid ? `app:${aid}` : (bid ? `bundle:${bid}` : "");
    if (!refKey || seenSteamRefs.has(refKey)) continue;
    seenSteamRefs.add(refKey);
    const oName = o.name || detail.t || "";
    const isCompanion = companionOrDemoRe.test(oName);
    const isOwned = o.status === "owned" || Boolean(aid && LIVE_OWNED_MAP.has(Number(aid)));
    const baseSt = { live: 1, delisted: 2, upcoming: 3, cn_locked: 4 }[o.sale] ?? (o.delisted ? 2 : 1);
    const sInf = aid ? getSteamRegionInfo(aid, activeRegion, baseSt) : null;
    const hasCjk = /[\u4e00-\u9fff]/.test(oName);
    const cjkPref = ["cn", "hk", "tw"].includes(activeRegion) ? (hasCjk ? 0 : 1) : 0;
    const liveOrd = sInf?.status === "live" ? 0 : sInf?.status === "locked" ? 1 : sInf?.status === "upcoming" ? 2 : 3;
    steamCandsRaw.push({
      aid,
      bid,
      name: oName,
      edition: o.edition || (bid ? "Steam 合集包" : "Steam 版"),
      pub: o.pub || "",
      isOwned,
      isCompanion,
      isBase: Boolean(aid && o.role !== "included_work" && o.kind !== "bundle"),
      sortTuple: [isOwned ? 0 : 1, aid ? 0 : 1, o.role === "included_work" ? 1 : 0, liveOrd, cjkPref],
    });
  }
  if (!steamCandsRaw.length && summary?.stAll?.length) {
    for (const s of summary.stAll) {
      if (!s[0] || s[5] === 1 || s[5] === 2 || s[5] === 4) continue;
      const aid = Number(s[0]);
      if (!aid || seenSteamRefs.has(`app:${aid}`)) continue;
      seenSteamRefs.add(`app:${aid}`);
      const sName = s[3] || detail.t || "";
      steamCandsRaw.push({
        aid,
        bid: null,
        name: sName,
        edition: "Steam 版",
        pub: "",
        isOwned: Boolean(s[6] || LIVE_OWNED_MAP.has(aid)),
        isCompanion: companionOrDemoRe.test(sName),
        isBase: s[2] === 0,
        sortTuple: [s[6] ? 0 : 1, 0, s[2], 0, 0],
      });
    }
  }
  const nonCompSteam = steamCandsRaw.filter(c => !c.isCompanion);
  const effSteamEds = nonCompSteam.length ? nonCompSteam : steamCandsRaw.slice(0, 1);
  effSteamEds.sort((a, b) => {
    for (let i = 0; i < a.sortTuple.length; i++) {
      if (a.sortTuple[i] !== b.sortTuple[i]) return a.sortTuple[i] - b.sortTuple[i];
    }
    return 0;
  });
  if (effSteamEds.length === 1) {
    const s0 = effSteamEds[0];
    blocks.push(renderAllRegionsFoldHtml({ appid: s0.aid, bundleid: s0.bid, label: s0.name }));
  } else if (effSteamEds.length >= 2) {
    const s0 = effSteamEds[0];
    const tabsHtml = effSteamEds.map((s, idx) => {
      const idTxt = s.aid ? `AppID ${s.aid}` : `Bundle ${s.bid}`;
      const metaTxt = [idTxt, s.pub, s.isOwned ? "✓ 已拥有" : ""].filter(Boolean).join(" · ");
      const foldLbl = `${s.name}（${idTxt}）`;
      return `<button type="button" class="edition-tab-btn${idx === 0 ? " active" : ""}" role="tab" aria-selected="${idx === 0 ? "true" : "false"}" data-ed-store="steam" data-ed-appid="${s.aid || ""}" data-ed-bundleid="${s.bid || ""}" data-ed-label="${esc(foldLbl)}">
        <span class="edition-tab-title">${esc(s.name)}</span>
        <span class="edition-tab-meta">${esc(metaTxt)}</span>
      </button>`;
    }).join("");
    blocks.push(`<div class="edition-allreg-group">
      <div class="edition-switcher">
        <div class="edition-switcher-head">
          <strong>Steam 版本切换（共 ${effSteamEds.length} 个版本）</strong>
          <span>不同发行版本的语言支持、发行方与各区价格相互独立，点击可切换查看</span>
        </div>
        <div class="edition-tab-list" role="tablist">${tabsHtml}</div>
      </div>
      ${renderAllRegionsFoldHtml({ appid: s0.aid, bundleid: s0.bid, label: `${s0.name}（${s0.aid ? `AppID ${s0.aid}` : `Bundle ${s0.bid}`}）` })}
    </div>`);
  }

  // 2. Switch Edition(s) (`TitleID` & standalone `7001...` strictly isolated — NEVER merge regional editions!)
  const swCandsRaw = [];
  const seenSwExts = new Set();
  for (const o of offers) {
    if (o.store !== "nintendo_eshop" || nonMainKinds.has(o.prod_kind) || nonMainKinds.has(o.kind)) continue;
    const ext = String(o.ext || (o.rid?.includes(":") ? o.rid.split(":").pop() : "")).trim();
    if (!ext || NSO_CLASSIC_EXT_RE.test(ext) || seenSwExts.has(ext)) continue;
    seenSwExts.add(ext);
    const oName = o.name || detail.t || "";
    const isCompanion = companionOrDemoRe.test(oName);
    const isHexTid = /^0[14]00[0-9a-f]{12}$/i.test(ext);
    const isOwned = o.status === "owned" || LIVE_MS_OWNED_MAP.has(`nintendo_eshop:${ext}`);
    const lcode = o.lcode ?? 0;
    const nsuids = o.nsuids || {};
    let regPref = 2;
    if (["cn", "hk", "tw"].includes(activeRegion)) {
      regPref = lcode === 1 ? (nsuids.hk ? 0 : 1) : (lcode === 0 ? 2 : 3);
    } else if (activeRegion === "jp") {
      regPref = nsuids.jp ? 0 : 2;
    } else {
      regPref = nsuids.us ? 0 : (lcode === 3 ? 1 : 2);
    }
    const saleOrd = o.sale === "live" ? 0 : o.sale === "retail_only" ? 1 : o.sale === "upcoming" ? 2 : 3;
    swCandsRaw.push({
      ext,
      isHexTid,
      isCompanion,
      isBundle: o.kind === "bundle" || o.role === "included_work",
      name: oName,
      edition: o.edition || "Switch 版",
      pub: o.pub || "",
      lcode,
      nsuids,
      hasExplicitMeta: Boolean(o.nsuids || o.lcode || o.pub),
      isOwned,
      sortTuple: [isOwned ? 0 : 1, o.kind === "bundle" ? 1 : 0, isHexTid ? 0 : 1, saleOrd, regPref],
    });
  }
  if (!swCandsRaw.length && summary?.msAll?.length) {
    for (const m of summary.msAll) {
      if (m[0] !== "nintendo_eshop" || m[5] === 1 || m[5] === 2 || m[5] === 4) continue;
      const ext = String(m[1]);
      if (!ext || NSO_CLASSIC_EXT_RE.test(ext) || seenSwExts.has(ext)) continue;
      seenSwExts.add(ext);
      swCandsRaw.push({
        ext,
        isHexTid: /^0[14]00[0-9a-f]{12}$/i.test(ext),
        isCompanion: false,
        isBundle: m[5] === 3,
        name: detail.t,
        edition: "Switch 版",
        pub: "",
        lcode: (m[6] ?? 0) & 7,
        nsuids: {},
        hasExplicitMeta: false,
        isOwned: Boolean(m[3]),
        sortTuple: [m[3] ? 0 : 1, m[5] === 3 ? 1 : 0, 0, 0, 0],
      });
    }
  }
  const nonCompSw = swCandsRaw.filter(c => !c.isCompanion);
  const effSwEds = nonCompSw.length ? nonCompSw : swCandsRaw;
  effSwEds.sort((a, b) => {
    for (let i = 0; i < a.sortTuple.length; i++) {
      if (a.sortTuple[i] !== b.sortTuple[i]) return a.sortTuple[i] - b.sortTuple[i];
    }
    return 0;
  });
  if (effSwEds.length === 1) {
    const sw0 = effSwEds[0];
    blocks.push(renderAllRegionsFoldHtml({
      store: "nintendo_eshop",
      msid: sw0.ext,
      label: sw0.name,
      nsuids: sw0.nsuids,
      strictNsuids: sw0.hasExplicitMeta,
    }));
  } else if (effSwEds.length >= 2) {
    const sw0 = effSwEds[0];
    const hasSwitch2Sibling = effSwEds.some(s => /^Switch\s*2\b/i.test(s.edition || ""));
    const fmtSwLang = lc => lc === 1 ? "含中文" : lc === 2 ? "日文版·无中文" : lc === 3 ? "欧美版·无中文" : lc === 4 ? "无中文" : "";
    const fmtSwTabHead = sw => {
      const ed = sw.edition || "";
      if (/^Switch\s*2\b/i.test(ed)) {
        if (ed === "Switch 2 版") return "Switch 2 版";
        const mPlain2 = /^Switch\s*2\s*版[（(](.+)[)）]$/.exec(ed);
        if (mPlain2) return `Switch 2 版 · ${mPlain2[1]}`;
        const mQual2 = /^Switch\s*2\s+([^（(]+)[（(](.+)[)）]$/.exec(ed);
        if (mQual2) return `Switch 2 ${mQual2[1].trim()} · ${mQual2[2]}`;
        return ed;
      }
      if (!ed || ed === "Switch 版") return hasSwitch2Sibling ? "初代 Switch 版" : sw.name;
      const mPlain = /^Switch\s*版[（(](.+)[)）]$/.exec(ed);
      if (mPlain) return hasSwitch2Sibling ? `初代 Switch · ${mPlain[1]}` : mPlain[1];
      const mQual = /^Switch\s+([^（(]+)[（(](.+)[)）]$/.exec(ed);
      if (mQual) return `${hasSwitch2Sibling ? "初代 Switch " : ""}${mQual[1].trim()} · ${mQual[2]}`;
      return ed;
    };
    const tabsHtml = effSwEds.map((sw, idx) => {
      const idShort = sw.isHexTid ? sw.ext.toUpperCase() : `eShop #${sw.ext}`;
      const langStr = fmtSwLang(sw.lcode);
      const tabHead = fmtSwTabHead(sw);
      const metaParts = [idShort, sw.pub, sw.isOwned ? "✓ 已拥有" : ""].filter(Boolean);
      const foldLbl = `${sw.name}（${tabHead} · ${idShort}）`;
      return `<button type="button" class="edition-tab-btn${idx === 0 ? " active" : ""}" role="tab" aria-selected="${idx === 0 ? "true" : "false"}" data-ed-store="nintendo_eshop" data-ed-msid="${esc(sw.ext)}" data-ed-label="${esc(foldLbl)}" data-nsuid-hk="${esc(sw.nsuids.hk || "")}" data-nsuid-jp="${esc(sw.nsuids.jp || "")}" data-nsuid-us="${esc(sw.nsuids.us || "")}" data-strict-nsuids="${sw.hasExplicitMeta ? "1" : "0"}">
        <span class="edition-tab-title">${esc(tabHead)}${langStr && !tabHead.includes("中文") ? ` <span class="badge ${sw.lcode === 1 ? "badge-thinky" : "badge-subtle"}" style="font-size:0.65rem;padding:0 4px">${esc(langStr)}</span>` : ""}</span>
        <span class="edition-tab-meta">${esc(metaParts.join(" · "))}</span>
      </button>`;
    }).join("");
    const head0 = fmtSwTabHead(sw0);
    const id0 = sw0.isHexTid ? sw0.ext.toUpperCase() : `eShop #${sw0.ext}`;
    blocks.push(`<div class="edition-allreg-group">
      <div class="edition-switcher">
        <div class="edition-switcher-head">
          <strong>Switch 版本切换（共 ${effSwEds.length} 个编号）</strong>
          <span>不同编号版本的商店页面、发行方与支持语言相互独立，点击切换各版本独立地区售价</span>
        </div>
        <div class="edition-tab-list" role="tablist">${tabsHtml}</div>
      </div>
      ${renderAllRegionsFoldHtml({
        store: "nintendo_eshop",
        msid: sw0.ext,
        label: `${sw0.name}（${head0} · ${id0}）`,
        nsuids: sw0.nsuids,
        strictNsuids: sw0.hasExplicitMeta,
      })}
    </div>`);
  }

  // 3. GOG Edition
  const gogOffer = offers.find(o => o.store === "gog" && o.kind === "game" && o.rid?.includes(":"))
    || offers.find(o => o.store === "gog" && o.rid?.includes(":"));
  const primaryGogExt = gogOffer ? gogOffer.rid.split(":").pop() : ((summary?.msAll ?? []).find(m => m[0] === "gog")?.[1] || null);
  if (primaryGogExt) {
    blocks.push(renderAllRegionsFoldHtml({ store: "gog", msid: primaryGogExt, label: gogOffer?.name || detail.t }));
  }

  return blocks.join("");
}

function renderAllRegionsFoldHtml({ appid = null, bundleid = null, store = "steam", msid = null, label = "", nsuids = null, strictNsuids = false } = {}) {
  if (!appid && !bundleid && !msid) return "";
  const storeLbl = store === "nintendo_eshop" ? "Nintendo eShop " : store === "gog" ? "GOG " : "Steam ";
  const nsHk = nsuids?.hk ? String(nsuids.hk) : "";
  const nsJp = nsuids?.jp ? String(nsuids.jp) : "";
  const nsUs = nsuids?.us ? String(nsuids.us) : "";
  const nsEu = nsuids?.eu ? String(nsuids.eu) : "";
  const nsKr = nsuids?.kr ? String(nsuids.kr) : "";
  const cacheKey = buildAllRegCacheKey({ store, msid: msid || "", appid: appid || "", bundleid: bundleid || "", nsuidHk: nsHk, nsuidJp: nsJp, nsuidUs: nsUs, nsuidEu: nsEu, nsuidKr: nsKr, strictNsuids });
  const isOpen = OPEN_ALLREG_KEYS.has(cacheKey);
  const nsHkAttr = nsHk ? ` data-nsuid-hk="${esc(nsHk)}"` : "";
  const nsJpAttr = nsJp ? ` data-nsuid-jp="${esc(nsJp)}"` : "";
  const nsUsAttr = nsUs ? ` data-nsuid-us="${esc(nsUs)}"` : "";
  const nsEuAttr = nsEu ? ` data-nsuid-eu="${esc(nsEu)}"` : "";
  const nsKrAttr = nsKr ? ` data-nsuid-kr="${esc(nsKr)}"` : "";
  const strictAttr = strictNsuids ? ` data-strict-nsuids="1"` : "";
  return `<details class="all-regions-fold"${isOpen ? " open" : ""} data-allreg-key="${esc(cacheKey)}" data-allreg-store="${esc(store)}" data-allreg-msid="${esc(msid || "")}" data-allreg-appid="${appid || ""}" data-allreg-bundleid="${bundleid || ""}"${nsHkAttr}${nsJpAttr}${nsUsAttr}${nsEuAttr}${nsKrAttr}${strictAttr}>
    <summary>
      <span class="all-reg-summary-title">查看 ${esc(storeLbl.trim())} 各地区价格${label ? ` · ${esc(label)}` : ""}</span>
      <small class="all-reg-inline-stat" style="color:#475569;font-weight:500">${isOpen ? "正在查询各地区价格… ▾" : "展开查看 ▾"}</small>
    </summary>
    <div class="all-regions-body"><div style="color:#64748b;font-size:0.8rem">正在查询各地区价格…</div></div>
  </details>`;
}

function normalizeSteamRegCell(rk, cell, nowSec) {
  if (!cell || (cell.st !== 1 && cell.st !== "live")) return cell;
  if (cell.d > 0 && cell.e > 0 && cell.e <= nowSec) {
    const nextF = cell.o > 0 ? cell.o : cell.f;
    const rmMeta = REGION_META[rk];
    const curC = String(cell.cur || rmMeta?.cur || "USD").toUpperCase();
    const isWhole = cell.cur
      ? WHOLE_UNIT_CURS.has(curC)
      : Boolean(rmMeta?.whole);
    const mainAmt = isWhole ? nextF : nextF / 100;
    const nextCny = rk === "cn"
      ? Number(mainAmt.toFixed(2))
      : Number((mainAmt * (APPROX_CNY_BY_CUR[curC] ?? 7.24)).toFixed(2));
    return {
      ...cell,
      st: 1,
      pk: "regular",
      free: false,
      f: nextF,
      o: null,
      d: 0,
      e: 0,
      cur: curC,
      fmt: fmtRegPrice(rk, nextF),
      cny: nextCny,
    };
  }
  return cell;
}

function recomputeSteamAllRegData(baseData, regs, regStamps = null, topStamp = null, opts = null) {
  const totR = baseData?.totalRegions || STEAM_NATIVE_REGS.size;
  const nowSec = Math.floor(Date.now() / 1000);
  const outRegs = {};
  for (const [k, c] of Object.entries(regs || {})) {
    outRegs[k] = STEAM_NATIVE_REGS.has(k) ? normalizeSteamRegCell(k, c, nowSec) : c;
  }
  const validEntries = Object.entries(outRegs).filter(([k, c]) => STEAM_NATIVE_REGS.has(k) && c && c.st !== -1);
  const liveList = validEntries.filter(([, c]) => c.st === 1 || c.st === "live");
  const lockedList = validEntries.filter(([, c]) => c.st === 0 || c.st === "locked");
  const upcomingList = validEntries.filter(([, c]) => c.st === 3 || c.st === "upcoming");
  const delistedList = validEntries.filter(([, c]) => c.st === 2 || c.st === "delisted");
  const paidList = liveList
    .filter(([, c]) => !(c.pk === "free" || c.free) && c.cny != null && c.cny > 0)
    .sort((a, b) => a[1].cny - b[1].cny);
  const anyFree = liveList.some(([, c]) => c.pk === "free" || c.free);
  const allChecked = validEntries.length >= totR;
  const hintNotDelisted = Boolean(opts?.hintNotDelisted);
  const allNoprice = allChecked && liveList.length > 0 && paidList.length === 0 && !anyFree && liveList.every(([, c]) => c.pk === "noprice");
  const nextGlobalStatus = allNoprice
    ? "noprice"
    : liveList.length > 0
      ? "live"
      : upcomingList.length > 0
        ? "upcoming"
        : (!hintNotDelisted && allChecked && validEntries.length > 0)
          ? "delisted"
          : "unknown";
  let nextLockedCount = lockedList.length;
  if (nextGlobalStatus === "delisted") {
    for (const [k, c] of lockedList) {
      outRegs[k] = { ...c, st: 2, pk: "none", free: false, f: null, o: null, d: 0, fmt: "", cny: null, subId: null, subName: null };
    }
    nextLockedCount = 0;
  } else if ((nextGlobalStatus === "live" || nextGlobalStatus === "noprice" || nextGlobalStatus === "upcoming" || (nextGlobalStatus === "unknown" && hintNotDelisted)) && delistedList.length > 0) {
    for (const [k, c] of delistedList) {
      outRegs[k] = { ...c, st: 0, pk: "none", free: false, f: null, o: null, d: 0, fmt: "", cny: null, subId: null, subName: null };
    }
    nextLockedCount = lockedList.length + delistedList.length;
  }
  const nextLowest = paidList.length
    ? {
        reg: paidList[0][0],
        name: REGION_META[paidList[0][0]]?.name || paidList[0][0],
        fmt: paidList[0][1].fmt,
        cny: paidList[0][1].cny,
        d: paidList[0][1].d || 0,
      }
    : null;
  const subCounts = new Map();
  for (const [, c] of liveList) {
    if (c.subId != null) subCounts.set(c.subId, (subCounts.get(c.subId) || 0) + 1);
  }
  let nextMajoritySubId = null;
  let bestSubCnt = 0;
  for (const [sid, cnt] of subCounts.entries()) {
    if (cnt > bestSubCnt) {
      bestSubCnt = cnt;
      nextMajoritySubId = sid;
    }
  }
  return {
    ...(baseData || { ok: true }),
    ok: true,
    regions: outRegs,
    totalRegions: totR,
    okCount: validEntries.length,
    allOk: allChecked,
    liveCount: liveList.length,
    lockedCount: nextLockedCount,
    upcomingCount: upcomingList.length,
    globalStatus: nextGlobalStatus,
    lowest: nextLowest,
    majoritySubId: nextMajoritySubId,
    _regStamps: regStamps || baseData?._regStamps || {},
    _failStamps: opts?.failStamps || baseData?._failStamps || {},
    _knownFloorStamps: opts?.knownFloorStamps || baseData?._knownFloorStamps || {},
    _baseAllRegStamp: opts?.baseAllRegStamp || baseData?._baseAllRegStamp || topStamp || null,
    _serverTs: topStamp?.ts ?? baseData?._serverTs ?? 0,
    _reqMutSeq: topStamp?.seq ?? baseData?._reqMutSeq ?? 0,
    _cachedAt: opts?.preserveCachedAt && baseData?._cachedAt
      ? baseData._cachedAt
      : Math.max(Number(opts?.prevCachedAt || 0), Number(topStamp?.wallMs || baseData?._cachedAt || 0) || Date.now()),
  };
}

function isConfirmedLiveInStore1(sKey, rk, nowMs = Date.now()) {
  if (!sKey || !rk) return false;
  const delSt = LIVE_DELIST_STAMP.get(sKey) || null;
  if (REGION_KEYS.includes(rk)) {
    const row = LIVE?.steam?.[sKey];
    if (!Array.isArray(row) || row.length < 8) return false;
    const st2Stamp = LIVE_FIELD_STAMPS.get(`${sKey}:st2:${rk}`);
    if (!st2Stamp || isRegStampWallExpired(st2Stamp, nowMs)) return false;
    if (delSt && isStampNewer(delSt, st2Stamp)) return false;
    const okBit = rk === "cn" ? 1 : rk === "hk" ? 2 : rk === "jp" ? 4 : 8;
    const shift = rk === "cn" ? 0 : rk === "hk" ? 2 : rk === "jp" ? 4 : 6;
    const kb = row.length >= 9 ? (row[8] ?? 15) : 15;
    return Boolean((kb & okBit) && (((row[0] ?? 0) >> shift) & 3) === 1);
  }
  const exStamp = LIVE_FIELD_STAMPS.get(`${sKey}:ext:${rk}`);
  if (!exStamp || isRegStampWallExpired(exStamp, nowMs)) return false;
  if (delSt && isStampNewer(delSt, exStamp)) return false;
  const ex = LIVE_EXTRA_REGIONS.get(`${sKey}:${rk}`);
  if (ex === undefined) return false;
  return Boolean(
    (typeof ex === "object" && !Array.isArray(ex) && (ex.st === 1 || ex.st === "live"))
    || Array.isArray(ex)
    || ex === 1
    || ex === 2
    || (typeof ex === "number" && ex > 2)
  );
}

function hasExpiredOrUnknownSteamPriceInCache(cEnt, sLiveKey = "", nowMs = Date.now()) {
  let anyPriceExpired = false;
  let anyUnknownLive = false;
  for (const [rk, cell] of Object.entries(cEnt?.regions || {})) {
    if (!cell || (cell.st !== 1 && cell.st !== "live")) continue;
    if (cell.pk === "unknown") anyUnknownLive = true;
    if (cell._priceStamp && isRegStampWallExpired(cell._priceStamp, nowMs)) {
      anyPriceExpired = true;
    } else if (sLiveKey && cell.pk !== "noprice") {
      const pSt = REGION_KEYS.includes(rk)
        ? LIVE_FIELD_STAMPS.get(`${sLiveKey}:p:${rk}`)
        : LIVE_FIELD_STAMPS.get(`${sLiveKey}:ext:${rk}`);
      if (pSt && isRegStampWallExpired(pSt, nowMs)) anyPriceExpired = true;
    }
  }
  return { anyPriceExpired, anyUnknownLive };
}

function applySwitchCatalogBackfill(msid, regs, opts = null) {
  if (!msid || !regs) return regs;
  const spBack = switchCatalogRow(msid);
  if (!spBack || spBack[0] !== 1 || opts?.isKnownRetail) return regs;
  const strictNs = Boolean(opts?.strictNs);
  const effHk = opts?.effHk || "";
  const effJp = opts?.effJp || "";
  const effUs = opts?.effUs || "";
  for (const [rk, fIdx, oIdx, dIdx, nsIdx, effNs] of [
    ["hk", 1, 2, 3, 10, effHk],
    ["jp", 4, 5, 6, 11, effJp],
    ["us", 7, 8, 9, 12, effUs],
  ]) {
    if (
      (!regs[rk] || regs[rk].st === -1)
      && !LIVE_MS_STAMPS.has(`nintendo_eshop:${msid}:${rk}`)
      && spBack[fIdx] != null
      && (!strictNs || (effNs && (!spBack[nsIdx] || String(spBack[nsIdx]) === String(effNs))))
    ) {
      const fVal = spBack[fIdx];
      const dVal = Math.max(0, Math.round(Number(spBack[dIdx]) || 0));
      const curC = REGION_META[rk].cur;
      const fmtS = fmtRegPrice(rk, fVal);
      const mainAmt = REGION_META[rk].whole ? fVal : fVal / 100;
      const cnyV = Number((mainAmt * (APPROX_CNY_BY_CUR[curC] ?? 7.24)).toFixed(2));
      regs[rk] = {
        st: 1,
        pk: fVal === 0 ? "free" : (dVal > 0 ? "sale" : "regular"),
        free: fVal === 0,
        f: fVal,
        o: spBack[oIdx] || null,
        e: dVal ? MULTISTORE_PRICES?.switchRegion?.[rk]?.[spBack[nsIdx]]?.[1] || 0 : 0,
        d: dVal,
        cur: curC,
        fmt: fmtS,
        cny: cnyV,
        nsuid: effNs || spBack[nsIdx] || null,
        isCatalogFallback: true,
      };
    }
  }
  return regs;
}

function sanitizeRawNonSteamAllRegPayload(foldStore, rawData) {
  if (!rawData || typeof rawData !== "object" || !rawData.regions) return rawData;
  if (
    foldStore === "gog"
    && rawData.globalStatus === "unknown"
    && rawData.allOk === false
    && (rawData.liveCount ?? 0) === 0
  ) {
    const cleanRegs = {};
    let keptConfirmedLocked = 0;
    for (const [rk, cell] of Object.entries(rawData.regions)) {
      if (cell && (cell.st === 0 || cell.st === "locked") && !cell.anyLive) {
        cleanRegs[rk] = { ...cell, st: -1 };
      } else {
        cleanRegs[rk] = cell;
        if (cell && (cell.st === 0 || cell.st === "locked") && cell.anyLive) {
          keptConfirmedLocked += 1;
        }
      }
    }
    return { ...rawData, regions: cleanRegs, okCount: keptConfirmedLocked, lockedCount: keptConfirmedLocked, allOk: false };
  }
  return rawData;
}

function recomputeNonSteamAllRegData(baseData, regs, opts = null) {
  const nowSec = Math.floor(Date.now() / 1000);
  const store = opts?.store || baseData?.store || "";
  const msid = opts?.msid || baseData?._msid || "";
  const isRetailBase = Boolean(
    baseData?.globalStatus === "retail_only"
    || baseData?.globalStatus === "noprice_or_retail"
    || (msid && LIVE_MS_RETAIL_SET.has(`${store}:${msid}`))
    || (store === "nintendo_eshop" && msid && MULTISTORE_PRICES?.switch?.[msid]?.[0] === 5)
  );
  const normRegs = {};
  for (const [rk, rawC] of Object.entries(regs || {})) {
    if (!rawC || rawC.st === -1) {
      normRegs[rk] = rawC ? { ...rawC } : { st: -1 };
    } else if (rawC.isCatalogFallback) {
      normRegs[rk] = { ...rawC };
    } else {
      normRegs[rk] = normalizeMultiStorePriceObj(rawC, rk, nowSec);
    }
  }
  const entries = Object.entries(normRegs);
  const totalRegions = entries.length || baseData?.totalRegions || 0;
  let realCheckedCount = 0;
  let hasUnchecked = false;
  const confirmedLiveEntries = [];
  const catalogLiveEntries = [];
  const upcomingEntries = [];
  const lockedEntries = [];
  for (const [rk, c] of entries) {
    if (!c || c.st === -1) {
      hasUnchecked = true;
      continue;
    }
    if (c.isCatalogFallback) {
      hasUnchecked = true;
      if (c.st === 1 || c.st === "live") catalogLiveEntries.push([rk, c]);
      continue;
    }
    realCheckedCount += 1;
    if (c.st === 1 || c.st === "live") confirmedLiveEntries.push([rk, c]);
    else if (c.st === 3 || c.st === "upcoming") upcomingEntries.push([rk, c]);
    else if (c.st === 0 || c.st === "locked") lockedEntries.push([rk, c]);
  }
  const allChecked = !hasUnchecked && totalRegions > 0 && realCheckedCount >= totalRegions;
  const allLiveForLowest = [...confirmedLiveEntries, ...catalogLiveEntries];
  const paidEntries = allLiveForLowest
    .map(([rk, c]) => {
      let cnyV = c.cny;
      if (cnyV == null && c.f != null && c.f > 0) {
        const curC = String(c.cur || REGION_META[rk]?.cur || "USD").toUpperCase();
        const isW = c.cur ? WHOLE_UNIT_CURS.has(curC) : Boolean(REGION_META[rk]?.whole);
        const mainAmt = isW ? c.f : c.f / 100;
        cnyV = Number((mainAmt * (APPROX_CNY_BY_CUR[curC] ?? 7.24)).toFixed(2));
      }
      return [rk, c, cnyV];
    })
    .filter(([, , cnyV]) => cnyV != null && cnyV > 0)
    .sort((a, b) => a[2] - b[2]);
  const recomputedLowest = paidEntries.length
    ? {
        reg: paidEntries[0][0],
        name: REGION_META[paidEntries[0][0]]?.name || paidEntries[0][0],
        cur: paidEntries[0][1].cur || REGION_META[paidEntries[0][0]]?.cur || "",
        fmt: paidEntries[0][1].fmt || fmtRegPrice(paidEntries[0][0], paidEntries[0][1].f),
        cny: paidEntries[0][2],
        d: paidEntries[0][1].d || 0,
        isCatalogFallback: Boolean(paidEntries[0][1].isCatalogFallback),
      }
    : null;
  const hasConfirmedPaidOrFree = confirmedLiveEntries.some(([, c]) => c.free || c.pk === "free" || (c.f != null && c.f > 0) || Boolean(c.fmt));
  let nextGlobalStatus = "unknown";
  if (confirmedLiveEntries.length > 0) {
    nextGlobalStatus = hasConfirmedPaidOrFree
      ? "live"
      : (isRetailBase ? (baseData?.globalStatus === "noprice_or_retail" ? "noprice_or_retail" : "retail_only") : "noprice");
  } else if (upcomingEntries.length > 0) {
    nextGlobalStatus = "upcoming";
  } else if (isRetailBase) {
    nextGlobalStatus = baseData?.globalStatus === "noprice_or_retail" ? "noprice_or_retail" : "retail_only";
  } else if (catalogLiveEntries.length > 0) {
    nextGlobalStatus = "catalog_fallback";
  } else if (baseData?.globalStatus === "noprice" && allChecked) {
    nextGlobalStatus = "noprice";
  } else if (allChecked) {
    nextGlobalStatus = "delisted";
  } else {
    nextGlobalStatus = "unknown";
  }
  return {
    ...(baseData || {}),
    ok: Boolean(baseData?.ok || realCheckedCount > 0 || confirmedLiveEntries.length > 0 || catalogLiveEntries.length > 0 || isRetailBase),
    store: store || baseData?.store || "",
    _msid: msid || baseData?._msid || "",
    regions: normRegs,
    okCount: realCheckedCount,
    totalRegions,
    allOk: allChecked,
    liveCount: confirmedLiveEntries.length,
    lockedCount: confirmedLiveEntries.length > 0 ? lockedEntries.length : 0,
    lowest: recomputedLowest,
    globalStatus: nextGlobalStatus,
    _regStamps: opts?.regStamps || baseData?._regStamps || {},
    _backfillOpts: opts?.backfillOpts || baseData?._backfillOpts || null,
  };
}

function mergeNonSteamAllRegSnapshots(foldStore, msid, prevData, nextData, nextStamp = null, backfillOpts = null) {
  if (!nextData || !nextData.regions) return prevData || null;
  const nowMergeMs = Date.now();
  const nextWallMs = Number(nextStamp?.wallMs || nextData._cachedAt || 0) > 0
    ? Number(nextStamp?.wallMs || nextData._cachedAt)
    : nowMergeMs;
  const effNextStamp = nextStamp
    ? { ...nextStamp, wallMs: nextWallMs }
    : {
        ts: nextData._serverTs ?? Number(nextData.ts || nextData.synced_ts || 0),
        seq: nextData._reqMutSeq || 0,
        wallMs: nextWallMs,
      };
  const prevTopStamp = prevData ? { ts: prevData._serverTs || 0, seq: prevData._reqMutSeq || 0, wallMs: prevData._cachedAt || 0 } : null;
  const prevRegs = prevData?.regions || {};
  const nextRegs = nextData.regions || {};
  const prevRegStamps = prevData?._regStamps || {};
  const nextRegStamps = nextData?._regStamps || {};
  const mergedRegs = {};
  const mergedRegStamps = {};
  const allKeys = new Set([...Object.keys(prevRegs), ...Object.keys(nextRegs)]);
  for (const rk of allKeys) {
    let pCell = prevRegs[rk];
    let nCell = nextRegs[rk];
    let pValid = Boolean(pCell && pCell.st !== -1 && !pCell.isCatalogFallback);
    let nValid = Boolean(nCell && nCell.st !== -1 && !nCell.isCatalogFallback);
    let pSt = pValid ? (prevRegStamps[rk] || prevTopStamp) : null;
    let nSt = nValid ? (nextRegStamps[rk] || effNextStamp) : null;
    if (pValid && isRegStampWallExpired(pSt, nowMergeMs)) {
      pCell = { st: -1 };
      pValid = false;
      pSt = null;
    }
    if (nValid && isRegStampWallExpired(nSt, nowMergeMs)) {
      nCell = { st: -1 };
      nValid = false;
      nSt = null;
    }
    const msFloor = msid ? LIVE_MS_STAMPS.get(`${foldStore}:${msid}:${rk}`) : null;
    if (nValid && msFloor && isStampNewer(msFloor, nSt)) {
      nCell = { st: -1 };
      nValid = false;
      nSt = null;
    }
    if (nValid && (!pValid || !isStampNewer(pSt, nSt))) {
      mergedRegs[rk] = { ...nCell };
      mergedRegStamps[rk] = nSt;
    } else if (pValid) {
      mergedRegs[rk] = { ...pCell };
      mergedRegStamps[rk] = pSt;
    } else {
      mergedRegs[rk] = { st: -1, cur: nCell?.cur || pCell?.cur || REGION_META[rk]?.cur || "", nsuid: nCell?.nsuid || pCell?.nsuid || undefined };
    }
  }
  const nextIsNewerTop = !prevTopStamp || isStampNewer(effNextStamp, prevTopStamp);
  const baseObj = nextIsNewerTop ? nextData : prevData;
  const topStamp = nextIsNewerTop ? effNextStamp : prevTopStamp;
  const isKnownRetail = Boolean(
    baseObj?.globalStatus === "retail_only"
    || baseObj?.globalStatus === "noprice_or_retail"
    || (msid && LIVE_MS_RETAIL_SET.has(`${foldStore}:${msid}`))
    || (foldStore === "nintendo_eshop" && msid && MULTISTORE_PRICES?.switch?.[msid]?.[0] === 5)
  );
  const effBackfillOpts = backfillOpts || prevData?._backfillOpts || null;
  if (foldStore === "nintendo_eshop" && msid) {
    applySwitchCatalogBackfill(msid, mergedRegs, { ...(effBackfillOpts || {}), isKnownRetail });
  }
  const out = recomputeNonSteamAllRegData(baseObj, mergedRegs, {
    store: foldStore,
    msid,
    regStamps: mergedRegStamps,
    backfillOpts: effBackfillOpts,
  });
  out._serverTs = topStamp?.ts ?? baseObj?._serverTs ?? 0;
  out._reqMutSeq = topStamp?.seq ?? baseObj?._reqMutSeq ?? 0;
  out._cachedAt = Math.max(prevData?._cachedAt || 0, effNextStamp.wallMs || nowMergeMs);
  return out;
}

function overlayLiveMsOntoNonSteamAllRegData(foldStore, msid, rawData, backfillOpts = null, nowMs = Date.now()) {
  if (!rawData || !rawData.regions) return rawData;
  const regs = {};
  const regStamps = { ...(rawData._regStamps || {}) };
  const baseStamp = { ts: rawData._serverTs || 0, seq: rawData._reqMutSeq || 0, wallMs: rawData._cachedAt || 0 };
  const nowSec = Math.floor(nowMs / 1000);
  for (const [rk, rawC] of Object.entries(rawData.regions)) {
    const cSt = regStamps[rk] || baseStamp;
    if (rawC && !rawC.isCatalogFallback && rawC.st !== -1) {
      if (isRegStampWallExpired(cSt, nowMs)) {
        regs[rk] = { st: -1, cur: rawC.cur || REGION_META[rk]?.cur || "", nsuid: rawC.nsuid };
        delete regStamps[rk];
      } else {
        regs[rk] = normalizeMultiStorePriceObj(rawC, rk, nowSec);
      }
    } else {
      regs[rk] = { st: -1, cur: rawC?.cur || REGION_META[rk]?.cur || "", nsuid: rawC?.nsuid };
    }
    if (msid) {
      const liveRec = getFreshLiveMsRec(foldStore, msid, rk, nowMs);
      if (liveRec && !liveRec.isRefMarket && liveRec.st !== -1) {
        const lSt = liveRec._stamp || null;
        const curCell = regs[rk];
        const curValid = Boolean(curCell && curCell.st !== -1 && !curCell.isCatalogFallback);
        const curSt = curValid ? (regStamps[rk] || baseStamp) : null;
        if (!curValid || (lSt && isStampNewer(lSt, curSt))) {
          regs[rk] = {
            ...liveRec,
            st: liveRec.st === "live" ? 1 : liveRec.st === "locked" ? 0 : liveRec.st === "delisted" ? 2 : liveRec.st === "upcoming" ? 3 : liveRec.st,
            isCatalogFallback: false,
          };
          if (lSt) regStamps[rk] = lSt;
        }
      }
    }
  }
  const isKnownRetail = Boolean(
    rawData.globalStatus === "retail_only"
    || rawData.globalStatus === "noprice_or_retail"
    || (msid && LIVE_MS_RETAIL_SET.has(`${foldStore}:${msid}`))
    || (foldStore === "nintendo_eshop" && msid && MULTISTORE_PRICES?.switch?.[msid]?.[0] === 5)
  );
  const effBackfillOpts = backfillOpts || rawData._backfillOpts || null;
  if (foldStore === "nintendo_eshop" && msid) {
    applySwitchCatalogBackfill(msid, regs, { ...(effBackfillOpts || {}), isKnownRetail });
  }
  const out = recomputeNonSteamAllRegData(rawData, regs, {
    store: foldStore,
    msid,
    regStamps,
    backfillOpts: effBackfillOpts,
  });
  out._cachedAt = rawData._cachedAt || nowMs;
  out._serverTs = rawData._serverTs || 0;
  out._reqMutSeq = rawData._reqMutSeq || 0;
  return out;
}

function mergeSteamAllRegSnapshots(prevData, nextData, nextStamp = null, sLiveKey = "") {
  if (!nextData || !nextData.regions) return prevData || null;
  const nowMergeMs = Date.now();
  const effKey = sLiveKey || (nextData.bundleid ? `b:${nextData.bundleid}` : nextData.appid ? String(nextData.appid) : "");
  const delistStamp = effKey ? (LIVE_DELIST_STAMP.get(effKey) || null) : null;
  const nextWallMs = Number(nextStamp?.wallMs || nextData._cachedAt || 0) > 0
    ? Number(nextStamp?.wallMs || nextData._cachedAt)
    : nowMergeMs;
  const effNextStamp = nextStamp
    ? { ...nextStamp, wallMs: nextWallMs }
    : {
        ts: nextData._serverTs ?? Number(nextData.ts || nextData.synced_ts || 0),
        seq: nextData._reqMutSeq || 0,
        wallMs: nextWallMs,
      };
  const prevRegs = prevData?.regions || {};
  const prevTopStamp = prevData ? { ts: prevData._serverTs || 0, seq: prevData._reqMutSeq || 0, wallMs: prevData._cachedAt || 0 } : null;
  const prevBaseStamp = prevData?._baseAllRegStamp || prevTopStamp;
  const nextBaseStamp = nextData?._baseAllRegStamp || effNextStamp;
  const mergedBaseStamp = (!prevBaseStamp || isStampNewer(nextBaseStamp, prevBaseStamp)) ? nextBaseStamp : prevBaseStamp;
  const prevRegStamps = prevData?._regStamps || {};
  const nextRegStamps = nextData?._regStamps || {};
  const prevFailStamps = prevData?._failStamps || {};
  const nextFailStamps = nextData?._failStamps || {};
  const prevKnownFloors = prevData?._knownFloorStamps || {};
  const nextKnownFloors = nextData?._knownFloorStamps || {};
  const mergedKnownFloors = { ...prevKnownFloors };
  for (const [k, st] of Object.entries(nextKnownFloors)) {
    if (!mergedKnownFloors[k] || isStampNewer(st, mergedKnownFloors[k])) mergedKnownFloors[k] = st;
  }
  const mergedRegs = {};
  const mergedRegStamps = {};
  const mergedFailStamps = {};
  const allKeys = new Set([...STEAM_NATIVE_REGS, ...Object.keys(prevRegs), ...Object.keys(nextData.regions)]);
  for (const rk of allKeys) {
    let pCell = prevRegs[rk];
    let nCell = nextData.regions[rk];
    let pValid = Boolean(pCell && pCell.st !== -1);
    let nValid = Boolean(nCell && nCell.st !== -1);
    let pSt = pValid ? (prevRegStamps[rk] || prevBaseStamp) : null;
    let nSt = nValid ? (nextRegStamps[rk] || nextBaseStamp) : null;
    if (pValid && isRegStampWallExpired(pSt, nowMergeMs)) {
      pCell = { st: -1 };
      pValid = false;
      pSt = null;
    }
    if (nValid && isRegStampWallExpired(nSt, nowMergeMs)) {
      nCell = { st: -1 };
      nValid = false;
      nSt = null;
    }
    const isCoreRk = REGION_KEYS.includes(rk);
    const maxLiveStamp = (a, b) => (a && (!b || isStampNewer(a, b))) ? a : (b || null);
    const liveStFloor = effKey
      ? (isCoreRk ? LIVE_FIELD_STAMPS.get(`${effKey}:st2:${rk}`) : LIVE_FIELD_STAMPS.get(`${effKey}:ext:${rk}`))
      : null;
    const livePFloor = effKey
      ? (isCoreRk ? LIVE_FIELD_STAMPS.get(`${effKey}:p:${rk}`) : liveStFloor)
      : null;
    const nonLiveFloor = maxLiveStamp(delistStamp, effKey ? LIVE_FIELD_STAMPS.get(`${effKey}:nonlive:${rk}`) : null);
    const subFloor = maxLiveStamp(nonLiveFloor, effKey ? LIVE_FIELD_STAMPS.get(`${effKey}:sub:${rk}`) : null);
    const knownStFloor = mergedKnownFloors[rk] || null;
    const effStFloor = maxLiveStamp(liveStFloor, knownStFloor);
    let floorPromotedSt = null;
    if (nValid && effStFloor && isStampNewer(effStFloor, nSt)) {
      const floorStillConfirmedLive = (nCell.st === 1 || nCell.st === "live") && (
        (pValid && (pCell.st === 1 || pCell.st === "live") && pSt && !isStampNewer(effStFloor, pSt))
        || (!isStampNewer(knownStFloor, liveStFloor) && isConfirmedLiveInStore1(effKey, rk, nowMergeMs))
      );
      if (floorStillConfirmedLive) {
        const origNPriceSt = nCell._priceStamp !== undefined ? nCell._priceStamp : nSt;
        const origNSubSt = nCell._subStamp !== undefined ? nCell._subStamp : (nCell.subId !== undefined ? nSt : null);
        nCell = { ...nCell, _priceStamp: origNPriceSt, _subStamp: origNSubSt };
        floorPromotedSt = effStFloor;
      } else {
        nCell = { st: -1 };
        nValid = false;
        nSt = null;
      }
    }
    if (nValid && (nCell.st === 1 || nCell.st === "live") && nCell.pk !== "unknown") {
      const nPSt = nCell._priceStamp !== undefined ? nCell._priceStamp : nSt;
      if (livePFloor && (!nPSt || isStampNewer(livePFloor, nPSt))) {
        const nSubStCur = nCell._subStamp !== undefined ? nCell._subStamp : (nCell.subId !== undefined ? nSt : null);
        const clearSubByFloor = Boolean(subFloor && (!nSubStCur || isStampNewer(subFloor, nSubStCur)));
        nCell = {
          ...nCell,
          pk: "unknown",
          free: false,
          f: null,
          o: null,
          d: 0,
          e: 0,
          fmt: "",
          cny: null,
          ...(clearSubByFloor ? { subId: null, subName: null, _subStamp: subFloor } : { _subStamp: nSubStCur }),
          _priceStamp: livePFloor,
        };
      }
    }
    if (pValid && delistStamp && isStampNewer(delistStamp, pSt)) {
      pCell = { ...pCell, st: 2, pk: "none", free: false, f: null, o: null, d: 0, e: 0, fmt: "", cny: null, subId: null, subName: null, _priceStamp: delistStamp, _subStamp: delistStamp };
      pSt = delistStamp;
    }
    if (nValid && delistStamp && isStampNewer(delistStamp, nSt)) {
      nCell = { ...nCell, st: 2, pk: "none", free: false, f: null, o: null, d: 0, e: 0, fmt: "", cny: null, subId: null, subName: null, _priceStamp: delistStamp, _subStamp: delistStamp };
      nSt = delistStamp;
    }
    if (nValid && (!pValid || !isStampNewer(pSt, nSt))) {
      const nextOut = { ...nCell };
      if ((nextOut.st === 1 || nextOut.st === "live") && nextOut.pk !== "unknown" && nextOut._priceStamp === undefined) {
        nextOut._priceStamp = nSt;
      }
      if ((nextOut.st === 1 || nextOut.st === "live") && nextOut.subId !== undefined && nextOut._subStamp === undefined) {
        nextOut._subStamp = nSt;
      }
      mergedRegs[rk] = nextOut;
      mergedRegStamps[rk] = (floorPromotedSt && isStampNewer(floorPromotedSt, nSt)) ? floorPromotedSt : nSt;
    } else if (pValid) {
      const prevOut = { ...pCell };
      if ((prevOut.st === 1 || prevOut.st === "live") && prevOut.pk !== "unknown" && prevOut._priceStamp === undefined) {
        prevOut._priceStamp = pSt;
      }
      if ((prevOut.st === 1 || prevOut.st === "live") && prevOut.subId !== undefined && prevOut._subStamp === undefined) {
        prevOut._subStamp = pSt;
      }
      if (nValid && (nCell.st === 1 || nCell.st === "live") && nCell.pk !== "unknown" && (prevOut.st === 1 || prevOut.st === "live")) {
        const nPriceSt = nCell._priceStamp !== undefined ? nCell._priceStamp : nSt;
        const rawPPriceSt = prevOut._priceStamp !== undefined ? prevOut._priceStamp : pSt;
        const effPPriceSt = maxLiveStamp(livePFloor, rawPPriceSt);
        if (nPriceSt && (!effPPriceSt || isStampNewer(nPriceSt, effPPriceSt))) {
          prevOut.pk = nCell.pk;
          prevOut.free = nCell.free;
          prevOut.f = nCell.f;
          prevOut.o = nCell.o;
          prevOut.d = nCell.d;
          prevOut.e = nCell.e;
          prevOut.cur = nCell.cur;
          prevOut.fmt = nCell.fmt;
          prevOut.cny = nCell.cny;
          prevOut._priceStamp = nPriceSt;
        }
      }
      if (nValid && (nCell.st === 1 || nCell.st === "live") && (prevOut.st === 1 || prevOut.st === "live") && nCell.subId !== undefined && nCell.subId !== null) {
        const nSubSt = nCell._subStamp !== undefined ? nCell._subStamp : nSt;
        const rawPSubSt = prevOut._subStamp !== undefined ? prevOut._subStamp : (prevOut.subId !== undefined ? pSt : null);
        const effPSubSt = maxLiveStamp(subFloor, rawPSubSt);
        if (nSubSt && (!effPSubSt || isStampNewer(nSubSt, effPSubSt))) {
          prevOut.subId = nCell.subId;
          prevOut.subName = nCell.subName ?? null;
          prevOut._subStamp = nSubSt;
        }
      }
      mergedRegs[rk] = prevOut;
      mergedRegStamps[rk] = pSt;
    } else {
      if (nCell || pCell) mergedRegs[rk] = { ...(nCell || pCell) };
      const pFail = prevFailStamps[rk] || prevBaseStamp;
      const nFail = nextFailStamps[rk] || nextBaseStamp;
      if (pFail || nFail) {
        mergedFailStamps[rk] = (!pFail || (nFail && isStampNewer(nFail, pFail))) ? nFail : pFail;
      }
    }
  }
  let topStamp = (!prevTopStamp || isStampNewer(effNextStamp, prevTopStamp)) ? effNextStamp : prevTopStamp;
  if (delistStamp && isStampNewer(delistStamp, topStamp)) topStamp = delistStamp;
  const baseObj = (!prevTopStamp || isStampNewer(effNextStamp, prevTopStamp)) ? nextData : prevData;
  const globStMerge = effKey ? LIVE_GLOBAL_ST.get(effKey) : undefined;
  const globStStampMerge = effKey ? (LIVE_FIELD_STAMPS.get(`${effKey}:st`) || null) : null;
  const hintNotDelistedMerge = Boolean(
    effKey
    && (globStMerge === 1 || globStMerge === 4 || LIVE_EXTRA_ANY_LIVE.has(effKey))
    && (!delistStamp || (globStStampMerge && isStampNewer(globStStampMerge, delistStamp)))
  );
  return recomputeSteamAllRegData(baseObj, mergedRegs, mergedRegStamps, topStamp, {
    baseAllRegStamp: mergedBaseStamp,
    failStamps: mergedFailStamps,
    knownFloorStamps: mergedKnownFloors,
    hintNotDelisted: hintNotDelistedMerge,
    prevCachedAt: prevData?._cachedAt || 0,
  });
}

function overlayLiveOntoSteamAllRegData(sLiveKey, rawData, baseRegs = null, allRegStamp = null, opts = null) {
  const nowOverlayMs = Date.now();
  const regs = { ...(baseRegs || rawData?.regions || {}) };
  const regStamps = { ...(rawData?._regStamps || {}) };
  const failStamps = { ...(rawData?._failStamps || {}) };
  const knownFloorStamps = { ...(rawData?._knownFloorStamps || {}) };
  const rawFallbackStamp = { ts: rawData?._serverTs || 0, seq: rawData?._reqMutSeq || 0, wallMs: rawData?._cachedAt || 0 };
  const normAllRegStamp = allRegStamp
    ? { ...allRegStamp, wallMs: Number(allRegStamp.wallMs || rawData?._cachedAt || 0) || nowOverlayMs }
    : null;
  const baseAllRegStamp = rawData?._baseAllRegStamp || normAllRegStamp || rawFallbackStamp;
  const delistStamp = LIVE_DELIST_STAMP.get(sLiveKey) || null;
  const globSt = LIVE_GLOBAL_ST.get(sLiveKey);
  const globStStamp = LIVE_FIELD_STAMPS.get(`${sLiveKey}:st`) || null;
  const hasGlobLiveSignal = (globSt === 1 || globSt === 4 || LIVE_EXTRA_ANY_LIVE.has(sLiveKey));
  const globLiveActive = Boolean(
    hasGlobLiveSignal
    && (!delistStamp || (globStStamp && isStampNewer(globStStamp, delistStamp)))
  );
  let topStamp = normAllRegStamp || rawFallbackStamp;
  if (isStampNewer(baseAllRegStamp, topStamp)) topStamp = baseAllRegStamp;
  if (delistStamp && isStampNewer(delistStamp, topStamp)) topStamp = delistStamp;
  for (const rk of STEAM_NATIVE_REGS) {
    let prevCell = regs[rk];
    let hasCell = Boolean(prevCell && prevCell.st !== -1);
    let cellStamp = hasCell ? (regStamps[rk] || baseAllRegStamp) : null;
    if (hasCell && isRegStampWallExpired(cellStamp, nowOverlayMs)) {
      prevCell = { st: -1 };
      regs[rk] = prevCell;
      hasCell = false;
      cellStamp = null;
      delete regStamps[rk];
    }
    const failStamp = !hasCell ? (failStamps[rk] || baseAllRegStamp) : null;
    if (delistStamp && isStampNewer(delistStamp, cellStamp || failStamp) && (hasCell || globSt === 2)) {
      prevCell = {
        ...(prevCell || {}),
        st: 2,
        pk: "none",
        free: false,
        f: null,
        o: null,
        d: 0,
        e: 0,
        fmt: "",
        cny: null,
        subId: null,
        subName: null,
        _priceStamp: null,
      };
      regs[rk] = prevCell;
      hasCell = true;
      cellStamp = delistStamp;
      regStamps[rk] = delistStamp;
      delete failStamps[rk];
    }
    if (hasCell && prevCell && (prevCell.st === 1 || prevCell.st === "live") && prevCell.pk !== "unknown") {
      const effCellPriceSt = prevCell._priceStamp !== undefined ? prevCell._priceStamp : cellStamp;
      if (
        (delistStamp && (!effCellPriceSt || isStampNewer(delistStamp, effCellPriceSt)))
        || isRegStampWallExpired(effCellPriceSt, nowOverlayMs)
      ) {
        prevCell = {
          ...prevCell,
          st: 1,
          pk: "unknown",
          free: false,
          f: null,
          o: null,
          d: 0,
          e: 0,
          fmt: "",
          cny: null,
          _priceStamp: delistStamp || null,
        };
        regs[rk] = prevCell;
      }
    }
    const compareStamp = hasCell ? cellStamp : failStamp;
    const isCore = REGION_KEYS.includes(rk);
    const hasOffCoreEntry = !isCore && LIVE_EXTRA_REGIONS.has(`${sLiveKey}:${rk}`);
    const liveRow = isCore ? LIVE?.steam?.[sLiveKey] : null;
    const coreKb = (Array.isArray(liveRow) && liveRow.length >= 9) ? (liveRow[8] ?? 15) : 15;
    const coreOkBit = rk === "cn" ? 1 : rk === "hk" ? 2 : rk === "jp" ? 4 : 8;
    const corePIdx = REGION_META[rk]?.idx ?? -1;
    const hasCoreStEntry = isCore && Array.isArray(liveRow) && Boolean(coreKb & coreOkBit);
    const hasCorePEntry = hasCoreStEntry && corePIdx >= 4 && corePIdx <= 7 && Boolean(liveRow[corePIdx]);
    const rawStStamp = isCore
      ? (hasCoreStEntry ? LIVE_FIELD_STAMPS.get(`${sLiveKey}:st2:${rk}`) : null)
      : (hasOffCoreEntry ? LIVE_FIELD_STAMPS.get(`${sLiveKey}:ext:${rk}`) : null);
    const rawLivePFloor = isCore
      ? LIVE_FIELD_STAMPS.get(`${sLiveKey}:p:${rk}`)
      : LIVE_FIELD_STAMPS.get(`${sLiveKey}:ext:${rk}`);
    const rawPStamp = isCore
      ? (hasCorePEntry ? rawLivePFloor : null)
      : rawStStamp;
    const stStamp = isRegStampWallExpired(rawStStamp, nowOverlayMs) ? null : rawStStamp;
    const pStamp = isRegStampWallExpired(rawPStamp, nowOverlayMs) ? null : rawPStamp;
    const latestPerRegStamp = (pStamp && (!stStamp || isStampNewer(pStamp, stStamp))) ? pStamp : stStamp;
    const blockedByDelist = Boolean(delistStamp && latestPerRegStamp && isStampNewer(delistStamp, latestPerRegStamp));
    const cellPriceStamp = (hasCell && prevCell && (prevCell.st === 1 || prevCell.st === "live") && prevCell._priceStamp !== undefined)
      ? prevCell._priceStamp
      : compareStamp;
    const hasNewerPerReg = Boolean(
      !blockedByDelist
      && latestPerRegStamp
      && (
        hasCell
          ? (
            (pStamp && (!cellPriceStamp || isStampNewer(pStamp, cellPriceStamp) || (prevCell?.pk === "unknown" && !isStampNewer(cellPriceStamp, pStamp))))
            || (stStamp && isStampNewer(stStamp, compareStamp))
          )
          : true
      )
    );
    const globDelistApplies = Boolean(
      globSt === 2
      && globStStamp
      && isStampNewer(globStStamp, compareStamp)
      && !isStampNewer(latestPerRegStamp, globStStamp)
    );
    if (globDelistApplies) {
      regs[rk] = {
        ...(prevCell || {}),
        st: 2,
        pk: "none",
        free: false,
        f: null,
        o: null,
        d: 0,
        e: 0,
        fmt: "",
        cny: null,
        subId: null,
        subName: null,
        _priceStamp: null,
      };
      regStamps[rk] = globStStamp;
      delete failStamps[rk];
      if (isStampNewer(globStStamp, topStamp)) topStamp = globStStamp;
    } else if (hasNewerPerReg) {
      const freshInf = getSteamRegionInfo(sLiveKey, rk);
      if (freshInf) {
        const rmMeta = REGION_META[rk];
        const extraRaw = !isCore ? LIVE_EXTRA_REGIONS.get(`${sLiveKey}:${rk}`) : null;
        const extraObj = (extraRaw && typeof extraRaw === "object" && !Array.isArray(extraRaw)) ? extraRaw : null;
        const hasExSubId = Boolean(extraObj && Object.prototype.hasOwnProperty.call(extraObj, "subId"));
        const hasExSubName = Boolean(extraObj && Object.prototype.hasOwnProperty.call(extraObj, "subName"));
        const prevSubStamp = prevCell?._subStamp !== undefined ? prevCell._subStamp : (prevCell?.subId != null ? cellStamp : null);
        const nextSubMeta = {
          subId: hasExSubId ? extraObj.subId : (prevCell?.subId ?? null),
          subName: hasExSubName ? extraObj.subName : (hasExSubId ? null : (prevCell?.subName ?? null)),
          _subStamp: hasExSubId ? stStamp : prevSubStamp,
        };
        let appliedCell = false;
        if (freshInf.status === "live") {
          const curC = freshInf.curCode || rmMeta?.cur || prevCell?.cur || "USD";
          if (freshInf.priceKind === "free") {
            regs[rk] = { ...(prevCell || {}), st: 1, pk: "free", free: true, f: 0, o: null, d: 0, e: 0, cur: curC, fmt: "免费", cny: 0, ...nextSubMeta, _priceStamp: pStamp || null };
            appliedCell = true;
          } else if ((freshInf.priceKind === "sale" || freshInf.priceKind === "regular") && freshInf.finalVal != null) {
            const isWhole = freshInf.whole != null ? freshInf.whole : Boolean(rmMeta?.whole);
            const mainAmt = isWhole ? freshInf.finalVal : freshInf.finalVal / 100;
            const cnyV = rk === "cn"
              ? Number(mainAmt.toFixed(2))
              : (extraObj?.cny != null && extraObj.f === freshInf.finalVal
                ? Number(extraObj.cny)
                : Number((mainAmt * (APPROX_CNY_BY_CUR[curC] ?? 7.24)).toFixed(2)));
            const fmtStr = (extraObj?.fmt && extraObj.f === freshInf.finalVal)
              ? extraObj.fmt
              : fmtRegPrice(rk, freshInf.finalVal);
            regs[rk] = {
              ...(prevCell || {}),
              st: 1,
              pk: freshInf.discPct > 0 ? "sale" : "regular",
              free: false,
              f: freshInf.finalVal,
              o: freshInf.origVal || null,
              d: freshInf.discPct || 0,
              e: freshInf.endTs || 0,
              cur: curC,
              fmt: fmtStr,
              cny: cnyV,
              ...nextSubMeta,
              _priceStamp: pStamp || null,
            };
            appliedCell = true;
          } else if (freshInf.priceKind === "noprice") {
            regs[rk] = { ...(prevCell || {}), st: 1, pk: "noprice", free: false, f: null, o: null, d: 0, e: 0, cur: curC, fmt: "", cny: null, ...nextSubMeta, _priceStamp: pStamp || null };
            appliedCell = true;
          } else if (freshInf.priceKind === "unknown" && hasCell) {
            const unknownPFloor = rawLivePFloor || prevCell?._priceStamp || cellStamp || null;
            regs[rk] = { ...(prevCell || {}), st: 1, pk: "unknown", free: false, f: null, o: null, d: 0, e: 0, cur: curC, fmt: "", cny: null, ...nextSubMeta, _priceStamp: unknownPFloor };
            appliedCell = true;
          }
        } else if (freshInf.status === "locked" || freshInf.status === "delisted" || freshInf.status === "upcoming") {
          const stCodeMap = { locked: 0, delisted: 2, upcoming: 3 };
          regs[rk] = { ...(prevCell || {}), st: stCodeMap[freshInf.status], pk: "none", free: false, f: null, o: null, d: 0, e: 0, fmt: "", cny: null, subId: null, subName: null, _priceStamp: rawLivePFloor || latestPerRegStamp || null, _subStamp: latestPerRegStamp || null };
          appliedCell = true;
        }
        if (appliedCell && latestPerRegStamp) {
          const nextRegSt = (hasCell && cellStamp && isStampNewer(cellStamp, latestPerRegStamp))
            ? cellStamp
            : latestPerRegStamp;
          regStamps[rk] = nextRegSt;
          delete failStamps[rk];
          if (isStampNewer(nextRegSt, topStamp)) topStamp = nextRegSt;
        }
      }
    }
  }
  if (globLiveActive) {
    const hasAnyLiveCell = Object.entries(regs).some(([k, c]) => STEAM_NATIVE_REGS.has(k) && c && (c.st === 1 || c.st === "live"));
    if (!hasAnyLiveCell) {
      const activeRefStamp = (globStStamp && isStampNewer(globStStamp, baseAllRegStamp))
        ? globStStamp
        : baseAllRegStamp;
      for (const rk of STEAM_NATIVE_REGS) {
        const c = regs[rk];
        const rkStamp = regStamps[rk] || baseAllRegStamp;
        if (
          c
          && (c.st === 0 || c.st === 2 || c.st === "locked" || c.st === "delisted")
          && isStampNewer(activeRefStamp, rkStamp)
        ) {
          regs[rk] = { st: -1 };
          delete regStamps[rk];
          failStamps[rk] = rkStamp;
          if (rkStamp && (!knownFloorStamps[rk] || isStampNewer(rkStamp, knownFloorStamps[rk]))) {
            knownFloorStamps[rk] = rkStamp;
          }
          if (!REGION_KEYS.includes(rk)) {
            const exSt = LIVE_FIELD_STAMPS.get(`${sLiveKey}:ext:${rk}`);
            if (!isStampNewer(exSt, activeRefStamp)) {
              LIVE_EXTRA_REGIONS.delete(`${sLiveKey}:${rk}`);
            }
          } else {
            const cSt = LIVE_FIELD_STAMPS.get(`${sLiveKey}:st2:${rk}`);
            if (!isStampNewer(cSt, activeRefStamp)) {
              const liveArr = LIVE?.steam?.[sLiveKey];
              const okBit = rk === "cn" ? 1 : rk === "hk" ? 2 : rk === "jp" ? 4 : 8;
              const pIdx = REGION_META[rk]?.idx;
              if (Array.isArray(liveArr) && liveArr.length >= 8) {
                const curKb = liveArr.length >= 9 ? (liveArr[8] ?? 15) : 15;
                const nextKb = curKb & ~okBit;
                if (pIdx >= 4 && pIdx <= 7) liveArr[pIdx] = 0;
                if (liveArr.length >= 9) liveArr[8] = nextKb;
                else if (nextKb !== 15) liveArr.push(nextKb);
              }
              if (rkStamp) {
                shouldApplyLiveField(`${sLiveKey}:st2:${rk}`, rkStamp);
                shouldApplyLiveField(`${sLiveKey}:p:${rk}`, rkStamp);
              }
            }
          }
        }
      }
    }
  }
  return recomputeSteamAllRegData(rawData, regs, regStamps, topStamp, {
    preserveCachedAt: Boolean(opts?.preserveCachedAt),
    hintNotDelisted: globLiveActive,
    baseAllRegStamp,
    failStamps,
    knownFloorStamps,
  });
}

function syncLiveOverlayIntoAllRegCache(sLiveKey) {
  if (!sLiveKey) return;
  const cacheKey = sLiveKey.startsWith("b:") ? `bundle:${sLiveKey.slice(2)}` : `app:${sLiveKey}`;
  const cached = ALL_REGIONS_CACHE.get(cacheKey);
  if (!cached || !cached.ok || !cached.regions) return;
  if (Date.now() - (cached._cachedAt || 0) > 300000) return;
  const updated = overlayLiveOntoSteamAllRegData(sLiveKey, cached, null, null, { preserveCachedAt: true });
  if (updated) ALL_REGIONS_CACHE.set(cacheKey, updated);
}

async function loadAllRegionsIntoFold(foldEl, forceRefresh = false) {
  if (!foldEl) return;
  const foldStore = foldEl.dataset.allregStore || "steam";
  const msid = foldEl.dataset.allregMsid || "";
  const appid = foldEl.dataset.allregAppid || "";
  const bundleid = foldEl.dataset.allregBundleid || "";
  const bodyEl = $(".all-regions-body", foldEl);
  const inlineStatEl = $(".all-reg-inline-stat", foldEl);
  if (!bodyEl || (!appid && !bundleid && !msid)) return;
  const strictNs = foldEl.dataset.strictNsuids === "1";
  const spFallback = !strictNs && msid && foldStore === "nintendo_eshop" ? MULTISTORE_PRICES?.switch?.[msid] : null;
  const effHk = foldEl.dataset.nsuidHk || (spFallback?.[10] ? String(spFallback[10]) : "");
  const effJp = foldEl.dataset.nsuidJp || (spFallback?.[11] ? String(spFallback[11]) : "");
  const effUs = foldEl.dataset.nsuidUs || (spFallback?.[12] ? String(spFallback[12]) : "");
  const effEu = foldEl.dataset.nsuidEu || (spFallback?.[13] ? String(spFallback[13]) : "");
  const effKr = foldEl.dataset.nsuidKr || (spFallback?.[14] ? String(spFallback[14]) : "");
  const cacheKey = buildAllRegCacheKey({
    store: foldStore,
    msid,
    appid,
    bundleid,
    nsuidHk: effHk,
    nsuidJp: effJp,
    nsuidUs: effUs,
    nsuidEu: effEu,
    nsuidKr: effKr,
    strictNsuids: strictNs,
  });
  foldEl.dataset.allregKey = cacheKey;
  const isSteamFold = foldStore === "steam" && !msid;
  const nowCheckMs = Date.now();
  if (!forceRefresh && foldEl.dataset.inflightKey === cacheKey) {
    if (isSteamFold) {
      const sLiveKeyCheck = bundleid ? `b:${bundleid}` : String(appid);
      const cEnt = ALL_REGIONS_CACHE.get(cacheKey);
      const topExpired = !cEnt || (nowCheckMs - (cEnt._cachedAt || 0) > LIVE_QUOTE_TTL_MS);
      const anyRegExpired = !topExpired && Object.values(cEnt._regStamps || {}).some(st => isRegStampWallExpired(st, nowCheckMs));
      const { anyPriceExpired } = !topExpired ? hasExpiredOrUnknownSteamPriceInCache(cEnt, sLiveKeyCheck, nowCheckMs) : { anyPriceExpired: false };
      if (topExpired) {
        ALL_REGIONS_CACHE.delete(cacheKey);
        delete foldEl._steamAllRegSnap;
        if (inlineStatEl) inlineStatEl.textContent = "正在查询各地区价格… ▾";
        bodyEl.innerHTML = `<div style="color:#64748b;font-size:0.8rem">正在查询各地区价格…</div>`;
      } else if (anyRegExpired || anyPriceExpired) {
        syncLiveOverlayIntoAllRegCache(sLiveKeyCheck);
      }
      syncVisibleSteamPricePanels(sLiveKeyCheck, true);
      updateRegionUI();
    } else if (msid) {
      evictExpiredMultiStoreCache(foldStore, msid, nowCheckMs);
      const msSnap = foldEl._msAllRegSnap;
      const cEnt = ALL_REGIONS_CACHE.get(cacheKey);
      const msAge = nowCheckMs - (msSnap?._cachedAt || cEnt?._cachedAt || 0);
      if (msAge > LIVE_QUOTE_TTL_MS) {
        ALL_REGIONS_CACHE.delete(cacheKey);
        delete foldEl._msAllRegSnap;
        if (inlineStatEl) inlineStatEl.textContent = "正在查询各地区价格… ▾";
        bodyEl.innerHTML = `<div style="color:#64748b;font-size:0.8rem">正在查询各地区价格…</div>`;
      }
      syncVisibleMultiStorePricePanels(foldStore, msid);
      updateRegionUI();
    }
    return;
  }
  const backfillOpts = foldStore === "nintendo_eshop"
    ? { strictNs, effHk, effJp, effUs }
    : null;
  let hadExpiredEviction = false;
  if (foldEl.dataset.loaded === "1" && !forceRefresh) {
    if (isSteamFold) {
      const sLiveKeyCheck = bundleid ? `b:${bundleid}` : String(appid);
      const cEnt = ALL_REGIONS_CACHE.get(cacheKey);
      const topExpired = !cEnt || (nowCheckMs - (cEnt._cachedAt || 0) > LIVE_QUOTE_TTL_MS);
      const anyRegExpired = !topExpired && Object.values(cEnt._regStamps || {}).some(st => isRegStampWallExpired(st, nowCheckMs));
      const { anyPriceExpired, anyUnknownLive } = !topExpired
        ? hasExpiredOrUnknownSteamPriceInCache(cEnt, sLiveKeyCheck, nowCheckMs)
        : { anyPriceExpired: false, anyUnknownLive: false };
      if (!topExpired && !anyRegExpired && !anyPriceExpired && !anyUnknownLive) {
        syncVisibleSteamPricePanels(sLiveKeyCheck, true);
        return;
      }
      if (topExpired) {
        hadExpiredEviction = true;
        ALL_REGIONS_CACHE.delete(cacheKey);
        delete foldEl._steamAllRegSnap;
        bodyEl.innerHTML = `<div style="color:#64748b;font-size:0.8rem">正在查询各地区价格…</div>`;
      } else {
        if (anyRegExpired || anyPriceExpired) hadExpiredEviction = true;
        syncLiveOverlayIntoAllRegCache(sLiveKeyCheck);
      }
      syncVisibleSteamPricePanels(sLiveKeyCheck, true);
      updateRegionUI();
    } else {
      if (msid) evictExpiredMultiStoreCache(foldStore, msid, nowCheckMs);
      const msSnap = foldEl._msAllRegSnap;
      const cEnt = ALL_REGIONS_CACHE.get(cacheKey);
      const effEnt = (cEnt && nowCheckMs - (cEnt._cachedAt || 0) <= LIVE_QUOTE_TTL_MS) ? cEnt : null;
      const msAge = nowCheckMs - (effEnt?._cachedAt || msSnap?._cachedAt || 0);
      const anyMsRegExpired = Boolean(effEnt && Object.values(effEnt._regStamps || {}).some(st => isRegStampWallExpired(st, nowCheckMs)));
      const msFresh = Boolean(msSnap && msSnap.cacheKey === cacheKey && msAge <= LIVE_QUOTE_TTL_MS && !anyMsRegExpired);
      if (msFresh) {
        const freshSrc = effEnt || msSnap.data;
        renderAllRegionsFoldDom(foldEl, foldStore, freshSrc, { ...(freshSrc?.regions || msSnap.regs) }, "", null);
        if (msid) {
          syncVisibleMultiStorePricePanels(foldStore, msid, false);
          updateRegionUI();
        }
        return;
      }
      if (msAge > LIVE_QUOTE_TTL_MS) {
        hadExpiredEviction = true;
        ALL_REGIONS_CACHE.delete(cacheKey);
        delete foldEl._msAllRegSnap;
        bodyEl.innerHTML = `<div style="color:#64748b;font-size:0.8rem">正在查询各地区价格…</div>`;
      } else if (effEnt && msid) {
        if (anyMsRegExpired) hadExpiredEviction = true;
        const overlaid = overlayLiveMsOntoNonSteamAllRegData(foldStore, msid, effEnt, backfillOpts, nowCheckMs);
        if (overlaid) ALL_REGIONS_CACHE.set(cacheKey, overlaid);
      }
      if (msid) {
        syncVisibleMultiStorePricePanels(foldStore, msid);
        updateRegionUI();
      }
    }
  }
  const reqSeq = ++ALLREG_REQ_SEQ;
  foldEl.dataset.reqSeq = String(reqSeq);
  foldEl.dataset.inflightKey = cacheKey;
  if (forceRefresh) {
    if (isSteamFold) {
      const sLiveKeyForce = bundleid ? `b:${bundleid}` : String(appid);
      const cEntF = ALL_REGIONS_CACHE.get(cacheKey);
      const topExpF = !cEntF || (nowCheckMs - (cEntF._cachedAt || 0) > LIVE_QUOTE_TTL_MS);
      const anyRegExpF = !topExpF && Object.values(cEntF._regStamps || {}).some(st => isRegStampWallExpired(st, nowCheckMs));
      const { anyPriceExpired: anyPExpF } = !topExpF
        ? hasExpiredOrUnknownSteamPriceInCache(cEntF, sLiveKeyForce, nowCheckMs)
        : { anyPriceExpired: false };
      if (topExpF) {
        ALL_REGIONS_CACHE.delete(cacheKey);
        delete foldEl._steamAllRegSnap;
        bodyEl.innerHTML = `<div style="color:#64748b;font-size:0.8rem">正在查询各地区价格…</div>`;
      } else if (anyRegExpF || anyPExpF) {
        syncLiveOverlayIntoAllRegCache(sLiveKeyForce);
      }
      delete foldEl._steamAllRegSnap;
      syncVisibleSteamPricePanels(sLiveKeyForce, true);
      updateRegionUI();
    } else if (msid) {
      evictExpiredMultiStoreCache(foldStore, msid, nowCheckMs);
      const cEntF = ALL_REGIONS_CACHE.get(cacheKey);
      const msSnapF = foldEl._msAllRegSnap;
      const msAgeF = nowCheckMs - (cEntF?._cachedAt || msSnapF?._cachedAt || 0);
      const topExpMs = !cEntF || msAgeF > LIVE_QUOTE_TTL_MS;
      const anyMsRegExpF = !topExpMs && Object.values(cEntF._regStamps || {}).some(st => isRegStampWallExpired(st, nowCheckMs));
      if (topExpMs) {
        ALL_REGIONS_CACHE.delete(cacheKey);
        delete foldEl._msAllRegSnap;
        bodyEl.innerHTML = `<div style="color:#64748b;font-size:0.8rem">正在查询各地区价格…</div>`;
      } else if (anyMsRegExpF) {
        const overlaidF = overlayLiveMsOntoNonSteamAllRegData(foldStore, msid, cEntF, backfillOpts, nowCheckMs);
        if (overlaidF) ALL_REGIONS_CACHE.set(cacheKey, overlaidF);
      }
      delete foldEl._msAllRegSnap;
      syncVisibleMultiStorePricePanels(foldStore, msid);
      updateRegionUI();
    } else {
      delete foldEl._steamAllRegSnap;
      delete foldEl._msAllRegSnap;
    }
  }
  foldEl.dataset.loaded = "1";
  let cachedEntry = ALL_REGIONS_CACHE.get(cacheKey);
  if (cachedEntry && nowCheckMs - (cachedEntry._cachedAt || 0) > LIVE_QUOTE_TTL_MS) {
    hadExpiredEviction = true;
    ALL_REGIONS_CACHE.delete(cacheKey);
    cachedEntry = null;
  }
  const sLiveKeyPre = isSteamFold ? (bundleid ? `b:${bundleid}` : String(appid)) : "";
  const prePriceStatus = (isSteamFold && cachedEntry)
    ? hasExpiredOrUnknownSteamPriceInCache(cachedEntry, sLiveKeyPre, nowCheckMs)
    : { anyPriceExpired: false, anyUnknownLive: false };
  const preMsRegExpired = Boolean(!isSteamFold && cachedEntry && Object.values(cachedEntry._regStamps || {}).some(st => isRegStampWallExpired(st, nowCheckMs)));
  const hasCompleteCached = Boolean(
    !forceRefresh
    && cachedEntry
    && cachedEntry.ok
    && !prePriceStatus.anyPriceExpired
    && !prePriceStatus.anyUnknownLive
    && !preMsRegExpired
    && cachedEntry.allOk !== false
    && (cachedEntry.allOk || ((cachedEntry.totalRegions ?? 0) > 0 && (cachedEntry.okCount ?? 0) >= cachedEntry.totalRegions))
  );
  if (inlineStatEl && !hasCompleteCached) {
    delete foldEl._steamAllRegSnap;
    delete foldEl._msAllRegSnap;
    inlineStatEl.textContent = "正在查询各地区价格… ▾";
  }
  try {
    const nowMs = Date.now();
    const reqMutSeq = ++EDGE_MUT_SEQ;
    let data = hasCompleteCached ? cachedEntry : null;
    let fetchedFresh = false;
    if (!data) {
      let baseQs = "";
      if (msid && foldStore === "nintendo_eshop") {
        const qp = new URLSearchParams({ store: "nintendo_eshop" });
        if (/^0[14]00[0-9a-f]{12}$/i.test(msid)) qp.set("tid", msid.toLowerCase());
        else qp.set("nsuid", msid);
        if (effHk) qp.set("hk", effHk);
        if (effJp) qp.set("jp", effJp);
        if (effUs) qp.set("us", effUs);
        if (effEu) qp.set("eu", effEu);
        if (effKr) qp.set("kr", effKr);
        baseQs = qp.toString();
      } else if (msid && foldStore === "gog") {
        baseQs = new URLSearchParams({ store: "gog", gog_id: msid }).toString();
      } else {
        baseQs = appid ? `appid=${encodeURIComponent(appid)}` : `bundleid=${encodeURIComponent(bundleid)}`;
      }
      const fetchAllRegOnce = async (useNoCache) => {
        const qsStr = useNoCache ? `${baseQs}&nocache=1` : baseQs;
        const r = await fetch(`${EDGE_API}/v1/all-regions?${qsStr}`, { signal: AbortSignal.timeout(28000) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      };
      let usedNoCache = Boolean(forceRefresh || hadExpiredEviction);
      data = await fetchAllRegOnce(usedNoCache);
      let rawHasTs = data?.ts !== undefined || data?.synced_ts !== undefined;
      let rawTsVal = data?.ts ?? data?.synced_ts;
      let rawSrvTsNum = Number(rawTsVal || 0);
      let rawSrvTs = Number.isFinite(rawSrvTsNum) && rawSrvTsNum > 0 ? rawSrvTsNum : 0;
      let rawWallMs = effectiveEdgeWallMs(rawTsVal, Date.now());
      if (!usedNoCache && rawHasTs && (Date.now() - rawWallMs) > LIVE_QUOTE_TTL_MS) {
        usedNoCache = true;
        data = await fetchAllRegOnce(true);
        rawHasTs = data?.ts !== undefined || data?.synced_ts !== undefined;
        rawTsVal = data?.ts ?? data?.synced_ts;
        rawSrvTsNum = Number(rawTsVal || 0);
        rawSrvTs = Number.isFinite(rawSrvTsNum) && rawSrvTsNum > 0 ? rawSrvTsNum : 0;
        rawWallMs = effectiveEdgeWallMs(rawTsVal, Date.now());
      }
      data = sanitizeRawNonSteamAllRegPayload(foldStore, data);
      if (
        !data
        || typeof data !== "object"
        || (data.ok === false && (!data.regions || Object.keys(data.regions).length === 0))
        || (isSteamFold && data.ok === false && (data.okCount ?? 0) === 0)
      ) {
        throw new Error(data?.error || "all-regions invalid or ok:false");
      }
      fetchedFresh = true;
      data._serverTs = rawSrvTs;
      data._cachedAt = rawWallMs;
      data._reqMutSeq = reqMutSeq;
    }
    const snapTs = data?._cachedAt || nowMs;
    const serverTs = Number(data?._serverTs ?? data?.ts ?? data?.synced_ts ?? 0);
    const allRegStamp = { ts: serverTs, seq: data?._reqMutSeq || reqMutSeq, wallMs: snapTs };
    const regs = data?.regions ? { ...data.regions } : {};
    if (isSteamFold && !STATIC_LIVE_PROMISE && !(LIVE?.steam && Object.keys(LIVE.steam).length)) {
      await ensureStaticLiveLoaded();
    } else if (
      !isSteamFold
      && msid
      && !MS_PRICES_PROMISE
      && (
        (foldStore === "nintendo_eshop" && !Object.keys(MULTISTORE_PRICES?.switch || {}).length)
        || (foldStore === "gog" && !Object.keys(MULTISTORE_PRICES?.gog || {}).length)
      )
    ) {
      await ensureMultistorePricesLoaded();
    }
    if (!isSteamFold && data && typeof data === "object") {
      if (msid && (data.globalStatus === "retail_only" || data.globalStatus === "noprice_or_retail")) {
        LIVE_MS_RETAIL_SET.add(`${foldStore}:${msid}`);
      }
    }
    if (isSteamFold) {
      const sLiveKey = bundleid ? `b:${bundleid}` : String(appid);
      ensureLiveContainer();
      const prevActSig = fetchedFresh ? offerInfoSig(getSteamRegionInfo(sLiveKey, activeRegion)) : "";
      let effData = data;
      if (fetchedFresh) {
        const rawIsCompletePre = Boolean(data?.allOk || ((data?.totalRegions ?? 0) > 0 && (data?.okCount ?? 0) >= data.totalRegions));
        if (data?.globalStatus === "delisted" && rawIsCompletePre) {
          const prevDel = LIVE_DELIST_STAMP.get(sLiveKey);
          if (!prevDel || isStampNewer(allRegStamp, prevDel)) {
            LIVE_DELIST_STAMP.set(sLiveKey, { ...allRegStamp, wallMs: Date.now() });
          }
          const effDel = LIVE_DELIST_STAMP.get(sLiveKey);
          const curGlobPre = LIVE_GLOBAL_ST.get(sLiveKey);
          const curGlobStampPre = LIVE_FIELD_STAMPS.get(`${sLiveKey}:st`);
          const newerPartialRelist = Boolean(
            curGlobPre === 4
            && curGlobStampPre
            && isStampNewer(curGlobStampPre, effDel)
          );
          for (const rk of STEAM_NATIVE_REGS) {
            if (REGION_KEYS.includes(rk)) continue;
            const exSt = LIVE_FIELD_STAMPS.get(`${sLiveKey}:ext:${rk}`);
            if (!isStampNewer(exSt, effDel)) {
              if (newerPartialRelist) {
                LIVE_EXTRA_REGIONS.delete(`${sLiveKey}:${rk}`);
              } else {
                LIVE_EXTRA_REGIONS.set(`${sLiveKey}:${rk}`, { st: 2 });
              }
              shouldApplyLiveField(`${sLiveKey}:ext:${rk}`, effDel);
            }
          }
        }
        const prevCached = ALL_REGIONS_CACHE.get(cacheKey);
        const validPrev = (prevCached && Date.now() - (prevCached._cachedAt || 0) <= 300000) ? prevCached : null;
        effData = mergeSteamAllRegSnapshots(validPrev, data, allRegStamp, sLiveKey) || data;
        if (effData && effData.ok) {
          ALL_REGIONS_CACHE.set(cacheKey, effData);
        }
        if (effData?.regions) {
          const nowClearMs = Date.now();
          const liveArr = LIVE?.steam?.[sLiveKey];
          for (const rk of STEAM_NATIVE_REGS) {
            if (effData.regions[rk]?.st !== -1) continue;
            if (REGION_KEYS.includes(rk)) {
              const pSt = LIVE_FIELD_STAMPS.get(`${sLiveKey}:p:${rk}`);
              if (!pSt || (isRegStampWallExpired(pSt, nowClearMs) && !isStampNewer(pSt, allRegStamp))) {
                const pIdx = REGION_META[rk]?.idx;
                if (Array.isArray(liveArr) && pIdx >= 4 && pIdx <= 7) liveArr[pIdx] = 0;
              }
              const st2St = LIVE_FIELD_STAMPS.get(`${sLiveKey}:st2:${rk}`);
              if (!st2St || (isRegStampWallExpired(st2St, nowClearMs) && !isStampNewer(st2St, allRegStamp))) {
                const okBit = rk === "cn" ? 1 : rk === "hk" ? 2 : rk === "jp" ? 4 : 8;
                if (Array.isArray(liveArr) && liveArr.length >= 8) {
                  const curKb = liveArr.length >= 9 ? (liveArr[8] ?? 15) : 15;
                  const nextKb = curKb & ~okBit;
                  if (liveArr.length >= 9) liveArr[8] = nextKb;
                  else if (nextKb !== 15) liveArr.push(nextKb);
                }
              }
            } else {
              const extSt = LIVE_FIELD_STAMPS.get(`${sLiveKey}:ext:${rk}`);
              if (!extSt || (isRegStampWallExpired(extSt, nowClearMs) && !isStampNewer(extSt, allRegStamp))) {
                LIVE_EXTRA_REGIONS.delete(`${sLiveKey}:${rk}`);
              }
            }
          }
        }
      }
      let effRegs = effData?.regions ? { ...effData.regions } : { ...regs };
      let effStamp = { ts: effData?._serverTs || serverTs, seq: effData?._reqMutSeq || allRegStamp.seq, wallMs: effData?._cachedAt || snapTs };
      if (fetchedFresh) {
        const toCompactP = rv => {
          if (!rv || rv.st !== 1) return 0;
          if (rv.pk === "free") return 1;
          if (rv.pk === "sale" || rv.pk === "regular") return rv.d > 0 ? [rv.f, rv.o || 0, rv.d, rv.e || 0] : [rv.f];
          return 2;
        };
        const rawIsComplete = Boolean(data?.allOk || ((data?.totalRegions ?? 0) > 0 && (data?.okCount ?? 0) >= data.totalRegions));
        const anyRegLive = (data.liveCount ?? 0) > 0 || (!rawIsComplete && (effData?.liveCount ?? 0) > 0);
        const normCoreSt = (stVal, hasOtherLive) => (stVal === 2 && hasOtherLive ? 0 : stVal);
        let rok = 0;
        let m8 = 0;
        const pMap = {};
        const pxMap = {};
        for (const [rk, okBit, shift] of [["cn", 1, 0], ["hk", 2, 2], ["jp", 4, 4], ["us", 8, 6]]) {
          const rv = regs[rk];
          if (rv && rv.st !== -1) {
            rok |= okBit;
            m8 |= ((normCoreSt(rv.st, anyRegLive) & 3) << shift);
            pMap[rk] = toCompactP(rv);
          }
        }
        for (const [rk, rv] of Object.entries(regs)) {
          if (!rv || rv.st === -1) continue;
          if (!REGION_KEYS.includes(rk) && REGION_META[rk]) {
            pxMap[rk] = { ...rv, _ts: snapTs };
          }
        }
        if (rok > 0 || Object.keys(pxMap).length > 0) {
          const synthRec = {};
          if (rok > 0) {
            synthRec.rok = rok;
            synthRec.m8 = m8;
            synthRec.p = pMap;
          }
          if (Object.keys(pxMap).length > 0) {
            synthRec.px = pxMap;
          }
          if (data.globalStatus === "live") synthRec.st = 1;
          else if (data.globalStatus === "delisted" && rok === 15 && rawIsComplete) synthRec.st = 2;
          else if (data.globalStatus === "upcoming") synthRec.st = 3;
          mergeEdgeItemIntoLive(sLiveKey, synthRec, allRegStamp);
        }
        const preOverlayBase = ALL_REGIONS_CACHE.get(cacheKey) || effData;
        if (preOverlayBase && preOverlayBase.regions) {
          const postOverlay = overlayLiveOntoSteamAllRegData(sLiveKey, preOverlayBase, preOverlayBase.regions, allRegStamp, { preserveCachedAt: true });
          if (postOverlay && postOverlay.regions) {
            effData = postOverlay;
            effRegs = { ...postOverlay.regions };
            effStamp = { ts: postOverlay._serverTs || effStamp.ts, seq: postOverlay._reqMutSeq || effStamp.seq, wallMs: postOverlay._cachedAt || effStamp.wallMs || snapTs };
            if (postOverlay.ok) {
              ALL_REGIONS_CACHE.set(cacheKey, postOverlay);
            }
          }
        }
        const nextActSig = offerInfoSig(getSteamRegionInfo(sLiveKey, activeRegion));
        if (nextActSig !== prevActSig) {
          updateRegionUI();
        }
        syncVisibleSteamPricePanels(sLiveKey, true, { data: effData, regs: { ...effRegs }, stamp: effStamp });
        if (nextActSig !== prevActSig && !$("#view-work")?.hidden) {
          const wEl = $("#work-detail-container");
          const activeW = wEl?.dataset?.renderedWorkId ? WORK_BY_ID.get(wEl.dataset.renderedWorkId) : null;
          if (activeW && !sLiveKey.startsWith("b:") && (activeW.stAll ?? []).some(s => String(Number(s[0])) === sLiveKey)) {
            SUPPRESS_BG_LIVE_SEQ = ROUTE_SEQ + 1;
            void route(true);
          }
        }
      }
      if (foldEl.dataset.reqSeq !== String(reqSeq) || !foldEl.isConnected) return;
      const parentPanel = foldEl.closest(".panel-box");
      const gridEl = parentPanel ? $(".reg-price-grid", parentPanel) : null;
      if (gridEl && gridEl.dataset.aid === sLiveKey) {
        gridEl.innerHTML = renderFourRegionCardsInnerHtml(gridEl.dataset.aid, Number(gridEl.dataset.baseSt || 1));
      }
      foldEl._steamAllRegSnap = { data: effData, regs: { ...effRegs }, sLiveKey, stamp: effStamp, cacheKey };
      renderAllRegionsFoldDom(foldEl, "steam", effData, effRegs, sLiveKey, effStamp);
      return;
    } else if (msid) {
      const prevMsActSig = fetchedFresh ? offerInfoSig(getMultiStoreOfferInfo(foldStore, msid, activeRegion)) : "";
      const prevCachedMs = ALL_REGIONS_CACHE.get(cacheKey);
      const validPrevMs = (prevCachedMs && Date.now() - (prevCachedMs._cachedAt || 0) <= LIVE_QUOTE_TTL_MS) ? prevCachedMs : null;
      const mergedMsData = fetchedFresh
        ? (mergeNonSteamAllRegSnapshots(foldStore, msid, validPrevMs, data, allRegStamp, backfillOpts) || data)
        : (overlayLiveMsOntoNonSteamAllRegData(foldStore, msid, data, backfillOpts) || data);
      const effMsRegs = mergedMsData?.regions ? { ...mergedMsData.regions } : { ...regs };
      const effMsStamp = {
        ts: mergedMsData?._serverTs || serverTs,
        seq: mergedMsData?._reqMutSeq || allRegStamp.seq,
        wallMs: mergedMsData?._cachedAt || snapTs,
      };
      if (fetchedFresh) {
        const spCur = foldStore === "nintendo_eshop" ? MULTISTORE_PRICES?.switch?.[msid] : null;
        for (const [rk, rv] of Object.entries(regs)) {
          const msKey = `${foldStore}:${msid}:${rk}`;
          if (rv && rv.st !== -1 && !rv.isCatalogFallback) {
            const expStaticNs = switchNsuidForMarket(spCur, rk);
            if (expStaticNs && rv.nsuid && String(rv.nsuid) !== String(expStaticNs)) continue;
            if (shouldApplyMsField(msKey, allRegStamp)) {
              const normRv = normalizeMultiStorePriceObj(rv, rk, Math.floor(snapTs / 1000));
              LIVE_MS_CACHE.set(msKey, { ...normRv, _ts: snapTs, _wallMs: snapTs, _stamp: allRegStamp });
              LIVE_MS_FAILED.delete(msKey);
            }
          } else if (!rv || rv.st === -1) {
            if (!getFreshLiveMsRec(foldStore, msid, rk, snapTs)) {
              LIVE_MS_FAILED.set(msKey, allRegStamp);
            }
          }
        }
        if (foldStore === "nintendo_eshop") {
          const refTargets = new Set(["cn"]);
          if (!SWITCH_NATIVE_REGS.has(activeRegion)) refTargets.add(activeRegion);
          const swPfx = `nintendo_eshop:${msid}:`;
          for (const k of LIVE_MS_CACHE.keys()) {
            if (!k.startsWith(swPfx)) continue;
            const rkT = k.slice(swPfx.length);
            if (rkT && !SWITCH_NATIVE_REGS.has(rkT)) refTargets.add(rkT);
          }
          for (const k of LIVE_MS_STAMPS.keys()) {
            if (!k.startsWith(swPfx)) continue;
            const rkT = k.slice(swPfx.length);
            if (rkT && !SWITCH_NATIVE_REGS.has(rkT)) refTargets.add(rkT);
          }
          const refSlot = (effMsRegs.hk?.st === 1 && !effMsRegs.hk?.isCatalogFallback)
            ? ["hk", "港服"]
            : (effMsRegs.jp?.st === 1 && !effMsRegs.jp?.isCatalogFallback)
              ? ["jp", "日服"]
              : (effMsRegs.us?.st === 1 && !effMsRegs.us?.isCatalogFallback)
                ? ["us", "美服"]
                : null;
          if (refSlot) {
            const refReg = refSlot[0];
            const refOriginStamp = mergedMsData?._regStamps?.[refReg] || allRegStamp;
            const refWallMs = Number(refOriginStamp?.wallMs || snapTs);
            const effRefStamp = {
              ts: Number(refOriginStamp?.ts || 0),
              seq: Number(refOriginStamp?.seq || allRegStamp.seq),
              wallMs: refWallMs,
            };
            const normRef = normalizeMultiStorePriceObj(effMsRegs[refReg], refReg, Math.floor(Date.now() / 1000));
            for (const targetRk of refTargets) {
              const targetKey = `nintendo_eshop:${msid}:${targetRk}`;
              const prevT = LIVE_MS_CACHE.get(targetKey);
              if (prevT && prevT.isRefMarket && prevT.priceReg && prevT.priceReg !== refReg) {
                const prevRefCell = effMsRegs[prevT.priceReg];
                const prevRefStamp = mergedMsData?._regStamps?.[prevT.priceReg] || allRegStamp;
                if (prevRefCell && prevRefCell.st !== -1 && prevRefCell.st !== 1 && !isStampNewer(prevT._stamp, prevRefStamp)) {
                  LIVE_MS_CACHE.delete(targetKey);
                  LIVE_MS_STAMPS.delete(targetKey);
                }
              }
              if (shouldApplyMsField(targetKey, effRefStamp)) {
                LIVE_MS_CACHE.set(targetKey, {
                  ...normRef,
                  priceReg: refReg,
                  isRefMarket: true,
                  localSt: -1,
                  mktNote: refSlot[1],
                  _ts: refWallMs,
                  _wallMs: refWallMs,
                  _stamp: effRefStamp,
                });
                LIVE_MS_FAILED.delete(targetKey);
              }
            }
          } else {
            const refSlotsConfirmedNonLive = ["hk", "jp", "us"].every((rkR) => {
              const c = effMsRegs[rkR];
              return Boolean(c && c.st !== -1 && c.st !== 1 && !c.isCatalogFallback);
            });
            let nonLiveStamp = null;
            if (refSlotsConfirmedNonLive) {
              for (const rkR of ["hk", "jp", "us"]) {
                const s = mergedMsData?._regStamps?.[rkR];
                if (s && (!nonLiveStamp || isStampNewer(s, nonLiveStamp))) nonLiveStamp = s;
              }
              if (!nonLiveStamp) nonLiveStamp = allRegStamp;
            }
            for (const targetRk of refTargets) {
              const targetKey = `nintendo_eshop:${msid}:${targetRk}`;
              if (refSlotsConfirmedNonLive && shouldApplyMsField(targetKey, nonLiveStamp)) {
                LIVE_MS_CACHE.delete(targetKey);
                if (mergedMsData?.allOk && mergedMsData?.globalStatus === "delisted") {
                  LIVE_MS_CACHE.set(targetKey, { st: 2, _ts: snapTs, _wallMs: snapTs, _stamp: nonLiveStamp });
                  LIVE_MS_FAILED.delete(targetKey);
                } else {
                  LIVE_MS_FAILED.set(targetKey, nonLiveStamp);
                }
              } else {
                const prevT = LIVE_MS_CACHE.get(targetKey);
                if (prevT && prevT.isRefMarket && prevT.priceReg) {
                  const prevRefCell = effMsRegs[prevT.priceReg];
                  const prevRefStamp = mergedMsData?._regStamps?.[prevT.priceReg] || allRegStamp;
                  if (prevRefCell && prevRefCell.st !== -1 && prevRefCell.st !== 1 && !isStampNewer(prevT._stamp, prevRefStamp)) {
                    LIVE_MS_CACHE.delete(targetKey);
                  }
                }
                if (!getFreshLiveMsRec("nintendo_eshop", msid, targetRk, snapTs)) {
                  LIVE_MS_FAILED.set(targetKey, allRegStamp);
                }
              }
            }
          }
        }
      }
      const postMsData = overlayLiveMsOntoNonSteamAllRegData(foldStore, msid, mergedMsData, backfillOpts) || mergedMsData;
      if (postMsData && (postMsData.ok || postMsData.globalStatus === "retail_only" || postMsData.globalStatus === "catalog_fallback")) {
        ALL_REGIONS_CACHE.set(cacheKey, postMsData);
      }
      data = postMsData;
      Object.assign(regs, postMsData?.regions || {});
      syncVisibleMultiStorePricePanels(foldStore, msid, false);
      const nextMsActSig = fetchedFresh ? offerInfoSig(getMultiStoreOfferInfo(foldStore, msid, activeRegion)) : prevMsActSig;
      if (fetchedFresh && nextMsActSig !== prevMsActSig) {
        updateRegionUI();
        if (!$("#view-work")?.hidden) {
          const wEl = $("#work-detail-container");
          const activeW = wEl?.dataset?.renderedWorkId ? WORK_BY_ID.get(wEl.dataset.renderedWorkId) : null;
          if (activeW && (activeW.msAll ?? []).some(m => m[0] === foldStore && String(m[1]) === String(msid))) {
            SUPPRESS_BG_LIVE_SEQ = ROUTE_SEQ + 1;
            void route(true);
          }
        }
      }
      if (foldEl.dataset.reqSeq !== String(reqSeq)) return;
    } else if (!isSteamFold && data && typeof data === "object") {
      data = recomputeNonSteamAllRegData(data, regs, { store: foldStore });
    }
    if (foldEl.dataset.reqSeq !== String(reqSeq) || !foldEl.isConnected) return;
    renderAllRegionsFoldDom(foldEl, foldStore, data, { ...(data?.regions || regs) }, "", null);
  } catch {
    if (foldEl.dataset.reqSeq !== String(reqSeq) || !foldEl.isConnected) return;
    const nowCatchMs = Date.now();
    const cachedFallback = ALL_REGIONS_CACHE.get(cacheKey);
    const validCachedFallback = (
      cachedFallback
      && (cachedFallback.ok || (cachedFallback.okCount ?? 0) > 0 || cachedFallback.globalStatus === "retail_only" || cachedFallback.globalStatus === "catalog_fallback")
      && nowCatchMs - (cachedFallback._cachedAt || 0) <= LIVE_QUOTE_TTL_MS
      && ((cachedFallback.okCount ?? 0) > 0 || cachedFallback.globalStatus === "retail_only" || cachedFallback.globalStatus === "catalog_fallback")
    )
      ? cachedFallback
      : null;
    if (isSteamFold) {
      const sLiveKey = bundleid ? `b:${bundleid}` : String(appid);
      const rawSnapFb = foldEl._steamAllRegSnap?.sLiveKey === sLiveKey ? foldEl._steamAllRegSnap : null;
      const snapFallback = (rawSnapFb?.data && nowCatchMs - (rawSnapFb.data._cachedAt || rawSnapFb.stamp?.wallMs || 0) <= LIVE_QUOTE_TTL_MS)
        ? rawSnapFb
        : null;
      const fbData = snapFallback?.data || validCachedFallback;
      if (fbData && fbData.regions) {
        const fbRegs = snapFallback?.regs ? { ...snapFallback.regs } : { ...fbData.regions };
        const fbStamp = snapFallback?.stamp || { ts: fbData._serverTs || 0, seq: fbData._reqMutSeq || 0, wallMs: fbData._cachedAt || 0 };
        foldEl.dataset.loaded = "1";
        foldEl._steamAllRegSnap = { data: fbData, regs: fbRegs, sLiveKey, stamp: fbStamp, cacheKey };
        renderAllRegionsFoldDom(foldEl, "steam", fbData, fbRegs, sLiveKey, fbStamp);
        syncVisibleSteamPricePanels(sLiveKey, true);
        updateRegionUI();
        return;
      }
      ALL_REGIONS_CACHE.delete(cacheKey);
      delete foldEl._steamAllRegSnap;
      if (!STATIC_LIVE_PROMISE && !(LIVE?.steam && Object.keys(LIVE.steam).length)) {
        await ensureStaticLiveLoaded().catch(() => {});
        if (foldEl.dataset.reqSeq !== String(reqSeq) || !foldEl.isConnected) return;
      }
      const failSteamMs = Date.now();
      const failSteamStamp = { ts: 0, seq: ++EDGE_MUT_SEQ, wallMs: failSteamMs };
      for (const rk of STEAM_NATIVE_REGS) {
        const pSt = REGION_KEYS.includes(rk)
          ? LIVE_FIELD_STAMPS.get(`${sLiveKey}:p:${rk}`)
          : LIVE_FIELD_STAMPS.get(`${sLiveKey}:ext:${rk}`);
        if (!pSt || isRegStampWallExpired(pSt, failSteamMs)) {
          LIVE_STEAM_FETCH_FAILED.set(`${sLiveKey}:${rk}`, failSteamStamp);
        }
      }
      syncLiveOverlayIntoAllRegCache(sLiveKey);
      syncVisibleSteamPricePanels(sLiveKey, true);
      updateRegionUI();
    } else {
      if (msid) evictExpiredMultiStoreCache(foldStore, msid, nowCatchMs);
      const rawMsSnapFb = foldEl._msAllRegSnap?.cacheKey === cacheKey ? foldEl._msAllRegSnap : null;
      const validMsSnapFb = (rawMsSnapFb?.data && nowCatchMs - (rawMsSnapFb._cachedAt || rawMsSnapFb.data._cachedAt || 0) <= LIVE_QUOTE_TTL_MS)
        ? rawMsSnapFb
        : null;
      const fbMsData = validCachedFallback || validMsSnapFb?.data || null;
      if (fbMsData && fbMsData.regions) {
        foldEl.dataset.loaded = "1";
        renderAllRegionsFoldDom(foldEl, foldStore, fbMsData, { ...fbMsData.regions }, "", null);
        if (msid) {
          syncVisibleMultiStorePricePanels(foldStore, msid, false);
          updateRegionUI();
        }
        return;
      }
      if (msid) {
        if (
          !MS_PRICES_PROMISE
          && (
            (foldStore === "nintendo_eshop" && !Object.keys(MULTISTORE_PRICES?.switch || {}).length)
            || (foldStore === "gog" && !Object.keys(MULTISTORE_PRICES?.gog || {}).length)
          )
        ) {
          await ensureMultistorePricesLoaded().catch(() => {});
          if (foldEl.dataset.reqSeq !== String(reqSeq) || !foldEl.isConnected) return;
        }
        const failCatchMs = Date.now();
        const failCatchStamp = { ts: 0, seq: ++EDGE_MUT_SEQ, wallMs: failCatchMs };
        const failRegs = foldStore === "nintendo_eshop"
          ? new Set([...SWITCH_NATIVE_REGS, "cn", activeRegion])
          : new Set([...GLOBAL_REGIONS_LIST.map(r => r.code), activeRegion]);
        for (const rk of failRegs) {
          if (!getFreshLiveMsRec(foldStore, msid, rk, failCatchMs)) {
            LIVE_MS_FAILED.set(`${foldStore}:${msid}:${rk}`, failCatchStamp);
          }
        }
        syncVisibleMultiStorePricePanels(foldStore, msid, false);
        updateRegionUI();
      }
    }
    foldEl.dataset.loaded = "0";
    if (inlineStatEl) inlineStatEl.textContent = "重新查询价格 ▾";
    bodyEl.innerHTML = `<div style="color:#b91c1c;font-size:0.8rem">暂时无法获取各地区价格，<button type="button" class="btn-retry-allreg badge badge-subtle" style="cursor:pointer">重新查询</button></div>`;
    $(".btn-retry-allreg", bodyEl)?.addEventListener("click", () => {
      void loadAllRegionsIntoFold(foldEl, true);
    });
  } finally {
    if (foldEl.dataset.reqSeq === String(reqSeq)) {
      delete foldEl.dataset.inflightKey;
    }
  }
}

function renderAllRegionsFoldDom(foldEl, foldStore, rawData, baseRegs, sLiveKey = "", allRegStamp = null) {
  const bodyEl = $(".all-regions-body", foldEl);
  const inlineStatEl = $(".all-reg-inline-stat", foldEl);
  if (!bodyEl) return;
  let data = rawData;
  const regs = { ...baseRegs };
  if (foldStore === "steam" && sLiveKey) {
    data = overlayLiveOntoSteamAllRegData(sLiveKey, data, regs, allRegStamp, { preserveCachedAt: true });
    Object.assign(regs, data.regions);
    const syncedStamp = { ts: data._serverTs || allRegStamp?.ts || 0, seq: data._reqMutSeq || allRegStamp?.seq || 0, wallMs: data._cachedAt || allRegStamp?.wallMs || 0 };
    const foldCacheKey = foldEl.dataset.allregKey || "";
    foldEl._steamAllRegSnap = { data, regs: { ...data.regions }, sLiveKey, stamp: syncedStamp, cacheKey: foldCacheKey };
    if (foldCacheKey && ALL_REGIONS_CACHE.has(foldCacheKey)) {
      const prevC = ALL_REGIONS_CACHE.get(foldCacheKey);
      if (prevC && Date.now() - (prevC._cachedAt || 0) <= LIVE_QUOTE_TTL_MS) {
        ALL_REGIONS_CACHE.set(foldCacheKey, { ...data, _cachedAt: prevC._cachedAt });
      } else {
        ALL_REGIONS_CACHE.delete(foldCacheKey);
      }
    }
  } else {
    const foldMsid = foldEl.dataset.allregMsid || "";
    const foldCacheKey = foldEl.dataset.allregKey || "";
    if (foldMsid) {
      data = overlayLiveMsOntoNonSteamAllRegData(foldStore, foldMsid, data, null, Date.now()) || data;
      Object.assign(regs, data.regions || {});
      if (foldCacheKey && ALL_REGIONS_CACHE.has(foldCacheKey)) {
        const prevC = ALL_REGIONS_CACHE.get(foldCacheKey);
        if (prevC && Date.now() - (prevC._cachedAt || 0) <= LIVE_QUOTE_TTL_MS) {
          ALL_REGIONS_CACHE.set(foldCacheKey, { ...data, _cachedAt: prevC._cachedAt });
        } else {
          ALL_REGIONS_CACHE.delete(foldCacheKey);
        }
      }
    }
    foldEl._msAllRegSnap = { foldStore, data, regs: { ...regs }, cacheKey: foldCacheKey, _cachedAt: data?._cachedAt || Date.now() };
  }
  const isRetailGlobal = data.globalStatus === "retail_only" || data.globalStatus === "noprice_or_retail";
  const isNopriceGlobal = data.globalStatus === "noprice";
  const isCatalogFallbackGlobal = data.globalStatus === "catalog_fallback";
  const regionPool = foldStore === "steam"
    ? GLOBAL_REGIONS_LIST.filter(rm => STEAM_NATIVE_REGS.has(rm.code))
    : GLOBAL_REGIONS_LIST.filter(rm => Object.prototype.hasOwnProperty.call(regs, rm.code));
  const totR = data.totalRegions || regionPool.length || STEAM_NATIVE_REGS.size;
  const okR = data.okCount ?? totR;
  const low = data.lowest;
  const hasUnknownLivePrice = regionPool.some(rm => {
    const rc = regs[rm.code];
    return rc && (rc.st === 1 || rc.st === "live") && (rc.pk === "unknown" || (!rc.free && rc.pk !== "free" && rc.pk !== "noprice" && !rc.fmt));
  });
  const hasCatalogFallbackPrice = regionPool.some(rm => Boolean(regs[rm.code]?.isCatalogFallback));
  const allPricesConfirmed = okR === totR && !hasUnknownLivePrice && !hasCatalogFallbackPrice && data.allOk !== false;
  const allCheckedLive = allPricesConfirmed && (data.liveCount ?? 0) === totR;
  const lowPrefix = allPricesConfirmed ? "最低付费价" : "已查地区最低价";
  const normSt = s => (s === 1 || s === "live" ? "live" : s === 3 || s === "upcoming" ? "upcoming" : s === 2 || s === "delisted" ? "delisted" : s === 0 || s === "locked" ? "locked" : "unknown");
  const upcomingPoolCount = regionPool.filter(rm => normSt((regs[rm.code] || { st: -1 }).st) === "upcoming").length;
  const allCheckedUpcoming = okR === totR && upcomingPoolCount === totR;
  const lockedNames = regionPool
    .filter(rm => normSt((regs[rm.code] || { st: -1 }).st) === "locked")
    .map(rm => rm.name);
  if (inlineStatEl) {
    if (isRetailGlobal) {
      inlineStatEl.innerHTML = `实体卡带或外设套装发行（无单独数字版标价） · 展开查看 ▾`;
    } else if (isNopriceGlobal) {
      inlineStatEl.innerHTML = `数字商店暂无单独售价 · 展开查看 ▾`;
    } else if (isCatalogFallbackGlobal) {
      const catLowInline = low ? ` · 目录参考最低：${esc(low.name)} ${esc(low.fmt)}（约 ¥${Number(low.cny).toFixed(1)}）` : "";
      inlineStatEl.innerHTML = `暂未查到实时价格${catLowInline} · 展开查看 ▾`;
    } else if (data.globalStatus === "delisted") {
      inlineStatEl.innerHTML = `各地区均已下架 · 展开查看 ▾`;
    } else if (data.globalStatus === "upcoming") {
      inlineStatEl.innerHTML = `${allCheckedUpcoming ? "各地区即将发售" : "部分地区即将发售"} · 展开查看 ▾`;
    } else if (data.globalStatus === "unknown") {
      inlineStatEl.innerHTML = `暂未查到在售价格 · 展开查看 ▾`;
    } else {
      const liveHead = allCheckedLive ? "所查地区均在售" : `${data.liveCount ?? 0} 个地区在售`;
      const lockedInline = lockedNames.length > 0 ? ` · ${lockedNames.length} 个地区不可购买` : "";
      const lowInline = low ? ` · ${lowPrefix}：${esc(low.name)} ${esc(low.fmt)}（约 ¥${Number(low.cny).toFixed(1)}${low.isCatalogFallback ? " · 目录参考价" : ""}）` : "";
      inlineStatEl.innerHTML = `${liveHead}${lockedInline}${lowInline} · 展开查看 ▾`;
    }
  }

  const statusBadge = isRetailGlobal
    ? `<span class="badge badge-retail">实体卡带或外设套装发行 · 数字商店无单独售价</span>`
    : isNopriceGlobal
      ? `<span class="badge badge-subtle">数字商店暂无单独标价</span>`
      : isCatalogFallbackGlobal
        ? `<span class="badge badge-retro">实时查询未返回结果（以下为目录参考价）</span>`
        : data.globalStatus === "delisted"
          ? `<span class="badge badge-delisted">所查地区均无在售价格</span>`
          : data.globalStatus === "upcoming"
            ? `<span class="badge badge-upcoming">${allCheckedUpcoming ? "即将发售（暂未公布价格）" : "部分地区即将发售"}</span>`
            : data.globalStatus === "unknown"
              ? `<span class="badge badge-retro">已查询地区暂无价格（部分地区未返回结果）</span>`
              : allCheckedLive
                ? `<span class="badge badge-steam-link">所查地区均在售</span>`
                : `<span class="badge badge-steam-link">${data.liveCount ?? 0} 个地区在售</span>`;
  const lockBadge = (data.lockedCount ?? 0) > 0 && data.globalStatus === "live"
    ? `<span class="badge badge-cn-locked">${data.lockedCount} 个地区不可购买</span>`
    : "";
  const lowD = low ? Math.max(0, Math.round(Number(low.d) || 0)) : 0;
  const lowBadge = low
    ? `<span class="badge badge-share" title="按参考汇率折算人民币价格">${isCatalogFallbackGlobal ? "目录参考最低" : lowPrefix}：${esc(low.name)} ${esc(low.fmt)}（约 ¥${Number(low.cny).toFixed(1)}${lowD ? ` · -${lowD}%` : ""}${!isCatalogFallbackGlobal && low.isCatalogFallback ? " · 目录参考价" : ""}）</span>`
    : "";
  const effSteamCurKey = STEAM_NATIVE_REGS.has(activeRegion) ? activeRegion : "eu";
  const baselineSubId = foldStore === "steam"
    ? ((regs[effSteamCurKey]?.st === 1 && regs[effSteamCurKey]?.subId) ? regs[effSteamCurKey].subId : (data.majoritySubId || null))
    : null;
  const distinctSubs = foldStore === "steam"
    ? new Set(Object.values(regs).filter(r => r?.st === 1 && r?.subId).map(r => r.subId))
    : new Set();
  const subDiffMetaBadge = distinctSubs.size > 1
    ? `<span class="badge badge-gold" title="不同地区在售的 Steam 结算包（SubID）不完全相同，可能存在语言支持、内容删减或运行地区差异">跨区结算包 ${distinctSubs.size} 种${baselineSubId ? `（基准 Sub #${baselineSubId}）` : ""}</span>`
    : "";
  const retryBtn = (!allPricesConfirmed || data.globalStatus === "unknown" || isCatalogFallbackGlobal)
    ? `<button type="button" class="btn-retry-allreg badge badge-subtle" style="cursor:pointer">↻ 重新查询</button>`
    : "";

  const rows = regionPool.map(rm => {
    const rawCell = regs[rm.code] || { st: -1 };
    return { rm, cell: { ...rawCell, stNorm: normSt(rawCell.st) } };
  });
  rows.sort((a, b) => {
    const actA = a.rm.code === (foldStore === "steam" ? effSteamCurKey : activeRegion) ? 0 : 1;
    const actB = b.rm.code === (foldStore === "steam" ? effSteamCurKey : activeRegion) ? 0 : 1;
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
    const isCur = rm.code === (foldStore === "steam" ? effSteamCurKey : activeRegion);
    const isLow = Boolean(low && low.reg === rm.code);
    const isLock = cell.stNorm === "locked" || cell.stNorm === "delisted" || cell.stNorm === "unknown";
    let rightHtml = cell.stNorm === "unknown"
      ? `<span style="color:#d97706">暂未查到价格</span>`
      : cell.stNorm === "delisted"
        ? `<span style="color:#94a3b8">已下架</span>`
        : isRetailGlobal
          ? `<span style="color:#64748b">无单独数字版</span>`
          : `<span style="color:#94a3b8">锁区 · 不可购买</span>`;
    if (cell.stNorm === "upcoming") {
      rightHtml = `<span style="color:#64748b">即将发售</span>`;
    } else if (cell.stNorm === "live") {
      const subTag = (foldStore === "steam" && cell.subId && baselineSubId && cell.subId !== baselineSubId)
        ? `<span class="subid-diff-tag" title="${esc(`该区结算包 Sub #${cell.subId}${cell.subName ? `（${cell.subName}）` : ""} 与基准包 Sub #${baselineSubId} 不同，购买前请注意语言或内容差异`)}">不同结算包 Sub #${cell.subId}</span>`
        : "";
      if (cell.pk === "free" || cell.free) {
        const catFallbackTxt = cell.isCatalogFallback ? `<small style="color:#64748b">目录参考价</small>` : "";
        rightHtml = `<strong>免费</strong>${subTag}${catFallbackTxt}`;
      } else if (cell.fmt) {
        const dPct = Math.max(0, Math.round(Number(cell.d) || 0));
        const discTxt = dPct ? `<span class="badge badge-share" style="padding:1px 5px;font-size:0.68rem;margin-right:3px">-${dPct}%</span>` : "";
        const catFallbackTxt = cell.isCatalogFallback ? `<small style="color:#64748b">目录参考价</small>` : "";
        const cnyTxt = cell.cny != null && rm.code !== "cn" ? `<small title="按参考汇率折算">约 ¥${Number(cell.cny).toFixed(1)}</small>` : "";
        rightHtml = `${discTxt}<strong>${esc(cell.fmt)}</strong>${subTag}${catFallbackTxt}${cnyTxt}`;
      } else if (cell.pk === "noprice") {
        rightHtml = `<span style="color:#64748b">${isRetailGlobal ? "实体版或套装" : "无单独售价"}</span>${subTag}`;
      } else {
        rightHtml = `<span style="color:#64748b">暂未查到价格</span>`;
      }
    }
    return `<div class="all-reg-item${isCur ? " is-cur" : ""}${isLow ? " is-low" : ""}${isLock ? " is-lock" : ""}">
      <div class="all-reg-name">${esc(rm.name)}<small>${esc(cell.cur || rm.cur)}</small>${isCur ? ` <span class="badge badge-subtle" style="padding:0 4px;font-size:0.66rem">当前</span>` : ""}</div>
      <div class="all-reg-price">${rightHtml}</div>
    </div>`;
  }).join("");

  const lockedListHtml = lockedNames.length > 0
    ? `<div class="all-reg-locked-list">不可购买地区（${lockedNames.length}）：${esc(lockedNames.join("、"))}</div>`
    : "";
  bodyEl.innerHTML = `
    <div class="all-regions-meta">${statusBadge}${lockBadge}${lowBadge}${subDiffMetaBadge}${retryBtn}<span style="font-size:0.73rem;color:#94a3b8">人民币金额按参考汇率折算</span></div>
    ${lockedListHtml}
    <div class="all-regions-grid">${cellsHtml}</div>
  `;
  $(".btn-retry-allreg", bodyEl)?.addEventListener("click", () => {
    void loadAllRegionsIntoFold(foldEl, true);
  });
  const nowArmSec = Math.floor(Date.now() / 1000);
  for (const rc of Object.values(regs)) {
    if (rc && (rc.d ?? 0) > 0 && (rc.e ?? 0) > nowArmSec) {
      schedulePromoExpiryRefresh(rc.e);
    }
  }
  scheduleQuoteTtlExpiryRefresh(data?._cachedAt);
  for (const st of Object.values(data?._regStamps || {})) {
    scheduleQuoteTtlExpiryRefresh(st?.wallMs);
  }
}

function refreshLoadedAllRegionsFoldsInRoot(root = document) {
  if (!root) return;
  const nowRefMs = Date.now();
  for (const foldEl of $$('.all-regions-fold[data-loaded="1"]', root)) {
    const foldStore = foldEl.dataset.allregStore || "steam";
    const msid = foldEl.dataset.allregMsid || "";
    const curKey = foldEl.dataset.allregKey || "";
    if (foldStore === "steam" && !msid) {
      const snap = foldEl._steamAllRegSnap;
      if (snap && snap.data && snap.sLiveKey && (!snap.cacheKey || snap.cacheKey === curKey)) {
        renderAllRegionsFoldDom(foldEl, "steam", snap.data, snap.regs, snap.sLiveKey, snap.stamp);
      }
    } else {
      const msSnap = foldEl._msAllRegSnap;
      if (msSnap && msSnap.data && msSnap.cacheKey === curKey) {
        if ((nowRefMs - (msSnap._cachedAt || 0)) <= LIVE_QUOTE_TTL_MS) {
          renderAllRegionsFoldDom(foldEl, foldStore, msSnap.data, msSnap.regs, "", null);
        } else if (foldEl.dataset.inflightKey !== curKey) {
          if (curKey) ALL_REGIONS_CACHE.delete(curKey);
          delete foldEl._msAllRegSnap;
          foldEl.dataset.loaded = "0";
          if (msid) {
            evictExpiredMultiStoreCache(foldStore, msid, nowRefMs);
            syncVisibleMultiStorePricePanels(foldStore, msid);
          }
          const inlineStatEl = $(".all-reg-inline-stat", foldEl);
          const bodyEl = $(".all-regions-body", foldEl);
          if (inlineStatEl) inlineStatEl.textContent = "报价已过期 · 重新查询 ▾";
          if (bodyEl) {
            bodyEl.innerHTML = `<div style="color:#64748b;font-size:0.8rem">价格已过期，<button type="button" class="btn-retry-allreg badge badge-subtle" style="cursor:pointer">↻ 重新查询</button></div>`;
            $(".btn-retry-allreg", bodyEl)?.addEventListener("click", () => {
              void loadAllRegionsIntoFold(foldEl, true);
            });
          }
        }
      }
    }
  }
}

function syncVisibleMultiStorePricePanels(store, msid, refreshFolds = true) {
  if (!store || !msid) return;
  const sMsid = String(msid).trim().toLowerCase();
  const nowSyncMs = Date.now();
  const rEl = $("#release-detail-container");
  if (rEl && !$("#view-release")?.hidden) {
    const renderedRid = rEl.dataset?.renderedReleaseId || "";
    const activeR = renderedRid
      ? (getKnownReleaseById(renderedRid) || (rEl._renderedRelObj?.id === renderedRid ? rEl._renderedRelObj : null))
      : null;
    if (activeR && activeR.store === store && String(activeR.extId || "").trim().toLowerCase() === sMsid) {
      const pillWrap = $(".rel-live-store-pill", rEl);
      if (pillWrap) {
        const nextPillHtml = releaseStoreBadgeHtml(activeR, false);
        if (pillWrap._lastPillHtml !== nextPillHtml && pillWrap.innerHTML !== nextPillHtml) {
          pillWrap.innerHTML = nextPillHtml;
          pillWrap._lastPillHtml = nextPillHtml;
          rEl._lastRenderedHtml = null;
        }
      }
    }
  }
  if (refreshFolds) {
    for (const [ck, cVal] of [...ALL_REGIONS_CACHE.entries()]) {
      if (!ck.startsWith(`${store}:`)) continue;
      if (String(cVal?._msid || "").trim().toLowerCase() !== sMsid && !ck.toLowerCase().startsWith(`${store}:${sMsid}`)) continue;
      if (cVal && cVal.regions && nowSyncMs - (cVal._cachedAt || 0) <= LIVE_QUOTE_TTL_MS) {
        const overlaid = overlayLiveMsOntoNonSteamAllRegData(store, msid, cVal, null, nowSyncMs);
        if (overlaid) ALL_REGIONS_CACHE.set(ck, overlaid);
      }
    }
  }
  for (const root of [rEl, $("#work-detail-container")]) {
    if (!root || root.closest("section")?.hidden) continue;
    for (const msGridEl of $$(".ms-reg-price-grid[data-msid]", root)) {
      if (msGridEl.dataset.store === store && String(msGridEl.dataset.msid || "").trim().toLowerCase() === sMsid) {
        msGridEl.innerHTML = renderMultiStoreFourRegionCardsInnerHtml(
          msGridEl.dataset.store,
          msGridEl.dataset.msid,
          Number(msGridEl.dataset.baseSt || 1)
        );
      }
    }
    if (refreshFolds) {
      for (const foldEl of $$('.all-regions-fold[data-loaded="1"]', root)) {
        if ((foldEl.dataset.allregStore || "") !== store) continue;
        if (String(foldEl.dataset.allregMsid || "").trim().toLowerCase() !== sMsid) continue;
        const curKey = foldEl.dataset.allregKey || "";
        const msSnap = foldEl._msAllRegSnap;
        const cEnt = curKey ? ALL_REGIONS_CACHE.get(curKey) : null;
        const freshData = (cEnt && nowSyncMs - (cEnt._cachedAt || 0) <= LIVE_QUOTE_TTL_MS)
          ? cEnt
          : (msSnap && msSnap.cacheKey === curKey && nowSyncMs - (msSnap._cachedAt || 0) <= LIVE_QUOTE_TTL_MS ? msSnap.data : null);
        if (freshData && freshData.regions && foldEl.querySelector(".all-regions-grid")) {
          const wasInflight = Boolean(foldEl.dataset.inflightKey);
          renderAllRegionsFoldDom(foldEl, store, freshData, { ...freshData.regions }, "", null);
          if (wasInflight) {
            const inl = $(".all-reg-inline-stat", foldEl);
            if (inl) inl.textContent = "正在查询各地区价格… ▾";
          }
        }
      }
    }
  }
}

function syncVisibleSteamPricePanels(sLiveKey, refreshCards = true, freshSnap = null) {
  if (!sLiveKey) return;
  const tok = String(sLiveKey).trim().toLowerCase();
  const rEl = $("#release-detail-container");
  if (refreshCards && rEl && !$("#view-release")?.hidden) {
    const renderedRid = rEl.dataset?.renderedReleaseId || "";
    const activeR = renderedRid
      ? (getKnownReleaseById(renderedRid) || (rEl._renderedRelObj?.id === renderedRid ? rEl._renderedRelObj : null))
      : null;
    if (activeR && getSteamLiveTokenForRelease(activeR) === tok) {
      const pillWrap = $(".rel-live-store-pill", rEl);
      if (pillWrap) {
        const nextPillHtml = releaseStoreBadgeHtml(activeR, false);
        if (pillWrap._lastPillHtml !== nextPillHtml && pillWrap.innerHTML !== nextPillHtml) {
          pillWrap.innerHTML = nextPillHtml;
          pillWrap._lastPillHtml = nextPillHtml;
          rEl._lastRenderedHtml = null;
        }
      }
    }
  }
  for (const root of [rEl, $("#work-detail-container")]) {
    if (!root || root.closest("section")?.hidden) continue;
    if (refreshCards) {
      for (const gridEl of $$(".reg-price-grid[data-aid]", root)) {
        if (String(gridEl.dataset.aid || "").toLowerCase() === tok) {
          gridEl.innerHTML = renderFourRegionCardsInnerHtml(gridEl.dataset.aid, Number(gridEl.dataset.baseSt || 1));
        }
      }
    }
    for (const foldEl of $$('.all-regions-fold[data-loaded="1"]', root)) {
      if ((foldEl.dataset.allregStore || "steam") !== "steam" || foldEl.dataset.allregMsid) continue;
      const foldTok = foldEl.dataset.allregBundleid
        ? `b:${foldEl.dataset.allregBundleid}`
        : String(foldEl.dataset.allregAppid || "").trim().toLowerCase();
      if (foldTok !== tok) continue;
      let snap = foldEl._steamAllRegSnap;
      if (snap && snap.sLiveKey === tok) {
        if (freshSnap?.data) {
          const merged = mergeSteamAllRegSnapshots(snap.data, freshSnap.data, freshSnap.stamp, tok);
          if (merged) {
            snap = {
              data: merged,
              regs: { ...merged.regions },
              sLiveKey: tok,
              stamp: { ts: merged._serverTs || 0, seq: merged._reqMutSeq || 0, wallMs: merged._cachedAt || 0 },
            };
            foldEl._steamAllRegSnap = snap;
          }
        }
        renderAllRegionsFoldDom(foldEl, "steam", snap.data, snap.regs, snap.sLiveKey, snap.stamp);
      } else if (!snap && freshSnap?.data) {
        const merged = mergeSteamAllRegSnapshots(null, freshSnap.data, freshSnap.stamp, tok);
        if (merged) {
          snap = {
            data: merged,
            regs: { ...merged.regions },
            sLiveKey: tok,
            stamp: { ts: merged._serverTs || 0, seq: merged._reqMutSeq || 0, wallMs: merged._cachedAt || 0 },
          };
          foldEl._steamAllRegSnap = snap;
          renderAllRegionsFoldDom(foldEl, "steam", snap.data, snap.regs, snap.sLiveKey, snap.stamp);
        }
      } else if (!snap && !freshSnap?.data) {
        const cKey = foldEl.dataset.allregKey || "";
        const cached = cKey ? ALL_REGIONS_CACHE.get(cKey) : null;
        if (cached && cached.regions && (Date.now() - (cached._cachedAt || 0) <= LIVE_QUOTE_TTL_MS) && foldEl.querySelector(".all-regions-grid")) {
          const wasInflight = Boolean(foldEl.dataset.inflightKey);
          renderAllRegionsFoldDom(foldEl, "steam", cached, { ...cached.regions }, tok, { ts: cached._serverTs || 0, seq: cached._reqMutSeq || 0, wallMs: cached._cachedAt || 0 });
          if (wasInflight) {
            const inl = $(".all-reg-inline-stat", foldEl);
            if (inl) inl.textContent = "正在查询各地区价格… ▾";
          }
        }
      }
    }
  }
}

function renderFourRegionCardsInnerHtml(aid, baseStCode) {
  const showKeys = REGION_KEYS.includes(activeRegion) ? REGION_KEYS : [activeRegion, ...REGION_KEYS];
  return showKeys.map(rk => {
    const m = REGION_META[rk] || REGION_META.cn;
    const inf = getSteamRegionInfo(aid, rk, baseStCode);
    const pReg = inf?.priceReg || rk;
    const effCur = inf?.curCode || REGION_META[pReg]?.cur || m.cur;
    const isAct = rk === activeRegion;
    let stateLine = pReg !== rk ? "按欧元区定价" : "在售";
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
      stateLine = inf.isCatalogFallback ? "快照参考价（实时查询未返回）" : "在售";
      priceLine = "免费";
    } else if (inf.priceKind === "noprice") {
      stateLine = "暂无单独售价";
    } else if (inf.priceKind === "sale") {
      isSale = true;
      stateLine = inf.isCatalogFallback
        ? `${pReg !== rk ? "欧元区 · " : ""}快照参考价 · 特卖 -${inf.discPct}%（实时查询未返回）`
        : `${pReg !== rk ? "欧元区 · " : ""}特卖 -${inf.discPct}%`;
      priceLine = fmtRegPrice(pReg, inf.finalVal);
      const origS = fmtRegPrice(pReg, inf.origVal, false);
      const endS = fmtSaleEnd(inf.endTs);
      subLine = [origS ? `原价 ${origS}` : "", endS ? `截止 ${endS}` : ""].filter(Boolean).join(" · ");
    } else if (inf.priceKind === "regular") {
      stateLine = inf.isCatalogFallback
        ? `${pReg !== rk ? "欧元区 · " : ""}快照参考价（实时查询未返回）`
        : (inf.onlyHere ? `仅${m.name}在售` : (pReg !== rk ? "按欧元区定价" : "在售"));
      priceLine = fmtRegPrice(pReg, inf.finalVal);
    } else {
      priceLine = "待查询";
      stateLine = "展开下方查看各地区价格";
    }
    return `<div class="reg-price-card${isAct ? " is-active" : ""}${isSale ? " is-sale" : ""}">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <strong>${esc(m.name)} (${esc(effCur)})</strong>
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
  const lowNote = !isBundle ? formatSteamPriceLowNote(sAid, activeRegion) : "";
  const foldHtml = isBundle
    ? renderAllRegionsFoldHtml({ bundleid: bid })
    : renderAllRegionsFoldHtml({ appid: sAid });
  return `<section class="panel-box">
    <h2>Steam 各地区价格</h2>
    <div class="reg-price-grid" data-aid="${esc(sAid)}" data-base-st="${esc(String(baseStCode ?? 1))}">${cards}</div>
    ${lowNote ? `<div class="price-low-note">${esc(lowNote)}</div>` : ""}
    ${foldHtml}
  </section>`;
}

function renderMultiStoreFourRegionCardsInnerHtml(store, extId, baseStCode) {
  const coreKeys = store === "nintendo_eshop" ? ["hk", "jp", "us", "eu"] : ["cn", "us", "eu", "pl"];
  const showKeys = coreKeys.includes(activeRegion) ? coreKeys : [activeRegion, ...coreKeys.slice(0, 3)];
  return showKeys.map(rk => {
    const m = REGION_META[rk] || REGION_META.cn;
    const inf = getMultiStoreOfferInfo(store, extId, rk, baseStCode);
    const liveRec = getFreshLiveMsRec(store, extId, rk);
    const effCur = inf?.curCode || liveRec?.cur || (inf?.isRefMarket && REGION_META[inf.priceReg]?.cur) || (store === "nintendo_eshop" && SWITCH_CUR_BY_REG[rk]) || m.cur;
    const isAct = rk === activeRegion;
    let stateLine = inf?.mktNote ? `${inf.mktNote}参考` : "在售";
    let priceLine = "—";
    let subLine = "";
    let isSale = false;
    if (!inf || inf.status === "delisted") {
      stateLine = "已下架";
    } else if (inf.status === "retail_only") {
      priceLine = "实体版或套装";
      stateLine = "无单独数字版标价";
    } else if (inf.status === "upcoming") {
      stateLine = "即将发售";
    } else if (inf.status === "locked") {
      stateLine = `${m.name}未上架`;
    } else if (inf.status === "unindexed") {
      priceLine = "暂未收录";
      stateLine = `暂未收录${m.name}商店编号与标价`;
    } else if (inf.priceKind === "free") {
      priceLine = "免费";
      if (inf.isCatalogFallback) stateLine = "目录参考价（实时查询未返回）";
    } else if (inf.priceKind === "noprice") {
      stateLine = "暂无单独数字版售价";
    } else if (inf.priceKind === "sale") {
      isSale = true;
      const dPct = Math.max(0, Math.round(Number(inf.discPct) || 0));
      stateLine = inf.isCatalogFallback
        ? `目录参考价 · 特卖 -${dPct}%（实时查询未返回）`
        : `${inf.mktNote ? `${inf.mktNote} · ` : ""}特卖 -${dPct}%`;
      priceLine = inf.fmtOverride || fmtRegPrice(inf.priceReg || rk, inf.finalVal);
      const origS = inf.fmtOrigOverride || fmtRegPrice(inf.priceReg || rk, inf.origVal, false);
      const endS = fmtSaleEnd(inf.endTs);
      subLine = [origS ? `原价 ${origS}` : "", endS ? `截止 ${endS}` : ""].filter(Boolean).join(" · ");
    } else if (inf.priceKind === "regular") {
      priceLine = inf.fmtOverride || fmtRegPrice(inf.priceReg || rk, inf.finalVal);
      if (inf.isCatalogFallback) stateLine = "目录参考价（实时查询未返回）";
    } else if (inf?.livePendingOrFailed) {
      priceLine = "待查询";
      stateLine = "暂未查到价格";
    } else if (store === "nintendo_eshop" && inf?.nsuids?.[rk]) {
      priceLine = "已上架";
      stateLine = "展开下方查看实时标价";
    } else {
      priceLine = "正在查询…";
      stateLine = "展开下方查看各地区价格";
    }
    return `<div class="reg-price-card${isAct ? " is-active" : ""}${isSale ? " is-sale" : ""}">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <strong>${esc(m.name)} (${esc(effCur)})</strong>
        ${isAct ? `<span class="badge badge-subtle">当前地区</span>` : ""}
      </div>
      <div style="font-size:1.1rem;font-weight:700;color:var(--ink);font-variant-numeric:tabular-nums">${esc(priceLine)}</div>
      <div style="font-size:0.78rem;color:var(--ink-secondary)">${esc(stateLine)}</div>
      ${subLine ? `<div style="font-size:0.73rem;color:var(--ink-muted)">${esc(subLine)}</div>` : ""}
    </div>`;
  }).join("");
}

function renderMultiStoreReleaseRegionCards(store, storeName, extId, baseStCode, label = "", nsuids = null, strictNsuids = false) {
  const cards = renderMultiStoreFourRegionCardsInnerHtml(store, extId, baseStCode);
  const foldHtml = renderAllRegionsFoldHtml({ store, msid: extId, label, nsuids, strictNsuids });
  return `<section class="panel-box">
    <h2>${esc(storeName)} 各地区价格</h2>
    <div class="reg-price-grid ms-reg-price-grid" data-store="${esc(store)}" data-msid="${esc(String(extId))}" data-base-st="${esc(String(baseStCode ?? 1))}">${cards}</div>
    ${foldHtml}
  </section>`;
}

async function redirectStoreBookmark(id, seq) {
  const key = /^(?:ed:work:[^:]+:ns-|nintendo_eshop:)([0-9a-f]{16}|700[0-9]{11}|ns_jp:[0-9a-z_-]+)$/.exec(id)?.[1];
  const product = /^ed:work:[^:]+:(stcat|steam|steam-comp|stbun|gog|pack-gog-offer)-([1-9][0-9]*)$/.exec(id);
  if (!key && !product) return false;
  if (product) await ensureReleasesLoaded();
  else await Promise.all([ensureReleasesLoaded(), ensureMultistorePricesLoaded()]);
  if (seq !== ROUTE_SEQ) return true;
  const rid = product
    ? makeReleaseId(product[1].includes("gog") ? "gog" : "steam", product[1] === "stbun" ? "b:" + product[2] : product[2])
    : makeReleaseId("nintendo_eshop", SWITCH_EXT_BY_NSUID.get(key) || key);
  if (rid === id || !RELEASE_BY_ID.has(rid)) return false;
  location.replace('#release?id=' + encodeURIComponent(rid));
  return true;
}

async function renderReleaseDetail(rawReleaseId, seq = ROUTE_SEQ) {
  const container = $("#release-detail-container");
  const releaseId = String(rawReleaseId ?? "").trim();
  if (container.dataset.renderedReleaseId !== releaseId) {
    delete container.dataset.renderedReleaseId;
    delete container._renderedRelObj;
    container.innerHTML = `<div class="empty-state">正在加载版本详情…</div>`;
  }
  if (!releaseId) {
    delete container.dataset.renderedReleaseId;
    delete container._renderedRelObj;
    container.innerHTML = `<div class="detail-back-bar"><a href="#releases">← 返回发行版本列表</a></div><div class="empty-state">未指定要查看的版本。</div>`;
    return;
  }

  // Case A: Non-Steam/GOG/Switch / Historical / Multi-Channel Edition (`ed:<workId>:<suffix>`)
  if (releaseId.startsWith("ed:")) {
    const lastColon = releaseId.lastIndexOf(":");
    const parentWid = CATALOG?.ed_wids?.[releaseId] || (lastColon > 3 ? releaseId.slice(3, lastColon) : "");
    let wSum = WORK_BY_ID.get(parentWid);
    if (!wSum && CATALOG_PARTIAL) {
      await ensureFullCatalogLoaded();
      if (seq !== ROUTE_SEQ) return;
      wSum = WORK_BY_ID.get(parentWid);
    }
    if (!wSum && !VN_LOADED) {
      await ensureVnLoaded();
      if (seq !== ROUTE_SEQ) return;
      wSum = WORK_BY_ID.get(parentWid);
    }
    if (!wSum) {
      if (await redirectStoreBookmark(releaseId, seq)) return;
      container.innerHTML = `<div class="detail-back-bar"><a href="${esc(lastListHash)}">← 返回列表</a></div><div class="empty-state">没有找到这个发行版本。</div>`;
      return;
    }
    const [detail] = await Promise.all([
      fetchWorkDetail(parentWid, wSum.shard).catch(() => null),
      ensureAwardsLoaded(),
    ]);
    if (seq !== ROUTE_SEQ) return;
    if (!detail) {
      delete container.dataset.renderedReleaseId;
      delete container._renderedRelObj;
      container.innerHTML = `<div class="detail-back-bar"><a href="#work?id=${encodeURIComponent(parentWid)}">← 返回作品页</a></div><div class="empty-state">暂时无法读取版本详情。<button type="button" class="btn-facets" style="margin-left:8px" data-retry-route="1">重新加载</button></div>`;
      container.querySelector("[data-retry-route]")?.addEventListener("click", () => void route(true));
      return;
    }
    const detailWithId = { ...detail, id: parentWid };
    const { items: consolidatedItems, workYear, baseOfferYears } = collectConsolidatedWorkVersions(detailWithId);
    const consEdItem = consolidatedItems.find(it => it.type === "edition" && it.rid === releaseId);
    const rawEdTuple = (detail.editions ?? []).find(e => e[0] === releaseId);
    const matchOffer = (detail.offers ?? []).find(o => o.ed_id === releaseId);
    if (matchOffer?.rid && !consEdItem) {
      return renderReleaseDetail(matchOffer.rid, seq);
    }
    const edTuple = consEdItem?.edition || rawEdTuple || (matchOffer
      ? [releaseId, matchOffer.edition || matchOffer.name || detail.t, "original", matchOffer.date || (matchOffer.year ? String(matchOffer.year) : detail.date), matchOffer.systems || detail.plats || [], matchOffer.cov, null, matchOffer.diff || null]
      : null);
    if (!edTuple) {
      if (await redirectStoreBookmark(releaseId, seq)) return;
      container.innerHTML = `<div class="detail-back-bar"><a href="#work?id=${encodeURIComponent(parentWid)}">← 返回作品页</a></div><div class="empty-state">没有找到这个发行版本。</div>`;
      return;
    }
    const edDiffNote = edTuple[7] || rawEdTuple?.[7] || matchOffer?.diff || "";
    const pres = resolveEditionPresentation(edTuple, detail, { workYear, baseOfferYears });

    const edNameById = new Map();
    for (const ed of (detail.editions ?? [])) {
      if (ed[0]) edNameById.set(ed[0], ed[1]);
    }
    const allWorkRecs = (detail.awards ?? []).map(idx => AWARDS?.records[idx]).filter(Boolean);
    const edRecs = allWorkRecs.filter(r => r[14] === releaseId);
    const otherWorkRecs = allWorkRecs.filter(r => r[14] !== releaseId);

    const webNavHtml = renderReleaseWebNavHtml(detailWithId, wSum, releaseId);
    const siblingTable = renderVersionsComparisonTable(detailWithId, releaseId);
    let relAddonsHtml = "";
    if (detail.addons?.length) {
      const restAddons = detail.addons.slice(40);
      relAddonsHtml = `<section class="panel-box">
        <h2>《${esc(detail.t)}》的附加内容 (${detail.addons.length} 项)</h2>
        <div class="data-table-wrap"><table class="data-table">
          <thead><tr><th>名称</th><th>类型</th><th>年份</th><th>价格</th><th>收藏状态</th><th>链接</th></tr></thead>
          <tbody>${renderDetailAddonRows(detail.addons.slice(0, 40), releaseId)}</tbody>
        </table></div>
        ${restAddons.length ? `<details class="minor-addons-fold"><summary>展开其余 ${restAddons.length} 项附加内容</summary><div class="data-table-wrap" style="border:0;border-radius:0;box-shadow:none"><table class="data-table"><thead><tr><th>名称</th><th>类型</th><th>年份</th><th>价格</th><th>收藏状态</th><th>链接</th></tr></thead><tbody>${renderDetailAddonRows(restAddons, releaseId)}</tbody></table></div></details>` : ""}
      </section>`;
    }
    let edAwardsHtml = "";
    if (edRecs.length) {
      const { groupsHtml, winCnt, nomCnt } = renderAwardGroupsHtml(edRecs, edNameById);
      edAwardsHtml = `<section class="panel-box">
        <h2>本版奖项记录 (${edRecs.length} 项)</h2>
        <div class="award-summary-bar">
          <span class="badge badge-ver">本版本记录</span>
          ${winCnt > 0 ? `<span class="badge badge-gold">获奖 ×${winCnt}</span>` : ""}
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

    const chBadgeClass = chKey => (
      (chKey === "itch" || chKey === "dlsite" || chKey === "dmm" || chKey === "vn_store")
        ? "badge-itch"
        : (chKey === "web_play" || chKey === "ifdb_play" || chKey === "ldjam" || chKey === "digipen" || chKey === "moddb" || chKey === "freem_wodicon" || chKey === "official_dl")
          ? "badge-web-free"
          : chKey === "nintendo_nso"
            ? "badge-nso"
            : chKey === "archive_org"
              ? "badge-retro"
              : "badge-steam-link"
    );
    const channelButtonsHtml = pres.matchedChannels.map(([chKey, chLbl, chUrl, isFr]) => {
      const tag = `${chLbl}${isFr ? " · 免费" : ""}`;
      const cls = chBadgeClass(chKey);
      return chUrl
        ? `<a class="badge ${cls}" href="${esc(chUrl)}" target="_blank" rel="noopener noreferrer">${esc(tag)} ↗</a>`
        : `<span class="badge ${cls}">${esc(tag)}</span>`;
    }).join("");
    const officialBtnHtml = pres.officialSite
      ? `<a class="badge badge-subtle" href="${esc(pres.officialSite[2])}" target="_blank" rel="noopener noreferrer">官方网站 ↗</a>`
      : "";

    const subNames = dedupCaseInsensitiveList([detail.orig, detail.en, detail.ja])
      .filter(n => n.toLowerCase() !== String(pres.displayTitle || "").toLowerCase());
    const subtitleHtml = (!pres.isGenericName && pres.displayTitle !== detail.t)
      ? `<p class="detail-subtitles">所属作品：<a href="#work?id=${encodeURIComponent(parentWid)}"><strong>${esc(detail.t)}</strong></a>${detail.en && detail.en !== detail.t ? ` (${esc(detail.en)})` : ""}</p>`
      : (subNames.length ? `<p class="detail-subtitles">${esc(subNames.join(" / "))}</p>` : "");

    // Group per-platform staggered release dates chronologically when >= 2 distinct dates exist
    let timelineRowHtml = "";
    const datedRelRows = pres.relRows.filter(r => r[1]);
    const dateGroups = new Map();
    for (const r of datedRelRows) {
      const d = String(r[1]);
      if (!dateGroups.has(d)) dateGroups.set(d, []);
      const arr = dateGroups.get(d);
      if (!arr.includes(r[0])) arr.push(r[0]);
    }
    if (dateGroups.size >= 2) {
      const tlItems = [...dateGroups.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([dt, ps]) => `<span class="ed-timeline-item"><strong>${esc(ps.join(" / "))}</strong><span class="ed-timeline-date">（${esc(dt)}）</span></span>`)
        .join("");
      timelineRowHtml = `<div style="grid-column: 1 / -1"><dt>各平台发售日期</dt><dd><div class="ed-timeline-list">${tlItems}</div></dd></div>`;
    }

    const refLabels = { official_site: "官方网站", vndb: "VNDB", wikipedia: "维基百科", igdb: "IGDB", thinky: "Thinky Games", ifdb: "IFDB", mobygames: "MobyGames" };
    const seenRefLbl = new Set();
    const refLinksHtml = (detail.ext ?? [])
      .filter(e => {
        const lbl = refLabels[e[0]];
        if (!lbl || !e[2] || seenRefLbl.has(lbl)) return false;
        seenRefLbl.add(lbl);
        return true;
      })
      .map(e => `<a href="${esc(e[2])}" target="_blank" rel="noopener noreferrer">${esc(refLabels[e[0]])} ↗</a>`)
      .join(" · ");
    const edKindBadgeHtml = detail.kind === "dlc"
      ? `<span class="badge badge-dlc">DLC 扩展</span>`
      : detail.kind === "expansion"
        ? `<span class="badge badge-dlc">资料片</span>`
        : detail.kind === "hardware"
          ? `<span class="badge badge-subtle">硬件外设</span>`
          : `<span class="badge badge-steam-link">游戏本体</span>`;

    const cleanDevs = dedupCaseInsensitiveList(rawEdTuple?.[8] ?? detail.devs);
    const edLineageCtx = buildWorkLineageContextHtml(detail, wSum, parentWid);
    const edFallbackList = lastListHash.startsWith("#release") ? "#releases" : lastListHash;
    const edTargetBack = ROUTE_STACK.length >= 2 ? ROUTE_STACK[ROUTE_STACK.length - 2] : edFallbackList;
    document.title = `${pres.displayTitle}（${pres.posLabel}） · 游戏数据库`;

    const nextEdRelHtml = `
      <div class="detail-back-bar">
        <div class="detail-back-links">
          <a href="${esc(edTargetBack)}">← 返回上一页</a>
          <span style="margin:0 8px;color:#cbd5e1">|</span>
          <a class="detail-back-work-link" href="#work?id=${encodeURIComponent(parentWid)}">查看《${esc(detail.t)}》作品页 →</a>
        </div>
      </div>
      <div class="detail-hero">
        ${renderHeroCoverBoxHtml(pres.edCov || matchOffer?.cov || detail.cov || wSum.cov, pres.displayTitle, detail, detail.cov || wSum.cov)}
        <div class="detail-main-info">
          <div style="margin-bottom:6px;display:flex;gap:6px;flex-wrap:wrap;align-items:center">
            ${edKindBadgeHtml}
            ${detail.kind === "game" ? edLineageCtx.topBadgesHtml : ""}
            <span class="badge badge-ver">${esc(pres.posLabel)}</span>
            ${pres.uniqPlats.map(p => `<span class="badge badge-subtle">${esc(p)}</span>`).join("")}
          </div>
          <h1>${esc(pres.displayTitle)}</h1>
          ${subtitleHtml}
          <div class="detail-badges">
            ${pres.availStatusHtml}
            ${edRecs.length ? `<span class="badge badge-gold">本版本奖项记录 ×${edRecs.length}</span>` : ""}
            ${channelButtonsHtml}
            ${officialBtnHtml}
          </div>
          <dl class="kv-grid">
            <div><dt>发售渠道</dt><dd>${esc(pres.matchedChannels.length ? pres.matchedChannels.map(c => c[1]).join(" · ") : pres.medLabel)}</dd></div>
            <div><dt>发售日期</dt><dd>${esc(pres.cleanEdDate || "日期不详")}</dd></div>
            <div><dt>支持平台</dt><dd>${esc(pres.uniqPlats.join(" · ") || "平台不详")}</dd></div>
            <div><dt>开发团队</dt><dd>${esc(cleanDevs.join("、") || "未注明")}</dd></div>
            <div><dt>发行方</dt><dd>${esc(pres.pubs.join("、") || "未注明")}</dd></div>
            ${edLineageCtx.kvRowsHtml}
            ${timelineRowHtml}
            ${edDiffNote ? `<div style="grid-column: 1 / -1"><dt>版本差异</dt><dd class="ver-diff-highlight">${esc(edDiffNote)}</dd></div>` : ""}
            ${refLinksHtml ? `<div style="grid-column: 1 / -1"><dt>外部链接</dt><dd>${refLinksHtml}</dd></div>` : ""}
          </dl>
        </div>
      </div>
      <div class="detail-panels">
        ${webNavHtml}
        ${siblingTable ? `<section class="panel-box"><h2>《${esc(detail.t)}》的全部版本</h2>${siblingTable}</section>` : ""}
        ${renderRelatedWorksSection(detail.rel_works, `《${detail.t}》的相关作品`, detail.offers)}
        ${relAddonsHtml}
        ${edAwardsHtml}
        ${otherAwardsHtml}
      </div>
    `;
    setDetailContainerHtml(container, nextEdRelHtml, "renderedReleaseId", releaseId);
    delete container._renderedRelObj;
    return;
  }

  // Case B: Concrete Digital Store Release (`steam:app:...`, `nintendo_eshop:...`, `gog:...`, etc.)
  await Promise.all([ensureReleasesLoaded(), ensureAwardsLoaded()]);
  if (seq !== ROUTE_SEQ) return;
  let normId = releaseId;
  if (/^steam:\d+$/.test(normId)) normId = `steam:app:${normId.slice(6)}`;
  let rel = getKnownReleaseById(normId) || null;
  if (!rel && normId.startsWith("nintendo_eshop:") && await redirectStoreBookmark(normId, seq)) return;
  let relSteamAid = null;
  let needBgSteamRelCcu = false;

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
      const canFastPaintSteamRel = Boolean(rel && REGION_KEYS.includes(effSteamLiveReg(activeRegion)) && LIVE?.steam?.[String(parsedAid)]);
      if (canFastPaintSteamRel) {
        needBgSteamRelCcu = true;
        await ensurePriceLowsLoaded();
        if (seq !== ROUTE_SEQ) return;
      } else {
        const [shRel, liveBatch] = await Promise.all([
          rel ? Promise.resolve(rel) : lookupSteamShardRelease(parsedAid),
          fetchEdgeLiveItems([parsedAid], true, false, seq),
          ensurePriceLowsLoaded(),
        ]);
        if (seq !== ROUTE_SEQ) return;
        const edgeRec = EDGE_DELTA_APPS.get(parsedAid) || null;
        if (!rel) {
          rel = shRel || buildReleaseFromEdgeObj(parsedAid, edgeRec || liveBatch?.[parsedAid] || null);
          if (rel && rel.isShardedSteam) SHARDED_STEAM_REL_BY_ID.set(rel.id, rel);
        }
        if (rel && edgeRec) {
          if (rel.isShardedSteam) {
            if (edgeRec.zh) {
              const prevOrig = rel.secName || rel.name;
              rel.name = edgeRec.zh;
              if (edgeRec.nm && edgeRec.nm !== edgeRec.zh) rel.secName = edgeRec.nm;
              else if (prevOrig && prevOrig !== edgeRec.zh) rel.secName = prevOrig;
            } else if (edgeRec.nm && /^Steam App \d+$/.test(rel.name || "")) {
              rel.name = edgeRec.nm;
            }
          }
          if (edgeRec.yr && (!rel.year || rel._yrFromLive)) {
            rel.year = edgeRec.yr;
            rel._yrFromLive = true;
          }
        }
        const liveHd = LIVE_HDR_BY_AID.get(parsedAid);
        if (rel && liveHd && (!rel.cov || rel.cov === `st:${parsedAid}`)) {
          rel.cov = `st:${parsedAid}/${liveHd}`;
        }
      }
    }
  }

  if (!rel && EDGE_DELTA_MS.has(normId)) {
    rel = EDGE_DELTA_MS.get(normId);
  }
  if (!rel) {
    const msMatch = /^(gog|nintendo_eshop):([0-9a-zA-Z_-]+)$/.exec(normId);
    if (msMatch) {
      const [, msStore, msExtId] = msMatch;
      try {
        const [searchResp] = await Promise.all([
          fetch(`${EDGE_API}/v1/search?q=${encodeURIComponent(msExtId)}&stores=${encodeURIComponent(msStore)}`, {
            signal: AbortSignal.timeout(4500),
          }).then(r => (r.ok ? r.json() : null)).catch(() => null),
          fetchEdgeMultiStoreItems(msStore, [msExtId], false).catch(() => null),
        ]);
        if (seq !== ROUTE_SEQ) return;
        const foundMs = (searchResp?.multistore_items || []).find(
          it => (it.store || it.s) === msStore && String(it.ext_id || it.id || "").toLowerCase() === msExtId.toLowerCase()
        );
        if (foundMs) {
          rel = registerMultiStoreSearchOrDeltaObj(foundMs);
        } else {
          const cachedPrice = getFreshLiveMsRec(msStore, msExtId, activeRegion)
            || getFreshLiveMsRec(msStore, msExtId, "us")
            || getFreshLiveMsRec(msStore, msExtId, "jp")
            || getFreshLiveMsRec(msStore, msExtId, "hk");
          if (cachedPrice && (cachedPrice.title || cachedPrice.st === 1 || cachedPrice.st === 0)) {
            rel = registerMultiStoreSearchOrDeltaObj({
              store: msStore,
              ext_id: msExtId,
              title: cachedPrice.title || `${CATALOG.stores[msStore] || msStore} #${msExtId}`,
              kind: "game",
            });
          }
        }
        if (rel) {
          EDGE_DELTA_MS.set(rel.id, rel);
          if (RELEASES && !RELEASE_BY_ID.has(rel.id)) {
            RELEASES.unshift(rel);
            RELEASE_BY_ID.set(rel.id, rel);
            indexReleaseByStore(rel, true);
          }
        }
      } catch {
        // Fallback cleanly to not-found UI below
      }
    }
  }

  if (!rel) {
    delete container.dataset.renderedReleaseId;
    delete container._renderedRelObj;
    if (!RELEASES) {
      container.innerHTML = `<div class="detail-back-bar"><a href="#releases">← 返回发行版本列表</a></div><div class="empty-state">读取发行版本目录失败，请稍后重试。<button type="button" class="btn-facets" style="margin-left:8px" data-retry-route="1">重新加载</button></div>`;
      container.querySelector("[data-retry-route]")?.addEventListener("click", () => void route(true));
    } else {
      container.innerHTML = `<div class="detail-back-bar"><a href="#releases">← 返回发行版本列表</a></div><div class="empty-state">没有找到这个发行版本。</div>`;
    }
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
  const workDetails = await Promise.all(linkedWorks.slice(0, 12).map(w => fetchWorkDetail(w.id, w.shard).catch(() => null)));
  if (seq !== ROUTE_SEQ) return;
  const primaryId = releasePrimaryId(rel.workIds, rel.prodFlags, rel.editionId, rel.addonHostIds);
  const primaryWork = linkedWorks[0]?.id === primaryId ? linkedWorks[0] : null;
  const primaryDetail = primaryWork ? workDetails[0] : null;

  const [kindLbl, kindCls] = RELEASE_KIND_BADGES[rel.kind] || ["发行版本", "badge-subtle"];
  const storeName = CATALOG.stores[rel.store] || rel.store;

  const isComp = Boolean(rel.prodFlags & 4) && linkedWorks.length >= 2;
  const isDlcPkg = Boolean(rel.prodFlags & 1) || rel.kind.startsWith("dlc");
  const isMusicPkg = Boolean(rel.prodFlags & 2) || rel.kind === "soundtrack";
  const isAddon = !isComp && (isDlcPkg || isMusicPkg);
  const hostIds = rel.addonHostIds ?? rel.workIds.slice(0, 1);
  const hasIncludedExtra = !isComp && !isAddon && linkedWorks.length > 1;
  const skipCollection = isComp && (rel.prodFlags & 8) && primaryWork?.id === rel.workIds[0] ? 1 : 0;
  const memberCount = linkedWorks.length - skipCollection;
  const pkgDesc = isComp
    ? `多作品合集（本站收录其中 ${memberCount} 部）`
    : isMusicPkg
      ? "游戏原声带"
      : isDlcPkg
        ? (rel.kind === "game" ? "本作在 Steam 作为 DLC 发售" : "附加内容 (DLC)")
        : rel.kind === "bundle"
          ? (linkedWorks.length === 1 ? "游戏组合包（含本体及附加内容）" : "商店组合包")
          : hasIncludedExtra
            ? "游戏本体（附带收录内容）"
            : (OFFER_KIND_LABELS[rel.kind] || "游戏本体");

  const hasOtherOwnedWorkVer = Boolean(
    ["game", "bundle", "edition_bundle"].includes(rel.kind)
    && rel.ownSt !== "owned"
    && rel.ownSt !== "borrowed_family"
    && primaryWork?.ownVers?.length > 0
  );
  const ownsSameStoreSibling = hasOtherOwnedWorkVer && primaryWork.ownVers.some(v => v[0] === rel.store);
  const siblingOwnedSummary = hasOtherOwnedWorkVer
    ? (ownsSameStoreSibling
      ? ([...new Set(primaryWork.ownVers.filter(v => v[0] === rel.store).map(v => v[7] || formatOwnedVersionPill(v)))].slice(0, 2).join("、") || summarizeOwnedVersions(primaryWork.ownVers, 3).text)
      : summarizeOwnedVersions(primaryWork.ownVers, 3).text)
    : "";

  const ownBadge = rel.ownSt === "owned"
    ? (rel.shareMode !== "none"
      ? `<span class="badge badge-owned">✓ 已拥有 · ${esc(SHARE_LABELS[rel.shareMode] || "可共享")}</span>`
      : `<span class="badge badge-owned">✓ 已拥有</span>`)
    : rel.ownSt === "borrowed_family"
      ? `<span class="badge badge-subtle">家庭共享借入</span>`
      : hasOtherOwnedWorkVer
        ? (ownsSameStoreSibling
          ? `<span class="badge badge-ver">已拥有同店其他版</span>`
          : `<span class="badge badge-subtle">已拥有其他平台版</span>`)
        : `<span class="badge badge-subtle">未拥有</span>`;

  const ownDetailLine = rel.ownSt === "owned"
    ? `${formatAcqLabel(rel.acqAt, rel.acqOrd, rel.acqPrec, false)}${rel.shareMode !== "none" ? ` · 支持 ${SHARE_LABELS[rel.shareMode] || rel.shareMode}` : ""}`
    : rel.ownSt === "borrowed_family"
      ? "通过 Steam 家庭共享借入"
      : hasOtherOwnedWorkVer
        ? `尚未拥有此版本 · 已拥有本作：${siblingOwnedSummary || "其他版本"}`
        : "尚未收藏";

  const consolidatedPrimary = primaryDetail
    ? collectConsolidatedWorkVersions({ ...primaryDetail, id: primaryWork?.id || primaryDetail.id })
    : null;
  const primaryMatchOff = consolidatedPrimary?.items?.find(it => it.type === "offer" && it.rid === rel.id)?.offer
    // Store fields (including regional product IDs) still belong to this offer.
    || workDetails[0]?.offers?.find(o => o.rid === rel.id)
    || null;
  const editionLabel = primaryMatchOff?.edition?.startsWith("收录于《") ? "" : primaryMatchOff?.edition;
  const effEdId = primaryMatchOff?.ed_id || rel.editionId || null;
  const primaryEdTuple = effEdId ? (primaryDetail?.editions ?? []).find(e => e[0] === effEdId) : null;
  const relDiffNote = primaryMatchOff?.diff || primaryEdTuple?.[7] || "";
  const swSiblingCount = (primaryDetail?.offers ?? []).filter(o => o.store === "nintendo_eshop" && o.role !== "included_work" && o.kind !== "bundle").length;
  const strictSwNsuids = rel.store === "nintendo_eshop" && swSiblingCount > 1;

  const stPill = releaseStoreBadgeHtml(rel, false);
  const regionCardsHtml = rel.store === "steam" && rel.extId
    ? renderReleaseFourRegionCards(rel.extId, rel.saleCode)
    : ((rel.store === "nintendo_eshop" || rel.store === "gog") && rel.extId
      ? renderMultiStoreReleaseRegionCards(rel.store, storeName, rel.extId, rel.saleCode, editionLabel || rel.name, primaryMatchOff?.nsuids || null, strictSwNsuids)
      : "");

  const webNavHtml = primaryDetail && primaryWork && linkedWorks.length === 1
    ? renderReleaseWebNavHtml({ ...primaryDetail, id: primaryWork.id }, primaryWork, rel.id)
    : "";

  // Contained / Parent Works Section (shown for multi-work bundles/anthologies or when webNavHtml is absent)
  let containedWorksHtml = "";
  if (linkedWorks.length > 1 || (linkedWorks.length === 1 && !webNavHtml)) {
    const cwCards = linkedWorks.slice(skipCollection).map((w, idx) => {
      const wd = workDetails[idx + skipCollection];
      const matchOff = wd?.offers?.find(o => o.rid === rel.id);
      const roleTag = isAddon && (hostIds.includes(w.id) || (!matchOff && wd?.kind === "game"))
        ? "所属作品"
        : rel.kind.startsWith("dlc") && wd && wd.kind !== "game"
          ? "对应资料片"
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
              ${awardBadgeHtml(w.wins, w.noms, w.awMask, w.awBrk) || `<span style="font-size:0.75rem;color:#64748b">暂无奖项记录</span>`}
              ${ballotOwnedPillHtml(w)}
              <a class="release-detail-link" href="#work?id=${encodeURIComponent(w.id)}">查看作品页 →</a>
            </div>
            ${w.hl?.length ? `<div style="font-size:0.76rem;color:#475569;margin-top:2px">${esc(w.hl.join(" · "))}</div>` : ""}
          </div>
        </div>
      </article>`;
    }).join("");
    const cwHeading = !isAddon && linkedWorks.length > 1 ? `收录作品 (${memberCount} 部)` : "所属作品";
    containedWorksHtml = `<section class="panel-box">
      <h2>${esc(cwHeading)}</h2>
      <div class="rel-works-grid">${cwCards}</div>
    </section>`;
  }

  // Sibling Versions Table + Linked Add-ons (from primaryDetail)
  let siblingVersionsHtml = "";
  let relAddonsHtml = "";
  if (primaryDetail) {
    const sibTable = renderVersionsComparisonTable({ ...primaryDetail, id: primaryWork?.id }, rel.id);
    if (sibTable) {
      siblingVersionsHtml = `<section class="panel-box">
        <h2>《${esc(primaryDetail.t)}》的全部版本</h2>
        ${sibTable}
      </section>`;
    }
    if (primaryDetail.addons?.length) {
      const restAddons = primaryDetail.addons.slice(40);
      relAddonsHtml = `<section class="panel-box">
        <h2>《${esc(primaryDetail.t)}》的附加内容 (${primaryDetail.addons.length} 项)</h2>
        <div class="data-table-wrap"><table class="data-table">
          <thead><tr><th>名称</th><th>类型</th><th>年份</th><th>价格</th><th>收藏状态</th><th>链接</th></tr></thead>
          <tbody>${renderDetailAddonRows(primaryDetail.addons.slice(0, 40), rel.id)}</tbody>
        </table></div>
        ${restAddons.length ? `<details class="minor-addons-fold"><summary>展开其余 ${restAddons.length} 项附加内容</summary><div class="data-table-wrap" style="border:0;border-radius:0;box-shadow:none"><table class="data-table"><thead><tr><th>名称</th><th>类型</th><th>年份</th><th>价格</th><th>收藏状态</th><th>链接</th></tr></thead><tbody>${renderDetailAddonRows(restAddons, rel.id)}</tbody></table></div></details>` : ""}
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
    const { groupsHtml, winCnt, inductCnt, nomCnt, rankCnt, mentionCnt, revokedCnt, seriesCount } = renderAwardGroupsHtml(rawRecs, edNameById);
    relAwardsHtml = `<section class="panel-box">
      <h2>《${esc(primaryDetail.t)}》的奖项记录 (${rawRecs.length} 项)</h2>
      <div class="award-summary-bar">
        <span>涉及 <strong>${seriesCount}</strong> 个奖项系列：</span>
        ${winCnt > 0 ? `<span class="badge badge-gold">获奖 ×${winCnt}</span>` : ""}
        ${inductCnt > 0 ? `<span class="badge badge-gold">入选 ×${inductCnt}</span>` : ""}
        ${nomCnt > 0 ? `<span class="badge badge-nom">提名 / 入围 ×${nomCnt}</span>` : ""}
        ${rankCnt > 0 ? `<span class="badge badge-nom">榜单名次 ×${rankCnt}</span>` : ""}
        ${mentionCnt > 0 ? `<span class="badge badge-mention">荣誉提及 / 评审推荐 ×${mentionCnt}</span>` : ""}
        ${revokedCnt > 0 ? `<span class="badge badge-revoked">已撤销 ×${revokedCnt}</span>` : ""}
      </div>
      ${groupsHtml}
    </section>`;
  }

  const lineageHtml = primaryDetail?.rel_works?.length
    ? renderRelatedWorksSection(primaryDetail.rel_works, `《${primaryDetail.t}》的相关作品`, primaryDetail.offers)
    : "";

  const extIdLabel = rel.extId
    ? (rel.store === "steam"
      ? (String(rel.extId).startsWith("b:") ? `Bundle ${String(rel.extId).slice(2)}` : `AppID ${rel.extId}`)
      : (rel.store === "nintendo_eshop" && /^0[14]00[0-9a-f]{12}$/i.test(String(rel.extId)) ? `编号 ${String(rel.extId).toUpperCase()}` : rel.extId))
    : "";
  const isSw2Detail = rel.store === "nintendo_eshop" && (/^0400[0-9a-f]{12}$/i.test(String(rel.extId || "")) || (rel.systems || []).includes("Nintendo Switch 2"));
  const minDetailStoreYr = isSw2Detail ? 2025 : (STORE_MIN_LAUNCH_YEAR[rel.store] || 0);
  const rawOffYr = primaryMatchOff?.year != null ? Number(primaryMatchOff.year) : null;
  const safeOffYr = rawOffYr && (!minDetailStoreYr || rawOffYr >= minDetailStoreYr) ? rawOffYr : null;
  const rawRelYrD = rel.year != null ? Number(rel.year) : null;
  const safeRelYrD = rawRelYrD && (!minDetailStoreYr || rawRelYrD >= minDetailStoreYr) ? rawRelYrD : null;
  const effRelYear = safeOffYr || safeRelYrD || null;
  const rawOffDate = primaryMatchOff?.date ? String(primaryMatchOff.date).replace(/T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?$/i, "") : "";
  const safeOffDate = rawOffDate && (!minDetailStoreYr || (/^\d{4}/.test(rawOffDate) && Number(rawOffDate.slice(0, 4)) >= minDetailStoreYr)) ? rawOffDate : "";
  const rawPrimaryEdDate = primaryEdTuple?.[3] ? String(primaryEdTuple[3]).replace(/T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?$/i, "") : "";
  const safePrimaryEdDate = rawPrimaryEdDate
    && (!minDetailStoreYr || (/^\d{4}/.test(rawPrimaryEdDate) && Number(rawPrimaryEdDate.slice(0, 4)) >= minDetailStoreYr))
    && (!effRelYear || (/^\d{4}/.test(rawPrimaryEdDate) && Number(rawPrimaryEdDate.slice(0, 4)) === Number(effRelYear)))
    ? rawPrimaryEdDate
    : "";
  const relDateShow = safeOffDate
    || safePrimaryEdDate
    || (effRelYear ? String(effRelYear) : "年份不详");
  const relDevShow = dedupCaseInsensitiveList(primaryMatchOff?.devs ?? primaryDetail?.devs).slice(0, 3).join("、");
  const relPubShow = primaryMatchOff?.pub || dedupCaseInsensitiveList(primaryDetail?.pubs).slice(0, 2).join("、") || "";
  const relLangShow = primaryMatchOff ? formatOfferLangSummary(primaryMatchOff) : "";
  const relMpLine = formatOfferMpLine(primaryMatchOff, rel.mpPacked);
  const swHexTidCount = rel.store === "nintendo_eshop"
    ? new Set(
        (primaryDetail?.offers ?? [])
          .filter(o => o.store === "nintendo_eshop" && o.role !== "included_work" && o.kind !== "bundle")
          .map(o => String(o.ext || "").toLowerCase())
          .filter(x => /^0[14]00[0-9a-f]{12}$/.test(x))
      ).size
    : 0;
  const relEdIdentity = [
    editionLabel || "",
    swHexTidCount > 1 ? "多编号发行版本（各编号单列商店页和支持语言）" : "",
  ].filter(Boolean).join(" · ");
  const relLineageCtx = primaryDetail || rel.addonHostIds?.length
    ? buildWorkLineageContextHtml(primaryDetail, primaryWork, primaryWork?.id || "", rel.kind, hostIds)
    : { topBadgesHtml: "", kvRowsHtml: "" };

  let swRegStoreLinksHtml = "";
  let swRegScopeLine = "";
  if (rel.store === "nintendo_eshop" && rel.extId) {
    const spSw = MULTISTORE_PRICES?.switch?.[String(rel.extId)];
    const effSwNsuids = {
      hk: primaryMatchOff?.nsuids?.hk || spSw?.[10] || null,
      jp: primaryMatchOff?.nsuids?.jp || spSw?.[11] || null,
      us: primaryMatchOff?.nsuids?.us || spSw?.[12] || null,
      eu: primaryMatchOff?.nsuids?.eu || spSw?.[13] || null,
    };
    const isHexTidSw = /^0[14]00[0-9a-f]{12}$/i.test(String(rel.extId));
    const swHasHk = Boolean(effSwNsuids.hk || spSw?.[1] != null);
    const swHasJp = Boolean(effSwNsuids.jp || spSw?.[4] != null);
    const swHasUs = Boolean(effSwNsuids.us || spSw?.[7] != null);
    const swHasEu = Boolean(effSwNsuids.eu);
    const swBtns = [];
    if (effSwNsuids.hk) {
      swBtns.push(`<a class="badge badge-steam-link" href="${esc(nintendoEcUrl("HK", "zh", effSwNsuids.hk))}" target="_blank" rel="noopener noreferrer">港服 eShop ↗</a>`);
    } else if (swHasHk && isHexTidSw) {
      swBtns.push(`<a class="badge badge-steam-link" href="${esc(`https://ec.nintendo.com/apps/${String(rel.extId).toLowerCase()}/HK`)}" target="_blank" rel="noopener noreferrer">港服 eShop ↗</a>`);
    }
    if (effSwNsuids.jp) {
      swBtns.push(`<a class="badge badge-steam-link" href="${esc(`https://store-jp.nintendo.com/item/software/D${effSwNsuids.jp}`)}" target="_blank" rel="noopener noreferrer">日服商店 ↗</a>`);
    } else if (swHasJp && isHexTidSw) {
      swBtns.push(`<a class="badge badge-steam-link" href="${esc(`https://ec.nintendo.com/apps/${String(rel.extId).toLowerCase()}/JP`)}" target="_blank" rel="noopener noreferrer">日服商店 ↗</a>`);
    }
    if (effSwNsuids.us && /^700\d{11}$/.test(String(effSwNsuids.us))) {
      swBtns.push(`<a class="badge badge-steam-link" href="${esc(`https://www.nintendo.com/us/pos-redirect/${effSwNsuids.us}/?c=US&l=en`)}" target="_blank" rel="noopener noreferrer">美服 eShop ↗</a>`);
    } else if (swHasUs && isHexTidSw) {
      swBtns.push(`<a class="badge badge-steam-link" href="${esc(`https://ec.nintendo.com/apps/${String(rel.extId).toLowerCase()}/US`)}" target="_blank" rel="noopener noreferrer">美服 eShop ↗</a>`);
    }
    if (effSwNsuids.eu && /^700\d{11}$/.test(String(effSwNsuids.eu))) {
      swBtns.push(`<a class="badge badge-steam-link" href="${esc(`https://www.nintendo-europe.com/redirect/?nsuid=${effSwNsuids.eu}&country=GB&language=en`)}" target="_blank" rel="noopener noreferrer">欧服 eShop ↗</a>`);
    }
    swRegStoreLinksHtml = swBtns.join("");
    if (swHasHk || swHasJp || swHasUs || swHasEu) {
      const presentRegs = [];
      const missingRegs = [];
      if (swHasHk) presentRegs.push("中国香港（港服）");
      else missingRegs.push("港服");
      if (swHasJp) presentRegs.push("日本（日服）");
      else missingRegs.push("日服");
      if (swHasUs) presentRegs.push("美国（美服）");
      else missingRegs.push("美服");
      if (swHasEu) presentRegs.push("欧洲（欧服）");
      swRegScopeLine = presentRegs.join(" · ") + (missingRegs.length ? `（${missingRegs.join("、")}商店链接暂未收录）` : (swHasEu ? "（港日美欧四服同编号）" : "（港日美三服同编号）"));
    }
  }

  document.title = `${rel.name} · 游戏数据库`;
  const relFallbackList = lastListHash.startsWith("#release") ? "#releases" : lastListHash;
  const relTargetBack = ROUTE_STACK.length >= 2 ? ROUTE_STACK[ROUTE_STACK.length - 2] : relFallbackList;
  const relKnownCcu = relSteamAid && LIVE_CCU_BY_AID.has(relSteamAid) ? LIVE_CCU_BY_AID.get(relSteamAid) : null;
  const willFetchBgRelCcu = seq !== SUPPRESS_BG_LIVE_SEQ && needBgSteamRelCcu && Boolean(relSteamAid);
  const nextRelHtml = `
    <div class="detail-back-bar">
      <div class="detail-back-links">
        <a href="${esc(relTargetBack)}">← 返回上一页</a>
        ${primaryWork ? `<span style="margin:0 8px;color:#cbd5e1">|</span><a class="detail-back-work-link" href="#work?id=${encodeURIComponent(primaryWork.id)}">查看《${esc(primaryWork.title)}》作品页 →</a>` : ""}
      </div>
      ${relKnownCcu != null && relKnownCcu > 0 ? `<span class="live-ccu-badge"><span class="live-ccu-dot"></span>当前在线 ${fmtNum(relKnownCcu)} 人</span>` : ""}
    </div>
    <div class="detail-hero">
      ${renderHeroCoverBoxHtml(rel.cov, rel.name, primaryDetail || primaryWork, primaryDetail?.cov || primaryWork?.cov)}
      <div class="detail-main-info">
        <div style="margin-bottom:6px;display:flex;gap:6px;flex-wrap:wrap;align-items:center">
          <span class="badge ${kindCls}">${esc(kindLbl)}</span>
          ${relLineageCtx.topBadgesHtml}
          ${renderReleaseNaturePillsHtml(primaryMatchOff?.rtax || rel.rtaxMask || 0, false)}
          ${isComp && !((primaryMatchOff?.rtax || rel.rtaxMask || 0) & 16) ? `<span class="badge badge-lineage">多作品合集</span>` : ""}
          <span class="badge badge-subtle">${esc(storeName)}</span>
          ${editionLabel ? `<span class="badge badge-ver">${esc(editionLabel)}</span>` : ""}
        </div>
        <h1>${esc(rel.name)}</h1>
        ${(rel.secName || primaryMatchOff?.sec) && (rel.secName || primaryMatchOff?.sec) !== rel.name ? `<p class="detail-subtitles">${esc(rel.secName || primaryMatchOff?.sec)}</p>` : ""}
        <div class="detail-badges">
          ${ownBadge}
          <span class="rel-live-store-pill">${stPill}</span>
          ${rel.deck === "verified" ? `<span class="badge badge-deck" data-deck-badge="1">Steam Deck 已验证</span>` : rel.deck === "playable" ? `<span class="badge badge-subtle" data-deck-badge="1">Steam Deck 可玩</span>` : ""}
          ${rel.spct != null ? `<span class="badge badge-subtle" data-steam-rev-badge="1">Steam 好评率 ${rel.spct}%（${fmtNum(rel.scnt)} 篇评测）</span>` : ""}
          ${swRegStoreLinksHtml || (rel.url ? `<a class="badge badge-steam-link" href="${esc(rel.url)}" target="_blank" rel="noopener noreferrer">前往商店页 ↗</a>` : "")}
        </div>
        <dl class="kv-grid">
          <div><dt>发售商店</dt><dd>${esc(storeName)}${extIdLabel ? ` · ${esc(extIdLabel)}` : ""}</dd></div>
          <div><dt>发行日期</dt><dd>${esc(relDateShow)}</dd></div>
          <div><dt>支持系统</dt><dd>${esc(rel.systems.join(" · ") || "系统不详")}</dd></div>
          ${relDevShow ? `<div><dt>开发团队</dt><dd>${esc(relDevShow)}</dd></div>` : ""}
          ${relPubShow ? `<div><dt>本版本发行方</dt><dd>${esc(relPubShow)}</dd></div>` : ""}
          ${relLangShow ? `<div><dt>语言支持</dt><dd>${esc(relLangShow)}</dd></div>` : ""}
          ${relLineageCtx.kvRowsHtml}
          ${swRegScopeLine ? `<div style="grid-column: 1 / -1"><dt>已收录区服</dt><dd>${esc(swRegScopeLine)}</dd></div>` : ""}
          ${relMpLine ? `<div style="grid-column: 1 / -1"><dt>多人游玩</dt><dd>${esc(relMpLine)}</dd></div>` : ""}
          ${rel.store === "gog" ? `<div style="grid-column: 1 / -1"><dt>地区限制</dt><dd>${esc(MULTISTORE_PRICES?.gog?.[String(rel.extId)]?.[0] === 4 ? "中国大陆不可购买（GOG 锁区）· 其余地区见下方各地区价格" : "以下方各地区价格为准")}</dd></div>` : ""}
          <div style="grid-column: 1 / -1"><dt>版本类型</dt><dd>${esc([pkgDesc, relEdIdentity].filter(Boolean).join(" · "))}</dd></div>
          ${relDiffNote ? `<div style="grid-column: 1 / -1"><dt>版本差异</dt><dd class="ver-diff-highlight">${esc(relDiffNote)}</dd></div>` : ""}
          <div style="grid-column: 1 / -1"><dt>收藏状态</dt><dd class="owned-kv-highlight">${esc(ownDetailLine)}</dd></div>
        </dl>
      </div>
    </div>
    <div class="detail-panels">
      ${webNavHtml}
      ${regionCardsHtml}
      ${containedWorksHtml}
      ${siblingVersionsHtml}
      ${lineageHtml}
      ${relAddonsHtml}
      ${relAwardsHtml}
    </div>
  `;
  setDetailContainerHtml(container, nextRelHtml, "renderedReleaseId", releaseId);
  container._renderedRelObj = rel;
  const initPillWrap = $(".rel-live-store-pill", container);
  if (initPillWrap) initPillWrap._lastPillHtml = stPill;

  if (willFetchBgRelCcu) {
    void fetchEdgeLiveItems([relSteamAid], true, false).then(() => {
      if (seq !== ROUTE_SEQ || container.dataset.renderedReleaseId !== releaseId) return;
      syncDetailSteamMetaInPlace(container, {
        deckVal: rel.deck,
        spct: rel.spct,
        scnt: rel.scnt,
        ccu: LIVE_CCU_BY_AID.has(relSteamAid) ? LIVE_CCU_BY_AID.get(relSteamAid) : null,
        relObj: rel,
      });
    });
  }

  const needBgMsRelFetch = rel.store === "nintendo_eshop"
    || (rel.store === "gog" && (!["cn", "us"].includes(activeRegion) || !MULTISTORE_PRICES?.gog?.[String(rel.extId)]));
  if (needBgMsRelFetch && rel.extId) {
    const beforeSig = offerInfoSig(getMultiStoreOfferInfo(rel.store, rel.extId, activeRegion, rel.saleCode));
    void (async () => {
      if (rel.store === "nintendo_eshop") await refreshSwitchDetail([rel.extId]);
      else await fetchEdgeMultiStoreItems(rel.store, [rel.extId], false);
      if (seq !== ROUTE_SEQ) return;
      const afterSig = offerInfoSig(getMultiStoreOfferInfo(rel.store, rel.extId, activeRegion, rel.saleCode));
      if (afterSig !== beforeSig) {
        const pillWrap = $(".rel-live-store-pill", container);
        if (pillWrap) pillWrap.innerHTML = releaseStoreBadgeHtml(rel, false);
        const gridEl = $(".ms-reg-price-grid", container);
        if (gridEl) gridEl.innerHTML = renderMultiStoreFourRegionCardsInnerHtml(rel.store, rel.extId, rel.saleCode);
      }
    })();
  }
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

/* ==================== MODULE I: 6-FACET TAXONOMY ATLAS (#taxonomy) & TAG DETAIL (#tag) ==================== */

let TAXONOMY = null;
let TAXONOMY_PROMISE = null;
const TAXON_BY_ID = new Map();
const TAXON_BY_NUM = new Map();
const TAXON_CHILDREN = new Map();
const TAXON_RELS_BY_ID = new Map();
const TAXON_ALIAS_TO_ID = new Map();
const FACET_BY_ID = new Map();
const REL_WORK_SETS = new Map();
const REL_OFFER_CNTS = new Map();

const FACET_CHIP_PREFIX = {
  gameplay: "类型",
  perspective: "视角",
  structure: "结构",
  theme: "题材",
  device: "游玩方式",
  form: "版本形态",
};

// Hidden colloquial/broad search helper terms (never shown as official visible aliases)
const TAXON_HIDDEN_SEARCH_TERMS = {
  "struct.roguelite_run": ["roguelike", "肉鸽", "轻度肉鸽"],
  "struct.traditional_roguelike": ["肉鸽", "传统肉鸽"],
  "action.bullet_heaven": ["割草幸存者", "肉鸽割草"],
  "visual_novel": ["galgame", "avg"],
  "action": ["act"],
  "rpg.arpg": ["diablo-like", "暗黑类"],
};

const TAX_SRC_NAMES = [
  [256, "人工整理"],
  [1, "Thinky / IFDB"],
  [2, "Wikidata 资料库"],
  [4, "VNDB 非剧透标签"],
  [8, "IGDB 游戏数据库"],
  [16, "任天堂 / GOG 官方分类"],
  [64, "历届入选记录"],
  [32, "Steam 开发者官方分类"],
  [128, "版本 / 多人模式"],
];

const RTAX_BIT_DEFS = [
  [2, "rel.remaster_edition", "高清复刻版", "is-remaster"],
  [4, "rel.nextgen_upgrade", "次世代增强版", "is-nextgen"],
];
const RTAX_BIT_BY_ID = new Map(RTAX_BIT_DEFS.map(([bit, id]) => [id, bit]));

const WORK_REDUNDANT_MP_DEVS = new Set([
  "dev.single_player", "dev.couch_coop", "dev.couch_vs",
  "dev.lan_wireless", "dev.online_coop", "dev.online_vs", "dev.coop_mandatory",
]);

function formatTaxSourcesTooltip(mask) {
  if (!mask) return "";
  const names = [];
  for (const [bit, label] of TAX_SRC_NAMES) {
    if (mask & bit) names.push(label);
  }
  return names.length ? `收录依据：${names.join(" · ")}` : "";
}

function initTaxonomyIndex(taxData) {
  TAXONOMY = taxData || null;
  TAXON_BY_ID.clear();
  TAXON_BY_NUM.clear();
  TAXON_CHILDREN.clear();
  TAXON_RELS_BY_ID.clear();
  TAXON_ALIAS_TO_ID.clear();
  FACET_BY_ID.clear();
  REL_WORK_SETS.clear();
  REL_OFFER_CNTS.clear();
  if (!taxData) return;

  for (const f of (taxData.facets || [])) {
    FACET_BY_ID.set(f.id, f);
  }
  for (const [rtid, widArr] of Object.entries(taxData.rel_works || {})) {
    REL_WORK_SETS.set(rtid, new Set(Array.isArray(widArr) ? widArr : []));
  }
  for (const [rtid, cntPair] of Object.entries(taxData.rel_offer_counts || {})) {
    REL_OFFER_CNTS.set(rtid, Array.isArray(cntPair) ? cntPair : [0, 0]);
  }
  for (const raw of (taxData.nodes || [])) {
    const [numId, id, facet, parentId, nameZh, nameEn, shortZh, summaryZh, criteriaZh, notIncZh, aliases, isRelOnly, totalCnt, mainCnt, ownCnt, repWids] = raw;
    const node = {
      numId, id, facet, parentId: parentId || null,
      depth: parentId ? 2 : 1,
      nameZh, nameEn, shortZh,
      summaryZh, criteriaZh, notIncZh,
      aliases: aliases || [],
      isRelOnly: Boolean(isRelOnly),
      totalCnt: totalCnt || 0,
      mainCnt: mainCnt || 0,
      ownCnt: ownCnt || 0,
      repWids: repWids || [],
    };
    TAXON_BY_ID.set(id, node);
    TAXON_BY_NUM.set(numId, node);
    if (parentId) {
      if (!TAXON_CHILDREN.has(parentId)) TAXON_CHILDREN.set(parentId, []);
      TAXON_CHILDREN.get(parentId).push(node);
    }
    const keys = [id, nameZh, shortZh, nameEn, ...(aliases || [])];
    for (const k of keys) {
      const nk = normSearch(k);
      if (nk && !TAXON_ALIAS_TO_ID.has(nk)) TAXON_ALIAS_TO_ID.set(nk, id);
    }
  }
  for (const [fid, tid, rkind, noteZh] of (taxData.relations || [])) {
    if (!TAXON_RELS_BY_ID.has(fid)) TAXON_RELS_BY_ID.set(fid, []);
    TAXON_RELS_BY_ID.get(fid).push({ targetId: tid, relKind: rkind, noteZh });
  }
}

function backfillWorksTaxonomy(worksIter) {
  if (!worksIter || TAXON_BY_NUM.size === 0) return false;
  let filledAny = false;
  for (const w of worksIter) {
    if (!w || (w.taxSet && w.taxSet.size > 0) || !Array.isArray(w._rawTaxNums)) continue;
    const taxSet = new Set();
    const primaryPlay = [];
    let hasExplicitPrimary = false;
    for (const rawNum of w._rawTaxNums) {
      const isPri = rawNum < 0;
      const node = TAXON_BY_NUM.get(Math.abs(rawNum));
      if (!node) continue;
      taxSet.add(node.id);
      if (node.parentId) taxSet.add(node.parentId);
      if (isPri) {
        hasExplicitPrimary = true;
        if (node.facet === "gameplay" && primaryPlay.length < 2) primaryPlay.push(node);
      }
    }
    if (w.tier === "specialist_vn") {
      taxSet.add("visual_novel");
      taxSet.add("persp.text_sprite");
      if (!hasExplicitPrimary && !primaryPlay.length) {
        const vnN = TAXON_BY_ID.get("visual_novel");
        if (vnN) primaryPlay.push(vnN);
      }
    }
    const mpBits = (w.mpPacked || 0) & 0xfff;
    if (mpBits & MP_BITS.SINGLE) taxSet.add("dev.single_player");
    if (mpBits & MP_BITS.LOCAL_COOP) taxSet.add("dev.couch_coop");
    if (mpBits & MP_BITS.LOCAL_VS) taxSet.add("dev.couch_vs");
    if (mpBits & MP_BITS.LAN_WIRELESS) taxSet.add("dev.lan_wireless");
    if (mpBits & MP_BITS.ONLINE_COOP) taxSet.add("dev.online_coop");
    if (mpBits & MP_BITS.ONLINE_VS) taxSet.add("dev.online_vs");
    if (mpBits & MP_BITS.COOP_MANDATORY) taxSet.add("dev.coop_mandatory");
    w.taxSet = taxSet;
    if (primaryPlay.length) w.genres = primaryPlay.map(n => n.shortZh);
    w._search = null;
    filledAny = true;
  }
  return filledAny;
}

async function ensureTaxonomyLoaded() {
  if (TAXONOMY && TAXON_BY_ID.size > 0) return TAXONOMY;
  if (!TAXONOMY_PROMISE) {
    TAXONOMY_PROMISE = loadJson("./data/taxonomy.json", 15000)
      .then(data => {
        if (!data || typeof data !== "object" || !Array.isArray(data.nodes) || !data.nodes.length) {
          throw new Error("invalid taxonomy payload");
        }
        initTaxonomyIndex(data);
        // Backfill already-hydrated works if taxonomy.json had failed during initial boot
        if ((ALL_WORKS.length || BOOT_WORKS_SUBSET?.length) && TAXON_BY_NUM.size > 0) {
          backfillWorksTaxonomy(new Set([...ALL_WORKS, ...(BOOT_WORKS_SUBSET || [])]));
        }
        const fGenreSel = $("#f-genre");
        if (fGenreSel) fGenreSel.innerHTML = buildTaxonSelectOptionsHtml("main_cnt", "全部分类");
        const collTagSel = $("#coll-tag");
        if (collTagSel) collTagSel.innerHTML = buildTaxonSelectOptionsHtml("own_cnt", "全部分类");
        return TAXONOMY;
      })
      .catch(() => {
        TAXONOMY_PROMISE = null;
        return null;
      });
  }
  return TAXONOMY_PROMISE;
}

function resolveTaxonFilterKey(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (TAXON_BY_ID.has(s)) return s;
  const hit = TAXON_ALIAS_TO_ID.get(normSearch(s));
  return hit || s;
}

function matchesWorkTaxon(w, key) {
  if (!w || !key) return false;
  if (REL_WORK_SETS.has(key)) return REL_WORK_SETS.get(key).has(w.id);
  const mapped = TAXON_ALIAS_TO_ID.get(normSearch(key));
  if (mapped && REL_WORK_SETS.has(mapped)) return REL_WORK_SETS.get(mapped).has(w.id);
  if (w.taxSet && w.taxSet.size > 0) {
    if (w.taxSet.has(key)) return true;
    if (mapped && w.taxSet.has(mapped)) return true;
  }
  return Array.isArray(w.genres) && w.genres.includes(key);
}

function buildTaxonSelectOptionsHtml(countField = "mainCnt", emptyLabel = "全部分类") {
  if (!TAXONOMY?.nodes?.length) return `<option value="">${esc(emptyLabel)}</option>`;
  const cntKey = countField === "own_cnt" ? "ownCnt" : countField === "total_cnt" ? "totalCnt" : "mainCnt";
  const parts = [`<option value="">${esc(emptyLabel)}</option>`];

  // 1. Gameplay 2-level hierarchy
  const playParents = [...TAXON_BY_ID.values()].filter(n => n.facet === "gameplay" && n.depth === 1 && !n.isRelOnly);
  const playOpts = [];
  for (const p of playParents) {
    const pc = p[cntKey] || 0;
    if (pc > 0) playOpts.push(`<option value="${esc(p.id)}">${esc(p.nameZh)} (${fmtNum(pc)} 部)</option>`);
    for (const ch of (TAXON_CHILDREN.get(p.id) || [])) {
      const cc = ch[cntKey] || 0;
      if (cc > 0) playOpts.push(`<option value="${esc(ch.id)}">　├ ${esc(ch.nameZh)} (${fmtNum(cc)} 部)</option>`);
    }
  }
  if (playOpts.length) parts.push(`<optgroup label="游戏类型（选大类自动包含细分类型）">${playOpts.join("")}</optgroup>`);

  // 2. Remaining five intrinsic categories (including `rel.remaster_edition` and `rel.nextgen_upgrade` under form)
  const extraFacets = [
    ["perspective", "游戏视角"],
    ["structure", "游戏结构"],
    ["theme", "题材风格"],
    ["device", "游玩方式"],
    ["form", "版本形态"],
  ];
  for (const [fid, fTitle] of extraFacets) {
    const items = [...TAXON_BY_ID.values()].filter(n => n.facet === fid && (n[cntKey] || 0) > 0);
    if (items.length) {
      parts.push(`<optgroup label="${esc(fTitle)}">${items.map(n => `<option value="${esc(n.id)}">${esc(n.nameZh)} (${fmtNum(n[cntKey])} 部)</option>`).join("")}</optgroup>`);
    }
  }
  return parts.join("");
}

function renderReleaseNaturePillsHtml(rtaxMask, compact = false) {
  const m = Number(rtaxMask || 0);
  if (!m) return "";
  const out = [];
  for (const [bit, tid, fallbackLbl, cls] of RTAX_BIT_DEFS) {
    if (!(m & bit)) continue;
    const node = TAXON_BY_ID.get(tid);
    const lbl = node ? node.shortZh : fallbackLbl;
    const tip = node ? `${node.nameZh}：${node.summaryZh}` : lbl;
    out.push(`<a class="rel-nature-pill${cls ? ` ${cls}` : ""}" href="#tag?id=${encodeURIComponent(tid)}" title="${esc(tip)}">${esc(lbl)}</a>`);
  }
  return out.join("");
}

function renderWorkTaxonomyPanelHtml(detail, summary) {
  const rawTax = Array.isArray(detail?.tax) ? detail.tax : [];
  const entries = [];
  const seen = new Set();
  for (const item of rawTax) {
    const [numId, smask = 0, isPri = 0] = item;
    const node = TAXON_BY_NUM.get(numId);
    if (!node || node.isRelOnly) continue;
    seen.add(node.id);
    entries.push({ node, smask, isPri: Boolean(isPri) });
  }
  if (!entries.length && summary?.taxSet?.size) {
    for (const tid of summary.taxSet) {
      const node = TAXON_BY_ID.get(tid);
      if (node && !node.isRelOnly) {
        seen.add(node.id);
        entries.push({ node, smask: 0, isPri: false });
      }
    }
  }

  const wid = summary?.id || "";
  const hasRemasterEd = Boolean(wid && REL_WORK_SETS.get("rel.remaster_edition")?.has(wid));
  const hasNextgenEd = Boolean(wid && REL_WORK_SETS.get("rel.nextgen_upgrade")?.has(wid));
  if (!entries.length && !hasRemasterEd && !hasNextgenEd) return "";

  const playEntries = entries.filter(e => e.node.facet === "gameplay");
  const playGroups = new Map();
  const playOrder = [];
  for (const e of playEntries) {
    const pid = e.node.parentId || e.node.id;
    if (!playGroups.has(pid)) {
      playGroups.set(pid, { parent: TAXON_BY_ID.get(pid) || e.node, leaves: [], selfEntry: null, hasPrimary: false });
      playOrder.push(pid);
    }
    const g = playGroups.get(pid);
    if (e.isPri) g.hasPrimary = true;
    if (e.node.parentId) g.leaves.push(e);
    else g.selfEntry = e;
  }
  playOrder.sort((a, b) => Number(playGroups.get(b).hasPrimary) - Number(playGroups.get(a).hasPrimary));
  const filteredPlayOrder = playOrder.length > 1
    ? playOrder.filter(pid => {
        const g = playGroups.get(pid);
        return !(!g.leaves.length && !g.hasPrimary && (pid === "adventure" || pid === "action"));
      })
    : playOrder;
  const effPlayOrder = filteredPlayOrder.length ? filteredPlayOrder : playOrder;

  const renderPlayBranch = (pid, isSec) => {
    const g = playGroups.get(pid);
    const tierNote = isSec ? "兼有玩法要素" : "核心玩法类型";
    if (!g.leaves.length) {
      const sm = g.selfEntry?.smask || 0;
      const tip = [tierNote, g.parent.summaryZh, formatTaxSourcesTooltip(sm)].filter(Boolean).join("\n");
      return `<a class="tax-chip${g.hasPrimary ? " is-primary" : " is-secondary"}" href="#tag?id=${encodeURIComponent(g.parent.id)}" title="${esc(tip)}">${esc(g.parent.nameZh)}</a>`;
    }
    const leafLinks = g.leaves.map(le => {
      const lNote = le.isPri ? "核心玩法类型" : "兼有玩法要素";
      const tip = [lNote, le.node.summaryZh, formatTaxSourcesTooltip(le.smask)].filter(Boolean).join("\n");
      return `<a class="tax-chip is-inline-leaf${le.isPri ? " is-primary" : ""}" href="#tag?id=${encodeURIComponent(le.node.id)}" title="${esc(tip)}">${esc(le.node.nameZh)}</a>`;
    }).join(`<span class="wtax-dot">·</span>`);
    return `<span class="wtax-play-branch${g.hasPrimary ? " has-primary" : " is-secondary"}">` +
      `<a class="wtax-parent-link" href="#tag?id=${encodeURIComponent(g.parent.id)}" title="${esc(g.parent.summaryZh)}">${esc(g.parent.nameZh)}</a>` +
      `<span class="wtax-sep">›</span>${leafLinks}</span>`;
  };

  let playHtml = "";
  if (effPlayOrder.length) {
    const priBranches = effPlayOrder.filter(pid => playGroups.get(pid).hasPrimary);
    const secBranches = effPlayOrder.filter(pid => !playGroups.get(pid).hasPrimary);
    if (priBranches.length && secBranches.length) {
      playHtml = priBranches.map(pid => renderPlayBranch(pid, false)).join("")
        + `<span class="wtax-sec-sep" title="以下为兼有或次要玩法元素">兼有</span>`
        + secBranches.map(pid => renderPlayBranch(pid, true)).join("");
    } else {
      playHtml = effPlayOrder.map(pid => renderPlayBranch(pid, !playGroups.get(pid).hasPrimary)).join("");
    }
  } else {
    playHtml = `<span class="tax-chip-muted">暂无细分类型记录</span>`;
  }

  const persps = entries.filter(e => e.node.facet === "perspective");
  const structs = entries.filter(e => e.node.facet === "structure");
  const themes = entries.filter(e => e.node.facet === "theme");
  const specialDevs = entries.filter(e => e.node.facet === "device" && !WORK_REDUNDANT_MP_DEVS.has(e.node.id));
  const forms = entries.filter(e => e.node.facet === "form");

  const chipHtml = (e, extraCls = "") => {
    const tip = [e.node.summaryZh, formatTaxSourcesTooltip(e.smask)].filter(Boolean).join("\n");
    return `<a class="tax-chip${extraCls ? ` ${extraCls}` : ""}" href="#tag?id=${encodeURIComponent(e.node.id)}" title="${esc(tip)}">${esc(e.node.nameZh)}</a>`;
  };

  const rows = [
    `<div class="wtax-row"><span class="wtax-label">游戏类型</span><div class="wtax-chips">${playHtml}</div></div>`,
  ];
  if (persps.length) {
    rows.push(`<div class="wtax-row"><span class="wtax-label">游戏视角</span><div class="wtax-chips">${persps.map(e => chipHtml(e)).join("")}</div></div>`);
  }
  if (structs.length) {
    rows.push(`<div class="wtax-row"><span class="wtax-label">游戏结构</span><div class="wtax-chips">${structs.map(e => chipHtml(e)).join("")}</div></div>`);
  }
  if (themes.length) {
    rows.push(`<div class="wtax-row"><span class="wtax-label">题材风格</span><div class="wtax-chips">${themes.map(e => chipHtml(e)).join("")}</div></div>`);
  }
  const extraLineageChips = [];
  if (hasRemasterEd) {
    const remNode = TAXON_BY_ID.get("rel.remaster_edition");
    const tStr = `${detail?.t || ""} ${detail?.en || ""}`;
    const isSelfRemaster = /\b(?:remaster(?:ed)?|hd\s+remaster|hd\s+edition|hd\s+collection|reforged)\b|复刻|復刻/i.test(tStr);
    const remLbl = isSelfRemaster ? "高清复刻版" : "含高清复刻版";
    extraLineageChips.push(`<a class="tax-chip is-lineage" href="#tag?id=rel.remaster_edition" title="${esc(remNode?.summaryZh || remLbl)}">${esc(remLbl)}</a>`);
  }
  if (hasNextgenEd) {
    const ngNode = TAXON_BY_ID.get("rel.nextgen_upgrade");
    extraLineageChips.push(`<a class="tax-chip is-lineage" href="#tag?id=rel.nextgen_upgrade" title="${esc(ngNode?.summaryZh || "含次世代增强版")}">含次世代增强版</a>`);
  }
  if (specialDevs.length) {
    rows.push(`<div class="wtax-row"><span class="wtax-label">专用外设</span><div class="wtax-chips">${specialDevs.map(e => chipHtml(e, "is-device")).join("")}</div></div>`);
  }
  if (forms.length || extraLineageChips.length) {
    const formChips = [
      ...forms.map(e => chipHtml(e, (e.node.id === "form.expanded_work" || e.node.id === "form.remake_work") ? "is-lineage" : "is-form")),
      ...extraLineageChips,
    ].join("");
    rows.push(`<div class="wtax-row"><span class="wtax-label">版本形态</span><div class="wtax-chips">${formChips}</div></div>`);
  }
  return `<div class="work-taxonomy-panel" aria-label="分类标签">${rows.join("")}</div>`;
}

async function renderTaxonomyAtlasView(params, seq = ROUTE_SEQ) {
  const container = $("#taxonomy-container");
  if (!TAXONOMY || TAXON_BY_ID.size === 0) {
    container.innerHTML = `<div class="empty-state">正在加载分类目录…</div>`;
    await ensureTaxonomyLoaded();
    if (seq !== ROUTE_SEQ) return;
  }
  if (!TAXONOMY || TAXON_BY_ID.size === 0) {
    container.innerHTML = `<div class="empty-state">分类目录加载失败，请检查网络后 <button type="button" class="btn-facets" style="margin-left:8px" data-retry-route="1">重新加载</button></div>`;
    container.querySelector("[data-retry-route]")?.addEventListener("click", () => void route(true));
    return;
  }
  lastListHash = "#taxonomy";
  document.title = "分类目录 · 游戏数据库";
  const cov = TAXONOMY.coverage || {};
  const initQ = params.get("q") || "";

  const allNodes = [...TAXON_BY_ID.values()];
  const playParents = allNodes.filter(n => n.facet === "gameplay" && n.depth === 1 && !n.isRelOnly);

  const renderSections = (qRaw) => {
    const q = normSearch(qRaw);
    const matchesNode = (n) => {
      if (!q) return true;
      const extraTerms = TAXON_HIDDEN_SEARCH_TERMS[n.id] || [];
      const hay = normSearch([n.id, n.nameZh, n.nameEn, n.shortZh, n.summaryZh, ...(n.aliases || []), ...extraTerms].join(" "));
      return hay.includes(q);
    };

    let matchedL1Cnt = 0;
    let matchedL2Cnt = 0;
    const playCardsHtml = playParents.map(p => {
      const children = TAXON_CHILDREN.get(p.id) || [];
      const pMatch = matchesNode(p);
      const matchedChildren = q ? children.filter(matchesNode) : children;
      if (q && !pMatch && !matchedChildren.length) return "";
      const shownChildren = q && !pMatch ? matchedChildren : children;
      matchedL1Cnt += 1;
      matchedL2Cnt += shownChildren.length;
      return `<article class="tax-l1-card">
        <div class="tax-l1-top">
          <div>
            <a class="tax-l1-title" href="#tag?id=${encodeURIComponent(p.id)}">${esc(p.nameZh)}</a>
            <span class="tax-l1-en">${esc(p.nameEn)}</span>
          </div>
          <span class="tax-l1-cnt" title="全库收录作品数（已收藏 ${fmtNum(p.ownCnt)} 部）">${fmtNum(p.totalCnt)} 部</span>
        </div>
        <p class="tax-l1-summary">${esc(p.summaryZh)}</p>
        ${shownChildren.length ? `<div class="tax-children-pills">${shownChildren.map(c =>
          `<a class="tax-sub-pill" href="#tag?id=${encodeURIComponent(c.id)}" title="${esc(c.summaryZh)}">${esc(c.nameZh)} <small>${fmtNum(c.totalCnt)}</small></a>`
        ).join("")}</div>` : ""}
      </article>`;
    }).filter(Boolean).join("");

    const renderFlatFacet = (facetId) => {
      const fMeta = FACET_BY_ID.get(facetId);
      const nodes = allNodes.filter(n => n.facet === facetId).filter(matchesNode);
      if (!nodes.length) return "";
      const title = fMeta?.name_zh || facetId;
      const en = fMeta?.name_en || "";
      const desc = fMeta?.desc_zh || "";
      return `<section class="tax-facet-sec">
        <div class="tax-facet-head">
          <div>
            <h3>${esc(title)} <span class="tax-facet-en">${esc(en)}</span></h3>
            <p class="tax-facet-desc">${esc(desc)}</p>
          </div>
          <span style="font-size:0.78rem;color:#64748b">共 ${nodes.length} 项</span>
        </div>
        <div class="tax-flat-grid">
          ${nodes.map(n => {
            const offCnt = n.isRelOnly ? (REL_OFFER_CNTS.get(n.id)?.[0] || 0) : 0;
            const cntLbl = n.isRelOnly && offCnt > 0
              ? `${fmtNum(n.totalCnt)} 部作品 · ${fmtNum(offCnt)} 条商品记录`
              : `${fmtNum(n.totalCnt)} 部`;
            return `<a class="tax-flat-card" href="#tag?id=${encodeURIComponent(n.id)}">
              <div class="tax-flat-card-top">
                <strong>${esc(n.nameZh)}</strong>
                <span class="tax-flat-cnt">${cntLbl}</span>
              </div>
              <p>${esc(n.summaryZh)}</p>
            </a>`;
          }).join("")}
        </div>
      </section>`;
    };

    const gpFacet = FACET_BY_ID.get("gameplay");
    const gpCntText = q
      ? `匹配 ${matchedL1Cnt} 个一级大类 · ${matchedL2Cnt} 个细分类型`
      : `${matchedL1Cnt} 个一级大类 · ${matchedL2Cnt} 个细分类型`;
    const gpSec = playCardsHtml ? `<section class="tax-facet-sec">
      <div class="tax-facet-head">
        <div>
          <h3>${esc(gpFacet?.name_zh || "游戏类型")} <span class="tax-facet-en">${esc(gpFacet?.name_en || "Genre")}</span></h3>
          <p class="tax-facet-desc">${esc(gpFacet?.desc_zh || "")}</p>
        </div>
        <span style="font-size:0.78rem;color:#64748b">${gpCntText}</span>
      </div>
      <div class="tax-l1-grid">${playCardsHtml}</div>
    </section>` : "";

    const perspSec = renderFlatFacet("perspective");
    const structSec = renderFlatFacet("structure");
    const themeSec = renderFlatFacet("theme");
    const devSec = renderFlatFacet("device");
    const formSec = renderFlatFacet("form");

    const playBlock = [gpSec, perspSec, structSec].filter(Boolean).join("");
    const natureBlock = [themeSec, devSec, formSec].filter(Boolean).join("");
    if (!playBlock && !natureBlock) {
      return `<div class="empty-state">没有找到匹配「${esc(qRaw)}」的分类标签或别称.</div>`;
    }
    return `
      ${playBlock ? `<div class="tax-group-banner"><h2>一、玩法相关分类</h2><span>按游戏类型、视角与结构分类, 可在作品库中组合筛选</span></div>${playBlock}` : ""}
      ${natureBlock ? `<div class="tax-group-banner"><h2>二、题材 / 游玩方式 / 版本形态</h2></div>${natureBlock}` : ""}
    `;
  };

  const totalGames = cov.total_games || cov.total_works || 0;
  const playPct = totalGames ? ((cov.gameplay_classified * 100) / totalGames).toFixed(1) : "0.0";
  const mainPlayPct = cov.main_total ? ((cov.main_gameplay_classified * 100) / cov.main_total).toFixed(1) : "0.0";
  const anyPct = totalGames ? (((cov.any_intrinsic_tagged || 0) * 100) / totalGames).toFixed(1) : "0.0";
  const noPlayCnt = cov.unclassified_gameplay ?? Math.max(0, totalGames - (cov.gameplay_classified || 0));

  container.innerHTML = `<div class="taxonomy-atlas">
    <div class="tax-atlas-header">
      <div class="tax-atlas-head-top">
        <div>
          <h1>游戏分类目录</h1>
          <p class="tax-atlas-lead">
            本目录设 <strong>${allNodes.length}</strong> 个标签. 可按游戏类型、视角、结构、题材风格、游玩方式及版本形态查找作品, 选择任一标签可查看释义与收录列表.
          </p>
        </div>
        <input id="tax-atlas-q" class="tax-atlas-search" type="search" value="${esc(initQ)}" placeholder="搜索分类名称、英文名或别称，如精确平台跳跃、类魂动作、高清复刻版…" autocomplete="off">
      </div>
      <div class="tax-cov-bar">
        <span class="tax-cov-item">收录游戏：<strong>${fmtNum(totalGames)}</strong> 部</span>
        <span class="tax-cov-item">已归类游戏类型：<strong>${fmtNum(cov.gameplay_classified)}</strong> 部（全部游戏 ${playPct}% · 主目录 ${mainPlayPct}%）</span>
        <span class="tax-cov-item">已归类任一标签：<strong>${fmtNum(cov.any_intrinsic_tagged || 0)}</strong> 部（${anyPct}%）</span>
        <span class="tax-cov-item">尚无玩法分类：<strong>${fmtNum(noPlayCnt)}</strong> 部</span>
        <span class="tax-cov-item">暂无任何标签：<strong>${fmtNum(cov.unclassified_games || 0)}</strong> 部</span>
        <span class="tax-cov-item">软件 / 硬件：<strong>${fmtNum(cov.non_game_entries || 0)}</strong> 项</span>
      </div>
    </div>
    <div id="tax-atlas-body" class="taxonomy-atlas">${renderSections(initQ)}</div>
  </div>`;

  const qInp = $("#tax-atlas-q");
  if (qInp) {
    qInp.addEventListener("input", () => {
      $("#tax-atlas-body").innerHTML = renderSections(qInp.value);
    });
  }
}

async function renderTagDetailView(rawTaxId, params, seq) {
  const container = $("#tag-detail-container");
  if (!TAXONOMY || TAXON_BY_ID.size === 0) {
    container.innerHTML = `<div class="empty-state">正在加载分类目录…</div>`;
    await ensureTaxonomyLoaded();
    if (seq !== ROUTE_SEQ) return;
  }
  if (!TAXONOMY || TAXON_BY_ID.size === 0) {
    container.innerHTML = `<div class="empty-state">分类目录加载失败，请检查网络后 <button type="button" class="btn-facets" style="margin-left:8px" data-retry-route="1">重新加载</button></div>`;
    container.querySelector("[data-retry-route]")?.addEventListener("click", () => void route(true));
    return;
  }
  const resolvedId = resolveTaxonFilterKey(rawTaxId);
  const node = TAXON_BY_ID.get(resolvedId);
  if (!node) {
    container.innerHTML = `<div class="empty-state">未找到对应分类标签（<code>${esc(rawTaxId)}</code>）。<a href="#taxonomy" style="margin-left:8px">返回分类目录</a></div>`;
    return;
  }

  lastListHash = location.hash || `#tag?id=${encodeURIComponent(node.id)}`;
  document.title = `${node.nameZh} (${node.nameEn}) · 分类目录 · 游戏数据库`;

  const facetMeta = FACET_BY_ID.get(node.facet);
  const parentNode = node.parentId ? TAXON_BY_ID.get(node.parentId) : null;
  const childNodes = TAXON_CHILDREN.get(node.id) || [];
  const rels = TAXON_RELS_BY_ID.get(node.id) || [];
  const tab = params.get("tab") || "all";
  const sort = params.get("sort") || "prestige";
  const pageNum = params.get("page") || "1";
  const viewMode = node.isRelOnly ? (params.get("mode") || "works") : "works";
  const offerPair = node.isRelOnly ? (REL_OFFER_CNTS.get(node.id) || [0, 0]) : [0, 0];

  const needsVnPool = viewMode === "works" && (node.totalCnt > node.mainCnt || node.id === "visual_novel" || node.id.startsWith("vn."));
  if (viewMode === "offers") {
    if (!RELEASES) {
      container.innerHTML = `<div class="empty-state">正在加载发行版本数据…</div>`;
      await ensureReleasesLoaded();
      if (seq !== ROUTE_SEQ) return;
    }
  } else {
    if (CATALOG_PARTIAL) {
      container.innerHTML = `<div class="empty-state">正在加载完整作品数据…</div>`;
      await ensureFullCatalogLoaded();
      if (seq !== ROUTE_SEQ) return;
    }
    if (needsVnPool && !VN_LOADED) {
      container.innerHTML = `<div class="empty-state">正在加载完整作品数据…</div>`;
      await ensureVnLoaded();
      if (seq !== ROUTE_SEQ) return;
    }
  }

  const facetDisp = facetMeta?.name_zh || node.facet;
  const breadcrumbHtml = `<nav class="tax-breadcrumb" aria-label="分类位置">
    <a href="#taxonomy">分类目录</a>
    <span>›</span>
    <a href="#taxonomy">${esc(facetDisp)}</a>
    ${parentNode ? `<span>›</span><a href="#tag?id=${encodeURIComponent(parentNode.id)}">${esc(parentNode.nameZh)}</a>` : ""}
    <span>›</span>
    <strong style="color:var(--ink)">${esc(node.nameZh)}</strong>
  </nav>`;

  const aliasesHtml = node.aliases?.length
    ? `<div class="tax-alias-line"><span>别称：</span>${node.aliases.map(a => `<span class="tax-alias-pill">${esc(a)}</span>`).join("")}</div>`
    : "";

  const parentChildHtml = (parentNode || childNodes.length) ? `<section class="panel-box">
    <h2>${childNodes.length ? `细分类型（${childNodes.length}）` : "所属类型"}</h2>
    ${parentNode ? `<div style="margin-bottom:${childNodes.length ? "10px" : "0"}">
      <a class="tax-flat-card" href="#tag?id=${encodeURIComponent(parentNode.id)}" style="max-width:460px">
        <div class="tax-flat-card-top">
          <strong>↑ 所属类型：${esc(parentNode.nameZh)} (${esc(parentNode.nameEn)})</strong>
          <span class="tax-flat-cnt">${fmtNum(parentNode.totalCnt)} 部</span>
        </div>
        <p>${esc(parentNode.summaryZh)}</p>
      </a>
    </div>` : ""}
    ${childNodes.length ? `<div class="tax-flat-grid">
      ${childNodes.map(c => `<a class="tax-flat-card" href="#tag?id=${encodeURIComponent(c.id)}">
        <div class="tax-flat-card-top">
          <strong>${esc(c.nameZh)}</strong>
          <span class="tax-flat-cnt">${fmtNum(c.totalCnt)} 部</span>
        </div>
        <p>${esc(c.summaryZh)}</p>
      </a>`).join("")}
    </div>` : ""}
  </section>` : "";

  const relsHtml = rels.length ? `<section class="panel-box">
    <h2>相近概念辨析</h2>
    <div class="tax-rel-grid">
      ${rels.map(r => {
        const tgt = TAXON_BY_ID.get(r.targetId);
        if (!tgt) return "";
        const isContrast = r.relKind === "contrasts_with";
        const rkLbl = isContrast ? "概念辨析" : (r.relKind === "cross_facet_bridge" ? "相关分类" : "常见搭配");
        return `<a class="tax-rel-card" href="#tag?id=${encodeURIComponent(tgt.id)}">
          <div class="tax-rel-head">
            <strong>${esc(tgt.nameZh)} <small style="color:#64748b;font-weight:500">${esc(tgt.nameEn)}</small></strong>
            <span class="tax-rel-kind${isContrast ? "" : " is-pair"}">${esc(rkLbl)}</span>
          </div>
          <p>${esc(r.noteZh)}</p>
        </a>`;
      }).join("")}
    </div>
  </section>` : "";

  const modeSwitchHtml = node.isRelOnly ? `<div class="seg-tabs" role="tablist" style="margin-right:8px">
    <a class="seg-tab${viewMode === "works" ? " active" : ""}" href="#tag?id=${encodeURIComponent(node.id)}">关联作品 (${fmtNum(node.totalCnt)})</a>
    <a class="seg-tab${viewMode === "offers" ? " active" : ""}" href="#tag?id=${encodeURIComponent(node.id)}&mode=offers">商店发行记录 (${fmtNum(offerPair[0])})</a>
  </div>` : "";

  let browserHtml = "";
  let totalMatched = 0;
  let pgObj = null;

  if (viewMode === "offers") {
    const bitDef = RTAX_BIT_DEFS.find(d => d[1] === node.id);
    const bitVal = bitDef ? bitDef[0] : 0;
    const allRelMatched = (RELEASES || []).filter(rel => Boolean(rel.rtaxMask & bitVal));
    const directOwnRelsCnt = allRelMatched.filter(rel => rel.ownSt === "owned").length;
    const borrowedRelsCnt = allRelMatched.filter(rel => rel.ownSt === "borrowed_family").length;
    const matchedRels = tab === "owned"
      ? allRelMatched.filter(rel => rel.ownSt === "owned" || rel.ownSt === "borrowed_family")
      : allRelMatched.slice();
    if (sort === "newest") matchedRels.sort((a, b) => (b.year || 0) - (a.year || 0) || cmpZh(a.name, b.name));
    else if (sort === "title") matchedRels.sort((a, b) => cmpZh(a.name, b.name));
    totalMatched = matchedRels.length;
    pgObj = paginateList(matchedRels, pageNum, 36);
    const ownOfferTabLbl = borrowedRelsCnt > 0
      ? `已拥有此版本 (${fmtNum(directOwnRelsCnt)} + 借用 ${fmtNum(borrowedRelsCnt)})`
      : `已拥有此版本 (${fmtNum(directOwnRelsCnt)})`;
    browserHtml = `<section class="panel-box">
      <div class="tax-browser-bar">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          ${modeSwitchHtml}
          <div class="seg-tabs" role="tablist">
            <a class="seg-tab${tab === "all" ? " active" : ""}" href="#tag?id=${encodeURIComponent(node.id)}&mode=offers">全部商品记录 (${fmtNum(allRelMatched.length)})</a>
            <a class="seg-tab${tab === "owned" ? " active" : ""}" href="#tag?id=${encodeURIComponent(node.id)}&mode=offers&tab=owned">${ownOfferTabLbl}</a>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:8px">
          <span class="result-count">当前显示 <strong>${fmtNum(totalMatched)}</strong> 条商店发行记录</span>
          <select id="tag-sort-sel" aria-label="排序方式">
            <option value="prestige"${sort === "prestige" ? " selected" : ""}>默认排序</option>
            <option value="newest"${sort === "newest" ? " selected" : ""}>发行年份：从新到旧</option>
            <option value="title"${sort === "title" ? " selected" : ""}>按名称排序</option>
          </select>
        </div>
      </div>
      ${pgObj.slice.length ? `<div class="cards-grid">${pgObj.slice.map(r => renderReleaseCard(r)).join("")}</div>` : `<div class="empty-state">当前条件下暂无匹配的商店发行记录.</div>`}
      <div id="tag-pagination" class="pagination"></div>
    </section>`;
  } else {
    const srcPool = (needsVnPool && VN_LOADED) ? ALL_WORKS : MAINSTREAM_WORKS;
    const allMatched = srcPool.filter(w => matchesWorkTaxon(w, node.id));
    const ownedCntLocal = allMatched.filter(w => w.ownVers.length > 0).length;
    const awardedCntLocal = allMatched.filter(w => w.noms > 0).length;
    const filtered = tab === "owned"
      ? allMatched.filter(w => w.ownVers.length > 0)
      : tab === "awarded"
        ? allMatched.filter(w => w.noms > 0)
        : allMatched;
    const sorted = sortWorks(filtered, sort, w => w.ownVers, w => pickBestSteamOfferFromList(w.stAll, activeRegion, sort), w => pickBestMsOfferFromList(w.msAll, activeRegion, sort));
    totalMatched = sorted.length;
    pgObj = paginateList(sorted, pageNum, 36);
    const vnNote = (!VN_LOADED && node.totalCnt > node.mainCnt)
      ? `<span style="font-size:0.78rem;color:#64748b">（主目录 ${fmtNum(node.mainCnt)} 部, 全库共 ${fmtNum(node.totalCnt)} 部）</span>`
      : "";
    const ownWorkTabLbl = node.isRelOnly ? `已拥有任一版本 (${fmtNum(ownedCntLocal)})` : `个人已拥有 (${fmtNum(ownedCntLocal)})`;
    browserHtml = `<section class="panel-box">
      <div class="tax-browser-bar">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          ${modeSwitchHtml}
          <div class="seg-tabs" role="tablist">
            <a class="seg-tab${tab === "all" ? " active" : ""}" href="#tag?id=${encodeURIComponent(node.id)}">全部收录 (${fmtNum(allMatched.length)})</a>
            <a class="seg-tab${tab === "owned" ? " active" : ""}" href="#tag?id=${encodeURIComponent(node.id)}&tab=owned">${ownWorkTabLbl}</a>
            <a class="seg-tab${tab === "awarded" ? " active" : ""}" href="#tag?id=${encodeURIComponent(node.id)}&tab=awarded">奖项记录 (${fmtNum(awardedCntLocal)})</a>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          ${vnNote}
          <select id="tag-sort-sel" aria-label="排序方式">
            <option value="prestige"${sort === "prestige" ? " selected" : ""}>荣誉评价优先</option>
            <option value="rating"${sort === "rating" ? " selected" : ""}>高评分优先</option>
            <option value="newest"${sort === "newest" ? " selected" : ""}>发行年份：从新到旧</option>
            <option value="oldest"${sort === "oldest" ? " selected" : ""}>发行年份：从旧到新</option>
            <option value="title"${sort === "title" ? " selected" : ""}>按名称排序</option>
          </select>
        </div>
      </div>
      ${pgObj.slice.length ? `<div class="cards-grid">${pgObj.slice.map(w => renderGameCard(w, null, false, false, pickBestSteamOfferFromList(w.stAll, activeRegion, sort), pickBestMsOfferFromList(w.msAll, activeRegion, sort))).join("")}</div>` : `<div class="empty-state">当前条件下暂无收录作品.</div>`}
      <div id="tag-pagination" class="pagination"></div>
    </section>`;
  }

  const worksFilterSuffix = node.totalCnt > node.mainCnt ? "&vn=1" : "";
  const filterLink = node.isRelOnly
    ? `<a class="btn-facets" href="#works?tag=${encodeURIComponent(node.id)}${worksFilterSuffix}">在作品库中组合筛选 ↗</a><a class="btn-ghost" href="#releases?tag=${encodeURIComponent(node.id)}">在版本库中筛选 ↗</a>`
    : `<a class="btn-facets" href="#works?tag=${encodeURIComponent(node.id)}${worksFilterSuffix}">在作品库中组合筛选 ↗</a>`;

  container.innerHTML = `
    ${breadcrumbHtml}
    <div class="tax-hero">
      <div class="tax-hero-top">
        <div>
          <h1>${esc(node.nameZh)} <span class="tax-hero-en">${esc(node.nameEn)}</span></h1>
          <div style="display:flex;gap:7px;flex-wrap:wrap;margin-top:8px">
            <span class="badge badge-subtle">${esc(facetDisp)}</span>
            <span class="badge badge-ver">关联作品 ${fmtNum(node.totalCnt)} 部${node.isRelOnly && offerPair[0] ? ` · ${fmtNum(offerPair[0])} 条商品记录` : ""}</span>
            ${node.ownCnt > 0 ? `<span class="badge badge-owned">${node.isRelOnly ? "已拥有任一版本" : "个人已收藏"} ${fmtNum(node.ownCnt)} 部</span>` : ""}
          </div>
        </div>
        <div class="tax-hero-actions">
          ${filterLink}
          <a class="btn-ghost" href="#taxonomy">← 返回分类目录</a>
        </div>
      </div>
      ${aliasesHtml}
      <div class="tax-spec-grid">
        <div class="tax-spec-card">
          <h2>定义</h2>
          <p>${esc(node.summaryZh)}</p>
        </div>
        <div class="tax-spec-card">
          <h2>收录依据</h2>
          <p>${esc(node.criteriaZh)}</p>
        </div>
        <div class="tax-spec-card is-boundary">
          <h2>边界说明</h2>
          <p>${esc(node.notIncZh || "非此类核心特征的作品不归入本类.")}</p>
        </div>
      </div>
    </div>
    <div class="detail-panels">
      ${parentChildHtml}
      ${relsHtml}
      ${browserHtml}
    </div>
  `;

  const sortSel = $("#tag-sort-sel");
  if (sortSel) {
    sortSel.addEventListener("change", () => {
      const next = new URLSearchParams(params);
      next.set("id", node.id);
      if (sortSel.value && sortSel.value !== "prestige") next.set("sort", sortSel.value);
      else next.delete("sort");
      next.delete("page");
      navigate("tag", next, false);
    });
  }
  const pgEl = $("#tag-pagination");
  if (pgEl && pgObj) {
    renderPagination(pgEl, pgObj.page, pgObj.totalPages, nextP => {
      const next = new URLSearchParams(params);
      next.set("id", node.id);
      next.set("page", String(nextP));
      navigate("tag", next, false);
    });
  }
}

/* ==================== GAME SERIES (#series) & BIDIRECTIONAL LINEAGE HELPERS ==================== */

let GAME_SERIES_DATA = null;
let GAME_SERIES_LIST = [];
const GAME_SERIES_BY_ID = new Map();
const WORK_SERIES_MAP = new Map();
const WORK_ORIGIN_MAP = new Map();
let GAME_SERIES_PROMISE = null;

function initGameSeriesIndex(raw) {
  if (!raw || typeof raw !== "object") return;
  GAME_SERIES_DATA = raw;
  GAME_SERIES_LIST = [];
  GAME_SERIES_BY_ID.clear();
  WORK_SERIES_MAP.clear();
  WORK_ORIGIN_MAP.clear();

  for (const s of (raw.series || [])) {
    const disp = s.zh || s.orig || s.id;
    const obj = {
      id: s.id,
      zh: s.zh || "",
      orig: s.orig || "",
      en: s.en || "",
      ja: s.ja || "",
      disp,
      kind: s.kind || "game_series",
      parent: s.parent || null,
      children: Array.isArray(s.children) ? s.children : [],
      sum: s.sum || "",
      yr0: s.yr0 ?? null,
      yr1: s.yr1 ?? null,
      wins: s.wins ?? 0,
      noms: s.noms ?? 0,
      own: s.own ?? 0,
      covs: Array.isArray(s.covs) ? s.covs : [],
      works: Array.isArray(s.works) ? s.works : [],
      directWorkSet: new Set((s.works || []).map(w => w[0])),
      allWorkSet: new Set((s.works || []).map(w => w[0])),
      _search: normSearch([disp, s.orig, s.en, s.ja].filter(Boolean).join(" ")),
    };
    GAME_SERIES_LIST.push(obj);
    GAME_SERIES_BY_ID.set(obj.id, obj);
  }

  // Propagate child sub-series works into parent series `allWorkSet` for hierarchical filtering & counts
  const collectDescendantWorks = (sid, seen = new Set()) => {
    if (seen.has(sid)) return new Set();
    seen.add(sid);
    const s = GAME_SERIES_BY_ID.get(sid);
    if (!s) return new Set();
    const out = new Set(s.directWorkSet);
    for (const cid of s.children) {
      for (const wid of collectDescendantWorks(cid, seen)) out.add(wid);
    }
    return out;
  };
  for (const s of GAME_SERIES_LIST) {
    if (s.children.length) {
      s.allWorkSet = collectDescendantWorks(s.id);
    }
    for (const [wid] of s.works) {
      if (!WORK_SERIES_MAP.has(wid)) WORK_SERIES_MAP.set(wid, []);
      WORK_SERIES_MAP.get(wid).push(s);
    }
  }

  for (const [wid, arr] of Object.entries(raw.origins || {})) {
    if (Array.isArray(arr) && arr.length >= 3) {
      WORK_ORIGIN_MAP.set(wid, {
        rel: arr[0],
        targetId: arr[1],
        targetTitle: arr[2],
        targetYear: arr[3] ?? null,
      });
    }
  }
}

async function ensureSeriesLoaded(preloadedP = null) {
  if (GAME_SERIES_DATA) return GAME_SERIES_DATA;
  if (!GAME_SERIES_PROMISE) {
    GAME_SERIES_PROMISE = (async () => {
      const pre = preloadedP ? await preloadedP.catch(() => null) : null;
      const data = (pre && typeof pre === "object" && Array.isArray(pre.series))
        ? pre
        : await loadJson("./data/series.json", 15000);
      if (!data || typeof data !== "object" || !Array.isArray(data.series)) {
        throw new Error("invalid series payload");
      }
      initGameSeriesIndex(data);
      return GAME_SERIES_DATA;
    })().catch(() => {
      GAME_SERIES_PROMISE = null;
      return null;
    });
  }
  return GAME_SERIES_PROMISE;
}

function workMatchesGameSeries(workId, seriesId) {
  const s = GAME_SERIES_BY_ID.get(seriesId);
  if (!s) return false;
  return s.allWorkSet.has(workId);
}

function findMatchingGameSeries(q, limit = 4) {
  const nq = normSearch(q);
  if (!nq || nq.length < 2 || !GAME_SERIES_LIST.length) return [];
  const toks = nq.split(/\s+/).filter(Boolean);
  const hits = [];
  for (const s of GAME_SERIES_LIST) {
    if (s.allWorkSet.size < 2) continue;
    if (!toks.every(t => s._search.includes(t))) continue;
    const exact = s._search === nq || normSearch(s.disp) === nq || normSearch(s.orig) === nq;
    const starts = normSearch(s.disp).startsWith(nq) || normSearch(s.orig).startsWith(nq);
    hits.push({ s, score: (exact ? 0 : starts ? 1 : 2), weight: s.wins * 5 + s.noms + s.own * 4 + s.allWorkSet.size });
  }
  hits.sort((a, b) => (a.score - b.score) || (b.weight - a.weight));
  return hits.slice(0, limit).map(h => h.s);
}

function renderCardLineagePillHtml(workId) {
  if (!workId) return "";
  const org = WORK_ORIGIN_MAP.get(workId);
  if (!org) return "";
  const yrSuffix = org.targetYear ? ` · 原作 ${org.targetYear}` : "";
  if (org.rel === "remake_of") {
    return `<span class="badge badge-remake-card" title="重制自 ${esc(org.targetTitle)}${org.targetYear ? ` (${org.targetYear})` : ""}">完全重制版${esc(yrSuffix)}</span>`;
  }
  if (org.rel === "remaster_of") {
    return `<span class="badge badge-remake-card" title="复刻自 ${esc(org.targetTitle)}${org.targetYear ? ` (${org.targetYear})` : ""}">高清复刻版${esc(yrSuffix)}</span>`;
  }
  if (org.rel === "expanded_edition_of") {
    return `<span class="badge badge-expanded-card" title="扩充自 ${esc(org.targetTitle)}${org.targetYear ? ` (${org.targetYear})` : ""}">扩充加强版${esc(yrSuffix)}</span>`;
  }
  if (org.rel === "expansion_of" || org.rel === "fandisc_of") {
    const lbl = org.rel === "fandisc_of" ? "粉丝盘" : "独立资料片";
    return `<span class="badge badge-expanded-card" title="基于 ${esc(org.targetTitle)}">${esc(lbl)}</span>`;
  }
  return "";
}

function buildWorkLineageContextHtml(detail, summary, workId, releaseKind = "game", hostIds = []) {
  const topBadges = [];
  const kvRows = [];
  const rels = Array.isArray(detail?.rel_works) ? detail.rel_works : [];
  const rawTax = Array.isArray(detail?.tax) ? detail.tax : [];
  const taxIds = new Set(rawTax.map(it => TAXON_BY_NUM.get(it[0])?.id).filter(Boolean));
  if (summary?.taxSet) for (const tid of summary.taxSet) taxIds.add(tid);

  const findRels = (relType, invVal) => rels.filter(r => r.rel === relType && (r.inv ?? 0) === invVal);
  const remakeOrigins = findRels("remake_of", 0);
  const remasterOrigins = findRels("remaster_of", 0);
  const expandedOrigins = findRels("expanded_edition_of", 0);
  const expOrigins = findRels("expansion_of", 0);
  const fanOrigins = findRels("fandisc_of", 0);
  const spinoffOrigins = findRels("spinoff_of", 0);
  const derivedRemakes = [...findRels("remake_of", 1), ...findRels("remaster_of", 1)];
  const derivedExpanded = findRels("expanded_edition_of", 1);
  const prevWorks = findRels("sequel_to", 0);
  const nextWorks = findRels("sequel_to", 1);

  const fmtWorkLink = rw => `<a href="#work?id=${encodeURIComponent(rw.id)}">《${esc(rw.t)}》</a>${rw.yr ? `（${rw.yr} 年）` : ""}`;

  // 1. Nature badge & origin/derived callout
  const isDlcRel = releaseKind.startsWith("dlc") || releaseKind === "soundtrack";
  let natureSummaryHtml = "";
  if (isDlcRel) {
    const dlcRoleLbl = releaseKind === "soundtrack" ? "游戏原声带" : "追加内容 (DLC)";
    const hosts = hostIds.map(id => WORK_BY_ID.get(id)).filter(Boolean);
    if (hosts.length) {
      const links = hosts.map(w => fmtWorkLink({ id: w.id, t: w.title, yr: w.year }));
      natureSummaryHtml = `${dlcRoleLbl} · 所属本体：${links.join("、")}`;
    }
  } else if (remakeOrigins.length || taxIds.has("form.remake_work")) {
    topBadges.push(`<span class="badge badge-remake-card">完全重制版</span>`);
    natureSummaryHtml = remakeOrigins.length
      ? `<strong>完全重制版</strong> · 重制自 ${remakeOrigins.slice(0, 2).map(fmtWorkLink).join("、")}`
      : `<strong>完全重制版</strong>（基于既有原作重新制作）`;
  } else if (remasterOrigins.length) {
    topBadges.push(`<span class="badge badge-remake-card">高清复刻版</span>`);
    natureSummaryHtml = `<strong>高清复刻版</strong> · 复刻自 ${remasterOrigins.slice(0, 2).map(fmtWorkLink).join("、")}`;
  } else if (expandedOrigins.length || taxIds.has("form.expanded_work")) {
    topBadges.push(`<span class="badge badge-expanded-card">扩充加强版</span>`);
    natureSummaryHtml = expandedOrigins.length
      ? `<strong>扩充加强版</strong> · 扩充自 ${expandedOrigins.slice(0, 2).map(fmtWorkLink).join("、")}`
      : `<strong>扩充加强版</strong>（在原作基础上新增重要剧情或系统内容）`;
  } else if (expOrigins.length || fanOrigins.length || taxIds.has("form.standalone_expansion")) {
    const lbl = fanOrigins.length ? "粉丝盘" : "独立资料片";
    topBadges.push(`<span class="badge badge-expanded-card">${lbl}</span>`);
    const baseList = expOrigins.length ? expOrigins : fanOrigins;
    natureSummaryHtml = baseList.length
      ? `<strong>${lbl}</strong> · 衍生自 ${baseList.slice(0, 2).map(fmtWorkLink).join("、")}`
      : `<strong>${lbl}</strong>`;
  } else if (spinoffOrigins.length) {
    topBadges.push(`<span class="badge badge-lineage">衍生外传</span>`);
    natureSummaryHtml = `<strong>衍生外传</strong> · 衍生自 ${spinoffOrigins.slice(0, 2).map(fmtWorkLink).join("、")}`;
  } else if (derivedRemakes.length || derivedExpanded.length) {
    const parts = [];
    if (derivedRemakes.length) {
      parts.push(`后续推出重制/复刻版：${derivedRemakes.slice(0, 3).map(fmtWorkLink).join("、")}`);
    }
    if (derivedExpanded.length) {
      parts.push(`后续推出扩充加强版：${derivedExpanded.slice(0, 2).map(fmtWorkLink).join("、")}`);
    }
    natureSummaryHtml = `<strong>原作</strong> · ${parts.join(" · ")}`;
  }

  // 2. Game Series links (from detail.series first so zero flicker before series.json loads, falling back to WORK_SERIES_MAP)
  const serEntries = [];
  const seenSer = new Set();
  for (const row of (detail?.series || [])) {
    if (!row?.[0] || seenSer.has(row[0])) continue;
    seenSer.add(row[0]);
    const fullS = GAME_SERIES_BY_ID.get(row[0]);
    serEntries.push({
      id: row[0],
      disp: fullS?.disp || row[1] || row[0],
      parentId: row[3] || fullS?.parent || null,
      parentDisp: row[4] || (fullS?.parent ? GAME_SERIES_BY_ID.get(fullS.parent)?.disp : null) || null,
      count: fullS?.allWorkSet?.size || null,
    });
  }
  if (!serEntries.length && workId && WORK_SERIES_MAP.has(workId)) {
    for (const s of WORK_SERIES_MAP.get(workId)) {
      if (seenSer.has(s.id)) continue;
      seenSer.add(s.id);
      serEntries.push({
        id: s.id,
        disp: s.disp,
        parentId: s.parent,
        parentDisp: s.parent ? GAME_SERIES_BY_ID.get(s.parent)?.disp || null : null,
        count: s.allWorkSet.size,
      });
    }
  }
  if (serEntries.length) {
    const s0 = serEntries[0];
    if (GAME_SERIES_BY_ID.has(s0.id)) {
      topBadges.push(`<a class="badge badge-series" href="#series?id=${encodeURIComponent(s0.id)}">《${esc(s0.disp)}》系列 →</a>`);
    } else {
      topBadges.push(`<span class="badge badge-series">《${esc(s0.disp)}》系列</span>`);
    }
  }

  if (natureSummaryHtml) {
    kvRows.push(`<div style="grid-column: 1 / -1"><dt>版本说明</dt><dd class="lineage-kv-highlight">${natureSummaryHtml}</dd></div>`);
  }

  const serParts = [];
  if (serEntries.length) {
    const serLinks = serEntries.slice(0, 2).map(s => {
      const cntTxt = s.count ? `（${s.count} 部）` : "";
      const parTxt = s.parentId && s.parentDisp
        ? (GAME_SERIES_BY_ID.has(s.parentId)
          ? ` <span style="color:#64748b">（隶属 <a href="#series?id=${encodeURIComponent(s.parentId)}">《${esc(s.parentDisp)}》</a>）</span>`
          : ` <span style="color:#64748b">（隶属《${esc(s.parentDisp)}》）</span>`)
        : "";
      return GAME_SERIES_BY_ID.has(s.id)
        ? `<a href="#series?id=${encodeURIComponent(s.id)}">《${esc(s.disp)}》系列${cntTxt}</a>${parTxt}`
        : `<span>《${esc(s.disp)}》系列${cntTxt}</span>${parTxt}`;
    }).join(" · ");
    serParts.push(`<span>${serLinks}</span>`);
  }
  if (prevWorks.length) {
    serParts.push(`<span>前作：${prevWorks.slice(0, 2).map(fmtWorkLink).join("、")}</span>`);
  }
  if (nextWorks.length) {
    serParts.push(`<span>续作：${nextWorks.slice(0, 2).map(fmtWorkLink).join("、")}</span>`);
  }
  if (serParts.length) {
    kvRows.push(`<div style="grid-column: 1 / -1"><dt>所属系列</dt><dd class="series-kv-row">${serParts.join('<span style="color:#cbd5e1">|</span>')}</dd></div>`);
  }

  return { topBadgesHtml: topBadges.join(""), kvRowsHtml: kvRows.join("") };
}

function renderSeriesStripNavHtml(detail, workId) {
  const sids = (detail?.series || []).map(r => r[0]).filter(Boolean);
  const sObj = sids.map(id => GAME_SERIES_BY_ID.get(id)).find(s => s && s.works.length >= 2)
    || (WORK_SERIES_MAP.get(workId) || []).find(s => s.works.length >= 2);
  if (!sObj) return "";

  const ordered = sObj.works
    .map(([wid, ek, _ordLbl, fbTitle, fbYear, fbOwn]) => ({
      wid,
      ek,
      w: WORK_BY_ID.get(wid) || (fbTitle ? { id: wid, title: fbTitle, year: fbYear ?? null, ownVers: fbOwn ? [1] : [] } : null),
    }))
    .filter(x => x.w);
  if (ordered.length < 2) return "";

  // Prefer mainline sequence when current work is mainline; otherwise show chronological neighborhood
  const curEntry = ordered.find(x => x.wid === workId);
  const mainOnly = ordered.filter(x => x.ek === 0);
  const seqPool = (curEntry?.ek === 0 && mainOnly.length >= 2) ? mainOnly : ordered;
  const curIdx = seqPool.findIndex(x => x.wid === workId);
  if (curIdx < 0) return "";
  const start = Math.max(0, curIdx - 2);
  const end = Math.min(seqPool.length, start + 5);
  const win = seqPool.slice(Math.max(0, end - 5), end);

  const pillsHtml = win.map((item, idx) => {
    const isCur = item.wid === workId;
    const arrow = idx > 0 ? `<span class="series-strip-arrow">→</span>` : "";
    const ekLbl = item.ek === 1 ? "重制/复刻" : item.ek === 2 ? "扩充加强版" : item.ek === 3 ? "外传" : "";
    const subTxt = [item.w.year ? `${item.w.year} 年` : "", ekLbl, item.w.ownVers?.length ? "✓ 已拥有" : ""].filter(Boolean).join(" · ");
    return `${arrow}<a class="series-strip-pill${isCur ? " is-current" : ""}" href="#work?id=${encodeURIComponent(item.wid)}"${isCur ? ' aria-current="page"' : ""}>
      <strong>${esc(item.w.title)}</strong>
      <small>${esc(subTxt || "系列作品")}</small>
    </a>`;
  }).join("");

  return `<div class="series-strip-nav">
    <div class="series-strip-head">
      <div class="series-strip-title">
        <span class="badge badge-series">游戏系列时间线</span>
        <strong>《${esc(sObj.disp)}》系列</strong>
        <span style="color:#64748b;font-size:0.8rem">共收录 ${sObj.allWorkSet.size} 部${sObj.own ? ` · 已拥有 ${sObj.own} 部` : ""}</span>
      </div>
      <a class="release-detail-link" href="#series?id=${encodeURIComponent(sObj.id)}">查看完整系列页 →</a>
    </div>
    <div class="series-strip-items">${pillsHtml}</div>
  </div>`;
}

function refreshSeriesDependentActiveView() {
  if (ROUTE_SEQ <= 0) return;
  if ($("#view-series")?.hidden === false) {
    void route(true);
    return;
  }
  if ($("#view-catalog")?.hidden === false && (ACTIVE_FACETS?.q?.trim() || ACTIVE_FACETS?.gseries)) {
    void route(true);
    return;
  }
  if ($("#view-work")?.hidden === false) {
    const container = $("#work-detail-container");
    const renderedId = container?.dataset?.renderedWorkId;
    if (renderedId && LAST_WORK_DETAIL_CTX?.workId === renderedId) {
      const nextStripHtml = renderSeriesStripNavHtml(LAST_WORK_DETAIL_CTX.detail, renderedId);
      const curStrip = $(".series-strip-nav", container);
      if (curStrip) {
        const tmp = document.createElement("div");
        tmp.innerHTML = nextStripHtml;
        const nextEl = tmp.firstElementChild;
        if (!nextEl) {
          curStrip.remove();
        } else if (curStrip.innerHTML !== nextEl.innerHTML) {
          curStrip.innerHTML = nextEl.innerHTML;
        }
      } else if (nextStripHtml) {
        void route(true);
      }
    }
  }
}

async function renderSeriesView(params, seq = ROUTE_SEQ) {
  const container = $("#series-container");
  if (!container) return;
  if (!GAME_SERIES_DATA) {
    container.innerHTML = `<div class="empty-state">正在加载游戏系列目录…</div>`;
    await ensureSeriesLoaded();
    if (seq !== ROUTE_SEQ) return;
  }
  if (!GAME_SERIES_DATA) {
    container.innerHTML = `<div class="empty-state">加载游戏系列目录失败，请检查网络后 <button type="button" class="btn-facets" style="margin-left:8px" data-retry-route="1">重新加载</button></div>`;
    container.querySelector("[data-retry-route]")?.addEventListener("click", () => void route(true));
    return;
  }
  const sid = params.get("id") || "";
  if (sid) {
    await renderSeriesDetailView(sid, params, seq);
  } else {
    renderSeriesDirectoryView(params);
  }
}

function renderSeriesDirectoryView(params) {
  const container = $("#series-container");
  const q = params.get("q") || "";
  const scope = params.get("scope") || "game"; // game | owned | all
  const sort = params.get("sort") || "prestige";
  const pageNum = Number(params.get("page") || 1);
  const toks = normSearch(q).split(/\s+/).filter(Boolean);

  let list = GAME_SERIES_LIST.filter(s => {
    if (scope === "game" && s.kind === "ip_umbrella") return false;
    if (scope === "owned" && s.own <= 0) return false;
    if (toks.length && !toks.every(t => s._search.includes(t))) return false;
    return s.allWorkSet.size >= 1;
  });

  list = [...list].sort((a, b) => {
    if (sort === "owned") return (b.own - a.own) || (b.allWorkSet.size - a.allWorkSet.size) || cmpZh(a.disp, b.disp);
    if (sort === "count") return (b.allWorkSet.size - a.allWorkSet.size) || (b.wins - a.wins) || cmpZh(a.disp, b.disp);
    if (sort === "oldest") return ((a.yr0 || 9999) - (b.yr0 || 9999)) || (b.allWorkSet.size - a.allWorkSet.size);
    if (sort === "title") return cmpZh(a.disp, b.disp);
    const pa = (a.kind === "ip_umbrella" ? -1000 : 0) + a.wins * 5 + a.noms + a.own * 4 + a.allWorkSet.size;
    const pb = (b.kind === "ip_umbrella" ? -1000 : 0) + b.wins * 5 + b.noms + b.own * 4 + b.allWorkSet.size;
    return (pb - pa) || cmpZh(a.disp, b.disp);
  });

  const pg = paginateList(list, pageNum, 36);
  const cardsHtml = pg.slice.map(s => {
    const thumbs = [0, 1, 2, 3].map(i => {
      const cov = s.covs[i];
      const u = cov ? coverUrl(cov, "card") : "";
      if (u) {
        return `<div class="gseries-card-thumb"><img src="${esc(u)}" alt="" loading="lazy" referrerpolicy="no-referrer"></div>`;
      }
      return `<div class="gseries-card-thumb">${i === 0 ? esc(monogramText(s.disp)) : ""}</div>`;
    }).join("");
    const spanTxt = s.yr0 ? (s.yr1 && s.yr1 !== s.yr0 ? `${s.yr0}–${s.yr1}` : `${s.yr0} 年`) : "";
    const parObj = s.parent ? GAME_SERIES_BY_ID.get(s.parent) : null;
    const subParts = [s.orig && s.orig !== s.disp ? s.orig : "", s.ja && s.ja !== s.disp ? s.ja : "", parObj ? `隶属《${parObj.disp}》` : ""].filter(Boolean);
    return `<a class="gseries-card" href="#series?id=${encodeURIComponent(s.id)}">
      <div class="gseries-card-covers">${thumbs}</div>
      <div>
        <div class="gseries-card-title">${esc(s.disp)}${s.kind === "ip_umbrella" ? ` <span class="badge badge-subtle" style="font-size:0.68rem">跨媒体 IP</span>` : ""}</div>
        ${subParts.length ? `<div class="gseries-card-sub">${esc(subParts.join(" · "))}</div>` : ""}
      </div>
      <div class="gseries-card-meta">
        <span class="badge badge-series">共 ${s.allWorkSet.size} 部</span>
        ${s.own > 0 ? `<span class="badge badge-owned">已拥有 ${s.own} 部</span>` : ""}
        ${s.wins > 0 ? `<span class="badge badge-gold">获奖 ×${s.wins}</span>` : s.noms > 0 ? `<span class="badge badge-nom">奖项记录 ×${s.noms}</span>` : ""}
        ${spanTxt ? `<span>${esc(spanTxt)}</span>` : ""}
      </div>
    </a>`;
  }).join("");

  document.title = "游戏系列 · 游戏数据库";
  container.innerHTML = `
    <div class="gseries-dir-header">
      <h1>游戏系列目录</h1>
      <p style="margin:0;color:#475569;font-size:0.88rem">按系列梳理正传时间线、完全重制版、扩充加强版与衍生外传，共整理 <strong>${fmtNum(GAME_SERIES_LIST.length)}</strong> 个系列（当前匹配 <strong>${fmtNum(pg.total)}</strong> 个）。</p>
      <div class="gseries-dir-controls">
        <input id="gseries-q" type="search" value="${esc(q)}" placeholder="搜索系列名称，如塞尔达、勇者斗恶龙、女神异闻录、Zelda…" autocomplete="off">
        <select id="gseries-scope" aria-label="系列范围">
          <option value="game"${scope === "game" ? " selected" : ""}>游戏系列</option>
          <option value="owned"${scope === "owned" ? " selected" : ""}>仅看已收藏系列</option>
          <option value="all"${scope === "all" ? " selected" : ""}>全部（含跨媒体 IP）</option>
        </select>
        <select id="gseries-sort" aria-label="排序方式">
          <option value="prestige"${sort === "prestige" ? " selected" : ""}>综合代表性优先</option>
          <option value="owned"${sort === "owned" ? " selected" : ""}>按已拥有作品数</option>
          <option value="count"${sort === "count" ? " selected" : ""}>按收录作品数</option>
          <option value="oldest"${sort === "oldest" ? " selected" : ""}>按诞生年代</option>
          <option value="title"${sort === "title" ? " selected" : ""}>按名称排序</option>
        </select>
      </div>
    </div>
    ${pg.slice.length ? `<div class="gseries-grid">${cardsHtml}</div>` : `<div class="empty-state">没有找到匹配的游戏系列。</div>`}
    <div id="gseries-pagination" class="pagination"></div>
  `;

  const pushDir = (nextPage = 1) => {
    const np = new URLSearchParams();
    if (activeRegion !== "cn") np.set("reg", activeRegion);
    const qv = $("#gseries-q")?.value.trim() || "";
    const scv = $("#gseries-scope")?.value || "game";
    const sv = $("#gseries-sort")?.value || "prestige";
    if (qv) np.set("q", qv);
    if (scv !== "game") np.set("scope", scv);
    if (sv !== "prestige") np.set("sort", sv);
    if (nextPage > 1) np.set("page", String(nextPage));
    navigate("series", np, true);
  };
  let qTimer = null;
  $("#gseries-q")?.addEventListener("input", () => {
    clearTimeout(qTimer);
    qTimer = setTimeout(() => pushDir(1), 200);
  });
  $("#gseries-scope")?.addEventListener("change", () => pushDir(1));
  $("#gseries-sort")?.addEventListener("change", () => pushDir(1));
  renderPagination($("#gseries-pagination"), pg.page, pg.totalPages, nextP => pushDir(nextP));
}

async function renderSeriesDetailView(seriesId, params, seq = ROUTE_SEQ) {
  const container = $("#series-container");
  const s = GAME_SERIES_BY_ID.get(seriesId);
  if (!s) {
    container.innerHTML = `<div class="detail-back-bar"><a href="#series">← 返回游戏系列目录</a></div><div class="empty-state">没有找到该游戏系列。</div>`;
    return;
  }

  // Ensure full mainstream catalog is loaded before checking if specialist VN chunks are needed
  if (CATALOG_PARTIAL && [...s.allWorkSet].some(wid => !WORK_BY_ID.has(wid))) {
    await ensureFullCatalogLoaded();
    if (seq !== ROUTE_SEQ) return;
  }
  // Ensure VN works are loaded if any member isn't in mainstream WORK_BY_ID
  if (!VN_LOADED && [...s.allWorkSet].some(wid => !WORK_BY_ID.has(wid))) {
    await ensureVnLoaded();
    if (seq !== ROUTE_SEQ) return;
  }

  const directMap = new Map(s.works.map(([wid, ek, ord]) => [wid, { ek, ord }]));
  const allMemberRows = [];
  for (const wid of s.allWorkSet) {
    const w = WORK_BY_ID.get(wid);
    if (!w) continue;
    const dm = directMap.get(wid);
    const ek = dm ? dm.ek : 3; // child sub-series entries default to spinoff/subseries bucket on parent
    allMemberRows.push({ w, ek, ord: dm?.ord || "" });
  }
  allMemberRows.sort((a, b) => ((a.w.year || 9999) - (b.w.year || 9999)) || cmpZh(a.w.title, b.w.title));

  const mainWorks = allMemberRows.filter(x => x.ek === 0).map(x => x.w);
  const remakeExpWorks = allMemberRows.filter(x => x.ek === 1 || x.ek === 2).map(x => x.w);
  const otherWorks = allMemberRows.filter(x => x.ek >= 3).map(x => x.w);

  const parObj = s.parent ? GAME_SERIES_BY_ID.get(s.parent) : null;
  const childObjs = s.children.map(cid => GAME_SERIES_BY_ID.get(cid)).filter(Boolean);
  const spanTxt = s.yr0 ? (s.yr1 && s.yr1 !== s.yr0 ? `${s.yr0}–${s.yr1} 年` : `${s.yr0} 年`) : "";
  const ownTotal = allMemberRows.filter(x => x.w.ownVers?.length > 0).length;

  const renderBucket = (title, wList) => {
    if (!wList.length) return "";
    return `<section class="panel-box gseries-section-box">
      <h2>${esc(title)} <span class="badge badge-subtle">${wList.length} 部</span></h2>
      <div class="cards-grid">${wList.map(w => renderGameCard(w)).join("")}</div>
    </section>`;
  };

  const altNames = [s.orig, s.en, s.ja].filter(x => x && x !== s.disp);
  document.title = `《${s.disp}》系列 · 游戏数据库`;
  container.innerHTML = `
    <div class="detail-back-bar">
      <div class="detail-back-links">
        <a href="#series">← 返回游戏系列目录</a>
        <span style="margin:0 8px;color:#cbd5e1">|</span>
        <a class="detail-back-work-link" href="#works?gseries=${encodeURIComponent(s.id)}">在作品库中筛选本系列 →</a>
      </div>
    </div>
    <div class="gseries-detail-hero">
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:6px">
        <span class="badge badge-series">${s.kind === "subseries" ? "衍生子系列" : s.kind === "ip_umbrella" ? "跨媒体 IP 衍生游戏" : "游戏系列"}</span>
        ${spanTxt ? `<span class="badge badge-subtle">${esc(spanTxt)}</span>` : ""}
        <span class="badge badge-subtle">共收录 ${allMemberRows.length} 部</span>
        ${ownTotal > 0 ? `<span class="badge badge-owned">已拥有 ${ownTotal} / ${allMemberRows.length} 部</span>` : ""}
        ${s.wins > 0 ? `<span class="badge badge-gold">系列获奖 ×${s.wins}</span>` : ""}
      </div>
      <h1>《${esc(s.disp)}》系列</h1>
      ${altNames.length ? `<p class="detail-subtitles">${esc([...new Set(altNames)].join(" / "))}</p>` : ""}
      ${parObj ? `<div style="margin-top:8px;font-size:0.86rem;color:#475569">隶属主系列：<a href="#series?id=${encodeURIComponent(parObj.id)}"><strong>《${esc(parObj.disp)}》系列</strong></a></div>` : ""}
      ${childObjs.length ? `<div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap;align-items:center;font-size:0.84rem"><span style="color:#64748b">包含子系列：</span>${childObjs.map(c => `<a class="badge badge-series" href="#series?id=${encodeURIComponent(c.id)}">《${esc(c.disp)}》（${c.allWorkSet.size}）</a>`).join("")}</div>` : ""}
    </div>
    ${renderBucket("正传作品", mainWorks)}
    ${renderBucket("重制复刻", remakeExpWorks)}
    ${renderBucket("衍生作品", otherWorks)}
  `;
}

function parseHash() {
  const raw = (location.hash || "#works").slice(1) || "works";
  const [view, queryStr = ""] = raw.split("?");
  return { view: view || "works", params: new URLSearchParams(queryStr) };
}

async function route(keepScroll = false) {
  const seq = ++ROUTE_SEQ;
  const curFullHash = location.hash || "#works";
  if (ROUTE_STACK.length >= 2 && ROUTE_STACK[ROUTE_STACK.length - 2] === curFullHash) {
    ROUTE_STACK.pop();
  } else if (ROUTE_STACK[ROUTE_STACK.length - 1] !== curFullHash) {
    ROUTE_STACK.push(curFullHash);
    if (ROUTE_STACK.length > 40) ROUTE_STACK.shift();
  }
  const raw = curFullHash.slice(1) || "works";
  const [rawViewName, queryStr = ""] = raw.split("?");
  const params = new URLSearchParams(queryStr);

  if (params.get("reg") && REGION_META[params.get("reg")]) {
    activeRegion = params.get("reg");
    safeStorageSet("ga_region", activeRegion);
    updateRegionUI();
  }

  let view = rawViewName;
  if (!["works", "catalog", "releases", "taxonomy", "tag", "series", "people", "person", "companies", "company", "awards", "collection", "work", "release"].includes(view)) {
    view = "works";
  }
  if (view === "people" && params.get("id")) view = "person";

  const isBrowserView = view === "works" || view === "catalog" || view === "releases";
  const resolvedMode = isBrowserView ? parseFacetsFromParams(view, params).mode : null;
  const activeNavKey = isBrowserView
    ? resolvedMode
    : (view === "release" ? "releases" : view === "work" ? "works" : view === "tag" ? "taxonomy" : view === "person" ? "people" : view === "company" ? "companies" : view);

  $("#view-catalog").hidden = !isBrowserView;
  $("#view-awards").hidden = view !== "awards";
  $("#view-collection").hidden = view !== "collection";
  $("#view-work").hidden = view !== "work";
  $("#view-release").hidden = view !== "release";
  if ($("#view-taxonomy")) $("#view-taxonomy").hidden = view !== "taxonomy";
  if ($("#view-tag")) $("#view-tag").hidden = view !== "tag";
  if ($("#view-series")) $("#view-series").hidden = view !== "series";
  $("#view-companies").hidden = view !== "companies";
  $("#view-company").hidden = view !== "company";
  if ($("#view-people")) $("#view-people").hidden = view !== "people";
  if ($("#view-person")) $("#view-person").hidden = view !== "person";

  $$(".main-nav a").forEach(a => {
    if (a.dataset.nav === activeNavKey) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });

  try {
    if (isBrowserView) {
      await renderUnifiedBrowser(view, params, seq);
    } else if (view === "taxonomy") {
      await renderTaxonomyAtlasView(params, seq);
    } else if (view === "tag") {
      await renderTagDetailView(params.get("id") || "", params, seq);
    } else if (view === "series") {
      await renderSeriesView(params, seq);
    } else if (view === "companies") {
      await renderCompanies(params, seq);
    } else if (view === "company") {
      await renderCompany(params, seq);
    } else if (view === "people") {
      await renderPeopleView(params, seq);
    } else if (view === "person") {
      await renderPersonDetailView(params.get("id") || "", params, seq);
    } else if (view === "awards") {
      await Promise.all([
        CATALOG_PARTIAL ? ensureFullCatalogLoaded() : Promise.resolve(),
        ensureAwardsLoaded(),
      ]);
      if (seq !== ROUTE_SEQ) return;
      if (params.get("mode") === "resources" || params.get("rseries")) {
        await ensureResourcesLoaded();
        if (seq !== ROUTE_SEQ) return;
      } else if (params.get("mode") === "pools" || params.get("pool")) {
        await ensurePoolsLoaded();
        if (seq !== ROUTE_SEQ) return;
      }
      renderAwardsView(params);
    } else if (view === "collection") {
      const needCollTax = Boolean(params.get("tag") || params.get("genre") || params.get("xtag") || params.get("xgenre")) && (!TAXONOMY || TAXON_BY_ID.size === 0);
      await Promise.all([
        CATALOG_PARTIAL ? ensureFullCatalogLoaded() : Promise.resolve(),
        ensureCollectionLoaded(),
        needCollTax ? ensureTaxonomyLoaded() : Promise.resolve(),
      ]);
      if (seq !== ROUTE_SEQ) return;
      if (needCollTax && (!TAXONOMY || TAXON_BY_ID.size === 0)) {
        $("#coll-count").textContent = "加载失败";
        const cbox = $("#coll-results");
        cbox.innerHTML = `<div class="empty-state">分类目录加载失败，请检查网络后 <button type="button" class="btn-facets" style="margin-left:8px" data-retry-route="1">重新加载</button></div>`;
        cbox.querySelector("[data-retry-route]")?.addEventListener("click", () => void route(true));
        $("#coll-pagination").innerHTML = "";
        return;
      }
      renderCollectionView(params);
    } else if (view === "work") {
      await renderWorkDetail(params.get("id") || "", seq);
      if (seq === ROUTE_SEQ) {
        refreshLoadedAllRegionsFoldsInRoot($("#work-detail-container"));
        $$("#work-detail-container .all-regions-fold").forEach(wf => { if (wf.open && wf.dataset.loaded !== "1") void loadAllRegionsIntoFold(wf); });
      }
    } else if (view === "release") {
      await renderReleaseDetail(params.get("id") || "", seq);
      if (seq === ROUTE_SEQ) {
        refreshLoadedAllRegionsFoldsInRoot($("#release-detail-container"));
        $$("#release-detail-container .all-regions-fold").forEach(rf => { if (rf.open && rf.dataset.loaded !== "1") void loadAllRegionsIntoFold(rf); });
      }
    }
  } catch (err) {
    console.error("[route] Failed to render view:", view, err);
    if (seq !== ROUTE_SEQ) return;
    const errBox = isBrowserView ? $("#cat-results")
      : view === "work" ? $("#work-detail-container")
      : view === "release" ? $("#release-detail-container")
      : view === "tag" ? $("#tag-detail-container")
      : view === "series" ? $("#series-container")
      : view === "companies" ? $("#companies-container")
      : view === "company" ? $("#company-container")
      : view === "people" ? $("#people-container")
      : view === "person" ? $("#person-container")
      : view === "taxonomy" ? $("#taxonomy-container")
      : view === "awards" ? ((params.get("mode") === "pools" || params.get("pool")) ? $("#pl-results") : ((params.get("mode") === "resources" || params.get("rseries")) ? $("#res-results") : $("#aw-results")))
      : $("#coll-results");
    const errHtml = `<div class="empty-state">页面数据加载失败，请检查网络后 <button type="button" class="btn-facets" style="margin-left:8px" data-retry-route="1">重新加载</button></div>`;
    if (isBrowserView) {
      setCatalogCountHtml("加载失败");
      setCatalogResultsHtml(errHtml, "");
      const box = $("#cat-results");
      if (box) {
        box._lastListSig = "";
        box.querySelector("[data-retry-route]")?.addEventListener("click", () => void route(true));
      }
      $("#cat-pagination").innerHTML = "";
    } else if (errBox) {
      errBox.innerHTML = errHtml;
      errBox.querySelector("[data-retry-route]")?.addEventListener("click", () => void route(true));
      if (view === "company" || view === "companies") window.scrollTo({ top: 0, behavior: "instant" });
    }
    return;
  }

  if (seq !== ROUTE_SEQ) return;
  if (!keepScroll) window.scrollTo({ top: 0, behavior: "instant" });
}

function applyMultistorePricesOverlay(msData) {
  MULTISTORE_PRICES = msData || { gog: {}, switch: {} };
  SWITCH_EXT_BY_NSUID.clear();
  for (const [extK, sp] of Object.entries(MULTISTORE_PRICES?.switch || {})) {
    for (const n of sp.slice(10, 15)) {
      if (!n) continue;
      // Prefer a known console application over its duplicate raw NSUID.
      const old = SWITCH_EXT_BY_NSUID.get(String(n));
      if (!old || old === String(n)) SWITCH_EXT_BY_NSUID.set(String(n), extK);
    }
  }
}

function syncNonGameFlags(ngList) {
  NON_GAME_WID_SET = new Set(Array.isArray(ngList) ? ngList : []);
  if (MAINSTREAM_WORKS.length) {
    for (const w of MAINSTREAM_WORKS) w.isNonGame = NON_GAME_WID_SET.has(w.id);
  }
  if (BOOT_WORKS_SUBSET?.length) {
    for (const w of BOOT_WORKS_SUBSET) w.isNonGame = NON_GAME_WID_SET.has(w.id);
  }
}

async function ensureScoringConfigLoaded() {
  if (SCORING_CFG_OBJ && hasScoringConfig()) return SCORING_CFG_OBJ;
  if (!SCORING_CFG_PROMISE) {
    SCORING_CFG_PROMISE = loadJson("./data/scoring_config.json", 30000)
      .then(cfg => {
        if (!isValidScoringConfig(cfg)) throw new Error("invalid scoring_config");
        SCORING_CFG_OBJ = cfg;
        if (cfg.main_vn_v && MAINSTREAM_WORKS.length) {
          for (const w of MAINSTREAM_WORKS) {
            if (w.vndb_v == null && cfg.main_vn_v[w.id] != null) w.vndb_v = cfg.main_vn_v[w.id];
          }
        }
        if (Array.isArray(cfg.non_game)) syncNonGameFlags(cfg.non_game);
        initScoring(cfg);
        return cfg;
      })
      .catch(err => {
        SCORING_CFG_PROMISE = null;
        throw err;
      });
  }
  return SCORING_CFG_PROMISE;
}

function scheduleScoringConfigRetry(delayMs = 3000) {
  if (hasScoringConfig() || SCORING_RETRY_TIMER) return;
  SCORING_RETRY_TIMER = setTimeout(() => {
    SCORING_RETRY_TIMER = null;
    if (hasScoringConfig()) return;
    void ensureScoringConfigLoaded()
      .then(cfg => {
        if (cfg && ROUTE_SEQ > 0) void route(true);
      })
      .catch(() => {
        if (!hasScoringConfig()) scheduleScoringConfigRetry(Math.min(delayMs * 2, 30000));
      });
  }, delayMs);
}

function hydrateOrReuseMainstreamRow(r, scoringCfg, changeFlag = null, reachPacked = 0) {
  const prev = WORK_BY_ID.get(r[0]);
  if (prev && !prev._edgeSynthesized) {
    const fresh = hydrateWork(r, false, reachPacked);
    const nextHasDesc = DESC_WID_SET.has(prev.id);
    if (changeFlag && !changeFlag.changed) {
      const prevStaticVers = (prev.vers || []).filter(v => !v._edgeAdded);
      if (
        prev.title !== fresh.title || prev.subtitle !== fresh.subtitle || prev.year !== fresh.year
        || prev.dev !== fresh.dev || prev.cov !== fresh.cov || prev.icon !== fresh.icon
        || prev.wins !== fresh.wins || prev.noms !== fresh.noms || prev.awMask !== fresh.awMask
        || prev.spct !== fresh.spct || prev.scnt !== fresh.scnt
        || prev.mc !== fresh.mc || prev.oc !== fresh.oc || prev.vndb !== fresh.vndb || prev.thinky !== fresh.thinky
        || (prev._staticDeck !== undefined ? prev._staticDeck : prev.deck) !== fresh.deck
        || prev.hasDesc !== nextHasDesc || prev.isNonGame !== fresh.isNonGame || prev.ptSig !== fresh.ptSig || prev.reachPacked !== fresh.reachPacked
        || JSON.stringify(prev.plats || []) !== JSON.stringify(fresh.plats || [])
        || JSON.stringify(prev.genres || []) !== JSON.stringify(fresh.genres || [])
        || JSON.stringify(prev.hl || []) !== JSON.stringify(fresh.hl || [])
        || JSON.stringify(prevStaticVers) !== JSON.stringify(fresh.vers || [])
      ) {
        changeFlag.changed = true;
      }
    }
    const edgeVers = (prev.vers || []).filter(v => v._edgeAdded);
    if (edgeVers.length) {
      fresh.vers = [...edgeVers, ...(fresh.vers || [])];
      fresh.ownVers = fresh.vers.filter(v => v[8] === "owned");
      fresh.borrowedVers = fresh.vers.filter(v => v[8] === "borrowed_family");
    }
    Object.assign(prev, fresh);
    prev.hasDesc = nextHasDesc;
    prev.isNonGame = NON_GAME_WID_SET.has(prev.id);
    prev._search = null;
    prev._ebScore = null;
    prev._rkEpoch = 0;
    if (prev.vndb_v == null && scoringCfg?.main_vn_v?.[prev.id] != null) {
      prev.vndb_v = scoringCfg.main_vn_v[prev.id];
    }
    applyLiveToWork(prev);
    return prev;
  }
  const w = hydrateWork(r, false, reachPacked);
  if (w.vndb_v == null && scoringCfg?.main_vn_v?.[w.id] != null) {
    w.vndb_v = scoringCfg.main_vn_v[w.id];
  }
  applyLiveToWork(w);
  WORK_BY_ID.set(w.id, w);
  return w;
}

async function hydrateMainstreamChunked(rawRows, scoringCfg, changeFlag = null, reachArr = null) {
  const CHUNK = 6500;
  const out = new Array(rawRows.length);
  for (let i = 0; i < rawRows.length; i += CHUNK) {
    const end = Math.min(rawRows.length, i + CHUNK);
    for (let j = i; j < end; j++) {
      out[j] = hydrateOrReuseMainstreamRow(rawRows[j], scoringCfg, changeFlag, reachArr ? (reachArr[j] ?? 0) : 0);
    }
    if (end < rawRows.length) {
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  }
  return out;
}

async function fetchAndHydrateFullCatalog(scoringCfgP) {
  const txtP = loadText("./data/catalog.json");
  const quickCfgP = scoringCfgP
    ? Promise.race([scoringCfgP, new Promise(resolve => setTimeout(() => resolve(null), 1200))])
    : Promise.resolve(null);
  const [txt, scoringCfg] = await Promise.all([txtP, quickCfgP]);
  if (!scoringCfg && scoringCfgP) {
    void scoringCfgP.then(lateCfg => {
      if (isValidScoringConfig(lateCfg) && !hasScoringConfig()) {
        SCORING_CFG_OBJ = lateCfg;
        if (lateCfg.main_vn_v && MAINSTREAM_WORKS.length) {
          for (const w of MAINSTREAM_WORKS) {
            if (w.vndb_v == null && lateCfg.main_vn_v[w.id] != null) w.vndb_v = lateCfg.main_vn_v[w.id];
          }
        }
        if (Array.isArray(lateCfg.non_game)) syncNonGameFlags(lateCfg.non_game);
        initScoring(lateCfg);
        if (ROUTE_SEQ > 0) void route(true);
      }
    }).catch(() => {});
  }
  await new Promise(resolve => setTimeout(resolve, 0));
  const changeFlag = { changed: false };
  const applyMeta = fullCat => {
    const prevDescSize = DESC_WID_SET.size;
    const nextDescList = Array.isArray(fullCat?.desc_wids) ? fullCat.desc_wids : [];
    const descWidsChanged = nextDescList.length !== prevDescSize || nextDescList.some(id => !DESC_WID_SET.has(id));
    SW2_NS_EXT_SET = new Set(Array.isArray(fullCat?.sw2_ns) ? fullCat.sw2_ns : []);
    DESC_WID_SET = new Set(nextDescList);
    RES_SERIES_LIST = Array.isArray(fullCat?.res_series) ? fullCat.res_series : RES_SERIES_LIST;
    RES_SERIES_BY_ID = new Map(RES_SERIES_LIST.map((rs, idx) => [rs.id, { ...rs, idx }]));
    if (isValidScoringConfig(scoringCfg)) {
      if (Array.isArray(scoringCfg.non_game)) syncNonGameFlags(scoringCfg.non_game);
      initScoring(scoringCfg);
    }
    return descWidsChanged;
  };

  const marker = '"works":[[';
  const mIdx = txt.lastIndexOf(marker);
  const endIdx = txt.lastIndexOf("]}");
  if (mIdx > 0 && endIdx > mIdx) {
    try {
      const fullCat = JSON.parse(txt.slice(0, mIdx) + '"works":[]}');
      const fullReach = Array.isArray(fullCat?.reach) ? fullCat.reach : [];
      const descWidsChanged = applyMeta(fullCat);
      const body = txt.slice(mIdx + '"works":['.length, endIdx);
      const CHUNKS = 14;
      const step = Math.floor(body.length / CHUNKS);
      const hydratedMain = [];
      let cur = 0;
      let splitOk = true;
      for (let c = 1; c <= CHUNKS; c++) {
        let arr = null;
        if (c < CHUNKS) {
          let cand = body.indexOf('],["work:', Math.max(cur + 1, c * step));
          while (cand >= 0) {
            try {
              arr = JSON.parse("[" + body.slice(cur, cand + 1) + "]");
              cur = cand + 2;
              break;
            } catch {
              cand = body.indexOf('],["work:', cand + 9);
            }
          }
          if (!arr && cur < body.length) {
            try {
              arr = JSON.parse("[" + body.slice(cur) + "]");
              cur = body.length;
            } catch {
              splitOk = false;
              break;
            }
          }
        } else if (cur < body.length) {
          try {
            arr = JSON.parse("[" + body.slice(cur) + "]");
            cur = body.length;
          } catch {
            splitOk = false;
            break;
          }
        }
        if (arr) {
          for (let j = 0; j < arr.length; j++) {
            hydratedMain.push(hydrateOrReuseMainstreamRow(arr[j], scoringCfg, changeFlag, fullReach[hydratedMain.length] ?? 0));
          }
        }
        if (cur >= body.length) break;
        await new Promise(resolve => setTimeout(resolve, 0));
      }
      if (splitOk && hydratedMain.length > 0) {
        return { fullCat, hydratedMain, descWidsChanged, bootContentChanged: changeFlag.changed };
      }
    } catch {
      // Fall through to full JSON.parse fallback
    }
  }
  const fullCat = JSON.parse(txt);
  const descWidsChanged = applyMeta(fullCat);
  const hydratedMain = await hydrateMainstreamChunked(fullCat.works || [], scoringCfg, changeFlag, Array.isArray(fullCat?.reach) ? fullCat.reach : null);
  return { fullCat, hydratedMain, descWidsChanged, bootContentChanged: changeFlag.changed };
}

async function ensureFullCatalogLoaded() {
  if (!CATALOG_PARTIAL && CATALOG) return CATALOG;
  if (!FULL_CATALOG_PROMISE) {
    FULL_CATALOG_PROMISE = (async () => {
      const { fullCat, hydratedMain, descWidsChanged, bootContentChanged } = await fetchAndHydrateFullCatalog(
        ensureScoringConfigLoaded().catch(() => null),
      );
      if (LIVE) {
        for (const w of hydratedMain) applyLiveToWork(w);
      }
      const canonicalIds = new Set(hydratedMain.map(w => w.id));
      const bootDropped = Boolean(BOOT_WORKS_SUBSET && BOOT_WORKS_SUBSET.some(bw => !canonicalIds.has(bw.id)));
      if (bootDropped) {
        BOOT_WORKS_SUBSET = BOOT_WORKS_SUBSET.filter(bw => canonicalIds.has(bw.id));
      }
      const canonicalAids = new Set();
      const canonicalMsKeys = new Set();
      for (const w of hydratedMain) {
        for (const s of (w.stAll || [])) if (s[0]) canonicalAids.add(Number(s[0]));
        for (const m of (w.msAll || [])) if (m[0] && m[1]) canonicalMsKeys.add(`${m[0]}:${m[1]}`);
      }
      const prevSynth = MAINSTREAM_WORKS.filter(w => w._edgeSynthesized);
      const keptSynth = prevSynth.filter(w => {
        if (canonicalIds.has(w.id)) return false;
        if ((w.stAll || []).some(s => s[0] && canonicalAids.has(Number(s[0])))) return false;
        if ((w.msAll || []).some(m => m[0] && m[1] && canonicalMsKeys.has(`${m[0]}:${m[1]}`))) return false;
        return true;
      });
      MAINSTREAM_WORKS = keptSynth.length ? [...keptSynth, ...hydratedMain] : hydratedMain;
      if (VN_LOADED) {
        const prevVn = ALL_WORKS.filter(w => w.tier === "specialist_vn");
        ALL_WORKS = [...MAINSTREAM_WORKS, ...prevVn];
      } else {
        ALL_WORKS = MAINSTREAM_WORKS;
      }
      const taxBackfilled = backfillWorksTaxonomy(ALL_WORKS);
      CATALOG = fullCat;
      CATALOG_PARTIAL = false;
      rebuildAllWorkLookupMaps();
      let ownReconciled = false;
      if (LIVE_OWNED_MAP.size > 0 || LIVE_MS_OWNED_MAP.size > 0 || LIVE_REVOKED_SET.size > 0 || LIVE_MS_REVOKED_SET.size > 0) {
        LIVE_APPLIED_OWNED.clear();
        LIVE_APPLIED_MS_OWNED.clear();
        ownReconciled = applyEdgeOwnershipDelta(
          [...LIVE_OWNED_MAP.entries()].map(([a, inf]) => [a, null, inf.shareable ? 1 : 0]),
          [...LIVE_REVOKED_SET],
          [...LIVE_MS_OWNED_MAP.values()].map(inf => [
            inf.store, inf.extId, null, inf.shareable ? 1 : 0, inf.title, inf.kind,
          ]),
          [...LIVE_MS_REVOKED_SET],
        );
      }
      rebuildSwitchOrdAnchors();
      LIVE_SALE_VER += 1;
      updateRegionUI();
      if (!hasScoringConfig()) scheduleScoringConfigRetry();
      const activeWorksBrowser = Boolean($("#view-catalog") && !$("#view-catalog").hidden && objMode === "works");
      if ((activeWorksBrowser || descWidsChanged || bootContentChanged || bootDropped || ownReconciled || taxBackfilled) && ROUTE_SEQ > 0) {
        void route(true);
      } else {
        refreshSeriesDependentActiveView();
      }
      return CATALOG;
    })().catch(err => {
      FULL_CATALOG_PROMISE = null;
      throw err;
    });
  }
  return FULL_CATALOG_PROMISE;
}

let STATIC_LIVE_PROMISE = null;

function applyStaticLiveOverlay(lateLive) {
  const hasLiveData = Boolean(
    lateLive && typeof lateLive === "object"
    && (Object.keys(lateLive.steam || {}).length || Object.keys(lateLive.oc || {}).length || Object.keys(lateLive.mc || {}).length)
  );
  if (!hasLiveData) return false;
  const existingSteam = LIVE?.steam || {};
  const nowLateMs = Date.now();
  const mergedSteam = { ...(lateLive.steam || {}) };
  for (const [sKey, sRow] of Object.entries(mergedSteam)) {
    if (Object.prototype.hasOwnProperty.call(existingSteam, sKey)) continue;
    if (!Array.isArray(sRow) || sRow.length < 8) continue;
    const cEntry = ALL_REGIONS_CACHE.get(sKey.startsWith("b:") ? `bundle:${sKey.slice(2)}` : `app:${sKey}`);
    const validCache = (cEntry && (nowLateMs - (cEntry._cachedAt || 0)) <= LIVE_QUOTE_TTL_MS) ? cEntry : null;
    const hasDel = LIVE_DELIST_STAMP.has(sKey);
    if (!validCache?.regions && !hasDel) continue;
    const cleanRow = sRow.slice();
    let kb = cleanRow.length >= 9 ? (cleanRow[8] ?? 15) : 15;
    for (const [rk, bit, pIdx] of [["cn", 1, 4], ["hk", 2, 5], ["jp", 4, 6], ["us", 8, 7]]) {
      if (hasDel && !LIVE_FIELD_STAMPS.has(`${sKey}:p:${rk}`)) {
        cleanRow[pIdx] = 0;
      }
      if (validCache?.regions && (!validCache.regions[rk] || validCache.regions[rk].st === -1)) {
        if (!LIVE_FIELD_STAMPS.has(`${sKey}:p:${rk}`)) cleanRow[pIdx] = 0;
        if (!LIVE_FIELD_STAMPS.has(`${sKey}:st2:${rk}`)) kb &= ~bit;
      }
    }
    if (cleanRow.length >= 9) cleanRow[8] = kb;
    else if (kb !== 15) cleanRow.push(kb);
    mergedSteam[sKey] = cleanRow;
  }
  LIVE = { ...lateLive, steam: { ...mergedSteam, ...existingSteam } };
  for (const w of ALL_WORKS) applyLiveToWork(w);
  if (RELEASES) {
    for (const r of RELEASES) applyLiveToRelease(r);
  }
  if (COLLECTION?.offers) syncLiveIntoCollectionOffers();
  LIVE_SALE_VER += 1;
  return true;
}

function ensureStaticLiveLoaded() {
  if (LIVE?.steam && Object.keys(LIVE.steam).length) {
    return Promise.resolve(LIVE);
  }
  if (STATIC_LIVE_PROMISE) return STATIC_LIVE_PROMISE;
  STATIC_LIVE_PROMISE = loadJson(`./data/live.json?t=${Math.floor(Date.now() / 300000)}`, 30000)
    .then(lateLive => {
      const applied = applyStaticLiveOverlay(lateLive);
      if (!applied) {
        STATIC_LIVE_PROMISE = null;
        return null;
      }
      return lateLive;
    })
    .catch(() => {
      STATIC_LIVE_PROMISE = null;
      return null;
    });
  return STATIC_LIVE_PROMISE;
}

function ensureMultistorePricesLoaded() {
  if (Object.keys(MULTISTORE_PRICES?.gog || {}).length || Object.keys(MULTISTORE_PRICES?.switch || {}).length) {
    return Promise.resolve(MULTISTORE_PRICES);
  }
  if (MS_PRICES_PROMISE) return MS_PRICES_PROMISE;
  MS_PRICES_PROMISE = loadJson("./data/multistore_prices.json", 30000)
    .then(lateMs => {
      if (lateMs && typeof lateMs === "object" && (Object.keys(lateMs.gog || {}).length || Object.keys(lateMs.switch || {}).length)) {
        applyMultistorePricesOverlay(lateMs);
        return lateMs;
      }
      MS_PRICES_PROMISE = null;
      return { gog: {}, switch: {} };
    })
    .catch(() => {
      MS_PRICES_PROMISE = null;
      return { gog: {}, switch: {} };
    });
  return MS_PRICES_PROMISE;
}

function startBackgroundOverlays() {
  if (OVERLAYS_PROMISE) return OVERLAYS_PROMISE;
  const liveP = ensureStaticLiveLoaded();
  const msP = ensureMultistorePricesLoaded();
  OVERLAYS_PROMISE = Promise.all([liveP, msP]).then(([lateLive, lateMs]) => {
    OVERLAYS_SETTLED = true;
    let overlayChanged = Boolean(
      lateLive && typeof lateLive === "object"
      && (Object.keys(lateLive.steam || {}).length || Object.keys(lateLive.oc || {}).length || Object.keys(lateLive.mc || {}).length)
    );
    const hasMsData = Boolean(
      lateMs && typeof lateMs === "object"
      && (Object.keys(lateMs.gog || {}).length || Object.keys(lateMs.switch || {}).length)
    );
    if (hasMsData) {
      overlayChanged = true;
    }
    if (overlayChanged && ROUTE_SEQ > 0) {
      updateRegionUI();
      void route(true);
    }
  });
  return OVERLAYS_PROMISE;
}

let BOOT_READY = false;
let BOOT_PROMISE = null;
let BOOT_DOM_BOUND = false;
let CATALOG_FILTERS_BOUND = false;

function syncBootViewVisibilityForHash() {
  const raw = (location.hash || "#works").slice(1);
  const [viewRaw, qs = ""] = raw.split("?");
  const params = new URLSearchParams(qs);
  let view = ["works", "catalog", "releases", "taxonomy", "tag", "series", "people", "person", "companies", "company", "awards", "collection", "work", "release"].includes((viewRaw || "").toLowerCase())
    ? viewRaw.toLowerCase()
    : "works";
  if (view === "people" && params.get("id")) view = "person";
  const viewToSec = {
    works: "view-catalog",
    catalog: "view-catalog",
    releases: "view-catalog",
    awards: "view-awards",
    collection: "view-collection",
    work: "view-work",
    release: "view-release",
    taxonomy: "view-taxonomy",
    tag: "view-tag",
    series: "view-series",
    companies: "view-companies",
    company: "view-company",
    people: "view-people",
    person: "view-person",
  };
  const navMap = {
    works: "works",
    catalog: "works",
    releases: "releases",
    awards: "awards",
    collection: "collection",
    work: "works",
    release: "releases",
    taxonomy: "taxonomy",
    tag: "taxonomy",
    series: "series",
    companies: "companies",
    company: "companies",
    people: "people",
    person: "people",
  };
  const targetId = viewToSec[view] || "view-catalog";
  const navKey = navMap[view] || "works";
  for (const secId of ["view-catalog", "view-awards", "view-collection", "view-work", "view-release", "view-taxonomy", "view-tag", "view-series", "view-people", "view-person", "view-companies", "view-company"]) {
    const sec = document.getElementById(secId);
    if (sec) sec.hidden = secId !== targetId;
  }
  $$(".main-nav a").forEach(a => {
    if (a.getAttribute("data-nav") === navKey) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  const isBrowserView = view === "works" || view === "releases" || view === "catalog";
  const boxEl = isBrowserView ? $("#cat-results")
    : view === "work" ? $("#work-detail-container")
    : view === "release" ? $("#release-detail-container")
    : view === "taxonomy" ? $("#taxonomy-container")
    : view === "tag" ? $("#tag-detail-container")
    : view === "series" ? $("#series-container")
    : view === "companies" ? $("#companies-container")
    : view === "company" ? $("#company-container")
    : view === "people" ? $("#people-container")
    : view === "person" ? $("#person-container")
    : view === "awards" ? ((params.get("mode") === "pools" || params.get("pool")) ? $("#pl-results") : ((params.get("mode") === "resources" || params.get("rseries")) ? $("#res-results") : $("#aw-results")))
    : $("#coll-results");
  return { view, params, isBrowserView, targetId, boxEl };
}

function renderBootErrorIntoActiveView() {
  const { isBrowserView, boxEl } = syncBootViewVisibilityForHash();
  const errHtml = `<div class="empty-state">页面数据加载失败，请检查网络后 <button type="button" class="btn-facets" style="margin-left:8px" data-retry-route="1">重新加载</button></div>`;
  if (isBrowserView) {
    setCatalogCountHtml("加载失败");
    setCatalogResultsHtml(errHtml, "");
    const box = $("#cat-results");
    if (box) {
      box._lastListSig = "";
      box.querySelector("[data-retry-route]")?.addEventListener("click", () => void boot());
    }
    const pag = $("#cat-pagination");
    if (pag) pag.innerHTML = "";
  } else if (boxEl) {
    boxEl.innerHTML = errHtml;
    boxEl.querySelector("[data-retry-route]")?.addEventListener("click", () => void boot());
  }
}

function bindBootDomListenersOnce() {
  if (BOOT_DOM_BOUND) return;
  BOOT_DOM_BOUND = true;
  $("#btn-live-sync")?.addEventListener("click", () => { if (BOOT_READY) void triggerManualLiveSync(); });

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
    const storeTabBtn = e.target.closest("button[data-reg-store]");
    if (storeTabBtn) {
      e.stopPropagation();
      activeRegStoreFilter = storeTabBtn.dataset.regStore || "";
      renderRegionPickerLists(regFilterQ?.value || "");
      return;
    }
    const btn = e.target.closest("button[data-region]");
    if (!btn || !REGION_META[btn.dataset.region]) return;
    activeRegion = btn.dataset.region;
    safeStorageSet("ga_region", activeRegion);
    closeRegPopover();
    updateRegionUI();
    if (!BOOT_READY) return;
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
    const edTab = e.target.closest("button.edition-tab-btn");
    if (edTab) {
      const grp = edTab.closest(".edition-allreg-group");
      const foldEl = grp ? $(".all-regions-fold", grp) : null;
      if (!foldEl) return;
      $$("button.edition-tab-btn", grp).forEach(b => {
        const isSel = b === edTab;
        b.classList.toggle("active", isSel);
        b.setAttribute("aria-selected", String(isSel));
      });
      const st = edTab.dataset.edStore || "steam";
      const msid = edTab.dataset.edMsid || "";
      const appid = edTab.dataset.edAppid || "";
      const bundleid = edTab.dataset.edBundleid || "";
      const lbl = edTab.dataset.edLabel || "";
      const storeLbl = st === "nintendo_eshop" ? "Nintendo eShop" : st === "gog" ? "GOG" : "Steam";
      const nsHk = edTab.dataset.nsuidHk || "";
      const nsJp = edTab.dataset.nsuidJp || "";
      const nsUs = edTab.dataset.nsuidUs || "";
      const strictNs = edTab.dataset.strictNsuids === "1";
      const nextKey = buildAllRegCacheKey({
        store: st,
        msid,
        appid,
        bundleid,
        nsuidHk: nsHk,
        nsuidJp: nsJp,
        nsuidUs: nsUs,
        strictNsuids: strictNs,
      });
      if (foldEl.dataset.allregKey === nextKey) {
        OPEN_ALLREG_KEYS.add(nextKey);
        foldEl.open = true;
        void loadAllRegionsIntoFold(foldEl, false);
        return;
      }
      foldEl.dataset.allregStore = st;
      foldEl.dataset.allregMsid = msid;
      foldEl.dataset.allregAppid = appid;
      foldEl.dataset.allregBundleid = bundleid;
      foldEl.dataset.allregKey = nextKey;
      foldEl.dataset.nsuidHk = nsHk;
      foldEl.dataset.nsuidJp = nsJp;
      foldEl.dataset.nsuidUs = nsUs;
      foldEl.dataset.strictNsuids = strictNs ? "1" : "0";
      foldEl.dataset.loaded = "0";
      delete foldEl.dataset.inflightKey;
      delete foldEl._steamAllRegSnap;
      delete foldEl._msAllRegSnap;
      const sumTitle = $(".all-reg-summary-title", foldEl);
      if (sumTitle) sumTitle.textContent = `查看 ${storeLbl} 各地区价格${lbl ? ` · ${lbl}` : ""}`;
      const inlineSt = $(".all-reg-inline-stat", foldEl);
      if (inlineSt) inlineSt.textContent = "正在查询各地区价格… ▾";
      const bodyEl = $(".all-regions-body", foldEl);
      if (bodyEl) bodyEl.innerHTML = `<div style="color:#64748b;font-size:0.8rem">正在查询各地区价格…</div>`;
      OPEN_ALLREG_KEYS.add(nextKey);
      foldEl.open = true;
      void loadAllRegionsIntoFold(foldEl, false);
      return;
    }
    if (regPopover && !regPopover.hidden && !regPicker?.contains(e.target)) {
      closeRegPopover();
    }
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape") closeRegPopover();
  });
  document.addEventListener("toggle", e => {
    const el = e.target;
    if (el instanceof HTMLDetailsElement && el.classList.contains("all-regions-fold")) {
      const k = el.dataset.allregKey || "";
      if (k) {
        if (el.open) OPEN_ALLREG_KEYS.add(k);
        else OPEN_ALLREG_KEYS.delete(k);
      }
      if (el.open) void loadAllRegionsIntoFold(el);
    }
  }, true);

  // Facet drawer toggle & facet pill handlers
  $("#btn-toggle-facets").addEventListener("click", () => {
    facetDrawerOpen = !facetDrawerOpen;
    $("#facet-drawer").hidden = !facetDrawerOpen;
    $("#btn-toggle-facets").setAttribute("aria-expanded", String(facetDrawerOpen));
  });

  const cycleTriStateFacet = (posSet, negSet, val, forceExclude = false, exclusiveFamPrefix = "") => {
    if (val === "") {
      posSet.clear();
      negSet.clear();
      return;
    }
    if (forceExclude) {
      posSet.delete(val);
      if (negSet.has(val)) negSet.delete(val);
      else negSet.add(val);
      return;
    }
    if (posSet.has(val)) {
      posSet.delete(val);
      negSet.add(val);
    } else if (negSet.has(val)) {
      negSet.delete(val);
    } else {
      if (exclusiveFamPrefix) {
        for (const ex of [...posSet]) {
          if (ex.startsWith(exclusiveFamPrefix)) posSet.delete(ex);
        }
      }
      posSet.add(val);
    }
  };

  const getFacetSetsForPill = pill => {
    if (pill.dataset.rkind !== undefined) {
      return { pos: ACTIVE_FACETS.rkinds, neg: ACTIVE_FACETS.xrkinds, val: pill.dataset.rkind, fam: "" };
    }
    if (pill.dataset.qual) {
      const qk = pill.dataset.qual;
      const fam = qk.startsWith("mc_") ? "mc_" : qk.startsWith("oc_") ? "oc_" : qk.startsWith("vndb_") ? "vndb_" : "";
      return { pos: ACTIVE_FACETS.quals, neg: ACTIVE_FACETS.xquals, val: qk, fam };
    }
    const group = pill.closest("[data-facet]");
    if (!group) return null;
    const map = {
      award: [ACTIVE_FACETS.awards, ACTIVE_FACETS.xawards],
      res: [ACTIVE_FACETS.resSet, ACTIVE_FACETS.xres],
      dur: [ACTIVE_FACETS.durs, ACTIVE_FACETS.xdurs],
      reach: [ACTIVE_FACETS.reaches, ACTIVE_FACETS.xreaches],
      store: [ACTIVE_FACETS.stores, ACTIVE_FACETS.xstores],
      prod: [ACTIVE_FACETS.prods, ACTIVE_FACETS.xprods],
      avail: [ACTIVE_FACETS.avails, ACTIVE_FACETS.xavails],
      lang: [ACTIVE_FACETS.langs, ACTIVE_FACETS.xlangs],
      drm: [ACTIVE_FACETS.drms, ACTIVE_FACETS.xdrms],
      deal: [ACTIVE_FACETS.deals, ACTIVE_FACETS.xdeals],
      own: [ACTIVE_FACETS.owns, ACTIVE_FACETS.xowns],
      mp: [ACTIVE_FACETS.mps, ACTIVE_FACETS.xmps],
    };
    const pair = map[group.dataset.facet];
    return pair ? { pos: pair[0], neg: pair[1], val: pill.dataset.val, fam: "" } : null;
  };

  $("#facet-drawer").addEventListener("click", e => {
    const pill = e.target.closest("button.fpill");
    if (!pill || !ACTIVE_FACETS) return;
    if (pill.id === "f-include-vn") {
      ACTIVE_FACETS.incVn = !ACTIVE_FACETS.incVn;
      pushFacetState();
      return;
    }
    const target = getFacetSetsForPill(pill);
    if (target) {
      cycleTriStateFacet(target.pos, target.neg, target.val, Boolean(e.altKey), target.fam);
      pushFacetState();
    }
  });

  $("#facet-drawer").addEventListener("contextmenu", e => {
    const pill = e.target.closest("button.fpill");
    if (!pill || !ACTIVE_FACETS || pill.id === "f-include-vn") return;
    const target = getFacetSetsForPill(pill);
    if (target && target.val !== "") {
      e.preventDefault();
      cycleTriStateFacet(target.pos, target.neg, target.val, true, target.fam);
      pushFacetState();
    }
  });

  const bindSelectToSet = (selId, posProp, negProp) => {
    $(selId).addEventListener("change", e => {
      if (!ACTIVE_FACETS) return;
      const v = e.target.value;
      const posSet = ACTIVE_FACETS[posProp];
      const negSet = ACTIVE_FACETS[negProp];
      if (!v) {
        posSet.clear();
      } else {
        negSet.delete(v);
        posSet.add(v);
      }
      pushFacetState();
    });
  };
  bindSelectToSet("#f-award-series", "seriesSet", "xseries");
  bindSelectToSet("#f-domain", "doms", "xdoms");
  if ($("#f-resource")) bindSelectToSet("#f-resource", "resSet", "xres");
  const fGenreBindEl = $("#f-genre");
  if (fGenreBindEl) {
    fGenreBindEl.addEventListener("change", e => {
      if (!ACTIVE_FACETS) return;
      const v = e.target.value;
      if (!v) return;
      const posSet = ACTIVE_FACETS.genres;
      const negSet = ACTIVE_FACETS.xgenres;
      if (posSet.has(v)) {
        posSet.delete(v);
      } else {
        negSet.delete(v);
        posSet.add(v);
      }
      pushFacetState();
    });
  }
  bindSelectToSet("#f-year", "years", "xyears");
  bindSelectToSet("#f-system", "systems", "xsystems");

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
    if (BOOT_READY) void route(true);
  }));

  $$("[data-award-mode]").forEach(btn => btn.addEventListener("click", () => {
    const m = btn.dataset.awardMode;
    const next = new URLSearchParams();
    if (m === "explorer" || m === "pools" || m === "resources") next.set("mode", m);
    navigate("awards", next, false);
  }));
  const awForm = $("#award-form");
  awForm.elements.q.addEventListener("input", e => {
    if (e.isComposing) return;
    clearTimeout(qTimer);
    qTimer = setTimeout(() => { if (BOOT_READY) syncAwardsFromForm("q"); }, 160);
  });
  awForm.addEventListener("change", e => { if (BOOT_READY && e.target.name !== "q") syncAwardsFromForm(e.target.name); });
  awForm.addEventListener("submit", e => e.preventDefault());
  awForm.addEventListener("reset", e => {
    e.preventDefault();
    navigate("awards", new URLSearchParams("mode=explorer"), false);
  });

  const plForm = $("#pool-form");
  plForm.elements.q.addEventListener("input", e => {
    if (e.isComposing) return;
    clearTimeout(qTimer);
    qTimer = setTimeout(() => { if (BOOT_READY) syncPoolsFromForm("q"); }, 160);
  });
  plForm.addEventListener("change", e => { if (BOOT_READY && e.target.name !== "q") syncPoolsFromForm(e.target.name); });
  plForm.addEventListener("submit", e => e.preventDefault());
  plForm.addEventListener("reset", e => {
    e.preventDefault();
    navigate("awards", new URLSearchParams("mode=pools"), false);
  });

  const resForm = $("#res-form");
  if (resForm) {
    resForm.elements.q.addEventListener("input", e => {
      if (e.isComposing) return;
      clearTimeout(qTimer);
      qTimer = setTimeout(() => { if (BOOT_READY) syncResourcesFromForm("q"); }, 160);
    });
    resForm.addEventListener("change", e => { if (BOOT_READY && e.target.name !== "q") syncResourcesFromForm(e.target.name); });
    resForm.addEventListener("submit", e => e.preventDefault());
    resForm.addEventListener("reset", e => {
      e.preventDefault();
      navigate("awards", new URLSearchParams("mode=resources"), false);
    });
  }

  $$("[data-coll-mode]").forEach(btn => btn.addEventListener("click", () => {
    collMode = btn.dataset.collMode;
    const next = new URLSearchParams(parseHash().params);
    if (collMode === "offers") next.set("mode", "offers");
    else next.delete("mode");
    next.delete("page");
    navigate("collection", next, false);
  }));
  const collForm = $("#coll-form");
  collForm.elements.q.addEventListener("input", e => {
    if (e.isComposing) return;
    clearTimeout(qTimer);
    qTimer = setTimeout(() => { if (BOOT_READY) syncCollFromForm("q"); }, 160);
  });
  collForm.addEventListener("change", e => { if (BOOT_READY && e.target.name !== "q") syncCollFromForm(e.target.name || ""); });
  collForm.addEventListener("submit", e => e.preventDefault());
  collForm.addEventListener("reset", e => {
    e.preventDefault();
    navigate("collection", collMode === "offers" ? new URLSearchParams("mode=offers") : new URLSearchParams(), false);
  });
  $("#coll-sort").addEventListener("change", () => { if (BOOT_READY) syncCollFromForm("sort"); });

  window.addEventListener("hashchange", () => {
    if (!BOOT_READY) {
      const { view, isBrowserView, boxEl } = syncBootViewVisibilityForHash();
      const ph = view === "work" ? "正在加载作品详情…"
        : view === "release" ? "正在加载版本详情…"
        : view === "taxonomy" ? "正在加载分类目录…"
        : view === "tag" ? "正在加载分类详情…"
        : view === "series" ? "正在加载游戏系列…"
        : view === "companies" || view === "company" ? "正在加载厂商…"
        : view === "people" ? "正在加载创作者目录…"
        : view === "person" ? "正在加载创作者档案…"
        : "正在加载…";
      if (isBrowserView) {
        setCatalogCountHtml("正在加载…");
        setCatalogResultsHtml(`<div class="empty-state">${ph}</div>`, "");
      } else if (boxEl) {
        boxEl.innerHTML = `<div class="empty-state">${ph}</div>`;
      }
      void boot();
      return;
    }
    void route(false);
  });
  $$(".main-nav a").forEach(a => a.addEventListener("click", () => {
    if (!BOOT_READY) {
      setTimeout(() => { if (!BOOT_READY && !BOOT_PROMISE) void boot(); }, 0);
    }
  }));
  $("#cat-q")?.addEventListener("focus", () => {
    if (BOOT_READY && CATALOG_PARTIAL) void ensureFullCatalogLoaded().catch(() => {});
  }, { once: true });
  $("#btn-toggle-facets")?.addEventListener("pointerdown", () => {
    if (BOOT_READY && CATALOG_PARTIAL) void ensureFullCatalogLoaded().catch(() => {});
  }, { once: true });
}

async function boot() {
  bindBootDomListenersOnce();
  if (BOOT_READY) {
    await route(false);
    return;
  }
  if (BOOT_PROMISE) return BOOT_PROMISE;
  BOOT_PROMISE = (async () => {
    try {
      const initRawHash = (location.hash || "#works").slice(1);
      const [initViewRaw, initQs = ""] = initRawHash.split("?");
      const initParams = new URLSearchParams(initQs);
      let initView = ["works", "catalog", "releases", "taxonomy", "tag", "series", "people", "person", "companies", "company", "awards", "collection", "work", "release"].includes(initViewRaw)
        ? initViewRaw
        : "works";
      if (initView === "people" && initParams.get("id")) initView = "person";
      const needInitReleases = initView === "releases" || initView === "release";
      const needInitAwards = initView === "awards" || initView === "release" || initView === "work";
      const needInitPools = initView === "awards" && (initParams.get("mode") === "pools" || Boolean(initParams.get("pool")));
      const needInitResources = initView === "awards" && (initParams.get("mode") === "resources" || Boolean(initParams.get("rseries")));
      const needInitColl = initView === "collection";
      const needInitSeries = initView === "series";
      if (initView === "people") void ensurePeopleIndexLoaded().catch(() => {});
      if (initView === "person" && initParams.get("id")) void fetchPersonDetail(initParams.get("id")).catch(() => {});
      if (initView === "work" || initView === "release") {
        void ensureAwardsLoaded().catch(() => {});
        void ensurePriceLowsLoaded().catch(() => {});
        if (initView === "work") void ensureSeriesLoaded().catch(() => {});
      }

      // Stage 1: tiny critical-path boot (~85 KB gz) so first cards paint immediately even on slow links
      const [bootData, taxData] = await Promise.all([
        loadJson("./data/boot_catalog.json", 15000).catch(() => null),
        loadJson("./data/taxonomy.json", 15000).catch(() => null),
      ]);
      initTaxonomyIndex(taxData);

      if (bootData && Array.isArray(bootData.works) && bootData.works.length) {
        CATALOG = bootData;
        CATALOG_PARTIAL = true;
        SW2_NS_EXT_SET = new Set(Array.isArray(bootData.sw2_ns) ? bootData.sw2_ns : []);
        DESC_WID_SET = new Set(Array.isArray(bootData.desc_wids) ? bootData.desc_wids : []);
        NON_GAME_WID_SET = new Set(Array.isArray(bootData.non_game) ? bootData.non_game : []);
        RES_SERIES_LIST = Array.isArray(bootData.res_series) ? bootData.res_series : [];
        RES_SERIES_BY_ID = new Map(RES_SERIES_LIST.map((rs, idx) => [rs.id, { ...rs, idx }]));
        seedBootScores(bootData.boot_scores, bootData.port_lag);
        const bootReach = Array.isArray(bootData.reach) ? bootData.reach : [];
        MAINSTREAM_WORKS = bootData.works.map((r, idx) => hydrateWork(r, false, bootReach[idx] ?? 0));
        BOOT_WORKS_SUBSET = MAINSTREAM_WORKS.slice();
        ALL_WORKS = MAINSTREAM_WORKS;
        for (const w of MAINSTREAM_WORKS) indexWorkIntoLookupMaps(w);
      } else {
        const { fullCat, hydratedMain } = await fetchAndHydrateFullCatalog(
          ensureScoringConfigLoaded().catch(() => null),
        );
        CATALOG = fullCat;
        CATALOG_PARTIAL = false;
        MAINSTREAM_WORKS = hydratedMain;
        ALL_WORKS = MAINSTREAM_WORKS;
        rebuildAllWorkLookupMaps();
        rebuildSwitchOrdAnchors();
        if (!hasScoringConfig()) scheduleScoringConfigRetry();
      }

      const initNeedsImmediateFull = CATALOG_PARTIAL && (() => {
        if (initView === "works" || initView === "catalog") {
          const parsed = parseFacetsFromParams(initView, initParams);
          return parsed.mode !== "works" || !isBootableWorksView(parsed.f, initParams.get("page"));
        }
        if (initView === "work") return !WORK_BY_ID.has(initParams.get("id") || "");
        if (initView === "taxonomy") return false;
        if (initView === "series" && !initParams.get("id")) return false;
        if (initView === "people" || initView === "companies") return false;
        return true;
      })();

      const kickStage2 = () => {
        startBackgroundOverlays();
        if (CATALOG_PARTIAL) {
          void ensureFullCatalogLoaded().then(() => initEdgeBootstrap()).catch(() => {});
        } else {
          void initEdgeBootstrap();
        }
        void ensureSeriesLoaded().then(serLoaded => {
          if (serLoaded) refreshSeriesDependentActiveView();
        });
      };

      if (initNeedsImmediateFull) {
        if (needInitReleases) void ensureReleasesLoaded().catch(() => {});
        if (needInitAwards) void ensureAwardsLoaded().catch(() => {});
        if (needInitPools) void ensurePoolsLoaded().catch(() => {});
        if (needInitResources) void ensureResourcesLoaded().catch(() => {});
        if (needInitColl) void ensureCollectionLoaded().catch(() => {});
        if (needInitSeries) void ensureSeriesLoaded().catch(() => {});
        void ensureFullCatalogLoaded().catch(() => {});
        startBackgroundOverlays();
      } else if (needInitSeries) {
        void ensureSeriesLoaded().catch(() => {});
      }
      if (!CATALOG_FILTERS_BOUND) {
        initCatalogFilters();
        CATALOG_FILTERS_BOUND = true;
      }
      BOOT_READY = true;
      await route(false);
      if (initNeedsImmediateFull) {
        kickStage2();
      } else {
        setTimeout(() => {
          startBackgroundOverlays();
          void ensureSeriesLoaded().then(serLoaded => {
            if (serLoaded) refreshSeriesDependentActiveView();
          });
        }, 120);
        setTimeout(() => {
          if (CATALOG_PARTIAL) {
            void ensureFullCatalogLoaded().then(() => initEdgeBootstrap()).catch(() => {});
          } else {
            void initEdgeBootstrap();
          }
        }, 750);
      }
      initGithubPagesAutoUpgrade();
    } catch {
      renderBootErrorIntoActiveView();
    } finally {
      BOOT_PROMISE = null;
    }
  })();
  return BOOT_PROMISE;
}

// ============================================================================
// MobyGames-Grade Credits & People Graph Frontend Module
// ============================================================================

const PEOPLE_SHARDS = 128;
const CREDITS_SHARDS = 128;

const DEFAULT_CREDIT_ROLES = [
  ["director", "导演", "Director"],
  ["creative_director", "创意总监", "Creative Director"],
  ["producer", "制作人", "Producer"],
  ["executive_producer", "执行制作人", "Executive Producer"],
  ["solo_creator", "独立主创", "Solo Creator"],
  ["game_designer", "游戏设计", "Game Designer"],
  ["level_designer", "关卡设计", "Level Designer"],
  ["narrative_designer", "叙事设计", "Narrative Designer"],
  ["systems_designer", "系统设计", "Systems Designer"],
  ["writer", "编剧", "Writer"],
  ["scenario", "剧本", "Scenario"],
  ["editor", "文本编辑", "Editor"],
  ["translator", "翻译", "Translator"],
  ["author", "作者", "Author"],
  ["art_director", "美术总监", "Art Director"],
  ["artist", "美术", "Artist"],
  ["character_designer", "角色设计", "Character Designer"],
  ["animator", "动画", "Animator"],
  ["programmer", "程序", "Programmer"],
  ["engine_programmer", "引擎程序", "Engine Programmer"],
  ["technical_director", "技术总监", "Technical Director"],
  ["composer", "作曲", "Composer"],
  ["sound_designer", "音效设计", "Sound Designer"],
  ["songs", "歌曲", "Theme Songs"],
  ["performer", "演出", "Performer"],
  ["voice_actor", "配音", "Voice Actor"],
  ["qa", "测试", "QA"],
  ["staff", "其他", "Staff"],
];

const DEFAULT_CREDIT_DEPTS = [
  ["direction", "导演制作"],
  ["design", "设计"],
  ["writing", "剧本"],
  ["art", "美术"],
  ["engineering", "程序"],
  ["audio", "音乐演出"],
  ["support", "其他"],
];

const PERSON_EXT_LABELS = {
  mobygames_person: "MobyGames",
  wikidata: "Wikidata",
  wikipedia_en: "英文 Wikipedia",
  wikipedia_ja: "日文 Wikipedia",
  vgmdb_artist: "VGMdb",
  vndb_staff: "VNDB",
  imdb_name: "IMDb",
  musicbrainz_artist: "MusicBrainz",
  igdb_person: "IGDB",
};

let PEOPLE_INDEX_DATA = null;
let PEOPLE_INDEX_PROMISE = null;
let PEOPLE_LIST = [];
let PEOPLE_BY_ID = new Map();
const PEOPLE_SHARD_CACHE = new Map();
const CREDITS_SHARD_CACHE = new Map();

function fnv1aShard(entityId, numShards = 128) {
  let h = 0x811c9dc5;
  const bytes = new TextEncoder().encode(String(entityId || ""));
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i];
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h % numShards;
}

function creditRoleLabel(roleIdx) {
  const arr = PEOPLE_INDEX_DATA?.roles || DEFAULT_CREDIT_ROLES;
  return arr[roleIdx]?.[1] || "主创";
}

function creditDeptLabel(deptIdx) {
  const arr = PEOPLE_INDEX_DATA?.depts || DEFAULT_CREDIT_DEPTS;
  return arr[deptIdx]?.[1] || "其他";
}

const DEFAULT_CHAR_IMPS = [
  ["main", "主角"],
  ["primary", "主要角色"],
  ["side", "配角"],
  ["appears", "客串"],
  ["unknown", "出演角色"],
];

function charImpLabel(impIdx) {
  const arr = PEOPLE_INDEX_DATA?.char_imp || DEFAULT_CHAR_IMPS;
  return arr[impIdx]?.[1] || "出演角色";
}

function initPeopleIndex(raw) {
  if (!raw || !Array.isArray(raw.people)) return;
  PEOPLE_INDEX_DATA = raw;
  PEOPLE_BY_ID = new Map();
  PEOPLE_LIST = raw.people.map(r => {
    const [id, name, zh, ja, cc, topRoles, topDepts, totW, mainCnt, ownCnt, wins, mobyId, samples, hasKeyLead, hasCore, hasVa] = r;
    const disp = (zh && zh.trim()) ? zh.trim() : name;
    const subParts = [
      (zh && name && zh !== name) ? name : "",
      (ja && ja !== disp && ja !== name) ? ja : "",
    ].filter(Boolean);
    const obj = {
      id,
      name,
      zh: zh || null,
      ja: ja || null,
      disp,
      sub: subParts.join(" · "),
      cc: cc || null,
      topRoles: Array.isArray(topRoles) ? topRoles : [],
      topDepts: Array.isArray(topDepts) ? topDepts : [],
      totW: Number(totW || 0),
      mainCnt: Number(mainCnt || 0),
      ownCnt: Number(ownCnt || 0),
      wins: Number(wins || 0),
      mobyId: mobyId || null,
      samples: Array.isArray(samples) ? samples : [],
      hasKeyLead: Boolean(hasKeyLead),
      coreW: typeof hasCore === "number" ? hasCore : (hasCore ? 1 : 0),
      hasCore: hasCore !== undefined ? Boolean(hasCore) : (Boolean(hasKeyLead) || (Array.isArray(topDepts) && topDepts.some(d => d !== 5))),
      hasVa: hasVa !== undefined ? Boolean(hasVa) : (Array.isArray(topRoles) && topRoles.some(ri => ri === 24 || ri === 25)),
      _search: normSearch([disp, name, zh, ja, ...(Array.isArray(samples) ? samples : [])].filter(Boolean).join(" ")),
    };
    PEOPLE_BY_ID.set(id, obj);
    return obj;
  });
}

async function ensurePeopleIndexLoaded() {
  if (PEOPLE_INDEX_DATA) return PEOPLE_INDEX_DATA;
  if (!PEOPLE_INDEX_PROMISE) {
    PEOPLE_INDEX_PROMISE = loadJson("./data/people/index.json")
      .then(raw => {
        initPeopleIndex(raw);
        return PEOPLE_INDEX_DATA;
      })
      .catch(err => {
        PEOPLE_INDEX_PROMISE = null;
        console.warn("[people] index load failed:", err);
        return null;
      });
  }
  return PEOPLE_INDEX_PROMISE;
}

async function fetchPersonDetail(personId) {
  if (!personId) return null;
  const numShards = PEOPLE_INDEX_DATA?.shards || PEOPLE_SHARDS;
  const shardId = fnv1aShard(personId, numShards);
  if (!PEOPLE_SHARD_CACHE.has(shardId)) {
    PEOPLE_SHARD_CACHE.set(
      shardId,
      loadJson(`./data/people/${shardId}.json`).catch(err => {
        PEOPLE_SHARD_CACHE.delete(shardId);
        throw err;
      })
    );
  }
  const data = await PEOPLE_SHARD_CACHE.get(shardId);
  return data?.[personId] || null;
}

async function fetchWorkCredits(workId) {
  if (!workId) return null;
  const numShards = PEOPLE_INDEX_DATA?.credit_shards || CREDITS_SHARDS;
  const shardId = fnv1aShard(workId, numShards);
  if (!CREDITS_SHARD_CACHE.has(shardId)) {
    CREDITS_SHARD_CACHE.set(
      shardId,
      loadJson(`./data/credits/${shardId}.json`).catch(() => {
        CREDITS_SHARD_CACHE.delete(shardId);
        return null;
      })
    );
  }
  const data = await CREDITS_SHARD_CACHE.get(shardId);
  return data?.[workId] || null;
}

function findMatchingPeople(q, limit = 5) {
  if (!PEOPLE_LIST.length || !q) return [];
  const toks = normSearch(q).split(/\s+/).filter(Boolean);
  if (!toks.length) return [];
  const exactHits = [];
  const partialHits = [];
  const fullNorm = normSearch(q);
  for (const p of PEOPLE_LIST) {
    if (!toks.every(t => p._search.includes(t))) continue;
    const isExact = normSearch(p.disp) === fullNorm || normSearch(p.name) === fullNorm || (p.ja && normSearch(p.ja) === fullNorm);
    if (isExact) exactHits.push(p);
    else if (partialHits.length < limit * 2) partialHits.push(p);
    if (exactHits.length >= limit) break;
  }
  return [...exactHits, ...partialHits].slice(0, limit);
}

function renderWorkCreditsSectionHtml(creditsObj) {
  if (!creditsObj) return "";
  const coreList = Array.isArray(creditsObj.k) ? creditsObj.k : [];
  const castList = Array.isArray(creditsObj.c) ? creditsObj.c : [];
  const voiceRoles = Array.isArray(creditsObj.v) ? creditsObj.v : [];
  if (!coreList.length && !castList.length && !voiceRoles.length) return "";

  const byDept = new Map();
  for (const row of coreList) {
    const [pid, disp, sub, rIdx, dIdx, tIdx, rawT, edH] = row;
    if (!byDept.has(dIdx)) byDept.set(dIdx, []);
    byDept.get(dIdx).push({ pid, disp, sub, rIdx, dIdx, tIdx, rawT, edH });
  }

  const renderChip = item => {
    const rLbl = creditRoleLabel(item.rIdx);
    const titleHint = (item.rawT && item.rawT.toLowerCase() !== rLbl.toLowerCase() && item.rawT.length <= 42)
      ? item.rawT
      : "";
    const metaParts = [rLbl];
    if (titleHint && !["director", "producer", "writer", "composer", "designer", "programmer", "artist", "author"].includes(titleHint.toLowerCase())) {
      metaParts.push(titleHint);
    }
    const edTag = item.edH ? `<span class="credit-ed-tag">${esc(item.edH)}</span>` : "";
    const subTag = item.sub ? `<span class="credit-person-sub">${esc(item.sub)}</span>` : "";
    return `<a class="credit-person-chip" href="#person?id=${encodeURIComponent(item.pid)}">
      <span class="credit-person-name">${esc(item.disp)}${subTag}</span>
      <span class="credit-person-role">${esc(metaParts.join(" · "))}${edTag}</span>
    </a>`;
  };

  const deptRowsHtml = [...byDept.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([dIdx, items]) => `
      <div class="credits-dept-row">
        <div class="credits-dept-label">${esc(creditDeptLabel(dIdx))}</div>
        <div class="credits-dept-chips">${items.map(renderChip).join("")}</div>
      </div>
    `).join("");

  let voiceHtml = "";
  const voicePidSet = new Set();
  if (voiceRoles.length) {
    const safeVoice = [];
    const spoilVoice = [];
    for (const vr of voiceRoles) {
      voicePidSet.add(vr[0]);
      if (vr[6]) spoilVoice.push(vr);
      else safeVoice.push(vr);
    }
    const renderVoiceChip = vr => {
      const [pid, disp, sub, charDisp, charAlt, impIdx, , edH] = vr;
      const impLbl = [charImpLabel(impIdx), voiceLabel(vr[8]?.vl)].filter(Boolean).join(" · ");
      const cAltS = charAlt ? ` (${charAlt})` : "";
      const edTag = edH ? `<span class="credit-ed-tag">${esc(edH)}</span>` : "";
      const subTag = sub ? `<span class="credit-person-sub">${esc(sub)}</span>` : "";
      return `<a class="credit-person-chip" href="#person?id=${encodeURIComponent(pid)}">
        <span class="credit-person-name">${esc(charDisp)}${cAltS ? `<span class="credit-person-sub">${esc(cAltS)}</span>` : ""}</span>
        <span class="credit-person-role"><span class="char-imp-tag">${esc(impLbl)}</span> · ${esc(disp)}${subTag}${edTag}</span>
      </a>`;
    };
    const byImp = new Map();
    for (const vr of safeVoice) {
      const impIdx = Number(vr[5] ?? 4);
      if (!byImp.has(impIdx)) byImp.set(impIdx, []);
      byImp.get(impIdx).push(vr);
    }
    const primaryGroups = [0, 1].filter(i => byImp.has(i)).map(i => `
      <div class="credits-voice-group">
        <div class="credits-voice-group-hdr">${esc(charImpLabel(i))}（${byImp.get(i).length}）</div>
        <div class="credits-dept-chips">${byImp.get(i).map(renderVoiceChip).join("")}</div>
      </div>
    `).join("");
    const secondaryVoice = [2, 3, 4].flatMap(i => byImp.get(i) || []);
    const secondaryHtml = secondaryVoice.length ? `
      <details class="credits-cast-fold"${!primaryGroups && !coreList.length ? " open" : ""}>
        <summary>配角及客串配音（${secondaryVoice.length} 条记录）</summary>
        <div class="credits-dept-chips" style="margin-top:10px">${secondaryVoice.map(renderVoiceChip).join("")}</div>
      </details>
    ` : "";
    const spoilHtml = spoilVoice.length ? `
      <details class="credits-cast-fold">
        <summary>可能涉及剧透的角色（${spoilVoice.length}）</summary>
        <div class="credits-dept-chips" style="margin-top:10px">${spoilVoice.map(renderVoiceChip).join("")}</div>
      </details>
    ` : "";
    voiceHtml = `
      <div class="credits-cast-fold">
        <div class="credits-voice-group-hdr" style="font-size:0.86rem;color:var(--ink)">角色配音（${voiceRoles.length} 条角色记录）</div>
        ${primaryGroups}
        ${secondaryHtml}
        ${spoilHtml}
      </div>
    `;
  }

  let castHtml = "";
  const remainingCast = castList.filter(r => !(voicePidSet.has(r[0]) && (r[3] === 24 || r[3] === 25)));
  if (remainingCast.length) {
    const castChips = remainingCast.map(row => {
      const [pid, disp, sub, rIdx, dIdx, tIdx, rawT, edH] = row;
      return renderChip({ pid, disp, sub, rIdx, dIdx, tIdx, rawT, edH });
    }).join("");
    castHtml = `
      <details class="credits-cast-fold"${!coreList.length && !voiceRoles.length ? " open" : ""}>
        <summary>${voiceRoles.length ? "其他演职人员" : "演职人员"}（${remainingCast.length} 条记录）</summary>
        <div class="credits-dept-chips" style="margin-top:10px">${castChips}</div>
      </details>
    `;
  }

  const totalUnique = new Set([...coreList.map(r => r[0]), ...castList.map(r => r[0]), ...voiceRoles.map(r => r[0])]).size;
  return `<section class="panel-box work-credits-panel">
    <div class="credits-panel-head">
      <h2>制作人员 <span class="badge badge-subtle">${totalUnique} 人</span></h2>
      <a class="credits-panel-link" href="#people">浏览全部创作者目录 →</a>
    </div>
    ${deptRowsHtml ? `<div class="credits-dept-grid">${deptRowsHtml}</div>` : ""}
    ${voiceHtml}
    ${castHtml}
  </section>`;
}

// Company profiles are addressed by canonical agent ID, independently of the directory.
const companyCountries = new Intl.DisplayNames(["zh-CN"], { type: "region", fallback: "none" });
let companyDirectory = null;
const companyCache = new Map();

function companyCountry(code) {
  return /^[A-Z]{2}$/.test(code) ? companyCountries.of(code) || code : "";
}

function companyDates(start, end) {
  return start ? start + "–" + (end || "") : end ? end + " 年停业" : "";
}

function companyTabs(key, choices, selected) {
  return '<div class="people-role-tabs">' + choices.map(([value, label]) =>
    `<button type="button" class="people-role-tab${selected === value ? " active" : ""}" aria-pressed="${selected === value}" data-${key}="${value}">${label}</button>`
  ).join("") + "</div>";
}

function companyCard(row) {
  const [id, name, zh, , cc, fy, cy, total, , , owned] = row;
  const facts = [companyCountry(cc), companyDates(fy, cy)].filter(Boolean).join(" · ");
  return `<a class="person-card company-card" href="#company?id=${encodeURIComponent(id)}">
    <div class="person-card-head">
      <div class="person-card-avatar">${esc(monogramText(zh || name))}</div>
      <div class="person-card-titles"><div class="person-card-name">${esc(zh || name)}</div>
        ${zh ? `<div class="person-card-sub">${esc(name)}</div>` : ""}</div>
    </div>
    ${facts ? `<div class="company-meta">${esc(facts)}</div>` : ""}
    <div class="person-card-meta">${total} 部作品 <span>已收 ${owned} 部</span></div>
  </a>`;
}

async function loadCompanies() {
  if (!companyDirectory) {
    companyDirectory = loadJson("./data/companies/index.json", 15000).then(data => {
      for (const row of data.companies) {
        if (data.id_encoding === "base64") {
          const suffix = Array.from(atob(row[0]), ch => ch.charCodeAt(0).toString(16).padStart(2, "0")).join("");
          row[0] = "agent:" + (row[3] ? "publisher:" : "studio:") + suffix;
        }
      }
      return data.companies.filter(row => validCompanyName(row[1]));
    }).catch(err => { companyDirectory = null; throw err; });
  }
  return companyDirectory;
}

async function renderCompanies(params, seq) {
  const rows = await loadCompanies();
  if (seq !== ROUTE_SEQ) return;
  const container = $("#companies-container");
  document.title = "厂商 · 游戏数据库";
  // A background price refresh must not replace a search field during IME input.
  if (container.dataset.query === params.toString() && $("#companies-q")) return;
  const q = params.get("q") || "";
  const terms = normSearch(q).split(/\s+/).filter(Boolean);
  const kind = params.get("type") || "all";
  const cc = params.get("cc") || "";
  const sort = params.get("sort") || "rep";
  const countries = [...new Set(rows.map(r => r[4]).filter(Boolean))].sort((a, b) => cmpZh(companyCountry(a), companyCountry(b)));
  const list = rows.filter(r => {
    if (cc && cc !== r[4]) return false;
    if ((kind === "dev" && !r[8]) || (kind === "pub" && !r[9]) || (kind === "owned" && !r[10])) return false;
    if (!terms.length) return true;
    const text = normSearch(r[1] + " " + (r[2] || ""));
    return terms.every(term => text.includes(term));
  });
  if (sort === "count") list.sort((a, b) => b[7] - a[7]);
  if (sort === "owned") list.sort((a, b) => b[10] - a[10]);
  if (sort === "year") list.sort((a, b) => (a[5] || Infinity) - (b[5] || Infinity));
  const pg = paginateList(list, params.get("page"));
  const prev = $("#companies-q");
  const selection = prev && document.activeElement === prev ? [prev.selectionStart, prev.selectionEnd] : null;
  container.dataset.query = params.toString();
  container.innerHTML = `
    <div class="gseries-dir-header">
      <h1>厂商 <small class="company-meta">${fmtNum(pg.total)} 家</small></h1>
      ${companyTabs("company-type", [["all","全部"], ["dev","开发商"], ["pub","发行商"], ["owned","已藏作品厂商"]], kind)}
      <div class="gseries-dir-controls">
        <input type="search" id="companies-q" value="${esc(q)}" placeholder="搜索厂商" aria-label="搜索厂商" autocomplete="off">
        <select id="companies-country" aria-label="国家或地区"><option value="">全部国家和地区</option>
          ${countries.map(code => `<option value="${esc(code)}">${esc(companyCountry(code))}</option>`).join("")}</select>
        <select id="companies-sort" aria-label="厂商排序">
          <option value="rep">按代表性</option><option value="count">按作品数</option>
          <option value="owned">按已收藏数</option><option value="year">按成立年份</option>
        </select>
      </div>
    </div>
    ${pg.total ? `<div class="people-grid">${pg.slice.map(companyCard).join("")}</div>` : '<div class="empty-state">没有匹配的厂商</div>'}
    <div class="pagination" id="companies-pagination"></div>`;
  const input = $("#companies-q"), country = $("#companies-country"), order = $("#companies-sort");
  country.value = cc;
  order.value = sort;
  if (selection) {
    input.focus({ preventScroll: true });
    input.setSelectionRange(...selection);
  }
  const update = (type = kind, page = 1) => {
    if (!input.isConnected || parseHash().view !== "companies") return;
    const next = new URLSearchParams();
    if (input.value.trim()) next.set("q", input.value.trim());
    if (country.value) next.set("cc", country.value);
    if (order.value !== "rep") next.set("sort", order.value);
    if (type !== "all") next.set("type", type);
    if (page > 1) next.set("page", page);
    navigate("companies", next, true);
  };
  let timer;
  input.oninput = e => {
    clearTimeout(timer);
    if (!e.isComposing) timer = setTimeout(() => update(), 180);
  };
  country.onchange = order.onchange = () => update();
  for (const b of $$("[data-company-type]", container)) b.onclick = () => update(b.dataset.companyType);
  renderPagination($("#companies-pagination"), pg.page, pg.totalPages, page => update(kind, page));
}

function companyChips(label, links, target = "company") {
  if (target === "company") links = links?.filter(([, name]) => validCompanyName(name));
  if (!links?.length) return "";
  return `<div class="company-links"><h3>${label}</h3><div class="credits-dept-chips">${links.map(([id, name, count]) =>
    `<a class="company-link" href="#${target}?id=${encodeURIComponent(id)}">${esc(name)}${count ? ` <span>${count} 部</span>` : ""}</a>`
  ).join("")}</div></div>`;
}

async function fetchCompany(id) {
  const shard = fnv1aShard(id, 64);
  if (!companyCache.has(shard)) {
    companyCache.set(shard, loadJson(`./data/companies/${shard}.json`, 15000)
      .catch(err => { companyCache.delete(shard); throw err; }));
  }
  const data = await companyCache.get(shard);
  return Object.hasOwn(data, id) ? data[id] : null;
}

function companyWorkRow({ work, bits, hit }) {
  const duties = ["", "开发", "发行", "开发发行"][bits];
  const steam = hit?.steamOff, other = hit?.msOff;
  const price = steam ? getSteamRegionInfo(steam[0], activeRegion, steam[1])
    : other ? getMultiStoreOfferInfo(other[0], other[1], activeRegion, other[2]) : null;
  const sale = price?.discPct > 0 ? (steam ? "Steam" : CATALOG.stores[other[0]]) + " −" + price.discPct + "%" : "";
  const status = [work.ownVers.length && "已拥有", sale].filter(Boolean).join(" · ");
  return `<a class="company-work" href="#work?id=${encodeURIComponent(work.id)}" data-wid="${esc(work.id)}">
    <strong>${esc(work.title)}</strong><span>${esc([work.year, duties].filter(Boolean).join(" · "))}</span>
    ${status ? `<span>${esc(status)}</span>` : ""}
  </a>`;
}

async function renderCompany(params, seq) {
  const id = params.get("id") || "";
  const mode = params.get("filter") || "all";
  const [company] = await Promise.all([fetchCompany(id), CATALOG_PARTIAL && ensureFullCatalogLoaded(),
    mode === "sale" && ensureStaticLiveLoaded(), mode === "sale" && ensureMultistorePricesLoaded()]);
  if (seq !== ROUTE_SEQ) return;
  const box = $("#company-container");
  if (!company || !validCompanyName(company.n)) {
    document.title = "厂商 · 游戏数据库";
    box.innerHTML = '<a href="#companies">返回厂商目录</a>';
    return;
  }
  if (!VN_LOADED && company.w.some(([wid]) => !WORK_BY_ID.has(wid))) await ensureVnLoaded();
  if (seq !== ROUTE_SEQ) return;
  const { n, zh, cc, fy, cy, qid, rel = {}, ppl, w } = company;
  const role = w.length ? [w.some(r => r[1] & 1) && "开发商", w.some(r => r[1] & 2) && "发行商"]
    : [company.k === "studio" ? "开发商" : "发行商"];
  const facts = [...role, companyCountry(cc), companyDates(fy, cy)].filter(Boolean).join(" · ");
  const owned = w.filter(([wid]) => WORK_BY_ID.get(wid)?.ownVers.length).length;
  const sale = mode === "sale" && parseFacetsFromParams("works", new URLSearchParams("deal=sale")).f;
  const cards = [];
  for (const [wid, bits] of w) {
    const work = WORK_BY_ID.get(wid);
    if (!work) continue;
    if ((mode === "dev" && !(bits & 1)) || (mode === "pub" && !(bits & 2))) continue;
    if ((mode === "owned" && !work.ownVers.length) || (mode === "unowned" && work.ownVers.length)) continue;
    const hit = sale && matchWorkReleases(work, sale, activeRegion);
    if (sale && !hit.ok) continue;
    cards.push({ work, bits, hit });
  }
  const pg = paginateList(cards, params.get("page"));
  document.title = `${n} · 游戏数据库`;
  box.innerHTML = `
    <div class="detail-back-bar"><a href="#companies">← 厂商目录</a></div>
    <section class="gseries-detail-hero company-profile">
      <h1>${esc(n)}${zh ? ` <span>${esc(zh)}</span>` : ""}</h1>
      <div class="company-meta">${esc(facts)}
        ${qid ? `<a href="https://www.wikidata.org/wiki/${encodeURIComponent(qid)}" target="_blank" rel="noopener noreferrer">Wikidata ↗</a>` : ""}
        ${w.length ? `<strong>已收 ${owned} / ${w.length} 部</strong>` : ""}
      </div>
      ${companyChips("隶属于", rel.parent)}${companyChips("旗下子公司", rel.child)}
      ${companyChips("合并自", rel.from)}${companyChips("并入", rel.into)}
      ${companyChips("常合作创作者", ppl, "person")}
    </section>
    ${w.length ? companyTabs("company-filter", [["all","全部"],["dev","仅开发"],["pub","仅发行"],["owned","已拥有"],["unowned","未拥有"],["sale","特卖中"]], mode) : ""}
    ${!w.length ? "" : pg.total ? `<div class="company-works">${pg.slice.map(companyWorkRow).join("")}</div>`
      : '<div class="empty-state">没有匹配的作品</div>'}
    <div class="pagination" id="company-pagination"></div>`;
  const update = (filter, page) => {
    const next = new URLSearchParams({ id });
    if (filter !== "all") next.set("filter", filter);
    if (page > 1) next.set("page", page);
    navigate("company", next, true);
  };
  for (const btn of $$("[data-company-filter]", box)) btn.onclick = () => update(btn.dataset.companyFilter, 1);
  renderPagination($("#company-pagination"), pg.page, pg.totalPages, page => update(mode, page));
}

async function renderPeopleView(params, seq = ROUTE_SEQ) {
  const container = $("#people-container");
  if (!container) return;
  if (!PEOPLE_INDEX_DATA) {
    container.innerHTML = `<div class="empty-state">正在加载创作者目录…</div>`;
    await ensurePeopleIndexLoaded();
    if (seq !== ROUTE_SEQ) return;
  }
  if (!PEOPLE_INDEX_DATA) {
    container.innerHTML = `<div class="empty-state">加载创作者目录失败，请检查网络后 <button type="button" class="btn-facets" style="margin-left:8px" data-retry-route="1">重新加载</button></div>`;
    container.querySelector("[data-retry-route]")?.addEventListener("click", () => void route(true));
    return;
  }
  const pid = params.get("id") || "";
  if (pid) {
    await renderPersonDetailView(pid, params, seq);
  } else {
    renderPeopleDirectoryView(params);
  }
}

function renderPeopleDirectoryView(params) {
  const container = $("#people-container");
  const q = params.get("q") || "";
  const dept = params.get("dept") || "";
  const cls = params.get("cls") || "all";
  const scope = params.get("scope") || "all";
  const sort = params.get("sort") || "prestige";
  const pageNum = Number(params.get("page") || 1);
  const toks = normSearch(q).split(/\s+/).filter(Boolean);
  const deptIdx = dept !== "" ? Number(dept) : -1;

  let list = PEOPLE_LIST.filter(p => {
    if (cls === "core" && !p.hasCore) return false;
    if (cls === "va" && !p.hasVa) return false;
    if (scope === "mainstream" && p.mainCnt <= 0) return false;
    if (scope === "owned" && p.ownCnt <= 0) return false;
    if (scope === "awarded" && p.wins <= 0) return false;
    if (deptIdx >= 0 && !p.topDepts.includes(deptIdx)) return false;
    if (toks.length && !toks.every(t => p._search.includes(t))) return false;
    return true;
  });

  if (sort !== "prestige") {
    list = [...list].sort((a, b) => {
      if (sort === "owned") return (b.ownCnt - a.ownCnt) || (b.mainCnt - a.mainCnt) || cmpZh(a.disp, b.disp);
      if (sort === "main") return (b.mainCnt - a.mainCnt) || (b.totW - a.totW) || cmpZh(a.disp, b.disp);
      if (sort === "count") return (b.totW - a.totW) || (b.wins - a.wins) || cmpZh(a.disp, b.disp);
      if (sort === "awards") return (b.wins - a.wins) || (b.mainCnt - a.mainCnt) || cmpZh(a.disp, b.disp);
      return cmpZh(a.disp, b.disp);
    });
  } else if (cls === "core") {
    // In 核心主创 tab, rank by core-development authority (prevents prolific VAs with 1-2 minor credits outranking Miyamoto/Miyazaki/Kojima)
    const coreScore = p => {
      const coreRatio = p.totW > 0 ? (p.coreW / p.totW) : 0;
      return (
        (p.hasKeyLead ? 40 : 0)
        + Math.min(p.coreW, 50) * 8
        + Math.min(p.wins, 60) * 6
        + Math.min(p.mainCnt, 40) * (coreRatio >= 0.4 ? 4 : 1)
        + (p.mobyId ? 15 : 0)
        - (p.hasVa && coreRatio < 0.25 ? 250 : 0)
      );
    };
    list = [...list].sort((a, b) => (coreScore(b) - coreScore(a)) || (b.wins - a.wins) || (b.coreW - a.coreW) || cmpZh(a.disp, b.disp));
  }

  const pg = paginateList(list, pageNum, 36);
  const stats = PEOPLE_INDEX_DATA.stats || {};
  const depts = PEOPLE_INDEX_DATA.depts || DEFAULT_CREDIT_DEPTS;

  const cardsHtml = pg.slice.map(p => {
    const rolePills = p.topRoles.slice(0, 3).map(ri => `<span class="badge badge-subtle">${esc(creditRoleLabel(ri))}</span>`).join("");
    const sampleLine = p.samples.length ? `<div class="person-card-samples">代表作：${esc(p.samples.join(" / "))}</div>` : "";
    return `<a class="person-card" href="#person?id=${encodeURIComponent(p.id)}">
      <div class="person-card-head">
        <div class="person-card-avatar">${esc(monogramText(p.disp))}</div>
        <div class="person-card-titles">
          <div class="person-card-name">${esc(p.disp)}${p.cc ? ` <span class="person-cc-tag">${esc(p.cc)}</span>` : ""}</div>
          ${p.sub ? `<div class="person-card-sub">${esc(p.sub)}</div>` : ""}
        </div>
      </div>
      <div class="person-card-roles">${rolePills}</div>
      ${sampleLine}
      <div class="person-card-meta">
        <span class="badge badge-series">参与 ${p.totW} 部</span>
        ${p.ownCnt > 0 ? `<span class="badge badge-owned">已拥有 ${p.ownCnt} 部</span>` : ""}
        ${p.wins > 0 ? `<span class="badge badge-gold">获奖 ×${p.wins}</span>` : ""}
        ${p.mobyId ? `<span class="badge badge-subtle">MobyGames</span>` : ""}
      </div>
    </a>`;
  }).join("");

  const prevInput = $("#people-q");
  const hadFocus = Boolean(prevInput && document.activeElement === prevInput);
  const selStart = hadFocus ? prevInput.selectionStart : null;
  const selEnd = hadFocus ? prevInput.selectionEnd : null;

  document.title = "游戏创作者 · 游戏数据库";
  container.innerHTML = `
    <div class="gseries-dir-header">
      <h1>游戏创作者目录</h1>
      <p style="margin:0;color:#475569;font-size:0.88rem">按真实制作人员身份串联导演、设计、剧本、美术、程序与作曲，全库已关联 <strong>${fmtNum(stats.total_people || PEOPLE_LIST.length)}</strong> 位创作者与 <strong>${fmtNum(stats.works_with_credits || 0)}</strong> 部作品（目录索引 <strong>${fmtNum(PEOPLE_LIST.length)}</strong> 位主要创作者，当前匹配 <strong>${fmtNum(pg.total)}</strong> 位）。</p>
      <div class="people-role-tabs" role="tablist" aria-label="创作者大类">
        <button type="button" class="people-role-tab${cls === "all" ? " active" : ""}" data-people-cls="all">全部创作者</button>
        <button type="button" class="people-role-tab${cls === "core" ? " active" : ""}" data-people-cls="core">核心主创</button>
        <button type="button" class="people-role-tab${cls === "va" ? " active" : ""}" data-people-cls="va">配音演出</button>
      </div>
      <div class="gseries-dir-controls">
        <input id="people-q" type="search" value="${esc(q)}" placeholder="搜索创作者姓名、日文原名或代表作，如宫崎英高、小岛秀夫、下村阳子、麻枝准、Toby Fox…" autocomplete="off">
        <select id="people-dept" aria-label="主要部门">
          <option value=""${dept === "" ? " selected" : ""}>全部职能</option>
          ${depts.map((d, idx) => `<option value="${idx}"${dept === String(idx) ? " selected" : ""}>${esc(d[1])}</option>`).join("")}
        </select>
        <select id="people-scope" aria-label="筛选范围">
          <option value="all"${scope === "all" ? " selected" : ""}>全部主要创作者</option>
          <option value="mainstream"${scope === "mainstream" ? " selected" : ""}>主流游戏创作者</option>
          <option value="owned"${scope === "owned" ? " selected" : ""}>已藏作品创作者</option>
          <option value="awarded"${scope === "awarded" ? " selected" : ""}>获奖创作者</option>
        </select>
        <select id="people-sort" aria-label="排序方式">
          <option value="prestige"${sort === "prestige" ? " selected" : ""}>综合代表性优先</option>
          <option value="owned"${sort === "owned" ? " selected" : ""}>按我已拥有作品数</option>
          <option value="main"${sort === "main" ? " selected" : ""}>按主流作品数</option>
          <option value="count"${sort === "count" ? " selected" : ""}>按总参与作品数</option>
          <option value="awards"${sort === "awards" ? " selected" : ""}>按获奖次数</option>
          <option value="title"${sort === "title" ? " selected" : ""}>按姓名排序</option>
        </select>
      </div>
    </div>
    ${pg.slice.length ? `<div class="people-grid">${cardsHtml}</div>` : `<div class="empty-state">没有找到匹配的创作者。</div>`}
    <div id="people-pagination" class="pagination"></div>
  `;

  const pushDir = (nextPage = 1, nextCls = cls) => {
    const np = new URLSearchParams();
    if (activeRegion !== "cn") np.set("reg", activeRegion);
    const qv = $("#people-q")?.value.trim() || "";
    const dv = $("#people-dept")?.value || "";
    const scv = $("#people-scope")?.value || "all";
    const sv = $("#people-sort")?.value || "prestige";
    if (nextCls && nextCls !== "all") np.set("cls", nextCls);
    if (qv) np.set("q", qv);
    if (dv !== "") np.set("dept", dv);
    if (scv !== "all") np.set("scope", scv);
    if (sv !== "prestige") np.set("sort", sv);
    if (nextPage > 1) np.set("page", String(nextPage));
    navigate("people", np, true);
  };
  let qTimer = null;
  const nextInput = $("#people-q");
  if (hadFocus && nextInput) {
    nextInput.focus({ preventScroll: true });
    if (selStart != null && selEnd != null) {
      try { nextInput.setSelectionRange(selStart, selEnd); } catch {}
    }
  }
  nextInput?.addEventListener("input", e => {
    if (e.isComposing) return;
    clearTimeout(qTimer);
    qTimer = setTimeout(() => pushDir(1), 200);
  });
  nextInput?.addEventListener("compositionend", () => {
    clearTimeout(qTimer);
    qTimer = setTimeout(() => pushDir(1), 160);
  });
  $$("[data-people-cls]", container).forEach(btn => {
    btn.addEventListener("click", () => pushDir(1, btn.dataset.peopleCls || "all"));
  });
  $("#people-dept")?.addEventListener("change", () => pushDir(1));
  $("#people-scope")?.addEventListener("change", () => pushDir(1));
  $("#people-sort")?.addEventListener("change", () => pushDir(1));
  renderPagination($("#people-pagination"), pg.page, pg.totalPages, nextP => pushDir(nextP));
}

async function renderPersonDetailView(personId, params, seq = ROUTE_SEQ) {
  const container = $("#person-container") || $("#people-container");
  if (!container) return;
  container.innerHTML = `<div class="empty-state">正在加载创作者档案…</div>`;

  let detail = null;
  let fetchFailed = false;
  try {
    detail = await fetchPersonDetail(personId);
  } catch (err) {
    fetchFailed = true;
    console.error("[person] shard load failed:", err);
  }
  if (seq !== ROUTE_SEQ) return;
  if (fetchFailed) {
    container.innerHTML = `
      <div class="detail-back-bar"><a href="#people">← 返回创作者目录</a></div>
      <div class="empty-state">加载创作者档案失败，请检查网络后 <button type="button" class="btn-facets" style="margin-left:8px" data-retry-route="1">重新加载</button></div>
    `;
    container.querySelector("[data-retry-route]")?.addEventListener("click", () => void route(true));
    return;
  }
  if (!detail) {
    container.innerHTML = `
      <div class="detail-back-bar"><a href="#people">← 返回创作者目录</a></div>
      <div class="empty-state">没有找到该创作者的档案记录。</div>
    `;
    return;
  }

  const works = Array.isArray(detail.w) ? detail.w : [];
  if (CATALOG_PARTIAL && works.some(w => w[4] === 0 && !WORK_BY_ID.has(w[0]))) {
    await ensureFullCatalogLoaded();
    if (seq !== ROUTE_SEQ) return;
  }

  const disp = (detail.zh && detail.zh.trim()) ? detail.zh.trim() : detail.n;
  const altHeader = [
    detail.n !== disp ? detail.n : "",
    (detail.ja && detail.ja !== disp && detail.ja !== detail.n) ? detail.ja : "",
  ].filter(Boolean);

  const lifeSpan = detail.by ? (detail.dy ? `${detail.by}–${detail.dy}` : `${detail.by} 年生`) : "";

  let liveOwnCount = 0;
  let totalWins = 0;
  const roleFreq = new Map();
  for (const row of works) {
    const liveW = WORK_BY_ID.get(row[0]);
    const isOwn = liveW ? (liveW.ownVers?.length > 0) : Boolean(row[5]);
    if (isOwn) liveOwnCount++;
    totalWins += Number(row[6] || 0);
    for (const r of (row[8] || [])) {
      roleFreq.set(r[0], (roleFreq.get(r[0]) || 0) + 1);
    }
  }
  const topRolePills = [...roleFreq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([ri, cnt]) => `<span class="badge badge-subtle">${esc(creditRoleLabel(ri))} ×${cnt}</span>`)
    .join("");

  const extLinksHtml = (detail.ext || []).map(([prov, eid, url]) => {
    const lbl = PERSON_EXT_LABELS[prov] || prov;
    if (url && /^https?:\/\//i.test(String(url))) {
      return `<a class="badge badge-subtle" style="padding:4px 9px" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(lbl)} ↗</a>`;
    }
    return `<span class="badge badge-subtle" style="padding:4px 9px">${esc(lbl)}: ${esc(eid)}</span>`;
  }).join(" ");

  const aliasHtml = (detail.al || []).length
    ? `<div class="person-aliases-line"><span style="color:#64748b">别名 / 笔名 / 署名：</span>${detail.al.map(([al]) => `<span class="badge badge-subtle">${esc(al)}</span>`).join(" ")}</div>`
    : "";

  const pawardsHtml = (detail.aw || []).length
    ? `<section class="panel-box">
        <h2>个人奖项 <span class="badge badge-gold">${detail.aw.length} 项</span></h2>
        <ul class="nominee-list">
          ${detail.aw.map(([ser, yr, cat, res, wid, wTitle, note]) => {
            const isWin = res === "winner" || res === "inductee";
            return `<li class="nominee-row">
              <span class="badge ${isWin ? "badge-gold" : "badge-nom"}">${isWin ? "获奖 / 入选" : "提名"}</span>
              <strong>${esc(ser)} ${esc(String(yr))}</strong> · ${esc(cat)}
              ${wid && wTitle ? ` — <a href="#work?id=${encodeURIComponent(wid)}">《${esc(wTitle)}》</a>` : ""}
              ${note ? `<span style="color:#64748b">（${esc(note)}）</span>` : ""}
            </li>`;
          }).join("")}
        </ul>
      </section>`
    : "";

  // Earlier shards used co for person collaborators. Avoid routing old IDs to company pages.
  const peers = detail.peers || (detail.co || []).filter(r => r[0].startsWith("agent:person:"));
  const studios = (detail.co || []).filter(r => !r[0].startsWith("agent:person:"));
  const collabHtml = peers.length
    ? `<section class="panel-box">
        <h2>常合作创作者 <span class="badge badge-subtle">${peers.length} 位</span></h2>
        <div class="person-collab-grid">
          ${peers.map(([cpid, cDisp, cSub, sharedCnt, sampleT]) => `
            <a class="person-collab-chip" href="#person?id=${encodeURIComponent(cpid)}">
              <div class="person-collab-name">${esc(cDisp)}${cSub ? ` <span style="color:#64748b;font-weight:400">${esc(cSub)}</span>` : ""}</div>
              <div class="person-collab-meta">合作 ${sharedCnt} 部${sampleT ? ` · 如《${esc(sampleT)}》` : ""}</div>
            </a>
          `).join("")}
        </div>
      </section>`
    : "";

  const filtOwn = params.get("own") || "all";
  const filtTier = params.get("tier") || "all";
  const sortW = params.get("sort") || "year_desc";
  const pageW = Number(params.get("page") || 1);

  const rowHasMajorVoice = row => Array.isArray(row[12]) && row[12].some(c => Number(c[2] ?? 4) <= 1);
  const rowHasCore = row => (row[8] || []).some(r => r[2] <= 1);

  const filteredWorks = works.filter(row => {
    const liveW = WORK_BY_ID.get(row[0]);
    const isOwn = liveW ? (liveW.ownVers?.length > 0) : Boolean(row[5]);
    if (filtOwn === "owned" && !isOwn) return false;
    if (filtOwn === "unowned" && isOwn) return false;
    if (filtOwn === "mainstream" && row[4] !== 0) return false;
    if (filtTier === "major" && !rowHasCore(row) && !rowHasMajorVoice(row)) return false;
    if (filtTier === "core" && !rowHasCore(row)) return false;
    if (filtTier === "voice_lead" && !rowHasMajorVoice(row)) return false;
    return true;
  });

  const sortedWorks = [...filteredWorks].sort((a, b) => {
    if (sortW === "year_asc") return ((a[2] || 9999) - (b[2] || 9999)) || cmpZh(a[1], b[1]);
    if (sortW === "prestige") {
      const impA = rowHasMajorVoice(a) || rowHasCore(a) ? 1 : 0;
      const impB = rowHasMajorVoice(b) || rowHasCore(b) ? 1 : 0;
      return (impB - impA) || ((b[6] * 10 + b[7] * 2) - (a[6] * 10 + a[7] * 2)) || ((b[2] || 0) - (a[2] || 0));
    }
    return ((b[2] || 0) - (a[2] || 0)) || ((b[6] * 5 + b[7]) - (a[6] * 5 + a[7])) || cmpZh(a[1], b[1]);
  });

  const pgW = paginateList(sortedWorks, pageW, 50);

  const rowsHtml = pgW.slice.map(row => {
    const [wid, title, yr, cov, vnFlag, ownFlag, wins, noms, roleList, dev0, plats2, scoreTok, charList] = row;
    const liveW = WORK_BY_ID.get(wid);
    const isOwn = liveW ? (liveW.ownVers?.length > 0) : Boolean(ownFlag);
    const isNsfwCov = cov === "nsfw";
    const covU = (cov && !isNsfwCov) ? coverUrl(cov, "card") : "";
    const thumbHtml = covU
      ? `<img class="person-game-thumb" src="${esc(covU)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
      : isNsfwCov
        ? `<span class="person-game-thumb is-nsfw" title="成人向封面已按规范隐藏">18+</span>`
        : `<span class="person-game-thumb is-empty">${esc(monogramText(title))}</span>`;

    const metaBits = [];
    if (dev0) metaBits.push(esc(dev0));
    if (Array.isArray(plats2) && plats2.length) metaBits.push(esc(plats2.join(" / ")));
    if (Array.isArray(scoreTok) && scoreTok.length === 2) {
      const [sk, sv] = scoreTok;
      if (sk === "mc") metaBits.push(`MC ${esc(String(sv))}`);
      else if (sk === "st") metaBits.push(`Steam ${esc(String(sv))}%`);
      else if (sk === "vn") metaBits.push(`VNDB ${esc(String(sv))}`);
    }
    const metaLineHtml = metaBits.length ? `<div class="person-game-meta-line">${metaBits.join(" · ")}</div>` : "";

    const roleTags = (roleList || []).map(([rIdx, , , rawT, edH]) => {
      const lbl = creditRoleLabel(rIdx);
      const extra = (rawT && rawT.toLowerCase() !== lbl.toLowerCase() && rawT.length <= 36) ? ` (${rawT})` : "";
      const edS = edH ? ` [${edH}]` : "";
      return `<span class="badge badge-subtle">${esc(lbl + extra + edS)}</span>`;
    }).join(" ");

    let charChipsHtml = "";
    if (Array.isArray(charList) && charList.length) {
      const safeChars = charList.filter(c => !c[3]);
      const spoilChars = charList.filter(c => c[3]);
      const renderCharPill = c => {
        const [cDisp, cAlt, impIdx] = c;
        const impLbl = [charImpLabel(impIdx ?? 4), voiceLabel(c[4]?.vl)].filter(Boolean).join(" · ");
        return `<span class="char-role-pill imp-${Number(impIdx ?? 4)}" title="${esc(cAlt || cDisp)}"><span class="char-imp-tag">${esc(impLbl)}</span>${esc(cDisp)}</span>`;
      };
      const spHtml = spoilChars.length
        ? `<details class="char-spoiler-fold"><summary>剧透角色 ×${spoilChars.length}</summary><div class="person-char-chips">${spoilChars.map(renderCharPill).join("")}</div></details>`
        : "";
      charChipsHtml = `<div class="person-char-chips">${safeChars.map(renderCharPill).join("")}${spHtml}</div>`;
    }

    return `<tr class="person-game-row${isOwn ? " is-owned" : ""}">
      <td class="person-game-yr">${yr ? esc(String(yr)) : "—"}</td>
      <td class="person-game-title-cell">
        <a class="person-game-link" href="#work?id=${encodeURIComponent(wid)}">
          ${thumbHtml}
          <span>
            <strong>${esc(title)}</strong>
            ${vnFlag === 1 ? ` <span class="badge badge-subtle" style="font-size:0.68rem">视觉小说</span>` : ""}
            ${metaLineHtml}
          </span>
        </a>
      </td>
      <td class="person-game-roles"><div class="person-game-roles-wrap">${roleTags}</div>${charChipsHtml}</td>
      <td class="person-game-status">
        ${isOwn ? `<span class="badge badge-owned">已拥有</span>` : `<span class="badge badge-subtle">未拥有</span>`}
        ${wins > 0 ? `<span class="badge badge-gold">获奖 ×${wins}</span>` : noms > 0 ? `<span class="badge badge-nom">提名 ×${noms}</span>` : ""}
      </td>
    </tr>`;
  }).join("");

  const totalCharCount = works.reduce((acc, r) => acc + (Array.isArray(r[12]) ? r[12].length : 0), 0);

  document.title = `${disp} · 游戏创作者 · 游戏数据库`;
  container.innerHTML = `
    <div class="detail-back-bar">
      <div class="detail-back-links">
        <a href="#people">← 返回创作者目录</a>
      </div>
    </div>
    <div class="gseries-detail-hero person-detail-hero">
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:8px">
        <span class="badge badge-series">游戏创作者</span>
        ${detail.cc ? `<span class="badge badge-subtle">${esc(detail.cc)}</span>` : ""}
        ${lifeSpan ? `<span class="badge badge-subtle">${esc(lifeSpan)}</span>` : ""}
        <span class="badge badge-subtle">参与 ${works.length} 部作品</span>
        ${totalCharCount > 0 ? `<span class="badge badge-subtle">关联 ${totalCharCount} 个配音角色</span>` : ""}
        ${liveOwnCount > 0 ? `<span class="badge badge-owned">已拥有 ${liveOwnCount} / ${works.length} 部</span>` : ""}
        ${totalWins > 0 ? `<span class="badge badge-gold">参与作品获奖 ×${totalWins}</span>` : ""}
      </div>
      <h1>${esc(disp)}</h1>
      ${altHeader.length ? `<p class="detail-subtitles">${esc(altHeader.join(" / "))}</p>` : ""}
      ${topRolePills ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px">${topRolePills}</div>` : ""}
      ${aliasHtml}
      ${extLinksHtml ? `<div style="display:flex;gap:7px;flex-wrap:wrap;margin-top:12px">${extLinksHtml}</div>` : ""}
    </div>
    ${pawardsHtml}
    ${studios.length ? `<section class="panel-box company-collab">${companyChips("合作厂商", studios)}</section>` : ""}
    ${collabHtml}
    <section class="panel-box">
      <div class="person-gameography-head">
        <h2>参与作品年表 <span class="badge badge-subtle">${sortedWorks.length} / ${works.length} 部</span></h2>
        <div class="person-gameography-controls">
          <select id="person-own-filter" aria-label="作品范围筛选">
            <option value="all"${filtOwn === "all" ? " selected" : ""}>全部作品</option>
            <option value="mainstream"${filtOwn === "mainstream" ? " selected" : ""}>仅主流游戏</option>
            <option value="unowned"${filtOwn === "unowned" ? " selected" : ""}>未拥有</option>
            <option value="owned"${filtOwn === "owned" ? " selected" : ""}>已拥有</option>
          </select>
          <select id="person-tier-filter" aria-label="按职责筛选">
            <option value="all"${filtTier === "all" ? " selected" : ""}>全部职责</option>
            <option value="major"${filtTier === "major" ? " selected" : ""}>主创 / 主要角色</option>
            <option value="core"${filtTier === "core" ? " selected" : ""}>仅核心制作岗位</option>
            <option value="voice_lead"${filtTier === "voice_lead" ? " selected" : ""}>仅主要角色配音</option>
          </select>
          <select id="person-sort-select" aria-label="作品排序">
            <option value="year_desc"${sortW === "year_desc" ? " selected" : ""}>按年份由新到旧</option>
            <option value="year_asc"${sortW === "year_asc" ? " selected" : ""}>按年份由旧到新</option>
            <option value="prestige"${sortW === "prestige" ? " selected" : ""}>按代表性</option>
          </select>
        </div>
      </div>
      ${pgW.slice.length ? `
        <div class="data-table-wrap">
          <table class="data-table person-gameography-table">
            <thead>
              <tr>
                <th style="width:64px">年份</th>
                <th>作品</th>
                <th>职务 / 配音角色</th>
                <th style="width:150px">收藏 / 荣誉</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      ` : `<div class="empty-state">没有匹配的作品</div>`}
      <div id="person-pagination" class="pagination"></div>
    </section>
  `;

  const updatePersonParams = (nextPage = 1) => {
    const np = new URLSearchParams();
    np.set("id", personId);
    if (activeRegion !== "cn") np.set("reg", activeRegion);
    const ov = $("#person-own-filter")?.value || "all";
    const tv = $("#person-tier-filter")?.value || "all";
    const sv = $("#person-sort-select")?.value || "year_desc";
    if (ov !== "all") np.set("own", ov);
    if (tv !== "all") np.set("tier", tv);
    if (sv !== "year_desc") np.set("sort", sv);
    if (nextPage > 1) np.set("page", String(nextPage));
    navigate("person", np, true);
  };
  $("#person-own-filter")?.addEventListener("change", () => updatePersonParams(1));
  $("#person-tier-filter")?.addEventListener("change", () => updatePersonParams(1));
  $("#person-sort-select")?.addEventListener("change", () => updatePersonParams(1));
  renderPagination($("#person-pagination"), pgW.page, pgW.totalPages, nextP => updatePersonParams(nextP));
}

void boot();
