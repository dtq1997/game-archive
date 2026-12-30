import { CATALOG, confirmedOffers, resolveWorks, WORK_BY_ID, entity, companies, json, fetchJson, TAXON_BY_NUM, GAME_SERIES_BY_ID, makeReleaseId, ensureSeries, commercialPrices, MULTISTORE_PRICES } from "../core/data.js";
import { detailPrices, EDGE, priceNote } from "../core/regional.js";
import { activeRegion } from "../core/regions.js";
import { getSteamRegionInfo, getMultiStoreOfferInfo, low } from "../core/prices.js";
import { to, change } from "../core/router.js";
import { esc, line, shortPlatforms, REL_LABELS, OFFER_KIND_LABELS, unique, external, fmtNum } from "../core/format.js";
import { cover, ownedMark } from "../components/work_card.js";
import { renderPrice, storeOfferUrl } from "../components/price.js";
import { coverUrl } from "../core/cdn.js";
import { section, missing, detailBack } from "../components/ui.js";
import { renderRichProse } from "../components/profile.js";
import { creditsPanel } from "../components/credits_panel.js";
import { editionMatrix, lowest, priceCell, refreshWorkOfferPrices } from "../components/edition_matrix.js";
import { infobox, needsCompanyIndex } from "../components/infobox.js";
import { workTaxonomyPanel } from "./taxonomy.js";
import { workSpectrumProfile } from "../components/spectrum.js";
import { timeline } from "./series.js";
import { honors } from "./awards.js";
import { isGuest, isOwner, defaultSession } from "../core/session.js";
import { renderWorkCollectionBar } from "../components/account_modal.js";

function firstPlatforms(w, d) {
  if (!w.year) return w.plats;
  const year = String(w.year);
  const first = d.date?.startsWith(year) ? d.date.slice(0, 10) : year;
  if (!d.editions?.length) return unique(d.offers.filter(o => o.role === "base_game" && String(o.year) === year).flatMap(o => o.systems || []));
  const systems = [];
  for (const ed of d.editions || []) {
    const dated = (ed[6] || []).filter(r => r[1]);
    if (dated.length) systems.push(...dated.filter(r => r[1].startsWith(first)).map(r => r[0]));
    else if (ed[2] === "original" && ed[3]?.startsWith(first)) systems.push(...ed[4] || []);
  }
  return unique(systems);
}

