import { addresses, regional } from "@sequoia-leaf/core/places.ts";
import { fontsReady, write } from "@sequoia-leaf/kit/text.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";
import type { Shop } from "@sequoia-leaf/world/city";

import type { Sprite } from "../src/art/pal.ts";
import type { Age } from "../src/city/ages.ts";
import { room } from "../src/city/rooms.ts";

const floors = [...addresses, ...regional].flatMap((shop) =>
  shop.rooms.map(({ title }, floor) => ({ shop, floor, title, age: 0 as Age })),
);
for (const scene of floors.filter(({ shop, floor }, i) => !i || (shop.green && floor === shop.rooms.length - 1)))
  for (const age of [1, 2, 3] as const) floors.push({ ...scene, title: scene.title + " · " + age, age });

await fontsReady();
const cols = 6,
  cell = 192,
  row = 178;
const { c, g } = makeCanvas(cell * cols, Math.ceil(floors.length / cols) * row);
for (const [i, { shop, floor, title, age }] of floors.entries()) {
  const b: Shop = {
    x: 0,
    y: 0,
    w: shop.site[2],
    h: shop.site[3],
    stage: 0,
    ward: 0,
    use: shop.id,
    look: shop.order,
    floors: shop.rooms.length,
  };
  const art = room(b, floor, false, shop.front.ages?.[age] ?? age, age);
  const x = ((i % cols) + 0.5) * cell,
    y = Math.floor(i / cols) * row;
  const draw = ({ c: sprite, ax, ay }: Sprite) => g.drawImage(sprite, x - ax, y + 148 - ay);
  draw("base" in art ? art.base : art);
  if ("layers" in art)
    for (const layer of art.layers) {
      const frame = layer.frames[Math.floor(layer.frames.length / 2)];
      if (frame) draw(frame);
    }
  write(g, title, x, y + 160, { align: "center" });
}
c.id = "shop-floors";
Object.assign(c.style, {
  position: "absolute",
  inset: "0",
  margin: "auto",
  width: "min(100vw, " + c.width + "px, " + (c.width / c.height) * 100 + "vh)",
  height: "auto",
});
document.body.replaceChildren(c);
