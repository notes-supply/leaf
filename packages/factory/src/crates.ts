/**
 * The commands that set a crate (`kinds/crate.ts`), each an entry of the command table (`COMMANDS`,
 * `commands.ts`) kept here: shut or open, and the most it holds (`kinds/cratesize.ts`). Each is
 * refused `not_a_crate` on a tile with no crate.
 */
import { setCrateHolds, setOpen } from "./build.ts";
import type { Spec } from "./commands.ts";
import { CRATE_SIZES } from "./content/crates.ts";
import { done } from "./did.ts";
import { type At, spot, whole } from "./fields.ts";

/** What each of them carries, by its name. */
export interface CrateCarries {
  crate: At & { readonly open: boolean };
  /** `most`: one of the sizes a crate may hold at most (`CRATE_SIZES`), or null for all a crate holds. */
  crateHolds: At & { readonly most: number | null };
}

const NO_CRATE = "There is no crate there";
/** The most a command may name: past it, a number no size could be. */
const MOST_NAMED = 1 << 20;

/** The crate's commands, by name, in the table's order. */
export const CRATE_COMMANDS: { readonly [D in keyof CrateCarries]: Spec<D> } = {
  crate: {
    refused: "not_a_crate",
    read: (v, f) => (f.spot && typeof v.open === "boolean" ? { do: "crate", open: v.open, ...f.spot } : null),
    write: (a) => ({ open: a.open, ...spot(a) }),
    act: (y, a, _coins, no) => (setOpen(y, a.x, a.y, a.open) ? done() : no(NO_CRATE)),
  },
  crateHolds: {
    refused: "not_a_crate",
    read: (v, f) =>
      f.spot && (v.most === null || whole(v.most, MOST_NAMED)) ? { do: "crateHolds", most: v.most, ...f.spot } : null,
    write: (a) => ({ most: a.most, ...spot(a) }),
    act: (y, a, _coins, no) => {
      if (a.most !== null && !CRATE_SIZES.includes(a.most)) return no("A crate cannot be set to hold that many");
      return setCrateHolds(y, a.x, a.y, a.most) ? done() : no(NO_CRATE);
    },
  },
};
