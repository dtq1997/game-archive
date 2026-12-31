import { CATALOG, COLLECTION, WORK_BY_ID, LIVE, mainWorks, collection, commercialPrices, releases, releaseById } from "../core/data.js";
import { getSyncStamp } from "../core/sync.js";
import { parseFacetsFromParams, priceFilter, releaseResults } from "../core/filter.js";
import { releasePriceInfo } from "../core/prices.js";
import { sortCollection, rebuildSwitchOrdAnchors } from "../core/sort.js";
import { change, layoutOf } from "../core/router.js";
import { esc, fmtNum } from "../core/format.js";
import { filterBar } from "../components/filter_bar.js";
import { releaseCard, workList } from "../components/work_card.js";
import { icon, page, searchInput, tabs } from "../components/ui.js";
import { canMutateCollection, defaultSession, isGuest, isOwner } from "../core/session.js";
import { PLAY_STATE_LABEL, PLAY_STATE_META, renderCollectionGuestView } from "../components/account_modal.js";

function offerRow(o) {
  const [store, kind, name, sec, year, systems, deck, ownSt, shareMode, url, cov, wid, acqAt, acqOrd, acqPrec, edition, id, members, mpPacked, rtaxMask] = o;
  const extId = id?.slice(store.length + 1).replace(/^app:/, "").replace(/^bundle:/, "b:");
  const allWorks = (members?.length ? members : [wid]).map(k => WORK_BY_ID.get(k)).filter(Boolean);
  const live = store === "steam" && LIVE?.steam?.[extId];
  return {
    store, kind, name, secName: sec || edition, year, systems: systems || [], ownSt, shareMode, url, cov, id, acqAt, acqOrd, acqPrec,
    extId, saleCode: releaseById.get(id)?.saleCode ?? null, deck: ["", "playable", "verified"][live?.[3]] || deck, allWorks, primaryWork: WORK_BY_ID.get(wid), mpPacked, rtaxMask,
    spct: live?.[1], scnt: live?.[2], prodFlags: kind.startsWith("dlc") ? 1 : kind === "edition_bundle" ? 4 : 0
  };
}

function matchesCollection(o, p) {
  const kind = p.get("kind"), share = p.get("share") || (p.get("shareable") === "1" && "any"), yr = p.get("acq_year");
  if (kind === "game" ? !["game", "edition_bundle"].includes(o[1]) : kind === "dlc_any" ? !o[1].startsWith("dlc") : kind && kind !== o[1]) return false;
  if (share === "any" ? o[8] === "none" : share && share !== o[8]) return false;
  if (yr === "switch_order") return o[14] === "purchase_order" || (o[0] === "nintendo_eshop" && o[13] != null);
  if (yr === "older") return o[12] && +o[12].slice(0, 4) <= 2017;
  return !yr || (yr === "dated" ? !!o[12] : o[12]?.startsWith(yr));
}

function storeSummaryCards(ctx, owned, offers) {
  const storeGameCounts = new Map();
  const storeOfferCounts = new Map();
  for (const w of owned) {
    const ownStores = new Set(w.ownVers.map(v => v[0]));
    for (const st of ownStores) storeGameCounts.set(st, (storeGameCounts.get(st) ?? 0) + 1);
  }
  if (offers.length) {
    for (const o of offers) {
      if (o[7] === "owned") storeOfferCounts.set(o[0], (storeOfferCounts.get(o[0]) ?? 0) + 1);
    }
  }
  const sourceMap = offers.length ? storeOfferCounts : storeGameCounts;
  const entries = [...sourceMap.entries()].sort((a, b) => b[1] - a[1]);
  if (!entries.length) return "";
  const activeStore = ctx.p.get("store") || "";
  const cards = entries.map(([st, cnt]) => {
    const gCnt = storeGameCounts.get(st) ?? 0;
    const isActive = activeStore === st;
    const href = change(ctx, { store: isActive ? null : st, xstore: null });
    const label = COLLECTION?.stores?.[st] || CATALOG.stores[st] || (st === "physical" ? "实体版" : st);
    return `<a class="store-card${isActive ? " is-active" : ""}" href="${esc(href)}"${isActive ? ' aria-current="true"' : ""}>
      <strong>${esc(label)}</strong>
      <span>${fmtNum(gCnt)} 部作品</span>
      ${offers.length ? `<small>共 ${fmtNum(cnt)} 条入库记录</small>` : ""}
    </a>`;
  }).join("");
  return `<div id="coll-store-cards" class="store-cards" role="group" aria-label="分平台收藏统计">${cards}</div>`;
}

