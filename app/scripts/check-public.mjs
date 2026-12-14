// Called before building. Vite copies *all* of publicDir, so reject extras.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, lstatSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { catalog } from "../src/model.ts";
const base = fileURLToPath(new URL("../../workspace/public/", import.meta.url));
const data = catalog.parse(
  JSON.parse(readFileSync(join(base, "catalog.json"), "utf8")),
);
if (data.mode !== "public" || !data.releases.length)
  throw Error("Generate a non-empty public catalog first");
const allowed = new Set(["catalog.json", "covers"]);
for (const { usage } of data.releases) {
  if (!usage) continue;
  const { src, sha256 } = usage.artwork;
  const actual = createHash("sha256")
    .update(readFileSync(join(base, src)))
    .digest("hex");
  if (sha256 !== actual) throw Error("Cover checksum mismatch: " + src);
  allowed.add(src);
}
function check(dir) {
  if (lstatSync(dir).isSymbolicLink())
    throw Error("Unexpected linked public folder");
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    const local = relative(base, path).split("\\").join("/");
    if (!allowed.has(local) || entry.isSymbolicLink())
      throw Error("Unexpected public file: " + local);
    if (entry.isDirectory()) check(path);
  }
}
check(base);
console.log("Public catalog verified:", data.releases.length);
