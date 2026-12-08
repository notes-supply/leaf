# The country

The Works becomes one shared country. Every player's yard stands on its own site beside a town, and
everyone walks and drives the same land. This is the design. It says what is decided, why, and in
what order it is built. A builder's brief names the section it builds; anything a brief leaves open,
this file decides.

State of this file: the design before building (2026-12-05). When code and this file disagree after
a part has landed, the code and its README are right and this file is corrected in the same pull
request.

## 1. What a player gets

- **One country.** A land made from one seed: hills, rivers, lakes, woods, roads and about forty
  towns. Guild Town is its capital. Members and guests share it.
- **You are your figure.** You walk out of Guild Town's gate onto the capital's square, walk the
  lanes, call a pony trap and drive. You see everyone who is near you.
- **Your yard is a place.** It stands on a site beside a town. Its outline follows the land. Anyone
  passing sees it and can walk in and watch it run. Only you build on it.
- **Your progress is exact.** The same Works rules run your yard. Pieces, rates, research, tier,
  till, Coins, blueprints and plans come across unchanged (section 9 says how that is proved).
- **You grow by land.** At home you buy plots whose shapes follow the land. Further out you take
  outposts on rich ground and, late, an estate many times the size of a home. Carts carry goods
  between your sites along the shared roads.
- **The Works door still works.** The Works' door in Guild Town takes you straight to your yard.

Nothing a player has depends on other people. Other people make the country alive; they are never
needed to progress.

## 2. Words

Use these words in code, text and briefs. Players see the same words.

| Word           | Meaning                                                                                                 |
| -------------- | ------------------------------------------------------------------------------------------------------- |
| the country    | The shared land.                                                                                        |
| town, capital  | A town of the country. The capital is Guild Town.                                                       |
| site           | A piece of land one player holds. Its outline is cut by the land's plan.                                |
| home           | A player's first site. Everyone has one, free.                                                          |
| outpost        | A site in another town, on rich ground.                                                                 |
| estate         | A very large site in the country round a town.                                                          |
| plot           | A part of a site that is bought as one. Players know this word; a plot is no longer always a rectangle. |
| homestead      | The nine hand-drawn plots at the heart of every home: today's yard plot and first ring.                 |
| the guild land | The hand-drawn land every yard stands on today: 81 plots in four rings round the yard plot, 144 by 108. |
| land record    | The ground of one site as the Works reads it, kept by Leaf and never changed.                           |
| trap           | The pony trap a player drives.                                                                          |
| cart           | What carries goods between one player's sites.                                                          |

"Field" is not used for land: `packages/factory/src/fields.ts` means fields of a message.

## 3. Decisions

Each is settled. The reason is given so a later change can be weighed against it.

1. **The Works' rules stay.** The country is added round `packages/factory`. Measured on the 45
   yards of 2026-12-05, the other route (moving yards onto Outworks' factory core) kept 22 small
   yards and ran the five biggest at 0.19 to 0.69 of their output.
2. **One factory state for each player.** A home and its outposts are one saved state with one
   clock, kept in `play_state` and written with Coins in one transaction, as today. Sites of one
   player never run apart, so goods between them need no agreement between two clocks.
3. **A yard's land is its own.** The ground of a site is written once into a land record when the
   site is taken. The yard names that record. No later change to the seed, the plan or the plot
   tables can move ground under a factory.
4. **The plan is frozen at launch.** Seed, land version and layout version do not change after
   launch day. New country is added as new parts, never by cutting old parts again. A claim also
   keeps its own box, so a claim outlives any plan.
5. **Places are the page's to say.** As everywhere in Leaf, the server does not check where a figure
   stands or walks, and nothing a place could cheat gives a reward. Building is checked by who
   owns the yard, never by where the figure is. If a place ever gains value, the land code is
   already shared with the server and the check goes there.
6. **The world runs inside Leaf.** People in the country are a room of Leaf's Live, with interest by
   distance. Leaf stays one process. No second service, no second sign-in. The room's code keeps to
   its own folder and knows nothing of yards, so it can move to a thread or a process when numbers
   ask for it.
7. **One page.** The Works' page becomes the country's page. A yard is drawn by the code that draws
   it today, set at its place in the country. There is no second renderer and no WebAssembly.
8. **Guild Town keeps its own scene.** It is drawn from the front with a horizon and cannot be laid
   into a land seen from above without drawing it again. Its gate opens onto the capital's square,
   with the door's opening the town already uses. From the square outward the screen never
   changes: square, lane, your gate, your yard.
9. **Outworks' land code is copied unchanged.** `packages/land` is Outworks' land and plan at
   `eff89a0`, with its tests and pins. Leaf adds what the Works needs on top (section 6) and does
   not edit the generator. Outworks' own repository is never changed.
10. **The early game does not change.** Every home has the homestead at its heart, so tiers 0 to 3
    are today's tiers 0 to 3, plot for plot.
11. **Nothing is taken from a yard.** A yard keeps every plot it owns, has cleared or is clearing,
    and round them the guild land out to the last ring it has reached, bought and unbought, at
    today's prices, as far as its site holds it. Past that its land is the country's.
12. **Owners place their own yards.** A yard is placed when its owner takes a home for it. Until
    then it runs on the guild land exactly as now; nobody is moved while away. A home may be moved
    to another site while its yard holds none of its site's own land (every plot it owns, has
    cleared, is clearing or has smog on is a guild plot), once a day, so a choice made in haste is
    mendable while mending it costs nobody anything.

## 4. The parts and what each may know

```
packages/land      the seeded land and its plan (copied from Outworks). Knows nothing of Leaf.
packages/factory   the Works' rules. Knows a land record, never the seed.
packages/country   what joins them: site lands, taking a site, routes for carts, the trap,
                   the country room's messages. Imports land and factory.
apps/api           land records, claims, plan parts, the country room in Live.
apps/works         the page: the country round the yard.
apps/town          Guild Town: a gate that leads out.
```

`packages/land` and `packages/country` are rules packages: they import nothing of the kit, figures
or apps and read no DOM, as `packages/factory` does today.

Reading sets a builder needs:

- Land or plan work: `packages/land` alone. Its generator files are pinned by hashes and are not
  read to change them.
- Factory work: `packages/factory`.
- Site lands and claims: `packages/country`, the README of `packages/land`, `packages/factory/src/land.ts`.
- The room: `apps/api/src/live` (`country.ts`, `hearing.ts`), `packages/core/src/country.ts`,
  `packages/kit/src/country.ts`, and `live.ts` and `realtime.ts` beside them for what every room shares.
- The page: `apps/works`, the READMEs of the kit and `packages/country`.

## 5. The land (`packages/land`)

Copied from Outworks' `packages/region` at `eff89a0`: the files that make land, towns, roads,
lanes, sites, the far maps, walking, way-finding and the trap. That is about 11,000 lines and their
tests. Left behind: everything that knows Outworks' factory (`busy.ts`, `follow.ts`, `board.ts`,
the factory half of `game.ts` and `messages.ts`).

- **Size.** 65,536 tiles each way. A tile is 16 art pixels, the Works' tile. The capital is at the
  middle. Towns lie 4,000 tiles or more apart.
- **Same land everywhere.** The land is a pure function of the seed. The server and every browser
  work out the same tiles. The copied test that bans inexact arithmetic in these files comes too.
  `bun run engines` (in `packages/land`) works out the hash `test/alone.test.ts` pins, and a seed's
  waters and the ground round its capital, in Bun, headless Chromium and headless Firefox, and
  fails where they differ. It is run by hand, not in CI. The plan's pins run in CI in a job of their
  own whenever the land's code changes.
- **The plan.** Towns, roads, lanes, every site's outline, the far maps and the waters are the
  plan's parts: 301 for the country's seed (`packages/country`). They are not baked into the image:
  a whole plan is about 15 processor minutes, and the image is built on the machine that runs
  production. Leaf works them out itself, one at a time on a thread of its own, and keeps them
  beside its database (section 8); the page fetches them from Leaf as files that never change
  (`/plan/<mark>/<seed>/<part>`) and works out nothing Leaf has. The waters are a part, so the page
  needs no worker.
- **Ground.** The land's own grounds stay Outworks' eleven (grass, trees, clay, stone, water,
  shallow water, sand, road, marsh, bare rock, rock face). The Works' deposits are not in the seed:
  section 6 lays them on each site.
- **The seed** is 14 (`COUNTRY_SEED`), chosen from a survey of seeds 1 to 16 (`bun run survey` in
  `packages/land`, which draws each seed's far map). It asked for the capital beside a river, and in
  the capital at least 150 home sites that hold the guild land out to its third ring (112 by 84
  tiles) and 30 that hold all of it (144 by 108), each with the stamp 4 tiles clear of the outline
  (section 6). No seed has 30 for 144 by 108: 0 to 6, and 25 at most with no clearance at all, since
  a home site is 12,000 to 28,000 tiles and 152 by 116 is 17,632. For 112 by 84 the seeds have 127
  to 160. Of the three with a river beside the capital (14, 15 and 2), seed 14 has the river nearest
  (89 tiles from the square), the most sites for the second ring (396 of 425) and 143 for the third;
  1 holds the fourth, and 30 across all its 41 towns, so a yard that has reached the fourth ring
  keeps what it has reached and as much of the rest as its site holds (section 6). The sea is
  18,000 to 21,500 tiles from the capital on every seed, so a coast within a trap's ride is not a
  test.
- **Limits.** Files copied over 500 lines are split along their own seams; the pins prove nothing
  moved. A copied function over Leaf's limits is listed in a lint override for this package, not
  rewritten.

Sites in the plan:

| Kind in the plan                        | Size in tiles     | Used as  |
| --------------------------------------- | ----------------- | -------- |
| home, in the capital and each open town | 12,000 to 28,000  | homes    |
| home, in every other town               | 12,000 to 28,000  | outposts |
| second                                  | 70,000 to 190,000 | estates  |
| frontier                                | 550,000 and up    | not used |

Which towns are open for homes is a table (`OPEN_TOWNS`). At launch only the capital is open, so
neighbours are near. The next town opens when three in four of the open home sites are taken.

## 6. A site's land (`packages/country`)

`siteLand(region, site, rule)` makes the parts of a site's land record (the factory's `LandParts`,
which `landOf` makes a land of). It is a pure function, and the rule carries a version that salts
every choice it makes by chance, so a new version is a new land. It runs once, when the site is
taken, on a worker thread; what it returns is kept and never made again. `holds(region, site,
reached)` says whether a site holds a yard that has reached those plots. Built: `packages/country`,
whose README says it step by step; the rule is `homeRule(reached)`, version 2 (coal since tier 9).

