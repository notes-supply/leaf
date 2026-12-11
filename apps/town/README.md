# Guild Town

The home of the guild's browser game: the member walks their own block-game character round a small
town among redwoods at dusk. Every part of the game is a place in the town, real members are about
in it, the other games are doors off it, and behind the gate is the member's own camp.

```sh
bun run dev      # with hot reload
bun run build    # dist/
bun test
```

The town always plays on Leaf; on a developer's machine that is `apps/api/test/play.ts`. Without
Leaf the kit's card says so. Patch notes in `notes/` (see its README) are read as the page is built:
restart `bun run dev` after editing one.

## Where things are (`src/`)

**Stage**

- `open.ts` the front door: the member, their town from Leaf, the guild's news · `main.ts` canvas, camera, input, the loop
- `stage.ts`, `screen.ts` what a scene and the stage ask of each other; where the stage is
- `touch.ts` what a tap, the pointer, keys and feet mean · `review.ts` `window.town` handles for tours

**Places**

- `townscene.ts`, `town.ts`, `townart.ts`, `props.ts` the town: who is here, what touching does, its pieces
- `campscene.ts`, `camptouch.ts`, `campart.ts`, `campground.ts`, `campui.ts` a camp, decorating, visiting
- `grovescene.ts`, `grovepicture.ts`, `grovestage.ts`, `groveui.ts`, `pulls.ts` the Grove and its pulls
- `collection.ts`, `collect.ts`, `collectart.ts`, `collectcard.ts`, `collectshare.ts`, `collection.css` the collection:
  the view, what the shelf shows, a card's pictures, a card opened, the picture shared · `pullsplay.ts` the page's one play of the pulls
- `cardfeel.ts` how a card answers a hand, for any shelf of cards (the collection's, the hollow's)
- `critters/` Critters, a view over the town as the collection is, at `?critters`, in the dock and at the
  Hollow's door in the woods (`hollowlog.ts` is the one log both the view's home and the town draw):
  `screen.ts` the view and what it sends Leaf · `stage.ts` the canvas, its scenes and actors · `throw.ts`, `moments.ts`
  what is played on it (a throw and its ends; being chosen, setting off, coming home, a change of form) ·
  `scenery.ts`, `hollowart.ts`, `things.ts` the habitats, the hollow, the jars · `panels.ts`, `catching.ts`,
  `brought.ts`, `hollow.ts`, `card.ts` what stands round the stage · `battles.ts` the rating, finding a match, a
  spar and the last matches · `people.ts` picking another player · `trades.ts`,
  `trading.ts` Leaf's trade routes read and asked, and the offers, the trades and the table an offer is made at ·
  `replay.ts`, `fightplay.ts`, `formation.ts` a match's fight worked out again and played on the stage, each critter
  at a place of its own on its side's ground (fetched when one is first watched) · `told.ts` its words and what it
  works out of Leaf's view · `wire.ts`,
  `play.ts` reading Leaf · `sound.ts` · `critters.css`
- `treasury.ts`, `signpost.ts`, `camps.ts`, `mailbox.ts` the Treasury, ways between camps, the mailbox
- `doors.ts`, `games.ts` games in a frame

**People**

- `actors.ts`, `pets.ts`, `folkart.ts` walking, speaking, the town's own and pets
- `visitors.ts`, `players.ts`, `motion.ts`, `crowd.ts`, `apart.ts`, `where.ts`, `spots.ts` real members, live
- `aboutui.ts`, `about.ts` who is about · `members.ts` a banner's member in a camp
- `tour.ts`, `guide.ts` Sootpaw walks a newcomer round: the tour's stops, words and rules; the walk and the replies

**Leaf and the guild**

- `leaf.ts` the member's town and camp on Leaf · `guild.ts`, `live.ts` the guild's questions and answers
- `events.ts`, `news.ts` the guild's moments and the feed · `letter.ts`, `ui.ts` the arrival letter and panels

**Drawing**

- `draw.ts` a frame of any place, plates, speech · `hud.ts` purse, corner, feed, dock, panel, cards
- `sprites.ts`, `ground.ts` the town's art · `fx.ts` sparks and words · `cards.ts` kit cards for things

`review/` holds scripts that open the town in headless browsers (`perf.ts`, with `--suite collection`; `reconnect.ts`; tours, with `collection*.json`
and `critters*.json`, whose states `apps/api/test/stage-critters.ts` stages; `critters-battles*.json` has other members keep a party
by a real command before it presses Find a match; `critters-trades*.json` needs the local Leaf started with `--admin`, and opens trading as staff do), and the art sheets (`sheet-page.ts`: `?sheet`, `?sheet=map` the labelled
layout, and more; `critters-sheet.ts` draws Critters' habitats and hollow off the page).
