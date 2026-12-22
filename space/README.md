# The space age: ships

Draw a ship, crew it, fight it in open space, see what silenced its guns, change it, go again.

This folder stands alone. It takes nothing from the rest of the repo, and `node tools/fence.mjs`
fails if it ever does.

## What it is made of

- `rules/` is the game without a screen: designs, edits, fights. Rust, built twice from one source:
  natively to fight thousands of ships, and to WebAssembly for the page (and later a server).
  The same start gives the same fight, bit for bit, on both (`tools/same.mjs`). Edits and commands
  are plain data.
- `lab/` breeds designs against each other and says which ideas win.
- `web/` is the page: TypeScript, three.js for the picture, Solid for the panels.

Passed over: TypeScript for the rules (too slow to search designs), Godot and Bevy (heavy on a
phone, poor text and buttons), a 2D sprite library (no light, and light is how a dead room reads).

## Rules worth knowing

- A ship has lost when it has not been able to shoot for ten seconds.
- Space is continuous. Only the inside of a ship has squares.
- Shots are real. They cross the cross-section square by square and hit what is in the way.
- Power, heat, air and charges are the only things parts share. Combinations come from those.
- Engines push away from their nozzle. Side thrust is a short burst for dodging.

Numbers live in `rules/src/parts.rs` and at the top of `rules/src/fight.rs` and `rules/src/fight/space.rs`.

## Commands

```sh
cd web && bun install
tools/check.sh                 # fence, types, build, rule tests, page and native agree
tools/publish.sh               # build and serve on 127.0.0.1:4400
tools/try.sh 14                # breed twice, print who beats whom (about 35 s)
target/quick/lab duel Lamp Brick 3
node tools/smooth.mjs          # frame times on the RTX 5090
```

Browser tools refuse to run on anything but the RTX 5090 (or software) and are always muted.
