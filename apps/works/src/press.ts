/**
 * What a press with nothing in hand asks about (`input.ts`, `ask`): the tile whose card it opens, or
 * nothing, where the press is on ground and your figure walks there.
 *
 * A piece or a standing redwood is asked about everywhere. Land for sale is asked about by pressing it
 * in a yard alone, as it always has been. On a yard on its site on foot it is ground like any other,
 * walked over; it is asked about at its sign, which stands just inside it on the border it shares with
 * the yard's land (`layout.ts`), or from the yard's Land list. Up in the trap, a press on anything you
 * could stand beside (ground, a piece of your yard seen over the fence, a sign) is where to drive:
 * cards are for a person on foot. A gnome at the gate keeps its own (`input.ts`, before this).
 */
import { at, NONE, type Place, redwoodAt, type Yard } from "@sequoia-leaf/factory";

import { TILE } from "./art/belts.ts";
import { out } from "./figure/out.ts";
import { layout } from "./layout.ts";

/** How far round a sign's post a press is on the sign, in the yard's pixels: its board is about forty wide, over the post. */
const SIGN = { half: 22, up: 24, down: 3 } as const;

/** How a press with nothing in hand reads: in a yard alone, on foot round a yard on its site, or up in the trap. */
export type Pressing = "alone" | "foot" | "riding";

/** How a press reads now. */
export const pressingNow = (): Pressing => {
  const o = out();
  return o === null ? "alone" : o.abroad.phase === "riding" ? "riding" : "foot";
};

/** A tile of the yard. */
export interface Tile {
  readonly x: number;
  readonly y: number;
}

/** The tile of the plot whose sign a press (`p`, the yard's pixels) is on, or null for none. */
export function signAt(w: Yard, p: Place): Tile | null {
  for (const s of layout(w).signs)
    if (Math.abs(p.x - s.x) <= SIGN.half && p.y >= s.y - SIGN.up && p.y <= s.y + SIGN.down)
      return { x: Math.floor(s.x / TILE), y: Math.floor(s.y / TILE) };
  return null;
}

/** The tile a press on tile `tx`, `ty` at `p` asks about, or null where it is a place to go to. */
export function askedAt(w: Yard, tx: number, ty: number, p: Place, how: Pressing): Tile | null {
  if (how === "riding") return null;
  const sited = how === "foot";
  const sign = sited ? signAt(w, p) : null;
  if (sign !== null) return sign;
  const i = at(w, tx, ty);
  if (i < 0) return null;
  if ((w.kind[i] ?? NONE) !== NONE || redwoodAt(w, i)) return { x: tx, y: ty };
  const plot = w.land.plots[w.land.plot[i] ?? NONE];
  return !sited && plot !== undefined && !w.plots.includes(plot.plot) ? { x: tx, y: ty } : null;
}
