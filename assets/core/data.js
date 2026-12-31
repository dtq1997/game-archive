import { normSearch } from "./format.js";
import { MP_BITS, MS_STORE_BY_CODE, RES_GROUP_BITS } from "./fields.js";
import { getSteamRegionInfo } from "./prices.js";

export let CATALOG, LIVE, PRICE_LOWS, COLLECTION, RELEASES;
let ownershipHook = null;
export function setOwnershipHook(hook) { ownershipHook = hook; }
export let MULTISTORE_PRICES = {gog:{},switch:{}};
export const ALL_WORKS = [], WORK_BY_ID = new Map(), WORK_BY_STEAM_AID = new Map(), BUNDLE_PRICE_MAP = new Map();
export const DESC_WID_SET = new Set(), NON_GAME_WID_SET = new Set();
export let RES_SERIES_LIST = [];
export function workSearchText(w) {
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

export function matchesWorkSearch(w,terms) {
  return terms.every(t=>workSearchText(w).includes(t) || WORK_SERIES_MAP.get(w.id)?.some(s=>s._search.includes(t)));
}

export function releaseSearchText(rel) {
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

export function applyLiveToWork(w) {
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

export function applyLiveToRelease(r) {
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

export function hydrateWork(row, isVnSpecialist = false, reachPackedArg = 0) {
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
      mpPacked, support: row[15] || 0, scaleTier: Number(row[16] || 0),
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
    mpPacked, support: row[38] || 0, scaleTier: Number(row[39] || 0),
    ptMain, ptMode, ptBucket, ptLow, ptSig,
    reachPacked, reachTier, reachScore, reachNh,
    acq: acq ?? null,
    acqMask: acqMask ?? 0,
    tier: "mainstream",
    _search: null,
    _searchParts: [title, subtitle, dev, ...stNotes, ...hlList, ...specHlVals, ...pTags, ...acqSearchBits, ...nsoSearchBits, ...legacyGenreSearch, ...(plats ?? [])],
  };
}

export const STORE_MIN_LAUNCH_YEAR = {
  steam: 2003,
  gog: 2008,
  nintendo_eshop: 2017,
  epic: 2018,
};

// A multi-work release can have its own collection record (bit 8) or
// a specific base edition. Otherwise the first member is just a member.
export function releasePrimaryId(workIds, prodFlags, editionId, hostIds) {
  if (!editionId && hostIds?.length > 1 && hostIds.includes(workIds[0])) return null;
  if ((prodFlags & 4) && !(prodFlags & 8) && !editionId) return null;
  return workIds[0] || null;
}

export function releaseYear(kind, year, workYear) {
  return year ?? (kind === "demo" ? null : workYear ?? null);
}

export function hydrateRelease(row, meta) {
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
  const allWorks = workIds.map(wid => WORK_BY_ID.get(wid)).filter(Boolean);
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
    _raw: row,
    _meta: meta,
  };
  return applyLiveToRelease(rel);
}

function hydrateBundleFallback(item) {
  const [bid, en, zh, aid, stCode = 1] = item;
  const id = "steam:bundle:" + bid;
  const w = WORK_BY_STEAM_AID.get(+aid) || null;
  return {
    id, store: "steam", extId: "b:" + bid, kind: "bundle", prodFlags: 4,
    name: zh || en || "Steam 合集包 #" + bid,
    secName: zh && zh !== en ? en : null,
    year: w?.year ?? null, saleCode: stCode, systems: ["Windows"], shareMode: "none",
    ownSt: null, acqAt: null, acqOrd: null, acqPrec: "unknown",
    workIds: w ? [w.id] : [], primaryWork: w, allWorks: w ? [w] : [], deck: w?.deck ?? null,
    spct: null, scnt: null,
    cov: releaseById.get("steam:app:" + aid)?.cov || w?.cov || (aid ? "st:" + aid : null),
    url: `https://store.steampowered.com/bundle/${bid}/`,
    _search: null,
    _searchParts: [zh, en, "bundle " + bid, w?.title],
    _bundleRow: item,
  };
}

function refreshReleaseInPlace(rel) {
  if (!rel) return;
  let fresh = null;
  if (rel._raw && rel._meta) {
    fresh = hydrateRelease(rel._raw, rel._meta);
  } else if (rel._shardedRow) {
    fresh = hydrateShardedSteamTuple(rel._shardedRow);
  } else if (rel._bundleRow) {
    fresh = hydrateBundleFallback(rel._bundleRow);
  }
  if (!fresh) return;
  const keepSupp = rel.supplementary;
  Object.assign(rel, fresh);
  if (keepSupp) rel.supplementary = true;
}

function refreshCachedReleases() {
  if (!releaseById.size) return;
  for (const rel of releaseById.values()) refreshReleaseInPlace(rel);
}

export let TAXONOMY = null;

export const TAXON_BY_ID = new Map();
export const TAXON_BY_NUM = new Map();
export const TAXON_CHILDREN = new Map();
export const TAXON_RELS_BY_ID = new Map();
export const TAXON_ALIAS_TO_ID = new Map();
export const FACET_BY_ID = new Map();
export const REL_WORK_SETS = new Map();
export const REL_OFFER_CNTS = new Map();

export function initTaxonomyIndex(taxData) {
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

export function resolveTaxonFilterKey(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (TAXON_BY_ID.has(s)) return s;
  const hit = TAXON_ALIAS_TO_ID.get(normSearch(s));
  return hit || s;
}

export function matchesWorkTaxon(w, key) {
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

export let GAME_SERIES_DATA = null;
export const GAME_SERIES_LIST = [];
export const GAME_SERIES_BY_ID = new Map();
export const WORK_SERIES_MAP = new Map();
export const WORK_ORIGIN_MAP = new Map();


export function initGameSeriesIndex(raw) {
  if (!raw || typeof raw !== "object") return;
  GAME_SERIES_DATA = raw;
  GAME_SERIES_LIST.length = 0;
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
      sum_l: Array.isArray(s.sum_l) ? s.sum_l : null,
      img: s.img || "",
      imgk: s.imgk || "",
      yr0: s.yr0 ?? null,
      yr1: s.yr1 ?? null,
      wins: s.wins ?? 0,
      noms: s.noms ?? 0,
      own: s.own ?? 0,
      covs: Array.isArray(s.covs) ? s.covs : [],
      works: Array.isArray(s.works) ? s.works : [],
      aw: Array.isArray(s.aw) ? s.aw : [],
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

export function workMatchesGameSeries(workId, seriesId) {
  const s = GAME_SERIES_BY_ID.get(seriesId);
  if (!s) return false;
  return s.allWorkSet.has(workId);
}

export function hydrateShardedSteamTuple(row) {
  // [0:aid, 1:name, 2:name_zh, 3:kindCode(0=game,1=dlc,2=music,3=demo,4=other), 4:stCode(1/4/2/3), 5:yr, 6:parentAid, 7:platMask, 8:isFree, 9:hdrSub]
  const aid = Number(row[0]);
  const name = row[1] || `Steam App ${aid}`;
  const zh = row[2] || "";
  const kindCode = row[3] ?? 0;
  const stCode = row[4] ?? 1;
  const yr = row[5] || null;
  const parentAid = row[6] || 0;
  const pm = row[7] ?? 0;
  const hdrSub = row[9] || "";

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
  const liveOwn = null;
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
    cov: selfWork?.cov==="nsfw" ? "nsfw" : hdrSub ? `st:${aid}/${hdrSub}` : selfWork?.cov,
    url: `https://store.steampowered.com/app/${aid}/`,
    isShardedSteam: true,
    parentAid,
    _shardedRow: row,
    _search: null,
    _searchParts: [dispTitle, secName, String(aid), ...allWorks.map(w => w.title)],
  };
}

export function fnv1aShard(entityId, numShards = 128) {
  let h = 0x811c9dc5;
  const bytes = new TextEncoder().encode(String(entityId || ""));
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i];
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h % numShards;
}

export function makeReleaseId(store, extId) {
  const s = String(extId ?? "");
  if (store === "steam") {
    if (s.startsWith("b:")) return `steam:bundle:${s.slice(2)}`;
    if (s.startsWith("bundle:")) return `steam:bundle:${s.slice(7)}`;
    return `steam:app:${s}`;
  }
  return `${store}:${s}`;
}
import { validCompanyName } from "./format.js";
import { initScoring, isValidScoringConfig, seedBootScores } from "./scoring.js";
import { initSession, prefetchAuth, isOwner, defaultSession, hasStoredAuthToken } from "./session.js";
import { reconcileWorkOffersWithWork, reconcileReleasesWithWorks, reconcileTaxonCounts, stripCuratorBake } from "./overlay.js";

const ASSET_VER = (() => {
  try {
    const src = document.querySelector('script[src*="assets/main.js"]')?.getAttribute("src") || "";
    const m = /[?&]v=([^&#]+)/.exec(src);
    if (m) return m[1];
  } catch { /* non-browser */ }
  return "20261231-r62";
})();
let DATA_GEN = (() => {
  try {
    return document.querySelector('script[src*="assets/main.js"]')?.dataset?.gen || "";
  } catch { /* non-browser */ }
  return "";
})();
const STATIC_CACHE_PREFIX = "ludex-data-g-";
const LEGACY_CACHE_PREFIX = "ludex-data-";
const LIVE_CACHE_NAME = "ludex-live-v1";
const staticCacheName = () => STATIC_CACHE_PREFIX + (DATA_GEN || ASSET_VER);
const LIVE_DATA_NAMES = new Set(["live", "price_lows", "multistore_prices", "steam/bundles"]);
const LIVE_TTL_MS = { live: 600_000, price_lows: 1_800_000, multistore_prices: 1_800_000, "steam/bundles": 1_800_000 };
const MANIFEST_NAMES = new Set(["boot_catalog", "catalog/index", "releases/index", "awards/index", "steam/manifest"]);
const RETRY_DELAYS_MS = [800, 2000, 4500];
const BOOT_COVERED_SORTS = new Set(["prestige", "rating", "reach", "awards", "consensus", "newest", "oldest", "dur_asc", "dur_desc"]);

async function mapConcurrent(items, limit, fn) {
  const out = new Array(items.length);
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      out[idx] = await fn(items[idx], idx);
    }
  }
  const n = Math.min(Math.max(1, limit), items.length);
  await Promise.all(Array.from({ length: n }, () => worker()));
  return out;
}

function safeCaches() {
  try { return typeof globalThis.caches !== "undefined" ? globalThis.caches : null; }
  catch { return null; }
}

let cacheSweepStarted = false;
function sweepOldCaches() {
  const c = safeCaches();
  if (cacheSweepStarted || !c) return;
  cacheSweepStarted = true;
  try {
    c.keys()
      .then(keys => {
        const keep = staticCacheName();
        return Promise.all(
          keys
            .filter(k => k.startsWith(LEGACY_CACHE_PREFIX) && k !== keep)
            .map(k => c.delete(k))
        );
      })
      .catch(() => {});
  } catch { /* ignore restricted WebView */ }
}

export function adoptDataGen(nextGen) {
  const g = String(nextGen || "").trim();
  if (!g || g === DATA_GEN) return false;
  DATA_GEN = g;
  tasks.delete("studios");
  loadedCompanies = null;
  cacheSweepStarted = false;
  sweepOldCaches();
  return true;
}

const loadStatusListeners = new Set();
export function onLoadStatus(fn) {
  loadStatusListeners.add(fn);
  return () => loadStatusListeners.delete(fn);
}
function emitLoadStatus(message) {
  for (const fn of loadStatusListeners) {
    try { fn(message); } catch { /* ignore listener errors */ }
  }
}

const tasks = new Map();
function cached(key, load) {
  if (!tasks.has(key)) {
    tasks.set(key, Promise.resolve().then(load).catch(error => {
      tasks.delete(key);
      throw error;
    }));
  }
  return tasks.get(key);
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function shouldRetryFetch(error) {
  if (!error) return false;
  if (error.noRetry) return false;
  return true;
}

export async function fetchJson(url, timeout = 15000, opts = {}) {
  const urlStr = String(url);
  const cachesApi = safeCaches();
  const useCache = Boolean(opts.cacheKey) && Boolean(cachesApi);
  const cacheBucket = opts.cacheBucket || staticCacheName();
  const maxRetries = Number.isInteger(opts.retries) ? opts.retries : 0;

  if (useCache) {
    sweepOldCaches();
    try {
      const cache = await cachesApi.open(cacheBucket);
      const hit = await cache.match(urlStr);
      if (hit) {
        const text = await hit.text();
        return JSON.parse(text);
      }
    } catch { /* fall through to network */ }
  }

  let lastError;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    if (attempt > 0) {
      const delay = RETRY_DELAYS_MS[Math.min(attempt - 1, RETRY_DELAYS_MS.length - 1)];
      emitLoadStatus(`网络波动, 正在第 ${attempt + 1} / ${maxRetries + 1} 次尝试读取档案…`);
      await sleep(delay);
    }
    const control = new AbortController();
    const timer = setTimeout(() => control.abort(), timeout);
    let text;
    try {
      const fetchOpts = { signal: control.signal, credentials: "omit" };
      if (opts.noCache) fetchOpts.cache = "no-cache";
      const res = await fetch(urlStr, fetchOpts);
      if (!res.ok) {
        const err = new Error("请求失败 HTTP " + res.status);
        if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) err.noRetry = true;
        throw err;
      }
      if (!res.headers.get("content-type")?.includes("json")) {
        const err = new Error("数据格式错误");
        err.noRetry = true;
        throw err;
      }
      text = await res.text();
    } catch (error) {
      clearTimeout(timer);
      if (control.signal.aborted) {
        lastError = new Error("请求超时");
        lastError.name = "TimeoutError";
      } else if (error instanceof TypeError) lastError = new Error("网络连接失败");
      else lastError = error;
      if (attempt < maxRetries && shouldRetryFetch(lastError)) continue;
      throw lastError;
    }
    // Clear abort timer BEFORE JSON.parse so slow CPU parsing large archive payloads never throws a false timeout.
    clearTimeout(timer);
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      lastError = new Error("数据不完整");
      if (attempt < maxRetries) continue;
      throw lastError;
    }
    if (useCache && (opts.cacheBucket || cacheBucket === staticCacheName())) {
      try {
        cachesApi.open(cacheBucket)
          .then(cache => cache.put(urlStr, new Response(text, { headers: { "content-type": "application/json; charset=utf-8" } })))
          .catch(() => {});
      } catch { /* ignore restricted WebView */ }
    }
    return parsed;
  }
  throw lastError || new Error("请求失败");
}

const swrEntries = new Map();
const liveListeners = new Set();
export function onLiveUpdate(fn) {
  if (typeof fn !== "function") return () => {};
  liveListeners.add(fn);
  return () => liveListeners.delete(fn);
}

function swrUrl(name) {
  return String(new URL(`../../data/${name}.json`, import.meta.url));
}

async function readSwrCache(name) {
  const cachesApi = safeCaches();
  if (!cachesApi) return null;
  try {
    const cache = await cachesApi.open(LIVE_CACHE_NAME);
    const hit = await cache.match(swrUrl(name));
    if (!hit) return null;
    const text = await hit.text();
    const data = JSON.parse(text);
    const cachedAt = Number(hit.headers.get("X-Ludex-Cached-At")) || 0;
    return {
      data,
      text,
      cachedAt,
      etag: hit.headers.get("ETag") || "",
      lastMod: hit.headers.get("Last-Modified") || "",
    };
  } catch {
    return null;
  }
}

async function writeSwrCache(name, text, etag, lastMod, cachedAt) {
  const cachesApi = safeCaches();
  if (!cachesApi) return;
  try {
    const headers = {
      "content-type": "application/json; charset=utf-8",
      "X-Ludex-Cached-At": String(cachedAt),
    };
    if (etag) headers.ETag = etag;
    if (lastMod) headers["Last-Modified"] = lastMod;
    const cache = await cachesApi.open(LIVE_CACHE_NAME);
    await cache.put(swrUrl(name), new Response(text, { headers }));
  } catch { /* quota or private mode */ }
}

function isValidSwrPayload(name, data) {
  if (!data || typeof data !== "object") return false;
  if (name === "live") return Boolean(data.steam && typeof data.steam === "object");
  if (name === "multistore_prices") return Boolean(data.gog || data.switch);
  if (name === "steam/bundles") return Array.isArray(data.items);
  return !Array.isArray(data);
}

async function fetchAndCacheSwr(name, entry, conditional = false) {
  const urlStr = swrUrl(name);
  const maxRetries = conditional ? 0 : 3;
  let lastError;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    if (attempt > 0) {
      await sleep(RETRY_DELAYS_MS[Math.min(attempt - 1, RETRY_DELAYS_MS.length - 1)]);
    }
    const control = new AbortController();
    const timer = setTimeout(() => control.abort(), 60000);
    let res;
    let text;
    try {
      const headers = {};
      if (conditional && entry.etag) headers["If-None-Match"] = entry.etag;
      if (conditional && entry.lastMod) headers["If-Modified-Since"] = entry.lastMod;
      res = await fetch(urlStr, { signal: control.signal, credentials: "omit", cache: "no-cache", headers });
      if (res.status === 304 && entry.text) {
        clearTimeout(timer);
        const now = Date.now();
        entry.cachedAt = now;
        void writeSwrCache(name, entry.text, res.headers.get("ETag") || entry.etag, res.headers.get("Last-Modified") || entry.lastMod, now);
        return { data: entry.data, cachedAt: now, notModified: true };
      }
      if (!res.ok) {
        const err = new Error("请求失败 HTTP " + res.status);
        if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) err.noRetry = true;
        throw err;
      }
      if (!res.headers.get("content-type")?.includes("json")) {
        const err = new Error("数据格式错误");
        err.noRetry = true;
        throw err;
      }
      text = await res.text();
    } catch (error) {
      clearTimeout(timer);
      if (control.signal.aborted) {
        lastError = new Error("请求超时");
        lastError.name = "TimeoutError";
      } else if (error instanceof TypeError) lastError = new Error("网络连接失败");
      else lastError = error;
      if (attempt < maxRetries && shouldRetryFetch(lastError)) continue;
      throw lastError;
    }
    clearTimeout(timer);
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      lastError = new Error("数据不完整");
      if (attempt < maxRetries) continue;
      throw lastError;
    }
    if (!isValidSwrPayload(name, data)) {
      lastError = new Error("数据格式异常");
      if (attempt < maxRetries) continue;
      throw lastError;
    }
    const now = Date.now();
    entry.data = data;
    entry.text = text;
    entry.cachedAt = now;
    entry.lastFailAt = 0;
    entry.etag = res.headers.get("ETag") || "";
    entry.lastMod = res.headers.get("Last-Modified") || "";
    void writeSwrCache(name, text, entry.etag, entry.lastMod, now);
    return { data, cachedAt: now, notModified: false };
  }
  throw lastError || new Error("请求失败");
}

