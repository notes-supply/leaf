// Everything that happens by itself at a sitting happens at a deadline, worked out from the sitting alone: `advance` does each passed deadline in order, at its own moment.
import { draw32, pick, shuffled } from "@sequoia-leaf/core";

import { fondOf, planRoom } from "../bot.ts";
import { available, type Catalog, catalogOf } from "../content/catalog.ts";
import { type FigureId, traitsOf } from "../content/figures.ts";
import { favourites } from "../content/reach.ts";
import { eraAt } from "../content/releases.ts";
import { BOSS_ROOMS, ROOM_COUNT } from "../content/rooms.ts";
import type { TraitId } from "../content/traits.ts";
import { resolveFight } from "../fight/engine.ts";
import type { FightSetup } from "../fight/types.ts";
import { opposition } from "../foe.ts";
import { COLS } from "../hex.ts";
import { payout } from "../outside.ts";
import type { Party } from "../party.ts";
import { choose, endingOf, fielded, move, picksOf, type Run, startRun, summariseRun, takeTakings } from "../run.ts";
import { onTrail } from "../way.ts";
import { layCarousel, turnCarousel } from "./carousel.ts";
import {
  CAROUSELS,
  CHAIRS,
  CLOCK,
  kindOf,
  later,
  type Member,
  planMs,
  type Seat,
  seatsIn,
  sided,
  signed,
  type Sitting,
  STEP_MS,
  TRAIL,
  waitingOn,
  watched,
  type Who,
} from "./sitting.ts";

function fondOfAny(cat: Catalog, figure: FigureId): readonly TraitId[] {
  const mine = favourites(cat, traitsOf(cat, figure));
  return mine.length > 0 ? mine : traitsOf(cat, figure);
}
export function begin(t: Sitting, sat: readonly Member[], at: number): void {
  t.era = eraAt(at);
  const regulars = shuffled(t, available(catalogOf(t), { for: "regular" })).slice(0, CHAIRS - sat.length);
  const whos: Who[] = [
    ...sat.map((member): Who => ({ is: "member", id: member.id, name: member.name })),
    ...regulars.map((figure): Who => ({ is: "regular", figure, habit: pick(t, fondOfAny(catalogOf(t), figure)) })),
  ];
  t.seats = whos.map((who) => {
    const run = startRun(draw32(t), { era: t.era, way: onTrail(TRAIL), versus: true });
    return { who, run, shown: signed({ who, run }), place: null };
  });
  t.room = 0;
  const first = CAROUSELS[0];
  if (first) layCarousel(t, at, first);
  else layRoom(t, at);
}

export function pairings(seats: readonly number[]): { pairs: [number, number][]; odd: number | null }[] {
  const [first, ...rest] = seats;
  if (first === undefined) return [{ pairs: [], odd: null }];
  if (seats.length % 2 === 1) {
    return seats.flatMap((odd) => pairings(seats.filter((s) => s !== odd)).map((p) => ({ pairs: p.pairs, odd })));
  }
  return rest.flatMap((other) =>
    pairings(rest.filter((s) => s !== other)).map((p) => {
      const pairs: [number, number][] = [[first, other], ...p.pairs];
      return { pairs, odd: null };
    }),
  );
}

function pairOff(t: Sitting): void {
  const here = t.seats.flatMap((seat, i) => (seat.place === null ? [i] : []));
  const all = pairings(here);
  const again = (pairs: [number, number][]): boolean =>
    pairs.some(([a, b]) => t.pairs.some(([c, d]) => a === c && b === d));
  const fresh = all.filter((p) => !again(p.pairs));
  const { pairs, odd } = pick(t, fresh.length > 0 ? fresh : all);
  t.pairs = pairs;
  t.odd =
    odd === null
      ? null
      : [
          odd,
          pick(
            t,
            here.filter((s) => s !== odd),
          ),
        ];
}

export function layRoom(t: Sitting, at: number): void {
  if (kindOf(t.room) === "spar") {
    pairOff(t);
    const meet = (seat: number, other: number): void => {
      const [here, there] = [t.seats[seat], t.seats[other]];
      if (here && there) here.run.foe = structuredClone(there.shown);
    };
    for (const [home, away] of t.pairs) {
      meet(home, away);
      meet(away, home);
    }
    if (t.odd) meet(t.odd[0], t.odd[1]);
  } else {
    const forest = opposition(catalogOf(t), draw32(t), t.room, TRAIL);
    for (const { run } of seatsIn(t)) run.foe = structuredClone(forest);
  }
  t.stage = { at: "plan", until: later(t, at, planMs(t.room)), ready: [] };
}

function ready(run: Run): void {
  for (let n = picksOf(run).length; n > 0; n--) choose(run, 0);
  const slot = run.bench.findIndex((p) => p !== null);
  if (fielded(run) === 0) move(run, { on: "bench", at: slot }, { on: "board", at: Math.floor(COLS / 2) });
}

