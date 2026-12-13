/**
 * The commands that keep designs (`designs.ts`), each an entry of the command table (`COMMANDS`,
 * `commands.ts`) kept here: saving the pieces marked as a design, measured as it is kept, and forgetting
 * one by its number. Neither moves Coins or keeps an Undo entry; neither touches a tile.
 */
import type { Spec } from "./commands.ts";
import { forgetDesign, saveDesign } from "./designs.ts";
import { done, doneUnless } from "./did.ts";
import { tilesOnWire } from "./fields.ts";

/** What each of them carries, by its name. */
export interface DesignCarries {
  /** The tiles of the pieces to keep as one design. */
  saveDesign: { readonly tiles: readonly number[] };
  /** The design's number (`Design.id`). */
  forgetDesign: { readonly design: number };
}

const isId = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 1e9;

/** The designs' commands, by name, in the table's order. */
export const DESIGN_COMMANDS: { readonly [D in keyof DesignCarries]: Spec<D> } = {
  saveDesign: {
    refused: "cannot_save_design",
    read: (_v, f) => (f.tiles && f.tiles.length > 0 ? { do: "saveDesign", tiles: f.tiles } : null),
    write: (a) => ({ tiles: tilesOnWire(a.tiles) }),
    act: (y, a, _coins, no) => doneUnless(saveDesign(y, a.tiles), no),
  },
  forgetDesign: {
    refused: "no_design",
    read: (v) => (isId(v.design) ? { do: "forgetDesign", design: v.design } : null),
    write: (a) => ({ design: a.design }),
    act: (y, a, _coins, no) => (forgetDesign(y, a.design) ? done() : no("There is no such design")),
  },
};
