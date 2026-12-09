import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { create, item, LAND, landOf, NONE, placeOn, YARD_PLOT } from "@sequoia-leaf/factory";
import { GROUNDS, HEIGHT_STEP, readWorld } from "@sequoia-leaf/world";
import { readGrey } from "@sequoia-leaf/world/png";

import { FIRST_BEDS, FIRST_REDWOODS, GROWN_YARD, grownYard, STREAM_STEP, YARD_BEDS } from "./first.ts";
import { type DepositName, homeRule } from "./rule.ts";
import { landOr, landParts, yardRule } from "./site.ts";
import { stampOn } from "./stamp.ts";
import { type WorldGround, worldSiteGround } from "./world.ts";

const data = (f: string) => fileURLToPath(import.meta.resolve(`@sequoia-leaf/world/data/${f}`));
const world = readWorld(readFileSync(data("world.json"), "utf8"));
const real: WorldGround = {
  size: world.size,
  ground: readGrey(readFileSync(data("ground.png"))).bytes,
  height: readGrey(readFileSync(data("height.png"))).bytes,
  sites: null,
};
const idsTo = (ring: number) => LAND.plots.filter((p) => p.ring <= ring && p.id !== YARD_PLOT).map((p) => p.id);

/** A world of grass drawn by hand, 512 tiles a side, rising to the east, with what `paint` lays on it. */
function drawn(paint: (x: number, y: number) => (typeof GROUNDS)[number] = () => "grass"): WorldGround {
  const size = 512;
  const ground = Uint8Array.from({ length: size * size }, (_, i) =>
    GROUNDS.indexOf(paint(i % size, Math.floor(i / size))),
  );
  const side = size / HEIGHT_STEP;
  const height = Uint8Array.from({ length: side * side }, (_, i) => (i % side) * 2);
  return { size, ground, height, sites: null };
}
const site = (x: number, y: number, w: number, h: number) => ({ id: 7, x, y, w, h, gate: { x: x + w / 2, y: y + h } });

/**
 * Every tile of a land on a plot lies inside its outline, which holds none of the world's water, shallows, rock face or
 * road. (The stamp's own stream is carried on through the natural plots, as the land maker always has: `stream.ts`.)
 */
function onItsOutline(parts: ReturnType<typeof landParts>, inside: Uint8Array): void {
  expect(parts.plot.filter((p, i) => p !== NONE && inside[i] !== 1).length).toBe(0);
}

