/**
 * A card's Upgrade: the grade command for the one piece the card is of (`{ do: "upgrade", tiles,
 * grade, kind, from, price }`). It names the piece as the card saw it, its kind and the grade it stood
 * at, so that when something else has been set there since (by another tab, or a command before it in
 * the same batch), it is refused rather than raising what is there now. Upgrade on a marked area, or
 * the whole yard, raises whatever stands there, and names nothing.
 *
 * Every Upgrade says the price the player was shown for all of it, as buying a plot and felling a
 * redwood do, and is refused if the price now is another: what stands there may have changed in a way
 * the names do not tell (a longer tunnel of the same kind and grade), or more may stand in the area.
 */
import { coinsText } from "@sequoia-leaf/core";

import { priceAt, type Spent } from "./build.ts";
import { piecesAt, upgrade, upgradePrice } from "./pieces.ts";
import { highest, isGraded, isKind, type Kind, KIND_INFO, kindName, NONE } from "./tables.ts";
import { numeral } from "./unlocks.ts";
import type { Yard } from "./yard.ts";

/** One piece raised from its card: the kind and grade it was seen at, and the grade it is raised to. */
export interface Raise {
  readonly kind: Kind;
  readonly from: number;
  readonly grade: number;
  readonly joined?: number;
}

export function cardRaise(y: Yard, i: number): { raise: Raise; price: number } | null {
  const kind = y.kind[i] ?? NONE;
  if (!isKind(kind) || !isGraded(kind)) return null;
  const g = y.joined.get(i);
  const from = g
    ? g.tiles.reduce((min, t) => Math.min(min, y.grade[t] ?? 0), highest(y.open, kind))
    : (y.grade[i] ?? 0);
  if (!from || from >= highest(y.open, kind)) return null;
  const grade = from + 1;
  const price = g ? upgradePrice(y, [i], "next") : priceAt(y, kind, i % y.land.w, Math.floor(i / y.land.w), grade);
  return { raise: { kind, from, grade, ...(g ? { joined: g.tiles.length } : {}) }, price };
}

/** A card's Raise as the wire has it: the grade raised to, and the kind (by name) and grade the piece was seen at. */
export const raiseWire = (r: Raise | undefined) => r && { ...r, kind: kindName(r.kind) };

/** "a Study". */
const named = (k: Kind): string => {
  const name = KIND_INFO[k]?.name ?? "";
  return `${/^[AEIOU]/.test(name) ? "an" : "a"} ${name}`;
};

/** Why the piece on some tiles is no longer the one its card was of, or null while it is. */
function changedSince(y: Yard, tiles: readonly number[], r: Raise): string | null {
  const tile = tiles[0] ?? -1;
  if (r.joined !== undefined || y.joined.has(tile)) {
    const now = tiles.length === 1 ? cardRaise(y, tile)?.raise : null;
    return now && now.joined === r.joined && now.kind === r.kind && now.from === r.from && now.grade === r.grade
      ? null
      : "The building has changed since";
  }
  const [p, more] = piecesAt(y, tiles);
  if (!p || more) return "It has changed since: nothing stands there now.";
  if (p.kind !== r.kind) return `It has changed since: it is now ${named(p.kind)}.`;
  const grade = p.grade ?? 1;
  return grade === r.from ? null : `It has changed since: it is now at grade ${numeral(grade)}.`;
}

/**
 * Why raising what stands on some tiles (to `to`) would not cost `shown`, the price the player was
 * shown, or null if it would. Where nothing can be raised, raising says so itself.
 */
function priceChanged(y: Yard, tiles: readonly number[], shown: number, to?: number | "next"): string | null {
  const now = upgradePrice(y, tiles, to);
  return now === 0 || now === shown ? null : `The price has changed: it is now ${coinsText(now)}`;
}

/**
 * The grade command: raises what stands on some tiles, or with a card's Raise, that one piece if it
 * is still the one the card was of; either at the price the player was shown (`shown`), or not at all.
 */
export function upgradeAs(y: Yard, tiles: readonly number[], shown: number, coins: number, r?: Raise): Spent {
  const to = r?.joined ? "next" : r?.grade;
  const why = (r ? changedSince(y, tiles, r) : null) ?? priceChanged(y, tiles, shown, to);
  return why === null ? upgrade(y, tiles, coins, to) : { ok: false, why };
}
