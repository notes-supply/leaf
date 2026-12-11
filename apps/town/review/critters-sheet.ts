// bun apps/town/review/critters-sheet.ts <out-dir> [<width> <height>]
// The Critters stage's scenery as pictures, drawn off the page: each habitat as its strips lie, and the hollow.
import { mkdirSync } from "node:fs";
import { join } from "node:path";

import { HABITATS } from "@sequoia-leaf/critters/shapes.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { paintHollow } from "../src/critters/hollowart.ts";
import { NEAR_TALL, paintHabitat, paintSky, TILE } from "../src/critters/scenery.ts";
import { makeSpritesSliced } from "../src/sprites.ts";
import { drawOffPage, pngTwice } from "../src/video/canvas.ts";

const [out = "", wide = "320", tall = "190"] = process.argv.slice(2);
if (out === "") throw new Error("usage: critters-sheet.ts <out-dir> [<width> <height>]");
const [w, h] = [Number(wide), Number(tall)];
mkdirSync(out, { recursive: true });
drawOffPage();
const now = (): Promise<void> => Promise.resolve();
const sprites = await makeSpritesSliced(now);

async function habitatPicture(habitat: (typeof HABITATS)[number]): Promise<void> {
  const horizon = Math.round(h * 0.6);
  const strips = await paintHabitat(habitat, sprites, horizon, h, now);
  const { c, g } = makeCanvas(w, h);
  g.drawImage(paintSky(w, horizon, Math.round(w * 0.7)), 0, 0);
  for (let x = 0; x < w; x += TILE) {
    g.drawImage(strips.far, x, 0);
    g.drawImage(strips.ground, x, horizon);
    g.drawImage(strips.mid, x, 0);
    g.drawImage(strips.near, x, h - NEAR_TALL);
  }
  await Bun.write(join(out, `${habitat}-${w}x${h}.png`), pngTwice(c));
}
await Promise.all(HABITATS.map(habitatPicture));
const hollow = await paintHollow(sprites, w, h, { x: 0, y: 0, w, h }, () => Promise.resolve());
const { c, g } = makeCanvas(w, h);
g.drawImage(hollow.back, 0, 0);
g.drawImage(hollow.front, 0, 0);
await Bun.write(join(out, `hollow-${w}x${h}.png`), pngTwice(c));
console.log(`Written to ${out}`);
