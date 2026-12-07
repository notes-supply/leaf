/**
 * An outpost's house on the page: nine tiles drawn as one building, its own picture (`art/house.ts`:
 * a lodge, not the depot; the scene draws it in the depot's place, `art/spark.ts`). Its card says what it does in the rules' own words (`KIND_INFO`'s `what`, under the rules'
 * line of what it makes): it powers the outpost and takes and sells nothing. Under that, what giving the
 * outpost up loses, said before its button, which asks to be pressed again (`hands.giveUp`).
 */
import { HOUSE, KIND_INFO } from "@sequoia-leaf/factory";

import { houseSprite } from "../art/house.ts";
import type { KindPage } from "./kind.ts";

/** What giving an outpost up loses, as the rules give one up (`giveUpOutpost`): said before it is done. */
export const GIVING_UP =
  "Giving this outpost up gives nothing back: not the Coins it cost, nor its plots, and Undo forgets all it could undo. Leaf gives an outpost up only while nothing but its house stands on it.";

export const house: KindPage = {
  picture: () => houseSprite().c,
  standing: {
    blocks: () => [{ body: KIND_INFO[HOUSE]?.what ?? "" }, { body: GIVING_UP }],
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
