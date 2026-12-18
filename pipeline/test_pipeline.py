import copy
import json
import sqlite3
import subprocess
import sys
from io import BytesIO
from pathlib import Path
from types import SimpleNamespace

import jsonschema
import pytest
import requests
from PIL import Image

from .catalog import (DATA, ROOT, WORK, build, compare_candidates, format_batch, read,
                      read_batch, save, save_batch, select_mbids, validate)
from .features import color_search, extract, features_for_catalog, gradient_sort
from .sources import (BudgetExceeded, Client, collect_releases, harvest, lookup,
                      normalize_release, remote_seed, search)

SEEDS = read(DATA / "seeds.json")
MID = "76df3287-6cda-33eb-8e9a-044b5e15ffdd"


class Scripted:
    """Fake requests.get that pops one action per call: a page response, an
    int status code, or 'timeout'."""

    def __init__(self, actions):
        self.actions = list(actions)

    def __call__(self, url, **kw):
        action = self.actions.pop(0)
        if action == "timeout":
            raise requests.Timeout()
        if isinstance(action, int):
            return SimpleNamespace(status_code=action, headers={"Retry-After": "5"},
                                   json=lambda: {"id": "fixture"})
        return action


def page(offset, items, count):
    return SimpleNamespace(status_code=200, headers={},
                           json=lambda: {"release-offset": offset, "release-count": count,
                                         "releases": items})


def rel(mid, group, title, date=None, country=None):
    return {"id": mid, "title": title, "date": date, "country": country,
            "release-group": {"id": group, "title": title, "primary-type": "Album"},
            "artist-credit": [{"name": "Fixture", "artist": {"id": "a-1", "name": "Fixture"}}],
            "media": [{"format": "CD", "track-count": 8}]}


def cand(mid, group, title, date=None, country=None):
    return normalize_release(rel(mid, group, title, date, country), "2026-12-15")


def solid(rgb, size=32):
    """PNG bytes of one solid color, for deterministic feature fixtures."""
    out = BytesIO()
    Image.new("RGB", (size, size), rgb).save(out, format="PNG")
    return out.getvalue()


def features(rows):
    return [dict(id=r["id"], avg=r["avg"]) for r in rows]


def test_round_trip_and_history(tmp_path):
    rows = copy.deepcopy(SEEDS)
    for _ in range(2):
        doc = build(rows, work=tmp_path)
        assert read(tmp_path / "public/catalog.json") == doc
    pair = [r for r in doc["releases"] if r["group"]["id"] == "rg-capturas"]
    assert len(pair)==2 and pair[0]["id"] != pair[1]["id"]
    rows[0]["date"] = None
    build(rows[:1], work=tmp_path)
    with sqlite3.connect(tmp_path / "garden.sqlite") as db:
        assert db.execute("SELECT count(*) FROM history").fetchone()[0] == len(rows)+1
    assert len(list((tmp_path / "public/covers").iterdir()))==1


def test_validation(tmp_path):
    doc = build(SEEDS, dry=True, work=tmp_path)
    assert not list(tmp_path.iterdir())
    with pytest.raises(ValueError):
        build(SEEDS*2,dry=True)
    first = doc["releases"][0]
    first["date"] = None
    validate(doc)
    first["usage"]["artwork"]["rights"]["redistribute"] = False
    with pytest.raises(jsonschema.ValidationError):
        validate(doc)
    first["usage"]=None
    first["availability"]="unknown"
    del first["id"]
    with pytest.raises(jsonschema.ValidationError):
        validate(doc)


def mock_client(tmp, codes, budget=5):
    waits=[]
    def get(url, **kw):
        step=codes.pop(0)
        if step=="timeout":
            raise requests.Timeout()
        return SimpleNamespace(status_code=step,headers={"Retry-After":"5","Location":"https://archive.org/x"},
                               json=lambda: {"id":"fixture"})
    return Client(tmp,"https://example.org",budget,get=get,sleep=waits.append),waits


@pytest.mark.parametrize("code",[429,503,"timeout"])
def test_retry_and_cache(tmp_path,code):
    c, waits = mock_client(tmp_path,[code,200])
    for _ in range(2):
        assert search(c,"artist","fixture")["status"]==200
    assert c.calls==2 and c.hits==1
    assert (2 if code=="timeout" else 5) <= waits[0] <= 8 and waits[1:] == [1.1]


