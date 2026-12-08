/**
 * The map's names on plates, in the game's manner (`figure/plate.ts`) and at the page's own scale for
 * words (`wordPixels`: as the yard's signs are written), thinned out by how much each matters when
 * they crowd: your home's first, then the towns', the nearer the middle of the picture the sooner, then
 * the sites somebody holds and the one pressed, then free sites. A plate is put up only where its place
 * is on the canvas, and never over another: where its first place is taken it goes to the next it may
 * stand at (a town's name above its square where below is taken), and only where none is free is it
 * left off. Drawn, a plate keeps clear of what must not be covered (you, your trap, the interface over
 * the map): at its next place, or moved aside. A press on a plate is a press on what it names.
 */
import { unit } from "@sequoia-leaf/kit/dom.ts";
import type { Pen } from "@sequoia-leaf/kit/pix.ts";
import { widthOf } from "@sequoia-leaf/kit/text.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { writePlate } from "../figure/plate.ts";
import type { Named, Plate } from "./draw.ts";
import type { Bounds } from "./zoom.ts";

/** Pixels of the game's letters a site is across before its name's plate is put on it. */
export const LABEL_ROOM = 64;

/** Screen pixels to a pixel of the game's letters, as the page writes its signs: a whole number, the interface's unit at the screen's pixel ratio (three quarters of it on a sharp screen). */
export const wordPixels = (dpr: number): number => Math.max(1, Math.round(unit() * dpr * (dpr >= 2 ? 0.75 : 1)));

/** A place a plate's foot may stand at: the middle of its bottom edge. */
export interface Foot {
  readonly x: number;
  readonly y: number;
}

/** A plate that fits: where its foot is on the picture, what it says, gold or cream, what it names, how wide it is, and where else it may stand. */
export interface Placed {
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly gold: boolean;
  readonly of?: Named;
  /** Its width, with its frame, in the picture's pixels (none: worked out where needed). */
  readonly w?: number;
  readonly alts?: readonly Foot[];
}

/** Whether two boxes meet. */
export const meet = (a: Bounds, b: Bounds): boolean => !(a.x1 < b.x0 || a.x0 > b.x1 || a.y1 < b.y0 || a.y0 > b.y1);

/** The box a plate `w` wide takes with its foot at `f`, `px` screen pixels to a pixel of the letters. */
const boxAt = (f: Foot, w: number, px: number): Bounds => ({
  x0: f.x - w / 2 - px,
  y0: f.y - 12 * px - px,
  x1: f.x + w / 2 + px,
  y1: f.y + px,
});

/**
 * The plates that fit on a picture `w` by `h`, the ones that matter most first and, as much, the nearer
 * the picture's middle the sooner, none over another nor over what is `kept` clear (the interface over
 * the map, in the picture's pixels): each at its own foot, else at the first of its others (`alts`) that
 * is on the picture and free; `px` screen pixels to a pixel of the letters.
 */
export function placePlates(
  g: Ctx,
  plates: readonly Plate[],
  px: number,
  w: number,
  h: number,
  kept: readonly Bounds[] = [],
): Placed[] {
  const taken: Bounds[] = [...kept];
  const out: Placed[] = [];
  const far = (p: Plate): number => Math.hypot(p.x - w / 2, p.y - h / 2);
  for (const p of plates.toSorted((a, b) => a.rank - b.rank || far(a) - far(b))) {
    const pw = widthOf(g, p.text, px) + 6 * px;
    const feet = [{ x: p.x, y: p.y }, ...(p.alts ?? [])];
    const at = feet.find(
      (f) => f.x >= 0 && f.y >= 0 && f.x < w && f.y < h && !taken.some((t) => meet(t, boxAt(f, pw, px))),
    );
    if (at === undefined) continue;
    taken.push(boxAt(at, pw, px));
    const alts = feet.filter((f) => f !== at);
    out.push({
      x: at.x,
      y: at.y,
      text: p.text,
      gold: p.gold,
      w: pw,
      alts,
      ...(p.of === undefined ? {} : { of: p.of }),
    });
  }
  return out;
}

/** The box of the plate placed for what `of` names, on its picture; none where it has none. */
export function plateOf(g: Ctx, placed: readonly Placed[], px: number, of: Named): Bounds | null {
  const same = (o: Named | undefined): boolean =>
    o !== undefined &&
    ("town" in o && "town" in of ? o.town === of.town : "site" in o && "site" in of && o.site === of.site);
  const p = placed.find((q) => same(q.of));
  return p === undefined ? null : boxAt(p, p.w ?? widthOf(g, p.text, px) + 6 * px, px);
}

/** The plate a point of the picture is on (the last drawn over the others where they meet); none for none. */
export function plateAt(g: Ctx, placed: readonly Placed[], px: number, x: number, y: number): Placed | null {
  const spot = { x0: x, y0: y, x1: x, y1: y };
  return placed.findLast((p) => meet(boxAt(p, p.w ?? widthOf(g, p.text, px) + 6 * px, px), spot)) ?? null;
}

/**
 * Where a placed plate is drawn, its foot moved by (`dx`, `dy`), clear of `avoid` (the picture's own
 * pixels) and of the plates `drawn` before it: where it was placed, else at the first of its other
 * places that is clear, else moved aside out of what it meets, the shorter way; none where nowhere is
 * clear (a name that matters less waits for room, as in `placePlates`).
 */
