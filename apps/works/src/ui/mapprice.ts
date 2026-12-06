/**
 * A price on the map (`views.ts`): on every plot for sale that touches the yard's land, a small coin
 * and the price written beside it, centred on the point of its plot furthest in from its edge
 * (`shapes.ts`), as far as the map's edges let it be; in gold where the plot can be bought now, and in
 * stone where it must be cleared first.
 */
import { PLOT_W, plotPrice, plotState, readyToBuy, type Yard } from "@sequoia-leaf/factory";
import { CREAM, GOLD, INK, STONE } from "@sequoia-leaf/kit/palette.ts";
import { whole } from "@sequoia-leaf/kit/say.ts";
import { widthOf, write } from "@sequoia-leaf/kit/text.ts";

import { innerPoints } from "../shapes.ts";

/**
 * A plot for sale as the map writes it: its price now; the point of it furthest in, in the map's pixels;
 * how many pixels across its own tiles run on that point's row (`room`); whether that point is in an odd
 * column of `PLOT_W` tiles, as each plot of the guild land is a column of its own; and whether it can be bought now.
 */
export interface Sale {
  readonly price: string;
  readonly x: number;
  readonly y: number;
  readonly room: number;
  readonly odd: boolean;
  readonly ready: boolean;
}

/** How many tiles of plot `n` run across through tile (`tx`, `ty`), that one too. */
function across(y: Yard, n: number, tx: number, ty: number): number {
  const { land } = y;
  const on = (x: number): boolean => x >= 0 && x < land.w && land.plot[ty * land.w + x] === n;
  let [x0, x1] = [tx, tx];
  while (on(x0 - 1)) x0--;
  while (on(x1 + 1)) x1++;
  return x1 - x0 + 1;
}

/** Every plot for sale that touches the yard's land, on a map of `scale` pixels to a tile: ready where it is cleared, or needs no clearing. */
export function salesOf(y: Yard, scale: number): Sale[] {
  const inner = innerPoints(y.land);
  return y.land.plots.flatMap((plot, n) => {
    const at = inner[n];
    if (!at || plotState(y, plot.plot).state !== "for sale") return [];
    return [
      {
        price: whole(plotPrice(y, plot.plot)),
        x: at.x * scale,
        y: at.y * scale,
        room: across(y, n, Math.floor(at.x), Math.floor(at.y)) * scale,
        odd: Math.floor(at.x / PLOT_W) % 2 === 1,
        ready: readyToBuy(y, plot.plot),
      },
    ];
  });
}

/**
 * How many pixels to a tile the map is drawn at: 3, or 2 where 3 would leave it one screen pixel to
 * each of its own and 2 gives it two (the land of nine plots by nine, on a phone of two screen pixels
 * to a CSS pixel), or where 3 does not fit at all (that land in the sheet beside the yard), so that it
 * stays whole, as large on the screen, and its prices as easy to read.
 */
export const MAP_PX = [3, 2] as const;

/** How many whole screen pixels to each of its own a map of a land `w` by `h` tiles at `px` to a tile has room for, at least 1. */
export const mapZoom = (w: number, h: number, px: number, roomW: number, roomH: number): number =>
  Math.max(1, Math.floor(Math.min(roomW / (w * px), roomH / (h * px))));

/**
 * The map's pixels to a tile in room so many screen pixels wide and high: the first of `MAP_PX` that
 * fits with two screen pixels to each of its own, else the first that fits with one, else the last.
 */
export function mapScale(w: number, h: number, roomW: number, roomH: number): number {
  const fits = (px: number, n: number): boolean => w * px * n <= roomW && h * px * n <= roomH;
  return MAP_PX.find((px) => fits(px, 2)) ?? MAP_PX.find((px) => fits(px, 1)) ?? MAP_PX[1];
}

/** A coin's colours, its body, its face and its writing: gold to buy now, stone to clear first. */
const READY = [GOLD[1], CREAM, GOLD[2]] as const;
const TO_CLEAR = [STONE[2], STONE[3], STONE[3]] as const;

/** A small coin and a price, centred on a point of the map as far as the map's edges let it be. */
/**
 * Where a price's coin goes, for a price `wide` pixels written centred on `cx` of a map `mapW` wide:
 * within the map, its coin's dark edge a pixel to the left and the writing's a pixel to the right.
 */
export function labelLeft(cx: number, wide: number, mapW: number): number {
  return Math.max(1, Math.min(Math.round(cx - (wide + 7) / 2), mapW - wide - 8));
}

export function price(g: CanvasRenderingContext2D, text: string, cx: number, cy: number, ready = true): void {
  const [body, face, ink] = ready ? READY : TO_CLEAR;
  const w = widthOf(g, text, 1);
  const left = labelLeft(cx, w, g.canvas.width);
  const top = Math.round(cy - 4);
  g.fillStyle = INK;
  g.fillRect(left - 1, top + 1, 7, 7);
  g.fillStyle = body;
  g.fillRect(left + 1, top + 2, 3, 5);
  g.fillRect(left, top + 3, 5, 3);
  g.fillStyle = face;
  g.fillRect(left + 1, top + 3, 1, 1);
  write(g, text, left + 7, top, { px: 1, colour: ink, edge: INK });
}
