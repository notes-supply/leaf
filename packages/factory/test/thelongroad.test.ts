/**
 * Tier 10, the long road: its tables in line-hours and by the pacing model; the steel hull, made on a
 * real bench; the rockets a pad may be set to only once researched, refused by the rules before and
 * taken after, each launched and counted toward its kinds; endless research, each track raised by
 * command at its cost, refused short of launches, at its top or before it is unlocked, and what each
 * level does to the number it raises in a real yard (a crate's room, the depot's power, the cart
 * stops, the time the yard runs unwatched, what a plot clears); the command off the wire; what a yard
 * of all this keeps and reads back as; and a staged yard that launches the long road's last heavy
 * rocket and finishes it.
 */
import { describe, expect, test } from "bun:test";

import { estimate } from "../pace/estimate.ts";
import * as F from "../src/index.ts";
import { fill as fillHand } from "./goals.ts";
import { bareYard, crate, fill, HULL, PAD, put, pylons, STEEL_HULL, THREE, until } from "./launch.ts";
import { CELL_CRATES, charge, launched, LEFT, longRoadYard, PAD_AT, PER_CRATE, raised, reach } from "./longroadyard.ts";
import { give, must } from "./yards.ts";

/** Tier 10's goals in the line-hours the tables were tuned to, as the planner counts them. */
const HOURS: readonly (readonly [string, number])[] = [
  ["hullplates", 0.83],
  ["hardhulls", 0.56],
  ["launchlog", 1.78],
  ["firstheavy", 4.03],
  ["longroad", 32.22],
  // The research at half what it was tuned to, since 12-12 (the late game's research costs half).
  ["wirepad", 66.67],
  ["roadpad", 66.67],
  ["dishpad", 77.78],
  ["heavypad", 127.8],
];
const HEAVY = F.item("heavyrocket");
const ROCKET = F.item("rocket");

/** A goal's grade III line-hours: each thing it wants, as the planner counts it. */
const lineHours = (g: F.Goal): number =>
  F.ALL_ITEMS.reduce((sum, n) => sum + F.lineHours(n, F.GOALS[g]?.want[n] ?? 0), 0);
/** Goals put on a tier after it was pitched, which its line-hours leave out: tier 9's scrap smelting (`smelter.test.ts`). */
const LATER: ReadonlySet<string> = new Set(["smelting", "smelter2", "smelter3"]);
/** A tier's own line-hours, its nodes' and its research's, but those put on it since. */
function tierHours(tier: number): { nodes: number; research: number } {
  const goals = F.ALL_GOALS.filter((g) => F.GOALS[g]?.tier === tier && !LATER.has(F.GOALS[g]?.id ?? ""));
  const sum = (node: boolean): number =>
    goals.filter((g) => F.isNode(g) === node).reduce((s, g) => s + lineHours(g), 0);
  return { nodes: sum(true), research: sum(false) };
}
/** A track's place, by its name. */
const track = (id: F.TrackId): number => F.TRACK_IDS.indexOf(id);
/** A rocket, by its id. */
const rocket = (id: string): F.Rocket => {
  const r = F.ROCKETS_N.find((k) => k.id === id);
  if (!r) throw new Error(`no rocket ${id}`);
  return r;
};

/** A rocket's work: its parts' and its charged cells'. */
const work = (r: F.Rocket): number =>
  r.parts.reduce((s, p) => s + p.need * F.workOf(p.item), r.cells * F.workOf(THREE));
/** A thing's worth for each tick of work in it. */
const rate = (n: F.Item): number => (F.ITEM_INFO[n]?.worth ?? 0) / F.workOf(n);
/** A yard with every goal of tier 10 done and launches to spend. */
const ready = (ever?: readonly number[]): F.Yard => launched(bareYard(40, 30, [35, 25], 11), ever);
/** A command off the wire, at tick 7. */
const read = (v: Record<string, unknown>): F.Command | null => F.readCommand({ ...v, tick: 7 });

