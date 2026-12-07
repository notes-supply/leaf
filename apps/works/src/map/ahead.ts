/**
 * The country's map on the card at a far rung (`country.ts`): one sheet a margin larger than the view,
 * the next made ahead of where the view is going while the one shown is laid, so a trap driven at a
 * road's pace (832 art pixels a second) crosses the map without a hitch or a blank edge.
 *
 * The next sheet is begun when the view comes near the shown one's edge, or what is drawn on it has
 * changed (no more than four times a second); it lies further the way the view moves. Its land is made
 * first (the caller's, `wants`), then it is drawn and sent to the card a strip at a time, a few
 * milliseconds a frame, and shown once whole. Its plates are placed as it is begun but not drawn on
 * it: they are drawn over the markers each frame (`plates`), so a name is never under a cart. Only if the view leaves the shown sheet first, or steps to
 * another rung, is a sheet drawn whole at once.
 */
import type { Painter, Sheet } from "@sequoia-leaf/kit/painter.ts";
import type { Pen } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import type { Plate, Scale } from "./draw.ts";
import { drawPlaced, type Placed, placePlates } from "./plates.ts";

/** Pixels of map drawn round the view each way, and how far further the way it moves. */
const MARGIN = 384;
const LEAD = 0.6;
/** Pixels of a strip drawn and sent in one go. */
const STRIP = 128;
/** Milliseconds a frame spends drawing the next sheet. */
const DRAW_MS = 5;
/** The fewest milliseconds between two sheets drawn again for a change, while the view stays within. */
const AGAIN_MS = 250;
/** Milliseconds the next sheet waits for its land before it is drawn with what there is. */
const LAND_MS = 250;

/** What draws the map: on a canvas at a scale, its plates (written over it), and its words' pixels. */
export interface Painting {
  draw(g: Ctx, sc: Scale): void;
  plates(sc: Scale): Plate[];
  made(sc: Scale): boolean;
  readonly px: number;
}

/** A sheet on the card: what it shows, the version of what was drawn on it, and the plates placed on it (drawn over the markers, `plates`). */
interface Made {
  readonly sc: Scale;
  readonly version: number;
  readonly sheet: Sheet;
  readonly placed: readonly Placed[];
}

/** The next sheet, being made: the rows sent so far, and when it was begun. */
interface Making extends Made {
  readonly at: number;
  row: number;
}

/** Whether a sheet holds the whole of a picture at a scale. */
const holds = (d: Scale, sc: Scale): boolean =>
  d.s === sc.s && sc.c.x >= d.c.x && sc.c.y >= d.c.y && sc.c.x + sc.w <= d.c.x + d.w && sc.c.y + sc.h <= d.c.y + d.h;

/** Whether the view has used up more than a third of the margin to a sheet's edge: the next is begun, a second or so ahead at a road's pace. */
const nearEdge = (d: Scale, sc: Scale): boolean =>
  Math.min(sc.c.x - d.c.x, sc.c.y - d.c.y, d.c.x + d.w - sc.c.x - sc.w, d.c.y + d.h - sc.c.y - sc.h) < MARGIN * 0.7;

export class Ahead {
  #front: Made | null = null;
  #back: Making | null = null;
  #spare: Sheet | null = null;
  /** The card took back what a sheet held: everything is drawn again at the next frame. */
  #emptied = false;
  readonly #strips = new Map<string, { c: HTMLCanvasElement; g: Ctx }>();
  #last: Scale | null = null;
  /** How far the view moved a frame, in pixels, lately. */
  #motion = { x: 0, y: 0 };
  #at = -Infinity;
  /** Sheets drawn whole at once (the view outran the one made ahead, or stepped), and made ahead in strips. */
  readonly counts = { whole: 0, ahead: 0 };

  /** The version of what is drawn on the sheet shown; -1 for none. */
  get shownVersion(): number {
    return this.#front?.version ?? -1;
  }

  /**
   * The plates placed on the sheet shown, drawn where the sheet lies under the view `sc` (as `frame`
   * laid it), over whatever is drawn after the sheet: the carts and the people (`map/markers.ts`).
   */
  plates(g: Pen, sc: Scale, px: number): void {
    const f = this.#front;
    if (f !== null) drawPlaced(g, f.placed, px, f.sc.c.x - sc.c.x, f.sc.c.y - sc.c.y);
  }

  /** The picture whose land is wanted now: the sheet being made, else the one shown, else the view's. */
  wants(sc: Scale): Scale {
    return this.#back?.sc ?? (this.#front !== null && holds(this.#front.sc, sc) ? this.#front.sc : this.#ahead(sc));
  }

