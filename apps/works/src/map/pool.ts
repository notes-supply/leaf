import { moverWaits } from "@sequoia-leaf/country/figure/asking.ts";
/**
 * The page's land workers (`land.worker.ts`): as many as the machine has cores to spare, up to four
 * (two on a small one), each with the country's region opened on the parts the page fetched and told
 * each part as it comes, so they make the far rungs' pictures (`tiles.ts`) off the page's thread. Each
 * worker keeps patches of the land (`PATCH` blocks a side), so the chunks of land a block's rim reads
 * are made once, by the worker that makes its neighbours (a block alone costs five times one beside
 * blocks made); a job goes to its patch's worker unless its hands are full, then to the one with the
 * fewest. A worker that fails is let go, and with none left the page makes its pictures itself.
 * They make the blocks of the walking solid's feet too (`feet`, `figure/solid.ts`), so no search a
 * press starts makes land on the page's thread; and they paint the floor's chunks of the country's
 * ground (`ground`, `floor.ts`), a few at a time each (`FLOOR_IN_HAND`), behind whatever else is asked.
 */
import { type Scope, scope } from "@sequoia-leaf/kit/scope.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";
import { type PageWorker, startWorker } from "@sequoia-leaf/kit/worker.ts";

import type { Standing } from "../art/country/standing.ts";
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
/**
 * The floor's chunks each worker may have in hand at once: two, so one is ready to start as the other
 * is painted, and a block of feet asked meanwhile waits for one chunk at most (the worker paints them
 * one a turn, `land.worker.ts`).
 */
const FLOOR_IN_HAND = 2;
/**
 * The floor's chunks a worker may have in hand for views that lack them now (`urgent`): about what it
 * paints in a frame, as while the view waits to come back in (`WAIT_IN_HAND`, `floor-help.ts`).
 */
const URGENT_IN_HAND = 4;
/**
 * A worker with jobs in hand that has answered none for this long, in milliseconds, is given no more
 * of the floor's chunks or what stands (the page has those itself) until it answers again: a stopped
 * worker's unanswered jobs are never added to. As long as the floor takes a chunk back (`LATE_MS`).
 */
export const QUIET_MS = 1000;

/** A worker and what it has in hand, by job. */
interface Held {
  worker: PageWorker;
  readonly jobs: Set<number>;
  /** Of them, the floor's chunks, what stands in a box, and blocks of feet. */
  floors: number;
  stands: number;
  feet: number;
  failed: boolean;
  /** Since when it has had jobs in hand and answered none (the page's clock); null with none in hand. */
  silentSince: number | null;
}

/** Whether a worker answers: it has nothing in hand, or answered something within `QUIET_MS` (at `now`). */
export const answers = (h: Pick<Held, "silentSince">, now: number): boolean =>
  h.silentSince === null || now - h.silentSince < QUIET_MS;

/**
 * The jobs a worker has in hand that the far rungs' pictures and the walking solid's feet count against
 * `IN_HAND`: theirs alone. The floor's chunks and what stands wait their turn in the worker behind them
 * (`land.worker.ts`), so they never take the room of a picture shown or a block a mover waits on.
 */
const ownJobs = (h: Held): number => h.jobs.size - h.floors - h.stands;

/**
 * How many more of the floor's chunks workers holding `held` may be given now: none while a mover
 * waits on a search (`waits`: the trap setting off), so its blocks of feet have every worker's turn;
 * else each worker's room, none for one with a block of feet in hand (a walking-solid block waits on
 * it). Never none for all of them because one has a block: a drive asks for blocks all the time.
 */
export function floorRoom(
  held: readonly Pick<Held, "failed" | "feet" | "floors" | "silentSince">[],
  waits: boolean,
  now: number,
): number {
  if (waits) return 0;
  const open = held.filter((h) => !h.failed && h.feet === 0 && answers(h, now));
  return open.reduce((n, h) => n + Math.max(0, FLOOR_IN_HAND - h.floors), 0);
}

/**
 * The worker a chunk of the floor goes to, of `held` (`own`: its patch's): none while a mover waits on a
 * search (`waits`, the trap setting off), never one with a block of feet in hand (feet first), never
 * one that has answered nothing for `QUIET_MS` (at `now`). Its patch's if that has room, else the one
 * with the most room; one a view lacks now (`urgent`) goes to the one with the fewest chunks up to
 * `URGENT_IN_HAND`. None where none may take it: the page paints it.
 */
export function floorWorkerOf<H extends Pick<Held, "failed" | "feet" | "floors" | "jobs" | "silentSince">>(
  held: readonly H[],
  own: H | undefined,
  urgent: boolean,
  waits: boolean,
  now: number,
): H | undefined {
  if (waits) return undefined;
  const free = held.filter((h) => !h.failed && h.feet === 0 && answers(h, now));
  const roomy = free.filter((h) => h.floors < FLOOR_IN_HAND);
  if (own !== undefined && roomy.includes(own)) return own;
  const pick = roomy.length > 0 || !urgent ? roomy : free.filter((h) => h.floors < URGENT_IN_HAND);
  return pick.toSorted((a, b) => a.floors - b.floors || a.jobs.size - b.jobs.size)[0];
}

