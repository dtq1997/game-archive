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
import {
  buildFamilyCatalogIndex,
  clearLocalFamily,
  getFamilyState,
  loadFamilyGroup,
  parseFamilyMemberLines,
  refreshLocalFamily,
  saveLocalFamilyLines,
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
    const msg = counts.all ? "该状态下暂无作品。" : "暂无游玩清单记录，可在任意作品页标记想玩、在玩或已通关。";
    return `<div class="playlist-chips" role="group" aria-label="游玩状态筛选">${chips}</div><p class="notice">${msg}</p>`;
  }
  return `<div class="playlist-chips" role="group" aria-label="游玩状态筛选">${chips}</div>` + await workList(ctx, matchedWorks, { layout: "list", note });
}

let familyEditOpen = false;
let familyEventsBound = false;

function bindFamilyPanelEvents() {
  if (familyEventsBound || typeof document === "undefined") return;
  familyEventsBound = true;

  document.addEventListener("click", async e => {
    const toggleBtn = e.target.closest("[data-fam-toggle-edit]");
    if (toggleBtn) {
      familyEditOpen = !familyEditOpen;
      const panel = document.getElementById("fam-edit-panel");
      if (panel) panel.hidden = !familyEditOpen;
      toggleBtn.textContent = familyEditOpen ? "收起编辑" : "编辑成员";
      toggleBtn.setAttribute("aria-expanded", String(familyEditOpen));
      if (familyEditOpen) document.getElementById("fam-members-textarea")?.focus();
      return;
    }

    const cancelBtn = e.target.closest("[data-fam-cancel-edit]");
    if (cancelBtn) {
      familyEditOpen = false;
      const panel = document.getElementById("fam-edit-panel");
      if (panel) panel.hidden = true;
      const btn = document.querySelector("[data-fam-toggle-edit]");
      if (btn) {
        btn.textContent = "编辑成员";
        btn.setAttribute("aria-expanded", "false");
      }
      return;
    }

    const refreshBtn = e.target.closest("[data-fam-action='refresh']");
    if (refreshBtn) {
      refreshBtn.disabled = true;
      try { await refreshLocalFamily(); } catch { /* error shown via state */ }
      return;
    }

    const clearBtn = e.target.closest("[data-fam-confirm='clear']");
    if (clearBtn) {
      if (clearBtn.dataset.armed !== "1") {
        clearBtn.dataset.armed = "1";
        const orig = clearBtn.textContent;
        clearBtn.dataset.origLabel = orig;
        clearBtn.textContent = "确认清空";
        clearBtn.classList.add("is-armed");
        setTimeout(() => {
          if (clearBtn.isConnected && clearBtn.dataset.armed === "1") {
            delete clearBtn.dataset.armed;
            clearBtn.textContent = clearBtn.dataset.origLabel || orig;
            clearBtn.classList.remove("is-armed");
          }
        }, 4500);
        return;
      }
      familyEditOpen = false;
      clearLocalFamily();
    }
  });

  document.addEventListener("input", e => {
    if (e.target.matches?.("#fam-members-textarea")) {
      const host = document.getElementById("fam-live-preview");
      if (host) host.innerHTML = renderLiveParsePreview(e.target.value);
    }
  });

  document.addEventListener("submit", async e => {
    const form = e.target.closest("[data-fam-form='local-save']");
    if (!form || form.dataset.pending === "1") return;
    e.preventDefault();
    const btn = form.querySelector('button[type="submit"]');
    const textarea = form.elements.members_text;
    const rawText = textarea?.value || "";
    form.dataset.pending = "1";
    if (btn) btn.disabled = true;
    // Blur textarea so onFamilyChange can re-render with fresh results
    if (document.activeElement && form.contains(document.activeElement)) {
      document.activeElement.blur();
    }
    try {
      const next = await saveLocalFamilyLines(rawText);
      if (!next.error && next.okMemberCount > 0) familyEditOpen = false;
    } finally {
      delete form.dataset.pending;
      if (btn) btn.disabled = false;
    }
  });
}

function renderFamilyParseWarnings(famState) {
  const issues = [];
  for (const err of famState.parseErrors || []) {
    issues.push(`<li>第 ${err.lineNo} 行「<code>${esc(err.raw)}</code>」：${esc(err.reason)}</li>`);
  }
  for (const m of famState.savedMembers || []) {
    if (m.status !== "ok") {
      issues.push(`<li>成员「<strong>${esc(m.label)}</strong>」：${esc(m.error || "暂时无法读取公开游戏库")}。</li>`);
    }
  }
  if (!issues.length) return "";
  return `<div class="fam-warn-box" role="status"><strong>部分条目未读取成功</strong><ul>${issues.join("")}</ul></div>`;
}

