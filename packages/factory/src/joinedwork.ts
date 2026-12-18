import { drawOf } from "./clocks.ts";
import { JOINED } from "./content/machines.ts";
import type { Joined } from "./joined.ts";
import type { Kit } from "./kinds/kit.ts";
import { begin, takesUpTo } from "./kinds/maker.ts";
import { toward } from "./land.ts";
import { NONE, PACE, PACE_MOST, RECIPE, type Recipe, timesOf } from "./tables.ts";
import { held, holderOf, put, take, type Wire, type Yard } from "./yard.ts";

const NO_ROOM = new Error("No room for an accepted ingredient");
const MISSING = new Error("Missing ingredients for a joined machine");

interface Fraction {
  readonly tile: number;
  readonly den: number;
  readonly initial: number[];
  num: number;
}

export interface JoinedWork {
  readonly group: Joined;
  readonly speed: number;
  readonly draw: number;
  readonly clocks: readonly Fraction[];
}

export function pacedGroup(y: Yard, g: Joined, lit: Uint8Array): JoinedWork | null {
  const clocks = new Map<number, Fraction>();
  let speed = 0,
    draw = 0,
    powered = false;
  const h = y.holders;
  for (const t of g.tiles) {
    if (!lit[t]) continue;
    powered = true;
    draw += drawOf(y, t);
    const pace = PACE[y.grade[t] ?? 0] ?? 0;
    const r = holderOf(y, t);
    const den = h.den[r] ?? 0;
    if (!den) speed += pace;
    else {
      let clock = clocks.get(den);
      if (!clock) {
        clock = { tile: t, num: 0, den, initial: [] };
        clocks.set(den, clock);
      }
      clock.num += pace * (h.num[r] ?? 0);
      if (t !== clock.tile && h.carry[r]) clock.initial.push(t);
    }
  }
  return powered ? { group: g, speed, draw: draw * JOINED.power, clocks: [...clocks.values()] } : null;
}

export function connectGroup(y: Yard, g: Joined, taken: Uint8Array): void {
  g.neighbours.length = 0;
  g.outlets.length = 0;
  g.limits.fill(0);
  for (const o of g.outs) {
    const to = toward(y.land, g.i + o.dx + o.dy * y.land.w, o.way);
    if (to < 0) continue;
    const side = o.way ^ 2;
    if (y.kind[to] !== NONE) g.neighbours.push(to);
    if ((taken[to] ?? 0) & (17 << side)) g.outlets.push({ to, side });
  }
}

function earned(y: Yard, group: JoinedWork, times: number): number {
  let total = group.speed * times;
  const h = y.holders;
  for (let j = 0; j < group.clocks.length; j++) {
    const clock = group.clocks[j];
    if (!clock) continue;
    const r = holderOf(y, clock.tile);
    let work = clock.num * times + (h.carry[r] ?? 0);
    if (clock.initial.length) {
      for (let p = 0; p < clock.initial.length; p++) {
        const row = holderOf(y, clock.initial[p] ?? -1);
        work += h.carry[row] ?? 0;
        h.carry[row] = 0;
      }
      clock.initial.length = 0;
    }
    const units = Math.floor(work / clock.den);
    total += units;
    h.carry[r] = work - units * clock.den;
  }
  return total * JOINED.pace;
}

export function giveJoined(k: Kit, y: Yard, g: Joined, n: number, wire: Wire): void {
  const h = y.holders;
  const limit = takesUpTo(k, y, g.i, n, wire) / g.inputs;
  if (limit !== g.limits[n]) {
    g.limits[n] = limit;
    g.put[n] = 0;
  }
  for (let j = g.put[n] ?? 0; j < g.tiles.length; j++) {
    const r = holderOf(y, g.tiles[j] ?? -1);
    if (held(h, r, n) >= limit) continue;
    put(h, r, n);
    put(h, g.r, n);
    g.put[n] = j;
    g.take[n] = Math.min(j, g.take[n] ?? 0);
    return;
  }
  throw NO_ROOM;
}

function use(y: Yard, g: Joined, n: number, count: number): void {
  const h = y.holders;
  for (let j = g.take[n] ?? 0; j < g.tiles.length; j++) {
    const r = holderOf(y, g.tiles[j] ?? -1);
    const have = held(h, r, n);
    if (!have) continue;
    const used = Math.min(have, count);
    take(h, r, n, used);
    g.put[n] = Math.min(j, g.put[n] ?? 0);
    count -= used;
    if (!count) {
      g.take[n] = j;
      return;
    }
  }
  throw MISSING;
}

