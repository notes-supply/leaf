import { Streets, threshold, Walk } from "@sequoia-leaf/country/city/walk.ts";
// A walk over the generated first region. The game supplies the streets, cutaways, controls and people.
// Here the ground comes from sixteen reusable edge shapes, so there is no per-pixel work in the loop.
import { Scope } from "@sequoia-leaf/kit/scope.ts";
import { fontsReady } from "@sequoia-leaf/kit/text.ts";
import { makeCanvas, must, rng, vnoise } from "@sequoia-leaf/kit/util.ts";
import { PAVEMENT, SETTS, type Store, unpackCity, VERGE } from "@sequoia-leaf/world/city";

import { tree } from "../src/art/woods.ts";
import { controls } from "../src/city/controls.ts";
import { CityPaint, type Surface } from "../src/city/street.ts";
import { DUSK_COLOUR, duskAt } from "../src/lamplight.ts";
import { inSteps } from "../src/steps.ts";

declare const survey: {
  start?: Store | "map";
  floor?: number;
  stage?: number;
  lots: number[];
  ground: string;
  x: number;
  y: number;
  side: number;
};
const { side, x: ox, y: oy } = survey;
const land = new Uint8Array(side * side);
const runs = atob(survey.ground);
for (let i = 0, j = 0; i < runs.length; i += 2) {
  const n = runs.charCodeAt(i);
  land.fill(runs.charCodeAt(i + 1), j, j + n);
  j += n;
}
const code = (x: number, y: number) =>
  x >= ox && x < ox + side && y >= oy && y < oy + side ? (land[(y - oy) * side + x - ox] ?? 255) : 255;
const streets = new Streets(unpackCity(Int16Array.from(survey.lots)), {
  ground: code,
  site: (x, y) => (code(x, y) === 255 ? 1 : 0),
  stands: [],
});
streets.stage = survey.stage ?? 0;
const paint = new CityPaint(streets);
const canvas = must(document.querySelector("canvas"));
const parent = must(canvas.parentElement);
const g = must(canvas.getContext("2d", { alpha: false }));
const main = new Scope();
const road = (k: number) => k === SETTS || k === 5 || k === PAVEMENT;
const stamp = makeCanvas(16 * 16, 16 * 4);
const noise = rng(613);
for (let mask = 0; mask < 16; mask++) {
  for (let row = 0; row < 4; row++) {
    const image = stamp.g.createImageData(16, 16);
    for (let v = 0; v < 16; v++)
      for (let u = 0; u < 16; u++) {
        const n = (v * 16 + u) * 4;
        const s = (u + 0.5 + (noise() - 0.5) * 3) / 16,
          t = (v + 0.5 + (noise() - 0.5) * 3) / 16;
        const wear =
          (mask & 1) * (1 - s) * (1 - t) +
          ((mask >> 1) & 1) * s * (1 - t) +
          ((mask >> 2) & 1) * (1 - s) * t +
          ((mask >> 3) & 1) * s * t;
        const earth = Math.min(1, Math.max(0, (wear - 0.39 + (vnoise(u / 6, v / 7, 29 + mask) - 0.5) * 0.44) * 4));
        const f = (noise() - 0.5) * 11 + (noise() < 0.013 ? 22 : 0);
        const green = row === 1 ? 0.64 : 1;
        const r = row === 2 ? 46 : 63 * green,
          b = row === 2 ? 113 : 58 * green,
          a = row === 2 ? 78 : 106 * green;
        image.data[n] = r * (1 - earth) + 139 * earth + f;
        image.data[n + 1] = a * (1 - earth) + 99 * earth + f;
        image.data[n + 2] = b * (1 - earth) + 71 * earth + f;
        image.data[n + 3] = 255;
      }
    stamp.g.putImageData(image, mask * 16, row * 16);
  }
}
const grain = makeCanvas(256, 256);
const speckle = grain.g.createImageData(256, 256);
for (let v = 0; v < 256; v++)
  for (let u = 0; u < 256; u++) {
    const n = (v * 256 + u) * 4;
    const f = (vnoise(u / 30, v / 15, 27) - 0.5) * 0.85 + (vnoise(u / 9, v / 7, 12) - 0.5) * 0.27;
    if (f > 0) {
      speckle.data[n] = 224;
      speckle.data[n + 1] = 196;
      speckle.data[n + 2] = 102;
    } else {
      speckle.data[n] = 22;
      speckle.data[n + 1] = 35;
      speckle.data[n + 2] = 42;
    }
    speckle.data[n + 3] = Math.abs(f) * 124;
  }
