/**
 * You out of your gate: on a yard on its site, your figure is the country's (`abroad.ts`), walked by
 * the site's solids (`gate.ts`: the yard's inside its fence, wild land and the country outside it,
 * the gate open for you and shut for the trap), with the pony trap and the people of the country
 * round you (`crowd.ts`). The view goes with you and leads a moving trap, as on the review page.
 *
 * The trap is called anywhere outside the fence: inside it, it is refused, and a tap inside the fence
 * while you drive drives you to just outside the gate. Getting down is beside the trap, so always
 * outside too.
 *
 * Wherever you are, inside the fence or out, the page is in the country's room: you are told to it,
 * and everybody it says you hear is drawn, passing the yard or in the country beyond. Leaf holds one
 * presence connection a player, so the page is then not in the yard's own room (`yard.ts`,
 * `leaveRoom`): visitors to the yard still see it run and each other, but not you; and the page does
 * not hear that its yard changed under it (a home moved from another page), so each time you come back
 * in through the gate it reads the yard again from Leaf before it takes input.
 *
 * A yard alone, a visit and a review page's own yard are walked as before (`you.ts`): none of this
 * is made for them.
 */
import { type Place, type Solid, type Yard } from "@sequoia-leaf/factory";
import { joinCountry } from "@sequoia-leaf/kit/country.ts";
import { bake, lookFor, paintSkin, skinFigure } from "@sequoia-leaf/kit/skin.ts";
import type { Ctx } from "@sequoia-leaf/kit/util.ts";
import type { Region } from "@sequoia-leaf/land";

import { countryside } from "../countryside.ts";
import type { YardGround } from "../ground-source.ts";
import type { Light } from "../lamplight.ts";
import { yardSfx } from "../sound.ts";
import { S, toolHooks } from "../state.ts";
import { giveWay } from "../yard.ts";
import { Abroad } from "./abroad.ts";
import { Crowd, type View } from "./crowd.ts";
import { floorOf } from "./dust.ts";
import { INSIDE, type SiteSolids, siteSolids } from "./gate.ts";
import { writePlate } from "./plate.ts";
import { doorOf, goesOut, type Put } from "./you.ts";

/** What a player reads when the trap is called inside the fence. */
export const TRAP_INSIDE = "The trap waits outside the fence. Walk out by the gate first.";

/** You on a yard on its site: the figure abroad, the trap, the site's solids, and the country's people round you. */
export class Out {
  readonly abroad: Abroad;
  readonly solids: SiteSolids;
  readonly crowd = new Crowd();
  /** What is done when you come back in through the gate, and whether you were inside the fence at the last frame. */
  readonly #cameIn: () => void;
  #inside: boolean;

  /**
   * You stand at `at` (the page's places) by the yard `yard` on its site in `region`, the country's
   * solid `country` off its plots; `cameIn` is called each time you come back in through the gate.
   */
  constructor(
    region: Region,
    country: Solid,
    yard: () => Yard,
    at: Place,
    ground: YardGround | null = null,
    cameIn: () => void = () => {},
  ) {
    this.solids = siteSolids(yard, country);
    const floor = ground === null ? null : floorOf(ground);
    this.abroad = new Abroad(region, this.solids.you, at, floor, this.solids.trap);
    this.#cameIn = cameIn;
    this.#inside = this.solids.inside(at);
  }

  get figure(): Abroad["figure"] {
    return this.abroad.figure;
  }

  /** Where you are: your feet, or the trap's spot while you drive. */
  get place(): Place {
    return this.abroad.place;
  }

  /** Whether you are going anywhere: walking, or the trap about. */
  get moving(): boolean {
    return this.abroad.figure.moving || this.abroad.trap !== null;
  }

  steer(dx: number, dy: number): void {
    this.abroad.steer(dx, dy);
  }

  halt(): void {
    this.abroad.halt();
  }

  put(at: Place): void {
    this.abroad.put(at);
  }

  /** A tap at a place: gone to on foot; driven to in the trap, but a place inside the fence is driven to only as far as just outside the gate. */
  tap(to: Place): boolean {
    const driving = this.abroad.phase === "riding";
    return this.abroad.tap(driving && this.solids.inside(to) ? this.solids.outside() : to);
  }

