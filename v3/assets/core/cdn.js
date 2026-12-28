/**
 * Expand compact CDN cover & icon codes into official HTTPS URLs (zero local image storage).
 * Supports MobyGames-inspired multi-tier cover roles (retail box art, store capsule,
 * official gameplay/title screenshot, contest submission capture, and video frame)
 * plus ordered multi-step fallback chains.
 */
export function coverUrlCandidates(code, size = "card", backupCode = null) {
  const out = [];
  const push = u => {
    if (u && !out.includes(u)) out.push(u);
  };

  const expandOne = (c, sz) => {
    if (!c || c === "nsfw") return;
    if (c.startsWith("ig:")) {
      const id = c.slice(3);
      if (sz === "hero") {
        push(`https://images.igdb.com/igdb/image/upload/t_cover_big/${id}.jpg`);
        push(`https://images.igdb.com/igdb/image/upload/t_cover_big_2x/${id}.jpg`);
      } else {
        push(`https://images.igdb.com/igdb/image/upload/t_cover_big/${id}.jpg`);
      }
      return;
    }
    if (c.startsWith("igs:")) {
      const id = c.slice(4);
      const preset = sz === "hero" ? "t_screenshot_big" : "t_screenshot_med";
      push(`https://images.igdb.com/igdb/image/upload/${preset}/${id}.jpg`);
      return;
    }
    if (c.startsWith("st:")) {
      const rest = c.slice(3);
      const slashIdx = rest.indexOf("/");
      if (slashIdx > 0) {
        const appid = rest.slice(0, slashIdx);
        const sub = rest.slice(slashIdx + 1);
        const relFile = /\.[a-z0-9]{3,4}$/i.test(sub) ? sub : `${sub}/header.jpg`;
        push(`https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appid}/${relFile}`);
        push(`https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appid}/header.jpg`);
        push(`https://cdn.akamai.steamstatic.com/steam/apps/${appid}/capsule_616x353.jpg`);
      } else {
        const appid = rest;
        push(`https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appid}/header.jpg`);
        push(`https://cdn.akamai.steamstatic.com/steam/apps/${appid}/capsule_616x353.jpg`);
        push(`https://cdn.akamai.steamstatic.com/steam/apps/${appid}/capsule_231x87.jpg`);
      }
      return;
    }
    if (c.startsWith("ns:")) {
      const hash = c.slice(3);
      if (hash.length >= 60) {
        push(`https://img-eshop.cdn.nintendo.net/i/${hash}.jpg`);
      } else {
        const px = sz === "hero" ? "512" : "256";
        push(`https://atum-img-lp1.cdn.nintendo.net/i/c/${hash}_${px}`);
      }
      return;
    }
    if (c.startsWith("nsb:") || c.startsWith("nsi:")) {
      const hash = c.slice(4);
      push(`https://img-eshop.cdn.nintendo.net/i/${hash}.jpg`);
      return;
    }
    if (c.startsWith("vn:")) {
      const num = c.slice(3);
      const dir = String(Number(num) % 100).padStart(2, "0");
      push(`https://t.vndb.org/cv/${dir}/${num}.jpg`);
      return;
    }
    if (c.startsWith("vs:")) {
      const num = c.slice(3);
      const dir = String(Number(num) % 100).padStart(2, "0");
      push(`https://t.vndb.org/sf/${dir}/${num}.jpg`);
      return;
    }
    if (c.startsWith("gg:")) {
      const raw = c.slice(3);
      const m = raw.match(/^(images(?:-\d+)?\.gog-statics\.com\/[0-9a-f]{64})\.png$/i);
      if (m) {
        push(`https://${m[1]}_${sz === "hero" ? "product_tile_398_2x" : "product_tile_256_2x"}.webp`);
      }
      push(`https://${raw}`);
      return;
    }
    if (c.startsWith("th:")) {
      push(`https://static.prod.thinkygames.com/uploads/screenshots/${c.slice(3)}`);
      return;
    }
    if (c.startsWith("if:")) {
      const tuid = c.slice(3);
      if (sz === "hero") {
        push(`https://ifdb.org/coverart?id=${tuid}`);
      }
      push(`https://ifdb.org/coverart?id=${tuid}&thumbnail=240x240`);
      return;
    }
    if (c.startsWith("js:")) {
      push(`https://play.js13kgames.com/${c.slice(3)}`);
      return;
    }
    if (c.startsWith("wd:")) {
      const sub = c.slice(3); // e.g. "15/22"
      push(`https://silversecond.com/WolfRPGEditor/Contest/Entry${sub}.jpg`);
      push(`https://silversecond.com/WolfRPGEditor/Contest/Entry${sub}_mini.jpg`);
      return;
    }
    if (c.startsWith("fr:")) {
      const [fid, qh] = c.slice(3).split("?");
      if (fid && qh) {
        push(`https://fpiccdn.com/${fid}/w250/h190/mcrop/ejpg/?${qh}`);
      }
      return;
    }
    if (c.startsWith("igf:")) {
      const rest = c.slice(4); // e.g. "2024/94f6..._450.jpg"
      const sl = rest.indexOf("/");
      if (sl > 0) {
        const yr = rest.slice(0, sl);
        const fn = rest.slice(sl + 1);
        if (sz === "hero" && fn.endsWith("_450.jpg")) {
          push(`https://igf-entries.knnlab.com/${yr}/1000/${fn.slice(0, -8)}_1000.jpg`);
        }
        push(`https://igf-entries.knnlab.com/${yr}/450/${fn}`);
      }
      return;
    }
    if (c.startsWith("igfm:")) {
      push(`https://media.submit.igf.com/${c.slice(5)}`);
      return;
    }
    if (c.startsWith("ld:")) {
      push(`https://cdn.ldj.am/cover/${c.slice(3)}`);
      return;
    }
    if (c.startsWith("yt:")) {
      const vid = c.slice(3);
      push(`https://i.ytimg.com/vi/${vid}/hqdefault.jpg`);
      push(`https://i.ytimg.com/vi/${vid}/mqdefault.jpg`);
      return;
    }
    if (c.startsWith("https://")) {
      push(c);
    }
  };

  expandOne(code, size);
  if (backupCode && backupCode !== code) expandOne(backupCode, size);
  return out;
}

