/**
 * What a member has in their yard, with the land it stands on taken out (`docs/COUNTRY.md` 6 and 8: a
 * yard set down on a site keeps everything it had): every field of its kept record as it is (Coins
 * in the till and the bank, goals and research done, the board, its depot, what it sold and paid, its
 * plots owned and cleared, by name), but the land's id; and the tiles it keeps (its pieces and what
 * each holds, belts and their loads among them, the redwoods it felled, its plans of the whole yard)
 * as offsets from the yard plot's corner. Two yards with the same line are the same to their owner,
 * wherever each stands. `hourLine` is the line after an hour run as Leaf would run it (`anHour`), with
 * the ticks it ran and the Coins its chore moved: what the yard makes over that hour.
 *
 * A review tool's: Leaf's proof that taking or moving a home loses nothing (`apps/api/test/home-keeps.ts`)
 * compares these, as `placed.ts` compares a yard placed by the rules alone.
 */
import { fromBase64 } from "../src/bytes.ts";
import { unpackCells } from "../src/cells.ts";
import * as F from "../src/index.ts";
import { anHour, type Line } from "./exact.ts";

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);

/** A tile of a land as its offset from the yard plot's corner: "x,y". */
const fromCorner = (land: F.Land, i: number): string =>
  `${(i % land.w) - land.origin[0]},${Math.floor(i / land.w) - land.origin[1]}`;

/** A yard as its member has it, wherever it stands: its kept record with every tile as an offset from the yard plot's corner, and no land id. */
export function memberLine(yard: string, y: F.Yard): Line {
  const { land } = y;
  const rec: unknown = JSON.parse(F.encode(y));
  if (!isRec(rec)) throw new Error(`${yard}: a yard that is no record`);
  // The land's id, and what the kept record holds as tiles of it, are taken out; the tiles come back as offsets.
  const { land: _land, cells, felled: _felled, blueprints, history: _history, stamp: _stamp, ...rest } = rec;
  const bytes = typeof cells === "string" ? fromBase64(cells) : null;
  const kept = bytes === null ? null : unpackCells(bytes, land.w * land.h);
  const pieces = (Array.isArray(kept) ? kept : [])
    .map(({ tile, ...piece }) => `${fromCorner(land, tile)} ${JSON.stringify(piece)}`)
    .toSorted();
  const felled = land.trees.flatMap((tiles, t) => (y.felled[t] === 1 ? [fromCorner(land, tiles[0] ?? 0)] : []));
  // A plan of the whole yard is of tiles too; any other blueprint is its pieces' places from its own corner.
  const prints = (Array.isArray(blueprints) ? blueprints : []).map((b, k) => {
    const print = y.blueprints[k];
    if (!isRec(b) || print === null || print === undefined || !print.whole) return b;
    const plan = F.piecesOf(print.pieces).map(
      ({ x, y: z, ...piece }) => `${x - land.origin[0]},${z - land.origin[1]} ${JSON.stringify(piece)}`,
    );
    return { whole: plan.toSorted(), site: print.site ?? null };
  });
  return { yard, ...rest, pieces, felled: felled.toSorted(), blueprints: prints };
}

/** A yard run an hour as Leaf would run it (`anHour`, which runs the yard given), as its member then has it (`memberLine`), with the ticks it ran and the Coins its chore moved. */
export function hourLine(yard: string, y: F.Yard): Line {
  const hour = anHour(y);
  if ("refused" in hour) return { yard, refused: hour.refused };
  return { ...memberLine(yard, hour.y), ran: hour.ran, coins: hour.coins };
}
