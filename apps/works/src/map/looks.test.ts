/**
 * The map's cells (`map/looks.ts`): a redwood's crown has its middle within its own tile at every size,
 * so the tiles round it, which look for crowns only on their own tile and the four beside it, never cut
 * it off.
 */
import { describe, expect, test } from "bun:test";

import { crownOf } from "./looks.ts";

describe("a wood's crowns", () => {
  test("over a few thousand tiles, at 2 to 8 pixels a tile, no crown's middle leaves its tile", () => {
    const out: string[] = [];
    for (let k = 2; k <= 8; k++)
      for (let ty = 0; ty < 60; ty++)
        for (let tx = 0; tx < 60; tx++) {
          const [x, y] = [crownOf(tx, ty, k, false), crownOf(tx, ty, k, true)];
          if (x < tx * k || x >= (tx + 1) * k || y < ty * k || y >= (ty + 1) * k) out.push(`${tx},${ty} at ${k}`);
        }
    expect(out.slice(0, 5)).toEqual([]);
  });
});
