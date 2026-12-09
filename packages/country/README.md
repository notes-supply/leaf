# The country, as rules

What joins the seeded land (`@sequoia-leaf/land`) to the Works (`@sequoia-leaf/factory`). A rules package: it imports the land, the factory and Leaf's hashes,
nothing of the kit or an app, and reads no DOM. It holds what Leaf and the page must agree on about
the country's plan, and a site's land (`siteLand`, section 6).

## What to read for which work

| To work on                                                                                                                                                      | Read                                             |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| the seed, the game the land is made under, which towns are open                                                                                                 | `src/plan.ts`                                    |
| the name of every part of the plan, where a page fetches a part                                                                                                 | `src/plan.ts` (`PARTS`, `isPart`, `partPath`)    |
| how Leaf works the parts out, keeps them and serves them                                                                                                        | `apps/api/src/country/` (its module headers)     |
| how the page fetches them and opens the region                                                                                                                  | `apps/works/src/country.ts`                      |
| the parts themselves, as bytes                                                                                                                                  | `packages/land/README.md`, "The plan's parts"    |
| a site's land, whole: what it is made of and in what order                                                                                                      | `src/site.ts`, then the rest below               |
| what a land is made under: the home rule, its version, what may vary                                                                                            | `src/rule.ts`                                    |
| what of the seed's land a site's land is made from; the seed's grounds by name (`SEED`), which the page's ground art reads too (`@sequoia-leaf/country/ground`) | `src/ground.ts`                                  |
| the guild land at a home's heart; whether a site holds a yard                                                                                                   | `src/stamp.ts`; the stream run on, `stream.ts`   |
| how natural plots are grown, joined and halved                                                                                                                  | `src/grow.ts`                                    |
| their rings, prices, steps and clearings                                                                                                                        | `src/rings.ts`                                   |
| what each plot is for: its main thing, its lesser, or room; districts                                                                                           | `src/districts.ts`                               |
| what lies in them: deposits, drifts, redwoods                                                                                                                   | `src/deposits.ts`                                |
| their names and lines of why                                                                                                                                    | `src/names.ts`                                   |
| a site's name ("Heron Bank"): from the town's far map and where it lies, unique in its group, `SITE_NAMES_VERSION`                                              | `src/sitenames.ts`                               |
| the stretches and the larger sites (second kind) round a town that Leaf offers a yard few home sites hold                                                       | `src/plan.ts` (`secondStretches`, `secondSites`) |
| a town's name ("Oakford"): from its kind and where it lies, unique in the country, `TOWN_NAMES_VERSION`; Guild Town the capital                                 | `src/townnames.ts`                               |
| what every land must be, as checks                                                                                                                              | `test/checks.ts`                                 |
| the sheet of sites a rule is judged by                                                                                                                          | `tools/sites.ts`, `tools/draw.ts`                |

## Commands

```sh
bun test                                       # the names, and site lands on sites drawn by hand: in `bun run verify`
bun run pins                                   # every pin: the seed's base, every site of every kind, the routes, the stamp
bun run pin ./test/site.pins.ts                # one pin file, as a CI job runs it
PINS_PART=0/2 bun run pin ./test/seconds.pins.ts   # the first of two parts of the second-kind sites
bun run sites -- --into <folder outside the repository>   # the sheet: twenty sites of the capital and their texts
bun run sites -- --outposts --into <folder>               # six outposts across the kinds of town (`tools/outposts.ts`)
```

The pins keep the seed's base and the towns' parts in the repository's `.cache/plans` (worked out where
they are not yet: the base about a minute, a town some seconds). CI runs them in the land's jobs
(`land` in `.github/workflows/ci.yml`) when this package changes, side by side: a pin file or a few to
a job, the outposts and the second-kind sites each in two parts, each job keeping its own bake.

## The plan

- **The seed** is `COUNTRY_SEED`, 14. The survey of seeds 1 to 16 (`packages/land/tools/survey.ts`)
  counted, for the capital's home sites, how many hold each stamp of the guild land with 4 tiles
  clear of the outline. No seed has 30 sites that hold the whole guild land (144 by 108); the most
  is 6 (seed 4). Of the seeds with a river near the capital (14, 15 and 2), 14 has the river nearest
  (89 tiles) and the most sites for the second ring (396); the third ring 143.
- **The game** is the land's `STARTER`. The plan's mark (`STARTER.planMark`) is in every part's
  address, so a browser keeps a part for good.
- **Open towns** (`OPEN_TOWNS`): the capital alone, for homes; every other town for outposts
  (`outpostTown`).
- **The parts** (`PARTS`), 301 of them: `waters`, `base`, `map-region`, `map-town`, `town-0` to
  `town-40`, and `stretch-<i>-<j>` for `i` and `j` from 0 to 15. Leaf serves each at
  `/plan/<mark>/<seed>/<part>` (`partPath`).

