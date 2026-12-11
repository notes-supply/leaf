import { type Frames, framesOf, rigOf, shownAs } from "@sequoia-leaf/figures/sprites.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { CORAL, CREAM, GOLD, GREEN, INK, LEAF, SKY, WATER } from "@sequoia-leaf/kit/palette.ts";
import { bitmap, ell, outlined, paint, R, rgb } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, hash, makeCanvas } from "@sequoia-leaf/kit/util.ts";
import { RARITIES, type Rarity } from "@sequoia-leaf/pulls";
import type { FigureId } from "@sequoia-leaf/raid/content/figures.ts";
import { LEVELS } from "@sequoia-leaf/raid/content/rooms.ts";

import { FINISH, type Finish, STARS } from "./grovepicture.ts";
import { tierOf } from "./pulls.ts";

const PLUM = "#171025";
const WHITE = "#ffffff";

const hex = (n: number): string => Math.round(n).toString(16).padStart(2, "0");
export function mix(a: string, b: string, k: number): string {
  const [r1, g1, b1] = rgb(a);
  const [r2, g2, b2] = rgb(b);
  return `#${hex(r1 + (r2 - r1) * k)}${hex(g1 + (g2 - g1) * k)}${hex(b1 + (b2 - b1) * k)}`;
}

interface Tones {
  readonly d: string;
  readonly m: string;
  readonly l: string;
}
// The ceremony's tones of a rarity's colour.
const tonesOf = (colour: string): Tones => ({ d: mix(colour, INK, 0.45), m: colour, l: mix(colour, CREAM, 0.5) });
const dimmed = (t: Tones): Tones => ({ d: mix(t.d, INK, 0.5), m: mix(t.m, INK, 0.45), l: mix(t.l, INK, 0.45) });

// The ceremony's aurora, a light at a time.
const AURORA: readonly Tones[] = [
  { d: GREEN[2], m: GREEN[4], l: LEAF },
  { d: WATER[1], m: WATER[2], l: WATER[3] },
  { d: SKY[3], m: SKY[4], l: CORAL },
];

export const finishOf = (rarity: Rarity): Finish => FINISH[tierOf(rarity)];

