import { POST } from "@sequoia-leaf/core";
import { booths, hawkers } from "@sequoia-leaf/core/places.ts";
/**
 * Each town's square as the page lays it out, from the town's own number, the same on every page: a market of
 * stalls (one or two loose clusters, a stall turned or set back) and carts, crates in clumps beside them, the
 * square's well, notice board and sheds, benches in an arc facing its redwood or its well, and a trough. What the
 * world file stands on the square (but the redwood) is laid out again here; `world.json` is not changed. Everything is
 * placed on art pixels, not on the tile grid, off the ways' lines, off the two paths across the middle that people
 * walk, and off what else stands there. Laid with the world's stands (`view/stands.ts`), into the kept tiles: a frame
 * pays nothing for them.
 */
import { along, edgeLength, STAND, type Stand, type StandKind, type Town, type World } from "@sequoia-leaf/world";
import { facadeBounds, REDWOOD, replacedStand, townGardens, townLots } from "@sequoia-leaf/world/city";

import { type Frontage, frontage, stopAt } from "./stops.ts";

function marketRoofs(town: Town) {
  const q = town.square;
  return townLots(town)
    .map(facadeBounds)
    .filter((b) => near(b, q, 1));
}

export function boxesAt(town: Town, roofs = marketRoofs(town)) {
  const q = town.square;
  const side = town.id % 2 === 0 ? 1 : -1;
  return POST.boxes.map((name, box) => {
    const i = (town.id + box) % POST.boxes.length;
    const x = q.x + q.w / 2 + side * (i === 0 ? -3.75 : i === 1 ? 3.25 : 6.5);
    let y = q.y + q.h - (i === 0 ? 0.875 : i === 1 ? 1.125 : 0.5) - (town.kind === "capital" ? 1 : 0);
    for (const roof of roofs) {
      if (near(roof, { x: x - 0.625, y: y - 2, w: 1.25, h: 2 }, 0.5)) y = roof.y - 0.5;
    }
    return { box, name, x, y };
  });
}

/** A place on the square, in tiles. */
export interface Spot {
  readonly x: number;
  readonly y: number;
}

/** How many of each a town's square has, by the town's kind: at least and at most. */
type Range = readonly [number, number];
const HOLDS: Record<string, { stall: Range; cart: Range; bench: Range; crates: Range; clusters: Range }> = {
  capital: { stall: [3, 3], cart: [1, 1], bench: [1, 2], crates: [1, 2], clusters: [2, 2] },
  harbour: { stall: [2, 4], cart: [0, 1], bench: [2, 3], crates: [3, 5], clusters: [1, 1] },
  crossing: { stall: [2, 3], cart: [2, 3], bench: [2, 3], crates: [1, 3], clusters: [1, 2] },
};
const HOLDS_ELSE = { stall: [1, 3], cart: [0, 2], bench: [2, 3], crates: [1, 3], clusters: [1, 1] } as const;
/** No stand within this many tiles of a way's line, nor of the paths across the middle. */
const CLEAR = 1.4;

const hash = (a: number, b: number, c: number): number => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35) ^ Math.imul(c, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};
/** A place snapped to the art's pixels. */
const px = (v: number): number => Math.round(v * 16) / 16;

/** A town's square as laid: what stands on it, what of the world file's it laid out again, and where the roads cross. */
export interface Square {
  readonly town: Town;
  readonly front: Frontage | undefined;
  readonly stands: readonly Stand[];
  readonly moved: readonly Stand[];
  /** Where the paths across it run, in tiles: the column and the row its ways cross it on, else its middle. */
  readonly cross: Spot;
}

/** A box of tiles. */
interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
/** The tiles a stand's picture covers: its foot and what rises north of it. */
const coverOf = (s: Stand): Box => ({ x: s.x, y: s.y - STAND[s.kind].reach, w: s.w, h: s.h + STAND[s.kind].reach });

/** Behind the scenery, with half a tile for the walker. Benches and troughs are low enough
 * to see over. Use the same heights as the layout and work out the bounds once per town. */
export function hidesFolk(stands: readonly Stand[]): (p: Spot) => boolean {
  const covers = stands.filter((s) => STAND[s.kind].reach > 0).map(coverOf);
  return (p) => {
    for (const b of covers) if (p.x > b.x - 0.5 && p.x < b.x + b.w + 0.5 && p.y > b.y && p.y < b.y + b.h) return true;
    return false;
  };
}

