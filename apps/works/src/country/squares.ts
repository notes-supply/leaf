/**
 * What stands on each town's square besides what the world file holds: a market of stalls and carts in one quarter,
 * benches (round the capital's redwood), a trough, crates by the stalls. Placed by the page from the town's square,
 * kind and number, the same for everyone; on a grid with a tile clear round each, off the ways' lines, off what the
 * world already has there, and off the two paths across the middle that people walk. Laid with the world's own
 * stands (`view/stands.ts`), into the kept tiles: a frame pays nothing for them.
 */
import { along, edgeLength, STAND, type Stand, type StandKind, type Town, type World } from "@sequoia-leaf/world";

/** A place on the square, in tiles. */
export interface Spot {
  readonly x: number;
  readonly y: number;
}

/** What a town's square holds, by the town's kind: its market, its benches, its troughs and its crates. */
const HOLDS: Record<string, { stall: number; cart: number; bench: number; trough: number; crates: number }> = {
  capital: { stall: 6, cart: 2, bench: 4, trough: 1, crates: 2 },
  harbour: { stall: 3, cart: 1, bench: 2, trough: 1, crates: 3 },
  crossing: { stall: 2, cart: 3, bench: 2, trough: 1, crates: 1 },
};
const HOLDS_ELSE = { stall: 2, cart: 1, bench: 2, trough: 1, crates: 1 };
/** Tiles between one place on the grid and the next. */
const STEP = 3;
/** No stand within this many tiles of a way's line, nor of the paths across the middle. */
const CLEAR = 1.5;

const hash = (a: number, b: number, c: number): number => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35) ^ Math.imul(c, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

/** A town's square as laid: what was put on it, where people sit, and the open places they stand in. */
export interface Square {
  readonly town: Town;
  readonly stands: readonly Stand[];
  readonly seats: readonly Spot[];
  readonly open: readonly Spot[];
}

const made = new WeakMap<World, readonly Square[]>();

/** A box of tiles. */
interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
/** The tiles a stand's picture covers: its foot and what rises north of it. */
const coverOf = (s: Stand): Box => ({ x: s.x, y: s.y - STAND[s.kind].reach, w: s.w, h: s.h + STAND[s.kind].reach });
/** Whether two boxes come within `m` tiles of each other. */
const near = (a: Box, b: Box, m: number): boolean =>
  a.x - m < b.x + b.w && a.x + a.w + m > b.x && a.y - m < b.y + b.h && a.y + a.h + m > b.y;

/** Every town's square, laid once a world. */
export function squaresOf(world: World): readonly Square[] {
  const had = made.get(world);
  if (had) return had;
  const ways: Spot[] = world.edges.flatMap((e) =>
    Array.from({ length: Math.floor(edgeLength(e)) + 1 }, (_, s) => along(e, s)),
  );
  const out = world.towns.map((town): Square => {
    const sq = town.square;
    const [cx, cy] = [sq.x + sq.w / 2, sq.y + sq.h / 2];
    const round: Box = { x: sq.x - 2, y: sq.y - 2, w: sq.w + 4, h: sq.h + 4 };
    const lines = ways.filter((p) => near({ x: p.x, y: p.y, w: 0, h: 0 }, round, 0));
    const there = world.stands.filter((s) => near(coverOf(s), round, 0));
    const taken: Stand[] = [];
    const free = (kind: StandKind, x: number, y: number): boolean => {
      const { w, h } = STAND[kind];
      const box = coverOf({ kind, x, y, w, h, look: 0 });
      if (box.x < sq.x + 1 || box.x + box.w > sq.x + sq.w - 1 || box.y < sq.y + 1 || box.y + box.h > sq.y + sq.h - 1)
        return false;
      // The paths across the middle stay open.
      if (box.x - CLEAR < cx && box.x + box.w + CLEAR > cx) return false;
      if (box.y - CLEAR < cy && box.y + box.h + CLEAR > cy) return false;
      if (lines.some((p) => near({ x: p.x, y: p.y, w: 0, h: 0 }, box, CLEAR))) return false;
      return ![...there, ...taken].some((s) => near(coverOf(s), box, 1));
    };
    const slots: Spot[] = [];
    for (let y = sq.y + 3; y < sq.y + sq.h - 1; y += STEP)
      for (let x = sq.x + 1; x < sq.x + sq.w - 2; x += STEP) slots.push({ x, y });
    const holds = HOLDS[town.kind] ?? HOLDS_ELSE;
    // The market in one quarter of the square, the trough in the corner across from it.
    const q = Math.floor(hash(town.id, 1, 901) * 4);
    const market = { x: q % 2 === 0 ? sq.x + 2 : sq.x + sq.w - 4, y: q < 2 ? sq.y + 3 : sq.y + sq.h - 3 };
    const across = { x: sq.x + sq.w - (market.x - sq.x) - 2, y: sq.y + sq.h - (market.y - sq.y) + 1 };
    const redwood = there.find((s) => s.kind === "redwood");
    const hub = redwood ? { x: redwood.x + 1, y: redwood.y + redwood.h + 1 } : { x: cx - 1, y: cy + 1 };
    const put = (kind: StandKind, n: number, by: Spot): void => {
      const away = (s: Spot): number => Math.hypot(s.x - by.x, s.y - by.y) + hash(town.id, s.x * 31 + s.y, 903) * 0.5;
      let left = n;
      for (const s of slots.toSorted((a, b) => away(a) - away(b))) {
        if (left === 0) return;
        if (!free(kind, s.x, s.y)) continue;
        const { w, h } = STAND[kind];
        taken.push({ kind, x: s.x, y: s.y, w, h, look: Math.floor(hash(town.id, taken.length, 905) * 6) });
        left--;
      }
    };
    put("stall", holds.stall, market);
    put("cart", holds.cart, market);
    put("crates", holds.crates, market);
    put("bench", holds.bench, hub);
    put("trough", holds.trough, across);
    // Who sits sits on a bench, or on the stones round the redwood.
    const seats: Spot[] = taken.flatMap((s) =>
      s.kind === "bench"
        ? [
            { x: s.x + 0.6, y: s.y + 0.9 },
            { x: s.x + 1.4, y: s.y + 0.9 },
          ]
        : [],
    );
    if (redwood) for (const dx of [-0.5, 1, 5, 6.5]) seats.push({ x: redwood.x + dx, y: redwood.y + redwood.h + 0.3 });
    const open = slots.filter((s) => free("bench", s.x, s.y)).map((s) => ({ x: s.x + 1, y: s.y + 0.5 }));
    return { town, stands: taken, seats, open };
  });
  made.set(world, out);
  return out;
}

/** What the squares hold besides the world file's stands, to be laid with them. */
export const squareStands = (world: World): readonly Stand[] => squaresOf(world).flatMap((s) => s.stands);
