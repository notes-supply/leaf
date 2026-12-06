/**
 * Tier 9 on the page across a day: a blast furnace making steel, an air works facing down into its
 * side and crates of ingots and coal at its back, its steel into a shut crate ahead of its middle way
 * and its slag into another ahead of its right; tended by Leaf now and then across 24 hours while the
 * page runs its copy on by its own loop (`runYard`). The furnace makes steel and slag until its coal
 * runs out, and Leaf's yard and the page's copy stand at one tick with one check all the way; the page
 * never takes Leaf's yard again to be put right.
 */
import { expect, test } from "bun:test";

import {
  check,
  create,
  FACTORY,
  held,
  holderOf,
  item,
  LAND,
  litAt,
  play,
  put,
  readCommand,
  type Yard,
} from "@sequoia-leaf/factory";

import { ctx, opened, useFakeLeaf } from "../test/fake-leaf.ts";
import { S } from "./state.ts";
import { runYard } from "./yard.ts";

useFakeLeaf();

const MINUTE_MS = 60_000;

/** Gives a yard a command off the wire at its tick; one refused throws. */
function must(y: Yard, c: Record<string, unknown>): void {
  const read = readCommand({ tick: y.tick, ...c });
  const did = read ? play(y, read) : { refused: "does not read" };
  if ("refused" in did) throw new Error(`${JSON.stringify(c)}: ${did.refused}`);
}

/** Where the furnace's yard stands: its north-west corner's tile, on the guild's land south of the yard plot, from that plot's corner. */
const [OX, OZ] = [LAND.origin[0] - 6, LAND.origin[1] + 12];
/** A tile of the furnace's yard. */
const tile = (y: Yard, x: number, z: number): number => OX + x + (OZ + z) * y.land.w;

/** Puts `count` of a thing into the holder of the piece on (x, z) of the furnace's yard. */
function fill(y: Yard, x: number, z: number, name: Parameters<typeof item>[0], count: number): void {
  const r = holderOf(y, tile(y, x, z));
  for (let k = 0; k < count; k++) put(y.holders, r, item(name));
}

/** The furnace's yard: tier 9 known, the yard owning the Long Meadow and the Old Quarry south of the yard plot. */
function furnaceYard(): Yard {
  const y = create({ seed: 6, tier: 10 });
  y.at = ctx().now;
  for (const name of ["Long Meadow", "The Old Quarry"]) {
    const plot = y.land.plots.find((p) => p.name === name)?.plot ?? null;
    if (plot === null) throw new Error(`no plot named ${name}`);
    y.plots.push(plot);
  }
  const build = (kind: string, x: number, z: number, dir: number): void =>
    must(y, { do: "build", kind, x: OX + x, y: OZ + z, dir });
  // The furnace, facing east, over x 5 to 7 and rows 3 to 5: its steel out of (8, 4), its slag out of (8, 5).
  build("furnace", 6, 4, 0);
  for (const z of [4, 5]) {
    build("crate", 8, z, 0);
    must(y, { do: "crate", x: OX + 8, y: OZ + z, open: false });
  }
  // Ingots and coal from crates at its back; the air works over x 6 to 7 and rows 1 to 2, facing down into its side.
  for (const [z, name] of [
    [3, "ingot"],
    [4, "coal"],
    [5, "ingot"],
  ] as const) {
    build("crate", 4, z, 0);
    fill(y, 4, z, name, 600);
  }
  build("airworks", 6, 1, 1);
  for (const [x, z] of [
    [14, -2],
    [14, 1],
    [10, 0],
    [2, 0],
    [2, 4],
  ] as const)
    build("pylon", x, z, 0);
  y.history = [];
  return y;
}

test("a blast furnace and its air works, Leaf tending their yard now and then across a day and the page running its copy by its own loop, stand at one tick with one check all the way", async () => {
  const fake = await opened(furnaceYard());
  const [furnace, airworks] = [tile(S.world, 6, 4), tile(S.world, 6, 1)];
  expect([litAt(S.world, furnace), litAt(S.world, airworks)]).toEqual([true, true]);
  const marks = new Set([
    ...Array.from({ length: 12 }, (_, m) => m + 1),
    ...Array.from({ length: 24 }, (_, h) => (h + 1) * 60),
  ]);
  const seen: string[] = [];
  await day(1);
  // At each mark, Leaf tends its yard on to its clock, as it does.
  async function day(minute: number): Promise<void> {
    if (minute > 24 * 60) return;
    const ms = minute * MINUTE_MS;
    fake.leaf.ms = ms;
    performance.now = () => 1000 + ms;
    runYard(1000 + ms);
    // What the page sent reaches Leaf at once, as it would.
    await Bun.sleep(1);
    if (marks.has(minute)) {
      const leaf = fake.leaf.yard;
      const now = { ...ctx(), now: ctx().now + minute * MINUTE_MS };
      for (let further = true; further;) further = FACTORY.tend?.(leaf, now, () => true) ?? false;
      seen.push(`${minute}: ${leaf.tick === S.world.tick && check(leaf) === check(S.world)}`);
    }
    await day(minute + 1);
  }
  // The page was never put right: it read Leaf's yard once, as it opened.
  expect([seen, fake.leaf.reads.length]).toEqual([[...marks].map((m) => `${m}: true`), 1]);
  // It made steel, each with its slag, until its 600 coal ran out, 2 a steel: 300 of each.
  const crate = (z: number, name: Parameters<typeof item>[0]): number =>
    held(S.world.holders, holderOf(S.world, tile(S.world, 8, z)), item(name));
  expect([crate(4, "steel"), crate(5, "slag")]).toEqual([300, 300]);
}, 120_000);
