/**
 * Critters' pictures for Discord (`apps/api/src/discord/critters.ts`), drawn off the page: a critter large, whole
 * pixels, on the ground of its habitat under a dusk sky, in the town's palette. Leaf says what is drawn and with which
 * words (`Picture`); this draws it, and never decides anything. A critter is its portrait as `packages/figures` bakes
 * it (`critterpics.ts`), plain, moonlit, or dark for one seen and not caught.
 */
import { critterPortrait } from "@sequoia-leaf/figures/critterpics.ts";
import { BARK, CREAM, EARTH, GOLD, GREEN, INK, LEAF, PAPER, SKY, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { write } from "@sequoia-leaf/kit/text.ts";
import { type Ctx, hash, makeCanvas } from "@sequoia-leaf/kit/util.ts";

/** One critter as drawn: a species' form (the first is 1), plain or moonlit, on its habitat's ground. */
export interface Drawn {
  readonly species: string;
  readonly form: number;
  readonly moonlit: boolean;
  readonly habitat: string;
}

/** A panel of a row: a critter, and the words under it. */
export interface Panel {
  readonly critter: Drawn;
  readonly title: string;
  readonly line: string;
}

/**
 * What Leaf asks to be drawn: one critter on a card in its rarity's colour, with a mark ("NEW", "MOONLIT") or none;
 * a row of panels, `cols` to a line, one of them `picked` (or -1); a dex, a tile for each species; a fight, the two
 * sides' parties; or a trade, what each side gives.
 */
export type Picture =
  | {
      readonly kind: "one";
      readonly critter: Drawn;
      readonly colour: string;
      readonly title: string;
      readonly line: string;
      readonly mark: string;
    }
  | { readonly kind: "row"; readonly panels: readonly Panel[]; readonly cols: number; readonly picked: number }
  | {
      readonly kind: "dex";
      readonly title: string;
      readonly tiles: readonly { readonly critter: Drawn; readonly is: "caught" | "seen" | "unseen" }[];
    }
  | { readonly kind: "versus"; readonly sides: readonly [Side, Side]; readonly line: string }
  | { readonly kind: "sides"; readonly sides: readonly TradeSide[] };

/** One side of a fight: whose party, how it came out for them, and the party. */
export interface Side {
  readonly name: string;
  readonly result: "win" | "loss" | "draw";
  readonly panels: readonly Panel[];
}

/** One side of a trade: whose, the critters it gives, and its bag things in words (`also`). */
export interface TradeSide {
  readonly name: string;
  readonly panels: readonly Panel[];
  readonly also: string;
}

/** Each habitat's ground, what stands on its far line, the marks on it, and the shadow a critter casts there. */
interface Ground {
  readonly ground: string;
  readonly far: string;
  readonly mark: string;
  readonly light: string;
  readonly shadow: string;
}
const WOODS: Ground = { ground: GREEN[1], far: GREEN[0], mark: GREEN[0], light: GREEN[2], shadow: GREEN[0] };
const GROUNDS: Readonly<Record<string, Ground>> = {
  woods: WOODS,
  fields: { ground: EARTH[2], far: GREEN[1], mark: GOLD[0], light: PAPER[0], shadow: EARTH[1] },
  town: { ground: STONE[1], far: BARK[1], mark: STONE[0], light: STONE[2], shadow: STONE[0] },
  pond: { ground: WATER[1], far: GREEN[1], mark: WATER[2], light: WATER[3], shadow: WATER[0] },
  shore: { ground: PAPER[0], far: WATER[1], mark: EARTH[2], light: PAPER[1], shadow: EARTH[2] },
  marsh: { ground: GREEN[0], far: GREEN[1], mark: WATER[1], light: GREEN[2], shadow: WATER[0] },
  hills: { ground: GREEN[3], far: GREEN[2], mark: STONE[2], light: LEAF, shadow: GREEN[2] },
};
const groundOf = (habitat: string): Ground => GROUNDS[habitat] ?? WOODS;
const DUSK = [SKY[1], SKY[2], SKY[3], SKY[4]] as const;
/** A whole number below `n`, the same every time for the same numbers. */
const below = (n: number, x: number, y: number, seed = 0): number => Math.floor(hash(x, y, seed) * n);
const MOON = "#d3e6ff";

const whole = (c: Drawn) => critterPortrait(c.species, c.form, { moonlit: c.moonlit });
/** A critter seen and not caught: its dark outline. */
const shapeOf = (c: Drawn) => critterPortrait(c.species, c.form, { dark: true });

/** A dusk sky, and the habitat's ground from `horizon` down, with its marks placed by `seed`. */
function scene(g: Ctx, x: number, y: number, w: number, h: number, habitat: string, horizon: number, seed: number) {
  const look = groundOf(habitat);
  const band = Math.ceil((horizon - y) / DUSK.length);
  DUSK.forEach((tone, i) => R(g, x, y + i * band, w, Math.min(band, horizon - y - i * band), tone));
  // The far line: trees, roofs, a far bank or the sea, a few pixels high.
  for (let px = x; px < x + w; px++) {
    const bump =
      habitat === "shore" ? 2 : 2 + Math.floor(3 * Math.abs(Math.sin((px + seed) * 0.37)) + below(2, px, seed));
    R(g, px, horizon - bump, 1, bump, look.far);
  }
  R(g, x, horizon, w, y + h - horizon, look.ground);
  R(g, x, horizon, w, 1, look.light);
  for (let k = 0; k < Math.floor((w * (y + h - horizon)) / 90); k++) {
    const mx = x + below(Math.max(1, w - 3), k, seed, 1);
    const my = horizon + 3 + below(Math.max(1, y + h - horizon - 5), k, seed, 2);
    R(g, mx, my, 2 + below(2, k, seed, 3), 1, look.mark);
    if (below(3, k, seed, 4) === 0) R(g, mx + 1, my - 1, 1, 1, look.light);
  }
}

/** A few points of moonlight in the sky above a moonlit critter. */
function twinkles(g: Ctx, x: number, y: number, w: number, h: number, seed: number, many = 7) {
  for (let k = 0; k < many; k++) {
    const tx = x + 3 + below(Math.max(1, w - 6), k, seed, 7);
    const ty = y + 3 + below(Math.max(1, h - 6), k, seed, 8);
    R(g, tx, ty, 1, 1, CREAM);
    if (k % 2 === 0) {
      R(g, tx - 1, ty, 1, 1, MOON);
      R(g, tx + 1, ty, 1, 1, MOON);
      R(g, tx, ty - 1, 1, 1, MOON);
      R(g, tx, ty + 1, 1, 1, MOON);
    }
  }
}

/** A picture `k` times its size, its feet on `foot` and its middle at `mid`, with its shadow on the ground. */
function stand(g: Ctx, pic: HTMLCanvasElement, mid: number, foot: number, k: number, shadow: string) {
  ell(g, Math.round(mid), foot - 1, Math.round((pic.width * k) / 2.6), Math.max(1, k), shadow);
  g.drawImage(pic, Math.round(mid - (pic.width * k) / 2), foot - pic.height * k, pic.width * k, pic.height * k);
}

/** The largest whole scale at which a picture fits `w` by `h`, at most `most`. */
const fit = (pic: HTMLCanvasElement, w: number, h: number, most: number) =>
  Math.max(1, Math.min(most, Math.floor(w / pic.width), Math.floor(h / pic.height)));

function seedOf(c: Drawn): number {
  let h = c.form;
  for (let i = 0; i < c.species.length; i++) h = (h * 31 + c.species.charCodeAt(i)) % 997;
  return h;
}

function one(p: Extract<Picture, { kind: "one" }>): HTMLCanvasElement {
  const W = 320;
  const H = 180;
  const { c, g } = makeCanvas(W, H);
  R(g, 0, 0, W, H, p.colour);
  R(g, 3, 3, W - 6, H - 6, INK);
  const inner = { x: 4, y: 4, w: W - 8, h: H - 48 };
  const horizon = inner.y + Math.round(inner.h * 0.5);
  scene(g, inner.x, inner.y, inner.w, inner.h, p.critter.habitat, horizon, seedOf(p.critter));
  if (p.critter.moonlit) twinkles(g, inner.x, inner.y, inner.w, horizon - inner.y - 6, seedOf(p.critter), 16);
  const pic = whole(p.critter);
  const k = fit(pic, inner.w - 40, inner.h - 14, 6);
  stand(g, pic, W / 2, inner.y + inner.h - 8, k, groundOf(p.critter.habitat).shadow);
  write(g, p.title, 12, H - 43, { px: 2, colour: CREAM, shadow: false });
  write(g, p.line, 12, H - 19, { colour: p.critter.moonlit ? MOON : GOLD[1], shadow: false });
  if (p.mark !== "") {
    const w = g.measureText(p.mark).width;
    R(g, W - 18 - w, 10, w + 10, 14, p.critter.moonlit ? MOON : CREAM);
    write(g, p.mark, W - 13, 12, { colour: INK, shadow: false, align: "right" });
  }
  return c;
}

/** The scale a row draws its critters at: larger the fewer to a line, in whole pixels. */
const rowScale = (cols: number): number => (cols <= 3 ? 4 : cols === 4 ? 3 : 2);
/** Rows are at least this wide, so one critter alone is not a stamp. */
const LEAST_W = 240;
/** Between panels, and under each for its words. */
const GAP = 4;
const WORDS = 22;

/** The size of a panel that holds each of `pics` at scale `k`, with its words, `cols` to a line. */
function panelSize(pics: readonly HTMLCanvasElement[], k: number, cols: number) {
  return {
    pw: Math.max(Math.max(...pics.map((pic) => pic.width)) * k + 12, Math.floor((LEAST_W - GAP * (cols + 1)) / cols)),
    ph: Math.max(...pics.map((pic) => pic.height)) * k + WORDS + 18,
  };
}

/** Panels from `x0`, `y0`, `cols` to a line, each a critter on its ground with its words under it; one picked framed. */
function panelsAt(
  g: Ctx,
  panels: readonly Panel[],
  pics: readonly HTMLCanvasElement[],
  at: { readonly x0: number; readonly y0: number; readonly cols: number; readonly pw: number; readonly ph: number },
  k: number,
  picked = -1,
): void {
  const { x0, y0, cols, pw, ph } = at;
  panels.forEach((panel, i) => {
    const x = x0 + (i % cols) * (pw + GAP);
    const y = y0 + Math.floor(i / cols) * (ph + GAP);
    const horizon = y + Math.round((ph - WORDS) * 0.4);
    scene(g, x, y, pw, ph - WORDS, panel.critter.habitat, horizon, seedOf(panel.critter) + i);
    if (panel.critter.moonlit) twinkles(g, x, y, pw, horizon - y - 4, seedOf(panel.critter) + i);
    const pic = pics[i];
    if (pic !== undefined) stand(g, pic, x + pw / 2, y + ph - WORDS - 5, k, groundOf(panel.critter.habitat).shadow);
    write(g, panel.title, x + pw / 2, y + ph - WORDS + 1, { colour: CREAM, shadow: false, align: "center" });
    write(g, panel.line, x + pw / 2, y + ph - WORDS + 11, {
      colour: panel.critter.moonlit ? MOON : GOLD[1],
      shadow: false,
      align: "center",
    });
    if (i === picked) frame(g, x, y, pw, ph, CREAM);
  });
}

function frame(g: Ctx, x: number, y: number, w: number, h: number, colour: string): void {
  R(g, x - 2, y - 2, w + 4, 2, colour);
  R(g, x - 2, y + h, w + 4, 2, colour);
  R(g, x - 2, y, 2, h, colour);
  R(g, x + w, y, 2, h, colour);
}

function row(p: Extract<Picture, { kind: "row" }>): HTMLCanvasElement {
  const cols = Math.max(1, Math.min(p.cols, p.panels.length));
  const pics = p.panels.map((panel) => whole(panel.critter));
  // One scale for the whole row, so a small critter looks small beside a big one, and the panels sized to it.
  const k = rowScale(cols);
  const { pw, ph } = panelSize(pics, k, cols);
  const lines = Math.ceil(p.panels.length / cols);
  const { c, g } = makeCanvas(GAP + cols * (pw + GAP), GAP + lines * (ph + GAP));
  R(g, 0, 0, c.width, c.height, INK);
  panelsAt(g, p.panels, pics, { x0: GAP, y0: GAP, cols, pw, ph }, k, p.picked);
  return c;
}

/** How a match came out for a side, as its picture and its clip (`fight.ts`) tag it. */
export const OUTCOME: Readonly<Record<Side["result"], { readonly said: string; readonly colour: string }>> = {
  win: { said: "WON", colour: GOLD[1] },
  loss: { said: "LOST", colour: SKY[4] },
  draw: { said: "DRAW", colour: STONE[3] },
};

/** A fight: each side's party in a line, its player's name and how it came out above it, the two apart by `line`. */
function versus(p: Extract<Picture, { kind: "versus" }>): HTMLCanvasElement {
  const BAND = 16;
  const cols = Math.max(...p.sides.map((side) => side.panels.length), 1);
  const pics = p.sides.map((side) => side.panels.map((panel) => whole(panel.critter)));
  const k = rowScale(cols);
  const { pw, ph } = panelSize(pics.flat(), k, cols);
  const W = GAP + cols * (pw + GAP);
  const { c, g } = makeCanvas(W, 2 * (BAND + ph + GAP) + BAND);
  R(g, 0, 0, c.width, c.height, INK);
  p.sides.forEach((side, s) => {
    const top = s === 0 ? 0 : BAND + ph + GAP + BAND;
    const outcome = OUTCOME[side.result];
    write(g, side.name, GAP + 2, top + 4, { colour: CREAM, shadow: false });
    const w = g.measureText(outcome.said).width;
    R(g, W - GAP - w - 8, top + 2, w + 8, 12, outcome.colour);
    write(g, outcome.said, W - GAP - 4, top + 4, { colour: INK, shadow: false, align: "right" });
    const shown = side.panels.length;
    // A smaller party is centred under the larger.
    const x0 = GAP + Math.floor(((cols - shown) * (pw + GAP)) / 2);
    panelsAt(g, side.panels, pics[s] ?? [], { x0, y0: top + BAND, cols: shown, pw, ph }, k);
    if (side.result === "win") frame(g, x0, top + BAND, shown * (pw + GAP) - GAP, ph, outcome.colour);
  });
  write(g, p.line, W / 2, BAND + ph + GAP + 4, { colour: GOLD[1], shadow: false, align: "center" });
  return c;
}

function dex(p: Extract<Picture, { kind: "dex" }>): HTMLCanvasElement {
  const COLS = 6;
  const SPACE = 3;
  const TOP = 18;
  const K = 2;
  const pics = p.tiles.map((t) => whole(t.critter));
  const tw = Math.max(...pics.map((pic) => pic.width)) * K + 8;
  const th = Math.max(...pics.map((pic) => pic.height)) * K + 12;
  const lines = Math.ceil(p.tiles.length / COLS);
  const W = SPACE + COLS * (tw + SPACE);
  const { c, g } = makeCanvas(W, TOP + SPACE + lines * (th + SPACE));
  R(g, 0, 0, c.width, c.height, INK);
  write(g, p.title, W / 2, 4, { colour: CREAM, shadow: false, align: "center" });
  p.tiles.forEach((tile, i) => {
    const x = SPACE + (i % COLS) * (tw + SPACE);
    const y = TOP + SPACE + Math.floor(i / COLS) * (th + SPACE);
    if (tile.is === "unseen") {
      R(g, x, y, tw, th, SKY[0]);
      return;
    }
    const horizon = y + Math.round(th * 0.4);
    scene(g, x, y, tw, th, tile.critter.habitat, horizon, seedOf(tile.critter) + i);
    // One seen and not caught is its dark outline on the same ground.
    const pic = tile.is === "caught" ? pics[i] : shapeOf(tile.critter);
    if (pic !== undefined) stand(g, pic, x + tw / 2, y + th - 4, K, groundOf(tile.critter.habitat).shadow);
  });
  return c;
}

/** A trade's sides, one under the other: whose, its critters in a row, and its bag things in words under them. */
function sides(p: Extract<Picture, { kind: "sides" }>): HTMLCanvasElement {
  const BAND = 16;
  const LINE = 14;
  const rows = p.sides.map((side) =>
    side.panels.length === 0 ? null : row({ kind: "row", panels: side.panels, cols: 6, picked: -1 }),
  );
  const heights = p.sides.map((side, i) => BAND + (rows[i]?.height ?? 0) + (side.also !== "" || !rows[i] ? LINE : 0));
  const W = Math.max(LEAST_W, ...rows.map((r) => r?.width ?? 0));
  const { c, g } = makeCanvas(W, heights.reduce((sum, h) => sum + h, 0) + 4);
  R(g, 0, 0, c.width, c.height, INK);
  let y = 0;
  p.sides.forEach((side, i) => {
    write(g, side.name, 6, y + 4, { colour: CREAM, shadow: false });
    const drawnRow = rows[i];
    if (drawnRow) g.drawImage(drawnRow, Math.floor((W - drawnRow.width) / 2), y + BAND);
    const words = side.also !== "" ? side.also : drawnRow ? "" : "nothing";
    if (words !== "") write(g, words, 6, y + BAND + (drawnRow?.height ?? 0) + 1, { colour: GOLD[1], shadow: false });
    y += heights[i] ?? 0;
  });
  return c;
}

/** A picture as Leaf asks for it, at its own size: the caller scales it up by whole pixels. */
export function drawCritters(p: Picture): HTMLCanvasElement {
  if (p.kind === "one") return one(p);
  if (p.kind === "row") return row(p);
  if (p.kind === "versus") return versus(p);
  if (p.kind === "sides") return sides(p);
  return dex(p);
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const IS = ["caught", "seen", "unseen"] as const;
const isText = (v: unknown): v is string => typeof v === "string" && v.length <= 80;
function drawnOf(v: unknown): Drawn | null {
  if (!isRecord(v) || !isText(v.species) || typeof v.moonlit !== "boolean" || !isText(v.habitat)) return null;
  const form = v.form;
  if (typeof form !== "number" || !Number.isInteger(form) || form < 1 || form > 9) return null;
  return { species: v.species, form, moonlit: v.moonlit, habitat: v.habitat };
}
const all = <T>(v: unknown, read: (x: unknown) => T | null, most: number): T[] | null => {
  if (!Array.isArray(v) || v.length < 1 || v.length > most) return null;
  const out = v.map(read).filter((x): x is T => x !== null);
  return out.length === v.length ? out : null;
};

function panelOf(x: unknown): Panel | null {
  const critter = isRecord(x) ? drawnOf(x.critter) : null;
  return critter && isRecord(x) && isText(x.title) && isText(x.line) ? { critter, title: x.title, line: x.line } : null;
}
const RESULTS = ["win", "loss", "draw"] as const;
function sideOf(v: unknown): Side | null {
  const result = isRecord(v) ? RESULTS.find((r) => r === v.result) : undefined;
  const panels = isRecord(v) ? all(v.panels, panelOf, 12) : null;
  return isRecord(v) && isText(v.name) && result && panels ? { name: v.name, result, panels } : null;
}
function tradeSideOf(v: unknown): TradeSide | null {
  if (!isRecord(v) || !isText(v.name) || !isText(v.also) || !Array.isArray(v.panels)) return null;
  const panels = v.panels.map(panelOf);
  const read = panels.filter((x): x is Panel => x !== null);
  return read.length === panels.length && read.length <= 24 ? { name: v.name, panels: read, also: v.also } : null;
}

/** A picture as Leaf writes it (`apps/api/src/discord/critter-cards.ts`), or null. */
export function readPicture(v: unknown): Picture | null {
  if (!isRecord(v)) return null;
  if (v.kind === "one") {
    const critter = drawnOf(v.critter);
    const { colour, title, line, mark } = v;
    if (critter === null || !isText(colour) || !/^#[0-9a-f]{6}$/i.test(colour)) return null;
    if (!isText(title) || !isText(line) || !isText(mark)) return null;
    return { kind: "one", critter, colour, title, line, mark };
  }
  if (v.kind === "row") {
    const panels = all(v.panels, panelOf, 12);
    const { cols, picked } = v;
    if (panels === null || typeof cols !== "number" || typeof picked !== "number") return null;
    return { kind: "row", panels, cols: Math.round(cols), picked: Math.round(picked) };
  }
  if (v.kind === "versus") {
    const fought = Array.isArray(v.sides) ? v.sides.map(sideOf) : [];
    const [ours, theirs] = fought;
    if (fought.length !== 2 || !ours || !theirs || !isText(v.line)) return null;
    return { kind: "versus", sides: [ours, theirs], line: v.line };
  }
  if (v.kind === "sides") {
    const read = Array.isArray(v.sides) ? v.sides.map(tradeSideOf) : [];
    const both = read.filter((x): x is TradeSide => x !== null);
    return both.length === 0 || both.length !== read.length || both.length > 2 ? null : { kind: "sides", sides: both };
  }
  if (v.kind === "dex") {
    const tiles = all(
      v.tiles,
      (x) => {
        const critter = isRecord(x) ? drawnOf(x.critter) : null;
        const is = isRecord(x) ? IS.find((said) => said === x.is) : undefined;
        return critter && is ? { critter, is } : null;
      },
      60,
    );
    return tiles === null || !isText(v.title) ? null : { kind: "dex", title: v.title, tiles };
  }
  return null;
}
