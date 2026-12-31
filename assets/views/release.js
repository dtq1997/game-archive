import { CATALOG, GAME_SERIES_BY_ID, release, entity, resolveWorks, confirmedOffersSync, MULTISTORE_PRICES, makeReleaseId, releasePrimaryId, ensureSeries, commercialPrices } from "../core/data.js";
import { detailPrices } from "../core/regional.js";
import { to } from "../core/router.js";
import { esc, line, unique, languages, shortPlatforms, SHARE_LABELS, EDITION_KIND_LABELS, OFFER_KIND_LABELS, acquisition, fmtRegPrice, external } from "../core/format.js";
import { low, releasePriceInfo } from "../core/prices.js";
import { computeReleaseRatingScore } from "../core/scoring.js";
import { section, missing, detailBack } from "../components/ui.js";
import { renderRichInline } from "../components/profile.js";
import { releaseMarkets, editionMatrix, editionDate, storefronts, priceCell } from "../components/edition_matrix.js";
import { cover, ownedMark } from "../components/work_card.js";
import { coverUrl } from "../core/cdn.js";
import { storeOfferUrl } from "../components/price.js";
import { factGroup, companyLink, playModes } from "../components/infobox.js";
import { related, addons } from "./work.js";
import { honors } from "./awards.js";
import { isGuest } from "../core/session.js";

async function workData(w) {
  if (!w) return;
  const data = await entity("works",w.id,w.shard);
  if (!data) return;
  const d = {...data,id:w.id};
  d.offers = confirmedOffersSync(d);
  return d;
}

function workKind(d) {
  const has = type=>d?.rels?.some(r=>r[2]===type && r[3]===0);
  if (has("remake_of")) return "完全重制版";
  if (has("remaster_of")) return "高清复刻版";
  if (has("expanded_edition_of")) return "扩充加强版";
  if (has("spinoff_of")) return "外传";
  if (has("expansion_of")) return "资料片";
  return "";
}

function worksPanel(works,hostIds) {
  const hosts = hostIds || [];
  const links = works.map(w=>{
    const role = hosts.includes(w.id) ? "<span>本体</span>" : "";
    return `<a class="pair" href="${to("work",w.id)}">${role}${esc(line(w.title,w.year))} →</a>`;
  });
  return section(works.length>1 && !hosts.length?"收录作品":"所属作品",links.join(""));
}

function versionNotes(diff, links = null) {
  return section("版本差异", diff && `<p class="ver-diff-highlight">${renderRichInline(diff, links)}</p>`, "prose");
}

function production(d,offer,ed) {
  if (!d) return "";
  const links = names=>unique((names||[]).map(n=>companyLink(d,n))).join("、");
  const devs = offer?.devs?.length ? offer.devs : d.devs;
  const pubs = offer?.pub ? [offer.pub] : ed?.[6]?.map(r=>r[2]);
  return factGroup("制作发行",[["开发",links(devs)],["移植",links(ed?.[8])],["发行",links(pubs)]]);
}

function siblings(d,id,awards) {
  if (!d) return "";
  return related(d)+editionMatrix(d,id)+addons(d,id)+awards;
}

async function editionPage(ctx,w,d,ed) {
  const [awards] = await Promise.all([honors(d,ctx.id).catch(()=>""),detailPrices(ctx,d.offers).catch(()=>null)]);
  const records = (ed[6]||[]).map(parts=>`<p>${esc(line(...parts))}</p>`).join("");
  const kind = line(EDITION_KIND_LABELS[ed[2]],workKind(d));
  const dates = (ed[6]||[]).filter(r=>r[1]);
  const sameDay = ed[3] ? dates.filter(r=>String(r[1]).startsWith(String(ed[3]))).map(r=>r[0]) : [];
  const systems = sameDay.length ? sameDay : ed[4];
  const info = line(ed[3],shortPlatforms(systems));
  const bgUrl = (ed[5]||w.cov) && !/^st:([0-9]+)$/.test(ed[5]||w.cov) ? coverUrl(ed[5]||w.cov, "hero") : "";
  const backdrop = bgUrl && /^https:\/\//.test(bgUrl)
    ? `<div class="hero-backdrop" aria-hidden="true"><img src="${esc(bgUrl)}" alt="" loading="eager" decoding="async" referrerpolicy="no-referrer"></div>` : "";
  return detailBack()+`<header class="hero has-backdrop">${backdrop}${cover(ed[5]||w.cov,w.title,true)}<div class="hero-body">
    <p class="eyebrow">收录版本</p>
    <h1>${esc(line(w.title,ed[1]!==w.title && ed[1]))}</h1>${info ? `<p class="original">${esc(info)}</p>` : ""}
    ${kind ? `<p class="hero-tags">${esc(kind)}</p>` : ""}</div></header>
    <div class="columns"><div class="reading">${versionNotes(ed[7], ed[9])}${worksPanel([w])}
    ${section("发行记录",records)}${siblings(d,ctx.id,awards)}</div>
    <aside class="infobox">${production(d,null,ed)}</aside></div>`;
}

