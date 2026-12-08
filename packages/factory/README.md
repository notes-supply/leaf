# The Works, second design

The rules of the second Works, on flat data: numbers in typed arrays and a few small records,
nothing for each piece and no string for each thing. Tiers 0 to 4 are whole: nodes (lessons,
projects and commissions), research and the Study, counted recipes, grades, the sorter and the cart
stop. Leaf's play service plays it as the Works (`FACTORY`, under the id `works`), and the Works'
page (`apps/works`) holds a copy and draws it; the town reads its standing's words (`src/stats.ts`).

## What to read for which kind of work

| To work on                                                                   | Read                                                                                     |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| what things, grades, recipes, plots, nodes, research and askers are          | `src/content/*.ts` (data only)                                                           |
| what a kind of piece is and how it plays (and adding one)                    | `src/kinds/<kind>.ts`, numbered in `src/kinds/list.ts`; `src/kinds/kind.ts`              |
| how a name becomes a number; what is open once some goals are done; `locked` | `src/tables.ts`                                                                          |
| what a yard holds, and its side tables                                       | `src/yard.ts`, then `src/land.ts`                                                        |
| a player's yards: the home, its outposts, and what is the player's           | `src/outposts.ts`, `src/newyard.ts` (`SHARED`); keeping them `src/keptplace.ts`          |
| a land as a record, a yard on one, and placing a yard on one                 | `src/landrecord.ts`, `src/place.ts`; the placed check `review/placed.ts`                 |
| a land and its plots: tiles, steps, edges shared; the guild land's rows      | `src/land.ts`, then `src/content/plots.ts` and `src/content/rings/`                      |
| a piece of more than one tile: its tiles, its ports, where it may stand      | `src/sizes.ts`, `src/kinds/ports.ts`, `src/footprint.ts`                                 |
| one tick                                                                     | `src/tick.ts`, `src/wire.ts` (who hands to whom, the kit), `src/power.ts`                |
| building, raising, removing, turning, setting pieces, plots                  | `src/build.ts`; many pieces at once: `src/pieces.ts`; colours: `src/lines.ts`            |
| a plan of the whole yard: kept, and put back over the yard                   | `src/whole.ts`                                                                           |
| a blueprint's name: cleaned, kept, and never shown a visitor                 | `src/printname.ts`, `src/printcommands.ts`, `src/content/printnames.ts`                  |
| a belt line: which carriers are one line, and clearing what rides on it      | `src/clearline.ts`                                                                       |
| where a figure may stand in a yard, and how its walking is checked           | `src/footing.ts`                                                                         |
| the node in hand, the line of research, the board                            | `src/orders.ts`, `src/clock.ts`                                                          |
| Leaf's game: commands, Coins, time, the view and the answer                  | `src/game.ts`                                                                            |
| keeping a yard, and the check                                                | `src/codec.ts`, `src/bytes.ts`, `src/check.ts`                                           |
| the route for a run of belt and its legs; what a piece is doing              | `src/route.ts`; `src/status.ts` (`condition` decides, `status` words it)                 |
| what a machine or a line makes and needs a minute                            | `src/planner.ts`, and `plan.ts` for the table of the slice                               |
| what an unlock is, for a screen: a typed list, each with its made sentence   | `src/unlocks.ts`; what a tier is called: `src/content/tiers.ts`                          |
| what a yard as it stands can make and needs a minute                         | `flow`, in `src/status.ts`                                                               |
| the wire from the page's side: a command written, what Leaf sends read back  | `src/page.ts`                                                                            |
| what the town is told: the postcard, the standing's words                    | `src/postcard.ts`, `src/stats.ts`                                                        |
| yards built with commands, for the tests and the play server's tours         | `test/yards.ts` (`delivering`, `generated`, `staged`)                                    |
| how long the slice takes a player                                            | `pace.ts` (its settings), then `pace/`                                                   |
| what it costs                                                                | `bench.ts`; the budgets `test/budgets.test.ts`, those that are times `test/time.pins.ts` |
| that a change to the tick leaves every yard as it was, to the bit            | `test/replays.ts` (`bun test/replays.ts --write` writes the record again)                |
| that the rules at a git ref and now do the same to every yard of a folder    | `review/exact.ts` (what is compared), then `review/against.ts`                           |
| things that do not keep (tier 8): the beat, the charger, the launch pad      | `src/beat.ts`, `src/launch.ts`, `src/kinds/charger.ts`, `src/kinds/launchpad.ts`         |
| tier 9, the furnace: coal, the air works, the blast furnace and its slag     | `src/content/tier9.ts`, `src/kinds/airworks.ts`, `src/kinds/furnace.ts`                  |
| tier 9's scrap smelter: salvage into metal only, a second mix of salvage     | `src/content/smelting.ts`, `src/kinds/smelter.ts`, `src/content/mixes.ts`                |
| tier 10, the long road: steel hulls, researched rockets, endless research    | `src/content/tier10.ts`, `src/content/tracks.ts`, `src/tracks.ts`                        |
| the yard's launches and levels: kept, read back and checked                  | `src/launches.ts`                                                                        |
| smog: made, split across plots, counted, slowing; how a card says it         | `src/smog.ts`, `src/smogsplit.ts`, `src/smogwords.ts`; numbers `content/smog.ts`         |

```sh
bun test       # every rule, the tables, the budgets and the record of the tick (about 50 seconds)
bun bench.ts   # times and sizes of generated yards of about 6,000 and 10,000 pieces, then hours of work
bun bench.ts --hours   # ms of work an hour of the yard's time for each staged yard and save, and lines that never wait
bun bench.ts --hours --lines   # lines that never wait alone: three of 41 belts from full crates into the depot
bun plan.ts    # the planner's table for every thing the slice can make
bun pace.ts    # tiers 0 to 3 played as a careful player would, and how long each goal took (about 3 seconds)
bun review/against.ts origin/main <folder>   # each yard there run an hour by main's rules and these: any difference
bun review/against.ts origin/main --ours     # the same over the staged, written and frozen yards, as CI runs it (it reports, and fails nothing)
```

## Kinds of piece

