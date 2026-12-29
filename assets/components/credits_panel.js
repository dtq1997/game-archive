import { departments, esc, fmtNum, languageLabel, line, unique } from "../core/format.js";
import { to } from "../core/router.js";

function credit(row, index) {
  const [id, name, alt, role, , , raw, edition] = row;
  const job = index.roles[role]?.[1] || raw;
  return `<a href="${esc(to("person", id))}" title="${esc(line(alt, raw))}">${esc(name)}<small>${esc(line(job, edition))}</small></a>`;
}
function staff(rows, index) {
  return departments.map((dept, i) => {
    const list = rows.filter(r => r[4] === i);
    return list.length ? `<article><h3>${dept}</h3>${list.map(r => credit(r, index)).join("")}</article>` : "";
  }).join("");
}
function voices(rows, index) {
  const byGroup = new Map();
  for (const r of [...rows].sort((a, b) => (a[5] ?? 4) - (b[5] ?? 4))) {
    const lang = r[8]?.vl;
    const label = line(lang && languageLabel(lang), index.char_imp[r[5] ?? 4]?.[1]);
    if (!byGroup.has(label)) byGroup.set(label, new Map());
    const actors = byGroup.get(label);
    if (!actors.has(r[0])) actors.set(r[0], { name: r[1], characters: new Set() });
    actors.get(r[0]).characters.add(line(r[3], r[4] !== r[3] && r[4], r[7]));
  }
  return [...byGroup].map(([label, actors]) => {
    const links = [...actors].map(([id, { name, characters }]) =>
      `<a href="${esc(to("person", id))}">${esc(name)}<small>${esc([...characters].join("、"))}</small></a>`);
    return `<article><h3>${esc(label)}</h3>${links.join("")}</article>`;
  }).join("");
}
export function creditsPanel(data, index) {
  const { k = [], c = [], v = [] } = data || {};
  if (!k.length && !c.length && !v.length) return "";
  // Generic cast entries would also reveal names hidden in the spoiler group.
  const voiceIds = new Set(v.map(r => r[0]));
  const keep = r => !voiceIds.has(r[0]) || !["performer", "voice_actor"].includes(index.roles[r[3]]?.[0]);
  const core = k.filter(keep), leads = core.filter(r => r[5] === 0);
  const coreRows = leads.length ? leads : core;
  const allRows = [...core, ...c.filter(keep)];
  const cast = v.filter(r => !r[6]), spoiler = v.filter(r => r[6]);
  const coreCnt = unique(coreRows.map(r => r[0])).length;
  const allCnt = unique(allRows.map(r => r[0])).length;
  const castCnt = unique(cast.map(r => r[0])).length;
  const spoilerCnt = unique(spoiler.map(r => r[0])).length;
  const voiceBadge = spoilerCnt ? `${fmtNum(castCnt)} + ${fmtNum(spoilerCnt)}` : fmtNum(castCnt);
  const display = [
    [`核心主创 (${fmtNum(coreCnt)})`, staff(coreRows, index)],
    [`全部部门 (${fmtNum(allCnt)})`, staff(allRows, index)],
    [`配音演出 (${voiceBadge})`, voices(cast, index) + (spoiler.length ? `<details><summary>显示剧透角色 (${fmtNum(spoilerCnt)})</summary>${voices(spoiler, index)}</details>` : "")]
  ].filter(r => r[1]);
  return `<section class="block credits"><div class="section-heading"><h2>制作人员</h2><div class="tabs switch">${display.map(([label], i) =>
    `<button data-panel="${i}" aria-pressed="${!i}">${label}</button>`).join("")}</div></div>
    ${display.map(([, html], i) => `<div class="departments" ${i ? "hidden" : ""}>${html}</div>`).join("")}</section>`;
}
document.addEventListener("click", e => {
  const b = e.target.closest("[data-panel]");
  if (!b) return;
  const root = b.closest(".credits");
  if (!root) return;
  root.querySelectorAll("button").forEach(btn => btn.setAttribute("aria-pressed", String(btn === b)));
  root.querySelectorAll(".departments").forEach((el, i) => el.hidden = i !== +b.dataset.panel);
});
