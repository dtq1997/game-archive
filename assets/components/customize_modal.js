/**
 * Editorial UI components for Collection Scope & Saved Filter customization:
 *   - Topbar quiet `定制` trigger & customizable 3-metric stats strip
 *   - Filter-bar `保存筛选` trigger + save dialog + `已保存筛选 ▾` menu
 *   - Topbar `定制` modal (scope toggles, saved-filter rename/pin/delete, reset)
 *
 * Strictly Mainland zh-Hans, zero telegraphic Chinese, zero backend jargon.
 */

import {
  defaultSavedViews,
  MAX_TOPBAR_PINS,
  resolveCollectionScopeLabel,
} from "../core/saved_views.js";
import { CATALOG, TAXON_BY_ID, GAME_SERIES_BY_ID } from "../core/data.js";
import { FACET_CHIP_LABELS } from "../core/fields.js";
import { esc, fmtNum, OFFER_KIND_LABELS, SHARE_LABELS } from "../core/format.js";
import { splitCsvSet } from "../core/filter.js";

function buildWorksHref(query, extra = {}) {
  const p = new URLSearchParams(String(query || ""));
  for (const [k, v] of Object.entries(extra)) {
    if (v == null || v === "") p.delete(k);
    else p.set(k, String(v));
  }
  const qs = p.toString().replaceAll("%3A", ":");
  return `#works${qs ? `?${qs}` : ""}`;
}

export function renderTopbarCustomizeTrigger() {
  return `<button type="button" class="topbar-cust-btn" data-cust-open="customize" aria-haspopup="dialog" title="定制收藏统计范围或顶栏追踪指标">定制</button>`;
}

const EXTRA_STORE_LABELS = {
  nintendo_nso: "Nintendo Switch Online",
  web_free: "网页版或免费下载",
  mobile: "iOS / Android",
  vn_store: "DLsite / DMM 等商店",
  steam_lineage: "重制版或续作已在 Steam 上架",
  retro_archival: "早期主机",
};
const AVAIL_LABELS = {
  live: "本区在售", any_live: "任一区在售", only_here: "仅本区在售",
  locked: "本区锁区", upcoming: "即将发行", delisted: "已下架",
  retail_only: "仅实体版", steam_unavail_alt: "无 Steam 版时有替代版本",
};

function labelForFilterValue(fieldKey, value) {
  if (fieldKey === "q") return `搜索「${value}」`;
  if (fieldKey === "vn") return value === "1" ? "含视觉小说库" : "";
  if (fieldKey === "store") return CATALOG?.stores?.[value] || EXTRA_STORE_LABELS[value] || value;
  if (fieldKey === "system") return value === "__deck" ? "Steam Deck" : value;
  if (fieldKey === "tag") return TAXON_BY_ID.get(value)?.nameZh || value;
  if (fieldKey === "gseries") return GAME_SERIES_BY_ID.get(value)?.disp || value;
  if (fieldKey === "series") return CATALOG?.award_series_list?.find(s => s.id === value)?.name || value;
  if (fieldKey === "res") return FACET_CHIP_LABELS.res?.[value] || CATALOG?.res_series?.find(s => s.id === value)?.short || value;
  if (fieldKey === "avail") return AVAIL_LABELS[value] || value;
  if (fieldKey === "year") {
    if (value === "decade:classic") return "1990 年前";
    const m = /^decade:(\d{4})s$/.exec(value);
    if (m) return `${m[1]} 年代`;
    return /^\d{4}$/.test(value) ? `${value} 年` : value;
  }
  if (fieldKey === "kind") return value === "dlc_any" ? "全部 DLC" : (OFFER_KIND_LABELS[value] || value);
  if (fieldKey === "share") return value === "any" ? "可共享" : value === "none" ? "不可共享" : (SHARE_LABELS[value] || value);
  if (Object.hasOwn(FACET_CHIP_LABELS, fieldKey) && Object.hasOwn(FACET_CHIP_LABELS[fieldKey], value)) {
    return FACET_CHIP_LABELS[fieldKey][value];
  }
  return value;
}

