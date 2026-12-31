import { activeRegion, GLOBAL_REGIONS_LIST } from "../core/regions.js";
import { CATALOG, FACET_BY_ID, TAXON_BY_ID, TAXON_CHILDREN, GAME_SERIES_LIST, GAME_SERIES_BY_ID } from "../core/data.js";
import { esc, fmtNum, normSearch, OFFER_KIND_LABELS, SHARE_LABELS } from "../core/format.js";
import { FACET_CHIP_LABELS } from "../core/fields.js";
import { change, current, layoutOf, path, routeOf } from "../core/router.js";
import { parseFacetsFromParams, splitCsvSet } from "../core/filter.js";
import { icon, searchInput, select } from "./ui.js";
import { defaultSavedViews, cleanQueryString } from "../core/saved_views.js";
import { isGuest } from "../core/session.js";
import { renderFilterSavedViewControls } from "./customize_modal.js";

const quick = [
  ["award", "winner", "获奖作品"], ["own", "unowned", "未拥有"], ["deal", "sale,low", "打折或历史低价"],
  ["lang", "hans,hant,audio", "官方中文"], ["system", "macOS,__deck", "macOS / Deck"]
];
const sorts = {
  prestige: "综合排序", rating: "口碑优先", reach: "知名度", awards: "获奖数", consensus: "多项认可",
  newest: "发售从晚到早", oldest: "发售从早到晚", disc_desc: "折扣优先", price_asc: "价格从低到高", price_desc: "价格从高到低",
  acq_desc: "最近入库", acq_asc: "最早入库", dur_asc: "时长从短到长", dur_desc: "时长从长到短", title: "名称"
};
const names = {
  award: "获奖情况", store: "商店", system: "平台", year: "发行年代", tag: "分类", own: "持有状态", deal: "价格",
  lang: "语言", drm: "DRM", mp: "游玩方式", prod: "发售形式", avail: "在售状态", dom: "荣誉类别", qual: "口碑", dur: "游玩时长",
  reach: "知名度", scale: "制作体制", res: "专题", series: "奖项系列", gseries: "游戏系列", rkind: "商品类型", acq_year: "入库时间", share: "共享方式", kind: "内容类型", vn: "作品范围"
};
const optionMap = (list, pair) => Object.fromEntries(list.map(pair));

function groups(ctx) {
  const { view, p } = ctx;
  const coll = view === "collection";
  const offers = coll && p.get("mode") === "offers";
  const labs = FACET_CHIP_LABELS;
  const tags = [...TAXON_BY_ID.values()];
  const values = {
    drm: labs.drm, lang: labs.lang, deal: labs.deal, own: labs.own,
    store: {
      ...CATALOG.stores, nintendo_nso: "Nintendo Switch Online", web_free: "网页版或免费下载",
      mobile: "iOS / Android", vn_store: "DLsite / DMM 等商店", steam_lineage: "重制版或续作已在 Steam 上架", retro_archival: "早期主机平台"
    },
    system: { __deck: "Steam Deck", ...optionMap(CATALOG.plat_counts, ([v]) => [v, v]) },
    avail: { live: "本区在售", any_live: "任一区在售", only_here: "仅本区在售", locked: "本区锁定", upcoming: "即将发行", delisted: "已下架", retail_only: "仅实体版", steam_unavail_alt: "Steam 未上架但有其他版本" },
    ...(view === "releases" && { rkind: labs.rkind }),
    ...(offers && { kind: { ...OFFER_KIND_LABELS, dlc_any: "全部 DLC" } }),
    ...(coll && p.get("mode") !== "low" && {
      share: { any: "可共享", ...SHARE_LABELS, none: "不可共享" },
      acq_year: { dated: "有入库日期", switch_order: "有 Switch 购买顺序", older: "2017 年及以前", ...optionMap(Array.from({ length: Math.max(1, +CATALOG.updated.slice(0, 4) - 2017) }, (_, i) => 2018 + i), y => [y, y + " 年"]) }
    }),
    tag: optionMap(tags, t => [t.id, t.nameZh]),
    year: { "decade:classic": "1990 年前", ...optionMap([1990, 2000, 2010, 2020], y => ["decade:" + y + "s", y + " 年代"]), ...optionMap(CATALOG.years, y => [y, y + " 年"]) },
    mp: labs.mp, dur: labs.dur, award: labs.award, qual: labs.qual, reach: labs.reach, scale: labs.scale, prod: labs.prod, dom: labs.dom,
    series: optionMap(CATALOG.award_series_list, s => [s.id, s.name]), res: { ...labs.res, ...optionMap(CATALOG.res_series, s => [s.id, s.short]) },
    ...(view === "works" && { vn: { 1: "包含视觉小说库" } })
  };
  if (isGuest()) {
    delete values.own;
  } else if (coll && p.get("mode") === "low") {
    delete values.own;
    delete values.deal;
  } else if (coll) {
    values.store = CATALOG.stores;
  }
  return values;
}
const single = ["share", "acq_year", "kind", "vn"];

