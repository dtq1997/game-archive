import { bootstrap, priceLows, CATALOG, json, WORK_BY_ID } from "../core/data.js";
import { FACET_CHIP_LABELS, SPEC_TAG_INDEX, RES_GROUP_LABELS, RES_ROLE_LABELS, ACQ_STORE_BITS } from "../core/fields.js";
import { esc, external, normSearch, line, RESULT_LABELS, fmtNum, cmpZh, unique } from "../core/format.js";
import { path, to, change } from "../core/router.js";
import { parseFacetsFromParams, priceFilter, workResults } from "../core/filter.js";
import { page, tabs, tokens, section, select, searchInput, heading } from "../components/ui.js";
import { directoryEntry } from "../components/profile.js";

const names = {awards:"历届奖项",pools:"展映选集",resources:"典藏文献"};
const seriesKeys = {awards:"series",pools:"pool",resources:"rseries"};
const results = {win_only:["winner","inductee"],top3:["winner","inductee","runner_up","third_place"],finalist:["finalist"],mention:["honorable_mention","jury_selection"],ranked:["ranked"]};
const completeness = {complete:"名单完整",winners_complete:"获奖名单完整",partial:"收录部分奖项",upcoming:"已公布入围 · 待颁奖"};
const tracks = {"Compo 单人组":"Compo 单人组 (48 小时独立创作)","Jam 团队组":"Jam 团队组 (72 小时开放创作)","Extra 扩展组":"Extra 扩展组",other:"其他组别"};
const otherChannels = ["itch","gog","epic","nintendo_eshop","playstation_store","xbox_store","web_free","mobile","vn_store","ea_app","ubisoft_store"]
  .reduce((mask,k)=>mask|ACQ_STORE_BITS[k],0);

function groupBy(rows,key) {
  const groups = new Map();
  for (const row of rows) {
    const k = key(row);
    if (!k) continue;
    if (!groups.has(k)) groups.set(k,[]);
    groups.get(k).push(row);
  }
  return groups;
}
async function load(view) {
  const d = await json(view);
  d.byId ??= new Map(d.series.map(s=>[s.id,s]));
  return d;
}
function sourceOf(view,d,row) {
  if (view!=="awards") return d.series[row[0]];
  return d.byId.get(d.editions[row[0]][1]);
}
function record(view,d,r,compact=false,releaseId="",ctx=null) {
  const source = sourceOf(view,d,r);
  const ed = view==="awards" && d.editions[r[0]];
  const [wid,title,year,info,remark,url] = ed ?
    [r[5],r[6],ed[2],line(r[1],r[9]&&"第 "+r[9]+" 名",RESULT_LABELS[r[8]],r[15]&&"已撤销"),line(r[7],r[11],r[10]&&"并列"),r[12]||ed[9]] :
    view==="pools" ? [r[6],r[4],r[1],line(r[2],r[3]&&"第 "+r[3]+" 名",r[5]),r[7],r[8]] :
    [r[9],r[10],r[5],line(r[2],r[3],r[4]),r[8],r[6]];
  // Project and soundtrack records have no standalone work page.
  const linked = wid && !/^work:(proj|ost)-/.test(wid);
  const link = linked?`<a href="${to("work",wid)}">${esc(title)}</a>`:esc(title);
  const target = ctx ? change(ctx,{series:source.id,edition:ed[0],year:null}) :
    path(view,{[seriesKeys[view]]:source.id,...(ed?{edition:ed[0]}:{})});
  return `<article class="record"><div><a href="${esc(target)}">${esc(line(source.short||source.name,year))}</a></div>
    <div>${compact?"":`<strong>${link}</strong>`}${esc(info)}${ed && r[14] && !releaseId?` <a href="${to("release",r[14])}">参评版本</a>`:""}${remark?`<small>${esc(remark)}</small>`:""}</div>${external(url,"来源")}</article>`;
}

