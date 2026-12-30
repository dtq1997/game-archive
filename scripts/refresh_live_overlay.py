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
import gzip
import http.client
import json
import os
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
    re.compile(r"gh[opsu]_[A-Za-z0-9_]{20,}"),
    re.compile(r"/Users/[A-Za-z0-9._-]+"),
] + [
    re.compile(re.escape(tok.strip()))
    for tok in os.environ.get("EXTRA_PRIVATE_TOKENS", "").split(",")
    if len(tok.strip()) >= 5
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
    valid_oc_works: set[str]


def _load_sharded_catalog(data_dir: Path) -> dict:
    idx_p = data_dir / "catalog" / "index.json"
    if idx_p.is_file():
        idx = json.loads(idx_p.read_text(encoding="utf-8"))
        works, reach = [], []
        for rel_p in idx.get("chunks") or ():
            ch_p = data_dir.parent / rel_p if str(rel_p).startswith("data/") else data_dir / rel_p
            ch = json.loads(ch_p.read_text(encoding="utf-8"))
            works.extend(ch.get("works") or ())
            reach.extend(ch.get("reach") or ())
        out = dict(idx)
        out["works"] = works
        out["reach"] = reach
        return out
    return json.loads((data_dir / "catalog.json").read_text(encoding="utf-8"))


def _load_sharded_releases(data_dir: Path) -> dict:
    idx_p = data_dir / "releases" / "index.json"
    if idx_p.is_file():
        idx = json.loads(idx_p.read_text(encoding="utf-8"))
        items = []
        for rel_p in idx.get("shards") or ():
            sh_p = data_dir.parent / rel_p if str(rel_p).startswith("data/") else data_dir / rel_p
            sh = json.loads(sh_p.read_text(encoding="utf-8"))
            items.extend(sh.get("items") or ())
        out = dict(idx)
        out["items"] = items
        return out
    rel_p = data_dir / "releases.json"
    return json.loads(rel_p.read_text(encoding="utf-8")) if rel_p.is_file() else {"items": []}


def load_target_graph(data_dir: Path) -> TargetGraph:
    cat = _load_sharded_catalog(data_dir)
    addons_path = data_dir / "addons.json"
    addons = json.loads(addons_path.read_text(encoding="utf-8")) if addons_path.is_file() else {"items": []}
    releases = _load_sharded_releases(data_dir)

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
    now_dt = datetime.now(CST)
    cur_yr = now_dt.year
    today_ymd = now_dt.strftime("%Y-%m-%d")
    work_year_map: dict[str, int | None] = {}
    valid_oc_works: set[str] = set()

    for row in cat.get("works", []):
        wid = row[0]
        w_yr = row[3] if isinstance(row[3], int) else None
        work_year_map[wid] = w_yr
        if w_yr is not None and 2013 <= w_yr <= cur_yr:
            valid_oc_works.add(wid)
        noms = row[10] or 0
        vers = row[11] or []
        st = row[16]
        st_all = row[22] if len(row) > 22 and row[22] else ([st] if st else [])
        if noms > 0:
            awarded_work_ids.add(wid)
        owned_steam = any(v[0] == "steam" and v[8] == "owned" for v in vers)
        for s_item in st_all:
            if s_item and s_item[0]:
                aid = int(s_item[0])
                all_aids.add(aid)
                baseline_st_code.setdefault(aid, int(s_item[1] or 1))
                if wid not in steam_to_works[aid]:
                    steam_to_works[aid].append(wid)
                if noms > 0 and not owned_steam:
                    awarded_unowned_work_appids.add(aid)

    rel_kinds_list = releases.get("kinds") or ["game", "dlc_substantive", "soundtrack", "dlc_minor", "demo"]
    for rel in releases.get("items", []):
        # [0:storeCode(0=steam), 1:extId, 2:relKindCode, 3:name, ..., 6:saleCode, 7:ownCode, ..., 12:workIds]
        if rel[0] == 0 and str(rel[1]).isdigit():
            aid = int(rel[1])
            all_aids.add(aid)
            baseline_st_code.setdefault(aid, int(rel[6] or 1))
            wids = rel[12] or []
            for wid in wids:
                if wid not in steam_to_works[aid]:
                    steam_to_works[aid].append(wid)
            rk_name = rel_kinds_list[rel[2]] if 0 <= int(rel[2]) < len(rel_kinds_list) else ""
            if rk_name in {"dlc_substantive", "soundtrack"} and rel[7] != 1 and any(w in awarded_work_ids for w in wids):
                awarded_unowned_addon_appids.add(aid)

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
            has_oc_ext = False
            for prov, eid, eurl in (d.get("ext") or ()):
                if prov == "opencritic" and eid:
                    has_oc_ext = True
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

            d_date = str(d.get("date") or "").strip()[:10]
            w_yr = work_year_map.get(wid)
            if d.get("state") == "unreleased" or (d_date and len(d_date) == 10 and d_date > today_ymd):
                valid_oc_works.discard(wid)
            elif w_yr is None and has_oc_ext and not (d_date and d_date > today_ymd):
                valid_oc_works.add(wid)

            offers_d = d.get("offers") or ()
            if offers_d and wid in valid_oc_works and not has_oc_ext:
                base_offs = [o for o in offers_d if o.get("role") == "base_game"]
                if base_offs and all(o.get("sale") == "upcoming" for o in base_offs) and not any(o.get("status") == "owned" for o in base_offs):
                    valid_oc_works.discard(wid)

            for off in offers_d:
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
        valid_oc_works=valid_oc_works,
    )


# ---------------------------------------------------------------------------
# Provider 1: Steam Storefront Batch Collector (Prices, Discounts, Status, Reviews, Deck)
# ---------------------------------------------------------------------------

# Price ownership is narrower than package membership. An empty list represents
# a set with no standalone component quote. Kept identical to the Worker file.
_STEAM_OFFERS = json.loads(Path(__file__).with_name("steam_package_prices.json").read_text(encoding="utf-8"))
_PACKAGE_PRICES = _STEAM_OFFERS["prices"]


