"""Remote metadata only. No image downloads or inferred usage rights."""
import hashlib
import json
import time
import random
import unicodedata
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from urllib.parse import urlencode, urljoin, urlsplit
from uuid import UUID

import requests

MB = "https://musicbrainz.org/ws/2/"
CAA = "https://coverartarchive.org/release/"
CAA_RG = "https://coverartarchive.org/release-group/"


class BudgetExceeded(RuntimeError):
    pass


class Client:
    def __init__(self, cache: Path, contact: str, budget=6, refresh=False,
                 get=requests.get, sleep=time.sleep):
        if not (contact.startswith("https://") or "@" in contact):
            raise ValueError("Set SG_CONTACT to a real project URL or contact email")
        self.cache, self.budget, self.refresh = cache, budget, refresh
        self.headers = {"User-Agent": f"SleeveGarden/0.1 ( {contact} )", "Accept": "application/json"}
        self.get, self.sleep = get, sleep
        self.calls = self.hits = 0
        self.events = []
        self.paused = set()

    def fetch(self, url):
        return self._request(url, False)

    def probe(self, url):
        """A redirect is a lead only. Never follow it to image bytes."""
        return self._request(url, True)["status"]

    def _request(self, url, probe):
        path = self.cache / (hashlib.sha256(url.encode()).hexdigest() + (".probe" if probe else ".json"))
        if path.exists() and not self.refresh:
            try:
                cached = json.loads(path.read_text(encoding="utf8"))
                valid = (isinstance(cached, dict) and cached.get("url") == url
                         and cached.get("fetched") and cached.get("status") in
                         ((200, 301, 302, 303, 307, 308, 404) if probe else (200, 404))
                         and (probe or "body" in cached))
                if valid:
                    self.hits += 1
                    return cached
            except (UnicodeError, json.JSONDecodeError):
                pass
        host = urlsplit(url).hostname
        if host in self.paused:
            raise RuntimeError(f"paused until next run: {host}")
        target = url
        attempts = redirects = 0
        while True:
            if self.calls >= self.budget:
                raise BudgetExceeded(f"request budget {self.budget} exhausted")
            if self.calls:
                self.sleep(1.1)
            self.calls += 1
            delay = 0
            try:
                response = self.get(target, headers=self.headers, timeout=(5, 15), allow_redirects=False)
                code = response.status_code
                self.events.append([url, code])
                if not probe and code in (301, 302, 303, 307, 308):
                    target = urljoin(target, response.headers["Location"])
                    parsed = urlsplit(target)
                    host = parsed.hostname or ""
                    redirects += 1
                    if (redirects > 5 or parsed.scheme != "https" or
                        not (host in {"musicbrainz.org", "coverartarchive.org", "archive.org"}
                             or host.endswith(".archive.org"))):
                        raise ValueError("unexpected redirect")
                    continue
                if code in (200, 404) or (probe and code in (301, 302, 303, 307, 308)):
                    record = {"url": url, "fetched": datetime.now(timezone.utc).date().isoformat(),
                              "status": code}
                    if not probe:
                        record["body"] = response.json() if code == 200 else None
                    path.parent.mkdir(parents=True, exist_ok=True)
                    tmp = path.with_suffix(".tmp")
                    tmp.write_text(json.dumps(record, ensure_ascii=False), encoding="utf8")
                    tmp.replace(path)
                    return record
                if code not in (429, 500, 502, 503, 504):
                    response.raise_for_status()
                    raise ValueError("unexpected HTTP response")
                retry = response.headers.get("Retry-After")
                if retry:
                    try:
                        delay = float(retry) if retry.isdecimal() else parsedate_to_datetime(retry).timestamp() - time.time()
                    except (TypeError, ValueError, OverflowError):
                        delay = 0
            except (requests.Timeout, requests.ConnectionError) as exc:
                self.events.append([url, type(exc).__name__])
            attempts += 1
            if attempts >= 3 or delay > 60:
                self.paused.add(host)
                raise RuntimeError(f"retry later: {url} ({self.events[-1][1]})")
            self.sleep(max(delay, 2 ** attempts) + random.uniform(1, 3))


