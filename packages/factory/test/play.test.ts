/**
 * The owner plays thousands of seeded commands. A refusal leaves the yard as running alone to
 * that tick would. The yard and commands read back, and each command and piece takes effect.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { benchBlock, designYard, factoryLine, keep } from "./designed.ts";
import {
  boardFilled,
  clearingFilled,
  clocksOpen,
  joiningLine,
  outpostless,
  Player,
  projectStart,
  withLaunches,
} from "./player.ts";
import { generated } from "./yards.ts";

/**
 * How many commands random play gives a start: the yards with the most kinds open play longer, as with
 * 22 kinds to pick from 500 commands may build none of one, and 2,000 built no grower in the yard with
 * tier 7 done. The yard with tier 8 done builds the charger and the launch pad, five tiles by five; the
 * yard with tier 9 done, the air works and the blast furnace.
 */
const commandsFor = (name: string): number =>
  ["tier 7", "tier 8", "tier 9", "tier 10"].some((t) => name.includes(t)) ? 3000 : name.includes("tier 6") ? 2000 : 500;

/**
 * The commands told from a tick by where their owner was last there (`seen`, which every command
 * moves) alone (`hand.ts`): each changes only what ticks change too. What rides a line, and what a
 * piece holds (`clearLine`, `tipOut`); what is in hand, in line and being studied, which ticks move
 * on as each is done (`take`, `queue`, `unqueue`, `study`, `unstudy`); the board's orders, which ticks
 * fill and draw (`swap`, `handOver`); and the till (`collect`).
 */
const BY_SEEN: string[] = [
  "clearLine",
  "tipOut",
  "take",
  "queue",
  "unqueue",
  "study",
  "unstudy",
  "swap",
  "handOver",
  "collect",
];

describe("random play", () => {
  const took = new Map<string, number>();
  const starts: [string, () => F.Yard][] = [
    ["a new yard", () => F.create({ seed: 11 })],
    ["a yard at tier 1", () => F.create({ seed: 12, tier: 1 })],
    ["a yard at tier 3", () => F.create({ seed: 13, tier: 3 })],
    ["a yard with tier 4 done", () => F.create({ seed: 14, tier: 5 })],
    ["a yard with tier 5's research done", () => F.create({ seed: 15, tier: 6 })],
    ["a yard at tier 6, clocks unlocked", () => clocksOpen(F.create({ seed: 21, tier: 6 }))],
    ["a yard with tier 6's research done", () => F.create({ seed: 16, tier: 7 })],
    ["a yard with tier 7's research done", () => F.create({ seed: 17, tier: 8 })],
    ["a yard with tier 8's research done", () => F.create({ seed: 18, tier: 9 })],
    ["a yard with tier 9's research done", () => F.create({ seed: 19, tier: 10 })],
    ["a yard with tier 10 done, launches to spend", () => withLaunches(F.create({ seed: 20, tier: 11 }))],
    ["a new space project", () => projectStart(false)],
    ["a finished space project", () => projectStart(true)],
    ["a delivering yard, its board filled", boardFilled],
    ["a yard clearing a plot, all it wants delivered", clearingFilled],
    ["a generated yard", () => F.decode(F.encode(generated().y), generated().y.land) ?? F.create()],
  ];
  for (const [name, start] of starts)
    test(`${name}: a refused command changes nothing, and the yard reads back as itself`, () => {
      new Player(start(), name.length * 7919, took, true).play(commandsFor(name));
    }, 90_000);

  test("a yard with an edited Factory, a copy and one of every size plays on", () => {
    new Player(designYard(), 7919, took, true).play(200, undefined, factoryLine);
  });

  test("a change of design on a running yard replays like any other command", () => {
    const y = designYard();
    expect(keep(y, benchBlock(y))).toBeNull();
    expect(keep(y, benchBlock(y, 10, 20))).toBeNull();
    const [a, b] = y.designs;
    if (!a || !b) throw Error("missing measured designs");
    new Player(y, 7919, took, true).play(32, undefined, [
      { do: "build", kind: "box", x: 36, y: 15, dir: 0, design: a.id },
      { do: "swapBox", x: 36, y: 15, design: b.id },
    ]);
    expect(took.has("swapBox")).toBe(true);
  });

  test("joining and splitting Mills changes the owner's hand", () => {
    const y = F.create({ seed: 3, tier: 4 });
    new Player(y, 7919, took, true).play(joiningLine.length, undefined, joiningLine);
    expect(took.has("hand joinMachines")).toBe(true);
    expect(y.joined.size).toBe(0);
  });

  test("reached every kind of command and piece", () => {
    const keys = [
      ...Object.keys(F.REFUSED).filter(outpostless),
      "collect",
      // Not a piece set down with its yard, never built (the depot, an outpost's house), nor a route's docks and the unpacker, open only with an outpost.
      ...F.KINDS.filter((k) => F.FIXED[F.kind(k)] !== 1 && k !== "loading" && k !== "cartdock" && k !== "unpacker").map(
        (k) => `piece ${k}`,
      ),
    ];
    expect(keys.filter((k) => !took.has(k))).toEqual([]);
  });

  test("every command is in its owner's hand: each changes what a tick cannot, or is told by where its owner was last there", () => {
    expect(Object.keys(F.COMMANDS).filter((k) => outpostless(k) && !took.has(`hand ${k}`))).toEqual(BY_SEEN);
  });
});
