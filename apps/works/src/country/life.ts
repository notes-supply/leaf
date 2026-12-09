/**
 * The towns lived in, close in: a few townsfolk in each town in view, wandering between its doors, its well,
 * its board, its redwood and its square, and smoke from every house's chimney. Townsfolk are the town's own
 * folk, its gnomes in their hats as the yard draws them (`art.m`), each where a function of the time puts it, so every page
 * sees the same and nothing is kept for them: a home house, a stop near it a leg, a walk there and a wait.
 * None of their stops is on a way's line: they cross the ride's road, never stand on it.
 */
import { lessMotion } from "@sequoia-leaf/kit/dom.ts";
import { along, edgeLength, type Stand, type Town, type World } from "@sequoia-leaf/world";

import type { Machines } from "../art/machine-set.ts";
import type { Put } from "../figure/you.ts";
import { smoke } from "../fx.ts";
import { place } from "../view/camera.ts";

/** How many townsfolk a town has, by its kind: the capital most. */
const FOLK: Record<string, number> = { capital: 18, harbour: 8, crossing: 8 };
const FOLK_ELSE = 6;
/** A townsfolk's stops lie within this many tiles of their home's door. */
const ROAM = 6;
/** Tiles a second, walking. */
const PACE = 1.4;
/** Seconds a leg: a walk to the next stop and a wait there. */
const LEG = 12;
/** No stop within this many tiles of a way's line. */
const OFF_WAY = 1.5;
/** Seconds between a house's puffs, at least, and how much more at most. */
const PUFF = [0.3, 0.3] as const;
const SMOKE = "#9a82a8";

/** A stop: where a townsfolk may stand, in tiles. */
interface Stop {
  readonly x: number;
  readonly y: number;
}
/** A town's townsfolk and where they may stand. */
interface Folk {
  readonly town: Town;
  readonly houses: readonly Stand[];
  /** What stands in the town with a picture a townsfolk can be behind. */
  readonly stands: readonly Stand[];
  /** Each townsfolk's stops: those near their home's door. */
  readonly stops: readonly (readonly Stop[])[];
}

/** A world point (`x`, `y`, in tiles) on the page, in its pixels: the home site's corner is the page's (`place`). */
const onPage = (x: number, y: number): { x: number; y: number } => ({ x: (x - place.x) * 16, y: (y - place.y) * 16 });

const made = new WeakMap<World, readonly Folk[]>();
/** When each house next puffs, by its place in the world's stands. */
const puffs = new Map<Stand, number>();

