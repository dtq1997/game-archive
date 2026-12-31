import { icon, tabs } from "./ui.js";
import { CATALOG, LIVE, MULTISTORE_PRICES, ALL_WORKS, WORK_BY_ID, mainWorks, isFullCatalogLoaded } from "../core/data.js";
import { getSyncSeq } from "../core/sync.js";
import { defaultSession, getOverlaySeq, isGuest } from "../core/session.js";
import { filterWorks } from "../core/filter.js";
import { getSteamRegionInfo, getMultiStoreOfferInfo } from "../core/prices.js";
import { path, isCleanHome } from "../core/router.js";
import {
  activeRegion, GLOBAL_REGIONS_LIST, REGION_META, QUICK_REGION_KEYS, REGION_KEYS,
  STEAM_NATIVE_REGS, SWITCH_NATIVE_REGS
} from "../core/regions.js";
import { esc, fmtNum, normSearch } from "../core/format.js";
import {
  defaultSavedViews,
  isDefaultScope,
  normalizeStoreKey,
  computeCollectionScopeIds,
  computeSavedViewProgress,
  computeWatchedSales,
} from "../core/saved_views.js";
import { renderTopbarStatsWithViews } from "./customize_modal.js";
import { renderAccountTrigger } from "./account_modal.js";

const NAV_KEY_BY_VIEW = {
  works: "works", releases: "works", work: "works", release: "works",
  taxonomy: "taxonomy", tag: "taxonomy",
  series: "series",
  people: "people", person: "people",
  companies: "companies", company: "companies",
  awards: "awards", pools: "awards", resources: "awards",
  collection: "collection",
};

const PRIMARY_NAV = [
  ["works", "作品"],
  ["taxonomy", "分类"],
  ["series", "系列"],
  ["people", "创作者"],
  ["companies", "厂商"],
  ["awards", "荣誉"],
  ["collection", "收藏"],
];

let saleCache = { key: "", val: null };
let statsCache = { key: "", html: "" };

function countUnownedAwardedSale() {
  if (!CATALOG || !LIVE?.steam || !isFullCatalogLoaded() || !mainWorks.length || !REGION_KEYS.includes(activeRegion)) return null;
  const key = `${activeRegion}:${getSyncSeq()}:${getOverlaySeq()}:${CATALOG.stats?.owned_works || 0}:${mainWorks.length}:${LIVE.updated_at || ""}`;
  if (saleCache.key === key) return saleCache.val;
  let cnt = 0;
  for (const w of mainWorks) {
    if (w.isNonGame || w.noms <= 0) continue;
    if (w.ownVers.some(v => v[0] === "steam")) continue;
    if (w.stAll.some(st => st[5] !== 2 && st[5] !== 4 && getSteamRegionInfo(st[0], activeRegion, st[1])?.priceKind === "sale")) cnt += 1;
  }
  saleCache = { key, val: cnt };
  return cnt;
}

function ownedIdSet() {
  const out = new Set();
  for (const w of ALL_WORKS) {
    if (w.ownVers?.length) out.add(w.id);
  }
  return out;
}

function runViewFilter(pool, params) {
  return filterWorks(pool, params, { catalog: true }).items;
}