export async function honors(detail,releaseId="") {
  const [awards,pools] = await Promise.allSettled([
    detail.awards?.length ? load("awards") : null,
    !releaseId && detail.pools?.length ? load("pools") : null
  ]);
  const list = releaseId ? [] : (detail.resources||[]).map(r=>record("resources",{series:CATALOG.res_series},r,true));
  const pool = pools.value;
  if (pool) {
    // Work details condense repeat appearances in polls. Keep each year from the full list.
    pool.byWork ??= groupBy(pool.items,r=>r[6]);
    for (const r of pool.byWork.get(detail.id)||[]) list.push(record("pools",pool,r,true));
  }
  const d = awards.value;
  if (d) for (const i of detail.awards) {
    const r = d.records[i];
    if (r && (!releaseId || r[14]===releaseId)) list.push(record("awards",d,r,true,releaseId));
  }
  const error = (task,name)=>task.status==="rejected" ? `<p role="alert" class="muted">${name}读取失败. ${esc(task.reason.message)}</p>` : "";
  const rest = list.length>5 ? `<details><summary>其余 ${list.length-5} 条记录</summary>${list.slice(5).join("")}</details>` : "";
  return section(releaseId?"本版奖项记录":"荣誉档案",error(awards,"奖项记录")+error(pools,"参展记录")+list.slice(0,5).join("")+rest);
}

function normalizeAwards(d,p) {
  const raw = p.get("edition");
  if (/^(yr:)?\d{4}$/.test(raw)) {
    p.set("year",raw.slice(-4));
    p.delete("edition");
  }
  const series = p.get("series");
  const year = p.get("year");
  if (series && year && !p.has("edition")) {
    const ed = d.editions.find(e=>e[1]===series && e[2]===+year);
    if (ed) p.set("edition",ed[0]);
  }
  const ed = d.editions.find(e=>e[0]===p.get("edition") && (!series || e[1]===series));
  if (ed) {
    p.set("series",ed[1]);
    p.delete("year");
  }
  return ed;
}

// The category menu describes the selected ceremony or domain, before result and ownership filters.
function awardScope(d,p) {
  const series = p.get("series"), year = p.get("year"), edition = p.get("edition");
  const sector = p.get("sector"), domain = p.get("domain");
  if (!series && !year && !edition && !sector && !domain) return d.records;
  const bit = domain?.startsWith("tag:") ? SPEC_TAG_INDEX[domain.slice(4)] : null;
  return d.records.filter(r=>{
    const ed = d.editions[r[0]];
    if (series && ed[1]!==series) return false;
    if (year && ed[2]!==+year) return false;
    if (edition && ed[0]!==edition) return false;
    if (sector && d.byId.get(ed[1]).sector!==sector) return false;
    return Number.isInteger(bit) ? r[13] & (1<<bit) : !domain || r[3]===domain;
  });
}
function poolMatch(row,work,p) {
  if (p.get("year") && +p.get("year")!==row[1]) return false;
  const outcome = p.get("outcome");
  const code = row[9]??(work?1:0);
  if (outcome==="snubbed_linked") return work && code===1;
  if (outcome==="placed") return code===2;
  if (outcome==="linked_any") return work;
  if (outcome==="prototype_only") return !work;
  return true;
}
async function filteredRows(ctx,d,rows,ed) {
  const {view,p} = ctx;
  const search = tokens(p.get("q"));
  const own = p.get("own_state")||"", store = p.get("store")||"", xstore = p.get("xstore")||"";
  const params = new URLSearchParams({own:own==="shareable"?"share_any":own.replace("_mac",""),system:own.endsWith("_mac")?"macOS":"",store,xstore});
  for (const k of ["deal","xdeal","avail","xavail"]) if (p.has(k)) params.set(k,p.get(k));
  const {f} = parseFacetsFromParams("works",params);
  const prices = priceFilter(f);
  const filter = own || store || xstore || prices;
  const history = [...f.deals,...f.xdeals].some(v=>v==="low" || v==="near");
  if (ed || filter || search.length) await Promise.all([bootstrap(),history && priceLows()]);
  const allowUnlinked = view!=="awards" && store==="no_steam" && !own && !xstore && !prices;
  const wid = {awards:5,pools:6,resources:9}[view], series = p.get(seriesKeys[view]);
  const category = p.get("category"), result = p.get("result");
  const accepted = Object.hasOwn(results,result)?results[result]:[result];
  const group = p.get("group"), role = p.get("role");
  const scoped = rows.filter(r=>{
    const source = sourceOf(view,d,r);
    if (series && source.id!==series) return false;
    const w = WORK_BY_ID.get(r[wid]);
    if (view==="awards") {
      if (category && r[1]!==category) return false;
      if (result && (!accepted.includes(r[8]) || r[15])) return false;
    } else if (view==="pools" && !poolMatch(r,r[wid],p)) return false;
    else if (view==="resources" && ((group && source.group!==group) || (role && +role!==r[1]))) return false;
    if (!search.length) return true;
    const hay = normSearch([w?.title,w?.subtitle,source.name,...r].join(" "));
    return search.every(t=>hay.includes(t));
  });
  if (!filter) return scoped;
  // One work can have many nominations. Quote it once, then keep every matching record.
  const works = unique(scoped.map(r=>WORK_BY_ID.get(r[wid])));
  const matching = await workResults(ctx,works,{params,sort:"source"});
  const ids = new Set(matching.items.map(w=>w.id));
  return scoped.filter(r=>ids.has(r[wid]) || (allowUnlinked && !WORK_BY_ID.has(r[wid])));
}