function getSwrEntry(name) {
  let e = swrEntries.get(name);
  if (!e) {
    e = { data: null, text: "", cachedAt: 0, lastFailAt: 0, lastRevalFailAt: 0, etag: "", lastMod: "", cacheCheckTask: null, loadTask: null, revalTask: null };
    swrEntries.set(name, e);
  }
  return e;
}

function revalidateSwr(name, entry, onFresh = null) {
  if (entry.revalTask) return entry.revalTask;
  if (entry.lastRevalFailAt && Date.now() - entry.lastRevalFailAt < 60_000) return Promise.resolve(null);
  entry.revalTask = fetchAndCacheSwr(name, entry, true)
    .then(res => {
      entry.lastRevalFailAt = 0;
      if (!res.notModified && onFresh) onFresh(res.data, res.cachedAt);
      return res.data;
    })
    .catch(() => {
      entry.lastRevalFailAt = Date.now();
      return null;
    })
    .finally(() => { entry.revalTask = null; });
  return entry.revalTask;
}

async function fetchSwrJson(name, onFresh = null) {
  const entry = getSwrEntry(name);
  const ttl = LIVE_TTL_MS[name] || 1_800_000;
  if (entry.data) {
    if (Date.now() - entry.cachedAt >= ttl) void revalidateSwr(name, entry, onFresh);
    return entry.data;
  }
  if (!entry.cacheCheckTask) {
    entry.cacheCheckTask = readSwrCache(name).then(hit => {
      if (hit) {
        entry.data = hit.data;
        entry.text = hit.text;
        entry.cachedAt = hit.cachedAt;
        entry.etag = hit.etag;
        entry.lastMod = hit.lastMod;
        if (onFresh) onFresh(hit.data, hit.cachedAt);
        if (Date.now() - hit.cachedAt >= ttl) void revalidateSwr(name, entry, onFresh);
        return true;
      }
      return false;
    }).catch(() => false);
  }
  const hit = await entry.cacheCheckTask;
  if (hit && entry.data) return entry.data;
  if (!entry.loadTask) {
    entry.loadTask = fetchAndCacheSwr(name, entry, false)
      .then(res => {
        if (onFresh) onFresh(res.data, res.cachedAt);
        return res.data;
      })
      .catch(err => {
        entry.loadTask = null;
        throw err;
      });
  }
  return entry.loadTask;
}