A site nobody holds has a land too, its natural land: the land its rule makes with no yard
(`homeRule()`, the homestead stamp at its smallest, for a home; the outpost rule for an outpost).
That is exactly the land a new yard would stand on there. Leaf makes it in the background as it
opens a town and keeps it beside the claimed ones, and lists each site's land by town (`GET
/v1/game/country/towns/<town>/lands`: its record's id, null until made); a page never makes one. On
the near view a free site is drawn and walked from it (11): the plot a new yard would own a small
clearing with no depot, gate or lamps, which tells a passer-by that a home could stand there, and
the rest wild (the owner's call, 12-06, on the map's builder's contract).

A land record holds everything the Works' rules read and nothing else: width and height (the
site's box), deposits, water, fords, redwood trunks, the depot or outpost house, the plots, and for
each plot its name, why line, base price, ring, the step that opens it, what clearing it asks, and
its tiles. Tiles of the box outside the site's outline are on no plot.

How a home's land is made:

1. **The box** is the site's box in the plan. Ground comes from the seed. Water in the box outside
   the outline stays water, shallows forded, so a waterwheel may stand on a bank. The plan's
   outline holds no water, shallows, rock face or road, so no plot holds them. The seed's grounds
   become the Works' so: grass, marsh and bare rock are clear ground; trees are woods; clay, stone
   and sand lie as they are.
2. **The stamp** is the guild land out to a ring, laid inside the outline. For a new yard, and for
   a yard that owns nothing past the first ring, it is the homestead (48 by 36 tiles), which every
   home site holds. A yard that has reached further (a plot owned, cleared or being cleared there)
   has the guild land out to that ring: 80 by 60 tiles with the second, 112 by 84 with the third,
   144 by 108 with the fourth. The plots the yard has reached must lie whole inside the outline, 4
   tiles clear of it. An unbought plot of the stamp that does not is left out, and its tiles are
   the country's. Of the places where that holds, the stamp is laid where the most of its plots
   stay, and of those where the depot is nearest the site's gate. It is never turned. A yard is
   offered every free home site where it holds; a yard that fewer than twenty home sites of the
   open towns hold is offered the capital's second-kind sites as well, and its home is then one of
   those: only those whose land passes every check a home's land is held to (`test/checks.ts`) for
   a yard reaching each ring it holds, 168 of the 439 (`SOUND_SECONDS`, made with the plan and held
   by `seconds.pins.ts`). (On the seed, of the capital's 425 home sites 396 hold 80 by 60 whole and 143 hold 112 by
   84; 1 holds 144 by 108. A yard that has reached one plot of the fourth ring on one side is held by
   408 to 424.) The stamp's ground replaces the seed's; being 4 tiles clear, it never lies on the
   seed's water or a road. The stamp's plots keep their names, prices, clearings and the steps that
   open them, and come first on the land, in the guild land's order. Where the guild land's stream
   leaves the stamp, it runs on two tiles wide with fords, and ends in a pool short of the outline,
   so it rises and ends inside the site.
3. **Natural plots.** The outline's remaining tiles are divided into plots of about 400 tiles,
   none under 120, at most 250 plots on a land. Where plots of that size would be more than 250 (58
   of the capital's 439 second-kind sites, the largest outlines), they are grown larger, their size
   following the outline's tiles, until the land holds at most 200 (`REGROWN_MOST`, well inside the
   rule's 250 and the 254 a land record can number); every other land is made as before, byte for
   byte (`grownWithin`, pinned over every site: `seconds.pins.ts` with `site.pins.ts` and
   `outpost.pins.ts`). A land Leaf cannot make all the same is never a fault: the take is refused in
   words (`land_not_made`, "This site's land could not be made. Choose another site."), Leaf logs
   `country_land_not_made`, and the site is offered no more until a Leaf that makes it begins. Each grows outward from its own start tile over
   neighbouring tiles; crossing a change of ground (wood, water, a band of the land's height) costs
   more, so borders run along wood edges, the stream and brows. The starts lie on a grid about a
   plot's side apart, shaken by the site's own chance, and a step to any of the eight tiles round
   costs alike, so on even ground plots meet along straight lines across and down, as fields do:
   most of a home is open grass, which gives a border nothing else to follow, and square borders
   suit a factory's belts. A plot with nowhere 7 tiles across (a strip between the stamp and the
   outline) joins its neighbour. Every plot is in one piece.
4. **Rings and prices.** A natural plot's ring is one more than the stamp's last ring, plus its
   distance in plots from the stamp. The natural plots of a ring, nearest the depot first, take the
   base prices and clearings of the guild land's plots of that ring in order of price, repeating
   the dearest when the ring has more. Rings past the fourth take the fourth's dearest. Those are a
   guild plot's, for 192 tiles, and **everything about a plot goes by its area**: a natural plot's
   base price, and each good its clearing asks for, are as many times the guild plot's as its tiles
   are 192, to two figures (73,000 Coins; 1,300 lanterns) and never under the guild plot's own. A
   plot whose clearing would ask for goods made of the salvage or star crystal lying in it takes the
   ring's clearing nearest in price that does not. All natural plots rise in price as the guild land's
   outer plots do, and the rise counts area too (section 7.2): every 192 tiles of rising land a yard
   owns, rounded down, make the rest 8% dearer. So land in the country costs what the guild land costs
   for its size. A whole home is dear to buy out: a home of 24,000 tiles counts as some 125 guild plots
   toward the rise, and its last plots cost thousands of times their base.
5. **Deposits: districts.** The stamp brings its own. On natural plots the seed's clay, stone and
   sand stay, woods have deadfall in drifts over part of their floor, and redwoods stand in woods, one
   for each 125 tiles of wood. Then each natural plot is given a role: one main thing, at most one
   lesser thing beside it, or nothing to dig at all, when it is sold for its room, its bank or its
   wood (deadfall may lie in any plot's wood, and as a drift on open ground where a home has too
   little wood). Things go by the home's own shape and height: ore and stone on its high side, clay,
   sand and tar on its low and wet side and by the water, resin in its woods; a thing's plots lie
   together; a noise of the site's own tips each choice, so no two homes are alike; and the rare
   things lie in one or two places far out. A plot's main thing lies in one to three large beds, on
   at most 40% of it. What a home holds of each thing is what its rings are owed (the guild land's
   ring of that number, rings past the fourth as much for their size as the fourth), shared by zone,
   not by ring: the plots of step 5 (rings 2 and 3) hold the guild land's second and third rings'
   things but star crystal, which no yard needs before the fourth ring opens, and the third ring's
   salvage (the second ring's is enough to start tier 5 on, as The Old Workings is); the plots of step
   6 hold the rest. **Nothing a tier needs comes later, or dearer, in a home than on the guild
   land**: for each thing, worked out from the guild land's own plots, a home's first place of it
   lies no further out than the guild land's first ring that holds it, in a plot opened no later,
   holding at least what the guild land's cheapest plot with it holds, and it is laid first, on the
   plot whose price will be the least. So every home has a plot of salvage with a seep of tar in its
   second ring, as The Old Workings is (36,000 to 95,000 Coins for its tiles against 35,000), and a
   first bed of star crystal by its third, mostly in its second, since a third-ring plot costs more
   for its size than Skyfall Edge (45,000 to 99,000 against 220,000). On the 596 home sites of the
   capital and towns 24 and 39, every home holds its
   share of each thing, and its step 5 the salvage and tar a yard needs before step 6; in the median
   home a third of its natural plots have nothing to dig (the capital's least 4%; a hill town's
   median 14%, where the seed's own stone lies everywhere); salvage and star crystal lie in one place,
   two at most, and the rest in two at most in the median home, on their side of it. The guild land's
   fourth ring holds tier 9's coal on 120 tiles of its open ground (`k`, `packages/factory/src/content/plots.ts`):
   a stamp copies the guild land's arrays, not its letters, so a land record made before tier 9 holds clear
   ground there and one made since holds coal. Coal is a tenth thing the rule lays (`DEPOSITS`, rule
   version 2), with ore and stone, on open ground: its first place, worked out from the guild land's
   own plots as every thing's is, lies no further out than the fourth ring and is opened no later, on
   the plot that will cost least, so in every home of the capital it is a bed of 24 tiles in the second
   ring at 49,000 to 140,000 Coins (median 88,000) against the guild land's cheapest, The Barrows at
   300,000; and the fourth ring and beyond are owed the guild land's share by ring (a home holds 120 to
   460 tiles of coal, median 267).
6. **The step that opens a plot** is a number: 0 the yard plot, 1 Long Meadow, 2 Clay Bank, Stream
   Bend and Old Quarry, 3 Resin Grove, 4 Windfall Hollow, Far Seam and Millpond, 5 the second and
   third rings (tier 4's commission), 6 the fourth ring and everything beyond (tier 6's). Goals
   open a step, not named plots.
7. **Names.** A natural plot is named for what it is for and what it is like ("The Seeps", "Iron
   Knoll", "Long Meadow"), never numbered, no two on a land alike and none a guild plot's name; its
   why line says the one reason to buy it, as the guild land's do ("A rich seam of ore up on the high
   ground, and a little stone."; "A long bank on the stream, for waterwheels.").

Outposts and estates use the same function with other rules (section 10). A rule carries what
differs: its stamp, a plot's size, and how many times the guild land's rings' deposits each thing is
given. Built: the home rule and the outpost rule (`outpostRule`, section 10): no stamp, natural plots
over the whole outline, the one nearest the gate the house's (the land's first plot, which comes
with the claim; the house on its nine tiles nearest the gate), laid first as any plot is (its ground's
own clay, stone and sand, redwoods and drifts, never on the house or the ring of its own tiles round
it) with a bed two tiles by two of each of its town's two things wholly within the house's power
(`SiteRule.house`, rule version 3: before it the house's plot held nothing, and every plot round it
had to be cleared first), the rest priced, cleared at half a home's clearing for the same size
(`SiteRule.clearing`) and owed from the guild land's second ring, its town's two things four times a
home's share and nothing else laid, each thing by its ring (`farOff` false: an outpost rich in star crystal has it near its house),
and each of its two things given a first place as a home's are, of four times the guild land's first
bed, on the plot that will cost least (so an open-country outpost has 96 tiles of coal in its second
ring, which the guild land holds only from its fourth).
An estate's want of any stamp is added when it is built.

**Second-kind lands, after opening.** The other 271 second-kind sites are not offered: on their big,
irregular outlines (narrow necks, water cutting them in parts) the home rule leaves plots no chain
from the yard plot reaches, or none beside them, or a ring short of a thing. They need a making of
their own for such outlines before they can be offered; that is work for after opening.

The rule's taste is judged from pictures: `bun run sites` in `packages/country` draws a sheet of
twenty sites of the capital with their plots, three of them again for yards that have reached
further, and twelve neighbours in their places; the sheet is looked at before the rule's version is
fixed.

## 7. The Works' rules (`packages/factory`)

What changes, in the order it is built. Every step leaves every existing yard exact (section 9).

**7.1 A plot is a set of tiles.** `Land.plot` already says each tile's plot. `Plotted` keeps its
box for the camera and labels, and gains its tile count, the step that opens it and its clearing.
A land says which plots share an edge; `touching` reads that. A plot's number is its place on its
own land and its name is kept as today. `PLOT_IDS`, `CLEARING` by number and `Open.plots` by
number go; `Unlocks.plots` becomes `Unlocks.land`, the highest step opened. The guild land is made
by the same code path as any land record, from the rings' letter rows. As built: a command names
its plot by its id and is refused when the yard's land has no such plot (a command is read before
any land is known). The check mixes a plot in by its number, its place: the check is compared
only between a page and Leaf running the same rules, so nothing needs it equal across versions,
and every yard's check changed once when plots were numbered by place.

**7.2 Smog by area.** A plot's smog goes by its area in every way: what its ground clears
(`ground × tiles / 192`), the most it holds and the levels of its steps are the rules' numbers for its
share of 192 tiles, rounded down, the most and the steps never under 1. So a plot of 400 tiles with
twice the machines fills and empties as fast as a guild plot at the same density, not twice as fast.
Everything that reads a level against a step or the most asks for the plot's own, on the page too.
Redwoods clear 20 each on a plot of any size. On a plot of 192 tiles every number is today's, so no
yard on the guild land changes; the staged yards on bare one-plot test lands (`townlight`,
`roadbed`) do, and their goldens were written again.

**7.2b The rise by area.** Where the rise counts the rising plots a yard owns, it counts their
tiles in 192, rounded down (`risingOwned`, `RISE.tiles`). On the guild land every plot has 192 tiles,
so nothing changes there (`review/against.ts origin/main` over the 45 production yards and the 56 of
the repository: 0 differences). A plot's card says "Each plot you buy raises the price of the rest by
8%." on a land whose rising plots all have 192 tiles, and "Each 192 tiles of land you buy raise the
price of the rest by 8%." on any other (`riseLine`). Built with C1's second pass.

**7.3 The board reads the yard's own land.** Dropped from the plan: the board goes on asking for
what can be made from what lies in the plots a yard owns on its own land (`makeable`), as it always
has. A home's plots past its stamp are the country's, with ids no frozen table knows, and a board
blind to their salvage or crystal would never ask for anything made of them; a yard placed on its
stamp owns the same plots with the same ground, so its orders are the same without a table. The tier
of a thing stays content worked out from the guild land (`LAND`), the one thing `orders.ts` reads it
for.

**7.4 The land is given, not shared.** `create` and `decode` take the yard's land. `LAND` remains
only as the land of unplaced yards, of item tiers, and of tests. As built: a land of its own is a
land record (`landrecord.ts`: one canonical text, named by its SHA-256); a kept yard is asked which
records it names (`landsNamed`, the game interface's `needs`), then read with them by id
(`decode(text, lands)`, Leaf's `record` reading each text once), and one that names a record it is
not given does not read. The unlock cards ask for the yard's land too. Leaf keeps the records in
`works_lands` and gives a state the ones it names; a page fetches each from `GET /land/<id>` before
it reads a yard naming it (section 8).

**7.5 Wide coordinates.** A site's box may pass 255 tiles a side. Tile coordinates are 16 bits on
the wire, in a blueprint as the yard holds it, and in a kept plan of the whole yard where one of its
pieces is past the 256th column or row (`"wide": true`); everywhere else, a kept yard and a
blueprint's code among them, the old form is written and read. A yard's pieces and felled redwoods
were always kept as tiles.

**7.6 Saved version 20, `SITED`.** (19 was taken by blueprints' names, #398.) A placed yard keeps the
id of its land record where it kept the land's size. An unplaced yard is still written at its old
version, so nothing in production changes until an owner places a yard. The steps of the pins' rule
apply: constant, `versionFor`, `READS`, `later.ts`, the check (which mixes the record's id), a writer
case (its land kept beside the rows, `review/golden/lands/`), the goldens.

**7.7 Placing a yard.** `placeOn(yard, land)` (`place` names a piece's placing in the rules) sets an
unplaced yard on a land record whose stamp is the guild land out to a ring (section 6): every tile
kept goes to the same offset from the yard plot's corner, every plot by its id. It refuses, saying
which, a land without a plot the yard owns, has cleared, is clearing or has smog on; a tile of an
owned plot with no tile there, or on another plot or other ground; a piece of a plan with no tile
there. What Undo would undo is let go, as on any change of land.

**7.8 Outposts** (section 10): the state gains a list of outpost yards, and commands a site number.
As built (the state of several yards; taking an outpost comes next): a player's state is the home
and `outposts`, each a whole yard on its own land record by its site. What is the player's (the
clock, Coins and the till, goals and research and what they open, the board, the depot's stock, the
pieces to hand, blueprints, launches, news and Undo's history) is the home's alone; an outpost reads
and writes those through the home, so it can hold none of its own. The rest is each yard's own: its
land, pieces, power (each yard its own grid), plots, clearing and smog. The depot's stock is the
home's alone: an outpost has no depot, and its house (next) will take and sell nothing. The yards
tick on the home's clock, the home and then each outpost in the order taken; a slice of catching up
is whole ticks of all of them. A command names its yard by `site`; Undo's entries and a plan of an
outpost's whole yard name theirs. A state with an outpost is kept at version 21 (`OUTPOSTS`), each
outpost's place beside the home's record; one without is kept exactly as before. The exact check
reads a state of several yards on the land records beside it and records each outpost's place.

How Leaf finds a land: a state names the records it needs; the play service reads them from
`works_lands` (kept in memory once read, since a record never changes) and hands them to `decode`.
Catch-up workers are given them with the job. A page gets them with the yard it asks for.

## 8. Leaf's server (`apps/api`)

**Tables.**

```
works_lands   id TEXT PRIMARY KEY      sha-256 of the body, hex
              body TEXT NOT NULL       the land record
              made_at INTEGER NOT NULL

