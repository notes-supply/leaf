/**
 * The commands that set a sorter (`kinds/sorter.ts`), each an entry of the command table
 * (`COMMANDS`, `commands.ts`) kept here. Each is refused `not_a_sorter` on a tile with no sorter.
 */
import { setSide, setSort, setSortBut, setSortPass } from "./build.ts";
import type { Spec } from "./commands.ts";
import { done } from "./did.ts";
import { type At, itemAt, spot, writeItem } from "./fields.ts";
import type { Item } from "./tables.ts";

/** What each of them carries, by its name. */
export interface SorterCarries {
  sort: At & { readonly item: Item | null };
  side: At & { readonly right: boolean };
  /** `but`: everything but the thing it is set to goes to its side; without, that thing alone. */
  sortBut: At & { readonly but: boolean };
  sortPass: At & { readonly pass: boolean };
}

const NO_SORTER = "There is no sorter there";

/** The sorter's commands, by name, in the table's order. */
export const SORTER_COMMANDS: { readonly [D in keyof SorterCarries]: Spec<D> } = {
  sort: {
    refused: "not_a_sorter",
    read: itemAt("sort"),
    write: writeItem,
    act: (y, a, _coins, no) => (setSort(y, a.x, a.y, a.item) ? done() : no(NO_SORTER)),
  },
  side: {
    refused: "not_a_sorter",
    read: (v, f) => (f.spot && typeof v.right === "boolean" ? { do: "side", right: v.right, ...f.spot } : null),
    write: (a) => ({ right: a.right, ...spot(a) }),
    act: (y, a, _coins, no) => (setSide(y, a.x, a.y, a.right) ? done() : no(NO_SORTER)),
  },
  sortBut: {
    refused: "not_a_sorter",
    read: (v, f) => (f.spot && typeof v.but === "boolean" ? { do: "sortBut", but: v.but, ...f.spot } : null),
    write: (a) => ({ but: a.but, ...spot(a) }),
    act: (y, a, _coins, no) => (setSortBut(y, a.x, a.y, a.but) ? done() : no(NO_SORTER)),
  },
  sortPass: {
    refused: "not_a_sorter",
    read: (v, f) => (f.spot && typeof v.pass === "boolean" ? { do: "sortPass", pass: v.pass, ...f.spot } : null),
    write: (a) => ({ pass: a.pass, ...spot(a) }),
    act: (y, a, _coins, no) => (setSortPass(y, a.x, a.y, a.pass) ? done() : no(NO_SORTER)),
  },
};
