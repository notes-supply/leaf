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
| a plot drawn by its tiles: borders          | `shapes.ts` (each plot's shape, once a land), `borders.ts`, `layout.ts`            |
| plots that are not rectangles, to look at   | `test/lands.ts` (the lands), `review/plots.ts`, `shapes.test.ts`                   |
| the dusk, and the lamps cut out of it       | `lamplight.ts` (the yard's lamps by `lamps.ts`, the country's by its things)       |
| the graphics card, the ground on it         | `@sequoia-leaf/kit/painter.ts` (boxes, the atlas, sheets, layers), `floor.ts`      |
| a ground the floor paints, the country      | `ground-source.ts` (below), `art/ground.ts` (a yard alone's), `origin.ts`          |
| the yard's lane: its gate, the door, docks  | `lane.ts` (the generator), `figure/gate.ts` (the gate), `review/lanes.ts` (judged) |
| the country's ground art, what stands on it | `art/country/` (`source.ts` first)                                                 |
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
| a piece's clock: its card, section, Match   | `clock/section.ts`, `clock/match.ts`, `clock/view.ts`, `ui/clocks.ts` (the mount)  |
| lessons and nudges                          | `teach.ts` (`nudge`, and `stepLessons` for when one is taken)                      |
| Fika: the questions, answers, Show me       | `guide/asks.ts` (each question and its answer), `guide/cat.ts` (where it sits)     |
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
- **One view: the world.** With the world open, wherever the painter can draw it (the graphics card's), the page is the
  country with the running yard on its site (`country-behind.ts`, `countryFor`): no switch, and no yard alone in a
  box. Close in the interface is the yard's wherever the view looks; further out than 8 screen pixels a tile it is the
  map's (`mapShown`). On the 2D painter, and with the world shut, a yard is alone, bounded by its own ground, as it
  always was. A yard's zoom is kept as its steps on a yard alone's ladder and opened on the country's at the scale it
  drew, never further out than the yard as itself (`setYardZoom`, `yardZoomSteps`).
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
- **A kind of piece is one module here and one in the rules.** How a kind looks, lights and reads
  is asked of its module (`pageOf`).
- **Nothing in `src/` reaches `review/` or `test/`** (`shipped.test.ts`): the page ships without them.

The screen keeps only its own settings in the browser: `works.screen.v1` (the lessons taken, the
yard's zoom and the country's by Guild Town's gate, the grade chosen for each kind, whether plot borders show, whether filled orders are handed
over by the page itself (kept as turned, and doing nothing until the yard has studied the order
clerk, tier 8 research, while `ui/autohand.ts` shows the switch in Orders locked), and whether belt
arrows move, once the player has chosen: `arrows.ts`), `works.view.v1` (the yard's sheet's last view),
`works.home.v1` (when the card offering a home was last put off: `home/offer.ts`),
`works.folds.v1` (what is folded: lists, goal cards, the card in the corner), `works.card.v1` (a
card has been pinned from the yard, so the line over the dock stops saying how), `works.abroad.v1`
(you were last out of your gate, so the page opens just outside it) and `works.cat.v2` (Fika has
been asked once, so it wears no "?").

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
  grounds are held to 200 ns a pixel: 2.5 ms a chunk, 4.0 measured in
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

## Looking at it from outside

For one card or view, commit the change and run this from the root. Both sides use the same
staging from this checkout. Only committed pages and game code appear in the pictures.

```sh
./leaf pictures clock                              # origin/main beside HEAD
./leaf pictures outpost --base HEAD^ --head HEAD    # two commits, branches or PR numbers
./leaf pictures offers --browser firefox --widths 360,412
./leaf pictures yard --preview 1                    # private, on the same snapshot as ./leaf preview
```

Choose `clock`, `mill`, `boiler`, `workshop`, `gatherer`, `shares`, `home`, `offers`, `town`, `yard`, `map`,
`gate` or `outpost`. To add a card, name its stage, opening action and visible element in
`review/pictures.ts`. Both revisions must support that view. Keep the longer tours for interactions.

The command takes its own heavy slot. It needs Bun, Chromium, Firefox, the real Firefox rig's
headless Sway and GPU, ImageMagick and fontconfig. It shoots at 360 and 412 CSS pixels at 2× and
1440 and 1920 at 1×. It prints a folder of native PNG pairs with the commits on the left and right.
An unchanged side is reused, and a fully cached pair needs no slot. Use `--refresh` for fresh shots.

Judge each pair at 100% before shipping. Only put inspected synthetic sheets without member names
in a secret gist. Nothing uploads automatically. `--preview N` uses one isolated snapshot for
both sides of a yard. Add `--hour` to play one hour on each. Private pairs are marked PRIVATE,
kept under the user runtime directory and never cached. Never publish them. Remove them when done.

A review page is the page's own entry with a file of `review/` in place of `src/main.ts`, built and
served by the play server on this machine (`apps/api/test/play.ts`). The tour page is built by the
image's own build (`packages/kit/tools/build-pages.ts`), so it is as a player's: minified, in parts,
the pages' guard in its head, and its workers (the land's, `land.worker.js`) beside it:

```sh
bun apps/works/review/build-tour.ts <site>         # then /play/works-tour/tour.html
bun apps/works/review/pair.ts <left> <right>        # a tier-2 pair: the same views at two refs, side by side
```

- `review/tour.ts`: the page with handles on `window.works` (`review/handles.ts`) for the screenshot
  tours (the kit's `packages/kit/tools/drive.ts`): `stage(...)` stages a moment on the play server
  (`POST /test/play/works`, `stage-works.ts`) and takes it; `pick`, `grade`, `aim`, `tap`, `drag`,
  `drop`, `confirm`, `build`, `remove`, `plot`, `act` and `after` act as a member would; `hold` and
  `skip` move only the screen; `open`, `card`, `close`, `look` and `zoom` show things; `state()` sums
  the page up (the hand, the lessons, `differences`, `reads`, a visit's following); `bench(frames)`
  times a frame by part, and `record(ms)` the screen's own frames by part; `shot()` draws a frame and
  gives the yard's picture as a PNG; `holds()`
  says what the graphics card keeps for it, in bytes. `window.worksFrames.time(ms, pan)`
  (`review/frames.ts`) times real frames, standing or panned.
- `review/bench.ts`: the page with a generated yard of its own (`?pieces=5500`), for timing a frame
  of a yard larger than the guild's land holds. It opens nothing from Leaf (`S.alone`).
- `bun apps/works/review/check-renderer.ts` checks pixels from the ground, machine, belt and carried
  brick in Chromium using SwiftShader and then Canvas 2D. To try the fallback in the Works, open
  it with `?painter=2d`.
- `review/motion.ts`: on a fresh page, await `checkMotion(60)` or `checkMotion(144)` to check cards and
  outlines on every frame of a walk, drag and zoom. `motion(hz)` returns counts and failed frames.
- `review/gallery.ts`: a yard with every graded piece at each grade, working and not.
- `review/plots.ts`: a yard on a land whose plots are not rectangles (`test/lands.ts`: `?land=ell`, or
  twenty or so plots grown over a noisy ground), with `own`, `clearing` and `hold` to stage
  borders, signs and a clearing on them.
- `review/sheet-page.ts`: the art laid out with names (`?sheet=machines`, `items`, `grades`).
- `review/clock.ts`: the Clock section on the page's own cards (`src/clock/`, mounted by
  `ui/clocks.ts`), on a small yard of the page's own (`test/clock-yard.ts`) whose clock the review
  opens as each picture needs.
  `bun review/clock-shots.ts <out-dir> [chromium|firefox]` builds it, plays one plan on it at 360, 412,
  1440 and 1920 pixels wide in both browsers, checks what the section shows at each step, and leaves
  the pictures.
- `review/shares.ts`: a splitter's shares on the page's own cards (`src/shares/`, mounted by
  `ui/shares.ts`), on a small yard of the page's own (`test/shares-yard.ts`: a full line split ahead
  and left, twelve tiles of belt each way). `bun review/shares-shots.ts <out-dir> [chromium|firefox]`
  plays its plan the same way (`review/shots.ts` builds, serves and drives for both).
- `review/factory.ts`: designs and the Factory (the rules' box; `src/designs/`, `kinds/box.ts`, `art/factory.ts`) on a
  yard of the page's own (`test/factory-yard.ts`), opened with `?designs`, which lights them for review.
  `bun review/factory-shots.ts <out-dir> [chromium|firefox]` plays its plan; with `sheet`, the Factory's
  picture alone (`?sheet=factory`) at 48, 16 and 8 pixels a tile and in a row of twenty.
- `review/queue.ts`: the line of clearings (`src/queue.ts`, drawn by `ui/clearing.ts` and `ui/land.ts`,
  bought by `queue-buys.ts`) on the game's own land, a yard that owns the first ring with a line of
  three. `bun review/queue-shots.ts <out-dir> [chromium|firefox]` plays its plan the same way.
- The movement lab: how moving looks, as numbers. A scene (`review/lab.ts`) is what a player does at
  moments of its own clock (keys, a tap, the trap called or sent along stops); it is played on a rig
  at frames of 60 or 144 a second or jittering between 8 and 33 ms, and each frame records the
  mover's place, where it and a point of the ground are drawn on the screen, its speed and its
  facing. `review/lab-measures.ts` makes the numbers: the true pace and its swing, frames whose step
  against the ground is a screen pixel off or that shake, seconds stood. `review/lab-yard.ts` (built
  as `bench.ts` is) plays a scene in a yard alone (`lab.play(name, rate)`, `lab.begin`, `lab.next`;
  `?walk=new` for the new walk).
- A scene in a real Firefox on the graphics card, as a player has it (headless browsers are not:
  headless Chromium never ran a drive short where a real Firefox did, one second in):
  `bun review/real-firefox.ts <base> <stand|drive-home|walk> [WxH] [seconds] [out-dir]` starts a sway of its
  own on the machine's card (wlroots' headless backend; nothing on the desktop's screens) with a Firefox
  on a profile of its own in it, plays the scene on the play server at `<base>` (the
  tour page built by `review/build-tour.ts`), and gives back each of the page's own frames, its length
  beside its work by part (`works.record(ms)`), the picture's size and its pixels to an art pixel, the
  view's scale and the floor's chunks still to paint, and a screenshot. It records only a page as a
  player's is (`review/as-players.ts`), and says what is not: the window's focus, resting, WebGL on a
  hardware card, the picture not lowered for frames that ran short, the window asked, the image's build,
  and the land's workers answering. The state it prints says the picture's real resolution: at 4K close
  in a fresh profile draws 6 of 12 pixels to an art pixel under the 5,000,000-pixel cap. Each frame's
  row says too whether the card was behind as it began and the pixels it copied up to the card (the
  resolution rule's own readings, below). On the Linux rig the tools draw on the first card that is
  not the integrated Radeon 610M, found by its PCI id (Firefox's `RENDER` names another node). `LEAF_GPU=610m` is
  refused: on 16 Dec runs on that card hard-froze the rig. Time a slow card with `DRIVE_ANGLE=swiftshader`.
  For example, run `bun apps/works/review/cost.ts HEAD vulkan --scene door`
  or change `vulkan` to `firefox`. `REFRESH=144` sets the Firefox screen's rate. `BEFORE=<expression>` is run in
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