function fight(t: Sitting, home: Seat, across: Party, away: Seat | null): number {
  const setup: FightSetup = {
    seed: draw32(t),
    era: t.era,
    sides: [structuredClone(home.shown), structuredClone(across)],
  };
  const outcome = resolveFight(setup);
  home.run.stage = { phase: "fight", fight: { setup, outcome } };
  if (away) away.run.stage = { phase: "fight", fight: { setup: structuredClone(setup), outcome: sided(outcome, 1) } };
  return outcome.ticks;
}

function spar(t: Sitting): number {
  let longest = 0;
  const bout = (a: number, b: number, both: boolean): void => {
    const [home, away] = [t.seats[a], t.seats[b]];
    if (!home || !away || home.place !== null) return;
    longest = Math.max(longest, fight(t, home, away.shown, both && away.place === null ? away : null));
  };
  for (const [home, away] of t.pairs) {
    if (t.seats[home]?.place === null) bout(home, away, true);
    else bout(away, home, false);
  }
  if (t.odd) bout(t.odd[0], t.odd[1], false);
  return longest;
}

function lock(t: Sitting, at: number): void {
  const here = seatsIn(t);
  for (const seat of here) {
    if (seat.who.is === "regular") planRoom(seat.run, fondOf(seat.who.habit));
    ready(seat.run);
    seat.shown = signed(seat);
  }
  const longest =
    kindOf(t.room) === "spar" ? spar(t) : Math.max(0, ...here.map((seat) => fight(t, seat, seat.run.foe, null)));
  t.stage = { at: "fight", until: later(t, at, longest * STEP_MS + CLOCK.after), done: [] };
}

function owe(t: Sitting, seat: Seat): void {
  const coins = payout(summariseRun(seat.run)).coins;
  if (seat.who.is === "member" && coins > 0) {
    t.owed.push({ key: `seat:${t.seats.indexOf(seat)}`, member: seat.who.id, coins });
  }
}

export function gone(t: Sitting, out: readonly Seat[], at: number): boolean {
  const left = seatsIn(t);
  if (left.length > 1) {
    for (const seat of out) owe(t, seat);
    return false;
  }
  for (const seat of left) seat.place = 1;
  const first = t.seats.find((seat) => seat.place === 1);
  if (first) first.run.stage = { phase: "over", ending: "won" };
  for (const seat of [...out, ...left]) owe(t, seat);
  t.stage = { at: "over", ended: at };
  return true;
}

function pastTheLast(run: Run): void {
  const fought = run.record.at(-1);
  if (fought) fought.kind = "spar";
  if (run.stage.phase !== "plan") return;
  run.stage.picks = run.stage.picks.filter((c) => c.kind !== "component");
}

function takings(t: Sitting, at: number): void {
  const here = seatsIn(t);
  const before = new Map(here.map((seat) => [seat, seat.run.resolve]));
  const past = t.room - (ROOM_COUNT - 1);
  for (const { run } of here) {
    takeTakings(run, undefined, true);
    if (past > 0) pastTheLast(run);
  }
  const out = here
    .filter((seat) => endingOf(seat.run) !== null)
    .toSorted((a, b) => (before.get(b) ?? 0) - (before.get(a) ?? 0) || t.seats.indexOf(a) - t.seats.indexOf(b));
  const left = here.length - out.length;
  out.forEach((seat, i) => {
    seat.place = left + 1 + i;
  });
  if (gone(t, out, at)) return;
  const boss = BOSS_ROOMS.indexOf(t.room);
  const ring = boss < 0 ? undefined : CAROUSELS[boss + 1];
  t.room += 1;
  if (ring) layCarousel(t, at, ring);
  else layRoom(t, at);
}

export function settle(t: Sitting, now: number): void {
  const { stage } = t;
  if (stage.at === "open" || stage.at === "over") return;
  if (watched(t) && waitingOn(t).length > 0) return;
  stage.until = Math.min(stage.until, now);
}

const due = (t: Sitting, now: number): boolean => t.stage.at !== "over" && t.stage.until <= now;

function enter(t: Sitting, at: number): void {
  t.era = eraAt(at);
  for (const { run } of t.seats) run.era = t.era;
}

// A stage draws in the era it began in, to its end: a carousel's last turns, and at the lock the regulars' planning, are in the era the members planned in.
function step(t: Sitting): void {
  const { stage } = t;
  switch (stage.at) {
    case "open":
      if (stage.sat.length >= 2) return begin(t, stage.sat, stage.until);
      t.stage = { at: "over", ended: stage.until };
      return;
    case "carousel":
      if (!turnCarousel(t, stage)) return;
      enter(t, stage.until);
      return layRoom(t, stage.until);
    case "plan":
      lock(t, stage.until);
      return enter(t, stage.until);
    case "fight":
      enter(t, stage.until);
      return takings(t, stage.until);
    case "over":
      return;
  }
}

export function advance(t: Sitting, now: number): Sitting {
  if (!due(t, now)) return t;
  const next = structuredClone(t);
  while (due(next, now)) step(next);
  return next;
}
