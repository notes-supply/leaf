/**
 * The country on the page's floor, with you in it: the country's seed (`COUNTRY_SEED`) opened as the
 * page will open it (`openCountry` in `country.ts`: the waters and the base first, then each town's
 * and stretch's part as the view nears it, each repainting the land it changes), painted by
 * `art/country/` into the real floor (`floor.ts`) on either painter (`?painter=2d` for Canvas 2D),
 * with what stands on the land drawn far to near and lit under the Works' dusk. You stand on the
 * capital's square (`figure/abroad.ts`): walk by the keys or a tap, as in a yard; call the pony trap
 * with V or the button and drive it; call again to get down. Everybody near you in the country's
 * room is drawn too (`figure/crowd.ts`): opened against the play server with the country open, the
 * real room; with `?crowd=<n>`, the kit's stand-in for Live and `n` people (`country-crowd.ts`).
 *
 * The page's own entry with this file in place of `src/main.ts`: built and served with the plan's
 * parts by `country-serve.ts`, or by the play server (`apps/api/test/play.ts --country <parts>`).
 * Keys: the arrows or WASD walk or drive, V calls the trap or gets down, + and - zoom (from the
 * screen's natural zoom, the Works' own, to the furthest near one), 1 to 9 and 0 put you at the
 * first ten places on the left, N and P at the next and the one before. A script drives it by
 * `window.country` (`country-handles.ts`), from inside its own frames.
 */
import { COUNTRY_SEED } from "@sequoia-leaf/country";
import { joinCountry } from "@sequoia-leaf/kit/country.ts";
import { member, start } from "@sequoia-leaf/kit/live.ts";
import { Painter } from "@sequoia-leaf/kit/painter.ts";
import { rgb } from "@sequoia-leaf/kit/pix.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { bake, lookFor, paintSkin, skinFigure } from "@sequoia-leaf/kit/skin.ts";
import { must } from "@sequoia-leaf/kit/util.ts";

import { countryGround } from "../src/art/country/source.ts";
import { countryPictures, pictureOf } from "../src/art/country/sprites.ts";
import { type Stand, standingIn } from "../src/art/country/standing.ts";
import { leafNet, openCountry, PARTS_MS, type PartsNet } from "../src/country.ts";
import { Abroad } from "../src/figure/abroad.ts";
import { Crowd } from "../src/figure/crowd.ts";
import { Follow } from "../src/figure/follow.ts";
import { CountrySolid } from "../src/figure/solid.ts";
import { Floor, type Hands, largeScreen } from "../src/floor.ts";
import type { Box, GroundSource } from "../src/ground-source.ts";
import { lamplight, type Light } from "../src/lamplight.ts";
import { fromCountry, runAt, toCountry } from "../src/origin.ts";
import { natural } from "../src/zoom.ts";
import { standInCrowd } from "./country-crowd.ts";
import { type Frames, handlesFor, type Input } from "./country-handles.ts";
import { listen, showFinger, writePlates } from "./country-input.ts";
import { placesOf, sheet } from "./country-places.ts";
import { gridOf, type Screen, type Stage, stageOf, stepFrame, viewOf } from "./country-step.ts";

/** Tiles round the view whose land is asked for: a town's part comes before the view reaches its lanes. */
const WANTED = 160;

const sc = scope();
const params = new URLSearchParams(location.search);
// The yard's own interface is not drawn here: only the country.
for (const el of document.body.children) if (el instanceof HTMLElement && el.tagName !== "SCRIPT") el.hidden = true;
if (params.has("sheet")) {
  sheet();
  throw new Error("The sheet alone");
}

const crowdOf = Number(params.get("crowd") ?? 0);
/** Requests for parts not answered yet, and whose answers have not been read: `settled` waits for them too. */
const asking = { now: 0 };
const leaf = leafNet(sc);
const net: PartsNet = {
  after: (ms, fn) => leaf.after(ms, fn),
  async get(path) {
    asking.now++;
    try {
      const answer = await leaf.get(path);
      return new Response(await answer.arrayBuffer(), { status: answer.status, headers: answer.headers });
    } finally {
      asking.now--;
    }
  },
};
const country = must(await openCountry(net), "the country's waters and base from the server");
const r = country.region;
const { places, path } = await placesOf(r);
// The page's space is a yard's, as it will be in the country: here a corner west of the capital's square.
const square = places.square ?? { x: 0, y: 0 };
runAt({ x: square.x - 1500, y: square.y - 900 });
// The crowd stood in for, when asked: the page is then signed in as the kit's tester.
const standIn = crowdOf > 0 ? standInCrowd(crowdOf, square) : null;
await start();

/** A ground source that counts the tiles laid in flat colours: a tile of a chunk the view lacked and could not wait for. */
const counted = { rough: 0, stand: 0 };
const ground = countryGround(r);
const solid = new CountrySolid(r);
// A part that came laid lanes or cut sites: that land is painted again, and what stands on it found again.
const changed = { at: 0 };
country.came((box) => {
  ground.changed(box);
  solid.changed(box);
  near.box = null;
  changed.at = performance.now();
});
const src: GroundSource = {
  bounds: null,
  key: (b, c) => ground.key(b, c),
  painting: (g, b, c) => ground.painting(g, b, c),
  rough: (tx, ty, c) => {
    counted.rough++;
    return ground.rough(tx, ty, c);
  },
};

