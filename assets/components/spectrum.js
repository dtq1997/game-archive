/**
 * Editorial Multi-Dimensional Spectrum Profile & Optional 6-Axis Honor Hexagon
 * for `#work` detail pages.
 *
 * Design principles:
 *   1. Three naturally ordered axes (`制作体制`, `游玩时长`, `知名度`) are rendered
 *      as parallel 4-step coordinate bars; `游玩方式` is rendered as clickable
 *      discrete mode tags linked to catalog filters.
 *   2. Missing dimensions are omitted cleanly rather than rendered as empty tracks;
 *      the whole spectrum block is hidden when fewer than 2 dimensions have data.
 *   3. A true 6-axis polygon radar (`获奖领域分布`) is rendered inside the Honors
 *      section when a work holds awards or nominations across >= 3 of the 6 domains.
 */

import { MP_BITS, REACH_KEY_BY_TIER, REACH_LABEL_BY_TIER, SCALE_KEY_BY_TIER, SCALE_LABEL_BY_TIER } from "../core/fields.js";
import { esc } from "../core/format.js";
import { path } from "../core/router.js";

const SCALE_STOPS = ["个人", "独立团队", "中型制作", "大型厂商"];
const DUR_STOPS = ["5 小时内", "5–15 小时", "15–40 小时", "40 小时以上"];
const REACH_STOPS = ["小众", "小有名气", "知名", "广为人知"];

function resolveDurationAxis(w) {
  if (!w || !w.ptMode) return null;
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
  return null;
}

function resolvePlayModeChips(w) {
  const packed = w?.mpPacked || 0;
  const m = packed & 0xfff;
  if (!m) return [];
  if (m === MP_BITS.SINGLE) {
    return [{ label: "仅单人", href: path("works", { mp: "single_only" }) }];
  }
  const cMax = (packed >> 12) & 0xf;
  const hasSingle = Boolean(m & MP_BITS.SINGLE);
  const hasCouch = Boolean(m & MP_BITS.COUCH);
  const hasLocalCoop = Boolean(m & MP_BITS.LOCAL_COOP);
  const hasLocalVs = Boolean(m & MP_BITS.LOCAL_VS);
  const hasLan = Boolean(m & MP_BITS.LAN_WIRELESS);
  const hasOnline = Boolean(m & (MP_BITS.ONLINE | MP_BITS.ONLINE_COOP | MP_BITS.ONLINE_VS));
  const hasOnlineCoop = Boolean(m & MP_BITS.ONLINE_COOP);
  const hasOnlineVs = Boolean(m & MP_BITS.ONLINE_VS);
  const hasMandatory = Boolean(m & MP_BITS.COOP_MANDATORY);
  const hasRemote = Boolean(m & MP_BITS.REMOTE_SHARE);
  const hasLocal = hasCouch || hasLocalCoop || hasLocalVs || hasLan;

  const chips = [];
  if (hasSingle) {
    chips.push({ label: "单人", href: path("works", { mp: "single" }) });
  } else if (hasOnline && !hasLocal) {
    chips.push({ label: hasMandatory ? "必须联机合作" : "仅限联机", href: "" });
  } else if (hasMandatory) {
    chips.push({
      label: "必须合作",
      href: path("works", { mp: hasLocalCoop ? "local_coop" : (hasOnlineCoop ? "online_coop" : "couch") }),
    });
  }
  if (hasCouch) {
    const lbl = cMax >= 3 ? `同屏 2–${cMax} 人` : (cMax === 2 ? "同屏 2 人" : "同屏多人");
    chips.push({ label: lbl, href: path("works", { mp: cMax >= 4 ? "couch_4p" : "couch" }) });
  }
  if (hasLocalCoop) {
    chips.push({ label: "本地合作", href: path("works", { mp: "local_coop" }) });
  }
  if (hasLocalVs) {
    chips.push({ label: "本地对抗", href: path("works", { mp: "local_vs" }) });
  }
  if (hasLan) {
    chips.push({ label: "多机无线", href: path("works", { mp: "lan_wireless" }) });
  }
  if (hasOnlineCoop && !(hasMandatory && !hasSingle && !hasLocal)) {
    chips.push({ label: "在线合作", href: path("works", { mp: "online_coop" }) });
  }
  if (hasOnlineVs) {
    chips.push({ label: "在线对战", href: path("works", { mp: "online_vs" }) });
  }
  if (hasOnline && !hasOnlineCoop && !hasOnlineVs && (hasSingle || hasLocal)) {
    chips.push({ label: "在线多人", href: "" });
  }
  if (hasRemote && chips.length < 5) {
    chips.push({ label: "远程同乐", href: path("works", { mp: "remote_share" }) });
  }
  if (!chips.length) {
    if (m & MP_BITS.SPLITSCREEN) chips.push({ label: "分屏多人", href: "" });
    else if (m & MP_BITS.CROSSPLAY) chips.push({ label: "跨平台联机", href: "" });
  }
  return chips;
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
    : `<div class="spec-track">
        <span class="spec-pole spec-pole-l">${esc(leftLbl)}</span>
        <div class="spec-rail" aria-hidden="true">
          <div class="spec-rail-line"></div>
          ${dots}
          ${valid ? `<span class="spec-dot" style="left:${pct}%"></span>` : ""}
        </div>
        <span class="spec-pole spec-pole-r">${esc(rightLbl)}</span>
      </div>`;
  return `<div class="spec-row">
    <div class="spec-head"><span class="spec-name">${esc(name)}</span>${valHtml}</div>
    ${trackHtml}
  </div>`;
}

function renderPlayModeRow(chips) {
  const tags = chips.map(c => (c.href
    ? `<a class="spec-mode-tag" href="${esc(c.href)}">${esc(c.label)}</a>`
    : `<span class="spec-mode-tag is-static">${esc(c.label)}</span>`
  )).join("");
  return `<div class="spec-row spec-row-modes">
    <div class="spec-head"><span class="spec-name">游玩方式</span></div>
    <div class="spec-mode-list">${tags}</div>
  </div>`;
}

export function workSpectrumProfile(w) {
  if (!w) return "";
  const rows = [];
  const sc = w.scaleTier || 0;
  if (sc >= 1 && sc <= 4) {
    rows.push(renderAxisRow("制作体制", "个人", "大型厂商", SCALE_STOPS, {
      pos: sc,
      label: SCALE_LABEL_BY_TIER[sc],
      href: path("works", { scale: SCALE_KEY_BY_TIER[sc] }),
    }));
  }
  const durAxis = resolveDurationAxis(w);
  if (durAxis) {
    rows.push(renderAxisRow("游玩时长", "短篇", "长篇", DUR_STOPS, durAxis));
  }
  const rc = w.reachTier || 0;
  if (rc >= 1 && rc <= 4) {
    rows.push(renderAxisRow("知名度", "小众", "广为人知", REACH_STOPS, {
      pos: rc,
      label: REACH_LABEL_BY_TIER[rc],
      href: path("works", { reach: REACH_KEY_BY_TIER[rc] }),
    }));
  }
  const modeChips = resolvePlayModeChips(w);
  if (modeChips.length) {
    rows.push(renderPlayModeRow(modeChips));
  }

  if (rows.length < 2) return "";

  return `<section class="block spectrum-block" aria-label="作品概况标尺">
    <h2>作品概况</h2>
    <div class="spectrum-panel is-count-${rows.length}">${rows.join("")}</div>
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
    </div>
  </div>`;
}