// A card is drawn in the interface's pixels, its figure `s` of them to a pixel of its own.
export interface Geo {
  readonly s: number;
  readonly rim: number;
  readonly w: number;
  readonly h: number;
  readonly fw: number;
  readonly fh: number;
  readonly feet: number;
  readonly nameY: number;
  readonly nameH: number;
  readonly gem: number;
  readonly gemY: number;
}
const CELL_W = 24;
const CELL_H = 29;
export function geoOf(s: number): Geo {
  // The smallest card, one of a row of them, has no room for a name: its figure says who it is.
  const nameH = s <= 1 ? 0 : s <= 2 ? 9 : s <= 4 ? 14 : 19;
  const gem = s <= 2 ? 3 : s <= 4 ? 5 : 7;
  const fh = CELL_H * s;
  // A larger card has room for a band of its rarity's colour in its rim.
  const edge = s >= 3 ? 4 : 3;
  const nameY = edge + fh + 1;
  return {
    s,
    rim: edge,
    w: CELL_W * s + edge * 2,
    h: nameY + nameH + gem + 4 + edge,
    fw: CELL_W * s,
    fh,
    feet: edge + fh - 2 * s,
    nameY,
    nameH,
    gem,
    gemY: nameY + nameH + 1,
  };
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const dither = (x: number, y: number, share: number): boolean => (BAYER[(y & 3) * 4 + (x & 3)] ?? 0) < share * 16;
// One of `stops` for a place along them, the two nearest mixed in a pattern of whole pixels.
function banded(stops: readonly string[], at: number, x: number, y: number): string {
  const k = Math.max(0, Math.min(stops.length - 1, at * (stops.length - 1)));
  const i = Math.floor(k);
  return (dither(x, y, k - i) ? stops[i + 1] : stops[i]) ?? stops[0] ?? INK;
}

export interface Look {
  readonly rarity: Rarity;
  readonly level: number;
  readonly owned: boolean;
  /**
   * For a thing that grows by itself (a critter), where a figure's level is its copies: how far through its level
   * it is, shown as a bar where a figure's levels are gems; whether it is grown all the way, and well on the way.
   */
  readonly grown?: { readonly share: number; readonly full: boolean; readonly rich: boolean };
}
const tones = (look: Look): Tones => {
  const t = tonesOf(RARITIES[look.rarity].colour);
  return look.owned ? t : dimmed(t);
};

function field(g: Ctx, geo: Geo, look: Look, t: Tones): void {
  const finish = look.owned ? finishOf(look.rarity) : "leaf";
  const ground = geo.feet - geo.s;
  const sky =
    finish === "lantern"
      ? [SKY[0], SKY[1], mix(SKY[2], t.d, 0.35), mix(SKY[3], t.m, 0.3)]
      : [mix(t.d, PLUM, look.owned ? 0.5 : 0.8)];
  const floor = finish === "lantern" ? mix(t.d, INK, 0.25) : mix(t.d, PLUM, look.owned ? 0.25 : 0.7);
  for (let y = geo.rim; y < geo.rim + geo.fh; y++) {
    for (let x = geo.rim; x < geo.rim + geo.fw; x++) {
      const under = y > ground || (y === ground && dither(x, y, 0.5));
      R(g, x, y, 1, 1, under ? floor : banded(sky, (y - geo.rim) / (ground - geo.rim), x, y));
    }
  }
}

// The night a foil card's figure stands in: a veil the foil shows through, a few stars, the ground it stands on.
function night(g: Ctx, geo: Geo): void {
  const ground = geo.feet - geo.s;
  g.globalAlpha = 0.76;
  R(g, geo.rim, geo.rim, geo.fw, ground - geo.rim, SKY[0]);
  g.globalAlpha = 0.9;
  R(g, geo.rim, ground, geo.fw, geo.rim + geo.fh - ground, INK);
  g.globalAlpha = 1;
  for (let n = 0; n < 5 * geo.s; n++) {
    const x = geo.rim + 1 + Math.floor(hash(n, 3, 9) * (geo.fw - 2));
    const y = geo.rim + 1 + Math.floor(hash(n, 4, 9) * (ground - geo.rim - 2));
    R(g, x, y, 1, 1, n % 3 === 0 ? CREAM : WATER[3]);
  }
}

type Ring = readonly [lit: string | null, shade: string | null];
// A foil card's second ring, a side at a time, cleared of the ground drawn under the frame.
function hollow(g: Ctx, geo: Geo, side: number): void {
  const [w, h] = [geo.w - 6, geo.h - 6];
  if (side === 0) g.clearRect(3, 2, w, 1);
  else if (side === 1) g.clearRect(3, geo.h - 3, w, 1);
  else if (side === 2) g.clearRect(2, 3, 1, h);
  else g.clearRect(geo.w - 3, 3, 1, h);
}
// Rings from the edge inward, the top and left of each lit, the corners cut; a ring of nothing is left clear.
function rings(g: Ctx, w: number, h: number, list: readonly Ring[], cut: number): void {
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const cx = Math.min(x, w - 1 - x);
      const cy = Math.min(y, h - 1 - y);
      const d = cx + cy <= cut ? 0 : Math.min(cx, cy);
      const ring = list[d];
      if (cx + cy < cut || (!ring && d >= list.length)) {
        if (cx + cy < cut) g.clearRect(x, y, 1, 1);
        continue;
      }
      const colour = ring?.[x === d || (y === d && x < w - 1 - d) ? 0 : 1] ?? null;
      if (colour === null) g.clearRect(x, y, 1, 1);
      else R(g, x, y, 1, 1, colour);
    }
  }
}