const canvas = document.createElement("canvas");
canvas.style.cssText = "position:fixed;left:0;top:0;image-rendering:pixelated;transform-origin:0 0;touch-action:none";
const words = document.createElement("canvas");
words.style.cssText = "position:fixed;left:0;top:0;pointer-events:none;transform-origin:0 0";
document.body.append(canvas, words);
const p = must(Painter.open(canvas, sc, { force2d: params.get("painter") === "2d" }), "a painter");
const dusk = p.layer();
// As the page's (`floorFor`); `?floor=small` keeps the smaller window on a large screen, and `?floor=large` gives the 2D painter the larger, to weigh the two.
const large =
  params.get("floor") === "large" || (p.webgl && largeScreen(innerWidth) && params.get("floor") !== "small");
const floor = new Floor(src, p, undefined, large);
/** Whose the land is: nobody's here; and how often it has changed, so the floor looks for chunks to paint again. */
const hands = (): Hands => ({ cleared: () => false, clearing: [], whose: String(ground.revision) });
const pics = countryPictures();

// You, on the capital's square, in your own look and then your own skin.
const me = new Abroad(r, solid, fromCountry(square.x, square.y), (x, y) =>
  rgb(ground.rough(Math.floor(x / 16), Math.floor(y / 16), () => false)),
);
const who = member();
me.body = bake(paintSkin(lookFor(who?.name ?? "You")));
if (who !== null)
  skinFigure(who.id, (body) => {
    me.body = body;
  });
const crowd = new Crowd();
crowd.room = joinCountry(crowd.ears);
const follow = new Follow();

/** The camera: its middle in the page's pixels, and screen pixels to an art pixel. */
const cam = {
  x: me.figure.x,
  y: me.figure.y,
  z: natural(innerWidth * devicePixelRatio, innerHeight * devicePixelRatio),
};
const label = document.createElement("pre");
label.style.cssText =
  "position:fixed;left:8px;top:8px;margin:0;font:12px monospace;color:#fff3cf;text-shadow:0 1px #000;pointer-events:none";
document.body.append(label);
const names = Object.keys(places);
label.textContent = `${names.map((n, i) => `${i + 1} ${n}`).join("\n")}\nV the trap\nseed ${COUNTRY_SEED}, ${p.webgl ? "WebGL2" : "Canvas 2D"}`;

/** The screen in its own pixels, what a frame moves (drawn at the screen's own pixels where the painter can enlarge), and the view's box in the page's pixels. */
const screen = (): Screen => ({
  w: innerWidth * devicePixelRatio,
  h: innerHeight * devicePixelRatio,
  dpr: devicePixelRatio,
});
const stage: Stage = stageOf(me, crowd, follow, cam, p.webgl && p.canEnlarge(), floor.window);
const view = (): Box => viewOf(stage, screen());
// What the trap says (it cannot get through, it is stuck) shows for a few seconds.
const say = document.createElement("p");
say.style.cssText =
  "position:fixed;left:50%;bottom:64px;transform:translateX(-50%);margin:0;padding:8px 12px;font:14px monospace;color:#fff3cf;background:#3b1f19;border:2px solid #1a0f1e";
say.hidden = true;
document.body.append(say);
const unsay = { at: 0 };
me.said = (text) => {
  [say.textContent, say.hidden, unsay.at] = [text, false, performance.now() + 4000];
};

/** What stands round the view, kept for a box larger than it, and found again once the view leaves it. */
const near: { box: Box | null; things: Stand[]; lights: readonly Light[] } = { box: null, things: [], lights: [] };
function standing(v: Box): void {
  const c = toCountry(v.x, v.y);
  const b = near.box;
  if (b && c.x >= b.x && c.y >= b.y && c.x + v.w <= b.x + b.w && c.y + v.h <= b.y + b.h) return;
  const box = { x: c.x - 256, y: c.y - 256, w: v.w + 512, h: v.h + 512 };
  const found = standingIn(r, box);
  near.box = box;
  near.things = found.things.toSorted((a, z) => a.y - z.y);
  near.lights = found.lights;
}

/** A picture listed among what stands this frame, by how near it stands. */
interface Listed {
  c: HTMLCanvasElement;
  x: number;
  y: number;
  z: number;
  a: number;
}
const listed: Listed[] = [];

