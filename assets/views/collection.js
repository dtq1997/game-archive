import { CATALOG, COLLECTION, mainWorks, collection, WORK_BY_ID, LIVE, releases, releaseById, commercialPrices } from "../core/data.js";
import { getSyncStamp } from "../core/sync.js";
import { change, layoutOf } from "../core/router.js";
import { releasePriceInfo } from "../core/prices.js";
import { parseFacetsFromParams, priceFilter, releaseResults } from "../core/filter.js";
import { rebuildSwitchOrdAnchors, sortCollection } from "../core/sort.js";
import { esc, fmtNum } from "../core/format.js";
import { workList, releaseCard } from "../components/work_card.js";
import { page, tabs, searchInput, icon } from "../components/ui.js";
import { filterBar } from "../components/filter_bar.js";

function offerRow(o) {
  const [store, kind, name, sec, year, systems, deck, ownSt, shareMode, url, cov, wid, acqAt, acqOrd, acqPrec, edition, id, members, mpPacked, rtaxMask] = o;
  const extId = id?.slice(store.length + 1).replace(/^app:/, "").replace(/^bundle:/, "b:");
  const allWorks = (members?.length ? members : [wid]).map(k => WORK_BY_ID.get(k)).filter(Boolean);
  const live = store === "steam" && LIVE.steam[extId];
  return {
    store, kind, name, secName: sec || edition, year, systems: systems || [], ownSt, shareMode, url, cov, id, acqAt, acqOrd, acqPrec,
    extId, saleCode: releaseById.get(id)?.saleCode ?? null, deck: ["", "playable", "verified"][live?.[3]] || deck, allWorks, primaryWork: WORK_BY_ID.get(wid), mpPacked, rtaxMask,
    spct: live?.[1], scnt: live?.[2], prodFlags: kind.startsWith("dlc") ? 1 : kind === "edition_bundle" ? 4 : 0
  };
}

function matchesCollection(o, p) {
  const kind = p.get("kind"), share = p.get("share") || (p.get("shareable") === "1" && "any"), yr = p.get("acq_year");
  if (kind === "game" ? !["game", "edition_bundle"].includes(o[1]) : kind === "dlc_any" ? !o[1].startsWith("dlc") : kind && kind !== o[1]) return false;
  if (share === "any" ? o[8] === "none" : share && share !== o[8]) return false;
  if (yr === "switch_order") return o[14] === "purchase_order" || (o[0] === "nintendo_eshop" && o[13] != null);
  if (yr === "older") return o[12] && +o[12].slice(0, 4) <= 2017;
  return !yr || (yr === "dated" ? !!o[12] : o[12]?.startsWith(yr));
}

function storeSummaryCards(ctx, owned, offers) {
  const storeGameCounts = new Map();
  const storeOfferCounts = new Map();
  for (const w of owned) {
    const ownStores = new Set(w.ownVers.map(v => v[0]));
    for (const st of ownStores) storeGameCounts.set(st, (storeGameCounts.get(st) ?? 0) + 1);
  }
  for (const o of offers) {
    if (o[7] === "owned") storeOfferCounts.set(o[0], (storeOfferCounts.get(o[0]) ?? 0) + 1);
  }
  const entries = [...storeOfferCounts.entries()].sort((a, b) => b[1] - a[1]);
  if (!entries.length) return "";
  const activeStore = ctx.p.get("store") || "";
  const cards = entries.map(([st, offerCnt]) => {
    const gCnt = storeGameCounts.get(st) ?? 0;
    const isActive = activeStore === st;
    const href = change(ctx, { store: isActive ? null : st, xstore: null });
    const label = COLLECTION?.stores?.[st] || CATALOG.stores[st] || st;
    return `<a class="store-card${isActive ? " is-active" : ""}" href="${esc(href)}"${isActive ? ' aria-current="true"' : ""}>
      <strong>${esc(label)}</strong>
      <span>${fmtNum(gCnt)} 部作品</span>
      <small>共 ${fmtNum(offerCnt)} 条入库记录</small>
    </a>`;
  }).join("");
  return `<div id="coll-store-cards" class="store-cards" aria-label="分平台收藏统计">${cards}</div>`;
}

async function content(ctx, offers) {
  const { p } = ctx;
  const params = new URLSearchParams(p);
  params.delete("kind");
  if (p.has("share")) params.delete("shareable");
  const { f } = parseFacetsFromParams("releases", params);
  f.sort = p.get("sort") || "acq_desc";
  const candidates = offers.filter(o => matchesCollection(o, p));
  await Promise.all([commercialPrices(ctx, f), (priceFilter(f) || f.stores.size || /^(price|disc)/.test(f.sort)) && releases(false)]);
  const list = await releaseResults(ctx, f, params, candidates, offerRow);
  const borrowed = list.filter(o => o[7] === "borrowed_family").length;
  const extra = borrowed ? `<span>自有 ${fmtNum(list.length - borrowed)} 条 · 家庭共享借入 ${fmtNum(borrowed)} 条</span>` : "";
  rebuildSwitchOrdAnchors();
  return filterBar(ctx, list.length, { sort: "acq_desc", layout: "list", unit: "条入库记录", extra }) +
    page(ctx, sortCollection(list, f.sort, f.durs, o => releasePriceInfo(offerRow(o), f.batch)), o => releaseCard(offerRow(o), f.batch), layoutOf(ctx, "list"), 50);
}

export async function render(ctx) {
  const owned = mainWorks.filter(w => w.ownVers.length);
  const mode = ctx.p.get("mode") || "works";
  const offers = await collection();
  const stamp = getSyncStamp() || COLLECTION?.updated || CATALOG.updated;
  const syncBtn = `<button type="button" class="sync-btn" data-live-sync="full">${icon("sync")}<span>同步收藏</span></button>`;
  const storeGrid = mode !== "low" ? storeSummaryCards(ctx, owned, offers) : "";
  const header = `<div class="heading"><h1>个人收藏</h1>${searchInput(ctx.p, "搜索收藏")}</div>
    <div class="stats"><strong>${fmtNum(owned.length)}</strong> 部已拥有作品 <i></i><strong>${fmtNum(offers.length)}</strong> 条入库记录
    <span class="stats-end"><small>更新于 ${esc(stamp)}</small>${syncBtn}</span></div>
    ${storeGrid}
    ${tabs([["works", "按作品", "#collection"], ["offers", "按入库记录", "#collection?mode=offers"], ["low", "未拥有史低", "#collection?mode=low"]], mode, "group")}`;
  if (mode === "offers") return header + await content(ctx, offers);
  if (mode === "low") {
    const p = new URLSearchParams(ctx.p);
    p.set("deal", "low");
    p.set("own", "unowned");
    return header + await workList(ctx, mainWorks.filter(w => !w.ownVers.length), { params: p, layout: "list" });
  }
  return header + await workList(ctx, owned, { collection: true, sort: "acq_desc", layout: "list" });
}