function statsStrip(ctx = null) {
  const s = CATALOG?.stats;
  if (!s) return "";
  if (isGuest()) {
    if (isCleanHome(ctx)) return "";
    return `<div class="topbar-stats-bar"><div class="wrap topbar-stats" id="topbar-stats">
      <a href="#works">收录 <b>${fmtNum(s.total_works)}</b> 部作品</a>
      <a href="#series"><b>${fmtNum(s.game_series)}</b> 个游戏系列</a>
      <a href="#awards"><b>${fmtNum(s.award_series)}</b> 项游戏奖项</a>
      <a href="#collection">个人收藏</a>
    </div></div>`;
  }
  const prefs = defaultSavedViews.getPrefs();
  const regName = REGION_META[activeRegion]?.name || "";
  const regParam = activeRegion !== "cn" ? activeRegion : "";
  const msSig = `${Object.keys(MULTISTORE_PRICES?.gog || {}).length}:${Object.keys(MULTISTORE_PRICES?.switch || {}).length}`;
  const modeSig = defaultSession.getSessionState().mode;
  const cacheKey = `${modeSig}:${getOverlaySeq()}:${activeRegion}:${getSyncSeq()}:${defaultSavedViews.getRevision()}:${prefs.updated_ts}:${s.owned_works}:${ALL_WORKS.length}:${mainWorks.length}:${LIVE?.updated_at || ""}:${msSig}`;
  if (statsCache.key === cacheKey) return statsCache.html;

  const scope = prefs.collection_scope;
  const pinnedViews = prefs.saved_views.filter(v => v.pin_topbar).slice(0, 2);
  const watchedViews = prefs.saved_views.filter(v => v.watch_sales);
  const useDefaultPresetFast = isDefaultScope(scope)
    && pinnedViews.length === 1
    && pinnedViews[0].query === "award=any_award&store=steam"
    && watchedViews.length === 1
    && watchedViews[0].query === "award=any_award&store=steam";

  let html = "";
  if (useDefaultPresetFast || !mainWorks.length) {
    const saleCnt = countUnownedAwardedSale();
    const pinnedProgress = pinnedViews.map(v => (
      v.query === "award=any_award&store=steam"
        ? { id: v.id, name: v.name, query: v.query, ownedCount: s.awarded_steam_owned, totalCount: s.awarded_steam_works }
        : { id: v.id, name: v.name, query: v.query, ownedCount: 0, totalCount: 0 }
    ));
    html = renderTopbarStatsWithViews({
      scopeLabel: scope.label || "总收藏",
      scopedOwnedCount: s.owned_works,
      pinnedProgress,
      watchedSalesCount: saleCnt,
      watchedViews,
      regionName: regName,
      regParam,
    });
  } else {
    const ownedIds = ownedIdSet();
    const priceSources = { live: LIVE, multistorePrices: MULTISTORE_PRICES, region: activeRegion };
    const scopeRes = isDefaultScope(scope)
      ? { label: scope.label || "总收藏", scopedOwnedIds: ownedIds, totalOwnedCount: s.owned_works }
      : computeCollectionScopeIds(WORK_BY_ID, ownedIds, scope, priceSources);
    const scopedOwnedCount = isDefaultScope(scope) ? s.owned_works : scopeRes.scopedOwnedIds.size;
    const pinnedProgress = pinnedViews.map(v => {
      if (v.query === "award=any_award&store=steam" && isDefaultScope(scope)) {
        return { id: v.id, name: v.name, query: v.query, ownedCount: s.awarded_steam_owned, totalCount: s.awarded_steam_works };
      }
      return computeSavedViewProgress(v, mainWorks, scopeRes.scopedOwnedIds, runViewFilter);
    });
    let watchedSalesCount = null;
    if (watchedViews.length && LIVE?.steam && REGION_KEYS.includes(activeRegion)) {
      if (watchedViews.length === 1 && watchedViews[0].query === "award=any_award&store=steam" && isDefaultScope(scope)) {
        watchedSalesCount = countUnownedAwardedSale();
      } else {
        const res = computeWatchedSales(
          watchedViews,
          mainWorks,
          ownedIds,
          (w, params) => {
            const stores = params.get("store") ? new Set(params.get("store").split(",").map(normalizeStoreKey).filter(Boolean)) : null;
            if (!stores || stores.has("steam")) {
              if (w.stAll.some(st => st[5] !== 2 && st[5] !== 4 && getSteamRegionInfo(st[0], activeRegion, st[1])?.priceKind === "sale")) {
                return true;
              }
            }
            for (const m of w.msAll || []) {
              if (m[5] === 2 || m[5] === 4) continue;
              const msStore = normalizeStoreKey(m[0]);
              if (stores && !stores.has(msStore)) continue;
              if (getMultiStoreOfferInfo(m[0], m[1], activeRegion, m[2])?.priceKind === "sale") return true;
            }
            return false;
          },
          runViewFilter,
        );
        watchedSalesCount = res.totalSaleCount;
      }
    }
    html = renderTopbarStatsWithViews({
      scopeLabel: scopeRes.label,
      scopedOwnedCount,
      pinnedProgress,
      watchedSalesCount,
      watchedViews,
      regionName: regName,
      regParam,
    });
  }

  statsCache = { key: cacheKey, html };
  return html;
}

