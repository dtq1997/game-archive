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
import { PLAY_STATE_LABEL, PLAY_STATE_META, renderCollectionGuestView, renderFamilyInviteGuestView } from "../components/account_modal.js";
import {
  addFamilyMember,
  buildFamilyCatalogIndex,
  createFamilyGroup,
  dissolveFamilyGroup,
  extractInviteCode,
  getFamilyState,
  joinFamilyGroup,
  leaveFamilyGroup,
  loadFamilyGroup,
  refreshFamilyGroup,
  removeFamilyMember,
  resetFamilyInviteCode,
  selectFamilyGroup,
  updateFamilySettings,
} from "../core/family.js";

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

let familyManageOpen = false;
let familyEventsBound = false;
let handledJoinCode = "";

function buildInviteUrl(code) {
  const base = typeof location !== "undefined" ? `${location.origin}${location.pathname}` : "https://dtq1997.github.io/game-archive/";
  return `${base}#collection?mode=family&join=${encodeURIComponent(code || "")}`;
}

function stripJoinParamFromUrl() {
  try {
    if (typeof history === "undefined" || typeof location === "undefined") return;
    const raw = location.hash.slice(1);
    const [route, qs = ""] = raw.split("?");
    const p = new URLSearchParams(qs);
    if (!p.has("join")) return;
    p.delete("join");
    const nextHash = `#${route}${p.toString() ? `?${p.toString()}` : ""}`;
    history.replaceState(null, "", `${location.pathname}${location.search}${nextHash}`);
  } catch { /* ignore */ }
}

function bindFamilyPanelEvents() {
  if (familyEventsBound || typeof document === "undefined") return;
  familyEventsBound = true;

  document.addEventListener("click", async e => {
    const toggleBtn = e.target.closest("[data-fam-toggle-manage]");
    if (toggleBtn) {
      familyManageOpen = !familyManageOpen;
      const panel = document.getElementById("fam-manage-panel");
      if (panel) panel.hidden = !familyManageOpen;
      toggleBtn.textContent = familyManageOpen ? "收起管理" : "管理家庭组";
      toggleBtn.setAttribute("aria-expanded", String(familyManageOpen));
      return;
    }

    const switchBtn = e.target.closest("[data-fam-select-group]");
    if (switchBtn) {
      const gid = switchBtn.dataset.famSelectGroup;
      if (gid) void selectFamilyGroup(gid);
      return;
    }

    const copyBtn = e.target.closest("[data-fam-copy-invite]");
    if (copyBtn) {
      const url = copyBtn.dataset.famCopyInvite || "";
      try {
        await navigator.clipboard.writeText(url);
        const orig = copyBtn.textContent;
        copyBtn.textContent = "已复制";
        setTimeout(() => { if (copyBtn.isConnected) copyBtn.textContent = orig; }, 1800);
      } catch {
        const inp = document.getElementById("fam-invite-url");
        if (inp) { inp.select(); document.execCommand?.("copy"); }
      }
      return;
    }

    const refreshBtn = e.target.closest("[data-fam-action='refresh']");
    if (refreshBtn) {
      refreshBtn.disabled = true;
      try { await refreshFamilyGroup(); } catch { /* error shown via state */ }
      return;
    }

    const confirmBtn = e.target.closest("[data-fam-confirm]");
    if (confirmBtn) {
      const kind = confirmBtn.dataset.famConfirm;
      if (confirmBtn.dataset.armed !== "1") {
        confirmBtn.dataset.armed = "1";
        const orig = confirmBtn.textContent;
        confirmBtn.dataset.origLabel = orig;
        confirmBtn.textContent = ({
          reset: "确认重置",
          remove: "确认移除",
          leave: "确认退出",
          dissolve: "确认解散",
        })[kind] || "确认操作";
        confirmBtn.classList.add("is-armed");
        setTimeout(() => {
          if (confirmBtn.isConnected && confirmBtn.dataset.armed === "1") {
            delete confirmBtn.dataset.armed;
            confirmBtn.textContent = confirmBtn.dataset.origLabel || orig;
            confirmBtn.classList.remove("is-armed");
          }
        }, 4500);
        return;
      }
      confirmBtn.disabled = true;
      try {
        if (kind === "reset") await resetFamilyInviteCode();
        else if (kind === "remove") await removeFamilyMember(confirmBtn.dataset.memberId || "");
        else if (kind === "leave") await leaveFamilyGroup();
        else if (kind === "dissolve") {
          familyManageOpen = false;
          await dissolveFamilyGroup();
        }
      } catch { /* error rendered by state */ }
    }
  });

  document.addEventListener("change", async e => {
    if (e.target.matches?.("[data-fam-owner-vault]")) {
      const cb = e.target;
      cb.disabled = true;
      try {
        await updateFamilySettings({ include_owner_vault: cb.checked });
      } catch {
        cb.checked = !cb.checked;
      } finally {
        cb.disabled = false;
      }
    }
  });

  document.addEventListener("submit", async e => {
    const form = e.target.closest("[data-fam-form]");
    if (!form || form.dataset.pending === "1") return;
    e.preventDefault();
    const kind = form.dataset.famForm;
    const btn = form.querySelector('button[type="submit"]');
    form.dataset.pending = "1";
    if (btn) btn.disabled = true;
    try {
      if (kind === "create") {
        await createFamilyGroup(form.elements.name?.value || "");
      } else if (kind === "join") {
        await joinFamilyGroup(form.elements.invite_code?.value || "");
      } else if (kind === "add-member") {
        await addFamilyMember(form.elements.steam_input?.value || "", form.elements.display_name?.value || "");
        form.reset();
      }
    } catch { /* error displayed via state */ } finally {
      delete form.dataset.pending;
      if (btn) btn.disabled = false;
    }
  });
}

