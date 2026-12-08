import type { FigureId, Stars } from "./content/figures.ts";
import type { ItemId } from "./content/items.ts";
import type { RunView } from "./run.ts";

export interface Piece {
  id: number;
  kind: FigureId;
  stars: Stars;
  items: ItemId[];
  fed: number;
  fights: number;
}
export function newPiece(run: Pick<RunView, "nextId">, kind: FigureId): Piece {
  return { id: run.nextId++, kind, stars: 1, items: [], fed: 0, fights: 0 };
}
