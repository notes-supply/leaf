// The fight reads these numbers and never which rule set them, and a fight set up with none is played as it always was.
import { type FightRules, ruled } from "../content/rules.ts";
import { CELLS, seatCell, touching } from "../hex.ts";
import { emit } from "./core.ts";
import type { Fight, FightSetup, Unit } from "./types.ts";

export const CLOSED = -2;

export const rulesOf = (setup: Pick<FightSetup, "rules">): FightRules => ruled(setup.rules);

const cellsOf = (seats: readonly number[]): number[] => seats.flatMap((s) => [seatCell(0, s), seatCell(1, s)]);
export const closedCells = (rules: Pick<FightRules, "closed">): number[] => cellsOf(rules.closed);

export function boardFor(setup: Pick<FightSetup, "rules">): number[] {
  const { closed, closedToSit } = rulesOf(setup);
  const taken = Array.from({ length: CELLS }, () => -1);
  for (const c of cellsOf([...closed, ...closedToSit])) taken[c] = CLOSED;
  return taken;
}

export const wildsOf = (setup: Pick<FightSetup, "rules">): Fight["wilds"] => rulesOf(setup);
export const attackReach = (f: Pick<Fight, "wilds">, u: Pick<Unit, "range">): number =>
  Math.min(u.range, f.wilds.reach);

export function ruleSeated(f: Fight, setup: Pick<FightSetup, "rules">): void {
  const rules = rulesOf(setup);
  const kept = new Set(closedCells(rules));
  f.taken.forEach((v, c) => {
    if (v === CLOSED && !kept.has(c)) f.taken[c] = -1;
  });
  if (rules.alone <= 0) return;
  const alone = f.units.filter((u) => !f.units.some((o) => o !== u && o.side === u.side && touching(o.cell, u.cell)));
  for (const u of alone) {
    const more = Math.round((u.attack * rules.alone) / 100);
    u.attack += more;
    emit(f, { t: "boost", id: u.id, by: u.id, stat: "attack", amount: more });
  }
}
