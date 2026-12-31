import { esc, languages, normSearch, validCompanyName, line, unique, external, fmtNum } from "../core/format.js";
import { to } from "../core/router.js";
import { MP_BITS } from "../core/fields.js";
import { references } from "./profile.js";
import { renderWorkInfoboxFamily } from "../core/family.js";

export function factGroup(name,rows) {
  const body = rows.filter(([,v])=>v).map(([k,v])=>`<dt>${k}</dt><dd>${v}</dd>`).join("");
  return body?`<section><h3>${name}</h3><dl>${body}</dl></section>`:"";
}
const portStudios = d=>(d.editions||[]).filter(e=>e[2]==="port").flatMap(e=>e[8]||[]).filter(n=>!d.devs?.includes(n));
const studioEntry = (d,n)=>d.companies?.find(r=>normSearch(r[1])===normSearch(n));
export function needsCompanyIndex(d) {
  const regions = (d.offers||[]).filter(o=>o.nsuids).map(o=>o.pub);
  return [...d.devs||[],...d.pubs||[],...d.localizers||[],...portStudios(d),...regions]
    .some(n=>validCompanyName(n) && !studioEntry(d,n));
}
export function companyLink(d,n,index) {
  if (!validCompanyName(n)) return "";
  const r = studioEntry(d,n) || index?.byName.get(normSearch(n));
  return r ? `<a href="${to("company",r[0])}">${esc(r[1])}</a>` : esc(n);
}
function companyFacts(d,co) {
  const studios = d.companies||[];
  const company = n=>companyLink(d,n,co);
  const list = (bit,names=[])=>unique([...studios.filter(r=>r[2]&bit).map(r=>r[1]),...names].map(company)).join("、");
  const markets = new Map();
  for (const o of d.offers || []) {
    if (!validCompanyName(o.pub) || !o.nsuids) continue;
    const link = company(o.pub);
    const groups = markets.get(link) || new Set();
    for (const [k,id] of Object.entries(o.nsuids)) {
      const label = {hk:"香港",jp:"日本",us:"美洲",eu:"欧洲",kr:"韩国"}[k];
      if (id && label) groups.add(label);
    }
    if (groups.size) markets.set(link,groups);
  }
  const regional = [...markets].map(([link,areas])=>line([...areas].join("、"),link));
  return factGroup("制作发行",[["开发",list(1,d.devs)],["移植",list(4,portStudios(d))],["本地化",list(8,d.localizers)],
    ["发行",list(2,d.pubs)],["地区发行",regional.join("<br>")],["学校",esc(d.school)]]);
}
function langFacts(d) {
  const variants = (d.offers||[]).filter(o=>o.role==="base_game")
    .flatMap(o=>o.langs||[]).filter(code=>/^zh[-_]/i.test(code));
  const langs = languages([...(d.lang||[]),...variants]);
  const cn = langs.filter(l=>l.code.startsWith("zh"));
  const modes = l=>esc([l.label,line(l.ui&&"界面",l.sub&&"字幕")].filter(Boolean).join(" "));
  const text = cn.map(modes).join("<br>");
  const voice = unique(langs.filter(l=>l.audio).map(l=>l.code.startsWith("zh")?"中文":l.label));
  const others = langs.filter(l=>!cn.includes(l)).map(modes).join("<br>");
  return factGroup("支持语言",[["中文",text],["配音",esc(voice.join("、"))],["其他",others && `<details><summary>${langs.length-cn.length} 种语言</summary>${others}</details>`]]);
}
export const playModes = bits=>["单人","同屏","本地合作","本地对抗","多机无线 / 局域网","在线多人","在线合作","在线对战","分屏","远程同乐 / 游戏分享","强制合作","跨平台"].filter((n,i)=>bits&(1<<i)).join("、");
function playFacts(d) {
  const pt = d.pt || {};
  const labels = pt.m==="vn" ? ["平均阅读","正常阅读","慢读","快读"] : pt.m==="loop" ? ["首次通关","深入游玩","全收集"] : ["主线","主线 + 支线","全收集"];
  const hours = [pt.t1,pt.t2,pt.t3,pt.tf].map((n,i)=>[labels[i],labels[i] && n>0 && +n.toFixed(1)+" 小时"]);
  const rules = pt.m==="open"?"无固定时长":pt.m==="vn_est"?["","2 小时内","2–10 小时","10–30 小时","30–50 小时","50 小时以上"][pt.b]:"";
  const mp = d.mp||{};
  const players = (mp.rows||[]).map(([platform,name,bits,lo,hi,wireless,online,sw,extra])=>{
    const local = bits & MP_BITS.COUCH ? "同屏 "+(lo===hi && hi>1?hi:(lo||1)+"–"+(hi||2))+" 人" : bits & MP_BITS.SINGLE && "单人";
    const wirelessMode = ["switch","switch2","nso"].includes(platform) ? "多机无线" : "局域网";
    const systems = ["TV","桌面","掌机","本地游戏分享","语音游戏分享"].filter((_,i)=>sw&(1<<i));
    return esc(line(name,local,wireless>=2 && wirelessMode+" 2–"+wireless+" 人",online>=2 && "在线最多 "+online+" 人",
      bits & MP_BITS.LOCAL_COOP && "本地合作", bits & MP_BITS.LOCAL_VS && "本地对抗",
      extra & 2 && "主线可合作", extra & 1 && "随时加入",systems.join("、")));
  });
  return factGroup("游玩信息",[...hours,["时长",rules],["模式",playModes(mp.m)],["各平台人数",unique(players).join("<br>")]]);
}
function techFacts(d,w) {
  const tech = d.tech || {};
  const gog = d.offers?.some(o=>o.store==="gog" && ["live","cn_locked"].includes(o.sale));
  const drm = line((tech.drm_free_available || tech.d==="drm_free_available") && (gog ? "GOG 无 DRM" : "提供无 DRM 版"),
    tech.d==="denuvo" && "Steam 含 Denuvo",tech.d==="third_party_launcher" && "需第三方启动器");
  const subs = (d.subs||[]).map(([kind,console,area,url])=>{
    const name = line(["","Switch Online","Switch Online 扩充包","Switch 2 扩充包","Xbox Game Pass 主机版","PC Game Pass","EA Play"][kind],kind<=3?console:"",["","欧美","日本"][area]);
    return external(url,name)||esc(name);
  });
  return factGroup("技术信息",[["引擎",esc(tech.e)],["DRM",drm],["联网",(tech.o || tech.d==="always_online_drm") && "需全程联网"],
    ["Steam Deck",({verified:"已验证",playable:"可游玩",unsupported:"不受支持"})[w.deck || d.offers?.find(o=>o.store==="steam")?.deck]],["macOS",w.plats.includes("macOS") && "原生支持"],["会员库",subs.join("<br>")]]);
}
export function infobox(d,w,index) {
  const steam = w.stAll.find(s=>/^\d+$/.test(s[0]));
  const refs = references(d.ext,steam?[["steamdb",steam[0],`https://steamdb.info/app/${steam[0]}/`]]:[],"、");
  const extBy = type => (d.ext || []).find(r => r[0] === type && /^https?:\/\//i.test(r[2] || ""))?.[2] || "";
  const linkVal = (txt, url) => !txt ? "" : url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(txt)}</a>` : esc(txt);
  const links = unique((d.channels||[]).map(([,label,url])=>external(url,label)));
  const reach = d.rch||{};
  const aliases = unique([d.ja,d.en,d.zh,...d.aliases||[]]).filter(n=>![d.orig,w.title,w.subtitle].includes(n));
  const steamUrl = extBy("steam_app") || (steam ? `https://store.steampowered.com/app/${steam[0]}/` : "");
  const misc = factGroup("档案信息",[["发售日期",esc(d.date)],["支持平台",esc(d.plats?.join("、"))],["创作背景",d.desc && typeof d.origin === "string" && esc(d.origin)],["别名",esc(aliases.join("、"))],
    ["精选",(d.thinky || w.thinky) && linkVal("Thinky Games", extBy("thinky") || "https://thinkygames.com/")],
    ["Steam 评测",w.scnt && linkVal(fmtNum(w.scnt)+" 篇", steamUrl)],
    ["IGDB 评分人数",reach.ig && linkVal(fmtNum(reach.ig)+" 人", extBy("igdb"))],
    ["VNDB 评分人数",d.vndb_v && linkVal(fmtNum(d.vndb_v)+" 人", extBy("vndb"))]]);
  const famSlot = `<div class="infobox-family-slot" data-family-infobox="${esc(w.id)}">${renderWorkInfoboxFamily(w)}</div>`;
  return `<aside class="infobox">${famSlot}${companyFacts(d,index)}${langFacts(d)}${playFacts(d)}${techFacts(d,w)}${misc}
    ${factGroup("外部档案",[["资料库",refs],["商店",links.join("、")]])}</aside>`;
}
