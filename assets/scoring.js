/**
 * Common-Sense Hierarchical Empirical Bayes Latent Quality Scoring Module (v3)
 *
 * Core invariants:
 *   1. More information increases posterior precision (shrinks variance), NEVER inflates score.
 *   2. Missing channels have tau_k = 0 (strictly neutral, zero penalty).
 *   3. Heterogeneous channels (MC, OC, Steam %, VNDB, decorrelated honors/canon) are mapped
 *      monotonically via conditional-expectation calibration onto a Metacritic-anchored latent
 *      scale, with footprint-corroborated critic precision and mass-audience sustainment scaling.
 *   4. Pure quadratic prior + strictly convex two-slope Huber M-estimation solves one unified
 *      equation for ALL m >= 1, guaranteeing uniqueness, C^0 continuity, strict monotonicity
 *      (zero flat plateaus) in every observation, non-punitive one-sided honor anchoring, and
 *      point-scale conservative LCB (rankScore = theta - kappa * sigma).
 */

export const DEFAULT_SCORING_CONFIG = {
  v: 3,
  currentYear: 2026,
  addonTauFactor: 0.55,
  prior: {
    mu0: 75.6,
    tau0: 0.75,
    kappa: 2.85,
    huberDelta: 8.0,
    huberBeta: 0.22,
    priorDelta: 100.0,
    priorBeta: 1.0,
    maxReachBonus: 0.95,
  },
  knots: {
    theta:      [55.0, 63.0, 69.0, 75.0, 80.0, 82.0, 85.0, 87.0, 89.0, 91.0, 93.0, 96.0, 98.0],
    mc:         [55.0, 63.0, 69.0, 75.0, 80.0, 82.0, 85.0, 87.0, 89.0, 91.0, 93.0, 96.0, 98.0],
    oc:         [52.0, 60.0, 67.0, 73.0, 78.0, 80.5, 83.5, 85.5, 88.0, 90.0, 92.0, 95.0, 97.5],
    steamX:     [55.0, 65.0, 74.0, 80.0, 85.0, 88.0, 90.5, 92.5, 94.5, 96.0, 97.2, 98.2, 99.2],
    steamTheta: [52.0, 61.0, 69.0, 75.0, 80.0, 83.5, 86.2, 88.4, 90.4, 92.2, 93.4, 94.4, 95.0],
    vndbX:      [550.0, 610.0, 665.0, 710.0, 745.0, 770.0, 795.0, 815.0, 835.0, 855.0, 875.0, 895.0, 915.0],
    vndbTheta:  [55.0,  62.0,  68.0,  74.0,  78.5,  81.5,  84.5,  86.8,  88.8,  90.8,  92.5,  94.0,  95.0],
  },
  critic: {
    tauMcOnly: 1.75,
    tauOcOnly: 1.45,
    tauMcPaired: 1.40,
    tauOcPaired: 0.60,
    ocPre2013DropWithMc: true,
    ocPre2015AgeFactor: 0.45,
    audScale: 3500.0,
    honInstWeight: 1.15,
    covBothBase: 0.36,
    covBothSlope: 0.34,
    covMcBase: 0.32,
    covMcSlope: 0.36,
    covOcBase: 0.14,
    covOcSlope: 0.35,
  },
  steam: {
    minCount: 10,
    priorRate: 0.855,
    priorStrength: 2200.0,
    nScale: 14000.0,
    sigmaSysSq: 0.38,
    sigmaSampSq: 1.55,
    portLagFactor: 0.30,
    reachMinPct: 88.0,
    reachSpanPct: 8.0,
    reachBaseCount: 25000.0,
    reachScaleCount: 40000.0,
    reachSlope: 0.78,
    reachMaxBonus: 0.0,
  },
  vndb: {
    minVotes: 5,
    priorRating: 715.0,
    priorStrength: 350.0,
    nScale: 800.0,
    sigmaSysSq: 0.68,
    sigmaSampSq: 1.50,
    defaultMainstreamVotes: 40,
    defaultSpecialistVotes: 6,
  },
  honor: {
    sigmaSysSq: 0.34,
    sigmaSampSq: 0.48,
    breadthSlope: 0.72,
    maxY: 97.6,
    belowRatingSlope: 0.05,
    tierY: {
      induct: 95.6,
      gotyWin: 94.4,
      craftMultiWin: 91.2,
      gotyNom: 89.6,
      craftWin: 88.6,
      rankTop3: 90.5,
      rankTop10: 88.0,
      rankTop25: 84.5,
      rankOther: 78.5,
      craftNom: 85.5,
      canonBit0: 95.5,
      canonBit1: 93.8,
      canonBit2: 92.4,
      canonBit3: 90.2,
      canonBit4: 89.2,
      canonBit5: 85.5,
    },
  },
};

