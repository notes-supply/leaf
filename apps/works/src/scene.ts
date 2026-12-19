/**
 * Drawing a frame of the yard. Like the town it is drawn small, one art pixel to a pixel, with
 * dusk laid over it and the lamps and fires cutting holes in the dusk. The page shows that small
 * picture itself and its styles enlarge it by a whole number; the words are written in the guild's
 * font on a canvas of their own over it.
 *
 * The lamplight is also the yard's power: the depot's lamps and every joined pylon's light the
 * ground exactly as far as power reaches, and dim together when the yard is short of it.
 *
 * The graphics card draws it (`@sequoia-leaf/kit/painter.ts`): the art is what the painters draw on
 * canvases, copied to the card the first time each picture is drawn, and every frame is drawn whole,
 * a layer at a time, from what is in view. The ground is kept on the card, painted before it can be
 * seen (`floor.ts`), and the pieces in hand are drawn once for each place they are aimed; nothing
 * else is kept between frames.
 */

import {
  ACROSS,
  BACK,
  condition,
  deckAt,
  type Dir,
  DRAW,
  DX,
  DY,
  FIXED,
  GIVES,
  holderOf,
  hopPickup,
  hopReach,
  isFilled,
  isItem,
  type Joined,
  type Kind,
  LEAPFROG,
  LINED,
  litAt,
  litOf,
  machineRow,
  NONE,
  pickupForHop,
  type Plot,
  power as powerOf,
  REACH,
  REACHES,
  reachForHop,
  RECIPE,
  STATES,
  tilesOf,
  TROUBLE,
  type Yard,
} from "@sequoia-leaf/factory";
import { lessMotion } from "@sequoia-leaf/kit/dom.ts";
import { aheadUntil } from "@sequoia-leaf/kit/pace.ts";
import type { Layer, Painter } from "@sequoia-leaf/kit/painter.ts";
import { CORAL, CREAM, GOLD, INK, LEAF, SKY } from "@sequoia-leaf/kit/palette.ts";
import { clamp, type Pt } from "@sequoia-leaf/kit/util.ts";

import { ALONG, beltTile, gradedTop, hoodOf, marchAt, PAINTS, ride, TILE, woodOf } from "./art/belts.ts";
import { deckFloor, horizon, SPAR } from "./art/deck.ts";
import { BEYOND, glintsIn, type Ground } from "./art/ground.ts";
import { drawHops, hop, SILL } from "./art/hops.ts";
import type { Art } from "./art/index.ts";
import { type Hall, joinedHall, RAISE, RISE, SIDE } from "./art/joined.ts";
import { DEPOT as DEPOT_ART, lookOf } from "./art/machines.ts";
import { BEYOND_WALL, paintMill } from "./art/mill.ts";
import type { Sprite } from "./art/pal.ts";
import { enamelSign, signTag } from "./art/signs.ts";
import { depotOf, depotWears, notesOn } from "./art/spark.ts";
import { aimBox, boxIn, drawnFrom, heldIn, inletsOn, markCovers, pointersOn } from "./big.ts";
import { overYard, planOutlines } from "./borders.ts";
import { city, cityLights } from "./city/capital.ts";
import {
  countryShown,
  drawCountry,
  drawCountryNames,
  drawCountryTop,
  drawStreets,
  gateDrawn,
  standSignposts,
  yardOnCountry,
} from "./country-behind.ts";
import { shelf } from "./country/signs.ts";
import { drawPlan, drawPlanMarks, farStillGone, preparePlan } from "./far.ts";
import { bits, rings, smoke, smokeTap } from "./fx.ts";
import type { Box } from "./ground-source.ts";
import { heldBox, heldMarks } from "./held.ts";
import { HALF_YARD, layNeighbours } from "./kept-yards.ts";
import { straight, turnTile } from "./kinds/carrier.ts";
import { pageOf } from "./kinds/index.ts";
import type { Drawn, KindPage } from "./kinds/kind.ts";
import { farBend, flatBelt } from "./kinds/tunnel.ts";
import { DUSK, DUSK_COLOUR, duskAt, lamplight, type Light, type LightLaid, lightMask, SPARK } from "./lamplight.ts";
import { eachLamp, lampReach } from "./lamps.ts";
import { layoutRevision } from "./layout-revision.ts";
import { armsAt, asIf, isOpenAt, type Layout, layout, pylonTop, rowEnd, rowStart } from "./layout.ts";
import {
  CLEARS,
  floorMemory,
  type GroundOnCard,
  type Hands,
  handsNow,
  letFloorGo,
  madeFor,
  plainFloor,
} from "./made-ground.ts";
import { boxCorners, corners, dashes, pixelRing } from "./marks.ts";
import { neighboursIn, visitingSign, yoursIn } from "./neighbours.ts";
import { eachPerson } from "./people.ts";
import { picture, resizeSurface, stage } from "./picture.ts";
import { hoverTiles, marking, pinMark } from "./pinned.ts";
import { inDaylight } from "./plan.ts";
import { plotAsked } from "./press.ts";
import { resolution } from "./resolution.ts";
import { lap, spent } from "./spent.ts";
import {
  builds,
  draws,
  eyeX,
  eyeY,
  type Group,
  handGrade,
  type Mark,
  pickupInHand,
  reachInHand,
  S,
  standsOn,
  tileNudge,
  tilePointed,
} from "./state.ts";
import { standUnder } from "./stills/bare.ts";
import { inSight, type StillDrawn } from "./stills/drawn.ts";
import { liveNeighbours } from "./stills/live-gate.ts";
import { runInView } from "./stills/run.ts";
import { beltDir, cameFrom, dirAt, hooded } from "./tiles.ts";
import { drawShades, eachTrunk, treeShows } from "./trees.ts";
import { framing, YARD_ART_FROM, YARDS_FROM } from "./view/camera.ts";
import { Wires } from "./wires.ts";

/** What the frame needs to know about the moment: how far into the next tick it is, and how the yard is going. */
export interface Moment {
  /** Ticks since the yard's last, as a share of one. */
  lead: number;
  /** The share of its plain pace everything works at: 1, or less when the yard is short of power. */
  pace: number;
}

/** The power the depot gives at first: a depot that gives more wears its flywheel. */

/** Where the picture's corner is in the view, in the yard's pixels: the camera says (`camera.ts`). */
export const corner: Pt = { x: 0, y: 0 };
const PLAIN_PLAN = typeof location === "undefined" || new URLSearchParams(location.search).get("plan") !== "classic";
/** How many times a trouble mark is enlarged: more than once only when the view is zoomed far out. */
let markSize = 1;
/** Counts each time what is kept may have been emptied, so that it is all made again. */
let lost = 0;
/** How many times what is kept may have been emptied: the words are written again after each (`words.ts`). */
export const wipes = (): number => lost;
/** The graphics card took back what it kept (the ground, a plan's picture, the pieces in hand), or the browser emptied the words. */
export const wipe = (): void => {
  lost++;
};

/** The picture's size, and how many times a trouble mark is enlarged. */
export function sizeBuffers(w: number, h: number, marks: number, scale = 1): void {
  markSize = marks;
  resizeSurface(w, h, scale);
}

// ---------- things that stand up, far to near ----------

/** One thing to draw: where its corner is in the yard's pixels, how near it stands, how faint it is, and how many times enlarged. */
interface Draw {
  c: HTMLCanvasElement;
  x: number;
  y: number;
  z: number;
  a: number;
  k: number;
}
const listed: Draw[] = [];
const order: Draw[] = [];
let used = 0;
/** The picture's corner in the yard this frame, to the pixel and as the camera has it. */
let camX = 0;
let camY = 0;
/** The picture's corner in the yard this frame, in the yard's pixels: where a draw into its frame (`Painter.custom`) begins. */
export const pictureCorner = (): Pt => ({ x: camX, y: camY });

/** Lists a thing to draw: `x`, `y` is its corner in the picture. */
function put(c: HTMLCanvasElement, x: number, y: number, z: number, a = 1, k = 1): void {
  let d = listed[used];
  if (d) {
    d.c = c;
    d.x = x + camX;
    d.y = y + camY;
    d.z = z;
    d.a = a;
    d.k = k;
  } else {
    d = { c, x: x + camX, y: y + camY, z, a, k };
    listed.push(d);
  }
  used++;
}
const stand = (s: Sprite, x: number, y: number, z: number, a = 1, k = 1): void =>
  put(s.c, x - s.ax * k, y - s.ay * k, z, a, k);
const farToNear = (p: Draw, q: Draw): number => p.z - q.z;

/**
 * Draws everything listed from `from` on and takes it off the list: far to near (things as near as
 * each other in the order they were listed), or with `sorted` false just as listed.
 */
function drawListed(g: Painter, from: number, sorted = true): void {
  order.length = 0;
  for (let n = from; n < used; n++) {
    const d = listed[n];
    if (d) order.push(d);
  }
  if (sorted) order.sort(farToNear);
  for (const d of order) {
    if (d.k === 1) g.pic(d.c, d.x - camX, d.y - camY, d.a);
    else g.stretch(d.c, d.x - camX, d.y - camY, d.c.width * d.k, d.c.height * d.k, d.a);
  }
  used = from;
}

const lights: Light[] = [];
let lit = 0;
/** Lists a light: its place in the picture, how far it reaches, how strong; it flickers at the moment drawn (`S.t`, a still's its own). */
function light(x: number, y: number, r: number, power: number, reach = false): void {
  let l = lights[lit];
  if (l) {
    l.x = x;
    l.y = y;
    l.r = r;
    l.power = power;
    l.reach = reach;
    l.at = S.t;
  } else {
    l = { x, y, r, power, reach, at: S.t };
    lights.push(l);
  }
  lit++;
}

const WORKING = STATES.indexOf("working");
const UNPOWERED = STATES.indexOf("unpowered");

