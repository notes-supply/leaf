/** A workshop at the yard's native scale. The walls and floor are painted once.
 * Belts, machines and the member use the same poses as outside. */
import * as F from "@sequoia-leaf/factory";
import { bake, FOOT_X, FOOT_Y, lookFor, paintSkin, posed } from "@sequoia-leaf/kit/skin.ts";
import { type Ctx, makeCanvas, rng } from "@sequoia-leaf/kit/util.ts";

import { ALONG, marchAt, ride, TILE } from "../art/belts.ts";
import type { Art } from "../art/index.ts";
import { lookOf } from "../art/machines.ts";
import { boxIn, drawnFrom, heldIn, pointersOn } from "../big.ts";
import type { Character } from "../figure/character.ts";
import { out } from "../figure/out.ts";
import { shadeOf, yourLook } from "../figure/you.ts";
import { pageOf } from "../kinds/index.ts";
import type { Drawn } from "../kinds/kind.ts";
import { flatBelt } from "../kinds/tunnel.ts";
import { beltDir, cameFrom, dirAt, hooded } from "../tiles.ts";

function rect(g: Ctx, color: string, x: number, y: number, w: number, h: number): void {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
}

const wall = 32;
const ink = "#241422";
const brass = "#edab53";

export function room(w: number, h: number) {
  const width = w * TILE,
    height = h * TILE;
  const { c, g } = makeCanvas(width + 2 * wall, height + 2 * wall);
  const random = rng(43);
  g.translate(wall, wall);
  const r = (color: string, x: number, y: number, a: number, b: number) => rect(g, color, x, y, a, b);
  r(ink, -10, -30, width + 20, height + 43);
  // Brickwork, copper pipe, mullioned windows and iron-braced oak posts.
  for (let y = -28; y < 0; y += 5)
    for (let x = -6; x < width; x += 12) r(random() < 0.5 ? "#6a3835" : "#753f37", x + (y % 2) * 5, y, 11, 4);
  for (const y of [-27, -6]) {
    r("#3e2124", -6, y, width + 12, 5);
    r("#b56738", -6, y, width + 12, 2);
    r("#f29b4d", -6, y, width + 12, 1);
  }
  for (let x = 16; x < width; x += 32) {
    r(ink, x - 8, -23, 16, 17);
    r("#c2824c", x - 7, -22, 14, 15);
    r("#302039", x - 6, -21, 12, 14);
    for (const a of [-5, 1])
      for (const b of [-20, -13]) {
        r(b === -20 ? "#6592a6" : "#94c9cc", x + a, b, 4, 5);
        r("#c4e6d6", x + a, b, 1, 3);
      }
    r("#efae62", x - 9, -7, 18, 1);
  }
  for (let y = 0; y < height; y += TILE)
    for (let x = 0; x < width; x += TILE) {
      const rim = x === 0 || y === 0 || x === width - TILE || y === height - TILE;
      r(rim ? "#392534" : "#6c4137", x, y, 16, 16);
      r(rim ? "#604046" : random() < 0.5 ? "#995f45" : "#9d6348", x, y, 15, 15);
      for (let k = 0; k < 4; k++) {
        r(rim ? "#80544a" : "#ad6e4c", x, y + k * 4, 15, 1);
        r(rim ? "#50313b" : "#90583f", x + Math.floor(random() * 9), y + 2 + k * 4, 3 + Math.floor(random() * 4), 1);
      }
      r(rim ? "#c7925c" : "#714637", x + 1, y + 1, 1, 1);
      r(rim ? "#c7925c" : "#714637", x + 13, y + 13, 1, 1);
    }
  for (const x of [-8, width]) {
    r("#784034", x, -28, 8, height + 36);
    r("#be7440", x + 1, -28, 2, height + 36);
    for (let y = 0; y < height; y += 32) {
      r(ink, x, y, 8, 7);
      r("#656179", x, y + 1, 8, 4);
      r(brass, x + 3, y + 1, 2, 2);
    }
  }
  r("#442328", -8, height, width + 16, 10);
  r("#af663b", -8, height, width + 16, 3);
  r("#d18a4a", -8, height, width + 16, 1);
  for (let x = 0; x <= width; x += 32) {
    for (const y of [-28, height - 1]) {
      r(ink, x - 4, y, 8, y < 0 ? 28 : 12);
      r("#884733", x - 3, y + 1, 6, y < 0 ? 26 : 9);
      r("#c77b46", x - 3, y + 1, 1, y < 0 ? 26 : 9);
      r("#565066", x - 3, y + 3, 6, 4);
      r(brass, x - 1, y + 4, 2, 2);
    }
    if (x % 64 === 0) {
      r(ink, x - 4, -14, 8, 11);
      r(brass, x - 3, -12, 6, 7);
      r("#fff9ba", x - 2, -11, 4, 5);
      const light = g.createRadialGradient(x, -8, 2, x, -8, 42);
      light.addColorStop(0, "#ffca5080");
      light.addColorStop(1, "#ffbc4400");
      g.fillStyle = light;
      g.fillRect(x - 42, -30, 84, 66);
    }
  }
  // Daylight across the sill.
  const door = width / 2;
  r(ink, door - 17, height - 1, 34, 13);
  for (let k = 0; k < 4; k++) r(k === 0 ? "#ffe298" : "#be7544", door - 15, height + k * 3, 30, 2);
  for (let k = 0; k < 9; k++) r("#ffc45117", door - 15 - k, height - 2 * k, 30 + 2 * k, 2);
  return c;
}

