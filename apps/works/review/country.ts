/**
 * The country's ground on the page's floor, panned freely: the country's seed (`COUNTRY_SEED`) at
 * the capital, opened as the page will open it (`openCountry` in `country.ts`: the waters and the
 * base first, then each town's and stretch's part as the view nears it, each repainting the land it
 * changes), painted by `art/country/` (`countryGround`) into the real floor (`floor.ts`) on either
 * painter (`?painter=2d` for Canvas 2D), with what stands on the land drawn far to near and lit under
 * the Works' dusk. The page's own entry with this file in place of `src/main.ts`, built and served
 * with the plan's parts by `country-serve.ts`, which says how to open it.
 *
 * Keys: the arrows or WASD pan (Shift for the trap's speed), + and - zoom (from the natural zoom to
 * the furthest near one), 1 to 9 and 0 jump to the places on the left, N and P to the next and the
 * one before. A script drives it by
 * `window.country` (`handles` below), from inside its own frames.
 */
import { COUNTRY_SEED } from "@sequoia-leaf/country";
import { Painter } from "@sequoia-leaf/kit/painter.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { must } from "@sequoia-leaf/kit/util.ts";

import { countryGround } from "../src/art/country/source.ts";
import { countryPictures, pictureOf } from "../src/art/country/sprites.ts";
import { type Stand, standingIn } from "../src/art/country/standing.ts";
import { leafNet, openCountry, PARTS_MS, type PartsNet } from "../src/country.ts";
import { Floor, type Hands, windowSize } from "../src/floor.ts";
import type { Box, GroundSource } from "../src/ground-source.ts";
import { lamplight, type Light } from "../src/lamplight.ts";
import { fromCountry, runAt, toCountry } from "../src/origin.ts";
import { furthestNear } from "../src/zoom.ts";

/** The trap's speed, in art pixels a second: 52 tiles. */
const TRAP = 832;
const WALK = 120;
/** Tiles round the view whose land is asked for: a town's part comes before the view reaches its lanes. */
const WANTED = 160;

const sc = scope();
const params = new URLSearchParams(location.search);
// The yard's own interface is not drawn here: only the country.
for (const el of document.body.children) if (el instanceof HTMLElement && el.tagName !== "SCRIPT") el.hidden = true;

/** Every picture of what stands on the land, each list on a row with its name, on a canvas of its own (`?sheet`). */
function sheet(): void {
  const all = countryPictures();
  const lists = Object.entries(all);
  const c = document.createElement("canvas");
  const rowH = 80;
  [c.width, c.height] = [420, lists.length * rowH];
  c.id = "sheet";
  c.style.cssText =
    "position:fixed;left:0;top:0;image-rendering:pixelated;transform-origin:0 0;transform:scale(2);background:#3b7340";
  const g = must(c.getContext("2d"), "a canvas");
  g.font = "8px monospace";
  lists.forEach(([name, pics], row) => {
    g.fillStyle = "#fff3cf";
    g.fillText(name, 2, row * rowH + 10);
    let x = 60;
    for (const s of pics) {
      g.drawImage(s.c, x, row * rowH + rowH - 6 - s.ay);
      g.fillStyle = "#b84d84";
      g.fillRect(x + s.ax, row * rowH + rowH - 6, 1, 1);
      x += s.c.width + 6;
    }
  });
  document.body.append(c);
}
if (params.has("sheet")) {
  sheet();
  throw new Error("The sheet alone");
}

type Pt = { x: number; y: number };
const isPt = (v: unknown): v is Pt =>
  typeof v === "object" && v !== null && "x" in v && "y" in v && typeof v.x === "number" && typeof v.y === "number";

/** The places to jump to and the pan's path, as the server found them. */
function readPlaces(said: unknown): { places: Record<string, Pt>; path: Pt[] } {
  if (typeof said !== "object" || said === null || !("places" in said) || !("path" in said))
    return { places: {}, path: [] };
  const found = typeof said.places === "object" && said.places !== null ? Object.entries(said.places) : [];
  return {
    places: Object.fromEntries(found.filter((e): e is [string, Pt] => isPt(e[1]))),
    path: Array.isArray(said.path) ? said.path.filter(isPt) : [],
  };
}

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
const said: unknown = await (await fetch("/places.json")).json();
const { places, path } = readPlaces(said);
// The page's space is a yard's, as it will be in the country: here a corner west of the capital's square.
const square = places.square ?? { x: 0, y: 0 };
runAt({ x: square.x - 1500, y: square.y - 900 });

