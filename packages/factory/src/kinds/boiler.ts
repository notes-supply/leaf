/**
 * The boiler: makes a lot of power where power reaches it, but only while it has deadfall or coal to burn: a piece of
 * deadfall every 20 ticks, a coal every 240 (`COAL_BURN`). Holding both, it burns the deadfall first.
 */
import { COAL_BURN, FUEL, TICKS } from "../content/machines.ts";
import { BURNER } from "./burner.ts";
import { kind } from "./kind.ts";

export const boiler = kind({
  name: "boiler",
  info: {
    name: "Boiler",
    cost: 90,
    draw: 0,
    gives: 30,
    what: "Makes 30 power while it burns deadfall or coal. A piece of deadfall lasts 2 seconds, a coal 24.",
  },
  holds: true,
  burns: {
    fuels: [
      { fuel: "deadfall", ticks: TICKS.burn },
      { fuel: "coal", ticks: COAL_BURN },
    ],
    holds: FUEL,
  },
  rules: BURNER,
});
