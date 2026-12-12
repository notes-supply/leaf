/**
 * Placing a yard (`place` there: `placeOn` here, as `place` is a piece's): a yard set on a land laid round what it has
 * built (`packages/country`), from the guild land or from the land it stands on. Every tile the yard keeps (its pieces
 * and what they hold, belts and what rides them, tunnels, power, the redwoods it felled, its plans) keeps its offset from
 * the land's origin, which the new land sets so nothing moves; the land under them carries the same ground. The plots
 * it owns there and the smog on each are the new land's (`Holds`), by id. Nothing else of it changes, but what Undo would
 * undo, which never outlives the land it was made on (`stampOf`).
 */
import { fromBase64 } from "./bytes.ts";
import { unpackCells } from "./cells.ts";
import type { KeptPiece } from "./cells.ts";
import { here } from "./clock.ts";
import { encode, vouch } from "./codec.ts";
import { type KeptLand, keptLandOf, type Lands, piecesOn, tileOn } from "./keptland.ts";
import type { Land } from "./land.ts";
import { keptBlueprint } from "./prints.ts";
import { gradeOf, isItem, isKind, MILLI, price, SPANS } from "./tables.ts";
import type { Yard } from "./yard.ts";

/** Pieces of a kind a placing gave back to their player, the land not holding them where they stood (12-10). */
export interface Returned {
  readonly kind: number;
  readonly count: number;
}

/** A yard placed, with the pieces given back, or why it cannot be. */
export type Placing = { readonly yard: Yard; readonly returned?: readonly Returned[] } | { readonly refused: string };

