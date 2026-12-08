# The kit

The look and the plumbing every part of the guild's game shares, so the town and the games in it
read as one thing: dark plum surfaces in steps, pixel-art frames that say what a thing is, buttons
whose colour says what they do, two faces, one card for anything to explain itself, the tools for
drawing sprites in code, the member's character from their skin, the sounds, the one purse, and
finding out whether the game is being played on the guild's own server.

```html
<link rel="stylesheet" href="../../packages/kit/src/kit.css" />
```

```ts
import { amount, el, icon } from "@sequoia-leaf/kit/dom.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
```

An app that uses it lists `"@sequoia-leaf/kit": "workspace:*"` in its dependencies.
`demo/index.html` shows every piece on one page (`bun build demo/index.html --outdir demo/dist`).

## The look, in short

- **Units.** Everything is sized in `--u`, one art pixel of the interface: two CSS pixels, three on
  a very large window. Write sizes as `calc(var(--u) * n)` and frames stay on whole pixels.
- **Darkness has steps.** The world is the picture. Over it a panel is near-black plum
  (`--k-plum`), a well inside it darker (`--k-deep`), a raised thing lighter (`--k-mid`), and
  `--k-ink` is the edge of everything. The brightest things on a screen are the frame of what
  matters, the button to press and the title: a screenshot turned grey still shows those three.
- **Frames say what a thing is,** and are made of the town's own materials. A timber frame, pegged
  at its joints, with a brass bracket on each corner is a panel, its title on shingles over an
  eave. A thin board with a brass nail in each corner is a sign, hung on ropes in the top bar. A
  board under a row of tools is a shelf, parchment with a turned-up corner a note, a thin wooden
  rim a tip. Five tier frames are for things that have a tier: stone, jade, sapphire, amethyst,
  gold, with a jewel on each corner that grows with the tier and a crest on top from the third.
  On a small screen (760 pixels wide or less, or 500 high) ornament thins before what it holds
  does: a panel's frame is two units thinner, without pegs, and signs hang on no ropes.
- **A button's colour says what it does.** Gold confirms. Blue shows or hides. Green buys or
  grows, and spending Leaf is always the green button (`leaf`). Wood is the plain button. Coral
  leaves or removes. Slate is quiet. Only what can be pressed has a bevel: a tag is flat.
- **Colour means one thing each.** Gold is Coins and the button that confirms, green is Leaf and
  growth, coral is health and leaving. `--k-tier-1` to `--k-tier-5` are the tiers' colours.
- **Letters.** Every text is set in one of five styles, whole `font` values on `:root`, and no rule
  names a face, a size or a weight of its own (`type.test.ts` holds that). Four are Minecraft, the
  guild's pixel face and the page's own, for everything that is not a sentence: `--f-head` (bold,
  30 pixels) for a title (`k-title big`, a panel's or a card's), `--f-name` (bold, 20) for a name,
  a number, an amount, a chip or a button (`k-name`, `k-title`, `k-pix`, `b`), `--f-ui` (regular, 20) for everything else, and it is what a page has with no class at all: a row of a list, a line
  somebody says, the feed, a hint of a few words; and `--f-small` (regular, 10) for a word or a
  number where 20 pixels cannot fit or would shout: a label over a group (`k-label`), the line
  over a title, a price under a tool, a tag (`k-s`). The fifth, `--f-read`, is Inter at 14 pixels,
  for a sentence or more that is read: what a thing does, a letter, a note, the how-to (`k-read`,
  `k-d`, `k-tip`, a `p` on paper). Minecraft is drawn ten pixels to the em and is sharp only at
  whole multiples of ten, so it has those three sizes and no others (20, 30 and 40 on a very large
  window). Nothing is written in capitals, and text is not made smaller to fit: the layout changes.
  What is more important than what is beside it is bold, larger, or brighter (`--k-cream`,
  `--k-dim`, `--k-faint`, `--k-gold`). Words drawn on a canvas in the world are Minecraft too
  (`text.ts`; wait for `fontsReady()` first).
- **Paper stays paper.** A letter, speech and a lesson are cream paper with dark ink (`k-paper`,
  `k-say`): what a character hands over. The frames are the interface.
- **The town's own are marked.** Whoever lives in the game and is not a member (a keeper, a cat,
  a gnome, a regular at the battler's table) has its name in pale green with the small acorn
  before it: `folkName(name)` on a page, `acornPicture()` and `FOLK_COLOUR` beside letters on a
  canvas (`mark.ts`). A member's name is cream.

