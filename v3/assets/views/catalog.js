import { mainWorks, ALL_WORKS, novels, releases, commercialPrices } from "../core/data.js";
import { parseFacetsFromParams, releaseResults } from "../core/filter.js";
import { sortReleases, setSortFilters, rebuildSwitchOrdAnchors } from "../core/sort.js";
import { layoutOf, change } from "../core/router.js";
import { supplement } from "../core/supplement.js";
import { esc } from "../core/format.js";
import { tabs, page, searchInput } from "../components/ui.js";
import { directoryLinks } from "../components/omnisearch.js";
import { filterBar } from "../components/filter_bar.js";
import { workList, releaseCard } from "../components/work_card.js";

export async function render(ctx) {
  const {view,p} = ctx;
  const {f} = parseFacetsFromParams(view,p);
  const vnToggle = view==="works"
    ? `<a class="vn-toggle-pill" aria-pressed="${f.incVn}" href="${esc(change(ctx,{vn:f.incVn?null:"1",scope:null,kind:null}))}" title="切换是否将 5.8 万部视觉小说专库纳入当前列表">含视觉小说</a>`
    : "";
  const title = `<div class="catalog-title"><h1>${view==="works"?"作品目录":"发行版本"}</h1>
    ${tabs([["works","作品"],["releases","发行版本"]],view,"switch")}
    ${vnToggle}
    ${searchInput(p,view==="works"?"搜索作品或开发商":"搜索发行版本")}</div>`;
  if (view==="works") {
    const expanded = f.incVn || f.quals.has("has_desc") || [...f.genres].some(t=>t==="visual_novel" || t.startsWith("vn."));
    if (expanded) await novels();
    const pool = expanded ? ALL_WORKS : mainWorks;
    const [suggestions,list] = await Promise.all([directoryLinks(f.q),workList(ctx,pool,{catalog:true})]);
    return title + suggestions + list;
  }
  const bundles = !f.xstores.has("steam") && (!f.stores.size || f.stores.has("steam"))
    && (!f.rkinds.size || f.rkinds.has("bundle")) && !f.xrkinds.has("bundle") && (!f.prods.size || f.prods.has("comp"));
  const [pool] = await Promise.all([releases(bundles),commercialPrices(ctx,f)]);
  const extra = f.q.trim() ? await supplement(f.q) : {};
  const rows = extra.items?.length ? pool.concat(extra.items) : pool;
  const items = await releaseResults(ctx,f,p,rows);
  setSortFilters(f);
  if (f.sort.startsWith("acq_")) rebuildSwitchOrdAnchors();
  const sorted = sortReleases(items,f.sort,f.batch);
  const exact = extra.exact && sorted.indexOf(extra.exact);
  if (exact>0) sorted.unshift(...sorted.splice(exact,1));
  const warning = extra.incomplete ? '<p class="muted">部分补充目录未能读取.</p>' : "";
  return title + warning + filterBar(ctx,items.length,{unit:"个发行版本",layout:"list"})
    + page(ctx,sorted,r=>releaseCard(r,f.batch),layoutOf(ctx,"list"));
}
