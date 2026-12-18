/**
 * What an unlock is, for a screen: every field of every `Unlocks` in the tables becomes a thing with
 * a name and a sentence made from its own numbers; a number says what it was before; a number that
 * comes with its own kind is said by the kind. Every count is read from the tables.
 */
import { describe, expect, test } from "bun:test";

import { coinsText, num } from "@sequoia-leaf/core";

import * as F from "../src/index.ts";

/** Every `Unlocks` in the tables, by whose it is. */
const ALL: [string, F.Unlocks][] = [
  ["a new yard", F.START],
  ...F.GOALS.map((g): [string, F.Unlocks] => [g.id, g.unlocks]),
];
const NUMBERED = ["stops", "crate", "reach", "depot", "span", "away", "hooks", "range"] as const;
/** The first goal whose unlocks hold a field. */
const withField = (has: (u: F.Unlocks) => boolean): F.Unlocks => ALL.find(([, u]) => has(u))?.[1] ?? {};

/** The rows the plots of a step of the land put up for sale make: one each, but plots that rise in price, two or more of them, are one. */
const plotRows = (step: number | undefined): number => {
  const plots = F.LAND.plots.filter((p) => p.step === step);
  const up = plots.filter(F.rises).length;
  return plots.length - up + Math.min(up, 1);
};

