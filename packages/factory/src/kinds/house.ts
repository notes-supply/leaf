/**
 * An outpost's house (`docs/COUNTRY.md` 10): a piece of three tiles by three on an outpost's land,
 * where a home's depot stands, set down with the outpost, never built, turned, moved or taken up. It
 * powers and lights as a depot does (the power is the land's depot place's, `open.depot`, and power
 * reaches out from it), and it takes and sells nothing: what an outpost makes goes home by cart.
 */
import { kind } from "./kind.ts";
import { as } from "./say.ts";

export const house = kind({
  name: "house",
  info: {
    name: "Outpost house",
    cost: 0,
    draw: 0,
    gives: 20,
    what: "Powers and lights the outpost as a depot does. It takes and sells nothing: send what the outpost makes home by cart.",
  },
  fixed: true,
  size: [3, 3],
  ports: { in: [], out: [] },
  rules: {
    condition: () => as("giving"),
    words: (_k, y) => ({ line: `Makes ${y.open.depot} power. Takes and sells nothing.` }),
  },
});