function renderFamilyUnjoined(famState) {
  const errHtml = famState.error ? `<p class="acct-alert" role="alert">${esc(famState.error)}</p>` : "";
  const noteHtml = famState.notice ? `<p class="fam-notice" role="status">${esc(famState.notice)}</p>` : "";
  return `<section class="fam-unjoined" aria-label="家庭组共享库引导">
    <p class="eyebrow">家庭组共享库</p>
    <h2>组建或加入家庭组</h2>
    <p class="fam-lead">汇总多位成员的可共享游戏库, 快速查看全组可借玩作品、多份可同玩作品及成员近期新加游戏.</p>
    ${errHtml}${noteHtml}
    <div class="fam-setup-grid">
      <form class="fam-setup-card" data-fam-form="create">
        <h3>创建家庭组</h3>
        <p>新建一个家庭组, 生成邀请链接分享给朋友或直接添加对方公开 Steam 账号.</p>
        <label class="acct-field">
          <span>家庭组名称</span>
          <input type="text" name="name" maxlength="60" placeholder="例如：周末联机小组" required>
        </label>
        <button type="submit" class="acct-btn-primary" ${famState.busy ? "disabled" : ""}>创建家庭组</button>
      </form>
      <form class="fam-setup-card" data-fam-form="join">
        <h3>通过邀请码加入</h3>
        <p>粘贴朋友分享的邀请码或完整邀请链接即可加入同一家庭组.</p>
        <label class="acct-field">
          <span>邀请码或邀请链接</span>
          <input type="text" name="invite_code" placeholder="粘贴邀请码或完整邀请链接" autocomplete="off" required>
        </label>
        <button type="submit" class="acct-btn-outline" ${famState.busy ? "disabled" : ""}>加入家庭组</button>
      </form>
    </div>
  </section>`;
}

function renderOwnerVaultToggle(group, busy) {
  if (!isOwner()) return "";
  const checked = Boolean(group.include_owner_vault);
  return `<label class="fam-vault-toggle">
    <input type="checkbox" data-fam-owner-vault ${checked ? "checked" : ""} ${busy ? "disabled" : ""}>
    <span><strong>共享我的多平台库</strong><small>开启后, 你的 Switch 虚拟游戏卡、GOG 无 DRM 等多平台收藏也会纳入当前家庭组共享库.</small></span>
  </label>`;
}