// Show the same selections for old bookmarks as for the current query keys.
// The original URL remains intact until the user edits the relevant group.
function selections({ view, p }) {
  const params = new URLSearchParams(p);
  if (view === "collection" && p.get("shareable") === "1") {
    if (!p.get("share")) params.set("share", "any");
    params.delete("shareable");
  }
  const { f } = parseFacetsFromParams(view, params);
  const sets = {
    award: f.awards, qual: f.quals, store: f.stores, xstore: f.xstores, own: f.owns,
    prod: f.prods, avail: f.avails, deal: f.deals, system: f.systems, tag: f.genres, xtag: f.xgenres,
    rkind: f.rkinds, xrkind: f.xrkinds, year: f.years
  };
  for (const [key, values] of Object.entries(sets)) {
    if (values.size) params.set(key, [...values].join(","));
    else params.delete(key);
  }
  if (f.incVn && view === "works") params.set("vn", "1");
  return params;
}

// Integer-like object keys ("2024", "0") enumerate first in ascending order in JS; restore intended order.
function orderedEntries(key, labels) {
  const entries = Object.entries(labels);
  const isInt = ([v]) => /^\d+$/.test(v);
  if (key === "year" || key === "acq_year") {
    return [...entries.filter(e => !isInt(e)), ...entries.filter(isInt).reverse()];
  }
  return entries;
}

function field(p, key, labels) {
  const include = splitCsvSet(p.get(key)), exclude = splitCsvSet(p.get("x" + key));
  const buttons = orderedEntries(key, labels).map(([value, name]) => {
    const state = exclude.has(value) ? -1 : include.has(value) ? 1 : 0;
    return `<button type="button" data-value="${esc(value)}" data-state="${state}" aria-pressed="${!!state}">${esc(name)}</button>`;
  });
  return `<fieldset data-key="${key}"><legend>${names[key]}</legend><div>${buttons.join("")}</div></fieldset>`;
}

function tagField(p) {
  const include = splitCsvSet(p.get("tag")), exclude = splitCsvSet(p.get("xtag"));
  const allNodes = [...TAXON_BY_ID.values()];
  const btn = (t, isL1 = false) => {
    const state = exclude.has(t.id) ? -1 : include.has(t.id) ? 1 : 0;
    const hay = normSearch([t.id, t.nameZh, t.shortZh, t.nameEn, ...(t.aliases || [])].join(" "));
    return `<button type="button" class="${isL1 ? "tag-l1-btn" : ""}" data-value="${esc(t.id)}" data-state="${state}" data-hay="${esc(hay)}" aria-pressed="${!!state}" title="${esc(t.summaryZh || t.nameEn)}">${esc(t.nameZh)}</button>`;
  };
  const playParents = allNodes.filter(n => n.facet === "gameplay" && n.depth === 1 && !n.isRelOnly);
  const gpRows = playParents.map(parent => {
    const kids = TAXON_CHILDREN.get(parent.id) || [];
    return `<div class="tag-l1-row" data-tag-group>${btn(parent, true)}${kids.map(c => btn(c)).join("")}</div>`;
  }).join("");
  const flatFacets = ["perspective", "structure", "theme", "device", "form", "origin"].map(fid => {
    const fMeta = FACET_BY_ID.get(fid);
    const nodes = allNodes.filter(n => n.facet === fid);
    if (!nodes.length) return "";
    return `<div class="tag-facet-group" data-tag-group><span class="tag-sub-title">${esc(fMeta?.name_zh || fid)}</span><div class="tag-sub-btns">${nodes.map(n => btn(n)).join("")}</div></div>`;
  }).join("");
  const tagCnt = playParents.reduce((s, x) => s + 1 + (TAXON_CHILDREN.get(x.id) || []).length, 0)
    + ["perspective", "structure", "theme", "device", "form", "origin"].reduce((s, fid) => s + allNodes.filter(n => n.facet === fid).length, 0);
  return `<fieldset class="tag-facet-box" data-key="tag">
    <div class="tag-facet-head"><legend>分类</legend><input class="tag-filter-q" type="search" placeholder="搜索 ${tagCnt} 个分类标签…" aria-label="搜索分类标签" autocomplete="off"></div>
    <div class="tag-facet-body">
      <div class="tag-facet-group" data-tag-group><span class="tag-sub-title">游戏类型</span><div class="tag-l1-list">${gpRows}</div></div>
      ${flatFacets}
    </div>
  </fieldset>`;
}

