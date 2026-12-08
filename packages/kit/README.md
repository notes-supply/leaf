# The kit

The look and plumbing every page of the guild's game shares: the palette and frames, buttons, the
font, one card for anything to explain itself, pixel-art drawing, the member's skin, sounds, the
purse, and talking to Leaf.

```html
<link rel="stylesheet" href="../../packages/kit/src/kit.css" />
```

```ts
import { amount, el, icon } from "@sequoia-leaf/kit/dom.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
```

An app lists `"@sequoia-leaf/kit": "workspace:*"`. `demo/index.html` shows every piece on one page
(`bun build demo/index.html --outdir demo/dist`).

## Where things are (`src/`)

**Look**

- `kit.css`, `frames.css` the pieces and their pixel frames (Firefox uses PNG frames, `tools/frames.ts`)
- `palette.ts` colour ramps · `tones.ts` a picture's own colours on the palette · `mark.ts` the town's mark

**Drawing**

- `pix.ts` rectangles, typed pictures, outlines · `painter.ts` WebGL2 and Canvas 2D painters, sheets, layers
- `atlas.ts` the one texture of small pictures · `text.ts` words on a canvas · `signs.ts` bubbles and prompts
- `skin.ts` a figure and face from a block-game skin · `util.ts` canvases, numbers, noise · `pace.ts` frame pacing

**Page**

- `dom.ts` `el`, `icon`, `amount`, `when`, `say` · `scope.ts` listeners and timers let go together
- `card.ts` (with `face.ts`, `place.ts`) cards for anything · `tip.ts` tips · `dialog.ts` what opens over the page
- `press.ts` long presses · `keyboard.ts` the keyboard layout · `sound.ts` small sounds, one mute
- `purse.ts`, `pursebar.ts` Leaf and Coins · `keep.ts` settings in the browser
- `shell.ts` a game in the town's frame, and the town

**Leaf**

- `net.ts` everything asked of the outside: server, storage, address · `live.ts` who and where the member is
- `play.ts` a game Leaf owns: state, commands, waiting · `realtime.ts`, `clocksync.ts`, `presence.ts` live rooms
- `country.ts` the country's room · `emotes.ts` emotes

**Tests**

- `standin.ts` a stand-in server, storage and socket · `standin-gl.ts` a stand-in graphics card

`tools/` holds the repository's checks (`lint.ts`, `imports.ts`, `clones.ts`, `tests.ts`, `budget.ts`),
the page builder (`build-pages.ts`), and the headless-browser drivers (`drive.ts`, `audit.ts`).
`review/` holds pages and scripts for looking at the kit in a browser.