/**
 * What the screen remembers of the piece on each tile between frames, by tile: the kind it is kept
 * for (another kind there is a new piece, remembered afresh), a mill's face, when its condition was
 * last read and what it was (`condition`), since when it has been in trouble, what it last held ready
 * to hand on and whether it was ready, whether a bench's hammer was down, and when it last puffed.
 */
interface Memory {
  for: Uint8Array;
  face: Uint8Array;
  /**
   * Moments of the screen's clock (`S.t`, seconds since the page opened), here and in `since` and
   * `puffAt`: kept within a hundredth of a second for the page's first 36 hours.
   */
  readAt: Float32Array;
  cond: Int16Array;
  since: Float32Array;
  held: Uint8Array;
  ready: Uint8Array;
  struck: Uint8Array;
  puffAt: Float32Array;
}
const memory = (n: number): Memory => ({
  for: new Uint8Array(n).fill(NONE),
  face: new Uint8Array(n),
  readAt: new Float32Array(n),
  cond: new Int16Array(n),
  since: new Float32Array(n),
  held: new Uint8Array(n),
  ready: new Uint8Array(n),
  struck: new Uint8Array(n),
  puffAt: new Float32Array(n),
});
let mem = memory(0);
/** The yard last drawn. */
let drawn: Yard | null = null;
/** The ground the yard was last drawn on (`Art.ground` or `Art.sited`): the other's floor is let go. When the page first went to draw it, and whether it has. */
const drawnOn: { ground: Ground | null; asked: number; once: boolean } = { ground: null, asked: -1, once: false };
export const groundMemory = () => floorMemory(drawnOn.ground);
/** How long the page's first picture waits for its floor at most: the town gives a game 4.5 s to say it is ready (`READY_WAIT`). */
const FIRST_WAIT_MS = 3000;

/**
 * Leaf's yard, taken each time Leaf answers, is a new yard. What the screen knew of a piece (how
 * long it has been in trouble, a mill's face) stays with the piece of the same kind on its tile.
 * Another yard altogether (a visit, a yard staged, another of yours built on) keeps nothing.
 */
function carry(to: Yard): void {
  const from = drawn;
  drawn = to;
  if (mem.for.length !== to.kind.length) mem = memory(to.kind.length);
  else if (!from || from.land !== to.land || Math.abs(to.tick - from.tick) > 600) mem.for.fill(NONE);
}

/** Makes the tile's memory afresh for a piece it was not kept for: what its kind remembers at first (a new mill's face, `kinds/mill.ts`). */
function memOf(y: Yard, i: number): void {
  const k = y.kind[i] ?? NONE;
  if (mem.for[i] === k) return;
  mem.for[i] = k;
  mem.readAt[i] = -9;
  mem.cond[i] = -1;
  mem.since[i] = -1;
  mem.held[i] = NONE;
  mem.ready[i] = 0;
  mem.struck[i] = 0;
  mem.puffAt[i] = 0;
  mem.face[i] = pageOf(k)?.fresh?.(y, i) ?? 0;
}

/** How the piece on a tile stands (`condition`), read at most twice a second. */
function reading(y: Yard, i: number): number {
  memOf(y, i);
  const at = mem.readAt[i] ?? -9;
  if (S.t - at > 0.5 || S.t < at) {
    mem.readAt[i] = S.t;
    const c = condition(y, i);
    mem.cond[i] = c;
    if (c < TROUBLE) mem.since[i] = -1;
    else if ((mem.since[i] ?? -1) < 0) mem.since[i] = S.t;
  }
  return mem.cond[i] ?? -1;
}

/** Whether trouble has lasted long enough on a tile to say so. */
const troubled = (i: number): boolean =>
  (mem.cond[i] ?? -1) >= TROUBLE && (mem.since[i] ?? -1) >= 0 && S.t - (mem.since[i] ?? 0) > 1.5;

/** What drawing a piece is given (`kinds/kind.ts`): one, filled afresh for each piece. */
const onTile: Drawn = {
  i: 0,
  d: 0,
  grade: 0,
  look: 0,
  span: 0,
  open: true,
  x: 0,
  top: 0,
  w: TILE,
  h: TILE,
  foot: 0,
  cx: 0,
  z: 0,
  a: 1,
  real: true,
  ghost: 0,
  still: false,
  half: false,
  own: true,
  powered: true,
  working: false,
  r: -1,
  out: NONE,
  also: NONE,
  making: NONE,
  design: null,
  work: 0,
  t: 0,
  lead: 0,
  pace: 1,
  seenX: 0,
  seenY: 0,
  mem,
  stand: (s, x, y, z, a = 1) => stand(s, x, y, z, a),
  put: (c, x, y, z, a = 1) => put(c, x, y, z, a),
};

/**
 * Puts one piece into the frame: the kind `k` facing `d` on tile `i`, at a `grade` (0 for a kind with
 * none), with a tunnel's `span` and a crate `open` or shut. `x`, `top` is its tile's top-left corner
 * in the picture. Its kind draws it (`KindPage.draw`); what lies flat with the floor draws nothing
 * here. A grade above the first wears the grade's mark in the tile's top-left corner. `ghost` draws it
 * as something not yet built: faint, at rest, and with nothing remembered or read of what it holds; a
 * real one (`ghost` 0) is what stands on the tile.
 */
function piece(
  art: Art,
  y: Yard,
  i: number,
  k: number,
  d: Dir,
  grade: number,
  span: number,
  open: boolean,
  x: number,
  top: number,
  now: Moment,
  ghost: number,
): void {
  const real = ghost === 0;
  const page = pageOf(k);
  // A piece of more than one tile standing is drawn once, from its own tile, over every tile it covers.
  if (!page?.draw || (real && !drawnFrom(y, i))) return;
  const group = real ? y.joined.get(i) : undefined;
  const c = real ? reading(y, group ? group.i : i) : -1;
  onTile.i = i;
  onTile.d = d;
  onTile.grade = grade;
  onTile.look = lookOf(grade);
  onTile.span = span;
  onTile.open = open;
  boxIn(onTile, k, d, x, top);
  if (group) onTile.foot -= RAISE;
  onTile.z = group ? top + (group.h - Math.floor((i - group.i) / y.land.w)) * TILE + camY + 0.1 : onTile.foot + camY;
  onTile.a = ghost > 0 ? ghost : 1;
  onTile.real = real;
  onTile.ghost = ghost;
  // A neighbour's yard that stands lets nothing go; one that runs puffs at its own place, as yours does.
  onTile.still = stillNow.of?.d.runs === false;
  onTile.half = S.view.z <= HALF_YARD && !y.inside;
  onTile.own = stillNow.of === null;
  onTile.powered = !real || (group ? litOf(y)[i] === 1 : litAt(y, i));
  onTile.working = c >= 0 && c % TROUBLE === WORKING && onTile.powered;
  heldIn(onTile, y, real ? machineRow(y, i) : -1);
  onTile.t = S.t;
  if (group) apart(onTile);
  onTile.pace = now.pace;
  onTile.lead = now.lead;
  onTile.seenX = camX;
  onTile.seenY = camY;
  onTile.mem = mem;
  const head = page.draw(art, y, onTile);
  if (head === null || group) return;
  wear(art, page, k, c, head, false);
}

const halled = new Set<Joined>();

function apart(at: Drawn): void {
  const lag = (at.i * 0.618_034) % 1;
  at.t += lag;
  const work = RECIPE[at.making]?.work;
  if (work) at.work = (at.work + lag * work) % work;
}

interface Built {
  readonly open: Uint8Array;
  grade: number;
  lit: Hall | null;
  dark: Hall | null;
}
const built = new WeakMap<Joined, Built>();

function hallFor(page: KindPage, y: Yard, g: Joined, lit: boolean): Hall {
  let b = built.get(g);
  if (!b) built.set(g, (b = { open: new Uint8Array(g.w), grade: -1, lit: null, dark: null }));
  const W = y.land.w;
  const grade = Math.min(3, y.grade[g.i] ?? 0);
  let same = grade === b.grade;
  for (let x = 0; x < g.w; x++) {
    const n = g.i - W + x;
    const open = n >= 0 && (y.kind[n] ?? NONE) !== NONE ? 1 : 0;
    if (b.open[x] !== open) same = false;
    b.open[x] = open;
  }
  if (!same) {
    b.grade = grade;
    b.lit = b.dark = null;
  }
  const o = { w: g.w, h: g.h, seed: g.i, grade, open: b.open };
  return lit ? (b.lit ??= joinedHall(page, { ...o, lit })) : (b.dark ??= joinedHall(page, { ...o, lit }));
}

function hall(art: Art, y: Yard, g: Joined, k: number, x: number, top: number): void {
  const page = pageOf(k);
  if (!page) return;
  const c = reading(y, g.i);
  const lit = c >= 0 && c % TROUBLE === WORKING && litAt(y, g.i);
  const z = top + g.h * TILE + camY;
  const { back, front } = hallFor(page, y, g, lit);
  put(back, x - SIDE, top - RISE, z);
  put(front, x - SIDE, top - RISE, z + 0.2);
  onTile.i = g.i;
  onTile.x = x;
  onTile.top = top;
  onTile.cx = x + g.w * 8;
  onTile.z = z + 0.1;
  onTile.a = 1;
  onTile.real = true;
  onTile.ghost = 0;
  onTile.powered = litAt(y, g.i);
  wear(art, page, k, c, top - RISE + 2, true);
}

/**
 * What a piece standing up wears, once its kind has drawn it and said where its head is: its grade's
 * mark, in the same corner of every graded piece (a belt has it in its own tile); the brass pointer on
 * its way out, and whatever it holds there with nowhere to send it; and over its head, trouble that
 * has lasted.
 */
