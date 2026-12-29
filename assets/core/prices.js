import { REGION_META, WHOLE_UNIT_CURS, activeRegion, SWITCH_NATIVE_REGS, REGION_KEYS, switchNsuidForMarket, effSteamLiveReg } from "./regions.js";
import { MULTISTORE_PRICES, LIVE, PRICE_LOWS, BUNDLE_PRICE_MAP } from "./data.js";

export function regComparableVal(info) {
  if (!info || info.status !== "live") return null;
  if (info.priceKind === "free") return 0;
  if ((info.priceKind === "regular" || info.priceKind === "sale") && info.finalVal != null) return info.finalVal;
  return null;
}

export const APPROX_CNY_BY_CUR = {
  CNY: 1, USD: 7.24, HKD: 0.93, JPY: 0.048, EUR: 7.65, GBP: 9.18, PLN: 1.78, TRY: 0.21,
  UAH: 0.174, ARS: 0.0071, RUB: 0.072, KZT: 0.0145, KRW: 0.0052, TWD: 0.225, SGD: 5.4,
  CAD: 5.2, AUD: 4.72, NZD: 4.28, MXN: 0.36, BRL: 1.25, CLP: 0.0075, COP: 0.00165,
  PEN: 1.93, CHF: 8.18, NOK: 0.655, SEK: 0.66, DKK: 1.03, CZK: 0.305, HUF: 0.019,
  CRC: 0.014, ZAR: 0.40, ILS: 1.98, INR: 0.086, IDR: 0.00046,
  MYR: 1.62, PHP: 0.125, THB: 0.21, VND: 0.00029, SAR: 1.93, AED: 1.97, QAR: 1.99,
  KWD: 23.6, UYU: 0.17,
};

export function resolvePriceUnitMeta(info) {
  const pReg = info?.priceReg || info?.reg || activeRegion;
  const regMeta = REGION_META[pReg] || REGION_META[activeRegion] || REGION_META.cn;
  const curCode = String(info?.curCode || regMeta?.cur || "CNY").toUpperCase();
  const whole = info?.whole != null ? Boolean(info.whole) : (info?.curCode ? WHOLE_UNIT_CURS.has(curCode) : Boolean(regMeta?.whole));
  return { curCode, whole };
}

