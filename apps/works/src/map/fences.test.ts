/**
 * Who holds a site, far out (`map/fences.ts`): told by its fence and its sign in the holder's colour,
 * never by painting its ground; a held site's land is its own as a free site's is, at every rung.
 */
import { describe, expect, test } from "bun:test";

import { fencedOf, paintOf } from "./fences.ts";

describe("a held site's land", () => {
  test("is its own as a free site's is, the holder's colour on its fence alone", () => {
    // Near in (a few pixels a tile): no wash over a held site, as none over a free one.
    expect([paintOf("taken", 2).tint, paintOf("yours", -1).tint, paintOf("free", -1).tint]).toEqual([null, null, null]);
    // Fenced in its holder's colour, and yours in gold: not the free site's fence.
    expect(paintOf("taken", 2).fence).not.toBe(paintOf("free", -1).fence);
    expect(paintOf("yours", -1).fence).not.toBe(paintOf("taken", 2).fence);
    // Far out (a pixel or so a tile): a held site's land is lifted as a free site's there, nothing more.
    expect([fencedOf("taken", 2).tint, fencedOf("yours").tint]).toEqual([fencedOf("afar").tint, fencedOf("afar").tint]);
    expect(fencedOf("taken", 2).fence).not.toBe(fencedOf("afar").fence);
  });
});
