/**
 * Other people's figures past the most kept (`skins.ts`): with more people in view than figures are
 * kept, whoever is drawn this frame is never let go to bake another, and the furthest wait.
 */
import { describe, expect, test } from "bun:test";

import { MOST, PER_FRAME, Skins } from "./skins.ts";

describe("figures past the most kept", () => {
  test("with 200 in view the nearest 160 keep theirs, nobody's is baked twice, and the furthest 40 wait", () => {
    const baked: string[] = [];
    const skins = new Skins<string>(MOST, PER_FRAME, {
      look: (name) => {
        baked.push(String(name ?? "plain"));
        return `look of ${name ?? "nobody"}`;
      },
      own: () => {},
    });
    // Nearest first, as the crowd asks for them.
    const people = Array.from({ length: 200 }, (_, k) => `p${k}`);
    const got = new Map<string, number>();
    for (let frame = 0; frame < 120; frame++) {
      skins.frame();
      for (const p of people) if (skins.of(p, p) !== null) got.set(p, frame);
    }
    expect(new Set(baked).size).toBe(baked.length);
    expect(baked.length).toBe(MOST);
    for (const p of people.slice(0, MOST)) expect(got.get(p)).toBe(119);
    for (const p of people.slice(MOST)) expect(got.has(p)).toBe(false);
  });
});
