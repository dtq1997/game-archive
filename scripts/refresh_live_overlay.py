#!/usr/bin/env python3
"""Cloud-Safe Extensible Live Dynamic Overlay Collector for Game Archive.

Designed to run autonomously in GitHub Actions (zero local Mac load, zero home/campus IP usage,
zero Steam account / cookie / API key credentials). Uses strictly public, anonymous batch APIs
with persistent keep-alive connections, polite pacing, and automatic fallback to cached state.

Outputs:
  - data/live.json : Compact dynamic overlay hot-merged at runtime by assets/app.js
  - <state-file>   : Rolling cache & observed minimum price ledger (stored on orphan branch live-data)

Extensible Architecture:
  To add a new live dynamic indicator in the future (e.g. ProtonDB tier, HLTB hours, OpenCritic
  recommend %, Steam peak CCU), implement a `collect_<name>(ctx, state)` function that populates
  `ctx.work_metrics[work_id]["<field>"]` or `ctx.steam_extra[appid]`, and register a `ProviderSpec`
  in `PROVIDERS` below.
"""
from __future__ import annotations

import argparse
from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import http.client
import json
from pathlib import Path
import re
import ssl
import sys
import time
from typing import Callable
import urllib.error
import urllib.parse
import urllib.request

try:
    import certifi
    SSL_CTX = ssl.create_default_context(cafile=certifi.where())
except Exception:
    SSL_CTX = ssl.create_default_context()

REPO_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = REPO_ROOT / "data"
DEFAULT_OUT = DATA_DIR / "live.json"
DEFAULT_STATE = REPO_ROOT / ".cache" / "live_state.json"

CST = timezone(timedelta(hours=8))
BOT_UA = "GameArchiveLiveSync/1.0 (+https://dtq1997.github.io/game-archive/)"
STEAM_UA = "Mozilla/5.0 (compatible; GameArchiveLiveSync/1.0)"

FORBIDDEN_PATTERNS = [
    re.compile(r"7656119\d{10}"),
    re.compile(r"\b130107741\b"),
    re.compile(r"\b1626623696\b"),
    re.compile(r"576ab9d8ac03b034"),
    re.compile(r"gho_[A-Za-z0-9_]+"),
    re.compile(r"/Users/[A-Za-z0-9._-]+"),
]

SCORE_100_RE = re.compile(r"^(\d{1,3})\s*/\s*100$")
STEAM_URL_APPID_RE = re.compile(r"store\.steampowered\.com/app/(\d+)")
IGDB_SLUG_RE = re.compile(r"igdb\.com/games/([a-z0-9_-]+)", flags=re.I)


def now_iso() -> str:
    return datetime.now(CST).isoformat(timespec="seconds")


def hours_since(iso_str: str | None) -> float:
    if not iso_str:
        return 1e9
    try:
        dt = datetime.fromisoformat(iso_str)
        return (datetime.now(CST) - dt).total_seconds() / 3600.0
    except Exception:
        return 1e9


@dataclass
class TargetGraph:
    """In-memory index of all public entities and external IDs in data/."""
    all_steam_appids: list[int]
    baseline_st_code: dict[int, int]
    awarded_unowned_work_appids: set[int]
    awarded_unowned_addon_appids: set[int]
    steam_to_works: dict[int, list[str]]
    wikidata_to_works: dict[str, list[str]]
    igdb_slug_to_works: dict[str, list[str]]
    gog_to_works: dict[str, list[str]]
    epic_to_works: dict[str, list[str]]
    vndb_to_works: dict[str, list[str]]
    awarded_vndb_ids: set[str]


