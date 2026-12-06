/**
 * Other people's figures, by player: the look the town gives their name (`lookFor`) at once, then
 * their own skin once it has come from Leaf (`skinFigure`). Kept by least recent use, up to `MOST`:
 * a crowd that comes and goes keeps the figures of whoever is still about, and the one let go is
 * whoever was drawn longest ago, never all at once. Baking a look takes a moment, so a frame bakes
 * at most `PER_FRAME`; somebody met in a crowd of sixty is drawn a few frames later, not all of them
 * in one long frame. Every room's people are drawn from here: a yard's visitors (`others.ts`) and
 * the country's (`crowd.ts`).
 */
import { bake, type Body, lookFor, paintSkin, skinFigure } from "@sequoia-leaf/kit/skin.ts";

/** The most figures kept: more than the 64 a player hears at the full rate in the country, and a margin for those who come and go. */
export const MOST = 160;
/** The most looks baked in a frame. */
export const PER_FRAME = 4;

export class Skins {
  /** By player, the least recently drawn first. */
  readonly #kept = new Map<string, Body>();
  /** Whose own skin has been asked of Leaf, so it is asked once while they are kept. */
  readonly #asked = new Set<string>();
  readonly #most: number;
  readonly #perFrame: number;
  #baked = 0;

  constructor(most = MOST, perFrame = PER_FRAME) {
    this.#most = most;
    this.#perFrame = perFrame;
  }

  /** How many figures are kept. */
  get size(): number {
    return this.#kept.size;
  }

  /** A new frame: it may bake `PER_FRAME` more. */
  frame(): void {
    this.#baked = 0;
  }

  /** Somebody's figure to draw now, kept as the most recently drawn; null while this frame has baked all it may. */
  of(player: string, name: string): Body | null {
    const had = this.#kept.get(player);
    if (had !== undefined) {
      this.#kept.delete(player);
      this.#kept.set(player, had);
      return had;
    }
    if (this.#baked >= this.#perFrame || typeof document === "undefined") return null;
    this.#baked++;
    const body = bake(paintSkin(lookFor(name)));
    this.#keep(player, body);
    if (!this.#asked.has(player)) {
      this.#asked.add(player);
      skinFigure(player, (own) => this.#keep(player, own));
    }
    return body;
  }

  #keep(player: string, body: Body): void {
    this.#kept.delete(player);
    this.#kept.set(player, body);
    for (const old of this.#kept.keys()) {
      if (this.#kept.size <= this.#most) break;
      this.#kept.delete(old);
      this.#asked.delete(old);
    }
  }
}

/** The page's figures of other people. */
export const SKINS = new Skins();
