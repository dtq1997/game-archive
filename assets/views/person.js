import { json, entity, resolveWorks, WORK_BY_ID } from "../core/data.js";
import { esc, departments, RESULT_LABELS, normSearch, unique, line, companyCountry, languageLabel } from "../core/format.js";
import { to, change, path } from "../core/router.js";
import { coreScore, connections, directoryEntry, entityBio, entityMediaSlot, profile, references } from "../components/profile.js";
import { searchInput, select, page, heading, tokens, missing, tabs, section, back } from "../components/ui.js";
import { workList } from "../components/work_card.js";
import { countOwnedForIds } from "../core/overlay.js";
import { getActiveOwnedWorkIds, isGuest, isOwner } from "../core/session.js";

const roleIds = { director: 0, designer: 5, writer: 9, composer: 21, artist: 15, programmer: 18, voice_actor: 25 };
const roleDept = { director: 0, designer: 1, writer: 2, composer: 5, artist: 3, programmer: 4, voice_actor: 5 };
const scopes = { mainstream: "主目录作品", owned: "已拥有", award: "获奖作品" };
const scopeColumn = { mainstream: 1, owned: 2, award: 3 };
function filters(p) {
  const role = p.get("role"), dept = p.get("dept");
  const scope = p.get("scope") === "awarded" ? "award" : p.get("scope");
  return {
    dept: /^[0-6]$/.test(dept) ? dept : "", role: Object.hasOwn(roleIds, role) ? role : "",
    scope: Object.hasOwn(scopes, scope) ? scope : ""
  };
}

// One tuple throughout filtering, ranking and display: works, mainstream,
// owned, winning works, representative title, core contributions.
function project(r, i, { dept, role, scope }, data) {
  const multi = r[16];
  if (dept && !(multi?.[dept] || r[6].includes(+dept))) return;
  const splitRole = role && r[5].length > 1;
  const key = splitRole ? role : multi && dept ? dept : "all";
  const extra = data?.scopes[i]?.[key];
  let stats;
  if (role && dept && roleDept[role] !== +dept) return;
  if (splitRole) {
    const pair = data.by_role[i]?.[role];
    if (!pair) return;
    stats = [pair[0], ...extra.counts, pair[1], extra.core ?? pair[0]];
  } else if (multi && dept) {
    const part = multi[dept];
    stats = [...part, extra?.core ?? part[0]];
  } else {
    if (role && !r[5].includes(roleIds[role])) return;
    stats = [r[7], r[8], r[9], extra?.award ?? r[10], r[12]?.[0], r[14]];
  }
  if (scope) {
    const col = scopeColumn[scope];
    if (!stats[col]) return;
    stats = extra?.[col] || stats;
  }
  if (typeof stats[4] === "number") stats = [...stats.slice(0, 4), data.titles[stats[4]], ...stats.slice(5)];
  return stats;
}

