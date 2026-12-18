from types import SimpleNamespace

import pytest

from .catalog import DATA, build, read, save, validate
from .growth import history, merge, missing_artists, run_harvest
from .sources import Client, harvest, resolve_artist
from .test_pipeline import AMBID, RG1, RG2, harvest_client, mock_client

PIN = {"name": "Fixture", "artistMbid": AMBID}


def test_pins_skip_search_and_known_groups():
    client, urls = harvest_client()
    rows, rep = harvest(client, [PIN], known=[RG1])
    assert [r["groupMbid"] for r in rows] == [RG2]
    assert rep["known"] == 1 and rep["status"] == "complete"
    assert not any("/artist?" in url or RG1 in url for url in urls)


def test_ambiguity_is_not_a_match():
    for names in [["Fixture+"], ["Fixture", "Fixture"]]:
        client = SimpleNamespace(fetch=lambda _: {"body": {"artists": [
            {"id": AMBID, "name": name} for name in names]}})
        with pytest.raises(ValueError, match="ambiguous"):
            resolve_artist(client, {"name": "Fixture"})


def test_pause_after_busy_and_recover_cache(tmp_path):
    c, _ = mock_client(tmp_path, [503, 503, 503, 200], 6)
    with pytest.raises(RuntimeError, match="503"):
        c.fetch("https://musicbrainz.org/a")
    with pytest.raises(RuntimeError, match="paused"):
        c.fetch("https://musicbrainz.org/b")
    assert c.calls == 3
    assert c.probe("https://coverartarchive.org/x") == 200
    path = next(tmp_path.glob("*.probe"))
    path.write_text("{", encoding="utf8")
    second, _ = mock_client(tmp_path, [307])
    assert second.probe("https://coverartarchive.org/x") == 307
    assert second.calls == 1


def test_incremental_replay_partial_and_rollback(tmp_path):
    data = tmp_path / "data"
    work = tmp_path / "work"
    save(data / "seeds.json", [])
    save(data / "rights.json", {})
    client, _ = harvest_client()
    client.calls, client.hits, client.events, client.budget = 0, 0, [], 0
    probe = client.probe
    def crash(url):
        if RG2 in url:
            raise RuntimeError("503 busy")
        return probe(url)
    client.probe = crash
    result = run_harvest(client, [PIN], 0, 0, None, data, work)
    assert result["status"] == "partial" and result["after"] == 1
    assert result["artists"][0]["pendingGroup"] == RG2
    assert result["retry"] == [PIN]
    assert missing_artists([PIN], data) == []
    client.probe = probe
    result = run_harvest(client, [PIN], 0, 0, work / "test.json", data, work)
    assert result["new"] == 1 and result["after"] == 1
    result = run_harvest(client, [PIN], 0, 0, None, data, work)
    assert result["merged"] == 1 and result["after"] == 2
    again = run_harvest(client, [PIN], 0, 0, None, data, work)
    assert again["merged"] == 0 and again["sha256"] == result["sha256"]
    assert len(list((work / "batches").glob("*.json"))) == 4
    path = data / "bulk.json"
    before = path.read_bytes()
    bad = dict(read(path)[0], groupMbid=AMBID, id="malformed", group="malformed")
    with pytest.raises(ValueError):
        merge([bad], data, work)
    assert path.read_bytes() == before


def test_history_and_stale_feature(tmp_path):
    seed = read(DATA / "seeds.json")[0]
    doc = build([seed], work=tmp_path)
    build([dict(seed, edition="test")], work=tmp_path)
    assert [v["current"] for v in history(seed["id"], "public", tmp_path)] == [False, True]
    doc["features"][0]["sha256"] = "0" * 64
    with pytest.raises(ValueError, match="stale"):
        validate(doc)


def test_roster_unique_and_pinned():
    roster = read(DATA / "artists.json")
    assert len({resolve_artist(None, a)[0] for a in roster}) == len(roster)


def test_wikidata_resolution_without_search():
    def fetch(url):
        resource = "https://www.wikidata.org/wiki/Q7346"
        assert "url?resource=" + resource in url and "query=" not in url
        return {"body": dict(resource=resource, relations=[
            dict(type="wikidata", artist=dict(id=AMBID, name="Fixture"))])}
    assert resolve_artist(SimpleNamespace(fetch=fetch), {"wikidata": "Q7346"}) == (AMBID, "Fixture")
    with pytest.raises(ValueError):
        resolve_artist(None, {"wikidata": "Q1&foo"})
