/**
 * You in the country: your own figure walking the land (`walker.ts`), and the pony trap you call and
 * drive (`trap.ts`), both by the page's model of moving: fixed steps, drawn between the last two. The
 * figure walks by the yard's walking rule over the country's solid (`solid.ts`), with the dust its
 * feet raise; a tap is gone to by `route.ts`'s rule. The trap is called anywhere: it trots up beside
 * you, you get up, drive it, and when you call again it draws up, you get down beside it and it goes.
 *
 * What you do goes to the country's room (`tell`, `joinCountry` in the kit) with how you go: where you
 * are drawn, in the room's units (sixteenths of a pixel from the country's corner, through
 * `origin.ts`), and the way you face (a trap's of eight). The view goes with your figure; with the
 * trap it looks ahead the way the trap heads, by its pace, closing without overshoot (`view`); and the
 * page drives on a wider view while you are up (`driving`).
 *
 * The review page uses it (`review/country.ts`), and a yard on its site (`out.ts`), where the trap
 * goes by a solid of its own: the yard's fence with its gate shut, so it never comes inside.
 */
import { PIXEL_UNITS } from "@sequoia-leaf/core";
import { blocked, freed, type Place, type Solid, SQUARE, standOn, unsound } from "@sequoia-leaf/factory";
import type { CountryLive, Mode } from "@sequoia-leaf/kit/country.ts";
import { Flag } from "@sequoia-leaf/kit/realtime.ts";
import type { Body } from "@sequoia-leaf/kit/skin.ts";
import { type Region, roadsOf } from "@sequoia-leaf/land";

import type { Light } from "../lamplight.ts";
import { toCountry } from "../origin.ts";
import {
  ALL_LAND,
  drain,
  type LandAsk,
  landAt,
  landCame,
  moverWaits,
  type Search,
  SEARCH_MS,
  sliceBegins,
  sliceResumes,
  Wanted,
} from "./asking.ts";
import { type At, drawBody, drawTrap, trapLights } from "./drawn.ts";
import { dot, Dust, type Floor } from "./dust.ts";
import { HOP, VIEW } from "./feel.ts";
import { within } from "./follow.ts";
import { type Lines, regionLines } from "./lines.ts";
import type { Ground } from "./reins.ts";
import { COUNTRY_MOST, roadStopsTo } from "./route.ts";
import { STEP, Ticks } from "./ticks.ts";
import { sideOf } from "./trap-face.ts";
import { type Found, TRAP_ROOM, trapWayTo } from "./trap-way.ts";
import { Trap } from "./trap.ts";
import { Walker } from "./walker.ts";
import { wayTo, wayToAny } from "./way.ts";
import { type Put, ringOf } from "./you.ts";

/**
 * How you go just now: on foot, the trap coming, the trap waiting where it was called for you to walk
 * to it (outside a yard's gate, `out.ts`), getting up, driving, getting down, the trap going.
 */
export type Phase = "foot" | "coming" | "waiting" | "up" | "riding" | "down" | "going";

/** What a player reads when the trap cannot reach the lanes from where it stands. */
export const CANNOT = "The trap cannot get through to the lane from here. Walk to the lane and call it there.";
/** Within this of where the trap is driving already, in pixels, a press is for the same place: a tile. */
const SAME_PLACE = 16;
/** What a player reads when there is no way at all to where the trap was sent: in the bar, with Home beside it. */
export const NO_WAY = "The trap finds no way there from here. Press Home to drive back by the roads.";
/** How many squares the trap's way from where it stands to the lanes may look at: a start deep in a site goes round its fences. */
const TO_LANES_MOST = 4 * COUNTRY_MOST;
/** How many the search for the nearest lane it can reach may look at, where the nearest as the crow flies cannot be reached: round a river to its bridge. */
const ANY_LANE_MOST = 16 * COUNTRY_MOST;

/**
 * The trap comes in so many seconds, rolling the last so many pixels to stand beside you; it goes in
 * so many. Waiting for you, you get up once you come within `reach` pixels of it; and it goes once you
 * are `goes` pixels (twelve tiles) further from it than you have been since you called it.
 */
