import { normSearch } from "./format.js";
import { RTAX_BIT_BY_ID } from "./fields.js";
import { SWITCH_NATIVE_REGS, activeRegion } from "./regions.js";
import { cataloguePrices, candidateCoverage } from "./regional.js";
import { releasePriceInfo } from "./prices.js";
import { commercialPrices, releaseSearchText, resolveTaxonFilterKey } from "./data.js";
import { firstSetVal, hasAnyNegWorkFilter, priceMatch, matchesMpSets, matchesNegWorkVeto, matchesSingleWorkPreds, matchesYearFilter } from "./predicates.js";
import { hasObtainableStore, isSteamUnavailableInReg } from "./offers.js";
import { normalizeStoreKey } from "./overlay.js";

export const VALID_RKINDS = ["game", "dlc_substantive", "dlc", "soundtrack", "bundle", "dlc_minor", "demo", "other"];

export function splitCsvSet(rawStr) {
  return new Set((rawStr || "").split(",").map(s => s.trim()).filter(Boolean));
}

export function expandRkindParam(rawStr) {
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

export function parseFacetsFromParams(viewName, params) {
  const parsedRk = expandRkindParam(params.get("rkind") ?? "");
  const parsedXRk = expandRkindParam(params.get("xrkind") ?? "");
  const rawYr = params.get("year") || (params.get("decade") ? `decade:${params.get("decade")}` : "");
  const rawOwn = params.get("own") || params.get("ownership") || "";
  const rawSys = params.get("system") || params.get("platform") || (params.get("deck") === "1" ? "__deck" : params.get("mac") === "1" ? "macOS" : "");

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
    scales: splitCsvSet(params.get("scale")),
    xscales: splitCsvSet(params.get("xscale")),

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
    if (viewName !== "collection" && params.get("shareable") === "1" && !params.get("share")) f.owns.add("share_any");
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

  // Ensure disjoint positive vs negative within each facet (negative wins if both supplied)
  for (const [pos, neg] of [
    [f.rkinds, f.xrkinds], [f.awards, f.xawards], [f.seriesSet, f.xseries], [f.gseriesSet, f.xgseries], [f.doms, f.xdoms],
    [f.quals, f.xquals], [f.resSet, f.xres], [f.genres, f.xgenres], [f.years, f.xyears], [f.durs, f.xdurs], [f.reaches, f.xreaches], [f.scales, f.xscales], [f.stores, f.xstores],
    [f.langs, f.xlangs], [f.drms, f.xdrms], [f.prods, f.xprods], [f.avails, f.xavails], [f.deals, f.xdeals], [f.owns, f.xowns], [f.mps, f.xmps], [f.systems, f.xsystems],
  ]) {
    for (const x of neg) pos.delete(x);
  }

  // Convenience single-value mirrors for display helpers
  syncSingleFacetMirrors(f);
  return { mode, f };
}

export function syncSingleFacetMirrors(f) {
  f.award = firstSetVal(f.awards);
  f.series = firstSetVal(f.seriesSet);
  f.dom = firstSetVal(f.doms);
  f.res = firstSetVal(f.resSet);
  f.genre = firstSetVal(f.genres);
  f.year = firstSetVal(f.years);
  f.dur = firstSetVal(f.durs);
  f.reach = firstSetVal(f.reaches);
  f.scale = firstSetVal(f.scales);
  f.store = firstSetVal(f.stores);
  f.prod = firstSetVal(f.prods);
  f.avail = firstSetVal(f.avails);
  f.deal = firstSetVal(f.deals);
  f.own = firstSetVal(f.owns);
  f.mp = firstSetVal(f.mps);
  f.system = firstSetVal(f.systems);
  return f;
}

export function releaseFilter(f) {
  const tokens = normSearch(f.q).split(/\s+/).filter(Boolean);
  const matchesOwnModeRel = (rel, om) => {
    if (om === "owned") return rel.ownSt === "owned";
    if (om === "unowned") return rel.ownSt !== "owned";
    if (om === "borrowed") return rel.ownSt === "borrowed_family";
    if (om === "share_any") return rel.ownSt === "owned" && ["steam_family", "switch_virtual_card", "gog_drm_free"].includes(rel.shareMode);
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
  const hasPosWorkFilter = Boolean(f.drms.size || f.langs.size || f.awards.size || f.seriesSet.size || f.gseriesSet.size || f.doms.size || f.quals.size || f.resSet.size || workOnlyGenres.size || f.durs.size || f.reaches.size || f.scales.size);
  const posWorkOnly = hasPosWorkFilter
    ? { ...f, xdrms:new Set(), xlangs:new Set(), genres: workOnlyGenres, xawards: new Set(), xseries: new Set(), xgseries: new Set(), xdoms: new Set(), xquals: new Set(), xres: new Set(), xgenres: new Set(), xdurs: new Set(), xreaches: new Set(), xscales: new Set() }
    : null;
  const negWorkOnly = { ...f, xgenres: workOnlyXGenres };
  const hasNegWork = hasAnyNegWorkFilter(negWorkOnly);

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
      res = isSteamUnavailableInReg(w, activeRegion, f.batch);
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

    if (tokList.length) {
      const hay = releaseSearchText(rel);
      if (!tokList.every(t => hay.includes(t))) return false;
    }

    if (f.avails.size > 0 || f.xavails.size > 0 || f.deals.size > 0 || f.xdeals.size > 0) {
      const inf = releasePriceInfo(rel,f.batch);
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
        if (isPlayableRelContent && isRelOwnedOrLive) {
          for (const w of rel.allWorks) {
            if (hasPosWorkFilter && !matchesSingleWorkPreds(w, posWorkOnly, true)) continue;
            const unavailable = workSteamUnavailMemo(w);
            if (unavailable === true) { isRelSteamAlt = true; break; }
            if (unavailable === null) isRelSteamAlt = null;
          }
        }
      }

      return priceMatch(inf,f,allowRefSwitchRel && rel.store === "nintendo_eshop",isRelSteamAlt);
    }
    return true;
  };
  return matchesReleaseAgainstFacets;
}
import { matchesWorkSearch } from "./data.js";
import { matchWorkReleases, matchingVersions, ownedOffers } from "./offers.js";
import { sortWorks, workPriceLookup, rebuildSwitchOrdAnchors } from "./sort.js";