function wear(art: Art, page: KindPage, k: number, c: number, head: number, joined: boolean): void {
  const { i, x, top, cx, z, a, real } = onTile;
  const pip = joined || LINED[k] === 1 ? undefined : art.m.pips[onTile.grade - 2];
  if (pip) put(pip, x, top, z + 0.55, a);
  const picked = onTile.ghost > 0 || (stillNow.of === null && S.picked === i);
  if (!joined && page.pointer) pointersOn(art, onTile, k, page.pointer === "holding", picked);
  if (!real) return;
  // Trouble that has lasted says so over the machine's head: but over one that shows where power does not reach in its own way.
  if (troubled(i) && !(page.sleeps && !onTile.powered)) {
    const badge = c % TROUBLE === UNPOWERED ? art.bolt : art.bang;
    stand(badge, cx, head - 2 - Math.round(Math.abs(Math.sin(S.t * 4 + i)) * 2), z + 0.6, 1, markSize);
  }
}

/** Green to the pickup, gold to the drop. Keep the centre of each end
 * clear so the member can see the item or port under the corners. */
function hopMarks(g: Painter, x: number, y: number, d: number, reach: number, pickup: number): void {
  const dx = DX[d] ?? 0;
  const dy = DY[d] ?? 0;
  for (let sign = -1; sign <= 1; sign += 2) {
    const distance = TILE * (sign < 0 ? pickup : reach + 1);
    const colour = sign < 0 ? LEAF : GOLD[2];
    for (let a = 10; a <= distance - 10; a += 4) {
      const px = x + 7 + dx * sign * a;
      const py = y + 7 + dy * sign * a;
      g.rect(px - 1, py - 1, 4, 4, INK);
      g.rect(px, py, 2, 2, colour);
    }
    corners(g, x + dx * sign * distance, y + dy * sign * distance, TILE, TILE, colour, true);
  }
}

/** The lines between pylons (`wires.ts`). */
const wiring = new Wires();

// ---------- many pieces at once: the area marked, and the pieces in hand ----------

/**
 * The area marked with Select. Every piece in it is lit gold on its tile, with a gold line where
 * the marked pieces end, so they read as one shape however far out the view is; the area itself
 * is a line of dashes that march. While the pieces are in hand to be moved, the tiles they leave
 * are dimmed instead.
 */
function marked(g: Painter, w: Yard, m: Mark, cx: number, cy: number): void {
  const W = w.land.w;
  // Every tile of a piece of more than one, marked by its own; by tile too, to find the mark's edges.
  const { on, all } = markCovers(w, m.tiles);
  const leaving = S.group?.as === "move";
  g.blend(leaving ? "over" : "add");
  const glow = leaving ? "rgba(26,15,30,0.5)" : "rgba(255,176,64,1)";
  const solid = leaving ? 1 : 0.26 + 0.07 * Math.sin(S.t * 5);
  // Only where a piece still stands: one may have been taken away since.
  for (const i of all)
    if (w.kind[i] !== NONE) g.rect((i % W) * TILE - cx, Math.floor(i / W) * TILE - cy, TILE, TILE, glow, solid);
  g.blend("over");
  const edge = leaving ? GOLD[0] : GOLD[2];
  for (const i of all) {
    if (w.kind[i] === NONE) continue;
    const tx = i % W;
    const x = tx * TILE - cx;
    const y = Math.floor(i / W) * TILE - cy;
    if (on[i - W] !== 1) g.rect(x, y, TILE, 1, edge);
    if (on[i + W] !== 1) g.rect(x, y + TILE - 1, TILE, 1, edge);
    if (tx === 0 || on[i - 1] !== 1) g.rect(x, y, 1, TILE, edge);
    if (tx === W - 1 || on[i + 1] !== 1) g.rect(x + TILE - 1, y, 1, TILE, edge);
  }
  const [wide, high] = [(m.x1 - m.x0 + 1) * TILE + 3, (m.y1 - m.y0 + 1) * TILE + 3];
  dashes(g, m.x0 * TILE - cx - 2, m.y0 * TILE - cy - 2, wide, high, CREAM, Math.floor(S.t * 10));
}

/** The pieces in hand, drawn on their layer once for each place they are aimed at: `for` is the aim it was drawn for, of that yard at that count of its changes. */
const held: { for: Group["at"] | null; yard: Yard | null; rev: number; lost: number } = {
  for: null,
  yard: null,
  rev: -1,
  lost: -1,
};
/** Room in that picture round the box of tiles, for what stands taller or leans wider than its tile. */
const ROOM = { side: 8, top: 40, bottom: 8 } as const;

/**
 * Draws the pieces in hand where they are aimed, as they would stand (`asIf`, the yard with them
 * set down): belts joined to each other and to the lines already there, machines as built. Gold
 * lies over each piece that can go there and coral over each that cannot. They are drawn on a layer
 * of their own and that laid faint, so that one piece does not show through another; and afresh only
 * when the aim moves to another tile or the yard changes.
 */
function inHand(f: Frame, grp: Group): void {
  const { g, art, w, now, cx, cy } = f;
  const box = heldBox(w, grp);
  const wide = box.w * TILE + ROOM.side * 2;
  const high = box.h * TILE + ROOM.top + ROOM.bottom;
  if (held.for !== grp.at || held.yard !== w || held.rev !== layoutRevision(w) || held.lost !== lost) {
    held.for = grp.at;
    held.yard = w;
    held.rev = layoutRevision(w);
    held.lost = lost;
    f.held.begin(wide, high);
    const ox = ROOM.side - box.x * TILE;
    const oy = ROOM.top - box.y * TILE;
    const mark = used;
    const before = lit;
    const yard = asIf(w, grp);
    for (const p of grp.at) {
      for (const i of tilesOf(yard, [p])) {
        // Each piece once, from its own tile: none for a tile off the map.
        if (!drawnFrom(yard, i)) continue;
        const x = (i % yard.land.w) * TILE + ox;
        const top = Math.floor(i / yard.land.w) * TILE + oy;
        const k = yard.kind[i] ?? NONE;
        const d = p.dir;
        const a = draws(k) ? armsAt(yard, i) : 0;
        const grade = yard.grade[i] ?? 0;
        if (a !== 0) g.pic(beltTile(a, beltDir(yard, i), 0, woodOf(grade), yard.tint[i] ?? 0), x, top);
        const over = gradedTop(pageOf(k)?.top?.(art, yard, i, d, false), grade, k);
        if (over) g.pic(over, x, top);
        piece(art, yard, i, k, d, grade, yard.span[i] ?? 0, p.open ?? true, x, top, now, 1);
      }
    }
    drawListed(g, mark);
    for (const p of grp.at) inletsOn(g, art, p.kind, p.dir, p.x * TILE + ox, p.y * TILE + oy, p.ins ?? 0);
    lit = before;
    // Gold over each piece that can go and coral over each that cannot; coral corners over what it takes up.
    heldMarks(g, w, grp, ox, oy);
    f.held.end();
  }
  g.from(f.held, 0, 0, wide, high, box.x * TILE - ROOM.side - cx, box.y * TILE - ROOM.top - cy, 0.88);
  const single = grp.at.length === 1 ? grp.at[0] : null;
  if (single?.kind === LEAPFROG)
    hopMarks(
      g,
      single.x * TILE - cx,
      single.y * TILE - cy,
      single.dir,
      reachForHop(single.ins),
      pickupForHop(single.shut),
    );
  const bad = grp.why.some((r) => r !== null);
  corners(g, box.x * TILE - cx, box.y * TILE - cy, box.w * TILE, box.h * TILE, bad ? CORAL : GOLD[2], true);
}

/** The tiles in view whose piece lies flat with something over its belt (a splitter, a joiner, a sorter), found as the belts are drawn. */
const topped: number[] = [];
/** The visible belt tiles currently carrying an item, gathered in the belt pass so Pass 2 skips empty belts. */
const carried: number[] = [];
/** The parts of carried things that lie over the tile to their left or above, to be drawn again over what tops that tile. */
const lapping: { pic: HTMLCanvasElement; x: number; y: number; w: number; h: number }[] = [];

/** Whether a tool is one that the reach of power matters to. */
const wantsPower = (kind: Kind): boolean => (DRAW[kind] ?? 0) > 0 || (GIVES[kind] ?? 0) > 0 || REACHES[kind] === 1;

/**
 * What every layer of a frame reads: the yard and its layout, the picture, where the camera is (the
 * picture's corner in the yard, to the pixel), and the tiles whose pieces may show in it: those in
 * view, and one more round each side (two below) for what stands taller or leans wider than its tile.
 */
interface Frame {
  readonly art: Art;
  readonly now: Moment;
  readonly g: Painter;
  /** The layers the dusk and the pieces in hand are drawn on. */
  readonly dusk: Layer;
  readonly held: Layer;
  readonly floor: GroundOnCard;
  readonly W: number;
  readonly H: number;
  /** The picture's box of the yard: `cx`, `cy`, `W`, `H`. */
  readonly view: Box;
  readonly cx: number;
  readonly cy: number;
  readonly w: Yard;
  readonly L: Layout;
  readonly tx0: number;
  readonly ty0: number;
  readonly tx1: number;
  readonly ty1: number;
  /** How far along its march each grade's belts are (a belt, splitter, joiner or sorter of each grade marches at its own pace). */
  readonly steps: readonly number[];
}

/** The depot's foot and middle, in the picture. */
const depotAt = (f: Frame): { dx: number; dfoot: number } => ({
  dx: f.w.land.depot[0] * TILE + 8 - f.cx,
  dfoot: (f.w.land.depot[1] + 2) * TILE - f.cy,
});

/**
 * The whole yard as it is this moment, small, a layer at a time: the floor, what lies flat and rides
 * on it, everything that stands up, the lamps cut out of the dusk, and last what is being pointed at
 * or is about to be built. Each layer draws only what can show in the picture, judged by how far
 * what it draws reaches.
 */