describe("tier 10's tables", () => {
  test("every node and piece of research is in the line-hours it was tuned to, by the planner, within 1%", () => {
    const ten = F.ALL_GOALS.filter((g) => F.GOALS[g]?.tier === 10).map((g) => F.GOALS[g]?.id ?? "");
    expect(ten).toEqual(HOURS.map(([id]) => id));
    for (const [id, hours] of HOURS) {
      const got = lineHours(F.goal(id));
      expect([id, Math.abs(got / hours - 1) <= 0.01 ? hours : got]).toEqual([id, hours]);
    }
    expect([F.TIERS[10]?.name, F.tierName(10), F.TIERS.length]).toEqual([
      "The long road",
      "Tier 10: The long road",
      11,
    ]);
  });

  test("its research is 1.5 times tier 9's own in line-hours, and the planner's estimate from its opening 1.5 times tier 9's; its nodes are a short chain and the long road", () => {
    const [nine, ten] = [tierHours(9), tierHours(10)];
    const [e9, e10] = [estimate(9), estimate(10)];
    console.log(
      `line-hours, nodes and research: tier 9 ${nine.nodes.toFixed(1)} and ${nine.research.toFixed(1)}; tier 10 ${ten.nodes.toFixed(1)} and ${ten.research.toFixed(1)}; the planner's estimate ${e9.minutes} and ${e10.minutes} minutes`,
    );
    expect(Math.abs(ten.research / nine.research - 1.5)).toBeLessThan(0.02);
    expect(Math.abs(e10.minutes / e9.minutes - 1.5)).toBeLessThan(0.02);
    // The nodes: four short projects and the long road's eight heavy rockets, 32.2 of the 39.4 line-hours.
    expect([+ten.nodes.toFixed(1), +lineHours(F.goal("longroad")).toFixed(1)]).toEqual([39.4, 32.2]);
    expect(e10.rows.map((r) => r.goal)).toEqual([...HOURS.slice(0, 5).map(([id]) => id), "heavypad"]);
  });

  test("its goals come after every goal there was: its nodes after tier 9's, its research after tier 9's and scrap smelting's; it has no commission", () => {
    const ids = F.GOALS.map((g) => g.id);
    expect(ids.indexOf("hullplates")).toBe(ids.indexOf("tower") + 1);
    // After tier 9's research and its scrap smelting's.
    expect(ids.indexOf("wirepad")).toBe(ids.indexOf("smelter3") + 1);
    // Only the plan archive, tier 8's, comes after its research.
    expect(ids.slice(-5)).toEqual([...HOURS.slice(-4).map(([id]) => id), "planarchive"]);
    expect(
      F.ALL_GOALS.filter((g) => F.GOALS[g]?.tier === 10 && F.GOALS[g]?.kind !== "research").map(
        (g) => F.GOALS[g]?.kind,
      ),
    ).toEqual(["project", "project", "project", "project", "project"]);
    // Every goal of every tier done, the yard is at tier 10, the last, with nothing ready.
    const y = F.create({ seed: 2, tier: 11 });
    expect([y.open.tier, y.hand, F.ALL_GOALS.filter((g) => F.ready(y.open, g))]).toEqual([10, -1, []]);
  });

  test("the steel hull is the one new thing, at the end of the list: a bench bolts 1 hull section to 1 girder in 40 ticks, as long as a workshop takes over a hull", () => {
    expect(F.ITEMS.at(-1)).toBe("steelhull");
    expect(F.ITEM_COUNT).toBeLessThan(F.NONE);
    const r = F.RECIPE[STEEL_HULL];
    if (!r) throw new Error("no recipe for steel hulls");
    expect([F.kindName(r.by), r.from.map(F.itemName), r.need, r.ticks]).toEqual([
      "bench",
      ["hull", "girder"],
      [1, 1],
      40,
    ]);
    // Its bench's last recipe; no other bench recipe's parts all among its own.
    const benches = F.RECIPES_N.filter((o) => o.by === r.by);
    expect(benches.at(-1)).toBe(r);
    for (const o of benches) if (o !== r) expect(o.from.every((p) => r.from.includes(p))).toBe(false);
    const info = F.ITEM_INFO[STEEL_HULL];
    expect([info?.name, info?.many, info?.step, info?.worth, F.workOf(STEEL_HULL)]).toEqual([
      "Steel hull",
      "steel hulls",
      4,
      60,
      598,
    ]);
    // About 0.1 Coins a tick of work, past tier 9's goods'; as many line-hours as a hull section.
    expect(+(60 / 598).toFixed(3)).toBe(0.1);
    expect(F.lineHours(STEEL_HULL, 1)).toBe(F.lineHours(HULL, 1));
    expect([F.itemTier(STEEL_HULL), F.makerOf(STEEL_HULL).kind]).toEqual([10, F.BENCH]);
    expect(F.unlockedBy(F.goal("hullplates"), F.LAND).map((u) => u.says)).toEqual([
      "A bench makes steel hulls from 1 hull section and 1 girder.",
    ]);
  });

  test("each rocket's parts: the test rocket and the rocket as they were, the four after them with steel hulls; each kept by a thing of its own", () => {
    const parts = F.ROCKETS_N.map((r) => [
      r.id,
      Object.fromEntries(r.parts.map((p) => [F.itemName(p.item), p.need])),
      r.cells,
      F.itemName(r.counts),
      r.kinds.map((k) => F.LAUNCH_KINDS[k]),
      F.itemName(r.sets),
      r.withPad,
    ]);
    expect(parts).toEqual([
      ["test", { hull: 60, fuel: 240 }, 100, "testrocket", [], "testrocket", true],
      ["plain", { hull: 900, fuel: 3600 }, 1000, "rocket", ["any"], "rocket", true],
      [
        "wire",
        { telegraph: 600, lights: 600, fuel: 3600, steelhull: 900 },
        1000,
        "rocket",
        ["any", "wire"],
        "telegraph",
        false,
      ],
      [
        "road",
        { tarmac: 1500, sleeper: 1500, varnish: 1500, fuel: 3600, steelhull: 900 },
        1000,
        "rocket",
        ["any", "road"],
        "tarmac",
        false,
      ],
      [
        "dish",
        { lattice: 1500, dish: 300, fuel: 3600, steelhull: 900 },
        1000,
        "rocket",
        ["any", "dish"],
        "dish",
        false,
      ],
      ["heavy", { fuel: 8000, steelhull: 2000 }, 2500, "heavyrocket", ["any", "heavy"], "heavyrocket", false],
    ]);
    // A rocket's work is its parts' and its cells': the heavy rocket's steel hulls make it 2,568,500
    // ticks, up from 1,724,500, and its worth at the rocket's rate 104,000, up from 70,000.
    expect([work(rocket("plain")), work(rocket("heavy"))]).toEqual([F.workOf(ROCKET), F.workOf(HEAVY)]);
    expect([F.workOf(HEAVY), F.ITEM_INFO[HEAVY]?.worth]).toEqual([2_568_500, 104_000]);
    expect(Math.abs(rate(HEAVY) / rate(ROCKET) - 1)).toBeLessThan(0.005);
    // Its line-hours as the planner counts a rocket, its parts' own lines: as with hull sections.
    expect(+F.lineHours(HEAVY, 1).toFixed(2)).toBe(4.03);
  });

  test("the chain: each project ready only once the one before is done; the first unlocks the steel hull, the third endless research; the heavy rocket's needs its research", () => {
    const chain = HOURS.slice(0, 5).map(([id]) => F.GOALS[F.goal(id)]);
    expect(chain.map((g) => g?.needs.map((n) => F.GOALS[n]?.id))).toEqual([
      [],
      ["hullplates"],
      ["hardhulls"],
      ["launchlog", "heavypad"],
      ["firstheavy"],
    ]);
    expect(chain.map((g) => g?.pay)).toEqual([300_000, 400_000, 600_000, 1_500_000, 15_000_000]);
    expect(F.GOALS[F.goal("longroad")]?.want[HEAVY]).toBe(8);
    expect(F.ALL_GOALS.filter((g) => F.GOALS[g]?.unlocks.tracks === true).map((g) => F.GOALS[g]?.id)).toEqual([
      "launchlog",
    ]);
    const y = F.create({ seed: 4, tier: 10 });
    expect(F.locked(y.open, { make: STEEL_HULL })).toBe("The recipe for steel hulls is not unlocked yet");
    must(y, { do: "take", node: "hullplates" });
    fillHand(y);
    expect([F.locked(y.open, { make: STEEL_HULL }), F.locked(y.open, { tracks: true })]).toEqual([
      null,
      "Endless research is not unlocked yet",
    ]);
    for (const id of ["hardhulls", "launchlog"]) {
      must(y, { do: "take", node: id });
      fillHand(y);
    }
    expect([y.open.tracks, F.ready(y.open, F.goal("firstheavy"))]).toEqual([true, false]);
    reach(y, "heavypad");
    expect(F.ready(y.open, F.goal("firstheavy"))).toBe(true);
  });

  test("the research: each lets a pad be set to one rocket, paid in Steel folios, the two dearest with Star folios too, each once steel hulls are made", () => {
    const research = F.RESEARCH.filter((r) => r.tier === 10);
    expect(research.map((r) => [r.id, r.unlocks.rockets, r.cost, r.needs])).toEqual([
      ["wirepad", ["wire"], { steelfolio: 120_000 }, ["hardhulls"]],
      ["roadpad", ["road"], { steelfolio: 120_000 }, ["hardhulls"]],
      ["dishpad", ["dish"], { steelfolio: 105_000, star: 35_000 }, ["hardhulls"]],
      ["heavypad", ["heavy"], { steelfolio: 170_000, star: 60_000 }, ["hardhulls"]],
    ]);
    for (const r of research) {
      const [u] = F.unlockedBy(F.goal(r.id), F.LAND);
      expect(u?.is).toBe("rocket");
      // The hand-written line says nothing the unlock's sentence does not.
      const says = u?.says ?? "";
      expect(r.what.split(". ").every((s) => says.includes(s.replace(/\.$/, "")))).toBe(true);
    }
    expect(F.unlockedBy(F.goal("heavypad"), F.LAND)[0]?.says).toBe(
      "A launch pad can be set to the heavy rocket. It takes 2,000 steel hulls, 8,000 rocket fuel and 2,500 charged cells at once. Its launches feed Roots.",
    );
  });

  test("the tracks: five, each fed by one kind of launch, each level a step of the yard's own number, Nights and Crates with a top", () => {
    expect(F.TRACKS.map((t) => [t.id, t.name, t.fed, t.raises, t.step, t.top])).toEqual([
      ["sidings", "Sidings", "road", "stops", { each: 1 }, null],
      ["flywheel", "Flywheel", "wire", "depot", { percent: 5 }, null],
      ["nights", "Nights", "dish", "away", { percent: 5 }, 10],
      ["crates", "Crates", "any", "crate", { percent: 5 }, 200],
      ["roots", "Roots", "heavy", "ground", { percent: 5 }, null],
    ]);
    expect(F.TRACKS.map((t) => t.id)).toEqual([...F.TRACK_IDS]);
    // Level n costs n launches: n(n + 1) / 2 to reach it.
    expect([1, 2, 5, 10, 20].map((n) => [F.levelCost(n - 1), F.levelsCost(n)])).toEqual([
      [1, 1],
      [2, 3],
      [5, 15],
      [10, 55],
      [20, 210],
    ]);
    // A crate of the most any goal gives, at Crates' top, still counts in 16 bits.
    const crates = F.TRACKS[track("crates")];
    if (!crates) throw new Error("no Crates");
    expect(F.stepped(crates, F.CRATE_MOST, crates.top ?? 0)).toBeLessThanOrEqual(0xffff);
    // Nights at its top: half as long again as the longest time away any goal gives.
    const nights = F.TRACKS[track("nights")];
    if (!nights) throw new Error("no Nights");
    expect(F.stepped(nights, 48 * 36_000, nights.top ?? 0) / 36_000).toBe(72);
  });
});

