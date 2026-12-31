import { CATALOG, LIVE, WORK_BY_ID, MULTISTORE_PRICES, PRICE_LOWS, STORE_MIN_LAUNCH_YEAR, fetchJson } from "../core/data.js";
import { activeRegion, GLOBAL_REGIONS_LIST, REGION_META, REGION_KEYS, AMERICAS_SWITCH_CC, PAL_SWITCH_MKTS, switchNsuidForMarket, STEAM_NATIVE_REGS, SWITCH_NATIVE_REGS } from "../core/regions.js";
import { getSteamRegionInfo, getMultiStoreOfferInfo, low, bestPrice, rememberMarkets, recentMarkets } from "../core/prices.js";
import { esc, line, shortPlatforms, languages, unique, fmtRegPrice, external, acquisition, SHARE_LABELS } from "../core/format.js";
import { EDGE } from "../core/regional.js";
import { to } from "../core/router.js";
import { section } from "./ui.js";
import { renderRichInline } from "./profile.js";
import { ownedMark } from "./work_card.js";
import { renderPrice, storeOfferUrl, switchShopUrl, priceAmountParts } from "./price.js";
import { isGuest } from "../core/session.js";

const states = { locked: "锁区", delisted: "已下架", upcoming: "即将发行", retail_only: "仅实体版", unindexed: "未收录" };
const statusCode = { live: 1, delisted: 2, upcoming: 3, cn_locked: 4, retail_only: 5 };
const supported = ["steam", "gog", "nintendo_eshop"];
const ext = o => o.rid?.startsWith("steam:bundle:") ? "b:" + o.rid.slice(13) : o.ext;
function quote(o, reg = activeRegion) {
  const code = o.saleCode || statusCode[o.sale] || 1;
  return o.store === "steam" ? getSteamRegionInfo(ext(o), reg, code) : getMultiStoreOfferInfo(o.store, ext(o), reg, code);
}

