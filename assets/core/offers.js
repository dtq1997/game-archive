import { ACQ_STORE_BITS, MS_SYS_BITS } from "./fields.js";
import { SWITCH_NATIVE_REGS, activeRegion } from "./regions.js";
import { getMultiStoreOfferInfo, getSteamRegionInfo } from "./prices.js";
import { priceMatch, matchesMpSets, matchesMpVal } from "./predicates.js";

export function hasObtainableSteam(w) {
  if (!w) return false;
  if (w.ownVers?.some(v => v[0] === "steam")) return true;
  for (const sOff of (w.stAll ?? [])) {
    const [aid, baseSt, , , , prodCode] = sOff;
    if (prodCode === 2 || prodCode === 4) continue;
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

export function hasObtainableStore(w, storeKey) {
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

export function isSteamUnavailableInReg(w, reg = activeRegion, batch) {
  if (!w) return false;
  if (w.ownVers?.some(v => v[0] === "steam")) return false;
  const deliv = (w.stAll ?? []).filter(s => s[5] !== 2 && s[5] !== 4);
  if (!deliv.length) return true;
  let unavailable = true;
  for (const [id,code] of deliv) {
    const inf = getSteamRegionInfo(id, reg, code, batch);
    if (inf.localStatus === "unknown") unavailable = null;
    else if (inf.status !== "locked" && inf.status !== "delisted") return false;
  }
  return unavailable;
}

export function hasNonSteamPlayableAlt(w, reg = activeRegion, batch) {
  if (!w) return false;
  if (w.nso?.length > 0) return true;
  if (w.ownVers?.some(v => v[0] !== "steam" && v[9] !== "soundtrack")) return true;
  if (w.borrowedVers?.some(v => v[0] !== "steam" && v[9] !== "soundtrack")) return true;
  for (const mOff of (w.msAll ?? [])) {
    if (mOff[5] === 2 || mOff[5] === 4) continue;
    if (mOff[3]) return true;
    const inf = getMultiStoreOfferInfo(mOff[0], mOff[1], reg, mOff[2], batch);
    if (inf && (inf.status === "live" || inf.status === "retail_only")) return true;
  }
  const nonSteamChannelBits = 1 | 2 | 4 | 8 | 16 | 32 | 64 | 128 | 256 | 4096 | 8192 | 16384;
  const hasConcreteMsStores = new Set((w.msAll ?? []).map(m => m[0]));
  let effMask = (w.acqMask ?? 0) & nonSteamChannelBits;
  if (hasConcreteMsStores.has("nintendo_eshop")) effMask &= ~8;
  if (hasConcreteMsStores.has("gog")) effMask &= ~2;
  return effMask !== 0;
}

function matchesShare(share, value) {
  if (value === "any" || value === "share_any") return !!share && share !== "none";
  return share === (value === "switch_card" ? "switch_virtual_card" : value);
}

function matchesOwnedState(share, pred) {
  if (pred.shareable && !matchesShare(share,"any")) return false;
  if (pred.share && !matchesShare(share,pred.share)) return false;
  const matches = value => value === "owned" || matchesShare(share,value);
  if (pred.owns?.size && ![...pred.owns].some(matches)) return false;
  return !pred.xowns?.size || ![...pred.xowns].some(matches);
}

function matchesAcquisition(year, store, date, order, precision) {
  if (!year) return true;
  if (year === "switch_order") return precision === "purchase_order" || (store === "nintendo_eshop" && order != null);
  if (!date) return false;
  if (year === "older") return Number(date.slice(0,4)) <= 2017;
  return year === "dated" || date.startsWith(year);
}

function matchesPlatform(systems, deck, pred) {
  const supports = sys => sys === "__deck" ? deck === "verified" || deck === "playable" : systems.includes(sys);
  if (pred.mac && !supports("macOS")) return false;
  if (pred.system && !supports(pred.system)) return false;
  if (pred.systems?.size && ![...pred.systems].some(supports)) return false;
  return !pred.xsystems?.size || ![...pred.xsystems].some(supports);
}

export function matchingVersions(w, pred = {}) {
  const pool = pred.onlyBorrowed ? w.borrowedVers : w.ownVers;
  return pool.filter(v => {
    const [store, systems, share, deck, acq, ord, prec, , , prodKind, vExtId, vMp] = v;
    if (pred.store && store !== pred.store) return false;
    if (pred.stores?.size && !pred.stores.has(store)) return false;
    if (pred.xstores?.has(store)) return false;
    if (pred.extId && (!vExtId || vExtId !== String(pred.extId))) return false;
    if (pred.steamProdKind && store === "steam" && (prodKind || "game") !== pred.steamProdKind) return false;
    if (pred.mp && !matchesMpVal(vMp ?? 0, pred.mp)) return false;
    if ((pred.mps?.size || pred.xmps?.size) && !matchesMpSets(vMp ?? 0, pred.mps, pred.xmps)) return false;
    return matchesOwnedState(share,pred) && matchesPlatform(systems,deck,pred)
      && matchesAcquisition(pred.acqYear,store,acq,ord,prec);
  });
}

// A purchased compilation can supply a work even when that work has no
// standalone store listing. Only commercial filters need a listing.
export function ownedOffers(w, versions) {
  const matches = (store,id) => versions.some(v => v[0] === store && v[10] === String(id));
  return {
    stAll:w.stAll.filter(([id]) => matches("steam",id)),
    msAll:w.msAll.filter(([store,id]) => matches(store,id)),
  };
}

export function msSysListFromMask(smask) {
  const out = [];
  for (const [sName, bit] of Object.entries(MS_SYS_BITS)) {
    if (smask & bit) out.push(sName);
  }
  return out;
}

/**
 * Evaluate existential + universal Release predicates across ALL Steam & Multi-Store offers of Work w in `reg`.
 * Enforces strict single-offer joint satisfaction: `(store, prod, avail, deal, own, system)` MUST hold on THE SAME concrete offer!
 */
export function matchWorkReleases(w, f, reg = activeRegion, offers = w) {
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
      return { ok: false };
    }
  }

  // 2. Universal Negative System Vetoes
  if (xsystems.size > 0) {
    for (const xsys of xsystems) {
      if (xsys === "__deck" && (w.deck === "verified" || w.deck === "playable")) {
        return { ok: false };
      }
      if (xsys !== "__deck" && w.plats.includes(xsys)) {
        return { ok: false };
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
  if (!checkWorkOwnExclusions()) return { ok: false };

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
    if (!anyOwnBranchOk) return { ok: false };
    matchedOwnVers = reqUnowned ? [] : ownMatchedUnion;
  } else if (scopeOwnToStores || mps.size || xmps.size) {
    matchedOwnVers = matchingVersions(w, { stores: scopedOwnFilterSet, systems, mps, xmps });
  }

  // 4. Evaluate Concrete Offer Predicates Jointly on EACH Individual Offer (`w.stAll`, `w.msAll`)
  const needSteamAltPred = avails.has("steam_unavail_alt") || xavails.has("steam_unavail_alt");
  const isSteamUnavailHere = needSteamAltPred ? isSteamUnavailableInReg(w, reg, f.batch) : false;
  if (isSteamUnavailHere === null && (xavails.has("steam_unavail_alt") || avails.size === 1)) return {ok:null};
  const workIsAltPlayable = isSteamUnavailHere && hasNonSteamPlayableAlt(w, reg, f.batch);
  if (xavails.has("steam_unavail_alt") && workIsAltPlayable) {
    return { ok: false };
  }
  const onlyAltAvail = avails.size === 1 && avails.has("steam_unavail_alt");
  if (onlyAltAvail && !workIsAltPlayable) {
    return { ok: false };
  }
  const effXAvails = xavails.has("steam_unavail_alt") ? new Set([...xavails].filter(a => a !== "steam_unavail_alt")) : xavails;

  const hasOfferPreds = Boolean(
    stores.size || prods.size || xprods.size || avails.size || effXAvails.size || deals.size || xdeals.size || systems.size || mps.size || xmps.size
  );
  if (!hasOfferPreds) {
    const filterByOwner = owns.size && !owns.has("unowned");
    return { ok:true, vers:matchedOwnVers, offers:filterByOwner ? ownedOffers(w,matchedOwnVers) : offers };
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

  const prices = {avails, xavails:effXAvails, deals, xdeals};
  let unresolved = false;
  const checkWorkOfferAvailAndDeal = (inf, isAltOffer, allowRef) => {
    const hit = priceMatch(inf,prices,allowRef,isAltOffer);
    if (hit === null) unresolved = true;
    return hit === true;
  };

  // Universal negation (`¬∃ = ∀¬`) for positive-capability exclusions (`xavail=live|any_live|upcoming`, `xdeal=*`):
  // e.g. excluding `live` on Switch in HK must veto Breath of the Wild even if a secondary JP-only bundle is absent in HK!
  const univNegAvails = [...effXAvails].filter(a => ["live", "any_live", "upcoming", "only_here", "retail_only"].includes(a));
  const vetoes = {avails:new Set(), deals:new Set(), xavails:univNegAvails, xdeals};
  let pendingVeto = false;
  const veto = (inf, allowRef) => {
    const allowed = priceMatch(inf,vetoes,allowRef);
    if (allowed === null) pendingVeto = true;
    return allowed === false;
  };
  const univNegMps = [...xmps];
  if (univNegAvails.length > 0 || xdeals.size > 0 || univNegMps.length > 0) {
    const hasOwnScope = owns.size > 0 || xowns.size > 0;
    if (!onlyAltAvail && !xstores.has("steam") && (stores.size === 0 || stores.has("steam"))) {
      for (const sOff of (offers.stAll ?? [])) {
        if (sOff[5] === 2 || sOff[5] === 4) continue;
        if (hasOwnScope && !checkSingleOfferOwn("steam", String(sOff[0]), Boolean(sOff[6]))) continue;
        const inf = getSteamRegionInfo(sOff[0], reg, sOff[1], f.batch);
        if (
          veto(inf, false)
          || univNegMps.some(xmp => matchesMpVal(sOff[7] ?? 0, xmp))
        ) {
          return { ok: false };
        }
      }
    }
    for (const mOff of (offers.msAll ?? [])) {
      const [mStore, mExt, mBaseSt, mIsOwned, , mProdCode] = mOff;
      if (mProdCode === 2 || mProdCode === 4) continue;
      if (xstores.has(mStore) || (stores.size > 0 && !stores.has(mStore))) continue;
      if (hasOwnScope && !checkSingleOfferOwn(mStore, String(mExt), Boolean(mIsOwned))) continue;
      const inf = getMultiStoreOfferInfo(mStore, mExt, reg, mBaseSt, f.batch);
      const allowRef = allowSwitchRefDeal && mStore === "nintendo_eshop";
      if (
        veto(inf, allowRef)
        || univNegMps.some(xmp => matchesMpVal(mOff[7] ?? 0, xmp))
      ) {
        return { ok: false };
      }
    }
  }

  const matchedSteamOffers = [];
  if (!onlyAltAvail && !xstores.has("steam") && (stores.size === 0 || stores.has("steam"))) {
    for (const sOff of (offers.stAll ?? [])) {
      const [aid, baseSt, viaRole, , stSys, prodCode, sIsOwned] = sOff;
      const isOwnSt = Boolean(sIsOwned);
      if (!checkSingleOfferOwn("steam", String(aid), isOwnSt)) continue;
      if (!checkProdCode(prodCode ?? 0, viaRole ?? 0)) continue;
      if ((mps.size || xmps.size) && !matchesMpSets(sOff[7] ?? 0, mps, xmps)) continue;
      const inf = getSteamRegionInfo(aid, reg, baseSt, f.batch);
      if (systems.size > 0) {
        const dk = inf?.deck || w.deck;
        const sList = stSys ?? ["Windows"];
        const okS = [...systems].some(sys => sys === "__deck" ? (dk === "verified" || dk === "playable") : sList.includes(sys));
        if (!okS) continue;
      }
      if ((avails.size || effXAvails.size || deals.size || xdeals.size) && !checkWorkOfferAvailAndDeal(inf, false, false)) continue;
      matchedSteamOffers.push(sOff);
    }
  }

  const matchedMsOffers = [];
  const concreteMsStoresPresent = new Set();
  for (const mOff of (offers.msAll ?? [])) {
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
    const inf = getMultiStoreOfferInfo(mStore, mExt, reg, mBaseSt, f.batch);
    const isPlayableAltMs = isSteamUnavailHere && mProdCode !== 2 && mProdCode !== 4 && Boolean((inf && (inf.status === "live" || inf.status === "retail_only")) || isOwnMs);
    const allowRef = allowSwitchRefDeal && mStore === "nintendo_eshop";
    if (systems.size > 0) {
      const mSysList = msSysListFromMask(mSysMask);
      const okS = [...systems].some(sys => sys === "__deck" ? false : mSysList.includes(sys));
      if (!okS) continue;
    }
    if ((avails.size || effXAvails.size || deals.size || xdeals.size) && !checkWorkOfferAvailAndDeal(inf, isPlayableAltMs, allowRef)) continue;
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
  if (!anyStrictOfferPricePred && offers === w) {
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
    return { ok: unresolved ? null : false };
  }
  if (pendingVeto) return { ok:null };

  return {
    ok: true,
    vers: matchedOwnVers,
    offers: {stAll:matchedSteamOffers, msAll:matchedMsOffers},
  };
}