const byName = arr => Object.fromEntries(arr.map(r=>[r.id,r.name]));
function fields(view,d,p,categories) {
  const pick = (k,label,values)=>select(k,label,values,p.get(k));
  const stores = {steam:"Steam",nintendo_eshop:"Nintendo",playstation_store:"PlayStation",gog:"GOG",epic:"Epic Games Store",
    ea_app:"EA app",xbox_store:"Xbox",itch:"itch.io",ubisoft_store:"Ubisoft Connect",no_steam:"无 Steam 版",web_free:"网页版或免费下载",mobile:"iOS / Android",
    nintendo_nso:"Switch 会员库",vn_store:"DLsite / DMM 等商店",steam_lineage:"重制版或续作已在 Steam 上架",retro_archival:"历史老主机"};
  const legacy = p.get("store");
  if (legacy?.startsWith("steam_") && Object.hasOwn(FACET_CHIP_LABELS.deal,legacy.slice(6))) {
    stores[legacy] = "Steam · "+FACET_CHIP_LABELS.deal[legacy.slice(6)];
  }
  const common = pick("store","商店",stores)+pick("own_state","持有状态",{
    owned:"已拥有",unowned:"未拥有",owned_mac:"已拥有 macOS 版",unowned_mac:"未拥有 (支持 macOS)",shareable:"可共享或无 DRM"});
  const series = view==="awards" && p.get("sector") ? d.series.filter(s=>s.sector===p.get("sector")) : d.series;
  const source = pick(seriesKeys[view],"全部来源",byName(series));
  if (view==="resources") return source+pick("group","类别",RES_GROUP_LABELS)+pick("role","收录方式",RES_ROLE_LABELS)+common;
  const years = arr=>pick("year","全部年份",Object.fromEntries(unique(arr).map(y=>[y,y+" 年"])));
  if (view==="pools") return source+years(d.items.map(r=>r[1]))+
    pick("outcome","收录状态",{placed:"获奖或入围",snubbed_linked:"未入围",linked_any:"已有作品页",prototype_only:"仅存参赛或参展记录"})+common;
  const editions = d.editions.filter(e=>p.get("series") ? e[1]===p.get("series") : !p.get("sector") || d.byId.get(e[1]).sector===p.get("sector"));
  const period = p.get("series") ? pick("edition","全部届次",Object.fromEntries(editions.map(e=>
    [e[0],e[1]==="ludum-dare"?e[3]+" ("+e[2]+")":e[3]]))) : years(editions.map(e=>e[2]));
  const domains = {...d.domains,...Object.fromEntries(d.spec_tags.map(t=>["tag:"+t.id,t.name]))};
  return pick("sector","奖项范围",byName(d.sectors))+source+period+pick("domain","全部类别",domains)+
    pick("category",`全部具体奖项 (${categories.length})`,Object.fromEntries(categories.map(c=>[c,c])))+
    pick("result","全部结果",{win_only:"获奖或入选",finalist:"提名或入围",top3:"前三名",mention:"荣誉提及或评审推荐",ranked:"榜单名次"})+common;
}

