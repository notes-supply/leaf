# world

The country: the first region, 4,096 tiles a side, Guild Town and six towns, made from a seed and kept as data; and
the regions grown after it as members join, each 2,048 tiles a side round a town of its own. The browser and the
server read these files. Only the land maker (`src/make.ts`) makes land: the tools, and Leaf as it grows the world.

- `data/world.json`: the road graph (nodes, and edges of straight runs and arcs), the towns with their squares,
  the sites (home and outpost), each with its gate on the graph, and the features between them.
- `data/ground.png`: one byte a tile, ground and detail (`groundOf` says how to read it).
- `data/sites.png`: one byte a tile, 0 on no site, else the site's place in `world.json`'s `sites` plus 1. A site is
  grown from its gate over the land, its outline following the ground; its box in `sites` is its outline's.
- `data/height.png`: one byte every 4 tiles a side, 0 low to 255 high; each site's ground is level, and water is flat
  at its level (the sea's, or a river's surface).
- `src/world.ts`: the types and the reader: `readWorld`, `along` (a point on an edge), `reach` and `route`
  (the quickest way over the graph at a trap's pace), `siteAt`, `groundOf`.
- `src/ride.ts`: a ride in a trap over the graph: `go` gives a ride (where it left from, where it is going, when it
  left), `seen` where the trap is at any second of it, `seconds` how long it takes (what a player is told).
- `src/make.ts`: the land maker. Ground first (coast, hills, river), then towns where the ground suits each kind,
  roads between them over the ground, then each town grown as a village: farmsteads scattered round its square,
  a lane to each the cheapest way over the land (bridging a river where it must), every site grown at once from its
  gate, and fields, pasture and copses in what is left, hedged along the land's own lines; then, in the first region,
  its estates. From seed 3 it makes data/, byte for byte (`make.test.ts`).
- `src/estates.ts`: `addEstates` adds home sites whose yard box holds the whole guild land (`ESTATE_YARD`, 152 by
  116), so no yard made before the world is too big for it: near each town, then on the most open land, each with a
  lane from a crossroads already there and an outline grown over the land. It only adds: what was there keeps its ids
  and bytes, and the ground changes only on the estates and their lanes (`estates.test.ts` proves it against the files
  the world opened with). `bun tools/estates.ts [folder]` adds them to a folder of files. `src/lay.ts` holds what it
  and the land maker share.

## The world as it grows

- `src/regions.ts`: a region's file and the world of all of them. The first region is data/ (at the world's corner,
  covering four squares of the lattice); each grown region is a square of `REGION` (2,048) tiles, its file the first's
  shape plus where it lies (`cell`, `at`), where its lists begin in the world's (`from`), the rivers it sends over its
  edges (`outflows`) and the roads it ends at them (`ports`). Its pictures are the first's, its size: `sites.png`
  names its own sites, 1 for its first. `joinRegions` reads them as one world: each list the regions' one after
  another, so nothing made is ever numbered again, and a region out of its place throws.
- `src/grow.ts`: `growNext` makes the next region from the regions made so far, the same one every time: on the
  square beside them nearest Guild Town (`placesNext`; never past the coast), by the land maker on that square, joined
  to the regions beside it at their edges:
  - its heights come to theirs over its last 96 texels, equal on the edge; the difference along the edge carried in by
    its mean over a span as wide as the texel is far in, so no detail of theirs is drawn out across its land (`meetEdges`);
  - their rivers that leave over the edge carry on in it, to the sea, out over another open edge, or into a mere; its
    rivers lie below the land beside them, never on a bank above it, and its valleys only cut down;
  - the coast runs on (`coastAt`): the first region's line along it, and past it bays, headlands and coves of every size
    where the land's own noise rises and falls, one line wherever it is drawn;
  - its town's road meets theirs: at a grown region's port on the edge, or, from the first region (which has none),
    by a road laid over its open land from one of its crossings to the edge, drawn from its centre line. That road is
    the new region's, so the first region's files never change.
- `wildLand` (`src/make.ts`): a square of the lattice as it lies before any region is made there, from the seed alone
  (coast, hills, woods, ground; no river, road or site), its heights meeting any made region's beside it. A page draws
  it past the regions made, fading into haze with distance from the homes and towns, so the made world has no edge
  of its own to show: it fades into wild land.
- `tools/grow.ts`: `bun tools/grow.ts <regions> <folder>` grows regions into a folder, as Leaf would.
- `tools/sheet.ts`: `bun tools/sheet.ts <folder> <out> 1 4 16` draws the country grown by each count side by side,
  with the wild land and haze past it and the whole coast, and close in (a tile a pixel and four pixels a tile) where
  regions meet: a road over the first region, a port, a corner of four, a river and the coast over an edge, and the
  made world's own edge and corner. No region's edge is drawn: a seam shows only as the land shows it.

To change the country: change the land maker, check it with `bun test` (the first region must stay as data/ holds
it), grow a folder and look at it. `bun run make -- <seed> <folder>` makes a first region from another seed.