grain.g.putImageData(speckle, 0, 0);
const region = makeCanvas(side, side);
const overview = region.g.createImageData(side, side);
const rgb = new Uint32Array(overview.data.buffer);
const colours = Uint32Array.from({ length: 256 }, (_, c) =>
  road(c)
    ? 0xff5476a2
    : c === 1 || c === 255
      ? 0xff243821
      : c === 4 || c === 7
        ? 0xff7a572d
        : c === 3
          ? 0xff737b7d
          : 0xff39673a,
);
for (let i = 0; i < land.length; i++) {
  const c = land[i] ?? 0;
  const shade = Math.floor(noise() * 13);
  rgb[i] = (colours[c] ?? 0) + shade * 0x010101;
}
region.g.putImageData(overview, 0, 0);
const shrubs = [tree(32, 27), tree(39, 81), tree(27, 3)];
const chunks = new Map<number, HTMLCanvasElement>();
function tile(x: number, y: number) {
  const key = x + y * 4096;
  let c = chunks.get(key);
  if (c) return c;
  const oldest = chunks.keys().next().value;
  if (chunks.size >= 96 && oldest !== undefined) {
    c = chunks.get(oldest);
    chunks.delete(oldest);
  }
  c ??= makeCanvas(256, 256).c;
  const brush = must(c.getContext("2d"));
  for (let j = 0; j < 16; j++)
    for (let i = 0; i < 16; i++) {
      const u = x * 16 + i,
        v = y * 16 + j,
        b = code(u, v);
      const mask =
        Number(road(b)) +
        Number(road(code(u + 1, v))) * 2 +
        Number(road(code(u, v + 1))) * 4 +
        Number(road(code(u + 1, v + 1))) * 8;
      const row = b === 1 || b === 255 ? 1 : b === 4 || b === 7 ? 2 : b === VERGE ? 3 : 0;
      brush.drawImage(stamp.c, mask * 16, row * 16, 16, 16, i * 16, j * 16, 16, 16);
    }
  brush.drawImage(grain.c, 0, 0);
  chunks.set(key, c);
  return c;
}
const surface: Surface = {
  stretch(c, x, y, w, h, alpha = 1) {
    g.globalAlpha = alpha;
    g.drawImage(c, x, y, w, h);
    g.globalAlpha = 1;
  },
  rect(x, y, w, h, c, alpha = 1) {
    g.globalAlpha = alpha;
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
    g.globalAlpha = 1;
  },
};
const dark = makeCanvas(1, 1);
const hole = makeCanvas(96, 96);
const glow = hole.g.createRadialGradient(48, 48, 0, 48, 48, 48);
glow.addColorStop(0, "#000");
glow.addColorStop(0.35, "#000d");
glow.addColorStop(0.7, "#0005");
glow.addColorStop(1, "#0000");
hole.g.fillStyle = glow;
hole.g.fillRect(0, 0, 96, 96);
function dusk(w: number, h: number, k: number) {
  const shade = duskAt(16 * k) * 0.32;
  if (shade <= 0) return;
  if (k < 0.6) return surface.rect(0, 0, w, h, DUSK_COLOUR, shade);
  const { c, g: mask } = dark;
  if (c.width !== w) c.width = w;
  if (c.height !== h) c.height = h;
  mask.globalCompositeOperation = "copy";
  mask.fillStyle = DUSK_COLOUR;
  mask.globalAlpha = shade;
  mask.fillRect(0, 0, w, h);
  mask.globalCompositeOperation = "destination-out";
  paint.lights(
    left,
    top,
    w / k,
    h / k,
    (x, y, r, power) => {
      mask.globalAlpha = power;
      mask.drawImage(hole.c, (x - r) * k, (y - r) * k, 2 * r * k, 2 * r * k);
    },
    walk,
  );
  g.drawImage(c, 0, 0);
}
const scales = [1 / 24, 1 / 16, 1 / 10, 1 / 8, 1 / 4, 1 / 2, 1, 1.5, 2, 3, 4, 5, 6];
let zoom = 7,
  left = 0,
  top = 0,
  k = 1;
let streetZoom = 7;
let life = new Scope();
let walk = new Walk(streets);
let refresh = (_dt: number) => {};
let panX = 0,
  panY = 0;
