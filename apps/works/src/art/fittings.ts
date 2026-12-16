/** The mouths of a test line, and the small things that come to life around it. */
import * as F from "@sequoia-leaf/factory";
import { CAT_BLINK, CAT_SIT, CAT_SLEEP, CAT_WALK, catColours } from "@sequoia-leaf/kit/cat.ts";
import { emotePicture } from "@sequoia-leaf/kit/emotes.ts";
import { CREAM, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { bitmap, ell, flipped, outlined, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas, rng } from "@sequoia-leaf/kit/util.ts";

import { glow } from "./glow.ts";
import type { Art } from "./index.ts";

const aqua = "#71f0c2";

export function hatch(g: Ctx, x: number, y: number, d: F.Dir, input: boolean, t = 0): void {
  g.save();
  g.translate(x + 8, y + 8);
  g.rotate((d * Math.PI) / 2);
  const c = input ? aqua : GOLD[1];
  const base = input ? "#256460" : "#a54f2e";
  R(g, -8, -6, 16, 12, INK);
  R(g, -7, -8, 14, 16, INK);
  R(g, -7, -5, 14, 10, "#362733");
  for (const a of [-7, 5]) {
    R(g, -6, a, 12, 3, base);
    R(g, -6, a, 12, 1, c);
    R(g, -4, a + 1, 1, 1, CREAM);
    R(g, 3, a + 1, 1, 1, CREAM);
  }
  for (let i = 0; i < 3; i++) {
    const a = i * 4 - 7 + (Math.floor(t * 12) % 4);
    R(g, a, -4, 2, 8, "#51424a");
    R(g, a, -4, 1, 8, "#6f5760");
  }
  const cap = input ? -7 : 4;
  R(g, cap, -6, 4, 12, INK);
  R(g, cap + 1, -6, 2, 11, base);
  R(g, cap + 1, -4, 1, 8, c);
  R(g, -4, -2, 7, 4, INK);
  for (let a = -4; a <= 4; a++) {
    const b = 3 - Math.abs(a);
    R(g, b - 2, a, 4, 1, INK);
    R(g, b - 1, a, 2, 1, c);
  }
  R(g, -4, -1, 6, 2, c);
  g.restore();
}

/** A sign on the line's outside, where there is room. Each output lights up as its own goods leave. */
export function drawHatch(
  g: Ctx,
  art: Art,
  trial: F.InteriorTest,
  i: number,
  x: number,
  y: number,
  d: F.Dir,
  t: number,
  lead: number,
): void {
  const { yard, inputs, outputs } = trial;
  const r = F.holderOf(yard, i);
  const input = inputs.get(r);
  const delivery = outputs.get(r);
  const age = delivery ? ((yard.tick - delivery.tick + lead) * F.TICK_MS) / 1000 : Infinity;
  const pos = input ? -1 : 1;
  const dx = pos * F.DX[d],
    dy = pos * F.DY[d];
  const sign = F.at(yard, x / 16 + dx, y / 16 + dy);
  const free = sign < 0 || yard.kind[sign] === F.NONE;
  if (free) {
    R(g, x + 5 + dx * 9, y + 5 + dy * 9, 6, 6, INK);
    R(g, x + 6 + dx * 9, y + 6 + dy * 9, 4, 4, "#ae6338");
  }
  hatch(g, x, y, d, !!input, t);
  const n = input ? input[Math.floor(t) % input.length] : delivery?.item;
  if (!free || n === undefined) return;
  const sx = x + 8 + dx * 16;
  const sy = y + 8 + dy * 16;
  const c = input ? aqua : GOLD[1];
  R(g, sx - 7, sy - 5, 14, 11, INK);
  R(g, sx - 6, sy - 7, 12, 14, INK);
  R(g, sx - 6, sy - 5, 12, 10, "#332337");
  R(g, sx - 5, sy - 6, 10, 1, c);
  R(g, sx - 5, sy + 5, 10, 1, c);
  if (age < 0.35) glow(g, sx, sy, 17, "#ffb72f6b");
  const item = art.item(n);
  const lift = age < 0.35 ? Math.round(3 * Math.sin((Math.PI * age) / 0.35)) : 0;
  g.drawImage(item, sx - (item.width >> 1), sy - (item.height >> 1) - lift);
}

export function sparks(g: Ctx, x: number, y: number, age: number, big = false) {
  if (age < 0 || age > 1) return;
  for (let i = 0; i < (big ? 16 : 7); i++) {
    const a = i * 2.4;
    const r = (big ? 14 : 6) * (1 + (i % 3) * 0.35) * Math.sqrt(age);
    const u = x + Math.round(Math.cos(a) * r);
    const v = y + Math.round(Math.sin(a) * r - (big ? 22 : 10) * Math.sin(Math.PI * age));
    if (age < 0.6 && i % 3 === 1) {
      R(g, u - 1, v, 3, 1, GOLD[1]);
      R(g, u, v - 1, 1, 3, GOLD[1]);
    }
    R(g, u, v, 1, 1, i % 2 === 0 ? GOLD[2] : CREAM);
  }
}

const cat = (rows: readonly string[]) => outlined(bitmap(rows, catColours(0)), INK);

/** Fika walks along the sill and curls up in the sun. A press gets a stretch and a heart. */
export function sill(mid: number) {
  const sit = cat(CAT_SIT),
    blink = cat(CAT_BLINK),
    sleep = cat(CAT_SLEEP);
  const right = CAT_WALK.map(cat);
  const left = right.map(flipped);
  const random = rng(301);
  const flakes = Array.from({ length: 28 }, () => ({
    x: (random() > 0.5 ? 41 : -87) + random() * 47,
    height: random() * 104,
    pace: random() * 0.6 + 0.6,
  }));
  let x = mid - 61,
    stroked = -Infinity,
    walk = 0,
    previous = 0;
  return {
    at: (u: number, v: number) => Math.abs(u - x) <= 11 && Math.abs(v + 14) <= 10,
    pet(t: number) {
      stroked = t;
    },
    draw(
      g:
        | Ctx
        | {
            pic: (c: HTMLCanvasElement, x: number, y: number) => void;
            rect: (x: number, y: number, w: number, h: number, colour: string) => void;
          },
      t: number,
      still: boolean,
    ) {
      const put = (pic: HTMLCanvasElement, x: number, y: number) =>
        "pic" in g ? g.pic(pic, x, y) : g.drawImage(pic, x, y);
      if (!still)
        for (const m of flakes) {
          const y = (t * m.pace * 9 + m.height) % 104;
          const u = Math.round(mid + m.x + y * 0.32 + Math.sin(t * m.pace) * 3);
          const v = Math.round(y - 10);
          const shade = Math.sin(t * 2 + m.height) > 0.4 ? "#ffe69ec9" : "#efd39443";
          if ("pic" in g) g.rect(u, v, 1, 1, shade);
          else R(g, u, v, 1, 1, shade);
        }
      const love = t - stroked;
      if (!still && love >= 1.4) walk += Math.min(0.1, t - previous);
      previous = t;
      const round = walk % 22;
      const forward = round > 4 && round < 6,
        back = round > 16 && round < 18;
      const frame = Math.floor(t * 7) % 2;
      let pose = round % 3.2 > 3 ? blink : sit;
      if (love >= 1.4) {
        x =
          mid -
          63 +
          Math.round(15 * (forward ? round - 4 : back ? 18 - round : round >= 6 && round <= 16 ? 2 : 0)) -
          13;
        if (forward || back) pose = (forward ? right : left)[frame] ?? sit;
        if (round >= 6.5 && round < 15.5) pose = sleep;
      } else {
        pose = blink;
      }
      const lift = still || love > 0.36 ? 0 : Math.round(Math.sin((love * Math.PI) / 0.36) * 4);
      if ("pic" in g) g.rect(x - 5, -10, 11, 1, "#482631a0");
      else ell(g, x, -10, 6, 1, "#482631a0");
      put(pose, x - (pose.width >> 1), -9 - pose.height - lift);
      if (love < 1.35) put(emotePicture("heart"), x - 6, -33 - (still ? 0 : Math.round(love * 7)));
    },
  };
}

/** A live conveyor mouth, with the same colours as its dots on the card. */
const openings = new Map<number, HTMLCanvasElement>();
export function roller(dir: F.Dir, input: boolean, t: number): HTMLCanvasElement {
  const frame = Math.floor(t * 12) % 4;
  const key = dir + 4 * Number(input) + 8 * frame;
  const kept = openings.get(key);
  if (kept) return kept;
  const { c, g } = makeCanvas(16, 16);
  hatch(g, 0, 0, dir, input, frame / 12);
  openings.set(key, c);
  return c;
}

const labels = new Map<number, HTMLCanvasElement>();
export function laneLabel(lane: number, flow: "in" | "out" | null, blocked: boolean) {
  const key = lane + (blocked ? 12 : flow === "in" ? 8 : flow === "out" ? 4 : 0);
  const known = labels.get(key);
  if (known) return known;
  const { c, g } = makeCanvas(14, 14);
  const rim = blocked ? "#ff6854" : flow === "in" ? aqua : flow === "out" ? GOLD[1] : CREAM;
  R(g, 0, 2, 14, 10, INK);
  R(g, 1, 0, 12, 14, INK);
  R(g, 1, 2, 12, 10, "#332337");
  R(g, 2, 1, 10, 1, rim);
  for (let i = 0; i <= lane; i++) R(g, 6 + i * 3 - Math.floor(lane * 1.5), 12, 2, 1, rim);
  labels.set(key, c);
  return c;
}
