/** Both ends in tiles from the base, on the yard and in hand. */
import {
  direction,
  type Hop,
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
export const tilesAway = (tiles: number, dir: number) => `${tilesText(tiles)} ${direction(dir)}`;

/** Show the trade before the press, at this Arm's own grade and clock. */
export const armPace = (grade: number, clock: number, reach: HopReach, pickup: HopReach = 1) =>
  `${exact((makes(LEAPFROG, grade, null) * clock * hopWork(1)) / hopWork(reach, pickup))} ${PER_MINUTE}`;

export function armEnds(
  arm: { readonly pickup: HopReach; readonly reach: HopReach; readonly dir: number },
  grade: number,
  clock: number,
  set?: (choice: Hop) => boolean,
): Block[] {
  const end = (which: "pickup" | "reach"): Block => {
    const back = which === "pickup";
    const title = back ? "Pick up" : "Drop";
    const selected = arm[which];
    const dist = (n: HopReach) => (back ? n : n + 1);
    const dir = arm.dir + (back ? 2 : 0);
    if (!set) return { title, note: tilesAway(dist(selected), dir) };
    const row = choices(
      HOP_REACHES.map((n) => ({
        id: String(n),
        name: String(dist(n)),
        sub: armPace(grade, clock, back ? arm.reach : n, back ? n : arm.pickup),
      })),
      {
        name: `${title} in tiles ${direction(dir)}`,
        kind: "radio",
        row: `arm-${which}`,
        chosen: String(selected),
        look: "sm",
        choose: (id) => {
          const n = HOP_REACHES.find((r) => String(r) === id);
          if (n === selected) return;
          if (n && set(back ? { pickup: n } : { reach: n })) sfx.tap();
          else {
            row.select(String(selected));
            row.focus();
          }
        },
      },
    );
    return { title, note: direction(dir), body: row.el };
  };
  return [end("pickup"), end("reach")];
}

export function armBlocks(p: StandingPrint, hands?: Hands): Block[] {
  const arm = { pickup: p.pickup ?? 1, reach: p.reach ?? 1, dir: p.straight };
  const filter = { title: "Only this item", note: p.set === null && !p.visiting ? "" : itemName(p.set) };
  const set = p.visiting || !hands ? undefined : (choice: Hop) => hands.act({ do: "hop", x: p.x, y: p.y, ...choice });
  return [...armEnds(arm, p.machine.grade, p.machine.clock, set), filter];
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
      about: `Pick up only this item ${tilesAway(p.pickup ?? 1, p.straight + 2)}.`,
      on: () => pick(item),
    })),
  ];
}