const gilt = (look: Look): boolean => look.owned && (look.grown ? look.grown.full : look.level >= LEVELS.most);
const rich = (look: Look): boolean => look.owned && (look.grown ? look.grown.rich : look.level >= 3);
function rim(geo: Geo, look: Look, t: Tones, foil: boolean): Ring[] {
  const finish = finishOf(look.rarity);
  const outer: Ring = [INK, INK];
  const band: Ring[] = geo.rim > 3 ? [[t.m, t.m]] : [];
  const hole: Ring = [null, null];
  if (gilt(look)) return [outer, [GOLD[3], GOLD[0]], ...band, finish === "aurora" && foil ? hole : [GOLD[1], GOLD[0]]];
  if (finish === "leaf") return [outer, [t.m, t.m], ...band, [t.d, t.d]];
  if (finish === "lantern") return [outer, [t.l, t.d], ...band, look.owned ? [GOLD[1], GOLD[0]] : [t.d, t.d]];
  return foil ? [outer, [mix(t.l, WHITE, 0.4), t.m], hole, ...band] : [outer, [t.l, t.m], ...band, [t.d, t.d]];
}

const CREST = ["...1...", "..121..", ".12321.", "1232321", ".11111."];
const STAR = ["..y..", "yyYyy", ".yYy.", ".y.y."];
function starIn(body: string, light: string, k: number): HTMLCanvasElement {
  const pic = bitmap(STAR, { y: body, Y: light });
  const { c, g } = makeCanvas(pic.width * k, pic.height * k);
  g.drawImage(pic, 0, 0, c.width, c.height);
  return outlined(c, INK);
}
function stars(g: Ctx, geo: Geo, look: Look, x: number, y: number): void {
  const finish = finishOf(look.rarity);
  const k = geo.s >= 6 ? 3 : geo.s >= 3 ? 2 : 1;
  for (let j = 0; j < STARS[finish]; j++) {
    const lit = finish === "aurora" ? (AURORA[j] ?? AURORA[0]) : null;
    const [body, light] = lit ? [lit.m, lit.l] : finish === "leaf" ? [GREEN[4], LEAF] : [GOLD[1], GOLD[2]];
    const pic = look.owned ? starIn(body ?? INK, light ?? INK, k) : starIn(SKY[1], SKY[2], k);
    g.drawImage(pic, x + j * (pic.width - 1), y);
  }
}

function plate(g: Ctx, geo: Geo, look: Look, t: Tones): void {
  const y = geo.nameY;
  const bottom = geo.h - geo.rim;
  R(g, geo.rim, y - 1, geo.fw, 1, look.owned && finishOf(look.rarity) !== "leaf" ? GOLD[0] : t.d);
  R(g, geo.rim, y, geo.fw, bottom - y, mix(t.d, INK, look.owned ? 0.5 : 0.7));
  const { gem } = geo;
  const step = gem + (gem > 3 ? 2 : 1);
  const across = LEVELS.most * step - (step - gem);
  const left = Math.round(geo.w / 2 - across / 2);
  if (look.grown) {
    const lit = look.owned ? Math.round(across * Math.max(0, Math.min(1, look.grown.share))) : 0;
    R(g, left, geo.gemY, across, gem, INK);
    R(g, left, geo.gemY, lit, gem, t.m);
    R(g, left, geo.gemY, lit, 1, gilt(look) ? GOLD[2] : t.l);
    return;
  }
  for (let n = 0; n < LEVELS.most; n++) {
    const x = left + n * step;
    const lit = look.owned && n < look.level;
    R(g, x, geo.gemY, gem, gem, lit ? t.m : INK);
    if (lit) {
      R(g, x, geo.gemY, gem - 1, gem - 1, gilt(look) ? GOLD[2] : t.l);
      R(g, x, geo.gemY, 1, 1, WHITE);
    } else if (look.owned) R(g, x + gem - 1, geo.gemY + gem - 1, 1, 1, t.d);
  }
}

function corners(g: Ctx, geo: Geo): void {
  const n = geo.s > 3 ? 6 : 4;
  for (const [fx, fy] of [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ] as const) {
    for (let k = 0; k < n; k++) {
      const x = (step: number, deep: number): number => (fx ? geo.w - 2 - deep - step : 1 + deep + step);
      const y = (step: number, deep: number): number => (fy ? geo.h - 2 - deep - step : 1 + deep + step);
      if (k > 0) {
        R(g, x(k, 0), y(0, 0), 1, 1, GOLD[2]);
        R(g, x(0, 0), y(k, 0), 1, 1, GOLD[1]);
      }
      if (k < n - 1 && k > 0) {
        R(g, x(k, 1), y(0, 1), 1, 1, GOLD[0]);
        R(g, x(0, 1), y(k, 1), 1, 1, GOLD[0]);
      }
    }
  }
}

