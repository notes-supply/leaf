/**
 * The commands that keep blueprints, each an entry of the command table (`COMMANDS`, `commands.ts`)
 * kept here: saving the pieces marked, or the whole yard, in a place; keeping a pasted code's;
 * throwing one away; and naming one (`namePrint`). Saving may carry a name, and naming must: each is
 * cleaned as it is read off the wire (`cleanName`, `printname.ts`), and again as it is kept, so the
 * page's copy keeps what Leaf keeps. Naming touches nothing but the name, moves no Coins, and is
 * refused `no_blueprint` for a place with nothing kept in it. Like saving and throwing away, it keeps
 * no Undo entry.
 */
import { isCode, pasteBlueprint } from "./code.ts";
import type { Spec } from "./commands.ts";
import { printedBoxes } from "./designs.ts";
import { done, doneUnless } from "./did.ts";
import { tilesOnWire } from "./fields.ts";
import { deleteBlueprint, type Piece, piecesAt, placed, saveBlueprint } from "./pieces.ts";
import { cleanName, nameOnto, namePrint } from "./printname.ts";
import { everyTile, saveYard } from "./whole.ts";
import type { Yard } from "./yard.ts";

/** What each of them carries, by its name. */
export interface PrintCarries {
  /** `name`: what to call it, as the rules clean it; with none, it is called by its place. */
  saveBlueprint: { readonly slot: number; readonly tiles: readonly number[]; readonly name?: string };
  /** Every piece in the yard, as a plan of the whole yard (`whole.ts`); `name` as Save's. */
  saveYard: { readonly slot: number; readonly name?: string };
  /** A blueprint's code, as pasted (`code.ts`): the rules read it. It is called by its place. */
  pasteBlueprint: { readonly slot: number; readonly code: string };
  deleteBlueprint: { readonly slot: number };
  /** The name, as the rules clean it: one that cleans to nothing calls it by its place again. */
  namePrint: { readonly slot: number; readonly name: string };
}

/** A name off the wire, cleaned: nothing for none or one that cleans to nothing, and null for one that is not text. */
function nameOf(v: Record<string, unknown>): { readonly name?: string } | null {
  if (v.name === undefined) return {};
  if (typeof v.name !== "string") return null;
  const name = cleanName(v.name);
  return name === "" ? {} : { name };
}

/** A name as the wire carries it: none, nothing. */
const nameOnWire = (a: { readonly name?: string }): { name?: string } => (a.name === undefined ? {} : { name: a.name });

/** A blueprint just kept in a place with the boxes among the pieces it was kept from, each with its design's number and mark (`designs.ts`). */
function boxesKept(y: Yard, slot: number, pieces: readonly Piece[]): void {
  const print = y.blueprints[slot];
  const boxes = printedBoxes(y, pieces);
  if (print && boxes) y.blueprints[slot] = { ...print, boxes };
}

/** Kept, then named as asked: a blueprint saved with no name is called by its place, and says nothing of it. */
const keptThen = (y: Yard, slot: number, name: string | undefined) => (): void => {
  if (name !== undefined) nameOnto(y, slot, name);
};

/** The blueprints' commands, by name, in the table's order. */
export const PRINT_COMMANDS: { readonly [D in keyof PrintCarries]: Spec<D> } = {
  saveBlueprint: {
    refused: "cannot_save_blueprint",
    lock: () => ({ blueprint: 0 }),
    read: (v, f) => {
      const name = nameOf(v);
      return f.tiles && f.slot !== null && name ? { do: "saveBlueprint", slot: f.slot, tiles: f.tiles, ...name } : null;
    },
    write: (a) => ({ slot: a.slot, tiles: tilesOnWire(a.tiles), ...nameOnWire(a) }),
    act: (y, a, _coins, no) =>
      doneUnless(saveBlueprint(y, a.slot, a.tiles), no, () => {
        boxesKept(y, a.slot, placed(piecesAt(y, a.tiles), 0, 0, 0));
        keptThen(y, a.slot, a.name)();
      }),
  },
  saveYard: {
    refused: "cannot_save_blueprint",
    lock: () => ({ use: "whole" }),
    read: (v, f) => {
      const name = nameOf(v);
      return f.slot !== null && name ? { do: "saveYard", slot: f.slot, ...name } : null;
    },
    write: (a) => ({ slot: a.slot, ...nameOnWire(a) }),
    act: (y, a, _coins, no) =>
      doneUnless(saveYard(y, a.slot), no, () => {
        boxesKept(y, a.slot, piecesAt(y, everyTile(y)));
        keptThen(y, a.slot, a.name)();
      }),
  },
  pasteBlueprint: {
    refused: "cannot_paste_blueprint",
    lock: () => ({ blueprint: 0 }),
    read: (v, f) => (f.slot !== null && isCode(v.code) ? { do: "pasteBlueprint", slot: f.slot, code: v.code } : null),
    write: (a) => ({ slot: a.slot, code: a.code }),
    act: (y, a, _coins, no) => doneUnless(pasteBlueprint(y, a.slot, a.code), no),
  },
  deleteBlueprint: {
    refused: "no_blueprint",
    read: (_v, f) => (f.slot === null ? null : { do: "deleteBlueprint", slot: f.slot }),
    write: (a) => ({ slot: a.slot }),
    act: (y, a, _coins, no) => (deleteBlueprint(y, a.slot) ? done() : no("There is no blueprint there")),
  },
  namePrint: {
    refused: "no_blueprint",
    read: (v, f) =>
      f.slot !== null && typeof v.name === "string" ? { do: "namePrint", slot: f.slot, name: cleanName(v.name) } : null,
    write: (a) => ({ slot: a.slot, name: a.name }),
    act: (y, a, _coins, no) => doneUnless(namePrint(y, a.slot, a.name), no),
  },
};
