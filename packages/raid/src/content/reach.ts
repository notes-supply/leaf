import type { Catalog, Figure } from "./catalog.ts";
import { stepFor, type TraitId } from "./traits.ts";

const carries = (f: Figure, trait: TraitId): boolean =>
  f.kin === trait || f.calling === trait || f.extra.includes(trait);

export const madeAgain = (cat: Catalog, trait: TraitId): boolean =>
  cat.ids.emblems.some((e) => cat.items[e]?.grants === trait && cat.items[e]?.made !== undefined);

export function traitReach(cat: Catalog, trait: TraitId, emblems = true): number {
  const members = cat.order.filter((id) => {
    const f = cat.figures[id];
    return f?.everyones === true && carries(f, trait);
  }).length;
  if (!emblems) return members;
  if (madeAgain(cat, trait)) return Number.POSITIVE_INFINITY;
  return members + (cat.ids.emblems.some((e) => cat.items[e]?.grants === trait) ? 1 : 0);
}
export const reachedByFigures = (cat: Catalog, trait: TraitId): boolean =>
  traitReach(cat, trait, false) >= (cat.traits[trait]?.steps[0] ?? Number.POSITIVE_INFINITY);
export const favourites = (cat: Catalog, traits: readonly TraitId[]): TraitId[] =>
  traits.filter((t) => reachedByFigures(cat, t));

export interface TraitShown {
  readonly count: number;
  readonly step: number;
  readonly steps: readonly number[];
  readonly next: number | null;
}
export function traitShown(cat: Catalog, trait: TraitId, count: number, own: boolean): TraitShown {
  const all = cat.traits[trait]?.steps ?? [];
  const step = stepFor(cat, trait, count);
  const reach = traitReach(cat, trait);
  const steps = own ? all : all.slice(0, Math.max(step, all.filter((need) => need <= reach).length));
  return { count, step, steps, next: steps.find((need) => need > count) ?? steps.at(-1) ?? null };
}
export const shownInNormal = (cat: Catalog, trait: TraitId): boolean =>
  traitShown(cat, trait, 0, false).steps.length > 0;
