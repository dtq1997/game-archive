/**
 * Editorial Multi-Dimensional Star-Line Profile & Optional 6-Axis Honor Hexagon
 * for `#work` detail pages.
 *
 * Design principles:
 *   1. All four dimensions (`制作体制`, `游玩时长`, `知名度`, `游玩方式`) share one
 *      unified 4-stop horizontal star-line grammar: the first three illuminate a
 *      single category stop, while `游玩方式` illuminates one or more stops
 *      (connecting adjacent active modes with a fine filament).
 *   2. Missing dimensions are omitted cleanly rather than rendered as empty tracks;
 *      the whole spectrum block is hidden when fewer than 2 dimensions have data.
 *   3. A true 6-axis polygon radar (`获奖领域分布`) is rendered inside the Honors
 *      section when a work holds awards or nominations across >= 3 of the 6 domains.
 */

import { MP_BITS, REACH_KEY_BY_TIER, SCALE_KEY_BY_TIER } from "../core/fields.js";
import { esc } from "../core/format.js";
import { path } from "../core/router.js";

const SCALE_STOPS = [
  { label: "个人", title: "个人或微型团队" },
  { label: "独立团队", title: "独立团队" },
  { label: "中型制作", title: "中型制作" },
  { label: "大型厂商", title: "大型厂商主力团队" },
];
const SCALE_NOTES = { 1: "个人或微型团队", 4: "主力团队" };

const DUR_STOPS = [
  { label: "短篇", title: "5 小时内" },
  { label: "中短篇", title: "5–15 小时" },
  { label: "中长篇", title: "15–40 小时" },
  { label: "长篇", title: "40 小时以上" },
];

const REACH_STOPS = [
  { label: "小众", title: "小众" },
  { label: "小有名气", title: "小有名气" },
  { label: "知名", title: "知名" },
  { label: "广为人知", title: "广为人知" },
];

const MODE_STOPS = [
  { label: "单人", title: "单人游玩" },
  { label: "本地多人", title: "同屏 / 本地多人" },
  { label: "在线合作", title: "在线合作" },
  { label: "在线对战", title: "在线对战" },
];

function resolveDurationRow(w) {
  if (!w || !w.ptMode) return null;
  if (w.ptMode === 5) {
    return {
      name: "游玩时长",
      stops: DUR_STOPS,
      hits: [],
      open: true,
      note: "∞ 无固定时长",
      noteHref: path("works", { dur: "open" }),
    };
  }
  if ((w.ptMode === 1 || w.ptMode === 2 || w.ptMode === 3) && w.ptMain > 0) {
    const h = w.ptMain;
    const hrs = h >= 10 ? `${Math.round(h)} 小时` : `${h.toFixed(1).replace(/\.0$/, "")} 小时`;
    let idx = 3;
    let durKey = "xlong";
    if (h < 5) { idx = 0; durKey = "short"; }
    else if (h < 15) { idx = 1; durKey = "medium"; }
    else if (h < 40) { idx = 2; durKey = "long"; }
    const href = path("works", { dur: durKey });
    return {
      name: "游玩时长",
      stops: DUR_STOPS,
      hits: [{ idx, href }],
      note: `约 ${hrs}`,
      noteHref: href,
    };
  }
  if (w.ptMode === 4 && w.ptBucket > 0) {
    const map = {
      1: { idx: 0, note: "5 小时内", href: path("works", { dur: "short" }) },
      2: { idx: 1, note: "约 2–10 小时", href: "" },
      3: { idx: 2, note: "约 10–30 小时", href: "" },
      4: { idx: 3, note: "约 30–50 小时", href: "" },
      5: { idx: 3, note: "40 小时以上", href: path("works", { dur: "xlong" }) },
    };
    const item = map[w.ptBucket];
    if (!item) return null;
    return {
      name: "游玩时长",
      stops: DUR_STOPS,
      hits: [{ idx: item.idx, href: item.href }],
      note: item.note,
      noteHref: item.href,
    };
  }
  return null;
}

