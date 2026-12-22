import {
  BELT, BENCH, CRATE, GATHERER, LEAPFROG, MILL, NONE, PYLON, SORTER, SPLITTER, WHEEL,
  build, changed, emptyYard, held, holderOf, hopReach, isDir, isItem, isKind, item,
  place, put, remove, setHop, setOpen, setRecipe, setSide, setSort, sortWay, step, take, turn,
  type Dir, type Item, type Kind, type HopReach, type Yard,
} from "@sequoia-leaf/factory";
import { deckLand } from "@sequoia-leaf/factory/deck.ts";

export const W = 24, H = 14;
export const tile = (x: number, y: number) => y * W + x;
export const X = (i: number) => i % W;
export const Y = (i: number) => Math.floor(i / W);
export const edge = [4, 2, 1, 1, 0, 0, 0, 0, 0, 0, 0, 1, 2, 4];
export const aboard = (i: number) => Math.min(X(i), W - 1 - X(i)) >= (edge[Y(i)] ?? W);
export const room = (i: number) => Y(i) < 7 ? Math.floor(X(i) / 8) :
  X(i) < 5 ? 3 : X(i) < 10 ? 4 : X(i) < 14 ? 5 : X(i) < 19 ? 6 : 7;
export const rooms = ["Intake", "Foundry", "Power", "West gun", "West feed", "Magazine", "East feed", "East gun"];
export const tiles = Array.from({ length: W * H }, (_, i) => i).filter(aboard);
export const doors = [[7, 5], [15, 5], [4, 11], [9, 11], [13, 11], [18, 11]].map(([x, y]) => tile(x!, y!));
export const hatches = [2, 6, 11, 16, 21].map(x => tile(x, 6));
export const neighbors = Array.from({ length: W * H }, (_, i) =>
  [i - 1, i + 1, i - W, i + W].filter(j => aboard(j) && Math.abs(X(i) - X(j)) <= 1 &&
    (room(i) === room(j) || (Y(i) === Y(j) ? doors : hatches).includes(Math.min(i, j)))));
export const CATCH = tile(0, 4), PRESS = tile(12, 4), LOCKER = tile(9, 6), RACK = tile(12, 10);
export const EAST = tile(22, 9), WEST = tile(1, 9), CUT = tile(18, 9), COOLANT = tile(19, 3);
export const WHEELS = [tile(18, 3), tile(20, 3)];
export const SHELL = item("shell"), PATCH = item("ingot"), ORE = item("ore"), CLAY = item("clay"), SAND = item("sand");
const fragments = [SAND, CLAY, SAND, ORE, SAND, CLAY, SAND, SAND, CLAY, SAND];
export const capacity = 3;
export const costs = new Map([[BELT, 1], [LEAPFROG, 3], [SPLITTER, 2], [CRATE, 2], [PYLON, 2]]);
export const gunAt = (t: number) => t === EAST || t === WEST;
export const fixed = (t: number) => Y(t) < 7 || gunAt(t) || t === RACK || (X(t) === 12 && Y(t) <= 9);
export const stock = (y: Yard, t: number, what: Item) => y.kind[t] === CRATE ? held(y.holders, holderOf(y, t), what) : 0;
export const bearing = (n: number): Dir => isDir(n) ? n : 0;

type Part = { k: Kind; d: Dir; level: number; recipe?: Item; right?: boolean; reach?: HopReach };
export type Damage = { hole: boolean; part: Part | null };

function install(y: Yard, t: number, p: Part) {
  place(y, t, p.k, p.d, p.level);
  const x = X(t), z = Y(t);
  if (p.k === CRATE) setOpen(y, x, z, t !== RACK && t !== LOCKER && !gunAt(t));
  if (p.k === SORTER) {
    setSort(y, x, z, p.recipe ?? null);
    setSide(y, x, z, !!p.right);
  } else if (p.k === LEAPFROG) setHop(y, x, z, { reach: p.reach ?? 1 });
  else if (p.recipe !== undefined) setRecipe(y, x, z, p.recipe);
  y.powered = false;
  changed(y);
}

