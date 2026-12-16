/**
 * The searches a press starts in the country, made off the frame: the way a walk or a drive takes
 * (`way.ts`, `trap-way.ts`), the way by the roads (`route.ts`), where a trap called to a gate waits
 * (`abroad.ts`). No search is made inside a press's handler or holds a frame: each is a generator, run
 * by the mover it is for a slice of each frame (`sliceBegins`, `SEARCH_MS` for all of them together),
 * which yields when that is spent ("slice") and when it meets land whose solid has not come ("land":
 * the land's workers are asked for it, `solid.ts`), and goes on from there: as that land comes, in
 * what is left of the frame's share (`landCame`, `sliceResumes`), else in a later frame. A mover waits
 * for its land, not for a frame for each block of it as well. A search's first turn in a frame takes a
 * step whatever is left of the share (`Wanted.step`): on a page starved of time, where the share is
 * spent before its turn comes (a slow phone, a clock that jumps), it comes to the same way later, never
 * not at all.
 *
 * A walk or a drive never starts across land whose solid has not come: the mover stands (drawing up
 * if it was going) until its way is found, and its ring shows where it is going meanwhile; nothing is
 * said, as it is a moment, but the trap's words say it is setting off.
 *
 * Where all the land is there as it is read (a yard's solid, a test's, a review page with no workers),
 * a search runs to its end at once (`drain`), as every search did before.
 */

import { blocked, type Place, type Solid } from "@sequoia-leaf/factory";

/**
 * Whether a mover waits on a search now: the trap setting off, its way not found yet (`Trap.settingOff`,
 * "Setting off"). While one does, the land's workers give that search's blocks of feet every turn: the
 * floor's chunks painted ahead and what stands wait (`map/pool.ts`).
 */
export const moverWaits: { now: () => boolean } = { now: () => false };

/**
 * Land a search waits for came between frames (a block of feet from the land's workers, `solid.ts`):
 * the searches being made go on now, in what is left of this frame's share (`Abroad`, `sliceResumes`).
 */
export const landCame: { now: () => void } = { now: () => undefined };

/**
 * How many frames an answer is held once it is found, before it is given: a review's (`test/drives.ts`),
 * for answers landing as late as a slow machine's do, a set delay. None on a page.
 */
export const answering = { after: 0 };

/** What a search yields: its share of the frame is spent, or it met land whose solid has not come. */
export type Ask = "slice" | "land";

/** A search: run a slice at a time, it gives back what it found. */
export type Search<T> = Generator<Ask, T, void>;

/** The milliseconds of a frame the searches being made take together, at most, on the page's thread. */
export const SEARCH_MS = 3;

/** When the searches must stop now, on the page's clock; this frame's share, and how much of it they have taken; and which frame it is. */
// The page and the server use the same monotonic time budget. No DOM types in the walking rules.
declare const performance: { now(): number };
const slice = { until: Number.POSITIVE_INFINITY, share: SEARCH_MS, taken: 0, frame: 0 };

/** The searches' share of this frame begins (as the movers are stepped), and the land read for them (`land`) is needed afresh. */
export function sliceBegins(ms = SEARCH_MS, land?: LandAsk): void {
  Object.assign(slice, { until: performance.now() + ms, share: ms, taken: 0, frame: slice.frame + 1 });
  land?.frame?.();
}

/**
 * Land came between frames: the searches may go on until what is left of this frame's share is taken;
 * whether any is left. The share is the frame's, wherever in it the searches run: never more in all.
 */
export function sliceResumes(): boolean {
  const left = slice.share - slice.taken;
  slice.until = performance.now() + left;
  return left > 0;
}

/** Whether this frame's share is spent. */
export const spent = (): boolean => performance.now() > slice.until;

/**
 * The land a search reads the solid of: whether the land over a box (the page's pixels) has come,
 * the land's workers asked for whatever of it has not; and how many reads so far met land that has
 * not come (the solid says `NOT_YET` there, solid until it comes).
 */
export interface LandAsk {
  /** Whether the land over a box has come, the rest asked for; what is read so is needed (kept) this frame and the next. */
  ready(x0: number, y0: number, x1: number, y1: number): boolean;
  readonly missed: number;
  /** A frame begins (`sliceBegins`): what the frame before it needed is kept one frame more, and then may go. */
  frame?(): void;
  /** A frame's turn for land none could make off the page's thread, made on it: a block at most (`solid.ts`). */
  tend?(): void;
}

/** Land that is all there as it is read: a yard's solid, a test's, a country made on the page. */
export const ALL_LAND: LandAsk = { ready: () => true, missed: 0 };

/** Why nothing may stand on land whose solid has not come yet (`solid.ts`): solid until it comes. */
export const NOT_YET = "not-yet";

/** Pixels round a square of a search whose land must have come before it is looked from: its neighbours and their feet. */
const AROUND = 24;

/** Waits until the land round a place (`r` pixels each way) has come. */
export function* landAt(land: LandAsk, x: number, y: number, r = AROUND): Search<void> {
  while (!land.ready(x - r, y - r, x + r, y + r)) yield "land";
}

/** How long a stretch of a straight line is, in pixels, whose land is asked for and judged at once: a few blocks of the solid. */
export const STRETCH = 2048;

