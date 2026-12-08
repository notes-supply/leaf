/**
 * An outpost's house on the page: nine tiles drawn as one building, its own picture (`art/house.ts`:
 * a lodge, not the depot; the scene draws it in the depot's place, `art/spark.ts`). Its card says what it does in the rules' own words (`KIND_INFO`'s `what`, under the rules'
 * line, which says what its clearing still asks for, or that it takes nothing until one is under way, or
 * that it has all it asks for): it powers the outpost, takes only what its clearing asks for, carted
 * from home, and sells nothing; how a cart dock feeds it (`FEEDING_THE_HOUSE`, as the cart dock's own card
 * says). Under that, what giving the outpost up loses, said before its button, which asks to be pressed
 * again (`hands.giveUp`).
 */
import { HOUSE, KIND_INFO } from "@sequoia-leaf/factory";

import { houseSprite } from "../art/house.ts";
import type { KindPage } from "./kind.ts";
import { FEEDING_THE_HOUSE } from "./route-card.ts";

/** What giving an outpost up loses, as the rules give one up (`giveUpOutpost`): said before it is done. */
export const GIVING_UP =
  "Giving this outpost up gives nothing back: not the Coins it cost, nor its plots, and Undo forgets all it could undo. Leaf gives an outpost up only while nothing but its house stands on it.";

export const house: KindPage = {
  picture: () => houseSprite().c,
  standing: {
    blocks: () => [{ body: KIND_INFO[HOUSE]?.what ?? "" }, { body: FEEDING_THE_HOUSE }, { body: GIVING_UP }],
    more: (_art, _p, hands) => [
      {
        label: "Give up this outpost",
        look: "coral sm",
        hint: "Give up",
        about: GIVING_UP,
        ask: { again: "Give it up? Press again", price: 0 },
        on: () => hands.giveUp(),
      },
    ],
  },
};
