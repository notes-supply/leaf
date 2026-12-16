import type { LandAsk, Search } from "@sequoia-leaf/country/figure/asking.ts";
/**
 * Where the pony trap is sent, and the way it goes there by (`abroad.ts`: a press, Home, a place of
 * yours): straight or round what is near; else by the lanes and roads (`roadStopsTo`: your town's
 * lanes, the roads between the towns, the other town's lanes), from where it stands first to the nearest
 * of them it can reach, its stops planned on as it goes. A far town whose part has not come is asked for
 * at once, waited for at its square, and the way on planned as soon as it comes. And what a rider reads
 * where it cannot get on: plain, and what to do.
 */
import type { Place, Solid } from "@sequoia-leaf/factory";
import type { Region } from "@sequoia-leaf/land";

import { COUNTRY_MOST, type RoadStops, roadStopsTo } from "./route.ts";
import { type Found, TRAP_ROOM, trapWayTo } from "./trap-way.ts";
import { NEAREST, STUCK, type Trap } from "./trap.ts";
import { wayToAny } from "./way.ts";

/** What a player reads when the trap cannot reach the lanes from where it stands. */
export const CANNOT = "The trap cannot get through to the lane from here. Walk to the lane and call it there.";
/** What a player reads when there is no way at all to where the trap was sent: in the bar, with Home beside it. */
export const NO_WAY = "The trap finds no way there from here. Press Home to drive back by the roads.";
/** What a player reads when the trap, sent from further than any lane or road reaches, cannot get to one: true, and what to do. */
export const NO_ROAD = "The trap cannot get to a road from here. Drive it back the way you came.";
/** Within this of where the trap is driving already, in pixels, a press is for the same place: a tile. */
export const SAME_PLACE = 16;
/** How many squares the trap's way from where it stands to the lanes may look at: a start deep in a site goes round its fences. */
const TO_LANES_MOST = 4 * COUNTRY_MOST;
/** How many the search for the nearest lane it can reach may look at, where the nearest as the crow flies cannot be reached: round a river to its bridge. */
const ANY_LANE_MOST = 16 * COUNTRY_MOST;

/** The trap sent where it goes (`sendTo`), the ways it is sent by, and what it says where it cannot get on. */
export class Sending {
  /** A far town's part a drive by road ends short of (`#roadStops`), and where it goes: the way on is planned once the part comes. */
  #coming: { readonly town: number; readonly to: Place } | null = null;
  /** Sent from further than any lane or road reaches, and not come onto one yet: stuck on its way there, it says so (`NO_ROAD`). */
  #offRoads = false;
  readonly #region: Region;
  readonly #solid: Solid;
  readonly #land: LandAsk;
  readonly #onLanes: (p: Place) => boolean;
  readonly #want: (town: number) => void;

  /** Over `region`, the trap's `solid` and the `land` its searches wait for; `onLanes`, whether a place is on a lane or road; `want` asks for a town's part. */
  constructor(
    region: Region,
    solid: Solid,
    land: LandAsk,
    onLanes: (p: Place) => boolean,
    want: (town: number) => void,
  ) {
    [this.#region, this.#solid, this.#land, this.#onLanes, this.#want] = [region, solid, land, onLanes, want];
  }

  /** A newer order: nothing it was waiting on goes on. */
  drop(): void {
    [this.#coming, this.#offRoads] = [null, false];
  }

  /** The trap sent to a place (`Trap.redirect`): driving itself, it keeps to its way until the new way is found; with none, it says why. */
  sendTo(t: Trap, to: Place): void {
    const cannot = { said: false };
    // No way at all is said, in the bar, as plainly as one it cannot take.
    const none = (): void => t.stopped(cannot.said ? CANNOT : NO_WAY);
    t.redirect(this.#solid, (from) => this.#driving(from, to, cannot), COUNTRY_MOST, to, none);
  }

  /** What the trap says (`say`), as a rider reads it: stuck or as near as it gets on its run to a road from further than any reaches, `NO_ROAD`. */
  says(t: Trap, text: string, say: (text: string) => void): void {
    if (!this.#offRoads || (text !== STUCK && text !== NEAREST)) return say(text);
    this.#offRoads = false;
    t.stopped(NO_ROAD);
  }

  /** A frame of the trap driving: come onto a lane or road, its run to them is over; a far town's part come, the way on is planned now, joined ahead. */
  step(t: Trap): void {
    if (this.#offRoads && this.#onLanes(t)) this.#offRoads = false;
    const c = this.#coming;
    if (c === null || this.#region.layout.townPartKnown(c.town) === undefined) return;
    this.#coming = null;
    const going = t.goingTo;
    if (going !== null && Math.hypot(going.x - c.to.x, going.y - c.to.y) < SAME_PLACE) this.sendTo(t, c.to);
  }

  /**
   * The way the trap is sent to a place by (`asking.ts`): straight or round what is near; else by the lanes
   * and roads, from where it stands first to the nearest of them it can reach (`TO_LANES_MOST`), its stops
   * planned on as it goes; none where it cannot reach them (`cannot` told, for it to say so).
   */
  *#driving(from: Place, to: Place, cannot: { said: boolean }): Search<Found | null> {
    const [solid, land] = [this.#solid, this.#land];
    const near = yield* trapWayTo(solid, land, from, [to], COUNTRY_MOST);
    if (near?.whole === "whole") return { plan: near, stops: [to] };
    const road = yield* this.#roadStops(from, to);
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
    if (plan !== null && gets) {
      this.#offRoads ||= road.far;
      return { plan, stops: road.stops, short: road.short };
    }
    // Not through to where the lanes come nearest (a fence, a wood): the nearest of them it can reach, and on from there.
    const round = yield* this.#byNearestLane(from, to, road.stops[0] ?? to);
    cannot.said = round === null;
    return round;
  }

  /** The way by the nearest lane the trap can reach from where it stands (`wayToAny`, toward `toward`), and the lanes and roads on from there; none where it reaches none. */
  *#byNearestLane(from: Place, to: Place, toward: Place): Search<Found | null> {
    const [solid, land] = [this.#solid, this.#land];
    const toLanes = yield* wayToAny(solid, land, from, toward, this.#onLanes, ANY_LANE_MOST, TRAP_ROOM);
    const at = toLanes.points.at(-1);
    const on = at === undefined ? null : yield* roadStopsTo(this.#region, solid, land, at, to);
    if (on === null) return null;
    const stops = [...toLanes.points, ...on.stops];
    const plan = yield* trapWayTo(solid, land, from, stops, TO_LANES_MOST);
    return plan !== null && (plan.reached > 0 || plan.cut) ? { plan, stops, short: on.short } : null;
  }

  /**
   * The way by lanes and roads (`roadStopsTo`), ending short where the far town's part has not come: that part
   * asked for at once, and the way on planned as soon as it comes (`step`), while the count of the way is still
   * in minutes. At that town's square already, nothing of the way left before it, it waits for the part: a far
   * town's part not come is a wait, never "no way".
   */
  *#roadStops(from: Place, to: Place): Search<RoadStops | null> {
    for (;;) {
      const road = yield* roadStopsTo(this.#region, this.#solid, this.#land, from, to);
      const town = road?.town ?? null;
      if (road === null || town === null) return road;
      this.#want(town);
      this.#coming = { town, to };
      if (road.stops.length > 0) return road;
      while (this.#region.layout.townPartKnown(town) === undefined) yield "land";
    }
  }
}