def test_limit_missing_resume(tmp_path):
    c,_=mock_client(tmp_path,[404,307,200],2)
    assert c.fetch("https://musicbrainz.org/absent")["body"] is None
    with pytest.raises(BudgetExceeded):
        c.fetch("https://coverartarchive.org/item")
    resumed,_=mock_client(tmp_path,[],0)
    assert resumed.fetch("https://musicbrainz.org/absent")["status"]==404


def test_terminal_timeout(tmp_path):
    c,_=mock_client(tmp_path,["timeout"]*3)
    with pytest.raises(RuntimeError):
        c.fetch("https://musicbrainz.org/test")
    assert not list(tmp_path.iterdir())


def test_caa_does_not_imply_rights(tmp_path):
    mid=SEEDS[0]["mbid"]
    fake=SimpleNamespace(fetch=lambda url: {"fetched":"2026-12-15","body":
        {"id":mid,"title":"Fixture","release-group":{"id":SEEDS[0]["groupMbid"],"title":"Fixture"},
         "artist-credit":[{"name":"Fixture","artist":{"id":SEEDS[0]["artistMbid"]}}]}
        if "musicbrainz" in url else {"images":[{"front":True}]}})
    row=lookup(fake,mid)
    assert row["usage"] is None and row["availability"]=="unverified"
    build([], "personal", extra=[row],work=tmp_path)
    assert not (tmp_path/"public").exists()
    with pytest.raises(ValueError):
        build([],extra=[row],work=tmp_path)


def test_collect_releases_pages_dedup_groups(tmp_path):
    script = Scripted([page(0, [rel("r1", "g1", "First Edition", "2014-01-01", "AR"),
                                rel("r1", "g1", "First Edition duplicate")], 3),
                       page(2, [rel("r2", "g1", "Second Edition", "2016-05-05", "GB")], 3)])
    client = Client(tmp_path, "https://example.org", 5, get=script, sleep=lambda _: None)
    doc = collect_releases(client, MID, page_size=2)
    assert doc["status"] == "complete"
    assert doc["stop"] == dict(reason="exhausted", page=2, detail=None)
    assert doc["duplicates"] == 1 and doc["releaseCount"] == 3
    assert doc["mbids"] == ["r1", "r2"]
    first, second = doc["releases"]
    assert first["country"] == "AR" and first["date"] == "2014-01-01"
    assert second["country"] == "GB" and second["date"] == "2016-05-05"
    assert first["group"]["mbid"] == second["group"]["mbid"] == "g1"
    assert first["id"] != second["id"] and first["mbid"] != second["mbid"]
    assert first["media"][0]["format"] == "CD"
    assert not script.actions


def test_collect_releases_keeps_partial_and_resumes(tmp_path):
    first = Scripted([page(0, [rel("r1", "g1", "First")], 5), 503, 503, 503])
    client = Client(tmp_path, "https://example.org", 10, get=first, sleep=lambda _: None)
    doc = collect_releases(client, MID, page_size=2)
    assert doc["status"] == "partial" and doc["stop"]["reason"] == "error"
    assert doc["mbids"] == ["r1"]
    assert doc["failed"][0]["offset"] == 2 and doc["failed"][0]["reason"] == "error"
    assert doc["failed"][0]["detail"].startswith("retry later:")
    assert doc["unprocessed"] == [dict(offset=4)]
    assert not first.actions
    second = Scripted([page(2, [rel("r2", "g1", "Second")], 5),
                       page(4, [rel("r3", "g2", "Third")], 5)])
    resumed = Client(tmp_path, "https://example.org", 5, get=second, sleep=lambda _: None)
    doc = collect_releases(resumed, MID, page_size=2)
    assert doc["status"] == "complete"
    assert doc["mbids"] == ["r1", "r2", "r3"]
    assert resumed.calls == 2 and resumed.hits == 1
    assert not second.actions


