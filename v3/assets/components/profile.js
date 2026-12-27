import { esc, validCompanyName, external } from "../core/format.js";
import { to } from "../core/router.js";
import { icon } from "./ui.js";

export function profile(name,alt,facts,relations="") {
  return `<div class="profile"><div><h1>${esc(name)}</h1>${alt ? `<p class="original">${esc(alt)}</p>` : ""}</div>
    <div class="facts">${facts.filter(Boolean).map(s=>`<span>${s}</span>`).join("")}</div></div>${relations}`;
}
export function entityBio(text) {
  const paras = String(text || "").split(/\n+/).map(s => s.trim()).filter(Boolean);
  return paras.length ? `<div class="prose entity-bio">${paras.map(p => `<p>${esc(p)}</p>`).join("")}</div>` : "";
}
export function connections(title,rows,view="company",showCount=true) {
  const links = (rows||[]).filter(([id,n])=>id && (view!=="company" || validCompanyName(n)))
    .map(([id,name,n])=>`<a href="${to(view,id)}">${esc(name)}${showCount && Number.isInteger(n) ? ` <small>${n}</small>` : ""}</a>`);
  return links.length ? `<div class="connections"><b>${title}</b><div>${links.join("")}</div></div>` : "";
}
export function coreScore(r) {
  const ratio = r[14]/(r[7]||1);
  return (r[13]?40:0)+Math.min(r[14],50)*8+Math.min(r[10],60)*6+Math.min(r[8],40)*(ratio>=.4?4:1)+(r[11]?15:0)-(r[15]&&ratio<.25?250:0);
}

export function directoryEntry(url,title,sub,meta,description="",total="") {
  return `<a class="entry" href="${esc(url)}"><div><strong>${esc(title)}</strong>
    ${sub?`<small>${esc(sub)}</small>`:""}</div><div>${esc(meta)}${total?` <small class="global-count">${esc(total)}</small>`:""}${description?`<small>${esc(description)}</small>`:""}</div>${icon("arrow")}</a>`;
}

const databases = {official_site:"官方网站",wikipedia:"Wikipedia",steam_app:"Steam",wikidata:"Wikidata",igdb:"IGDB",mobygames:"MobyGames",vndb:"VNDB",bangumi:"Bangumi",pcgamingwiki:"PCGamingWiki",
  steamdb:"SteamDB",opencritic:"OpenCritic",metacritic:"Metacritic",wikipedia_en:"Wikipedia",wikipedia_ja:"日本語版 Wikipedia",
  mobygames_person:"MobyGames",imdb_name:"IMDb",musicbrainz_artist:"MusicBrainz",vgmdb_artist:"VGMdb",vndb_staff:"VNDB",madb:"MADB"};
export function references(rows=[],extra=[],separator=" ") {
  const out = new Map();
  for (const [type,id,url] of [...rows,...extra]) {
    const label = databases[type] || type;
    const link = external(url,label);
    if (link && !out.has(label) && !["steam","eshop","gog","epic","psn","xbox"].includes(type)) out.set(label,link);
  }
  return [...out.values()].join(separator);
}
