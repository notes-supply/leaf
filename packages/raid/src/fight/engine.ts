import { chance, mix } from "@sequoia-leaf/core";

import { catalogOf } from "../content/catalog.ts";
import { specOf, starScale } from "../content/figures.ts";
import { FIGHT, levelBoost } from "../content/rooms.ts";
import { bind } from "../content/rules.ts";
import { distance, seatCell, type Side, stepToward } from "../hex.ts";
import { type Party, type Placed, traitSteps } from "../party.ts";
import { cast } from "./abilities.ts";
import { dealCard, wallEnds } from "./casts/up-the-tree.ts";
import {
  drawOf,
  emit,
  enter,
  flight,
  foesWithin,
  freeNear,
  gainMana,
  heal,
  hurt,
  HZ,
  otherSide,
  shieldsRunOut,
  targetable,
} from "./core.ts";
import { burnOf, HOOKS } from "./effects.ts";
import { type Tables, unarmed, whenAttacks, whenCasts, whenSecond } from "./hooks.ts";
import { drawnFoe, fly, foesByDraw, onTarget } from "./mind.ts";
import { slowNow } from "./moves.ts";
import { attackReach, boardFor, ruleSeated, wildsOf } from "./rules.ts";
import { growing, seatedAll, type Stats, switchOn } from "./seating.ts";
import type {
  DamageKind,
  Fight,
  FightEvent,
  FightResult,
  FightSetup,
  FightSummary,
  Pending,
  StatusId,
  Unit,
} from "./types.ts";

function seat(f: Fight, side: Side, p: Placed, party: Party, grows: (p: Placed) => Stats): Unit {
  const spec = specOf(f.cat, p.kind);
  const might = party.might / 100;
  const { health, attack, speed, power, armour, ward } = grows(p);
  const star = starScale(p.stars) * (1 + levelBoost(p.level ?? 0) / 100);
  const u = enter(f, {
    side,
    kind: p.kind,
    stars: p.stars,
    cell: freeNear(f, seatCell(side, p.seat), 8),
    seat: p.seat,
    summoned: false,
    owner: -1,
    items: p.items.slice(),
    grown: star * might,
    maxHp: spec.hp * star * might * (1 + health / 100),
    attack: spec.attack * star * might * (1 + attack / 100),
    speed: spec.speed * (1 + speed / 100),
    power: (100 + power) * might,
  });
  u.armour += armour;
  u.ward += ward;
  u.draw = drawOf(f.cat, p.kind, p.items);
  return u;
}

export function openFight(setup: FightSetup, cat = catalogOf(setup), hooks: Tables = HOOKS): Fight {
  const [ours, theirs] = setup.sides;
  const seed = setup.seed >>> 0;
  const taken = boardFor(setup);
  const opening: FightEvent[] = [];
  const f: Fight = {
    seed,
    cat,
    rng: mix(seed, 0x51ed),
    tick: 0,
    units: [],
    taken,
    zones: taken.map(() => null),
    pools: [],
    standing: [0, 0],
    over: false,
    result: null,
    opening,
    traits: [traitSteps(cat, ours), traitSteps(cat, theirs)],
    dusk: 0,
    falls: 0,
    wilds: bind(wildsOf(setup), cat.fight),
    out: opening,
    pending: [],
    boons: [ours.boons, theirs.boons],
    might: [ours.might, theirs.might],
    wind: [false, false],
    burning: burnOf(cat),
    hooks: unarmed(hooks),
  };
  const first: Side = (seed & 1) === 0 ? 0 : 1;
  const order: readonly Side[] = [first, otherSide(first)];
  const lists = [ours, theirs].map((party) => party.figures.toSorted((a, b) => a.seat - b.seat));
  const longest = Math.max(ours.figures.length, theirs.figures.length);
  const grows = [growing(f, 0, ours), growing(f, 1, theirs)] as const;
  for (let i = 0; i < longest; i++) {
    for (const side of order) {
      const p = lists[side]?.[i];
      if (p) seat(f, side, p, setup.sides[side], grows[side]);
    }
  }
  for (const side of order) switchOn(f, side, setup.sides[side]);
  ruleSeated(f, setup);
  seatedAll(f, order);
  for (const u of f.units) {
    u.attack0 = u.attack;
    u.busyUntil = 0;
  }
  judge(f);
  f.out = [];
  return f;
}

export function speedNow(f: Fight, u: Unit): number {
  const more = u.quick * u.quicken + (u.hasteUntil > f.tick ? u.hasteBy : 0);
  return u.speed * (1 + more / 100) * (1 - slowNow(f, u) / 100);
}

interface Blow {
  readonly attack: number;
  readonly crit: number;
  readonly kind: DamageKind;
}
const blowOf = (u: Unit): Blow => ({ attack: u.attack, crit: u.crit, kind: "physical" });

