import { type Fight, type FightEvent, type FightSetup, HZ, openFight, stepFight } from "@sequoia-leaf/raid";

import type { Speed } from "./keep.ts";

export interface Cue {
  readonly at: number;
  readonly ev: FightEvent;
}
export interface Lead extends Cue {
  readonly from: number;
}

export const LOOK = 24;

export interface Playback {
  readonly setup: FightSetup;
  fight: Fight;
  readonly ahead: Fight;
  clock: number;
  held: number;
  since: number;
  opening: Cue[];
  coming: Lead[];
  readonly leadOf: (ev: FightEvent, f: Fight) => number;
}

export function openPlayback(setup: FightSetup, leadOf: Playback["leadOf"]): Playback {
  const fight = openFight(setup);
  const opening: Cue[] = [];
  let at = 14;
  let last = "";
  for (const ev of fight.opening) {
    if (ev.t === "trait") at += 7;
    else if (ev.t === "summon") at += 8;
    else if (ev.t === "leap") at += last === "leap" ? 2 : 8;
    else if (ev.t === "end") at += 4;
    opening.push({ at, ev });
    last = ev.t;
  }
  const total = at + 12;
  return {
    setup,
    fight,
    ahead: openFight(setup),
    clock: -total,
    held: 0,
    since: 99,
    opening: opening.map((c) => ({ at: c.at - total, ev: c.ev })),
    coming: [],
    leadOf,
  };
}

function lookAhead(pb: Playback): void {
  const events = stepFight(pb.ahead);
  const at = pb.ahead.tick;
  for (const ev of events) {
    const lead = Math.min(LOOK, pb.leadOf(ev, pb.ahead));
    if (lead > 0) pb.coming.push({ at, ev, from: at - lead });
  }
}

export interface Moved {
  readonly begun: Lead[];
  readonly happened: Cue[];
}

export function advance(pb: Playback, dt: number, speed: Speed): Moved {
  const held = Math.min(pb.held, dt);
  pb.held -= held;
  pb.since += dt;
  pb.clock += (dt - held) * HZ * speed;
  const happened: Cue[] = [];
  while (pb.opening.length > 0 && (pb.opening[0]?.at ?? 0) <= pb.clock) {
    const cue = pb.opening.shift();
    if (cue) happened.push(cue);
  }
  while (!pb.ahead.over && pb.ahead.tick < Math.floor(pb.clock) + LOOK) lookAhead(pb);
  while (!pb.fight.over && pb.fight.tick < Math.floor(pb.clock)) {
    for (const ev of stepFight(pb.fight)) happened.push({ at: pb.fight.tick, ev });
  }
  const begun = pb.coming.filter((l) => l.from <= pb.clock);
  if (begun.length > 0) pb.coming = pb.coming.filter((l) => l.from > pb.clock);
  return { begun, happened };
}

export function playOut(pb: Playback): FightEvent[] {
  const rest = pb.opening.map((c) => c.ev);
  pb.opening = [];
  pb.coming = [];
  while (!pb.fight.over) rest.push(...stepFight(pb.fight));
  pb.clock = pb.fight.tick;
  return rest;
}

export type Weight = "hard" | "many" | "fall" | "big";
const STOP: Readonly<Record<Weight, number>> = { hard: 0.045, many: 0.06, fall: 0.07, big: 0.1 };
const STOP_SHARE: Readonly<Record<Speed, number>> = { 1: 1, 2: 0.5, 4: 0.12 };
export const STOP_GAP = 0.25;

export const stopFor = (w: Weight, speed: Speed): number => STOP[w] * STOP_SHARE[speed];

export function holdFor(pb: Playback, w: Weight | number, speed: Speed): void {
  const len = typeof w === "number" ? w * STOP_SHARE[speed] : stopFor(w, speed);
  if (pb.since >= STOP_GAP) {
    pb.held = len;
    pb.since = 0;
  } else pb.held = Math.max(pb.held, len - pb.since);
}

export function bumpFor(strength: number, speed: Speed, lessMotion: boolean): number {
  if (lessMotion) return 0;
  return Math.round(strength * { 1: 1, 2: 0.6, 4: 0.3 }[speed]);
}

export const sparksFor = (cssWidth: number, cssHeight: number): number =>
  Math.min(cssWidth, cssHeight) < 520 ? 240 : 480;

export function keepNewest(list: unknown[], most: number): void {
  if (list.length > most) list.splice(0, list.length - most);
}
