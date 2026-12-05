/**
 * A sorter's own parts of its card: the row that says where the item it is set to goes, the choice
 * of what goes out of its side (only that item, or everything except it), and the buttons that set
 * the item, one for each item it may be set to and one for none.
 */
import { type Item, ITEM_INFO } from "@sequoia-leaf/factory";
import type { Action, Block, Row } from "@sequoia-leaf/kit/card.ts";
import { choices } from "@sequoia-leaf/kit/choices.ts";
import { el, icon } from "@sequoia-leaf/kit/dom.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";

import type { Art } from "../art/index.ts";
import { itemRef } from "./refs.ts";

/**
 * What a sorter's parts are drawn from: the item it is set to, the items it may be, whether it sends
 * to its right, whether it sends everything except its item there, and whether it is a visit.
 */
export interface SorterPrint {
  readonly set: Item | null;
  readonly sorts: readonly Item[];
  readonly right: boolean;
  readonly but: boolean;
  readonly visiting: boolean;
}

const sideOf = (p: SorterPrint): string => (p.right ? "right" : "left");

/** The row naming the item it is set to and where it goes: out of its side, or ahead; none while it is set to nothing. */
export const sorterRows = (p: SorterPrint): Row[] =>
  p.set === null ? [] : [{ label: p.but ? "Sends ahead" : `Sends ${sideOf(p)}`, things: [{ ref: itemRef(p.set) }] }];

/** What it says of itself under its name: where everything but its item goes. */
export const sorterSaid = (p: SorterPrint): string =>
  p.set === null
    ? "With nothing set it is a belt."
    : p.but
      ? `Everything else goes ${sideOf(p)}.`
      : "Everything else goes ahead.";

/** What a button that sets an item says it does, as the sorter is set to send. */
const itemAbout = (p: SorterPrint): string =>
  p.but ? `It goes ahead. Everything else goes ${sideOf(p)}.` : `It goes ${sideOf(p)}. Everything else goes ahead.`;

/** The item it sends to its side, chosen as a machine's recipe is, or none: `sort` sets it. */
export function sorterActions(art: Art, p: SorterPrint, sort: (item: Item | null) => void): Action[] {
  const pick = (item: Item | null): void => {
    sort(item);
    sfx.tap();
  };
  return [
    {
      label: "Nothing",
      look: "slot",
      icon: icon("more"),
      lit: p.set === null,
      hint: "Nothing",
      about: "With nothing set it is a belt.",
      on: () => pick(null),
    },
    ...p.sorts.map((t) => ({
      label: ITEM_INFO[t]?.name ?? "",
      look: "slot",
      icon: art.item(t),
      lit: p.set === t,
      hint: ITEM_INFO[t]?.name ?? "",
      about: itemAbout(p),
      on: () => pick(p.set === t ? null : t),
    })),
  ];
}

/**
 * The choice of what goes out of its side: only its item, or everything except its item (`sortBut`,
 * which says whether it was done; refused, the choice goes back). None on a visit.
 */
export function sorterBlocks(p: SorterPrint, setBut: (but: boolean) => boolean): Block[] {
  if (p.visiting) return [];
  const chosen = p.but ? "but" : "only";
  const row = choices(
    [
      { id: "only", name: "Only this item" },
      { id: "but", name: "Everything except this item" },
    ],
    {
      kind: "radio",
      name: `What goes ${sideOf(p)}`,
      chosen,
      look: "sm",
      choose: (id) => {
        if (setBut(id === "but")) {
          sfx.tap();
          return;
        }
        row.select(chosen);
        row.focus();
      },
    },
  );
  return [{ title: `What goes ${sideOf(p)}`, body: el("div", "sorter-mode", {}, row.el) }];
}
