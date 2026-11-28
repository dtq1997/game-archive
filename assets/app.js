import { coverUrl, fallbackCoverUrl, iconUrl, monogramText } from "./cdn.js?v=20261129-1";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtNum = n => Number(n ?? 0).toLocaleString("zh-CN");
const normSearch = s => String(s ?? "").normalize("NFKC").toLowerCase().trim();

const SHARE_LABELS = {
  steam_family: "Steam 家庭共享",
  switch_virtual_card: "Switch 虚拟游戏卡",
  gog_drm_free: "GOG 无 DRM",
};

const SYS_SHORT = {
  "Windows": "Win",
  "macOS": "Mac",
  "Linux": "Linux",
  "Nintendo Switch": "Switch",
  "Nintendo Switch 2": "Switch 2",
  "PlayStation 5": "PS5",
  "PlayStation 4": "PS4",
  "Xbox One": "Xbox",
  "Xbox Series X|S": "XSX|S",
};

const RESULT_LABELS = {
  winner: "获奖",
  inductee: "入选名人堂",
  runner_up: "亚军 / 银赏",
  third_place: "季军 / 铜赏",
  finalist: "提名 / 入围",
  jury_selection: "审查委员会推荐",
  honorable_mention: "荣誉提及",
};

const EDITION_KIND_LABELS = {
  original: "原版",
  port: "平台移植版",
  remaster: "高清复刻 / 升级版",
  complete_edition: "完全版 / 豪华版",
  vr_edition: "VR 版本",
  upgrade_pack: "版本升级包",
};

const REL_LABELS = {
  remake_of: ["重做自原作", "完全重做作品"],
  sequel_to: ["前作", "续作"],
  spinoff_of: ["本篇原作", "衍生作品"],
  expansion_of: ["所属本体", "扩展资料片"],
  dlc_of: ["所属本体", "DLC 内容"],
  soundtrack_of: ["对应游戏", "原声音轨"],
  requires: ["依赖作品", "关联内容"],
};

const OFFER_KIND_LABELS = {
  game: "游戏本体",
  edition_bundle: "套装 / 豪华版",
  dlc: "DLC / 扩展",
  soundtrack: "原声音轨",
  demo: "试玩 / 测试版",
  other: "其他",
};

let CATALOG = null;
let AWARDS = null;
let COLLECTION = null;
let VN_LOADED = false;
let ALL_WORKS = [];
let MAINSTREAM_WORKS = [];
let WORK_BY_ID = new Map();
const SHARD_CACHE = new Map();

let currentLayout = "grid";
let catalogScope = "mainstream";
let awardMode = "overview";
let collMode = "works";
let lastListHash = "#catalog";

async function loadJson(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`HTTP ${res.status} loading ${path}`);
  return res.json();
}

/*
 * Version tuple v:
 * [0:store, 1:systems, 2:share_mode, 3:deck_st, 4:acquired_at, 5:acquired_order, 6:acq_prec, 7:edition_label, 8:own_st]
 */
function hydrateWork(row, isVnSpecialist = false) {
  if (isVnSpecialist) {
    const [id, title, subtitle, year, cov, dev, plats, shard] = row;
    return {
      id, title, subtitle, year, cov, icon: null,
      genres: ["视觉小说"], plats: plats ?? [], dev,
      wins: 0, noms: 0, vers: [], ownVers: [], borrowedVers: [],
      deck: null, spct: null, mc: null, shard,
      tier: "specialist_vn",
      search: normSearch([title, subtitle, dev].filter(Boolean).join(" ")),
    };
  }
  const [id, title, subtitle, year, cov, icon, genres, plats, dev, wins, noms, vers, deck, spct, mc, shard] = row;
  const vList = vers ?? [];
  const ownVers = vList.filter(v => v[8] === "owned");
  const borrowedVers = vList.filter(v => v[8] === "borrowed_family");
  return {
    id, title, subtitle, year, cov, icon,
    genres: genres ?? [], plats: plats ?? [], dev,
    wins: wins ?? 0, noms: noms ?? 0,
    vers: vList, ownVers, borrowedVers,
    deck, spct, mc, shard,
    tier: "mainstream",
    search: normSearch([title, subtitle, dev, ...(genres ?? [])].filter(Boolean).join(" ")),
  };
}

/**
 * Core Existential Quantifier over Owned Playable Versions:
 * Returns all concrete versions v of work w that SIMULTANEOUSLY satisfy every active version-level predicate!
 */
function matchingVersions(w, pred = {}) {
  const pool = pred.onlyBorrowed ? w.borrowedVers : w.ownVers;
  if (!pool.length) return [];
  return pool.filter(v => {
    const [store, systems, share, deck, acq] = v;
    if (pred.store && store !== pred.store) return false;
    if (pred.shareable && share === "none") return false;
    if (pred.share) {
      if ((pred.share === "any" || pred.share === "share_any") && share === "none") return false;
      if (pred.share === "steam_family" && share !== "steam_family") return false;
      if ((pred.share === "switch_card" || pred.share === "switch_virtual_card") && share !== "switch_virtual_card") return false;
      if (pred.share === "gog_drm_free" && share !== "gog_drm_free") return false;
    }
    if (pred.mac && !systems.includes("macOS")) return false;
    if (pred.deck && deck !== "verified" && deck !== "playable") return false;
    if (pred.system) {
      if (pred.system === "__deck") {
        if (deck !== "verified" && deck !== "playable") return false;
      } else if (!systems.includes(pred.system)) {
        return false;
      }
    }
    if (pred.acqYear) {
      if (pred.acqYear === "dated") {
        if (!acq) return false;
      } else if (pred.acqYear === "switch_order") {
        if (v[6] !== "purchase_order") return false;
      } else if (pred.acqYear === "older") {
        if (!acq || Number(acq.slice(0, 4)) > 2017) return false;
      } else if (!acq || !acq.startsWith(pred.acqYear)) {
        return false;
      }
    }
    return true;
  });
}

function formatAcqLabel(acq, ord, prec) {
  if (acq) {
    return prec === "observed_sync" ? `${acq} 同步入库` : `${acq} 入库`;
  }
  if (prec === "purchase_order" && ord != null) {
    return `Switch 顺位 #${ord}`;
  }
  return "快照已收录";
}

function formatOwnedVersionPill(v) {
  const [store, systems, , , , , , edLabel] = v;
  if (store === "nintendo_eshop") {
    if (edLabel?.includes("Switch 2 Edition")) return "Switch 2 升级版";
    if (systems.includes("Nintendo Switch 2") && !systems.includes("Nintendo Switch")) return "Switch 2 版";
    return "Switch 版";
  }
  if (store === "playstation_store") {
    return systems.includes("PlayStation 4") && systems.includes("PlayStation 5") ? "PS4/PS5 版"
      : systems.includes("PlayStation 5") ? "PS5 版" : "PS4 版";
  }
  if (store === "xbox_store") {
    return systems.includes("Windows") ? "Xbox/Win 版" : "Xbox 主机版";
  }
  const stName = CATALOG.stores[store] || store;
  const sysCompact = systems.map(s => SYS_SHORT[s] || s).join("·");
  return sysCompact ? `${stName} 版 (${sysCompact})` : `${stName} 版`;
}

function summarizeOwnedVersions(vers, maxShow = 2) {
  if (!vers.length) return { text: "", fullTitle: "", bestAcq: null };
  const labels = [...new Set(vers.map(formatOwnedVersionPill))];
  const shown = labels.slice(0, maxShow).join(" / ") + (labels.length > maxShow ? ` +${labels.length - maxShow}` : "");
  const fullTitle = vers.map(v => `${v[7]} [${v[1].join("/")}] · ${formatAcqLabel(v[4], v[5], v[6])}`).join("\n");
  // Best acquisition label among matched versions (prefer exact/sync date, then Switch rank)
  const dated = vers.filter(v => v[4]).sort((a, b) => b[4].localeCompare(a[4]));
  const ordered = vers.filter(v => v[5] != null).sort((a, b) => a[5] - b[5]);
  const bestV = dated[0] || ordered[0] || vers[0];
  return {
    text: shown,
    fullTitle,
    bestAcq: bestV ? formatAcqLabel(bestV[4], bestV[5], bestV[6]) : null,
  };
}

function versionAcqSortTuple(vers, direction = "desc") {
  // Returns [bucket, dateNum, orderNum] where bucket 0 = exact/added/sync YYYY-MM-DD, bucket 1 = Switch rank, bucket 2 = baseline
  if (!vers.length) return [3, 0, 999999];
  const dated = vers.filter(v => v[4]).map(v => Number(v[4].replaceAll("-", "")));
  if (dated.length) {
    const target = direction === "desc" ? Math.max(...dated) : Math.min(...dated);
    return [0, direction === "desc" ? -target : target, 0];
  }
  const ordered = vers.filter(v => v[5] != null).map(v => v[5]);
  if (ordered.length) {
    // Switch rank #1 is newest, #1278 is oldest
    const rank = direction === "desc" ? Math.min(...ordered) : -Math.max(...ordered);
    return [1, 0, rank];
  }
  return [2, 0, 999999];
}

async function ensureVnLoaded() {
  if (VN_LOADED || !CATALOG?.vn_chunks?.length) return;
  const chunks = await Promise.all(CATALOG.vn_chunks.map(p => loadJson(`./${p}`)));
  const vnItems = chunks.flat().map(r => hydrateWork(r, true));
  ALL_WORKS = [...MAINSTREAM_WORKS, ...vnItems];
  for (const w of vnItems) WORK_BY_ID.set(w.id, w);
  VN_LOADED = true;
}

async function ensureAwardsLoaded() {
  if (!AWARDS) {
    AWARDS = await loadJson("./data/awards.json");
    initAwardsUI();
  }
}