/** The most workers the land is given whatever the machine: for a review page, to see a phone's few on a large machine. */
export const landWorkersMost = { now: Number.POSITIVE_INFINITY };

/** How many workers this machine gives the land: a core kept for the page, at most four (eight on a machine of twelve cores or more), two where memory is small. */
function workersFor(): number {
  const cores = navigator.hardwareConcurrency || 2;
  const small =
    "deviceMemory" in navigator && typeof navigator.deviceMemory === "number" && navigator.deviceMemory <= 4;
  // A review page may ask for none, to see a browser that starts none.
  if (landWorkersMost.now <= 0) return 0;
  return Math.max(1, Math.min(small ? 2 : cores >= 12 ? 8 : 4, cores - 1, landWorkersMost.now));
}

/** A job (`id`) given to the worker holding `h`: from the first in hand, it is waited on to answer (`answers`). */
function gave(h: Held, id: number): void {
  if (h.jobs.size === 0) h.silentSince = performance.now();
  h.jobs.add(id);
}

/** A worker's answer to a block of feet: the block packed, or none. */
function packedOf(said: readonly unknown[]): Packed | null {
  const [, , is, boxes, on] = said;
  // Read into arrays of the page's own (a few kilobytes): a block is kept long after the message.
  return is instanceof Uint8Array && boxes instanceof Int32Array && on instanceof Uint32Array
    ? { is: new Uint8Array(is), boxes: new Int32Array(boxes), on: new Uint32Array(on) }
    : null;
}

/** A worker's answer to what stands in a box: the things and lights found, or none. */
function standingOf(said: readonly unknown[]): Standing | null {
  const [, , found] = said;
  if (typeof found !== "object" || found === null) return null;
  const things: unknown = Reflect.get(found, "things");
  const lights: unknown = Reflect.get(found, "lights");
  return Array.isArray(things) && Array.isArray(lights) ? { things, lights } : null;
}

