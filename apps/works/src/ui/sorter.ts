/**
 * The Sorter card chooses an item, which goods go to the branch and what to do if it is full.
 */
import { type Dir, direction, type Item, ITEM_INFO } from "@sequoia-leaf/factory";
import type { Block, Setting } from "@sequoia-leaf/kit/card.ts";
import { choices } from "@sequoia-leaf/kit/choices.ts";
import { el, icon } from "@sequoia-leaf/kit/dom.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";

import type { Art } from "../art/index.ts";
import { itemRef } from "./refs.ts";

/**
 * What a sorter's parts are drawn from: the item it is set to, the items it may be, both ways out,
 * the two routing choices and whether it is a visit.
 */
export interface SorterPrint {
  readonly set: Item | null;
  readonly sorts: readonly Item[];
  readonly straight: Dir;
  readonly branch: Dir;
  readonly but: boolean;
  readonly pass: boolean;
  readonly visiting: boolean;
}

const empty = (p: SorterPrint) => `With nothing set it carries everything ${direction(p.straight)}.`;

function routes(p: SorterPrint): string {
  const ahead = direction(p.straight);
  const side = direction(p.branch);
  const branch = p.pass ? `${side} if possible, otherwise ${ahead}` : side;
  return p.but
    ? `It goes ${ahead}. Everything else goes ${branch}.`
    : `It goes ${branch}. Everything else goes ${ahead}.`;
}

/** The item it sends to its side, chosen as a machine's recipe is, or none: `sort` sets it. */
export function sorterActions(art: Art, p: SorterPrint, sort: (item: Item | null) => void): Setting["options"] {
  const pick = (item: Item | null): void => {
    sort(item);
    sfx.tap();
  };
  return [
    {
      label: "Nothing",
      icon: icon("more"),
      lit: p.set === null,
      hint: "Nothing",
      about: empty(p),
      on: () => pick(null),
    },
    ...p.sorts.map((t) => ({
      label: ITEM_INFO[t]?.name ?? "",
      ref: itemRef(t),
      icon: art.item(t),
      lit: p.set === t,
      hint: ITEM_INFO[t]?.name ?? "",
      about: routes(p),
      on: () => pick(p.set === t ? null : t),
    })),
  ];
}

type SetOption = (on: boolean) => boolean;

/** Restore the previous choice if the command is refused. */
function mode(title: string, off: string, on: string, enabled: boolean, change: SetOption): Block {
  const chosen = enabled ? "on" : "off";
  const row = choices(
    [
      { id: "off", name: off },
      { id: "on", name: on },
    ],
    {
      kind: "radio",
      name: title,
      chosen,
      look: "sm",
      choose: (id) => {
        if (change(id === "on")) {
          sfx.tap();
          return;
        }
        row.select(chosen);
        row.focus();
      },
    },
  );
  return { title, together: "from-top", body: el("div", "sorter-mode", {}, row.el) };
}

export function sorterBlocks(p: SorterPrint, setBut: SetOption, setPass: SetOption): Block[] {
  if (p.visiting) return [];
  return [
    mode(`What goes ${direction(p.branch)}`, "Only this item", "Everything except this item", p.but, setBut),
    mode("If the branch is full", "Wait", "Pass straight on", p.pass, setPass),
  ];
}