let activeStoreTab = "";

const STORE_NOTES = {
  "": "切换后全站按当地货币展示价格",
  steam: "Steam 41 个独立定价区",
  switch: "Nintendo eShop 25 个地区 (无本区时参考港、日、美服)",
  gog: "GOG 支持全部 45 个地区",
};

function regionAllowed(code, store) {
  if (!store || store === "gog") return true;
  if (store === "steam") return STEAM_NATIVE_REGS.has(code);
  if (store === "switch") return SWITCH_NATIVE_REGS.has(code);
  return true;
}

function regionListsHtml(qRaw = "", store = activeStoreTab) {
  const qToks = normSearch(qRaw).split(/\s+/).filter(Boolean);
  const match = r => {
    if (!regionAllowed(r.code, store)) return false;
    if (!qToks.length) return true;
    const hay = normSearch(`${r.code} ${r.name} ${r.cur} ${r.sym} ${r.aliases || ""}`);
    return qToks.every(t => hay.includes(t));
  };
  const quickList = QUICK_REGION_KEYS.map(c => REGION_META[c]).filter(r => r && regionAllowed(r.code, store));
  const allList = GLOBAL_REGIONS_LIST.filter(match);
  const quickHtml = quickList.map(r =>
    `<button type="button" class="reg-opt${r.code === activeRegion ? " is-active" : ""}" data-pick-reg="${r.code}"><span>${esc(r.name)}</span><small>${esc(r.sym)}</small></button>`
  ).join("");
  const allHtml = allList.length
    ? allList.map(r =>
        `<button type="button" class="reg-row${r.code === activeRegion ? " is-active" : ""}" data-pick-reg="${r.code}"><span>${esc(r.name)}</span><small>${esc(r.cur)} ${esc(r.sym)}</small></button>`
      ).join("")
    : `<p class="muted reg-empty">未找到匹配地区</p>`;
  return { quickHtml, allHtml, count: allList.length, note: STORE_NOTES[store] || "" };
}

