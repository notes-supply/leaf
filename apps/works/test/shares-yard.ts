/**
 * A small yard for the shares' tests and their review page (`review/shares.ts`), built by the rules:
 * four gatherers fill one line of belt, a splitter at its end sends it two ways, ahead and left, and
 * each way runs twelve tiles east to the depot, the left way's belt two tiles north of the way
 * ahead's: two rounds of six things, side by side. Every goal is done, so a way may be put first and
 * shares set, until `sharing` says not.
 */
import * as F from "@sequoia-leaf/factory";
import { bareLand } from "@sequoia-leaf/factory/test/land.ts";

/** Where the splitter stands, and the twelve tiles each way's belt runs east beside the other's, from the splitter's column on. */
export const SPLITTER = [14, 8] as const;
const RUN = 12;
export const RUNS = {
  ahead: Array.from({ length: RUN }, (_, n) => [15 + n, 8] as const),
  left: Array.from({ length: RUN }, (_, n) => [15 + n, 6] as const),
};
const NODES = [4, 6, 8, 10] as const;

export function sharesYard(): F.Yard {
  const land = bareLand(
    44,
    22,
    NODES.map((x) => [x, 7, "deadfall"]),
    [28, 7],
  );
  const y = F.create({ land, tier: F.TIERS.length, seed: 1 });
  y.done = [...F.ALL_GOALS];
  F.reopen(y);
  const build = (kind: F.KindName, x: number, z: number, dir: F.Dir = 0): void => {
    const did = F.build(y, F.kind(kind), x, z, dir, Infinity);
    if (!did.ok) throw new Error(`${kind} at ${x}, ${z}: ${did.why}`);
  };
  // Four gatherers, each onto the line under it, which runs east to the splitter.
  for (const x of NODES) build("gatherer", x, 7, 1);
  for (let x = 4; x < SPLITTER[0]; x++) build("belt", x, 8);
  build("splitter", ...SPLITTER);
  // Ahead, east into the depot; left, north two tiles and then east into it.
  for (const [x, z] of RUNS.ahead) build("belt", x, z);
  build("belt", 14, 7, 3);
  build("belt", 14, 6);
  for (const [x, z] of RUNS.left) build("belt", x, z);
  for (const [x, z] of [
    [6, 10],
    [12, 10],
    [18, 10],
    [24, 10],
    [30, 10],
  ] as const)
    build("pylon", x, z);
  F.changed(y);
  return y;
}

/** Whether the yard may put a way first and set shares, as the goal that unlocks them says. */
export function sharing(y: F.Yard, may: boolean): void {
  y.open = { ...y.open, first: may };
  F.changed(y);
}
