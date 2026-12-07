/**
 * The searches a press starts in the country, made off the frame: the way a walk or a drive takes
 * (`way.ts`, `trap-way.ts`), the way by the roads (`route.ts`), where a trap called to a gate waits
 * (`abroad.ts`). No search is made inside a press's handler or holds a frame: each is a generator, run
 * by the mover it is for a slice of each frame (`sliceBegins`, `SEARCH_MS` for all of them together),
 * which yields when that is spent ("slice") and when it meets land whose solid has not come ("land":
 * the land's workers are asked for it, `solid.ts`), and goes on in a later frame from there.
 *
 * A walk or a drive never starts across land whose solid has not come: the mover stands (drawing up
 * if it was going) until its way is found, and its ring shows where it is going meanwhile; nothing is
 * said, as it is a moment, but the trap's words say it is setting off.
 *
 * Where all the land is there as it is read (a yard's solid, a test's, a review page with no workers),
 * a search runs to its end at once (`drain`), as every search did before.
 */

/** What a search yields: its share of the frame is spent, or it met land whose solid has not come. */
export type Ask = "slice" | "land";

/** A search: run a slice at a time, it gives back what it found. */
export type Search<T> = Generator<Ask, T, void>;

/** The milliseconds of a frame the searches being made take together, at most, on the page's thread. */
export const SEARCH_MS = 3;

/** When this frame's searches must stop, on the page's clock. */
const slice = { until: Number.POSITIVE_INFINITY };

/** The searches' share of this frame begins (as the movers are stepped). */
export function sliceBegins(ms = SEARCH_MS): void {
  slice.until = performance.now() + ms;
}

/** Whether this frame's share is spent. */
export const spent = (): boolean => performance.now() > slice.until;

/**
 * The land a search reads the solid of: whether the land over a box (the page's pixels) has come,
 * the land's workers asked for whatever of it has not; and how many reads so far met land that has
 * not come (the solid says `NOT_YET` there, solid until it comes).
 */
export interface LandAsk {
  ready(x0: number, y0: number, x1: number, y1: number): boolean;
  readonly missed: number;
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

/** Waits until the land along a straight line, and `r` pixels either side, has come: all of it asked for at once. */
export function* landAlong(land: LandAsk, ax: number, ay: number, bx: number, by: number, r: number): Search<void> {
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
 * Runs a search for what is left of this frame's share: what it found once it ends, else `PENDING`
 * (its share spent, or waiting for land) to go on next frame.
 */
export const PENDING: unique symbol = Symbol("pending");
export function runSlice<T>(search: Search<T>): T | typeof PENDING {
  while (!spent()) {
    const r = search.next();
    if (r.done === true) return r.value;
    if (r.value === "land") return PENDING;
  }
  return PENDING;
}