export function formatFilterSummary(query) {
  const raw = String(query || "").trim();
  if (!raw) return "全部作品";
  const params = new URLSearchParams(raw);
  const parts = [];
  for (const [key, val] of params) {
    if (!val || ["page", "layout", "reg", "sort"].includes(key)) continue;
    const isExcl = key.startsWith("x") && key.length > 1;
    const fieldKey = isExcl ? key.slice(1) : key;
    const vals = fieldKey === "q" ? [val] : [...splitCsvSet(val)];
    for (const v of vals) {
      const lbl = labelForFilterValue(fieldKey, v);
      if (lbl) parts.push(isExcl ? `排除：${lbl}` : lbl);
    }
  }
  return parts.length ? parts.join(" · ") : "自定义筛选";
}

function describeViewScope(view) {
  if (view?.query === "award=any_award&store=steam") return "有正式奖项或提名记录的 Steam 作品";
  return view?.query ? formatFilterSummary(view.query) : "当前统计范围";
}

export function renderTopbarStatsWithViews({
  scopeLabel = "总收藏",
  scopedOwnedCount = 0,
  pinnedProgress = [],
  watchedSalesCount = null,
  watchedViews = [],
  regionName = "",
  regParam = "",
} = {}) {
  const regExtra = regParam ? { reg: regParam } : {};
  const collHref = `#collection${regParam ? `?reg=${encodeURIComponent(regParam)}` : ""}`;
  const pinnedHtml = pinnedProgress.slice(0, MAX_TOPBAR_PINS).map(v => {
    const href = buildWorksHref(v.query, { own: "owned", ...regExtra });
    const tip = `${v.name} (当前范围：${describeViewScope(v)})`;
    return `<a href="${esc(href)}" title="${esc(tip)}">${esc(v.name)} <b>${fmtNum(v.ownedCount)} / ${fmtNum(v.totalCount)}</b></a>`;
  }).join("");

  const firstWatch = watchedViews[0];
  const saleLabel = firstWatch?.sale_label || "打折作品";
  const saleHref = firstWatch
    ? buildWorksHref(firstWatch.query, { deal: "sale", own: "unowned", sort: "disc_desc", ...regExtra })
    : buildWorksHref("award=any_award&store=steam", { deal: "sale", own: "unowned", sort: "disc_desc", ...regExtra });
  const scopeNames = watchedViews.map(v => v.name).filter(Boolean).join(" / ") || "重点收藏";
  const saleTitle = regionName
    ? `${regionName}当前打折、尚未拥有的作品 (范围：${scopeNames})`
    : `当前打折、尚未拥有的作品 (范围：${scopeNames})`;
  const saleHtml = watchedViews.length
    ? `<a class="stat-sale" href="${esc(saleHref)}" title="${esc(saleTitle)}">${esc(saleLabel)}${watchedSalesCount != null ? ` <b>${fmtNum(watchedSalesCount)}</b>` : ""}</a>`
    : "";

  return `<div class="topbar-stats-bar"><div class="wrap topbar-stats" id="topbar-stats">
    <a href="${esc(collHref)}" title="查看当前统计范围内的全部个人收藏">${esc(scopeLabel)} <b>${fmtNum(scopedOwnedCount)}</b> 部</a>
    ${pinnedHtml}
    ${saleHtml}
    ${renderTopbarCustomizeTrigger()}
  </div></div>`;
}

export function renderFilterSavedViewControls(currentQuery = "", savedViews = [], options = {}) {
  const query = String(currentQuery || "").trim();
  const views = Array.isArray(savedViews) ? savedViews : [];
  const regExtra = options.regParam ? { reg: options.regParam } : {};
  const saveBtn = query
    ? `<button type="button" class="sv-btn" data-cust-open="save-filter" data-sv-query="${esc(query)}" aria-haspopup="dialog">保存筛选</button>`
    : "";
  const listHtml = views.length
    ? views.map(v => {
        const href = buildWorksHref(v.query, regExtra);
        const badges = [v.pin_topbar ? "顶栏" : "", v.watch_sales ? "折扣" : ""].filter(Boolean).join(" · ");
        return `<a class="sv-menu-item" href="${esc(href)}" data-sv-close-menu>
          <span>${esc(v.name)}</span>
          ${badges ? `<small>${esc(badges)}</small>` : ""}
        </a>`;
      }).join("")
    : `<p class="sv-menu-empty">暂无已保存筛选</p>`;

  return `<div class="sv-controls" id="sv-controls">
    ${saveBtn}
    <div class="sv-picker">
      <button type="button" class="sv-btn" id="btn-sv-menu" aria-controls="sv-menu" aria-expanded="false">已保存筛选 <span aria-hidden="true">▾</span></button>
      <div class="sv-menu" id="sv-menu" hidden>
        ${listHtml}
        <hr class="sv-menu-sep">
        <button type="button" class="sv-menu-manage" data-cust-open="customize">管理已保存筛选…</button>
      </div>
    </div>
  </div>`;
}

