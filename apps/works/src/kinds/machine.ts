/**
 * What the machines that make things by recipes share on the page (the mill, the bench, the
 * workshop): what a card says one makes a minute and can make, and the buttons that tell it one
 * thing to make.
 */
import { isItem, type Item, ITEM_INFO, type Kind, MADE_BY, makes, RECIPE } from "@sequoia-leaf/factory";
import type { Row, Setting, Stat } from "@sequoia-leaf/kit/card.ts";
import { icon } from "@sequoia-leaf/kit/dom.ts";
import { perMinute } from "@sequoia-leaf/kit/say.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";

import type { Art } from "../art/index.ts";
import type { Hands, MachinePrint, StandingPrint } from "../ui/cards.ts";
import { partsWords } from "../ui/parts.ts";
import { recipeRef } from "../ui/refs.ts";
import type { KindPage } from "./kind.ts";

const many = (k: Item): string => ITEM_INFO[k]?.many ?? "";
/** What comes out with each of a thing, as its recipe's unlock says it: " Each comes with 1 slag."; nothing for most. */
const besideEach = (k: Item): string => {
  const also = RECIPE[k]?.also ?? -1;
  return isItem(also) ? ` Each comes with 1 ${(ITEM_INFO[also]?.name ?? "").toLowerCase()}.` : "";
};

/**
 * What a machine makes a minute at a grade: from its slowest recipe to its quickest, said as by
 * recipe where they differ. A machine standing says its own, of what it is making (`cards.ts`).
 */
export function makesA(k: Kind, grade: number, clock = 1): Stat {
  const often = (MADE_BY[k] ?? []).map((r) => makes(k, grade, r) * clock);
  const [least, most] = [Math.min(...often), Math.max(...often)];
  return { label: least === most ? "Makes" : "Makes, by recipe", value: perMinute([least, most]) };
}

/** What a machine can make, of what is open. */
const canMake = (p: MachinePrint): Row[] => [
  {
    label: "Recipes",
    look: "lines",
    things: p.recipes.map((r) => ({
      ref: recipeRef(r),
      note: ITEM_INFO[r]?.equipment ? "Make one" : perMinute(makes(p.kind, p.grade, RECIPE[r] ?? null) * p.clock),
    })),
  },
];

/** The buttons that tell a machine one thing to make, or anything. */
function recipes(art: Art, p: StandingPrint, hands: Hands): Setting["options"] {
  const { x, y } = p;
  const pick = (item: Item | null): void => {
    hands.act({ do: "recipe", x, y, item });
    sfx.tap();
  };
  return [
    {
      label: "Any recipe",
      icon: icon("more"),
      lit: p.set === null,
      hint: "Any recipe",
      about: "It makes whichever item its inputs combine into.",
      on: () => pick(null),
    },
    ...p.machine.recipes.map((out) => ({
      label: ITEM_INFO[out]?.name ?? "",
      ref: recipeRef(out),
      icon: art.item(out),
      lit: p.set === out,
      hint: ITEM_INFO[out]?.equipment ? "Make one · " + ITEM_INFO[out]?.name : `Only ${many(out)}`,
      about: ITEM_INFO[out]?.equipment
        ? `From ${partsWords(out)}. Send it to the depot. The machine returns to automatic work after one.`
        : `From ${partsWords(out)}.${besideEach(out)} It takes in no other item.`,
      on: () => pick(p.set === out ? null : out),
    })),
  ];
}

/** What every machine is on the page but its picture, its drawing, its map colour and its place in the dock. */
export const MACHINE = {
  pointer: "holding",
  pace: makesA,
  rows: canMake,
  standing: { setting: (art, p, hands) => ({ label: "Make", options: recipes(art, p, hands) }) },
  faces: true,
} as const satisfies Partial<KindPage>;