export function coverUrl(code, size = "card") {
  const cands = coverUrlCandidates(code, size);
  return cands.length ? cands[0] : null;
}

export function fallbackCoverUrl(code, size = "card", backupCode = null) {
  const cands = coverUrlCandidates(code, size, backupCode);
  return cands.length > 1 ? cands.slice(1).join("|") : "";
}

export function isPortraitHint(code) {
  if (!code) return false;
  return code.startsWith("ig:") || code.startsWith("vn:") || code.startsWith("ns:") || code.startsWith("nsi:") || code.startsWith("if:");
}

export function coverMediaRole(code) {
  if (!code || code === "nsfw") return null;
  if (code.startsWith("igs:") || code.startsWith("vs:") || code.startsWith("th:")) return "作品截图";
  if (code.startsWith("igf:") || code.startsWith("igfm:") || code.startsWith("js:") || code.startsWith("wd:") || code.startsWith("fr:") || code.startsWith("ld:") || code.startsWith("yt:")) {
    return "归档配图";
  }
  return null;
}

export function iconUrl(code) {
  if (!code) return null;
  if (code.startsWith("si:")) {
    const [, appid, hash] = code.split(":");
    if (appid && hash) {
      return `https://media.fastly.steamstatic.com/steamcommunity/public/images/apps/${appid}/${hash}.jpg`;
    }
  }
  if (code.startsWith("ns:")) {
    return `https://atum-img-lp1.cdn.nintendo.net/i/c/${code.slice(3)}_128`;
  }
  return null;
}

export function entityMediaCandidates(code) {
  if (!code || typeof code !== "string") return [];
  if (code.startsWith("wmt:")) {
    const rel = code.slice(4);
    const fn = rel.slice(rel.lastIndexOf("/") + 1);
    if (!fn) return [];
    return [
      `https://thumb.wikimedia.org/wikipedia/commons/thumb/${rel}/250px-${fn}`,
      `https://upload.wikimedia.org/wikipedia/commons/${rel}`,
    ];
  }
  if (code.startsWith("wmo:")) {
    const rel = code.slice(4);
    return rel ? [`https://upload.wikimedia.org/wikipedia/commons/${rel}`] : [];
  }
  if (code.startsWith("igl:")) {
    const id = code.slice(4);
    return id ? [`https://images.igdb.com/igdb/image/upload/t_logo_med/${id}.png`] : [];
  }
  return [];
}

export function monogramText(title) {
  const clean = (title || "").replace(/^[《「『"'\s]+/, "").trim();
  if (!clean) return "G";
  const first = [...clean][0];
  if (/[\u4e00-\u9fff\u3040-\u30ff]/.test(first)) return first;
  const words = clean.split(/[\s:：\-–—]+/).filter(Boolean);
  if (words.length >= 2 && /^[A-Za-z0-9]/.test(words[0]) && /^[A-Za-z0-9]/.test(words[1])) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}
