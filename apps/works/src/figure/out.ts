import { playerId, visitRoom } from "@sequoia-leaf/core";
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
 * A member with no yard here (`wander.ts`) is out of every fence, on a yard with no land: Home takes
 * them to Guild Town's gate on the capital's square (`square.ts`), and walking on into its doorway, on
 * foot, takes anybody back to the town. Opened by that gate (`?at=square`), the page stands you in
 * front of it. When the page's places move (a home taken where you stand, `origin.ts`), you stay where
 * you are in the country, on foot.
 *
 * A yard alone, a visit and a review page's own yard are walked as before (`you.ts`): none of this
 * is made for them.
 */
import { NONE, type Place, type Solid, type Yard } from "@sequoia-leaf/factory";
import { close as closeCard, shown } from "@sequoia-leaf/kit/card.ts";
import { type CountryEars, joinCountry } from "@sequoia-leaf/kit/country.ts";
import { keepText, keptText } from "@sequoia-leaf/kit/keep.ts";
import { bake, lookFor, paintSkin, skinFigure } from "@sequoia-leaf/kit/skin.ts";
import type { Region } from "@sequoia-leaf/land";

import { Carts } from "../carts/carts.ts";
import { ownNow, stepCarts } from "../carts/step.ts";
import { countryside } from "../countryside.ts";
import type { YardGround } from "../ground-source.ts";
import type { Light } from "../lamplight.ts";
import { onMove } from "../origin.ts";
import { S, toolHooks } from "../state.ts";
import { stillsBeside } from "../stills/drawn.ts";
import { walkedIn } from "../stills/watched.ts";
import { giveWay, hearDid } from "../yard.ts";
import { homeAt } from "../yours.ts";
import { drivenRoad } from "../zoom.ts";
import { Abroad } from "./abroad.ts";
import { ALL_LAND, type LandAsk, type Search } from "./asking.ts";
import { type Claim, claimsIn, whoseAt } from "./claims.ts";
import { Crowd } from "./crowd.ts";
import { floorOf } from "./dust.ts";
import { HOP } from "./feel.ts";
import { drawThrough, headMark, markOver } from "./found.ts";
import { type Beside, INSIDE, outsideGate, type SiteSolids, siteSolids } from "./gate.ts";
import type { Ground } from "./reins.ts";
import { COUNTRY_MOST } from "./route.ts";
import { inDoorway, type TownGate, townGate } from "./square.ts";
import { Trip } from "./trip.ts";
import { known } from "./walker.ts";
import { doorOf, goesOut, type Put } from "./you.ts";

/** How far apart two places are, in pixels. */
const far = (p: Place, q: Place): number => Math.hypot(p.x - q.x, p.y - q.y);
/** Whether you walk as on foot: on foot, or with the trap waiting for you (no obligation: all you do on foot you do then). */
const onFoot = (p: Abroad["phase"]): boolean => p === "foot" || p === "waiting";
/** Whether you go about on foot: on foot, the trap waiting for you, or the trap going. */
const walking = (p: Abroad["phase"]): boolean => onFoot(p) || p === "going";
/** What a player reads when a trap called inside a fence has nowhere by the gate to wait that they can walk to. */
export const NO_ROOM = "There is nowhere by this gate the trap can wait that you can walk to.";
/** How far over the feet a figure's head is, on foot and up in the trap, in art pixels: where the mark over it stands. */
const [FIGURE_HEAD, TRAP_HEAD] = [22, 30];
/** How far short of where a press sent you a walk may stop without a word, in pixels: a tile and a half. */
const SHORT = 24;
/** What is said of a place where you cannot stand, as `Solid.at` names it. */
const SHORT_WHY: Readonly<Record<string, string>> = {
  water: "That's water.",
  "in-the-way": "Something stands there.",
  edge: "That's the edge of the country.",
};