/** Waits until the land along a straight line, and `r` pixels either side, has come: all of it asked for at once (a stretch, at most). */
function* landAlong(land: LandAsk, ax: number, ay: number, bx: number, by: number, r: number): Search<void> {
  for (;;) {
    const long = Math.hypot(bx - ax, by - ay);
    const steps = Math.max(1, Math.ceil(long / 256));
    let all = true;
    for (let k = 0; k <= steps; k++) {
      const [x, y] = [ax + ((bx - ax) * k) / steps, ay + ((by - ay) * k) / steps];
      // Each part asked, whether or not one before it has come: the workers make them side by side.
      if (!land.ready(x - r, y - r, x + r, y + r)) all = false;
    }
    if (all) return;
    yield "land";
  }
}

/** How far ahead a straight way is judged at once, in pixels (a few stretches): a mover goes that far and looks on from there. */
export const REACH = 4 * STRETCH;

/**
 * How far a mover's feet (`room` either side) go straight from one place toward another: why they
 * cannot (`blocked`), or null, and where the line judged ends: the other place, or `REACH` along the
 * line toward it, ahead of the mover, from where it is judged on as the mover comes. Judged a stretch at
 * a time (`STRETCH`), each once its land has come: a line across the country asks for no more land at
 * once than a stretch's, and what is in hand is never thrown out.
 */
export function* clearAlong(
  solid: Solid,
  land: LandAsk,
  a: Place,
  b: Place,
  room: number,
): Search<{ readonly why: string | null; readonly to: Place }> {
  const long = Math.hypot(b.x - a.x, b.y - a.y);
  const share = long <= REACH ? 1 : REACH / long;
  const to = share === 1 ? b : { x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share };
  const stretches = Math.max(1, Math.ceil((long * share) / STRETCH));
  for (let k = 0; k < stretches; k++) {
    const [p, q] = [(k / stretches) * share, ((k + 1) / stretches) * share];
    const [px, py, qx, qy] = [
      a.x + (b.x - a.x) * p,
      a.y + (b.y - a.y) * p,
      a.x + (b.x - a.x) * q,
      a.y + (b.y - a.y) * q,
    ];
    yield* landAlong(land, px, py, qx, qy, room + 2);
    const why = blocked(solid, px, py, qx, qy, room);
    if (why !== null) return { why, to };
    // Between its stretches, its share of the frame spent: the next in the next. After its last, its caller says.
    if (k + 1 < stretches && spent()) yield "slice";
  }
  return { why: null, to };
}

/**
 * What one owner (a walker, a trap, a call of the trap to a gate) is waiting to be answered: a search
 * asked for now and answered later, by its number. Asking again, or anything that supersedes what it
 * was for (`drop`: a tap, a halt, the menu, getting up or down, a newer search), makes every answer
 * before it nothing; an answer still wanted is given whole to what it was asked for (`answer`), which
 * replaces whatever the owner did meanwhile.
 */
export class Wanted<T> {
  #n = 0;
  /** The frame it last took a slice in (`slice.frame`). */
  #frame = -1;
  /** What the search waited on found, held until a frame (`answering.after`). */
  #found: { readonly value: T; readonly at: number } | null = null;
  #now: {
    readonly n: number;
    readonly search: Search<T>;
    readonly answer: (found: T) => void;
    readonly to: Place | null;
  } | null = null;

  /** A search asked for (and where it is for, for a ring); any before it is answered with nothing. */
  ask(search: Search<T>, answer: (found: T) => void, to: Place | null = null): void {
    this.#n++;
    this.#now = { n: this.#n, search, answer, to };
    this.#found = null;
  }

  /** What it was for is superseded: no answer before now is given. */
  drop(): void {
    this.#n++;
    this.#now = null;
    this.#found = null;
  }

  /** Whether a search is waited on; and where it is for. */
  get pending(): boolean {
    return this.#now !== null;
  }
  get to(): Place | null {
    return this.#now?.to ?? null;
  }

  /** A slice of the search waited on (a step at least, at its first turn in a frame): its answer given once it ends, if it is the one wanted still. */
  step(): void {
    const w = this.#now;
    if (w === null) return;
    if (this.#found === null) {
      const first = this.#frame !== slice.frame;
      this.#frame = slice.frame;
      const found = runSlice(w.search, first);
      if (found === PENDING || w.n !== this.#n) return;
      this.#found = { value: found, at: slice.frame + answering.after };
    }
    if (slice.frame < this.#found.at) return;
    const { value } = this.#found;
    [this.#now, this.#found] = [null, null];
    w.answer(value);
  }
}

/** Reads the solid (`read`, which keeps nothing) until a read meets no land that has not come, waiting for it between tries. */
export function* settled<T>(land: LandAsk, read: () => T): Search<T> {
  for (;;) {
    const was = land.missed;
    const got = read();
    if (land.missed === was) return got;
    yield "land";
  }
}

/** Runs a search to its end now, for land that is all there (`ALL_LAND`); a search that waits for land has none to wait for here. */
export function drain<T>(search: Search<T>): T {
  for (let r = search.next(); ; r = search.next()) {
    if (r.done === true) return r.value;
    if (r.value === "land") throw new Error("A search waited for land, where all of it is there as it is read");
  }
}

/**
 * Runs a search for what is left of this frame's share (a step of it whatever is left, where `first`):
 * what it found once it ends, else `PENDING` (its share spent, or waiting for land) to go on next frame.
 */
export const PENDING: unique symbol = Symbol("pending");
export function runSlice<T>(search: Search<T>, first = false): T | typeof PENDING {
  const began = performance.now();
  try {
    for (let once = first; once || !spent(); once = false) {
      const r = search.next();
      if (r.done === true) return r.value;
      if (r.value === "land") return PENDING;
    }
    return PENDING;
  } finally {
    slice.taken += performance.now() - began;
  }
}
