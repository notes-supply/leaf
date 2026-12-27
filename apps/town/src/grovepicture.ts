import { beatAt } from "@sequoia-leaf/figures/sprites.ts";
import { CORAL, CREAM, EARTH, GOLD, GREEN, INK, LEAF, SKY, WATER } from "@sequoia-leaf/kit/palette.ts";
import { ell, rgb } from "@sequoia-leaf/kit/pix.ts";
import { type Body, WALK } from "@sequoia-leaf/kit/skin.ts";
import { widthOf, write } from "@sequoia-leaf/kit/text.ts";
import { clamp, type Ctx, hash, lerp, makeCanvas, must, vnoise } from "@sequoia-leaf/kit/util.ts";
import type { PullsNote } from "@sequoia-leaf/pulls";
import { figureThing, thingWon } from "@sequoia-leaf/town/things.ts";

import { type CampArt, pictureOf } from "./campart.ts";
import { buildStage, type Light, type Stage as Backdrop } from "./grovestage.ts";
import type { makeGroveUi } from "./groveui.ts";
import { GROVE, RARITY_NAMES, type Reveal, seedsOf, setHeadliner, type Showing, type Timeline } from "./pulls.ts";
import type { Sprites } from "./sprites.ts";

export type Finish = "leaf" | "lantern" | "aurora";
export const FINISH = { filler: "leaf", mid: "lantern", top: "aurora" } as const;
export const RANK: Record<Finish, number> = { leaf: 0, lantern: 1, aurora: 2 };
export const STARS: Record<Finish, number> = { leaf: 1, lantern: 2, aurora: 3 };
export const BLACK = 0.5;
export const TELL = 2.6;

interface Trio {
  d: string;
  m: string;
  l: string;
}

export interface Shown {
  readonly note: PullsNote;
  readonly says: Reveal;
  readonly finish: Finish;
  readonly tones: Trio;
  readonly pic: HTMLCanvasElement;
  readonly body: Body | null;
}

export interface Show extends Timeline {
  readonly list: readonly Shown[];
  readonly best: Finish;
  readonly rarest: number;
}

export const LETTER = 1 / 60;
const nameDoneAt = (p: Shown): number => 0.3 + p.says.name.length * LETTER;
export const starAt = (p: Shown, j: number): number => Math.max(nameDoneAt(p) + 0.06, 0.55) + j * 0.08;
export const tagAt = (p: Shown): number => starAt(p, STARS[p.finish] - 1) + 0.09;
export const lightStart = (i: number): number => 1.04 + i * 0.03;
export const flareAt = (i: number): number => 1.9 + i * 0.035;
export const arriveAt = (slot: number): number => slot * 0.11;
export const HOP = 0.22;
export const END_LINE = 1.3;
const END_BUTTONS = 1.45;

export const arrivalOrder = (show: Show): number[] =>
  [...show.list.keys()].filter((k) => k !== show.rarest).concat([show.rarest]);

const AUR: Trio[] = [
  { d: GREEN[2], m: GREEN[4], l: LEAF },
  { d: WATER[1], m: WATER[2], l: WATER[3] },
  { d: SKY[3], m: SKY[4], l: CORAL },
];
const mod = (a: number, n: number): number => ((a % n) + n) % n;
const auroraAt = (t: number, k = 0): Trio => AUR[mod(Math.floor(t * 3) + k, 3)] ?? { d: INK, m: INK, l: INK };
const mixed = (a: string, b: string, k: number): string => {
  const [r1, g1, b1] = rgb(a);
  const [r2, g2, b2] = rgb(b);
  return `rgb(${Math.round(lerp(r1, r2, k))},${Math.round(lerp(g1, g2, k))},${Math.round(lerp(b1, b2, k))})`;
};
export const tonesOf = (colour: string): Trio => ({
  d: mixed(colour, INK, 0.45),
  m: colour,
  l: mixed(colour, CREAM, 0.5),
});
const lit = (p: Shown, t = 0, k = 0): Trio => (p.finish === "aurora" ? auroraAt(t, k) : p.tones);
const dark = (colour: string): boolean => {
  const [r, g, b] = rgb(colour);
  return 0.3 * r + 0.55 * g + 0.15 * b > 140;
};

const clamp01 = (v: number): number => clamp(v, 0, 1);
const outCubic = (x: number): number => 1 - (1 - x) ** 3;
const inOutSine = (x: number): number => 0.5 - 0.5 * Math.cos(Math.PI * x);
const outBack = (x: number, s = 1.70158): number => 1 + (s + 1) * (x - 1) ** 3 + s * (x - 1) ** 2;
const inBack = (x: number, s = 1.70158): number => (s + 1) * x * x * x - s * x * x;
const r = Math.round;

function memo(cache: Map<string, HTMLCanvasElement>, id: string, make: () => HTMLCanvasElement): HTMLCanvasElement {
  let c = cache.get(id);
  if (!c) {
    c = make();
    cache.set(id, c);
  }
  return c;
}

const fitting = (src: HTMLCanvasElement, w: number, h: number, sizes: readonly number[]): number =>
  sizes.find((k) => src.width * k <= w && src.height * k <= h) ?? sizes.at(-1) ?? 1;

const footed = (p: Shown, spr: HTMLCanvasElement, k: number, x: number, y: number, up = 0): [number, number] => [
  r(x - spr.width / 2),
  r(y - spr.height + (p.body ? 2 * k : 0) - up),
];
const hopOf = (t: number, k: number, times = 1, each = 0.26): number =>
  t >= 0 && t < each * times ? Math.abs(Math.sin((t / each) * Math.PI)) * 5 * k : 0;

const seam = (x: number): number => (hash(x >> 1, 7, 3) - 0.5) * 0.2;
const revealSize = (p: Shown): number => (p.body ? 10 : 7);
const endSize = (p: Shown): number => (p.body ? 6 : 3);
const cardSize = (p: Shown, one: boolean): number => (p.body ? (one ? 8 : 4) : one ? revealSize(p) : endSize(p));
export const worth = (p: Shown): number => RARITY_NAMES.indexOf(p.note.rarity);

type Part = { kind: "tell" } | { kind: "reveal"; i: number; u: number } | { kind: "end"; v: number };
function partAt(s: Show, at: number): Part {
  if (at < s.tell) return { kind: "tell" };
  for (const [i, p] of s.list.entries()) {
    if (at < (s.starts[i + 1] ?? s.end) || s.list.length === 1)
      return { kind: "reveal", i, u: at - (s.starts[i] ?? 0) - (p.finish === "aurora" ? BLACK : 0) };
  }
  return { kind: "end", v: at - s.end };
}

/** What the ceremony shows of the Grove: its banners' faces, the pool chosen, and the pool's name and top prizes. */
export interface GroveOn {
  person(banner: string): { readonly id: string; readonly body: Body } | null;
  cast(): readonly { readonly as: string; readonly body: Body }[];
  pool(): string;
  banner(): Showing | null;
  poolName(): string;
  treants(): readonly string[];
}

/**
 * The ceremony as pictures: everything drawn onto one canvas (`whole`) of the stage's own pixels, `W` by `H` and the
 * margins `X0`, `Y0` beyond them. The page shows it scaled on the screen (`makeGrovePicture`); the Discord videos
 * draw it off the page (`video/`).
 */
