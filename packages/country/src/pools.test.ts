/**
 * Carried water laid as ponds (`poolsOn`, 13-12): none under `POND_LEAST` of its own, and every tile laid, even a few with
 * no water near to join.
 */
import { describe, expect, it } from "bun:test";

import { NONE } from "@sequoia-leaf/factory";

import type { SiteGround } from "./ground.ts";
import { POND_LEAST, poolsOn } from "./pools.ts";

/** Open dry ground, one plot, no water anywhere. */
function bare(w: number, h: number) {
  const n = w * h;
  const g = {
    w,
    h,
    ground: new Uint8Array(n),
    inside: new Uint8Array(n).fill(1),
    high: new Uint8Array(n).fill(128),
    wet: new Uint8Array(n),
    gate: [0, 0],
    salt: 7,
  } as const satisfies Omit<SiteGround, "yard">;
  const on = {
    w,
    deposit: new Uint8Array(n).fill(NONE),
    water: new Uint8Array(n),
    trunk: new Uint8Array(n),
    plot: new Uint8Array(n),
    ford: new Uint8Array(n),
  };
  return { g, on, carried: new Uint8Array(n) };
}

describe("carried water", () => {
  it("of a few tiles with no water near is laid all the same, anywhere, never left out", () => {
    const { g, on, carried } = bare(40, 30);
    const left = poolsOn(g, on, carried, (i) => on.water[i] === 0, 5, 3);
    expect(left).toBe(0);
    expect(on.water.reduce((n, v) => n + v, 0)).toBe(5);
  });

  it("of more than a pond is laid as ponds of at least POND_LEAST each", () => {
    const { g, on, carried } = bare(80, 60);
    expect(poolsOn(g, on, carried, (i) => on.water[i] === 0, 90, 11)).toBe(0);
    // Each pond laid, joined side by side, at least the least.
    const seen = new Uint8Array(on.water.length);
    const sizes: number[] = [];
    for (let i = 0; i < on.water.length; i++) {
      if (on.water[i] !== 1 || seen[i] === 1) continue;
      const todo = [i];
      seen[i] = 1;
      for (let k = 0; k < todo.length; k++) {
        const t = todo[k] ?? 0;
        for (const j of [t - 1, t + 1, t - 80, t + 80])
          if (j >= 0 && j < on.water.length && on.water[j] === 1 && seen[j] === 0) {
            seen[j] = 1;
            todo.push(j);
          }
      }
      sizes.push(todo.length);
    }
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(POND_LEAST);
  });
});
