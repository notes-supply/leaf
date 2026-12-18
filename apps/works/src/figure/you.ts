import { SHADE } from "@sequoia-leaf/country/figure/feel.ts";
import { Walker } from "@sequoia-leaf/country/figure/walker.ts";
/**
 * You: the player's own figure in their own yard, drawn from their own skin (the kit's figure, as
 * the town draws them), standing at the depot's door when the Works opens. You walk it round the
 * yard by the keys or by a tap on the ground (`character.ts`), round whatever stands (the rules'
 * `footing.ts`), and the view goes with you (`camera.ts`, by `follow.ts`). In a visit there is no
 * figure of yours, nor on a review page's own yard: the view moves as it always has.
 *
 * Nothing here touches the camera, the input or the scene: they ask this module where you are, step
 * you each frame, and draw you among what stands. On a yard on its site you are out of your gate
 * (`out.ts`, handed in by `goesOut`): walked, stepped and drawn by that instead.
 */
import { freed, type Land, NONE, type Place, type Solid, TILE_PX, type Yard, yardSolid } from "@sequoia-leaf/factory";
import { bake, type Body, FOOT_X, FOOT_Y, lookFor, paintSkin, posed, skinFigure } from "@sequoia-leaf/kit/skin.ts";
import { makeCanvas, must } from "@sequoia-leaf/kit/util.ts";

import { wardrobe } from "../city/attire.ts";
import { clothing, hatHeight, headwear } from "../city/equipment.ts";
import { city } from "../city/state.ts";
import type { YardGround } from "../ground-source.ts";
import { S, seenFrom } from "../state.ts";
import { place } from "../view/camera.ts";
import { dot, Dust, floorOf } from "./dust.ts";
import { notYou } from "./found.ts";
import { gateOf, siteGateOf, siteSolids } from "./gate.ts";
import type { Ground } from "./reins.ts";
import { squaresOf } from "./way.ts";

/** On either side of the gate the same body handles keys, paths, steps and aim. */
export type OnFoot = Walker;

/** You out of your gate on a yard on its site (`out.ts`): what walks, steps and draws you there. */
export interface Going {
  readonly figure: Walker;
  /** Where you are: your feet, or the trap's spot while you drive; and where that is drawn this frame. */
  readonly place: Place;
  readonly drawn: Place;
  /** The ground the trap goes at while you are up in it (`reins.ts`); null on foot. */
  readonly ground: Ground | null;
  /** Whether you are going anywhere: walking, or the trap about. */
  readonly moving: boolean;
  /** The keys held; `presses`, how many times a walking key has gone down (a fresh press told from a key held). */
  steer(dx: number, dy: number, presses?: number): void;
  step(dt: number): void;
  tap(to: Place): boolean;
  halt(): void;
  /** You are put somewhere on foot, the trap gone. */
  put(at: Place): void;
  view(most: { readonly w: number; readonly h: number }): Place;
  draw(put: Put, cx: number, cy: number, seen: (v: number) => number, time: number): void;
}

/** Your figure, its look (once it has come), the dust its feet raise, the plot it stands on (a place in the land's list, or `NONE`), and how you go out of your gate. */
interface You {
  readonly character: OnFoot;
  departure?: { gate: Place; finish: (arrived: boolean) => void };
  body: Body | null;
  readonly dust: Dust | null;
  plot: number;
  readonly going: Going | null;
}

const here: { you: You | null } = { you: null };

/** Your figure, or nothing: in a visit, on a review page's own yard, or before the yard has opened. */
export const you = (): OnFoot | null => city.walk?.body ?? here.you?.character ?? null;

export const relative = (at: Place): Place => ({ x: at.x - place.x * TILE_PX, y: at.y - place.y * TILE_PX });

/** The same figure on a workshop floor, without moving the one outside. */
export const yourLook = (): Body | null => here.you?.body ?? null;

/** Where you stand when the Works opens: on the doorstep of the depot. */
export const doorOf = (land: Land): Place => ({ x: land.depot[0] * TILE_PX + 8, y: (land.depot[1] + 2) * TILE_PX + 3 });

