import { must } from "@sequoia-leaf/core";
/** Short visits between real doors. Survey the lanes once, then only advance the people in view. */
import { type Dir, POSE, WALK } from "@sequoia-leaf/core/poses.ts";
import type { Point } from "@sequoia-leaf/world";
import { type Building, door, shop } from "@sequoia-leaf/world/city";

import { hidesFolk } from "./squares.ts";
import type { Streets } from "./walk.ts";

const SIDE = 1 << 21;
const MID = SIDE / 2;
const key = (x: number, y: number) => (y + MID) * SIDE + MID + x;
const tileX = (n: number) => (n % SIDE) - MID;
const tileY = (n: number) => Math.floor(n / SIDE) - MID;

const stepAt = (l: Building) => ({ x: Math.floor(door(l).x), y: door(l).y });
const address = (l: Building) => key(stepAt(l).x, stepAt(l).y);
const tile = (n: number) => ({ x: tileX(n) * 16 + 8, y: tileY(n) * 16 + 8 });
import { type Neighbour, neighbours } from "@sequoia-leaf/core/places.ts";
export { neighbours, type Neighbour } from "@sequoia-leaf/core/places.ts";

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

type Part = { left: number; right: number; top: number; bottom: number; who: Neighbour };
function company() {
  const nearby: Part[] = [];
  return (steps: readonly Point[], seed: number): Neighbour => {
    let left = Infinity,
      top = Infinity,
      right = -Infinity,
      bottom = -Infinity;
    for (const { x, y } of steps) {
      left = Math.min(x, left);
      right = Math.max(x, right);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    const crowd = new Map<Neighbour, number>();
    for (const n of nearby) {
      if (n.right + 24 * 16 < left || n.left > right + 24 * 16 || n.bottom + 20 * 16 < top || n.top > bottom + 20 * 16)
        continue;
      crowd.set(n.who, (crowd.get(n.who) ?? 0) + 1);
    }
    let who = must(neighbours[seed % neighbours.length]);
    for (let i = 1; i < neighbours.length && crowd.has(who); i++) {
      const other = must(neighbours[(seed + i) % neighbours.length]);
      if ((crowd.get(other) ?? 0) < (crowd.get(who) ?? 0)) who = other;
    }
    nearby.push({ left, top, right, bottom, who });
    return who;
  };
}

function pavement(steps: readonly Point[], a: Building, b: Building) {
  function sill(l: Building) {
    const p = door(l);
    return { x: p.x * 16, y: p.y * 16 - 4 };
  }
  const away = steps.map(({ x, y }, i) => {
    const from = steps[i - 1],
      to = steps[i + 1];
    if (!from) return sill(a);
    if (!to) return sill(b);
    return { x: x + ((from.y - to.y) * 5) / 32, y: y + ((to.x - from.x) * 5) / 32 };
  });
  return {
    away,
    back: away.map((p, i) => {
      const original = must(steps[i]);
      return i === 0 || i === steps.length - 1 ? p : { x: original.x * 2 - p.x, y: original.y * 2 - p.y };
    }),
  };
}

export class Errand {
  readonly #pavement?: ReturnType<typeof pavement>;
  readonly who: Neighbour;
  readonly steps: readonly Point[];
  readonly pace: number;
  readonly offset: number;
  readonly id: number;
  constructor(
    steps: readonly Point[],
    seed: number,
    id = seed,
    who?: Neighbour,
    between?: readonly [Building, Building],
  ) {
    if (between) this.#pavement = pavement(steps, ...between);
    this.id = id;
    this.who = who ?? must(neighbours[Math.abs(seed) % neighbours.length]);
    this.steps = steps;
    this.pace = 2.45 + (seed % 11) * 0.13;
    this.offset = seed % 521;
  }
  /** Stop when hailed, then set off again from the same paving stone. */
  pose(time: number, pause?: Pause) {
    const waiting = pause?.since ?? 0;
    const length = this.steps.length - 1;
    const t = (waiting || time) - (pause?.delay ?? 0) + this.offset;
    const lap = length + (this.#pavement ? 4 : 8);
    const u = (t * this.pace) % (2 * lap);
    const back = u >= lap;
    const at = Math.min(length, back ? u - lap : u);
    const n = Math.min(length - 1, Math.floor(at));
    const lane = this.#pavement ? (back ? this.#pavement.back : this.#pavement.away) : this.steps;
    const a = must(lane[back ? length - n : n]);
    const b = must(lane[back ? length - n - 1 : n + 1]);
    const x = a.x + (b.x - a.x) * (at - n);
    const y = a.y + (b.y - a.y) * (at - n);
    const resting = waiting || at >= length;
    const rest = t % 4.3;
    const dir: Dir = waiting
      ? 0
      : resting
        ? rest < 2
          ? 0
          : 3
        : Math.abs(b.x - a.x) > Math.abs(b.y - a.y)
          ? b.x > a.x
            ? 2
            : 1
          : b.y > a.y
            ? 0
            : 3;
    const opacity = this.#pavement ? Math.min(1, Math.min(at, length - at) * 1.6) : 1;
    const pose = resting
      ? rest < 0.13
        ? POSE.blink
        : rest < 0.65
          ? POSE.breath
          : POSE.stand
      : (WALK[Math.floor(t * 8) % 4] ?? 0);
    return { x, y, dir, pose, opacity, loaded: !back && (waiting !== 0 || !resting || u - length < 1.9) };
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
  part: ReturnType<typeof company>,
  search = 190,
  doors?: ReadonlyMap<number, Building>,
): Errand | null {
  if (!clear(d.x, d.y)) return null;
  const start = key(d.x, d.y);
  const prev = new Map([[start, -1]]);
  const queue = [start];
  let end = -1;
  for (let i = 0; i < search && i < queue.length; i++) {
    const n = must(queue[i]);
    if (Math.abs(tileX(n) - d.x) + Math.abs(tileY(n) - d.y) >= 6) {
      const doorHere = destination(n, queue.length);
      if (doorHere) end = n;
      if (doorHere === "finish") break;
    }
    for (let j = 0; j < 4; j++) {
      const k = n + must(dirs[(j + seed) % 4]);
      if (prev.has(k) || !clear(tileX(k), tileY(k))) continue;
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
  const between = doors ? ([must(doors.get(start)), must(doors.get(end))] as const) : undefined;
  steps.reverse();
  return new Errand(steps, seed, id, part(steps, seed), between);
}

/** Homes, shops and working stops all send people out on the same street clock. */
export function* errands(streets: Streets, first = 0): Generator<void> {
  const doors = new Map(streets.lots.map((l) => [address(l), l]));
  const lane = (x: number, y: number) => streets.lane(x, y);
  const shops = streets.shops.map(stepAt);
  const part = company();
  const visits = new Map<number, Set<number>>();
  for (const home of streets.lots) {
    if (first && (home.town ?? -1) < first) continue;
    const seed = (home.x * 47 + home.y * 71 + home.look * 89) >>> 0;
    const d = stepAt(home);
    const highStreet = shops.some((p) => Math.abs(p.x - d.x) < 15 && Math.abs(p.y - d.y) < 13);
    if (!highStreet && seed % 5 > 1) continue;
    yield;
    const resident = errand(
      d,
      seed,
      address(home),
      lane,
      (n, visited) => {
        const dest = doors.get(n);
        if (
          !dest ||
          dest.stage > home.stage ||
          visits.get(address(home))?.has(n) ||
          (visits.get(n)?.size ?? 0) >= (shop(dest) ? 1 + dest.floors : 2)
        )
          return false;
        return visited >= (highStreet ? 300 : 110) || shop(dest) ? "finish" : true;
      },
      { x: 0, y: 0 },
      part,
      highStreet ? 460 : 190,
      doors,
    );
    if (resident) {
      const end = must(resident.steps.at(-1));
      const to = key(Math.floor(end.x / 16), Math.floor(end.y / 16));
      const calls = visits.get(to) ?? new Set<number>();
      calls.add(address(home));
      visits.set(to, calls);
      streets.residents.set(resident.id, { home, resident });
    }
  }
  for (const town of streets.towns.slice(first)) {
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
        part,
      );
      if (resident)
        streets.residents.set(resident.id, { home: { x: q.x + d.x, y: q.y + d.y, w: 1, h: 0, stage: 0 }, resident });
    }
  }
}