def search(client, entity, query, limit=5):
    if entity not in {"artist", "release", "release-group"} or not 1 <= limit <= 25:
        raise ValueError("invalid entity or limit")
    return client.fetch(MB + entity + "?" + urlencode({"query": query, "fmt": "json", "limit": limit}))


def lookup(client, mbid):
    mid = str(UUID(mbid))
    raw = client.fetch(MB + "release/" + mid + "?fmt=json&inc=artists+release-groups")
    r = raw["body"]
    if not r or r["id"] != mid:
        raise ValueError(f"missing or redirected release {mid}")
    group = r["release-group"]
    caa = client.fetch(CAA + mid)
    front = any(i.get("front") for i in (caa["body"] or {}).get("images", []))
    return dict(id="mb-" + mid, mbid=mid, title=r["title"], date=r.get("date") or None,
                artists=[dict(id="artist-" + a["artist"]["id"], name=a["name"], mbid=a["artist"]["id"])
                         for a in r["artist-credit"] if "artist" in a],
                group=dict(id="rg-" + group["id"], mbid=group["id"], title=group["title"],
                           firstDate=group.get("first-release-date") or None),
                country=r.get("country"), genre=None, edition=r.get("packaging"), usage=None,
                remote=None, availability="unverified" if front else "missing",
                source=dict(id="src-" + mid, url="https://musicbrainz.org/release/" + mid,
                            fetched=raw["fetched"]))


def normalize_release(item, fetched):
    """Candidate row from one MusicBrainz browse item. Keeps what the API
    actually returned; unknown fields stay None. Different releases of the
    same release group are never merged."""
    mid = item.get("id")
    group = item.get("release-group") or {}
    return dict(id="mb-" + mid if mid else None, mbid=mid, title=item.get("title"),
                date=item.get("date"), country=item.get("country"), status=item.get("status"),
                packaging=item.get("packaging"), disambiguation=item.get("disambiguation"),
                barcode=item.get("barcode"), quality=item.get("quality"),
                trackCount=item.get("track-count"),
                artists=[dict(id="artist-" + a["artist"]["id"], name=a["name"],
                              mbid=a["artist"]["id"])
                         for a in item.get("artist-credit") or [] if "artist" in a],
                group=dict(id="rg-" + group["id"] if group.get("id") else None,
                           mbid=group.get("id"), title=group.get("title"),
                           primaryType=group.get("primary-type"),
                           secondaryTypes=group.get("secondary-types"),
                           firstDate=group.get("first-release-date")),
                media=[dict(format=m.get("format"), title=m.get("title"),
                            position=m.get("position"), trackCount=m.get("track-count"))
                       for m in item.get("media") or []],
                source=dict(id="src-" + mid if mid else None,
                            url="https://musicbrainz.org/release/" + mid if mid else None,
                            fetched=fetched))


def artist_releases(client, artist_mbid, offset=0, limit=100):
    """One page of an artist's releases from MusicBrainz browse. Returns
    (candidate rows, page metadata)."""
    mid = str(UUID(artist_mbid))
    if not 1 <= limit <= 100:
        raise ValueError("page size must be 1..100")
    url = (MB + "release?" + urlencode({"artist": mid, "fmt": "json",
                                        "limit": limit, "offset": offset,
                                        "inc": "artists release-groups"}))
    raw = client.fetch(url)
    body = raw["body"] or {}
    if not isinstance(body, dict) or not isinstance(body.get("releases"), list):
        raise ValueError(f"unexpected release browse payload for {mid} offset {offset}")
    rows = [normalize_release(i, raw["fetched"]) for i in body["releases"]]
    return rows, {"count": body.get("release-count"), "offset": body.get("release-offset"),
                  "fetched": raw["fetched"]}