def test_collect_releases_budget_partial_then_cache_only(tmp_path):
    first = Scripted([page(0, [rel("r1", "g1", "First")], 5),
                      page(2, [rel("r2", "g1", "Second")], 5)])
    client = Client(tmp_path, "https://example.org", 2, get=first, sleep=lambda _: None)
    doc = collect_releases(client, MID, page_size=2)
    assert doc["status"] == "partial" and doc["stop"]["reason"] == "budget"
    assert doc["mbids"] == ["r1", "r2"]
    assert doc["failed"] == [dict(offset=4, reason="budget",
                                  detail="request budget 2 exhausted")]
    assert doc["unprocessed"] == []
    assert not first.actions
    second = Scripted([page(4, [rel("r3", "g2", "Third")], 5)])
    resumed = Client(tmp_path, "https://example.org", 5, get=second, sleep=lambda _: None)
    doc = collect_releases(resumed, MID, page_size=2)
    assert doc["status"] == "complete" and doc["mbids"] == ["r1", "r2", "r3"]
    assert resumed.calls == 1 and resumed.hits == 2
    assert not second.actions
    cached = Client(tmp_path, "https://example.org", 0, get=Scripted([]), sleep=lambda _: None)
    doc = collect_releases(cached, MID, page_size=2)
    assert doc["status"] == "complete" and doc["mbids"] == ["r1", "r2", "r3"]
    assert cached.calls == 0 and cached.hits == 3


def test_collect_releases_malformed_page_is_error(tmp_path):
    bad = SimpleNamespace(status_code=200, headers={}, json=lambda: {"release-count": 5})
    script = Scripted([page(0, [rel("r1", "g1", "First")], 5), bad])
    client = Client(tmp_path, "https://example.org", 5, get=script, sleep=lambda _: None)
    doc = collect_releases(client, MID, page_size=2)
    assert doc["status"] == "partial"
    assert doc["failed"][0]["reason"] == "error"
    assert "unexpected release browse payload" in doc["failed"][0]["detail"]


def test_collect_releases_page_cap(tmp_path):
    script = Scripted([page(0, [rel("r1", "g1", "First"), rel("r2", "g1", "Second")], 9)])
    client = Client(tmp_path, "https://example.org", 5, get=script, sleep=lambda _: None)
    doc = collect_releases(client, MID, pages=1, page_size=2)
    assert doc["status"] == "complete" and doc["stop"]["reason"] == "pages"
    assert doc["requestedPages"] == 1
    assert doc["mbids"] == ["r1", "r2"]


def test_save_batch_never_overwrites_and_stays_out_of_public(tmp_path):
    script = Scripted([page(0, [rel("r1", "g1", "First")], 1)])
    client = Client(tmp_path, "https://example.org", 5, get=script, sleep=lambda _: None)
    doc = collect_releases(client, MID, page_size=2)
    first = save_batch(tmp_path, doc, stamp="20261215-000000")
    second = save_batch(tmp_path, doc, stamp="20261215-000001")
    assert first != second and first.exists() and second.exists()
    assert first.parent == tmp_path / "batches"
    stored = read(first)
    assert stored["batch"] == "releases-" + MID + "-20261215-000000.json"
    assert stored["releases"][0]["mbid"] == "r1"
    built = build(SEEDS, work=tmp_path)
    assert len(built["releases"]) == len(SEEDS)
    assert all(not r["id"].startswith("mb-") for r in built["releases"])
    assert read(tmp_path / "public/catalog.json") == built


def test_cli_releases_dry_run_and_mode_guard():
    run = subprocess.run([sys.executable, "-m", "pipeline", "releases", "--mode", "personal",
                          "--artist", MID, "--dry-run"],
                         capture_output=True, text=True, cwd=ROOT)
    assert run.returncode == 0 and "network disabled" in run.stdout
    guarded = subprocess.run([sys.executable, "-m", "pipeline", "releases",
                              "--artist", MID, "--dry-run"],
                             capture_output=True, text=True, cwd=ROOT)
    assert guarded.returncode != 0 and "personal" in guarded.stderr


def test_select_review_compare_and_pick():
    batch = {"artist": MID, "status": "complete",
             "releases": [cand(MID, "g-known", "Known"),
                          cand("r2", "g2", "Second"),
                          cand("r2", "g2", "Second duplicate"),
                          {"title": "no id", "date": None}]}
    seeds = [{"mbid": MID, "groupMbid": "g-known"}]
    flags = compare_candidates(batch["releases"], seeds)
    assert flags[0] == dict(known=True, knownGroup=True)
    assert flags[1] == dict(known=False, knownGroup=False)
    assert select_mbids(batch, [0, 2, 2, 1]) == [MID, "r2"]
    with pytest.raises(ValueError):
        select_mbids(batch, [4])
    with pytest.raises(ValueError):
        select_mbids(batch, [3])
    text = format_batch(batch, flags)
    assert "已收录" in text and "新" in text and "同组" not in text
    assert "no id" in text and "Second" in text


