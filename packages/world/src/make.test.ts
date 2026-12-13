import { expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { readGrey } from "../tools/png.ts";
import { makeLand } from "./make.ts";

const DATA = join(import.meta.dir, "../data");
const picture = (f: string): Uint8Array => readGrey(readFileSync(join(DATA, f))).bytes;

// The land maker every grown region is made by is the one the country was made by: from seed 3 it makes the first
// region as data/ holds it, every byte of its file and pictures. CI reuses only a pass with identical world files and tooling.
// A local run or a missing receipt always makes it again.
const remake = process.env.CI !== "true" || process.env.WORLD_REMAKE !== "false";
it.skipIf(!remake)(
  "makes the first region from seed 3 exactly as data/ holds it",
  () => {
    const made = makeLand({ seed: 3 });
    expect(made.text).toBe(readFileSync(join(DATA, "world.json"), "utf8"));
    expect(made.ground).toEqual(picture("ground.png"));
    expect(made.sites).toEqual(picture("sites.png"));
    expect(made.height).toEqual(picture("height.png"));
  },
  // Some 110 s on CI's runner alone; beside the other workspaces' tests it has passed 180 s.
  600_000,
);