world_claims  site INTEGER PRIMARY KEY the site's id in the plan
              player_id TEXT NOT NULL
              kind TEXT NOT NULL       home | outpost | estate
              x, y, w, h INTEGER       the site's box, in tiles
              land_id TEXT NOT NULL
              taken_at INTEGER NOT NULL
              UNIQUE (player_id) WHERE kind = 'home'
```

**Land records** (built). `works_lands` is migration 54. The play service asks a stored state which
records it names (`Played.needs`), reads them (`LandRecords`) and gives them to the game with the
text; a catch-up worker is given them with the job. A record never changes, so one read is held in
memory: the 64 asked for last, as text (20 KB for 250 by 220 tiles) and as each game read it (0.7 MB
for 250 by 220, 2.5 MB for 500 by 450; a site's, smaller); a yard held holds its land besides. A
state naming a record Leaf does not have does not read, and Leaf logs which record, leaves it as it
is and keeps it due. `GET /land/<id>`, with no sign-in, answers the record's text (JSON, cached for
good, `immutable`, a year) or `404`. The route is there while the country is shut; the table is
empty then, so every id is `404`.

**Taking a site.** Taking a home is a call of its own; taking an outpost is a Works command that
costs Coins. Either way the play service does it in the yard's one transaction: the claim row, the
land record, the state and any Coins. The primary key refuses a site somebody took first. A site
may be taken if its kind fits, its town is open for that kind, and for a yard that keeps the guild
land, it holds it.

As built (a home; outposts later): `world_claims` is migration 55 and keeps each claim's town and
gate as well, for the claims of a town and the claim's mark. The site's land is made on the sites'
thread (`apps/api/src/country/site-work.ts`) for the plots the yard holds anything of (owns, has
cleared, is clearing, or has smog on: `reachedPlots`); the record is kept before the claim, which
names it, and a claim the table refuses undoes the transaction. The routes are in the README ("The
country's homes"). A second-kind site's land is the home rule's on the larger outline: on the
capital's smallest and largest (352 by 432 and 528 by 608 tiles) it makes 114 to 197 plots, records
of 32 to 63 KB, in 0.7 to 1.6 seconds.

**Moving a home** (built). The call that takes a home moves one, for a player who has one, while
every plot their yard holds is a guild plot (by id: it holds none of its site's own land) and a day
has passed since they last moved (`moved_at`, migration 56; the first take is no move). The yard
goes to the new site as it went to the first: the land made for what it has reached, the record
kept, the yard set on it by the same offsets from the yard plot's corner (`placeOn` takes a yard
that stands on a land of its own while it holds only guild plots), and in the one transaction the
old claim let go and the new kept; after it the room's marks follow, the old site's gone. The old
land record stays, as records do. A move is refused, keeping nothing, with what a first take is
refused with, and `bought_land` (naming a plot of the site's own) or `moved_lately` (saying from
when). The placed check proves it: a yard placed and then moved equals the same yard placed straight
on the second site, every field and tile, after an hour (`movedDifferences`).

**A page from before a take** (built). A page names tiles of the land it drew, so one left open
from before a home was taken or moved (on a member's other device, say) would name other ground. Every
batch names what its page plays on (`on`: the land and the `rev` the take or move kept the yard at,
`play_state.placed`), and Leaf does none of a batch that names another, refusing it whole (`moved`)
before any command; the page says the yard has moved, sends none of what it held again, and reads
the yard where it stands, loading again on the other land. A page from before batches named it is
answered as a read once the yard stands on a site. `apps/api/test/country-stale-page.test.ts`, and
the rehearsal's last step on production's yards (section 9).

**Where a yard stands.** A page holding a yard on a land record asks whose site that land is on,
with no session (`GET /v1/game/country/lands/<id>`): the site, its kind, town, box and gate in the
country's tiles, and its owner's name, as the site's mark tells anybody near; `404` for a land on
no claim (one left by a move among them). Kept by a browser for 5 seconds, since a home can move.

**Every site's land** (built, `apps/api/src/country/natural.ts`). A site's land is the land there,
whether anybody holds it or not, so a page draws every site from its own land and never makes one.
`GET /v1/game/country/towns/<town>/lands`, with no sign-in, answers each site of the town (its home
sites where it is open for homes, its sites as outposts where it is open for those) with the id of its
land record and whether it is taken (`{ town, sites: [{ site, land, taken }] }`, cached by anybody for
a minute): a taken site's land is its claim's; a free site's is its natural land, its rule's with
nothing reached (`siteLand(region, site, homeRule())`, or its town's outpost rule), whose record is at
`GET /land/<id>` like any other. While the town's sites are worked out it answers `202` coming, with
when to ask again; a free site whose natural land is not made yet has `land: null`. A town's natural
lands are made on the sites' thread in the background from its first asking (about 0.13 s a site: 56 s
for the capital's 425, about 6.6 MB of records), kept in `works_lands` with which is whose in
`country_natural_lands` (migration 57) under the land, plan and rules they were made by, so a start of
Leaf makes only those not made yet, and none again while that stands. Nothing is made while the
country is shut, and the route answers `404` then.

**Made ahead from the start** (built, `apps/api/src/country/warm.ts`). What a member's first minutes
ask is made from Leaf's start while the country is open, on a fiber of its own (never in the way of
the start or the health check), the most wanted first: the capital's home sites, every one's natural
land and its map far out; then every drive's ends (`SiteWork.ends`: each site's way to its town's
square and the roads between towns, so a drive is said at once, `driveOf`); then each town that takes
outposts the same way, the nearest first. On a quiet day the capital is made in about a minute and
the rest in about a quarter of an hour; a restart makes only what the database does not keep (the
natural lands are kept), so it costs a member asking in its first seconds one "coming". A take on a
site whose natural land is made is given that land, read not made (`naturalTaking`: a home for a yard
within the first ring, every outpost; the same record). `apps/api/test/cold-country.ts` measures a
start as production has it, members at once, and what Leaf's other answers wait meanwhile.

**Stills** (built, `apps/api/src/country/stills.ts`). A page draws the yards near the one that runs
frozen, each fetched again each minute (11). Leaf gives a site's still with no session (`GET
/v1/game/country/stills/<site>`): the yard on it as Leaf last kept it, in the form a visit is
given a yard but at the moment it was kept (`Game.still`). Nothing is caught up, run or written.
Which yard stands on a site, a player's home or one of their outposts, is the claim's to say
(`standing.ts`, the one answer the stills, the watch and where a yard stands all take): the still
is the player's whole state, with `kind` (`home`, or `outpost`: the yard to draw is
`yardAt(state, site)`), that yard's land record and the state's rev. Asked by the site, not the
land record, because the page knows the sites in view (the plan's, and the claims' marks) and
draws a still on its site's box; a site whose home moved away has none (`404`, `no_such_claim`),
and a claim whose yard is not in its owner's state is `404` `no_such_yard`, "The yard on that site
cannot be found". It is sent with a tag as its `ETag`: that yard in its owner's hand (`yardHandOf`
in the rules, the one answer to whether a page's running copy of it is still the yard, which the
page's `keepsRunning` asks too: its pieces as set, its plots, where its owner was last there, the
research that sets its rates; never what ticks change), and a hash of whose yard it is on which land
(two yards holding the same plots are placed on one land record, so the hand alone could match a
yard another player now has there). So the tag moves when the page must take the yard anew: a
command at that yard, and a command at any of the player's yards at a later tick (where they were
last there moved, so every yard of theirs stands still later), an owner back at a yard stood at its
away limit among them; ticks alone never move it. A tag Leaf does not know (one from before a
deploy) is a miss for its site, never an error. A page asking with the tag it holds is told `304`;
a browser keeps it 10 seconds,
and so does Leaf (the last still of each site, the 256 asked for last), looking at the state's rev
again only after that and making the still again only when it moved on. A yard being played is
made a still of at most once in 10 seconds, however many look at it. Several sites come in one call
(`GET /v1/game/country/stills?sites=..&held=..`, at most 16): a still, the same, or none, each.

Measured with a script beside the load tool (`apps/api/data/c4/costs.ts`, not kept), on the 45
production yards each given a home, on a machine of 32 threads under a load of about 18:

- The largest production yard's still is 74,283 bytes, 33,409 gzipped; the median 1,982 and 949.
- Making a still takes 1.6 ms (median), 24 ms for the largest; a yard decoded and encoded, as a
  visit does it without the catch-up.
- 100 players each looking at 8 stills once a minute while the 5 largest yards are played, each
  written before every ask (the dearest case): 800 calls one site each cost the serving thread
  519 ms a minute (0.9%) and sent 4.4 MiB of bodies (Leaf sends them as they are; 2.0 MiB
  gzipped); 100 calls of 8 sites, 532 ms and 4.7 MiB (2.2 MiB). With those yards written once in
  the minute, 185 ms and 113 ms. A page's first minute, holding nothing, sends all 800 stills:
  7.8 MiB (3.3 to 3.5 MiB gzipped), from stills kept.
- The serving thread's longest stall through those minutes was 29 ms, one still of the largest yard
  made again.

One call of 8 sites costs about what 8 calls of one cost, so both stay: the batch for a page
opening in the country, one site for a page that wants a single yard again.

**A watch** (built, `apps/api/src/live/watch.ts`). A page in the country follows one neighbour's
yard as it is played (11) without leaving the country's room: it asks Live to watch that yard's
room (`{ t: "watch", room }`), and is told what that room is told without being in it, counted in
it or seen by it. A player's visit room (`visit:works:<uuid>`) is told every batch (`did`) and every
change of the country's (`changed`) of all their yards; one yard's room (`yard:works:<uuid>:home`,
or `:<site>` for an outpost: `yardRoom`) is told the commands of each batch that name that yard
alone, so a page following one outpost hears nothing done at the home. A change of the country's
(an outpost taken, a cart bought) is told in the visit room, and the marks say what it changed. One watch at a time; changing it is one message, `null`
ends it, and leaving the country ends it. Leaf answers each with `watching`. The wire only gains: no
room says or hears anything new, and a page that never watches is sent nothing new. The kit's
`joinCountry` gains `watch(room)` and asks for the watch again after every welcome. What a watch
lacks against being in the visit's room is its people: the owner's figure moving in the yard is
told in the visit's room alone (`ownerMovesOnly`), so a watcher sees the owner only through the
country's own frames, while the owner is in the country and in hearing.

**Outposts** (built, `apps/api/src/country/outpost-keeping.ts`). A town's home sites as outposts,
with what the next costs and why one may not be taken yet (`GET /v1/game/country/towns/<town>/outposts`);
taking one (`POST /v1/game/country/outposts` with the site and the price the page showed: a price
shown is a price asked, and one that has moved since is refused, `price_moved`, "The price is now
150,000 Coins"), the Works' rules' take (its tier, its price, its house) in the yard's one transaction with the land record (made on the sites' thread under the
outpost rule of its town's kind), the claim (kind `outpost`, its mark saying so) and the Coins,
weighed against the balance the transaction reads and keyed as a command's are, so a take asked
again for the player's own outpost is answered as taken and moves nothing; and giving one up
(`DELETE /v1/game/country/outposts/<site>`), the claim let go with the outpost, its record kept.
The stills, the watch and where a yard stands answer for an outpost as for a home, each through the
one answer of which yard stands on a site (`standing.ts`). A page learns
which towns take outposts from `outpostTown` in `packages/country`, as Leaf does.

**Merging players.** When two players become one, the state that stays keeps its claims and the
other's claims are let go. (Built: the claims go with the Works yard that stays, and the room's marks follow within
the minute.)

**The country room.** One room of Live, `country`, with no copies (built: the README's Live
section, "The country", says it exactly).

- Places are in sixteenths of an art pixel, whole numbers, from the country's corner.
- A player is in no cell, hearing nobody and heard by nobody, until their first move says where
  they are; the page's move goes again at once after every welcome, so the join and the start are
  one round trip apart. A welcome's roster is the player's hearing, not the room.
- The room is cut into cells of 128 tiles. A player hears the people in their own cell and the
  eight round it. Each tick, the movers that changed in a cell go to everybody who hears it: the
  people of a cell whose hearing is not a crowd hear the same, and share one frame made once.
- A player is told who somebody is when that person comes into hearing (then where, in a frame of
  motion), and that they went when they leave it. Nobody is sent the whole room.
- A player hears at most the 64 nearest people at the full rate, chosen again each second and at
  once in a new cell; others in hearing whose motion changed are told once a second. Whoever
  changed is told once more at their turn to all who hear them, crowd or not. Crowds stay
  readable and no player's line grows with the square of a crowd.
- A person moves on foot or in a trap. The mode travels with the move. A move faster than the pace
  of the faster of its mode and the one before is shown as a jump, as in the town, so getting down
  from a trap is not one.
- Marks are things with a fixed place that Leaf puts in the room and hearers are told of. The
  claims of sites in hearing will come as marks: site, owner, name, land record, which plots are
  owned.
- Sign-in, the Origin check, the recheck of a session and the allowances are Live's own.
- `country` joins the places a player can be, so "who is about" and the Discord card show it.

**Budget.** Measured with the load tool, extended (`apps/api/test/load/country.ts`): 2,000 people
spread over 4,000 by 4,000 tiles cost no more than 60% of one core and 8 KB a second sent to each;
400 on one square of 60 by 60 tiles cost no more than 50% of one core and 40 KB a second each.

**Plan parts** (`apps/api/src/country`). While the switch is on, Leaf keeps the seed's plan in the
folder `plans` beside the database (`PLANS_DIR`), each part named as `packages/land`'s cache names
it: the versions, the plan's mark, the code's mark, the seed and the part. At start it looks which
are there and works the rest out one at a time on one worker thread of its own: the waters, the
base, the far maps, the capital, the stretches the capital's sites, lanes and roads out touch,
the other towns, then the other stretches, each nearest the capital first. The thread is started
only when a part is missing and let go once none is; nothing of the plan is worked out on the thread
that serves. A part is named by the land's code too, so a release that changes `packages/land/src`
or `packages/core/src/plane.ts` works the whole plan out again.

`GET /plan/<mark>/<seed>/<part>`, with no sign-in (a part holds nothing of any player), answers a
kept part's bytes, cached for good (`immutable`, a year), not compressed, as none of Leaf's files
is. A part not kept yet goes to the front of the line and is answered `202` with `Retry-After`
(1 to 30 seconds, from how long its kind takes), so no request is held while a part is worked out;
the page asks again then. A mark, seed or part not this Leaf's is `404`.

Measured on a machine of 32 threads under a load of about 18: a first start keeps all 301 parts
(23 MB) in 11 minutes, of which the towns take 5.7 and the stretches 4.6; a second start works out
nothing and starts no thread. Under 400 people walking the country (the load tool, four
processors), ticks were as late with the thread working as without (p95 1.1 to 1.3 ms with, 1.1 to
1.4 ms without, two runs each). Leaf's memory peaked at 825 MB while the thread worked, against
185 MB with the country shut; the thread's own JavaScript heap stayed under 160 MB.

**The switch.** `COUNTRY_OPEN`, false in production until launch day. While it is false there is no
way out of Guild Town, no site can be taken, the page shows a yard alone as today, no state is
written at version 19, and there is no plan folder, no plan thread and no `/plan` route.

## 9. Proof that progress is exact

Two checks and a rehearsal, all run on a copy of production's yards kept outside the repository
and deleted after each run. None prints a name; yards are named by the first 8 characters of an id.

- **Unchanged.** For every rules change of section 7: each yard is read by the old code and by the
  new, run for an hour of ticks by both, and written. The check number, the till, the goals and
  the stored text are equal. It is `packages/factory/review/against.ts <ref> <folder>`; the yard is
  woken by the page's chore (`collect`) and run with Leaf's clock fixed at the yard's own moment.
- **Placed.** Each yard is run for an hour on the guild land, and placed on a site and run for the
  same hour. At every tile of the stamp the two hold the same piece and items; till, Coins changes,
  goals, orders, smog on every legacy plot and research are equal. It is `bun review/exact.ts
