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
export const backup = z
  .strictObject({
    format: z.literal("sleeve-garden"),
    version: z.literal(1),
    createdAt: z.iso.datetime(),
    entries: z.array(entry),
    albums: z.array(localAlbum),
    judgments: z.array(judgment).optional(),
  })
  .superRefine((b, c) => {
    const ids = new Set(b.albums.map((a) => a.id));
    if (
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
    return this.transaction("r", this.entries, this.albums, this.judgments, async () =>
      backup.parse({
        version: 1,
        format: "sleeve-garden",
        createdAt: new Date().toISOString(),
        entries: await this.entries.toArray(),
        albums: await this.albums.toArray(),
        judgments: await this.judgments.toArray(),
      }),
    );
  }
  async restore(input: unknown) {
    const parsed = backup.parse(input);
    await this.transaction("rw", this.entries, this.albums, this.judgments, async () => {
      await this.albums.bulkPut(parsed.albums);
      await this.entries.bulkPut(parsed.entries);
      if (parsed.judgments?.length) {
        await this.judgments.clear();
        await this.judgments.bulkPut(parsed.judgments);
      }
    });
  }
  async judge(left: string, right: string, pick: "left" | "right" | "skip") {
    const record = judgment.parse({
      id: crypto.randomUUID(),
      left,
      right,
      pick,
      at: new Date().toISOString(),
    });
    await this.judgments.add(record);
    return record;
  }
  async undoJudge() {
    const last = await this.judgments.orderBy("at").last();
    if (last) await this.judgments.delete(last.id);
    return last;
  }
  async removeLocal(id: string) {
    if (!id.startsWith("local-")) throw Error("invalid id");
    await this.transaction("rw", this.entries, this.albums, async () => {
      await this.albums.delete(id);
      await this.entries.delete(id);
    });
  }
}
export const db = new Library();
export function download(data: Backup) {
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