describe("a launch pad and the rockets of tier 10", () => {
  test("refuses each rocket of tier 10 until its research is known, and takes it after, by command and as a piece stood again", () => {
    const y = bareYard(32, 30, [27, 25], 10);
    const pad = put(y, "launchpad", [14, 14], 0);
    const at = { x: 14, y: 14 };
    let was = "testrocket";
    for (const [id, research] of [
      ["wire", "wirepad"],
      ["road", "roadpad"],
      ["dish", "dishpad"],
      ["heavy", "heavypad"],
    ] as const) {
      const r = rocket(id);
      const item = F.itemName(r.sets);
      expect(give(y, { do: "recipe", ...at, item, was })).toMatchObject({
        refused: "cannot_set_recipe",
        why: `The ${r.name.toLowerCase()} is not unlocked yet.`,
      });
      // A pad set to it, stood again where none stands (as an Undo of a removal would), is refused too.
      expect(F.pieceRefusal(y.open, { kind: PAD, x: 3, y: 3, dir: 0, span: 0, recipe: r.sets })).toBe(
        `The ${r.name.toLowerCase()} is not unlocked yet`,
      );
      reach(y, research);
      must(y, { do: "recipe", ...at, item, was });
      expect([F.rocketSet(y.set[pad] ?? F.NONE)?.id, F.padAt(y, pad)?.rocket.id]).toEqual([id, id]);
      expect(F.pieceRefusal(y.open, { kind: PAD, x: 3, y: 3, dir: 0, span: 0, recipe: r.sets })).toBeNull();
      was = item;
    }
    // Kept and read back, it is set to the heavy rocket still.
    const back = F.decode(F.encode(y), y.land);
    expect([back && F.rocketSet(back.set[pad] ?? F.NONE)?.id, back && F.check(back)]).toEqual(["heavy", F.check(y)]);
  });

  test("a launch of each rocket counts toward its kinds of launch, and its thing reaches the depot", () => {
    const y = bareYard(32, 30, [27, 25], 11);
    const pad = put(y, "launchpad", [14, 14], 0);
    pylons(y);
    let was = "testrocket";
    const seen: [string, number[], string][] = [];
    for (const r of F.ROCKETS_N) {
      must(y, { do: "recipe", x: 14, y: 14, item: F.itemName(r.sets), was });
      was = F.itemName(r.sets);
      for (const p of r.parts) fill(y, pad, p.item, p.need);
      fill(y, pad, THREE, r.cells);
      const [ever, depot] = [[...y.launches.ever], y.depot[r.counts] ?? 0];
      F.step(y);
      seen.push([r.id, [...y.launches.ever].map((n, k) => n - (ever[k] ?? 0)), `${(y.depot[r.counts] ?? 0) - depot}`]);
    }
    expect(seen).toEqual([
      ["test", [0, 0, 0, 0, 0], "1"],
      ["plain", [1, 0, 0, 0, 0], "1"],
      ["wire", [1, 1, 0, 0, 0], "1"],
      ["road", [1, 0, 1, 0, 0], "1"],
      ["dish", [1, 0, 0, 1, 0], "1"],
      ["heavy", [1, 0, 0, 0, 1], "1"],
    ]);
    expect([...y.launches.spent, ...y.launches.levels]).toEqual(Array(10).fill(0));
  });

  test("a real bench makes steel hulls of hull sections and girders, 40 ticks each at grade I", () => {
    const y = bareYard(20, 12, [16, 6], 11);
    put(y, "bench", [6, 6], 0);
    must(y, { do: "recipe", x: 6, y: 6, item: "steelhull" });
    crate(y, [5, 6], 0, HULL, 20);
    crate(y, [6, 5], 1, F.item("girder"), 20);
    const out = crate(y, [7, 6], 0, STEEL_HULL, 0, true);
    pylons(y);
    until(y, 40 * 10 + 20);
    const made = F.held(y.holders, F.holderOf(y, out), STEEL_HULL);
    expect(made).toBeGreaterThanOrEqual(9);
    expect(made).toBeLessThanOrEqual(10);
  });
});