  /** Calls the trap, or gets down from it: refused on foot inside the fence (`"inside"`). Gives back whether anything happens. */
  call(): boolean | "inside" {
    const [p, at] = [this.abroad.phase, this.abroad.place];
    // The trap's own rule: where it may not stand, it is not called.
    if ((p === "foot" || p === "going") && this.solids.trap.at(at.x, at.y) === INSIDE) return "inside";
    return this.abroad.call();
  }

  /** A frame of `dt` seconds: you, the trap and the people round you; and where you are, told to the country's room. */
  step(dt: number): void {
    this.abroad.step(dt);
    const inside = this.solids.inside(this.abroad.place);
    if (inside && !this.#inside) this.#cameIn();
    this.#inside = inside;
    countryside()?.around(this.abroad.place);
    this.crowd.step(dt, this.abroad.place);
    if (this.crowd.room) this.abroad.tell(this.crowd.room, dt);
  }

  view(dt: number, most: { readonly w: number; readonly h: number }): Place {
    return this.abroad.view(dt, most);
  }

  draw(put: Put, cx: number, cy: number, seen: (v: number) => number, time: number): void {
    this.abroad.draw(put, cx, cy, seen, time);
  }
}

/** You out of your gate, once you are. */
const here: { out: Out | null } = { out: null };

/** You out of your gate, or nothing: a yard alone, a visit, a review page's own yard, or before the yard has opened. */
export const out = (): Out | null => here.out;

/**
 * You come into your own yard on its site, at the depot's door, wearing your own look and then your
 * own skin, and the page goes into the country's room. Not in a visit, nor on a review page's own
 * yard, nor for a yard alone. Gives back whether you did.
 */
export function goOut(who: { readonly id: string; readonly name: string }, ground: YardGround): boolean {
  const c = countryside();
  if (S.visiting || S.alone || c === null) return false;
  // Back in through the gate, the yard is read again from Leaf before it takes input (`giveWay`), as when
  // its room says it changed: out of the gate, the page is not in that room to hear it.
  const you = new Out(c.region.region, c.solid, () => S.world, doorOf(S.world.land), ground, giveWay);
  you.abroad.body = bake(paintSkin(lookFor(who.name)));
  skinFigure(who.id, (body) => {
    you.abroad.body = body;
  });
  here.out = you;
  goesOut(you);
  you.crowd.room = joinCountry(you.crowd.ears);
  // Leaf's watch, when it comes (the country's room told what one yard's room is told), is joined here: this yard's.
  return true;
}

/** The trap's key or button: calls it, gets down, or says why not. */
export function callTrap(): void {
  const did = here.out?.call() ?? false;
  if (did === "inside") {
    yardSfx.no();
    toolHooks.said(TRAP_INSIDE);
  }
}

/** Lists the people of the country in view among what stands (`put`, the picture's corner at `cx`, `cy`). */
export function drawCrowd(put: Put, view: View, seen: (v: number) => number): void {
  here.out?.crowd.draw(put, view, seen);
}

/** The trap's lantern and those of the people driving in view, in the page's places. */
export function outLights(view: View, emit: (l: Light) => void): void {
  const o = here.out;
  if (o === null) return;
  for (const l of o.abroad.lights(0, 0)) emit(l);
  for (const l of o.crowd.lights(view)) emit({ ...l, x: l.x + view.x, y: l.y + view.y });
}

/**
 * Queues the name plates of the nearest of the country's people in view (`crowd.ts`), as the yard's
 * visitors' are queued (`otherNameplates`), and gives back what they show, for the words' key.
 */
export function crowdNameplates(
  ctx: Ctx,
  view: View,
  z: number,
  px: number,
  pointer: Place | null,
  todo: (() => void)[],
): string {
  const o = here.out;
  if (o === null) return "";
  let key = "";
  for (const pl of o.crowd.plates(view, pointer)) {
    const lift = pl.mode === "trap" ? 32 : 24;
    const [hx, hy] = [Math.round((pl.x - view.x) * z), Math.round((pl.y - view.y - lift) * z) - 2 * px];
    const alpha = Math.round(pl.alpha * 20) / 20;
    key += `|c:${pl.name}|${hx},${hy},${alpha}`;
    todo.push(() => writePlate(ctx, pl.name, hx, hy, alpha, px));
  }
  return key;
}
