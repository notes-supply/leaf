import type { Yard } from "@sequoia-leaf/factory";
/**
 * You, your trap and the people about at the country's far rungs (`far.ts`): small pictures in the
 * Works' hand at a fixed size in the page's own scale (twice the words' pixels, `plates.ts`), about two
 * lines of the interface's text tall on a phone as on a large screen, that do not shrink with the
 * ground. You on foot are a figure in coral and the people the country's room says you hear
 * (`crowd.ts`) figures in gold, on foot or driving, each with a nose of ink the way they face. A cart is
 * the near cart's own side brought down (`art/cart.ts`): the pony ahead, its head up, the flat cart
 * behind it on its wheel, facing the way it goes (east or west, the side it shows near): your trap
 * with you up on it while you drive, a goods cart on its route (`carts/`) with a pale crate on it
 * going out and none coming back. A yard alone keeps its own dots (`far.ts`).
 */
import { BARK, CORAL, CREAM, GOLD, INK, PAPER } from "@sequoia-leaf/kit/palette.ts";
import type { Pen } from "@sequoia-leaf/kit/pix.ts";

import { out } from "../figure/out.ts";
import { you } from "../figure/you.ts";
import { eachLamp } from "../lamps.ts";
import type { Layout } from "../layout.ts";
import {
  BED_END,
  cartGroups,
  type CartSize,
  cartSizeAt,
  cartsShown,
  eighth,
  goodsCart,
  type Rect,
  SMALL_BED_END,
  stackBoxes,
  TRAP,
  TRAP_EMPTY,
  type Way,
  wayOf,
} from "./cartmarks.ts";
import { MARKER_PX, markerReach, REACH } from "./marker-reach.ts";
import { GLOW, glowRuns, LAMPLIGHT } from "./pixels.ts";
import type { Bounds } from "./zoom.ts";

/** A figure's way (down, left, right, up) as a step across and down. */
const WAYS: readonly (readonly [number, number])[] = [
  [0, 1],
  [-1, 0],
  [1, 0],
  [0, -1],
];

/** The markers' small pictures, a letter a pixel: `k` ink, `w` cream (a face), `c` its coat (a crate's on a cart), `h` the pony, `b` wood, `B` dark wood, `.` nothing. */
const FIGURE = [
  "..kkk..",
  ".kwwwk.",
  ".kwwwk.",
  "..kkk..",
  ".kccck.",
  "kccccck",
  ".kccck.",
  ".kk.kk.",
  ".kk.kk.",
] as const;

/**
 * A marker, its middle at `at`, `u` screen pixels to a pixel of the page's words: its picture's rows
 * in `coat` for its `c`, a nose of ink the way it goes, and faded by `alpha`.
 */
function marker(
  g: Pen,
  at: { x: number; y: number },
  u: number,
  rows: readonly string[],
  coat: string,
  way: readonly [number, number] | null,
  alpha = 1,
): void {
  const p = u * MARKER_PX;
  const [w, h] = [Math.max(...rows.map((r) => r.length)), rows.length];
  const [x0, y0] = [Math.round(at.x - (w * p) / 2), Math.round(at.y - (h * p) / 2)];
  const paints: Readonly<Record<string, string>> = { k: INK, w: CREAM, c: coat, h: PAPER[1], b: BARK[3], B: BARK[1] };
  rows.forEach((letters, j) => {
    for (let i = 0; i < letters.length; i++) {
      const col = paints[letters[i] ?? "."];
      if (col !== undefined) g.rect(x0 + i * p, y0 + j * p, p, p, col, alpha);
    }
  });
  if (way === null) return;
  // The nose: two of the marker's pixels square of ink, just past its edge the way it goes.
  const [nx, ny] = [at.x + way[0] * (w / 2 + 1.5) * p, at.y + way[1] * (h / 2 + 1.5) * p];
  g.rect(Math.round(nx - p), Math.round(ny - p), 2 * p, 2 * p, INK, alpha);
}

/** What the map gives the markers drawn over it: its names, drawn over the carts and the people and clear of you and your trap (`plates.ts`, `avoid` in the picture's pixels), and whether a place of the page is on a town's square. */
export interface MapMarks {
  readonly names: (avoid: readonly Bounds[]) => void;
  readonly onSquare: (x: number, y: number) => boolean;
}

/** Your trap's and your markers' boxes on the picture (`markYou` draws them there), each a marker's pixels round, for the names to keep clear of. */
function youBoxes(on: (x: number, y: number) => { x: number; y: number }, u: number): Bounds[] {
  const abroad = out()?.abroad;
  const trap = abroad?.trap ?? null;
  const c = you();
  const at = [trap === null ? null : on(trap.drawX, trap.drawY), c === null ? null : on(c.drawX, c.drawY)];
  // Half a marker's width and height, and its nose, in screen pixels.
  const [hw, hh] = [REACH.across * u * MARKER_PX, markerReach(u)];
  return at.flatMap((a) => (a === null ? [] : [{ x0: a.x - hw, y0: a.y - hh, x1: a.x + hw, y1: a.y + hh }]));
}