Each kind of piece is one module (`src/kinds/<kind>.ts`): what it is called and costs, the power it
draws and gives, what the rest of the rules read of it as data (`KindDef`: it holds things, carries
them across its tile, keeps a line's colour, has ways, cannot be turned, runs under tiles, ...), and
how it plays (`Hooks`): the sides it takes things in from and where it hands them, what it wants and
has room for, its step in the tick, its checks where it is set down, how it stands and its words,
what it does a minute, and what it keeps and is put back with. `src/kinds/list.ts` numbers them in
kind order (a save's numbers: a new kind goes at the end) and fills in what a module leaves out. The
loops (`tick.ts`, `wire.ts`, `status.ts`, `build.ts`, `cells.ts`, `pieces.ts` and the rest) ask each
piece's kind and name none, but the router, which lays belts and tunnels. A kind's page module is
beside it in `apps/works/src/kinds/`.

A kind's module imports nothing of the rules at run time, only their types: the tables number the
kinds from their modules, so a kind that imported them would be a loop. Each hook is handed the kit
first (`src/kinds/kit.ts` says what is in it; `KIT` in `wire.ts` is it). What kinds share is a module
of its own they import: a carrier (`line.ts`), a holder, a maker of recipes, a sink, the words
(`say.ts`). The tick looks each kind's step up by its number; the steps many kinds share are called by
their own names, so that one call site for every kind's step does not slow the tick
(`test/time.pins.ts` holds its speed, and the allocation guard of `test/budgets.test.ts` follows the
hooks and the kit).

Adding a kind is its module and its line in `list.ts`, and its page module and its line in the
page's `kinds/index.ts`: `apps/works/src/kinds/new-kind.test.ts` does exactly that to a copy of the
repository and fails if anything else has to change. A kind past 15 is kept in a save, an Undo entry
and the check by a part of its own (`cells.ts`), so a yard of none has the bytes and the check it had.

A kind may cover more than one tile (`KindDef.size`, `src/sizes.ts`): every tile it covers holds its
kind, its own tile (the middle, or the middle's top left) holds everything else about it once, and
each other tile where its own tile is (`Yard.part`, 0 for a piece of one tile). Its ports are data on
the kind (`KindDef.ports`, `src/kinds/ports.ts`): the tile-sides it takes things in by, and each output,
which may send a recipe's by-product (`RecipeInfo.also`). Every rule takes it as one piece: where it
may stand (`src/footprint.ts`), the plumbing (which hands to it on any tile and wakes every tile round
it), power (any of its tiles), Select, Move, Copy, blueprints, Undo, the save, the check and the
planner. The depot is one of three by three. The throwaway kinds in `new-kind.test.ts` include one of
two by two and one of three by three.

## The yard

A tile is `y * w + x`. Every array below is indexed by the tile, and holds `NONE` (255) for
nothing:

| Array   | Type  | What it holds                                                                                             |
| ------- | ----- | --------------------------------------------------------------------------------------------------------- |
| `kind`  | Uint8 | what stands there                                                                                         |
| `dir`   | Uint8 | the way it faces: 0 east, 1 south, 2 west, 3 north                                                        |
| `grade` | Uint8 | its grade, 1 to 4, for a belt, tunnel, splitter, joiner, sorter, gatherer, mill, bench, workshop or Study |
| `item`  | Uint8 | what a belt, splitter, joiner, sorter or tunnel mouth carries                                             |
| `prog`  | Uint8 | how far across its tile, in eighths                                                                       |
| `via`   | Uint8 | the side it was handed in from, 1 + a way, or 0 (only for drawing)                                        |
| `tint`  | Uint8 | a line's colour, 0 to 6                                                                                   |
| `turn`  | Uint8 | a splitter's next way out, a joiner's next way in                                                         |
| `shut`  | Uint8 | a splitter's shut ways, a bit each                                                                        |
| `first` | Uint8 | the way a splitter puts first, 1 + the way, or 0 for none                                                 |
| `set`   | Uint8 | the one thing a machine is told to make, or a sorter sends to its left                                    |
| `free`  | Uint8 | 1 for one of the pieces a new yard has to hand                                                            |
| `span`  | Int8  | a tunnel's tiles under: positive at the way-in mouth, negative at the other                               |
| `row`   | Int32 | the piece's row in a side table, or -1: read only by `holderOf`, `tunnelOf`                               |
| `lit`   | Uint8 | 1 where power reaches                                                                                     |
| `made`  | Uint8 | how many times the tile has been cleared, round from 255 to 0: never kept, read by Undo                   |

Side tables have a row for each piece that needs one, kept packed (a removed row takes the last),
and grow by half when full. `row` holds a holder's row for some kinds and a tunnel's for another, so
it is read only through `holderOf` and `tunnelOf`, which give -1 for a kind without that table's row
(`test/condition.test.ts` holds every file of the rules to it):

- **holders**, for gatherers, mills, benches, workshops, crates, boilers and Studies: `out`,
  `making`, `last` (things, Uint8: `last` is what a machine last began, for a screen, neither kept
  nor checked), `work` (Uint16, half-ticks), `idle`, `open`, `fuel`, `kinds` (Uint8), `count`
  (Uint16), and `stock`, how many of each thing (Uint16, 25 a row);
- **tunnels**, for each way-in mouth: `under` (thing, Uint8) and `along` (eighths, Uint8), three a row;
- **blueprints**: each one's pieces as 10 bytes a piece (kept in fewer, below).

The plumbing (`wire`) is worked out once after a change: five lists of tiles, sized by what
stands (the order things are handed on in, the tiles that carry, tunnels' way-in mouths, the pieces
that work, the boilers in reach), for each tile the sides it takes things in from, a bit each, and
for each kind of machine the recipes it may make. Which sides a piece takes things in from is
`takes`, read alike by the tick (through those bits), a piece's status and the router; whether it
takes a particular thing is `wants`, and whether it has room for it now is the tick's alone, so a full
belt is still joined. A tick runs down those lists and nothing else, and
makes nothing. Kept with the plumbing, a byte a tile says which tiles wait: each holds a thing the
tile it hands to had no room for, and handing on passes it over until a tile beside it may have room
(`src/tick.ts` says when). A full belt that cannot move costs a tick almost nothing; waiting is
forgotten with the plumbing and after every command.

Beside them, plain records: the clock, the till, the power put by, the goals (done, in the order
they were done; the node in hand; the line of research; what each goal not done has been given),
the board's orders, plots owned (in the order bought), the depot's books, and `open`: what may be
built, bought and used, worked out from the goals done (`openOf`) and never kept.

### A player's yards

A player's state is the home yard and a list of outpost yards (`Yard.outposts`), each a whole yard on its own land record, named by its site's number (`Yard.site`, null for the
home). What is the player's and not a place's is the home's alone (`SHARED` in `newyard.ts`): the
clock, Coins and the till, the goals and research and what they open, the board, the depot's stock
(only a depot puts anything in it, and an outpost has none), the pieces to hand, the blueprints, the
launches, the news and Undo's history. An outpost is a yard like any other to every rule, but those
fields of it are read and written on its home, through accessors every outpost shares
(`outposts.ts`), so an outpost cannot hold Coins or a goal of its own, and research known at home
is known in every outpost. Everything else is the yard's own: its land, what stands on it, its
power (each yard is its own grid, lit from its land's depot place), its plots, clearing and smog.
What is open changing (`reopen`) makes every yard of the player work its power and plumbing out
again. The board asks for what the player can make from the plots they own in all their yards
(`makeable`). `addOutpost(home, land, site)` adds one with its house: a piece of three by three on
its land's depot place, set down with it, never built or taken up, which takes and sells nothing
(`kinds/house.ts`; an outpost's power is its land's depot place's, as a home's is). Taking one
(`takeOutpost`) costs Coins (`OUTPOST_FIRST`, 50,000, then `OUTPOST_RISE` times the last) once the
commission of its tier is done (`OUTPOST_TIERS`: 4, 6, 8), and is refused with a code and its words
(`outpostRefusal`); giving one up (`giveUpOutpost`) is allowed while nothing but its house stands on
it, for no Coins back. Leaf does both in the yard's one transaction with the claim
(`apps/api/src/country/outpost-keeping.ts`).

**Routes and carts** (`routes.ts`): a route joins a loading dock (`kinds/loading.ts`) in one of a
player's yards to a cart dock (`kinds/cartdock.ts`) in another (both open only while the player holds
an outpost, `withDocks`), its length in road tiles given by
Leaf when it is made (`joinDocks`). The player's routes are the home's (`Yard.routes`, `SHARED`), and
their carts move after every yard's tick (`moveCarts`), on a timetable: cart `c` of `n` leaves the
loading dock at `since + c × round / n` each round trip of `2 × oneWay` ticks, so where each is is
a pure function of the route and the clock (`cartAt`; `cartAtTime` for a route as a site's mark
says it, at a moment of Leaf's clock). Leaving empty, a cart takes what waits at
the loading dock, up to `CART_HOLDS` (200), and the dock wakes what waited to hand into it
(`roomAt`); arriving, the cart whose load was taken first of those aboard (`ORDER`, a ring of cart
numbers) gives the cart dock all it has room for (200) and keeps the rest; a cart still carrying a
load takes nothing more, and gives nothing while an earlier load is aboard another. A home placed
on another land takes its routes with it (`placeOn`'s `lengths`). Every queue is a ring made with the route
(`kinds/rings.ts`, which the docks share), so a tick moves things and makes nothing, and the order
things came in is kept to the cart dock's belt. Taking up a dock ends its route (`endedRoutes`).
More carts cost Coins (`buyCart`, `cartPrice`), and a player has at most four routes for each
outpost (`ROUTES_EACH`). A state with routes is kept as version 22 (`ROUTES`).

The yards tick together on the home's clock (`step`): the clock moves once, then the home does its
tick, then each outpost in the order it was taken, so a state is the same whoever runs it. A state
of one yard ticks as it always has. Catching up is cut into slices as before: a slice is whole
ticks of the state, every yard of it each tick, so with four yards of the same size a tick takes
about four times as long and a slice of the same time covers about a quarter of the ticks; no slice
stops inside a tick. Counted on four copies of the large staged yard (`test/outposts-scale.test.ts`),
twenty ticks of the four together read what the four read alone, within a twentieth (329,776 numbers
against 317,553: one depot and one till change a little of what they do), and the state holds
1,353 KB against 1,368 KB, the player's things once.

A command names its yard by `site` (none: the home), on the wire and in the echo to visitors; an
Undo is done in the yard its entry was made in, and each entry says which (`Entry.site`). A plan of
the whole yard taken in an outpost names it, and is put back there and nowhere else.

## The land

Every land is made one way (`landOf`, in `src/land.ts`), from its parts: its ground tile by tile,
which plot each tile is on, and for each plot what is not worked out from its tiles (its id, name,
price, ring, step and clearing). A plot is a set of tiles in any shape. Its number is its place in its
land's list, and it is kept and named on the wire by its id on that land (`plotNamed`, `plotName`);
its tile count, the box round its tiles (for the camera and the labels) and which plots share an edge
of a tile with it (`Land.touch`, `touching`) are worked out from the tiles, and a land with a plot of
no tiles, a tile on a plot it does not list or two plots of one id is no land. The check mixes in the
plots a yard owns and clears by their numbers. `test/plots.test.ts` holds a land of an L, a plot with a
hole and a plot meeting the rest at a corner to all of it.

Goals open the land a step at a time (`Unlocks.land`, the highest step open in `Open.land`), and a plot
is for sale once its step is open and it shares an edge with a plot the yard owns: a corner is not an
edge. The guild land's steps: 0 the yard plot, 1 Long Meadow, 2 the Clay Bank, Stream Bend and the Old
Quarry, 3 Resin Grove, 4 Windfall Hollow, the Far Seam and the Millpond, 5 the second and third rings, 6
the fourth.

The guild land is the plots table (`content/plots.ts`, the plots themselves in `content/rings/`):
plots of 16 tiles by 12 in rings round the yard plot, each drawn as rows of letters and given its step,
and the map as large as the plots reach, put into a land's parts by `landFrom`. The first ring is the
yard and the eight round it, bought with Coins alone. The second ring (16 plots) and the third (24)
are put up for sale by tier 4's commission, and the fourth (32) by tier 6's: 81 plots, nine by nine, 144
tiles by 108. A plot past the first ring is cleared with goods first (`clearing.ts`, sized in
line-hours of a grade III machine by its ring: 0.5, 1.5 and 4.5), and then bought. Each 192 tiles of
ring 2 or further owned (rounded down: a guild plot's tiles, so each such guild plot owned) makes every
one still to buy 8% dearer (`RISE`, `risingOwned`, `plotPrice`); a plot's card says so as its land has it
(`riseLine`). Most of the salvage is in the fourth ring: 125 of the
land's 243 tiles, on five plots spread round it. Coal, tier 9's deposit, lies on 120 tiles of the
fourth ring's open ground, six plots round it (`k`), which were clear ground and were kept for it from
#431 until tier 9 gave coal its thing, as star crystal's lay in the third ring from tier 5 to tier 7
(`test/coalground.test.ts`). No plot's clearing asks for goods made of the salvage or
star crystal that lie in it, the scarce things it is bought for. Other things that lie in a plot may be in
its goods (The Narrows' oil is made of resin, and nearly every good of tiers 6 and 7 of tar), and
`test/clearing.test.ts` lists where. A fourth-ring plot with salvage asks for tier 6 goods alone, which a
yard makes as the ring is put up for sale.

A yard keeps its tiles measured from the yard plot's corner, with the size of the land it was kept on
(`keptland.ts`), so a ring added round the land moves nothing kept, and `test/rings.test.ts` holds
every staged yard and save to reading the same with one more ring than the table has. A Leaf leaves a
yard kept on more land than its own as a newer Leaf's (`later.ts`): once a Leaf with a new ring has kept
a yard, a Leaf without it answers 409 `state_unreadable` for it, so a deploy that adds a ring cannot be
rolled back. What a yard holds in memory grows with the land, whatever it owns, since its tile arrays
cover all of it. A new yard read back takes about 0.65 MB at 144 by 108 tiles, against 0.40 MB at 112 by
84: the heap a hundred such copies add, Bun's heap with their arrays' memory (`heapStats`), as `bench.ts`
measures a yard's heap. Its typed arrays alone (`bytesHeld`) are about 0.33 MB of that.

## Whole numbers

Every number a yard keeps, and every number a tick moves, is whole; the tallies are Float64Array only
for their range.

- **Coins** are thousandths. The depot pays a hundredth of a thing's worth for each that arrives
  (`ARRIVAL`: 3 for a plank); the till pays in whole Coins and keeps the rest.
- **Work** is half-ticks. A gatherer, machine or Study does `PACE[grade]` a tick it works: 2 at
  grade 1, 3 at grade 2, 4 at grade 3, and a gatherer 5 at grade 4. A recipe of 12 ticks wants 24; a
  gatherer 30; a Study 100 for each folio.
- **Belts** move `CARRY[grade]` eighths of a tile a tick: a tile in 4, 3, 2 or 1 ticks; so do
  tunnels, splitters, joiners and sorters, each at its own grade. No grade carries past a tile a tick.
- **Fast carriers of one tile.** Grades 6 to 9 carry more than a tile a tick (`CARRY` over `ACROSS`),
  so a joiner, splitter, sorter, or a belt or tunnel mouth fed from a side passes more than
  one thing a tick, and never fewer than its grade carries. Who gets a place at one more than one thing
  hands into (`Wire.waysIn`, `MERGING`) is the rule of every grade (`transport/arrival.ts`): where its
  ways take turns, the way whose turn it is; where they do not (a belt fed from a side), the way the
  tick steps first (`ORDER`, from the ways that really hand into it). A thing from a way later in that
  order comes in first only where it is a tile or more ahead and can go on out, so it never takes a
  place the earlier way would have had; that way is then owed a place this tick and keeps its turn
  (`turnAfter`, `Wire.nodeOwed`). Where the line ahead runs into a slower one (`CAPPED`), only where
  no way before it waited (a splitter's, which goes out its other way when refused, as if it had) and
  at most one brings a thing this tick (`fullBefore`): such ways may bring all the slower line passes,
  where one that does not wait would leave places it passes empty. What a way brings
  this tick counts one hop back: a thing a carrier of one tile pushes through an empty carrier of one
  tile or an empty belt into the merge (a splitter's, where it would send it: its first way out, else in
  turn, past ways with no room). A far mouth fed from a side takes turns with its own tunnel as at every
  grade (`farOnTurn`), its tunnel its way in 0, a line (`transport/farline.ts`): the far mouth steps
  first, then the carriers of one tile beside it (`drain`), then its tunnel, so the thing that crosses
  into it from its tunnel this tick comes in its turn as a belt's does into a joiner, and its tunnel
  steps as if that thing had gone on. A way-in mouth fed from a side does not take turns: it merges
  as a belt's first tile does, its tunnel the line, taking in what is ready once its tunnel steps
  (`stepTunnel`), so it gets what a belt fed from a side in its place gets; its carriers of one tile
  step right after it, but not before what a line behind an earlier one brings through that one, unless
  their thing is a tile or more ahead of it (`goesBeforeLine`). Where ways take turns, a thing that
  joins from a belt, tunnel or holder comes up behind what went before it, and a line's thing refused
  earlier in the tick is taken in its turn; where they do not, any thing once something has come in
  this tick (`Wire.nodeIn`), so no place goes empty and the first way keeps every place it fills. A
  belt or tunnel's things that cross this tick are taken in their turn as far back as its first tile,
  the line then stepping as if they had gone on, with the room a normal exit leaves (`TOOK_TAIL`,
  `TOOK_IN`). The carriers of one tile behind it step right after it, in that order (`drain`), so which
  way a row faces changes nothing; where its ways do not take turns, not past a belt or tunnel the
  tick steps before them, so all that comes along that line, through a tunnel too, comes first, unless
  their thing is a tile or more ahead of that line's first and can go on (`goesBeforeWay`); not past
  one that does not step there either. A
  splitter or sorter with another way out open keeps room behind a thing as far as it could have gone,
  not where the way it chose placed it, so a thing that way cannot take goes on to the next way, as at
  every grade. At the end of the tick each fast carrier of one tile, downstream first, sends again
  what it was refused, by its first way out and turn, and takes in what waits (`transport/catchup.ts`).
  A yard where nothing merges fast steps and hands on by twins that make none of the checks only a
  merge needs, even once a merge elsewhere in the process has made those hot (`handOn` picks
  `stepSegmentPlain` and `transport/plain.ts`'s tunnel step once a tick; `stepJunction`,
  `handIntoSingle` and `readyCarrier` keep their merging bodies apart; `turnAfter` folds into the
  hand-off): a change to how such a yard steps is made in both.
  Grades 1 to 5 play as they always have; `test/fastshares.test.ts` holds grades 6 to 9 to
  the split grade 5 gives, `test/fastlines.test.ts` lines through tunnels, collector rows, corners
  and three ways in, `test/fastsplit.test.ts` splitters whose ways out run into merges,
  `test/fastfar.test.ts` far mouths fed from a side, `test/fastwayin.test.ts` way-in mouths fed from
  a side, `test/fastslower.test.ts` belts fed from a side into a slower line, and
  `test/fasttake.test.ts` an early take
  against a normal exit.
- **Power** is counted in halves: a piece draws its kind's power once for each half its grade draws
  (2, 3, 4: `drawnAt`), and the depot, waterwheels and boilers give 2 halves for each power. Every
  screen reads power from `power` (with `speed`, the whole per cent machines work at, rounded down),
  `powerSummary` (each kind in reach and in the dark, and what it draws) and `machineRate` (one
  piece: at full power, now, and what it draws now).
- **A shortage of power** is a store (`charge`). Each tick the power there is goes into it, and when
  it holds all that is drawn it is spent and every gatherer, machine and Study works that tick; when
  it does not, none does. With 5 power of every 8 drawn they work 5 ticks in 8, exactly; what is left
  over carries to the next tick and is kept with the yard. A yard with power enough works every tick
  and keeps nothing in the store.
- **Reach** is in hundredths of a tile (`REACH`: a pylon 460), made longer by a whole percentage
  (`open.reach`: 100, 135 with "Taller pylons"), and read as a whole squared distance: a tile is in
  reach when the square of its distance is no more than the reach squared, rounded down.

## Recipes that count

A recipe takes a count of each part and makes one thing (`{ plank: 2, pot: 1 }` makes a hamper). A
machine works out what to make from what it holds as it always has: it takes a thing that some
recipe it may make (the one it is told to make, if it is told) uses together with everything it
holds, and starts the first recipe for which it holds enough of every part.

It takes a part while it holds fewer than 4 of the smallest batch of it that any such recipe takes.
Where every count is 1 that is 4, as before; so a bench with nothing set takes 4 planks, and a
hamper is not started until a second plank comes. Once it holds a pot, only the hamper is left, and
it takes planks up to 8. A machine with enough of one part and none of another takes no more of the
first; it is starved, its status names the part to tip out (`tipOut`) and the one it waits for.
Telling it what to make (`recipe`) tips out whatever it holds beyond 4 of that recipe's batches of
each part (so all of a part the recipe does not use); told nothing, beyond what the recipe of all it
may make that takes the most of each part keeps (`keeps`, `holdsMost`).

Every recipe a yard of tier 0 or 1 may make takes one of each part: the hamper and the glazed shell
are unlocked by tier 1's commission, and lanterns and raid kits are made in a workshop. A machine
makes, is told to make and takes parts in for only the recipes `locked` lets it.

A recipe may make one thing more beside its own, one with each (`RecipeInfo.also`): tier 9's steel,
with 1 slag. The machine holds the two ready apart (`Holders.also`, kept and checked), sends each by
its own way out (`Ports.out`, `"also"`), and begins nothing more until both have left, so a by-product
with nowhere to go stops it, as a still is stopped by the thing it cannot send. Its card says what
comes out beside, and the recipe's unlock says it ("Each comes with 1 slag."). A recipe that makes a
thing beside its own is the last way to come by it (`makersOf`): never how the thing is planned, nor
what its lock says, while anything else makes it, so slag is still a breaker's, planned and asked for
as before, and a blast furnace's slag is more of it. Not built: a recipe that makes two or more of
its own thing, or more than one thing beside it.

A mix that gives a thing an earlier mix gives is a last way to come by it in the same way (`besideOf`,
after the recipes that make it beside their own): tier 9's scrap smelter, after the breaker in
`MIXES`, gives copper, ingots and slag, which are planned, locked and worked out as the breaker's still.
A thing's card names such a machine only once the yard may build one. How many things a mix gives a
minute is read from its own work (`mixPerMinute`), not from how a thing it gives is planned.

## Grades

A belt, tunnel, splitter, joiner, sorter, gatherer, mill, bench, workshop and Study each have a
grade, 1 to 3, kept on the piece; grade 2 works 1.5 times as fast, costs 3 times as much and draws
1.5 times the power; grade 3, twice, 8 times and twice (`GRADES`). Lines and gatherers have a grade 4
(tier 7's research, `content/grade4.ts`); machines have none. A grade 4 gatherer works 2.5 times as
fast, costs 20 times as much and draws 3 times the power; a grade 4 line carries a tile a tick (600
a minute, twice grade 3, the fastest a line can go: `carried`) and costs 40 times as much. A yard
keeping a grade 4 piece anywhere is kept as version 13 (`FOURTH`), which a Leaf of version 12 leaves
as a newer Leaf's. A splitter, joiner or sorter
passes things on at a belt's pace for its grade, so one of a lower grade than the belts round it
holds their line back; whatever unlocks a belt's grade unlocks theirs (`content/nodes.ts`).
`open.kinds[k]` is the highest grade of a kind the yard may build, 0 for a kind not unlocked; a
grade unlocked opens a kind only once the kind itself is (the wax grades the sorter before the
sorter is known).

Building a kind over one of its kind turns it and sets it to the grade asked for, keeping what it
holds, carries, its colour and what it is set to, for the difference in price, which is given back
for a lower grade. A tunnel is raised or lowered with both its mouths. A run of belt laid along belts
does the same to each. Removing gives back what a piece cost at its grade; for one of the pieces a
new yard has to hand (grade 1), what was paid to raise it. `upgrade` raises every piece on some tiles
to the highest grade the yard may build of its kind, all or none (`upgradePrice`, `upgradeRefusal`).
A piece moved, copied, kept in a blueprint or read back keeps its grade, and one set down at a grade
not unlocked is refused with the grade and kind.

## Goals: nodes and research

`content/nodes.ts` and `content/research.ts` are two tables; `tables.ts` numbers them as one list of
goals, the nodes first. Each wants a tally (things delivered, or folios studied), may need other goals
done first, and unlocks an `Unlocks`: kinds, grades, recipes, a step of the land, tools, blueprints and
their size, cart stops, a crate's size, a pylon's reach, the depot's power, a tunnel's span, what each
plot's ground clears of smog, the hours the yard runs unwatched, the board and its hooks, whether
the page may hand orders over by itself, the rockets a launch pad may be set to, and whether launches
may be spent on endless research. Where two give a number the larger holds. A recipe
nothing unlocks is known from the start; a new yard has `START`.

- **Tiers.** Tier 0 is open from the start; each next tier opens once every lesson and commission of
  the one before is done. Each tier's land is put up for sale by the node that opens it.
- **The node in hand** takes what reaches the depot first; the board's orders take the rest. A
  goal is `ready` when it is not done, its tier is open, what it needs is done, and for a lesson,
  every lesson before it is done. `take` puts any ready node in hand; what each node has been given
  stays given. Up to 3 more may wait in a line after it, in the player's order (`queue`, `unqueue`):
  a node goes in only as it could be taken in hand, once, and with nothing in hand it is taken at
  once; taken in hand, it leaves the line. When the node in hand is finished, or a goal is finished
  while nothing is in hand, the first in the line that may be taken comes into hand; with none, the
  next lesson, else the commission of the highest tier open if it is ready, else nothing. Tier 3's
  commission needs the oil press, the workshop and the Brass folio known.
- **Research** is studied in a line of up to 4 (`study`, `unstudy`); the first is being studied. A
  Study holding a folio the research still wants works on it as a machine works (100 half-ticks at
  its grade's pace, so one every 50 ticks at grade 1), and then puts it toward the research. One the
  research has stopped wanting meanwhile stays in the Study, as does any folio the research does not
  want. A Study's work belongs to the research first in the line: when another comes first (one taken
  out, or known), every Study's work is dropped; tipping out a folio drops it only if it is the one
  being worked on. Known, the research unlocks, and the next in line begins. `knownSince` is the
  research that became known since the yard's owner was last there, for the letter about a time
  away; `machineRate` gives a Study's folios a minute at the yard's pace, as it gives a machine's.
- **Finishing** either kind of goal is one function (`finish`): it is done, what it unlocks is open,
  a node pays and the next comes into hand, research lets the next begin, and the yard has news of
  it. Leaf logs each node finished.

## What a yard may do

One function says it: `locked(open, lock)`, in `tables.ts`, gives why a yard may not yet do
something, or nothing. It is asked of a kind of piece at a grade, a recipe (its own unlock and its
machine's), a tool (an area is raised with Select as well as Upgrading an area), how many cart stops
may stand, a blueprint (its place, how many pieces, how large), the rocket a launch pad is set to,
and spending launches on endless research. Nothing else reads what is open
to decide these: building, standing and laying (`refusal`, and `pieceRefusal` for what a piece is set
to and its colour), moving, raising an area (`highest`), setting a recipe, the plumbing's recipes for
each machine (`recipesFor`), the router, keeping a blueprint, what the board may ask for, and reading
a yard back.

- **Tools.** A command of a tool the yard has not unlocked is refused with the code `locked`: `paint`
  (Paint); `move`, `copy`, `clear`, `placeBlueprint` and a `stand` of two pieces or more (Select);
  `saveBlueprint` (any blueprints); `upgrade` (Upgrading an area, and Select); `saveYard` (A plan of
  the whole yard, and Select), and a plan of the whole yard put back needs it too; a `handOver` the
  page marks as its own (`auto`, the order clerk). A single piece
  (`build`, or a `stand` of one: a removal undone) and a run of belt (`lay`) never are.
- **A run of belt** (`lay`) is made of legs (`Leg`, in `route.ts`): a belt or a tunnel, its tile and
  way, and its grade; only a tunnel's leg says how far under (`span`: 0 for the tunnel standing there,
  raised or lowered), since only a tunnel goes under, so a belt's leg cannot hold one. A leg has nothing
  to set, so the router, the page's run, the writer and the reader carry nothing else, and the rules
  stand each leg as a piece made of those parts alone (`legPiece`). On the wire a belt's leg is a
  piece's shape, with a span of 0. A run that
  names a tunnel twice, by both its mouths, is refused before anything changes, and a run is charged
  the price `priceOf` gives it. Its `turn` turns a belt already standing where the run starts, and
  nothing but a belt.
- **Clearing a line** (`clearLine`, `src/clearline.ts`) names one tile, and the rules work the line
  out from the yard (`beltLine`): every belt, splitter, joiner, sorter and tunnel joined to it as
  things travel, downstream and upstream, as the plumbing says who hands to whom (a way out or the
  one tile a carrier hands to, which takes from that side, and a tunnel's two mouths), as far as
  anything that is not a carrier. A splitter's shut way and the side a sorter does not send to are
  not joined; two belts side by side that hand nothing on to each other are two lines. Every carrier
  of the line is emptied as pasting a layout empties one (`clearCarrier`), under the ground too, and
  nothing else changes: no Coins, nothing to the depot or an order, nothing a machine or crate holds,
  no setting. What it carried is lost, as when a belt is removed, and Undo does not bring it back: it
  keeps no Undo entry and leaves the history as it was, as a tick does. It needs nothing unlocked.
  Its news says how many things went from how many carriers, a tunnel counted once
  (`{ kind: "cleared", items, carriers }`). It is refused `nothing_to_clear` where no carrier
  stands and on a line with nothing on it.
- **A copy** (`copy`) is one command, as a move is: the tiles, the turns and the corner. What stands
  on those tiles is stood again there (`copyOf`), all or none whatever its size, with the same checks
  as standing those pieces, and charged as one change.
- **Standing pieces** (`stand`) is only for putting back what was taken away (an undone removal), at
  most 160 a command, since Leaf reads a body of at most 16 KiB: a larger put-back goes as several,
  each all or none. A colour in it needs Paint, and what a piece is set to its own unlock. A
  blueprint is set down by naming its place, its corner and its turns (`placeBlueprint`), all or
  none, whatever its size. A tunnel named with its span over a tunnel must be that tunnel, going in
  on its tile that way that far, and is raised or lowered; two pieces of one set on one tile, as a
  kept blueprint might hold, are refused.
- **A blueprint's name** (`printname.ts`). Saving (`saveBlueprint`, `saveYard`) may carry a name,
  and `namePrint` names a kept blueprint again; one with none, and one pasted from a code (which
  carries pieces alone), is called by its place ("Blueprint 3": `content/printnames.ts`). A name is
  cleaned by the rules alike on Leaf and on the page (`cleanName`): control characters, invisible
  ones and bidirectional overrides dropped (a list of code points, not a Unicode class, so every
  engine drops the same), every run of spaces, tabs and line breaks one space, none at either end,
  Unicode's composed form, and cut to 24 characters as a player counts them (`characters`: a letter
  with its accents, an emoji with its skin tone and the emoji a joiner joins to it, a flag, the
  Hangul letters of one syllable), so no
  character is ever cut in two; a character holds 6 marks and 12 code points at most. One that
  cleans to nothing, or to its place's name, is none. It is cleaned as the command is read off the
  wire and again as it is kept, and the command's notes say it as kept (`{ kind: "named" }`), which
  the page puts on its copy (`hearNames`), but never on a place a command it sent later changed
  again, so a place ends up called what Leaf last kept for it. Naming moves no Coins, changes nothing but the name,
  keeps no Undo entry (as saving and throwing away keep none), and is refused `no_blueprint` for a
  place with nothing in it. Two blueprints may have the same name. A blueprint's code is the same
  named or not.
- **A plan of the whole yard** (`whole.ts`, the tier 4 research of that name, the most the game asks
  for any: about 15 hours of grade III lines of each folio) keeps every piece in the yard
  (`saveYard`), on the tiles each stood on, whatever their number or the land they cover, in one of
  the yard's places for blueprints. Set down (`placeBlueprint`, whose corner and turns it does not
  read), it goes back where it was taken and makes the yard its layout, all or none (`yardPlan`,
  `placeYard`): a piece that stands as the plan has it stays, with what it holds and is doing
  (staying carriers are cleared of what they carried); every
  other is taken up, and every piece of the plan not standing is stood, each priced as the rules
  price it (one taken up gives back what it cost, and one of the pieces to hand goes back to hand; one
  stood costs its price, less one to hand while the yard has one). It is refused whole for any piece
  that cannot stand, with its reason, and for Coins short of the net price, with how many for the
  whole. Undo takes it back as one entry (`history.ts`).

- **Coins.** The yard keeps no purse: Leaf plays a command (`FACTORY.apply`) with none, and its
  ledger refuses a price the member's Coins do not cover. The page plays the same command on its copy
  with the purse as it is at the moment it sends (`play(y, command, purse)`): whatever costs more than
  the purse and the till's whole Coins (which a command that costs pays in first) is refused with the
  rules' own sentence ("Not enough Coins", or "Not enough Coins: 12 short" for many pieces at once),
  and nothing changes.

## Pieces new to this design

- **The Study** (`study`), one tile: takes folios in from any side, holds up to 20 of each kind, and
  draws 6 power at grade 1. Its work, and the folio it works on, are kept with the yard.
- **The cart stop** (`stop`): takes things in from any side, and each has reached the depot at once.
  A yard may stand as many as it has unlocked.
- **The sorter** (`sorter`): takes things in from behind; the one thing it is set to (`sort`) goes out
  to its left, or once flipped (`side`) to its right, everything else ahead. Set to everything but
  (`sortBut`), the other way round: that thing goes ahead, and everything else out of its side. With
  nothing set it is a belt, whatever it is set to send. One rule says the way each thing goes
  (`sortedWay`), for the tick, the plumbing and the page alike. Its side is kept as a way put first,
  and everything but as its first way in (`ins`, `ALL_BUT`), in the ways' byte a sorter always had,
  so blueprints, their codes, copies, plans of the whole yard, Undo and the check carry it as they
  were. A yard keeping one set to everything but anywhere (standing, in a blueprint or a plan, or in
  Undo) is kept as version 18 (`SORT_BUT`), which a Leaf of version 17, which would read it as sending
  only its thing, leaves as a newer Leaf's; every other yard is kept byte for byte as before.
- **A crate's size** (`crateHolds`): a crate may be told to hold at most one of the sizes
  (`CRATE_SIZES`: 16, 64, 256 or 1,024), or with none all a crate holds (`Open.crate`), so that a crate
  can be a small buffer on a line. It holds the smaller of its size and what every crate holds
  (`crateHolds`, `kinds/cratesize.ts`). Told a size below what it holds, it keeps the rest and lets it
  out, and takes nothing in until it holds less; read back, it keeps all it held, up to what any crate
  holds. Any yard may set it, for nothing: it is the same crate. The size is kept as its power of two
  in what a crate is set to (`Yard.set`), as a launch pad keeps its rocket, so blueprints, their codes,
  copies, plans of the whole yard, Undo and the check carry it as they were. A player keeping one told
  a size anywhere (standing in the home or an outpost, in a blueprint or a plan, or in Undo) is kept
  as version 24 (`CRATE_SIZE`), which a Leaf of version 23, which would read it as holding all a crate
  holds, leaves as a newer Leaf's; every other player is kept byte for byte as before.
- **A way put first** (`first`, once the yard has unlocked it): a splitter may put one of its open
  ways out first. What it carries goes that way whenever the tile there takes it, and only otherwise
  to its other open ways, in the turn it keeps. Shutting that way puts none first. Who hands to whom
  is the same, so the plumbing stands; the planner and `flow`, which read no splitter, are as they
  were.

## Standing orders

A standing order is sized and paid by the board's tier (`boardTier`: the yard's, or the one before
when its owner sets the board back). Its ticks of work (`ORDER_BUDGET`) are 6,000 at tier 0 and
3,000 more for each tier through tier 4, then 27,000, 40,000, 60,000, 90,000, 125,000 and 160,000 at tiers 5 to 10,
shared out between one or two things as `fresh` draws them: each of a pair takes 0.6 of it, a thing
four machines deep or more 0.4 of its share, and a thing no machine makes 0.3. It pays the worth of
what it asks for times its tier's rate (`ORDER_PAY`): 1 through tier 3, then 6, 12, 20, 32 and 48 at
tiers 4 to 8, 64 at tier 9 (a yard past its first launch) and 78 at tier 10 (past the foundry, the
last); a pair 1.15 times that; give or take a tenth, rounded to 5 Coins. A tier past the tables' end
would read their last (`byTier`), so a tier no table has yet never draws a smaller order, and set back
to the last it would draw just what its own tier draws (`drawsAsOwn`, which the Orders panel says);
every tier a yard reaches has its own. An order keeps the size and pay it was hung with. Only
Leaf, holding the
seed, can draw one. It counts from 50 ticks after it is hung (`starts`): until then the depot gives
it nothing, it cannot be handed over (`claim`), and the check leaves it out. A hand-over the page
sends by itself, with its member's switch on, is marked so (`auto: true`; only true or false reads).
It needs the order clerk (`clerk`, tier 8 research, 200,000 Star folios: `Unlocks.autohand`, asked of
`locked` as `{ autohand: true }`): without it, Leaf and the page refuse it `locked` and nothing
changes, whatever the page has kept; one pressed, not marked, never needs it. Done, it does to the
yard, its till and its log just what one not marked does, and Leaf counts it a chore
(`FACTORY.chore`), done or refused, not the member at the keys. No rule hands an order over by
itself, and nothing tells a press from a page that sends unmarked ones by itself. A fresh order is hung at
the end of the board. What Leaf answers a batch with (`answer`) is the yard's tick, its check, and the
orders hung in the last minute (`ORDER_TOLD`), counting or not, so that a batch that runs past the tick
one counts from still tells the page of it. `FACTORY.answer` puts it on the wire (`Short`): Leaf's
tick now beside it, and each order as it is kept (`keptOrder`), which the page reads back with
`readAnswer` (`orderOf`, the same reader the codec vouches a kept order with).

## The wire, from the page's side

Leaf reads a command off the wire with `readCommand`; the page writes one with its inverse,
`writeAct` (`writeCommand` with the tick), every thing, kind, plot and goal by its name, so that what
the page writes reads back as the same act (`test/page.test.ts`, and every command of random play in
`test/play.test.ts`). What Leaf sends back is read here too: the view (`readView`), a command's notes,
which are the yard's news (`readNotes`: a line cleared among them), and the answer to a batch (`readAnswer`), each tested against
what `FACTORY` really gives; and the orders in an answer are put on the page's copy by `hear`, so that
nothing on the page writes to its yard but the rules. A visitor is given the yard as its owner's
page is (`FACTORY.visit`, blueprints and all, but each called by its place: a name one player wrote
is not for another to read), and Leaf tells a visitor's page each command it keeps as `FACTORY.echo`
writes it: as the owner's page wrote it, with no name for a blueprint (`unnamed`), with the tick it
was done at, the yard's after it. A copy that does each one off the wire (`readCommand`, `play`) at its tick, and runs on to
the tick of Leaf's answer, has Leaf's check there (`test/play.test.ts`, over random play and time
away). The postcard the town is left (`postcard`: what is waiting, the till, the sky's lights, and
`home` for a yard in a home of its own in the country) and what a standing says on a
card (`WORKS_STATS`, in `src/stats.ts`, which reads nothing of the rules) are here as well.

## What is unlocked, for a screen

`unlocks.ts` is the one place an `Unlocks` is read into what a screen shows: `unlocked(u)` gives a
list of things of a few kinds (a kind of piece, a kind at a grade, a recipe, a plot for sale, a tool,
blueprints and their size, a number with what it was before, the board), each with its name and one
plain sentence made from its own numbers and the tables' ("A bench makes hampers from 2 planks and 1
pot.", "A crate holds 128 items, up from 32.", "Carries up to 200 items a minute, up from 150. A tile
costs 3 Coins."). A number that comes with the kind it belongs to, with nothing before it (a tunnel's
first length, the first cart stop), is the kind's to say and is not listed again. `unlockedBy(goal)`
is the same for a goal, so that a screen asks by the goal and never holds an `Unlocks`; the page has
a test that it reads no field of one. `tierName` is what a tier is called ("Tier 2: The stream"), from
`content/tiers.ts`; `TOOL_INFO` what each tool is called and does; `numeral` a grade as it is written.
Nothing in the rules reads any of this: what a yard may do is `openOf` and `locked`.

The research table's `what` lines are written by hand and say nothing these sentences do not.

## What a piece is doing, for a screen

`condition` is the one place a piece's state, and whether it is in trouble, is decided: a number
(`STATES`, and `TROUBLE` added), making nothing, so that a screen can ask it of every piece in view
each frame. `status` takes the state and the trouble from it and adds the sentence, and what the
sentence names (the part to tip out, what is waited for). `test/condition.test.ts` holds each
decision on yards built for it. Neither, nor `aim`, makes anything while the plumbing is worked out:
they read a machine's recipes from it (`Wire.recipes`).

`flow` adds up, for a yard as it stands, what its pieces can make of each thing a minute and what
they need of each to do it: every gatherer, machine and Study power reaches, taken as working each
tick the yard's power lets it (as `machineRate` takes one piece) and never waiting for a part or for
room, so what it gives is a ceiling and not a count. A machine is counted for the recipe it is
working toward (`aim`); one told nothing that holds nothing has none for the moment, and is counted
for the recipe it last began (`lastRecipe`, kept on its row in `holders`, so it goes when the piece is
taken away). A Study needs the folios the research first in line still wants, in the shares it wants
them; a boiler in reach, the deadfall it burns. It runs down the plumbing's lists and makes nothing.

What reaches the depot is not measured by the rules: the depot's books (`y.depot`) are a running
total for each thing, and a screen that wants "in the last minute" keeps a few of those totals and
subtracts (the Works' page does, in `apps/works/src/arrivals.ts`). The rules used to keep a count of
their own for it (`y.pace`), begun again at every change; it is gone from the yard, the tick, the
codec and the check.

`priceOf` with `bare` prices a set of pieces as if on clear ground: a blueprint or a copy before it
is aimed anywhere.

## The planner

`planner.ts` reads only the tables: what a piece of a kind and grade makes a minute (`makes`), what a
machine needs of each part a minute (`needs`), how many of the piece before it each part takes
(`feeders`), the whole tree of machines and gatherers for a thing at a pace (`tree`) and what that
tree takes of each piece (`bill`). Every piece is taken as working every tick. `plan.ts` prints, for
every thing the slice can make, one machine's output a minute and the line that feeds one flat out.
`carried(grade)` is how many things a minute a belt, tunnel, splitter, joiner or sorter of a grade
carries when it is kept full: a thing crosses a tile in a whole number of ticks, so 150 at the first
grade, 200 at the second, 300 at the third and 600 at the fourth, which a test holds a real line of
each to.

## How long the slice takes

`bun pace.ts` plays every node and piece of research listed at the top of `pace.ts` (today tiers 0
to 3, from a new yard to tier 3's commission and every piece of research), by the rules: every change
is a command off the wire given with `play` at the yard's tick, and the yard runs on, tick by tick,
meanwhile. It prints a row for each goal in the order done, a row for each tier with nodes beside
the time the design means it to take (`TARGETS` in `pace/table.ts`; "none yet" for a tier with
none), and a line for the slice; `--json` gives the same as data, `--seed N` plays another land's
orders, `--folios N` builds the Studies for N folios a minute (24, two Studies, unless said).
`--seeds 1-12` plays each of those seeds and prints, for each tier, the least, the middle and the
most minutes, building and waiting (for Coins and for deliveries together) of the seeds that
finished it, and names any seed that stopped short. The same seed and settings give the same table,
to the tick. A run takes about 9 seconds; twelve seeds, about 2 minutes. To report a new tier, add
its nodes and research to `NODES` and `RESEARCH` and its time to `TARGETS`; whether the player can
then lay it out is another matter, to be seen in the run (tier 4 does not lay out yet: the raid
kits find no room).

Each row's time runs from when the player turned to the goal (for research, from when it began to be
studied) to when it was done, split into building (setting pieces down, laying belts, buying plots,
taking lines up, working lines out, reading), waiting for Coins and waiting for deliveries or folios.
A row also has the pieces standing, the Coins the player has, the power drawn and given, and what was
bought for it (and how many pieces were taken up for it). A tier runs from when it opened to when its
commission was done and the next opened. Research of a tier still being studied then is marked
(`~ after:`), not counted in the tier, and summed on a line of its own: the folios it still wanted,
and the minutes it then took at this pace.

The player is one careful, ordinary player. Everything it decides by is at the top of `pace.ts`:

- **The order of goals**: nodes in `NODES` order, the first not done that may be taken, so that a
  node waiting on research lets the next go first. Research: what the nodes of the tiers open need
  first, each piece after what it needs (`researchOrder`), then `RESEARCH`; each goes in the line as
  soon as it may be studied, the line kept full, and what may now be studied sooner than what stands
  in the line is moved ahead of it (what it had been given stays given).
- **Lines.** For the node in hand it asks the planner for the lines that would bring each thing it
  still wants in the tier's minutes (`MINUTES`; a tier past the last given takes the last), less what
  standing lines already bring the depot (`pace/needs.ts`), and builds those. Every line ends in the
  depot or a Study. Once the splitter is unlocked, a machine's part is split off a standing line of it
  where one has enough to spare; otherwise it gets a line of its own straight in (`pace/builder.ts`,
  which works each line out on a copy of the yard, with the router, before the player builds it).
- **Blocks, where greedy placing runs out.** A line that will not fit greedily is planned as a block:
  its last machine where belts from free deposits of everything it needs (or from a standing line of
  a part it may split) are shortest, measured as a belt goes, round what stands and under it by
  tunnel; each machine against the side of the one it feeds, handing its things straight in, a part
  split off a standing line first; only the gatherers' belts and the way home laid by the router. A
  Study stands against its block's last machine; a block into the depot goes home by one belt, or
  into a cart stop where one may stand.
- **Taking up old lines.** A line the player cannot do without (nothing standing brings its thing)
  that fits nowhere, not even on a plot bought for it, is worked out as a block on a copy with every
  old line taken up: those built for goals now finished, that nothing still in use draws from, whose
  thing the goal in hand does not want, keeping off their ground where it can. Then the old lines in
  its way are taken up one at a time, nearest first, and the block tried again with the rest still
  standing to be split; a belt of a kept line that one of them had set a splitter on is laid again.
  Taking a line up is a Select drawn over its pieces and cleared; their Coins come back. Pylons stay.
  Failing that, the line is laid as its parts first, each a line into the depot with twice what the
  line takes of it, and then the most of the line that fits, split off them; failing that, at half
  the pace and half again, down to one a minute, and the player waits the longer.
- **What it believes standing lines bring** is what it reads off the yard once its new lines have
  filled (`pace/measure.ts`: a copy run on three minutes, then read over five), as a player reads the
  pace on the page; while that is short of the pace the goal wants, it builds again, up to three
  times. The builder's own booking of a split (half of what the line has left) is only its estimate
  for choosing where to split; a split laid above an earlier one takes half of all that passes and
  leaves the earlier one less, and what is read says so.
- **Research**: once the Study is unlocked, for each kind of folio that may be made and that research
  of an open tier wants, Studies and their folio lines for `FOLIOS` a minute of it.
- **Policy**: new pieces at the highest grade unlocked up to `GRADES` (a splitter at its belts'); after a goal's lines, a boiler
  (or a waterwheel, when short by no more than one gives, and the other where one will not fit)
  whenever the yard would draw more than it gives; a plot only when the land has too little of what a
  line gathers or no room for it; any filled order handed over, and an order that would take more
  than `SWAP` minutes swapped when a swap is free; never building for an order. The till is collected
  once a minute, as the page does. It starts with `PURSE` Coins.
- **A person's time** (`HANDS`): seconds for each piece set down, each run of belt and each tile of it
  (taking a line up counts as such a run over its pieces), each plot bought, each line worked out,
  each node or piece of research read, each order handed over and each piece of research moved in
  the line.

What it does not do, so that a real player may be faster or slower: it lays tiers 0 to 2 out
greedily, each line fitted into what is left, which walls the free deposits of the yard's plot into
pockets by tier 3; it never moves a piece, and takes up only whole old lines, only when nothing else
will do; it does not raise standing pieces to a higher grade; it builds for the node in hand only
(not the commission's lines while the research it waits on is studied); it uses no crate, sorter,
Paint or blueprint, and a cart stop only for a block with no way home.

## Smog

From tier 5 a breaker, still, cracker, powerhouse, blast furnace or scrap smelter (tier 9, 2 for each thing) makes smog as it finishes a thing or takes a
piece of fuel (`src/smog.ts`). Each plot keeps its own: a level from 0 to 3,000 and what was made on
it since it was last counted, both kept and checked. Every 100 ticks each plot is counted, up by what
was made and down by what its ground and its standing redwoods clear; at 1,000, 2,000 and 3,000 the
machines on it work at three fourths, half and a fourth of their pace (`content/smog.ts`). None
passes from one plot to the next.

Those are the numbers of a plot of 192 tiles (`SMOG.area`), which every plot of the guild land is. A
plot's smog goes by its area: what its ground clears, the most it holds and the levels of its steps
are those numbers for its share of 192 tiles, rounded down, the most and the steps never under 1
(`groundClears`, `levelOn`, `mostOn`, `stepOf`), so a plot twice the size with twice the machines
fills and empties as fast. Everything that reads a level against a step or the most asks for the
plot's own: the count, the pace, the cards, and on the page the haze and the plot borders (with their
warning mark of 400 scaled the same way). Redwoods clear 20 each on a plot of any size. A level is
held in 32 bits, since a plot of more than 4,194 tiles holds more than 65,535. The one sentence that
names no plot, a smoky kind's stat tip (`smogHint`), speaks of a plot of 192 tiles.

A plot's ground clears 50 at a count, 300 a minute, on a plot of 192 tiles; each redwood standing on it 20 more. Two pieces
of research raise the ground's on every plot at once: Clean ground (tier 6, in Spark and Brass
folios) to 75, and Cleaner ground (tier 7, in Star folios) to 100 (`SMOG_RESEARCH` in
`content/smog.ts`, a number unlocked as the depot's power is: `Unlocks.ground`). The count reads it
from what is open (`Open.ground`, through `clearsAt`), which is worked out from the goals done and
never kept: a yard keeps nothing new and checks as before, and the count after the research is known
clears the more, so a plot smoggier than its ground now allows falls at the new rate from then.
Every card that says what the ground clears says the yard's own number, and the advice on a smoggy
plot names the next of the two once it may be studied (`nextCleaning`). Neither changes anything
until a yard studies it: the pacing model's figures with neither known are main's (`pace/smog.ts`).

A machine on one plot gives that plot all its smog. A machine across more than one splits it
between them by how many of its tiles are on each (`src/smogsplit.ts`): a breaker across a border
gives each side half, a still with 6 of its 9 tiles on one plot gives that plot two thirds. Every
unit goes to one plot, so a finish adds what it makes in all, and no machine keeps anything for it:
the units are dealt by time. Each 100 ticks is cut into one part for each of the machine's tiles,
the parts of each plot in one stretch, and a unit goes to the plot whose part it is made in, the
units of one finish spread through the window as if made evenly. From window to window the parts
turn round, every turn once in each set of windows, in an order mixed from the set's number and the
machine's own tile, as far from the yard plot's corner (`tileFromCorner`), so that it deals the same on
a land of any size. A machine that works steadily so gives each plot its share within a unit in
every window (two for a still on a four-plot corner), whatever its beat and whatever works beside
it, exactly over each set of windows where its beat divides 100, and its share over time where it
does not. It is not dealt by what its plots have made so far, which other machines add to: a row of
machines finishing together would keep one across a border giving one side everything.

Smog is kept by the plot's id on its land.

A machine is slowed by the plot its own tile is on (its middle, or the middle's top left), even one
whose smog is split: it works at one pace, that of the plot its card names.

The cards split what a machine makes a minute the same way (`src/smogwords.ts`), so a plot's card
says it makes what its level is counted up by: each machine across its border counts for its share
and is tagged shared, and the machine's card says which plots its smog goes to and how much. The
split reads only the yard's tick and what stands where, so Leaf's copy and the page's deal it alike
(`test/smogsplit.test.ts`, which also tries every beat).

## Things that do not keep

A charged cell (tier 8) is one of three things, with 3, 2 or 1 bars, so no thing carries an age. On
every tick that divides by 200, in a yard that knows the charger's research, the beat (`beat.ts`)
turns each into the one with a bar less, and one with 1 bar into a plain cell: on every tile that
carries, under every tunnel, and in every holder's row, its counts kept right. It reads nothing but
the yard as kept, so a yard read back beats as the yard it was kept from, and a yard that does not
know the research is never passed over. A launch pad set to a rocket (`ROCKETS`, kept as the thing it
names in `set`, `RocketInfo.sets`: what it counts as, but for the three rockets with a load, which count
as a rocket and are kept by their load's first thing) takes its parts, then charged cells, and
launches at a tick when it holds them all, using its rocket's number of each and the cells with the fewest bars first; the rest stays, and
setting it to another rocket takes nothing out. A launch reaches the depot as its rocket's thing and
adds to the yard's launches of its kinds (`launches.ts`: fifteen numbers, launches ever and spent by
kind and a level of each track, kept by name only above 0, so a yard with none keeps and checks as
before). A yard keeping any is kept as version 12, which a Leaf of version 11 leaves as a newer
Leaf's. A kept pad reads back up to the most it can come to hold, whatever it has been set to
(`PAD_HOLDS`, over every rocket, researched or not): the beat may turn all its charged cells plain at once, past the 1,000 plain cells at
which it stops taking more (`test/heldback.test.ts` holds every holder to what its own room lets in).

## Tier 9, the furnace

A yard past its first launch is at tier 9 (`content/tier9.ts`). Coal lies in the fourth ring's ground
and is gathered as stone is. The air works (two tiles by two, 100,000 Coins, 100 power) makes oxygen
from power alone: a machine of one recipe of no parts, which takes nothing in, so it stands anywhere
power reaches and works short of power as any machine does. Oxygen is worth nothing, but the depot
takes it, so its lesson can be finished; the board never asks for it (`noAsk`). The
blast furnace (three by three, 250,000 Coins, 120 power, 2 smog for each thing) makes steel of 2
ingots, 2 coal and 1 oxygen, with a slag beside each out of its right way, and annealed copper of 2
copper and 1 coal; a bench makes girders of steel and frames and cable of annealed copper and
varnish, and a workshop turbines and the Steel folio. Eight lessons, each a project wanting a little of
one new thing and unlocking the next, teach them in turn; the foundry closes the tier and needs the
second grades of both machines and the depot's heavier main, which its line-hours (`pace.ts --from 9`)
wait on. Finishing it makes a yard tier 10. A yard keeping any of tier 9's things, kinds or goals is
kept at the version it would have been without them, and a Leaf without tier 9 leaves it as a newer
Leaf's (it names what that Leaf does not know), so a deploy of tier 9 cannot be rolled back once a
yard has taken a tier 9 goal.

## Tier 10, the long road

A yard past the foundry is at tier 10 (`content/tier10.ts`), the last: it has no commission. A bench
bolts a girder to a hull section to make a steel hull (40 ticks, as long as a workshop takes over a
hull section, so a rocket of steel hulls is as many line-hours as one of hull sections). The four
rockets a pad could not be set to take steel hulls where the test rocket and the rocket take hull
sections, and a piece of research names each (`Unlocks.rockets`, `Open.rockets`): the rules refuse a
pad set to one before it, by command (`recipe`), stood again, in a blueprint or a copy (the pad's
`locks`), and read back (`onto`). Five projects in a chain teach the tier: girders and hull sections,
which unlock the steel hull; steel hulls; one more launch, which unlocks endless research; a heavy
rocket; and the long road, eight of them.

**Endless research** (`content/tracks.ts`, `tracks.ts`): five tracks, each fed by one kind of launch
(`LAUNCH_KINDS`: `any` counts every rocket's launch but the test rocket's), each raising a number the
yard has: Sidings the cart stops (road), Flywheel the depot's power (wire), Nights the time the yard
runs unwatched (dish), Crates a crate's room (any) and Roots what each plot's ground clears (heavy).
`raiseTrack` names a track and the level the page showed it at (`raisetrack.ts`): it needs the
scholars' log (`Unlocks.tracks`, refused `locked`), and is refused `cannot_raise` at another level, at
the track's top, or short of launches of its kind not yet spent. Level n spends n of them, so n(n + 1)
/ 2 in all. Each level adds 5% of the yard's own number (what its goals give it, rounded down, never
compounded), but Sidings one cart stop. What is open is the goals' with each level on top
(`raisedBy`, which `reopen` asks), never kept: the levels are kept with the launches (`launches.ts`,
already kept and checked since tier 8), read back before anything is read against what is open (a
crate's room first). Nights stops at level 10 (72 hours from 48): every hour of it is an hour of ticks
Leaf runs a yard whose owner is away. Crates stops at level 200, where a crate of the most any goal
gives still counts in 16 bits. The others have no top. A yard keeping a raised track keeps launches,
so it is kept as version 12 (`LAUNCHED`) or later, as before; it has done a tier 10 goal, which a
Leaf without tier 10 does not know, so that Leaf leaves it as a newer Leaf's.

Scrap smelting (`content/smelting.ts`), research after tier 9's for 50,000 Steel folios once the
Steel folio's lesson is done, unlocks the scrap smelter: the breaker's cousin, two tiles by two with
the breaker's ports, 300,000 Coins, 100 power and 2 smog for each thing. It breaks salvage at the
breaker's pace into metal only: of every 20, 10 copper, 6 ingots and 4 slag, and no glass or gears.
Its second and third grades are research on the blast furnace's scale. It adds no thing and no goal
but its research, and changes nothing that was: a yard keeping a smelter is kept at the version it
would have without it, which a Leaf without the smelter leaves as a newer Leaf's (it names a kind
that Leaf does not know), so its deploy cannot be rolled back once a smelter has been built.

## Keeping a yard

`encode` writes a JSON record of the yard's numbers, goals and orders, with its pieces packed into
bytes (`cells`, in base64) and each blueprint the same. The pieces' bytes begin with how many there
are; a piece is a few bytes: the gap since the last piece, its kind and way and whether it carries
something, the thing and its progress, then only the parts that are not as new (its grade among
them, when above 1). A blueprint's piece is its kind, x, y and way, then only the parts it keeps.
A splitter's ways are one byte wherever they are kept (`packWays`): its shut ways a bit each, and 8
times 1 + the way it puts first, so a yard kept before there was a way first reads back with none.
A yard kept by version 6, before splitters, joiners and sorters had grades, kept them with none:
each in the yard reads back at the highest grade the yard may build of its kind, for nothing, so no
line goes slower than it went; each in a blueprint, at the highest grade of the belts and tunnels
kept with it. Kept again, the yard is this version's.

`decode` reads shape-first. It refuses whole a record of the wrong shape or version, and pieces'
bytes cut short, left over, with a part it does not know, more pieces than the land has tiles, or a
count no yard could have; nothing else. A record kept while the rules still counted a pace has a
`pace` field, which is passed over: it reads back as the same yard, with the same check, and is
kept again without it. Inside a good one, what depends on today's tuning is clamped or carried,
never a reason to refuse the yard, and nothing a player has is lost (`vouch`):

- the goals done, in their order, each that today's tables have, whatever opens it today; the node
  in hand, the nodes in line after it (none in a yard kept before there was a line) and the line of
  research only where each could be taken up now;
- what each goal not done was given, given again through `giveGoal`, so that one given all it wants
  is finished as in play (it pays, and Leaf logs it);
- the plots owned that the land has; each order with the tick it counts from, no later than one hung
  now would, and an id past the one before it and below the count of orders ever hung (`serial`),
  however many the board holds today; one that does not count yet holds nothing;
- each piece built again through `build`, at the grade it was kept at, or where the yard may not
  build that one, at the highest it may (the difference paid back into the till); one that cannot
  stand at all is paid back at today's price for its grade, and one of the pieces to hand goes back
  to hand; its colour as kept; what it is set to, holds, makes and has made only as `locked` lets the
  yard (and a way put first only where it lets one, and only an open way), a machine no more than it
  keeps; work only toward what is being made, below what that takes; a Study's work and folio only
  while the research they were for is still first in the line;
- each blueprint as kept, whatever it holds: the rules say whether it may be set down when it is. A
  plan of the whole yard is kept as `{ "whole": ... }` among them, its pieces on their own tiles;
- each blueprint's name kept beside them (`names`, by place, `null` for one called by its place),
  cleaned again, on a blueprint that is there. A yard keeping any is kept as version 19
  (`BLUEPRINT_NAMES`), which a Leaf of version 18 leaves as a newer Leaf's rather than let the names
  go; every other yard, and the yard a visitor is given, is kept byte for byte as before;
- a yard on a land of its own as version 20 (`SITED`, below);
- a player with outposts as version 21 (`OUTPOSTS`): the home's record as any yard's, and beside it
  each outpost's place by its site (`outposts`: its land record's id, power put by, plots, felled
  redwoods, clearing, smog and pieces), each put back on its own land, its pieces built again through
  the rules as a home's are (`keptplace.ts`); Undo's entries of an outpost kept after its site and a
  colon, the history stamped with every yard's land (`stampsOf`), and a plan of an outpost's whole
  yard with its `site`. A Leaf of version 20 leaves it as a newer Leaf's. A state with no outpost is
  kept exactly as before.

`test/saves/` holds yards as each version kept them (7, 6 and the first design's 3), written once;
`test/saves.test.ts` holds each to reading, with what it read when it was kept.

## A yard on a land of its own

A land may be given as a land record (`landrecord.ts`): one canonical text for a land's parts, read
back by Leaf and by a page alike, at once. The same parts always give the same text; Leaf names a
record by the SHA-256 of its text, in hex, keeps it for good, and the rules take that name as given
(`landFromRecord(body, id)`, the land's `id`). Its ground and the plot of each tile are kept as runs
of bytes: a land of 250 by 220 tiles with 63 plots is 20.6 KB (7.1 KB gzipped) and reads in 2 to 3
ms, one of 500 by 450 with 101 is 56.6 KB (19.5 KB) and reads in 8 to 11 ms (`review/sited.ts` makes
such lands until site lands exist). A yard holds tile arrays as large as its land: a new yard is 1.1
MB on 250 by 220 tiles, against 0.32 MB on the guild land; a tick costs the same.

A yard on a land record keeps the record's id where any other yard keeps the size of the land it was
kept on (`land`), as version 20 (`SITED`); a yard on the guild land is kept as before, at the lowest
version that holds what it keeps. A kept yard is asked first which records it names
(`landsNamed`, the game's `needs`), then read with them (`decode(text, lands)`, by id); one that
names a record it is not given does not read. `LAND` is the land of a yard that names none, the land
item tiers are worked out on, and the tests'.

A tile's column and row are 16 bits wherever they are written down: commands on the wire (up to
65,535; a tile list may name any tile of the largest land, `TILES`, and a tile past the yard's own
is refused, "That is off the map"), a blueprint's pieces as the yard holds them (`PIECE_PARTS`
16-bit numbers a piece), and a plan of the whole yard as kept: `{ "whole": ... }` as before where
every piece is within 256 tiles of the land's corner, `{ "whole": ..., "wide": true }`, two bytes
each, where one is not. A blueprint's code is written as before: its pieces are from its box's
corner. A yard keeps its pieces and redwoods as tiles, which were always varints.

`placeOn(yard, land)` sets a yard that stands on the guild land on a land whose stamp is the guild
land out to some ring. Every tile keeps its offset from the yard
plot's corner and every plot its id, so everything comes across: pieces and what they hold, belts and
what rides them, tunnels, power, felled redwoods, plans, plots owned, cleared and being cleared, and
smog by plot; what Undo would undo is let go, as it is on any other land. It refuses whole, saying
which, a land without a plot the yard holds anything of, a tile of a plot it owns that is missing
there or on another plot or other ground, and a piece of a plan with no tile there
(`placeOnRefusal`). `review/placed.ts` holds every yard of a folder to it: run an hour on the guild
land and placed and run the same hour, equal tile for tile through the offset
(`bun review/exact.ts placed <folder | --ours>`, in CI over the repository's own).

`check` is one pass over the yard into 32 bits, for Leaf and the page to compare their copies:
everything `decode` keeps of the rules' state, each number that may pass 32 bits by both its halves.
It leaves out what only Leaf holds and moves (the seed, `serial`, the orders that do not count yet,
its clock's moment, the letter), news, what is worked out again (what is open, power, the plumbing,
a machine's idle note), which row of a side table holds a piece's parts, and a blueprint's name: a
visitor's copy, which has none, is held to the check (the owner's page puts on its copy the name
Leaf's notes say it kept, so it shows the name Leaf keeps). A yard read back gives the same check. `test/codec.test.ts` changes every other part of a yard in turn, and fails on one
added unmixed.

## Budgets

Held by `test/budgets.test.ts`, at about 6,000 pieces on 112 by 84 tiles (the scale study's
generator, `test/gen.ts`, building with commands, every goal of tiers 0 to 3 done; `test/big-yard.ts`)
unless said; the times by `test/time.pins.ts` (`bun run pins`, which CI runs in `times` when the rules
change), not by the unit tests, which count work beside whatever else a machine runs:

- memory, every array a yard reaches but its land: under 560 KB; a yard of nothing but crates, as
  many as the guild's land holds (14,393 on nine plots by nine): under 3 MB;
- kept: packed, three full blueprints included, under 40 KB; as the store keeps it, UTF-8 text,
  under 56 KB;
- allocation: a tick of a yard whose plumbing is worked out, in which no order is filled, allocates
  nothing (no collection in a thousand ticks, and no byte, on the generated yard and on a yard
  delivering to the depot); and nothing the tick calls, in any file, makes an array, object,
  closure, string or iterator, but the plumbing worked out again and a goal finished or an order
  filled (`test/calls.ts`);
- work: a tick reads as many numbers for the same pieces on maps of two sizes (`test/reads.ts`);
- time: the median tick under 2 ms; a name of ten thousand characters cleaned in under half a second.

Measured beside them and printed: the first tick after a change, and a tick that fills an order.

## The tests

One file for each part: whole numbers, counted recipes (and those of tiers 0 and 1, in yards of those
tiers), grades, tiers and tools, research, the new pieces and blueprints, orders, the tables held together (every goal reachable, nothing wanted before it can be made, every
folio cost payable by its tier, ids unique), the planner (and that a yard does what it says), what a
yard as it stands can make and needs (`flow`), the codec and the check, random play (a refusal changes nothing, a yard reads back as itself, every
command and piece takes effect, what the page would write reads back as the command) and time away,
how a piece stands (`condition`), smog and its split across plots, the wire from the page's side, the staged yards, the budgets, the
record of the tick (`test/replays.ts`: every staged yard, every save, the delivering, generated and
junctions yards, random play and the largest yard tended in slices, each run on for hours with the
kept yard digested every tick of its first minute and every minute after, and held to
`replays.json`, which the tick before any change to how fast it runs wrote), a yard kept between
ticks against the same yard read afresh, tick for tick (`test/fresh.test.ts`), and
the pace script's parts (`test/pace.test.ts`: sizing lines, which lines a goal needs beyond what
stands, that a line laid out delivers what it is booked for, that a line that fits nowhere takes up
only the old line in its way, that what the player reads off the yard is what arrives, the order it
studies research and turns to nodes in, that a play repeats to the tick, and what the table makes of
one play and of several). `test/goals.ts` reads from the tables the goals a test needs (the research with nothing
needed first, what a node wants and pays, a commission's needs), so that no test names a count from
the tables and changing one breaks none. `test/yards.ts` builds the
yards they share with commands off the wire, and the yards the play server on a developer's machine
stages for the tours (`staged`: `new`, `small`, `short`, `mid`, `hall`, `study`, `gate`, `large`), which the package exports as
`@sequoia-leaf/factory/test/yards.ts`. A stage is a yard the rules could have made: built by
commands, every goal finished, paid and logged by the rules, by lines of its own or by what the node
in hand wants arriving at the depot through `deliver` (`fillHand`). Research is studied in a Study,
not delivered: `hall` is tier 3 just open, with no Study; `study` adds a line of Timber folios into a
Study and runs it until the first piece of research is known by the Study's own work, with the line
of research filled after it. `gate` runs that yard on until its Study has made known what tier 3's
commission needs, each alone in the line, and the commission is finished: tier 4 has just opened,
with a splitter on the ingots' line to the tools' bench. `large` is the generator's pieces on a
yard with every node of tiers 0 to 2 done, building only what such a yard may, and knows no
research.
