"""Compile a reviewed JSON seed list through a versioned SQLite snapshot."""
import hashlib
import json
import re
import sqlite3
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path

import jsonschema

from .features import features_for_catalog

ROOT = Path(__file__).resolve().parents[1]
WORK = ROOT / "workspace"
DATA = ROOT / "data"


def read(path):
    return json.loads(path.read_text(encoding="utf8"))


def save(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(obj, ensure_ascii=False, indent=2) + "\n", encoding="utf8")
    tmp.replace(path)


def digest(content):
    return hashlib.sha256(content).hexdigest()


def save_batch(work, doc, stamp=None):
    """Persist one candidate batch under work/batches with a unique timestamp.
    Old batches are kept; the newest file holds the cumulative state after
    the latest run. Batch files are private workspace records, never public
    catalog input."""
    stamp = stamp or datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S-%f")
    name = f"releases-{doc['artist']}-{stamp}.json"
    path = Path(work) / "batches" / name
    save(path, dict(doc, batch=name, generated=datetime.now(timezone.utc).isoformat()))
    return path


def read_batch(path):
    """Load one candidate batch and refuse files that are not batches."""
    doc = read(path)
    if (not isinstance(doc, dict) or "artist" not in doc
            or not isinstance(doc.get("releases"), list)
            or not all(isinstance(r, dict) for r in doc["releases"])):
        raise ValueError(f"not a candidate batch: {path}")
    return doc


def compare_candidates(rows, seeds):
    """Flag which candidates are already represented in the reviewed seeds,
    either as the same release or as another release of the same group."""
    known = {s.get("mbid") for s in seeds if s.get("mbid")}
    groups = {s.get("groupMbid") for s in seeds if s.get("groupMbid")}
    return [dict(known=bool(r.get("mbid") and r["mbid"] in known),
                 knownGroup=bool((r.get("group") or {}).get("mbid")
                                 and r["group"]["mbid"] in groups))
            for r in rows]


def select_mbids(batch, picks):
    """Resolve zero-based picks to distinct release MBIDs in pick order."""
    releases = batch["releases"]
    seen, chosen = set(), []
    for i in picks:
        if not 0 <= i < len(releases):
            raise ValueError(f"pick {i} out of range 0..{len(releases)-1}")
        mid = releases[i].get("mbid")
        if not mid:
            raise ValueError(f"batch entry {i} has no release MBID")
        if mid in seen:
            continue
        seen.add(mid)
        chosen.append(mid)
    return chosen


def format_batch(batch, flags=None):
    """Human-readable listing of one candidate batch."""
    lines = [f"batch {batch.get('batch') or 'unknown'} · artist {batch['artist']} · "
             f"{len(batch['releases'])} candidates · status {batch.get('status')}"]
    for i, r in enumerate(batch["releases"]):
        mark = ""
        if flags:
            mark = "已收录" if flags[i]["known"] else "同组" if flags[i]["knownGroup"] else "新"
        title = r.get("title") or "?"
        date = r.get("date") or "????"
        country = r.get("country") or "?"
        fmts = "/".join(m.get("format") or "?" for m in r.get("media") or []) or "?"
        group = (r.get("group") or {}).get("title") or "?"
        artists = ", ".join(a.get("name") or "?" for a in r.get("artists") or []) or "?"
        mid = (r.get("mbid") or "?")[:8]
        lines.append(f" {i:>3}  [{mark or '-'}]  {title} ({date}, {country})  "
                     f"{fmts}  {group} · {artists} · {mid}")
    return "\n".join(lines)


def identity(prefix, name):
    return prefix + "-" + digest(name.encode())[:24]


def normalize(item, rights):
    key = item["id"]
    name = item["artist"].strip()
    title = item["title"].strip()
    art = None
    if item.get("cover"):
        ref = item["cover"]
        a = rights[ref]
        art = dict(id="front-" + key, role="front", artwork=dict(
            id="cover-" + ref, src="covers/" + a["file"], sha256=a["sha256"], license=a["license"],
            source=dict(id=("bumpfoot-" if a.get("attribution") else "commons-") + ref, url=a["url"], fetched=a["fetched"]),
            creator=(dict(id=identity("credit", a["creator"]), name=a["creator"]) if a["creator"] else None),
            **({"attribution": a["attribution"]} if a.get("attribution") else {}),
            rights={k: a[k] for k in ("display", "process", "redistribute", "ml")}))
    remote = None
    if item.get("remote"):
        r = item["remote"]
        if not r.get("url") or not r["url"].startswith("https://coverartarchive.org/"):
            raise ValueError(f"remote cover must hotlink coverartarchive.org: {key}")
        remote = dict(url=r["url"], source=dict(
            id="caa-" + key, url=r.get("source") or r["url"], fetched=item["fetched"]))
    availability = "included" if art else ("remote" if remote else "unknown")
    return dict(id=key, mbid=item.get("mbid"), title=title, date=item.get("date") or None,
                country=item.get("country"), edition=item.get("edition"), genre=item.get("genre"),
                group=dict(id="rg-" + item["group"], title=item.get("groupTitle", title),
                           mbid=item.get("groupMbid"), firstDate=item.get("firstDate") or None),
                artists=[dict(id=item.get("artistId") or identity("artist", name), name=name,
                              mbid=item.get("artistMbid"))],
                usage=art, remote=remote, availability=availability,
                source=dict(id="src-" + key, url=item["source"], fetched=item["fetched"]))


