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
import type { Ctx } from "@sequoia-leaf/kit/util.ts";
import type { Region } from "@sequoia-leaf/land";

import { gateSign } from "../art/gate-sign.ts";
import { countryside } from "../countryside.ts";
import type { YardGround } from "../ground-source.ts";
import type { Light } from "../lamplight.ts";
import { onMove } from "../origin.ts";
import { yardSfx } from "../sound.ts";
import { S, toolHooks } from "../state.ts";
import { stillsBeside } from "../stills/drawn.ts";
import { walkedIn } from "../stills/watched.ts";
import { giveWay, hearDid } from "../yard.ts";
import { Abroad } from "./abroad.ts";
import { type Claim, claimsIn } from "./claims.ts";
import { Crowd, type View } from "./crowd.ts";
import { floorOf } from "./dust.ts";
import { HOP } from "./feel.ts";
import { drawThrough, headMark, markOver } from "./found.ts";
import { type Beside, INSIDE, type SiteSolids, siteSolids } from "./gate.ts";
import { writePlate } from "./plate.ts";
import type { Ground } from "./reins.ts";
import { COUNTRY_MOST } from "./route.ts";
import { inDoorway, type TownGate, townGate } from "./square.ts";
import { doorOf, goesOut, type Put } from "./you.ts";

/** How far apart two places are, in pixels. */
const far = (p: Place, q: Place): number => Math.hypot(p.x - q.x, p.y - q.y);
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
/** How near your own gate Home walks you, in tiles; further, it calls the trap and drives you. */
export const HOME_WALK = 48;
/** Where the page keeps that you were last out of your gate, on this device. */
const LEFT_OUT = "works.abroad.v1";
/** How far beside a claimed site's gate its sign stands, in pixels. */
const SIGN_BESIDE = 14;

/** What a player reads when the trap is called inside the fence. */
export const TRAP_INSIDE = "The trap waits outside the fence. Walk out by the gate first.";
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
  /**
   * Where a press last sent you, until your way runs out (`step`): forgotten as the walk is called off
   * (the keys, the menu or the window, the trap, Home, a jump, another press).
   */
  #sent: Place | null = null;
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
  ) {
    this.region = region;
    this.#yard = yard;
    this.solids = siteSolids(yard, country, beside);
    const floor = ground === null ? null : floorOf(ground);
    this.abroad = new Abroad(region, this.solids.you, at, floor, this.solids.trap);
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
   * Whether you are on your site's land, inside the fence or out: on one of its plots. A site's box is
   * more than its land (`NONE` round its outline), and a neighbour's box may lie over it there.
   */
  get onSite(): boolean {
    const [p, { land }] = [this.abroad.place, this.#yard()];
    const [tx, ty] = [Math.floor(p.x / 16), Math.floor(p.y / 16)];
    return tx >= 0 && ty >= 0 && tx < land.w && ty < land.h && (land.plot[ty * land.w + tx] ?? NONE) !== NONE;
  }

  /** Where Home takes you: just outside your own gate; with no yard here, in front of Guild Town's gate. */
  homeAt(): Place {
    const g = this.yardless ? townGate(this.region) : null;
    return g?.stand ?? this.solids.outside();
  }

  /** How far where Home takes you is, in tiles. */
  homeTiles(): number {
    const [at, to] = [this.abroad.place, this.homeAt()];
    return Math.hypot(at.x - to.x, at.y - to.y) / 16;
  }

  /**
   * Takes you back to just outside your own gate (with no yard here, Guild Town's): in the trap, driven
   * there by the roads; on foot near it, walked; on foot further than `HOME_WALK` tiles, the trap called
   * and, once you are up, driven there. Gives back how, or null where it does nothing (inside the
   * fence, or while the trap comes or you get up or down).
   */
  home(): "walk" | "drive" | null {
    this.#sent = null;
    this.#toDoor = false;
    const [p, to] = [this.abroad.phase, this.homeAt()];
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

  /** The keys walk you or drive the trap: a walk asked for is called off by them. */
  steer(dx: number, dy: number): void {
    if (dx !== 0 || dy !== 0) [this.#sent, this.#toDoor] = [null, false];
    this.#pushing = dy < 0;
    this.abroad.steer(dx, dy);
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
    if (card !== null) this.#card.at = { x: card.x + dx, y: card.y + dy };
  }

  /**
   * A tap at a place: gone to on foot; driven to in the trap, but a place inside the fence is driven to
   * only as far as just outside the gate. On foot, a tap on Guild Town's hall walks you into its doorway.
   */
  tap(to: Place): boolean {
    const p = this.abroad.phase;
    const riding = p === "riding";
    const gate = townGate(this.region);
    this.#toDoor = !riding && gate !== null && onHall(gate, to);
    if (this.#toDoor && gate !== null) to = { x: gate.door.x, y: gate.door.y + 2 };
    const end = riding && this.solids.inside(to) ? this.solids.outside() : to;
    const by = p === "foot" || p === "going" ? this.#byGate(to) : null;
    const goes =
      riding || by === null ? this.abroad.tap(end) : this.abroad.figure.goAlong(this.solids.you, by, COUNTRY_MOST);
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
    this.#sent = null;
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
      this.abroad.tap(this.homeAt());
    }
    const t = this.abroad.trap;
    this.#intoTown();
    // A walk asked for whose way has run out short of where it was sent says so, and why where it can;
    // a frame that made no progress on a way still walked is not one.
    if (this.abroad.phase === "riding" || !this.abroad.figure.going) this.#stopped();
    const card = shown();
    if (lettingGo(this.#card, card?.pinned ? card.ref : null, this.abroad.place, t !== null && t.speed > 0))
      closeCard();
    outHooks.stepped();
    this.crowd.step(dt, this.abroad.place);
    if (this.crowd.room) this.abroad.tell(this.crowd.room, dt);
  }

  /**
   * On foot in Guild Town's doorway, walking on into it (the keys pushing north, or a tap on the hall
   * that brought you there): back to the town, by its gate (`outHooks.toTown`), once.
   */
  #intoTown(): void {
    const p = this.abroad.phase;
    if (this.#left || (p !== "foot" && p !== "going")) return;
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
  const you = new Out(c.region.region, c.solid, () => S.world, at, ground, onCrossed, stillsBeside);
  you.who = who.id;
  you.yardless = by.yardless;
  // Out of the town's gate, in front of it; else, left out in the country, just outside your own gate (`LEFT_OUT`).
  if (gate !== null && !by.yardless) you.put(gate.stand);
  else if (gate === null && keptText(LEFT_OUT) === "out") you.put(you.solids.outside());
  // With no yard here you are out of every fence from the first: the yard's interface is not there.
  if (by.yardless) outHooks.crossed(true);
  onMove((dx, dy) => you.moved(dx, dy));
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
  changed: (_rev, room) => {
    const w = walkedIn.now;
    if (w && room === w.room) w.unlike(performance.now());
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
} = {
  crossed: () => {},
  stepped: () => {},
  short: () => {},
  toTown: () => {},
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
  for (const l of o.lights()) emit(l);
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
