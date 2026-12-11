/**
 * Which neighbours' yards are brought on to now, and when a yard brought on takes the running one's
 * place (the owner's calls, 12-07). A yard never stands still waiting: it runs
 * from its still at once (`run.ts`) while a copy of it is brought on to now (`now.ts`), and the copy
 * takes its place when it is ready: one jump, soon after you come, in place of a jump of the same size
 * whenever its owner comes back.
 *
 * - **Who:** a yard that has been in view for `ASK_AFTER_MS` (a yard you drove past is not worth a core
 *   for minutes); the yard you walked into before any (`now.ts`'s `first`), then the nearest; one at a
 *   time.
 * - **Dropped:** a job, waiting or in hand, whose yard has been out of view for `DROP_AFTER_MS`; asked
 *   again if it is in view for `ASK_AFTER_MS` again.
 * - **The swap:** a copy that is ready is kept brought on to now on the page (a few ticks a frame) and
 *   takes the running yard's place once the yard is out of view, or after `SWAP_WAIT_MS` in view.
 * - **A yard past its away limit** stands there, and is drawn standing (`run.ts`): the truth, from the
 *   moment its copy takes its place.
 */
import { TICK_MS, type Yard } from "@sequoia-leaf/factory";
import { duration } from "@sequoia-leaf/kit/say.ts";

import { bringOn } from "./bring-on.ts";
import type { Bringing } from "./now.ts";

/** How long a yard is in view before it is brought on to now (ms). */
export const ASK_AFTER_MS = 3000;
/** How long a yard is out of view before its job is dropped (ms). */
export const DROP_AFTER_MS = 10_000;
/** How long a copy ready in view waits for its yard to leave the view before it takes its place at once (ms). */
export const SWAP_WAIT_MS = 3000;

/** A still shown this frame: its yard, whether it meets the view, and how far it lies from it (page pixels). */
export interface Shown {
  readonly yard: Yard;
  readonly inView: boolean;
  readonly far: number;
}

/** What is kept of a yard shown: since when it is in view or out of it, its job, its copy when ready, and how far it lies. */
interface Kept {
  inSince: number | null;
  outSince: number | null;
  asked: boolean;
  /** The copy ready, and the frame's moment it was first seen ready (null till a frame sees it). */
  ready: { readonly copy: Yard; at: number | null } | null;
  far: number;
}

export class Catching {
  readonly #bringing: Bringing;
  /** Swaps a copy brought on to now in for the running yard (`Stills.swap`): false where its still is gone. */
  readonly #swap: (from: Yard, to: Yard) => boolean;
  readonly #kept = new WeakMap<Yard, Kept>();
  /** Yards that need no bringing on: brought on already (a copy swapped in, the yard you walked into). */
  readonly #brought = new WeakSet<Yard>();
  /** Yards whose copy is ready, to keep brought on to now till they swap in. */
  readonly #ready = new Set<Yard>();

  constructor(bringing: Bringing, swap: (from: Yard, to: Yard) => boolean) {
    this.#bringing = bringing;
    this.#swap = swap;
  }

  /** A yard brought on to now already (the yard you walked into, its still brought before it was taken): it is not asked for. */
  brought(y: Yard): void {
    this.#brought.add(y);
  }

  /** Whether a yard is brought on to now: its copy swapped in, or brought before it was taken. */
  isBrought(y: Yard): boolean {
    return this.#brought.has(y);
  }

  /**
   * A frame at `now` (the page's clock, ms), with the stills shown: each asked for, dropped or swapped
   * in as the rules above say; the copies ready kept brought on, and the job in hand moved on, while
   * the frame's time lasts (`until`, where the page has no worker).
   */
  frame(shown: readonly Shown[], now: number, until: number): void {
    for (const s of shown) if (!this.#brought.has(s.yard)) this.#one(s, now);
    const leafNow = (): number => this.#bringing.leafNow();
    for (const y of this.#ready) {
      const ready = this.#kept.get(y)?.ready;
      if (ready) bringOn(ready.copy, leafNow, () => performance.now() < until);
    }
    this.#bringing.step(until);
  }

  #one(s: Shown, now: number): void {
    const k = this.#keptOf(s.yard);
    k.far = s.far;
    if (s.inView) Object.assign(k, { inSince: k.inSince ?? now, outSince: null });
    else Object.assign(k, { inSince: null, outSince: k.outSince ?? now });
    if (k.ready !== null) {
      k.ready.at ??= now;
      if (!s.inView || now - k.ready.at >= SWAP_WAIT_MS) this.#swapIn(s.yard, k.ready.copy);
      return;
    }
    if (!k.asked && k.inSince !== null && now - k.inSince >= ASK_AFTER_MS) this.#ask(s.yard, k);
    else if (k.asked && k.outSince !== null && now - k.outSince >= DROP_AFTER_MS) {
      k.asked = false;
      this.#bringing.forget(s.yard);
    }
  }

  #ask(y: Yard, k: Kept): void {
    k.asked = true;
    void this.#bringing
      .bring(y, false, () => k.far)
      .then((copy) => {
        k.asked = copy !== null;
        if (copy === null) return null;
        k.ready = { copy, at: null };
        this.#ready.add(y);
        return copy;
      });
  }

  #swapIn(from: Yard, to: Yard): void {
    this.#ready.delete(from);
    this.#kept.delete(from);
    if (this.#swap(from, to)) this.#brought.add(to);
  }

  /** A still let go (its yard): nothing of it is kept, and its job is dropped. */
  forget(y: Yard): void {
    this.#ready.delete(y);
    this.#kept.delete(y);
    this.#bringing.forget(y);
  }

  #keptOf(y: Yard): Kept {
    const had = this.#kept.get(y);
    if (had) return had;
    const made: Kept = { inSince: null, outSince: null, asked: false, ready: null, far: Number.POSITIVE_INFINITY };
    this.#kept.set(y, made);
    return made;
  }
}

/**
 * Each site whose yard, brought on to now, stands at its away limit, and that limit (ticks): its owner
 * has been away longer than their yard runs on by itself. The bar says so under their name (`ui/abroad.ts`).
 */
export const awayBySite = new Map<number, number>();

/**
 * The words for a neighbour away past their yard's away limit (`away`, ticks), on the bar under their
 * name: what you see, and why, "Standing still: away more than 24 h". The page cannot know when they were
 * last there (a yard standing still keeps no moment of it), only that it was longer ago than their yard
 * runs on by itself.
 */
export const awayWords = (away: number): string =>
  `Standing still: away more than ${duration((away * TICK_MS) / 1000)}`;
