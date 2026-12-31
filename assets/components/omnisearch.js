import { bootstrap, entity, matchesWorkSearch, companies, json, mainWorks, novels, ALL_WORKS, TAXON_BY_ID, GAME_SERIES_LIST, CATALOG } from "../core/data.js";
import { getWorkRankScore } from "../core/scoring.js";
import { esc, normSearch, line, companyCountry } from "../core/format.js";
import { path, to, current } from "../core/router.js";
import { coreScore } from "./profile.js";
import { icon, tokens } from "./ui.js";

const directories = {创作者:"people",厂商:"companies",系列:"series",奖项:"awards",分类:"taxonomy",作品:"works"};
function entry(name,url,weight,hint,original="",aliases=[],terms="") {
  const alt = original && original!==name ? original : "";
  return {name,url,weight,hint,alt,aliases,key:normSearch(name),
    hay:normSearch([name,alt,...aliases,terms].filter(Boolean).join(" "))};
}

let creators, firms, series, index;
async function peopleEntries() {
  if (!creators) {
    const [{people,roles},aliases] = await Promise.all([json("people/index"),json("people/aliases")]);
    creators = people.map((r,i)=>entry(r[2]||r[1],to("person",r[0]),coreScore(r)/10+r[10]*(r[14] ? 6 : 1),
      line(roles[r[5][0]]?.[1],r[7]+" 部",r[12]?.[0]),r[1],[r[3],...aliases[i]||[]].filter(Boolean),r[12]?.join(" ")));
  }
  return creators;
}
async function companyEntries() {
  if (!firms) {
    const {rows} = await companies();
    firms = rows.map(r=>entry(r[2]||r[1],to("company",r[0]),r[12]+r[7],
      line(companyCountry(r[4]),r[5]&&r[5]+" 年成立",r[7]+" 部"),r[1]));
  }
  return firms;
}
function seriesEntries() {
  if (!series && GAME_SERIES_LIST.length) {
    series = GAME_SERIES_LIST.filter(s=>s.allWorkSet.size).map(s=>entry(s.disp,to("series",s.id),
      s.allWorkSet.size,line(s.yr0,s.allWorkSet.size+" 部"),s.orig,[s.en,s.ja].filter(Boolean)));
  }
  return series ?? [];
}
function workEntries(list) {
  return list.filter(w=>!w.isNonGame).map(w=>({
    work:w,key:normSearch(w.title),name:w.title,alt:w.subtitle,aliases:[],hint:line(w.year,w.dev)
  }));
}
async function build() {
  const [,people,companies] = await Promise.all([bootstrap(),peopleEntries(),companyEntries()]);
  const tags = [...TAXON_BY_ID.values()].map(t=>entry(t.nameZh,to("tag",t.id),t.totalCnt,
    t.totalCnt+" 部",t.nameEn,[t.shortZh,...t.aliases].filter(Boolean),line(t.id,t.summaryZh)));
  const coverage = new Map();
  for (const w of mainWorks) for (const id of w.seriesIds) coverage.set(id,(coverage.get(id)||0)+1);
  const awards = CATALOG.award_series_list.map(s=>entry(s.name,path("awards",{series:s.id}),
    coverage.get(s.id)||0,s.short,"",[s.short]));
  return {创作者:people,厂商:companies,系列:seriesEntries(),奖项:awards,分类:tags,作品:workEntries(mainWorks)};
}

// Defer lightweight award series index (~35 KB gz) until an award actually matches.
let ceremonies;
function rankAwards(update) {
  ceremonies = json("awards/index").then(data => {
    const byId = new Map((data.series || []).map(s => [s.id, s]));
    CATALOG.award_series_list.forEach(({ id, short }, i) => {
      const s = byId.get(id);
      const count = s?.ed_cnt || 0, total = s?.work_cnt || 0;
      const row = index.奖项[i];
      row.weight = count + total;
      row.hint = line(short, count + " 届", total + " 部");
    });
    update();
  }).catch(() => { ceremonies = null; });
}