function resolvePlayModeRow(w) {
  const packed = w?.mpPacked || 0;
  const m = packed & 0xfff;
  if (!m) return null;

  const cMax = (packed >> 12) & 0xf;
  const hasSingle = Boolean(m & MP_BITS.SINGLE);
  const hasCouch = Boolean(m & MP_BITS.COUCH);
  const hasLocalCoop = Boolean(m & MP_BITS.LOCAL_COOP);
  const hasLocalVs = Boolean(m & MP_BITS.LOCAL_VS);
  const hasLan = Boolean(m & MP_BITS.LAN_WIRELESS);
  const hasSplit = Boolean(m & MP_BITS.SPLITSCREEN);
  const hasOnline = Boolean(m & (MP_BITS.ONLINE | MP_BITS.ONLINE_COOP | MP_BITS.ONLINE_VS));
  const hasOnlineCoop = Boolean(m & MP_BITS.ONLINE_COOP);
  const hasOnlineVs = Boolean(m & MP_BITS.ONLINE_VS);
  const hasMandatory = Boolean(m & MP_BITS.COOP_MANDATORY);
  const hasRemote = Boolean(m & MP_BITS.REMOTE_SHARE);
  const hasCrossplay = Boolean(m & MP_BITS.CROSSPLAY);
  const hasLocal = hasCouch || hasLocalCoop || hasLocalVs || hasLan || hasSplit;
  const hasGenericOnline = hasOnline && !hasOnlineCoop && !hasOnlineVs;

  const hits = [];
  if (hasSingle) {
    hits.push({
      idx: 0,
      href: path("works", { mp: m === MP_BITS.SINGLE ? "single_only" : "single" }),
    });
  }
  if (hasLocal) {
    let localHref = "";
    if (hasCouch) localHref = path("works", { mp: cMax >= 4 ? "couch_4p" : "couch" });
    else if (hasLocalCoop) localHref = path("works", { mp: "local_coop" });
    else if (hasLocalVs) localHref = path("works", { mp: "local_vs" });
    else if (hasLan) localHref = path("works", { mp: "lan_wireless" });
    hits.push({ idx: 1, href: localHref });
  }
  if (hasOnlineCoop || (hasGenericOnline && hasMandatory)) {
    hits.push({ idx: 2, href: path("works", { mp: "online_coop" }) });
  }
  if (hasOnlineVs) {
    hits.push({ idx: 3, href: path("works", { mp: "online_vs" }) });
  }

  let note = "";
  let noteHref = "";
  if (m === MP_BITS.SINGLE) {
    note = "仅单人";
    noteHref = path("works", { mp: "single_only" });
  } else {
    const parts = [];
    if (hasCouch && cMax >= 3) parts.push(`同屏 2–${cMax} 人`);
    else if (hasCouch && cMax === 2) parts.push("同屏 2 人");
    if (hasMandatory) parts.push("必须合作");
    else if (hasOnline && !hasSingle && !hasLocal) parts.push("仅限联机");
    if (!parts.length && hasLocalCoop && hasLocalVs) parts.push("本地合作/对抗");
    else if (!parts.length && hasLan && !hasCouch && !hasLocalCoop && !hasLocalVs) parts.push("多机无线");
    if (hasGenericOnline && !hasMandatory && (hasSingle || hasLocal) && parts.length < 2) {
      parts.push("含在线联机");
    }
    if (hasRemote && parts.length < 2) parts.push("远程同乐");
    if (!parts.length && hasCrossplay) parts.push("跨平台联机");
    note = parts.slice(0, 2).join(" · ");
    if (hasRemote && parts.length === 1 && parts[0] === "远程同乐") {
      noteHref = path("works", { mp: "remote_share" });
    }
  }

  if (!hits.length) {
    if (!note) note = hasOnline ? "仅限在线联机" : "多人游玩";
    return {
      name: "游玩方式",
      cls: "spec-row-modes",
      stops: MODE_STOPS,
      hits: [],
      open: true,
      note,
      noteHref,
    };
  }

  return {
    name: "游玩方式",
    cls: "spec-row-modes",
    stops: MODE_STOPS,
    hits,
    note,
    noteHref,
  };
}

function renderStarRow(row, showNotes) {
  const hitByIdx = new Map(row.hits.map(h => [h.idx, h]));
  const spans = [];
  for (let i = 0; i < row.stops.length - 1; i++) {
    if (hitByIdx.has(i) && hitByIdx.has(i + 1)) {
      const leftPct = 12.5 + i * 25;
      spans.push(`<span class="spec-span" style="left:${leftPct}%;width:25%" aria-hidden="true"></span>`);
    }
  }
  const stopsHtml = row.stops.map((st, idx) => {
    const hit = hitByIdx.get(idx);
    const inner = `<span class="spec-node" aria-hidden="true">${hit ? '<span class="spec-halo"></span>' : ""}<span class="spec-diamond"></span></span><span class="spec-lbl">${esc(st.label)}</span>`;
    if (hit && hit.href) {
      return `<a class="spec-stop is-hit" href="${esc(hit.href)}" title="${esc(st.title || st.label)}">${inner}</a>`;
    }
    return `<span class="spec-stop${hit ? " is-hit" : ""}" title="${esc(st.title || st.label)}">${inner}</span>`;
  }).join("");

  let noteHtml = "";
  if (showNotes) {
    const cls = `spec-note${row.open ? " is-open" : ""}`;
    if (row.note && row.noteHref) {
      noteHtml = `<a class="${cls}" href="${esc(row.noteHref)}">${esc(row.note)}</a>`;
    } else {
      noteHtml = `<span class="${cls}">${esc(row.note || "")}</span>`;
    }
  }

  return `<div class="spec-row${row.cls ? ` ${row.cls}` : ""}">
    <span class="spec-name">${esc(row.name)}</span>
    <div class="spec-track">
      <span class="spec-rail${row.open ? " is-dashed" : ""}" aria-hidden="true"></span>
      ${spans.join("")}
      ${stopsHtml}
    </div>
    ${noteHtml}
  </div>`;
}