def _quotes_app(it: dict, option: dict) -> bool:
    if not option.get("packageid") or option.get("bundleid") or int(option.get("final_price_in_cents") or 0) <= 0:
        return False
    if option.get("recurrence_info") or (option.get("package_group") or "").lower() == "subscriptions":
        return False
    ids = _PACKAGE_PRICES.get(str(option["packageid"]))
    games = int(option.get("included_game_count") or 0)
    if ids is not None:
        count = _STEAM_OFFERS["multi"].get(str(option["packageid"]))
        return it.get("appid") in ids and (games == count if count else games <= len(ids))
    if it.get("type") in (4, 11):
        return games == 0
    return games <= 1 and not (it.get("type") == 0 and option.get("included_game_count") == 0)


def _app_options(it: dict):
    # A retired page may advertise another app. Exclude only the observed offers.
    ads = _STEAM_OFFERS["promotions"].get(str(it.get("appid")), ())
    for option in [it.get("best_purchase_option"), *(it.get("purchase_options") or [])]:
        if not option:
            continue
        key = f"b:{option['bundleid']}" if option.get("bundleid") else option.get("packageid")
        if key in ads:
            continue
        if it.get("type") != 4 and (option.get("package_group") or "").lower() == "codpoints":
            continue
        yield option


def _archived_test(it: dict) -> bool:
    return (it.get("appid") in _STEAM_OFFERS["archived_tests"]
            and not (it.get("release") or {}).get("steam_release_date") and not any(_app_options(it)))


def _free_item(it: dict) -> bool:
    if _archived_test(it):
        return False
    # Retired listings can keep a legacy free flag on an empty store page.
    if it.get("is_free"):
        return it.get("appid") not in _STEAM_OFFERS["retired_free"] or any(_app_options(it))
    # A Friend's Pass can start the paid client. The license is free only
    # for the specified listing, never for the full game or an EA Play grant.
    license_id = _STEAM_OFFERS["free_licenses"].get(str(it.get("appid")))
    return bool(license_id and any(
        opt.get("packageid") == license_id and opt.get("is_free_license")
        and not opt.get("free_with_master_sub_appid") and str(opt.get("final_price_in_cents")) == "0"
        for opt in _app_options(it)
    ))


def _extract_steam_price(it: dict) -> tuple[str, int, int, int, int]:
    """Extract a standalone price. A multi-game package is not an app price.
    Returns (kind, final_cents, orig_cents, disc_pct, end_ts)
      kind: 'free' | 'noprice' | 'priced'
    """
    if _free_item(it):
        return ("free", 0, 0, 0, 0)
    # Steam can list a cheaper book, subscription, upgrade or guest pass on a game page.
    # Prefer Valve's default package, then the store order. A DLC can contain zero games.
    chosen = next((po for po in _app_options(it) if _quotes_app(it, po)), None)
    if not chosen:
        return ("noprice", 0, 0, 0, 0)

    final_c = int(chosen["final_price_in_cents"])

    active_discs = chosen.get("active_discounts") or []
    disc_pct = int(chosen.get("discount_pct") or 0)
    orig_c = int(chosen.get("original_price_in_cents") or 0)

    end_ts = 0
    if disc_pct > 0 and active_discs:
        ends = [int(ad["discount_end_date"]) for ad in active_discs if ad.get("discount_end_date")]
        end_ts = min(ends) if ends else 0

    if disc_pct <= 0 or orig_c <= final_c:
        disc_pct = 0
        orig_c = 0
        end_ts = 0

    return ("priced", final_c, orig_c, disc_pct, end_ts)


def _classify_region_item(it: dict | None) -> str:
    if not it or not it.get("visible"):
        return "missing"
    if _archived_test(it):
        return "delisted"
    rel = it.get("release") or {}
    if it.get("is_coming_soon") or rel.get("is_coming_soon"):
        return "upcoming"
    if _free_item(it) or any(_app_options(it)):
        return "live"
    return "delisted"


