import type { Release } from "./model";
import type { CollectionEntry, LocalAlbum } from "./library";

export type Tile = {
  id: string;
  title: string;
  artist: string;
  year: string;
  image: string | null;
  record?: Release;
};
export function toTile(r: Release): Tile {
  return {
    id: r.id,
    title: r.title,
    artist: r.artists.map((a) => a.name).join(" / "),
    year: r.date?.slice(0, 4) ?? "",
    image: r.usage
      ? import.meta.env.BASE_URL + r.usage.artwork.src
      : (r.remote?.url ?? null),
    record: r,
  };
}
export const localTile = (r: LocalAlbum): Tile => ({ ...r });
export function shuffle<T>(input: T[], seed: number) {
  const copy = input.slice();
  let state = seed >>> 0;
  for (let i = copy.length - 1; i > 0; i--) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    const j = Math.floor((state / 4294967296) * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
export const filters = {
  query: "",
  genre: "",
  decade: "",
  tag: "",
  onlySaved: false,
};
export const decade = (year: string) => (year ? year.slice(0, 3) + "0" : "");
const clean = (str: string) =>
  str.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
export function select(
  tiles: Tile[],
  entries: Map<string, CollectionEntry>,
  f: typeof filters,
) {
  const terms = clean(f.query.trim()).split(/\s+/);
  return tiles.filter((tile) => {
    const entry = entries.get(tile.id);
    if (f.onlySaved && !entry?.saved) return false;
    if (f.genre && f.genre !== tile.record?.genre) return false;
    if (f.decade && f.decade !== decade(tile.year)) return false;
    if (f.tag && !entry?.tags.includes(f.tag)) return false;
    if (!f.query) return true;
    const text = clean(
      [
        tile.title,
        tile.artist,
        tile.year,
        tile.record?.edition,
        tile.record?.genre,
        ...(entry?.tags ?? []),
      ].join(" "),
    );
    return terms.every((term) => text.includes(term));
  });
}
