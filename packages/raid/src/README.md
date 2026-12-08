# The Little Raid: the rules

A board-and-shop auto battler: buy figures from a rolling stall, seat them on a hex board, and watch
them fight fifteen rooms. This package (`@sequoia-leaf/raid`) is the game with no screen: content,
fights, runs, the table as Leaf plays it, a bot, saving. Leaf (`apps/api`) and the page
(`apps/battler`) both import it through `index.ts`. It never touches the page.

```sh
bun test                       # the rules, checked against their own sentences
bun review/balance.ts 200 0    # 200 runs for each bot habit on the first trail
```

Tuning the game is editing `content/`. Player-facing sentences are built from the same numbers the
fight reads (`abilityText`, `traitText`, `itemText`, `boonText`, and the short forms for cards), so a
changed number changes its sentence. A test holds every short form to 48 characters.

## Where things are

**Content** (`content/`)

- `figures.ts` figures, foes, bosses, the summoned · `graid.ts` Graid's forms · `members.ts` banner members
- `traits.ts` kins and callings · `items.ts` components, items, emblems · `boons.ts` boons
- `rooms.ts` acorns, levels, stall odds, the fight's clock, the fifteen rooms, trails, regulars
- `releases.ts`, `releases/`, `catalog.ts`, `patch.ts`, `banners.ts` releases, eras and what each has
- `advice.ts` roles and rows for the cards · `looks.ts` cloths, lanterns, bases · `lore.ts` almanac lines
- `endless.ts`, `rules.ts`, `wilds.ts` endless runs and the Wilds' numbers · `keepsakes.ts` the payout

**The fight** (`fight/`)

- `types.ts` figures and events · `clock.ts` steps, `emit`, `later` · `core.ts` the verbs (hurt, heal, stun…)
- `enter.ts`, `seating.ts` sitting down · `hooks.ts`, `effects.ts` traits and effects · `cast.ts`, `moves.ts`, `casts/` abilities and movement
- `mind.ts` targeting · `abilities.ts` every ability · `engine.ts` seating, items, the clock, the end
- `rules.ts` what binds a fight (closed hexes, reach, dusk)

**A run**

- `hex.ts` the board · `party.ts` parties and traits · `formation.ts` a plain seating
- `run.ts` the run and every action on it · `feed.ts` feeding Greg · `rack.ts` forging
- `foe.ts`, `spar.ts` who waits in a room · `room.ts`, `wing.ts`, `wilds.ts` rooms and the Wilds
- `endless.ts`, `depths.ts` endless runs · `outside.ts` payout, almanac, trails · `save.ts` reading a run back

**The table on Leaf**

- `game.ts` state, what the page is shown, predictions · `command.ts` every command (`COMMANDS`)
- `wire.ts` reading Leaf's view back · `sitting/` eight players at once on Leaf's clock
- `tally.ts`, `fought.ts`, `rates.ts` fight records and win rates for the staff

**Other**

- `bot.ts` a player with habits · `testkit.ts` test helpers · `index.ts` what a screen imports
