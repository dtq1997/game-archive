/**
 * Precision-Weighted Empirical Bayes Latent Quality Scoring Module
 *
 * Core invariants:
 *   1. More information increases posterior precision (shrinks variance), NEVER inflates score.
 *   2. Missing channels have tau_k = 0 (strictly neutral, zero penalty).
 *   3. Heterogeneous channels (MC, OC, Steam %, VNDB, decorrelated honors/canon) are mapped
 *      monotonically onto an empirically calibrated Metacritic-anchored latent scale with
 *      two-component variance: tau_{i,k} = 1 / (sigma_sys_k^2 + sigma_samp_k^2 / n_eff(n_{i,k})).
 *   4. Strictly convex two-slope (leaky) Huber M-estimation solves one unified equation for ALL m >= 1:
 *      tau0 * psi(theta - mu0; priorDelta, priorBeta) + sum_j tau_j * psi(theta - y_j; delta, beta) = 0,
 *      where psi(u; d, b) = u for |u| <= d and sign(u) * (d + b * (|u| - d)) for |u| > d,
 *      guaranteeing uniqueness, C^0 continuity, strict monotonicity (zero plateaus) in every
 *      observation, zero median-switch jumps, and bounded outlier resistance.
 */

export const DEFAULT_SCORING_CONFIG = {
  v: 2,
  currentYear: 2026,
  prior: {
    mu0: 75.6,
    tau0: 0.68,
    kappa: 0.30,
    huberDelta: 7.0,
    huberBeta: 0.08,
    priorDelta: 8.5,
    priorBeta: 0.18,
  },
  knots: {
    theta: [55.0, 63.0, 69.0, 75.0, 80.0, 82.0, 85.0, 87.0, 89.0, 91.0, 93.0, 96.0, 97.0],
    mc: [55.0, 63.0, 69.0, 75.0, 80.0, 82.0, 85.0, 87.0, 89.0, 91.0, 93.0, 96.0, 97.0],
    oc: [51.0, 60.0, 67.0, 72.0, 77.0, 80.0, 82.0, 84.0, 87.0, 88.0, 90.0, 92.0, 95.0],
    steamX: [60.29, 71.35, 79.02, 86.0, 90.88, 92.99, 94.96, 95.97, 96.95, 97.67, 97.96, 98.61, 98.95],
    steamTheta: [55.0, 63.0, 69.0, 75.0, 80.0, 82.0, 85.0, 87.0, 89.0, 91.0, 93.0, 96.0, 97.0],
    vndbX: [547.2, 605.25, 662.98, 706.88, 734.44, 756.98, 775.5, 793.19, 812.55, 833.82, 858.69, 877.75, 901.31],
    vndbTheta: [55.0, 63.0, 69.0, 75.0, 80.0, 82.0, 85.0, 87.0, 89.0, 91.0, 93.0, 96.0, 97.0],
  },
  critic: {
    tauMcOnly: 2.45,
    tauOcOnly: 2.05,
    tauMcPaired: 1.95,
    tauOcPaired: 0.85,
    ocPre2013DropWithMc: true,
    ocPre2015AgeFactor: 0.45,
  },
  steam: {
    minCount: 10,
    priorRate: 0.87,
    priorStrength: 18.0,
    nScale: 25.0,
    sigmaSysSq: 0.48,
    sigmaSampSq: 1.35,
    portLagFactor: 0.25,
  },
  vndb: {
    minVotes: 5,
    priorRating: 714.0,
    priorStrength: 14.0,
    nScale: 20.0,
    sigmaSysSq: 0.45,
    sigmaSampSq: 1.30,
    defaultMainstreamVotes: 40,
    defaultSpecialistVotes: 6,
  },
  honor: {
    sigmaSysSq: 0.48,
    sigmaSampSq: 0.35,
    breadthSlope: 0.55,
    maxY: 96.5,
    tierY: {
      induct: 94.2,
      gotyWin: 93.2,
      craftMultiWin: 90.6,
      gotyNom: 88.8,
      craftWin: 88.6,
      rankTop3: 90.8,
      rankTop10: 88.2,
      rankTop25: 84.8,
      rankOther: 78.5,
      craftNom: 85.5,
      canonBit0: 94.5,
      canonBit1: 93.0,
      canonBit2: 91.2,
      canonBit3: 89.5,
      canonBit4: 87.5,
      canonBit5: 86.5,
    },
  },
};

