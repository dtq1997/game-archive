import { CATALOG, COLLECTION, mainWorks, collection, WORK_BY_ID, LIVE, releases, releaseById, commercialPrices } from "../core/data.js";
import { layoutOf } from "../core/router.js";
import { releasePriceInfo } from "../core/prices.js";
import { parseFacetsFromParams, priceFilter, releaseResults } from "../core/filter.js";
import { rebuildSwitchOrdAnchors, sortCollection } from "../core/sort.js";
import { esc, fmtNum } from "../core/format.js";
import { workList, releaseCard } from "../components/work_card.js";
import { page, tabs, searchInput } from "../components/ui.js";
import { filterBar } from "../components/filter_bar.js";

function offerRow(o) {
  const [store,kind,name,sec,year,systems,deck,ownSt,shareMode,url,cov,wid,acqAt,acqOrd,acqPrec,edition,id,members,mpPacked,rtaxMask] = o;
  const extId = id?.slice(store.length+1).replace(/^app:/,"").replace(/^bundle:/,"b:");
  const allWorks = (members?.length ? members : [wid]).map(k=>WORK_BY_ID.get(k)).filter(Boolean);
  const live = store==="steam" && LIVE.steam[extId];
  return {store,kind,name,secName:sec||edition,year,systems:systems||[],ownSt,shareMode,url,cov,id,acqAt,acqOrd,acqPrec,
    extId,saleCode:releaseById.get(id)?.saleCode ?? null,deck:["","playable","verified"][live?.[3]]||deck,allWorks,primaryWork:WORK_BY_ID.get(wid),mpPacked,rtaxMask,
    spct:live?.[1],scnt:live?.[2],prodFlags:kind.startsWith("dlc")?1:kind==="edition_bundle"?4:0};
}

function matchesCollection(o,p) {
  const kind = p.get("kind"), share=p.get("share") || (p.get("shareable")==="1" && "any"), yr=p.get("acq_year");
  if (kind==="game" ? !["game","edition_bundle"].includes(o[1]) : kind==="dlc_any" ? !o[1].startsWith("dlc") : kind && kind!==o[1]) return false;
  if (share==="any" ? o[8]==="none" : share && share!==o[8]) return false;
  if (yr==="switch_order") return o[14]==="purchase_order" || (o[0]==="nintendo_eshop" && o[13]!=null);
  if (yr==="older") return o[12] && +o[12].slice(0,4)<=2017;
  return !yr || (yr==="dated"?!!o[12]:o[12]?.startsWith(yr));
}
async function content(ctx,offers) {
  const {p} = ctx;
  const params = new URLSearchParams(p);
  params.delete("kind");
  if (p.has("share")) params.delete("shareable");
  const {f} = parseFacetsFromParams("releases",params);
  f.sort = p.get("sort")||"acq_desc";
  const candidates = offers.filter(o=>matchesCollection(o,p));
  await Promise.all([commercialPrices(ctx,f),(priceFilter(f) || f.stores.size || /^(price|disc)/.test(f.sort)) && releases(false)]);
  const list = await releaseResults(ctx,f,params,candidates,offerRow);
  const borrowed = list.filter(o=>o[7]==="borrowed_family").length;
  const extra = borrowed ? `<span>自有 ${fmtNum(list.length-borrowed)} 项 · 家庭借入 ${fmtNum(borrowed)} 项</span>` : "";
  rebuildSwitchOrdAnchors();
  return filterBar(ctx,list.length,{sort:"acq_desc",layout:"list",unit:"条入库内容",extra}) +
    page(ctx,sortCollection(list,f.sort,f.durs,o=>releasePriceInfo(offerRow(o),f.batch)),o=>releaseCard(offerRow(o),f.batch),layoutOf(ctx,"list"),50);
}

export async function render(ctx) {
  const owned = mainWorks.filter(w=>w.ownVers.length);
  const mode = ctx.p.get("mode")||"works";
  const offers = mode==="offers" ? await collection() : null;
  const header = `<div class="heading"><h1>个人收藏</h1>${searchInput(ctx.p,"搜索收藏")}</div>
    <div class="stats"><strong>${fmtNum(owned.length)}</strong> 部已拥有作品 <i></i><strong>${fmtNum(offers?.length ?? CATALOG.stats.public_offers)}</strong> 条入库内容
    <small>收藏快照 ${esc(COLLECTION?.updated || CATALOG.updated)}　<a class="external" href="../index.html#collection" title="在 v2 顶栏点击同步收藏">去 v2 同步收藏 ↗</a></small></div>
    ${tabs([["works","按作品","#collection"],["offers","按入库内容","#collection?mode=offers"],["low","未收史低","#collection?mode=low"]],mode,"group")}`;
  if (mode==="offers") return header+await content(ctx,offers);
  if (mode==="low") {
    const p = new URLSearchParams(ctx.p);
    p.set("deal","low");
    p.set("own","unowned");
    return header + await workList(ctx,mainWorks.filter(w=>!w.ownVers.length),{params:p,layout:"list"});
  }
  return header + await workList(ctx,owned,{collection:true,sort:"acq_desc",layout:"list"});
}