describe("endless research", () => {
  test("is refused before the scholars' log of launches unlocks it, whatever launches there are to spend", () => {
    const y = launched(bareYard(40, 30, [35, 25], 10));
    expect(give(y, { do: "raiseTrack", track: "crates", from: 0 })).toMatchObject({
      refused: "locked",
      why: "Endless research is not unlocked yet",
    });
  });

  test("each track's level n costs n launches of its kind, spent and counted; refused short of them, or at another level than the page showed", () => {
    for (const t of F.TRACKS) {
      const n = track(t.id);
      const fed = F.LAUNCH_KINDS.indexOf(t.fed);
      // Six launches of its kind: levels 1, 2 and 3, then none left for the 4th.
      const y = ready([6, 6, 6, 6, 6].map((v, k) => (k === fed ? v : 0)));
      for (const level of [1, 2, 3]) {
        must(y, { do: "raiseTrack", track: t.id, from: level - 1 });
        expect([t.id, y.launches.levels[n], y.launches.spent[fed]]).toEqual([t.id, level, F.levelsCost(level)]);
      }
      expect(F.unspentFor(y, n)).toBe(0);
      expect(give(y, { do: "raiseTrack", track: t.id, from: 3 })).toMatchObject({
        refused: "cannot_raise",
        why: "Not enough launches: level 4 takes 4, and 0 are unspent",
      });
      expect(give(y, { do: "raiseTrack", track: t.id, from: 2 })).toMatchObject({
        why: `It has changed since: ${t.name} is at level 3 now`,
      });
      // Every other kind's launches untouched.
      expect([...y.launches.spent].filter((_, k) => k !== fed)).toEqual([0, 0, 0, 0]);
    }
  });

  test("a wire launch counts for Crates and Flywheel alike, and spending it on one leaves it for the other", () => {
    const y = ready([1, 1, 0, 0, 0]);
    must(y, { do: "raiseTrack", track: "flywheel", from: 0 });
    must(y, { do: "raiseTrack", track: "crates", from: 0 });
    expect([[...y.launches.spent], [...y.launches.levels]]).toEqual([
      [1, 1, 0, 0, 0],
      [0, 1, 0, 1, 0],
    ]);
  });

  test("Crates: a crate holds 5% more of the yard's own size a level, rounded down; a real crate takes that many and reads back with them", () => {
    const y = ready();
    expect(y.open.crate).toBe(4096);
    raised(y, ["crates", "crates", "crates"]);
    expect(y.open.crate).toBe(4096 + Math.floor((4096 * 15) / 100));
    const c = crate(y, [5, 5], 0, F.item("plank"), 0, true);
    pylons(y);
    // Handed in one at a time while its own room lets it: 4,710, not 4,096.
    const rules = F.RULES[F.kind("crate")];
    const wire = y.wire ?? F.rewire(y);
    let taken = 0;
    for (; taken < 10_000; taken++) {
      if (!rules?.room(F.KIT, y, c, F.item("plank"), 0, wire)) break;
      F.put(y.holders, F.holderOf(y, c), F.item("plank"));
    }
    expect(taken).toBe(4710);
    const back = F.decode(F.encode(y), y.land);
    expect([back && F.held(back.holders, F.holderOf(back, c), F.item("plank")), back && F.check(back)]).toEqual([
      4710,
      F.check(y),
    ]);
  });

  test("Flywheel: the depot makes 5% more power a level, of what the yard's research gives it", () => {
    const y = ready();
    const before = F.power(y).supply;
    // 1,000 from "Power for the town" (12-12).
    expect(y.open.depot).toBe(1000);
    raised(y, ["flywheel", "flywheel"]);
    expect([y.open.depot, F.power(y).supply - before]).toEqual([1100, 100]);
  });

  test("Sidings: one more cart stop a level", () => {
    const y = ready();
    const stops = y.open.stops;
    for (let k = 0; k < stops; k++) must(y, { do: "build", kind: "stop", x: 2 + k, y: 2, dir: 0 });
    expect(give(y, { do: "build", kind: "stop", x: 2 + stops, y: 2, dir: 0 })).toMatchObject({
      refused: "cannot_build",
    });
    raised(y, ["sidings"]);
    expect(y.open.stops).toBe(stops + 1);
    must(y, { do: "build", kind: "stop", x: 2 + stops, y: 2, dir: 0 });
  });

  test("Nights: the yard runs 5% longer after its owner leaves a level, up to its top, level 10, 90 hours; past it, refused as full", () => {
    // 60 hours from "A tower of steel" (12-12).
    const y = ready([0, 0, 0, 60, 0]);
    expect(y.open.away).toBe(60 * 36_000);
    raised(y, ["nights"]);
    expect([y.open.away, F.stillAt(y) - y.seen.tick]).toEqual([60 * 36_000 + 108_000, 60 * 36_000 + 108_000]);
    raised(y, Array(9).fill("nights"));
    expect([y.launches.levels[track("nights")], y.open.away / 36_000]).toEqual([10, 90]);
    expect(give(y, { do: "raiseTrack", track: "nights", from: 10 })).toMatchObject({
      refused: "cannot_raise",
      why: "Nights is full: level 10 is its top",
    });
    // Its launches are left for another time: 55 spent of 60.
    expect(F.unspentFor(y, track("nights"))).toBe(5);
  });

  test("Roots: each plot's ground clears 5% more smog a level, and a plot's level falls by it", () => {
    const y = ready([0, 0, 0, 0, 3]);
    const p = y.plots[0] ?? 0;
    const tiles = y.land.plots[p]?.tiles ?? 0;
    // 130 from "The foundry" (12-12).
    expect(F.groundClears(y, p)).toBe(Math.floor((130 * tiles) / F.SMOG.area));
    raised(y, ["roots", "roots"]);
    expect([y.open.ground, F.groundClears(y, p)]).toEqual([143, Math.floor((143 * tiles) / F.SMOG.area)]);
    // A plot at 1,000 smog falls by what it clears at the next count.
    y.smog.level[p] = 1000;
    until(y, Math.ceil((y.tick + 1) / F.SMOG.every) * F.SMOG.every + 1);
    expect(y.smog.level[p]).toBe(1000 - F.groundClears(y, p));
  });

  test("off the wire: a track by its name and the level the page showed, written back the same; anything else is no command", () => {
    expect(read({ do: "raiseTrack", track: "roots", from: 4 })).toEqual({
      do: "raiseTrack",
      track: 4,
      from: 4,
      tick: 7,
    });
    expect(F.writeAct({ do: "raiseTrack", track: 4, from: 4 })).toEqual({ do: "raiseTrack", track: "roots", from: 4 });
    for (const bad of [
      { track: "moss", from: 0 },
      { track: "roots", from: -1 },
      { track: "roots", from: 1.5 },
      { track: "roots" },
      { track: 4, from: 0 },
    ])
      expect(read({ do: "raiseTrack", ...bad })).toBeNull();
  });

  test("what is open is the goals' with each level on top: the same however the yard came to it, and as read back", () => {
    const y = raised(ready(), ["crates", "flywheel", "sidings", "nights", "roots", "crates"]);
    const own = F.openOf(y.done);
    expect(F.raisedBy(own, new Uint32Array(5))).toBe(own);
    expect(F.raisedBy(own, y.launches.levels)).toEqual(y.open);
    const back = F.decode(F.encode(y), y.land);
    expect([back?.open, back && F.check(back), back && [...back.launches.levels]]).toEqual([
      y.open,
      F.check(y),
      [1, 1, 1, 2, 1],
    ]);
    // Every track's reading: its level, the number now and next, what the next level costs and how many are unspent.
    expect(
      F.ALL_TRACKS.map((n) => F.trackOf(y, n, own)).map((t) => [t.level, t.now, t.next, t.cost, t.unspent]),
    ).toEqual([
      [1, own.stops + 1, own.stops + 2, 2, 29],
      [1, 1050, 1100, 2, 29],
      [1, 2_268_000, 2_376_000, 2, 29],
      [2, 4505, 4710, 3, 77],
      [1, 136, 143, 2, 29],
    ]);
  });
});

