import type { Pt } from "@sequoia-leaf/kit/util.ts";
import { seedOf } from "@sequoia-leaf/town/clock.ts";
import { BUSY, ERRANDS, piece, piecesOf, place, RESTS, type Spot, STRINGS } from "@sequoia-leaf/town/map/map.ts";
import type { Stand } from "@sequoia-leaf/town/map/rows.ts";

import { wire } from "./strings.ts";

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const spot = (x: number, y: number, dir: Spot["dir"]): Spot => ({ x, y, dir });

const LOGS: readonly Spot[] = RESTS.filter((r) => r.at === "table" && !r.yours).map((r) => spot(r.x, r.y, r.dir));

export const SEATED: Readonly<Record<Stand, number>> = { works: 0, table: LOGS.length, grove: 0 };

export const LAID: Readonly<Record<Stand, readonly Spot[]>> = {
  works: BUSY.works.spots,
  table: [...LOGS, ...BUSY.table.spots],
  grove: BUSY.grove.spots,
};

export const sits = (at: Stand, n: number): boolean => n < SEATED[at];

const ACROSS = 10;
const TALL = { stands: 21, front: 19, side: 16 } as const;
export const CRATE = { w: 6, h: 5 } as const;

export const crateAt = (s: Spot): Box => ({
  x: s.dir === 1 ? s.x - 4 - CRATE.w : s.x + 4,
  y: s.y - CRATE.h,
  w: CRATE.w,
  h: CRATE.h,
});

export function footprint(at: Stand, s: Spot, seated: boolean): Box[] {
  const tall = !seated ? TALL.stands : s.dir === 0 ? TALL.front : TALL.side;
  const figure = { x: s.x - ACROSS / 2, y: s.y - tall, w: ACROSS, h: tall };
  return at === "works" ? [figure, crateAt(s)] : [figure];
}

const box = (x: number, y: number, w: number, h: number): Box => ({ x, y, w, h });

export const meet = (a: Box, b: Box, gap = 0): boolean =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

export function keepClear(): Box[] {
  const stands = (["works", "grove"] as const).map((id) => place(id).stand);
  const works = piece("works");
  return [
    ...RESTS.flatMap((s) => [
      box(s.x - 5, s.y - TALL.front, ACROSS, TALL.front),
      box(s.from.x - 5, s.from.y - 4, ACROSS, 5),
    ]),
    ...Object.values(ERRANDS).flatMap((ss) => ss.map((s) => box(s.x - 5, s.y - 14, ACROSS, 14))),
    ...stands.map((p) => box(p.x - 6, p.y - TALL.stands, 12, TALL.stands + 2)),
    box(works.x + 18, works.y - 4, 24, 26),
    ...piecesOf("post").map((p) => box(p.x - 3, p.y - 42, 14, 42)),
  ];
}

export interface Thing {
  box: Box;
  z: number;
}

const FEET = 4;

export const clearOf =
  (things: readonly Thing[]) =>
  (b: Box): boolean => {
    const foot = b.y + b.h;
    const feet = box(b.x, foot - FEET, b.w, FEET);
    return things.every(
      (t) => !meet(feet, box(t.box.x, t.z - FEET, t.box.w, FEET + 1)) && !(t.z > foot && meet(b, t.box)),
    );
  };

export const strings = (): Box[] => STRINGS.flatMap((s) => wire(s).map((p) => box(p.x, p.y, 1, 1)));

function facing(p: Pt, to: Pt): Spot["dir"] {
  const dx = to.x - p.x;
  const dy = to.y - p.y;
  return Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 2) : dy < 0 ? 3 : 0;
}

const OUT = 56;
const TRY = 4;
export const APART = 2;

export function further(at: Stand, most: number, open: (p: Pt) => boolean, clear: (b: Box) => boolean): Spot[] {
  const laid = LAID[at];
  const out = [...laid];
  const taken = laid.flatMap((s, n) => footprint(at, s, sits(at, n)));
  const mid = BUSY[at].middle;
  const near = (p: Pt): number => Math.min(...laid.map((s) => Math.hypot(s.x - p.x, s.y - p.y)));
  const xs = laid.map((s) => s.x);
  const ys = laid.map((s) => s.y);
  const tries: Pt[] = [];
  for (let y = Math.min(...ys) - OUT; y <= Math.max(...ys) + OUT; y += TRY)
    for (let x = Math.min(...xs) - OUT; x <= Math.max(...xs) + OUT; x += TRY) tries.push({ x, y });
  const order = tries
    .filter((p) => near(p) <= OUT)
    .map((p) => ({ p, d: Math.hypot(p.x - mid.x, p.y - mid.y) }))
    .toSorted((a, b) => a.d - b.d || a.p.y - b.p.y || a.p.x - b.p.x);
  for (const { p } of order) {
    if (out.length >= most) break;
    if (!open(p)) continue;
    const away: Spot["dir"] = p.x < mid.x ? 1 : 2;
    const dirs: Spot["dir"][] = at === "works" ? [away, away === 1 ? 2 : 1] : [facing(p, mid)];
    for (const dir of dirs) {
      const s = spot(p.x, p.y, dir);
      const boxes = footprint(at, s, false);
      if (!boxes.every(clear) || boxes.some((b) => taken.some((t) => meet(b, t, APART)))) continue;
      out.push(s);
      taken.push(...boxes);
      break;
    }
  }
  return out;
}

