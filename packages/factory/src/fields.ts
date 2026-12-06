/**
 * What commands carry, as the wire has it: the fields many share, read off it with every one
 * checked, and the pieces and legs of a run read off it and written back onto it by name.
 */
import { isDir } from "./build.ts";
import { isStart } from "./clearing.ts";
import type { ActOf } from "./commands.ts";
import { isPlotId, SIDE_MOST, XY_MOST } from "./land.ts";
import { keptOf, type Piece } from "./pieces.ts";
import type { Raise } from "./raised.ts";
import { type Leg, legKind, legSpan } from "./route.ts";
import {
  BELT,
  BLUEPRINTS_MOST,
  FIXED,
  goalNamed,
  type Item,
  itemName,
  itemNamed,
  kindName,
  kindNamed,
  SPAN_MOST,
  TOP,
  TUNNEL,
} from "./tables.ts";

/** A tile a command names. */
export interface At {
  readonly x: number;
  readonly y: number;
}

export const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
export const whole = (v: unknown, most: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= most;
/** The most tiles a command may name, and one past the highest tile: every tile of the largest land (`SIDE_MOST`). */
export const TILES = SIDE_MOST * SIDE_MOST;
/** A grade off the wire: 1 when it is not said. */
export const gradeOf = (v: unknown): number | null => (v === undefined ? 1 : whole(v, TOP) && v >= 1 ? v : null);

/** A piece read off the wire (or out of a kept record), every field checked, on a tile up to (`mx`, `my`); or nothing. */
export function readPiece(v: unknown, mx = XY_MOST, my = XY_MOST): Piece | null {
  if (!isRecord(v)) return null;
  const k = kindNamed(v.kind);
  if (k === null || FIXED[k] === 1 || !isDir(v.dir)) return null;
  if (!whole(v.x, mx) || !whole(v.y, my) || !whole(v.span, SPAN_MOST)) return null;
  const recipe = itemNamed(v.recipe);
  return { kind: k, x: v.x, y: v.y, dir: v.dir, span: v.span, ...keptOf({ ...v, recipe: recipe ?? undefined }, k) };
}

/**
 * A leg of a run read off the wire: a belt, or a tunnel; where it goes, which way, for a tunnel how
 * far under, and at what grade. A belt that passes under is no leg; whatever else is on one is let be.
 */
export function readLeg(v: unknown): Leg | null {
  if (!isRecord(v)) return null;
  const k = kindNamed(v.kind);
  if ((k !== BELT && k !== TUNNEL) || !isDir(v.dir) || !whole(v.x, XY_MOST) || !whole(v.y, XY_MOST)) return null;
  if (!whole(v.span, k === TUNNEL ? SPAN_MOST : 0)) return null;
  const grade = gradeOf(v.grade);
  if (grade === null) return null;
  const laid = { x: v.x, y: v.y, dir: v.dir, grade };
  return k === TUNNEL ? { tunnel: true, ...laid, span: v.span } : { tunnel: false, ...laid };
}

export function listOf<T>(v: unknown, most: number, read: (v: unknown) => T | null): T[] | null {
  if (!Array.isArray(v) || v.length > most) return null;
  const pieces = v.map(read).filter((p) => p !== null);
  return pieces.length === v.length ? pieces : null;
}

/**
 * A command read with what a launch pad's card showed it set to, by what its rocket counts as (`was`,
 * on the recipe command), where it says: null for a `was` that names no thing, or no command.
 */
export function withWas<A extends object>(
  a: A | null,
  v: Record<string, unknown>,
): (A & { readonly was?: Item }) | null {
  if (a === null || v.was === undefined) return a;
  const was = itemNamed(v.was);
  return was === null ? null : { ...a, was };
}

/** The fields many commands share, read once off the wire: a tile, a thing (or null for none), tiles, a blueprint's place, and a price shown. */
export interface Fields {
  readonly spot: At | null;
  readonly item: Item | null | undefined;
  readonly tiles: readonly number[] | null;
  readonly slot: number | null;
  /** One piece raised from its card (`raised.ts`): as said, nothing when no grade is said, or null for one that does not read. */
  readonly raise: { readonly raise?: Raise } | null;
  /** The price the player was shown, in whole Coins, or null for none. */
  readonly price: number | null;
}
export function fieldsOf(v: Record<string, unknown>): Fields {
  return {
    spot: whole(v.x, XY_MOST) && whole(v.y, XY_MOST) ? { x: v.x, y: v.y } : null,
    item: v.item === null ? null : (itemNamed(v.item) ?? undefined),
    tiles:
      Array.isArray(v.tiles) && v.tiles.length <= TILES && v.tiles.every((t): t is number => whole(t, TILES - 1))
        ? v.tiles
        : null,
    slot: whole(v.slot, BLUEPRINTS_MOST - 1) ? v.slot : null,
    raise: v.grade === undefined ? {} : raiseOf(v),
    price: whole(v.price, Number.MAX_SAFE_INTEGER) ? v.price : null,
  };
}
/** The grade raised to, and the kind and grade the piece was seen at, all said, or null. */
function raiseOf(v: Record<string, unknown>): { readonly raise: Raise } | null {
  const [grade, kind] = [gradeOf(v.grade), kindNamed(v.kind)];
  const from = whole(v.from, TOP) && v.from >= 1 ? v.from : null;
  return grade === null || kind === null || from === null ? null : { raise: { kind, from, grade } };
}

/** A piece as the wire names it: its kind, and what it is set to make. */
export const named = (p: Piece): Record<string, unknown> => ({
  ...p,
  kind: kindName(p.kind),
  ...(p.recipe === undefined ? {} : { recipe: itemName(p.recipe) }),
});

/** A leg of a run as the wire names it: its kind, and nothing but what a leg holds; a belt's span, as a piece's, is 0. */
export const legOnWire = (l: Leg): Record<string, unknown> => ({
  kind: kindName(legKind(l)),
  x: l.x,
  y: l.y,
  dir: l.dir,
  span: legSpan(l),
  ...(l.grade === 1 ? {} : { grade: l.grade }),
});

/** A command that names a node, read off the wire by the node's id. */
export function nodeOf<D extends "take" | "queue" | "unqueue">(v: Record<string, unknown>, name: D): ActOf<D> | null {
  const g = goalNamed(v.node);
  return g === null ? null : { do: name, node: g };
}
/** A command that names a piece of research, read off the wire by its id. */
export function researchOf<D extends "study" | "unstudy">(v: Record<string, unknown>, name: D): ActOf<D> | null {
  const g = goalNamed(v.research);
  return g === null ? null : { do: name, research: g };
}
/** A command that names a standing order, read off the wire by its number. */
export function orderOf<D extends "swap" | "handOver">(v: Record<string, unknown>, name: D): ActOf<D> | null {
  return whole(v.order, 1e9) ? { do: name, order: v.order } : null;
}
/**
 * A hand-over read off the wire: its order, and whether the page sent it by itself (`auto`, true or
 * false, or not said; false is as not said). Anything else for `auto` is no command.
 */
export function handOverOf(v: Record<string, unknown>): ActOf<"handOver"> | null {
  const a = orderOf(v, "handOver");
  if (!a || (v.auto !== undefined && typeof v.auto !== "boolean")) return null;
  return v.auto === true ? { ...a, auto: true } : a;
}
/** A hand-over as the wire has it: marked only when the page sent it by itself. */
export const writeHandOver = (a: ActOf<"handOver">): Record<string, unknown> => ({
  order: a.order,
  ...(a.auto ? { auto: true } : {}),
});

/** A tile's coordinates as written on the wire. */
export const spot = ({ x, y }: At): Record<string, unknown> => ({ x, y });

/** Reads a tile and a thing (or none), for a command that sets a thing on a piece. */
export const itemAt =
  <D extends "recipe" | "sort" | "tipOut">(name: D) =>
  (_v: Record<string, unknown>, f: Fields): ActOf<D> | null =>
    f.spot && f.item !== undefined ? { do: name, ...f.spot, item: f.item } : null;

export const writeItem = (a: At & { readonly item: Item | null }): Record<string, unknown> => ({
  item: a.item === null ? null : itemName(a.item),
  ...spot(a),
});

/** Reads a command for one clearing: its plot, and its name (`start`). */
export const oneClearing =
  <D extends "handClearing" | "stopClearing">(name: D) =>
  (v: Record<string, unknown>): ActOf<D> | null => {
    return isPlotId(v.plot) && isStart(v.start) ? { do: name, plot: v.plot, start: v.start } : null;
  };

export const writeClearing = (a: { readonly plot: string; readonly start: string }): Record<string, unknown> => ({
  plot: a.plot,
  start: a.start,
});
