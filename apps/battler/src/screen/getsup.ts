import type { Fight, FightEvent } from "@sequoia-leaf/raid";

import { feetAt, fightNow, FV, travel } from "./board.ts";
import { type Actor, TUMBLE } from "./motion.ts";
import { fateOf, type Rising, risingAt } from "./risetime.ts";

type Fall = Extract<FightEvent, { t: "fall" }>;
type Rise = Extract<FightEvent, { t: "rise" }>;

const WALK = 4;
const HOP = 6;

const LYING: { fight: Fight | null; by: Map<number, Rising> } = { fight: null, by: new Map() };

function lying(): Map<number, Rising> {
  const f = fightNow();
  if (LYING.fight !== f) {
    LYING.fight = f;
    LYING.by = new Map();
  }
  return LYING.by;
}

export function liesDown(ev: Fall, at: number): Actor | undefined {
  const a = FV.actors[ev.id];
  lying().delete(ev.id);
  if (!a) return undefined;
  const by = FV.actors[ev.by];
  a.fallAt = at;
  a.tumble = by && by.x > a.x ? -1 : 1;
  a.castUntil = -99;
  a.wind = null;
  a.rising = (ev.back ?? 0) > 0;
  if (a.rising) lying().set(ev.id, risingAt(at, ev.back ?? 0));
  return a;
}

export function standsUp(ev: Rise, at: number): Actor | undefined {
  const a = FV.actors[ev.id];
  lying().delete(ev.id);
  if (!a) return undefined;
  const wasDown = a.fallAt !== Infinity;
  a.fallAt = Infinity;
  a.gone = false;
  a.rising = false;
  a.form = ev.form;
  a.hopAt = at;
  const to = feetAt(ev.cell);
  if (wasDown && Math.hypot(to.x - a.x, to.y - a.y) > 1) travel(a, to, at, WALK, HOP);
  return a;
}

export function stepLying(): void {
  const f = fightNow();
  const by = lying();
  for (const [id, when] of by) {
    if (f && fateOf(when, f, false) === "waits") continue;
    by.delete(id);
    const a = FV.actors[id];
    if (a) a.rising = false;
  }
}

export function goneNow(c: number): Actor[] {
  const out: Actor[] = [];
  for (const a of FV.actors) {
    if (!a || a.gone || a.rising || c < a.fallAt + TUMBLE) continue;
    a.gone = true;
    out.push(a);
  }
  return out;
}
