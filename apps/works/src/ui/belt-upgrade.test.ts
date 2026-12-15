/**
 * Upgrade belts on Select's line (`belt-upgrade.ts`), on the page against a stand-in Leaf: it sends
 * Leaf the same `upgrade` command as Upgrade, with the tiles of the belts, splitters, joiners, sorters
 * and tunnels marked alone, at the rules' price for those tiles; it is drawn short of Coins as
 * Upgrade is, asks to be pressed again, and is not offered where no belt can be raised or before
 * Upgrading an area is known. With nothing marked it is Upgrade all belts.
 */
import { describe, expect, test } from "bun:test";

import {
  at,
  BELT,
  build,
  CRATE,
  create,
  goal,
  highest,
  JOINER,
  MILL,
  NONE,
  piecesAt,
  readCommand,
  reopen,
  SORTER,
  SPLITTER,
  tilesOf,
  TUNNEL,
  upgradePrice,
  type Yard,
} from "@sequoia-leaf/factory";
import { xy } from "@sequoia-leaf/factory/test/near.ts";
import { countReads } from "@sequoia-leaf/factory/test/reads.ts";
import { aPage, press } from "@sequoia-leaf/kit/standin.ts";

import { coinsAre, ctx, type FakeLeaf, isRecord, opened, until, useFakeLeaf } from "../../test/fake-leaf.ts";
import { S, toolHooks } from "../state.ts";
import { markEnd, markOver, markStart, setTool, undo } from "../tools.ts";
import { beltsButton, isBelt, pressBelts } from "./belt-upgrade.ts";
import { handPrint } from "./dock.ts";

useFakeLeaf();

/** A yard Leaf has, with every goal of the tiers below `tier` done; nothing in hand, every kind at its first grade, and a mouse. */
function yardAt(tier: number): Yard {
  const y = create({ seed: 5, tier });
  y.at = ctx().now;
  S.finger = false;
  S.grades.fill(0);
  setTool(null);
  return y;
}

/** Marks the pieces between two corners with Select. */
function mark(x0: number, y0: number, x1: number, y1: number): void {
  setTool("select");
  markStart(x0, y0);
  markOver(x1, y1);
  markEnd();
}

/** The grade of the piece on each of some tiles, near the depot. */
const gradesAt = (tiles: readonly (readonly [number, number])[]): number[] =>
  tiles.map(([dx, dy]) => S.world.grade[at(S.world, ...xy(dx, dy))] ?? 0);
/** Tiles in order. */
const order = (a: unknown, b: unknown): number => Number(a) - Number(b);
/** What was sent to Leaf, by what each command does. */
const sent = (fake: FakeLeaf): unknown[] => fake.leaf.commands.map((c) => (isRecord(c) ? c.do : null));
/** Every word in a button, as the stand-in page has it: each node's own text, and its children's. */
const words = (n: Node): string => (n.textContent ?? "") + Array.from(n.childNodes, words).join("");
/** What is said on the line over the dock, kept. */
function listen(): string[] {
  const said: string[] = [];
  toolHooks.said = (text) => void said.push(text);
  return said;
}

/** The belts, a splitter, a joiner, a sorter and a tunnel near the depot, and a mill and a crate among them, all at their first grade. */
const BELTS = [
  [-6, -5],
  [-5, -5],
  [-6, -2],
  [-5, -2],
  [-3, -2],
] as const;
/** The kind of each of `BELTS`. */
const BELT_KINDS = [BELT, BELT, SPLITTER, JOINER, SORTER];
const MILL_AT = [-4, -5] as const;
function line(y: Yard): void {
  for (const [dx, dy] of BELTS.slice(0, 2)) build(y, BELT, ...xy(dx, dy), 0, Infinity);
  build(y, MILL, ...xy(...MILL_AT), 0, Infinity);
  build(y, CRATE, ...xy(-3, -5), 0, Infinity);
  build(y, SPLITTER, ...xy(-6, -2), 0, Infinity);
  build(y, JOINER, ...xy(-5, -2), 0, Infinity);
  build(y, SORTER, ...xy(-3, -2), 0, Infinity);
  build(y, TUNNEL, ...xy(-6, 1), 0, Infinity);
}

