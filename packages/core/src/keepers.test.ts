import { expect, test } from "bun:test";

import { keeperJob, MOST_MOVES, SHOPS, shopsAt } from "./keepers.ts";

test("the eight keepers in Saltby take different work and only the finished piece earns a sign", () => {
  const jobs = [
    [0, 1, 2, 2], // print Saltby's lighthouse
    [1, 3], // 2 and 8 ounces
    [1, 0, 0, 2], // both at 6
    [2, 0, 1, 2, 0, 1], // orange, green, purple
    [1, 2, 0, 3], // shortest first
    [1, 2, 4], // light the street
    [1, 2, 3, 2, 0, 1],
    [2, 1, 0], // cream, berry, mint
  ];
  expect(shopsAt(2187, 8)).toBe(jobs.length);
  for (const [shop, moves] of jobs.entries()) {
    const sign = { town: 1, shop };
    expect(keeperJob(sign, moves.slice(0, -1))?.solved).toBe(false);
    expect(keeperJob(sign, moves)?.solved).toBe(true);
    expect(keeperJob(sign, [-1, ...moves])).toBeNull();
    expect(keeperJob(sign, [...moves, 30])).toBeNull();
  }
});

test("every trade starts unfinished, including in new towns, and there is always a way to light the last lamp", () => {
  for (let town = 0; town < 64; town++) {
    for (const shop of SHOPS.keys()) expect(keeperJob({ town, shop }, [])?.solved).toBe(false);
    const lights = { town, shop: 5 };
    const presses = Array.from({ length: 32 }, (_, n) => [0, 1, 2, 3, 4].filter((i) => n & (1 << i)));
    expect(presses.some((p) => keeperJob(lights, p)?.solved)).toBe(true);
  }
});

test("editions belong to the town and the keeper, no submitted score or unchecked press", () => {
  expect(keeperJob({ town: 0, shop: 1 }, [1, 3])?.solved).toBe(false);
  expect(keeperJob({ town: 1, shop: 1 }, [0, 0, 1, 3])?.solved).toBe(true);
  expect(keeperJob({ town: 1, shop: 1 }, Array<number>(MOST_MOVES + 1).fill(0))).toBeNull();
  expect(keeperJob({ town: -1, shop: 0 }, [])).toBeNull();
  expect(keeperJob({ town: 1, shop: 8 }, [])).toBeNull();
  expect(keeperJob({ town: 1, shop: 3 }, [1])).toBeNull();
  expect(keeperJob({ town: 1, shop: 3 }, [0, 0])).toBeNull();
});