const DEDICATED_STUDY_IDS = new Set([
  "book-250-indie",
  "gdc-talk",
  "gmtk",
  "noclip",
  "ars-war-stories",
  "ahoy",
  "action-button",
  "matthewmatosis",
  "joseph-anderson",
  "noah-caldwell-gervais",
]);

let ACTIVE_CFG = DEFAULT_SCORING_CONFIG;
let MAIN_VN_VOTES = null;
let SPEC_VN_VOTES = null;
let PORT_LAG_SET = new Set();
let NON_GAME_SET = new Set();
let ADDON_SET = new Set();
let HONOR_SIG_MAP = null;
let BOOT_SCORE_MAP = null;
let HAS_FULL_SCORING_CFG = false;
let SCORING_EPOCH = 1;
const EMPTY_TERMS = Object.freeze([]);
let ZERO_OBS_CACHE = null;

function getZeroObsScore(cfg) {
  if (ZERO_OBS_CACHE && ZERO_OBS_CACHE.epoch === SCORING_EPOCH && ZERO_OBS_CACHE._cfg === cfg) {
    return ZERO_OBS_CACHE;
  }
  const sigma0 = 1.0 / Math.sqrt(cfg.prior.tau0);
  const obj = {
    epoch: SCORING_EPOCH,
    _cfg: cfg,
    theta: cfg.prior.mu0,
    sigma: sigma0,
    rankScore: -1,
    ratingTheta: cfg.prior.mu0,
    ratingSigma: sigma0,
    ratingScore: -1,
    obsCount: 0,
    ratingObsCount: 0,
    nonSteamRatingTerms: EMPTY_TERMS,
    nonSteamObsCount: 0,
  };
  if (cfg === ACTIVE_CFG) ZERO_OBS_CACHE = obj;
  return obj;
}

export function seedBootScores(bootScoresMap, bootPortLag = null) {
  BOOT_SCORE_MAP = bootScoresMap && typeof bootScoresMap === "object" ? bootScoresMap : null;
  if (Array.isArray(bootPortLag)) {
    PORT_LAG_SET = new Set(bootPortLag);
  }
  SCORING_EPOCH += 1;
}

function mergeSection(base, override) {
  return override && typeof override === "object" ? { ...base, ...override } : { ...base };
}

export function isValidScoringConfig(config) {
  return Boolean(
    config
    && typeof config === "object"
    && Array.isArray(config.knots?.theta)
    && config.knots.theta.length >= 2
    && config.honor_sig
    && typeof config.honor_sig === "object"
  );
}

export function hasScoringConfig() {
  return HAS_FULL_SCORING_CFG;
}

export function initScoring(config = null, vnVotesMap = null) {
  if (isValidScoringConfig(config)) {
    HAS_FULL_SCORING_CFG = true;
    ACTIVE_CFG = {
      ...DEFAULT_SCORING_CONFIG,
      ...config,
      prior: mergeSection(DEFAULT_SCORING_CONFIG.prior, config.prior),
      knots: mergeSection(DEFAULT_SCORING_CONFIG.knots, config.knots),
      critic: mergeSection(DEFAULT_SCORING_CONFIG.critic, config.critic),
      steam: mergeSection(DEFAULT_SCORING_CONFIG.steam, config.steam),
      vndb: mergeSection(DEFAULT_SCORING_CONFIG.vndb, config.vndb),
      honor: {
        ...mergeSection(DEFAULT_SCORING_CONFIG.honor, config.honor),
        tierY: mergeSection(DEFAULT_SCORING_CONFIG.honor.tierY, config.honor?.tierY),
      },
    };
    MAIN_VN_VOTES = config.main_vn_v && typeof config.main_vn_v === "object" ? config.main_vn_v : null;
    PORT_LAG_SET = new Set(Array.isArray(config.port_lag) ? config.port_lag : []);
    NON_GAME_SET = new Set(Array.isArray(config.non_game) ? config.non_game : []);
    ADDON_SET = new Set(Array.isArray(config.addons) ? config.addons : []);
    HONOR_SIG_MAP = config.honor_sig && typeof config.honor_sig === "object" ? config.honor_sig : null;
    BOOT_SCORE_MAP = null;
  } else {
    HAS_FULL_SCORING_CFG = false;
    if (!BOOT_SCORE_MAP) {
      ACTIVE_CFG = DEFAULT_SCORING_CONFIG;
      MAIN_VN_VOTES = null;
      PORT_LAG_SET = new Set();
      NON_GAME_SET = new Set();
      ADDON_SET = new Set();
      HONOR_SIG_MAP = null;
    }
  }
  if (vnVotesMap && typeof vnVotesMap === "object") {
    SPEC_VN_VOTES = vnVotesMap;
  }
  ZERO_OBS_CACHE = null;
  SCORING_EPOCH += 1;
}