## A site's name

`siteNames(sites, square, map)` names a group of a town's sites: all its home sites, or all the larger
sites round it (`secondSites`), each group named whole so a name never changes with what is shown. A
name is two words made from what the site is, read from the town's far map (`map-town`: water by it,
else wood, rock, marsh or sand over much of it, else open ground; a larger site as a holding, with
places of its own so it is never named as a home site is) and where it lies from the square: "Heron
Bank", "Birch Copse", "Windy Rise", "West Grange". The sites take names in turn, the nearest the
square first; a name taken already, or a guild plot's, gives way to the next. Which words a site tries
first is its own id salted with `SITE_NAMES_VERSION`, so the names are the same for good on Leaf and
every page, and a new version is new names. The chooser of a home shows them (`apps/works/src/home/`);
Leaf's marks and claims do not say them yet. On the seed's capital: 425 home sites and 439 larger
sites, every name two words and unique in its group, about 70 ms a group in Bun.

## A route's length

`routeLength(plan, from, to)` (`src/routes.ts`) is a cart route's length in tiles between two sites a
home or an outpost stands on, for a plan whose sites' parts and their towns' are added. Where each
meets the lanes and roads (`meeting`): a home site at its gate, by its town's lanes from the square
(`gateWay`); a second-kind site, which has no gate, at its middle, where its claim stands, by the
nearest point of the nearest town's lanes and roads (`networkWay`; `townOfSite` says which town).
In one town, along the two ways from where they part; between towns, the way to the first town's
square, the shortest chain of the base's roads to the other town, and the way out to the second
site, rounded up. None where a site, its town's ways or a road between the towns is not known. Leaf works it out once, as a
route is made, and keeps it in the player's state, so the Works' rules never read the plan.

