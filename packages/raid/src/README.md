# The Little Raid: the game with no screen in it

A board-and-shop auto battler for the guild. It is a tabletop game played on a great stump at the
edge of town: carved figures of forest spirits on a hex board cut into the rings of the wood. The
member buys figures from a rolling stall, seats them, and watches them fight by themselves through
"a little raid" of fifteen rooms.

Everything in this package (`@sequoia-leaf/raid`) is the game itself: what is in it, how a fight
goes, how a run goes, a bot that can play it, what lasts between runs, the table as Leaf plays it,
and saving. None of it touches the page: it is type-checked without the page's library or Bun's.
Leaf (the play service in `apps/api`) and the battler's page (`apps/battler`) both import it,
through `index.ts`.

```sh
bun test                                         # the rules, checked against their own sentences
bun review/balance.ts 200 0                      # 200 runs for each bot habit on the first trail
```

## The rules as built

**The board.** Hexes in offset rows, seven across. Each party has four rows; pushed together for a
fight they make a board seven by eight, front lines touching. A place on a party's own half is a
_seat_ (`row * 7 + col`, row 0 the front line); a hex in a fight is a _cell_ (`row * 7 + col`, rows
counted from the far side). `seatCell(side, seat)` turns one into the other. There is a bench of
nine.

**A run.** Fifteen rooms in three wings of five: trouble, trouble, spar, spar, boss; spar, trouble,
spar, spar, boss; spar, spar, trouble, spar, and The Crab Nobody Counted. Each room is planning with
no clock, then the fight, then the takings. Winning or losing, the party moves on to the next room;
only the last room is fought again until it is won or the party goes home.

**Resolve.** Twenty. A lost room costs 2 and 1 more for each enemy still standing, never more than 7. A draw costs 2. At 0 the run ends. Clearing room fifteen wins it. A seat at a live table (`Run.versus`) has versus's health instead (below).

**Acorns.** The run starts with 2. After every room: 4, 1 more for a win, and 1 for every 10 held
before the room paid, up to 5.

**Streaks.** The run counts rooms won in a row and rooms lost in a row (`run.streak`: above 0 for
wins, below 0 for losses). A win after a loss, or a loss after a win, starts a new streak of 1; a
draw makes it 0. After every room, counting that room, a streak of 3 or 4 pays 1 acorn more and 5
or more pays 2, the same for wins and losses (`streakAcorns` in `content/rooms.ts`). The base pay went from 5 to 4 when streaks came in, so a
run pays about the same as before: 200 runs a habit on the first trail beat the last boss 23.6% of
the time without streaks and 23.8% with them.

- The stall shows 5 figures. A figure costs its tier, 1 to 5. One rustle a room is free; more cost 2. The stall can be held as it is for the next room.
- Selling returns the price at one star, and one or two acorns less than was paid for a merged
  figure (two stars: 3 x tier - 1; three: 9 x tier - 2). What it held goes back to the item bench.
  The last figure cannot be sold.
- 4 acorns buy 4 experience; every room gives 2 for nothing. Leaving levels 1 to 7 takes 2, 2, 6,
  10, 18, 28 and 40. The level is how many figures may be fielded, up to 8.
- The stall's odds by level, tiers 1 to 5 out of a hundred: 100/0/0/0/0, 80/20, 65/30/5,
  50/33/15/2, 35/35/22/8, 24/32/28/14/2, 17/26/31/21/5, 12/20/30/28/10.
- The run opens on a pick of one from three one-acorn figures.

**Stars.** Three of the same figure with the same stars, anywhere on the board and bench, become
one with a star more at once; the one furthest forward stays. Two stars is x1.8 health and attack,
three is x3.24, and every ability has its own numbers for each star. With a full bench a figure can
still be bought if it completes three. Items the merged copies held go to the survivor while it has
room (two loose components forge, as they would if handed over), and the rest go back to the item
bench.

**Figures.** Twenty-nine, in five tiers of 7, 7, 6, 5 and 4. Each has health, attack, attacks a
second, reach in hexes, armour, ward, a mana bar and one ability. Each has one kin and one calling;
the four dearest carry a third trait, and so do the Worm, the Moth and the Rock (Graid). Nobody
carries more than three.

| Tier | Figure   | Kin            | Calling         | Health | Attack | Reach | Ability (one star)                                                                                                                                                                                         |
| ---- | -------- | -------------- | --------------- | ------ | ------ | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | Flint    | Ember          | Fang            | 270    | 30     | 1     | **Do Not Move The Fire.** A spark jumps from its fire: 75 magic damage to its target and to whoever is standing behind it.                                                                                 |
| 1    | Velvet   | Moss           | Mender          | 250    | 20     | 4     | **Cushion.** Tucks a cushion round whoever in the party is most hurt: a shield of 110 for 4 seconds.                                                                                                       |
| 1    | Moth     | Mist + Graid   | Sage            | 210    | 22     | 4     | **Wing Dust.** Shakes its wings over its target: 80 magic damage to it and to every enemy touching it, and dust on those hexes for 2 seconds that does 20 magic damage a second to enemies there.          |
| 1    | Worm     | Burrow + Graid | Sneak           | 260    | 28     | 1     | **Under And Up.** Goes under and comes up beside the enemy furthest away, biting it for 90 physical damage.                                                                                                |
| 1    | Twig     | Feather        | Slinger         | 210    | 26     | 4     | **Seed Volley.** Spits 3 seeds at its target, 34 physical damage each. A seed whose target has fallen flies on at the nearest enemy.                                                                       |
| 1    | Crab #7  | Crab           | Fang            | 300    | 26     | 1     | **Pinch.** Pinches its target and does not let go: 85 physical damage, and it is stunned for 1.5 seconds.                                                                                                  |
| 1    | Hodge    | Gnome          | Bulwark         | 320    | 20     | 1     | **Upend The Barrow.** Tips the barrow over and gets behind it: a shield of 120 for 4 seconds, and 40 physical damage to every enemy touching it.                                                           |
| 2    | Brew     | Ember          | Mender          | 330    | 24     | 4     | **Tea.** Pours for 1 second: 3 sips, each to whoever in the party is most hurt then, 50 health back each.                                                                                                  |
| 2    | Mosey    | Moss           | Bulwark         | 430    | 24     | 1     | **Slime.** Slimes every enemy touching it: 60 magic damage, and slime on the hexes touching it for 3 seconds, where enemies are 30% slower.                                                                |
| 2    | Glorp    | Mist           | Bulwark         | 400    | 28     | 1     | **A Bit Comes Off.** A bit comes off: a Glorplet with 200 health and 24 attack joins the fight beside it.                                                                                                  |
| 2    | Chuck    | Burrow         | Slinger         | 270    | 34     | 4     | **Cone From Above.** Lobs a cone at the enemy furthest away: 120 physical damage, and it is stunned for 1 second.                                                                                          |
| 2    | Huff     | Feather        | Fang            | 340    | 36     | 1     | **That Does It.** Loses its temper: dashes to the enemy with the least health within 3 hexes, then attacks 60% faster for 4 seconds.                                                                       |
| 2    | Crab #12 | Crab           | Slinger         | 280    | 32     | 4     | **Skipping Stone.** Skims a pebble at its target for 95 physical damage; it skips on to 2 more enemies close by.                                                                                           |
| 2    | Wick     | Gnome          | Sage            | 260    | 24     | 4     | **Who Goes There.** Holds the lantern up at the 3 nearest enemies: 90 magic damage each.                                                                                                                   |
| 3    | Bud      | Moss           | Sage            | 390    | 30     | 4     | **Proper Instruction.** Tells the 2 friends nearest it how to do things properly: +22% attack for the rest of the fight.                                                                                   |
| 3    | Toast    | Ember          | Sage            | 440    | 34     | 2     | **Warm Breath.** Breathes out over its target 3 times in 1 second, turning to it each time: 50 magic damage each time to every enemy in a cone two hexes deep.                                             |
| 3    | Drizzle  | Mist           | Slinger         | 370    | 44     | 4     | **One Big Drop.** Spits one big drop at its target: 190 magic damage, and a puddle on its hex and the hexes touching it for 3 seconds, where enemies are 30% slower.                                       |
| 3    | Rock     | Burrow + Graid | Bulwark         | 820    | 0      | 1     | **It Is A Rock.** Does nothing, pointedly. For 4 seconds it takes 40% less from every hit, and whoever attacks it up close stubs a toe for 45 damage.                                                      |
| 3    | Shrub    | Gnome          | Sneak           | 400    | 42     | 1     | **It Was A Bush.** Hides in its bush for 1 second, where nothing can reach it, then jumps out beside its target: 160 physical damage, and 50% more if the target was attacking somebody else.              |
| 3    | Crab #23 | Crab           | Mender          | 430    | 28     | 2     | **Plasters.** Hands out plasters to the 2 most hurt in the party: 140 health back each.                                                                                                                    |
| 4    | Grudge   | Burrow         | Fang            | 720    | 58     | 1     | **Clear The Sett.** Turns right round with its claws out: 170 physical damage to every enemy touching it, and it heals for 30% of what lands.                                                              |
| 4    | Eaves    | Feather        | Sneak           | 560    | 62     | 1     | **Out Of The Fog.** Swoops onto the enemy with the least health of those furthest away, up to 1 hex nearer than the furthest: 240 physical damage, and it is stunned for 1.5 seconds.                      |
| 4    | Reed     | Feather        | Slinger         | 500    | 64     | 5     | **One Long Stab.** Marks a line 5 hexes long through its target, then 0.5 seconds later stabs along it: 220 physical damage to every enemy on it by then.                                                  |
| 4    | Crab #40 | Crab           | Bulwark         | 850    | 40     | 1     | **In The Way.** Gets in everybody's way: pulls every enemy within two hexes 1 hex nearer, then a shield of 300 for 4 seconds, and they have to attack it for 3 seconds.                                    |
| 4    | Dose     | Gnome          | Mender          | 540    | 34     | 2     | **Tonic For Everyone.** A spoonful each for itself and every friend within two hexes: 180 health back, and 25% faster attacks for 4 seconds.                                                               |
| 5    | Greg     | Graid          | Bulwark + Greg  | 880    | 54     | 1     | **Greg Sits Down.** Greg jumps onto the free hex within 3 hexes that has the most enemies touching it, and sits down. Every enemy within two hexes takes 200 magic damage and is stunned for 1.25 seconds. |
| 5    | Orphion  | Mist + Graid   | Sage            | 700    | 62     | 1     | **Antlers Ring.** Its gold antlers ring: 160 magic damage to every enemy within two hexes, and the whole party attacks 12% faster for 4 seconds.                                                           |
| 5    | Vesta    | Ember          | Sneak + Fang    | 700    | 66     | 1     | **Off The Table.** Looks at its target, then bats it off its hex: 240 physical damage, knocked back 2 hexes, stunned for 1.5 seconds.                                                                      |
| 5    | Seqwawa  | Moss           | Mender + Rooted | 850    | 0      | 4     | **No GG Left Behind.** Every friend gets 140 health back. The last friend to fall, if it fell in the last 3 seconds, gets back up with 200 health.                                                         |

