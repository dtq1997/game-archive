import { CATALOG, WORK_BY_ID, creditsMeta, entity, fnv1aShard } from "./data.js";

const prefetched = new Set();
let inflight = 0;
const MAX_INFLIGHT = 2;
let hoverTimer = 0;
let hoverLink = null;
let bound = false;

function canPrefetch() {
  try {
    const c = navigator.connection;
    if (c?.saveData || /^(slow-)?2g$/.test(c?.effectiveType || "")) return false;
  } catch { /* ignore */ }
  return true;
}

function triggerWorkPrefetch(href) {
  if (!href || !CATALOG || !canPrefetch() || inflight >= MAX_INFLIGHT) return;
  const qIdx = href.indexOf("?");
  if (qIdx < 0) return;
  const rawId = new URLSearchParams(href.slice(qIdx + 1)).get("id");
  if (!rawId) return;
  const wid = CATALOG.work_redirects?.[rawId] || CATALOG.ed_wids?.[rawId] || rawId;
  if (!wid || /^work:switch-700[0-9]{11}$/.test(wid) || prefetched.has(wid)) return;
  const w = WORK_BY_ID.get(wid);
  if (!w && !(Number(CATALOG?.works_shards) > 0)) return;
  // Skip ambiguous legacy steam/gog/switch aliases that might redirect to #release rather than exist in works/<shard>
  if (!w && !/^work:(?:igdb|vndb|mobygames|hltb|thinky|ifdb|ld|manual|classic|award)-/.test(wid)) return;
  if (prefetched.size >= 64) prefetched.delete(prefetched.values().next().value);
  prefetched.add(wid);
  inflight += 1;
  const workShard = w?.shard ?? fnv1aShard(wid, CATALOG.works_shards || 512);
  const creditShard = fnv1aShard(wid, 128);
  Promise.allSettled([
    import("../views/work.js"),
    entity("works", wid, workShard),
    entity("credits", wid, creditShard),
    creditsMeta(),
  ]).finally(() => {
    inflight = Math.max(0, inflight - 1);
  });
}

export function bindWorkPrefetch() {
  if (bound || typeof document === "undefined") return;
  bound = true;

  document.addEventListener("pointerover", e => {
    if (e.pointerType !== "mouse") return;
    const a = e.target.closest?.('a[href^="#work?id="]');
    if (!a || a === hoverLink) return;
    clearTimeout(hoverTimer);
    hoverLink = a;
    hoverTimer = setTimeout(() => {
      hoverTimer = 0;
      triggerWorkPrefetch(a.getAttribute("href"));
    }, 65);
  }, { passive: true });

  document.addEventListener("pointerout", e => {
    if (!hoverLink) return;
    if (e.target.closest?.('a[href^="#work?id="]') === hoverLink && !hoverLink.contains(e.relatedTarget)) {
      clearTimeout(hoverTimer);
      hoverTimer = 0;
      hoverLink = null;
    }
  }, { passive: true });

  document.addEventListener("pointerdown", e => {
    if (e.button && e.button !== 0) return;
    const a = e.target.closest?.('a[href^="#work?id="]');
    if (!a) return;
    clearTimeout(hoverTimer);
    hoverTimer = 0;
    triggerWorkPrefetch(a.getAttribute("href"));
  }, { passive: true });
}
