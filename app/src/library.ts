import Dexie, { type Table } from "dexie";
import { z } from "zod";

const id = z.string().regex(/^[a-z0-9][a-z0-9-]{0,95}$/);
const entry = z.strictObject({
  id,
  saved: z.boolean(),
  rating: z.number().int().min(0).max(5),
  note: z.string().max(4000),
  tags: z.array(z.string().trim().min(1).max(40)).max(30),
  updatedAt: z.iso.datetime(),
});
export const localAlbum = z.strictObject({
  id: z.string().regex(/^local-[0-9a-f-]{36}$/),
  title: z.string().trim().min(1).max(200),
  artist: z.string().trim().max(200),
  year: z.string().regex(/^(?:[0-9]{4})?$/),
  image: z
    .string()
    .max(5700000)
    .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/),
});
export type LocalAlbum = z.infer<typeof localAlbum>;
export type CollectionEntry = z.infer<typeof entry>;
const judgment = z.strictObject({
  id: z.string().min(1),
  left: id,
  right: id,
  pick: z.enum(["left", "right", "skip"]),
  at: z.iso.datetime(),
});
export type Judgment = z.infer<typeof judgment>;
export const exhibition = z.strictObject({
  id: z.uuid(),
  title: z.string().trim().min(1).max(100),
  introduction: z.string().max(2000),
  background: z.enum(["paper","ink","clay","sage"]),
  columns: z.union([z.literal(2),z.literal(3),z.literal(4)]),
  items: z.array(z.strictObject({ id, note: z.string().max(600) }))
    .refine(items => new Set(items.map(i => i.id)).size === items.length),
  updatedAt: z.iso.datetime(),
});
export type Exhibition = z.infer<typeof exhibition>;
export function reorder<T>(rows: T[], from: number, to: number) {
  if (from < 0 || to < 0 || from >= rows.length || to >= rows.length || from === to) return rows;
  const next = [...rows];
  next.splice(to, 0, next.splice(from, 1)[0]);
  return next;
}
export const backup = z
  .strictObject({
    format: z.literal("sleeve-garden"),
    version: z.literal(1),
    createdAt: z.iso.datetime(),
    entries: z.array(entry),
    albums: z.array(localAlbum),
    judgments: z.array(judgment).optional(),
    exhibitions: z.array(exhibition).optional(),
  })
  .superRefine((b, c) => {
    const ids = new Set(b.albums.map((a) => a.id));
    if (
      (b.judgments && (new Set(b.judgments.map((j) => j.id)).size !== b.judgments.length ||
        b.judgments.some((j) => j.left === j.right))) ||
      (b.exhibitions && (new Set(b.exhibitions.map(x => x.id)).size !== b.exhibitions.length ||
        b.exhibitions.some(x => x.items.some(i => i.id.startsWith("local-") && !ids.has(i.id))))) ||
      ids.size !== b.albums.length ||
      new Set(b.entries.map((e) => e.id)).size !== b.entries.length ||
      b.entries.some((e) => e.id.startsWith("local-") && !ids.has(e.id))
    ) {
      c.addIssue({ code: "custom", message: "重复记录或缺少本地封面" });
    }
  });
export type Backup = z.infer<typeof backup>;
export function blank(id: string): CollectionEntry {
  return {
    id,
    saved: false,
    tags: [],
    note: "",
    rating: 0,
    updatedAt: new Date().toISOString(),
  };
}

