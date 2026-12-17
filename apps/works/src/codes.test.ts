/**
 * Blueprint codes on the page, by what the line over the dock prints, against a stand-in Leaf: Copy
 * code for an area blueprint in hand (never a plan of the whole yard), Paste code with Select in hand
 * and nothing marked, and a pasted code kept in the place chosen, on the page and on Leaf alike: at
 * once in an empty place, on a second press over a kept one; a broken code is refused with the rules'
 * sentence and sends nothing.
 */
import { describe, expect, test } from "bun:test";

import { blueprintCode, create, play, readCommand, within, type Yard } from "@sequoia-leaf/factory";
import { designYard, gearMill } from "@sequoia-leaf/factory/test/designed.ts";
import { near, xy } from "@sequoia-leaf/factory/test/near.ts";
import { codeOfRow } from "@sequoia-leaf/factory/test/yards.ts";
import { asking, pressedTwice } from "@sequoia-leaf/kit/dom.ts";
import { press } from "@sequoia-leaf/kit/standin.ts";

import { ctx, opened, until, useFakeLeaf } from "../test/fake-leaf.ts";
import { codeIn, pasteIn, pasteKey } from "./plans.ts";
import { handSession, S } from "./state.ts";
import { cancel, hold, setTool } from "./tools.ts";
import { handPrint } from "./ui/dock.ts";

useFakeLeaf();

/** Plays a command on a yard as the rules take it, or the test fails. */
function must(y: Yard, c: Record<string, unknown>): void {
  const read = readCommand({ tick: y.tick, ...c });
  const did = read ? play(y, read) : null;
  if (!did || "refused" in did) throw new Error(`${JSON.stringify(c)} was not done`);
}

/** A yard Leaf has at a tier, every goal below it done, with a mill and a belt kept in place 0 and, at tier 5, the whole yard in place 1. */
function yard(tier = 5): Yard {
  const y = create({ seed: 5, tier });
  must(y, { do: "build", kind: "mill", ...near(5, 2), dir: 2 });
  must(y, { do: "build", kind: "belt", ...near(4, 2), dir: 2 });
  if (y.open.blueprints > 0) must(y, { do: "saveBlueprint", slot: 0, tiles: within(y, ...xy(4, 2), ...xy(5, 2)) });
  if (tier === 5) must(y, { do: "saveYard", slot: 1 });
  y.history = [];
  y.at = ctx().now;
  return y;
}

/** The commands Leaf was sent, by what each did. */
const sent = (leaf: { commands: unknown[] }): unknown[] =>
  leaf.commands.map((c) => (typeof c === "object" && c !== null && "do" in c ? c.do : null));

describe("Copy code", () => {
  test("a pasted Modular Machine can be copied again with its floor on the page and on Leaf", async () => {
    const from = designYard();
    const { tile } = gearMill(from);
    must(from, { do: "saveBlueprint", slot: 0, tiles: [tile] });
    const print = from.blueprints[0];
    const code = print && blueprintCode(print);
    if (!code) throw new Error("Missing machine code");
    const fake = await opened(yard(9));
    setTool("select");
    expect(pasteIn(1, code)).toBeNull();
    hold(1);
    expect(handPrint().copy).toEqual({ slot: 1, copied: false });
    expect(codeIn(1)).toBe(code);
    await until(() => fake.leaf.posts >= 1);
    expect(fake.leaf.yard.blueprints[1]).toEqual(print);
  });

  test("is offered for a blueprint of an area in hand, and not for a plan of the whole yard", async () => {
    await opened(yard(), 1000);
    setTool("select");
    expect(handPrint().copy).toBeNull();
    hold(0);
    expect(handPrint().copy).toEqual({ slot: 0, copied: false });
    const kept = S.world.blueprints[0];
    expect(codeIn(0)).toBe(kept ? blueprintCode(kept) : "");
    cancel();
    hold(1);
    expect([handPrint().bin?.slot, handPrint().copy, codeIn(1)]).toEqual([1, null, null]);
  });
});

describe("Paste code", () => {
  test("is not offered before the yard keeps blueprints", async () => {
    await opened(yard(2), 1000);
    setTool("select");
    expect(handPrint().paste).toBe(false);
  });

  test("is offered with Select in hand and nothing marked", async () => {
    await opened(yard(), 1000);
    setTool("select");
    expect(handPrint().paste).toBe(true);
    hold(0);
    expect(handPrint().paste).toBe(false);
  });

  test("keeps the pasted blueprint in an empty place at once, on the page and on Leaf alike", async () => {
    const fake = await opened(yard(), 1000);
    setTool("select");
    const code = codeOfRow(9, ["belt", "belt"]);
    // Pasted with spaces around it and a line break in it: Leaf is sent the code alone.
    expect(pasteIn(2, `  ${code.slice(0, 9)}\n${code.slice(9)}\n`)).toBeNull();
    expect(codeIn(2)).toBe(code);
    await until(() => fake.leaf.posts >= 1);
    await Bun.sleep(5);
    expect(sent(fake.leaf)).toEqual(["pasteBlueprint"]);
    expect(fake.leaf.commands[0]).toMatchObject({ code });
    expect(fake.leaf.yard.blueprints[2]).toEqual(S.world.blueprints[2]);
  });

  test("over a kept place, asks again for what it pastes there, and keeps it on a second press", async () => {
    await opened(yard(), 1000);
    setTool("select");
    const code = codeOfRow(9, ["belt", "belt"]);
    const key = pasteKey(0, code);
    expect(key.on).toMatch(/^paste:0:area:\d+:\d+@\d+$/);
    press();
    expect([pressedTwice(handSession(), key, () => {}), asking(key)]).toEqual([false, true]);
    // Another code over the same place is another question.
    expect(asking(pasteKey(0, `${code}A`))).toBe(false);
    press();
    expect(pressedTwice(handSession(), key, () => {})).toBe(true);
    expect(pasteIn(0, code)).toBeNull();
    expect(codeIn(0)).toBe(code);
  });

  test("a broken code is refused with the rules' sentence and sends nothing", async () => {
    const fake = await opened(yard(), 1000);
    setTool("select");
    const kept = S.world.blueprints[0];
    expect(pasteIn(0, "wb1.nothing")).toBe("That is not a blueprint code.");
    expect(S.world.blueprints[0]).toBe(kept);
    await Bun.sleep(20);
    expect(sent(fake.leaf)).toEqual([]);
  });
});
