import { TAXON_BY_ID, FACET_BY_ID, TAXON_RELS_BY_ID, TAXON_CHILDREN, resolveTaxonFilterKey, novels, ALL_WORKS } from "../core/data.js";
import { matchesWorkTaxon } from "../core/data.js";
import { esc, fmtNum, normSearch } from "../core/format.js";
import { to, change, path } from "../core/router.js";
import { graphTabs, searchInput, select, heading, tokens, missing, tabs, back, section } from "../components/ui.js";
import { workList } from "../components/work_card.js";
import { render as catalog } from "./catalog.js";

const tagLink = t => t ? `<a href="${to("tag",t.id)}">${esc(t.nameZh)} <small>${fmtNum(t.totalCnt)}</small></a>` : "";
export async function render(ctx) {
  const {id,p} = ctx;
  if (id) {
    const t = TAXON_BY_ID.get(resolveTaxonFilterKey(id));
    if (!t) return missing("taxonomy");
    const params = new URLSearchParams(p);
    params.delete("id");
    if (p.get("tab")==="owned") params.set("own","owned");
    if (p.get("tab")==="awarded") params.set("award","any_award");
    if (p.get("mode")==="offers") {
      params.set("tag",t.id);
      return back("taxonomy","分类目录")+await catalog({view:"releases",p:params});
    }
    if (t.totalCnt>t.mainCnt) await novels();
    const pool = ALL_WORKS.filter(w=>matchesWorkTaxon(w,t.id));
    const links = [TAXON_BY_ID.get(t.parentId),...TAXON_CHILDREN.get(t.id)||[]];
    const rules = [["收录标准",t.criteriaZh],["不收录",t.notIncZh]].filter(([,text])=>text)
      .map(([k,text])=>`<p><b>${k}</b>　${esc(text)}</p>`).join("");
    const notes = (TAXON_RELS_BY_ID.get(t.id)||[]).map(r=>
      `<p>${tagLink(TAXON_BY_ID.get(r.targetId))}　${esc(r.noteZh)}</p>`).join("");
    return back("taxonomy","分类目录")+heading(t.nameZh,"",esc(t.nameEn))+
      `<div class="prose">${t.summaryZh?`<p>${esc(t.summaryZh)}</p>`:""}${rules}${notes}</div><div class="tag-links">${links.map(tagLink).join("")}</div>
      <div class="tools">${tabs([["all","全部收录"],["owned","已收藏"],["awarded","奖项记录"]].map(([k,v])=>[k,v,change(ctx,{tab:k})]),p.get("tab")||"all","switch")}
      ${t.isRelOnly?`<a href="${path("releases",{tag:t.id})}">发行版本 ↗</a>`:""}</div>`+
      await workList(ctx,pool,{params});
  }
  const facets = [...FACET_BY_ID.values()];
  const q = tokens(p.get("q"));
  const sel = select("facet","全部分类",Object.fromEntries(facets.map(f=>[f.id,f.name_zh])),p.get("facet"));
  const groups = facets.filter(f=>!p.get("facet") || f.id===p.get("facet")).map(f=>{
    const tags = [...TAXON_BY_ID.values()].filter(t=>t.facet===f.id && q.every(v=>normSearch([t.id,t.nameZh,t.shortZh,t.nameEn,t.summaryZh,...t.aliases].join(" ")).includes(v)));
    return section(esc(f.name_zh),tags.length?`<div class="tag-links">${tags.map(tagLink).join("")}</div>`:"");
  }).join("");
  return graphTabs("taxonomy")+heading("分类目录",TAXON_BY_ID.size,searchInput(p,"搜索分类"))+sel+(groups||'<p class="notice">未找到分类</p>');
}
