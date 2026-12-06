/**
 * The air works, two tiles by two (tier 9): it makes oxygen from power alone, one every 20 ticks at
 * grade 1, and hands it out of the left tile of its front. It takes nothing in, so it stands on any
 * ground and no belt feeds it. It is a machine of one recipe of no parts (`content/recipes.ts`), so the
 * tick, the planner, the cards and the yard's books count it as they count any machine, short of power
 * too; but it never waits for a part, so it says only that it makes oxygen, waits for room ahead, is
 * stopped with nowhere to send it, or has no power.
 */
import type { Recipe } from "../tables.ts";
import type { Counts, Yard } from "../yard.ts";
import { BIG_MAKER } from "./big.ts";
import { kind, type Words } from "./kind.ts";
import type { Kit } from "./kit.ts";
import { outWords } from "./maker.ts";
import { front } from "./ports.ts";
import { as, asItem, many, NO_POWER, rateOf, slow, stuckAs } from "./say.ts";

/** Its one recipe, as the plumbing lets it make it (`Wire.recipes`): none where it may make nothing. */
const recipe = (k: Kit, y: Yard, i: number): Recipe | null =>
  (y.wire ?? k.wireOf(y)).recipes[y.kind[i] ?? k.NONE]?.[0] ?? null;

/** How it stands: with no power; holding its oxygen, waiting or stopped as what is ahead takes it; else making. */
function condition(k: Kit, y: Yard, i: number, lit: boolean): number {
  if (!lit) return as("unpowered", true);
  const out = asItem(k, y.holders.out[k.holderOf(y, i)] ?? k.NONE);
  if (out !== null) return stuckAs(k, y, i, out);
  return recipe(k, y, i) ? as("working") : as("idle");
}

/** Its words for that. */
function words(k: Kit, y: Yard, i: number, state: string): Words {
  if (state === "unpowered") return { line: NO_POWER };
  const out = asItem(k, y.holders.out[k.holderOf(y, i)] ?? k.NONE);
  if (out !== null) return outWords(k, y, i, state, out);
  const rec = recipe(k, y, i);
  return { line: rec ? `Making ${many(k, rec.out)} from power alone${slow(k, y, i)}.` : "It may make nothing yet." };
}

/** What it adds a minute to what the yard makes: its oxygen, as power lets it, and it needs nothing. */
function flow(k: Kit, y: Yard, i: number, made: Counts): void {
  const rec = recipe(k, y, i);
  if (rec) made[rec.out] = (made[rec.out] ?? 0) + rateOf(k, y, i, rec).effective;
}

export const airworks = kind({
  name: "airworks",
  info: {
    name: "Air works",
    cost: 100_000,
    draw: 100,
    gives: 0,
    what: "Makes oxygen from power alone. It needs no ground and no input, only power.",
  },
  graded: true,
  holds: true,
  size: [2, 2],
  ports: { in: [], out: [{ at: front(2, 0), sends: "out" }] },
  rules: {
    ...BIG_MAKER,
    sides: () => 0,
    aim: recipe,
    last: recipe,
    condition,
    words,
    flow,
  },
});
