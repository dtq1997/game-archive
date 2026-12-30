import { CATALOG, DESC_WID_SET, mainWorks, ALL_WORKS, novels, releases, commercialPrices, entity, isFullCatalogLoaded, isBootCoveredWorksRoute } from "../core/data.js";
import { coverUrl } from "../core/cdn.js";
import { parseFacetsFromParams, releaseResults } from "../core/filter.js";
import { sortReleases, setSortFilters, rebuildSwitchOrdAnchors } from "../core/sort.js";
import { layoutOf, change, to } from "../core/router.js";
import { supplement } from "../core/supplement.js";
import { esc, fmtNum, line } from "../core/format.js";
import { tabs, page, searchInput } from "../components/ui.js";
import { directoryLinks } from "../components/omnisearch.js";
import { filterBar } from "../components/filter_bar.js";
import { workList, releaseCard, cover } from "../components/work_card.js";

const WATERMARK_SVG = `<svg class="front-watermark" viewBox="-11.9 -11.9 23.8 23.8" aria-hidden="true">
  <g fill="none" stroke="currentColor" stroke-width="0.14" stroke-linejoin="round">
    <polygon points="11.1962,-3.0000 8.1962,-8.1962 3.0000,-11.1962 -3.0000,-11.1962 -8.1962,-8.1962 -11.1962,-3.0000 -11.1962,3.0000 -8.1962,8.1962 -3.0000,11.1962 3.0000,11.1962 8.1962,8.1962 11.1962,3.0000"/>
    <polygon points="-11.196,3.000 -10.196,4.732 -7.964,0.866 -9.464,0 -7.464,0 -6.464,-1.732 -7.964,-0.866 -10.196,-4.732 -11.196,-3.000"/>
    <polygon points="-9.696,5.598 -9.196,6.464 -4.732,6.464 -4.732,8.196 -3.732,6.464 -1.732,6.464 -5.598,4.232 -6.464,5.732 -6.464,3.732"/>
    <polygon points="-4.732,-2.732 -3.000,-3.732 -4.732,-3.732 -4.732,-6.464 -9.196,-6.464 -9.696,-5.598"/>
    <polygon points="-3.000,11.196 -1.000,11.196 -3.232,7.330 -1.732,6.464 -3.732,6.464 -4.732,8.196 -4.732,6.464 -9.196,6.464 -8.196,8.196"/>
    <polygon points="-6.464,3.732 -8.196,2.732 -6.464,2.732 -6.464,-1.732 -7.464,0 -9.464,0 -7.964,0.866 -10.196,4.732 -9.696,5.598"/>
    <polygon points="0,11.196 1.000,11.196 3.232,7.330 0.866,5.964 1.732,4.464 0,5.464"/>
    <polygon points="-1.732,4.464 0,5.464 0,1.000 -1.732,1.000 0,0 0,-2.000 -0.866,-0.500 -4.732,-2.732 -4.732,-0.732"/>
    <polygon points="0.866,5.964 1.732,6.464 5.598,4.232 6.464,5.732 6.464,3.732 8.196,2.732 3.732,2.732 3.732,4.464 2.732,2.732"/>
    <polygon points="1.000,-3.732 2.000,-5.464 0.500,-4.598 -0.866,-6.964 -4.732,-4.732 -4.732,-3.732"/>
    <polygon points="8.196,8.196 9.196,6.464 4.732,6.464 4.732,8.196 3.732,6.464 1.732,6.464 3.232,7.330 1.000,11.196 3.000,11.196"/>
    <polygon points="9.696,5.598 10.196,4.732 7.964,0.866 9.464,0 7.464,0 6.464,-1.732 6.464,2.732 8.196,2.732 6.464,3.732"/>
    <polygon points="0,5.464 -1.732,4.464 -0.866,5.964 -3.232,7.330 -1.000,11.196 0,11.196"/>
    <polygon points="11.196,-3.000 10.196,-4.732 7.964,-0.866 6.464,-1.732 7.464,0 9.464,0 7.964,0.866 10.196,4.732 11.196,3.000"/>
    <polygon points="6.464,3.732 6.464,5.732 5.598,4.232 1.732,6.464 3.732,6.464 4.732,8.196 4.732,6.464 9.196,6.464 9.696,5.598"/>
    <polygon points="9.696,-5.598 9.196,-6.464 4.732,-6.464 4.732,-3.732 3.000,-3.732 4.732,-2.732"/>
    <polygon points="4.732,-0.732 4.732,-2.732 0.866,-0.500 1.732,1.000 0,0 -1.732,1.000 0,1.000 0,5.464 1.732,4.464"/>
    <polygon points="4.732,-3.732 4.732,-4.732 0.866,-6.964 1.732,-8.464 0,-7.464 -1.732,-8.464 0.500,-4.598 2.000,-5.464 1.000,-3.732"/>
    <polygon points="-3.732,1.000 -5.732,1.000 -4.232,1.866 -5.598,4.232 -1.732,6.464 -0.866,5.964"/>
    <polygon points="3.000,-11.196 1.000,-11.196 3.232,-7.330 4.732,-8.196 3.732,-6.464 4.732,-4.732 4.732,-6.464 9.196,-6.464 8.196,-8.196"/>
    <polygon points="0,-11.196 -1.000,-11.196 -3.232,-7.330 -4.732,-8.196 -3.732,-6.464 -4.732,-4.732 -0.866,-6.964 -1.732,-8.464 0,-7.464"/>
    <polygon points="4.732,-2.732 4.732,-0.732 5.598,-2.232 7.964,-0.866 10.196,-4.732 9.696,-5.598"/>
    <polygon points="-8.196,-8.196 -9.196,-6.464 -4.732,-6.464 -4.732,-4.732 -3.732,-6.464 -4.732,-8.196 -3.232,-7.330 -1.000,-11.196 -3.000,-11.196"/>
    <polygon points="0,-7.464 1.732,-8.464 0.866,-6.964 4.732,-4.732 3.732,-6.464 4.732,-8.196 3.232,-7.330 1.000,-11.196 0,-11.196"/>
    <polygon points="-9.696,-5.598 -10.196,-4.732 -7.964,-0.866 -5.598,-2.232 -4.732,-0.732 -4.732,-2.732"/>
    <polygon points="-3.000,-3.732 -4.732,-2.732 -0.866,-0.500 0,-2.000 0,0 1.732,1.000 0.866,-0.500 4.732,-2.732 3.000,-3.732"/>
    <polygon points="-5.598,-2.232 -6.464,-1.732 -6.464,2.732 -8.196,2.732 -6.464,3.732 -6.464,5.732 -4.232,1.866 -5.732,1.000 -3.732,1.000"/>
    <polygon points="2.732,2.732 3.732,4.464 3.732,2.732 6.464,2.732 6.464,-1.732 5.598,-2.232"/>
  </g>
</svg>`;