function applyLivePayload(data, cachedAt) {
  const prevTs = LIVE?.updated_at || "";
  const hadLive = Boolean(LIVE);
  LIVE = data;
  const entry = getSwrEntry("live");
  entry.data = data;
  if (cachedAt) entry.cachedAt = cachedAt;
  if (!hadLive || data?.updated_at !== prevTs) {
    for (const w of ALL_WORKS) applyLiveToWork(w);
    for (const w of SINGLE_WORK_BY_ID.values()) applyLiveToWork(w);
    for (const r of releaseById.values()) applyLiveToRelease(r);
    for (const fn of liveListeners) {
      try { fn(LIVE); } catch { /* isolate listener */ }
    }
  }
  return LIVE;
}

export async function ensureLive({ blocking = false, awaitCacheHit = false } = {}) {
  const entry = getSwrEntry("live");
  const ttl = LIVE_TTL_MS.live;
  if (LIVE) {
    if (Date.now() - entry.cachedAt >= ttl) void revalidateSwr("live", entry, applyLivePayload);
    return LIVE;
  }
  if (!entry.cacheCheckTask) {
    entry.cacheCheckTask = readSwrCache("live").then(hit => {
      if (hit && isValidSwrPayload("live", hit.data)) {
        entry.data = hit.data;
        entry.text = hit.text;
        entry.cachedAt = hit.cachedAt;
        entry.etag = hit.etag;
        entry.lastMod = hit.lastMod;
        applyLivePayload(hit.data, hit.cachedAt);
        if (Date.now() - hit.cachedAt >= ttl) void revalidateSwr("live", entry, applyLivePayload);
        return true;
      }
      return false;
    }).catch(() => false);
  }
  const ensureNetwork = () => entry.cacheCheckTask.then(hit => {
    if (hit && LIVE) return LIVE;
    if (!blocking && entry.lastFailAt && Date.now() - entry.lastFailAt < 15_000) return LIVE || null;
    if (!entry.loadTask) {
      entry.loadTask = fetchAndCacheSwr("live", entry, false)
        .then(res => applyLivePayload(res.data, res.cachedAt))
        .catch(err => {
          entry.lastFailAt = Date.now();
          entry.loadTask = null;
          throw err;
        });
    }
    return entry.loadTask;
  });
  if (blocking) return ensureNetwork();
  if (awaitCacheHit) {
    const hit = await entry.cacheCheckTask;
    if (hit && LIVE) return LIVE;
  }
  void ensureNetwork().catch(() => {});
  return LIVE || null;
}

