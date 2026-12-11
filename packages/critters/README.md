# Critters, as rules

Leaf's creature game (`@sequoia-leaf/critters`), with no page in it: plain data and plain functions.
`CRITTERS` (`src/game.ts`) is the `Game` Leaf's play service holds each player's critters with. A player
keeps critters in their **hollow**, sends a **party** of up to six on a **walk** in a place, and catches the
**sightings** it leaves with **jars** (clay, glass, amber). **Sap** carries a lost walk on, **honey** lures.
A rare colouring is **moonlit**. Sequoia's own game: its own creatures, names and words.

```sh
bun test
bun tools/cost.ts   # how fights and matches come out, and what a fight, a walk and a match cost
```

## What bounds it

1. Leaf never touches chance here. Nothing is bought with Leaf, and a critter is never bought: jars, sap
   and honey are bought with Coins (`NUMBERS.prices`) or found on walks. `src/bounds.test.ts` fails if the
   rules run the ledger or Leaf's amounts, import a name of Leaf's, or a command spends Leaf.
2. What is caught is a player's own thing, and trades (`src/trade.ts`); what is pulled never does.
3. Everyone plays the same game: guests as members. It pays Coins through `Done`, under Leaf's caps.
4. Nothing is lost by staying away: what waits has a cap (12 sightings, 24 clay jars), never a clock.
5. One fight engine: a meeting is one fight of The Little Raid's engine, and the raid does not change.

## Species and fights

`src/species.ts` is the table of species: eighteen, three of them starters, each with one line of what it
is (`Told.is`) for a dex, and its pictures in `packages/figures/src/critters.txt`. `src/check.ts` is what it must
hold to, and `src/species.test.ts` runs it. A species is a `FigureSpec` with an id, a rarity (the pulls'
ladder), the habitats it lives in, one to three forms (a name reached at a level), and the raid figure it
`moves` as. The raid's engine reads every figure from the catalogue it is handed (`openFight`): a critter
fight is handed the raid's catalogue of its era with each species in the place of the figure it moves as
(`src/fight.ts`), so the species' own numbers, kin and calling fight, with that figure's ability code run
on the species' own `ability.n`. No two species move as one figure, and a species' `ability.n` names what
its figure's does. The raid's own fights, fixtures and rules version do not change.

A level maps to the engine by `strengthOf`: strength grows 9% of its level-1 self a level, as the most stars
it reaches and the rest, which its side's might carries (might grows a body and its abilities alike; the
engine's own level grows the body alone, and tilted fights toward the party within each star). The wild side's
might is `even` times the party's size over the wild count to the power 0.84, and a little more toward level 40
(`deeper`, `bend`). `tools/cost.ts` shows how fights come out with the game's species: a level-40 party wins
about half its fights at level 40, nearly all at level 30, and a place at its own level a little more than half.

## A walk

A walk is a function of Leaf's clock (`src/walk.ts`): it is cut into ten-minute stretches, and stretch k
is worked out from the walk's dice mixed with k alone, so a state comes out the same however the clock is
stepped. Each stretch falls at a moment its dice pick, may find a jar, sap or honey, and holds one meeting:
the party against one to three critters living in the place's habitat, at the place's level. Won: xp,
shared evenly by the party, Coins for the walk, and the first critter met becomes a sighting while fewer
than 12 wait. Lost: a sap carries the walk on, or the party comes home there. A walk is 15 minutes, 1, 4 or
8 hours. `home` ends it early, keeping what happened, and welcomes it home: its sap goes back to the bag
and its Coins are paid (`walk:<n>`). A walk that came home by itself is welcomed by the next `home` or
`walk`. The page is never shown a walk's dice.

## Catching

A throw rolls on the command's own dice: the rarity's base times the jar, plus 15 points for honey, plus
5 points for each throw that species slipped from this player since one was last caught, at most 100%. A
sighting takes three throws, then slips away. One sighting in 256 is moonlit, and is caught moonlit.

Every number is in `src/numbers.ts`. Five base odds are given for seven rarities: Dryad and Druid share the
mid rung (12%), Treant and Yggdrasil the top (5%).

## Commands, refusals and the view

