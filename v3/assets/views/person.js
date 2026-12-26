import { json, entity, resolveWorks, WORK_BY_ID } from "../core/data.js";
import { esc, departments, RESULT_LABELS, normSearch, unique, line, companyCountry, languageLabel } from "../core/format.js";
import { to, change } from "../core/router.js";
import { connections, directoryEntry, profile, references } from "../components/profile.js";
import { graphTabs, searchInput, select, page, heading, tokens, missing, tabs, section, back } from "../components/ui.js";
import { workList } from "../components/work_card.js";

function coreScore(r) {
  const ratio = r[14]/(r[7]||1);
  return (r[13]?40:0)+Math.min(r[14],50)*8+Math.min(r[10],60)*6+Math.min(r[8],40)*(ratio>=.4?4:1)+(r[11]?15:0)-(r[15]&&ratio<.25?250:0);
}
function directory(ctx,index) {
  const p = ctx.p, cls=p.get("cls")||"all", dept=p.get("dept"), q=tokens(p.get("q"));
  const scope = {mainstream:8,owned:9,awarded:10}[p.get("scope")];
  const list = index.people.filter(r=>{
    if ((cls==="core" && !r[14]) || (cls==="va" && !r[15]) || (scope && !r[scope])) return false;
    if (dept && !r[6].includes(+dept)) return false;
    return q.every(t=>normSearch([r[1],r[2],r[3],...r[12]||[]].join(" ")).includes(t));
  });
  const sort = {main:8,count:7,owned:9,awards:10}[p.get("sort")];
  if (sort) list.sort((a,b)=>b[sort]-a[sort]);
  else if (cls==="core") list.sort((a,b)=>coreScore(b)-coreScore(a));
  const cat = [["all","全部创作者"],["core","核心主创"],["va","配音演出"]];
  return graphTabs("people")+heading("创作者",list.length,searchInput(p,"搜索姓名或代表作"))+
    `<div class="tools">${tabs(cat.map(([v,t])=>[v,t,change(ctx,{cls:v})]),cls,"switch")}
    ${select("dept","全部职能",departments,dept)}
    ${select("scope","全部范围",{mainstream:"主流作品",owned:"已收藏",awarded:"获奖作品"},p.get("scope"))}
    ${select("sort","排序",{prestige:"综合排序",main:"主流作品数",count:"作品总数",awards:"获奖次数",owned:"已拥有数量"},p.get("sort"),false)}</div>`+
    page(ctx,list,r=>directoryEntry(to("person",r[0]),r[2]||r[1],r[2]&&r[1],line(...r[5].slice(0,2).map(i=>index.roles[i][1]),r[7]+" 部作品"),r[12]?.[0]),"directory");
}
function awards(rows=[]) {
  if (!rows.length) return "";
  const list = rows.map(([org,yr,name,result,wid,title,note])=>{
    const work = title && wid ? `<a href="${to("work",wid)}">《${esc(title)}》</a>` : esc(title);
    return `<p>${line(esc(line(yr,org,name,RESULT_LABELS[result]||result)),work,esc(note))}</p>`;
  });
  return `<details class="personal" open><summary>个人奖项 <small>${rows.length}</small></summary>${list.join("")}</details>`;
}
function hasTier(row,tier) {
  const core = row[8].some(r=>r[2]<=1);
  const voice = row[12]?.some(c=>c[2]!=null && c[2]<=1);
  return tier==="major"?core||voice:tier==="core"?core:tier==="voice_lead"?voice:true;
}
function credits(row,index,spoilers) {
  const roles = row[8].filter(r=>!row[12]?.length || index.roles[r[0]]?.[0]!=="voice_actor").map(r=>line(index.roles[r[0]]?.[1],r[4]));
  const cast = (row[12]||[]).filter(c=>!c[3] || spoilers).map(c=>line(c[0]||c[1],index.char_imp[c[2]]?.[1],c[4]?.vl && languageLabel(c[4].vl)));
  return unique([...roles,...cast]).join(" / ");
}

export async function render(ctx) {
  const index = await json("people/index");
  const {id,p} = ctx;
  if (!id) return directory(ctx,index);
  const d = await entity("people",id);
  if (!d) return missing("people");
  const label = d.zh||d.n;
  const alt = unique([d.n,d.ja]).filter(n=>n!==label).join(" · ");
  const studios = d.co?.filter(r=>!r[0].startsWith("agent:person:"));
  const aliases = unique((d.al||[]).map(r=>r[0])).filter(n=>![label,d.n,d.ja].includes(n));
  const more = aliases.length ? `<details class="personal"><summary>其他署名</summary><p>${esc(aliases.join(", "))}</p></details>` : "";
  const owned = d.w.filter(r=>WORK_BY_ID.get(r[0])?.ownVers.length || r[5]).length;
  const head = profile(label,alt,[companyCountry(d.cc),d.by&&d.by+" 年出生",d.dy&&d.dy+" 年逝世",d.w.length+" 部作品",owned && "已收 "+owned+" 部"],
    connections("合作厂商",studios)+more+awards(d.aw));
  const rows = new Map(d.w.filter(r=>hasTier(r,p.get("tier"))).map(r=>[r[0],r]));
  const pool = await resolveWorks([...rows.keys()]);
  const params = new URLSearchParams(p);
  if (params.get("own")==="mainstream") params.delete("own");
  if (params.get("sort")==="year_asc") params.set("sort","oldest");
  if (params.get("sort")==="year_desc") params.set("sort","newest");
  const spoilers = p.get("spoilers")==="1";
  const toggle = d.w.some(r=>r[12]?.some(c=>c[3])) ? `<a href="${esc(change(ctx,{spoilers:spoilers?"":"1",page:p.get("page")}))}">${spoilers?"隐藏":"显示"}剧透角色</a>`:"";
  const tools = `<div class="section-heading"><h2>创作年表</h2>${toggle}${select("tier","全部职责",{major:"主要创作或主演",core:"核心主创",voice_lead:"主要配音"},p.get("tier"))}</div>`;
  const works = await workList(ctx,pool.filter(w=>p.get("own")!=="mainstream" || !rows.get(w.id)[4]),
    {params,sort:"newest",layout:"list",note:w=>credits(rows.get(w.id),index,spoilers)});
  return back("people","创作者目录")+head+tools+works+connections("合作创作者",d.peers||d.co?.filter(r=>r[0].startsWith("agent:person:")),"person")+section("外部档案",references(d.ext));
}
