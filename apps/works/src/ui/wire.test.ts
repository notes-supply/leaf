/**
 * Tier 5 on the page: the breaker's card (what it breaks a minute at each grade, and its mix of 20 in
 * order, the next picked out on one standing), and smog as a player reads it: on a plot's card, a
 * plot's for sale, and in the Trouble view, which counts it on its button.
 */
import { expect, test } from "bun:test";

import {
  at,
  BELT,
  BREAKER,
  build,
  buyPlot,
  create,
  goal,
  holderOf,
  item,
  type Kind,
  LAND,
  MIX_OF,
  outsOf,
  plotOn,
  plotPrice,
  plotState,
  PYLON,
  rewire,
  setLevel,
  STUDY,
  unlockedBy,
  type Yard,
} from "@sequoia-leaf/factory";
import { CLEAN_GROUND, forget, learn } from "@sequoia-leaf/factory/test/goals.ts";
import type { Row } from "@sequoia-leaf/kit/card.ts";
import { aPage } from "@sequoia-leaf/kit/standin.ts";

import { opened, useFakeLeaf } from "../../test/fake-leaf.ts";
import { plotLabel } from "../borders.ts";
import { breaker, outOf } from "../kinds/breaker.ts";
import { S } from "../state.ts";
import { setTool } from "../tools.ts";
import { smoggy } from "../trouble.ts";
import type { LandHands, PlotPrint } from "./land.ts";
import {
  groundCard,
  machineRates,
  plotCard,
  standingSmogRows,
  standingSmogSections,
  standingSmogStats,
} from "./land.ts";
import { madeRows } from "./made.ts";
import { numbersOf } from "./numbers.ts";
import { printOf } from "./prints.ts";
import { itemRef, machineRef, plotRef, tileRef, unlockRef } from "./refs.ts";
import { wrongCount } from "./views.ts";

useFakeLeaf();

const WORKINGS = plotOn(LAND, "workings");

/** A yard past tier 4's commission (or with `tier` 6, all of tier 5 known) that owns today's nine plots and The Old Workings, with a mouse. */
function workings(tier = 5): Yard {
  const y = create({ seed: 5, tier });
  for (let more = true; more;) {
    const p = y.land.plots.find((q) => q.ring === 1 && plotState(y, q.plot).state === "for sale");
    more = p !== undefined;
    if (p) buyPlot(y, p.plot, plotPrice(y, p.plot), Infinity);
  }
  y.cleared.push(WORKINGS);
  buyPlot(y, WORKINGS, plotPrice(y, WORKINGS), Infinity);
  y.history = [];
  S.finger = false;
  setTool(null);
  return y;
}

/** What a kind's card explains its Smog stat with, as the page prints it now (`smogHint`). */
function hintOf(k: Kind): string {
  const p = printOf(machineRef(k));
  return p?.card === "machine" ? p.smogHint : "";
}

/** A plot's card's print as the page has it now. */
function plotPrint(name: string): PlotPrint {
  const p = printOf(plotRef(plotOn(LAND, name)));
  if (p?.card !== "plot") throw new Error("no plot card");
  return p;
}

test("the breaker's card says what it breaks a minute at each grade, and its mix of 20 in order", async () => {
  await opened(workings(6), 1_000);
  expect([1, 2, 3].map((g) => breaker.pace?.(BREAKER, g)?.value)).toEqual(["100 /min", "150 /min", "200 /min"]);
  const gives = MIX_OF[BREAKER]?.gives ?? [];
  const print = printOf(machineRef(BREAKER));
  const [row] = print?.card === "machine" ? (breaker.rows?.(print) ?? []) : [];
  expect([row?.label, row?.look, row?.things.length, row?.things.some((t) => t.lit)]).toEqual([
    "Gives, in this order",
    "icons",
    20,
    false,
  ]);
  expect(row?.things.map((t) => t.ref)).toEqual(gives.map((k) => `item:${k}`));
});

