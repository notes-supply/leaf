/**
 * A land made before leaf#923 left ground inside its home's outline on no plot ("off the map"): the sweep fills it
 * (`holesRelay`), every tile on a plot as it was, natural plots for sale grown over the rest, gated.
 */
import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { landOr, yardRule } from "@sequoia-leaf/country";
import { worldSiteGround } from "@sequoia-leaf/country/world";
import * as F from "@sequoia-leaf/factory";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";
import { readWorld } from "@sequoia-leaf/world";

import { holesRelay } from "../src/world/holes.ts";
import { holesOf, landsOf, relaid, worldGround } from "../src/world/land.ts";
import { cheapestOf } from "../src/world/relay-gate.ts";

const world = readWorld(
  readFileSync(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")), "utf8"),
);
const ground = worldGround(world.size);

/** A staged large yard laid on site `id`, its land with the plots it does not own far from its land cut out to no plot. */
function holed(id: number) {
  const place = world.sites.findIndex((s) => s.id === id);
  const site = world.sites[place];
  if (site === undefined) throw new Error(`no site ${id}`);
  const home = { ground, site, place };
  const made = relaid(home, F.encode(staged("large")), new Map());
  if ("refused" in made) throw new Error(made.why);
  const y = F.decode(made.text, landsOf(made.text, new Map([[made.record.id, made.record.body]])));
  if (y === null) throw new Error("does not read");
  const parts = landOr(worldSiteGround(ground, site, place), yardRule(y));
  if ("refused" in parts) throw new Error(parts.refused);
  // Every plot not its own nor one it could buy next (by step: the dearest ring), as main's generator left a great
  // estate's far side.
  const far = Math.max(...parts.plots.map((p) => p.ring));
  const mine = new Set<number>(y.plots);
  parts.plot.forEach((q, i) => {
    if (q !== F.NONE && !mine.has(q) && parts.plots[q]?.ring === far) parts.plot[i] = F.NONE;
  });
  const kept = parts.plots.filter((p, q) => parts.plot.includes(q) || mine.has(q) || p.ring !== far);
  const renumber = new Map(parts.plots.map((p, q) => [q, kept.indexOf(p)]));
  const plot = Uint8Array.from(parts.plot, (q) => (q === F.NONE ? F.NONE : (renumber.get(q) ?? F.NONE)));
  const body = F.landText({ ...parts, plot, plots: kept });
  const id8 = new Bun.CryptoHasher("sha256").update(body).digest("hex");
  const land = F.landFromRecord(body, id8);
  if (land === null) throw new Error("the cut land does not read");
  const placed = F.placeOn(
    y,
    land,
    null,
    y.routes.map((r) => r.length),
    "kept",
  );
  if ("refused" in placed) throw new Error(placed.refused);
  const text = F.encode(placed.yard);
  return { home, text, bodies: new Map([[id8, body]]) };
}

/** The id of the plot a tile of a yard's land is on. */
const id = (y: F.Yard, i: number) => y.land.plots[y.land.plot[i] ?? F.NONE]?.id;

describe("a land with ground inside its home's outline on no plot", () => {
  it("is filled whole: every tile on a plot as it was, the plot it could buy next at the same price, nothing held", () => {
    const { home, text, bodies } = holed(0);
    const before = F.decode(text, landsOf(text, bodies));
    if (before === null) throw new Error("does not read");
    expect(holesOf(home, before.land)).toBeGreaterThan(500);
    const done = holesRelay(home, text, bodies);
    if ("refused" in done.laid) throw new Error(done.laid.why);
    expect(done.held).toEqual([]);
    const after = F.decode(
      done.laid.text,
      landsOf(done.laid.text, new Map([[done.laid.record.id, done.laid.record.body]])),
    );
    if (after === null) throw new Error("does not read back");
    expect(holesOf(home, after.land)).toBe(0);
    // Every tile that was on a plot is on the same plot, by id, after.
    let moved = 0;
    for (let i = 0; i < before.land.plot.length; i++)
      if (before.land.plot[i] !== F.NONE && id(before, i) !== id(after, i)) moved++;
    expect(moved).toBe(0);
    expect(after.land.plots.length).toBeGreaterThan(before.land.plots.length);
    expect(cheapestOf(after)).toBe(cheapestOf(before));
  }, 120_000);

  it("is left as it is where it has none", () => {
    const place = world.sites.findIndex((s) => s.id === 0);
    const site = world.sites[place];
    if (site === undefined) throw new Error("no site 0");
    const made = relaid({ ground, site, place }, F.encode(staged("large")), new Map());
    if ("refused" in made) throw new Error(made.why);
    const done = holesRelay({ ground, site, place }, made.text, new Map([[made.record.id, made.record.body]]));
    expect(done.laid).toMatchObject({ refused: "unchanged" });
  }, 120_000);
});