async function familyView(ctx) {
  bindFamilyPanelEvents();
  const rawJoin = ctx.p.get("join") || "";
  let famState = await loadFamilyGroup();

  // Auto-join when arriving via invite link after Steam login
  if (rawJoin) {
    const cleanCode = extractInviteCode(rawJoin);
    stripJoinParamFromUrl();
    if (cleanCode && cleanCode !== handledJoinCode) {
      handledJoinCode = cleanCode;
      try {
        famState = await joinFamilyGroup(cleanCode);
      } catch {
        famState = getFamilyState();
      }
    }
  }

  if (famState.loading && !famState.loaded) {
    return `<p class="notice" role="status">正在读取家庭组共享库…</p>`;
  }

  const group = famState.group;
  if (!group) {
    return renderFamilyUnjoined(famState);
  }

  const familyMap = buildFamilyCatalogIndex(mainWorks);
  const allFamilyWorks = [];
  for (const w of mainWorks) {
    if (familyMap.has(w.id)) allFamilyWorks.push(w);
  }

  const famView = ctx.p.get("fam_view") || "";
  const famMember = ctx.p.get("fam_member") || "";

  // Compute quick filter counts (strictly distinguishing shareableCopies vs totalCopies!)
  let cntAll = 0, cntRecent = 0, cntBorrowable = 0, cntMulti = 0, cntSteam = 0, cntSwitch = 0, cntGog = 0;
  const memberWorkCounts = new Map();
  for (const w of allFamilyWorks) {
    const info = familyMap.get(w.id);
    if (!info) continue;
    cntAll += 1;
    if (info.hasRecent) cntRecent += 1;
    if (!w.ownVers.length && info.otherShareableCopies >= 1) cntBorrowable += 1;
    if (info.shareableCopies >= 2) cntMulti += 1;
    if (info.shareModes.includes("steam_family")) cntSteam += 1;
    if (info.shareModes.includes("switch_virtual_card") || info.shareModes.includes("switch_cartridge")) cntSwitch += 1;
    if (info.shareModes.includes("gog_drm_free")) cntGog += 1;
    for (const mid of info.ownerIds) {
      memberWorkCounts.set(mid, (memberWorkCounts.get(mid) || 0) + 1);
    }
  }

  const filteredPool = allFamilyWorks.filter(w => {
    const info = familyMap.get(w.id);
    if (!info) return false;
    if (famMember && !info.ownerIds.has(famMember)) return false;
    if (famView === "recent") return info.hasRecent;
    if (famView === "borrowable") return !w.ownVers.length && info.otherShareableCopies >= 1;
    if (famView === "multi") return info.shareableCopies >= 2;
    if (famView === "steam_family") return info.shareModes.includes("steam_family");
    if (famView === "switch_virtual_card") return info.shareModes.includes("switch_virtual_card") || info.shareModes.includes("switch_cartridge");
    if (famView === "gog_drm_free") return info.shareModes.includes("gog_drm_free");
    return true;
  });

  // Group switcher when user belongs to multiple family groups
  const groupSwitchHtml = famState.groups.length > 1
    ? `<div class="fam-group-switch" role="group" aria-label="切换家庭组">${famState.groups.map(g =>
        `<button type="button" class="fam-switch-pill${g.id === group.id ? " is-active" : ""}" data-fam-select-group="${esc(g.id)}" aria-pressed="${g.id === group.id}">${esc(g.name)} (${g.member_count})</button>`
      ).join("")}</div>`
    : "";

  // Member avatar filter strip
  const allMemHref = change(ctx, { mode: "family", fam_member: null, page: null });
  const memberStrip = `<div class="fam-members-strip" role="group" aria-label="按成员筛选">
    <a class="fam-member-pill${!famMember ? " is-active" : ""}" href="${esc(allMemHref)}"${!famMember ? ' aria-current="true"' : ""}>全部成员 <b>${group.member_count}</b></a>
    ${group.members.map(m => {
      const active = famMember === m.id;
      const href = change(ctx, { mode: "family", fam_member: active ? null : m.id, page: null });
      const avatar = m.avatar_url && /^https?:\/\//i.test(m.avatar_url)
        ? `<img class="fam-av" src="${esc(m.avatar_url)}" alt="" referrerpolicy="no-referrer">`
        : `<span class="fam-av fam-av-mono" aria-hidden="true">${esc(String(m.display_name || "友").slice(0, 1))}</span>`;
      const cnt = memberWorkCounts.get(m.id) ?? m.game_count ?? 0;
      return `<a class="fam-member-pill${active ? " is-active" : ""}" href="${esc(href)}"${active ? ' aria-current="true"' : ""}>${avatar}<span>${esc(m.display_name)}</span>${m.is_me ? `<em class="fam-me-tag">我</em>` : ""}<b>${fmtNum(cnt)}</b></a>`;
    }).join("")}
  </div>`;

  // Quick filter pills
  const quickDefs = [
    ["", `全部共享库 (${fmtNum(cntAll)})`],
    ["recent", `最近新加 (${fmtNum(cntRecent)})`],
    ["borrowable", `我没有 · 可借玩 (${fmtNum(cntBorrowable)})`],
    ["multi", `≥2 份可同玩 (${fmtNum(cntMulti)})`],
    ["steam_family", `Steam 家庭共享 (${fmtNum(cntSteam)})`],
    ["switch_virtual_card", `Switch 虚拟卡 (${fmtNum(cntSwitch)})`],
    ...(cntGog > 0 ? [["gog_drm_free", `GOG 无 DRM (${fmtNum(cntGog)})`]] : []),
  ];
  const quickChips = `<div class="fam-filter-chips" role="group" aria-label="共享库快捷筛选">${quickDefs.map(([k, lbl]) => {
    const active = famView === k;
    const href = change(ctx, { mode: "family", fam_view: k || null, page: null });
    return `<a class="playlist-chip${active ? " is-active" : ""}" href="${esc(href)}"${active ? ' aria-current="true"' : ""}>${esc(lbl)}</a>`;
  }).join("")}</div>`;

  // Creator management panel (or personal owner-vault toggle for non-creator owner)
  const inviteUrl = buildInviteUrl(group.invite_code);
  const managePanelHtml = group.is_creator
    ? `<section class="fam-manage-panel" id="fam-manage-panel"${familyManageOpen ? "" : " hidden"} aria-label="管理家庭组">
        <div class="fam-manage-grid">
          <div class="fam-manage-block">
            <h3>邀请链接</h3>
            <p>发送给好友后, 对方用 Steam 登录即可自动加入本组并同步游戏库.</p>
            <div class="fam-invite-row">
              <input type="text" id="fam-invite-url" value="${esc(inviteUrl)}" readonly aria-label="家庭组邀请链接">
              <button type="button" class="acct-btn-outline" data-fam-copy-invite="${esc(inviteUrl)}">复制邀请链接</button>
              <button type="button" class="acct-btn-subtle" data-fam-confirm="reset" ${famState.busy ? "disabled" : ""}>重置邀请链接</button>
            </div>
          </div>
          <form class="fam-manage-block" data-fam-form="add-member">
            <h3>添加成员</h3>
            <p>无需对方登录, 粘贴公开 Steam 主页链接或 17 位 Steam ID 即可立即并入共享库.</p>
            <div class="fam-invite-row">
              <input type="text" name="steam_input" placeholder="粘贴 Steam 主页链接或 17 位 Steam ID" autocomplete="off" required>
              <button type="submit" class="acct-btn-primary" ${famState.busy || group.member_count >= group.max_members ? "disabled" : ""}>添加成员</button>
            </div>
          </form>
        </div>
        ${renderOwnerVaultToggle(group, famState.busy)}
        <div class="fam-manage-members">
          <h3>成员名单 <small>(${group.member_count} / ${group.max_members})</small></h3>
          <ul>${group.members.map(m =>
            `<li>
              <span class="fam-mm-name">${esc(m.display_name)}${m.is_creator ? ` <em class="fam-role-tag">创建者</em>` : ""}${m.is_me ? ` <em class="fam-me-tag">我</em>` : ""}${!m.claimed ? ` <small class="muted">待认领</small>` : ""}</span>
              <span class="fam-mm-meta">${fmtNum(memberWorkCounts.get(m.id) ?? m.game_count ?? 0)} 部作品${!m.is_creator ? ` <button type="button" class="fam-del-btn" data-fam-confirm="remove" data-member-id="${esc(m.id)}" ${famState.busy ? "disabled" : ""}>移除</button>` : ""}</span>
            </li>`
          ).join("")}</ul>
        </div>
        <div class="fam-manage-danger">
          <button type="button" class="fam-danger-btn" data-fam-confirm="dissolve" ${famState.busy ? "disabled" : ""}>解散家庭组</button>
        </div>
      </section>`
    : (isOwner() ? `<div class="fam-owner-personal-box">${renderOwnerVaultToggle(group, famState.busy)}</div>` : "");

  const errHtml = famState.error ? `<p class="acct-alert" role="alert">${esc(famState.error)}</p>` : "";
  const noteHtml = famState.notice ? `<p class="fam-notice" role="status">${esc(famState.notice)}</p>` : "";

  const topCard = `<section class="fam-header-card" aria-label="家庭组概览">
    ${groupSwitchHtml}
    <div class="fam-head-row">
      <div class="fam-head-title">
        <h2>${esc(group.name)}</h2>
        <span class="fam-head-stats">${group.member_count} 位成员 · 共收录 ${fmtNum(cntAll)} 部作品 · 可借玩 ${fmtNum(cntBorrowable)} 部 · ≥2 份可同玩 ${fmtNum(cntMulti)} 部</span>
      </div>
      <div class="fam-head-actions">
        <button type="button" class="sync-btn" data-fam-action="refresh" ${famState.busy ? "disabled" : ""}>${icon("sync")}<span>${famState.busy ? "正在刷新…" : "刷新全组"}</span></button>
        ${group.is_creator
          ? `<button type="button" class="sync-btn" data-fam-toggle-manage aria-expanded="${familyManageOpen}">${familyManageOpen ? "收起管理" : "管理家庭组"}</button>`
          : `<button type="button" class="sync-btn is-warn" data-fam-confirm="leave" ${famState.busy ? "disabled" : ""}>退出家庭组</button>`}
      </div>
    </div>
    ${errHtml}${noteHtml}
    ${memberStrip}
    ${managePanelHtml}
  </section>`;

  if (!allFamilyWorks.length) {
    return topCard + quickChips + `<p class="notice">家庭组暂未同步到可共享作品, 可点击上方「刷新全组」或邀请成员加入.</p>`;
  }
  if (!filteredPool.length) {
    return topCard + quickChips + `<p class="notice">当前筛选条件下暂无共享作品.</p>`;
  }
  return topCard + quickChips + await workList(ctx, filteredPool, { layout: "list", sort: "prestige", familyMap });
}

