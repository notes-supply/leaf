/**
 * The yard's ground on the painter: made by the card a part at a time and kept where the painter has
 * one (`ShaderGround`), else made from its art on the CPU a part at a time as it comes into view
 * (`MadeGround`), and who has cleared what (`Hands`).
 */
import type { Land, Plot } from "@sequoia-leaf/factory";
import { aheadUntil } from "@sequoia-leaf/kit/pace.ts";
import type { Layer, Painter, Sheet } from "@sequoia-leaf/kit/painter.ts";
import { report } from "@sequoia-leaf/kit/report.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "./art/belts.ts";
import { type Ground, groundBounds } from "./art/ground.ts";
import { groundCache } from "./ground-cache.ts";
import type { Box, Cleared } from "./ground-source.ts";
import { type IBox, type Lane, laneMoved } from "./lane.ts";
import type { Sign } from "./layout.ts";
import { drawingFor } from "./resolution.ts";
import { shapes } from "./shapes.ts";
import { lap } from "./spent.ts";
import { YardFloor } from "./view/yard-ground.ts";

// At one backing pixel per art pixel the kept floor and the dusk are ordinary whole sheets.
export const plainFloor = (p: Painter): boolean => p.scale === 1 && drawingFor(p.renderer).sheets;

/** How fast a plot's undergrowth comes down, in art pixels a second from where it began (`S.clearing`), and at the least how far it goes. */
export const CLEARS = { speed: 260, reach: 420 } as const;

/** Whose the land is this frame: the plots cleared, those being cleared, and all of it as one line. */
export interface Hands {
  readonly cleared: Cleared;
  readonly clearing: readonly number[];
  readonly whose: string;
}

/** Whose the land is, for a land of `plots` plots: `cleared` those cleared, and `clearing` those being cleared. */
export function handsOf(plots: number, cleared: Cleared, clearing: readonly number[] = []): Hands {
  let whose = "";
  for (let n = 0; n < plots; n++) whose += clearing.includes(n) ? "2" : cleared(n) ? "1" : "0";
  return { cleared, clearing, whose };
}

// The layout replaces this array when ownership changes. A clearing can change the floor with the same array.
const settled = new WeakMap<readonly boolean[], Hands>();

/**
 * Whose the land is this frame, from the yard's layout and the plots being cleared (`S.clearing`).
 * A clearing is drawn only while its plot is the yard's: one that is not (Leaf refused the purchase
 * and put it back) stops at once, and is taken out of `clearing`.
 */
export function handsNow(
  L: { readonly owned: readonly boolean[]; readonly signs: readonly Sign[]; readonly yard: { readonly land: Land } },
  clearing: Map<Plot, unknown>,
): Hands {
  const { plots } = L.yard.land;
  const { owned } = L;
  if (clearing.size === 0) {
    let hands = settled.get(owned);
    if (!hands) settled.set(owned, (hands = handsOf(plots.length, (n) => owned[n] === true)));
    return hands;
  }
  const now: number[] = [];
  plots.forEach(({ plot }, n) => {
    if (!clearing.has(plot)) return;
    if (owned[n]) now.push(n);
    else clearing.delete(plot);
  });
  return handsOf(plots.length, (n) => owned[n] === true && !now.includes(n), now);
}

interface Part extends Box {
  readonly sheet: Sheet;
  readonly entry: ReturnType<typeof groundCache.keep>;
}

interface FloorPaint {
  canvas: ReturnType<typeof makeCanvas> | null;
  current: { key: string; whose: string; rows: ReturnType<Ground["painting"]> } | null;
  near: { at: string; due: Box[] } | null;
  until: number;
  started: boolean;
}

/** How large a part of the ground made whole is, in art pixels: a view makes the few it shows as they come into it. */
const PART = 128;

/**
 * The yard's floor made on the CPU from its art (`Ground.painting`), a part at a time as it comes
 * into view, and over it what stands on it (`Ground.drawThings`). Its callers: the 2D painter, a card
 * whose largest texture is smaller than the ground (`madeFor`), and the card until its floor is ready
 * (`ShaderGround`).
 */
export class MadeGround implements GroundOnCard {
  readonly #src: Ground;
  readonly #p: Painter;
  /** The parts made for each of the last two lines of whose the land is (now, and with what is being cleared cleared), by their corner. */
  readonly #made = new Map<string, Map<string, Part>>();
  /** The lane the parts were made with: where it moves, the parts it touched are made again (`#laneNow`). */
  #lane: Lane | null = null;
  #paint: FloorPaint | null = null;

  constructor(src: Ground, p: Painter) {
    this.#src = src;
    this.#p = p;
  }

