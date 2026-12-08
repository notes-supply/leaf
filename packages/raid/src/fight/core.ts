import type { Catalog } from "../content/catalog.ts";
import type { UnitKind } from "../content/figures.ts";
import { carriedTraits, type ItemId, itemNumber } from "../content/items.ts";
import { FIGHT } from "../content/rooms.ts";
import { traitDraw } from "../content/traits.ts";
import { distance, line, mirror, neighboursFor, type Side } from "../hex.ts";
import { emit, FOREVER, HZ, later, secs } from "./clock.ts";
import { whenFalls, whenFell, whenHurt, whenStruck } from "./hooks.ts";
import type { DamageKind, DamageSource, Fight, HealSource, LeapWhy, Unit } from "./types.ts";

export { emit, flight, FOREVER, HZ, later, secs } from "./clock.ts";
export { enter, freeNear, getUp, lastFallen, type Start, summon } from "./enter.ts";

export const powered = (u: Unit, amount: number): number => (amount * u.power) / 100;
export const targetable = (f: Fight, u: Unit): boolean => u.alive && u.hiddenUntil <= f.tick;
export const reaches = (f: Fight, u: Unit, by: Unit | null): boolean =>
  by === null || by.id === u.id ? u.alive : targetable(f, u);
export const blocks = (f: Fight, target: Unit, by: Unit | null): boolean =>
  by !== null && by.side !== target.side && whenStruck(f, target, by);
const other = (side: Side): Side => (side === 0 ? 1 : 0);
export const order = (side: Side, cell: number): number => (side === 0 ? cell : mirror(cell));

export function unitAt(f: Fight, cell: number): Unit | undefined {
  const id = f.taken[cell];
  return id === undefined || id < 0 ? undefined : f.units[id];
}
export function foesOf(f: Fight, side: Side): Unit[] {
  const out: Unit[] = [];
  for (const o of f.units) if (o.side !== side && targetable(f, o)) out.push(o);
  return out;
}
export function alliesOf(f: Fight, side: Side): Unit[] {
  const out: Unit[] = [];
  for (const o of f.units) if (o.side === side && targetable(f, o)) out.push(o);
  return out;
}
export function drawOf(cat: Catalog, kind: UnitKind, items: readonly ItemId[]): number {
  let draw = 0;
  for (const t of carriedTraits(cat, kind, items)) draw += traitDraw(t);
  for (const item of items) draw += itemNumber(cat, item, "draw");
  return Math.min(FIGHT.drawMost, Math.max(FIGHT.drawLeast, draw));
}
export function nearestFoe(f: Fight, u: Unit): Unit | undefined {
  let best: Unit | undefined;
  let bestAway = 99;
  let bestOrder = 0;
  for (const o of f.units) {
    if (o.side === u.side || !targetable(f, o)) continue;
    const away = distance(u.cell, o.cell);
    const at = order(u.side, o.cell);
    if (away < bestAway || (away === bestAway && at < bestOrder)) {
      best = o;
      bestAway = away;
      bestOrder = at;
    }
  }
  return best;
}
export function farthestFoe(f: Fight, u: Unit): Unit | undefined {
  let best: Unit | undefined;
  let bestAway = -1;
  let bestOrder = 0;
  for (const o of f.units) {
    if (o.side === u.side || !targetable(f, o)) continue;
    const away = distance(u.cell, o.cell);
    const at = order(u.side, o.cell);
    if (away > bestAway || (away === bestAway && at < bestOrder)) {
      best = o;
      bestAway = away;
      bestOrder = at;
    }
  }
  return best;
}
export function foesByDistance(f: Fight, side: Side, cell: number): Unit[] {
  return foesOf(f, side).toSorted(
    (a, b) => distance(cell, a.cell) - distance(cell, b.cell) || order(side, a.cell) - order(side, b.cell),
  );
}
export function foesWithin(f: Fight, side: Side, cell: number, steps: number): Unit[] {
  const out: Unit[] = [];
  for (const o of f.units) {
    if (o.side !== side && targetable(f, o) && distance(cell, o.cell) <= steps) out.push(o);
  }
  return out;
}
export function foesOn(f: Fight, side: Side, cells: readonly number[]): Unit[] {
  const out: Unit[] = [];
  for (const cell of cells) {
    const o = unitAt(f, cell);
    if (o && o.side !== side && targetable(f, o)) out.push(o);
  }
  return out;
}
export function mostHurt(f: Fight, side: Side, hurtOnly: boolean): Unit[] {
  const out: Unit[] = [];
  for (const o of f.units) {
    if (o.side === side && targetable(f, o) && (!hurtOnly || o.hp < o.maxHp)) out.push(o);
  }
  return out.toSorted((a, b) => a.hp * b.maxHp - b.hp * a.maxHp || a.id - b.id);
}
export function freeBeside(f: Fight, side: Side, cell: number, awayFrom: number): number {
  let best = -1;
  let bestAway = -1;
  for (const c of neighboursFor(side, cell)) {
    if (f.taken[c] !== -1) continue;
    const away = distance(c, awayFrom);
    if (away > bestAway) {
      best = c;
      bestAway = away;
    }
  }
  return best;
}