/** Whether two boxes come within `m` tiles of each other. */
const near = (a: Box, b: Box, m: number): boolean =>
  a.x - m < b.x + b.w && a.x + a.w + m > b.x && a.y - m < b.y + b.h && a.y + a.h + m > b.y;
const inside = (s: Stand, sq: Box): boolean =>
  s.x >= sq.x - 1 && s.x < sq.x + sq.w + 1 && s.y >= sq.y - 1 && s.y < sq.y + sq.h + 1;

/** Of `at` (places along one way, in tiles), the whole tile most lie on, its middle; `middle` where none crowd it. */
const crowded = (at: readonly number[], middle: number): number => {
  const count = new Map<number, number>();
  for (const v of at) count.set(Math.floor(v), (count.get(Math.floor(v)) ?? 0) + 1);
  const [best, n] = [...count].reduce((a, b) => (b[1] > a[1] ? b : a), [0, 0]);
  return n >= 3 ? best + 0.5 : middle;
};

/**
 * The same samples at whole tiles along each way, in order, just where a square can see
 * them. A point on a way is at least as far along from either end as its distance from
 * that end in either axis. Skip those lengths even on bends, rounding down to keep the rim.
 */
export function waysThrough(world: World): (box: Box) => Spot[] {
  const ways = world.edges.map((edge) => {
    const length = edgeLength(edge);
    return { edge, length, from: along(edge, 0), to: along(edge, length) };
  });
  return (b) => {
    const right = b.x + b.w;
    const bottom = b.y + b.h;
    const skip = (p: Spot) => Math.floor(Math.max(0, b.x - p.x, p.x - right, b.y - p.y, p.y - bottom));
    const lines: Spot[] = [];
    for (const { edge, from, to, length } of ways) {
      const end = length - skip(to);
      for (let s = skip(from); s <= end; s++) {
        const p = along(edge, s);
        if (p.x > b.x && p.x < right && p.y > b.y && p.y < bottom) lines.push(p);
      }
    }
    return lines;
  };
}

