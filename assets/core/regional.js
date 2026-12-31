import { LIVE, MULTISTORE_PRICES, fetchJson, priceLows } from "./data.js";
import { activeRegion, REGION_META, REGION_KEYS, AMERICAS_SWITCH_CC, PAL_SWITCH_MKTS, SWITCH_NATIVE_REGS, effSteamLiveReg, switchNsuidForMarket } from "./regions.js";
import { fmtNum } from "./format.js";
import { currentQuote, rememberQuote } from "./prices.js";

export const EDGE = "https://game-archive-live.dtq-game-archive.workers.dev/v1/";

function missingStores(f,reg) {
  const stores = [];
  if (!REGION_KEYS.includes(effSteamLiveReg(reg))) stores.push("steam");
  if (!["cn","us"].includes(reg)) stores.push("gog");
  if (SWITCH_NATIVE_REGS.has(reg) && !["hk","jp","us"].includes(reg)) stores.push("nintendo_eshop");
  if (!f) return stores;
  const inc = new Set(f.stores ?? []), exc = new Set(f.xstores ?? []);
  if (inc.delete("no_steam")) exc.add("steam");
  return stores.filter(s => !exc.has(s) && (!inc.size || inc.has(s)));
}

const quoteErrorText = e => (e?.name === "AbortError" || e?.name === "TimeoutError") ? "查询超时" : "网络或服务暂时不可用";
function steamQuote(item,cc) {
  const raw = item?.px?.[cc] ?? item?.p?.[cc];
  if (Array.isArray(raw)) return {st:1,f:raw[0],o:raw[1],d:raw[2],e:raw[3]};
  if (typeof raw==="number") {
    if (raw===0) return {st:0};
    if (raw===2) return {st:1,pk:"noprice"};
    if (raw>0) return {st:1,f:raw===1?0:raw};
  }
  return raw;
}
function offerNsuidForMarket(nsuids, cc) {
  if (!nsuids || !cc) return "";
  const grp = AMERICAS_SWITCH_CC[cc] ? "us" : PAL_SWITCH_MKTS[cc] ? "eu" : cc === "tw" ? "hk" : cc;
  return String(nsuids[cc] || nsuids[grp] || "");
}

async function requestBatch(store,ids,reg,batch,nsuidMap=null) {
  const steam = store==="steam", cc = steam ? effSteamLiveReg(reg) : reg;
  const query = new Map();
  for (const id of ids) {
    if (!batch && currentQuote(store,id,cc)) continue;
    const key = store==="nintendo_eshop" && (offerNsuidForMarket(nsuidMap?.get(id), cc) || switchNsuidForMarket(MULTISTORE_PRICES.switch[id],cc));
    query.set(id,key || id);
  }
  if (!query.size) return;
  const params = new URLSearchParams({cc,ids:[...new Set(query.values())].join(",")});
  if (!steam) params.set("store",store);
  const data = await fetchJson(EDGE+(steam?"items?":"multistore-items?")+params,5500);
  if (!data.ok || !data.items || data.extra_ok===false || data.is_ref_market || (data.market && data.market!==cc)) return;
  if (data.ts && Date.now()/1000-data.ts>300) return;
  for (const [id,key] of query) {
    const item = data.items[key];
    const c = steam ? steamQuote(item,cc) : item;
    if (c?.st==null || c.st===-1 || c.isRefMarket || c.isCatalogFallback || (c.priceReg && c.priceReg!==cc)) continue;
    if (c.nsuid && /^700\d{11}$/.test(key) && String(c.nsuid)!==key) continue;
    if (batch) batch[store].set(id,c);
    else rememberQuote(store,id,cc,c);
  }
}

async function refresh(ctx,batches,reg,batch,nsuidMap=null) {
  const entries = Object.entries(batches).filter(([,ids])=>ids.size);
  if (!entries.length) return;
  const name = REGION_META[reg].name;
  ctx.pending?.("正在查询"+name+"商店报价…");
  const outcome = await Promise.allSettled(entries.map(([store,ids])=>requestBatch(store,ids,reg,batch,nsuidMap)));
  const error = outcome.find(r=>r.status==="rejected")?.reason;
  if (batch) {
    if (error) ctx.priceError = quoteErrorText(error);
    return;
  }
  let available=0, requested=0;
  for (const [store,ids] of entries) {
    const cc = store==="steam" ? effSteamLiveReg(reg) : reg;
    for (const id of ids) {
      requested++;
      if (currentQuote(store,id,cc)) available++;
    }
  }
  ctx.coverage = available
    ? name+"商店已返回 "+available+" / "+requested+" 项报价."
    : name+"暂未获取到商店报价"+(error?" ("+quoteErrorText(error)+")":"")+", 该区价格可能不全.";
}

export async function refreshRegionalDetailPrices(ctx, offers) {
  const region = activeRegion;
  const batches = Object.fromEntries(missingStores(null, region).map(s => [s, new Set()]));
  const nsuidMap = new Map();
  for (const { store, ext, rid, nsuids } of offers) {
    const ids = batches[store];
    if (!ids || !ext || ids.size >= (store === "steam" ? 4 : 6)) continue;
    const key = rid?.startsWith("steam:bundle:") ? "b:" + rid.slice(13) : String(ext);
    ids.add(key);
    if (store === "nintendo_eshop" && nsuids) nsuidMap.set(key, nsuids);
  }
  await refresh(ctx, batches, region, null, nsuidMap);
}

