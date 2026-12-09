# world

The country: 4,096 tiles a side, Guild Town and six towns, made from a seed by a tool and kept as data.
The browser and the server read these files; neither makes land.

- `data/world.json`: the road graph (nodes, and edges of straight runs and arcs), the towns with their squares,
  the sites (home and outpost), each with its gate on the graph, and the features between them.
- `data/ground.png`: one byte a tile, ground and detail (`groundOf` says how to read it).
- `data/sites.png`: one byte a tile, 0 on no site, else the site's place in `world.json`'s `sites` plus 1. A site is
  cut from the land along its lane, its outline following the ground; its box in `sites` is its outline's.
- `data/height.png`: one byte every 4 tiles a side, 0 low to 255 high; each site's ground is level, and water is flat
  at its level (the sea's, or a river's surface).
- `src/world.ts`: the types and the reader: `readWorld`, `along` (a point on an edge), `reach` and `route`
  (the quickest way over the graph at a trap's pace), `siteAt`, `groundOf`.
- `src/ride.ts`: a ride in a trap over the graph: `go` gives a ride (where it left from, where it is going, when it
  left), `seen` where the trap is at any second of it, `seconds` how long it takes (what a player is told).
- `tools/make.ts`: the generator. Ground first (coast, hills, river), then towns where the ground suits each kind,
  roads between them over the ground, then each town grown from its square in streets and courts.

To change the country: change the tool, run `bun run make -- <seed> <folder>`, look at it, check it with
`WORLD_DATA=<folder> bun test`, and commit the data once it is chosen. `bun run make` alone remakes `data/` (seed 3).
