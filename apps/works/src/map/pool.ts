/**
 * The page's land workers (`land.worker.ts`): as many as the machine has cores to spare, up to four
 * (two on a small one), each with the country's region opened on the parts the page fetched and told
 * each part as it comes, so they make the far rungs' pictures (`tiles.ts`) off the page's thread. Each
 * worker keeps patches of the land (`PATCH` blocks a side), so the chunks of land a block's rim reads
 * are made once, by the worker that makes its neighbours (a block alone costs five times one beside
 * blocks made); a job goes to its patch's worker unless its hands are full, then to the one with the
 * fewest. A worker that fails is let go, and with none left the page makes its pictures itself.
 * They make the blocks of the walking solid's feet too (`feet`, `figure/solid.ts`), so no search a
 * press starts makes land on the page's thread.
 */
import { type Scope, scope } from "@sequoia-leaf/kit/scope.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";
import { type PageWorker, startWorker } from "@sequoia-leaf/kit/worker.ts";

import type { CountryRegion } from "../country.ts";
import { BLOCK as FEET_BLOCK, type Packed } from "../figure/feet.ts";
import { blockTiles } from "./blockpaint.ts";
import { CROSS_REACH } from "./crossings.ts";
import type { FarSites } from "./sites.ts";
import { SKETCH_BLOCK } from "./sketch.ts";
import type { Makers } from "./tiles.ts";

/** Jobs each worker may have in hand at once: enough that none sits idle between the page's frames, even slow ones. */
const IN_HAND = 8;
/** Blocks along a side of a patch of land one worker keeps. */
const PATCH = 4;

/** A worker and what it has in hand, by job. */
interface Held {
  worker: PageWorker;
  readonly jobs: Set<number>;
  failed: boolean;
}

/** The most workers the land is given whatever the machine: for a review page, to see a phone's few on a large machine. */
export const landWorkersMost = { now: Number.POSITIVE_INFINITY };

/** How many workers this machine gives the land: a core kept for the page, at most four (eight on a machine of twelve cores or more), two where memory is small. */
function workersFor(): number {
  const cores = navigator.hardwareConcurrency || 2;
  const small =
    "deviceMemory" in navigator && typeof navigator.deviceMemory === "number" && navigator.deviceMemory <= 4;
  return Math.max(1, Math.min(small ? 2 : cores >= 12 ? 8 : 4, cores - 1, landWorkersMost.now));
}

/** A worker's answer to a block of feet: the block packed, or none. */
function packedOf(said: readonly unknown[]): Packed | null {
  const [, , is, boxes, on] = said;
  // Read into arrays of the page's own (a few kilobytes): a block is kept long after the message.
  return is instanceof Uint8Array && boxes instanceof Int32Array && on instanceof Uint32Array
    ? { is: new Uint8Array(is), boxes: new Int32Array(boxes), on: new Uint32Array(on) }
    : null;
}

/** A worker's answer: a picture made (an image, or its pixels where the worker cannot make one), or none. */
function pictureOf(said: readonly unknown[]): CanvasImageSource | null {
  const [, , image, px, pixels] = said;
  if (typeof ImageBitmap === "function" && image instanceof ImageBitmap) return image;
  if (!(pixels instanceof ArrayBuffer) || typeof px !== "number") return null;
  const { c, g } = makeCanvas(px, px);
  const img = g.createImageData(px, px);
  img.data.set(new Uint8ClampedArray(pixels));
  g.putImageData(img, 0, 0);
  return c;
}

export class LandPool implements Makers {
  readonly #held: Held[] = [];
  /** Each job's answer awaited, by its id: what the worker said, or null for nothing (it failed). */
  readonly #waiting = new Map<number, (said: readonly unknown[] | null) => void>();
  #next = 0;
  /** Jobs given and answered, for a review page. */
  readonly counts = { given: 0, came: 0, ms: 0 };
  /** Every site's own land far out, held by the page alone: a job is sent the codes of its own block (`codesOf`). */
  sites: FarSites | null = null;

  /** Started in `s` (let go with it) on the country's waters and base as Leaf sent them; null where no worker will start. */
  static start(s: Scope, waters: Uint8Array, base: Uint8Array): LandPool | null {
    const pool = new LandPool();
    for (let n = workersFor(); n > 0; n--) {
      const held: Held = { worker: { send: () => undefined }, jobs: new Set(), failed: false };
      const worker = startWorker(
        "land",
        s,
        (said) => pool.#heard(held, said),
        () => pool.#failed(held),
      );
      if (worker === null) break;
      held.worker = worker;
      worker.send(["open", waters, base]);
      pool.#held.push(held);
    }
    return pool.#held.length === 0 ? null : pool;
  }

  /** How many workers are at work. */
  get workers(): number {
    return this.#held.filter((h) => !h.failed).length;
  }

  /** Whether any worker is still at work: with none, the page makes its pictures itself. */
  get alive(): boolean {
    return this.#held.some((h) => !h.failed);
  }

