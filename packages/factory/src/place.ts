/**
 * Placing a yard (`place` there: `placeOn` here, as `place` is a piece's): a yard that stands on the guild land set on a land of its
 * own whose stamp is the guild land out to some ring; or one that stands on a land of its own moved
 * to another, while it holds nothing of the land's own plots (every plot it holds is the guild
 * land's, by id: section 8, moving a home). Every tile of the stamp keeps its offset from
 * the yard plot's corner and its plots keep their ids; unbought plots of the stamp may be missing,
 * and other plots lie round it. Everything the yard has comes across by that offset or by a plot's
 * id: its pieces and what they hold, belts and what rides them, tunnels, power, the redwoods it
 * felled, its plans, the plots it owns, has cleared and is clearing, and smog by plot. Nothing else of
 * it changes, but what Undo would undo, which never outlives the land it was made on (`stampOf`).
 *
 * It is asked first and refuses whole, saying which: a plot the yard owns, has cleared, is clearing or
 * has smog on that the land lacks; a tile of a plot it owns that has no tile there, or one on another
 * plot or on other ground (what lies in it, the stream, a ford, a redwood); a piece of a plan of the
 * whole yard with no tile there. Then the yard is read onto the land as a kept yard is read onto
 * any (`vouch`), every tile by the offset, so a placed yard is the yard read back.
 *
 * A yard still as it was made (`asMade`) may instead be set on a new yard's land, whose yard plot is
 * grown round its depot rather than the guild's: its depot is set on that land's, and the rest of it
 * read back as it was, as nothing else stands on it to carry.
 */
import { fromBase64 } from "./bytes.ts";
import { unpackCells } from "./cells.ts";
import type { KeptPiece } from "./cells.ts";
import { here } from "./clock.ts";
import { encode, vouch } from "./codec.ts";
import { type KeptLand, keptLandOf, type Lands, piecesOn, tileOn } from "./keptland.ts";
import { LAND, type Land, YARD_PLOT } from "./land.ts";
import { piecesOf } from "./pieces.ts";
import { keptBlueprint } from "./prints.ts";
import { DEPOT, NONE } from "./tables.ts";
import type { Yard } from "./yard.ts";

/** The guild land's plots, by id: the plots a yard may hold and still be placed or moved. */
const GUILD_PLOTS = new Set(LAND.plots.map((p) => p.id));
const GUILD_YARD = LAND.plots.find((p) => p.id === YARD_PLOT);
/** Whether a land's yard plot is the guild land's in shape (a stamp of it), not a new yard's grown one. */
const guildYardOn = (land: Land): boolean => {
  const p = land.plots.find((q) => q.id === YARD_PLOT);
  return p !== undefined && p.w === GUILD_YARD?.w && p.h === GUILD_YARD.h && p.tiles === GUILD_YARD.tiles;
};

/** A yard placed, or why it cannot be. */
export type Placing = { readonly yard: Yard } | { readonly refused: string };

/** The plots a yard holds anything of: owns, has cleared, is clearing, or has smog on. */
function heldPlots(y: Yard): number[] {
  const smoggy = y.land.plots.flatMap((p) =>
    (y.smog.level[p.plot] ?? 0) > 0 || (y.smog.made[p.plot] ?? 0) > 0 ? [p.plot] : [],
  );
  return [...new Set([...y.plots, ...y.cleared, ...(y.clearing ? [y.clearing.plot] : []), ...smoggy])];
}

/** Whether tile `j` of `land` holds the same ground as tile `i` of `from`: what lies in it, the stream, a ford, a redwood. */
const sameGround = (from: Land, i: number, land: Land, j: number): boolean =>
  land.deposit[j] === from.deposit[i] &&
  land.water[j] === from.water[i] &&
  land.ford[j] === from.ford[i] &&
  (land.tree[j] ?? -1) >= 0 === (from.tree[i] ?? -1) >= 0;

/** Why tile `i` of `from`, on plot `p`, is not on the same plot and ground at (`x`, `z`) of `land`; or nothing. */
function tileRefusal(from: Land, i: number, land: Land, x: number, z: number): string | null {
  const plot = from.plots[from.plot[i] ?? NONE];
  const name = plot?.name ?? "";
  if (x < 0 || z < 0 || x >= land.w || z >= land.h) return `${name} has no tile at ${x}, ${z} on that land`;
  const j = z * land.w + x;
  if (land.plots[land.plot[j] ?? NONE]?.id !== plot?.id) return `${name} is not on that land at ${x}, ${z}`;
  return sameGround(from, i, land, j) ? null : `The ground of ${name} is not the same on that land at ${x}, ${z}`;
}

/** Why the tiles of the plots a yard owns do not all land, by `dx`, `dy`, on the same plot and ground of `land`; or nothing. */
function tilesRefusal(y: Yard, land: Land, dx: number, dy: number): string | null {
  const from = y.land;
  const owned = new Uint8Array(from.plots.length);
  for (const p of y.plots) owned[p] = 1;
  for (let i = 0; i < from.plot.length; i++) {
    if (owned[from.plot[i] ?? NONE] !== 1) continue;
    const why = tileRefusal(from, i, land, (i % from.w) + dx, Math.floor(i / from.w) + dy);
    if (why !== null) return why;
  }
  return null;
}

/** Why a plan of the whole yard would have a piece with no tile on `land`, by `dx`, `dy`; or nothing. */
function plansRefusal(y: Yard, land: Land, dx: number, dy: number): string | null {
  for (const b of y.blueprints) {
    // A plan of an outpost's whole yard is on that outpost's land, which the home's move leaves be.
    if (!b?.whole || b.site !== undefined) continue;
    const off = piecesOf(b.pieces).find(
      (p) => p.x + dx < 0 || p.y + dy < 0 || p.x + dx >= land.w || p.y + dy >= land.h,
    );
    if (off) return `A plan of the whole yard has a piece with no tile on that land, at ${off.x + dx}, ${off.y + dy}`;
  }
  return null;
}

