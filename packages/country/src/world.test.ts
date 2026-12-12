import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  BELT,
  counts,
  create,
  decode,
  encode,
  item,
  LAND,
  landOf,
  NONE,
  place,
  placeOn,
  saveBlueprint,
  type Yard,
  YARD_PLOT,
} from "@sequoia-leaf/factory";
import { near, tileNear } from "@sequoia-leaf/factory/test/near.ts";
import { must } from "@sequoia-leaf/factory/test/yards.ts";
import { GROUNDS, HEIGHT_STEP, readWorld } from "@sequoia-leaf/world";
import { readGrey } from "@sequoia-leaf/world/png";

import { builtOf } from "./built.ts";
import { FIRST_BEDS, FIRST_REDWOODS, GROWN_YARD, ROLE_IDS, STREAM_STEP, YARD_BEDS } from "./first.ts";
import { curveCost, lineOf } from "./rings.ts";
import { type DepositName, homeRule } from "./rule.ts";
import { holdsOn, landOr, landParts, ruleNeeds, yardRule } from "./site.ts";
import { type WorldGround, worldSiteGround } from "./world.ts";

const data = (f: string) => fileURLToPath(import.meta.resolve(`@sequoia-leaf/world/data/${f}`));
const world = readWorld(readFileSync(data("world.json"), "utf8"));
const real: WorldGround = {
  size: world.size,
  ground: readGrey(readFileSync(data("ground.png"))).bytes,
  height: readGrey(readFileSync(data("height.png"))).bytes,
  sites: null,
};
/** A guild yard with a belt built `dx` tiles east of its depot, and owning every guild plot out to `ring`. */
function builtYard(ring = 0, dx = 3): Yard {
  const y = create({ land: LAND, seed: 0 });
  for (const p of LAND.plots) if (p.ring <= ring && !y.plots.includes(p.plot)) y.plots.push(p.plot);
  place(y, (LAND.depot[1] + 3) * LAND.w + LAND.depot[0] + dx, BELT, 0);
  return y;
}
const GUILD = new Set(LAND.plots.map((p) => p.id));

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
/**
 * A site drawn by hand, with the yard box every world site has (`Site.yard`): in the middle of its outline, as
 * `offWorldGround` makes one, of the box the yard laid there needs (`need`, a new yard's unless given), or at `at`.
 */
const site = (
  x: number,
  y: number,
  w: number,
  h: number,
  need: { readonly w: number; readonly h: number } = ruleNeeds(homeRule()),
  at: readonly [number, number] = [Math.floor((w - need.w) / 2), Math.floor((h - need.h) / 2)],
) => ({
  id: 7,
  x,
  y,
  w,
  h,
  gate: { x: x + w / 2, y: y + h },
  yard: { x: x + at[0], y: y + at[1], w: need.w, h: need.h },
});

/**
 * Every tile of a land on a plot lies inside its outline, which holds none of the world's water, shallows, rock face or
 * road. (The stamp's own stream is carried on through the natural plots, as the land maker always has: `stream.ts`.)
 */
function onItsOutline(parts: ReturnType<typeof landParts>, inside: Uint8Array): void {
  expect(parts.plot.filter((p, i) => p !== NONE && inside[i] !== 1).length).toBe(0);
}

/** What a yard set on a new land begins again: the land, what stands on it, when it was seen, and Undo's history. */
const BEGUN_AGAIN = new Set(["land", "cells", "seen", "history", "stamp"]);
/** A yard as kept, but for what it begins again on a new land (`BEGUN_AGAIN`). */
const kept = (z: Yard) => Object.entries(JSON.parse(encode(z))).filter(([k]) => !BEGUN_AGAIN.has(k));
/** The smog on a yard's yard plot. */
const smogOnYard = (z: Yard) => z.smog.level[z.land.plots.find((p) => p.id === YARD_PLOT)?.plot ?? -1];