def test_read_batch_refuses_other_files(tmp_path):
    path = tmp_path / "x.json"
    save(path, {"releases": "nope"})
    with pytest.raises(ValueError):
        read_batch(path)
    save(path, SEEDS)
    with pytest.raises(ValueError):
        read_batch(path)
    batch = {"artist": MID, "releases": []}
    save(path, batch)
    assert read_batch(path) == batch


def test_feature_solid_colors_and_zones():
    red = extract(solid((255, 0, 0)))
    assert red["avg"] == dict(h=0.0, s=1.0, v=1.0)
    assert red["dominant"][0]["hex"] == "#f00000"
    assert red["dominant"][0]["fraction"] == 1.0
    white = extract(solid((255, 255, 255)))
    assert white["avg"]["s"] == 0.0 and white["avg"]["v"] == 1.0
    black = extract(solid((0, 0, 0)))
    assert black["avg"]["v"] == 0.0
    gray = extract(solid((128, 128, 128)))
    assert gray["avg"]["s"] == 0.0 and abs(gray["avg"]["v"] - 0.5) < 0.01
    assert sum(red["histogram"]["counts"]) == 32 * 32
    assert len(red["zones"]["values"]) == 9
    tiny = extract(solid((255, 0, 0), size=2))
    assert tiny["zones"]["values"] == []


def test_feature_checksum_and_determinism():
    buf = solid((10, 200, 60))
    with pytest.raises(ValueError):
        extract(buf, sha256="0" * 64)
    assert extract(buf) == extract(buf)
    assert extract(buf, sha256=extract(buf)["sha256"])["algorithmVersion"] == "hsv-v1"


def test_feature_color_search_and_gradient():
    rows = [extract(solid(c)) for c in ((255, 0, 0), (0, 255, 0), (0, 0, 255))]
    rows = [dict(id=str(i), **f) for i, f in enumerate(rows)]
    assert color_search(rows, (0.0, 1.0, 1.0), k=1)[0][0] == "0"
    assert color_search(rows, (2 / 3, 1.0, 1.0), k=1)[0][0] == "2"
    assert [f["id"] for f in gradient_sort(rows)] == ["0", "1", "2"]
    with pytest.raises(ValueError):
        color_search(rows, (0.0, 0.0, 0.0), k=0)


def test_features_for_catalog_real():
    doc = features_for_catalog(SEEDS, read(DATA / "rights.json"), DATA)
    rights = read(DATA / "rights.json")
    assert doc["count"] == len(SEEDS) >= 100 and doc["skipped"] == []
    ids = [f["id"] for f in doc["features"]]
    assert len(set(ids)) == len(ids)
    for feat in doc["features"]:
        ref = feat["artworkId"].removeprefix("cover-")
        assert feat["sha256"] == rights[ref]["sha256"]
        assert feat["file"] == "covers/" + rights[ref]["file"]
        assert sum(feat["histogram"]["counts"]) == 64 * 64
        assert 0 <= feat["avg"]["h"] < 1 and 0 <= feat["avg"]["s"] <= 1
        assert 0 <= feat["avg"]["v"] <= 1 and feat["dominant"]
        assert sum(d["fraction"] for d in feat["dominant"]) <= 1.0001


def test_build_embeds_features_and_validate_checks_them(tmp_path):
    doc = build(SEEDS, dry=True, work=tmp_path)
    arts = {r["usage"]["artwork"]["id"] for r in doc["releases"] if r["usage"]}
    assert len(doc["features"]) == len(SEEDS) >= 100
    assert {f["artworkId"] for f in doc["features"]} == arts
    demo = build(SEEDS, "demo", dry=True, work=tmp_path)
    assert len(demo["features"]) == 5
    personal = build([], "personal", extra=[], dry=True, work=tmp_path)
    assert "features" not in personal
    broken = copy.deepcopy(doc)
    broken["features"] = [broken["features"][0], broken["features"][0]]
    with pytest.raises(ValueError):
        validate(broken)
    broken["features"] = [dict(broken["features"][0], id="feat-ghost",
                               artworkId="cover-ghost")]
    with pytest.raises(ValueError):
        validate(broken)


def test_features_process_refusal():
    rights = copy.deepcopy(read(DATA / "rights.json"))
    ref = SEEDS[0]["cover"]
    rights[ref]["process"] = False
    doc = features_for_catalog(SEEDS[:1], rights, DATA)
    assert doc["count"] == 0
    assert doc["skipped"] == [dict(id=SEEDS[0]["id"], reason="process not allowed")]


