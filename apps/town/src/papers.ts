import { RAIDS } from "@sequoia-leaf/core";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";

import type { Quest } from "./guild.ts";
import { button } from "./hud.ts";
import { type Part, PLAYTESTING } from "./notes.ts";

export const raidLines = (q: Pick<Quest, "raids">): string[] =>
  q.raids.map((raid) => `${raid.toUpperCase()} is ${RAIDS[raid]}`);

export const questTitle = (q: Pick<Quest, "title" | "raids">): HTMLElement =>
  el("div", "k-grow", {}, el("div", "", { text: q.title }), ...raidLines(q).map((text) => el("div", "k-d", { text })));

/** A note's words, with `#playtesting` a link: the invite, which lands in the channel whether or not the reader has joined. */
export const noteWords = (text: string): (string | HTMLElement)[] =>
  text
    .split(PLAYTESTING.word)
    .flatMap((part, i) =>
      i === 0
        ? [part]
        : [
            el("a", "", {
              href: PLAYTESTING.invite,
              target: "_blank",
              rel: "noopener",
              style: "color: inherit",
              text: PLAYTESTING.word,
            }),
            part,
          ],
    );

export function fullNotes(parts: readonly Part[]): HTMLElement[] {
  const full = el(
    "div",
    "more",
    { hidden: true },
    ...parts.flatMap((p) => [
      el("div", "k-label", { text: p.head }),
      el("ul", "points", {}, ...p.points.map((text) => el("li", "k-read", {}, ...noteWords(text)))),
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
