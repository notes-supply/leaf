import { describe, expect, test } from "bun:test";

import { type Ctx, DAY_MS } from "@sequoia-leaf/core";
import { pinTests } from "@sequoia-leaf/core/review/checks.ts";
import { readsOtherwise } from "@sequoia-leaf/core/review/pins.ts";

import { allReached, canPlace } from "../src/camp.ts";
import { TOWN } from "../src/game.ts";
import { PINS, played, seenNow, VERSIONS } from "./pins.ts";

const ctx = (now: number): Ctx => ({
  now,
  player: { id: "00000000-0000-4000-8000-00000000601d", guest: false },
  seed: 7,
  room: 1e9,
  awards: [],
  postcards: {},
});
const seen = () => {
  const s = seenNow();
  played(s);
  return s;
};

describe("the town's stored shapes", () => {
  pinTests(PINS, seen, VERSIONS, "town_");
  test.each(PINS.rows("town").map((r) => [r.path, r.row] as const))(
    "%s reads as the town it was written from, reads the same once stored again, and goes on a week",
    (_, row) => {
      const s = TOWN.decode(row.text);
      if (!s) throw new Error("does not read");
      expect(readsOtherwise(row.read, s)).toEqual([]);
      expect(TOWN.decode(TOWN.encode(s))).toEqual(s);
      const later = TOWN.advance(s, ctx(s.nextCall + 7 * DAY_MS));
      expect(TOWN.decode(TOWN.encode(later))).toEqual(later);
    },
  );
  // The camp has grown since these were stored. Nobody redoes anything by hand: each thing is where it was,
  // on ground it may still stand on, and the cabin, the mailbox and the signpost are still walked to.
  test.each(PINS.rows("town").map((r) => [r.path, r.row] as const))(
    "%s: everything set out stands where it was stored, where it may stand, and can be walked to from the gate",
    (_, row) => {
      const s = TOWN.decode(row.text);
      const stored: unknown = JSON.parse(row.text);
      if (!s) throw new Error("does not read");
      const at = s.camp.placed.map(({ n, x, y, t }) => ({ n, x, y, t }));
      expect(stored).toMatchObject({ camp: { placed: at } });
      expect(s.camp.placed.map((p, i) => canPlace(s.camp.placed, p.id, p.x, p.y, p.t, i))).toEqual(at.map(() => "ok"));
      expect(allReached(s.camp.placed)).toBe(true);
    },
  );
});