function formatParsedTargetHint(e) {
  if (e.kind === "vanity") return e.query;
  if (e.kind === "friend_code") return `好友代码 → …${e.steamId.slice(-4)}`;
  return e.steamId ? `…${e.steamId.slice(-4)}` : e.query;
}

function renderLiveParsePreview(rawText) {
  const txt = String(rawText || "");
  if (!txt.trim()) return "";
  const parsed = parseFamilyMemberLines(txt);
  if (!parsed.entries.length && !parsed.errors.length) return "";
  const chips = parsed.entries.map(e => {
    const name = e.customLabel || e.fallbackLabel;
    const hint = formatParsedTargetHint(e);
    const showHint = hint && hint !== name;
    return `<span class="fam-preview-chip${e.customLabel ? " is-named" : ""}"><b>${esc(name)}</b>${showHint ? `<small>${esc(hint)}</small>` : ""}</span>`;
  });
  for (const err of parsed.errors.slice(0, 3)) {
    chips.push(`<span class="fam-preview-chip is-err" title="${esc(err.reason)}">第 ${err.lineNo} 行未识别</span>`);
  }
  const summary = parsed.entries.length
    ? `将识别 ${parsed.entries.length} 位成员${parsed.errors.length ? `（另有 ${parsed.errors.length} 行待修正）` : ""}`
    : `${parsed.errors.length} 行暂未识别`;
  return `<div class="fam-preview-head">${esc(summary)}</div><div class="fam-preview-list">${chips.join("")}</div>`;
}

function renderFamilyEntryForm(famState, { inline = false } = {}) {
  const busyText = famState.progressTotal > 0
    ? `正在读取 (${famState.progressDone} / ${famState.progressTotal})…`
    : "正在读取…";
  const valueText = famState.rawText || (famState.savedMembers || []).map(m => m.input || m.query).join("\n");
  const placeholder = [
    "小明：https://steamcommunity.com/id/ming",
    "阿强:https://steamcommunity.com/profiles/76561198…",
    "老李 88123456",
    "https://steamcommunity.com/id/alice",
  ].join("\n");

  const formHtml = `<form class="fam-entry-form" data-fam-form="local-save">
    <label class="fam-field-label" for="fam-members-textarea">家庭组成员（一行一个，可自定义名称）</label>
    <textarea id="fam-members-textarea" class="fam-textarea" name="members_text" rows="${inline ? 5 : 6}" spellcheck="false" autocomplete="off" placeholder="${esc(placeholder)}">${esc(valueText)}</textarea>
    <div id="fam-live-preview" class="fam-live-preview" aria-live="polite">${renderLiveParsePreview(valueText)}</div>
    <p class="fam-input-hint">支持「成员名：主页地址」「成员名:地址」「成员名 地址」等写法（也可只贴主页地址、17 位 SteamID、好友代码或自定义 ID），自定义名称会显示在成员筛选、作品卡片和详情页中。成员的 Steam「游戏详情」隐私需设为公开。</p>
    <div class="fam-form-actions">
      <button type="submit" class="acct-btn-primary" ${famState.busy ? "disabled" : ""}>${famState.busy ? esc(busyText) : "读取并保存家庭组"}</button>
      ${inline ? `<button type="button" class="acct-btn-outline" data-fam-cancel-edit ${famState.busy ? "disabled" : ""}>取消</button>` : ""}
      ${famState.hasMembers ? `<button type="button" class="fam-danger-btn" data-fam-confirm="clear" ${famState.busy ? "disabled" : ""}>清空本地记录</button>` : ""}
    </div>
  </form>`;

  if (inline) {
    return `<section class="fam-edit-panel" id="fam-edit-panel"${familyEditOpen ? "" : " hidden"} aria-label="编辑家庭组成员">
      <p class="fam-edit-lead">由于 Steam 限制了直接获取家庭组信息的渠道，所以需要您手动输入家庭组成员，一行一个。后续也需要手动更新。相关信息仅存储于本地。</p>
      ${formHtml}
    </section>`;
  }

  const errHtml = famState.error ? `<p class="acct-alert" role="alert">${esc(famState.error)}</p>` : "";
  const noteHtml = famState.notice ? `<p class="fam-notice" role="status">${esc(famState.notice)}</p>` : "";
  return `<section class="fam-unjoined" aria-label="录入家庭组信息">
    <p class="eyebrow">家庭组共享库</p>
    <h2>录入家庭组信息</h2>
    <p class="fam-lead">由于 Steam 限制了直接获取家庭组信息的渠道，所以需要您手动输入家庭组成员，一行一个。后续也需要手动更新。相关信息仅存储于本地。</p>
    ${errHtml}${noteHtml}${renderFamilyParseWarnings(famState)}
    ${formHtml}
  </section>`;
}

