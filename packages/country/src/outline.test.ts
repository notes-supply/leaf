/**
 * Every dry tile inside a home's outline is a plot's (12-13: a member's home outline claimed ground no plot held, and the
 * page called it off the map). A great estate's box holds more than 1 << 17 tiles, past which the growth of natural
 * plots reached nothing; and a built yard's land left slivers at its outline's edge.
 */
import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { NONE } from "@sequoia-leaf/factory";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";
import { readWorld } from "@sequoia-leaf/world";
import { readGrey } from "@sequoia-leaf/world/png";

import { growPlots } from "./grow.ts";
import { landOr, yardRule } from "./site.ts";
import { type WorldGround, worldSiteGround } from "./world.ts";

const data = (f: string) => fileURLToPath(import.meta.resolve(`@sequoia-leaf/world/data/${f}`));
const world = readWorld(readFileSync(data("world.json"), "utf8"));
const ground: WorldGround = {
  size: world.size,
  ground: readGrey(readFileSync(data("ground.png"))).bytes,
  height: readGrey(readFileSync(data("height.png"))).bytes,
  sites: readGrey(readFileSync(data("sites.png"))).bytes,
};

describe("every dry tile inside a home's outline is a plot's", () => {
  it("natural plots grow over a field of any size: one of a great estate's box, 358 by 484 tiles", () => {
    const [w, h] = [358, 484];
    const field = {
      free: new Uint8Array(w * h).fill(1),
      kinds: new Uint8Array(w * h),
      bands: new Uint8Array(w * h),
      w,
      h,
    };
    const grown = growPlots(field, 400, 120, 7);
    expect(grown.of.filter((p) => p < 0).length).toBe(0);
  });

  it("a built yard's land on site 10 leaves no sliver at its outline's edge", () => {
    const y = staged("large");
    const place = world.sites.findIndex((s) => s.id === 10);
    const site = world.sites[place];
    if (site === undefined) throw new Error("no site 10");
    const g = worldSiteGround(ground, site, place);
    const parts = landOr(g, yardRule(y));
    if ("refused" in parts) throw new Error(parts.refused);
    let loose = 0;
    for (let i = 0; i < g.w * g.h; i++)
      if (g.inside[i] === 1 && parts.plot[i] === NONE && parts.water[i] !== 1) loose++;
    expect(loose).toBe(0);
  }, 120_000);
});
