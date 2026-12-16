/**
 * The yard's places for blueprints, as the line over the dock shows them with Select in hand (and as
 * Paste code offers them, `code.ts`), and the buttons for blueprints beside them: Rename and the bin
 * for one in hand (`naming.ts`), Save yard, and Place for a plan of the whole yard in hand
 * (`plans.ts`). A kept place says what its blueprint is called on up to two lines, cut short with
 * an ellipsis past them, and the whole name in its tip. Each is drawn from what the line's print says
 * (`dock.ts`), and a press that asks again draws the line again (`toolHooks.changed`).
 */
import { blueprintPieces, boxOf, piecesOf, priceOf } from "@sequoia-leaf/factory";
import { link } from "@sequoia-leaf/kit/card.ts";
import { amount, asking, asksAgain, el, pressedTwice, type Spend } from "@sequoia-leaf/kit/dom.ts";
import { whole } from "@sequoia-leaf/kit/say.ts";
import { tip } from "@sequoia-leaf/kit/tip.ts";

import type { Stage } from "../hand.ts";
import {
  askSaveYard,
  deleteKey,
  digest,
  dropBlueprint,
  pasteKey,
  pressWords,
  saveIn,
  saveKey,
  type YardPress,
} from "../plans.ts";
import { handSession, S, toolHooks } from "../state.ts";
import { confirm, hold } from "../tools.ts";
import { heldName, renameButton, renaming, savedName } from "./naming.ts";
import { button, iconButton, yardIcon } from "./parts.ts";
import { thumb } from "./thumb.ts";

/** A blueprint's place as the line over the dock shows it: empty, or what is kept there and what standing it costs now. */
export type Place =
  | { readonly slot: number; readonly kept: false }
  | {
      readonly slot: number;
      readonly kept: true;
      /** What it is called (`printName`), and whether it is being named in place. */
      readonly name: string;
      readonly naming: boolean;
      /** A plan of the whole yard, which shows the whole yard and no price: what it costs depends on the yard it goes back over. */
      readonly whole: boolean;
      readonly w: number;
      readonly h: number;
      readonly cost: number;
      readonly asking: boolean;
      /** The kept bytes, summed, so that a blueprint kept again over another is drawn again. */
      readonly sum: number;
    };

/** The places for blueprints, while Select has nothing marked or Save (or Save yard) is asking. */
export function placesOf(stage: Stage | null): Place[] {
  if (stage?.is !== "empty" && stage?.is !== "saving" && stage?.is !== "savingYard") return [];
  return places(saveKey);
}

/** Every place for a blueprint, each kept one asking again for what keeping over it is (`key`). */
function places(key: (slot: number) => Spend): Place[] {
  return Array.from({ length: S.world.open.blueprints }, (_, slot): Place => {
    const kept = S.world.blueprints[slot];
    if (!kept) return { slot, kept: false };
    const pieces = blueprintPieces(kept);
    const box = boxOf(pieces);
    return {
      slot,
      kept: true,
      name: heldName(slot),
      naming: renaming() === slot,
      whole: kept.whole,
      w: box.w,
      h: box.h,
      cost: kept.whole ? 0 : priceOf(S.world, pieces, true),
      asking: asking(key(slot)),
      sum: digest(kept.pieces),
    };
  });
}

/**
 * One of the yard's places for a blueprint. A kept one shows its layout, its size in tiles and what
 * it costs to stand now (a plan of the whole yard, the whole yard), and is taken in hand by pressing
 * it. While Save or Save yard is asking, pressing a place keeps what it asks about there: at once in
 * an empty one, on a second press over a kept one.
 */
export function placeButton(p: Place, saving: boolean): HTMLElement {
  const { slot } = p;
  const b = p.kept
    ? keptButton(p, saveKey(slot), () => {
        if (!S.saving) hold(slot);
        else if (pressedTwice(handSession(), saveKey(slot), toolHooks.changed)) saveIn(slot, savedName());
      })
    : button(saving ? "wood place empty" : "wood place empty off", ["Empty"], () => {
        if (S.saving) saveIn(slot, savedName());
      });
  b.dataset.place = String(slot);
  return b;
}

/**
 * The places offered to keep a pasted code's blueprint in (`code`): pressed, it is kept at once in an
 * empty one (`keep`), or over a kept one on a second press, which draws them again (`redraw`) to ask.
 */