const CALL = { coming: 0.45, from: 40, going: 0.4, ahead: 14, beside: 14, reach: 20, goes: 12 * 16 } as const;
/**
 * The room you are set down with when you get down from the trap, in pixels each side of your feet and
 * up from them (`unsound`'s box): half a tile, so nobody is set down at the lip of deep water with the
 * water under their body. And how many rings of squares round the trap's near side are looked through for it.
 */
const ROOM = 8;
const ROOM_RINGS = 8;

/**
 * Whether the whole of the room a figure set down needs is clear (`ROOM` each side of its feet and up),
 * looked at every two pixels as the walking rule looks along a way: nothing solid is narrower, so no
 * boulder's foot falls between the looks.
 */
function roomAt(solid: Solid, x: number, y: number): boolean {
  for (let dy = -ROOM; dy <= 0; dy += 2)
    for (let dx = -ROOM; dx <= ROOM; dx += 2) if (solid.at(x + dx, y + dy) !== null) return false;
  return true;
}
/** How far round a place the land must have come before it is freed (put on the clear ground nearest), in pixels. */
const FREED_ROUND = 32;
/** How far round you the land is asked for, in pixels (a block and a half), and how many seconds ahead of the trap. */
const LAND_ROUND = 768;
const AHEAD_S = 1.5;
/** How far round a place, in squares of the walk, a trap called there looks for a spot to wait at; and how many it tries the walk to. */
const WAIT_LOOK = { rings: 6, walks: 8 } as const;
/** The bit of a motion's flags that says somebody is off the ground in a hop (as a yard's room has it). */
const FLAG_HOP = 2;
/** The angle of each way a figure faces (down, left, right, up). */
const ANGLE: readonly number[] = [Math.PI / 2, Math.PI, 0, -Math.PI / 2];
/** How stiffly the view's look ahead settles: a critically damped spring, all but settled in `VIEW.ahead.settle` seconds. */
const LOOK = 4.74 / VIEW.ahead.settle;

const ease = (k: number): number => 1 - (1 - k) * (1 - k);

export class Abroad {
  readonly figure: Walker;
  /** Your look, once the page has it. */
  body: Body | null = null;
  /** Hears what a player should read: the trap cannot get through, or is stuck. */
  said: (text: string) => void = () => {};
  /** Whether a road is driven at the driving rung just now, where the trap holds a road more strongly (`Trap.holdsRoad`). */
  roadHold: () => boolean = () => false;
  #trap: Trap | null = null;
  #phase: Phase = "foot";
  /** Seconds into the phase, and where the trap rolls in from. */
  #t = 0;
  #from: Place = { x: 0, y: 0 };
  /** The trap is drawing up for you to get down. */
  #leaving = false;
  /** The trap, once it has come, waits for you to walk to it (`callTo`) instead of you getting up; and the nearest you have been to it since. */
  #waits = false;
  #nearest = Number.POSITIVE_INFINITY;
  readonly #solid: Solid;
  /** What is solid for the trap: the walker's, or more (a yard's fence with its gate shut, `gate.ts`). */
  readonly #trapSolid: Solid;
  readonly #region: Region;
  readonly #road: (x: number, y: number) => boolean;
  readonly #lines: Lines;
  /** The land the searches made here wait for (`asking.ts`): the country's solid, asked of the land's workers. */
  readonly #land: LandAsk;
  /** A trap called to wait at a gate: the spot it waits at being looked for, and who hears it found, or none. */
  readonly #calling = new Wanted<Place | null>();
  readonly #dust: Dust | null;
  /** How far the view looks ahead of the trap, and how fast that is changing, worked out in fixed steps. */
  readonly #look = { x: 0, y: 0, vx: 0, vy: 0 };
  /** The look ahead at the step before the last, and how far into the next step the frame ends: it is drawn between, as places are. */
  #lookWas = { x: 0, y: 0 };
  #lookAt = 0;
  readonly #ticks = new Ticks();
  #was: Place | null = null;
  #jumped = true;

