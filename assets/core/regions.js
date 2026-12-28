
export const GLOBAL_REGIONS_LIST = [
  { code: "cn", cc: "CN", cur: "CNY", name: "中国大陆", sym: "¥", idx: 4, shift: 0, whole: false, aliases: "国区 大陆 人民币 rmb" },
  { code: "hk", cc: "HK", cur: "HKD", name: "中国香港", sym: "HK$", idx: 5, shift: 2, whole: false, aliases: "港区 香港 港币" },
  { code: "tw", cc: "TW", cur: "TWD", name: "中国台湾", sym: "NT$", idx: -1, shift: -1, whole: true, aliases: "台区 台湾 新台币" },
  { code: "jp", cc: "JP", cur: "JPY", name: "日本", sym: "JP¥", idx: 6, shift: 4, whole: true, aliases: "日区 日元" },
  { code: "kr", cc: "KR", cur: "KRW", name: "韩国", sym: "₩", idx: -1, shift: -1, whole: true, aliases: "韩区 韩元" },
  { code: "us", cc: "US", cur: "USD", name: "美国", sym: "$", idx: 7, shift: 6, whole: false, aliases: "美区 美元" },
  { code: "eu", cc: "DE", cur: "EUR", name: "欧元区 (德国)", sym: "€", idx: -1, shift: -1, whole: false, aliases: "欧洲 德国 欧元 eu de" },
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
export const REGION_TOTAL_COUNT = GLOBAL_REGIONS_LIST.length;
export const REGION_META = Object.fromEntries(GLOBAL_REGIONS_LIST.map(r => [r.code, r]));
export const WHOLE_UNIT_CURS = new Set([
  ...GLOBAL_REGIONS_LIST.filter(r => r.whole).map(r => r.cur),
  "ARS",
  "HUF",
]);
export const REGION_KEYS = ["cn", "hk", "jp", "us"];
export const QUICK_REGION_KEYS = ["cn", "hk", "tw", "jp", "us", "eu", "gb", "kr", "pl", "no", "tr", "ar"];
export const STEAM_EUR_FALLBACK_REGS = new Set(["se", "dk", "cz", "hu"]);
export const STEAM_NATIVE_REGS = new Set(GLOBAL_REGIONS_LIST.map(r => r.code).filter(c => !STEAM_EUR_FALLBACK_REGS.has(c)));
export const SWITCH_NATIVE_REGS = new Set([
  "hk", "tw", "jp", "kr",
  "us", "ca", "mx", "br", "ar", "cl", "co", "pe",
  "eu", "gb", "au", "nz", "pl", "no", "se", "dk", "cz", "hu", "ch", "za", "il",
]);
export const SWITCH_UNINTEGRATED_OFFICIAL = new Set(["sg", "my", "th"]);
export const SWITCH_CUR_BY_REG = { ar: "ARS" };
export const effSteamLiveReg = rk => (STEAM_NATIVE_REGS.has(rk) ? rk : "eu");
export const NSO_CLASSIC_EXT_RE = /^(?:CLV-|HVC-|[SNAMDCGV]-\d{3,5})/i;

export const PAL_SWITCH_MKTS = {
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
export const AMERICAS_SWITCH_CC = { us: "US", ca: "CA", mx: "MX", br: "BR", ar: "AR", cl: "CL", co: "CO", pe: "PE" };

export function switchNsuidForMarket(row, reg) {
  if (!row) return null;
  if (reg === "hk" || reg === "tw") return row[10];
  if (reg === "jp") return row[11];
  if (AMERICAS_SWITCH_CC[reg]) return row[12];
  if (PAL_SWITCH_MKTS[reg]) return row[13];
  if (reg === "kr") return row[14];
  return null;
}
export let activeRegion = 'cn';
export function selectRegion(code) {
  if (Object.hasOwn(REGION_META, code)) activeRegion = code;
}
