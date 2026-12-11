/** A critter as a card of the collection's making (`collectart.ts`), for the hollow's shelf and for a catch. */
import type { CritterView } from "@sequoia-leaf/critters";
import { critterFrames } from "@sequoia-leaf/figures/critterpics.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import type { Ctx } from "@sequoia-leaf/kit/util.ts";

import { cardOf, type Geo } from "../collectart.ts";
import { dither } from "./scenery.ts";
import { calledOf, formNo, kindOf, shareOf } from "./told.ts";

const RICH_FROM = 20;
const NIGHT = ["#11122a", "#1a1d40", "#262e5c", "#36447a"] as const;

/** A moonlit critter's card stands in a night of its own: the moon up, a few stars, dark ground. */
function moonGround(g: Ctx, geo: Geo): void {
  const ground = geo.feet - geo.s;
  for (let y = geo.rim; y < geo.rim + geo.fh; y++)
    for (let x = geo.rim; x < geo.rim + geo.fw; x++) {
      const v = ((y - geo.rim) / (ground - geo.rim)) * 2.4;
      const tone = y > ground ? 0 : Math.min(3, Math.floor(v) + (dither(x, y) < v % 1 ? 2 : 1));
      R(g, x, y, 1, 1, NIGHT[tone] ?? NIGHT[0]);
    }
  const r = Math.max(2, Math.round(geo.s * 1.6));
  const [mx, my] = [geo.rim + geo.fw - r * 2 - geo.s, geo.rim + geo.s * 2 + r * 2];
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++)
      if (Math.hypot(dx, dy) <= r + 0.2) R(g, mx + dx, my + dy, 1, 1, dx + dy > r * 0.7 ? "#8faad6" : "#d3e6ff");
  for (let n = 0; n < 4 * geo.s; n++)
    R(
      g,
      geo.rim + 1 + ((n * 37) % (geo.fw - 2)),
      geo.rim + 1 + ((n * 23) % Math.max(1, ground - geo.rim - 2)),
      1,
      1,
      n % 3 ? "#8faad6" : "#d3e6ff",
    );
}
const MOON = { key: "moonlit", draw: moonGround };

/** Its rarity's frame, its level's share as a bar where a figure's copies are gems, a night of its own if moonlit. */
export function cardFor(
  c: CritterView,
  geo: Geo,
  tag: "button" | "div",
  stage: HTMLElement | null = null,
): { slot: HTMLElement; card: HTMLElement } {
  const form = formNo(c.species, c.level);
  const made = cardOf(
    {
      key: String(c.n),
      name: calledOf(c),
      rarity: kindOf(c.species)?.rarity ?? "Leafkin",
      level: c.level,
      owned: true,
      grown: { share: shareOf(c), full: c.toNext === null, rich: c.level >= RICH_FROM },
      pictures: { frames: critterFrames(c.species, form, c.moonlit), key: `critter/${c.species}/${form}/${c.moonlit}` },
      ...(c.moonlit ? { ground: MOON } : {}),
    },
    geo,
    tag,
    stage,
  );
  made.card.append(el("span", "cc-lv", { text: String(c.level) }));
  return made;
}