describe("Upgrade belts", () => {
  test("Select updates both shortfalls without reading the whole yard again", async () => {
    const y = yardAt(4);
    line(y);
    await opened(y);
    setTool("select");
    const reads = countReads(S.world);
    const first = handPrint().upgrade;
    expect(first?.belts?.short).toBeGreaterThan(0);
    coinsAre(100_000);
    const start = reads();
    expect(handPrint().upgrade).toMatchObject({
      cost: first?.cost,
      short: 0,
      belts: { cost: first?.belts?.cost, short: 0 },
    });
    expect(reads() - start).toBeLessThan(y.kind.length);
  });

  test("names what it raises: belts, splitters, joiners, sorters and tunnels, and nothing else", () => {
    expect([BELT, SPLITTER, JOINER, SORTER, TUNNEL].map(isBelt)).toEqual([true, true, true, true, true]);
    expect([MILL, CRATE].map(isBelt)).toEqual([false, false]);
  });

  test("sends the upgrade command with the belts' tiles alone, at the rules' price for them, short or asked twice as Upgrade is; undo puts them back", async () => {
    const y = yardAt(4);
    line(y);
    const fake = await opened(y, 0);
    const said = listen();
    mark(...xy(-6, -5), ...xy(-3, 1));
    // The tiles of every belt marked, a tunnel's two mouths among them; the mill's and the crate's not.
    const tunnel = piecesAt(S.world, [at(S.world, ...xy(-6, 1))]);
    const tiles = [...BELTS.map(([dx, dy]) => at(S.world, ...xy(dx, dy))), ...tilesOf(S.world, tunnel)];
    expect(tiles).toHaveLength(7);
    const cost = upgradePrice(S.world, tiles);
    const upgrade = handPrint().upgrade;
    expect(cost).toBeGreaterThan(0);
    expect(upgrade?.cost).toBeGreaterThan(cost);
    // With no Coins it is offered, drawn as short of its whole price.
    expect(upgrade?.belts).toEqual({ all: false, cost, asking: false, short: cost });
    // Short by one Coin: pressed, the rules say by how much, and nothing is raised or sent.
    coinsAre(cost - 1);
    expect(handPrint().upgrade?.belts).toMatchObject({ short: 1 });
    press();
    pressBelts(false);
    expect(said).toEqual(["Not enough Coins: 1 short."]);
    expect(gradesAt(BELTS)).toEqual([1, 1, 1, 1, 1]);
    // With the Coins, the first press asks and the second raises the belts alone.
    coinsAre(cost);
    press();
    pressBelts(false);
    expect(handPrint().upgrade?.belts).toMatchObject({ asking: true, short: 0 });
    expect(gradesAt(BELTS)).toEqual([1, 1, 1, 1, 1]);
    press();
    pressBelts(false);
    const tops = BELT_KINDS.map((k) => highest(S.world.open, k));
    expect(gradesAt(BELTS)).toEqual(tops);
    expect(tops.every((g) => g > 1)).toBe(true);
    expect(gradesAt([MILL_AT, [-6, 1]])).toEqual([1, highest(S.world.open, TUNNEL)]);
    // Nothing of the belts is left to raise: Upgrade belts goes, Upgrade stays for the mill.
    expect(handPrint().upgrade).toMatchObject({ belts: null });
    expect(handPrint().upgrade?.cost).toBeGreaterThan(0);
    await until(() => fake.leaf.commands.length >= 1);
    expect(sent(fake)).toEqual(["upgrade"]);
    const command = fake.leaf.commands[0];
    expect(command).toMatchObject({ do: "upgrade", price: cost });
    // Its tiles as Leaf reads them off the wire.
    const read = isRecord(command) ? readCommand({ tick: 0, ...command }) : null;
    expect(read && "tiles" in read ? read.tiles.toSorted(order) : null).toEqual(tiles.toSorted(order));
    expect(undo()).toBe(true);
    expect(gradesAt(BELTS)).toEqual([1, 1, 1, 1, 1]);
    await until(() => fake.leaf.commands.length >= 2);
    expect(sent(fake)).toEqual(["upgrade", "undo"]);
  });

  test("is offered only where a belt can be raised, once Upgrade area is known; with nothing marked, for the whole yard", async () => {
    const y = yardAt(4);
    line(y);
    const upgrading = goal("upgrading");
    y.done = y.done.filter((g) => g !== upgrading);
    reopen(y);
    await opened(y, 100_000);
    setTool("select");
    // Belts that could be raised, but Upgrading is not known: neither button is offered.
    expect(highest(S.world.open, BELT)).toBe(4);
    expect(handPrint().upgrade).toBeNull();
    S.world.done.push(upgrading);
    reopen(S.world);
    const all = upgradePrice(
      S.world,
      [...S.world.kind.keys()].filter((i) => isBelt(S.world.kind[i] ?? NONE)),
    );
    expect(handPrint().upgrade?.belts).toEqual({ all: true, cost: all, asking: false, short: 0 });
    // The mill alone marked: Upgrade, and no Upgrade belts.
    mark(...xy(...MILL_AT), ...xy(...MILL_AT));
    expect(handPrint().upgrade).toMatchObject({ all: false, belts: null });
    expect(handPrint().upgrade?.cost).toBeGreaterThan(0);
  });

  test("is drawn as Upgrade is: its name and price, off when short, and no button at all where no belt can be raised", () => {
    const page = aPage();
    // A tip watches its button come and go from the page: here, nothing comes or goes.
    Object.defineProperty(globalThis, "MutationObserver", {
      value: class {
        observe(): void {}
        disconnect(): void {}
      },
      configurable: true,
    });
    try {
      const [some] = beltsButton({ all: false, cost: 12, asking: false, short: 0 });
      const [short] = beltsButton({ all: true, cost: 30, asking: false, short: 5 });
      expect([some && words(some), some?.dataset.act, some?.className.split(" ").includes("off")]).toEqual([
        expect.stringContaining("Upgrade belts"),
        "upgrade-belts",
        false,
      ]);
      expect([short && words(short), short?.dataset.act, short?.className.split(" ").includes("off")]).toEqual([
        expect.stringContaining("Upgrade all belts"),
        "upgrade-all-belts",
        true,
      ]);
      expect(beltsButton(null)).toEqual([]);
    } finally {
      page.done();
      Reflect.deleteProperty(globalThis, "MutationObserver");
    }
  });
});