class SteamKeepAliveClient:
    """Single-socket HTTPS keep-alive batch client for api.steampowered.com."""
    def __init__(self) -> None:
        self.conn: http.client.HTTPSConnection | None = None
        self.last_status: int | None = None
        self.consecutive_429: int = 0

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

    def fetch_batch(self, appids: list[int], cc: str, lang: str, with_meta: bool = True) -> dict[int, dict] | None:
        req_flags: dict[str, bool] = {
            "include_release": True,
            "include_all_purchase_options": True,
        }
        if with_meta:
            req_flags["include_platforms"] = True
            req_flags["include_reviews"] = True
            req_flags["include_assets"] = True
        payload = {
            "ids": [{"appid": int(a)} for a in appids],
            "context": {
                "language": lang,
                "country_code": cc,
                "steam_realm": 1,
            },
            "data_request": req_flags,
        }
        qs = urllib.parse.urlencode({"input_json": json.dumps(payload, separators=(",", ":"))})
        path = f"/IStoreBrowseService/GetItems/v1/?{qs}"

        for attempt in range(3):
            try:
                conn = self._connect()
                conn.request("GET", path, headers={
                    "User-Agent": STEAM_UA,
                    "Accept": "application/json",
                    "Connection": "keep-alive",
                })
                resp = conn.getresponse()
                raw = resp.read()
                self.last_status = resp.status
                if resp.status == 200:
                    self.consecutive_429 = 0
                    data = json.loads(raw.decode("utf-8", errors="replace"))
                    resp_obj = data.get("response") if isinstance(data, dict) else None
                    store_items = resp_obj.get("store_items") if isinstance(resp_obj, dict) else None
                    if not isinstance(store_items, list):
                        print(f"  [steam] Malformed 200 payload ({cc}), skipping batch", flush=True)
                        return None
                    out: dict[int, dict] = {}
                    for it in store_items:
                        if not isinstance(it, dict) or it.get("item_type", 0) != 0:
                            continue
                        # A region-specific denial can carry the requested id and appid=0.
                        if not it.get("appid") and not (it.get("success") == 15 and it.get("id") and it.get("visible") is False):
                            continue
                        # An alternate client may point back to the main appid. Keep the
                        # requested store ID so its options never overwrite the main row.
                        aid = int(it.get("id") or it["appid"])
                        if aid in appids:
                            out[aid] = it if aid == it.get("appid") else dict(it, appid=aid)
                    return out
                retry_after_hdr = resp.getheader("Retry-After")
                self.reset()
                if resp.status == 429:
                    self.consecutive_429 += 1
                    retry_s = 0.0
                    if retry_after_hdr:
                        try:
                            retry_s = float(retry_after_hdr.strip())
                        except Exception:
                            retry_s = 0.0
                    wait_s = min(12.0, max(2.0, retry_s if retry_s > 0 else 2.5 * (2 ** attempt)))
                    print(
                        f"  [steam] HTTP 429 ({cc}, consecutive={self.consecutive_429}), backing off {wait_s:.1f}s...",
                        flush=True,
                    )
                    if attempt >= 1 or self.consecutive_429 >= 6:
                        return None
                    time.sleep(wait_s)
                    continue
                if resp.status in {500, 502, 503, 504}:
                    wait_s = min(10.0, 2.0 * (2 ** attempt))
                    print(f"  [steam] HTTP {resp.status} ({cc}), backing off {wait_s:.1f}s...", flush=True)
                    time.sleep(wait_s)
                    continue
                print(f"  [steam] Unexpected HTTP {resp.status} ({cc}), skipping batch", flush=True)
                return None
            except Exception as exc:
                self.last_status = None
                self.reset()
                if attempt < 2:
                    time.sleep(1.2 * (attempt + 1))
                else:
                    print(f"  [steam] Network error ({cc}): {exc}", flush=True)
        return None


def _encode_region_price(
    it: dict | None,
    reg_state: int,
    cur_code: int,
    cur_key: str,
    aid_key: str,
    price_lows: dict[str, dict],
    cs_top_deals: set[str],
    today_str: str,
    whole_unit: bool = False,
) -> tuple[int | list[int], bool]:
    """Encode regional price into compact v3 value:
      0 = unavailable / omitted (locked, delisted, upcoming, or adult-only login-gated)
      1 = Free to play / Free item
      2 = Live page with no standalone price (bundle-only or complimentary add-on)
      [final_val] = Regular standalone price (CNY fen, HKD cents, USD cents, or integer JPY yen when whole_unit=True)
      [final_val, orig_val, disc_pct, end_ts] (+ optional 5th elem 1 for low_flag) = Active timed discount
    """
    if reg_state != 1 or not it:
        return 0, False
    pkind, final_c, orig_c, disc_pct, end_ts = _extract_steam_price(it)
    if pkind == "free":
        return 1, False
    if pkind == "noprice" or final_c <= 0:
        return 2, False

    scale = 100 if whole_unit else 1
    f_val = final_c // scale
    o_val = orig_c // scale if orig_c else 0
    if f_val <= 0:
        return 1, False

    low_flag = 0
    rec = price_lows.get(aid_key)
    if not rec:
        rec = {"first": today_str}
        price_lows[aid_key] = rec
    prev_min = rec.get(cur_key)
    max_key = f"{cur_key}_max"
    dt_key = f"{cur_key}_dt"
    pct_key = f"{cur_key}_pct"
    prev_max = max(rec.get(max_key, 0), o_val, f_val)
    rec[max_key] = prev_max
    if prev_min is None or f_val < prev_min:
        rec[cur_key] = f_val
        rec[dt_key] = today_str
    if disc_pct > rec.get(pct_key, 0):
        rec[pct_key] = disc_pct
    if disc_pct > 0 and o_val > f_val:
        if (prev_min is not None and f_val <= prev_min and prev_max > f_val) or (aid_key in cs_top_deals):
            low_flag = 1
        arr = [f_val, o_val, disc_pct, end_ts]
        if low_flag:
            arr.append(1)
        return arr, True

    return [f_val], False


STEAM_REGIONS = (
    # (cc, lang, cur_code, key, whole_unit_yen, with_meta)
    ("CN", "schinese", 1, "cn", False, True),
    ("HK", "tchinese", 2, "hk", False, False),
    ("JP", "japanese", 3, "jp", True, False),
    ("US", "english", 4, "us", False, True),
)


_CLS_CODE = {"missing": 0, "live": 1, "delisted": 2, "upcoming": 3}


def _unpack_v3_row(row: list | None) -> tuple[int, int, int, int, list]:
    if not isinstance(row, list) or not row:
        return 0, 0, 0, 0, [0, 0, 0, 0]
    padded = list(row) + [0] * max(0, 8 - len(row))
    return int(padded[0] or 0), int(padded[1] or 0), int(padded[2] or 0), int(padded[3] or 0), [
        padded[4],
        padded[5],
        padded[6],
        padded[7],
    ]


def _baseline_row(base_code: int) -> list:
    if base_code == 1:
        cn_st = hk_st = jp_st = us_st = 1
    elif base_code == 4:
        cn_st, hk_st, jp_st, us_st = 0, 1, 1, 1
    elif base_code == 3:
        cn_st = hk_st = jp_st = us_st = 3
    else:
        cn_st = hk_st = jp_st = us_st = 2
    return [cn_st | (hk_st << 2) | (jp_st << 4) | (us_st << 6)]


