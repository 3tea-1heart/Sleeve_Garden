import { z } from "zod";
import { readFileSync, writeFileSync } from "node:fs";
import { catalogShape } from "../src/model.ts";
const path = new URL("../../schemas/catalog.schema.json", import.meta.url);
const json = JSON.stringify(z.toJSONSchema(catalogShape), null, 2) + "\n";
if (process.argv.includes("--check")) {
  if (readFileSync(path, "utf8") !== json)
    throw Error("Run npm run schema and review the diff");
} else writeFileSync(path, json);