  /**
   * A frame at a far rung: the sheets made and shown as the view `sc` needs, `version` being what is to be
   * drawn. `now` the view's own land is all made the first time (`filled`), the sheet is drawn whole at
   * once, to show it this frame, not a strip a frame.
   */
  frame(g: Painter, sc: Scale, p: Painting, version: number, now: number, filled = false): void {
    if (this.#emptied) this.#forget(g);
    this.#moved(sc);
    const f = this.#front;
    if (f === null || !holds(f.sc, sc) || (filled && f.version !== version)) {
      // Left the sheet shown, or another rung: one drawn whole now.
      this.#drop(g, this.#back);
      this.#back = null;
      this.#front = this.#whole(g, this.#ahead(sc), p, version, now);
    } else if (this.#back === null && (nearEdge(f.sc, sc) || (f.version !== version && now - this.#at >= AGAIN_MS)))
      this.#back = this.#begin(g, this.#ahead(sc), p, version, now);
    if (this.#back !== null) this.#make(g, p, now);
    const shown = this.#front;
    if (shown !== null) g.from(shown.sheet, sc.c.x - shown.sc.c.x, sc.c.y - shown.sc.c.y, sc.w, sc.h, 0, 0);
  }

  /** The card took back what its sheets held (`emptied`): they are let go, and all is drawn again at the next frame. */
  #forget(g: Painter): void {
    this.#emptied = false;
    for (const sheet of [this.#front?.sheet, this.#back?.sheet, this.#spare]) if (sheet) g.drop(sheet);
    this.#front = this.#back = null;
    this.#spare = null;
  }

  /** The view with the margin round it, moved further the way it is going. */
  #ahead(sc: Scale): Scale {
    const lead = (v: number): number => (Math.abs(v) < 0.5 ? 0 : Math.sign(v) * MARGIN * LEAD);
    return {
      s: sc.s,
      c: {
        x: Math.round(sc.c.x - MARGIN + lead(this.#motion.x)),
        y: Math.round(sc.c.y - MARGIN + lead(this.#motion.y)),
      },
      w: sc.w + 2 * MARGIN,
      h: sc.h + 2 * MARGIN,
    };
  }

  #moved(sc: Scale): void {
    const last = this.#last;
    this.#last = sc;
    if (last === null || last.s !== sc.s) {
      this.#motion = { x: 0, y: 0 };
      return;
    }
    this.#motion = {
      x: this.#motion.x * 0.8 + (sc.c.x - last.c.x) * 0.2,
      y: this.#motion.y * 0.8 + (sc.c.y - last.c.y) * 0.2,
    };
  }

  /** A sheet the size of a picture: the spare one if it fits, else a new one. */
  #sheet(g: Painter, sc: Scale): Sheet {
    const spare = this.#spare;
    this.#spare = null;
    if (spare !== null && spare.w === sc.w && spare.h === sc.h) return spare;
    if (spare !== null) g.drop(spare);
    return g.sheet(sc.w, sc.h, () => {
      this.#emptied = true;
    });
  }

  #drop(g: Painter, m: Made | null): void {
    if (m === null) return;
    if (this.#spare === null) this.#spare = m.sheet;
    else g.drop(m.sheet);
  }

  #begin(g: Painter, sc: Scale, p: Painting, version: number, now: number): Making {
    const strip = this.#stripFor(sc.w, STRIP);
    return {
      sc,
      version,
      sheet: this.#sheet(g, sc),
      placed: placePlates(strip.g, p.plates(sc), p.px, sc.w, sc.h),
      at: now,
      row: 0,
    };
  }

  /** A strip as wide as a sheet, to draw on: a full one, or the last, shorter. */
  #stripFor(w: number, h: number): { c: HTMLCanvasElement; g: Ctx } {
    const key = `${w}x${h}`;
    let strip = this.#strips.get(key);
    if (strip === undefined) {
      if (this.#strips.size >= 4) this.#strips.clear();
      strip = makeCanvas(w, h);
      this.#strips.set(key, strip);
    }
    return strip;
  }

  /** Draws and sends a few strips of the next sheet; shows it once whole. */
  #make(g: Painter, p: Painting, now: number): void {
    const b = this.#back;
    if (b === null || (!p.made(b.sc) && now - b.at < LAND_MS)) return;
    const until = performance.now() + DRAW_MS;
    while (b.row < b.sc.h && performance.now() < until) this.#row(b, p);
    if (b.row < b.sc.h) return;
    this.#drop(g, this.#front);
    this.#front = b;
    this.#back = null;
    this.#at = now;
    this.counts.ahead++;
  }

  /** Draws and sends the next strip of a sheet. */
  #row(b: Making, p: Painting): void {
    const h = Math.min(STRIP, b.sc.h - b.row);
    const strip = this.#stripFor(b.sc.w, h);
    p.draw(strip.g, { s: b.sc.s, c: { x: b.sc.c.x, y: b.sc.c.y + b.row }, w: b.sc.w, h });
    b.sheet.put(strip.c, 0, b.row);
    b.row += h;
  }

  /** A sheet drawn whole at once. */
  #whole(g: Painter, sc: Scale, p: Painting, version: number, now: number): Made {
    this.#drop(g, this.#front);
    const b = this.#begin(g, sc, p, version, now);
    while (b.row < sc.h) this.#row(b, p);
    this.#at = now;
    this.counts.whole++;
    return b;
  }
}
