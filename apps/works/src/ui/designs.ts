/**
 * The one place a member's designs are listed (`designs/designs.ts`): a card, a block a design, newest
 * first. Each is named by what it makes, and is a row of data: what it makes and takes a minute, the
 * size of its block, what it draws, what a Factory of it costs. Place takes a Factory of it in hand;
 * Forget asks to be pressed again and forgets it. While Factories of it stand the rules refuse that:
 * the row says how many stand before the press, and Forget is dimmed. A design still being measured says
 * so in place of its numbers; one Leaf's measure refused says why, and may only be forgotten; one that runs
 * unevenly says how far it was rounded down.
 */
import type { Block, Description } from "@sequoia-leaf/kit/card.ts";
import { thing } from "@sequoia-leaf/kit/card.ts";
import { amount, asking, asksAgain, el, pressedTwice } from "@sequoia-leaf/kit/dom.ts";
import { num, perMinute, powerText } from "@sequoia-leaf/kit/say.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";

import { cutSaid, type DesignRow, standsSaid } from "../designs/designs.ts";
import { pressKey } from "../state.ts";
import { button, yardIcon } from "./parts.ts";
import { itemRef } from "./refs.ts";

/** A member's designs as their card prints them: each row, which one Forget is asking about, how many may be kept, and whether the yard may place one here. */
export interface DesignsPrint {
  readonly card: "designs";
  readonly rows: readonly DesignRow[];
  readonly most: number;
  /** The design whose Forget asks to be pressed again, or -1. */
  readonly asking: number;
  /** Whether the page runs without Leaf, which measures a design: one waiting to be measured then says it cannot be. */
  readonly alone: boolean;
}

/** What the card's buttons do. */
export interface DesignHands {
  inside(id: number | null, from?: { x: number; y: number }): void;
  place(id: number): void;
  forget(id: number): void;
  refuse(why: string): void;
}

/** The scope the two-press Forget keeps its question in, for as long as the page is. */
const life = scope();
/** Forgetting a design as a press to make twice: one key for that design as the yard stands. */
export const forgetKey = (id: number): ReturnType<typeof pressKey> => pressKey(`forget-design:${id}`);

/** Things a minute, each its picture and name with its number. */
const things = (label: string, list: DesignRow["makes"]): HTMLElement =>
  el(
    "div",
    "dsg-row",
    {},
    el("span", "k-label", { text: label }),
    ...list.map((t) => el("span", "dsg-thing", {}, thing(itemRef(t.item)), el("b", "", { text: perMinute(t.a) }))),
  );

/** A design still being measured: no numbers yet, and no Factory of it to place. Leaf measures it: a page without Leaf says it cannot. */
const measuringBlock = (d: DesignRow, alone: boolean): Block => ({
  title: d.name,
  body: el(
    "div",
    "dsg",
    { "data-design": String(d.id) },
    el("div", "k-d", {
      text: alone ? "It cannot be measured without Leaf." : "Being measured. It can be placed once it is.",
    }),
  ),
});

/** One design's block: its data, then Place and Forget. */
function designBlock(d: DesignRow, alone: boolean, hands: DesignHands): Block {
  if (d.state === "measuring") return measuringBlock(d, alone);
  const stands = standsSaid(d.stand);
  const ask = forgetKey(d.id);
  const forget = button(
    stands !== null ? "wood sm off" : asking(ask) ? "wood sm asking" : "wood sm",
    [asksAgain(ask, ["Forget"], "Forget?")],
    () => {
      if (stands !== null) return hands.refuse(stands);
      if (pressedTwice(life, ask, () => undefined)) hands.forget(d.id);
    },
  );
  const cut = cutSaid(d.cut);
  // One Leaf's measure refused says why in place of its numbers, and may only be forgotten.
  const data =
    d.state === "refused"
      ? [el("div", "k-d k-coral", { text: `${d.why ?? ""}.` })]
      : [
          things("Makes", d.makes),
          things("Takes", d.takes),
          el(
            "div",
            "dsg-row",
            {},
            el("span", "k-label", { text: "Block" }),
            el("b", "", { text: `${num(d.w)} by ${num(d.h)}` }),
            el("span", "k-label", { text: "Draws" }),
            el("b", "dsg-draw", {}, yardIcon("bolt"), powerText(d.draw)),
          ),
          cut === null ? null : el("div", "k-d", { text: `${cut}.` }),
        ];
  const body = el(
    "div",
    "dsg",
    { "data-design": String(d.id) },
    ...data,
    stands === null ? null : el("div", "k-d", { text: `${stands}.` }),
    el(
      "div",
      "dsg-acts",
      {},
      d.state === "refused" ? null : button("sm", ["Place", amount("coin", d.price)], () => hands.place(d.id)),
      button("wood sm", ["Step inside"], () => hands.inside(d.id)),
      forget,
    ),
  );
  return { title: d.name, body };
}

/** The card of the member's designs. */
export function designsCard(p: DesignsPrint, hands: DesignHands): Description {
  return {
    name: "Designs",
    icon: yardIcon("orders"),
    tag: `${num(p.rows.length)} of ${num(p.most)} kept`,
    actions: [{ label: "New factory", on: () => hands.inside(null) }],
    blocks:
      p.rows.length === 0
        ? [{ body: "Start inside a new factory, or mark a block of your yard with Select and press Save as a design." }]
        : p.rows.map((d) => designBlock(d, p.alone, hands)),
  };
}