/** Draws a frame of the view; gives back how long laying the floor took, in milliseconds. */
function draw(v: Box, t: number): number {
  const dpr = devicePixelRatio;
  const grid = gridOf(stage);
  if (canvas.width !== v.w * grid || canvas.height !== v.h * grid)
    [canvas.width, canvas.height] = [v.w * grid, v.h * grid];
  p.scale = grid;
  canvas.style.transform = `scale(${cam.z / (grid * dpr)})`;
  // One rounding: the corner on the grid, and everything that moves at whole pixels of the grid from it.
  p.origin(stage.corner.x - v.x, stage.corner.y - v.y);
  const seen = (n: number): number => Math.round(n * grid) / grid;
  p.begin("#1a1627");
  const laid = performance.now();
  floor.lay(v, hands());
  const floorMs = performance.now() - laid;
  const stood = performance.now();
  standing(v);
  counted.stand = performance.now() - stood;
  const o = toCountry(0, 0);
  listed.length = 0;
  for (const s of near.things) {
    const pic = pictureOf(pics, s);
    const [x, y] = [s.x - o.x - v.x, s.y - o.y - v.y];
    if (pic && x > -80 && x < v.w + 80 && y > -8 && y < v.h + 80)
      listed.push({ c: pic.c, x: x - pic.ax, y: y - pic.ay, z: s.y - o.y, a: 1 });
  }
  const put = (c: HTMLCanvasElement, x: number, y: number, z: number, a = 1): void =>
    void listed.push({ c, x, y, z, a });
  me.draw(put, v.x, v.y, seen, t / 1000);
  crowd.draw(put, v, seen);
  listed.sort((a, b) => a.z - b.z);
  for (const l of listed) p.pic(l.c, l.x, l.y, l.a);
  const lights = [
    ...near.lights.map((l) => ({ x: l.x - o.x - v.x, y: l.y - o.y - v.y, r: l.r, power: l.power, reach: false })),
    ...me.lights(v.x, v.y),
    ...crowd.lights(v),
  ];
  lamplight(p, dusk, v.w, v.h, lights, lights.length, t / 1000, v.x);
  p.end();
  return floorMs;
}

/** What the keys, taps and the button ask (`country-input.ts`), and what a script has asked (`country-handles.ts`). */
const input: Input = { dx: 0, dy: 0, pointer: null, scripted: null, finger: null };
/** Which of the places you were last put at. */
const place = { at: 0 };
const frames: Frames = { now: null, held: false };
listen(sc, canvas, input, {
  tap: (x, y) => {
    const c = stage.corner;
    if (me.tap({ x: c.x + (x * devicePixelRatio) / cam.z, y: c.y + (y * devicePixelRatio) / cam.z })) follow.hold(cam);
  },
  call: () => me.call(),
  zoom: (by) => handles.zoom(cam.z + by),
  jump: (n) => handles.jump(names[(n + names.length - 1) % names.length] ?? ""),
  step: (by) => handles.jump(names[(place.at + by + names.length) % names.length] ?? ""),
  halt: () => me.halt(),
});

/** Whether nothing is coming or being painted: the floor's window is whole, no part is asked for or being taken in, and none came lately. */
const calm = (): boolean =>
  floor.waiting === 0 && asking.now === 0 && !country.taking && performance.now() - changed.at > 400;

const last = { t: 0 };
/** The browser's frame: a frame of the time since the last, unless the lab holds the page and steps it itself (`lab.next`). */
function frame(t: number): void {
  const dt = last.t === 0 ? 1 / 60 : Math.min(0.1, (t - last.t) / 1000);
  last.t = t;
  if (!frames.held) frameOf(dt, t);
  sc.frame(frame);
}

/** A frame of `dt` seconds, drawn at the moment `t` (milliseconds): you move, the view goes with you, and it is drawn. */
function frameOf(dt: number, t: number): void {
  const began = performance.now();
  standIn?.();
  // A script's steering, else the keys, else a finger.
  const s = input.scripted;
  const f = input.finger?.held ?? { dx: 0, dy: 0 };
  const keys = input.dx !== 0 || input.dy !== 0;
  me.steer(s ? s.x : keys ? input.dx : f.dx, s ? s.y : keys ? input.dy : f.dy);
  showFinger(input.finger);
  stepFrame(stage, dt, screen());
  if (!say.hidden && performance.now() > unsay.at) say.hidden = true;
  counted.rough = 0;
  const v = view();
  const c = toCountry(v.x, v.y);
  const [tx, ty] = [Math.floor(c.x / 16), Math.floor(c.y / 16)];
  country.want({ x0: tx - WANTED, y0: ty - WANTED, x1: tx + (v.w >> 4) + WANTED, y1: ty + (v.h >> 4) + WANTED });
  const floorMs = draw(v, t);
  const k = devicePixelRatio / cam.z;
  const at = stage.corner;
  const pointer = input.pointer && { x: at.x + input.pointer.x * k, y: at.y + input.pointer.y * k };
  writePlates(words, crowd.plates(v, pointer), { ...v, x: at.x, y: at.y }, cam.z);
  floor.paintAhead(hands(), v, began);
  country.work(PARTS_MS);
  frames.now?.push({
    dt: dt * 1000,
    work: performance.now() - began,
    floor: floorMs,
    stand: counted.stand,
    rough: counted.rough,
  });
}
sc.frame(frame);

const handles = handlesFor({
  me,
  crowd,
  cam,
  places,
  path,
  painter: p,
  floor,
  solid,
  input,
  frames,
  calm,
  sc,
  view,
  draw,
  place,
  region: r,
  frameOf,
  stage,
  canvas,
});
declare global {
  interface Window {
    country?: typeof handles;
  }
}
window.country = handles;