export async function render(ctx) {
  const st = defaultSession.getSessionState();
  if (ctx.publicHandle && (st.mode !== "viewing_public_profile" || st.publicProfile?.handle !== ctx.publicHandle)) {
    return `<p class="notice">${esc(st.error || "未找到该公开收藏主页, 或对方尚未开启公开分享.")}</p>`;
  }
  if (isGuest()) {
    const rawJoin = (ctx.p.get("join") || "").trim();
    const cleanCode = extractInviteCode(rawJoin);
    if (cleanCode) {
      defaultSession.setPendingPostLoginHash(`#collection?mode=family&join=${encodeURIComponent(cleanCode)}`);
      return renderFamilyInviteGuestView(cleanCode);
    }
    return renderCollectionGuestView(CATALOG?.stats);
  }

  const ownerMode = isOwner();
  const canEdit = canMutateCollection();
  const owned = mainWorks.filter(w => w.ownVers.length);
  const rawMode = ctx.p.get("mode") || "works";
  const mode = ["works", "playlist", "low", ...(canEdit ? ["family"] : []), ...(ownerMode ? ["offers"] : [])].includes(rawMode) ? rawMode : "works";
  const offers = ownerMode ? await collection() : [];
  const stamp = st.mode === "viewing_public_profile"
    ? (localDay(st.publicProfile?.updated_ts) || CATALOG.updated)
    : ownerMode
      ? (getSyncStamp() || COLLECTION?.updated || CATALOG.updated)
      : (localDay(st.lastSyncAt) || CATALOG.updated);
  const titleText = st.mode === "viewing_public_profile"
    ? `${st.publicProfile?.display_name || st.publicProfile?.handle || "用户"} 的公开收藏`
    : st.mode === "preview_steam"
      ? `${st.previewSteam?.displayName || st.previewSteam?.steamId || "Steam"} 的 Steam 游戏库预览`
      : "个人收藏";

  const toolsBtns = canEdit
    ? `<span class="coll-tools-bar"><button type="button" class="sync-btn" data-acct-open="manage" data-acct-tab="import">导入 / 导出</button><button type="button" class="sync-btn" data-acct-open="manage" data-acct-tab="profile">公开分享</button><button type="button" class="sync-btn" data-live-sync="full">${icon("sync")}<span>${ownerMode ? "同步收藏" : "同步 Steam 游戏库"}</span></button></span>`
    : "";
  const storeGrid = mode !== "low" && mode !== "playlist" && mode !== "family" ? storeSummaryCards(ctx, owned, offers) : "";
  const playCount = [...defaultSession.getActiveUserWorkStatus().keys()].filter(wid => WORK_BY_ID.has(wid)).length;
  const tabHref = m => change(ctx, {
    mode: m === "works" ? null : m,
    state: null,
    page: null,
    ...(m !== "family" ? { fam_view: null, fam_member: null, join: null } : {}),
  });
  const tabDefs = [
    ["works", "按作品", tabHref("works")],
    ...(ownerMode ? [["offers", "按入库记录", tabHref("offers")]] : []),
    ...(canEdit ? [["family", "家庭组", tabHref("family")]] : []),
    ["playlist", `游玩清单 (${fmtNum(playCount)})`, tabHref("playlist")],
    ["low", "未拥有史低", tabHref("low")],
  ];
  const offerStat = ownerMode && offers.length ? ` <i></i><strong>${fmtNum(offers.length)}</strong> 条入库记录` : "";
  const header = `<div class="heading"><h1>${esc(titleText)}</h1>${searchInput(ctx.p, "搜索收藏")}</div>
    <div class="stats"><strong>${fmtNum(owned.length)}</strong> 部已拥有作品${offerStat}
    <span class="stats-end"><small>更新于 ${esc(stamp)}</small>${toolsBtns}</span></div>
    ${storeGrid}
    ${tabs(tabDefs, mode, "group")}`;

  if (mode === "family" && canEdit) return header + await familyView(ctx);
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