export function choose(
  count: number,
  laid: number,
  ids: readonly string[],
  had: ReadonlyMap<string, number>,
  seated = 0,
  shut: ReadonlySet<number> = new Set(),
): Map<string, number> {
  const out = new Map<string, number>();
  const used = new Set<number>();
  const here = [...new Set(ids)];
  const hand = Math.min(laid, count);
  const seats = Array.from({ length: Math.min(seated, hand) }, (_, k) => k);
  const pick = hand - seats.length;
  for (const id of here) {
    const n = had.get(id);
    if (n === undefined || n >= count || used.has(n)) continue;
    out.set(id, n);
    used.add(n);
  }
  for (const id of here.filter((i) => !out.has(i)).toSorted()) {
    const want = pick > 0 ? seedOf(id) % pick : 0;
    const round = Array.from({ length: pick }, (_, k) => seats.length + ((want + k) % pick));
    const rest = Array.from({ length: count - hand }, (_, k) => hand + k);
    const n = [...seats, ...round, ...rest].find((k) => !used.has(k) && !shut.has(k));
    if (n === undefined) continue;
    out.set(id, n);
    used.add(n);
  }
  return out;
}

export function makeSpots(spotsOf: (at: Stand) => readonly Spot[]) {
  const had = new Map<Stand, Map<string, number>>();
  return {
    place(
      at: Stand,
      ids: readonly string[],
      held: (s: Spot) => boolean = () => false,
    ): Map<string, { spot: Spot; n: number }> {
      const spots = spotsOf(at);
      const shut = new Set(spots.slice(0, SEATED[at]).flatMap((s, n) => (held(s) ? [n] : [])));
      const now = choose(spots.length, LAID[at].length, ids, had.get(at) ?? new Map(), SEATED[at], shut);
      had.set(at, now);
      const out = new Map<string, { spot: Spot; n: number }>();
      for (const [id, n] of now) {
        const s = spots[n];
        if (s) out.set(id, { spot: s, n });
      }
      return out;
    },
  };
}

export interface Pose {
  x: number;
  y: number;
  dir: Spot["dir"];
  seated: boolean;
  dozing: boolean;
  work: Work | null;
}

export function poseAt(o: { id: string; at: Stand; spot: Spot; n: number; away: boolean; now: number }): Pose {
  const { spot: s } = o;
  const at = { x: s.x, y: s.y };
  if (o.away) return { ...at, dir: sits(o.at, o.n) ? s.dir : 0, seated: true, dozing: true, work: null };
  if (o.at === "works") {
    const work = atWork(o.id, s, o.now);
    return { ...at, dir: work.dir, seated: false, dozing: false, work };
  }
  return { ...at, dir: s.dir, seated: sits(o.at, o.n), dozing: false, work: null };
}

export const WORK_MS = 9000;
const ROUND = { hammer: 4800, lift: 5300, look: 7300 } as const;
const BLOW = 800;
const UP = 450;
const BLOWS = ROUND.hammer / BLOW;

export interface Work {
  dir: Spot["dir"];
  held: boolean;
  hammer: "up" | "down" | null;
  blow: number;
}

const mod = (n: number, by: number): number => ((n % by) + by) % by;

export function atWork(id: string, s: Spot, now: number): Work {
  const off = seedOf(id) % WORK_MS;
  const into = mod(now + off, WORK_MS);
  const began = now - into;
  const k = Math.min(BLOWS - 1, Math.floor((into - UP) / BLOW));
  const blow = k >= 0 ? began + k * BLOW + UP : began - WORK_MS + (BLOWS - 1) * BLOW + UP;
  if (into < ROUND.hammer) {
    const up = into % BLOW < UP;
    return { dir: s.dir, held: false, hammer: up ? "up" : "down", blow };
  }
  if (into < ROUND.lift) return { dir: s.dir, held: true, hammer: null, blow };
  if (into < ROUND.look) return { dir: 0, held: true, hammer: null, blow };
  return { dir: s.dir, held: false, hammer: null, blow };
}