export function drawYard(art: Art, now: Moment): boolean {
  const on = stage.on;
  // Without a picture, or with a card lost, there is nothing to wait for.
  if (!on) return true;
  const g = on.p;
  const W = picture.canvas.width / g.scale;
  const H = picture.canvas.height / g.scale;
  const cx = (camX = Math.floor(eyeX()) + corner.x);
  const cy = (camY = Math.floor(eyeY()) + corner.y);
  g.origin(resolution.offset(eyeX()), resolution.offset(eyeY()));
  const w = S.world;
  lap("view");
  const L: Layout = layout(w, lap);
  lap("layout");
  const near = S.view.z >= 1 || !!w.inside;
  // On its site, with the country drawn round it, the yard is its land alone, to its edge, as a neighbour's is; till then,
  // and for good where the country cannot be drawn, the forest's floor.
  const ground = yardOnCountry(w.land) ? art.sited : art.ground;
  lap("map programs");
  // Its lane as the layout has it: the floor is made again only where it moved (`made-ground.ts`).
  art.ground.lane = L.lane;
  art.sited.lane = L.lane;
  const hands = handsNow(L, S.clearing);
  lap("plots");
  // The page's first picture waits for its floor, made a few milliseconds a frame: made all in one, a large
  // screen's took a frame of up to a second on a CPU (the stand-in, while the card compiles the floor).
  const view = { x: cx, y: cy, w: W, h: H };
  const t = performance.now();
  if (drawnOn.asked < 0) drawnOn.asked = t;
  const deck = deckAt(w.site);
  const waits = !w.inside && !deck && near && !drawnOn.once && t - drawnOn.asked < FIRST_WAIT_MS;
  if (waits && !madeFor(ground, g).ahead(view, hands, aheadUntil(t))) {
    lap("ahead");
    return false;
  }
  // Past the ground the picture is its colour; a plan is laid on nothing, and the page shows round it.
  const clear = w.inside ? BEYOND_WALL : near ? BEYOND : null;
  if (!g.begin(clear, near ? plainFloor(g) : PLAIN_PLAN && S.view.z * TILE < YARD_ART_FROM)) return true;
  // Includes the painter's check of the card's outstanding fences.
  lap("card begin");
  drawnOn.once = true;
  on.check(clear);
  keptLooksAged(g);
  const floor = madeFor(ground, g);
  // One ground's floor kept at a time, the other's let go when the yard changes ground.
  if (drawnOn.ground !== ground) {
    if (drawnOn.ground) letFloorGo(drawnOn.ground, floor);
    drawnOn.ground = ground;
  }
  lit = 0;
  if (near) {
    if (w !== drawn) carry(w);
    const { land } = w;
    used = 0;
    const f: Frame = {
      art,
      now,
      g,
      dusk: on.dusk,
      held: on.held,
      floor,
      W,
      H,
      view,
      cx,
      cy,
      w,
      L,
      // Two tiles past the view: the furthest a piece's own tile is from the tiles it covers.
      tx0: Math.max(0, Math.floor(cx / TILE) - 2),
      ty0: Math.max(0, Math.floor(cy / TILE) - 2),
      tx1: Math.min(land.w - 1, Math.ceil((cx + W) / TILE) + 2),
      ty1: Math.min(land.h - 1, Math.ceil((cy + H) / TILE) + 2),
      steps: marchAt(w.tick + now.lead),
    };
    // The neighbours' yards in view: the one you are in alive always, the others while the frame has the time
    // (`stills/live-gate.ts`); those alive run on by the rules and are drawn by the layers yours is, their kept
    // pictures their floors alone; the rest the pictures kept of them, their light laid as one picture and their fires
    // smoking (`keptLook`). Your own other yards beside are alive always, and never run here: your state runs whole.
    const theirs = w.inside ? [] : neighboursIn(f.view);
    const yours = w.inside ? [] : yoursIn(f.view, now.lead);
    const runs = liveNeighbours(
      resolution.fine && !resolution.lowered,
      g.behind,
      resolution.resting,
      performance.now(),
    );
    const running = runInView(theirs, f.view, runs, performance.now(), () => performance.now());
    const stills = yours.length === 0 ? theirs : [...theirs, ...yours];
    const live = yours.length === 0 ? running : [...running, ...yours];
    const others = stillFrames(f, live);
    floorLayer(f, hands, others, stills, live);
    lap("floor");
    flatLayer(f);
    for (const o of others) asStill(o, flatLayer);
    lap("belts");
    standingLayer(f, others);
    lap("standing");
    lampLayer(f, others, live.length === 0 ? stills : stills.filter((d) => !live.includes(d)));
    lap("dusk");
    if (!w.inside) overYard(g, w, cx, cy, W, H, S.borders, plotAsked(w));
    marksLayer(f);
    lap("marks");
    // Last, over the yard's own picture: the trap (`country/wired.ts`).
    if (!w.inside) drawCountryTop(g, f.view);
    lap("map top");
    if (!w.inside && !deck && !g.behind) {
      preparePlan(g, w, L, aheadUntil(spent.window?.start ?? t), stills);
      lap("plan ahead");
    }
  } else {
    // Further out than a screen pixel for each of the yard's, the yard is its plan (`far.ts`), and the dusk is a
    // plain wash: its layer is let go of, unless the yards drawn back from 8 to 15 pixels per tile have light to cut out of it.
    let duskLaid = false;
    // The country under it, its frame a screen pixel to a pixel out here; over the map, past 2 screen
    // pixels a tile, the yard is only its site on the country (its fence), and its plan is not drawn.
    const at = { x: eyeX() + corner.x, y: eyeY() + corner.y };
    inFrame(() => drawCountry(g, at));
    lap("map draw");
    if (!framing.map || TILE * S.view.z >= YARDS_FROM) {
      // The neighbours' yards here too, each its plan kept (`far.ts`), from the yard's own pixels in view.
      const z = S.view.z;
      const seen = { x: at.x, y: at.y, w: W / z, h: H / z };
      const around = stillsAround(seen);
      lap("neighbours");
      // From eight pixels per tile, the yards are their ground and what stands on it, drawn back from
      // kept pictures, your own as a neighbour's (`kept-yards.ts`); further out, each its plan.
      const back =
        TILE * z >= YARD_ART_FROM && countryShown()
          ? yardsDrawnBack({ art, floor, g, dusk: on.dusk, held: on.held, w, L, seen, around })
          : null;
      lap("yard back");
      const [dx, dy] = back?.at ?? drawPlan(g, w, L, corner.x, corner.y, [W, H], around);
      inFrame(() => drawStreets(g, at));
      lap("map stands");
      // One light over the country and every yard's plan: the yard's dusk close in, the map's daylight
      // far out (`duskAt`). A yard alone, with no country, has its plan painted at dusk (`plan.ts`). On a kept
      // yard its light, made once, is cut out of it, and its fires smoke (`keptLaid`, `keptSmoke`).
      const laid = back ? keptLaid(back.f, back.stills, z, seen) : [];
      if (back) keptSmoke(back.stills, seen, S.t);
      lap(back ? "dusk" : "plan");
      if (!g.behind) {
        preparePlan(g, w, L, aheadUntil(spent.window?.start ?? t), around);
        lap("plan ahead");
      }
      const dusk = DUSK;
      // The street still shows at 8–15 pixels a tile. Keep the same pools of light on its
      // doors and lamps, scaled by the same camera as the fronts and the walker.
      if (back) cityLights(seen, seen.w, seen.h, (x, y, r, power) => light(x * z, y * z, r * z, power));
      if (inDaylight() && (laid.length > 0 || lit > 0)) {
        const s = duskAt(TILE * z);
        lamplight(g, on.dusk, W, H, lights, lit, S.t, at.x * z, laid, [
          dusk[0] * s,
          dusk[1] * s,
          dusk[2] * s,
          dusk[3] * s,
        ]);
        duskLaid = true;
      } else if (inDaylight()) g.rect(0, 0, W, H, DUSK_COLOUR, dusk[3] * duskAt(TILE * z));
      if (back)
        for (const b of bits) {
          if (b.glow) continue;
          const a = clamp((b.ttl - b.life) / (b.ttl * 0.4), 0, 1);
          g.rect(Math.round((b.x - seen.x) * z), Math.round((b.y - seen.y) * z), 1, 1, b.col, a);
        }
      // Drawn back from kept pictures, the yard has no plan to lay its plot borders over (`overPlan`): laid here.
      if (back) planOutlines(g, w, dx, dy, Math.round(TILE * z), [W, H], S.borders, plotAsked(w));
      lap("plan");
      drawPlanMarks(g, w, dx, dy);
      lap("marks");
    } else inFrame(() => drawStreets(g, at));
    // Traffic passes behind the signs. The board a finger will hit must be readable.
    inFrame(() => drawCountryTop(g, at));
    inFrame(() => drawCountryNames(g, at));
    lap("map top");
    if (!duskLaid) on.dusk.release();
  }
  if (city.walk) city.paint?.ahead(g, city.walk, aheadUntil(spent.window?.start ?? t));
  // The pieces in hand have a layer as large as they are (a whole yard's is some 10 MB): let go of
  // once nothing is in hand, and at the plan's zoom, where they are boxes.
  if ((!near || !S.group) && held.for !== null) {
    on.held.release();
    held.for = null;
  }
  g.end();
  lap("card");
  return true;
}

/** Draws with the country's frame out at the plan's steps, a screen pixel to a pixel (`framing.k`). */
function inFrame(draw: () => void): void {
  framing.k = S.view.z;
  draw();
  framing.k = 1;
}