| Command                         | Refused with                                                            |
| ------------------------------- | ----------------------------------------------------------------------- |
| `start {species}`               | `started`, `not_a_starter`                                              |
| `party {ns}`                    | `walking`, `no_such_critter`                                            |
| `walk {place, minutes, sap}`    | `walking`, `no_such_place`, `no_party`, `not_enough_sap`                |
| `home`                          | `not_walking`                                                           |
| `throw {sighting, jar, honey?}` | `no_such_sighting`, `no_jar`, `no_honey`, `hollow_full`                 |
| `leave {sighting}`              | `no_such_sighting`                                                      |
| `name {n, name}`                | `no_such_critter`, `name_too_long`                                      |
| `free {n}`                      | `no_such_critter`, `last_critter`, `walking`                            |
| `buy {item, count}` (Coins)     | `bag_full`; Leaf's play service refuses `not_enough_coins`              |
| `match`                         | `small_party`, `walking`, `nobody_to_meet`                              |
| `spar {with}`                   | `small_party`, `walking`, `no_such_player`, `yourself`, `no_party_kept` |

Before `start`, every command but `buy` is refused `not_started`. `src/words.ts` holds every refusal in plain
words, a command's (`REFUSALS`) and a trade's (`TRADE_REFUSALS`), and imports nothing: a page words a refusal
without loading the rules or the fight. The view (`CrittersView`) is the owner's: each critter with its level,
form and xp to the next level, a nickname marked `shownTo: "owner"` (tidied as chat is; moderation of names
others see comes later), the walk without its dice and with each of its party's xp as it set off (`setOff`:
what it brought is a critter's xp now less that, right at the top level too), each sighting with what each jar
would catch it at, the bag, when the next clay jar comes back, and every form of each species the player has
ever held (`forms`, by number from 1: caught, grown into or got by a trade). Notes (`Note`) tell the page what
a command did.

## Matches

A match is the party against another player's party as they last kept it (`src/match.ts`). The other player need
not be there and nothing of theirs changes: Leaf's raid seam does it (`Done.keep`, `Game.meets`, `Ctx.met`). Once a
party has 3 critters, any command that leaves it changed or grown keeps it, under `size:<n>` (its size) and under
`of:<player>`; what is kept is each critter's species, form, level and colouring, never a nickname, and the owner's
rating. `match` meets a party of its own size, never the player it met last; `spar {with}` meets the named player's
(a player id), of any size. Every fight between players is fought level: each critter on both sides at
`NUMBERS.match.level` (30), whatever its own, so the species and how a party is put together decide it, and a new
player with 3 critters plays on their first evening. What is kept and shown still says each critter's own level and
form; a match says the level it was fought at.

The fight is `resolveFight`: both sides at might 100 (`versus`). A match
moves an Elo rating (start 1000, k 32, 400 points a tenfold edge), which is the game's standing and its board, and
pays the party what a won walk fight at its level pays (half for a loss or a draw) for the first 10 rated matches of
a UTC day; past that it moves the rating only. A spar moves no rating and pays nothing. Nothing is ever lost. The
latest 10 matches stay in the view with both parties, the result, the rating change and the dice: `setupOf` works the
fight out again from those, so a page replays one from what it was shown.

## Trading

`traded(maker, taker, offer)` (`src/trade.ts`) is all an accepted offer does: each side's critters and items
move to the other, or nothing does and it says whose holding stopped it. A thing is a critter by its
holder's number, or a count of glass, amber, sap or honey: nothing else can be named. A critter on a walk
cannot be given, one given from the party at home leaves it, and nobody ends with an empty hollow (one may
swap their only critter). A critter got takes its new holder's next number, keeps its species, colouring,
xp and `met`, loses its nickname, and fills the dex. `met.by` and `met.n` (who caught it, and their number
for it then) are who it is for good. Leaf runs it as the game's `between`, on both states at once.

| Refusal           | When                                        |
| ----------------- | ------------------------------------------- |
| `empty`, `twice`  | the offer names nothing, or one thing twice |
| `not_started`     | a side has no critter yet                   |
| `no_such_critter` | a side does not hold a critter it names     |
| `walking`         | a critter named is out on a walk            |
| `last_critter`    | a side would be left with no critter        |
| `not_enough`      | a side's bag holds fewer than it names      |
| `hollow_full`     | a side's hollow cannot hold what it gets    |
| `bag_full`        | a side's bag cannot hold what it gets       |

## Stored states

`stored/` holds states as Leaf keeps them; `src/stored.test.ts` reads each after any change. Version 2 added
matches (`battles`): a state of version 1 reads with none fought and its party not yet kept. Version 3 added the
forms ever held and a walk's party as it set off: an older state reads with the forms its hollow holds now, and
its walk's party at setting off as its xp now less what the walk has paid (its xp now at the top level).
A critter of a species since gone, a place since gone or a walk of a length no longer offered is kept as
it was. A critter stored before trading has no `met.n`: it reads as its own number, as none had moved.
