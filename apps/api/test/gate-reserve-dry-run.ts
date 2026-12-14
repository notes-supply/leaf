// leaf-dry: world_homes world_outposts world_regions -> regions homes outposts free capital crossing harbour woods hills open
// ./leaf gate HEAD --dry gate-reserve. The outpost gates free in the world, by the kind of their town: what the reserve looks at.
import { Database } from "bun:sqlite";

import { firstRegion, joinRegions, readRegion } from "@sequoia-leaf/world/regions";

const path = process.argv[2];
if (!path) throw new Error("Expected a snapshot path");
const db = new Database(path, { readonly: true });
const first = firstRegion(await Bun.file(new URL("../../../packages/world/data/world.json", import.meta.url)).text());
const grown = db.query<{ file: string }, []>("SELECT file FROM world_regions ORDER BY region").all();
const world = joinRegions([first, ...grown.map(({ file }) => readRegion(file))]);
const held = new Set(
  db
    .query<{ site: number }, []>("SELECT site FROM world_outposts")
    .all()
    .map((r) => r.site),
);
const kinds = new Map(world.towns.map((t) => [t.id, t.kind]));
const free: Record<string, number> = {};
for (const s of world.sites)
  if (s.kind === "outpost" && !held.has(s.id)) {
    const kind = kinds.get(s.town) ?? "none";
    free[kind] = (free[kind] ?? 0) + 1;
  }
const count = (sql: string): number => db.query<{ n: number }, []>(sql).get()?.n ?? 0;
console.log(
  JSON.stringify({
    regions: world.regions.length,
    homes: count("SELECT count(*) AS n FROM world_homes"),
    outposts: held.size,
    free: Object.values(free).reduce((a, b) => a + b, 0),
    capital: free.capital ?? 0,
    crossing: free.crossing ?? 0,
    harbour: free.harbour ?? 0,
    woods: free["wood-edge"] ?? 0,
    hills: free.hills ?? 0,
    open: free.open ?? 0,
  }),
);