def test_cli_features_dry_run():
    run = subprocess.run([sys.executable, "-m", "pipeline", "features", "--dry-run"],
                         capture_output=True, text=True, cwd=ROOT)
    assert run.returncode == 0 and "dry-run" in run.stdout
    assert f"{len(SEEDS)} would be processed" in run.stdout


def test_cli_select_review_pick_and_guarded_out(tmp_path):
    batch_path = tmp_path / "batch.json"
    save(batch_path, {"artist": MID, "status": "complete",
                      "releases": [cand(MID, "g1", "Known")]})
    listing = subprocess.run([sys.executable, "-m", "pipeline", "select",
                              "--batch", str(batch_path), "--compare"],
                             capture_output=True, text=True, cwd=ROOT)
    assert listing.returncode == 0 and "candidates" in listing.stdout
    picked = subprocess.run([sys.executable, "-m", "pipeline", "select",
                             "--batch", str(batch_path), "--pick", "0"],
                            capture_output=True, text=True, cwd=ROOT)
    assert picked.returncode == 0 and json.loads(picked.stdout) == [MID]
    outside = subprocess.run([sys.executable, "-m", "pipeline", "select",
                              "--batch", str(batch_path), "--pick", "0",
                              "--out", str(tmp_path / "seed.json")],
                             capture_output=True, text=True, cwd=ROOT)
    assert outside.returncode != 0 and "workspace" in outside.stderr
    public_guard = subprocess.run([sys.executable, "-m", "pipeline", "select",
                                   "--batch", str(batch_path), "--pick", "0",
                                   "--out", str(WORK / "public" / "seed.json")],
                                  capture_output=True, text=True, cwd=ROOT)
    assert public_guard.returncode != 0 and "public" in public_guard.stderr
    demo_guard = subprocess.run([sys.executable, "-m", "pipeline", "select",
                                 "--batch", str(batch_path), "--pick", "0",
                                 "--out", str(WORK / "demo" / "seed.json")],
                                capture_output=True, text=True, cwd=ROOT)
    assert demo_guard.returncode != 0 and "demo" in demo_guard.stderr
    dry = subprocess.run([sys.executable, "-m", "pipeline", "select",
                          "--batch", str(batch_path), "--pick", "0",
                          "--out", str(WORK / "候选-test.json"), "--dry-run"],
                         capture_output=True, text=True, cwd=ROOT)
    assert dry.returncode == 0 and "dry-run" in dry.stdout
    assert not (WORK / "候选-test.json").exists()


RG1 = "11111111-1111-4111-8111-111111111111"
RG2 = "22222222-2222-4222-8222-222222222222"
AMBID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"


def harvest_client(covers=None):
    """Fake client for the harvest flow: fetch handles MusicBrainz, probe
    handles the Cover Art Archive existence check."""
    covers = {RG1: True, RG2: True} if covers is None else covers
    seen = []

    def fetch(url):
        seen.append(url)
        if "/artist?" in url:
            return {"fetched": "2026-12-15", "body": {"artists": [
                {"id": AMBID, "name": "Fixture"}]}}
        if "/release-group?" in url:
            return {"fetched": "2026-12-15", "body": {
                "release-group-count": 2, "release-group-offset": 0,
                "release-groups": [
                    {"id": RG1, "title": "First Album",
                     "first-release-date": "1992-11-01", "primary-type": "Album"},
                    {"id": RG2, "title": "Second Album",
                     "first-release-date": "1995-04-24", "primary-type": "Album"}]}}
        raise AssertionError("unexpected url " + url)

    def probe(url):
        seen.append(url)
        rg = url.split("/release-group/", 1)[1].split("/", 1)[0]
        return 307 if covers.get(rg) else 404

    return SimpleNamespace(fetch=fetch, probe=probe), seen


def test_harvest_offline_and_remote_build(tmp_path):
    client, seen = harvest_client()
    seeds, report = harvest(client, [{"name": "Fixture", "genre": "电子音乐"}])
    assert report["total"] == 2 and report["withCover"] == 2 and report["noCover"] == 0
    assert len(seeds) == 2
    first, second = seeds
    assert first["id"] == "mb-" + RG1 and first["remote"]["url"].startswith(
        "https://coverartarchive.org/release-group/")
    assert first["genre"] == "电子音乐" and first["artistId"] == "artist-" + AMBID
    assert first["groupMbid"] == RG1 and first["date"] == "1992-11-01"
    assert first["id"] != second["id"]
    assert len(seen) == 4  # search + browse + 2 cover checks
    doc = build(seeds, "public", dry=True, work=tmp_path)
    rows = doc["releases"]
    assert all(r["availability"] == "remote" for r in rows)
    assert all(r["remote"] and r["usage"] is None for r in rows)
    assert doc["features"] == []


