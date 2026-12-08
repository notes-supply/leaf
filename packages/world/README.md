# world

The country: 4,096 tiles a side, the capital (Guild Town) and six towns, made once by a tool and kept as data.
The browser and the server read these files; neither makes land.

- `data/world.json`: the road graph (nodes, and edges of straight runs and arcs), the towns with their squares,
  and the sites (300 home, 24 outpost), each with its gate on the graph.
- `data/ground.png`: one byte a tile, ground and detail (`groundOf` says how to read it).
- `data/height.png`: one byte every 4 tiles a side, 0 low to 255 high.
- `src/world.ts`: the types and the reader: `readWorld`, `along` (a point on an edge), `reach` and `route`
  (the quickest way over the graph at a trap's pace), `siteAt`, `groundOf`.
- `src/ride.ts`: a ride in a trap over the graph: `go` gives a ride (where it left from, where it is going, when it
  left), `seen` where the trap is at any second of it, `seconds` how long it takes (what a player is told).
- `tools/make.ts`: the tool that made the files. The towns, river, coast and roads are laid out in its tables.

To change the country, change the tool, run `bun run make` here, look at the result, and commit the data with it.
`src/world.test.ts` checks what must hold of any country: every gate reaches the capital within a minute, no site
meets another or a way, and no way kinks, turns tighter than `MIN_RADIUS` or passes by itself.