def _merge_steam_row(
    aid: int,
    prev_row: list | None,
    reg_fetched: dict[str, dict[int, dict] | None],
    baseline_st_code: dict[int, int],
    price_lows: dict[str, dict],
    cs_top_deals: set[str],
    today_str: str,
) -> list:
    """Merge fetched regional results for one AppID with prior state, preserving any failed region."""
    k = str(aid)
    prev_m8, prev_spct, prev_scnt, prev_deck, prev_prices = _unpack_v3_row(prev_row)
    has_prev = isinstance(prev_row, list) and len(prev_row) >= 1

    reg_states = [0, 0, 0, 0]
    reg_prices: list = [0, 0, 0, 0]
    all_reg_ok = True
    any_meta_ok = False
    meta_spct = 0
    meta_scnt = 0
    meta_deck = 0

    for idx, (_, _, cur_code, rkey, whole_unit, with_meta) in enumerate(STEAM_REGIONS):
        shift = idx * 2
        res_map = reg_fetched.get(rkey)
        it = res_map.get(aid) if res_map else None
        # An omitted row, opaque error or partial HTTP 200 cannot clear a known price.
        if not it or (it.get("success") != 15 and (
            it.get("success", 1) != 1 or not isinstance(it.get("visible"), bool)
        )):
            all_reg_ok = False
            reg_states[idx] = (prev_m8 >> shift) & 3
            reg_prices[idx] = prev_prices[idx]
            continue
        st_c = _CLS_CODE[_classify_region_item(it)]
        p_enc, _ = _encode_region_price(
            it, st_c, cur_code, rkey, k, price_lows, cs_top_deals, today_str, whole_unit=whole_unit
        )
        reg_states[idx] = st_c
        reg_prices[idx] = p_enc
        if with_meta:
            any_meta_ok = True
            if it:
                rev = (it.get("reviews") or {}).get("summary_filtered") or {}
                if rev.get("review_count"):
                    rc = int(rev["review_count"])
                    rp = int(rev.get("percent_positive") or 0)
                    if rc > meta_scnt:
                        meta_scnt = rc
                        meta_spct = rp
                dc = int((it.get("platforms") or {}).get("steam_deck_compat_category") or 0)
                dk = 2 if dc == 3 else (1 if dc == 2 else 0)
                if dk > meta_deck:
                    meta_deck = dk

    cn_st, hk_st, jp_st, us_st = reg_states
    # Adult-Only descriptor 3 omitted across all 4 anonymous storefronts: preserve prior or baseline state
    if cn_st == 0 and hk_st == 0 and jp_st == 0 and us_st == 0:
        if all_reg_ok or not has_prev:
            base = baseline_st_code.get(aid, 1)
            if base == 1:
                cn_st = hk_st = jp_st = us_st = 1
            elif base == 4:
                cn_st, hk_st, jp_st, us_st = 0, 1, 1, 1
            elif base == 3:
                cn_st = hk_st = jp_st = us_st = 3
            else:
                cn_st = hk_st = jp_st = us_st = 2

    mask8 = cn_st | (hk_st << 2) | (jp_st << 4) | (us_st << 6)
    if any_meta_ok:
        spct = meta_spct if meta_scnt > 0 else prev_spct
        scnt = meta_scnt if meta_scnt > 0 else prev_scnt
        deck_code = meta_deck if meta_deck > 0 else prev_deck
    else:
        spct, scnt, deck_code = prev_spct, prev_scnt, prev_deck

    # v3 4-Region Steam row:
    # [0:mask8(cn|hk<<2|jp<<4|us<<6), 1:spct, 2:scnt, 3:deck_code, 4:cn_p, 5:hk_p, 6:jp_p, 7:us_p]
    row: list = [mask8, spct, scnt, deck_code, reg_prices[0], reg_prices[1], reg_prices[2], reg_prices[3]]
    while len(row) > 1 and row[-1] == 0:
        row.pop()
    return row


def _scan_interleaved_chunk(
    client: SteamKeepAliveClient,
    chunk: list[int],
    pace_sec: float,
    max_429: int = 6,
) -> tuple[dict[str, dict[int, dict] | None], int]:
    reg_fetched: dict[str, dict[int, dict] | None] = {}
    ok_regs = 0
    for cc, lang, _, rkey, _, with_meta in STEAM_REGIONS:
        if client.consecutive_429 >= max_429:
            reg_fetched[rkey] = None
            continue
        res = client.fetch_batch(chunk, cc, lang, with_meta=with_meta)
        reg_fetched[rkey] = res
        if res is not None:
            ok_regs += 1
        if pace_sec > 0:
            time.sleep(pace_sec)
    return reg_fetched, ok_regs


def _summarize_live_steam(live_steam: dict[str, list]) -> tuple[dict[str, int], int]:
    sale_counts = {"cn": 0, "hk": 0, "jp": 0, "us": 0}
    cn_locked_count = 0
    for row in live_steam.values():
        m8 = int(row[0]) if row else 0
        if (m8 & 3) == 0 and (((m8 >> 2) & 3) == 1 or ((m8 >> 4) & 3) == 1 or ((m8 >> 6) & 3) == 1):
            cn_locked_count += 1
        for idx_p, rk in ((4, "cn"), (5, "hk"), (6, "jp"), (7, "us")):
            if len(row) > idx_p and isinstance(row[idx_p], list) and len(row[idx_p]) >= 3 and row[idx_p][2] > 0:
                sale_counts[rk] += 1
    return sale_counts, cn_locked_count