/** The floor: the forest's everywhere, the yard's own over it where the land is the yard's, the stream's glints and the rings things land with. */
function floorLayer(
  f: Frame,
  hands: Hands,
  others: readonly Still[],
  stills: readonly StillDrawn[],
  live: readonly StillDrawn[],
): void {
  const { g, W, H, cx, cy, tx0, ty0, tx1, ty1, view } = f;
  const { land } = f.w;
  const deck = deckAt(f.w.site);
  // The first framebuffer check waits for every draw ahead of it. Bake onto the layer before
  // the country's first draw, then lay the finished floor over the country as usual.
  lap("floor");
  if (f.w.inside) {
    paintMill(g, f.w, cx, cy, S.t);
    return;
  }
  if (!deck) f.floor.prepare?.(view, hands);
  drawCountry(g, view);
  lap("map draw");
  if (deck) {
    const y = Math.floor(H * 0.54);
    g.stretch(horizon(), 0, y, W, H - y);
    g.pic(deckFloor(deck), -SPAR - cx, -SPAR - cy);
    return;
  }
  f.floor.lay(view, hands);
  // The neighbours' yards on their sites, made once into kept pictures (`kept-yards.ts`): those alive, their floors
  // alone, what stands and moves on them drawn over them live, as yours is (`stillFrames`); the rest all of them.
  const laid = live.length === 0 ? stills : stills.map((d) => (live.includes(d) ? asLive(d) : d));
  layNeighbours(
    g,
    view,
    laid,
    (d, part) => {
      if (!alive.has(d)) bakeStill(f, d, part);
    },
    letStillGo,
    1,
    f.w,
  );
  drawStreets(g, view);
  drawCountryNames(g, view);
  // Bought a moment ago: the cleared ground opens out from the signpost, over the forest's floor.
  for (const n of hands.clearing) {
    const plot = land.plots[n];
    const at = plot && S.clearing.get(plot.plot);
    if (!at) continue;
    g.disc(at.x - cx, at.y - cy, Math.max(1, (S.t - at.at) * CLEARS.speed));
    f.floor.layClearing(view, land, n, hands);
  }
  g.disc();

  // The trees' shade: on the ground, under every belt, piece and redwood; a still's too.
  drawShades(g, f.art, (tree) => treeShows(tree, f.w), cx, cy, W, H);
  for (const o of others) drawShades(g, o.f.art, (tree) => treeShows(tree, o.f.w), o.f.cx, o.f.cy, W, H);
  glintsIn(g, land, f.L.waterTiles, f.L.waterRows, tx0, ty0, tx1, ty1, cx, cy, S.t);
  for (const { f: o, d } of others)
    glintsIn(g, o.w.land, o.L.waterTiles, o.L.waterRows, o.tx0, o.ty0, o.tx1, o.ty1, o.cx, o.cy, d.t);

  for (const r of rings) {
    const k = r.life / r.ttl;
    pixelRing(g, r.x - cx, r.y - cy, 2 + r.r * k, (2 + r.r * k) * 0.55, r.col, 1, 1 - k);
  }
}

/** What lies flat: every belt in view, what rides on them, the arrowheads, joiners' tops and sorters' boards over those, and each idle splitter's vane. */
function flatLayer(f: Frame): void {
  const { art, now, g, cx, cy, w, L, tx0, ty0, tx1, ty1, steps } = f;
  const { land } = w;
  const step = steps[1] ?? 0;
  // A belt being laid bends only your own yard's lines: a still's frame reads none of it.
  const runTurns = stillNow.of === null ? S.run?.turns : undefined;
  let tops = 0;
  let carries = 0;
  for (let k = rowStart(L.beltRows, ty0), end = rowEnd(L.beltRows, ty1); k < end; k++) {
    const i = L.beltTiles[k] ?? 0;
    const tx = i % land.w;
    if (tx < tx0 || tx > tx1) continue;
    g.pic(flatBelt(w, i, L.arms[i] ?? 0, steps, step, runTurns), tx * TILE - cx, ((i - tx) / land.w) * TILE - cy);
    if (pageOf(w.kind[i] ?? NONE)?.top) topped[tops++] = i;
    if (isItem(w.item[i] ?? NONE)) carried[carries++] = i;
  }
  let laps = 0;
  for (let c = 0; c < carries; c++) {
    const i = carried[c] ?? 0;
    const tx = i % land.w;
    const ty = (i - tx) / land.w;
    const a = L.arms[i] ?? 0;
    const n = w.item[i] ?? NONE;
    if (!isItem(n)) continue;
    const x = tx * TILE - cx;
    const y = ty * TILE - cy;
    const prog8 = w.prog[i] ?? 0;
    const from = cameFrom(w, i);
    const to = farBend(w, i, runTurns, pageOf(w.kind[i] ?? NONE)?.rides?.(w, i, a, n) ?? dirAt(w, i));
    const prog = Math.min(1, prog8 / ACROSS + (prog8 < ACROSS ? now.lead * alongAt(w, i) : 0));
    if (hooded(w, i, prog)) continue;
    const pic = art.item(n);
    const left = x + Math.round(ride(from, to, prog, false)) - (pic.width >> 1);
    const top = y + Math.round(ride(from, to, prog, true)) - (pic.height >> 1) - 1;
    g.pic(pic, left, top);
    // A splitter or a joiner to the left or above is topped after this is drawn, and this lies over its top.
    const beside = left < x && tx > 0 ? w.kind[i - 1] : top < y && ty > 0 ? w.kind[i - land.w] : NONE;
    if (pageOf(beside ?? NONE)?.top !== undefined) {
      const over = (lapping[laps++] ??= { pic, x: 0, y: 0, w: 0, h: 0 });
      over.pic = pic;
      over.x = left;
      over.y = top;
      over.w = left < x ? x - left : pic.width;
      over.h = left < x ? pic.height : y - top;
    }
    // A belt whose load has nowhere to go says so, like any machine.
    if (prog8 >= ACROSS) {
      reading(w, i);
      if (troubled(i))
        stand(
          art.bang,
          x + 8,
          y - 4 - Math.round(Math.abs(Math.sin(S.t * 4 + i)) * 2),
          (ty + 1) * TILE + 0.6,
          1,
          markSize,
        );
    }
  }
  // Over what is carried: the arrowheads, the joiners' tops and the sorters' boards (a splitter's, on
  // its ways that lead somewhere).
  for (let n = 0; n < tops; n++) {
    const i = topped[n] ?? 0;
    const x = (i % land.w) * TILE - cx;
    const y = Math.floor(i / land.w) * TILE - cy;
    const page = pageOf(w.kind[i] ?? NONE);
    const lay = (pic: HTMLCanvasElement | undefined): void => {
      if (pic) g.pic(gradedTop(pic, w.grade[i] ?? 0, w.kind[i] ?? NONE) ?? pic, x, y);
    };
    if (page?.laid) page.laid(art, w, i, dirAt(w, i), L.arms[i] ?? 0, lay);
    else lay(page?.top?.(art, w, i, dirAt(w, i), false));
  }
  for (let k = 0; k < laps; k++) {
    const over = lapping[k];
    if (over) g.part(over.pic, 0, 0, over.w, over.h, over.x, over.y);
  }
  // Then each idle splitter's vane, pointing where its next thing goes.
  for (let n = 0; n < tops; n++) {
    const i = topped[n] ?? 0;
    const v = w.item[i] === NONE ? pageOf(w.kind[i] ?? NONE)?.vane?.(art, w, i, L.arms[i] ?? 0) : undefined;
    if (v) g.pic(v, (i % land.w) * TILE - cx + 5, Math.floor(i / land.w) * TILE - cy + 5);
  }
}

const homeSign = () => (S.visiting ? visitingSign(S.visiting.id) : (shelf.signs?.hung ?? null));

/** Everything that stands up, far to near; then what hops into the depot, the lines between pylons and the bits that fly. */
/**
 * Lists what stands on a yard's land, far to near among everything else: its pieces, its depot with
 * what it wears, the redwoods (`trunks`), its fences, gate and signs, and undergrowth over the land it
 * does not own (falling away where the running yard has just bought a plot). Depths are the page's:
 * a still's are its own land's moved by where it lies (`lz`, none for the running yard). A yard on its site has no
 * fence: the hedgerow its floor draws where its land meets the country's is its edge (`view/hedge.ts`).
 */
function listYard(f: Frame, trunks: () => void): void {
  const { art, now, W, H, cx, cy, w, L, tx0, ty0, tx1, ty1 } = f;
  const { land } = w;
  halled.clear();
  const lz = camY - cy;
  // An Arm beyond the usual 2-tile margin can swing a load into view.
  const pad = L.longHops ? 3 : 0;
  const end = rowEnd(L.standRows, Math.min(land.h - 1, ty1 + pad));
  for (let n = rowStart(L.standRows, Math.max(0, ty0 - pad)); n < end; n++) {
    const i = L.standTiles[n] ?? 0;
    const tx = i % land.w;
    if (tx < tx0 - pad || tx > tx1 + pad) continue;
    const k = w.kind[i] ?? NONE;
    if (pad && k !== LEAPFROG && (tx < tx0 || tx > tx1 || i < ty0 * land.w || i >= (ty1 + 1) * land.w)) continue;
    const x = tx * TILE - cx;
    const y = ((i - tx) / land.w) * TILE - cy;
    const group = w.joined.size ? w.joined.get(i) : undefined;
    if (group && !halled.has(group)) {
      halled.add(group);
      hall(art, w, group, k, x - ((i - group.i) % land.w) * TILE, y - Math.floor((i - group.i) / land.w) * TILE);
    }
    piece(art, w, i, k, dirAt(w, i), w.grade[i] ?? 0, w.span[i] ?? 0, isOpenAt(w, i, k), x, y, now, 0);
  }

  if (w.inside) return;
  // The depot, with whatever it wears.
  const { dx, dfoot } = depotAt(f);
  const dz = dfoot + cy - 1 + lz;
  const era = depotOf(art.m, w);
  const ds = era.depot;
  const dl = dx - ds.ax;
  const dt = dfoot - ds.ay;
  if (dl < W && dl + ds.c.width > 0 && dt < H && dfoot > -8) {
    stand(ds, dx, dfoot, dz);
    const [paper, done] = art.notes;
    for (let n = 0; n < notesOn(era, w); n++) {
      const o = w.board[n];
      if (o)
        put(
          isFilled(o.want, o.filled) ? done : paper,
          dl + 2 + DEPOT_ART.board.x + n * 3,
          dt + 3 + DEPOT_ART.board.y,
          dz + 0.1,
        );
    }
    // What it wears as it is now: its flywheel while it gives more than at first, its mast light on the beat.
    for (const [pic, x, z] of depotWears(era, w, S.t)) put(pic, dl + x, dt + z, dz + 0.1);
    const sign = !era.house && (w === S.home ? homeSign() : stillNow.of?.d.sign);
    if (sign) put(enamelSign(sign), dl + 14, dt + 16, dz + 0.2);
  }
  if (deckAt(w.site)) return;
  trunks();
  // A neighbour's still is drawn only on its site.
  const fences = stillNow.of === null && !yardOnCountry(S.world.land) ? L.fences.length : 0;
  for (let n = 0; n + 2 < fences; n += 3) {
    const fx = L.fences[n] ?? 0;
    const fy = L.fences[n + 1] ?? 0;
    const across = L.fences[n + 2] === 1;
    const x = fx - cx;
    const y = fy - cy;
    if (x < -20 || x > W + 4 || y < -20 || y > H + 12) continue;
    stand(across ? art.m.fenceAcross : art.m.fenceDown, x, y, fy + (across ? 0.5 : TILE - 0.5) + lz);
  }
  // The gate in its fence, where the yard is alone (on the country, the site's own gate stands at it, `country-behind.ts`).
  if (gateDrawn(L)) stand(art.m.gate, L.gate.x - cx, L.gate.y - cy + 1, L.gate.y + 1 + lz);
  // A sign is drawn at the foot of its tile, in front of any undergrowth on the same tile: your own yard's alone, as a
  // neighbour's land is not for you to buy.
  if (stillNow.of === null && !city.walk)
    for (const sign of L.signs) stand(art.sign(sign.price), sign.x - cx, sign.y - cy, sign.y + 2 + lz);

  // Undergrowth over land that is not the yard's, falling away where a plot has just been bought (the running yard's alone).
  standUnder(art, land, (n) => L.owned[n] !== true, clearingOf, { cx, cy, W, H, lz, t: S.t }, stand, L.lane.tiles);
}

