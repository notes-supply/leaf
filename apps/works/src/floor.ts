/**
 * The floor on the screen: a window of the ground round the camera, kept on one sheet of the
 * graphics card and painted a chunk at a time from a ground source (`ground-source.ts`).
 *
 * The sheet is cut into places for chunks, 2,048 pixels each way for ground that goes on every way.
 * The chunk at column `c` and row `r` lives in the place its numbers wrap to, so the window follows
 * the camera without copying anything: a place is taken by whichever chunk the view needs there,
 * and a chunk behind gives its place to one ahead. A view is laid in at most four parts, where the
 * window wraps. A source with bounds has a window of its whole ground, as far as the card's largest
 * sheet allows: a yard alone (its land and the forest round it, 20 chunks by 20 on the guild's land)
 * is kept whole, as long as the page, on one sheet as large as it ever was.
 *
 * What the view needs and lacks is painted before the frame is drawn, nearest its middle first: the
 * page's first view, a view that has outrun the painting, a plot that changed hands. No frame waits
 * for more than `SHOWN_MS` of it, though: a view that needs more (the furthest zoom on a page just
 * opened) shows the source's flat colours where it is not painted yet, and the frames after it go
 * on. The rest of the window is painted ahead of need, a small step at a time in the time frames
 * have left, at the plan's zoom too: nearest the way the camera is going first, and the window laid
 * out ahead of it.
 *
 * Where the land's workers are there (`floorHelp`, `map/pool.ts`), a chunk of the country's ground
 * alone (`GroundSource.plain`) is painted by them instead, with the page's own function from the same
 * region, in the order painting ahead would paint it, and put on the sheet as it comes, in the same
 * share of a frame; only if it is still wanted then. A chunk a yard's land lies over is still the
 * page's to paint. A view that has outrun them is laid rough where they have its chunks in hand.
 *
 * What a chunk shows is its key (`GroundSource.key`). While a plot's undergrowth comes down, its
 * chunks as they will be are painted beside the ground, at once and whole, and shown where the
 * clearing has reached; they become the ground once it is done.
 *
 * The chunks lie where they lie in the country, not in the page's space: when another yard comes to
 * run and the page's places move (`origin.ts`), every chunk keeps its place on the sheet and what it
 * shows, and only what its key now says another thing is painted again (your own yards key the same
 * running or laid, `art/sited.ts`). So crossing onto your outpost's land paints nothing again.
 */

import type { Land, Plot } from "@sequoia-leaf/factory";
import { aheadUntil, screenFrameMs } from "@sequoia-leaf/kit/pace.ts";
import type { Painter, Sheet } from "@sequoia-leaf/kit/painter.ts";
import { clamp, makeCanvas, type Pt } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "./art/belts.ts";
import { backIn, Errands, FarView, type FloorHelp, floorHelp, type Lacking } from "./floor-help.ts";
import { type Box, type Cleared, type GroundSource, paint } from "./ground-source.ts";
import type { Sign } from "./layout.ts";
import { onMove } from "./origin.ts";
import { shapes } from "./shapes.ts";

/** How fast a plot's undergrowth comes down, in art pixels a second from where it began (`S.clearing`), and at the least how far it goes. */
export const CLEARS = { speed: 260, reach: 420 } as const;

/** A chunk of the ground: a whole number of tiles each way, and a plot (sixteen tiles by twelve) is two chunks by two. */
export const CHUNK = { w: 128, h: 96 } as const;
/** The longest a frame waits for the ground its view lacks, in milliseconds: past it, the chunk being painted is the last. */
const SHOWN_MS = 50;
/** Frames in a row with no time left after which a step is painted anyway, so the window is painted where every frame is long. */
const STARVED = 8;
/**
 * The longest side of the window's sheet, where the card allows as much: 2,048, and 2,560 on a large
 * screen (`largeScreen`) with the WebGL painter, where it holds a near step one further out (2 on a 2560
 * by 1440 screen, where 2,048 holds only 3) for a trap driven on open ground or in a lane. The 2D
 * painter keeps 2,048: there the larger step drops frames.
 */
const SIDE = { most: 2048, large: 2560 } as const;
/** A screen at least this many CSS pixels across is large: a desktop's monitor, not a laptop's or a phone's. */
const LARGE_CSS = 1800;

/** Whether a screen so many CSS pixels across is large enough for the larger window. */
export const largeScreen = (cssWide: number): boolean => cssWide >= LARGE_CSS;
/** Painting ahead aims where the camera will be this many milliseconds on, at the speed it has gone lately. */
const LEAD_MS = 1000;
/** The camera's speed is taken up over about this many milliseconds, so one uneven frame does not swing the aim. */
const EASE_MS = 250;