export function attachVnVotes(vnVotesMap) {
  if (vnVotesMap && typeof vnVotesMap === "object") {
    SPEC_VN_VOTES = vnVotesMap;
    SCORING_EPOCH += 1;
  }
}

export function getScoringEpoch() {
  return SCORING_EPOCH;
}

export function interpMonotone(x, xs, ys) {
  const n = xs.length;
  if (n < 2) return ys[0] ?? x;
  if (x <= xs[0]) {
    const slope = (ys[1] - ys[0]) / Math.max(1e-9, xs[1] - xs[0]);
    return Math.max(10.0, ys[0] + (x - xs[0]) * slope);
  }
  if (x >= xs[n - 1]) {
    const slope = (ys[n - 1] - ys[n - 2]) / Math.max(1e-9, xs[n - 1] - xs[n - 2]);
    return Math.min(98.5, ys[n - 1] + (x - xs[n - 1]) * slope);
  }
  for (let i = 0; i < n - 1; i++) {
    if (x >= xs[i] && x <= xs[i + 1]) {
      const t = (x - xs[i]) / Math.max(1e-9, xs[i + 1] - xs[i]);
      return ys[i] + t * (ys[i + 1] - ys[i]);
    }
  }
  return ys[n - 1];
}

function twoComponentTau(nEff, sigmaSysSq, sigmaSampSq) {
  if (!(nEff > 0)) return 0;
  return 1.0 / (sigmaSysSq + sigmaSampSq / nEff);
}

export function computeCalibratedSteamScore(spct, scnt, cfg = ACTIVE_CFG) {
  const stCfg = cfg.steam;
  if (spct == null || scnt == null || scnt < stCfg.minCount) return null;
  const pSm = (((spct / 100.0) * scnt) + (stCfg.priorRate * stCfg.priorStrength)) / (scnt + stCfg.priorStrength) * 100.0;
  let y = interpMonotone(pSm, cfg.knots.steamX, cfg.knots.steamTheta);
  const rMinPct = stCfg.reachMinPct ?? 88.0;
  const rBaseCnt = stCfg.reachBaseCount ?? 25000.0;
  const rMaxB = stCfg.reachMaxBonus ?? 0.0;
  if (rMaxB > 0 && pSm > rMinPct && scnt > rBaseCnt) {
    const reachT = Math.min(1.0, (pSm - rMinPct) / Math.max(1e-6, stCfg.reachSpanPct ?? 8.0));
    const reachB = Math.min(
      rMaxB,
      (stCfg.reachSlope ?? 0.78) * Math.log1p((scnt - rBaseCnt) / Math.max(1.0, stCfg.reachScaleCount ?? 40000.0)),
    );
    y += reachT * reachB;
  }
  const nEff = Math.log1p(scnt / stCfg.nScale);
  const tau = twoComponentTau(nEff, stCfg.sigmaSysSq, stCfg.sigmaSampSq);
  return { y, tau };
}