function crest(g: Ctx, geo: Geo): void {
  const pic = bitmap(CREST, { "1": GOLD[0], "2": GOLD[1], "3": GOLD[3] });
  const k = geo.s > 3 ? 2 : 1;
  const edged = outlined(pic, INK);
  g.drawImage(edged, Math.round(geo.w / 2 - (edged.width * k) / 2), 0, edged.width * k, edged.height * k);
}

// A card without its figure and its name: the frame its rarity has, richer for each copy, over the ground its finish has.
// A foil card's is clear where the foil shows: through its rim, and under the veil of its night.
// `ground` is a ground of its own in place of its finish's (a moonlit critter's night): no foil shows through such a card.
export function cardArt(geo: Geo, look: Look, ground?: (g: Ctx, geo: Geo) => void): HTMLCanvasElement {
  const { c, g } = makeCanvas(geo.w, geo.h + 3);
  const t = tones(look);
  const foil = !ground && look.owned && finishOf(look.rarity) === "aurora";
  g.translate(0, 3);
  if (ground) ground(g, geo);
  else if (foil) night(g, geo);
  else field(g, geo, look, t);
  plate(g, geo, look, t);
  const { c: frame, g: fg } = makeCanvas(geo.w, geo.h);
  rings(fg, geo.w, geo.h, rim(geo, look, t, foil || (!ground && look.owned)), 2);
  // The rim alone: the middle of the frame's own canvas is clear, and what is drawn above shows through it.
  fg.clearRect(geo.rim, geo.rim, geo.fw, geo.h - geo.rim * 2);
  g.drawImage(frame, 0, 0);
  // Its clear ring is where the foil shows whole.
  if (foil) for (let n = 0; n < 4; n++) hollow(g, geo, n);
  if (rich(look)) corners(g, geo);
  stars(g, geo, look, geo.rim + 2, geo.rim + 2);
  if (look.owned && (look.rarity === "Yggdrasil" || gilt(look))) {
    g.translate(0, -3);
    crest(g, geo);
  }
  return c;
}
// The foil under a foil card: the aurora's lights in bands across it, twice the card wide and the same again every card's width, so it can slide for ever.
export function foilArt(geo: Geo): HTMLCanvasElement {
  const lights = AURORA.flatMap((a) => [a.d, a.m, a.l, a.m]);
  const stops = [...lights, lights[0] ?? INK];
  return paint(geo.w * 2, geo.h, (x, y) => {
    const along = (x + y * 0.6 + Math.sin(y / (3 * geo.s)) * 2 * geo.s) / geo.w;
    return banded(stops, along - Math.floor(along), x, y);
  });
}

// A lantern card's light, behind its figure: warm rings, each a step fainter.
export function glowArt(geo: Geo, rarity: Rarity): HTMLCanvasElement {
  const { c, g } = makeCanvas(geo.fw, geo.fh);
  const t = tonesOf(RARITIES[rarity].colour);
  const cx = geo.fw / 2;
  const cy = geo.feet - geo.rim - 9 * geo.s;
  const reach = 15 * geo.s;
  const steps: readonly (readonly [number, string, number])[] = [
    [1, t.m, 0.16],
    [0.8, GOLD[0], 0.24],
    [0.58, GOLD[1], 0.3],
    [0.34, GOLD[2], 0.34],
  ];
  for (const [share, colour, alpha] of steps) {
    g.globalAlpha = alpha;
    ell(g, cx, cy, reach * share, reach * share * 0.86, colour);
  }
  g.globalAlpha = 1;
  return c;
}

// The light a foil card throws round itself, three cards wide: the aurora's three lights, each to its own side, in rings a step fainter.
export function lightArt(geo: Geo): HTMLCanvasElement {
  const size = geo.w * 3;
  const { c, g } = makeCanvas(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [dx, dy] = [(x - size / 2) / (size / 2), (y - size / 2) / (size / 2)];
      const step = Math.floor((1 - Math.hypot(dx, dy)) * 5);
      if (step < 1) continue;
      g.globalAlpha = step * 0.07;
      R(g, x, y, 1, 1, (AURORA[dx < -0.25 ? 0 : dx > 0.25 ? 2 : 1] ?? AURORA[0])?.m ?? INK);
    }
  }
  g.globalAlpha = 1;
  return c;
}

