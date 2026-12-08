// The catalogue of an era is the base and every patch open by then, folded in order (`catalog.ts`), so a number that changes on a date is a `change` in that date's patch and nothing else.
import type { BoonId, BoonSpec } from "./boons.ts";
import type { Rarity } from "./catalog.ts";
import type { FigureId, FigureSpec } from "./figures.ts";
import type { ItemId, ItemSpec } from "./items.ts";
import type { ReleaseId } from "./releases.ts";
import type { FightRules } from "./rules.ts";
import type { TraitId, TraitSpec } from "./traits.ts";

export interface Part<K extends string, V> {
  readonly add?: Readonly<Partial<Record<K, V>>>;
  readonly change?: Readonly<Partial<Record<K, Partial<V>>>>;
}

export type Stands = "mana" | "room" | "touching" | "row";

export interface Arrival extends FigureSpec {
  readonly prize: Rarity;
  readonly chairs?: 0 | 1;
  readonly stands?: Stands;
}

export interface Figures extends Part<FigureId, Arrival> {
  readonly retire?: readonly FigureId[];
  readonly return?: readonly FigureId[];
}

export interface Patch {
  readonly release: ReleaseId;
  readonly fight?: Partial<Pick<FightRules, "wanes" | "wane" | "rises" | "risesMost">>;
  readonly figures?: Figures;
  readonly traits?: Part<TraitId, TraitSpec>;
  readonly items?: Part<ItemId, ItemSpec>;
  readonly boons?: Part<BoonId, BoonSpec>;
}

export const fields = <V extends object>(was: V, change: Partial<V>): V => ({ ...was, ...change });

export function fold<K extends string, V>(
  ids: readonly K[],
  was: Readonly<Partial<Record<K, V>>>,
  part: Part<K, V> | undefined,
  merge: (was: V, change: Partial<V>) => V,
): Partial<Record<K, V>> {
  const out: Partial<Record<K, V>> = {};
  for (const id of ids) {
    const [before, added, change] = [was[id], part?.add?.[id], part?.change?.[id]];
    if (added !== undefined && before !== undefined) throw new Error(`${id} is brought twice`);
    const now = added ?? before;
    if (change !== undefined && now === undefined) throw new Error(`${id} is changed before anything brings it`);
    if (now !== undefined) out[id] = change === undefined ? now : merge(now, change);
  }
  return out;
}

export function opened<K extends string, V>(table: Readonly<Partial<Record<K, V>>>, id: K, era: number): V {
  const v = table[id];
  if (v === undefined) throw new RangeError(`${id} is not open at era ${era}`);
  return v;
}