/** What is solid in each yard the page has held, read from it as it stands now (`yardSolid`). */
const solids = new WeakMap<Yard, Solid>();
const sites = new WeakMap<Yard, Solid>();
const border: Solid = { at: () => "edge", version: () => 0 };
const nobody = () => empty;
const empty = Object.freeze([]);
function solidOf(y: Yard): Solid {
  // A property lane runs beyond the plots owned by the factory. Only walking
  // uses this surface. Building still asks the factory for the owned plots.
  if (siteGateOf(y.land) && !y.inside) {
    let ground = sites.get(y);
    if (!ground) {
      ground = siteSolids(() => y, border, nobody).you;
      sites.set(y, ground);
    }
    return ground;
  }
  let s = solids.get(y);
  if (!s) {
    s = yardSolid(y);
    solids.set(y, s);
  }
  return s;
}

/** Crossing the mouth of a site is the hand-off to Leaf's public walker. */
export function leavingGate(dx: number, dy: number): boolean {
  const { land } = S.world;
  const c = you();
  if (!c || !siteGateOf(land)) return false;
  const g = gateOf(land, []);
  return Math.hypot(c.x - g.x, c.y - g.y) < 15 && dx * g.out[0] + dy * g.out[1] > 0;
}
/** A route out of the yard begins at your feet. A new tap or steering overrides it. */
export function walkOut(finish: (arrived: boolean) => void) {
  const y = here.you;
  const { land } = S.world;
  if (!y || !siteGateOf(land) || S.world.inside) return false;
  const gate = gateOf(land, []);
  if (!walkTo(gate.x - gate.out[0] * 5, gate.y - gate.out[1] * 5)) return false;
  y.departure = { gate, finish };
  return true;
}

export function insideGate() {
  const { land } = S.world;
  const c = you();
  if (!c || !siteGateOf(land)) return;
  const g = gateOf(land, []);
  const at = freed(solidOf(S.world), g.x - g.out[0] * 22, g.y - g.out[1] * 22);
  halt();
  c.put(at.x, at.y);
  c.way = g.out[0] > 0 ? 1 : g.out[0] < 0 ? 2 : g.out[1] > 0 ? 3 : 0;
  if (here.you) here.you.plot = plotAt(land, at);
}

/** The plot a place is on, as a place in the land's list; `NONE` off the map. */
function plotAt(land: Land, p: Place): number {
  const [tx, ty] = [Math.floor(p.x / TILE_PX), Math.floor(p.y / TILE_PX)];
  return tx < 0 || ty < 0 || tx >= land.w || ty >= land.h ? NONE : (land.plot[ty * land.w + tx] ?? NONE);
}

/** The plot you stand on, as the land has it, or nothing without a figure. */
export function yourPlot(): number | null {
  const y = here.you;
  return y ? plotAt(S.world.land, y.character) : null;
}

/**
 * Puts you at a place of the yard, with no look yet and nothing raised by your feet: what `arrive`
 * does on a page, and the tests do without one. Gives back your figure.
 */
export function placeYou(at: Place, ground: YardGround | null = null): OnFoot {
  const dust = ground ? new Dust(floorOf(ground)) : null;
  const feet = {
    step: (run: boolean) => dust?.footfall(character, run),
    pullUp: () => dust?.pullUp(character),
    bump: () => dust?.bump(character),
    aside: () => dust?.aside(character),
  };
  const character = new Walker(at.x, at.y, feet);
  here.you = { character, body: null, dust, plot: plotAt(S.world.land, at), going: null };
  return character;
}

/** You are out of your gate (`out.ts`), at the depot's door: that walks, steps and draws you from now on. */
export function goesOut(going: Going): void {
  here.you = { character: going.figure, body: null, dust: null, plot: plotAt(S.world.land, going.place), going };
}

/** Where you are: your feet, or the trap's spot while you drive (where it is drawn, or with `drawn` false where it is); nothing without a figure. */
export function youAt(drawn = true): Place | null {
  const b = city.walk?.body;
  if (b) return relative(drawn ? { x: b.drawX, y: b.drawY } : b);
  const y = here.you;
  if (!y) return null;
  const c = y.character;
  if (y.going) return drawn ? y.going.drawn : y.going.place;
  return drawn ? { x: c.drawX, y: c.drawY } : { x: c.x, y: c.y };
}

/** Where the view goes with you this frame (above): the point it goes with, and where you are drawn. */
export interface Seen {
  readonly x: number;
  readonly y: number;
  readonly moving: boolean;
  readonly steered: boolean;
  /** Where you are drawn, and whether by the new model (`walker.ts`, the country): the view is then put on the screen's grid from you. */
  readonly drawn: Place;
  readonly fresh: boolean;
}