**A banner's member.** Each pull banner has one more figure, which is a guild member
(`content/members.ts`, by the banner's id; the banner names it as its headliner, `content/banners.ts`).
It is a figure like any other, at five acorns. Its `access` in the catalogue is its banner's: only
its banner's pulls give it, so a run with the member's own figures sells it only to a member who has
pulled it, at its level (below). It is one of everyone's figures (`everyones`) once a release's patch
says so: then every way with everyone's figures sells it, the regulars bring it, the carousel has it
and the almanac counts it, with no level. The first banner's is everyone's from `gaz-stall`. Its
name in the rules is "A guild member"; the page gives it the member's name and their picture. Its
rules are made for the member: the first banner's is gaz, a Sage whose ability is his own line.

| Tier | Figure         | Kin     | Calling | Health | Attack | Reach | Ability (one star)                                                                                                                                                                                                                                                                               |
| ---- | -------------- | ------- | ------- | ------ | ------ | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 5    | A guild member | Feather | Sage    | 680    | 44     | 4     | **I heard you weren't graiding.** Picks the enemy who has taken the least damage so far, wherever they are, and stuns them for 2 seconds. If several have taken the same, it picks the one who has dealt the least. One second later, 550 magic damage to them and to every enemy touching them. |

It starts a fight with 50 of the 80 mana its ability takes. Whoever it catches is whoever the
fight has touched least: a front line taking the hits is never the one, and an enemy that was
summoned is picked only when nobody else is up. It is a pull's top prize, sold only in a run with
the member's own figures, so it is made stronger than the twenty-eight's five-acorn figures: 15 to
20 points above the best of them at one star and about 5 at two, in the fights the bots lost, and
alone no better than Greg at two and three stars. Measured with `bun review/swap.ts 20` (first
trail: 3,187 boards the bots set out from room 5 on, each fought again with its cheapest figure
swapped for the one measured, holding nothing): those fights are won 91% of the time with it at
one star and 98% at two (Greg 84 and 96, Orphion 77 and 92, Vesta 78 and 92; 66%
without), and of the ones the bots lost, 75% and 94% (Greg 57 and 88, Orphion 41 and 77, the
Vesta 45 and 78). Alone at one, two and three stars it wins 25%, 33% and 64% of the fifteen
rooms (Greg 17, 34, 64; Orphion 14, 33, 49; Vesta 15, 26, 41).

**Traits.** A trait switches on when the party fields enough _different_ figures that carry it;
copies of one figure count once, however many emblems they hold. A figure carries its own traits
and the kin of any emblem it holds. Every kin but Graid has four members, one of them at one acorn
and one at two, so any kin can be started in the first rooms; Graid (the guild's word for a guild
raid) is the five named after the guild's raids (Worm, Moth, Rock, Greg, Orphion), and its emblem
(Party Finder) came with Groot Night.

| Trait   | Steps   | What it does at its first step                                                                                                                                                            |
| ------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ember   | 2, 4    | Ember figures' attacks and abilities leave a burn: 2% of health a second for 4 seconds. Healing on the burning is 40% weaker.                                                             |
| Moss    | 2, 3, 4 | The whole party regrows 1.2% of its health every second.                                                                                                                                  |
| Mist    | 2, 4    | The whole party gains 20 ward, and 12 attacks in every hundred slip past it.                                                                                                              |
| Burrow  | 2, 4    | Burrow figures dig in: +15 armour. The first time one drops under half health it gets 10% of its health back and takes 25% less from attacks and abilities for 2 seconds, still fighting. |
| Feather | 2, 4    | Feather figures attack 5% faster after every attack, up to 10 times over.                                                                                                                 |
| Crab    | 2, 4, 5 | Roll call: when the fight starts, an Uncounted Crab turns up beside your crabs, as starry as the best of them.                                                                            |
| Gnome   | 2, 4    | Gnome figures have 10% more health. After every room, won or lost, the gnomes find 1 more acorn.                                                                                          |
| Bulwark | 2, 4, 6 | Bulwarks gain 10 armour.                                                                                                                                                                  |
| Fang    | 2, 4, 6 | Fangs gain 12% attack, and 10 more of their attacks in a hundred land hard, for half as much again.                                                                                       |
| Slinger | 2, 4    | Slingers reach 1 hex further, and each attack on the same target does 7% more than the last, up to 6 times over.                                                                          |
| Sage    | 2, 4    | Sages' abilities are 25% stronger, and each of their attacks gives 3 more mana.                                                                                                           |
| Mender  | 2, 3, 4 | Menders' healing and shields count for 20% more.                                                                                                                                          |
| Sneak   | 2, 4    | When the fight starts, Sneaks leap to the enemy's back row, and their first 2 attacks do 40% more.                                                                                        |
| Graid   | 2, 3, 5 | The first Graid figure to fall each fight gets back up 1 second later in its true form, with 15% of its health. A Graid figure in its true form has 10% more attack and ability power.    |
| Greg    | 1       | Give Greg a figure from your bench: he eats it, and gains 2% health for good for each acorn of its price (its cost times its copies), up to 40%.                                          |
| Rooted  | 1       | Does not move or attack, cannot be pushed or pulled, and gains 12 mana a second.                                                                                                          |

The later steps: Ember burns from the whole party's hits and hotter; Moss regrows 2% at three and
3% at four; Mender counts for 30% at three, and at four for 35% with healing past a friend's full
health becoming a shield for 4 seconds, up to 15% of their health; Graid gets every Graid figure
back up once at three, and at five with 30% of their health and their mana bar at least half full;
Mist gives more ward and more slips; Burrow digs deeper; Feather quickens more; Crab's uncounted crab is a big
one, and at five crabs (which takes a Crab emblem) a big one and a small one come; Gnomes have 20%
more health and find 3 after a win and 2 after a loss; Bulwark gives the rest of the party armour
too; and so on. `traitText(id, step)` gives the sentence for any step.

**The fight.** A clock of 20 steps a second, decided entirely by the two parties and a seed: the
same setup gives the same fight, event for event. Setting out locks both boards, draws the fight's
seed from the run's stream and works the fight out to its end there and then; the run keeps how it
came out (`run.fight`), and the takings are paid from that. In a step, things in flight land; once a second
burns, regrowth and dusk tick; then everyone still up has a turn, the two sides alternating: use the
ability if the mana bar is full and it is worth using, else attack whoever they are after if in reach, else walk one hex
round whoever is in the way toward a hex it can attack them from: of the hexes the fewest steps
away, the one furthest from any enemy. With no way to any such hex it goes for the first enemy it
can get at, in the order it picks (attacking at once one already in its reach), and with no way to
anybody it walks as near as it can and stands.

**Who a figure goes for.** Whoever is taunting it; else whoever it is already on, while that one is
in reach; else, picking anew, an enemy in its reach before any other, and among them (or, with nobody
in reach, among all) the enemy with the lowest distance less _draw_, ties going to the one
really nearer and then to the hex that comes first for its side. Every figure has a draw, a whole
number: +1 for a Bulwark, -1 for a Sneak, +1 for each Stump Shield it holds, never above +2 or below
-1 (`drawOf`); the forest's own carry no calling and have 0. So a tank one hex further off than
somebody else is a tie, which the nearer one wins, and at the same distance the tank is picked. An
ability aimed at "its target" goes for the same one; abilities that say "nearest", "furthest" or
"most hurt" pick as they say.

Damage thrown at a figure and not landed yet, attacks and abilities alike, counts as on its way to
it, as it would land through armour or ward (`incoming`). A figure whose health and shield that
covers is passed over while any other enemy is in reach, whether it was the one being attacked or
one being picked anew.

**When an ability is used.** At once when the mana bar fills, but for two kinds. One that heals or
shields friends (Velvet, Brew, Crab #23, Dose) waits while
every friend it could reach is above 85% health, and the figure goes on attacking. A ring, cone or
line that damages enemies, and would catch only one while three or more are up, waits up to 1
second for a second to come into it, and then goes anyway. Who a figure goes for and when its
ability is worth using are decided in `fight/mind.ts`, with the numbers in `FIGHT`.

- Physical damage meets armour and magic meets ward: damage x 100 / (100 + defence). True damage
  meets nothing. Damage is rounded to whole numbers, never less than 1.
- Mana: 10 for each attack made, and up to 10 for each hit taken (more for bigger hits). Burns and
  dusk fill nobody's mana.
- An attack from more than a hex away is thrown and lands two steps a hex later; if its target has
  fallen by then it drops. Many abilities travel the same way.
- Statuses: burn (a share of health every second, weaker healing meanwhile), stun, slow, shield,
  taunt, hidden (underground: nothing reaches it), haste, braced (the Rock's).
- Zones: some abilities leave slime, a puddle or dust on hexes for a few seconds. Enemies of its
  owner standing in one are slowed (by the zone or a slow of their own, whichever is more), or hurt
  every second. A hex holds one zone, the newest.
- Some abilities take time. A channelled one lands in pulses, the first at once, while its owner
  stands still; a stun, a fall or being moved ends it and the pulses left are lost, and one stood
  back up on the same hex does not carry on (`Unit.downs`: it lasts in the life it began in). A telegraphed one
  marks its hexes and lands some steps later on whoever is on them then. A dash runs along a free way,
  2 steps a hex, and can be hit on the way; a pull moves an enemy 1 hex nearer, onto a free hex.
- After 30 seconds dusk falls: every second everyone loses 3% of their health more than the second
  before, so it always ends. At 45 seconds it would be a draw; both sides falling in the same step
  is a draw too.

**Items.** Five components, one stat each. Any two handed to the same figure become one of fifteen
finished items with both stats and an effect, and so do two on the item bench (the rack) that are
forged there (`forgeItems`, `rack.ts`): the item takes the first one's place. A finished item is
never taken apart. A figure holds three. Trouble rooms give a pick of one
component from three when won and from two when lost; a beaten boss gives two picks.

Emblems are a third sort of item, one for each kin, and a charm boon is the only way to get one. An
emblem has the charm's id, name and quip, no stats and no effect of its own: whoever holds it is of
that kin as well, in the count and in the fight (a Feather emblem quickens its holder, a Crab
emblem's holder answers roll call as a crab). It takes one of the three places and never forges, so
components still pair up beside it. It is not given to a figure of its kin already (`already_kin`:
"It is of that kin already."). Selling the holder, or a merge with no room for it, puts it back on
the item bench like any other item.

| Item               | Made of             | What it does                                                                                                                                          |
| ------------------ | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Thorn              |                     | +15% attack.                                                                                                                                          |
| Plume              |                     | +15% attack speed.                                                                                                                                    |
| Glowcap            |                     | +20 ability power.                                                                                                                                    |
| Bark               |                     | +20 armour and +20 ward.                                                                                                                              |
| Chestnut           |                     | +15% health.                                                                                                                                          |
| Blackthorn Sprig   | Thorn + Thorn       | +30% attack. Its attacks go through 40% of the target's armour.                                                                                       |
| Wasp-Tail Dart     | Thorn + Plume       | +15% attack, +15% attack speed. Every 3rd attack lands twice.                                                                                         |
| Glowthorn          | Thorn + Glowcap     | +15% attack, +20 ability power. Each attack gives 5 more mana.                                                                                        |
| Hedgehog Coat      | Thorn + Bark        | +15% attack, +20 armour and +20 ward. Whoever attacks it up close takes magic damage worth 3% of the wearer's health.                                 |
| Conker On A String | Thorn + Chestnut    | +15% attack, +15% health. Its attacks swing on into one more enemy beside the target, for 50% as much.                                                |
| Hummingbird Charm  | Plume + Plume       | +30% attack speed. Reaches 1 hex further.                                                                                                             |
| Moth Lantern       | Plume + Glowcap     | +15% attack speed, +20 ability power. Starts every fight with its mana bar 50% full.                                                                  |
| Quilted Vest       | Plume + Bark        | +15% attack speed, +20 armour and +20 ward. 20 attacks in every hundred slip past it.                                                                 |
| Honey Cake         | Plume + Chestnut    | +15% attack speed, +15% health. Its attacks heal it for 20% of the damage they do.                                                                    |
| Fairy Ring         | Glowcap + Glowcap   | +40 ability power. Every time it uses its ability, the ones after are 20 ability power stronger.                                                      |
| Lichen Locket      | Glowcap + Bark      | +20 ability power, +20 armour and +20 ward. When it uses its ability it shields itself for 15% of its health, for 4 seconds.                          |
| Stewpot            | Glowcap + Chestnut  | +20 ability power, +15% health. Every 3 seconds it serves whoever in the party is most hurt: 5% of their health back.                                 |
| Stump Shield       | Bark + Bark         | +40 armour and +40 ward. +1 draw. No attack lands hard on it, and stuns on it last a quarter as long.                                                 |
| Hollow Log         | Bark + Chestnut     | +20 armour and +20 ward, +15% health. Once a fight, when it drops under 40% health, it climbs inside: a shield worth 30% of its health for 5 seconds. |
| Winter Hoard       | Chestnut + Chestnut | +30% health. Regrows 2% of its health every second.                                                                                                   |

**Boons.** After room 2 and after each of the first two bosses: one of three, with one free redraw.
A charm is only offered for a kin the party owns one of, and never more than one charm in a three.
Each charm puts its emblem on the item bench, for one figure to hold.

| Boon                  | What it does                                                                                                     |
| --------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Deep Pockets          | Savings pay an acorn for every 5 held instead of every 10, and can reach 6 a room instead of 5.                  |
| A Regular             | The stallholder knows you: 1 more free rustle every room.                                                        |
| Quick Study           | Every room teaches 4 experience instead of 2.                                                                    |
| Windfall              | 10 acorns, now.                                                                                                  |
| A Basket On The Stump | Somebody left 2 item components for you. Nobody says who.                                                        |
| A Wider Stall         | The stall shows 6 figures instead of 5.                                                                          |
| Haggler               | The first figure you buy each room costs 2 acorns less.                                                          |
| Second Wind           | The first of your figures to fall each fight gets back up, once, with 40% of its health.                         |
| Head Start            | Your figures start every fight with 25 more mana.                                                                |
| An Extra Chair        | You may field 1 more figure than your level.                                                                     |
| Warm Blanket          | 4 resolve back now, and every room you lose costs 1 less.                                                        |
| Small Fry             | Your one- and two-acorn figures have 18% more health and attack.                                                 |
| Tidy Formation        | Figures that start in your front row have 25 more armour; figures that start in your back row attack 15% faster. |
| Coal On A String      | An emblem for one figure to hold: it is an Ember as well, and counts as one more Ember.                          |
| Pocket Moss           | An emblem for one figure to hold: it is a Moss as well, and counts as one more Moss.                             |
| Jar Of Fog            | An emblem for one figure to hold: it is a Mist as well, and counts as one more Mist.                             |
| A Small Hole          | An emblem for one figure to hold: it is a Burrow as well, and counts as one more Burrow.                         |
| Lucky Feather         | An emblem for one figure to hold: it is a Feather as well, and counts as one more Feather.                       |
| Roll Call Sheet       | An emblem for one figure to hold: it is a Crab as well, and counts as one more Crab.                             |
| Spare Hat             | An emblem for one figure to hold: it is a Gnome as well, and counts as one more Gnome.                           |

**Sparring.** A sparring room is fought against a party one of the regulars at the table brought
(`REGULARS` in `content/rooms.ts`: Greg, Vesta, Hodge, Crab #7, Orphion
and Moth, each one of the battler's own figures), or against the board another member fought
that room with. `sparParty(seed, room, trail)` makes a regular's up: a regular, a taste for one kin and one calling, a level and a number of acorns to have spent by that room, stars bought with what is left,
and items. It brings only what a member at its level could have found: figures of a cost the stall
offers at that level, as often as it offers them, and a second or third star only where the stall
offers that cost at least 12 or 30 times in a hundred. It gives back a `Party`, which is plain data (`isParty` checks one that has been stored
or sent) and is exactly what a fight takes.

A member's fight at a sparring room leaves the party it was decided from (side 0 of its setup) for
other members to meet there (`Done.keep`, at `boardSlot`: `board:<trail>:<room>`, the room's place
in `ROOMS`), the newest over the older. A run with the member's own figures leaves and meets its
boards apart (`own:<trail>:<room>`), with their levels; a board met on the main way never has a
level, nor a banner's member: one that holds one is not met. A guest's leaves nothing, and trouble and bosses keep
nothing. A `take` that moves the run on to a sparring room (`takenTo`: a lost last room is fought
again, and a run whose takings end it moves nowhere) asks Leaf for a board left there (`meets`),
and Leaf hands it one, picked by its dice, with the member's Leaf id, their name, and how many
members left one there (`Ctx.met`, `of`). The regular is one of that crowd: one draw from the room's
own stream (`opposition`) makes the foe the member's board `of` times in `of + 1`, and the regular's
otherwise, so the run's stream moves the same either way and the regular's party for a seed is
the one it always was. Only a board a member could have fielded is met (`boardMet`: one to nine of
the stall's own figures, as `isParty` reads them); anything else is the regular. Across the table
it is `{ who: <their name>, by: <their id>, title: "their board at this room" }`, with its figures
and fight boons, at plain might. A party with `by` is never a regular's, whatever its name
(`regularOf`). The same member may be met in several rooms, whatever the board's age or strength,
and beating one pays as beating a regular does.

**Trouble and bosses.** The forest's own figures are never on the stall. Each trouble room has two
plans and draws one.

| Trouble                 | Health | Attack | Trick                                                                                                                                                                                                                          |
| ----------------------- | ------ | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Gnat                    | 110    | 14     | None.                                                                                                                                                                                                                          |
| Bramble                 | 300    | 20     | Whoever attacks it up close takes 10 damage.                                                                                                                                                                                   |
| Wasp                    | 150    | 30     | Stings its target: 50 damage that no armour stops.                                                                                                                                                                             |
| Puddle                  | 480    | 18     | Splashes every enemy touching it: 40 magic damage, and they are 30% slower for 3 seconds.                                                                                                                                      |
| Toadstool               | 260    | 24     | When it falls it puffs spores: 70 magic damage to every enemy within two hexes.                                                                                                                                                |
| Gust                    | 240    | 22     | Blows its target back 2 hexes: 50 magic damage, and it is 30% slower for 2 seconds. Unless it is a Rock.                                                                                                                       |
| Magpie                  | 300    | 34     | Flies to your back row when the fight starts. Pecks its target for 90 physical damage, and half as much again if it is holding anything shiny.                                                                                 |
| Mud                     | 700    | 30     | Squelches: 60 magic damage to every enemy touching it, and they are stuck for 1 second.                                                                                                                                        |
| Counted Crab            | 380    | 30     | Starts the fight inside its shell: a shield of 120 that lasts until it is broken.                                                                                                                                              |
| Snag                    | 1500   | 52     | Whoever attacks it up close takes 12 damage. A Runner sprouts beside the nearest enemy, at most 3 at a time.                                                                                                                   |
| Swipe                   | 1950   | 72     | Swoops on whoever is holding the most shiny things: 230 physical damage, and they are stunned for 1.5 seconds.                                                                                                                 |
| The Crab Nobody Counted | 5400   | 130    | Starts inside a shell worth 800. Gets crabbier: +15% attack for the rest of the fight, and a pinch of 320 physical damage across a cone two hexes deep. At half health it calls the roll: 2 more crabs nobody counted turn up. |

**Trails.** Three difficulties of the same run: The Easy Way, The Brambly Way, The Long Way Round.
A later trail adds figures to the forest's plans, makes its bosses a little stronger, and gives the
sparring partners more to spend and more items. The rules do not change.

**Between runs** (`outside.ts`). A run pays Coins when it ends, however it ends: 16 for every room
won, 50 for every boss beaten, 120 for winning, and a quarter or a half more on the harder trails.
A whole raid on the first trail is 510. The almanac remembers which figures have been fielded and
taken to three stars, which items forged, which traits switched all the way on, which bosses beaten
and the furthest room met on each trail. None of it changes a fight or the stall: every figure open
can be offered to everyone from their first run (`available`). The next trail opens when the
last is cleared.

**What exists, when** (`content/releases.ts`, `content/catalog.ts`, `content/banners.ts`). The
figures come in releases, each opening at a moment of Leaf's clock; an era is how many are open.
A release is a patch (`content/patch.ts`, `content/releases/<id>.ts`): the figures, traits, items
and boons it brings, and field by field what it changes of those before it. A catalogue is what an
era has, the base and every patch open by then folded in order, and it is the only door to a
figure's, trait's, item's or boon's words and numbers (`figureIn`, `traitIn`, `traitNumber(cat,
...)`, `itemStats(cat, ...)` and the rest): no module exports a table of them. A fight reads its
setup's (`f.cat`), anything else the catalogue of what it holds (`catalogOf(run)`). The base's
tables are written where they always were (`figures.ts`, `traits.ts`, `items.ts`, `boons.ts`) and
read only by the base's patch. A number that changes on a date is a `change` in that date's patch.
`available(catalog, purpose)` is the only list of figures: what
a stall, a first pick, a regular, a carousel, a pull, the exchange or the almanac may draw from. A
table, a run, a sitting, a fight's setup and every view carry their era (`catalogOf`): Leaf sets it
from its clock before every command and at each of a sitting's deadlines, at the deadline's own
moment, and the page reads the era Leaf sent. A run moves into a new era with its next command;
what it drew before stays as drawn, and a fight is its setup's era's for ever. A release opened
while a banner is open (`joins: "next"`) joins the pulls with the next release that joins as it opens; either way a
banner's prizes are what its own release brought (`pullsEra` of its release's era). Several releases may open at
one moment (Groot Night, Penguin Month and Up The Tree, `ALL_OPEN`), so several banners are open at once, and each
closes as a release that brings nothing opens (`CLOSES`); an era two releases share a moment with is live at no
moment, and no banner is open in it.

**Two ways to set out.** `start` says which: with all figures (what everything above describes), or
with `own: true` the figures the member has pulled at the Grove. The first never reads anything a
member owns: not the stall, not the odds, not a number.

A run with the member's own figures writes down their roster as it starts (`run.own`, `Roster`):
each figure they have pulled and its level, copies pulled less one, 6 at most (`LEVELS`). Leaf tells
the table what was pulled as awards (`rosterOf`: `pull:figure:<id>` is the figure, and
`copies:figure:<id>:<n>` its nth copy; `pull:headliner:<banner>` and `copies:headliner:<banner>:<n>`
are that banner's member). The run keeps that roster to its end, whatever is pulled
meanwhile. A member who has pulled no figure is refused (`nothing_pulled`).

- The stall sells every one-acorn figure, and above one acorn only the figures in the roster
  (`stallPool`, through `available`), a banner's member among them. The odds by level are the table's, with the share of a cost the roster has nothing
  of going to the others (`stallOdds`). The opening pick is from the one-acorn figures.
- A level is 3% more health and attack, 18% at most, on that figure wherever it stands in the run;
  a one-acorn figure not pulled is level 0. It multiplies with stars and with what items add, and
  it is not a star. Each figure of a party carries its level (`Placed.level`, absent for 0), so a
  fight says the same thing every time it is played from its setup.
- Sparring partners, the forest and the bosses are as on the main way.
- It pays Coins as any run does, and is written nowhere else: not into the almanac, so it carves
  no trophy, moves no standing and opens no trail (a trail is open to it once the main way has
  opened it). Its log lines carry `own: true`, and add nothing to the Tally's counters.

`TableView.roster` is the roster a run would start with now, for the front page and the almanac.

## The expansion, release 1: Graid, Seqwawa, Greg fed by hand

The first release of `RAID-EXPANSION.md` (its section 7's first part), with the names of
`RAID-NAMES.md` for everyone in the game today but the crabs, who keep their numbers (Crab #7,
Crab #12, Crab #23, Crab #40, Crab #?? and Big Crab #??, and The Crab Nobody Counted): the regulars
sign as Greg, Vesta, Hodge, Crab #7, Orphion and Moth, and a party stored under an old name or boss
title, the crabs' names of the first days of release 1 (Nipper, Skip, Fuss, Barge, Miscount, Big
Miscount, Zero) too, still reads (`nowCalled` in `content/rooms.ts`). A crab's number is the tag on
its shell, in its picture and its lore line (`content/lore.ts`, which now has a line for every
figure and trait). The page says origin and class;
in code the traits keep their words (`kin`, `calling`), so stored runs and the wire read as before.

**Graid** (a kin, steps 2, 3, 5; `content/traits.ts`). A Graid figure carries `rises` from the
start of a fight. When it falls (`fight/enter.ts`, `graidFalls`) it is down for a moment: its `fall`
says `back`, the steps until it gets back up, and it still counts as standing meanwhile, so a side
whose last figure is a falling Graid has not lost. One second later it gets back up (`getUp`, the
same verb Second Wind and Seqwawa use) on its hex, or the nearest free open hex anywhere on the
board (`standOn`, beside where it fell when it can be), in its **true form**
(`content/graid.ts`), with 15% of its health (30% at five), and at five its mana bar at least half
full. At the first step only the first Graid figure of the side to fall does; from three on, every
Graid figure, once. With no free hex on the board it stays down. A true form has 10% more attack and
ability power and one change each: Real Worm's Under And Up also bites every other enemy
touching where it comes up; Real Moth covers the hexes two from its target, damage and dust;
Real Rock has 60 attack and attacks 0.6 times a second, grown by its stars and might and its
items (`Unit.grown`), still rooted; Real Greg pulls every enemy within 3 hexes of where he sits 1
hex nearer, nearest first, before the damage; Real Orphion gives the whole party 8% of its health
back. A figure carrying Graid with no true form, Party Finder's holder, gets back up as itself
(`form: "plain"`), once, with the step's share of health, and its card says so
(`fight/party-finder.test.ts`; every emblem's holder against its trait's sentence is
`fight/emblems.test.ts`).

**Seqwawa** (release 1's patch in `content/releases/`, id `seqwawa`): five acorns, on everyone's stall, Moss · Mender +
Rooted, 850 health, no attack, reach 4 (only so it sits in the back row: it never attacks). **Rooted**
(its own trait): it never moves or attacks, nothing pushes or pulls it (`spec.rooted`, as the
Rock's), and it gains 12 mana every second (`Unit.manaRate`, ticked with regrowth in `everySecond`;
Chorus can add to it). Its ability waits like a heal, while every friend is above 85% health
(`mind.ts`), unless a friend that fell in the last 3 seconds could be stood back up; then heals every
friend 140, 245 or 560 by its stars, and gets the last of its party to fall back up with 200, 350 or
800 health, if that one is still down, fell in the last 3 seconds and has somewhere to stand, never one
that was summoned (`lastFallen`: the last by the order the falls happened, `Unit.fallNo`, so of two on
one step the later). Ability power and Mender count in. Its mana
bar is 115, from 20. Its lore line is in `content/lore.ts`.

**Feeding Greg** (`feed.ts`). Greg no longer eats after a fight. `Piece.fed` (and `Placed.fed`) is
now what he has gained, in percent of his health: a figure from the bench given to a Greg on the
board or the bench adds 2% for each acorn of its price, its cost times its copies (a two-star of
one-acorn figures is 3, so 6%, whatever was paid for them: one a boon gave free feeds at its price too), up to 40%. The figure is gone, what it held goes to the rack, and no acorns come
back. Copies of Greg merging into a star keep the sum, up to 40%; selling him loses it. A table kept
before version 5 (version 4 is the Wilds' wing), or a sitting before version 2, kept meals of 3%; it is read as meals × 3 (`save.ts`,
`checkRun(v, old, meals)`), capped at 40 by `settle`; so is every Greg in the run's parties (who waits in the
room, the last fight's sides, the fight being fought) and on a seat's shown board (`partyAsShare`). Boards Leaf kept for sparring are not versioned:
an old board's Greg reads his meals as percent, a little weaker, until it is replaced.

**Moss and Mender at 2, 3, 4.** Moss regrows 1.2%, 2%, 3% a second. Mender counts for 20%, 30%,
35%; at four, a Mender's healing past a friend's full health becomes a shield (`overflow` in
`core.ts`) for 4 seconds, topping the friend's shields up to 15% of their health at most.

**What the bot does.** It feeds Greg whatever it would otherwise sell while he can still eat
(`sellSpare`), keeps Seqwawa off the front row (`formation.ts`: never the sturdiest stand-in for a
missing front line), and values Graid as a trait like any other. `fondOf("graid")` is a habit, and
the regulars may like Graid.

### What the page reads

- **Forms in the fight.** Every unit has `form`, `"plain"` or `"true"`. It changes only by getting
  back up: the `rise` event carries it.
- **`rise`**: `{ t: "rise", id, hp, why, form, cell }`. `why` is `"wind"` (Second Wind: it never fell,
  it stays on its hex), `"graid"` (a moment after its `fall`, in its true form when it has one) or
  `"seqwawa"` (No GG Left Behind). `hp` is what it has now, `cell` where it stands. Seqwawa's cast lists
  the risen figure among its `targets` and its hex among its `cells`.
- **`fall`** may carry `back`: the steps until a Graid figure gets back up. Meanwhile `alive` is false
  and it stands nowhere.
- **The pull** is a `leap` with `why: "pull"`, one hex nearer the puller, as Crab #40's was; a rooted
  figure (the Rock, Seqwawa) is never pulled or knocked back. Real Greg's pulls come after his own
  `leap` and before his `hit`s.
- **The feed command**: `{ do: "feed", from: Spot, to: Spot }`, with `slot: "endless"` for the endless
  run, and accepted from a seat at a live table. It draws nothing, so a page may `predict` it, and
  `mealFor(run, from, to)` says what a meal would add (or why not) before it is sent. Its answer is one
  note, `{ t: "fed", piece, fed, gained, ate, kind, stars, from, items }`: Greg's number and what he has
  now, what this meal added, and the figure eaten (its number, kind, stars, where on the bench it was,
  and the items that went to the rack). Refusals, besides planning's own: `not_from_bench` ("Greg only
  eats from the bench."), `nobody_there`, `no_such_place`, `not_greg` ("Only Greg eats."),
  `greg_on_greg` ("Greg does not eat Greg."), `greg_full` ("Greg is full.").
- **True forms and lore**: `TRUE_FORMS` (Real Worm, Real Moth, Real Rock, Real Greg, Real Orphion),
  `formText(kind)` and `LORE` from the package's index.

## Endless runs (`endless.ts`, `depths.ts`, `content/endless.ts`)

A table keeps a second run beside the run in hand: the endless run. Each is picked up and put down
on its own. `{ do: "start", course: way }` sets out on one (an endless run in hand is put down
first, as walking home, once it has fought a room), and every command for a run acts on the endless
run when it says `slot: "endless"`. What older pages send is still read the same:
`{ do: "endless", way }` and `endless: true`. It is the fair game on the first trail: the 28 figures, nothing owned.

- **Rooms.** The fifteen of the first trail, and after them the fifteen again (`CYCLE`), the same
  kinds in the same order, for ever (`roomAt`). An endless run has no last room (`lastRoom`): winning
  the fifteenth moves it on, and only resolve ends it.
- **The forest** after room 15 is the trail's own party for that place, 5% stronger in health,
  attack and ability for each room past the fifteenth, compounding (`grownAt`, a party's `might`, at
  most 1000).
- **Chairs.** Each boss beaten after room 15 lets one more figure be fielded, 3 at most (`chairsOf`,
  in `fieldCap`): 9, 10, then 11 for a party at the top level, and one more with An Extra Chair.
- **Regulars** after room 15 field the top level and a chair for each boss on the way, and have
  spent 35 acorns in room 16 and 10 more for every room after it, with 4 components and 1 more a
  room (`sparAt`). Down there they may star any figure (`SparStrength.anyStars`): a member that
  deep has seen the stall often enough to find the copies.
- **The two ways** (`EndlessWay`). In the Wilds every sparring room is a regular's. In the Deep Woods
  a sparring room from room 16 on (`ENDLESS.heldFrom`) is held by the member who won it last this
  week (`isHeld`, Leaf's slot `heldSlot`: `deep:<room>`): a `take` into it meets their board as they
  won with it, chairs and all, under their name, the member's own when they hold it; a regular while
  nobody does. Winning it leaves the board that won (`Kept.held`), and Leaf tells the member it was
  taken from. A week starts on Monday at 00:00 UTC; a room held last week is held by nobody.
- **Depths.** The deepest room won in each way, counting from 1, is kept for all time
  (`Almanac.deepest`) and for the week (`Table.week`, `weekAt`); each new deepest is left for that
  way's boards (`depthSlot`: `depth:<way>:ever`, `depth:<way>:week`). A guest's are written down and
  nothing is left.
- **Coins.** Rooms 1 to 15 pay as a first-trail run pays, and a run that won the fifteenth is paid the
  win (`paidFor`); nothing after it pays, nor does a boss beaten after it. It pays under its own number
  (`endless:<n>`, `Table.ventures`), and is written into nothing else of the almanac: no trophy, no
  trail opened, no standing. Its log lines and fight records carry its way.

## The Wilds' rules (`room.ts`, `wilds.ts`, `wing.ts`, `fight/rules.ts`, `content/rules.ts`, `content/wilds.ts`)

After the boss in room 5 of the Wilds, and after every boss after it, won or lost, a pick of two
rules waits ahead of the boss's components (`rulePicks`, a `Choice` of kind `rule`), drawn from the
run's stream, never the rule just played, so never the same two twice in a row. The rule picked holds
for the next five rooms, a wing (`Run.wing`): rooms 6 to 10, 11 to 15, and so on. Both parties play
by it. The Deep Woods and the trails have none. Each rule is a row (`ROOM_RULES`): its name, its
sentence, what it draws for a room, and what it sets in a fight (`FightRules`: seats closed, seats
closed only for sitting down, the furthest an attack reaches, when dusk falls, the extra attack of a
figure alone). Two rules in force at once would be bound (`bind`): closed seats together, the lower
reach and dusk, the extra attack added.

- **Stumps.** 3 seats are stumps, the same on both halves, drawn anew every room (`Wing.stumps`):
  nobody stands on them or walks through them all fight long.
- **Narrow Table.** The outside columns are closed all fight long: the board is 5 across.
- **Long Table.** Both front rows are closed while the parties sit down, and open once the fight is on.
- **Fog.** No attack reaches further than 2 hexes (abilities reach as they do).
- **Early Dusk.** Dusk falls after 12 seconds, not 30.
- **Elbow Room.** A figure that sits down with no friend touching it has 30% more attack (its
  fight's opening says so, as a boost).

The room a run is in is one value (`roomOf`, the only reader of the wing): its kind, its rules and
what they set, the rules named, the forest's might, the chairs and the picks it leaves. A closed seat
(`closedNow`) takes nobody: a move onto one is refused (`closed_hex`); formation
(`arrange`) and so the regulars and the bot seat round them; the forest's plans move anyone on one to
the nearest open seat on its half (`seatOpen`); and when a wing starts, or under Stumps each room,
the member's figures on one move to the nearest open seat (with none, the bench), each saying so
(`shifted`). A fight is set up with what its room sets, apart from plain (`FightSetup.rules`), and
the rules named for the page (`FightSetup.named`); it is played by those numbers and never by a
rule's id, and in it a closed hex holds `CLOSED` in `Fight.taken`. A fight kept with its rule by id
(a table before version 7) is read as that rule's row. The bot picks Fog when more of its board fights up close than from 3 hexes or more,
Long Table the other way round, and otherwise the first card. A run kept before rules (a table of
version 3) has none, and picks at its next boss; a rule an update takes out is none, and the run
picks again for the rest of its wing (`pickAgain`).

## Chance

Every draw a run makes comes from its stream (`run.rng`, core's `rng.ts`): the first picks, the stall, who
waits in each room (a trouble plan, or a regular's party), the components and boons on offer, each
fight's seed. `run.seed` is only where the stream started (the bot's own habits are drawn from it).
At Leaf's table there is a stream of the table's own too, from which each new run's seed is drawn,
and Leaf's dice for each command (`Ctx.seed`) are stirred into both before the command draws
anything, so nothing a command draws can be worked out beforehand from what the player has seen.

## The table, as Leaf plays it (`game.ts`)

`RAID` is the game's `Game` (`packages/core/src/play.ts`), for Leaf's play service. Its state, the
`Table`, is the run in hand (or none), the almanac, the looks (`content/looks.ts`: the place the table stands, the cloth, the lantern, the bases), the trail picked
on the front page, the number of runs begun, and the table's stream. One command for each thing a
player does (`RaidCommand`): `start` (a run on a trail, with all figures or with `own` the member's own; a run in hand is put down first, as walking
home, once it has fought a room), `trail` (pick the trail to set out on next), `look` (put an owned look on the table;
a look is owned when bought with `buyLook`, or won as a pull's prize: `advance` adds each
`pull:look:<id>` among the player's awards to the looks owned, and takes no Leaf),
`choose`, `redraw`, `buy`, `sell`, `move`, `bench`, `rustle`, `hold`, `xp`, `give`, `forge` (two
components on the rack, `{ do: "forge", item, with }`: the item is made at `item`'s place), `fight`
(boards locked, the fight decided; its note carries both boards, the seed and the outcome), `take`
and `abandon`. A run that has fought no room yet is never put down: `start` and `abandon` then leave
it as it is, drawing, paying and logging nothing, so that an opening cannot be drawn again for free.
Each command of a run is one spec in `command.ts`'s `COMMANDS`: how it is read off the wire, whose
it is at a live table (`whose`: the member's to plan with, or the clock's), whether the page may do
it at once (`draws: false`), and what it does to the run. Leaf's table, a seat, the page's
predictions, the bot's hands (`Hands`) and `planCommands` all do a command by its spec, so a command
cannot be missing from one of them. The table's own commands, and a sitting's, are two more small
tables of the same shape (`game.ts`, `sitting/commands.ts`).
A refusal is a code (`REFUSALS` in `run.ts`, `TABLE_REFUSALS`), and `refusalText`
gives the sentence the page shows.

A run that ends (won, lost, or walked home from) is written into the almanac and let go of, and
pays its Coins as one change keyed `run:<number>`. Commands log `raid_started` (trail), `raid_room`
(room, kind, won, resolve left, the fight's seconds, and `met`, the member's Leaf id, for a room
fought against another member's board) and `raid_ended` (trail, rooms won, how it ended, Coins
paid); and every `fight` logs `raid_fight`, the fight's record (`fightRecord`, `fought.ts`: the
run, way, trail, room, who was across, result, margin, seconds, resolve after, level, acorns, and
both parties as they fought), which Leaf keeps for the staff apart from the rest (`readFight`
reads one back).

A member's `fight` at a sparring room keeps the board it was decided from for other members
(`Done.keep`), and a `take` into a sparring room meets another member's (`RAID.meets`, `Ctx.met`):
see Sparring above. Leaf keeps the boards and picks one; the rules only leave one and check the one
they are handed.

What the page is shown (`TableView`) is the table without its streams, the run's seed, or what the
picks waiting behind the first will offer. `readView` and `readNotes` (`wire.ts`) read what Leaf
sends back into these types, field by field. `predict` works out on the page's copy the commands
that draw nothing (their spec's `draws: false`: moving, benching, selling, handing over, forging on the rack, holding the stall, buying, experience), exactly
as Leaf will; `planCommands` has the bot plan a room on the page's copy and gives back the commands
it would send. `encodeTable` and `decodeTable` are the table as Leaf stores it.

## A sitting: eight at once, on Leaf's clock (`sitting/`)

A sitting is The Little Raid played by up to eight together (the design calls it a live table;
`Table` above is the solo one). Every seat is a `Run` going through the same fifteen rooms by the
run's own rules; the sitting adds the clock, who fights whom, the carousel, and who is out and in
what place. It is plain data, and nothing in the folder reads a clock or draws from anywhere but
the sitting's stream and each seat's run's.

**The state** (`sitting.ts`). `Sitting`: its stream (`rng`), who opened it (`by`, a Leaf id), the
room (counting from 0; past the fifteenth they are sparring rooms), the `stage`, the `seats` (none
while open, eight from the start), the `pairs` of the sparring room in hand or the last one (home,
the lower seat, first), the `odd` one out and the seat whose board it copies, and what is `owed`. A
`Seat` is whose it is (`Who`: a member's Leaf id and name, or a regular, which is one of the 28
figures with a trait it is fond of), its `run`, its board as it was at the last lock (`shown`,
signed with its name and a member's id), and its `place` once out (1 the winner).

**The stages and their clocks.** Each stage but `over` has the moment it ends (`until`, Leaf's
milliseconds). The numbers are `CLOCK`.

| Stage      | What happens                                                         | Ends after                                                                                |
| ---------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `open`     | members sit (`sat`, in order); its starter (`by`) may start it       | one alone: 30 minutes, closing it; two or more: 60 s from the second sitting, starting it |
| `carousel` | the ring; seats let in by `turns`, the first `open` of them may take | the first: 12 s; later: 5 s a pair, 8 s the last                                          |
| `plan`     | everyone plans the room                                              | 30 s for rooms 1 to 5, 35 s after                                                         |
| `fight`    | boards locked, every fight decided, being watched                    | the longest fight, and 4 s                                                                |
| `over`     | `ended` is the moment it ended                                       |                                                                                           |

While no member is still in, every wait is 0 (`later`): the regulars play straight to the end.

**The functions, and what each promises.**

- `advance(sitting, now)` (`clock.ts`) does every deadline that has passed, in order, each at its
  own moment, and nothing else. Brought to a moment in one call or through any moments on the way,
  a sitting is the same, byte for byte. It never changes the sitting given, and gives it back as it
  is when nothing was due.
- `openSitting(call)` makes one, open, with its opener sat. `command(sitting, c, call)`
  (`commands.ts`) brings the sitting to `call.now`, stirs Leaf's dice for the call (`call.seed`)
  into its stream (and into the caller's run for a run command) before anything is drawn, then does
  the command or refuses it with a code and a sentence (`SITTING_REFUSALS`, or the run's own
  `REFUSALS`). Refused, the sitting it gives back is only brought to the moment. The commands
  (`SittingCommand`, read off the wire by `readCommand`): `sit` (the second starts the countdown, which more sitting never moves; the eighth starts it); `leave`
  (before the start the seat is free again, and the next to have sat becomes the opener; after it
  the seat is out, in the last place among those in; one left alone has no countdown); `start` (the starter only; regulars take the
  empty seats); `pick` (an offer of the carousel's ring); and the run's own planning commands
  (those whose spec says `whose: "plan"`), done to the caller's seat by `command.ts`'s `act`, in planning only. `fight`, `take`, setting out and walking
  home are the clock's. That a member is at one sitting at a time is Leaf's to keep.
- `mindAway(sitting, away, now)` (`lobby.ts`): the one part of an open sitting that needs Leaf's
  word, who is there (`Away`: whose page hears Leaf). Its starter away `CLOCK.away`, the next member
  there in seat order starts it; away `CLOCK.alone` with nobody else sat, it closes. Leaf minds the
  open sittings by it on its own timer, never in a read or a command.
- `sittingView(sitting, viewer)` (`view.ts`): the stage and when it ends, the room and its kind,
  every seat's name, resolve, level, streak, place, whom it faces in a sparring room, its board as
  last locked, and while the fights are watched the setup of the fight it is in (`sideOf` says which
  side is a seat's own); and the viewer's seat and run as `runView` shows a run (no stream, no pick
  not yet offered). Somebody not seated gets the same with `you` and `run` null. `predict(view, c)`
  is `game.ts`'s `predict` for a seat: the same commands, and the stage's refusal first.
- `owed`: when a member's seat goes out or the sitting ends, its run's own payout (`payout`), under
  `seat:<n>`. `paidOff(sitting, keys)` takes off what Leaf has paid. A regular is owed nothing.
  Paying within what a member may still earn is Leaf's.
- `encodeSitting` and `decodeSitting` (`keep.ts`): as a run is read back, the shape first (each
  run by `checkRun`), then whether the parts agree (eight seats once started, nobody twice, each
  place once, a seat out exactly when its run is over, every run in where the stage is, a winner
  once over); anything else is null.

**How it plays.**

- **Starting.** Members take the first seats in the order they sat; the rest are regulars, drawn
  from all 28 figures, no two alike, each fond of one of its own traits. Every seat's run is a new
  one on the first trail.
- **The carousel.** Before room 1, and after each of the first two bosses. Nine figures stand in
  the ring (`CAROUSELS`): nine one-acorn figures; then five of two acorns and four of three; then
  three of three, four of four and two of five; no figure twice while its cost has others. Each
  holds a component, dealt from two of each. The first is open to everyone at once, and its figure
  is who a seat sets out with, in the middle of the front row: it settles the run's own first pick.
  The regulars wait for the members there, and take theirs by the dice when it ends. The later ones let seats in two at a time by `turns`: lowest resolve first, the lower seat among
  equals. A regular takes one by the dice as its turn opens; whoever has taken none when it ends
  gets one of what is left, by the dice. A figure taken later goes to the bench holding its
  component; with a full bench it joins only if it makes three of a kind (as buying does), and
  otherwise is sold on the spot: its price in acorns, and its component on the item bench.
- **Planning.** Laid out from the sitting's stream: in the forest's rooms one plan of the room,
  the same for everyone, each on their own board; in a sparring room the pairs, and each seat's
  `foe` is the board its opponent last locked.
- **The lock.** The regulars plan as the bot does (`planRoom` with `fondOf` their trait: the
  sensible habit with a liking, nothing cleverer). Every seat's waiting picks take their first
  option, and a seat with nobody on the board puts the first from its bench up. Every board becomes
  what the seat shows. Each fight is `{ seed, sides }` with a seed from the sitting's stream,
  decided once, and written into the run as the fight it is fighting.
- **A pair's fight** is one fight: side 0 the home seat's board, side 1 the away seat's. The home
  run keeps how it came out; the away run keeps the same setup, and the outcome turned to its side
  (`sided`: a win is a loss, who is left standing changes places), so that each run's own
  `takeTakings` costs it what a lost room costs, from the same fight, and a draw costs both. The
  page plays the fight from the setup, and gives `playsAsKept` the outcome turned back.
- **The odd one out** fights a copy of another seat's board (one still in, by the dice); only its
  own run is touched. Somebody whose opponent leaves during planning fights that seat's last board
  in the same way.
- **The takings.** Every seat's run takes its takings by the run's own rules: resolve, acorns,
  streaks, experience, picks and the stall's next offer. Whoever is at 0 is out.
- **Health (versus).** As Teamfight Tactics has it (`VERSUS` in `content/rooms.ts`): every seat
  starts at 100, and a room not won, lost or drawn, costs its stage's damage and 1 more for each
  enemy still standing, whatever its stars, with no most and never less than 1. Warm Blanket takes
  1 off. The page numbers a table's rounds by stage, a wing each ("2-4"), so each wing takes its own
  stage's damage; after room fifteen every five sparring rooms are the next stage. The stage is
  counted by the rooms a run has fought, as every seat fights every room.

  | Rooms | TFT stage | Damage |
  | ----- | --------- | ------ |
  | 1-5   | 1         | 0      |
  | 6-10  | 2         | 2      |
  | 11-15 | 3         | 6      |
  | 16-20 | 4         | 7      |
  | 21-25 | 5         | 10     |
  | 26-30 | 6         | 12     |
  | 31-35 | 7         | 17     |
  | 36 on | 8         | 150    |

  A sitting kept before versus's health (before version 9) reads with each seat's health in the
  same share of 100 (`scaledUp`: 7 of 20 is 35).

- **Places.** Those out in the same room are placed below everyone still in, by the resolve they
  had before it, then by seat. When one seat is left in (or none), the sitting is over: the last in
  is first, and its run is won.
- **After room fifteen** sparring rooms go on. The run stays in its last room by its own count
  (`takeTakings` with `more`: the last room won does not end it), so acorns, streaks, experience
  and the stall go on as after any room; there is no component to pick and no boon; and a room not
  won costs versus's damage for its stage. Rooms won after the fifteenth add nothing to the payout,
  which counts each room once.

## What is where

| File                   | What it holds                                                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `content/figures.ts`   | The base's figures, the forest's trouble and bosses, and the summoned: names, numbers, ability sentences, quips                |
| `content/graid.ts`     | Graid's true forms: names, the one change each, their numbers                                                                  |
| `content/lore.ts`      | Lore lines for the almanac: the expansion's so far                                                                             |
| `content/members.ts`   | The banners' members: for each pull banner, a figure that is a guild member                                                    |
| `content/releases.ts`  | The releases, each at a moment of Leaf's clock, and the era (how many are open) at a moment                                    |
| `content/catalog.ts`   | What each era has, the patches folded, and `available`: the only list of figures for a draw, the pulls and the almanac         |
| `content/patch.ts`     | What a release's patch is, and how one era's kind of thing folds into the next                                                 |
| `content/releases/`    | Each release's patch: the base (its tables are the files below) release 1 (Seqwawa, Graid, Moss and Mender 2/3/4), `gaz-stall` |
| `content/banners.ts`   | The pull banners: the release each opens with, its dates, its headliner                                                        |
| `content/traits.ts`    | Kins and callings, the base's steps, sentences and numbers, and reading them from a catalogue                                  |
| `content/items.ts`     | The base's components, finished items and emblems; what forges into what and how a figure holds them, by a catalogue           |
| `content/boons.ts`     | The base's boons, and reading them from a catalogue                                                                            |
| `content/rooms.ts`     | Acorns, levels, stall odds, the fight's clock, the fifteen rooms and their plans, sparring strength, trails, regulars          |
| `content/keepsakes.ts` | The payout                                                                                                                     |
| `content/advice.ts`    | What kind of fighter each calling makes and where it stands, and three finished items that suit each figure                    |
| `hex.ts`               | The board: cells and seats, distance, neighbours, lines, cones, rings, finding a way round                                     |
| `party.ts`             | A party as plain data, and trait counting                                                                                      |
| `fight/types.ts`       | What a figure in a fight looks like, and the events a step gives back                                                          |
| `fight/clock.ts`       | The fight's clock and notebook: steps, `emit`, `later`                                                                         |
| `fight/core.ts`        | The verbs: hurt, heal, shield, stun, slow, burn, taunt, hide, leap, knock back                                                 |
| `fight/enter.ts`       | Coming into a fight: sitting down, summoned, getting back up (Second Wind, Graid, Seqwawa)                                     |
| `fight/switch.ts`      | Traits switching on as the parties sit down, one entry a trait                                                                 |
| `fight/cast.ts`        | An ability said out loud (`cast`), and the shapes of hexes it covers                                                           |
| `fight/moves.ts`       | The verbs that move figures or take time: throw, dash, pull, zone, channel, telegraph                                          |
| `fight/mind.ts`        | How a figure thinks: who it goes for, what is already on its way, when a heal or an area ability is worth using                |
| `fight/abilities.ts`   | Each ability, written with those verbs                                                                                         |
| `fight/engine.ts`      | Seating, items switching on, the clock, the end                                                                                |
| `formation.ts`         | A plain way of seating a party, used by the bot and the sparring partners                                                      |
| `spar.ts`              | The regulars' parties for sparring                                                                                             |
| `foe.ts`               | Who waits in a room: the forest's trouble, a regular's party, or another member's board                                        |
| `run.ts`               | The run and every action on it                                                                                                 |
| `feed.ts`              | Feeding Greg a figure from the bench                                                                                           |
| `rack.ts`              | Two components forged on the rack                                                                                              |
| `save.ts`              | A run read back from plain data: shape first, then today's numbers                                                             |
| `outside.ts`           | Payout, almanac, trails                                                                                                        |
| `content/looks.ts`     | How the table may look: cloths, lanterns, bases                                                                                |
| `game.ts`              | The table as Leaf plays it: state, what the page is shown, predictions                                                         |
| `command.ts`           | Everything a player can do at the table: one spec a command of a run (`COMMANDS`), and reading one off the wire                |
| `endless.ts`           | Endless runs: the rooms after the fifteenth, the forest growing, chairs, regulars by depth, the Deep Woods' held rooms         |
| `depths.ts`            | How deep endless runs go: the deepest rooms ever and this week, what a won room leaves, what one is paid for                   |
| `content/endless.ts`   | The endless runs' numbers: growth, chairs, the first held room, regulars after room 15, the rooms that come round              |
| `wilds.ts`             | The Wilds' rules in a run: the pick after a boss, taking a rule, each room laid out under it                                   |
| `room.ts`              | The room a run is in (`roomOf`): its kind, what binds it, the forest's might, the chairs, the picks it leaves                  |
| `wing.ts`              | The rule picked for a wing, which rooms a wing is, the nearest open seat                                                       |
| `fight/rules.ts`       | What binds a fight, played: closed hexes, the furthest an attack reaches, dusk, a figure alone                                 |
| `content/rules.ts`     | Each rule a room may be played under as a row: its words, what it draws and what it sets; `bind`                               |
| `content/wilds.ts`     | The Wilds' rules: their ids and numbers                                                                                        |
| `wire.ts`              | Reading Leaf's view and notes back                                                                                             |
| `sitting/`             | Eight at once on Leaf's clock: the state, the clock, the carousel, commands, what a page is shown, storing it                  |
| `tally.ts`             | What every figure did in a fight, read from its events                                                                         |
| `fought.ts`            | A fight's record, as Leaf keeps it for the staff, and the margin it was won or lost by                                         |
| `rates.ts`             | How often fights are won, beside the same rooms, for the reports                                                               |
| `bot.ts`               | A player with habits                                                                                                           |
| `index.ts`             | Everything a screen needs, in one place                                                                                        |
| `testkit.ts`           | Helpers for the tests only                                                                                                     |

Tuning the game is editing the files in `content/`. The sentences shown to players are built from
the same numbers the fight reads (`abilityText`, `traitText`, `itemText`, `boonText`), so a changed
number changes its sentence with it. Every ability, trait step, item and boon is said twice: the
sentence in the guild's voice, which the almanac shows, and a short form for the cards on the table
(`abilityShort`, `traitShort`, `itemShort`, `boonShort`): effects and numbers only, a fragment or two
of at most 48 characters ("Shield 210 for 4s. 70 physical to adjacent enemies."). A test holds every
short form to that, and to using only numbers its long sentence has for the same stars.

`content/advice.ts` is read by the cards only. Each calling has a role and its draw if it has one, and
each figure a place: the furthest row back from which its reach meets the enemy's front line
(`placeOf`, `standRow` in `hex.ts`), so a figure of reach 1 is for the front row, 2 the second row
and 4 or more the back row; a Sneak leaps ("Tank · front row · draws fire", "Caster · back row",
"Assassin · leaps to the enemy back row · avoids fire"). The bot and the regulars seat their
figures in the same rows (`formation.ts`);
a figure's draw has a name and a tip for its chip (`drawName`, `drawTip`); and each figure has three
finished items that suit it,
chosen by its calling first (tanks Bark and Chestnut, fighters and assassins Thorn with Chestnut or
Plume, ranged Thorn and Plume, casters and healers Glowcap) and then by its ability.

## Driving it from a screen

A run is a plain object. Every action takes it, and either changes it and gives back
`{ ok: true, notes }` or leaves it alone and gives back `{ ok: false, code, why }`, a code and a
sentence to show the player. Notes say what happened, in order, naming figures by their own number in the run
(`piece`), so a screen can animate each one: `bought`, `merged`, `sold`, `moved`, `rustled`,
`level`, `gave`, `made`, `acorns`, `resolve`, `choice`, `room`, `over` and so on (see `Note` in `run.ts`).

```ts
import * as raid from "@sequoia-leaf/raid";

let almanac = raid.newAlmanac();
const run = raid.startRun(seed, { trail: 0 });

// Where the run stands is one value, run.stage: planning (with the picks waiting, the first up),
// fighting (with the fight Leaf decided), or over (and how). While a pick waits (raid.picksOf(run)),
// nothing else is allowed until it is settled.
raid.choose(run, 1);

// Planning. Read the run to draw it: run.stall, run.bench, run.board, run.items, run.acorns,
// run.foe (who is waiting), raid.traitsNow(run), raid.priceOf(run, i), raid.fieldCap(run).
const bought = raid.buy(run, 0);
if (!bought.ok) say(bought.why); // "Not enough acorns."
raid.move(run, { on: "bench", at: 0 }, { on: "board", at: 3 });
raid.giveItem(run, 0, { on: "board", at: 3 });

// The fight. beginFight decides it and hands over the setup; the screen plays it at its own pace.
const begun = raid.beginFight(run);
if (begun.ok) {
  const fight = raid.openFight(begun.setup);
  play(fight.opening); // traits switching on, summons, leaps
  while (!fight.over) {
    const events = raid.stepFight(fight); // one twentieth of a second
    play(events); // and read fight.units for where everyone is, health, mana, shields
    await nextStep();
  }
}
// The takings, paid from the fight as it was decided, so this may be called at any time after
// beginFight: that is all "skip" is.
const taken = raid.takeTakings(run);

if (run.stage.phase === "over") {
  const summary = raid.summariseRun(run);
  const paid = raid.payout(summary); // Coins
  const recorded = raid.recordRun(almanac, summary); // .news says what is new
  almanac = recorded.almanac;
}
```

**What a fight gives a renderer.** `fight.units` is everyone who has been in the fight, by `id`:
`kind`, `side`, `stars`, `cell`, `alive`, `hp`, `maxHp`, `shield`, `mana`, `manaFull`, `items`, `form`, and
the times each status runs until (`stunUntil` and the like, in steps, against `fight.tick`). The
events of a step (`FightEvent` in `fight/types.ts`) are plain objects:

- `move` (from, to, how many steps it takes), `leap` (a Sneak's opening leap, an ability, being
  knocked back, a dash, or being pulled)
- `swing` (an attack up close; its `hit` follows), `shot` (something thrown: from, to, steps in the
  air, whether it is an attack or part of an ability)
- `hit` (who, by whom, how much, how much of it a shield took, what it was before armour, ward and
  bracing, physical, magic or true, where it came from, whether it landed hard, health and shield
  after), `slip`
- `cast` (whose ability, its name and shape, the hexes it covers, who it is aimed at, steps before
  it lands). An ability that spreads out from its owner names every hex it reaches, its own first;
  a Toadstool's spores are said as a `cast` too, straight after its `fall`. A channelled one says how
  many pulses it lands in and how many steps apart (`pulses`, `every`); each pulse is its own `hit` or
  `heal`
- `zone` (hexes becoming somebody's slime, puddle or dust for some steps, and no longer),
  `telegraph` (the hexes an ability will land on, and in how many steps)
- `heal`, `shield`, `status` (on and off), `boost`, `item` (an item doing its trick)
- `fall` (with `back` for a Graid figure that will get back up), `rise` (Second Wind, Graid or
  Seqwawa: why, health, form and hex), `summon`, `trait`, `dusk`, `end`

Headless Chromium draws about a frame a second, so a screen should keep its own handle for stepping
by hand; the fight needs nothing for that, since it only moves when `stepFight` is called.

**The tally.** `tally(events, ids)` reads a fight's events (the opening and the steps so far, or a
whole fight's) and gives back, for every figure, the damage it dealt as physical, magic and true;
the health it lost and what was kept off it (turned away by armour, ward and bracing, or soaked by
a shield); the health and shields it gave, to others or itself; how many it felled; and whether it
still stands. What a summoned figure did counts for whoever summoned it, so a Glorplet has no entry
of its own. `partsOf(did, "damage" | "tanked" | "healing")` gives the parts a bar is drawn in.

**Reading it back.** A run is kept as the plain data it is. `checkRun(v)` reads it back in two
layers: first the shape (figures, items and boons the content has, numbers that are numbers, parts
that agree), refusing anything else with a reason; then today's numbers, refusing nothing: xp past a
step makes its levels, the stall and the bench are today's size, a figure holds what one may hold
now and the rest goes to the item bench, and what the run drew and no longer reads is laid out
afresh (`layOutAfresh`). A run kept by an older game is brought up to date as it is read: a field it
did not keep yet gets what a new run starts with, a charm taken when charms counted for their kin
gets its emblem on the item bench (once), and a stored party's old `charms` is let be. A table of
version 1 kept where its run stood as a phase, the picks, two flags and the fight beside them; it
reads as one `stage`. A table before version 5 (a sitting before version 2) kept Greg's meals,
which read as 3% each. A fight in progress keeps its setup and the outcome Leaf decided, read as it
was kept. The last fight fought is kept as its setup (`run.last`), so it can be played again to be
looked back on. `stored/` holds tables as Leaf stores them, frozen; `stored.test.ts` fails if a
change stops one reading.

## Trying the numbers

`review/endless.ts` plays endless runs: `bun review/endless.ts 100 wilds`, or `deep` (the runs one
after another, every sparring room won held for the next; `week=<n>` lets the holders go every n
runs, `heldFrom=<room>` and `keep=<n>` try other rules). 100 runs a habit, the bots leveling to the
top and saving after room 15; where the runs that got past room 15 ended, the first guess (regulars
spending 70 and 9 a room, 6 components and one every 3 rooms) beside the numbers now:

| Way        | Habit                       | Past room 15 | Median end, first guess / now | Mean end, first guess / now |
| ---------- | --------------------------- | ------------ | ----------------------------- | --------------------------- |
| The Wilds  | sensible                    | 52%          | 19 / 23                       | 20.7 / 23.0                 |
|            | best (Sneak, Sage, Feather) | 51-64%       | 19-21 / 26                    | 21.9-25.2 / 26.5-31.3       |
|            | everyone                    | 45%          | 19 / 23                       | 21.3 / 25.1                 |
| Deep Woods | everyone, 150 runs a week   | 46%          | 19                            | 20.7                        |

Rooms 1 to 15 are the first trail's, so about half of the sensible bot's runs end before room 16
whatever the endless numbers are. After room 15, fights of 9 to 12 a side last 10 to 15 seconds on
average, dusk falls in 2 to 5% and none is a draw; fights are won as often with 3 traits switched on
as with 11. In the Deep Woods held boards are won 24% of the time and regulars 63%. Held from room
3, as first designed, the early rooms filled with the week's luckiest boards and the median run
ended in room 8 (in room 9 with the last three winners kept and one met by the dice).

`review/wilds.ts` holds each of the Wilds' rules against a plain wing: `bun review/wilds.ts 150`. Each
bot plays the Wilds to room 40 at most, picking rules by its own plain rule, and wherever a rule is
picked the wing after it is played seven times more from that moment, under each rule and under
none. At 150 runs for each of 14 habits (6,354 wings), rooms won in a wing under each rule against the
plain wing, in points, the widest for any habit: Stumps -3 to +2, Narrow Table -2 to +1, Long Table
-3 to +4, Fog -5 to +2, Early Dusk -4 to +1, Elbow Room -4 to +1. Each rule is the better of the two
offered 47% to 52% of the time. With eleven a side, Early Dusk ends 58% of the bots' fights in dusk
(3% under no rule) and 2% in a draw (0%); regulars as strong as rooms 31 to 45 make them, 86% and 2%.

`review/balance.ts` plays whole runs with the bot under different habits (sensible, a saver who
levels, a roller who chases stars, one fond of each kin and each calling, and a careless one) and
prints how far each gets, how every room and every trouble plan goes, and how traits, figures, items
and boons do against the same rooms without them. Its `suits` section plays a sample of the fights
again with each figure given each finished item, and lists for every figure the items that helped it
most and least beside the three a card recommends; none of those is among a figure's three worst. The bot is a rough player: it seats by a plain
rule and does not look at what it is about to fight. With `rows=<file>` it also writes every fight
of the habits that are trying as Leaf would keep it, one JSON line each, for Leaf's report
(`apps/api/scripts/raid-stats.ts`).

Where the numbers stood when this was written, 300 runs a habit, with the draw rule in:

| Trail              | Habit                          | Left wing 1 | Left wing 2 | Met the last boss | Beat it   |
| ------------------ | ------------------------------ | ----------- | ----------- | ----------------- | --------- |
| The Easy Way       | sensible                       | 100%        | 99%         | 52%               | 29%       |
|                    | saver who levels               | 100%        | 85%         | 33%               | 11%       |
|                    | roller who chases stars        | 100%        | 92%         | 59%               | 16%       |
|                    | fond of one kin (seven bots)   | 100%        | 90 to 100%  | 31 to 59%         | 17 to 39% |
|                    | fond of one calling (six bots) | 100%        | 89 to 98%   | 36 to 59%         | 18 to 34% |
|                    | careless                       | 95%         | 0%          | 0%                | 0%        |
| The Brambly Way    | sensible                       | 100%        | 84%         | 21%               | 5%        |
|                    | careless                       | 87%         | 0%          | 0%                | 0%        |
| The Long Way Round | sensible                       | 100%        | 47%         | 6%                | 0%        |
|                    | careless                       | 65%         | 0%          | 0%                | 0%        |

On the first trail the rooms are won, by everyone who is trying, at 100, 97, 99, 88 and 98% in the
first wing; 86, 79, 67, 57 and 74% in the second; 43, 45, 54 and 33% in the third; and the last
boss at 35% a try. A fight lasts 16.1 seconds on average, dusk falls in 7% of them, and draws are
too rare to show (0% when rounded).

Against the same rooms without regard to them, every one- to four-acorn figure wins within 6 points
of the rest except Crab #40 (+11); the three five-acorn figures are +12 to +17. Every kin's and
calling's first step is within 4 points; of the second steps Sneak (+13), Crab (+11) and Mender
(+9) do best and Ember and Slinger (-4) worst; the third steps of Bulwark and Fang were
seen too seldom to judge. Every finished item is within 6. The kin whose fond bot does best is
Crab (39% of runs won) and worst is Ember (17%). These figures lean on who chooses what: a party
that can afford a five-acorn figure is usually already doing well.

**The expansion's release 1, measured** (`bun review/balance.ts 300 0`, `bun review/swap.ts 60`,
first trail, before and after; "control" is the same build with Graid doing nothing). Fights last
16.6 seconds (16.3 before), dusk falls in 9.7% of the fights kept (8.3%), draws 0.3% (0.4%); in the
50 fights where Moss 4, Mender 4 and Seqwawa met, dusk fell in 86% and none was a draw. Graid 2 is
+2; Graid 3 +15, of which +10 is the figures (control); Graid 5 +46 in 46 fights. A Graid 5 board
of 42 acorns' worth with no items beats the sensible bot's eight-figure boards from room 11 on (37,
items and all) 73% of the time (39% with Graid doing nothing, 7% for another board of that worth).
The Graid bot wins 79% of runs (73% control): the five are already among the best figures (Worm and
Moth the best one-acorn ones, Greg and Orphion +14 and +15). Moss 2, 3, 4: -1, -4, -3; Mender 2, 3,
4: -2, +1, +18 (+15 before, with four Menders needed and no Seqwawa). Seqwawa swapped into the bots'
boards at one star wins 80% of them and 46% of those the bots lost, between Vesta (78, 41)
and Greg (85, 57); in the balance table it is +18. The design's first guesses moved: Graid gets back
up with 15/15/30% (was 40/40/70) and a half-full mana bar at five (was full), and a true form is 10%
stronger (was 25%), because at the first guesses the Graid bot won 92% of runs and Graid 5 beat
92% of those boards; Mender's top step is 35% (was 40), as it was before; Seqwawa heals 140 (was 200)
from a bar of 115 (was 100), because at 200 it stood with Greg in the swap and at +22.

When the draw rule came in, the Bulwark and Sneak bots each gained 6 points of runs won; Bulwark's
armour went from 20, 45 and 80 (and 15 and 30 for the rest of the party) to 10, 30 and 60 (10 and
20), and Sneak's first hits from 50% and 80% more to 40% and 70%, which brought each back within 3.
The Burrow bot then won 50% of its runs, behind a Rock that took every hit. Burrow's armour went
from 15 and 25 to 15 and 20, and what a figure comes up with from 20% and 30% of its health to 15%
at both steps, while the second step keeps it under for 4 seconds rather than 2 (which cuts both
ways: a Rock underground stands in front of nobody). That brought it to 34%, and moved no other bot
by more than 1.

When figures came to reach from the row their cards name (reach 3 became 4, Reed's 5 and
Dose's 2), to attack whoever is in their reach before walking anywhere, and to
walk to the safest hex they can attack from, 300 runs a habit on the first trail and 100 on the
second, before and after:

| Trail           | Habit           | Left wing 1 | Left wing 2 | Met the last boss | Beat it  |
| --------------- | --------------- | ----------- | ----------- | ----------------- | -------- |
| The Easy Way    | sensible        | 100%, 100%  | 95%, 97%    | 62%, 65%          | 33%, 34% |
|                 | fond of Slinger | 100%, 100%  | 92%, 91%    | 47%, 53%          | 20%, 23% |
|                 | fond of Sage    | 100%, 100%  | 89%, 92%    | 55%, 58%          | 33%, 37% |
|                 | fond of Mender  | 100%, 100%  | 92%, 95%    | 51%, 55%          | 38%, 41% |
| The Brambly Way | sensible        | 100%, 100%  | 75%, 76%    | 22%, 26%          | 4%, 6%   |
|                 | fond of Slinger | 100%, 100%  | 64%, 69%    | 21%, 23%          | 3%, 2%   |
|                 | fond of Sage    | 100%, 100%  | 61%, 65%    | 23%, 24%          | 6%, 10%  |
|                 | fond of Mender  | 100%, 100%  | 63%, 71%    | 23%, 26%          | 15%, 20% |

Before their health came down, the Slinger and Sage bots met the last boss 10 and 8 points more
often than they had; the eight figures among them that reach 4 or 5 now have 8% less health (Moth
and Twig 230 to 210, Chuck 290 to 270, Crab #12 300 to 280, Wick 280 to 260,
Bud 420 to 390, Drizzle 400 to 370, Reed 540 to 500). The Dose reaches
2 rather than 4 because its Tonic reaches two hexes: from the back row it reached nobody in front,
and the Gnome bot beat the last boss in 41% of runs where it had in 54%; from the second row it is
54% again. On the first trail a fight lasts 16.5 seconds on average (16.3 before) and dusk falls in
8% of them (7%); on the second, 16.7 seconds (16.4), dusk in 8% (8%) and draws 1% (0%). Every figure
wins within 2 points of where it stood against the rest. The forest's own kept their reach: no
room is harder by more than a point, and Everything at once is won in 67% of tries (59% before).

When heals came to wait for somebody at 85% or under, area abilities to wait a second for a crowd,
figures to pass over an enemy what is on its way will fell, and twelve figures' abilities to move,
linger or channel, 300 runs a habit on the first trail and 100 on the second, before and after:

| Trail           | Habit                          | Left wing 1 | Left wing 2    | Met the last boss | Beat it        |
| --------------- | ------------------------------ | ----------- | -------------- | ----------------- | -------------- |
| The Easy Way    | sensible                       | 100%, 100%  | 97%, 97%       | 65%, 65%          | 34%, 39%       |
|                 | fond of one kin (seven bots)   | 100%, 100%  | 90-98%, 88-99% | 41-78%, 41-77%    | 19-61%, 23-60% |
|                 | fond of one calling (six bots) | 100%, 100%  | 88-98%, 88-98% | 44-69%, 39-73%    | 23-45%, 25-55% |
| The Brambly Way | sensible                       | 100%, 100%  | 76%, 77%       | 26%, 19%          | 6%, 8%         |

On the first trail the fond bots that gained most runs won are Mender (41% to 55%), Feather (35% to
48%) and Mist (32% to 43%); none lost more than 3 points. Against the same rooms, the twelve
figures changed stand within 2 points of where they stood: Huff -3 to -1, Shrub +2 to
+1, Greg +18 to +20, Crab #40 +9 to +9, Reed -1 to -2, Mosey -2 to -3, Drizzle -4 to -3,
Brew -1 to 0, Toast -3 to -5, Moth 0 to +1, Twig -1 to 0, Eaves +5 to +6. No
number was retuned for it: Brew's tea and Toast's breath are their old amounts in thirds,
and the Moth's dust a second is a quarter of its burst. A fight lasts 16.3 seconds on average on the
first trail (16.5 before) and 16.4 on the second (16.7). Of the abilities thrown at somebody, 5.3%
land after their target fell (8.3% before), and single-target bolts are thrown at somebody under
10% health 5.7% of the time (7.0%).

## Where this differs from the brief

- Losing a room moves on to the next one rather than replaying it; only the last room is repeated.
- Every kin has exactly four members, so a kin's second step needs all four, or three and an emblem
  held by a figure of another kin; and Crab's third step at five needs all four crabs and a Crab
  emblem on another figure.
  Bulwark and Fang have six members and a third step at six; the other callings stop at four.
- Burrow's dig is on the way down, not at the start: a Burrow figure digs in the first time it
  drops under half health. It stays where it is and keeps fighting: it used to go to ground, which
  took the party's front line away just when it was needed.
- A beaten boss gives two component picks, since otherwise a run forges three items at most.
- Two loose components that meet on one figure in a merge forge without being asked.
- Deep Pockets pays interest on every 5 acorns and raises the cap to 6, rather than only raising
  the cap, which nobody in a fifteen-room run saves enough to reach.
- A sparring partner's party is made directly from a budget for that room, not by playing a bot
  through the rooms before it.
- Trail-two and trail-three numbers are a first guess from bots; nobody has played them.