def validate(doc):
    schema = read(ROOT / "schemas/catalog.schema.json")
    jsonschema.Draft202012Validator(schema, format_checker=jsonschema.FormatChecker()).validate(doc)
    ids, mbids, groups = set(), set(), {}
    for r in doc["releases"]:
        if r["id"] in ids or r["id"].startswith("local-") or r["mbid"] in mbids:
            raise ValueError(f"duplicate or reserved id {r['id']}")
        ids.add(r["id"])
        if r["mbid"]:
            mbids.add(r["mbid"])
        group = r["group"]
        if groups.setdefault(group["id"], group) != group:
            raise ValueError("inconsistent release group")
        if bool(r["usage"]) != (r["availability"] == "included"):
            raise ValueError("inconsistent artwork availability")
        if bool(r["remote"]) != (r["availability"] == "remote"):
            raise ValueError("inconsistent remote artwork")
        if r["remote"]:
            rg = group["mbid"]
            caa = f"https://coverartarchive.org/release-group/{rg}"
            if (not rg or r["mbid"] or r["remote"]["url"] != caa + "/front-500"
                    or r["remote"]["source"]["url"] != caa
                    or r["source"]["url"] != f"https://musicbrainz.org/release-group/{rg}"):
                raise ValueError("inconsistent release-group link")
        if r["usage"]:
            art = r["usage"]["artwork"]
            if not art["creator"] and not art.get("attribution", "").strip():
                raise ValueError("missing attribution")
        if not r["title"].strip() or any(not a["name"].strip() for a in r["artists"]):
            raise ValueError("empty name")
    if "features" in doc:
        artwork = {r["usage"]["artwork"]["id"]: r["usage"]["artwork"] for r in doc["releases"] if r["usage"]}
        feats = set()
        for feat in doc["features"]:
            if feat["id"] in feats:
                raise ValueError(f"duplicate feature {feat['id']}")
            feats.add(feat["id"])
            if feat["artworkId"] not in artwork:
                raise ValueError(f"feature references unknown artwork {feat['artworkId']}")
            art = artwork[feat["artworkId"]]
            if (not art["rights"]["process"] or art["sha256"] != feat["sha256"]
                    or art["src"] != feat["file"]):
                raise ValueError("unauthorized or stale feature")


def persist(doc, path):
    """A release keeps its key when metadata changes. Version history stays private."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(path)) as db, db:
        if db.execute("PRAGMA user_version").fetchone()[0] not in (0, 1):
            raise ValueError("unsupported workspace schema")
        db.execute("CREATE TABLE IF NOT EXISTS history (id TEXT, hash TEXT, body TEXT, "
                   "seen TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(id,hash))")
        db.execute("CREATE TABLE IF NOT EXISTS snapshot (mode TEXT, pos INTEGER, id TEXT, "
                   "hash TEXT, PRIMARY KEY(mode,id))")
        db.execute("PRAGMA user_version=1")
        db.execute("DELETE FROM snapshot WHERE mode=?", (doc["mode"],))
        for pos, r in enumerate(doc["releases"]):
            body = json.dumps(r, sort_keys=True, ensure_ascii=False)
            sha = digest(body.encode())
            db.execute("INSERT OR IGNORE INTO history(id,hash,body) VALUES (?,?,?)", (r["id"],sha,body))
            db.execute("INSERT INTO snapshot VALUES (?,?,?,?)", (doc["mode"],pos,r["id"],sha))
        records = db.execute("SELECT body FROM snapshot JOIN history USING(id,hash) "
                             "WHERE mode=? ORDER BY pos", (doc["mode"],))
        return dict(doc, releases=[json.loads(body) for body, in records])


def build(seeds, mode="public", dry=False, work=WORK, data=DATA, extra=None):
    if mode == "demo":
        seeds = seeds[:5]
    rights = read(data / "rights.json")
    if mode != "personal" and extra:
        raise ValueError("network records require personal review")
    rows = [normalize(s, rights) for s in seeds] + (extra or [])
    doc = dict(version=1, mode=mode, releases=rows)
    if mode != "personal":
        doc["features"] = features_for_catalog(seeds, rights, data)["features"]
    validate(doc)
    assets = {}
    for row in rows:
        if usage := row["usage"]:
            a = usage["artwork"]
            src = data / a["src"]
            if not src.resolve().is_relative_to((data / "covers").resolve()):
                raise ValueError("invalid asset location")
            buf = src.read_bytes()
            if digest(buf) != a["sha256"]:
                raise ValueError(f"checksum failed: {a['id']}")
            assets[a["src"]] = buf
    if dry:
        return doc
    doc = persist(doc, work / "garden.sqlite")
    validate(doc)
    out = work / mode
    for name, content in assets.items():
        target = out / name
        target.parent.mkdir(parents=True, exist_ok=True)
        if not target.exists() or target.read_bytes() != content:
            target.write_bytes(content)
    # Drop stale assets only in the generated covers directory, never in data/.
    if (out / "covers").is_dir():
        for path in (out / "covers").iterdir():
            if (path.is_file() and re.fullmatch(r"[a-z0-9-]+\.(jpg|webp|png)", path.name)
                    and "covers/" + path.name not in assets):
                path.unlink()
    save(out / "catalog.json", doc)
    return doc