export interface Cell {
  readonly w: number;
  readonly h: number;
  readonly ax: number;
  readonly ay: number;
  readonly tall: number;
  readonly key: string;
}
/** A thing's standing pictures, whatever baked them, and a word that changes when they do. */
export interface Pictures {
  readonly frames: Frames;
  readonly key: string;
  /** A person on a rig: their dark shape has no edge of its own. */
  readonly person?: boolean;
}
const picturesOf = (figure: FigureId): Pictures => ({
  frames: framesOf(figure),
  key: shownAs(figure),
  person: rigOf(figure) !== null,
});
export const cellOf = (figure: FigureId): Cell => cellFor(picturesOf(figure));
export function cellFor(p: Pictures): Cell {
  const f = p.frames;
  return { w: f.w, h: f.h + 3, ax: f.ax, ay: f.ay + 3, tall: Math.min(f.tall, f.room), key: p.key };
}

// A figure's two standing pictures side by side over its shadow, one that flies a pixel higher in the second; one not had yet as its dark shape, once.
export const stripArt = (figure: FigureId, owned: boolean): HTMLCanvasElement => stripFor(picturesOf(figure), owned);
export function stripFor(p: Pictures, owned: boolean): HTMLCanvasElement {
  const f = p.frames;
  const cell = cellFor(p);
  const { c, g } = makeCanvas(cell.w * (owned ? 2 : 1), cell.h);
  if (!owned) {
    if (p.person) g.drawImage(outlined(f.dark, SKY[2]), -1, 2);
    else g.drawImage(f.dark, 0, 3);
    return c;
  }
  const lift = f.flies ? [2, 3] : [0, 0];
  f.idle.forEach((pic, n) => {
    g.globalAlpha = 0.5;
    ell(g, n * cell.w + cell.ax, cell.ay - 1, f.wide * 0.42, 1.5, INK);
    g.globalAlpha = 1;
    g.drawImage(pic, n * cell.w, 3 - (lift[n] ?? 0));
  });
  return c;
}

// Where a figure's picture stands on a card, in the interface's pixels from the card's corner: on its feet, or from the top for one too tall, whose foot the name hides.
export function standsAt(geo: Geo, cell: Cell): { x: number; y: number; w: number; h: number } {
  const fits = (cell.tall + 1) * geo.s <= geo.feet - geo.rim - geo.s;
  return {
    x: Math.round(geo.w / 2 - cell.ax * geo.s),
    y: fits ? geo.feet - cell.ay * geo.s : geo.rim + geo.s - (cell.ay - 1 - cell.tall) * geo.s + geo.s,
    w: cell.w * geo.s,
    h: cell.h * geo.s,
  };
}

// A whole card as a picture, for one that is shared: its ground and frame, its light, its figure standing, its foil at rest.
export function drawCard(g: Ctx, geo: Geo, look: Look, figure: FigureId, x: number, y: number): void {
  const finish = look.owned ? finishOf(look.rarity) : "leaf";
  const cell = cellOf(figure);
  const at = standsAt(geo, cell);
  g.save();
  g.translate(x, y);
  if (finish === "aurora") {
    g.save();
    g.beginPath();
    g.rect(2, 2, geo.w - 4, geo.h - 4);
    g.clip();
    g.drawImage(foilArt(geo), -Math.round(geo.w * 0.35), 0);
    g.restore();
  }
  g.drawImage(cardArt(geo, look), 0, -3);
  if (finish === "lantern") g.drawImage(glowArt(geo, look.rarity), geo.rim, geo.rim);
  g.save();
  g.beginPath();
  g.rect(geo.rim, geo.rim, geo.fw, geo.fh);
  g.clip();
  const strip = stripArt(figure, look.owned);
  g.drawImage(strip, 0, 0, cell.w, cell.h, at.x, at.y, at.w, at.h);
  g.restore();
  g.restore();
}