/**
 * The ids of the plots a yard holds anything of (owns, has cleared, is clearing, or has smog on):
 * what it has reached, which a land of its own must have for it to be placed there (`placeOn`), and
 * which a site's land is made to hold (`packages/country`'s `homeRule`).
 */
export const reachedPlots = (y: Yard): string[] => heldPlots(y).flatMap((p) => y.land.plots[p]?.id ?? []);

/** A kept route of a home that moves: its ends at home on their docks' tiles on the new land (`tileOn`), its length the one given. */
function movedRoute(r: unknown, on: KeptLand, land: Land, length: number | undefined): unknown {
  if (typeof r !== "object" || r === null) return r;
  const kept: Record<string, unknown> = { ...r };
  const moved = (end: unknown, tile: unknown): unknown =>
    end === null && typeof tile === "number" ? tileOn(on, land, tile) : tile;
  return { ...kept, load: moved(kept.from, kept.load), drop: moved(kept.to, kept.drop), length: length ?? kept.length };
}

/** Why a yard cannot be placed on a land (`placeOn`), or nothing if it can. */
export function placeOnRefusal(y: Yard, land: Land): string | null {
  const own = heldPlots(y).find((p) => !GUILD_PLOTS.has(y.land.plots[p]?.id ?? ""));
  if (own !== undefined) return `The yard holds ${y.land.plots[own]?.name ?? "a plot"}, which is its site's own land`;
  const missing = heldPlots(y).find((p) => !land.plots.some((q) => q.id === y.land.plots[p]?.id));
  if (missing !== undefined) return `${y.land.plots[missing]?.name ?? "A plot"} is not on that land`;
  const [dx, dy] = [land.origin[0] - y.land.origin[0], land.origin[1] - y.land.origin[1]];
  return tilesRefusal(y, land, dx, dy) ?? plansRefusal(y, land, dx, dy);
}

/**
 * A yard set on a land of its own, from the guild land or from the land of its own it stands on
 * (`placeOnRefusal` says why one cannot be). A move takes nothing from a player: their outposts come
 * across untouched, and each cart route's end at home moves with its dock, its length the one given
 * in `lengths`, by the routes' order, which Leaf works out from the plan for the new site (the rules
 * never read the plan); its carts, what they carry and their timetable stay. A home is taken or moved
 * by its owner, there and watching: the yard is seen as it is placed (`seen`), so the minutes spent
 * choosing the site are never a time away (`awayOf`).
 */
export function placeOn(y: Yard, land: Land, lengths: readonly number[] = []): Placing {
  if (asMade(y) && !guildYardOn(land)) {
    const depot = land.depot[1] * land.w + land.depot[0];
    return readOnto(y, land, lengths, (_on, pieces) => pieces.map((p) => ({ ...p, tile: depot })));
  }
  const why =
    placeOnRefusal(y, land) ??
    (lengths.length < y.routes.length ? "Your cart routes' new lengths are not known" : null);
  if (why !== null) return { refused: why };
  return readOnto(y, land, lengths, (on, pieces) => piecesOn(on, land, pieces));
}

/**
 * Whether a yard is still as it was made on the guild land: never placed, holding no plot but the yard plot, with
 * nothing built but its depot, no plan of the whole yard, no cart route or outpost, and no redwood felled. Its first
 * home may be a new yard's land (`placeOn`), and nothing of it is lost: nothing stands on it but the depot.
 */
export function asMade(y: Yard): boolean {
  return (
    y.land.id === undefined &&
    reachedPlots(y).every((id) => id === YARD_PLOT) &&
    y.kind.every((k) => k === NONE || k === DEPOT) &&
    y.blueprints.every((b) => b?.whole !== true) &&
    y.routes.length === 0 &&
    y.outposts.length === 0 &&
    y.felled.every((f) => f === 0)
  );
}

/** A yard read onto `land` from its kept record, as a kept yard is (`vouch`), its pieces where `moved` sets them. */
function readOnto(
  y: Yard,
  land: Land,
  lengths: readonly number[],
  moved: (on: KeptLand, pieces: readonly KeptPiece[]) => KeptPiece[],
): Placing {
  const raw: unknown = JSON.parse(encode(y));
  const on = keptLandOf(y.land);
  if (typeof raw !== "object" || raw === null || Array.isArray(raw) || !("cells" in raw))
    return { refused: "That yard cannot be kept" };
  const rec: Record<string, unknown> = { ...raw };
  const bytes = typeof rec.cells === "string" ? fromBase64(rec.cells) : null;
  const pieces = bytes ? unpackCells(bytes, on.w * on.h) : null;
  if (!Array.isArray(pieces)) return { refused: "That yard cannot be kept" };
  const prints = (Array.isArray(rec.blueprints) ? rec.blueprints : []).map(keptBlueprint);
  if (Array.isArray(rec.routes)) rec.routes = rec.routes.map((r: unknown, k) => movedRoute(r, on, land, lengths[k]));
  // The outposts come across untouched, each read back on its own land.
  const lands: Lands = new Map(y.outposts.map((o) => [o.land.id ?? "", o.land]));
  const placed = vouch(rec, moved(on, pieces), prints, land, on, lands);
  if (placed === null) return { refused: "That yard cannot be kept" };
  placed.seen = here(placed);
  return { yard: placed };
}
