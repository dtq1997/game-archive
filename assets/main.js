if (typeof Object.hasOwn !== "function") {
  Object.hasOwn = (obj, prop) => Object.prototype.hasOwnProperty.call(obj, prop);
}
import { loadHeaders, refreshWorkCardsFamily, refreshWorkCardsLive } from "./components/work_card.js";
import { topbar, bindRegionPicker, refreshTopbarStats } from "./components/topbar.js";
import { initSearch } from "./components/omnisearch.js";
import { bindFilters } from "./components/filter_bar.js";
import { bindCustomizeModal } from "./components/customize_modal.js";
import { bindAccountModal, renderPublicProfileBanner } from "./components/account_modal.js";
import { bindFeedbackUi, renderDetailFeedbackStrip } from "./components/feedback.js";
import { onFamilyChange } from "./core/family.js";
import { defaultSavedViews } from "./core/saved_views.js";
import {
  cancelPendingView,
  defaultSession,
  handleAuthCallback,
  isOwner,
  onSessionChange,
  parseAuthCallbackHash,
  parsePublicProfileHash,
  viewPublicProfile,
} from "./core/session.js";
import { current, routes, change, rememberList } from "./core/router.js";
import { esc } from "./core/format.js";
import { upsertPriceNote } from "./core/regional.js";
import {
  bootstrap, commercialPrices, prepare, WORK_BY_ID, MULTISTORE_PRICES,
  mainWorks, syncLoadedOwnership, onLoadStatus, onLiveUpdate, isFullCatalogLoaded,
} from "./core/data.js";
import { bindWorkPrefetch } from "./core/prefetch.js";
import { triggerSync } from "./core/sync.js";

const main = document.querySelector("#main");
const bar = document.querySelector("#topbar");
const banner = document.querySelector("#mode-banner");
let sequence = 0;
let context;
let idleFullScheduled = false;
let pendingFamilyRender = false;

function ensureProgressBar() {
  let el = document.querySelector("#nav-progress");
  if (!el) {
    el = document.createElement("div");
    el.id = "nav-progress";
    el.setAttribute("aria-hidden", "true");
    document.body.prepend(el);
  }
  return el;
}

function skeletonForView(view, message = "正在读取档案…") {
  const status = `<p class="notice skel-status" role="status">${esc(message)}</p>`;
  if (view === "work" || view === "release") {
    return `${status}<div class="skel-wrap" aria-hidden="true">
      <div class="skel-hero"><div class="skel-cover skel-shimmer"></div><div class="skel-hero-lines">
        <div class="skel-bar is-xs skel-shimmer"></div>
        <div class="skel-bar is-lg skel-shimmer"></div>
        <div class="skel-bar is-md skel-shimmer"></div>
        <div class="skel-bar is-sm skel-shimmer"></div>
      </div></div>
      <div class="skel-cols"><div class="skel-col-main">
        <div class="skel-card skel-shimmer"></div>
        <div class="skel-card is-tall skel-shimmer"></div>
      </div><div class="skel-col-side"><div class="skel-card is-tall skel-shimmer"></div></div></div>
    </div>`;
  }
  if (view === "works" || view === "releases") {
    const cards = Array.from({ length: 10 }, () =>
      `<div class="skel-grid-card"><div class="skel-grid-cov skel-shimmer"></div><div class="skel-bar is-md skel-shimmer"></div><div class="skel-bar is-xs skel-shimmer"></div></div>`
    ).join("");
    return `${status}<div class="skel-wrap" aria-hidden="true"><div class="skel-grid">${cards}</div></div>`;
  }
  const rows = Array.from({ length: 8 }, () =>
    `<div class="skel-row"><div class="skel-bar is-md skel-shimmer"></div><div class="skel-bar is-sm skel-shimmer"></div></div>`
  ).join("");
  return `${status}<div class="skel-wrap" aria-hidden="true">${rows}</div>`;
}

  function maybeScheduleFullCatalogForSession() {
    if (idleFullScheduled || isFullCatalogLoaded()) return;
    const st = defaultSession.getSessionState();
    if (st.mode === "guest") return;
    idleFullScheduled = true;
    const run = () => {
      if (isFullCatalogLoaded()) return;
      void bootstrap().then(() => {
        if (context) refreshTopbarStats(context);
      }).catch(() => {});
    };
    if (typeof globalThis.requestIdleCallback === "function") {
      globalThis.requestIdleCallback(run, { timeout: 2500 });
    } else {
      setTimeout(run, 1200);
    }
  }

onLoadStatus(message => {
  if (main.getAttribute("aria-busy") !== "true") return;
  const slot = main.querySelector(".notice");
  if (slot && !slot.querySelector("button")) slot.textContent = message;
});

