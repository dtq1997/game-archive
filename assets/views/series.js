import { GAME_SERIES_BY_ID, GAME_SERIES_LIST, resolveWorks } from "../core/data.js";
import { coverUrl, monogramText } from "../core/cdn.js";
import { line, esc, cmpZh, fmtNum, unique } from "../core/format.js";
import { to, path, layoutOf } from "../core/router.js";
import { workCard } from "../components/work_card.js";
import { workResults } from "../core/filter.js";
import { filterBar } from "../components/filter_bar.js";
import { profile, connections, entityBio, entityMediaSlot, seriesCoverCollage } from "../components/profile.js";
import { searchInput, select, page, heading, tokens, missing, back, section } from "../components/ui.js";
import { entityHonors } from "./awards.js";
import { isGuest } from "../core/session.js";

const span = s => [s.yr0, s.yr1 !== s.yr0 && s.yr1].filter(Boolean).join("–");
const priority = s => (s.kind === "ip_umbrella" ? -1000 : 0) + 5 * s.wins + s.noms + s.own * 4 + s.allWorkSet.size;

export function timeline(s, active) {
  const rows = s.works.filter(r => r[3] && !/^work:(proj|ost)-/.test(r[0]));
  const i = rows.findIndex(r => r[0] === active);
  const selected = active ? rows.slice(Math.max(0, i - 3), Math.max(0, i - 3) + 7) : rows;
  return `<div class="timeline">${selected.map(([id, , , name, y]) => `<a href="${to("work", id)}" ${active === id ? 'aria-current="page"' : ""}><time>${esc(y)}</time>${esc(name)}</a>`).join("")}</div>`;
}

async function members(ctx, s, works) {
  const result = await workResults(ctx, works, { sort: "oldest" });
  const layout = layoutOf(ctx);
  const direct = new Map(s.works.map(([id, kind]) => [id, kind]));
  const rows = [[], [], []];
  for (const w of result.items) {
    const kind = direct.get(w.id) ?? 3;
    rows[kind === 0 ? 0 : kind <= 2 ? 1 : 2].push(w);
  }
  const prices = result.hasDeal || /^(price|disc)/.test(result.sort);
  const groups = rows.map((list, i) => list.length ? section(["正传作品", "重制复刻", "衍生作品"][i] + ` <small>${fmtNum(list.length)} 部</small>`,
    `<div class="${esc(layout)}">${list.map(w => workCard(w, result, { prices })).join("")}</div>`) : "");
  return filterBar(ctx, result.items.length, { sort: "oldest", seriesTotal: works.length }) + (groups.join("") || page(ctx, []));
}

function seriesSamples(s) {
  const main = s.works.filter(r => r[1] === 0 && r[3]);
  const pool = main.length ? main : s.works.filter(r => r[3]);
  const owned = isGuest() ? [] : pool.filter(r => r[5]);
  const picks = unique([...owned.slice(0, 2), ...pool.slice(0, 4)].map(r => r[3])).slice(0, 4);
  return picks.length ? "代表作: " + picks.join(" · ") : "";
}

function seriesCard(s, scope) {
  const guest = isGuest();
  const thumbs = [0, 1, 2, 3].map(i => {
    const cov = s.covs?.[i];
    const u = cov ? coverUrl(cov, "card") : "";
    if (u && /^https:\/\//.test(u)) {
      return `<span class="series-thumb"><img src="${esc(u)}" alt="" loading="lazy" referrerpolicy="no-referrer"></span>`;
    }
    return `<span class="series-thumb">${i === 0 ? esc(monogramText(s.disp)) : ""}</span>`;
  }).join("");
  const parObj = s.parent ? GAME_SERIES_BY_ID.get(s.parent) : null;
  const sub = line(s.orig !== s.disp && s.orig, s.ja !== s.disp && s.ja !== s.orig && s.ja, parObj && `隶属《${parObj.disp}》`);
  const spanTxt = span(s);
  const url = path("series", { id: s.id, ...(scope === "owned" ? { own: "owned" } : {}) });
  const desc = (s.sum ? s.sum.split(/\n+/).map(t => t.trim()).filter(Boolean)[0] : "") || seriesSamples(s);
  return `<a class="entry series-card" href="${esc(url)}">
    <span class="series-covers" aria-hidden="true">${thumbs}</span>
    <span class="series-body">
      <span class="series-head"><strong>${esc(s.disp)}</strong>${s.kind === "ip_umbrella" ? `<span class="src-badge">跨媒体系列</span>` : ""}</span>
      ${sub ? `<small class="series-sub">${esc(sub)}</small>` : ""}
      <span class="series-meta">
        <span>共 ${fmtNum(s.allWorkSet.size)} 部</span>
        ${!guest && s.own > 0 ? `<span class="src-owned">已拥有 ${fmtNum(s.own)} 部</span>` : ""}
        ${s.wins > 0 ? `<span class="badge-win" title="获奖 ${s.wins} 次">获奖 ${s.wins} 次</span>` : s.noms > 0 ? `<span class="badge-nom" title="入围 ${s.noms} 次">入围 ${s.noms} 次</span>` : ""}
        ${spanTxt ? `<span>${esc(spanTxt)}</span>` : ""}
      </span>
      ${desc ? `<span class="series-sum">${esc(desc)}</span>` : ""}
    </span>
  </a>`;
}