describe("what a yard of tier 10 keeps", () => {
  test("a raised track, a pad set to a dish rocket and a steel hull on a belt: version 12 (launches), read back as itself; with none of tier 10's, as main's tier 9 yard", () => {
    const y = raised(launched(bareYard(32, 30, [27, 25], 11)), ["crates", "nights"]);
    put(y, "launchpad", [14, 14], 0);
    must(y, { do: "recipe", x: 14, y: 14, item: "dish", was: "testrocket" });
    put(y, "belt", [4, 4], 0);
    y.item[F.at(y, 4, 4)] = STEEL_HULL;
    const text = F.encode(y);
    expect(JSON.parse(text).v).toBe(F.LAUNCHED);
    const back = F.decode(text, y.land);
    expect([back && F.check(back), back && F.encode(back)]).toEqual([F.check(y), text]);
    // It names tier 10's goals and the steel hull, which a Leaf of tier 9 does not know: a newer Leaf's yard.
    const named: unknown = JSON.parse(text);
    expect(named).toMatchObject({ done: expect.arrayContaining(["launchlog"]) });
    expect(named).toHaveProperty("launches", {
      ever: { any: 80, wire: 30, road: 30, dish: 30, heavy: 30 },
      spent: { any: 1, dish: 1 },
      levels: { nights: 1, crates: 1 },
    });
  });
});

