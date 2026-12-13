/**
 * A yard for the reactor's review page (`review/reactor.ts`), built by the rules with the reactor's research known: the
 * block members build, four reactors ringed by eight generators, fuelled and burning; one alone with rods and no
 * generator, which runs hot; one with a generator and its spent rods not taken, which blocks; one cold, with no rods;
 * and a crate of fuel rods on a belt into the back of the one alone, with pylons round them all.
 */
import * as F from "@sequoia-leaf/factory";
import { designYard, put } from "@sequoia-leaf/factory/test/designed.ts";

/** The reactors' own tiles (their middles): the block's four, the one alone, the blocked one and the cold one. */
export const REACTORS = {
  block: [
    [13, 6],
    [16, 6],
    [13, 9],
    [16, 9],
  ],
  alone: [27, 6],
  blocked: [33, 6],
  cold: [27, 20],
  pair: [14, 21],
} as const;
/** The block's corner and size in tiles, with its ring. */
export const RING = { x: 10, z: 3, w: 10, h: 10 } as const;

/** Builds a reactor or a generator for nothing, or throws why not. */
function stand(y: F.Yard, kind: "reactor" | "generator", x: number, z: number, d: F.Dir): number {
  const did = F.build(y, F.kind(kind), x, z, d, Infinity, {});
  if (!did.ok) throw new Error(`${kind} at ${x}, ${z}: ${did.why}`);
  return F.at(y, x, z);
}
/** Fuel rods put into a reactor's row. */
export function fuel(y: F.Yard, i: number, rods: number): void {
  for (let k = 0; k < rods; k++) F.put(y.holders, F.holderOf(y, i), F.ROD);
}

export function reactorYard(): F.Yard {
  const y = designYard(10);
  // Pylons from the depot out along three rows, so power reaches every piece.
  for (const z of [1, 14, 26]) for (let x = 38; x >= 2; x -= 6) put(y, "pylon", x, z, 0);
  for (const z of [7, 20]) put(y, "pylon", 22, z, 0);
  // The block and its ring: generators lying across to the north and south, away to the west and east.
  const block = REACTORS.block.map(([x, z]) => stand(y, "reactor", x, z, 0));
  for (const x of [13, 16]) {
    stand(y, "generator", x, 3, 0);
    stand(y, "generator", x, 11, 0);
  }
  for (const z of [6, 9]) {
    stand(y, "generator", 10, z, 1);
    stand(y, "generator", 18, z, 1);
  }
  for (const i of block) fuel(y, i, 4);
  // One alone: rods and nothing to take its heat. A crate of rods on a belt into its back keeps it fed.
  fuel(y, stand(y, "reactor", ...REACTORS.alone, 0), 2);
  put(y, "crate", 23, 6, 0);
  for (let n = 0; n < 40; n++) F.put(y.holders, F.holderOf(y, F.at(y, 23, 6)), F.ROD);
  put(y, "belt", 24, 6, 0);
  put(y, "belt", 25, 6, 0);
  // One blocked: a generator beside it, rods waiting, and two spent rods at its front with nothing to take them.
  const blocked = stand(y, "reactor", ...REACTORS.blocked, 0);
  stand(y, "generator", 33, 3, 0);
  fuel(y, blocked, 2);
  const row = F.holderOf(y, blocked);
  y.holders.out[row] = F.item("spent");
  y.holders.more[row] = F.REACTOR_INFO.spentMost - 1;
  // One cold, with no rods; and two side by side with one generator between them and too little: their dials fill.
  stand(y, "reactor", ...REACTORS.cold, 0);
  const [px, pz] = REACTORS.pair;
  fuel(y, stand(y, "reactor", px, pz, 0), 4);
  fuel(y, stand(y, "reactor", px + 3, pz, 0), 4);
  stand(y, "generator", px, pz - 3, 0);
  // Spent rods on a belt, leaving the pair's second reactor by its front.
  for (let x = px + 5; x < px + 9; x++) put(y, "belt", x, pz, 0);
  y.history = [];
  F.changed(y);
  return y;
}
