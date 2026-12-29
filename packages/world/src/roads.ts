import { approachRoads } from "./high-street.ts";
import { bends, type Diversion, regradeRoads } from "./lanes.ts";
import { noiseOf } from "./noise.ts";
import { type RegionFile, WORLD_SEED } from "./regions.ts";
import { bridged, type Edge, greenRadius, GROUNDS, RING, type Town } from "./world.ts";

export { bends, regradeRoads };

const { fbm } = noiseOf(WORLD_SEED);
const grass = GROUNDS.indexOf("grass");
const green = GROUNDS.indexOf("green");
const stone = GROUNDS.indexOf("stone");
const path = GROUNDS.indexOf("road");
const trees = GROUNDS.indexOf("trees");

export interface RoadPlan {
  left: number;
  top: number;
  changes: readonly Diversion[];
  towns: readonly Town[];
  junctions: readonly Edge[];
}

export function roadsOf(file: RegionFile): RoadPlan {
  const junctions = new Map<number, Edge>();
  approachRoads(file, (index, edge) => junctions.set(index, { ...edge, kind: "lane" }));
  return {
    left: file.at[0],
    top: file.at[1],
    changes: bends(file).filter(({ index }) => !junctions.has(index)),
    towns: file.towns,
    junctions: [...junctions.values()],
  };
}

export function surfaceRoads(plan: RoadPlan, ground: Uint8Array, sites: Uint8Array, size: number) {
  const { left, top } = plan;
  for (const { square: q, kind } of plan.towns) {
    const cx = q.x + q.w / 2,
      cy = q.y + q.h / 2;
    const radius = Math.ceil(1.4 * greenRadius(kind));
    for (let y = Math.max(top, cy - radius); y < Math.min(top + size, cy + radius); y++)
      for (let x = Math.max(left, cx - radius); x < Math.min(left + size, cx + radius); x++) {
        const i = (y - top) * size + x - left;
        if (sites[i]) continue;
        const b = ground[i] ?? 0;
        const outside = Math.max(Math.abs(x + 0.5 - cx) - q.w / 2, Math.abs(y + 0.5 - cy) - q.h / 2) - RING;
        const soil = b & 15;
        const meadow = b === green || b === path || (outside < 5 && (soil === grass || soil === trees));
        const street = outside < 1 && (soil === stone || (soil === path && !bridged(b >> 4)));
        if (!meadow && !street) continue;
        ground[i] = fbm(x, y, 21, 21, 3) > 0.66 ? trees : grass;
      }
  }
  regradeRoads(plan.changes, ground, sites, size, left, top, plan.junctions);
}
