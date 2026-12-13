/** Your own collection. Empty spaces cost nothing and occupy no tiles. */
import { whole } from "@sequoia-leaf/core";
import { sameSign, SHOPS, type ShopSign, type Signs } from "@sequoia-leaf/core/keepers.ts";
import type { Block, Description } from "@sequoia-leaf/kit/card.ts";
import { el, pic } from "@sequoia-leaf/kit/dom.ts";

import { enamelSign } from "../art/signs.ts";

export interface SignPrint {
  readonly card: "signs";
  readonly signs: Signs;
  readonly names: readonly string[];
}
export type SignHands = (sign: ShopSign | null) => Promise<void>;

export function signCard({ signs, names }: SignPrint, hang: SignHands): Description {
  const blocks: Block[] = [];
  const { earned, hung } = signs;
  for (const [town, name] of names.entries()) {
    const here = earned.filter((s) => s.town === town);
    if (!here.length) continue;
    const shelf = el("div", "depot-signs");
    for (const sign of here) {
      const current = sameSign(hung, sign);
      const what = SHOPS[sign.shop]?.sign;
      shelf.append(
        el(
          "button",
          `k-btn sm ${current ? "gold" : "wood"}`,
          {
            type: "button",
            "aria-pressed": String(current),
            "aria-label": `${name} ${what}`,
            onclick: () => {
              if (!current) void hang(sign);
            },
          },
          pic(enamelSign(sign)),
          el("span", "k-s", {}, what),
        ),
      );
    }
    blocks.push({ title: name, body: shelf });
  }
  return {
    name: "Depot signs",
    tag: `${whole(earned.length)} ${earned.length === 1 ? "sign" : "signs"}`,
    brief: "Pick a sign to hang above the door.",
    blocks,
    actions: [
      {
        label: "Take down",
        look: "wood sm depot-take-down",
        off: !hung,
        on: () => {
          if (hung) void hang(null);
        },
      },
    ],
  };
}