let ACTIVE_CFG = DEFAULT_SCORING_CONFIG;
let MAIN_VN_VOTES = null;
let SPEC_VN_VOTES = null;
let PORT_LAG_SET = new Set();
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
    HONOR_SIG_MAP = config.honor_sig && typeof config.honor_sig === "object" ? config.honor_sig : null;
    BOOT_SCORE_MAP = null;
  } else {
    HAS_FULL_SCORING_CFG = false;
    if (!BOOT_SCORE_MAP) {
      ACTIVE_CFG = DEFAULT_SCORING_CONFIG;
      MAIN_VN_VOTES = null;
      PORT_LAG_SET = new Set();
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
  const y = interpMonotone(pSm, cfg.knots.steamX, cfg.knots.steamTheta);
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
    if (rSers.includes("book-1001-games")) canonBits |= 16;
    if (w.thinky || rSers.includes("book-250-indie") || rSers.includes("gdc-talk") || rSers.includes("gmtk")) canonBits |= 32;
  }

  const tierCandidates = [];
  if (induct > 0) tierCandidates.push([ty.induct, 1.35 * Math.min(2, induct)]);
  if (gotyW > 0) tierCandidates.push([ty.gotyWin, 1.25 * Math.log1p(gotyW)]);
  if (craftW >= 2) tierCandidates.push([ty.craftMultiWin, 1.0 * Math.log1p(craftW)]);
  else if (craftW === 1) tierCandidates.push([ty.craftWin, 0.85]);
  if (gotyN > 0) tierCandidates.push([ty.gotyNom, 0.80 * Math.log1p(gotyN)]);
  if (bestRank > 0) {
    if (bestRank <= 3) tierCandidates.push([ty.rankTop3, 0.85]);
    else if (bestRank <= 10) tierCandidates.push([ty.rankTop10, 0.65]);
    else if (bestRank <= 25) tierCandidates.push([ty.rankTop25 ?? 84.8, 0.45]);
    else tierCandidates.push([ty.rankOther, 0.35]);
  }
  if (craftN > 0) tierCandidates.push([ty.craftNom, 0.55 * Math.log1p(craftN)]);

  let canonInstCount = 0;
  if (canonBits & 1) { tierCandidates.push([ty.canonBit0, 1.20]); canonInstCount += 1.2; }
  if (canonBits & 2) { tierCandidates.push([ty.canonBit1, 0.95]); canonInstCount += 0.95; }
  if (canonBits & 4) { tierCandidates.push([ty.canonBit2, 0.85]); canonInstCount += 0.85; }
  if (canonBits & 8) { tierCandidates.push([ty.canonBit3, 0.70]); canonInstCount += 0.70; }
  if (canonBits & 16) { tierCandidates.push([ty.canonBit4, 0.55]); canonInstCount += 0.55; }
  if (canonBits & 32) { tierCandidates.push([ty.canonBit5, 0.45]); canonInstCount += 0.45; }

  if (!tierCandidates.length) return null;

  tierCandidates.sort((a, b) => b[0] - a[0]);
  // Anchor on top-2 distinct recognition tiers so minor mentions never pull down a GOTY/Hall-of-Fame classic
  const topSlice = tierCandidates.slice(0, 2);
  let yNum = 0;
  let yDen = 0;
  for (const [yv, wv] of topSlice) {
    yNum += yv * wv;
    yDen += wv;
  }
  const yBase = yDen > 0 ? (yNum / yDen) : tierCandidates[0][0];

  // Decorrelated effective institution count (awards capped by distinct organizations + canon entries)
  const awardInstEff = orgCnt > 0 ? orgCnt : 0;
  const nInst = Math.max(0.45, awardInstEff + canonInstCount);
  const yHonor = Math.min(hCfg.maxY, yBase + hCfg.breadthSlope * Math.log1p(Math.max(0, nInst - 1.0)));
  const nEff = Math.log1p(nInst);
  const tauHonor = twoComponentTau(nEff, hCfg.sigmaSysSq, hCfg.sigmaSampSq);
  return { name: "honor", y: yHonor, tau: tauHonor };
}

