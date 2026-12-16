import { CREAM, GOLD, GREEN, INK, PAPER, SKY } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { bake, type Body, type Dir, FOOT_X, FOOT_Y, lookFor, paintSkin, posed, WALK } from "@sequoia-leaf/kit/skin.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";
import { type Building, shop, WEST_GATE } from "@sequoia-leaf/world/city";

import { IRON, type Sprite } from "../art/pal.ts";
import { tree } from "../art/woods.ts";
import { front } from "./front.ts";
import type { Hat } from "./neighbours.ts";
import { room } from "./rooms.ts";
import { hostAt, type Streets, threshold, type Walk } from "./walk.ts";
import { bar, lamp, planter, pool, roofOf, WOOD } from "./woodwork.ts";

export interface Surface {
  stretch(c: HTMLCanvasElement, x: number, y: number, w: number, h: number, alpha?: number): void;
  rect(x: number, y: number, w: number, h: number, colour: string, alpha?: number): void;
}
export interface Window {
  left: number;
  top: number;
  w: number;
  h: number;
  k: number;
}
interface Item {
  readonly y: number;
  readonly draw: () => void;
}

function shadow(): Sprite {
  const { c, g } = makeCanvas(18, 9);
  ell(g, 9, 4, 8, 3, "#1b0e2540");
  ell(g, 9, 4, 6, 2, "#1b0e255e");
  return { c, ax: 9, ay: 4 };
}
function post(): Sprite {
  const { c, g } = makeCanvas(68, 79);
  ell(g, 34, 65, 33, 13, "#ffb34e16");
  ell(g, 34, 65, 18, 8, "#ffbf5b25");
  ell(g, 34, 65, 8, 3, "#24112880");
  R(g, 32, 20, 5, 45, INK);
  R(g, 33, 21, 2, 43, IRON[3]);
  for (const [y, w] of [
    [60, 11],
    [55, 7],
    [30, 7],
    [25, 9],
    [17, 11],
  ] as const) {
    R(g, 34 - (w >> 1), y, w, 5, INK);
    R(g, 35 - (w >> 1), y + 1, w - 3, 1, GOLD[0]);
  }
  lamp(g, 34, 16);
  pool(g, 34, 16, 24);
  return { c, ax: 34, ay: 65 };
}
function seat(): Sprite {
  const { c, g } = makeCanvas(44, 23);
  ell(g, 22, 18, 22, 5, "#2012264d");
  for (const x of [3, 34]) R(g, x, 1, 5, 18, INK);
  for (const y of [0, 5, 11, 15]) bar(g, 1, y, 40, 4);
  return { c, ax: 22, ay: 19 };
}
function planterBox(): Sprite {
  const { c, g } = makeCanvas(35, 21);
  ell(g, 17, 17, 16, 4, "#26162b5f");
  planter(g, 4, 11, 27);
  return { c, ax: 17, ay: 18 };
}
function icon(draw: (g: Ctx) => void): Sprite {
  const { c, g } = makeCanvas(32, 32);
  draw(g);
  return { c, ax: 16, ay: 16 };
}
function hat(h: Hat): Sprite {
  return icon((g) => {
    const tint = h === "pine" ? GREEN[2] : h === "rust" ? SKY[5] : GOLD[1];
    const w = h === "straw" ? 8 : 6;
    R(g, 11, 11, 10, 5, INK);
    R(g, 12, 10, 8, 5, INK);
    R(g, 12, 12, 8, 4, tint);
    R(g, 13, 11, 6, 2, tint);
    R(g, 16 - w, 15, w * 2, 3, INK);
    R(g, 17 - w, 15, w * 2 - 2, 2, tint);
    R(g, 12, 14, 8, 1, WOOD[1]);
    R(g, 13, 13, 2, 2, CREAM);
  });
}
function small(l: Building): Sprite {
  const w = l.w * 2,
    h = l.h * 2,
    r = roofOf(l);
  const { c, g } = makeCanvas(w + 2, h + 6);
  R(g, 1, 2, w, h + 3, INK);
  R(g, 2, 5, w - 2, h - 1, WOOD[3]);
  R(g, 3, 2, w - 4, h - 4, r[3]);
  R(g, 1, 4, w, h - 6, r[2]);
  R(g, 0, h - 2, w + 2, 2, r[0]);
  R(g, w / 2, h - 1, 3, 5, INK);
  for (let x = 3; x < w - 1; x += 5) R(g, x, h + 1, 2, 1, GOLD[1]);
  return { c, ax: w / 2 + 1, ay: h + 4 };
}
function customer(id: string): Body {
  const look = lookFor(id);
  if (id === "traveller")
    Object.assign(look, {
      style: "short",
      top: "#44768a",
      detail: "scarf",
      trim: GOLD[1],
      legs: "#302638",
      hair: "#4d2729",
      light: "#895043",
    });
  if (id === "inn0")
    Object.assign(look, { style: "long", top: "#88403d", detail: "apron", trim: PAPER[1], hair: WOOD[2] });
  return bake(paintSkin(look));
}
const ease = (t: number) => t * t * (3 - 2 * t);
const swatches = [GREEN, ["#3e2e2a", "#6f4933", "#995e34", "#c28347", "#dbac59"]] as const;

