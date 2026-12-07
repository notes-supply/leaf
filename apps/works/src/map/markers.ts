import type { Yard } from "@sequoia-leaf/factory";
/**
 * You, your trap and the people about at the country's far rungs (`far.ts`): small pictures in the
 * Works' hand at a fixed size in the page's own scale (twice the words' pixels, `plates.ts`), about two
 * lines of the interface's text tall on a phone as on a large screen, that do not shrink with the
 * ground, each with a nose of ink the way it goes. You on foot are a figure in coral, nosed the way you
 * face; the trap is a cart, with you up on it while you drive, nosed the way it heads (one of eight);
 * the people the country's room says you hear (`crowd.ts`) are figures in gold, on foot or driving,
 * nosed the way they face; a goods cart on its route (`carts/`) is smaller than a person, a
 * flat cart with a pale crate on it going out and none coming back. A yard alone keeps its own dots
 * (`far.ts`).
 */
import { BARK, CORAL, CREAM, EARTH, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import type { Pen } from "@sequoia-leaf/kit/pix.ts";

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
  markCrowd(g, on, u, out()?.crowd.seen() ?? []);
  const abroad = out()?.abroad;
  const trap = abroad?.trap ?? null;
  const driving = abroad?.phase === "riding" && trap !== null;
  // Where each is drawn this frame (between its last two steps), through the one rounding the view's corner is on.
  if (trap !== null) marker(g, on(trap.drawX, trap.drawY), u, driving ? CART : EMPTY_CART, GOLD[2], eighth(trap.head));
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
): void {
  const at = heard.map((f) => on(f.x, f.y));
  cartMarkers(g, on, u, at);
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
): void {
  const carts = out()?.carts.marked() ?? [];
  const at = carts.map((c) => on(c.x, c.y));
  const p = u * MARKER_PX;
  for (const { lead, count } of cartGroups(at, people, { w: 7 * p, h: 6 * p }, { w: 7 * p, h: 9 * p })) {
    const c = carts[lead];
    const here = at[lead];
    if (c === undefined || here === undefined) continue;
    const rows = c.loaded ? GOODS : GOODS_EMPTY;
    // A crowd of carts: one or two more behind, up and to the left, a shade darker.
    for (let k = Math.min(2, count - 1); k > 0; k--)
      marker(g, { x: here.x - k * 2 * p, y: here.y - k * 2 * p }, u, rows, EARTH[1], null);
    marker(g, here, u, rows, EARTH[2], eighth(c.head));
  }
}

/** Whether two markers' middles lie nearer than `w` across and `h` down: they meet. */
const meets = (a: { x: number; y: number }, b: { x: number; y: number }, w: number, h: number): boolean =>
  Math.abs(a.x - b.x) < w && Math.abs(a.y - b.y) < h;

/** A cart group drawn as one: its nearest cart (by its place in the list) and how many it stands for. */
export interface CartGroup {
  readonly lead: number;
  readonly count: number;
}

/**
 * Where carts are drawn at the far rungs, by their markers' middles on the screen (the nearest you
 * first) and the people's: a cart is drawn alone where its marker (`cart`, its size in screen pixels)
 * meets no person's (`person`) and no cart drawn already; one that meets a cart drawn already joins
 * it, so a crowd is one marker, stacked. One that meets only a person (people are drawn over carts,
 * and none is hidden) joins the nearest stack instead, or, with none, is drawn under the person.
 */
export function cartGroups(
  carts: readonly { x: number; y: number }[],
  people: readonly { x: number; y: number }[],
  cart: { w: number; h: number },
  person: { w: number; h: number },
): CartGroup[] {
  const groups: { lead: number; count: number }[] = [];
  const under: number[] = [];
  carts.forEach((c, k) => {
    const near = groups.find((gr) => meets(c, carts[gr.lead] ?? c, cart.w, cart.h));
    if (near !== undefined) near.count++;
    else if (people.some((f) => meets(c, f, (cart.w + person.w) / 2, (cart.h + person.h) / 2))) under.push(k);
    else groups.push({ lead: k, count: 1 });
  });
  for (const k of under) {
    const c = carts[k] ?? { x: 0, y: 0 };
    const far = (gr: { lead: number }): number =>
      Math.hypot((carts[gr.lead]?.x ?? 0) - c.x, (carts[gr.lead]?.y ?? 0) - c.y);
    const nearest = groups.toSorted((a, b) => far(a) - far(b))[0];
    if (nearest === undefined) groups.push({ lead: k, count: 1 });
    else nearest.count++;
  }
  return groups;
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