onLiveUpdate(() => {
  if (!context) return;
  refreshTopbarStats(context);
  if (main.getAttribute("aria-busy") === "true") return;
  if (["works", "tag", "series", "company", "person"].includes(context.view)) {
    refreshWorkCardsLive(main, context);
    upsertPriceNote(main, context);
  } else if (context.view === "work") {
    if (!main.querySelector("[data-work-coll]") && !main.querySelector(".markets[open]")) {
      void render();
    } else {
      void import("./views/work.js").then(m => m.refreshWorkLive?.(main, context)).catch(() => {});
    }
  } else if (context.view === "release" && !main.querySelector(".markets[open]")) {
    void render();
  }
});

async function render(priceAction) {
  const seq = ++sequence;
  const prog = ensureProgressBar();
  let delayTimer = 0;
  let barShown = false;
  const startBusyChrome = () => {
    if (seq !== sequence || barShown) return;
    barShown = true;
    prog.classList.remove("is-done");
    void prog.offsetWidth;
    prog.classList.add("is-active");
  };
  const next = current();
  next.priceAction = priceAction;
  const isInitialBoot = !context;
  const same = context?.view === next.view && context.id === next.id && context.publicHandle === next.publicHandle;
  const open = same && main.querySelector(".drawer[open]");
  const focus = same && document.activeElement?.matches?.("[data-search] input") ? document.activeElement : null;
  const scroll = same && next.p.get("page") === context.p.get("page") ? window.scrollY : 0;
  next.pending = message => {
    if (seq !== sequence) return;
    clearTimeout(delayTimer);
    delayTimer = 0;
    const status = document.createElement("p");
    status.className = "notice";
    status.setAttribute("role", "status");
    status.textContent = message;
    main.replaceChildren(status);
  };
  context = next;
  bar.innerHTML = topbar(next);
  if (banner) banner.innerHTML = renderPublicProfileBanner(defaultSession);
  main.setAttribute("aria-busy", "true");
  if (isInitialBoot || (priceAction === "retry" && main.querySelector("#retry"))) {
    main.innerHTML = skeletonForView(next.view);
    delayTimer = setTimeout(startBusyChrome, 120);
  } else if (!same) {
    delayTimer = setTimeout(() => {
      if (seq !== sequence) return;
      startBusyChrome();
      main.innerHTML = skeletonForView(next.view);
    }, 120);
  } else {
    delayTimer = setTimeout(startBusyChrome, 120);
  }
  const pubHandle = parsePublicProfileHash(location.hash);
  if (!pubHandle || defaultSession.getSessionState().publicProfile?.handle === pubHandle) {
    cancelPendingView();
  }
  try {
    if (parseAuthCallbackHash(location.hash)) {
      await bootstrap().catch(() => {});
      try { await handleAuthCallback(location.hash); } catch { /* error shown in modal/state */ }
      if (seq !== sequence) return;
      Object.assign(next, current());
    }
    if (pubHandle && defaultSession.getSessionState().publicProfile?.handle !== pubHandle) {
      await bootstrap().catch(() => {});
      if (seq !== sequence) return;
      if (defaultSession.getSessionState().publicProfile?.handle !== pubHandle) {
        try { await viewPublicProfile(pubHandle); } catch { /* error shown in view */ }
        if (seq !== sequence) return;
      }
    }
    const [module] = await Promise.all([import(`./views/${routes[next.view]}.js`), prepare(next)]);
    if (seq !== sequence) return;
    const html = await module.render(next);
    if (seq !== sequence) return;
    if (!["work", "release"].includes(next.view)) rememberList(location.hash || "#works");
    main.innerHTML = html;
    const fbStrip = !main.querySelector(":scope > .notice") ? renderDetailFeedbackStrip(next) : "";
    if (fbStrip) main.insertAdjacentHTML("beforeend", fbStrip);
    main.dataset.view = next.view;
    main.dataset.hash = location.hash;
    bar.innerHTML = topbar(next);
    if (banner) banner.innerHTML = renderPublicProfileBanner(defaultSession);
    upsertPriceNote(main, next);
    void loadHeaders(main);
    if (next.view === "work" && module.hydrateWorkPostPaint) void module.hydrateWorkPostPaint(main, next);
    if (next.view === "works" && module.loadFrontispieceExcerpt) void module.loadFrontispieceExcerpt(main);
    const isHome = next.view === "works" && !location.hash.includes("?");
    const headingText = main.querySelector("h1")?.firstChild?.textContent?.trim() || "目录";
    document.title = isHome ? "游典 · Ludex" : `${headingText} | 游典 · Ludex`;
    if (open && main.querySelector(".drawer")) main.querySelector(".drawer").open = true;
    const input = main.querySelector("[data-search] input");
    if (focus && input) {
      input.focus({ preventScroll: true });
      input.setSelectionRange(focus.selectionStart, focus.selectionEnd);
    }
    window.scrollTo(0, scroll);
    maybeScheduleFullCatalogForSession();
  } catch (error) {
    if (seq === sequence) main.innerHTML = `<p class="notice" role="alert">${esc(error.message)} <button id="retry">重新加载</button></p>`;
  } finally {
    clearTimeout(delayTimer);
    if (seq === sequence) {
      main.setAttribute("aria-busy", "false");
      if (barShown || prog.classList.contains("is-active")) {
        prog.classList.remove("is-active");
        prog.classList.add("is-done");
      }
      if (pendingFamilyRender) {
        pendingFamilyRender = false;
        queueMicrotask(() => applyFamilyChangeToView());
      }
    }
  }
}