/** Whether you are on your way anywhere: walking, steered or sent, or driven. */
export function onTheWay(): boolean {
  const b = city.walk?.body;
  if (b) return b.moving || b.steered || b.going || !!city.walk?.car?.driving;
  const y = here.you;
  if (!y) return false;
  if (y.going) return y.going.moving;
  const c = y.character;
  return c.moving || c.steered || c.going;
}

/**
 * Where the view goes with you this frame (`most`, how far across and down it may look ahead): your
 * feet, or the trap and a look ahead the way it heads; whether you are going anywhere; and whether you
 * are steered or sent. Nothing without a figure.
 */
export function seenOf(most: { readonly w: number; readonly h: number }): Seen | null {
  if (city.walk) {
    const { body } = city.walk;
    const at = relative(city.walk.focus(2 * most.w, 2 * most.h));
    return {
      ...at,
      moving: onTheWay(),
      steered: body.steered || body.going,
      drawn: relative({ x: body.drawX, y: body.drawY }),
      fresh: true,
    };
  }
  const y = here.you;
  if (!y) return null;
  const c = y.character;
  const fresh = c instanceof Walker;
  const feet = { x: c.drawX, y: c.drawY };
  if (!y.going) return { ...feet, moving: c.moving, steered: c.steered || c.going, drawn: feet, fresh };
  const g = y.going;
  const at = g.view(most);
  return { x: at.x, y: at.y, moving: g.moving, steered: g.moving, drawn: g.drawn, fresh: true };
}

/** The ground the trap goes at while you are up in it: what the view is driven at goes by it (`camera.ts`); null on foot or with no figure. */
export const drivingGround = (): Ground | null => here.you?.going?.ground ?? null;

/** The walking keys this frame: they walk you, or drive the trap you are in. */
export function steerYou(dx: number, dy: number, presses?: number): void {
  const y = here.you;
  if (y && (dx || dy)) delete y.departure;
  if (y?.going) y.going.steer(dx, dy, presses);
  else y?.character.steer(dx, dy);
}

/** You leave the yard: there is no figure of yours (a test's own yard, put back). */
export function leave(): void {
  here.you = null;
}

/**
 * You come into your own yard, at the depot's door: wearing a look of your own at once (`lookFor`,
 * the one the town gives somebody with no skin) and your own skin once it has come. Not in a visit,
 * nor on a review page's own yard. Gives back whether you came.
 */
export function arrive(who: { readonly id: string; readonly name: string }, ground: YardGround): boolean {
  if (S.visiting || S.alone) return false;
  const mine = comeIn(who.name, ground);
  skinFigure(who.id, (body) => {
    mine.body = body;
  });
  return true;
}

/** You stand at the depot's door wearing the look the town gives `name` with no skin: as you arrive, and on a review page's own yard. */
export function comeIn(name: string, ground: YardGround | null): You {
  placeYou(doorOf(S.world.land), ground);
  const mine = must(here.you, "you, just placed");
  mine.body = bake(paintSkin(lookFor(name)));
  return mine;
}

/** You are put back at the depot's door, as when the Works opens: a yard was put in place of the one you stood in. */
export function backToDoor(): void {
  const at = doorOf(S.world.land);
  if (here.you) delete here.you.departure;
  if (here.you?.going) here.you.going.put(at);
  else here.you?.character.put(at.x, at.y);
}

/**
 * Sets off for a point of the yard, round whatever stands, looking at every square of the land for
 * the way: as near as there is a way to. Gives back whether there is anywhere to go.
 */
export function walkTo(x: number, y: number): boolean {
  const { land } = S.world;
  if (here.you) delete here.you.departure;
  const going = here.you?.going;
  if (going) return going.tap({ x, y });
  return here.you?.character.goTo(solidOf(S.world), x, y, squaresOf(land.w, land.h)) ?? false;
}

/** You stop where you were going: the yard is put away behind the settings menu, or the window lost the focus. */
export function halt(): void {
  if (city.walk) {
    city.controls?.clear();
    if (!city.walk.conversation && !city.walk.seat) city.walk.input({ kind: "stop" });
    return;
  }
  if (here.you) delete here.you.departure;
  if (here.you?.going) here.you.going.halt();
  else here.you?.character.halt();
}