const NAV_EMBLEM_SVG = `<svg class="brand-mark" viewBox="-11.791 -11.791 23.582 23.582" width="35" height="35" aria-hidden="true">
  <defs><clipPath id="ga_d9_nav"><polygon points="11.1962,-3.0000 8.1962,-8.1962 3.0000,-11.1962 -3.0000,-11.1962 -8.1962,-8.1962 -11.1962,-3.0000 -11.1962,3.0000 -8.1962,8.1962 -3.0000,11.1962 3.0000,11.1962 8.1962,8.1962 11.1962,3.0000"/></clipPath></defs>
  <g class="d9-tiles" clip-path="url(#ga_d9_nav)">
    <g class="d9-tile" data-tile="red" fill="#DA3E42" stroke="#FFFFFF" stroke-width="0.17" stroke-linejoin="round"><polygon points="-11.196,3.000 -10.196,4.732 -7.964,0.866 -9.464,-0.000 -7.464,-0.000 -6.464,-1.732 -7.964,-0.866 -10.196,-4.732 -11.196,-3.000"/><polygon points="-9.696,5.598 -9.196,6.464 -4.732,6.464 -4.732,8.196 -3.732,6.464 -1.732,6.464 -5.598,4.232 -6.464,5.732 -6.464,3.732"/><polygon points="-4.732,-2.732 -3.000,-3.732 -4.732,-3.732 -4.732,-6.464 -9.196,-6.464 -9.696,-5.598"/></g>
    <g class="d9-tile" data-tile="teal" fill="#28A6C2" stroke="#FFFFFF" stroke-width="0.17" stroke-linejoin="round"><polygon points="-3.000,11.196 -1.000,11.196 -3.232,7.330 -1.732,6.464 -3.732,6.464 -4.732,8.196 -4.732,6.464 -9.196,6.464 -8.196,8.196"/><polygon points="-6.464,3.732 -8.196,2.732 -6.464,2.732 -6.464,-1.732 -7.464,-0.000 -9.464,-0.000 -7.964,0.866 -10.196,4.732 -9.696,5.598"/><polygon points="0.000,11.196 1.000,11.196 3.232,7.330 0.866,5.964 1.732,4.464 0.000,5.464"/></g>
    <g class="d9-tile" data-tile="yellow" fill="#F3C331" stroke="#FFFFFF" stroke-width="0.17" stroke-linejoin="round"><polygon points="-1.732,4.464 0.000,5.464 0.000,1.000 -1.732,1.000 0.000,-0.000 0.000,-2.000 -0.866,-0.500 -4.732,-2.732 -4.732,-0.732"/><polygon points="0.866,5.964 1.732,6.464 5.598,4.232 6.464,5.732 6.464,3.732 8.196,2.732 3.732,2.732 3.732,4.464 2.732,2.732"/><polygon points="1.000,-3.732 2.000,-5.464 0.500,-4.598 -0.866,-6.964 -4.732,-4.732 -4.732,-3.732"/></g>
    <g class="d9-tile" data-tile="indigo" fill="#5F58B6" stroke="#FFFFFF" stroke-width="0.17" stroke-linejoin="round"><polygon points="8.196,8.196 9.196,6.464 4.732,6.464 4.732,8.196 3.732,6.464 1.732,6.464 3.232,7.330 1.000,11.196 3.000,11.196"/><polygon points="9.696,5.598 10.196,4.732 7.964,0.866 9.464,-0.000 7.464,-0.000 6.464,-1.732 6.464,2.732 8.196,2.732 6.464,3.732"/><polygon points="0.000,5.464 -1.732,4.464 -0.866,5.964 -3.232,7.330 -1.000,11.196 0.000,11.196"/></g>
    <g class="d9-tile" data-tile="purple" fill="#9E3879" stroke="#FFFFFF" stroke-width="0.17" stroke-linejoin="round"><polygon points="11.196,-3.000 10.196,-4.732 7.964,-0.866 6.464,-1.732 7.464,-0.000 9.464,-0.000 7.964,0.866 10.196,4.732 11.196,3.000"/><polygon points="6.464,3.732 6.464,5.732 5.598,4.232 1.732,6.464 3.732,6.464 4.732,8.196 4.732,6.464 9.196,6.464 9.696,5.598"/><polygon points="9.696,-5.598 9.196,-6.464 4.732,-6.464 4.732,-3.732 3.000,-3.732 4.732,-2.732"/></g>
    <g class="d9-tile" data-tile="dgreen" fill="#157E5B" stroke="#FFFFFF" stroke-width="0.17" stroke-linejoin="round"><polygon points="4.732,-0.732 4.732,-2.732 0.866,-0.500 1.732,1.000 0.000,-0.000 -1.732,1.000 0.000,1.000 0.000,5.464 1.732,4.464"/><polygon points="4.732,-3.732 4.732,-4.732 0.866,-6.964 1.732,-8.464 0.000,-7.464 -1.732,-8.464 0.500,-4.598 2.000,-5.464 1.000,-3.732"/><polygon points="-3.732,1.000 -5.732,1.000 -4.232,1.866 -5.598,4.232 -1.732,6.464 -0.866,5.964"/></g>
    <g class="d9-tile" data-tile="orange" fill="#EC7E1D" stroke="#FFFFFF" stroke-width="0.17" stroke-linejoin="round"><polygon points="3.000,-11.196 1.000,-11.196 3.232,-7.330 4.732,-8.196 3.732,-6.464 4.732,-4.732 4.732,-6.464 9.196,-6.464 8.196,-8.196"/><polygon points="0.000,-11.196 -1.000,-11.196 -3.232,-7.330 -4.732,-8.196 -3.732,-6.464 -4.732,-4.732 -0.866,-6.964 -1.732,-8.464 0.000,-7.464"/><polygon points="4.732,-2.732 4.732,-0.732 5.598,-2.232 7.964,-0.866 10.196,-4.732 9.696,-5.598"/></g>
    <g class="d9-tile" data-tile="navy" fill="#174C6D" stroke="#FFFFFF" stroke-width="0.17" stroke-linejoin="round"><polygon points="-8.196,-8.196 -9.196,-6.464 -4.732,-6.464 -4.732,-4.732 -3.732,-6.464 -4.732,-8.196 -3.232,-7.330 -1.000,-11.196 -3.000,-11.196"/><polygon points="0.000,-7.464 1.732,-8.464 0.866,-6.964 4.732,-4.732 3.732,-6.464 4.732,-8.196 3.232,-7.330 1.000,-11.196 0.000,-11.196"/><polygon points="-9.696,-5.598 -10.196,-4.732 -7.964,-0.866 -5.598,-2.232 -4.732,-0.732 -4.732,-2.732"/></g>
    <g class="d9-tile" data-tile="lgreen" fill="#87B945" stroke="#FFFFFF" stroke-width="0.17" stroke-linejoin="round"><polygon points="-3.000,-3.732 -4.732,-2.732 -0.866,-0.500 0.000,-2.000 0.000,-0.000 1.732,1.000 0.866,-0.500 4.732,-2.732 3.000,-3.732"/><polygon points="-5.598,-2.232 -6.464,-1.732 -6.464,2.732 -8.196,2.732 -6.464,3.732 -6.464,5.732 -4.232,1.866 -5.732,1.000 -3.732,1.000"/><polygon points="2.732,2.732 3.732,4.464 3.732,2.732 6.464,2.732 6.464,-1.732 5.598,-2.232"/></g>
  </g>
</svg>`;