## The pieces (`src/kit.css`)

| Class                                                                                            | What it is                                                           |
| ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| `k-panel`, with `k-head` and `k-body`                                                            | The timber frame; its title is on shingles, an eave under them       |
| `k-plaque` (`hung`)                                                                              | A sign, for small things over the world; `hung`, on ropes (below)    |
| `k-shelf`                                                                                        | A row of tools or places standing on a board (a dock)                |
| `k-tier-1` to `k-tier-5`, with `k-crest` inside                                                  | A thing with a tier, in its tier's frame (below)                     |
| `k-card` (`lit`, `chosen`, `locked`, `done`)                                                     | A row or tile standing up from a panel; also works as a button       |
| `k-slot` (`lit`)                                                                                 | A hollow that holds one thing; as a button, one of a row to choose   |
| `k-paper`                                                                                        | A page: letters, notes; in a panel it hangs on a brass nail          |
| `k-say` (`left`)                                                                                 | Somebody speaking                                                    |
| `k-tip` (`k-float`)                                                                              | A tip's thin wooden rim; floating, the frame every card wears        |
| `k-info` (`glance`, `pinned`, `sheet`, `top`), `k-thing`                                         | A thing's card or tip, and the small picture of a thing (`card.ts`)  |
| `k-btn` (`blue`, `green`, `leaf`, `wood`, `coral`, `slate`, `plum`; `sm`, `icon`, `wide`, `off`) | A button; with no colour named it is gold                            |
| `k-tabs`                                                                                         | Wooden tabs on a rail; one is chosen (`aria-selected="true"`)        |
| `k-i k-i-<name>`                                                                                 | A pixel icon; `--s` makes it larger by whole steps                   |
| `k-cur` (`leaf`)                                                                                 | An amount of Coins or Leaf; on a button, what it costs               |
| `k-bar` (`leaf`, `coral`)                                                                        | How far along something is: `<div class="k-bar"><i style="--v:40%">` |
| `k-chip` (`lit`)                                                                                 | A small flat tag; a trait or a kind is a hexagon badge (below)       |
| `k-toast` (`leaf`, `coral`, `rose`, `alone`)                                                     | A line of news; `alone`, over the whole page at the top              |
| `k-title` (`big`), `k-name`, `k-pix`, `k-label`, `k-s`, `k-d`, `k-read`, `k-dim`                 | Words: titles, names, small labels and words, what a thing does      |
| `k-folk`                                                                                         | A name of the town's own (leaf green, the acorn first)               |
| `k-over`                                                                                         | Words written straight over the world, with a dark edge              |
| `k-scrim`, `k-rise`, `k-row`, `k-col`, `k-wrap`, `k-grow`, `k-scroll`                            | Laying things out                                                    |
| `k-shut`                                                                                         | The card a page shows instead of itself when it will not open        |
| `k-wait`                                                                                         | Asked of Leaf, which is taking more than a moment (`waitingLook`)    |

