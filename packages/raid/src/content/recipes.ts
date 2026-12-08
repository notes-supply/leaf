import type { BoonId } from "./boons.ts";
import type { Catalog } from "./catalog.ts";
import type { UnitKind } from "./figures.ts";
import {
  carries,
  type ComponentId,
  type FinishedId,
  HOLDS,
  isComponentId,
  isFinishedId,
  ITEM_IDS,
  type ItemId,
} from "./items.ts";

export type Made = { readonly gives: "item"; readonly id: ItemId } | { readonly gives: "boon"; readonly id: BoonId };

const RECIPES = new WeakMap<Catalog, ReadonlyMap<string, Made>>();
const pair = (a: string, b: string): string => `${a}+${b}`;

function recipesOf(cat: Catalog): ReadonlyMap<string, Made> {
  const known = RECIPES.get(cat);
  if (known) return known;
  const out = new Map<string, Made>();
  const add = (halves: readonly [ComponentId, ComponentId] | undefined, made: Made): void => {
    if (!halves) return;
    const [a, b] = halves;
    const was = out.get(pair(a, b));
    if (was) throw new Error(`${a} and ${b} make both ${was.id} and ${made.id} at era ${cat.era}`);
    out.set(pair(a, b), made);
    out.set(pair(b, a), made);
  };
  for (const id of ITEM_IDS) add(cat.items[id]?.made, { gives: "item", id });
  for (const id of cat.ids.boons) add(cat.boons[id]?.made, { gives: "boon", id });
  RECIPES.set(cat, out);
  return out;
}

export const combine = (cat: Catalog, a: ItemId, b: ItemId): Made | null => recipesOf(cat).get(pair(a, b)) ?? null;
export const forgedOf = (made: Made | null): FinishedId | null =>
  made?.gives === "item" && isFinishedId(made.id) ? made.id : null;

export type NotHeld = "hands_full" | "already_kin";
export interface Held {
  readonly held: ItemId[];
  readonly made: Made | null;
  readonly forged: ItemId | null;
  readonly with: ComponentId | null;
}
type Holder = { readonly kind: UnitKind; readonly items: readonly ItemId[] };
function clashes(cat: Catalog, kind: UnitKind, held: readonly ItemId[], item: ItemId): boolean {
  const grants = cat.items[item]?.grants;
  return grants !== undefined && carries(cat, kind, held, grants);
}
export function holdItem(cat: Catalog, holder: Holder, item: ItemId): Held | { refused: NotHeld } {
  const held = holder.items;
  const at = held.findIndex((other) => combine(cat, other, item) !== null);
  const other = held[at];
  const made = other === undefined ? null : combine(cat, other, item);
  if (made === null) {
    if (clashes(cat, holder.kind, held, item)) return { refused: "already_kin" };
    if (held.length >= HOLDS) return { refused: "hands_full" };
    return { held: [...held, item], made, forged: null, with: null };
  }
  const rest = held.toSpliced(at, 1);
  const kept = made.gives === "item" ? made.id : null;
  if (kept !== null && clashes(cat, holder.kind, rest, kept)) return { refused: "already_kin" };
  return {
    held: kept === null ? rest : held.with(at, kept),
    made,
    forged: kept,
    with: isComponentId(other) ? other : null,
  };
}