def collect_steam_store(
    targets: TargetGraph,
    state: dict,
    state_path: Path | None = None,
    out_path: Path | None = None,
    batch_size: int = 240,
    pace_sec: float = 0.22,
    force: bool = False,
    budget_sec: float = 840.0,
    prev_live_steam: dict[str, list] | None = None,
    client: SteamKeepAliveClient | None = None,
) -> tuple[dict[str, list], dict]:
    prev_steam: dict[str, list] = dict(state.get("steam_v3") or {})
    if not prev_steam and prev_live_steam:
        prev_steam = dict(prev_live_steam)
    price_lows: dict[str, dict] = state.setdefault("price_lows", {})
    cs_top_deals: set[str] = set(state.get("cheapshark_top_deals", []))

    appids = targets.all_steam_appids
    today_str = datetime.now(CST).strftime("%Y-%m-%d")
    t_start = time.monotonic()
    soft_deadline = t_start + float(budget_sec)
    max_429 = 6

    steam_ts = (state.get("steam_meta") or {}).get("updated_at")
    if not steam_ts and out_path and out_path.is_file():
        try:
            steam_ts = (json.loads(out_path.read_text(encoding="utf-8")).get("providers") or {}).get("steam_store")
        except Exception:
            steam_ts = None

    own_client = client is None
    if client is None:
        client = SteamKeepAliveClient()

    # Local IP-safe delta mode: when non-CI local run has <72h fresh steam_v3, only query newly added AppIDs
    if (
        not force
        and os.environ.get("GITHUB_ACTIONS") != "true"
        and prev_steam
        and len(prev_steam) >= 60000
        and hours_since(steam_ts) < 72.0
    ):
        missing_aids = [a for a in appids if str(a) not in prev_steam]
        print(
            f"[steam_store] Reusing <72h steam_v3 state ({len(prev_steam)} items, updated {steam_ts}) "
            f"+ fetching {len(missing_aids)} newly added AppIDs across CN/HK/JP/US...",
            flush=True,
        )
        live_steam_inc: dict[str, list] = {str(a): list(prev_steam[str(a)]) for a in appids if str(a) in prev_steam}
        for b_idx in range(0, len(missing_aids), batch_size):
            if time.monotonic() >= soft_deadline or client.consecutive_429 >= max_429:
                break
            chunk = missing_aids[b_idx:b_idx + batch_size]
            reg_fetched, _ = _scan_interleaved_chunk(client, chunk, pace_sec, max_429=max_429)
            for aid in chunk:
                live_steam_inc[str(aid)] = _merge_steam_row(
                    aid, prev_steam.get(str(aid)), reg_fetched, targets.baseline_st_code, price_lows, cs_top_deals, today_str
                )
        if own_client:
            client.reset()
        for aid in appids:
            k = str(aid)
            if k not in live_steam_inc:
                live_steam_inc[k] = _baseline_row(targets.baseline_st_code.get(aid, 1))
        sale_counts_inc, cn_locked_inc = _summarize_live_steam(live_steam_inc)
        meta_inc = {
            "updated_at": steam_ts or now_iso(),
            "checked": len(live_steam_inc),
            "on_sale": sale_counts_inc,
            "cn_locked": cn_locked_inc,
        }
        state["steam_v3"] = live_steam_inc
        state["steam_meta"] = meta_inc
        state.pop("reg_scan_v3", None)
        state.pop("steam_v2", None)
        state.pop("steam", None)
        return live_steam_inc, meta_inc

    # Cloud / rolling budget mode:
    # 1) Always refresh hot-set (awarded unowned works + substantive addons) first.
    # 2) Then advance rolling cold-cursor across remaining catalog until soft_deadline or 429 threshold.
    hot_set = set(targets.awarded_unowned_work_appids) | set(targets.awarded_unowned_addon_appids)
    hot_ids = sorted(a for a in appids if a in hot_set)
    cold_ids = sorted(a for a in appids if a not in hot_set)
    cold_len = len(cold_ids)
    cursor = int(state.get("steam_cold_cursor") or 0) % max(1, cold_len) if cold_len else 0
    ordered_cold = (cold_ids[cursor:] + cold_ids[:cursor]) if cold_len else []

    live_steam: dict[str, list] = {str(a): list(prev_steam[str(a)]) for a in appids if str(a) in prev_steam}

    hot_scanned = 0
    cold_scanned = 0
    stopped_early = False
    stop_reason = "completed"

    print(
        f"[steam_store] Rolling 4-region scan: hot={len(hot_ids)}, cold={cold_len} "
        f"(cursor={cursor}, budget={budget_sec:.0f}s, batch={batch_size})...",
        flush=True,
    )

    # Phase 1: Hot-set (awarded unowned works & addons)
    for b_idx in range(0, len(hot_ids), batch_size):
        if client.consecutive_429 >= max_429:
            stopped_early = True
            stop_reason = "rate_limited_hot"
            break
        if time.monotonic() >= soft_deadline + 60.0:
            stopped_early = True
            stop_reason = "budget_hot"
            break
        chunk = hot_ids[b_idx:b_idx + batch_size]
        reg_fetched, ok_regs = _scan_interleaved_chunk(client, chunk, pace_sec, max_429=max_429)
        if ok_regs > 0:
            for aid in chunk:
                k = str(aid)
                live_steam[k] = _merge_steam_row(
                    aid, live_steam.get(k), reg_fetched, targets.baseline_st_code, price_lows, cs_top_deals, today_str
                )
            hot_scanned += len(chunk)
        if client.consecutive_429 >= max_429:
            stopped_early = True
            stop_reason = "rate_limited_hot"
            break

    # Phase 2: Rolling cold-set from steam_cold_cursor
    cold_batches = (len(ordered_cold) + batch_size - 1) // batch_size if ordered_cold else 0
    if not stopped_early and ordered_cold:
        for b_idx in range(0, len(ordered_cold), batch_size):
            if time.monotonic() >= soft_deadline:
                stopped_early = True
                stop_reason = "budget_reached"
                break
            if client.consecutive_429 >= max_429:
                stopped_early = True
                stop_reason = "rate_limited"
                break
            chunk = ordered_cold[b_idx:b_idx + batch_size]
            reg_fetched, ok_regs = _scan_interleaved_chunk(client, chunk, pace_sec, max_429=max_429)
            if ok_regs > 0:
                for aid in chunk:
                    k = str(aid)
                    live_steam[k] = _merge_steam_row(
                        aid, live_steam.get(k), reg_fetched, targets.baseline_st_code, price_lows, cs_top_deals, today_str
                    )
                cold_scanned += len(chunk)
            step = b_idx // batch_size + 1
            if step % 40 == 0 or step == cold_batches:
                print(
                    f"  [steam cold] {step}/{cold_batches} chunks "
                    f"(scanned={cold_scanned}/{cold_len}, {time.monotonic() - t_start:.1f}s)",
                    flush=True,
                )
            if client.consecutive_429 >= max_429:
                stopped_early = True
                stop_reason = "rate_limited"
                break

    if own_client:
        client.reset()

    # Fill any never-seen AppIDs not reached in this slice with baseline fallback
    for aid in appids:
        k = str(aid)
        if k not in live_steam:
            live_steam[k] = _baseline_row(targets.baseline_st_code.get(aid, 1))

    total_scanned_now = hot_scanned + cold_scanned
    if total_scanned_now == 0 and (len(hot_ids) > 0 or cold_len > 0):
        stop_reason = "upstream_failed"
    next_cursor = ((cursor + cold_scanned) % cold_len) if cold_len else 0
    state["steam_cold_cursor"] = next_cursor
    scan_stats = {
        "hot_total": len(hot_ids),
        "hot_scanned": hot_scanned,
        "cold_total": cold_len,
        "cold_scanned": cold_scanned,
        "prev_cursor": cursor,
        "next_cursor": next_cursor,
        "stopped_early": stopped_early,
        "stop_reason": stop_reason,
        "elapsed_sec": round(time.monotonic() - t_start, 1),
    }
    state["steam_last_scan_stats"] = scan_stats
    print(f"  [steam_store] Scan summary: {json.dumps(scan_stats, ensure_ascii=False)}", flush=True)

    sale_counts, cn_locked_count = _summarize_live_steam(live_steam)

    # Drop ephemeral legacy per-region checkpoints to keep live_state.json compact
    state["steam_v3"] = live_steam
    state.pop("reg_scan_v3", None)
    state.pop("steam_v2", None)
    state.pop("steam", None)

    prev_updated_at = (state.get("steam_meta") or {}).get("updated_at")
    meta = {
        "updated_at": now_iso() if total_scanned_now > 0 or not prev_updated_at else prev_updated_at,
        "checked": len(live_steam),
        "on_sale": sale_counts,
        "cn_locked": cn_locked_count,
        "scan": scan_stats,
    }
    state["steam_meta"] = meta
    return live_steam, meta


