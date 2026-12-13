import { describe, expect, test } from "bun:test";

import * as F from "@sequoia-leaf/factory";
import { must } from "@sequoia-leaf/factory/test/yards.ts";

import { yardEncoder } from "../src/play/copy.ts";

describe("saving a held yard", () => {
  test("an unchanged batch reuses the save until a tick, command or change to the stopped clock", () => {
    const y = F.create({ seed: 3, tier: 3 });
    let calls = 0;
    const save = yardEncoder((yard) => {
      calls++;
      return F.FACTORY.encode(yard);
    });
    const check = () => {
      const expected = F.FACTORY.encode(y);
      expect(save(y)).toBe(expected);
      expect(save(y)).toBe(expected);
    };
    check();
    F.stepTo(y, 1);
    check();
    const [x, z] = y.land.depot;
    must(y, { do: "build", kind: "belt", x: x + 4, y: z, dir: 0 });
    check();
    y.tick = y.seen.tick + y.open.away;
    check();
    const now = y.at + 1000;
    F.FACTORY.advance(y, { now, player: { id: "p", guest: false }, seed: 0, room: 0, awards: [], postcards: {} });
    expect(y.at).toBe(now);
    check();
    expect(calls).toBe(5);
  });

  test("a route keeps the latest town orders even when no tick or command ran", () => {
    const save = yardEncoder((yard) => F.FACTORY.encode(yard));
    const y = F.create({ seed: 3, tier: 3 });
    y.towns = { names: ["Harbour"], ways: [1600], orders: [] };
    const x = y.land.depot[0] + 4;
    const z = y.land.depot[1];
    must(y, { do: "build", kind: "loading", x, y: z, dir: 0 });
    must(y, { do: "send", town: 0, x, y: z });
    const before = save(y);
    y.towns = { ...y.towns, orders: [null] };
    expect(save(y)).not.toBe(before);
    expect(save(y)).toBe(F.FACTORY.encode(y));
  });
});
