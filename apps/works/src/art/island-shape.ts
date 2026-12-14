/** Plan the land once, independent of its cargo. The day and the name are still the island's
 * number. The same rock appears in its owner's telescope, in a visit and on the tour. */
import { mix } from "@sequoia-leaf/core";
import { rng } from "@sequoia-leaf/kit/util.ts";

const ROCKS = ["spire", "arch", "twins", "shelf", "steps", "reef", "teeth"] as const;
type Spot = { x: number; y: number };
export type Fall = Spot & { width: number; length: number };
export type Islet = Spot & { radius: number };
export interface Bank {
  left: number;
  right: number;
  /** Front edge of the grass and foot of the rock, one sample for each x from left to right. */
  edge: number[];
  foot: number[];
  lawn: number[];
}

export type IslandShape = ReturnType<typeof islandShape>;

export function islandShape(owner: number, n: number) {
  const seed = mix(owner, n);
  const draw = rng(seed);
  const roll = (first: number, last: number) => first + Math.floor(draw() * (last - first + 1));
  // Seven different outlines before a family repeats. Owners start at different rocks and
  // take different strides through them, so even a board full of first islands is varied.
  const rock = ROCKS[(owner + n * (1 + (owner % (ROCKS.length - 1)))) % ROCKS.length] ?? "spire";
  const split = rock === "twins";
  const sign = draw() < 0.5 ? -1 : 1;
  const rise = split || rock === "steps" ? roll(12, 18) : roll(0, 7);
  const y = roll(68, 76);
  const west = { x: roll(split ? 66 : 72, split ? 70 : 87), y: y + (sign < 0 ? rise : 0) };
  const east = { x: roll(split ? 138 : west.x + 47, split ? 142 : 141), y: y + (sign > 0 ? rise : 0) };
  const farer = { x: Math.min(37, west.x - 39), y: 24 };
  // A high eastern observatory would put its lens through the planet's ring.
  // Choose sites before seeing the cargo, so changing a preview never moves a building.
  const westTower = (east.x > 129 && east.y < 83 && n % 3 !== 2) || draw() < 0.22;
  const [lookout, garden] = westTower ? ([west, east] as const) : ([east, west] as const);
  const middle = Math.floor((west.x + east.x) / 2);
  const gap = split ? roll(7, 11) : 0;
  const left = west.x - roll(25, rock === "reef" ? 48 : 37);
  const right = east.x + roll(25, rock === "reef" ? 49 : 38);
  const banks: Bank[] = [];
  const falls: Fall[] = [];
  const islets: Islet[] = [];

  function bank(start: number, end: number, a: number, b: number) {
    const edge: number[] = [];
    const foot: number[] = [];
    const lawn: number[] = [];
    const span = end - start;
    const thickness = roll(7, 11);
    const height = roll(30, 45);
    const peak = split ? roll(28, 72) / 100 : roll(35, 65) / 100;
    const knobs = roll(3, 5);
    const ledges = roll(3, 6);
    let cut = 0;
    let grain = 0;
    for (let x = start; x <= end; x++) {
      if (x >= cut) {
        cut = x + roll(3, 7);
        grain = roll(-3, 3);
      }
      const t = (x - start) / span;
      const round = Math.sqrt(4 * t * (1 - t));
      const slope = Math.max(0, Math.min(1, (x - middle + 13) / 26));
      const ground = Math.round(a + (b - a) * slope);
      const lip = ground + Math.round(2 + round * thickness + Math.sin(t * 15) + grain / 3);
      const u = sign === 1 ? t : 1 - t;
      const arc = t + (0.5 - peak) * Math.sin(t * Math.PI);
      // Draw the profile in the space below this column. Cutting it off at a fixed
      // altitude saws the points off the longer teeth and the low half of a stair.
      const reach = Math.min(height, 118 - lip);
      let depth: number;
      switch (rock) {
        case "arch":
          depth = 2 + (reach - 2) * Math.abs(Math.sin(arc * Math.PI * 2)) ** 1.8;
          break;
        case "teeth":
          depth = 5 + (reach - 5) * Math.abs(Math.sin(arc * Math.PI * knobs)) ** 2.5 * (1 - 0.4 * u);
          break;
        case "steps":
          depth = (reach * (1 + Math.floor(ledges * u))) / ledges;
          break;
        case "shelf":
          depth = 5 + (reach - 5) * u ** 2;
          break;
        case "reef":
          depth = 9 + Math.cos(t * 18) * 4;
          break;
        case "twins":
        case "spire":
          depth = reach * (t < peak ? t / peak : (1 - t) / (1 - peak)) ** 1.35;
          break;
      }
      lawn.push(ground);
      edge.push(lip);
      foot.push(lip + Math.max(3, Math.round(3 + grain + depth * Math.min(1, round * 1.35))));
    }
    banks.push({ left: start, right: end, lawn, edge, foot });
  }
  if (split) {
    bank(left, middle - gap, west.y, west.y);
    bank(middle + gap, right, east.y, east.y);
  } else bank(left, right, west.y, east.y);

  function flow(b: Bank, near: number, width: number) {
    const x = Math.max(b.left + 3, Math.min(near - Math.floor(width / 2), b.right - width - 2));
    const top = b.edge[x - b.left + Math.floor(width / 2)] ?? 0;
    falls.push({ x, y: top - 2, width, length: roll(18, 38) });
  }
  for (const b of banks) {
    const side = draw() < 0.5 ? b.left + 14 : b.right - 14;
    if (split) flow(b, side, roll(3, 10));
    else if (rock === "arch") {
      flow(b, west.x, roll(4, 10));
      flow(b, east.x, roll(3, 8));
    } else if (rock === "reef") {
      for (let i = 0; i < 4; i++)
        flow(b, Math.floor(left + ((right - left) * (i + 0.5)) / 4) + roll(-6, 6), roll(2, 5));
    } else {
      flow(b, side, rock === "shelf" ? roll(12, 19) : roll(3, 8));
      if (rock !== "shelf" && draw() < 0.64) flow(b, middle + roll(-5, 5), roll(4, 14));
    }
  }

  // Free air on either side of the main ledge, below the skyfarer and clear of the planet.
  for (const side of [-1, 1]) {
    const space = side === -1 ? left : 215 - right;
    const high = roll(62, 81);
    const count = roll(0, 2);
    if (!count && (side < 0 || islets.length)) continue;
    for (let i = 0; i < Math.max(1, count); i++) {
      const radius = roll(4, Math.min(15, Math.floor(space / 2) - 3));
      const x = roll(radius + 2, space - radius - 3);
      islets.push({ x: side < 0 ? x : 215 - x, y: i ? roll(Math.max(96, high + 27), 108) : high, radius });
    }
  }
  return { seed, rock, banks, west, east, garden, lookout, farer, falls, islets };
}