/** What is said as a walk stops short of where a press sent it: that, and what is there (`why`, `Solid.at`'s) where it says. */
export function shortWords(why: string | null): string {
  const there = why === null ? undefined : SHORT_WHY[why];
  return there === undefined ? "You can't get any nearer." : `You can't get any nearer. ${there}`;
}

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
/** How far inside the gate its sill is, from just outside it, in pixels; and how near the trap waits to the gate of the yard you stand in for you to walk out to it by that gate. */
const SILL = 24;
const GATE_NEAR = 48;
/** How near your own gate Home walks you, in tiles; further, it calls the trap and drives you. */
export const HOME_WALK = 48;
/**
 * What Home, or a place's way there, does from where you are (`Out.wayTo`): walks you, drives you, or
 * nothing: inside your own fence, while the trap comes, as you get up or down, or inside a fence the
 * trap cannot come to.
 */
export type HomeWay = "walk" | "drive" | "inside" | "coming" | "up" | "down" | "fenced";
/** Where the page keeps that you were last out of your gate, on this device. */
const LEFT_OUT = "works.abroad.v1";

/** Whether you were left out in the country when the page was last open (`LEFT_OUT`): a page opened so opens out there, the country's first view. */
export const leftOut = (): boolean => keptText(LEFT_OUT) === "out";

/** What a player reads when the trap is called inside a fence (`gate`: whose, "your gate", "Quillon's gate"): it waits there. */
export const trapWaits = (gate: string): string => `The trap waits at ${gate}.`;
/** What the yard's line says as the trap is sent away (a press while it waits for you: the V key, a trap button). */
export const SENT_AWAY = "The trap goes.";
/** The hall round its door, from the door's middle at its foot, in pixels: a tap on it is a walk into its doorway. */
const HALL = { half: 24, up: 44 } as const;

/** Whether a place is on Guild Town's hall, as it is drawn round its door: a tap there walks you in. */
const onHall = (g: TownGate, p: Place): boolean =>
  Math.abs(p.x - g.door.x) <= HALL.half && p.y >= g.door.y - HALL.up && p.y < g.door.y;