function land(f: Fight, u: Unit, t: Unit, upClose: boolean, blow: Blow): number {
  if (!targetable(f, t)) return 0;
  if (t.slip > 0 && chance(f) * 100 < t.slip) {
    emit(f, { t: "slip", id: t.id, by: u.id });
    return 0;
  }
  let amount = blow.attack;
  let hard = false;
  if (u.sneakHits > 0) {
    u.sneakHits--;
    if (!t.noHard) {
      hard = true;
      amount *= 1 + u.sneakBy / 100;
    }
  } else if (blow.crit > 0 && !t.noHard && chance(f) * 100 < blow.crit) {
    hard = true;
    amount *= 1 + FIGHT.hard / 100;
  }
  if (u.focusBy > 0) {
    if (u.focusOn !== t.id) {
      u.focusOn = t.id;
      u.focus = 0;
    } else if (u.focus < u.focusMost) u.focus++;
    amount *= 1 + (u.focus * u.focusBy) / 100;
  }
  const dealt = hurt(f, t, amount, blow.kind, "attack", u, hard);
  if (dealt <= 0) return 0;
  if (u.leech > 0) heal(f, u, (dealt * u.leech) / 100, "leech", null);
  if (u.clip > 0) {
    const beside = foesWithin(f, u.side, t.cell, 1).find((o) => o.id !== t.id);
    if (beside) hurt(f, beside, (amount * u.clip) / 100, "physical", "item", u);
  }
  if (upClose && u.alive) {
    const back = t.thorns + (t.bracedUntil > f.tick ? t.stub : 0);
    if (back > 0) hurt(f, u, back, "physical", "thorns", t);
    if (t.prickle > 0 && u.alive) hurt(f, u, (t.maxHp * t.prickle) / 100, "magic", "thorns", t);
  }
  return dealt;
}

function strike(f: Fight, u: Unit, t: Unit): void {
  u.cool += HZ / speedNow(f, u);
  u.target = t.id;
  u.attacks++;
  gainMana(u, FIGHT.manaAttack + u.manaMore);
  const hits = 1 + whenAttacks(f, u);
  const blow = blowOf(u);
  const card = (o: Unit, attack: number, kind: DamageKind): number => land(f, u, o, false, { ...blow, attack, kind });
  if (u.deals === "aces" && dealCard(f, u, blow.attack, hits, card)) {
    if (u.quicken > 0 && u.quick < u.quickMost) u.quick++;
    return;
  }
  if (distance(u.cell, t.cell) <= 1) {
    emit(f, { t: "swing", id: u.id, target: t.id });
    for (let n = 0; n < hits; n++) land(f, u, t, true, blowOf(u));
  } else {
    const ticks = flight(u.cell, t.cell);
    for (let n = 0; n < hits; n++) {
      const wait = ticks + n * 2;
      emit(f, { t: "shot", id: u.id, target: t.id, from: u.cell, to: t.cell, ticks: wait, what: "attack" });
      fly(f, t, blow.attack, "physical", wait, () => land(f, u, t, false, blow));
    }
  }
  if (u.quicken > 0 && u.quick < u.quickMost) u.quick++;
}

function choose(f: Fight, u: Unit): Unit | undefined {
  if (u.tauntUntil > f.tick) {
    const by = f.units[u.tauntBy];
    if (by && targetable(f, by)) return by;
  }
  return onTarget(f, u) ?? drawnFoe(f, u);
}

function walk(f: Fight, u: Unit, t: Unit): Unit | undefined {
  if (u.rooted) return undefined;
  const range = attackReach(f, u);
  const foes = foesByDraw(f, u);
  const cells = foes.map((o) => o.cell);
  const way = (o: Unit, reach = range): number => stepToward(u.side, f.taken, u.cell, o.cell, reach, cells);
  let step = -1;
  for (const o of [t, foes.find((h) => h.id === u.target), ...foes]) {
    if (o === undefined) continue;
    if (distance(u.cell, o.cell) <= range) return o;
    step = way(o);
    if (step < 0) continue;
    if (o !== t) u.target = o.id;
    break;
  }
  for (let reach = range + 1; step < 0 && reach < distance(u.cell, t.cell); reach++) step = way(t, reach);
  if (step < 0) {
    u.busyUntil = f.tick + 3;
    return undefined;
  }
  const from = u.cell;
  const ticks = Math.round((FIGHT.walk * 100) / (100 - Math.min(80, slowNow(f, u))));
  f.taken[from] = -1;
  f.taken[step] = u.id;
  u.cell = step;
  u.busyUntil = f.tick + ticks;
  emit(f, { t: "move", id: u.id, from, to: step, ticks });
  return undefined;
}

function off(f: Fight, u: Unit, status: StatusId): void {
  emit(f, { t: "status", id: u.id, status, on: false, ticks: 0, amount: 0, by: -1 });
}
function expire(f: Fight, u: Unit): void {
  const now = f.tick;
  if (u.stunUntil === now) off(f, u, "stun");
  if (u.slowUntil === now) off(f, u, "slow");
  if (u.burnUntil === now) off(f, u, "burn");
  if (u.tauntUntil === now) off(f, u, "taunt");
  if (u.hasteUntil === now) off(f, u, "haste");
  if (u.bracedUntil === now) off(f, u, "braced");
  if (shieldsRunOut(f, u)) off(f, u, "shield");
  if (u.hiddenUntil === now) off(f, u, "hidden");
  if (wallEnds(f, u)) off(f, u, "firewall");
}
function restore(f: Fight, u: Unit): void {
  if (u.sunderedUntil !== f.tick) return;
  u.armour += u.sundered;
  u.sundered = 0;
  off(f, u, "sundered");
}