function standingLayer(f: Frame, others: readonly Still[]): void {
  const { art, now, g, W, H, cx, cy, w, L } = f;
  const { land } = w;
  listYard(f, () => eachTrunk(art, cx, cy, W, H, stand));
  for (const o of others) asStill(o, (sf) => listYard(sf, () => stillTrunks(sf)));

  // The country's signposts by the sites' gates, and held sites' gates (`country-behind.ts`).
  const lz = camY - cy;
  standSignposts({ x: cx, y: cy }, S.view.z, { w: W, h: H }, (s, x, y, k, near) =>
    put(s.c, x - s.ax * k, y - s.ay * k, near + lz, 1, k),
  );

  // The gnomes, and the member in their own yard.
  eachPerson(art, cx, cy, put, light);
  lap("standing");
  drawListed(g, 0);
  lap("sprite draw");

  // What the depot takes in hops over the sill and is gone; what a cart stop takes hops into its cart, which rolls under with it.
  for (let n = 0; n < L.intoDepot.length; n++) {
    const i = L.intoDepot[n] ?? 0;
    if (w.kind[i] === NONE) continue;
    memOf(w, i);
    const item = w.item[i] ?? NONE;
    const r = holderOf(w, i);
    const out = r >= 0 ? (w.holders.out[r] ?? NONE) : NONE;
    const has = item !== NONE ? item : out;
    const ready = item !== NONE ? (w.prog[i] ?? 0) / ACROSS + now.lead * alongAt(w, i) >= 0.85 : out !== NONE;
    const had = mem.held[i] ?? NONE;
    if (isItem(had) && mem.ready[i] === 1 && (has !== had || !ready)) {
      const x = (i % land.w) * TILE + 8;
      const y = Math.floor(i / land.w) * TILE + 8;
      const stop = L.intoStop[n] ?? -1;
      // The way it sends what it had: ahead, unless its kind says (a sorter, the thing it is set to to its side).
      const way = pageOf(w.kind[i] ?? NONE)?.sends?.(w, i, had) ?? dirAt(w, i);
      hop({ pic: art.item(had), x: x + DX[way] * 8, y: y + DY[way] * 8, dx: DX[way], dy: DY[way], ...SILL, t: S.t });
      if (stop >= 0) {
        memOf(w, stop);
        mem.puffAt[stop] = S.t;
      }
    }
    mem.held[i] = has;
    mem.ready[i] = ready ? 1 : 0;
  }
  drawHops(g, S.t, cx, cy);

  lap("standing");
  wiring.draw(g, f.view, L, corner);
  for (const o of others) asStill(o, (sf) => wiresOf(sf.w).draw(g, sf.view, sf.L, corner));
  lap("wire picture");

  for (const b of bits) {
    if (b.glow) continue;
    const a = clamp((b.ttl - b.life) / (b.ttl * 0.4), 0, 1);
    g.rect(Math.round(b.x) - cx, Math.round(b.y) - cy, b.size, b.size, b.col, a);
  }
}

/** Every lamp and fire whose light reaches the picture (`lamps.ts`), wherever the pieces that hold them are. */
function lamps(f: Frame): void {
  const { w, L, cx, cy, now } = f;
  const working = (i: number): boolean => reading(w, i) % TROUBLE === WORKING;
  const kiln = (i: number): boolean => pageOf(w.kind[i] ?? NONE)?.fire?.(w, i, mem) ?? false;
  const give = (l: Light): void => light(l.x - cx, l.y - cy, l.r, l.power, l.reach);
  eachLamp(w, L, f.view, now.pace, working, kiln, give);
}

/** Dusk over everything, on a layer of its own with every lamp and fire cut out of it; their warm glow; then the bits that glow. */
function lampLayer(f: Frame, others: readonly Still[], kept: readonly StillDrawn[]): void {
  const { g, W, H, cx, cy } = f;
  lamps(f);
  if (!f.w.inside && countryShown()) cityLights(f.view, W, H, light);
  for (const o of others) asStill(o, lamps);
  const laid = keptLaid(f, kept, 1, f.view);
  keptSmoke(kept, f.view, S.t);
  lamplight(g, f.dusk, W, H, lights, lit, S.t, corner.x, laid, DUSK);
  for (const b of bits) {
    if (!b.glow) continue;
    const a = clamp((b.ttl - b.life) / (b.ttl * 0.5), 0, 1);
    g.stretch(SPARK(), Math.round(b.x) - cx - 3, Math.round(b.y) - cy - 3, 7, 7, a * 0.3);
    g.rect(Math.round(b.x) - cx, Math.round(b.y) - cy, b.size, b.size, b.col, a);
  }
}

