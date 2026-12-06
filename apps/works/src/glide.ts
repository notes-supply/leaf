/**
 * The short eased move between two rungs of the zoom in the country (`camera.ts`): the picture as
 * shown is scaled about the pointer from the size it had to the size it goes to, in `GLIDE_MS`,
 * quick at first and slowing. Going out, the rung gone to is drawn at once and starts as large as the
 * one left (twice its own at most), so it covers the screen; going in, the rung left is drawn on,
 * growing, and the one gone to is drawn once the move ends at its size. Between the yard's near steps
 * and the driving rung, many times apart, the near view is drawn through the move, never larger than
 * its own pixels: going out it shrinks to the rung's size and the rung is stepped to as the move ends;
 * going in it grows from it; and the rung is drawn as it is under it (`under`, `under.ts`). So the
 * screen is never blank. A yard alone steps at once, as it always has.
 */
import { clamp, type Pt } from "@sequoia-leaf/kit/util.ts";

/** Milliseconds a move between two rungs takes. */
export const GLIDE_MS = 150;

/** The move: the picture's size as shown over its own at its start and end, about a point on the screen (CSS pixels), from when. */
export class Glide {
  #from = 1;
  #to = 1;
  #at = -Infinity;
  #ms = GLIDE_MS;
  #about: Pt = { x: 0, y: 0 };
  #under = 0;

  /** How far along the move is at `now`, eased: 0 to 1. */
  #along(now: number): number {
    const t = clamp((now - this.#at) / this.#ms, 0, 1);
    return 1 - (1 - t) * (1 - t);
  }

  /** The picture's size as shown over its own at `now`: from one to the other, evenly in their ratio. */
  size(now: number): number {
    const p = this.#along(now);
    return this.#from ** (1 - p) * this.#to ** p;
  }

  /** Whether the move is still going at `now`. */
  moving(now: number): boolean {
    return now - this.#at < this.#ms && (this.#from !== 1 || this.#to !== 1);
  }

  /** The point the picture is scaled about. */
  get about(): Pt {
    return this.#about;
  }

  /** The point the picture is scaled about moves with what the move goes about (you, as you go). */
  aim(about: Pt): void {
    this.#about = about;
  }

  /** A move from the size `from` to `to` (each over the picture's own) about `about`, from `now`, over `ms`; `under` the screen pixels a tile of a rung drawn under the picture through it (0 for none). */
  start(now: number, from: number, to: number, about: Pt, ms = GLIDE_MS, under = 0): void {
    this.#from = from;
    this.#to = to;
    this.#at = now;
    this.#ms = ms;
    this.#about = about;
    this.#under = under;
  }

  /** The screen pixels a tile of the rung drawn under the picture at `now`; 0 for none. */
  under(now: number): number {
    return this.moving(now) ? this.#under : 0;
  }

  /** The move ends where it is: the picture at its own size. */
  stop(): void {
    this.#from = this.#to = 1;
    this.#at = -Infinity;
    this.#under = 0;
  }

  /** What goes before the picture's own CSS transform at `now`: nothing once it is at its own size. */
  css(now: number): string {
    const s = this.size(now);
    if (s === 1) return "";
    const { x, y } = this.#about;
    return `translate(${x}px, ${y}px) scale(${s}) translate(${-x}px, ${-y}px) `;
  }
}
