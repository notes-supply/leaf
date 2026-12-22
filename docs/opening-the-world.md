# Opening the world

The world's home sites are behind one switch, `WORLD_OPEN` (`apps/api/src/config.ts`, off by default).

## Opening it

The world runs on thasus. The lead opens it by setting `WORLD_OPEN` to `"true"` in
`deploy/leaf.yaml` and shipping that change through the usual signed release. Leaf loads the map at
startup, so changing this setting restarts the server. Check `./leaf status` for the ready writer.
Outpost offers and automatic growth can change while the server runs. See [World switches](world-switches.md).

As each member's page next loads (the restart reconnects every open page, as any deploy does):

- **A member with a built yard and no home** opens on the map, with a home that fits their yard suggested: Move, or
  Later.
- **A member with no yard** is offered the nearest free home. Their yard is made where they take it; none is made
  before.
- Everybody sees the whole country in one view, with neighbours' yards on their sites and carts on the roads.
  Press a site or town to open its card.

## The first hour

Run `apps/api/scripts/world-watch.sh 15` every 15 minutes. It needs `kubectl` with the `apollo` context
and `jq`. It reads thasus samples from Mimir through the Kubernetes API. A missing row means no sample.
Counters show the increase over the window and totals since startup, since a first event can precede
the first scrape. Each `boot_peak_MiB` is the peak since startup of a pod seen during the window.
The container limit includes workers and the renderer. Compare `current_MiB` with `limit_MiB`.

The rehearsal
(`apps/api/test/rehearse-open.ts`, 49 real yards on a Leaf run as production) housed 49 of 49 with no refusals. Its
worst first claim took 0.35 s, the server stayed under half a core, and resident memory peaked at 570 MB.

**Close the world again** on any of these:

- a world route answering 5xx, or any claim refused `state_unreadable` (a yard Leaf could not read);
- more than 3 claims refused `not_placed` in 15 minutes (yards not set on their land);
- `catching_up` answers still climbing after the first 15 minutes, or the longest overdue tend over 60 s for 10
  minutes;
- event-loop p99 over 0.5 s, or resident memory over 1.5 GB, for 10 minutes;
- keeping yards live costing more than one core for 10 minutes.

**Not reasons to close:**

- `taken`, `too_small` and `slow_down` refusals: the page moves on to the next site that fits, or asks again.
- Moves.
- Pages that found no free home fitting their member's yard (`nowhere`). Those members can play their yard alone
  ("Later"), but tell Notes how many there are: the world may need more large sites.

## Closing it

The lead sets `WORLD_OPEN` to `"false"` in `deploy/leaf.yaml` and ships the change. While shut:

- Every `/v1/game/world` route answers `404 world_shut`, and hello no longer says `world`.
- Pages show the yard alone: no map, no country, no claims, no rides. Pages left open keep the map until they
  reload, and their claims and rides are refused `world_shut` (counted by result).
- **Homes held stay held** (`world_homes`), and land records stay (`works_lands`).
  - A member who already took or moved a home keeps their yard on that site's land. It opens and plays as before,
    because its land is read whether the world is open or not, drawn without the country round it.
  - They cannot move it until the world opens again, and a placed yard is never given up, open or shut. When it
    opens again, everything is as it was.
- **A member with no yard** who opens the Works while it is shut gets a yard made as before the world. When the world
  opens again, that yard has no home, so they meet the Move or Later card.
- Rides are kept in memory only, so the restart forgets them.

## Growing it

The lead runs `./leaf flip WORLD_GROW on` or `off`. Each new sweep reads the setting.
It does nothing while the world is shut.

- **On**, Leaf looks at the world's free homes as it starts, after each home taken, and every ten minutes. When fewer
  than 40 free homes fit a new yard, or fewer than 4 fit the largest yard there is (as large as a grown region makes
  room for, 112 by 84), it grows the next region (`packages/world`'s `growNext`) and looks again, at most four regions
  a look.
- A region grows in a worker of its own, started for it and stopped after, so its memory goes back each time. The
  worker rests as it works and keeps under half a core (`leaf_world_growth_core`); a region takes some 20 to 40 s.
- Each region is kept in `world_regions` (its file and three PNGs), so backups take it, and it is never changed or
  removed (the table's triggers refuse). Pages fetch the region list at `/v1/game/world/regions` and each region's
  files by tag (`/v1/game/world/regions/<n>/world.json`, `ground.png`, `sites.png`, `height.png`); region 0 is the
  world package's own files.
- **Off**, nothing grows, and the world is the regions grown so far: those already grown stay, their homes held.

Watch `leaf_world_regions`, `leaf_world_growth_seconds` and `leaf_world_growth_failed_total`. A failed growth is
logged and tried again at the next look; members still have the reserve meanwhile.

Pages load the world by region: every region's file as the country opens (its places and ways, for rides, cards and
the suggested home), and a region's pictures only once it comes into view, kept by the browser by tag. Past the regions
made, a page draws the wild land from the world's seed and a haze that thickens away from the homes.

## Outposts

The lead runs `./leaf flip WORLD_OUTPOSTS on` or `off` to change whether new outposts are offered. Gates held are
in `world_outposts` (`apps/api/src/world/outposts.ts`), one holder a gate, and `/v1/game/world` lists them for everyone.

- **On**, a member whose yard stands on its home may take an outpost gate (`POST /v1/game/world/outposts`) as the
  rules allow (`takeOutpost`). Each purchase waits for the outposts ahead of it, including their workers closing.
  If another kind of land job holds the turn for 2 s while the purchase waits, Leaf answers `not_laid` and nothing
  changes. `leaf_world_outpost_takes_total` counts takes by result.
- **Off**, a take is refused (`outposts_shut`). Every outpost held still shows, runs, and may be given up.
- Before production: `bun apps/api/test/outposts-dry-run.ts <copy of the database>` reads every yard read-only and
  says how many hold an outpost or read back otherwise (exit 1 on any).
