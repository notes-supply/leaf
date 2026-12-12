/**
 * A small yard for the clock's tests and its review page (`review/clock.ts`), built by the rules: a
 * gatherer feeding a mill that saws planks for the depot, under power; a workshop told to make
 * lanterns; a boiler fed deadfall by a gatherer of its own; and five mills in a row, to mark together. Every goal is done, so
 * whatever the rules unlock is open but the clock: the yard may set none until `clocking` says which sides
 * and how many slots, as each test needs.
 */
import * as F from "@sequoia-leaf/factory";
import { bareLand } from "@sequoia-leaf/factory/test/land.ts";

/** Where each piece stands, by its own tile's place. */
export const AT = {
  gatherer: [6, 6],
  mill: [8, 6],
  workshop: [8, 10],
  boiler: [8, 14],
  five: [
    [12, 16],
    [13, 16],
    [14, 16],
    [15, 16],
    [16, 16],
  ],
} as const;

export function clockYard(): F.Yard {
  const land = bareLand(
    44,
    26,
    [
      [...AT.gatherer, "deadfall"],
      [6, 14, "deadfall"],
    ],
    [22, 13],
  );
  const y = F.create({ land, tier: F.TIERS.length, seed: 1 });
  y.done = [...F.ALL_GOALS];
  F.reopen(y);
  y.open = { ...y.open, underclock: false, overclock: false, slots: 0 };
  const build = (kind: F.KindName, x: number, z: number, dir: F.Dir = 0): number => {
    const did = F.build(y, F.kind(kind), x, z, dir, Infinity);
    if (!did.ok) throw new Error(`${kind} at ${x}, ${z}: ${did.why}`);
    return F.at(y, x, z);
  };
  // The line: deadfall gathered, sawn, and carried east and then south into the depot.
  build("gatherer", ...AT.gatherer);
  build("belt", 7, 6);
  build("mill", ...AT.mill);
  F.setRecipe(y, ...AT.mill, F.item("plank"));
  for (let x = 9; x < 22; x++) build("belt", x, 6);
  for (let z = 6; z < 12; z++) build("belt", 22, z, 1);
  build("workshop", ...AT.workshop);
  F.setRecipe(y, ...AT.workshop, F.item("lantern"));
  build("gatherer", 6, 14);
  build("belt", 7, 14);
  build("boiler", ...AT.boiler);
  for (const [x, z] of AT.five) {
    build("mill", x, z);
    F.setRecipe(y, x, z, F.item("plank"));
  }
  // Power from the depot out to every piece.
  for (const [x, z] of [
    [18, 12],
    [14, 10],
    [10, 8],
    [10, 12],
    [14, 14],
  ] as const)
    build("pylon", x, z);
  F.changed(y);
  return y;
}

/** Lets a yard set clocks, as the goals that unlock it will: below 100%, above it, and with so many overclock slots. */
export function clocking(y: F.Yard, to: { under?: boolean; above?: boolean; slots?: number }): void {
  y.open = { ...y.open, underclock: to.under ?? true, overclock: to.above ?? true, slots: to.slots ?? 6 };
  F.changed(y);
}