function matches(bucket,query) {
  const terms = tokens(query), q = normSearch(query);
  const rows = [];
  for (const item of bucket) {
    if (item.work ? !matchesWorkSearch(item.work,terms) : !terms.every(t=>item.hay.includes(t))) continue;
    const nameHit = terms.every(t=>item.key.includes(t));
    const original = !nameHit && terms.every(t=>normSearch(item.alt).includes(t));
    const alias = !nameHit && !original && item.aliases.find(a=>terms.every(t=>normSearch(a).includes(t)));
    const key = nameHit ? item.key : normSearch(original ? item.alt : alias);
    const rank = key===q ? 5 : key.startsWith(q) && nameHit ? 4 : nameHit ? 3 : original || alias ? 2 : 1;
    const why = original ? "原名 "+item.alt : alias ? "别名 "+alias : "";
    const result = item.work ? {name:item.name,url:to("work",item.work.id),weight:getWorkRankScore(item.work)} : item;
    rows.push({...result,rank,hint:line(why,item.hint)});
  }
  return rows.sort((a,b)=>b.rank-a.rank || b.weight-a.weight);
}

export async function directoryLinks(query) {
  if (!query.trim()) return "";
  const lists = await Promise.all([peopleEntries().catch(()=>[]),companyEntries().catch(()=>[]),seriesEntries()]);
  const links = lists.map((list,i)=>{
    const names = matches(list,query).filter(r=>r.rank>1).slice(0,3);
    return names.length ? `<span>相关${["创作者","厂商","系列"][i]} ${names.map(r=>`<a href="${esc(r.url)}">${esc(r.name)}</a>`).join(" ")}</span>` : "";
  }).join("");
  return links ? `<div class="tag-links creators">${links}</div>` : "";
}

function group(key,rows,q,expanded) {
  if (!rows.length) return "";
  const extra = key==="作品" && expanded ? {vn:1} : key==="系列" ? {scope:"all"} : key==="奖项" ? {mode:"sources"} : {};
  const url = path(directories[key],{q,...extra});
  const footer = rows.length>4 ? `<a role="option" class="all-hits" href="${esc(url)}">查看全部 ${rows.length} 条 →</a>` : "";
  const items = rows.slice(0,4).map(r=>`<a role="option" href="${esc(r.url)}"><b>${esc(r.name)}</b><small>${esc(r.hint)}</small>${icon("arrow")}</a>`).join("");
  return `<div role="group" aria-label="${key}"><h3>${key}</h3>${items}${footer}</div>`;
}

