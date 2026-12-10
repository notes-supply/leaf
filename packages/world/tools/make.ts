// Makes the first region of the country from a seed: world.json, ground.png, sites.png and height.png (`src/make.ts`).
// bun run make -- <seed> [folder]
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { makeLand } from "../src/make.ts";
import { HEIGHT_STEP, SIZE } from "../src/world.ts";
import { writeGrey } from "./png.ts";

// Seed 3 is the country in data/ (chosen 2026-12-08 from a sheet of twelve).
const SEED = Number(process.argv[2] ?? 3);
const OUT = process.argv[3] ?? join(import.meta.dir, "../data");
const made = makeLand({ seed: SEED });
for (const said of made.warnings) console.warn(said);
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "world.json"), made.text);
writeFileSync(join(OUT, "ground.png"), writeGrey(SIZE, made.ground));
writeFileSync(join(OUT, "sites.png"), writeGrey(SIZE, made.sites));
writeFileSync(join(OUT, "height.png"), writeGrey(SIZE / HEIGHT_STEP, made.height));
const use = process.resourceUsage();
console.log(
  `${made.report} (peak ${Math.round(use.maxRSS / 1024)} MB, ${((use.userCPUTime + use.systemCPUTime) / 1e6).toFixed(1)} s of a core)`,
);