describe("the long road, by the real rules", () => {
  test("a staged yard bolts the heavy rocket's last steel hulls, takes its charged cells from crates, launches it, and the long road is finished: 15,000,000 Coins", () => {
    const y = longRoadYard();
    const road = F.goal("longroad");
    expect([F.GOALS[y.hand]?.id, y.got[road]?.[HEAVY], y.open.tier]).toEqual(["longroad", 7, 10]);
    const pad = F.at(y, PAD_AT[0], PAD_AT[1]);
    // The bench makes the last steel hulls; then the pad holds every part.
    let ticks = 0;
    while (!F.padAt(y, pad)?.ready && ticks < 5000) {
      F.step(y);
      ticks++;
    }
    expect(F.padAt(y, pad)?.ready).toBe(true);
    // A grade III bench makes one every 20 ticks.
    expect(ticks).toBeGreaterThanOrEqual(LEFT * 20);
    // Just after a beat, the crates against it are filled with charged cells, and it launches.
    until(y, Math.ceil(y.tick / F.CHARGED.beat) * F.CHARGED.beat + 1);
    charge(y);
    const paid = y.paid;
    const at = y.tick;
    while (!y.done.includes(road) && y.tick < at + 400) F.step(y);
    console.log(`the long road finished ${y.tick - at} ticks after the cells came`);
    // The depot's books: the one Something heavier took, the seven given before, and this one.
    expect([y.done.includes(road), [...y.launches.ever], y.depot[HEAVY] ?? 0]).toEqual([true, [1, 0, 0, 0, 1], 9]);
    expect((y.paid - paid) / F.MILLI).toBeGreaterThanOrEqual(15_000_000);
    expect(y.news.some((n) => n.kind === "done" && n.goal === "longroad")).toBe(true);
    // It used 2,000 steel hulls, 8,000 fuel and 2,500 charged cells, all it took; the crates keep the
    // rest, each one ready to let out among them.
    const left = F.padAt(y, pad);
    const inCrate = (x: number, z: number): number => {
      const r = F.holderOf(y, F.at(y, x, z));
      return F.held(y.holders, r, THREE) + (y.holders.out[r] === THREE ? 1 : 0);
    };
    const kept = CELL_CRATES.reduce((s, [x, z]) => s + inCrate(x, z), 0);
    expect([left?.parts.map((p) => p.held), left?.charged, kept]).toEqual([
      [0, 0],
      0,
      CELL_CRATES.length * PER_CRATE - 2500,
    ]);
  }, 60_000);
});