/** What is being pointed at, and what is about to be built: where power reaches, the picked and pointed-at pieces, the area marked, a run, the piece or pieces in hand, and the place a nudge is about. */
function marksLayer(f: Frame): void {
  const { art, now, g, cx, cy, w, tx0, ty0, tx1, ty1, steps } = f;
  const { land } = w;
  const step = steps[1] ?? 0;
  const tool = S.tool;
  const { dx, dfoot } = depotAt(f);
  if (builds(tool) && wantsPower(tool)) {
    // Where power reaches, edged in gold dots, while placing something that it matters to.
    const power = litOf(w);
    const on = (tx: number, ty: number): boolean =>
      tx >= 0 && ty >= 0 && tx < land.w && ty < land.h && power[ty * land.w + tx] === 1;
    for (let ty = ty0; ty <= ty1 + 1; ty++)
      for (let tx = tx0; tx <= tx1 + 1; tx++) {
        const here = on(tx, ty);
        if (here !== on(tx, ty - 1))
          for (let k = 0; k < TILE; k += 3) g.rect(tx * TILE - cx + k, ty * TILE - cy, 1, 1, GOLD[1]);
        if (here !== on(tx - 1, ty))
          for (let k = 0; k < TILE; k += 3) g.rect(tx * TILE - cx, ty * TILE - cy + k, 1, 1, GOLD[1]);
      }
  }
  if (!w.inside) pinMark(g, w, cx, cy, dx - 24, dfoot - 48);
  for (const i of hoverTiles(w)) {
    if (!w.inside && FIXED[w.kind[i] ?? NONE] === 1) corners(g, dx - 24, dfoot - 48, 48, 48, GOLD[2], true);
    else corners(g, (i % land.w) * TILE - cx, Math.floor(i / land.w) * TILE - cy, TILE, TILE, GOLD[2], true);
  }
  if (S.picked !== null && w.kind[S.picked] === LEAPFROG && tool === null) {
    const i = S.picked;
    hopMarks(
      g,
      (i % land.w) * TILE - cx,
      Math.floor(i / land.w) * TILE - cy,
      (w.dir[i] ?? 0) & 3,
      hopReach(w, i),
      hopPickup(w, i),
    );
  }
  if (marking.mark) marked(g, w, marking.mark, cx, cy);
  else if (S.corner) corners(g, S.corner.x * TILE - cx, S.corner.y * TILE - cy, TILE, TILE, GOLD[2], true);
  if (S.run) {
    // A run of belt, shown before it is laid.
    const bad = S.run.why !== null;
    for (const leg of S.run.legs) {
      const x = leg.x * TILE - cx;
      const y = leg.y * TILE - cy;
      if (!leg.tunnel)
        g.pic(beltTile(straight(leg.dir), leg.dir, steps[leg.grade] ?? step, woodOf(leg.grade), 0), x, y, 0.8);
      else {
        // Its far mouth comes up `span + 1` tiles ahead.
        const far = (leg.span + 1) * TILE;
        const near = art.m.hood[hoodOf(leg.grade)]?.[leg.dir];
        const out = art.m.hood[hoodOf(leg.grade)]?.[BACK[leg.dir]];
        if (near) g.pic(near.c, x + 8 - near.ax, y + TILE + 1 - near.ay, 0.8);
        if (out && leg.span > 0)
          g.pic(out.c, x + DX[leg.dir] * far + 8 - out.ax, y + DY[leg.dir] * far + TILE + 1 - out.ay, 0.8);
      }
    }
    for (const turn of S.run.turns) {
      const pic = turnTile(w, turn.y * land.w + turn.x, turn.dir, steps, step);
      if (pic) g.pic(pic, turn.x * TILE - cx, turn.y * TILE - cy, 0.8);
    }
    const last = S.run.legs.at(-1) ?? S.run.turns.at(-1);
    if (last) corners(g, last.x * TILE - cx, last.y * TILE - cy, TILE, TILE, bad ? CORAL : GOLD[2], true);
  }
  if (S.from && !S.run) corners(g, S.from.x * TILE - cx, S.from.y * TILE - cy, TILE, TILE, GOLD[2], true);
  if (S.aim && tool !== null) {
    const on = standsOn(S.aim);
    const x = on.x * TILE - cx;
    const y = on.y * TILE - cy;
    const bad = S.aim.why !== null;
    if (tool === "remove") boxCorners(g, aimBox(w, "remove", 0, on.x, on.y), cx, cy, CORAL);
    else if (tool === "paint") {
      // The brush shows its colour on what it would colour, and nothing elsewhere.
      if (!bad) corners(g, x, y, TILE, TILE, PAINTS[S.tint - 1]?.lit ?? CREAM, true);
    } else if (tool === "select") {
      if (S.group) inHand(f, S.group);
    } else if (!S.run) {
      const mark = used;
      // At the grade it would stand at: the one in hand, or the higher one of a piece of its kind it would only turn.
      const grade = S.aim.grade ?? handGrade();
      const page = pageOf(tool);
      if (page?.aimArms) {
        const a = page.aimArms(S.dir, S.right);
        g.pic(beltTile(a, S.dir, steps[grade] ?? step, woodOf(grade), 0), x, y, 0.8);
        const top = gradedTop(page.top?.(art, null, -1, S.dir, S.right), grade, tool);
        if (top) g.pic(top, x, y, 0.8);
      }
      // A Factory in hand is drawn doing the design chosen for it.
      onTile.design = S.design;
      piece(art, w, on.y * land.w + on.x, tool, S.dir, grade, 1, true, x, y, now, bad ? 0.5 : 0.8);
      onTile.design = null;
      const far = S.aim.far ?? -1;
      if (far >= 0) {
        const out = page?.far?.(art, grade, S.dir);
        const fx = far % land.w;
        const fy = (far - fx) / land.w;
        if (out) put(out.c, fx * TILE - cx + 8 - out.ax, fy * TILE - cy + TILE + 1 - out.ay, 0, 0.8);
      }
      drawListed(g, mark, false);
      if (!bad) {
        const i = on.y * land.w + on.x;
        inletsOn(g, art, tool, S.dir, x, y, w.kind[i] === tool ? (w.ins[i] ?? 0) : 1);
      }
      const col = bad ? CORAL : GOLD[2];
      if (tool === LEAPFROG) hopMarks(g, x, y, S.dir, reachInHand(), pickupInHand());
      if (REACHES[tool] === 1) {
        const ring = ((REACH.pylon * w.open.reach) / 10_000) * TILE;
        pixelRing(g, x + 8, y + 8, ring, ring, col, 2);
      }
      boxCorners(g, aimBox(w, tool, S.dir, on.x, on.y), cx, cy, col);
      // And the tile aimed at, which for a tunnel whose way in is set is where it would come up, or cannot.
      corners(g, S.aim.x * TILE - cx, S.aim.y * TILE - cy, TILE, TILE, col, true);
    }
  }
  const refused = tilePointed();
  if (refused) {
    // The piece a refusal is about: a coral ring that breathes.
    const x = refused.x * TILE + 8 - cx;
    const y = refused.y * TILE + 8 - cy;
    const r = 9 + Math.sin(S.t * 5) * 1.5;
    pixelRing(g, x, y, r, r, CORAL);
    pixelRing(g, x, y, r + 1, r + 1, SKY[4], 2);
  }
  const nudged = S.trace && S.t < S.trace.until ? S.trace : tileNudge();
  if (nudged) {
    // The place a nudge is about: a gold ring that breathes.
    const x = nudged.x * TILE + 8 - cx;
    const y = nudged.y * TILE + 8 - cy;
    const r = 9 + Math.sin(S.t * 5) * 1.5;
    pixelRing(g, x, y, r, r, GOLD[2]);
    pixelRing(g, x, y, r + 1, r + 1, GOLD[0], 2);
  }
}

/** How far across its tile a thing on the piece there moves in a tick, as the frame shows it between ticks: its grade's pace. */
const alongAt = (y: Yard, i: number): number => ALONG[y.grade[i] ?? 0] ?? 0;

// ---------- neighbours' yards held still ----------

/** A neighbour's yard held still, framed as the running yard is (`stills/drawn.ts`): its frame and how it is drawn. */
interface Still {
  readonly f: Frame;
  readonly d: StillDrawn;
}
/** The still being drawn, if any: what is the running yard's alone (the pinned tile, a plot being cleared) is not looked at for it. */
const stillNow: { of: Still | null } = { of: null };
/** A plot being cleared before the member's eyes: the running yard's alone. */
const clearingOf = (p: Plot) => (stillNow.of === null ? S.clearing.get(p) : undefined);
/** What the screen remembers of each still's pieces, by its yard; and its art, the running yard's with its land's own. */
const stillMem = new WeakMap<Yard, Memory>();
const stillArt = new WeakMap<StillDrawn, Art>();
/** Each still's power lines, drawn through its own frame. */
const stillWires = new WeakMap<Yard, Wires>();
/** A still is let go (`stills/`): what its frame made on the card or asked of the painter, its lines' sheet and their listening, goes with it. */
export function letStillGo(y: Yard): void {
  letKeptLookGo(y);
  stillWires.get(y)?.drop();
  stillWires.delete(y);
  farStillGone(y);
}
const wiresOf = (y: Yard): Wires => {
  const had = stillWires.get(y);
  if (had) return had;
  const made = new Wires();
  stillWires.set(y, made);
  return made;
};
/** A still's moment: none of the next tick, at its plain pace. */
const STILL_MOMENT: Moment = { lead: 0, pace: 1 };

/** What the screen remembers of a yard's pieces (the running yard's, a still's), for a test. */
export const rememberedOf = (y: Yard): { readonly readAt: Float32Array } | undefined =>
  y === drawn ? mem : stillMem.get(y);

/** A frame for each still in or near the view, its land's corner where it lies in the page: drawn by the same layers as the running yard. */
function stillFrames(f: Frame, live: readonly StillDrawn[]): Still[] {
  const out: Still[] = [];
  for (const d of live) {
    if (d.art === null) continue;
    const { land } = d.yard;
    const [cx, cy] = [f.cx - d.at.x, f.cy - d.at.y];
    if (!inSight(cx, cy, f.W, f.H, land, lampReach(d.yard))) continue;
    const art = stillArt.get(d) ?? { ...f.art, ...d.art };
    stillArt.set(d, art);
    const view = { x: cx, y: cy, w: f.W, h: f.H };
    const [tx0, ty0] = [Math.max(0, Math.floor(cx / TILE) - 2), Math.max(0, Math.floor(cy / TILE) - 2)];
    const tx1 = Math.min(land.w - 1, Math.ceil((cx + f.W) / TILE) + 2);
    const ty1 = Math.min(land.h - 1, Math.ceil((cy + f.H) / TILE) + 2);
    // One that runs (`stills/run.ts`) is drawn at its own tick and lead, at its own pace, as your own is.
    const now = d.runs ? { lead: d.lead, pace: powerOf(d.yard).pace } : STILL_MOMENT;
    const steps = marchAt(d.yard.tick + d.lead);
    out.push({ d, f: { ...f, art, now, view, cx, cy, w: d.yard, L: layout(d.yard), tx0, ty0, tx1, ty1, steps } });
  }
  return out;
}

/**
 * Draws a still (`draw`, a layer of its frame) with its own memory, at its own moment: the moment it
 * was taken while it stands (nothing of it moves), its own clock while it runs. Nothing of the running
 * yard is looked at for it.
 */
function asStill(o: Still, draw: (f: Frame) => void): void {
  const [was, t] = [mem, S.t];
  const own = stillMem.get(o.d.yard) ?? memory(o.d.yard.kind.length);
  stillMem.set(o.d.yard, own);
  mem = own;
  S.t = o.d.t;
  stillNow.of = o;
  try {
    draw(o.f);
  } finally {
    mem = was;
    S.t = t;
    stillNow.of = null;
  }
}

/** The neighbours' yards round `seen` (the page's pixels) and your own other yards beside, as one list: the neighbours' alone while you have none there. */
function stillsAround(seen: Box): readonly StillDrawn[] {
  const [theirs, yours] = [neighboursIn(seen), yoursIn(seen, 0)];
  return yours.length === 0 ? theirs : [...theirs, ...yours];
}

/** Each yard the page has held, numbered, so that your own as a still of itself (`ownStill`) is named by which yard it is. */
const yardIds = new WeakMap<Yard, number>();
/** Your own yard as a still of itself at the 8 step: one for each revision, so its kept pictures are made again when it changes. */
const ownStills = new WeakMap<Yard, StillDrawn>();
const yardsHeld: { n: number } = { n: 0 };
function ownStill(w: Yard, art: Art): StillDrawn {
  let id = yardIds.get(w);
  if (id === undefined) yardIds.set(w, (id = ++yardsHeld.n));
  const tag = `own:${id}:${layoutRevision(w)}#${w === S.home ? signTag(homeSign()) : ""}`;
  const had = ownStills.get(w);
  if (had?.tag === tag) return had;
  const d: StillDrawn = {
    yard: w,
    at: { x: 0, y: 0 },
    t: S.t,
    lead: 0,
    runs: false,
    art: { trunks: art.trunks, under: art.under },
    tag,
  };
  ownStills.set(w, d);
  return d;
}