/** The map and the street use the same lots. Roofs at map scale cost a tiny shared picture each.
 * The player, pedestrians, street furniture and fronts are sorted together at walking height. */
export class CityPaint {
  readonly #sprites = new Map<string, Sprite>();
  readonly #bodies = new Map<string, Body>();
  readonly #streets: Streets;
  constructor(streets: Streets) {
    this.#streets = streets;
  }
  #keep(id: string, make: () => Sprite): Sprite {
    const had = this.#sprites.get(id);
    if (had) return had;
    const made = make();
    this.#sprites.set(id, made);
    return made;
  }
  face(id: string): Body {
    const had = this.#bodies.get(id);
    if (had) return had;
    const made = customer(id);
    this.#bodies.set(id, made);
    return made;
  }
  #house(l: Building, far: boolean): Sprite {
    const id = `${far ? "mini" : "front"}/${l.use}/${l.w}/${l.floors}/${roofOf(l)[2]}`;
    return this.#keep(id, () => (far ? small(l) : front(l)));
  }
  *prepare(): Generator<void> {
    for (const l of this.#streets.shops) {
      this.#house(l, false);
      yield;
    }
    for (const id of ["traveller", "porter", "student", "cook", "inn0"]) {
      this.face(id);
      yield;
    }
    for (const l of this.#streets.lots) {
      this.#house(l, true);
      yield;
    }
  }
  draw(p: Surface, win: Window, t: number, walk: Walk | null): void {
    const { left, top, w, h, k } = win,
      right = left + w / k,
      bottom = top + h / k;
    const far = k < 0.24;
    const close = k >= 0.64;
    const actors: Item[] = [];
    const put = (s: Sprite, x: number, y: number, a = 1, scale = 1) => {
      const u = Math.round((x - left - s.ax * scale) * k),
        v = Math.round((y - top - s.ay * scale) * k);
      p.stretch(s.c, u, v, s.c.width * k * scale, s.c.height * k * scale, a);
    };
    const seen = (x: number, y: number, r: number) => x > left - r && x < right + r && y > top - r && y < bottom + r;
    const body = walk?.body;
    const person = (name: string, x: number, y: number, dir: Dir, pose: number, wear?: Hat | null, opacity = 1) => {
      const frame = posed(this.face(name), dir, pose);
      if (!frame) return;
      put(this.#keep("shade", shadow), x, y, opacity);
      put({ c: frame, ax: FOOT_X, ay: FOOT_Y }, x, y, opacity);
      if (name === "traveller" && dir === 3) {
        put(
          this.#keep("scarf", () =>
            icon((g) => {
              R(g, 12, 15, 8, 2, SKY[5]);
              R(g, 13, 16, 2, 6, SKY[5]);
              R(g, 13, 20, 2, 1, GOLD[1]);
            }),
          ),
          x,
          y - 12,
          opacity,
        );
      }
      if (wear)
        put(
          this.#keep(wear, () => hat(wear)),
          x,
          y - 18,
          opacity,
        );
    };
    const object = (key: string, make: () => Sprite, x: number, y: number) => {
      if (!seen(x, y, 90)) return;
      actors.push({
        y,
        draw: () =>
          put(
            this.#keep(key, make),
            x,
            y,
            body && body.y < y && body.y > y - 55 && Math.abs(body.x - x) < 23 ? 0.44 : 1,
          ),
      });
    };
    const light = walk?.reveal,
      openness = ease(walk?.open ?? 0);
    for (const l of this.#streets.lots) {
      const y = (l.y + l.h) * 16,
        x = (l.x + l.w / 2) * 16;
      if (
        x + 8 * l.w + 20 < left ||
        x - 8 * l.w - 20 > right ||
        y + 24 < top ||
        y - 220 > bottom ||
        l.stage > this.#streets.stage
      )
        continue;
      if (far) {
        put(this.#house(l, true), x, y, 1, 8);
        continue;
      }
      const near = body && Math.abs(x - body.x) < 8 * l.w + 8 && body.y < y - l.h * 16 && body.y > y - 190;
      const facade = () => {
        if (light !== l || openness < 1)
          put(
            this.#house(l, false),
            x,
            y - (light === l ? Math.round(openness * 24) : 0),
            light === l ? 1 - openness : near ? 0.32 : 1,
          );
        if (!close || !shop(l) || light === l) return;
        // A patch of light appears in the doorway as the walker approaches.
        if (body && Math.abs(body.x - x) < 24 && Math.abs(body.y - y) < 31) {
          p.rect(Math.round((x - 11 - left) * k), Math.round((y - 25 - top) * k), 22 * k, 25 * k, WOOD[0]);
          p.rect(Math.round((x - 10 - left) * k), Math.round((y - 5 - top) * k), 20 * k, 5 * k, GOLD[0]);
        }
        const chimney = x - 8 * l.w + Math.floor(l.w * 16 * 0.15) + 6;
        for (let i = 0; i < 4; i++) {
          const a = (t * 0.32 + i / 4) % 1;
          const size = 2 + Math.floor(a * 7);
          p.rect(
            Math.round((chimney - left + 14 * a + 3 * Math.sin(t + i)) * k),
            Math.round((y - top - 98 - (l.floors - 1) * 31 - 30 * a) * k),
            size * k,
            size * k,
            PAPER[1],
            0.26 * (1 - a),
          );
        }
      };
      if (l !== light) actors.push({ y, draw: facade });
      if (!close) continue;
      if (shop(l)) {
        object("streetlight", post, x - 8 * l.w + 8, y + 30);
        object("planter", planterBox, x + 8 * l.w - 12, y + 11);
      }
    }
    const a = WEST_GATE.x * 16,
      b = WEST_GATE.y * 16;
    if (close && seen(a, b, 600)) {
      for (const [dx, dy] of [
        [-335, 101],
        [-184, 89],
        [-87, 129],
        [112, 99],
        [201, 121],
        [295, 96],
      ] as const) {
        object("tree" + dx, () => tree(49, dx + 1281, swatches[dx < 0 ? 0 : 1]), a + dx, b + dy);
        object("streetlight", post, a + dx + 23, b + dy - 10);
        object("seat", seat, a + dx + 51, b + dy - 14);
      }
      for (const [i, name] of ["porter", "student", "cook"].entries()) {
        const f = (t / (i === 1 ? 32 : 22) + 0.13 + i * 0.37) % 1;
        const x = a + (0.5 - Math.abs(2 * f - 1)) * 635,
          y = b + ([-25, 12, 33][i] ?? 0);
        if (seen(x, y, 32))
          actors.push({ y, draw: () => person(name, x, y, f < 0.5 ? 2 : 1, WALK[Math.floor(t * 8) % 4] ?? 0) });
      }
    }
    if (walk && light) {
      for (const actor of actors.sort((a, b) => a.y - b.y)) actor.draw();
      actors.length = 0;
      const d = threshold(light);
      const f = walk.floor;
      const landing = ease(walk.landing);
      const supper = light.use === "kitchen" && walk.visit.supper;
      const drawRoom = (floor: number, fade: number, slide: number) => {
        if (fade <= 0) return;
        const s = this.#keep(`${light.use}/${floor}/${supper}`, () => room(light, floor, supper));
        put(s, d.x, d.y + Math.round(slide), fade * openness);
        const host = hostAt(light);
        person(
          light.use + floor,
          host.x,
          host.y + Math.round(slide),
          0,
          Math.floor(t * 2) % 7 === 0 ? 1 : 0,
          null,
          openness * fade,
        );
      };
      if (openness < 1)
        actors.push({
          y: d.y,
          draw: () => put(this.#house(light, false), d.x, d.y - Math.round(openness * 24), 1 - openness),
        });
      const offset = walk.fromFloor < f ? 1 : -1;
      p.rect(0, 0, w, h, INK, 0.44 * openness);
      drawRoom(walk.fromFloor, 1 - landing, landing * offset * 20);
      drawRoom(f, landing, (landing - 1) * offset * 20);
    }
    if (body && walk) {
      const goal = body.goingTo;
      if (goal)
        put(
          this.#keep("goal", () =>
            icon((g) => {
              for (let i = 0; i < 14; i++) {
                const a = (i / 7) * Math.PI;
                R(g, Math.round(16 + Math.cos(a) * 9), Math.round(16 + Math.sin(a) * 5), 2, 1, GOLD[2]);
              }
            }),
          ),
          goal.x,
          goal.y,
        );
      actors.push({
        y: walk.room ? Infinity : body.drawY,
        draw: () => person("traveller", body.drawX, body.drawY - body.lift, body.way, body.pose, walk.visit.hat),
      });
    }
    for (const actor of actors.sort((a, b) => a.y - b.y)) actor.draw();
  }
}
