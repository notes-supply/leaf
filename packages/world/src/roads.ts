import { approachRoads } from "./high-street.ts";
import { bends, type Diversion, regradeRoads } from "./lanes.ts";
import { noiseOf } from "./noise.ts";
import { type RegionFile, WORLD_SEED } from "./regions.ts";
import { greenRadius, GROUNDS, type Town } from "./world.ts";

export { bends, regradeRoads };

const { fbm } = noiseOf(WORLD_SEED);
const green = GROUNDS.indexOf("green");
const stone = GROUNDS.indexOf("stone");
const path = GROUNDS.indexOf("road");
const trees = GROUNDS.indexOf("trees");

export interface RoadPlan {
  left: number;
  top: number;
  changes: readonly Diversion[];
  towns: readonly Town[];
}

export function roadsOf(file: RegionFile): RoadPlan {
  const changes = new Map(bends(file).map((change) => [change.index, change]));
  approachRoads(file, (index, edge) => {
    const before = file.edges[index];
    if (before) changes.set(index, { index, before, after: { ...edge, kind: "lane" } });
  });
  return { left: file.at[0], top: file.at[1], changes: [...changes.values()], towns: file.towns };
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
        const b = ground[i];
        if (b !== green && b !== path && !(b === stone && x >= q.x && x < q.x + q.w && y >= q.y && y < q.y + q.h))
          continue;
        const cover = fbm(x, y, 24, 19, 3);
        ground[i] = cover > 0.63 ? trees : cover < 0.31 ? 16 : 0;
      }
  }
  regradeRoads(plan.changes, ground, sites, size, left, top);
}