async function legacyRelease(id) {
  const key = /^(?:ed:work:[^:]+:ns-|nintendo_eshop:)([0-9a-f]{16}|700[0-9]{11}|ns_jp:[0-9a-z_-]+)$/.exec(id)?.[1];
  if (key) {
    if (!MULTISTORE_PRICES?.updated) await commercialPrices({});
    const entry = Object.entries(MULTISTORE_PRICES?.switch||{}).find(([k,v])=>k!==key && v.slice(10,15).includes(key));
    return release(makeReleaseId("nintendo_eshop",entry?.[0]||key));
  }
  const product = /^ed:work:[^:]+:(stcat|steam|steam-comp|stbun|gog|pack-gog-offer)-([1-9][0-9]*)$/.exec(id);
  if (product) return release(makeReleaseId(product[1].includes("gog")?"gog":"steam",product[1]==="stbun"?"b:"+product[2]:product[2]));
}

function releaseHeader(r,d,offer,date) {
  const score = computeReleaseRatingScore(r);
  const kind = line(CATALOG.stores[r.store],OFFER_KIND_LABELS[r.kind],r.kind==="game" && workKind(d),
    r.deck==="verified"?"Deck 已验证":r.deck==="playable"&&"Deck 可玩");
  const rating = line(score>0&&"综合口碑 "+score.toFixed(1),r.spct!=null&&"Steam "+r.spct+"% 好评");
  const subtitle = unique([offer?.sec,r.secName,offer?.edition]).filter(s=>s!==r.name);
  const meta = line(...subtitle,date,shortPlatforms(r.systems));
  const p = releasePriceInfo(r);
  const offerObj = {store:r.store,ext:r.extId,saleCode:r.saleCode,nsuids:offer?.nsuids,url:r.url||offer?.url};
  const heroPrice = priceCell(offerObj, p, { showStore: true, hero: true });
  const hasPriceHtml = heroPrice.includes("price-link") || heroPrice.includes("price-amt");
  const shop = r.store === "nintendo_eshop" || !hasPriceHtml ? storefronts(offerObj) : "";
  const guest = isGuest();
  const status = guest ? "" : line(acquisition(r.acqAt,r.acqOrd),SHARE_LABELS[r.shareMode]);
  const actions = [!guest && ownedMark(r.ownSt), status && `<span>${esc(status)}</span>`, hasPriceHtml && heroPrice, shop].filter(Boolean).join(" ");
  const bgCode = r.cov || d?.cov || "";
  const bgUrl = bgCode && !/^st:([0-9]+)$/.test(bgCode) ? coverUrl(bgCode, "hero") : "";
  const backdrop = bgUrl && /^https:\/\//.test(bgUrl)
    ? `<div class="hero-backdrop" aria-hidden="true"><img src="${esc(bgUrl)}" alt="" loading="eager" decoding="async" referrerpolicy="no-referrer"></div>` : "";
  return `<header class="hero has-backdrop">${backdrop}${cover(r.cov,r.name,true)}<div class="hero-body">
    <p class="eyebrow">发行版本</p>
    <h1>${esc(r.name)}</h1>${meta ? `<p class="original">${esc(meta)}</p>` : ""}${kind ? `<p class="hero-tags">${esc(kind)}</p>` : ""}
    ${rating?`<div class="reputation"><span>${esc(rating)}</span></div>`:""}${actions?`<div class="status">${actions}</div>`:""}
    </div></header>`;
}

