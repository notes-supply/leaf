/**
 * The towns lived in, close in: townsfolk in each town in view and smoke from every house's chimney. Townsfolk are the
 * town's own folk, its gnomes in their hats as the yard draws them (`art.m`), each where a function of the time puts it,
 * so every page sees the same and nothing is kept for them. Some walk, door to door and across the square past its
 * stalls; some stand about the square in twos and threes; some sit on its benches or round its redwood. More come out
 * the more homes are held in the town (`joined.heldIn`), and a few even in a town with none. None stops on a way's
 * line: they cross the ride's road, never stand on it; and none is drawn while behind what stands.
 */
import { lessMotion } from "@sequoia-leaf/kit/dom.ts";
import type { Stand, Town, World } from "@sequoia-leaf/world";

import { sails } from "../art/country/workplaces.ts";
import { flowerBox } from "../art/flowers.ts";
import { townFlight } from "../art/kite.ts";
import type { Machines } from "../art/machine-set.ts";
import { postArt } from "../art/post.ts";
import { cobbles, forecourt, shop } from "../art/shops.ts";
import { streetOf } from "../country-behind.ts";
import type { Put } from "../figure/you.ts";
import { smoke } from "../fx.ts";
import { place } from "../view/camera.ts";
import { shopsAt } from "./market.ts";
import { PASSENGERS } from "./passengers.ts";
import { boxesAt, FESTIVAL, type PostScene, streetAt } from "./post.ts";
import { hidesFolk, type Seat, type Spot, squaresOf, townStands, waysThrough } from "./squares.ts";

export type Glow = (x: number, y: number, radius: number, power: number) => void;

/** How many townsfolk a town has at most, by its kind, and how many with no home held there. */
const MOST: Record<string, number> = { capital: 42, harbour: 22, crossing: 22 };
const MOST_ELSE = 16;
const FEW: Record<string, number> = { capital: 10, harbour: 5, crossing: 5 };
const FEW_ELSE = 4;
/** More townsfolk for each home held in the town. */
const EACH_HOME = 3;
/** A walker's stops lie within this many tiles of their home's door. */
const ROAM = 7;
/** Tiles a second, walking. */
const PACE = 1.4;
/** Seconds a walker's leg: a walk to the next stop and a wait there; a group's, before it moves on; a sitter's. */
const LEG = { walk: 12, group: 40, sit: 60 } as const;
/** No stop within this many tiles of a way's line. */
const OFF_WAY = 1.5;
/** Seconds between a house's puffs, at least, and how much more at most. */
const PUFF = [0.3, 0.3] as const;
const SMOKE = "#9a82a8";

type Role =
  | { readonly is: "walk"; readonly stops: readonly Spot[] }
  | { readonly is: "group"; readonly group: number; readonly at: number; readonly of: number }
  | { readonly is: "sit"; readonly seat: Seat; readonly stop: Spot | undefined };
/** A town's townsfolk: its square's seats and open places, what hides them, and each one's part, in the order they come out. */
interface Folk {
  readonly town: Town;
  readonly centre: Spot;
  readonly boxes: ReturnType<typeof boxesAt>;
  readonly stalls: readonly Stand[];
  readonly houses: readonly Stand[];
  readonly work: Stand | undefined;
  readonly hidden: (p: Spot) => boolean;
  readonly open: readonly Spot[];
  /** Each group's own open places, none shared with another group's. */
  readonly spots: readonly (readonly Spot[])[];
  readonly roles: readonly Role[];
}

/** A world point (`x`, `y`, in tiles) on the page, in its pixels: the home site's corner is the page's (`place`). */
const onPage = (x: number, y: number): { x: number; y: number } => ({ x: (x - place.x) * 16, y: (y - place.y) * 16 });

type FolkFor = (town: Town, i: number) => Folk;
const made = new WeakMap<World, FolkFor>();
/** When each house next puffs, by its place in the world's stands. */
const puffs = new WeakMap<object, number>();