export async function render(ctx) {
  const { p, id } = ctx;
  if (id) {
    const s = GAME_SERIES_BY_ID.get(id);
    if (!s) return missing("series");
    const works = await resolveWorks([...s.allWorkSet]);
    const rel = ids => (ids || []).map(k => GAME_SERIES_BY_ID.get(k)).filter(Boolean).map(s => [s.id, s.disp]);
    const family = connections("所属系列", rel(s.parent ? [s.parent] : []), "series", true, "↑") + connections("子系列", rel(s.children), "series", true, "↓");
    const media = s.img ? entityMediaSlot(s.img, s.imgk || "l", s.disp) : seriesCoverCollage(s.covs, s.disp);
    const spanStr = span(s);
    const eyebrow = line(s.kind === "ip_umbrella" ? "跨媒体系列" : "游戏系列", spanStr);
    const leadCover = s.covs?.[0] ? coverUrl(s.covs[0], "card") : "";
    const guest = isGuest();
    const ownResolved = works.filter(w => w.ownVers?.length).length;
    const facts = [
      spanStr && `<b class="fact-span">${esc(spanStr)}</b>`,
      `${fmtNum(works.length)} 部作品`,
      !guest && `已拥有 <b>${fmtNum(ownResolved)} / ${fmtNum(works.length)}</b> 部`,
      s.wins > 0 && `<b class="fact-gold">获奖 ${fmtNum(s.wins)} 次</b>`,
    ];
    return back("series", "系列目录") + profile(s.disp, s.orig !== s.disp && s.orig, facts, entityBio(s.sum, s.sum_l) + family, media, { eyebrow, cls: "profile-series", backdropUrl: leadCover }) +
      entityHonors("系列荣誉", s.aw) +
      section("发行时间线", timeline(s)) + await members(ctx, s, works);
  }
  const guest = isGuest();
  const q = tokens(p.get("q"));
  const rawScope = p.get("scope") || "game";
  const scope = guest && rawScope === "owned" ? "game" : rawScope;
  const sortKey = guest && p.get("sort") === "owned" ? null : p.get("sort");
  const list = GAME_SERIES_LIST.filter(s => s.allWorkSet.size && !(scope === "game" && s.kind === "ip_umbrella") && !(scope === "owned" && !s.own) && q.every(t => s._search.includes(t)));
  const RANKS = { owned: s => s.own, count: s => s.allWorkSet.size, oldest: s => -(s.yr0 || 9999) };
  const rank = Object.hasOwn(RANKS, sortKey ?? "") ? RANKS[sortKey] : priority;
  list.sort((a, b) => (sortKey === "title" ? 0 : rank(b) - rank(a)) || cmpZh(a.disp, b.disp));
  const scopeOpts = guest ? { game: "游戏系列", all: "全部系列" } : { game: "游戏系列", owned: "已拥有", all: "全部系列" };
  const sortOpts = guest
    ? { prestige: "综合排序", count: "作品数量", oldest: "首发年代", title: "名称" }
    : { prestige: "综合排序", count: "作品数量", owned: "已拥有数量", oldest: "首发年代", title: "名称" };
  return heading("游戏系列", list.length, searchInput(p, "搜索系列")) +
    `<div class="tools">${select("scope", "范围", scopeOpts, scope, false)}
    ${select("sort", "排序", sortOpts, sortKey, false)}</div>` +
    page(ctx, list, s => seriesCard(s, scope), "directory series-grid", 30);
}
