/**
 * The country's map at a far rung (`country.ts`), as tiles of `T` pixels a side at the rung's scale,
 * each drawn once and kept: on the card, and a copy on the page for the rung drawn under the near view
 * in a move (`under`). A picture is laid from the tiles it shows, so a still picture sends nothing to
 * the card, a drive sends only the land that comes into the margin round the view, and a change of the
 * map (a town's part came, a site's map) only the tiles it meets (`changed`).
 *
 * The margin's tiles, further the way the view moves, are drawn a few milliseconds a frame, the nearest
 * the view first, once their land is made (or a quarter second after they were wanted); a tile that
 * changed is drawn again so, shown as it was until then. A tile the view shows that was never drawn
 * (the view left the margin first, or stepped to a rung not made ahead) is drawn first, nearest the
 * middle, the first of them in any frame and the rest while they fit in the frame's share: never all at
 * once. Until the view's own are all drawn, the rung it stepped from is laid under them at this rung's
 * size (`stretchFrom`), so a step shows at once what there is (as the near view shows the rung under it
 * in a move, `under`). The
 * plates are placed for the margin, again when the view nears its edge or the map changed (no more than
 * four times a second), and drawn over the markers each frame (`plates`), so a name is never under a cart.
 */
import { screenFrameMs } from "@sequoia-leaf/kit/pace.ts";
import type { Painter, Sheet } from "@sequoia-leaf/kit/painter.ts";
import type { Pen } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas, type Pt } from "@sequoia-leaf/kit/util.ts";

import type { Named, Plate, Scale } from "./draw.ts";
import { drawPlaced, type Placed, placePlates, plateAt, plateOf } from "./plates.ts";
import type { Bounds } from "./zoom.ts";

/** Pixels a tile a side, at the rung's scale. */
const T = 256;
/** The most pixels a side of a page of tiles on the card. */
const PAGE_PX = 2048;
/** Pixels of map kept round the view each way, and how far further the way it moves. */
const MARGIN = 384;
const LEAD = 0.6;
/** Pixels round the screen the picture under the near view is laid, so a move's frames only shift it. */
const UNDER = 256;
/** The most milliseconds a frame at the rung draws tiles of the margin in, and the share of the screen's frame time (`screenFrameMs`) it takes below that; a near frame's tiles made ahead (`prepare`) take what is left of the frame's share (`main.ts`). */
const DRAW_MS = 3;
const DRAW_SHARE = 1 / 4;
const drawMs = (): number => Math.min(DRAW_MS, screenFrameMs() * DRAW_SHARE);
/** The fewest milliseconds between two placings of the plates for a change, while the view stays within. */
const AGAIN_MS = 250;
/** Milliseconds the view stays where it is before it counts as still (`plates`): a pan's frames come unevenly. */
const STILL_MS = 150;
/** Milliseconds a tile the view shows that changed waits for its land before it is drawn again with what there is. */
const LAND_MS = 250;

/**
 * What draws the map: on a canvas at a scale, its plates (written over it), whether its land is all made
 * and how much of it is, and its words' pixels. Nothing else a tile needs is kept elsewhere to be made
 * first (a site's fence is drawn straight on the tile, `fences.ts`): a tile is drawn once its land is.
 */
export interface Painting {
  draw(g: Ctx, sc: Scale): void;
  plates(sc: Scale): Plate[];
  made(sc: Scale): boolean;
  got(sc: Scale): number;
  readonly px: number;
}

/**
 * A tile drawn: where it is kept; whether its land was all made, and how much of it (`got`); since when
 * it waits to be drawn again for a change (null: as drawn); whether more of its land may have come
 * (`more`); and when it was last wanted.
 */
interface Tile {
  readonly key: string;
  readonly s: number;
  readonly tx: number;
  readonly ty: number;
  readonly slot: number;
  landMade: boolean;
  got: number;
  stale: number | null;
  more: boolean;
  used: number;
  /** Times drawn: the picture under the near view lays it again when this moved on. */
  drawn: number;
  /** When it was last laid under a step, at the size of the rung stepped to (`#stamp`): its slot is let go last. */
  stoodIn: number;
}

/** A tile wanted: drawn yet or not. */
interface Want {
  readonly key: string;
  readonly tx: number;
  readonly ty: number;
  readonly far: number;
  readonly must: boolean;
}