describe("a site's land made from the world's files", () => {
  it("on a home site of today's world: a built yard's land is laid round what it built, its own natural plots at least as large as it owned, no guild plot but its yard plot", () => {
    const at = world.sites.reduce(
      (best, s, i) =>
        s.kind === "home" && s.w * s.h > (world.sites[best]?.w ?? 0) * (world.sites[best]?.h ?? 0) ? i : best,
      world.sites.findIndex((s) => s.kind === "home"),
    );
    const home = world.sites[at];
    if (home === undefined) throw new Error("no home site");
    const g = worldSiteGround(real, home, at);
    const built = builtOf(builtYard(1));
    const parts = landParts(g, homeRule(built));
    onItsOutline(parts, g.inside);
    expect(parts.plots.filter((p) => GUILD.has(p.id)).map((p) => p.id)).toEqual([YARD_PLOT]);
    const own = Array.from(parts.plot).filter((p) => p !== NONE && p < parts.owns).length;
    expect(own).toBeGreaterThanOrEqual(built.owned);
    expect(parts.plots.length).toBeLessThanOrEqual(homeRule().plots.most);
    // What it kept lies on its own plots, the ground the same, by the offset from its origin.
    const [dx, dy] = [(parts.origin?.[0] ?? 0) - built.origin[0], (parts.origin?.[1] ?? 0) - built.origin[1]];
    for (let i = 0; i < built.kept.length; i++) {
      if (built.kept[i] !== 1) continue;
      const j = (Math.floor(i / built.w) + dy) * g.w + (i % built.w) + dx;
      expect([parts.plot[j] !== NONE && (parts.plot[j] ?? NONE) < parts.owns, parts.deposit[j]]).toEqual([
        true,
        built.deposit[i],
      ]);
    }
  });

  it("on outlines drawn by hand: an L, a site cut by a stream, and a narrow one that holds no yard", () => {
    const flat = drawn();
    const L = site(100, 100, 200, 160, ruleNeeds(homeRule()), [20, 90]);
    const inL = Uint8Array.from({ length: L.w * L.h }, (_, i) => (i % L.w >= 100 && Math.floor(i / L.w) < 80 ? 0 : 1));
    const gL = worldSiteGround(flat, L, 0, inL);
    onItsOutline(landParts(gL, homeRule()), gL.inside);

    const streamed = drawn((x) => (x >= 190 && x < 193 ? "water" : "grass"));
    const S = site(100, 100, 200, 160, ruleNeeds(homeRule(builtOf(builtYard(1)))));
    const gS = worldSiteGround(streamed, S, 0);
    const sParts = landParts(gS, homeRule(builtOf(builtYard(1))));
    onItsOutline(sParts, gS.inside);
    const sides = new Set(
      Array.from(sParts.plot).flatMap((p, i) => (p === NONE ? [] : [(i % S.w) + S.x < 190 ? "west" : "east"])),
    );
    expect([...sides].toSorted()).toEqual(["east", "west"]);

    const gN = worldSiteGround(flat, site(100, 100, 14, 200), 0);
    expect(landOr(gN, homeRule(builtOf(builtYard(1))))).toEqual({ refused: "This site has no room for your yard." });
    expect(landOr(gN, homeRule())).toEqual({ refused: "This site has no room for a new yard's first land." });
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
    // The role plots cost the guild plots whose roles they take; the other first-ring plots together the guild ring's
    // price curve for as many tiles, each rounded up.
    // The role plots come right after the yard plot, in `ROLE_IDS`' order.
    expect(parts.plots.slice(1, 4).map((q) => q.price)).toEqual(
      ROLE_IDS.map((id) => LAND.plots.find((q) => q.id === id)?.price ?? -1),
    );
    const tilesOf = (k: number): number => Array.from(parts.plot).filter((p) => p === k).length;
    const rest = parts.plots.filter((q, k) => q.ring === 1 && k > 3);
    const exact = curveCost(
      lineOf(1, new Set(ROLE_IDS)),
      0,
      rest.reduce((a, q) => a + tilesOf(parts.plots.indexOf(q)), 0),
    );
    const paid = rest.reduce((a, q) => a + q.price, 0);
    expect(paid).toBeGreaterThanOrEqual(exact);
    expect(paid).toBeLessThanOrEqual(exact * 1.1 + 100 * rest.length);
    // Each bed on plots opening by its guild plot's step (sand and clay 2, resin 3, the opener's 1), every tile of it as
    // near the depot as the guild's furthest.
    const stepOf = { opener: 1, stream: 2, resin: 3 } as const;
    for (const b of FIRST_BEDS) {
      const early = (i: number): boolean =>
        first(i) && (parts.plots[parts.plot[i] ?? NONE]?.step ?? 9) <= stepOf[b.role];
      expect(tiles((i) => early(i) && far(i) <= b.far, b.d).length).toBeGreaterThanOrEqual(b.tiles);
    }
    // The guild first ring's redwoods on the first two rings, each role plot its guild plot's.
    const nearRings = (i: number): boolean => (parts.plots[parts.plot[i] ?? NONE]?.ring ?? 9) <= 2;
    const trunks = Array.from(parts.trunk.keys()).filter((i) => parts.trunk[i] === 1 && nearRings(i));
    expect(trunks.length / 4).toBeGreaterThanOrEqual(FIRST_REDWOODS);
    const streamSteps = Array.from(parts.water.keys()).flatMap((i) =>
      parts.water[i] === 1 && first(i) ? [parts.plots[parts.plot[i] ?? NONE]?.step ?? 9] : [],
    );
    expect(Math.min(...streamSteps)).toBeLessThanOrEqual(STREAM_STEP);
  });

  it("a yard moves to another site's land: a new yard's on its depot, a built yard's land laid round what it built, its belt by its depot as it was", () => {
    const flat = drawn((x, y) => ((x * 7 + y * 3) % 23 === 0 ? "trees" : "grass"));
    const [a, b] = [site(40, 40, 144, 108), site(240, 300, 150, 112)];
    const ours = create({ land: landOf(landParts(worldSiteGround(flat, a, 0), homeRule())), seed: 0 });
    const rule = yardRule(ours);
    const there = landParts(worldSiteGround(flat, { ...b, id: 9 }, 0), rule);
    const moved = placeOn(ours, landOf(there), holdsOn(rule.home?.built ?? null, there));
    if ("refused" in moved) throw new Error(moved.refused);
    expect(moved.yard.kind[there.depot[1] * there.w + there.depot[0]]).toBe(
      ours.kind[ours.land.depot[1] * ours.land.w + ours.land.depot[0]],
    );
    // A built yard carries every plot it could buy whole (12-11, the lead): a site with room for them all round its land.
    const guild = builtYard(1);
    const guildRule = yardRule(guild);
    const laid = landParts(worldSiteGround(flat, site(200, 240, 220, 170, ruleNeeds(guildRule)), 0), guildRule);
    const placed = placeOn(guild, landOf(laid), holdsOn(guildRule.home?.built ?? null, laid));
    if ("refused" in placed) throw new Error(placed.refused);
    const y = placed.yard;
    expect(y.kind[(y.land.depot[1] + 3) * y.land.w + y.land.depot[0] + 3]).toBe(BELT);
    expect(y.plots.length).toBe(laid.owns);
  });

  it("a guild yard that built nothing but its depot takes a new yard's land, the oval, its depot on the land's", () => {
    const flat = drawn((x, y) => ((x * 7 + y * 3) % 23 === 0 ? "trees" : "grass"));
    const empty = create({ land: LAND, seed: 0 });
    const rule = yardRule(empty);
    expect(rule.home?.built?.fresh).toBe(true);
    const parts = landParts(worldSiteGround(flat, site(240, 300, 150, 112), 0), rule);
    const placed = placeOn(empty, landOf(parts), holdsOn(rule.home?.built ?? null, parts));
    if ("refused" in placed) throw new Error(placed.refused);
    expect(placed.yard.land.depot).toEqual(parts.depot);
    expect(placed.yard.kind[parts.depot[1] * parts.w + parts.depot[0]]).not.toBe(NONE);
  });

  it("a yard as made is set on a new yard's land whole: only its depot's tile, its `seen` and its Undo history begin again", () => {
    const flat = drawn((x, y) => ((x * 7 + y * 3) % 23 === 0 ? "trees" : "grass"));
    // Every goal of tiers 0 to 2 done (the drawing board among them, for plans).
    const y = create({ land: LAND, seed: 7, tier: 3 });
    // A belt built, kept as a plan and taken up again: Undo history, a plan and spare pieces, and nothing standing.
    must(y, { do: "build", kind: "belt", ...near(3, 0), dir: 0 });
    expect(saveBlueprint(y, 0, [tileNear(3, 0)])).toBeNull();
    must(y, { do: "remove", ...near(3, 0) });
    // Stock, Coins and research, and smog left on the yard plot by what stood there.
    y.depot[item("plank")] = 40;
    y.till = 2500;
    y.launches.ever[0] = 1;
    const yardPlot = LAND.plots.find((p) => p.id === YARD_PLOT)?.plot ?? -1;
    y.smog.level[yardPlot] = 900;
    const back = decode(encode(y), new Map());
    if (back === null) throw new Error("the yard does not read back");
    const rule = yardRule(y);
    expect(rule.home?.built?.fresh).toBe(true);
    const parts = landParts(worldSiteGround(flat, site(240, 300, 150, 112), 0), rule);
    const land = landOf(parts);
    const placed = placeOn(y, land, holdsOn(rule.home?.built ?? null, parts));
    if ("refused" in placed) throw new Error(placed.refused);
    expect(kept(placed.yard)).toEqual(kept(back));
    expect([Array.from(placed.yard.spare), placed.yard.open, placed.yard.blueprints]).toEqual([
      Array.from(back.spare),
      back.open,
      back.blueprints,
    ]);
    expect([smogOnYard(placed.yard), back.history.length > 0, placed.yard.history.length]).toEqual([900, true, 0]);
    expect(placed.yard.kind[land.depot[1] * land.w + land.depot[0]]).toBe(
      back.kind[LAND.depot[1] * LAND.w + LAND.depot[0]],
    );
  });

  it("a yard clearing, having cleared or with smog on a plot past its yard plot is built, and is laid round what it built", () => {
    const homestead = LAND.plots.find((p) => p.id !== YARD_PLOT && p.ring === 1);
    if (homestead === undefined) throw new Error("The guild land has no first-ring plot but its yard plot.");
    const { plot } = homestead;
    const clearing = create({ land: LAND, seed: 0 });
    clearing.clearing = { plot, start: "#1", want: counts(), filled: counts() };
    const cleared = create({ land: LAND, seed: 0 });
    cleared.cleared.push(plot);
    const smoggy = create({ land: LAND, seed: 0 });
    smoggy.smog.level[plot] = 900;
    for (const y of [clearing, cleared, smoggy]) expect(builtOf(y).fresh).toBe(false);
  });
});
