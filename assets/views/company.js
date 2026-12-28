import { companies, json, entity, resolveWorks } from "../core/data.js";
import { validCompanyName, esc, companyCountry, companyDates, normSearch, cmpZh, line, external, unique } from "../core/format.js";
import { path, change } from "../core/router.js";
import { connections, directoryEntry, entityBio, entityMediaSlot, profile } from "../components/profile.js";
import { searchInput, select, page, heading, tokens, missing, back } from "../components/ui.js";
import { workList } from "../components/work_card.js";
import { countOwnedForIds } from "../core/overlay.js";
import { getActiveOwnedWorkIds, isGuest, isOwner } from "../core/session.js";

function resolveSampleTitle(row, val) {
  if (typeof val === "number") return val < 0 ? String(row[-val - 1] || "") : "";
  return typeof val === "string" ? val : "";
}

async function directory(ctx, { rows, titles, top }) {
  const { p } = ctx;
  const ownerMode = isOwner();
  const q = tokens(p.get("q")), rawType = p.get("type"), cc = p.get("cc");
  const type = !ownerMode && rawType === "owned" ? "" : rawType;
  const countries = [...new Set(rows.map(r => r[4]).filter(Boolean))].sort((a, b) => cmpZh(companyCountry(a), companyCountry(b)));
  const scoped = Object.hasOwn(top, type);
  const samples = await json(titles).catch(() => null);
  const column = scoped ? 8 + top[type] : 7;
  const list = rows.filter(r => {
    if (cc && r[4] !== cc || scoped && !r[column]) return false;
    return !q.length || q.every(t => normSearch(line(r[1], r[2])).includes(t));
  });
  const sample = r => samples?.[r[13]];
  const owned = r => ownerMode ? ((type === "dev" || type === "pub") && r[8] && r[9] ? sample(r)?.[3 + top[type]] || 0 : r[10]) : 0;
  const rawSort = p.get("sort");
  const sort = !ownerMode && rawSort === "owned" ? "rep" : rawSort;
  if (sort === "year") list.sort((a, b) => (a[5] || Infinity) - (b[5] || Infinity));
  else if (sort === "owned") list.sort((a, b) => owned(b) - owned(a) || b[column] - a[column]);
  else if (sort === "count" || scoped) list.sort((a, b) => b[column] - a[column] || owned(b) - owned(a));

  function card(r) {
    const facts = line(companyCountry(r[4]), companyDates(r[5], r[6]));
    const name = r[2] || r[1], alt = r[2] && r[1];
    const row = sample(r);
    if (!scoped) {
      const repList = row ? unique([top.dev, top.pub, ownerMode ? top.owned : -1].filter(i => i >= 0).map(idx => resolveSampleTitle(row, row[idx]))).slice(0, 3) : [];
      const dutySummary = line(r[7] && r[7] + " 部作品", r[8] && r[9] ? `开发 ${r[8]} / 发行 ${r[9]}` : "", ownerMode && r[10] && "已拥有 " + r[10] + " 部");
      return directoryEntry(path("company", { id: r[0] }), name, line(alt, facts), dutySummary, repList.join(" · "));
    }
    const title = row ? resolveSampleTitle(row, row[top[type]]) : "";
    const count = type === "owned" ? `已拥有 ${r[10]} / ${r[7]} 部` : (type === "dev" ? "开发 " : "发行 ") + r[column] + " 部";
    const total = type !== "owned" && r[column] !== r[7] ? "共 " + r[7] + " 部" : "";
    const params = type === "owned" ? { own: "owned" } : { duty: type };
    const url = path("company", { id: r[0], ...params });
    const ownN = owned(r);
    const secondary = ownerMode && ownN > 0 && type !== "owned" ? "已拥有 " + ownN + " 部" : "";
    return directoryEntry(url, name, line(alt, facts), line(count, secondary), title, total);
  }
  const typeOpts = ownerMode ? { dev: "开发商", pub: "发行商", owned: "已拥有作品的厂商" } : { dev: "开发商", pub: "发行商" };
  const sortOpts = ownerMode ? { rep: "综合排序", count: "作品数量", owned: "已拥有数量", year: "成立时间" } : { rep: "综合排序", count: "作品数量", year: "成立时间" };
  return heading("厂商", list.length, searchInput(p, "搜索厂商")) +
    `<div class="tools">${select("type", "全部厂商", typeOpts, type)}
    ${select("cc", "国家或地区", Object.fromEntries(countries.map(c => [c, companyCountry(c)])), cc)}
    ${select("sort", "排序", sortOpts, sort, false)}</div>` +
    page(ctx, list, card, "directory");
}

