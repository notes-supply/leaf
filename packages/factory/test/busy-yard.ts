import * as F from "../src/index.ts";
import { put } from "./designed.ts";
import { bareLand } from "./land.ts";

function loop(y: F.Yard, x: number, z: number, full: boolean): void {
  const grade = full ? F.TOP : 6;
  const ore = F.item("ore");
  for (let i = x; i < x + 4; i += 2) {
    put(y, "joiner", i, z, 0, grade);
    put(y, "splitter", i + 1, z, 0, grade);
    for (const side of [-1, 1]) {
      put(y, "belt", i + 1, z + side, 2, grade);
      put(y, "belt", i, z + side, side === 1 ? 3 : 1, grade);
    }
    for (let a = i; a <= i + 1; a++) {
      for (let b = z - 1; b <= z + 1; b++) {
        if (!full && (b !== z - 1 || a === i)) continue;
        const t = F.at(y, a, b);
        y.item[t] = ore;
        y.prog[t] = F.ACROSS;
      }
    }
  }
  put(y, "bench", x + 4, z, 0);
}

export function busyYard(): F.Yard {
  const y = F.create({ land: bareLand(36, 24, [], [18, 21]), tier: F.TIERS.length, seed: 1 });
  y.done = [...F.ALL_GOALS];
  F.reopen(y);
  for (let x = 6; x <= 30; x += 6) {
    for (let z = 4; z <= 16; z += 6) {
      put(y, "pylon", x, z + 2, 0);
      put(y, "factory3", x, z, 0);
      const f = F.roomAtTile(y, F.at(y, x, z));
      if (!f) throw new Error("Missing floor");
      for (let row = 2; row <= 23; row += 3)
        for (let col = 1; col <= 26; col += 5) loop(f.floor, col, row, (row + col) % 2 === 0);
    }
  }
  return y;
}

export function busyTickMs(): number {
  const y = busyYard();
  for (let i = 0; i < 125; i++) F.step(y);
  const samples: number[] = [];
  for (let i = 0; i < 101; i++) {
    const start = performance.now();
    for (let j = 0; j < 5; j++) F.step(y);
    samples.push((performance.now() - start) / 5);
  }
  return samples.toSorted((a, b) => a - b)[50] ?? Infinity;
}