**A tier's frame** is drawn over what it holds, so a picture that fills the thing does not cut into
its jewels; that takes the thing's `::after`, so the thing must not scroll itself (put what scrolls
inside it) and is at least 18 units each way. `--k-fill` is what is behind it (the panel's plum with
a glow of the tier's colour at the top, unless said), and `--k-tier` is the tier's colour for
whatever inside wants it. `<i class="k-crest"></i>` inside a thing of the third tier or above is
its crest; in the first two it shows nothing.

**A panel's frame and a shelf's** are timber, which cannot stretch: each is laid behind the thing by
its two pseudo-elements, corners as fixed pieces and edges repeating from the top left
(`repeating` in `tools/frames.ts` writes those rules). So neither has a pseudo-element to spare,
and neither may scroll itself: put what scrolls inside it.

**A sign's frame and a tip's** are the same shape as the brass frame, which either wears when it is
to be picked out: `border-image-source: var(--k-f-brass)`. A sign with `hung` hangs from the top of
the window on two ropes and makes room for them above itself: `--k-hang` long (nothing on a small
screen), or `--hang` where a sign hangs under another. A sign that is a button dips when pressed.

**A card** that is `lit` glows warm in a gold edge (owned, ready); the one `chosen` of several (or
`aria-selected`, `aria-pressed`) has the gold doubled; `locked` lies flat and dark, and `done` lies flat with its
pictures faded, its words as readable as any. An unlit chip's words are dim, below a lit one's gold. A `div` with
`k-label` is a label over a group in a list and sits on a brass rule; a `span` is only small words.

**A chip** that starts with a canvas (a trait's or a kind's own picture) wears it as a hexagon
badge with its name beside it; `--c` on the chip is the badge's colour. Any other chip is a flat
tag.

The frames and icons are drawn in `tools/frames.ts` as rows of letters and written into
`src/frames.css` as small pictures (`bun run frames`); add a frame or an icon there. Nothing is a
picture file. In Firefox a frame is a PNG, not an SVG (an SVG border picture is painted on the page's
thread each time anything near it changes; `tools/frames.ts` says more), shown pixelated: a thing of
a page's own that wears a kit frame and is not one of the kit's framed things says
`image-rendering: pixelated` in Firefox too, as the raid's purse does.

## The modules (`src/`)

| File              | What it holds                                                                                           |
| ----------------- | ------------------------------------------------------------------------------------------------------- |
| `palette.ts`      | The colour ramps                                                                                        |
| `pix.ts`          | Pixel-art tools: rectangles, pictures typed as rows of letters, outlines, ellipses; a `Pen`             |
| `painter.ts`      | WebGL2 and Canvas 2D pixel painters with sheets, layers and context recovery                            |
| `atlas.ts`        | Where each small picture lies on the one texture the painter draws them from                            |
| `util.ts`         | Canvases, numbers, repeatable noise                                                                     |
| `text.ts`         | Words on a canvas in the font                                                                           |
| `signs.ts`        | A speech bubble and a key prompt drawn on a canvas, and breaking words into lines                       |
| `scope.ts`        | What a page, a panel or a press holds of the browser, let go of together (below)                        |
| `pace.ts`         | A game's frames: each the screen shows while the member is at the page, 20 a second while not           |
| `press.ts`        | A long press with a finger: resting on a thing asks what it is; cards and tips ask with it              |
| `tip.ts`          | Tips: `tip(el, title, text)`, a name and a line shown by the deck as every card is                      |
| `card.ts`         | Cards: how anything in any game says what it is (below); `face.ts` draws one, `place.ts` places it      |
| `dialog.ts`       | What opens over the page (a panel, a pinned card, a notice): `dialog(node, title, close)` (below)       |
| `mark.ts`         | The mark of the town's own: a name in leaf green after the acorn, on a page or a canvas                 |
| `skin.ts`         | A walking figure and a face from a block-game skin sheet, or from a made-up look                        |
| `tones.ts`        | A picture's own strong colours, each as the palette's pair of its hue                                   |
| `sound.ts`        | Small sounds made from tones and hiss; `sfx` is the shared set, one mute for all                        |
| `dom.ts`          | `el`, `icon`, `amount`, `when` (draws a part again only when it changes), `say` and a few more          |
| `purse.ts`        | Leaf and Coins, shared by every page of the game: both Leaf's, only shown                               |
| `pursebar.ts`     | The purse as a page shows it, its numbers rolling; things that fly across it; a closed Leaf button      |
| `shell.ts`        | How a game that is a place in the town and the town speak to each other                                 |
| `postcard.ts`     | What a game leaves for the town to read about it while nobody is in it                                  |
| `net.ts`          | Everything asked of the world outside the page: the server, storage, the address                        |
| `live.ts`         | Where the game is being played, who the member is, and the cards for when it is shut or let go of       |
| `play.ts`         | A game Leaf owns: its state from Leaf, commands to it, holding off, a waiting look while it answers     |
| `keep.ts`         | Keeping view settings in the browser, or in the tab only                                                |
| `presence.ts`     | Telling the server where in the game the member is, and hearing who else is about                       |
| `realtime.ts`     | Being in a live room on Leaf: who is there, and where each is to be drawn now (`joinLive`)              |
| `clocksync.ts`    | Leaf's clock as a page can know it, from pings (`ClockSync`)                                            |
| `country.ts`      | Being in the country's room: who the player hears, where, and the marks (`joinCountry`)                 |
| `emotes.ts`       | The emotes others see (wave, cheer, laugh, heart): their pictures, for the page and a canvas            |
| `standin.ts`      | A stand-in server, storage and live connection (`FakeSocket`) for tests; no page loads it               |
| `standin-gl.ts`   | A stand-in graphics card and canvases for tests: it writes down what it is asked; no page loads it      |
| `standin-size.ts` | The stand-in page's size watcher (`ResizeObserver`), which `aPage()` puts in place; it never calls back |

With a mouse, Chromium makes no click when what a press began on is replaced before the release, so
nothing is drawn again under a held mouse button: `when` waits for its next call after the button
lifts, and `unheld(fn)` (which `refresh()` uses) for the tick after the click.

A button that spends asks to be pressed again (`pressedTwice(life, spend, redraw)`, drawn with
`asking(spend)` and `asksAgain`). The kit holds the rule, not the callers: the second press must be
the very next press on the page (a pointer going down, or Enter or Space; Tab is not a press), on a
button that shows the question `asksAgain` drew for the same spend, on the page and not hidden.
Any other press first, and once it is over the button is drawn as it was. A press on a button that
does not show the question is a first press, so a wait the player cannot see never spends.
`spend` names what the press is for and the price its button says (`{ on, price }`): a press for
another thing, or at a price changed since, only asks. `life` is what the player is looking at
while it waits, the tab on show, the card on top or what the hand holds (`Scope.turns` gives one
for each): leaving it ends the wait. A held key saying itself again is still the first press
(`keys.ts`). `tappedTwice` is the same for a spend a game also takes two taps in a row for off the
page's buttons (the Works' yard). `unask()` stops the button waiting at once, as four seconds left
alone do, and the keyboard on it stays on the button drawn in its place. The kit hears each press
first (`heard`); tests press with `press()` (`standin.ts`), on `aPage()` to press on buttons.

