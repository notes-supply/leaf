import { expect, test } from "bun:test";

import { GroundCache } from "./ground-cache.ts";

test("the least recently drawn pictures give up enough bytes for a sheet", () => {
  const cache = new GroundCache(80);
  const released: string[] = [];
  const keep = (bytes: number, name: string) =>
    cache.keep(bytes, () => {
      released.push(name);
    });
  const first = keep(16, "visible");
  const old = keep(24, "old");
  keep(40, "away");
  first.touch();
  expect(cache.bytes).toBe(80);
  expect(released).toEqual([]);

  keep(48, "new");
  expect(released).toEqual(["old", "away"]);
  expect(cache.bytes).toBe(64);
  old.drop();
  expect(cache.bytes).toBe(64);
  first.drop();
  expect(cache.bytes).toBe(48);
  cache.clear();
  expect(cache.bytes).toBe(0);
  expect(released).toEqual(["old", "away", "visible", "new"]);
});
