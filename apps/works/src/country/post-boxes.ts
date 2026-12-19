import { lessMotion } from "@sequoia-leaf/kit/dom.ts";
import { CREAM, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { write } from "@sequoia-leaf/kit/text.ts";
import type { Ctx, Pt } from "@sequoia-leaf/kit/util.ts";
import type { Town } from "@sequoia-leaf/world";

import type { Targets } from "../city/words.ts";
import { S, toPage } from "../state.ts";
import { place } from "../view/camera.ts";
import { boxesAt } from "./post.ts";

export function postBoxes(deliver: (box: number, p: Pt) => void) {
  let active: Town | undefined;
  let boxes: ReturnType<typeof boxesAt> = [];
  return (g: Ctx, px: number, targets: Targets, town: Town | null) => {
    const { z, dpr } = S.view;
    if (!town || z < 1 || z / dpr < 0.75) return false;
    if (town !== active) {
      active = town;
      boxes = boxesAt(town);
    }
    const w = Math.max(40 * dpr, 22 * z),
      h = Math.max(40 * dpr, 28 * z);
    const bob = lessMotion() ? 0 : Math.round(Math.sin(S.t * 4)) * px;
    targets.begin(g);
    for (const box of boxes) {
      const here = toPage((box.x - place.x) * 16, (box.y - place.y) * 16 - 14);
      const x = Math.round(here.x * dpr),
        y = Math.round(here.y * dpr);
      const label = box.name + " box";
      const chosen = targets.add({ label, press: () => deliver(box.box, here) }, { x: x - w / 2, y: y - h / 2, w, h });
      const top = Math.round(y - h / 2) - 6 * px + bob;
      for (let i = 0; i < 4; i++) {
        R(g, x - (4 - i) * px, top + i * px, (9 - 2 * i) * px, 2 * px, INK);
        R(g, x - (3 - i) * px, top + i * px, (7 - 2 * i) * px, px, chosen ? CREAM : GOLD[1]);
      }
      if (chosen) write(g, label, x, top - 12 * px, { px, align: "center", colour: CREAM, edge: INK });
    }
    targets.publish();
    return true;
  };
}
