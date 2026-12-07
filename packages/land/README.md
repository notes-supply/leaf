# The land

The country's seeded land and its plan (`@sequoia-leaf/land`): the ground of every tile of a region
65,536 tiles a side, worked out from a seed, and the plan on it: about forty towns, the roads between
them, lanes round each town, and every site's outline. The land is a pure function of the seed, so the
server and every page work out the same tiles. It is a rules package: it imports only Leaf's hashes
and noise (`packages/core/src/plane.ts`), reads no DOM and knows nothing of the Works. Nothing uses
it yet (`docs/COUNTRY.md`, sections 4 and 5).

Copied from Outworks at `eff89a0`, the same owner's work, AGPL-3.0-only here. The generator is not
edited: its files are pinned by hashes, and the pins say when anything moved.

## What to read for which work

| To work on                                                                      | Read                                                                                                                |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| what the land is made of: its grounds, its parts, its resources, a home's least | `src/starter.ts` (data only)                                                                                        |
| opening a region from a seed; the plan's mark                                   | `src/game.ts`                                                                                                       |
| the ground of a tile, a chunk at a time, and what a page reads to draw it       | `src/land.ts`, `src/land-chunks.ts`; how a tile is decided: `src/cover.ts`                                          |
| height, rivers and lakes                                                        | `src/relief.ts`, `src/waters.ts`, `src/waters-near.ts`, `src/rivers.ts`, `src/drawing.ts`                           |
| towns, roads, lanes and sites (parcels): the plan and its parts                 | `src/plan.ts`, then `src/towns.ts`, `src/roads.ts`, `src/lanes.ts`, `src/homes.ts`, `src/parcels.ts`, `src/wide.ts` |
| a site's outline as runs                                                        | `src/outline.ts`                                                                                                    |
| parts as bytes, and kept on disk                                                | `src/plan-bytes.ts`, `src/cache.ts` (reads files: not in the index)                                                 |
| the two far maps                                                                | `src/map.ts`                                                                                                        |
| what is solid on the land; a mover's pace                                       | `src/solid.ts` (`Standing`: what the caller says stands; the Works walks by its own), `src/walk.ts`                 |
| the trap and other vehicles; the way home by road                               | `src/vehicles.ts`, `src/byroad.ts`                                                                                  |
| from where a site may be claimed                                                | `src/claim.ts`                                                                                                      |
| that the land is the same on every engine                                       | `test/exact.test.ts`; in Chromium and Firefox, `test/engines.ts` and `tools/engines.ts`                             |
| the pins: the land's and the plan's hashes                                      | `test/alone.test.ts` (in every check), `test/land.pins.ts`, `test/plan.pins.ts`                                     |
| baking the plan's parts; surveying seeds                                        | `tools/bake.ts`, `tools/survey.ts`                                                                                  |

## Commands

```sh
bun test                       # the fast tests, in `bun run verify`: about 6 seconds
bun run pins                   # bakes the test region's parts, then every test that reads them
bun run landing                # bakes seed 7's whole plan, then the tests over many seeds
bun run bake                   # seed 7's whole plan into .cache/plans
bun run bake -- --seed 3 --into <folder> town-1 stretch-7-7
bun run survey -- --into <folder outside the repository> 1-16
bun run survey -- --into <folder outside the repository> --towns 15
bun run engines                # the land's numbers in Bun, headless Chromium and headless Firefox
```

`bun run pins` bakes into the repository's `.cache/plans` (ignored by git) what its tests read of
seed 7: the waters, the base, both far maps and towns 0 and 1. From nothing that took 63 seconds
on 8 processes here, and the tests 16 more; with the parts kept, the tests alone. A test that needs
the plan's base or a town is a `*.pins.ts`; one that needs neither is a `*.test.ts` and runs in
`bun run verify`.