/** A worker's answer to a chunk of the floor: its pixels, or none. */
function floorOf(said: readonly unknown[]): Uint8ClampedArray<ArrayBuffer> | null {
  const [, , pixels] = said;
  return pixels instanceof ArrayBuffer ? new Uint8ClampedArray(pixels) : null;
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
  /**
   * Jobs given and answered, for a review page, and the milliseconds the workers took for the far
   * rungs' pictures and the feet; of them the floor's chunks and their milliseconds, and what stands and its.
   */
  readonly counts = { given: 0, came: 0, ms: 0, floors: 0, floorMs: 0, stands: 0, standsMs: 0 };
  /** Every site's own land far out, held by the page alone: a job is sent the codes of its own block (`codesOf`). */
  sites: FarSites | null = null;

  /** Started in `s` (let go with it) on the country's waters and base as Leaf sent them; null where no worker will start. */
  static start(s: Scope, waters: Uint8Array, base: Uint8Array): LandPool | null {
    const pool = new LandPool();
    for (let n = workersFor(); n > 0; n--) {
      const held: Held = {
        worker: { send: () => undefined },
        jobs: new Set(),
        floors: 0,
        stands: 0,
        feet: 0,
        failed: false,
        silentSince: null,
      };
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

  /** How many workers are at work (`FloorHelp.workers` too). */
  get workers(): number {
    return this.#held.filter((h) => !h.failed).length;
  }

  /** Whether any worker is still at work: with none, the page makes its pictures itself. */
  get alive(): boolean {
    return this.#held.some((h) => !h.failed);
  }

  /** Whether another job may be given now. */
  get free(): boolean {
    return this.#held.some((h) => !h.failed && ownJobs(h) < IN_HAND);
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
    gave(h, id);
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
    const h = this.#feetWorker(bx, by);
    if (h === undefined) return Promise.resolve(null);
    const id = this.#next++;
    gave(h, id);
    h.feet++;
    this.counts.given++;
    // One a mover waits on (the trap setting off): the worker makes nothing else meanwhile (`turns.ts`).
    h.worker.send(["feet", id, bx, by, moverWaits.now() ? 1 : 0]);
    return new Promise((done) => this.#waiting.set(id, (said) => done(said === null ? null : packedOf(said))));
  }

  /** How many more of the floor's chunks the workers may be given now (`floorRoom`). */
  get room(): number {
    return floorRoom(this.#held, moverWaits.now(), performance.now());
  }

  /** Whether a chunk a view lacks now may be given now: a worker `floorWorkerOf` would give it to. */
  get takes(): boolean {
    return floorWorkerOf(this.#held, undefined, true, moverWaits.now(), performance.now()) !== undefined;
  }

  /**
   * A chunk of the floor's country ground (`floor.ts`), its corner at (`x`, `y`) in the country's
   * pixels, `w` by `h`: its pixels packed (`pack`), painted by the worker `floorWorkerOf` picks (its
   * patch's, where the land it reads is made already, if it may); null where none may take it now or
   * none could paint it. Asked only when one may (`room`; `takes`, for one a view lacks now: `urgent`).
   */
  ground(
    x: number,
    y: number,
    w: number,
    h: number,
    urgent = false,
    first = false,
  ): Promise<Uint8ClampedArray<ArrayBuffer> | null> {
    const own = this.#workerFor(FEET_BLOCK, Math.floor(x / 16), Math.floor(y / 16));
    const held = floorWorkerOf(this.#held, own, urgent, moverWaits.now(), performance.now());
    if (held === undefined) return Promise.resolve(null);
    const id = this.#next++;
    gave(held, id);
    held.floors++;
    this.counts.given++;
    this.counts.floors++;
    // One the view waits on to come back in is painted as it comes, before the worker's turn.
    held.worker.send(["floor", id, x, y, w, h, first ? 1 : 0]);
    return new Promise((done) => this.#waiting.set(id, (said) => done(said === null ? null : floorOf(said))));
  }

  /**
   * What stands in a box of the country (`standingIn`, its corner at (`x`, `y`) in the country's pixels):
   * found by the worker of its patch unless its hands are full, then the one with the fewest; null
   * where none could.
   */
  stands(x: number, y: number, w: number, h: number): Promise<Standing | null> | null {
    // Not while a mover waits on a search (the trap setting off): refused at once, asked again once it has set off.
    if (moverWaits.now()) return null;
    // A long job (some 10 to 30 ms): to the worker with no block of feet in hand and the fewest jobs.
    const now = performance.now();
    const held = this.#held
      .filter((m) => !m.failed && answers(m, now))
      .toSorted((a, b) => a.feet - b.feet || a.floors + a.stands - b.floors - b.stands || a.jobs.size - b.jobs.size)[0];
    if (held === undefined) return null;
    const id = this.#next++;
    gave(held, id);
    held.stands++;
    this.counts.given++;
    held.worker.send(["stands", id, x, y, w, h]);
    return new Promise((done) => this.#waiting.set(id, (said) => done(said === null ? null : standingOf(said))));
  }

  /**
   * The worker for a block of feet: its patch's, unless that has a floor chunk or what stands in hand
   * (a turn the block would wait for), then the one with none of those and the fewest jobs.
   */
  #feetWorker(bx: number, by: number): Held | undefined {
    const own = this.#workerFor(FEET_BLOCK, bx * FEET_BLOCK, by * FEET_BLOCK);
    if (own === undefined || own.floors + own.stands === 0) return own;
    const free = this.#held.filter((h) => !h.failed && h.floors + h.stands === 0 && ownJobs(h) < IN_HAND);
    return free.toSorted((a, b) => ownJobs(a) - ownJobs(b))[0] ?? own;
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
    if (own !== undefined && ownJobs(own) < IN_HAND) return own;
    return live.toSorted((a, b) => ownJobs(a) - ownJobs(b))[0];
  }

  #heard(h: Held, said: unknown): void {
    if (!Array.isArray(said) || !["made", "feet", "floor", "stands"].includes(said[0]) || typeof said[1] !== "number")
      return;
    const id = said[1];
    if (!h.jobs.delete(id)) return;
    h.silentSince = h.jobs.size > 0 ? performance.now() : null;
    this.counts.came++;
    if (said[0] === "feet") h.feet--;
    // Each answer's time where its kind sends it (`land.worker.ts`): the floor's and what stands at 3, a picture's and feet at 5.
    const took = (at: number): number => (typeof said[at] === "number" ? said[at] : 0);
    if (said[0] === "floor") {
      h.floors--;
      this.counts.floorMs += took(3);
    } else if (said[0] === "stands") {
      h.stands--;
      this.counts.stands++;
      this.counts.standsMs += took(3);
    } else this.counts.ms += took(5);
    this.#waiting.get(id)?.(said);
    this.#waiting.delete(id);
  }

  /** A worker would not run: let go, and what it had in hand answered with nothing, to be asked again. */
  #failed(h: Held): void {
    h.failed = true;
    Object.assign(h, { floors: 0, stands: 0, feet: 0, silentSince: null });
    for (const id of h.jobs) {
      this.#waiting.get(id)?.(null);
      this.#waiting.delete(id);
    }
    h.jobs.clear();
  }
}

/** Each country's land workers, the one getter whoever asks: one set of workers a country, however many ask (the far rungs, the floor). */
const pools = new WeakMap<CountryRegion, () => LandPool | null>();

/**
 * The land workers for a country opened from Leaf's parts (`CountryRegion.opened`), started the first
 * time they are asked for and told every part as it comes; nothing where it was opened otherwise or
 * none will start. The same workers for everyone who asks of the same country.
 */
export function landWorkers(country: CountryRegion): () => LandPool | null {
  const had = pools.get(country);
  if (had !== undefined) return had;
  const made = startedOn(country);
  pools.set(country, made);
  return made;
}

/** The getter of a country's land workers, started the first time it is called. */
function startedOn(country: CountryRegion): () => LandPool | null {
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