async function ensureCollectionLoaded() {
  if (!COLLECTION) {
    COLLECTION = await loadJson("./data/collection.json");
    initCollectionUI();
  }
}

async function fetchWorkDetail(workId, shardId) {
  if (!SHARD_CACHE.has(shardId)) {
    const data = await loadJson(`./data/works/${shardId}.json`);
    SHARD_CACHE.set(shardId, data);
  }
  return SHARD_CACHE.get(shardId)?.[workId] ?? null;
}

/* Cover & Icon HTML with graceful zero-broken-image fallback */
function renderCoverHtml(covCode, title, mode = "card") {
  const url = coverUrl(covCode, mode);
  const fb = fallbackCoverUrl(covCode) || "";
  const mono = esc(monogramText(title));
  const isPortrait = covCode && (covCode.startsWith("ig:") || covCode.startsWith("vn:") || covCode.startsWith("ns:"));
  if (!url) {
    return `<div class="card-cover"><span class="monogram">${mono}</span></div>`;
  }
  return `<div class="card-cover${isPortrait && mode === "card" ? " is-portrait" : ""}">
    <img src="${esc(url)}" data-fb="${esc(fb)}" data-mono="${mono}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">
  </div>`;
}

document.addEventListener("error", e => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement)) return;
  const fb = img.dataset.fb;
  if (fb && img.src !== fb) {
    img.src = fb;
    img.dataset.fb = "";
    return;
  }
  const mono = img.dataset.mono;
  if (mono && img.parentElement) {
    img.parentElement.classList.remove("is-portrait");
    img.replaceWith(Object.assign(document.createElement("span"), { className: "monogram", textContent: mono }));
  } else {
    img.remove();
  }
}, true);

function shareBadgeFromVers(vers, borrowedOnly = false) {
  if (borrowedOnly) {
    return `<span class="badge badge-subtle" title="通过 Steam 家庭组借入可玩，非本人账号购买">家庭借入</span>`;
  }
  if (!vers?.length) return "";
  const shares = [...new Set(vers.map(v => v[2]).filter(s => s && s !== "none"))];
  if (shares.length) {
    const label = shares.includes("steam_family") ? "★ 可家庭共享"
      : shares.includes("switch_virtual_card") ? "★ 虚拟卡可借"
      : "★ 无 DRM";
    return `<span class="badge badge-share" title="${esc(shares.map(s => SHARE_LABELS[s] || s).join(" · "))}">${esc(label)}</span>`;
  }
  return `<span class="badge badge-owned">本人已拥有</span>`;
}

function awardBadgeHtml(wins, noms) {
  if (wins > 0) return `<span class="badge badge-gold">获奖 ×${fmtNum(wins)}</span>`;
  if (noms > 0) return `<span class="badge badge-nom">提名 ×${fmtNum(noms)}</span>`;
  return "";
}

function renderGameCard(w, activeVers = null, showAcq = false) {
  const versToDisplay = activeVers ?? w.ownVers;
  const borrowedOnly = !versToDisplay.length && w.borrowedVers.length > 0;
  const icon = iconUrl(w.icon);
  const topLeft = awardBadgeHtml(w.wins, w.noms);
  const topRight = shareBadgeFromVers(versToDisplay, borrowedOnly);
  const verSummary = summarizeOwnedVersions(versToDisplay);
  const deckOwned = versToDisplay.find(v => v[3] === "verified" || v[3] === "playable")?.[3];
  const deckToShow = versToDisplay.length ? deckOwned : w.deck;
  const platText = w.plats.slice(0, 3).map(p => SYS_SHORT[p] || p).join(" · ") + (w.plats.length > 3 ? ` +${w.plats.length - 3}` : "");
  const rightMeta = (showAcq && verSummary.bestAcq)
    ? verSummary.bestAcq
    : (w.mc ? `MC ${w.mc}` : w.spct != null ? `好评 ${w.spct}%` : platText);

  return `<article class="game-card">
    <a href="#work?id=${encodeURIComponent(w.id)}" class="card-cover-link">
      ${renderCoverHtml(w.cov, w.title, "card")}
      ${(topLeft || topRight) ? `<div class="cover-badges"><span>${topLeft}</span><span>${topRight}</span></div>` : ""}
    </a>
    <div class="card-body">
      <div class="card-title-row">
        ${icon ? `<img class="game-icon" src="${esc(icon)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : ""}
        <a class="card-title" href="#work?id=${encodeURIComponent(w.id)}">${esc(w.title)}</a>
      </div>
      ${w.subtitle ? `<div class="card-sub" title="${esc(w.subtitle)}">${esc(w.subtitle)}</div>` : ""}
      <div class="card-tags">
        ${verSummary.text ? `<span class="badge badge-ver" title="${esc(verSummary.fullTitle)}">已收: ${esc(verSummary.text)}</span>` : ""}
        ${deckToShow === "verified" ? `<span class="badge badge-deck">Deck 绿标</span>` : deckToShow === "playable" ? `<span class="badge badge-subtle">Deck 可玩</span>` : ""}
        ${w.genres.slice(0, verSummary.text ? 1 : 2).map(g => `<span class="badge badge-subtle">${esc(g)}</span>`).join("")}
      </div>
      <div class="card-meta">
        <span>${w.year ?? "年份待考"}${w.dev ? ` · ${esc(w.dev)}` : ""}</span>
        <span class="${showAcq && verSummary.bestAcq ? "acq-stamp" : ""}">${esc(rightMeta)}</span>
      </div>
    </div>
  </article>`;
}

function renderGameTable(items, getVers = w => w.ownVers) {
  const rows = items.map(w => {
    const thumb = coverUrl(w.cov, "card");
    const vers = getVers(w);
    const borrowedOnly = !vers.length && w.borrowedVers.length > 0;
    const verSummary = summarizeOwnedVersions(vers, 3);
    return `<tr>
      <td>
        <a href="#work?id=${encodeURIComponent(w.id)}" class="table-work-cell">
          ${thumb ? `<img class="table-thumb" src="${esc(thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}
          <span class="table-title-stack">
            <strong>${esc(w.title)}</strong>
            ${w.subtitle || w.dev ? `<small>${esc([w.subtitle, w.dev].filter(Boolean).join(" · "))}</small>` : ""}
          </span>
        </a>
      </td>
      <td>${w.year ?? "—"}</td>
      <td>${esc(w.plats.slice(0, 4).map(p => SYS_SHORT[p] || p).join("、")) || "—"}</td>
      <td>${awardBadgeHtml(w.wins, w.noms) || "—"}</td>
      <td>
        ${shareBadgeFromVers(vers, borrowedOnly) || `<span style="color:#94a3b8">未入库</span>`}
        ${verSummary.text ? `<div style="font-size:0.78rem;color:#1e3a8a;margin-top:2px" title="${esc(verSummary.fullTitle)}">${esc(verSummary.text)}</div>` : ""}
      </td>
      <td style="white-space:nowrap;font-variant-numeric:tabular-nums;font-size:0.82rem;color:#475569">${esc(verSummary.bestAcq || "—")}</td>
    </tr>`;
  }).join("");
  return `<div class="data-table-wrap"><table class="data-table">
    <thead><tr><th>作品名称</th><th>首发年</th><th>全历史发行平台</th><th>奖项记录</th><th>已拥有版本与共享资格</th><th>入库时间</th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>`;
}

function paginateList(list, page, perPage = 36) {
  const totalPages = Math.max(1, Math.ceil(list.length / perPage));
  const cur = Math.min(Math.max(1, Number(page) || 1), totalPages);
  const start = (cur - 1) * perPage;
  return { slice: list.slice(start, start + perPage), page: cur, totalPages, total: list.length };
}

function renderPagination(el, page, totalPages, onPage) {
  if (totalPages <= 1) {
    el.innerHTML = "";
    return;
  }
  const nums = new Set([1, totalPages, page - 1, page, page + 1].filter(n => n >= 1 && n <= totalPages));
  const sorted = [...nums].sort((a, b) => a - b);
  let html = `<button type="button" class="page-btn" data-p="${page - 1}" ${page <= 1 ? "disabled" : ""}>上一页</button>`;
  let prev = 0;
  for (const n of sorted) {
    if (n - prev > 1) html += `<span style="padding:0 4px;color:#64748b">…</span>`;
    html += `<button type="button" class="page-btn" data-p="${n}" ${n === page ? 'aria-current="page"' : ""}>${n}</button>`;
    prev = n;
  }
  html += `<button type="button" class="page-btn" data-p="${page + 1}" ${page >= totalPages ? "disabled" : ""}>下一页</button>`;
  el.innerHTML = html;
  el.onclick = e => {
    const btn = e.target.closest("button[data-p]");
    if (btn && !btn.disabled) onPage(Number(btn.dataset.p));
  };
}

function sortWorks(list, mode, getVers = w => w.ownVers) {
  const copy = [...list];
  if (mode === "acq_desc" || mode === "acq_asc") {
    const dir = mode === "acq_desc" ? "desc" : "asc";
    copy.sort((a, b) => {
      const ta = versionAcqSortTuple(getVers(a), dir);
      const tb = versionAcqSortTuple(getVers(b), dir);
      return ta[0] - tb[0] || ta[1] - tb[1] || ta[2] - tb[2] || (b.wins - a.wins) || a.title.localeCompare(b.title, "zh-CN");
    });
  } else if (mode === "newest") {
    copy.sort((a, b) => Number(!a.year) - Number(!b.year) || (b.year ?? 0) - (a.year ?? 0) || a.title.localeCompare(b.title, "zh-CN"));
  } else if (mode === "oldest") {
    copy.sort((a, b) => Number(!a.year) - Number(!b.year) || (a.year ?? 0) - (b.year ?? 0) || a.title.localeCompare(b.title, "zh-CN"));
  } else if (mode === "rating") {
    copy.sort((a, b) => (b.mc ?? b.spct ?? -1) - (a.mc ?? a.spct ?? -1) || b.wins - a.wins);
  } else if (mode === "title") {
    copy.sort((a, b) => a.title.localeCompare(b.title, "zh-CN"));
  } else {
    copy.sort((a, b) => (b.wins * 5 + b.noms) - (a.wins * 5 + a.noms) || (b.ownVers.length ? 1 : 0) - (a.ownVers.length ? 1 : 0) || (b.spct ?? 0) - (a.spct ?? 0));
  }
  return copy;
}