function ceremony(d,ed,rows,ctx) {
  const [,sid,year,label,name,date,,status,note,url] = ed;
  const series = d.byId.get(sid);
  const title = sid==="ludum-dare" ? `${label} (${year}) · ${series.name}` : `${label} ${series.name}`;
  const works = unique(rows.map(r=>WORK_BY_ID.get(r[5])));
  const owned = works.filter(w=>w.ownVers.length).length;
  const steam = works.filter(w=>w.stAll.length).length;
  const other = works.filter(w=>!w.stAll.length && (w.acqMask & otherChannels)).length;
  const count = line(ctx.partial ? "" : fmtNum(rows.length)+" 条记录",works.length && `共 ${works.length} 部作品`,
    works.length && `已拥有 ${owned} 部`,works.length && `Steam 收录 ${steam} 部`,other && `其他平台或渠道 ${other} 部`);
  const detail = line(name!==series.name && name,date,completeness[status] || status);
  const notice = note?.replace(/按 PROJECT\.md 第 \d+ 节/g,"");
  const sources = groupBy(rows,r=>r[12]!==url && r[12]);
  const shared = [...sources].filter(([,items])=>items.length>=4);
  const reference = shared.length===1 ? shared[0][0] : "";
  const banner = `<header class="ceremony">
    <div class="section-heading"><h2>${esc(title)}</h2>${external(url,url?.includes("wikipedia.org")?"参考来源":"来源页面")}${external(reference,"补充来源")}</div>
    <p>${esc(detail)}</p>${notice?`<p class="muted">${esc(notice)}</p>`:""}
    <p class="muted">${esc(count)}</p></header>`;
  if (!rows.length && ctx.partial) return banner+page(ctx,rows);
  if (!rows.length) return banner+(ed[10]===0 && note ? "" : '<p class="notice">没有符合条件的记录.</p>');
  return banner+ballot(d,ed,rows,new Set([url,reference]));
}
function score(raw) {
  const s = String(raw??"").trim().replaceAll("％","%");
  if (!s || s==="NaN") return "";
  return s.replace(/^([+-]?\d+(?:\.\d+)?)\s*(?:点|pts?|points?)?$/i,"$1 分");
}
function nominee(r,shared) {
  const [,,,,kind,wid,title,note,result,place,tied,points,url,,releaseId,revoked] = r;
  const w = WORK_BY_ID.get(wid);
  const winner = !revoked && results.win_only.includes(result);
  const rank = place ? `第 ${place} 名${tied?" (并列)":""}` : RESULT_LABELS[result] || result;
  const name = w ? `<a href="${to("work",wid)}">${esc(w.title)}</a>` : esc(title);
  const release = releaseId ? ` <a href="${to("release",releaseId)}">参评版本</a>` : "";
  const stores = unique(w?.ownVers.map(v=>CATALOG.stores[v[0]]) || []);
  const ownership = stores.length ? "已拥有 "+stores.join(" / ") : w?.borrowedVers.length ? "家庭共享借入" : "";
  const sub = line(note || (kind==="work" && w?.dev),ownership);
  const value = score(points);
  return `<div class="nominee-item${winner?" is-winner":""}">
    <div>${winner?`<strong>${name}</strong>`:name}${release}${sub?`<small>${esc(sub)}</small>`:""}</div>
    <div>${revoked?"已撤销 · ":""}${winner?`<b>${esc(rank)}</b>`:esc(rank)}${value?`<small>${esc(value)}</small>`:""}
      ${url && !shared.has(url)?`<small>${external(url,"来源")}</small>`:""}</div>
  </div>`;
}
function ballot(d,ed,rows,shared) {
  const ld = ed[1]==="ludum-dare";
  const groups = groupBy(rows,r=>{
    if (!ld) return r[3];
    const prefix = r[1].split(" · ")[0];
    return Object.hasOwn(tracks,prefix)?prefix:"other";
  });
  const labels = ld ? tracks : d.domains;
  const compact = !ld && new Set(rows.map(r=>r[1])).size<=14;
  const card = ([cat,items])=>{
    const label = ld ? cat.replace(/^[^·]+ · /,"") : cat;
    const orig = items[0][2];
    const alt = orig && orig!=="未注明类别" && orig.toLowerCase()!==label.toLowerCase() ? `<small>${esc(orig)}</small>` : "";
    return `<article class="category-card"><h4>${esc(label)}${alt}</h4>${items.map(r=>nominee(r,shared)).join("")}</article>`;
  };
  const grid = cards=>`<div class="ballot-grid directory">${cards}</div>`;
  const entries = Object.keys(labels).filter(k=>groups.has(k)).map(k=>[k,[...groupBy(groups.get(k),r=>r[1])]]);
  if (compact) return `<section class="block">${grid(entries.flatMap(([,cats])=>cats).map(card).join(""))}</section>`;
  return entries.map(([key,cats])=>`<section class="block domain-section"><h3>${esc(labels[key])}</h3>${grid(cats.map(card).join(""))}</section>`).join("");
}
function directory(view,d,rows,series=d.series) {
  const group = groupBy(series,s=>d.sectors?.find(g=>g.id===s.sector)?.name || RES_GROUP_LABELS[s.group] || names[view]);
  const counts = new Map();
  for (const r of rows) {
    const s = sourceOf(view,d,r);
    counts.set(s,(counts.get(s)||0)+1);
  }
  return `<p class="muted">${series.length} 个来源 · ${fmtNum(rows.length)} 条记录</p>`+
    [...group].map(([name,list])=>section(esc(name),`<div class="directory">${list.map(s=>directoryEntry(path(view,{[seriesKeys[view]]:s.id}),s.name,s.organizer||s.creator||"",fmtNum(counts.get(s))+" 条")).join("")}</div>`)).join("");
}