export function makeGroveDrawing(sprites: Sprites, art: CampArt, grove: GroveOn) {
  const { c: whole, g } = makeCanvas(1, 1, true);
  const fx = makeCanvas(1, 1, true);

  let W = 640;
  let H = 360;
  let TALL = false;
  let X0 = 0;
  let Y0 = 0;
  let X1 = 640;
  let built: Backdrop | null = null;
  const scene = (): Backdrop => (built ??= buildStage(sprites, W / 2, H / 2, TALL ? 90 : 86, -X0 / 2, -Y0 / 2));
  /** The stage upright or wide, with margins of `x0`, `y0` stage pixels (zero or less, even) to its left and above. */
  function stage(tall: boolean, x0: number, y0: number): { readonly W: number; readonly H: number } {
    const was = `${W} ${X0} ${Y0}`;
    TALL = tall;
    W = TALL ? 360 : 640;
    H = TALL ? 640 : 360;
    X0 = x0;
    Y0 = y0;
    X1 = W - X0;
    if (was !== `${W} ${X0} ${Y0}`) {
      built = null;
      keptCache.clear();
      shownCache.clear();
    }
    whole.width = X1 - X0;
    whole.height = H - Y0;
    g.imageSmoothingEnabled = false;
    g.translate(-X0, -Y0);
    return { W, H };
  }

  const keptCache = new Map<string, HTMLCanvasElement>();
  const shownCache = new Map<string, HTMLCanvasElement>();
  function picture(prize: string, beat: 0 | 1 = 0): HTMLCanvasElement {
    const [kind, id = ""] = prize.split(":");
    const standing = kind === "headliner" && !setHeadliner(id) ? grove.person(id) : null;
    if (standing) return standing.body.frames[0]?.[0] ?? art.parcel.c;
    if (kind === "headliner" && !setHeadliner(id))
      return pictureOf(art, thingWon(`pull:${prize}`), 0, beat)?.c ?? art.parcel.c;
    return pictureOf(art, figureThing(setHeadliner(id) ?? id), 0, beat)?.c ?? art.parcel.c;
  }

  function sized(src: HTMLCanvasElement, id: string, k: number): HTMLCanvasElement {
    return memo(shownCache, `s${id}/${k}`, () => {
      const { c, g: cg } = makeCanvas(src.width * k, src.height * k);
      cg.drawImage(src, 0, 0, c.width, c.height);
      return c;
    });
  }
  function tinted(src: HTMLCanvasElement, id: string, colour: string): HTMLCanvasElement {
    return memo(shownCache, `t${id}${colour}`, () => {
      const { c, g: cg } = makeCanvas(src.width, src.height);
      cg.drawImage(src, 0, 0);
      cg.globalCompositeOperation = "source-in";
      cg.fillStyle = colour;
      cg.fillRect(0, 0, c.width, c.height);
      return c;
    });
  }

  function grown(src: HTMLCanvasElement, id: string, colour: string, rad: number): HTMLCanvasElement {
    return memo(shownCache, `g${id}${colour}${rad}`, () => {
      const s = tinted(src, id, colour);
      const { c, g: cg } = makeCanvas(s.width + rad * 2, s.height + rad * 2);
      for (let dy = -rad; dy <= rad; dy++)
        for (let dx = -rad; dx <= rad; dx++)
          if (Math.abs(dx) + Math.abs(dy) <= rad) cg.drawImage(s, rad + dx, rad + dy);
      return c;
    });
  }

  const edgeCache = new Map<string, [number, number, number][]>();
  function edgePoints(s: HTMLCanvasElement, id: string): [number, number, number][] {
    let pts = edgeCache.get(id);
    if (pts) return pts;
    const d = must(s.getContext("2d"), "2d context").getImageData(0, 0, s.width, s.height).data;
    const a = (x: number, y: number): boolean =>
      x >= 0 && y >= 0 && x < s.width && y < s.height && (d[(y * s.width + x) * 4 + 3] ?? 0) > 0;
    pts = [];
    for (let y = 0; y < s.height; y += 4)
      for (let x = 0; x < s.width; x++) {
        if (a(x, y) && !a(x - 1, y)) pts.push([x - 4, y, -1]);
        if (a(x, y) && !a(x + 1, y)) pts.push([x + 4, y, 1]);
      }
    edgeCache.set(id, pts);
    return pts;
  }

  function dimmed(light: Light, k: number): HTMLCanvasElement {
    return memo(keptCache, `dim${light}${k}`, () => {
      const src = scene().pic[light];
      const { c, g: cg } = makeCanvas(src.width, src.height);
      cg.drawImage(src, 0, 0);
      cg.globalAlpha = k;
      cg.fillStyle = INK;
      cg.fillRect(0, 0, c.width, c.height);
      return c;
    });
  }

  function nightStep(step: number): HTMLCanvasElement {
    return memo(keptCache, `night${step}`, () => {
      const src = scene().pic.night;
      const { c, g: cg } = makeCanvas(src.width, src.height);
      cg.drawImage(src, 0, 0);
      const bayer = [0, 2, 3, 1];
      for (let y = 0; y < src.height; y += 2)
        for (let x = 0; x < src.width; x += 2)
          if ((bayer[(((y + Y0) >> 1) & 1) * 2 + (((x + X0) >> 1) & 1)] ?? 0) >= step) cg.clearRect(x, y, 2, 2);
      return c;
    });
  }

  function standing(p: Shown, k: number, dir = 0, pose = 0): { spr: HTMLCanvasElement; id: string } {
    const id = `${p.note.prize}${p.body ? dir : ""}${pose}`;
    const src = p.body?.frames[dir]?.[pose] ?? picture(p.note.prize, pose === 1 ? 1 : 0);
    return { spr: sized(src, id, k), id: `${id}/${k}` };
  }

  function R(x: number, y: number, w: number, h: number, c: string, cx: Ctx = g): void {
    cx.fillStyle = c;
    cx.fillRect(r(x), r(y), r(w), r(h));
  }
  const lay = (c: HTMLCanvasElement): void => g.drawImage(c, X0, Y0);
  const flood = (c: string): void => R(X0, Y0, X1 - X0, H - Y0, c);
  function blank(): Ctx {
    fx.c.width = whole.width;
    fx.c.height = whole.height;
    fx.g.imageSmoothingEnabled = false;
    fx.g.translate(-X0, -Y0);
    return fx.g;
  }
  const disc = (cx: number, cy: number, rad: number, c: string): void => ell(g, r(cx), r(cy), r(rad), r(rad), c);
  const ellipse = (cx: number, cy: number, rx: number, ry: number, c: string): void =>
    ell(g, r(cx), r(cy), r(rx), Math.max(1, r(ry)), c);

  function groundRing(cx: number, cy: number, rx: number, ratio: number, w: number, c: string): void {
    g.fillStyle = c;
    cx = r(cx);
    cy = r(cy);
    const ry = Math.max(1, r(rx * ratio));
    const irx = rx - w;
    const iry = irx * ratio;
    for (let dy = -ry; dy <= ry; dy++) {
      const wo = Math.floor(rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry))) + 0.3);
      const wi = irx > 0 && Math.abs(dy) < iry ? Math.floor(irx * Math.sqrt(1 - (dy * dy) / (iry * iry))) : -1;
      if (wi < 0) g.fillRect(cx - wo, cy + dy, wo * 2 + 1, 1);
      else {
        g.fillRect(cx - wo, cy + dy, Math.max(1, wo - wi), 1);
        g.fillRect(cx + wi + 1, cy + dy, Math.max(1, wo - wi), 1);
      }
    }
  }

  function glow(cx: number, cy: number, rad: number, c: string, a: number): void {
    if (a <= 0) return;
    g.save();
    g.globalCompositeOperation = "lighter";
    g.globalAlpha = a;
    disc(cx, cy, rad, c);
    disc(cx, cy, rad * 0.68, c);
    disc(cx, cy, rad * 0.4, c);
    g.restore();
  }

  function say(s: string, x: number, y: number, px: number, colour: string, shadow?: string): number {
    if (shadow) write(g, s, x + px, y + px, { px, colour: shadow, shadow: false });
    return write(g, s, x, y, { px, colour, shadow: false });
  }
  const letters = (s: string, most: number, sizes: readonly number[]): number =>
    sizes.find((px) => widthOf(g, s, px) <= most) ?? sizes.at(-1) ?? 1;

  function nameLines(name: string, most: number, tall: number): { px: number; rows: string[] } {
    const words = name.split(" ");
    const breaks = words.slice(1).map((_w, k) => [words.slice(0, k + 1).join(" "), words.slice(k + 1).join(" ")]);
    for (const px of [5, 4, 3]) {
      if (widthOf(g, name, px) <= most) return { px, rows: [name] };
      const wide = (rows: readonly string[]): number => Math.max(...rows.map((row) => widthOf(g, row, px)));
      const two = breaks.toSorted((a, b) => wide(a) - wide(b))[0];
      if (two && px * 22 <= tall && wide(two) <= most) return { px, rows: two };
    }
    return { px: 2, rows: [name] };
  }

  function sparkle(x: number, y: number, size: number, c: string, core: string = CREAM): void {
    x = r(x);
    y = r(y);
    if (size <= 0) return;
    if (size === 1) return R(x, y, 1, 1, c);
    const arm = size - 1;
    R(x - arm, y, arm * 2 + 1, 1, c);
    R(x, y - arm, 1, arm * 2 + 1, c);
    if (size >= 4) R(x - 1, y - 1, 3, 3, c);
    R(x, y, 1, 1, core);
  }

  const STAR13 = [
    "......#......",
    "......#......",
    ".....###.....",
    ".....###.....",
    "#############",
    ".###########.",
    "..#########..",
    "...#######...",
    "...#######...",
    "..####.####..",
    "..###...###..",
    ".##.......##.",
    ".#.........#.",
  ];
  const STAR7 = ["...#...", "..###..", "#######", ".#####.", "..###..", ".##.##.", ".#...#."];
  function starSprite(rows: string[], main: string, shade: string, light: string): HTMLCanvasElement {
    return memo(keptCache, `star${rows.length}${main}${shade}${light}`, () => {
      const n = rows.length;
      const { c, g: cg } = makeCanvas(n + 2, n + 2);
      const on = (x: number, y: number): boolean => rows[y]?.charAt(x) === "#";
      for (let y = -1; y <= n; y++)
        for (let x = -1; x <= n; x++) {
          let col: string | null = null;
          if (on(x, y)) col = x > n / 2 && y >= n / 3 ? shade : y <= 3 && x === Math.floor(n / 2) ? light : main;
          else if (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1)) col = INK;
          if (col) {
            cg.fillStyle = col;
            cg.fillRect(x + 1, y + 1, 1, 1);
          }
        }
      return c;
    });
  }

  type Tag = readonly [string, string, string, string];
  const chipWidth = (text: string, px = 2): number => widthOf(g, text, px) + 5 * px;
  function chip(text: string, x: number, y: number, bg: string, top: string, fg: string, px = 2): number {
    const w = chipWidth(text, px);
    const h = 11 * px;
    R(x - 1, y - 1, w + 2, h + 2, INK);
    R(x, y, w, h, bg);
    R(x, y, w, px, top);
    R(x, y + h - px, w, px, INK);
    write(g, text, x + 3 * px, y + px, { px, colour: fg, shadow: false });
    return w;
  }

  function curtains(
    c: Ctx,
    t: number,
    base: number,
    amp: number,
    len: number,
    col: (x: number) => Trio,
    front: number,
    seed: number,
  ): void {
    for (let x = X0; x < X1; x += 2) {
      if (x > front - hash(x, seed, 9) * 18) continue;
      const n = x / 640;
      const hem = r(
        base + Math.sin(n * 5.2 + t * 0.7 + seed) * amp + Math.sin(n * 14 - t * 1.5 + seed * 2) * amp * 0.35,
      );
      const swell = 0.7 + 0.3 * Math.sin(n * 9 + t * 0.9 + seed);
      const streak = vnoise(x / 7 - t * 3, seed * 7, 11);
      const L = r(len * swell * (0.3 + 0.7 * streak));
      const k = col(x);
      R(x, hem - 3, 2, 3, k.l, c);
      R(x, hem - 9, 2, 6, k.m, c);
      const solid = r(L * 0.4);
      R(x, hem - 9 - solid, 2, solid, k.d, c);
      c.fillStyle = k.d;
      for (let yy = hem - 10 - solid; yy > hem - 9 - L; yy--) if ((yy + (x >> 1)) % 2 === 0) c.fillRect(x, yy, 2, 1);
      c.fillStyle = k.m;
      for (let yy = hem; yy < hem + 4; yy++) if ((yy + (x >> 1)) % 2 === 0) c.fillRect(x, yy, 2, 1);
    }
  }

  function throughMask(draw: (c: Ctx) => void, mask: HTMLCanvasElement): void {
    const c = blank();
    draw(c);
    c.globalCompositeOperation = "destination-in";
    c.drawImage(mask, X0, Y0);
    lay(fx.c);
  }

  const LIGHT_RISE = 0.3;
  const auroraShape = (): [number, number, number, number, number] =>
    TALL ? [330, 14, 190, 200, 56] : [150, 12, 104, 86, 34];

  function lanternGlow(ti: number, k: number, size = 20): void {
    if (k <= 0) return;
    scene().lanterns.forEach(([x, y], i) => {
      const p = Math.floor((0.5 + 0.5 * Math.sin(ti * 2.4 + i * 1.7)) * 3.99) / 3;
      glow(x, y, size + p * 4, GOLD[0], (0.1 + p * 0.05) * k);
      R(x - 2, y - 2, 4, 6, GOLD[3]);
    });
  }

  function stars(ta: number): void {
    for (const [x, y, k] of scene().stars) {
      if (hash(x, Math.floor(ta * 4 + k * 10), 3) < 0.15) continue;
      const c = k > 0.8 ? CREAM : k > 0.45 ? GOLD[2] : SKY[4];
      if (k > 0.93) sparkle(x, y, 2, c);
      else R(x, y, 2, 2, c);
    }
  }

  function lowerThird(base: number): void {
    for (let x = Math.floor(X0 / 12) * 12; x < X1; x += 12) {
      const top = base - Math.floor(x / 24) * 3;
      R(x, top, 12, H - top, SKY[1]);
      R(x, top, 12, 2, INK);
    }
    R(X0, Math.max(base, H - 32), X1 - X0, 32, SKY[0]);
  }
  const dropped = (at: number): number => r(inBack(at / 0.4, 1.4) * (H - Y0));

  const THIRD = 372;
  const NAME_AT = (): { x: number; y: number; most: number } =>
    TALL ? { x: W / 2, y: THIRD + 2, most: W - 24 } : { x: W - 16, y: 92, most: 256 };

  function bannerField(sink: number): void {
    if (TALL) lowerThird(THIRD + sink);
    else
      for (let y = Y0 + sink; y < H; y++) {
        const edge = r(384 - 0.3 * (y - sink));
        R(edge, y, 6, 1, GOLD[1]);
        R(edge + 6, y, 2, 1, INK);
        R(edge + 8, y, X1 - edge - 8, 1, SKY[0]);
      }
    const name = grove.poolName();
    const at = NAME_AT();
    const px = letters(name, at.most, [4, 3, 2]);
    const x = TALL ? r(at.x - widthOf(g, name, px) / 2) : at.x - widthOf(g, name, px);
    say(name, x, at.y + sink + (4 - px) * 5, px, CREAM, INK);
  }

  function group(cast: ReturnType<GroveOn["cast"]>, ti: number, left: number, front: number): void {
    const k = 3;
    const rows = cast.length > 12 ? 3 : cast.length > 5 ? 2 : 1;
    const across = Math.ceil(cast.length / rows);
    for (let row = rows - 1; row >= 0; row--) {
      const feet = front - row * 28;
      const right = (TALL ? W - 4 : 384 - 0.3 * feet) - 18;
      const step = Math.min(34, (right - left) / Math.max(1, across - 0.5));
      const line = cast.slice(row * across, (row + 1) * across);
      const shift = line.length < across ? (across - line.length) / 2 : (row % 2) / 2;
      for (const [i, { as, body }] of line.entries()) {
        const x = left + (i + shift) * step;
        const y = feet - (TALL ? Math.floor(x / 24) * 3 - 12 : 0);
        const spr = sized(body.frames[0]?.[0] ?? art.parcel.c, `cast${as}`, k);
        const hop = hopOf(mod(ti + (row * across + i) * 2.3, 9) - 8, k);
        ellipse(x, y - 1, 5 * k, k / 2, INK);
        g.drawImage(spr, r(x - spr.width / 2), r(y - spr.height + 2 * k - hop));
      }
    }
  }

  function faces(ti: number, sink: number): void {
    const feet = (TALL ? THIRD - 18 : 344) + sink;
    const cast = grove.cast();
    const cx = cast.length > 0 ? 58 : TALL ? 118 : 110;
    group(cast, ti, cx + 62, feet - 22);
    const b = grove.banner();
    const person = b && grove.person(b.id);
    if (grove.pool() !== GROVE && b && person) {
      const k = 8;
      const spr = sized(person.body.frames[0]?.[0] ?? art.parcel.c, `face${b.id}`, k);
      ellipse(cx, feet - 1, 5 * k, k / 2, INK);
      g.drawImage(spr, r(cx - spr.width / 2), r(feet - spr.height + 2 * k - hopOf(mod(ti, 4) - 3, k)));
      return;
    }
    const stands = [
      [158, -40, 84],
      [92, -22, 100],
      [0, 0, 132],
    ] as const;
    grove.treants().forEach((prize, i) => {
      const [dx, dy, box] = stands[i % stands.length] ?? [0, 0, 100];
      const beat = beatAt(ti, i / 3);
      const pic = picture(prize, beat);
      const spr = sized(pic, `${prize}${beat}`, fitting(pic, box, box * 1.4, [6, 5, 4, 3, 2, 1]));
      ellipse(cx + dx, feet + dy - 1, spr.width * 0.46, 4, INK);
      g.drawImage(spr, r(cx + dx - spr.width / 2), feet + dy - spr.height);
    });
  }

  function drawBanner(ti: number): void {
    const st = scene();
    lay(st.pic.day);
    lanternGlow(ti, 1);
    for (let k = 0; k < 8; k++) {
      const [lx, ly] = st.lanterns[k % st.lanterns.length] ?? [0, 0];
      const ph = mod(ti / (2.4 + hash(k, 1, 5) * 1.6) + hash(k, 2, 5), 1);
      if (ph < 0.85)
        R(
          lx + (hash(k, 3, 5) - 0.5) * 40 + Math.sin(ti * 1.3 + k) * 4,
          ly - ph * 110,
          2,
          2,
          ph < 0.5 ? GOLD[2] : GOLD[1],
        );
    }
    faces(ti, 0);
    bannerField(0);
  }

  const drifting =
    (t: number, speed: number, layer: number) =>
    (x: number): Trio =>
      AUR[mod(Math.floor((x / W) * 1.3 - t * speed + layer + seam(x)), 3)] ?? auroraAt(0);

  function tellColour(s: Show, t: number, layer: number): (x: number) => Trio {
    if (s.best === "aurora") return drifting(t, 0.9, layer);
    const c: Trio = s.best === "leaf" ? { d: GREEN[2], m: GREEN[4], l: LEAF } : { d: GOLD[0], m: GOLD[1], l: GOLD[3] };
    return () => c;
  }

  function aurora(t: number, col: (layer: number) => (x: number) => Trio, front: number): void {
    const st = scene();
    const [hem, amp, len, hem2, len2] = auroraShape();
    throughMask((c) => {
      curtains(c, t * 1.2 + 7, hem2, amp * 0.7, len2, col(1), front - 40, 3);
      curtains(c, t, hem, amp, len, col(0), front, 1);
    }, st.sky);
    g.save();
    g.beginPath();
    g.rect(X0, Y0, r(front - 20) - X0, H - Y0);
    g.clip();
    lay(tinted(st.rim, "rim", col(0)(W / 2).m));
    g.restore();
  }

  function drawTell(s: Show, t: number): void {
    const tt = Math.min(t, 2.4);
    const ta = s.best === "aurora" ? t : tt;
    const st = scene();
    if (tt < 0.4) {
      const step = Math.floor(tt / 0.1);
      const sink = dropped(tt);
      lay(st.pic.day);
      if (step > 0) lay(nightStep(step));
      lanternGlow(0, 1 - step / 2);
      faces(0, sink);
      bannerField(sink);
      return;
    }
    lay(st.pic.night);
    stars(ta);

    if (t >= 1.6)
      aurora(ta, (layer) => tellColour(s, ta, layer), X0 + inOutSine(clamp01((t - 1.6) / 0.6)) * (X1 - X0 + 40));

    const [lx, ly] = st.root;
    const top = Y0 + 3;
    if (tt < 1.0) {
      if (tt < 0.6) {
        const k = (tt - 0.4) / 0.2;
        glow(lx, top, 8, GOLD[0], 0.3);
        sparkle(lx, top, k < 0.35 ? 2 : k < 0.7 ? 5 : 4, GOLD[2]);
        R(lx - 1, top - 1, 3, 3, CREAM);
      } else {
        const u = (tt - 0.6) / 0.4;
        const y = r(top + (ly - top) * u * u);
        const trail = r(5 + u * u * 40);
        for (let k = 1; k <= trail; k++)
          if (k < trail * 0.45 || k % 2 === 0)
            R(lx, y - 3 - k, 2, 1, k < trail * 0.3 ? CREAM : k < trail * 0.6 ? GOLD[2] : GOLD[1]);
        glow(lx, y, 9, GOLD[0], 0.3);
        R(lx - 1, y - 3, 4, 5, CREAM);
        R(lx, y - 4, 2, 7, CREAM);
      }
    }
    if (tt >= 1.0) {
      const u = tt - 1.0;
      if (u < 0.1) {
        glow(lx, ly, 44, GOLD[1], u < 0.05 ? 0.4 : 0.2);
        disc(lx, ly, u < 0.05 ? 7 : 4, CREAM);
      }
      if (u < 0.32)
        for (let k = 0; k < 9; k++) {
          const vx = (k - 4) * 22 + (hash(k, 4, 1) - 0.5) * 10;
          const vy = -70 - hash(k, 5, 1) * 50;
          R(lx + vx * u, ly + vy * u + 440 * u * u, 2, 2, k % 2 ? GOLD[2] : CREAM);
        }
      const ring = (delay: number, max: number, c0: string): void => {
        const k = (u - delay) / 0.55;
        if (k <= 0 || k >= 1) return;
        const rx = 5 + Math.pow(k, 0.55) * max;
        g.save();
        g.globalAlpha = k < 0.45 ? 1 : k < 0.75 ? 0.6 : 0.3;
        groundRing(lx, ly, rx, 0.15, 2 + k * 7, k < 0.25 ? CREAM : c0);
        g.restore();
      };
      if (u < 0.8) {
        const k = outCubic(Math.min(1, u / 0.5));
        const rx = 16 + k * W * 0.6;
        const ry = Math.max(2, r(rx * 0.22));
        const c = blank();
        c.fillStyle = "#fff";
        for (let dy = -ry; dy <= ry; dy++) {
          const w = Math.floor(rx * Math.sqrt(1 - (dy * dy) / (ry * ry)));
          c.fillRect(lx - w, ly + dy, w * 2 + 1, 1);
        }
        c.globalCompositeOperation = "source-in";
        c.drawImage(st.pic.dusk, X0, Y0);
        g.save();
        g.beginPath();
        g.rect(X0, st.horizon, X1 - X0, H - st.horizon);
        g.clip();
        g.globalAlpha = u < 0.2 ? 0.9 : u < 0.4 ? 0.65 : u < 0.6 ? 0.4 : 0.2;
        lay(fx.c);
        g.restore();
      }
      ring(0, TALL ? 230 : 320, GOLD[2]);
      ring(0.1, TALL ? 150 : 210, GOLD[1]);
      glow(lx, ly, 14, GOLD[0], 0.16);
      R(lx - 2, ly, 6, 2, GOLD[2]);
    }
    s.list.forEach((p, i) => {
      const s0 = lightStart(i);
      if (tt < s0) return;
      const k = clamp01((tt - s0) / LIGHT_RISE);
      const [pxw, pyw] = st.perches[s.list.length === 1 ? 5 : i] ?? [lx, ly - 100];
      const e = outCubic(k);
      const sway = Math.sin(k * Math.PI * 2 + i * 1.7) * 12 * (1 - k);
      const x = r(lerp(lx, pxw, e) + sway);
      const y = r(lerp(ly, pyw, outCubic(Math.min(1, k * 1.1)))) + (k >= 1 ? r(Math.sin(ta * 3 + i * 1.3)) : 0);
      if (k < 1) for (let q = 1; q < 5; q++) R(x, y + q * 4, 2, 2, q <= 2 ? GOLD[2] : GOLD[1]);
      const fa = flareAt(i);
      if (tt < fa) {
        glow(x, y, 7, GOLD[0], 0.22);
        R(x - 2, y - 2, 4, 4, GOLD[1]);
        R(x - 1, y - 1, 2, 2, CREAM);
      } else {
        const u = tt - fa;
        const c = lit(p, ta, i);
        const big = RANK[p.finish];
        glow(x, y, 10 + big * 6, c.m, 0.18 + big * 0.05);
        if (u < 0.05) {
          sparkle(x, y, 9 + big * 3, CREAM);
          disc(x, y, 3 + big, CREAM);
        } else {
          sparkle(x, y, 4 + big * 2, c.m, c.l);
          disc(x, y, 1 + big, c.l);
          R(x, y, 1, 1, CREAM);
        }
      }
    });
  }

  const placeOf = (): { cx: number; feet: number; nameX: number | null; nameY: number; most: number; tall: number } =>
    TALL
      ? { cx: 180, feet: 390, nameX: null, nameY: 424, most: 336, tall: 70 }
      : { cx: 172, feet: 340, nameX: 318, nameY: 84, most: 306, tall: 115 };

  function backdrop(f: Finish, u: number): void {
    if (f === "leaf") return lay(dimmed("day", 0.35));
    if (f === "lantern") {
      lay(dimmed("dusk", 0.12));
      return lanternGlow(u, 1, 22);
    }
    lay(scene().pic.night);
    stars(u);
    aurora(u + 3, (layer) => drifting(u, 1.1, layer), X1 + 60);
  }

  function band(cx: number, cy: number, slope: number, half: number, colour: string, off: number, shade = 0): void {
    const d = off * (X1 - X0 - Y0 + 260);
    for (let y = Y0; y < H; y++) {
      const xc = cx + slope * (y - cy - d * 0.6) - d;
      if (shade > 0) {
        g.globalAlpha = shade;
        g.fillStyle = INK;
        g.fillRect(r(xc), y, X1 - xc, 1);
        g.globalAlpha = 1;
      }
      g.fillStyle = colour;
      g.fillRect(r(xc - half), y, r(half * 2), 1);
    }
  }

  function drawPips(s: Show, cur: number, revealedCur: boolean): void {
    const n = s.list.length;
    if (n < 2) return;
    const size = TALL ? 6 : 5;
    const gap = 4;
    const x0 = r(W / 2 - (n * size + (n - 1) * gap) / 2);
    const y = H - (TALL ? 16 : 11);
    s.list.forEach((p, k) => {
      const x = x0 + k * (size + gap);
      const c = k < cur || (k === cur && revealedCur) ? p.tones : null;
      if (k === cur) {
        R(x - 2, y - 3, size + 4, size + 4, CREAM);
        R(x - 1, y - 2, size + 2, size + 2, INK);
        R(x, y - 1, size, size, c ? c.m : SKY[2]);
        if (c) R(x, y - 1, size, 1, c.l);
      } else {
        R(x - 1, y - 1, size + 2, size + 2, INK);
        R(x, y, size, size, c ? c.m : SKY[1]);
        if (c) R(x, y, size, 1, c.l);
      }
    });
  }

  function drawReveal(s: Show, i: number, u: number): void {
    const p = must(s.list[i], "a prize");
    const f = p.finish;
    flood(INK);
    if (u < 0) return;

    const pl = placeOf();
    backdrop(f, u);

    const slope = TALL ? -0.62 : 0.62;
    const bcy = TALL ? 230 : H / 2;
    const snap = u >= 0.35 && u < 0.35 + 2 / 60;
    const wide = f === "leaf" ? GREEN[2] : f === "lantern" ? CORAL : SKY[2];
    band(pl.cx - 8, bcy, slope, TALL ? 82 : 76, snap ? lit(p, u).l : wide, 1 - outCubic(clamp01(u / 0.12)));
    band(
      pl.cx + (TALL ? 104 : 98),
      bcy,
      slope,
      TALL ? 12 : 11,
      snap ? CREAM : p.tones.m,
      1 - outBack(clamp01((u - 0.03) / 0.12), 1.4),
      TALL ? 0 : f === "aurora" ? 0.15 : 0.5,
    );

    if (f === "lantern") lanternGlow(u, 1, 22);
    if (TALL) lowerThird(410);

    const isLit = u >= 0.35;
    if (f === "lantern")
      for (let k = 0; k < 46; k++) {
        const h1 = hash(k, i, 1);
        const h2 = hash(k, i, 2);
        const h3 = hash(k, i, 3);
        const span = pl.feet + 20;
        const y = r(pl.feet + 10 - mod(u * (22 + h2 * 40) + h3 * span, span));
        const x = r(pl.cx + (h1 - 0.5) * (TALL ? 340 : 300) + Math.sin(u * 2.4 + h3 * 6) * 3);
        if (hash(k, Math.floor(u * 8), 4) < 0.12) continue;
        const size = h2 > 0.7 ? 3 : 2;
        R(x, y, size, size, h3 > 0.66 ? GOLD[3] : h3 > 0.33 ? GOLD[2] : GOLD[1]);
      }

    if (u >= 0.1) {
      const K = revealSize(p);
      const half = (p.body ? 12 : p.pic.width) * K * 0.5;
      const k = clamp01((u - 0.1) / 0.23);
      const from = X0 - half - 20;
      const x = isLit ? pl.cx : r(lerp(from, pl.cx, outCubic(k)));
      const step = WALK[Math.floor((x - from) / K / 5) % 4] ?? 0;
      const pose = p.body ? (isLit ? 0 : step) : isLit ? beatAt(u - 0.35) : 0;
      const { spr, id } = standing(p, K, isLit ? 0 : 2, pose);
      const again = p.body ? hopOf(mod(u - 0.35, 4) - 3, 10) : 0;
      const up = isLit ? Math.max(again, hopOf(u - 0.35, 10, f === "aurora" ? 2 : 1)) : 0;
      const [sx, sy] = footed(p, spr, K, x, pl.feet, up);
      ellipse(x, pl.feet - 2, half * 0.84, 5, INK);
      if (!isLit) {
        const col = lit(p, u * 1.5).l;
        const speed = 3 * (1 - k) ** 2;
        if (speed > 0.25)
          for (let n = 0; n < 7; n++) {
            const ly = pl.feet - spr.height * 0.85 + r(hash(n, i, 31) * spr.height * 0.7);
            const len = r(speed * (40 + hash(n, i, 32) * 60));
            R(x - half * 0.84 - len, ly, len, 2, n % 3 === 0 ? CREAM : col);
          }
        g.drawImage(tinted(spr, id, col), sx, sy);
      } else {
        const frame = Math.floor((u - 0.35) * 60);
        if (frame < 3) g.drawImage(grown(spr, id, "#ffffff", 3 - frame), sx - (3 - frame), sy - (3 - frame));
        g.drawImage(spr, sx, sy);
        if (f === "aurora") {
          const pts = edgePoints(spr, id);
          for (let n = 0; n < 34; n++) {
            const [ex, ey, side] = pts[Math.floor(hash(n, 8, 21) * pts.length)] ?? [0, 0, 1];
            const ph = mod((u - 0.35) / (0.5 + hash(n, 9, 21) * 0.5) + hash(n, 10, 21), 1);
            const size =
              ph < 0.1 ? 1 : ph < 0.2 ? 3 : ph < 0.32 ? 5 : ph < 0.44 ? 4 : ph < 0.56 ? 2 : ph < 0.66 ? 1 : 0;
            sparkle(sx + ex + side * 3, sy + ey - r(ph * 8), size, auroraAt(u + n * 0.37).l);
          }
        }
      }
    }

    const { name, rarity } = p.says;
    const { px: PX, rows: lines } = nameLines(name, pl.most, pl.tall);
    const left = (w: number): number => (pl.nameX === null ? r(W / 2 - w / 2) : pl.nameX);
    let stamped = Math.max(0, Math.min(name.length, Math.floor((u - 0.3) / LETTER) + 1));
    const landing = stamped > 0 && u - (0.3 + (stamped - 1) * LETTER) < LETTER;
    lines.forEach((line, n) => {
      const shown = Math.min(line.length, stamped);
      stamped -= line.length + 1;
      if (shown <= 0) return;
      const nx = left(widthOf(g, line, PX));
      const jolt = landing && stamped < 0 ? 1 : 0;
      const ny = pl.nameY + n * PX * 11 + jolt;
      say(line.slice(0, shown), nx, ny, PX, CREAM, f === "aurora" ? auroraAt(u * 1.25).d : SKY[2]);
      if (jolt)
        write(g, line.charAt(shown - 1), nx + widthOf(g, line.slice(0, shown - 1), PX), ny, {
          px: PX,
          colour: "#ffffff",
          shadow: false,
        });
    });
    const starsN = STARS[f];
    const starGap = 19;
    const rankW = chipWidth(rarity);
    const rowW = rankW + 12 + starsN * starGap;
    const ry = pl.nameY + lines.length * PX * 11 + 4;
    const rx = left(rowW) + (pl.nameX === null ? 0 : 3);
    const rankAt = nameDoneAt(p) + 0.02;
    if (u >= rankAt) {
      const drop = u - rankAt < 1 / 30 ? -2 : 0;
      chip(rarity, rx, ry + drop, p.tones.m, p.tones.l, dark(p.tones.m) ? INK : CREAM);
    }
    const sc = lit(p, u);
    for (let j = 0; j < starsN; j++) {
      const a = starAt(p, j);
      if (u < a) continue;
      const τ = u - a;
      const sx = rx + rankW + 20 + j * starGap;
      const sy = ry + 11;
      const main = f === "aurora" ? auroraAt(u + j * 0.33).l : f === "leaf" ? LEAF : GOLD[1];
      const shade = f === "aurora" ? auroraAt(u + j * 0.33).m : f === "leaf" ? GREEN[4] : GOLD[0];
      const img =
        τ < 1 / 30
          ? starSprite(STAR7, CREAM, CREAM, CREAM)
          : τ < 0.08
            ? starSprite(STAR13, "#ffffff", CREAM, "#ffffff")
            : starSprite(STAR13, main, shade, CREAM);
      g.drawImage(img, r(sx - img.width / 2), r(sy - img.height / 2) + (τ >= 1 / 30 && τ < 0.08 ? -2 : 0));
      if (τ < 0.24)
        for (let k = 0; k < 8; k++) {
          const ang = (k / 8) * Math.PI * 2 + 0.4;
          const d = 8 + (τ / 0.24) * 12;
          R(sx + Math.cos(ang) * d, sy + Math.sin(ang) * d, τ < 0.12 ? 2 : 1, τ < 0.12 ? 2 : 1, k % 2 ? sc.l : CREAM);
        }
    }
    const ta = tagAt(p);
    const tags: Tag[][] = [
      [p.says.owned ? [p.says.have, SKY[1], SKY[3], WATER[3]] : [p.says.have, GOLD[1], GOLD[3], INK]],
    ];
    if (p.says.seeds) tags[0]?.push([p.says.seeds, GREEN[1], GREEN[4], LEAF]);
    tags.forEach((row, n) => {
      let x = left(row.reduce((sum, [text]) => sum + chipWidth(text) + 8, -8)) + (pl.nameX === null ? 0 : 3);
      row.forEach(([text, bg, top, fg], m) => {
        const at = ta + (n * 2 + m) * 0.07;
        if (u >= at) chip(text, x, ry + 30 + n * 28 + (u - at < 1 / 30 ? -3 : u - at < 2 / 30 ? 1 : 0), bg, top, fg);
        x += chipWidth(text) + 8;
      });
    });

    drawPips(s, i, isLit);
  }

  interface Spot {
    x: number;
    feet: number;
    above?: true;
  }
  function spots(s: Show): Spot[] {
    const rows: readonly (readonly [number, readonly number[], boolean])[] = TALL
      ? [
          [196, [80, 180, 280], false],
          [368, [51, 137, 223, 309], false],
          [540, [80, 180, 280], false],
        ]
      : [
          [202, [84, 189, 294, 399, 504], true],
          [302, [136, 241, 346, 451, 556], false],
        ];
    const all = rows.flatMap(([feet, xs, above]) => xs.map((x): Spot => (above ? { x, feet, above } : { x, feet })));
    const front = TALL ? 8 : 7;
    const [best] = all.splice(front, 1);
    const out: Spot[] = [];
    s.list.forEach((_p, k) => {
      const spot = k === s.rarest ? best : all.shift();
      out.push(spot ? (k === s.rarest && !TALL ? { ...spot, feet: spot.feet + 6 } : spot) : { x: W / 2, feet: H - 60 });
    });
    return out;
  }

  function drawEnd(s: Show, v: number): void {
    backdrop(s.best, v);
    const flick = Math.floor(v * 8) % 3;
    g.save();
    g.globalCompositeOperation = "lighter";
    g.globalAlpha = 0.06 + flick * 0.01;
    ellipse(W / 2, H + 10, (X1 - X0) * 0.6, TALL ? 170 : 100, GOLD[0]);
    ellipse(W / 2, H + 10, (X1 - X0) * 0.4, TALL ? 110 : 66, GOLD[0]);
    g.restore();
    for (let k = 0; k < 10; k++) {
      const ph = mod(v / (1.6 + hash(k, 1, 44) * 1.4) + hash(k, 2, 44), 1);
      const x = W / 2 + (hash(k, 3, 44) - 0.5) * W * 0.7 + Math.sin(v * 2 + k) * 6;
      if (ph < 0.8 && hash(k, Math.floor(v * 6), 45) > 0.15)
        R(x, H + 4 - ph * (TALL ? 260 : 150), 1, 1, ph < 0.4 ? GOLD[2] : GOLD[0]);
    }

    const sp = spots(s);
    const order = arrivalOrder(s);
    const rare = must(s.list[s.rarest], "the rarest");
    const at = must(sp[s.rarest], "its spot");
    const rc = lit(rare, v);
    const rareLand = arriveAt(order.indexOf(s.rarest)) + HOP * 0.5;
    if (v >= rareLand - 0.05) {
      const k = Math.min(1, (v - rareLand + 0.05) / 0.15);
      const pulse = Math.floor((0.5 + 0.5 * Math.sin(v * 2.2)) * 2.99);
      g.save();
      g.globalCompositeOperation = "lighter";
      for (let b = 0; b < 5; b++) {
        g.globalAlpha = 0.06 * k;
        disc(at.x, at.feet - 66, (78 + pulse * 3) * (1 - b * 0.17), rc.m);
      }
      g.restore();
      g.save();
      g.globalAlpha = 0.5 * k;
      ellipse(at.x, at.feet - 1, 46, 7, rc.d);
      g.restore();
      for (let j = 0; j < 6; j++) {
        const ph = mod(v / 0.9 + hash(j, 1, 51), 1);
        const size = ph < 0.15 ? 1 : ph < 0.3 ? 3 : ph < 0.45 ? 2 : ph < 0.55 ? 1 : 0;
        const ang = hash(j, 2, 51) * Math.PI * 2;
        sparkle(
          at.x + Math.cos(ang) * (46 + hash(j, 3, 51) * 16),
          at.feet - 66 + Math.sin(ang) * 62,
          size * k,
          lit(rare, v, j).l,
        );
      }
    }

    const drawOrder = [...s.list.keys()].toSorted((a, b) => (sp[a]?.feet ?? 0) - (sp[b]?.feet ?? 0));
    let shaded = false;
    for (const k of drawOrder) {
      const p = s.list[k];
      const spot = sp[k];
      if (!p || !spot) continue;
      const τ = v - arriveAt(order.indexOf(k));
      if (τ < 0) continue;
      const isRare = k === s.rarest;
      const q = clamp01(τ / HOP);
      const dy = τ < HOP ? r((isRare ? 16 : 9) * 4 * q * (1 - q)) : 0;
      if (!TALL && spot.feet > 250 && !shaded) {
        shaded = true;
        g.save();
        g.globalAlpha = 0.3;
        flood(INK);
        g.restore();
      }
      const size = endSize(p);
      const { spr, id } = standing(p, size, 0, p.body ? 0 : beatAt(v, k / 3));
      const glad = isRare && τ >= HOP ? hopOf(mod(τ - HOP, 1.6) - 1.0, 6, 2) : 0;
      const [x, y] = footed(p, spr, size, spot.x, spot.feet, dy + glad);
      ellipse(spot.x, spot.feet - 1, Math.max(14, spr.width * 0.42), 3, INK);
      if (τ < 1 / 30) g.drawImage(tinted(spr, id, "#ffffff"), x, y);
      else {
        if (isRare && τ >= HOP && τ < HOP + 0.06) g.drawImage(grown(spr, id, CREAM, 2), x - 2, y - 2);
        g.drawImage(spr, x, y);
      }
      if (τ >= HOP && τ < HOP + 0.18) {
        const d = (τ - HOP) / 0.18;
        for (const side of [-1, 1])
          R(spot.x + side * (spr.width * 0.42 + d * 10), spot.feet - 2 - r(d * 3), 2, 2, EARTH[2]);
      }
    }

    if (v >= END_LINE) {
      const text = seedsOf(s.list.map((p) => p.note));
      const drop = v - END_LINE < 0.08 ? -4 + r(((v - END_LINE) / 0.08) * 4) : 0;
      say(text, r(W / 2 - widthOf(g, text, 2) / 2), (TALL ? 22 : 8) + drop, 2, LEAF, INK);
    }
  }

  /**
   * What came out, as one still on the wide stage: every prize standing in reveal order, five to a row, each with its
   * name, its stars and whether it is new; the pool and the Seeds won above. Ends a Discord video, or stands alone.
   */
  function drawCard(s: Show): void {
    backdrop(s.best, 2);
    g.save();
    g.globalAlpha = 0.45;
    flood(INK);
    g.restore();
    const n = s.list.length;
    const one = n === 1;
    const cols = Math.min(n, 5);
    const cellW = one ? 300 : 124;
    const head = `${grove.poolName()}  ${seedsOf(s.list.map((p) => p.note))}`;
    say(head, r(W / 2 - widthOf(g, head, 2) / 2), 10, 2, LEAF, INK);
    s.list.forEach((p, k) => {
      const cx = r(W / 2 + ((k % cols) - (cols - 1) / 2) * cellW);
      const feet = one ? 214 : 124 + Math.floor(k / cols) * 156;
      const size = cardSize(p, one);
      const { spr } = standing(p, size);
      const tones = lit(p, 2, k);
      if (k === s.rarest && !one) {
        g.save();
        g.globalCompositeOperation = "lighter";
        for (let ring = 0; ring < 5; ring++) {
          g.globalAlpha = 0.06;
          disc(cx, feet - spr.height / 2, Math.max(spr.width, spr.height) * 0.62 * (1 - ring * 0.17), tones.m);
        }
        g.restore();
        g.save();
        g.globalAlpha = 0.5;
        ellipse(cx, feet - 1, 46, 7, tones.d);
        g.restore();
      }
      ellipse(cx, feet - 1, Math.max(14, spr.width * 0.42), one ? 5 : 3, INK);
      const [x, y] = footed(p, spr, size, cx, feet);
      g.drawImage(spr, x, y);
      const name = p.says.name;
      const px = letters(name, cellW - 10, one ? [4, 3, 2] : [2, 1]);
      const below = feet + (one ? 12 : 4);
      say(name, r(cx - widthOf(g, name, px) / 2), below, px, CREAM, SKY[2]);
      const starsN = STARS[p.finish];
      const gap = 17;
      const starY = below + 1 + px * 10;
      let starH = 0;
      for (let j = 0; j < starsN; j++) {
        // As the reveal draws them: a top prize's stars each in a colour of the aurora.
        const sky = lit(p, 2 + j * 0.33, k);
        const main = p.finish === "aurora" ? sky.l : p.finish === "leaf" ? LEAF : GOLD[1];
        const shade = p.finish === "aurora" ? sky.m : p.finish === "leaf" ? GREEN[4] : GOLD[0];
        const star = starSprite(STAR13, main, shade, CREAM);
        starH = star.height;
        g.drawImage(star, r(cx - ((starsN - 1) * gap) / 2 + j * gap - star.width / 2), starY);
      }
      const tag = p.says.owned ? p.says.have : "New";
      const [bg, top, fg] = p.says.owned ? [SKY[1], SKY[3], WATER[3]] : [GOLD[1], GOLD[3], INK];
      chip(tag, r(cx - chipWidth(tag, 1) / 2), starY + starH + 2, bg, top, fg, 1);
    });
  }

  function drawAt(show: Show | null, t: number, stood: number, idle: number): void {
    if (!show) drawBanner(idle);
    else {
      const part = partAt(show, t);
      if (part.kind === "tell") drawTell(show, t);
      else if (part.kind === "reveal") drawReveal(show, part.i, part.u + stood);
      else drawEnd(show, part.v);
    }
  }

  return {
    whole,
    stage,
    draw: drawAt,
    card: drawCard,
    picture,
    spots,
    dropped,
    forget: (): void => {
      shownCache.clear();
      edgeCache.clear();
    },
  };
}

