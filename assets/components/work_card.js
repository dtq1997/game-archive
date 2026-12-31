import { EDGE } from "../core/regional.js";
import { CATALOG, WORK_BY_ID, fetchJson } from "../core/data.js";
import { activeRegion, REGION_KEYS } from "../core/regions.js";
import { coverUrl, isPortraitHint, monogramText } from "../core/cdn.js";
import { esc, line, acquisition, shortPlatforms, OFFER_KIND_LABELS, SHARE_LABELS } from "../core/format.js";
import { bestPrice, releasePriceInfo, low } from "../core/prices.js";
import { renderPrice, renderNsoPill, storeOfferUrl } from "./price.js";
import { getWorkRatingScore } from "../core/scoring.js";
import { versionAcqSortTuple } from "../core/sort.js";
import { workResults } from "../core/filter.js";
import { path, to, layoutOf } from "../core/router.js";
import { page, icon } from "./ui.js";
import { filterBar } from "./filter_bar.js";
import { formatShareModeLabel, getShareableFamilyInfoForWork, renderFamilyPill } from "../core/family.js";

export function cover(code, title, hero = false) {
  const aid = /^st:([0-9]+)$/.exec(code)?.[1];
  const url = !aid && coverUrl(code, hero ? "hero" : "card");
  return `<span class="cover ${!isPortraitHint(code) ? "wide" : ""}" aria-hidden="true"${aid ? ` data-steam-cover="${aid}"` : ""}>
    <span>${esc(monogramText(title))}</span>${url && /^https:\/\//.test(url) ?
      `<img src="${esc(url)}" alt="" loading="${hero ? "eager" : "lazy"}" referrerpolicy="no-referrer">` : ""}</span>`;
}

// Bare Steam IDs omit the current image path. Resolve one page at a time
// instead of guessing a header URL for every game, including delisted ones.
const headers = new Map();
export async function loadHeaders(main) {
  const nodes = [...main.querySelectorAll("[data-steam-cover]")];
  const ids = [...new Set(nodes.map(el => el.dataset.steamCover))].filter(id => !headers.has(id)).slice(0, 60);
  if (ids.length) {
    try {
      const data = await fetchJson(EDGE + "items?ids=" + ids.join(","), 5500);
      for (const id of ids) {
        const row = data.items?.[id];
        if (row?.hd || row?.st === 1) headers.set(id, coverUrl("st:" + id + (row.hd ? "/" + row.hd : "")));
      }
    } catch (error) { console.warn("Steam 封面路径读取失败", error.message); }
  }
  for (const node of nodes) {
    const url = headers.get(node.dataset.steamCover);
    if (!url || !node.isConnected || node.querySelector("img")) continue;
    const img = new Image();
    img.alt = "";
    img.loading = "lazy";
    img.referrerPolicy = "no-referrer";
    img.src = url;
    node.append(img);
  }
}
document.addEventListener("error", e => {
  if (e.target.matches?.(".cover img, .series-thumb img")) e.target.remove();
}, true);

export const ownedMark = (status) => status === "owned" ? `<span class="owned">${icon("check")}已拥有</span>` : status === "borrowed_family" ? "家庭共享借入" : "";

function playtimeBadge(w) {
  if ((w.ptMode === 1 || w.ptMode === 2 || w.ptMode === 3) && w.ptMain > 0) {
    const h = w.ptMain < 10 ? w.ptMain.toFixed(1).replace(/\.0$/, "") : String(Math.round(w.ptMain));
    return `${h}h`;
  }
  if (w.ptMode === 4 && w.ptBucket > 0) {
    return ["", "<2h", "2–10h", "10–30h", "30–50h", "50h+"][w.ptBucket] || "";
  }
  if (w.ptMode === 5) return "无固定时长";
  return "";
}

function shareBadge(w) {
  if (!w.ownVers?.length) return "";
  if (w.ownVers.some(v => v[2] === "gog_drm_free")) return "无 DRM";
  if (w.ownVers.some(v => v[2] === "steam_family" || v[2] === "switch_virtual_card")) return "可共享";
  return "";
}

