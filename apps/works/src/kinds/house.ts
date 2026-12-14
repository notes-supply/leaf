/**
 * An outpost's house on the page: nine tiles drawn as one building, its own picture (`art/house.ts`:
 * a lodge, not the depot; the scene draws it in the depot's place, `art/spark.ts`). Its card says what it does in the rules' own words (`KIND_INFO`'s `what`, under the rules'
 * line, which says what its clearing still asks for, or that it takes nothing until one is under way, or
 * that it has all it asks for): it powers the outpost, takes only what its clearing asks for, carted
 * from home, and sells nothing. First on it, what it still asks for and what the carts bring it now, then the whole way
 * from home to it (`WAY_SECTION`, whose second step is how a cart dock feeds it), with Show me how, which opens Fika's
 * answer with a Show me on each step. Under that, what giving the outpost up loses, said before its button, which asks
 * to be pressed again (`hands.giveUp`).
 */
import { HOUSE, KIND_INFO } from "@sequoia-leaf/factory";
import type { Section } from "@sequoia-leaf/kit/face.ts";
import { whole } from "@sequoia-leaf/kit/say.ts";

import { houseSprite } from "../art/house.ts";
import { type Goods, WAY_SECTION } from "../outposts/clearing-way.ts";
import { itemRef } from "../ui/refs.ts";
import type { KindPage } from "./kind.ts";

/** What giving an outpost up loses, as the rules give one up (`giveUpOutpost`): said before it is done. */
export const GIVING_UP =
  "Giving this outpost up gives nothing back: not the Coins it cost, nor its plots, and Undo forgets all it could undo. Leaf gives an outpost up only while nothing but its house stands on it.";

/** Goods as a card's section, each thing and how many, at the top of the card; none for no goods. */
const goodsSection = (label: string, goods: Goods | null): Section[] =>
  goods === null || goods.length === 0
    ? []
    : [{ s: "things", label, things: goods.map(([k, n]) => ({ ref: itemRef(k), note: whole(n) })) }];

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
            WAY_SECTION,
          ],
    blocks: (p) =>
      p.house?.deck
        ? [
            {
              body: "The airlock powers the deck. To send goods home, join a loading dock here to a cart dock at home.",
            },
          ]
        : [{ body: KIND_INFO[HOUSE]?.what ?? "" }, { body: GIVING_UP }],
    actions: (_art, p, hands) =>
      p.house?.deck
        ? [{ label: p.house.deck, look: "blue sm", on: () => hands.panel("orbit") }]
        : [{ label: "Show me how", look: "wood sm wide", on: () => hands.how() }],
    more: (_art, p, hands) =>
      p.house?.deck
        ? []
        : [
            {
              label: "Give up this outpost",
              look: "coral sm",
              hint: "Give up",
              about: GIVING_UP,
              ask: { again: "No refund: press again", price: 0 },
              on: () => hands.giveUp(),
            },
          ],
  },
};