/** Leaf's context for a tend or a batch at a moment. */
const ctx = (now: number) => ({ now, player: { id: "p", guest: false }, seed: 9, room: 0, awards: [], postcards: {} });
const AT0 = 1_800_000_000_000;
const MINUTE_MS = 60_000;

describe("Leaf's copy and the page's", () => {
  test("a tier 10 yard with every track raised, its owner gone 59 hours, tended by Leaf and run on by the page, gives one check at every mark, and stands still at Nights' longer time away", () => {
    const start = raised(launched(longRoadYard()), [
      "crates",
      "crates",
      "flywheel",
      "sidings",
      "nights",
      "nights",
      "roots",
    ]);
    charge(start);
    const text = F.encode(start);
    const leaf = F.decode(text, start.land);
    const page = F.decode(text, start.land);
    if (!leaf || !page) throw new Error("does not read back");
    leaf.at = AT0;
    // Its owner's last command 59 hours of ticks ago: past 60 hours ("A tower of steel"), it runs on only with Nights.
    const seen = leaf.tick - 59 * 36_000;
    leaf.seen = { ...F.here(leaf), tick: seen };
    page.seen = { ...F.here(page), tick: seen };
    const marks = [
      ...Array.from({ length: 20 }, (_, m) => (m + 1) * MINUTE_MS),
      ...Array.from({ length: 8 }, (_, h) => (h + 1) * 60 * MINUTE_MS),
    ];
    for (const after of marks) {
      for (let further = true; further;) {
        let left = 7777;
        further = F.FACTORY.tend?.(leaf, ctx(AT0 + after), () => left-- > 0) ?? false;
      }
      F.stepTo(page, leaf.tick);
      expect([after, F.check(page)]).toEqual([after, F.check(leaf)]);
    }
    // Nights at level 2 runs it 66 hours, not 60: it stood still after that on both copies.
    expect([leaf.tick - seen, page.tick]).toEqual([2_376_000, leaf.tick]);
  }, 120_000);

  test("a visitor's copy that does each batch's commands at the ticks Leaf did them has Leaf's check: tracks raised, a pad set to each rocket", () => {
    const y = launched(longRoadYard());
    y.at = AT0;
    y.seen = F.here(y);
    const shown = F.readView(F.FACTORY.visit?.(y, ctx(AT0)));
    const copy = shown && F.decode(shown.yard, y.land);
    if (!copy) throw new Error("the visit does not read");
    const batches: Record<string, unknown>[][] = [
      [{ do: "raiseTrack", track: "crates", from: 0 }],
      [{ do: "recipe", x: PAD_AT[0], y: PAD_AT[1], item: "telegraph", was: "heavyrocket" }],
      [
        { do: "raiseTrack", track: "flywheel", from: 0 },
        { do: "raiseTrack", track: "crates", from: 1 },
      ],
      [{ do: "recipe", x: PAD_AT[0], y: PAD_AT[1], item: "heavyrocket", was: "telegraph" }],
      [{ do: "raiseTrack", track: "nights", from: 0 }],
    ];
    let now = AT0;
    for (const batch of batches) {
      now += 20_000;
      const at = ctx(now);
      F.FACTORY.tend?.(y, at, () => true);
      F.FACTORY.advance(y, at);
      const did: unknown[] = [];
      for (const raw of batch) {
        const c = F.FACTORY.command({ ...raw, tick: y.tick });
        if (!c) throw new Error(`${JSON.stringify(raw)} does not read`);
        const done = F.FACTORY.apply(y, c, at);
        if ("refused" in done) throw new Error(`${JSON.stringify(raw)} was refused: ${JSON.stringify(done)}`);
        did.push(F.FACTORY.echo?.(y, c));
      }
      const after = F.readAnswer(JSON.parse(JSON.stringify(F.FACTORY.answer?.(y, at))));
      if (!after) throw new Error("Leaf's answer does not read");
      for (const echo of did) {
        const c = F.readCommand(JSON.parse(JSON.stringify(echo)));
        if (!c) throw new Error(`${JSON.stringify(echo)} does not read`);
        const done = F.play(copy, c);
        if ("refused" in done) throw new Error(`${c.do} was refused on the copy: ${done.why}`);
      }
      F.stepTo(copy, after.tick);
      expect([batch[0]?.do, F.check(copy)]).toEqual([batch[0]?.do, after.check]);
    }
    expect([...copy.launches.levels]).toEqual([0, 1, 1, 2, 0]);
  }, 60_000);
});

describe("tier 10 on the guild land", () => {
  test("the steel hull is makeable with every plot owned, and the board may ask for it once the hulls that hold are in hand", () => {
    const y = F.create({ seed: 7, tier: 10 });
    y.plots = F.LAND.plots.map((p) => p.plot);
    expect(F.askable(y).map(F.itemName)).not.toContain("steelhull");
    must(y, { do: "take", node: "hullplates" });
    fillHand(y);
    must(y, { do: "take", node: "hardhulls" });
    expect(F.makeable(y).map(F.itemName)).toContain("steelhull");
    expect(F.askable(y).map(F.itemName)).toContain("steelhull");
  });
});