const CURATED_SHORTCUTS = [
  ["历届年度大奖", "#awards"],
  ["高口碑佳作", "#works?qual=mc_90&sort=rating"],
  ["经典系列", "#series"],
  ["核心主创", "#people?cls=core"],
  ["当前史低", "#works?deal=low&sort=disc_desc"],
];

let featuredPoolCache = null;
let featuredOffset = 0;
const excerptCache = new Map();

function featuredPool() {
  if (featuredPoolCache && featuredPoolCache.len === mainWorks.length) return featuredPoolCache.list;
  const list = mainWorks.filter(w =>
    !w.isNonGame
    && w.cov && !/^st:\d+$/.test(w.cov)
    && DESC_WID_SET.has(w.id)
    && w.wins >= 2
    && ((w.mc || 0) >= 88 || (w.oc || 0) >= 88)
  );
  list.sort((a, b) => ((b.mc || b.oc || 0) * 2 + Math.min(b.wins, 30)) - ((a.mc || a.oc || 0) * 2 + Math.min(a.wins, 30)) || a.id.localeCompare(b.id));
  const capped = list.slice(0, 120);
  featuredPoolCache = { len: mainWorks.length, list: capped };
  return capped;
}

function dailyBaseIndex(n) {
  if (!n) return 0;
  const now = new Date();
  const today = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
  let h = 2166136261;
  for (let i = 0; i < today.length; i += 1) {
    h ^= today.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % n;
}

function pickFeaturedWork() {
  const pool = featuredPool();
  if (!pool.length) return null;
  const idx = (dailyBaseIndex(pool.length) + featuredOffset) % pool.length;
  return pool[idx];
}

function featureCardHtml(w) {
  if (!w) return "";
  const bgUrl = coverUrl(w.cov, "card");
  const bgHtml = bgUrl && /^https:\/\//.test(bgUrl)
    ? `<div class="front-feat-bg" aria-hidden="true"><img src="${esc(bgUrl)}" alt="" loading="eager" decoding="async" referrerpolicy="no-referrer"></div>`
    : "";
  const cachedDesc = excerptCache.get(w.id);
  const fallback = w.genres?.slice(0, 2).join(" / ") || "";
  const meta = line(w.year, w.dev, w.mc && `Metacritic ${w.mc}`, w.wins && `获奖 ${w.wins} 次`);
  return `<aside class="front-feature" id="front-feature" data-front-wid="${esc(w.id)}" data-front-shard="${esc(w.shard ?? "")}">
    ${bgHtml}
    <a class="front-feat-cover" href="${to("work", w.id)}" aria-label="${esc(w.title)}">${cover(w.cov, w.title, true)}</a>
    <div class="front-feat-body">
      <div class="front-feat-top">
        <span class="front-feat-kicker">卷首精选</span>
        <button type="button" class="front-next-btn" id="btn-front-next">换一部</button>
      </div>
      <a class="front-feat-title" href="${to("work", w.id)}">${esc(w.title)}</a>
      <p class="front-feat-meta">${esc(meta)}</p>
      <p class="front-feat-excerpt" data-front-excerpt="${esc(w.id)}">${esc(cachedDesc || fallback)}</p>
      <a class="front-feat-more" href="${to("work", w.id)}">查看条目 →</a>
    </div>
  </aside>`;
}

export async function loadFrontispieceExcerpt(root) {
  const box = root?.querySelector?.("#front-feature");
  if (!box) return;
  const wid = box.dataset.frontWid;
  const shard = box.dataset.frontShard;
  if (!wid) return;
  let text = excerptCache.get(wid);
  if (!text) {
    try {
      const shardNum = shard !== "" && Number.isFinite(Number(shard)) ? Number(shard) : undefined;
      const detail = await entity("works", wid, shardNum);
      const raw = (detail?.desc || detail?.origin || "").replace(/\s+/g, " ").trim();
      if (raw) {
        text = raw.length > 140 ? raw.slice(0, 140) + "…" : raw;
        excerptCache.set(wid, text);
      }
    } catch {
      return;
    }
  }
  const slot = root.querySelector(`[data-front-excerpt="${CSS.escape(wid)}"]`);
  if (slot && text && slot.isConnected) slot.textContent = text;
}

export function cycleFrontispiece(root) {
  const box = root?.querySelector?.("#front-feature");
  if (!box) return;
  featuredOffset += 1;
  const next = pickFeaturedWork();
  if (!next) return;
  box.outerHTML = featureCardHtml(next);
  root.querySelector("#btn-front-next")?.focus();
  void loadFrontispieceExcerpt(root);
}

function isCleanHome(ctx) {
  if (ctx.view !== "works") return false;
  for (const [k, v] of ctx.p) {
    if (k === "reg" || k === "layout") continue;
    if (k === "page" && (!v || v === "1")) continue;
    if (v) return false;
  }
  return true;
}

function frontispiece() {
  const s = CATALOG?.stats;
  if (!s) return "";
  const feat = pickFeaturedWork();
  const scaleItems = [
    `<b>${fmtNum(s.total_works)}</b> 部作品`,
    `<b>${fmtNum(s.game_series)}</b> 个系列`,
    `<b>${fmtNum(s.total_people)}</b> 位创作者`,
    `<b>${fmtNum(s.award_series)}</b> 项游戏奖项`,
  ];
  const linksHtml = CURATED_SHORTCUTS.map(([lbl, href]) =>
    `<a class="front-chip" href="${esc(href)}">${esc(lbl)}</a>`
  ).join("");
  return `<section class="frontispiece" aria-label="游典导览">
    ${WATERMARK_SVG}
    <div class="front-lead">
      <p class="eyebrow">LUDEX · VIDEO GAME ARCHIVE</p>
      <p class="front-scale">${scaleItems.map(x => `<span>${x}</span>`).join(`<i aria-hidden="true">·</i>`)}</p>
      <nav class="front-shortcuts" aria-label="精选入口">${linksHtml}</nav>
    </div>
    ${featureCardHtml(feat)}
  </section>`;
}

export async function render(ctx) {
  const { view, p } = ctx;
  const { f } = parseFacetsFromParams(view, p);
  const vnToggle = view === "works"
    ? `<a class="vn-toggle-pill" aria-pressed="${f.incVn}" href="${esc(change(ctx, { vn: f.incVn ? null : "1", scope: null, kind: null, page: null }))}" title="在结果中包含视觉小说">含视觉小说</a>`
    : "";
  const title = `<div class="catalog-title"><h1>${view === "works" ? "作品目录" : "发行版本"}</h1>
    ${tabs([["works", "作品"], ["releases", "发行版本"]], view, "switch")}
    ${vnToggle}
    ${searchInput(p, view === "works" ? "搜索作品或开发商" : "搜索发行版本")}</div>`;
  if (view === "works") {
    const expanded = f.incVn || f.quals.has("has_desc") || [...f.genres].some(t => t === "visual_novel" || t.startsWith("vn."));
    if (expanded) await novels();
    const pool = expanded ? ALL_WORKS : mainWorks;
    const totalOverride = !expanded && !isFullCatalogLoaded() && isBootCoveredWorksRoute(p) && !p.get("sort")
      ? (CATALOG?.stats?.mainstream_games || null)
      : null;
    const [suggestions, list] = await Promise.all([directoryLinks(f.q), workList(ctx, pool, { catalog: true, totalOverride })]);
    const masthead = isCleanHome(ctx) ? frontispiece() : "";
    return masthead + title + suggestions + list;
  }
  const bundles = !f.xstores.has("steam") && (!f.stores.size || f.stores.has("steam"))
    && (!f.rkinds.size || f.rkinds.has("bundle")) && !f.xrkinds.has("bundle") && (!f.prods.size || f.prods.has("comp"));
  const [pool] = await Promise.all([releases(bundles), commercialPrices(ctx, f).catch(error => console.warn("价格加载失败", error))]);
  const extra = f.q?.trim() ? await supplement(f.q).catch(() => ({ incomplete: true })) : {};
  const seen = new Set(pool.map(r => r.id));
  const rows = extra.items?.length ? pool.concat(extra.items.filter(r => !seen.has(r.id))) : pool;
  const items = await releaseResults(ctx, f, p, rows);
  setSortFilters(f);
  if (f.sort?.startsWith("acq_")) rebuildSwitchOrdAnchors();
  const sorted = sortReleases(items, f.sort, f.batch);
  const exact = extra.exact && sorted.indexOf(extra.exact);
  if (exact > 0) sorted.unshift(...sorted.splice(exact, 1));
  const warning = extra.incomplete ? '<p class="muted">部分补充搜索结果未能加载，列表可能不完整。</p>' : "";
  return title + warning + filterBar(ctx, items.length, { unit: "个发行版本", layout: "list" })
    + page(ctx, sorted, r => releaseCard(r, f.batch), layoutOf(ctx, "list"));
}