/* ==================== 1. CATALOG VIEW ==================== */
function initCatalogFilters() {
  const s = CATALOG.stats;
  $("#catalog-hero-stats").innerHTML = `
    <div class="stat-pill"><strong>${fmtNum(s.total_works)}</strong><span>收录规范作品</span></div>
    <div class="stat-pill"><strong>${fmtNum(s.owned_works)}</strong><span>本人已拥有作品</span></div>
    <div class="stat-pill"><strong>${fmtNum(s.shareable_works)}</strong><span>★ 可共享/出借版本</span></div>
    <div class="stat-pill"><strong>${fmtNum(s.award_records)}</strong><span>历届奖项记录</span></div>
  `;
  $("#footer-sync-stamp").textContent = `最近自动对账日期: ${CATALOG.updated}`;

  const platCounts = new Map();
  const genreCounts = new Map();
  const years = new Set();
  for (const w of MAINSTREAM_WORKS) {
    for (const p of w.plats) platCounts.set(p, (platCounts.get(p) ?? 0) + 1);
    for (const g of w.genres) genreCounts.set(g, (genreCounts.get(g) ?? 0) + 1);
    if (w.year) years.add(w.year);
  }

  const platSel = $("#cat-platform");
  platSel.innerHTML = `<option value="">全部平台</option>` +
    `<option value="__deck">Steam Deck 验证 / 可玩</option>` +
    [...platCounts.entries()].sort((a, b) => b[1] - a[1]).map(([p, c]) => `<option value="${esc(p)}">${esc(p)} (${fmtNum(c)})</option>`).join("");

  const genreSel = $("#cat-genre");
  genreSel.innerHTML = `<option value="">全部类型</option>` +
    [...genreCounts.entries()].sort((a, b) => b[1] - a[1]).map(([g, c]) => `<option value="${esc(g)}">${esc(g)} (${fmtNum(c)})</option>`).join("");

  const yrSel = $("#cat-year");
  yrSel.innerHTML = `<option value="">全部年份</option>` +
    [...years].sort((a, b) => b - a).map(y => `<option value="${y}">${y} 年</option>`).join("");
}

async function renderCatalog(params) {
  catalogScope = params.get("scope") === "all" ? "all" : "mainstream";
  $$("[data-scope]").forEach(b => b.classList.toggle("active", b.dataset.scope === catalogScope));
  if (catalogScope === "all" && !VN_LOADED) {
    $("#cat-count").textContent = "正在按需载入 6 万部视觉小说专库索引…";
    await ensureVnLoaded();
  }

  const form = $("#catalog-form");
  const q = params.get("q") ?? "";
  form.elements.q.value = q;
  for (const cb of ["shareable", "owned", "mac", "awarded"]) {
    form.elements[cb].checked = params.get(cb) === "1";
  }
  for (const sel of ["ownership", "platform", "genre", "honor", "decade", "year"]) {
    form.elements[sel].value = params.get(sel) ?? "";
  }
  const sort = params.get("sort") || "prestige";
  $("#cat-sort").value = sort;

  const tokens = normSearch(q).split(/\s+/).filter(Boolean);
  const fShare = form.elements.shareable.checked;
  const fOwned = form.elements.owned.checked;
  const fMac = form.elements.mac.checked;
  const fAwarded = form.elements.awarded.checked;
  const ownSel = form.elements.ownership.value;
  const plat = form.elements.platform.value;
  const genre = form.elements.genre.value;
  const honor = form.elements.honor.value;
  const decade = form.elements.decade.value;
  const year = form.elements.year.value ? Number(form.elements.year.value) : null;

  // CRITICAL SEMANTIC ALIGNMENT ("拥有的概念针对的是游戏的版本而不是游戏"):
  // Whenever ANY ownership/sharing predicate is active, platform/macOS/Deck MUST match on the SAME owned version!
  const isVersionScoped = Boolean(fOwned || fShare || ownSel);
  const verPred = {
    onlyBorrowed: ownSel === "borrowed",
    shareable: fShare || ownSel === "share_any",
    share: ["steam_family", "switch_card", "gog_drm_free"].includes(ownSel) ? ownSel : "",
    mac: fMac,
    system: plat,
  };

  $("#cat-plat-label").textContent = isVersionScoped ? "已拥有版本支持平台" : "历史已发行平台";
  const hintEl = $("#cat-version-hint");
  if (isVersionScoped && (fMac || plat)) {
    hintEl.hidden = false;
    hintEl.textContent = "已启用版本级精确匹配：仅展示「本人实际拥有的具体版本」同时满足所选系统/掌机与共享条件的作品（例如仅拥有 Switch 版而未拥有 Mac 版时，不计入已拥有 macOS 版）。";
  } else {
    hintEl.hidden = true;
  }

  const hasFilter = Boolean(q || fShare || fOwned || fMac || fAwarded || ownSel || plat || genre || honor || decade || year);
  $("#cat-reset").hidden = !hasFilter;

  const matchedVersMap = new Map();
  const pool = catalogScope === "all" ? ALL_WORKS : MAINSTREAM_WORKS;
  const filtered = pool.filter(w => {
    if (isVersionScoped) {
      const mv = matchingVersions(w, verPred);
      if (!mv.length) return false;
      matchedVersMap.set(w.id, mv);
    } else {
      if (fMac && !w.plats.includes("macOS")) return false;
      if (plat === "__deck" && !w.deck) return false;
      if (plat && plat !== "__deck" && !w.plats.includes(plat)) return false;
    }
    if (fAwarded && w.noms === 0) return false;
    if (genre && !w.genres.includes(genre)) return false;
    if (honor === "winner" && w.wins === 0) return false;
    if (honor === "nominated" && w.noms === 0) return false;
    if (honor === "multi" && w.wins < 2) return false;
    if (year && w.year !== year) return false;
    if (decade) {
      if (!w.year) return false;
      if (decade === "2020s" && w.year < 2020) return false;
      if (decade === "2010s" && (w.year < 2010 || w.year > 2019)) return false;
      if (decade === "2000s" && (w.year < 2000 || w.year > 2009)) return false;
      if (decade === "1990s" && (w.year < 1990 || w.year > 1999)) return false;
      if (decade === "classic" && w.year >= 1990) return false;
    }
    if (tokens.length && !tokens.every(t => w.search.includes(t))) return false;
    return true;
  });

  const getVers = w => matchedVersMap.get(w.id) ?? w.ownVers;
  const showAcqOnCards = sort === "acq_desc" || sort === "acq_asc";
  const sorted = sortWorks(filtered, sort, getVers);
  const pg = paginateList(sorted, params.get("page"), currentLayout === "grid" ? 36 : 50);
  $("#cat-count").innerHTML = `共匹配 <strong>${fmtNum(pg.total)}</strong> 部作品 (第 ${pg.page} / ${pg.totalPages} 页)`;
  $("#cat-results").innerHTML = pg.slice.length
    ? (currentLayout === "grid"
      ? `<div class="cards-grid">${pg.slice.map(w => renderGameCard(w, matchedVersMap.get(w.id) ?? null, showAcqOnCards)).join("")}</div>`
      : renderGameTable(pg.slice, getVers))
    : `<div class="empty-state">没有符合当前筛选条件的作品，请尝试放宽筛选范围。</div>`;

  renderPagination($("#cat-pagination"), pg.page, pg.totalPages, nextP => {
    const next = new URLSearchParams(params);
    next.set("page", String(nextP));
    navigate("catalog", next, false);
  });
  lastListHash = location.hash || "#catalog";
}

function syncCatalogFromForm() {
  const form = $("#catalog-form");
  const next = new URLSearchParams();
  if (catalogScope === "all") next.set("scope", "all");
  const q = form.elements.q.value.trim();
  if (q) next.set("q", q);
  for (const cb of ["shareable", "owned", "mac", "awarded"]) {
    if (form.elements[cb].checked) next.set(cb, "1");
  }
  for (const sel of ["ownership", "platform", "genre", "honor", "decade", "year"]) {
    if (form.elements[sel].value) next.set(sel, form.elements[sel].value);
  }
  const sort = $("#cat-sort").value;
  if (sort && sort !== "prestige") next.set("sort", sort);
  navigate("catalog", next, true);
}

/* ==================== 2. AWARDS VIEW ==================== */
let SERIES_BY_ID = new Map();
let EDITIONS_BY_SERIES = new Map();

