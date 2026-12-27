import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { catalog } from "./model";
import { toTile } from "./gallery";
import { buildCourse, deal, routes, type Graph } from "./course";

it("shortest routes respect direction, blocked nodes, cycles and disconnection",()=>{
  const graph:Graph=new Map([
    ["a",["b","c"]],["b",["a","d"]],["c",["e"]],["d",["e"]],["e",[]],["x",[]],
  ]);
  expect(routes(graph,"a").get("e")).toEqual(["a","c","e"]);
  expect(routes(graph,"a",new Set(["c"])).get("e")).toEqual(["a","b","d","e"]);
  expect(routes(graph,"a",new Set(["c","d"])).has("e")).toBe(false);
  expect(routes(graph,"e").has("a")).toBe(false);
  expect(routes(graph,"a").has("x")).toBe(false);
  expect(routes(graph,"?").size).toBe(0);
  expect(deal(new Map(),0)).toEqual([]);
  expect(deal(new Map([["a",[]]]),5)).toEqual([]);
});

it("shipped course is bounded, reproducible and playable for 100 seeds",()=>{
  const doc=catalog.parse(JSON.parse(readFileSync("../workspace/public/catalog.json","utf8")));
  const features=new Map(doc.features!.map(f=>[f.artworkId,f]));
  const tiles=doc.releases.map(toTile);
  const {graph,tiles:pool}=buildCourse(tiles,features);
  expect(graph.size).toBeGreaterThan(5);
  expect(buildCourse([...tiles].reverse(),features).graph).toEqual(graph);
  const hashes=new Set<string>();
  for (const [id,neighbors] of graph) {
    const art=pool.get(id)!.record!.usage!.artwork;
    expect(art.rights.process).toBe(true);
    expect(hashes.has(art.sha256)).toBe(false);
    hashes.add(art.sha256);
    expect(neighbors).not.toContain(id);
    expect(new Set(neighbors).size).toBe(4);
    expect(neighbors.every(n=>graph.has(n))).toBe(true);
  }
  for(let i=0;i<100;i++){
    const trip=deal(graph,i);
    expect(trip).toEqual(deal(graph,i));
    expect(trip.length).toBeGreaterThanOrEqual(4);
    expect(trip.length).toBeLessThanOrEqual(7);
    expect(new Set(trip).size).toBe(trip.length);
    expect(routes(graph,trip[0]).get(trip.at(-1)!)).toEqual(trip);
  }
  const tiny=buildCourse([...pool.values()].slice(0,2),features);
  expect(deal(tiny.graph,42)).toHaveLength(2);
  const denied=structuredClone([...pool.values()][0]);
  denied.record!.usage!.artwork.rights.process=false;
  expect(buildCourse([denied],features).graph.size).toBe(0);
  expect(buildCourse(tiles,new Map()).graph.size).toBe(0);
});