/** The plots a yard holds anything of: owns, has cleared, is clearing, or has smog on. */
function heldPlots(y: Yard): number[] {
  const smoggy = y.land.plots.flatMap((p) =>
    (y.smog.level[p.plot] ?? 0) > 0 || (y.smog.made[p.plot] ?? 0) > 0 ? [p.plot] : [],
  );
  return [...new Set([...y.plots, ...y.cleared, ...(y.clearing ? [y.clearing.plot] : []), ...smoggy])];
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

/**
 * What a yard keeps on a land laid round it: each plot it holds anything of on the land it leaves, by id, as the plot of
 * the new land that carries it on, by id (`ids`): owned, cleared, being cleared and its smog go with it. One the new land
 * has none for is let go of, and what its clearing had been given goes to the depot.
 */
export interface Holds {
  readonly ids: Readonly<Record<string, string>>;
}

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** How a placing treats the yard's last look at it: a move by its owner, watching (`now`), or one done for them (`kept`). */
export type Seen = "now" | "kept";

/**
 * A yard set on a land laid round what it built, holding there what `holds` says; or, with no `holds`, on a land that has
 * the plots it holds by their ids, keeping them as it kept them (owned, cleared, being cleared, smog). A move takes
 * nothing from a player: their outposts come across untouched, and each cart route's end at home moves with its dock,
 * its length the one given in `lengths`, by the routes' order, which Leaf works out from the plan for the new site (the
 * rules never read the plan); its carts, what they carry and their timetable stay. A piece the land cannot stand where it
 * stood is given back in full (`givenBack`), never lost. A home taken or moved by its owner, there and watching, has the
 * yard seen as it is placed (`seen` "now"), so the minutes spent choosing the site are never a time away (`awayOf`); one
 * laid again for its owner (`seen` "kept") keeps when they last looked, so their time away is what it was.
 */
export function placeOn(
  y: Yard,
  land: Land,
  holds: Holds | null = null,
  lengths: readonly number[] = [],
  seen: Seen = "now",
): Placing {
  if (lengths.length < y.routes.length) return { refused: "Your cart routes' new lengths are not known" };
  // Kept by id, every plot it holds anything of must be on the land, or what it holds there would be lost.
  const missing =
    holds === null ? heldPlots(y).find((p) => !land.plots.some((q) => q.id === y.land.plots[p]?.id)) : undefined;
  if (missing !== undefined) return { refused: `${y.land.plots[missing]?.name ?? "A plot"} is not on that land` };
  const read = readOnto(y, land, lengths, holds, (on, pieces) => piecesOn(on, land, pieces));
  if ("refused" in read) return read;
  const placed = read.yard;
  if (seen === "now") placed.seen = here(placed);
  // A clearing under way on a plot the new land has none for: what it had been given, to the depot.
  if (y.clearing !== null && placed.clearing === null)
    y.clearing.filled.forEach((n, thing) => (placed.depot[thing] = (placed.depot[thing] ?? 0) + n));
  return { yard: placed, returned: givenBack(placed, read.kept) };
}

/**
 * Gives back in full, as taking a piece up does (`remove`), each piece the land could not stand where it stood (its far
 * mouth comes with a tunnel): the yard has been paid what it cost (`vouch`), one it had to hand goes back to hand with
 * what its grade cost past the first, and what it held goes to the depot. Says how many of each kind came back.
 */
function givenBack(y: Yard, kept: readonly KeptPiece[]): Returned[] {
  const back = new Map<number, number>();
  for (const o of kept) {
    if (!isKind(o.kind) || (SPANS[o.kind] === 1 && (o.span ?? 0) < 0)) continue;
    if (o.tile >= 0 && y.kind[o.tile] === o.kind) continue;
    back.set(o.kind, (back.get(o.kind) ?? 0) + 1);
    if (o.free === true) {
      y.spare[o.kind] = (y.spare[o.kind] ?? 0) + 1;
      y.till += (price(o.kind, Math.max(1, o.grade ?? 1), o.span ?? 0) - price(o.kind, gradeOf(o.kind))) * MILLI;
    }
    for (const thing of [o.item, o.out, o.also, o.more])
      if (thing !== undefined && isItem(thing)) y.depot[thing] = (y.depot[thing] ?? 0) + 1;
    for (const [thing, n] of o.held ?? []) if (isItem(thing)) y.depot[thing] = (y.depot[thing] ?? 0) + n;
  }
  return [...back].map(([kind, count]) => ({ kind, count }));
}

/** A yard read onto `land` from its kept record, as a kept yard is (`vouch`), its plots as `holds` says, its pieces where `moved` sets them. */
function readOnto(
  y: Yard,
  land: Land,
  lengths: readonly number[],
  holds: Holds | null,
  moved: (on: KeptLand, pieces: readonly KeptPiece[]) => KeptPiece[],
): { readonly yard: Yard; readonly kept: readonly KeptPiece[] } | { readonly refused: string } {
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
  // Each plot it holds by the id of the new land's plot that carries it on; those it has none for let go.
  if (holds !== null) {
    const to = (id: unknown): string | undefined => (typeof id === "string" ? holds.ids[id] : undefined);
    const ids = (v: unknown): string[] => (Array.isArray(v) ? v.flatMap((id) => to(id) ?? []) : []);
    rec.plots = ids(rec.plots);
    rec.cleared = ids(rec.cleared);
    const clearing = rec.clearing;
    const plot = isRec(clearing) ? to(clearing.plot) : undefined;
    if (isRec(clearing) && plot !== undefined) rec.clearing = { ...clearing, plot };
    else delete rec.clearing;
    const smog = typeof rec.smog === "object" && rec.smog !== null ? Object.entries(rec.smog) : [];
    rec.smog = Object.fromEntries(smog.flatMap(([id, v]) => (to(id) === undefined ? [] : [[to(id), v]])));
  }
  // The outposts come across untouched, each read back on its own land.
  const lands: Lands = new Map(y.outposts.map((o) => [o.land.id ?? "", o.land]));
  const kept = moved(on, pieces);
  const placed = vouch(rec, kept, prints, land, on, lands);
  if (placed === null) return { refused: "That yard cannot be kept" };
  return { yard: placed, kept };
}
