/**
 * Editorial UI components for Collection Scope & Saved Views customization:
 *   - Topbar quiet `定制` trigger & customizable 3-metric stats strip
 *   - Filter-bar `保存筛选` trigger + 3-line save dialog + `已保存视图 ▾` menu
 *   - Topbar `定制` modal (scope toggles, saved-view rename/pin/delete, reset)
 *
 * Strictly Mainland zh-Hans, zero telegraphic Chinese, zero `(?<!参)与` in controls.
 */

import {
  defaultSavedViews,
  MAX_TOPBAR_PINS,
  resolveCollectionScopeLabel,
} from "../core/saved_views.js";
import { esc, fmtNum } from "../core/format.js";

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
  return `<button type="button" class="topbar-cust-btn" data-cust-open="customize" aria-haspopup="dialog" title="定制收藏统计口径或顶栏追踪指标">定制</button>`;
}

function describeViewScope(view) {
  if (view?.query === "award=any_award&store=steam") return "有正式奖项或提名记录的 Steam 作品";
  return view?.query ? `筛选条件 ${view.query}` : "当前收藏口径";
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
    const tip = `${v.name} (当前口径: ${describeViewScope(v)})`;
    return `<a href="${esc(href)}" title="${esc(tip)}">${esc(v.name)} <b>${fmtNum(v.ownedCount)} / ${fmtNum(v.totalCount)}</b></a>`;
  }).join("");

  const firstWatch = watchedViews[0];
  const saleLabel = firstWatch?.sale_label || "折扣数目";
  const saleHref = firstWatch
    ? buildWorksHref(firstWatch.query, { deal: "sale", own: "unowned", sort: "disc_desc", ...regExtra })
    : buildWorksHref("award=any_award&store=steam", { deal: "sale", own: "unowned", sort: "disc_desc", ...regExtra });
  const scopeNames = watchedViews.map(v => v.name).filter(Boolean).join(" / ") || "重点收藏";
  const saleTitle = regionName
    ? `${regionName}当前打折、尚未拥有的作品 (口径: ${scopeNames})`
    : `当前打折、尚未拥有的作品 (口径: ${scopeNames})`;
  const saleHtml = watchedViews.length
    ? `<a class="stat-sale" href="${esc(saleHref)}" title="${esc(saleTitle)}">${esc(saleLabel)}${watchedSalesCount != null ? ` <b>${fmtNum(watchedSalesCount)}</b>` : ""}</a>`
    : "";

  return `<div class="topbar-stats-bar"><div class="wrap topbar-stats" id="topbar-stats">
    <a href="${esc(collHref)}" title="查看当前口径下的全部个人收藏">${esc(scopeLabel)} <b>${fmtNum(scopedOwnedCount)}</b> 部</a>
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
    : `<p class="sv-menu-empty">暂无保存的筛选视图</p>`;

  return `<div class="sv-controls" id="sv-controls">
    ${saveBtn}
    <div class="sv-picker">
      <button type="button" class="sv-btn" id="btn-sv-menu" aria-haspopup="menu" aria-expanded="false">已保存视图 ▾</button>
      <div class="sv-menu" id="sv-menu" role="menu" hidden>
        ${listHtml}
        <hr class="sv-menu-sep">
        <button type="button" class="sv-menu-manage" data-cust-open="customize">管理视图及口径…</button>
      </div>
    </div>
  </div>`;
}

export function renderSaveFilterDialog(currentQuery = "", errorMsg = "") {
  return `<dialog id="cust-save-dialog" class="cust-dialog cust-mini-dialog" aria-labelledby="cust-save-title">
    <div class="cust-dialog-head">
      <div>
        <p class="cust-dialog-kicker">SAVED VIEW · 保存筛选</p>
        <h2 id="cust-save-title">保存当前筛选视图</h2>
      </div>
      <button type="button" class="cust-close-btn" data-cust-close aria-label="关闭窗口">✕</button>
    </div>
    <div class="cust-dialog-body">
      ${errorMsg ? `<p class="cust-alert" role="alert">${esc(errorMsg)}</p>` : ""}
      <form class="cust-profile-form" data-cust-form="save-filter">
        <input type="hidden" name="query" value="${esc(currentQuery)}">
        <label class="cust-field">
          <span>视图名称</span>
          <input type="text" name="name" id="cust-save-name" maxlength="28" placeholder="例如 日式解谜精选、Switch 独立佳作" required autocomplete="off">
          <small>筛选条件: <code>${esc(currentQuery)}</code></small>
        </label>
        <label class="cust-check-row">
          <input type="checkbox" name="track_progress" checked>
          <span><strong>追踪收集进度</strong><small>统计该筛选池内已拥有作品的完成比例.</small></span>
        </label>
        <label class="cust-check-row">
          <input type="checkbox" name="watch_sales" checked>
          <span><strong>追踪折扣数目</strong><small>在顶栏「折扣数目」中汇总该筛选池内尚未拥有的打折作品.</small></span>
        </label>
        <div class="cust-foot">
          <small class="muted" id="cust-save-status">仅保存在当前浏览器本地</small>
          <button type="submit" class="cust-btn-primary">保存视图</button>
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
            <input type="text" class="cust-view-name" data-cust-rename="${esc(v.id)}" value="${esc(v.name)}" maxlength="28" aria-label="视图名称">
            <button type="button" class="cust-view-del" data-cust-delete="${esc(v.id)}" title="删除此视图">删除</button>
          </div>
          <code class="cust-view-query">${esc(v.query)}</code>
          <div class="cust-view-flags">
            <label><input type="checkbox" data-cust-flag="pin_topbar" data-cust-id="${esc(v.id)}" ${v.pin_topbar ? "checked" : ""}${pinDisabled ? " disabled" : ""}> 顶栏钉选</label>
            <label><input type="checkbox" data-cust-flag="track_progress" data-cust-id="${esc(v.id)}" ${v.track_progress ? "checked" : ""}> 追踪进度</label>
            <label><input type="checkbox" data-cust-flag="watch_sales" data-cust-id="${esc(v.id)}" ${v.watch_sales ? "checked" : ""}> 追踪折扣</label>
          </div>
        </article>`;
      }).join("")
    : `<p class="muted">当前没有已保存的筛选视图, 可在作品目录筛选后点击「保存筛选」添加.</p>`;

  return `<dialog id="cust-dialog" class="cust-dialog" aria-labelledby="cust-dialog-title">
    <div class="cust-dialog-head">
      <div>
        <p class="cust-dialog-kicker">CUSTOMIZE · 顶栏指标定制</p>
        <h2 id="cust-dialog-title">收藏口径及保存视图</h2>
      </div>
      <button type="button" class="cust-close-btn" data-cust-close aria-label="关闭窗口">✕</button>
    </div>
    <div class="cust-dialog-body">
      ${errHtml}
      <section class="cust-subblock">
        <h3>收藏统计口径</h3>
        <p>控制顶栏第一项数字「<strong>${esc(resolvedLabel)}</strong>」的统计范围, 不影响实际拥有记录.</p>
        <label class="cust-check-row">
          <input type="checkbox" data-cust-scope="exclude_free_games" ${scope.exclude_free_games ? "checked" : ""}>
          <span><strong>排除免费游戏</strong><small>基于公开商店价格排除仅拥有免费版的作品, 切换为「付费收藏」口径.</small></span>
        </label>
        <label class="cust-check-row">
          <input type="checkbox" data-cust-scope="exclude_free_acquisition" ${scope.exclude_free_acquisition ? "checked" : ""}${supportsAcq ? "" : " disabled"}>
          <span><strong>排除免费领取途径${supportsAcq ? "" : " (登录云端账本后开放)"}</strong><small>按获取途径排除限时免费领取或赠品记录.</small></span>
        </label>
        <label class="cust-check-row">
          <input type="checkbox" data-cust-scope="mainstream_only" ${scope.mainstream_only ? "checked" : ""}>
          <span><strong>仅统计主流作品</strong><small>排除视觉小说专库条目, 仅统计主目录作品.</small></span>
        </label>
      </section>

      <section class="cust-subblock">
        <div class="cust-sec-head">
          <h3>已保存筛选视图 (${views.length})</h3>
          <small class="muted">顶栏最多钉选 ${MAX_TOPBAR_PINS} 项 (当前 ${pinnedCount}/${MAX_TOPBAR_PINS})</small>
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
      store.deleteSavedView(delBtn.dataset.custDelete);
      openCustomizeModal(store, modalOpts());
      refresh();
      return;
    }
    if (e.target.closest('[data-cust-action="reset-defaults"]')) {
      store.resetToDefaults();
      openCustomizeModal(store, modalOpts());
      refresh();
    }
  });

  document.addEventListener("change", e => {
    if (e.target.matches("[data-cust-scope]")) {
      const key = e.target.dataset.custScope;
      store.updateCollectionScope({ [key]: Boolean(e.target.checked) });
      openCustomizeModal(store, modalOpts());
      refresh();
      return;
    }
    if (e.target.matches("[data-cust-flag]")) {
      const id = e.target.dataset.custId;
      const flag = e.target.dataset.custFlag;
      try {
        store.updateSavedView(id, { [flag]: Boolean(e.target.checked) });
        openCustomizeModal(store, modalOpts());
        refresh();
      } catch (err) {
        openCustomizeModal(store, { ...modalOpts(), errorMsg: err.message });
      }
      return;
    }
    if (e.target.matches("[data-cust-rename]")) {
      store.updateSavedView(e.target.dataset.custRename, { name: e.target.value });
      refresh();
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