export function approxCnyComparable(info) {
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

export function switchCatalogRow(key) {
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

export function releasePriceInfo(rel, batch) {
  if (!rel) return null;
  if (rel.store === "steam") return getSteamRegionInfo(rel.extId, activeRegion, rel.saleCode, batch);
  return getMultiStoreOfferInfo(rel.store, rel.extId, activeRegion, rel.saleCode, batch);
}



const states = ["locked", "live", "delisted", "upcoming", "locked", "retail_only"];
function base(store, reg, code) {
  return {store, reg, priceReg:reg, status:states[code] || "unknown", anyLive:[1,4,5].includes(code),
    onlyHere:false, priceKind:"unknown", finalVal:null, discPct:0};
}
function priced(info, f, o, disc, endTs) {
  if (disc > 0 && endTs > 0 && endTs <= Date.now()/1000) {
    f = o || f;
    disc = 0;
    o = null;
  }
  if (f == null || info.status !== "live") return info;
  return {...info, priceKind:f === 0 ? "free" : disc > 0 ? "sale" : "regular",
    finalVal:f, origVal:o, discPct:disc || 0, endTs:disc ? endTs : 0};
}

// Keep an on-demand quote separate from the archive. All views read the same
// price for the same offer. A failed market never invalidates another market.
const quotes = new Map();
export function rememberMarkets(store, id, response, url) {
  const deadline = Date.now() + 300000;
  quotes.set(store + ":" + id, {response,deadline,url});
}
export function recentMarkets(store, id, url) {
  if (!quotes.size) return;
  const key = store + ":" + id;
  const result = quotes.get(key);
  if (!result) return;
  if (Date.now() >= result.deadline) {
    quotes.delete(key);
    return;
  }
  if (!url || result.url === url) return result.response;
}
const regional = new Map();
export function rememberQuote(store,id,reg,value) {
  regional.set([store,id,reg].join(":"),{value,deadline:Date.now()+300000});
}
export function currentQuote(store,id,reg) {
  const key = [store,id,reg].join(":");
  const cached = regional.get(key);
  if (cached && cached.deadline<=Date.now()) regional.delete(key);
  const market = recentMarkets(store,id)?.regions[reg];
  return market?.st!=null && market.st!==-1 && !market.isCatalogFallback ? market : regional.get(key)?.value;
}

function currentPrice(snapshot, id, batch) {
  const {reg,store} = snapshot;
  if (!batch && !quotes.size && !regional.size) return snapshot;
  const priceReg = store === "steam" ? effSteamLiveReg(reg) : snapshot.priceReg;
  // A list can only use quotes returned for its own candidate batches.
  const c = batch ? batch[store]?.get(String(id)) : currentQuote(store,id,priceReg);
  if (batch?.[store] && !c) return {...snapshot,localStatus:"unknown"};
  if (!c || c.st == null || c.st === -1 || c.isCatalogFallback) return snapshot;
  const status = states[c.st] || c.st;
  if (!states.includes(status)) return snapshot;
  const data = !batch && recentMarkets(store,id);
  const info = {...snapshot,priceReg,status,priceKind:"unknown",finalVal:null,origVal:null,discPct:0,endTs:0,
    curCode:c.cur,anyLive:data?.liveCount>0 || c.anyLive || status==="live",
    onlyHere:(data?.allOk && data.liveCount===1 || c.onlyHere) && status==="live",quoted:true};
  if (!info.isRefMarket) info.localStatus = status;
  if (status!=="live") return info;
  if (c.pk==="noprice") return {...info,priceKind:"noprice"};
  const amount = c.free || c.pk==="free" ? 0 : c.f;
  const value = priced(info,amount,c.o,c.d,c.e);
  const expired = c.d>0 && !value.discPct;
  value.fmtOverride = expired ? c.fmtOrig : c.fmt;
  value.cnyOverride = expired ? null : c.cny;
  return value;
}

export function getSteamRegionInfo(aid, reg = activeRegion, fallback = 1, batch) {
  return currentPrice(steamSnapshot(aid,reg,fallback),aid,batch);
}
export function getMultiStoreOfferInfo(store, extId, reg = activeRegion, fallback = 1, batch) {
  return currentPrice(storeSnapshot(store,extId,reg,fallback),extId,batch);
}

// Steam v3 stores two status bits per market and a separate mask for observed markets.
function steamSnapshot(aid, reg, fallback) {
  const key = String(aid);
  const row = LIVE?.steam?.[key];
  const bundle = key.startsWith("b:") && BUNDLE_PRICE_MAP.get(+key.slice(2));
  const code = bundle?.stCode ?? fallback;
  const info = base("steam", reg, code === 4 && reg !== "cn" ? 1 : code);
  info.steamId = key;
  info.offerId = key;
  const ifBundle = () => {
    const price = bundle && (reg === "cn" ? bundle.cn : reg === "us" ? bundle.us : null);
    return price > 0 ? priced(info, price, null, bundle.disc) : info;
  };
  if (!row) return !REGION_KEYS.includes(reg) ? {...info,localStatus:"unknown"} : ifBundle();
  info.deck = ["", "playable", "verified"][row[3]];
  if (row[2]) { info.spct = row[1]; info.scnt = row[2]; }
  const known = row[8] ?? 15;
  const codes = REGION_KEYS.map((r,i) => known & (1 << i) ? (row[0] >> (2*i)) & 3
    : code === 4 ? (i ? 1 : 0) : code);
  const i = REGION_KEYS.indexOf(reg);
  if (i < 0) return {...info,localStatus:"unknown"};
  info.anyLive = codes.includes(1);
  info.status = codes[i] === 1 ? "live" : codes[i] === 3 ? "upcoming"
    : info.anyLive || codes.includes(3) ? "locked" : "delisted";
  if (info.status !== "live") return info;
  const value = row[4+i];
  if (value === 2) return {...info, priceKind:"noprice"};
  if (value === 1) return priced(info, 0);
  if (typeof value === "number" && value > 2) return priced(info, value);
  if (Array.isArray(value) && value[0]) return priced(info, ...value);
  return known & (1 << i) ? info : ifBundle();
}

function storeSnapshot(store, extId, reg, fallback) {
  const sw = store === "nintendo_eshop";
  const row = sw ? switchCatalogRow(extId) : store === "gog" ? MULTISTORE_PRICES?.gog?.[extId] : null;
  const status = row?.[0] ?? fallback;
  const info = base(store, reg, status === 4 && reg !== "cn" ? 1 : status);
  info.offerId = String(extId ?? "");
  if (status === 5) return info;
  if (!row) return info.status === "live" ? {...info,localStatus:"unknown"} : info;
  const local = sw && MULTISTORE_PRICES.switchRegion?.[reg]?.[switchNsuidForMarket(row,reg)]?.[0];
  if (sw && local != null && local !== 1) return {...base(store, reg, local), anyLive:status === 1};
  if (info.status !== "live") return info;
  const offsets = sw ? {hk:1,jp:4,us:7} : {cn:1,us:4};
  if (sw && !SWITCH_NATIVE_REGS.has(reg)) {
    info.priceReg = Object.keys(offsets).find(r => row[offsets[r]] != null) || "hk";
    info.isRefMarket = true;
    info.mktNote = {hk:"香港",jp:"日本",us:"美洲"}[info.priceReg];
    info.localStatus = "unknown";
  }
  const n = offsets[info.priceReg];
  if (!n) return {...info,localStatus:"unknown"};
  const nsuid = sw && switchNsuidForMarket(row,info.priceReg);
  if (sw && !nsuid && row[n] == null && [1,4,7].some(j => row[j] != null)) {
    return {...info,status:"unindexed",localStatus:"unknown"};
  }
  const end = sw && MULTISTORE_PRICES.switchRegion?.[info.priceReg]?.[nsuid]?.[1];
  return priced(info, row[n], row[n+1], row[n+2], end);
}

export const low = p => p?.steamId && PRICE_LOWS?.steam?.[p.steamId]?.[p.priceReg || p.reg];
export function bestPrice({stAll:st,msAll:ms}) {
  const choices = [...st.map(([id,s]) => getSteamRegionInfo(id,activeRegion,s)),
    ...ms.map(([store,id,s]) => getMultiStoreOfferInfo(store,id,activeRegion,s))];
  return choices.filter(p => p.finalVal != null).sort((a,b) =>
    Number(!!a.isRefMarket) - Number(!!b.isRefMarket) || approxCnyComparable(a) - approxCnyComparable(b))[0];
}