test("a standing breaker's card picks out the next thing of its mix it gives", async () => {
  const y = workings(6);
  const corner = y.land.plots.find((p) => p.plot === WORKINGS);
  const i = at(y, (corner?.x ?? 0) + 2, (corner?.y ?? 0) + 9);
  if (!build(y, BREAKER, i % y.land.w, Math.floor(i / y.land.w), 0, Infinity).ok) throw new Error("no breaker");
  y.holders.mix[holderOf(y, i)] = 5;
  await opened(y, 1_000);
  const print = printOf(tileRef(i));
  const [row] = print?.card === "standing" ? (breaker.standing?.rows?.(print) ?? []) : [];
  expect([row?.label, row?.things.flatMap((t, n) => (t.lit ? [n] : []))]).toEqual(["Gives, in this order", [5]]);
});

test("a plot the yard owns says its smog on its card: its level, what is made and cleared, and how its machines work", async () => {
  const y = workings();
  const n = y.land.plots.findIndex((p) => p.plot === WORKINGS);
  setLevel(y, n, 1240);
  await opened(y, 1_000);
  expect(plotPrint("workings").smog).toBe(
    "Smog 1,240 of 3,000. Made 0 /min. Cleared 420 /min: the ground 300, 1 redwood 120. Machines here work at 75% of their pace.",
  );
  setLevel(S.world, n, 300);
  expect(plotPrint("workings").smog).toBe(
    "Smog 300 of 3,000. Made 0 /min. Cleared 420 /min: the ground 300, 1 redwood 120. Machines here work at full pace.",
  );
  // A plot not yet the yard's says what it would clear: Long Acre has two redwoods.
  expect(plotPrint("acre").smog).toBe("Clears 540 smog /min: the ground 300, 2 redwoods 240.");
});

test("the plot's card, a smoky kind's Smog tip and the research's cards say what the yard's ground clears now", async () => {
  // Tier 7 open, neither step of the research known, and the Star folio known, so that Cleaner ground
  // may be studied once Clean ground is.
  const y = forget(workings(7), CLEAN_GROUND);
  learn(y, goal("starfolio"));
  const n = y.land.plots.findIndex((p) => p.plot === WORKINGS);
  setLevel(y, n, 1240);
  await opened(y, 1_000);
  for (const [step, ground, next] of [
    [null, 300, "Clean ground"],
    ["cleanground", 450, "Cleaner ground"],
    ["cleanerground", 600, null],
  ] as const) {
    if (step !== null) learn(S.world, goal(step));
    expect([
      plotPrint("workings").smog,
      plotPrint("acre").smog,
      hintOf(BREAKER),
      plotPrint("workings").smogDetail?.advice,
    ]).toEqual([
      `Smog 1,240 of 3,000. Made 0 /min. Cleared ${ground + 120} /min: the ground ${ground}, 1 redwood 120. Machines here work at 75% of their pace.`,
      `Clears ${ground + 240} smog /min: the ground ${ground}, 2 redwoods 240.`,
      expect.stringContaining(`Ground clears ${ground} /min and each redwood clears 120 /min.`),
      next === null
        ? expect.not.stringContaining("in Research")
        : expect.stringContaining(`${next}, in Research, makes each plot clear more smog.`),
    ]);
  }
  // Each step's card in Research shows what it unlocks as a perk: what each plot clears, up from before.
  expect(
    ["cleanground", "cleanerground"].map((id) => {
      const [u] = unlockedBy(goal(id), LAND);
      const p = u ? printOf(unlockRef(u)) : null;
      return p?.card === "perk" ? [p.unlock.name, "amount" in p.unlock ? p.unlock.amount : "", p.unlock.says] : null;
    }),
  ).toEqual([
    ["Each plot clears", "450 smog /min", "Each plot clears 450 smog /min by itself, up from 300."],
    ["Each plot clears", "600 smog /min", "Each plot clears 600 smog /min by itself, up from 450."],
  ]);
});

test("a plot at step 1 or more is in the Trouble view, by name, and counted on its button", async () => {
  const y = workings();
  const n = y.land.plots.findIndex((p) => p.plot === WORKINGS);
  await opened(y, 1_000);
  const before = wrongCount();
  setLevel(S.world, n, 2000);
  expect(smoggy(S.world)).toEqual([
    { n, plot: WORKINGS, line: "Smog on The Old Workings: its machines work at 50% of their pace." },
  ]);
  expect(wrongCount()).toBe(before + 1);
  setLevel(S.world, n, 3000);
  expect(smoggy(S.world)[0]?.line).toBe("Smog on The Old Workings: its machines work at 25% of their pace.");
});

