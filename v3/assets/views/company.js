import { companies, entity, resolveWorks } from "../core/data.js";
import { validCompanyName, esc, companyCountry, companyDates, normSearch, cmpZh, line, external } from "../core/format.js";
import { to, change } from "../core/router.js";
import { connections, directoryEntry, profile } from "../components/profile.js";
import { graphTabs, searchInput, select, page, heading, tokens, missing, back } from "../components/ui.js";
import { workList } from "../components/work_card.js";

function directory(ctx,rows) {
  const {p} = ctx;
  const q = tokens(p.get("q")), type = p.get("type"), cc = p.get("cc");
  const countries = [...new Set(rows.map(r=>r[4]).filter(Boolean))].sort((a,b)=>cmpZh(companyCountry(a),companyCountry(b)));
  const list = rows.filter(r=>{
    if (cc && r[4]!==cc) return false;
    if (["dev","pub","owned"].includes(type) && !r[{dev:8,pub:9,owned:10}[type]]) return false;
    return q.every(t=>normSearch(line(r[1],r[2])).includes(t));
  });
  const sort = p.get("sort");
  if (sort==="count") list.sort((a,b)=>b[7]-a[7]);
  if (sort==="owned") list.sort((a,b)=>b[10]-a[10]);
  if (sort==="year") list.sort((a,b)=>(a[5]||Infinity)-(b[5]||Infinity));
  return graphTabs("companies")+heading("厂商",list.length,searchInput(p,"搜索厂商"))+
    `<div class="tools">${select("type","全部厂商",{dev:"开发商",pub:"发行商",owned:"已收藏作品的厂商"},type)}
    ${select("cc","国家或地区",Object.fromEntries(countries.map(c=>[c,companyCountry(c)])),cc)}
    ${select("sort","排序",{rep:"综合排序",count:"作品数量",owned:"已拥有数量",year:"成立时间"},sort,false)}</div>`+
    page(ctx,list,r=>directoryEntry(to("company",r[0]),r[2]||r[1],r[2]&&r[1],line(companyCountry(r[4]),companyDates(r[5],r[6])),line(r[7]&&r[7]+" 部作品",r[10]&&"已收 "+r[10]+" 部")),"directory");
}

export async function render(ctx) {
  const {id,p} = ctx;
  const index = await companies();
  if (!id) return directory(ctx,index.rows);
  const c = await entity("companies",id);
  if (!c || !validCompanyName(c.n)) return missing("companies");
  const roles = new Map(c.w.map(([wid,bits])=>[wid,bits]));
  const all = await resolveWorks([...roles.keys()]);
  const owned = all.filter(w=>w.ownVers.length).length;
  const mask = {dev:1,pub:2,port:4,local:8}[p.get("duty")];
  const pool = all.filter(w=>!mask || roles.get(w.id)&mask);
  const duties = {dev:"开发",pub:"发行"};
  if (c.w.some(r=>r[1]&4)) duties.port="移植";
  if (c.w.some(r=>r[1]&8)) duties.local="本地化";
  const note = w=>line(...["开发","发行","移植","本地化"].filter((v,i)=>roles.get(w.id)&(1<<i)));
  const {parent,child,from,into} = c.rel || {};
  const active = child?.filter(([k])=>!index.byId.get(k)?.[6]);
  const family = connections("母公司",parent)+connections("旗下子公司",active)+connections("合并自",from)+connections("并入",into);
  const facts = [companyCountry(c.cc),c.fy&&c.fy+" 年成立",c.cy&&c.cy+" 年停业",all.length&&`已收 <b>${owned} / ${all.length}</b> 部`,
    c.qid&&external("https://www.wikidata.org/wiki/"+c.qid,"Wikidata")];
  const header = back("companies","厂商目录")+profile(c.zh||c.n,c.zh&&c.n,facts,family)+connections("合作创作者",c.ppl,"person");
  const links = `<div class="section-heading"><h2>历代作品</h2><a href="${esc(change(ctx,{own:"unowned",deal:"sale"}))}">未收打折作品 ↗</a>
    ${select("duty","全部职责",duties,p.get("duty"))}</div>`;
  return header+(all.length?links+await workList(ctx,pool,{note,sort:"source",source:"代表作优先"}):"");
}
