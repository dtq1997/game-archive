import {
  TAXONOMY, TAXON_BY_ID, TAXON_BY_NUM, FACET_BY_ID, TAXON_RELS_BY_ID, TAXON_CHILDREN,
  REL_WORK_SETS, REL_OFFER_CNTS, resolveTaxonFilterKey, matchesWorkTaxon, novels, ALL_WORKS
} from "../core/data.js";
import { esc, fmtNum, normSearch } from "../core/format.js";
import { to, change, path } from "../core/router.js";
import { select, heading, tokens, missing, tabs, back, section, icon } from "../components/ui.js";
import { workList } from "../components/work_card.js";
import { isGuest } from "../core/session.js";
import { render as catalog } from "./catalog.js";

const HIDDEN_SEARCH_TERMS = {
  "struct.roguelite_run": ["roguelike", "肉鸽", "轻度肉鸽"],
  "struct.traditional_roguelike": ["肉鸽", "传统肉鸽"],
  "action.bullet_heaven": ["割草幸存者", "肉鸽割草"],
  "visual_novel": ["galgame", "avg"],
  "action": ["act"],
  "rpg.arpg": ["diablo-like", "暗黑类"],
};

const TAX_SRC_NAMES = [
  [256, "人工整理"],
  [1, "Thinky / IFDB"],
  [2, "Wikidata 资料库"],
  [4, "VNDB 非剧透标签"],
  [8, "IGDB 游戏数据库"],
  [16, "任天堂 / GOG 官方分类"],
  [64, "历届入选记录"],
  [32, "Steam 开发者官方分类"],
  [128, "版本及多人模式信息"],
];

const REDUNDANT_MP_DEVS = new Set([
  "dev.single_player", "dev.couch_coop", "dev.couch_vs",
  "dev.lan_wireless", "dev.online_coop", "dev.online_vs", "dev.coop_mandatory",
]);

function formatSourcesTip(mask) {
  if (!mask) return "";
  const names = [];
  for (const [bit, label] of TAX_SRC_NAMES) {
    if (mask & bit) names.push(label);
  }
  return names.length ? `收录依据：${names.join(" · ")}` : "";
}