/** A canvas of the page's, and its pen. */
interface Canvas {
  readonly c: HTMLCanvasElement;
  readonly g: Ctx;
}

/** The picture under the near view (`under`): where it lies on the country's grid, and each tile laid on it, by how many times it was drawn then. */
interface Under {
  readonly region: Scale;
  readonly laid: Map<string, number>;
}

/** Tiles across a picture `n` pixels wide with the margin round it, wherever it lies, and one more for the way it moves. */
const across = (n: number): number => Math.ceil((n + 2 * MARGIN) / T) + 2;
const keyOf = (s: number, tx: number, ty: number): string => `${s}|${tx}|${ty}`;
const tileScale = (s: number, tx: number, ty: number): Scale => ({ s, c: { x: tx * T, y: ty * T }, w: T, h: T });

/** Whether a tile is not drawn as the map is now: never drawn, changed since, or more of its land came. */
const unshown = (t: Tile | undefined): boolean => t === undefined || t.stale !== null || t.more;

/** Whether a picture holds the whole of another at the same scale. */
const holds = (d: Scale, sc: Scale): boolean =>
  d.s === sc.s && sc.c.x >= d.c.x && sc.c.y >= d.c.y && sc.c.x + sc.w <= d.c.x + d.w && sc.c.y + sc.h <= d.c.y + d.h;

/** Pixels from the view to a picture's nearest edge. */
const room = (d: Scale, sc: Scale): number =>
  Math.min(sc.c.x - d.c.x, sc.c.y - d.c.y, d.c.x + d.w - sc.c.x - sc.w, d.c.y + d.h - sc.c.y - sc.h);

/** The picture the plates are placed for: the view with twice the margin round it, centred on it; placed again once the view has used half of that on a side (a margin's travel). */
const platesFor = (sc: Scale): Scale => ({
  s: sc.s,
  c: { x: sc.c.x - 2 * MARGIN, y: sc.c.y - 2 * MARGIN },
  w: sc.w + 4 * MARGIN,
  h: sc.h + 4 * MARGIN,
});

/** Pages of tiles on the card, each with its copy on the page; a tile's slot is its place on them. */
/** A page of tiles: its first slot, its slots a row, on the card and its copy. */
interface Page {
  readonly first: number;
  readonly cols: number;
  readonly sheet: Sheet;
  readonly copy: { readonly c: HTMLCanvasElement; readonly g: Ctx };
}

class Store {
  readonly #pages: Page[] = [];
  readonly #free: number[] = [];
  #size = 0;

  get size(): number {
    return this.#size;
  }

  /** At least `slots` slots, in pages no larger than the card takes: `pages` of them at most this time (a page is a large picture to make on the card and the page). */
  grow(g: Painter, slots: number, emptied: () => void, pages = Infinity): void {
    const side = Math.max(1, Math.floor(Math.min(PAGE_PX, g.most) / T));
    for (let made = 0; this.#size < slots && made < pages; made++) {
      const n = Math.min(side * side, slots - this.#size);
      const cols = Math.min(side, n);
      const rows = Math.ceil(n / cols);
      this.#pages.push({
        first: this.#size,
        cols,
        sheet: g.sheet(cols * T, rows * T, emptied),
        copy: makeCanvas(cols * T, rows * T, true),
      });
      for (let k = n - 1; k >= 0; k--) this.#free.push(this.#size + k);
      this.#size += n;
    }
  }

  take(): number | undefined {
    return this.#free.pop();
  }

  give(slot: number): void {
    this.#free.push(slot);
  }

  #at(slot: number): { page: Page; x: number; y: number } {
    const page = this.#pages.findLast((p) => p.first <= slot) ?? this.#pages[0];
    if (page === undefined) throw new Error("No page of tiles");
    const k = slot - page.first;
    return { page, x: (k % page.cols) * T, y: Math.floor(k / page.cols) * T };
  }

  /** A tile's picture kept in its slot: on the card, and its copy. */
  put(slot: number, c: HTMLCanvasElement): void {
    const { page, x, y } = this.#at(slot);
    page.copy.g.clearRect(x, y, T, T);
    page.copy.g.drawImage(c, x, y);
    page.sheet.put(c, x, y);
  }

  /** Part of a tile (`sx`, `sy`, `w`, `h`) laid on the picture at (`x`, `y`). */
  from(g: Painter, slot: number, sx: number, sy: number, w: number, h: number, x: number, y: number): void {
    const at = this.#at(slot);
    g.from(at.page.sheet, at.x + sx, at.y + sy, w, h, x, y);
  }

  /** A tile laid on the picture at another size, its box from (`x0`, `y0`) to (`x1`, `y1`). */
  stretch(g: Painter, slot: number, x0: number, y0: number, x1: number, y1: number): void {
    const at = this.#at(slot);
    g.stretchFrom(at.page.sheet, at.x, at.y, T, T, x0, y0, x1 - x0, y1 - y0);
  }

  /** A tile laid on a canvas of the page's at (`x`, `y`), from its copy. */
  lay(g: Ctx, slot: number, x: number, y: number): void {
    const at = this.#at(slot);
    g.drawImage(at.page.copy.c, at.x, at.y, T, T, x, y, T, T);
  }

  forget(g: Painter): void {
    for (const p of this.#pages) g.drop(p.sheet);
    this.#pages.length = 0;
    this.#free.length = 0;
    this.#size = 0;
  }
}