function offerUrl(o, p, reg = null) {
  return storeOfferUrl(o.store, ext(o), p, {
    fallbackUrl: o.url,
    nsuids: o.nsuids,
    reg: reg || p?.priceReg || p?.reg || activeRegion,
    ccParam: o.store === "steam" && reg ? reg : "",
  });
}
function quickValHtml(p) {
  const parts = priceAmountParts(p, { statusFallback: true });
  if (!parts) return "";
  if (!parts.priced) return `<span class="price-status">${esc(parts.label)}</span>`;
  return `${parts.isSale ? `<span class="price-disc">−${parts.discPct}%</span>` : ""}<span class="price-amt${parts.isFree ? " is-free" : ""}">${esc(parts.finalStr)}</span>`;
}
export function priceCell(o, p = quote(o), opts = {}) {
  const hist = !opts.hideLow && p?.discPct > 0 && p?.finalVal > 0 ? low(p) : null;
  const isLow = Boolean(hist && p.finalVal <= hist[0]);
  const html = renderPrice(p, {
    url: offerUrl(o, p),
    showStore: Boolean(opts.showStore),
    showOrig: true,
    histLow: isLow,
    statusFallback: true,
    hero: Boolean(opts.hero),
  });
  return `<span data-quote="${esc(o.store + ":" + ext(o))}"${opts.hero ? ' data-quote-hero="1"' : ""}${opts.showStore ? ' data-quote-store="1"' : ""}${opts.hideLow ? ' data-quote-nolow="1"' : ""}>${html}</span>`;
}
export function lowest(w, offers = null) {
  const p = bestPrice(w);
  if (!p) return "";
  const matched = Array.isArray(offers) ? offers.find(o => o.store === p.store && String(ext(o)) === String(p.offerId || p.steamId || "")) : null;
  const hist = p.discPct > 0 && p.finalVal > 0 ? low(p) : null;
  const isLow = Boolean(hist && p.finalVal <= hist[0]);
  const pill = renderPrice(p, {
    url: matched ? offerUrl(matched, p) : "",
    showStore: true,
    showOrig: true,
    histLow: isLow,
    hero: true,
    searchTitle: w.subtitle || w.title,
  });
  return `最低价 ${pill}`;
}
function updatePrices(o, root = document) {
  const selected = o.store + ":" + ext(o);
  const p = quote(o);
  const histAny = low(p);
  for (const el of root.querySelectorAll("[data-quote]")) {
    if (el.dataset.quote !== selected) continue;
    const hist = el.dataset.quoteNolow !== "1" && p?.discPct > 0 && p?.finalVal > 0 ? histAny : null;
    el.innerHTML = renderPrice(p, {
      url: offerUrl(o, p),
      showStore: el.dataset.quoteStore === "1",
      showOrig: true,
      histLow: Boolean(hist && p.finalVal <= hist[0]),
      statusFallback: true,
      hero: el.dataset.quoteHero === "1",
    });
  }
  for (const td of root.querySelectorAll("[data-low]")) {
    if (td.dataset.low !== selected) continue;
    td.textContent = histAny ? fmtRegPrice(p.reg, histAny[0], false) : "";
    if (histAny?.[2]) td.title = histAny[2];
  }
  for (const el of root.querySelectorAll("[data-q4]")) {
    if (el.dataset.q4.startsWith(selected + ":")) {
      const reg = el.dataset.q4.slice(selected.length + 1);
      const pq = quote(o, reg);
      const html = quickValHtml(pq);
      if (html) {
        el.innerHTML = html;
        const cell = el.closest(".q4-cell");
        const hist = pq?.discPct > 0 && pq?.finalVal > 0 ? low(pq) : null;
        cell?.classList.toggle("is-sale", Boolean(pq?.discPct > 0));
        cell?.querySelector(".badge-low")?.remove();
        if (hist && pq.finalVal <= hist[0]) el.insertAdjacentHTML("afterend", `<i class="badge-low">史低</i>`);
        const href = offerUrl(o, pq, reg);
        if (cell?.tagName === "A" && href) cell.href = href;
      }
    }
  }
  for (const el of root.querySelectorAll("[data-storefronts]")) {
    if (el.dataset.storefronts !== selected) continue;
    const html = storefronts(o, CATALOG.stores[o.store] || "商店");
    if (html) el.outerHTML = html;
  }
  const header = root.querySelector("[data-best]");
  const w = header && WORK_BY_ID.get(header.dataset.best);
  if (w && root === document) header.innerHTML = lowest(w, [o]);
}

function matrixSnapshotNote(offers) {
  const hasSteam = offers.some(o => o.store === "steam");
  const snapshots = line(
    hasSteam && LIVE?.updated_at && "Steam " + LIVE.updated_at.slice(0, 10),
    offers.some(o => ["nintendo_eshop", "gog"].includes(o.store)) && MULTISTORE_PRICES?.updated && "GOG / Switch " + MULTISTORE_PRICES.updated
  );
  return snapshots ? `${REGION_META[activeRegion].name} · ${snapshots}${hasSteam && PRICE_LOWS?.since ? ` · 史低自 ${PRICE_LOWS.since} 起` : ""}` : "";
}

export function refreshWorkOfferPrices(root, w, d, opts = {}) {
  if (!root || !d?.offers?.length) return;
  const stores = opts.allStores ? null : (opts.stores instanceof Set ? opts.stores : new Set(["gog", "nintendo_eshop"]));
  const mOffers = opts.matrixOffers || d.offers;
  for (const o of d.offers) {
    if (!stores || stores.has(o.store)) updatePrices(o, root);
  }
  const q4Slot = root.querySelector("[data-q4-slot]");
  if (q4Slot) {
    const q4Html = quickFourRegions(mOffers);
    if (q4Html) q4Slot.innerHTML = q4Html;
  }
  const noteEl = root.querySelector("[data-matrix-note]");
  if (noteEl) noteEl.textContent = matrixSnapshotNote(mOffers);
  const header = root.querySelector("[data-best]");
  if (header && w) header.innerHTML = lowest(w, d.offers);
}

