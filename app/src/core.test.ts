import "fake-indexeddb/auto";
import { it, expect } from "vitest";
import { readFileSync } from "node:fs";
import Dexie from "dexie";
import { catalog, type VisualFeature } from "./model";
import { Library, blank } from "./library";
import { select, filters, shuffle, toTile } from "./gallery";
import { apply, expected, rankings, ELO_INIT } from "./elo";
import {
  hexToHsv,
  hsvToHex,
  hueDistance,
  colorDistance,
  sortByHue,
  rankByColor,
} from "./colors";
const doc = catalog.parse(
  JSON.parse(readFileSync("../workspace/public/catalog.json", "utf8")),
);
const tiles = doc.releases.map(toTile);
it("parses Python output and rejects duplicates, missing fields and wrong rights", () => {
  const r = doc.releases[0];
  const own = doc.features!.filter(
    (x) => x.artworkId === r.usage!.artwork.id,
  );
  for (const releases of [
    [r, r],
    [{ ...r, id: undefined }],
    [{ ...r, usage: null }],
  ])
    expect(catalog.safeParse({ ...doc, releases, features: own }).success).toBe(
      false,
    );
  expect(
    catalog.safeParse({ ...doc, releases: [{ ...r, date: null }], features: own })
      .success,
  ).toBe(true);
});
it("searches across fields and intersects filters", () => {
  const entries = new Map([
    ["all-one", { ...blank("all-one"), saved: true, tags: ["晚霞"] }],
  ]);
  expect(
    select(tiles, entries, {
      ...filters,
      query: "ben ONE",
      genre: "爵士",
      tag: "晚霞",
      onlySaved: true,
      decade: "2020",
    }).map((x) => x.id),
  ).toEqual(["all-one"]);
  expect(
    select(tiles, entries, { ...filters, query: "damian anache" }),
  ).toHaveLength(2);
  expect(
    select(tiles, entries, { ...filters, query: "Ben", decade: "2000" }),
  ).toHaveLength(0);
});
it("shuffles repeatably without modifying input", () => {
  const a = shuffle(tiles, 42);
  expect(a).toEqual(shuffle(tiles, 42));
  expect(a).not.toEqual(shuffle(tiles, 43));
  expect(new Set(a)).toEqual(new Set(tiles));
});
it("converts colors, ranks by distance and sorts by hue", () => {
  expect(hexToHsv("#ff0000")).toEqual({ h: 0, s: 1, v: 1 });
  expect(hexToHsv("#000000")).toEqual({ h: 0, s: 0, v: 0 });
  expect(hsvToHex({ h: 0, s: 1, v: 1 })).toBe("#ff0000");
  expect(hueDistance(0.9, 0.1)).toBeCloseTo(0.2);
  expect(hueDistance(0, 0.6)).toBeCloseTo(0.4);
  const feat = (h: number): VisualFeature => ({
    id: "feat-" + h,
    artworkId: "cover-x",
    file: "covers/x.jpg",
    algorithmVersion: "hsv-v1",
    sha256: "a".repeat(64),
    avg: { h, s: 1, v: 1 },
    dominant: [],
    histogram: { bins: [12, 3, 3], counts: [] },
    zones: { rows: 3, cols: 3, values: [] },
  });
  const rows = [feat(0), feat(0.5), feat(1 / 3)];
  expect(sortByHue(rows, (r) => r.avg.h).map((r) => r.id)).toEqual([
    "feat-0",
    "feat-0.3333333333333333",
    "feat-0.5",
  ]);
  const green = hexToHsv("#00ff00");
  expect(
    rankByColor(rows, (r) => colorDistance(r, green)).map((r) => r.id),
  ).toEqual(["feat-0.3333333333333333", "feat-0.5", "feat-0"]);
});
it("rates covers by Elo and keeps raw judgments", () => {
  expect(expected(1500, 1500)).toBeCloseTo(0.5);
  expect(expected(1600, 1400)).toBeGreaterThan(0.7);
  const map = new Map<string, number>();
  apply(map, "a", "b", "left");
  expect(map.get("a")!).toBeGreaterThan(ELO_INIT);
  expect(map.get("b")!).toBeLessThan(ELO_INIT);
  const judgments = [
    { id: "1", left: "a", right: "b", pick: "left", at: "2026-12-15T00:00:00.000Z" },
    { id: "2", left: "a", right: "c", pick: "right", at: "2026-12-15T00:00:01.000Z" },
    { id: "3", left: "x", right: "y", pick: "skip", at: "2026-12-15T00:00:02.000Z" },
  ] as const;
  const ranks = rankings([...judgments]);
  expect(ranks.map(([id]) => id).sort()).toEqual(["a", "b", "c"]); // skip never rated
  expect(ranks[0][0]).toBe("c"); // c beat a, so c outranks a
});

it("stores and undoes duel judgments", async () => {
  const db = new Library("duel-test");
  await db.judge("a", "b", "left");
  await db.judge("a", "b", "right");
  expect(await db.judgments.count()).toBe(2);
  const undone = await db.undoJudge();
  expect(undone?.pick).toBe("right");
  expect(await db.judgments.count()).toBe(1);
  await db.delete();
});