export class Ahead {
  /** The page's clock (a test's own). */
  readonly #clock: () => number;
  /** How long drawing a tile took lately, in milliseconds: one is begun only where it fits. */
  #took = 1;
  readonly #store = new Store();
  readonly #tiles = new Map<string, Tile>();
  /** The card took back what its pages held: every tile is drawn again. */
  #emptied = false;
  readonly #scratch = makeCanvas(T, T);
  #stamp = 0;
  #last: Scale | null = null;
  /** How far the view moved a frame, in pixels, lately. */
  #motion = { x: 0, y: 0 };
  #plates: { region: Scale; version: number; at: number; placed: Placed[] } | null = null;
  /** The plates drawn last (`plates`), where they were placed for its picture (`region`): those a press may be on. */
  #shown: { region: Scale; placed: readonly Placed[] } | null = null;
  /** Where the view's corner was at the plates' last drawing, and when it last moved at the same scale (`STILL_MS`). */
  #viewAt: { s: number; x: number; y: number; moved: number } | null = null;
  #under: Under | null = null;
  /** The scale of the rung the view stepped from, while the view's own tiles are not all drawn: laid under them. */
  #left: number | null = null;
  /**
   * Frames that drew a tile the view shows at once (only under the near view in a move, after it waited,
   * `under`), tiles drawn a little a frame, frames that showed a tile of the view not drawn yet, tiles
   * of the rung stepped from laid under them, tiles laid under the near view (`under`, `layAhead`), and
   * the plates' placings and the milliseconds they took.
   */
  readonly counts = { whole: 0, ahead: 0, missing: 0, stood: 0, laid: 0, placed: 0, placing: 0 };

  constructor(clock: () => number = () => performance.now()) {
    this.#clock = clock;
  }

  /** The picture whose land is wanted now: the view with the margin round it. */
  wants(sc: Scale): Scale {
    return this.#region(sc);
  }

  /** The map changed in a box of tiles (null: everywhere): the tiles it meets are drawn again, a little a frame. */
  changed(box: Bounds | null, now = performance.now()): void {
    for (const t of this.#tiles.values()) {
      if (t.stale !== null) continue;
      const [x0, y0] = [(t.tx * T) / t.s, (t.ty * T) / t.s];
      const [x1, y1] = [x0 + T / t.s, y0 + T / t.s];
      if (box === null || !(box.x1 < x0 || box.x0 > x1 || box.y1 < y0 || box.y0 > y1)) t.stale = now;
    }
  }