# ---------------------------------------------------------------------------
# Provider 2: Wikidata Official SPARQL Collector (Live Metacritic & OpenCritic /100)
# ---------------------------------------------------------------------------

def _sanitize_wikidata_critics(raw_map: dict | None, valid_oc_works: set[str]) -> dict[str, dict]:
    cleaned: dict[str, dict] = {}
    for wid, d in (raw_map or {}).items():
        if not isinstance(d, dict):
            continue
        nd = {}
        if "mc" in d:
            nd["mc"] = d["mc"]
        if "oc" in d and wid in valid_oc_works:
            nd["oc"] = d["oc"]
        if nd:
            cleaned[wid] = nd
    return cleaned


def collect_wikidata_critics(targets: TargetGraph, state: dict, force: bool = False) -> tuple[dict[str, dict], dict]:
    cached_meta = state.get("wikidata_meta") or {}
    sanitized_cached = _sanitize_wikidata_critics(state.get("wikidata_critics"), targets.valid_oc_works)
    if "wikidata_critics" in state:
        state["wikidata_critics"] = sanitized_cached
    if not force and hours_since(cached_meta.get("updated_at")) < 20.0 and sanitized_cached:
        print("[wikidata_critics] Using fresh <20h state cache", flush=True)
        return sanitized_cached, cached_meta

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
        state["wikidata_critics"] = sanitized_cached
        return sanitized_cached, cached_meta

    # Validate SPARQL payload structure before overwriting cached state
    bindings = payload.get("results", {}).get("bindings") if isinstance(payload, dict) else None
    if not isinstance(bindings, list) or not bindings:
        print("  [wikidata_critics] Warning: empty/malformed SPARQL response; preserving cached state", flush=True)
        state["wikidata_critics"] = sanitized_cached
        return sanitized_cached, cached_meta

    # Aggregate candidate scores per (wid, revCode), preferring PC (Q16338) when platform-qualified
    cand_scores: dict[tuple[str, str], list[tuple[int, int]]] = defaultdict(list)
    for b in bindings:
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
            if rev_code == "oc" and wid not in targets.valid_oc_works:
                continue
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
    if mc_cnt + oc_cnt == 0 and state.get("wikidata_critics"):
        print("  [wikidata_critics] Warning: 0 matched scores; preserving cached state", flush=True)
        return _sanitize_wikidata_critics(state["wikidata_critics"], targets.valid_oc_works), cached_meta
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
    pages_ok = 0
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
        if not isinstance(items, list):
            print(f"  [cheapshark_deals] Unexpected payload type on page {page}; stopping", flush=True)
            break
        pages_ok += 1
        if not items:
            break
        for it in items:
            if not isinstance(it, dict):
                continue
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

    if pages_ok == 0:
        cached_deals = set(state.get("cheapshark_top_deals", []))
        print("  [cheapshark_deals] Warning: 0 pages fetched; preserving cached deals & TTL", flush=True)
        return mc_by_wid, cached_deals, cached_meta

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
    pages_ok = 0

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

        if not isinstance(data, dict) or not isinstance(data.get("results"), list):
            print(f"  [vndb_ratings] Malformed payload on page {page}; stopping", flush=True)
            break
        pages_ok += 1

        for r in data["results"]:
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

    if pages_ok == 0:
        print("  [vndb_ratings] Warning: 0 pages fetched; preserving cached ratings & TTL", flush=True)
        return out, cached_meta

    meta = {"updated_at": now_iso(), "works": len(out)}
    state["vndb_ratings"] = out
    state["vndb_meta"] = meta
    print(f"  [vndb_ratings] Updated {len(out)} VN works", flush=True)
    return out, meta


