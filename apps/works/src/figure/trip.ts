/**
 * How far is left of a drive to a place you chose (Home, or one of your places: `ui/places-card.ts`):
 * once the trap drives its way, the length of that way left (`Trap.wayLeft`: its course, and the stops it
 * has still to plan on through), the least it has been, so it only ever goes down and never for going
 * backward; until then, and on foot, the road distance as the list says it when you set off
 * (`roadTiles`), less what you have covered since. A drive to anywhere else (a tap, the keys) has none,
 * as how far is left cannot be known.
 */
import type { Place } from "@sequoia-leaf/factory";

/** Pixels of the art to a tile. */
const PX = 16;

export class Trip {
  /** The road distance when you set off, in tiles; none while no trip is under way. And where to, in words (`Home`, a place's name). */
  #total: number | null = null;
  #to: string | null = null;
  /** How far you have gone since, in tiles, and where you were at the last frame (the page's pixels). */
  #covered = 0;
  #last: Place | null = null;
  /** The least the length of the trap's way left has been on this trip, in tiles; none until it drives its way. */
  #way: number | null = null;
  /** Which trip this is: one more at each setting off, so what one trip started knows it from the next. */
  #leg = 0;

  /** Sets off for a place `tiles` tiles away by road, from `at`; `to` what the place is called. */
  start(tiles: number, at: Place, to: string | null = null): void {
    [this.#total, this.#covered, this.#last, this.#to, this.#way] = [tiles, 0, { x: at.x, y: at.y }, to, null];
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
    if (way !== null) this.#way = Math.min(this.#way ?? Number.POSITIVE_INFINITY, way / PX);
  }

  /** The trip is over: there, or sent elsewhere. */
  end(): void {
    [this.#total, this.#covered, this.#last, this.#to, this.#way] = [null, 0, null, null, null];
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
