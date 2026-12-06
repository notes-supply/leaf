/**
 * A copy of a Works yard (`copyYard`) is the yard: it writes out the same, and going back to it plays as
 * going back to the yard's text read back does, which is what Leaf did before it copied. Random play
 * from several starts, each command undone now and then as Leaf undoes one it does not keep: one yard
 * goes back by its text, the other by its copy, and after every command and every run of ticks the
 * two are the same yard to the bit.
 */
import { describe, expect, test } from "bun:test";

import * as F from "@sequoia-leaf/factory";
import { beforeReach } from "@sequoia-leaf/factory/test/goals.ts";
import { boardFilled, Player } from "@sequoia-leaf/factory/test/player.ts";
import { rng } from "@sequoia-leaf/factory/test/random.ts";
import { delivering, generated, must, saved, SAVES, staged, STAGES } from "@sequoia-leaf/factory/test/yards.ts";

import { copyYard } from "../src/play/copy.ts";

/** Every part of `a` and `b` of the same kind, all the way down; `land` alone shared. */
function sameKinds(a: unknown, b: unknown, path: string): void {
  if (typeof a !== "object" || a === null) return;
  expect([path, typeof b === "object" && b !== null ? Object.getPrototypeOf(b) : b]).toEqual([
    path,
    Object.getPrototypeOf(a),
  ]);
  if (ArrayBuffer.isView(a) || typeof b !== "object" || b === null) return;
  for (const [key, value] of Object.entries(a)) sameKinds(value, Reflect.get(b, key), `${path}.${key}`);
}

describe("a copy of a yard is the yard", () => {
  const starts: readonly (readonly [string, () => F.Yard])[] = [
    ...STAGES.map((name) => [`staged ${name}`, () => staged(name)] as const),
    ...SAVES.map((name) => [`save ${name}`, () => saved(name)] as const),
    ["delivering", () => beforeReach(delivering())],
    ["the delivering yard with its board filled", () => beforeReach(boardFilled())],
    ["generated", () => beforeReach(generated().y)],
    ["a new yard", () => F.create({ seed: 11 })],
    ["tier 5 open", () => F.create({ seed: 15, tier: 6 })],
  ];

  for (const [name, start] of starts)
    test(`${name}: every part copied, of its own kind, but the land`, () => {
      const y = start();
      for (let k = 0; k < 30; k++) F.step(y);
      const copy = copyYard(y);
      expect(copy.land).toBe(y.land);
      expect(copy.wire).toBeNull();
      sameKinds({ ...y, land: null, wire: null }, { ...copy, land: null }, "yard");
      expect([F.check(copy), F.encode(copy)]).toEqual([F.check(y), F.encode(y)]);
    });

  for (const [name, start, seed] of [
    ["a new yard", () => F.create({ seed: 11 }), 201],
    ["tier 3", () => F.create({ seed: 13, tier: 3 }), 203],
    ["tier 5's research done", () => F.create({ seed: 15, tier: 6 }), 206],
    ["the delivering yard with its board filled", () => beforeReach(boardFilled()), 207],
    ["the generated yard", () => beforeReach(generated().y), 209],
  ] as const)
    test(`${name}: commands undone by the copy play as those undone by the text`, () => {
      let byText = start();
      let byCopy = copyYard(byText);
      const r = rng(seed);
      let undone = 0;
      for (let k = 0; k < 200; k++) {
        // A player of the yard as it is now, each command from dice of its own.
        const command = new Player(byText, seed * 1000 + k, new Map()).command();
        const c = F.readCommand({ ...command, tick: byText.tick + (r() < 0.2 ? Math.floor(r() * 80) : 0) });
        if (!c) continue;
        const text = F.encode(byText);
        const kept = copyYard(byCopy);
        const did = F.play(byText, c);
        F.play(byCopy, c);
        // Done by the rules but not kept, as Leaf does not keep one it cannot pay for.
        if (!("refused" in did) && r() < 0.3) {
          byText = F.decode(text, byText.land) ?? byText;
          byCopy = kept;
          undone++;
        }
        for (let t = r() < 0.3 ? 1 + Math.floor(r() * 300) : 0; t > 0; t--) {
          F.step(byText);
          F.step(byCopy);
        }
        expect([k, F.check(byCopy), F.encode(byCopy)]).toEqual([k, F.check(byText), F.encode(byText)]);
      }
      // Enough commands were done and gone back on to say so.
      expect(undone).toBeGreaterThan(5);
    }, 60_000);

  test("a player with outposts: each copied as an outpost of the copy, on its land, and the copy plays as the state does", () => {
    const y = beforeReach(delivering());
    // Outposts on a land of the guild's shape: their places are their own, whatever land they stand on.
    const land = F.LAND;
    for (const site of [3, 4]) F.addOutpost(y, land, site);
    const one = F.yardAt(y, 3);
    if (!one) throw new Error("no outpost");
    must(y, { do: "build", kind: "belt", x: one.land.depot[0] + 3, y: one.land.depot[1], dir: 0, site: 3 });
    for (let k = 0; k < 30; k++) F.step(y);
    const copy = copyYard(y);
    expect(copy.outposts.map((o) => [o.site, o.home === copy, o.land === land, o.wire])).toEqual([
      [3, true, true, null],
      [4, true, true, null],
    ]);
    // An outpost of the copy is its own: a change to it is the copy's alone, and spends the copy's Coins.
    const till = y.till;
    const at = { x: one.land.depot[0] + 4, y: one.land.depot[1], dir: 0, site: 3 };
    must(copy, { do: "build", kind: "belt", ...at });
    expect([one.kind[F.at(one, at.x, at.y)], y.till]).toEqual([F.NONE, till]);
    // Played alike from where it was copied, the two are one state.
    const again = copyYard(y);
    for (let k = 0; k < 300; k++) {
      F.step(y);
      F.step(again);
    }
    expect([F.check(again), F.encode(again)]).toEqual([F.check(y), F.encode(y)]);
  });
});
