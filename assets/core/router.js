import { selectRegion } from "./regions.js";

export const routes = {
  works:"catalog", releases:"catalog", work:"work", release:"release",
  companies:"company", company:"company", people:"person", person:"person",
  series:"series", taxonomy:"taxonomy", tag:"taxonomy", awards:"awards",
  pools:"awards", resources:"awards", collection:"collection",
  "auth-callback":"collection"
};

export function path(view, params = {}) {
  const q = new URLSearchParams(params).toString().replaceAll("%3A", ":");
  return "#" + view + (q ? "?" + q : "");
}
export function layoutOf(ctx, fallback="grid") {
  const value = ctx.p.get("layout");
  return value==="grid" || value==="list" ? value : fallback==="list" ? "list" : "grid";
}

let lastList = "#works";
export const listOrigin = () => lastList;
export function rememberList(hash) {
  if (/^#(?:works|releases|collection|awards|pools|resources|company|person|series|tag|catalog)(?:[?][^#]*)?$/.test(hash)) lastList = hash;
}

export function current() {
  const raw = location.hash.slice(1);
  const [route] = raw.split("?");
  const p = new URLSearchParams(raw.slice(route.length + 1));
  if (!["grid","list"].includes(p.get("layout"))) p.delete("layout");
  const pubMatch = /^u\/([a-z0-9][a-z0-9_-]{2,29})$/i.exec(route);
  if (pubMatch) {
    selectRegion(p.get("reg"));
    return { view: "collection", p, id: "", publicHandle: pubMatch[1].toLowerCase() };
  }
  let view = Object.hasOwn(routes,route) ? route : "works";
  if (p.get("id")) view = ({people:"person",companies:"company",taxonomy:"tag"})[view] || view;
  if (view === "awards") {
    if (p.has("rseries") || p.get("mode") === "resources") view = "resources";
    else if (p.has("pool") || p.get("mode") === "pools") view = "pools";
  }
  if (view === "works" && ["addons_core","dlc_substantive","soundtrack","dlc_minor","addons_all"].includes(p.get("kind"))) view = "releases";
  if (view === "company" && p.has("filter")) {
    const legacy = p.get("filter");
    p.delete("filter");
    if (["owned","unowned"].includes(legacy)) p.set("own", legacy);
    if (["dev","pub"].includes(legacy)) p.set("duty", legacy);
    if (legacy === "sale") p.set("deal","sale");
  }
  if (view === "person" && p.get("own") === "all") p.delete("own");
  if (view === "collection" && !p.has("mode") &&
      (p.get("tab")==="items" || (p.get("kind") && p.get("kind")!=="game"))) p.set("mode","offers");
  if (view === "collection" && p.get("join") && !p.has("mode")) p.set("mode", "family");
  if (p.get("deck")==="1" && !p.has("system")) p.set("system","__deck");
  selectRegion(p.get("reg"));
  return {view,p,id:p.get("id") || ""};
}
export const routeOf = ctx => (ctx?.publicHandle ? "u/" + ctx.publicHandle : ctx.view);
export function change(ctx, updates, dest = routeOf(ctx)) {
  const p = new URLSearchParams(ctx.p);
  if (!("page" in updates)) p.delete("page");
  for (const [k,v] of Object.entries(updates)) {
    if (!v) p.delete(k);
    else p.set(k,v);
  }
  return path(dest,p);
}
export const to = (view,id) => path(view,{id});

export function isCleanHome(ctx) {
  if (!ctx || ctx.view !== "works") return false;
  for (const [k, v] of ctx.p) {
    if (k === "reg" || k === "layout") continue;
    if (k === "page" && (!v || v === "1")) continue;
    if (v) return false;
  }
  return true;
}
