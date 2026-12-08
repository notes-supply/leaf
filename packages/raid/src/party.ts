import { type BoonId, isBoonId } from "./content/boons.ts";
import type { Catalog } from "./content/catalog.ts";
import {
  type FigureId,
  figureIn,
  isFigureId,
  isStars,
  isUnitKind,
  type Stars,
  type UnitKind,
} from "./content/figures.ts";
import { carriedTraits, HOLDS, isItemId, type ItemId } from "./content/items.ts";
import { stepFor, type TraitId } from "./content/traits.ts";
import { SEATS } from "./hex.ts";

export interface Placed {
  kind: UnitKind;
  stars: Stars;
  seat: number;
  items: ItemId[];
  fed: number;
  level?: number;
}
export interface Party {
  who: string;
  by?: string;
  title: string;
  figures: Placed[];
  boons: BoonId[];
  might: number;
}

export type TraitCounts = Partial<Record<TraitId, number>>;

export interface Carrier {
  readonly kind: UnitKind;
  readonly items: readonly ItemId[];
}

export function countTraits(cat: Catalog, figures: readonly Carrier[]): TraitCounts {
  const carried = new Map<FigureId, Set<TraitId>>();
  for (const p of figures) {
    if (!isFigureId(p.kind)) continue;
    const traits = carried.get(p.kind) ?? new Set<TraitId>();
    for (const trait of carriedTraits(cat, p.kind, p.items)) traits.add(trait);
    carried.set(p.kind, traits);
  }
  const counts: TraitCounts = {};
  for (const traits of carried.values()) for (const trait of traits) counts[trait] = (counts[trait] ?? 0) + 1;
  return counts;
}
export interface TraitState {
  trait: TraitId;
  count: number;
  step: number;
}
export function traitStates(cat: Catalog, figures: readonly Carrier[]): TraitState[] {
  const counts = countTraits(cat, figures);
  const out: TraitState[] = [];
  for (const trait of cat.ids.traits) {
    const count = counts[trait] ?? 0;
    if (count > 0) out.push({ trait, count, step: stepFor(cat, trait, count) });
  }
  return out.toSorted((a, b) => b.step - a.step || b.count - a.count);
}
export function traitSteps(cat: Catalog, party: Pick<Party, "figures">): Partial<Record<TraitId, number>> {
  const counts = countTraits(cat, party.figures);
  const steps: Partial<Record<TraitId, number>> = {};
  for (const trait of cat.ids.traits) {
    const step = stepFor(cat, trait, counts[trait] ?? 0);
    if (step > 0) steps[trait] = step;
  }
  return steps;
}

export const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
export const isWhole = (v: unknown, least: number, most: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= least && v <= most;

export function isPlaced(v: unknown): v is Placed {
  return (
    isRecord(v) &&
    isUnitKind(v.kind) &&
    isStars(v.stars) &&
    isWhole(v.seat, 0, SEATS - 1) &&
    Array.isArray(v.items) &&
    v.items.length <= HOLDS &&
    v.items.every(isItemId) &&
    isWhole(v.fed, 0, 1000) &&
    (v.level === undefined || isWhole(v.level, 1, 99))
  );
}
const isSigned = (v: Record<string, unknown>): boolean =>
  typeof v.who === "string" &&
  v.who.length <= 80 &&
  typeof v.title === "string" &&
  v.title.length <= 200 &&
  (v.by === undefined || (typeof v.by === "string" && v.by.length <= 64));

// A party stored when charms counted for a kin has `charms` too, which is let be.
export function isParty(v: unknown): v is Party {
  if (!isRecord(v) || !isSigned(v)) return false;
  const { figures, boons } = v;
  if (!Array.isArray(figures) || figures.length > SEATS || !figures.every(isPlaced)) return false;
  if (new Set(figures.map((p) => p.seat)).size !== figures.length) return false;
  if (!Array.isArray(boons) || boons.length > 32 || !boons.every(isBoonId)) return false;
  return isWhole(v.might, 10, 1000);
}

export function chairsUsed(cat: Catalog, figures: readonly { readonly kind: UnitKind }[]): number {
  const free = new Set<FigureId>();
  for (const { kind } of figures) if (isFigureId(kind) && figureIn(cat, kind).chairs === 0) free.add(kind);
  return figures.length - free.size;
}

export function partyWorth(cat: Catalog, party: Pick<Party, "figures">): number {
  let total = 0;
  for (const p of party.figures) {
    if (isFigureId(p.kind)) total += figureIn(cat, p.kind).tier * (p.stars === 1 ? 1 : p.stars === 2 ? 3 : 9);
  }
  return total;
}