export function initSearch() {
  const dialog = document.querySelector("#search");
  dialog.innerHTML = `<div class="dialog-search">${icon("search")}<input type="search" placeholder="搜索游典" aria-label="搜索游典" autocomplete="off" autofocus><button type="button" aria-label="关闭搜索">Esc</button></div><div role="listbox" id="hits"></div><div class="keys"><span>↑ ↓ 选择</span><span>↵ 打开</span></div>`;
  const input = dialog.querySelector("input"), hits = dialog.querySelector("#hits");
  let selected = 0, options = [], linked, lastQuery, expanded=false, allEntries, loading=false, failed=false;
  function mark(scroll=false) {
    options.forEach((a,i)=>a.setAttribute("aria-selected",i===selected));
    if (scroll) options[selected]?.scrollIntoView({block:"nearest"});
    if (options.length) input.setAttribute("aria-activedescendant",options[selected].id);
    else input.removeAttribute("aria-activedescendant");
  }
  async function includeNovels() {
    if (loading) return;
    loading = true;
    failed = false;
    try {
      await novels();
      allEntries ??= index.作品.concat(workEntries(ALL_WORKS.slice(mainWorks.length)));
      expanded = true;
    } catch { failed=true; }
    finally { loading=false; update(); }
  }
  function related(person,q) {
    linked = {key:q};
    const id = new URLSearchParams(person.url.split("?")[1]).get("id");
    entity("people",id).then(data=>{
      if (!data || input.value.trim()!==q) return;
      linked = {key:q,作品:data.w.slice(0,4).map(([wid,name,year])=>({name,hint:line(person.name,year),url:to("work",wid)})),
        厂商:(data.co||[]).filter(r=>!r[0].startsWith("agent:person:")).slice(0,3).map(([cid,name])=>({name,hint:person.name,url:to("company",cid)}))};
      update();
    }).catch(()=>{ if (linked?.key===q) linked=null; });
  }
  function results(q) {
    const groups = Object.entries(index).map(([key,rows])=>[key,matches(key==="作品" && expanded ? allEntries : rows,q)]);
    const person = groups.find(([key])=>key==="创作者")[1][0];
    if (person?.rank===5 && linked?.key!==q) related(person,q);
    if (!ceremonies && groups.find(([k])=>k==="奖项")[1].length) rankAwards(update);
    const best = rows=>rows[0]?.rank||0;
    groups.sort((a,b)=>best(b[1])-best(a[1]));
    const html = groups.map(([key,items])=>group(key,!items.length && linked?.key===q && linked[key] || items,q,expanded)).join("");
    if (expanded) return html || '<p class="notice">全库未找到结果</p>';
    if (!html && !failed && !loading) includeNovels();
    const hint = failed ? "视觉小说库读取失败, 点击重试" : loading ? "正在检索视觉小说库…" : "同时检索视觉小说库";
    return html+`<button type="button" class="vn-search" ${loading?"disabled":""}>${hint}</button>`;
  }
  function update() {
    const q = input.value.trim();
    const active = lastQuery===q && options[selected]?.getAttribute("href");
    lastQuery = q;
    hits.innerHTML = !q ? '<p class="notice">作品 · 创作者 · 厂商 · 系列 · 奖项 · 分类</p>' :
      !index ? '<p class="notice">正在准备搜索…</p>' : results(q);
    if (!active) hits.scrollTop = 0;
    options = [...hits.querySelectorAll("a")];
    options.forEach((a,i)=>a.id="hit-"+i);
    selected = Math.max(0,options.findIndex(a=>a.getAttribute("href")===active));
    mark(!!active);
  }
  function closeDialog() {
    if (typeof dialog.close === "function") dialog.close();
    else dialog.removeAttribute("open");
  }
  async function open() {
    if (!dialog.open) {
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
    }
    input.value = "";
    input.focus();
    expanded = failed = false;
    update();
    try {
      index ??= await build();
      const {p} = current();
      if (p.get("vn")==="1" || (current().view==="works" && p.get("scope")==="all") || p.get("kind")==="all_vn") await includeNovels();
      update();
    }
    catch (error) { hits.innerHTML = `<p class="notice">${esc(error.message)}. 请重新打开搜索.</p>`; }
  }
  input.oninput = update;
  dialog.onclick = e => {
    if (e.target.closest(".vn-search")) includeNovels();
    else if (e.target===dialog || e.target.closest("button,a")) closeDialog();
  };
  document.addEventListener("click",e=>{if (e.target.closest("#open-search")) open();});
  document.addEventListener("keydown",e=>{
    if (e.isComposing) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase()==="k") { e.preventDefault(); open(); return; }
    if (dialog.open && e.key==="Escape") { e.preventDefault(); closeDialog(); return; }
    if (!dialog.open || !options.length) return;
    if (e.key==="Enter" && e.target===input) { e.preventDefault(); options[selected].click(); }
    if (["ArrowDown","ArrowUp"].includes(e.key)) {
      e.preventDefault();
      selected = (selected + (e.key==="ArrowDown" ? 1 : -1) + options.length)%options.length;
      mark(true);
    }
  });
}