export function topbar(ctx) {
  const { view } = ctx;
  const key = NAV_KEY_BY_VIEW[view] || "works";
  const cur = REGION_META[activeRegion] || REGION_META.cn;
  const lists = regionListsHtml("", activeStoreTab);
  return `<div class="wrap mast">
    <a class="brand" href="#works" aria-label="游典 · Ludex 首页">
      ${NAV_EMBLEM_SVG}
      <span class="brand-wordmark"><strong>游典</strong><span class="brand-en" aria-hidden="true"><i>·</i>LUDEX</span></span>
    </a>
    ${tabs(PRIMARY_NAV, key, "primary", "主导航")}
    <div class="mast-tools">
      <button id="open-search" type="button" aria-label="全站搜索">${icon("search")}<span>全站搜索</span><kbd>⌘ K</kbd></button>
      <div class="region-picker" id="region-picker">
        <button id="btn-region-trigger" type="button" class="region-btn" aria-haspopup="dialog" aria-expanded="false" aria-label="切换商店地区, 当前: ${esc(cur.name)}" title="切换商店地区 / 货币">
          ${icon("globe")}<span class="reg-label">${esc(cur.name)} <small>${esc(cur.sym)}</small></span>${icon("down")}
        </button>
        <div id="region-popover" class="region-popover" role="dialog" aria-label="选择商店地区" hidden>
          <div class="reg-pop-sec">
            <div class="reg-store-tabs" role="group" aria-label="按平台查看支持地区">
              ${[["", "全部 (45)"], ["steam", "Steam (41)"], ["switch", "Switch (25)"], ["gog", "GOG (45)"]].map(([k, lbl]) =>
                `<button type="button" data-reg-store="${k}" aria-pressed="${activeStoreTab === k}" class="${activeStoreTab === k ? "is-active" : ""}">${lbl}</button>`
              ).join("")}
            </div>
            <p class="reg-store-note" id="reg-store-note">${esc(lists.note)}</p>
          </div>
          <div class="reg-pop-sec" id="reg-quick-sec">
            <span class="reg-pop-title">常用地区</span>
            <div class="reg-quick-grid" id="reg-quick-grid">${lists.quickHtml}</div>
          </div>
          <div class="reg-pop-sec">
            <div class="reg-pop-head">
              <span class="reg-pop-title" id="reg-all-title">全部地区 (${lists.count})</span>
              <input id="reg-filter-q" type="search" aria-label="搜索地区或货币" placeholder="搜索地区或货币…" autocomplete="off">
            </div>
            <div class="reg-all-list" id="reg-all-list">${lists.allHtml}</div>
          </div>
        </div>
      </div>
      <button type="button" id="btn-topbar-feedback" class="mast-feedback-btn" data-feedback-open="topbar" aria-label="意见反馈" title="意见反馈">${icon("feedback")}<span>反馈</span></button>
      ${renderAccountTrigger(defaultSession)}
    </div>
  </div>${statsStrip(ctx)}`;
}

