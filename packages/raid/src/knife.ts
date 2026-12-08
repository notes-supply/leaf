import type { PlanningCommand } from "./command.ts";
import { catalogOf } from "./content/catalog.ts";
import { type ComponentId, type EmblemId, HOLDS, isComponentId, isEmblemId, itemIn } from "./content/items.ts";
import { combine } from "./content/recipes.ts";
import type { RackItem } from "./content/tools.ts";
import { stepFor } from "./content/traits.ts";
import { lastRoom } from "./endless.ts";
import { countTraits } from "./party.ts";
import { countOn, kindsOn } from "./racks.ts";
import type { Done, Piece, RunView } from "./run.ts";

export type Worth = (run: RunView, p: Piece) => number;
type Hands<R extends RunView> = (run: R, c: PlanningCommand) => Done;

export function raisesStep(run: RunView, p: Piece, item: EmblemId): boolean {
  const cat = catalogOf(run);
  const board = run.board.flatMap((b) => (b ? [b] : []));
  const trait = cat.items[item]?.grants;
  if (trait === undefined) return false;
  const before = countTraits(cat, board)[trait] ?? 0;
  const after =
    countTraits(
      cat,
      board.map((b) => (b === p ? { kind: b.kind, items: [...b.items, item] } : b)),
    )[trait] ?? 0;
  return stepFor(cat, trait, after) > stepFor(cat, trait, before);
}

export const isKnife = (run: RunView, item: RackItem | undefined): item is ComponentId =>
  isComponentId(item) && itemIn(catalogOf(run), item).turnsUp !== undefined;

function knifeFor(run: RunView, knife: ComponentId, worth: Worth): { seat: number; part: ComponentId | null } | null {
  const cat = catalogOf(run);
  const rack = kindsOn(run.rack).flatMap((item) => (isComponentId(item) && !isKnife(run, item) ? [item] : []));
  let best: { seat: number; part: ComponentId | null; score: number } | null = null;
  for (const [seat, p] of run.board.entries()) {
    if (!p) continue;
    const loose = p.items.find((item) => isComponentId(item) && !isKnife(run, item));
    const parts: (ComponentId | null)[] = loose !== undefined ? [null] : p.items.length < HOLDS ? rack : [];
    for (const part of parts) {
      const comp = part ?? loose;
      const made = comp === undefined ? null : combine(cat, knife, comp);
      if (made?.gives !== "item" || !isEmblemId(made.id) || !raisesStep(run, p, made.id)) continue;
      const score = worth(run, p);
      if (!best || score > best.score) best = { seat, part, score };
    }
  }
  return best;
}

export function knifeUse(run: RunView, knife: ComponentId, worth: Worth): boolean {
  const toCome = run.room < lastRoom(run) - 5;
  if (!run.boons.includes("extrachair") && (countOn(run.rack, knife) > 0 || toCome)) return true;
  return knifeFor(run, knife, worth) !== null;
}

export function useKnives<R extends RunView>(run: R, hands: Hands<R>, worth: Worth): void {
  for (let guard = 0; guard < 6; guard++) {
    const knife = kindsOn(run.rack).find((item) => isKnife(run, item));
    if (knife === undefined || !isKnife(run, knife)) return;
    if (countOn(run.rack, knife) >= 2 && !run.boons.includes("extrachair")) {
      if (!hands(run, { do: "forge", item: knife, with: knife }).ok) return;
      continue;
    }
    const best = knifeFor(run, knife, worth);
    if (!best) return;
    const to = { on: "board", at: best.seat } as const;
    if (best.part !== null && !hands(run, { do: "give", item: best.part, to }).ok) return;
    if (!hands(run, { do: "give", item: knife, to }).ok) return;
  }
}
