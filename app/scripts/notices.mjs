import { readFileSync, writeFileSync } from "node:fs";
import { licenses } from "../src/model.ts";
const read = (path) => readFileSync(path, "utf8");
const { dependencies } = JSON.parse(read("package.json"));
const deps = [...Object.keys(dependencies), "scheduler"];
const items = JSON.parse(read("dist/catalog.json")).releases;
const credits = items
  .filter((r) => r.usage)
  .map((r) => {
    const a = r.usage.artwork;
    return [
      r.title + " — " + r.artists.map((x) => x.name).join(" / "),
      [a.creator?.name, a.attribution].filter(Boolean).join(" · "),
      a.source.url,
      a.license + " " + licenses[a.license],
      r.source.url,
    ].join("\n");
  });
const notices = [
  "Sleeve Garden · artwork credits / 封面署名",
  "Original images or proportional Wikimedia Commons and Bump Foot thumbnails. Bump Foot releases are for noncommercial use under CC BY-NC-SA 4.0. No artistic changes. Each artwork retains its own license. No endorsement implied.",
  ...credits,
  "Source code",
  read("../LICENSE"),
  ...deps.map((dep) => dep + "\n" + read("node_modules/" + dep + "/LICENSE")),
];
writeFileSync("dist/NOTICES.txt", notices.join("\n\n"));
