/** The same door has a target in the wall and a named entry in Rooms. */
import {
  type Building,
  type Change,
  type Damage,
  DECOR,
  type Decor,
  type Door,
  doorsOf,
  FITTINGS,
  type Room,
  SHELLS,
  through,
  WINGS,
} from "@sequoia-leaf/core/interiors.ts";
import { el, icon } from "@sequoia-leaf/kit/dom.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { SIDE } from "../interiors/floor.ts";
import { button } from "../ui/parts.ts";
import { icon as sample } from "./furniture.ts";
import { workfloor } from "./workfloor.ts";

const side = { west: "West", north: "North", east: "East" };
export const repairs: Record<Damage, { name: string; action: string; detail: string }> = {
  glass: {
    name: "Broken panes",
    action: "Replace panes",
    detail: "Sweep up the shards and let the afternoon sun back in.",
  },
  roots: { name: "Tangled roots", action: "Clear roots", detail: "Free the flagstones and uncover the flower beds." },
  pump: {
    name: "Leaking pump",
    action: "Fix pump",
    detail: "Mend the handle and send water down both sides of the house.",
  },
};

export function roomList(
  plan: Building,
  room: Room,
  at: number,
  visit: (door: Door) => void,
  edit: (change: Change) => void,
  repair: (d: Damage) => void,
  back: () => void,
) {
  const box = el("div", "hq-list");
  if (room.parent >= 0)
    box.append(
      button("wood sm", [icon("back"), "Back to " + SHELLS[plan.rooms[room.parent]?.kind ?? "hall"].name], back),
    );
  for (const d of doorsOf(plan, at)) {
    const index = through(plan, at, d);
    const child = plan.rooms[index];
    const label = child ? SHELLS[child.kind].name : "New wing";
    const note = child
      ? child.shut
        ? "Shut"
        : child.damage.length
          ? child.damage.length + " repairs left"
          : "Open"
      : "Unbuilt";
    const status = el("span", "hq-who", {}, el("b", "", {}, label), el("small", "", {}, side[d] + " · " + note));
    const row = el("div", "hq-row", {}, icon(child ? (child.shut ? "lock" : "home") : "hammer"), status);
    if (child && !child.shut)
      row.append(button("wood sm", ["Shut"], () => edit({ action: "door", room: index, shut: true })));
    const choose = button("sm", [child ? (child.shut ? "Open" : "Enter") : "Build"], () => visit(d));
    choose.setAttribute("aria-label", (choose.textContent ?? "") + " " + (child ? label : side[d] + " wing"));
    row.append(choose);
    box.append(row);
  }
  for (const d of room.damage) box.append(button("wood sm", [icon("hammer"), repairs[d].name], () => repair(d)));
  return box;
}

export function additions(at: number, door: Door, edit: (change: Change) => void) {
  const box = el("div", "hq-samples");
  for (const kind of WINGS) {
    const room = { kind, parent: -1, door, shut: false, damage: [], items: [] };
    const floor = workfloor({ rooms: [room] }, 0, 17);
    const { w, h, name } = SHELLS[kind];
    const { c, g } = makeCanvas(120, 72);
    g.drawImage(floor, SIDE, 0, floor.width - SIDE * 2, floor.height - 20, 0, 0, c.width, c.height);
    const choose = button("wood sm", [c, name, el("small", "", {}, w + " × " + h)], () =>
      edit({ action: "build", room: at, kind, door }),
    );
    choose.setAttribute("aria-label", "Build " + name);
    box.append(choose);
  }
  return box;
}

export function catalogue(choose: (d: Decor) => void) {
  const box = el("div", "hq-catalogue");
  for (const d of DECOR) {
    const info = FITTINGS[d];
    const make = button("wood sm", [sample(d), el("span", "", {}, info.name)], () => choose(d));
    make.setAttribute("title", info.name + " · " + info.w + " × " + info.h);
    box.append(make);
  }
  return box;
}
