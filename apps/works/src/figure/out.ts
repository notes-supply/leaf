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
import { close as closeCard, shown } from "@sequoia-leaf/kit/card.ts";
import { joinCountry } from "@sequoia-leaf/kit/country.ts";
import { keepText, keptText } from "@sequoia-leaf/kit/keep.ts";
import { bake, lookFor, paintSkin, skinFigure } from "@sequoia-leaf/kit/skin.ts";
import type { Ctx } from "@sequoia-leaf/kit/util.ts";
import type { Region } from "@sequoia-leaf/land";

import { gateSign } from "../art/gate-sign.ts";
import { countryside } from "../countryside.ts";
import type { YardGround } from "../ground-source.ts";
import type { Light } from "../lamplight.ts";
import { yardSfx } from "../sound.ts";
import { S, toolHooks } from "../state.ts";
import { giveWay } from "../yard.ts";
import { Abroad } from "./abroad.ts";
import { type Claim, claimsIn } from "./claims.ts";
import { Crowd, type View } from "./crowd.ts";
import { floorOf } from "./dust.ts";
import { HOP } from "./feel.ts";
import { INSIDE, type SiteSolids, siteSolids } from "./gate.ts";
import { writePlate } from "./plate.ts";
import type { Ground } from "./reins.ts";
import { COUNTRY_MOST } from "./route.ts";
import { doorOf, goesOut, type Put } from "./you.ts";

/** How far apart two places are, in pixels. */
const far = (p: Place, q: Place): number => Math.hypot(p.x - q.x, p.y - q.y);
/** How far you go from where a card was opened before it lets go, in pixels: two tiles. */
const CARD_STAYS = 32;

/**
 * Whether the card pinned on the page (`pinned`, the thing it is about; null for none) lets go this
 * frame. Where you stood when it was pinned is the card's own (`held`): kept from the frame it is
 * pinned, for as long as that card is (drawn again as it follows its thing, or refreshed), and gone
 * with it; another card pinned is held from where you stand then. It stays while you stand and look;
 * once you have gone two tiles from there, or the trap moves at all, it closes, so no card rides along
 * covering the screen and taking the next press.
 */
export function lettingGo(
  held: { ref: string | null; at: Place | null },
  pinned: string | null,
  at: Place,
  trapMoves: boolean,
): boolean {
  if (held.ref !== pinned) Object.assign(held, { ref: pinned, at: pinned === null ? null : { x: at.x, y: at.y } });
  return held.at !== null && (trapMoves || far(held.at, at) > CARD_STAYS);
}

/** A walk across the fence goes by the gate where that is at most so many times as far as straight, and so many pixels more; else straight over the fence. */
const BY_GATE = { most: 1.3, spare: 64 } as const;
/** How near your own gate Home walks you, in tiles; further, it calls the trap and drives you. */
export const HOME_WALK = 48;
/** Where the page keeps that you were last out of your gate, on this device. */
const LEFT_OUT = "works.abroad.v1";
/** How far beside a claimed site's gate its sign stands, in pixels. */
const SIGN_BESIDE = 14;

/** What a player reads when the trap is called inside the fence. */
export const TRAP_INSIDE = "The trap waits outside the fence. Walk out by the gate first.";

/** You on a yard on its site: the figure abroad, the trap, the site's solids, and the country's people round you. */
export class Out {
  readonly abroad: Abroad;
  readonly solids: SiteSolids;
  readonly crowd = new Crowd();
  /** The country's plan, for whose site a place is on (`claims.ts`). */
  readonly region: Region;
  /** Your player id, to know your own claim among the room's. */
  who = "";
  /** What is done each time you cross the fence (`outside`, which way), and whether you were inside it at the last frame. */
  readonly #crossed: (outside: boolean) => void;
  #inside: boolean;
  /** Home was pressed far from it, on foot: once you are up in the trap it is driven there. */
  #homeward = false;
  /** The yard, for its land's box: your site. */
  readonly #yard: () => Yard;
  /** The card pinned now, and where you stood when it was pinned (`lettingGo`). */
  readonly #card: { ref: string | null; at: Place | null } = { ref: null, at: null };