export function clearOf(
  p: Placed,
  w: number,
  px: number,
  dx: number,
  dy: number,
  avoid: readonly Bounds[],
  drawn: readonly Bounds[] = [],
  screen = Infinity,
): Foot | null {
  const hitAt = (f: Foot): Bounds | undefined => {
    const b = boxAt(f, w, px);
    return avoid.find((a) => meet(a, b)) ?? drawn.find((a) => meet(a, b));
  };
  const first = { x: p.x + dx, y: p.y + dy };
  if (hitAt(first) === undefined) return first;
  for (const f of p.alts ?? []) {
    const at = { x: f.x + dx, y: f.y + dy };
    if (hitAt(at) === undefined) return at;
  }
  // Aside out of what it meets, the shorter way that stays on the screen (`screen` pixels wide), where that is clear of the plates drawn before it.
  const hit = hitAt(first);
  if (hit === undefined) return first;
  const [left, right] = [hit.x0 - (first.x + w / 2 + 2 * px), hit.x1 - (first.x - w / 2 - 2 * px)];
  const ways = Math.abs(left) < Math.abs(right) ? [left, right] : [right, left];
  const aside = ways
    .map((by) => ({ x: first.x + by, y: first.y }))
    .find((f) => boxAt(f, w, px).x0 >= 0 && boxAt(f, w, px).x1 <= screen);
  return aside !== undefined && hitAt(aside) === undefined ? aside : null;
}

/** A plate's picture, by what it says, gold or cream, and its letters' pixels: made once and kept while few are. */
const PICTURES = new Map<string, HTMLCanvasElement>();
const PICTURES_KEPT = 512;

/** A plate as a picture of its own, its foot's middle at the bottom middle (`writePlate`). */
export function platePicture(text: string, gold: boolean, px: number): HTMLCanvasElement {
  const key = `${px}|${gold ? 1 : 0}|${text}`;
  const had = PICTURES.get(key);
  if (had !== undefined) return had;
  const sizing = makeCanvas(1, 1);
  const [w, h] = [widthOf(sizing.g, text, px) + 6 * px, 12 * px];
  const { c, g } = makeCanvas(w, h);
  writePlate(g, text, Math.round(w / 2), h, 1, px, gold, false);
  if (PICTURES.size >= PICTURES_KEPT) PICTURES.clear();
  PICTURES.set(key, c);
  return c;
}

/** Where each placed plate is drawn (`clearOf`), by the placing, kept with what it was worked out for: the view and what it keeps clear of. */
const DRAWN = new WeakMap<readonly Placed[], { readonly key: string; readonly feet: readonly (Foot | null)[] }>();
/** How many times the plates' places on the screen have been worked out (`drawPlaced`): a test's count. */
export const plateWork = { feet: 0 };

/** Where the plates placed are drawn, the picture's corner at (`dx`, `dy`), clear of `avoid` and of each other; none for one left off. */
function feetOf(
  placed: readonly Placed[],
  px: number,
  dx: number,
  dy: number,
  avoid: readonly Bounds[],
  screen: number,
) {
  plateWork.feet++;
  const drawn: Bounds[] = [];
  return placed.map((p) => {
    const w = platePicture(p.text, p.gold, px).width;
    const at = avoid.length === 0 ? { x: dx + p.x, y: dy + p.y } : clearOf(p, w, px, dx, dy, avoid, drawn, screen);
    if (at !== null) drawn.push(boxAt(at, w, px));
    return at;
  });
}

/**
 * The plates placed on a picture (`placePlates`), drawn over what is drawn there so far, the picture's
 * corner at (`dx`, `dy`) on the screen: over the carts and the people far out, so a name is always read
 * (`map/markers.ts`); clear of what must not be covered (`avoid`, the screen's pixels: you, your trap,
 * the interface over the map, `clearOf`). Where each goes is worked out when the view or what it keeps
 * clear of changes, and drawn from that each frame.
 */
export function drawPlaced(
  g: Pen,
  placed: readonly Placed[],
  px: number,
  dx: number,
  dy: number,
  avoid: readonly Bounds[] = [],
  screen = Infinity,
): void {
  const key = `${px}|${dx}|${dy}|${screen}|${avoid.map((a) => `${a.x0},${a.y0},${a.x1},${a.y1}`).join(";")}`;
  const had = DRAWN.get(placed);
  const feet = had?.key === key ? had.feet : feetOf(placed, px, dx, dy, avoid, screen);
  if (had?.feet !== feet) DRAWN.set(placed, { key, feet });
  placed.forEach((p, i) => {
    const at = feet[i];
    if (at === null || at === undefined) return;
    const pic = platePicture(p.text, p.gold, px);
    g.pic(pic, Math.round(at.x - pic.width / 2), Math.round(at.y - pic.height));
  });
}

/** Writes the plates that fit on a canvas, the ones that matter most first; `px` screen pixels to a pixel of the letters. */
export function writePlates(g: Ctx, plates: readonly Plate[], px: number): void {
  for (const p of placePlates(g, plates, px, g.canvas.width, g.canvas.height))
    writePlate(g, p.text, p.x, p.y, 1, px, p.gold);
}