function place(f: Fight, u: Unit, cell: number): void {
  if (f.taken[u.cell] === u.id) f.taken[u.cell] = -1;
  u.cell = cell;
  f.taken[cell] = u.id;
}
export function leap(f: Fight, u: Unit, to: number, why: LeapWhy): void {
  const from = u.cell;
  if (to === from || to < 0 || f.taken[to] !== -1) return;
  place(f, u, to);
  u.busyUntil = Math.max(u.busyUntil, f.tick + 2);
  emit(f, { t: "leap", id: u.id, from, to, why });
}
export function knockBack(f: Fight, target: Unit, by: Unit, hexes: number): number {
  if (!reaches(f, target, by) || target.rooted || target.steady || hexes <= 0) return 0;
  const from = by.cell;
  const reach = distance(from, target.cell);
  const path = line(from, target.cell, reach + hexes);
  let to = -1;
  let moved = 0;
  for (let i = reach; i < path.length; i++) {
    const cell = path[i];
    if (cell === undefined || f.taken[cell] !== -1) break;
    to = cell;
    moved++;
  }
  if (to < 0 || blocks(f, target, by)) return 0;
  leap(f, target, to, "knocked");
  return moved;
}

export function gainMana(u: Unit, amount: number): void {
  if (u.manaFull > 0 && u.alive) u.mana = Math.min(u.manaFull, u.mana + amount);
}
export function giveMana(f: Fight, to: Unit, n: number, by: Unit): number {
  if (to.id === by.id || to.manaFull <= 0 || !reaches(f, to, by) || n <= 0) return 0;
  to.gifts = to.gifts.filter((g) => f.tick - g.at < secs(FIGHT.giftOver));
  const given = to.gifts.reduce((sum, g) => sum + g.n, 0);
  const amount = Math.min(n, FIGHT.giftMost - given);
  if (amount <= 0) return 0;
  const had = to.mana;
  gainMana(to, amount);
  const got = to.mana - had;
  if (got > 0) to.gifts.push({ at: f.tick, n: got });
  return got;
}

export function crack(f: Fight, target: Unit, n: number, by: Unit | null): void {
  if (!targetable(f, target) || n <= 0) return;
  target.armour = Math.max(0, target.armour - n);
  target.ward = Math.max(0, target.ward - n);
  target.cracked += n;
  emit(f, {
    t: "status",
    id: target.id,
    status: "cracked",
    on: true,
    ticks: 0,
    amount: target.cracked,
    by: by?.id ?? -1,
  });
}

export function stun(f: Fight, target: Unit, seconds: number, by: Unit | null): void {
  if (!targetable(f, target)) return;
  let ticks = secs(seconds);
  if (target.steady) ticks = Math.round(ticks / 2);
  if (target.stunCut > 0) ticks = Math.round((ticks * (100 - target.stunCut)) / 100);
  const until = f.tick + ticks;
  if (ticks <= 0 || until <= target.stunUntil || blocks(f, target, by)) return;
  target.stunUntil = until;
  emit(f, { t: "status", id: target.id, status: "stun", on: true, ticks, amount: 0, by: by?.id ?? -1 });
}
export function slow(f: Fight, target: Unit, percent: number, seconds: number, by: Unit | null): void {
  if (!targetable(f, target) || percent <= 0 || blocks(f, target, by)) return;
  const ticks = secs(seconds);
  const running = target.slowUntil > f.tick;
  target.slowBy = running ? Math.max(target.slowBy, percent) : percent;
  target.slowUntil = Math.max(target.slowUntil, f.tick + ticks);
  emit(f, { t: "status", id: target.id, status: "slow", on: true, ticks, amount: target.slowBy, by: by?.id ?? -1 });
}
export function burn(f: Fight, target: Unit, percent: number, by: Unit | null): void {
  if (!reaches(f, target, by) || percent <= 0) return;
  const burnFor = f.burning.lasts;
  const running = target.burnUntil > f.tick;
  const hotter = !running || percent > target.burnBy;
  target.burnBy = running ? Math.max(target.burnBy, percent) : percent;
  target.burnUntil = f.tick + burnFor;
  target.burnDamp = f.burning.damp;
  if (by) target.burnFrom = by.id;
  if (hotter) {
    emit(f, {
      t: "status",
      id: target.id,
      status: "burn",
      on: true,
      ticks: burnFor,
      amount: target.burnBy,
      by: by?.id ?? -1,
    });
  }
}
export function taunt(f: Fight, target: Unit, seconds: number, by: Unit): void {
  if (!targetable(f, target) || blocks(f, target, by)) return;
  const ticks = secs(seconds);
  target.tauntUntil = f.tick + ticks;
  target.tauntBy = by.id;
  target.target = by.id;
  emit(f, { t: "status", id: target.id, status: "taunt", on: true, ticks, amount: 0, by: by.id });
}
export function haste(f: Fight, target: Unit, percent: number, seconds: number, by: Unit | null): void {
  if (!targetable(f, target) || percent <= 0) return;
  const ticks = secs(seconds);
  const running = target.hasteUntil > f.tick;
  target.hasteBy = running ? Math.max(target.hasteBy, percent) : percent;
  target.hasteUntil = Math.max(target.hasteUntil, f.tick + ticks);
  emit(f, { t: "status", id: target.id, status: "haste", on: true, ticks, amount: target.hasteBy, by: by?.id ?? -1 });
}
export function brace(f: Fight, target: Unit, percent: number, stub: number, seconds: number): void {
  if (!target.alive) return;
  const ticks = secs(seconds);
  const running = target.bracedUntil > f.tick;
  target.bracedBy = running ? Math.max(target.bracedBy, percent) : percent;
  target.stub = running ? Math.max(target.stub, stub) : stub;
  target.bracedUntil = Math.max(target.bracedUntil, f.tick + ticks);
  emit(f, { t: "status", id: target.id, status: "braced", on: true, ticks, amount: target.bracedBy, by: target.id });
}
export function hide(f: Fight, u: Unit, ticks: number, by: Unit = u): void {
  if (!u.alive || ticks <= 0) return;
  u.hiddenUntil = f.tick + ticks;
  u.tauntUntil = 0;
  emit(f, { t: "status", id: u.id, status: "hidden", on: true, ticks, amount: 0, by: by.id });
}