export async function detailPrices(ctx, offers) {
  await Promise.all([
    refreshRegionalDetailPrices(ctx, offers),
    offers.some(o => o.store === "steam") && priceLows().catch(() => { ctx.historyError = "史低记录暂时无法加载."; }),
  ]);
}

// Keep progress for paging and returning from details, within the quote lifetime.
const lists = new Map();
export async function cataloguePrices(ctx,f,candidates) {
  const region = activeRegion;
  const stores = missingStores(f,region);
  if (!stores.length && !ctx.priceWarning) { f.batch = {}; return; }
  const p = new URLSearchParams(ctx.p);
  for (const k of ["page","layout","reg"]) p.delete(k);
  p.sort();
  const key = ctx.view+"?"+region+"&"+p;
  for (const [k,list] of lists) if (list.until<=Date.now()) lists.delete(k);
  const previous = lists.get(key);
  const batch = previous?.batch || Object.fromEntries(stores.map(s=>[s,new Map()]));
  f.batch = batch;
  const requests = Object.fromEntries(stores.map(s=>[s,new Set()]));
  const retry = ctx.priceAction==="retry";
  const fetchMore = !previous || ctx.priceAction==="next";
  for (const [store,raw] of candidates()) {
    const ids = requests[store];
    if (!ids || !raw) continue;
    const id = String(raw), seen = batch[store].has(id);
    if (seen && (!retry || batch[store].get(id))) continue;
    if (ids.has(id)) continue;
    if (ids.size < (store==="steam"?60:12) && (seen ? retry : fetchMore)) ids.add(id);
    else if (!seen) {
      ctx.morePrices = true;
      if (stores.length===1) break;
    }
  }
  for (const store of stores) for (const id of requests[store]) batch[store].set(id,null);
  await refresh(ctx,requests,region,batch);
  lists.set(key,{batch,until:previous?.until || Date.now()+300000});
  let returned = 0, requested = 0;
  for (const store of stores) for (const quote of batch[store].values()) {
    requested++;
    if (quote) returned++;
  }
  if (!requested) return;
  ctx.coverage = REGION_META[region].name+"商店"+(returned ? "已返回 "+fmtNum(returned)+" 项报价." :
    "暂无报价"+(ctx.priceError ? " ("+ctx.priceError+")" : "")+".");
  ctx.retryPrices = returned < requested;
}

export function candidateCoverage(ctx,total,unknown,unit) {
  if (!ctx.coverage && !ctx.priceWarning) return;
  ctx.partial = unknown > 0;
  if (!ctx.partial) ctx.morePrices = ctx.retryPrices = false;
  const noun = unit === "部" ? "部作品" : unit === "条" ? "条记录" : "个版本";
  ctx.coverage = (total===unknown && ctx.coverage ? ctx.coverage+" " : REGION_META[activeRegion].name+"区 ") +
    "已核实 "+fmtNum(total-unknown)+" / "+fmtNum(total)+" "+noun+".";
}

export function priceNote(main,ctx) {
  const count = main.querySelector(".result-count");
  const target = count || main.querySelector(".hero .status");
  if (!target) return;
  const selected = ctx.p.get("store");
  const store = ["steam","gog","nintendo_eshop"].includes(selected) ? selected :
    main.querySelector(".infobox [data-quote]")?.dataset.quote.split(":")[0];
  const catalogue = count && (ctx.priceFiltered || main.querySelector(".card .price:not(:empty)"));
  const snapshots = [];
  if (LIVE?.updated_at && ((catalogue && (!store || store==="steam") && (!ctx.coverage || REGION_KEYS.includes(activeRegion))) || (!count && store==="steam" && !ctx.coverage)))
    snapshots.push("Steam "+LIVE.updated_at.slice(0,10));
  if (MULTISTORE_PRICES?.updated && !ctx.coverage && (catalogue && !store || (!count || catalogue) && ["gog","nintendo_eshop"].includes(store)))
    snapshots.push((store ? (store==="gog"?"GOG ":"Switch ") : "GOG / Switch ")+MULTISTORE_PRICES.updated);
  const dates = snapshots.length ? "价格记录日期: "+snapshots.join(" · ") : "";
  const text = [ctx.coverage,ctx.priceWarning,ctx.historyError,dates].filter(Boolean).join(" ");
  if (!text) return;
  const note = document.createElement("small");
  note.className = "price-note muted";
  note.textContent = text;
  if (ctx.morePrices || (ctx.retryPrices && !main.querySelector("#retry"))) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.prices = ctx.morePrices ? "next" : "retry";
    button.textContent = ctx.morePrices ? "继续查询下一批" : "重新查询";
    note.append(button);
  }
  target.append(note);
}

export function upsertPriceNote(main, ctx) {
  if (!main) return;
  for (const old of main.querySelectorAll(".result-count > .price-note, .hero .status > .price-note")) old.remove();
  priceNote(main, ctx);
}
