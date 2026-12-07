/**
 * How far is left of a drive to a place you chose (Home, or one of your places: `ui/places-card.ts`):
 * the road distance to it as the list says it when you set off (`roadTiles`), less what you have
 * covered since, so it only ever goes down. Not the length of whatever stretch the trap has planned,
 * which may be the search's end, short of where you are going. A drive to anywhere else (a tap, the
 * keys) has none, as how far is left cannot be known.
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
  /** Which trip this is: one more at each setting off, so what one trip started knows it from the next. */
  #leg = 0;

  /** Sets off for a place `tiles` tiles away by road, from `at`; `to` what the place is called. */
  start(tiles: number, at: Place, to: string | null = null): void {
    [this.#total, this.#covered, this.#last, this.#to] = [tiles, 0, { x: at.x, y: at.y }, to];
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

  /** A frame: what was covered since the last, to `at`. */
  step(at: Place): void {
    const last = this.#last;
    if (this.#total === null || last === null) return;
    this.#covered += Math.hypot(at.x - last.x, at.y - last.y) / PX;
    this.#last = { x: at.x, y: at.y };
  }

  /** The trip is over: there, or sent elsewhere. */
  end(): void {
    [this.#total, this.#covered, this.#last, this.#to] = [null, 0, null, null];
  }

  /** How far is left, in tiles; none where no trip is under way. */
  get left(): number | null {
    return this.#total === null ? null : Math.max(0, this.#total - this.#covered);
  }

  /** The places of the page moved by (`dx`, `dy`) (`origin.ts`): where you were goes with them. */
  moved(dx: number, dy: number): void {
    if (this.#last !== null) this.#last = { x: this.#last.x + dx, y: this.#last.y + dy };
  }
}
