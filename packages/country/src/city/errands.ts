import { must } from "@sequoia-leaf/core";
/** Short visits between real doors. Survey the lanes once, then only advance the people in view. */
import { type Dir, WALK } from "@sequoia-leaf/core/poses.ts";
import type { Point } from "@sequoia-leaf/world";
import { type Building, door, shop, WEST_GATE } from "@sequoia-leaf/world/city";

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

/** Collect neighbouring doors along the pavement. Don't send a resident to a house that isn't built yet. */
export function* errands(streets: Streets): Generator<void> {
  const doors = new Map(streets.lots.map((l) => [address(l), l]));
  const dirs = [1, SIDE, -1, -SIDE];
  for (const home of streets.lots) {
    const seed = home.x * 47 + home.y * 71 + home.look * 89;
    if (!shop(home) && seed % 5 > 1) continue;
    const d = door(home);
    if (Math.abs(d.x - WEST_GATE.x) < 18 && Math.abs(d.y - WEST_GATE.y) < 12 && !shop(home)) continue;
    yield;
    if (!streets.lane(d.x, d.y)) continue;
    const start = address(home);
    const prev = new Map([[start, -1]]);
    const queue = [start];
    let end = 0;
    // A block or two, including a bend around the back of a terrace.
    for (let i = 0; i < 190 && i < queue.length; i++) {
      const n = must(queue[i]);
      const dest = doors.get(n);
      if (dest && dest.stage <= home.stage && Math.abs((n % SIDE) - d.x) + Math.abs(Math.floor(n / SIDE) - d.y) >= 6) {
        end = n;
        if (queue.length >= 110 || shop(dest)) break;
      }
      for (let j = 0; j < 4; j++) {
        const k = n + must(dirs[(j + seed) % 4]);
        if (prev.has(k) || !streets.lane(k % SIDE, Math.floor(k / SIDE))) continue;
        prev.set(k, n);
        queue.push(k);
      }
    }
    if (!end) continue;
    const steps: Point[] = [];
    for (let n = end; n >= 0; n = prev.get(n) ?? -1) steps.push(tile(n));
    const resident = new Errand(steps.toReversed(), seed, start);
    streets.residents.set(start, { home, resident });
  }
}
