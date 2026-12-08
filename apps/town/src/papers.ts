import { RAIDS } from "@sequoia-leaf/core";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";

import type { Quest } from "./guild.ts";
import { button } from "./hud.ts";
import type { Part } from "./notes.ts";

export const raidLines = (q: Pick<Quest, "raids">): string[] =>
  q.raids.map((raid) => `${raid.toUpperCase()} is ${RAIDS[raid]}`);

export const questTitle = (q: Pick<Quest, "title" | "raids">): HTMLElement =>
  el("div", "k-grow", {}, el("div", "", { text: q.title }), ...raidLines(q).map((text) => el("div", "k-d", { text })));

export function fullNotes(parts: readonly Part[]): HTMLElement[] {
  const full = el(
    "div",
    "more",
    { hidden: true },
    ...parts.flatMap((p) => [
      el("div", "k-label", { text: p.head }),
      el("ul", "points", {}, ...p.points.map((text) => el("li", "k-read", { text }))),
    ]),
  );
  const toggle = button("sm blue", ["Read more"], (b) => {
    full.hidden = !full.hidden;
    b.textContent = full.hidden ? "Read more" : "Less";
    b.setAttribute("aria-expanded", String(!full.hidden));
    sfx.paper();
  });
  toggle.setAttribute("aria-expanded", "false");
  return [full, toggle];
}