async function familyView(ctx) {
  bindFamilyPanelEvents();
  const famState = loadFamilyGroup();

  // Show direct onboarding entry card when no member has been synced successfully yet
  if (!famState.hasMembers || famState.okMemberCount === 0) {
    return renderFamilyEntryForm(famState, { inline: false });
  }

  const familyMap = buildFamilyCatalogIndex(mainWorks);
  const allFamilyWorks = [];
  for (const w of mainWorks) {
    if (familyMap.has(w.id)) allFamilyWorks.push(w);
  }

  const famView = ctx.p.get("fam_view") || "";
  const famMember = ctx.p.get("fam_member") || "";

  let cntAll = 0, cntBorrowable = 0, cntMulti = 0, cntSteam = 0, cntSwitch = 0, cntGog = 0;
  const memberWorkCounts = new Map();
  for (const w of allFamilyWorks) {
    const info = familyMap.get(w.id);
    if (!info) continue;
    cntAll += 1;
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
    if (famView === "borrowable") return !w.ownVers.length && info.otherShareableCopies >= 1;
    if (famView === "multi") return info.shareableCopies >= 2;
    if (famView === "steam_family") return info.shareModes.includes("steam_family");
    if (famView === "switch_virtual_card") return info.shareModes.includes("switch_virtual_card") || info.shareModes.includes("switch_cartridge");
    if (famView === "gog_drm_free") return info.shareModes.includes("gog_drm_free");
    return true;
  });

  const activeMembers = famState.members;
  const allMemHref = change(ctx, { mode: "family", fam_member: null, page: null });
  const memberStrip = `<div class="fam-members-strip" role="group" aria-label="按成员筛选">
    <a class="fam-member-pill${!famMember ? " is-active" : ""}" href="${esc(allMemHref)}"${!famMember ? ' aria-current="true"' : ""}>全部成员 <b>${activeMembers.length}</b></a>
    ${activeMembers.map(m => {
      if (m.status !== "ok") {
        const shortErr = m.errorCode === "private_or_empty" ? "未公开" : "读取失败";
        return `<span class="fam-member-pill is-error" title="${esc(m.error || "暂时无法读取")}">
          <span class="fam-av fam-av-mono" aria-hidden="true">${esc(String(m.label || "友").slice(0, 1))}</span>
          <span>${esc(m.label)}</span>
          <em class="fam-err-tag">${esc(shortErr)}</em>
        </span>`;
      }
      const active = famMember === m.id;
      const href = change(ctx, { mode: "family", fam_member: active ? null : m.id, page: null });
      const cnt = memberWorkCounts.get(m.id) ?? m.gameCount ?? 0;
      const subTip = m.steamId ? `${m.label} · SteamID ${m.steamId}` : m.label;
      return `<a class="fam-member-pill${active ? " is-active" : ""}" href="${esc(href)}" title="${esc(subTip)}"${active ? ' aria-current="true"' : ""}>
        <span class="fam-av fam-av-mono" aria-hidden="true">${esc(String(m.label || "友").slice(0, 1))}</span>
        <span>${esc(m.label)}</span>${m.isMe ? `<em class="fam-me-tag">我</em>` : ""}<b>${fmtNum(cnt)}</b>
      </a>`;
    }).join("")}
  </div>`;

  const quickDefs = [
    ["", `全部共享库 (${fmtNum(cntAll)})`],
    ["borrowable", `我没有 · 可借玩 (${fmtNum(cntBorrowable)})`],
    ["multi", `≥2 份可同玩 (${fmtNum(cntMulti)})`],
    ["steam_family", `Steam 家庭共享 (${fmtNum(cntSteam)})`],
    ...(cntSwitch > 0 ? [["switch_virtual_card", `Switch 虚拟卡 (${fmtNum(cntSwitch)})`]] : []),
    ...(cntGog > 0 ? [["gog_drm_free", `GOG 无 DRM (${fmtNum(cntGog)})`]] : []),
  ];
  const quickChips = `<div class="fam-filter-chips" role="group" aria-label="共享库快捷筛选">${quickDefs.map(([k, lbl]) => {
    const active = famView === k;
    const href = change(ctx, { mode: "family", fam_view: k || null, page: null });
    return `<a class="playlist-chip${active ? " is-active" : ""}" href="${esc(href)}"${active ? ' aria-current="true"' : ""}>${esc(lbl)}</a>`;
  }).join("")}</div>`;

  const errHtml = famState.error ? `<p class="acct-alert" role="alert">${esc(famState.error)}</p>` : "";
  const noteHtml = famState.notice ? `<p class="fam-notice" role="status">${esc(famState.notice)}</p>` : "";
  const busyText = famState.progressTotal > 0
    ? `刷新中 (${famState.progressDone}/${famState.progressTotal})…`
    : "正在刷新…";

  const topCard = `<section class="fam-header-card" aria-label="家庭组共享库概览">
    <div class="fam-head-row">
      <div class="fam-head-title">
        <h2>家庭组共享库</h2>
        <span class="fam-head-stats">${activeMembers.length} 位成员 · 共收录 ${fmtNum(cntAll)} 部作品 · 可借玩 ${fmtNum(cntBorrowable)} 部 · ≥2 份可同玩 ${fmtNum(cntMulti)} 部</span>
        <span class="fam-local-subnote">成员变动需手动更新，相关信息仅存储于本地。</span>
      </div>
      <div class="fam-head-actions">
        <button type="button" class="sync-btn" data-fam-action="refresh" ${famState.busy ? "disabled" : ""}>${icon("sync")}<span>${famState.busy ? esc(busyText) : "刷新全组"}</span></button>
        <button type="button" class="sync-btn" data-fam-toggle-edit aria-expanded="${familyEditOpen}">${familyEditOpen ? "收起编辑" : "编辑成员"}</button>
      </div>
    </div>
    ${errHtml}${noteHtml}${renderFamilyParseWarnings(famState)}
    ${memberStrip}
    ${renderFamilyEntryForm(famState, { inline: true })}
  </section>`;

  if (!allFamilyWorks.length) {
    return topCard + quickChips + `<p class="notice">暂未匹配到目录中的可共享作品，可点击上方「编辑成员」或「刷新全组」更新列表。</p>`;
  }
  if (!filteredPool.length) {
    return topCard + quickChips + `<p class="notice">当前筛选条件下暂无共享作品。</p>`;
  }
  return topCard + quickChips + await workList(ctx, filteredPool, { layout: "list", sort: "prestige", familyMap });
}

