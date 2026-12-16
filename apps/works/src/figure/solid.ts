import { type LandAsk, landCame, NOT_YET } from "@sequoia-leaf/country/figure/asking.ts";
/**
 * What is solid in the country, on the page: the `Solid` a figure walks and a trap is driven by
 * there, by the Works' own walking rule (`footing.ts`), in the page's places (`origin.ts`). Solid is
 * off the country, deep water and a rock face (the land's ground: shallows, fords and bridges are
 * walked on), and the foot of whatever stands where the page draws it (`standingIn`): a tree's trunk
 * (the land's `TRUNK`), a town's things (the land's `THINGS`), its notice board, a boulder.
 * Undergrowth, reeds and fallen trunks are walked through.
 *
 * It is read from what is drawn, not from the land's own `Solids`, so nothing is solid that is not
 * seen: the land makes a town's gnomes solid, which are its people's and not drawn here, and the
 * trunks over a gate, which the page leaves out.
 *
 * The feet are found a block of 32 tiles at a time, when a place in it is first asked about, and
 * kept. A part of the plan that changes land (a town's lanes) is told (`changed`): its blocks are
 * found again, and the version moves, as it does when the page's places move.
 *
 * On the page with the land's workers (`makeWith`), no block is made on the page's thread: a block not
 * there yet is asked of the workers (`feet.ts`), and until it comes its land is solid, saying
 * `NOT_YET`, so nothing walks or drives onto land whose solid has not come. A search waits for it
 * (`ready`, `missed`: `asking.ts`). A block no worker could make is made on the page, one a frame (`tend`).
 */
import type { Solid } from "@sequoia-leaf/factory";
import { EDGE, IN_THE_WAY, REGION, type Region, type TileBox, WATER } from "@sequoia-leaf/land";

import { onMove, origin } from "../origin.ts";
import { BLOCK, type Block, blockOf, BLOCKS, CLEAR, FEET_ON, type Packed, PX, unpackFeet } from "./feet.ts";

/** Who makes a block of feet off the page's thread (the land's workers, `map/pool.ts`): the block packed, or null where none could. */
export interface FeetMaker {
  feet(bx: number, by: number): Promise<Packed | null>;
}

/** The most blocks kept: the oldest is let go past this, and found again if asked about. */
const KEPT = 1024;
/** What a tile's kind says to a walker (`feet.ts`): clear, deep water, a rock face. */
const SAYS = [null, WATER, IN_THE_WAY] as const;

/** The block a place of the page is in (one of its places, `v`, and the page's corner in the country, `o`), along one way. */
const blockAt = (v: number, o: number): number => Math.floor((v + o) / PX / BLOCK);

/** Why nothing may be at a point (the country's pixels) on a tile (`at`) of a block, or null where it is clear. */
function whyOn(block: Block, at: number, cx: number, cy: number): string | null {
  const is = block.is[at] ?? CLEAR;
  if (is !== FEET_ON) return SAYS[is] ?? null;
  const feet = block.feet[at] ?? [];
  for (let k = 0; k < feet.length; k++) {
    const f = feet[k];
    if (f !== undefined && cx >= f.x0 && cx < f.x1 && cy >= f.y0 && cy < f.y1) return IN_THE_WAY;
  }
  return null;
}

/** The country's solid on the page (above). `forget` stops it hearing the page's places move. */
export class CountrySolid implements Solid, LandAsk {
  readonly #region: Region;
  readonly #blocks = new Map<number, Block>();
  /** Who makes blocks off the page's thread; null: the page makes each as it is first asked about. */
  #maker: FeetMaker | null = null;
  /** Blocks asked of the workers and not come; blocks none could make, for the page (`tend`); and how many times land changed, so a block made from land since changed is let go. */
  readonly #asked = new Set<number>();
  /** Blocks none could make, oldest first, each once: still asked for until the page makes it (`tend`). */
  readonly #yours = new Map<number, { bx: number; by: number }>();
  #changes = 0;
  #missed = 0;
  /** The blocks read for this frame's searches and the land round you, and the frame before's: never thrown out to keep `KEPT` (the far rungs' `Needed`, for the solid). */
  #needed = new Set<number>();
  #neededBefore = new Set<number>();
  /** The running yard's corner in the country, as `origin.ts` last said it. */
  readonly #at: { x: number; y: number };
  #version = 0;
  /** The block last asked about, by its key. */
  #lastKey = -1;
  #last: Block | null = null;
  readonly forget: () => void;