function reserveJob(y: Yard, g: Joined, rec: Recipe): void {
  const h = y.holders;
  const r = holderOf(y, g.i);
  for (let p = 0; p < rec.from.length; p++) {
    const n = rec.from[p] ?? NONE;
    const need = rec.need[p] ?? 1;
    if (held(h, r, n) >= need) continue;
    use(y, g, n, need);
    put(h, r, n, need);
    g.take[n] = 0;
  }
  g.active = g.i;
  h.making[r] = rec.out;
  h.last[r] = rec.out;
}

function finishJobs(y: Yard, g: Joined, rec: Recipe, count: number, active: number): void {
  const h = y.holders;
  for (let p = 0; p < rec.from.length; p++) {
    const n = rec.from[p] ?? NONE;
    const used = (rec.need[p] ?? 1) * count;
    if (active < 0) use(y, g, n, used);
    else {
      take(h, active, n, used);
      g.put[n] = 0;
    }
    take(h, g.r, n, used);
  }
  if (active >= 0) {
    g.active = g.jobs.pop() ?? -1;
    h.work[active] = 0;
    h.making[active] = NONE;
  }
  let remaining = count;
  for (let j = g.free; remaining && j < g.tiles.length; j++) {
    const s = holderOf(y, g.tiles[j] ?? -1);
    if (h.out[s] !== NONE) continue;
    h.out[s] = rec.out;
    h.last[s] = rec.out;
    g.free = j + 1;
    if (j < g.first) {
      g.first = j;
      h.out[g.r] = rec.out;
    }
    remaining--;
  }
}

export function sentJoined(y: Yard, g: Joined): void {
  const h = y.holders;
  const s = holderOf(y, g.tiles[g.first] ?? -1);
  h.out[s] = NONE;
  g.free = Math.min(g.first, g.free);
  if (h.more[g.r]) {
    h.more[g.r] = (h.more[g.r] ?? 1) - 1;
    while (++g.first < g.tiles.length) {
      const n = h.out[holderOf(y, g.tiles[g.first] ?? -1)] ?? NONE;
      if (n !== NONE) {
        h.out[g.r] = n;
        return;
      }
    }
  }
  h.out[g.r] = NONE;
  g.first = g.tiles.length;
}

export function workJoined(k: Kit, y: Yard, work: JoinedWork, wire: Wire): void {
  const g = work.group;
  const { i, r } = g;
  const h = y.holders;
  let filled = h.out[r] === NONE ? 0 : (h.more[r] ?? 0) + 1;
  if (filled >= g.capacity || (h.making[r] === NONE && !begin(k, y, i, r, wire))) return;
  const rec = RECIPE[h.making[r] ?? NONE];
  if (!rec) return;
  const kind = y.kind[i] ?? NONE;
  let left = earned(y, work, timesOf(kind, rec)) + (h.work[r] ?? 0);
  if (g.spare.length) {
    for (let j = 0; j < g.spare.length; j++) h.work[holderOf(y, g.spare[j] ?? -1)] = 0;
    g.spare.length = 0;
  }
  if (g.active < 0 && h.work[r]) h.work[holderOf(y, i)] = 0;
  let made = false;
  while (true) {
    const job = RECIPE[h.making[r] ?? NONE];
    if (!job) break;
    const active = holderOf(y, g.active);
    if (left < job.work) {
      if (active < 0) reserveJob(y, g, job);
      h.work[active < 0 ? holderOf(y, i) : active] = left;
      break;
    }
    let count = active < 0 ? Math.min(g.capacity - filled, Math.floor(left / job.work)) : 1;
    const order = k.ITEM_INFO[job.out]?.equipment;
    if (order) count = 1;
    if (count > 1)
      for (let p = 0; p < job.from.length; p++)
        count = Math.min(count, Math.floor(held(h, r, job.from[p] ?? NONE) / (job.need[p] ?? 1)));
    finishJobs(y, g, job, count, active);
    if (order) {
      for (let j = 0; j < g.tiles.length; j++) y.set[g.tiles[j] ?? -1] = NONE;
      left = job.work;
    }
    made = true;
    filled += count;
    left -= job.work * count;
    h.more[r] = filled - 1;
    const next = holderOf(y, g.active);
    h.making[r] = h.making[next] ?? NONE;
    if (next >= 0 && filled >= g.capacity) left = 0;
    left += h.work[next] ?? 0;
    if (filled >= g.capacity || !left || (next < 0 && !begin(k, y, i, r, wire))) {
      if (next >= 0) h.work[next] = left;
      else if (left) {
        left = Math.min(left, PACE_MOST - 1);
        h.work[holderOf(y, i)] = left;
      }
      break;
    }
  }
  h.work[r] = left;
  if (made) k.roomBeside(y, i, wire.waiting);
}