function factory() {
  const base = deckLand({ site: 0x7fff_fff1, name: "Tin Finch", width: W, height: H, distance: 0,
    source: "Drifting rock", gives: "sand", spots: [[0, 4]] });
  const land = { ...base, deposit: base.deposit.slice(), water: base.water.slice() };
  land.water[COOLANT] = 1;
  const y = emptyYard(land, 5, false);
  y.open = { ...y.open, depot: 2, crate: capacity };
  y.spare.fill(200);
  const lay = (t: number, k: Kind, d: Dir = 0, extra: Partial<Part> = {}) => install(y, t, { k, d, level: 1, ...extra });
  const belt = (x: number, z: number, d: Dir = 0) => lay(tile(x, z), BELT, d);
  lay(CATCH, GATHERER, 0, { level: 3 });
  belt(1, 4); belt(2, 4);
  lay(tile(3, 4), SORTER, 0, { recipe: ORE, right: true });
  belt(3, 5, 1); belt(3, 6); belt(4, 6);
  lay(tile(5, 6), MILL, 0, { recipe: PATCH });
  for (let x = 6; x <= 8; x++) belt(x, 6);
  lay(LOCKER, CRATE);
  belt(4, 4);
  lay(tile(5, 4), SORTER, 0, { recipe: CLAY });
  belt(5, 3, 3); belt(5, 2); belt(6, 2);
  lay(tile(7, 2), MILL, 0, { recipe: item("pot") });
  for (let x = 8; x < 12; x++) belt(x, 2);
  belt(12, 2, 1); belt(12, 3, 1);
  belt(6, 4); belt(7, 4);
  lay(tile(8, 4), MILL, 0, { recipe: item("glass") });
  lay(tile(9, 4), LEAPFROG);
  belt(11, 4);
  lay(PRESS, BENCH, 1, { recipe: SHELL });
  belt(12, 5, 1);
  lay(tile(12, 6), LEAPFROG, 1);
  belt(12, 8, 1);
  lay(tile(12, 9), SPLITTER, 1);
  lay(RACK, CRATE, 1);
  for (let x = 13; x <= 21; x++) belt(x, 9);
  for (const x of [2, 3, 10, 11]) belt(x, 9, 2);
  lay(EAST, CRATE);
  lay(WEST, CRATE, 2);
  for (const t of WHEELS) lay(t, WHEEL);
  for (const x of [5, 17]) lay(tile(x, 5), PYLON);
  return y;
}

export class Deck {
  readonly yard = factory();
  readonly damage = new Map<number, Damage>();
  readonly air = rooms.map(() => 100);
  private mask = new Uint8Array(W * H);
  private fragment = 0;
  caught = 0;
  metal = 0;

  get patches() { return stock(this.yard, LOCKER, PATCH); }
  ammo(t: number) { return stock(this.yard, t, SHELL); }
  live(t: number) { return (this.air[room(t)] ?? 0) > 0; }

  draw(t: number, n: Item, count: number) {
    const y = this.yard;
    const available = Math.min(stock(y, t, n), count);
    if (available) {
      take(y.holders, holderOf(y, t), n, available);
      changed(y);
    }
    return available;
  }

  load(t: number, count: number) {
    const y = this.yard;
    if (y.kind[t] !== CRATE || !this.live(t)) return 0;
    const moved = Math.min(capacity - this.ammo(t), count);
    if (moved) {
      put(y.holders, holderOf(y, t), SHELL, moved);
      changed(y);
    }
    return moved;
  }

  hit(t: number, hole = true) {
    const y = this.yard, k = y.kind[t] ?? NONE, n = y.set[t] ?? NONE;
    let part = this.damage.get(t)?.part ?? null;
    if (isKind(k)) {
      part = { k, d: bearing(y.dir[t]!), level: y.grade[t]!, right: sortWay(y, t) === 2, reach: hopReach(y, t) };
      if (isItem(n) && k !== CRATE) part.recipe = n;
      remove(y, X(t), Y(t));
    }
    this.damage.set(t, { hole, part });
  }

  mend(t: number) {
    const broken = this.damage.get(t);
    if (!broken || broken.hole) return;
    if (broken.part) install(this.yard, t, broken.part);
    this.damage.delete(t);
  }

  alter(t: number, tool: Kind | "turn" | "lift", dir: Dir): string | null {
    if (!aboard(t) || fixed(t)) return "Build along the gun decks.";
    if (!this.live(t) || this.damage.has(t)) return "Fix this section first.";
    const y = this.yard, k = y.kind[t] ?? NONE, x = X(t), z = Y(t);
    if (tool === "turn" || tool === "lift") {
      if (!isKind(k)) return "Pick a piece.";
      if (tool === "turn") return turn(y, x, z, bearing((y.dir[t]! + 1) % 4)) ? null : "That piece stays put.";
      if (!remove(y, x, z).ok) return "Cannot lift that.";
      this.metal += costs.get(k) ?? 0;
      return null;
    }
    const cost = k === tool ? 0 : (costs.get(tool) ?? Infinity);
    if (k !== NONE && k !== tool) return "Lift the old piece first.";
    if (this.metal < cost) return "Need more metal. Lift a spare piece.";
    const result = build(y, tool, x, z, dir, 0);
    if (!result.ok) return result.why;
    this.metal -= cost;
    return null;
  }

  tick() {
    const y = this.yard;
    const leaks = new Set<number>();
    for (const [t, fault] of this.damage) if (fault.hole) leaks.add(room(t));
    for (let r = 0; r < rooms.length; r++) {
      const was = this.air[r]!;
      const now = Math.max(0, Math.min(100, was + (leaks.has(r) ? -2 : 5)));
      if ((was === 0) !== (now === 0)) {
        y.powered = false;
        changed(y);
      }
      this.air[r] = now;
    }
    const offline = this.air.includes(0);
    if (offline) {
      this.mask.set(y.kind);
      for (const t of tiles) if (!this.live(t)) y.kind[t] = NONE;
    }
    const r = holderOf(y, CATCH), work = y.holders.work[r] ?? 0;
    step(y);
    if ((y.holders.work[r] ?? 0) < work) {
      this.caught++;
      this.fragment = (this.fragment + 1) % fragments.length;
      if (fragments[this.fragment] === ORE && this.patches >= capacity - 1) this.fragment++;
      y.land.deposit[CATCH] = fragments[this.fragment]!;
    }
    if (offline) y.kind.set(this.mask);
  }
}