function seriesField(p) {
  const ids = [...splitCsvSet(p.get("gseries")), ...splitCsvSet(p.get("xgseries"))];
  const labels = optionMap(ids, id => [id, GAME_SERIES_BY_ID.get(id)?.disp || id]);
  return `<div class="series-filter">${field(p, "gseries", labels)}
    <input name="gseries" aria-label="游戏系列" type="search" placeholder="输入系列名" autocomplete="off"><div class="series-options"></div></div>`;
}

function activeChips(ctx, labs, p) {
  const chips = [], clear = {};
  for (const [key, raw] of p) {
    const fieldKey = key.replace(/^x/, "");
    if (!Object.hasOwn(labs, fieldKey) && fieldKey !== "gseries") continue;
    const exclude = key !== fieldKey;
    const values = [...splitCsvSet(raw)];
    for (const value of values) {
      const label = fieldKey === "gseries" ? GAME_SERIES_BY_ID.get(value)?.disp :
        Object.hasOwn(labs[fieldKey], value) && labs[fieldKey][value];
      if (!label) continue;
      const text = (exclude ? "排除：" : "") + label;
      const update = { [key]: values.filter(v => v !== value).join(",") };
      clear[key] = null;
      chips.push(`<a href="${esc(change(ctx, applyAliases(ctx, update)))}" aria-label="移除 ${esc(text)}">${esc(text)} <span aria-hidden="true">×</span></a>`);
    }
  }
  const url = change(ctx, applyAliases(ctx, clear));
  return { count: chips.length, html: chips.length ? `<nav class="active-chips" aria-label="当前筛选">${chips.join("")}<a href="${esc(url)}">清空</a></nav>` : "" };
}

function drawer(ctx, labs, p, active) {
  const { view, id } = ctx;
  const context = ["reg", "mode", "layout", "id", "tier", "duty"];
  if (view === "person") context.push("dept", "role", "scope");
  const keep = Object.fromEntries([...p].filter(([k]) => context.includes(k)));
  const reset = path(routeOf(ctx), keep);
  const fieldsHtml = Object.entries(labs).map(([key, v]) => key === "tag" ? tagField(p) : field(p, key, v)).join("");
  return `<details class="drawer"><summary>${icon("filter")}筛选${active ? " (" + active + ")" : ""}</summary>
    <div class="drawer-body"><div class="drawer-head">${searchInput(p, "在结果中搜索")}<a href="${esc(reset)}">重置</a></div>
    <div class="mobile-region">商店地区 ${select("reg", "商店地区", optionMap(GLOBAL_REGIONS_LIST, r => [r.code, r.name]), activeRegion, false)}</div>
    <p class="muted">单击选中, 再点排除, 第三次清除.</p>
    <form data-facets><div class="facet-scroll">${fieldsHtml}
    ${!id && !["releases", "collection"].includes(view) ? seriesField(p) : ""}
    </div><div class="drawer-end"><button class="action">确认筛选</button></div></form></div></details>`;
}

