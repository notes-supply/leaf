/**
 * The map's names on plates, in the game's manner (`figure/plate.ts`) and at the page's own scale for
 * words (`wordPixels`: as the yard's signs are written), thinned out by how much each matters when
 * they crowd (`Plate.rank`: your home's first, then the capital's and the other towns', then the sites
 * somebody holds and the one pressed, then free sites). A place's name stands touching its mark (the
 * owner's call, 12-08): under it, over it, or beside it, a pixel of the letters from it, never further;
 * where none of those is free it is left off and its mark still shows. No name stands over a mark or
 * another name, and where one goes is decided by the place and the rung alone, so a pan places it the
 * same. Drawn, a name that would cover what must not be covered (you, your trap, the interface over the
 * map) is left off, never moved; a press on a name drawn is a press on what it names.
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

/** A plate that fits: where its foot is on the picture, what it says, gold or cream, what it names, and how wide it is. */
export interface Placed {
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly gold: boolean;
  readonly of?: Named;
  /** Its width, with its frame, in the picture's pixels (none: worked out where needed). */
  readonly w?: number;
}

/**
 * How much each town's name matters (the owner's call, 12-08; `Plate.rank`): after your home's (-1), the
 * capital's, then the towns where you hold an outpost (`ours`), then the rest, each lot by nearness to
 * your home (`home`, in tiles). Every town but the capital takes outposts, so the towns where you may take
 * one are all the rest or none: no lot of their own. By your home, not by the view's middle, which moves
 * with every pan: where a name stands is the place's and the rung's alone.
 */
export function townRanks(
  home: { readonly x: number; readonly y: number },
  ours: ReadonlySet<number | undefined>,
): (q: { readonly id?: number; readonly x: number; readonly y: number; readonly capital: boolean }) => number {
  // Nearness within its lot: never as much as a lot's step (a country is under 100,000 tiles across).
  return (q) => (q.capital ? 0 : ours.has(q.id) ? 0.25 : 0.5) + Math.hypot(q.x - home.x, q.y - home.y) * 1e-7;
}

/** What your home's plate says on the map (the owner's call, 12-08): no more, so it stands by its mark on any screen; its site's name is on its card and on the bar. */
export const HOME_PLATE = "Your home";

