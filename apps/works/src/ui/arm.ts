/** Both ends in tiles from the base, on the yard and in hand. */
import {
  ARM_DISTANCES,
  type ArmDistance,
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
import { type Action, type Block, mentions } from "@sequoia-leaf/kit/card.ts";
import { choices } from "@sequoia-leaf/kit/choices.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { exact, PER_MINUTE, tilesText } from "@sequoia-leaf/kit/say.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";

import type { Art } from "../art/index.ts";
import type { Hands, StandingPrint } from "./cards.ts";
import { itemNames } from "./refs.ts";

const itemName = (n: Item | null) => (n === null ? "Any item" : (ITEM_INFO[n]?.name ?? ""));
export const tilesAway = (tiles: number, dir: number) => `${tilesText(tiles)} ${direction(dir)}`;

/** Four significant digits fit even a clocked Arm on a narrow sheet. */
export const armRate = (v: number) => `${exact(Number(v.toPrecision(4)))} ${PER_MINUTE}`;

/** Show the trade before the press, at this Arm's own grade and clock. */
export const armPace = (grade: number, clock: number, reach: HopReach, pickup: ArmDistance = 1) =>
  armRate((makes(LEAPFROG, grade, null) * clock * hopWork(1)) / hopWork(reach, pickup));

export function armEnds(
  arm: { readonly pickup: ArmDistance; readonly reach: HopReach; readonly dir: number },
  grade: number,
  clock: number,
  set?: (choice: Hop) => boolean,
): Block[] {
  const end = (which: "pickup" | "reach"): Block => {
    const back = which === "pickup";
    const title = back ? "Pick up" : "Drop";
    const selected = back ? arm.pickup : arm.reach + 1;
    const dir = arm.dir + (back ? 2 : 0);
    if (!set) return { title, note: tilesAway(selected, dir) };
    const options = ARM_DISTANCES.map((tiles, i) => {
      const pickup = back ? tiles : arm.pickup;
      const reach = back ? arm.reach : (HOP_REACHES[i] ?? arm.reach);
      return {
        id: String(tiles),
        name: String(tiles),
        sub: armPace(grade, clock, reach, pickup),
        change: back ? { pickup } : { reach },
      };
    });
    const row = choices(options, {
      name: `${title} in tiles ${direction(dir)}`,
      kind: "radio",
      row: `arm-${which}`,
      chosen: String(selected),
      look: "sm",
      choose: (id) => {
        const option = options.find((o) => o.id === id);
        if (id === String(selected)) return;
        if (option && set(option.change)) sfx.tap();
        else {
          row.select(String(selected));
          row.focus();
        }
      },
    });
    return { title, note: direction(dir), body: row.el };
  };
  return [end("pickup"), end("reach")];
}

export function armBlocks(p: StandingPrint, hands?: Hands): Block[] {
  const arm = { pickup: p.pickup ?? 1, reach: p.reach ?? 1, dir: p.straight };
  const note =
    p.set === null
      ? p.visiting
        ? itemName(null)
        : ""
      : el("span", "", {}, ...mentions(itemName(p.set), itemNames(p.set)));
  const filter = { title: "Only this item", note };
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
