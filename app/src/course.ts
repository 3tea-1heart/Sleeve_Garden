import { hueDistance } from "./colors";
import { shuffle, type Tile } from "./gallery";
import type { VisualFeature } from "./model";

export const graphVersion = "hsv-v1/golf-1";
export const maxCovers = 256;
export type Graph = Map<string, string[]>;
type Node = { tile: Tile; feature: VisualFeature; histogram: number[] };

function distribution(counts: number[]) {
  const total = counts.reduce((a, b) => a + b, 0);
  return total ? counts.map(n => Math.sqrt(n / total)) : [];
}

// The hue of a nearly grey cover should have very little influence.
// Histograms are normalized so a larger image does not get more votes.
function distance(a: Node, b: Node) {
  const x = a.feature.avg, y = b.feature.avg;
  const chroma = Math.min(x.s, y.s);
  const tone = Math.hypot(2 * chroma * hueDistance(x.h,y.h), x.s-y.s, x.v-y.v);
  const p = a.histogram, q = b.histogram;
  if (!p.length || p.length !== q.length) return tone;
  let sum = 0;
  for (let i=0; i<p.length; i++) sum += (p[i]-q[i]) ** 2;
  return 0.6 * tone + 0.4 * Math.sqrt(sum / 2);
}

export function buildCourse(tiles: Tile[], features: Map<string,VisualFeature>) {
  const byCover = new Map<string,Node>();
  for (const tile of tiles) {
    const art = tile.record?.usage?.artwork;
    if (!art?.rights.process || !tile.image) continue;
    const feature = features.get(art.id);
    if (!feature || feature.sha256 !== art.sha256 || feature.file !== art.src) continue;
    const prior = byCover.get(art.sha256);
    if (prior && prior.tile.id <= tile.id) continue;
    byCover.set(art.sha256, {tile, feature, histogram:distribution(feature.histogram.counts)});
  }
  const all = [...byCover.values()].sort((a,b) => a.tile.id < b.tile.id ? -1 : a.tile.id > b.tile.id ? 1 : 0);
  const nodes = all.slice(0,maxCovers);
  const graph: Graph = new Map();
  for (const node of nodes) {
    const nearest = nodes.filter(other=>other!==node)
      .map(other=>({ id: other.tile.id, d: distance(node,other) }))
      .sort((a,b)=>a.d-b.d).slice(0,4);
    graph.set(node.tile.id, nearest.map(n=>n.id));
  }
  return {graph, tiles:new Map(nodes.map(n=>[n.tile.id,n.tile])), total:all.length};
}

export function routes(graph: Graph, start: string, blocked = new Set<string>()) {
  const paths = new Map<string,string[]>();
  if (!graph.has(start)) return paths;
  const queue = [start];
  paths.set(start,[start]);
  for (let i=0; i<queue.length; i++) {
    const id = queue[i];
    for (const next of graph.get(id) ?? []) {
      if (paths.has(next) || blocked.has(next) || !graph.has(next)) continue;
      paths.set(next,[...paths.get(id)!,next]);
      queue.push(next);
    }
  }
  return paths;
}

// Only deal a reachable pair. Prefer routes of three to six moves; a tiny
// filtered catalog can still be played as a single-move introduction.
export function deal(graph: Graph, seed: number) {
  const ids = shuffle([...graph.keys()],seed);
  let best: string[] = [];
  for (const id of ids) {
    const paths = [...routes(graph,id).values()].filter(p=>p.length>1 && p.length<=7);
    const choices = paths.filter(p=>p.length>=4);
    if (choices.length) return shuffle(choices,seed+1)[0];
    for (const path of paths) if (path.length>best.length) best=path;
  }
  return best;
}
