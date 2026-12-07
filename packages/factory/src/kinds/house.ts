/**
 * An outpost's house (`docs/COUNTRY.md` 10): a piece of three tiles by three on an outpost's land,
 * where a home's depot stands, set down with the outpost, never built, turned, moved or taken up. It
 * powers and lights as a depot does (the power is the land's depot place's, `open.depot`, and power
 * reaches out from it), and sells nothing: what an outpost makes goes home by cart. On every side it
 * takes what its outpost's clearing still asks for (`clearing.ts`) and nothing else, given to that
 * clearing as the depot gives its yard's (`Kit.giveClearing`), paying nothing: what an outpost clears
 * comes by cart from home.
 */
import type { Yard } from "../yard.ts";
import { kind } from "./kind.ts";
import type { Kit } from "./kit.ts";
import { around } from "./ports.ts";
import { as, goodsIn } from "./say.ts";

/** Whether its outpost's clearing still asks for the thing `n`. */
const asked = (_k: Kit, y: Yard, _i: number, n: number): boolean => {
  const c = y.clearing;
  return c !== null && (c.want[n] ?? 0) > (c.filled[n] ?? 0);
};

/** What its outpost's clearing still asks for, by thing; nothing where none is under way. */
function left(y: Yard): Float64Array | null {
  const c = y.clearing;
  return c === null ? null : c.want.map((n, k) => Math.max(0, n - (c.filled[k] ?? 0)));
}

/** The house's card, in three states: no clearing under way, one still asking, one with all it asks for. */
function line(k: Kit, y: Yard): string {
  const power = `Makes ${y.open.depot} power.`;
  const asks = left(y);
  if (asks === null) return `Takes nothing until a clearing is under way. Sells nothing. ${power}`;
  if (asks.every((n) => n === 0)) return `Has all its clearing asks for: hand it over. ${power}`;
  return `Takes what this outpost's clearing asks for: ${goodsIn(k, asks)}. Sells nothing. ${power}`;
}

export const house = kind({
  name: "house",
  info: {
    name: "Outpost house",
    cost: 0,
    draw: 0,
    gives: 20,
    what: "Powers and lights the outpost as a depot does. Takes what this outpost's clearing asks for, carted from home, and nothing else. Sells nothing: send what the outpost makes home by cart.",
  },
  fixed: true,
  size: [3, 3],
  ports: { in: around(3, 3), out: [] },
  rules: {
    wants: asked,
    room: asked,
    give: (k, y, _i, n) => void k.giveClearing(y, n, 1),
    refuses: () => "The house takes only what this outpost's clearing asks for",
    condition: (_k, y) => as(y.clearing === null ? "idle" : "giving"),
    words: (k, y) => ({ line: line(k, y) }),
  },
});
