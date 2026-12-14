"""Remote metadata only. No image downloads or inferred usage rights."""
import hashlib
import json
import time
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

    def fetch(self, url):
        path = self.cache / (hashlib.sha256(url.encode()).hexdigest() + ".json")
        if path.exists() and not self.refresh:
            self.hits += 1
            return json.loads(path.read_text(encoding="utf8"))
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
                if code in (301, 302, 303, 307, 308):
                    target = urljoin(target, response.headers["Location"])
                    parsed = urlsplit(target)
                    host = parsed.hostname or ""
                    redirects += 1
                    if (redirects > 5 or parsed.scheme != "https" or
                        not (host in {"musicbrainz.org", "coverartarchive.org", "archive.org"}
                             or host.endswith(".archive.org"))):
                        raise ValueError("unexpected redirect")
                    continue
                if code in (200, 404):
                    record = {"url": url, "fetched": datetime.now(timezone.utc).date().isoformat(),
                              "status": code, "body": response.json() if code == 200 else None}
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
                    delay = float(retry) if retry.isdecimal() else parsedate_to_datetime(retry).timestamp() - time.time()
            except (requests.Timeout, requests.ConnectionError) as exc:
                self.events.append([url, type(exc).__name__])
            attempts += 1
            if attempts >= 3 or delay > 60:
                raise RuntimeError(f"retry later: {url}")
            self.sleep(max(delay, 2 ** attempts))

    def probe(self, url):
        """Status code of a URL without following redirects, cached like fetch.

        Used for the Cover Art Archive: a 3xx means the front image exists and
        404 means it does not. Avoiding the redirect keeps us off archive.org's
        index.json, which is far slower than a simple existence check."""
        path = self.cache / (hashlib.sha256(url.encode()).hexdigest() + ".probe")
        if path.exists() and not self.refresh:
            self.hits += 1
            return json.loads(path.read_text(encoding="utf8"))["status"]
        attempts = 0
        while True:
            if self.calls >= self.budget:
                raise BudgetExceeded(f"request budget {self.budget} exhausted")
            if self.calls:
                self.sleep(1.1)
            self.calls += 1
            delay = 0
            try:
                response = self.get(url, headers=self.headers, timeout=(5, 15),
                                    allow_redirects=False)
                code = response.status_code
                self.events.append([url, code])
                if code in (200, 301, 302, 303, 307, 308, 404):
                    record = {"url": url, "status": code,
                              "fetched": datetime.now(timezone.utc).date().isoformat()}
                    path.parent.mkdir(parents=True, exist_ok=True)
                    tmp = path.with_suffix(".tmp")
                    tmp.write_text(json.dumps(record, ensure_ascii=False), encoding="utf8")
                    tmp.replace(path)
                    return code
                if code not in (429, 500, 502, 503, 504):
                    response.raise_for_status()
                    raise ValueError("unexpected HTTP response")
                retry = response.headers.get("Retry-After")
                if retry:
                    delay = (float(retry) if retry.isdecimal()
                             else parsedate_to_datetime(retry).timestamp() - time.time())
            except (requests.Timeout, requests.ConnectionError) as exc:
                self.events.append([url, type(exc).__name__])
            attempts += 1
            if attempts >= 3 or delay > 60:
                raise RuntimeError(f"retry later: {url}")
            self.sleep(max(delay, 2 ** attempts))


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
                                        "inc": "release-groups"}))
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
    """One remote seed entry for an album release-group. The cover is hotlinked
    from the Cover Art Archive, never downloaded, and the metadata comes from
    MusicBrainz (CC0). `date` is the group's first release date."""
    rg = group["id"]
    title = group.get("title") or "?"
    first = group.get("first-release-date") or None
    return dict(
        id="mb-" + rg, group="mb-" + rg, title=title, artist=artist_name,
        artistId="artist-" + artist_mbid, artistMbid=artist_mbid,
        date=first, genre=genre, country=None, edition=None,
        groupTitle=title, groupMbid=rg, firstDate=first,
        source="https://musicbrainz.org/release-group/" + rg, fetched=fetched,
        remote=dict(url=CAA_RG + rg + "/front-500", source=CAA_RG + rg))


def harvest(client, roster, limit=0, per_artist=0):
    """Collect album release-groups with a front cover for a roster of artists.
    Returns (seed entries, report). The client cache makes re-runs resume where
    they stopped: completed searches, browses and cover checks are served from
    cache, only missing items hit the network again.

    `per_artist` caps how many albums one artist contributes (0 = no cap), so a
    few prolific artists cannot crowd out the rest of the roster."""
    seeds, seen = [], set()
    report = {"artists": [], "total": 0, "withCover": 0, "noCover": 0}
    for entry in roster:
        rec = dict(name=entry.get("name"), genre=entry.get("genre"),
                   artistMbid=None, groups=0, added=0, failed=None)
        try:
            artists = search_artist(client, entry["name"])
            if not artists:
                rec["failed"] = "artist not found"
                report["artists"].append(rec)
                continue
            best = artists[0]
            name = best.get("name") or entry["name"]
            rec["artistMbid"] = best["id"]
            rec["name"] = name
            offset, total, fetched = 0, None, None
            while True:
                if limit and len(seeds) >= limit:
                    break
                groups, meta = album_groups(client, best["id"], offset=offset)
                fetched = meta["fetched"]
                if total is None:
                    total = meta["count"]
                for g in groups:
                    if limit and len(seeds) >= limit:
                        break
                    if per_artist and rec["added"] >= per_artist:
                        break
                    rg = g.get("id")
                    rec["groups"] += 1
                    if not rg or rg in seen:
                        continue
                    status = client.probe(CAA_RG + rg + "/front-500")
                    if status in (200, 301, 302, 303, 307, 308):
                        seen.add(rg)
                        seeds.append(remote_seed(best["id"], name, g, entry.get("genre"), fetched))
                        rec["added"] += 1
                    else:
                        report["noCover"] += 1
                if per_artist and rec["added"] >= per_artist:
                    break
                if not groups or (total is not None and offset + 100 >= total):
                    break
                if limit and len(seeds) >= limit:
                    break
                offset += 100
        except BudgetExceeded as exc:
            # A cache miss under a spent budget means this artist was never
            # fetched. Skip it and keep going: later artists may still be in
            # the cache, and a resumable re-run must not stop at the first gap.
            rec["failed"] = "budget: %s" % exc
            report["artists"].append(rec)
            continue
        except (RuntimeError, ValueError) as exc:
            rec["failed"] = str(exc)[:200]
        report["artists"].append(rec)
    report["total"] = len(seeds)
    report["withCover"] = len(seeds)
    return seeds, report