const hash = (a: number, b: number, c: number): number => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35) ^ Math.imul(c, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

/** The middle of a stand's foot's south edge, where a townsfolk stands before it (a door, the well's lip), in tiles. */
const before = (s: Stand): Spot => ({ x: s.x + s.w / 2, y: s.y + s.h + 0.6 });

/** Whether a point (`x`, `y`, in tiles) lies within `m` tiles of a town's square. */
const near = (t: Town, x: number, y: number, m: number): boolean =>
  x > t.square.x - m && x < t.square.x + t.square.w + m && y > t.square.y - m && y < t.square.y + t.square.h + m;

/** Lay out a town's walkers when its square first comes into view. */
function folkFor(world: World): FolkFor {
  const had = made.get(world);
  if (had) return had;
  const ways = waysThrough(world);
  const squares = squaresOf(world);
  const drawn = townStands(world);
  const byTown: Folk[] = [];
  const forTown: FolkFor = (town, i) => {
    const kept = byTown[i];
    if (kept) return kept;
    const sq = squares[i];
    // What stands in the town as drawn (its square laid out by the page): what a townsfolk can be behind.
    const stands = drawn.filter((s) => near(town, s.x, s.y, 40) && s.kind !== "lamp");
    const square = town.square;
    const lines = ways({ x: square.x - 48, y: square.y - 48, w: square.w + 96, h: square.h + 96 });
    const offWay = (p: Spot): boolean => lines.every((q) => Math.hypot(p.x - q.x, p.y - q.y) > OFF_WAY);
    const open = (sq?.open ?? []).filter(offWay);
    // Each sitter visits a stall of their own, clear of the groups and other
    // walkers' stops. In a tight square a sitter without a stall stays put.
    const hidden = hidesFolk(stands);
    const seats = sq?.seats ?? [];
    const doors = stands
      .filter((s) => s.kind !== "bench" && s.kind !== "crates")
      .map((s) => ({ kind: s.kind, p: before(s) }))
      .filter(({ p }) => offWay(p) && !hidden(p));
    const free = doors
      .filter(({ kind, p }) => kind === "stall" && open.every((q) => Math.hypot(p.x - q.x, p.y - q.y) > 1.3))
      .map(({ p }) => p);
    const visits: Spot[] = [];
    for (const seat of seats) {
      const away = (p: Spot) => Math.hypot(p.x - seat.x, p.y - seat.y);
      const nearest = free.filter((p) => !visits.includes(p)).toSorted((a, b) => away(a) - away(b))[0];
      if (!nearest) break;
      visits.push(nearest);
    }
    const all = [...doors.map(({ p }) => p).filter((p) => !visits.includes(p)), ...open];
    const houses = stands.filter((s) => s.kind === "house");
    const distance = (s: Stand) =>
      Math.hypot(s.x - town.square.x - town.square.w / 2, s.y - town.square.y - town.square.h / 2);
    houses.sort((a, b) => distance(a) - distance(b));
    const work = stands.find((s) => s.kind === "workplace");
    const most = work ? 5 : (MOST[town.kind] ?? MOST_ELSE);
    // In the order they come out: two walk, two stand in a group, one sits, and again; groups of three, or two.
    let grouped = 0;
    const roles = Array.from({ length: most }, (_, k): Role => {
      const part = k % 5;
      // One resting place each. Anyone without one joins the walkers.
      const index = Math.floor(k / 5);
      const seat = seats[index];
      if (part === 4 && seat) return { is: "sit", seat, stop: visits[index] };
      if (part === 2 || part === 3) {
        const n = grouped++;
        return { is: "group", group: Math.floor(n / 3), at: n % 3, of: 3 };
      }
      const home = houses[Math.floor(hash(town.id, k, 3) * houses.length)];
      const door = home ? before(home) : { x: town.square.x + town.square.w / 2, y: town.square.y + town.square.h / 2 };
      const away = (p: Spot): number => Math.hypot(p.x - door.x, p.y - door.y);
      const mine = all.filter((p) => away(p) <= ROAM);
      // Every other walker goes out across the square too.
      const stops = k % 2 === 0 ? [...mine, ...open] : mine;
      return {
        is: "walk",
        stops: stops.length > 1 ? stops : [door, ...all.toSorted((a, b) => away(a) - away(b)).slice(0, 2)],
      };
    });
    const groups = Math.max(1, Math.ceil(grouped / 3));
    const spots = Array.from({ length: groups }, (_, g) => {
      const own = open.filter((_spot, n) => n % groups === g);
      return own.length > 0 ? own : open;
    });
    const folk: Folk = {
      town,
      centre: world.nodes[town.node] ?? town.square,
      boxes: boxesAt(town),
      stalls: stands.filter((s) => s.kind === "stall"),
      houses,
      work,
      hidden,
      open,
      spots,
      roles,
    };
    byTown[i] = folk;
    return folk;
  };
  made.set(world, forTown);
  return forTown;
}

/** All the towns, in the world's order. */
export const folkOf = (world: World): readonly Folk[] => world.towns.map(folkFor(world));

/** A townsfolk now: where (tiles), whether walking and on which step, whether sat, and the way they face. */
interface Now {
  readonly x: number;
  readonly y: number;
  readonly step: number | null;
  readonly sat: boolean;
  readonly left: boolean;
}

/** The way between `a` and `b` over `walk` seconds of a leg `into` seconds in, then still at `b`. */
function goes(a: Spot, b: Spot, into: number, walk: number, seat?: Seat): Now {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  if (into >= walk) return { x: b.x, y: b.y, step: null, sat: !!seat, left: seat?.left ?? dx < 0 };
  const s = into / walk;
  return { x: a.x + dx * s, y: a.y + dy * s, step: Math.floor(into * 6) % 2, sat: false, left: dx < 0 };
}
/** How long a walk from `a` to `b` takes, never past most of a leg of `leg` seconds. */
const walkFor = (a: Spot, b: Spot, leg: number): number => Math.min(Math.hypot(b.x - a.x, b.y - a.y) / PACE, leg * 0.8);

/** Where the `k`th townsfolk of `f` is at `t` (seconds). */
export function folkAt(f: Folk, k: number, t: number): Now | null {
  const role = f.roles[k];
  if (!role) return null;
  const id = f.town.id * 131 + k;
  if (role.is === "walk") {
    const stops = role.stops;
    const first = stops[0];
    if (first === undefined) return null;
    const u = t + hash(f.town.id, k, 4) * LEG.walk;
    const leg = Math.floor(u / LEG.walk);
    const pick = (n: number): Spot => stops[Math.floor(hash(id, n, 5) * stops.length)] ?? first;
    const [a, b] = [pick(leg), pick(leg + 1)];
    return goes(a, b, u - leg * LEG.walk, walkFor(a, b, LEG.walk));
  }
  if (role.is === "sit") {
    // A short stroll across the square, then back to the same seat for a nap.
    const u = t + hash(f.town.id, k, 6) * LEG.sit;
    const into = u % LEG.sit;
    const { seat, stop } = role;
    if (!stop) return goes(seat, seat, 0, 0, seat);
    const walk = walkFor(seat, stop, LEG.walk);
    if (into < LEG.walk) return goes(seat, stop, into, walk);
    return goes(stop, seat, into - LEG.walk, walk, seat);
  }
  // A group stands at an open place of its own, each round its middle, and moves on together.
  const own = f.spots[role.group % f.spots.length] ?? f.open;
  const first = own[0];
  if (first === undefined) return null;
  const g = f.town.id * 97 + role.group;
  const u = t + hash(g, 0, 8) * LEG.group;
  const leg = Math.floor(u / LEG.group);
  const pick = (n: number): Spot => own[Math.floor(hash(g, n, 9) * own.length)] ?? first;
  const [a, b] = [pick(leg), pick(leg + 1)];
  const turn = (role.at / role.of) * Math.PI * 2 + hash(g, 1, 10) * Math.PI;
  const [ox, oy] = [Math.cos(turn) * 0.55, Math.sin(turn) * 0.35];
  const now = goes(
    { x: a.x + ox, y: a.y + oy },
    { x: b.x + ox, y: b.y + oy },
    u - leg * LEG.group,
    walkFor(a, b, LEG.group),
  );
  // Standing, each faces the middle of the group.
  return now.step === null ? { ...now, left: ox > 0 } : now;
}

/** Post boxes by the road, strings on stall awnings and a sideways procession. The first
 * arrivals stay around their boxes. Once the square has its parade they dance in a wave. */
function postLife(
  world: World,
  look: Machines,
  f: Folk,
  post: PostScene,
  t: number,
  draw: (c: HTMLCanvasElement, x: number, y: number, up: number, lamp?: number, litFromTop?: number) => void,
): void {
  const art = postArt();
  const street = post.marks > 0 ? streetOf(world, f.town) : [];
  const open = shopsAt(post.marks, street.length);
  for (let i = 0; i < open; i++) {
    const plot = street[i];
    if (!plot) continue;
    for (let k = 0; k < plot.path.length - 1; k++) {
      const tile = plot.path[k];
      if (tile) draw(cobbles(k % 4), tile.x + 0.5, tile.y + 1, 0);
    }
    const x = plot.x + plot.w / 2;
    const y = plot.y + plot.h / 2 + 29 / 16;
    draw(forecourt(plot.w, plot.h), x, y - 1, 13 - plot.h * 8);
    draw(shop(i), x, y, 4, 60);
    // A shopkeeper steps out from the door to tend the window boxes.
    const hat = (f.town.id + i) % look.gnome.length;
    const phase = (t + i * 2) % 10;
    const going = phase % 5 < 1.5;
    const left = (i % 2 === 1) !== phase >= 5;
    const keeper = going
      ? look.waddle[hat]?.[0]?.[Math.floor(t * 6) % 2]
      : (left ? look.gnomeLeft : look.gnome)[hat]?.[0];
    const walk = Math.min(1, (phase % 5) / 1.5);
    if (keeper) draw(keeper.c, x + (left ? 1 : -1) * (0.72 - 1.44 * walk), y + 0.36, 4);
    if (t > 0 && t >= (puffs.get(plot) ?? 0)) {
      puffs.set(plot, t + PUFF[0] + Math.random() * PUFF[1]);
      const chimney = onPage(x, y);
      smoke(chimney.x + (i % 2 ? -12 : 12), chimney.y - 61, SMOKE, 2);
    }
  }
  for (const p of f.boxes) {
    const box = art.boxes[p.box];
    if (box) draw(box, p.x, p.y, 0, 27);
  }
  const filled = post.filled ?? 0;
  for (const [i, s] of f.stalls.entries()) {
    if (post.marks < FESTIVAL[0].at) break;
    const x = s.x + s.w / 2;
    const y = s.y + s.h;
    if (filled) draw(flowerBox(filled, i, open), x, y + 0.25, 0);
    draw(art.lanterns, x, y, 14, 53);
    if (post.marks >= FESTIVAL[1].at) draw(art.flags, x, y, 32);
    if (i >= post.marks - 1) break;
  }
  // Once the market fills, each successive street lights up, from the square outward.
  for (let i = 0; i < f.houses.length; i++) {
    if (post.marks < streetAt(i)) break;
    const h = f.houses[i];
    if (h) draw(art.lanterns, h.x + h.w / 2, h.y + h.h, 17, 44);
  }
  const q = f.town.square;
  if (post.kite) {
    // Inside the single box, clear of the main road, the parade and the trap.
    const side = f.town.id % 2 ? 1 : -1;
    draw(
      townFlight(post.kite, t),
      q.x + q.w / 2 + side * 1.8,
      q.y + q.h - (f.town.kind === "capital" ? 1.75 : 0.75),
      0,
      40,
      24,
    );
  }
  const landed = post.landing;
  const age = landed && t > 0 ? t - landed.start : Infinity;
  const parade = post.marks >= FESTIVAL[2].at || (landed?.dance && age >= 1 && age < 13);
  const troupe = PASSENGERS.letters.length;
  const count = parade ? troupe : Math.min(post.received, troupe);
  // The passenger leaps down at its own box before joining the residents.
  if (landed && age >= 0 && age < 1) {
    const target = f.boxes[landed.box];
    const c = art.steps[1];
    if (target && c) {
      const x = f.centre.x + (target.x - f.centre.x) * age;
      const y = f.centre.y + (target.y + 0.25 - f.centre.y) * age;
      draw(c, x, y, Math.round(14 * (1 - age) + Math.sin(age * Math.PI) * 32));
    }
  }
  for (let k = 0; k < count; k++) {
    if (k === count - 1 && age >= 0 && age < 1) continue;
    const box = f.boxes[k % f.boxes.length];
    if (!box) continue;
    const wave = t * 4 - k * 0.7;
    const x = parade
      ? q.x + q.w / 2 + (k - (count - 1) / 2) * 1.25 + Math.sin(t * 1.6) * 1.6
      : box.x + Math.sin(t + k) * 0.8;
    const y = parade
      ? q.y + q.h - (f.town.kind === "capital" ? 3.8 : 2.4) + Math.sin(wave) * 0.2
      : box.y + 0.25 + Math.floor(k / 3) * 0.42;
    const step = art.steps[Math.sin(wave) > 0 ? 1 : 0];
    if (step) draw(step, x, y, parade ? Math.round(Math.max(0, Math.sin(wave)) * 5) : 0);
  }
}

/**
 * The towns in a view (`view`, the page's pixels) lived in: their townsfolk (the yard's gnomes, `look`), as many as
 * the homes held there bring out (`held`), drawn among what stands (`put`, the frame's corner at the view's; `seen`
 * puts a place on the screen's grid), their chimneys puffing, at `t` seconds.
 */
export function townLife(
  world: World,
  look: Machines,
  put: Put,
  view: { readonly x: number; readonly y: number; readonly w: number; readonly h: number },
  seen: (v: number) => number,
  t: number,
  held: (town: number) => number,
  posts: ReadonlyMap<number, PostScene>,
  light: Glow,
): void {
  const m = 64;
  const inView = (p: { x: number; y: number }): boolean =>
    p.x > view.x - m && p.x < view.x + view.w + m && p.y > view.y - m && p.y < view.y + view.h + m * 2;
  const still = lessMotion();
  for (const [i, town] of world.towns.entries()) {
    const sq = town.square;
    const [a, b] = [onPage(sq.x - 48, sq.y - 48), onPage(sq.x + sq.w + 48, sq.y + sq.h + 48)];
    if (b.x < view.x || a.x > view.x + view.w || b.y < view.y || a.y > view.y + view.h) continue;
    const f = folkFor(world)(town, i);
    if (f.work) {
      const w = f.work;
      const foot = onPage(w.x, w.y + w.h);
      const x = seen(foot.x) - view.x,
        y = seen(foot.y) - view.y;
      if (w.look === 2) {
        const wheel = sails(still ? 0 : t);
        put(wheel, x + 44 - wheel.width / 2, y - 65 - wheel.height / 2, foot.y + 0.2);
      }
      if (w.look === 5) light(x + 87, y - 20, 34, 0.76);
      if (!still && (w.look === 3 || w.look === 5) && t >= (puffs.get(w) ?? 0)) {
        puffs.set(w, t + PUFF[0] + Math.random() * PUFF[1]);
        smoke(foot.x + 90, foot.y - 101, SMOKE, 2);
      }
    }
    const post = posts.get(f.town.id);
    if (post)
      postLife(world, look, f, post, still ? 0 : t, (c, x, y, up, lamp, litFromTop) => {
        const p = onPage(x, y);
        if (!inView(p)) return;
        const px = seen(p.x) - view.x;
        const py = seen(p.y) - view.y - up;
        put(c, px - Math.floor(c.width / 2), py - c.height, p.y + 0.1);
        if (lamp) light(px, py - c.height + (litFromTop ?? Math.ceil(c.height / 2)), lamp, 0.94);
      });
    const out = Math.min(f.roles.length, (FEW[f.town.kind] ?? FEW_ELSE) + EACH_HOME * held(f.town.id));
    for (let k = 0; k < out; k++) {
      const at = folkAt(f, k, still ? 0 : t);
      if (at === null) continue;
      const p = onPage(at.x, at.y);
      if (!inView(p) || f.hidden(at)) continue;
      const hat = Math.floor(hash(f.town.id, k, 6) * look.gnome.length);
      const s =
        at.step !== null
          ? look.waddle[hat]?.[0]?.[at.step]
          : (at.left ? look.gnomeLeft : look.gnome)[hat]?.[at.sat ? 4 : 0];
      if (!s) continue;
      const x = seen(p.x) - view.x;
      const y = seen(p.y) - view.y;
      put(s.c, x - s.ax, y - s.ay, p.y);
      // The first mark lights the stalls. Some gnomes take a lantern with them and
      // put it down by their boots when they sit.
      if (post && post.marks >= FESTIVAL[0].at && f.roles[k]?.is === "sit") {
        const art = postArt();
        const lamp = at.sat ? art.lamp : art.carried;
        // The arm leans a pixel over each boot with the two walking frames.
        const lean = at.step === null ? 0 : at.step === 0 ? -1 : 1;
        const lx = x + (at.left ? -1 : 1) * (at.sat ? 7 : 6) + lean;
        const ly = y + (at.sat ? 3 : at.step === 1 ? 1 : 0);
        put(lamp, lx - Math.floor(lamp.width / 2), ly - lamp.height, p.y);
        light(lx, ly - lamp.height / 2, 31, 0.94);
      }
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
