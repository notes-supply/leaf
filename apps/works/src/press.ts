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
 *
 * On foot on the land of another yard of yours, walking (the page not yet crossed to it), a press there
 * that builds, takes away or asks about something crosses first, as coming to rest does, and then acts
 * on that yard (`onYard`, `yours.ts`): one press, never on the yard left, never nothing.
 */
import { at, NONE, type Place, redwoodAt, type Yard } from "@sequoia-leaf/factory";

import { TILE } from "./art/belts.ts";
import { out } from "./figure/out.ts";
import { layout } from "./layout.ts";
import { type OutpostSign, pressedOffer } from "./outposts/offer.ts";
import { pressedSquare } from "./square-press.ts";
import { tileAt, toYard } from "./state.ts";
import { crossFirst } from "./yours.ts";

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

/**
 * The tile a press (`e`, on the screen) acts on, worked out as `t` before: on the land of another yard
 * of yours your feet are on too, on foot, the page crosses to it first (`crossFirst`), and the press is
 * on that yard's tile under it now.
 */
export function onYard(e: { readonly clientX: number; readonly clientY: number }, t: Tile): readonly [number, number] {
  const o = out();
  const feet = o !== null && pressingNow() === "foot" ? o.place : null;
  const now = crossFirst(feet, toYard(e.clientX, e.clientY)) ? tileAt(e.clientX, e.clientY) : t;
  return [now.x, now.y];
}

/**
 * A press on a free outpost site's sign (`at`, the page's pixels; `signs` those near) opens its offer
 * (`outposts/offer.ts`), and one on the capital square's Works or signpost acts on it (`square-press.ts`):
 * gives whether it did. Cards are for a person on foot: riding, a press on a sign is a press on the
 * ground there, and the trap drives to it (`askedAt`).
 */
export const pressedSign = (p: Place, how: Pressing = pressingNow(), signs?: readonly OutpostSign[]): boolean =>
  how !== "riding" && (pressedOffer(p, signs) || pressedSquare(p));
