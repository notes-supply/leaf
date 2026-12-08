# The Works

The yard behind the guild's workshop: the building with the chimney in Guild Town, and where Coins
come from. Gatherers pick things up off the forest floor, belts carry them, machines make goods of
them, and the depot in the middle takes everything in. Nothing here fells a living tree: wood is
deadfall.

The rules are `@sequoia-leaf/factory` (`packages/factory`, with a README of its own). Everything here
is the screen: the yard drawn in the town's pixel art, and an interface for building it with a mouse
or a finger. Each module's header says what it does and why; this file says where to look, and what
must hold.

```sh
bun run dev                      # with hot reload
bun run build                    # dist/
bun run test                     # the screen's own questions, the yard on a stand-in Leaf
```

Each test file runs on a fresh page (`bun test --isolate`, `test/fresh.ts`): what one file leaves (the
camera's step, the hand, the view, you, a stubbed window or clock) cannot reach the next. A plain `bun
test` over several files stops at once and says so; one file alone runs as it is.

## What to read for which work

| Work on                                     | Read                                                                               |
| ------------------------------------------- | ---------------------------------------------------------------------------------- |
| opening, the loop, the canvas               | `main.ts`                                                                          |
| the yard on Leaf: commands, catching up     | `yard.ts`, `sync.ts` (the link and the room as values), `test/fake-leaf.ts`        |
| a visit (`?of=<player>`)                    | `yard.ts` (`Follow`), `visit.test.ts`                                              |
| a yard on a land of its own (a site's)      | `lands.ts` (records fetched from Leaf before the yard is read), `yard.ts` (`take`) |
| what is in hand, drags, Escape              | `hand.ts` (one value, one `step`), `tools.ts`, `input.ts`                          |
| building, runs, Select, blueprints, undo    | `tools.ts`, `undos.ts`; `doNow` (`yard.ts`) is the one place a price is judged     |
| a blueprint's name: Save's field, Rename    | `ui/naming.ts` (the fields, kept as the line is drawn again), `ui/places.ts`       |
| Upgrade and Upgrade belts, on Select's line | `ui/dock.ts`, `ui/belt-upgrade.ts`, `tools.ts` (`upgradeMark`)                     |
| Clear this line, on a belt's card           | `ui/clear-line.ts` (the button), `belt-line.ts` (the line, lit by `pinned.ts`)     |
| the line over the dock, the dock            | `ui/dock.ts` (a print of the hand)                                                 |
| a finger's line and its cross               | `ui/finger.ts` (`fingerLine`, `awayButton`), `hand.ts`'s `done`                    |
| a kind of piece: picture, card, lamps, map  | `kinds/<kind>.ts` (one module a kind, listed in `kinds/index.ts`), `kinds/kind.ts` |
| a piece of more than one tile on the page   | `big.ts` (its box, drawn once from its own tile; its ways out; its marks)          |
| drawing a frame                             | `scene.ts` (`drawYard`, a layer at a time), `lamps.ts`, `layout.ts`, `art/*.ts`    |
| a plot drawn by its tiles: smog, borders    | `shapes.ts` (each plot's shape, once a land), `haze.ts`, `borders.ts`, `layout.ts` |
| plots that are not rectangles, to look at   | `test/lands.ts` (the lands), `review/plots.ts`, `shapes.test.ts`                   |
| the dusk, and the lamps cut out of it       | `lamplight.ts` (the yard's lamps by `lamps.ts`, the country's by its things)       |
| the graphics card, the ground on it         | `@sequoia-leaf/kit/painter.ts` (boxes, the atlas, sheets, layers), `floor.ts`      |
| a ground the floor paints, the country      | `ground-source.ts` (below), `art/ground.ts` (a yard alone's), `origin.ts`          |
| the country's ground art, what stands on it | `art/country/` (below: `source.ts` first), `review/country.ts`                     |
| the far steps and the map                   | `plan.ts`, `far.ts`, `zoom.ts`, `camera.ts`                                        |
| the country's land: its plan from Leaf      | `country.ts` (`openCountry`, `CountryRegion`)                                      |
| a yard on its site, the country round it    | `countryside.ts` (below), `site.ts`, `art/sited.ts`                                |
| choosing a home: the offer, the chooser     | `home/` (below): `offer.ts`, then `chooser.ts`, `choosing.ts`, `routes.ts`         |
| by Guild Town's gate, with no yard here     | `wander.ts`, `figure/square.ts`, `home/here.ts`, `settle.ts` (below)               |
| the square's Works and signpost             | `square-press.ts`, `home/signpost.ts`, `home/offer.ts`'s `chooseAsked` (below)     |
| a map of a town: its steps, ground, sites   | `map/` (below): `draw.ts`, `zoom.ts`, `townmap.ts`, `tiles.ts`, `looks.ts`         |
| the interface hidden (H), the belt arrows   | `bare.ts`, `arrows.ts`, `ui/view-tab.ts` (the settings menu's View tab)            |
| cards                                       | `ui/card.ts`, `ui/refs.ts`, `ui/prints.ts` (what a card prints), `ui/cards.ts`     |
| a goal anywhere, the tier's screen          | `ui/goal.ts`, `ui/standing.ts`, `ui/tier.ts`, `ui/research.ts`                     |
| endless research (tier 10), on Research     | `ui/tracks.ts`; a launch pad's rockets in `kinds/launchpad.ts`                     |
| the yard's sheet: map, trouble, makes/needs | `ui/views.ts`, `ui/table.ts`, `trouble.ts`, `walk.ts`, `flows.ts`, `arrivals.ts`   |
| numbers a minute on a card                  | `ui/numbers.ts`                                                                    |
| lessons and nudges                          | `teach.ts` (`nudge`, and `stepLessons` for when one is taken)                      |
| moments, walkers, sparks, sounds            | `events.ts`, `actors.ts`, `fx.ts`, `sound.ts`                                      |
| orders handed over by the page itself       | `auto.ts` (`due`: one at a time, none before the order clerk), `ui/autohand.ts`    |
| you in your yard: walking, the view, reach  | `figure/you.ts`, `figure/character.ts`, `figure/follow.ts`, `figure/reach.ts`      |
| how anything moves: steps, the one rounding | "How things move" (below): `figure/ticks.ts`, `figure/walker.ts`, `follow.ts`      |
| you in the country: walking, taps, the trap | `figure/abroad.ts` (below), `figure/route.ts`, `figure/trap.ts`, `figure/solid.ts` |
| the trap: its pace, the road's help, ways   | `figure/trap.ts`, `figure/reins.ts`, `figure/lines.ts`, `figure/trap-way.ts`       |
| out of your gate on a yard on its site      | `figure/out.ts`, `figure/gate.ts` (the fence and the gate), `ui/keys-shown.ts`     |
| the interface out of the gate; whose sites  | `ui/abroad.ts` (the bar, the interface stepping back), `figure/claims.ts`          |
| people in the country; a visit's visitors   | `figure/crowd.ts`, `figure/others.ts`, `figure/skins.ts`, `figure/drawn.ts`        |
| the letter, the top bar, notices, panels    | `ui/letter.ts`, `ui/hud.ts`, `ui/notes.ts`, `ui/panels.ts`, `ui/board.ts`          |

## What must hold

- **The yard is Leaf's.** The page holds a copy run by the same rules (`S.world`) and sends what the
  member does as commands, each done to the copy at once (`doNow`). Only the rules write to a yard:
  pieces in hand are drawn from a yard that shares everything with the real one but its own few
  arrays (`asIf`), and orders Leaf hung go on the board by the rules' `hear`.
- **Flat arrays, numbers throughout.** The page reads the rules' arrays where it draws and decides;
  it makes no object for each piece or tile. Things, kinds, plots and goals are numbers; names are
  used only on the wire and where art and words are looked up.
- **The rules count changes.** `y.rev` moves with every command done and every goal finished.
  Whatever is worked out from the yard and kept (the layout, the plan, trouble, flows, an aim) is kept
  by the yard object and `y.rev`, and nothing else.
- **The link to Leaf is one value** (`sync.ts`): closed, in step, giving way to Leaf's yard, or ended.
  While it gives way the yard takes no input (`gate`). Every page of a yard is in the yard's room on
  Leaf; the owner's page lets its own batches go and takes Leaf's yard when another of its pages
  acted. A check that differs is told to Leaf as a fault only when no other page's batch came
  between (Leaf's revision one past the last the page knew). Live keeps one connection for a player,
  so of the owner's pages only the last opened is in the room.
- **What is in hand is one value** (`hand.ts`), moved only by `step`. A drag belongs to the hand
  variant that began it, so it ends whenever the hand moves on: a put-away, a lost press, a blur.
  Escape steps back one stage of whatever is in hand, and never opens a card: the mouse resting where
  it was points at nothing until it moves or the yard moves under it (`ui/card.ts`'s `stillPointer`).
  A finger's Build or Remove done (a run of belt and a tunnel too), the tool stays in hand aimed at
  nothing (`done`), and the line says what was built, for every kind by one path (`ui/finger.ts`'s
  `builtLine`, before the kind's own line). Where the cross would leave nothing in hand (what `cancel`
  does to the hand: `step`'s `back`), it says "Put away"; else "Cancel", as before. With a belt in hand, a
  piece a belt is not laid over is where a line starts or ends: nothing is refused there, and a click
  there lays nothing (`tools.ts`'s `beltAim`).
- **Undo undoes only what Leaf did** (`undos.ts`, one value), and only while what it touched stands
  as it was just after. Pressed before Leaf has answered, it waits for Leaf, then undoes or says why not.
- **The mouse points at what is under it now** (`input.ts`): each frame uses the current camera to place the
  highlight and the card, including when the yard moves under a still pointer.
- **The kit's pinned card is the one source of the tile the yard marks** (`S.picked` reads it). Taking
  up a tool closes it, and so does taking away what it is about.
- **Prices are judged in one place:** `doNow`, with the purse as it is at that moment.
- **A part of the interface shows only what its print holds** (`shows`, in `ui/parts.ts`): cards,
  panels, the top bar and the line over the dock are drawn again exactly when their print differs.
- **The painter draws the whole visible yard each frame.** With WebGL2, the art is what the painters draw
  on canvases, copied to the card's atlas the first time each picture is drawn, so a picture is not
  painted on again once it has been drawn. Each layer of a frame draws what can show, by how far it
  reaches: pieces by their tiles with a margin, lamps by their light (`lamps.ts`). A piece that
  stands is listed (`put`) and drawn far to near; what is as near is drawn in the order listed.
- **No frame shows ground that is not painted.** The floor (`floor.ts`) keeps a window of the
  ground on one sheet of the card, 2,048 pixels a side over ground that goes on every way (2,560 on a
  screen 1,800 CSS pixels and wider with the WebGL painter, `largeScreen`): a chunk
  lives in the place its column and row wrap to, and a chunk behind gives its place to one ahead.
  What a view lacks is painted before the frame is drawn, and the rest of the window ahead of need,
  toward where the camera is going, in the time frames have left. A yard alone's whole ground (20
  chunks by 20 on the guild's land) is its window, kept as long as the page. After context loss, the painter gives WebGL 3 seconds to
  recover. If it cannot, the same scene continues on Canvas 2D and repaints its ground and layers.
  Browsers without WebGL use Canvas 2D from the start.
- **A plot is its tiles.** Whatever is drawn over a plot or along its edge, and wherever a word, a
  price, a sign or a clearing about it goes, is worked out from its tiles (`shapes.ts`: its tiles as
  rectangles, its outline as runs and corners, its point furthest in), never from its box, which is
  for the camera, culling and a first guess. On the guild land each plot is one rectangle, and is
  drawn exactly as it was when the page took plots for boxes.
- **One working space.** The page works in the running yard's art pixels (its land's corner at 0,
  0). Where that corner lies in the country is one value, kept by `origin.ts` alone; a yard alone
  lies at zero.
- **A yard on the guild land opens alone, as it always has.** Only a yard on a land record whose
  site Leaf knows (`site.ts`) opens the country round it (`countryside.ts`): nothing else asks for
  the plan or a land, and the floor, the camera and the scene do exactly what they did before.
- **A lesson is taken only when it is learnt** (`stepLessons`), never because something hid it. While a
  home is asked of a new member (its card due or up, or the chooser shown) or told them (the card
  saying the home just taken is yours, up until "To my yard": `home/offer.ts`'s `homeAsked`), the
  lesson waits: one thing at a time.
- **A lesson's tip is said once per step** (`stepLessons`' `begun`): the first lessons bring their place
  into view the first time they are said on the page, and never while you are on your way anywhere
  (`figure/you.ts`'s `onTheWay`). Hidden meanwhile (out of the fence, the letter, the interface put
  away) and said again, the tip waits where it is: the view stays with you.
- **The yard's zoom and the country's are kept apart** (`yard.ts`'s `zoomKept`, `keepZoom`): a page
  opened by Guild Town's gate keeps the country's, any other the yard's, so a zoom kept far out on the
  square is never taken up by the Works' door, and the yard opens as the member left it. With the
  country shut no page opens by the gate, and the yard's zoom is kept as it always was.
- **On a phone, near in, the zoom's ladder is folded** to one button that names the rung stood at
  (`ui/rungs.ts`); a press opens it, a rung chosen or Escape folds it again (`foldLadder`, first of
  what Escape puts away), each change telling what covers the map (`coversMoved`), and the pinch zooms as ever.
- **A kind of piece is one module here and one in the rules** (`kinds/new-kind.test.ts` adds a
  throwaway one and fails if anything else must change). How a kind looks, lights and reads is asked
  of its module (`pageOf`).
- **Nothing in `src/` reaches `review/` or `test/`** (`shipped.test.ts`): the page ships without them.

The screen keeps only its own settings in the browser: `works.screen.v1` (the lessons taken, the
yard's zoom and the country's by Guild Town's gate, the grade chosen for each kind, whether plot borders show, whether filled orders are handed
over by the page itself (kept as turned, and doing nothing until the yard has studied the order
clerk, tier 8 research, while `ui/autohand.ts` shows the switch in Orders locked), and whether belt
arrows move, once the player has chosen: `arrows.ts`), `works.view.v1` (the yard's sheet's last view),
`works.home.v1` (when the card offering a home was last put off: `home/offer.ts`),
`works.folds.v1` (what is folded: lists, goal cards, the card in the corner), `works.card.v1` (a
card has been pinned from the yard, so the line over the dock stops saying how) and `works.abroad.v1`
(you were last out of your gate, so the page opens just outside it).

## The ground source

The floor asks a ground source (`ground-source.ts`) for the ground's pictures. A yard alone's is
`makeGround(land)` (`art/ground.ts`); the country's sources are written to the same interface.
Everything is in the page's space: art pixels from the running yard's corner, so a box may lie at
negative places or far past the land.

| Member                      | What it gives                                                                               |
| --------------------------- | ------------------------------------------------------------------------------------------- |
| `bounds`                    | the box past which there is no ground (the picture's own colour shows); null for none       |
| `key(box, cleared)`         | one line naming what a box shows: equal keys, equal pixels                                  |
| `painting(g, box, cleared)` | the box's picture painted on a CPU canvas, a small step (a row) at a time; `paint` does all |
| `rough(tx, ty, cleared)`    | the flat colour of a tile, laid where a view outran the painting                            |

`cleared` says which of the running yard's plots are cleared. What a source keeps to:

- Any box paints the same to the pixel as the whole would, whatever was painted before.
- A box's key changes exactly when its pixels would: the floor paints a chunk again exactly then.
  Everything a key reads goes into `Hands.whose` (`floor.ts`), which the floor watches to look
  for changed chunks out of view.
- A chunk is 128 by 96 pixels (`CHUNK`), painted ahead in what is left of the page's one budget for
  what is made ahead (`aheadUntil`, `@sequoia-leaf/kit/pace.ts`: from a frame's beginning half the
  screen's frame time, at most 8 ms; 8 at 60 frames a second, 3.5 at 144), which the far map's work
  made ahead after the frame shares (`main.ts`). The country's
  grounds are held to 200 ns a pixel (`docs/COUNTRY.md`, section 11): 2.5 ms a chunk, 4.0 measured in
  Firefox (`works.chunkMs`).
- **In the country the land's workers paint the floor** (`floor-help.ts`, `map/pool.ts`): a chunk of
  the country's ground alone (`GroundSource.plain`: no yard's land over it) is given to them, with
  the page's own function on the same region (`art/country/paint.ts`, `paintAll`: the same to the
  pixel, `map/floor-job.test.ts`), in the order painting ahead would paint it, two at a time a worker,
  64 at most out (in hand, or come and not yet put); what comes back is put on the sheet in the same
  share of the frame, one a frame at least, and only if it is still wanted (what is not is let go
  however long the frame ran). What they have no room for stays on the list for them while they keep
  up; once a view is laid with a chunk still in their hands, the page paints it too for a second. A
  chunk a yard's land lies over is still painted on the page's thread, and so is one they could not
  paint or held a second (taken back). A view that outruns them is laid rough where they have its
  chunks in hand, never painted in its frame. At a
  far rung the floor paints the near view the view comes back in to (`backIn`), once, and again only
  once that view has moved a third of itself; the view waits for it, the far picture shown, before it
  comes back in (`camera.ts`), the page painting beside the workers meanwhile what they have not taken
  (four a worker in hand): Leaf is told past 500 ms (`HELD_MS`), and only past 2 s (`HELD_MOST`,
  a stopped worker) does the view come in all the same, what lacks in its tiles' flat colours. What
  the workers paint is put on the card in bursts, with frames between that send it nothing. What
  stands round the view (`countryside.ts`, `Rounds`) is asked of them ahead too; an answer not come in
  a second is given up, and the page finds it itself for five seconds. A wait a frame does not ask
  for (the trap gone back out) is given up (`BackInWait`).
- When the yard that runs changes (`origin.ts`, `runAt`), the floor's chunks go with the page's
  places: each stays where it lies in the country, showing what it showed, and only one whose key now
  says another thing is painted again (a source turns places of the page into the country's with
  `toCountry`). A land of yours keys the same running or laid beside the one that runs
  (`yoursTag`, `art/sited.ts`), so coming to build in another of your yards paints nothing again.

The country's nearest views fit half the window each way (`furthestNear`, `zoom.ts`), so painting
ahead has room; a yard alone keeps every zoom step it has.

### The country's ground (`art/country/`)

`countryGround(region)` (`source.ts`) is the seeded land of a region (`packages/land`) with nothing
on it: `bounds` null, a box's key where it lies in the country. A source that lays yards over it asks
it for what no yard covers. As parts of the plan come (`country.ts`: a town's part lays lanes and
cuts sites), the page tells it each one's box of land (`changed`, from `CountryRegion.came`): every
box whose pixels read that land gets another key, and its `revision` (put it in `Hands.whose`) moves,
so the floor paints those chunks again.

| Module         | What it holds                                                                                                                   |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `paint.ts`     | a box painted as numbers, a step at a time: its land chunks, its patch, a row of pixels a step, its flat things                 |
| `patch.ts`     | the box's tiles and four more each way, read once; heights, light, banks, water, bridges, sites                                 |
| `shapes.ts`    | the shapes the grounds are drawn in: a pixel's ground by the four tiles round it, what is blended between tiles, faces' ways up |
| `wander.ts`    | how far each pixel's edge wanders: a short wobble and a slow meander                                                            |
| `pixels.ts`    | a row of pixels: relief, banks, the water's edge, hillsides, squares, gates, stones                                             |
| `floors.ts`    | each ground's own floor (grass, hillside, the tops, woods, marsh, rock, sand, clay, stone, road, setts)                         |
| `cliff.ts`     | a rock face as one cliff: its lip, strata along it, its foot, and its shadow beside the foot                                    |
| `crossings.ts` | a bridge's planks and a ford's gravel bar                                                                                       |
| `dressing.ts`  | where things lie and stand, tile by tile: the one rule the flat things and the standing list read                               |
| `pix.ts`       | the flat things' pictures as numbers: pebbles, flowers, heather, lilies, rocks, clay                                            |
| `standing.ts`  | what stands in a box, as plain values with their feet, and the lights among it                                                  |
| `sprites.ts`   | the standing things' pictures (canvases), the Works' own where it has one                                                       |
| `looks.ts`     | the land's grounds by number, its more's bits, the palette packed                                                               |

What holds, and what the tests (`country.test.ts`, on `test/country.ts`) prove:

- Every pixel is a pure function of its place in the country, so a box alone is the same, to the
  pixel, as that box cut from a larger painting. A pixel reads at most four tiles past its box (the
  wandering edge, the tiles round where it lands, the water's ring, the light's slope); a bridge's
  way is read five tiles either way and a rock face's breadth six, once a tile, in the patch.
- No ground shows the grid: a pixel takes the ground most of the four tile middles round where its
  edge wanders to hold (`Shapes.pick`), so corners round off and a lone tile shrinks to a blob; a
  tile alone among four of one other ground of the open land is drawn as theirs; and what a tile
  says of its ground (a wood's depth, grass's wetness, heath, high ground, the tops) is blended
  between tile middles, its change wandering, not held to the tile's edge.
- Flat things (and heather) are painted into the chunk from tiles within two of the box, row by row
  from the north-west, so where two overlap the same one is on top in every box.
- Deep in a broadleaf wood, where nothing lights it, the floor is the yard's wild floor
  (`wildFloor`, `art/ground.ts`) pixel for pixel.
- A chunk of every ground paints within 200 ns a pixel on the build machine (Bun 1.4.5, one core;
  `test/ground-budget.pins.ts`, run by `bun run pins` on a machine at rest, not by every change's tests,
  since it reads a clock):
  64 (water) to 179 (clay by a river), in the build machine's time, by the fastest of 40 rounds.
  The test paints the yard's own floor in the same rounds as its clock (90 ns a pixel there), so it
  holds on a busy machine or another one. The land itself makes a chunk of 32 by 32 tiles in 0.8 ms
  on average (0.55 median, 12 at worst), about 3 ns a pixel, paid by the first box that reads it, in
  a step of its own. In a pixel's way, array literals (`const [a, b] = [x, y]`) cost an allocation
  each: they are kept out.
- What stands is drawn by the view, far to near by its feet, among its own things; it is not on the
  floor. Lights are `Light`s for `lamplight`.

## The country's land

`country.ts` gives the page the country's region (`docs/COUNTRY.md`, section 11) from the parts of the
plan Leaf keeps (`GET /plan/<mark>/<seed>/<part>`, `packages/country`). Only the review page uses
it yet; the country's ground source (above) starts from it:

- `await openCountry(leafNet(scope))` fetches the waters and the base and opens the region on them:
  the land of seed 14 with its towns, roads and squares laid. Null where Leaf has neither (the
  country shut: `404`). Nothing of the plan is worked out on the page.
- `country.want(box)` asks for the land over a box of tiles (the view and a margin): each town whose
  sites may reach it and, for a box no wider than two stretches, each stretch it touches or whose sites may reach into it, each
  fetched once. It says whether all of it is there already.
- `country.work(ms)` takes what came into the plan a few steps at a time: call it every frame. Each
  part taken in tells `country.came(fn)` the box of land it changed (a town's lanes are laid on the
  land), to paint again.
- `country.region.land` gives the ground (`chunk`, `more`, `natural`); `country.region.layout` the
  towns, roads and sites (`sitesIn`, `siteAt`, `outline`).

A part Leaf has not kept yet is answered `202` with `Retry-After`; `fetchPart` asks again then, and
after five seconds when nothing answers. `test/country.test.ts` holds that on a stand-in Leaf;
`test/country.pins.ts` (`bun run pins`) that a region opened from fetched parts has the ground and
sites of one worked out whole in Bun.

## A yard on its site

`countryside.ts` opens the country round a yard whose land is a land record (`Land.id`), on a site
Leaf says by that id (`siteOf`, `site.ts`: the site's kind, town, box and gate in the country's tiles,
and its owner's name, from `GET /v1/game/country/lands/{land}`; a review page may say instead, for a
play server's staged yards, which have no claim), on a Leaf with the country's
plan (`openCountry`). Any other yard opens alone. Open:

- `origin.ts` puts the yard's corner at its site's box. The page's space stays the yard's pixels.
- **The ground** (`art/sited.ts`) is the country's (`art/country/`) with the yard's land laid over
  it: on the tiles of the land's plots, the yard's own floor, stream, what lies in the ground and
  its flowers, as a yard alone has them (`art/ground.ts`); everywhere else the country's. The forest
  ring and the ferns are a yard alone's. A pixel is the yard's where its wandered tile is (the floor's
  own wander), so the line between them wanders as every edge of the ground does; and the yard's
  floor reads its noises at the country's pixels (`floorOf` with the land's corner), so its grass and
  the meadow round it, and its forest's floor and the country's woods, are drawn from the same
  drifts: across the line two greens differ no more often than side by side (`art/sited.test.ts`:
  2.7% across, 4.8% within; 58.9% across at the page's own pixels). A box's key is the country's and
  the yard's; the floor reads the yard's plots and the country's `revision` as one (`Hands.whose`).
- **The camera** has no edge: it follows you as you move and may be dragged anywhere over the
  country (`countryFrame`: the yard's box bounds nothing). Zoomed out, the near view ends at the
  furthest step whose view the floor's window can hold (`furthestNear`); past it come the far steps,
  which show the yard's own plan until the country's far map takes their place (`countryStep`,
  `zoom.ts`).
- **What stands** in the country round the view (trees, a town's things, boulders), but on the
  yard's own plots, is drawn in one depth order with the yard's pieces, and its lights with the yard's
  lamps (`standsRound` from `trees.ts`, `lightsRound` from `lamps.ts`). Each frame, near or far, asks
  the region for the land the view shows (`step`, from `main.ts`'s pacing).
- **You** (`figure/out.ts`, on your own yard on its site; not in a visit) are a person in the country.
  Your figure is the country's (`figure/abroad.ts`), handed to `you.ts` (`goesOut`), and what is solid
  is the site's (`figure/gate.ts`): the yard's own rule on the land it owns, as a yard alone has it; the
  site's land the yard does not own is wild land, walked but for water and redwoods; off the site's
  plots, the country's. A press with nothing in hand on any ground you can stand on walks you there
  (`press.ts`): inside the yard, on your site's land for sale, out in the country; far, the way goes by
  lanes and roads. A press on a piece or a redwood opens its card inside your fence; from outside it, a
  press on anything inside it walks you there, and the card opens once you are in (the owner's call,
  12-08: `askedAt`'s `outside`). Land for sale is asked about at its
  sign, or from the sheet's Land list with its Show me (`ui/land-list.ts`), never by pressing the ground.
  A held press or a drag moves the camera. A fence does not hold you: you cross it anywhere with the
  figure's hop (one, begun half a hop before so its top is over the fence), and a walk across it goes
  by the gate (where the path south from the depot's door meets it, a point on one smooth way) when
  that is not far out of the way. The site's own gate (Leaf's, where the site meets a
  lane) is another thing. Inside your fence a place's Drive there (a card's, or Home from inside an
  outpost) beyond the walk out of your gate is live (`figure/out.ts`'s `wayTo`, the owner's call of 12-08):
  the trap is called to your gate with the place, the feed says "The trap waits at your gate. It will drive
  you to Broadfield.", and once you are up it sets off; nearer, the button is off and says why when pressed.
  The pony trap is called (V, or the trap's button) anywhere outside the
  fence: the fence and the whole of the yard's inside are solid to it, so it is never drawn up there
  and never driven in; a tap inside the fence while you drive stops you just outside the gate.
  Called inside any fence, yours or a neighbour's, it draws up just outside that yard's gate and
  waits ("The trap waits at Quillon's gate."), and you walk out to it by the gate and get up
  (`Out.call`, `Abroad.callTo`, `gateFor` in `figure/gate.ts`). It waits only where it may stand,
  your feet fit and you can walk to it, and you walk to where it stands; with nowhere like that by the
  gate it is not called, and you are told so. A trap that waits is no obligation: all you do on foot
  goes on (the town's door, a tap, Home); you get up only by coming to it, not by walking past; its
  button ("Send the trap away") sends it off, as does walking twelve tiles further from it than you
  have been. Home pressed inside a neighbour's fence, far from home, or a place chosen from your
  places there, goes the same way: the trap waits at their gate, and once you are up drives you to
  your gate or the place chosen; sent away, it forgets the place. Home's tip and the places card say so. The button and its
  tip say what it does wherever you stand (`callWords`, `ui/abroad.ts`): inside a fence "Trap to the
  gate", whose gate it waits at; on a road or a lane, that it draws up beside you there; on your
  land, a neighbour's or the open country, that it draws up beside you there and is slower off the
  lanes and roads. The view looks ahead of a moving trap.
- **The room.** Wherever you are, the page is in the country's room, and everybody it says you hear
  is drawn, passing the yard or beyond it. Leaf holds one presence connection a player, so the page
  then leaves the yard's own room (`leaveRoom`, `yard.ts`): visitors to the yard still see it run and
  see each other, but not you. It hears the yard's room by Leaf's watch from the country's instead
  (`watchEars`, `figure/out.ts`): another page's batch is taken as in the room, its own let go, a home
  moved from another page read again, and the yard read again as the watch begins. Each time you come
  back in through the gate the page reads the yard again from Leaf too, before it takes input
  (`giveWay`). A visit, and a yard alone, are as before.
- **Neighbours' yards** (`stills/`). Every other claimed site within 96 tiles of the view holds a
  yard, drawn as Leaf last kept it: asked for in one call of up to 16 sites, each with the tag of the
  still held, and again each minute, when Leaf answers "the same" for one that has not moved on
  (`held.ts`); at most 12 held, the least recently wanted let go with the land records only they
  read. Each is drawn by the code that draws the running yard (`scene.ts`, a frame of its own: its
  land's corner, its own memory of its pieces, its own moment), its pieces,
  depot, fences, gate, signs, redwoods and undergrowth in one depth order with everything else, its
  lamps lit; its land laid over the country's ground as the running yard's is (`art/sited.ts`,
  `lay`); its land's own art (redwoods, undergrowth) made a few trees a frame. It is solid as your own
  yard is (`siteSolids`, `figure/gate.ts`): its pieces and water to you, its fence and all its inside to
  the trap. Whose site you are on is told by the site's outline (`siteAt`), as boxes lie over each
  other. Walking into one is a still for now: the yard you stand in running is to come.
- **A held site whose yard is not drawn** (`stills/awaited.ts`). Within the same reach, a site
  another holds whose yard is not drawn shows what the page knows of it: fenced along its outline in
  its holder's colour (`holderTint`, the map's own), rails on the ground and a stake every second
  tile, none across its gate. At its gate a sign (`figure/out-draw.ts`) says "Thistledown's yard is
  coming" while a home's yard is on its way (not asked yet, its still coming, or its land's art being
  made), and the bar "Thistledown's yard, coming"; where Leaf says the site holds no yard, or for an
  outpost, the sign is its holder's name alone, and for a home with none the bar calls it
  "Thistledown's site", not a yard, and an outpost "Thistledown's outpost" (`ui/abroad.ts`). Further out, the map says "Yard coming" under its
  holder's plate, as the page last knew near in (`map/draw.ts`: the first of a held site's plates to
  give way where they crowd). Once its yard is drawn, none of this shows. Every gate's sign stands over
  all that moves (a name is never under a cart or a person), and is enlarged by a whole number where
  its words would be smaller than the page's own (`signSize`, `art/gate-sign.ts`).
- **Walking into a neighbour's yard** (`stills/watched.ts`, `following.ts`). Inside a neighbour's
  fence (on a plot their yard owns), Leaf's watch moves from your own yard's room to their visit's
  room (`moveWatch`; one watch at a time), once your own yard has nothing sent and unanswered. A watch
  is one small machine, its states (asked, watching, following, stale, failed, let go) and what each
  event does in each (Leaf's word, a still, a batch, a failure, the copy no longer Leaf's, a step out,
  a newer watch) one table (`MOVES`). Only once Leaf says it watches their room is their still
  fetched, fresh (`Cache-Control: no-cache`, the yard as Leaf keeps it now and kept by no browser),
  and put in the store as their yard (`Stills.put`). From then their copy has a clock of its own (the
  still's tick at the moment it came), runs on by the rules with time, `hold` behind, and does exactly
  the batches above the still's revision, in order, each command at its tick and Leaf's check at each
  answer (`Watched.source`); a batch only corrects it, its clock on to Leaf's and its yard to what the
  owner did, so an idle owner's yard runs on. A batch left out, a copy no longer Leaf's, Leaf's yard
  more than a minute past it, or a change Leaf told fetches the still fresh again. A fetch that fails
  is asked again after the page's backoff (`STREAM_BACKOFF`); after five in a row the watch gives up,
  their yard runs by the rules as any neighbour's, and the bar says "Not live" under their name until
  Leaf's word comes again or you step out and in. No word of Leaf's is let pass: Leaf's word that
  their yard changed (a change with nothing to replay, as an outpost taken) keeps its revision as one
  the copy must reach, and a still that comes back under it, read before that change, is let go and
  asked again, never followed as if whole. Each watch has a number, and only the newest one's
  answers are taken: a still that comes for a watch let go is let go. Every batch Leaf tells a room
  names it, and each goes to the room it names alone (`watchEars`): one for a room no longer watched
  is nobody's, and your own yard hears only its own room. The room is their visit's rather than their
  home's own, because the copy is their whole state (a still's body) and Leaf's check covers all of
  it, their outposts too; and its batches come in revision order with none left out. Their copy is
  ticked by the rules alone (`stepOn`), and what the page counts of a yard (`grown.ts`, `pads.ts`) and
  the launches it shows (`fx.ts`) are kept by that yard: your own yard's counts, sounds and effects
  are as if no neighbour were there. While a yard is watched, the minute's still does not replace it,
  and a change of what it owns lays its ground again (`groundTagOf`). The bar says "Visiting Quillon's
  yard". Step out and the watch returns to your own room, which reads your own yard again.
- **Free sites' lands** (`stills/free.ts`, `stills/bare.ts`). Every home or outpost site nobody holds
  within 96 tiles of the view, the nearest 12, is laid with its natural land (`docs/COUNTRY.md` 6):
  its town's list asked once a minute at most (`GET /v1/game/country/towns/<town>/lands`), its record
  read as every record is (`lands.ts`, `takeLand`, given back as it is let go). A free site holds its
  land alone, never a yard: its ground laid over the country's, its undergrowth and redwoods drawn in
  depth with everything else, its stream's glints, and the plot a new yard would own there
  (`ownedFirst`) left a clearing; no depot, gate, fence or lamps. It is walked as wild land (`Beside`
  in `figure/gate.ts`): water and redwoods solid, no fence or inside for the trap. It never runs.
  Undergrowth is one function for every yard and free land (`standUnder`), packed per plot.
- **Neighbours' yards run** (`stills/run.ts`). Those in the view or within a screen of it, the
  nearest four (`RUN_MOST`), the yard you walked into always one of them, are run on the page from where their still stands by the rules' own tick
  (`stepTo`), one tick a tick, within 1 ms of each frame (`RUN_MS`), purely to be looked at: their
  belts carry, gnomes work, machines puff at their own place, lamps flicker, smog eases. One that
  stood (out of range, a frame's time spent, a page put away) goes on from where it stands; one whose
  owner has been away long enough stands still there, as on Leaf; what its ticks make known is let
  go. Leaf's next still the same in its owner's hand leaves the running copy alone (`keepsRunning`, by
  the rules' `sameHand`: everything a command or Leaf changes and a tick does not, where its owner was
  last there with it; Leaf's tag held so it says the same next time); one its owner had a hand in since
  (a piece built or set, a return to a yard that stood still) replaces it at once. The running copy is
  the still's own yard, let go with it; its source of ticks (`RunSource`) is what the watch's live
  state replaces when you walk in. A land's own art is kept by the land, so a new still of a yard on it
  is drawn at once. No sound comes of it: the page's sounds are your own yard's murmur and the
  buttons'.
- **Neighbours' yards as they are now** (`stills/now.ts`, `stills/bring-on.ts`, `stills/now.worker.ts`).
  A still is a yard as Leaf last kept it, at its owner's last command: for an owner away a while, long
  ago. Before it runs, the page brings it on to Leaf's now (`leafClock`) by the rules' own calls, as
  Leaf's play service brings a stored state on (`Game.tend` in slices, then `Game.advance`, never past
  where it stands still for its owner's time away), so what it reaches is what Leaf reaches when its
  owner comes back, and their first command changes nothing to be seen. It is done off the frame, in a
  worker built beside the page (`now.worker.js`), one yard at a time: the yard you walked into first,
  then the nearest the view, of those in view for 3 s (`catching.ts`); a job whose yard has been out
  of view 10 s is dropped; where the browser starts no worker, on the page in slices of 2 ms a frame.
  A yard never stands waiting: it runs from its still at once while its copy is brought on, and the
  copy, kept brought on on the page, takes the running one's place (`Stills.swap`) once the yard is out
  of view, or after 3 s in view: one jump, soon after you come. A yard past its away limit stands
  there, drawn standing, and the bar says under its owner's name "Away more than 24 h" (the page cannot
  know when they were last there, only that it was longer ago than their yard runs on by itself). A
  still let go or replaced part way has its job dropped by its number, and only the answer of the
  watch in hand is ever handed on. A tick of a large real yard is 40 to 135 µs in a worker, so a yard at
  its away limit (24 to 48 hours) takes a minute or two on a desktop, an owner away an hour a few
  seconds; the worker holds one yard, 6 to 8 MB. On a device of four cores or fewer it rests after
  each slice as long as the slice ran (half a core): on two processors of this machine a 24-hour
  catch-up of a 1,431-piece yard took 70 s so (37 s unrested), the page at 60 frames a second either way. The yard
  you walked into is followed from Leaf's clock (`Fetched.lead`): taken Leaf's lead short of it, it
  makes the lead up a tick each 100 ms down to its hold, so its owner's next command, or a still fetched
  afresh, moves it no more than that.
- **Your yards** (`yours.ts`, `docs/COUNTRY.md` 10). With an outpost, your state is a home and its
  outposts (`S.home`), which runs, is sent and is held to Leaf's check as one; the yard you build in
  (`S.world`) is the one of yours you stand in, by its site (`S.site`). Come to rest on foot on the
  land of another of your yards (a walk or a drive across it goes on as it was) and it becomes the one
  you build in: the page's places become its pixels (`Countryside.run`), the camera, you, the people
  and the floor's chunks going with them, so nothing on the screen moves and no ground is painted
  again; its land's art, made while it was drawn beside, comes in; and what was in hand, a pinned card
  and a plot being cleared are let go. Every command then names its site (`doNow`), and what is the
  player's (Coins, goals, research, the board, Undo) reads the same in any of them, as the rules make
  an outpost read those from its home. The power plaque says which yard on a line of its own ("Outpost
  in Broadfield", as your places list calls it), and so does the yard's sheet; in an outpost the power
  book's first row is its house. Every other yard of yours within 96 tiles of the view is drawn beside
  it, live: the state's own yard, running with it, never a still and never fetched; one further out
  runs with your state just the same and nothing of it is drawn. The records of your yards' lands are
  held by the same count as a still's (`ownLands`, `lands.ts`), for as long as Leaf's yard names them.
  The gnomes come to your home's gate wherever you stand (`homeAt`). Undo stays the player's and says
  where before it is pressed (`undo-where.ts`): whenever its newest entry is in another yard than the
  one you stand in, its tip and, where there is room, its button say what and where ("Undo: a belt at
  home"), what as the rules would do it, played on a copy of the state once for each entry. The
  loading dock and the cart dock are in the dock once you hold an outpost (the rules open them then),
  each drawn in the cart's hand (`art/docks.ts`) filling by quarters of a cartload (the cart dock a
  landing with a hatch, shut until a load comes, then open with what came rising in it); an outpost's house
  says on its card, in the rules' own words, that it sells nothing and takes only what its clearing
  asks for (how much is still asked, that it takes nothing until a clearing is under way, or that it
  has all it asks for), and how a cart dock feeds it (`FEEDING_THE_HOUSE`). At an outpost a plot's card
  offers Clear it and says how its goods come: by cart from home, a loading dock at home sending to a
  cart dock there, which hands them into the house, facing it or by a belt.
- **Outposts told when they open** (`outposts/open.ts`, the owner's call of 12-08). Whether a home may
  take one is the rules' own test, Coins left out (`outposts/may.ts`); the offer, the map's sites and the
  telling all go by it. The moment it may, round your own yard in its home with the country open, the
  notice says so once ("Outposts open", kept as told among the lessons taken), and from then the tier's
  screen leads with the same line while it may. Each has Show the towns: the Country rung, every town
  that takes outposts ringed till the map is pressed or left (`ui/place-card.ts`'s `markTowns`), and the
  feed's "Press a town, then Drive there."
- **An outpost's first lessons** (`outposts/lessons.ts`, the owner's call of 12-08), said by the lessons'
  own machinery (`teach.ts`'s `nudge`, ahead of the yard's), each the one next thing and taken by doing
  it: a Gatherer on the nearest heap of what this land holds, wanted by now first; a Loading dock where it
  points; then Send to… home, or first, where your home has no cart dock free, go Home and build one; at
  home, a Cart dock beside the depot, west of it, as the page first faces it, so into the depot. An
  outpost that sends home by a route already is taught none of it. Out of view, a lesson says over you
  which way and how far its place is (`Nudge.away`, `words.ts`'s `lessonTip`). A gatherer at an outpost
  with nothing where it points adds "Put a Loading dock there to cart it home." (`outpostLine`).
- **Arriving in an outpost town** (`outposts/arrive.ts`, the owner's call of 12-08). On foot on its square
  or just down from the trap there, a member who may take an outpost and has none in the town is pointed
  at its nearest free site in a lesson's own tip (drawn by `words.ts`, as the capital's signpost's): over
  them, "An outpost site is free 40 tiles to the south-east: look for its sign.", over the sign once it
  is in view, and gone once an outpost's offer is opened on the visit (`offer.ts`'s `offersOpened`).
  Which are free is Leaf's word on the town, asked once a visit; with none free, it names the nearest
  town Leaf says has one.
- **Taking and giving up an outpost** (`outposts/`, the owner's call 3: the offer is built once). A free
  home site of a town that takes outposts has a sign at its gate, "Outpost site" (`outpostSigns`, drawn
  with the claimed sites' signs). A press on it on foot opens its offer in the home offer's own card
  (`offerCard`, `outposts/card.ts`); riding, it is a press on the ground there. The card says whether it is free, what its land would bring you in the rules' own lines, one for
  each of its town's two things (`outpostWords`, in your own numbers on the land Leaf made for it:
  "Coal: your home digs 0; nothing wants it before tier 9."; `firstWantedWords` where the page does
  not hold its land), the next outpost's price,
  and where one may not be taken now Leaf's own words why, the button not offered. One press on a
  button that says the price ("Take it for 50,000 Coins") takes it
  (`POST /v1/game/country/outposts` with the price shown, which Leaf refuses once it has moved; asked
  again while Leaf makes the land); taken, Leaf's yard is read again and the outpost is yours where it
  stands. Any take's answer, and an outpost given up, leave a card up holding no choices, its button not
  offered, until its town is asked again. One take at a time (`outposts/offering.ts`, its phases
  one table, `MOVES`): while one waits, any other card says so and offers nothing. A card put away during
  it says so in the feed, and the answer is said where it can be seen, under its card's button or in the
  feed. Every ask of Leaf has a number of its own, and the card takes only its newest ask's answer; a newer ask, or the card put away, lets the older ask's retry go. The map's
  builder opens the same offer from the Town rung (`offerOutpost`); taken with its card up, the place's
  card comes back on the site where it stood, saying what is true now ("Your outpost", with Drive
  there), as a purchase is answered where it was made (`Opened.taken`, `backAsYours`). The house is its own picture, a lodge (`art/house.ts`), drawn in the depot's place with no order board, and a claimed site's sign stands clear of it (`figure/sign-clear.ts`). Its house's card says first what giving it up loses (not the Coins it cost, nor
  its plots, and Undo forgets), then "Give up this outpost", pressed twice: the rules' own refusal while
  anything but the house stands on it, else Leaf's call, its refusal in its words (`giveUpHere`).
- **Send to… and a dock's route** (`sends/`, `kinds/route-card.ts`). A loading dock's card offers
  "Send to…": Leaf's answer (`GET /v1/game/country/routes/sends`, asked once the page's own commands
  are with Leaf, so a cart dock built a moment ago is in it) lists each of your other yards with the
  road's length and a cart's time there and back, and "Send here"; or Leaf's words why not ("Build a
  cart dock there first"). "Send here" joins the route (`POST /v1/game/country/routes`). A dock's card
  then says its route in the rules' numbers: where it goes or comes from, the road, how many carts, what
  a cart carries and its time there and back, so how often one leaves, until its carts begin (three
  minutes after the join, the rules' `CARTS_WAIT`) how long until the first leaves, what is on the road
  and what waits at the far end; and "Buy a cart" at its price, with how often one would leave with it, bought
  at the price shown (Leaf refuses one that has moved). A cart dock with no route says "Nothing is sent
  here yet" and which of your other yards have a loading dock free to send there. Every cart dock's card
  says it hands its load out of its front, the way its pointer points, and at an outpost how the house
  is fed; stopped, it says why first (`sends/docks.ts`'s `stopOf`): the piece ahead does not take what
  it holds ("Stopped: the outpost house ahead does not take lamp oil."), takes nothing from its side,
  or nothing stands ahead. The "Send to…" card
  and an outpost site's offer are one machine (`offers/machine.ts`: one table, numbered asks, one act
  at a time), each a kind of it.
- **A cart's arrival and departure** (`carts/landing.ts`, `kinds/docking.ts`). A route's way ends at
  each yard's gate, and a cart stands there 5 seconds at each end (the rules' `cartAt`: its `stand`),
  drawn still, its wheels turned only by how far it has gone. By each gate a route ends at is a
  landing, part of the gate; while a cart stands, its crates hop between its tail and the landing, off
  at the far gate (the cart drawn loaded until the last is off) and on at the near one. On a short
  route the carts waiting behind the one standing (`behind`) stand in a line along the road, a place
  apart. The gate is 17 to 97 tiles from a home's fence and the view at a dock holds about 20 by 11
  tiles (11 by 25 on a phone), so a dock says itself that a cart stands at the gate for it: its bell
  swings. When a load comes in, the cart dock's hatch opens and what it gives on comes up through it
  and hops onto the belt, each as the rules hand it on; when a cart takes its load, the loading dock's
  crates hop up off its deck. The hops are one list with the depot's sill hop (`art/hops.ts`), and only
  in the yard you build in.
- **The interface out of the gate** (`ui/abroad.ts`). As you go out, what is for building and running
  the yard steps back (`body.abroad`: the tools, the line over them, the power, the books, the
  research, the nudges), a little slid and faded; what was in hand, the card and an open panel are put
  away, the keys do only what they do with the interface hidden, and no lesson is said. The purse,
  the commission's title, Back to town and the settings stay. In the tools' place a bar says where you
  are (Guild Town, the only town the plan names; and whose site you are on or beside, from the room's
  marks, `figure/claims.ts`), holds the trap (its state on its button) and Home (near your gate it
  walks you there; further, it calls the trap and drives you there by the roads), and lists the four
  people nearest you, each a press to look at them. A sign at each claimed gate in view says whose yard
  it is. Left out in the country, the page opens just outside your own gate (`works.abroad.v1`). From
  the Site rung out, where the yard's own interface steps back (`body.far`), the bar shows inside your
  fence too, so the trap is called from every rung (`barShows`); inside your own fence it has no Home,
  which would take you nowhere (`homeHere`). Near in, inside the fence, the yard's own Pony trap button
  says in the bar's words what a press does now (`trapWords`: "Trap to the gate", "Send the trap
  away"), is off while the trap is busy, and a press that sends the trap away says "The trap goes." on
  the yard's line, as the V key's does.

## Choosing a home

While the country is open, the owner of a yard on the guild land chooses the site in Guild Town's
country their yard will stand on (`docs/COUNTRY.md` 3.12 and 11), through Leaf's routes (the root
README's "The country's homes"). All of it is `home/`:

- **When** (`offer.ts`): hello says the country is open (`countryOpen`, the kit's `live.ts`; every
  page asks hello once as it opens), the page is the owner's own yard (no visit, no review page's
  yard) and that yard names no land record. Then a gold button beside the way back to town stays
  until a home is taken, and a card asks the first time the Works opens, after the letter of what the
  yard did while its owner was away; put off, it comes back a day later (`works.home.v1`). A yard
  that stands in its home has a plain "Move your home" button instead and no card; the chooser then
  moves it (Leaf's `move` says whether it may now, and the panel says why not: a move less than a
  day ago, or land of its site's own held, which the button's tip says too). Nothing is asked of
  Leaf until the chooser opens. A visitor, and everybody while the country is shut, see none of it.
- **The chooser** (`chooser.ts`) is a screen of its own over the yard; the yard's camera does not
  move. It opens the capital once for the page's life (`town.ts`: the waters, the base, the capital's
  part and its far map from Leaf, about 2 MB, kept by the browser for good), asks Leaf which sites
  the player may take and who has which, and asks again when Leaf says ("coming"). Where it stands is
  one value moved by `step` (`choosing.ts`): Leaf's word, the claims, the site pressed, a take under
  way, done, or refused (a site taken a moment ago is marked so at once, and the choice stays open).
- **The map** is a town drawn in the Works' hand (`map/`, below), on a canvas of its own, each site
  marked (`sites.ts`: free, somebody's with their name, unable to hold the yard and why, or still being
  worked out). A drag pans it, two fingers or the wheel step its zoom, a tap presses a site
  (`gestures.ts`), all kept to the town, never further out than the whole town. It draws when
  something changed, never on its own.
- **A site pressed** (`panel.ts`) shows its land as Leaf will make it (`land.ts`: `siteLand` under
  `homeRule` for the plots the yard holds anything of, written as the land record and read back, the
  yard placed on it by `placeOn`), its size, plots, way to the square, who is next door, and which
  things lie where from the depot; then the rule about moving and one gold button that names the
  site. The land is kept for the plots reached; the yard on it is placed again whenever it has
  changed since (its `rev`). A take saves the yard first (`take.ts`, `saveForHome` in `yard.ts`): from
  the press the yard takes no command, and Leaf is asked only once every command the yard sent is
  answered, so none lands after the yard is set on its new land ("Saving your yard..." while that
  lasts, up to 20 s); a take refused or given up lets the yard take commands again as it was. A
  take answered by Leaf opens the page again, on the yard in its home (Leaf's room may open
  it first, as the yard changed); the land shown is checked against Leaf's record by its id as the
  answer comes (a difference is reported), and the page that opens says which site is the home
  (kept for it in the tab, `works.home.took`).
- **Suggestions** (`suggest.ts`), drawn for each member by their id (`drawnOf` in `packages/country`):
  three of the twelve free sites nearest the square, one of the few best by water, one of the few
  most wooded, one of the few roomiest; and "near a friend", the free sites next door to the home
  of somebody whose name is typed. A site taken while its card is open gives way to the next
  suggestion of its heading, the card saying "Heron Bank was just taken by Thistledown." (`nextAfter`). A site is called by its name ("Heron Bank", `siteNames` in
  `packages/country`), the same for everybody; its number (its place by the way to the square) only
  orders the lists.
- **Larger sites** (`town.ts`, `withLarger`): where Leaf offers the capital's second-kind sites too (a
  yard fewer than 20 free home sites hold), the stretches round the capital they lie in are fetched
  the first time (`secondStretches`), and they are drawn, told of, suggested ("A larger site, further
  out") and previewed as home sites are.

`review/home-handles.ts` puts handles on `window.home` for the tours: open it, press a site, move the
map, time a pan's paints from inside the frame loop.

## By Guild Town's gate

Guild Town's gate opens this page out in the country (`?at=square`; `docs/COUNTRY.md` 11), on the
capital's square in front of Guild Town there: the capital's hall, its door open (`figure/square.ts`,
the town's `hall` on `packages/land`'s table). While the country is open, how the page opens is
decided once, from Leaf's word on the member's home (`wander.ts`, `arrival`):

- **With a home**, the yard opens as ever and you stand on the square, Home taking you home.
- **With no word from Leaf on the home** (it did not answer, or kept working it out), nothing opens,
  as the yard would start one for somebody with none: the page says the guild's server did not
  answer, with Try again.
- **With no home**, whether their yard stands on the guild land or they have none, the page opens no
  yard of theirs: opening it would start one. In its place stands a yard with no land (`noYard`: one
  tile, no plot, nothing on it, not even a depot), its corner at the country's own. Nothing of it is
  drawn or walked into, and you are outside every fence. What is for building is never shown
  (`body.yardless` with `body.abroad`), and the building keys do nothing, as out of any gate. You
  walk, call the trap and drive, and see the land, the roads, the neighbours' yards and the people.
  The ladder is the same, its rungs about you: the nearest, the near steps, is called "Near" (no yard of
  yours is there), Site is the driving rung, and Space and Back to you bring the view back to you.
  Home is "Guild Town" and takes you to its gate. The far map marks no home of yours.
- **Back to the town**: walking on into the hall's doorway, on foot, by the keys pushing north or a
  tap on the ground in front of the door, leaves the page for the town, in by its gate (the kit's
  `leaveByGate`). Anybody may, with a home or none. Standing in the doorway, or passing along it, does not.
- **The square's Works and signpost** (`square-press.ts`; the owner's call, 12-07). The hall is drawn as
  the Works' building, and a press on its picture, on foot at the yard's rungs, is the Works, as its door
  in Guild Town is: with no home, the page opens again with the chooser up (`?home=choose`, `home/offer.ts`'s
  `chooseAsked`, the chooser at once with no card first); with one, on your yard. The signpost beside it
  (`home/signpost.ts`) says where the homes are: "425 of 425 sites are free. The nearest is Fox Meadow,
  755 tiles." from the chooser's own numbers and names (`Here.homes`), with "Choose your home"; with a
  home, how far it is, with Home. With no home, the signpost is pointed at, in a lesson's own tip
  (`signpostTip`, drawn by `words.ts`), until you first press it on the page: over it while it is in view,
  "Where the free sites are: press this signpost."; out of view, over you, "The signpost to the south says
  where the free sites are." (`home/land.ts`'s `wayOf`), so it points as you come out of Guild Town's
  gate. Every other thing of the square (the well, the crates, the lamps, the notice board) is scenery:
  a press there is on the ground. Guild Town's gate's card offers "Choose your
  home" too, opening the same page (`apps/town`'s `games.ts`), to a member whose yard's postcard does not
  say it stands in a home of its own (`packages/factory`'s `postcard`, `home`).
- **Taking a home where you stand** (`home/here.ts`): with no home, standing on a free home site of
  the capital's that holds your yard, the bar names the site and offers it: "Make Fox Meadow your
  home", or with no yard at all "Start your yard here". The offer opens the site's card, which is the
  chooser's own (`panel.ts`'s `siteBody`, with no land drawn: no yard of yours is on the page), put away
  by Back or Escape. The sites are the ones the chooser shows this player (`shownSites`: the home sites
  and the larger ones Leaf offers a yard few home sites hold), and whether you have a yard at all is
  Leaf's word in its answer; an answer to an older asking than the newest is let go. The take
  is the chooser's too (`takeSite`, `step`): the same Leaf call, which starts a first yard on the site
  for somebody with none, and the same refusals in the same words. Once it is taken, the page becomes
  a yard on its site without loading again (`settle.ts`). The screen holds its last frame while the
  yard is read from Leaf, the country takes it as the yard that runs (`Countryside.settle`: the page's
  places move to its pixels, with the camera, you and the floor told, `origin.ts`), and its art is
  painted. Then the building comes back, with "Move your home", and the chooser's card says the site is
  your home, its button walking you to your yard. Anything that does not go so opens the page again
  by the square, where it opens on the yard.

## A map of a town

`map/` draws a town as a map, in the Works' hand: the chooser's map (`home/`), and the country's to
come. It is pixel art at every step (`zoom.ts`): a ladder of steps, each a picture made at so many
tiles a pixel and shown at a whole number of the screen's pixels to each of its own, nearest neighbour,
the view's corner on a whole pixel; a pinch or the wheel gathers its factor until it reaches the next
step. Nothing is smoothed, stretched by a fraction, or stroked.

- **Every rung at its own pixels** (`tiles.ts`, `draw.ts`): from a pixel a tile in, the land's own
  tiles as cells (`blockpaint.ts`: 1 to 8 pixels a tile, a chunk of the land, 32 tiles, a block);
  from a half to an eighth, the country sketched a texel a pixel (`sketch.ts`, unlit), each block
  texel for texel the far map the plan would keep at its grain; further out, the country's far map
  (`map-country`, 16 tiles a texel, kept by Leaf and sent gzipped, about 0.9 MB), a block made from
  its texels at the rung's own pixel. The view's own blocks first, then the margin its sheet is drawn
  with, nearest the middle first. No texel is shown larger than the rung's own pixel but for a
  moment: until a rung's blocks come, the next rung out's are drawn under them at the whole ratio
  (twice; the driving rung, the 2 px rung's or the 1 px rung's), and the next rung in's at half;
  a far map only at a pixel a texel or less, or twice. What nothing covers yet is plain ground.
- **The land workers** (`pool.ts`, `land.worker.ts`): up to four (eight on a machine of twelve
  cores, one on a phone of two), each with the country's region opened on the parts the page fetched
  (`regionOn`, as the page opens its own) and told every part as it comes; each keeps patches of the
  land, so the chunks a block's rim reads are made once. Built beside the page as `land.worker.js`
  (`packages/kit/tools/build-pages.ts`). A block of the walking solid's feet is made as it is asked
  (a press waits on it); everything else waits its turn, one a turn (`turns.ts`): the floor's chunks
  a view waits on to come back in, then the far rungs' pictures, then the floor's other chunks and
  what stands, one of those after four pictures in a row. So a block waits for the one job being made
  at most; and while a mover waits on its blocks (the trap setting off), the worker makes nothing else
  (`HOLD_MS` after each). The floor's chunks are never
  given to a worker with feet in hand, nor at all while the trap sets off (`moverWaits`). With none,
  the page makes the blocks itself a step a frame, and paints its floor as before.
- **A search goes on as its land comes** (`figure/asking.ts`): a block of feet that comes between
  frames lets the searches waiting on it go on at once (`landCame`), in what is left of the frame's
  share (`sliceResumes`): a trap setting off waits for its land, not a frame for each block as well.
- **Open ground** (`looks.ts`): meadow patches lit along their north-west rim, flowers on the tiles
  the near view has them (in drifts of one kind in the meadows, `flowersAt`), a stone here and there
  and tufts, a pixel to three each.
- **Between the near steps and the driving rung** (`under.ts`, `glide.ts`): the near view is drawn
  through the move, shrinking to the rung's size going out and growing from it going in, never
  larger than its own pixels, about where you were as it began; the rung is drawn as it is, live,
  on a canvas under it. From the trap's call the rung's first picture is made where the move will
  show it, about where you are drawn, in a share of each frame of its own (`rungAhead`), and the
  canvas is laid from it ahead, six tiles a frame at most; the move out to it waits until every
  tile of the screen there is drawn, a second at most (`rungWaits`), as the way back in waits for
  the near floor. So neither the move's first frame nor the rung's draws the rung at once.
- **Colours** (`looks.ts`): each ground's rough colour from the country's art, at dusk as the yard's
  plan has its grass, the far map's texels and the land's tiles alike.
- **Sites** (`fences.ts`): fenced land, tinted by who holds it. Far out, a picture of its own tiles with
  its fence a pixel wide (a free site's land a little lighter); near in, rails along its edge with a
  post every third tile, over the land's tiles, drawn once at each size and look and kept.
- **The square** has its hall on it near in, and the town's name on a plate. A site's name, and its
  holder's under it, are on plates (`figure/plate.ts`) at the kit's own size, where the site has room.

## How things move

One model for everything that moves on the page: you on foot, you in the trap, and other people. Its
numbers are `feel.ts` (`STRIDE` on foot, `DRIVE` in the trap, `VIEW` for the view).

- **Fixed steps** (`figure/ticks.ts`): moving is worked out in steps of a 120th of a second, as many as
  a frame's time holds, the rest carried to the next frame; what is drawn lies between the last two
  steps. Keys come with the moment they changed (`steer(dx, dy, ago)`), held from the first step whose
  middle comes after it. So the same keys held for the same time go the same distance at any frame rate
  and on a frame that stalled. (The page tells its keys as the frame reads them; the lab, with their
  moments.)
- **One rounding**: places are kept as they are, not rounded. Once a frame the view's corner is put on
  the screen's grid from the mover it goes with (`onGrid`, `figure/follow.ts`), and everything that
  moves is drawn at whole pixels of that grid from it (`seenFrom`), so a mover and the ground never step
  against each other. Something at rest stands on a whole art pixel: a walker stops on the pixel ahead,
  a trap creeps onto it, a way ends on one.
- **On foot** (`figure/walker.ts`): one pace (`STRIDE.pace`, 112 pixels a second), reached in a few
  hundredths of a second when a key goes down and held as long as the key, no run by a timer; a tapped
  way at the same pace, followed as a smooth line (`figure/course.ts`: heading for a point a little
  along it, so its corners are rounded and it never pauses at one; how far along only grows, so a
  hairpin is gone round), easing only into its last half tile. Against something it slides along at
  the pace's share along it, and rounds the corner of a small thing met head on.
- **A finger is a key** (`figure/finger.ts`, `FINGER` in `feel.ts`): one finger drawn over the ground
  with nothing in hand holds a way while it is down, as the walking keys do, from a point that trails
  it by at most a thumb's reach (so a turn back is a short move), steady against a hand's tremor; back
  within a tap's length of that point it lets go. Until it is a drag, where it went down settles after
  it (`FINGER.settle`): a thumb resting on the ground that creeps never starts a walk, and a quick
  flick is a short drag (a step or two, a pixel in the trap), never a tap. A tap still goes there, a
  long press still asks what is there, and two fingers zoom and move the view. With a tool in hand, in a visit, with the interface
  put away, at the map's far steps on foot, or with today's walk in a yard alone, one finger moves the
  view as it always has. The lab plays each scene held by keys again by a finger (`lab-scenes.ts`).
- **A yard alone keeps today's walk** (`character.ts`, and the view's `FollowAxis`) until the game's
  owner turns `WALKS.yards` on (`feel.ts`); the country has the new one. With it off, a yard alone is
  step for step and pixel for pixel as before. When it is turned on, `character.ts` and `FollowAxis` go.

## You in the country

`figure/abroad.ts` is you in the country: the new walker (`walker.ts`) on the land by the yard's
walking rule (`footing.ts`), and the pony trap. A yard alone walks as before (`you.ts`); the review page
walks the bare country with it, and your own yard on its site hands it the site's solids, the trap's and
the crowd (`out.ts`, above).

- **What is solid** (`solid.ts`): off the country, deep water and rock faces (the land's ground;
  shallows, fords and bridges are walked), and the foot of whatever the page draws standing
  (`standingIn`): trunks, a town's things and notice board, boulders. Undergrowth, reeds and fallen
  trunks are walked through. It is read from what is drawn, not from `packages/land`'s `Solids`,
  which makes a town's gnomes (not drawn here) and trunks over a gate (left out) solid. Feet are
  found a block of 32 tiles at a time and kept; a part of the plan that changes land is told
  (`changed`).
- **A tap** (`route.ts`): near, a way round what is solid as in a yard, by a search of at most
  `COUNTRY_MOST` squares (never every square of the country); where that does not reach the place,
  by lanes and roads (`networkWay`), each stretch found as it is reached; where neither does, as near
  as the search came, looking again from there; nowhere at all, nothing. A search names its squares
  from where it starts (`way.ts`), so places across the whole country, and west of or above the
  page's corner, are told apart.
- **The trap** (`trap.ts`, pictures in `art/trap.ts`): called, it trots up beside you and you get
  up; called again it draws up, you get down beside it and it goes. Its pace is steady
  (`reins.ts`): the way's it is on or beside (the one it is kept on, else the nearest), a road's (72
  tiles, 1,152 pixels, a second: core's `PACES`) or a lane's (28 tiles, 448 pixels, and on a town's
  square), and leaving every way for open ground, that pace for a breath and then the open ground's
  (288 pixels), each change eased over about a second. It is
  steered freely, never on rails; on a road and asked within 35 degrees of the road's own way (the
  plan's line, `lines.ts`, its doubled-back spikes passed over), it is turned to the line and kept on
  it, heading for a point along it no further than keeps the straight way there inside the road; it
  brakes before a bend for the arc that keeps it inside the road (a right angle at about 460; under
  about 70 degrees, nothing); at a fork the key held picks the branch nearer it; asked across, it leaves. It turns at one rate whatever its pace, so
  a turn of less than a right angle costs no speed; asked back the way it came, it pulls up, turns where
  it stands and sets off, in under a second. A touch never stops it dead: it slides along, and rounds a
  small thing met head on. It faces eight ways (`trap-face.ts`; the four between are its side slanted).
  Driven by itself (a far tap), it follows a way planned for a trap (`trap-way.ts`: its own room, lanes
  and roads first); where it cannot reach the lanes it does not try and the page says so (`CANNOT`).
  A way that came only as near as its search reached is planned on from near its end; where nothing
  goes nearer it stands as near as it gets and says so (`NEAREST`). Getting no nearer for two seconds,
  it plans again with what stopped it counted solid, three times, then stops and says so (`STUCK`).
- **The view** goes with you; with the trap it looks ahead the way the trap heads by its pace, worked
  out in the fixed steps and settling without overshoot (`VIEW.ahead`), and never so far that the trap
  is nearer an edge of what the interface leaves clear than a third of its length that way (`within`,
  `follow.ts`: each way its own, top and bottom, left and right). While you are up, the view is
  driven at the step for the trap's ground (`DriveZoom`, `drive-zoom.ts`; `drivingStep`, `zoom.ts`): on
  open ground and in a lane the nearest step that shows three seconds of its pace across with the trap
  at least 24 CSS pixels, never further out than the floor's window holds; on a road the country's
  driving rung (`ROAD_STEP`, `DRIVING_STEP`: a tile 4 to 6 screen pixels, movers as markers). While
  the trap drives itself to a place (`Trap.goingTo`), the view once out at the driving rung holds it
  whatever the ground, through towns and their lanes, and comes back in near once for the last
  stretch: 150 tiles from the place by the straight line or by the trip's count, or four seconds of
  its pace if that is further, and stays in while the trap stands where it ended (`view-ground.ts`). A change
  of ground waits a breath; near steps are taken a step at a time over about a second, and the move
  out to the driving rung and back in from it is one eased move of a second (`glideBy`). A player's
  own zoom during a drive is kept as an offset from it, until the drive's last stretch begins (a zoom
  within the last stretch is kept), and once you are down the view goes back to where it was.
  The step is set before the frame's middle is worked out, so the view never jumps a frame. A drive
  set off, whatever set it off (a place's card, Your places, Home, a press on the map; on foot or up
  in the trap: the trap sent somewhere new, `driveSetOff`), takes hold of you and goes with the drive
  until the member moves the view, at the drive's own step: any zoom of the member's own from before
  the press goes (`DriveZoom.forget`); far out with nothing driven yet it first comes back to you
  near, so getting down is near too. At a far
  step the view goes with the trap you drive (on foot it lets go: the map is for looking about), its
  corner on the screen's grid by the one rounding, and markers are drawn where movers are drawn.
- **The room** (`abroad.tell`, `crowd.ts`): your moves go to the country's room (`joinCountry`)
  with how you go, in sixteenths of a pixel from the country's corner through `origin.ts`: where you are
  drawn, and the way you face (a trap's of eight, 0 to 7). Everybody the room says you hear is drawn on
  foot or in a trap, between what was heard (the kit's playout), through the one rounding, faded in as
  they are met and out as they part. Figures are kept by least recent use, up to 160, four baked a frame
  (`skins.ts`, a visit's too); name plates are written for the six nearest and whoever is pointed at.

## Looking at it from outside

A review page is the page's own entry with a file of `review/` in place of `src/main.ts`, built and
served by the play server on this machine (`apps/api/test/play.ts`). The tour page is built by the
image's own build (`packages/kit/tools/build-pages.ts`), so it is as a player's: minified, in parts,
the pages' guard in its head, and its workers (the land's, `land.worker.js`) beside it:

```sh
bun apps/works/review/build-tour.ts <site>         # then /play/works-tour/tour.html
```

- `review/tour.ts`: the page with handles on `window.works` (`review/handles.ts`) for the screenshot
  tours (the kit's `packages/kit/tools/drive.ts`): `stage(...)` stages a moment on the play server
  (`POST /test/play/works`, `stage-works.ts`) and takes it; `pick`, `grade`, `aim`, `tap`, `drag`,
  `drop`, `confirm`, `build`, `remove`, `plot`, `act` and `after` act as a member would; `hold` and
  `skip` move only the screen; `open`, `card`, `close`, `look` and `zoom` show things; the chooser of
  a home has its own on `window.home` (`review/home-handles.ts`); `state()` sums
  the page up (the hand, the lessons, `differences`, `reads`, a visit's following); `bench(frames)`
  times a frame by part, and `record(ms)` the screen's own frames by part; `shot()` draws a frame and
  gives the yard's picture as a PNG; `holds()`
  says what the graphics card keeps for it, in bytes. `window.worksFrames.time(ms, pan)`
  (`review/frames.ts`) times real frames, standing or panned. A yard the play server placed on a
  capital home site (`{ "place": { "near": 0 } }`, with the country open: `play.ts --country`) stands
  there in the country (`review/site-said.ts`).
- `review/bench.ts`: the page with a generated yard of its own (`?pieces=5500`), for timing a frame
  of a yard larger than the guild's land holds. It opens nothing from Leaf (`S.alone`).
- `bun apps/works/review/check-renderer.ts` checks pixels from the ground, machine, belt and carried
  brick in Chromium using SwiftShader and then Canvas 2D. To try the fallback in the Works, open
  it with `?painter=2d`.
- `review/motion.ts`: on a fresh page, await `checkMotion(60)` or `checkMotion(144)` to check cards and
  outlines on every frame of a walk, drag and zoom. `motion(hz)` returns counts and failed frames.
- `review/gallery.ts`: a yard with every graded piece at each grade, working and not.
- `review/plots.ts`: a yard on a land whose plots are not rectangles (`test/lands.ts`: `?land=ell`, or
  twenty or so plots grown over a noisy ground), with `own`, `smog`, `clearing` and `hold` to stage
  borders, smog, signs and a clearing on them.
- `review/sheet-page.ts`: the art laid out with names (`?sheet=machines`, `items`, `grades`).
- `review/country.ts`: you in the country at seed 14 on the real floor, either painter, drawn at the
  screen's own pixels where the painter can enlarge (`review/country-step.ts`): walk by the keys or a
  tap, V or the button calls the trap; places to put you at; `window.country` for scripts
  (`country-handles.ts`: walk, steer, call, drive a road timing each frame, who is seen); `?sheet`
  lays out every standing picture. It needs the plan's parts: `review/country-serve.ts` builds it and
  gives them out (its header says how), or the play server does with the country open
  (`apps/api/test/play.ts --country <parts>`), and then everybody near in the country's room is drawn
  too. `?crowd=<n>` plays the room on the page with the kit's stand-in for Live: `n` people walking
  round the square, an eighth of them in traps (`country-crowd.ts`).
- The movement lab: how moving looks, as numbers. A scene (`review/lab.ts`) is what a player does at
  moments of its own clock (keys, a tap, the trap called or sent along stops); it is played on a rig
  at frames of 60 or 144 a second or jittering between 8 and 33 ms, and each frame records the
  mover's place, where it and a point of the ground are drawn on the screen, its speed and its
  facing. `review/lab-measures.ts` makes the numbers: the true pace and its swing, frames whose step
  against the ground is a screen pixel off or that shake, seconds stood, the share on a road.
  `bun review/lab-run.ts <parts> [out.json]` plays the country's scenes (`review/lab-scenes.ts`,
  found on the plan: the square, the most winding stretch of road with no lane beside it, a lane off a
  road, a trunk on open ground, open ground, and ten trips home by itself from two sites away)
  in Bun through the review page's own frame step (`review/country-step.ts`, `review/lab-country.ts`).
  In the page, `country.lab.start(name)` and `country.lab.next(dt)` step a scene a frame at a time
  for clips; `review/lab-yard.ts` (built as `bench.ts` is) does the same in a yard alone
  (`lab.play(name, rate)`, `lab.begin`, `lab.next`; `?walk=new` for the new walk); `?sheet=trap` on the
  country's page lays out the trap's eight ways.
- A scene in a real Firefox on the graphics card, as a player has it (headless browsers are not:
  headless Chromium never ran a drive short where a real Firefox did, one second in):
  `bun review/real-firefox.ts <base> <stand|drive-home|walk> [WxH] [seconds] [out-dir]` starts a sway of its
  own on the machine's card (wlroots' headless backend; nothing on the desktop's screens) with a Firefox
  on a profile of its own in it, plays the scene on the play server at `<base>` (the country open, the
  tour page built by `review/build-tour.ts`), and gives back each of the page's own frames, its length
  beside its work by part (`works.record(ms)`), the picture's size and its pixels to an art pixel, the
  view's scale and the floor's chunks still to paint, and a screenshot. It records only a page as a
  player's is (`review/as-players.ts`), and says what is not: the window's focus, resting, WebGL on a
  hardware card, the picture not lowered for frames that ran short, the window asked, the image's build,
  and the land's workers answering. The state it prints says the picture's real resolution: at 4K close
  in a fresh profile draws 6 of 12 pixels to an art pixel under the 5,000,000-pixel cap. Each frame's
  row says too whether the card was behind as it began and the pixels it copied up to the card (the
  resolution rule's own readings, below). `REFRESH=144` sets the screen's rate, `RENDER` its card (a
  render node: `/dev/dri/renderD129` is this machine's integrated one), `BEFORE=<expression>` is run in
  the page before it is judged (`works.pixelCap(1e9)` lifts the cap, `works.noLowering()` holds the
  resolution, `works.roadStep(null)` drives roads at the furthest near step), `CLIP=<frames>` screenshots a
  held walk frame by frame instead of recording, and `KEEP=1` keeps a recording refused for its frames
  as `refused-frames.json`. The camera's and the floor's faults that only a real painter shows are
  proved here.
- The picture's resolution is lowered only when the card is what frames waited on
  (`packages/kit/src/frame-report.ts`, `FrameTally.shortfall`). The painter sets a fence as each frame
  begins; the card is behind as a frame begins when it has not passed last frame's, that is not drawn
  the frame before last (`GlPainter.behind`), told only after four frames that copied nothing up to it
  (the floor's chunks painted ahead are copied up, and that is the page's own work). Two windows of two
  seconds running, each with fewer frames than nine tenths of the screen's, its card state told for a
  quarter of them or more and the card behind for half of those, lower it once; a stretch's first
  window (the page opening, or back from hidden or resting) never counts, nor resting frames. A frame
  long for the page's own work, a collection, or the browser's leaves the card done, so none of those
  lowers it.
- `?meter` on any page: frames a second, the longest frame, and milliseconds a frame by part (the
  layers are the page's own work on them; the card's is in `until free`).

The second design is balanced with the rules' planner, not by playing the story through: `bun plan.ts`
in `packages/factory`.
