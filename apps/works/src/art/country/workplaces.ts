import { type Barrow, barrowLamp, barrows, type Stop, STOPS, type StreetArt } from "@sequoia-leaf/core/places.ts";
import { undergrowth } from "@sequoia-leaf/country/city/stops.ts";
import { BARK, EARTH, GREEN, PAPER, STONE } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { emblem } from "../../city/signs.ts";
import { bar, lamp, planter, roof, windowPane } from "../../city/woodwork.ts";
import { brush } from "../brush.ts";
import { arch, gear, planks, stones } from "../machines.ts";
import { bush, drawFern } from "../nature.ts";
import { CLAY, DARK, IRON, spr, type Sprite, STEEL } from "../pal.ts";
import { birch, pine, tree } from "../woods.ts";
import { ashlar, ROOFS } from "./sprites.ts";

const [plum, brick, moss] = ROOFS;
function streetArt(g: Ctx): StreetArt {
  return {
    ...brush(g),
    CLAY,
    DARK,
    EARTH,
    IRON,
    STEEL,
    STONE,
    moss,
    brick,
    plum,
    slate: STEEL,
    bar: (...a) => bar(g, ...a),
    planter: (...a) => planter(g, ...a),
    fern: (x, y, size, seed) => drawFern(g, x, y, size, GREEN, seed),
    roof: (...a) => roof(g, ...a),
    windowPane: (...a) => windowPane(g, ...a),
    ashlar: (...a) => ashlar(g, ...a),
    planks: (...a) => planks(g, ...a),
    stones: (...a) => stones(g, ...a),
    arch: (...a) => arch(g, ...a),
    gear: (...a) => gear(g, ...a),
  };
}

function workplace(stop: Stop) {
  const floor = 110;
  const { c, g } = makeCanvas(112, 112);
  const lights: { x: number; y: number; radius: number; power: number }[] = [];
  const vents: { x: number; y: number }[] = [];
  const moving: ((time: number) => Sprite)[] = [];
  const glow = (x: number, y: number, radius: number, power: number) => lights.push({ x, y: y - floor, radius, power });
  stop.paint({
    ...streetArt(g),
    lamp(x, y) {
      lamp(g, x, y);
      glow(x, y + 1, 52, 0.94);
    },
    glow,
    smoke(x, y) {
      vents.push({ x, y: y - floor });
    },
    animation(x, y, w, h, count, hz, draw) {
      const frames: Sprite[] = [];
      moving.push((time) => {
        const i = Math.floor(time * hz) % count;
        const item = frames[i];
        if (item) return item;
        const frame = makeCanvas(w, h);
        draw(brush(frame.g), i);
        return (frames[i] = spr(frame.c, -x, floor - y));
      });
    },
  });
  return { picture: spr(c, 56, floor), lights, vents, moving };
}

export const workplaces = STOPS.map((stop) => {
  let seen: ReturnType<typeof workplace> | undefined;
  return () => (seen ??= workplace(stop));
});

function supplies(stop: Stop): Sprite {
  const { c, g } = makeCanvas(48, 48);
  stop.cargo(streetArt(g));
  return spr(c, 24, 47);
}

function fernPatch(n: number): Sprite {
  const { c, g } = makeCanvas(48, 48);
  const tuft = bush(27 + n, 14 + n, n * 5, GREEN);
  g.drawImage(tuft.c, n % 2 ? 7 : 1, 15);
  for (const x of [9, 20, 39]) drawFern(g, x, 44, 8 + ((x * n) % 11), GREEN, n * 13 + x);
  return spr(c, 24, 47);
}

function canopy(seller: Barrow, n: number): Sprite {
  const { c, g } = makeCanvas(64, 64);
  const art = streetArt(g);
  const cloth = art[seller.awning];
  ell(g, 31, 58, 31, 5, "#20121c82");
  for (const x of [6, 53]) {
    bar(g, x, 13, 5, 48);
    R(g, x - 1, 58, 7, 4, STONE[0]);
    R(g, x, 58, 5, 2, STONE[2]);
  }
  planks(g, 9, 24, 46, 26, 333 + n);
  R(g, 10, 26, 44, 21, "#24152094");
  bar(g, 7, 37, 49, 4);
  planks(g, 4, 47, 56, 14, 349 + n);
  bar(g, 2, 45, 60, 5);
  for (const x of [5, 51]) bar(g, x, 49, 6, 12);
  for (let i = 0; i < 16; i++) {
    const dx = Math.round(6 * (1 - i / 15));
    const wd = 62 - 2 * dx;
    R(g, 1 + dx, i + 6, wd, 1, BARK[0]);
    for (let j = 0; j < 7; j++) {
      const a = 2 + dx + Math.round((j * (wd - 2)) / 7);
      const b = 2 + dx + Math.round(((j + 1) * (wd - 2)) / 7);
      const tint = j % 2 === 0 ? cloth : PAPER;
      R(g, a, i + 6, b - a, 1, i < 3 ? tint[1] : tint[2]);
      R(g, a, i + 6, 1, 1, tint[1]);
      if (i === 15) {
        R(g, a, 22, b - a, 4, tint[0]);
        R(g, a + 1, 22, b - a - 2, 5, tint[1]);
        R(g, a + 1, 22, b - a - 2, 2, tint[2]);
      }
    }
  }
  bar(g, 5, 3, 54, 4);
  bar(g, 22, 6, 20, 16);
  R(g, 24, 8, 16, 12, BARK[1]);
  g.drawImage(emblem(seller.place), 26, 9);
  lamp(g, 32 + barrowLamp.x, 63 + barrowLamp.y - 1);
  seller.display(art);
  return spr(c, 32, 63);
}

export const loadingBays = {
  workplace: workplaces.map((make) => () => make().picture),
  stock: [...STOPS.map((stop) => () => supplies(stop)), ...undergrowth.map((seed) => () => fernPatch(seed))],
  grove: [
    () => tree(57, 18),
    () => birch(46, 27),
    () => tree(41, 49),
    () => tree(78, 36),
    () => pine(44, 76, 15),
    () => pine(55, 92, 44),
  ],
  pavilion: barrows.map((seller, n) => () => canopy(seller, n)),
};