export function hatch(g: Ctx, x: number, y: number, d: F.Dir, input: boolean): void {
  g.save();
  g.translate(x + 8, y + 8);
  g.rotate((d * Math.PI) / 2);
  const color = input ? "#67dfbd" : brass;
  rect(g, ink, -8, -8, 16, 16);
  rect(g, "#60424b", -7, -7, 14, 14);
  rect(g, ink, -6, -5, 12, 10);
  for (const b of [-7, 6]) rect(g, color, -6, b, 12, 1);
  rect(g, color, -5, -1, 9, 2);
  for (let k = 0; k < 4; k++) rect(g, color, 4 - k, -1 - k, 2, 2 + 2 * k);
  g.restore();
}

export function painter(art: Art, w: number, h: number) {
  const floor = room(w, h);
  const body = out()?.abroad.body ?? yourLook() ?? bake(paintSkin(lookFor("Pipwick")));
  const { c, g } = makeCanvas(floor.width, floor.height, true);
  g.translate(wall, wall);
  const put = (pic: HTMLCanvasElement, x: number, y: number) => g.drawImage(pic, Math.round(x), Math.round(y));
  const centre = (pic: HTMLCanvasElement, x: number, y: number) =>
    put(pic, x - (pic.width >> 1), y - (pic.height >> 1));
  let last: F.Yard | null = null;
  const at: Drawn = {
    i: 0,
    d: 0,
    grade: 0,
    look: 0,
    span: 0,
    open: true,
    x: 0,
    top: 0,
    w: 0,
    h: 0,
    foot: 0,
    cx: 0,
    z: 0,
    a: 1,
    real: false,
    ghost: 0,
    still: false,
    own: false,
    powered: true,
    working: false,
    r: -1,
    out: F.NONE,
    also: F.NONE,
    making: F.NONE,
    design: null,
    work: 0,
    t: 0,
    pace: 1,
    lead: 0,
    seenX: 0,
    seenY: 0,
    mem: {
      face: new Uint8Array(w * h),
      struck: new Uint8Array(w * h),
      puffAt: new Float32Array(w * h),
    },
    stand: (s, x, y) => put(s.c, x - s.ax, y - s.ay),
    put,
  };
  return {
    c,
    wall,
    draw(
      y: F.Yard,
      inputs: ReadonlyMap<number, readonly F.Item[]>,
      person: Character,
      t: number,
      lead: number,
      hover: readonly number[],
    ) {
      g.clearRect(-wall, -wall, c.width, c.height);
      put(floor, -wall, -wall);
      const steps = marchAt(t);
      const fresh = y !== last;
      last = y;
      for (let i = 0; i < y.kind.length; i++) {
        const k = y.kind[i] ?? F.NONE;
        if (k === F.NONE) continue;
        const x = (i % w) * TILE,
          z = Math.floor(i / w) * TILE;
        const d = dirAt(y, i);
        if (k === F.CRATE) {
          const r = F.holderOf(y, i);
          const input = y.holders.open[r] === 1;
          hatch(g, x, z, d, input);
          const things = inputs.get(r);
          if (things?.length) {
            const n = things[Math.floor(t) % things.length];
            if (n !== undefined) centre(art.item(n), x + 8 - F.DX[d] * 14, z + 8 - F.DY[d] * 14);
          }
          continue;
        }
        const page = pageOf(k);
        if (fresh) at.mem.face[i] = page?.fresh?.(y, i) ?? 0;
        if (!page?.arms) continue;
        const arms = page.arms(y, i);
        put(flatBelt(y, i, arms, steps, steps[1] ?? 0, undefined), x, z);
        const n = y.item[i] ?? F.NONE;
        if (F.isItem(n)) {
          const progress = Math.min(1, (y.prog[i] ?? 0) / F.ACROSS + lead * (ALONG[y.grade[i] ?? 0] ?? 0));
          const from = cameFrom(y, i),
            to = page.rides?.(y, i, arms, n) ?? beltDir(y, i);
          if (!hooded(y, i, progress))
            centre(art.item(n), x + ride(from, to, progress, false), z + ride(from, to, progress, true) - 1);
        }
        const lay = (pic?: HTMLCanvasElement) => {
          if (pic) put(pic, x, z);
        };
        if (page.laid) page.laid(art, y, i, d, arms, lay);
        else lay(page.top?.(art, y, i, d, false));
      }
      for (let i = 0; i < y.kind.length; i++) {
        const k = y.kind[i] ?? F.NONE;
        if (k === F.NONE || k === F.CRATE || !drawnFrom(y, i)) continue;
        const page = pageOf(k);
        if (!page?.draw) continue;
        at.i = i;
        at.d = dirAt(y, i);
        at.grade = y.grade[i] ?? 1;
        at.look = lookOf(at.grade);
        at.span = y.span[i] ?? 0;
        at.t = t;
        at.lead = lead;
        at.working = F.STATES[F.condition(y, i) % F.TROUBLE] === "working";
        boxIn(at, k, at.d, (i % w) * TILE, Math.floor(i / w) * TILE);
        heldIn(at, y, F.holderOf(y, i));
        page.draw(art, y, at);
        if (page.pointer) pointersOn(art, at, k, false, false);
      }
      for (const i of hover)
        if (i >= 0) {
          const x = (i % w) * TILE,
            z = Math.floor(i / w) * TILE;
          rect(g, "#ffcf5266", x, z, 16, 16);
          g.strokeStyle = "#ffe080";
          g.strokeRect(x + 0.5, z + 0.5, 15, 15);
        }
      const pose = posed(body, person.way, person.pose);
      put(shadeOf(false), person.drawX - 4, person.drawY - 2);
      if (pose) put(pose, person.drawX - FOOT_X, person.drawY - FOOT_Y - person.lift);
    },
  };
}