export function workTaxonomyPanel(d, w) {
  const rawTax = Array.isArray(d?.tax) ? d.tax : [];
  const entries = [];
  for (const item of rawTax) {
    const [numId, smask = 0, isPri = 0] = item;
    const node = TAXON_BY_NUM.get(numId);
    if (!node || node.isRelOnly) continue;
    entries.push({ node, smask, isPri: Boolean(isPri) });
  }
  if (!entries.length && w?.taxSet?.size) {
    for (const tid of w.taxSet) {
      const node = TAXON_BY_ID.get(tid);
      if (node && !node.isRelOnly) entries.push({ node, smask: 0, isPri: false });
    }
  }

  const wid = w?.id || d?.id || "";
  const hasRemasterEd = Boolean(wid && REL_WORK_SETS.get("rel.remaster_edition")?.has(wid));
  const hasNextgenEd = Boolean(wid && REL_WORK_SETS.get("rel.nextgen_upgrade")?.has(wid));
  if (!entries.length && !hasRemasterEd && !hasNextgenEd) return "";

  const playEntries = entries.filter(e => e.node.facet === "gameplay");
  const playGroups = new Map();
  const playOrder = [];
  for (const e of playEntries) {
    const pid = e.node.parentId || e.node.id;
    if (!playGroups.has(pid)) {
      playGroups.set(pid, { parent: TAXON_BY_ID.get(pid) || e.node, leaves: [], selfEntry: null, hasPrimary: false });
      playOrder.push(pid);
    }
    const g = playGroups.get(pid);
    if (e.isPri) g.hasPrimary = true;
    if (e.node.parentId) g.leaves.push(e);
    else g.selfEntry = e;
  }
  playOrder.sort((a, b) => Number(playGroups.get(b).hasPrimary) - Number(playGroups.get(a).hasPrimary));
  const filteredPlayOrder = playOrder.length > 1
    ? playOrder.filter(pid => {
        const g = playGroups.get(pid);
        return !(!g.leaves.length && !g.hasPrimary && (pid === "adventure" || pid === "action"));
      })
    : playOrder;
  const effPlayOrder = filteredPlayOrder.length ? filteredPlayOrder : playOrder;

  const renderPlayBranch = (pid, isSec) => {
    const g = playGroups.get(pid);
    const tierNote = isSec ? "兼有玩法要素" : "核心玩法类型";
    if (!g.leaves.length) {
      const sm = g.selfEntry?.smask || 0;
      const tip = [tierNote, g.parent.summaryZh, formatSourcesTip(sm)].filter(Boolean).join("\n");
      return `<a class="tax-chip${g.hasPrimary ? " is-primary" : " is-secondary"}" href="${to("tag", g.parent.id)}" title="${esc(tip)}">${esc(g.parent.nameZh)}</a>`;
    }
    const leafLinks = g.leaves.map(le => {
      const lNote = le.isPri ? "核心玩法类型" : "兼有玩法要素";
      const tip = [lNote, le.node.summaryZh, formatSourcesTip(le.smask)].filter(Boolean).join("\n");
      return `<a class="tax-chip is-inline-leaf${le.isPri ? " is-primary" : ""}" href="${to("tag", le.node.id)}" title="${esc(tip)}">${esc(le.node.nameZh)}</a>`;
    }).join(`<span class="wtax-dot">·</span>`);
    return `<span class="wtax-play-branch${g.hasPrimary ? " has-primary" : " is-secondary"}">` +
      `<a class="wtax-parent-link" href="${to("tag", g.parent.id)}" title="${esc(g.parent.summaryZh)}">${esc(g.parent.nameZh)}</a>` +
      `<span class="wtax-sep">›</span>${leafLinks}</span>`;
  };

  let playHtml = "";
  if (effPlayOrder.length) {
    const priBranches = effPlayOrder.filter(pid => playGroups.get(pid).hasPrimary);
    const secBranches = effPlayOrder.filter(pid => !playGroups.get(pid).hasPrimary);
    if (priBranches.length && secBranches.length) {
      playHtml = priBranches.map(pid => renderPlayBranch(pid, false)).join("")
        + `<span class="wtax-sec-sep" title="以下为兼有的玩法要素">兼有</span>`
        + secBranches.map(pid => renderPlayBranch(pid, true)).join("");
    } else {
      playHtml = effPlayOrder.map(pid => renderPlayBranch(pid, !playGroups.get(pid).hasPrimary)).join("");
    }
  } else {
    playHtml = `<span class="muted">暂无游戏类型记录</span>`;
  }

  const persps = entries.filter(e => e.node.facet === "perspective");
  const structs = entries.filter(e => e.node.facet === "structure");
  const themes = entries.filter(e => e.node.facet === "theme");
  const specialDevs = entries.filter(e => e.node.facet === "device" && !REDUNDANT_MP_DEVS.has(e.node.id));
  const forms = entries.filter(e => e.node.facet === "form");
  const origins = entries.filter(e => e.node.facet === "origin");

  const chipHtml = (e, extraCls = "") => {
    const tip = [e.node.summaryZh, formatSourcesTip(e.smask)].filter(Boolean).join("\n");
    return `<a class="tax-chip${extraCls ? ` ${extraCls}` : ""}" href="${to("tag", e.node.id)}" title="${esc(tip)}">${esc(e.node.nameZh)}</a>`;
  };

  const rows = [
    `<div class="wtax-row"><span class="wtax-label">游戏类型</span><div class="wtax-chips">${playHtml}</div></div>`,
  ];
  if (persps.length) {
    rows.push(`<div class="wtax-row"><span class="wtax-label">游戏视角</span><div class="wtax-chips">${persps.map(e => chipHtml(e)).join("")}</div></div>`);
  }
  if (structs.length) {
    rows.push(`<div class="wtax-row"><span class="wtax-label">游戏结构</span><div class="wtax-chips">${structs.map(e => chipHtml(e)).join("")}</div></div>`);
  }
  if (themes.length) {
    rows.push(`<div class="wtax-row"><span class="wtax-label">题材风格</span><div class="wtax-chips">${themes.map(e => chipHtml(e)).join("")}</div></div>`);
  }
  const extraLineage = [];
  if (hasRemasterEd) {
    const remNode = TAXON_BY_ID.get("rel.remaster_edition");
    const tStr = `${w?.title || ""} ${d?.en || ""}`;
    const isSelfRemaster = /\b(?:remaster(?:ed)?|hd\s+remaster|hd\s+edition|hd\s+collection|reforged)\b|复刻|復刻/i.test(tStr);
    const remLbl = isSelfRemaster ? "高清复刻版" : "含高清复刻版";
    extraLineage.push(`<a class="tax-chip is-lineage" href="${to("tag", "rel.remaster_edition")}" title="${esc(remNode?.summaryZh || remLbl)}">${esc(remLbl)}</a>`);
  }
  if (hasNextgenEd) {
    const ngNode = TAXON_BY_ID.get("rel.nextgen_upgrade");
    extraLineage.push(`<a class="tax-chip is-lineage" href="${to("tag", "rel.nextgen_upgrade")}" title="${esc(ngNode?.summaryZh || "含次世代增强版")}">含次世代增强版</a>`);
  }
  if (specialDevs.length) {
    rows.push(`<div class="wtax-row"><span class="wtax-label">专用外设</span><div class="wtax-chips">${specialDevs.map(e => chipHtml(e, "is-device")).join("")}</div></div>`);
  }
  if (forms.length || extraLineage.length) {
    const formChips = [
      ...forms.map(e => chipHtml(e, (e.node.id === "form.expanded_work" || e.node.id === "form.remake_work") ? "is-lineage" : "is-form")),
      ...extraLineage,
    ].join("");
    rows.push(`<div class="wtax-row"><span class="wtax-label">版本形态</span><div class="wtax-chips">${formChips}</div></div>`);
  }
  if (origins.length) {
    rows.push(`<div class="wtax-row"><span class="wtax-label">创作出身</span><div class="wtax-chips">${origins.map(e => chipHtml(e, "is-form")).join("")}</div></div>`);
  }
  return section("作品分类", `<div class="work-taxonomy-panel" aria-label="作品分类标签">${rows.join("")}</div>`);
}