export function filterBar(ctx, total, options = {}) {
  const { p } = ctx;
  const layout = layoutOf(ctx, options.layout);
  const selected = selections(ctx), labs = groups(ctx);
  const chips = activeChips(ctx, labs, selected);
  const guest = isGuest();
  const sameSet = (a, b) => {
    const x = splitCsvSet(a), y = splitCsvSet(b);
    return x.size === y.size && [...y].every(v => x.has(v));
  };
  const pills = quick.map(([key, value, name]) => {
    if (guest && key === "own") return "";
    const on = sameSet(selected.get(key), value);
    const update = { [key]: on ? null : value, ["x" + key]: null };
    if (ctx.view === "collection" && p.get("mode") === "low" && (key === "own" || key === "deal")) {
      const broaden = key === "own" ? { own: null, deal: "low" } : { own: "unowned", deal: value };
      const link = change(ctx, { ...broaden, mode: null, xown: null, xdeal: null }, "works");
      return `<a class="pill" aria-pressed="true" href="${esc(link)}">${name}</a>`;
    }
    if (ctx.view === "collection" && key === "own") return "";
    return `<a class="pill" aria-pressed="${on}" href="${esc(change(ctx, applyAliases(ctx, update)))}">${name}</a>`;
  });
  const order = { ...(options.source ? { source: options.source } : {}), ...sorts };
  if (guest) { delete order.acq_desc; delete order.acq_asc; }
  const sort = select("sort", "排序", order, p.get("sort") || options.sort || "prestige", false);
  const partial = ctx.partial;
  const matched = options.seriesTotal != null && (chips.count || p.get("q") || total !== options.seriesTotal);
  const count = partial && !total ? "" : matched ? `<span>${partial ? "已载入" : "当前匹配"} <b data-total="${total}">${fmtNum(total)} / ${fmtNum(options.seriesTotal)}</b> ${options.unit || "部作品"}</span>` : `<span>${partial ? "已载入" : "共"} <b data-total="${total}">${fmtNum(total)}</b> ${options.unit || "部作品"}</span>`;
  const savedControls = ctx.view === "works" && !guest
    ? renderFilterSavedViewControls(
        cleanQueryString(selected.toString()),
        defaultSavedViews.getPrefs().saved_views,
        { regParam: activeRegion !== "cn" ? activeRegion : "" },
      )
    : "";
  return `<div class="filters">
    <div class="quick">${pills.join("")}</div>
    <div class="controls">${drawer(ctx, labs, selected, chips.count)}<label class="order">${icon("sort")}${sort}</label>${savedControls}
    <div class="layout">${["grid", "list"].map(k => `<a href="${esc(change(ctx, { layout: k }))}" aria-pressed="${layout === k}" aria-label="${k === "grid" ? "网格" : "列表"}">${icon(k)}</a>`).join("")}</div>
    </div></div>${chips.html}<div class="result-count">${count}${options.extra || ""}</div>`;
}

function applyAliases(ctx, update) {
  const { view, p } = ctx;
  const aliases = {
    year: ["decade"], tag: ["genre"], xtag: ["xgenre"], system: ["mac", "deck", "platform"],
    own: ["owned", "ownership"], vn: ["scope"], rkind: ["kind"]
  };
  for (const key of Object.keys(update)) {
    for (const old of aliases[key] || []) update[old] = null;
  }
  if ((view === "collection" ? "share" : "own") in update) update.shareable = null;
  if ("vn" in update && p.get("kind") === "all_vn") update.kind = null;
  if (("award" in update || "qual" in update) && (p.has("honor") || p.has("awarded"))) {
    const normalized = selections(ctx);
    for (const key of ["award", "qual"]) if (!(key in update)) update[key] = normalized.get(key);
    update.honor = update.awarded = null;
  }
  // A single legacy value such as steam_sale encodes two modern fields.
  const keys = ["store", "xstore", "deal", "prod", "avail"];
  if (keys.some(k => k in update) && /(?:^|,)(?:steam_(?!lineage)|no_steam|gog_no_steam|switch_no_steam)/.test(p.get("store"))) {
    const normalized = selections(ctx);
    for (const key of keys) if (!(key in update)) update[key] = normalized.get(key);
  }
  return update;
}