function initAwardsUI() {
  const s = CATALOG.stats;
  $("#awards-hero-stats").innerHTML = `
    <div class="stat-pill"><strong>${fmtNum(s.award_series)}</strong><span>权威奖项系列</span></div>
    <div class="stat-pill"><strong>${fmtNum(s.award_editions)}</strong><span>历年颁奖届次</span></div>
    <div class="stat-pill"><strong>${fmtNum(s.award_records)}</strong><span>获奖与提名记录</span></div>
    <div class="stat-pill"><strong>${fmtNum(s.awarded_owned_works)}</strong><span>已拥有获奖/提名作</span></div>
  `;

  SERIES_BY_ID = new Map(AWARDS.series.map(sr => [sr.id, sr]));
  EDITIONS_BY_SERIES = new Map();
  AWARDS.editions.forEach((ed, idx) => {
    const [sid] = ed;
    if (!EDITIONS_BY_SERIES.has(sid)) EDITIONS_BY_SERIES.set(sid, []);
    EDITIONS_BY_SERIES.get(sid).push({ idx, ed });
  });

  const html = AWARDS.sectors.map(sec => {
    const secSeries = AWARDS.series.filter(sr => sr.sector === sec.id);
    const cards = secSeries.map(sr => {
      const eds = (EDITIONS_BY_SERIES.get(sr.id) ?? []).sort((a, b) => b.ed[1] - a.ed[1]);
      const recTotal = eds.reduce((acc, x) => acc + x.ed[8], 0);
      const lineageNote = sr.parent && SERIES_BY_ID.get(sr.parent)
        ? `<span class="badge badge-subtle">${esc(SERIES_BY_ID.get(sr.parent).short)} ${sr.lineage === "predecessor_of" ? "历史前身" : "分支赛事"}</span>`
        : "";
      const chips = eds.map(({ ed }) =>
        `<a class="year-chip" href="#awards?mode=explorer&series=${encodeURIComponent(sr.id)}&year=${ed[1]}">${ed[1]}</a>`
      ).join("");
      return `<article class="series-card">
        <div class="series-card-head">
          <div>
            <h3><a href="#awards?mode=explorer&series=${encodeURIComponent(sr.id)}">${esc(sr.name)}</a></h3>
            <small>${esc(sr.orig)} · ${esc(sr.organizer)}</small>
          </div>
          <div style="text-align:right">
            <span class="badge badge-gold">${eds.length} 届 · ${fmtNum(recTotal)} 条</span>
            ${lineageNote}
          </div>
        </div>
        <p class="series-desc">${esc(sr.desc || "")}</p>
        <div class="year-chips">${chips}</div>
      </article>`;
    }).join("");
    return `<section class="sector-block">
      <div class="sector-heading">
        <h2>${esc(sec.name)}</h2>
        <span style="font-size:0.84rem;color:#64748b">${secSeries.length} 个系列</span>
      </div>
      <div class="sector-grid">${cards}</div>
    </section>`;
  }).join("");
  $("#awards-overview").innerHTML = html;

  $("#aw-sector").innerHTML = `<option value="">全部五大板块</option>` +
    AWARDS.sectors.map(sc => `<option value="${sc.id}">${esc(sc.name)}</option>`).join("");
  $("#aw-domain").innerHTML = `<option value="">全部八大专业维度</option>` +
    Object.entries(AWARDS.domains).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("");
}

function renderAwardsView(params) {
  const hasQuery = ["series", "year", "domain", "sector", "q", "result", "owned", "shareable", "mac"].some(k => params.get(k));
  awardMode = params.get("mode") === "explorer" || hasQuery ? "explorer" : "overview";
  $$("[data-award-mode]").forEach(b => b.classList.toggle("active", b.dataset.awardMode === awardMode));
  $("#awards-overview").hidden = awardMode !== "overview";
  $("#awards-explorer").hidden = awardMode !== "explorer";
  lastListHash = location.hash || "#awards";
  if (awardMode === "overview") return;

  const form = $("#award-form");
  const sector = params.get("sector") ?? "";
  const series = params.get("series") ?? "";
  const year = params.get("year") ? Number(params.get("year")) : null;
  const domain = params.get("domain") ?? "";
  const category = params.get("category") ?? "";
  const resultF = params.get("result") ?? "";
  const q = params.get("q") ?? "";

  form.elements.sector.value = sector;
  form.elements.q.value = q;
  form.elements.domain.value = domain;
  form.elements.result.value = resultF;
  form.elements.owned.checked = params.get("owned") === "1";
  form.elements.shareable.checked = params.get("shareable") === "1";
  form.elements.mac.checked = params.get("mac") === "1";

  const availSeries = AWARDS.series.filter(s => !sector || s.sector === sector);
  $("#aw-series").innerHTML = `<option value="">全部奖项系列</option>` +
    availSeries.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join("");
  form.elements.series.value = availSeries.some(s => s.id === series) ? series : "";
  const activeSeries = form.elements.series.value;

  const availYears = [...new Set(AWARDS.editions.filter(e => (!activeSeries || e[0] === activeSeries) && (!sector || SERIES_BY_ID.get(e[0])?.sector === sector)).map(e => e[1]))].sort((a, b) => b - a);
  $("#aw-year").innerHTML = `<option value="">全部届次</option>` + availYears.map(y => `<option value="${y}">${y} 届</option>`).join("");
  form.elements.year.value = (year && availYears.includes(year)) ? String(year) : "";
  const activeYear = form.elements.year.value ? Number(form.elements.year.value) : null;

  const baseMatches = AWARDS.records.filter(r => {
    const ed = AWARDS.editions[r[0]];
    const sid = ed[0];
    if (sector && SERIES_BY_ID.get(sid)?.sector !== sector) return false;
    if (activeSeries && sid !== activeSeries) return false;
    if (activeYear && ed[1] !== activeYear) return false;
    if (domain && r[3] !== domain) return false;
    return true;
  });

  const cats = [...new Set(baseMatches.map(r => r[1]))].sort((a, b) => a.localeCompare(b, "zh-CN"));
  $("#aw-category").innerHTML = `<option value="">全部具体类别 (${cats.length})</option>` +
    cats.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
  form.elements.category.value = cats.includes(category) ? category : "";
  const activeCat = form.elements.category.value;

  const fOwned = form.elements.owned.checked;
  const fShare = form.elements.shareable.checked;
  const fMac = form.elements.mac.checked;
  const needOwnCheck = fOwned || fShare || fMac;
  const tokens = normSearch(q).split(/\s+/).filter(Boolean);
  $("#aw-reset").hidden = !(sector || activeSeries || activeYear || domain || activeCat || resultF || q || needOwnCheck);

  const finalMatches = baseMatches.filter(r => {
    if (activeCat && r[1] !== activeCat) return false;
    const res = r[8];
    if (resultF === "win_only" && !["winner", "inductee"].includes(res)) return false;
    if (resultF === "top3" && !["winner", "inductee", "runner_up", "third_place"].includes(res)) return false;
    if (resultF === "finalist" && res !== "finalist") return false;
    if (resultF === "mention" && !["honorable_mention", "jury_selection"].includes(res)) return false;
    const w = r[5] ? WORK_BY_ID.get(r[5]) : null;
    if (needOwnCheck) {
      if (!w || !matchingVersions(w, { shareable: fShare, mac: fMac }).length) return false;
    }
    if (tokens.length) {
      const hay = normSearch([r[1], r[2], r[6], r[7], w?.title, w?.subtitle].filter(Boolean).join(" "));
      if (!tokens.every(t => hay.includes(t))) return false;
    }
    return true;
  });

  const banner = $("#aw-edition-banner");
  if (activeSeries && activeYear) {
    const edRow = AWARDS.editions.find(e => e[0] === activeSeries && e[1] === activeYear);
    const sr = SERIES_BY_ID.get(activeSeries);
    if (edRow && sr) {
      const [, yr, hname, cdate, enote, comp, cnote, url] = edRow;
      const compLabel = { complete: "全量核讫 (获奖与入围齐全)", winners_complete: "获奖名单完整", partial: "已核原刊收录", upcoming: "已公布入围 · 待颁奖" }[comp] || comp;
      banner.hidden = false;
      banner.innerHTML = `<div>
        <h2>${yr} 届 ${esc(sr.name)} ${hname && hname !== sr.name ? `<small style="font-weight:400;color:#64748b">(${esc(hname)})</small>` : ""}</h2>
        <p>${[enote, cdate ? `颁奖日期: ${cdate}` : "", cnote].filter(Boolean).map(esc).join(" · ")}</p>
      </div>
      <div style="display:flex;gap:8px;align-items:center">
        <span class="badge badge-subtle">${esc(compLabel)}</span>
        ${url ? `<a class="btn-ghost" style="display:inline-flex;align-items:center" href="${esc(url)}" target="_blank" rel="noopener noreferrer">官方档案出处 ↗</a>` : ""}
      </div>`;
    } else {
      banner.hidden = true;
    }
  } else {
    banner.hidden = true;
  }

  $("#aw-count").innerHTML = `共 <strong>${fmtNum(finalMatches.length)}</strong> 条奖项记录`;

  if (activeSeries && activeYear && finalMatches.length > 0 && finalMatches.length <= 300) {
    $("#aw-pagination").innerHTML = "";
    $("#aw-results").innerHTML = renderCeremonyBallot(finalMatches);
    return;
  }

  const pg = paginateList(finalMatches, params.get("page"), 45);
  $("#aw-results").innerHTML = pg.slice.length ? renderAwardsTable(pg.slice) : `<div class="empty-state">未找到符合条件的奖项记录。</div>`;
  renderPagination($("#aw-pagination"), pg.page, pg.totalPages, nextP => {
    const next = new URLSearchParams(params);
    next.set("mode", "explorer");
    next.set("page", String(nextP));
    navigate("awards", next, false);
  });
}

