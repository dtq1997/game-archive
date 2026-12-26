import { bootstrap, entity, companies, json, mainWorks, novels, ALL_WORKS, TAXON_BY_ID, GAME_SERIES_LIST, CATALOG } from "../core/data.js";
import { getWorkRankScore } from "../core/scoring.js";
import { esc, normSearch, line } from "../core/format.js";
import { path, to, current } from "../core/router.js";
import { icon, tokens } from "./ui.js";

let index;
function entry(name, alt, url, terms="", weight=0) {
  return {name,alt,url,key:normSearch(name),hay:normSearch([name,alt,terms].join(" ")),weight};
}
let creators;
async function peopleEntries() {
  if (!creators) {
    const {people} = await json("people/index");
    creators = people.map(r=>entry(r[2]||r[1],r[2]?r[1]:r[3],to("person",r[0]),[r[3],...(r[12]||[])].join(" ")));
  }
  return creators;
}
export async function creatorLinks(query) {
  if (!query.trim()) return "";
  const names = await peopleEntries().catch(()=>[]);
  const links = results(names,query,5).map(r=>`<a href="${esc(r.url)}">${esc(r.name)}</a>`);
  return links.length ? `<div class="tag-links creators">匹配创作者 ${links.join("")}</div>` : "";
}
function workEntries(list) {
  return list.filter(w=>!w.isNonGame).map(w=>entry(w.title,line(w.year,w.subtitle),to("work",w.id),w.dev,getWorkRankScore(w)));
}
async function build() {
  const [,rows,co] = await Promise.all([bootstrap(),peopleEntries(),companies()]);
  const works = workEntries(mainWorks);
  const firms = co.rows.map(([id,n,zh])=>entry(zh||n,zh?n:"",to("company",id)));
  const series = GAME_SERIES_LIST.map(s=>entry(s.disp,line(s.orig!==s.disp && s.orig,s.yr0),to("series",s.id),s._search));
  const awards = CATALOG.award_series_list.map(s=>entry(s.name,s.short,path("awards",{series:s.id})));
  const tags = [...TAXON_BY_ID.values()].map(t=>entry(t.nameZh,t.nameEn,to("tag",t.id),[t.shortZh,...t.aliases].join(" ")));
  return {作品:works,创作者:rows,厂商:firms,系列:series,奖项:awards,分类:tags};
}
function results(bucket,query,limit=4) {
  const terms = tokens(query);
  const q = normSearch(query);
  const score = r=>r.key===q || normSearch(r.alt)===q ? 4 : r.key.startsWith(q) ? 3 : r.key.includes(q) ? 2 : 1;
  return bucket.filter(r=>terms.every(t=>r.hay.includes(t))).sort((a,b)=>score(b)-score(a)||b.weight-a.weight).slice(0,limit);
}
export function initSearch() {
  const dialog = document.querySelector("#search");
  dialog.innerHTML = `<div class="dialog-search">${icon("search")}<input type="search" placeholder="搜索游戏档案" aria-label="搜索游戏档案" autocomplete="off" autofocus><button aria-label="关闭搜索">Esc</button></div><div role="listbox" id="hits"></div><div class="keys">↑ ↓　选择　　 ↵　打开</div>`;
  const input = dialog.querySelector("input"), hits = dialog.querySelector("#hits");
  let selected = 0, options = [];
  function mark(scroll=false) {
    options.forEach((a,i)=>a.setAttribute("aria-selected",i===selected));
    if (scroll) options[selected]?.scrollIntoView({block:"nearest"});
    if (options.length) input.setAttribute("aria-activedescendant",options[selected].id);
    else input.removeAttribute("aria-activedescendant");
  }
  let linked, lastQuery, expanded=false, allEntries;
  function update() {
    const q = input.value.trim();
    const active = lastQuery===q && options[selected]?.getAttribute("href");
    lastQuery = q;
    let html = "";
    if (!q) html = '<p class="notice">作品 · 创作者 · 厂商 · 系列 · 奖项 · 分类</p>';
    else if (!index) html = '<p class="notice">正在读取索引…</p>';
    else {
      const groups = Object.entries(index).map(([key,rows])=>[key,results(key==="作品" && expanded ? allEntries : rows,q)]);
      const exact = r=>r.key===normSearch(q) || normSearch(r.alt)===normSearch(q);
      groups.sort((a,b)=>Number(b[1].some(exact))-Number(a[1].some(exact)));
      const person = groups.find(g=>g[0]==="创作者")[1].find(exact);
      if (person && linked?.key!==q) {
        linked = {key:q};
        const id = new URLSearchParams(person.url.split("?")[1]).get("id");
        entity("people",id).then(data=>{
          if (!data || input.value.trim()!==q) return;
          linked = {key:q,作品:data.w.slice(0,4).map(([wid,title,year])=>entry(title,line(person.name,year),to("work",wid))),
            厂商:(data.co||[]).filter(r=>!r[0].startsWith("agent:person:")).slice(0,3).map(([cid,name])=>entry(name,"合作厂商",to("company",cid)))};
          update();
        }).catch(()=>{ if (linked?.key===q) linked=null; });
      }
      for (const [key,items] of groups) {
        const matches = !items.length && linked?.key===q && linked[key] || items;
        if (matches.length) html += `<div role="group" aria-label="${key}"><h3>${key}</h3>${matches.map(r=>
        `<a role="option" href="${esc(r.url)}"><b>${esc(r.name)}</b><small>${esc(r.alt)}</small>${icon("arrow")}</a>`).join("")}</div>`;
      }
    }
    hits.innerHTML = html || '<p class="notice">未找到结果</p>';
    if (!active) hits.scrollTop = 0;
    options = [...hits.querySelectorAll("a")];
    options.forEach((a,i)=>a.id="hit-"+i);
    selected = Math.max(0,options.findIndex(a=>a.getAttribute("href")===active));
    mark(!!active);
  }
  async function open() {
    if (!dialog.open) dialog.showModal();
    input.value = "";
    input.focus();
    update();
    try {
      index ??= await build();
      const {p} = current();
      const includeVN = p.get("vn")==="1" || p.get("scope")==="all" || p.get("kind")==="all_vn";
      if (includeVN && !allEntries) {
        await novels();
        allEntries = index.作品.concat(workEntries(ALL_WORKS.slice(mainWorks.length)));
      }
      expanded = includeVN;
      update();
    }
    catch (error) { hits.innerHTML = `<p class="notice">${esc(error.message)}. 请重新打开搜索.</p>`; }
  }
  input.oninput = update;
  dialog.onclick = e => { if (e.target===dialog || e.target.closest("button,a")) dialog.close(); };
  document.addEventListener("click",e=>{if (e.target.closest("#open-search")) open();});
  document.addEventListener("keydown",e=>{
    if (e.isComposing) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase()==="k") { e.preventDefault(); open(); return; }
    if (dialog.open && e.key==="Escape") { e.preventDefault(); dialog.close(); return; }
    if (!dialog.open || !options.length) return;
    if (e.key==="Enter" && e.target===input) { e.preventDefault(); options[selected].click(); }
    if (["ArrowDown","ArrowUp"].includes(e.key)) {
      e.preventDefault();
      selected = (selected + (e.key==="ArrowDown" ? 1 : -1) + options.length)%options.length;
      mark(true);
    }
  });
}
