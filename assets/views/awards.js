import { adoptDataGen, bootstrap, ensureLive, priceLows, CATALOG, json, WORK_BY_ID, mainWorks } from "../core/data.js";
import { FACET_CHIP_LABELS, SPEC_TAG_INDEX, RES_GROUP_LABELS, RES_ROLE_LABELS, ACQ_STORE_BITS } from "../core/fields.js";
import { esc, external, normSearch, line, RESULT_LABELS, fmtNum, cmpZh, unique } from "../core/format.js";
import { path, to, change } from "../core/router.js";
import { parseFacetsFromParams, priceFilter, workResults } from "../core/filter.js";
import { page, tabs, tokens, section, select, searchInput, heading } from "../components/ui.js";
import { renderRichInline } from "../components/profile.js";
import { countOwnedForIds } from "../core/overlay.js";
import { getActiveOwnedWorkIds, isGuest } from "../core/session.js";
import { getShareableFamilyInfoForWork, renderFamilyPill } from "../core/family.js";

const names = { awards: "历届奖项", pools: "展映选集", resources: "典藏文献" };
const seriesKeys = { awards: "series", pools: "pool", resources: "rseries" };
const results = { win_only: ["winner", "inductee"], top3: ["winner", "inductee", "runner_up", "third_place"], finalist: ["finalist"], mention: ["honorable_mention", "jury_selection"], ranked: ["ranked"] };
const completeness = { complete: "名单完整", winners_complete: "获奖名单完整", partial: "收录部分奖项", upcoming: "已公布入围 · 待颁奖" };
const tracks = { "Compo 单人组": "Compo 单人组 (48 小时独立创作)", "Jam 团队组": "Jam 组 (72 小时, 可单人或组队)", "Extra 扩展组": "Extra 扩展组", other: "其他组别" };
const otherChannels = ["itch", "gog", "epic", "nintendo_eshop", "playstation_store", "xbox_store", "web_free", "mobile", "vn_store", "ea_app", "ubisoft_store"]
  .reduce((mask, k) => mask | ACQ_STORE_BITS[k], 0);

const RESULT_RANK = { winner: 0, inductee: 0, runner_up: 1, third_place: 1, finalist: 2, jury_selection: 3, honorable_mention: 3, ranked: 4 };
const RES_GROUP_ORDER = { monograph_canon: 0, dev_talk: 1, design_essay: 2, connoisseur_pick: 3, showcase_direct: 4 };

function groupBy(rows, key) {
  const groups = new Map();
  for (const row of rows) {
    const k = key(row);
    if (!k) continue;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(row);
  }
  return groups;
}
async function load(view) {
  const d = await json(view);
  d.byId ??= new Map(d.series.map(s => [s.id, s]));
  return d;
}
async function loadAwardsIndex() {
  const d = await json("awards/index");
  if (d?.data_gen) adoptDataGen(d.data_gen);
  d.byId ??= new Map(d.series.map(s => [s.id, s]));
  return d;
}
async function loadAwardsSeries(sid) {
  return json("awards/series/" + sid);
}
function sourceOf(view, d, row) {
  if (view !== "awards") return d.series[row[0]];
  return d.byId.get(d.editions[row[0]][1]);
}
function entityRoute(entId) {
  if (!entId) return "";
  if (entId.startsWith("agent:person:")) return to("person", entId);
  if (entId.startsWith("agent:studio:") || entId.startsWith("agent:publisher:")) return to("company", entId);
  if (entId.startsWith("series:")) return to("series", entId);
  return "";
}

