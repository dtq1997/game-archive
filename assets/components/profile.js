import { esc, validCompanyName, external } from "../core/format.js";
import { entityMediaCandidates, coverUrl, monogramText } from "../core/cdn.js";
import { to } from "../core/router.js";
import { icon } from "./ui.js";

const LINK_VIEWS = ["work", "series", "company", "person"];

export function renderRichInline(text, links = null) {
  const str = String(text || "");
  if (!str) return "";
  if (!Array.isArray(links) || !links.length) return esc(str);
  const parts = [];
  let pos = 0;
  for (const span of links) {
    if (!Array.isArray(span) || span.length < 4) continue;
    const [s, e, tc, tid] = span;
    const view = LINK_VIEWS[tc];
    if (!view || !tid || s < pos || e <= s || e > str.length) continue;
    if (s > pos) parts.push(esc(str.slice(pos, s)));
    parts.push(`<a class="entity-link" href="${esc(to(view, tid))}">${esc(str.slice(s, e))}</a>`);
    pos = e;
  }
  if (pos < str.length) parts.push(esc(str.slice(pos)));
  return parts.join("");
}

export function renderRichProse(text, links = null) {
  const str = String(text || "");
  if (!str.trim()) return "";
  const validLinks = Array.isArray(links) ? links.filter(sp => Array.isArray(sp) && sp.length >= 4) : [];
  const paras = [];
  const re = /[^\n]+/g;
  let m;
  while ((m = re.exec(str)) !== null) {
    const rawStart = m.index;
    const raw = m[0];
    const leadTrim = raw.length - raw.trimStart().length;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const pStart = rawStart + leadTrim;
    const pEnd = pStart + trimmed.length;
    const localLinks = [];
    for (const [s, e, tc, tid] of validLinks) {
      if (s >= pStart && e <= pEnd) localLinks.push([s - pStart, e - pStart, tc, tid]);
    }
    paras.push(`<p>${renderRichInline(trimmed, localLinks)}</p>`);
  }
  return paras.join("");
}

export function entityMediaSlot(code, kind = "l", label = "") {
  const cands = entityMediaCandidates(code);
  if (!cands.length) return "";
  const cls = kind === "p" ? "is-portrait" : "is-logo";
  const fb = cands.length > 1 ? ` data-fb="${esc(cands.slice(1).join("|"))}"` : "";
  return `<div class="profile-media ${cls}"><img src="${esc(cands[0])}" alt="${esc(label)}" loading="eager" decoding="async" referrerpolicy="no-referrer"${fb}></div>`;
}

export function seriesCoverCollage(covs = [], label = "") {
  const list = Array.isArray(covs) ? covs.slice(0, 4) : [];
  if (!list.length) return "";
  const thumbs = [0, 1, 2, 3].map(i => {
    const u = list[i] ? coverUrl(list[i], "card") : "";
    if (u && /^https:\/\//.test(u)) {
      return `<span class="series-thumb"><img src="${esc(u)}" alt="" loading="eager" decoding="async" referrerpolicy="no-referrer"></span>`;
    }
    return `<span class="series-thumb">${i === 0 ? esc(monogramText(label)) : ""}</span>`;
  }).join("");
  return `<div class="profile-media is-collage" aria-hidden="true"><span class="series-covers">${thumbs}</span></div>`;
}

document.addEventListener("error", e => {
  const img = e.target;
  if (img?.matches?.(".hero-backdrop img, .profile-backdrop img")) {
    img.closest(".hero-backdrop, .profile-backdrop")?.remove();
    return;
  }
  if (!img?.matches?.(".profile-media img")) return;
  const fb = (img.dataset.fb || "").split("|").filter(Boolean);
  if (fb.length) {
    const next = fb.shift();
    img.dataset.fb = fb.join("|");
    img.src = next;
    return;
  }
  const box = img.closest(".profile-media");
  if (box && !box.classList.contains("is-collage")) box.remove();
  else img.remove();
}, true);

