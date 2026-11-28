/**
 * Expand compact CDN cover & icon codes into official HTTPS URLs (zero local image storage).
 */
export function coverUrl(code, size = "card") {
  if (!code) return null;
  if (code.startsWith("ig:")) {
    const id = code.slice(3);
    const preset = size === "hero" ? "t_cover_big_2x" : "t_cover_big";
    return `https://images.igdb.com/igdb/image/upload/${preset}/${id}.jpg`;
  }
  if (code.startsWith("st:")) {
    const appid = code.slice(3);
    return `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appid}/header.jpg`;
  }
  if (code.startsWith("ns:")) {
    const hash = code.slice(3);
    const px = size === "hero" ? "512" : "256";
    return `https://atum-img-lp1.cdn.nintendo.net/i/c/${hash}_${px}`;
  }
  if (code.startsWith("vn:")) {
    const num = code.slice(3);
    const dir = String(Number(num) % 100).padStart(2, "0");
    return `https://t.vndb.org/cv/${dir}/${num}.jpg`;
  }
  if (code.startsWith("th:")) {
    return `https://static.prod.thinkygames.com/uploads/screenshots/${code.slice(3)}`;
  }
  if (code.startsWith("https://")) return code;
  return null;
}

export function fallbackCoverUrl(code) {
  if (!code) return null;
  if (code.startsWith("st:")) {
    const appid = code.slice(3);
    return `https://cdn.akamai.steamstatic.com/steam/apps/${appid}/capsule_616x353.jpg`;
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