function flatCard(n, prefix = "") {
  const offCnt = n.isRelOnly ? (REL_OFFER_CNTS.get(n.id)?.[0] || 0) : 0;
  const cntLbl = n.isRelOnly && offCnt > 0
    ? `${fmtNum(n.totalCnt)} 部作品 · ${fmtNum(offCnt)} 条商品`
    : `${fmtNum(n.totalCnt)} 部`;
  const ownLbl = !isGuest() && n.ownCnt > 0 ? `<span class="tax-own-cnt">已拥有 ${fmtNum(n.ownCnt)}</span>` : "";
  return `<a class="tax-flat-card" href="${to("tag", n.id)}">
    <div class="tax-flat-card-top">
      <strong>${prefix}${esc(n.nameZh)}${n.nameEn ? ` <small class="tax-en-inline">${esc(n.nameEn)}</small>` : ""}</strong>
      <span class="tax-card-counts"><span class="tax-flat-cnt">${cntLbl}</span>${ownLbl}</span>
    </div>
    ${n.summaryZh ? `<p>${esc(n.summaryZh)}</p>` : ""}
  </a>`;
}

function renderAtlasBody(qRaw, facetFilter = "") {
  const qToks = tokens(qRaw);
  const allNodes = [...TAXON_BY_ID.values()];
  const matchesNode = n => {
    if (!qToks.length) return true;
    const extraTerms = HIDDEN_SEARCH_TERMS[n.id] || [];
    const hay = normSearch([n.id, n.nameZh, n.nameEn, n.shortZh, n.summaryZh, ...(n.aliases || []), ...extraTerms].join(" "));
    return qToks.every(t => hay.includes(t));
  };
  const allow = fid => !facetFilter || facetFilter === fid;

  const playParents = allNodes.filter(n => n.facet === "gameplay" && n.depth === 1 && !n.isRelOnly);
  let matchedL1 = 0;
  let matchedL2 = 0;
  const playCardsHtml = allow("gameplay") ? playParents.map((p, idx) => {
    const children = TAXON_CHILDREN.get(p.id) || [];
    const pMatch = matchesNode(p);
    const matchedChildren = qToks.length ? children.filter(matchesNode) : children;
    if (qToks.length && !pMatch && !matchedChildren.length) return "";
    const shownChildren = qToks.length && !pMatch ? matchedChildren : children;
    matchedL1 += 1;
    matchedL2 += shownChildren.length;
    const pillsHtml = shownChildren.length
      ? `<div class="tax-children-pills">${shownChildren.map(c => {
          const tip = [c.summaryZh, !isGuest() && c.ownCnt ? `已拥有 ${fmtNum(c.ownCnt)} 部` : ""].filter(Boolean).join("\n");
          return `<a class="tax-sub-pill" href="${to("tag", c.id)}" title="${esc(tip)}">${esc(c.nameZh)} <small>${fmtNum(c.totalCnt)}</small></a>`;
        }).join("")}</div>`
      : "";
    return `<article class="tax-l1-card">
      <div class="tax-l1-top">
        <div class="tax-l1-names">
          <span class="tax-l1-num" aria-hidden="true">${String(idx + 1).padStart(2, "0")}</span>
          <a class="tax-l1-title" href="${to("tag", p.id)}">${esc(p.nameZh)}</a>
          <span class="tax-l1-en">${esc(p.nameEn)}</span>
        </div>
        <span class="tax-card-counts">
          <span class="tax-l1-cnt">${fmtNum(p.totalCnt)} 部</span>
          ${!isGuest() && p.ownCnt > 0 ? `<span class="tax-own-cnt">已拥有 ${fmtNum(p.ownCnt)} 部</span>` : ""}
        </span>
      </div>
      <p class="tax-l1-summary">${esc(p.summaryZh)}</p>
      ${pillsHtml}
    </article>`;
  }).filter(Boolean).join("") : "";

  const gpFacet = FACET_BY_ID.get("gameplay");
  const gpCntText = qToks.length
    ? `匹配 ${matchedL1} 个一级大类 · ${matchedL2} 个细分类型`
    : `${matchedL1} 个一级大类 · ${matchedL2} 个细分类型`;
  const gpSec = playCardsHtml ? `<section class="tax-facet-sec">
    <div class="tax-facet-head">
      <div>
        <h3>${esc(gpFacet?.name_zh || "游戏类型")} <span class="tax-facet-en">${esc(gpFacet?.name_en || "Genre")}</span></h3>
        ${gpFacet?.desc_zh ? `<p class="tax-facet-desc">${esc(gpFacet.desc_zh)}</p>` : ""}
      </div>
      <span class="muted">${gpCntText}</span>
    </div>
    <div class="tax-l1-grid">${playCardsHtml}</div>
  </section>` : "";

  const renderFlatFacet = facetId => {
    if (!allow(facetId)) return "";
    const fMeta = FACET_BY_ID.get(facetId);
    const nodes = allNodes.filter(n => n.facet === facetId).filter(matchesNode);
    if (!nodes.length) return "";
    return `<section class="tax-facet-sec">
      <div class="tax-facet-head">
        <div>
          <h3>${esc(fMeta?.name_zh || facetId)} <span class="tax-facet-en">${esc(fMeta?.name_en || "")}</span></h3>
          ${fMeta?.desc_zh ? `<p class="tax-facet-desc">${esc(fMeta.desc_zh)}</p>` : ""}
        </div>
        <span class="muted">共 ${nodes.length} 项</span>
      </div>
      <div class="tax-flat-grid">${nodes.map(n => flatCard(n)).join("")}</div>
    </section>`;
  };

  const playBlock = [gpSec, renderFlatFacet("perspective"), renderFlatFacet("structure")].filter(Boolean).join("");
  const natureBlock = [renderFlatFacet("theme"), renderFlatFacet("device"), renderFlatFacet("form"), renderFlatFacet("origin")].filter(Boolean).join("");
  if (!playBlock && !natureBlock) {
    return qToks.length
      ? `<p class="notice">没有找到匹配「${esc(qRaw)}」的分类标签或别称.</p>`
      : `<p class="notice">这一维度暂无分类标签.</p>`;
  }
  return `
    ${playBlock ? `<div class="tax-group-banner"><h2>一、玩法相关分类</h2><span>游戏类型 · 游戏视角 · 游戏结构</span></div>${playBlock}` : ""}
    ${natureBlock ? `<div class="tax-group-banner"><h2>二、作品属性分类</h2><span>题材风格 · 专用外设 · 版本形态 · 创作出身</span></div>${natureBlock}` : ""}
  `;
}