def load_target_graph(data_dir: Path) -> TargetGraph:
    cat = json.loads((data_dir / "catalog.json").read_text(encoding="utf-8"))
    addons = json.loads((data_dir / "addons.json").read_text(encoding="utf-8"))

    baseline_st_code: dict[int, int] = {}
    awarded_work_ids: set[str] = set()
    awarded_unowned_work_appids: set[int] = set()
    awarded_unowned_addon_appids: set[int] = set()
    steam_to_works: dict[int, list[str]] = defaultdict(list)
    wikidata_to_works: dict[str, list[str]] = defaultdict(list)
    igdb_slug_to_works: dict[str, list[str]] = defaultdict(list)
    gog_to_works: dict[str, list[str]] = defaultdict(list)
    epic_to_works: dict[str, list[str]] = defaultdict(list)
    vndb_to_works: dict[str, list[str]] = defaultdict(list)

    all_aids: set[int] = set()

    for row in cat.get("works", []):
        wid = row[0]
        noms = row[10] or 0
        vers = row[11] or []
        st = row[16]
        if noms > 0:
            awarded_work_ids.add(wid)
        if st and st[0]:
            aid = int(st[0])
            all_aids.add(aid)
            baseline_st_code[aid] = int(st[1] or 1)
            if wid not in steam_to_works[aid]:
                steam_to_works[aid].append(wid)
            owned_steam = any(v[0] == "steam" and v[8] == "owned" for v in vers)
            if noms > 0 and not owned_steam:
                awarded_unowned_work_appids.add(aid)

    for ad in addons.get("items", []):
        # [0:extId, 1:store, 2:kind, 3:name, 4:secName, 5:year, 6:saleCode, 7:ownSt, 8:acqAt, 9:parentWid, ...]
        if ad[1] == "steam" and str(ad[0]).isdigit():
            aid = int(ad[0])
            all_aids.add(aid)
            baseline_st_code.setdefault(aid, int(ad[6] or 1))
            parent_wid = ad[9]
            own_st = ad[7]
            if parent_wid in awarded_work_ids and own_st != "owned" and ad[2] in {"dlc_substantive", "soundtrack"}:
                awarded_unowned_addon_appids.add(aid)

    # Also index specialist VN IDs from data/vn/*.json
    vn_dir = data_dir / "vn"
    if vn_dir.is_dir():
        for vf in sorted(vn_dir.glob("*.json")):
            for row in json.loads(vf.read_text(encoding="utf-8")):
                wid = row[0]
                if wid.startswith("work:vndb-v"):
                    vid = wid.removeprefix("work:vndb-")
                    vndb_to_works[vid].append(wid)

    # Index external_id_map & secondary Steam offer AppIDs from detail shards
    shards_dir = data_dir / "works"
    for sf in sorted(shards_dir.glob("*.json")):
        bucket = json.loads(sf.read_text(encoding="utf-8"))
        for wid, d in bucket.items():
            for prov, eid, eurl in (d.get("ext") or ()):
                if prov == "steam_app" and str(eid).isdigit():
                    aid = int(eid)
                    all_aids.add(aid)
                    if wid not in steam_to_works[aid]:
                        steam_to_works[aid].append(wid)
                elif prov == "wikidata" and str(eid).startswith("Q"):
                    if wid not in wikidata_to_works[eid]:
                        wikidata_to_works[eid].append(wid)
                elif prov == "igdb" and eurl:
                    m = IGDB_SLUG_RE.search(eurl)
                    if m:
                        slug = m.group(1).lower()
                        if wid not in igdb_slug_to_works[slug]:
                            igdb_slug_to_works[slug].append(wid)
                elif prov == "gog" and eid:
                    if wid not in gog_to_works[str(eid)]:
                        gog_to_works[str(eid)].append(wid)
                elif prov == "epic" and eid:
                    if wid not in epic_to_works[str(eid)]:
                        epic_to_works[str(eid)].append(wid)
                elif prov == "vndb" and str(eid).startswith("v"):
                    if wid not in vndb_to_works[str(eid)]:
                        vndb_to_works[str(eid)].append(wid)

            for off in (d.get("offers") or ()):
                if off.get("store") == "steam" and off.get("url"):
                    m = STEAM_URL_APPID_RE.search(off["url"])
                    if m:
                        aid = int(m.group(1))
                        all_aids.add(aid)
                        sale_lbl = off.get("sale")
                        st_c = {"live": 1, "delisted": 2, "upcoming": 3, "cn_locked": 4}.get(sale_lbl, 1)
                        baseline_st_code.setdefault(aid, st_c)

    awarded_vndb_ids = {
        vid for vid, wids in vndb_to_works.items()
        if any(w in awarded_work_ids for w in wids)
    }

    return TargetGraph(
        all_steam_appids=sorted(all_aids),
        baseline_st_code=baseline_st_code,
        awarded_unowned_work_appids=awarded_unowned_work_appids,
        awarded_unowned_addon_appids=awarded_unowned_addon_appids,
        steam_to_works=steam_to_works,
        wikidata_to_works=wikidata_to_works,
        igdb_slug_to_works=igdb_slug_to_works,
        gog_to_works=gog_to_works,
        epic_to_works=epic_to_works,
        vndb_to_works=vndb_to_works,
        awarded_vndb_ids=awarded_vndb_ids,
    )