export function routeRequiresLive(ctx) {
  const { view, p } = ctx;
  if (view === "releases") return true;
  if (!p) return false;
  if (view === "collection") {
    return p.get("mode") === "low" || p.get("mode") === "offers" || /^(price|disc)/.test(p.get("sort") || "");
  }
  if (p.get("deal") || p.get("xdeal") || p.get("avail") || p.get("xavail")) return true;
  if (p.get("deck") || p.get("xdeck")) return true;
  if (p.get("pmin") || p.get("pmax") || p.get("price_min") || p.get("price_max") || p.get("dmin") || p.get("disc_min")) return true;
  if (/^(price|disc)/.test(p.get("sort") || "")) return true;
  return false;
}

export const json = name => {
  if (name === "live") return ensureLive({ blocking: true });
  if (LIVE_DATA_NAMES.has(name)) return fetchSwrJson(name);
  if (MANIFEST_NAMES.has(name)) {
    return cached(name, () => fetchJson(new URL(`../../data/${name}.json`, import.meta.url), 60000, {
      cacheKey: "",
      noCache: true,
      retries: 3,
    }));
  }
  const ver = DATA_GEN || ASSET_VER;
  return jsonGen(name, ver);
};

export function jsonGen(name, gen) {
  const ver = gen || DATA_GEN || ASSET_VER;
  const key = `${name}@${ver}`;
  return cached(key, () => {
    const rel = `../../data/${name}.json?v=${encodeURIComponent(ver)}`;
    return fetchJson(new URL(rel, import.meta.url), 60000, {
      cacheKey: key,
      retries: 3,
    });
  });
}