async function directory(ctx, index) {
  const ownerMode = isOwner();
  const { p } = ctx, cls = p.get("cls") || "all", q = tokens(p.get("q"));
  const rawFilter = filters(p);
  const filter = !ownerMode && rawFilter.scope === "owned" ? { ...rawFilter, scope: "" } : rawFilter;
  const { dept, role, scope } = filter;
  const params = Object.fromEntries(Object.entries(filter).filter(([, v]) => v));
  const scoped = !!(dept || role || scope);
  const rawSort = p.get("sort");
  const effSort = !ownerMode && rawSort === "owned" ? "prestige" : rawSort;
  const [data, aliases] = await Promise.all([scoped || ["award", "awards"].includes(effSort) ? json(index.by_role) : null, q.length ? json("people/aliases") : null]);
  const sort = { main: 1, mainstream: 1, count: 0, owned: 2, awards: 3, award: 3 }[effSort];
  const list = [];
  index.people.forEach((r, i) => {
    if ((cls === "core" && !r[14]) || (cls === "va" && !r[15])) return;
    if (q.length && !q.every(t => normSearch([r[1], r[2], r[3], ...aliases[i] || [], ...r[12] || []].join(" ")).includes(t))) return;
    const stats = project(r, i, filter, data);
    if (!stats) return;
    const [n, main, owned, wins, , core] = stats;
    const score = scoped ? core * 4 + main * 6 + (ownerMode ? owned * 4 : 0) + wins * 5 + n : cls === "core" ? coreScore(r) : -i;
    list.push({ r, stats, score });
  });
  list.sort((a, b) => (Number.isInteger(sort) && b.stats[sort] - a.stats[sort]) || b.score - a.score);
  const cat = [["all", "全部创作者"], ["core", "核心主创"], ["va", "配音演出"]];
  const roles = Object.fromEntries(Object.entries(roleIds).map(([v, i]) => [v, index.roles[i][1]]));
  const duty = roles[role] || departments[dept];
  function card({ r, stats }) {
    const [n, , owned, wins, title, , primary] = stats;
    const count = role ? duty + " " + n + " 部" : n + " 部" + (duty || (scope === "owned" ? "已拥有作品" : scopes[scope]) || "作品");
    const lead = duty ? scopes[scope] : line(...(primary != null ? [primary] : r[5].slice(0, 2)).map(i => index.roles[i][1]));
    const ownedTxt = ownerMode && owned > 0 && scope !== "owned" ? "已拥有 " + owned + " 部" : "";
    const winsUnit = scoped || ["award", "awards"].includes(effSort) ? "部" : "次";
    const winsTxt = wins > 0 && scope !== "award" ? "获奖 " + wins + " " + winsUnit : "";
    const repTitles = scoped ? title : unique((r[12] || []).slice(0, 3)).join(" · ");
    const sub = line(r[2] && r[1], companyCountry(r[4]));
    return directoryEntry(path("person", { id: r[0], ...params }), r[2] || r[1], sub, line(lead, count, ownedTxt, winsTxt), repTitles, n !== r[7] ? "共 " + r[7] + " 部" : "");
  }
  const scopeOpts = ownerMode ? scopes : { mainstream: "主目录作品", award: "获奖作品" };
  const sortOpts = ownerMode
    ? { prestige: "综合排序", main: "主目录作品数", count: "作品数量", awards: "获奖作品数", owned: "已拥有数量" }
    : { prestige: "综合排序", main: "主目录作品数", count: "作品数量", awards: "获奖作品数" };
  return heading("创作者", list.length, searchInput(p, "搜索姓名或代表作")) +
    `<div class="tools people-filters">${tabs(cat.map(([v, t]) => [v, t, change(ctx, { cls: v })]), cls, "switch")}
    ${select("dept", "全部部门", departments, dept)}
    ${select("role", "全部职能", roles, role)}
    ${select("scope", "全部范围", scopeOpts, scope)}
    ${select("sort", "排序", sortOpts, effSort, false)}</div>` +
    page(ctx, list, card, "directory");
}

function awards(rows = []) {
  if (!rows.length) return "";
  const list = rows.map(([org, yr, name, result, wid, title, note]) => {
    const work = title && wid ? `<a href="${to("work", wid)}">《${esc(title)}》</a>` : esc(title);
    return `<p>${line(esc(line(yr, org, name, RESULT_LABELS[result] || result)), work, esc(note))}</p>`;
  });
  return `<details class="personal" open><summary>个人奖项 <small>${rows.length}</small></summary>${list.join("")}</details>`;
}
function hasTier(row, tier) {
  const core = row[8].some(r => r[2] <= 1);
  const voice = row[12]?.some(c => c[2] != null && c[2] <= 1);
  return tier === "major" ? core || voice : tier === "core" ? core : tier === "voice_lead" ? voice : true;
}
function credits(row, index, spoilers) {
  const roles = row[8].filter(r => !row[12]?.length || r[0] !== roleIds.voice_actor).map(r => {
    const credit = r[1] === 2 && r[3]?.replace(/^staff: /i, "").replace(/ED lyrics$/i, "片尾曲作词");
    return line(index.roles[r[0]]?.[1], credit, r[4]);
  });
  const cast = (row[12] || []).filter(c => !c[3] || spoilers).map(c => line(c[0] || c[1], index.char_imp[c[2]]?.[1], c[4]?.vl && languageLabel(c[4].vl)));
  return unique([...roles, ...cast]).join(" / ");
}