  /** Whether another job may be given now. */
  get free(): boolean {
    return this.#held.some((h) => !h.failed && h.jobs.size < IN_HAND);
  }

  /** A part of the plan came (a town's, a stretch's): every worker takes it in. */
  part(name: string, bytes: Uint8Array): void {
    for (const h of this.#held) if (!h.failed) h.worker.send(["part", name, bytes]);
  }

  cells(x0: number, y0: number, k: number): Promise<CanvasImageSource | null> {
    return this.#job("cells", x0, y0, k);
  }

  sketch(x0: number, y0: number, g: number): Promise<CanvasImageSource | null> {
    return this.#job("sketch", x0, y0, g);
  }

  #job(kind: "cells" | "sketch", x0: number, y0: number, grain: number): Promise<CanvasImageSource | null> {
    const h = this.#workerFor(kind === "cells" ? blockTiles(grain) : SKETCH_BLOCK * grain, x0, y0);
    if (h === undefined) return Promise.resolve(null);
    const id = this.#next++;
    h.jobs.add(id);
    this.counts.given++;
    const codes = this.#codesOf(kind, x0, y0, grain);
    h.worker.send([kind, id, x0, y0, grain, codes], codes === null ? [] : [codes[5].buffer]);
    return new Promise((done) => this.#waiting.set(id, (said) => done(said === null ? null : pictureOf(said))));
  }

  /**
   * A block of the walking solid's feet (`figure/feet.ts`, `FEET_BLOCK` tiles a side, `bx`, `by`), made by
   * the worker of its patch, as the far rungs' blocks there are: packed, or null where none could make it.
   */
  feet(bx: number, by: number): Promise<Packed | null> {
    const h = this.#workerFor(FEET_BLOCK, bx * FEET_BLOCK, by * FEET_BLOCK);
    if (h === undefined) return Promise.resolve(null);
    const id = this.#next++;
    h.jobs.add(id);
    this.counts.given++;
    h.worker.send(["feet", id, bx, by]);
    return new Promise((done) => this.#waiting.set(id, (said) => done(said === null ? null : packedOf(said))));
  }

  /** The sites' codes a block reads (`BoxSites`): its tiles with its rim and its crossings' reach, or its texels' middles; null where no site lies there. */
  #codesOf(
    kind: "cells" | "sketch",
    x0: number,
    y0: number,
    grain: number,
  ): [number, number, number, number, number, Uint8Array<ArrayBuffer>] | null {
    const sites = this.sites;
    if (sites === null) return null;
    const r = CROSS_REACH + 1;
    const [bx, by, step, w, h] =
      kind === "cells"
        ? [x0 - r, y0 - r, 1, blockTiles(grain) + 2 * r, blockTiles(grain) + 2 * r]
        : [x0, y0, grain, SKETCH_BLOCK, SKETCH_BLOCK];
    const codes = sites.codesIn(bx, by, step, w, h);
    return codes === null ? null : [bx, by, step, w, h, new Uint8Array(codes)];
  }

  /** The worker of the patch a block (`span` tiles a side, its corner at `x0`, `y0`) lies in, unless its hands are full: then the one with the fewest. */
  #workerFor(span: number, x0: number, y0: number): Held | undefined {
    const live = this.#held.filter((w) => !w.failed);
    const [pi, pj] = [Math.floor(x0 / span / PATCH), Math.floor(y0 / span / PATCH)];
    const own = live[(((pi * 7 + pj * 13) % live.length) + live.length) % live.length];
    if (own !== undefined && own.jobs.size < IN_HAND) return own;
    return live.toSorted((a, b) => a.jobs.size - b.jobs.size)[0];
  }

  #heard(h: Held, said: unknown): void {
    if (!Array.isArray(said) || (said[0] !== "made" && said[0] !== "feet") || typeof said[1] !== "number") return;
    const id = said[1];
    h.jobs.delete(id);
    this.counts.came++;
    this.counts.ms += typeof said[5] === "number" ? said[5] : 0;
    this.#waiting.get(id)?.(said);
    this.#waiting.delete(id);
  }

  /** A worker would not run: let go, and what it had in hand answered with nothing, to be asked again. */
  #failed(h: Held): void {
    h.failed = true;
    for (const id of h.jobs) {
      this.#waiting.get(id)?.(null);
      this.#waiting.delete(id);
    }
    h.jobs.clear();
  }
}

/**
 * The land workers for a country opened from Leaf's parts (`CountryRegion.opened`), started the first
 * time they are asked for and told every part as it comes; nothing where it was opened otherwise or
 * none will start.
 */
export function landWorkers(country: CountryRegion): () => LandPool | null {
  const started: { pool: LandPool | null; tried: boolean } = { pool: null, tried: false };
  return () => {
    if (!started.tried) {
      started.tried = true;
      const opened = country.opened;
      const pool = opened === null ? null : LandPool.start(scope(), opened.waters, opened.base);
      if (pool !== null) country.gave((part, bytes) => pool.part(part, bytes));
      started.pool = pool;
    }
    return started.pool?.alive === true ? started.pool : null;
  };
}