  /**
   * You stand at `at` (the page's places) by the yard `yard` on its site in `region`, the country's
   * solid `country` off its plots; `crossed` is called each time you go out by the gate (true) or
   * come back in (false).
   */
  constructor(
    region: Region,
    country: Solid,
    yard: () => Yard,
    at: Place,
    ground: YardGround | null = null,
    crossed: (outside: boolean) => void = () => {},
  ) {
    this.region = region;
    this.#yard = yard;
    this.solids = siteSolids(yard, country);
    const floor = ground === null ? null : floorOf(ground);
    this.abroad = new Abroad(region, this.solids.you, at, floor, this.solids.trap);
    this.abroad.said = (text) => toolHooks.said(text);
    this.#crossed = crossed;
    this.#inside = this.solids.inside(at);
  }

  /** Whether you are out of the gate: outside your yard's fence, on foot or in the trap. */
  get outside(): boolean {
    return !this.#inside;
  }

  /** Whether you are on your site's land (the yard's land is the site's box), inside the fence or out. */
  get onSite(): boolean {
    const [p, { land }] = [this.abroad.place, this.#yard()];
    return p.x >= 0 && p.y >= 0 && p.x < land.w * 16 && p.y < land.h * 16;
  }

  /** How far your own gate is, in tiles. */
  homeTiles(): number {
    const [at, to] = [this.abroad.place, this.solids.outside()];
    return Math.hypot(at.x - to.x, at.y - to.y) / 16;
  }

  /**
   * Takes you back to just outside your own gate: in the trap, driven there by the roads; on foot
   * near it, walked; on foot further than `HOME_WALK` tiles, the trap called and, once you are up,
   * driven there. Gives back how, or null where it does nothing (inside the fence, or while the trap
   * comes or you get up or down).
   */
  home(): "walk" | "drive" | null {
    const [p, to] = [this.abroad.phase, this.solids.outside()];
    if (this.solids.inside(this.abroad.place)) return null;
    if (p === "riding") return this.abroad.tap(to) ? "drive" : null;
    if (p !== "foot" && p !== "going") return null;
    if (this.homeTiles() <= HOME_WALK) return this.abroad.tap(to) ? "walk" : null;
    this.#homeward = this.abroad.call();
    return this.#homeward ? "drive" : null;
  }

  /** The claims you hear: whose each site is, and where its gate is (`claims.ts`). */
  claims(): Claim[] {
    return claimsIn(this.crowd.room?.marks().values() ?? []);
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
    const p = this.abroad.phase;
    if (p === "riding") return this.abroad.tap(this.solids.inside(to) ? this.solids.outside() : to);
    const by = p === "foot" || p === "going" ? this.#byGate(to) : null;
    return by === null ? this.abroad.tap(to) : this.abroad.figure.goAlong(this.solids.you, by, COUNTRY_MOST);
  }

  /**
   * The stops of a walk across the fence by the gate, where that is not far out of the way
   * (`BY_GATE`); null for a walk that does not cross it, or one that goes straight over it with a hop.
   * The stretch outside the fence (after the gate going out, before it coming in) is found as every
   * walk out here is (`Abroad.footWay`): over a river, by the lanes and the bridge.
   */
  #byGate(to: Place): Place[] | null {
    const from = this.abroad.place;
    const fromIn = this.solids.inside(from);
    if (fromIn === this.solids.inside(to)) return null;
    const porch = this.solids.outside();
    const sill = { x: porch.x, y: porch.y - 24 };
    const [a, b] = fromIn ? [sill, porch] : [porch, sill];
    const via = far(from, a) + far(a, b) + far(b, to);
    if (via > far(from, to) * BY_GATE.most + BY_GATE.spare) return null;
    return fromIn ? [sill, porch, ...this.abroad.footWay(porch, to)] : [...this.abroad.footWay(from, porch), sill, to];
  }

  /**
   * Over the fence anywhere but the gate, on foot, one hop, its top over the fence: it starts half a
   * hop before, once where the figure will be by then lies across the fence from where it is.
   */
  #hopOver(inside: boolean): void {
    const f = this.abroad.figure;
    if (this.abroad.phase !== "foot" || f.hopping || !f.moving) return;
    const soon = f.ahead(HOP.seconds / 2);
    if (this.solids.inside(soon) !== inside && !this.#inGate(soon) && !this.#inGate(this.abroad.place)) f.hop();
  }