function extUrl(d, ...types) {
  for (const t of types) {
    const hit = (d.ext || []).find(r => r[0] === t && /^https?:\/\//i.test(r[2] || ""));
    if (hit) return hit[2];
  }
  return "";
}
function repLink(text, url) {
  if (!text) return "";
  return url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>` : esc(text);
}

function workHeader(w, d, offer) {
  const original = [d.orig, d.en, w.subtitle].find(n => n && n !== w.title);
  const platforms = firstPlatforms(w, d);
  const allTags = (d.tax || []).map(([num, , pri]) => [TAXON_BY_NUM.get(num), pri]).filter(([n]) => n && n.facet === "gameplay");
  allTags.sort((a, b) => Number(Boolean(b[1])) - Number(Boolean(a[1])));
  const leafTags = allTags.map(([n]) => n).filter(t => !allTags.some(([n]) => n.parentId === t.id));
  const links = unique(leafTags).slice(0, 3).map(n => `<a href="${to("tag", n.id)}">${esc(n.shortZh)}</a>`);
  const steamAid = w.stAll.find(s => /^\d+$/.test(String(s[0])))?.[0];
  const steamUrl = extUrl(d, "steam_app") || (steamAid ? `https://store.steampowered.com/app/${steamAid}/` : "");
  const mediaParts = [
    w.mc && repLink("Metacritic " + w.mc, extUrl(d, "metacritic")),
    w.oc && repLink("OpenCritic " + w.oc, extUrl(d, "opencritic")),
  ].filter(Boolean).join(" · ");
  const playerParts = [
    w.spct != null && repLink("Steam " + w.spct + "% 好评", steamUrl),
    w.vndb && repLink("VNDB " + (w.vndb / 100).toFixed(2), extUrl(d, "vndb")),
  ].filter(Boolean).join(" · ");
  const prizes = line(w.wins && w.wins + " 次获奖", w.noms && w.noms + " 条荣誉记录");
  const guest = isGuest();
  const stores = unique(w.ownVers.map(v => CATALOG.stores[v[0]] || (v[0] === "physical" ? "实体版" : v[0])));
  const ownership = guest ? "" : (stores.length ? ownedMark("owned") + " " + esc(stores.join(" / ")) : w.borrowedVers.length ? "家庭共享借入" : "未拥有");
  const price = offer ? `<span>${priceCell(offer, undefined, { showStore: true, hero: true })}</span>` :
    `<span class="hero-best" data-best="${esc(w.id)}">${lowest(w, d.offers)}</span>`;
  const devRec = (d.companies || []).find(r => r[2] & 1);
  const devLead = devRec
    ? `<a href="${to("company", devRec[0])}">${esc(devRec[1])}</a>`
    : esc(d.devs?.[0] || w.dev || "");
  const eyebrow = ["游戏作品", w.year && esc(String(w.year)), devLead].filter(Boolean).join(" · ");
  const heroBgUrl = w.cov && !/^st:([0-9]+)$/.test(w.cov) ? coverUrl(w.cov, "hero") : "";
  const backdrop = heroBgUrl && /^https:\/\//.test(heroBgUrl)
    ? `<div class="hero-backdrop" aria-hidden="true"><img src="${esc(heroBgUrl)}" alt="" loading="eager" decoding="async" referrerpolicy="no-referrer"></div>`
    : "";
  const repItems = [
    mediaParts && `<span>${mediaParts}</span>`,
    playerParts && `<span>${playerParts}</span>`,
    prizes && `<span class="${w.wins ? "rep-honor" : ""}">${esc(prizes)}</span>`,
  ].filter(Boolean).join("");
  const collBar = renderWorkCollectionBar(w.id, defaultSession, { ownedVers: w.ownVers });
  return `<header class="hero${backdrop ? " has-backdrop" : ""}">${backdrop}${cover(w.cov, w.title, true)}<div class="hero-body">
    <p class="eyebrow">${eyebrow}</p>
    <h1>${esc(w.title)}</h1><p class="original">${esc(line(original, w.year, shortPlatforms(platforms)))}</p>
    <div class="hero-tags">${links.join("")}</div>
    <div class="reputation">${repItems}</div>
    <div class="status">${ownership ? `<span>${ownership}</span>` : ""}${price}</div>
    ${collBar}
    </div></header>`;
}

export function related(d) {
  const series = (d.series || []).map(([id, name]) => {
    const s = GAME_SERIES_BY_ID.get(id);
    return s ? `<h3><a href="${to("series", id)}">${esc(name)}</a></h3>${timeline(s, d.id)}` : "";
  });
  const info = new Map((d.rel_works || []).map(r => [r.id, r]));
  const rels = (d.rels || []).map(([id, title, rel, dir]) => {
    const type = REL_LABELS[rel]?.[dir] || ({ spiritual_successor: ["精神前作", "精神续作"], same_universe: ["同一世界观", "同一世界观"] })[rel]?.[dir];
    if (!type) return "";
    const r = info.get(id);
    const extra = line(r?.yr, shortPlatforms(r?.plats), r?.w && "获奖 " + r.w + " 次");
    return `<a class="pair" href="${to("work", id)}"><span>${type}</span>${esc(WORK_BY_ID.get(id)?.title || title)}<small>${esc(extra)}</small></a>`;
  });
  if (d.steam_rel) {
    const [, aid, code, title, state] = d.steam_rel;
    const kind = ({ 1: "重制版", 5: "加强版", 4: "正式版" })[code] || "关联作品";
    rels.push(`<a class="pair" href="${to("release", makeReleaseId("steam", aid))}"><span>Steam ${kind}</span>${esc(title)}${state === 3 ? "<small>即将发售</small>" : ""}</a>`);
  }
  const body = series.join("") + rels.join("");
  return body ? section("系列脉络", body) : "";
}

function addonRow([id, store, kind, name, year, saleCode, status, acq, url]) {
  const rid = makeReleaseId(store, id);
  const storeLbl = CATALOG.stores[store] || store;
  const kindLbl = OFFER_KIND_LABELS[kind] || "";
  const showOwn = isOwner();
  const meta = line(year, storeLbl, kind !== "soundtrack" && kind !== "dlc_substantive" && kindLbl, showOwn ? acq : null);
  const p = store === "steam"
    ? getSteamRegionInfo(id, activeRegion, saleCode || 1)
    : ["gog", "nintendo_eshop"].includes(store)
      ? getMultiStoreOfferInfo(store, id, activeRegion, saleCode || 1)
      : null;
  const href = storeOfferUrl(store, id, p, { fallbackUrl: url, searchTitle: name });
  const hist = p?.discPct > 0 && p?.finalVal > 0 ? low(p) : null;
  const priceHtml = renderPrice(p, {
    url: href,
    showOrig: true,
    histLow: Boolean(hist && p.finalVal <= hist[0]),
    compact: true,
    className: "price addon-price",
  });
  const endLink = priceHtml || (href ? external(href, "商店") : "");
  return `<div class="addon-row"><a class="addon-link" href="${to("release", rid)}"><strong>${esc(name)}</strong><small>${esc(meta)}</small></a><span class="addon-end">${showOwn ? ownedMark(status) : ""}${endLink}</span></div>`;
}

export function addons(d, currentId = "") {
  const items = (d.addons || []).filter(([id, store]) => makeReleaseId(store, id) !== currentId);
  if (!items.length) return "";
  const expansions = [];
  const soundtracks = [];
  const others = [];
  for (const it of items) {
    const k = it[2];
    if (k === "soundtrack") soundtracks.push(it);
    else if (k === "dlc_substantive" || k === "dlc_work" || k === "dlc") expansions.push(it);
    else others.push(it);
  }
  const renderGroup = (label, list, limit) => {
    if (!list.length) return "";
    const visible = list.slice(0, limit).map(addonRow).join("");
    const hidden = list.length > limit
      ? `<details class="addon-more"><summary>展开其余 ${list.length - limit} 项</summary>${list.slice(limit).map(addonRow).join("")}</details>`
      : "";
    return `<div class="addon-group"><h3>${label} <small>${list.length}</small></h3>${visible}${hidden}</div>`;
  };
  const body = renderGroup("扩展内容 DLC", expansions, 8)
    + renderGroup("游戏原声带", soundtracks, 8)
    + renderGroup("其他附加内容", others, 6);
  return section(`附加内容 <small>${items.length}</small>`, body, "addons-block");
}

async function credits(wid) {
  try {
    const data = await entity("credits", wid);
    if (!data || ![data.k, data.c, data.v].some(rows => rows?.length)) return "";
    return creditsPanel(data, await json("people/index"));
  } catch (error) {
    return `<p class="muted" role="alert">制作人员名单暂时无法加载，请稍后刷新重试。</p>`;
  }
}

async function facts(d, w) {
  if (!needsCompanyIndex(d)) return infobox(d, w);
  let index;
  try {
    index = await companies();
  } catch (error) {
    console.warn("厂商链接读取失败", error);
  }
  return infobox(d, w, index);
}

const ccuCache = new Map();

export async function loadWorkCcu(main) {
  const slot = main.querySelector("[data-ccu-aid]");
  if (!slot) return;
  const aid = slot.dataset.ccuAid;
  if (!aid) return;
  const cached = ccuCache.get(aid);
  let ccu = cached && cached.until > Date.now() ? cached.val : undefined;
  if (ccu === undefined) {
    try {
      const data = await fetchJson(`${EDGE}items?ids=${aid}&players=1`, 5500);
      const val = Number(data?.items?.[aid]?.ccu || 0);
      ccu = Number.isFinite(val) ? val : 0;
      ccuCache.set(aid, { val: ccu, until: Date.now() + 300000 });
    } catch {
      return;
    }
  }
  if (ccu > 0 && slot.isConnected) {
    slot.innerHTML = `<span class="live-ccu-badge"><span class="live-ccu-dot"></span>Steam 当前在线 ${fmtNum(ccu)} 人</span>`;
  }
}

function nsoBanner(d, w) {
  const subs = Array.isArray(d.subs) && d.subs.length ? d.subs : null;
  if (!subs) return "";
  const items = subs.map(([kind, consoleName, area, url]) => {
    const tier = ["", "Nintendo Switch Online", "Nintendo Switch Online 扩充包", "Nintendo Switch 2 扩充包"][kind] || "Switch 会员经典库";
    const reg = ["", "欧美地区", "日本地区"][area] || "";
    const txt = line(tier, consoleName, reg);
    return `<span class="nso-item">${esc(txt)}${url ? ` ${external(url, "官方页面")}` : ""}</span>`;
  }).join("");
  return `<div class="nso-banner" aria-label="Switch 会员经典库收录"><strong>Switch 会员经典库</strong><div class="nso-items">${items}</div></div>`;
}

let lastRenderedWork = null;

export async function hydrateWorkMultiStorePrices(main, ctx) {
  const snap = lastRenderedWork;
  if (!snap || !main?.isConnected) return;
  if (MULTISTORE_PRICES?.updated) return;
  if (!snap.d.offers.some(o => o.store === "gog" || o.store === "nintendo_eshop")) return;
  await commercialPrices(ctx);
  if (!main.isConnected || main.dataset.hash !== snap.hash) return;
  refreshWorkOfferPrices(main, snap.w, snap.d);
  const existingNote = main.querySelector(".hero .status .price-note");
  if (existingNote) existingNote.remove();
  priceNote(main, ctx);
}

export async function render(ctx) {
  const { id, p } = ctx;
  const wid = CATALOG.work_redirects[id] || CATALOG.ed_wids[id] || id;
  if (/^work:switch-700[0-9]{11}$/.test(wid)) {
    const rid = makeReleaseId("nintendo_eshop", wid.slice(12));
    return (await import("./release.js")).render({ ...ctx, id: rid });
  }
  const [w] = await resolveWorks([wid]);
  if (!w) {
    const legacy = /^work:(?:(steam|gog)-([1-9][0-9]*)|switch-(?:ns_jp-)?([0-9a-f]{16}|700[0-9]{11}))$/.exec(wid);
    if (!legacy) return missing("works");
    const rid = makeReleaseId(legacy[1] || "nintendo_eshop", legacy[2] || legacy[3]);
    return (await import("./release.js")).render({ ...ctx, id: rid });
  }
  const detail = await entity("works", wid, w.shard);
  if (!detail) return missing("works");
  const d = { ...detail, id: wid };
  d.offers = await confirmedOffers(d);
  const wantsMs = Boolean(p.get("store")?.split(",").some(s => s === "gog" || s === "nintendo_eshop"));
  const [staff, info, awards] = await Promise.all([
    credits(wid),
    facts(d, w),
    honors(d).catch(error => { console.warn("作品奖项加载失败", error); return ""; }),
    detailPrices(ctx, d.offers).catch(error => { console.warn("区域价格加载失败", error); }),
    d.series?.length ? ensureSeries().catch(() => {}) : null,
    wantsMs ? commercialPrices(ctx) : null,
  ]);
  lastRenderedWork = { hash: location.hash, w, d };
  const introText = d.desc || d.origin || "";
  const introLinks = d.desc ? d.desc_l : d.origin_l;
  const intro = introText ? section("作品介绍", renderRichProse(introText, introLinks), "prose") : "";
  const spectrumPanel = workSpectrumProfile(w);
  const taxPanel = workTaxonomyPanel(d, w);
  const stores = p.get("store")?.split(",").filter(Boolean);
  const own = isGuest() ? null : p.get("own");
  const offer = p.get("offer");
  const filtered = Boolean(stores?.length || own || offer);
  const selected = d.offers.filter(o => (!stores?.length || stores.includes(o.store)) &&
    (!offer || String(o.ext) === offer || "b:" + o.ext === offer) &&
    (!own || (o.status === "owned") === (own === "owned")));
  const scoped = filtered && selected.length > 0;
  const matrix = scoped
    ? `<a class="back" href="${esc(change(ctx, { store: null, deal: null, own: null, offer: null }))}">查看全部版本</a>` +
      editionMatrix({ ...d, offers: selected, editions: d.editions?.filter(e => selected.some(o => o.ed_id === e[0])) })
    : (filtered ? `<p class="muted">没有符合当前筛选条件的版本，以下显示全部版本。</p>` : "") + editionMatrix(d);
  const liveSteam = (w.stAll || []).find(s => /^\d+$/.test(String(s[0])) && s[1] !== 2 && s[1] !== 3 && s[5] !== 2 && s[5] !== 4);
  const topBar = `<div class="detail-top-bar">${detailBack()}${liveSteam ? `<span class="live-ccu-slot" data-ccu-aid="${esc(liveSteam[0])}"></span>` : ""}</div>`;
  return topBar + workHeader(w, d, scoped && offer ? selected[0] : null) + nsoBanner(d, w) + `<div class="columns"><div class="reading">
    ${intro}${spectrumPanel}${taxPanel}${matrix}${addons(d)}${staff}${related(d)}${awards}
    </div>${info}</div>`;
}