/** One town's square, laid from its number. */
function laid(town: Town, world: World, ways: (box: Box) => Spot[]): Square {
  const sq = town.square;
  const round: Box = { x: sq.x - 2, y: sq.y - 2, w: sq.w + 4, h: sq.h + 4 };
  const lines = ways(round);
  // The paths across the square run where its ways cross it: the column and the row most of them lie on.
  const on = lines.filter((p) => p.x >= sq.x && p.x < sq.x + sq.w && p.y >= sq.y && p.y < sq.y + sq.h);
  const [cx, cy] = [
    crowded(
      on.map((p) => p.x),
      sq.x + sq.w / 2,
    ),
    crowded(
      on.map((p) => p.y),
      sq.y + sq.h / 2,
    ),
  ];
  const redwood = world.stands.find((s) => s.kind === "redwood" && inside(s, sq));
  const moved = world.stands.filter((s) => s.kind !== "redwood" && inside(s, sq));
  if (redwood && town.kind === "capital" && sq.x + sq.w / 2 === REDWOOD.x && sq.y + sq.h / 2 === REDWOOD.y) {
    for (const s of world.stands) {
      if (
        ["house", "lamp", "crates", "board", "hall"].includes(s.kind) &&
        Math.abs(s.x - REDWOOD.x) < 21 &&
        Math.abs(s.y - REDWOOD.y) < 16 &&
        !moved.includes(s)
      )
        moved.push(s);
    }
    const stands: Stand[] = [];
    const putAt = (kind: StandKind, look: number, x: number, y: number) => {
      const { w, h } = STAND[kind];
      stands.push({ kind, look, x: REDWOOD.x + x - w / 2, y: REDWOOD.y + y - h, w, h });
    };
    // Two neighbouring canopies under the lime, and the bookseller across the green.
    putAt("board", 0, 3.875, -7.75);
    putAt("pavilion", 0, -11.25, -2.5);
    putAt("pavilion", 1, -6.25, -5.75);
    putAt("pavilion", 2, 7.625, -4.75);
    putAt("cart", 0, 11.875, -6.75);
    putAt("crates", 0, 12.25, -4.125);
    putAt("trough", 0, 11.375, 2.25);
    return { town, stands, moved, front: undefined, cross: { x: cx, y: cy } };
  }
  if (town.district) {
    for (const s of world.stands) if (replacedStand(town, s) && !moved.includes(s)) moved.push(s);
  }
  const stop = stopAt(town);
  const front = stop && frontage(town, stop, world, ways({ x: sq.x - 10, y: sq.y - 10, w: sq.w + 20, h: sq.h + 20 }));
  const there = world.stands.filter((s) => !moved.includes(s) && !front?.old.includes(s) && near(coverOf(s), round, 0));
  if (front) there.push(...front.built);
  const roofs = marketRoofs(town);
  const boxes = boxesAt(town, roofs).map((p) => ({ x: p.x - 0.625, y: p.y - 2, w: 1.25, h: 2 }));
  const taken: Stand[] = [];
  const counter = { n: 0 };
  const r = (): number => hash(town.id, counter.n++, 911);
  const many = ([lo, hi]: Range): number => lo + Math.floor(r() * (hi - lo + 1));
  const free = (s: Stand, gap: number): boolean => {
    const box = coverOf(s);
    if (
      box.x < sq.x + 0.5 ||
      box.x + box.w > sq.x + sq.w - 0.5 ||
      box.y < sq.y + 0.4 ||
      box.y + box.h > sq.y + sq.h - 0.4
    )
      return false;
    // The paths across the middle stay open.
    if (box.x - CLEAR < cx && box.x + box.w + CLEAR > cx) return false;
    if (box.y - CLEAR < cy && box.y + box.h + CLEAR > cy) return false;
    if (lines.some((p) => near({ x: p.x, y: p.y, w: 0, h: 0 }, box, CLEAR))) return false;
    if (boxes.some((b) => near(b, box, 0.25)) || roofs.some((b) => near(b, box, 0.25))) return false;
    if (there.some((o) => near(coverOf(o), box, 1))) return false;
    return !taken.some((o) => near(coverOf(o), box, gap));
  };
  /** A stand of `kind` somewhere `at` gives (a place in tiles, tried again on each call), kept if it fits. */
  const put = (kind: StandKind, look: number, at: () => Spot, gap = 0.35, tries = 150): Stand | null => {
    const { w, h } = STAND[kind];
    for (let k = 0; k < tries; k++) {
      const p = at();
      const s: Stand = { kind, x: px(p.x - w / 2), y: px(p.y - h), w, h, look };
      if (!free(s, gap)) continue;
      taken.push(s);
      return s;
    }
    return null;
  };
  /** A place about `c`, `r0` to `r1` tiles away, a little flattened, off by a few art pixels. */
  const about = (c: Spot, r0: number, r1: number) => (): Spot => {
    const a = r() * Math.PI * 2;
    const d = r0 + r() * (r1 - r0);
    return { x: c.x + Math.cos(a) * d + (r() - 0.5) * 0.5, y: c.y + Math.sin(a) * d * 0.7 + (r() - 0.5) * 0.5 };
  };
  /** Anywhere on one quarter of the square (`q`, 0 to 3), off the middle. */
  const inQuarter = (q: number) => (): Spot => ({
    x: q % 2 === 0 ? sq.x + 1.5 + r() * (sq.w / 2 - 3.5) : cx + 2 + r() * (sq.w / 2 - 3.5),
    y: q < 2 ? sq.y + 2.5 + r() * (sq.h / 2 - 3.5) : cy + 2.5 + r() * (sq.h / 2 - 3.5),
  });
  const anywhere = (): Spot => ({ x: sq.x + 1.5 + r() * (sq.w - 3), y: sq.y + 2.5 + r() * (sq.h - 3.5) });
  const holds = front
    ? ({ stall: [0, 0], cart: [1, 1], bench: [1, 1], crates: [0, 1], clusters: [1, 1] } as const)
    : (HOLDS[town.kind] ?? HOLDS_ELSE);
  // The well first (a square with none keeps none).
  const wells = moved.filter((s) => s.kind === "well");
  const well = wells.map((s) => put("well", s.look, anywhere, 1)).find((s) => s !== null) ?? null;
  // Benches in an arc in front of the redwood (or the well, or the middle), on both sides of the path south of it,
  // each turned to face it.
  const focus = redwood
    ? { x: redwood.x + redwood.w / 2, y: redwood.y + redwood.h }
    : well
      ? { x: well.x + well.w / 2, y: well.y + well.h }
      : { x: cx, y: cy };
  const benches = many(holds.bench);
  const radius = redwood ? 4.8 : 3;
  for (let i = 0; i < benches; i++) {
    // Alternately east and west of the path, further round each time.
    const k = Math.floor(i / 2);
    const side = (i + Math.floor(r() * 2)) % 2 === 0 ? 1 : -1;
    const a = Math.PI / 2 - side * (0.7 + k * 0.4 + r() * 0.12);
    const [ax, ay] = [Math.cos(a), Math.sin(a)];
    const look = ax > 0.55 ? 3 : ax < -0.55 ? 2 : 1;
    const onArc = (grow: number) => (): Spot => ({
      x: focus.x + ax * (radius + grow) + (r() - 0.5) * 0.3,
      y: focus.y + ay * (radius + grow) * 0.75 + (r() - 0.5) * 0.3,
    });
    for (const grow of [0, 0.6, 1.2, -0.5, 1.8, 2.6]) if (put("bench", look, onArc(grow), 0.2, 8)) break;
  }
  for (const s of moved.filter((m) => m.kind === "board")) put("board", s.look, anywhere, 0.8);
  // The market, in quarters of its own: one or two loose clusters of stalls, a stall or two turned, one set back.
  const first = Math.floor(r() * 4);
  // A second cluster on the same side as the first, above or below it: never facing it across the middle.
  const quarters = [first, first ^ 2];
  const clusters = Array.from({ length: many(holds.clusters) }, (_, i) => inQuarter(quarters[i] ?? first)());
  const stalls = many(holds.stall);
  const turned = new Set([Math.floor(r() * stalls), Math.floor(r() * stalls)]);
  const back = Math.floor(r() * stalls);
  const market: Stand[] = [];
  const sellers = [...hawkers];
  for (let i = 0; i < stalls; i++) {
    const c = clusters[i % clusters.length] ?? { x: cx, y: cy };
    const seller = sellers.splice(Math.floor(r() * sellers.length), 1)[0];
    const look = booths.findIndex((b) => b.angled === turned.has(i) && b.seller === seller);
    if (look < 0) break;
    // Where its cluster has no room, anywhere the square has.
    const s =
      put("stall", look, about(i === back ? { x: c.x, y: c.y - 0.6 } : c, 0.6, 3.2)) ?? put("stall", look, anywhere);
    if (s) market.push(s);
  }
  for (let i = many(holds.cart); i > 0; i--) {
    const c = clusters[Math.floor(r() * clusters.length)] ?? { x: cx, y: cy };
    const s = put("cart", Math.floor(r() * 2), about(c, 2.4, 4.6)) ?? put("cart", Math.floor(r() * 2), anywhere);
    if (s) market.push(s);
  }
  // The sheds where the square has room left.
  for (const s of moved.filter((m) => !front && m.kind === "shed")) {
    const shed = put("shed", s.look, anywhere, 1);
    if (shed) market.push(shed);
  }
  // Crates in clumps beside what they came off: stalls, carts, sheds; never along an edge.
  const crates = (front ? 0 : moved.filter((s) => s.kind === "crates").length) + many(holds.crates);
  for (let i = 0; i < crates && market.length > 0; i++)
    for (let tries = 0; tries < 4; tries++) {
      const host = market[Math.floor(r() * market.length)];
      if (!host) break;
      const side = r() < 0.5 ? -1 : 1;
      const beside = (): Spot => ({
        x: host.x + host.w / 2 + side * (host.w / 2 + 1 + r() * 0.8),
        y: host.y + host.h + (r() - 0.3) * 0.8,
      });
      if (put("crates", 0, beside, 0.1, 12)) break;
    }
  put("trough", 0, anywhere, 0.8);
  return { town, front, stands: taken, moved, cross: { x: cx, y: cy } };
}