export function profile(name, alt, facts, relations = "", mediaHtml = "", options = {}) {
  const { eyebrow = "", cls = "", backdropUrl = "" } = options;
  const hasBackdrop = Boolean(backdropUrl && /^https:\/\//.test(backdropUrl));
  const bgHtml = hasBackdrop
    ? `<div class="profile-backdrop" aria-hidden="true"><img src="${esc(backdropUrl)}" alt="" loading="eager" decoding="async" referrerpolicy="no-referrer"></div>`
    : "";
  const classes = ["profile", cls, mediaHtml ? "has-media" : "is-text-only", hasBackdrop ? "has-backdrop" : ""].filter(Boolean).join(" ");
  return `<header class="${classes}">${bgHtml}<div class="profile-lead">${mediaHtml}<div class="profile-title">${eyebrow ? `<p class="eyebrow">${esc(eyebrow)}</p>` : ""}<h1>${esc(name)}</h1>${alt ? `<p class="original">${esc(alt)}</p>` : ""}</div></div>
    <div class="facts">${facts.filter(Boolean).map(s => `<span>${s}</span>`).join("")}</div></header>${relations}`;
}
export function entityBio(text, links = null) {
  const body = renderRichProse(text, links);
  return body ? `<div class="prose entity-bio">${body}</div>` : "";
}
export function connections(title, rows, view = "company", showCount = true, marker = "") {
  const links = (rows || []).filter(([id, n]) => id && (view !== "company" || validCompanyName(n)))
    .map(([id, name, n]) => `<a href="${esc(to(view, id))}">${esc(name)}${showCount && Number.isInteger(n) ? ` <small>${n}</small>` : ""}</a>`);
  const heading = marker ? `<span class="conn-mark" aria-hidden="true">${esc(marker)}</span>${title}` : title;
  return links.length ? `<div class="connections"><b>${heading}</b><div>${links.join("")}</div></div>` : "";
}
export function coreScore(r) {
  const ratio = r[14]/(r[7]||1);
  return (r[13]?40+Math.min(r[13],25)*12:0)+Math.min(r[14],50)*8+Math.min(r[10],60)*6+Math.min(r[8],40)*(ratio>=.4?4:1)+(r[11]?15:0)-(r[15]&&ratio<.25?250:0);
}

export function directoryEntry(url,title,sub,meta,description="",total="") {
  return `<a class="entry" href="${esc(url)}"><div><strong>${esc(title)}</strong>
    ${sub?`<small>${esc(sub)}</small>`:""}</div><div>${esc(meta)}${total?` <small class="global-count">${esc(total)}</small>`:""}${description?`<small>${esc(description)}</small>`:""}</div>${icon("arrow")}</a>`;
}

const databases = {official_site:"官方网站",wikipedia:"Wikipedia",steam_app:"Steam",wikidata:"Wikidata",igdb:"IGDB",mobygames:"MobyGames",vndb:"VNDB",bangumi:"Bangumi",pcgamingwiki:"PCGamingWiki",
  hltb:"HowLongToBeat",vgmdb:"VGMdb",game_wiki:"专题百科",dice:"D.I.C.E. 奖项档案",thinky:"Thinky Games","strong-hof":"斯特朗游戏名人堂",
  steamdb:"SteamDB",opencritic:"OpenCritic",metacritic:"Metacritic",wikipedia_en:"Wikipedia",wikipedia_ja:"日文 Wikipedia",
  mobygames_person:"MobyGames",imdb_name:"IMDb",musicbrainz_artist:"MusicBrainz",vgmdb_artist:"VGMdb",vndb_staff:"VNDB",madb:"MADB"};
export function references(rows=[],extra=[],separator=" ") {
  const out = new Map();
  for (const [type,id,url] of [...rows,...extra]) {
    const label = databases[type] || type;
    const link = external(url,label);
    if (link && !out.has(label) && !["steam","eshop","gog","epic","psn","xbox","xbox_bigid","psn_concept","psn_product","itch"].includes(type)) out.set(label,link);
  }
  return [...out.values()].join(separator);
}