/** A ground source that counts the tiles laid in flat colours: a tile of a chunk the view lacked and could not wait for. */
const counted = { rough: 0, stand: 0 };
const ground = countryGround(r);
// A part that came laid lanes or cut sites: that land is painted again, and what stands on it found again.
const changed = { at: 0 };
country.came((box) => {
  ground.changed(box);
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
canvas.style.cssText = "position:fixed;left:0;top:0;image-rendering:pixelated;transform-origin:0 0";
document.body.append(canvas);
const p = must(Painter.open(canvas, sc, { force2d: params.get("painter") === "2d" }), "a painter");
const dusk = p.layer();
const floor = new Floor(src, p);
/** Whose the land is: nobody's here; and how often it has changed, so the floor looks for chunks to paint again. */
const hands = (): Hands => ({ cleared: () => false, clearing: [], whose: String(ground.revision) });
const pics = countryPictures();

/** The camera: its middle in the page's pixels, and screen pixels to an art pixel. */
const start = fromCountry(square.x, square.y);
const cam = { x: start.x, y: start.y, z: 3 };
const keys = new Set<string>();
const label = document.createElement("pre");
label.style.cssText =
  "position:fixed;left:8px;top:8px;margin:0;font:12px monospace;color:#fff3cf;text-shadow:0 1px #000";
document.body.append(label);
const names = Object.keys(places);
/** The place jumped to last. */
const place = { at: 0 };
label.textContent = `${names.map((n, i) => `${i < 10 ? (i + 1) % 10 : "N/P"} ${n}`).join("\n")}\nseed ${COUNTRY_SEED}, ${p.webgl ? "WebGL2" : "Canvas 2D"}`;

/** The view's box in the page's pixels for the camera and the screen. */
function view(): Box {
  const dpr = devicePixelRatio;
  const w = Math.ceil((innerWidth * dpr) / cam.z);
  const h = Math.ceil((innerHeight * dpr) / cam.z);
  return { x: Math.round(cam.x - w / 2), y: Math.round(cam.y - h / 2), w, h };
}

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

/** Draws a frame of the view; gives back how long laying the floor took, in milliseconds. */
function draw(v: Box, t: number): number {
  const dpr = devicePixelRatio;
  if (canvas.width !== v.w || canvas.height !== v.h) [canvas.width, canvas.height] = [v.w, v.h];
  canvas.style.transform = `scale(${cam.z / dpr})`;
  p.origin(0, 0);
  p.begin("#1a1627");
  const laid = performance.now();
  floor.lay(v, hands());
  const floorMs = performance.now() - laid;
  const stood = performance.now();
  standing(v);
  counted.stand = performance.now() - stood;
  const o = toCountry(0, 0);
  for (const s of near.things) {
    const pic = pictureOf(pics, s);
    const [x, y] = [s.x - o.x - v.x, s.y - o.y - v.y];
    if (pic && x > -80 && x < v.w + 80 && y > -8 && y < v.h + 80) p.pic(pic.c, x - pic.ax, y - pic.ay);
  }
  const lights = near.lights.map((l) => ({
    x: l.x - o.x - v.x,
    y: l.y - o.y - v.y,
    r: l.r,
    power: l.power,
    reach: l.reach,
  }));
  lamplight(p, dusk, v.w, v.h, lights, lights.length, t / 1000, v.x);
  p.end();
  return floorMs;
}

/** A pan a script asked for: along points of the country at a speed, for so long, and what each frame took. */
interface Pan {
  readonly path: readonly { x: number; y: number }[];
  readonly speed: number;
  readonly until: number;
  along: number;
  readonly frames: { dt: number; work: number; floor: number; stand: number; rough: number }[];
  readonly done: (r: Pan["frames"]) => void;
}
const pan: { now: Pan | null } = { now: null };

/** A point `d` pixels along a path. */
function alongPath(pts: readonly { x: number; y: number }[], d: number): { x: number; y: number } {
  for (let k = 0; k + 1 < pts.length; k++) {
    const [a, b] = [pts[k] ?? { x: 0, y: 0 }, pts[k + 1] ?? { x: 0, y: 0 }];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (d <= len) return { x: a.x + ((b.x - a.x) * d) / len, y: a.y + ((b.y - a.y) * d) / len };
    d -= len;
  }
  return pts.at(-1) ?? { x: 0, y: 0 };
}

/** Whether nothing is coming or being painted: the floor's window is whole, no part is asked for or being taken in, and none came lately. */
const calm = (): boolean =>
  floor.waiting === 0 && asking.now === 0 && !country.taking && performance.now() - changed.at > 400;

/** The next frame, for a script that waits for the floor. */
const nextFrame = (): Promise<void> => new Promise<void>((done) => sc.frame(() => done()));

const last = { t: 0 };
function frame(t: number): void {
  const began = performance.now();
  const dt = last.t === 0 ? 16 : t - last.t;
  last.t = t;
  const moving = pan.now;
  if (moving) {
    moving.along += (moving.speed * dt) / 1000;
    const on = alongPath(moving.path, moving.along);
    const at = fromCountry(on.x, on.y);
    [cam.x, cam.y] = [at.x, at.y];
  } else {
    const speed = ((keys.has("Shift") ? TRAP : WALK) * dt) / 1000;
    if (keys.has("ArrowLeft") || keys.has("a")) cam.x -= speed;
    if (keys.has("ArrowRight") || keys.has("d")) cam.x += speed;
    if (keys.has("ArrowUp") || keys.has("w")) cam.y -= speed;
    if (keys.has("ArrowDown") || keys.has("s")) cam.y += speed;
  }
  counted.rough = 0;
  const v = view();
  const at = toCountry(v.x, v.y);
  const [tx, ty] = [Math.floor(at.x / 16), Math.floor(at.y / 16)];
  country.want({ x0: tx - WANTED, y0: ty - WANTED, x1: tx + (v.w >> 4) + WANTED, y1: ty + (v.h >> 4) + WANTED });
  const floorMs = draw(v, t);
  floor.paintAhead(hands(), v, began);
  country.work(PARTS_MS);
  if (moving) {
    moving.frames.push({
      dt,
      work: performance.now() - began,
      floor: floorMs,
      stand: counted.stand,
      rough: counted.rough,
    });
    if (t >= moving.until) {
      pan.now = null;
      moving.done(moving.frames);
    }
  }
  sc.frame(frame);
}
sc.frame(frame);

sc.on(window, "keydown", (e) => {
  const k = e.key;
  keys.add(k);
  // 1 to 9 and 0 jump to the first ten places, N and P go to the next and the one before.
  const n = k === "0" ? 10 : Number(k);
  if (n >= 1 && n <= names.length) handles.jump(names[n - 1] ?? "");
  if (k === "n" || k === "p") handles.jump(names[(place.at + (k === "n" ? 1 : names.length - 1)) % names.length] ?? "");
  if (k === "+" || k === "=") handles.zoom(cam.z + 1);
  if (k === "-") handles.zoom(cam.z - 1);
});
sc.on(window, "keyup", (e) => keys.delete(e.key));
sc.on(window, "blur", () => keys.clear());

/** What a script drives the page by. */
const handles = {
  places,
  path,
  /** The view's middle to a place of the country (its pixels). */
  look(x: number, y: number): void {
    const at = fromCountry(x, y);
    [cam.x, cam.y] = [at.x, at.y];
  },
  jump(name: string): void {
    const at = places[name];
    if (at) handles.look(at.x, at.y);
    place.at = Math.max(0, names.indexOf(name));
  },
  /** Screen pixels to an art pixel: from the natural zoom (3) to the furthest near one the window allows. */
  zoom(z: number): number {
    const most = furthestNear(innerWidth * devicePixelRatio, innerHeight * devicePixelRatio, windowSize(p.most));
    cam.z = Math.min(Math.max(z, most), Math.max(3, most));
    return cam.z;
  },
  furthest: (): number =>
    furthestNear(innerWidth * devicePixelRatio, innerHeight * devicePixelRatio, windowSize(p.most)),
  /** Waits until the parts the view wants have come and been taken in, and its ground is all painted and the window round it too. */
  async settled(): Promise<void> {
    // oxlint-disable-next-line no-await-in-loop -- the floor paints, and parts come, over successive frames
    for (let k = 0; k < 900 && (k < 10 || !calm()); k++) await nextFrame();
  },
  /** How many parts have changed the land so far. */
  revision: (): number => ground.revision,
  /** Pans along `pts` (the country's pixels) at `speed` art pixels a second for `ms`, and gives back each frame's times. */
  pan(pts: readonly { x: number; y: number }[], speed: number, ms: number): Promise<Pan["frames"]> {
    return new Promise((done) => {
      pan.now = { path: pts, speed, until: performance.now() + ms, along: 0, frames: [], done };
    });
  },
  /** The picture drawn now with its fires still (the time at 0): its size and its pixels, row by row, four bytes each, in base 64. */
  grab(): { w: number; h: number; rgba: string } {
    const v = view();
    draw(v, 0);
    const copy = document.createElement("canvas");
    [copy.width, copy.height] = [canvas.width, canvas.height];
    const g = copy.getContext("2d");
    g?.drawImage(canvas, 0, 0);
    const data = g?.getImageData(0, 0, copy.width, copy.height).data ?? new Uint8ClampedArray();
    let bin = "";
    for (let k = 0; k < data.length; k += 0x8000) bin += String.fromCharCode(...data.subarray(k, k + 0x8000));
    return { w: copy.width, h: copy.height, rgba: btoa(bin) };
  },
  painter: p.webgl ? "webgl" : "2d",
};
declare global {
  interface Window {
    country?: typeof handles;
  }
}
window.country = handles;
