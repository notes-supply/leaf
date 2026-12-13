/** The tour travels between the pins on this copy of Top yards. Reading one never starts
 * a simulation or a visit, and the next board refresh cannot move a stop under a finger. */
import { islandOnShow, type SkyChoice } from "@sequoia-leaf/factory";
import { el, icon, pic } from "@sequoia-leaf/kit/dom.ts";
import type { Row } from "@sequoia-leaf/kit/person.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { faceFor } from "@sequoia-leaf/kit/skin.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";

import { skyBook, skyLink } from "./islands.ts";

interface Stop {
  readonly owner: Pick<Row, "id" | "name" | "place">;
  readonly island: number;
  readonly parts: readonly SkyChoice[];
}

export type Tour = (body: HTMLElement, life: Scope) => void;

export function tourButton(top: readonly Row[], open: (tour: Tour) => void): HTMLButtonElement | null {
  const stops: Stop[] = [];
  for (const owner of top) {
    const sky = islandOnShow(owner.also);
    if (sky) stops.push({ owner, ...sky });
  }
  const first = stops[0];
  if (!first) return null;
  const detail = stops.length === 1 ? `By ${first.owner.name}` : `${stops.length} pinned islands`;
  const link = skyLink("Sky tour", detail, first.owner.id, first.island, first.parts, () => {
    open((body, life) => travel(body, life, stops));
  });
  link.classList.replace("wood", "blue");
  return link;
}

function travel(body: HTMLElement, life: Scope, stops: readonly Stop[]): void {
  let index = 0;
  const { previous, next, show, slots, controls } = skyBook(body, life, (by) => {
    sfx.paper();
    visit(index + by);
  });
  controls.className = "sky-tour k-col";
  function visit(to: number): void {
    const stop = stops[to];
    if (!stop) return;
    index = to;
    const { owner, island, parts } = stop;
    previous.disabled = to === 0;
    next.disabled = to === stops.length - 1;
    show(owner.id, island, parts);
    slots(parts, parts.length);
    controls.replaceChildren(
      el("div", "k-dim", { text: `Sky tour · ${to + 1} of ${stops.length}` }),
      el(
        "div",
        "sky-host",
        {},
        pic(faceFor(owner.id, owner.name, false), 3),
        el(
          "div",
          "k-col",
          {},
          el("span", "k-name", { text: owner.name }),
          el("span", "sky-rank", {}, icon("star"), `#${owner.place} in Top yards`),
        ),
      ),
    );
  }
  visit(0);
}
