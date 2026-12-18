import { describe, expect, test } from "bun:test";

import { build, buyPlot, create, kind, NONE, plotPrice, redwoodAt, type Yard } from "@sequoia-leaf/factory";

import { TILE } from "./art/belts.ts";
import { layout } from "./layout.ts";
import { askedAt, signAt } from "./press.ts";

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
  test("a press on a plot for sale opens its details", () => {
    const y = yard();
    const { tx, ty, p } = forSale(y);
    expect(askedAt(y, tx, ty, p)).toEqual({ x: tx, y: ty });
  });

  test("on a yard on its site, a press on a plot's sign asks about its plot", () => {
    const y = yard();
    const sign = layout(y).signs[0];
    if (sign === undefined) throw new Error("no sign: no land for sale beside the yard");
    // On the board, a little above and to the side of the post.
    const p = { x: sign.x - 12, y: sign.y - 18 };
    const tile = askedAt(y, Math.floor(p.x / TILE), Math.floor(p.y / TILE), p);
    expect(tile).toEqual({ x: Math.floor(sign.x / TILE), y: Math.floor(sign.y / TILE) });
    const i = (tile?.y ?? 0) * y.land.w + (tile?.x ?? 0);
    expect(y.land.plot[i]).toBe(sign.plot.plot);
  });

  test("tap a machine to inspect it or the ground to walk there", () => {
    const y = create({ seed: 4, tier: 4 });
    const [dx, dy] = y.land.depot;
    const built = build(y, kind("crate"), dx + 4, dy + 3, 0, Number.POSITIVE_INFINITY);
    expect(built.ok).toBe(true);
    const p = { x: (dx + 4) * TILE + 8, y: (dy + 3) * TILE + 8 };
    expect(askedAt(y, dx + 4, dy + 3, p)).toEqual({ x: dx + 4, y: dy + 3 });
    expect(askedAt(y, dx + 6, dy + 3, { x: p.x + 32, y: p.y })).toBeNull();
  });

  test("pieces and redwoods remain inspectable after buying a plot", () => {
    const y = create({ seed: 4, tier: 4 });
    const [dx, dy] = y.land.depot;
    expect(build(y, kind("crate"), dx + 4, dy + 3, 0, Number.POSITIVE_INFINITY).ok).toBe(true);
    const crate = { x: (dx + 4) * TILE + 8, y: (dy + 3) * TILE + 8 };
    expect(askedAt(y, dx + 4, dy + 3, crate)).toEqual({ x: dx + 4, y: dy + 3 });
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
    expect(askedAt(y, rx, ry, r)).toEqual({ x: rx, y: ry });
    const sign = layout(y).signs[0];
    if (sign === undefined) throw new Error("no sign");
    const onSign = { x: sign.x - 12, y: sign.y - 18 };
    expect(askedAt(y, Math.floor(onSign.x / TILE), Math.floor(onSign.y / TILE), onSign)).toEqual({
      x: Math.floor(sign.x / TILE),
      y: Math.floor(sign.y / TILE),
    });
  });
});