document.addEventListener("click", e => {
  if (e.target.closest("#retry")) render("retry");
  else if (e.target.closest("[data-prices]")) render(e.target.closest("[data-prices]").dataset.prices);
  else if (e.target.closest("[data-live-sync]")) {
    if (isOwner()) void triggerSync(() => render());
    else void defaultSession.syncLibrary().then(() => render()).catch(() => {});
  }
  else if (e.target.closest("#btn-front-next")) void import("./views/catalog.js").then(m => m.cycleFrontispiece?.(main));
});
document.addEventListener("change", e => {
  if (!e.target.matches("[data-select]")) return;
  const { name, value } = e.target;
  const update = { [name]: value };
  if (context.view === "awards" && ["sector", "series", "edition"].includes(name)) {
    if (name === "sector") update.series = null;
    if (name !== "edition") update.edition = null;
    update.category = update.year = null;
  }
  if (context.view === "taxonomy" && name === "facet") {
    const liveQ = main.querySelector("#tax-atlas-q")?.value.trim() || "";
    update.q = liveQ || null;
  }
  location.hash = change(context, update);
});
document.addEventListener("submit", e => {
  if (!e.target.matches("[data-search]")) return;
  e.preventDefault();
  location.hash = change(context, { q: e.target.elements.q.value.trim() });
});
document.addEventListener("search", e => {
  if (!e.target.value && e.target.closest("[data-search]")) location.hash = change(context, { q: null });
}, true);
window.addEventListener("hashchange", () => render());
bindRegionPicker(code => { if (context) location.hash = change(context, { reg: code === "cn" ? null : code }); });
bindCustomizeModal(defaultSavedViews, {
  onPrefsUpdated: async prefs => {
    const needsMs = prefs?.collection_scope?.exclude_free_games || prefs?.saved_views?.some(v => v.watch_sales && /gog|switch|nintendo/i.test(v.query || ""));
    if (WORK_BY_ID.size && context) refreshTopbarStats(context);
    const tasks = [];
    if (!isFullCatalogLoaded()) tasks.push(bootstrap().catch(() => {}));
    if (needsMs && !Object.keys(MULTISTORE_PRICES?.gog || {}).length) tasks.push(commercialPrices({}).catch(() => {}));
    if (tasks.length) {
      await Promise.all(tasks);
      if (context) refreshTopbarStats(context);
    } else {
      render();
    }
  },
});
bindAccountModal(defaultSession, {
  onRouteRefresh: () => render(),
  onNavigate: hash => { location.hash = hash; },
  getExportData: () => ({
    works: mainWorks.filter(w => w.ownVers.length),
    userWorkStatus: defaultSession.getActiveUserWorkStatus(),
  }),
});
bindFeedbackUi(defaultSession, {
  onNavigate: hash => { location.hash = hash; },
});
onSessionChange(() => {
  syncLoadedOwnership();
  if (banner) banner.innerHTML = renderPublicProfileBanner(defaultSession);
});
function applyFamilyChangeToView() {
  if (!context) return;
  if (main.getAttribute("aria-busy") === "true") {
    pendingFamilyRender = true;
    return;
  }
  if (context.view === "collection" && context.p.get("mode") === "family") {
    const active = document.activeElement;
    if (active && main.contains(active) && active.matches("input, textarea, select")) return;
    void render();
    return;
  }
  if (["works", "tag", "series", "company", "person"].includes(context.view)) {
    refreshWorkCardsFamily(main, context);
  } else if (context.view === "work") {
    void import("./views/work.js").then(m => m.refreshWorkFamily?.(main)).catch(() => {});
  } else if (["awards", "pools", "resources"].includes(context.view)) {
    void import("./views/awards.js").then(m => m.refreshAwardsFamily?.(main)).catch(() => {});
  }
}
onFamilyChange(applyFamilyChangeToView);
initSearch();
bindFilters();
bindWorkPrefetch();
render();
