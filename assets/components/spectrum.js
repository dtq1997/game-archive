/**
 * Editorial Multi-Dimensional Spectrum Profile & Optional 6-Axis Honor Hexagon
 * for `#work` detail pages.
 *
 * Design principles:
 *   1. Four neutral descriptive axes (`制作体制`, `游玩时长`, `传播范围`, `社交形态`)
 *      are rendered as parallel 4-step coordinate bars (NOT a radar polygon, avoiding
 *      misleading area/axis-order artifacts on neutral descriptive spectra).
 *   2. Missing axes show a muted "资料不足" state; the whole spectrum block is
 *      omitted cleanly when fewer than 2 axes have verified data.
 *   3. A true 6-axis polygon radar (`多维荣誉六边形`) is rendered ONLY inside the
 *      Honors section when a work holds awards or nominations across >= 3 of the 6
 *      positively aligned award domains (综合大奖、玩法设计、剧本角色、美术动画、音乐演出、技术工程).
 */

import { MP_BITS, REACH_KEY_BY_TIER, REACH_LABEL_BY_TIER, SCALE_KEY_BY_TIER, SCALE_LABEL_BY_TIER } from "../core/fields.js";
import { esc } from "../core/format.js";
import { path } from "../core/router.js";

const SCALE_STOPS = ["个人", "独立团队", "中型制作", "大型厂商"];
const DUR_STOPS = ["5 小时内", "5–15 小时", "15–40 小时", "40 小时以上"];
const REACH_STOPS = ["小众", "小有名气", "知名", "广为人知"];
const SOCIAL_STOPS = ["仅单人", "单人兼多人", "多人为主", "必须多人"];

function resolveDurationAxis(w) {
  if (!w || !w.ptMode) return { pos: 0, label: "资料不足", href: "" };
  if (w.ptMode === 5) {
    return { pos: 0, special: "无固定时长", label: "无固定时长", href: path("works", { dur: "open" }) };
  }
  if ((w.ptMode === 1 || w.ptMode === 2 || w.ptMode === 3) && w.ptMain > 0) {
    const h = w.ptMain;
    const hrs = h >= 10 ? `${Math.round(h)} 小时` : `${h.toFixed(1).replace(/\.0$/, "")} 小时`;
    if (h < 5) return { pos: 1, label: `短篇 · 约 ${hrs}`, href: path("works", { dur: "short" }) };
    if (h < 15) return { pos: 2, label: `中短篇 · 约 ${hrs}`, href: path("works", { dur: "medium" }) };
    if (h < 40) return { pos: 3, label: `中长篇 · 约 ${hrs}`, href: path("works", { dur: "long" }) };
    return { pos: 4, label: `长篇 · 约 ${hrs}`, href: path("works", { dur: "xlong" }) };
  }
  if (w.ptMode === 4 && w.ptBucket > 0) {
    if (w.ptBucket === 1) return { pos: 1, label: "短篇 · 5 小时内", href: path("works", { dur: "short" }) };
    if (w.ptBucket === 2) return { pos: 2, label: "偏短 · 约 2–10 小时", href: "" };
    if (w.ptBucket === 3) return { pos: 3, label: "中等 · 约 10–30 小时", href: "" };
    if (w.ptBucket === 4) return { pos: 4, label: "偏长 · 约 30–50 小时", href: "" };
    if (w.ptBucket === 5) return { pos: 4, label: "长篇 · 40 小时以上", href: path("works", { dur: "xlong" }) };
  }
  return { pos: 0, label: "资料不足", href: "" };
}

function resolveSocialAxis(w) {
  const m = (w?.mpPacked || 0) & 0xfff;
  if (!m) return { pos: 0, label: "资料不足", href: "" };
  const hasSingle = Boolean(m & MP_BITS.SINGLE);
  const hasMandatory = Boolean(m & MP_BITS.COOP_MANDATORY);
  const hasLocal = Boolean(m & (MP_BITS.COUCH | MP_BITS.LOCAL_COOP | MP_BITS.LOCAL_VS | MP_BITS.LAN_WIRELESS));
  const hasOnline = Boolean(m & (MP_BITS.ONLINE | MP_BITS.ONLINE_COOP | MP_BITS.ONLINE_VS));
  const hasOnlineCoop = Boolean(m & MP_BITS.ONLINE_COOP);
  const hasOnlineVs = Boolean(m & MP_BITS.ONLINE_VS);
  if (hasMandatory || (!hasSingle && hasOnline)) {
    const coopOnly = hasMandatory || (hasOnlineCoop && !hasOnlineVs);
    const lbl = hasMandatory ? "必须多人合作" : (coopOnly ? "仅限联网合作" : "仅限联网多人");
    return { pos: 4, label: lbl, href: path("works", { mp: coopOnly ? "online_coop" : "online_vs" }) };
  }
  if (!hasSingle && hasLocal) {
    return { pos: 3, label: "以多人同乐为主", href: path("works", { mp: "couch" }) };
  }
  if (hasSingle && !hasLocal && !hasOnline) {
    return { pos: 1, label: "仅支持单人", href: path("works", { mp: "single_only" }) };
  }
  if (hasLocal && w.taxSet?.has("party")) {
    return { pos: 3, label: "以多人同乐为主", href: path("works", { mp: "couch" }) };
  }
  return { pos: 2, label: "单人兼多人", href: path("works", { mp: hasOnline ? (hasOnlineVs && !hasOnlineCoop ? "online_vs" : "online_coop") : "couch" }) };
}

