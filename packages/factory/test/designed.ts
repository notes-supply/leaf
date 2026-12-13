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

/**
 * What Leaf does for a yard's designs, at once: measures each it asks (`Game.asks`), as its worker would, and lands
 * each at the yard's tick. Gives the news of it.
 */
export function measureAll(y: F.Yard): F.News[] {
  for (const d of F.toMeasure(y)) F.landMeasure(y, d.id, F.measureDesign(d), 0);
  const before = y.news.length;
  F.landedNow(y);
  return y.news.slice(before);
}

/** Keeps the pieces on some tiles as a design, measured at once (`measureAll`): why not, from saving or from measuring, or nothing. */
export function keep(y: F.Yard, tiles: readonly number[]): string | null {
  const why = F.saveDesign(y, tiles);
  if (why !== null) return why;
  const dropped = measureAll(y).find((n) => n.kind === "unmeasured");
  return dropped?.kind === "unmeasured" ? dropped.why : null;
}

/**
 * What Leaf does for a yard after each batch (`Game.asks`, `Game.answered`): measures the one design it asks, in text
 * as the worker is handed it, and puts what it measured on its way (it lands `LANDS_AFTER` ticks on).
 */
export function answerAsks(y: F.Yard): void {
  for (const ask of F.FACTORY.asks?.(y) ?? []) F.FACTORY.answered?.(y, ask.key, F.measureText(ask.work));
}

/** The bench block kept as a design. */
export function benchDesign(): F.Design {
  const y = designYard();
  const why = keep(y, benchBlock(y));
  const d = y.designs[0];
  if (why !== null || !d) throw new Error(why ?? "no design");
  return d;
}
