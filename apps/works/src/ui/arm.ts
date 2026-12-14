/** Choose a landing and, independently, one item to take from the line. */
import {
  direction,
  HOP_REACHES,
  type HopReach,
  hopWork,
  type Item,
  ITEM_INFO,
  LEAPFROG,
  makes,
} from "@sequoia-leaf/factory";
import type { Action, Block } from "@sequoia-leaf/kit/card.ts";
import { choices } from "@sequoia-leaf/kit/choices.ts";
import { exact, PER_MINUTE, tilesText } from "@sequoia-leaf/kit/say.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";

import type { Art } from "../art/index.ts";
import type { Hands, StandingPrint } from "./cards.ts";

const itemName = (n: Item | null) => (n === null ? "Any item" : (ITEM_INFO[n]?.name ?? ""));
export const landAt = (reach: HopReach, dir: number) => `${tilesText(reach + 1)} ${direction(dir)}`;

/** Show the trade before the press, at this Arm's own grade and clock. */
export const armPace = (grade: number, clock: number, reach: HopReach) =>
  `${exact((makes(LEAPFROG, grade, null) * clock * hopWork(1)) / hopWork(reach))} ${PER_MINUTE}`;

export function armBlocks(p: StandingPrint, hands?: Hands): Block[] {
  const reach = p.reach ?? 1;
  const title = "Reach over";
  const filter = { title: "Only this item", note: p.set === null && !p.visiting ? "" : itemName(p.set) };
  const landing = landAt(reach, p.straight);
  if (p.visiting || !hands) return [{ title, body: tilesText(reach), note: landing }, filter];
  const row = choices(
    HOP_REACHES.map((n) => ({
      id: String(n),
      name: tilesText(n),
      sub: armPace(p.machine.grade, p.machine.clock, n),
    })),
    {
      name: title,
      kind: "radio",
      row: "arm-reach",
      chosen: String(reach),
      look: "sm",
      choose: (id) => {
        const n = HOP_REACHES.find((r) => String(r) === id);
        if (n && hands.act({ do: "hop", x: p.x, y: p.y, reach: n })) sfx.tap();
        else {
          row.select(String(reach));
          row.focus();
        }
      },
    },
  );
  return [{ title, note: `Drop ${landing}`, body: row.el }, filter];
}

export function armActions(art: Art, p: StandingPrint, hands: Hands): Action[] {
  if (p.visiting) return [];
  const pick = (item: Item | null) => {
    if (item !== p.set && hands.act({ do: "hop", x: p.x, y: p.y, item })) sfx.tap();
  };
  return [
    { label: "Any item", look: p.set === null ? "sm" : "wood sm", on: () => pick(null) },
    ...p.sorts.map((item) => ({
      label: itemName(item),
      look: "slot",
      icon: art.item(item),
      lit: p.set === item,
      hint: itemName(item),
      about: `Pick up only this item from the ${direction(p.straight + 2)}.`,
      on: () => pick(item),
    })),
  ];
}
