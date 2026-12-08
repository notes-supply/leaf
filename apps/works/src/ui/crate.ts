/**
 * A crate's own part of its card: the choice of how many items it holds at most, one of the sizes
 * below what every crate of the yard holds (`CRATE_SIZES`), or all of that, so that a crate can be a
 * small buffer on a line.
 */
import { CRATE, CRATE_SIZES, crateHolds, type Kind, sizeOfByte, type Yard } from "@sequoia-leaf/factory";
import type { Block } from "@sequoia-leaf/kit/card.ts";
import { choices } from "@sequoia-leaf/kit/choices.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { num } from "@sequoia-leaf/kit/say.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";

/** What a crate's size is drawn from: the size it is told (null for all), what every crate holds, and whether it is a visit. */
export interface CratePrint {
  readonly size: { readonly told: number | null; readonly all: number } | null;
  readonly visiting: boolean;
}

/** A crate's size for its card: what it is told, as the rules hold it, and what every crate of the yard holds; null for any other piece. */
export const sizePrint = (y: Yard, i: number, k: Kind): CratePrint["size"] =>
  k === CRATE ? { told: sizeOfByte(y.set[i] ?? 0), all: y.open.crate } : null;

/**
 * Whether a crate on a tile draws as a small one: a crate there told a size below what every crate
 * holds, or every crate holds 32 or fewer. A crate in hand is drawn on whatever tile it is aimed at,
 * whose `set` is a crate's size only where a crate stands.
 */
export const smallCrate = (y: Yard, i: number): boolean =>
  (y.kind[i] === CRATE && crateHolds(y, i) < y.open.crate) || y.open.crate <= 32;

/**
 * The choice of how many items it holds at most: each size below what every crate holds, then All,
 * which is that (`crateHolds`, which says whether it was done; refused, the choice goes back). None
 * on a visit, or while every crate holds no more than the smallest size. The card says how many All
 * is ("Holds, of 4,096"), which keeps the row short enough for five choices on a phone.
 */
export function crateBlocks(p: CratePrint, setSize: (most: number | null) => boolean): Block[] {
  const s = p.size;
  if (p.visiting || s === null) return [];
  const sizes = CRATE_SIZES.filter((n) => n < s.all);
  if (sizes.length === 0) return [];
  const chosen = s.told !== null && s.told < s.all ? String(s.told) : "all";
  const row = choices([...sizes.map((n) => ({ id: String(n), name: num(n) })), { id: "all", name: "All" }], {
    kind: "radio",
    name: "Holds at most",
    chosen,
    look: "sm",
    choose: (id) => {
      if (setSize(id === "all" ? null : Number(id))) {
        sfx.tap();
        return;
      }
      row.select(chosen);
      row.focus();
    },
  });
  return [{ title: "Holds at most", body: el("div", "crate-size", {}, row.el) }];
}