CI runs `bun run pins` in a job of its own (one of the `land` jobs in `.github/workflows/ci.yml`,
beside the country's pins) on a pull request that changes this package or
`packages/core/src/plane.ts`, keeping `.cache/plans` between runs under the code's mark, saved even
when a pin fails.

`bun run engines` works out the numbers of `test/engines.ts` (seed 7's land alone, the hash
`test/alone.test.ts` pins, and a seed's waters and the 16 by 16 chunks round its capital) in Bun,
then in headless Chromium and Firefox from a page built of the same code, and fails where any
differs. It needs both browsers on the path and is not in CI.

## The plan's parts

A part is a pure function of the seed and the versions (`LAND_VERSION` 5, `LAYOUT_VERSION` 7,
`PLAN_BYTES_VERSION` 2) and the land's data: `waters`, `base` (towns and roads), `map-region`,
`map-town`, `town-<n>` (a town's lanes and home sites) and `stretch-<i>-<j>` (the second and frontier
sites of a square of 4,096 tiles; 256 of them). `bun run bake` writes each under
`plan-<land>-<layout>-<plan's mark>-<code's mark>-<seed>-<part>.bin` and skips one already there. The
plan's mark (`planMarkOf`) is a hash of the versions and the land's data: 338715708454104 for the
starter land, the same as Outworks'. The code's mark (`codeMark`) is a hash of this package's
source, minus the files that have no say in the plan.

Leaf keeps the country's parts the same way, beside its database, and serves them to the page
(`apps/api/src/country`, `apps/works/src/country.ts`); the seed and the parts' names are
`packages/country`'s.

## What changed from Outworks

Outworks' `packages/region` at `eff89a0`, with its tests, and `packages/plot/src/heap.ts` (the one
binary heap). Left behind: `busy.ts`, `follow.ts`, `board.ts`, `messages.ts`, the half of `game.ts`
that opens Outworks' factory, and the walking rule and way-finder (below). What changed, and only
this:

- `src/starter.ts` holds the land's data that Outworks' content compiled (`packages/content`:
  `starter.ts`, `compile.ts`, `define.ts`), word for word: the eleven grounds by number, the parts,
  the resources (clay by water, stone on high ground) and what a home holds at least.
- `src/game.ts` keeps `openRegion` and `planMarkOf`. A `Game` is the land's data, what a home needs
  and the plan's mark; `STARTER` is the starter land's.
- `src/solid.ts` asks the caller what stands on a tile (`Standing`); nothing stands by default.
  Outworks asked its plot.
- `src/vehicles.ts` reads the road's ground from the land's data (`roadsOf(region)`).
- `src/noise.ts` takes `hashU`, `hash` and `vnoise` from Leaf's `packages/core/src/plane.ts`, which
  already had them, the same arithmetic. That file now has a say in the plan: the code's mark hashes
  it too, and `test/exact.test.ts` reads it.
- Outworks' walking rule (`unsound`, `blocked`, `freed` in `walk.ts`) and its way-finder (`way.ts`)
  are not copied. Leaf already walks by copies of them, tuned for the Works
  (`packages/factory/src/footing.ts`, `apps/works/src/figure/way.ts`); two walking rules would feel
  different and drift apart. The country walks by the Works' one over the land's `Solids`. `walk.ts`
  keeps the pace (`inPace`), which `vehicles.ts` uses.
- `src/land.ts` and `src/waters.ts` were over 500 lines; their tails moved unchanged into
  `src/land-chunks.ts` and `src/waters-near.ts`.
- `check.ts` and `planchecks.ts`, the soundness checks the tests use, are in `test/`.
- Tests that built Outworks' content now build the land's data by hand. Gone with what they tested:
  a test of the factory gathering a resource, a test of a recipe leaving the plan's mark alone, and
  the tests of walking and finding a way. Every pin is as it was. `test/alone.test.ts` is new: it
  pins the land without its plan in every check, its hash worked out by Outworks' own code.

Proof that the copy is the same land: `bun run pins` passes with every pin untouched, and the 13
parts of seed 7 Outworks kept (waters, base, both maps, towns 0, 1, 2, 3 and 38, stretches 7-7, 7-8,
8-7 and 8-8) baked here are byte for byte the same.
