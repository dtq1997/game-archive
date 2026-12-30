import { cmpZh } from "./format.js";
import { activeRegion } from "./regions.js";
import { approxCnyComparable, getMultiStoreOfferInfo, getSteamRegionInfo, regComparableVal, releasePriceInfo, resolvePriceUnitMeta } from "./prices.js";
import { LIVE, WORK_BY_ID, ALL_WORKS, COLLECTION, RELEASES, releaseById } from "./data.js";
import { pickReleasePlaytimeWork, workDurSortTuple } from "./predicates.js";
import { computeReleaseRatingScore, getWorkRankScore, getWorkRatingScore } from "./scoring.js";

export let SWITCH_ORD_ANCHORS = [];
export const SWITCH_LAUNCH_DAYS = Math.floor(Date.UTC(2017, 2, 3) / 86400000);

export function ymdToEpochDays(ymdStr) {
  if (!ymdStr || ymdStr.length < 10) return null;
  const y = Number(ymdStr.slice(0, 4));
  const m = Number(ymdStr.slice(5, 7));
  const d = Number(ymdStr.slice(8, 10));
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

export function epochDaysToYmdNum(days) {
  const dt = new Date(Math.round(days) * 86400000);
  return dt.getUTCFullYear() * 10000 + (dt.getUTCMonth() + 1) * 100 + dt.getUTCDate();
}

export function rebuildSwitchOrdAnchors() {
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

export function switchOrdComparableYmd(ord, useHardwareFloor = false) {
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

export function versionAcqSortTuple(vers, direction = "desc", useHardwareFloor = false) {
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

// Compare prices in the same currency as the list sort. Ignore missing prices,
// including when choosing the highest offer, and prefer local prices on ties.
function representativePrice(offers, mode, batch) {
  let best, amount;
  const consider = (info,id) => {
    if (regComparableVal(info) == null) return;
    const price = approxCnyComparable(info);
    if (best) {
      const discount = mode === "disc_desc" ? (info.discPct || 0) - (best.discPct || 0) : 0;
      const local = Number(!!best.isRefMarket) - Number(!!info.isRefMarket);
      const delta = mode === "price_desc" ? price - amount : amount - price;
      const better = mode === "price_desc" || mode === "price_asc" ? delta || local : discount || local || delta;
      if (better <= 0) return;
    }
    best = {...info,offerId:String(id)};
    amount = price;
  };
  for (const [id,status] of offers.stAll) consider(getSteamRegionInfo(id,activeRegion,status,batch),id);
  for (const [store,id,status] of offers.msAll) consider(getMultiStoreOfferInfo(store,id,activeRegion,status,batch),id);
  return best;
}

// Keep the chosen quote for this result only. Non-price sorts need quotes for
// the visible cards, while price sorts also need them for every comparison.
export function workPriceLookup(mode, getOffers = w => w, batch) {
  const prices = new Map();
  return w => {
    if (!prices.has(w)) prices.set(w,representativePrice(getOffers(w),mode,batch));
    return prices.get(w);
  };
}

export function sortWorks(list, mode, getVers = w => w.ownVers, price = workPriceLookup(mode)) {
  const copy = [...list];
  if (mode === "disc_desc") {
    copy.sort((a, b) => {
      const ia = price(a);
      const ib = price(b);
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
    const curScales = new Set(
      copy.map(price)
        .filter(i => regComparableVal(i) !== null && i?.priceKind !== "free")
        .map(i => {
          const u = resolvePriceUnitMeta(i);
          return `${u.curCode}:${u.whole ? 1 : 0}`;
        })
    );
    const useHomogeneous = curScales.size <= 1;
    copy.sort((a, b) => {
      const ia = price(a);
      const ib = price(b);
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

export function sortReleases(list, mode, batch) {
  const copy = [...list];
  const kindPrio = { game: 0, dlc_substantive: 1, dlc: 1, soundtrack: 2, bundle: 2, dlc_minor: 3, demo: 4, other: 5 };
  if (mode === "disc_desc") {
    const infos = new Map(copy.map(r => [r, releasePriceInfo(r, batch)]));
    copy.sort((a, b) => {
      const ia = infos.get(a);
      const ib = infos.get(b);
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
    const infos = new Map(copy.map(r => [r.id, releasePriceInfo(r,batch)]));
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
      if ((va != null) !== (vb != null)) return (va != null ? 0 : 1) - (vb != null ? 0 : 1);
      if (va !== vb) return dir * ((va ?? 0) - (vb ?? 0));
      return cmpZh(a.name, b.name) || a.id.localeCompare(b.id);
    });
  } else if (mode === "rating") {
    const rs = new Map(copy.map(r => [r, computeReleaseRatingScore(r)]));
    copy.sort((a, b) => rs.get(b) - rs.get(a) || (b.scnt ?? 0) - (a.scnt ?? 0) || cmpZh(a.name, b.name) || a.id.localeCompare(b.id));
  } else if (mode === "reach") {
    const relReachTup = r => {
      const w = r.primaryWork;
      return [kindPrio[r.kind] ?? 9, (w?.reachTier || 0) > 0 ? 0 : 1, -(w?.reachScore ?? -1)];
    };
    copy.sort((a, b) => {
      const ta = relReachTup(a), tb = relReachTup(b);
      return ta[0] - tb[0] || ta[1] - tb[1] || ta[2] - tb[2] || cmpZh(a.name, b.name) || a.id.localeCompare(b.id);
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
      return ta[0] - tb[0] || ta[1] - tb[1] || ta[2] - tb[2] || cmpZh(a.name, b.name) || a.id.localeCompare(b.id);
    });
  } else if (mode === "awards") {
    copy.sort((a, b) => {
      const pa = (a.primaryWork?.wins ?? 0) * 5 + (a.primaryWork?.noms ?? 0);
      const pb = (b.primaryWork?.wins ?? 0) * 5 + (b.primaryWork?.noms ?? 0);
      return (kindPrio[a.kind] ?? 9) - (kindPrio[b.kind] ?? 9) || pb - pa || (b.ownSt === "owned" ? 1 : 0) - (a.ownSt === "owned" ? 1 : 0) || (b.year ?? 0) - (a.year ?? 0) || cmpZh(a.name, b.name) || a.id.localeCompare(b.id);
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
      if (ba === 0) return dir * (ea - eb) || dir * ((a.acqOrd ?? ordFallback) - (b.acqOrd ?? ordFallback)) || cmpZh(a.name, b.name) || a.id.localeCompare(b.id);
      if (ba === 1) return dir * (a.acqOrd - b.acqOrd) || cmpZh(a.name, b.name) || a.id.localeCompare(b.id);
      return cmpZh(a.name, b.name) || a.id.localeCompare(b.id);
    });
  } else if (mode === "newest") {
    copy.sort((a, b) => Number(!a.year) - Number(!b.year) || (b.year ?? 0) - (a.year ?? 0) || cmpZh(a.name, b.name) || a.id.localeCompare(b.id));
  } else if (mode === "oldest") {
    copy.sort((a, b) => Number(!a.year) - Number(!b.year) || (a.year ?? 0) - (b.year ?? 0) || cmpZh(a.name, b.name) || a.id.localeCompare(b.id));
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
      return cmpZh(a.name, b.name) || a.id.localeCompare(b.id);
    });
  } else if (mode === "title") {
    copy.sort((a, b) => cmpZh(a.name, b.name) || a.id.localeCompare(b.id));
  } else {
    copy.sort((a, b) => {
      const pa = a.primaryWork ? getWorkRankScore(a.primaryWork) : -1;
      const pb = b.primaryWork ? getWorkRankScore(b.primaryWork) : -1;
      return (kindPrio[a.kind] ?? 9) - (kindPrio[b.kind] ?? 9) || pb - pa || (b.ownSt === "owned" ? 1 : 0) - (a.ownSt === "owned" ? 1 : 0) || (b.year ?? 0) - (a.year ?? 0) || cmpZh(a.name, b.name) || a.id.localeCompare(b.id);
    });
  }
  return copy;

}

export let ACTIVE_FACETS = null;

export function setSortFilters(f) { ACTIVE_FACETS = f; }

// A library entry may contain several works. Rank the strongest linked work,
// without assigning its score to unrelated content in that package.
export function sortCollection(matchedOffers, sort, durs, priceForOffer) {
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
  const collOfferPriceInfo = priceForOffer || (o => {
    const rel = releaseById.get(o[16]);
    if (rel) return releasePriceInfo(rel);
    const oStore = o[0];
    const extId = collOfferExtId(oStore, o[16]);
    if (!extId) return null;
    return oStore === "steam"
      ? getSteamRegionInfo(extId, activeRegion, null)
      : getMultiStoreOfferInfo(oStore, extId, activeRegion, null);
  });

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
    const consMap = new Map(matchedOffers.map(o => [o, offerCons(o)]));
    matchedOffers.sort((a, b) => {
      const sa = consMap.get(a), sb = consMap.get(b);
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
    const rs = new Map(matchedOffers.map(o => [o, offerRating(o)]));
    matchedOffers.sort((a, b) => rs.get(b) - rs.get(a) || cmpZh(a[2], b[2]));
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
    const reachMap = new Map(matchedOffers.map(o => [o, offerReachTup(o)]));
    matchedOffers.sort((a, b) => {
      const ta = reachMap.get(a), tb = reachMap.get(b);
      return ta[0] - tb[0] || ta[1] - tb[1] || ta[2] - tb[2] || cmpZh(a[2], b[2]);
    });
  } else if (sort === "dur_asc" || sort === "dur_desc") {
    const dir = sort === "dur_asc" ? 1 : -1;
    const offerDurTup = o => {
      if (o[1] !== "game") return [4, 0, 0];
      const w = pickCollOfferPlaytimeWork(o, dir);
      return w ? workDurSortTuple(w, dir) : [3, 0, 0];
    };
    const durMap = new Map(matchedOffers.map(o => [o, offerDurTup(o)]));
    matchedOffers.sort((a, b) => {
      const ta = durMap.get(a);
      const tb = durMap.get(b);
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
  return matchedOffers;
}