function setState(button, state) {
  button.dataset.state = String(state);
  button.setAttribute("aria-pressed", String(!!state));
}
function toggleFacet(button, exclude) {
  const group = button.closest("fieldset");
  const { key } = group.dataset;
  const state = +button.dataset.state;
  const one = single.includes(key);
  const next = one ? (state ? 0 : 1) : exclude ? (state === -1 ? 0 : -1) : !state ? 1 : state === 1 ? -1 : 0;
  const family = key === "qual" && button.dataset.value.match(/^(mc|oc|vndb)_/)?.[0];
  if (next === 1 && (one || family)) {
    for (const other of group.querySelectorAll("[data-value]")) {
      if (one || (other.dataset.state === "1" && other.dataset.value.startsWith(family))) setState(other, 0);
    }
  }
  setState(button, next);
  group.dataset.changed = "1";
}

function chooseSeries(input, item) {
  const wrapper = input.closest(".series-filter");
  const group = wrapper.querySelector("fieldset");
  const list = group.querySelector("div");
  let button = [...list.children].find(b => b.dataset.value === item.id);
  if (!button) {
    button = document.createElement("button");
    button.type = "button";
    button.dataset.value = item.id;
    button.textContent = item.disp;
    list.append(button);
  }
  setState(button, 1);
  group.dataset.changed = "1";
  input.value = "";
  input.setCustomValidity("");
  wrapper.querySelector(".series-options").replaceChildren();
}

function submitFilters(e) {
  if (!e.target.matches("[data-facets]")) return;
  e.preventDefault();
  const series = e.target.elements.gseries;
  const q = series?.value.trim().toLowerCase();
  if (q) {
    const item = GAME_SERIES_LIST.find(s => s.disp.toLowerCase() === q || s.orig?.toLowerCase() === q);
    if (!item) {
      series.setCustomValidity("请从匹配的系列中选定一项");
      series.reportValidity();
      return;
    }
    chooseSeries(series, item);
  }
  const update = {};
  for (const group of e.target.querySelectorAll("fieldset")) {
    if (!group.dataset.changed) continue;
    const k = group.dataset.key;
    for (const sign of [1, -1]) {
      const values = [...group.querySelectorAll(`[data-state="${sign}"]`)].map(b => b.dataset.value);
      update[(sign === 1 ? "" : "x") + k] = values.join(",");
    }
  }
  e.target.closest("details").open = false;
  const ctx = current();
  location.hash = change(ctx, applyAliases(ctx, update));
}

export function bindFilters() {
  document.addEventListener("input", e => {
    if (e.target.matches(".tag-filter-q")) {
      const box = e.target.closest(".tag-facet-box");
      const toks = normSearch(e.target.value).split(/\s+/).filter(Boolean);
      for (const btn of box.querySelectorAll("button[data-value]")) {
        const hay = btn.dataset.hay || "";
        btn.hidden = Boolean(toks.length && !toks.every(t => hay.includes(t)));
      }
      for (const grp of box.querySelectorAll("[data-tag-group]")) {
        grp.hidden = !grp.querySelector("button[data-value]:not([hidden])");
      }
      return;
    }
    if (!e.target.matches(".series-filter input")) return;
    const term = e.target.value.trim().toLowerCase();
    e.target.setCustomValidity("");
    const matches = term ? GAME_SERIES_LIST.filter(s => s._search.includes(term)).slice(0, 8) : [];
    e.target.closest(".series-filter").querySelector(".series-options").innerHTML = matches.map(s =>
      `<div class="series-result" data-series="${esc(s.id)}"><span>${esc(s.disp)}</span> <button type="button">选定</button></div>`).join("");
  });
  document.addEventListener("click", e => {
    const series = e.target.closest("[data-series]");
    if (series) {
      const item = GAME_SERIES_BY_ID.get(series.dataset.series);
      if (item) chooseSeries(series.closest(".series-filter").querySelector("input"), item);
      return;
    }
    const b = e.target.closest("[data-value]");
    if (b) toggleFacet(b, e.altKey);
  });
  document.addEventListener("contextmenu", e => {
    const b = e.target.closest("[data-value]");
    if (!b || single.includes(b.closest("fieldset").dataset.key)) return;
    e.preventDefault();
    toggleFacet(b, true);
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Enter" && e.target.matches(".tag-filter-q")) e.preventDefault();
  });
  document.addEventListener("submit", submitFilters);
}