export const creditsMeta = () => jsonGen("credits/meta", DATA_GEN);

export const mainWorks = [];
export const releaseById = new Map();
const coreReleaseIds = new Set();
const SINGLE_WORK_BY_ID = new Map();
let fastBootReady = false;
let fullCatalogReady = false;
let seriesLoaded = false;
let sessionInitTask = null;
let loadedCompanies = null;

export const isFullCatalogLoaded = () => fullCatalogReady;
export const getLoadedCompanies = () => loadedCompanies;

export function isBootCoveredWorksRoute(p) {
  if (!p) return true;
  const pageNum = parseInt(p.get("page"), 10) || 1;
  if (pageNum > 1) return false;
  const sort = p.get("sort") || "prestige";
  if (!BOOT_COVERED_SORTS.has(sort)) return false;
  for (const [k, v] of p) {
    if (!v) continue;
    if (k === "reg" || k === "layout" || k === "page" || k === "sort") continue;
    return false;
  }
  return true;
}

export const ensureSeries = () => cached("series_idx", async () => {
  if (!seriesLoaded) {
    const series = await json("series");
    initGameSeriesIndex(series);
    seriesLoaded = true;
    const ownedIds = defaultSession.getActiveOwnedWorkIds();
    for (const s of GAME_SERIES_LIST) {
      let cnt = 0;
      for (const id of s.allWorkSet) if (ownedIds.has(id)) cnt += 1;
      s.own = cnt;
      for (const row of s.works) {
        if (row.length > 5) row[5] = ownedIds.has(row[0]) ? 1 : 0;
      }
    }
  }
  return GAME_SERIES_DATA;
});

function hydrateMainRows(rows, reachArr, mainVnVotes = null) {
  const existingVns = ALL_WORKS.slice(mainWorks.length);
  mainWorks.length = 0;
  ALL_WORKS.length = 0;
  WORK_BY_ID.clear();
  WORK_BY_STEAM_AID.clear();
  for (const [i, row] of rows.entries()) {
    const w = applyLiveToWork(hydrateWork(row, false, reachArr?.[i] ?? 0));
    w.vndb_v = mainVnVotes?.[w.id] ?? null;
    mainWorks.push(w);
    ALL_WORKS.push(w);
    WORK_BY_ID.set(w.id, w);
    for (const s of w.stAll) if (!WORK_BY_STEAM_AID.has(+s[0]) || !s[2]) WORK_BY_STEAM_AID.set(+s[0], w);
  }
  for (const vn of existingVns) {
    if (WORK_BY_ID.has(vn.id)) continue;
    ALL_WORKS.push(vn);
    WORK_BY_ID.set(vn.id, vn);
  }
  for (const sw of SINGLE_WORK_BY_ID.values()) {
    if (WORK_BY_ID.has(sw.id)) {
      SINGLE_WORK_BY_ID.delete(sw.id);
      continue;
    }
    WORK_BY_ID.set(sw.id, sw);
    for (const s of sw.stAll) if (!WORK_BY_STEAM_AID.has(+s[0]) || !s[2]) WORK_BY_STEAM_AID.set(+s[0], sw);
  }
  refreshCachedReleases();
}

export const bootstrapFast = () => cached("init_fast", async () => {
  emitLoadStatus("正在读取基础档案…");
  const prefetchedAuth = sessionInitTask ? null : prefetchAuth();
  void ensureLive({ blocking: false });
  const genBefore = DATA_GEN;
  let [boot, tax] = await Promise.all(["boot_catalog", "taxonomy"].map(json));
  if (fullCatalogReady) return CATALOG;
  if (boot.data_gen && (adoptDataGen(boot.data_gen) || DATA_GEN !== genBefore)) {
    tax = await json("taxonomy");
    if (fullCatalogReady) return CATALOG;
  }
  CATALOG = { ...boot, work_redirects: boot.work_redirects || {}, ed_wids: boot.ed_wids || {} };
  RES_SERIES_LIST = boot.res_series || [];
  initTaxonomyIndex(tax);
  seedBootScores(boot.boot_scores, boot.port_lag);
  NON_GAME_WID_SET.clear();
  (boot.non_game || []).forEach(id => NON_GAME_WID_SET.add(id));
  DESC_WID_SET.clear();
  (boot.desc_wids || []).forEach(id => DESC_WID_SET.add(id));
  hydrateMainRows(boot.works || [], boot.reach || []);
  fastBootReady = true;
  const bootCtx = { catalog: CATALOG, workById: WORK_BY_ID, seriesList: GAME_SERIES_LIST, taxonById: TAXON_BY_ID, isFullCatalog: false };
  if (!sessionInitTask) {
    sessionInitTask = initSession(bootCtx, { prefetchedAuth, skipPublicHash: true });
    await sessionInitTask;
  } else {
    await sessionInitTask;
  }
  syncLoadedOwnership();
  return CATALOG;
});