function releaseFacts(r,d,offer,ed) {
  const p = releasePriceInfo(r), hist=low(p);
  const offerObj = {store:r.store,ext:r.extId,saleCode:r.saleCode,nsuids:offer?.nsuids,url:r.url||offer?.url};
  const price = priceCell(offerObj, p);
  const history = hist && esc(line(fmtRegPrice(p.reg,hist[0],false),hist[2]));
  const storeHref = storeOfferUrl(r.store, r.extId, p, { fallbackUrl: r.url || offer?.url, nsuids: offer?.nsuids, searchTitle: r.name });
  const storeDisp = storeHref ? external(storeHref, CATALOG.stores[r.store] || r.store) : esc(CATALOG.stores[r.store]);
  const extStr = String(r.extId || "");
  const steamDbUrl = r.store === "steam"
    ? (extStr.startsWith("b:") ? `https://steamdb.info/bundle/${extStr.slice(2)}/` : /^\d+$/.test(extStr) ? `https://steamdb.info/app/${extStr}/` : "")
    : "";
  const extDisp = steamDbUrl ? `${esc(extStr)} · ${external(steamDbUrl, "SteamDB")}` : esc(extStr);
  const shop = factGroup("商店信息",[["商店",storeDisp],["现价",price],["史低",history],["商店编号",extDisp]]);
  const langs = languages(offer?.langs).map(l=>l.label).join("、") || (offer?.lcode===1 ? "支持中文" : offer?.lcode>1 ? "不支持中文" : "");
  const modes = playModes(offer?.mp || r.mpPacked);
  const counts = line(offer?.mp_c?.[1]>1 && "同屏最多 "+offer.mp_c[1]+" 人",
    offer?.mp_w>1 && "本地无线最多 "+offer.mp_w+" 人",offer?.mp_o>1 && "在线最多 "+offer.mp_o+" 人");
  const specs = factGroup("游玩信息",[["语言",esc(langs)],["模式",modes],["人数",esc(counts)]]);
  const demo = d?.demo_credits?.[r.id];
  const credits = r.kind==="demo"
    ? (demo ? production({companies:d.companies},demo,null) : "")
    : (r.kind==="game" || offer ? production(d,offer,ed) : "");
  return `<aside class="infobox">${shop}${credits}${specs}</aside>`;
}

async function storePage(ctx,r) {
  const ids = unique([...r.workIds||[],...r.addonHostIds||[]]);
  const works = ids.length ? await resolveWorks(ids) : r.allWorks;
  const primary = r.primaryWork || works.find(w=>w.id===releasePrimaryId(r.workIds||[],r.prodFlags,r.editionId,r.addonHostIds));
  const [d] = await Promise.all([workData(primary),detailPrices(ctx,[{store:r.store,ext:r.extId}]).catch(()=>null)]);
  const offer = d?.offers.find(o=>o.rid===r.id);
  const ed = d?.editions?.find(e=>e[0]===(offer?.ed_id||r.editionId));
  const diff = offer?.diff_note_zh || offer?.diff || ed?.[7];
  const diffLinks = (offer?.diff_note_zh || offer?.diff) ? offer?.diff_l : ed?.[9];
  const date = offer ? editionDate(offer,ed,d) || r.year : r.year;
  const needsSeries = Boolean(d?.series?.some(([sid]) => !d.series_mini?.[sid] && !GAME_SERIES_BY_ID.has(sid)));
  const [awards] = d
    ? await Promise.all([honors(d,r.id).catch(()=>""), needsSeries ? ensureSeries().catch(()=>{}) : null])
    : [""];
  return detailBack()+releaseHeader(r,d,offer,date)+`<div class="columns"><div class="reading">
    ${versionNotes(diff, diffLinks)}${worksPanel(works,r.addonHostIds)}${releaseMarkets(r,offer)}
    ${siblings(d,r.id,awards)}</div>${releaseFacts(r,d,offer,ed)}</div>`;
}

export async function render(ctx) {
  if (!ctx.id) return missing("releases");
  let r;
  if (ctx.id.startsWith("ed:")) {
    const wid = CATALOG.ed_wids[ctx.id] || ctx.id.slice(3,ctx.id.lastIndexOf(":"));
    const [parent] = await resolveWorks([wid]);
    const d = await workData(parent);
    const ed = d?.editions?.find(row=>row[0]===ctx.id);
    const off = d?.offers.find(o=>o.ed_id===ctx.id);
    if (off) r = await release(off.rid);
    if (!r && ed) return editionPage(ctx,parent,d,ed);
  } else r = await release(ctx.id);
  r ||= await legacyRelease(ctx.id);
  return r ? storePage(ctx,r) : missing("releases");
}