/**
 * Whose the land is this frame: the plots cleared, and those being cleared (owned a moment ago, their
 * undergrowth coming down); and all of it as one line, which differs whenever any chunk's key may.
 */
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
  plots.forEach((plot, n) => {
    if (clearing.has(plot.plot) && L.owned[n] !== true) clearing.delete(plot.plot);
  });
  const now = plots.flatMap((plot, n) => (clearing.has(plot.plot) ? [n] : []));
  return handsOf(plots.length, (n) => L.owned[n] === true && !now.includes(n), now);
}

/** The window's size in art pixels for ground that goes on every way, on a card whose largest sheet is `most` pixels a side, on a `large` screen or not. */
export function windowSize(most: number, large = false): { w: number; h: number } {
  const side = Math.min(most, large ? SIDE.large : SIDE.most);
  return { w: Math.max(1, Math.floor(side / CHUNK.w)) * CHUNK.w, h: Math.max(1, Math.floor(side / CHUNK.h)) * CHUNK.h };
}

/** A run of chunks: the first and last column and row. */
interface Span {
  readonly c0: number;
  readonly r0: number;
  readonly c1: number;
  readonly r1: number;
}
/** A chunk: its column and row, and what it must show. */
interface Wanted {
  readonly c: number;
  readonly r: number;
  readonly key: string;
}

/** A chunk being painted ahead, a step at a time. */
type Busy = Wanted & { readonly steps: Generator<void, void, undefined> };

/** The chunks a box covers. */
const spanOf = (b: Box): Span => ({
  c0: Math.floor(b.x / CHUNK.w),
  r0: Math.floor(b.y / CHUNK.h),
  c1: Math.floor((b.x + b.w - 1) / CHUNK.w),
  r1: Math.floor((b.y + b.h - 1) / CHUNK.h),
});
const holds = (s: Span, c: number, r: number): boolean => c >= s.c0 && c <= s.c1 && r >= s.r0 && r <= s.r1;
/** A number wrapped into 0 to `n`. */
const wrap = (a: number, n: number): number => ((a % n) + n) % n;
const middle = (b: Box): Pt => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
/** The chunk a point is in, as one line. */
const cellOf = (p: Pt): string => `${Math.floor(p.x / CHUNK.w)},${Math.floor(p.y / CHUNK.h)}`;
/** Of the chunks `a` to `b` along a line, the `n` at most round their middle. */
function narrow(a: number, b: number, n: number): [number, number] {
  if (b - a + 1 <= n) return [a, b];
  const first = Math.floor((a + b + 1 - n) / 2);
  return [first, first + n - 1];
}
/**
 * The `n` chunks along a line round `aim`, holding `need` (the view's own) where they fit, and as far
 * as they can within `bound`; of them, those within it.
 */
function around(
  aim: number,
  n: number,
  need: readonly [number, number] | null,
  bound: readonly [number, number] | null,
): [number, number] {
  let first = aim - Math.floor(n / 2);
  if (need && need[1] - need[0] < n) first = clamp(first, need[1] - n + 1, need[0]);
  if (!bound) return [first, first + n - 1];
  first = Math.max(bound[0], Math.min(first, bound[1] - n + 1));
  return [first, Math.min(first + n - 1, bound[1])];
}
/** How far a chunk's middle is from the way from `a` to `b`, with a quarter of how far along it, so the nearer of two on the way comes first. */
function offWay(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const long = dx * dx + dy * dy;
  const t = long > 0 ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / long, 0, 1) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy) + (t * Math.sqrt(long)) / 4;
}
/** Chunks in the order they are wanted: nearest the way from `from` to `to` first. */
function inOrder(ws: readonly Wanted[], from: Pt, to: Pt): Wanted[] {
  const far = (w: Wanted): number => offWay({ x: (w.c + 0.5) * CHUNK.w, y: (w.r + 0.5) * CHUNK.h }, from, to);
  return ws
    .map((w) => ({ w, far: far(w) }))
    .toSorted((a, b) => a.far - b.far)
    .map((x) => x.w);
}