const made = new WeakMap<World, readonly Square[]>();

/** Lay the towns a square at a time while the yard is already open. */
export function* laySquares(world: World): Generator<void, readonly Square[]> {
  const had = made.get(world);
  if (had) return had;
  const ways = waysThrough(world);
  const out: Square[] = [];
  for (const town of world.towns) {
    out.push(laid(town, world, ways));
    yield;
  }
  made.set(world, out);
  return out;
}

/** Every town's square, laid once a world. */
export function squaresOf(world: World): readonly Square[] {
  const had = made.get(world);
  if (had) return had;
  const steps = laySquares(world);
  for (;;) {
    const next = steps.next();
    if (next.done) return next.value;
  }
}

/** What stands in the towns as drawn: the world file's stands, those on a square laid out again with what the square holds. */
export function townStands(world: World): readonly Stand[] {
  const squares = squaresOf(world);
  const moved = new Set<Stand>();
  for (const sq of squares) {
    for (const stand of sq.moved) moved.add(stand);
    if (sq.front) for (const stand of sq.front.old) moved.add(stand);
  }
  const stands = world.stands.filter((s) => !moved.has(s));
  for (const sq of squares) {
    stands.push(...sq.stands, ...townGardens(sq.town));
    if (sq.front) stands.push(...sq.front.built);
  }
  return stands;
}