def test_harvest_skips_groups_without_front(tmp_path):
    client, _ = harvest_client(covers={RG1: True, RG2: False})
    seeds, report = harvest(client, [{"name": "Fixture", "genre": "爵士"}])
    assert report["total"] == 1 and report["withCover"] == 1 and report["noCover"] == 1
    assert [s["groupMbid"] for s in seeds] == [RG1]


def test_harvest_not_found_and_limit():
    not_found = SimpleNamespace(fetch=lambda url: {"fetched": "2026-12-15",
                                                   "body": {"artists": []}})
    seeds, report = harvest(not_found, [{"name": "Nobody", "genre": "古典"}])
    assert seeds == [] and report["artists"][0]["failed"] == "artist not found"
    client, _ = harvest_client()
    seeds, report = harvest(client, [{"name": "Fixture", "genre": "电子音乐"}], limit=1)
    assert len(seeds) == 1 and report["total"] == 1


def test_harvest_per_artist_cap():
    client, _ = harvest_client()
    seeds, report = harvest(client, [{"name": "Fixture", "genre": "电子音乐"}],
                            per_artist=1)
    assert len(seeds) == 1 and report["artists"][0]["added"] == 1


def test_harvest_skips_uncached_gap_and_continues():
    """A cache miss under a spent budget must skip that artist, not stop the
    whole run: later artists may still be cached and resumable."""
    def fetch(url):
        if "artist?" in url:
            if "Missing" in url:
                raise BudgetExceeded("request budget 0 exhausted")
            return {"fetched": "2026-12-15", "body": {"artists": [
                {"id": AMBID, "name": "Fixture"}]}}
        return {"fetched": "2026-12-15", "body": {
            "release-group-count": 1, "release-group-offset": 0,
            "release-groups": [{"id": RG1, "title": "Album",
                                "first-release-date": "1999-01-01",
                                "primary-type": "Album"}]}}

    client = SimpleNamespace(fetch=fetch, probe=lambda url: 307)
    seeds, report = harvest(client, [
        {"name": "GoodOne", "artistMbid": AMBID, "genre": "摇滚"},
        {"name": "Missing", "genre": "古典"},
        {"name": "GoodTwo", "artistMbid": AMBID, "genre": "爵士"},
    ])
    assert len(seeds) == 1  # RG1 deduped across the two good artists
    assert report["artists"][1]["failed"].startswith("budget")
    assert report["artists"][2]["failed"] is None


def test_remote_seed_rejects_non_caa_url(tmp_path):
    bad = remote_seed(AMBID, "Fixture", {"id": RG1, "title": "X",
                                          "first-release-date": "1999-01-01"},
                      "摇滚", "2026-12-15")
    bad["remote"]["url"] = "https://example.com/evil.jpg"
    with pytest.raises(ValueError):
        build([bad], "public", dry=True, work=tmp_path)


def test_remote_seed_empty_dates_become_null(tmp_path):
    empty = remote_seed(AMBID, "Fixture", {"id": RG1, "title": "No Date",
                                           "first-release-date": ""},
                        "爵士", "2026-12-15")
    doc = build([empty], "public", dry=True, work=tmp_path)
    row = doc["releases"][0]
    assert row["date"] is None and row["group"]["firstDate"] is None


def test_build_merges_local_and_remote(tmp_path):
    remote = remote_seed(AMBID, "Fixture", {"id": RG1, "title": "Remote",
                                            "first-release-date": "1999-01-01"},
                         "电子音乐", "2026-12-15")
    doc = build(SEEDS + [remote], "public", dry=True, work=tmp_path)
    assert doc["releases"][0]["availability"] == "included"
    assert doc["releases"][-1]["availability"] == "remote"
    assert doc["releases"][-1]["remote"]["url"].startswith(
        "https://coverartarchive.org/release-group/")
    assert len(doc["features"]) == len(SEEDS)  # only local covers get features
    assert {f["artworkId"] for f in doc["features"]} == {
        r["usage"]["artwork"]["id"] for r in doc["releases"] if r["usage"]}