`routeWay(plan, from, to)` is that walk as points, from the first site's door to the second's, each
point once: the length is measured along it leg by leg (the plan's roads end on their towns'
squares, where every site's way starts, so the legs meet), and `routes.pins.ts` holds the length to
what it was before the way was, on every pair of one town's sites and every site against each other
town. A page works a route's way out from the plan parts it holds (the base's roads, and the two
towns' parts), as Leaf would; `pointAlong(way, t)` is where a cart is on it, `t` being the factory's
`cartAtTime`.

The walk is three legs (`routeLegs`): out of the first site to its town's square (in one town, to
where the two sites' ways part), the roads between the towns, and from the far square into the
second site. Between towns each leg can be had from what it needs alone: an end leg from its town's
part (`endWay(plan, site)`, door to square; read backwards, the way in), the roads from the plan's
base (`roadsWay(plan, fromTown, toTown)`). `legsOf(plan, from, to)` gives the legs' lengths in whole
tiles (each end leg's rounded down, the roads the rest), adding up to `routeLength`, and the towns at
the ends: what a site's mark sends with each route, so that a page with only the base can put a cart
on the roads exactly. The pin holds the legs to the length on every pair it checks.

## A site's land

`siteLand(region, site, rule)` gives the parts the factory makes a land from (`LandParts`; `landOf`
takes them), for a home site of a plan whose town part is added. It is pure: the same site and rule
give the same parts byte for byte, and the rule's version salts every choice made by chance, so a new
version is a new land. A land is made once, when its site is taken, and kept. `holds(region, site,
reached)` says whether a site holds a yard that has reached those plots; `landParts(ground, rule)`
is the same work on a site's ground read already (`siteGround`), as the tests draw it by hand.

In order (`src/site.ts`):

1. **The box** is the site's. The seed's water in it outside the outline stays water and shallows are
   forded (a waterwheel may stand on a bank); every other tile outside the outline is on no plot and
   holds nothing. The plan's outline holds no water, shallows, rock face or road.
2. **The stamp** (`stamp.ts`), for a yard built on the guild's 16 by 12: the whole homestead (the yard
   plot and the eight first-ring plots, owned or not, at their guild prices and steps) and the other
   guild plots the yard has reached (owns, has cleared or is clearing). Each lies whole inside the
   outline with 4 tiles clear all round; of the places where it may lie, the one whose depot is nearest
   the gate, never turned. It is laid tile for tile, so the stamp never lies on the seed's water or a
   road; where the guild land's stream leaves it, the stream runs on two tiles wide with fords and ends
   in a pool short of the outline (`stream.ts`). A new yard (`asMade`) gets the oval first land instead
   (`first.ts`): its yard plot, three role plots priced as Long Meadow, Stream Bend and Resin Grove, a
   stream with the guild's yard-side banks, and the guild first ring's things.
3. **Natural plots** (`grow.ts`): the rest of the outline in plots of about 400 tiles, grown from
   starts on a grid about 20 tiles apart (set off and shaken by the site's own chance), a step to any
   of the eight tiles round costing alike, so on even ground plots meet along straight lines across
   and down, as fields do; a step onto other ground (wood, water) or up or down a band of the land's
   height costs more, so borders bend to a wood's edge, the stream or a brow. A plot under 120 tiles,
   one another surrounds, or one with nowhere 7 tiles across (a strip by the stamp) joins its
   neighbour; one over 720 is grown again as two. Every plot is in one piece.
4. **Rings, prices, steps, clearings** (`rings.ts`): a natural plot's ring is one past the stamp's last
   plus its distance in plots from the stamp. A ring's plots, the nearest the depot first, take the guild
   ring's price curve by area: its plots the land does not lay, cheapest first, end to end as a line of
   tiles, each natural plot the next stretch as long as its own tiles at their Coins a tile, rounded up
   to two figures (past the line, its dearest). So early plots are cheap and late ones dear, and a ring
   costs what as many guild tiles do. Each takes the step and clearing of the guild plot its stretch starts
   on; no clearing asks for goods made of the salvage or star crystal that lies in the plot. In rings 1
   and 2, plots are about 200 tiles, so a first purchase is never a lump; further out about 400. The rise
   (`packages/factory`, `risingOwned`, `risenOver`) goes by area: a plot that rises pays the rises its own
   tiles come to, as guild plots of as many tiles bought one by one, and raises the rest by its tiles over 192. On the guild land every plot has 192 tiles, so its prices are as they were.
5. **What each plot is for** (`districts.ts`): one main thing, at most one lesser, or nothing to dig
   (sold for room, a bank or a wood). Ore and stone go to the home's high side, clay, sand and tar to
   its low, wet side and the water, resin to its woods, each thing's plots together, and salvage and
   star crystal to one or two places far out; a noise of the site's own tips each choice. What a home
   is owed (each ring the guild land's ring of that number, past the fourth as much for its size as the
   fourth) is shared by zone: step 5's plots hold the second and third rings' things but star crystal
   and the third ring's salvage, step 6's the rest. Before all that, each thing's first place
   (`rings.ts`, `FIRSTS`, worked out from the guild land's plots): no further out than the guild
   land's first ring that holds it, opened no later, holding at least what its cheapest plot with it
   holds, on the plot whose price will be the least (a later thing as the lesser of an earlier one's
   first place where it can, as The Old Workings holds salvage and tar).
6. **What lies in them** (`deposits.ts`): the seed's clay, stone and sand stay (nothing on the stream);
   a redwood for each 125 tiles of wood on a plot; a wood's floor is deadfall in drifts. Then each
   plot's main thing in one to three large beds and its lesser in one, round the tiles that suit them,
   clear of every other thing but drifts; what no plot had room for is given round again, zone by zone
   and then over the home.
7. **Names** (`names.ts`): each natural plot is named for what it is for and what it is like ("The
   Seeps", "Iron Knoll", "Long Meadow"), never numbered, no two alike and none a guild plot's; its why
   is the one reason to buy it, as the guild land's say it.

**An outpost's land** (`outpostRule(kind)`) goes through the same steps with
other values: no stamp, so natural plots are grown over the whole outline, and the one nearest the
gate is the house's (the land's first plot, `yard`, priced at nothing, which comes with the claim),
the house's depot place on the nine of its tiles nearest the gate; the rest are ringed from the guild
land's second ring, so they take its prices, clearings and steps from there; deposits are the town's
two things (`OUTPOST_THINGS`: hills ore and star crystal, a harbour sand and salvage, a wood's edge
deadfall and resin, a crossing clay and tar, open country stone and coal) four times a home's share,
nothing else laid, a first place of each of its two things (`firsts`: four times the guild land's first
bed, on its cheapest plot, so coal lies by an open-country outpost's house though the guild land has
it only from its fourth ring), and every thing by its ring (`farOff`). Version 2 since coal. `test/outpost.pins.ts` holds
every home site of six towns to the checks that apply, the house and the share: 831 lands, a land in
about 130 ms (median), each thing 4.0 to 4.4 times a home's share.

The seed's grounds become the Works' so: grass, marsh and bare rock are clear ground (marsh draws tar,
bare rock ore and stone); trees are woods (drifts of deadfall, redwoods); clay, stone and sand lie as
they are; water is the stream and shallows a ford; rock faces and roads are never in an outline.

Measured on the 596 home sites of the capital and towns 24 and 39 (`test/site.pins.ts`): every land
sound by every check; a land in about 140 ms (median), 880 ms at most; at most 69 plots on a land;
natural plots of 130 to 875 tiles; in the median home a third of the natural plots have nothing to dig;
salvage and star crystal in one place (two at most), each other thing in two at most in the median home.