function specsRow(w) {
  const parts = [];
  if (w.mc) parts.push(`<span class="spec-score" title="Metacritic 媒体均分">MC ${w.mc}</span>`);
  else if (w.oc) parts.push(`<span class="spec-score" title="OpenCritic 媒体均分">OC ${w.oc}</span>`);
  if (w.spct != null && (w.scnt == null || w.scnt >= 10)) {
    parts.push(`<span class="spec-score" title="Steam 玩家好评率">Steam ${w.spct}%</span>`);
  }
  if (w.vndb && parts.length < 2) {
    parts.push(`<span class="spec-score" title="VNDB 玩家评分">VNDB ${(w.vndb / 100).toFixed(1)}</span>`);
  }
  if (!parts.length) {
    const rating = getWorkRatingScore(w);
    if (rating > 0) parts.push(`<span class="spec-score" title="综合口碑">${rating.toFixed(1)}</span>`);
  }
  const pt = playtimeBadge(w);
  if (pt) parts.push(`<span class="spec-tag" title="参考主线时长">${pt}</span>`);
  if (w.support & 15) {
    const hasAudio = Boolean(w.support & 4);
    parts.push(`<span class="spec-zh" title="${hasAudio ? "支持官方中文及中文配音" : "支持官方中文"}">${hasAudio ? "中文配音" : "中文"}</span>`);
  }
  if (w.deck === "verified") parts.push(`<span class="spec-tag" title="Steam Deck 已验证">Deck ✓</span>`);
  else if (w.deck === "playable") parts.push(`<span class="spec-tag" title="Steam Deck 可玩">Deck</span>`);
  return parts.length ? `<span class="card-specs">${parts.join("")}</span>` : "";
}

function primaryStoreShortcut(w) {
  const st = w.stAll?.find(s => s[5] !== 2 && s[5] !== 4) || w.stAll?.[0];
  if (st) {
    const u = storeOfferUrl("steam", st[0]);
    if (u) return `<a class="card-store-link" href="${esc(u)}" target="_blank" rel="noopener noreferrer" title="打开 Steam 商店页">Steam <span class="price-ext" aria-hidden="true">↗</span></a>`;
  }
  const ms = w.msAll?.find(m => ["nintendo_eshop", "gog"].includes(m[0])) || w.msAll?.[0];
  if (ms) {
    const u = storeOfferUrl(ms[0], ms[1], null, { searchTitle: w.subtitle || w.title });
    const lbl = CATALOG.stores[ms[0]] || ms[0];
    if (u) return `<a class="card-store-link" href="${esc(u)}" target="_blank" rel="noopener noreferrer" title="打开 ${esc(lbl)} 商店页">${esc(lbl)} <span class="price-ext" aria-hidden="true">↗</span></a>`;
  }
  return "";
}

const TROPHY_SVG = `<svg class="ico-trophy" viewBox="0 0 16 16" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 13.5h6M8 10.5v3M4.5 2.5h7v3.8a3.5 3.5 0 0 1-7 0V2.5Z"/><path d="M4.5 4H2.5v1.3a2 2 0 0 0 2 2m7-3.3h2v1.3a2 2 0 0 1-2 2"/></svg>`;

