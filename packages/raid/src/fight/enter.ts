import { abilityNumber, specOf, type Stars, starScale, type UnitKind } from "../content/figures.ts";
import type { ItemId } from "../content/items.ts";
import { FIGHT } from "../content/rooms.ts";
import { CELLS, distance, type Side, within } from "../hex.ts";
import { emit } from "./clock.ts";
import type { Fight, Form, RiseWhy, Unit } from "./types.ts";

export function freeNear(f: Fight, cell: number, steps = 3): number {
  if (f.taken[cell] === -1) return cell;
  for (const c of within(cell, steps)) if (f.taken[c] === -1) return c;
  return -1;
}

export interface Start {
  side: Side;
  kind: UnitKind;
  stars: Stars;
  cell: number;
  seat: number;
  summoned: boolean;
  owner: number;
  items: readonly ItemId[];
  grown: number;
  maxHp: number;
  attack: number;
  speed: number;
  power: number;
}
const PLAIN = {
  alive: true,
  shield: 0,
  draw: 0,
  crit: 0,
  slip: 0,
  cool: 0,
  busyUntil: 0,
  target: -1,
  incoming: 0,
  waitFrom: -1,
  attacks: 0,
  form: "plain",
  manaRate: 0,
  rises: false,
  fellAt: -1,
  fallNo: 0,
  downs: 0,
  stunUntil: 0,
  slowUntil: 0,
  slowBy: 0,
  burnUntil: 0,
  burnBy: 0,
  burnFrom: -1,
  burnDamp: 0,
  tauntUntil: 0,
  tauntBy: -1,
  hiddenUntil: 0,
  hasteUntil: 0,
  hasteBy: 0,
  bracedUntil: 0,
  bracedBy: 0,
  stub: 0,
  pool: -1,
  leaps: false,
  ember: 0,
  quicken: 0,
  quickMost: 0,
  quick: 0,
  focusBy: 0,
  focusMost: 0,
  focusOn: -1,
  focus: 0,
  manaMore: 0,
  mending: 0,
  overheal: 0,
  overhealFor: 0,
  sneakHits: 0,
  sneakBy: 0,
  digs: false,
  digHeal: 0,
  digLess: 0,
  digFor: 0,
  regrow: 0,
  crack: 0,
  crackMost: 0,
  called: false,
  cracked: 0,
  calledLast: -1,
  deals: "plain",
  turn: 0,
  walledUntil: 0,
  walledBy: -1,
  wallLife: 0,
  wallBy: -1,
  wallAt: -1,
  sunderedUntil: 0,
  sundered: 0,
  pierce: 0,
  twice: 0,
  prickle: 0,
  clip: 0,
  leech: 0,
  powerGrow: 0,
  castShield: 0,
  castShieldFor: 0,
  serveEvery: 0,
  serveHeal: 0,
  noHard: false,
  stunCut: 0,
  logUnder: 0,
  logShield: 0,
  logFor: 0,
  dealt: 0,
  taken: 0,
  healed: 0,
  casts: 0,
  castAt: -1,
} as const satisfies Partial<Unit>;

export function enter(f: Fight, s: Start): Unit {
  const spec = specOf(f.cat, s.kind);
  const maxHp = Math.max(1, Math.round(s.maxHp));
  const attack = Math.max(0, Math.round(s.attack));
  const u: Unit = {
    ...PLAIN,
    gifts: [],
    shields: [],
    id: f.units.length,
    side: s.side,
    kind: s.kind,
    stars: s.stars,
    name: spec.name,
    summoned: s.summoned,
    owner: s.owner,
    items: s.items,
    seat: s.seat,
    cell: s.cell,
    grown: s.grown,
    maxHp,
    hp: maxHp,
    attack,
    attack0: attack,
    speed: s.speed,
    range: spec.range,
    armour: spec.armour,
    ward: spec.ward,
    power: s.power,
    mana: spec.mana[0],
    manaFull: spec.mana[1],
    rooted: spec.rooted === true,
    steady: spec.steady === true,
    thorns: (abilityNumber(f.cat, s.kind, "thorns", s.stars) * s.power) / 100,
  };
  f.units.push(u);
  f.taken[s.cell] = u.id;
  f.standing[s.side]++;
  return u;
}
export function summon(
  f: Fight,
  kind: UnitKind,
  stars: Stars,
  side: Side,
  cell: number,
  by: Unit | null,
  numbers: { hp?: number; attack?: number } = {},
): Unit | undefined {
  if (cell < 0 || f.taken[cell] !== -1) return undefined;
  const spec = specOf(f.cat, kind);
  const might = f.might[side] / 100;
  const u = enter(f, {
    side,
    kind,
    stars,
    cell,
    seat: -1,
    summoned: true,
    owner: by?.id ?? -1,
    items: [],
    grown: starScale(stars) * might,
    maxHp: numbers.hp ?? spec.hp * starScale(stars) * might,
    attack: numbers.attack ?? spec.attack * starScale(stars) * might,
    speed: spec.speed,
    power: 100 * might,
  });
  u.busyUntil = f.tick + FIGHT.cast;
  if (by) {
    u.crack = by.crack;
    u.crackMost = by.crackMost;
  }
  emit(f, { t: "summon", id: u.id, by: by?.id ?? -1, kind, cell, side });
  return u;
}

export function standOn(f: Fight, u: Unit): number {
  if (f.taken[u.cell] === -1) return u.cell;
  for (let d = 1; d < CELLS; d++) {
    let found = false;
    for (let cell = 0; cell < CELLS; cell++) {
      if (distance(u.cell, cell) !== d) continue;
      found = true;
      if (f.taken[cell] === -1) return cell;
    }
    if (!found) break;
  }
  return -1;
}

export function lastFallen(f: Fight, side: Side, window: number): Unit | undefined {
  const last = f.units
    .filter((o) => o.side === side && !o.summoned && o.fellAt >= 0)
    .toSorted((a, b) => b.fallNo - a.fallNo)[0];
  return last && f.tick - last.fellAt <= window && standOn(f, last) >= 0 ? last : undefined;
}

export function getUp(f: Fight, u: Unit, hp: number, why: RiseWhy, form: Form = u.form): boolean {
  const cell = u.alive ? u.cell : standOn(f, u);
  if (cell < 0) return false;
  if (!u.alive) {
    if (u.fellAt >= 0) f.standing[u.side]++;
    u.alive = true;
    u.cell = cell;
    f.taken[cell] = u.id;
    u.busyUntil = f.tick + FIGHT.cast;
    u.target = -1;
  }
  u.fellAt = -1;
  u.fallNo = 0;
  u.hp = Math.max(1, Math.min(u.maxHp, Math.round(hp)));
  u.burnUntil = 0;
  u.stunUntil = 0;
  u.slowUntil = 0;
  u.tauntUntil = 0;
  u.form = form;
  emit(f, { t: "rise", id: u.id, hp: u.hp, why, form, cell });
  return true;
}
