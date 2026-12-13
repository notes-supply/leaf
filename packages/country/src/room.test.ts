/**
 * The room a move needs (`yardRoom`, `holdsYard`): a free home the page's map marks for a member's yard is one the move
 * there lays it on. 13-12: a site whose box held a large yard but whose outline had no room for it was marked free, and
 * the move refused it ("This site has no room for your yard.").
 */
import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { staged } from "@sequoia-leaf/factory/test/yards.ts";
import { readWorld } from "@sequoia-leaf/world";
import { readGrey } from "@sequoia-leaf/world/png";

import { fits, landOr, yardNeeds, yardRule } from "./site.ts";
import { type WorldGround, worldSiteGround, yardRoom } from "./world.ts";

const data = (f: string) => fileURLToPath(import.meta.resolve(`@sequoia-leaf/world/data/${f}`));
const world = readWorld(readFileSync(data("world.json"), "utf8"));
const ground: WorldGround = {
  size: world.size,
  ground: readGrey(readFileSync(data("ground.png"))).bytes,
  height: readGrey(readFileSync(data("height.png"))).bytes,
  sites: readGrey(readFileSync(data("sites.png"))).bytes,
};
const NO_ROOM = "This site has no room for your yard.";

describe("the room a move needs", () => {
  it("is the move's own answer: a home whose box fits a large yard but whose outline has no room for it is not offered", () => {
    const y = staged("large");
    for (const p of y.land.plots) if (p.ring <= 3 && !y.plots.includes(p.plot)) y.plots.push(p.plot);
    const need = yardNeeds(y);
    const at = (id: number) => {
      const place = world.sites.findIndex((s) => s.id === id);
      const site = world.sites[place];
      if (site === undefined) throw new Error(`no site ${id}`);
      return { site, place };
    };
    // Sites 8 and 10 hold it by their box, and the move refuses both; sites 0 and 3 have room, and it lays there.
    for (const [id, room] of [
      [8, false],
      [10, false],
      [0, true],
      [3, true],
    ] as const) {
      const { site, place } = at(id);
      expect([id, fits(site, need), yardRoom(ground, site, place, need)]).toEqual([id, true, room]);
      const laid = landOr(worldSiteGround(ground, site, place), yardRule(y));
      expect([id, "refused" in laid && laid.refused === NO_ROOM]).toEqual([id, !room]);
    }
  }, 120_000);
});