export const ensureFullCatalog = () => cached("init_full", async () => {
  if (!fastBootReady) emitLoadStatus("正在读取完整档案…");
  const prefetchedAuth = sessionInitTask ? null : prefetchAuth();
  void ensureLive({ blocking: false });
  const genBefore = DATA_GEN;
  let [boot, catIdx, tax, cfg] = await Promise.all([
    json("boot_catalog"),
    json("catalog/index"),
    json("taxonomy"),
    json("scoring_config"),
    ensureSeries(),
  ]);
  const nextGen = catIdx.data_gen || boot.data_gen;
  if (nextGen && (adoptDataGen(nextGen) || DATA_GEN !== genBefore)) {
    seriesLoaded = false;
    tasks.delete("series_idx");
    [tax, cfg] = await Promise.all([json("taxonomy"), json("scoring_config"), ensureSeries()]);
  }
  if (!isValidScoringConfig(cfg)) throw new Error("评分参数不完整");
  const chunkPaths = Array.isArray(catIdx.chunks) ? catIdx.chunks : [];
  let loadedChunks = 0;
  const chunks = await mapConcurrent(chunkPaths, 6, async relPath => {
    const ch = await jsonGen(relPath.slice(5, -5), catIdx.gen);
    loadedChunks += 1;
    if (!fastBootReady || chunkPaths.length > 1) {
      emitLoadStatus(`正在读取完整档案 (${loadedChunks}/${chunkPaths.length})…`);
    }
    return ch;
  });
  const works = [];
  const reach = [];
  for (const ch of chunks) {
    for (const w of (ch.works || [])) works.push(w);
    for (const rc of (ch.reach || [])) reach.push(rc);
  }
  const cat = { ...catIdx, works, reach };
  CATALOG = { ...cat, data_gen: nextGen || cat.gen, years: boot.years, plat_counts: boot.plat_counts };
  RES_SERIES_LIST = cat.res_series;
  initTaxonomyIndex(tax);
  initScoring(cfg);
  NON_GAME_WID_SET.clear();
  cfg.non_game.forEach(id => NON_GAME_WID_SET.add(id));
  DESC_WID_SET.clear();
  cat.desc_wids.forEach(id => DESC_WID_SET.add(id));
  hydrateMainRows(cat.works, cat.reach, cfg.main_vn_v);
  for (const series of GAME_SERIES_LIST) {
    series.own = [...series.allWorkSet].filter(id => WORK_BY_ID.get(id)?.ownVers.length).length;
  }
  fastBootReady = true;
  fullCatalogReady = true;
  const fullCtx = { catalog: CATALOG, workById: WORK_BY_ID, seriesList: GAME_SERIES_LIST, taxonById: TAXON_BY_ID, isFullCatalog: true };
  if (sessionInitTask) {
    defaultSession.setCatalogContext(fullCtx);
    await sessionInitTask;
    defaultSession.reapplyToCatalog(fullCtx);
  } else {
    sessionInitTask = initSession(fullCtx, { prefetchedAuth, skipPublicHash: true });
    await sessionInitTask;
  }
  syncLoadedOwnership();
  return cat;
});

export const bootstrap = () => ensureFullCatalog();

export function syncLoadedOwnership() {
  if (!isOwner()) COLLECTION = null;
  reconcileReleasesWithWorks(releaseById.values(), WORK_BY_ID);
  ownershipHook?.reconcileReleases?.();
  reconcileTaxonCounts(TAXON_BY_ID, WORK_BY_ID, defaultSession.getActiveOwnedWorkIds());
}

export async function priceLows() {
  PRICE_LOWS = await fetchSwrJson("price_lows", data => { PRICE_LOWS = data; });
  return PRICE_LOWS;
}

export async function commercialPrices(ctx, f) {
  if (f && !["gog", "nintendo_eshop"].some(s => !f.xstores.has(s) && (!f.stores.size || f.stores.has(s)))) return;
  try {
    MULTISTORE_PRICES = await fetchSwrJson("multistore_prices", data => { MULTISTORE_PRICES = data; });
  } catch (error) {
    if (ctx) ctx.priceWarning = "GOG 和 Switch 价格记录读取失败 (" + error.message + ").";
  }
}

export async function resolveSingleWork(wid) {
  if (!wid) return null;
  if (WORK_BY_ID.has(wid)) return WORK_BY_ID.get(wid);
  if (!(Number(CATALOG?.works_shards) > 0)) return null;
  let detail;
  try { detail = await entity("works", wid); } catch { return null; }
  if (!detail) return null;
  let w = null;
  if (Array.isArray(detail.cat_row)) {
    w = applyLiveToWork(hydrateWork(detail.cat_row, false, detail.cat_reach ?? 0));
  } else if (Array.isArray(detail.vn_row)) {
    w = hydrateWork(detail.vn_row, true);
  }
  if (!w) return null;
  w.vndb_v = detail.vndb_v ?? null;
  w.hasDesc = Boolean(detail.desc) || DESC_WID_SET.has(wid);
  WORK_BY_ID.set(w.id, w);
  SINGLE_WORK_BY_ID.set(w.id, w);
  for (const s of w.stAll) {
    if (!WORK_BY_STEAM_AID.has(+s[0]) || !s[2]) WORK_BY_STEAM_AID.set(+s[0], w);
  }
  if (defaultSession.isGuest()) {
    stripCuratorBake(null, new Map([[w.id, w]]), null);
  } else {
    defaultSession.reapplyToCatalog({
      catalog: CATALOG, workById: WORK_BY_ID, seriesList: GAME_SERIES_LIST, taxonById: TAXON_BY_ID, isFullCatalog: fullCatalogReady,
    });
    syncLoadedOwnership();
  }
  refreshCachedReleases();
  return w;
}

