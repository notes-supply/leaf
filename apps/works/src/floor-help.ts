/**
 * The floor's chunks in the land's workers' hands (`floor.ts`, `map/pool.ts`): what each is for (its
 * key), and what came back, kept until the floor puts it on its sheet, in a frame's share. A chunk
 * asked before everything painted was forgotten (`forget`: the card took it all back, the page's space
 * moved) is let go when it comes, as a search's late answer is. A chunk the workers could not paint, or
 * held too long, is the page's to paint.
 */
import { aheadUntil, screenFrameMs } from "@sequoia-leaf/kit/pace.ts";

import type { Standing } from "./art/country/standing.ts";
import type { Box } from "./ground-source.ts";

/** What stands round a view, as the countryside has it (`countryside.ts`): asked of the land's workers ahead, and whether it is to hand. */
export interface Round {
  ahead(view: Box): void;
  has(view: Box): boolean;
}

/** What paints chunks of the country's ground, and finds what stands, off the page's thread: the land's workers (`map/pool.ts`). */
export interface FloorHelp {
  /** How many more chunks it may be given now; and how many workers there are. */
  readonly room: number;
  readonly workers: number;
  /** Whether a chunk a view lacks now may be given now: a worker with no block of feet in hand, and no mover waiting on a search. */
  readonly takes: boolean;
  /**
   * What stands in a box of the country, its corner at (`x`, `y`) in the country's pixels, as it comes (null
   * where none could find it); null at once where none will take it now (a trap setting off has their turns).
   */
  stands(x: number, y: number, w: number, h: number): Promise<Standing | null> | null;
  /**
   * A box of the country's ground, its corner at (`x`, `y`) in the country's pixels: its pixels packed,
   * or null where none could paint it. One a view lacks now is `urgent`: taken whatever the room; one
   * the view waits on to come back in is `first` too: painted at once, before the worker's turn.
   */
  ground(
    x: number,
    y: number,
    w: number,
    h: number,
    urgent?: boolean,
    first?: boolean,
  ): Promise<Uint8ClampedArray<ArrayBuffer> | null>;
}

/** The land's workers for the page's floor, as the country has them (`countryside.ts`); none for a yard alone, or where none will start. */
export const floorHelp: { now: () => FloorHelp | null } = { now: () => null };

/**
 * At a far rung, the near view the view comes back in to, as the camera has it (`camera.ts`,
 * `backInView`): painted ahead there in place of the far view (which no floor is laid in), so it is all
 * there before the view comes back in. Null near in.
 */
export const backIn: { view: Box | null; coming: boolean } = { view: null, coming: false };

/**
 * When what the far map makes ahead after a frame that began at `now` stops (`main.ts`: `CountryFar.ahead`,
 * `farAhead`): what is left of the frame's one share (`aheadUntil`), and never less than its own least, a
 * quarter of the screen's frame time and at most 4 ms (with less, less of the rung is drawn ahead before the
 * trap reaches a road, and the move out draws the rest in the page's own step). None while the way back in
 * waits (`backIn.coming`): the far picture is held still and the floor takes the frame's whole time.
 */
export function farAheadUntil(now: number, clock: number = performance.now()): number | null {
  if (backIn.coming) return null;
  return Math.max(aheadUntil(now), clock + Math.min(4, screenFrameMs() / 4));
}

/** What of a view the floor has not painted: how many chunks in all, of them under a yard, and in the land's workers' hands, of how many the view has (`Floor.lacking`). */
export interface Lacking {
  readonly all: number;
  readonly yards: number;
  readonly inHand: number;
  readonly chunks: number;
}

/**
 * Whether a view's floor is not there yet, for the view to come back in to: there once every chunk is
 * painted or in the workers' hands, and no more than an eighth still in hand (the edge a view still
 * moving brings in, which comes in a frame or two, laid in its tiles' colours till then).
 */
export const floorLacks = (l: Lacking | null): boolean => l !== null && (l.all > l.inHand || l.inHand > l.chunks / 8);

