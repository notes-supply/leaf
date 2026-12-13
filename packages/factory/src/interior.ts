/** A workshop is a plan. Its hatches stand in for the lines crossing a yard selection.
 * Only the finished design goes into the yard, through the same checks and worker as a selection. */
import { DESIGN_ROOMS } from "./content/machines.ts";
import { type Design, forDesign, pieceWhy, readLayout, saveDesignWhy } from "./designs.ts";
import { bare, FILL, fill, supply } from "./lift.ts";
import { tickInterior } from "./measure.ts";
import { emptyYard } from "./newyard.ts";
import { cellsOf, type Piece, stand, tilesOf } from "./pieces.ts";
import { CRATE, type Item, type Open, SPAN_MOST, SPANS } from "./tables.ts";
import { counts, type Yard } from "./yard.ts";

const SIDE = Math.max(...DESIGN_ROOMS.flatMap((r) => [r.w, r.h])) + 2;

export function readInterior(v: Record<string, unknown>): Piece[] | null {
  const pieces = readLayout(v, SIDE, SIDE);
  if (!pieces || pieces.length > SIDE * SIDE) return null;
  if (pieces.some((p) => (SPANS[p.kind] === 1) !== p.span > 0 || p.span > SPAN_MOST)) return null;
  return pieces;
}

/** One tile around the floor for hatches, with room for a tall design turned on its side. */
export function interiorSize(open: Open, tall: boolean) {
  const room = open.designs;
  if (!room) return null;
  return { w: (tall ? room.h : room.w) + 2, h: (tall ? room.w : room.h) + 2 };
}

/** A saved design centred in its workshop, with open crates for inputs and shut ones for outputs. */
export function inside(d: Design, w: number, h: number): Piece[] {
  const x = Math.floor((w - d.w) / 2);
  const y = Math.floor((h - d.h) / 2);
  return [
    ...d.pieces.map((p) => ({ ...forDesign(p), x: x + p.x, y: y + p.y })),
    ...d.edges.map((e): Piece => ({
      kind: CRATE,
      x: x + e.x,
      y: y + e.y,
      span: 0,
      dir: e.dir,
      ...(e.feeds ? {} : { open: false }),
    })),
  ];
}

/** Stand the requested pieces under the member's unlocks, never in the yard itself. */
function interiorFloor(open: Open, pieces: readonly Piece[], tall: boolean): Yard | string {
  const size = interiorSize(open, tall);
  if (!size || !open.designs) return "Designs open once tier 6's commission is finished";
  const { w, h } = size;
  for (const p of pieces) {
    if (p.kind === CRATE) continue;
    const why = pieceWhy(open, p, open.designs.upTo);
    if (why) return why;
    if (cellsOf(p).some(([x, y]) => x < 1 || y < 1 || x >= w - 1 || y >= h - 1))
      return "Only hatches fit along the wall";
  }
  const floor = emptyYard(bare(w, h), 0, false);
  floor.open = open;
  const did = stand(floor, pieces, Infinity);
  return did.ok ? floor : did.why;
}

export function saveInterior(y: Yard, pieces: readonly Piece[], tall: boolean): string | null {
  const floor = interiorFloor(y.open, pieces, tall);
  if (typeof floor === "string") return floor;
  const tiles = tilesOf(
    floor,
    pieces.filter((p) => p.kind !== CRATE),
  );
  const hatches = tilesOf(
    floor,
    pieces.filter((p) => p.kind === CRATE),
  );
  return saveDesignWhy(y, tiles, { floor, hatches })?.why ?? null;
}

/** A disposable, fully supplied test. The same tick and feed assignment as the worker.
 * No tick, goods or production counts are ever sent to the server. */
export function testInterior(open: Open, layout: readonly Piece[], tall: boolean) {
  const floor = interiorFloor(open, layout, tall);
  if (typeof floor === "string") return floor;
  const hatches = tilesOf(
    floor,
    layout.filter((p) => p.kind === CRATE),
  );
  const l = supply(floor, hatches);
  for (const f of l.feeds) for (const n of f.things) fill(l.y.holders, f.row, n, FILL);
  const outs = counts();
  const inputs = new Map(l.feeds.map((f) => [f.row, f.things]));
  const outputs = new Map<number, { item: Item; tick: number; count: number }>();
  const collect = (row: number, item: Item, count: number) => {
    outputs.set(row, { item, tick: floor.tick, count: (outputs.get(row)?.count ?? 0) + count });
  };
  return { yard: floor, inputs, outputs, outs, step: () => tickInterior(l, null, outs, collect) };
}

export type InteriorTest = Exclude<ReturnType<typeof testInterior>, string>;
