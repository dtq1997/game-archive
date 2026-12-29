import { DOM_INDEX, MP_BITS, POOL_MASK_BITS, REACH_KEY_BY_TIER, RES_GROUP_BITS, SCALE_KEY_BY_TIER, SPEC_TAG_INDEX } from "./fields.js";
import { PRICE_LOWS, matchesWorkTaxon, workMatchesGameSeries } from "./data.js";
import { getWorkRankScore } from "./scoring.js";

export function matchesMpVal(packed, val) {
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

export function matchesMpSets(packed, mps, xmps) {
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

export function firstSetVal(s) {
  if (!s || !s.size) return "";
  return s.values().next().value || "";
}

export function matchesAwardVal(w, awVal, seriesScope = "") {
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

export function matchesDomVal(w, domVal) {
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

export function matchesQualVal(w, q) {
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

export function matchesResVal(w, rv) {
  if (!rv) return true;
  if (rv === "grp:any") return (w.resGroupMask ?? 0) !== 0;
  if (rv.startsWith("grp:")) {
    const bit = RES_GROUP_BITS[rv.slice(4)] || 0;
    return bit !== 0 && ((w.resGroupMask ?? 0) & bit) !== 0;
  }
  return Boolean(w.resSeriesIds?.includes(rv));
}

export function matchesDurVal(w, dv) {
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

export function workDurSortTuple(w, dir) {
  if (!w || !w.ptMode) return [3, 0, -getWorkRankScore(w)];
  if ((w.ptMode === 1 || w.ptMode === 2 || w.ptMode === 3) && w.ptMain > 0) {
    return [w.ptLow ? 1 : 0, dir * w.ptMain, -getWorkRankScore(w)];
  }
  if (w.ptMode === 4 && w.ptBucket > 0) {
    return [2, dir * w.ptBucket, -getWorkRankScore(w)];
  }
  return [3, 0, -getWorkRankScore(w)];
}

export function pickReleasePlaytimeWork(rel, activeDurs = null, dir = 1) {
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

export function matchesReachVal(w, rv) {
  if (!w || !rv) return true;
  return REACH_KEY_BY_TIER[w.reachTier || 0] === rv;
}

export function matchesScaleVal(w, sv) {
  if (!w || !sv) return true;
  const t = w.scaleTier || 0;
  if (sv === "indie_12") return t === 1 || t === 2;
  if (sv === "indie_13") return t === 1 || t === 2 || t === 3;
  return SCALE_KEY_BY_TIER[t] === sv;
}

export function matchesSupport(bits, f) {
  const lang = v => Boolean(bits & ({ hans: 1, hant: 2, audio: 4, zh: 15 }[v] || 0));
  const drm = v => v === "free" ? Boolean(bits & 16)
    : v === "no_denuvo" ? !(bits & 32) : v === "offline" && !(bits & 128);
  return (!f.langs?.size || [...f.langs].some(lang)) && (!f.xlangs?.size || ![...f.xlangs].some(lang))
    && (!f.drms?.size || [...f.drms].every(drm)) && (!f.xdrms?.size || [...f.xdrms].every(v => !drm(v)));
}

export function matchesSingleWorkPreds(w, f, skipYear = false) {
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
  const scSet = f.scales instanceof Set ? f.scales : (f.scale ? new Set([f.scale]) : new Set());
  const xscSet = f.xscales instanceof Set ? f.xscales : new Set();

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
  if (scSet.size > 0 && ![...scSet].some(sv => matchesScaleVal(w, sv))) return false;
  for (const xsv of xscSet) {
    if (matchesScaleVal(w, xsv)) return false;
  }
  return true;
}

export function hasAnyNegWorkFilter(f) {
  return Boolean(
    f.xdrms?.size || f.xlangs?.size || f.xawards?.size || f.xseries?.size || f.xdoms?.size
    || f.xquals?.size || f.xres?.size || f.xgenres?.size || f.xgseries?.size || f.xdurs?.size || f.xreaches?.size || f.xscales?.size
  );
}

export function matchesNegWorkVeto(w, f) {
  if (!w) return false;
  if (!matchesSupport(w.support, {xlangs:f.xlangs,xdrms:f.xdrms})) return true;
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
  for (const xsv of (f.xscales || [])) if (matchesScaleVal(w, xsv)) return true;
  return false;
}

export function matchesYearFilter(yr, yearParam) {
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

export function matchesAvailVal(inf, avail) {
  if (!avail) return true;
  if (!inf) return null;
  const locSt = inf.localStatus ?? inf.status;
  if (locSt === "unknown") return null;
  if (avail === "live") return locSt === "live";
  if (avail === "locked") return locSt === "locked";
  if (avail === "any_live") return Boolean(inf.anyLive);
  if (avail === "only_here") return Boolean(inf.onlyHere);
  if (avail === "retail_only") return inf.status === "retail_only" || locSt === "retail_only";
  if (avail === "upcoming") return inf.status === "upcoming";
  if (avail === "delisted") return inf.status === "delisted";
  if (avail === "noprice") return locSt === "live" && (inf.priceKind === "unknown" ? null : inf.priceKind === "noprice");
  return true;
}

export function matchesDealVal(inf, deal, allowRefMarket = false) {
  if (!deal) return true;
  const status = allowRefMarket ? inf?.status : inf?.localStatus ?? inf?.status;
  if (!status || status === "unknown") return null;
  if (status !== "live") return false;
  if (!inf.priceKind || inf.priceKind === "unknown" || inf.isCatalogFallback) return null;
  if (deal === "low" || deal === "near") {
    const low = inf.steamId && PRICE_LOWS?.steam?.[inf.steamId]?.[inf.reg]?.[0];
    if (!(inf.discPct > 0 && inf.finalVal > 0)) return false;
    return Number.isFinite(low) ? inf.finalVal <= low * (deal === "near" ? 1.10 : 1) : null;
  }
  if (deal === "sale") return inf.discPct > 0;
  if (deal === "sale_50") return inf.discPct >= 50;
  if (deal === "sale_75") return inf.discPct >= 75;
  if (deal === "free") return inf.priceKind === "free";
  if (deal === "priced") return (inf.priceKind === "regular" || inf.priceKind === "sale") && (inf.finalVal ?? 0) > 0;
  return true;
}

// null means unknown. An exclusion needs a confirmed false for every value.
function anyMatch(values, test) {
  let result = false;
  for (const value of values) {
    const hit = test(value);
    if (hit === true) return true;
    if (hit === null) result = null;
  }
  return result;
}

export function priceMatch(inf, {avails,xavails,deals,xdeals}, allowRef, alt) {
  const avail = a => a === "steam_unavail_alt" ? alt : matchesAvailVal(inf,a);
  const deal = d => matchesDealVal(inf,d,allowRef);
  const a = !avails.size || anyMatch(avails,avail);
  const d = !deals.size || anyMatch(deals,deal);
  const xa = anyMatch(xavails,avail), xd = anyMatch(xdeals,deal);
  if (a === false || d === false || xa || xd) return false;
  return a && d && xa === false && xd === false ? true : null;
}