function purchasesForOffers(versions,offers) {
  return versions.filter(v => v[0]==="steam"
    ? offers.stAll.some(([id])=>String(id)===String(v[10] ?? ""))
    : offers.msAll.some(([store,id])=>normalizeStoreKey(store)===normalizeStoreKey(v[0]) && String(id)===String(v[10] ?? "")));
}

export function withoutPrices(p) {
  const loose = new URLSearchParams(p);
  // Expand compound bookmarks first, so parsing the candidate query cannot restore a deal.
  const {f} = parseFacetsFromParams("works",p);
  for (const [key,values] of [["store",f.stores],["xstore",f.xstores],["prod",f.prods]]) {
    if (values.size) loose.set(key,[...values].join(","));
    else loose.delete(key);
  }
  for (const key of ["deal","xdeal","avail","xavail"]) loose.delete(key);
  if (/^(price|disc)/.test(loose.get("sort"))) loose.delete("sort");
  return loose;
}

export const priceFilter = f => f.deals.size || f.xdeals.size || f.avails.size || f.xavails.size;

export async function releaseResults(ctx,f,params,rows,asRelease = row=>row) {
  const filtered = priceFilter(f);
  ctx.priceFiltered = !!filtered;
  let candidates = rows;
  await cataloguePrices(ctx,f,function*(){
    const loose = releaseFilter(parseFacetsFromParams("releases",withoutPrices(params)).f);
    candidates = rows.filter(row=>loose(asRelease(row)));
    for (const row of candidates) {
      const r = asRelease(row);
      yield [r.store,r.extId];
    }
  });
  const match = releaseFilter(f);
  let unknown = 0;
  const items = candidates.filter(row=>{
    const hit = match(asRelease(row));
    if (hit === null) unknown++;
    return hit === true;
  });
  if (filtered) candidateCoverage(ctx,candidates.length,unknown,ctx.view==="collection"?"条":"个");
  return items;
}