export function renderSaveFilterDialog(currentQuery = "", errorMsg = "") {
  return `<dialog id="cust-save-dialog" class="cust-dialog cust-mini-dialog" aria-labelledby="cust-save-title">
    <div class="cust-dialog-head">
      <h2 id="cust-save-title">保存当前筛选</h2>
      <button type="button" class="cust-close-btn" data-cust-close aria-label="关闭窗口">✕</button>
    </div>
    <div class="cust-dialog-body">
      ${errorMsg ? `<p class="cust-alert" role="alert">${esc(errorMsg)}</p>` : ""}
      <form class="cust-profile-form" data-cust-form="save-filter">
        <input type="hidden" name="query" value="${esc(currentQuery)}">
        <label class="cust-field">
          <span>名称</span>
          <input type="text" name="name" id="cust-save-name" maxlength="28" placeholder="例如：日式解谜精选、Switch 独立佳作" required autocomplete="off">
          <small>筛选条件：${esc(formatFilterSummary(currentQuery))}</small>
        </label>
        <label class="cust-check-row">
          <input type="checkbox" name="track_progress" checked>
          <span><strong>追踪收集进度</strong></span>
        </label>
        <label class="cust-check-row">
          <input type="checkbox" name="watch_sales" checked>
          <span><strong>追踪打折作品</strong><small>在顶栏汇总尚未拥有的打折作品数.</small></span>
        </label>
        <div class="cust-foot">
          <small class="muted" id="cust-save-status"></small>
          <button type="submit" class="cust-btn-primary">保存</button>
        </div>
      </form>
    </div>
  </dialog>`;
}

