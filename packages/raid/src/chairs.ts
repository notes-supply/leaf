import { catalogOf } from "./content/catalog.ts";
import { chairsUsed } from "./party.ts";
import { roomOf, type RoomRun } from "./room.ts";
import type { Piece, RunView } from "./run.ts";

const seated = (board: readonly (Piece | null)[]): Piece[] => board.filter((p) => p !== null);

export const chairsOn = (run: Pick<RunView, "board" | "era">, cat = catalogOf(run)): number =>
  chairsUsed(cat, seated(run.board));

export function overfills(
  run: RoomRun & Pick<RunView, "board">,
  piece: Piece,
  there: Piece | null,
  cat = catalogOf(run),
): boolean {
  const before = seated(run.board);
  const after = [...before.filter((p) => p !== there), piece];
  const used = chairsUsed(cat, after);
  return used > roomOf(run).chairs && used > chairsUsed(cat, before);
}