/**
 * The view waits at a far rung, the far picture shown, for the near floor it comes back in to, in
 * milliseconds. The land's workers paint it there all along, so it is seldom a frame; past `HELD_MS`
 * something is wrong (a stopped or slow worker), and Leaf is told once, but the far picture stays until
 * the floor is there. Only past `HELD_MOST` does the view come in all the same, what still lacks laid in
 * its tiles' flat colours until it comes.
 */
const HELD_MS = 500;
const HELD_MOST = 2000;

/** Whether the near view coming back in (`view`) lacks its floor (`lacking`) or what stands round it (`round`, asked for it now). */
function backInLacks(view: Box | null, lacking: Lacking | null, round: Round | null): boolean {
  if (view === null || round === null) return floorLacks(lacking);
  round.ahead(view);
  return floorLacks(lacking) || !round.has(view);
}

/**
 * The view's wait at a far rung to come back in (`camera.ts`): its clock, from the first frame that
 * asks to wait. A frame that does not ask (the trap gone back out, the drive over) gives the wait up:
 * its clock and its hold let go, so the next way back in has its own.
 */
export class BackInWait {
  #since: number | null = null;
  #told = false;
  #asked = false;
  /** The near step the view asks to come back in to, while it asks: the view the floor paints ahead is that step's (`camera.ts`, `ease`). */
  #step: number | null = null;
  readonly #clock: () => number;
  readonly #tell: (text: string) => void;

  /** `tell` says to Leaf what went wrong; `clock` the page's, in milliseconds. */
  constructor(tell: (text: string) => void, clock: () => number = () => performance.now()) {
    this.#clock = clock;
    this.#tell = tell;
  }

