/**
 * Parts of the papers pinned on the quest board: a quest's title, with what the short name of each
 * raid in it stands for, and a news note's full notes behind Read more. The raids' names are
 * core's (`RAIDS`), the same that Leaf's titles shorten.
 */

import { RAIDS } from "@sequoia-leaf/core";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";

import type { Quest } from "./guild.ts";
import { button } from "./hud.ts";
import type { Part } from "./notes.ts";

/** What each raid a quest names stands for, a line each: "TCC is The Canyon Colossus". */
export const raidLines = (q: Pick<Quest, "raids">): string[] =>
  q.raids.map((raid) => `${raid.toUpperCase()} is ${RAIDS[raid]}`);

/** A quest's title, and under it, dim, what each raid it names stands for, so a short name is not a riddle. */
export const questTitle = (q: Pick<Quest, "title" | "raids">): HTMLElement =>
  el("div", "k-grow", {}, el("div", "", { text: q.title }), ...raidLines(q).map((text) => el("div", "k-d", { text })));

/** A note's full notes, shut, and the button that opens and shuts them. */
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
