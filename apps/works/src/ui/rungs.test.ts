/**
 * Where the rung bar stands (`ui/rungs.ts`): clear of the yard's project card as it is shown, down the
 * middle of the left where nothing shown is in its way; a card hidden by its style (the far rungs, a
 * page with no yard) is nothing in its way.
 */
import { describe, expect, test } from "bun:test";

import { shows } from "./covers.ts";
import { placeClear } from "./rungs.ts";

/** The card, 300 wide, its bottom at `bottom`. */
const card = (bottom: number) => ({ top: 80, right: 310, bottom });

describe("the rung bar", () => {
  test("stands down the middle of the left where no card is shown, or the card ends above it", () => {
    expect(placeClear(null, 200, 1080, 980)).toBe("");
    expect(placeClear(card(300), 200, 1080, 980)).toBe("");
  });

  test("stands under a card it would meet, where there is room above the tool shelf, else beside it", () => {
    expect(placeClear(card(500), 200, 1080, 980)).toBe("top: 512px; transform: none");
    expect(placeClear(card(800), 200, 1080, 980)).toBe("left: 322px; top: 80px; transform: none");
  });

  test("counts a card made invisible by its style, or its parents', as none", () => {
    const styled = { visibility: "visible" };
    const style = (): string => styled.visibility;
    const panel = { hidden: false, getClientRects: () => [{}] };
    expect(shows(panel, style)).toBe(true);
    styled.visibility = "hidden";
    expect(shows(panel, style)).toBe(false);
    expect(shows({ hidden: true, getClientRects: () => [{}] }, () => "visible")).toBe(false);
    expect(shows({ hidden: false, getClientRects: () => [] }, () => "visible")).toBe(false);
    expect(shows(null, () => "visible")).toBe(false);
  });
});
