import { abilityNumber, type UnitKind } from "../content/figures.ts";
import { FIGHT } from "../content/rooms.ts";
import { CELLS, distance } from "../hex.ts";
import { foesOf, later, order, otherSide, risenAt, secs, targetable } from "./core.ts";
import { lastFallen } from "./enter.ts";
import { attackReach } from "./rules.ts";
import type { DamageKind, Fight, Unit } from "./types.ts";

const landsAs = (o: Unit, raw: number, kind: DamageKind): number =>
  kind === "true" ? raw : (raw * 100) / (100 + Math.max(0, kind === "physical" ? o.armour : o.ward));
export function fly(f: Fight, target: Unit, raw: number, kind: DamageKind, ticks: number, land: () => void): void {
  const harm = landsAs(target, risenAt(f, raw, f.tick + ticks), kind);
  target.incoming += harm;
  later(f, ticks, () => {
    target.incoming -= harm;
    land();
  });
}
export const shieldOf = (f: Fight, o: Unit): number => o.shield + (f.pools[o.pool]?.left ?? 0);
export const covered = (f: Fight, o: Unit): boolean => o.incoming > 0 && o.incoming >= o.hp + shieldOf(f, o);

const seems = (from: number, o: Unit): number => distance(from, o.cell) - o.draw;
const rank = (f: Fight, u: Unit, o: Unit): number =>
  distance(u.cell, o.cell) > attackReach(f, u) ? 2 : covered(f, o) ? 1 : 0;
const pickOrder =
  (f: Fight, u: Unit) =>
  (a: Unit, b: Unit): number =>
    rank(f, u, a) - rank(f, u, b) ||
    seems(u.cell, a) - seems(u.cell, b) ||
    distance(u.cell, a.cell) - distance(u.cell, b.cell) ||
    order(u.side, a.cell) - order(u.side, b.cell);
export const foesByDraw = (f: Fight, u: Unit): Unit[] => foesOf(f, u.side).toSorted(pickOrder(f, u));
export function drawnFoe(f: Fight, u: Unit): Unit | undefined {
  const first = pickOrder(f, u);
  let best: Unit | undefined;
  for (const o of f.units) {
    if (o.side !== u.side && targetable(f, o) && (!best || first(o, best) < 0)) best = o;
  }
  return best;
}
export function onTarget(f: Fight, u: Unit): Unit | undefined {
  const t = f.units[u.target];
  const keeps = t && t.side !== u.side && targetable(f, t) && distance(u.cell, t.cell) <= attackReach(f, u);
  return keeps && !covered(f, t) ? t : undefined;
}
export function aim(f: Fight, u: Unit): Unit | undefined {
  const picked = onTarget(f, u) ?? drawnFoe(f, u);
  return picked && distance(u.cell, picked.cell) <= u.range ? picked : undefined;
}
export function weakest(f: Fight, foes: readonly Unit[]): Unit | undefined {
  const open = foes.filter((o) => !covered(f, o));
  return (open.length > 0 ? open : foes).toSorted((a, b) => a.hp - b.hp || a.id - b.id)[0];
}

const MENDS: Partial<Record<UnitKind, number>> = {
  mossmote: CELLS,
  kettle: CELLS,
  crab23: CELLS,
  apothecary: 2,
  seqwawa: CELLS,
  dibs: 1,
  yule: CELLS,
  lunamoth: CELLS,
  fieldkit: CELLS,
};
export function wanted(f: Fight, u: Unit): boolean {
  const reach = MENDS[u.kind];
  if (reach === undefined) return true;
  const hurt = f.units.some(
    (o) => o.side === u.side && o.alive && distance(u.cell, o.cell) <= reach && o.hp * 100 <= o.maxHp * FIGHT.mendUnder,
  );
  return (
    hurt ||
    (u.kind === "seqwawa" && lastFallen(f, u.side, secs(abilityNumber(f.cat, u.kind, "window", u.stars))) !== undefined)
  );
}

export function crowd(f: Fight, u: Unit, caught: number): boolean {
  const waits = caught === 1 && f.standing[otherSide(u.side)] >= 3;
  if (waits && u.waitFrom < 0) u.waitFrom = f.tick;
  if (waits && f.tick - u.waitFrom < FIGHT.crowdWait) return false;
  u.waitFrom = -1;
  return true;
}