async function content(ctx, offers) {
  const { p } = ctx;
  const params = new URLSearchParams(p);
  params.delete("kind");
  if (p.has("share")) params.delete("shareable");
  const { f } = parseFacetsFromParams("releases", params);
  f.sort = p.get("sort") || "acq_desc";
  const candidates = offers.filter(o => matchesCollection(o, p));
  await Promise.all([commercialPrices(ctx, f), (priceFilter(f) || f.stores.size || /^(price|disc)/.test(f.sort)) && releases(false)]);
  const list = await releaseResults(ctx, f, params, candidates, offerRow);
  const borrowed = list.filter(o => o[7] === "borrowed_family").length;
  const extra = borrowed ? `<span>本人拥有 ${fmtNum(list.length - borrowed)} 条 · 家庭共享借入 ${fmtNum(borrowed)} 条</span>` : "";
  rebuildSwitchOrdAnchors();
  return filterBar(ctx, list.length, { sort: "acq_desc", layout: "list", unit: "条入库记录", extra }) +
    page(ctx, sortCollection(list, f.sort, f.durs, o => releasePriceInfo(offerRow(o), f.batch)), o => releaseCard(offerRow(o), f.batch), layoutOf(ctx, "list"), 50);
}

function localDay(v) {
  const n = Number(v);
  const t = Number.isFinite(n) && n > 0 ? (n > 1e11 ? n : n * 1000) : Date.parse(v);
  if (!Number.isFinite(t) || t <= 0) return "";
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

async function playlistView(ctx) {
  const statusMap = defaultSession.getActiveUserWorkStatus();
  const stateFilter = ctx.p.get("state") || "";
  const counts = { all: 0, ...Object.fromEntries(PLAY_STATE_META.map(([k]) => [k, 0])) };
  const matchedWorks = [];
  for (const [wid, st] of statusMap.entries()) {
    const w = WORK_BY_ID.get(wid);
    if (!w) continue;
    counts.all += 1;
    if (st.play_state && Object.hasOwn(counts, st.play_state)) counts[st.play_state] += 1;
    if (!stateFilter || st.play_state === stateFilter) matchedWorks.push(w);
  }
  const chips = [["", `全部 (${fmtNum(counts.all)})`], ...PLAY_STATE_META.map(([k, lbl]) => [k, `${lbl} (${fmtNum(counts[k])})`])].map(([k, lbl]) => {
    const active = stateFilter === k;
    return `<a class="playlist-chip${active ? " is-active" : ""}" href="${esc(change(ctx, { mode: "playlist", state: k || null }))}"${active ? ' aria-current="true"' : ""}>${esc(lbl)}</a>`;
  }).join("");
  const note = w => {
    const st = statusMap.get(w.id);
    if (!st) return "";
    return [st.play_state ? PLAY_STATE_LABEL[st.play_state] : "", st.rating_10 ? `${st.rating_10} 分` : ""].filter(Boolean).join(" · ");
  };
  if (!matchedWorks.length) {
    const msg = counts.all ? "该状态下暂无作品." : "暂无游玩清单记录, 可在任意作品页标记想玩、在玩或已通关.";
    return `<div class="playlist-chips" role="group" aria-label="游玩状态筛选">${chips}</div><p class="notice">${msg}</p>`;
  }
  return `<div class="playlist-chips" role="group" aria-label="游玩状态筛选">${chips}</div>` + await workList(ctx, matchedWorks, { layout: "list", note });
}

export async function render(ctx) {
  const st = defaultSession.getSessionState();
  if (ctx.publicHandle && (st.mode !== "viewing_public_profile" || st.publicProfile?.handle !== ctx.publicHandle)) {
    return `<p class="notice">${esc(st.error || "未找到该公开收藏主页, 或对方尚未开启公开分享.")}</p>`;
  }
  if (isGuest()) {
    return renderCollectionGuestView(CATALOG?.stats);
  }

  const ownerMode = isOwner();
  const owned = mainWorks.filter(w => w.ownVers.length);
  const rawMode = ctx.p.get("mode") || "works";
  const mode = ["works", "playlist", "low", ...(ownerMode ? ["offers"] : [])].includes(rawMode) ? rawMode : "works";
  const offers = ownerMode ? await collection() : [];
  const stamp = st.mode === "viewing_public_profile"
    ? (localDay(st.publicProfile?.updated_ts) || CATALOG.updated)
    : ownerMode
      ? (getSyncStamp() || COLLECTION?.updated || CATALOG.updated)
      : (localDay(st.lastSyncAt) || CATALOG.updated);
  const canEdit = canMutateCollection();
  const titleText = st.mode === "viewing_public_profile"
    ? `${st.publicProfile?.display_name || st.publicProfile?.handle || "用户"} 的公开收藏`
    : st.mode === "preview_steam"
      ? `${st.previewSteam?.displayName || st.previewSteam?.steamId || "Steam"} 的 Steam 游戏库预览`
      : "个人收藏";

  const toolsBtns = canEdit
    ? `<span class="coll-tools-bar"><button type="button" class="sync-btn" data-acct-open="manage" data-acct-tab="import">导入 / 导出</button><button type="button" class="sync-btn" data-acct-open="manage" data-acct-tab="profile">公开分享</button><button type="button" class="sync-btn" data-live-sync="full">${icon("sync")}<span>${ownerMode ? "同步收藏" : "同步 Steam 游戏库"}</span></button></span>`
    : "";
  const storeGrid = mode !== "low" && mode !== "playlist" ? storeSummaryCards(ctx, owned, offers) : "";
  const playCount = [...defaultSession.getActiveUserWorkStatus().keys()].filter(wid => WORK_BY_ID.has(wid)).length;
  const tabHref = m => change(ctx, { mode: m === "works" ? null : m, state: null, page: null });
  const tabDefs = [
    ["works", "按作品", tabHref("works")],
    ...(ownerMode ? [["offers", "按入库记录", tabHref("offers")]] : []),
    ["playlist", `游玩清单 (${fmtNum(playCount)})`, tabHref("playlist")],
    ["low", "未拥有史低", tabHref("low")],
  ];
  const offerStat = ownerMode && offers.length ? ` <i></i><strong>${fmtNum(offers.length)}</strong> 条入库记录` : "";
  const header = `<div class="heading"><h1>${esc(titleText)}</h1>${searchInput(ctx.p, "搜索收藏")}</div>
    <div class="stats"><strong>${fmtNum(owned.length)}</strong> 部已拥有作品${offerStat}
    <span class="stats-end"><small>更新于 ${esc(stamp)}</small>${toolsBtns}</span></div>
    ${storeGrid}
    ${tabs(tabDefs, mode, "group")}`;

  if (mode === "offers" && ownerMode) return header + await content(ctx, offers);
  if (mode === "playlist") return header + await playlistView(ctx);
  if (mode === "low") {
    const p = new URLSearchParams(ctx.p);
    p.set("deal", "low");
    p.set("own", "unowned");
    return header + await workList(ctx, mainWorks.filter(w => !w.ownVers.length), { params: p, layout: "list" });
  }
  return header + await workList(ctx, owned, { collection: true, sort: ownerMode ? "acq_desc" : "prestige", layout: "list" });
}
