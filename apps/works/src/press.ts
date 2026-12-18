import { at, NONE, type Place, redwoodAt, type Yard } from "@sequoia-leaf/factory";
import { shown } from "@sequoia-leaf/kit/card.ts";

import { TILE } from "./art/belts.ts";
import { layout } from "./layout.ts";
import { S } from "./state.ts";
import { place } from "./view/camera.ts";

/** How far round a sign's post a press is on the sign, in the yard's pixels: its board is about forty wide, over the post. */
const SIGN = { half: 22, up: 24, down: 3 } as const;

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

/** The tile of the plot whose sign the mouse is over, on foot round a yard on its site (`pointSign`), or null. */
const pointed: { sign: Tile | null } = { sign: null };

/** Where the mouse is (`p`, the yard's pixels; null for off the yard), as each frame is hit-tested: the sign it is over. */
export function pointSign(p: Place | null): void {
  pointed.sign = p !== null ? signAt(S.world, p) : null;
}

/** For a review page (`worksSaleSigns`): the middle of each plot for sale's sign board, in world tiles. */
export const saleSigns = (): { x: number; y: number }[] =>
  layout(S.world).signs.map((s) => ({ x: place.x + s.x / TILE, y: place.y + (s.y - SIGN.up / 2 - 4) / TILE }));

/**
 * The plot asked about, by its place in the land's list, or -1: the one whose sign the mouse is over, else the one whose
 * card is up (a plot's own card, `plotRef`, or a tile's on it). What outlines a plot for sale with plot borders off
 * (`borders.ts`, `saleOutlined`).
 */
export function plotAsked(w: Yard): number {
  const { land } = w;
  if (pointed.sign !== null) return land.plot[at(w, pointed.sign.x, pointed.sign.y)] ?? -1;
  const ref = shown()?.ref ?? "";
  if (ref.startsWith("plot:")) return land.plots.findIndex((p) => p.plot === Number(ref.slice(5)));
  return S.picked < 0 ? -1 : (land.plot[S.picked] ?? -1);
}

export function askedAt(w: Yard, tx: number, ty: number, p: Place): Tile | null {
  const sign = signAt(w, p);
  if (sign) return sign;
  const i = at(w, tx, ty);
  if (i < 0) return null;
  const plot = w.land.plots[w.land.plot[i] ?? NONE];
  return (w.kind[i] ?? NONE) !== NONE || redwoodAt(w, i) || (plot && !w.plots.includes(plot.plot))
    ? { x: tx, y: ty }
    : null;
}
