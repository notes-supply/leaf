/**
 * A crate's card offers how many items it holds at most: each size below what every crate of the yard
 * holds, then all of that, chosen as the crate is told. The yard draws a crate told fewer as a small one.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { at, BELT, CRATE, crateHolds, create, play, readCommand } from "@sequoia-leaf/factory";
import { aPage } from "@sequoia-leaf/kit/standin.ts";

import { crateBlocks, type CratePrint, sizePrint, smallCrate } from "./crate.ts";

const away = { take: (): void => undefined };
beforeAll(() => {
  away.take = aPage().done;
});
afterAll(() => away.take());

const print = (told: number | null, all = 2048, visiting = false): CratePrint => ({
  size: { told, all },
  visiting,
});
/** A press on one of the controls of a choice (`body`), as the row they are in hears it. */
function click(body: Element, control: Element | undefined): void {
  const e = new Event("click");
  Object.defineProperty(e, "target", { value: control });
  body.querySelector(".k-tabs")?.dispatchEvent(e);
}
/** Each button of a choice: its words and whether it is chosen. */
const shown = (body: Element): [string | null, string | null][] =>
  [...body.querySelectorAll("button")].map((b) => [b.textContent, b.getAttribute("aria-checked")]);

describe("a crate's card", () => {
  test("offers each size below what every crate holds, then All, chosen as the crate is told", () => {
    const sent: (number | null)[] = [];
    const [block] = crateBlocks(print(null), (most) => sent.push(most) > 0);
    expect(block?.title).toBe("Holds at most");
    const body = block?.body;
    if (!(body instanceof Element)) throw new Error("no choice");
    expect(shown(body)).toEqual([
      ["16", "false"],
      ["64", "false"],
      ["256", "false"],
      ["1,024", "false"],
      ["All", "true"],
    ]);
    const buttons = [...body.querySelectorAll("button")];
    click(body, buttons[1]);
    click(body, buttons[4]);
    expect(sent).toEqual([64, null]);
    // Told a size, that size is chosen; refused, the choice goes back to it.
    const [told] = crateBlocks(print(64), () => false);
    if (!(told?.body instanceof Element)) throw new Error("no choice");
    click(told.body, told.body.querySelectorAll("button")[0]);
    expect(shown(told.body).map(([, on]) => on)).toEqual(["false", "true", "false", "false", "false"]);
  });

  test("offers only the sizes below what every crate holds; none while that is the smallest, on a visit or for another piece", () => {
    const [early] = crateBlocks(print(null, 128), () => true);
    if (!(early?.body instanceof Element)) throw new Error("no choice");
    expect(shown(early.body).map(([words]) => words)).toEqual(["16", "64", "All"]);
    // Told a size every crate has come to hold no more than, it holds all, and all is chosen.
    const [past] = crateBlocks(print(256, 128), () => true);
    if (!(past?.body instanceof Element)) throw new Error("no choice");
    expect(shown(past.body).map(([, on]) => on)).toEqual(["false", "false", "true"]);
    expect(crateBlocks(print(null, 16), () => true)).toEqual([]);
    expect(crateBlocks(print(null, 2048, true), () => true)).toEqual([]);
    expect(crateBlocks({ size: null, visiting: false }, () => true)).toEqual([]);
  });

  test("is printed from the rules, and the crate is drawn small while told fewer than every crate holds", () => {
    const y = create({ seed: 5, tier: 4 });
    const [x, z] = [y.land.depot[0] + 4, y.land.depot[1] + 4];
    const send = (c: Record<string, unknown>): void => {
      const read = readCommand({ tick: y.tick, ...c });
      if (!read || "refused" in play(y, read)) throw new Error(`${JSON.stringify(c)} was not done`);
    };
    send({ do: "build", kind: "crate", x, y: z, dir: 0 });
    const i = at(y, x, z);
    expect([y.kind[i] === CRATE, sizePrint(y, i, CRATE), smallCrate(y, i)]).toEqual([
      true,
      { told: null, all: y.open.crate },
      y.open.crate <= 32,
    ]);
    send({ do: "crateHolds", x, y: z, most: 16 });
    expect([sizePrint(y, i, CRATE), smallCrate(y, i), crateHolds(y, i)]).toEqual([
      { told: 16, all: y.open.crate },
      true,
      16,
    ]);
    expect(sizePrint(y, i, BELT)).toBeNull();
    // A crate in hand aimed at a sorter set to planks (the byte of 64) is a full crate, not a small one.
    send({ do: "build", kind: "sorter", x: x + 1, y: z, dir: 0 });
    send({ do: "sort", x: x + 1, y: z, item: "plank" });
    const sorter = at(y, x + 1, z);
    expect([y.set[sorter], smallCrate(y, sorter)]).toEqual([6, y.open.crate <= 32]);
  });
});
