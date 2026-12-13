/** Edits to the plan in hand. A run uses the yard's router and counts as a single
 * edit. Keep existing pieces in order, as it matters which hatch feeds each item. */
import * as F from "@sequoia-leaf/factory";
import type { Pt } from "@sequoia-leaf/kit/util.ts";

export function atPiece(y: F.Yard, pieces: readonly F.Piece[], tile: number): F.Piece | undefined {
  if (tile < 0 || y.kind[tile] === F.NONE) return;
  return pieces.find((p) => F.tilesOf(y, [p]).includes(tile));
}

/** A drag from clear floor can finish on a machine or hatch without disturbing it. */
export function beltRun(y: F.Yard, start: Pt, end: Pt, grade: number): F.Piece[] {
  const path = F.route(y, [start.x, start.y], [end.x, end.y], { tunnels: false });
  return path?.map((leg) => F.legPiece({ ...leg, grade })) ?? [];
}

export function preview(y: F.Yard, place: readonly F.Piece[], replaced?: F.Piece) {
  const tiles = F.tilesOf(y, place);
  const old = replaced && F.tilesOf(y, [replaced]);
  const blocked =
    !place.length ||
    place.some((p) =>
      F.cellsOf(p).some(([x, z]) => {
        const i = F.at(y, x, z);
        if (i < 0 || (y.kind[i] !== F.NONE && !old?.includes(i))) return true;
        return p.kind !== F.CRATE && (x === 0 || z === 0 || x === y.land.w - 1 || z === y.land.h - 1);
      }),
    );
  return { tiles, place, blocked };
}

export function amended(pieces: F.Piece[], was: F.Piece | undefined, change: readonly F.Piece[]): F.Piece[] {
  if (!was) return [...pieces, ...change];
  return pieces.flatMap((p) => (p === was ? change : p));
}