/**
 * The yards from 8 to 15 pixels per tile, the country round them (`seen`, the page's pixels in view): your own, a still of
 * itself, and the neighbours', each laid from kept pictures. Gives the corner of
 * your land on the frame, for the marks, as `drawPlan` does.
 */
function yardsDrawnBack(o: {
  around: readonly StillDrawn[];
  art: Art;
  floor: GroundOnCard;
  g: Painter;
  dusk: Layer;
  held: Layer;
  w: Yard;
  L: Layout;
  seen: Box;
}): { readonly at: readonly [number, number]; readonly f: Frame; readonly stills: readonly StillDrawn[] } {
  const { art, w, seen } = o;
  const f: Frame = {
    art,
    floor: o.floor,
    g: o.g,
    dusk: o.dusk,
    held: o.held,
    w,
    L: o.L,
    view: seen,
    W: seen.w,
    H: seen.h,
    cx: seen.x,
    cy: seen.y,
    now: STILL_MOMENT,
    tx0: 0,
    ty0: 0,
    tx1: 0,
    ty1: 0,
    steps: marchAt(w.tick),
  };
  const stills = [ownStill(w, art), ...o.around];
  const k = S.view.z;
  layNeighbours(o.g, seen, stills, (d, part) => bakeStill(f, d, part), letStillGo, k);
  return { at: [-Math.round(seen.x * k), -Math.round(seen.y * k)], f, stills };
}

/**
 * A part of a neighbour's yard held still (`kept-yards.ts`), drawn once onto the painter's layer by the
 * layers its frame is drawn by: what lies flat and rides on it, what stands, and its power lines.
 */
function bakeStill(f: Frame, d: StillDrawn, part: Box): void {
  if (d.art === null) return;
  const { land } = d.yard;
  const art = stillArt.get(d) ?? { ...f.art, ...d.art };
  stillArt.set(d, art);
  const [tx0, ty0] = [Math.max(0, Math.floor(part.x / TILE) - 2), Math.max(0, Math.floor(part.y / TILE) - 2)];
  const tx1 = Math.min(land.w - 1, Math.ceil((part.x + part.w) / TILE) + 2);
  const ty1 = Math.min(land.h - 1, Math.ceil((part.y + part.h) / TILE) + 2);
  const { x: cx, y: cy, w: W, h: H } = part;
  const steps = marchAt(d.yard.tick);
  const sf: Frame = {
    ...f,
    art,
    now: STILL_MOMENT,
    view: part,
    cx,
    cy,
    W,
    H,
    w: d.yard,
    L: layout(d.yard),
    tx0,
    ty0,
    tx1,
    ty1,
    steps,
  };
  // Its fires' smoke, kept to be drawn as it rises (`keptSmoke`), from its land's corner: every fire tells where it
  // smokes as its picture is made, whenever it last puffed while it ran.
  const look = keptLookOf(d);
  stillMem.get(d.yard)?.puffAt.fill(0);
  smokeTap.to = (x, y, col) => {
    const [sx, sy] = [Math.round(x - camX + cx), Math.round(y - camY + cy)];
    // A fire on two parts' edge is told twice: kept once.
    if (!look.smokes.some((s) => Math.abs(s.x - sx) < 3 && Math.abs(s.y - sy) < 3))
      look.smokes.push({ x: sx, y: sy, col, next: 0 });
  };
  try {
    asStill({ d, f: sf }, (s) => {
      flatLayer(s);
      listYard(s, () => stillTrunks(s));
      drawListed(s.g, 0);
      wiresOf(s.w).draw(s.g, s.view, s.L, corner);
    });
  } finally {
    smokeTap.to = null;
  }
}

/** A still's redwoods, those standing as it was kept, at the page's depths. */
function stillTrunks(f: Frame): void {
  const lz = camY - f.cy;
  for (const tr of f.art.trunks) {
    const [x, y] = [tr.x - f.cx, tr.y - f.cy];
    if (x >= -40 && x <= f.W + 40 && y >= -4 && y <= f.H + 80 && treeShows(tr.tree, f.w) > 0)
      stand(tr.s, x, y, tr.y + lz);
  }
}

// ---------- neighbours' yards kept as pictures: their light and smoke ----------

/** A still as it runs: its kept pictures its floor alone, kept apart from those made of it whole. */
const asLiveOf = new WeakMap<StillDrawn, StillDrawn>();
/** The stills as they run (`asLive`): nothing but their floor is made of them. */
const alive = new WeakSet<StillDrawn>();
function asLive(d: StillDrawn): StillDrawn {
  const had = asLiveOf.get(d);
  if (had) return had;
  const live = { ...d, tag: `${d.tag}:live` };
  asLiveOf.set(d, live);
  alive.add(live);
  return live;
}

/** Where a kept yard's fire smokes, from its land's corner, and when it next puffs. */
interface Smoke {
  readonly x: number;
  readonly y: number;
  readonly col: string;
  next: number;
}
/** A neighbour's yard kept as pictures: its light, made once (`lightMask`), and where its fires smoke, found as its pictures are made. */
interface KeptLook {
  readonly tag: string;
  readonly smokes: Smoke[];
  /** The parts of its light a pool reaches, from its land's corner; none where it has no lamps. */
  mask: readonly LightLaid[];
  made: boolean;
  /** The frame it was last laid in (`looked.frame`): one not laid for a while is let go, whichever scale held it. */
  used: number;
}
const keptLooks = new Map<Yard, KeptLook>();
/** Frames drawn, for `KeptLook.used`; and whether the painter's restoring lets every kept look go (its pictures lost). */
const looked = { frame: 0, heard: new WeakSet<Painter>() };
/** Frames a kept look waits unlaid before it is let go. */
const LOOK_KEPT = 600;
/** A frame: kept looks not laid for `LOOK_KEPT` frames let go (a yard's new revision leaves its old look behind at the 8 step). */
function keptLooksAged(g: Painter): void {
  looked.frame++;
  if (!looked.heard.has(g)) {
    looked.heard.add(g);
    g.restored(() => {
      for (const y of keptLooks.keys()) letKeptLookGo(y);
    });
  }
  if (looked.frame % 60 !== 0) return;
  for (const [y, look] of keptLooks) if (looked.frame - look.used > LOOK_KEPT) letKeptLookGo(y);
}
function letKeptLookGo(y: Yard): void {
  keptLooks.get(y)?.mask[0]?.layer.release();
  keptLooks.delete(y);
}
function keptLookOf(d: StillDrawn): KeptLook {
  const had = keptLooks.get(d.yard);
  if (had?.tag === d.tag) return had;
  if (had) letKeptLookGo(d.yard);
  const look: KeptLook = { tag: d.tag, smokes: [], mask: [], made: false, used: looked.frame };
  keptLooks.set(d.yard, look);
  return look;
}
/** A still's light, made once: its whole land's lamps at the moment it was taken, on a picture of their own. */
function maskOf(f: Frame, d: StillDrawn): readonly LightLaid[] {
  const look = keptLookOf(d);
  look.used = looked.frame;
  if (look.made || d.art === null) return look.mask;
  look.made = true;
  const { land } = d.yard;
  const [w, h] = [land.w * TILE, land.h * TILE];
  const art = stillArt.get(d) ?? { ...f.art, ...d.art };
  stillArt.set(d, art);
  const whole: Frame = {
    ...f,
    art,
    now: STILL_MOMENT,
    view: { x: 0, y: 0, w, h },
    cx: 0,
    cy: 0,
    W: w,
    H: h,
    w: d.yard,
    L: layout(d.yard),
    tx0: 0,
    ty0: 0,
    tx1: land.w - 1,
    ty1: land.h - 1,
    steps: marchAt(d.yard.tick),
  };
  const from = lit;
  asStill({ d, f: whole }, lamps);
  // Read at once, before anything lists another light over them.
  const found = lights.slice(from, lit);
  lit = from;
  if (found.length === 0) return look.mask;
  look.mask = lightMask(f.g, f.g.layer(), found);
  return look.mask;
}
/** The lit parts of each kept yard's light in `view` (the page's pixels), laid on the frame `k` of its pixels to the page's. */
function keptLaid(f: Frame, kept: readonly StillDrawn[], k: number, view: Box): LightLaid[] {
  const out: LightLaid[] = [];
  for (const d of kept) {
    const [ax, ay] = [d.at.x, d.at.y];
    const { land } = d.yard;
    // A pool reaches a little past its land: a screen past it is looked at.
    const m = Math.max(view.w, view.h);
    if (ax > view.x + view.w + m || ay > view.y + view.h + m || ax + land.w * TILE < view.x - m) continue;
    if (ay + land.h * TILE < view.y - m) continue;
    for (const p of maskOf(f, d)) {
      const [x, y] = [ax + p.x, ay + p.y];
      if (x > view.x + view.w || y > view.y + view.h || x + p.dw < view.x || y + p.dh < view.y) continue;
      out.push({ ...p, x: (x - view.x) * k, y: (y - view.y) * k, dw: p.dw * k, dh: p.dh * k });
    }
  }
  return out;
}
/** Each kept yard's fires in `view` smoking at `t`, as they did when its pictures were made. */
function keptSmoke(kept: readonly StillDrawn[], view: Box, t: number): void {
  if (lessMotion()) return;
  for (const d of kept) {
    const look = keptLooks.get(d.yard);
    if (look?.tag !== d.tag) continue;
    for (const s of look.smokes) {
      const [x, y] = [d.at.x + s.x, d.at.y + s.y];
      if (t < s.next || x < view.x - 16 || x > view.x + view.w + 16 || y < view.y || y > view.y + view.h + 64) continue;
      s.next = t + 0.3 + Math.random() * 0.3;
      smoke(x, y, s.col);
    }
  }
}

/** The tops of the pylons and the depot's bracket, for anything that wants to know where the lines run. */
export { pylonTop };