export function workSpectrumProfile(w) {
  if (!w) return "";
  const rows = [];
  const sc = w.scaleTier || 0;
  if (sc >= 1 && sc <= 4) {
    const href = path("works", { scale: SCALE_KEY_BY_TIER[sc] });
    rows.push({
      name: "制作体制",
      stops: SCALE_STOPS,
      hits: [{ idx: sc - 1, href }],
      note: SCALE_NOTES[sc] || "",
      noteHref: SCALE_NOTES[sc] ? href : "",
    });
  }
  const durRow = resolveDurationRow(w);
  if (durRow) rows.push(durRow);

  const rc = w.reachTier || 0;
  if (rc >= 1 && rc <= 4) {
    const href = path("works", { reach: REACH_KEY_BY_TIER[rc] });
    rows.push({
      name: "知名度",
      stops: REACH_STOPS,
      hits: [{ idx: rc - 1, href }],
      note: "",
    });
  }
  const modeRow = resolvePlayModeRow(w);
  if (modeRow) rows.push(modeRow);

  if (rows.length < 2) return "";

  const showNotes = rows.some(r => Boolean(r.note));
  const body = rows.map(r => renderStarRow(r, showNotes)).join("");
  return `<section class="block spectrum-block" aria-label="作品概况标尺">
    <h2>作品概况</h2>
    <div class="spectrum-panel is-count-${rows.length}${showNotes ? "" : " is-no-notes"}">${body}</div>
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
  const cx = 142, cy = 114, R = 74;
  const pt = (idx, ratio) => {
    const ang = (-Math.PI / 2) + (idx * Math.PI * 2) / 6;
    return [cx + Math.cos(ang) * R * ratio, cy + Math.sin(ang) * R * ratio];
  };
  const diamondPts = (x, y, r) =>
    `${x.toFixed(1)},${(y - r).toFixed(1)} ${(x + r).toFixed(1)},${y.toFixed(1)} ${x.toFixed(1)},${(y + r).toFixed(1)} ${(x - r).toFixed(1)},${y.toFixed(1)}`;
  const scaleVal = v => (v <= 0 ? 0.08 : 0.24 + 0.76 * (Math.log1p(v) / Math.log1p(maxNoms)));

  const gridRings = [1, 0.66, 0.33].map(f => {
    const pts = HEX_AXES.map((_, i) => pt(i, f).map(n => n.toFixed(1)).join(",")).join(" ");
    return `<polygon points="${pts}" class="hex-ring${f === 1 ? " is-outer" : ""}"/>`;
  }).join("");
  const spokes = HEX_AXES.map((_, i) => {
    const [x, y] = pt(i, 1);
    return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" class="hex-spoke"/>`;
  }).join("");
  const centerPin = `<polygon points="${diamondPts(cx, cy, 2.2)}" class="hex-center"/>`;
  const nomPts = HEX_AXES.map(([k], i) => pt(i, scaleVal(stats[k].noms)).map(n => n.toFixed(1)).join(",")).join(" ");
  const winPts = HEX_AXES.map(([k], i) => pt(i, stats[k].wins > 0 ? scaleVal(stats[k].wins) : 0.08).map(n => n.toFixed(1)).join(",")).join(" ");
  const anyWins = HEX_AXES.some(([k]) => stats[k].wins > 0);

  const dots = HEX_AXES.map(([k], i) => {
    if (!stats[k].noms) return "";
    const [nx, ny] = pt(i, scaleVal(stats[k].noms));
    const [wx, wy] = pt(i, scaleVal(stats[k].wins));
    return `<polygon points="${diamondPts(nx, ny, 3.4)}" class="hex-node-nom"/>`
      + (stats[k].wins > 0
        ? `<polygon points="${diamondPts(wx, wy, 6.6)}" class="hex-halo-win"/><polygon points="${diamondPts(wx, wy, 3.6)}" class="hex-node-win"/>`
        : "");
  }).join("");

  const labels = HEX_AXES.map(([k, lbl], i) => {
    const [lx, ly] = pt(i, 1.24);
    const anchor = i === 0 || i === 3 ? "middle" : i < 3 ? "start" : "end";
    const dy = i === 0 ? -3 : i === 3 ? 11 : 4;
    const hit = stats[k].noms > 0;
    return `<text x="${lx.toFixed(1)}" y="${(ly + dy).toFixed(1)}" text-anchor="${anchor}" class="hex-lbl${hit ? " is-hit" : ""}">${esc(lbl)}</text>`;
  }).join("");

  const summaryRows = HEX_AXES.filter(([k]) => stats[k].noms > 0).map(([k, lbl]) => {
    const { wins, noms } = stats[k];
    const cnt = wins ? `入围 ${noms} 次 · <b class="hex-win-cnt">获奖 ${wins} 次</b>` : `入围 ${noms} 次`;
    return `<div class="hex-stat-item"><span>${esc(lbl)}</span><strong>${cnt}</strong></div>`;
  }).join("");

  return `<div class="honor-hex-wrap" aria-label="获奖领域分布">
    <svg class="honor-hex-svg" viewBox="0 0 284 228" width="284" height="228" role="img" aria-label="各奖项领域的入围和获奖分布图">
      ${gridRings}${spokes}${centerPin}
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