const waned = (f: Fight, amount: number): number =>
  f.tick >= secs(f.wilds.wanes) ? (amount * (100 - f.wilds.wane)) / 100 : amount;
export function risenAt(f: Pick<Fight, "wilds">, amount: number, at: number, source?: DamageSource): number {
  const from = secs(f.wilds.wanes);
  if (at < from || f.wilds.rises <= 0 || source === "dusk") return amount;
  const seconds = Math.floor((at - from) / HZ) + 1;
  return (amount * (100 + Math.min(f.wilds.risesMost, f.wilds.rises * seconds))) / 100;
}

export function heal(f: Fight, target: Unit, raw: number, source: HealSource, by: Unit | null): number {
  if (!reaches(f, target, by) || raw <= 0) return 0;
  const mended = by !== null && by.mending > 0 && (source === "ability" || source === "item");
  let amount = raw;
  if (mended) amount *= 1 + by.mending / 100;
  if (target.burnUntil > f.tick) amount *= 1 - target.burnDamp / 100;
  amount = waned(f, amount);
  const n = Math.min(Math.round(amount), target.maxHp - target.hp);
  if (mended) overflow(f, target, amount - Math.max(0, n), by);
  if (n <= 0) return 0;
  target.hp += n;
  target.healed += n;
  emit(f, { t: "heal", id: target.id, by: by?.id ?? -1, amount: n, source, hp: target.hp });
  return n;
}
function overflow(f: Fight, target: Unit, extra: number, by: Unit): void {
  const room = Math.floor((target.maxHp * by.overheal) / 100 - target.shield);
  if (Math.min(extra, room) >= 1) shieldOn(f, target, Math.round(Math.min(extra, room)), by.overhealFor, by);
}
export function shieldUp(f: Fight, target: Unit, raw: number, seconds: number, by: Unit | null): number {
  if (!reaches(f, target, by)) return 0;
  let amount = raw;
  if (by && by.mending > 0) amount *= 1 + by.mending / 100;
  return shieldOn(f, target, Math.round(waned(f, amount)), seconds, by);
}
function shieldOn(f: Fight, target: Unit, n: number, seconds: number, by: Unit | null): number {
  if (n <= 0) return 0;
  const ticks = secs(seconds);
  target.shields.push({ left: n, until: ticks <= 0 ? FOREVER : f.tick + ticks });
  target.shield += n;
  emit(f, { t: "shield", id: target.id, by: by?.id ?? -1, amount: n, shield: target.shield, ticks });
  return n;
}

function soak(u: Unit, n: number): number {
  let left = n;
  for (const g of u.shields.toSorted((a, b) => a.until - b.until)) {
    const took = Math.min(g.left, left);
    g.left -= took;
    left -= took;
  }
  u.shields = u.shields.filter((g) => g.left > 0);
  u.shield -= n - left;
  return n - left;
}
export function shieldsRunOut(f: Fight, u: Unit): boolean {
  const going = u.shields.filter((g) => g.until <= f.tick);
  if (going.length === 0) return false;
  u.shields = u.shields.filter((g) => g.until > f.tick);
  for (const g of going) u.shield -= g.left;
  return u.shield <= 0;
}

