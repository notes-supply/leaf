/**
 * The order a land worker (`land.worker.ts`) does what it is asked, as a player needs it. A block of the
 * walking solid's feet is made as it is asked: a press waits on it ("Setting off"). Everything else
 * waits its turn, one job a turn, in this order:
 * - the floor's chunks a view waits on to come back in from a far rung (`first`);
 * - the far rungs' pictures (`picture`);
 * - the floor's other chunks and what stands in a box (`later`), and one of them after `PICTURES_IN_A_ROW`
 *   far pictures in a row: a drive at a far rung asks for pictures without end, and nothing waits for good.
 *
 * A turn is a message the worker sends itself once a job is done (`post`), so a block of feet asked
 * while one is made comes before the next: it waits for the one job being made at most, never for the
 * jobs queued behind it. While a mover waits on its blocks (`holds`: the trap setting off, a search
 * asking one after another), the worker makes nothing else, for `HOLD_MS` after each: Setting off is
 * bounded, so nothing waits for good.
 */

/** What a job is, for its place in the order: `feet` is made at once, the rest wait their turn in this order. */
export type Kind = "feet" | "first" | "picture" | "later";

const ORDER = ["first", "picture", "later"] as const;
/** Far pictures made in a row while a floor chunk or what stands waits, before one of those has a turn. */
const PICTURES_IN_A_ROW = 4;
/** Milliseconds after a block asked while a mover waits that the worker makes nothing else: the search's next block comes within it. */
const HOLD_MS = 50;

export class Turns<J> {
  readonly #queued: Record<(typeof ORDER)[number], J[]> = { first: [], picture: [], later: [] };
  readonly #run: (job: J) => void;
  readonly #post: () => void;
  readonly #clock: () => number;
  readonly #after: (ms: number, fn: () => void) => void;
  /** Whether a turn is asked for and not yet taken; and until when a mover waiting on its blocks holds the rest. */
  #posted = false;
  #holdUntil = Number.NEGATIVE_INFINITY;
  /** Far pictures made in a row since a `later` job last had a turn. */
  #pictures = 0;

  /**
   * `run` makes and answers a job; `post` asks for a turn: the worker's message to itself, after whatever
   * was asked before it; `clock` and `after` the worker's own, for the hold.
   */
  constructor(
    run: (job: J) => void,
    post: () => void,
    clock: () => number = () => performance.now(),
    after: (ms: number, fn: () => void) => void = () => undefined,
  ) {
    this.#run = run;
    this.#post = post;
    this.#clock = clock;
    this.#after = after;
  }

  /** A job asked for: a block of feet made now (one a mover waits on, `holds`, holding the rest); anything else queued, and a turn asked for. */
  asked(kind: Kind, job: J, holds = false): void {
    if (kind !== "feet") {
      this.#queued[kind].push(job);
      this.#ask();
      return;
    }
    this.#run(job);
    if (!holds) return;
    this.#holdUntil = this.#clock() + HOLD_MS;
    this.#after(HOLD_MS, () => this.#ask());
  }

  /** A turn: the first job in the order made, unless a mover holds the rest; the next turn asked for once it is done. */
  turn(): void {
    this.#posted = false;
    // Held: the hold's end asks for the next turn.
    if (this.#clock() < this.#holdUntil) return;
    const job = this.#next();
    if (job === undefined) return;
    this.#run(job);
    this.#ask();
  }

  /** Asks for a turn where a job waits and none is asked for already. */
  #ask(): void {
    if (this.#posted || this.waiting === 0) return;
    this.#posted = true;
    this.#post();
  }

  /** The next job in the order, a `later` one after `PICTURES_IN_A_ROW` pictures in a row. */
  #next(): J | undefined {
    const q = this.#queued;
    const first = q.first.shift();
    if (first !== undefined) return first;
    const picture = this.#pictures < PICTURES_IN_A_ROW || q.later.length === 0 ? q.picture.shift() : undefined;
    if (picture !== undefined) {
      this.#pictures++;
      return picture;
    }
    this.#pictures = 0;
    return q.later.shift();
  }

  /** How many jobs wait their turn. */
  get waiting(): number {
    return ORDER.reduce((n, k) => n + this.#queued[k].length, 0);
  }
}
