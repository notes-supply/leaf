/**
 * Where critters stand while a match is watched. Each side has its own ground, this player's at the left, and
 * each critter a place there for the whole fight. A side stands in files of up to three, one file behind
 * another from the middle of the stage outward: those the fight seats in front fill the files nearest the
 * middle, those it seats at the back start a file of their own behind them. The middle one of a file stands a
 * step forward, so no three stand in a line. Every place is on the way through the habitat or at its edge,
 * where feet can stand in each of them. The board the fight was fought on is not shown: it packs a melee into
 * one clump.
 */
import { PLACES } from "@sequoia-leaf/critters/places.ts";
import type { Match } from "@sequoia-leaf/critters/shapes.ts";
import type { Pt, Rect } from "@sequoia-leaf/kit/util.ts";
import type { Unit } from "@sequoia-leaf/raid/fight/types.ts";

import type { Ask } from "./stage.ts";

/** Where the fight seats a critter, as the stage shows it: its side, its file from the middle out, and which of that file it is. */
export interface Placing {
  readonly side: 0 | 1;
  readonly file: number;
  readonly lane: number;
  /** How many stand in its file. */
  readonly of: number;
  readonly row: "front" | "back";
}

/** How many stand in one file. */
export const FILE = 3;
// How far from the middle of the stage each file stands, as a share of its free width: a party of 6 has at most 3.
const FROM_MIDDLE = [0.17, 0.3, 0.43] as const;
// In pixels of the art: how far apart two of a file stand in depth, and how far forward its middle one stands.
const BETWEEN = 9;
const FORWARD = 8;

// A side's seats 0 to 6 are its front row and 21 to 27 its back, each from one edge of the board to the other.
const rowOf = (seat: number): Placing["row"] => (seat < 7 ? "front" : "back");

/** The place of every critter the fight began with. One called up later has none: it stands at a `spareSpot`. */
export function placesOf(units: readonly Pick<Unit, "id" | "side" | "seat" | "summoned">[]): Map<number, Placing> {
  const places = new Map<number, Placing>();
  for (const side of [0, 1] as const) {
    const of = (row: Placing["row"]) =>
      units
        .filter((u) => !u.summoned && u.side === side && rowOf(u.seat) === row)
        .toSorted((a, b) => (a.seat % 7) - (b.seat % 7));
    const files: { row: Placing["row"]; ids: number[] }[] = [];
    for (const row of ["front", "back"] as const) {
      const there = of(row);
      for (let n = 0; n < there.length; n += FILE) files.push({ row, ids: there.slice(n, n + FILE).map((u) => u.id) });
    }
    for (const [file, f] of files.entries())
      for (const [lane, id] of f.ids.entries()) places.set(id, { side, file, lane, of: f.ids.length, row: f.row });
  }
  return places;
}

/** A place on the stage, in pixels of the art: `free` is the part of the stage nothing lies over, `feet` where feet stand on the way. */
export function spotOf(p: Placing, free: Rect, feet: number): Pt {
  const middle = p.of === FILE && p.lane === 1;
  const out = (FROM_MIDDLE[p.file] ?? 0.43) * free.w - (middle ? FORWARD : 0);
  return {
    x: Math.round(free.x + free.w / 2 + (p.side === 0 ? -out : out)),
    y: Math.round(feet - 1 + (p.lane - (p.of - 1) / 2) * BETWEEN),
  };
}

/** Where the `n`th critter called up in a fight stands: behind its side's last file. */
export const spareSpot = (side: 0 | 1, n: number, free: Rect, feet: number): Pt => ({
  x: Math.round(free.x + free.w / 2 + (side === 0 ? -1 : 1) * 0.47 * free.w),
  y: Math.round(feet - 1 + ((n % FILE) - 1) * BETWEEN),
});

/**
 * A match's scene: played on one of the walks' places, the same each time it is watched, here or in its Discord clip,
 * with whoever `stand` puts on it.
 */
export const matchScene = (m: Pick<Match, "at" | "seed">, stand: () => void): Extract<Ask, { at: "fight" }> => ({
  at: "fight",
  habitat: PLACES[m.seed % PLACES.length]?.habitat ?? "woods",
  key: `${m.at} ${m.seed}`,
  seed: m.seed,
  stand,
});