test("a Study slowed by smog says smog slows it, not that power is short; with power short too, both", async () => {
  const y = workings(6);
  // Pylons down to The Old Workings from the depot, and a Study on its clear bottom row.
  pylons(y);
  const corner = y.land.plots.find((p) => p.plot === WORKINGS);
  const [x, z] = [(corner?.x ?? 0) + 1, (corner?.y ?? 0) + 10];
  expect(build(y, STUDY, x, z, 0, Infinity).ok).toBe(true);
  const n = y.land.plots.findIndex((p) => p.plot === WORKINGS);
  setLevel(y, n, 2000);
  await opened(y, 1_000);
  const i = at(S.world, x, z);
  expect(numbersOf(S.world, i)).toEqual([expect.stringMatching(/^Studies .+ \/min: smog slows it\.$/)]);
  // The depot's power cut by hand, and the plumbing worked out again: now power is short as well.
  Object.assign(S.world.open, { depot: 1 });
  rewire(S.world);
  expect(numbersOf(S.world, i)).toEqual([expect.stringMatching(/: power is short and smog slows it\.$/)]);
});

test("a breaker's chute is drawn at its way out whichever way it faces, placed or about to be", () => {
  const y = workings(6);
  const corner = y.land.plots.find((p) => p.plot === WORKINGS);
  const outs = ([0, 1, 2, 3] as const).map((d) => {
    const [x, z] = [(corner?.x ?? 0) + 1 + 3 * d, (corner?.y ?? 0) + 10];
    expect(build(y, BREAKER, x, z, d, Infinity).ok).toBe(true);
    const o = outsOf(y, at(y, x, z))[0];
    if (!o) throw new Error("a breaker with no way out");
    // The preview's, from the way alone, is the standing one's.
    expect(outOf(d)).toEqual([o.dx, o.dy, o.way]);
    return outOf(d).slice(0, 2).join(",");
  });
  expect(new Set(outs).size).toBe(4);
});

/** Each thing of a row as its picture's ref and its note: "item:31 40 /min". */
const noted = (row: Row | undefined): string[] =>
  (row?.things ?? []).map((t) => `${t.ref} ${typeof t.note === "string" ? t.note : ""}`);
/** Pylons down to The Old Workings from the depot. */
function pylons(y: Yard): void {
  // From the yard plot's corner (`LAND.origin`), so that the land may grow round it.
  const [x0, z0] = LAND.origin;
  for (const z of [10, 14, 18, 22, 26, 30]) build(y, PYLON, x0 + 10, z0 + z, 0, Infinity);
  for (const x of [6, 2]) build(y, PYLON, x0 + x, z0 + 32, 0, Infinity);
}

test("the breaker's card gives each thing a minute at its grade; a standing one what it gives now, no more than its belt carries", async () => {
  const y = workings(6);
  pylons(y);
  const corner = y.land.plots.find((p) => p.plot === WORKINGS);
  const [x, z] = [(corner?.x ?? 0) + 2, (corner?.y ?? 0) + 9];
  expect(build(y, BREAKER, x, z, 0, Infinity).ok).toBe(true);
  // A grade III breaker onto a grade I belt: 150 a minute of its 200.
  y.grade[at(y, x, z)] = 3;
  expect(build(y, BELT, x + 2, z, 0, Infinity).ok).toBe(true);
  await opened(y, 1_000);
  const things = (["copper", "ingot", "glass", "slag", "gear"] as const).map((n) => itemRef(item(n)));
  const each = (values: readonly string[]): string[] => things.map((t, n) => `${t} ${values[n] ?? ""} /min`);
  const machine = printOf(machineRef(BREAKER));
  const [, flat] = machine?.card === "machine" ? (breaker.rows?.(machine) ?? []) : [];
  expect([flat?.label, noted(flat)]).toEqual(["A minute", each(["40", "25", "15", "15", "5"])]);
  // 8, 5, 3, 3 and 1 of every 20 of the 150 its belt carries, as every rate is said.
  const standing = printOf(tileRef(at(S.world, x, z)));
  const [, now] = standing?.card === "standing" ? (breaker.standing?.rows?.(standing) ?? []) : [];
  expect([standing?.card === "standing" && standing.rate, noted(now)]).toEqual([
    150,
    each(["60", "38", "23", "23", "7.5"]),
  ]);
});