def collect_releases(client, artist_mbid, pages=0, page_size=100):
    """Fetch an artist's releases page by page, dedupe by release MBID and
    stop with an accountable reason. Successful candidates survive failures;
    re-running the same command reuses the cache and fills what is missing."""
    if pages < 0:
        raise ValueError("pages must be >= 0")
    if not 1 <= page_size <= 100:
        raise ValueError("page size must be 1..100")
    mid = str(UUID(artist_mbid))
    doc = dict(artist=mid, pageSize=page_size, requestedPages=pages or None,
               releaseCount=None, status="failed", stop=None,
               failed=[], unprocessed=[], duplicates=0, releases=[], mbids=[])
    seen, total, offset, fetched = set(), None, 0, 0
    stop = None
    while True:
        if pages and fetched >= pages:
            stop = dict(reason="pages", page=fetched, detail=None)
            break
        try:
            rows, meta = artist_releases(client, mid, offset=offset, limit=page_size)
        except BudgetExceeded as exc:
            doc["failed"].append(dict(offset=offset, reason="budget", detail=str(exc)))
            stop = dict(reason="budget", page=fetched, detail=str(exc))
            break
        except (RuntimeError, ValueError) as exc:
            doc["failed"].append(dict(offset=offset, reason="error", detail=str(exc)))
            stop = dict(reason="error", page=fetched, detail=str(exc))
            break
        fetched += 1
        if total is None and meta.get("count") is not None:
            total = meta["count"]
        doc["releaseCount"] = total
        for row in rows:
            if row["mbid"] in seen:
                doc["duplicates"] += 1
                continue
            seen.add(row["mbid"])
            doc["releases"].append(row)
        if not rows or (total is not None and offset + page_size >= total):
            stop = dict(reason="exhausted", page=fetched, detail=None)
            break
        offset += page_size
    if stop["reason"] in ("budget", "error") and total is not None:
        for pending in range(offset + page_size, total, page_size):
            doc["unprocessed"].append(dict(offset=pending))
    doc["stop"] = stop
    doc["status"] = ("complete" if not doc["failed"]
                     else "failed" if not doc["releases"] else "partial")
    doc["mbids"] = [r["mbid"] for r in doc["releases"] if r["mbid"]]
    return doc


def search_artist(client, name, limit=3):
    """Best-match artist rows for a name. MusicBrainz ranks by relevance."""
    if not 1 <= limit <= 25:
        raise ValueError("artist search limit must be 1..25")
    raw = client.fetch(MB + "artist?" + urlencode(
        {"query": 'artist:"%s"' % name, "fmt": "json", "limit": limit}))
    return (raw["body"] or {}).get("artists", [])


def album_groups(client, artist_mbid, offset=0, limit=100):
    """One page of an artist's album release-groups (distinct album works)."""
    mid = str(UUID(artist_mbid))
    if not 1 <= limit <= 100:
        raise ValueError("page size must be 1..100")
    url = (MB + "release-group?" + urlencode(
        {"artist": mid, "type": "album", "fmt": "json",
         "limit": limit, "offset": offset}))
    raw = client.fetch(url)
    body = raw["body"] or {}
    if not isinstance(body, dict) or not isinstance(body.get("release-groups"), list):
        raise ValueError(f"unexpected release-group browse payload for {mid} offset {offset}")
    return body["release-groups"], {"count": body.get("release-group-count"),
                                    "offset": body.get("release-group-offset"),
                                    "fetched": raw["fetched"]}


def remote_seed(artist_mbid, artist_name, group, genre, fetched):
    """One remote seed entry for an album release-group. Only record a pointer
    from the Cover Art Archive, never downloaded, and the metadata comes from
    MusicBrainz (CC0). `date` is the group's first release date."""
    rg = group["id"]
    title = group["title"]
    first = group.get("first-release-date") or None
    return dict(
        id="mb-" + rg, group="mb-" + rg, title=title, artist=artist_name,
        artistId="artist-" + artist_mbid, artistMbid=artist_mbid,
        date=first, genre=genre, country=None, edition=None,
        groupTitle=title, groupMbid=rg, firstDate=first,
        source="https://musicbrainz.org/release-group/" + rg, fetched=fetched,
        remote=dict(url=CAA_RG + rg + "/front-500", source=CAA_RG + rg))


