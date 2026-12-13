/**
 * The commands that keep designs (`designs.ts`), each an entry of the command table (`COMMANDS`,
 * `commands.ts`) kept here: saving the pieces marked as a design, measured as it is kept, and forgetting
 * one by its number, neither moving Coins nor touching a tile; and a box made to do another design, which pays
 * or gives back the difference and forgets Undo's history, as setting what a machine makes does.
 */
import { swapBox } from "./boxes.ts";
import type { Spec } from "./commands.ts";
import { DESIGN_ID_MOST } from "./content/machines.ts";
import { forgetDesign, packedLayout, saveDesignWhy } from "./designs.ts";
import { done, doneUnless, priced } from "./did.ts";
import { type At, spot, tilesOnWire } from "./fields.ts";
import { readInterior, saveInterior } from "./interior.ts";
import type { Piece } from "./pieces.ts";
import { REASON } from "./reasons.ts";

/** What each of them carries, by its name. */
export interface DesignCarries {
  /** Only the layout leaves a workshop, including its input and output hatches. */
  saveInterior: { readonly layout: readonly Piece[]; readonly tall: boolean };
  /** The tiles of the pieces to keep as one design. */
  saveDesign: { readonly tiles: readonly number[] };
  /** The design's number (`Design.id`): not while boxes of it stand. */
  forgetDesign: { readonly design: number };
  /** The box on a tile made to do another design, by its number, paying or getting back the difference (`boxes.ts`). */
  swapBox: At & { readonly design: number };
}

const isId = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= DESIGN_ID_MOST;

/** The designs' commands, by name, in the table's order. */
export const DESIGN_COMMANDS: { readonly [D in keyof DesignCarries]: Spec<D> } = {
  saveInterior: {
    refused: "cannot_save_design",
    read: (v) => {
      const layout = readInterior(v);
      return layout && typeof v.tall === "boolean" ? { do: "saveInterior", layout, tall: v.tall } : null;
    },
    write: (a) => ({ ...packedLayout(a.layout), tall: a.tall }),
    act: (y, a, _coins, no) => doneUnless(saveInterior(y, a.layout, a.tall), no),
  },
  saveDesign: {
    refused: "cannot_save_design",
    read: (_v, f) => (f.tiles && f.tiles.length > 0 ? { do: "saveDesign", tiles: f.tiles } : null),
    write: (a) => ({ tiles: tilesOnWire(a.tiles) }),
    act: (y, a, _coins, no) => {
      const why = saveDesignWhy(y, a.tiles);
      return why === null ? done() : { ...no(why.why), ...(why.tile === null ? {} : { tile: why.tile }) };
    },
  },
  forgetDesign: {
    refused: "no_design",
    read: (v) => (isId(v.design) ? { do: "forgetDesign", design: v.design } : null),
    write: (a) => ({ design: a.design }),
    act: (y, a, _coins, no) => doneUnless(forgetDesign(y, a.design), no),
  },
  swapBox: {
    refused: "cannot_swap_box",
    read: (v, f) => (f.spot && isId(v.design) ? { do: "swapBox", design: v.design, ...f.spot } : null),
    write: (a) => ({ ...spot(a), design: a.design }),
    act: (y, a, coins, no) => {
      const did = swapBox(y, a.x, a.y, a.design, coins);
      return did.ok ? done(priced(y, did.cost, REASON.build, REASON.remove)) : no(did.why);
    },
  },
};