const hash = (a: number, b: number, c: number): number => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35) ^ Math.imul(c, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

/** The middle of a stand's foot's south edge, where a townsfolk stands before it (a door, the well's lip), in tiles. */
const before = (s: Stand): Stop => ({ x: s.x + s.w / 2, y: s.y + s.h + 0.6 });

/** Whether a point (`x`, `y`, in tiles) lies within `m` tiles of a town's square. */
const near = (t: Town, x: number, y: number, m: number): boolean =>
  x > t.square.x - m && x < t.square.x + t.square.w + m && y > t.square.y - m && y < t.square.y + t.square.h + m;

/** The towns' townsfolk and their stops, worked out once a world. */
function folkOf(world: World): readonly Folk[] {
  const had = made.get(world);
  if (had) return had;
  // The ways' lines, a tile apart.
  const ways: Stop[] = world.edges.flatMap((e) =>
    Array.from({ length: Math.floor(edgeLength(e)) + 1 }, (_, s) => along(e, s)),
  );
  const out = world.towns.map((town): Folk => {
    const stands = world.stands.filter((s) => near(town, s.x, s.y, 40) && s.kind !== "lamp" && s.kind !== "crates");
    const lines = ways.filter((p) => near(town, p.x, p.y, 48));
    const offWay = (p: Stop): boolean => lines.every((q) => Math.hypot(p.x - q.x, p.y - q.y) > OFF_WAY);
    const sq = town.square;
    const square = Array.from({ length: 8 }, (_, k) => ({
      x: sq.x + 1 + hash(town.id, k, 1) * (sq.w - 2),
      y: sq.y + 1 + hash(town.id, k, 2) * (sq.h - 2),
    }));
    const all = [...stands.map(before), ...square].filter(offWay);
    const houses = stands.filter((s) => s.kind === "house");
    const many = FOLK[town.kind] ?? FOLK_ELSE;
    const stops = Array.from({ length: houses.length === 0 ? 0 : many }, (_, k) => {
      const home = houses[Math.floor(hash(town.id, k, 3) * houses.length)];
      const door = home ? before(home) : { x: sq.x, y: sq.y };
      const away = (p: Stop): number => Math.hypot(p.x - door.x, p.y - door.y);
      const mine = all.filter((p) => away(p) <= ROAM);
      // Too few stops near home: its door and the nearest two, never the far side of the town.
      return mine.length > 1 ? mine : [door, ...all.toSorted((a, b) => away(a) - away(b)).slice(0, 2)];
    });
    return { town, houses, stands, stops };
  });
  made.set(world, out);
  return out;
}

/** How high a stand's picture rises over its foot, in tiles, at most: a townsfolk within it, behind its foot, is hidden by it. */
const TALL = 3;
/** Whether a townsfolk at `p` (tiles) is behind one of `stands`: within its picture and north of its foot, so hidden by it. */
const behind = (stands: readonly Stand[], p: Stop): boolean =>
  stands.some((s) => p.x > s.x - 0.5 && p.x < s.x + s.w + 0.5 && p.y < s.y + s.h && p.y > s.y + s.h - TALL);

/** Where the `k`th townsfolk of `f` is at `t` (seconds), in tiles, the way they face, and their pose. */
function folkAt(f: Folk, k: number, t: number): { x: number; y: number; step: number | null } | null {
  const stops = f.stops[k];
  const first = stops?.[0];
  if (!stops || first === undefined) return null;
  const u = t + hash(f.town.id, k, 4) * LEG;
  const leg = Math.floor(u / LEG);
  const pick = (n: number): Stop => stops[Math.floor(hash(f.town.id * 131 + k, n, 5) * stops.length)] ?? first;
  const [a, b] = [pick(leg), pick(leg + 1)];
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const into = u - leg * LEG;
  // A walk always ends within its leg, the quicker the further: never cut short where the next leg begins.
  const walk = Math.min(Math.hypot(dx, dy) / PACE, LEG * 0.8);
  if (into >= walk) return { x: b.x, y: b.y, step: null };
  const s = into / walk;
  return { x: a.x + dx * s, y: a.y + dy * s, step: Math.floor(into * 6) % 2 };
}

/**
 * The towns in a view (`view`, the page's pixels) lived in: their townsfolk (the yard's gnomes, `look`) drawn among what stands (`put`, the
 * frame's corner at the view's; `seen` puts a place on the screen's grid), their chimneys puffing, at `t` seconds.
 */
export function townLife(
  world: World,
  look: Machines,
  put: Put,
  view: { readonly x: number; readonly y: number; readonly w: number; readonly h: number },
  seen: (v: number) => number,
  t: number,
): void {
  const m = 64;
  const inView = (p: { x: number; y: number }): boolean =>
    p.x > view.x - m && p.x < view.x + view.w + m && p.y > view.y - m && p.y < view.y + view.h + m * 2;
  const still = lessMotion();
  for (const f of folkOf(world)) {
    const sq = f.town.square;
    const [a, b] = [onPage(sq.x - 48, sq.y - 48), onPage(sq.x + sq.w + 48, sq.y + sq.h + 48)];
    if (b.x < view.x || a.x > view.x + view.w || b.y < view.y || a.y > view.y + view.h) continue;
    for (let k = 0; k < f.stops.length; k++) {
      const at = folkAt(f, k, still ? 0 : t);
      if (at === null) continue;
      const p = onPage(at.x, at.y);
      if (!inView(p) || behind(f.stands, at)) continue;
      const hat = Math.floor(hash(f.town.id, k, 6) * look.gnome.length);
      const s = at.step === null ? look.gnome[hat]?.[0] : look.waddle[hat]?.[0]?.[at.step];
      if (!s) continue;
      put(s.c, seen(p.x) - view.x - s.ax, seen(p.y) - view.y - s.ay, p.y, 1);
    }
    if (still) continue;
    for (const h of f.houses) {
      // The chimney's top, as the house's picture has it (`art/country/sprites.ts`): 46 pixels over its foot.
      const w = 40 + (h.look % 2) * 8;
      const cx = (h.look === 2 ? 6 : w - 12) + 3 - w / 2;
      const foot = onPage(h.x + h.w / 2, h.y + h.h);
      const top = { x: foot.x + cx, y: foot.y - 46 };
      if (!inView(top)) continue;
      const next = puffs.get(h) ?? t;
      if (t < next) continue;
      puffs.set(h, t + PUFF[0] + Math.random() * PUFF[1]);
      smoke(top.x, top.y, SMOKE, 2);
    }
  }
}