/** The markers over the map, the yard's corner at (`dx`, `dy`) on the picture, `k` of its pixels to one of the page's, `u` screen pixels to a pixel of the page's words: the carts and the people, then the map's names (`names`), then your trap and you. */
export function countryMarkers(g: Pen, dx: number, dy: number, k: number, u: number, map: MapMarks): void {
  const on = (x: number, y: number): { x: number; y: number } => ({
    x: Math.round(dx + x * k),
    y: Math.round(dy + y * k),
  });
  // The carts as large as the rung wants them (16 of the page's pixels a tile), none on a town's square at the Town rung.
  const carts = out()?.carts.marked() ?? [];
  const size = cartSizeAt(16 * k);
  markCrowd(g, on, u, out()?.crowd.seen() ?? [], cartsShown(carts, size, map.onSquare), size ?? "big");
  // Names win: the map's plates over the carts and the people, your trap and you over the plates, and the plates clear of you.
  map.names(youBoxes(on, u));
  markYou(g, on, u);
}

/** Your trap and you, over everything else far out, each where it is drawn this frame (between its last two steps), through the one rounding the view's corner is on. */
function markYou(g: Pen, on: (x: number, y: number) => { x: number; y: number }, u: number): void {
  const abroad = out()?.abroad;
  const trap = abroad?.trap ?? null;
  const driving = abroad?.phase === "riding" && trap !== null;
  if (trap !== null)
    marker(g, on(trap.drawX, trap.drawY), u, (driving ? TRAP : TRAP_EMPTY).pictures[wayOf(trap.head)], GOLD[2], null);
  const c = you();
  if (c === null || driving) return;
  marker(g, on(c.drawX, c.drawY), u, FIGURE, CORAL, WAYS[c.way] ?? null);
}

/** Someone heard in the country, as the far rungs mark them: where (the page's pixels), the way they face (radians from east) and how much of them shows. */
export interface Heard {
  readonly x: number;
  readonly y: number;
  readonly head: number;
  readonly alpha: number;
}

/** The goods carts, then over them the people heard in the country (`heard`, `crowd.ts`), each a figure in gold nosed the way they face (`on` puts a place of the page on the screen). */
export function markCrowd(
  g: Pen,
  on: (x: number, y: number) => { x: number; y: number },
  u: number,
  heard: readonly Heard[],
  carts: readonly Marked[] = [],
  size: CartSize = "big",
): void {
  const at = heard.map((f) => on(f.x, f.y));
  cartMarkers(g, on, u, at, carts, size);
  heard.forEach((f, k) => marker(g, at[k] ?? on(f.x, f.y), u, FIGURE, GOLD[2], eighth(f.head), f.alpha));
}

/**
 * The goods carts on their routes at the far rungs (`carts/`), under the people: loaded going out,
 * empty coming back. Never one over another or over a person: where carts crowd (a town's mouth, a
 * road at the busiest hour) they are drawn as one, stacked (`cartGroups`).
 */
function cartMarkers(
  g: Pen,
  on: (x: number, y: number) => { x: number; y: number },
  u: number,
  people: readonly { x: number; y: number }[],
  carts: readonly Marked[],
  size: CartSize,
): void {
  const at = carts.map((c) => on(c.x, c.y));
  const p = u * MARKER_PX;
  const way = (k: number): Way => wayOf(carts[k]?.head ?? 0);
  const room = (k: number): Rect[] => stackBoxes(at[k] ?? { x: 0, y: 0 }, way(k), p, 2, size);
  const end = size === "small" ? SMALL_BED_END : BED_END;
  for (const { lead, count } of cartGroups(at, people, room, { w: 7 * p, h: 9 * p })) {
    const c = carts[lead];
    const here = at[lead];
    if (c === undefined || here === undefined) continue;
    // A crowd of carts: the ends of one or two more carts' beds behind this one's, a step back and up each.
    const [, ...ends] = stackBoxes(here, way(lead), p, Math.min(2, count - 1), size);
    for (const e of ends.toReversed()) marker(g, e, u, end, INK, null);
    marker(g, here, u, goodsCart(c.loaded, c.head, size), PAPER[0], null);
  }
}

/** A goods cart as the far rungs mark it: where (the page's pixels), the way it goes, and whether it is loaded. */
interface Marked {
  readonly x: number;
  readonly y: number;
  readonly head: number;
  readonly loaded: boolean;
}

/** The yard's own lamps' light over its plan, its corner at (`dx`, `dy`), `k` of the picture's pixels to one of the yard's: power's reach is not light. */
export function yardLamplight(g: Pen, y: Yard, L: Layout, dx: number, dy: number, k: number): void {
  const all = { x: 0, y: 0, w: y.land.w * 16, h: y.land.h * 16 };
  eachLamp(
    y,
    L,
    all,
    1,
    () => true,
    () => false,
    (l) => {
      if (l.reach) return;
      const [x, top] = [Math.round(dx + l.x * k), Math.round(dy + l.y * k)];
      glowRuns(l.r * k, (rx, ry, w, band) => g.rect(x + rx, top + ry, w, 1, LAMPLIGHT, (GLOW[band] ?? 0) * l.power));
    },
  );
}
