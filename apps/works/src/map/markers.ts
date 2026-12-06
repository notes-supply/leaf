import type { Yard } from "@sequoia-leaf/factory";
/**
 * You, your trap and the people about at the country's far rungs (`far.ts`): small pictures in the
 * Works' hand at a fixed size in the page's own scale (twice the words' pixels, `plates.ts`), about two
 * lines of the interface's text tall on a phone as on a large screen, that do not shrink with the
 * ground, each with a nose of ink the way it goes. You on foot are a figure in coral, nosed the way you
 * face; the trap is a cart, with you up on it while you drive, nosed the way it heads (one of eight);
 * other people are figures in gold; a goods cart on its route (`carts/`) is smaller than a person, a
 * flat cart with a pale crate on it going out and none coming back. A yard alone keeps its own dots
 * (`far.ts`).
 */
import { BARK, CORAL, CREAM, EARTH, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import type { Pen } from "@sequoia-leaf/kit/pix.ts";

import { visibleOthers } from "../figure/others.ts";
import { out } from "../figure/out.ts";
import { you } from "../figure/you.ts";
import { eachLamp } from "../lamps.ts";
import type { Layout } from "../layout.ts";
import { GLOW, glowRuns, LAMPLIGHT } from "./pixels.ts";

/** A figure's way (down, left, right, up) as a step across and down. */
const WAYS: readonly (readonly [number, number])[] = [
  [0, 1],
  [-1, 0],
  [1, 0],
  [0, -1],
];

/** A heading in radians from east as the nearest of eight ways. */
function eighth(head: number): readonly [number, number] {
  const a = Math.round(head / (Math.PI / 4)) * (Math.PI / 4);
  return [Math.round(Math.cos(a)), Math.round(Math.sin(a))];
}

/** The markers' small pictures, a letter a pixel: `k` ink, `w` cream (a face), `c` its coat, `b` wood, `B` dark wood, `.` nothing. */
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
const CART = [
  ".....kkk...",
  "....kwwwk..",
  "....kwwwk..",
  ".kkkkkkkkk.",
  "kbbbbbbbbbk",
  "kbBBBBBBBbk",
  "kbbbbbbbbbk",
  ".kkkkkkkkk.",
  ".kk.....kk.",
  ".kk.....kk.",
] as const;
const EMPTY_CART = [
  ".kkkkkkkkk.",
  "kbbbbbbbbbk",
  "kbBBBBBBBbk",
  "kbbbbbbbbbk",
  ".kkkkkkkkk.",
  ".kk.....kk.",
  ".kk.....kk.",
] as const;

/** A goods cart going out with its load, and coming back empty: smaller than a person's figure. */
const GOODS = [".kkkk..", ".kcck..", "kkkkkkk", "kbBBBbk", "kkkkkkk", ".k...k."] as const;
const GOODS_EMPTY = ["kkkkkkk", "kbBBBbk", "kkkkkkk", ".k...k."] as const;

/** Pixels of the page's words (`plates.ts`) to a pixel of a marker: so it stands about two lines of the interface's text tall, as large on a phone as on a large screen. */
const MARKER_PX = 2;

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
  const paints: Readonly<Record<string, string>> = { k: INK, w: CREAM, c: coat, b: BARK[3], B: BARK[1] };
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

/** The markers over the map, the yard's corner at (`dx`, `dy`) on the picture, `k` of its pixels to one of the page's, `u` screen pixels to a pixel of the page's words. */
export function countryMarkers(g: Pen, dx: number, dy: number, k: number, u: number): void {
  const on = (x: number, y: number): { x: number; y: number } => ({
    x: Math.round(dx + x * k),
    y: Math.round(dy + y * k),
  });
  cartMarkers(g, on, u);
  for (const f of visibleOthers()) marker(g, on(f.x, f.y), u, FIGURE, GOLD[2], eighth(f.head), f.alpha);
  const abroad = out()?.abroad;
  const trap = abroad?.trap ?? null;
  const driving = abroad?.phase === "riding" && trap !== null;
  // Where each is drawn this frame (between its last two steps), through the one rounding the view's corner is on.
  if (trap !== null) marker(g, on(trap.drawX, trap.drawY), u, driving ? CART : EMPTY_CART, GOLD[2], eighth(trap.head));
  const c = you();
  if (c === null || driving) return;
  marker(g, on(c.drawX, c.drawY), u, FIGURE, CORAL, WAYS[c.way] ?? null);
}

/** The goods carts on their routes at the far rungs (`carts/`), the nearest you first, under the people: loaded going out, empty coming back. */
function cartMarkers(g: Pen, on: (x: number, y: number) => { x: number; y: number }, u: number): void {
  for (const c of out()?.carts.marked() ?? [])
    marker(g, on(c.x, c.y), u, c.loaded ? GOODS : GOODS_EMPTY, EARTH[2], eighth(c.head));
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
