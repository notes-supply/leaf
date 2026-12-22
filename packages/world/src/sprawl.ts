import { PAVEMENT, SETTS } from "./roads.ts";
import { STAND, type Stand, type Town, type TownKind, type World } from "./world.ts";
export const SPRAWL: Readonly<Partial<Record<TownKind, number>>> = { capital: 84 };
export const FRONT_LOOKS = 12;
export const frontWidth = (look: number): number => [4, 6, 8][Math.floor(look / FRONT_LOOKS) % 3] ?? 4;
export const TREE_LOOKS = 8;
const FACADE = 4;
export interface Land {
  readonly ground: Uint8Array;
  readonly sites: Uint8Array;
  readonly side: number;
  readonly at: readonly [number, number];
}

const OPEN = new Set([0, 2, 12]);
const RING = new Set<Stand["kind"]>(["house", "shed", "crates"]);
export const ringOf = (t: Town, s: Stand): boolean => {
  const q = t.square;
  return (
    (SPRAWL[t.kind] ?? 0) > 0 &&
    RING.has(s.kind) &&
    s.x - 10 < q.x + q.w &&
    s.x + s.w + 10 > q.x &&
    s.y - 10 < q.y + q.h &&
    s.y + s.h + 10 > q.y
  );
};

export function* sprawl(town: Town, land: Land, standing: readonly Stand[], seed: number): Generator<void, Stand[]> {
  const reach = SPRAWL[town.kind] ?? 0;
  const q = town.square;
  const [cx, cy] = [q.x + q.w / 2, q.y + q.h / 2];
  const { ground, sites, side } = land;
  const [left, top] = land.at;
  const W = 2 * (reach + 20);
  const [x0, y0] = [Math.floor(cx) - W / 2, Math.floor(cy) - W / 2];
  let state = seed * 7919 + town.id * 104729 + 17;
  const roll = (): number => {
    state = (Math.imul(1664525, state) + 1013904223) | 0;
    return (state >>> 0) / 4294967296;
  };
  const at = (x: number, y: number): number =>
    x < left || y < top || x >= left + side || y >= top + side ? -1 : (y - top) * side + x - left;
  const near = (x: number, y: number): number =>
    x < x0 || y < y0 || x >= x0 + W || y >= y0 + W ? -1 : (y - y0) * W + x - x0;
  const taken = new Uint8Array(W * W);
  const mark = (r: { x: number; y: number; w: number; h: number }): void => {
    for (let y = r.y; y < r.y + r.h; y++)
      for (let x = Math.floor(r.x); x < r.x + r.w; x++) {
        const k = near(x, y);
        if (k >= 0) taken[k] = 1;
      }
  };
  for (const s of standing) mark(s);
  const street = (x: number, y: number): boolean => {
    const g = ground[at(x, y)];
    return g !== undefined && (g === SETTS || g === PAVEMENT || (g & 15) === 5);
  };
  const open = (x: number, y: number): boolean => {
    const i = at(x, y),
      k = near(x, y);
    const inSquare = x >= q.x && x < q.x + q.w && y >= q.y && y < q.y + q.h;
    return i >= 0 && k >= 0 && !sites[i] && !taken[k] && !inSquare && OPEN.has((ground[i] ?? 4) & 15);
  };
  const fits = (x: number, y: number, w: number, h: number, rise: number): boolean => {
    for (let j = y - 1; j <= y + h; j++) for (let i = x - 1; i <= x + w; i++) if (!open(i, j)) return false;
    for (let j = y - rise; j < y - 1; j++)
      for (let i = x; i < x + w; i++) if (at(i, j) < 0 || sites[at(i, j)]) return false;
    return true;
  };
  const terrace = (x: number, y: number, w: number, h: number): boolean => {
    for (let d = 2; d <= FACADE; d++)
      for (let i = x; i < x + w; i++) if (taken[near(i, y - d)] || taken[near(i, y + h - 1 + d)]) return false;
    return true;
  };
  const grown: Stand[] = [];
  const put = (s: Stand): void => {
    grown.push(s);
    mark(s);
  };
  const queue: number[] = [];
  const seen = new Uint8Array(W * W);
  const edge = (x: number, y: number): boolean =>
    (x === q.x || x === q.x + q.w - 1 || y === q.y || y === q.y + q.h - 1) &&
    x >= q.x &&
    x < q.x + q.w &&
    y >= q.y &&
    y < q.y + q.h;
  const reached = (x: number, y: number): void => {
    const k = near(x, y);
    if (k < 0 || seen[k] || !(street(x, y) || edge(x, y)) || Math.hypot(x - cx, y - cy) > reach) return;
    seen[k] = 1;
    queue.push(k);
  };
  for (let y = q.y - 2; y <= q.y + q.h + 1; y++) for (let x = q.x - 2; x <= q.x + q.w + 1; x++) reached(x, y);
  for (let n = 0; n < queue.length; n++) {
    const k = queue[n] ?? 0;
    const [x, y] = [x0 + (k % W), y0 + Math.floor(k / W)];
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const)
      reached(x + dx, y + dy);
  }
  yield;
  const rise = STAND.front.h + STAND.front.reach;
  const front = (x: number, y: number, look: number): boolean => {
    const w = frontWidth(look),
      h = w > 4 ? 4 + Math.floor(roll() * 2) : 3;
    const gap = 1 + Math.floor(roll() * 2);
    const across = roll() < 0.5 ? -1 : 1;
    const sides: readonly (readonly [number, number])[] = [
      [Math.round(x - w / 2), y - gap - h],
      [across > 0 ? x + gap + 1 : x - gap - w, y - h + 1],
      [across > 0 ? x - gap - w : x + gap + 1, y - h + 1],
      [Math.round(x - w / 2), y + gap + 1],
    ];
    const spot = sides.find(([u, v]) => fits(u, v, w, h, rise - h) && terrace(u, v, w, h));
    if (!spot) return false;
    const [u, v] = spot;
    put({ kind: "front", x: u, y: v, w, h, look });
    return true;
  };
  for (const [n, k] of queue.entries()) {
    if (n % 256 === 255) yield;
    const [x, y] = [x0 + (k % W), y0 + Math.floor(k / W)];
    const far = Math.hypot(x - cx, y - cy) / reach;
    const look = Math.floor(roll() * 3 * FRONT_LOOKS);
    if (roll() < 0.9 - far * far * 0.75 && !front(x, y, look)) front(x, y, look % FRONT_LOOKS);
  }
  yield;
  for (const k of queue) {
    const [x, y] = [x0 + (k % W), y0 + Math.floor(k / W)];
    if (roll() > 0.4 * (1 - Math.hypot(x - cx, y - cy) / reach)) continue;
    for (let t = 0; t < 1 + roll() * 3; t++) {
      const a = roll() * Math.PI * 2,
        d = 3 + roll() * 9;
      const [u, v] = [Math.round(x + Math.cos(a) * d), Math.round(y + Math.sin(a) * d * 0.7)];
      if (fits(u - 1, v, 3, 1, STAND.tree.reach))
        put({ kind: "tree", x: u - 1, y: v, w: 3, h: 1, look: Math.floor(roll() * TREE_LOOKS) });
    }
  }
  return grown;
}
export function* grownStands(
  world: World,
  landOf: (t: Town) => Land | null,
  seed = 3,
): Generator<void, readonly Stand[]> {
  const growing = world.towns.flatMap((t) => {
    const land = (SPRAWL[t.kind] ?? 0) > 0 ? landOf(t) : null;
    return land ? [{ t, land }] : [];
  });
  const stands = world.stands.filter((s) => !growing.some(({ t }) => ringOf(t, s)));
  for (const { t, land } of growing) stands.push(...(yield* sprawl(t, land, stands, seed)));
  return stands;
}