/** The ceremony on the page: drawn (`makeGroveDrawing`), fitted to the window, scaled onto its canvas, with the page's own words and buttons laid over it. */
export function makeGrovePicture(
  sprites: Sprites,
  art: CampArt,
  ui: ReturnType<typeof makeGroveUi>,
  grove: Omit<GroveOn, "poolName" | "treants">,
) {
  const canvas = ui.canvas;
  const screen2d = must(canvas.getContext("2d"), "2d context");
  const drawing = makeGroveDrawing(sprites, art, {
    ...grove,
    poolName: () => ui.poolName(),
    treants: () => ui.treants(),
  });
  const { whole } = drawing;
  let SCALE = 2;
  const under = makeCanvas(1, 1);

  function resize(w: number, h: number): void {
    under.c.width = w;
    under.c.height = h;
    under.g.fillStyle = INK;
    under.g.fillRect(0, 0, w, h);
    fit();
  }

  function fit(): void {
    const dpr = devicePixelRatio || 1;
    const tall = innerHeight > innerWidth;
    const w0 = tall ? 360 : 640;
    const h0 = tall ? 640 : 360;
    let px = Math.min(innerWidth / w0, innerHeight / h0) * dpr;
    if (px - Math.floor(px) < Math.floor(px) / 100) px = Math.floor(px);
    SCALE = px / dpr;
    const left = Math.round(((innerWidth - w0 * SCALE) / 2) * dpr) / dpr;
    const top = Math.ceil((innerHeight - h0 * SCALE) * dpr) / dpr;
    const X0 = -2 * Math.ceil(Math.max(left, innerWidth - left - w0 * SCALE) / SCALE / 2);
    const Y0 = -2 * Math.ceil(top / SCALE / 2);
    const { W, H } = drawing.stage(tall, X0, Y0);
    const plain = Number.isInteger(px);
    const up = plain ? 1 : Math.ceil(px);
    canvas.width = whole.width * up;
    canvas.height = whole.height * up;
    screen2d.imageSmoothingEnabled = false;
    Object.assign(canvas.style, {
      left: `${X0 * SCALE}px`,
      top: `${Y0 * SCALE}px`,
      width: `${whole.width * SCALE}px`,
      height: `${whole.height * SCALE}px`,
      imageRendering: plain ? "pixelated" : "auto",
    });
    ui.fit(W, H, SCALE, tall, left, top);
  }

  function paint(show: Show | null, t: number, stood: number, idle: number): void {
    drawing.draw(show, t, stood, idle);
    screen2d.drawImage(whole, 0, 0, canvas.width, canvas.height);
    layout(show, t, stood);
  }
  function layout(show: Show | null, t: number, stood: number): void {
    const s = show;
    const many = s !== null && s.list.length > 1;
    const v = s ? t - s.end : -1;
    ui.names.hidden = !many || v < 0;
    if (s && many && v >= 0) {
      const sp = drawing.spots(s);
      const order = arrivalOrder(s);
      s.list.forEach((p, k) => {
        const tag = ui.names.children[k];
        const spot = sp[k];
        if (!(tag instanceof HTMLElement) || !spot) return;
        tag.style.visibility = v - arriveAt(order.indexOf(k)) >= HOP * 0.5 ? "visible" : "hidden";
        tag.style.left = `${spot.x * SCALE}px`;
        const tall = (p.body ? 24 : p.pic.height) * endSize(p);
        tag.style.top = `${(spot.above ? spot.feet - tall - 4 : spot.feet + 4) * SCALE}px`;
        tag.classList.toggle("above", spot.above === true);
      });
    }
    const dropping = s !== null && s.tell > 0 && t < 0.4;
    ui.banner.hidden = s !== null && !dropping;
    ui.banner.style.transform = dropping ? `translateY(${drawing.dropped(t) * SCALE}px)` : "";
    ui.skip.hidden = s === null || dropping || t >= s.end;
    ui.go.hidden = !s?.waits.includes(t);
    ui.go.style.transform = `translateY(${r((1 - outBack(clamp01(stood / 0.3), 1.3)) * 50) * SCALE}px)`;
    const b = v - (many ? END_BUTTONS : 0.2);
    ui.end.hidden = s === null || b < 0;
    if (b >= 0) ui.end.style.transform = `translateY(${r((1 - outBack(clamp01(b / 0.3), 1.3)) * 50) * SCALE}px)`;
  }

  return { under, resize, fit, picture: drawing.picture, paint, forget: drawing.forget };
}