# ---------------------------------------------------------------------------
# Provider 1: Steam Storefront Batch Collector (Prices, Discounts, Status, Reviews, Deck)
# ---------------------------------------------------------------------------

def _extract_steam_price(it: dict, cur_code: int) -> tuple[int, int, int, int, int]:
    """Extract strict standalone (or bundle-only fallback) price & active timed discount.
    Returns (cur, final_cents, orig_cents, disc_pct, end_ts)
      cur: 0=Free, 1=CNY (¥), 2=USD ($), 3=No standalone price
    """
    if it.get("is_free"):
        return (0, 0, 0, 0, 0)
    pos = it.get("purchase_options") or []
    bpo = it.get("best_purchase_option")
    if bpo and not pos:
        pos = [bpo]

    standalone = [
        po for po in pos
        if po.get("packageid") and not po.get("bundleid")
        and int(po.get("included_game_count") or 0) <= 1
        and po.get("final_price_in_cents") is not None
    ]
    if not standalone:
        standalone = [
            po for po in pos
            if po.get("packageid") and not po.get("bundleid")
            and po.get("final_price_in_cents") is not None
        ]

    chosen = None
    if standalone:
        chosen = min(standalone, key=lambda po: int(po["final_price_in_cents"]))
    elif bpo and bpo.get("final_price_in_cents") is not None:
        chosen = bpo

    if not chosen:
        return (3, 0, 0, 0, 0)

    final_c = int(chosen["final_price_in_cents"])
    if final_c <= 0:
        return (0, 0, 0, 0, 0)

    active_discs = chosen.get("active_discounts") or []
    disc_pct = int(chosen.get("discount_pct") or 0)
    orig_c = int(chosen.get("original_price_in_cents") or 0)

    # Never report permanent multi-item bundle discounts that lack a timed sale as active discounts
    if chosen.get("bundleid") and not active_discs:
        disc_pct = 0
        orig_c = 0

    end_ts = 0
    if disc_pct > 0 and active_discs:
        ends = [int(ad["discount_end_date"]) for ad in active_discs if ad.get("discount_end_date")]
        end_ts = min(ends) if ends else 0

    if disc_pct <= 0 or orig_c <= final_c:
        disc_pct = 0
        orig_c = 0
        end_ts = 0

    return (cur_code, final_c, orig_c, disc_pct, end_ts)


def _classify_region_item(it: dict | None) -> str:
    if not it or not it.get("visible"):
        return "missing"
    rel = it.get("release") or {}
    if rel.get("is_coming_soon"):
        return "upcoming"
    if it.get("best_purchase_option") or it.get("purchase_options") or it.get("is_free"):
        return "live"
    return "delisted"


class SteamKeepAliveClient:
    """Single-socket HTTPS keep-alive batch client for api.steampowered.com."""
    def __init__(self) -> None:
        self.conn: http.client.HTTPSConnection | None = None

    def _connect(self) -> http.client.HTTPSConnection:
        if self.conn is None:
            self.conn = http.client.HTTPSConnection("api.steampowered.com", timeout=25, context=SSL_CTX)
        return self.conn

    def reset(self) -> None:
        if self.conn is not None:
            try:
                self.conn.close()
            except Exception:
                pass
            self.conn = None

    def fetch_batch(self, appids: list[int], cc: str) -> dict[int, dict] | None:
        payload = {
            "ids": [{"appid": int(a)} for a in appids],
            "context": {
                "language": "schinese" if cc == "CN" else "english",
                "country_code": cc,
                "steam_realm": 1,
            },
            "data_request": {
                "include_release": True,
                "include_platforms": True,
                "include_reviews": True,
                "include_all_purchase_options": True,
            },
        }
        qs = urllib.parse.urlencode({"input_json": json.dumps(payload, separators=(",", ":"))})
        path = f"/IStoreBrowseService/GetItems/v1/?{qs}"

        for attempt in range(4):
            try:
                conn = self._connect()
                conn.request("GET", path, headers={
                    "User-Agent": STEAM_UA,
                    "Accept": "application/json",
                    "Connection": "keep-alive",
                })
                resp = conn.getresponse()
                raw = resp.read()
                if resp.status == 200:
                    data = json.loads(raw.decode("utf-8", errors="replace"))
                    out: dict[int, dict] = {}
                    for it in data.get("response", {}).get("store_items", []):
                        aid = it.get("appid")
                        if aid:
                            out[int(aid)] = it
                    return out
                self.reset()
                if resp.status in {429, 500, 502, 503, 504}:
                    wait_s = 2.5 * (2 ** attempt)
                    print(f"  [steam] HTTP {resp.status} ({cc}), backing off {wait_s:.1f}s...", flush=True)
                    time.sleep(wait_s)
                    continue
                print(f"  [steam] Unexpected HTTP {resp.status} ({cc}), skipping batch", flush=True)
                return None
            except Exception as exc:
                self.reset()
                if attempt < 3:
                    time.sleep(1.2 * (attempt + 1))
                else:
                    print(f"  [steam] Network error ({cc}): {exc}", flush=True)
        return None