function act(f: Fight, u: Unit): void {
  const now = f.tick;
  if (!targetable(f, u) || u.stunUntil > now) return;
  if (u.cool > 0) u.cool -= 1;
  if (u.busyUntil > now) return;
  if (u.manaFull > 0 && u.mana >= u.manaFull && cast(f, u)) {
    u.mana = 0;
    u.casts++;
    u.castAt = now;
    u.busyUntil = Math.max(u.busyUntil, now + FIGHT.cast);
    whenCasts(f, u);
    return;
  }
  const t = choose(f, u);
  if (!t) return;
  const at = distance(u.cell, t.cell) <= attackReach(f, u) ? t : walk(f, u, t);
  if (at && u.cool <= 0 && u.attack > 0) strike(f, u, at);
}

function everySecond(f: Fight): void {
  const second = f.tick / HZ;
  const { wanes, wane, rises, risesMost } = f.wilds;
  if (second === wanes && (wane > 0 || rises > 0)) emit(f, { t: "wane", by: wane, rises, most: risesMost });
  for (const u of f.units) {
    if (!u.alive) continue;
    if (u.burnUntil >= f.tick && u.burnBy > 0) {
      hurt(f, u, (u.maxHp * u.burnBy) / 100, "true", "burn", f.units[u.burnFrom] ?? null);
      if (!u.alive) continue;
    }
    if (u.regrow > 0) heal(f, u, (u.maxHp * u.regrow) / 100, "regrow", null);
    if (u.manaRate > 0) gainMana(u, u.manaRate);
    whenSecond(f, u);
  }
  if (second > f.wilds.dusk) {
    f.dusk = second - f.wilds.dusk;
    emit(f, { t: "dusk", n: f.dusk });
    for (const u of f.units) {
      if (u.alive) hurt(f, u, (u.maxHp * FIGHT.duskGrows * f.dusk) / 100, "true", "dusk", null);
    }
  }
}

function judge(f: Fight): void {
  if (f.over) return;
  const [ours, theirs] = f.standing;
  let result: FightResult | null = null;
  if (ours <= 0 && theirs <= 0) result = "draw";
  else if (theirs <= 0) result = "win";
  else if (ours <= 0) result = "loss";
  else if (f.tick >= FIGHT.cap * HZ) result = "draw";
  if (result === null) return;
  f.over = true;
  f.result = result;
  emit(f, { t: "end", result, tick: f.tick, standing: [Math.max(0, ours), Math.max(0, theirs)] });
}

function advance(f: Fight): void {
  f.tick++;
  for (const u of f.units) restore(f, u);
  if (f.pending.length > 0) {
    const due: Pending[] = [];
    const rest: Pending[] = [];
    for (const p of f.pending) (p.at <= f.tick ? due : rest).push(p);
    f.pending = rest;
    for (const p of due) p.land();
  }
  if (f.tick % HZ === 0) everySecond(f);
  for (const u of f.units) {
    if (!u.alive) continue;
    expire(f, u);
    act(f, u);
  }
  judge(f);
}

export function stepFight(f: Fight): FightEvent[] {
  if (f.over) return [];
  const out: FightEvent[] = [];
  f.out = out;
  advance(f);
  return out;
}

export function summarise(f: Fight): FightSummary {
  return {
    result: f.result ?? "draw",
    ticks: f.tick,
    seconds: f.tick / HZ,
    standing: [Math.max(0, f.standing[0]), Math.max(0, f.standing[1])],
    dusk: f.dusk > 0,
    units: f.units.map((u) => ({
      id: u.id,
      side: u.side,
      kind: u.kind,
      stars: u.stars,
      summoned: u.summoned,
      alive: u.alive,
      hp: Math.max(0, u.hp),
      maxHp: u.maxHp,
      dealt: u.dealt,
      taken: u.taken,
      healed: u.healed,
      casts: u.casts,
    })),
  };
}

export function runFight(f: Fight): FightSummary {
  const scratch: FightEvent[] = [];
  f.out = scratch;
  while (!f.over) {
    scratch.length = 0;
    advance(f);
  }
  f.out = [];
  return summarise(f);
}

export const resolveFight = (setup: FightSetup): FightSummary => runFight(openFight(setup));

export function recordFight(setup: FightSetup): {
  opening: FightEvent[];
  steps: FightEvent[][];
  summary: FightSummary;
} {
  const f = openFight(setup);
  const steps: FightEvent[][] = [];
  while (!f.over) steps.push(stepFight(f));
  return { opening: f.opening, steps, summary: summarise(f) };
}