function buildHonorChannel(w, cfg) {
  const hCfg = cfg.honor;
  const ty = hCfg.tierY;
  const sig = HONOR_SIG_MAP?.[w.id];

  let gotyW = 0, gotyN = 0, craftW = 0, craftN = 0, induct = 0, bestRank = 0, canonBits = 0, orgCnt = 0;
  if (Array.isArray(sig)) {
    [gotyW = 0, gotyN = 0, craftW = 0, craftN = 0, induct = 0, bestRank = 0, canonBits = 0, orgCnt = 0] = sig;
  } else if (!HONOR_SIG_MAP) {
    // Graceful fallback ONLY when scoring_config.json honor_sig is not loaded
    const isPreOnly = Boolean((w.awMask & 64) || ((w.awMask & 8) && !(w.awMask & 1) && (w.wins || 0) === 0));
    if (!isPreOnly && (w.noms || 0) > 0) {
      const brk = Array.isArray(w.awBrk) ? w.awBrk : null;
      induct = brk ? (brk[1] || 0) : 0;
      const totW = w.wins || 0;
      orgCnt = Math.max(Array.isArray(w.seriesIds) ? w.seriesIds.length : 0, (w.noms || 0) > 0 ? 1 : 0);
      if (totW > 0) {
        if ((w.domCounts?.[0] || 0) > 0) gotyW = Math.min(orgCnt, w.domCounts[0]);
        craftW = Math.max(0, Math.min(orgCnt, totW) - gotyW);
      } else {
        if ((w.domCounts?.[0] || 0) > 0) gotyN = Math.min(orgCnt, w.domCounts[0]);
        craftN = Math.max(0, orgCnt - gotyN);
      }
    }
    const rSers = Array.isArray(w.resSeriesIds) ? w.resSeriesIds : [];
    if (rSers.includes("loc-game-canon")) canonBits |= 1;
    if (rSers.includes("edge-10") || rSers.includes("smithsonian-art-of-vg")) canonBits |= 2;
    if (rSers.includes("boss-fight-books") || rSers.includes("famitsu-40")) canonBits |= 4;
    if ((w.poolMask || 0) & (128 | 512)) canonBits |= 8;
    if (rSers.includes("book-1001-games") || rSers.includes("book-crpg")) canonBits |= 16;
    if (rSers.some(s => DEDICATED_STUDY_IDS.has(s))) canonBits |= 32;
  }

  const tierCandidates = [];
  if (induct > 0) tierCandidates.push([ty.induct, 1.45 * Math.min(2, induct)]);
  if (gotyW > 0) tierCandidates.push([ty.gotyWin, 1.35 * Math.log1p(gotyW)]);
  if (craftW >= 2) tierCandidates.push([ty.craftMultiWin, 1.0 * Math.log1p(craftW)]);
  else if (craftW === 1) tierCandidates.push([ty.craftWin, 0.80]);
  if (gotyN > 0) tierCandidates.push([ty.gotyNom, 0.85 * Math.log1p(gotyN)]);
  if (bestRank > 0) {
    if (bestRank <= 3) tierCandidates.push([ty.rankTop3, 0.80]);
    else if (bestRank <= 10) tierCandidates.push([ty.rankTop10, 0.60]);
    else if (bestRank <= 25) tierCandidates.push([ty.rankTop25 ?? 84.5, 0.40]);
    else tierCandidates.push([ty.rankOther, 0.30]);
  }
  if (craftN > 0) tierCandidates.push([ty.craftNom, 0.50 * Math.log1p(craftN)]);

  let canonInstCount = 0;
  if (canonBits & 1) { tierCandidates.push([ty.canonBit0, 1.35]); canonInstCount += 1.35; }
  if (canonBits & 2) { tierCandidates.push([ty.canonBit1, 1.10]); canonInstCount += 1.10; }
  if (canonBits & 4) { tierCandidates.push([ty.canonBit2, 1.00]); canonInstCount += 1.00; }
  if (canonBits & 8) { tierCandidates.push([ty.canonBit3, 0.75]); canonInstCount += 0.75; }
  if (canonBits & 16) { tierCandidates.push([ty.canonBit4, 0.75]); canonInstCount += 0.75; }
  if (canonBits & 32) { tierCandidates.push([ty.canonBit5, 0.45]); canonInstCount += 0.45; }

  if (!tierCandidates.length) return null;

  tierCandidates.sort((a, b) => b[0] - a[0]);
  const topSlice = tierCandidates.slice(0, 2);
  let yNum = 0;
  let yDen = 0;
  for (const [yv, wv] of topSlice) {
    yNum += yv * wv;
    yDen += wv;
  }
  const yBase = yDen > 0 ? (yNum / yDen) : tierCandidates[0][0];

  const awardInstEff = orgCnt > 0 ? orgCnt : 0;
  const nInst = Math.max(0.45, awardInstEff + canonInstCount);
  const yHonor = Math.min(hCfg.maxY, yBase + hCfg.breadthSlope * Math.log1p(Math.max(0, nInst - 1.0)));
  const nEff = Math.log1p(nInst);
  const tauHonor = twoComponentTau(nEff, hCfg.sigmaSysSq, hCfg.sigmaSampSq);
  return { name: "honor", y: yHonor, tau: tauHonor, nInst };
}