// Pictures as classes of one stylesheet of the page: each is drawn once, the first time something wears it.
const book: { sheet: CSSStyleSheet | null; made: Map<string, string> } = { sheet: null, made: new Map() };
export function worn(key: string, draw: () => HTMLCanvasElement): string {
  if (!book.sheet) {
    book.sheet = new CSSStyleSheet();
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, book.sheet];
  }
  let name = book.made.get(key);
  if (name === undefined) {
    name = `ca-${book.made.size}`;
    book.made.set(key, name);
    book.sheet.insertRule(`.${name}{background-image:url(${draw().toDataURL("image/png")})}`);
  }
  return name;
}

export const geoVars = (geo: Geo): string =>
  `--gw:${geo.w};--gh:${geo.h};--fw:${geo.fw};--fh:${geo.fh};--ny:${geo.nameY};--nh:${geo.nameH};--rim:${geo.rim}`;

export interface Carded extends Look {
  readonly prize: string;
  readonly figure: FigureId;
  readonly name: string;
}
/** A card of anything that stands: a figure of the pulls, or a critter. */
export interface CardOf extends Look {
  readonly key: string;
  readonly name: string;
  readonly pictures: Pictures;
  /** A ground of its own, where its rarity's is not it (a moonlit critter's night): no foil or glow is laid with it. */
  readonly ground?: { readonly key: string; readonly draw: (g: Ctx, geo: Geo) => void };
}
// A card as the page has it: its pictures as classes, its name as words. `stage` leaves its figure out, for whoever draws it moving.
export function cardNode(
  e: Carded,
  geo: Geo,
  tag: "button" | "div" = "button",
  stage: HTMLElement | null = null,
): { slot: HTMLElement; card: HTMLElement } {
  const { figure, prize, ...look } = e;
  const made = cardOf({ ...look, key: prize, pictures: picturesOf(figure) }, geo, tag, stage);
  made.slot.dataset.prize = prize;
  return made;
}
export function cardOf(
  e: CardOf,
  geo: Geo,
  tag: "button" | "div" = "button",
  stage: HTMLElement | null = null,
): { slot: HTMLElement; card: HTMLElement } {
  const own = e.ground;
  const finish = e.owned && !own ? finishOf(e.rarity) : "leaf";
  const cell = cellFor(e.pictures);
  const at = standsAt(geo, cell);
  const fig = el(
    "i",
    `cf ${worn(`f/${cell.key}/${e.owned}`, () => stripFor(e.pictures, e.owned))}${e.owned ? "" : " gap"}`,
  );
  fig.style.cssText = `--x:${at.x - geo.rim};--y:${at.y - geo.rim};--w:${at.w};--h:${at.h}`;
  const grown = e.grown ? `/${Math.round(e.grown.share * 8)}${e.grown.full}${e.grown.rich}` : "";
  const art = worn(`a/${geo.s}/${e.rarity}/${e.owned ? e.level : -1}${grown}${own ? `/${own.key}` : ""}`, () =>
    cardArt(geo, e, own?.draw),
  );
  const card = el(
    tag,
    `cc${e.owned ? "" : " gap"}`,
    tag === "button" ? { type: "button" } : {},
    finish === "aurora"
      ? el("span", "cc-in", {}, el("span", `cc-foil ${worn(`foil/${geo.s}`, () => foilArt(geo))}`))
      : null,
    el("span", `cc-art ${art}`),
    finish === "lantern"
      ? el("span", `cc-glow ${worn(`glow/${geo.s}/${e.rarity}`, () => glowArt(geo, e.rarity))}`)
      : null,
    el("span", "cc-win", {}, stage ?? fig),
    geo.nameH > 0 ? el("span", `cc-name${e.name.length > 9 ? " long" : ""}`, { text: e.name }) : null,
  );
  const slot = el("div", `cs${geo.s <= 2 ? " small" : geo.s >= 6 ? " big" : ""}`, {}, card);
  slot.dataset.card = e.key;
  return { slot, card };
}

// A pointer already let go by the time its press is heard cannot be held: the press goes on without it.
export function held(node: Element, pointer: number): void {
  try {
    node.setPointerCapture(pointer);
  } catch {}
}