function renderCeremonyBallot(records) {
  const domainOrder = Object.keys(AWARDS.domains);
  const byDomain = new Map();
  for (const r of records) {
    const dom = r[3];
    if (!byDomain.has(dom)) byDomain.set(dom, new Map());
    const catKey = r[1];
    if (!byDomain.get(dom).has(catKey)) byDomain.get(dom).set(catKey, { orig: r[2], items: [] });
    byDomain.get(dom).get(catKey).items.push(r);
  }

  return domainOrder.filter(d => byDomain.has(d)).map(dom => {
    const catsMap = byDomain.get(dom);
    const cards = [...catsMap.entries()].map(([catZh, { orig, items }]) => {
      const lis = items.map(r => {
        const [, , , , , wid, disp, roleNote, res, place, tied, , curl] = r;
        const isWin = res === "winner" || res === "inductee";
        const w = wid ? WORK_BY_ID.get(wid) : null;
        const verSum = w ? summarizeOwnedVersions(w.ownVers, 2) : null;
        const rankText = place ? `第 ${place} 名${tied ? " (并列)" : ""}` : (RESULT_LABELS[res] || res);
        const titleHtml = wid
          ? `<a href="#work?id=${encodeURIComponent(wid)}"><strong>${esc(w?.title || disp)}</strong></a>`
          : `<strong>${esc(disp)}</strong>`;
        return `<li class="nominee-item${isWin ? " is-winner" : ""}">
          <div>
            ${titleHtml}
            ${roleNote ? `<div style="font-size:0.78rem;color:#475569">${esc(roleNote)}</div>` : ""}
            ${w?.ownVers.length ? `<div style="margin-top:3px;display:flex;gap:4px;flex-wrap:wrap">${shareBadgeFromVers(w.ownVers)} <span class="badge badge-ver">${esc(verSum.text)}</span></div>` : ""}
          </div>
          <div style="text-align:right;flex-shrink:0">
            <span class="badge ${isWin ? "badge-gold" : "badge-nom"}">${esc(rankText)}</span>
            ${curl ? `<div style="margin-top:2px;font-size:0.74rem"><a href="${esc(curl)}" target="_blank" rel="noopener noreferrer">出处 ↗</a></div>` : ""}
          </div>
        </li>`;
      }).join("");
      return `<div class="category-card">
        <h4>${esc(catZh)}${orig ? `<small>${esc(orig)}</small>` : ""}</h4>
        <ul class="nominee-list">${lis}</ul>
      </div>`;
    }).join("");

    return `<section class="domain-section">
      <h3 class="domain-title">${esc(AWARDS.domains[dom])}</h3>
      <div class="ballot-grid">${cards}</div>
    </section>`;
  }).join("");
}

function renderAwardsTable(records) {
  const rows = records.map(r => {
    const [edIdx, catZh, catOrig, dom, , wid, disp, roleNote, res, place, tied, , curl] = r;
    const [sid, yr] = AWARDS.editions[edIdx];
    const sr = SERIES_BY_ID.get(sid);
    const w = wid ? WORK_BY_ID.get(wid) : null;
    const verSum = w ? summarizeOwnedVersions(w.ownVers, 2) : null;
    const isWin = res === "winner" || res === "inductee";
    const rankText = place ? `第 ${place} 名${tied ? " (并列)" : ""}` : (RESULT_LABELS[res] || res);
    return `<tr>
      <td><a href="#awards?mode=explorer&series=${encodeURIComponent(sid)}&year=${yr}"><strong>${yr} 届</strong> · ${esc(sr?.short || sid)}</a></td>
      <td>
        ${wid ? `<a href="#work?id=${encodeURIComponent(wid)}"><strong>${esc(w?.title || disp)}</strong></a>` : `<strong>${esc(disp)}</strong>`}
        ${roleNote ? `<div style="font-size:0.78rem;color:#64748b">${esc(roleNote)}</div>` : ""}
      </td>
      <td>
        <div>${esc(catZh)}</div>
        <small style="color:#64748b">${esc(AWARDS.domains[dom] || "")}${catOrig ? ` · ${esc(catOrig)}` : ""}</small>
      </td>
      <td><span class="badge ${isWin ? "badge-gold" : "badge-nom"}">${esc(rankText)}</span></td>
      <td>
        ${w?.ownVers.length ? `${shareBadgeFromVers(w.ownVers)}<div style="font-size:0.76rem;color:#1e3a8a;margin-top:2px">${esc(verSum.text)}</div>` : "—"}
      </td>
      <td>${curl ? `<a href="${esc(curl)}" target="_blank" rel="noopener noreferrer">官方出处 ↗</a>` : "—"}</td>
    </tr>`;
  }).join("");
  return `<div class="data-table-wrap"><table class="data-table">
    <thead><tr><th>颁奖届次</th><th>获奖或入围对象</th><th>奖项类别与专业维度</th><th>结果</th><th>已拥有版本</th><th>考据出处</th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>`;
}

function syncAwardsFromForm(changedName) {
  const form = $("#award-form");
  const next = new URLSearchParams();
  next.set("mode", "explorer");
  for (const k of ["sector", "series", "year", "domain", "category", "result"]) {
    if (changedName === "sector" && (k === "series" || k === "year" || k === "category")) continue;
    if (changedName === "series" && (k === "year" || k === "category")) continue;
    if (changedName === "year" && k === "category") continue;
    if (form.elements[k].value) next.set(k, form.elements[k].value);
  }
  const q = form.elements.q.value.trim();
  if (q) next.set("q", q);
  if (form.elements.owned.checked) next.set("owned", "1");
  if (form.elements.shareable.checked) next.set("shareable", "1");
  if (form.elements.mac.checked) next.set("mac", "1");
  navigate("awards", next, true);
}

/* ==================== 3. COLLECTION VIEW ==================== */
function initCollectionUI() {
  const s = CATALOG.stats;
  $("#coll-hero-stats").innerHTML = `
    <div class="stat-pill"><strong>${fmtNum(s.owned_works)}</strong><span>本人已拥有作品</span></div>
    <div class="stat-pill"><strong>${fmtNum(s.shareable_works)}</strong><span>★ 可共享/出借作品</span></div>
    <div class="stat-pill"><strong>${fmtNum(s.mac_owned_works)}</strong><span>已拥有 macOS 版</span></div>
    <div class="stat-pill"><strong>${fmtNum(s.mac_shareable_works)}</strong><span>★ Mac 可共享版</span></div>
    <div class="stat-pill"><strong>${fmtNum(s.dated_owned_works)}</strong><span>含确切入库日期</span></div>
  `;

  // Count owned playable games & total offers per active store
  const storeGameCounts = new Map();
  const storeOfferCounts = new Map();
  for (const w of MAINSTREAM_WORKS) {
    const ownStores = new Set(w.ownVers.map(v => v[0]));
    for (const st of ownStores) storeGameCounts.set(st, (storeGameCounts.get(st) ?? 0) + 1);
  }
  const acqYears = new Set();
  for (const o of COLLECTION.offers) {
    if (o[7] === "owned") {
      storeOfferCounts.set(o[0], (storeOfferCounts.get(o[0]) ?? 0) + 1);
    }
    if (o[12] && Number(o[12].slice(0, 4)) >= 2018) {
      acqYears.add(o[12].slice(0, 4));
    }
  }

  const storeEntries = [...storeOfferCounts.entries()].sort((a, b) => b[1] - a[1]);
  $("#coll-store").innerHTML = `<option value="">全部七大平台</option>` +
    storeEntries.map(([st, cnt]) => `<option value="${st}">${esc(COLLECTION.stores[st] || st)} (${fmtNum(storeGameCounts.get(st) ?? 0)} 款游戏)</option>`).join("");

  const sysSet = new Set();
  for (const w of MAINSTREAM_WORKS) {
    for (const v of w.ownVers) {
      for (const sys of v[1]) sysSet.add(sys);
    }
  }
  $("#coll-system").innerHTML = `<option value="">全部系统或主机</option>` +
    [...sysSet].sort().map(sys => `<option value="${esc(sys)}">${esc(sys)}</option>`).join("");

  const sortedAcqYears = [...acqYears].sort((a, b) => Number(b) - Number(a));
  $("#coll-acq-year").innerHTML = `<option value="">全部入库记录</option>` +
    `<option value="dated">仅看有确切入库日期 (YYYY-MM-DD)</option>` +
    sortedAcqYears.map(y => `<option value="${y}">${y} 年入库</option>`).join("") +
    `<option value="older">2017 年及更早入库</option>` +
    `<option value="switch_order">Switch 官方入库顺位记录</option>`;

  $("#coll-store-cards").innerHTML = storeEntries.map(([st, offerCnt]) => {
    const gCnt = storeGameCounts.get(st) ?? 0;
    return `<button type="button" class="store-card" data-pick-store="${st}">
      <strong>${esc(COLLECTION.stores[st] || st)}</strong>
      <span>${fmtNum(gCnt)} 款已拥有游戏</span>
      <small>共 ${fmtNum(offerCnt)} 个本人馆藏条目</small>
    </button>`;
  }).join("");

  $("#coll-store-cards").onclick = e => {
    const card = e.target.closest("[data-pick-store]");
    if (!card) return;
    const st = card.dataset.pickStore;
    const cur = $("#coll-store").value;
    $("#coll-store").value = cur === st ? "" : st;
    syncCollFromForm();
  };
}

