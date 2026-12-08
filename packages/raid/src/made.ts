import { catalogOf } from "./content/catalog.ts";
import type { ItemId } from "./content/items.ts";
import { forgedOf, holdItem, type Made } from "./content/recipes.ts";
import type { Note, Piece, RunView } from "./run.ts";

export function takeMade(run: Pick<RunView, "boons" | "seen">, made: Made | null): Note[] | null {
  if (made?.gives !== "boon") {
    const forged = forgedOf(made);
    if (forged && !run.seen.forged.includes(forged)) run.seen.forged.push(forged);
    return [];
  }
  if (run.boons.includes(made.id)) return null;
  run.boons.push(made.id);
  return [{ t: "boon", boon: made.id }];
}

export function handOver(
  run: Pick<RunView, "boons" | "seen" | "era">,
  to: Piece,
  item: ItemId,
  notes: Note[],
): boolean {
  const got = holdItem(catalogOf(run), to, item);
  const made = "refused" in got ? null : takeMade(run, got.made);
  if ("refused" in got || !made) return false;
  to.items = got.held;
  notes.push(...made);
  return true;
}