/** Your home's plate, before all others (-1), touching its mark: your home's at `at`, with your marker that stands on it (`reach`), or its site where that is larger on the picture (`half`, its half size there); naming your home's site, where known. */
export function homePlate(
  at: Foot,
  half: { readonly w: number; readonly h: number },
  reach: number,
  site?: number,
): Plate {
  const [hw, hh] = [Math.max(reach, half.w), Math.max(reach, half.h)];
  const mark = { x0: at.x - hw, y0: at.y - hh, x1: at.x + hw, y1: at.y + hh };
  return {
    x: at.x,
    y: at.y,
    text: HOME_PLATE,
    gold: true,
    rank: -1,
    mark,
    ...(site === undefined ? {} : { of: { site } }),
  };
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
 * The places a plate `pw` wide may stand at, first to last: touching its place's mark (`Plate.mark`),
 * under it, over it, then beside it to the right and to the left, a pixel of the letters from it (`px`);
 * a plate with no mark (a site's, on the site) at its own foot alone.
 */
function feetOf(p: Plate, pw: number, px: number, m: Bounds | undefined = p.mark): Foot[] {
  if (m === undefined) return [{ x: p.x, y: p.y }];
  const [cx, cy] = [(m.x0 + m.x1) / 2, (m.y0 + m.y1) / 2];
  return [
    { x: cx, y: m.y1 + 14 * px },
    { x: cx, y: m.y0 - 2 * px },
    { x: m.x1 + 2 * px + pw / 2, y: cy + 6 * px },
    { x: m.x0 - 2 * px - pw / 2, y: cy + 6 * px },
  ];
}

/** A mark with the marks it meets, and those they meet: one box round them all, which the names of each stand touching (your home's mark on the capital's, far out). */
function together(mark: Bounds, marks: readonly Bounds[]): Bounds {
  let box = mark;
  for (let grew = true; grew;) {
    grew = false;
    for (const m of marks)
      if (meet(m, box) && (m.x0 < box.x0 || m.y0 < box.y0 || m.x1 > box.x1 || m.y1 > box.y1)) {
        box = {
          x0: Math.min(box.x0, m.x0),
          y0: Math.min(box.y0, m.y0),
          x1: Math.max(box.x1, m.x1),
          y1: Math.max(box.y1, m.y1),
        };
        grew = true;
      }
  }
  return box;
}

/**
 * The plates that fit, the ones that matter most first (`rank`) and, as much, by where they stand on the
 * map (top to bottom, then left to right, which a pan does not change): each at the first of its places
 * (`feetOf`) clear of the marks and of the plates placed before it, on the picture or off it (so where a
 * name stands never turns on the picture's edges: every town's is asked for, `draw.ts`); `px` screen
 * pixels to a pixel of the letters.
 */
export function placePlates(g: Ctx, plates: readonly Plate[], px: number): Placed[] {
  // No name over a place's mark, its own or another's.
  const marks = plates.flatMap((p) => (p.mark === undefined ? [] : [p.mark]));
  const taken: Bounds[] = [...marks];
  const out: Placed[] = [];
  for (const p of plates.toSorted((a, b) => a.rank - b.rank || a.y - b.y || a.x - b.x)) {
    const pw = widthOf(g, p.text, px) + 6 * px;
    const mark = p.mark === undefined ? undefined : together(p.mark, marks);
    const at = feetOf(p, pw, px, mark).find((f) => !taken.some((t) => meet(t, boxAt(f, pw, px))));
    if (at === undefined) continue;
    taken.push(boxAt(at, pw, px));
    out.push({ x: at.x, y: at.y, text: p.text, gold: p.gold, w: pw, ...(p.of === undefined ? {} : { of: p.of }) });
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

/** Where each placed plate is drawn (`feetOn`), by the placing, kept with what it was worked out for: the view and what it keeps clear of. */
const DRAWN = new WeakMap<readonly Placed[], { readonly key: string; readonly feet: readonly (Foot | null)[] }>();
/** How many times the plates' places on the screen have been worked out (`drawPlaced`): a test's count. */
export const plateWork = { feet: 0 };

/**
 * Where the plates placed stand on the screen, the picture's corner at (`dx`, `dy`): where each was placed,
 * or none for one that would cover what is in `avoid`, or that the screen's edge (`edge`, its size; none
 * while the view pans) would cut.
 */
function feetOn(
  placed: readonly Placed[],
  px: number,
  dx: number,
  dy: number,
  avoid: readonly Bounds[],
  edge: Size | null,
) {
  plateWork.feet++;
  return placed.map((p) => {
    const at = { x: dx + p.x, y: dy + p.y };
    // The box it was placed with: what a press finds it by (`plateAt`).
    const b = boxAt(at, p.w ?? platePicture(p.text, p.gold, px).width, px);
    const cut = edge !== null && (b.x0 < 0 || b.y0 < 0 || b.x1 > edge.w || b.y1 > edge.h);
    return cut || avoid.some((a) => meet(a, b)) ? null : at;
  });
}

/** A screen's size, in its own pixels. */
interface Size {
  readonly w: number;
  readonly h: number;
}

/**
 * The plates placed on a picture (`placePlates`), drawn over what is drawn there so far, the picture's
 * corner at (`dx`, `dy`) on the screen: over the carts and the people far out, so a name is always read
 * (`map/markers.ts`); each where it was placed, or not at all where it would cover what must not be
 * covered (`avoid`, the screen's pixels: you, your trap, the interface over the map), or, with the view
 * still (`edge`, the screen's size), where the screen's edge would cut it: whole or not at all (the
 * owner's call, 12-08); while the view pans, a name slides off as a map's does. Worked out when the view
 * or what it keeps clear of changes, and drawn from that each frame. Gives where each stands, none for
 * one left off: what a press on a name finds (`ahead.ts`).
 */
export function drawPlaced(
  g: Pen,
  placed: readonly Placed[],
  px: number,
  dx: number,
  dy: number,
  avoid: readonly Bounds[] = [],
  edge: Size | null = null,
): readonly (Foot | null)[] {
  const key = `${px}|${dx}|${dy}|${edge === null ? "" : `${edge.w}x${edge.h}`}|${avoid.map((a) => `${a.x0},${a.y0},${a.x1},${a.y1}`).join(";")}`;
  const had = DRAWN.get(placed);
  const feet = had?.key === key ? had.feet : feetOn(placed, px, dx, dy, avoid, edge);
  if (had?.feet !== feet) DRAWN.set(placed, { key, feet });
  placed.forEach((p, i) => {
    const at = feet[i];
    if (at === null || at === undefined) return;
    const pic = platePicture(p.text, p.gold, px);
    g.pic(pic, Math.round(at.x - pic.width / 2), Math.round(at.y - pic.height));
  });
  return feet;
}

/** Writes the plates that fit on a canvas, the ones that matter most first; `px` screen pixels to a pixel of the letters. */
export function writePlates(g: Ctx, plates: readonly Plate[], px: number): void {
  for (const p of placePlates(g, plates, px)) writePlate(g, p.text, p.x, p.y, 1, px, p.gold);
}