const shopLabels = { hk: "港区 eShop", tw: "台区 eShop", jp: "日区商店", us: "美区 eShop", eu: "欧区 eShop", kr: "韩区商店" };
const shopUrl = switchShopUrl;
export function storefronts(o, label = "商店页面") {
  if (o.store !== "nintendo_eshop") return external(o.url, label);
  const row = MULTISTORE_PRICES?.switch?.[o.ext];
  const selected = quote(o).priceReg || activeRegion;
  const regions = unique([selected, ...Object.keys(shopLabels)]);
  const links = [];
  for (const reg of regions) {
    if (!SWITCH_NATIVE_REGS.has(reg)) continue;
    // Only the selected submarket may use a shared Nintendo product number.
    const group = AMERICAS_SWITCH_CC[reg] ? "us" : PAL_SWITCH_MKTS[reg] ? "eu" : reg === "tw" ? "hk" : reg;
    const own = o.nsuids?.[reg];
    if (group !== reg && reg !== selected && !own) continue;
    const id = String(own || o.nsuids?.[group] || switchNsuidForMarket(row, reg) || "");
    if (!/^700\d{11}$/.test(id)) continue;
    const name = shopLabels[reg] || REGION_META[reg].name + " eShop";
    links.push(external(shopUrl(reg, id), name));
  }
  return links.length ? `<span class="storefronts" data-storefronts="${esc(o.store + ":" + ext(o))}">${links.join("、")}</span>` : external(o.url, label);
}

const datePart = value => String(value || "").split("T")[0];
export function editionDate(o, ed, d) {
  if (!o) return datePart(ed?.[3]);
  const minYear = o.store === "nintendo_eshop" && o.systems?.includes("Nintendo Switch 2") ? 2025 : STORE_MIN_LAUNCH_YEAR[o.store] || 0;
  const year = +o.year >= minYear && o.year ? String(o.year) : "";
  const valid = date => date && +date.slice(0, 4) >= minYear && (!year || date.startsWith(year));
  const direct = datePart(o.date);
  if (valid(direct)) return direct;
  const dates = ed?.[6] || [];
  const onPlatform = ([platform, date]) => o.systems?.includes(platform) && valid(datePart(date));
  const first = rows => rows.filter(onPlatform).map(r => datePart(r[1])).sort()[0];
  const exact = first(dates);
  if (exact) return exact;
  const raw = datePart(ed?.[3]);
  if (valid(raw) && raw.length > 4 && !dates.some(r => r[1])) return raw;
  // Match both system and year before borrowing a day from a separate edition.
  if (year && o.role === "base_game") {
    const candidates = (d.editions || []).flatMap(e => e[6] || []).filter(onPlatform);
    const days = unique(candidates.map(r => datePart(r[1])));
    if (days.length === 1) return days[0];
  }
  return year || (valid(raw) && !dates.some(r => r[1]) ? raw : "");
}