function renderAxisRow(name, leftLbl, rightLbl, stops, axis) {
  const valid = axis.pos >= 1 && axis.pos <= 4;
  const pct = valid ? ((axis.pos - 1) / 3) * 100 : -1;
  const valHtml = axis.href
    ? `<a class="spec-val-link" href="${esc(axis.href)}">${esc(axis.label)}</a>`
    : `<span class="spec-val-muted">${esc(axis.label)}</span>`;
  const dots = stops.map((lbl, idx) => {
    const active = valid && axis.pos === idx + 1;
    const left = (idx / 3) * 100;
    return `<span class="spec-tick${active ? " is-active" : ""}" style="left:${left}%" title="${esc(lbl)}"></span>`;
  }).join("");
  const trackHtml = axis.special
    ? `<div class="spec-track is-open"><span class="spec-open-pill">${esc(axis.special)}</span></div>`
    : `<div class="spec-track${valid ? "" : " is-missing"}">
        <span class="spec-pole spec-pole-l">${esc(leftLbl)}</span>
        <div class="spec-rail" aria-hidden="true">
          <div class="spec-rail-line"></div>
          ${dots}
          ${valid ? `<span class="spec-dot" style="left:${pct}%"></span>` : ""}
        </div>
        <span class="spec-pole spec-pole-r">${esc(rightLbl)}</span>
      </div>`;
  return `<div class="spec-row${valid || axis.special ? "" : " is-missing"}">
    <div class="spec-head"><span class="spec-name">${esc(name)}</span>${valHtml}</div>
    ${trackHtml}
  </div>`;
}

export function workSpectrumProfile(w) {
  if (!w) return "";
  const sc = w.scaleTier || 0;
  const scaleAxis = sc >= 1 && sc <= 4
    ? { pos: sc, label: SCALE_LABEL_BY_TIER[sc], href: path("works", { scale: SCALE_KEY_BY_TIER[sc] }) }
    : { pos: 0, label: "暂未判定", href: "" };
  const durAxis = resolveDurationAxis(w);
  const rc = w.reachTier || 0;
  const reachAxis = rc >= 1 && rc <= 4
    ? { pos: rc, label: REACH_LABEL_BY_TIER[rc], href: path("works", { reach: REACH_KEY_BY_TIER[rc] }) }
    : { pos: 0, label: "资料不足", href: "" };
  const socialAxis = resolveSocialAxis(w);

  const validCount = [scaleAxis, durAxis, reachAxis, socialAxis].filter(a => a.pos > 0 || a.special).length;
  if (validCount < 2) return "";

  const rows = [
    renderAxisRow("制作体制", "个人", "大型厂商", SCALE_STOPS, scaleAxis),
    renderAxisRow("游玩时长", "短篇", "长篇", DUR_STOPS, durAxis),
    renderAxisRow("知名度", "小众", "广为人知", REACH_STOPS, reachAxis),
    renderAxisRow("游玩人数", "单人", "多人", SOCIAL_STOPS, socialAxis),
  ].join("");
  return `<section class="block spectrum-block" aria-label="作品概况标尺">
    <h2>作品概况</h2>
    <div class="spectrum-panel">${rows}</div>
    <p class="spectrum-note">四项标尺仅描述作品形态，不代表评价高低。知名度依据评测数量、奖项及收录情况估算。</p>
  </section>`;
}

const HEX_AXES = [
  ["goty_grand", "综合大奖"],
  ["design_innovation", "玩法设计"],
  ["narrative_character", "剧本角色"],
  ["visual_art", "美术动画"],
  ["audio_performance", "音乐配音"],
  ["tech_engineering", "技术"],
];
const WIN_RESULTS = new Set(["winner", "inductee"]);

