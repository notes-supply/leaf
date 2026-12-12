/**
 * A plot that asks nothing to clear, on a new yard's first land on a real home site: the land of today's world gives
 * the first ring's natural plots a clearing of nothing (`{}`), and a clearing of nothing is no clearing. The yard buys
 * such a plot as it does one Coins alone buy, is never clearing it, and a yard kept clearing one reads as clearing none.
 */
import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  clearingState,
  counts,
  create,
  decode,
  encode,
  type Land,
  landFromRecord,
  plotPrice,
  plotState,
  type Yard,
} from "@sequoia-leaf/factory";
import { buying, give, must } from "@sequoia-leaf/factory/test/yards.ts";
import { readWorld } from "@sequoia-leaf/world";
import { readGrey } from "@sequoia-leaf/world/png";

import { siteLandText, type WorldGround } from "./world.ts";

const data = (f: string) => fileURLToPath(import.meta.resolve(`@sequoia-leaf/world/data/${f}`));
const world = readWorld(readFileSync(data("world.json"), "utf8"));
const real: WorldGround = {
  size: world.size,
  ground: readGrey(readFileSync(data("ground.png"))).bytes,
  height: readGrey(readFileSync(data("height.png"))).bytes,
  sites: readGrey(readFileSync(data("sites.png"))).bytes,
};

/** The first land Leaf makes for a new yard on the world's first home site, as it keeps it and a page reads it. */
function firstLand(): Land {
  const at = world.sites.findIndex((s) => s.kind === "home");
  const site = world.sites[at] ?? expect.unreachable("a home site");
  const made = siteLandText(real, site, at, null);
  if (!("text" in made)) throw new Error(`refused: ${made.refused}`);
  return landFromRecord(made.text, "c".repeat(64)) ?? expect.unreachable("a land record that reads");
}

const land = firstLand();
const lands = new Map([[land.id ?? "", land]]);
/** The plots of the land whose record keeps a clearing that asks for nothing. */
const asksNothing = land.plots.filter((p) => p.clearing !== null && p.clearing.every((n) => n === 0));

/** A new yard on the land that has opened its first plots (tier 2), and a plot of it for sale that asks nothing to clear. */
function newYard(): { y: Yard; id: string; name: string } {
  const y = create({ land, seed: 0, tier: 2 });
  const plot = asksNothing.find((p) => plotState(y, p.plot).state === "for sale") ?? expect.unreachable("one for sale");
  return { y, id: plot.id, name: plot.name };
}

const plotOf = (y: Yard, id: string) => y.land.plots.find((p) => p.id === id)?.plot ?? expect.unreachable(id);

describe("a plot that asks nothing to clear", () => {
  it("is on today's first land of a real home site", () => {
    expect(asksNothing.length).toBeGreaterThan(0);
  });

  it("needs no clearing: Clear is refused, and it is bought at its price, and stays bought after a reload", () => {
    const { y, id, name } = newYard();
    const p = plotOf(y, id);
    expect(clearingState(y, p)).toBe("none");
    expect(give(y, { do: "clearPlot", plot: id })).toMatchObject({ why: `${name} needs no clearing` });
    expect(y.clearing).toBeNull();
    const price = plotPrice(y, p);
    must(y, buying(y, id));
    const back = decode(encode(y), lands) ?? expect.unreachable("the yard reads back");
    expect([back.plots.includes(p), back.clearing, price > 0]).toEqual([true, null, true]);
  });

  it("kept as being cleared, as the rules before wrote it, reads as clearing nothing, and is bought as before", () => {
    const { y, id } = newYard();
    const p = plotOf(y, id);
    const price = plotPrice(y, p);
    y.begun = 1;
    y.clearing = { plot: p, start: "#1", want: counts(), filled: counts() };
    const back = decode(encode(y), lands) ?? expect.unreachable("the yard reads back");
    expect([back.clearing, back.begun, clearingState(back, p), plotPrice(back, p)]).toEqual([null, 1, "none", price]);
    must(back, buying(back, id));
    expect(back.plots.includes(p)).toBe(true);
  });
});
