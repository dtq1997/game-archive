/**
 * Precision-Weighted Empirical Bayes Latent Quality Scoring Module
 *
 * Core invariants:
 *   1. More information increases posterior precision (shrinks variance), NEVER inflates score.
 *      theta_hat = (tau0 * mu0 + sum(tau_k * y_k)) / (tau0 + sum(tau_k))
 *   2. Missing channels have tau_k = 0 (strictly neutral, zero penalty).
 *   3. Heterogeneous channels (MC, OC, Steam %, VNDB, decorrelated honors/canon) are mapped
 *      monotonically onto a unified Metacritic-anchored latent scale with two-component variance:
 *      tau_{i,k} = 1 / (sigma_sys_k^2 + sigma_samp_k^2 / n_eff(n_{i,k}))
 *   4. Pass-2 Leave-One-Out Huber consistency damping downweights aberrant single-source outliers.
 */

export const DEFAULT_SCORING_CONFIG = {
  v: 1,
  prior: {
    mu0: 75.5,
    tau0: 1.25,
    kappa: 0.30,
    huberDelta: 7.5,
    huberMinOtherTau: 1.1,
  },
  knots: {
    theta: [52.0, 62.0, 69.0, 76.0, 82.0, 86.0, 89.0, 90.8, 93.2, 95.0, 96.8, 98.0],
    mc: [50.0, 62.0, 69.0, 76.0, 82.0, 86.0, 89.0, 90.5, 93.0, 95.0, 97.0, 99.0],
    oc: [47.0, 59.0, 67.0, 74.0, 80.0, 84.0, 86.5, 88.2, 90.5, 92.5, 95.0, 98.0],
    steamX: [50.0, 68.0, 78.0, 86.0, 91.0, 94.0, 95.5, 96.6, 97.6, 98.4, 99.0, 99.5],
    steamTheta: [50.0, 62.0, 70.0, 77.5, 83.0, 86.8, 89.2, 91.0, 92.8, 94.2, 95.4, 96.4],
    vndbX: [510.0, 583.0, 648.0, 699.0, 739.0, 774.0, 798.0, 816.0, 846.0, 864.0, 890.0, 915.0],
    vndbTheta: [52.0, 62.0, 69.0, 76.0, 81.5, 85.5, 88.2, 90.0, 92.5, 94.0, 95.6, 96.8],
  },
  critic: {
    tauMcOnly: 2.50,
    tauOcOnly: 2.15,
    tauFused: 2.85,
    mcFuseWeight: 0.60,
    ocFuseWeight: 0.40,
    fuseMaxGap: 9.0,
    tauMcSplit: 2.20,
    tauOcSplit: 1.50,
    ocPre2013DropWithMc: true,
    ocPre2015AgeFactor: 0.45,
    oc100SuspiciousFactor: 0.10,
  },
  steam: {
    minCount: 10,
    priorRate: 0.84,
    priorStrength: 15.0,
    nScale: 60.0,
    sigmaSysSq: 0.68,
    sigmaSampSq: 1.60,
    portLagFactor: 0.25,
  },
  vndb: {
    minVotes: 5,
    priorRating: 700.0,
    priorStrength: 12.0,
    nScale: 25.0,
    sigmaSysSq: 0.52,
    sigmaSampSq: 1.45,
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
      rankOther: 85.5,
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
let SCORING_EPOCH = 1;

function mergeSection(base, override) {
  return override && typeof override === "object" ? { ...base, ...override } : { ...base };
}

export function initScoring(config = null, vnVotesMap = null) {
  if (config && typeof config === "object") {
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
  } else {
    ACTIVE_CFG = DEFAULT_SCORING_CONFIG;
    MAIN_VN_VOTES = null;
    PORT_LAG_SET = new Set();
    HONOR_SIG_MAP = null;
  }
  if (vnVotesMap && typeof vnVotesMap === "object") {
    SPEC_VN_VOTES = vnVotesMap;
  }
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
    return Math.min(99.5, ys[n - 1] + (x - xs[n - 1]) * slope);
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
  } else {
    // Graceful fallback when scoring_config.json honor_sig is not loaded
    const isPreOnly = Boolean((w.awMask & 8) && !(w.awMask & 1) && (w.wins || 0) === 0);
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
    else tierCandidates.push([ty.rankOther, 0.45]);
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

function weightedMedian(chans) {
  const sorted = [...chans].sort((a, b) => a.y - b.y);
  let tot = 0;
  for (let i = 0; i < sorted.length; i++) tot += sorted[i].tau;
  const half = tot * 0.5;
  let acc = 0;
  for (let i = 0; i < sorted.length; i++) {
    acc += sorted[i].tau;
    if (acc >= half) return sorted[i].y;
  }
  return sorted[sorted.length - 1].y;
}

function fuseChannelsBayesian(chans, prior) {
  if (!chans.length) {
    return { theta: prior.mu0, sigma: 1.0 / Math.sqrt(prior.tau0), rankScore: -1, obsCount: 0 };
  }
  const mu0 = prior.mu0;
  const tau0 = prior.tau0;
  let totObsTau = 0;
  for (let i = 0; i < chans.length; i++) {
    totObsTau += chans[i].tau;
  }

  let finalNum = mu0 * tau0;
  let finalDen = tau0;
  if (chans.length >= 2) {
    const delta = prior.huberDelta;
    const minOther = prior.huberMinOtherTau;
    const robustCenter = weightedMedian(chans);
    for (let i = 0; i < chans.length; i++) {
      const c = chans[i];
      const otherObsTau = totObsTau - c.tau;
      let effTau = c.tau;
      if (otherObsTau >= minOther) {
        const resid = Math.abs(c.y - robustCenter);
        if (resid > delta) {
          const ratio = delta / resid;
          effTau = c.tau * ratio * ratio;
        }
      }
      finalNum += c.y * effTau;
      finalDen += effTau;
    }
  } else {
    finalNum += chans[0].y * chans[0].tau;
    finalDen += chans[0].tau;
  }

  const theta = finalNum / finalDen;
  const sigma = 1.0 / Math.sqrt(finalDen);
  const rankScore = theta - prior.kappa * sigma;
  return { theta, sigma, rankScore, obsCount: chans.length };
}

export function computeWorkScore(w, overrideCfg = null) {
  if (!w) return { theta: 0, sigma: 1, rankScore: -1, ratingTheta: 0, ratingSigma: 1, ratingScore: -1, obsCount: 0 };
  if (!overrideCfg && w._ebScore && w._ebScore.epoch === SCORING_EPOCH) {
    return w._ebScore;
  }
  const cfg = overrideCfg || ACTIVE_CFG;
  const ratingChans = [];

  const isUpcoming = Boolean(w.acq?.[0] === "upcoming" || (w.st?.[1] === 3 && !(w.wins > 0)));
  const yr = w.year != null ? Number(w.year) : null;

  // 1. Decorrelated Critic Channel (MC & OC fused unless > fuseMaxGap apart)
  const rawMc = !isUpcoming && w.mc != null && w.mc >= 10 && w.mc <= 100 ? Number(w.mc) : null;
  let rawOc = !isUpcoming && w.oc != null && w.oc >= 10 && w.oc <= 100 ? Number(w.oc) : null;
  if (rawOc != null && cfg.critic.ocPre2013DropWithMc && yr != null && yr < 2013 && rawMc != null) {
    rawOc = null;
  }
  const yMc = rawMc != null ? interpMonotone(rawMc, cfg.knots.mc, cfg.knots.theta) : null;
  const yOc = rawOc != null ? interpMonotone(rawOc, cfg.knots.oc, cfg.knots.theta) : null;
  let ocFactor = (yr != null && yr < 2015) ? cfg.critic.ocPre2015AgeFactor : 1.0;
  if (rawOc === 100 && (rawMc == null || rawMc < 90)) {
    ocFactor *= cfg.critic.oc100SuspiciousFactor;
  }

  if (yMc != null && yOc != null) {
    if (Math.abs(yMc - yOc) <= cfg.critic.fuseMaxGap) {
      const wm = cfg.critic.mcFuseWeight;
      const wo = cfg.critic.ocFuseWeight * ocFactor;
      const yCrit = (wm * yMc + wo * yOc) / (wm + wo);
      const tauCrit = cfg.critic.tauMcOnly + (cfg.critic.tauFused - cfg.critic.tauMcOnly) * ocFactor;
      ratingChans.push({ name: "critic", y: yCrit, tau: tauCrit });
    } else {
      ratingChans.push({ name: "mc", y: yMc, tau: cfg.critic.tauMcSplit });
      ratingChans.push({ name: "oc", y: yOc, tau: cfg.critic.tauOcSplit * ocFactor });
    }
  } else if (yMc != null) {
    ratingChans.push({ name: "mc", y: yMc, tau: cfg.critic.tauMcOnly });
  } else if (yOc != null) {
    ratingChans.push({ name: "oc", y: yOc, tau: cfg.critic.tauOcOnly * ocFactor });
  }

  // 2. Steam Player Approval Channel (with late-port lag guard)
  const stRes = computeCalibratedSteamScore(w.spct, w.scnt, cfg);
  if (stRes) {
    const isPortLag = Boolean(w._portLag || PORT_LAG_SET.has(w.id));
    const effTauSt = isPortLag ? (stRes.tau * cfg.steam.portLagFactor) : stRes.tau;
    ratingChans.push({ name: "steam", y: stRes.y, tau: effTauSt });
  }

  // 3. VNDB Community Rating Channel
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
      ratingChans.push({ name: "vndb", y: yVn, tau: tauVn });
    }
  }

  // 4. Decorrelated Honor & Historical Canon Channel
  const honorChan = buildHonorChannel(w, cfg);

  const ratingFit = fuseChannelsBayesian(ratingChans, cfg.prior);
  const fullChans = honorChan ? [...ratingChans, honorChan] : ratingChans;
  const fullFit = fuseChannelsBayesian(fullChans, cfg.prior);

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
  };
  if (!overrideCfg) {
    w._ebScore = out;
  }
  return out;
}

export function getWorkRankScore(w) {
  return computeWorkScore(w).rankScore;
}

export function getWorkRatingScore(w) {
  return computeWorkScore(w).ratingScore;
}
