"""Keep source batches private. Only validated, additive metadata enters bulk."""
import sqlite3
import json
from contextlib import closing
from datetime import datetime, timezone

from .catalog import DATA, WORK, build, digest, read, save
from .sources import harvest


def group_ids(seeds):
    return {s["groupMbid"] for s in seeds if s.get("groupMbid")}


def merge(rows, data=DATA, work=WORK, stage=False):
    """Serialize writers, re-read the latest version, never remove or replace a row."""
    work.mkdir(parents=True, exist_ok=True)
    path = data / "bulk.json"
    with closing(sqlite3.connect(work / "growth.sqlite", timeout=90)) as lock, lock:
        lock.execute("BEGIN IMMEDIATE")
        base = read(path) if path.exists() else []
        original = read(data / "seeds.json")
        seen = group_ids(original + base)
        delta = []
        for row in rows:
            if row["groupMbid"] not in seen:
                if not row.get("remote") or row.get("cover"):
                    raise ValueError("expected remote metadata only")
                delta.append(row)
                seen.add(row["groupMbid"])
        if delta:
            build(original + base + delta, dry=True, data=data)
            if not stage:
                save(path, base + delta)
        return dict(before=len(base), new=len(delta), merged=0 if stage else len(delta),
                    after=len(base) + (0 if stage else len(delta)),
                    sha256=digest(path.read_bytes()) if path.exists() else None)


def missing_artists(roster, data=DATA):
    bulk = data / "bulk.json"
    represented = {row.get("artistMbid") for row in
                   read(data / "seeds.json") + (read(bulk) if bulk.exists() else [])}
    return [a for a in roster if not a.get("artistMbid") or a["artistMbid"] not in represented]


def retry_roster(roster, report):
    """Prioritize artists that never got a turn before retrying the failing host."""
    waiting, attempted = [], []
    for artist, rec in zip(roster, report["artists"]):
        if rec["failed"]:
            if rec["failed"].startswith(("paused", "budget")):
                waiting.append(artist)
            else:
                attempted.append(artist)
    return waiting + roster[len(report["artists"]):] + attempted


def run_harvest(client, roster, limit, per_artist, out, data=DATA, work=WORK):
    tag = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S-%f")
    batch = work / "batches" / f"harvest-{tag}.json"
    base = data / "bulk.json"
    known = group_ids(read(data / "seeds.json")) | (group_ids(read(base)) if base.exists() else set())
    rows, report = harvest(client, roster, limit, per_artist, known)
    report.update(requests=client.calls, cacheHits=client.hits, events=client.events,
                  batch=batch.name, quota=client.budget, limit=limit, perArtist=per_artist)
    report["retry"] = retry_roster(roster, report)
    report["searchRequests"] = sum("/artist?query=" in url for url, _ in client.events)
    report["busyResponses"] = sum(status == 503 for _, status in client.events)
    save(batch, dict(report, candidates=rows))
    try:
        report.update(merge(rows, data, work, stage=bool(out)))
    except Exception as exc:
        report.update(status="rejected", error=str(exc)[:500], retry=roster)
        save(work / "reports" / f"harvest-{tag}.json", report)
        save(work / "reports" / "harvest.json", report)
        raise
    if out:
        save(out, rows)
    save(work / "reports" / f"harvest-{tag}.json", report)
    save(work / "reports" / "harvest.json", report)
    return report


def history(key, mode, work=WORK):
    """Immutable content revisions, ordered by first observation."""
    with closing(sqlite3.connect((work / "garden.sqlite").resolve().as_uri() + "?mode=ro", uri=True)) as db:
        return [dict(hash=h, firstSeen=t, current=bool(active), body=json.loads(body))
                for h, t, active, body in db.execute(
                    "SELECT h.hash,h.seen,s.id IS NOT NULL,h.body FROM history h "
                    "LEFT JOIN snapshot s ON h.id=s.id AND h.hash=s.hash AND s.mode=? "
                    "WHERE h.id=? ORDER BY h.rowid", (mode, key))]