  get memory() {
    let floorSheets = 0;
    let floorBytes = 0;
    for (const parts of this.#made.values()) {
      floorSheets += parts.size;
      for (const part of parts.values()) floorBytes += part.w * part.h * 4;
    }
    return { floorSheets, floorBytes, cpuFloor: 1 };
  }

  // The card also owns a stand-in. Allocate nothing for it until it is used.
  get #work(): FloorPaint {
    return (this.#paint ??= { canvas: null, current: null, near: null, until: 0, started: false });
  }

  /** The part of the ground a frame of `view` (the page's art pixels) reads (`readBy`), laid at the picture's corner. */
  lay(view: Box, hands: Hands): void {
    this.layFloor(view, hands);
    lap("cpu floor");
    const work = this.#work;
    if (hands.clearing.length || this.#p.behind || performance.now() >= work.until) return;
    // The forest at the door gives way to the site. Keep spare sheets on the ground we stay on.
    if (this.#p.webgl && !this.#src.sited && this.#src.land.id !== undefined) return;
    this.#wider(view, hands, work);
    lap("wider floor");
  }

  /** One sheet in spare time towards the widest near view. Keep only the list of boxes here.
   * Finished sheets use the same allowance and eviction order as a pan. */
  #wider(view: Box, hands: Hands, work: FloorPaint): void {
    const { until } = work;
    const b = this.#src.bounds;
    const { width: w, height: h } = this.#p.canvas;
    const cx = PART * Math.round((view.x + view.w / 2) / PART);
    const cy = PART * Math.round((view.y + view.h / 2) / PART);
    const at = `${cx},${cy},${w},${h},${hands.whose}`;
    const parts = this.#partsFor(hands);
    if (work.near?.at !== at) {
      const box = { x: cx - w / 2, y: cy - h / 2, w, h };
      work.near = { at, due: this.#due(box, parts).toReversed() };
    }
    const due = work.near.due;
    const p = due.at(-1);
    if (!p || performance.now() >= until) return;
    const key = keyOf(p);
    if (!parts.has(key)) {
      const part = this.#make(p.x, p.y, b, hands, until);
      if (!part) return;
      parts.set(key, part);
    }
    due.pop();
  }

  /** One allowance for the ground, its pictures and all the plots clearing over it. */
  layFloor(view: Box, hands: Hands, until = aheadUntil(performance.now())): void {
    const work = this.#work;
    work.started = false;
    work.until = until;
    const box = readBy(view);
    this.#forgetCleared(hands);
    this.#lay(box, box, hands);
  }

  ahead(view: Box, hands: Hands, until: number): boolean {
    const box = readBy(view);
    this.#forgetCleared(hands);
    const b = this.#src.bounds;
    const parts = this.#partsFor(hands);
    for (const [k, p] of this.#due(box, parts).entries()) {
      if (k > 0 && performance.now() > until) return false;
      const part = this.#make(p.x, p.y, b, hands, until);
      if (!part) return false;
      parts.set(keyOf(p), part);
    }
    return true;
  }

  /** The floor's parts in `view` not made yet, nearest the middle first. */
  #due(view: Box, parts: Map<string, Part>): Box[] {
    const [cx, cy] = [view.x + view.w / 2, view.y + view.h / 2];
    const far = (p: Box): number => Math.hypot(p.x + p.w / 2 - cx, p.y + p.h / 2 - cy);
    return partsIn(view, this.#src.bounds, PART)
      .filter((p) => !parts.has(keyOf(p)))
      .toSorted((p, q) => far(p) - far(q));
  }

  /** The `n`th plot as it is once cleared, over the ground in view (the clearing's disc clips it). */
  layClearing(view: Box, land: Land, n: number, hands: Hands): void {
    const next = handsOf(land.plots.length, (k) => k === n || hands.cleared(k));
    for (const r of shapes(land)[n]?.rects ?? [])
      this.#lay({ x: r.x * TILE, y: r.y * TILE, w: r.w * TILE, h: r.h * TILE }, readBy(view), next);
  }

  drop(): void {
    this.#paint = null;
    // A Map goes on past what is deleted from it as it is walked.
    for (const whose of this.#made.keys()) this.#forget(whose);
  }

  #forgetCleared(hands: Hands): void {
    if (hands.clearing.length === 0 && (this.#made.size > 1 || !this.#made.has(hands.whose)))
      for (const whose of this.#made.keys()) if (whose !== hands.whose) this.#forget(whose);
  }

  /** The parts made for one line of whose the land is, let go with their sheets: one emptied (the card lost) or no longer kept. */
  #forget(whose: string): void {
    const parts = this.#made.get(whose);
    if (this.#paint) {
      this.#paint.near = null;
      if (this.#paint.current?.whose === whose) this.#paint.current = null;
    }
    this.#made.delete(whose);
    if (parts) for (const part of parts.values()) part.entry.drop();
  }

  /** Lays what of the ground lies in `box` and in `view`, at its place in `view`, each part made the first time it is wanted. */
  #lay(box: Box, view: Box, hands: Hands): void {
    const b = this.#src.bounds;
    const x0 = Math.max(box.x, view.x, b.x);
    const y0 = Math.max(box.y, view.y, b.y);
    const x1 = Math.min(box.x + box.w, view.x + view.w, b.x + b.w);
    const y1 = Math.min(box.y + box.h, view.y + view.h, b.y + b.h);
    if (x1 <= x0 || y1 <= y0) return;
    const parts = this.#partsFor(hands);
    const work = this.#work;
    for (let y = b.y + Math.floor((y0 - b.y) / PART) * PART; y < y1; y += PART)
      for (let x = b.x + Math.floor((x0 - b.x) / PART) * PART; x < x1; x += PART) {
        const key = `${x},${y}`;
        let part = parts.get(key);
        // Even a frame spent on cached sheets gets one strip or picture closer.
        if (!part && (!work.started || performance.now() < work.until)) {
          work.started = true;
          part = this.#make(x, y, b, hands, work.until);
          if (part) parts.set(key, part);
        }
        if (!part) {
          this.#rough(Math.max(x, x0), Math.max(y, y0), Math.min(x + PART, x1), Math.min(y + PART, y1), view, hands);
          continue;
        }
        part.entry.touch();
        this.#from(part, box, view);
      }
  }

  /** Lays what of `part` lies in `box`, at its place in `view`. */
  #from(part: Part, box: Box, view: Box): void {
    const x0 = Math.max(box.x, view.x, part.x);
    const y0 = Math.max(box.y, view.y, part.y);
    const x1 = Math.min(box.x + box.w, view.x + view.w, part.x + part.w);
    const y1 = Math.min(box.y + box.h, view.y + view.h, part.y + part.h);
    if (x1 > x0 && y1 > y0)
      this.#p.from(part.sheet, x0 - part.x, y0 - part.y, x1 - x0, y1 - y0, x0 - view.x, y0 - view.y);
  }

  /** A jump may expose hundreds of sheets. Use each tile's flat colour until its own sheet is done.
   * Merge a run of like tiles. Unclaimed land on a site lets the country underneath show through. */
  #rough(x0: number, y0: number, x1: number, y1: number, view: Box, hands: Hands): void {
    for (let y = y0; y < y1;) {
      const ty = Math.floor(y / TILE);
      const bottom = Math.min(y1, (ty + 1) * TILE);
      let start = x0;
      let colour = this.#src.rough(Math.floor(x0 / TILE), ty, hands.cleared);
      for (let tx = Math.floor(x0 / TILE) + 1; tx * TILE < x1; tx++) {
        const next = this.#src.rough(tx, ty, hands.cleared);
        if (next === colour) continue;
        if (colour) this.#p.rect(start - view.x, y - view.y, tx * TILE - start, bottom - y, colour);
        start = tx * TILE;
        colour = next;
      }
      if (colour) this.#p.rect(start - view.x, y - view.y, x1 - start, bottom - y, colour);
      y = bottom;
    }
  }

  #make(x: number, y: number, b: Box, hands: Hands, until: number): Part | undefined {
    const box = { x, y, w: Math.min(PART, b.x + b.w - x), h: Math.min(PART, b.y + b.h - y) };
    // Sheet.put copies the pixels. Repaint the same scratch canvas on the next miss.
    const work = this.#work;
    if (work.canvas?.c.width !== box.w || work.canvas.c.height !== box.h) work.canvas = makeCanvas(box.w, box.h);
    const { c, g } = work.canvas;
    const whose = hands.whose;
    const key = keyOf(box);
    if (work.current?.key !== key || work.current.whose !== whose)
      work.current = { key, whose, rows: this.#src.painting(g, box, hands.cleared) };
    // Keep at most one unfinished sheet, on the same scratch canvas. Only whole sheets reach the card.
    for (let row = 1; !work.current.rows.next().done; row++)
      if (row % 8 === 0 && performance.now() >= until) return undefined;
    // Finish art on the same schedule as the pixels. Only a complete picture is
    // drawn into the sheet, once. A later pan needs no new work on its deposits.
    if (!this.#src.drawThings(NOWHERE, box, hands.cleared, until)) return undefined;
    this.#src.drawThings(
      {
        part: (picture, sx, sy, w, h, dx, dy) => g.drawImage(picture, sx, sy, w, h, dx, dy, w, h),
      },
      box,
      hands.cleared,
    );
    work.current = null;
    const sheet = this.#p.sheet(box.w, box.h, () => this.#forget(whose));
    sheet.put(c, 0, 0);
    const entry = groundCache.keep(box.w * box.h * 4, () => {
      this.#made.get(whose)?.delete(key);
      this.#p.drop(sheet);
    });
    return { ...box, sheet, entry };
  }

  /** The parts the lane touched since they were made let go, to be made again with it as it is now. */
  #laneNow(): void {
    const now = this.#src.lane;
    if (now === this.#lane) return;
    const moved = laneMoved(this.#lane, now);
    this.#lane = now;
    if (moved === null) return;
    if (this.#paint) {
      this.#paint.current = null;
      this.#paint.near = null;
    }
    for (const parts of this.#made.values())
      for (const part of parts.values()) if (meets(part, moved)) part.entry.drop();
  }

  #partsFor(hands: Hands): Map<string, Part> {
    this.#laneNow();
    const had = this.#made.get(hands.whose);
    if (had) return had;
    // Two kept: the ground now, and the ground with a plot being cleared cleared.
    for (const whose of this.#made.keys()) if (this.#made.size >= 2) this.#forget(whose);
    const parts = new Map<string, Part>();
    this.#made.set(hands.whose, parts);
    return parts;
  }
}

/** The ground under the yard, whichever way it is drawn: on the card by its shader, or made on the CPU (the 2D painter). */
export interface GroundOnCard {
  /** The CPU backing sheets, whether in use or standing in during compilation. */
  readonly memory: { floorSheets: number; floorBytes: number; cpuFloor: number };
  /** Off-screen work only. Called before drawing the country underneath the yard. */
  prepare?(view: Box, hands: Hands): void;
  lay(view: Box, hands: Hands): void;
  /**
   * Makes what a frame of `view` lays and has not made yet, while `until` lasts (a part at least), and
   * says whether all of it is: the floor, and the pictures that stand on it. The first frame of the
   * page waits for it (`drawYard`), so that no frame makes a screen of it at once.
   */
  ahead(view: Box, hands: Hands, until: number): boolean;
  layClearing(view: Box, land: Land, n: number, hands: Hands): void;
  drop(next?: GroundOnCard): void;
}

/** How large a part of the floor is made on the card at a time, in art pixels. */
const CELL = 256;

/** Whether two boxes meet. */
const meets = (a: Box, b: IBox): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** What the floor shows: which plots are cleared (one being cleared is not yet). */
const lineOf = (hands: Hands): string => hands.whose.replaceAll("2", "0");

/** Whose the land is with the `n`th plot cleared too: what a clearing opens onto. */
const clearedToo = (land: Land, n: number, hands: Hands): Hands =>
  handsOf(land.plots.length, (k) => k === n || hands.cleared(k));

/**
 * The art pixels a frame of `view` reads: its picture's origin (`Painter.origin`, a fraction of an
 * art pixel, from 0 up to 1) puts up to one more past its right and bottom edges.
 */
export const readBy = (view: Box): Box => ({ x: view.x, y: view.y, w: view.w + 1, h: view.h + 1 });

/**
 * The single nearest incomplete part in the one-cell margin round `box`, or null when every part
 * in that ring is done. Callers ensure `due` is already false for visible parts so only margin
 * parts match and land outside the ring is never touched.
 */
export function nextAhead(box: Box, bounds: Box, due: (part: Box) => boolean): Box | null {
  const margin: Box = { x: box.x - CELL, y: box.y - CELL, w: box.w + CELL * 2, h: box.h + CELL * 2 };
  const [cx, cy] = [box.x + box.w / 2, box.y + box.h / 2];
  let best: Box | null = null;
  let bestDist = Infinity;
  for (const p of partsIn(margin, bounds)) {
    if (!due(p)) continue;
    const d = Math.hypot(p.x + p.w / 2 - cx, p.y + p.h / 2 - cy);
    if (d < bestDist) [bestDist, best] = [d, p];
  }
  return best;
}

/** The parts of a ground within `bounds` that meet `box`: `side` art pixels a side from the ground's corner, smaller at its far edges. */
export function partsIn(box: Box, bounds: Box, side = CELL): Box[] {
  const out: Box[] = [];
  const [x1, y1] = [Math.min(box.x + box.w, bounds.x + bounds.w), Math.min(box.y + box.h, bounds.y + bounds.h)];
  for (let y = bounds.y + Math.max(0, Math.floor((box.y - bounds.y) / side)) * side; y < y1; y += side)
    for (let x = bounds.x + Math.max(0, Math.floor((box.x - bounds.x) / side)) * side; x < x1; x += side)
      out.push({ x, y, w: Math.min(side, bounds.x + bounds.w - x), h: Math.min(side, bounds.y + bounds.h - y) });
  return out;
}

/** The shader reads absolute art pixels. Draw adjacent new parts together, leaving
 * the gaps alone: a part already drawn can have trees and buildings over it. */
export function floorRects(parts: readonly Box[]): readonly Box[] {
  if (parts.length < 2) return parts;
  const rows: Box[] = [];
  for (const p of parts) {
    const r = rows.at(-1);
    if (r && r.y === p.y && r.h === p.h && r.x + r.w === p.x) rows[rows.length - 1] = { ...r, w: r.w + p.w };
    else rows.push(p);
  }
  const rects: Box[] = [];
  for (const row of rows) {
    const r = rects.at(-1);
    if (r && r.x === row.x && r.w === row.w && r.y + r.h === row.y) rects[rects.length - 1] = { ...r, h: r.h + row.h };
    else rects.push(row);
  }
  return rects;
}

/** The floor made on the card as one line of whose the land is: a layer as large as the ground, and the parts of it made. */
interface Made {
  readonly layer: Layer;
  /** The backing size can still include the forest margin after the country arrives. */
  readonly w: number;
  readonly h: number;
  checked: boolean;
  readonly parts: Set<string>;
  /** The parts whose floor is made but not yet the pictures that stand on it. */
  readonly bare: Set<string>;
  /** The lane its parts were made with: where it moves, the parts it touched are made again, over what they held. */
  lane: Lane | null;
}

/**
 * How long a frame may spend making the pictures that stand on the floor (trees, ferns, flowers, what
 * lies in the ground), in milliseconds: their first making is the CPU's, the most a frame of a large
 * yard meets (260 ms with the CPU four times slower). Parts past it wait for the next frames, their floor there.
 */
const THINGS_MS = 4;

const keyOf = (part: Box): string => `${part.x},${part.y}`;

/** A painter that draws nothing: the pictures that stand on the floor made, nothing laid. */
const NOWHERE = { part: (): void => undefined };

/**
 * The yard's floor made by the card's shader (`view/yard-ground.ts`) into a layer as large as the
 * ground, a part at a time the first time the part is in view, with what stands on it
 * (`Ground.drawThings`), and kept: a frame draws the layer, each screen pixel the art pixel the shader
 * would have made for it, and the floor is made again only when plots change hands. Nothing on the
 * floor moves, so a frame costs one textured quad on any card, a software renderer's among them. Until
 * the card has the shader ready, the floor made on the CPU stands in (the two match to the pixel but
 * a few), so that no frame waits for a compile; if it never comes ready, the stand-in stays.
 */
export class ShaderGround implements GroundOnCard {
  readonly #src: Ground;
  readonly #p: Painter;
  readonly #floor: YardFloor;
  readonly #made: MadeGround;
  /** The floor made, by what it shows (`lineOf`); and layers let go of, to be used again. */
  readonly #lines = new Map<string, Made>();
  readonly #spare: Layer[] = [];
  /** Which making of the shader the floor was made by: a card lost and restored lost it. */
  #by = -1;
  /** Whether this frame's floor is the one made on the card (else the stand-in). */
  #onCard = false;

  get memory() {
    return { ...this.#made.memory, cpuFloor: Number(!this.#onCard) };
  }

  constructor(src: Ground, p: Painter) {
    this.#src = src;
    this.#p = p;
    this.#floor = floorOn(p);
    this.#made = new MadeGround(src, p);
  }

  prepare(view: Box, hands: Hands): void {
    let ready = false;
    this.#p.custom((gl) => {
      ready = this.#floor.ready(gl);
    });
    lap("floor ready");
    if (!ready && this.#floor.never) takeOpening(this.#p);
    if (ready && this.#by !== this.#floor.makings) this.drop();
    this.#by = this.#floor.makings;
    const land = this.#src.land;
    const lines = [hands, ...hands.clearing.map((n) => clearedToo(land, n, hands))];
    const shown = new Set(lines.map(lineOf));
    for (const [line, made] of this.#lines) {
      if (shown.has(line)) continue;
      // Repaint a retired layer if a different set of plots needs one. A clearing still
      // on screen keeps both its pictures until the disc has opened all the way.
      const need = ready && made.checked ? [...shown].find((key) => !this.#lines.has(key)) : undefined;
      if (need === undefined) this.#forget(line);
      else {
        this.#lines.delete(line);
        this.#reuse(need, made);
      }
    }
    // A clearing's floor too, now: under its disc (`layClearing`) it would be made clipped.
    const t0 = performance.now();
    let made = 0;
    let failed = false;
    for (const l of lines) {
      const n = ready ? this.#make(readBy(view), l, t0 + THINGS_MS, l === hands) : 0;
      failed ||= n < 0;
      made += Math.max(0, n);
    }
    // Not made, the floor on the CPU stands in: a frame never shows the ground missing.
    this.#onCard = ready && !failed;
    if (!this.#onCard) {
      for (const line of this.#lines.keys()) this.#forget(line);
      return;
    }
    this.#made.drop();
    if (made > 0) this.#p.custom((gl) => this.#floor.baked(gl, made, performance.now() - t0));
    if (made > 0) lap("floor fence");
  }

  lay(view: Box, hands: Hands): void {
    if (!this.#onCard) {
      this.#made.layFloor(view, hands);
      lap("cpu floor");
      return;
    }
    this.#draw(view, hands);
  }

  /**
   * With the shader ready nothing waits: the card makes the floor's parts in view at once (`prepare`). Until
   * then, the stand-in's, where the card can say it is still compiling; where it cannot (Firefox), the
   * shader is waited for alone: a frame shown, or a picture given to the card, waits for the link.
   */
  ahead(view: Box, hands: Hands, until: number): boolean {
    let ready = false;
    this.#p.custom((gl) => {
      ready = this.#floor.ready(gl);
    });
    lap("floor ready");
    return ready || (this.#floor.parallel && this.#made.ahead(view, hands, until));
  }

  /** The `n`th plot cleared, over the floor in view, inside the clearing's disc (`Painter.disc`, set by the scene). */
  layClearing(view: Box, land: Land, n: number, hands: Hands): void {
    if (this.#onCard) this.#draw(view, clearedToo(land, n, hands), true);
    else this.#made.layClearing(view, land, n, hands);
  }

  drop(next?: GroundOnCard): void {
    this.#made.drop();
    // The checked framebuffer belongs to this painter, even when changing yards.
    // Asking the card about a new one would wait for the entire map draw.
    if (
      next instanceof ShaderGround &&
      next.#p === this.#p &&
      this.#by === this.#floor.makings &&
      next.#lines.size === 0
    ) {
      const b = next.#src.bounds;
      for (const [line, made] of this.#lines) {
        if (!made.checked || made.w < b.w || made.h < b.h) continue;
        this.#lines.delete(line);
        next.#reuse(line, made);
        next.#by = this.#by;
        break;
      }
    }
    for (const layer of this.#spare) layer.release();
    for (const line of this.#lines.keys()) this.#forget(line);
  }

  /** Keep only the storage. The next draw clears the entire layer before making any parts. */
  #reuse(line: string, made: Made): void {
    made.parts.clear();
    made.bare.clear();
    made.lane = this.#src.lane;
    this.#lines.set(line, made);
  }

  #forget(line: string): void {
    const made = this.#lines.get(line);
    this.#lines.delete(line);
    made?.layer.release();
    if (made) this.#spare.push(made.layer);
  }

  /**
   * Makes the floor as `hands` has it: each part that meets `box` not made yet at once (the card's work),
   * and over them the pictures that stand on the floor, those in `box` first, then (`ahead`) the rest of
   * the ground nearest first, while the frame's time for them lasts (`until`), one at least. How many
   * parts were made, or -1 if the card made none.
   */
  #make(box: Box, hands: Hands, until: number, ahead: boolean): number {
    const line = lineOf(hands);
    const b = this.#src.bounds;
    const had = this.#lines.get(line);
    const first = had ? undefined : takeOpening(this.#p, b);
    const made = had ?? {
      layer: first?.layer ?? this.#spare.pop() ?? this.#p.layer(),
      w: first?.w ?? b.w,
      h: first?.h ?? b.h,
      checked: first !== undefined,
      parts: new Set<string>(),
      bare: new Set<string>(),
      lane: this.#src.lane,
    };
    this.#lines.set(line, made);
    if (made.lane !== this.#src.lane) {
      const moved = laneMoved(made.lane, this.#src.lane);
      made.lane = this.#src.lane;
      if (moved !== null)
        for (const part of partsIn(moved, b)) {
          made.parts.delete(keyOf(part));
          made.bare.delete(keyOf(part));
        }
    }
    const due = (part: Box): boolean => !made.parts.has(keyOf(part)) || made.bare.has(keyOf(part));
    const seen = partsIn(box, b);
    const queue = seen.filter(due);
    // Speculative work runs only once visible parts are complete and the card is not behind, one margin part at most.
    if (ahead && seen.length > 0 && queue.length === 0 && this.#p.behind !== true) {
      const next = nextAhead(box, b, due);
      if (next) queue.push(next);
    }
    if (queue.length === 0) return 0;
    // Cleared once, when it is first drawn into; after that each part is drawn over what is kept.
    const kept = made.parts.size > 0;
    made.layer.begin(made.w, made.h, kept ? null : undefined);
    lap("floor layer");
    const floor = (part: Box): boolean => {
      let drawn = false;
      this.#p.custom((card, frame) => {
        // WebGL2 promises textures 2048 a side, and a guild's land with its margins is wider: a card may refuse it.
        if (!made.checked) {
          made.checked = card.checkFramebufferStatus(card.FRAMEBUFFER) === card.FRAMEBUFFER_COMPLETE;
          if (!made.checked) this.#floor.onCpu ??= `the card could not keep the ground (${b.w}×${b.h}) in one texture`;
          lap("floor check");
        }
        drawn =
          this.#floor.onCpu === null &&
          this.#floor.draw(
            card,
            frame,
            this.#src.land,
            { cleared: hands.cleared, whose: line, sited: this.#src.sited, lane: made.lane, wipe: kept },
            b.x,
            b.y,
            part,
          );
      });
      return drawn;
    };
    // The queue holds visible parts or one margin part. Keep the original cells
    // for invalidation and for the art that goes on top, even on a single draw.
    const fresh = queue.filter((part) => !made.parts.has(keyOf(part)));
    for (const rect of floorRects(fresh)) if (!floor(rect)) return this.#unmade(made);
    for (const part of fresh) {
      made.parts.add(keyOf(part));
      made.bare.add(keyOf(part));
    }
    if (fresh.length > 0) lap("card floor");
    for (const [k, part] of queue.entries()) {
      if (k > 0 && performance.now() > until) break;
      // Give the art a turn to paint (`until`). Leave the part bare until every picture is whole.
      if (!this.#src.drawThings(NOWHERE, part, hands.cleared, until)) break;
      const shift = {
        part: (c: HTMLCanvasElement, sx: number, sy: number, w: number, h: number, x: number, y: number) =>
          this.#p.part(c, sx, sy, w, h, x + part.x - b.x, y + part.y - b.y),
      };
      this.#src.drawThings(shift, part, hands.cleared);
      made.bare.delete(keyOf(part));
    }
    made.layer.end();
    lap("floor art");
    return fresh.length;
  }

  /** A floor the card could not make: let go of, and the page told. */
  #unmade(made: Made): number {
    made.layer.end();
    this.#floor.tell();
    return -1;
  }

  /** The floor made as `hands` has it, over the frame, its corner at `view`'s. */
  #draw(view: Box, hands: Hands, clearing = false): void {
    const made = this.#lines.get(lineOf(hands));
    if (!made) return;
    const b = this.#src.bounds;
    // Whole art pixels need only a translation. Keep the floor shader for its disc during a clearing.
    if (!clearing && plainFloor(this.#p) && Number.isInteger(view.x) && Number.isInteger(view.y)) {
      this.#p.from(made.layer, 0, 0, b.w, b.h, b.x - view.x, b.y - view.y);
      return;
    }
    const baked = this.#p.texture(made.layer);
    if (!baked) return;
    this.#p.custom((gl, frame) => {
      this.#floor.draw(gl, frame, this.#src.land, { baked, cell: b }, view.x, view.y);
    });
  }
}

// A status query waits for earlier commands on the card. Do it on the empty layer
// before any floor or map programs go to the driver. Either the forest or the
// smaller sited ground can be first, depending on when the country arrives.
const opening = new WeakMap<Painter, Pick<Made, "layer" | "w" | "h">>();

function reserveOpening(p: Painter, gl: WebGL2RenderingContext, floor: YardFloor, land: Land): void {
  const { w, h } = groundBounds(land);
  if (Math.max(w, h) > p.most) return;
  const start = performance.now();
  const layer = p.layer();
  layer.begin(w, h, null);
  const ready = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  layer.end();
  floor.layerMs = performance.now() - start;
  if (ready) opening.set(p, { layer, w, h });
  else {
    layer.release();
    if (!gl.isContextLost()) floor.onCpu = `the card could not keep the ground (${w}×${h}) in one texture`;
  }
}

function takeOpening(p: Painter, bounds?: Box) {
  const first = opening.get(p);
  if (!first) return;
  opening.delete(p);
  if (bounds && first.w >= bounds.w && first.h >= bounds.h) return first;
  first.layer.release();
  return undefined;
}

const floors = new WeakMap<Painter, YardFloor>();
/** The yard's floor on a painter's card, asked for as soon as its picture opens (`YardFloor.open`), made again after the card is lost and restored. */
export function floorOn(p: Painter, first?: Land): YardFloor {
  const had = floors.get(p);
  if (had) return had;
  const floor = new YardFloor();
  floors.set(p, floor);
  p.restored(() => {
    takeOpening(p);
    floor.forget();
  });
  p.custom((gl) => floor.open(gl, first && (() => reserveOpening(p, gl, floor, first))));
  return floor;
}

/**
 * Once a page open, two seconds after its first frame, through the page's reports: how the floor came
 * to the card, for tuning from members' own cards (Direct3D on Windows among them, which cannot be
 * measured here): how long its shader took to be ready, and how long the card took to make the first
 * view's parts, and what the longest frame went on (`gapParts`). The renderer's family only, nothing that tells one member's card from another's. A
 * floor first made after that is said on a line of its own when it is.
 */
export function tellFloor(p: Painter, longest: number, parts: string, map?: Promise<string>): void {
  const floor = floors.get(p);
  if (!floor || !p.webgl) return;
  const frame = `longest frame in the first 2 s ${Math.round(longest)} ms${parts ? ` (${parts})` : ""}`;
  const check = floor.layerMs === null ? "" : `; first layer ${Math.round(floor.layerMs)} ms`;
  const card = `Works floor: ${family(p.renderer)}; parallel compile ${floor.parallel ? "yes" : "no"}${check}`;
  const now = (): string => {
    if (floor.onCpu !== null) return `kept on the CPU floor: ${floor.onCpu}`;
    const made = floor.firstMade;
    const ready = floor.readyIn === null ? "not ready yet" : `ready ${Math.round(floor.readyIn)} ms after it was sent`;
    if (made?.ms == null) return `${ready}; first view not made yet`;
    return `${ready}; first view made on the card in ${Math.round(made.ms)} ms (${made.parts} parts)`;
  };
  const tell = (links: string) => {
    report("field", `${card}; ${now()}${links}; ${frame}`);
    // Made later (a slow compile, the number the report is for), or kept on the CPU after all: said on a line of its own when it is.
    if (floor.onCpu === null && floor.firstMade?.ms == null)
      floor.whenMade = () => report("field", `${card}; ${now()}`);
  };
  if (map) void map.then(tell);
  else tell("");
}

/** A renderer's family: who made the card and what the browser draws through, without the model. */
export function family(renderer: string): string {
  const maker = /swiftshader|llvmpipe|software/i.test(renderer)
    ? "software"
    : /nvidia|geforce|quadro/i.test(renderer)
      ? "NVIDIA"
      : /\bamd\b|radeon/i.test(renderer)
        ? "AMD"
        : /intel/i.test(renderer)
          ? "Intel"
          : /apple/i.test(renderer)
            ? "Apple"
            : /adreno|mali|powervr/i.test(renderer)
              ? "mobile"
              : "other";
  const through = /d3d11|direct3d ?11/i.test(renderer)
    ? "Direct3D 11"
    : /d3d9|direct3d ?9/i.test(renderer)
      ? "Direct3D 9"
      : /metal/i.test(renderer)
        ? "Metal"
        : /vulkan/i.test(renderer)
          ? "Vulkan"
          : /opengl/i.test(renderer)
            ? "OpenGL"
            : "";
  return through === "" ? maker : `${maker}, ${through}`;
}

const made = new WeakMap<Ground, GroundOnCard>();
export const floorMemory = (src: Ground | null) => (src ? made.get(src)?.memory : undefined);
/** Lets go of what is kept of a ground's floor on the card (its parts' layers), as when the yard is drawn on another ground. */
export const letFloorGo = (src: Ground, next: GroundOnCard): void => made.get(src)?.drop(next);
/** The ground on a painter, one for each ground as long as it is: on the card while the painter has one (not after it falls back to 2D), else made on the CPU. */
export function madeFor(src: Ground, p: Painter): GroundOnCard {
  const { w, h } = src.bounds;
  // The floor is kept in one texture as large as the ground: a card whose textures are smaller keeps it on the CPU.
  const fits = Math.max(w, h) <= p.most;
  if (p.webgl && !fits)
    floorOn(p).onCpu ??= `the ground (${w}×${h}) is larger than the card's largest texture (${p.most})`;
  const card = p.webgl && fits && floorOn(p).onCpu === null;
  const had = made.get(src);
  if (had && had instanceof ShaderGround === card) return had;
  const m = card ? new ShaderGround(src, p) : new MadeGround(src, p);
  made.set(src, m);
  return m;
}