const columns = ["版本", "平台 / 日期", "中文", "配音", "现价", "史低", "收藏"];
const columnClasses = ["col-ver", "col-plat", "col-cn", "col-voice", "col-price", "col-low", "col-own"];
function platformDates(o, ed, date, currentId) {
  const systems = o?.systems || ed?.[4] || [];
  const dated = ed?.[6]?.filter(r => r[1]) || [];
  const fmtEntry = (plats, day) => {
    const p = esc(shortPlatforms(plats));
    const d = day ? `<span class="ed-date">${esc(day)}</span>` : "";
    return p && d ? `${p} · ${d}` : p || d;
  };
  if (o || !dated.length) return fmtEntry(systems, date);
  const groups = new Map();
  for (const system of systems) {
    const record = dated.find(r => r[0] === system);
    const day = datePart(record?.[1]);
    const key = currentId ? day.slice(0, 4) : day;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(system);
  }
  return [...groups].map(([day, plats]) => fmtEntry(plats, day)).join("<br>");
}
function buildRowData(o, ed, date, currentId) {
  const q = o && quote(o);
  const hist = low(q);
  const label = o?.edition || ed?.[1] || o?.name;
  const id = o?.rid || ed?.[0];
  const current = id === currentId;
  const diff = !current && (o?.diff_note_zh || o?.diff || ed?.[7]);
  const diffLinks = !current && ((o?.diff_note_zh || o?.diff) ? o?.diff_l : ed?.[9]);
  const langs = languages(o?.langs || ed?.lang || []);
  const chinese = langs.filter(l => l.code.startsWith("zh"));
  const cn = chinese.filter(l => l.code !== "zh").map(l => l.label).join("、") ||
    (chinese.length || o?.lcode === 1 ? "支持" : o?.lcode > 1 ? "不支持" : "");
  const voice = unique(langs.filter(l => l.audio).map(l => l.label)).join("、");
  const meta = platformDates(o, ed, date, currentId);
  const name = current ? `<strong>${esc(label)} · 当前版本</strong>` : `<a href="${to("release", id)}">${esc(label)}</a>`;
  const shopLink = o ? storefronts(o, CATALOG.stores[o.store] || "商店") : "";
  const guest = isGuest();
  const shareBadge = !guest && o?.share && SHARE_LABELS[o.share] ? `<span class="ed-share">${esc(SHARE_LABELS[o.share])}</span>` : "";
  const directMeta = (shopLink || shareBadge) ? `<span class="ed-direct">${shopLink}${shareBadge}</span>` : "";
  const acq = guest ? "" : acquisition(o?.acq, o?.ord);
  const cells = [
    name + (diff ? `<small class="ver-diff-note">${renderRichInline(diff, diffLinks)}</small>` : "") + directMeta,
    meta, esc(cn), esc(voice), o ? priceCell(o, q, { hideLow: true }) : "", hist ? fmtRegPrice(q.reg, hist[0], false) : "",
    guest ? "" : (ownedMark(o?.status) + (acq ? `<small>${esc(acq)}</small>` : ""))
  ];
  const attrs = {
    5: `${o ? ` data-low="${esc(o.store + ":" + ext(o))}"` : ""}${hist ? ` title="${esc(hist[2])}"` : ""}`,
  };
  return { current, cells, attrs };
}
function markets(offers) {
  const options = offers.filter(o => supported.includes(o.store) && ext(o)).sort((a, b) => supported.indexOf(a.store) - supported.indexOf(b.store));
  if (!options.length) return "";
  return `<details class="markets"><summary>查看 ${GLOBAL_REGIONS_LIST.length} 区价格</summary><select aria-label="选择比价版本">${options.map(o =>
    `<option data-offer="${esc(JSON.stringify([o.store, ext(o), o.saleCode || statusCode[o.sale] || 1, o.nsuids]))}">${esc(o.edition || CATALOG.stores[o.store])} · ${esc(ext(o))}</option>`).join("")}</select>
    <p class="market-info muted" role="status"></p><div class="market-table"></div></details>`;
}
const QUICK_FOUR_LABELS = { cn: "国区", hk: "港区", jp: "日区", us: "美区" };