describe("a site's land made from the world's files", () => {
  it("on a home site of today's world: the yard keeps exactly the guild plots it holds, and the rest is natural, ringed by the guild land's boxes", () => {
    const at = world.sites.findIndex((s) => s.kind === "home");
    const home = world.sites[at];
    if (home === undefined) throw new Error("no home site");
    const g = worldSiteGround(real, home, at);
    const held = [...idsTo(1).slice(0, 2), ...idsTo(3).slice(-1)];
    const parts = landParts(g, homeRule(held));
    onItsOutline(parts, g.inside);
    const guild = new Set(LAND.plots.map((p) => p.id));
    expect(
      parts.plots
        .filter((p) => guild.has(p.id))
        .map((p) => p.id)
        .toSorted(),
    ).toEqual([YARD_PLOT, ...held].toSorted());
    expect(parts.plots.length).toBeLessThanOrEqual(homeRule().plots.most);
    // Natural plots in the homestead's box are of its ring, and none is nearer than the first.
    expect(Math.min(...parts.plots.filter((p) => !guild.has(p.id)).map((p) => p.ring))).toBe(1);
  });

  it("on outlines drawn by hand: an L, a site cut by a stream, and a narrow one that holds the yard plot but not what a larger yard holds", () => {
    const flat = drawn();
    const L = site(100, 100, 200, 160);
    const inL = Uint8Array.from({ length: L.w * L.h }, (_, i) => (i % L.w >= 100 && Math.floor(i / L.w) < 80 ? 0 : 1));
    const gL = worldSiteGround(flat, L, 0, inL);
    onItsOutline(landParts(gL, homeRule([])), gL.inside);

    const streamed = drawn((x) => (x >= 190 && x < 193 ? "water" : "grass"));
    const S = site(100, 100, 200, 160);
    const gS = worldSiteGround(streamed, S, 0);
    const sParts = landParts(gS, homeRule(idsTo(2)));
    onItsOutline(sParts, gS.inside);
    const sides = new Set(
      Array.from(sParts.plot).flatMap((p, i) => (p === NONE ? [] : [(i % S.w) + S.x < 190 ? "west" : "east"])),
    );
    expect([...sides].toSorted()).toEqual(["east", "west"]);

    const N = site(100, 100, 30, 200);
    const gN = worldSiteGround(flat, N, 0);
    expect(stampOn(gN, [])).not.toBeNull();
    expect(stampOn(gN, idsTo(3))).toBeNull();
    // A yard that holds its yard plot alone is placed there; a new yard asks the homestead's room, which it has not.
    onItsOutline(landParts(gN, homeRule([YARD_PLOT])), gN.inside);
    expect(landOr(gN, homeRule([]))).toEqual({ refused: "This site has no room for a new yard's first land." });
    expect(stampOn(worldSiteGround(flat, site(100, 100, 20, 200), 0), [])).toBeNull();
  });

  it("a new yard's first land, on open grass: a natural yard plot holding the guild yard's things as far out, and a first ring holding the guild's clay, sand, resin, redwoods and a stream by its step", () => {
    const flat = drawn();
    const g = worldSiteGround(flat, site(100, 100, 144, 108), 0);
    const parts = landParts(g, homeRule());
    onItsOutline(parts, g.inside);
    const guild = new Set(LAND.plots.map((p) => p.id));
    expect(parts.plots.filter((p) => guild.has(p.id)).map((p) => p.id)).toEqual([YARD_PLOT]);
    const tiles = (p: (i: number) => boolean, d: DepositName): number[] =>
      Array.from(parts.deposit.keys()).filter((i) => p(i) && parts.deposit[i] === item(d));
    const yard = (i: number): boolean => parts.plot[i] === 0;
    expect(Array.from(parts.plot).filter((p) => p === 0).length).toBe(GROWN_YARD.tiles.length);
    // Nothing stands on the yard plot but its own things: no redwood, no stream.
    expect(
      Array.from(parts.plot.keys()).filter((i) => yard(i) && (parts.trunk[i] === 1 || parts.water[i] === 1)),
    ).toEqual([]);
    const far = (i: number): number => ((i % g.w) - parts.depot[0]) ** 2 + (Math.floor(i / g.w) - parts.depot[1]) ** 2;
    for (const b of YARD_BEDS) {
      const ours = tiles(yard, b.d);
      expect(ours.length).toBeGreaterThanOrEqual(b.tiles);
      expect(ours.filter((i) => far(i) >= b.near && far(i) <= b.far).length).toBeGreaterThanOrEqual(b.tiles);
    }
    const first = (i: number): boolean => parts.plots[parts.plot[i] ?? NONE]?.ring === 1;
    // Sand, clay and resin on plots opening by step 2, every tile of them as near the depot as the guild's furthest.
    const early = (i: number): boolean => first(i) && (parts.plots[parts.plot[i] ?? NONE]?.step ?? 9) <= 2;
    for (const b of FIRST_BEDS)
      expect(tiles((i) => early(i) && far(i) <= b.far, b.d).length).toBeGreaterThanOrEqual(b.tiles);
    const trunks = Array.from(parts.trunk.keys()).filter((i) => parts.trunk[i] === 1 && first(i));
    expect(trunks.length / 4).toBeGreaterThanOrEqual(FIRST_REDWOODS);
    const streamSteps = Array.from(parts.water.keys()).flatMap((i) =>
      parts.water[i] === 1 && first(i) ? [parts.plots[parts.plot[i] ?? NONE]?.step ?? 9] : [],
    );
    expect(Math.min(...streamSteps)).toBeLessThanOrEqual(STREAM_STEP);
  });

  it("a new yard moves to another site's land, its grown yard plot and what lies in it the same; a yard on the guild's 16 by 12 keeps that", () => {
    const flat = drawn((x, y) => ((x * 7 + y * 3) % 23 === 0 ? "trees" : "grass"));
    const [a, b] = [site(40, 40, 144, 108), site(240, 300, 150, 112)];
    const ours = create({ land: landOf(landParts(worldSiteGround(flat, a, 0), homeRule())), seed: 0 });
    expect(grownYard(ours.land)).toBe(true);
    const there = landOf(landParts(worldSiteGround(flat, { ...b, id: 9 }, 0), yardRule(ours)));
    const moved = placeOn(ours, there);
    expect("refused" in moved ? moved.refused : null).toBeNull();
    const guild = create({ land: LAND, seed: 0 });
    expect(grownYard(guild.land)).toBe(false);
    const stamped = landOf(landParts(worldSiteGround(flat, b, 0), yardRule(guild)));
    expect(grownYard(stamped)).toBe(false);
    expect("refused" in placeOn(guild, stamped)).toBe(false);
  });
});
