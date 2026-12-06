/**
 * The scrap smelter, two tiles by two (tier 9): the breaker's cousin, a piece that breaks a mix
 * (`MIXER`), as the breaker does, of salvage taken in on the six tile-sides of its back and sides. It
 * gives metal only: copper, ingots and slag, 10, 6 and 4 of every 20, in the order of its mix
 * (`content/mixes.ts`), one at a time out of the left tile of its front, and no glass or gears. It
 * holds one finished thing and smelts nothing more until that has left. Each it gives adds 2 to the
 * smog on its plot.
 */
import { kind } from "./kind.ts";
import { MIXER } from "./mix.ts";
import { backAndSides, front } from "./ports.ts";

export const smelter = kind({
  name: "smelter",
  info: {
    name: "Scrap smelter",
    cost: 300_000,
    draw: 100,
    gives: 0,
    smog: 2,
    what: "Smelts salvage into copper, ingots and slag: 10, 6 and 4 of every 20. It gives no glass or gears. They leave one at a time, mixed. It stops while the next one cannot leave. Makes smog on its plot.",
  },
  graded: true,
  holds: true,
  size: [2, 2],
  ports: { in: backAndSides(2, 2), out: [{ at: front(2, 0), sends: "out" }] },
  rules: MIXER,
});