function psiLeaky(u, delta, beta) {
  if (u > delta) return delta + beta * (u - delta);
  if (u < -delta) return -delta + beta * (u + delta);
  return u;
}

/**
 * Solve the unified strictly convex two-slope (leaky) Huber M-estimation equation for ALL m >= 1:
 *   F(theta) = tau0 * psiLeaky(theta - mu0, priorDelta, priorBeta)
 *            + sum_j tau_j * psiLeaky(theta - y_j, delta, beta) = 0.
 * Since F is strictly increasing and continuous (slope >= tau0 * priorBeta + beta * sum tau_j > 0
 * everywhere), the root is unique, globally continuous, and strictly increasing in every y_j
 * with zero flat plateaus and no single-observation branch divergence.
 * Nominal posterior SD sigma = (tau0 + sum_j tau_j)^(-1/2) depends strictly on sample sizes,
 * never on residual agreement/disagreement.
 */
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

  const delta = prior.huberDelta ?? 7.0;
  const beta = prior.huberBeta ?? 0.08;
  const pDelta = prior.priorDelta ?? 8.5;
  const pBeta = prior.priorBeta ?? 0.18;
  let lo = mu0;
  let hi = mu0;
  for (let i = 0; i < terms.length; i++) {
    const y = terms[i].y;
    if (y < lo) lo = y;
    if (y > hi) hi = y;
  }
  let x = 0.5 * (lo + hi);
  if (lo < hi) {
    for (let iter = 0; iter < 12; iter++) {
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
      const bOut = {
        epoch: SCORING_EPOCH,
        theta: pair[0],
        sigma: 0.5,
        rankScore: pair[0],
        ratingTheta: pair[1],
        ratingSigma: 0.5,
        ratingScore: pair[1],
        obsCount: pair[0] >= 0 ? 1 : 0,
        ratingObsCount: pair[1] >= 0 ? 1 : 0,
        nonSteamRatingTerms: EMPTY_TERMS,
        nonSteamObsCount: 0,
      };
      w._ebScore = bOut;
      w._rk = pair[0];
      w._rt = pair[1];
      w._rkEpoch = SCORING_EPOCH;
      return bOut;
    }
  }
  const cfg = overrideCfg || ACTIVE_CFG;
  // Zero-allocation fast path for the ~55k mainstream works with no ratings and no honors
  if (
    w.mc == null && w.oc == null && w.spct == null && w.vndb == null
    && !(HONOR_SIG_MAP && HONOR_SIG_MAP[w.id])
    && !(w.noms > 0) && !w.thinky && !((w.poolMask || 0) & 640)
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
  const nonSteamTerms = [];
  let nonSteamObsCount = 0;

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

  // 1. Decorrelated Critic Family (constant-sum correlated sub-terms; no threshold discontinuity)
  const rawMc = !isUpcoming && w.mc != null && w.mc >= 10 && w.mc <= 100 ? Number(w.mc) : null;
  let rawOc = !isUpcoming && w.oc != null && w.oc >= 10 && w.oc <= 100 ? Number(w.oc) : null;
  if (rawOc != null && cfg.critic.ocPre2013DropWithMc && yr != null && yr < 2013 && rawMc != null) {
    rawOc = null;
  }
  const yMc = rawMc != null ? interpMonotone(rawMc, cfg.knots.mc, cfg.knots.theta) : null;
  const yOc = rawOc != null ? interpMonotone(rawOc, cfg.knots.oc, cfg.knots.theta) : null;
  const ocAgeFactor = (yr != null && yr < 2015) ? cfg.critic.ocPre2015AgeFactor : 1.0;

  if (yMc != null && yOc != null) {
    nonSteamTerms.push({ name: "mc", y: yMc, tau: cfg.critic.tauMcPaired });
    nonSteamTerms.push({ name: "oc", y: yOc, tau: cfg.critic.tauOcPaired * ocAgeFactor });
    nonSteamObsCount += 1;
  } else if (yMc != null) {
    nonSteamTerms.push({ name: "mc", y: yMc, tau: cfg.critic.tauMcOnly });
    nonSteamObsCount += 1;
  } else if (yOc != null) {
    nonSteamTerms.push({ name: "oc", y: yOc, tau: cfg.critic.tauOcOnly * ocAgeFactor });
    nonSteamObsCount += 1;
  }

  // 2. VNDB Community Rating Channel
  if (w.vndb != null && w.vndb >= 100) {
    const vnCfg = cfg.vndb;
    const rawV = w.vndb_v ?? MAIN_VN_VOTES?.[w.id] ?? SPEC_VN_VOTES?.[w.id] ?? null;
    const effV = rawV != null
      ? Number(rawV)
      : (w.tier === "specialist_vn" ? vnCfg.defaultSpecialistVotes : vnCfg.defaultMainstreamVotes);
    if (effV >= vnCfg.minVotes) {
      const vSm = (Number(w.vndb) * effV + vnCfg.priorRating * vnCfg.priorStrength) / (effV + vnCfg.priorStrength);
      const yVn = interpMonotone(vSm, cfg.knots.vndbX, cfg.knots.vndbTheta);
      const nEff = Math.log1p(effV / vnCfg.nScale);
      const tauVn = twoComponentTau(nEff, vnCfg.sigmaSysSq, vnCfg.sigmaSampSq);
      nonSteamTerms.push({ name: "vndb", y: yVn, tau: tauVn });
      nonSteamObsCount += 1;
    }
  }

  // 3. Steam Player Approval Channel (with late-port lag guard)
  const ratingTerms = [...nonSteamTerms];
  let ratingObsCount = nonSteamObsCount;
  const stRes = computeCalibratedSteamScore(w.spct, w.scnt, cfg);
  if (stRes) {
    const isPortLag = w._portLag === false ? false : Boolean(w._portLag || PORT_LAG_SET.has(w.id));
    const effTauSt = isPortLag ? (stRes.tau * cfg.steam.portLagFactor) : stRes.tau;
    ratingTerms.push({ name: "steam", y: stRes.y, tau: effTauSt });
    ratingObsCount += 1;
  }

  // 4. Decorrelated Honor & Historical Canon Channel
  const honorChan = buildHonorChannel(w, cfg);

  const ratingFit = solveHuberTerms(ratingTerms, ratingObsCount, cfg.prior);
  const fullTerms = honorChan ? [...ratingTerms, honorChan] : ratingTerms;
  const fullObsCount = honorChan ? (ratingObsCount + 1) : ratingObsCount;
  const fullFit = solveHuberTerms(fullTerms, fullObsCount, cfg.prior);

  const out = {
    epoch: SCORING_EPOCH,
    theta: fullFit.theta,
    sigma: fullFit.sigma,
    rankScore: fullFit.rankScore,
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
        const isPortLag = r.store === "steam" && Boolean(pw._portLag || PORT_LAG_SET.has(pw.id));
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
      terms.push({ name: "parent", y: pwScore.ratingTheta, tau: 0.20 });
    }
    return solveHuberTerms(terms, 1, cfg.prior).rankScore;
  }
  if (pwScore && pwScore.ratingObsCount > 0) {
    return solveHuberTerms([{ name: "parent", y: pwScore.ratingTheta, tau: 0.25 }], 1, cfg.prior).rankScore;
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
