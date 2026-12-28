import { icon, tabs } from "./ui.js";
import { CATALOG, LIVE, mainWorks } from "../core/data.js";
import { getSyncSeq } from "../core/sync.js";
import { getSteamRegionInfo } from "../core/prices.js";
import { path } from "../core/router.js";
import {
  activeRegion, GLOBAL_REGIONS_LIST, REGION_META, QUICK_REGION_KEYS, REGION_KEYS,
  STEAM_NATIVE_REGS, SWITCH_NATIVE_REGS
} from "../core/regions.js";
import { esc, fmtNum, normSearch } from "../core/format.js";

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

function countUnownedAwardedSale() {
  if (!CATALOG || !LIVE?.steam || !mainWorks.length || !REGION_KEYS.includes(activeRegion)) return null;
  const key = `${activeRegion}:${getSyncSeq()}:${CATALOG.stats?.owned_works || 0}:${LIVE.updated_at || ""}`;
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

function statsStrip() {
  const s = CATALOG?.stats;
  if (!s) return "";
  const saleCnt = countUnownedAwardedSale();
  const regName = REGION_META[activeRegion]?.name || "";
  const regParam = activeRegion !== "cn" ? { reg: activeRegion } : {};
  const collHref = path("collection", regParam);
  const ownedAwHref = path("works", { award: "any_award", store: "steam", own: "owned", ...regParam });
  const saleHref = path("works", { award: "any_award", store: "steam", deal: "sale", own: "unowned", sort: "disc_desc", ...regParam });
  return `<div class="topbar-stats-bar"><div class="wrap topbar-stats" id="topbar-stats">
    <a href="${esc(collHref)}" title="查看全部已收藏作品">总收藏 <b>${fmtNum(s.owned_works)}</b> 部</a>
    <a href="${esc(ownedAwHref)}" title="有正式奖项或提名记录的 Steam 作品收藏进度">重点收藏 <b>${fmtNum(s.awarded_steam_owned)} / ${fmtNum(s.awarded_steam_works)}</b></a>
    <a class="stat-sale" href="${esc(saleHref)}" title="查看${esc(regName)}当前打折的未拥有重点收藏作品">折扣数目${saleCnt != null ? ` <b>${fmtNum(saleCnt)}</b>` : ""}</a>
  </div></div>`;
}

let activeStoreTab = "";

const STORE_NOTES = {
  "": "全部 45 个地区; 切换后全站同步展示当地货币及优惠",
  steam: "Steam 原生支持 41 个定价区 (北欧/中欧部分区按欧元计价)",
  switch: "Nintendo eShop 原生支持 25 个区 (中国大陆等区参考港/日/美服)",
  gog: "GOG 支持全部 45 个地区 (以当地货币或美元标价)",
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

export function topbar({ view }) {
  const key = NAV_KEY_BY_VIEW[view] || "works";
  const cur = REGION_META[activeRegion] || REGION_META.cn;
  const lists = regionListsHtml("", activeStoreTab);
  return `<div class="wrap mast">
    <a class="brand" href="#works" aria-label="游戏档案首页"><svg width="32" height="32" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true"><path d="M1 3h7v26H1zM11 3h5v26h-5zM18 6l6-2 7 23-6 2z"/><path d="M3 7h3M3 10h3m10 14h-5" stroke="white"/></svg><strong>游戏档案</strong></a>
    ${tabs(PRIMARY_NAV, key, "primary")}
    <div class="mast-tools">
      <button id="open-search" type="button" aria-label="全站搜索">${icon("search")}<span>全站搜索</span><kbd>⌘ K</kbd></button>
      <div class="region-picker" id="region-picker">
        <button id="btn-region-trigger" type="button" class="region-btn" aria-haspopup="dialog" aria-expanded="false" aria-label="切换商店地区" title="切换商店地区 / 货币">
          ${icon("globe")}<span class="reg-label">${esc(cur.name)} <small>${esc(cur.sym)}</small></span>${icon("down")}
        </button>
        <div id="region-popover" class="region-popover" role="dialog" aria-label="选择商店地区" hidden>
          <div class="reg-pop-sec">
            <div class="reg-store-tabs" role="tablist" aria-label="按平台查看支持地区">
              ${[["", "全部 (45)"], ["steam", "Steam (41)"], ["switch", "Switch (25)"], ["gog", "GOG (45)"]].map(([k, lbl]) =>
                `<button type="button" data-reg-store="${k}" class="${activeStoreTab === k ? "is-active" : ""}">${lbl}</button>`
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
              <span class="reg-pop-title" id="reg-all-title">所有地区 (${lists.count})</span>
              <input id="reg-filter-q" type="search" aria-label="搜索地区或货币" placeholder="搜索地区或货币…" autocomplete="off">
            </div>
            <div class="reg-all-list" id="reg-all-list">${lists.allHtml}</div>
          </div>
        </div>
      </div>
      <button id="btn-live-sync" type="button" class="mast-sync" data-live-sync="short" aria-label="同步收藏" title="同步最新云端收藏">${icon("sync")}<span>同步</span></button>
    </div>
  </div>${statsStrip()}`;
}

export function bindRegionPicker(onPickRegion) {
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
    if (aTitle) aTitle.textContent = `所有地区 (${count})`;
    if (sNote) sNote.textContent = note;
    for (const btn of document.querySelectorAll("[data-reg-store]")) {
      btn.classList.toggle("is-active", btn.dataset.regStore === activeStoreTab);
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
        document.querySelector("#reg-filter-q")?.focus();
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