export async function prepare(ctx) {
  const { view, p } = ctx;
  if (["people", "companies", "awards", "pools", "resources"].includes(view)) {
    if (hasStoredAuthToken() && !sessionInitTask) await bootstrapFast();
    return;
  }
  if (view === "taxonomy") {
    if (hasStoredAuthToken() && !sessionInitTask) await bootstrapFast();
    if (!TAXONOMY) initTaxonomyIndex(await json("taxonomy"));
    reconcileTaxonCounts(TAXON_BY_ID, WORK_BY_ID, defaultSession.getActiveOwnedWorkIds());
    return;
  }
  if (!LIVE) void ensureLive({ blocking: false });
  const history = p.get("mode") === "low" || [p.get("deal"), p.get("xdeal")].some(v => v?.split(",").some(x => x === "low" || x === "near"));
  const needsLive = routeRequiresLive(ctx);
  if (view === "works" && !isFullCatalogLoaded() && isBootCoveredWorksRoute(p)) {
    await Promise.all([bootstrapFast(), needsLive ? ensureLive({ blocking: true }) : null]);
    return;
  }
  if (view === "series" && !ctx.id && !isFullCatalogLoaded()) {
    await Promise.all([bootstrapFast(), ensureSeries()]);
    return;
  }
  if (view === "work") {
    const liveTask = ensureLive({ blocking: false, awaitCacheHit: true });
    if (!isFullCatalogLoaded()) {
      await Promise.all([bootstrapFast(), liveTask]);
      const wid = CATALOG.work_redirects?.[ctx.id] || CATALOG.ed_wids?.[ctx.id] || ctx.id;
      if (WORK_BY_ID.has(wid)) return;
      if (/^work:switch-700[0-9]{11}$/.test(wid)) return;
      if (!(Number(CATALOG?.works_shards) > 0)) {
        await bootstrap();
        return;
      }
      const hit = await resolveSingleWork(wid);
      if (hit) return;
      let rawDetail = null;
      try { rawDetail = await entity("works", wid); } catch { rawDetail = null; }
      if (rawDetail && !rawDetail.cat_row && !rawDetail.vn_row) {
        await bootstrap();
      }
      return;
    }
    await Promise.all([bootstrap(), liveTask]);
    return;
  }
  if (view === "release") {
    const needsMs = !ctx.id?.startsWith("steam:");
    const baseTask = !isFullCatalogLoaded() ? bootstrapFast() : bootstrap();
    await Promise.all([
      baseTask,
      ensureLive({ blocking: false, awaitCacheHit: true }),
      needsMs && commercialPrices(ctx),
      history && priceLows(),
    ]);
    return;
  }
  await Promise.all([
    bootstrap(),
    needsLive ? ensureLive({ blocking: true }) : null,
    history && priceLows(),
  ]);
}

export const novels = () => cached("novels", async () => {
  const cat = await bootstrap();
  const chunks = await Promise.all(cat.vn_chunks.map(path => jsonGen(path.slice(5, -5), DATA_GEN)));
  const [cfg, votes] = await Promise.all([json("scoring_config"), json("vn_votes")]);
  initScoring(cfg, votes);
  for (const rows of chunks) for (const row of rows) {
    if (WORK_BY_ID.has(row[0])) {
      const existing = WORK_BY_ID.get(row[0]);
      if (existing.tier === "specialist_vn" && !ALL_WORKS.includes(existing)) {
        ALL_WORKS.push(existing);
      }
      SINGLE_WORK_BY_ID.delete(row[0]);
      continue;
    }
    const w = hydrateWork(row, true);
    ALL_WORKS.push(w);
    WORK_BY_ID.set(w.id, w);
  }
  if (!defaultSession.isGuest()) {
    defaultSession.reapplyToCatalog({
      catalog: CATALOG, workById: WORK_BY_ID, seriesList: GAME_SERIES_LIST, taxonById: TAXON_BY_ID, isFullCatalog: fullCatalogReady,
    });
  }
  refreshCachedReleases();
});
export async function resolveWorks(ids) {
  if (!ids.length) return [];
  if (fastBootReady && ids.every(id => WORK_BY_ID.has(id))) {
    return ids.map(id => WORK_BY_ID.get(id)).filter(Boolean);
  }
  const missing = ids.filter(id => !WORK_BY_ID.has(id));
  if (fastBootReady && !isFullCatalogLoaded() && Number(CATALOG?.works_shards) > 0 && missing.length <= 8) {
    await Promise.all(missing.map(id => resolveSingleWork(id)));
    if (ids.every(id => WORK_BY_ID.has(id))) {
      return ids.map(id => WORK_BY_ID.get(id)).filter(Boolean);
    }
    const stillMissing = ids.filter(id => !WORK_BY_ID.has(id));
    const anyLegacy = (await Promise.all(stillMissing.map(id => entity("works", id).catch(() => null))))
      .some(d => d && !d.cat_row && !d.vn_row);
    if (!anyLegacy) {
      return ids.map(id => WORK_BY_ID.get(id)).filter(Boolean);
    }
  }
  await bootstrap();
  if (ids.some(id => !WORK_BY_ID.has(id))) await novels();
  return ids.map(id => WORK_BY_ID.get(id)).filter(Boolean);
}

export async function collection() {
  if (!isOwner()) return [];
  const vaultData = await defaultSession.loadOwnerCollection().catch(() => null);
  if (vaultData && Array.isArray(vaultData.offers)) {
    COLLECTION = vaultData;
    ownershipHook?.reconcileCollection?.();
    return COLLECTION.offers;
  }
  return [];
}

export const steamBundles = () => cached("steam_bundles_prices", async () => {
  const data = await json("steam/bundles");
  for (const [bid, , , , stCode = 1, disc, cn, us] of data.items) {
    BUNDLE_PRICE_MAP.set(+bid, { stCode, disc, cn, us });
  }
  return data;
});

const releasesIndex = () => json("releases/index");

function upsertCoreRelease(row, idx) {
  const fresh = hydrateRelease(row, idx);
  const existing = releaseById.get(fresh.id);
  if (existing) {
    Object.assign(existing, fresh);
    delete existing.supplementary;
    delete existing._bundleRow;
    delete existing._shardedRow;
    return existing;
  }
  releaseById.set(fresh.id, fresh);
  return fresh;
}

const coreReleases = () => cached("versions", async () => {
  const [idx] = await Promise.all([releasesIndex(), bootstrap()]);
  const shardPaths = Array.isArray(idx.shards) ? idx.shards : [];
  let loadedShards = 0;
  const shards = await mapConcurrent(shardPaths, 8, async relPath => {
    const sh = await jsonGen(relPath.slice(5, -5), idx.gen);
    loadedShards += 1;
    emitLoadStatus(`正在读取发行版本 (${loadedShards}/${shardPaths.length})…`);
    return sh;
  });
  RELEASES = [];
  coreReleaseIds.clear();
  for (const sh of shards) {
    for (const row of (sh.items || [])) {
      const r = upsertCoreRelease(row, idx);
      RELEASES.push(r);
      coreReleaseIds.add(r.id);
    }
  }
  reconcileReleasesWithWorks(releaseById.values(), WORK_BY_ID);
  ownershipHook?.reconcileReleases?.();
  return RELEASES;
});

