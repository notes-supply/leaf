/**
 * An outpost's house on the page: nine tiles drawn as one building, its own picture (`art/house.ts`:
 * a lodge in the depot's place, `art/spark.ts`). Its purpose, clearing and suppliers come from `houseAt`.
 * First what it still asks for and what the carts bring it now, then the whole way
 * from home to it, with Show me how, which opens Fika's
 * answer with a Show me on each step. Under that, what giving the outpost up loses, said before its button, which asks
 * to be pressed again (`hands.giveUp`).
 */
import { CARTDOCK, HOUSE, KIND_INFO, LOADING } from "@sequoia-leaf/factory";
import type { Mention } from "@sequoia-leaf/kit/card.ts";
import type { Section } from "@sequoia-leaf/kit/face.ts";
import { whole } from "@sequoia-leaf/kit/say.ts";

import { houseSprite } from "../art/house.ts";
import { type Goods, WAY_SECTION } from "../outposts/clearing-way.ts";
import { itemRef, machineRef } from "../ui/refs.ts";
import type { KindPage } from "./kind.ts";

/** What giving an outpost up loses, as the rules give one up (`giveUpOutpost`): said before it is done. */
export const GIVING_UP =
  "Giving this outpost up gives nothing back: not the Coins it cost, nor its plots, and Undo forgets all it could undo. Leaf gives an outpost up only while nothing but its house stands on it.";

/** Goods as a card's section, each thing and how many, at the top of the card; none for no goods. */
const goodsSection = (label: string, goods: Goods | null): Section[] =>
  goods === null || goods.length === 0
    ? []
    : [{ s: "things", label, things: goods.map(([k, n]) => ({ ref: itemRef(k), note: whole(n) })) }];

/** The same instructions as Show me how, with the two kinds of dock linked. */
const way = (inlets: readonly Mention[] = []): Section => ({
  ...WAY_SECTION,
  lines: WAY_SECTION.lines.map(({ text }) => {
    const refs = [];
    for (const k of [CARTDOCK, LOADING]) {
      const name = KIND_INFO[k]?.name;
      if (!name || !text.includes(name.toLowerCase())) continue;
      text = text.replace(name.toLowerCase(), name);
      refs.push(inlets.find((m) => m.name === name.toLowerCase())?.ref ?? machineRef(k));
    }
    return { text, refs };
  }),
});

const sales =
  KIND_INFO[HOUSE]?.what
    .split(/(?<=\.)\s/)
    .at(-1)
    ?.replace(": send", ". Send") ?? "";

export const house: KindPage = {
  picture: () => houseSprite().c,
  standing: {
    said: (p) =>
      p.house?.deck ? `Airlock at ${p.house.deck}. Sells nothing.` : (p.line ?? KIND_INFO[HOUSE]?.what ?? ""),
    // What it still asks for and what is on the road first, then the way: a long card scrolls, and these are why it is opened.
    sections: (p) =>
      p.house?.deck
        ? []
        : [
            ...goodsSection("Still asks for", p.house?.asks ?? null),
            ...goodsSection("On the road", p.house?.road ?? null),
            way(p.inlets),
          ],
    blocks: (p) =>
      p.house?.deck
        ? [
            {
              body: "The airlock powers the deck. To send goods home, join a loading dock here to a cart dock at home.",
            },
          ]
        : [{ body: sales }, { body: GIVING_UP }],
    actions: (_art, p, hands) =>
      p.house?.deck
        ? [{ label: p.house.deck, look: "blue sm", on: () => hands.panel("orbit") }]
        : [{ label: "Show me how", look: "wood sm wide", on: () => hands.how() }],
    more: (_art, p, hands) =>
      p.house?.deck
        ? []
        : [
            {
              label: "Give up outpost",
              look: "coral sm",
              hint: "Give up",
              about: GIVING_UP,
              ask: { again: "No refund. Give up?", price: 0 },
              on: () => hands.giveUp(),
            },
          ],
  },
};