def collect_steam_store(targets: TargetGraph, state: dict, batch_size: int = 220, pace_sec: float = 0.55) -> tuple[dict[str, list], dict]:
    prev_steam: dict[str, list] = state.get("steam", {})
    price_lows: dict[str, dict] = state.setdefault("price_lows", {})
    cs_top_deals: set[str] = set(state.get("cheapshark_top_deals", []))

    appids = targets.all_steam_appids
    client = SteamKeepAliveClient()
    cn_items: dict[int, dict] = {}
    failed_cn_aids: set[int] = set()

    total_batches = (len(appids) + batch_size - 1) // batch_size
    t0 = time.time()
    print(f"[steam_store] Scanning {len(appids)} Steam AppIDs in {total_batches} CN batches...", flush=True)

    for b_idx in range(0, len(appids), batch_size):
        chunk = appids[b_idx:b_idx + batch_size]
        res = client.fetch_batch(chunk, "CN")
        if res is None:
            failed_cn_aids.update(chunk)
        else:
            cn_items.update(res)
        step = b_idx // batch_size + 1
        if step % 50 == 0 or step == total_batches:
            print(f"  [steam CN] {step}/{total_batches} batches ({time.time() - t0:.1f}s)", flush=True)
        time.sleep(pace_sec)

    # Only query US region for AppIDs that were omitted/invisible in CN (locks, adult-only, delisted)
    need_us = [
        aid for aid in appids
        if aid not in failed_cn_aids and _classify_region_item(cn_items.get(aid)) == "missing"
    ]
    us_items: dict[int, dict] = {}
    us_batches = (len(need_us) + batch_size - 1) // batch_size
    if need_us:
        print(f"[steam_store] Checking {len(need_us)} CN-missing AppIDs in {us_batches} US batches...", flush=True)
        for b_idx in range(0, len(need_us), batch_size):
            chunk = need_us[b_idx:b_idx + batch_size]
            res = client.fetch_batch(chunk, "US")
            if res is not None:
                us_items.update(res)
            time.sleep(pace_sec)
    client.reset()

    today_str = datetime.now(CST).strftime("%Y-%m-%d")
    live_steam: dict[str, list] = {}
    on_sale_count = 0

    for aid in appids:
        k = str(aid)
        if aid in failed_cn_aids:
            if k in prev_steam:
                live_steam[k] = prev_steam[k]
            continue

        cn_it = cn_items.get(aid)
        cn_cls = _classify_region_item(cn_it)
        active_it = cn_it
        cur_code = 1  # CNY

        if cn_cls == "live":
            st_code = 1
        elif cn_cls == "upcoming":
            st_code = 3
        elif cn_cls == "delisted":
            st_code = 2
        else:
            us_it = us_items.get(aid)
            us_cls = _classify_region_item(us_it)
            if us_cls == "live":
                st_code = 4  # cn_locked
                active_it = us_it
                cur_code = 2  # USD
            elif us_cls == "upcoming":
                st_code = 3
                active_it = us_it
                cur_code = 2
            elif us_cls == "delisted":
                st_code = 2
                active_it = us_it
                cur_code = 2
            else:
                # Omitted from both anonymous CN & US GetItems (e.g. Adult-Only descriptor 3):
                # preserve static verified st_code instead of falsely marking delisted!
                st_code = targets.baseline_st_code.get(aid, 1)
                if k in prev_steam:
                    live_steam[k] = prev_steam[k]
                    continue

        cur, final_c, orig_c, disc_pct, end_ts = (3, 0, 0, 0, 0)
        spct = 0
        scnt = 0
        deck_code = 0

        if active_it:
            if st_code in {1, 4}:
                cur, final_c, orig_c, disc_pct, end_ts = _extract_steam_price(active_it, cur_code)
            rev = (active_it.get("reviews") or {}).get("summary_filtered") or {}
            if rev.get("review_count"):
                scnt = int(rev["review_count"])
                spct = int(rev.get("percent_positive") or 0)
            plats = active_it.get("platforms") or {}
            dc = int(plats.get("steam_deck_compat_category") or 0)
            if dc == 3:
                deck_code = 2  # verified
            elif dc == 2:
                deck_code = 1  # playable

        # Update rolling minimum price ledger & detect verified historical/rolling lows
        low_flag = 0
        if cur in {1, 2} and final_c > 0:
            cur_key = "cn" if cur == 1 else "us"
            rec = price_lows.get(k)
            if not rec:
                rec = {"first": today_str}
                price_lows[k] = rec
            prev_min = rec.get(cur_key)
            max_key = f"{cur_key}_max"
            prev_max = max(rec.get(max_key, 0), orig_c, final_c)
            rec[max_key] = prev_max
            if prev_min is None or final_c < prev_min:
                rec[cur_key] = final_c
            # Mark low_flag=1 when discounted and either matches observed historical low below prior higher price,
            # or verified top deal in CheapShark
            if disc_pct > 0:
                if (prev_min is not None and final_c <= prev_min and prev_max > final_c) or (k in cs_top_deals):
                    low_flag = 1

        if disc_pct > 0:
            on_sale_count += 1

        # Compact trailing-zero-stripped tuple:
        # [0:st_code, 1:cur, 2:final_cents, 3:spct, 4:scnt, 5:deck_code, 6:orig_cents, 7:disc_pct, 8:end_ts, 9:low_flag]
        row = [st_code, cur, final_c, spct, scnt, deck_code, orig_c, disc_pct, end_ts, low_flag]
        while len(row) > 3 and row[-1] == 0:
            row.pop()
        live_steam[k] = row

    state["steam"] = live_steam
    meta = {
        "updated_at": now_iso(),
        "checked": len(live_steam),
        "on_sale": on_sale_count,
    }
    return live_steam, meta


