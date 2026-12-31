/**
 * Quiet Visitor Feedback Modal & Owner-Only Feedback Inbox for Ludex.
 *
 * Design invariants:
 *   - Zero floating FAB buttons anywhere. Entry points are subtle footer link
 *     and detail-page bottom line.
 *   - Zero Worker requests for guests until form submit (`POST /v1/feedback`).
 *   - Invisible offscreen honeypot field (`website`) protects against bots.
 *   - Owner inbox (`GET/PATCH /v1/owner/feedback*`) strictly gated on `isOwner()`.
 */

import { defaultSession, isOwner, onSessionChange } from "../core/session.js";
import { esc, fmtNum } from "../core/format.js";

const FEEDBACK_CATEGORIES = [
  ["suggestion", "体验建议"],
  ["correction", "资料纠错"],
  ["feature", "功能想法"],
  ["bug", "页面异常"],
];
const CATEGORY_LABEL = Object.fromEntries([...FEEDBACK_CATEGORIES, ["other", "其他"]]);
const STATUS_LABEL = { new: "未读", read: "已读", resolved: "已处理" };
const DETAIL_VIEWS = new Set(["work", "release", "company", "person", "series", "tag"]);
const SAFE_HASH_RE = /^#[a-zA-Z0-9_/?=&:%.,+-]{1,240}$/;

let unreadCount = 0;
let inboxState = {
  filterStatus: "all",
  loading: false,
  error: "",
  items: [],
  counts: { new: 0, read: 0, resolved: 0, total: 0 },
};
let boundCallbacks = {};

export function getUnreadFeedbackCount() {
  return isOwner() ? unreadCount : 0;
}

export function renderDetailFeedbackStrip(ctx) {
  if (!ctx || !DETAIL_VIEWS.has(ctx.view)) return "";
  return `<div class="detail-feedback-strip"><span>发现资料有误或有建议？</span><button type="button" class="detail-feedback-btn" data-feedback-open="detail">点击反馈</button></div>`;
}

function updateMenuUnreadBadge() {
  if (typeof document === "undefined") return;
  const btn = document.querySelector('#acct-menu [data-feedback-open="inbox"]');
  if (!btn) return;
  let badge = btn.querySelector(".fb-unread-badge");
  if (isOwner() && unreadCount > 0) {
    if (!badge) {
      badge = document.createElement("b");
      badge.className = "fb-unread-badge";
      btn.append(" ", badge);
    }
    badge.textContent = fmtNum(unreadCount);
  } else if (badge) {
    badge.remove();
  }
}

