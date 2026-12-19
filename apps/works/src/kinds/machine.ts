/**
 * What the machines that make things by recipes share on the page (the mill, the bench, the
 * workshop): what a card says one makes a minute and can make, and the buttons that tell it one
 * thing to make.
 */
import { isItem, type Item, ITEM_INFO, type Kind, MADE_BY, makes, RECIPE } from "@sequoia-leaf/factory";
import { type Block, link, type Row, type Setting, type Stat } from "@sequoia-leaf/kit/card.ts";
import { el, icon, pic } from "@sequoia-leaf/kit/dom.ts";
import { perMinute } from "@sequoia-leaf/kit/say.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";

import type { Art } from "../art/index.ts";
import type { Hands, MachinePrint, StandingPrint } from "../ui/cards.ts";
import { button, partsWords } from "../ui/parts.ts";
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
const canMake = (p: MachinePrint, standing = false): Row[] => [
  {
    label: "Recipes",
    look: "lines",
    things: p.recipes
      .filter((r) => !standing || !ITEM_INFO[r]?.equipment)
      .map((r) => ({
        ref: recipeRef(r),
        note: ITEM_INFO[r]?.equipment ? "Make one" : perMinute(makes(p.kind, p.grade, RECIPE[r] ?? null) * p.clock),
      })),
  },
];

/** Drawings run once and never consume stock by accident in automatic mode.
 * Keep the order, ingredients and link to the recipe together on the machine. */
function drawings(p: StandingPrint, hands?: Hands, art?: Art): Block[] {
  if (!art || !hands || p.visiting) return [];
  const cards = [];
  const ordered = p.set !== null && !!ITEM_INFO[p.set]?.equipment;
  const first = p.drawing ?? p.set;
  const recipes =
    first === null || !p.machine.recipes.includes(first)
      ? p.machine.recipes
      : [first, ...p.machine.recipes.filter((n) => n !== first)];
  for (const n of recipes) {
    const gear = ITEM_INFO[n]?.equipment;
    if (!gear) continue;
    const issued = p.machine.issued?.includes(n);
    const name = el("strong", "k-row k-tight", {}, pic(art.item(n), 2), gear.name);
    link(name, recipeRef(n));
    const active = p.set === n;
    const label = active ? "Making" : issued ? "Delivered" : "Make one";
    const action = button("sm", [label], () => {
      if (hands.act({ do: "recipe", x: p.x, y: p.y, item: n })) sfx.tap();
    });
    action.disabled = ordered || !!issued;
    action.setAttribute("aria-label", label + " · " + gear.name);
    cards.push(
      el(
        "div",
        n === p.drawing ? "k-col k-tight together from-top" : "k-col k-tight",
        {},
        el("div", "k-row k-wrap", {}, name, action),
        el("span", "k-d", {
          text: issued ? ("vehicle" in gear ? "Ready at the garage." : "Ready in Equipment.") : partsWords(n),
        }),
      ),
    );
  }
  return cards.length
    ? [
        {
          title: "Equipment",
          body: el(
            "div",
            "k-col drawings",
            {},
            ...cards,
            el("span", "k-d", { text: "Send one to your depot. Automatic work resumes after each order." }),
          ),
        },
      ]
    : [];
}

/** The buttons that tell a machine one thing to make, or anything. */
function recipes(art: Art, p: StandingPrint, hands: Hands): Setting["options"] {
  const { x, y } = p;
  const pick = (item: Item | null): void => {
    hands.act({ do: "recipe", x, y, item });
    sfx.tap();
  };
  return [
    {
      label: "Automatic",
      icon: icon("more"),
      lit: p.set === null,
      hint: "Automatic",
      about: "It makes what the inputs allow. Order equipment separately, one at a time.",
      on: () => pick(null),
    },
    ...p.machine.recipes
      .filter((out) => !ITEM_INFO[out]?.equipment || p.set === out)
      .map((out) => ({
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
  rows: (p) => canMake(p),
  standing: {
    blocks: drawings,
    rows: (p) => canMake(p.machine, !p.visiting),
    setting: (art, p, hands) => ({ label: "Make", options: recipes(art, p, hands) }),
  },
  faces: true,
} as const satisfies Partial<KindPage>;
