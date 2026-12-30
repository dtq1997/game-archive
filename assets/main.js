import { loadHeaders } from "./components/work_card.js";
import { topbar, bindRegionPicker } from "./components/topbar.js";
import { initSearch } from "./components/omnisearch.js";
import { bindFilters } from "./components/filter_bar.js";
import { bindCustomizeModal } from "./components/customize_modal.js";
import { bindAccountModal, renderPublicProfileBanner } from "./components/account_modal.js";
import { defaultSavedViews } from "./core/saved_views.js";
import {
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
import { priceNote } from "./core/regional.js";
import { bootstrap, commercialPrices, prepare, WORK_BY_ID, MULTISTORE_PRICES, mainWorks, syncLoadedOwnership, ensureFullCatalog, isFullCatalogLoaded, onLoadStatus } from "./core/data.js";
import { triggerSync } from "./core/sync.js";

const main = document.querySelector("#main");
const bar = document.querySelector("#topbar");
const banner = document.querySelector("#mode-banner");
let sequence = 0;
let context;
let bgHydrateScheduled = false;

onLoadStatus(message => {
  if (main.getAttribute("aria-busy") !== "true") return;
  const slot = main.querySelector(".notice");
  if (slot && !slot.querySelector("button")) slot.textContent = message;
});

function scheduleBackgroundFullCatalog() {
  if (bgHydrateScheduled || isFullCatalogLoaded()) return;
  bgHydrateScheduled = true;
  setTimeout(() => {
    void ensureFullCatalog().catch(() => { bgHydrateScheduled = false; });
  }, 160);
}
async function render(priceAction) {
  const seq = ++sequence;
  if (parseAuthCallbackHash(location.hash)) {
    await bootstrap().catch(() => {});
    try { await handleAuthCallback(location.hash); } catch { /* error shown in modal/state */ }
    if (seq !== sequence) return;
  }
  const pubHandle = parsePublicProfileHash(location.hash);
  if (pubHandle && defaultSession.getSessionState().publicProfile?.handle !== pubHandle) {
    await bootstrap().catch(() => {});
    try { await viewPublicProfile(pubHandle); } catch { /* error shown in view */ }
    if (seq !== sequence) return;
  }
  const next = current();
  next.priceAction = priceAction;
  const same = context?.view === next.view && context.id === next.id && context.publicHandle === next.publicHandle;
  const open = same && main.querySelector(".drawer[open]");
  const focus = same && document.activeElement.matches("[data-search] input") ? document.activeElement : null;
  const scroll = same && next.p.get("page") === context.p.get("page") ? window.scrollY : 0;
  next.pending = message => {
    if (seq !== sequence) return;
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
  if (!same) main.innerHTML = '<p class="notice">正在读取档案…</p>';
  try {
    const [module] = await Promise.all([import(`./views/${routes[next.view]}.js`), prepare(next)]);
    if (seq !== sequence) return;
    const html = await module.render(next);
    if (seq !== sequence) return;
    if (!["work", "release"].includes(next.view)) rememberList(location.hash || "#works");
    main.innerHTML = html;
    bar.innerHTML = topbar(next);
    if (banner) banner.innerHTML = renderPublicProfileBanner(defaultSession);
    priceNote(main, next);
    void loadHeaders(main);
    if (next.view === "work" && module.loadWorkCcu) void module.loadWorkCcu(main);
    if (next.view === "work" && module.hydrateWorkMultiStorePrices) void module.hydrateWorkMultiStorePrices(main, next);
    if (next.view === "works" && module.loadFrontispieceExcerpt) void module.loadFrontispieceExcerpt(main);
    main.dataset.view = next.view;
    main.dataset.hash = location.hash;
    if ((next.view === "works" || next.view === "work") && !isFullCatalogLoaded()) {
      scheduleBackgroundFullCatalog();
    }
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
  } catch (error) {
    if (seq === sequence) main.innerHTML = `<p class="notice" role="alert">${esc(error.message)} <button id="retry">重新加载</button></p>`;
  } finally {
    if (seq === sequence) main.setAttribute("aria-busy", "false");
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
    const tasks = [];
    if (!WORK_BY_ID.size) tasks.push(bootstrap().catch(() => {}));
    const needsMs = prefs?.collection_scope?.exclude_free_games || prefs?.saved_views?.some(v => v.watch_sales && /gog|switch|nintendo/i.test(v.query || ""));
    if (needsMs && !Object.keys(MULTISTORE_PRICES?.gog || {}).length) tasks.push(commercialPrices({}).catch(() => {}));
    if (tasks.length) await Promise.all(tasks);
    render();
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
onSessionChange(() => {
  syncLoadedOwnership();
  if (banner) banner.innerHTML = renderPublicProfileBanner(defaultSession);
});
initSearch();
bindFilters();
render();