  /** A frame of the drive's zoom (`zoom`): a wait it does not ask for (the trap gone back out, the drive over) is given up. */
  frame(zoom: () => void): void {
    this.#asked = false;
    zoom();
    if (this.#asked) return;
    this.#letGo();
    this.#step = null;
  }

  /** The near step the view asks to come back in to (`waits`); null while it asks for none. What is waited on is what is painted. */
  get step(): number | null {
    return this.#step;
  }

  /**
   * The view asks to come back in to the near view `view`: whether it waits this frame, while that lacks
   * its floor (`lacking`) or what stands round it, asked of the land's workers for it now (`round`: found
   * on the page as it is shown, that is a frame of 10 to 25 ms).
   */
  waits(
    view: Box | null,
    lacking: Lacking | null,
    round: Pick<Round, "ahead" | "has"> | null,
    step: number | null = null,
  ): boolean {
    this.#asked = true;
    this.#step = step;
    const lacks = backInLacks(view, lacking, round);
    const now = this.#clock();
    if (this.#since === null && lacking !== null && lacking.all > 0) backInWaits.began.push(lacking);
    this.#since ??= now;
    const waited = now - this.#since;
    if (lacks && waited >= HELD_MS && !this.#told) {
      this.#told = true;
      this.#tell(`Works held the far picture over ${HELD_MS} ms for its near floor on the way back in`);
    }
    // Waiting, the floor paints the view it comes back in to as it is (`FarView`), not where it was last painted for.
    backIn.coming = lacks && waited < HELD_MOST;
    if (backIn.coming) return true;
    if (waited > 0)
      Object.assign(backInWaits, {
        count: backInWaits.count + 1,
        ms: backInWaits.ms + waited,
        most: Math.max(backInWaits.most, waited),
        limit: backInWaits.limit + (lacks ? 1 : 0),
      });
    this.#letGo();
    return false;
  }

  #letGo(): void {
    [this.#since, this.#told] = [null, false];
    backIn.coming = false;
  }
}

/** How the waits to come back in went, for a review page: how many, how long in all and the longest (ms), and how many reached the limit. */
export const backInWaits = {
  count: 0,
  ms: 0,
  most: 0,
  limit: 0,
  began: [] as Lacking[],
};

/**
 * The most chunks of the floor out at once: in the land's workers' hands, or come and not yet put on
 * the sheet. Nothing more is asked while that many are out, so what waits to be put is bounded too
 * (64 chunks of 48 KB: 3 MB), however long frames run.
 */
const FLYING_MOST = 64;
/**
 * Chunks each worker may hold while the view waits to come back in: about what it paints in a frame
 * (some 3 ms each). The page paints the rest itself meanwhile, the far picture held still and the
 * frame otherwise free: with one worker the wait is the page's and the worker's together, not the
 * worker's alone behind the far map's pictures.
 */
const WAIT_IN_HAND = 4;

/**
 * A chunk in the workers' hands this long, in milliseconds, is taken back: a stopped or slow worker.
 * The page paints it itself, and gives the workers nothing for `RESTS_MS` after.
 */
export const LATE_MS = 1000;
export const RESTS_MS = 5000;
/**
 * After a view was laid with a chunk of the country's ground still in the workers' hands (they are
 * behind), the page paints what they have no room for itself, in painting ahead's share, for this
 * long, in milliseconds. While they keep up, it leaves it to them.
 */
const BEHIND_MS = 1000;

/** At a far rung, how much of its width or height the view you would come back in to moves before the floor paints it again: a third. */
const FAR_AGAIN = 1 / 3;

/**
 * At a far rung, the near view the floor paints ahead (`backIn`): the one painted for last, until the
 * view you would come back in to has moved `FAR_AGAIN` of its width or height from it, then that one;
 * none near in. So the near floor is painted once for where you are, not every frame as you drive on.
 * While the view waits to come back in (`backIn.coming`), the view it comes back in to, as it is.
 */
export class FarView {
  #at: Box | null = null;

  /** The view to paint ahead for, with `now` the view you would come back in to (null near in), and whether the view waits to come back in to it. */
  for(now: Box | null, coming = false): Box | null {
    const was = this.#at;
    if (now === null) this.#at = null;
    else if (
      coming ||
      was === null ||
      Math.abs(now.x - was.x) > now.w * FAR_AGAIN ||
      Math.abs(now.y - was.y) > now.h * FAR_AGAIN
    )
      this.#at = now;
    return this.#at;
  }
}

/** A chunk the workers painted: its column and row, what it was painted for, its pixels, and when it came (the floor's clock). */
export interface Came {
  readonly c: number;
  readonly r: number;
  readonly key: string;
  readonly pixels: Uint8ClampedArray<ArrayBuffer>;
  readonly at: number;
}

/**
 * What came is put on the card in bursts, not a trickle every frame, so the frames between send the
 * card nothing and the resolution rule can read it (`GlPainter.behind`, four quiet frames): once a
 * view needs one of them now, once `BURST` have come, once all asked are back, or once the first has
 * waited `BURST_MS`.
 */
const BURST = 16;
const BURST_MS = 250;

/** A chunk of the floor wanted: its column and row, and what it must show. */
export interface Chunk {
  readonly c: number;
  readonly r: number;
  readonly key: string;
}

/**
 * What is left to paint ahead (`Floor.#left`), nearest the camera's way last, cut once as it is made into
 * the workers' (`theirs`: the country's ground alone, theirs to paint) and the page's (a yard's land over
 * it), each in the same order; whose a chunk is is kept as the list is put in order again. Nothing is
 * walked each frame to find whose a chunk is: each list is taken from its end.
 */
export class AheadList<W extends Chunk> {
  readonly theirs: W[] = [];
  readonly page: W[] = [];
  /** Each chunk's place in the whole list (nearer, higher), and whose it is. */
  readonly #rank = new Map<W, number>();
  readonly #whose = new Map<W, boolean>();

  /** `left` nearest last; `isTheirs` asked once a chunk, not again for one `was` had. */
  constructor(left: readonly W[], isTheirs: (w: W) => boolean, was: AheadList<W> | null = null) {
    const had = was === null ? null : was.#whose;
    for (const [i, w] of left.entries()) {
      const theirs = had?.get(w) ?? isTheirs(w);
      this.#rank.set(w, i);
      this.#whose.set(w, theirs);
      (theirs ? this.theirs : this.page).push(w);
    }
  }

  get length(): number {
    return this.theirs.length + this.page.length;
  }

  /** Both lists, for putting in order again. */
  all(): W[] {
    return [...this.theirs, ...this.page];
  }

  /**
   * The next for the page to paint, taken off: the page's own while the workers have theirs (`helped`), else
   * the nearer of the two lists' ends; those painted or in hand already (`done`) taken off as met. Null with none.
   */
  next(helped: boolean, done: (w: W) => boolean): W | null {
    for (;;) {
      const [p, t] = [this.page.at(-1), helped ? undefined : this.theirs.at(-1)];
      const fromTheirs = t !== undefined && (p === undefined || (this.#rank.get(t) ?? 0) > (this.#rank.get(p) ?? 0));
      const w = fromTheirs ? this.theirs.pop() : this.page.pop();
      if (w === undefined || !done(w)) return w ?? null;
    }
  }
}

export class Errands {
  /** The chunks in hand, by `c,r`, each when it was given and what for; what came, first first, not put on the sheet yet; and those chunks, by `c,r`, with what for. */
  readonly #flying = new Map<string, { readonly given: number; readonly key: string }>();
  readonly #came: Came[] = [];
  readonly #cameAt = new Map<string, string>();
  /**
   * Chunks given and not answered yet: those in hand, and those taken back as late or forgotten since,
   * which a worker still holds. Each counts against `FLYING_MOST` until its answer comes, whatever came of it.
   */
  #unanswered = 0;
  /** Chunks the workers could not paint, by `c,r`: the page's to paint, until everything is forgotten. */
  readonly #pages = new Set<string>();
  /** When a chunk was last taken back as late: the workers are given nothing for `RESTS_MS` after. */
  #lateAt = Number.NEGATIVE_INFINITY;
  /** When a view was last laid with a chunk still in the workers' hands (`fellBehind`). */
  #behindAt = Number.NEGATIVE_INFINITY;
  /** Told of a chunk none could paint: the floor paints it as any not painted. */
  readonly #failed: () => void;
  /** The floor's clock, in milliseconds. */
  readonly #clock: () => number;
  /** Whether what came is being put: a burst begun (`due`) and not yet done. */
  #burst = false;
  /**
   * Chunks put on the sheet from the workers, and painted on the page's thread (of them those a yard's
   * land lies over), and what came from the workers no longer wanted: for a review page.
   */
  readonly counts = { workers: 0, page: 0, yards: 0, dropped: 0, putMs: 0, late: 0 };

  /** A chunk the workers painted put on the sheet, in `ms`: counted, for a review page. */
  put(ms: number): void {
    this.counts.putMs += ms;
    this.counts.workers++;
  }

  /** A chunk painted on the page's thread: counted, as one a yard's land lies over (`yard`) or not, for a review page. */
  paintedHere(yard: boolean): void {
    this.counts.page++;
    if (yard) this.counts.yards++;
  }

  constructor(failed: () => void, clock: () => number) {
    this.#failed = failed;
    this.#clock = clock;
  }

  /**
   * Whether what came is to be put now: a burst going on, or begun now because a view needs one of it
   * (`needed`), enough came, all asked are back, or the first has waited long enough. It goes on till
   * all that came is put.
   */
  due(needed: (c: number, r: number) => boolean): boolean {
    const first = this.#came[0];
    if (first === undefined) return false;
    this.#burst ||=
      this.#came.length >= BURST ||
      this.#flying.size === 0 ||
      this.#clock() - first.at >= BURST_MS ||
      this.#came.some((x) => needed(x.c, x.r));
    return this.#burst;
  }

  /** How many chunks are out: in the workers' hands (answered or not, `#unanswered`), or come and not yet put (`FLYING_MOST`). */
  get #out(): number {
    return this.#unanswered + this.#came.length;
  }

  /** How many more chunks may be given to `help` now. */
  room(help: FloorHelp): number {
    return Math.max(0, Math.min(help.room, FLYING_MOST - this.#out));
  }

  /** How many more the workers may be given while the view waits to come back in, whatever their room (`WAIT_IN_HAND`). */
  waitRoom(help: FloorHelp): number {
    return Math.max(0, Math.min(FLYING_MOST, WAIT_IN_HAND * help.workers) - this.#out);
  }

  /** Whether the chunk at column `c`, row `r` is the workers' to paint: not one they could not. */
  theirs(c: number, r: number): boolean {
    return !this.#pages.has(`${c},${r}`);
  }

  /** A view was laid with a chunk of the country's ground still in the workers' hands: they are behind. */
  fellBehind(): void {
    this.#behindAt = this.#clock();
  }

  /**
   * Whether painting ahead leaves the country's ground to the workers (`help`): while they keep up (no
   * view laid with a chunk still in their hands for `BEHIND_MS`) and the view does not wait to come
   * back in (`waiting`). Else the page paints what they have no room for too.
   */
  leaves(help: FloorHelp | null, waiting: boolean): boolean {
    if (help === null || waiting || this.#clock() - this.#behindAt < BEHIND_MS) return false;
    // Only while they can take it: room now, or chunks of theirs in hand still being answered. Else it is the page's, as with none.
    return this.room(help) > 0 || this.#flying.size > 0;
  }

  /**
   * Whether a chunk of the country's ground a view lacks now, at column `c`, row `r`, painted for `key`,
   * is the workers' (`help`): not one they could not paint or held too long, the workers trusted, and in
   * their hands for it or one of them free to take it (`FloorHelp.takes`). Else the page paints it, as before.
   */
  takes(c: number, r: number, key: string, help: FloorHelp): boolean {
    if (!this.theirs(c, r) || this.late(c, r) || !this.trusted) return false;
    return this.has(c, r, key) || help.takes;
  }

  /** Lets go of what came and is no longer wanted (`wanted`), however long the frame has run: counted as dropped. */
  letGo(wanted: (c: number, r: number, key: string) => boolean): void {
    for (let i = this.#came.length - 1; i >= 0; i--) {
      const got = this.#came[i];
      if (got === undefined || wanted(got.c, got.r, got.key)) continue;
      this.#came.splice(i, 1);
      if (this.#cameAt.get(`${got.c},${got.r}`) === got.key) this.#cameAt.delete(`${got.c},${got.r}`);
      this.counts.dropped++;
    }
    if (this.#came.length === 0) this.#burst = false;
  }

  /** Whether the workers may be given chunks now: not for `RESTS_MS` after one was late. */
  get trusted(): boolean {
    return this.#clock() - this.#lateAt >= RESTS_MS;
  }

  /**
   * Whether the chunk at column `c`, row `r` was in the workers' hands `LATE_MS` or more: taken back from
   * them, for the page to paint, and the floor told to look for it again (as for one none could paint): out
   * of view before it is painted, it is painted ahead, never left off both lists.
   */
  late(c: number, r: number): boolean {
    const given = this.#flying.get(`${c},${r}`)?.given;
    if (given === undefined || this.#clock() - given < LATE_MS) return false;
    this.#flying.delete(`${c},${r}`);
    this.counts.late++;
    this.#lateAt = this.#clock();
    this.#failed();
    return true;
  }

  /** Every chunk in the workers' hands `LATE_MS` or more taken back; the floor told to look for them again. */
  sweep(): void {
    const now = this.#clock();
    let any = false;
    for (const [at, { given }] of this.#flying)
      if (now - given >= LATE_MS) {
        this.#flying.delete(at);
        this.counts.late++;
        any = true;
      }
    if (!any) return;
    this.#lateAt = now;
    this.#failed();
  }

  /** Whether the chunk at column `c`, row `r` is in the workers' hands painted for `key`, or came so and waits to be put: one asked for what it showed before is not. */
  has(c: number, r: number, key: string): boolean {
    return this.#flying.get(`${c},${r}`)?.key === key || this.#cameAt.get(`${c},${r}`) === key;
  }

  /** Gives `help` a chunk to paint, its box in the country's pixels (`at`), unless as many as may be are in hand (`urgent`, `first`: `FloorHelp.ground`); says whether it was. */
  give(c: number, r: number, key: string, at: Box, help: FloorHelp, urgent: boolean, first = false): boolean {
    // Only when a worker may take it (`FloorHelp.room`, `takes`): none answering null for want of one.
    if (this.#out >= FLYING_MOST || !this.theirs(c, r) || (urgent ? !help.takes : help.room <= 0)) return false;
    const given = this.#clock();
    this.#flying.set(`${c},${r}`, { given, key });
    this.#unanswered++;
    void this.#painted(c, r, key, help.ground(at.x, at.y, at.w, at.h, urgent, first), given);
    return true;
  }

  /**
   * Gives the workers what of their list (`AheadList.theirs`) they may paint, as many as `room`, nearest the
   * camera's way first (its end): taken off as given, or as painted already (`painted`) or in hand. The first
   * one refused ends it (none more may be given now): the list is never walked past what is given.
   */
  ask<W extends Chunk>(left: W[], room: number, painted: (w: W) => boolean, give: (w: W) => boolean): void {
    for (let w = left.at(-1); w !== undefined && room > 0; w = left.at(-1)) {
      const done = painted(w) || this.has(w.c, w.r, w.key);
      if (!done && !give(w)) return;
      if (!done) room--;
      left.pop();
    }
  }

  /** Puts what came once it is due (`needed`: a view needs one of it now), with `put`, until `until` on the clock, one at least; the rest waits. */
  putUntil(until: number, needed: (c: number, r: number) => boolean, put: (got: Came) => void): void {
    if (!this.due(needed)) return;
    for (let first = true; this.waiting && (first || this.#clock() < until); first = false) {
      const got = this.next(needed);
      if (got === undefined) return;
      const t = this.#clock();
      put(got);
      this.put(this.#clock() - t);
    }
  }

  /** The next chunk that came, first first; none when none waits. */
  next(needed: (c: number, r: number) => boolean = () => false): Came | undefined {
    // One the view needs now first, wherever it is in the burst; else first come.
    const [got] = this.#came.splice(
      Math.max(
        0,
        this.#came.findIndex((x) => needed(x.c, x.r)),
      ),
      1,
    );
    if (got !== undefined && this.#cameAt.get(`${got.c},${got.r}`) === got.key)
      this.#cameAt.delete(`${got.c},${got.r}`);
    if (this.#came.length === 0) this.#burst = false;
    return got;
  }

  /** Whether any chunk that came waits to be put. */
  get waiting(): boolean {
    return this.#came.length > 0;
  }

  /** Everything painted is forgotten: what is in hand is let go when it comes (it is no longer in hand), and counts against the bound till then. */
  forget(): void {
    this.#flying.clear();
    this.#came.length = 0;
    this.#cameAt.clear();
    this.#pages.clear();
    this.#burst = false;
  }

  /** What a worker painted, as it comes: kept unless it is no longer in hand; none, and it is the page's to paint. */
  async #painted(
    c: number,
    r: number,
    key: string,
    pixels: Promise<Uint8ClampedArray<ArrayBuffer> | null>,
    given: number,
  ): Promise<void> {
    const got = await pixels;
    this.#unanswered--;
    // Forgotten since, or taken back as late (and maybe given again since): let go.
    if (this.#flying.get(`${c},${r}`)?.given !== given) return;
    this.#flying.delete(`${c},${r}`);
    if (got === null) {
      this.#pages.add(`${c},${r}`);
      this.#failed();
    } else {
      this.#came.push({ c, r, key, pixels: got, at: this.#clock() });
      this.#cameAt.set(`${c},${r}`, key);
    }
  }
}