function solveHuberTerms(terms, obsCount, prior) {
  const mu0 = prior.mu0;
  const tau0 = prior.tau0;
  if (!terms.length) {
    return { theta: mu0, sigma: 1.0 / Math.sqrt(tau0), rankScore: -1, obsCount: 0 };
  }
  let totTau = tau0;
  for (let i = 0; i < terms.length; i++) {
    totTau += terms[i].tau;
  }
  const sigma = 1.0 / Math.sqrt(totTau);

  const delta = prior.huberDelta ?? 8.0;
  const beta = prior.huberBeta ?? 0.22;
  const pDelta = prior.priorDelta ?? 100.0;
  const pBeta = prior.priorBeta ?? 1.0;
  let lo = mu0;
  let hi = mu0;
  for (let i = 0; i < terms.length; i++) {
    const y = terms[i].y;
    if (y < lo) lo = y;
    if (y > hi) hi = y;
  }
  let x = 0.5 * (lo + hi);
  if (lo < hi) {
    for (let iter = 0; iter < 14; iter++) {
      const u0 = x - mu0;
      let f = tau0 * (u0 > pDelta ? pDelta + pBeta * (u0 - pDelta) : u0 < -pDelta ? -pDelta + pBeta * (u0 + pDelta) : u0);
      let df = tau0 * (u0 > pDelta || u0 < -pDelta ? pBeta : 1.0);
      for (let i = 0; i < terms.length; i++) {
        const t = terms[i].tau;
        const u = x - terms[i].y;
        if (u > delta) {
          f += t * (delta + beta * (u - delta));
          df += t * beta;
        } else if (u < -delta) {
          f += t * (-delta + beta * (u + delta));
          df += t * beta;
        } else {
          f += t * u;
          df += t;
        }
      }
      if (Math.abs(f) <= 1e-13) break;
      if (f < 0) lo = x;
      else hi = x;
      const nx = x - f / df;
      x = (nx > lo && nx < hi) ? nx : 0.5 * (lo + hi);
    }
  }
  const theta = x;
  const rankScore = theta - prior.kappa * sigma;
  return { theta, sigma, rankScore, obsCount };
}

