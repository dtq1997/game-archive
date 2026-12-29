import { CATALOG, MULTISTORE_PRICES } from "../core/data.js";
import { activeRegion, REGION_META, AMERICAS_SWITCH_CC, PAL_SWITCH_MKTS, switchNsuidForMarket } from "../core/regions.js";
import { esc, fmtRegPrice, line } from "../core/format.js";

const STATUS_LABELS = {
  locked: "锁区",
  delisted: "已下架",
  upcoming: "即将发行",
  retail_only: "仅实体版",
  unindexed: "未收录",
};

function safeHttp(url) {
  return /^https?:\/\//i.test(String(url || "")) ? String(url) : "";
}

export function switchShopUrl(reg, id) {
  const s = String(id || "");
  if (!/^700\d{11}$/.test(s)) return "";
  if (reg === "jp") return `https://store-jp.nintendo.com/item/software/D${s}`;
  if (reg === "kr") return `https://store.nintendo.co.kr/${s}`;
  if (AMERICAS_SWITCH_CC[reg]) return `https://www.nintendo.com/us/pos-redirect/${s}/?c=${AMERICAS_SWITCH_CC[reg]}&l=en`;
  const { cc, lang } = PAL_SWITCH_MKTS[reg] || (reg === "tw" ? { cc: "TW", lang: "zh" } : { cc: "HK", lang: "zh" });
  const kind = s.startsWith("7005") ? "aocs" : s.startsWith("7007") ? "bundles" : "titles";
  return `https://ec.nintendo.com/${cc}/${lang}/${kind}/${s}`;
}

export function storeOfferUrl(store, extId, info = null, opts = {}) {
  const k = String(extId ?? info?.offerId ?? info?.steamId ?? "").trim();
  const fallback = safeHttp(opts.fallbackUrl);
  const reg = opts.reg || info?.priceReg || info?.reg || activeRegion;
  if (store === "steam") {
    if (k.startsWith("b:")) {
      const bid = k.slice(2);
      if (/^\d+$/.test(bid)) return `https://store.steampowered.com/bundle/${bid}/${opts.ccParam ? `?cc=${encodeURIComponent(opts.ccParam)}` : ""}`;
    } else if (/^\d+$/.test(k)) {
      return `https://store.steampowered.com/app/${k}/${opts.ccParam ? `?cc=${encodeURIComponent(opts.ccParam)}` : ""}`;
    }
    return fallback;
  }
  if (store === "nintendo_eshop") {
    const row = MULTISTORE_PRICES?.switch?.[k];
    const ns = opts.nsuids || {};
    const group = AMERICAS_SWITCH_CC[reg] ? "us" : PAL_SWITCH_MKTS[reg] ? "eu" : reg === "tw" ? "hk" : reg;
    const directId = ns[reg] || ns[group] || switchNsuidForMarket(row, reg) || (/^700\d{11}$/.test(k) ? k : "");
    const directUrl = switchShopUrl(reg, directId);
    if (directUrl) return directUrl;
    const isHexTid = /^[0-9a-f]{16}$/i.test(k);
    if (isHexTid) {
      const cc = reg === "jp" ? "JP"
        : reg === "tw" ? "TW"
        : reg === "kr" ? "KR"
        : AMERICAS_SWITCH_CC[reg] ? AMERICAS_SWITCH_CC[reg]
        : PAL_SWITCH_MKTS[reg] ? PAL_SWITCH_MKTS[reg].cc
        : "HK";
      return `https://ec.nintendo.com/apps/${k.toLowerCase()}/${cc}`;
    }
    for (const fbReg of ["hk", "jp", "us", "eu", "kr"]) {
      const id = ns[fbReg] || switchNsuidForMarket(row, fbReg);
      const u = switchShopUrl(fbReg, id);
      if (u) return u;
    }
    return fallback;
  }
  if (store === "gog") {
    if (fallback) return fallback;
    const q = String(opts.searchTitle || "").trim();
    return q ? `https://www.gog.com/en/games?query=${encodeURIComponent(q)}` : "https://www.gog.com/";
  }
  return fallback;
}