export class Library extends Dexie {
  entries!: Table<CollectionEntry, string>;
  albums!: Table<LocalAlbum, string>;
  exhibitions!: Table<Exhibition, string>;
  judgments!: Table<Judgment, string>;
  constructor(name = "sleeve-garden") {
    super(name);
    this.version(1).stores({ entries: "id" });
    this.version(2)
      .stores({ entries: "id, updatedAt", albums: "id" })
      .upgrade((tx) =>
        tx
          .table("entries")
          .toCollection()
          .modify((old, ref) => {
            ref.value = entry.parse({ ...blank(old.id), ...old });
          }),
      );
    this.version(3).stores({
      entries: "id, updatedAt",
      albums: "id",
      judgments: "id, at",
    });
    this.version(4).stores({ exhibitions: "id, updatedAt" });
  }
  async saveRoom(input: Exhibition) {
    const room = exhibition.parse({...input, updatedAt:new Date().toISOString()});
    await this.transaction("rw",this.albums,this.exhibitions,async () => {
      const local = room.items.filter(i=>i.id.startsWith("local-")).map(i=>i.id);
      if ((await this.albums.bulkGet(local)).some(a=>!a)) throw Error("missing local cover");
      await this.exhibitions.put(room);
    });
    return room;
  }
  edit(
    id: string,
    changes: Partial<Omit<CollectionEntry, "id" | "updatedAt">>,
  ) {
    return this.transaction("rw", this.entries, async () => {
      const current = (await this.entries.get(id)) ?? blank(id);
      await this.entries.put(
        entry.parse({
          ...current,
          ...changes,
          updatedAt: new Date().toISOString(),
        }),
      );
    });
  }
  async dump() {
    return this.transaction("r", this.entries, this.albums, this.judgments, this.exhibitions, async () =>
      backup.parse({
        version: 1,
        format: "sleeve-garden",
        createdAt: new Date().toISOString(),
        entries: await this.entries.toArray(),
        albums: await this.albums.toArray(),
        judgments: await this.judgments.toArray(),
        exhibitions: await this.exhibitions.toArray(),
      }),
    );
  }
  async restore(input: unknown) {
    const parsed = backup.parse(input);
    await this.transaction("rw", this.entries, this.albums, this.judgments, this.exhibitions, async () => {
      await this.albums.bulkPut(parsed.albums);
      await this.entries.bulkPut(parsed.entries);
      if (parsed.exhibitions?.length) await this.exhibitions.bulkPut(parsed.exhibitions);
      if (parsed.judgments?.length) {
        await this.judgments.bulkPut(parsed.judgments);
      }
    });
  }
  async judge(left: string, right: string, pick: "left" | "right" | "skip") {
    if (left === right) throw Error("identical duel sides");
    return this.transaction("rw", this.judgments, async () => {
    const last = await this.judgments.orderBy("at").last();
    const record = judgment.parse({
      id: crypto.randomUUID(),
      left,
      right,
      pick,
      at: new Date(Math.max(Date.now(), last ? Date.parse(last.at) + 1 : 0)).toISOString(),
    });
    await this.judgments.add(record);
    return record;
    });
  }
  async undoJudge() {
    return this.transaction("rw", this.judgments, async () => {
    const last = await this.judgments.orderBy("at").last();
    if (last) await this.judgments.delete(last.id);
    return last;
    });
  }
  async removeLocal(id: string) {
    if (!id.startsWith("local-")) throw Error("invalid id");
    await this.transaction("rw", this.entries, this.albums, this.exhibitions, async () => {
      await this.exhibitions.filter(r=>r.items.some(i=>i.id===id)).modify(r=>{
        r.items=r.items.filter(i=>i.id!==id);
        r.updatedAt=new Date().toISOString();
      });
      await this.albums.delete(id);
      await this.entries.delete(id);
    });
  }
}
export const db = new Library();
export function download(data: Backup) {
  const android = (window as Window & { SleeveFiles?: { save: (json: string) => void } }).SleeveFiles;
  if (android && location.origin === "https://appassets.androidplatform.net") {
    android.save(JSON.stringify(data));
    return;
  }
  const file = new Blob([JSON.stringify(data)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = "sleeve-garden-" + data.createdAt.slice(0, 10) + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
export async function checkImage(src: string) {
  const img = new Image();
  img.src = src;
  await img.decode();
  if (!img.naturalWidth || img.naturalWidth * img.naturalHeight > 25000000)
    throw Error("图片过大或格式不受支持");
}