export function computeWorkScore(w, overrideCfg = null) {
  if (!w) {
    return {
      theta: 0,
      sigma: 1,
      rankScore: -1,
      ratingTheta: 0,
      ratingSigma: 1,
      ratingScore: -1,
      obsCount: 0,
      ratingObsCount: 0,
      nonSteamRatingTerms: [],
      nonSteamObsCount: 0,
    };
  }
  if (!overrideCfg && w._ebScore && w._ebScore.epoch === SCORING_EPOCH) {
    return w._ebScore;
  }
  if (!overrideCfg && BOOT_SCORE_MAP) {
    const pair = BOOT_SCORE_MAP[w.id];
    if (Array.isArray(pair)) {
      let ratingTheta = pair[1] >= 0 ? pair[1] : ACTIVE_CFG.prior.mu0;
      let nonSteamObsCount = 0;
      let nonSteamRatingTerms = EMPTY_TERMS;
      if (pair.length >= 4) {
        ratingTheta = pair[2];
        nonSteamObsCount = pair[3] || 0;
        if (pair.length >= 6) {
          const curYr = ACTIVE_CFG.currentYear || 2026;
          const yr = w.year != null ? Number(w.year) : null;
          const hasRelNs = Boolean(
            w.nso?.length
            || w.ownVers?.some(v => v[0] !== "steam")
            || w.msAll?.some(m => m[2] === 1 || m[2] === 5)
          );
          const isUp = Boolean(
            w.acq?.[0] === "upcoming"
            || ((yr == null || yr > curYr) && !hasRelNs && w.st?.[1] === 3 && !(w.wins > 0))
          );
          const hasMc = !isUp && w.mc != null && w.mc >= 10 && w.mc <= 100;
          const hasOc = !isUp && w.oc != null && w.oc >= 10 && w.oc <= 100
            && !(ACTIVE_CFG.critic?.ocPre2013DropWithMc && yr != null && yr < 2013 && hasMc);
          const expNames = [];
          if (hasMc) expNames.push("mc");
          if (hasOc) expNames.push("oc");
          expNames.push("vndb");
          nonSteamRatingTerms = [];
          for (let j = 4; j + 1 < pair.length; j += 2) {
            nonSteamRatingTerms.push({ name: expNames[(j - 4) >> 1] || "boot", y: pair[j], tau: pair[j + 1] });
          }
        }
      } else if (pair[1] >= 0 || w.mc != null || w.oc != null || w.vndb != null) {
        // Reconstruct ratingTheta & nonSteamRatingTerms for 2-element boot_scores & legacy 2d1bc44 snapshots
        const hadPl = Object.prototype.hasOwnProperty.call(w, "_portLag");
        const prevPl = w._portLag;
        if (!hadPl && PORT_LAG_SET.has(w.id)) w._portLag = true;
        const fb = computeWorkScore(w, ACTIVE_CFG);
        if (!hadPl) delete w._portLag;
        else w._portLag = prevPl;
        ratingTheta = fb.ratingTheta;
        nonSteamObsCount = fb.nonSteamObsCount;
        nonSteamRatingTerms = fb.nonSteamRatingTerms;
      }
      const bOut = {
        epoch: SCORING_EPOCH,
        theta: pair[0],
        sigma: 0.5,
        rankScore: pair[0],
        ratingTheta,
        ratingSigma: 0.5,
        ratingScore: pair[1],
        obsCount: pair[0] >= 0 ? 1 : 0,
        ratingObsCount: pair[1] >= 0 ? 1 : 0,
        nonSteamRatingTerms,
        nonSteamObsCount,
      };
      w._ebScore = bOut;
      w._rk = pair[0];
      w._rt = pair[1];
      w._rkEpoch = SCORING_EPOCH;
      return bOut;
    }
  }
  const cfg = overrideCfg || ACTIVE_CFG;
  if (!overrideCfg && NON_GAME_SET.has(w.id)) {
    const zOut = getZeroObsScore(cfg);
    w._ebScore = zOut;
    w._rk = -1;
    w._rt = -1;
    w._rkEpoch = SCORING_EPOCH;
    return zOut;
  }
  // Zero-allocation fast path for mainstream works with no ratings and no honors
  if (
    w.mc == null && w.oc == null && w.spct == null && w.vndb == null
    && !(HONOR_SIG_MAP && HONOR_SIG_MAP[w.id])
    && !(w.noms > 0) && !((w.poolMask || 0) & 640)
    && !(w.resSeriesIds && w.resSeriesIds.length)
  ) {
    const zOut = getZeroObsScore(cfg);
    if (!overrideCfg) {
      w._ebScore = zOut;
      w._rk = -1;
      w._rt = -1;
      w._rkEpoch = SCORING_EPOCH;
    }
    return zOut;
  }

  const isAddon = !overrideCfg && ADDON_SET.has(w.id);
  const addonFac = isAddon ? (cfg.addonTauFactor ?? 0.55) : 1.0;

  const curYr = cfg.currentYear || 2026;
  const yr = w.year != null ? Number(w.year) : null;
  const hasReleasedNonSteam = Boolean(
    w.nso?.length
    || w.ownVers?.some(v => v[0] !== "steam")
    || w.msAll?.some(m => m[2] === 1 || m[2] === 5)
  );
  const isUpcoming = Boolean(
    w.acq?.[0] === "upcoming"
    || ((yr == null || yr > curYr) && !hasReleasedNonSteam && w.st?.[1] === 3 && !(w.wins > 0))
  );

  // Precompute Honor & VNDB effective votes first so critic precision scales smoothly with observable footprint
  const honorChan = buildHonorChannel(w, cfg);
  const honInst = honorChan ? honorChan.nInst : 0.0;

  const vnCfg = cfg.vndb;
  let effVnVotes = 0;
  let vnTerm = null;
  if (w.vndb != null && w.vndb >= 100) {
    const rawV = w.vndb_v ?? (!overrideCfg ? (MAIN_VN_VOTES?.[w.id] ?? SPEC_VN_VOTES?.[w.id]) : null) ?? null;
    const effV = rawV != null
      ? Number(rawV)
      : (w.tier === "specialist_vn" ? vnCfg.defaultSpecialistVotes : vnCfg.defaultMainstreamVotes);
    if (effV >= vnCfg.minVotes) {
      effVnVotes = effV;
      const vSm = (Number(w.vndb) * effV + vnCfg.priorRating * vnCfg.priorStrength) / (effV + vnCfg.priorStrength);
      const yVn = interpMonotone(vSm, cfg.knots.vndbX, cfg.knots.vndbTheta);
      const nEff = Math.log1p(effV / vnCfg.nScale);
      const tauVn = twoComponentTau(nEff, vnCfg.sigmaSysSq, vnCfg.sigmaSampSq) * addonFac;
      vnTerm = { name: "vndb", y: yVn, tau: tauVn };
    }
  }

  // 1. Footprint-Scaled Decorrelated Critic Family
  const crCfg = cfg.critic;
  const rchNh = Number(w.reachNh) || 0;
  const audN = Math.max(Number(w.scnt) || 0, effVnVotes * 4.0);
  const audEv = Math.max(
    Math.log1p(audN / Math.max(1.0, crCfg.audScale ?? 3500.0)),
    rchNh / 36.0,
  );
  const footEv = honInst * (crCfg.honInstWeight ?? 1.15) + audEv;
  const covBoth = Math.min(1.0, (crCfg.covBothBase ?? 0.36) + (crCfg.covBothSlope ?? 0.34) * footEv);
  const covMcOnly = Math.min(1.0, (crCfg.covMcBase ?? 0.32) + (crCfg.covMcSlope ?? 0.36) * footEv);
  const covOcOnly = Math.min(1.0, (crCfg.covOcBase ?? 0.14) + (crCfg.covOcSlope ?? 0.35) * footEv);

  const nonSteamTerms = [];
  let nonSteamObsCount = 0;
  const rawMc = !isUpcoming && w.mc != null && w.mc >= 10 && w.mc <= 100 ? Number(w.mc) : null;
  let rawOc = !isUpcoming && w.oc != null && w.oc >= 10 && w.oc <= 100 ? Number(w.oc) : null;
  if (rawOc != null && crCfg.ocPre2013DropWithMc && yr != null && yr < 2013 && rawMc != null) {
    rawOc = null;
  }
  const yMc = rawMc != null ? interpMonotone(rawMc, cfg.knots.mc, cfg.knots.theta) : null;
  const yOc = rawOc != null ? interpMonotone(rawOc, cfg.knots.oc, cfg.knots.theta) : null;
  const ocAgeFactor = (yr != null && yr < 2015) ? crCfg.ocPre2015AgeFactor : 1.0;

  if (yMc != null && yOc != null) {
    nonSteamTerms.push({ name: "mc", y: yMc, tau: crCfg.tauMcPaired * covBoth * addonFac });
    nonSteamTerms.push({ name: "oc", y: yOc, tau: crCfg.tauOcPaired * ocAgeFactor * covBoth * addonFac });
    nonSteamObsCount += 1;
  } else if (yMc != null) {
    nonSteamTerms.push({ name: "mc", y: yMc, tau: crCfg.tauMcOnly * covMcOnly * addonFac });
    nonSteamObsCount += 1;
  } else if (yOc != null) {
    nonSteamTerms.push({ name: "oc", y: yOc, tau: crCfg.tauOcOnly * ocAgeFactor * covOcOnly * addonFac });
    nonSteamObsCount += 1;
  }

  // 2. VNDB Community Rating Channel
  if (vnTerm) {
    nonSteamTerms.push(vnTerm);
    nonSteamObsCount += 1;
  }

  // 3. Steam Player Approval Channel (with late-port lag guard)
  const ratingTerms = [...nonSteamTerms];
  let ratingObsCount = nonSteamObsCount;
  const stRes = computeCalibratedSteamScore(w.spct, w.scnt, cfg);
  if (stRes) {
    const isPortLag = w._portLag === false ? false : Boolean(w._portLag || (!overrideCfg && PORT_LAG_SET.has(w.id)));
    const effTauSt = (isPortLag ? (stRes.tau * cfg.steam.portLagFactor) : stRes.tau) * addonFac;
    ratingTerms.push({ name: "steam", y: stRes.y, tau: effTauSt });
    ratingObsCount += 1;
  }

  // 4. Non-Punitive C^0-Continuous Honor & Historical Canon Channel
  const ratingFit = solveHuberTerms(ratingTerms, ratingObsCount, cfg.prior);
  let fullTerms = ratingTerms;
  let fullObsCount = ratingObsCount;
  if (honorChan) {
    const baseAnchor = ratingObsCount > 0 ? ratingFit.theta : cfg.prior.mu0;
    const belowSlope = cfg.honor.belowRatingSlope ?? 0.05;
    const yHonEff = honorChan.y >= baseAnchor
      ? honorChan.y
      : (baseAnchor + belowSlope * (honorChan.y - baseAnchor));
    fullTerms = [...ratingTerms, { name: "honor", y: yHonEff, tau: honorChan.tau * addonFac }];
    fullObsCount = ratingObsCount + 1;
  }
  const fullFit = solveHuberTerms(fullTerms, fullObsCount, cfg.prior);
  const reachBonus = (fullFit.obsCount > 0 && !isAddon && rchNh > 0)
    ? ((cfg.prior.maxReachBonus ?? 0.95) * (rchNh / 100.0))
    : 0.0;
  const finalRankScore = fullFit.obsCount > 0 ? (fullFit.rankScore + reachBonus) : -1;

  const out = {
    epoch: SCORING_EPOCH,
    theta: fullFit.theta,
    sigma: fullFit.sigma,
    rankScore: finalRankScore,
    ratingTheta: ratingFit.theta,
    ratingSigma: ratingFit.sigma,
    ratingScore: ratingFit.rankScore,
    obsCount: fullFit.obsCount,
    ratingObsCount: ratingFit.obsCount,
    nonSteamRatingTerms: nonSteamTerms,
    nonSteamObsCount,
  };
  if (!overrideCfg) {
    w._ebScore = out;
    w._rk = out.rankScore;
    w._rt = out.ratingScore;
    w._rkEpoch = SCORING_EPOCH;
  }
  return out;
}

