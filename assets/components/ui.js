import { esc, fmtNum, normSearch } from "../core/format.js";
import { path, change, listOrigin, routeOf } from "../core/router.js";

const icons = {
  search:'<circle cx="10.5" cy="10.5" r="6.7"/><path d="m16 16 5 5"/>',
  globe:'<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  arrow:'<path d="m9 6 6 6-6 6"/>', left:'<path d="m15 6-6 6 6 6"/>',
  check:'<path d="m4 12 5 5L20 6"/>',
  sort:'<path d="M6 4v16m-4-4 4 4 4-4M18 20V4m-4 4 4-4 4 4"/>',
  filter:'<path d="M3 7h10m4 0h4M3 17h4m4 0h10"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  grid:'<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/>',
  list:'<path d="M4 5h16M4 12h16M4 19h16"/>', close:'<path d="m6 6 12 12M18 6 6 18"/>',
  down:'<path d="m6 9 6 6 6-6"/>',
  book:'<path d="M6 3h12v18l-6-4-6 4z"/>',
  sync:'<path d="M20 11a8 8 0 0 0-14.5-4.5L3 9m0-5v5h5M4 13a8 8 0 0 0 14.5 4.5L21 15m0 5v-5h-5"/>',
  feedback:'<path d="M21 11.5a8.5 8.5 0 0 1-12.3 7.6L3 21l1.9-5.7A8.5 8.5 0 1 1 21 11.5Z"/>'
};
export const icon = name => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
export const tokens = q => normSearch(q).split(/\s+/).filter(Boolean);
export function tabs(links, active, cls = "", ariaLabel = "") {
  const labelAttr = ariaLabel ? ` aria-label="${esc(ariaLabel)}"` : "";
  return `<nav class="tabs ${esc(cls)}"${labelAttr}>${links.map(([v,label,url]) =>
    `<a href="${esc(url || path(v))}" ${v === active ? 'aria-current="page"' : ""}>${esc(label)}</a>`).join("")}</nav>`;
}

export const back = (view,label) => `<a class="back" href="${esc(path(view))}">${icon("left")} ${esc(label)}</a>`;
export const detailBack = () => `<a class="back" href="${esc(listOrigin())}">${icon("left")} 返回列表</a>`;
export const heading = (name,total="",end="") => `<div class="heading"><h1>${esc(name)}${total !== "" ? `<small>${fmtNum(total)}</small>` : ""}</h1>${end}</div>`;
export function select(key, label, values, active, all = true) {
  return `<select aria-label="${esc(label)}" name="${key}" data-select>${all ? `<option value="">${esc(label)}</option>` : ""}
  ${Object.entries(values).map(([v,t]) => `<option value="${esc(v)}" ${v===String(active)?"selected":""}>${esc(t)}</option>`).join("")}</select>`;
}
export const searchInput = (p, label) => `<form class="find" role="search" data-search>${icon("search")}<input type="search" autocomplete="off" name="q" aria-label="${esc(label)}" placeholder="${esc(label)}" value="${esc(p.get("q") ?? "")}"></form>`;
export function page(ctx, items, render, cls="rows", n=30, totalOverride=null) {
  if (!items.length && ctx.partial) return `<p class="notice">暂未找到符合条件的记录. ${ctx.retryPrices ? '<button id="retry">重新查询</button>' : ""}</p>`;
  if (!items.length) return '<p class="notice">没有符合条件的记录. <a href="' + esc(path(routeOf(ctx),ctx.id ? {id:ctx.id} : {})) + '">清除筛选</a></p>';
  const totalCount = Number.isFinite(totalOverride) && totalOverride > items.length ? totalOverride : items.length;
  const max = Math.ceil(totalCount/n);
  const i = Math.max(1,Math.min(max,parseInt(ctx.p.get("page"),10)||1));
  const button = (j,label) => `<a href="${esc(change(ctx,{page:j}))}" ${j===i?'aria-current="page"':""}>${label}</a>`;
  const rows = items.slice((i-1)*n,i*n).map((item,k) => render(item,(i-1)*n+k)).join("");
  const pagination = max>1 ? `<nav class="pager" aria-label="分页">${i>1?button(i-1,"上一页"):""}${i>2?button(1,1):""}${i>3?"…":""}${[i-1,i,i+1].filter(j=>j>0 && j<=max).map(j=>button(j,fmtNum(j))).join("")}${i<max-2?"…":""}${i<max-1?button(max,fmtNum(max)):""}${i<max?button(i+1,"下一页"):""}</nav>` : "";
  return `<div class="${esc(cls)}">${rows}</div>${pagination}`;
}
export const section = (title, body, cls="") => body ? `<section class="block ${esc(cls)}"><h2>${title}</h2>${body}</section>` : "";
export const missing = view => `<p class="notice">此条目未收录. <a href="#${view}">返回目录</a></p>`;
