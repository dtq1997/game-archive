import { REGION_META } from "./regions.js";

export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const fmtNum = n => Number(n ?? 0).toLocaleString("zh-CN");
export const normSearch = s => String(s ?? "").normalize("NFKC").toLowerCase().trim();
export const ZH_COLLATOR = typeof Intl !== "undefined" ? new Intl.Collator("zh-CN") : null;
export const cmpZh = (a, b) => ZH_COLLATOR
  ? ZH_COLLATOR.compare(String(a || ""), String(b || ""))
  : String(a || "").localeCompare(String(b || ""), "zh-CN");

export const companyPlaceholders = new Set([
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
  "无发行商", "无开发商", "\u6682无", "未公开", "未定", "未知", "本人",
  "没有", "测试", "测试版个人代理发行", "独立", "独立制作", "独立发行", "独立开发",
  "独立游戏", "独资个人", "自制", "自己", "自行发行", "自行开发",
  "非发行商", "非开发商",
]);
export const attributionChars = { 獨: "独", 遊: "游", 戲: "戏", 個: "个", 無: "无", 開: "开", 發: "发", 製: "制", 暫: "暂", 資: "资", 測: "测", 試: "试", 詳: "详" };
export const validCompanyName = name => typeof name === "string"
  && !companyPlaceholders.has(name.normalize("NFKC").toLowerCase()
    .replace(/\p{Script=Han}/gu, c => attributionChars[c] || c)
    .replace(/[\s\u200b-\u200d\ufeff./\\:_?()‐‑–—-]+/gu, ""));

export const languageNames = new Intl.DisplayNames(["zh-CN"], { type: "language", fallback: "none" });
export const languageLabels = {
  "zh-hans": "简体中文", "zh-hant": "繁体中文", zh: "中文", ja: "日语", en: "英语",
  "pt-br": "巴西葡萄牙语", "pt-pt": "欧洲葡萄牙语",
  "es-419": "拉美西班牙语", "es-mx": "拉美西班牙语",
  "en-us": "美式英语", "en-gb": "英式英语", "fr-ca": "加拿大法语",
};

function languageCode(raw) {
  const code = String(raw ?? "").trim().toLowerCase();
  if (/^zh[-_](cn|sg|hans)\b/.test(code)) return "zh-hans";
  if (/^zh[-_](tw|hk|hant)\b/.test(code)) return "zh-hant";
  return code;
}

export function languageLabel(code) {
  code = languageCode(code);
  if (Object.hasOwn(languageLabels, code)) return languageLabels[code];
  try {
    return languageNames.of(code);
  } catch (err) {
    if (err instanceof RangeError) return "";
    throw err;
  }
}

export const SHARE_LABELS = {
  steam_family: "Steam 家庭共享",
  switch_virtual_card: "Switch 虚拟游戏卡",
  gog_drm_free: "GOG 无 DRM",
};

export const SYS_SHORT = {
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

export const RESULT_LABELS = {
  winner: "获奖",
  inductee: "入选",
  runner_up: "亚军",
  third_place: "季军",
  finalist: "入围",
  ranked: "榜单名次",
  jury_selection: "评审推荐",
  honorable_mention: "荣誉提及",
};

export const EDITION_KIND_LABELS = {
  original: "首发版",
  port: "平台移植版",
  remaster: "高清复刻版",
  complete_edition: "完全版或合集版",
  vr_edition: "VR 版本",
  upgrade_pack: "版本升级包",
};

export const REL_LABELS = {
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

export const OFFER_KIND_LABELS = {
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

export function fmtRegPrice(reg, val, allowFree = true) {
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

export const companyCountries = new Intl.DisplayNames(["zh-CN"], { type: "region", fallback: "none" });

export function companyCountry(code) {
  return /^[A-Z]{2}$/.test(code) ? companyCountries.of(code) || code : "";
}

export function companyDates(start, end) {
  return start ? start + "–" + (end || "") : end ? end + " 年停业" : "";
}
export const departments = ["导演制作", "设计", "剧本", "美术", "程序", "音乐演出", "其他"];
export const line = (...items) => items.filter(Boolean).join(" · ");
export const unique = items => [...new Set(items.filter(Boolean))];
export const shortPlatforms = arr => unique((arr || []).map(s => SYS_SHORT[s] || s)).join(" / ");
export const acquisition = (date, ord) => line(date && date + " 入库", ord != null && "购入次序 #" + ord);
export function languages(rows = []) {
  const map = new Map();
  for (const item of rows) {
    const [raw, ui, sub, audio] = typeof item === "string" ? [item] : item;
    const code = languageCode(raw);
    const key = code === "pt-pt" ? "pt" : code;
    const old = map.get(key) || {code:key};
    const label = languageLabel(code);
    if (!label) continue;
    map.set(key, {code:key, label:code === "pt" && old.label || label,
      ui:old.ui || ui, sub:old.sub || sub, audio:old.audio || audio});
  }
  return [...map.values()].filter(l => l.code !== "zh" || l.ui || l.sub || l.audio || !(map.has("zh-hans") || map.has("zh-hant")));
}
export function external(url, label) {
  if (!/^https?:\/\//i.test(url || "")) return "";
  return `<a class="external" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`;
}
export function displayPrice(p) {
  if (p?.finalVal == null) return "";
  const currency = p.priceReg || p.reg;
  return [p.isRefMarket && p.mktNote, p.fmtOverride || fmtRegPrice(currency, p.finalVal), p.discPct && "−" + p.discPct + "%"].filter(Boolean).join(" ");
}
