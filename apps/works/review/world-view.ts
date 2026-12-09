/**
 * The country alone on the new renderer, for pictures: `window.look(x, y, scale)` draws it with the
 * camera there (`scale` in screen pixels a tile). Built with `world-view.html` beside it; the world's
 * files are fetched from `world/` next to the page.
 */
import { readWorld } from "@sequoia-leaf/world";

import { grey } from "../src/grey.ts";
import { CountryView, names } from "../src/view/country.ts";

const ratio = window.devicePixelRatio;
const make = (): HTMLCanvasElement => {
  const c = document.createElement("canvas");
  c.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;image-rendering:pixelated";
  document.body.append(c);
  return c;
};
const [ground, words] = [make(), make()];
const card = ground.getContext("webgl2", { antialias: false });
const g = words.getContext("2d");
if (card === null || g === null) throw new Error("no WebGL2");
const world = readWorld(await (await fetch("world/world.json")).text());
const view = new CountryView(card, {
  world,
  ground: await grey("world/ground.png"),
  height: await grey("world/height.png"),
  sites: await grey("world/sites.png"),
});
Object.assign(window, {
  look(x: number, y: number, scale: number): string {
    // The window's size as it is now, so the picture fills it however it was opened.
    const [w, h] = [Math.round(innerWidth * ratio), Math.round(innerHeight * ratio)];
    for (const c of [ground, words]) [c.width, c.height] = [w, h];
    const cam = { x, y, scale: scale * ratio };
    // Drawn until every tile in view is made (a frame makes some at most), so no picture is taken half filled.
    for (let n = 0; n < 256; n++) {
      view.draw(cam, w, h);
      if (view.complete) break;
    }
    names(g, world, cam, w, h, ratio);
    return `${w}x${h}`;
  },
  world,
});
document.title = "ready";