let changed = true;
function enter(store?: Store, level = 0) {
  life.close();
  life = main.child();
  const b = streets.shops.find((l) => l.use === store);
  const d = b ? threshold(b) : null;
  walk = new Walk(streets, undefined, d ? { x: d.x / 16, y: d.y / 16 + 1 } : undefined);
  walk.clock = () => performance.now() / 1000;
  streetZoom = parent.clientWidth >= 580 ? 7 : 6;
  zoom = b ? 9 : streetZoom;
  if (b) {
    walk.act();
    for (let i = 0; i < 100; i++) walk.step(1 / 60);
    for (let f = 0; f < level; f++) {
      walk.act({ action: "up", lot: b, label: "" });
      for (let i = 0; i < 100; i++) walk.step(1 / 60);
    }
    walk.act({ action: "talk", lot: b, label: "" });
    for (let i = 0; i < 100; i++) walk.step(1 / 60);
    walk.conversation = null;
  }
  changed = true;
  let beforeMap = zoom;
  refresh = controls(life, parent, walk, {
    pan: (dx, dy) => {
      const scale = scales[zoom] ?? 1;
      panX -= dx / scale;
      panY -= dy / scale;
    },
    far: () => (scales[zoom] ?? 1) < 0.75,
    overview: (open, keep) => {
      if (open) beforeMap = zoom;
      const at = walk.focus(canvas.width / k, canvas.height / k);
      panX = keep ? left + canvas.width / (2 * k) - at.x : 0;
      panY = keep ? top + canvas.height / (2 * k) - at.y : 0;
      if (keep) return;
      const { x, y } = streets.size;
      const scale = Math.min((parent.clientWidth - 24) / x, (parent.clientHeight - 64) / y);
      zoom = open
        ? Math.max(
            0,
            scales.findLastIndex((s) => s * 16 <= scale),
          )
        : beforeMap;
      changed = true;
    },
    zoom: (by) => {
      zoom = Math.min(scales.length - 1, Math.max(0, zoom + by));
      changed = true;
    },
    tap: (x, y) => paint.tap(walk, x, y),
    project: (p) => ({
      x: ((p.x - left) * k * parent.clientWidth) / canvas.width,
      y: ((p.y - top) * k * parent.clientHeight) / canvas.height,
    }),
    portrait: (who) => paint.portrait(walk, who),
    hint: (x, y) => paint.hint(walk, x, y),
    at: (u, v) => ({ x: left + (u * canvas.width) / k, y: top + (v * canvas.height) / k }),
  });
}
function frame(t: number) {
  const scale = scales[zoom] ?? 1;
  k = Math.min(1, scale);
  if (changed) {
    const w = Math.round((parent.clientWidth * k) / scale),
      h = Math.round((parent.clientHeight * k) / scale);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    g.imageSmoothingEnabled = false;
    changed = false;
  }
  const w = canvas.width,
    h = canvas.height;
  const at = walk.focus(w / k, h / k);
  left = Math.round(at.x + (walk.map ? panX : 0) - w / (2 * k));
  top = Math.round(at.y + (walk.map ? panY : 0) - h / (2 * k));
  if (k < 0.4) {
    g.fillStyle = "#223626";
    g.fillRect(0, 0, w, h);
    g.drawImage(region.c, (ox * 16 - left) * k, (oy * 16 - top) * k, side * 16 * k, side * 16 * k);
  } else {
    for (let j = Math.floor((top - 8) / 256); j < (top + h / k - 8) / 256; j++)
      for (let i = Math.floor((left - 8) / 256); i < (left + w / k - 8) / 256; i++)
        g.drawImage(tile(i, j), (i * 256 + 8 - left) * k, (j * 256 + 8 - top) * k, 256 * k, 256 * k);
    for (let j = Math.floor(top / 16) - 1; j < (top + h / k) / 16 + 4; j++)
      for (let i = Math.floor(left / 16) - 1; i < (left + w / k) / 16 + 2; i++) {
        if ((i + j) % 3 || code(i, j) !== 1) continue;
        const b = shrubs[(i * 3 + j * 5) % 3];
        if (b) g.drawImage(b.c, (i * 16 - left - b.ax) * k, (j * 16 - top - b.ay) * k, b.c.width * k, b.c.height * k);
      }
  }
  const view = { left, top, w, h, k };
  paint.draw(surface, view, t, walk);
  dusk(w, h, k);
  paint.over(surface, view, t, walk);
}
main.on(must(document.querySelector("#return")), "click", () => enter());
main.on(window, "resize", () => {
  changed = true;
});
for (const [use, floor] of [
  ["inn", 1],
  ["garden", 0],
  ["clock", 1],
] as const)
  main.on(must(document.querySelector("#" + use)), "click", () => enter(use, floor));
const age = must(document.querySelector<HTMLSelectElement>("#age"));
age.value = String(streets.stage);
main.on(age, "change", () => {
  streets.stage = Number(age.value);
  parent.querySelector<HTMLElement>(".city-walk")?.focus();
  changed = true;
});
enter(survey.start === "map" ? undefined : survey.start, survey.floor);
if (survey.start === "map") parent.querySelector<HTMLButtonElement>(".city-atlas")?.click();
void fontsReady().then(() => {
  let last = 0,
    drawn = -1;
  let previous = walk.conversation;
  function tick(now: number) {
    const moving = !walk.body.standing || walk.landing < 1 || (walk.room ? walk.open < 1 : walk.open > 0);
    const room = walk.room;
    if (moving) walk.step(Math.min(0.06, (now - last) / 1000));
    if (walk.room !== room) {
      if (walk.room) streetZoom = zoom;
      zoom = walk.room ? (parent.clientWidth >= 550 ? 9 : 8) : streetZoom;
      changed = true;
    }
    if (changed || moving || previous !== walk.conversation || now - drawn > (walk.room ? 350 : 60)) {
      frame(now / 1000);
      refresh(Math.min(0.06, (now - drawn) / 1000));
      drawn = now;
      previous = walk.conversation;
    }
    last = now;
    main.frame(tick);
  }
  tick(0);
  return inSteps(paint.prepare(), main);
});