/** You on a yard on its site: the figure abroad, the trap, the site's solids, and the country's people round you. */
export class Out {
  readonly abroad: Abroad;
  readonly solids: SiteSolids;
  readonly crowd = new Crowd();
  /** The carts on the roads round you (`carts/`). */
  readonly carts: Carts;
  /** How far is left of a drive to a place you chose (`trip.ts`). */
  readonly trip = new Trip();
  /** The country's plan, for whose site a place is on (`claims.ts`). */
  readonly region: Region;
  /** Your player id, to know your own claim among the room's; and your name, for your own routes' carts. */
  who = "";
  whoName: string | null = null;
  /** What is done each time you cross the fence (`outside`, which way), and whether you were inside it at the last frame. */
  readonly #crossed: (outside: boolean) => void;
  #inside: boolean;
  /** Home, or another of your places, was pressed far from it on foot: once you are up in the trap it is driven there. */
  #homeward: Place | null = null;
  /** The yard, for its land's box: your site. */
  readonly #yard: () => Yard;
  /**
   * Where a press last sent you, until your way runs out (`step`): forgotten as the walk is called off
   * (the keys, the menu or the window, the trap, Home, a jump, another press).
   */
  #sent: Place | null = null;
  /** The gate the trap waits at for you, in words (`call`). */
  #waitsAt: string | null = null;
  /** The card pinned now, and where you stood when it was pinned (`lettingGo`). */
  readonly #card: { ref: string | null; at: Place | null } = { ref: null, at: null };
  /** With no yard here (`wander.ts`): Home takes you to Guild Town's gate, not your own. */
  yardless = false;
  /** Whether the keys push you north (into a door in front of you), and whether a tap sent you into Guild Town's doorway. */
  #pushing = false;
  #toDoor = false;
  /** Whether you have gone back into the town by its gate: once. */
  #left = false;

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
    beside: () => readonly Beside[] = () => [],
    land: LandAsk = ALL_LAND,
  ) {
    this.region = region;
    this.carts = new Carts(region);
    this.#yard = yard;
    this.solids = siteSolids(yard, country, beside);
    const floor = ground === null ? null : floorOf(ground);
    this.abroad = new Abroad(region, this.solids.you, at, floor, this.solids.trap, land);
    this.abroad.roadHold = () => drivenRoad.atRung;
    // A drive that cannot go on says so in the trap's own words (`trap.ts`), where a walk says it (`#stopped`).
    this.abroad.said = (text) => outHooks.short(this.abroad.drawn, text);
    this.#crossed = crossed;
    this.#inside = this.solids.inside(at);
  }

  /** Whether you are out of the gate: outside your yard's fence, on foot or in the trap. */
  get outside(): boolean {
    return !this.#inside;
  }

  /**
   * Whether you stand at rest on foot, the trap nowhere and not being called, standing (no walk going
   * or being found, no keys steering, stopped): where you come to stand in a yard, and where the
   * page's places may move under you (`yours.ts`, `moved`) with nothing of a walk or a drive to keep.
   */
  get atRest(): boolean {
    const a = this.abroad;
    return a.phase === "foot" && a.trap === null && !a.calling && a.figure.standing;
  }

  /**
   * Whether you are on your site's land, inside the fence or out: on one of its plots. A site's box is
   * more than its land (`NONE` round its outline), and a neighbour's box may lie over it there.
   */
  get onSite(): boolean {
    const [p, { land }] = [this.abroad.place, this.#yard()];
    const [tx, ty] = [Math.floor(p.x / 16), Math.floor(p.y / 16)];
    return tx >= 0 && ty >= 0 && tx < land.w && ty < land.h && (land.plot[ty * land.w + tx] ?? NONE) !== NONE;
  }

  /** Where Home takes you: just outside your home's gate, wherever you stand (`homeAt`); with no yard here, in front of Guild Town's gate. */
  homeAt(): Place {
    const g = this.yardless ? townGate(this.region) : null;
    if (g !== null) return g.stand;
    // The yard that runs, or, in one of your outposts, its home where it lies on the page.
    const y = this.#yard();
    const [at, door] = [y.home === null ? { x: 0, y: 0 } : homeAt(), outsideGate(y.home ?? y)];
    return { x: at.x + door.x, y: at.y + door.y };
  }

  /** How far where Home takes you is, in tiles. */
  homeTiles(): number {
    const [at, to] = [this.abroad.place, this.homeAt()];
    return Math.hypot(at.x - to.x, at.y - to.y) / 16;
  }

  /**
   * Takes you back to just outside your own gate (with no yard here, Guild Town's), or another of your
   * places (`to`, the page's pixels: an outpost's gate): in the trap, driven there by the roads; on
   * foot near it, walked; on foot further than `HOME_WALK` tiles, the trap called (inside a neighbour's
   * fence, to their gate, and walked out to: `call`) and, once you are up, driven there. `tiles`, how
   * far it is by road (`roadTiles`), is how far is left as you go (`trip`). Gives back how, or null
   * where it does nothing (inside your own fence, or while the trap comes or you get up or down).
   */
  home(to: Place = this.homeAt(), tiles: number | null = null, name: string | null = null): "walk" | "drive" | null {
    const how = this.#goHome(to);
    if (how === null || tiles === null) this.trip.end();
    else this.trip.start(tiles, this.abroad.place, name);
    return how;
  }

  /**
   * What `home` does from where you are now, sent to `to`: walked there, driven there, or nothing, and
   * why (`HomeWay`). The one rule: `home` follows it, and a button that goes there says it.
   */
  wayTo(to: Place): HomeWay {
    const [p, at] = [this.abroad.phase, this.abroad.place];
    // Inside your fence a place beyond the walk out of your gate is driven to: the trap is called to your
    // gate with the place, and once you are up it drives you there (the owner's call, 12-08). Nearer, you walk out.
    if (this.solids.inside(at)) {
      const gate = this.solids.outside();
      return Math.hypot(gate.x - to.x, gate.y - to.y) / 16 <= HOME_WALK ? "inside" : "drive";
    }
    if (p === "riding") return this.abroad.drawingUp ? "down" : "drive";
    if (p === "coming" || p === "up" || p === "down") return p;
    // The trap waiting for you (at the gate of the yard you stand in): you walk to it, and once up it drives you there.
    if (p === "waiting") return this.abroad.waitsAt === null ? "coming" : "drive";
    if (Math.hypot(at.x - to.x, at.y - to.y) / 16 <= HOME_WALK) return "walk";
    // Inside a neighbour's fence the trap is called to its gate; a fence with none, it cannot come.
    return this.solids.trap.at(at.x, at.y) === INSIDE && this.solids.gateFor(at) === null ? "fenced" : "drive";
  }

  #goHome(to: Place): "walk" | "drive" | null {
    this.#sent = null;
    this.#toDoor = false;
    const how = this.wayTo(to);
    if (how !== "walk" && how !== "drive") return null;
    const p = this.abroad.phase;
    if (p === "riding") return this.abroad.tap(to) ? "drive" : null;
    if (p === "waiting") this.#homeward = this.#toTrap() ? to : null;
    else if (how === "walk") return this.abroad.tap(to) ? "walk" : null;
    else this.#homeward = this.call() === false ? null : to;
    return this.#homeward === null ? null : "drive";
  }

  /**
   * Up in the trap that was to drive you on (Home, or a place you chose), it sets off there; the trap
   * gone without you (sent away, or walked away from), where it was to drive you is forgotten.
   */
  #onward(): void {
    if (this.#homeward === null) return;
    // Gone, the trap forgets where it was to drive you; still being placed at a gate, it has not come yet.
    if (this.abroad.trap === null && !this.abroad.calling) this.#forget();
    else if (this.abroad.phase === "riding") {
      this.abroad.tap(this.#homeward);
      this.#homeward = null;
    }
  }

  /** Where the trap was to drive you, and how far was left, forgotten. */
  #forget(): void {
    this.#homeward = null;
    this.trip.end();
  }

  /** Whether the trap, once you are up, drives you on to a place you chose (Home, or one of your places). */
  get drivesOn(): boolean {
    return this.#homeward !== null;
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

  /** The keys walk you or drive the trap: a walk asked for is called off by them. `presses`: how many times a walking key has gone down. */
  steer(dx: number, dy: number, presses?: number): void {
    if (dx !== 0 || dy !== 0) [this.#sent, this.#toDoor] = [null, false];
    if (dx !== 0 || dy !== 0) this.trip.end();
    this.#pushing = dy < 0;
    this.abroad.steer(dx, dy, 0, presses);
  }

  /** You stop where you are (the menu came up, the window lost the focus): a walk called off, not one that failed. */
  halt(): void {
    [this.#sent, this.#toDoor, this.#pushing] = [null, false, false];
    this.abroad.halt();
  }

  put(at: Place): void {
    [this.#sent, this.#toDoor] = [null, false];
    this.abroad.put(at);
  }

  /** The page's places moved by (`dx`, `dy`) (another yard runs, `origin.ts`): you stay where you are in the country, on foot, the trap gone. */
  moved(dx: number, dy: number): void {
    const at = this.abroad.place;
    const card = this.#card.at;
    this.put({ x: at.x + dx, y: at.y + dy });
    this.trip.moved(dx, dy);
    if (card !== null) this.#card.at = { x: card.x + dx, y: card.y + dy };
  }

  /**
   * A tap at a place: gone to on foot; driven to in the trap, but a place inside the fence is driven to
   * only as far as just outside the gate. On foot, a tap on Guild Town's hall walks you into its doorway.
   */
  tap(to: Place): boolean {
    this.trip.end();
    const p = this.abroad.phase;
    const riding = p === "riding";
    const gate = townGate(this.region);
    this.#toDoor = !riding && gate !== null && onHall(gate, to);
    if (this.#toDoor && gate !== null) to = { x: gate.door.x, y: gate.door.y + 2 };
    const end = riding && this.solids.inside(to) ? this.solids.outside() : to;
    const by = walking(p) ? this.#byGate(to) : null;
    const goes =
      riding || by === null ? this.abroad.tap(end) : this.abroad.walk(this.solids.you, by, COUNTRY_MOST, end);
    // A place there is no going nearer to says so, once you stop (`step`).
    this.#sent = { x: end.x, y: end.y };
    if (!goes) this.#stopped();
    return goes;
  }

  /**
   * You have stopped: on foot, short of where a press sent you, it is said, with what is there where
   * that is why. Up in the trap the trap says it, in its own words, as its plan cannot go on.
   */
  #stopped(): void {
    const sent = this.#sent;
    this.#sent = null;
    if (sent === null || this.abroad.phase === "riding" || far(sent, this.place) <= SHORT) return;
    outHooks.short(this.abroad.drawn, shortWords(this.solids.you.at(sent.x, sent.y)));
  }

  /**
   * The stops of a walk across the fence by the gate, where that is not far out of the way
   * (`BY_GATE`); null for a walk that does not cross it, or one that goes straight over it with a hop.
   * The stretch outside the fence (after the gate going out, before it coming in) is found as every
   * walk out here is (`Abroad.footStops`), off the frame: over a river, by the lanes and the bridge.
   */
  #byGate(to: Place): Search<readonly Place[]> | null {
    const from = this.abroad.place;
    const fromIn = this.solids.inside(from);
    if (fromIn === this.solids.inside(to)) return null;
    const porch = this.solids.outside();
    const sill = { x: porch.x, y: porch.y - SILL };
    const [a, b] = fromIn ? [sill, porch] : [porch, sill];
    const via = far(from, a) + far(a, b) + far(b, to);
    if (via > far(from, to) * BY_GATE.most + BY_GATE.spare) return null;
    const abroad = this.abroad;
    return (function* (): Search<readonly Place[]> {
      return fromIn
        ? [sill, porch, ...(yield* abroad.footStops(porch, to))]
        : [...(yield* abroad.footStops(from, porch)), sill, to];
    })();
  }

  /**
   * Over the fence anywhere but the gate, on foot, one hop, its top over the fence: it starts half a
   * hop before, once where the figure will be by then lies across the fence from where it is.
   */
  #hopOver(inside: boolean): void {
    const f = this.abroad.figure;
    if (!onFoot(this.abroad.phase) || f.hopping || !f.moving) return;
    const soon = f.ahead(HOP.seconds / 2);
    if (this.solids.inside(soon) !== inside && !this.#inGate(soon) && !this.#inGate(this.abroad.place)) f.hop();
  }

  /** Whether a place is in the gate: on its porch or the tile just inside it, where a person goes through without a hop. */
  #inGate(p: Place): boolean {
    const porch = this.solids.outside();
    return Math.abs(p.x - porch.x) <= 8 && p.y >= porch.y - 32 && p.y < porch.y;
  }

  /**
   * Calls the trap, or gets down from it. On foot inside a fence, yours or a neighbour's, where by its
   * own rule a trap may not come, it is called to just outside that yard's gate, where it waits (where
   * you can walk to it, else nowhere: `NO_ROOM`), and you walk out to it by the gate and get up
   * (`"gate"`). While it waits, this sends it away. Gives back whether anything happens.
   */
  call(): boolean | "gate" {
    const [p, at] = [this.abroad.phase, this.abroad.place];
    this.#sent = null;
    if (p === "waiting") {
      // Sent away, it forgets where it was to drive you (a place you chose: `home`); said, as its coming is.
      this.#forget();
      const gone = this.abroad.sendAway();
      if (gone) toolHooks.said(SENT_AWAY);
      return gone;
    }
    if ((p === "foot" || p === "going") && this.solids.trap.at(at.x, at.y) === INSIDE) {
      const gate = this.solids.gateFor(at);
      if (gate === null) return false;
      // Where it waits is looked for off the frame: once found, it is said and you walk out to it.
      const found = (): void => {
        this.#waitsAt = this.gateName(gate);
        this.#toTrap();
        toolHooks.said(trapWaits(this.#waitsAt ?? "the gate"));
      };
      return this.abroad.callTo(gate.porch, found, () => this.abroad.said(NO_ROOM)) ? "gate" : false;
    }
    return this.abroad.call();
  }

  /** Where the trap waits for you, in words ("your gate", "Quillon's gate"); null unless it waits. */
  get trapWaitsAt(): string | null {
    return this.abroad.waitsAt === null ? null : this.#waitsAt;
  }

  /**
   * The gate a trap called from where you stand would wait at, in words: "your gate", "Quillon's
   * gate", "the gate" (a home nobody's name is known for); null outside every fence (`gate`: the one
   * found, else the one you stand inside).
   */
  gateName(gate = this.solids.gateFor(this.abroad.place)): string | null {
    if (gate === null) return null;
    if (gate.own) return "your gate";
    // Whose site the gate stands on (a claim's own gate is where the site meets a lane, not the yard's).
    const name = whoseAt(this.region, this.claims(), gate.porch)?.claim.name ?? null;
    return name === null ? "the gate" : `${name}'s gate`;
  }

  /**
   * You walk to the trap waiting for you, to where it stands: out by the gate of the yard you stand in
   * where it waits by that gate and the gate is open ground, else by the walk out here (`footWay`).
   */
  #toTrap(): boolean {
    const to = this.abroad.waitsAt;
    if (to === null) return false;
    const from = this.abroad.place;
    const gate = this.solids.gateFor(from);
    const sill = gate && { x: gate.porch.x, y: gate.porch.y - SILL };
    const you = this.solids.you;
    const byGate =
      gate !== null &&
      sill !== null &&
      far(gate.porch, to) <= GATE_NEAR &&
      you.at(sill.x, sill.y) === null &&
      you.at(gate.porch.x, gate.porch.y) === null;
    const stops = byGate ? known([sill, gate.porch, to]) : this.abroad.footStops(from, to);
    this.#sent = { x: to.x, y: to.y };
    return this.abroad.walk(this.solids.you, stops, COUNTRY_MOST, to);
  }

  /** A frame of `dt` seconds: you, the trap and the people round you; and where you are, told to the country's room. */
  step(dt: number): void {
    this.abroad.step(dt);
    const inside = this.solids.inside(this.abroad.place);
    if (inside !== this.#inside) {
      this.#crossed(!inside);
      // Over the fence anywhere but the gate, on foot, with the figure's hop (`#hopOver`); one it did not see coming, as it lands.
      if (onFoot(this.abroad.phase) && !this.#inGate(this.abroad.place)) this.abroad.figure.hop();
    }
    this.#hopOver(inside);
    this.#inside = inside;
    this.#onward();
    const t = this.abroad.trap;
    this.#intoTown();
    // A walk asked for whose way has run out short of where it was sent says so, and why where it can;
    // a frame that made no progress on a way still walked is not one.
    if (this.abroad.phase === "riding" || !this.abroad.figure.going) this.#stopped();
    const card = shown();
    // A card lets go as you move; the map's (a place's) is not the walk's, and nothing you do moving lets it go.
    const pinned = card?.pinned && !outHooks.mapCard(card.ref) ? card.ref : null;
    if (lettingGo(this.#card, pinned, this.abroad.place, t !== null && t.speed > 0)) closeCard();
    outHooks.stepped();
    this.crowd.step(dt, this.abroad.place);
    const driving = this.abroad.phase === "riding" ? this.abroad.trap : null;
    this.trip.step(this.abroad.place, driving?.wayLeft ?? null);
    // Your routes from your home (the state's, never the yard you stand in) and its site's number.
    stepCarts(this.carts, dt, this.abroad.place, ownNow({ player: this.who, name: this.whoName }));
    if (this.crowd.room) this.abroad.tell(this.crowd.room, dt);
  }

  /**
   * On foot in Guild Town's doorway, walking on into it (the keys pushing north, or a tap on the hall
   * that brought you there): back to the town, by its gate (`outHooks.toTown`), once.
   */
  #intoTown(): void {
    const p = this.abroad.phase;
    if (this.#left || !walking(p)) return;
    const g = townGate(this.region);
    if (g === null || !inDoorway(g, this.abroad.place)) return;
    if (!this.#pushing && !(this.#toDoor && !this.abroad.figure.going)) return;
    this.#left = true;
    this.#sent = null;
    this.abroad.halt();
    outHooks.toTown();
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

  /**
   * Draws you among what stands, and again over all of it, a little see-through, with a mark over your
   * head far out (`found.ts`): each through the one rounding that puts you on the screen's grid (`seen`).
   */
  draw(put: Put, cx: number, cy: number, seen: (v: number) => number, time: number): void {
    this.abroad.draw(put, cx, cy, seen, time);
    drawThrough(put, (again) => this.abroad.draw(again, cx, cy, seen, time));
    const k = headMark(S.view);
    const head = this.#head();
    if (k > 0) markOver(put, seen(head.x) - cx, seen(head.y) - cy, this.abroad.place.y, k);
  }

  /** The top of your head, or of yours up in the trap, where it is drawn this frame (the page's pixels): where the mark over it stands. */
  #head(): Place {
    const at = this.abroad.drawn;
    const riding = this.abroad.phase === "riding" && this.abroad.trap !== null;
    return { x: at.x, y: at.y - (riding ? TRAP_HEAD : this.abroad.figure.lift + FIGURE_HEAD) };
  }

  /** The lights you carry: the trap's lantern while it is about, and the mark over your head where it shows, through the dusk. */
  lights(): Light[] {
    const own = this.abroad.lights(0, 0);
    const k = headMark(S.view);
    if (k === 0) return own;
    const head = this.#head();
    return [...own, { x: head.x, y: head.y - 4 * k, r: 6 * k, power: 1, reach: false }];
  }
}

/** You out of your gate, once you are. */
const here: { out: Out | null } = { out: null };

/** You out of your gate, or nothing: a yard alone, a visit, a review page's own yard, or before the yard has opened. */
export const out = (): Out | null => here.out;
/** Where you stand at rest on foot, the trap nowhere (`Out.atRest`), in the page's pixels; null while you go, or are not out. */
export const restingAt = (): Place | null => (here.out?.atRest === true ? here.out.place : null);

/** Whether you are outside your yard's fence just now: the yard's own interface steps back (`ui/abroad.ts`). */
export const outside = (): boolean => here.out?.outside ?? false;

/**
 * You come into your own yard on its site, at the depot's door, wearing your own look and then your
 * own skin, and the page goes into the country's room. Not in a visit, nor on a review page's own
 * yard, nor for a yard alone. Gives back whether you did. Come out of Guild Town by its gate
 * (`square`), you stand in front of it on the capital's square instead; with no yard here (`yardless`,
 * `wander.ts`), you are there with no yard of yours, out of every fence.
 */
export function goOut(
  who: { readonly id: string; readonly name: string },
  ground: YardGround,
  by: { readonly square: boolean; readonly yardless: boolean } = { square: false, yardless: false },
): boolean {
  const c = countryside();
  if (S.visiting || S.alone || c === null) return false;
  const gate = by.square ? townGate(c.region.region) : null;
  const at = by.yardless && gate !== null ? gate.stand : doorOf(S.world.land);
  const you = new Out(c.region.region, c.solid, () => S.world, at, ground, onCrossed, stillsBeside, c.solid);
  you.who = who.id;
  you.whoName = who.name;
  you.yardless = by.yardless;
  // Out of the town's gate, in front of it; else, left out in the country, just outside your own gate (`LEFT_OUT`).
  if (gate !== null && !by.yardless) you.put(gate.stand);
  else if (gate === null && keptText(LEFT_OUT) === "out") you.put(you.solids.outside());
  // With no yard here you are out of every fence from the first: the yard's interface is not there.
  if (by.yardless) outHooks.crossed(true);
  onMove((dx, dy) => you.moved(dx, dy));
  c.region.came(() => you.carts.came());
  // A route's leg in view toward a town the page does not hold yet: that town's part asked for, its carts drawn once it comes.
  you.carts.wantTown = (town) => c.region.wantTown(town);
  // A drive's far town not held yet: its part asked for, the way on planned as it comes.
  you.abroad.wantTown = (town) => c.region.wantTown(town);
  you.abroad.body = bake(paintSkin(lookFor(who.name)));
  skinFigure(who.id, (body) => {
    you.abroad.body = body;
  });
  here.out = you;
  goesOut(you);
  // The country's room, which also tells the page what the yard's own room is told (Leaf's watch): a
  // batch from another page of yours, a home moved; and once it watches, the yard is read again.
  const own = visitRoom("works", playerId(who.id));
  you.crowd.room = joinCountry({ ...you.crowd.ears, ...watchEars(own) });
  you.crowd.room.watch(own);
  return true;
}

/**
 * What the watched room tells, heard by Leaf's watch from the country's room (`goOut`), each batch
 * given to the room it names and to nobody else. Your own yard's (`own`, your visit's room): a batch,
 * a home moved; and once Leaf watches it, the yard is read again. Or, inside a neighbour's yard
 * (`stills/watched.ts`): their batches, Leaf's word that it watches theirs, and that it changed, each
 * taken or let go as the watch's state has it (`MOVES`). A batch for a room no longer watched (told
 * before Leaf's word that it watches another) is nobody's. `ownDid` hears your own yard's batches (`hearDid`).
 */
export const watchEars = (
  own: string,
  ownDid: typeof hearDid = hearDid,
): Pick<CountryEars, "did" | "changed" | "watching"> => ({
  did: (rev, did, answer, ids, room) => {
    const w = walkedIn.now;
    if (w && room === w.room) w.did(rev, did, answer, performance.now());
    else if (room === own) ownDid(rev, did, answer, ids);
  },
  changed: (rev, room) => {
    const w = walkedIn.now;
    if (w && room === w.room) w.changed(rev, performance.now());
    else if (room === own) giveWay();
  },
  watching: (room) => {
    const w = walkedIn.now;
    if (w && room === w.room) w.word(performance.now());
    else if (room === own) giveWay();
  },
});

/** What the rest of the page does as you cross the fence, and each frame you are out (`ui/abroad.ts`: the interface changes, and the bar says how you go). */
export const outHooks: {
  crossed: (outside: boolean) => void;
  stepped: () => void;
  /** A walk or a drive stopped short of where a press sent it, at a place (the page's pixels): what to say. */
  short: (at: Place, words: string) => void;
  /** You walked on into Guild Town's doorway: back to the town, by its gate. */
  toTown: () => void;
  /** Whether a card pinned (by what it is about) is the map's, not the walk's: a place's (`ui/place-card.ts`), which no moving of yours lets go. */
  mapCard: (ref: string) => boolean;
} = {
  crossed: () => {},
  stepped: () => {},
  short: () => {},
  toTown: () => {},
  mapCard: () => false,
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

/**
 * The trap's key or button: calls it (inside a fence, to its gate, and says so: in the dock, inside
 * your own fence; out of your gate the trap's button says it, `ui/abroad.ts`), gets down, or walks you
 * to it where it waits.
 */
export function callTrap(): void {
  // Called to a gate, where it waits is said once it is found (`call`).
  here.out?.call();
}
