import type { FightEvent } from "./fight/types.ts";

export interface Did {
  id: number;
  physical: number;
  magic: number;
  true: number;
  taken: number;
  kept: number;
  healed: number;
  shielded: number;
  felled: number;
  stood: boolean;
}

export type Measure = "damage" | "tanked" | "healing";
export const MEASURES: readonly Measure[] = ["damage", "tanked", "healing"];

export function partsOf(d: Did, measure: Measure): number[] {
  switch (measure) {
    case "damage":
      return [d.physical, d.magic, d.true];
    case "tanked":
      return [d.taken, d.kept];
    case "healing":
      return [d.healed, d.shielded];
  }
}
export const measureOf = (d: Did, measure: Measure): number => partsOf(d, measure).reduce((a, b) => a + b, 0);

const blank = (id: number): Did => ({
  id,
  physical: 0,
  magic: 0,
  true: 0,
  taken: 0,
  kept: 0,
  healed: 0,
  shielded: 0,
  felled: 0,
  stood: true,
});

function named(ev: FightEvent): number[] {
  if (ev.t === "cast") return [ev.id, ...ev.targets];
  if (ev.t === "trait" || ev.t === "pool") return ev.ids;
  if (ev.t === "dusk" || ev.t === "wane" || ev.t === "end") return [];
  if ("target" in ev) return [ev.id, ev.target];
  return "by" in ev ? [ev.id, ev.by] : [ev.id];
}

const giver = (ev: { id: number; by: number }): number => (ev.by >= 0 ? ev.by : ev.id);

export function tally(events: readonly FightEvent[], everyone: readonly number[] = []): Did[] {
  const summoner = new Map<number, number>();
  for (const ev of events) if (ev.t === "summon" && ev.by >= 0) summoner.set(ev.id, ev.by);
  const ownerOf = (id: number): number => {
    let at = id;
    for (let guard = 0; guard < 16; guard++) {
      const up = summoner.get(at);
      if (up === undefined) return at;
      at = up;
    }
    return at;
  };
  const rows = new Map<number, Did>();
  const row = (id: number): Did => {
    const owner = ownerOf(id);
    let d = rows.get(owner);
    if (!d) {
      d = blank(owner);
      rows.set(owner, d);
    }
    return d;
  };
  for (const id of everyone) if (id >= 0) row(id);

  for (const ev of events) {
    for (const id of named(ev)) if (id >= 0) row(id);
    if (ev.t === "hit") {
      if (ev.by >= 0) row(ev.by)[ev.kind] += ev.amount;
      const target = row(ev.id);
      target.taken += ev.lost;
      target.kept += Math.max(0, ev.before - ev.amount) + ev.soaked;
    } else if (ev.t === "heal") {
      row(giver(ev)).healed += ev.amount;
    } else if (ev.t === "shield") {
      row(giver(ev)).shielded += ev.amount;
    } else if (ev.t === "fall") {
      if (ev.by >= 0) row(ev.by).felled++;
      if (ownerOf(ev.id) === ev.id) row(ev.id).stood = false;
    } else if (ev.t === "rise") {
      row(ev.id).stood = true;
    }
  }
  return [...rows.values()].toSorted((a, b) => a.id - b.id);
}
