/**
 * How far is left of a drive to a place you chose (Home, or one of your places: `ui/places-card.ts`):
 * once the trap drives its way, the length of that way left (`Trap.wayLeft`: its course, and the stops it
 * has still to plan on through), the least it has been, so it never goes up for a step's flicker or for
 * going backward, only where the way on turns out longer (a far town's lanes, as its part comes); until
 * then, and on foot, the road distance as the list says it when you set off (`roadTiles`), less what you
 * have covered since. And the share of its way that is left (`share`), what the bar's words are cut by.
 * A drive to anywhere else (a tap, the keys) has none, as how far is left cannot be known.
 */
import type { Place } from "@sequoia-leaf/factory";

/** Pixels of the art to a tile. */
const PX = 16;
/** Tiles the way left may grow by at once and be counted (`step`): more than a step's flicker, the way on found longer. */
const GROWN = 8;

export class Trip {
  /** The road distance when you set off, in tiles; none while no trip is under way. And where to, in words (`Home`, a place's name). */
  #total: number | null = null;
  #to: string | null = null;
  /** How far you have gone since, in tiles, and where you were at the last frame (the page's pixels). */
  #covered = 0;
  #last: Place | null = null;
  /** The least the length of the trap's way left has been on this trip, in tiles; none until it drives its way. And the most: its whole, as it set off on it (or found it longer). */
  #way: number | null = null;
  #whole = 0;
  /** Which trip this is: one more at each setting off, so what one trip started knows it from the next. */
  #leg = 0;

  /** Sets off for a place `tiles` tiles away by road, from `at`; `to` what the place is called. */
  start(tiles: number, at: Place, to: string | null = null): void {
    [this.#total, this.#covered, this.#last, this.#to, this.#way, this.#whole] = [tiles, 0, { ...at }, to, null, 0];
    this.#leg++;
  }

  /** Which trip is under way, or was last: a number of its own each. */
  get leg(): number {
    return this.#leg;
  }

  /** Where the trip is to, in words; none while no trip is under way, or to a place with no name. */
  get to(): string | null {
    return this.#to;
  }

  /** A frame: what was covered since the last, to `at`; and the length of the trap's way left (`Trap.wayLeft`, pixels), where it drives one. */
  step(at: Place, way: number | null = null): void {
    const last = this.#last;
    if (this.#total === null || last === null) return;
    this.#covered += Math.hypot(at.x - last.x, at.y - last.y) / PX;
    this.#last = { x: at.x, y: at.y };
    // Never up by a step's flicker; up where the way on turns out longer (a far town's lanes, as its part comes).
    const w = way === null ? null : way / PX;
    if (w !== null && (this.#way === null || w < this.#way || w > this.#way + GROWN)) this.#way = w;
    if (w !== null) this.#whole = Math.max(this.#whole, w);
  }

  /** The trip is over: there, or sent elsewhere. */
  end(): void {
    [this.#total, this.#covered, this.#last, this.#to, this.#way, this.#whole] = [null, 0, null, null, null, 0];
  }

  /** The road distance when it set off, in tiles; none while no trip is under way. */
  get total(): number | null {
    return this.#total;
  }

  /** How much of its way is left, 1 as it sets off and 0 there: of the trap's own way once it drives it, else of the road distance; none where no trip is under way. */
  get share(): number | null {
    const left = this.left;
    if (left === null) return null;
    const whole = this.#way === null ? (this.#total ?? 0) : this.#whole;
    return whole > 0 ? Math.min(1, left / whole) : 0;
  }

  /** How far is left, in tiles; none where no trip is under way. */
  get left(): number | null {
    return this.#total === null ? null : Math.max(0, this.#way ?? this.#total - this.#covered);
  }

  /** The places of the page moved by (`dx`, `dy`) (`origin.ts`): where you were goes with them. */
  moved(dx: number, dy: number): void {
    if (this.#last !== null) this.#last = { x: this.#last.x + dx, y: this.#last.y + dy };
  }
}