export function renderCustomizeModal(prefs, options = {}) {
  const scope = prefs?.collection_scope || {};
  const views = Array.isArray(prefs?.saved_views) ? prefs.saved_views : [];
  const pinnedCount = views.filter(v => v.pin_topbar).length;
  const resolvedLabel = resolveCollectionScopeLabel(scope);
  const supportsAcq = Boolean(options.supportsFreeAcquisition);
  const errHtml = options.errorMsg ? `<p class="cust-alert" role="alert">${esc(options.errorMsg)}</p>` : "";

  const viewRows = views.length
    ? views.map(v => {
        const pinDisabled = !v.pin_topbar && pinnedCount >= MAX_TOPBAR_PINS;
        return `<article class="cust-view-row" data-cust-view="${esc(v.id)}">
          <div class="cust-view-top">
            <input type="text" class="cust-view-name" data-cust-rename="${esc(v.id)}" value="${esc(v.name)}" maxlength="28" aria-label="名称">
            <button type="button" class="cust-view-del" data-cust-delete="${esc(v.id)}" title="删除此筛选">删除</button>
          </div>
          <p class="cust-view-query">${esc(formatFilterSummary(v.query))}</p>
          <div class="cust-view-flags">
            <label><input type="checkbox" data-cust-flag="pin_topbar" data-cust-id="${esc(v.id)}" ${v.pin_topbar ? "checked" : ""}${pinDisabled ? " disabled" : ""}> 显示在顶栏</label>
            <label><input type="checkbox" data-cust-flag="track_progress" data-cust-id="${esc(v.id)}" ${v.track_progress ? "checked" : ""}> 追踪进度</label>
            <label><input type="checkbox" data-cust-flag="watch_sales" data-cust-id="${esc(v.id)}" ${v.watch_sales ? "checked" : ""}> 追踪折扣</label>
          </div>
        </article>`;
      }).join("")
    : `<p class="muted">当前没有已保存筛选, 可在作品目录筛选后点击「保存筛选」添加.</p>`;

  return `<dialog id="cust-dialog" class="cust-dialog" aria-labelledby="cust-dialog-title">
    <div class="cust-dialog-head">
      <h2 id="cust-dialog-title">顶栏定制</h2>
      <button type="button" class="cust-close-btn" data-cust-close aria-label="关闭窗口">✕</button>
    </div>
    <div class="cust-dialog-body">
      ${errHtml}
      <section class="cust-subblock">
        <h3>收藏统计范围</h3>
        <p>调整顶栏「<strong>${esc(resolvedLabel)}</strong>」的统计范围.</p>
        <label class="cust-check-row">
          <input type="checkbox" data-cust-scope="exclude_free_games" ${scope.exclude_free_games ? "checked" : ""}>
          <span><strong>排除免费游戏</strong><small>切换为「付费收藏」.</small></span>
        </label>
        <label class="cust-check-row">
          <input type="checkbox" data-cust-scope="exclude_free_acquisition" ${scope.exclude_free_acquisition ? "checked" : ""}${supportsAcq ? "" : " disabled"}>
          <span><strong>排除免费领取${supportsAcq ? "" : " (登录后可用)"}</strong><small>排除限时免费领取及赠品.</small></span>
        </label>
        <label class="cust-check-row">
          <input type="checkbox" data-cust-scope="mainstream_only" ${scope.mainstream_only ? "checked" : ""}>
          <span><strong>仅统计主目录作品</strong><small>不包含视觉小说库.</small></span>
        </label>
      </section>

      <section class="cust-subblock">
        <div class="cust-sec-head">
          <h3>已保存筛选 (${views.length})</h3>
          <small class="muted">顶栏最多显示 ${MAX_TOPBAR_PINS} 项 (当前 ${pinnedCount} / ${MAX_TOPBAR_PINS})</small>
        </div>
        <div class="cust-view-list">${viewRows}</div>
      </section>

      <div class="cust-foot">
        <button type="button" class="cust-btn-subtle" data-cust-action="reset-defaults">恢复默认设置</button>
        <button type="button" class="cust-btn-primary" data-cust-close>完成</button>
      </div>
    </div>
  </dialog>`;
}

function mountDialog(id, html) {
  if (typeof document === "undefined") return null;
  document.getElementById(id)?.remove();
  const host = document.createElement("div");
  host.innerHTML = html;
  const dialog = host.firstElementChild;
  document.body.append(dialog);
  if (typeof dialog.showModal === "function") dialog.showModal();
  else dialog.setAttribute("open", "");
  return dialog;
}

export function closeCustomizeModals() {
  if (typeof document === "undefined") return;
  for (const id of ["cust-dialog", "cust-save-dialog"]) {
    const dlg = document.getElementById(id);
    if (!dlg) continue;
    if (dlg.open && typeof dlg.close === "function") dlg.close();
    dlg.remove();
  }
}

export function openCustomizeModal(store = defaultSavedViews, options = {}) {
  return mountDialog("cust-dialog", renderCustomizeModal(store.getPrefs(), options));
}

function reopenCustomize(store, opts, focusSel = "") {
  const old = document.getElementById("cust-dialog");
  const tops = [old?.scrollTop || 0, old?.querySelector(".cust-dialog-body")?.scrollTop || 0];
  const dlg = openCustomizeModal(store, opts);
  if (dlg) {
    dlg.scrollTop = tops[0];
    const body = dlg.querySelector(".cust-dialog-body");
    if (body) body.scrollTop = tops[1];
    if (focusSel) dlg.querySelector(focusSel)?.focus();
  }
  return dlg;
}

export function openSaveFilterDialog(query = "", errorMsg = "") {
  const dlg = mountDialog("cust-save-dialog", renderSaveFilterDialog(query, errorMsg));
  dlg?.querySelector("#cust-save-name")?.focus();
  return dlg;
}

function closeSavedMenu() {
  const menu = document.getElementById("sv-menu");
  if (menu) menu.hidden = true;
  document.getElementById("btn-sv-menu")?.setAttribute("aria-expanded", "false");
}