test("copper's and slag's cards say what they are broken from and in what, as a recipe's say what makes them", async () => {
  await opened(workings(6), 1_000);
  for (const [name, each] of [
    ["copper", "40 /min"],
    ["slag", "15 /min"],
  ] as const) {
    const print = printOf(itemRef(item(name)));
    const rows = print?.card === "item" ? madeRows(print) : [];
    expect(rows.map((r) => [r.label, noted(r)])).toEqual([
      ["Broken from", [`${itemRef(item("salvage"))} `]],
      ["In", [`${machineRef(BREAKER)} ${each}`]],
    ]);
  }
});

const NO_HANDS: LandHands = {
  clear: () => false,
  buy: () => false,
  fell: () => false,
  refuse: () => undefined,
  giveUp: () => undefined,
  dockAt: () => ({ joined: null, loading: [], outpost: false }),
  send: () => undefined,
  cart: () => undefined,
};

test("slowed machine, dirty machine, plot, and redwood cards explain smog clearly and link to the plot", async () => {
  const y = workings(6);
  pylons(y);
  const corner = y.land.plots.find((p) => p.plot === WORKINGS);
  const [x, z] = [(corner?.x ?? 0) + 1, (corner?.y ?? 0) + 10];
  expect(build(y, BREAKER, x, z, 0, Infinity).ok).toBe(true);
  expect(build(y, STUDY, x + 3, z, 0, Infinity).ok).toBe(true);
  const n = y.land.plots.findIndex((p) => p.plot === WORKINGS);
  setLevel(y, n, 2000);
  await opened(y, 1_000);

  // Dirty machine dock card shows a Smog stat when open, and hides it while locked (e.g. Glass -> Breaker at tier 0).
  const stats: { label: string; value: string; hint?: string }[] = [];
  machineRates(stats, BREAKER, 1, null, true, hintOf(BREAKER));
  expect(stats.find((s) => s.label === "Smog")?.value).toBe("100 /min");
  expect(stats.find((s) => s.label === "Smog")?.hint).toContain("Ground clears 300 /min");
  const lockedStats: { label: string; value: string; hint?: string }[] = [];
  machineRates(lockedStats, BREAKER, 1, null, false, hintOf(BREAKER));
  expect(lockedStats.find((s) => s.label === "Smog")).toBeUndefined();

  // Standing slowed breaker card shows its smog rate, balance, counterplay, and a clickable plot link.
  const standing = printOf(tileRef(at(S.world, x, z)));
  expect(standing?.card === "standing" && standing.smog?.plot).toBe(WORKINGS);
  if (standing?.card !== "standing") throw new Error("no standing print");
  // Its kind's Smog row, flat out at its grade, stays; what it makes now, slowed to half, is a second row.
  const kindRow = { label: "Smog", value: "100 /min" };
  expect(standingSmogStats([kindRow], standing.smog)).toEqual([
    kindRow,
    { label: "Smog now", value: "50 /min", ref: plotRef(WORKINGS) },
  ]);
  const smogSec = standingSmogSections(standing.smog)[0];
  expect(smogSec?.s).toBe("says");
  if (smogSec?.s === "says") {
    expect(smogSec.lines[0]?.text).toContain("Smog 2,000 of 3,000");
    expect(smogSec.lines[0]?.refs).toEqual([plotRef(WORKINGS)]);
    expect(smogSec.lines[1]?.text).toContain("Smog stays on its own plot");
  }

  // Even a clean machine on a smoky plot shows the smog balance, counterplay, and plot link.
  const cleanStanding = printOf(tileRef(at(S.world, x + 3, z)));
  expect(cleanStanding?.card === "standing" && cleanStanding.smog?.makes).toBeNull();
  if (cleanStanding?.card !== "standing") throw new Error("no clean standing print");
  const cleanSec = standingSmogSections(cleanStanding.smog)[0];
  expect(cleanSec?.s === "says" && cleanSec.lines[0]?.refs).toEqual([plotRef(WORKINGS)]);

  // Owned plot card lists thresholds, counterplay, and dirty kinds standing on the plot.
  const plotP = plotPrint("workings");
  expect(plotP.smogDetail?.steps).toContain("1,000 (75%)");
  expect(plotP.smogDetail?.sources).toEqual([{ kind: BREAKER, count: 1, across: 0, rate: "50 /min" }]);
  expect(standing.smog?.split).toEqual([]);

  // Redwood on own plot warns before felling that it removes smog clearing.
  const tree = S.world.land.trees.find((tiles) => S.world.land.plot[tiles[0] ?? 0] === n)?.[0] ?? -1;
  const treeP = printOf(tileRef(tree));
  if (treeP?.card !== "ground") throw new Error("no redwood print");

  // Full DOM card assembly (plotCard, groundCard) with the kit's stand-in page.
  const page = aPage();
  try {
    const plotDesc = plotCard(plotP, NO_HANDS);
    expect(plotDesc.rows?.find((r) => r.label === "Making smog here")?.things[0]).toMatchObject({
      ref: machineRef(BREAKER),
      name: "Breaker",
    });
    const treeDesc = groundCard(treeP, NO_HANDS);
    expect(treeDesc.actions?.[0]?.about).toContain("removes its smog clearing");
  } finally {
    page.done();
  }
});

