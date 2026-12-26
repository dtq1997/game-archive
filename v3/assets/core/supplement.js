import { release, releaseById, hydrateShardedSteamTuple, json, MULTISTORE_PRICES, fetchJson } from "./data.js";
import { normSearch } from "./format.js";
import { EDGE } from "./regional.js";

// Supplementary search results share the detail index, but never change the unfiltered catalogue.
function storeResult(ms) {
  const store = ms.store || ms.s;
  let extId = String(ms.ext_id || ms.id || "");
  if (!["gog","nintendo_eshop"].includes(store) || !extId) return;
  if (store==="nintendo_eshop" && /^700\d{11}$/.test(extId)) {
    extId = Object.keys(MULTISTORE_PRICES.switch).find(k=>MULTISTORE_PRICES.switch[k].slice(10,15).includes(extId)) || extId;
  }
  const id = store+":"+extId;
  const kind = ms.kind || ms.kd || "game";
  return {id,store,extId,kind:kind==="dlc"?"dlc_minor":kind,name:ms.title||ms.zh||ms.nm||ms.name||extId,
    secName:ms.sec_title,year:ms.yr,saleCode:ms.st??1,systems:ms.systems||ms.sys||[],shareMode:"none",
    workIds:[],allWorks:[],url:ms.url,cov:ms.cov};
}

export async function supplement(query) {
  const q = query.trim();
  const found = new Map();
  let incomplete = false;
  function add(r) {
    if (!r) return;
    if (!releaseById.has(r.id)) {
      r.supplementary = true;
      releaseById.set(r.id,r);
    }
    const existing = releaseById.get(r.id);
    if (existing.isShardedSteam || existing.supplementary) found.set(r.id,existing);
  }
  const numeric = /^[1-9]\d{0,9}$/.test(q);
  if (numeric) {
    const exact = await release("steam:app:"+q);
    if (exact) {
      add(exact);
      return {items:[...found.values()],exact};
    }
  }
  const endpoint = numeric ? "items?ids="+q : "search?"+new URLSearchParams({q});
  const [online,local] = await Promise.allSettled([fetchJson(EDGE+endpoint,3200),numeric?null:json("steam/delisted")]);
  const data = online.value;
  if (data && data.ok!==false) {
    const rows = numeric ? [{...data.items?.[q],appid:q}] : data.items||[];
    for (const r of rows) {
      const aid = Number(r.appid||r.a);
      if (aid && (r.nm||r.zh)) add(hydrateShardedSteamTuple([aid,r.nm,r.zh,r.t,r.st,r.yr,0,r.pm??1,r.f,r.hd]));
    }
    for (const ms of data.multistore_items||[]) add(storeResult(ms));
  } else incomplete = true;
  const terms = normSearch(q).split(/\s+/);
  if (local.status==="rejected") incomplete = true;
  for (const row of local.value?.items||[]) {
    if (found.size>=85) break;
    const name = normSearch(row.slice(0,3).join(" "));
    if (terms.every(t=>name.includes(t))) add(hydrateShardedSteamTuple([...row,0,1]));
  }
  return {items:[...found.values()],incomplete,exact:numeric && releaseById.get("steam:app:"+q)};
}