const boundCustomizeDocs = new WeakSet();

export function bindCustomizeModal(store = defaultSavedViews, callbacks = {}) {
  if (typeof document === "undefined" || boundCustomizeDocs.has(document)) return;
  boundCustomizeDocs.add(document);
  const refresh = () => callbacks.onPrefsUpdated?.(store.getPrefs());
  const modalOpts = () => ({ supportsFreeAcquisition: Boolean(callbacks.supportsFreeAcquisition?.()) });

  document.addEventListener("click", e => {
    const svTrig = e.target.closest("#btn-sv-menu");
    if (svTrig) {
      const menu = document.getElementById("sv-menu");
      if (!menu) return;
      const open = menu.hidden;
      menu.hidden = !open;
      svTrig.setAttribute("aria-expanded", String(open));
      return;
    }
    if (!e.target.closest("#sv-controls") || e.target.closest("[data-sv-close-menu]")) closeSavedMenu();
    if (e.target.closest("[data-cust-close]")) { closeCustomizeModals(); return; }
    if (e.target.matches?.("dialog#cust-dialog, dialog#cust-save-dialog")) {
      const r = e.target.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeCustomizeModals();
      return;
    }
    const openBtn = e.target.closest("[data-cust-open]");
    if (openBtn) {
      closeSavedMenu();
      if (openBtn.dataset.custOpen === "customize") openCustomizeModal(store, modalOpts());
      else if (openBtn.dataset.custOpen === "save-filter") openSaveFilterDialog(openBtn.dataset.svQuery || "");
      return;
    }
    const delBtn = e.target.closest("[data-cust-delete]");
    if (delBtn) {
      if (delBtn.dataset.confirming !== "1") {
        delBtn.dataset.confirming = "1";
        delBtn.textContent = "确认删除";
        delBtn.setAttribute("aria-label", "再次点击确认删除此筛选");
        return;
      }
      store.deleteSavedView(delBtn.dataset.custDelete);
      reopenCustomize(store, modalOpts());
      refresh();
      return;
    }
    if (e.target.closest('[data-cust-action="reset-defaults"]')) {
      store.resetToDefaults();
      reopenCustomize(store, modalOpts(), '[data-cust-action="reset-defaults"]');
      refresh();
    }
  });

  document.addEventListener("change", e => {
    if (e.target.matches("[data-cust-scope]")) {
      const key = e.target.dataset.custScope;
      store.updateCollectionScope({ [key]: Boolean(e.target.checked) });
      reopenCustomize(store, modalOpts(), `[data-cust-scope="${key}"]`);
      refresh();
      return;
    }
    if (e.target.matches("[data-cust-flag]")) {
      const id = e.target.dataset.custId;
      const flag = e.target.dataset.custFlag;
      try {
        store.updateSavedView(id, { [flag]: Boolean(e.target.checked) });
        const escId = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(id) : id.replace(/["\\]/g, "\\$&");
        reopenCustomize(store, modalOpts(), `[data-cust-flag="${flag}"][data-cust-id="${escId}"]`);
        refresh();
      } catch (err) {
        reopenCustomize(store, { ...modalOpts(), errorMsg: err.message });
      }
      return;
    }
    if (e.target.matches("[data-cust-rename]")) {
      try {
        store.updateSavedView(e.target.dataset.custRename, { name: e.target.value });
        refresh();
      } catch (err) {
        reopenCustomize(store, { ...modalOpts(), errorMsg: err.message });
      }
    }
  });

  document.addEventListener("submit", e => {
    const form = e.target.closest('[data-cust-form="save-filter"]');
    if (!form) return;
    e.preventDefault();
    try {
      store.addSavedView({
        name: form.elements.name?.value || "",
        query: form.elements.query?.value || "",
        track_progress: Boolean(form.elements.track_progress?.checked),
        watch_sales: Boolean(form.elements.watch_sales?.checked),
        pin_topbar: false,
      });
      closeCustomizeModals();
      refresh();
    } catch (err) {
      openSaveFilterDialog(form.elements.query?.value || "", err.message);
    }
  });

  document.addEventListener("keydown", e => {
    if (e.key === "Escape") closeSavedMenu();
  });
}