placed <folder | --ours>` (`review/placed.ts`); until site lands exist, the land is the guild land's
  stamp out to the yard's furthest ring in a land of 330 by 290 with irregular plots round it.
- **Rehearsed.** The day itself, with a Leaf as production runs it: `bun apps/api/test/rehearse.ts
<folder> --plans <baked folder> --db <file>`. The yards are kept with the country shut, each beside
  a twin that never takes a home; the country is opened on the baked plan; each member opens the
  Works, puts the letter away and takes a suggested home (every seventh takes none), with a restart
  halfway; an hour later each yard is held against its twin; then the country is shut and opened
  again, and each member's page from before their take presses build and remove (naming what it
  read, and naming nothing), none of which may be done, and each yard is held against its twin
  again. It prints counts and its findings.
- **The week after.** `bun apps/api/test/rehearse-week.ts <folder> --plans <baked folder> --db <file>
[--days 7] [--workers 1] [--gate <path>]`: the opening's first minutes, then each day a day away for
  every yard, Leaf's own sweep catching them up on its workers, every member back (the letter, a
  research, an order), outposts and cart routes for the members whose tier allows them, two homes
  moved and an outpost given up, and each night a snapshot taken beside the running Leaf and restored
  as the README says. Each day every yard is held against its twin, the carts' rings and the Coins
  paid against what was shown, and the sizes and the members' waits after a day away are said.

Launch waits until both checks pass for every yard. The repository's own staged yards run through
the same two checks in CI.

## 10. Outposts, estates and carts

Built last. The shape is fixed here so that nothing before it needs redoing; the numbers are first
numbers and get their own balance pass and brief.

- **State.** The Works' state is the home yard and a list of outpost yards. Each is a whole yard on
  its own land record. They share the home's goals, research and unlocks, its Coins, board and
  blueprints, tick together on the home's clock, and are kept in the one saved text. Each has its
  own power and smog; the depot's stock is the home's. A command names its site; with no name it is
  the home's. (Built: 7.8.)
- **An outpost** has no homestead. It has an outpost house, three tiles square, which powers and
  lights as a depot does and sells nothing; it takes, on every side, what its own clearing asks for and
  nothing else, paying nothing, so an outpost's land is cleared with goods carted from home (a route
  the other way: a loading dock at home, a cart dock at the outpost, a belt into the house). Beside
  it lies a bed two tiles by two of each of its town's two things, within its power, so the first
  gatherer goes down at once. Its land is rich in its town's two deposits: four times a home's share
  of them in a town whose square lies within 15,000 tiles of the capital's by road, six to 30,000,
  eight beyond (`OUTPOST_SHARES`, `outpostShare`: 10, 14 and 16 of the 40 towns), so a far town is
  worth its trip in more of its two things where tiles are what binds (star crystal, 0.8 a minute a
  tile at grade III). The plot round the house comes with the claim. Towns' deposits follow
  their kind: hills give ore and star crystal (stone lies everywhere in hill ground); a harbour sand
  and salvage; a wood's edge deadfall and resin; a crossing clay and tar; open country stone and coal,
  for tier 9's furnace. (Built:
  every town but the capital takes outposts, on its home sites, `outpostTown`; on every one of its
  5,249 outpost sites every land is sound, its house stands with a bed of each of its two things by
  it, and each of its two things lies at its town's share of a home's or more (4.0 to 9.7 times; where
  a far town's land has no room for all of it, 13 of 10,498, at least 94%),
  `packages/country/test/outpost.pins.ts`.)
- **An estate** is a second-kind site with plots of about 1,600 tiles and few deposits: room.
  **Held back** (decided 12-06, until real play says otherwise): as written it sells room for
  2,000,000 Coins, forty times the first outpost's 50,000, when the first outpost in any town already
  gives the room and second smog budget that take tier 7 from about 93 hours to 47, and after tier 7
  room no longer binds (tier 8 wants about 1,170 tiles), so it would come affordable only in tier 8
  with nothing to do. Estates come in if, in the first weeks of play, players holding one outpost
  still wait more than about 20 hours at tiers 7 and 8 for room or Coins, or almost nobody takes a
  second place: then as tier 8's answer to room, priced against its pay (a few hundred thousand) and
  given one large build area. If what players find weak is a second outpost, the fix goes into
  outposts (what each town's kind brings) instead. The claim kind `estate` and the plan's
  second-kind sites stay as they are.
- **The other four kinds (open for after real play).** Today only the hills bring a thing a home is
  short of (star crystal, tiers 7 and 8); open country, a wood's edge, a crossing and a harbour bring
  things a home digs cheaply on its own land, and give room and a second smog budget. Whether they
  should come to matter is a question for real play, answered by what later tiers want of them (a new
  good of their own things, not anything taken from homes).
- **Taking them.** An offer tells the player the truth about the land in their own numbers, worked
  out by the rules from their state (`outpostWords`): for each of its two things, what their yards dig
  of it a minute (their owned tiles of it at their grade of gatherer), what their tier's goals want a
  minute, and what the land holds as they would dig it: the tiles by the house and what they give, and
  the tiles on its other plots, to clear, with what one gives where the home is short ("Star crystal:
  your home digs 26 a minute; tier 7 wants 184. This land: 4 tiles by the house (3.2 a minute) and 739
  more to clear; a tile gives 0.8 a minute with a grade III gatherer."). Where the home already digs
  more than the tier wants, that comes first ("Stone: your home digs 640 a minute; tier 7 wants 89.
  Your home already digs more stone than tier 7 wants. This land: 4 tiles by the house (320 a minute)
  and 3,584 more to clear."); a thing nothing wants yet says only that ("Coal: your home digs 0;
  nothing wants it before tier 9."). Never the whole land dug at once, which no player does. Where the page knows nothing of the player, when each thing is
  first wanted (`FIRST_WANTED`). The first outpost may be taken when tier 6's commission is done, when
  star crystal first runs short (a home digs about 26 a minute of the 184 tier 7 wants, and every other
  ground thing a home has cheaply on its own land); a second at tier 7's, a third at tier 8's; an
  estate at tier 6. The first outpost costs 50,000 Coins and each
  next one three times the last; an estate 2,000,000. (Built for outposts: a home is needed first,
  and an outpost may be given up while nothing stands on it but its house, for no Coins back:
  section 8.)
- **Routes and carts.** A route runs from one of your sites to another along the lanes and roads;
  its length is the plan's. A loading dock at the first site takes goods for the route. A cart
  dock at the other gives them out onto a belt in the order they came. A cart holds 200 things and
  goes 16 tiles a second. It stands 5 seconds at each end of its way (`CART_STANDS`): at the loading
  end as its load goes on, at the other as it comes off. Carts that would come closer together than
  that wait in a line at the loading end behind the one standing, so a route has at most as many
  carts as leave 5 seconds apart (`cartsMost`: 6 on 160 tiles, all 60 from 2,281 tiles; routes from a
  capital home are 9,300 tiles and more, where the stands cost a cart under 1% of its round). A route
  starts with two carts, which begin three minutes after it is joined (`CARTS_WAIT`), so the first
  leaves with a load; more cost Coins, up to 60. Goods on the road are part of the state and run while
  you are away, like everything else.
- **Seen by all.** A route's carts are drawn on the roads for everyone, worked out from the route,
  the number of carts and the clock. They are never sent one by one.
- **Where a cart stops.** A cart's way ends at its site's gate, and a dock stands wherever a piece
  may. The cart's 5 seconds standing at the gate are what a page shows of it arriving. Three shapes
  that would bring the cart to the dock itself were measured on the real land and refused, so none is
  tried again:
  - _Docks facing out_ (a dock in your fence facing out, its bay kept clear, the cart driving from the
    gate across your unbought land): buying land swallows the bays that face it. With every plot
    owned, a cart reaches a median 26% of a home's fence from the gate.
  - _Roadside only_ (a dock only where your fence runs along a lane or road): no home's first plot
    touches a road at any of the capital's 425 sites (its yard plot lies 17 to 97 tiles from the gate,
    25 the median), so a home would first buy a roadside plot, at 35,000 to 1.4 million Coins (72,000
    the median), from land step 5 (tier 4's commission).
  - _Drive and forecourt_ (ground nobody may buy, from the gate to the homestead and along its gate
    side): along the homestead it lies on guild plots of the second and third rings, and 9 of the 45
    saved yards own some of it (a median 19% of the strip, up to all of it). Outside the whole stamp,
    where no saved yard holds a tile, a new home's yard plot never reaches it (0 tiles of fence at all
    425 sites), and 28 of 171 placings of the saved yards at tier 5 and above have under 12.
  - For after real play, the candidate is the **cart track**: a piece the player lays from a dock to
    their own fence, the only owned ground a cart may cross. A dock may then stand anywhere, and no
    purchase can close a cart's way without the player seeing "Lay track to your fence". Not built
    now.
- **One length for a drive.** The length of a drive between two places a member can stand (their
  home, an outpost, a site offered) is this one: the lanes-and-roads length Leaf measures between
  where the two sites meet the lanes and roads (`routeLength`, below), which a cart route between them
  takes too, said as its two parts, its lanes' tiles (each end, gate to square) and its roads' (square
  to square, `legsOf`), as the trap goes each at its own pace. Leaf says it for each of a town's sites
  as outposts (`drive`, from the member's home's gate) and for the member's places
  (`GET /v1/game/country/places`). Every pace is in one table, core's `PACES` (tiles a second: a walk,
  a run, the trap's road and lane, a cart), which the rules, the page and Leaf's allowance (`PACE`)
  read; a drive's time is `driveSeconds`.
- **Leaf's drive measure is the cart's way, and overstates a trap's drive.** It goes through both
  towns' squares; the trap goes through none it need not. Over 386 pairs of sites in different towns
  (12-07) the trap's own way was never longer: the median 1.1% shorter, one pair in ten at least 5.3%,
  the worst 19.6%. So the page tells a drive in time, with "about" (`driveSeconds` on Leaf's lanes and
  roads where Leaf measured it, else the page's own length at the road pace: it errs long, the right
  way to be wrong), and tiles only where they are the way's own: on foot, and a drive under a minute,
  by the page's own short way (`wayWords`). A cart route's card keeps its exact tiles: that is the
  cart's way. Measuring drives by the trap's own way is for after opening.
- (Routes built, E1c: `packages/factory/src/routes.ts`. A loading dock and a cart dock, open to a
  player while they hold an outpost and never before (so to nobody while the country is shut), are
  joined by Leaf, which works the length out once from the plan, between where the two sites meet
  the lanes and roads (`meeting`: a home site at its gate, by its town's lanes; a second-kind site at
  its middle, where its claim stands, by the nearest town's lanes and roads), along the shortest
  chain of roads between their towns (`routeLength`). Carts keep a timetable, evenly spaced,
  `CART_PACE` tiles a second each way and `CART_STANDS` at each end, the round a stand a cart where
  they would come closer (`routeRound`), so where each is is a pure function of the route and the clock
  (`cartAt`: how far along, which way, how far through a stand, and how many wait ahead of it in the
  line); a site's mark says its routes (the site each goes to, its length, carts and the moment
  its carts began), from which every page draws them: where cart `c` is at a moment, `cartAtTime`
  (the rules', from the mark as sent), and the road it is on, `routeWay` (the walk the length is
  measured along, worked out on the page from the plan parts it holds) and `pointAlong`. The walk
  is three legs (`routeLegs`): out of the first site to its town's square, the roads between the two
  towns, and from the far town's square into the second site, each to be had from what it needs
  alone (an end leg from its town's part, `endWay`; the roads from the plan's base, `roadsWay`). The
  mark sends each route's legs' lengths in whole tiles, adding up to its length, and the towns at its
  ends (`legs`, `towns`: `legsOf`, worked out by Leaf on the sites' thread as the marks are made and
  kept beside them, nothing kept in the state), so a page holding neither town's part still puts a
  cart on the roads where it is. A mark reaches only the pages near its site, so every route in the
  country is one public list as well (`GET /v1/game/country/routes`, no session; shut, `404` as the
  lands are): each route's two sites, length, legs, towns, carts and start, and whose it is (the
  owner and the name a mark shows), with a tag (`ETag`, `304` when held) that moves exactly when one
  of those does. It is made as the marks are, after each change of the country's and each minute,
  never on a request; a route ended by its dock taken up (a command, not a change of the country's)
  leaves it at the next minute's. An empty cart takes up to 200 things leaving,
  and the loading dock, with room again, wakes the belt that waited on it; arriving, the cart whose
  load was taken first of those aboard gives the cart dock all it has room for, keeping the rest on
  board round after round, and a cart still carrying a load takes nothing more and gives nothing while
  an earlier load is aboard another, so things are given on in the order they were taken. So a full
  far end leaves goods on the road, and with no cart free the loading dock holds a cartload and its
  belt backs up. Taking up either dock ends the route, and what it carried is lost; an outpost is
  given up only bare, so its routes have gone first. A home that moves takes its routes with it: each
  end at home moves with its dock, and its length is worked out anew for the new site by the same Leaf
  call that moves it (refused, `no_road`, where no lane or road joins the new site to an outpost).
  Every change of the country's to a yard (a home taken or moved, an outpost taken or given up, a
  route joined, a cart bought) goes one way in (`throughNow`): checked on the yard as kept, with no
  tick of it run (what catching up cannot change is refused here, before any work); then done as a
  job of its own in the yard's line at the play service (`Play.change`), in one order with the page's
  opens and batches: the play service brings the yard it holds to now as an open does (on a catch-up
  worker, or in its slices with a turn of the thread between), the change checks it again and changes
  it, and the play service keeps it over the `rev` its copy came from, in one transaction with the
  change's claim, land record and Coins. Nothing comes between the yard a change is given and its
  keeping. Written meanwhile by another Leaf or a tool, it is all done again, three times in all, and
  then the caller is told the yard changed. Nothing but the play service brings a yard forward, and a
  cart bought after a night away carries nothing in the night. More carts cost
  Coins (2,000, each next 5% dearer, up to 60, or fewer on a short route, `cartsMost`), bought for a route by its own name at the price the
  page showed (`POST /v1/game/country/routes/carts`, `{ "route", "price" }`). A route is named when it
  is joined, from a count in the player's state that only goes up (`Route.id`, `routesMade`, kept from
  version 23), and keeps the name until it ends; no name is given twice. Nothing outside the rules names
  a route by anything else: not its place among the routes (it moves when an earlier one ends), nor its
  loading dock's tile (it moves when the home does, and may then be another route's old tile). A name no
  route has is refused ("That route has ended"). The join answers the name and the dock (where it
  loads); Leaf's list and the marks carry both.
  one that has moved since is refused in the rules' words ("The price is now 2,100 Coins"). Where a
  loading dock may send is Leaf's answer, one call as its card's "Send to…" opens
  (`GET /v1/game/country/routes/sends?from=home|<site>&x=&y=`): what a cart carries, why the dock may
  send nowhere if so, and each of the player's other yards at its first cart dock free of a route,
  reading the yard row by row (`sendsFrom`), with the road's length (`routeLength`) and a cart's time
  there and back in seconds, its stands with it (`roundTrip`), or why it cannot be ("Build a cart dock there first"). It
  reads the yard as kept and changes nothing. It is asked per player and on demand, so launch day does
  nothing to it: nobody holds an outpost then, and after that each answer is one stored yard read and
  at most three lengths on the sites' thread, coming while a part they need is laid, as a join's are.
  A player may have four routes for each outpost they hold. A cart stop may not stand in an outpost: it would send to the home's depot what carts are
  for. A state with routes is kept as version 22.)
- **Balance (E1c).** The first numbers stand, with one added: four routes for each outpost. What the
  pass found, from the planner's trees, the real lands of the capital's homes and six outposts, and
  route lengths measured on the plan (9,300 to 60,100 tiles from a capital home, 28,900 the median):
  deposits do not run dry (a grade III gatherer takes 80 a minute from one tile), but room, smog and
  Coins do, and star crystal. A home that stays alone hits a wall at tier 7: its lines want about
  4,000 tiles and five plots for their smog, which past the guild land's second ring cost about
  510,000 Coins for 192 tiles. An outpost's house plot comes free and its plots cost about two
  thirds of the home's by the tile, so the first outpost pays for itself by tier 7. Tiers 7 and 8 want
  52,300 and 304,100 star crystals; growing one takes 12 tar and its stills' smog, digging one is
  0.8 a minute for a grade III gatherer. A home has about 90 crystal tiles over 18 dear plots, a hills
  outpost about 500 in two: the hills outpost is what opens tiers 7 and 8. Studies stand in any of a
  player's yards, so folios never ride; carts carry the nodes' goods to the depot (3,000 to 29,000
  a tier) and whatever a player chooses to make at home from an outpost's things, such as its
  crystal (21 carts on a 16,000-tile route at tier 8's pace).
- **Yourself.** From your own gate you may ride at once to any of your sites.

## 11. The page (`apps/works`)

- **One working space.** The page works in the pixels of the yard that runs, as today, and holds
  one more value: where that yard's corner lies in the country (its origin). The floor, the ground
  source, the far map, people and the room turn places with it; input, cards, lessons and the
  scene do not change. When another yard becomes the one that runs, the camera, the figure and
  people move by the difference of the two origins. One module owns the origin.
- **The floor is a window.** Today the floor keeps the whole land's ground on the card for good,
  which a large site cannot afford. It becomes one sheet of chunk places round the camera (2,048
  pixels a side), painted ahead of where the camera is going, a chunk behind giving its place to
  one ahead. The floor asks a ground source for pixels. A yard alone has today's source. In the
  country the source is the seed's land with the land records of the yards in view laid over it.
- **Ground art.** The Works' ground art draws every tile, in a yard or not. New ground art in the
  same hand: relief, woods, lakes and rivers with depth, shallows, sand, marsh, rock and rock
  faces, roads and lanes, bridges and fords, a town's square and its buildings. Outworks draws
  these with shaders; here each is a colour function in the page's own code, worked out a chunk at
  a time, so the Canvas 2D painter draws the same picture. No ground costs more than 200
  nanoseconds a pixel to paint.
- **Zoom.** In the country the nearest views are those that fit half the floor's window each way.
  Further out is the far map; until it is built, the yard's own plan. The camera travels over the
  site's box and 40 tiles of the country round it.
- **Where a yard stands.** A land record is the site's box and no more: Leaf says, by the record's
  id, which site it is on (kind, town, box and gate in the country's tiles, and the owner's name), and
  the page opens the country round a yard only then. The yard does not wait for it (12-07): it is
  drawn on its site at once, as a yard alone is, the ground beyond its own land plain until the
  country's waters and base come and its land outside is in. Building goes on meanwhile; the gate
  stays shut and says "The country is coming." Then you come out into the country where you stand,
  nothing moving on the screen (`coming.ts`, `come-out.ts`).
- **Far out,** every rung is drawn at its own pixels, with towns, roads, sites and who holds them:
  the land's own tiles from a pixel a tile in, made by the page's land workers; the country
  sketched as the far maps are between a half and an eighth; further out the country's far map at
  16 tiles a texel (`map-country`, a part of the plan). No texel is shown larger than the rung's
  own pixel but for a moment. The site chooser is this map.
- **One yard runs.** The page runs one yard at a time: the one you stand on, else your own when it
  is in view. Other yards within 96 tiles are stills: fetched, kept as they were at that moment,
  drawn each frame by the code that draws a yard, and fetched again each minute. Further yards
  show their ground, fences and a name sign. Walking onto a neighbour's site makes it the yard
  that runs: your own commands are all answered first, then the neighbour's yard is followed as a
  visit is today. Live holds one room for each connection, so a page in the country hears a
  yard's commands through a watch on that yard beside the room. As built (D4b, first part): the stills, held at
  most twelve and asked sixteen at a time, drawn and solid as a yard is, and your own yard's room
  heard by the watch while you are out of the gate. Walking in (as built, D4b second part): step
  inside a neighbour's fence and Leaf's watch, one at a time, moves from your own yard's room to
  their visit's room, once nothing of your own yard sent is unanswered (the handover drains first).
  Once Leaf says it watches it, their still is fetched fresh (the yard as Leaf keeps it now, with its
  revision), and from then their yard runs on by its own clock from that moment and does exactly the
  batches above that revision, in order, each command at its tick a little behind Leaf's clock and
  held to Leaf's check, as a visit follows a yard (`following.ts`, `stills/watched.ts`): what its
  owner builds appears as they build it, and an idle owner's yard runs on with time. Every batch Leaf
  tells a room names the room, and goes to that room alone; a batch left out fetches the still again.
  A watch is one table of states and events (`MOVES`); each has a number, and only the newest one's
  answers are taken. No word of Leaf's is let pass: a still read before a change Leaf told (one with
  nothing to replay, as an outpost taken) is asked again, never followed as if whole; and the yard you
  walked into is always one of those that run. A fetch that fails is asked again after the page's backoff; after five in a row
  their yard runs by the rules as any neighbour's and the bar says "Not live" until Leaf's word comes
  again or you step out and in. The trap called inside any fence waits just outside that yard's
  gate, and you walk out to it ("The trap waits at Quillon's gate."); its button says what it does
  wherever you stand. What the page counts of a yard, and the launches it shows, are kept by
  that yard: a neighbour's ticks touch nothing of yours. Nothing else changes on screen as it hands over: the same yard is drawn, its source of ticks
  replaced. The bar says "Visiting Quillon's yard"; you walk their paths and build nothing, as out of
  your own gate. Step out and the watch goes back to your own yard's room, which reads your yard
  again from Leaf. Your own yard runs as the page's all the while (it is one yard's ticks, about a
  twentieth of a millisecond each); only its room is not heard while you are inside another's. A
  neighbour's yard in view runs too, on the page and only to be looked
  at (the owner's call, 12-06: one that stands dead beside a running yard reads as broken): those in
  the view or within a screen of it, the nearest four, are run from where their still stands by the
  rules' own tick, one tick a tick, never catching up and never sent anywhere; one whose owner has
  been away long enough stands still as Leaf stands it. Leaf's next still leaves a running copy alone
  if it is the same in its owner's hand (the rules' `sameHand`: nothing done to it since but ticks),
  and replaces it if its owner did anything since: a piece built or set, or a return to a yard that
  stood still (`stills/run.ts`). Before a still runs, the page brings it on to Leaf's now by the
  rules' own calls, as Leaf's play service does (bounded by the away rule as Leaf is), in a worker
  beside the page, one yard at a time, of those in view three seconds, the yard you walked into first
  and then the nearest: meanwhile it runs from its still, and the copy takes its place once out of
  view (or after three seconds), so an owner coming back changes nothing to be seen but what they do; a
  yard past its away limit stands, and the bar says its owner has been away (`stills/now.ts`,
  `stills/catching.ts`; the owner's calls, 12-07). Walking in, the watch's live state takes the
  same yard over as the source of its ticks. Every free home or outpost site within reach is laid and drawn the same way
  from its natural land (section 6; `stills/free.ts`, `stills/bare.ts`): the land alone, never a
  yard, held at most twelve, the nearest first, its record taken and given back as a still's are,
  its town's list asked once a minute at most. So what shows of any site on the near view is its own
  land, never the country's plan under it.
- **Your yards** (as built, E2 B1). Whichever of your yards you stand in is the one you build in: come
  to rest on foot on the land of one of your outposts (or your home) and the page runs it, as the
  yard that runs above, its site named by every command and the bar saying which (`yours.ts`). A walk
  or a drive across it goes on as it was; the floor's chunks lie where they lie in the country, and
  a land of yours keys the same running or laid, so nothing is painted again. Your other yards are
  not stills: each within 96 tiles of the view is drawn live from your one state, running with it;
  one further out runs with your state and nothing of it is drawn; their land records are held by the
  same count as a still's. Undo stays the player's and says what and where before it is pressed
  whenever its entry is in another of your yards ("Undo: a belt at home"). The docks are in the dock
  once you hold an outpost; an outpost's house says on its card, in the rules' words, that it takes
  and sells nothing. Taking an outpost (as built, E2 B2a): at a free outpost site's sign, the home
  offer's card with what its land is rich in, its price and Leaf's own words where one may not be taken,
  one press on a button that says the price ("Take it for 50,000 Coins"), one take at a time, on foot
  (riding, a press on a sign is ground); giving one up on its house's card, what is lost said first, pressed twice. Routes are B2b.
- **Walking.** The figure walks the whole country. Water without a ford, rock faces, standing
  trees, buildings, boulders, a town's notice board, pieces and fences are solid; undergrowth, reeds
  and fallen trunks are walked through. What is solid is what the page draws standing (a town's
  gnomes are its people's, and not solid). A fence does not hold a person: you cross any fence with
  a hop, and a found way goes by a gate where that is not far out of the way. A trap needs a gate and
  the lanes, and stays out of every yard's inside. The site's land a yard does not own is wild land
  and is walked.
- **A press on the ground goes there.** With nothing in hand, a press on any ground you can stand on
  walks you there, inside your yard or out; on foot, a press on a thing (a piece, a sign) is that
  thing's card. Up in the trap a press on anything drives there, and a place inside the fence is
  driven to just outside the gate: cards are for a person on foot. Land is bought at its sign or from
  the yard's list, never by pressing the ground. With a tool in hand, presses build, on land you own.
  The camera has no edge round a yard on its site.
- **A tap** near is walked to round what is solid by a search of a bounded size; one that search
  does not reach goes by lanes and roads, then the last stretch off them.
- **The trap.** Called anywhere outdoors but on a yard's owned ground: it trots up beside you and you
  get up; called again, it draws up and you get down beside it. It is steered freely and is fast on
  roads and slow off them (the land's vehicles rule), turns along an arc as a pony does and slows into
  a sharp turn. It is a way of moving, not a thing left standing.
- **People** come from the country room and are drawn as the visit room's are, on foot or in a trap.
  Name plates are written for the six nearest and whoever is pointed at. Your own page is in the
  country room wherever you are, in your yard too, and so not in your yard's own room (Leaf holds
  one presence connection a player): visitors watch the yard run and see each other, not you.
- **A yard alone.** A yard with no site (not yet placed, or a review page) is drawn as today, with
  nothing round it.
- **First time.** A player with no home sees the map with three free sites nearest the capital's
  gate marked, and may take the first with one press or pick any other. An existing player sees
  the same with their yard waiting to be set down. As built (D3, `apps/works/src/home/`): while
  hello says the country is open (its `country`, asked once by every page, so nothing more is asked
  of anybody while it is shut), the owner of a yard on the guild land is offered a home by a card the
  first time the Works opens (put off, it comes back a day later) and a button that stays until a
  home is taken. The chooser is a screen of its own over the yard, not the yard's far view, drawn in
  the Works' hand as pixel art at whole steps (`apps/works/src/map/`): the capital's far map far out
  and the land's own tiles near in, with every home site fenced, free, somebody's (with their name), unable to
  hold the yard (and why) or still being worked out, each site by its name (`siteNames`, made from
  what it is and where it lies, the same for good: "Heron Bank"), and where Leaf offers them the larger
  second-kind sites further out too; suggested, drawn for each member by their id (`drawnOf` in
  `packages/country`: the same each time, and members arriving together rarely the same), three of
  the twelve free sites nearest the square by road ("Among the nearest to the square"), the larger
  sites nearest it, one of the few best by water, one of the few most wooded, one of the few roomiest
  where none of those is it, and those next door to a friend's: each heading true of every site it
  can stand over, whatever is free. A site somebody else takes while its card is open gives way to
  the suggestion that came in for it, one press from a take, the card saying who took the other. With none free, it says so and names the
  other towns that take homes, or says none does yet. Taking or moving a home is never a time away
  (`placeOn` sees the yard). A site pressed shows its land as Leaf will make it for the yard (the same `siteLand`,
  the same record id) before one press takes it. It says a home can be moved once a day until the
  yard buys a plot beyond the guild land's; a yard in its home has a "Move your home" button that opens
  the same chooser to move it, saying why not while Leaf will not allow a move.
- **Out of the gate** the yard's building interface steps back and the country's takes its place:
  where you are and whose site, the trap, Home (walked near your gate, driven from further), and the
  people nearest you. A sign at each claimed gate says whose it is. A page left out in the country
  opens just outside your own gate.
- **By Guild Town's gate** (D5, `apps/works/src/wander.ts`). The town's gate opens this page on the
  capital's square (`?at=square`), in front of Guild Town there: the capital's hall, its door open.
  With a home, the yard opens and you stand on the square. With none, no yard of yours opens (opening
  it would start one): you are a person in the country with nothing to build, Home is "Guild Town",
  and on a free home site that holds your yard the bar offers it ("Make Fox Meadow your home"; with
  no yard at all, "Start your yard here"), by the chooser's card and the chooser's take. Once it is
  taken, the page becomes the yard on its site without loading again. Walking on into the hall's
  doorway takes anybody back into the town, inside its gate. The hall is drawn as the Works' building,
  and a press on it is the Works (the owner's call, 12-07): with no home the chooser, with one the
  yard; the signpost beside it says how many sites are free and the nearest, with "Choose your home"
  (`square-press.ts`). Guild Town's gate's card offers "Choose your home" too, to a member whose yard
  stands in no home (the yard's postcard says `home` once it does).
- **Phones.** Everything here works by touch: tap to walk, a button for the trap, the map by
  pinch.

**Budget.** On the reference desktop and the reference phone the page keeps its frame rate while
the trap runs at full speed at the natural zoom, with no unpainted chunk on screen. Zoomed far
out, the far map shows under chunks not yet painted.

**Guild Town** (`apps/town`): a gate of its own for the country, in the ferns along the bottom
where the garden path leaves the town (the north gate stays the camps'), which the town has only
while the country is open. On the square Guild Town's door faces south, so the way out goes south
in the town too. It opens the country's page in the door frame at the capital's square. The Works' door opens the same page at the player's own yard. On
the square, Guild Town is the capital's hall, its door open; walking on into it closes the frame.

## 12. Build order

Everything merges to `main` behind `COUNTRY_OPEN`. Each task is one pull request with its tests.
A preview Leaf on the tailnet runs with the switch on and a copy of production's yards.

| #   | Task                                                                   | Needs   |
| --- | ---------------------------------------------------------------------- | ------- |
| A1  | `packages/land`: the copy, its pins, the bake, the seed survey         |         |
| A2  | The country room in Live, the kit's client for it, the load tool       |         |
| B1  | The two checks of section 9 as tools                                   |         |
| B2  | Rules 7.1 to 7.3: plots as tile sets, smog by area, the board's table  | B1      |
| B3  | Rules 7.4 to 7.6 and `works_lands`: a yard on its own land, version 20 | B2      |
| C1  | `packages/country`: `siteLand` for homes, the sheet of sites           | A1, B2  |
| C2  | Placing a yard (7.7), claims, taking a home, the switch                | B3, C1  |
| D1a | The page: the floor as a window over a ground source, the origin       |         |
| D1  | The page: the country's ground source, the camera in the country       | A1, D1a |
| D1b | The page: plots drawn by their tiles                                   | B2, D1a |
| D1c | The page: the country's ground art                                     | A1, D1a |
| D2  | The page: people, the trap, walking the country                        | A2, D1  |
| D3  | The page: the far map, the chooser, first time                         | C2, D1  |
| D4  | The page: one yard runs, stills, the watch, neighbours                 | D2, C2  |
| D5  | Guild Town's gate and the square                                       | D2      |
| E1  | Outposts, estates and carts: rules                                     | C2      |
| E2  | Outposts, estates and carts: the page                                  | E1, D4  |
| F1  | The preview, the launch steps, the News note                           | all     |

Launch day: back up, turn the switch, post the note. Towns that grow when fed, teams on one yard
and more vehicles follow as their own updates.

## 13. Not in this update

- Checking places on the server.
- Carts of different players holding each other up on a road.
- Frontier sites, moving a placed yard, selling land between players.
- Guild Town drawn from above.
- Anything that needs another player.