**What opens over the page** (`dialog.ts`). A page's panel calls `dialog(panel, titleElement, close)`
as it opens and the function it returns once it has closed: the panel is a dialog named by its
title, the focus goes into it, Tab goes round inside it, Escape calls `close`, and as it goes the
focus goes back to where it was, if the keyboard was the last used in it. Layers stack: Escape puts
away the newest only, and the page's own keys never hear that Escape. A pinned card is a layer
(`layer`), and so is the kit's notice (`close` null: Escape does nothing; it must be answered).

**Scopes** (`scope.ts`). Something that outlives what it was for acts on what came after it: a
listener left on a button after its press, a timer that clears a newer hover, an old letter's fade
that hides a new letter.
So the browser's listeners, timers, frames, observers and sockets are asked of a scope: `on`,
`after`, `every`, `frame`, `observe` (a node's changes, or its size) and `socket`, each giving back
how to let go of it alone, `child()` for a scope that closes with its parent and may close first,
and `turns()` for one child at a time, for whatever is on show now. `close()` lets go of everything the scope still holds, its children's too, the newest first;
closing twice is closing once, and a closed scope starts nothing. An owner holds one scope, and each
thing that comes and goes under it (a press, a letter, a board rising, a panel) a child of it, so
that what ends one ends all it held. `scope.ts` is the one file that may call those primitives
itself (`bun run lint` holds that).

`tools/drive.ts` drives a built page in headless Chromium and takes screenshots; its header says how.
Its `audit` step (`tools/audit.ts`) lists what keeps a player from reading or reaching the page as
it is: controls with no name, no focus look or no way in by Tab, small words, words too faint for
what is behind them, crowded small targets on a phone, and dialogs that are not one.
`tools/tests.ts` (`bun run test`, in `bun run verify`) runs every workspace's tests, each in its own
folder as `bun test` there runs them, each file in a process of its own, four at a time, and one
workspace at a time for every eight processors: about a minute and a half here, where one workspace
after another took five.
`tools/pages.ts` (`bun run pages`, the end of `bun run verify`) builds every app's page as the image
does: the Dockerfile's page stage copied by `.dockerignore` into a folder of its own, its production
install and `bun build index.html --minify`, so a page that only builds here is found here.

**The guards** (in `bun run verify`, and CI). `bun run lint` is oxlint with `.oxlintrc.json`, whose
own rules are in `tools/lint-rules.mjs`: the browser's primitives only through a scope, no `let` at
the top of a module, no hook framework, and for what ships, files of at most 500 lines (blank lines
and comments aside), functions of at most 90 and branching of at most 15. `bun run imports`
(`tools/imports.ts`, on what `Bun.build` builds for each page and the API and what `bun check
--explainFiles` lists for each TypeScript project, `tools/graph.ts`) fails a loop of imports a build
waits on, an app importing another or the kit an app (types too), the games' rules importing the
kit, the figures or an app or reading the DOM, and each import into review code a page or the API
reaches, review code's own too, by build, with the whole way to it printed; a project TypeScript does
not pass fails it too. `bun run clones` (`tools/clones.ts`) fails code copied between two apps or
packages: a run of 70 tokens or more, comments and spacing aside. Where code today breaks those
lines, each count is held (`tools/ratchet.ts`) one of two ways. The lint's, by file and rule, are
held to the base branch's (where the branch left origin/main, or in CI the merge commit's first
parent), counted alike in the working tree and in the base's tree, read with `git archive`: anything
new or more fails, and anything fewer passes with nothing written down, as the next change is held
to the lower count. The imports' and the copies' are across files (a loop, a pair of files), so two
changes that each pass could make one together: they are held to a baseline in `tools/baseline/`,
and anything new or more fails, and so does anything fewer until the baseline is lowered with it
(`bun run imports --lower`, `bun run clones --lower`), which never adds or raises a count; a baseline
above the base branch's fails, so a change cannot raise its own. Either way a file moved keeps its
counts (git's rename detection, so `git add` it); a baseline that names it by its old path asks for
`--lower`, which writes the new one. With no origin/main to read, the checks fail and say to fetch
it. `bun
run budget` (`tools/budget.ts`) prints how many lines of source Bun builds for each page and the
API, by workspace, and fails nothing.

## Cards and tips

Anything shown or named in any of the games explains itself the same way, in `card.ts`, and a tip
is a card too: one box, one look, one placement, one behaviour.

**What a game gives it.** Each kind of thing is registered once, `register(kind, describe)`, where
`describe(id)` gives a description or null; from then on a thing is named by a reference,
`"kind:id"` (`"item:gear"`, `"trait:ember"`). A description (`face.ts`) has a `name` and, all
optional, an `icon` (a canvas, fitted to its slot by whole steps, or a kit icon), a `tag` under the
name (read as a sentence if it ends with a stop), a `glance` (what it is or does in one line, shown
first), an `aside` at the right of the head (a price, stars), `chips` (labelled, each a reference
or a `hint`, a sentence that is then its own card), `stats` (label and value, three to a row, each
optionally `raised` or `lowered`, a reference or a `hint`; with a text among them, a heading, they
are a sheet instead, a line each with the number at the right), `sections` under labels
(sentences whose named things are linked where their names are, a sum of rows to a total, each row
linked to where it comes from, a table, a list of things), `blocks` (a bold title, a note at its
right, words in the reading face; `line` puts them on one line, `lit` picks one out), `rows` (a
small label and things, as icon and name, as pictures only, or as tiles; each may be lit, tagged,
counted, given a note, locked with what opens it, or drawn as "this, an arrow, that") and
`actions` (buttons, shown only on a pinned card; one showing only a picture says its `hint` when
pointed at; one that is `off` says why, its `about`, under the buttons when it is pressed: `face.ts`'s
`sayWhyOff`). Everything a card names has its own card. A tip's words, `tip(el, title, text)`, are
a thing with no kind of its own (`said(title, text)`): a name and a glance.

**How a thing becomes a target.** An element: `link(el, ref)`; with `{ acts: true }` for one that
does something of its own when clicked (buys, picks up), and `{ side: true }` for a card to its
side. `tip(el, title, text)` links an element to its words, as acting when it is a control.
`thing(ref)` is the standard small picture of a thing, icon and name, already linked: lists of
things are built from it. Something drawn on a canvas: the game hit-tests and calls
`point(ref | null, x, y, w, h)` as the pointer moves and `pick(ref | null, x, y, w, h)` on a click
or tap; `surface(canvas)` tells the cards a press there is the game's to read; `tipAt(box, title,
text, by)` (`{ pin: true }` for a long press) and `tipTo` say words about something drawn there.

**How it behaves.** With a mouse, coming onto a target shows its glance at once (its head and its
line, as wide as its words), and resting on it for a moment grows that into its card; leaving hides
it; a click pins it, and a click on it again, a click elsewhere, its close button or Escape puts it
away. With a finger a tap pins it (a long press, on a target that acts), and it stays until put
away: a sheet the window's width along the bottom, above the game's own bar (each game sets
`--sheet-floor` to that bar's height), or along the top, under what hangs from the game's top bar
(`--sheet-top`, where that ends), where the bottom would cover the target; a tap elsewhere puts it
away. Every pinned card has a close button in its head, and the town puts any
card away as it goes through a door. Inside an open card, a thing pointed at says its glance beside
it, and pressed is followed: its card takes the place, with a back arrow (a button that acts does
its own thing). One card is up at a time. The keyboard: a focused target shows its card and Enter
pins it. While the game drags something it calls `hold(true)`, and no card opens until
`hold(false)`; `show(ref)` still shows what letting go would do. `watch(fn)` tells a game what is
pointed at and what is pinned; `refresh()` draws the card again from a fresh description (under a
held mouse button, once it lifts), and `settle()` puts it back beside its target after the page has
been laid out again. A passing card goes when its target leaves the page or, unless the keyboard's
focus showed it, when the mouse is on something else, even if the target was drawn again under the
mouse and never had a `pointerleave`.

**Where it goes** (`place.ts`, one rule): never over what it is about, always inside the window,
floating over the page so that it moves nothing. Above the target where it fits whole, else below,
else to a side (a side first with `side`), staying on the side it was on when drawn again; where it
fits whole nowhere, in the largest room beside the target, no taller than that room, and it
scrolls. A sheet goes along whichever edge does not cover the target.

The rules of all that (`Deck`, `partsOf`, `place.ts`) touch no page and are tested in
`card.test.ts` and `place.test.ts`; `review/tips.ts` checks the keyboard and a long press in a
browser.

## Live, on the guild's server

Every page plays on the guild's own server (Leaf), and awaits `start()` (`live.ts`) before anything
else. It asks `GET /v1/game/hello` on the page's own origin: anything but its answer means there is
no Leaf, and the page shows `serverCard(line)` in its own words. With Leaf it asks
`GET /v1/game/me`:

- **Known.** The game is live, as that member. The purse is Leaf's word and nothing else: its
  `Balances` (Coins and Leaf as one moment of its ledgers had them, and that moment's version),
  from `/v1/game/me` and from every play answer, of which the purse keeps the newest (`fromLeaf`);
  a page never takes Leaf or Coins itself, and nothing of either is kept in the browser. Only a
  game's command on Leaf takes Leaf: `leafOpen()` is true while hello's `leaf_spending` is
  (`leafSpending`), and a page offers such a command only then. Whether the country is open is
  hello's `country` too (`countryOpen()`): a page asks nothing of the country while it is shut. Every other Leaf button is passed
  to `closeLeaf`, which always shows it closed, with the tip "Leaf spending opens after the
  play-test." while spending is off and "Leaf cannot be spent here yet." while it is on. A page
  that is the whole window listens to the member's own events (`followLeaf`) and asks Leaf again a
  moment after any arrive, and as it comes back into view (`followPurse`). A command's answer
  brings the purse with it, so nothing is asked after one. A game may show the Coins a command
  pays or takes at once (`send`'s `coins`) until Leaf answers it; they go as that answer's word is
  taken, so a purchase on its way is never shown undone, nor twice. The town and a game in its frame
  each tell the other Leaf's newest word (`passPurse`, the shell's `{ town: "purse", purse }`).
- **Known as a guest** (`guest: true`: signed in, not in the guild). The game is live, as them,
  with no Leaf (`asGuest`): `leafShown()` is false, so no page shows a Leaf number, and every Leaf
  button's tip is "Leaf is earned by raiding with Sequoia." (`leafShut()`). `followLeaf` and
  `keepLeaf` listen to nothing, and no page asks `/v1/me...` or the guild's news.
- **Signed out (401).** The gate: a card with the title "Guild Town" and one button, "Sign in with
  Discord", which sends the whole window to Leaf's own sign-in (`/v1/game/sign-in?to=<this page>`)
  and comes back. Anyone may sign in so, with or without a Minecraft account linked; nothing goes
  there by itself. In the town's frame it is the "Signed out" card, whose button goes back to town.
- **Asked to link** (`ask_link: true`: signed in with Discord alone, with no Minecraft account
  linked, member of the guild or not). The game is live, as them, a guest with no skin; before the
  town opens, `askToLink` (`account.ts`) shows a card that says so, with "Link account" (the
  `sign_in` address the server gave, with the page's address on the end) and "Later", which is
  remembered until the tab closes. In a Discord call, where the guild's sign-in cannot open, the
  button is "Link in browser": it opens that address in the player's browser, outside Discord, to
  come back to Leaf's own town (`openOutside`, as the legal links do). The settings menu's Account
  tab (`account.ts`) says how the player signed in, has the same button, and signs out; in a call it
  is only on the page Discord frames, which knows Leaf's own address, and has no Sign out, as Discord
  signs the player straight back in.
- **Not a member (403)**, from a server that lets in only members (the guild's own lets in guests),
  or **trouble (5xx, no answer)**: a card says so, with one button.

The cards are `shutCard`: a `k-paper` with a title, a line if it has one and its button, in place of the page.

**Games Leaf owns** (`play.ts`). A game on Leaf's play service keeps nothing of itself in the
browser: `openPlay(game, reader, { player })` fetches its state (`GET /v1/game/play/<game>`), read
into the game's own types by `reader`, and an answer made by rules other than the page's own (each
answer says their version, `rules`, which the page was built with too) loads the page again: once for
each version of Leaf's within half a minute, so a deploy half done shows the "closed" card instead of
going round. And
`send(command, predict)` gives the command an id, queues it and returns at once, with a promise of
Leaf's answer: what it did (the game's notes) or the code it was refused with. Commands go in
order, one request at a time, as many as are waiting in each (up to 32), and after a network
failure, or Leaf having trouble or asking to slow down, the same request goes again with the same
ids, so nothing is done twice; a request unanswered by the kit's deadline (ten seconds, `net.ts`)
is let go and counts as no answer. Each batch carries `player`, who the page believes it is; on
`not_you` (signed in as somebody else since) nothing more is sent and the page loads again. A state
Leaf cannot read (`state_unreadable`) stops the page with `unreadableCard()` ("Your game could not
be read. It has been kept; tell the guild."), sending nothing again, once it has been asked again
each second for 30 seconds (`NOT_YET`), as a Leaf before this one during a deploy answers it. As
the page is hidden or put away,
everything Leaf has not answered goes, in order, in one request that outlives the page.
`close()` puts a play away: what is waiting is sent so, and answered `put_away`, and the play hears
the page no more. Where its line to Leaf is (idle, reading, sending, waiting to send again,
stopped) is one value, moved only by `stepLine`; a stop answers everything waiting with why. A page in view reads its state
after a minute without a call (`STILL_HERE`), so its copy is never long behind Leaf's, and as it
comes back (`outside.wake`), but for a game answered short, which asks for its own reads; a visit
does neither, nor does a page while `away()` (the town, while a game is open over it). Leaf counts a
player's time from where they are and what they do (`presence.ts`, the live rooms, their commands),
not from these.
`predict` is the copy after a command the shared rules can work out
without Leaf, shown at once; each answer's state takes the copy's place (with what is still waiting
worked out again on top), and `onState` tells the page when that is not what it was showing.
`refresh()` asks for the state again, one question at a time; its answer is let go if a command
was sent meanwhile, as that command's answer is newer. What ends the page at the opening (signed
out, a state Leaf cannot read, nothing to visit) ends it here too, told to `onTrouble`; any other
failure is let go, for the page to ask again. A game whose page keeps a copy of its own
(the Works) is answered short (`reader.short`): a batch's answer is not the state, `onAnswer` gives
it to the page with each command and its answer, and only a read takes the copy's place;
`refresh(differs)` says the tick at which the page found its copy not to be Leaf's, which Leaf
logs. A command only Leaf can answer is shown when Leaf answers, and `makeHold()` is the one rule for
holding off meanwhile: its answer may change what a later command means, so nothing more is done
until it comes, but a purchase may follow a purchase. `waitingLook(element, answer)` gives what was
asked for the waiting look (`k-wait`) once Leaf has taken more than 150 ms.

**Who is here** (`presence.ts`). A live page says where the member is (`here("town" | "camp" |
"works" | "table")`) every half minute and at once when it changes. Whether their character stays
in town after they go is the town's to say, from Leaf's town (`stay(on)`, told at once when it is
news); a page that has not been told says nothing of it, and Leaf keeps what it had. The answer, everybody
seen lately and those gone in the last day who stay (`Resting`, with when each was last seen),
goes to whoever `hearPresent`s. Each says whether they are a guest. Each call says too what the
page is on (`device()` in `live.ts`: a phone when its window was under 700 CSS pixels wide at
sign-in, else a desktop), for the staff's record of who played. While the page is in a live room of
the place it is at (`realtime.ts` says so at each welcome), the room keeps where the member is, and
the half-minute call only asks who is about (`GET`); a change of staying is still told. The room
says whenever who is where changes (`about`), and the page asks at once (`askAgain`), as it does at
each welcome. Answers are taken in the order they were asked for: one that comes after a later one
is dropped. Everybody listed says when Leaf last saw them (`seen`).

**Live** (`realtime.ts`). `joinLive(room, ears)` puts the player in one of Leaf's live rooms (the
wire and the rooms are in `@sequoia-leaf/core`'s `live.ts`) and keeps them there: the connection
is opened into the room (`livePath`, with the page's `device`), and after a drop it connects again
and says where the player is again. `away(true)` steps out of the room on the open connection (Leaf
is sent `leave`, and again on any connection that comes back meanwhile), and `away(false)` joins
again on it (`join`, then Leaf's welcome), so a page going out and in opens nothing; `state()` says
where the page stands with its room: in, away, joining, down for how long, or let go. It waits a quarter of a second, then half (half to begin with
when Leaf said it is restarting, 1012), then a second each time for the first thirty seconds, two
for the next minute and five after that, each with up to a quarter more by chance (`retryAfter`).
When the page is shown again, gains focus or the network comes back (`wake` in `net.ts`), a try
waiting its turn goes at once, though never within a second of the last; an open connection is
pinged at once instead. An open connection on which nothing has come from Leaf for fifteen seconds,
with a ping out unanswered for five (`silent`), is closed and opened again. A browser cannot see why
a connection would not open, so after three tries in a row that did not, and every fifth after
that, it asks `GET /v1/game/me`: signed out (401), it lets go as below; anything else, or no
answer, and it keeps trying. Why a connection closed is its close code alone: told the player
opened the game live elsewhere, or their session ended, it lets go (`status("replaced")`,
`"signedout"`) and shows nobody any more. Each
connection learns the room afresh (who is there, their tracks, Leaf's clock), and its picture
replaces the old one only at its welcome, so nothing of one connection is mixed with another's.
`ears` hear the roster on each `welcome` (saying whether it follows Leaf restarting, 1012, when
whoever is missing may only not be back yet), who `joined` and `left`, and each `act` (one of core's
`ACTS`). The page says where its player is with `move(step, jumped)` as often as it likes: it goes
at most 20 times a second and only when it changed; starting, stopping and a jump at once, even
with a move waiting its turn (`sendIn`), and the last change always. Each frame the page asks
`sample(id)` where somebody is to be drawn: their motion 100 ms behind the newest snapshots as they
reach the page (`Playout`: the page's clock less the time all but the slowest tenth of the latest 40
took to come, less 100 ms, settling to a new delay by a tenth of the time passing at most), between
the snapshots either side, where the newest has them past it, and never on the way across a jump.
So nobody is ever drawn anywhere they have not been, however slow or uneven the network. Leaf's clock
(learnt from pings, by the quickest) is for what goes by Leaf's time. Without Leaf it opens
nothing, and nobody is ever there. Drawing the others is the page's.
A room with frames of its own gives `joinLive` its encoder for moves (the third argument), and
hears whatever this file does not read with `ears.own`: a text, while the page is in the room, or
a binary frame, once welcomed. `same` compares every field a page's motion has, a room's own too.

**The country** (`country.ts`). `joinCountry(ears)` puts the player in the country's room (core's
`country.ts` is the wire) on `joinLive`'s connection, and keeps what they hear of it: who (the
welcome's roster, then `met` and `parted`), where (`sample(id)`, with how they go, on foot or in a
trap, as `joinLive` samples any room), what they do (`act`), and the marks (`marks()`, put, changed
and gone). The player is heard by nobody until the page says where they are, `move(step, mode,
jumped)`, in whole sixteenths of an art pixel from the country's corner; a change of mode alone is
sent too. `watch(room)` asks to be told, beside the country, what one visit's room is told (null
stops): `ears.watching` hears Leaf say so, then `ears.did` and `ears.changed` what that room hears,
as `joinLive`'s ears do. Once a watch has been asked for, the kit says again after every welcome
what it would watch, nothing too: a reconnect keeps a watch, and one ended while the connection was
down is ended. Everything else it knows starts again at each welcome. Only the Works' country review page uses
it yet (`apps/works/review/country.ts`).

Once a connection has let go for good, `letGoCard(why, again)` puts the
kit's card for it over the page, which plays on beneath: "Playing somewhere
else" with "Play here" (`again`, to take the room back), or the "Signed out"
card, whose button signs in with Discord.

All of it reaches the server through `net.ts`, which tests replace with `standin.ts`; the tests
read the server's own contract files (`contracts/leaf-api-v1.json`, and `contracts/game/` through `contracts/game.ts`).