function quickFourRegions(offers) {
  const picks = [];
  for (const st of ["steam", "nintendo_eshop", "gog"]) {
    const cands = offers.filter(o => o.store === st && ext(o) && o.sale !== "retail_only");
    const hit = cands.find(o => o.sale !== "delisted") || cands[0];
    if (hit) picks.push(hit);
    if (picks.length >= 2) break;
  }
  if (!picks.length) return "";
  const rows = picks.map(o => {
    const regs = o.store === "steam" ? REGION_KEYS : o.store === "nintendo_eshop" ? ["hk", "jp", "us"] : ["cn", "us"];
    const cells = regs.map(reg => {
      const p = quote(o, reg);
      const valHtml = quickValHtml(p);
      if (!valHtml) return "";
      const hist = p?.discPct > 0 && p?.finalVal > 0 ? low(p) : null;
      const isLow = Boolean(hist && p.finalVal <= hist[0]);
      const isCur = reg === activeRegion;
      const isSale = Boolean(p?.discPct > 0);
      const href = offerUrl(o, p, reg);
      const cls = `q4-cell${isCur ? " is-active" : ""}${isSale ? " is-sale" : ""}`;
      const body = `<em>${QUICK_FOUR_LABELS[reg]}</em><span class="q4-val" data-q4="${esc(o.store + ":" + ext(o) + ":" + reg)}">${valHtml}</span>${isLow ? `<i class="badge-low">史低</i>` : ""}`;
      return href
        ? `<a class="${cls}" href="${esc(href)}" target="_blank" rel="noopener noreferrer" title="${esc(CATALOG.stores[o.store] || o.store)} ${QUICK_FOUR_LABELS[reg]}">${body}<span class="price-ext" aria-hidden="true">↗</span></a>`
        : `<span class="${cls}">${body}</span>`;
    }).filter(Boolean).join("");
    if (!cells) return "";
    return `<div class="q4-row"><span class="q4-store">${esc(CATALOG.stores[o.store] || o.store)}</span><div class="q4-cells">${cells}</div></div>`;
  }).filter(Boolean).join("");
  return rows ? `<div class="quick-4reg" role="group" aria-label="四区价格"><span class="q4-title">四区价格</span><div class="q4-rows">${rows}</div></div>` : "";
}

export function editionMatrix(d, currentId = "") {
  const eds = d.editions || [], offers = d.offers || [];
  const map = new Map(eds.map(ed => [ed[0], ed]));
  const rows = offers.map(o => [o, map.get(o.ed_id)]);
  for (const ed of eds) if (!offers.some(o => o.ed_id === ed[0])) rows.push([null, ed]);
  if (!rows.length || rows.length === 1 && currentId === (rows[0][0]?.rid || rows[0][1]?.[0])) return "";
  const dated = rows.map(([o, e]) => [o, e, editionDate(o, e, d)]);
  dated.sort((a, b) => (a[2] || "9999").localeCompare(b[2] || "9999"));
  const rowObjs = dated.map(([o, e, date]) => buildRowData(o, e, date, currentId));
  const guest = isGuest();
  const hasSupportedOffer = offers.some(o => supported.includes(o.store));
  const activeCols = [0, 1, 2, 3, 4, 5, 6].filter(i => {
    if (i === 0 || i === 1 || i === 4) return true;
    if (i === 6 && guest) return false;
    if (i === 5 && !PRICE_LOWS && hasSupportedOffer) return true;
    return rowObjs.some(r => Boolean(r.cells[i]));
  });
  const body = rowObjs.map(({ current, cells, attrs }) => {
    const tds = activeCols.map(i => {
      const cls = i === 4 ? `price ${columnClasses[i]}` : columnClasses[i];
      return `<td data-label="${columns[i]}" class="${cls}"${attrs[i] || ""}>${cells[i]}</td>`;
    }).join("");
    return `<tr${current ? ' aria-current="page"' : ""}>${tds}</tr>`;
  }).join("");
  const note = matrixSnapshotNote(offers);
  const heading = activeCols.map(i => `<th scope="col" class="${columnClasses[i]}">${columns[i]}</th>`).join("");
  const q4Block = currentId ? "" : `<div class="quick-4reg-slot" data-q4-slot="1">${quickFourRegions(offers)}</div>${markets(offers)}`;
  return section("各平台版本", `<table class="matrix"><thead><tr>${heading}</tr></thead><tbody>${body}</tbody></table>
    <p class="muted" data-matrix-note="1">${esc(note)}</p>${q4Block}`);
}
export const releaseMarkets = (r, offer) => markets([{ store: r.store, ext: r.extId, rid: r.id, saleCode: r.saleCode, edition: r.name, nsuids: offer?.nsuids }]);

