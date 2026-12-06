/**
 * The blast furnace, three tiles by three (tier 9): a machine, as the cracker is (`SMOKY_MAKER`), of
 * its own two recipes: steel from 2 ingots, 2 coal and 1 oxygen, with 1 slag beside each (`also`), and
 * annealed copper from 2 copper and 1 coal. It takes its parts in on the nine tile-sides of its back
 * and sides, as a still does, and sends what it makes out of the middle tile of its front and its slag
 * out of the right. It holds one of each ready and begins nothing more until both have left, so slag
 * with nowhere to go stops it, as the still stops (`maker.ts`). Each thing it makes adds 2 to the smog
 * on its plot.
 */
import type { Yard } from "../yard.ts";
import { SMOKY_MAKER } from "./big.ts";
import { kind, type Words } from "./kind.ts";
import type { Kit } from "./kit.ts";
import { backAndSides, front } from "./ports.ts";
import { heldWords } from "./say.ts";

/**
 * Its words: a machine's, but stopped with a thing that cannot leave it says which, by which way out,
 * and that it makes nothing more until it does, as the still says it: its slag by its right way out.
 */
function words(k: Kit, y: Yard, i: number, state: string): Words {
  const said = SMOKY_MAKER.words?.(k, y, i, state) ?? { line: "" };
  if (said.stuck === undefined) return said;
  const r = k.holderOf(y, i);
  const also = y.holders.also[r] === said.stuck && y.holders.out[r] !== said.stuck;
  return heldWords(k, y, i, state, said.stuck, "It makes nothing more until it does.", also);
}

export const furnace = kind({
  name: "furnace",
  info: {
    name: "Blast furnace",
    cost: 250_000,
    draw: 120,
    gives: 0,
    smog: 2,
    what: "Makes steel from 2 ingots, 2 coal and 1 oxygen, with 1 slag out of its right side. Or annealed copper from 2 copper and 1 coal. It stops while its slag cannot leave. Makes smog on its plot.",
  },
  graded: true,
  holds: true,
  size: [3, 3],
  ports: {
    in: backAndSides(3, 3),
    out: [
      { at: front(3, 1), sends: "out" },
      { at: front(3, 2), sends: "also" },
    ],
  },
  rules: { ...SMOKY_MAKER, words },
});