export async function render(ctx) {
  const { id, p } = ctx;
  const index = await companies();
  if (!id) return directory(ctx, index);
  const c = await entity("companies", id);
  if (!c || !validCompanyName(c.n)) return missing("companies");
  const roles = new Map(c.w.map(([wid, bits]) => [wid, bits]));
  const all = await resolveWorks([...roles.keys()]);
  const guest = isGuest();
  const owned = countOwnedForIds(all.map(w => w.id), getActiveOwnedWorkIds());
  const mask = { dev: 1, pub: 2, port: 4, local: 8 }[p.get("duty")];
  const pool = all.filter(w => !mask || roles.get(w.id) & mask);
  const duties = { dev: "开发", pub: "发行" };
  if (c.w.some(r => r[1] & 4)) duties.port = "移植";
  if (c.w.some(r => r[1] & 8)) duties.local = "本地化";
  const note = w => mask ? duties[p.get("duty")] : line(...["开发", "发行", "移植", "本地化"].filter((v, i) => roles.get(w.id) & (1 << i)));
  const { parent, child, from, into } = c.rel || {};
  const active = child?.filter(([k]) => !index.byId.get(k)?.[6]);
  const lineageRows = connections("母公司", parent, "company", true, "↑")
    + connections("旗下子公司", active, "company", true, "↓")
    + connections("合并自", from, "company", true, "←")
    + connections("并入", into, "company", true, "→");
  const family = lineageRows ? `<div class="lineage-band">${lineageRows}</div>` : "";
  const facts = [companyCountry(c.cc), c.fy && c.fy + " 年成立", c.cy && c.cy + " 年停业", !guest && all.length && `已拥有 <b>${owned} / ${all.length}</b> 部`,
    c.qid && external("https://www.wikidata.org/wiki/" + c.qid, "Wikidata")];
  const media = entityMediaSlot(c.img, c.imgk || "l", c.zh || c.n);
  const era = c.fy ? (c.cy ? `${c.fy}–${c.cy}` : `${c.fy} 年至今`) : (c.cy ? `至 ${c.cy} 年` : "");
  const eyebrow = line("游戏厂商", companyCountry(c.cc), era);
  const header = back("companies", "厂商目录") + profile(c.zh || c.n, c.zh && c.n, facts, entityBio(c.bio, c.bio_l) + family, media, { eyebrow, cls: "profile-company" }) + connections("合作创作者", c.ppl, "person");
  const reset = mask || p.has("own") ? `<a href="${esc(change(ctx, { duty: null, own: null }))}">全部作品</a>` : "";
  const saleShortcut = guest ? `<a href="${esc(change(ctx, { deal: "sale" }))}">当前打折作品 ↗</a>` : `<a href="${esc(change(ctx, { own: "unowned", deal: "sale" }))}">未拥有打折作品 ↗</a>`;
  const links = `<div class="section-heading"><h2>历代作品</h2>${reset}${saleShortcut}
    ${select("duty", "全部职责", duties, p.get("duty"))}</div>`;
  return header + (all.length ? links + await workList(ctx, pool, { note, sort: "source", source: "代表作优先" }) : "");
}
