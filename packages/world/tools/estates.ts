// Adds the estates a country lacks to a folder of its files, in place (`src/estates.ts`); none where it has them.
// bun tools/estates.ts [folder]
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { addEstates } from "../src/estates.ts";
import { fileText } from "../src/make.ts";
import { HEIGHT_STEP, SIZE, type WorldFile } from "../src/world.ts";
import { readGrey, writeGrey } from "./png.ts";

const folder = process.argv[2] ?? join(import.meta.dir, "../data");
const read = (f: string): Uint8Array => readGrey(readFileSync(join(folder, f))).bytes;
const file: WorldFile = JSON.parse(readFileSync(join(folder, "world.json"), "utf8"));
const [ground, height, sites] = [read("ground.png"), read("height.png"), read("sites.png")];
// Seed 3's, as `make.ts` adds them to the first region.
const made = addEstates({ file, ground, height, sites }, { seed: 3 });
for (const said of made.warnings) console.warn(said);
writeFileSync(join(folder, "world.json"), fileText(made.file));
writeFileSync(join(folder, "ground.png"), writeGrey(SIZE, ground));
writeFileSync(join(folder, "sites.png"), writeGrey(SIZE, sites));
writeFileSync(join(folder, "height.png"), writeGrey(SIZE / HEIGHT_STEP, height));
console.log(
  made.added
    .map((s) => `${s.id} ${s.name} (town ${s.town}): ${s.w} by ${s.h}, yard ${s.yard.w} by ${s.yard.h}`)
    .join("\n") || "no estates added",
);