export function pastePlaces(code: string, keep: (slot: number) => void, redraw: () => void): HTMLElement[] {
  return places((slot) => pasteKey(slot, code)).map((p) => {
    const { slot } = p;
    const b = p.kept
      ? keptButton(p, pasteKey(slot, code), () => {
          if (pressedTwice(handSession(), pasteKey(slot, code), redraw)) keep(slot);
        })
      : button("wood place empty", ["Empty"], () => keep(slot));
    b.dataset.place = String(slot);
    return b;
  });
}

/**
 * A place with a blueprint kept in it, showing what it keeps, or while a press over it waits for a
 * second (`key`, named as it is pressed: the yard may have changed since it was drawn), the question.
 */
function keptButton(p: Extract<Place, { kept: true }>, key: Spend, press: () => void): HTMLElement {
  const kept = S.world.blueprints[p.slot];
  const face =
    p.asking || !kept
      ? [asksAgain(key, [], "Replace?")]
      : [el("span", "print-pic", {}, thumb(piecesOf(kept.pieces), p.whole ? S.world.land : null)), factsOf(p)];
  const b = button(p.asking ? "place asking" : `wood place print${p.naming ? " naming" : ""}`, face, press);
  // The whole name, which the place may cut short.
  link(b, `blueprint:${p.name}`, { acts: true, tip: true });
  return b;
}

/**
 * What a kept place says beside its picture: what it is called, on up to two lines; then its size in tiles
 * and what standing it costs now, or for a plan of the whole yard, that it is one.
 */
function factsOf(p: Extract<Place, { kept: true }>): HTMLElement {
  const name = el("span", "name", { text: p.name });
  if (p.whole) return el("span", "facts", {}, name, el("span", "", { text: "Whole yard" }));
  const cost = el("span", p.cost === 0 ? "" : "k-gold", { text: p.cost === 0 ? "free" : whole(p.cost) });
  return el("span", "facts", {}, name, el("span", "", {}, `${p.w}x${p.h} `, cost));
}

/**
 * Rename (`naming.ts`) and the bin, for a blueprint in hand (`bin`, and whether it asks again):
 * pressed twice, the bin throws the blueprint away. Asking, it is named in its tip.
 */
export function binButton(bin: { readonly slot: number; readonly asking: boolean } | null): HTMLElement[] {
  if (!bin) return [];
  const { slot, asking: again } = bin;
  const drop = (): void => {
    if (pressedTwice(handSession(), deleteKey(slot), toolHooks.changed)) dropBlueprint(slot);
  };
  const b = again
    ? button("sm asking", [asksAgain(deleteKey(slot), [], "Delete?")], drop)
    : iconButton("wood sm", yardIcon("bin"), "Delete this blueprint", drop);
  tip(b, again ? `Delete ${heldName(slot)}?` : "Delete this blueprint");
  if (again) b.setAttribute("aria-label", `Delete ${heldName(slot)}? Press again`);
  return [...renameButton(slot), b];
}

/** A place asking again is kept in view in the row of places, which may scroll. */
export function keepAskingInView(hand: HTMLElement): void {
  const target = hand.querySelector(".place.asking");
  if (target && typeof target.scrollIntoView === "function")
    target.scrollIntoView({ block: "nearest", inline: "nearest" });
}

/**
 * Save yard, when it is offered (`saveYard`), and Place for a plan of the whole yard in hand
 * (`place`): its net price (what it gives back, with a plus), asked twice as Upgrade all is, and
 * drawn off when it cannot be put back, which a press then says why.
 */
export function yardButtons(saveYard: boolean, place: YardPress | null): HTMLElement[] {
  const out = saveYard ? [button("sm", ["Save yard"], askSaveYard)] : [];
  for (const b of out) b.dataset.act = "save-yard";
  if (!place) return out;
  const label = ["Place", ...(place.cost === 0 ? [] : [amount("coin", pressWords(place.cost))])];
  const style = place.bad ? "sm off" : place.asking ? "sm asking" : "sm";
  const b = button(style, [asksAgain(place.spend, label, "Press again")], () => {
    confirm();
  });
  b.dataset.act = "place-yard";
  return [...out, b];
}
