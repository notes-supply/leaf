/**
 * The square's signpost points a member with no home at itself (`square-press.ts`'s `signpostTip`): a
 * lesson's tip, on the test country, until they first press it: over it in view, and out of view over
 * them, saying which way it is; none with a home or up in the trap.
 */
import { describe, expect, mock, test } from "bun:test";

import { testCountry } from "../test/country.ts";

const region = testCountry();
/** The test's page: how you go and where you stand, whether the signpost is in view, and how often its card was opened. */
const page = { phase: "foot", place: { x: 0, y: 0 }, seen: true, cards: 0 };
const countryModule = await import("./countryside.ts");
void mock.module("./countryside.ts", () => ({ ...countryModule, countryside: () => ({ region: { region } }) }));
const outModule = await import("./figure/out.ts");
void mock.module("./figure/out.ts", () => ({
  ...outModule,
  out: () => ({ abroad: { phase: page.phase, place: page.place } }),
}));
const signpostModule = await import("./home/signpost.ts");
void mock.module("./home/signpost.ts", () => ({ ...signpostModule, showSignpost: () => void page.cards++ }));
const { pressedSquare, SIGNPOST_TIP, signpostAway, signpostTip } = await import("./square-press.ts");
const { squareThingBox } = await import("./figure/square.ts");
const { wander } = await import("./wander.ts");
/** The tip now, with the signpost in view or not as the test's page has it. */
const tip = () => signpostTip(() => page.seen);

describe("the square's signpost, to a member with no home", () => {
  test("is pointed at by a lesson's tip, over it, until they first press it; then the tip is gone", () => {
    const post = squareThingBox(region, "signpost");
    if (post === null) throw new Error("no signpost");
    wander.yardless = true;
    expect(tip()).toEqual({
      text: SIGNPOST_TIP,
      x: post.x + post.w / 2,
      y: post.y - 2,
      under: post.y + post.h + 4,
    });
    // Out of view, as you come out of the town's gate north of it: over you, which way it is.
    page.place = { x: post.x + 40, y: post.y - 200 };
    page.seen = false;
    expect(tip()).toEqual({
      text: signpostAway("south"),
      x: page.place.x,
      y: page.place.y - 28,
      under: page.place.y + 4,
    });
    expect(signpostAway("south")).toBe("The signpost to the south says where the free sites are.");
    page.place = { x: post.x + 300, y: post.y + post.h };
    expect(tip()?.text).toBe(signpostAway("west"));
    page.seen = true;
    // Up in the trap a press there is a drive: none.
    page.phase = "riding";
    expect(tip()).toBeNull();
    page.phase = "foot";
    // With a home, the signpost says how far it is, and points at nothing.
    wander.yardless = false;
    expect(tip()).toBeNull();
    wander.yardless = true;
    // A press on the signpost opens its card, and the tip has done its work.
    expect(pressedSquare({ x: post.x + post.w / 2, y: post.y + post.h - 1 })).toBe(true);
    expect(page.cards).toBe(1);
    expect(tip()).toBeNull();
  });
});
