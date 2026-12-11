/** What a walk brought home, told as the party comes in: its fights, Coins and finds, and each critter's xp and levels. */
import { amount, el, pic } from "@sequoia-leaf/kit/dom.ts";
import { whole } from "@sequoia-leaf/kit/say.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";

import { button } from "../hud.ts";
import { framed, type Host } from "./panels.ts";
import { itemPic } from "./things.ts";
import { type Brought, type Grown, homeLine, placeName, placeTitle } from "./told.ts";

// A walk's bars fill once, the first time it is told: drawn again, they stand where they ended.
const told = new WeakSet<Brought>();

const pct = (share: number): string => `${Math.round(share * 100)}%`;

function grownRow(h: Host, g: Grown, changed: boolean, fresh: boolean, i: number): HTMLElement {
  const now = changed ? g.to : g.from;
  const levels = g.to.level - g.from.level;
  const fill = el("i");
  fill.style.setProperty("--v", pct(fresh ? g.from.share : g.to.share));
  const level = el("span", "cr-level", { text: `Lv ${fresh ? g.from.level : g.to.level}` });
  if (fresh)
    h.life.after(500 + i * 140, () => {
      fill.style.setProperty("--v", pct(levels > 0 ? 1 : g.to.share));
      if (levels === 0) return;
      h.life.after(460, () => {
        fill.style.transition = "none";
        fill.style.setProperty("--v", "0%");
        level.textContent = `Lv ${g.to.level}`;
        level.classList.add("k-gold");
        sfx.levelUp();
        h.life.frame(() => {
          fill.style.transition = "";
          fill.style.setProperty("--v", pct(g.to.share));
        });
      });
    });
  const becomes = g.to.form !== g.from.form;
  const name = g.called === g.from.name || g.called === g.to.name ? now.name : g.called;
  return el(
    "div",
    `k-card cr-row${becomes && changed ? " lit" : ""}`,
    { "aria-label": `${name}, level ${g.to.level}${levels > 0 ? `, up ${levels}` : ""}` },
    framed(g.species, now.form, { moonlit: g.moonlit, size: 24 }),
    el(
      "span",
      "k-grow cr-lines",
      {},
      el("span", "cr-line", {}, level, levels > 0 ? el("span", "k-leafy", { text: `+${levels}` }) : null),
      el("div", "k-bar leaf", {}, fill),
    ),
  );
}

export function broughtSheet(h: Host, b: Brought, changed: ReadonlySet<number>, done: () => void): HTMLElement[] {
  const fresh = !told.has(b);
  told.add(b);
  const place = placeName(b.place);
  const finds = b.found.map((f) =>
    el("span", "k-chip", {}, pic(itemPic(f.item), 1), el("span", "", { text: `x${f.count}` })),
  );
  const ok = button("", ["Done"], () => done());
  ok.dataset.keep = "done";
  const changing = b.grown.find((g) => g.to.form !== g.from.form && !changed.has(g.n));
  const became = b.grown.findLast((g) => g.to.form !== g.from.form && changed.has(g.n));
  const line = changing
    ? `${changing.from.name} is changing.`
    : became
      ? `${became.from.name} became ${became.to.name}.`
      : homeLine(b.why);
  return [
    el(
      "div",
      "cr-who",
      {},
      el("b", "k-title", { text: placeTitle({ name: place }) }),
      el("span", `k-grow ${changing || became ? "k-gold" : "k-read k-dim"}`, { role: "status", text: line }),
      ok,
    ),
    el(
      "div",
      "cr-tallies",
      {},
      el("span", "k-chip", { text: `Won ${b.won} of ${b.fights}` }),
      b.xp > 0 ? el("span", "k-chip lit", { text: `+${whole(b.xp)} xp each` }) : null,
      b.coins > 0 ? el("span", "k-chip", {}, amount("coin", `+${whole(b.coins)}`)) : null,
      b.sightings > 0 ? el("span", "k-chip", { text: `${b.sightings} to catch` }) : null,
      ...finds,
    ),
    el("div", "cr-grown", {}, ...b.grown.map((g, i) => grownRow(h, g, changed.has(g.n), fresh, i))),
  ];
}
