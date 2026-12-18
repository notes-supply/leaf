/**
 * A frame of the yard at the two steps the camera goes furthest out to: the plan (`plan.ts`), a
 * screen pixel to each of its own, and not the picture. No gnomes, nothing one by one on the belts,
 * no lantern light: only the plan, a mark on each piece in trouble, and what is being pointed at or
 * is about to be built, so that building and Select work here as they do near.
 *
 * The plan's picture is painted in ordinary memory (`plan.ts`) and copied to the graphics card
 * whenever any of it was painted again, so a frame here is one picture and the marks, however much
 * stands in the yard.
 */

import {
  DRAW,
  DX,
  DY,
  FIXED,
  GIVES,
  type Kind,
  litOf,
  NONE,
  pieceOf,
  REACH,
  REACHES,
  tilesOf,
  type Yard,
} from "@sequoia-leaf/factory";
import type { Painter, Sheet } from "@sequoia-leaf/kit/painter.ts";
import { CORAL, CREAM, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import type { Pen } from "@sequoia-leaf/kit/pix.ts";

import { PAINTS, TILE } from "./art/belts.ts";
import { aimBox, markCovers, pieceBox } from "./big.ts";
import { yardOnCountry } from "./country-behind.ts";
import { visibleOthers } from "./figure/others.ts";
import { you } from "./figure/you.ts";
import { heldBox, takenUp } from "./held.ts";
import { type Layout, layout } from "./layout.ts";
import { countryFar } from "./map/country.ts";
import { countryMarkers, yardLamplight } from "./map/markers.ts";
import { onSheet, prepareSheet } from "./map/plan-sheet.ts";
import { drawMarked } from "./map/pressed.ts";
import { type FarYard, FarYards } from "./map/yards.ts";
import { dashes } from "./marks.ts";
import { fromCountry, origin, toCountry } from "./origin.ts";
import { hoverTiles, markedTiles, pinPulse } from "./pinned.ts";
import {
  alarm,
  blockColour,
  makePlan,
  overPlan,
  paintPlan,
  type Plan,
  planMarks,
  prepareScale,
  type SheetPlan,
  sheetPlan,
} from "./plan.ts";
import { plotAsked } from "./press.ts";
import { lap } from "./spent.ts";
import { builds, eyeX, eyeY, type Group, S, standsOn, tileNudge } from "./state.ts";
import { type StillDrawn, stillsShown } from "./stills/drawn.ts";
import { troubled } from "./trouble.ts";
import { mapCovers } from "./ui/covers.ts";

/** A plan for each size a step is drawn at, made when first gone out to; and its picture on the card, with which painting of the plan it shows (-1 once the card took it back). */
const plans = new Map<number, Plan>();
type OwnSheet = SheetPlan & Pick<Plan, "stop" | "study">;
const sheets = new Map<number, OwnSheet>();
const shown = new Map<Plan, Shown>();

export function planBytes(): number {
  let bytes = 0;
  for (const group of [plans, sheets])
    for (const p of group.values()) bytes += p.c.width * p.c.height * 4 + p.drawn.byteLength;
  return bytes;
}

/** A plan's picture on the card: its sheet, and which painting of the plan it shows, -1 once the card took it back. */
class Shown {
  painted = -1;
  readonly sheet: Sheet;

  constructor(g: Painter, w: number, h: number) {
    this.sheet = g.sheet(w, h, () => {
      this.painted = -1;
    });
  }
}

/** A line a pixel wide just outside a box of the picture: it is being pointed at. `breathe` draws it a pixel further out half the time. */
function box(g: Pen, x: number, y: number, w: number, h: number, col: string, breathe = false, out = 0): void {
  const k = (breathe && Math.sin(S.t * 6) > 0 ? 2 : 1) + out;
  g.rect(x - k, y - k, w + k * 2, 1, col);
  g.rect(x - k, y + h + k - 1, w + k * 2, 1, col);
  g.rect(x - k, y - k, 1, h + k * 2, col);
  g.rect(x + w + k - 1, y - k, 1, h + k * 2, col);
}

/** The tiles of the pieces in hand where they are aimed, worked out once for each place they are aimed at. */
let held: { for: Group["at"]; tiles: number[]; of: number[] } | null = null;
function inHand(y: Yard, grp: Group): NonNullable<typeof held> {
  if (held?.for === grp.at) return held;
  const tiles: number[] = [];
  const of: number[] = [];
  grp.at.forEach((p, k) => {
    for (const i of tilesOf(y, [p])) {
      if (i < 0) continue;
      tiles.push(i);
      of.push(k);
    }
  });
  return (held = { for: grp.at, tiles, of });
}

/**
 * The pieces in hand where they would stand: gold where each can go, coral where it cannot; for a
 * plan of the whole yard, a coral box on each piece it would take up, as the spade marks what it
 * takes; and a box round all of it. `P` is a tile's size in the picture.
 */
function handMarks(g: Pen, y: Yard, grp: Group, dx: number, dy: number, P: number): void {
  const W = y.land.w;
  const X = (i: number): number => dx + (i % W) * P;
  const Y = (i: number): number => dy + Math.floor(i / W) * P;
  const hand = inHand(y, grp);
  for (let n = 0; n < hand.tiles.length; n++) {
    const i = hand.tiles[n] ?? 0;
    g.rect(X(i), Y(i), P, P, grp.why[hand.of[n] ?? 0] === null ? GOLD[2] : CORAL);
  }
  for (const i of takenUp(grp)) box(g, X(i), Y(i), P, P, CORAL);
  const b = heldBox(y, grp);
  const stuck = grp.why.some((r) => r !== null);
  box(g, dx + b.x * P, dy + b.y * P, b.w * P, b.h * P, stuck ? CORAL : CREAM, true);
}

/** Whether a tool is one that the reach of power matters to. */
const wantsPower = (kind: Kind): boolean => (DRAW[kind] ?? 0) > 0 || (GIVES[kind] ?? 0) > 0 || REACHES[kind] === 1;

/**
 * The plan, laid on the picture where the camera is. `cornerX`, `cornerY` is where the picture's
 * corner is in the view, in the yard's pixels (the camera says). Gives the corner of the land on the
 * picture, for the marks.
 */
export function drawPlan(
  g: Painter,
  y: Yard,
  L: Layout,
  cornerX: number,
  cornerY: number,
  view?: readonly [number, number],
  neighbours: readonly StillDrawn[] = [],
): readonly [number, number] {
  const z = S.view.z;
  const P = Math.round(TILE * z);
  const dx = -Math.round((eyeX() + cornerX) * z);
  const dy = -Math.round((eyeY() + cornerY) * z);
  // In the country, the land round the yard, the towns and the country under it (`map/country.ts`);
  // out past 2 screen pixels a tile, the yard is its site on that map, and its plan is not drawn.
  const country = countryFar.now;
  let near: readonly FarYard[] = [];
  if (country !== null && view) {
    const o = origin();
    const c = { x: Math.round((eyeX() + cornerX + o.x) * z), y: Math.round((eyeY() + cornerY + o.y) * z) };
    country.ownLand(y.land, L.owned);
    const stills = neighboursFar(dx, dy, z);
    country.stillLands(stills);
    lap("plan");
    country.frame(g, { s: TILE * z, c, w: view[0], h: view[1] }, performance.now());
    lap("far tiles");
    if (P < 2) return [dx, dy];
    near = stills;
  }
  // The neighbours' yards as your own is drawn, under it: those the page holds still, then those on their sites round
  // the view, each a plan of its own kept while in view (`map/yards.ts`), in one draw.
  if (P >= 2 && near.length + neighbours.length > 0)
    farYards.draw(
      g,
      [
        ...near,
        ...neighbours.map((d) => ({
          yard: d.yard,
          layout: layout(d.yard),
          x: Math.round(dx + d.at.x * z),
          y: Math.round(dy + d.at.y * z),
        })),
      ],
      P,
      view,
    );
  lap("nearby plans");
  if (view && (dx > view[0] || dy > view[1] || dx + y.land.w * P < 0 || dy + y.land.h * P < 0)) return [dx, dy];
  // Only the older country cuts the plan to a canvas mask. The card can take the pixels directly.
  const plan = !country && g.webgl ? sheetFor(P, y) : planFor(P);
  const pic =
    country && "g" in plan ? country.cut(paintPlan(plan, y, L), y, L.owned, P, plan.painted) : paintPlan(plan, y, L);
  lap("plan");
  const sheet = "g" in plan ? onCard(g, plan, pic) : onSheet(g, plan, dx, dy, view);
  g.from(sheet, 0, 0, pic.width, pic.height, dx, dy);
  lap("plan upload");
  overPlan(g, plan, y, dx, dy, S.borders, view, plotAsked(y));
  // In the country, the yard's own lamplight over its plan, as the land round it has its towns' (`map/markers.ts`).
  if (country !== null) yardLamplight(g, y, L, dx, dy, z);
  return [dx, dy];
}

// The map rests in physical pixels per tile, looking one step further out
// first. At two pixels a tile the next step showing plans can only be in.
const adjacent: Record<number, readonly number[]> = { 8: [6], 6: [4], 4: [3, 6], 3: [2, 4], 2: [3] };

/** Use spare time only. At eight the yard is still a picture. Further out,
 * use the visible plans as the source for the adjacent scales. drawPlan
 * still finishes any rows the wheel overtakes and checks for changes. */
export function preparePlan(
  g: Painter,
  y: Yard,
  L: Layout,
  until: number,
  neighbours: readonly StillDrawn[] = [],
): void {
  if (!g.webgl || countryFar.now !== null || performance.now() >= until) return;
  const px = Math.min(8, Math.round(TILE * S.view.z));
  for (const next of adjacent[px] ?? []) {
    if (performance.now() >= until) return;
    const plan = sheetFor(next, y);
    if (plan.turn < 0) {
      if (px === 8) paintPlan(plan, y, L, undefined, until);
      else prepareScale(plan, sheetFor(px, y), until);
      return;
    }
    if (!plan.card?.ready) {
      prepareSheet(g, plan);
      return;
    }
    if (neighbours.length) farYards.prepare(g, px === 8 ? neighbours : px, next, until);
  }
}

/** The yard's own plan at `P` pixels a tile: one for a yard on its site with the country drawn round it, one for a yard alone. */
function planFor(P: number): Plan {
  const sited = yardOnCountry(S.world.land);
  const key = P * 2 + Number(sited);
  let plan = plans.get(key);
  if (!plan) plans.set(key, (plan = makePlan(P, sited)));
  return plan;
}

/** One sheet per scale and setting. A change of land needs blank pixels and a fresh upload
 * even if both yards are the same size and have been painted the same number of times. */
function sheetFor(P: number, y: Yard): OwnSheet {
  const sited = yardOnCountry(y.land);
  const key = P * 2 + Number(sited);
  const had = sheets.get(key);
  if (had?.land === y.land) return had;
  const { stop, study } = had ?? planMarks(P);
  const plan = { ...sheetPlan(P, y.land, sited), stop, study };
  sheets.set(key, plan);
  if (had?.card) {
    plan.card = had.card;
    plan.card.empty();
  }
  return plan;
}

/** A plan's picture (`pic`: cut to its plots in the country) on the card: put there again only when it was painted again. */
function onCard(g: Painter, plan: Plan, pic: HTMLCanvasElement | ImageData): Sheet {
  let kept = shown.get(plan);
  if (kept?.sheet.w !== pic.width || kept.sheet.h !== pic.height) {
    if (kept) g.drop(kept.sheet);
    shown.set(plan, (kept = new Shown(g, pic.width, pic.height)));
  }
  if (kept.painted !== plan.painted) {
    kept.painted = plan.painted;
    kept.sheet.put(pic, 0, 0);
  }
  return kept.sheet;
}

/** The neighbours' yards far out (`map/yards.ts`), one plan a still and used again. */
const farYards = new FarYards();

/** A neighbour's still let go by the stills' store (`scene.ts`'s `letStillGo`): its plan in hand far out, and its site's map, go with it. */
export function farStillGone(y: Yard): void {
  farYards.forget(y);
  countryFar.now?.stillGone(y);
}

/**
 * The neighbours' yards the page holds still (`stills/`), as the far rungs draw them: each yard, its
 * layout and which plots it owns, its land's corner in the country's tiles, and on the picture (the
 * running yard's corner at `dx`, `dy`, `z` of the picture's pixels to the yard's).
 */
function neighboursFar(dx: number, dy: number, z: number) {
  return stillsShown().map((d) => {
    const L = layout(d.yard);
    const at = fromCountry(d.at.x, d.at.y);
    return {
      yard: d.yard,
      layout: L,
      owned: L.owned,
      x: Math.round(dx + at.x * z),
      y: Math.round(dy + at.y * z),
      tiles: { x: d.at.x / TILE, y: d.at.y / TILE },
    };
  });
}

/** The yard's plan at `P` pixels a tile as the far rungs lay it (`drawPlan`: cut to its plots in the country), for the rung drawn under the near view as the view moves to it or from it (`under.ts`). */
export function planAt(y: Yard, L: Layout, P: number): HTMLCanvasElement {
  lap("nearby plans");
  const plan = planFor(P);
  const painted = paintPlan(plan, y, L);
  return countryFar.now?.cut(painted, y, L.owned, P, plan.painted) ?? painted;
}

/** The plan as the marks over it are drawn: where to draw, the yard, a tile's size, and where a tile is. */
interface Over {
  readonly g: Pen;
  readonly y: Yard;
  readonly P: number;
  readonly X: (i: number) => number;
  readonly Y: (i: number) => number;
}

/** Where the member stands in their own yard, over the plan (`k` of its pixels to one of the yard's): a cream dot, edged dark. */
function planYou(g: Pen, dx: number, dy: number, k: number): void {
  const c = you();
  if (!c) return;
  const [x, y] = [Math.round(dx + c.x * k), Math.round(dy + c.y * k)];
  g.rect(x - 2, y - 2, 4, 4, INK);
  g.rect(x - 1, y - 1, 2, 2, CREAM);
}

/** Where live players stand in a visited yard, over the plan: a gold marker edged dark so the owner stands out. */
function planOthers(g: Pen, dx: number, dy: number, k: number): void {
  for (const f of visibleOthers()) {
    const [x, y] = [Math.round(dx + f.x * k), Math.round(dy + f.y * k)];
    g.rect(x - 3, y - 3, 6, 6, INK, f.alpha);
    g.rect(x - 2, y - 2, 4, 4, GOLD[2], f.alpha);
  }
}

/** The box of the piece on a tile, over the plan: every tile it covers, or for the depot its nine; `out` pixels further out. */
function around(o: Over, i: number, col: string, breathe: boolean, out = 0): void {
  const { land } = o.y;
  const depot = land.depot[1] * land.w + land.depot[0];
  if (FIXED[o.y.kind[i] ?? NONE] === 1) {
    box(o.g, o.X(depot) - o.P, o.Y(depot) - o.P, o.P * 3, o.P * 3, col, breathe, out);
    return;
  }
  const b = pieceBox(o.y, i);
  const corner = b.y * land.w + b.x;
  box(o.g, o.X(corner), o.Y(corner), o.P * b.w, o.P * b.h, col, breathe, out);
}

/**
 * Over the plan, what is pointed at: the piece marked (`markedTiles`), every tile of it, gold between
 * two lines of ink, standing out for a moment after the view is brought to it; and with nothing in
 * hand, the piece under the mouse.
 */
function pointed(o: Over): void {
  const out = pinPulse();
  // A piece of more than one tile is marked once, round all of it.
  const marked = new Set(markedTiles().map((i) => pieceOf(o.y, i)));
  for (const i of marked) {
    around(o, i, INK, false, out + 1);
    around(o, i, INK, false, out - 1);
    around(o, i, GOLD[2], false, out);
  }
  for (const i of hoverTiles(o.y)) around(o, i, GOLD[2], true);
}

/**
 * Over the plan: a mark on each piece in trouble, and what is being pointed at or is about to be
 * built, as the picture near shows them, each as a box of its tiles.
 */
export function drawPlanMarks(g: Pen, y: Yard, dx: number, dy: number): void {
  const z = S.view.z;
  const P = Math.round(TILE * z);
  // Out at the country's far rungs the yard is a site on the map: you, and the people about, alone.
  if (P >= 2) yardMarks(g, y, dx, dy, P);
  // In the country, markers as large as the words, facing the way they go (`map/markers.ts`).
  const far = countryFar.now;
  if (far !== null) {
    // The place pressed on the map, marked while its card is up (`map/pressed.ts`), under the markers.
    drawMarked(g, dx, dy, z, far.px);
    countryMarkers(g, dx, dy, z, far.px, {
      // The names clear of you, your trap and the interface over the map.
      names: (mine) => far.plates(g, [...mine, ...mapCovers()]),
      onSquare: (px, py) => {
        const at = toCountry(px, py);
        return far.onSquare(Math.floor(at.x / TILE), Math.floor(at.y / TILE));
      },
    });
  } else {
    planYou(g, dx, dy, z);
    planOthers(g, dx, dy, z);
  }
  const nudged = tileNudge();
  if (!nudged) return;
  // The place a nudge is about.
  box(g, dx + nudged.x * P, dy + nudged.y * P, P, P, INK, false);
  box(g, dx + nudged.x * P - 1, dy + nudged.y * P - 1, P + 2, P + 2, GOLD[2], true);
}

/** The marks over the yard's plan, `P` pixels a tile: trouble, power's reach, and what is pointed at, marked or about to be built. */
function yardMarks(g: Pen, y: Yard, dx: number, dy: number, P: number): void {
  const { land } = y;
  const W = land.w;
  const X = (i: number): number => dx + (i % W) * P;
  const Y = (i: number): number => dy + Math.floor(i / W) * P;

  const wrong = troubled(y);
  for (let c = 0; c < wrong.count; c++) {
    const i = wrong.tiles[c] ?? 0;
    alarm(g, P, i % W, Math.floor(i / W), dx, dy, S.t);
  }

  const tool = S.tool;
  if (builds(tool) && wantsPower(tool)) {
    // Where power reaches, edged in gold, while placing something that it matters to.
    const lit = litOf(y);
    for (let i = 0; i < lit.length; i++) {
      const here = lit[i] === 1;
      const x = i % W;
      if (here !== (i >= W && lit[i - W] === 1)) g.rect(X(i), Y(i), P, 1, GOLD[1]);
      if (here !== (x > 0 && lit[i - 1] === 1)) g.rect(X(i), Y(i), 1, P, GOLD[1]);
    }
  }
  pointed({ g, y, P, X, Y });
  if (S.mark) {
    // The pieces marked, lit gold on their tiles; the area itself a line of dashes that march.
    const m = S.mark;
    const leaving = S.group?.as === "move";
    const lit = leaving ? "rgba(26,15,30,0.55)" : "rgba(255,196,84,0.5)";
    for (const i of markCovers(y, m.tiles).all) if (y.kind[i] !== NONE) g.rect(X(i), Y(i), P, P, lit);
    const [wide, high] = [(m.x1 - m.x0 + 1) * P + 3, (m.y1 - m.y0 + 1) * P + 3];
    dashes(g, dx + m.x0 * P - 2, dy + m.y0 * P - 2, wide, high, CREAM, Math.floor(S.t * 10));
  } else if (S.corner) box(g, dx + S.corner.x * P, dy + S.corner.y * P, P, P, GOLD[2], true);
  if (S.run) {
    // A run of belt, shown before it is laid: each tile of it, and a tunnel's far mouth.
    const bad = S.run.why !== null;
    const laid = bad ? CORAL : GOLD[2];
    for (const leg of S.run.legs) {
      g.rect(dx + leg.x * P, dy + leg.y * P, P, P, laid);
      if (leg.tunnel && leg.span > 0) {
        const far = leg.span + 1;
        g.rect(dx + (leg.x + DX[leg.dir] * far) * P, dy + (leg.y + DY[leg.dir] * far) * P, P, P, laid);
      }
    }
    for (const turn of S.run.turns) g.rect(dx + turn.x * P, dy + turn.y * P, P, P, laid);
    const last = S.run.legs.at(-1) ?? S.run.turns.at(-1);
    if (last) box(g, dx + last.x * P, dy + last.y * P, P, P, bad ? CORAL : CREAM, true);
  }
  if (S.from && !S.run) box(g, dx + S.from.x * P, dy + S.from.y * P, P, P, GOLD[2], true);
  if (S.aim && tool !== null) {
    const on = standsOn(S.aim);
    const x = dx + on.x * P;
    const top = dy + on.y * P;
    const bad = S.aim.why !== null;
    if (tool === "remove") {
      // The whole piece the spade would take up, whichever of its tiles is aimed at.
      const b = aimBox(y, "remove", 0, on.x, on.y);
      box(g, dx + b.x * P, dy + b.y * P, b.w * P, b.h * P, CORAL, true);
    } else if (tool === "paint") {
      if (!bad) box(g, x, top, P, P, PAINTS[S.tint - 1]?.lit ?? CREAM, true);
    } else if (tool === "select") {
      if (S.group) handMarks(g, y, S.group, dx, dy, P);
    } else if (!S.run) {
      // One piece about to be built: its block over every tile it would cover, and for a tunnel the mouth it would come up at.
      const block = bad ? CORAL : blockColour(tool);
      const b = aimBox(y, tool, S.dir, on.x, on.y);
      g.rect(dx + b.x * P, dy + b.y * P, b.w * P, b.h * P, block);
      const far = S.aim.far ?? -1;
      if (far >= 0) g.rect(X(far), Y(far), P, P, block);
      if (REACHES[tool] === 1) {
        // How far its light would reach.
        const r = ((REACH.pylon * y.open.reach) / 10_000) * P;
        const n = Math.max(12, Math.round(r * 3));
        for (let k = 0; k < n; k += 2) {
          const a = (k / n) * Math.PI * 2;
          const at = [Math.round(x + P / 2 + Math.cos(a) * r), Math.round(top + P / 2 + Math.sin(a) * r)] as const;
          g.rect(at[0], at[1], 1, 1, bad ? CORAL : GOLD[2]);
        }
      }
      const col = bad ? CORAL : CREAM;
      box(g, x, top, P, P, col, true);
      // And the tile aimed at, which for a tunnel whose way in is set is where it would come up, or cannot.
      box(g, dx + S.aim.x * P, dy + S.aim.y * P, P, P, col, true);
    }
  }
}