export function honorHexagon(awardRows) {
  if (!Array.isArray(awardRows) || awardRows.length < 3) return "";
  const stats = Object.fromEntries(HEX_AXES.map(([k]) => [k, { wins: 0, noms: 0 }]));
  for (const r of awardRows) {
    if (!r || r[15]) continue; // skip revoked
    const dom = r[3];
    if (!Object.hasOwn(stats, dom)) continue;
    stats[dom].noms += 1;
    if (WIN_RESULTS.has(r[8])) stats[dom].wins += 1;
  }
  const activeAxes = HEX_AXES.filter(([k]) => stats[k].noms > 0);
  if (activeAxes.length < 3) return "";

  const maxNoms = Math.max(2, ...HEX_AXES.map(([k]) => stats[k].noms));
  const cx = 132, cy = 112, R = 74;
  const pt = (idx, ratio) => {
    const ang = (-Math.PI / 2) + (idx * Math.PI * 2) / 6;
    return [cx + Math.cos(ang) * R * ratio, cy + Math.sin(ang) * R * ratio];
  };
  const scaleVal = v => (v <= 0 ? 0.08 : 0.24 + 0.76 * (Math.log1p(v) / Math.log1p(maxNoms)));

  const gridRings = [0.33, 0.66, 1].map(f => {
    const pts = HEX_AXES.map((_, i) => pt(i, f).map(n => n.toFixed(1)).join(",")).join(" ");
    return `<polygon points="${pts}" class="hex-ring"/>`;
  }).join("");
  const spokes = HEX_AXES.map((_, i) => {
    const [x, y] = pt(i, 1);
    return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" class="hex-spoke"/>`;
  }).join("");
  const nomPts = HEX_AXES.map(([k], i) => pt(i, scaleVal(stats[k].noms)).map(n => n.toFixed(1)).join(",")).join(" ");
  const winPts = HEX_AXES.map(([k], i) => pt(i, stats[k].wins > 0 ? scaleVal(stats[k].wins) : 0.08).map(n => n.toFixed(1)).join(",")).join(" ");
  const anyWins = HEX_AXES.some(([k]) => stats[k].wins > 0);

  const dots = HEX_AXES.map(([k], i) => {
    if (!stats[k].noms) return "";
    const [nx, ny] = pt(i, scaleVal(stats[k].noms));
    const [wx, wy] = pt(i, scaleVal(stats[k].wins));
    return `<circle cx="${nx.toFixed(1)}" cy="${ny.toFixed(1)}" r="2.6" class="hex-dot-nom"/>`
      + (stats[k].wins > 0 ? `<circle cx="${wx.toFixed(1)}" cy="${wy.toFixed(1)}" r="3.2" class="hex-dot-win"/>` : "");
  }).join("");

  const labels = HEX_AXES.map(([k, lbl], i) => {
    const [lx, ly] = pt(i, 1.24);
    const anchor = i === 0 || i === 3 ? "middle" : i < 3 ? "start" : "end";
    const dy = i === 0 ? -2 : i === 3 ? 10 : 4;
    const hit = stats[k].noms > 0;
    return `<text x="${lx.toFixed(1)}" y="${(ly + dy).toFixed(1)}" text-anchor="${anchor}" class="hex-lbl${hit ? " is-hit" : ""}">${esc(lbl)}</text>`;
  }).join("");

  const summaryRows = HEX_AXES.filter(([k]) => stats[k].noms > 0).map(([k, lbl]) => {
    const { wins, noms } = stats[k];
    const cnt = wins ? `入围 ${noms} 次 · 获奖 ${wins} 次` : `入围 ${noms} 次`;
    return `<div class="hex-stat-item"><span>${esc(lbl)}</span><strong>${cnt}</strong></div>`;
  }).join("");

  return `<div class="honor-hex-wrap" aria-label="获奖领域分布">
    <svg class="honor-hex-svg" viewBox="0 0 264 224" width="264" height="224" role="img" aria-label="各奖项领域的入围及获奖分布图">
      ${gridRings}${spokes}
      <polygon points="${nomPts}" class="hex-poly-nom"/>
      ${anyWins ? `<polygon points="${winPts}" class="hex-poly-win"/>` : ""}
      ${dots}${labels}
    </svg>
    <div class="honor-hex-meta">
      <div class="honor-hex-title">获奖领域分布 <small>涉及 6 个领域中的 ${activeAxes.length} 个</small></div>
      <div class="honor-hex-legend">
        <span><i class="hex-sw-win"></i>获奖</span>
        <span><i class="hex-sw-nom"></i>入围（含获奖）</span>
      </div>
      <div class="honor-hex-stats">${summaryRows}</div>
      <p class="honor-hex-note">各轴长度按本作自身记录相对绘制，不宜用于比较不同作品。</p>
    </div>
  </div>`;
}
