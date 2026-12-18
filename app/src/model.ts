import { z } from "zod";

const label = z.string().trim().min(1).max(350);
const key = z.string().regex(/^[a-z0-9][a-z0-9-]{0,95}$/);
const day = z.iso.date();
const partial = z
  .string()
  .regex(/^[0-9]{4}(-(?:0[1-9]|1[012])(-(?:0[1-9]|[12][0-9]|3[01]))?)?$/)
  .nullable();
const url = z.string().regex(/^https:\/\/[^\s]+$/);
const mbid = z.uuid().nullable();
const source = z.strictObject({ id: key, url, fetched: day });
const artist = z.strictObject({ id: key, name: label, mbid });
const group = z.strictObject({
  id: key,
  title: label,
  mbid,
  firstDate: partial,
});
export const licenses = {
  "CC-BY-NC-SA-4.0": "https://creativecommons.org/licenses/by-nc-sa/4.0/",
  "CC-BY-SA-4.0": "https://creativecommons.org/licenses/by-sa/4.0/",
  "CC-BY-SA-3.0": "https://creativecommons.org/licenses/by-sa/3.0/",
  "CC-BY-SA-2.0": "https://creativecommons.org/licenses/by-sa/2.0/",
  "CC-BY-2.0": "https://creativecommons.org/licenses/by/2.0/",
  "CC0-1.0": "https://creativecommons.org/publicdomain/zero/1.0/",
};
const artwork = z.strictObject({
  id: key,
  src: z.string().regex(/^covers\/[a-z0-9-]+\.(jpg|png|webp)$/),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  creator: z.strictObject({ id: key, name: label }).nullable(),
  attribution: label.optional(),
  license: z.enum(
    Object.keys(licenses) as [
      keyof typeof licenses,
      ...(keyof typeof licenses)[],
    ],
  ),
  source,
  rights: z.strictObject({
    display: z.literal(true),
    redistribute: z.literal(true),
    process: z.boolean(),
    ml: z.literal(false),
  }),
});
const remote = z.strictObject({ url, source });
const release = z.strictObject({
  id: key,
  mbid,
  group,
  artists: z.array(artist).min(1),
  title: label,
  date: partial,
  country: label.nullable(),
  edition: label.nullable(),
  genre: label.nullable(),
  source,
  usage: z
    .strictObject({ id: key, role: z.literal("front"), artwork })
    .nullable(),
  remote: remote.nullable(),
  availability: z.enum(["included", "remote", "unverified", "missing", "unknown"]),
});
const feature = z.strictObject({
  id: key,
  artworkId: key,
  file: z.string().regex(/^covers\/[a-z0-9-]+\.(jpg|png|webp)$/),
  algorithmVersion: z.literal("hsv-v1"),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  avg: z.strictObject({
    h: z.number().min(0).max(1),
    s: z.number().min(0).max(1),
    v: z.number().min(0).max(1),
  }),
  dominant: z.array(
    z.strictObject({
      hex: z.string().regex(/^#[0-9a-f]{6}$/),
      fraction: z.number().min(0).max(1),
    }),
  ),
  histogram: z.strictObject({
    bins: z.tuple([z.literal(12), z.literal(3), z.literal(3)]),
    counts: z.array(z.number().int().min(0)),
  }),
  zones: z.strictObject({
    rows: z.number().int().min(1),
    cols: z.number().int().min(1),
    values: z.array(z.number().min(0).max(1)),
  }),
});
export const catalogShape = z.strictObject({
  version: z.literal(1),
  mode: z.enum(["demo", "personal", "public"]),
  releases: z.array(release),
  features: z.array(feature).optional(),
});
export const catalog = catalogShape.superRefine((data, ctx) => {
  const seen = new Set<string>();
  const groups = new Map<string, string>();
  for (const r of data.releases) {
    const group = JSON.stringify(r.group);
    if (groups.has(r.group.id) && groups.get(r.group.id) !== group) {
      ctx.addIssue({ code: "custom", message: "发行组信息不一致" });
    }
    groups.set(r.group.id, group);
    const caa = "https://coverartarchive.org/release-group/" + r.group.mbid;
    if (r.remote && (!r.group.mbid || r.mbid || r.remote.url !== caa + "/front-500" ||
        r.remote.source.url !== caa || r.source.url !== "https://musicbrainz.org/release-group/" + r.group.mbid))
      ctx.addIssue({ code: "custom", message: "远程来源与发行组不符" });
    if (r.usage && !r.usage.artwork.creator && !r.usage.artwork.attribution)
      ctx.addIssue({ code: "custom", message: "未记录署名" });
    const usageOk =
      Boolean(r.usage) === (r.availability === "included") &&
      Boolean(r.remote) === (r.availability === "remote");
    if (
      seen.has(r.id) ||
      r.id.startsWith("local-") ||
      !usageOk ||
      (r.mbid && seen.has("mb:" + r.mbid))
    )
      ctx.addIssue({ code: "custom", message: "重复版本或封面状态异常" });
    seen.add(r.id);
    if (r.mbid) seen.add("mb:" + r.mbid);
  }
  const arts = new Map<string, Artwork>();
  for (const r of data.releases) if (r.usage) arts.set(r.usage.artwork.id, r.usage.artwork);
  const feats = new Set<string>();
  for (const feat of data.features ?? []) {
    const art = arts.get(feat.artworkId);
    if (feats.has(feat.id) || !art?.rights.process || art.sha256 !== feat.sha256 || art.src !== feat.file)
      ctx.addIssue({ code: "custom", message: "特征与封面不一致" });
    feats.add(feat.id);
  }
});
export type Release = z.infer<typeof release>;
export type Artwork = z.infer<typeof artwork>;
export type Artist = z.infer<typeof artist>;
export type ReleaseGroup = z.infer<typeof group>;
export type Source = z.infer<typeof source>;
export type VisualFeature = z.infer<typeof feature>;
export type VisualCreator = Artwork["creator"];
export type ArtworkUsage = NonNullable<Release["usage"]>;
export type RemoteArtwork = NonNullable<Release["remote"]>;
export type Catalog = z.infer<typeof catalog>;