export function computeReleaseRatingScore(r, overrideCfg = null) {
  if (!r) return -1;
  const cfg = overrideCfg || ACTIVE_CFG;
  const st = (r.spct != null && (r.scnt ?? 0) >= cfg.steam.minCount)
    ? computeCalibratedSteamScore(r.spct, r.scnt, cfg)
    : null;
  const pw = r.primaryWork || null;
  const pwScore = pw ? computeWorkScore(pw, overrideCfg) : null;
  const isMainGame = !r.kind || r.kind === "game" || r.kind === "edition_bundle";

  if (isMainGame) {
    if (pwScore) {
      if (st) {
        const isPortLag = r.store === "steam" && Boolean(pw._portLag || (!overrideCfg && PORT_LAG_SET.has(pw.id)));
        const effStTau = isPortLag ? (st.tau * cfg.steam.portLagFactor) : st.tau;
        const terms = [...pwScore.nonSteamRatingTerms, { name: "steam", y: st.y, tau: effStTau }];
        return solveHuberTerms(terms, pwScore.nonSteamObsCount + 1, cfg.prior).rankScore;
      }
      if (r.store !== "steam") {
        return pwScore.ratingScore;
      }
      return pwScore.nonSteamObsCount > 0
        ? solveHuberTerms(pwScore.nonSteamRatingTerms, pwScore.nonSteamObsCount, cfg.prior).rankScore
        : -1;
    }
    return st ? solveHuberTerms([{ name: "steam", y: st.y, tau: st.tau }], 1, cfg.prior).rankScore : -1;
  }

  // Add-ons (soundtrack, DLC, demo, bundle, other): precision-weighted own Steam reviews shrunk toward prior
  if (st) {
    const terms = [{ name: "steam", y: st.y, tau: st.tau }];
    if (pwScore && pwScore.ratingObsCount > 0) {
      terms.push({ name: "parent", y: pwScore.ratingTheta, tau: 0.35 });
    }
    return solveHuberTerms(terms, 1, cfg.prior).rankScore;
  }
  if (pwScore && pwScore.ratingObsCount > 0) {
    return solveHuberTerms([{ name: "parent", y: pwScore.ratingTheta, tau: 0.45 }], 1, cfg.prior).rankScore;
  }
  return -1;
}

export function getWorkRankScore(w) {
  if (w && w._rkEpoch === SCORING_EPOCH) return w._rk;
  return computeWorkScore(w).rankScore;
}

export function getWorkRatingScore(w) {
  if (w && w._rkEpoch === SCORING_EPOCH) return w._rt;
  return computeWorkScore(w).ratingScore;
}