document.addEventListener("input", e => {
  if (!e.target.matches("#tax-atlas-q")) return;
  const body = document.querySelector("#tax-atlas-body");
  if (!body) return;
  const facet = document.querySelector('select[name="facet"]')?.value || "";
  body.innerHTML = renderAtlasBody(e.target.value, facet);
});

const tagLink = t => t ? `<a href="${to("tag", t.id)}">${esc(t.nameZh)} <small>${fmtNum(t.totalCnt)}</small></a>` : "";

export async function render(ctx) {
  const { id, p } = ctx;
  if (id) {
    const t = TAXON_BY_ID.get(resolveTaxonFilterKey(id));
    if (!t) return missing("taxonomy");
    const params = new URLSearchParams(p);
    params.delete("id");
    if (p.get("tab") === "owned") params.set("own", "owned");
    if (p.get("tab") === "awarded") params.set("award", "any_award");
    if (p.get("mode") === "offers") {
      params.set("tag", t.id);
      return back("taxonomy", "分类目录") + await catalog({ view: "releases", p: params });
    }
    if (t.totalCnt > t.mainCnt) await novels();
    const pool = ALL_WORKS.filter(w => matchesWorkTaxon(w, t.id));
    const facetMeta = FACET_BY_ID.get(t.facet);
    const parent = TAXON_BY_ID.get(t.parentId);
    const children = TAXON_CHILDREN.get(t.id) || [];
    const breadcrumb = `<nav class="tax-breadcrumb" aria-label="分类位置">
      <a href="#taxonomy">分类目录</a><span>›</span>
      <a href="${path("taxonomy", { facet: t.facet })}">${esc(facetMeta?.name_zh || t.facet)}</a>
      ${parent ? `<span>›</span><a href="${to("tag", parent.id)}">${esc(parent.nameZh)}</a>` : ""}
      <span>›</span><strong>${esc(t.nameZh)}</strong>
    </nav>`;
    const aliases = t.aliases?.length
      ? `<div class="tax-alias-line"><span class="muted">别称：</span>${t.aliases.map(a => `<span class="tax-alias-pill">${esc(a)}</span>`).join("")}</div>`
      : "";
    const rules = [["收录标准", t.criteriaZh], ["不收录", t.notIncZh]].filter(([, text]) => text)
      .map(([k, text]) => `<p><b>${k}</b>　${esc(text)}</p>`).join("");
    const notes = (TAXON_RELS_BY_ID.get(t.id) || []).map(r =>
      `<p>${tagLink(TAXON_BY_ID.get(r.targetId))}　${esc(r.noteZh)}</p>`).join("");
    const relCards = (parent || children.length) ? `<section class="block tax-rel-block">
      ${parent ? `<div class="tax-parent-wrap">${flatCard(parent, "↑ 所属大类：")}</div>` : ""}
      ${children.length ? `<h3>细分类型 <small>${children.length}</small></h3><div class="tax-flat-grid">${children.map(c => flatCard(c)).join("")}</div>` : ""}
    </section>` : "";
    const guest = isGuest();
    const ownBadge = !guest && t.ownCnt > 0 ? `已拥有 ${fmtNum(t.ownCnt)} 部` : "";
    const tagTabs = guest ? [["all", "全部收录"], ["awarded", "奖项记录"]] : [["all", "全部收录"], ["owned", "已拥有"], ["awarded", "奖项记录"]];
    return breadcrumb + heading(t.nameZh, t.totalCnt, `<span class="muted">${esc([t.nameEn, ownBadge].filter(Boolean).join(" · "))}</span>`) +
      `<div class="prose">${t.summaryZh ? `<p>${esc(t.summaryZh)}</p>` : ""}${aliases}${rules}${notes}</div>${relCards}
      <div class="tools">${tabs(tagTabs.map(([k, v]) => [k, v, change(ctx, { tab: k })]), guest && p.get("tab") === "owned" ? "all" : (p.get("tab") || "all"), "switch", "收录视图")}
      ${t.isRelOnly ? `<a href="${path("releases", { tag: t.id })}">按发行版本查看 →</a>` : ""}</div>` +
      await workList(ctx, pool, { params });
  }

  const cov = TAXONOMY?.coverage || {};
  const totalGames = cov.total_games || cov.total_works || 0;
  const playPct = totalGames ? ((cov.gameplay_classified * 100) / totalGames).toFixed(1) : "0.0";
  const mainPlayPct = cov.main_total ? ((cov.main_gameplay_classified * 100) / cov.main_total).toFixed(1) : "0.0";
  const anyPct = totalGames ? (((cov.any_intrinsic_tagged || 0) * 100) / totalGames).toFixed(1) : "0.0";
  const facets = [...FACET_BY_ID.values()];
  const initQ = p.get("q") || "";
  const activeFacet = p.get("facet") || "";
  const sel = select("facet", "全部分组", Object.fromEntries(facets.map(f => [f.id, f.name_zh])), activeFacet);
  const searchBox = `<form class="find tax-search-form" role="search" data-search>${icon("search")}<input id="tax-atlas-q" type="search" autocomplete="off" name="q" aria-label="搜索分类名称、英文名或别称" placeholder="搜索分类、英文名或别称…" value="${esc(initQ)}"></form>`;

  return `<div class="tax-atlas-header">
    ${heading("游戏分类目录", TAXON_BY_ID.size, `<div class="tax-head-tools">${sel}${searchBox}</div>`)}
    <p class="tax-atlas-lead">共 <strong>${TAXON_BY_ID.size}</strong> 个标签, 按游戏类型、视角、结构、题材风格、游玩方式、版本形态及创作出身梳理.</p>
    <div class="tax-cov-bar">
      <span>收录游戏：<b>${fmtNum(totalGames)}</b> 部</span>
      <span>已有玩法分类：<b>${fmtNum(cov.gameplay_classified || 0)}</b> 部 (全库 ${playPct}% · 主目录 ${mainPlayPct}%)</span>
      <span>已有任一标签：<b>${fmtNum(cov.any_intrinsic_tagged || 0)}</b> 部 (${anyPct}%)</span>
    </div>
  </div>
  <div id="tax-atlas-body" class="taxonomy-atlas">${renderAtlasBody(initQ, activeFacet)}</div>`;
}