export class Floor {
  readonly #src: GroundSource;
  readonly #p: Painter;
  /** The clock, in milliseconds. */
  readonly #clock: () => number;
  /** The ground's chunks where it has bounds. */
  readonly #bounds: Span | null;
  /** How many places the window has across and down, and the sheet they are on. */
  readonly #across: number;
  readonly #down: number;
  readonly #sheet: Sheet;
  /** By place: the chunk it holds (column and row), and what it was painted for, or null for nothing. */
  readonly #heldCol: Int32Array;
  readonly #heldRow: Int32Array;
  readonly #key: (string | null)[];
  /** By place: whose the land was (`Hands.whose`) when its key was last found to be what it shows, so it is not asked again until that changes. */
  readonly #sure: (string | null)[];
  /** A chunk is painted on one of these, and then copied to its place: one for what a frame waits for, one for what is painted ahead. */
  readonly #now = makeCanvas(CHUNK.w, CHUNK.h);
  readonly #ahead = makeCanvas(CHUNK.w, CHUNK.h);
  /** The chunks of plots being cleared, as they will be once it is done, by `c,r`; and whose the land was and the window when they were looked for. */
  readonly #next = new Map<string, Wanted & { readonly pic: HTMLCanvasElement }>();
  #nextFor: string | null = null;
  /** The chunk being painted ahead, a step at a time, and what it is for. */
  #busy: Busy | null = null;
  /** Frames in a row that had no time left to paint ahead in. */
  #starved = 0;
  /** The chunks in the land's workers' hands, and what came back from them (`floor-help.ts`); a chunk none could paint is looked for again. */
  readonly #errands = new Errands(
    () => (this.#todo = null),
    () => this.#clock(),
  );
  /** At a far rung, the near view painted ahead for (`floor-help.ts`). */
  readonly #far = new FarView();
  /**
   * What is left to paint ahead, nearest the camera's way last; what for (whose the land is and the
   * window); and the chunks the camera and its aim were in when it was put in order.
   */
  #todo: { readonly for: string; readonly way: string; readonly left: Wanted[] } | null = null;
  /** Where the view's middle was at the last frame and when, and how fast it has gone lately, in pixels a millisecond. */
  #was: (Pt & { readonly at: number }) | null = null;
  readonly #speed = { x: 0, y: 0 };
  /** The window painted ahead at the last frame, and the hands then (whose the yard's plots are; the source's land is read as it is now, `#whose`), for `waiting` and `lacking`. */
  #last: { span: Span | null; given: Hands | null } = { span: null, given: null };
  /**
   * How many of the view's own chunks the last frame laid in flat colours, not painted yet: none once the
   * view is painted (`shown`). With the land's workers, those in their hands or given in the frame, and
   * those the page had no time for; one none took is painted by the page, never laid flat for want of a worker.
   */
  #rough = -1;

  readonly #unmoved: () => void;
  /**
   * Where the chunks' grid lies in the page's space: chunk (`c`, `r`) is the page's box at `c` chunks
   * across and `r` down from here. It moves with the page's places, so each chunk stays where it is in
   * the country. Everything the floor keeps is in the grid's space; the source is asked in the page's.
   */
  readonly #o = { x: 0, y: 0 };

  /** `clock` is the time in milliseconds: the page's own, unless a test gives one; on a `large` screen the window is larger (`windowSize`). */
  constructor(src: GroundSource, p: Painter, clock: () => number = () => performance.now(), large = false) {
    this.#src = src;
    this.#p = p;
    this.#clock = clock;
    // Another yard runs: every place of the page has moved, and the chunks move with them (`moved`).
    this.#unmoved = onMove((dx, dy) => this.moved(dx, dy));
    const b = src.bounds ? spanOf(src.bounds) : null;
    this.#bounds = b;
    // Ground with bounds is kept whole where the card allows; ground that goes on every way has the window.
    const most = b ? { w: p.most, h: p.most } : windowSize(p.most, large);
    this.#across = Math.max(1, Math.min(Math.floor(most.w / CHUNK.w), b ? b.c1 - b.c0 + 1 : Infinity));
    this.#down = Math.max(1, Math.min(Math.floor(most.h / CHUNK.h), b ? b.r1 - b.r0 + 1 : Infinity));
    // The card took everything back and has returned: nothing painted is on it.
    this.#sheet = p.sheet(this.#across * CHUNK.w, this.#down * CHUNK.h, () => this.wipe());
    const places = this.#across * this.#down;
    this.#heldCol = new Int32Array(places);
    this.#heldRow = new Int32Array(places);
    this.#key = Array.from({ length: places }, () => null);
    this.#sure = Array.from({ length: places }, () => null);
  }

  /** Nothing painted is on the card any more: it took everything back and has returned, or the page's space moved. */
  wipe(): void {
    this.#errands.forget();
    this.#busy?.steps.return();
    this.#busy = null;
    this.#key.fill(null);
    this.#sure.fill(null);
    this.#next.clear();
    this.#nextFor = null;
    this.#todo = null;
  }

  /**
   * The page's places moved by (`dx`, `dy`) (another yard runs): the grid goes with them, so every
   * chunk painted shows what it showed, where it was in the country. Its key is looked at again, and
   * a chunk being painted part way, begun for the page's space as it was, is begun again.
   */
  moved(dx: number, dy: number): void {
    this.#o.x += dx;
    this.#o.y += dy;
    this.#busy?.steps.return();
    this.#busy = null;
    this.#sure.fill(null);
    this.#next.clear();
    this.#nextFor = null;
    this.#todo = null;
  }

  /** A box of the page's space in the grid's (`#o`). */
  #grid(b: Box): Box {
    return { x: b.x - this.#o.x, y: b.y - this.#o.y, w: b.w, h: b.h };
  }

  /** Gives the window's memory on the card back: this floor is not laid again. */
  drop(): void {
    this.#unmoved();
    this.#p.drop(this.#sheet);
  }