  /**
   * You stand at `at` (the page's pixels) on the country (`region`), where `solid` is what is solid
   * for you and `trapSolid` for the trap; `floor` says the colour underfoot. `land` is the land the
   * searches wait for: the country's solid, with the land's workers; all there as it is read, else.
   */
  constructor(
    region: Region,
    solid: Solid,
    at: Place,
    floor: Floor | null = null,
    trapSolid: Solid = solid,
    land: LandAsk = ALL_LAND,
  ) {
    this.#region = region;
    this.#land = land;
    this.#solid = solid;
    this.#trapSolid = trapSolid;
    // The trap setting off waits on its search's blocks: the land's workers give them every turn.
    moverWaits.now = () => this.#trap?.settingOff === true;
    landCame.now = () => this.#landCame();
    const road = roadsOf(region);
    this.#road = (x, y) => {
      const c = toCountry(x, y);
      return road(c.x, c.y);
    };
    this.#lines = regionLines(region);
    const dust = floor === null ? null : new Dust(floor);
    this.#dust = dust;
    const start = this.#freed(solid, at);
    const figure: Walker = new Walker(start.x, start.y, {
      step: (run) => dust?.footfall(figure, run),
      pullUp: () => dust?.pullUp(figure),
      bump: () => dust?.bump(figure),
      aside: () => dust?.aside(figure),
    });
    figure.land = land;
    this.figure = figure;
  }

  get phase(): Phase {
    return this.#phase;
  }

  /** How you go, as the room hears it: in the trap only while you drive it. */
  get mode(): Mode {
    return this.#phase === "riding" ? "trap" : "foot";
  }

  /** Whether you are up in the trap: from getting up until you get down. */
  get driving(): boolean {
    return this.#phase === "up" || this.#phase === "riding";
  }

  /** Whether the trap draws up for you to get down: still up in it, it takes no tap. */
  get drawingUp(): boolean {
    return this.#phase === "riding" && this.#leaving;
  }

  /** The ground the trap goes at while you are up in it (what the view is driven at goes by); null on foot. */
  get ground(): Ground | null {
    return this.driving ? (this.#trap?.band ?? "off") : null;
  }

  /** The trap while it is about: called, driven or going. */
  get trap(): Trap | null {
    return this.#trap;
  }

  /** Where the trap waits for you to walk to it, from the moment it is called there (`callTo`); null unless it waits. */
  get waitsAt(): Place | null {
    const t = this.#trap;
    const waits = this.#phase === "waiting" || (this.#phase === "coming" && this.#waits);
    return waits && t !== null ? { x: t.x, y: t.y } : null;
  }

  /** The way you stand on (or drive on): a road or a lane; else open ground. */
  groundUnder(): Ground {
    return groundOf(this.#lines, this.place);
  }

  /** Where you are: the trap's spot while you drive, else your feet. */
  get place(): Place {
    const t = this.#trap;
    return this.#phase === "riding" && t !== null ? { x: t.x, y: t.y } : { x: this.figure.x, y: this.figure.y };
  }

  /** Where you are drawn this frame: the trap's spot while you drive, else your feet, between the last two steps. */
  get drawn(): Place {
    const t = this.#trap;
    return this.#phase === "riding" && t !== null
      ? { x: t.drawX, y: t.drawY }
      : { x: this.figure.drawX, y: this.figure.drawY };
  }

  /**
   * On foot, the keys walk you; in the trap, they drive it, but while it draws up for you to get down.
   * `ago`: how long before the end of the next frame they changed; `presses`: how many times a walking
   * key has gone down (the trap tells a fresh press from a key held).
   */
  steer(dx: number, dy: number, ago = 0, presses?: number): void {
    const p = this.#phase;
    const walks = p === "foot" || p === "going" || p === "waiting";
    if (dx !== 0 || dy !== 0) this.#supersede();
    this.figure.steer(walks ? dx : 0, walks ? dy : 0, ago);
    // Drawing up for you to get down, it takes no steering, as it takes no tap.
    if (p === "riding" && !this.#leaving) this.#trap?.steer(dx, dy, ago, presses);
  }

  /** Everything stops where it is going: the window lost the focus. */
  halt(): void {
    this.#supersede();
    this.figure.halt();
    this.#trap?.halt();
  }

  /**
   * A tap at a place: on foot you go there, in the trap you drive there, by `route.ts`'s rule (near,
   * by a bounded search; far, by lanes and roads, the trap by a way planned for it). Where the trap
   * cannot reach the lanes it does not try, and says so. Gives back whether there is anywhere to go.
   */
  tap(to: Place): boolean {
    this.#supersede();
    const t = this.#trap;
    if (this.#phase === "riding" && t !== null && !this.#leaving) {
      // Where it is going already: nothing changes, no new way, no braking.
      const going = t.goingTo;
      if (going !== null && Math.hypot(going.x - to.x, going.y - to.y) < SAME_PLACE) return true;
      const cannot = { said: false };
      // No way at all is said, in the bar, as plainly as one it cannot take.
      const none = (): void => t.stopped(cannot.said ? CANNOT : NO_WAY);
      // Elsewhere: it drives on along the way it has until the new way is found, from a point ahead on it.
      t.redirect(this.#trapSolid, (from) => this.#driving(from, to, cannot), COUNTRY_MOST, to, none);
      return true;
    }
    if (this.#phase !== "foot" && this.#phase !== "going" && this.#phase !== "waiting") return false;
    // A place the search reaches, or none nearer, is gone to as ever (as near as the search comes); a way by road, along its stops.
    return this.figure.goFind(this.#solid, this.footStops(this.figure, to), COUNTRY_MOST, to);
  }

  /**
   * The stops of a walk on foot from one place to another, found as every walk out here is
   * (`route.ts`), off the frame (`asking.ts`): the place itself, where the bounded search reaches it;
   * else the way by lanes and roads; else the place, gone toward as near as the search comes and looked
   * for again from there. The one way a walk is found: a walk across a fence by the gate only adds the
   * gate's stops to it (`out.ts`).
   */
  *footStops(from: Place, to: Place): Search<Place[]> {
    const at = { x: from.x, y: from.y };
    if ((yield* wayTo(this.#solid, this.#land, at, to, COUNTRY_MOST)).whole) return [to];
    return (yield* roadStopsTo(this.#region, this.#solid, this.#land, at, to))?.stops ?? [to];
  }

  /** The stops of a walk on foot, found at once over land all there as it is read (a test's: `footStops`). */
  footWay(from: Place, to: Place): Place[] {
    return drain(this.footStops(from, to));
  }

  /**
   * The way the trap is sent to a place by (`asking.ts`): straight or round what is near; else by the
   * lanes and roads (`roadStopsTo`: your town's lanes, the roads between the towns, the other town's
   * lanes), from where you stand first to the nearest of them it can reach (`TO_LANES_MOST`), its stops
   * planned on as it goes, ending short where the far town's part has not come (the way on is looked for
   * from there); none where it cannot reach them (`cannot` told, for it to say so).
   */
  *#driving(from: Place, to: Place, cannot: { said: boolean }): Search<Found | null> {
    const [solid, land] = [this.#trapSolid, this.#land];
    const near = yield* trapWayTo(solid, land, from, [to], COUNTRY_MOST);
    if (near?.whole === "whole") return { plan: near, stops: [to] };
    const road = yield* roadStopsTo(this.#region, solid, land, from, to);
    // None by the lanes and roads: the start is further than they reach (`ROAD_REACH`, 400 tiles), past where any
    // search for a lane could come (`ANY_LANE_MOST`), so as near as the way straight there comes.
    if (road === null) return near === null ? null : { plan: near, stops: [to] };
    const plan = yield* trapWayTo(solid, land, from, road.stops, TO_LANES_MOST);
    // Through to a stop, cut for its length, or, further than any lane or road reaches, as near as a search came
    // that is nearer the first stop (a far run across the country to the lanes, round what stands in it): driven,
    // and planned on from its end. Nearer the lanes, a way not through to them is the nearest lane's (below).
    const first = road.stops[0] ?? to;
    const nearer = (p: Place): number => Math.hypot(first.x - p.x, first.y - p.y);
    const gets =
      plan !== null && (plan.reached > 0 || plan.cut || (road.far && nearer(plan.course.end) < nearer(from) - 16));
    if (plan !== null && gets) return { plan, stops: road.stops, short: road.short };
    // Not through to where the lanes come nearest (a fence, a wood): the nearest of them it can reach, and on from there.
    const round = yield* this.#byNearestLane(from, to, road.stops[0] ?? to);
    cannot.said = round === null;
    return round;
  }

  /** The way by the nearest lane the trap can reach from where it stands (`wayToAny`, toward `toward`), and the lanes and roads on from there; none where it reaches none. */
  *#byNearestLane(from: Place, to: Place, toward: Place): Search<Found | null> {
    const [solid, land] = [this.#trapSolid, this.#land];
    const toLanes = yield* wayToAny(solid, land, from, toward, this.#onLanes, ANY_LANE_MOST, TRAP_ROOM);
    const at = toLanes.points.at(-1);
    const on = at === undefined ? null : yield* roadStopsTo(this.#region, solid, land, at, to);
    if (on === null) return null;
    const stops = [...toLanes.points, ...on.stops];
    const plan = yield* trapWayTo(solid, land, from, stops, TO_LANES_MOST);
    return plan !== null && (plan.reached > 0 || plan.cut) ? { plan, stops, short: on.short } : null;
  }

  /** Whether a place is on a lane or a road (`groundUnder`'s rule). */
  readonly #onLanes = (p: Place): boolean => groundOf(this.#lines, p) !== "off";

  /**
   * Calls the trap, or gets down from it: on foot it comes and you get up; driving, it draws up and
   * you get down beside it. Gives back whether anything happens.
   */
  call(): boolean {
    this.#supersede();
    if (this.#phase === "riding") {
      this.#leaving = true;
      this.#trap?.halt();
      return true;
    }
    if (this.#phase !== "foot" && this.#phase !== "going") return false;
    const c = this.figure;
    c.halt();
    const angle = ANGLE[c.way] ?? 0;
    this.#bring(
      this.#freed(this.#trapSolid, {
        x: Math.round(c.x + Math.cos(angle) * CALL.ahead),
        y: Math.round(c.y + Math.sin(angle) * CALL.ahead),
      }),
      angle,
    );
    return true;
  }

  /**
   * Calls the trap to a place away from you (just outside the gate of the yard you stand in, where a
   * trap may not come, `out.ts`): it draws up there, facing east along the fence, and waits for you to
   * walk to it. Gives back whether it comes: only on foot.
   */
  callTo(at: Place, found: () => void = () => {}, none: () => void = () => {}): boolean {
    if (this.#phase !== "foot" && this.#phase !== "going") return false;
    this.#calling.ask(this.#waitSpot(at), (spot) => this.#called(spot, found, none));
    return true;
  }

  /**
   * The spot a trap called to a gate waits at, found off the frame, while that call is still the one
   * wanted (any order since, a tap, a halt, a call, makes it nothing: `#supersede`): it comes there,
   * and `found` hears; with none, `none`.
   */
  #called(spot: Place | null, found: () => void, none: () => void): void {
    if (spot === null) {
      none();
      return;
    }
    this.#bring(spot, 0);
    this.#waits = true;
    this.#nearest = Math.hypot(this.figure.x - spot.x, this.figure.y - spot.y);
    found();
  }

  /** Whether a trap called to a gate is being placed (where it will wait is being found): it comes once that is found. */
  get calling(): boolean {
    return this.#calling.pending;
  }

  /** An order since a trap was called to a gate supersedes that call: its spot, when found, is nothing. */
  #supersede(): void {
    this.#calling.drop();
  }

  /**
   * You set off along stops being looked for (`Walker.goFind`), on foot: an order of your own, so a
   * trap called to a gate and still being placed is called no more.
   */
  walk(solid: Solid, stops: Search<readonly Place[]>, most: number, to: Place | null): boolean {
    this.#supersede();
    return this.figure.goFind(solid, stops, most, to);
  }

  /** The trap that waits for you is sent away: it goes. Gives back whether one waited. */
  sendAway(): boolean {
    if (this.waitsAt === null) return false;
    this.#waits = false;
    this.#next("going");
    return true;
  }

  /**
   * Where a trap called to a place waits: the nearest spot round it, square by square of the walk,
   * where the trap may stand and your feet fit and that you can walk to from where you are; null where
   * none is near. A place nobody can walk to is not where a trap waits.
   */
  *#waitSpot(at: Place): Search<Place | null> {
    yield* landAt(this.#land, at.x, at.y, (WAIT_LOOK.rings + 1) * SQUARE);
    const [cx, cy] = [Math.floor(at.x / SQUARE), Math.floor(at.y / SQUARE)];
    const near: Place[] = [];
    for (let dy = -WAIT_LOOK.rings; dy <= WAIT_LOOK.rings; dy++)
      for (let dx = -WAIT_LOOK.rings; dx <= WAIT_LOOK.rings; dx++) {
        const p = standOn(cx + dx, cy + dy);
        if (unsound(this.#trapSolid, p.x, p.y) === null && unsound(this.#solid, p.x, p.y) === null) near.push(p);
      }
    const sorted = near.toSorted((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y));
    const c = { x: this.figure.x, y: this.figure.y };
    for (const p of sorted.slice(0, WAIT_LOOK.walks))
      if ((yield* wayTo(this.#solid, this.#land, c, p, COUNTRY_MOST)).whole) return p;
    return null;
  }

  /**
   * The clear ground nearest a place, once the land round it has come; before, the place itself: land
   * not there yet is not solid ground to be put off (the nearest land that has come may be far).
   */
  #freed(solid: Solid, at: Place): Place {
    const r = FREED_ROUND;
    return this.#land.ready(at.x - r, at.y - r, at.x + r, at.y + r) ? freed(solid, at.x, at.y) : at;
  }

  /** The trap rolls in to a spot, heading `angle`. */
  #bring(spot: Place, angle: number): void {
    this.#trap = new Trap(
      spot.x,
      spot.y,
      angle,
      this.#lines,
      () => {},
      (text) => this.said(text),
    );
    this.#trap.holdsRoad = () => this.roadHold();
    this.#trap.land = this.#land;
    this.#from = { x: spot.x - Math.cos(angle) * CALL.from, y: spot.y - Math.sin(angle) * CALL.from };
    this.#phase = "coming";
    this.#t = 0;
    this.#leaving = false;
    this.#waits = false;
  }

  /** You are put somewhere, on foot, the trap gone: a jump, said as one. */
  put(at: Place): void {
    this.#supersede();
    const p = this.#freed(this.#solid, at);
    this.figure.put(p.x, p.y);
    this.#trap = null;
    this.#phase = "foot";
    this.#waits = false;
    this.#jumped = true;
  }

  /** A frame of `dt` seconds. */
  step(dt: number): void {
    // The searches being made take their share of this frame from here (`asking.ts`), over land asked for round you.
    sliceBegins(SEARCH_MS, this.#land);
    this.#landAhead();
    this.#calling.step();
    this.#t += dt;
    const t = this.#trap;
    if (this.#phase === "riding" && t !== null) {
      t.step(dt, this.#trapSolid, this.#road);
      if (this.#leaving && t.speed === 0) this.#getDown(t);
    } else this.#onFrom(t);
    // Off foot it stands, and its hop goes on.
    this.figure.step(dt, this.#solid);
    this.#dust?.step(dt);
    this.#lookAt = this.#ticks.run(dt, () => {
      this.#lookWas = { x: this.#look.x, y: this.#look.y };
      this.#lookAhead();
    });
  }

  /**
   * Land the searches wait for came between frames: they go on now, in what is left of this frame's
   * share (`sliceResumes`), as they would at the next frame's start: a mover setting off waits for its
   * land, not for a frame for each block of it as well.
   */
  #landCame(): void {
    if (!sliceResumes()) return;
    this.#calling.step();
    if (this.#phase === "riding") this.#trap?.seek();
    this.figure.seek();
  }

  /** The phase's own time spent, or you come to the trap waiting for you: the next phase. */
  #onFrom(t: Trap | null): void {
    const p = this.#phase;
    if (p === "coming" && this.#t >= CALL.coming) this.#next(this.#waits ? "waiting" : "up");
    else if (p === "waiting" && t !== null) this.#waiting(t);
    else if (p === "up" && this.#t >= HOP.seconds) this.#next("riding");
    else if (p === "down" && this.#t >= HOP.seconds) this.#next("going");
    else if (p === "going" && this.#t >= CALL.going) {
      this.#trap = null;
      this.#next("foot");
    }
  }

  /**
   * The trap waits: come to it (within reach, standing or with your walk ending at it; walking past it
   * on the way elsewhere is not coming to it), you stop and get up; walked away from it, it goes.
   */
  #waiting(t: Trap): void {
    const c = this.figure;
    const d = Math.hypot(c.x - t.x, c.y - t.y);
    this.#nearest = Math.min(this.#nearest, d);
    const end = c.bound;
    const come = d <= CALL.reach && (!c.going || end === null || Math.hypot(end.x - t.x, end.y - t.y) <= CALL.reach);
    const gone = d > this.#nearest + CALL.goes;
    if (!come && !gone) return;
    this.#waits = false;
    if (gone) return this.#next("going");
    c.halt();
    this.#next("up");
  }

  #next(phase: Phase): void {
    this.#phase = phase;
    this.#t = 0;
    if (phase === "up") this.figure.hop();
  }

  /** You get down beside the trap, on its near side (south of one seen from its side, east of one seen end on) where there is room to stand. */
  #getDown(t: Trap): void {
    const way = sideOf(t.face);
    const side = way === 1 || way === 2;
    const at = this.#roomBeside(t, { x: t.x + (side ? 0 : CALL.beside), y: t.y + (side ? CALL.beside : 0) });
    this.figure.put(Math.round(at.x), Math.round(at.y));
    this.figure.way = way;
    this.figure.hop();
    this.#leaving = false;
    this.#next("down");
  }

  /**
   * Where you get down from the trap: `near`, its near side, where you have room to stand there (`ROOM`,
   * the whole of it) and can step to it straight from the trap; else the nearest such spot, the square
   * `near` is in first and then the rings round it; else the walking rule's nearest clear ground.
   */
  #roomBeside(t: Place, near: Place): Place {
    const solid = this.#solid;
    const fits = (p: Place): boolean => roomAt(solid, p.x, p.y) && blocked(solid, t.x, t.y, p.x, p.y) === null;
    const asked = { x: Math.round(near.x), y: Math.round(near.y) };
    if (fits(asked)) return asked;
    const [cx, cy] = [Math.floor(near.x / SQUARE), Math.floor(near.y / SQUARE)];
    const far = (p: Place): number => Math.hypot(p.x - near.x, p.y - near.y);
    for (let r = 0; r <= ROOM_RINGS; r++) {
      const ring: Place[] = [];
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx += Math.abs(dy) === r ? 1 : 2 * r) ring.push(standOn(cx + dx, cy + dy));
      const best = ring.filter(fits).toSorted((a, b) => far(a) - far(b))[0];
      if (best !== undefined) return best;
    }
    return freed(solid, near.x, near.y);
  }

  /**
   * The land round you is asked for as you go, ahead of where the trap is going: so a walk or a drive
   * rarely meets land whose solid has not come, and a search a press starts rarely waits for it.
   */
  #landAhead(): void {
    const p = this.place;
    const t = this.#phase === "riding" ? this.#trap : null;
    const [ax, ay] = t === null ? [0, 0] : [Math.cos(t.head) * t.speed * AHEAD_S, Math.sin(t.head) * t.speed * AHEAD_S];
    const [x0, x1] = [Math.min(p.x, p.x + ax) - LAND_ROUND, Math.max(p.x, p.x + ax) + LAND_ROUND];
    const [y0, y1] = [Math.min(p.y, p.y + ay) - LAND_ROUND, Math.max(p.y, p.y + ay) + LAND_ROUND];
    this.#land.ready(x0, y0, x1, y1);
    this.#land.tend?.();
  }

  /** A step of the view's look ahead: toward the way the trap heads by its pace, at most a share of half the view, settling without overshoot. */
  #lookAhead(): void {
    const t = this.#trap;
    const riding = this.#phase === "riding" && t !== null;
    const reach = riding ? t.speed * VIEW.ahead.seconds : 0;
    const want = riding ? { x: Math.cos(t.head) * reach, y: Math.sin(t.head) * reach } : { x: 0, y: 0 };
    const l = this.#look;
    l.vx += (LOOK * LOOK * (want.x - l.x) - 2 * LOOK * l.vx) * STEP;
    l.vy += (LOOK * LOOK * (want.y - l.y) - 2 * LOOK * l.vy) * STEP;
    l.x += l.vx * STEP;
    l.y += l.vy * STEP;
  }

  /**
   * The point the view goes with this frame: where you are drawn, and while you drive a look ahead the
   * way the trap heads, kept within the clear part of the view (`half` of it across and down, `within`).
   */
  view(half: { readonly w: number; readonly h: number }): Place {
    const at = this.drawn;
    const [was, k] = [this.#lookWas, this.#lookAt];
    const lead = within({ x: was.x + (this.#look.x - was.x) * k, y: was.y + (this.#look.y - was.y) * k }, half);
    return { x: at.x + lead.x, y: at.y + lead.y };
  }

  /** Says where you are to the country's room, and how you go: every frame, as any room's moves are paced. */
  tell(room: CountryLive, dt: number): void {
    const p = this.drawn;
    const was = this.#was;
    const moving = was !== null && dt > 0 && (p.x !== was.x || p.y !== was.y);
    const [vx, vy] = moving && was !== null ? [(p.x - was.x) / dt, (p.y - was.y) / dt] : [0, 0];
    this.#was = p;
    const c = toCountry(p.x, p.y);
    const t = this.#trap;
    const riding = this.#phase === "riding" && t !== null;
    const flags = (moving ? Flag.Moving : 0) | (this.figure.lift > 2 ? FLAG_HOP : 0);
    const step = {
      x: c.x * PIXEL_UNITS,
      y: c.y * PIXEL_UNITS,
      vx: vx * PIXEL_UNITS,
      vy: vy * PIXEL_UNITS,
      facing: riding ? t.face : this.figure.way,
      pose: riding ? t.moment : this.figure.pose,
      flags,
    };
    room.move(step, this.mode, this.#jumped);
    this.#jumped = false;
  }

  /** The lights you carry: the trap's lantern while it is about. */
  lights(cx: number, cy: number): Light[] {
    const t = this.#trap;
    if (t === null) return [];
    const at = this.#trapAt(t);
    return trapLights(t, at.x - cx, at.y - cy, this.#trapAlpha());
  }

  /** How much of the trap shows: it fades in as it comes and out as it goes. */
  #trapAlpha(): number {
    if (this.#phase === "coming") return Math.min(1, this.#t / CALL.coming);
    if (this.#phase === "going") return Math.max(0, 1 - this.#t / CALL.going);
    return 1;
  }

  /** Where the trap is drawn: rolling in while it comes, else where it is drawn between its steps. */
  #trapAt(t: Trap): Place {
    if (this.#phase !== "coming") return { x: t.drawX, y: t.drawY };
    const k = ease(Math.min(1, this.#t / CALL.coming));
    return { x: this.#from.x + (t.x - this.#from.x) * k, y: this.#from.y + (t.y - this.#from.y) * k };
  }

  /**
   * Draws you among what stands (`put`, the frame's corner at `cx`, `cy`; `seen` puts a place on the
   * screen's grid; `time` in seconds): the ring where you are going, the trap, you on foot or in it,
   * and your dust.
   */
  draw(put: Put, cx: number, cy: number, seen: (v: number) => number, time: number): void {
    const body = this.body;
    const c = this.figure;
    const t = this.#trap;
    const bound = this.#phase === "riding" ? (t?.bound ?? null) : c.bound;
    if (bound) {
      const ring = ringOf(3 + Math.round(Math.sin(time * 9)));
      const r = (ring.width - 3) / 2;
      put(ring, Math.round(bound.x) - r - 1 - cx, Math.round(bound.y) - r - 1 - cy, bound.y - 16);
    }
    if (t !== null) {
      const at = this.#trapAt(t);
      const where: At = { x: seen(at.x) - cx, foot: seen(at.y) - cy, z: at.y };
      const rolling = { face: t.face, moment: this.#phase === "coming" ? 1 + (Math.floor(this.#t * 9) % 2) : t.moment };
      drawTrap(put, rolling, where, this.#trapAlpha(), this.#phase === "riding" ? body : null);
    }
    if (body !== null && this.#phase !== "riding") {
      const at: At = { x: seen(c.drawX) - cx, foot: seen(c.drawY) - cy, z: c.y };
      drawBody(put, body, at, c.way, c.pose, c.lift > 2, 1, Math.round(c.lift));
    }
    for (const b of this.#dust?.bits ?? []) {
      const size = Dust.sizeOf(b);
      const inset = (b.size - size) / 2;
      put(dot(b.colour, size), Math.round(b.x + inset) - cx, Math.round(b.y + inset) - cy, b.row - 0.5);
    }
  }
}

/** The ground a place is on, as the trap's reins see it: within a road's or a lane's breadth of its line, that; else the open. */
export function groundOf(lines: Lines, p: Place): Ground {
  return lines.near(p.x, p.y, 96).find((n) => n.far <= n.line.half)?.line.kind ?? "off";
}
