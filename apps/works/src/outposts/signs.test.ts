/**
 * A free outpost site's sign is pressed where it is drawn (`offer.ts`'s `outpostSigns`): drawn so many
 * times its own size as its words need (`drawSigns`, `signSize`), its board, and so where a press on it
 * opens the offer, is as big. Before, the board stayed at the sign's own size, and a press on the middle
 * of a sign drawn twice its size walked you there instead.
 */
import { beforeEach, describe, expect, mock, test } from "bun:test";

import { OUTPOST_THINGS } from "@sequoia-leaf/country";

import { testCountry } from "../../test/country.ts";

// The camera's module draws onto canvases that are made as it loads (`scene.ts`): a document is there first.
const inert: () => unknown = new Proxy(() => inert, { get: () => inert, set: () => true });
Object.defineProperty(globalThis, "document", { value: { createElement: () => inert }, configurable: true });
const { towns } = testCountry().layout;
const T = towns.find((t) => OUTPOST_THINGS[t.kind] !== null);
if (T === undefined) throw new Error("no town takes outposts");
const SITE = { n: 101, town: T.id, gate: { x: 40, y: 30 } };
const plan = { towns, siteKnown: (n: number) => (n === SITE.n ? SITE : undefined) };

const countryModule = await import("../countryside.ts");
void mock.module("../countryside.ts", () => ({
  ...countryModule,
  countryside: () => ({ region: { region: { layout: plan } } }),
}));
const drawnModule = await import("../stills/drawn.ts");
void mock.module("../stills/drawn.ts", () => ({ ...drawnModule, freesShown: () => [{ tag: `free-${SITE.n}` }] }));
// A sign of a known size: 40 by 28 of its own pixels, its post's foot 20 across and 24 down.
const SIGN = { c: { width: 40, height: 28 }, ax: 20, ay: 24 };
const signModule = await import("../art/gate-sign.ts");
void mock.module("../art/gate-sign.ts", () => ({ ...signModule, gateSign: () => SIGN }));
const { outpostSigns } = await import("./offer.ts");
const { S } = await import("../state.ts");

beforeEach(() => {
  // The interface's unit (`wordPixels`): 2 screen pixels to a letter's at a pixel ratio of 1.
  Object.defineProperty(globalThis, "getComputedStyle", {
    value: () => ({ getPropertyValue: () => "2px" }),
    configurable: true,
  });
  S.visiting = null;
  S.alone = false;
});

describe("a free outpost site's sign", () => {
  test("its board is as big as it is drawn: its own size near in, twice it with the view at 1", () => {
    const s = SIGN;
    S.view = { ...S.view, z: 4, dpr: 1 };
    const near = outpostSigns()[0];
    S.view = { ...S.view, z: 1, dpr: 1 };
    const far = outpostSigns()[0];
    if (near === undefined || far === undefined) throw new Error("no sign");
    expect([near.board.w, near.board.h]).toEqual([s.c.width, s.ay + 2]);
    expect([far.board.w, far.board.h]).toEqual([s.c.width * 2, s.ay * 2 + 2]);
    expect(far.board.y).toBe(far.foot.y - s.ay * 2);
  });

  test("a press on the middle of the board as drawn twice its size is on it", () => {
    S.view = { ...S.view, z: 1, dpr: 1 };
    const sign = outpostSigns()[0];
    if (sign === undefined) throw new Error("no sign");
    // The middle of the board as `drawSigns` puts it: its corner `ax`, `ay` times two from the foot, the board its top rows.
    const middle = { x: sign.foot.x - SIGN.ax * 2 + SIGN.c.width, y: sign.foot.y - SIGN.ay * 2 + 8 };
    const b = sign.board;
    expect(middle.x >= b.x && middle.x < b.x + b.w && middle.y >= b.y && middle.y < b.y + b.h).toBe(true);
  });
});
