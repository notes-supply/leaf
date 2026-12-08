/**
 * What a press with nothing in hand asks about (`press.ts`): on a yard on its site, unowned land is
 * ground and walked to, never a card, and its sign opens its card; in a yard alone, as ever, pressing
 * land for sale asks about it. A piece is asked about in both, but from outside your fence a press inside
 * it is a walk.
 */
import { describe, expect, test } from "bun:test";

import { build, buyPlot, create, kind, NONE, plotPrice, redwoodAt, type Yard } from "@sequoia-leaf/factory";

import { TILE } from "./art/belts.ts";
import { layout } from "./layout.ts";
import { askedAt, pressedSign, signAt } from "./press.ts";

/** A yard at tier 4, with land for sale beside it: a sign stands on each such plot's border. */
const yard = (): Yard => create({ seed: 4, tier: 4 });

/** A tile of land for sale, away from any sign, and the middle of it in the yard's pixels. */
function forSale(y: Yard): { tx: number; ty: number; p: { x: number; y: number } } {
  const { land } = y;
  for (let ty = 0; ty < land.h; ty++)
    for (let tx = 0; tx < land.w; tx++) {
      const plot = land.plots[land.plot[ty * land.w + tx] ?? NONE];
      const p = { x: tx * TILE + 8, y: ty * TILE + 8 };
      if (plot && !y.plots.includes(plot.plot) && signAt(y, p) === null && (y.kind[ty * land.w + tx] ?? NONE) === NONE)
        return { tx, ty, p };
    }
  throw new Error("no land for sale");
}

describe("a press with nothing in hand", () => {
  test("on a yard on its site, land for sale is ground: a press there walks, and never opens its card", () => {
    const y = yard();
    const { tx, ty, p } = forSale(y);
    expect(askedAt(y, tx, ty, p, "foot")).toBeNull();
    // In a yard alone, as ever, the same press asks about the land.
    expect(askedAt(y, tx, ty, p, "alone")).toEqual({ x: tx, y: ty });
  });

  test("on a yard on its site, a press on a plot's sign asks about its plot", () => {
    const y = yard();
    const sign = layout(y).signs[0];
    if (sign === undefined) throw new Error("no sign: no land for sale beside the yard");
    // On the board, a little above and to the side of the post.
    const p = { x: sign.x - 12, y: sign.y - 18 };
    const tile = askedAt(y, Math.floor(p.x / TILE), Math.floor(p.y / TILE), p, "foot");
    expect(tile).toEqual({ x: Math.floor(sign.x / TILE), y: Math.floor(sign.y / TILE) });
    const i = (tile?.y ?? 0) * y.land.w + (tile?.x ?? 0);
    expect(y.land.plot[i]).toBe(sign.plot.plot);
  });

  test("a piece is asked about on a yard on its site and in a yard alone; ground the yard owns is walked to in both", () => {
    const y = create({ seed: 4, tier: 4 });
    const [dx, dy] = y.land.depot;
    const built = build(y, kind("crate"), dx + 4, dy + 3, 0, Number.POSITIVE_INFINITY);
    expect(built.ok).toBe(true);
    const p = { x: (dx + 4) * TILE + 8, y: (dy + 3) * TILE + 8 };
    for (const how of ["foot", "alone"] as const) {
      expect(askedAt(y, dx + 4, dy + 3, p, how)).toEqual({ x: dx + 4, y: dy + 3 });
      expect(askedAt(y, dx + 6, dy + 3, { x: p.x + 32, y: p.y }, how)).toBeNull();
    }
  });

  test("from outside your fence, a press on a piece or a redwood inside it walks you there; inside, it opens its card", () => {
    const y = create({ seed: 4, tier: 4 });
    const [dx, dy] = y.land.depot;
    expect(build(y, kind("crate"), dx + 4, dy + 3, 0, Number.POSITIVE_INFINITY).ok).toBe(true);
    const crate = { x: (dx + 4) * TILE + 8, y: (dy + 3) * TILE + 8 };
    expect(askedAt(y, dx + 4, dy + 3, crate, "foot", true)).toBeNull();
    expect(askedAt(y, dx + 4, dy + 3, crate, "foot", false)).toEqual({ x: dx + 4, y: dy + 3 });
    // A redwood on land the yard has bought, inside its fence now, the same.
    const { land } = y;
    const owned = (i: number): boolean => {
      const id = land.plots[land.plot[i] ?? NONE]?.plot;
      return id !== undefined && y.plots.includes(id);
    };
    const tree = land.plot.findIndex((plot, i) => {
      const id = land.plots[plot]?.plot;
      if (!redwoodAt(y, i) || id === undefined) return false;
      if (!owned(i)) buyPlot(y, id, plotPrice(y, id), Number.POSITIVE_INFINITY);
      return owned(i);
    });
    if (tree < 0) throw new Error("no redwood on land the yard could buy");
    const [rx, ry] = [tree % land.w, Math.floor(tree / land.w)];
    const r = { x: rx * TILE + 8, y: ry * TILE + 8 };
    expect(askedAt(y, rx, ry, r, "foot", true)).toBeNull();
    expect(askedAt(y, rx, ry, r, "foot", false)).toEqual({ x: rx, y: ry });
    // Outside the fence a plot's sign still opens its card: it is how land is bought.
    const sign = layout(y).signs[0];
    if (sign === undefined) throw new Error("no sign");
    const onSign = { x: sign.x - 12, y: sign.y - 18 };
    expect(askedAt(y, Math.floor(onSign.x / TILE), Math.floor(onSign.y / TILE), onSign, "foot", true)).toEqual({
      x: Math.floor(sign.x / TILE),
      y: Math.floor(sign.y / TILE),
    });
    // In a yard alone there is no fence to be outside of: as ever.
    expect(askedAt(y, dx + 4, dy + 3, crate, "alone", false)).toEqual({ x: dx + 4, y: dy + 3 });
  });

  test("up in the trap, a press on anything is where to go: a piece, a sign, land for sale; never a card", () => {
    const y = yard();
    const [dx, dy] = y.land.depot;
    expect(build(y, kind("crate"), dx + 4, dy + 3, 0, Number.POSITIVE_INFINITY).ok).toBe(true);
    const piece = { x: (dx + 4) * TILE + 8, y: (dy + 3) * TILE + 8 };
    expect(askedAt(y, dx + 4, dy + 3, piece, "foot")).not.toBeNull();
    expect(askedAt(y, dx + 4, dy + 3, piece, "riding")).toBeNull();
    const sign = layout(y).signs[0];
    if (sign === undefined) throw new Error("no sign");
    const onSign = { x: sign.x - 12, y: sign.y - 18 };
    expect(askedAt(y, Math.floor(onSign.x / TILE), Math.floor(onSign.y / TILE), onSign, "riding")).toBeNull();
    const { tx, ty, p } = forSale(y);
    expect(askedAt(y, tx, ty, p, "riding")).toBeNull();
  });

  test("up in the trap, a press on an outpost site's sign is where to go, never its offer; on foot it opens it", () => {
    const sign = { site: 91, foot: { x: 400, y: 300 }, board: { x: 380, y: 278, w: 60, h: 24 } };
    const on = { x: 400, y: 290 };
    expect(pressedSign(on, "riding", [sign])).toBe(false);
    expect(pressedSign(on, "foot", [sign])).toBe(true);
    expect(pressedSign({ x: 400, y: 330 }, "foot", [sign])).toBe(false);
  });
});