  /** Land was made: each tile drawn without all of its own is drawn again if more of it came, a little a frame. */
  landCame(): void {
    for (const t of this.#tiles.values()) if (!t.landMade) t.more = true;
  }

  /** Whether the view's tiles are all drawn, with their land and as the map is now: for a review page. */
  shows(sc: Scale): boolean {
    return this.#cover(sc, sc, sc).every((w) => {
      const t = this.#tiles.get(w.key);
      return t !== undefined && t.landMade && t.stale === null;
    });
  }

  /** Whether every tile of a picture is drawn, as the map was or is now: a move to it lays it, and draws none at once (`under`). */
  drawn(sc: Scale): boolean {
    return this.#cover(sc, sc, null).every((w) => this.#tiles.has(w.key));
  }

  /**
   * The picture for a view not shown yet (`sc`: a rung the view is likely to step to, where it is likely
   * to be), made ahead a little a frame: by the time the view comes, its tiles and its plates are made,
   * and nothing is drawn at once.
   */
  prepare(g: Painter, sc: Scale, p: Painting, version: number, now: number, until: number): void {
    // Nothing of a picture not shown yet is begun once the frame's share is spent: a page of tiles, the tiles, the plates wait for a later frame.
    if (this.#clock() >= until) return;
    this.#ready(g, sc, true);
    this.#work(g, this.#region(sc), null, p, now, until);
    if (this.#clock() < until) this.#place(sc, p, version, now);
  }

  /** A frame at a far rung: the tiles the view `sc` needs drawn, laid on the card; `version` what the plates are placed for. */
  frame(g: Painter, sc: Scale, p: Painting, version: number, now: number): void {
    this.#ready(g, sc);
    const was = this.#last?.s;
    this.#moved(sc);
    if (was !== undefined && was !== sc.s) this.#left = was;
    const view = this.#cover(sc, sc, sc);
    const stand = this.#left === null || this.#all(view) ? [] : this.#standIn(sc, this.#left);
    this.#work(g, this.#region(sc), sc, p, now, this.#clock() + drawMs());
    this.#place(sc, p, version, now);
    if (this.#all(view)) this.#left = null;
    else {
      this.counts.missing++;
      for (const u of stand)
        if (this.#tiles.get(u.t.key) === u.t) {
          this.#store.stretch(g, u.t.slot, u.x0, u.y0, u.x1, u.y1);
          this.counts.stood++;
        }
    }
    for (const w of view) {
      const t = this.#tiles.get(w.key);
      if (t === undefined) continue;
      const [x0, y0] = [Math.max(sc.c.x, w.tx * T), Math.max(sc.c.y, w.ty * T)];
      const [x1, y1] = [Math.min(sc.c.x + sc.w, (w.tx + 1) * T), Math.min(sc.c.y + sc.h, (w.ty + 1) * T)];
      this.#store.from(g, t.slot, x0 - w.tx * T, y0 - w.ty * T, x1 - x0, y1 - y0, x0 - sc.c.x, y0 - sc.c.y);
    }
  }

  /**
   * The plates placed for the view `sc` (as `frame` laid it), drawn over whatever is drawn after the map:
   * the carts and the people (`map/markers.ts`); none that would cover what is in `avoid` (the picture's
   * pixels). What is drawn is what a press may be on (`plateAt`).
   */
  plates(g: Pen, sc: Scale, px: number, avoid: readonly Bounds[] = []): void {
    const placed = this.#plates;
    if (placed === null || placed.region.s !== sc.s) {
      this.#shown = null;
      return;
    }
    // Still a moment since it last panned: a name the screen's edge would cut is left off; while it pans, one slides off.
    const still = this.#clock() - this.#panned(sc) >= STILL_MS;
    const edge = still ? { w: sc.w, h: sc.h } : null;
    const feet = drawPlaced(g, placed.placed, px, placed.region.c.x - sc.c.x, placed.region.c.y - sc.c.y, avoid, edge);
    this.#shown = { region: placed.region, placed: placed.placed.filter((_, i) => feet[i] !== null) };
  }

  /** When the view last panned (its corner moved at the same scale), by the page's clock; a step to another scale is no pan. */
  #panned(sc: Scale): number {
    const was = this.#viewAt;
    const moved =
      was !== null && was.s === sc.s && (was.x !== sc.c.x || was.y !== sc.c.y)
        ? this.#clock()
        : (was?.moved ?? -Infinity);
    this.#viewAt = { s: sc.s, x: sc.c.x, y: sc.c.y, moved: was?.s === sc.s ? moved : -Infinity };
    return this.#viewAt.moved;
  }

  /** The box of the plate drawn for what `of` names, on the view `sc`'s picture; none where none is. */
  plateBox(sc: Scale, px: number, of: Named): Bounds | null {
    const shown = this.#shown;
    if (shown === null || shown.region.s !== sc.s) return null;
    const b = plateOf(this.#scratch.g, shown.placed, px, of);
    const [ox, oy] = [shown.region.c.x - sc.c.x, shown.region.c.y - sc.c.y];
    return b === null ? null : { x0: b.x0 + ox, y0: b.y0 + oy, x1: b.x1 + ox, y1: b.y1 + oy };
  }

  /** The plate drawn last at a point of the view `sc`'s picture (`x`, `y`), where it was drawn; none for none. */
  plateAt(sc: Scale, px: number, x: number, y: number): Placed | null {
    const shown = this.#shown;
    if (shown === null || shown.region.s !== sc.s) return null;
    return plateAt(this.#scratch.g, shown.placed, px, x + sc.c.x - shown.region.c.x, y + sc.c.y - shown.region.c.y);
  }

  /**
   * The rung under the near view in a move (`under.ts`): laid on `into` from the tiles' copies, round
   * the screen (`view`), so the move's frames only shift it; a tile drawn again since is laid again.
   * Gives where the canvas's corner lies on the country's grid at the scale.
   */
  under(g: Painter, into: Canvas, view: Scale, p: Painting, now: number): Pt {
    this.#ready(g, view);
    const u = this.#underOf(into, view);
    this.#work(g, u.region, view, p, now, this.#clock() + drawMs(), true);
    for (const w of this.#cover(u.region, u.region, view)) this.#lay(into, u, w);
    return u.region.c;
  }

  /**
   * The rung under the near view for a move not begun (`view`: the screen at the rung where it would
   * begin), laid on `into` ahead from the tiles drawn already (`prepare` draws them): `most` a frame at
   * most, nearest the middle first, until `until`. So the move's first frame lays only what was drawn
   * since, and draws only what the view shows that nothing drew.
   */
  layAhead(into: Canvas, view: Scale, most: number, until: number): void {
    // The card took its pages back: the tiles are made again first (`#ready`).
    if (this.#emptied) return;
    const u = this.#underOf(into, view);
    let left = most;
    for (const w of this.#cover(u.region, view, null)) {
      if (left === 0 || this.#clock() >= until) return;
      if (this.#lay(into, u, w)) left--;
    }
  }

  /** The picture under the near view for the screen `view`: the one laid, while it holds the screen; else one round it, `into` cleared, nothing on it laid. */
  #underOf(into: Canvas, view: Scale): Under {
    let u = this.#under;
    if (u === null || !holds(u.region, view)) {
      const region = {
        s: view.s,
        c: { x: view.c.x - UNDER, y: view.c.y - UNDER },
        w: view.w + 2 * UNDER,
        h: view.h + 2 * UNDER,
      };
      this.#under = u = { region, laid: new Map() };
      // Nothing of the picture it held for elsewhere stays on it.
      into.g.clearRect(0, 0, into.c.width, into.c.height);
    }
    if (into.c.width !== u.region.w || into.c.height !== u.region.h) {
      [into.c.width, into.c.height] = [u.region.w, u.region.h];
      into.g.imageSmoothingEnabled = false;
      u.laid.clear();
    }
    return u;
  }

  /** A tile of the picture under the near view laid on it, if drawn and not laid as it is now: whether it was. */
  #lay(into: Canvas, u: Under, w: Want): boolean {
    const t = this.#tiles.get(w.key);
    if (t === undefined || u.laid.get(w.key) === t.drawn) return false;
    this.#store.lay(into.g, t.slot, w.tx * T - u.region.c.x, w.ty * T - u.region.c.y);
    u.laid.set(w.key, t.drawn);
    this.counts.laid++;
    return true;
  }

  /**
   * The store large enough for a picture this size (a page a frame for a picture made ahead, `ahead`;
   * all at once for one shown), made again after the card emptied it.
   */
  #ready(g: Painter, sc: Scale, ahead = false): void {
    if (this.#emptied) {
      this.#emptied = false;
      this.#store.forget(g);
      this.#tiles.clear();
      this.#under = null;
    }
    this.#stamp++;
    const slots = across(sc.w) * across(sc.h);
    if (this.#store.size < slots)
      this.#store.grow(
        g,
        slots,
        () => {
          this.#emptied = true;
        },
        ahead ? 1 : Infinity,
      );
  }

  /** The view with the margin round it, moved further the way it is going. */
  #region(sc: Scale): Scale {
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

  /** Whether every tile of the view (`#cover`) is drawn. */
  #all(view: readonly Want[]): boolean {
    return view.every((w) => this.#tiles.has(w.key));
  }

  /**
   * The tiles of the rung the view stepped from (`s0`) that meet the view `sc`, each with its box at this
   * rung's size; each marked laid under the step now (`stoodIn`), so the view's own take their slots last.
   */
  #standIn(sc: Scale, s0: number): { t: Tile; x0: number; y0: number; x1: number; y1: number }[] {
    const r = sc.s / s0;
    const out: { t: Tile; x0: number; y0: number; x1: number; y1: number }[] = [];
    for (let ty = Math.floor(sc.c.y / r / T); ty * T * r < sc.c.y + sc.h; ty++)
      for (let tx = Math.floor(sc.c.x / r / T); tx * T * r < sc.c.x + sc.w; tx++) {
        const t = this.#tiles.get(keyOf(s0, tx, ty));
        if (t === undefined) continue;
        t.stoodIn = this.#stamp;
        const [x0, y0] = [Math.round(tx * T * r) - sc.c.x, Math.round(ty * T * r) - sc.c.y];
        out.push({ t, x0, y0, x1: Math.round((tx + 1) * T * r) - sc.c.x, y1: Math.round((ty + 1) * T * r) - sc.c.y });
      }
    return out;
  }

  #moved(sc: Scale): void {
    const last = this.#last;
    this.#last = sc;
    if (last?.s !== sc.s) {
      this.#motion = { x: 0, y: 0 };
      return;
    }
    this.#motion = {
      x: this.#motion.x * 0.8 + (sc.c.x - last.c.x) * 0.2,
      y: this.#motion.y * 0.8 + (sc.c.y - last.c.y) * 0.2,
    };
  }

  /** The tiles a picture covers, each marked wanted now, nearest the middle of `mid` first; those `must` shows. */
  #cover(region: Scale, mid: Scale, must: Scale | null): Want[] {
    const out: Want[] = [];
    const [mx, my] = [mid.c.x + mid.w / 2, mid.c.y + mid.h / 2];
    const meets = (tx: number, ty: number): boolean =>
      must !== null &&
      (tx + 1) * T > must.c.x &&
      tx * T < must.c.x + must.w &&
      (ty + 1) * T > must.c.y &&
      ty * T < must.c.y + must.h;
    for (let ty = Math.floor(region.c.y / T); ty * T < region.c.y + region.h; ty++)
      for (let tx = Math.floor(region.c.x / T); tx * T < region.c.x + region.w; tx++) {
        const far = Math.hypot((tx + 0.5) * T - mx, (ty + 0.5) * T - my);
        out.push({ key: keyOf(region.s, tx, ty), tx, ty, far, must: meets(tx, ty) });
      }
    return out.toSorted((a, b) => a.far - b.far);
  }

  /**
   * The tiles of `region` drawn as needed, nearest the view's middle first until `until` (the page's
   * clock), each begun only where a tile's drawing (`#took`, lately) fits in what is left: those the
   * view `must` show and never drawn whatever of their land is made, the first of them in any frame
   * (at once, all of them, `atOnce`); the rest, and those changed, once their land is made or they waited.
   */
  #work(g: Painter, region: Scale, must: Scale | null, p: Painting, now: number, until: number, atOnce = false): void {
    const done = { whole: false, ahead: 0, late: false };
    for (const w of this.#cover(region, must ?? region, must)) {
      const t = this.#tiles.get(w.key);
      if (t !== undefined) t.used = this.#stamp;
      const shown = t === undefined && w.must;
      if (shown && atOnce) {
        this.#draw(g, region.s, w, p);
        done.whole = true;
      } else if (unshown(t)) {
        // Begun only where it fits in what is left of the time; but one the view shows, the first of a frame.
        if (!this.#fits(until, shown && done.ahead === 0)) done.late = true;
        else if (shown || this.#due(t, w, region.s, p, now)) {
          this.#draw(g, region.s, w, p);
          done.ahead++;
        }
      }
    }
    this.#tally(done);
  }

  /** Whether a tile begun now fits in what is left of the time until `until`, by how long one took lately; `first`, it is begun whatever. */
  #fits(until: number, first: boolean): boolean {
    return first || this.#clock() + this.#took <= until;
  }

  /** A frame's work counted (`counts`). A tile that never fits the time a frame leaves is begun in a later one: the time it is thought to take eases while none is drawn. */
  #tally(done: { readonly whole: boolean; readonly ahead: number; readonly late: boolean }): void {
    if (done.whole) this.counts.whole++;
    this.counts.ahead += done.ahead;
    if (done.late && done.ahead === 0) this.#took *= 0.8;
  }

  /**
   * Whether a tile is drawn now. One the view does not show: once all its land is made, so it is drawn
   * once. One it shows: changed, once its land is made again or it waited long enough; or more of its
   * land came, to show it as it comes.
   */
  #due(t: Tile | undefined, w: Want, s: number, p: Painting, now: number): boolean {
    const sc = tileScale(s, w.tx, w.ty);
    if (!w.must || t === undefined) return p.made(sc);
    if (t.stale !== null) return now - t.stale >= LAND_MS || p.made(sc);
    // Its own land now all made (whatever it was drawn over meanwhile), or more of it than when drawn.
    t.more = p.made(sc) || p.got(sc) !== t.got;
    return t.more;
  }

  /** Draws a tile and keeps it, in its own slot, or one let go by the tile wanted least lately; how long it took kept (`#took`). */
  #draw(g: Painter, s: number, w: Want, p: Painting): void {
    const began = this.#clock();
    this.#drawn(g, s, w, p);
    this.#took = this.#took * 0.8 + (this.#clock() - began) * 0.2;
  }

  #drawn(g: Painter, s: number, w: Want, p: Painting): void {
    const sc = tileScale(s, w.tx, w.ty);
    const { c, g: ctx } = this.#scratch;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, T, T);
    p.draw(ctx, sc);
    const had = this.#tiles.get(w.key);
    const slot = had?.slot ?? this.#slot(g, s);
    this.#store.put(slot, c);
    const tile = had ?? {
      key: w.key,
      s,
      tx: w.tx,
      ty: w.ty,
      slot,
      landMade: false,
      got: 0,
      stale: null,
      more: false,
      used: this.#stamp,
      drawn: 0,
      stoodIn: -1,
    };
    // Drawn without all its land: drawn again once more of it is made (`landCame`).
    tile.landMade = p.made(sc);
    tile.got = p.got(sc);
    tile.stale = null;
    tile.more = false;
    tile.drawn++;
    this.#tiles.set(w.key, tile);
  }

  /** A free slot: one never used, or the slot of the tile wanted least lately (of another scale first), let go. */
  #slot(g: Painter, s: number): number {
    const free = this.#store.take();
    if (free !== undefined) return free;
    // Another scale's first, then the one wanted least lately, and last another scale's laid under a step now; never one wanted now.
    const age = (t: Tile): number => (t.s === s ? t.used : t.stoodIn === this.#stamp ? Infinity : -Infinity);
    let least: Tile | null = null;
    for (const t of this.#tiles.values())
      if (t.used < this.#stamp && (least === null || age(t) < age(least))) least = t;
    if (least === null) {
      // Every slot is wanted now: the store is made larger.
      this.#store.grow(g, this.#store.size + 64, () => {
        this.#emptied = true;
      });
      return this.#store.take() ?? 0;
    }
    this.#tiles.delete(least.key);
    this.#under?.laid.delete(least.key);
    return least.slot;
  }

  /** The plates placed round the view (`platesFor`): again once it has come a margin's way, or the map changed (no more than four times a second); each placing counted. */
  #place(sc: Scale, p: Painting, version: number, now: number): void {
    const had = this.#plates;
    if (
      had !== null &&
      holds(had.region, sc) &&
      room(had.region, sc) >= MARGIN &&
      (had.version === version || now - had.at < AGAIN_MS)
    )
      return;
    const began = this.#clock();
    const region = platesFor(sc);
    // Where each goes is the place's and the rung's alone: never the interface's, which only hides a name as it is drawn (`plates`).
    this.#plates = {
      region,
      version,
      at: now,
      placed: placePlates(this.#scratch.g, p.plates(region), p.px),
    };
    this.counts.placed++;
    this.counts.placing += this.#clock() - began;
  }
}