test("a breaker across two plots is on both plots' cards with its share, and its own card says where its smog goes", async () => {
  const y = workings(6);
  pylons(y);
  const MEADOW = plotOn(LAND, "meadow");
  // On the Long Meadow's bottom row and The Old Workings' top row: half its tiles on each, its own tile on the meadow.
  const [x0, z] = [LAND.origin[0], LAND.origin[1] + 23];
  const x = [6, 7, 8, 9, 11, 12, 13].map((c) => x0 + c).find((c) => build(y, BREAKER, c, z, 0, Infinity).ok) ?? -1;
  expect(x).toBeGreaterThan(0);
  await opened(y, 1_000);
  const standing = printOf(tileRef(at(S.world, x, z)));
  if (standing?.card !== "standing") throw new Error("no standing print");
  // A grade I breaker breaks 100 a minute: 50 to each plot, the meadow (its own tile's, which slows it) first.
  expect([standing.smog?.plot, standing.smog?.makes]).toEqual([MEADOW, "100 /min"]);
  expect(standingSmogRows(standing.smog)).toEqual([
    {
      label: "Smog goes to",
      things: [
        { ref: plotRef(MEADOW), note: "50 /min" },
        { ref: plotRef(WORKINGS), note: "50 /min" },
      ],
    },
  ]);
  // Each plot's card counts its half, and lists it as shared; the corner plates say the same.
  const page = aPage();
  try {
    for (const name of ["meadow", "workings"] as const) {
      const p = plotPrint(name);
      expect([p.smog, p.smogDetail?.sources]).toEqual([
        expect.stringContaining("Made 50 /min."),
        [{ kind: BREAKER, count: 1, across: 1, rate: "50 /min" }],
      ]);
      expect(plotCard(p, NO_HANDS).rows?.find((r) => r.label === "Making smog here")?.things[0]).toMatchObject({
        ref: machineRef(BREAKER),
        count: "×1",
        note: "50 /min",
        tag: "shared",
      });
      const n = S.world.land.plots.findIndex((q) => q.plot === plotOn(LAND, name));
      expect(plotLabel(S.world, n)?.detail?.[0]).toEqual(["Made", "50 /min"]);
    }
  } finally {
    page.done();
  }
  // The machine's card says how its smog is split.
  const stats: { label: string; value: string; hint?: string }[] = [];
  machineRates(stats, BREAKER, 1, null, true, hintOf(BREAKER));
  expect(stats.find((st) => st.label === "Smog")?.hint).toContain(
    "A machine across two plots splits its smog between them by how many of its tiles are on each.",
  );
});