export function workCard(w, result, options = {}) {
  const own = w.ownVers.length > 0;
  const mark = ownedMark(own ? "owned" : w.borrowedVers.length ? "borrowed_family" : "");
  const share = shareBadge(w);
  const acquired = options.collection || result.sort.startsWith("acq");
  const scoped = result.selection.store || result.selection.deal;
  const requested = scoped || options.prices || /^(price|disc)/.test(result.sort);
  const price = !acquired || requested ? result.price(w) : null;
  const showPrice = requested || !own || price?.discPct;
  const versions = result.versions(w);
  const selected = acquired && versionAcqSortTuple(versions, result.sort === "acq_asc" ? "asc" : "desc")[3];
  const shareTag = share ? `<span class="spec-share">${share}</span>` : "";
  const famRec = options.familyMap?.get?.(w.id) || null;
  let status;
  let famStrip = "";
  if (famRec) {
    const copyTag = famRec.nonShareableOnly
      ? `<span class="fam-pill is-nonshareable" title="Steam 商店未开启家庭共享或当前平台不支持共享">不支持家庭共享</span>`
      : `<span class="fam-pill is-copies${famRec.shareableCopies >= 2 ? " is-multi" : ""}">×${famRec.shareableCopies} 份可共享</span>`;
    const recentTag = famRec.hasRecent ? `<span class="fam-pill is-recent">新加</span>` : "";
    const ownerTags = famRec.owners.slice(0, 4)
      .map(o => `<span class="fam-owner-tag${o.isMe ? " is-me" : ""}">${esc(o.isMe ? "我" : o.name)}</span>`)
      .join("") + (famRec.owners.length > 4 ? `<span class="fam-owner-tag">+${famRec.owners.length - 4}</span>` : "");
    const modeTags = famRec.shareModes
      .map(m => `<span class="fam-mode-tag">${esc(formatShareModeLabel(m))}</span>`)
      .join("");
    famStrip = `<span class="fam-card-meta">${ownerTags}${modeTags}</span>`;
    status = `<span class="card-own-line">${copyTag}${recentTag}${own ? mark : ""}</span>`;
  } else {
    const famPill = !own ? renderFamilyPill(getShareableFamilyInfoForWork(w)) : "";
    status = selected
      ? `<span class="card-own-line">${esc(line(CATALOG.stores[selected[0]], acquisition(selected[4], selected[5])))}${shareTag}</span>`
      : `<span class="card-own-line">${mark}${shareTag}${famPill}</span>`;
  }
  const awardBadge = w.wins > 0
    ? `<span class="badge-win" title="获奖 ${w.wins} 次 · 共 ${w.noms} 条荣誉记录">${TROPHY_SVG}<span>${w.wins}</span></span>`
    : w.noms > 0
      ? `<span class="badge-nom" title="共 ${w.noms} 条荣誉记录">入围</span>`
      : "";
  const genresTxt = w.genres.slice(0, 2).join(" / ");
  const platsTxt = shortPlatforms(w.plats.slice(0, 3));
  const extra = options.note?.(w);
  const selection = { ...result.selection };
  if (scoped && price) Object.assign(selection, { store: price.store, offer: price.offerId ?? price.steamId, reg: price.reg });
  const hist = price?.discPct > 0 && price?.finalVal > 0 ? low(price) : null;
  const isHistLow = Boolean(hist && price.finalVal <= hist[0]);
  const priceHtml = showPrice && price
    ? renderPrice(price, { showStore: Boolean(scoped), showOrig: true, histLow: isHistLow, searchTitle: w.subtitle || w.title })
    : (w.nso?.length ? renderNsoPill(w) : primaryStoreShortcut(w));
  const href = path("work", { id: w.id, ...selection });
  return `<article class="card" data-wid="${esc(w.id)}">
    ${cover(w.cov, w.title)}
    <span class="caption">
      <span class="card-name"><strong><a class="card-main-link" href="${esc(href)}">${esc(w.title)}</a></strong>${w.year || awardBadge ? `<span class="card-head-meta">${w.year ? `<span class="card-yr">${w.year}</span>` : ""}${awardBadge}</span>` : ""}</span>
      ${genresTxt || platsTxt ? `<span class="card-meta">${genresTxt ? `<span class="card-genre">${esc(genresTxt)}</span>` : ""}${platsTxt ? `<span class="card-plats">${esc(platsTxt)}</span>` : ""}</span>` : ""}
      ${specsRow(w)}
      ${famStrip}
      ${extra ? `<span class="credit-note">${esc(extra)}</span>` : ""}
    </span>
    <span class="card-foot">${status}<span class="price-wrap">${priceHtml}</span></span></article>`;
}