describe("what is unlocked", () => {
  test("the yard names the goal and tier that will open each locked piece, grade, recipe or rocket", () => {
    const start = F.openOf([]);
    // Let each piece stand at its first grade, even where an earlier project grades it before it opens.
    const first = { ...start, kinds: new Uint8Array(F.KIND_COUNT).fill(1) };
    for (const g of F.ALL_GOALS) {
      const by = F.GOALS[g];
      if (!by) throw new Error("Missing goal");
      for (const u of F.unlockedBy(g, F.LAND)) {
        let why: string | null;
        if (u.is === "kind") why = F.locked(start, { build: u.kind });
        else if (u.is === "grade") why = F.locked(first, { build: u.kind, grade: u.grade });
        else if (u.is === "recipe") why = F.locked(start, { make: u.item });
        else if (u.is === "rocket") why = F.locked(start, { rocket: u.rocket });
        else continue;
        expect(why).toContain(by.title);
        expect(why).toContain(by.kind === "lesson" ? "lesson" : `tier ${by.tier}`);
      }
    }
  });

  test("every field of every unlock in the tables is one thing in the list, named and said, and nothing is listed twice", () => {
    for (const [id, u] of ALL) {
      const list = F.unlocked(u, F.LAND);
      const kinds = (u.kinds ?? []).map(F.kind);
      // A number that comes with its own kind, with nothing before it, is the kind's to say.
      const folded = NUMBERED.filter(
        (of) =>
          u[of] !== undefined &&
          ((of === "stops" && kinds.includes(F.STOP)) || (of === "span" && kinds.includes(F.TUNNEL))) &&
          !list.some((e) => e.is === "number" && e.of === of),
      );
      const fields =
        kinds.length +
        Object.keys(u.grades ?? {}).length +
        (u.recipes ?? []).length +
        plotRows(u.land) +
        (u.tools ?? []).length +
        (u.blueprints ? 1 : 0) +
        NUMBERED.filter((of) => u[of] !== undefined).length -
        folded.length +
        (u.board ? 1 : 0) +
        (u.first ? 1 : 0) +
        (u.ins ? 1 : 0) +
        (u.felling ? 1 : 0) +
        (u.mouths ? 1 : 0) +
        (u.autohand ? 1 : 0) +
        (u.rockets ?? []).length +
        (u.tracks ? 1 : 0) +
        (u.joining ? 1 : 0) +
        (u.underclock ? 1 : 0) +
        (u.overclock ? 1 : 0) +
        (u.slots ? 1 : 0);
      expect([id, list.length]).toEqual([id, fields]);
      for (const e of list) {
        // A sentence, begun with a capital or a number (numbers are written as numbers).
        expect([id, e.name.length > 0, /^[A-Z0-9].*\.$/.test(e.says)]).toEqual([id, true, true]);
        if (e.is === "number" || e.is === "blueprints") expect(e.amount.length).toBeGreaterThan(0);
      }
      expect(new Set(list.map((e) => `${e.is}:${e.name}`)).size).toBe(list.length);
    }
  });

  test("a kind is said by its own sentence; a grade by what it carries or makes a minute and costs, against the grade below", () => {
    const some = withField((u) => (u.kinds ?? []).length > 0);
    for (const e of F.unlocked({ kinds: some.kinds ?? [] }, F.LAND))
      if (e.is === "kind")
        expect([e.name, e.says, e.amount]).toEqual([
          F.KIND_INFO[e.kind]?.name ?? "",
          F.KIND_INFO[e.kind]?.what ?? "",
          undefined,
        ]);
    for (const [, u] of ALL)
      for (const e of F.unlocked({ grades: u.grades ?? {} }, F.LAND)) {
        if (e.is !== "grade") continue;
        expect(e.name).toBe(`${F.KIND_INFO[e.kind]?.name} ${F.numeral(e.grade)}`);
        expect(e.says).toContain(`${coinsText(F.price(e.kind, e.grade))}.`);
        const more = F.carries(e.kind)
          ? [F.carried(e.grade), F.carried(e.grade - 1)]
          : e.kind === F.GATHERER || e.kind === F.STUDY
            ? [F.makes(e.kind, e.grade, null), F.makes(e.kind, e.grade - 1, null)]
            : [(F.PACE[e.grade] ?? 0) / (F.PACE[1] ?? 1)];
        for (const v of more) expect(e.says).toContain(num(v));
        // What it carries, gathers or studies is a rate, said so many /min.
        if (more.length > 1)
          expect(e.says).toContain(`${num(more[0] ?? 0)} ${F.STUDY === e.kind ? "folios" : "items"} /min`);
      }
    expect(F.gradeSays(F.BELT, 2)).toStartWith("Carries up to 225 items /min, up from 150. A tile costs ");
    expect([1, 2, 3].map(F.numeral)).toEqual(["I", "II", "III"]);
  });

  test("a recipe is said by its machine and its parts, with their counts unless it takes one of one part", () => {
    for (const r of F.RECIPES_N) {
      const says = F.recipeSays(r.out);
      const by = (F.KIND_INFO[r.by]?.name ?? "").toLowerCase();
      expect(says.startsWith(`${/^[aeiou]/.test(by) ? "An" : "A"} ${by} makes ${F.ITEM_INFO[r.out]?.many} from `)).toBe(
        true,
      );
      // A by-product is said after it; a recipe of no parts is made from power alone.
      const beside = F.ITEM_INFO[r.also]?.name.toLowerCase();
      expect([r.out, says.endsWith(beside === undefined ? "." : `. Each comes with 1 ${beside}.`)]).toEqual([
        r.out,
        true,
      ]);
      expect([r.out, says.includes("from power alone")]).toEqual([r.out, r.from.length === 0]);
      const counted = !(r.from.length === 1 && r.need[0] === 1);
      for (const [k, part] of r.from.entries()) {
        const c = r.need[k] ?? 1;
        const word =
          c === 1 && counted ? (F.ITEM_INFO[part]?.name ?? "").toLowerCase() : (F.ITEM_INFO[part]?.many ?? "");
        expect(says).toContain(counted ? `${c} ${word}` : word);
      }
    }
    // Tier 9's two machines of their own, as their unlocks say them.
    expect(F.recipeSays(F.item("oxygen"))).toBe("An air works makes oxygen from power alone.");
    expect(F.recipeSays(F.item("steel"))).toBe(
      "A blast furnace makes steel from 2 ingots, 2 coal and 1 oxygen. Each comes with 1 slag.",
    );
  });

  test("a number says what it is now and what it was before: the largest the tables give below it, or nothing where there was none", () => {
    for (const of of NUMBERED) {
      const given = ALL.flatMap(([, u]) => (u[of] === undefined ? [] : [u[of]])).toSorted((a, b) => a - b);
      for (const [k, to] of given.entries()) {
        const [e] = F.unlocked({ [of]: to }, F.LAND);
        if (e?.is !== "number") throw new Error(`${of} is not a number`);
        const was = given.findLast((v) => v < to) ?? 0;
        expect([of, e.to, e.was]).toEqual([of, to, was]);
        expect([of, k, e.says.includes("up from")]).toEqual([of, k, was > 0]);
      }
    }
    // Blueprints, the same: how many and how large, against the ones before.
    const prints = ALL.flatMap(([, u]) => (u.blueprints ? [u.blueprints] : [])).toSorted((a, b) => a.count - b.count);
    for (const p of prints) {
      const [e] = F.unlocked({ blueprints: p }, F.LAND);
      if (e?.is !== "blueprints") throw new Error("not blueprints");
      expect(e.was.count).toBe(prints.findLast((q) => q.count < p.count)?.count ?? 0);
      expect(e.says).toContain(p.pieces.toLocaleString("en-US"));
    }
  });

  test("a tunnel's first length and the first cart stop are the kind's: shown beside it and said after its own sentence; a later one is listed", () => {
    for (const [name, of] of [
      ["tunnel", "span"],
      ["stop", "stops"],
    ] as const) {
      const first = ALL.map(([, u]) => u).find((u) => (u.kinds ?? []).includes(name) && u[of] !== undefined);
      if (!first) continue;
      const list = F.unlocked(first, F.LAND);
      const [alone] = F.unlocked({ [of]: first[of] }, F.LAND);
      const folded = list.find((e) => e.is === "kind" && e.kind === F.kind(name));
      if (alone?.is !== "number" || folded?.is !== "kind") throw new Error(`${name} is not unlocked with its ${of}`);
      expect(list.some((e) => e.is === "number" && e.of === of)).toBe(false);
      expect([folded.amount, folded.says]).toEqual([alone.amount, `${F.KIND_INFO[folded.kind]?.what} ${alone.says}`]);
    }
    expect(F.unlocked({ span: 99 }, F.LAND).map((e) => e.is)).toEqual(["number"]);
    expect(F.unlocked({ kinds: ["stop"], stops: 99 }, F.LAND).map((e) => e.is)).toEqual(["kind", "number"]);
  });

  test("a plot is said with its price, a tool by what it does, and the board by how many orders it holds", () => {
    for (const [, u] of ALL)
      for (const e of F.unlocked(u, F.LAND)) {
        if (e.is === "plot") {
          const plot = F.LAND.plots.find((p) => p.plot === e.plot);
          expect([e.name, e.price]).toEqual([
            plot?.name ?? "",
            plot ? F.plotPrice({ land: F.LAND, plots: [] }, plot.plot) : -1,
          ]);
        }
        if (e.is === "tool") expect([e.name, e.says]).toEqual([F.TOOL_INFO[e.tool].name, F.TOOL_INFO[e.tool].says]);
        if (e.is === "board") expect(e.says).toContain(String(F.HOOKS_MOST));
      }
    for (const tool of F.TOOLS) expect(F.TOOL_INFO[tool].name.length).toBeGreaterThan(0);
  });

  test("plots that rise in price, put up for sale together, are one thing: how many, from the cheapest's price, and how they rise", () => {
    const kits = F.goal("kits");
    expect(F.unlockedBy(kits, F.LAND)).toEqual([
      {
        is: "land",
        plots: F.LAND.plots
          .filter((p) => p.step === 5)
          .map((p) => p.id)
          .map((id) => F.plotOn(F.LAND, id)),
        first: F.plotOn(F.LAND, "workings"),
        price: 3500,
        name: "40 plots",
        says: "40 plots are for sale, from 3,500 Coins with your home discount. Every 500,000 Coins of land you buy, at its starting price, makes the rest 8% dearer, up to 2.152 times its starting price.",
      },
    ]);
    // Tier 6's commission puts the fourth ring up the same way. By then a yard owns plots of the second
    // and third rings (two at least, to reach it), which have raised every price: no base is said, and
    // each plot's sign says what it costs.
    expect(F.unlockedBy(F.goal("roadbed"), F.LAND)).toEqual([
      expect.objectContaining({ is: "kind", kind: F.FACTORY1 }),
      {
        is: "land",
        plots: F.LAND.plots
          .filter((p) => p.step === 6)
          .map((p) => p.id)
          .map((id) => F.plotOn(F.LAND, id)),
        first: F.plotOn(F.LAND, "barrows"),
        price: null,
        name: "32 plots",
        says: "32 plots are for sale. Each one's sign shows what it costs you. Every 500,000 Coins of land you buy, at its starting price, makes the rest 8% dearer, up to 2.152 times its starting price.",
      },
    ]);
    // Plots that do not rise are listed one by one, in the land's order.
    expect(F.unlocked({ land: 2 }, F.LAND).map((e) => [e.is, e.says])).toEqual([
      ["plot", "The Clay Bank is for sale, for 500 Coins."],
      ["plot", "Stream Bend is for sale, for 900 Coins."],
      ["plot", "The Old Quarry is for sale, for 1,500 Coins."],
    ]);
  });

  test("by a goal is the list of that goal's unlocks, so a screen asks by the goal and holds no `Unlocks`", () => {
    for (const g of F.ALL_GOALS) expect(F.unlockedBy(g, F.LAND)).toEqual(F.unlocked(F.GOALS[g]?.unlocks ?? {}, F.LAND));
  });
});

describe("the tiers", () => {
  test("every tier a goal is of has a name, and a tier is called by its number and its name", () => {
    for (const g of F.GOALS) expect([g.id, F.TIERS[g.tier]?.name !== undefined]).toEqual([g.id, true]);
    expect(F.tierName(1)).toBe(`Tier 1: ${F.TIERS[1]?.name}`);
    expect(F.tierName(F.TIERS.length)).toBe(`Tier ${F.TIERS.length}`);
  });
});
