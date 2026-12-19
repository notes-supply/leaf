import * as F from "@sequoia-leaf/factory";
import { crate, fill, put, until } from "@sequoia-leaf/factory/test/launch.ts";
import { xy } from "@sequoia-leaf/factory/test/near.ts";
import { give, must } from "@sequoia-leaf/factory/test/yards.ts";

interface Block {
  readonly kind: F.KindName;
  readonly at: readonly [number, number];
  readonly w: number;
  readonly h: number;
  readonly make: Parameters<typeof F.item>[0];
  readonly joined: boolean;
  readonly fed: "crates" | "held" | "idle";
}

const BLOCKS: readonly Block[] = [
  { kind: "mill", at: [-30, -7], w: 3, h: 2, make: "plank", joined: false, fed: "idle" },
  { kind: "mill", at: [-26, -7], w: 3, h: 2, make: "plank", joined: true, fed: "idle" },
  { kind: "mill", at: [-22, -7], w: 1, h: 2, make: "plank", joined: true, fed: "crates" },
  { kind: "mill", at: [-19, -7], w: 2, h: 1, make: "oil", joined: true, fed: "held" },
  { kind: "bench", at: [-15, -7], w: 3, h: 2, make: "tool", joined: true, fed: "crates" },
  { kind: "workshop", at: [-10, -7], w: 3, h: 2, make: "lantern", joined: true, fed: "crates" },
  { kind: "mill", at: [-30, -3], w: 12, h: 3, make: "brick", joined: true, fed: "crates" },
  { kind: "mill", at: [-16, -2], w: 6, h: 6, make: "plank", joined: true, fed: "crates" },
  { kind: "mill", at: [-8, -4], w: 1, h: 8, make: "oil", joined: true, fed: "crates" },
  { kind: "mill", at: [-5, -4], w: 2, h: 4, make: "brick", joined: true, fed: "idle" },
  { kind: "mill", at: [-30, 2], w: 8, h: 1, make: "oil", joined: true, fed: "crates" },
  { kind: "mill", at: [-30, 5], w: 8, h: 1, make: "plank", joined: true, fed: "idle" },
  { kind: "mill", at: [-20, 1], w: 1, h: 8, make: "plank", joined: true, fed: "crates" },
];

const BELTS: readonly (readonly [number, number, number])[] = [
  [-21, -4, 1],
  [-28, -4, 2],
  [-29, -4, 2],
  [-30, -4, 2],
  [-31, -4, 2],
  [-32, -4, 3],
  [-13, -3, 1],
  [-11, -3, 3],
  [-11, -4, 3],
];

export function joinedYard(): F.Yard {
  const y = F.create({ tier: 9, seed: 3 });
  for (const p of y.land.plots) if (p.ring <= 2) y.plots.push(p.plot);
  for (let dz = -12; dz <= 8; dz++)
    for (let dx = -36; dx <= 2; dx++) {
      const t = F.standingTree(y, F.at(y, ...xy(dx, dz)));
      if (t >= 0) y.felled[t] = 1;
    }
  for (const b of BLOCKS) {
    const [x0, z0] = b.at;
    for (let dz = 0; dz < b.h; dz++)
      for (let dx = 0; dx < b.w; dx++) {
        const [x, z] = xy(x0 + dx, z0 + dz);
        must(y, { do: "build", kind: b.kind, x, y: z, dir: 0 });
        must(y, { do: "recipe", item: b.make, x, y: z });
        if (b.fed === "held") for (const n of F.RECIPE[F.item(b.make)]?.from ?? []) fill(y, F.at(y, x, z), n, 20);
      }
    const [x, z] = xy(x0, z0);
    if (b.joined && "refused" in give(y, { do: "joinMachines", x, y: z, on: true })) continue;
    if (b.fed !== "crates") continue;
    const from = F.RECIPE[F.item(b.make)]?.from ?? [];
    from.forEach((n, k) => {
      if (k < b.h) crate(y, xy(x0 - 1, z0 + k), 0, n, 4000);
      else crate(y, xy(x0 + k - b.h, z0 - 1), 1, n, 4000);
    });
    put(y, "crate", xy(x0 + b.w, z0 + b.h - 1), 0);
  }
  for (const [dx, dz] of [
    [-3, -5],
    [-7, -5],
    [-11, -5],
    [-15, -5],
    [-19, -5],
    [-23, -5],
    [-27, -5],
    [-31, -5],
    [-9, 5],
    [-22, 7],
    [-3, 3],
  ] as const) {
    const [x, z] = xy(dx, dz);
    must(y, { do: "build", kind: "pylon", x, y: z, dir: 0 });
  }
  crate(y, xy(-21, -5), 1, F.item("stone"), 4000);
  crate(y, xy(-13, -4), 1, F.item("deadfall"), 4000);
  for (const [dx, dz, dir] of BELTS) put(y, "belt", xy(dx, dz), dir);
  until(y, y.tick + 40);
  y.history = [];
  y.seen = F.here(y);
  return y;
}
