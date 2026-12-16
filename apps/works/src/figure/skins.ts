/**
 * Other people's figures, by player: the look the town gives their name (`lookFor`) at once, then
 * their own skin once it has come from Leaf (`skinFigure`). Kept by least recent use, up to `MOST`:
 * a crowd that comes and goes keeps the figures of whoever is still about, and the one let go is
 * whoever was drawn longest ago, never all at once, and never somebody drawn this frame. Baking a
 * look takes a moment, so a frame bakes at most `PER_FRAME`: somebody met in a crowd of sixty has
 * their look a few frames later, not all of them in one long frame.
 *
 * Past the most, with everybody kept drawn this frame, nobody kept is let go for another: whoever is
 * asked for later in the frame waits. The crowd asks for the nearest first (`crowd.ts`), so the
 * furthest wait, drawn meanwhile as a plain figure (`plain`), as is anybody whose look this frame had
 * no time to bake. Every room's people are drawn from here: a yard's visitors (`others.ts`) and the
 * country's. The page says each new frame once (`frame`).
 */
import { bake, type Body, lookFor, NOBODY, paintSkin, skinFigure } from "@sequoia-leaf/kit/skin.ts";

/** The most figures kept: more than the 64 a player hears at the full rate in the country, and a margin for those who come and go. */
export const MOST = 160;
/** The most looks baked in a frame. */
export const PER_FRAME = 4;

/** How a look is baked for a name (or the plain one, for none), and how somebody's own skin is asked for (it comes later, or never). */
export interface Makers<B> {
  readonly look: (name: string | number | null) => B;
  readonly own: (player: string, come: (body: B) => void) => void;
}

const BODIES: Makers<Body> = {
  look: (name) => bake(paintSkin(name === null ? NOBODY : lookFor(name))),
  own: (player, come) => skinFigure(player, come),
};

/** A figure kept, and the frame it was last drawn in. */
interface Kept<B> {
  body: B;
  drawn: number;
}

export class Skins<B = Body> {
  /** By player, the least recently drawn first. */
  readonly #kept = new Map<string, Kept<B>>();
  /** Whose own skin has been asked of Leaf, so it is asked once while they are kept. */
  readonly #asked = new Set<string>();
  readonly #most: number;
  readonly #perFrame: number;
  readonly #makers: Makers<B> | null;
  #plain: B | null = null;
  #frame = 0;
  #baked = 0;

  /** `makers` bake looks and ask for skins: none where there is no page to draw on (a test's, unless it gives its own). */
  constructor(most = MOST, perFrame = PER_FRAME, makers: Makers<B> | null = null) {
    this.#most = most;
    this.#perFrame = perFrame;
    this.#makers = makers;
  }

  /** How many figures are kept. */
  get size(): number {
    return this.#kept.size;
  }

  /** A new frame: it may bake `PER_FRAME` more, and whoever was drawn in the last may be let go. */
  frame(): void {
    this.#frame++;
    this.#baked = 0;
  }

  /** The plain figure, for whoever waits for theirs; null where there is no page to draw on. */
  plain(): B | null {
    this.#plain ??= this.#makers?.look(null) ?? null;
    return this.#plain;
  }

  /** Somebody's figure to draw now, kept as drawn this frame; null while they wait (above). */
  of(player: string, name: string | number): B | null {
    const had = this.#kept.get(player);
    if (had !== undefined) {
      had.drawn = this.#frame;
      this.#kept.delete(player);
      this.#kept.set(player, had);
      return had.body;
    }
    const makers = this.#makers;
    if (this.#baked >= this.#perFrame || makers === null || !this.#room()) return null;
    this.#baked++;
    const body = makers.look(name);
    this.#kept.set(player, { body, drawn: this.#frame });
    if (!this.#asked.has(player)) {
      this.#asked.add(player);
      makers.own(player, (own) => {
        const kept = this.#kept.get(player);
        if (kept !== undefined) kept.body = own;
      });
    }
    return body;
  }

  /** Whether one more may be kept: there is room, or whoever was drawn longest ago was not drawn this frame, and is let go. */
  #room(): boolean {
    if (this.#kept.size < this.#most) return true;
    const oldest = this.#kept.entries().next().value;
    if (oldest === undefined || oldest[1].drawn === this.#frame) return false;
    this.#kept.delete(oldest[0]);
    this.#asked.delete(oldest[0]);
    return true;
  }
}

/** The page's figures of other people. */
export const SKINS = new Skins<Body>(MOST, PER_FRAME, typeof document === "undefined" ? null : BODIES);