export function fmtSaleEnd(endTs) {
  const n = Number(endTs || 0);
  if (!n || n <= Date.now() / 1000) return "";
  const d = new Date(n * 1000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function priceAmountParts(p, { statusFallback = false } = {}) {
  if (!p) return null;
  if (p.finalVal != null) {
    const curReg = p.priceReg || p.reg;
    const finalStr = p.fmtOverride || fmtRegPrice(curReg, p.finalVal);
    const origStr = p.discPct > 0 && p.origVal > p.finalVal ? fmtRegPrice(curReg, p.origVal, false) : "";
    return {
      priced: true,
      isFree: p.finalVal === 0,
      isSale: p.discPct > 0,
      discPct: p.discPct || 0,
      finalStr,
      origStr,
      curReg,
    };
  }
  if (!statusFallback) return null;
  const label = STATUS_LABELS[p.status] || (p.priceKind === "noprice" ? "未标价" : "");
  return label ? { priced: false, label, status: p.status } : null;
}

export function renderPrice(p, opts = {}) {
  const parts = priceAmountParts(p, { statusFallback: Boolean(opts.statusFallback) });
  if (!parts) return "";
  const storeKey = opts.store || p.store || "";
  const storeName = CATALOG?.stores?.[storeKey] || storeKey;
  const url = safeHttp(opts.url) || storeOfferUrl(storeKey, opts.extId ?? p.offerId ?? p.steamId, p, {
    fallbackUrl: opts.fallbackUrl,
    nsuids: opts.nsuids,
    searchTitle: opts.searchTitle,
    reg: opts.reg,
    ccParam: opts.ccParam,
  });

  const storePieces = [];
  if (opts.showStore && storeName) storePieces.push(storeName);
  if (p.isRefMarket && p.mktNote) storePieces.push(p.mktNote);
  const storeBadge = storePieces.length ? `<span class="price-store">${esc(storePieces.join(" · "))}</span>` : "";

  const regName = REGION_META[p.priceReg || p.reg]?.name || "";
  const endStr = parts.priced && parts.isSale ? fmtSaleEnd(p.endTs) : "";
  const tip = parts.priced
    ? line(
        [storeName, regName].filter(Boolean).join(" "),
        parts.isSale ? `−${parts.discPct}%` : "",
        parts.origStr ? `原价 ${parts.origStr}` : "",
        parts.isFree ? "免费" : `现价 ${parts.finalStr}`,
        endStr ? `优惠至 ${endStr}` : "",
        opts.histLow ? "持平历史最低价" : "",
      )
    : line([storeName, regName].filter(Boolean).join(" "), parts.label);

  const inner = parts.priced
    ? `${storeBadge}${parts.isSale ? `<span class="price-disc">−${parts.discPct}%</span>` : ""}${opts.showOrig && parts.origStr ? `<del class="price-orig">${esc(parts.origStr)}</del>` : ""}<span class="price-amt${parts.isFree ? " is-free" : ""}">${esc(parts.finalStr)}</span>${opts.histLow ? `<span class="badge-low">史低</span>` : ""}${opts.suffixHtml || ""}`
    : `${storeBadge}<span class="price-status">${esc(parts.label)}</span>${opts.suffixHtml || ""}`;

  const cls = [
    opts.className ?? "price",
    url ? "price-link" : "",
    parts.priced ? (parts.isSale ? "is-sale" : parts.isFree ? "is-free" : "is-regular") : "is-status",
    opts.hero ? "is-hero" : "",
    opts.compact ? "is-compact" : "",
  ].filter(Boolean).join(" ");

  if (url) {
    return `<a class="${cls}" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(tip)}">${inner}<span class="price-ext" aria-hidden="true">↗</span></a>`;
  }
  return `<span class="${cls}" title="${esc(tip)}">${inner}</span>`;
}

export function renderNsoPill(w) {
  if (!w?.nso?.length) return "";
  const [svcCode, consoleLbl, scopeCode, nsoUrl] = w.nso[0];
  const tier = svcCode === 3 ? "Switch 2 NSO" : svcCode === 2 ? "NSO 扩充包" : "NSO";
  const label = [tier, consoleLbl].filter(Boolean).join(" · ") + (w.nso.length > 1 ? ` +${w.nso.length - 1}` : "");
  const scope = scopeCode === 1 ? "欧美" : scopeCode === 2 ? "日本" : "";
  const tip = line("Nintendo Switch Online", consoleLbl, scope);
  const href = safeHttp(nsoUrl);
  return href
    ? `<a class="badge-nso" href="${esc(href)}" target="_blank" rel="noopener noreferrer" title="${esc(tip)}">${esc(label)} <span class="price-ext" aria-hidden="true">↗</span></a>`
    : `<span class="badge-nso" title="${esc(tip)}">${esc(label)}</span>`;
}