async function feedbackFetch(endpoint, { method = "GET", body = null, authMode = "none" } = {}) {
  const apiBase = defaultSession.getApiBase();
  const fetchImpl = defaultSession.getFetchImpl();
  const timeoutMs = defaultSession.getTimeoutMs();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const headers = { Accept: "application/json" };
  if (body !== null) headers["Content-Type"] = "application/json";
  const token = defaultSession.getAuthToken();
  if (authMode === "required" && !token) throw new Error("需要管理员登录后访问.");
  if ((authMode === "required" || authMode === "optional") && token) {
    headers.Authorization = `Bearer ${token}`;
  }
  try {
    const res = await fetchImpl(`${apiBase}${endpoint}`, {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined,
      credentials: "omit",
      signal: controller.signal,
    });
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    if (!res.ok || data?.ok === false) {
      if (res.status === 429) {
        const retry = Number(data?.retry_after_sec || res.headers?.get?.("retry-after") || 0) || 0;
        throw new Error(retry > 0 ? `提交过于频繁, 请在 ${Math.ceil(retry / 60)} 分钟后再试.` : "提交过于频繁, 请稍后再试.");
      }
      if (data?.error === "invalid_message") throw new Error("反馈内容长度须在 5 至 1500 字之间.");
      if (data?.error === "invalid_contact") throw new Error("联系方式不能超过 120 字.");
      throw new Error(data?.message || "提交失败, 请稍后重试.");
    }
    return data || { ok: true };
  } catch (err) {
    if (controller.signal.aborted || err?.name === "AbortError") throw new Error("连接超时, 请稍后重试.");
    if (err instanceof TypeError) throw new Error("网络连接失败, 请检查网络后重试.");
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function refreshFeedbackUnreadBadge() {
  if (!isOwner()) {
    unreadCount = 0;
    updateMenuUnreadBadge();
    return 0;
  }
  try {
    const data = await feedbackFetch("/v1/owner/feedback?status=new&limit=1", { authMode: "required" });
    unreadCount = Number(data?.new_count ?? data?.counts?.new ?? 0) || 0;
    updateMenuUnreadBadge();
  } catch {
    // Non-fatal silent failure for background badge refresh
  }
  return unreadCount;
}

function closeFeedbackDialogs() {
  if (typeof document === "undefined") return;
  for (const id of ["feedback-dialog", "feedback-inbox-dialog"]) {
    const dlg = document.getElementById(id);
    if (!dlg) continue;
    if (dlg.open && typeof dlg.close === "function") dlg.close();
    dlg.remove();
  }
}

function mountDialog(id, html) {
  if (typeof document === "undefined") return null;
  document.getElementById(id)?.remove();
  const host = document.createElement("div");
  host.innerHTML = html;
  const dlg = host.firstElementChild;
  document.body.append(dlg);
  if (typeof dlg.showModal === "function") dlg.showModal();
  else dlg.setAttribute("open", "");
  return dlg;
}

export function openFeedbackModal({ source = "footer", defaultCategory = "" } = {}) {
  const curView = typeof document !== "undefined" ? (document.querySelector("#main")?.dataset?.view || "") : "";
  const cat = defaultCategory || (source === "detail" || (source === "topbar" && DETAIL_VIEWS.has(curView)) ? "correction" : "suggestion");
  const pageHash = typeof location !== "undefined" ? (location.hash || "#works") : "#works";
  const pageTitle = typeof document !== "undefined" ? (document.title || "游典 · Ludex") : "游典 · Ludex";
  const viewport = typeof window !== "undefined" ? `${window.innerWidth}x${window.innerHeight}` : "";

  const catButtons = FEEDBACK_CATEGORIES.map(([key, label]) =>
    `<button type="button" class="fb-cat-pill${key === cat ? " is-active" : ""}" data-fb-cat="${esc(key)}" aria-pressed="${key === cat}">${esc(label)}</button>`
  ).join("");

  const html = `<dialog id="feedback-dialog" class="acct-dialog fb-dialog" aria-labelledby="fb-dialog-title">
    <div class="acct-dialog-head">
      <h2 id="fb-dialog-title">意见反馈</h2>
      <button type="button" class="acct-close-btn" data-fb-close aria-label="关闭窗口">✕</button>
    </div>
    <div class="acct-dialog-body" id="fb-dialog-body">
      <p class="fb-context">当前页面：<strong>${esc(pageTitle)}</strong> <code>${esc(pageHash)}</code></p>
      <p class="acct-alert" id="fb-error" role="alert" hidden></p>
      <form class="fb-form" id="fb-submit-form" novalidate>
        <input type="hidden" name="category" value="${esc(cat)}">
        <input type="hidden" name="page_hash" value="${esc(pageHash)}">
        <input type="hidden" name="page_title" value="${esc(pageTitle)}">
        <input type="hidden" name="viewport" value="${esc(viewport)}">
        <div class="fb-hp" aria-hidden="true">
          <label>Website<input type="text" name="website" tabindex="-1" autocomplete="off" value=""></label>
        </div>
        <div class="fb-field">
          <span class="fb-label">反馈类别</span>
          <div class="fb-cats" role="group" aria-label="反馈类别">${catButtons}</div>
        </div>
        <label class="fb-field">
          <span class="fb-label">详细说明 <small id="fb-char-count">0 / 1500</small></span>
          <textarea name="message" id="fb-message" rows="5" maxlength="1500" placeholder="请描述遇到的问题、需要更正的条目信息或改进建议 (5 至 1500 字)…" required></textarea>
        </label>
        <label class="fb-field">
          <span class="fb-label">联系方式 (选填)</span>
          <input type="text" name="contact" maxlength="120" placeholder="邮箱、Steam ID 或其他便于回复的方式">
        </label>
        <div class="fb-foot">
          <button type="button" class="acct-btn-subtle" data-fb-close>取消</button>
          <button type="submit" class="acct-btn-primary" id="fb-submit-btn">提交反馈</button>
        </div>
      </form>
    </div>
  </dialog>`;
  const dlg = mountDialog("feedback-dialog", html);
  dlg?.querySelector("#fb-message")?.focus();
  return dlg;
}

function fmtLocalTime(isoStr) {
  if (!isoStr) return "";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return String(isoStr).slice(0, 16);
  const pad = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function renderInboxContent() {
  const { filterStatus, loading, error, items, counts } = inboxState;
  const tabDefs = [
    ["all", `全部 (${fmtNum(counts.total || 0)})`],
    ["new", `未读 (${fmtNum(counts.new || 0)})`],
    ["read", `已读 (${fmtNum(counts.read || 0)})`],
    ["resolved", `已处理 (${fmtNum(counts.resolved || 0)})`],
  ];
  const tabsHtml = tabDefs.map(([k, lbl]) =>
    `<button type="button" class="fb-inbox-tab${filterStatus === k ? " is-active" : ""}" data-fb-filter="${esc(k)}" aria-pressed="${filterStatus === k}">${esc(lbl)}</button>`
  ).join("");

  let bodyHtml = "";
  if (error) {
    bodyHtml = `<p class="acct-alert" role="alert">${esc(error)}</p>`;
  } else if (loading) {
    bodyHtml = `<p class="muted">正在读取读者反馈…</p>`;
  } else if (!items.length) {
    bodyHtml = `<p class="muted">暂无符合条件的读者反馈.</p>`;
  } else {
    bodyHtml = `<div class="fb-inbox-list">${items.map(it => {
      const safeHash = SAFE_HASH_RE.test(it.page_hash || "") ? it.page_hash : "";
      const author = it.user_display_name || "访客";
      const catLbl = CATEGORY_LABEL[it.category] || it.category;
      const stLbl = STATUS_LABEL[it.status] || it.status;
      const actions = [
        it.status === "new" ? `<button type="button" class="fb-act-btn" data-fb-set-status="${esc(it.id)}" data-status="read">标为已读</button>` : "",
        it.status !== "resolved" ? `<button type="button" class="fb-act-btn is-primary" data-fb-set-status="${esc(it.id)}" data-status="resolved">标为已处理</button>` : "",
        it.status !== "new" ? `<button type="button" class="fb-act-btn" data-fb-set-status="${esc(it.id)}" data-status="new">重新标为未读</button>` : "",
        safeHash ? `<button type="button" class="fb-act-btn" data-fb-jump="${esc(safeHash)}">打开对应页面</button>` : "",
      ].filter(Boolean).join("");
      return `<article class="fb-card is-${esc(it.status)}" data-fb-id="${esc(it.id)}">
        <div class="fb-card-head">
          <span class="fb-tag is-cat">${esc(catLbl)}</span>
          <span class="fb-tag is-st-${esc(it.status)}">${esc(stLbl)}</span>
          <span class="fb-card-who">${esc(author)}</span>
          <time class="fb-card-time">${esc(fmtLocalTime(it.created_at))}</time>
        </div>
        <p class="fb-card-msg">${esc(it.message)}</p>
        <div class="fb-card-meta">
          ${it.page_title ? `<span>页面：${esc(it.page_title)}</span>` : ""}
          ${safeHash ? `<code>${esc(safeHash)}</code>` : ""}
          ${it.contact ? `<span>联系：${esc(it.contact)}</span>` : ""}
          ${it.viewport ? `<span>视口：${esc(it.viewport)}</span>` : ""}
        </div>
        <div class="fb-card-actions">${actions}</div>
      </article>`;
    }).join("")}</div>`;
  }

  return `<div class="fb-inbox-bar">
      <div class="fb-inbox-tabs" role="group" aria-label="状态筛选">${tabsHtml}</div>
      <button type="button" class="acct-btn-subtle fb-refresh-btn" data-fb-inbox-refresh>刷新列表</button>
    </div>
    ${bodyHtml}`;
}

function rerenderInboxBody() {
  const slot = document.getElementById("fb-inbox-body");
  if (slot) slot.innerHTML = renderInboxContent();
}

async function loadOwnerInbox(status = inboxState.filterStatus) {
  if (!isOwner()) return;
  inboxState.filterStatus = status;
  inboxState.loading = true;
  inboxState.error = "";
  rerenderInboxBody();
  try {
    const qs = new URLSearchParams({ status, limit: "50" }).toString();
    const data = await feedbackFetch(`/v1/owner/feedback?${qs}`, { authMode: "required" });
    inboxState.items = Array.isArray(data.items) ? data.items : [];
    inboxState.counts = data.counts || { new: 0, read: 0, resolved: 0, total: 0 };
    unreadCount = Number(data.new_count ?? inboxState.counts.new ?? 0) || 0;
    updateMenuUnreadBadge();
  } catch (err) {
    inboxState.error = err?.message || "反馈列表读取失败, 请稍后重试.";
  } finally {
    inboxState.loading = false;
    rerenderInboxBody();
  }
}

export function openFeedbackInboxModal() {
  if (!isOwner()) return null;
  const html = `<dialog id="feedback-inbox-dialog" class="acct-dialog fb-inbox-dialog" aria-labelledby="fb-inbox-title">
    <div class="acct-dialog-head">
      <h2 id="fb-inbox-title">读者反馈</h2>
      <button type="button" class="acct-close-btn" data-fb-close aria-label="关闭窗口">✕</button>
    </div>
    <div class="acct-dialog-body" id="fb-inbox-body">${renderInboxContent()}</div>
  </dialog>`;
  const dlg = mountDialog("feedback-inbox-dialog", html);
  void loadOwnerInbox(inboxState.filterStatus || "all");
  return dlg;
}

const boundDocs = new WeakSet();

export function bindFeedbackUi(session = defaultSession, callbacks = {}) {
  boundCallbacks = callbacks || {};
  if (typeof document === "undefined" || boundDocs.has(document)) return;
  boundDocs.add(document);

  onSessionChange(st => {
    if (st.mode !== "authenticated" || st.user?.role !== "owner") {
      unreadCount = 0;
      inboxState.items = [];
      updateMenuUnreadBadge();
    }
  });

  document.addEventListener("click", async e => {
    const closeBtn = e.target.closest("[data-fb-close]");
    if (closeBtn) {
      closeFeedbackDialogs();
      return;
    }
    if (e.target.matches?.("dialog.fb-dialog, dialog.fb-inbox-dialog")) {
      const r = e.target.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
        closeFeedbackDialogs();
      }
      return;
    }
    const openTrig = e.target.closest("[data-feedback-open]");
    if (openTrig) {
      const src = openTrig.dataset.feedbackOpen;
      if (src === "inbox") {
        if (isOwner()) openFeedbackInboxModal();
      } else {
        openFeedbackModal({ source: src });
      }
      return;
    }
    const catBtn = e.target.closest("[data-fb-cat]");
    if (catBtn) {
      const form = catBtn.closest("#fb-submit-form");
      if (!form) return;
      const val = catBtn.dataset.fbCat;
      if (form.elements.category) form.elements.category.value = val;
      for (const b of form.querySelectorAll("[data-fb-cat]")) {
        const active = b.dataset.fbCat === val;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-pressed", String(active));
      }
      return;
    }
    const filterBtn = e.target.closest("[data-fb-filter]");
    if (filterBtn) {
      void loadOwnerInbox(filterBtn.dataset.fbFilter || "all");
      return;
    }
    if (e.target.closest("[data-fb-inbox-refresh]")) {
      void loadOwnerInbox(inboxState.filterStatus);
      return;
    }
    const jumpBtn = e.target.closest("[data-fb-jump]");
    if (jumpBtn) {
      const hash = jumpBtn.dataset.fbJump;
      closeFeedbackDialogs();
      if (SAFE_HASH_RE.test(hash)) {
        if (typeof boundCallbacks.onNavigate === "function") boundCallbacks.onNavigate(hash);
        else location.hash = hash;
      }
      return;
    }
    const stBtn = e.target.closest("[data-fb-set-status]");
    if (stBtn && isOwner()) {
      const id = stBtn.dataset.fbSetStatus;
      const nextSt = stBtn.dataset.status;
      stBtn.disabled = true;
      try {
        const data = await feedbackFetch(`/v1/owner/feedback/${encodeURIComponent(id)}`, {
          method: "PATCH",
          body: { status: nextSt },
          authMode: "required",
        });
        if (data.counts) inboxState.counts = data.counts;
        unreadCount = Number(data.new_count ?? inboxState.counts.new ?? 0) || 0;
        updateMenuUnreadBadge();
        if (inboxState.filterStatus === "all") {
          const idx = inboxState.items.findIndex(it => it.id === id);
          if (idx >= 0 && data.item) inboxState.items[idx] = data.item;
        } else {
          inboxState.items = inboxState.items.filter(it => it.id !== id);
        }
        rerenderInboxBody();
      } catch (err) {
        inboxState.error = err?.message || "状态更新失败, 请稍后重试.";
        rerenderInboxBody();
      }
    }
  });

  document.addEventListener("input", e => {
    if (e.target.matches?.("#fb-message")) {
      const cnt = document.getElementById("fb-char-count");
      if (cnt) cnt.textContent = `${e.target.value.trim().length} / 1500`;
    }
  });

  document.addEventListener("submit", async e => {
    const form = e.target.closest("#fb-submit-form");
    if (!form || form.dataset.pending === "1") return;
    e.preventDefault();
    const errEl = document.getElementById("fb-error");
    const submitBtn = document.getElementById("fb-submit-btn");
    const showErr = msg => {
      if (!errEl) return;
      errEl.textContent = msg;
      errEl.hidden = !msg;
    };
    const message = String(form.elements.message?.value || "").trim();
    if (message.length < 5) {
      showErr("请至少填写 5 个字.");
      form.elements.message?.focus();
      return;
    }
    if (message.length > 1500) {
      showErr("反馈内容不能超过 1500 字.");
      return;
    }
    showErr("");
    form.dataset.pending = "1";
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "提交中…";
    }
    try {
      await feedbackFetch("/v1/feedback", {
        method: "POST",
        authMode: session.getSessionState().mode === "authenticated" ? "optional" : "none",
        body: {
          category: form.elements.category?.value || "suggestion",
          message,
          contact: String(form.elements.contact?.value || "").trim(),
          page_hash: form.elements.page_hash?.value || "",
          page_title: form.elements.page_title?.value || "",
          viewport: form.elements.viewport?.value || "",
          website: form.elements.website?.value || "",
        },
      });
      const body = document.getElementById("fb-dialog-body");
      if (body) {
        body.innerHTML = `<div class="fb-success" role="status">
          <p class="fb-success-title">反馈已提交</p>
          <p class="fb-success-desc">感谢协助完善游典资料和体验.</p>
          <button type="button" class="acct-btn-primary" data-fb-close>关闭</button>
        </div>`;
      }
    } catch (err) {
      showErr(err?.message || "提交失败, 请稍后重试.");
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = "提交反馈";
      }
      delete form.dataset.pending;
    }
  });
}