function entityLinkLabel(entId, kind, note) {
  if (!entId) return "";
  if (entId.startsWith("agent:person:")) {
    const m = /^([^()（）：:]+?)(?:\s+(?:as|for|in)\b|\s*[(（：:]|$)/i.exec(note || "");
    const cand = m?.[1]?.trim();
    return cand && cand.length >= 2 && cand.length <= 40 ? cand : "创作者档案";
  }
  if (entId.startsWith("agent:studio:") || entId.startsWith("agent:publisher:")) {
    return kind === "hardware" ? "厂商档案" : "公司档案";
  }
  if (entId.startsWith("series:")) return "系列档案";
  return "";
}

export function entityHonors(headingTitle, rows) {
  if (!Array.isArray(rows) || !rows.length) return "";
  const serName = new Map((CATALOG?.award_series_list || []).map(s => [s.id, s.short || s.name]));
  const winCnt = rows.filter(r => !r[7] && results.win_only.includes(r[4])).length;
  const sub = winCnt ? `${rows.length} 条 · 获奖 ${winCnt}` : `${rows.length} 条`;
  const renderRow = r => {
    const [eid, sid, yr, catZh, res, place, tied, revoked, url, note, wid, wtitle] = r;
    const isWin = !revoked && results.win_only.includes(res);
    const info = line(catZh, place && "第 " + place + " 名", RESULT_LABELS[res] || res, revoked && "已撤销");
    const remark = line(note, tied && "并列");
    const target = path("awards", { series: sid, edition: eid });
    const wLink = !wid || !wtitle ? "" : /^work:(proj|ost)-/.test(wid) ? ` · ${esc(wtitle)}` : ` · <a href="${to("work", wid)}">${esc(wtitle)}</a>`;
    return `<article class="record${isWin ? " is-win" : ""}"><div><a href="${esc(target)}">${esc(line(serName.get(sid) || sid, yr))}</a></div>
      <div>${isWin ? `<b class="rec-win">${esc(info)}</b>` : esc(info)}${wLink}${remark ? `<small>${esc(remark)}</small>` : ""}</div>${external(url, "来源")}</article>`;
  };
  const sortedRows = [...rows].sort((a, b) => {
    const ra = a[7] ? 9 : (RESULT_RANK[a[4]] ?? 5);
    const rb = b[7] ? 9 : (RESULT_RANK[b[4]] ?? 5);
    return ra - rb || (b[2] || 0) - (a[2] || 0);
  });
  const items = sortedRows.map(renderRow);
  const visible = items.slice(0, 10).join("");
  const tail = items.length > 10
    ? `<details class="honor-more"><summary>展开其余 ${items.length - 10} 条记录</summary>${items.slice(10).join("")}</details>`
    : "";
  return section(`${headingTitle} <small>${sub}</small>`, `<div class="entity-honors">${visible}${tail}</div>`);
}

function record(view, d, r, compact = false, releaseId = "", ctx = null) {
  const source = sourceOf(view, d, r);
  const ed = view === "awards" && d.editions[r[0]];
  const entId = ed ? r[16] : "";
  const entHref = entityRoute(entId);
  const [wid, title, year, info, remark, url] = ed ?
    [r[5], r[6], ed[2], line(r[1], r[9] && "第 " + r[9] + " 名", RESULT_LABELS[r[8]], r[15] && "已撤销"), line(r[7], r[11], r[10] && "并列"), r[12] || ed[9]] :
    view === "pools" ? [r[6], r[4], r[1], line(r[2], r[3] && "第 " + r[3] + " 名", r[5]), r[7], r[8]] :
    [r[9], r[10], r[5], line(RES_GROUP_LABELS[source?.group], r[2], r[3], r[4]), r[8], r[6]];
  // Project and soundtrack records have no standalone work page.
  const linked = wid && !/^work:(proj|ost)-/.test(wid);
  const link = linked
    ? `<a href="${to("work", wid)}">${esc(title)}</a>`
    : entHref ? `<a href="${entHref}">${esc(title)}</a>` : esc(title);
  const dualEnt = linked && entHref ? ` <a class="nominee-ent-link" href="${entHref}">${esc(entityLinkLabel(entId, r[4], r[7]))} ›</a>` : "";
  const target = ctx ? change(ctx, { series: source.id, edition: ed[0], year: null }) :
    path(view, { [seriesKeys[view]]: source.id, ...(ed ? { edition: ed[0] } : {}) });
  const isWin = ed && !r[15] && results.win_only.includes(r[8]);
  const wRec = !compact && !isGuest() && linked ? WORK_BY_ID.get(wid) : null;
  const famSlot = wRec && !wRec.ownVers?.length
    ? `<span class="aw-family-slot" data-family-wid="${esc(wid)}">${renderFamilyPill(getShareableFamilyInfoForWork(wRec), { inline: true })}</span>`
    : "";
  return `<article class="record${isWin ? " is-win" : ""}"><div><a href="${esc(target)}">${esc(line(source.short || source.name, year))}</a></div>
    <div>${compact ? "" : `<strong>${link}</strong>`}${famSlot}${isWin ? `<b class="rec-win">${esc(info)}</b>` : esc(info)}${dualEnt}${ed && r[14] && !releaseId ? ` <a href="${to("release", r[14])}">参评版本</a>` : ""}${remark ? `<small>${esc(remark)}</small>` : ""}</div>${external(url, "来源")}</article>`;
}

function honorSubgroup(title, subtitle, items, limit = 10) {
  if (!items.length) return "";
  const visible = items.slice(0, limit).join("");
  const tail = items.length > limit
    ? `<details class="honor-more"><summary>展开其余 ${items.length - limit} 条记录</summary>${items.slice(limit).join("")}</details>`
    : "";
  return `<div class="honor-sub"><h3>${title}${subtitle ? ` <small>${subtitle}</small>` : ""}</h3>${visible}${tail}</div>`;
}

export async function honors(detail, releaseId = "") {
  const hasEmbeddedAwards = Array.isArray(detail.aw_rows) && detail.aw_rows.length > 0;
  const hasEmbeddedPools = Array.isArray(detail.pool_rows) && detail.pool_rows.length > 0 && Array.isArray(CATALOG?.pool_series);
  const [awards, pools] = await Promise.allSettled([
    !hasEmbeddedAwards && detail.awards?.length ? load("awards") : null,
    !releaseId && !hasEmbeddedPools && detail.pools?.length ? load("pools") : null
  ]);
  const error = (task, name) => {
    if (task.status !== "rejected") return "";
    console.warn(`[honors] ${name}`, task.reason);
    return `<p role="alert" class="muted">${name}暂时无法载入, 请稍后刷新页面.</p>`;
  };

  let d = awards.value;
  const awardRaw = [];
  if (hasEmbeddedAwards) {
    const byId = new Map((CATALOG?.award_series_list || []).map(s => [s.id, s]));
    const synEditions = [];
    for (const emb of detail.aw_rows) {
      if (releaseId && emb[15] !== releaseId) continue;
      const edIdx = synEditions.length;
      synEditions.push([emb[0], emb[1], emb[2], "", "", "", "", "", "", emb[13] || ""]);
      awardRaw.push([
        edIdx, emb[3], emb[4] ?? null, emb[5], emb[6], detail.id, emb[7], emb[8] ?? null,
        emb[9], emb[10] ?? null, emb[11] ?? null, emb[12] ?? null, emb[13] ?? null,
        emb[14] ?? null, emb[15] ?? null, emb[16] ?? null, emb[17] ?? null,
      ]);
    }
    d = { editions: synEditions, byId };
  } else if (d) {
    for (const i of detail.awards || []) {
      const r = d.records[i];
      if (r && (!releaseId || r[14] === releaseId)) awardRaw.push(r);
    }
  }
  awardRaw.sort((a, b) => {
    const ra = a[15] ? 9 : (RESULT_RANK[a[8]] ?? 5);
    const rb = b[15] ? 9 : (RESULT_RANK[b[8]] ?? 5);
    if (ra !== rb) return ra - rb;
    return (d.editions[b[0]]?.[2] || 0) - (d.editions[a[0]]?.[2] || 0);
  });
  const winCnt = awardRaw.filter(r => !r[15] && results.win_only.includes(r[8])).length;
  const awardItems = d ? awardRaw.map(r => record("awards", d, r, true, releaseId)) : [];

  const poolItems = [];
  if (!releaseId && hasEmbeddedPools) {
    const poolCtx = { series: CATALOG.pool_series };
    const poolRaw = [...detail.pool_rows].sort((a, b) => (b[1] || 0) - (a[1] || 0));
    for (const pr of poolRaw) {
      const r = [pr[0], pr[1] ?? null, pr[2] ?? null, pr[3] ?? null, "", pr[4] ?? null, detail.id, pr[5] ?? null, pr[6] ?? null];
      poolItems.push(record("pools", poolCtx, r, true));
    }
  } else if (pools.value) {
    const pool = pools.value;
    // Work details condense repeat appearances in polls. Keep each year from the full list.
    pool.byWork ??= groupBy(pool.items, r => r[6]);
    const poolRaw = [...(pool.byWork.get(detail.id) || [])].sort((a, b) => (b[1] || 0) - (a[1] || 0));
    for (const r of poolRaw) poolItems.push(record("pools", pool, r, true));
  }

  const resRaw = releaseId ? [] : [...(detail.resources || [])].sort((a, b) => {
    const ga = RES_GROUP_ORDER[CATALOG.res_series[a[0]]?.group] ?? 9;
    const gb = RES_GROUP_ORDER[CATALOG.res_series[b[0]]?.group] ?? 9;
    if (ga !== gb) return ga - gb;
    return (b[5] || 0) - (a[5] || 0);
  });
  const resItems = resRaw.map(r => record("resources", { series: CATALOG.res_series }, r, true));

  const errs = error(awards, "奖项记录") + error(pools, "展映、榜单记录");
  if (releaseId) {
    if (!errs && !awardItems.length) return "";
    const body = errs + (awardItems.length ? awardItems.slice(0, 10).join("") +
      (awardItems.length > 10 ? `<details class="honor-more"><summary>展开其余 ${awardItems.length - 10} 条记录</summary>${awardItems.slice(10).join("")}</details>` : "") : "");
    return section("本版奖项记录", body);
  }
  if (!errs && !awardItems.length && !poolItems.length && !resItems.length) return "";
  const awardSub = winCnt ? `${awardItems.length} 条 · 获奖 ${winCnt}` : `${awardItems.length} 条`;
  const parts = [
    errs,
    honorSubgroup("奖项记录", awardSub, awardItems, 10),
    honorSubgroup("展映、榜单", `${poolItems.length} 条`, poolItems, 10),
    honorSubgroup("专著书单、深度演讲", `${resItems.length} 条`, resItems, 10),
  ].filter(Boolean).join("");
  return section("荣誉档案", parts);
}

function normalizeAwards(d, p) {
  const raw = p.get("edition");
  if (/^(yr:)?\d{4}$/.test(raw)) {
    p.set("year", raw.slice(-4));
    p.delete("edition");
  }
  const series = p.get("series");
  const year = p.get("year");
  if (series && year && !p.has("edition")) {
    const ed = d.editions.find(e => e[1] === series && e[2] === +year);
    if (ed) p.set("edition", ed[0]);
  }
  const ed = d.editions.find(e => e[0] === p.get("edition") && (!series || e[1] === series));
  if (ed) {
    p.set("series", ed[1]);
    p.delete("year");
  }
  return ed;
}

// The category menu describes the selected ceremony or domain, before result and ownership filters.
function awardScope(d, p) {
  const series = p.get("series"), year = p.get("year"), edition = p.get("edition");
  const sector = p.get("sector"), domain = p.get("domain");
  if (!series && !year && !edition && !sector && !domain) return d.records;
  const bit = domain?.startsWith("tag:") ? SPEC_TAG_INDEX[domain.slice(4)] : null;
  return d.records.filter(r => {
    const ed = d.editions[r[0]];
    if (series && ed[1] !== series) return false;
    if (year && ed[2] !== +year) return false;
    if (edition && ed[0] !== edition) return false;
    if (sector && d.byId.get(ed[1]).sector !== sector) return false;
    return Number.isInteger(bit) ? r[13] & (1 << bit) : !domain || r[3] === domain;
  });
}
function poolMatch(row, work, p) {
  if (p.get("year") && +p.get("year") !== row[1]) return false;
  const outcome = p.get("outcome");
  const code = row[9] ?? (work ? 1 : 0);
  if (outcome === "snubbed_linked") return work && code === 1;
  if (outcome === "placed") return code === 2;
  if (outcome === "linked_any") return work;
  if (outcome === "prototype_only") return !work;
  return true;
}
async function filteredRows(ctx, d, rows, ed) {
  const { view, p } = ctx;
  const search = tokens(p.get("q"));
  const own = p.get("own_state") || "", store = p.get("store") || "", xstore = p.get("xstore") || "";
  const params = new URLSearchParams({ own: own === "shareable" ? "share_any" : own.replace("_mac", ""), system: own.endsWith("_mac") ? "macOS" : "", store, xstore });
  for (const k of ["deal", "xdeal", "avail", "xavail"]) if (p.has(k)) params.set(k, p.get(k));
  const { f } = parseFacetsFromParams("works", params);
  const prices = priceFilter(f);
  const filter = own || store || xstore || prices;
  const history = [...f.deals, ...f.xdeals].some(v => v === "low" || v === "near");
  if (ed || filter || search.length) await Promise.all([bootstrap(), prices && ensureLive({ blocking: true }), history && priceLows()]);
  const allowUnlinked = view !== "awards" && store === "no_steam" && !own && !xstore && !prices;
  const wid = { awards: 5, pools: 6, resources: 9 }[view], series = p.get(seriesKeys[view]);
  const category = p.get("category"), result = p.get("result");
  const accepted = Object.hasOwn(results, result) ? results[result] : [result];
  const group = p.get("group"), role = p.get("role");
  const scoped = rows.filter(r => {
    const source = sourceOf(view, d, r);
    if (series && source.id !== series) return false;
    const w = WORK_BY_ID.get(r[wid]);
    if (view === "awards") {
      if (category && r[1] !== category) return false;
      if (result && (!accepted.includes(r[8]) || r[15])) return false;
    } else if (view === "pools" && !poolMatch(r, r[wid], p)) return false;
    else if (view === "resources" && ((group && source.group !== group) || (role && +role !== r[1]))) return false;
    if (!search.length) return true;
    const hay = normSearch([w?.title, w?.subtitle, source.name, ...r].join(" "));
    return search.every(t => hay.includes(t));
  });
  if (!filter) return scoped;
  // One work can have many nominations. Quote it once, then keep every matching record.
  const works = unique(scoped.map(r => WORK_BY_ID.get(r[wid])).filter(Boolean));
  const matching = await workResults(ctx, works, { params, sort: "source" });
  const ids = new Set(matching.items.map(w => w.id));
  return scoped.filter(r => ids.has(r[wid]) || (allowUnlinked && !WORK_BY_ID.has(r[wid])));
}

const byName = arr => Object.fromEntries(arr.map(r => [r.id, r.name]));
function fields(view, d, p, categories) {
  const pick = (k, label, values) => select(k, label, values, p.get(k));
  const stores = {
    steam: "Steam", nintendo_eshop: "Nintendo", playstation_store: "PlayStation", gog: "GOG", epic: "Epic Games Store",
    ea_app: "EA app", xbox_store: "Xbox", itch: "itch.io", ubisoft_store: "Ubisoft Connect", no_steam: "无 Steam 版", web_free: "网页版或免费下载", mobile: "iOS / Android",
    nintendo_nso: "Switch 会员库", vn_store: "DLsite / DMM 等商店", steam_lineage: "重制版或续作已在 Steam 上架", retro_archival: "早期主机平台"
  };
  const legacy = p.get("store");
  if (legacy?.startsWith("steam_") && Object.hasOwn(FACET_CHIP_LABELS.deal, legacy.slice(6))) {
    stores[legacy] = "Steam · " + FACET_CHIP_LABELS.deal[legacy.slice(6)];
  }
  const guest = isGuest();
  const common = pick("store", "商店", stores) + (guest ? "" : pick("own_state", "持有状态", {
    owned: "已拥有", unowned: "未拥有", owned_mac: "已拥有 macOS 版", unowned_mac: "未拥有 (支持 macOS)", shareable: "可共享或无 DRM"
  }));
  const series = view === "awards" && p.get("sector") ? d.series.filter(s => s.sector === p.get("sector")) : d.series;
  const source = pick(seriesKeys[view], "全部来源", byName(series));
  if (view === "resources") return source + pick("group", "类别", RES_GROUP_LABELS) + pick("role", "收录方式", RES_ROLE_LABELS) + common;
  const years = arr => pick("year", "全部年份", Object.fromEntries(unique(arr).map(y => [y, y + " 年"])));
  if (view === "pools") return source + years(d.items.map(r => r[1])) +
    pick("outcome", "收录状态", { placed: "获奖或入围", snubbed_linked: "未入围", linked_any: "已有作品页", prototype_only: "仅存参赛或参展记录" }) + common;
  const editions = d.editions.filter(e => p.get("series") ? e[1] === p.get("series") : !p.get("sector") || d.byId.get(e[1]).sector === p.get("sector"));
  const period = p.get("series") ? pick("edition", "全部届次", Object.fromEntries(editions.map(e =>
    [e[0], e[1] === "ludum-dare" ? e[3] + " (" + e[2] + ")" : e[3]]))) : years(editions.map(e => e[2]));
  const domains = { ...d.domains, ...Object.fromEntries(d.spec_tags.map(t => ["tag:" + t.id, t.name])) };
  return pick("sector", "奖项范围", byName(d.sectors)) + source + period + pick("domain", "全部类别", domains) +
    (categories.length ? pick("category", `全部具体奖项 (${categories.length})`, Object.fromEntries(categories.map(c => [c, c]))) : "") +
    pick("result", "全部结果", { win_only: "获奖或入选", finalist: "提名或入围", top3: "前三名", mention: "荣誉提及或评审推荐", ranked: "榜单名次" }) + common;
}

function ceremony(d, ed, rows, ctx) {
  const [, sid, year, label, name, date, , status, note, url] = ed;
  const series = d.byId.get(sid);
  const title = sid === "ludum-dare" ? `${label} (${year}) · ${series.name}` : `${label} ${series.name}`;
  const guest = isGuest();
  const works = unique(rows.map(r => WORK_BY_ID.get(r[5])));
  const owned = countOwnedForIds(works.map(w => w.id), getActiveOwnedWorkIds());
  const steam = works.filter(w => w.stAll.length).length;
  const other = works.filter(w => !w.stAll.length && (w.acqMask & otherChannels)).length;
  const count = line(ctx.partial ? "" : fmtNum(rows.length) + " 条记录", works.length && `已建作品页 ${works.length} 部`,
    !guest && works.length && `已拥有 ${owned} 部`, works.length && `Steam 收录 ${steam} 部`, other && `其他平台或渠道 ${other} 部`);
  const detail = line(name !== series.name && name, date);
  const notice = note?.replace(/按 PROJECT\.md 第 \d+ 节/g, "");
  const sources = groupBy(rows, r => r[12] !== url && r[12]);
  const shared = [...sources].filter(([, items]) => items.length >= 4);
  const reference = shared.length === 1 ? shared[0][0] : "";
  const eyebrow = line("历届奖项", year && `${year} 年度`, ed[10] === 0 && status === "partial" ? "" : completeness[status] || status);
  const entryLabel = {
    igf: year >= 2002 && year <= 2026 && "当届报名名单",
    js13k: year >= 2012 && year <= 2026 && "当届参赛名单",
    wodicon: year >= 2009 && year <= 2026 && "当届参赛名单",
    famitsu: year >= 2005 && year <= 2009 && "当届公开票选表",
    bic: year >= 2023 && year <= 2026 && "当届 Steam 专场名单",
    amaze: year >= 2022 && year <= 2026 && "当届提交名单",
    "ludum-dare": ["3", "8", "8_5", "10_5", "36"].includes(ed[0].split(":")[1]) && "当届参赛档案",
  }[sid];
  const entries = entryLabel ? `<a href="${esc(path("pools", { pool: sid === "famitsu" ? "famitsu-ballot" : sid === "bic" ? "bic-steam" : sid + "-entrants", year }))}">${entryLabel}</a>` : "";
  const banner = `<header class="ceremony">
    <p class="eyebrow">${esc(eyebrow)}</p>
    <div class="section-heading"><h2>${esc(title)}</h2>${external(url, url?.includes("wikipedia.org") ? "参考来源" : "来源页面")}${external(reference, "补充来源")}${entries}</div>
    ${detail ? `<p class="ceremony-detail">${esc(detail)}</p>` : ""}${notice ? `<p class="muted">${esc(notice)}</p>` : ""}
    <p class="ceremony-stats">${esc(count)}</p></header>`;
  if (!rows.length && ctx.partial) return banner + page(ctx, rows);
  if (!rows.length) return banner + (ed[10] === 0 && note ? "" : '<p class="notice">暂未找到符合条件的记录.</p>');
  return banner + ballot(d, ed, rows, new Set([url, reference]));
}
function score(raw) {
  const s = String(raw ?? "").trim().replaceAll("％", "%");
  if (!s || s === "NaN") return "";
  return s.replace(/^([+-]?\d+(?:\.\d+)?)\s*(?:点|pts?|points?)?$/i, "$1 分");
}
function nominee(r, shared) {
  const [, , , , kind, wid, title, note, result, place, tied, points, url, , releaseId, revoked, entId] = r;
  const w = WORK_BY_ID.get(wid);
  const entHref = entityRoute(entId);
  const winner = !revoked && results.win_only.includes(result);
  const rank = place ? `第 ${place} 名${tied ? " (并列)" : ""}` : RESULT_LABELS[result] || result;
  const name = w
    ? `<a href="${to("work", wid)}">${esc(w.title)}</a>`
    : entHref ? `<a href="${entHref}">${esc(title)}</a>` : esc(title);
  const dualEnt = w && entHref ? ` <a class="nominee-ent-link" href="${entHref}">${esc(entityLinkLabel(entId, kind, note))} ›</a>` : "";
  const release = releaseId ? ` <a href="${to("release", releaseId)}">参评版本</a>` : "";
  const stores = unique(w?.ownVers.map(v => CATALOG.stores[v[0]]) || []);
  const ownership = stores.length ? "已拥有 " + stores.join(" / ") : w?.borrowedVers.length ? "家庭共享借入" : "";
  const famSlot = !isGuest() && w && !stores.length
    ? `<span class="aw-family-slot" data-family-wid="${esc(wid)}">${renderFamilyPill(getShareableFamilyInfoForWork(w), { inline: true })}</span>`
    : "";
  const sub = line(note || (kind === "work" && w?.dev), ownership);
  const value = score(points);
  return `<div class="nominee-item${winner ? " is-winner" : ""}">
    <div>${winner ? `<strong>${name}</strong>` : name}${famSlot}${dualEnt}${release}${sub ? `<small>${esc(sub)}</small>` : ""}</div>
    <div>${revoked ? "已撤销 · " : ""}${winner ? `<b>${esc(rank)}</b>` : esc(rank)}${value ? `<small>${esc(value)}</small>` : ""}
      ${url && !shared.has(url) ? `<small>${external(url, "来源")}</small>` : ""}</div>
  </div>`;
}
function ballot(d, ed, rows, shared) {
  const ld = ed[1] === "ludum-dare";
  const groups = groupBy(rows, r => {
    if (!ld) return r[3];
    const prefix = r[1].split(" · ")[0];
    return Object.hasOwn(tracks, prefix) ? prefix : "other";
  });
  const labels = ld ? tracks : d.domains;
  const compact = !ld && new Set(rows.map(r => r[1])).size <= 14;
  const card = ([cat, items]) => {
    const label = ld ? cat.replace(/^[^·]+ · /, "") : cat;
    const orig = items[0][2];
    const alt = orig && orig !== "未注明类别" && orig.toLowerCase() !== label.toLowerCase() ? `<small>${esc(orig)}</small>` : "";
    return `<article class="category-card"><h4>${esc(label)}${alt}</h4>${items.map(r => nominee(r, shared)).join("")}</article>`;
  };
  const grid = cards => `<div class="ballot-grid directory">${cards}</div>`;
  const entries = Object.keys(labels).filter(k => groups.has(k)).map(k => [k, [...groupBy(groups.get(k), r => r[1])]]);
  if (compact) return `<section class="block">${grid(entries.flatMap(([, cats]) => cats).map(card).join(""))}</section>`;
  return entries.map(([key, cats]) => `<section class="block domain-section"><h3>${esc(labels[key])}</h3>${grid(cats.map(card).join(""))}</section>`).join("");
}

async function directory(view, d, rows, series = d.series) {
  const guest = isGuest();
  if (!guest && !WORK_BY_ID.size) await bootstrap().catch(() => {});
  const group = groupBy(series, s => d.sectors?.find(g => g.id === s.sector)?.name || RES_GROUP_LABELS[s.group] || names[view]);
  const widIdx = { awards: 5, pools: 6, resources: 9 }[view];
  const yrIdx = { awards: -1, pools: 1, resources: 5 }[view];
  const stats = new Map();
  const useIndexStats = view === "awards" && !Array.isArray(rows);
  for (const s of series) {
    stats.set(s.id, useIndexStats
      ? {
          cnt: s.rec_cnt || 0,
          worksCnt: s.work_cnt || 0,
          works: null,
          y0: s.yr0 ?? Infinity,
          y1: s.yr1 ?? 0,
          eds: s.ed_cnt || 0,
          fullEds: s.full_eds || 0,
          winEds: s.win_eds || 0,
        }
      : { cnt: 0, worksCnt: 0, works: new Set(), y0: Infinity, y1: 0, eds: 0, fullEds: 0, winEds: 0 });
  }

  if (!useIndexStats) {
    if (view === "awards") {
      for (const e of d.editions || []) {
        const st = stats.get(e[1]);
        if (!st) continue;
        st.eds += 1;
        if (e[2]) { st.y0 = Math.min(st.y0, e[2]); st.y1 = Math.max(st.y1, e[2]); }
        if (e[7] === "complete") st.fullEds += 1;
        else if (e[7] === "winners_complete") st.winEds += 1;
      }
    }
    for (const r of rows) {
      const s = sourceOf(view, d, r);
      const st = s && stats.get(s.id);
      if (!st) continue;
      st.cnt += 1;
      const wid = r[widIdx];
      if (wid) st.works.add(wid);
      if (yrIdx >= 0 && r[yrIdx]) {
        st.y0 = Math.min(st.y0, r[yrIdx]);
        st.y1 = Math.max(st.y1, r[yrIdx]);
      }
    }
  }

  const ownedBySeries = new Map();
  if (!guest && useIndexStats) {
    for (const w of mainWorks) {
      if (!w.ownVers?.length) continue;
      for (const sid of w.seriesIds || []) ownedBySeries.set(sid, (ownedBySeries.get(sid) || 0) + 1);
    }
  }
  const ownedSet = getActiveOwnedWorkIds();
  const card = s => {
    const st = stats.get(s.id);
    const workTotal = st.works ? st.works.size : st.worksCnt;
    const ownedCnt = guest ? 0 : (st.works ? countOwnedForIds(st.works, ownedSet) : (ownedBySeries.get(s.id) || 0));
    const spanTxt = Number.isFinite(st.y0) && st.y1
      ? (st.y0 === st.y1 ? `${st.y0} 年` : `${st.y0}–${st.y1}`)
      : "";
    let compBadge = "";
    if (view === "awards" && st.eds) {
      if (st.fullEds === st.eds) compBadge = `<span class="src-badge is-complete">全部完整</span>`;
      else if (st.fullEds > 0) compBadge = `<span class="src-badge">${st.fullEds}/${st.eds} 届完整</span>`;
      else if (st.winEds > 0) compBadge = `<span class="src-badge">获奖名单完整</span>`;
      else compBadge = `<span class="src-badge is-partial">部分收录</span>`;
    }
    const pills = [
      st.eds ? `${st.eds} 届` : "",
      spanTxt,
      `${fmtNum(st.cnt)} 条记录`,
      workTotal ? `${fmtNum(workTotal)} 部作品` : "",
      ownedCnt ? `<span class="src-owned">已拥有 ${fmtNum(ownedCnt)} 部</span>` : "",
    ].filter(Boolean);
    const org = s.organizer || s.creator || "";
    return `<a class="entry source-card" href="${esc(path(view, { [seriesKeys[view]]: s.id }))}">
      <div class="source-top"><strong>${esc(s.name)}</strong>${compBadge}</div>
      ${org ? `<div class="source-org">${esc(org)}</div>` : ""}
      <div class="source-meta">${pills.map(p => p.startsWith("<") ? p : `<span>${esc(p)}</span>`).join("")}</div>
      ${s.desc ? `<p class="source-desc">${esc(s.desc)}</p>` : ""}
    </a>`;
  };

  const totalRows = useIndexStats
    ? series.reduce((sum, s) => sum + (s.rec_cnt || 0), 0)
    : rows.length;
  return `<p class="muted">${series.length} 个来源 · ${fmtNum(totalRows)} 条记录</p>` +
    [...group].map(([name, list]) => section(esc(name), `<div class="directory source-grid">${list.map(card).join("")}</div>`)).join("");
}

function awardWorks(ctx, d, matches) {
  // Unlinked entries have no shared identity. Keep them separate.
  const groups = groupBy(matches, r => r[5] || r);
  const work = rows => {
    const [, , , , , id, title] = rows[0];
    const label = id && !/^work:(proj|ost)-/.test(id) ? `<a href="${to("work", id)}">${esc(title)}</a>` : esc(title);
    const wAw = !isGuest() && id ? WORK_BY_ID.get(id) : null;
    const famSlot = wAw && !wAw.ownVers?.length
      ? `<span class="aw-family-slot" data-family-wid="${esc(id)}">${renderFamilyPill(getShareableFamilyInfoForWork(wAw), { inline: true })}</span>`
      : "";
    const item = r => record("awards", d, r, true, "", ctx);
    const rest = rows.length > 3 ? `<details><summary>其余 ${rows.length - 3} 条记录</summary>${rows.slice(3).map(item).join("")}</details>` : "";
    return `<section class="award-work"><strong>${label}</strong>${famSlot} <small>匹配 ${rows.length} 条</small>${rows.slice(0, 3).map(item).join("")}${rest}</section>`;
  };
  return page(ctx, [...groups.values()], work, "records");
}

function editionYearStrip(ctx, d) {
  const { view, p } = ctx;
  if (view === "awards") {
    const sid = p.get("series");
    if (!sid) return "";
    const eds = (d.editions || []).filter(e => e[1] === sid).sort((a, b) => (b[2] || 0) - (a[2] || 0));
    if (eds.length <= 1) return "";
    const activeEd = p.get("edition") || "";
    const allHref = change(ctx, { edition: null, year: null, category: null });
    const pills = eds.map(e => {
      const lbl = sid === "ludum-dare" ? e[3] : String(e[2]);
      const tip = line(e[4], e[5]);
      const href = change(ctx, { edition: e[0], year: null, category: null });
      return `<a class="edition-pill" href="${esc(href)}"${e[0] === activeEd ? ' aria-current="page"' : ""}${tip ? ` title="${esc(tip)}"` : ""}>${esc(lbl)}</a>`;
    }).join("");
    return `<nav class="edition-strip" aria-label="历届快捷切换"><span class="edition-strip-label">届次</span><a class="edition-pill" href="${esc(allHref)}"${!activeEd ? ' aria-current="page"' : ""}>全部</a>${pills}</nav>`;
  }
  if (view === "pools") {
    const pid = p.get("pool");
    if (!pid) return "";
    const years = unique(d.items.filter(r => d.series[r[0]]?.id === pid && r[1]).map(r => r[1])).sort((a, b) => b - a);
    if (years.length <= 1) return "";
    const activeYr = p.get("year") || "";
    const allHref = change(ctx, { year: null });
    const pills = years.map(y => {
      const href = change(ctx, { year: String(y) });
      return `<a class="edition-pill" href="${esc(href)}"${String(y) === activeYr ? ' aria-current="page"' : ""}>${y}</a>`;
    }).join("");
    return `<nav class="edition-strip" aria-label="年份快捷切换"><span class="edition-strip-label">年份</span><a class="edition-pill" href="${esc(allHref)}"${!activeYr ? ' aria-current="page"' : ""}>全部</a>${pills}</nav>`;
  }
  return "";
}

export function refreshAwardsFamily(main) {
  if (!main) return;
  for (const slot of main.querySelectorAll("[data-family-wid]")) {
    const w = WORK_BY_ID.get(slot.dataset.familyWid);
    slot.innerHTML = w && !w.ownVers?.length
      ? renderFamilyPill(getShareableFamilyInfoForWork(w), { inline: true })
      : "";
  }
}

export async function render(ctx) {
  const { view, p } = ctx;
  if (!p.get("own_state") && p.get("mac") === "1") {
    p.set("own_state", "owned_mac");
    p.delete("mac");
  }
  let d;
  let ed = false;
  if (view === "awards") {
    const idx = await loadAwardsIndex();
    normalizeAwards(idx, p);
    const isOverview = !Array.from(p.keys()).some(k => !["mode", "reg", "page"].includes(k)) && p.get("mode") !== "explorer";
    const isSources = p.get("mode") === "sources" && !p.get("series");
    if (isOverview || isSources) {
      const head = tabs(Object.entries(names), view, "group") + heading(names[view], "", searchInput(p, "搜索收录记录")) +
        `<div class="tools">${fields(view, idx, p, [])}<a href="#${view}">重置</a></div>`;
      if (isSources) {
        const q = tokens(p.get("q"));
        const series = idx.series.filter(s => q.every(t => normSearch(line(s.name, s.short)).includes(t)));
        return head + await directory(view, idx, null, series);
      }
      return head + await directory(view, idx, null);
    }
    const sid = p.get("series");
    if (sid && idx.byId.has(sid)) {
      const shard = await loadAwardsSeries(sid);
      d = { ...idx, editions: shard.editions, records: shard.records };
      ed = normalizeAwards(d, p);
    } else {
      d = await load("awards");
      ed = normalizeAwards(d, p);
    }
  } else {
    d = await load(view);
  }
  const rows = view === "awards" ? awardScope(d, p) : d.items;
  const categories = view === "awards" ? unique(rows.map(r => r[1])).sort(cmpZh) : [];
  if (p.has("category") && !categories.includes(p.get("category"))) p.delete("category");
  const head = tabs(Object.entries(names), view, "group") + heading(names[view], "", searchInput(p, "搜索收录记录")) +
    `<div class="tools">${fields(view, d, p, categories)}<a href="#${view}">重置</a></div>` + editionYearStrip(ctx, d);
  if (!Array.from(p.keys()).some(k => !["mode", "reg", "page"].includes(k)) && p.get("mode") !== "explorer") {
    return head + await directory(view, d, rows);
  }
  const matches = await filteredRows(ctx, d, rows, ed);
  const count = ctx.partial && !matches.length ? "" :
    `<span>${ctx.partial ? "已确认 " : ""}<b data-total="${matches.length}">${fmtNum(matches.length)}</b> 条记录</span>`;
  const totals = `<div class="result-count">${count}</div>`;
  if (ed) return head + (ctx.coverage ? totals : "") + ceremony(d, ed, matches, ctx);
  const s = d.byId.get(p.get(seriesKeys[view]));
  const banner = s ? `<h2>${esc(s.name)}</h2><p class="prose">${renderRichInline(s.desc, s.desc_l)}</p>` : "";
  if (view === "awards" && (p.get("domain") || p.get("result"))) return head + banner + totals + awardWorks(ctx, d, matches);
  return head + banner + totals +
    page(ctx, matches, r => record(view, d, r), "records", view === "awards" ? 45 : 50);
}