export async function render(ctx) {
  const st = defaultSession.getSessionState();
  if (ctx.publicHandle && (st.mode !== "viewing_public_profile" || st.publicProfile?.handle !== ctx.publicHandle)) {
    return `<p class="notice">${esc(st.error || "未找到该公开收藏主页，或对方尚未开启公开分享。")}</p>`;
  }
  if (isGuest()) {
    if (ctx.p.get("mode") === "family") {
      const header = `<div class="heading"><h1>家庭组共享库</h1>${searchInput(ctx.p, "搜索共享库")}</div>`;
      return header + await familyView(ctx);
    }
    return renderCollectionGuestView(CATALOG?.stats);
  }

  const ownerMode = isOwner();
  const canEdit = canMutateCollection();
  const allowFamily = st.mode === "authenticated" || st.mode === "preview_steam";
  const owned = mainWorks.filter(w => w.ownVers.length);
  const rawMode = ctx.p.get("mode") || "works";
  const mode = ["works", "playlist", "low", ...(allowFamily ? ["family"] : []), ...(ownerMode ? ["offers"] : [])].includes(rawMode) ? rawMode : "works";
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
    ...(m !== "family" ? { fam_view: null, fam_member: null } : {}),
  });
  const tabDefs = [
    ["works", "按作品", tabHref("works")],
    ...(ownerMode ? [["offers", "按入库记录", tabHref("offers")]] : []),
    ...(allowFamily ? [["family", "家庭组", tabHref("family")]] : []),
    ["playlist", `游玩清单 (${fmtNum(playCount)})`, tabHref("playlist")],
    ["low", "未拥有史低", tabHref("low")],
  ];
  const offerStat = ownerMode && offers.length ? ` <i></i><strong>${fmtNum(offers.length)}</strong> 条入库记录` : "";
  const header = `<div class="heading"><h1>${esc(titleText)}</h1>${searchInput(ctx.p, "搜索收藏")}</div>
    <div class="stats"><strong>${fmtNum(owned.length)}</strong> 部已拥有作品${offerStat}
    <span class="stats-end"><small>更新于 ${esc(stamp)}</small>${toolsBtns}</span></div>
    ${storeGrid}
    ${tabs(tabDefs, mode, "group")}`;

  if (mode === "family" && allowFamily) return header + await familyView(ctx);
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
