import { el } from "@sequoia-leaf/kit/dom.ts";
import type { Pt } from "@sequoia-leaf/kit/util.ts";
import type { Town } from "@sequoia-leaf/world";

import { S, toPage } from "../state.ts";
import { place } from "../view/camera.ts";
import { boxesAt } from "./post.ts";

/** The three buttons lie on the boxes painted by townLife. They exist only for a passenger standing
 * in this square. Move them with the camera, with no layout reads or redraw at rest. */
export function postBoxes(root: HTMLElement, deliver: (box: number, p: Pt) => void) {
  function targets(town: Town) {
    return boxesAt(town).map(({ x, y, name, box }) => {
      const centre = () => toPage((x - place.x) * 16, (y - place.y) * 16 - 14);
      const button = el("button", "c-box", {
        type: "button",
        "aria-label": `${name} box`,
        onclick: () => deliver(box, centre()),
      });
      root.prepend(button);
      return { button, centre, x: NaN, y: NaN, scale: 0 };
    });
  }
  let active: Town | null = null;
  let shown: ReturnType<typeof targets> = [];
  return (town: Town | null) => {
    const scale = S.view.z / S.view.dpr;
    if (scale < 0.75 || S.view.z < 1) town = null;
    if (town !== active) {
      for (const b of shown) b.button.remove();
      active = town;
      shown = town ? targets(town) : [];
    }
    for (const b of shown) {
      const { x, y } = b.centre();
      if (b.x === x && b.y === y && b.scale === scale) continue;
      b.x = x;
      b.y = y;
      b.scale = scale;
      const style = b.button.style;
      style.width = `${Math.max(40, 22 * scale)}px`;
      style.height = `${Math.max(40, 28 * scale)}px`;
      style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px) translate(-50%,-50%)`;
    }
  };
}