  constructor(region: Region) {
    this.#region = region;
    this.#at = origin();
    this.forget = onMove(() => {
      const o = origin();
      [this.#at.x, this.#at.y] = [o.x, o.y];
      this.#version++;
    });
  }

  version(): number {
    return this.#version;
  }

  /** How many reads so far met land whose solid has not come (`NOT_YET`). */
  get missed(): number {
    return this.#missed;
  }

  /** Blocks from now on are made by `maker`, off the page's thread; land not there yet is solid until it comes. */
  makeWith(maker: FeetMaker | null): void {
    this.#maker = maker;
  }

  /** Whether the land over a box of the page's pixels has come; whatever of it has not is asked for. */
  ready(x0: number, y0: number, x1: number, y1: number): boolean {
    const last = BLOCKS - 1;
    const [bx0, by0] = [Math.max(0, blockAt(x0, this.#at.x)), Math.max(0, blockAt(y0, this.#at.y))];
    const [bx1, by1] = [Math.min(last, blockAt(x1, this.#at.x)), Math.min(last, blockAt(y1, this.#at.y))];
    let all = true;
    for (let by = by0; by <= by1; by++)
      for (let bx = bx0; bx <= bx1; bx++) {
        this.#needed.add(by * BLOCKS + bx);
        if (this.#blockOf(bx, by) === null) all = false;
      }
    return all;
  }

  /** A frame begins: what the frame before needed is kept one frame more, then may go. */
  frame(): void {
    [this.#neededBefore, this.#needed] = [this.#needed, this.#neededBefore];
    this.#needed.clear();
  }

  /** A block none could make off the page's thread, made on it: one a frame at most, the oldest not made since. */
  tend(): void {
    for (const [key, b] of this.#yours) {
      this.#yours.delete(key);
      if (this.#blocks.has(key)) continue;
      this.#keep(key, blockOf(this.#region, b.bx, b.by), true);
      return;
    }
  }

  /** Land changed over a box of tiles (a part of the plan came): its feet are found again. */
  changed(box: TileBox): void {
    for (let by = Math.floor(box.y0 / BLOCK) - 1; by <= Math.floor(box.y1 / BLOCK) + 1; by++)
      for (let bx = Math.floor(box.x0 / BLOCK) - 1; bx <= Math.floor(box.x1 / BLOCK) + 1; bx++)
        this.#blocks.delete(by * BLOCKS + bx);
    this.#last = null;
    this.#changes++;
    this.#version++;
  }

  /** A block kept; one that came after it was asked about (`late`) moves the version: what was solid for not being there yet may not be now. */
  #keep(key: number, block: Block, late: boolean): void {
    this.#blocks.set(key, block);
    if (this.#blocks.size > KEPT) this.#forgetOldest();
    if (late) this.#version++;
  }

  /** The oldest block kept that no search or the land round you needs (this frame or the last), let go. */
  #forgetOldest(): void {
    for (const key of this.#blocks.keys())
      if (!this.#needed.has(key) && !this.#neededBefore.has(key)) {
        this.#blocks.delete(key);
        if (key === this.#lastKey) this.#last = null;
        return;
      }
  }

  /** A block asked of the workers, once: kept as it comes, unless the land changed meanwhile (then asked again when next read). */
  #ask(maker: FeetMaker, key: number, bx: number, by: number): void {
    if (this.#asked.has(key) || this.#yours.has(key)) return;
    this.#asked.add(key);
    void this.#take(maker, key, bx, by);
  }

  /** The block asked for, as it comes. */
  async #take(maker: FeetMaker, key: number, bx: number, by: number): Promise<void> {
    const changes = this.#changes;
    const packed = await maker.feet(bx, by);
    this.#asked.delete(key);
    if (changes !== this.#changes || this.#blocks.has(key)) return;
    if (packed === null) this.#yours.set(key, { bx, by });
    else {
      this.#keep(key, unpackFeet(packed), true);
      // A search waiting for it goes on now, not at the next frame.
      landCame.now();
    }
  }

  /**
   * The block of feet a tile is in: made the first time it is asked about, or with the land's workers
   * asked of them (null until it comes); the last asked is kept to hand, as a walker's next look is nearly always in it.
   */
  #blockOf(bx: number, by: number): Block | null {
    const key = by * BLOCKS + bx;
    if (key === this.#lastKey && this.#last !== null) return this.#last;
    let block = this.#blocks.get(key);
    if (block === undefined) {
      const maker = this.#maker;
      if (maker !== null) {
        this.#ask(maker, key, bx, by);
        return null;
      }
      block = blockOf(this.#region, bx, by);
      this.#keep(key, block, false);
    }
    this.#lastKey = key;
    this.#last = block;
    return block;
  }

  // Asked thousands of times a search: no arrays made, no iterator.
  at(x: number, y: number): string | null {
    const cx = x + this.#at.x;
    const cy = y + this.#at.y;
    if (!(cx >= 0 && cy >= 0 && cx < REGION * PX && cy < REGION * PX)) return EDGE;
    const tx = Math.floor(cx / PX);
    const ty = Math.floor(cy / PX);
    const bx = Math.floor(tx / BLOCK);
    const by = Math.floor(ty / BLOCK);
    const block = this.#blockOf(bx, by);
    if (block === null) {
      this.#missed++;
      return NOT_YET;
    }
    return whyOn(block, (ty - by * BLOCK) * BLOCK + (tx - bx * BLOCK), cx, cy);
  }
}