const bundleListIds = new Set();

export async function releases(includeBundles=true) {
  const rows = await coreReleases();
  if (includeBundles) await cached("bundles", async () => {
    const data = await steamBundles();
    for (const item of data.items) {
      const [bid, , , , stCode = 1, disc, cn, us] = item;
      BUNDLE_PRICE_MAP.set(+bid, { stCode, disc, cn, us });
      const id = "steam:bundle:" + bid;
      if (!bid || coreReleaseIds.has(id) || bundleListIds.has(id)) continue;
      let r = releaseById.get(id);
      if (!r) {
        r = hydrateBundleFallback(item);
        releaseById.set(id, r);
      } else {
        refreshReleaseInPlace(r);
      }
      bundleListIds.add(id);
      rows.push(r);
    }
  });
  return rows;
}

async function resolveSwitchCanonicalId(id) {
  const m = /^nintendo_eshop:(700[0-9]{11}|ns_jp:[0-9a-z_-]+|[0-9a-f]{16})$/.exec(id);
  if (!m) return id;
  const key = m[1];
  if (!MULTISTORE_PRICES?.updated) await commercialPrices({});
  if (MULTISTORE_PRICES?.switch?.[key]) return id;
  const entry = Object.entries(MULTISTORE_PRICES?.switch || {}).find(([k, v]) => k !== key && v.slice(10, 15).includes(key));
  return entry ? makeReleaseId("nintendo_eshop", entry[0]) : id;
}

async function loadSingleCoreRelease(id) {
  const idx = await releasesIndex();
  const sIdx = fnv1aShard(id, idx.shard_count || 64);
  const shardPath = idx.shards?.[sIdx] || `data/releases/s${String(sIdx).padStart(2, "0")}.json`;
  const sh = await jsonGen(shardPath.slice(5, -5), idx.gen);
  for (const row of (sh.items || [])) {
    const store = idx.stores[row[0]] || "steam";
    if (makeReleaseId(store, row[1]) === id) {
      const r = upsertCoreRelease(row, idx);
      reconcileReleasesWithWorks([r], WORK_BY_ID);
      ownershipHook?.reconcileReleases?.();
      return r;
    }
  }
  return null;
}

export async function release(id) {
  if (!id) return;
  const canonId = id.startsWith("nintendo_eshop:") ? await resolveSwitchCanonicalId(id) : id;
  if (releaseById.has(canonId)) return releaseById.get(canonId);
  if (canonId.startsWith("steam:bundle:")) {
    const bid = Number(canonId.slice(13));
    const data = await steamBundles().catch(() => null);
    const item = data?.items?.find(x => +x[0] === bid);
    // Core Steam bundles are marked with `item[8] === 1` in steam/bundles.json; load full metadata from their release shard.
    if (item && !item[8]) {
      const r = hydrateBundleFallback(item);
      releaseById.set(canonId, r);
      reconcileReleasesWithWorks([r], WORK_BY_ID);
      ownershipHook?.reconcileReleases?.();
      return r;
    }
    const coreBundle = await loadSingleCoreRelease(canonId);
    if (coreBundle) return coreBundle;
    if (item) {
      const r = hydrateBundleFallback(item);
      releaseById.set(canonId, r);
      return r;
    }
    return;
  }
  const coreHit = await loadSingleCoreRelease(canonId);
  if (coreHit) return coreHit;
  const n = /^steam:app:([1-9][0-9]{0,9})$/.exec(canonId)?.[1];
  if (!n) return;
  const bucket = await json("steam/b" + (n & 255).toString(16).padStart(2, "0"));
  const row = bucket.find(r => +r[0] === +n);
  if (!row) return;
  const parentAid = Number(row[6] || 0);
  if (!isFullCatalogLoaded() && ((parentAid > 0 && !WORK_BY_STEAM_AID.has(parentAid)) || !WORK_BY_STEAM_AID.has(+n))) {
    await bootstrap();
  }
  if (!releaseById.has(canonId)) {
    const r = hydrateShardedSteamTuple(row);
    releaseById.set(canonId, r);
    reconcileReleasesWithWorks([r], WORK_BY_ID);
    ownershipHook?.reconcileReleases?.();
  }
  return releaseById.get(canonId);
}

export function confirmedOffersSync(detail) {
  const rows = detail.offers || [];
  const reconciled = reconcileWorkOffersWithWork(rows, WORK_BY_ID.get(detail.id));
  return ownershipHook?.reconcileWorkOffers?.(reconciled) ?? reconciled;
}

export async function confirmedOffers(detail) {
  const rows = detail.offers || [];
  if (rows.some(o => o.rid?.startsWith("steam:bundle:"))) {
    await steamBundles().catch(() => {});
  }
  return confirmedOffersSync(detail);
}

export const companies = () => cached("studios", async () => {
  const raw = await json("companies/index");
  const rows = raw.companies.map((r,i) => {
    const hex = raw.id_encoding === "base64" ? Array.from(atob(r[0]), c => c.charCodeAt(0).toString(16).padStart(2, "0")).join("") : "";
    const id = hex ? "agent:" + (r[3] ? "publisher:" : "studio:") + hex : r[0];
    return [id, ...r.slice(1),i];
  }).filter(r => validCompanyName(r[1]));
  loadedCompanies = {rows, titles:raw.titles, top:{dev:raw.top_dev,pub:raw.top_pub,owned:raw.top_owned}, byId:new Map(rows.map(r => [r[0],r])), byName:new Map(rows.flatMap(r => [r[1], r[2]].filter(Boolean).map(n => [normSearch(n),r])))};
  return loadedCompanies;
});

export async function entity(type, id, index) {
  const count = type === "works" ? (CATALOG?.works_shards || 512) : type === "companies" ? 64 : 128;
  const data = await jsonGen(`${type}/${index ?? fnv1aShard(id, count)}`, DATA_GEN);
  return Object.hasOwn(data, id) ? data[id] : null;
}