export function refreshTopbarStats(ctx = null) {
  const bar = typeof document !== "undefined" ? document.querySelector("#topbar") : null;
  if (!bar) return;
  const nextHtml = statsStrip(ctx);
  const existing = bar.querySelector(".topbar-stats-bar");
  if (!nextHtml) {
    existing?.remove();
  } else if (existing) {
    existing.outerHTML = nextHtml;
  } else {
    bar.insertAdjacentHTML("beforeend", nextHtml);
  }
}

let regionPickerBound = false;

export function bindRegionPicker(onPickRegion) {
  if (typeof document === "undefined" || regionPickerBound) return;
  regionPickerBound = true;
  function refreshPop() {
    const q = document.querySelector("#reg-filter-q")?.value || "";
    const { quickHtml, allHtml, count, note } = regionListsHtml(q, activeStoreTab);
    const qSec = document.querySelector("#reg-quick-sec");
    const qGrid = document.querySelector("#reg-quick-grid");
    const aList = document.querySelector("#reg-all-list");
    const aTitle = document.querySelector("#reg-all-title");
    const sNote = document.querySelector("#reg-store-note");
    if (qSec) qSec.hidden = Boolean(q.trim());
    if (qGrid) qGrid.innerHTML = quickHtml;
    if (aList) aList.innerHTML = allHtml;
    if (aTitle) aTitle.textContent = `全部地区 (${count})`;
    if (sNote) sNote.textContent = note;
    for (const btn of document.querySelectorAll("[data-reg-store]")) {
      const isAct = btn.dataset.regStore === activeStoreTab;
      btn.classList.toggle("is-active", isAct);
      btn.setAttribute("aria-pressed", String(isAct));
    }
  }
  function closePop(restoreFocus = false) {
    const pop = document.querySelector("#region-popover");
    const trig = document.querySelector("#btn-region-trigger");
    if (pop && !pop.hidden) {
      const hadFocus = pop.contains(document.activeElement);
      pop.hidden = true;
      trig?.setAttribute("aria-expanded", "false");
      if (restoreFocus && hadFocus) trig?.focus();
    }
  }
  document.addEventListener("click", e => {
    const trig = e.target.closest("#btn-region-trigger");
    if (trig) {
      const pop = document.querySelector("#region-popover");
      if (!pop) return;
      const open = pop.hidden;
      pop.hidden = !open;
      trig.setAttribute("aria-expanded", String(open));
      if (open) {
        refreshPop();
        if (window.matchMedia?.("(hover: hover) and (pointer: fine)")?.matches) {
          document.querySelector("#reg-filter-q")?.focus();
        }
      }
      return;
    }
    const tab = e.target.closest("[data-reg-store]");
    if (tab) {
      activeStoreTab = tab.dataset.regStore;
      refreshPop();
      return;
    }
    const pick = e.target.closest("[data-pick-reg]");
    if (pick) {
      closePop();
      onPickRegion(pick.dataset.pickReg);
      return;
    }
    if (!e.target.closest("#region-picker")) closePop();
  });
  document.addEventListener("input", e => {
    if (e.target.matches("#reg-filter-q")) refreshPop();
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape") closePop(true);
  });
}