  /** Whether a place is in the gate: on its porch or the tile just inside it, where a person goes through without a hop. */
  #inGate(p: Place): boolean {
    const porch = this.solids.outside();
    return Math.abs(p.x - porch.x) <= 8 && p.y >= porch.y - 32 && p.y < porch.y;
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
    if (inside !== this.#inside) {
      this.#crossed(!inside);
      // Over the fence anywhere but the gate, on foot, with the figure's hop (`#hopOver`); one it did not see coming, as it lands.
      if (this.abroad.phase === "foot" && !this.#inGate(this.abroad.place)) this.abroad.figure.hop();
    }
    this.#hopOver(inside);
    this.#inside = inside;
    if (this.#homeward && this.abroad.phase === "riding") {
      this.#homeward = false;
      this.abroad.tap(this.solids.outside());
    }
    const t = this.abroad.trap;
    const card = shown();
    if (lettingGo(this.#card, card?.pinned ? card.ref : null, this.abroad.place, t !== null && t.speed > 0))
      closeCard();
    outHooks.stepped();
    this.crowd.step(dt, this.abroad.place);
    if (this.crowd.room) this.abroad.tell(this.crowd.room, dt);
  }

  get drawn(): Place {
    return this.abroad.drawn;
  }

  get ground(): Ground | null {
    return this.abroad.ground;
  }

  view(most: { readonly w: number; readonly h: number }): Place {
    return this.abroad.view(most);
  }

  draw(put: Put, cx: number, cy: number, seen: (v: number) => number, time: number): void {
    this.abroad.draw(put, cx, cy, seen, time);
  }
}

/** You out of your gate, once you are. */
const here: { out: Out | null } = { out: null };

/** You out of your gate, or nothing: a yard alone, a visit, a review page's own yard, or before the yard has opened. */
export const out = (): Out | null => here.out;

/** Whether you are outside your yard's fence just now: the yard's own interface steps back (`ui/abroad.ts`). */
export const outside = (): boolean => here.out?.outside ?? false;

/**
 * You come into your own yard on its site, at the depot's door, wearing your own look and then your
 * own skin, and the page goes into the country's room. Not in a visit, nor on a review page's own
 * yard, nor for a yard alone. Gives back whether you did.
 */
export function goOut(who: { readonly id: string; readonly name: string }, ground: YardGround): boolean {
  const c = countryside();
  if (S.visiting || S.alone || c === null) return false;
  const you = new Out(c.region.region, c.solid, () => S.world, doorOf(S.world.land), ground, onCrossed);
  you.who = who.id;
  // Left out in the country, the page opens just outside your own gate (`LEFT_OUT`).
  if (keptText(LEFT_OUT) === "out") you.put(you.solids.outside());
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

/** What the rest of the page does as you cross the fence, and each frame you are out (`ui/abroad.ts`: the interface changes, and the bar says how you go). */
export const outHooks: { crossed: (outside: boolean) => void; stepped: () => void } = {
  crossed: () => {},
  stepped: () => {},
};

/**
 * As you cross the fence: coming back in, the yard is read again from Leaf before it takes input
 * (`giveWay`), as when its room says it changed (out of the gate, the page is not in that room to hear
 * it); and the page keeps which side you were last on.
 */
function onCrossed(away: boolean): void {
  if (!away) giveWay();
  keepText(LEFT_OUT, away ? "out" : null);
  outHooks.crossed(away);
}

/** Lists the sign at each claimed gate in view among what stands (`put`, the frame's corner at the view's): whose yard it is. */
export function drawSigns(put: Put, view: View): void {
  for (const c of here.out?.claims() ?? []) {
    if (c.name === null) continue;
    const [x, y] = [Math.round(c.gate.x) + SIGN_BESIDE - view.x, Math.round(c.gate.y) + 4 - view.y];
    if (x < -120 || x > view.w + 120 || y < -8 || y > view.h + 30) continue;
    const s = gateSign(c.name);
    put(s.c, x - s.ax, y - s.ay, c.gate.y + 4);
  }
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
