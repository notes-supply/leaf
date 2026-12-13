/** Blocks to keep as designs (`designs.ts`), built as a player builds them, for the designs' tests and the check's. */
import * as F from "../src/index.ts";
import { bareLand } from "./land.ts";

export const designLand = bareLand(48, 30, [], [42, 15]);

/** A yard with every goal below `tier` done (tier 8's commission at 9): designs as large as they go. */
export function designYard(tier = 9): F.Yard {
  const y = F.create({ land: designLand, tier, seed: 1 });
  y.history = [];
  return y;
}

/** Builds a piece, for nothing, or throws why not. */
export function put(y: F.Yard, kind: F.KindName, x: number, z: number, d: number, grade = 1): void {
  const did = F.build(y, F.kind(kind), x, z, d as F.Dir, Infinity, { grade });
  if (!did.ok) throw new Error(`${kind} at ${x}, ${z}: ${did.why}`);
}

/** Tells the machine on (x, z) what to make, or throws why not. */
export function tell(y: F.Yard, x: number, z: number, thing: F.ItemName): void {
  const why = F.setRecipe(y, x, z, F.item(thing));
  if (why !== null) throw new Error(why);
}

/**
 * A bench making gears on (x, z) facing east, fed along a belt from the west and one from the north,
 * handing east onto a belt: a line crossing in on two sides, and one crossing out. Gives the tiles of
 * the block: the bench and its three belts, not the belts beyond them.
 */
export function benchBlock(y: F.Yard, x = 10, z = 5): number[] {
  put(y, "belt", x - 2, z, 0);
  put(y, "belt", x - 1, z, 0);
  put(y, "belt", x, z - 2, 1);
  put(y, "belt", x, z - 1, 1);
  put(y, "bench", x, z, 0);
  tell(y, x, z, "gear");
  put(y, "belt", x + 1, z, 0);
  put(y, "belt", x + 2, z, 0);
  return [F.at(y, x - 1, z), F.at(y, x, z - 1), F.at(y, x, z), F.at(y, x + 1, z)];
}

/** The bench block kept as a design. */
export function benchDesign(): F.Design {
  const y = designYard();
  const why = F.saveDesign(y, benchBlock(y));
  const d = y.designs[0];
  if (why !== null || !d) throw new Error(why ?? "no design");
  return d;
}