it("validates shipped features against artworks", () => {
  expect(doc.features).toHaveLength(
    doc.releases.filter((r) => r.usage).length,
  );
  const arts = new Set(
    doc.releases.flatMap((r) => (r.usage ? [r.usage.artwork.id] : [])),
  );
  for (const f of doc.features!) expect(arts.has(f.artworkId)).toBe(true);
  const first = doc.features![0];
  expect(
    catalog.safeParse({
      ...doc,
      features: [{ ...first, id: "feat-dup", artworkId: first.artworkId },
                 { ...first, id: "feat-dup", artworkId: first.artworkId }],
    }).success,
  ).toBe(false);
  expect(
    catalog.safeParse({
      ...doc,
      features: [{ ...first, id: "feat-ghost", artworkId: "cover-ghost" }],
    }).success,
  ).toBe(false);
  expect(
    catalog.safeParse({
      ...doc,
      features: [{ ...first, avg: { h: 2, s: 0, v: 0 } }],
    }).success,
  ).toBe(false);
  expect(
    catalog.safeParse({ ...doc, features: undefined }).success,
  ).toBe(true);
});
it("migrates v1, preserves notes on unsave and round-trips", async () => {
  const old = new Dexie("migration");
  old.version(1).stores({ entries: "id" });
  await old.table("entries").put({ id: "all-one", saved: true });
  old.close();
  const db = new Library("migration");
  expect(await db.entries.get("all-one")).toMatchObject({
    tags: [],
    saved: true,
  });
  await db.edit("all-one", { note: "留白", rating: 4 });
  await db.edit("all-one", { saved: false });
  const content = await db.dump();
  const target = new Library("restore");
  await target.restore(JSON.parse(JSON.stringify(content)));
  expect(await target.entries.get("all-one")).toMatchObject({
    saved: false,
    note: "留白",
    rating: 4,
  });
  for (const invalid of [
    { version: 3 },
    { entries: [...content.entries, ...content.entries] },
    { entries: [{ ...content.entries[0], rating: 6 }] },
    { albums: [{ image: "javascript:bad" }] },
  ])
    await expect(target.restore({ ...content, ...invalid })).rejects.toThrow();
  expect((await target.dump()).entries).toEqual(content.entries);
  await db.delete();
  await target.delete();
});


it("merges judgments idempotently and replays by time even after a UUID-ordered export", async () => {
  const db = new Library("judgment-merge");
  const j = await db.judge("a", "b", "left");
  const content = await db.dump();
  await db.judge("a", "c", "right");
  await db.judge("b", "c", "left");
  await db.restore(content);
  await db.restore(content);
  const all = await db.judgments.orderBy("at").toArray();
  expect(all).toHaveLength(3);
  expect(rankings(all)).toEqual(rankings([...all].reverse()));
  await expect(db.restore({...content, judgments:[j,j]})).rejects.toThrow();
  await expect(db.restore({...content, judgments:[{...j,right:"a"}]})).rejects.toThrow();
  expect((await db.undoJudge())?.left).toBe("b");
  await db.delete();
});
it("rejects unbound remote previews and stale fingerprints", () => {
  const remote = doc.releases.find(r=>r.remote)!;
  const wrong = {...remote, remote:{...remote.remote!, url:"https://example.org/file"}};
  expect(catalog.safeParse({...doc, releases:[wrong], features:[]}).success).toBe(false);
  expect(catalog.safeParse({...doc, features:[{...doc.features![0],sha256:"0".repeat(64)}]}).success).toBe(false);
});

it("upgrades a v3 collection and round-trips ordered rooms without dangling local art", async () => {
  const {reorder,exhibition} = await import("./library");
  const old=new Dexie("roomMigration");
  old.version(3).stores({entries:"id, updatedAt",albums:"id",judgments:"id, at"});
  await old.table("entries").put({...blank("all-one"),saved:true});
  old.close();
  const db=new Library("roomMigration");
  const local="local-"+crypto.randomUUID();
  await db.albums.put({id:local,artist:"",title:"local",year:"",image:"data:image/png;base64,AA=="});
  const items=[{id:"all-one",note:"first"},{id:local,note:"second"}];
  const saved=await db.saveRoom({id:crypto.randomUUID(),title:"展览",introduction:"序",background:"clay",columns:3,items:reorder(items,1,0),updatedAt:new Date().toISOString()});
  expect(saved.items[0].note).toBe("second");
  expect(items[0].note).toBe("first");
  expect(exhibition.safeParse({...saved,items:[items[0],items[0]]}).success).toBe(false);
  const copy=new Library("roomCopy");
  const data=await db.dump();
  await copy.restore(data);
  await copy.restore({...data,exhibitions:undefined});
  expect(await copy.exhibitions.toArray()).toEqual([saved]);
  expect((await copy.entries.get("all-one"))?.saved).toBe(true);
  await expect(copy.restore({...data,albums:[]})).rejects.toThrow();
  await copy.removeLocal(local);
  expect((await copy.exhibitions.get(saved.id))?.items).toEqual([items[0]]);
  await db.delete();await copy.delete();
});