export function poolUp(f: Fight, group: readonly Unit[], left: number, back: number, wait: number): void {
  if (group.length === 0 || left <= 0) return;
  const at = f.pools.length;
  const ids = group.map((u) => u.id);
  const held = Math.round(waned(f, left));
  f.pools.push({ left: held, ids, back, wait: secs(wait) });
  for (const u of group) u.pool = at;
  emit(f, { t: "pool", group: at, ids: [...ids], left: held, on: true });
}
function drain(f: Fight, u: Unit, n: number): number {
  const pool = f.pools[u.pool];
  if (!pool || pool.left <= 0 || n <= 0) return 0;
  const took = Math.min(pool.left, n);
  pool.left -= took;
  const group = u.pool;
  emit(f, { t: "pool", group, ids: [...pool.ids], left: pool.left, on: pool.left > 0 });
  if (pool.left === 0 && pool.back > 0) {
    const back = pool.back;
    pool.back = 0;
    later(f, pool.wait, () => {
      const up = pool.ids.flatMap((id) => {
        const o = f.units[id];
        return o?.alive ? [o] : [];
      });
      pool.left = Math.round(waned(f, (up.reduce((sum, o) => sum + o.maxHp, 0) * back) / 100));
      if (pool.left > 0) emit(f, { t: "pool", group, ids: [...pool.ids], left: pool.left, on: true });
    });
  }
  return took;
}

const armourAgainst = (target: Unit, by: Unit | null, source: DamageSource): number =>
  by && by.pierce > 0 && source === "attack" ? target.armour * (1 - by.pierce / 100) : target.armour;

export function hurt(
  f: Fight,
  target: Unit,
  raw: number,
  kind: DamageKind,
  source: DamageSource,
  by: Unit | null,
  hard = false,
): number {
  if (!targetable(f, target) || raw <= 0) return 0;
  if (source === "ability" && blocks(f, target, by)) return 0;
  const direct = source === "attack" || source === "ability";
  const thrown = risenAt(f, raw, f.tick, source);
  let amount = thrown;
  if (kind === "physical") {
    amount = (amount * 100) / (100 + Math.max(0, armourAgainst(target, by, source)));
  } else if (kind === "magic") {
    amount = (amount * 100) / (100 + Math.max(0, target.ward));
  }
  if (direct && target.bracedUntil > f.tick) amount *= 1 - target.bracedBy / 100;
  const n = Math.max(1, Math.round(amount));
  let soaked = 0;
  const shielded = target.shield > 0;
  if (shielded) soaked = soak(target, n);
  soaked += drain(f, target, n - soaked);
  const had = Math.max(0, target.hp);
  target.hp -= n - soaked;
  target.taken += n;
  if (by) by.dealt += n;
  if (direct) gainMana(target, Math.min(FIGHT.manaHit, Math.ceil((n * 50) / target.maxHp)));
  emit(f, {
    t: "hit",
    id: target.id,
    by: by?.id ?? -1,
    amount: n,
    soaked,
    lost: Math.min(n - soaked, had),
    before: Math.max(n, Math.round(thrown)),
    kind,
    source,
    hard,
    hp: Math.max(0, target.hp),
    shield: target.shield,
  });
  if (shielded && target.shield === 0) {
    emit(f, { t: "status", id: target.id, status: "shield", on: false, ticks: 0, amount: 0, by: -1 });
  }
  if (direct && by && target.hp > 0) leaves(f, target, by);
  if (target.hp <= 0) fall(f, target, by);
  else whenHurt(f, target);
  return n;
}

function leaves(f: Fight, target: Unit, by: Unit): void {
  if (by.ember > 0) burn(f, target, by.ember, by);
  if (by.crack > 0 && target.cracked < by.crackMost)
    crack(f, target, Math.min(by.crack, by.crackMost - target.cracked), by);
}

function fall(f: Fight, u: Unit, by: Unit | null): void {
  const rise = whenFalls(f, u);
  if (rise?.up === "now") return;
  const back = rise?.back ?? 0;
  u.alive = false;
  u.downs++;
  u.hp = 0;
  u.shield = 0;
  u.shields = [];
  if (f.taken[u.cell] === u.id) f.taken[u.cell] = -1;
  if (back === 0) {
    f.standing[u.side]--;
    u.fellAt = f.tick;
    u.fallNo = ++f.falls;
  }
  emit(f, { t: "fall", id: u.id, by: by?.id ?? -1, cell: u.cell, ...(back > 0 && { back }) });
  whenFell(f, u);
}

export { other as otherSide };