def resolve_artist(client, entry):
    if entry.get("artistMbid"):
        return str(UUID(entry["artistMbid"])), entry.get("canonicalName") or entry["name"]
    # Optional fallback for a new name. Do not accept a fuzzy top hit.
    def norm(name):
        return unicodedata.normalize("NFKC", name).strip().casefold()
    if entry.get("wikidata"):
        qid = entry["wikidata"]
        if not (qid.startswith("Q") and qid[1:].isascii() and qid[1:].isdigit()):
            raise ValueError("invalid Wikidata item")
        resource = "https://www.wikidata.org/wiki/" + qid
        raw = client.fetch(MB + "url?resource=" + resource + "&inc=artist-rels&fmt=json")
        body = raw["body"] or {}
        links = [r["artist"] for r in body.get("relations", [])
                 if r.get("type") == "wikidata" and r.get("artist") and not r.get("ended")]
        if body.get("resource") != resource or len(links) != 1:
            raise ValueError("ambiguous Wikidata item")
        return str(UUID(links[0]["id"])), links[0]["name"]
    rows = search_artist(client, entry["name"], limit=25)
    if not rows:
        raise ValueError("artist not found")
    exact = [a for a in rows if norm(a["name"]) == norm(entry["name"])]
    if len(exact) != 1 or len(rows) == 25:
        raise ValueError("artist ambiguous or inexact, pin artistMbid")
    return str(UUID(exact[0]["id"])), exact[0]["name"]


def harvest(client, roster, limit=0, per_artist=0, known=()):
    """Replay cached pages and probes. Caps count only new release groups."""
    if min(limit, per_artist) < 0:
        raise ValueError("caps must be non-negative")
    seeds, seen = [], set(known)
    report = {"artists": [], "noCover": 0, "known": 0, "remaining": 0}
    for index, entry in enumerate(roster):
        if limit and len(seeds) >= limit:
            report["remaining"] = len(roster) - index
            break
        rec = dict(name=entry["name"], genre=entry.get("genre"), artistMbid=None,
                   pinned=bool(entry.get("artistMbid")), groups=0, added=0,
                   offset=0, pendingGroup=None, failed=None, stop="exhausted")
        report["artists"].append(rec)
        try:
            mid, name = resolve_artist(client, entry)
            rec.update(artistMbid=mid, name=name)
            while True:
                groups, meta = album_groups(client, mid, offset=rec["offset"])
                for g in groups:
                    rg = str(UUID(g["id"]))
                    rec["groups"] += 1
                    if rg in seen:
                        report["known"] += 1
                        continue
                    rec["pendingGroup"] = rg
                    status = client.probe(CAA_RG + rg + "/front-500")
                    if status in (200, 301, 302, 303, 307, 308):
                        seeds.append(remote_seed(mid, name, g, entry.get("genre"), meta["fetched"]))
                        rec["added"] += 1
                    else:
                        report["noCover"] += 1
                    rec["pendingGroup"] = None
                    seen.add(rg)
                    if (limit and len(seeds) >= limit) or (per_artist and rec["added"] >= per_artist):
                        rec["stop"] = "cap"
                        break
                if rec["stop"] == "cap" or not groups:
                    break
                if meta["count"] is not None and rec["offset"] + 100 >= meta["count"]:
                    break
                rec["offset"] += 100
        except BudgetExceeded as exc:
            rec.update(stop="budget", failed=f"budget: {exc}")
        except (RuntimeError, ValueError, KeyError, requests.RequestException) as exc:
            rec.update(stop="error", failed=str(exc)[:220])
    failures = sum(bool(a["failed"]) for a in report["artists"])
    capped = any(a["stop"] == "cap" for a in report["artists"])
    report.update(total=len(seeds), withCover=len(seeds), failed=failures,
                  status=("partial" if seeds else "failed") if failures else
                         ("limited" if capped else "complete"))
    return seeds, report