# ---------------------------------------------------------------------------
# Provider 2: Wikidata Official SPARQL Collector (Live Metacritic & OpenCritic /100)
# ---------------------------------------------------------------------------

def collect_wikidata_critics(targets: TargetGraph, state: dict, force: bool = False) -> tuple[dict[str, dict], dict]:
    cached_meta = state.get("wikidata_meta") or {}
    if not force and hours_since(cached_meta.get("updated_at")) < 20.0 and state.get("wikidata_critics"):
        print("[wikidata_critics] Using fresh <20h state cache", flush=True)
        return state["wikidata_critics"], cached_meta

    sparql = """
SELECT ?item ?steam ?igdb ?gog ?epic ?revCode ?score ?plat WHERE {
  ?item p:P444 ?stmt .
  ?stmt ps:P444 ?score ;
        pq:P447 ?rev .
  VALUES (?rev ?revCode) { (wd:Q150248 "mc") (wd:Q21039459 "oc") }
  OPTIONAL { ?stmt pq:P400 ?plat }
  OPTIONAL { ?item wdt:P1733 ?steam }
  OPTIONAL { ?item wdt:P5794 ?igdb }
  OPTIONAL { ?item wdt:P2725 ?gog }
  OPTIONAL { ?item wdt:P6278 ?epic }
}
"""
    url = "https://query.wikidata.org/sparql?" + urllib.parse.urlencode({"query": sparql, "format": "json"})
    print("[wikidata_critics] Querying Wikidata SPARQL for live Metacritic & OpenCritic scores...", flush=True)
    try:
        req = urllib.request.Request(url, headers={"User-Agent": BOT_UA, "Accept": "application/json"})
        with urllib.request.urlopen(req, context=SSL_CTX, timeout=50) as resp:
            payload = json.loads(resp.read().decode("utf-8", errors="replace"))
    except Exception as exc:
        print(f"  [wikidata_critics] Warning: {exc}; falling back to cached state", flush=True)
        return state.get("wikidata_critics", {}), cached_meta

    # Aggregate candidate scores per (wid, revCode), preferring PC (Q16338) when platform-qualified
    cand_scores: dict[tuple[str, str], list[tuple[int, int]]] = defaultdict(list)
    for b in payload.get("results", {}).get("bindings", []):
        raw_sc = b.get("score", {}).get("value", "").strip()
        m = SCORE_100_RE.match(raw_sc)
        if not m:
            continue
        val = int(m.group(1))
        if not (1 <= val <= 100):
            continue
        rev_code = b["revCode"]["value"]
        plat_qid = b.get("plat", {}).get("value", "").rsplit("/", 1)[-1]
        prio = 0 if plat_qid == "Q16338" else (1 if not plat_qid else 2)

        matched_wids: set[str] = set()
        qid = b.get("item", {}).get("value", "").rsplit("/", 1)[-1]
        if qid in targets.wikidata_to_works:
            matched_wids.update(targets.wikidata_to_works[qid])
        st_v = b.get("steam", {}).get("value", "")
        if st_v.isdigit() and int(st_v) in targets.steam_to_works:
            matched_wids.update(targets.steam_to_works[int(st_v)])
        ig_v = b.get("igdb", {}).get("value", "").lower()
        if ig_v and ig_v in targets.igdb_slug_to_works:
            matched_wids.update(targets.igdb_slug_to_works[ig_v])
        gog_v = b.get("gog", {}).get("value", "")
        if gog_v and gog_v in targets.gog_to_works:
            matched_wids.update(targets.gog_to_works[gog_v])
        ep_v = b.get("epic", {}).get("value", "")
        if ep_v and ep_v in targets.epic_to_works:
            matched_wids.update(targets.epic_to_works[ep_v])

        for wid in matched_wids:
            cand_scores[(wid, rev_code)].append((prio, val))

    out: dict[str, dict] = defaultdict(dict)
    mc_cnt = 0
    oc_cnt = 0
    for (wid, rev_code), pairs in cand_scores.items():
        best_prio = min(p for p, _ in pairs)
        best_vals = sorted(v for p, v in pairs if p == best_prio)
        chosen_val = best_vals[len(best_vals) // 2]
        out[wid][rev_code] = chosen_val
        if rev_code == "mc":
            mc_cnt += 1
        else:
            oc_cnt += 1

    clean_out = dict(out)
    meta = {"updated_at": now_iso(), "mc": mc_cnt, "oc": oc_cnt}
    state["wikidata_critics"] = clean_out
    state["wikidata_meta"] = meta
    print(f"  [wikidata_critics] Mapped mc={mc_cnt}, oc={oc_cnt}", flush=True)
    return clean_out, meta


# ---------------------------------------------------------------------------
# Provider 3: CheapShark Steam Storefront Feed (Supplemental MC + Top Deal Signals)
# ---------------------------------------------------------------------------

def collect_cheapshark_deals(targets: TargetGraph, state: dict, force: bool = False) -> tuple[dict[str, int], set[str], dict]:
    cached_meta = state.get("cheapshark_meta") or {}
    if not force and hours_since(cached_meta.get("updated_at")) < 6.0 and "cheapshark_mc" in state:
        print("[cheapshark_deals] Using fresh <6h state cache", flush=True)
        return state["cheapshark_mc"], set(state.get("cheapshark_top_deals", [])), cached_meta

    mc_by_wid: dict[str, int] = dict(state.get("cheapshark_mc") or {})
    top_deals: set[str] = set()
    print("[cheapshark_deals] Fetching active Steam deals & Metacritic storefront scores...", flush=True)

    for page in range(20):
        url = f"https://www.cheapshark.com/api/1.0/deals?storeID=1&onSale=1&pageSize=60&pageNumber={page}"
        try:
            req = urllib.request.Request(url, headers={"User-Agent": BOT_UA, "Accept": "application/json"})
            with urllib.request.urlopen(req, context=SSL_CTX, timeout=20) as resp:
                items = json.loads(resp.read().decode("utf-8", errors="replace"))
        except Exception as exc:
            print(f"  [cheapshark_deals] Stopped at page {page}: {exc}", flush=True)
            break
        if not items:
            break
        for it in items:
            aid_s = str(it.get("steamAppID") or "")
            if not aid_s.isdigit():
                continue
            aid = int(aid_s)
            mc_s = str(it.get("metacriticScore") or "0")
            if mc_s.isdigit() and 1 <= int(mc_s) <= 100:
                mc_v = int(mc_s)
                for wid in targets.steam_to_works.get(aid, ()):
                    mc_by_wid[wid] = mc_v
            try:
                if float(it.get("dealRating") or 0) >= 9.8:
                    top_deals.add(aid_s)
            except Exception:
                pass
        if len(items) < 60:
            break
        time.sleep(0.4)

    meta = {"updated_at": now_iso(), "mc_cached": len(mc_by_wid), "top_deals": len(top_deals)}
    state["cheapshark_mc"] = mc_by_wid
    state["cheapshark_top_deals"] = sorted(top_deals)
    state["cheapshark_meta"] = meta
    print(f"  [cheapshark_deals] mc_cached={len(mc_by_wid)}, top_deals={len(top_deals)}", flush=True)
    return mc_by_wid, top_deals, meta


# ---------------------------------------------------------------------------
# Provider 4: VNDB Official Kana API (Live VN Ratings & Votecounts)
# ---------------------------------------------------------------------------

def collect_vndb_ratings(targets: TargetGraph, state: dict, force: bool = False) -> tuple[dict[str, list[int]], dict]:
    cached_meta = state.get("vndb_meta") or {}
    if not force and hours_since(cached_meta.get("updated_at")) < 20.0 and state.get("vndb_ratings"):
        print("[vndb_ratings] Using fresh <20h state cache", flush=True)
        return state["vndb_ratings"], cached_meta

    print("[vndb_ratings] Querying VNDB Kana API for live ratings (votecount>=15 & rating>=70 + awarded VNs)...", flush=True)
    out: dict[str, list[int]] = dict(state.get("vndb_ratings") or {})
    matched = 0

    for page in range(1, 45):
        body = json.dumps({
            "filters": ["and", ["votecount", ">=", 15], ["rating", ">=", 70]],
            "fields": "id,rating,votecount",
            "sort": "votecount",
            "reverse": True,
            "results": 100,
            "page": page,
        }).encode("utf-8")
        try:
            req = urllib.request.Request(
                "https://api.vndb.org/kana/vn",
                data=body,
                headers={"User-Agent": BOT_UA, "Content-Type": "application/json", "Accept": "application/json"},
            )
            with urllib.request.urlopen(req, context=SSL_CTX, timeout=25) as resp:
                data = json.loads(resp.read().decode("utf-8", errors="replace"))
        except Exception as exc:
            print(f"  [vndb_ratings] Warning on page {page}: {exc}", flush=True)
            break

        for r in data.get("results", []):
            vid = r.get("id")
            rat = r.get("rating")
            vc = int(r.get("votecount") or 0)
            if vid and rat is not None and vid in targets.vndb_to_works:
                rat_1000 = int(round(float(rat) * 10))
                for wid in targets.vndb_to_works[vid]:
                    out[wid] = [rat_1000, vc]
                    matched += 1
        if not data.get("more"):
            break
        time.sleep(0.55)

    # Also refresh any awarded VNs not already covered above
    missing_awarded = sorted(vid for vid in targets.awarded_vndb_ids if all(w not in out for w in targets.vndb_to_works.get(vid, ())))
    for idx in range(0, len(missing_awarded), 50):
        chunk = missing_awarded[idx:idx + 50]
        flt = ["id", "=", chunk[0]] if len(chunk) == 1 else ["or", *[["id", "=", v] for v in chunk]]
        body = json.dumps({"filters": flt, "fields": "id,rating,votecount", "results": 100}).encode("utf-8")
        try:
            req = urllib.request.Request(
                "https://api.vndb.org/kana/vn",
                data=body,
                headers={"User-Agent": BOT_UA, "Content-Type": "application/json", "Accept": "application/json"},
            )
            with urllib.request.urlopen(req, context=SSL_CTX, timeout=25) as resp:
                data = json.loads(resp.read().decode("utf-8", errors="replace"))
            for r in data.get("results", []):
                vid = r.get("id")
                rat = r.get("rating")
                vc = int(r.get("votecount") or 0)
                if vid and rat is not None:
                    rat_1000 = int(round(float(rat) * 10))
                    for wid in targets.vndb_to_works.get(vid, ()):
                        out[wid] = [rat_1000, vc]
        except Exception:
            break
        time.sleep(0.55)

    meta = {"updated_at": now_iso(), "works": len(out)}
    state["vndb_ratings"] = out
    state["vndb_meta"] = meta
    print(f"  [vndb_ratings] Updated {len(out)} VN works", flush=True)
    return out, meta


# ---------------------------------------------------------------------------
# Orchestrator & Privacy Guard
# ---------------------------------------------------------------------------

def privacy_audit(text: str) -> None:
    for pat in FORBIDDEN_PATTERNS:
        m = pat.search(text)
        if m:
            raise RuntimeError(f"PRIVACY GUARD FAILED in live.json: matched {m.group(0)!r}")


def build_live_overlay(data_dir: Path, out_path: Path, state_path: Path, force_all: bool = False) -> dict:
    targets = load_target_graph(data_dir)
    state: dict = {}
    if state_path.is_file():
        try:
            state = json.loads(state_path.read_text(encoding="utf-8"))
        except Exception as exc:
            print(f"[warn] Could not parse existing state {state_path}: {exc}", flush=True)

    # 1. Run CheapShark first so top-deal signals feed into Steam low_flag
    cs_mc, _, cs_meta = collect_cheapshark_deals(targets, state, force=force_all)
    # 2. Run Wikidata SPARQL critic scores (Metacritic + OpenCritic)
    wd_critics, wd_meta = collect_wikidata_critics(targets, state, force=force_all)
    # 3. Run VNDB live ratings
    vn_map, vn_meta = collect_vndb_ratings(targets, state, force=force_all)
    # 4. Run full Steam batch storefront scan (prices, discounts, end_ts, 4-state, reviews, Deck)
    live_steam, st_meta = collect_steam_store(targets, state)

    # Merge work-level extensible dynamic metrics
    works_overlay: dict[str, dict] = defaultdict(dict)
    for wid, mc_val in cs_mc.items():
        works_overlay[wid]["mc"] = mc_val
    for wid, d in wd_critics.items():
        if "mc" in d:
            works_overlay[wid]["mc"] = d["mc"]
        if "oc" in d:
            works_overlay[wid]["oc"] = d["oc"]
    for wid, (vn_r, vn_v) in vn_map.items():
        works_overlay[wid]["vn"] = vn_r
        works_overlay[wid]["vnv"] = vn_v

    now_ts = int(time.time())
    aw_unowned_works_sale = sum(
        1 for aid in targets.awarded_unowned_work_appids
        if len(live_steam.get(str(aid), ())) >= 8
        and live_steam[str(aid)][7] > 0
        and (len(live_steam[str(aid)]) < 9 or live_steam[str(aid)][8] == 0 or live_steam[str(aid)][8] > now_ts)
    )
    aw_unowned_addons_sale = sum(
        1 for aid in targets.awarded_unowned_addon_appids
        if len(live_steam.get(str(aid), ())) >= 8
        and live_steam[str(aid)][7] > 0
        and (len(live_steam[str(aid)]) < 9 or live_steam[str(aid)][8] == 0 or live_steam[str(aid)][8] > now_ts)
    )

    payload = {
        "v": 1,
        "updated_at": now_iso(),
        "stats": {
            "steam_checked": st_meta["checked"],
            "steam_on_sale": st_meta["on_sale"],
            "awarded_unowned_works_on_sale": aw_unowned_works_sale,
            "awarded_unowned_addons_on_sale": aw_unowned_addons_sale,
            "live_mc": sum(1 for v in works_overlay.values() if "mc" in v),
            "live_oc": sum(1 for v in works_overlay.values() if "oc" in v),
            "live_vndb": sum(1 for v in works_overlay.values() if "vn" in v),
        },
        "providers": {
            "steam_store": st_meta.get("updated_at"),
            "wikidata_critics": wd_meta.get("updated_at"),
            "cheapshark_deals": cs_meta.get("updated_at"),
            "vndb_ratings": vn_meta.get("updated_at"),
        },
        "steam": live_steam,
        "works": dict(works_overlay),
    }

    out_txt = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    privacy_audit(out_txt)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(out_txt, encoding="utf-8")

    state_path.parent.mkdir(parents=True, exist_ok=True)
    state_path.write_text(json.dumps(state, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    print("Live overlay build COMPLETE:", json.dumps(payload["stats"], ensure_ascii=False), flush=True)
    return payload["stats"]


def main() -> int:
    ap = argparse.ArgumentParser(description="Refresh live dynamic metrics overlay (data/live.json).")
    ap.add_argument("--data-dir", type=Path, default=DATA_DIR)
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT)
    ap.add_argument("--state-file", type=Path, default=DEFAULT_STATE)
    ap.add_argument("--force-all", action="store_true", help="Ignore 6h/20h provider TTLs and refresh all sources.")
    args = ap.parse_args()
    build_live_overlay(args.data_dir, args.out, args.state_file, force_all=args.force_all)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