function awardWorks(ctx,d,matches) {
  // Unlinked entries have no shared identity. Keep them separate.
  const groups = groupBy(matches,r=>r[5] || r);
  const work = rows=>{
    const [, , , , ,id,title] = rows[0];
    const label = id && !/^work:(proj|ost)-/.test(id) ? `<a href="${to("work",id)}">${esc(title)}</a>` : esc(title);
    const item = r=>record("awards",d,r,true,"",ctx);
    const rest = rows.length>3 ? `<details><summary>其余 ${rows.length-3} 条记录</summary>${rows.slice(3).map(item).join("")}</details>` : "";
    return `<section class="award-work"><strong>${label}</strong> <small>匹配 ${rows.length} 条</small>${rows.slice(0,3).map(item).join("")}${rest}</section>`;
  };
  return page(ctx,[...groups.values()],work,"records");
}

export async function render(ctx) {
  const {view,p} = ctx;
  const d = await load(view);
  const ed = view==="awards" && normalizeAwards(d,p);
  if (!p.get("own_state") && p.get("mac")==="1") {
    p.set("own_state","owned_mac");
    p.delete("mac");
  }
  const rows = view==="awards" ? awardScope(d,p) : d.items;
  const categories = view==="awards" ? unique(rows.map(r=>r[1])).sort(cmpZh) : [];
  if (p.has("category") && !categories.includes(p.get("category"))) p.delete("category");
  const head = tabs(Object.entries(names),view,"group")+heading(names[view],"",searchInput(p,"搜索收录记录"))+
    `<div class="tools">${fields(view,d,p,categories)}<a href="#${view}">重置</a></div>`;
  if (!Array.from(p.keys()).some(k=>!["mode","reg","page"].includes(k)) && p.get("mode")!=="explorer") {
    return head+directory(view,d,rows);
  }
  if (view==="awards" && p.get("mode")==="sources" && !p.get("series")) {
    const q = tokens(p.get("q"));
    const series = d.series.filter(s=>q.every(t=>normSearch(line(s.name,s.short)).includes(t)));
    const ids = new Set(series.map(s=>s.id));
    return head+directory(view,d,rows.filter(r=>ids.has(d.editions[r[0]][1])),series);
  }
  const matches = await filteredRows(ctx,d,rows,ed);
  const count = ctx.partial && !matches.length ? "" :
    `<span>${ctx.partial?"已确认 ":""}<b data-total="${matches.length}">${fmtNum(matches.length)}</b> 条记录</span>`;
  const totals = `<div class="result-count">${count}</div>`;
  if (ed) return head+(ctx.coverage ? totals : "")+ceremony(d,ed,matches,ctx);
  const s = d.byId.get(p.get(seriesKeys[view]));
  const banner = s?`<h2>${esc(s.name)}</h2><p class="prose">${esc(s.desc)}</p>`:"";
  if (view==="awards" && (p.get("domain") || p.get("result"))) return head+banner+totals+awardWorks(ctx,d,matches);
  return head+banner+totals+
    page(ctx,matches,r=>record(view,d,r),"records",view==="awards"?45:50);
}
