/**
 * The town's budgets that are times: held here, in the pins (`bun run pins`), which CI runs on a
 * machine of its own when the town changes (`times` in `.github/workflows/ci.yml`), and not in the
 * unit tests, which count work and run beside whatever else a machine is doing.
 */
import { describe, expect, test } from "bun:test";

import type { Ctx } from "@sequoia-leaf/core";

import { canPlace, MOST_NEW, MOST_OWNED, MOST_PLACED, YARD } from "../src/camp.ts";
import { decodeTown, encodeTown, TOWN, type Town } from "../src/game.ts";
import { BOX, letter } from "../src/mail.ts";
import { THINGS } from "../src/things.ts";

const ctx: Ctx = {
  now: Date.UTC(2026, 10, 25, 12),
  player: { id: "p", guest: false },
  seed: 7,
  room: 1e9,
  awards: [],
  postcards: {},
};

/** The largest camp there can be: as many things set out as may be, the tray as full as it goes and all of it new, the mailbox full. */
function largest(): Town {
  const s = TOWN.create(ctx);
  const some = ["rock", "flower-pot", "plank-path", "cushion", "pumpkin", "stepping-stones", "glowcap"];
  for (let y = YARD.y0 + 1; y <= YARD.y1 && s.camp.placed.length < MOST_PLACED; y += 1)
    for (let x = YARD.x0 + 1; x < YARD.x1 && s.camp.placed.length < MOST_PLACED; x += 2) {
      const id = some[(x + y) % some.length] ?? "rock";
      if (canPlace(s.camp.placed, id, x, y, 0) === "ok") s.camp.placed.push({ n: s.made++, id, x, y, t: 0, s: 0 });
    }
  s.camp.tray = Object.fromEntries(THINGS.map((t) => [t.id, MOST_OWNED]));
  s.camp.fresh = Array.from({ length: MOST_NEW }, (_v, i) => THINGS[i % THINGS.length]?.id ?? "rock");
  s.camp.letters = Array.from({ length: BOX }, (_v, i) =>
    letter(`m-${i}`, "Pipwick", "Came by. You were out. I fed the fire. ".repeat(6).trim(), i % 2 ? "pinecone" : ""),
  );
  return s;
}

describe("time", () => {
  test("the largest camp is read back in under a millisecond, trusting what Leaf stored", () => {
    const s = largest();
    expect(s.camp.placed).toHaveLength(MOST_PLACED);
    const text = encodeTown(s);
    for (let k = 0; k < 20; k++) decodeTown(text);
    const runs = 200;
    const start = performance.now();
    for (let k = 0; k < runs; k++) decodeTown(text);
    expect((performance.now() - start) / runs).toBeLessThan(1);
  });
});