  /** How many chunks of the window are still to be painted, for a review page waiting for the ground to be whole. */
  /** The window's size in art pixels: what a view may need of it with room to paint ahead (`furthestNear`). */
  get window(): { w: number; h: number } {
    return { w: this.#across * CHUNK.w, h: this.#down * CHUNK.h };
  }

  get waiting(): number {
    const { span, given } = this.#last;
    return span && given ? this.#stale(span, this.#whose(given)).length : this.#key.length;
  }

  /**
   * How many chunks of a view of the page are not painted for what they must show, as the land was
   * last laid or painted ahead for: what laying it would lack. Null before anything was.
   */
  lacking(page: Box): Lacking | null {
    // Whose the land is now: the source's land may have changed since (`revision`, as its parts come).
    const given = this.#last.given;
    if (given === null) return null;
    const hands = this.#whose(given);
    const held = this.#held(this.#grid(page));
    const stale = held ? this.#stale(held, hands) : [];
    const chunks = held ? (held.c1 - held.c0 + 1) * (held.r1 - held.r0 + 1) : 0;
    // In hand for what it must show now: one asked for what it showed before is lacking as any other.
    const inHand = stale.filter((w) => this.#errands.has(w.c, w.r, w.key)).length;
    return { all: stale.length, yards: stale.filter((w) => !this.#plain(w)).length, inHand, chunks };
  }

  /** Whether the last frame's view was laid all painted, none of it in flat colours: what you see is whole, whatever of the window round it is still to come. */
  get shown(): boolean {
    return this.#rough === 0;
  }

  /** A chunk's box, in the page's pixels: what the source is asked for. */
  #boxOf(c: number, r: number): Box {
    return { x: c * CHUNK.w + this.#o.x, y: r * CHUNK.h + this.#o.y, w: CHUNK.w, h: CHUNK.h };
  }

  /** The place a chunk lives in. */
  #placeOf(c: number, r: number): number {
    return wrap(r, this.#down) * this.#across + wrap(c, this.#across);
  }

  /** Whether a chunk's place holds it, painted for `key`. */
  #has(c: number, r: number, key: string): boolean {
    const k = this.#placeOf(c, r);
    return this.#key[k] === key && this.#heldCol[k] === c && this.#heldRow[k] === r;
  }

  /** A run of chunks within the ground's bounds, or null where none is. */
  #clip(s: Span): Span | null {
    const b = this.#bounds;
    if (!b) return s;
    const out = {
      c0: Math.max(s.c0, b.c0),
      r0: Math.max(s.r0, b.r0),
      c1: Math.min(s.c1, b.c1),
      r1: Math.min(s.r1, b.r1),
    };
    return out.c0 <= out.c1 && out.r0 <= out.r1 ? out : null;
  }

  /** The chunks of a view the window holds: those within the ground, as many as it has places for round the view's middle. */
  #held(view: Box): Span | null {
    const s = this.#clip(spanOf(view));
    if (!s) return null;
    const [c0, c1] = narrow(s.c0, s.c1, this.#across);
    const [r0, r1] = narrow(s.r0, s.r1, this.#down);
    return { c0, r0, c1, r1 };
  }

  /** The window's chunks for a view: as many as it has places for, round where the camera is going, holding the view's own, within the ground. */
  #wanted(view: Box, aim: Pt): Span {
    const v = this.#held(view);
    const b = this.#bounds;
    const [c0, c1] = around(Math.floor(aim.x / CHUNK.w), this.#across, v && [v.c0, v.c1], b && [b.c0, b.c1]);
    const [r0, r1] = around(Math.floor(aim.y / CHUNK.h), this.#down, v && [v.r0, v.r1], b && [b.r0, b.r1]);
    return { c0, r0, c1, r1 };
  }

  /** The chunks of a run that are not painted for what they must show, with what that is. */
  #stale(s: Span, hands: Hands): Wanted[] {
    const out: Wanted[] = [];
    for (let r = s.r0; r <= s.r1; r++)
      for (let c = s.c0; c <= s.c1; c++) {
        const k = this.#placeOf(c, r);
        if (this.#sure[k] === hands.whose && this.#heldCol[k] === c && this.#heldRow[k] === r) continue;
        const key = this.#src.key(this.#boxOf(c, r), hands.cleared);
        if (this.#has(c, r, key)) this.#sure[k] = hands.whose;
        else out.push({ c, r, key });
      }
    return out;
  }

  /** Copies a chunk's picture to its place, painted for `key`: whatever was there, and whatever was being painted ahead for it, gives way. */
  #keep(c: number, r: number, pic: HTMLCanvasElement | ImageData, key: string): void {
    const k = this.#placeOf(c, r);
    this.#sheet.put(pic, wrap(c, this.#across) * CHUNK.w, wrap(r, this.#down) * CHUNK.h);
    this.#heldCol[k] = c;
    this.#heldRow[k] = r;
    this.#key[k] = key;
    this.#sure[k] = null;
    if (this.#busy && this.#placeOf(this.#busy.c, this.#busy.r) === k) {
      this.#busy.steps.return();
      this.#busy = null;
    }
  }

  /**
   * Brings a chunk to what it must show, at once: from the picture made while its plot was being
   * cleared, if that is what it shows now, else painted.
   */
  #bring(w: Wanted, cleared: Cleared): void {
    const next = this.#next.get(`${w.c},${w.r}`);
    if (next?.key === w.key) return this.#keep(w.c, w.r, next.pic, w.key);
    paint(this.#src, this.#now.g, this.#boxOf(w.c, w.r), cleared);
    this.#errands.paintedHere(this.#help() !== null && !this.#plain(w));
    this.#keep(w.c, w.r, this.#now.c, w.key);
  }

  /**
   * Paints the chunks of a view not painted for what they must show, a step at a time (`steps.ts`):
   * for the page as it opens, so that its first frame has all of its ground, as it had when this was
   * done in that frame.
   */
  *ready(page: Box, given: Hands): Generator<void, void> {
    const hands = this.#whose(given);
    const view = this.#grid(page);
    const held = this.#held(view);
    if (!held) return;
    const mid = middle(view);
    for (const w of inOrder(this.#stale(held, hands), mid, mid)) {
      yield* this.#src.painting(this.#now.g, this.#boxOf(w.c, w.r), hands.cleared);
      this.#keep(w.c, w.r, this.#now.c, w.key);
    }
  }

  /**
   * Whose the land is, as one line for the yard's plots and the source's own land together: a source
   * whose land changes under it (the country's, as its parts come) says how often (`revision`), and the
   * floor looks for changed chunks when either moves.
   */
  #whose(hands: Hands): Hands {
    const r = this.#src.revision;
    return r === undefined ? hands : { ...hands, whose: `${hands.whose}|${r}` };
  }

  /**
   * Lays the floor under a view of the page (its corner the picture's): the yard's own floor on each
   * plot `hands.cleared` says, the forest's elsewhere. Whatever of it is not painted for what it must
   * show is painted first, for as long as a frame may wait (`SHOWN_MS`), and the rest is laid in the
   * source's flat colours; the chunks of a plot being cleared, as they will be, are painted first of all.
   * What the land's workers painted is put first, in the share of the frame that began at `frame` (the
   * clock's time: the frame's own beginning, one start with everything else made ahead in it, `aheadUntil`).
   */
  lay(page: Box, given: Hands, frame = this.#clock()): void {
    const hands = this.#whose(given);
    const view = this.#grid(page);
    const { cleared, clearing } = hands;
    const began = this.#clock();
    this.#last.given = given;
    // What the land's workers painted, put on the sheet before the view is laid: in its share of the frame.
    this.#putCame(hands, aheadUntil(frame), this.#held(view));
    const help = this.#help();
    const round = this.#wanted(view, middle(view));
    if (clearing.length > 0) this.#paintNext(round, hands);
    // The clearing is done: what was painted for it becomes the ground, out of view too.
    else if (this.#next.size > 0) this.#cleared(round, cleared);
    const held = this.#held(view);
    if (!held) return;
    const mid = middle(view);
    const lacking = inOrder(this.#stale(held, hands), mid, mid);
    const rough = lacking.filter((w, k) => {
      // The country's ground is the land's workers': in their hands for it, or given now, laid rough till it comes.
      // One none takes (their bound reached, or none would) is the page's, as any other.
      const theirs =
        help !== null &&
        this.#plain(w) &&
        this.#errands.takes(w.c, w.r, w.key, help) &&
        (this.#errands.has(w.c, w.r, w.key) || this.#give(w, help, true));
      if (theirs) {
        this.#errands.fellBehind();
        return true;
      }
      if (k > 0 && this.#clock() - began >= SHOWN_MS) return true;
      this.#bring(w, cleared);
      return false;
    });
    this.#layHeld(view, held);
    this.#rough = rough.length;
    for (const w of rough) this.#layRough(w.c, w.r, view, cleared);
    // A view wider than the window (a land alone larger than it, seen from far out): the rest is flat.
    const all = this.#clip(spanOf(view));
    if (all && (all.c1 - all.c0 >= this.#across || all.r1 - all.r0 >= this.#down))
      for (let r = all.r0; r <= all.r1; r++)
        for (let c = all.c0; c <= all.c1; c++) if (!holds(held, c, r)) this.#layRough(c, r, view, cleared);
  }

  /** Lays the window's chunks of a view, in at most four parts: the sheet's own, cut where the window wraps. */
  #layHeld(view: Box, s: Span): void {
    const W = this.#across * CHUNK.w;
    const H = this.#down * CHUNK.h;
    const x0 = Math.max(view.x, s.c0 * CHUNK.w);
    const y0 = Math.max(view.y, s.r0 * CHUNK.h);
    const x1 = Math.min(view.x + view.w, (s.c1 + 1) * CHUNK.w);
    const y1 = Math.min(view.y + view.h, (s.r1 + 1) * CHUNK.h);
    for (let y = y0, h = 0; y < y1; y += h) {
      h = Math.min(y1 - y, H - wrap(y, H));
      for (let x = x0, w = 0; x < x1; x += w) {
        w = Math.min(x1 - x, W - wrap(x, W));
        this.#p.from(this.#sheet, wrap(x, W), wrap(y, H), w, h, x - view.x, y - view.y);
      }
    }
  }

  /** A chunk not painted yet, in the source's flat colours: a colour a tile, within the ground (the view in the grid's space, the tiles the page's). */
  #layRough(c: number, r: number, grid: Box, cleared: Cleared): void {
    const at = this.#boxOf(c, r);
    const view = { ...grid, x: grid.x + this.#o.x, y: grid.y + this.#o.y };
    const e = this.#src.bounds ?? at;
    const x0 = Math.max(at.x, e.x);
    const y0 = Math.max(at.y, e.y);
    const x1 = Math.min(at.x + at.w, e.x + e.w);
    const y1 = Math.min(at.y + at.h, e.y + e.h);
    for (let ty = Math.floor(y0 / TILE); ty * TILE < y1; ty++)
      for (let tx = Math.floor(x0 / TILE); tx * TILE < x1; tx++) {
        const x = Math.max(x0, tx * TILE);
        const y = Math.max(y0, ty * TILE);
        const w = Math.min(x1, (tx + 1) * TILE) - x;
        const h = Math.min(y1, (ty + 1) * TILE) - y;
        this.#p.rect(x - view.x, y - view.y, w, h, this.#src.rough(tx, ty, cleared));
      }
  }

  /** Paints the window's chunks under the plots being cleared as they will be once cleared, each once, at once. */
  #paintNext(s: Span, hands: Hands): void {
    const scan = `${hands.whose} ${s.c0},${s.r0},${s.c1},${s.r1}`;
    if (this.#nextFor === scan) return;
    this.#nextFor = scan;
    const after: Cleared = (plot) => hands.cleared(plot) || hands.clearing.includes(plot);
    for (let r = s.r0; r <= s.r1; r++)
      for (let c = s.c0; c <= s.c1; c++) {
        const b = this.#boxOf(c, r);
        const key = this.#src.key(b, after);
        if (this.#next.has(`${c},${r}`) || key === this.#src.key(b, hands.cleared)) continue;
        const made = makeCanvas(CHUNK.w, CHUNK.h);
        paint(this.#src, made.g, b, after);
        this.#next.set(`${c},${r}`, { c, r, key, pic: made.c });
      }
  }

  /** The clearing is done: each chunk painted for it that the window holds round the view, and that shows what it must, becomes the ground. */
  #cleared(s: Span, cleared: Cleared): void {
    for (const n of this.#next.values())
      if (holds(s, n.c, n.r) && !this.#has(n.c, n.r, n.key) && n.key === this.#src.key(this.#boxOf(n.c, n.r), cleared))
        this.#keep(n.c, n.r, n.pic, n.key);
    this.#next.clear();
    this.#nextFor = null;
  }

  /**
   * Lays what plot `n` of a land, being cleared, will be over what `lay` laid, on the plot's own tiles
   * alone (its tiles as rectangles, `shapes.ts`): the caller masks it to where the clearing has reached.
   */
  layClearing(view: Box, land: Land, n: number): void {
    for (const plot of shapes(land)[n]?.rects ?? []) {
      const box: Box = { x: plot.x * TILE, y: plot.y * TILE, w: plot.w * TILE, h: plot.h * TILE };
      for (const next of this.#next.values()) {
        // Both in the page's space.
        const at = this.#boxOf(next.c, next.r);
        const x0 = Math.max(box.x, at.x);
        const y0 = Math.max(box.y, at.y);
        const x1 = Math.min(box.x + box.w, at.x + CHUNK.w);
        const y1 = Math.min(box.y + box.h, at.y + CHUNK.h);
        if (x1 > x0 && y1 > y0)
          this.#p.part(next.pic, x0 - at.x, y0 - at.y, x1 - x0, y1 - y0, x0 - view.x, y0 - view.y);
      }
    }
  }

  /** Where the camera is going: from the view's middle, as far as it goes in `LEAD_MS` at the speed it has gone lately. */
  #way(view: Box): { from: Pt; to: Pt } {
    const now = this.#clock();
    const from = middle(view);
    const was = this.#was;
    this.#was = { ...from, at: now };
    const v = this.#speed;
    if (was && now > was.at) {
      const dt = now - was.at;
      // Sent across the land at once, the camera has no speed.
      const jumped = Math.abs(from.x - was.x) > view.w || Math.abs(from.y - was.y) > view.h;
      const k = jumped ? 1 : Math.min(1, dt / EASE_MS);
      v.x += ((jumped ? 0 : (from.x - was.x) / dt) - v.x) * k;
      v.y += ((jumped ? 0 : (from.y - was.y) / dt) - v.y) * k;
    }
    return { from, to: { x: from.x + v.x * LEAD_MS, y: from.y + v.y * LEAD_MS } };
  }

  /**
   * Paints ahead of need in what is left of a frame that began at `began` (the clock's time), on a
   * screen whose frames come every `frame` milliseconds (the page's, `screenFrameMs`), for the
   * camera's view (in the page's pixels): the window laid out round where the camera is going, its
   * chunks nearest that way first, a step at a time (`GroundSource.painting`); nothing once the frame
   * has run long, but a step after `STARVED` such frames.
   */
  paintAhead(given: Hands, page: Box, began: number, frame = screenFrameMs()): void {
    const hands = this.#whose(given);
    // At a far rung, the near view it comes back in to (`backIn`), and that alone: no floor is laid there.
    const back = this.#far.for(backIn.view, backIn.coming);
    const view = this.#grid(back ?? page);
    const way = this.#way(view);
    const span = (back !== null && this.#held(view)) || this.#wanted(view, way.to);
    this.#last = { span, given };
    // While the view waits to come back in, the far picture held still, what it waits on is asked at once,
    // whatever the room, and the page paints beside the workers what they have not taken, in the frame's
    // whole time. Else what is made ahead shares one budget of the frame's time with the far map's (`aheadUntil`).
    const waiting = back !== null && backIn.coming;
    const until = waiting ? began + frame : aheadUntil(began, frame);
    this.#errands.sweep();
    this.#putCame(hands, until, null);
    const todo = `${hands.whose} ${span.c0},${span.r0},${span.c1},${span.r1}`;
    if (this.#todo?.for === todo && this.#todo.left.length === 0 && !this.#busy) return;
    const late = this.#clock() >= until;
    this.#letGo(span, hands);
    const left = this.#left(todo, way, span, hands);
    // The land's workers take the country's ground alone, nearest the way first, as many as they have room for.
    const help = this.#help();
    if (help !== null) this.#ask(left, help, waiting);
    if (late && ++this.#starved < STARVED) return;
    this.#starved = 0;
    // What the workers had no room for stays theirs while they keep up; when they fall behind, or the view waits, the page paints it too.
    this.#paintHere(left, hands, until, late, this.#errands.leaves(help, waiting));
  }

  /** Paints ahead on the page's thread, a step at a time until `until` (one step at least where the frame was `late`): what the land's workers do not take (`helped`). */
  #paintHere(left: Wanted[], hands: Hands, until: number, late: boolean, helped: boolean): void {
    for (let first = late; first || this.#clock() < until; first = false) {
      const b = this.#busy ?? this.#start(left, hands, helped);
      if (!b) return;
      if (!b.steps.next().done) continue;
      this.#busy = null;
      this.#errands.paintedHere(this.#help() !== null && !this.#plain(b));
      this.#keep(b.c, b.r, this.#ahead.c, b.key);
    }
  }

  /** The land's workers, where they are there and the source has the country's ground for them to paint. */
  #help(): FloorHelp | null {
    return this.#src.plain === undefined || !this.#errands.trusted ? null : floorHelp.now();
  }

  /** The floor's chunks painted by the land's workers and on the page's thread (`Errands.counts`): for a review page. */
  get counts(): Errands["counts"] {
    return this.#errands.counts;
  }

  /** Gives the land's workers what of `left` they may paint (the country's ground alone), nearest the camera's way first, as many as they have room for. */
  #ask(left: Wanted[], help: FloorHelp, waited = false): void {
    let room = waited ? this.#errands.waitRoom(help) : this.#errands.room(help);
    for (let i = left.length - 1; i >= 0 && room > 0; i--) {
      const w = left[i];
      if (w === undefined) continue;
      if (this.#has(w.c, w.r, w.key) || this.#errands.has(w.c, w.r, w.key)) left.splice(i, 1);
      else if (this.#give(w, help, waited, waited)) {
        left.splice(i, 1);
        room--;
      }
    }
  }

  /** A chunk given to the land's workers, where it is the country's ground alone (`urgent`: a view lacks it now); says whether it was. */
  #give(w: Wanted, help: FloorHelp, urgent: boolean, first = false): boolean {
    const at = this.#src.plain?.(this.#boxOf(w.c, w.r)) ?? null;
    return at !== null && this.#errands.give(w.c, w.r, w.key, { ...at, ...CHUNK }, help, urgent, first);
  }

  /**
   * Puts on the sheet what the land's workers painted, until `until` on the clock (the frame's share):
   * each only if it is still wanted (in the window, for what it must show now, and not painted since);
   * what is not is let go. The rest waits for the next frame.
   */
  #putCame(hands: Hands, until: number, needs: Span | null): void {
    const span = this.#last.span;
    // What is no longer wanted is let go first, however long the frame has run: what waits stays bounded.
    this.#errands.letGo((c, r, key) => {
      const now = this.#src.key(this.#boxOf(c, r), hands.cleared);
      return span !== null && holds(span, c, r) && now === key && !this.#has(c, r, now);
    });
    // In bursts: once due, all that came, in the frame's share and the frames after; one a frame at least.
    if (!this.#errands.due((c, r) => needs !== null && holds(needs, c, r))) return;
    for (let first = true; this.#errands.waiting && (first || this.#clock() < until); first = false) {
      const got = this.#errands.next();
      if (got === undefined) return;
      const t = this.#clock();
      this.#keep(got.c, got.r, new ImageData(got.pixels, CHUNK.w, CHUNK.h), got.key);
      this.#errands.put(this.#clock() - t);
    }
  }

  /**
   * What is left to paint ahead of the window `todo` names, nearest the camera's way last: put in
   * order again each time the camera, or where it is going, comes into another chunk.
   */
  #left(todo: string, way: { from: Pt; to: Pt }, span: Span, hands: Hands): Wanted[] {
    const along = `${cellOf(way.from)} ${cellOf(way.to)}`;
    const was = this.#todo;
    if (was?.for === todo && was.way === along) return was.left;
    const left = was?.for === todo ? was.left : this.#stale(span, hands);
    this.#todo = { for: todo, way: along, left: inOrder(left, way.from, way.to).toReversed() };
    return this.#todo.left;
  }

  /** Stops painting ahead a chunk the window no longer holds, or one whose key has changed. */
  #letGo(span: Span, hands: Hands): void {
    const busy = this.#busy;
    if (
      !busy ||
      (holds(span, busy.c, busy.r) && this.#src.key(this.#boxOf(busy.c, busy.r), hands.cleared) === busy.key)
    )
      return;
    busy.steps.return();
    this.#busy = null;
  }

  /** Whether a chunk is the country's ground alone (`GroundSource.plain`). */
  #plain(w: Wanted): boolean {
    return (this.#src.plain?.(this.#boxOf(w.c, w.r)) ?? null) !== null;
  }

  /**
   * Begins painting ahead the next chunk left, nearest the camera's way first: those painted already or
   * in the workers' hands are taken off the list; the country's ground alone, while the workers have it
   * (`helped`), is left on it for them; none when nothing is left for the page.
   */
  #start(left: Wanted[], hands: Hands, helped = false): Busy | null {
    this.#busy = null;
    for (let i = left.length - 1; i >= 0; i--) {
      const w = left[i];
      if (w === undefined) continue;
      if (this.#has(w.c, w.r, w.key) || this.#errands.has(w.c, w.r, w.key)) left.splice(i, 1);
      else if (!helped || !this.#plain(w) || !this.#errands.theirs(w.c, w.r)) {
        left.splice(i, 1);
        this.#busy = { ...w, steps: this.#src.painting(this.#ahead.g, this.#boxOf(w.c, w.r), hands.cleared) };
        break;
      }
    }
    return this.#busy;
  }
}

/** The page's floor, and the ground source it was opened on. */
const page: { floored: { readonly src: GroundSource; readonly floor: Floor } | null } = { floored: null };

/** The floor on the screen, for a ground source: made for it the first time (its window as large as the screen and painter are then), the last one let go of. */
export function floorFor(src: GroundSource, p: Painter): Floor {
  if (page.floored?.src !== src) {
    page.floored?.floor.drop();
    page.floored = { src, floor: new Floor(src, p, undefined, largeFor(p)) };
  }
  return page.floored.floor;
}

/** Whether the page's floor, painted by `p`, has the larger window: the WebGL painter on a large screen. */
const largeFor = (p: Pick<Painter, "webgl">): boolean => p.webgl && largeScreen(window.innerWidth);

/**
 * The window the page's floor has, painted by `p`, for ground that goes on every way (the country's),
 * whatever ground it paints now: a yard alone's is its whole ground, which may be larger.
 */
export const openWindow = (p: Pick<Painter, "webgl" | "most">): { w: number; h: number } =>
  windowSize(p.most, largeFor(p));

/** The ground the page's floor is painted from, once it has one: for a review page timing a chunk's painting. */
export const floorSource = (): GroundSource | null => page.floored?.src ?? null;

/** Where the page's floor's chunks were painted (`Errands.counts`), for a review page; null with no floor. */
export const floorCounts = (): Floor["counts"] | null => page.floored?.floor.counts ?? null;

/** How many chunks of a view the page's floor has not painted (`Floor.lacking`); null with no floor, or nothing laid or painted ahead yet. */
export const floorLacking = (view: Box): Lacking | null => page.floored?.floor.lacking(view) ?? null;

/** The page's floor's window, in art pixels, once it has one. */
export const floorWindow = (): { w: number; h: number } | null => page.floored?.floor.window ?? null;

/** How many chunks of the floor's window are still to be painted, for a review page waiting for the ground to be whole. */
/** Whether the floor's last frame showed the view all painted (`Floor.shown`): false before there is a floor. */
export const floorShown = (): boolean => page.floored?.floor.shown ?? false;
export const floorWaiting = (): number | null => page.floored?.floor.waiting ?? null;
