import { icon, tabs } from "./ui.js";
import { activeRegion, GLOBAL_REGIONS_LIST, REGION_META } from "../core/regions.js";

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

export function topbar({ view }) {
  const key = NAV_KEY_BY_VIEW[view] || "works";
  return `<div class="wrap mast">
    <a class="brand" href="#works" aria-label="游戏档案首页"><svg width="32" height="32" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true"><path d="M1 3h7v26H1zM11 3h5v26h-5zM18 6l6-2 7 23-6 2z"/><path d="M3 7h3M3 10h3m10 14h-5" stroke="white"/></svg><strong>游戏档案</strong></a>
    ${tabs(PRIMARY_NAV, key, "primary")}
    <div class="mast-tools">
      <button id="open-search" type="button" aria-label="全站搜索">${icon("search")}<span>全站搜索</span><kbd>⌘ K</kbd></button>
      <label class="region">${icon("globe")}<span>${REGION_META[activeRegion].name}</span>${icon("down")}
      <select name="reg" aria-label="商店地区" data-select>${GLOBAL_REGIONS_LIST.map(r => `<option value="${r.code}" ${activeRegion === r.code ? "selected" : ""}>${r.name} · ${r.cur}</option>`).join("")}</select></label>
      <button id="btn-live-sync" type="button" class="mast-sync" data-live-sync="short" aria-label="同步收藏" title="同步最新云端收藏">${icon("sync")}<span>同步</span></button>
    </div>
  </div>`;
}