# ---------------------------------------------------------------------------
# Orchestrator & Privacy Guard
# ---------------------------------------------------------------------------

def _atomic_write_text(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(text, encoding="utf-8")
    tmp.replace(path)


def privacy_audit(text: str) -> None:
    for idx, pat in enumerate(FORBIDDEN_PATTERNS):
        m = pat.search(text)
        if m:
            raise RuntimeError(f"PRIVACY GUARD FAILED: matched rule #{idx} at offset {m.start()}")


def _price_sig_slot(pv: object) -> object:
    if isinstance(pv, list) and pv:
        return [pv[0], pv[1] if len(pv) > 1 else pv[0], pv[2] if len(pv) > 2 else 0]
    return pv


def _build_history_entries(
    live_steam: dict[str, list],
    last_snap: dict[str, list],
    today_str: str,
) -> tuple[list[str], dict[str, list]]:
    changed_lines: list[str] = []
    pending_updates: dict[str, list] = {}
    for aid_k, row_s in live_steam.items():
        if not isinstance(row_s, list) or not row_s or not str(aid_k).isdigit():
            continue
        # A mask-only row can end a previous sale. Clear its signature, otherwise an
        # identical price after a relisting would never enter history.
        if len(row_s) == 1 and aid_k not in last_snap:
            continue
        compact_sig = [_price_sig_slot(row_s[i] if len(row_s) > i else 0) for i in (4, 5, 6, 7)]
        if last_snap.get(aid_k) != compact_sig:
            pending_updates[aid_k] = compact_sig
            for idx_i, rk in ((4, "cn"), (5, "hk"), (6, "jp"), (7, "us")):
                pv = row_s[idx_i] if len(row_s) > idx_i else 0
                if isinstance(pv, list) and pv:
                    changed_lines.append(json.dumps(
                        [today_str, rk, int(aid_k), pv[0], pv[1] if len(pv) > 1 else pv[0], pv[2] if len(pv) > 2 else 0],
                        separators=(",", ":"),
                    ))
    return changed_lines, pending_updates


def _select_history_gz(hist_dir: Path, ym_str: str, max_bytes: int = 45 * 1024 * 1024) -> Path:
    hist_dir.mkdir(parents=True, exist_ok=True)
    cand = hist_dir / f"{ym_str}.jsonl.gz"
    part = 2
    while cand.is_file() and cand.stat().st_size >= max_bytes:
        cand = hist_dir / f"{ym_str}.part{part}.jsonl.gz"
        part += 1
    return cand


def build_live_overlay(
    data_dir: Path,
    out_path: Path,
    state_path: Path,
    force_all: bool = False,
    budget_sec: float = 840.0,
    prev_live_path: Path | None = None,
    history_dir: Path | None = None,
    lows_out_path: Path | None = None,
) -> dict:
    targets = load_target_graph(data_dir)
    state: dict = {}
    if state_path.is_file():
        try:
            loaded_state = json.loads(state_path.read_text(encoding="utf-8"))
            if isinstance(loaded_state, dict):
                state = loaded_state
            else:
                print(f"[warn] State file {state_path} is not a JSON dict; starting clean.", flush=True)
        except Exception as exc:
            print(f"[warn] Could not parse existing state {state_path}: {exc}", flush=True)

    prev_live_steam: dict[str, list] | None = None
    for cand_live in (prev_live_path, out_path):
        if cand_live and cand_live.is_file():
            try:
                loaded_live = json.loads(cand_live.read_text(encoding="utf-8"))
                if isinstance(loaded_live, dict) and isinstance(loaded_live.get("steam"), dict) and loaded_live["steam"]:
                    prev_live_steam = loaded_live["steam"]
                    break
            except Exception as exc:
                print(f"[warn] Could not parse fallback live overlay {cand_live}: {exc}", flush=True)

    # 1. Run CheapShark first so top-deal signals feed into Steam low_flag
    cs_mc, _, cs_meta = collect_cheapshark_deals(targets, state, force=force_all)
    # 2. Run Wikidata SPARQL critic scores (Metacritic + OpenCritic)
    wd_critics, wd_meta = collect_wikidata_critics(targets, state, force=force_all)
    state["wikidata_critics"] = wd_critics
    # 3. Run VNDB live ratings
    vn_map, vn_meta = collect_vndb_ratings(targets, state, force=force_all)
    # 4. Run hot-set + rolling budget 4-Region (CN, HK, JP, US) Steam batch storefront scan
    live_steam, st_meta = collect_steam_store(
        targets,
        state,
        state_path=state_path,
        out_path=out_path,
        force=force_all,
        budget_sec=budget_sec,
        prev_live_steam=prev_live_steam,
    )

    # Merge work-level extensible dynamic metrics
    works_overlay: dict[str, dict] = defaultdict(dict)
    for wid, mc_val in cs_mc.items():
        works_overlay[wid]["mc"] = mc_val
    for wid, d in wd_critics.items():
        if "mc" in d:
            works_overlay[wid]["mc"] = d["mc"]
        if "oc" in d and wid in targets.valid_oc_works:
            works_overlay[wid]["oc"] = d["oc"]
    for wid, (vn_r, vn_v) in vn_map.items():
        works_overlay[wid]["vn"] = vn_r
        works_overlay[wid]["vnv"] = vn_v

    now_ts = int(time.time())

    def _is_active_sale(p_val: object) -> bool:
        return isinstance(p_val, list) and len(p_val) >= 4 and p_val[2] > 0 and (p_val[3] == 0 or p_val[3] > now_ts)

    aw_sale_by_reg = {}
    ad_sale_by_reg = {}
    for idx_r, rk in ((4, "cn"), (5, "hk"), (6, "jp"), (7, "us")):
        aw_sale_by_reg[rk] = sum(
            1 for aid in targets.awarded_unowned_work_appids
            if len(live_steam.get(str(aid), ())) > idx_r and _is_active_sale(live_steam[str(aid)][idx_r])
        )
        ad_sale_by_reg[rk] = sum(
            1 for aid in targets.awarded_unowned_addon_appids
            if len(live_steam.get(str(aid), ())) > idx_r and _is_active_sale(live_steam[str(aid)][idx_r])
        )

    payload = {
        "v": 3,
        "updated_at": now_iso(),
        "regions": ["cn", "hk", "jp", "us"],
        "stats": {
            "steam_checked": st_meta["checked"],
            "steam_on_sale": st_meta["on_sale"],
            "steam_cn_locked": st_meta["cn_locked"],
            "awarded_unowned_works_on_sale": aw_sale_by_reg,
            "awarded_unowned_addons_on_sale": ad_sale_by_reg,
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
    _atomic_write_text(out_path, out_txt)

    # PROJECT.md §10: Append changed Steam prices to monthly compressed history/YYYY-MM.jsonl.gz
    # (on orphan live-data branch, rotates to .partN.jsonl.gz at 45 MB, 0 D1 writes)
    today_str = datetime.now(CST).strftime("%Y-%m-%d")
    ym_str = today_str[:7]
    eff_hist_dir = history_dir if history_dir is not None else (state_path.parent / "history")
    last_snap: dict[str, list] = state.setdefault("last_hist_snap", {})
    changed_lines, pending_snap_updates = _build_history_entries(live_steam, last_snap, today_str)
    if changed_lines:
        hist_gz = _select_history_gz(eff_hist_dir, ym_str)
        with gzip.open(hist_gz, "at", encoding="utf-8", compresslevel=6) as gzf:
            gzf.write("\n".join(changed_lines) + "\n")
        last_snap.update(pending_snap_updates)
    elif pending_snap_updates:
        last_snap.update(pending_snap_updates)

    lows_out: dict[str, dict] = {}
    earliest_since = today_str
    price_lows_state = state.get("price_lows") or {}
    # Fallback recovery: if live_state.json was reset/corrupted, re-seed from restored previous price_lows.json!
    prev_lows_p = state_path.parent / "price_lows.json"
    if not price_lows_state and prev_lows_p.is_file():
        try:
            prev_lows_doc = json.loads(prev_lows_p.read_text(encoding="utf-8"))
            if isinstance(prev_lows_doc, dict) and isinstance(prev_lows_doc.get("steam"), dict):
                prev_since = prev_lows_doc.get("since") or today_str
                for aid_k, rec_map in prev_lows_doc["steam"].items():
                    if not isinstance(rec_map, dict):
                        continue
                    restored: dict[str, object] = {"first": prev_since}
                    for rk in ("cn", "hk", "jp", "us"):
                        arr = rec_map.get(rk)
                        if isinstance(arr, list) and len(arr) >= 3:
                            restored[rk] = arr[0]
                            restored[f"{rk}_pct"] = arr[1]
                            restored[f"{rk}_dt"] = arr[2]
                    if len(restored) > 1:
                        price_lows_state[aid_k] = restored
                state["price_lows"] = price_lows_state
        except Exception:
            pass
    for aid_k, rec in price_lows_state.items():
        first_d = rec.get("first") or today_str
        if first_d < earliest_since:
            earliest_since = first_d
        entry_l = {}
        # Do not present a package low as an individual price. Keep raw history intact.
        current = live_steam.get(aid_k) or []
        for slot, rk in enumerate(("cn", "hk", "jp", "us"), 4):
            if slot < len(current) and current[slot] == 2:
                continue
            if rec.get(rk) is not None:
                entry_l[rk] = [rec[rk], int(rec.get(f"{rk}_pct") or 0), rec.get(f"{rk}_dt") or first_d]
        if entry_l:
            lows_out[aid_k] = entry_l
    lows_payload = {
        "updated_at": now_iso(),
        "since": earliest_since,
        "steam": lows_out,
    }
    lows_txt = json.dumps(lows_payload, ensure_ascii=False, separators=(",", ":"))
    privacy_audit(lows_txt)
    eff_lows_out = lows_out_path if lows_out_path is not None else (out_path.parent / "price_lows.json")
    _atomic_write_text(eff_lows_out, lows_txt)

    state_txt = json.dumps(state, ensure_ascii=False, separators=(",", ":"))
    privacy_audit(state_txt)
    _atomic_write_text(state_path, state_txt)

    print("Live overlay build COMPLETE:", json.dumps(payload["stats"], ensure_ascii=False), flush=True)
    return payload["stats"]


def main() -> int:
    import socket
    for _dns_try in range(3):
        try:
            socket.getaddrinfo("api.steampowered.com", 443)
            break
        except OSError:
            if _dns_try == 2:
                raise
            time.sleep(2.0 * (_dns_try + 1))
    ap = argparse.ArgumentParser(description="Refresh live dynamic metrics overlay (data/live.json).")
    ap.add_argument("--data-dir", type=Path, default=DATA_DIR)
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT)
    ap.add_argument("--lows-out", type=Path, default=None)
    ap.add_argument("--prev-live", type=Path, default=None)
    ap.add_argument("--state-file", "--state", dest="state_file", type=Path, default=DEFAULT_STATE)
    ap.add_argument("--history-dir", type=Path, default=None)
    ap.add_argument("--budget-sec", type=float, default=840.0, help="Soft time budget in seconds for Steam rolling scan.")
    ap.add_argument("--force-all", action="store_true", help="Ignore 6h/20h provider TTLs and refresh all sources.")
    args = ap.parse_args()
    build_live_overlay(
        args.data_dir,
        args.out,
        args.state_file,
        force_all=args.force_all,
        budget_sec=args.budget_sec,
        prev_live_path=args.prev_live,
        history_dir=args.history_dir,
        lows_out_path=args.lows_out,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