export function refreshWorkCardsLive(main, ctx = null) {
  if (!main) return;
  const p = ctx?.p;
  const scopedOrRegional = !REGION_KEYS.includes(activeRegion)
    || Boolean(p && (p.get("store") || p.get("xstore") || p.get("deal") || p.get("xdeal") || p.get("avail") || p.get("xavail") || /^(price|disc|acq)/.test(p.get("sort") || "")));
  for (const card of main.querySelectorAll("article.card[data-wid]")) {
    const w = WORK_BY_ID.get(card.dataset.wid);
    if (!w) continue;
    const wrap = card.querySelector(".price-wrap");
    if (wrap && !scopedOrRegional) {
      const own = w.ownVers.length > 0;
      const bp = bestPrice(w);
      const showPrice = !own || bp?.discPct;
      if (showPrice && bp) {
        const hist = bp.discPct > 0 && bp.finalVal > 0 ? low(bp) : null;
        wrap.innerHTML = renderPrice(bp, {
          showStore: false,
          showOrig: true,
          histLow: Boolean(hist && bp.finalVal <= hist[0]),
          searchTitle: w.subtitle || w.title,
        });
      } else {
        wrap.innerHTML = w.nso?.length ? renderNsoPill(w) : primaryStoreShortcut(w);
      }
    }
    const freshSpecs = specsRow(w);
    const specs = card.querySelector(".card-specs");
    if (specs && freshSpecs) {
      specs.outerHTML = freshSpecs;
    } else if (!specs && freshSpecs) {
      const cap = card.querySelector(".caption");
      const extra = cap?.querySelector(".credit-note");
      if (extra) extra.insertAdjacentHTML("beforebegin", freshSpecs);
      else cap?.insertAdjacentHTML("beforeend", freshSpecs);
    }
  }
}

export function refreshWorkCardsFamily(main, ctx = null) {
  if (!main) return;
  if (ctx?.view === "collection" && ctx?.p?.get("mode") === "family") return;
  for (const card of main.querySelectorAll("article.card[data-wid]")) {
    const w = WORK_BY_ID.get(card.dataset.wid);
    const ownLine = card.querySelector(".card-own-line");
    if (!w || !ownLine) continue;
    const existing = ownLine.querySelector(".badge-family");
    const html = w.ownVers.length ? "" : renderFamilyPill(getShareableFamilyInfoForWork(w));
    if (existing && !html) existing.remove();
    else if (existing && html) existing.outerHTML = html;
    else if (!existing && html) ownLine.insertAdjacentHTML("beforeend", html);
  }
}

export function releaseCard(r, batch) {
  const meta = line(CATALOG.stores[r.store], r.year, OFFER_KIND_LABELS[r.kind]);
  const p = releasePriceInfo(r, batch);
  const url = storeOfferUrl(r.store, r.extId, p, { fallbackUrl: r.url, searchTitle: r.primaryWork?.subtitle || r.name });
  const hist = p?.discPct > 0 && p?.finalVal > 0 ? low(p) : null;
  const isHistLow = Boolean(hist && p.finalVal <= hist[0]);
  const priceHtml = renderPrice(p, { url, showOrig: true, histLow: isHistLow })
    || (url ? `<a class="card-store-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(CATALOG.stores[r.store] || "商店")} <span class="price-ext" aria-hidden="true">↗</span></a>` : "");
  const parent = r.primaryWork && r.primaryWork.title !== r.name
    ? `<a class="card-parent-link" href="${to("work", r.primaryWork.id)}">所属作品: ${esc(r.primaryWork.title)}</a>`
    : "";
  const sub = line(shortPlatforms(r.systems), SHARE_LABELS[r.shareMode]);
  return `<article class="card">
    ${cover(r.cov, r.name)}<span class="caption"><strong><a class="card-main-link" href="${to("release", r.id)}">${esc(r.name)}</a></strong><span class="card-meta">${esc(meta)}</span>
    ${sub ? `<small>${esc(sub)}</small>` : ""}${parent}</span>
    <span class="card-foot"><span class="card-own-line">${ownedMark(r.ownSt)} ${esc(acquisition(r.acqAt, r.acqOrd))}</span>${priceHtml ? `<span class="price-wrap">${priceHtml}</span>` : ""}</span></article>`;
}

export async function workList(ctx, pool, options = {}) {
  const result = await workResults(ctx, pool, options);
  const layout = layoutOf(ctx, options.layout);
  const prices = options.prices || result.hasDeal;
  const total = Number.isFinite(options.totalOverride) ? options.totalOverride : result.items.length;
  return filterBar(ctx, total, options) + page(ctx, result.items, w => workCard(w, result, { ...options, prices }), layout, layout === "grid" ? 30 : 24, options.totalOverride ?? null);
}
