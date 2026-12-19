import { DAILY_CHEST, type Thing } from "@sequoia-leaf/core";
import { critterFrames, drawCritter } from "@sequoia-leaf/figures/critterpics.ts";
import { beatAt, hoverOf } from "@sequoia-leaf/figures/sprites.ts";
import { BARK, CREAM, GOLD, GREEN, INK, SKY, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import { clamp, type Ctx, hash, lerp, type Rect, rng } from "@sequoia-leaf/kit/util.ts";
import { LOST_CRAB } from "@sequoia-leaf/town/catalogue.ts";
import { BOARD, boardAt, seedOf, SET_OUT } from "@sequoia-leaf/town/clock.ts";
import { waiting } from "@sequoia-leaf/town/mail.ts";
import { type FlatKind, isFlat, type StandingKind } from "@sequoia-leaf/town/map/kinds.ts";
import {
  BOUNDS,
  CRAB_HOMES,
  GLINTS,
  KEEPERS,
  LIGHTS,
  type Piece,
  piece,
  PIECES,
  pondD,
  SHADOWS,
  woodsD,
} from "@sequoia-leaf/town/map/map.ts";
import type { PlaceId } from "@sequoia-leaf/town/map/rows.ts";

import { crittersKept } from "./critters/play.ts";
import { formNo } from "./critters/told.ts";
import { appendLanternLights, bakeStringsCanvas, drawStringBulbs, initCrabsAndGlints } from "./draw-helpers.ts";
import { bit, flutter } from "./fx.ts";
import { G, SEED, today } from "./game.ts";
import { gpuCanvas } from "./gpu.ts";
import { GROUND, trunkPicture } from "./ground.ts";
import { townLogMarks, townLogSprite } from "./hollowlog.ts";
import { mine } from "./leaf.ts";
import { unreadNow } from "./players.ts";
import { flame, type Light, type Prop, type Standing } from "./props.ts";
import type { Sprite, Sprites } from "./sprites.ts";
import { tallyNew } from "./tally.ts";
import { tallyBoard } from "./tallyart.ts";
import {
  add,
  banner,
  BANNERS,
  belt,
  BOLT,
  BULBS,
  chest,
  type Crab,
  crabs,
  door,
  doorLights,
  DRIFT,
  fire,
  fireLight,
  flare,
  flown,
  glints,
  lamps,
  lanterns,
  light,
  lights,
  nudge,
  placeCrabs,
  ringBell,
  RISE,
  SLOTS,
  smoke,
  strings,
  table,
  tapChest,
  tapFlower,
  tapLeafy,
  tapMushroom,
  tapPole,
  tapPost,
  tapSeat,
  tapStone,
  tapTable,
  tapTree,
  tapTrunk,
  tipOf,
  tree,
} from "./town.ts";

let S: Sprites | null = null;

interface Part {
  thing: Thing;
  sprite: (s: Sprites, p: Piece) => Sprite | null;
  z?: number;
  hit?: Rect;
  hops?: true;
  place?: PlaceId;
  tip?: readonly [string, string];
  tap?: (q: Prop, x: number, y: number, own: boolean, p: Piece) => void;
  extra?: (g: Ctx, sx: number, sy: number) => void;
}

const PETALS = [SKY[4], CREAM, GOLD[1]] as const;
/** The Hollow's lantern, lit up a moment when the log is knocked on. */
const hollow: { lamp: Light | null } = { lamp: null };
const LOG = townLogMarks();

/** A critter as the town shows one: which species, and which of its forms. */
interface Idler {
  readonly species: string;
  readonly form: number;
  readonly moonlit: boolean;
}
/** Who idles at the Hollow for somebody the town knows no critters of: two of the three anybody may start with. */
const WILD: readonly [Idler, Idler] = [
  { species: "tump", form: 1, moonlit: false },
  { species: "smudge", form: 1, moonlit: false },
];
const told: { of: unknown; ground: Idler; back: Idler } = { of: null, ground: WILD[0], back: WILD[1] };

/**
 * Who idles at the Hollow: before the log, the first of the member's own party once this page has opened Critters
 * (it asks Leaf nothing more for it), and one of the wild two until then; on its back, a wild one of another species.
 */
function idlers(): { readonly ground: Idler; readonly back: Idler } {
  const state = crittersKept()?.state ?? null;
  if (state === told.of) return told;
  told.of = state;
  const first = state?.hollow.find((c) => c.n === state.party[0]);
  told.ground = first
    ? { species: first.species, form: formNo(first.species, first.level), moonlit: first.moonlit }
    : WILD[0];
  told.back = WILD.find((w) => w.species !== told.ground.species) ?? WILD[1];
  return told;
}

/** A critter standing where it is, breathing by the town's clock; one that flies hovers over the spot. */
function idle(g: Ctx, who: Idler, x: number, y: number, left: boolean, phase: number): void {
  const up = hoverOf(critterFrames(who.species, who.form, who.moonlit, left), G.t, phase);
  drawCritter(g, who.species, who.form, x, y - up, { beat: beatAt(G.t, phase), left, moonlit: who.moonlit });
}

/** What is on the log that moves: a critter on its back, and the smoke of its pipe, by the clock alone as on the Critters screen. */
function drawOnLog(g: Ctx, sx: number, sy: number): void {
  idle(g, idlers().back, sx + LOG.perch.x, sy + LOG.perch.y, false, 0.7);
  for (let i = 0; i < 3; i++) {
    const k = (G.t * 0.22 + i / 3) % 1;
    const puff = 2 + Math.round(k * 2);
    g.globalAlpha = 0.5 * (1 - k);
    R(
      g,
      Math.round(sx + LOG.chimney.x - 1 + Math.sin(k * 5 + i) * 2),
      Math.round(sy + LOG.chimney.y - 4 - k * 18),
      puff,
      puff,
      CREAM,
    );
  }
  g.globalAlpha = 1;
}

/** When the Grove's tree next lets a mote of light go, by the game's clock. */
const mote = { at: 0 };
const SHADE = "rgba(20,10,28,0.3)";
const SHADE_W = [96, 104] as const;

const bang =
  (dx: number, dy: number, when: () => boolean) =>
  (g: Ctx, sx: number, sy: number): void => {
    if (!S || !when()) return;
    g.drawImage(gpuCanvas(S.bang.c), sx + dx, sy + dy + Math.round(Math.sin(G.t * 4) * 1.5));
  };

const stallOf = (p: Piece): number => KEEPERS.stalls.findIndex((k) => k.piece === p.id);

const TREASURY = tipOf("treasury");
const CAMP = tipOf("camp");
const seat = (pic: (s: Sprites) => Sprite): Part => ({ thing: "seat", sprite: pic, tap: tapSeat });

const PARTS: Readonly<Record<StandingKind, Part>> = {
  trunk: { thing: "trunk", sprite: (_s, p) => trunkPicture(p), tap: tapTrunk },
  treasury: { thing: "treasury", sprite: (s) => s.treasury, z: -10, place: "treasury", tap: nudge, tip: TREASURY },
  counter: {
    thing: "counter",
    sprite: (s) => s.counter,
    place: "treasury",
    tip: TREASURY,
    tap: (q) => {
      ringBell(q);
      nudge(q);
    },
  },
  chest: {
    thing: "chest",
    sprite: () => null,
    hit: { x: -8, y: -14, w: 16, h: 15 },
    tap: tapChest,
    hops: true,
    tip: ["Cinfy's chest", `Tap it for ${DAILY_CHEST} Coins, once a day. The day starts at 00:00 UTC.`],
    extra: (g, sx, sy) => {
      if (!S) return;
      const pic = G.t < chest.openUntil ? S.chestOpen : S.chest;
      g.drawImage(gpuCanvas(pic.c), sx - pic.ax, sy - pic.ay);
    },
  },
  barrel: { thing: "barrel", sprite: (s) => s.barrel, tap: tapStone, hops: true },
  works: {
    thing: "works",
    sprite: (s) => s.works,
    z: -2,
    place: "works",
    tip: tipOf("works"),
    tap: (q) => {
      smoke(8);
      sfx.clank();
      nudge(q);
    },
    extra: drawDoor,
  },
  belt: {
    thing: "belt",
    sprite: () => null,
    hit: { x: -2, y: -22, w: 60, h: 22 },
    tip: ["The belt", "Planks out of the Works. Tap to hurry it."],
    tap: (q) => {
      nudge(q);
      belt.boost = 2.5;
      sfx.clank();
    },
    extra: drawBelt,
  },
  pile: {
    thing: "pile",
    sprite: (s) => s.pile,
    tip: ["Crates", ""],
    tap: (q) => {
      nudge(q);
      sfx.knock();
    },
    hops: true,
    extra: (g, sx, sy) => {
      const box = S?.box;
      if (!box) return;
      const img = gpuCanvas(box.c);
      for (let i = 0; i < belt.fresh; i++) g.drawImage(img, sx + 2 + (i % 2) * 8, sy - 26 - Math.floor(i / 2) * 6);
    },
  },
  gate: { thing: "gate", sprite: (s) => s.gate, place: "camp", tap: nudge, tip: CAMP },
  signpost: {
    thing: "signpost",
    sprite: (s) => s.signpost,
    place: "camp",
    tap: nudge,
    hops: true,
    tip: CAMP,
    extra: bang(-1, -37, () => mine().fresh.length > 0 || waiting(mine().letters) > 0),
  },
  grove: {
    thing: "grove",
    sprite: (s) => s.grove,
    place: "grove",
    tip: tipOf("grove"),
    tap: (q) => {
      sfx.twinkle();
      nudge(q);
    },
    extra: (g, sx, sy) => {
      const y = sy - 31 + Math.round(Math.sin(G.t * 2.2) * 1.5);
      R(g, sx - 2, y, 5, 1, GOLD[2]);
      R(g, sx, y - 2, 1, 5, GOLD[2]);
      R(g, sx, y, 1, 1, CREAM);
    },
  },
  "grove-tree": {
    thing: "grove",
    sprite: (s) => s.groveTree,
    place: "grove",
    tip: tipOf("grove"),
    tap: (q) => {
      nudge(q);
      sfx.rustle();
      flutter(q.x, q.y - 48, 10, [GREEN[3], GREEN[2], GOLD[1]], 16, 12);
    },
    // A mote of light rises through its boughs every little while, while it is on the screen to be seen.
    extra: () => {
      if (G.t < mote.at) return;
      mote.at = G.t + 0.5 + Math.random() * 0.9;
      const foot = piece("grove-tree");
      bit({
        x: foot.x + (Math.random() - 0.5) * 44,
        y: foot.y - 8 - Math.random() * 40,
        vx: (Math.random() - 0.5) * 6,
        vy: -4 - Math.random() * 5,
        ttl: 2.5 + Math.random() * 2.5,
        col: GOLD[2],
        glow: true,
        flutter: 1.4,
      });
    },
  },
  fir: { thing: "bush", sprite: (s, p) => s.firs[p.look] ?? null, tap: tapLeafy },
  hollow: {
    thing: "trunk",
    sprite: townLogSprite,
    place: "hollow",
    tip: tipOf("hollow"),
    tap: (q) => {
      nudge(q);
      sfx.knock();
      if (hollow.lamp) hollow.lamp.boost = 1;
    },
    extra: drawOnLog,
  },
  critter: {
    thing: "mushroom",
    sprite: () => null,
    hit: { x: -9, y: -15, w: 18, h: 16 },
    hops: true,
    place: "hollow",
    tip: tipOf("hollow"),
    tap: (q) => {
      nudge(q);
      sfx.boing();
    },
    extra: (g, sx, sy) => {
      idle(g, idlers().ground, sx, sy, true, 0.3);
    },
  },
  "quest-board": {
    thing: "board",
    sprite: (s) => s.board,
    place: "quests",
    tip: tipOf("quests"),
    tap: (q) => {
      flutter(q.x + 22, q.y - 20, 5, [CREAM, GOLD[2]], 12, 20);
      sfx.paper();
      nudge(q);
    },
    extra: bang(20, -56, unreadNow),
  },
  tally: {
    thing: "board",
    sprite: () => tallyBoard(),
    place: "tally",
    tip: tipOf("tally"),
    tap: (q) => {
      sfx.knock();
      nudge(q);
    },
    extra: bang(-2, -56, tallyNew),
  },
  "banner-pole": {
    thing: "pole",
    sprite: (s) => s.pole,
    tap: tapPole,
    extra: drawBanner,
    tip: ["Banner pole", "A banner goes up when the guild captures a territory."],
  },
  stall: {
    thing: "stall",
    sprite: (s, p) => s.stalls[p.look] ?? null,
    place: "market",
    tip: tipOf("market"),
    tap: (q, _x, _y, own, p) => {
      sfx.pluck(2 + stallOf(p) * 2);
      if (own) G.stall = stallOf(p);
      nudge(q);
    },
  },
  post: {
    thing: "post",
    sprite: (s) => s.post,
    tap: (q) => {
      const l = lamps.get(q);
      if (l) tapPost(q, l);
    },
  },
  "great-stump": {
    thing: "table",
    sprite: (s) => s.greatStump,
    place: "table",
    tap: tapTable,
    extra: drawPieces,
    tip: tipOf("table"),
  },
  "short-log": seat((s) => s.shortLog),
  "lantern-tree": {
    thing: "tree",
    sprite: (s) => s.tree,
    tap: tapTree,
    extra: drawTreeLanterns,
    tip: ["Lantern tree", "One lantern for every raid today."],
  },
  fire: {
    thing: "fire",
    sprite: (s) => s.fireRing,
    place: "fire",
    tip: tipOf("fire"),
    tap: (q) => {
      flare();
      nudge(q);
    },
    hit: { x: -12, y: -21, w: 24, h: 24 },
    extra: drawFire,
  },
  log: seat((s) => s.log),
  stump: seat((s) => s.stump),
  bench: seat((s) => s.bench),
  mushroom: {
    thing: "mushroom",
    sprite: (s, p) => (p.look === 1 ? s.mushroom : s.mushlet),
    tap: tapMushroom,
    hops: true,
  },
  flower: {
    thing: "flower",
    sprite: (s, p) => s.flowers[p.look] ?? null,
    tap: (q, _x, _y, _own, p) => tapFlower(q, PETALS[p.look] ?? CREAM),
    hops: true,
  },
  bush: { thing: "bush", sprite: (s, p) => s.bushes[p.look] ?? null, tap: tapLeafy },
  fern: { thing: "fern", sprite: (s, p) => s.ferns[p.look] ?? null, tap: tapLeafy },
  rock: { thing: "rock", sprite: (s, p) => s.rocks[p.look] ?? null, tap: tapStone, hops: true },
  reeds: { thing: "reeds", sprite: (s) => s.reeds, tap: tapLeafy },
};

const FLATS: Readonly<Record<FlatKind, (g: Ctx, s: Sprites, p: Piece) => void>> = {
  lily(g, s, p) {
    const pic = p.look === 1 ? s.lilyBloom : s.lily;
    g.drawImage(pic.c, p.x - pic.ax - GROUND.x, p.y - pic.ay - GROUND.y);
  },
  shade(g, _s, p) {
    g.fillStyle = SHADE;
    g.fillRect(p.x - GROUND.x, p.y - GROUND.y, SHADE_W[p.look] ?? 0, 3);
  },
  pond: () => undefined,
  thicket: paintThicket,
};

/** Whether a picture stood with its foot at a point has all of itself over the woods. */
function overWoods(x: number, y: number, pic: Sprite): boolean {
  const half = pic.c.width / 2 - 2;
  for (let up = 0; up <= pic.c.height; up += 6)
    if (woodsD(x - half, y - up) < 3 || woodsD(x + half, y - up) < 3) return false;
  return woodsD(x, y + 2) > 3;
}

/**
 * The woods' growth, painted on the ground once: young trees, bushes and ferns wherever the woods are, row by row
 * down the picture so that the nearer overlap the further, and fainter the deeper in they stand, so the woods are a
 * dark mass with their edge picked out. Each stands only where all of it is over the woods, so nothing painted
 * here is ever in front of somebody on open ground; the trees at a glade's edge are pieces.
 */
function paintThicket(g: Ctx, s: Sprites): void {
  for (let row = 0, y = BOUNDS.y; y < BOUNDS.y + BOUNDS.h + 20; row++, y += 9) {
    for (let col = 0, x = GROUND.x + (row % 2) * 8; x < GROUND.x + GROUND.w; col++, x += 16) {
      const px = x + Math.floor(hash(col, row, 151) * 9);
      const py = y + Math.floor(hash(col, row, 152) * 6);
      const deep = woodsD(px, py);
      if (deep < 3) continue;
      // Low growth at the woods' edge, and trees behind it, the tall ones furthest in.
      const pick = hash(col, row, 153) + clamp(deep / 60, 0, 0.35);
      const pic =
        pick < 0.3
          ? s.ferns[Math.floor(hash(col, row, 156) * s.ferns.length)]
          : pick < 0.62
            ? s.bushes[Math.floor(hash(col, row, 155) * s.bushes.length)]
            : s.firs[clamp(Math.floor(hash(col, row, 154) * 2 + deep / 40), 0, s.firs.length - 1)];
      if (!pic || !overWoods(px, py, pic)) continue;
      g.globalAlpha = clamp(0.82 - deep / 70, 0.38, 0.82);
      g.drawImage(pic.c, px - pic.ax - GROUND.x, py - pic.ay - GROUND.y);
    }
  }
  g.globalAlpha = 1;
}

function propOf(s: Sprites, part: Part, p: Piece): Prop {
  const { tap, hit } = part;
  return add(part.thing, part.sprite(s, p), p.x, p.y, {
    z: p.y + (part.z ?? 0),
    place: part.place ?? null,
    tip: part.tip ?? null,
    hops: part.hops ?? false,
    extra: part.extra ?? null,
    tap: tap ? (q, x, y, own) => tap(q, x, y, own, p) : null,
    ...(hit ? { hit: { x: p.x + hit.x, y: p.y + hit.y, w: hit.w, h: hit.h } } : {}),
  });
}

export function buildTown(s: Sprites, ground: Ctx): void {
  S = s;
  const named = new Map<string, Light>();
  for (const p of PIECES) addPiece(s, p, named);
  finishTown(s, ground, named);
}

export async function buildTownSliced(s: Sprites, ground: Ctx, pause: () => Promise<void>): Promise<void> {
  S = s;
  const named = new Map<string, Light>();
  for (const p of PIECES) {
    addPiece(s, p, named, true);
    if (p.kind === "trunk") await pause(); // oxlint-disable-line no-await-in-loop -- slice boot
  }
  finishTown(s, ground, named);
}

function addPiece(s: Sprites, p: Piece, named: Map<string, Light>, warm = false): void {
  if (isFlat(p.kind)) return;
  const prop = propOf(s, PARTS[p.kind], p);
  if (warm && prop.sprite) gpuCanvas(prop.sprite.c);
  for (const l of LIGHTS.filter((q) => q.piece === p.id && q.name !== "flame")) {
    const lit = light(l.x, l.y, l.r, l.power, (seedOf(l.id) / 2 ** 32) * 6.28);
    if (l.name === "lamp") lamps.set(prop, lit);
    if (l.name) named.set(l.id, lit);
  }
}

function finishTown(s: Sprites, ground: Ctx, named: Map<string, Light>): void {
  hollow.lamp = named.get("hollow:lantern") ?? null;
  // The wild two are made ready as the town is built, so the first sight of the Hollow bakes nothing.
  for (const w of WILD) critterFrames(w.species, w.form);
  doorLights.door = named.get("works:door") ?? null;
  doorLights.table = named.get("post-stump:lamp") ?? null;
  for (const sh of SHADOWS) ell(ground, sh.x - GROUND.x, sh.y - GROUND.y, sh.rx, sh.ry, SHADE);
  for (const p of PIECES) if (isFlat(p.kind)) FLATS[p.kind](ground, s, p);
  initCrabsAndGlints(crabs, glints, LOST_CRAB, CRAB_HOMES, GLINTS, pondD, rng(20261120), placeCrabs);
}

function drawDoor(g: Ctx, sx: number, sy: number): void {
  if (door.open <= 0.02) return;
  const half = Math.round(13 * door.open);
  for (let py = 63; py < 98; py++) {
    const inset = py === 63 ? 5 : py === 64 ? 3 : py === 65 ? 2 : py < 68 ? 1 : 0;
    const x0 = Math.max(16 + inset, 29 - half);
    const x1 = Math.min(42 - inset, 29 + half);
    if (x1 <= x0) continue;
    R(g, sx + x0, sy - 98 + py, x1 - x0, 1, py > 92 ? GOLD[1] : GOLD[2]);
    const core = Math.round(half * 0.5);
    if (core > 0 && py > 66 && py < 93) R(g, sx + 29 - core, sy - 98 + py, core * 2, 1, CREAM);
  }
  if (half > 2) {
    R(g, sx + Math.max(16, 29 - half - 2), sy - 98 + 68, 2, 30, BARK[1]);
    R(g, sx + Math.min(40, 29 + half), sy - 98 + 68, 2, 30, BARK[1]);
    for (let i = 0; i < 5; i++) {
      const rise = (G.t * 0.62 + i * 0.41) % 1;
      const x = sx + 29 + Math.round((i % 2 ? 1 : -1) * (half + 3 + Math.sin(i + rise * 5) * 2));
      const y = sy - 2 - Math.floor(31 * rise);
      R(g, x, y, 1, rise > 0.35 && rise < 0.6 ? 2 : 1, rise > 0.7 ? GOLD[0] : GOLD[2]);
    }
  }
}

function drawPieces(g: Ctx, sx: number, sy: number): void {
  if (!S) return;
  const jump = (G.t - table.jumpAt) / 0.3;
  const { on, moved } = table.played ? boardAt(SEED, G.now) : { on: SET_OUT, moved: null };
  on.forEach((cell, i) => {
    const pic = S?.pieces[i % (S?.pieces.length ?? 1)];
    const to = BOARD[cell];
    if (!pic || !to) return;
    const k = moved?.piece === i ? (G.now - moved.at) / 300 : 1;
    const from = (moved && k < 1 && BOARD[moved.from]) || to;
    const x = lerp(from[0], to[0], k);
    const y = lerp(from[1], to[1], k);
    const up = Math.max(
      k < 1 ? Math.sin(k * Math.PI) * 3 : 0,
      jump < 1 ? Math.abs(Math.sin(jump * Math.PI)) * (2 + (i % 2)) : 0,
    );
    g.drawImage(gpuCanvas(pic), sx - 24 + Math.round(x) - 1, sy - 32 + Math.round(y - up) - 5);
  });
}

function drawFire(g: Ctx, sx: number, sy: number): void {
  const b = fire.boost;
  const h = 11 + b * 8 + Math.sin(G.t * 13) * 1.2;
  flame(g, sx, sy - 5, 5.4 + b, h, SKY[5], 0);
  flame(g, sx, sy - 5, 3.6 + b * 0.6, h * 0.72, GOLD[1], 1.3);
  flame(g, sx, sy - 5, 1.8, h * 0.42, CREAM, 2.1);
}

function drawBelt(g: Ctx, sx: number, sy: number): void {
  if (!S) return;
  for (const lx of [2, 28, 52]) {
    R(g, sx + lx - 1, sy - 7, 4, 7, INK);
    R(g, sx + lx, sy - 7, 2, 6, STONE[0]);
  }
  R(g, sx - 1, sy - 15, 58, 10, INK);
  R(g, sx, sy - 14, 56, 6, "#3a2c40");
  for (let i = 0; i < 10; i++) R(g, sx + ((i * 6 + Math.floor(belt.off)) % 56), sy - 13, 1, 4, "#5c4a66");
  R(g, sx, sy - 14, 2, 6, STONE[2]);
  R(g, sx + 54, sy - 14, 2, 6, STONE[2]);
  R(g, sx, sy - 8, 56, 2, STONE[1]);
  R(g, sx, sy - 8, 56, 1, STONE[3]);
  const box = S.box;
  const img = gpuCanvas(box.c);
  for (const at of belt.crates) {
    const jig = belt.boost > 0 ? Math.round(Math.sin(G.t * 30 + at) * 0.7) : 0;
    g.drawImage(img, sx + 1 + Math.round(at), sy - 21 + jig);
  }
  if (belt.fly >= 0) {
    const t = belt.fly;
    g.drawImage(img, sx + 51 + Math.round(t * 12), sy - 21 - Math.round(Math.sin(t * Math.PI) * 9 + t * 4));
  }
}

function tongues(i: number): readonly (readonly [number, number])[] {
  const cut = i > 10 ? i - 10 : 0;
  return cut
    ? [
        [0, 11 - cut],
        [11 + cut, 22],
      ]
    : [[0, 22]];
}
/** The banner's tongues by column, made once rather than each frame. */
const TONGUES = Array.from({ length: 16 }, (_, i) => tongues(i));
/** Where the gold studs round the banner's boss are. */
const STUDS = [
  [2, -2],
  [2, 7],
  [-2, 2],
  [7, 2],
] as const;

function drawBanner(g: Ctx, sx: number, sy: number): void {
  const flag = flown();
  if (!flag || flag.up <= 0.02) return;
  const hue = seedOf(flag.land) % BANNERS.length;
  const ribbons = Math.min(5, today("war").n);
  const [a, b] = BANNERS[hue] ?? ["#000", "#000"];
  const top = sy - 68 + Math.round((1 - flag.up) * 44);
  const speed = 4 + banner.flutter * 7;
  const reach = 1.3 + banner.flutter * 2;
  const wave = (i: number): number => Math.round(Math.sin(G.t * speed - i * 0.55) * (i / 15) * reach);
  for (let i = 0; i < 16; i++)
    for (const [from, to] of TONGUES[i] ?? []) R(g, sx + 2 + i, top + wave(i) + from - 1, 2, to - from + 2, INK);
  for (let i = 0; i < 16; i++) {
    const y = top + wave(i);
    const lit = Math.cos(G.t * speed - i * 0.55) < 0.2;
    for (const [from, to] of TONGUES[i] ?? []) {
      R(g, sx + 2 + i, y + from, 1, to - from, lit ? a : b);
      R(g, sx + 2 + i, y + (from === 0 ? 0 : to - 1), 1, 1, GOLD[0]);
    }
  }
  const y = top + wave(5) + 8;
  R(g, sx + 6, y, 4, 6, GOLD[1]);
  R(g, sx + 5, y + 1, 6, 4, GOLD[1]);
  R(g, sx + 7, y + 2, 2, 2, CREAM);
  for (const [dx, dy] of STUDS) R(g, sx + 5 + dx, y + dy, 2, 1, GOLD[1]);
  for (let i = 1; i < ribbons; i++) {
    const ry = top + 22 + i * 4;
    const [c] = BANNERS[(hue + i) % BANNERS.length] ?? ["#000"];
    for (let k = 0; k < 7; k++) R(g, sx + 3 + k, ry + Math.round(Math.sin(G.t * 5 - k * 0.7 + i) * (k / 6)), 1, 2, c);
  }
}

function drawTreeLanterns(g: Ctx, sx: number, sy: number): void {
  if (!S) return;
  const shake = clamp(1 - (G.t - tree.shakeAt) / 0.9, 0, 1);
  for (const l of lanterns()) {
    const pic = S.lanterns[(l.n % SLOTS.length) % S.lanterns.length];
    if (!pic) continue;
    let x = sx + l.at.x;
    let y = sy + l.at.y;
    const flying = (G.now - l.hung) / RISE;
    if (flying < 1) {
      const e = 1 - (1 - flying) ** 3;
      x = Math.round(lerp(sx - 8, x, e));
      y = Math.round(lerp(sy - 8, y, e) - Math.sin(flying * Math.PI) * 10);
    } else x += Math.round(Math.sin(G.t * 1.7 + l.at.x) * 0.6 + Math.sin(G.t * 16 + l.at.x) * shake * 2);
    g.drawImage(gpuCanvas(pic.c), x - pic.ax, y - pic.ay);
  }
}

export function drawWater(g: Ctx, cx: number, cy: number): void {
  for (const q of glints) {
    const v = Math.sin(G.t * 1.2 + q.ph);
    if (v < 0.55) continue;
    const w = v > 0.85 ? 4 : 2;
    R(g, q.x - cx + Math.round(Math.sin(G.t * 0.5 + q.ph) * 2), q.y - cy, w, 1, v > 0.85 ? WATER[3] : WATER[2]);
  }
}

function crabPic(c: Crab): HTMLCanvasElement | null {
  if (!S) return null;
  const moving = c.moving || c.clack > 0 || c.bolt > 0;
  return (moving && Math.floor(G.t * 9) % 2 === 0 ? S.crab[1] : S.crab[0])?.c ?? null;
}

const bakedStrings: { done: boolean; baked: { pic: HTMLCanvasElement; x: number; y: number } | null } = {
  done: false,
  baked: null,
};

export function drawStrings(g: Ctx, cx: number, cy: number): void {
  if (!bakedStrings.done) {
    bakedStrings.done = true;
    bakedStrings.baked = bakeStringsCanvas(strings);
  }
  const b = bakedStrings.baked;
  if (b) g.drawImage(gpuCanvas(b.pic), b.x - cx, b.y - cy);
}

export function drawGlows(g: Ctx, cx: number, cy: number, glow: HTMLCanvasElement): void {
  if (!S) return;
  drawStringBulbs(g, strings, BULBS, cx, cy, glow);
  for (const l of lanterns()) {
    const life = (G.now - l.hung) / 1000;
    const pic = S.lanterns[(l.n % SLOTS.length) % S.lanterns.length];
    if (!pic || l.n < SLOTS.length || life * 1000 >= DRIFT) continue;
    const x = Math.round(tree.x + l.at.x + (5 / 1.3) * (1 - Math.cos(life * 1.3))) - cx;
    const y = Math.round(tree.y + l.at.y + 4 - life * 11) - cy;
    g.globalAlpha = clamp(1 - (life - 6) / 3, 0, 1);
    g.drawImage(gpuCanvas(pic.c), x - pic.ax, y - pic.ay);
    g.globalAlpha *= 0.35;
    g.drawImage(glow, x - 12, y - 8, 24, 24);
    g.globalAlpha = 1;
  }
}

const scratch: Light[] = [];
const lanternLights: Light[] = [];
export function allLights(): Light[] {
  scratch.length = 0;
  for (const l of lights) scratch.push(l);
  fireLight.r = 64 + fire.boost * 16 + Math.sin(G.t * 11) * 2;
  fireLight.power = 1;
  fireLight.boost = fire.boost;
  scratch.push(fireLight);
  appendLanternLights(scratch, lanternLights, lanterns(), tree.x, tree.y, RISE);
  return scratch;
}

function paintCrab(g: Ctx, c: Crab, cx: number, cy: number): void {
  const pic = crabPic(c);
  if (!pic) return;
  const img = gpuCanvas(pic);
  const up = c.hop > 0 ? Math.abs(Math.sin((1 - c.hop / 0.3) * Math.PI)) * 4 : 0;
  const wet = !c.lost && !c.perched && pondD(c.x, c.y) < -3;
  g.globalAlpha = clamp(1 - c.bolt / BOLT, 0, 1);
  if (wet && up === 0)
    g.drawImage(img, 0, 0, pic.width, 5, Math.round(c.x) - 5 - cx, Math.round(c.y) - 7 - cy, pic.width, 5);
  else g.drawImage(img, Math.round(c.x) - 5 - cx, Math.round(c.y - up) - 7 - cy);
  g.globalAlpha = 1;
}

export function crabsStanding(): Standing[] {
  return crabs.map((c) => ({
    get z(): number {
      return c.z;
    },
    paint(g: Ctx, cx: number, cy: number): void {
      paintCrab(g, c, cx, cy);
    },
  }));
}
