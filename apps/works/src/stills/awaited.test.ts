/**
 * A neighbour's site held, its yard not drawn (`awaited.ts`): what the page knows of it at that moment
 * shows, the site fenced in its holder's tint and a sign at its gate. A home whose yard has not come yet
 * says it is coming; a site Leaf says holds no yard, or an outpost (no still is ever fetched for one),
 * shows its fence and its holder's name and nothing else. Your own sites, and those drawn, are not among
 * them, nor those out of reach.
 */
import { describe, expect, test } from "bun:test";

import { Outline } from "@sequoia-leaf/land";

import { awaitedAt, awaitedOf, fenceEdges, heldWords, showAwaited, yardComing, yardNow } from "./awaited.ts";

/** A claim as the room's mark says it, of site `n` held by `name`. */
const claim = (site: number, name: string | null, kind: "home" | "outpost" = "home", owner = `p${site}`) => ({
  site,
  kind,
  owner,
  name,
  land: "x",
  gate: { x: 0, y: 0 },
});

describe("a neighbour's site whose yard is not drawn", () => {
  test("is coming where it is a home Leaf has not said holds none; else held, with no more to come", () => {
    const claims = [
      claim(1, "Thistledown"),
      claim(2, "Larkspur"),
      claim(3, "Dewberry", "outpost"),
      claim(4, "Tester", "home", "me"),
      claim(5, "Hollyhock"),
      claim(6, "Far"),
    ];
    const got = awaitedOf(claims, {
      me: "me",
      drawn: new Set([5]),
      noYard: (n) => n === 2,
      near: (n) => n !== 6,
    });
    expect(got.map((a) => [a.site, a.name, a.coming])).toEqual([
      [1, "Thistledown", true],
      [2, "Larkspur", false],
      [3, "Dewberry", false],
    ]);
  });

  test("its sign says the yard is coming while it is, else its holder's name; a holder Leaf knows no name of, only that one is coming", () => {
    expect(heldWords("Thistledown", true)).toBe("Thistledown's yard is coming");
    expect(heldWords("Thistledown", false)).toBe("Thistledown");
    expect(heldWords(null, true)).toBe("A yard is coming");
    expect(heldWords(null, false)).toBeNull();
  });

  test("its fence runs along every edge of its tiles beside land that is not its own, but across its gate", () => {
    // Three by two tiles, its gate the middle of its south row.
    const outline = new Outline(3, 2, [0, 0, 3, 1, 0, 3]);
    const all = fenceEdges(outline, null);
    // A box of three by two has ten edges round it.
    expect(all.length / 3).toBe(10);
    const gated = fenceEdges(outline, { x: 1, y: 1 });
    expect(gated.length / 3).toBe(9);
    const sides: string[] = [];
    for (let e = 0; e + 2 < gated.length; e += 3) sides.push(`${gated[e]},${gated[e + 1]},${gated[e + 2]}`);
    expect(sides).not.toContain("1,1,2");
  });

  test("shown, each is found by its site, as coming or not (the bar's words read it), till it is shown no more", () => {
    const site = { p: { x: 40, y: 20 }, outline: new Outline(3, 2, [0, 0, 3, 1, 0, 3]) };
    showAwaited(
      [
        { site: 1, name: "Thistledown", coming: true },
        { site: 2, name: "Larkspur", coming: false },
      ],
      () => site,
      (n) => (n === 1 ? { x: 41, y: 21 } : null),
    );
    expect([awaitedAt(1)?.coming, awaitedAt(2)?.coming, awaitedAt(3)]).toEqual([true, false, undefined]);
    // Its fence from its box's corner, and none across the gate's tile (41, 21 is its box's 1, 1).
    expect(awaitedAt(1)?.corner).toEqual({ x: 40, y: 20 });
    expect(awaitedAt(1)?.edges.length).toBe(27);
    expect(awaitedAt(2)?.edges.length).toBe(30);
    // The map says so too, under its holder's plate: only where it is coming.
    expect([yardComing({ n: 1 }), yardComing({ n: 2 }), yardComing({ n: 3 })]).toEqual([true, false, false]);
    // The bar's words: coming, none, or drawn (not shown here); an outpost's never told apart.
    expect([yardNow(1, "home"), yardNow(2, "home"), yardNow(3, "home"), yardNow(2, "outpost")]).toEqual([
      "coming",
      "none",
      "drawn",
      "drawn",
    ]);
    showAwaited(
      [],
      () => site,
      () => null,
    );
    expect(awaitedAt(1)).toBeUndefined();
  });
});
