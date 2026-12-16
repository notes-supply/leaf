import { must } from "@sequoia-leaf/core";
/** Short visits between real doors. Survey the lanes once, then only advance the people in view. */
import { type Dir, WALK } from "@sequoia-leaf/core/poses.ts";
import type { Point } from "@sequoia-leaf/world";
import { type Building, door, shop, WEST_GATE } from "@sequoia-leaf/world/city";

import { hidesFolk } from "./squares.ts";
import type { Streets } from "./walk.ts";

const SIDE = 65536;
const key = (x: number, y: number) => y * SIDE + x;
const address = (l: Building) => key(door(l).x, door(l).y);
const tile = (n: number) => ({ x: (n % SIDE) * 16 + 8, y: Math.floor(n / SIDE) * 16 + 8 });
export const neighbours = ["porter", "student", "cook", "baker", "gardener", "weaver", "painter", "potter"] as const;
export type Neighbour = (typeof neighbours)[number];

export interface Pause {
  id: number;
  since: number;
  delay: number;
}

/** One street clock. A neighbour stays until the last person talking to them has gone.
 * Tell new arrivals about past stops once. Afterwards only changed clocks go on the wire. */
export class Pauses {
  readonly by = new Map<number, Pause>();
  readonly #changed = new Map<number, number>();
  readonly #held = new Set<number>();
  revision = 0;
  hold(id: number, now: number): void {
    if (this.#held.has(id)) return;
    this.#held.add(id);
    this.by.set(id, { id, since: now, delay: this.by.get(id)?.delay ?? 0 });
    this.#changed.set(id, ++this.revision);
  }
  release(now: number, busy: (id: number) => boolean): void {
    for (const id of this.#held) {
      if (busy(id)) continue;
      const { since, delay } = must(this.by.get(id));
      this.#held.delete(id);
      this.by.set(id, { id, since: 0, delay: delay + Math.max(0, now - since) });
      this.#changed.set(id, ++this.revision);
    }
  }
  changes(since: number): Pause[] | undefined {
    if (since === this.revision) return;
    return [...this.by.values()].filter((p) => (this.#changed.get(p.id) ?? 0) > since);
  }
}

export class Errand {
  readonly who: Neighbour;
  readonly steps: readonly Point[];
  readonly pace: number;
  readonly offset: number;
  readonly id: number;
  constructor(steps: readonly Point[], seed: number, id = seed) {
    this.id = id;
    this.who = neighbours[seed % neighbours.length] ?? "porter";
    this.steps = steps;
    this.pace = 2.45 + (seed % 11) * 0.13;
    this.offset = seed % 521;
  }
  /** Stop when hailed, then set off again from the same paving stone. */
  pose(time: number, pause?: Pause) {
    const waiting = pause?.since ?? 0;
    const length = this.steps.length - 1;
    const t = (waiting || time) - (pause?.delay ?? 0) + this.offset;
    const lap = length + 8;
    const u = (t * this.pace) % (2 * lap);
    const back = u >= lap;
    const at = Math.min(length, back ? u - lap : u);
    const n = Math.min(length - 1, Math.floor(at));
    const a = must(this.steps[back ? length - n : n]);
    const b = must(this.steps[back ? length - n - 1 : n + 1]);
    const x = a.x + (b.x - a.x) * (at - n);
    const y = a.y + (b.y - a.y) * (at - n);
    const resting = waiting || at >= length;
    const dir: Dir = waiting ? 0 : resting ? 3 : b.x > a.x ? 2 : b.x < a.x ? 1 : b.y > a.y ? 0 : 3;
    return { x, y, dir, pose: resting ? 0 : (WALK[Math.floor(t * 8) % 4] ?? 0) };
  }
}

const dirs = [1, SIDE, -1, -SIDE];
/** Plan short visits once. At the markets the grid is local to the clearing, including
 * in regions west and north of the original country. The same routes run on the server. */
function errand(
  d: Point,
  seed: number,
  id: number,
  clear: (x: number, y: number) => boolean,
  destination: (n: number, visited: number) => boolean | "finish",
  origin: Point,
): Errand | null {
  if (!clear(d.x, d.y)) return null;
  const start = key(d.x, d.y);
  const prev = new Map([[start, -1]]);
  const queue = [start];
  let end = -1;
  for (let i = 0; i < 190 && i < queue.length; i++) {
    const n = must(queue[i]);
    if (Math.abs((n % SIDE) - d.x) + Math.abs(Math.floor(n / SIDE) - d.y) >= 6) {
      const doorHere = destination(n, queue.length);
      if (doorHere) end = n;
      if (doorHere === "finish") break;
    }
    for (let j = 0; j < 4; j++) {
      const k = n + must(dirs[(j + seed) % 4]);
      if (prev.has(k) || !clear(k % SIDE, Math.floor(k / SIDE))) continue;
      prev.set(k, n);
      queue.push(k);
    }
  }
  if (end < 0) return null;
  const steps: Point[] = [];
  for (let n = end; n >= 0; n = prev.get(n) ?? -1) {
    const p = tile(n);
    steps.push({ x: p.x + origin.x * 16, y: p.y + origin.y * 16 });
  }
  return new Errand(steps.toReversed(), seed, id);
}

/** Homes, shops and working stops all send people out on the same street clock. */
export function* errands(streets: Streets): Generator<void> {
  const doors = new Map(streets.lots.map((l) => [address(l), l]));
  const lane = (x: number, y: number) => streets.lane(x, y);
  for (const home of streets.lots) {
    const seed = home.x * 47 + home.y * 71 + home.look * 89;
    if (!shop(home) && seed % 5 > 1) continue;
    const d = door(home);
    if (Math.abs(d.x - WEST_GATE.x) < 18 && Math.abs(d.y - WEST_GATE.y) < 12 && !shop(home)) continue;
    yield;
    const resident = errand(
      d,
      seed,
      address(home),
      lane,
      (n, visited) => {
        const dest = doors.get(n);
        if (!dest || dest.stage > home.stage) return false;
        return visited >= 110 || shop(dest) ? "finish" : true;
      },
      { x: 0, y: 0 },
    );
    if (resident) streets.residents.set(resident.id, { home, resident });
  }
  for (const town of streets.towns) {
    const q = town.square;
    const furniture = streets.furniture.filter(
      (s) => s.x + s.w > q.x && s.x < q.x + q.w && s.y + s.h >= q.y - 1 && s.y < q.y + q.h,
    );
    const behind = hidesFolk(furniture);
    const clear = (x: number, y: number) =>
      x >= 0 &&
      y >= 0 &&
      x < q.w &&
      y < q.h &&
      streets.clear(x + q.x, y + q.y) &&
      !behind({ x: q.x + x + 0.5, y: q.y + y + 0.5 });
    const calls = furniture
      .filter(
        (s) =>
          s.kind === "well" ||
          s.kind === "workplace" ||
          s.kind === "cart" ||
          s.kind === "board" ||
          s.kind === "stall" ||
          s.kind === "pavilion" ||
          s.kind === "trough",
      )
      .map((s) => ({ x: Math.floor(s.x + s.w / 2) - q.x, y: Math.ceil(s.y + s.h) - q.y }))
      .filter((p) => clear(p.x, p.y));
    // The paths into the market bring walkers round both sides of the tree and past the post.
    if (town.kind === "capital") {
      for (const [x, y] of [
        [4, 15],
        [10, 17],
        [20, 16],
        [22, 9],
        [7, 10],
        [14, 1],
      ] as const)
        if (clear(x, y)) calls.push({ x, y });
    }
    const targets = new Set(calls.map((p) => key(p.x, p.y)));
    for (const [i, d] of calls.entries()) {
      yield;
      const seed = town.id * 131 + i * 37;
      const resident = errand(
        d,
        seed,
        -1 - seed,
        clear,
        (n, visited) => targets.has(n) && (visited >= 120 ? "finish" : true),
        q,
      );
      if (resident)
        streets.residents.set(resident.id, { home: { x: q.x + d.x, y: q.y + d.y, w: 1, h: 0, stage: 0 }, resident });
    }
  }
}
