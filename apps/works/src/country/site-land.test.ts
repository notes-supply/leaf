import { describe, expect, test } from "bun:test";

import { siteLandText } from "@sequoia-leaf/country/world";
import { readWorld, SIZE } from "@sequoia-leaf/world";
import { readGrey } from "@sequoia-leaf/world/png";

import { grey } from "../grey.ts";
import { placedOn, readSiteLand } from "../home/land.ts";

const file = (f: string): URL => new URL(`../../../../packages/world/data/${f}`, import.meta.url);
const bytes = async (f: string): Promise<Uint8Array> => new Uint8Array(await Bun.file(file(f)).arrayBuffer());
const world = readWorld(await Bun.file(file("world.json")).text());
const read = {
  size: SIZE,
  ground: readGrey(await bytes("ground.png")).bytes,
  height: readGrey(await bytes("height.png")).bytes,
  sites: readGrey(await bytes("sites.png")).bytes,
};
const home = world.sites.find((s) => s.kind === "home") ?? expect.unreachable("a home site");

describe("a site's land, made off the page's thread", () => {
  test("the worker reads the world's files byte for byte as Leaf does: ground, heights and the sites' outlines", async () => {
    const [ground, height, sites] = await Promise.all(
      ["ground.png", "height.png", "sites.png"].map((f) => grey(file(f).href)),
    );
    expect([ground, height, sites]).toEqual([read.ground, read.height, read.sites]);
  });

  test("its record reads back as the land a new yard stands on, the same each time it is made", () => {
    const made = siteLandText(read, home, world.sites.indexOf(home), null);
    if (!("text" in made)) throw new Error(`refused: ${made.refused}`);
    expect(siteLandText(read, home, world.sites.indexOf(home), null)).toEqual(made);
    const land = readSiteLand(home.id, made.text, 1);
    if ("refused" in land) throw new Error(land.refused);
    expect([land.land.w, land.land.h]).toEqual([home.w, home.h]);
    const pv = placedOn(land, null);
    if ("refused" in pv) throw new Error(pv.refused);
    expect(pv.plots).toBeGreaterThan(0);
  });

  test("a record that does not read is said, not drawn", () => {
    expect(readSiteLand(home.id, "not a land", 1)).toEqual({
      refused: "This site's land does not read. Choose another.",
    });
  });
});