export async function workResults(ctx,pool,options) {
  const p = options.params || ctx.p;
  const scope = {collection:options.collection,defaultSort:options.sort,catalog:options.catalog};
  const {f} = parseFacetsFromParams("works",p);
  const filtered = priceFilter(f);
  ctx.priceFiltered = !!filtered;
  const byPrice = /^(price|disc)/.test(f.sort);
  const wantsMultiStore = f.stores.has("gog") || f.stores.has("nintendo_eshop") || f.xstores.has("steam")
    || (f.stores.size > 0 && !f.stores.has("steam"))
    || (ctx.view === "works" && SWITCH_NATIVE_REGS.has(activeRegion) && !["hk", "jp", "us"].includes(activeRegion));
  if (filtered || byPrice || wantsMultiStore) await commercialPrices(ctx,f);
  let loose;
  if (filtered || byPrice || ctx.view==="works" || f.stores.size) await cataloguePrices(ctx,f,function*(){
    loose = filterWorks(pool,filtered || byPrice ? withoutPrices(p) : p,{...scope,batch:f.batch});
    for (const w of loose.items) {
      const offers = loose.hit(w)?.offers || (scope.collection ? ownedOffers(w,loose.versions(w)) : w);
      for (const [id] of offers.stAll) yield ["steam",id];
      for (const [store,id] of offers.msAll) yield [store,id];
    }
  });
  if (loose && !filtered && !byPrice) return loose;
  const result = filterWorks(loose?.items || pool,p,{...scope,batch:f.batch});
  if (loose && filtered) candidateCoverage(ctx,loose.items.length,result.unknown,"部");
  return result;
}

export function filterWorks(pool, p, {collection=false, defaultSort="prestige", catalog=false,batch}={}) {
  const {f} = parseFacetsFromParams(collection ? "collection" : "works",p);
  f.sort = p.get("sort") || defaultSort;
  const search = normSearch(f.q).split(/\s+/).filter(Boolean);
  const hits = new Map();
  const share = p.get("share") || (collection && p.get("shareable")==="1" ? "any" : "");
  const acqYear = p.get("acq_year");
  const useOwned = collection || acqYear || share;
  const ownScope = {stores:f.stores, xstores:f.xstores, systems:f.systems, xsystems:f.xsystems,
    mps:f.mps, xmps:f.xmps, owns:f.owns, xowns:f.xowns, share, acqYear};
  const commercial = {prods:f.prods, xprods:f.xprods, avails:f.avails, xavails:f.xavails, deals:f.deals, xdeals:f.xdeals};
  const checkOffers = Object.values(commercial).some(s => s.size)
    || (!useOwned && Object.values(ownScope).some(s => s?.size));
  // Ownership, sharing and acquisition must refer to one purchase. Don't
  // require that purchase to still be for sale unless the user asks for it.
  const offerScope = useOwned ? {...commercial, stores:f.stores} : f;
  offerScope.batch = batch;
  let unknown = 0;
  const list = pool.filter(w => {
    if (catalog && w.isNonGame) return false;
    if (search.length && !matchesWorkSearch(w,search)) return false;
    if (!matchesSingleWorkPreds(w,f)) return false;
    if (!useOwned && !checkOffers) return true;
    const vers = useOwned && matchingVersions(w,ownScope);
    if (useOwned && !vers.length) return false;
    const offers = useOwned && checkOffers ? ownedOffers(w,vers) : w;
    const hit = checkOffers ? matchWorkReleases(w,offerScope,activeRegion,offers) : {};
    if (hit.ok === null) unknown++;
    if (checkOffers && !hit.ok) return false;
    if (useOwned) hit.vers = checkOffers ? purchasesForOffers(vers,hit.offers) : vers;
    hits.set(w.id,hit);
    return true;
  });
  if (f.sort.startsWith("acq_")) rebuildSwitchOrdAnchors();
  const hit = w => hits.get(w.id);
  const versions = w => hit(w)?.vers ?? w.ownVers;
  const price = workPriceLookup(f.sort, w => hit(w)?.offers ?? (useOwned ? ownedOffers(w,versions(w)) : w),batch);
  const items = f.sort==="source" ? list : sortWorks(list,f.sort,versions,price);
  const selection = {};
  if (f.stores.size) selection.store = [...f.stores].join(",");
  if (f.deals.size) selection.deal = [...f.deals].join(",");
  if (f.owns.size===1 && ["owned","unowned"].includes(f.own)) selection.own = f.own;
  return {items,hit,versions,price,sort:f.sort,unknown,hasDeal:f.deals.size>0,selection};
}
