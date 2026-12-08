# The Little Raid (the page)

The guild's auto battler: carved figures on a hex board cut into a great stump at the edge of Guild
Town. The town shows it in a frame; it plays the same opened alone.

```sh
bun run dev      # with hot reload
bun run build    # dist/
bun test
```

The rules are `@sequoia-leaf/raid` (`packages/raid`); everything here is the screen. The table is
Leaf's: the page holds a copy to draw from and sends every move as a command. With no Leaf it shows
the kit's card "The table needs the guild's server."

## Where things are (`src/`)

- `main.ts` puts the parts together and speaks to the town

**State and flow** (`screen/`)

- `state.ts` the copy of Leaf's table; moves as commands (`doNow`, `ask`) · `screen.ts` what is showing
- `flow.ts` sitting down, the fight, counting out, the end · `logic.ts` small questions of a run
- `live/` a live table with other players

**Drawing** (`screen/`)

- `stage.ts` canvases, art pixels, the clock · `geometry.ts` hexes, seats, hit-testing · `scene.ts` a frame
- `pawns.ts` figures on board and bench · `hand.ts` dragging, tapping, asking · `light.ts` lit traits
- `fightview.ts`, `playback.ts`, `fightshow.ts` the fight played, stepped and acted
- `looks.ts` each ability's look and sound as a table · `marks.ts`, `fightmarks.ts`, `spells.ts`, `hung.ts` what flies and lands
- `motion.ts`, `acting.ts` bodies in motion · `livery.ts` a figure's colours · `fx.ts` sparks and rising words
- `held.ts` what a figure holds · `art/` icons (`icons.txt`), the painted table, places, trait colours

**Interface** (`screen/ui/`)

- `table.ts` purse, track, traits, rack, stall, buttons · `rooms.ts` the track's rooms · `tally.ts` the tally
- `fightsheet.ts` after a fight · `cards.ts`, `lit.ts` kit cards for every thing · `picks.ts` three-card picks
- `front.ts`, `modes.ts` the front page and its modes · `endless.ts`, `woods.ts`, `wilds.ts`, `rulecards.ts`, `back.ts` endless runs and the Wilds

**Other**

- `screen/keep.ts` view settings · `screen/sounds.ts` the table's sounds · `screen/signals.ts` shared happenings

`review/` holds scripts that open the page in a headless browser for tours and checks.