/** A frame of `dt` seconds: you go where the keys or your way take you, and your dust lives. Gives back whether the plot you stand on changed. */
export function stepYou(dt: number): boolean {
  const y = here.you;
  if (!y) return false;
  if (y.going) y.going.step(dt);
  else y.character.step(dt, solidOf(S.world));
  y.dust?.step(dt);
  if (y.departure) {
    const { gate, finish } = y.departure;
    const arrived = Math.hypot(y.character.x - gate.x, y.character.y - gate.y) < 11;
    if (arrived || !y.character.going) {
      delete y.departure;
      finish(arrived);
    }
  }
  const plot = plotAt(S.world.land, y.character);
  if (plot === y.plot) return false;
  y.plot = plot;
  return true;
}

/** Lists a picture among what stands: its corner in the picture, how near it stands, and how much of it shows. */
export type Put = (c: HTMLCanvasElement, x: number, y: number, z: number, a?: number, k?: number) => void;

/** The shade under a figure, as the town lays one under somebody standing: whole, or smaller while a hop has it off the ground. */
const shades = new Map<boolean, HTMLCanvasElement>();
export function shadeOf(up: boolean): HTMLCanvasElement {
  let c = shades.get(up);
  if (!c) {
    const { c: made, g } = makeCanvas(8, 4);
    const lift = up ? 1 : 0;
    g.fillStyle = SHADE;
    g.fillRect(lift, 1, 8 - lift * 2, 2);
    g.fillRect(1 + lift, 0, 6 - lift * 2, 1);
    g.fillRect(1 + lift, 3, 6 - lift * 2, 1);
    c = made;
    notYou.add(c);
    shades.set(up, c);
  }
  return c;
}

/** The ring where you are walking to, at each of its sizes, a pixel at a time round it. */
const rings = new Map<number, HTMLCanvasElement>();
export function ringOf(r: number): HTMLCanvasElement {
  let c = rings.get(r);
  if (!c) {
    const size = r * 2 + 3;
    const { c: made, g } = makeCanvas(size, size);
    const dots = Math.max(8, Math.round(r * 3));
    g.fillStyle = "#ffd98a";
    for (let i = 0; i < dots; i++) {
      const a = (i / dots) * Math.PI * 2;
      g.fillRect(Math.round(r + 1 + Math.cos(a) * r), Math.round(r + 1 + Math.sin(a) * r * 0.55), 1, 1);
    }
    c = made;
    notYou.add(c);
    rings.set(r, c);
  }
  return c;
}

/**
 * Draws you among what stands (`put`, with the picture's corner at `cx`, `cy` in the yard): the ring
 * where you are walking to, on the ground; the shade at your feet; you, ordered by the row of your
 * feet; and the dust your feet raised, each bit just behind whatever stands on the row it rose from.
 */
export function drawYou(put: Put, cx: number, cy: number): void {
  const y = here.you;
  if (y?.going) {
    y.going.draw(put, cx, cy, seenFrom, S.t);
    return;
  }
  if (!y?.body) return;
  const c = y.character;
  const bound = c.bound;
  if (bound) {
    const ring = ringOf(3 + Math.round(Math.sin(S.t * 9)));
    const r = (ring.width - 3) / 2;
    put(ring, Math.round(bound.x) - r - 1 - cx, Math.round(bound.y) - r - 1 - cy, bound.y - TILE_PX);
  }
  const [x, foot] = [seenFrom(c.drawX), seenFrom(c.drawY)];
  put(shadeOf(c.lift > 2), x - 4 - cx, foot - 2 - cy, c.y - 3);
  const frame = posed(y.body, c.way, c.pose);
  if (frame) put(frame, x - FOOT_X - cx, seenFrom(c.drawY - c.lift) - FOOT_Y - cy, c.y);
  const wear = wardrobe.worn;
  if (frame && wear) {
    const py = seenFrom(c.drawY - c.lift) - cy;
    const cloth = clothing(wear.outfit, c.way, c.pose);
    if (cloth) put(cloth.c, x - cloth.ax - cx, py - cloth.ay, c.y + 0.01);
    if (wear.hat) {
      const cap = headwear(wear.hat);
      put(cap.c, x - cap.ax - cx, py - cap.ay - hatHeight(c.way, c.pose), c.y + 0.02);
    }
  }
  for (const b of y.dust?.bits ?? []) {
    const size = Dust.sizeOf(b);
    const inset = (b.size - size) / 2;
    put(dot(b.colour, size), Math.round(b.x + inset) - cx, Math.round(b.y + inset) - cy, b.row - 0.5);
  }
}