async function allRegions(o) {
  const id = String(o.ext);
  let args;
  if (o.store === "steam") args = id.startsWith("b:") ? { bundleid: id.slice(2) } : { appid: id };
  else if (o.store === "gog") args = { store: o.store, gog_id: id };
  else {
    args = { store: o.store, [/^0[14]00[0-9a-f]{12}$/i.test(id) ? "tid" : "nsuid"]: id };
    ["hk", "jp", "us", "eu", "kr"].forEach((key, i) => {
      const n = o.nsuids?.[key] || (!o.nsuids && MULTISTORE_PRICES.switch[id]?.[10 + i]);
      if (n) args[key] = n;
    });
  }
  const url = EDGE + "all-regions?" + new URLSearchParams(args);
  const cached = recentMarkets(o.store, id, url);
  if (cached?.allOk) return null;
  const data = await fetchJson(url, 28000);
  if (!data.regions || !data.ok) throw new Error("地区价格查询失败");
  return { ...data, url };
}

function regionalTable(o, requested = false) {
  const body = GLOBAL_REGIONS_LIST.map(({ code, name, cur }) => {
    const local = quote(o, code);
    const supportedHere = o.store === "steam" ? STEAM_NATIVE_REGS.has(code) : o.store === "gog" || SWITCH_NATIVE_REGS.has(code);
    const fallback = requested && supportedHere && !local.quoted && (local.finalVal != null || states[local.status]);
    const priceHtml = !supportedHere
      ? `<span class="muted">该区无商店</span>`
      : renderPrice(local, {
          url: offerUrl(o, local, code),
          showOrig: true,
          statusFallback: true,
          compact: true,
          suffixHtml: fallback ? `<small class="reg-fb">近期</small>` : "",
        });
    const record = low(local);
    return `<tr><td>${name}</td><td>${esc(supportedHere && local.curCode || cur)}</td><td>${priceHtml}</td><td>${record ? fmtRegPrice(code, record[0], false) : ""}</td></tr>`;
  }).join("");
  return `<table><thead><tr><th>地区</th><th>货币</th><th>现价</th><th>史低</th></tr></thead><tbody>${body}</tbody></table>`;
}
async function populate(el) {
  const table = el.querySelector(".market-table"), info = el.querySelector(".market-info");
  const version = el.sequence = (el.sequence || 0) + 1;
  try {
    const option = el.querySelector("select")?.selectedOptions?.[0];
    if (!option) return;
    const [store, ext, saleCode, nsuids] = JSON.parse(option.dataset.offer);
    const offer = { store, ext, saleCode, nsuids };
    table.innerHTML = regionalTable(offer);
    info.textContent = "正在查询各区实时报价…";
    const rows = await allRegions(offer);
    if (!el.isConnected || version !== el.sequence) return;
    if (rows) rememberMarkets(store, ext, rows, rows.url);
    updatePrices(offer);
    table.innerHTML = regionalTable(offer, true);
    info.textContent = !rows || rows.allOk ? "报价已更新." : "部分地区未返回实时报价, 标注「近期」的价格取自近期记录.";
  } catch (e) {
    console.warn("地区价格查询失败", e);
    if (el.isConnected && version === el.sequence) info.textContent = "实时报价暂时无法获取, 当前显示近期记录.";
  }
}
document.addEventListener("toggle", e => { if (e.target.matches(".markets[open]")) populate(e.target); }, true);
document.addEventListener("change", e => { if (e.target.matches(".markets select")) populate(e.target.closest(".markets")); });