function timeline(ctx, index, works) {
  const { dept, role, scope } = filters(ctx.p);
  const counts = departments.map((_, i) => works.filter(w => w[8].some(r => r[1] === i)).length);
  const reset = { role: null, scope: null, dept: null };
  const choices = counts.map((n, i) => [String(i), departments[i] + " (" + n + ")", change(ctx, { ...reset, dept: String(i) })]).filter((_, i) => counts[i]);
  choices.sort((a, b) => counts[b[0]] - counts[a[0]]);
  const active = line(role && index.roles[roleIds[role]][1], scopes[scope]);
  const links = [["", "全部 (" + works.length + ")", change(ctx, reset)], ...choices];
  if (active) links.push(["matched", line(departments[dept], active), change(ctx, {})]);
  const pills = choices.length > 1 ? tabs(links, active ? "matched" : dept, "dept-switch switch") :
    active ? `<a class="back" href="${esc(change(ctx, reset))}">${esc(active)} · 显示全部</a>` : "";
  const ownedSet = getActiveOwnedWorkIds();
  const rows = new Map();
  for (const w of works) {
    if (scope === "mainstream" && w[4] || scope === "owned" && !ownedSet.has(w[0]) || scope === "award" && !w[6]) continue;
    const duties = w[8].filter(r => (!dept || r[1] === +dept) && (!role || r[0] === roleIds[role]));
    if (!duties.length) continue;
    const row = w.slice();
    row[8] = duties;
    if (!duties.some(r => r[0] === roleIds.voice_actor)) row[12] = null;
    if (hasTier(row, ctx.p.get("tier"))) rows.set(w[0], row);
  }
  return { pills, rows };
}

export async function render(ctx) {
  const index = await json("people/index");
  const { id, p } = ctx;
  if (!id) return directory(ctx, index);
  const d = await entity("people", id);
  if (!d) return missing("people");
  const label = d.zh || d.n;
  const alt = unique([d.n, d.ja]).filter(n => n !== label).join(" · ");
  const studios = d.co?.filter(r => !r[0].startsWith("agent:person:"));
  const aliases = unique((d.al || []).map(r => r[0])).filter(n => ![label, d.n, d.ja].includes(n));
  const more = aliases.length ? `<details class="personal"><summary>其他署名</summary><p>${esc(aliases.join(", "))}</p></details>` : "";
  const guest = isGuest();
  const owned = countOwnedForIds(d.w.map(r => r[0]), getActiveOwnedWorkIds());
  const media = entityMediaSlot(d.img, d.imgk || "p", label);
  const eyebrow = line("创作者", companyCountry(d.cc));
  const head = profile(label, alt, [companyCountry(d.cc), d.by && d.by + " 年出生", d.dy && d.dy + " 年逝世", d.w.length + " 部作品", !guest && owned > 0 && "已拥有 " + owned + " 部"],
    entityBio(d.bio, d.bio_l) + connections("合作厂商", studios) + more + awards(d.aw), media, { eyebrow, cls: "profile-person" });
  const { pills, rows } = timeline(ctx, index, d.w);
  const pool = await resolveWorks([...rows.keys()]);
  const params = new URLSearchParams(p);
  if (params.get("own") === "mainstream") params.delete("own");
  if (params.get("sort") === "year_asc") params.set("sort", "oldest");
  if (params.get("sort") === "year_desc") params.set("sort", "newest");
  const spoilers = p.get("spoilers") === "1";
  const toggle = [...rows.values()].some(r => r[12]?.some(c => c[3])) ? `<a href="${esc(change(ctx, { spoilers: spoilers ? "" : "1", page: p.get("page") }))}">${spoilers ? "隐藏" : "显示"}剧透角色</a>` : "";
  const tools = `<div class="section-heading"><h2>创作年表</h2>${toggle}${select("tier", "全部职责", { major: "主要创作或主演", core: "核心主创", voice_lead: "主要配音" }, p.get("tier"))}</div>`;
  const works = await workList(ctx, pool.filter(w => p.get("own") !== "mainstream" || !rows.get(w.id)[4]),
    { params, sort: "newest", layout: "list", note: w => credits(rows.get(w.id), index, spoilers) });
  return back("people", "创作者目录") + head + pills + tools + `<div class="person-chronology">${works}</div>` + connections("合作创作者", d.peers || d.co?.filter(r => r[0].startsWith("agent:person:")), "person") + section("外部档案", references(d.ext));
}