function renderCollectionView(params) {
  collMode = params.get("mode") === "offers" ? "offers" : "works";
  $$("[data-coll-mode]").forEach(b => b.classList.toggle("active", b.dataset.collMode === collMode));
  lastListHash = location.hash || "#collection";

  const form = $("#coll-form");
  const q = params.get("q") ?? "";
  const store = params.get("store") ?? "";
  const share = params.get("share") ?? "";
  const kind = params.get("kind") ?? "";
  const system = params.get("system") ?? "";
  const acqYear = params.get("acq_year") ?? "";
  const sort = params.get("sort") || "acq_desc";

  form.elements.q.value = q;
  form.elements.store.value = store;
  form.elements.share.value = share;
  form.elements.kind.value = kind;
  form.elements.system.value = system;
  form.elements.acq_year.value = acqYear;
  form.elements.shareable.checked = params.get("shareable") === "1";
  form.elements.mac.checked = params.get("mac") === "1";
  form.elements.deck.checked = params.get("deck") === "1";
  form.elements.awarded.checked = params.get("awarded") === "1";
  $("#coll-sort").value = sort;

  $$(".store-card").forEach(c => c.classList.toggle("active", c.dataset.pickStore === store));

  const fShare = form.elements.shareable.checked;
  const fMac = form.elements.mac.checked;
  const fDeck = form.elements.deck.checked;
  const fAwarded = form.elements.awarded.checked;
  const tokens = normSearch(q).split(/\s+/).filter(Boolean);
  $("#coll-reset").hidden = !(q || store || share || kind || system || acqYear || fShare || fMac || fDeck || fAwarded);

  if (collMode === "works") {
    const verPred = {
      store,
      shareable: fShare,
      share,
      mac: fMac,
      deck: fDeck,
      system,
      acqYear,
    };
    const matchedVersMap = new Map();
    const ownedPool = MAINSTREAM_WORKS.filter(w => {
      const mv = matchingVersions(w, verPred);
      if (!mv.length) return false;
      if (fAwarded && w.noms === 0) return false;
      if (tokens.length && !tokens.every(t => w.search.includes(t))) return false;
      matchedVersMap.set(w.id, mv);
      return true;
    });

    const getVers = w => matchedVersMap.get(w.id) ?? w.ownVers;
    const sorted = sortWorks(ownedPool, sort, getVers);
    const pg = paginateList(sorted, params.get("page"), 36);
    $("#coll-count").innerHTML = `共筛选出 <strong>${fmtNum(pg.total)}</strong> 款满足条件的本人已拥有作品`;
    $("#coll-results").innerHTML = pg.slice.length
      ? `<div class="cards-grid">${pg.slice.map(w => renderGameCard(w, matchedVersMap.get(w.id), true)).join("")}</div>`
      : `<div class="empty-state">没有同时满足当前版本、系统与入库时间条件的已拥有作品。</div>`;
    renderPagination($("#coll-pagination"), pg.page, pg.totalPages, nextP => {
      const next = new URLSearchParams(params);
      next.set("page", String(nextP));
      navigate("collection", next, false);
    });
    return;
  }

  // Offers mode: [0:store, 1:ckind, 2:name, 3:sec_name, 4:ryear, 5:systems, 6:deck_st, 7:own_st, 8:share_mode, 9:surl, 10:cov, 11:wid, 12:acq_at, 13:acq_order, 14:acq_prec, 15:ed_label]
  const matchedOffers = COLLECTION.offers.filter(o => {
    const [oStore, oKind, oName, oSec, , oSys, oDeck, oStatus, oShare, , , wid, oAcq, , oPrec] = o;
    if (oStatus !== "owned" && !kind) {
      // Keep historical/borrowed out of default personal owned view unless searching
      if (!q && oStatus === "historical") return false;
    }
    if (store && oStore !== store) return false;
    if (kind === "game" && oKind !== "game" && oKind !== "edition_bundle") return false;
    if (kind && kind !== "game" && oKind !== kind) return false;
    if (fShare && oShare === "none") return false;
    if (share === "any" && oShare === "none") return false;
    if (share && share !== "any" && oShare !== share) return false;
    if (fMac && !(oSys ?? []).includes("macOS")) return false;
    if (fDeck && oDeck !== "verified" && oDeck !== "playable") return false;
    const w = wid ? WORK_BY_ID.get(wid) : null;
    if (fAwarded && (!w || w.noms === 0)) return false;
    if (system && !(oSys ?? []).includes(system)) return false;
    if (acqYear) {
      if (acqYear === "dated" && !oAcq) return false;
      else if (acqYear === "switch_order" && oPrec !== "purchase_order") return false;
      else if (acqYear === "older" && (!oAcq || Number(oAcq.slice(0, 4)) > 2017)) return false;
      else if (!["dated", "switch_order", "older"].includes(acqYear) && (!oAcq || !oAcq.startsWith(acqYear))) return false;
    }
    if (tokens.length) {
      const hay = normSearch([oName, oSec, w?.title].filter(Boolean).join(" "));
      if (!tokens.every(t => hay.includes(t))) return false;
    }
    return true;
  });

  if (sort === "acq_desc" || sort === "acq_asc") {
    const dir = sort === "acq_desc" ? 1 : -1;
    matchedOffers.sort((a, b) => {
      const ba = a[12] ? 0 : a[13] != null ? 1 : 2;
      const bb = b[12] ? 0 : b[13] != null ? 1 : 2;
      if (ba !== bb) return ba - bb;
      if (ba === 0) return dir * b[12].localeCompare(a[12]) || a[2].localeCompare(b[2], "zh-CN");
      if (ba === 1) return dir * (a[13] - b[13]);
      return a[2].localeCompare(b[2], "zh-CN");
    });
  } else if (sort === "newest") {
    matchedOffers.sort((a, b) => Number(!a[4]) - Number(!b[4]) || (b[4] ?? 0) - (a[4] ?? 0) || a[2].localeCompare(b[2], "zh-CN"));
  } else if (sort === "title") {
    matchedOffers.sort((a, b) => a[2].localeCompare(b[2], "zh-CN"));
  }

  const pg = paginateList(matchedOffers, params.get("page"), 50);
  $("#coll-count").innerHTML = `共筛选出 <strong>${fmtNum(pg.total)}</strong> 个平台商品与附加内容条目`;
  const rowsHtml = pg.slice.map(o => {
    const [oStore, oKind, oName, oSec, oYear, oSys, oDeck, oStatus, oShare, oUrl, oCov, wid, oAcq, oOrd, oPrec, oEd] = o;
    const thumb = coverUrl(oCov, "card");
    const shareTag = oShare !== "none"
      ? `<span class="badge badge-share">★ ${esc(SHARE_LABELS[oShare] || oShare)}</span>`
      : oStatus === "borrowed_family" ? `<span class="badge badge-subtle">家庭借入</span>`
      : oStatus === "historical" ? `<span class="badge badge-subtle">历史记录</span>`
      : `<span class="badge badge-owned">本人拥有</span>`;
    return `<tr>
      <td>
        <div class="table-work-cell">
          ${thumb ? `<img class="table-thumb" src="${esc(thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}
          <span class="table-title-stack">
            ${wid ? `<a href="#work?id=${encodeURIComponent(wid)}"><strong>${esc(oName)}</strong></a>` : `<strong>${esc(oName)}</strong>`}
            ${oSec || oEd ? `<small>${esc([oEd, oSec].filter(Boolean).join(" · "))}</small>` : ""}
          </span>
        </div>
      </td>
      <td><strong>${esc(COLLECTION.stores[oStore] || oStore)}</strong><br><small style="color:#64748b">${esc((oSys ?? []).join(" / ") || "—")}</small></td>
      <td>
        <span class="badge ${oKind === "demo" ? "badge-nom" : "badge-subtle"}">${esc(OFFER_KIND_LABELS[oKind] || oKind)}</span>
        ${oDeck === "verified" ? `<span class="badge badge-deck">Deck 绿标</span>` : ""}
      </td>
      <td style="white-space:nowrap;font-variant-numeric:tabular-nums;font-size:0.84rem">${esc(formatAcqLabel(oAcq, oOrd, oPrec))}</td>
      <td>${shareTag}</td>
      <td>${oUrl ? `<a href="${esc(oUrl)}" target="_blank" rel="noopener noreferrer">官方商店 ↗</a>` : `<span>${oYear ?? "—"}</span>`}</td>
    </tr>`;
  }).join("");

  $("#coll-results").innerHTML = pg.slice.length
    ? `<div class="data-table-wrap"><table class="data-table">
        <thead><tr><th>商品名称与归属版本</th><th>所属平台与该版系统</th><th>内容形态</th><th>入库日期 / 顺位</th><th>馆藏与共享资格</th><th>商店页面</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table></div>`
    : `<div class="empty-state">没有符合条件的平台商品条目。</div>`;

  renderPagination($("#coll-pagination"), pg.page, pg.totalPages, nextP => {
    const next = new URLSearchParams(params);
    next.set("mode", "offers");
    next.set("page", String(nextP));
    navigate("collection", next, false);
  });
}

function syncCollFromForm() {
  const form = $("#coll-form");
  const next = new URLSearchParams();
  if (collMode === "offers") next.set("mode", "offers");
  const q = form.elements.q.value.trim();
  if (q) next.set("q", q);
  for (const sel of ["store", "share", "kind", "system", "acq_year"]) {
    if (form.elements[sel].value) next.set(sel, form.elements[sel].value);
  }
  for (const cb of ["shareable", "mac", "deck", "awarded"]) {
    if (form.elements[cb].checked) next.set(cb, "1");
  }
  const sort = $("#coll-sort").value;
  if (sort && sort !== "acq_desc") next.set("sort", sort);
  navigate("collection", next, true);
}

/* ==================== 4. UNIFIED WORK DETAIL VIEW ==================== */
async function renderWorkDetail(workId) {
  const container = $("#work-detail-container");
  container.innerHTML = `<div class="empty-state">正在读取作品完整档案…</div>`;

  let summary = WORK_BY_ID.get(workId);
  if (!summary && !VN_LOADED) {
    await ensureVnLoaded();
    summary = WORK_BY_ID.get(workId);
  }
  if (!summary) {
    container.innerHTML = `<div class="detail-back-bar"><a href="${esc(lastListHash)}">← 返回列表</a></div><div class="empty-state">未找到编号为 ${esc(workId)} 的作品记录。</div>`;
    return;
  }

  const [detail] = await Promise.all([
    fetchWorkDetail(workId, summary.shard),
    summary.noms > 0 ? ensureAwardsLoaded() : Promise.resolve(),
  ]);

  if (!detail) {
    container.innerHTML = `<div class="detail-back-bar"><a href="${esc(lastListHash)}">← 返回列表</a></div><div class="empty-state">作品详情分片暂不可读。</div>`;
    return;
  }

  const heroCov = coverUrl(detail.cov || summary.cov, "hero");
  const mono = esc(monogramText(detail.t));
  const otherNames = [detail.orig, detail.en, detail.ja, ...(detail.aliases ?? [])].filter(x => x && x !== detail.t);
  const uniqNames = [...new Set(otherNames)];

  const ownVers = summary.ownVers ?? [];
  const borrowedOnly = !ownVers.length && (summary.borrowedVers?.length > 0);
  const deckOwned = ownVers.find(v => v[3] === "verified" || v[3] === "playable")?.[3];

  const badges = [
    awardBadgeHtml(summary.wins, summary.noms),
    shareBadgeFromVers(ownVers, borrowedOnly),
    detail.addon_only?.length ? `<span class="badge badge-nom">仅收录${detail.addon_only.map(k => OFFER_KIND_LABELS[k] || k).join("/")} (未拥有本体)</span>` : "",
    deckOwned === "verified" ? `<span class="badge badge-deck">已拥有版 Steam Deck 验证</span>` : deckOwned === "playable" ? `<span class="badge badge-subtle">已拥有版 Steam Deck 可玩</span>` : "",
    detail.mc ? `<span class="badge badge-subtle">Metacritic ${detail.mc}</span>` : "",
    detail.spct != null ? `<span class="badge badge-subtle">Steam 好评 ${detail.spct}% (${fmtNum(detail.scnt)})</span>` : "",
    detail.hltb ? `<span class="badge badge-subtle">主线参考约 ${detail.hltb.toFixed(1)} 小时</span>` : "",
  ].filter(Boolean).join("");

  const ownedSummaryLine = ownVers.length
    ? ownVers.map(v => `${v[7]}（支持 ${v[1].join(" / ")}${v[2] !== "none" ? ` · ★${SHARE_LABELS[v[2]] || v[2]}` : ""} · ${formatAcqLabel(v[4], v[5], v[6])}）`).join("；")
    : detail.addon_only?.length
      ? `未拥有游戏本体（账号内仅有 ${detail.addon_only.map(k => OFFER_KIND_LABELS[k] || k).join("、")}）`
      : borrowedOnly
        ? "通过 Steam 家庭共享借入可玩（本人账号未直接购买）"
        : "暂未收录";

  // 1. Personal Collection & Version-Level Ownership Panel
  let offersHtml = "";
  if (detail.offers?.length) {
    const oRows = detail.offers.map(o => {
      const sh = o.share && o.share !== "none"
        ? `<span class="badge badge-share">★ ${esc(SHARE_LABELS[o.share] || o.share)}</span>`
        : o.status === "borrowed_family" ? `<span class="badge badge-subtle">家庭共享借入</span>`
        : o.status === "historical" ? `<span class="badge badge-subtle">历史快照</span>`
        : o.kind === "demo" ? `<span class="badge badge-nom">仅试玩/测试</span>`
        : `<span class="badge badge-owned">本人拥有</span>`;
      return `<tr>
        <td><strong>${esc(o.name)}</strong></td>
        <td>${esc(o.edition || "附加内容 / 试玩")}</td>
        <td>${esc(CATALOG.stores[o.store] || o.store)}</td>
        <td>${esc(OFFER_KIND_LABELS[o.kind] || o.kind)}</td>
        <td>${esc((o.systems ?? []).join(" / ")) || "—"}</td>
        <td style="white-space:nowrap;font-variant-numeric:tabular-nums">${esc(formatAcqLabel(o.acq, o.ord, o.prec))}</td>
        <td>${sh}</td>
        <td>${o.url ? `<a href="${esc(o.url)}" target="_blank" rel="noopener noreferrer">打开商店 ↗</a>` : "—"}</td>
      </tr>`;
    }).join("");
    offersHtml = `<section class="panel-box">
      <h2>版本级馆藏、入库日期与共享明细 (${detail.offers.length} 项)</h2>
      <div class="data-table-wrap"><table class="data-table">
        <thead><tr><th>馆藏条目名称</th><th>归属版本</th><th>所属平台</th><th>内容形态</th><th>该版本支持系统</th><th>入库时间 / 顺位</th><th>状态与共享资格</th><th>官方链接</th></tr></thead>
        <tbody>${oRows}</tbody>
      </table></div>
    </section>`;
  }

  // 2. Awards History Panel
  let awardsHtml = "";
  if (detail.awards?.length && AWARDS) {
    const aRows = detail.awards.map(idx => AWARDS.records[idx]).filter(Boolean).map(r => {
      const [edIdx, catZh, catOrig, dom, , , , roleNote, res, place, tied, , curl] = r;
      const [sid, yr] = AWARDS.editions[edIdx];
      const sr = SERIES_BY_ID.get(sid);
      const isWin = res === "winner" || res === "inductee";
      const rankText = place ? `第 ${place} 名${tied ? " (并列)" : ""}` : (RESULT_LABELS[res] || res);
      return `<tr>
        <td><a href="#awards?mode=explorer&series=${encodeURIComponent(sid)}&year=${yr}"><strong>${yr} 届 ${esc(sr?.name || sid)}</strong></a></td>
        <td>${esc(catZh)} ${catOrig ? `<small style="color:#64748b">(${esc(catOrig)})</small>` : ""}${roleNote ? `<div style="font-size:0.78rem;color:#475569">署名 / 角色: ${esc(roleNote)}</div>` : ""}</td>
        <td><span class="badge badge-subtle">${esc(AWARDS.domains[dom] || "")}</span></td>
        <td><span class="badge ${isWin ? "badge-gold" : "badge-nom"}">${esc(rankText)}</span></td>
        <td>${curl ? `<a href="${esc(curl)}" target="_blank" rel="noopener noreferrer">查看出处 ↗</a>` : "—"}</td>
      </tr>`;
    }).join("");
    awardsHtml = `<section class="panel-box">
      <h2>历届奖项与提名履历 (${detail.awards.length} 项)</h2>
      <div class="data-table-wrap"><table class="data-table">
        <thead><tr><th>颁奖届次与奖项</th><th>获奖类别与署名</th><th>专业维度</th><th>结果</th><th>档案出处</th></tr></thead>
        <tbody>${aRows}</tbody>
      </table></div>
    </section>`;
  }

  // 3. Editions & Related Works Panel
  let editionsHtml = "";
  if (detail.editions?.length > 1 || detail.rels?.length) {
    const edItems = (detail.editions ?? []).map(([ename, ekind, edate]) =>
      `<li><strong>${esc(ename)}</strong> · <span style="color:#475569">${esc(EDITION_KIND_LABELS[ekind] || ekind)}</span>${edate ? ` (${esc(edate)})` : ""}</li>`
    ).join("");
    const relItems = (detail.rels ?? []).map(([targetId, targetTitle, relKey, inv]) => {
      const label = REL_LABELS[relKey]?.[inv] || "关联作品";
      return `<li><span class="badge badge-subtle">${esc(label)}</span> <a href="#work?id=${encodeURIComponent(targetId)}"><strong>${esc(targetTitle)}</strong></a></li>`;
    }).join("");
    editionsHtml = `<section class="panel-box">
      <h2>可玩版本与关联作品谱系</h2>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px">
        ${edItems ? `<div><h3 style="font-size:0.95rem;margin:0 0 8px">登记版本</h3><ul style="margin:0;padding-left:18px">${edItems}</ul></div>` : ""}
        ${relItems ? `<div><h3 style="font-size:0.95rem;margin:0 0 8px">关联重做、续作与扩展</h3><ul style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px">${relItems}</ul></div>` : ""}
      </div>
    </section>`;
  }

  // 4. External Master Catalogs Panel
  let extHtml = "";
  if (detail.ext?.length) {
    const extLabels = {
      igdb: "IGDB 档案", steam_app: "Steam 商店", vndb: "VNDB 视觉小说库",
      wikidata: "Wikidata 实体", thinky: "Thinky Games", eshop: "Nintendo 编号",
      gog: "GOG 编号", epic: "Epic 编号", dice: "AIAS D.I.C.E. 档案", xbox_bigid: "Xbox 编号",
    };
    const links = detail.ext.map(([prov, eid, eurl]) => {
      const text = `${extLabels[prov] || prov}: ${eid}`;
      return eurl
        ? `<a class="badge badge-subtle" style="padding:5px 10px" href="${esc(eurl)}" target="_blank" rel="noopener noreferrer">${esc(text)} ↗</a>`
        : `<span class="badge badge-subtle" style="padding:5px 10px">${esc(text)}</span>`;
    }).join(" ");
    extHtml = `<section class="panel-box"><h2>外部权威目录编号对照 (Crosswalk)</h2><div style="display:flex;gap:8px;flex-wrap:wrap">${links}</div></section>`;
  }

  container.innerHTML = `
    <div class="detail-back-bar"><a href="${esc(lastListHash)}">← 返回上一列表</a></div>
    <div class="detail-hero">
      <div class="detail-cover-box">
        ${heroCov ? `<img src="${esc(heroCov)}" data-mono="${mono}" alt="" referrerpolicy="no-referrer">` : `<span class="monogram">${mono}</span>`}
      </div>
      <div class="detail-main-info">
        <h1>${esc(detail.t)}</h1>
        ${uniqNames.length ? `<p class="detail-subtitles">${esc(uniqNames.join(" / "))}</p>` : ""}
        <div class="detail-badges">${badges}</div>
        <dl class="kv-grid">
          <div><dt>首发日期</dt><dd>${esc(detail.date || summary.year || "待考")}</dd></div>
          <div><dt>开发团队</dt><dd>${esc((detail.devs ?? []).join("、") || "未注明")}</dd></div>
          <div><dt>发行方</dt><dd>${esc((detail.pubs ?? []).join("、") || "未注明")}</dd></div>
          <div><dt>游戏类型</dt><dd>${esc((detail.genres ?? []).join("、") || "电子游戏")}</dd></div>
          <div style="grid-column: 1 / -1"><dt>作品全历史发行平台 (百科口径)</dt><dd>${esc((detail.plats ?? []).join(" · ") || "待补充")}</dd></div>
          <div style="grid-column: 1 / -1"><dt>本人实际拥有版本 (馆藏口径)</dt><dd class="owned-kv-highlight">${esc(ownedSummaryLine)}</dd></div>
        </dl>
      </div>
    </div>
    <div class="detail-panels">
      ${offersHtml}
      ${awardsHtml}
      ${editionsHtml}
      ${extHtml}
    </div>
  `;
}

/* ==================== 5. ABOUT VIEW ==================== */
function renderAbout() {
  const s = CATALOG.stats;
  $("#about-content").innerHTML = `
    <section class="panel-box">
      <h2>唯一数据源 (SSOT) 与「版本级拥有」判定准则</h2>
      <p>本数据库将电子游戏目录拆分为严格正交的四个层级，并将「馆藏拥有、系统支持、家庭共享与入库日期」严格定义在具体游戏版本上，而非笼统赋予整部作品：</p>
      <ul>
        <li><strong>作品 (Work)</strong>：玩家与学界讨论的独立游戏本体（共收录 <strong>${fmtNum(s.total_works)}</strong> 部）。完全重做作品（Remake）独立立目；跨平台移植版（如《Minecraft for Nintendo Switch》）统一归入同一作品下的不同版本。</li>
        <li><strong>单版本存在量词判定</strong>：筛选「已拥有 + 支持 macOS」或「可家庭共享 + 支持 macOS」时，系统严格要求<strong>同一份本人已拥有的可玩版本</strong>同时满足两个条件。若某作虽在电脑端发行过 macOS 版，但本人仅持有 Switch 版或 Windows 单系统版，绝不误判为拥有 macOS 版（当前经严格版本校验后，本人已拥有 macOS 原生版共 <strong>${fmtNum(s.mac_owned_works)}</strong> 款，其中支持家庭共享或无 DRM 的 Mac 版共 <strong>${fmtNum(s.mac_shareable_works)}</strong> 款）。</li>
        <li><strong>试玩版、借入库与本体严格分离</strong>：免费试玩版（Demo / Playtest / 体验版）、单独持有的 DLC、原声音轨及 Steam 家庭组借入条目均独立标记，绝不混入「本人已拥有作品」计数。</li>
      </ul>
    </section>
    <section class="panel-box">
      <h2>跨平台入库日期体系与动态同步</h2>
      <p>馆藏数据由本机定时任务自动同步七大数字平台（Steam、Nintendo、PlayStation、GOG、Epic Games Store、EA app、Xbox），按证据等级如实记录入库时间（绝不伪造日历日期）：</p>
      <ul>
        <li><strong>精确许可证与入库日期</strong>：Steam 历史许可证缓存、GOG、Epic 与 Xbox 购买记录直接提取精确到日的入库日期（当前共 <strong>${fmtNum(s.dated_owned_works)}</strong> 款已拥有作品含确切入库日期）。</li>
        <li><strong>官方购买顺位与增量同步日期</strong>：Nintendo Switch / Switch 2 虚拟游戏卡完整保留官方按激活时间排列的入库顺位（#1 为最新），并对增量同步新入库卡记录同步日期。</li>
      </ul>
    </section>
    <section class="panel-box">
      <h2>权威奖项体系与考据原则</h2>
      <p>全库按五大板块系统收录 <strong>${fmtNum(s.award_series)}</strong> 个国内外权威奖项系列、<strong>${fmtNum(s.award_editions)}</strong> 届典礼共 <strong>${fmtNum(s.award_records)}</strong> 条获奖与提名记录：</p>
      <ul>
        <li>涵盖 TGA（含 Spike VGA）、D.I.C.E.、GDCA（含 Spotlight）、BAFTA、金摇杆五大综合奖，IGF、IndieCade、Thinky、IFComp、XYZZY 独立与叙事奖，日本游戏大赏、文化厅媒体艺术祭、Fami 通大赏，萌系大赏与 Getchu 美少女游戏大赏（21 届全榜），以及世界电子游戏名人堂、雨果奖、星云奖、皮博迪奖与 Steam 大奖。</li>
        <li>演员配音与角色奖项统一归入所属游戏作品并保留演员与角色署名；每届显式标注档案完整度与官方出处链接。</li>
      </ul>
    </section>
  `;
}

/* ==================== ROUTER & WIRING ==================== */
function navigate(view, params = new URLSearchParams(), replace = false) {
  const qs = params.toString();
  const nextHash = `#${view}${qs ? `?${qs}` : ""}`;
  if (replace) history.replaceState(null, "", nextHash);
  else location.hash = nextHash;
  void route(replace);
}

async function route(keepScroll = false) {
  const raw = location.hash.slice(1) || "catalog";
  const [viewName, queryStr = ""] = raw.split("?");
  const view = ["catalog", "awards", "collection", "work", "about"].includes(viewName) ? viewName : "catalog";
  const params = new URLSearchParams(queryStr);

  for (const v of ["catalog", "awards", "collection", "work", "about"]) {
    $(`#view-${v}`).hidden = v !== view;
  }
  $$(".main-nav a").forEach(a => {
    if (a.dataset.nav === view) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });

  if (view === "catalog") await renderCatalog(params);
  else if (view === "awards") {
    await ensureAwardsLoaded();
    renderAwardsView(params);
  } else if (view === "collection") {
    await ensureCollectionLoaded();
    renderCollectionView(params);
  } else if (view === "work") {
    await renderWorkDetail(params.get("id") || "");
  } else if (view === "about") {
    renderAbout();
  }

  if (!keepScroll) window.scrollTo({ top: 0, behavior: "instant" });
}

async function boot() {
  try {
    CATALOG = await loadJson("./data/catalog.json");
    MAINSTREAM_WORKS = CATALOG.works.map(r => hydrateWork(r, false));
    ALL_WORKS = MAINSTREAM_WORKS;
    for (const w of MAINSTREAM_WORKS) WORK_BY_ID.set(w.id, w);
    initCatalogFilters();

    const catForm = $("#catalog-form");
    let qTimer;
    catForm.elements.q.addEventListener("input", e => {
      if (e.isComposing) return;
      clearTimeout(qTimer);
      qTimer = setTimeout(syncCatalogFromForm, 160);
    });
    catForm.elements.q.addEventListener("compositionend", syncCatalogFromForm);
    catForm.addEventListener("change", e => { if (e.target.name !== "q") syncCatalogFromForm(); });
    catForm.addEventListener("submit", e => e.preventDefault());
    catForm.addEventListener("reset", e => {
      e.preventDefault();
      navigate("catalog", catalogScope === "all" ? new URLSearchParams("scope=all") : new URLSearchParams(), false);
    });
    $("#cat-sort").addEventListener("change", syncCatalogFromForm);

    $$("[data-scope]").forEach(btn => btn.addEventListener("click", () => {
      catalogScope = btn.dataset.scope;
      syncCatalogFromForm();
    }));
    $$("[data-layout]").forEach(btn => btn.addEventListener("click", () => {
      currentLayout = btn.dataset.layout;
      $$("[data-layout]").forEach(b => b.classList.toggle("active", b.dataset.layout === currentLayout));
      void route(true);
    }));

    $$("[data-award-mode]").forEach(btn => btn.addEventListener("click", () => {
      const m = btn.dataset.awardMode;
      navigate("awards", m === "explorer" ? new URLSearchParams("mode=explorer") : new URLSearchParams(), false);
    }));
    const awForm = $("#award-form");
    awForm.elements.q.addEventListener("input", e => {
      if (e.isComposing) return;
      clearTimeout(qTimer);
      qTimer = setTimeout(() => syncAwardsFromForm("q"), 160);
    });
    awForm.addEventListener("change", e => { if (e.target.name !== "q") syncAwardsFromForm(e.target.name); });
    awForm.addEventListener("submit", e => e.preventDefault());
    awForm.addEventListener("reset", e => {
      e.preventDefault();
      navigate("awards", new URLSearchParams("mode=explorer"), false);
    });

    $$("[data-coll-mode]").forEach(btn => btn.addEventListener("click", () => {
      collMode = btn.dataset.collMode;
      syncCollFromForm();
    }));
    const collForm = $("#coll-form");
    collForm.elements.q.addEventListener("input", e => {
      if (e.isComposing) return;
      clearTimeout(qTimer);
      qTimer = setTimeout(syncCollFromForm, 160);
    });
    collForm.addEventListener("change", e => { if (e.target.name !== "q") syncCollFromForm(); });
    collForm.addEventListener("submit", e => e.preventDefault());
    collForm.addEventListener("reset", e => {
      e.preventDefault();
      navigate("collection", collMode === "offers" ? new URLSearchParams("mode=offers") : new URLSearchParams(), false);
    });
    $("#coll-sort").addEventListener("change", syncCollFromForm);

    window.addEventListener("hashchange", () => void route(false));
    await route(false);
  } catch (err) {
    $("#cat-results").innerHTML = `<div class="empty-state">加载数据库索引失败：${esc(err.message)}</div>`;
  }
}

void boot();
