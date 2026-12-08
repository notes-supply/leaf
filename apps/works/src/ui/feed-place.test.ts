/**
 * Where the corner feed stands at the far rungs (`ui/feed-place.ts`): from its corner, lifted clear of
 * what covers the map (the ladder, the key, the country's bar) and a place's card; beside them where
 * there is no room above; nowhere where nothing is clear.
 */
import { expect, test } from "bun:test";

import { feedPlace } from "./feed-place.ts";

test("lifted above the country's bar it meets, and clear of the ladder above that", () => {
  const bar = { x: 200, y: 820, w: 600, h: 80 };
  const ladder = { x: 10, y: 300, w: 120, h: 300 };
  expect(feedPlace(320, 90, 16, 884, [bar, ladder], 16)).toEqual({ x: 16, foot: 812 });
});

test("on a phone, above the bar along the foot and below the ladder down the left", () => {
  const bar = { x: 0, y: 2100, w: 1082, h: 300 };
  const ladder = { x: 20, y: 840, w: 160, h: 400 };
  const at = feedPlace(400, 150, 16, 2380, [bar, ladder], 16, 1066);
  expect(at).toEqual({ x: 16, foot: 2092 });
  // Its box meets neither.
  expect(at !== null && at.foot - 150 >= ladder.y + ladder.h).toBe(true);
});

test("with no room above, beside what it meets at its own foot; with none anywhere, nowhere", () => {
  const column = { x: 0, y: 0, w: 200, h: 2400 };
  expect(feedPlace(300, 100, 16, 2380, [column], 16)).toEqual({ x: 208, foot: 2380 });
  const all = { x: 0, y: 0, w: 2000, h: 2400 };
  expect(feedPlace(300, 100, 16, 2380, [all], 16, 2000)).toBeNull();
});
