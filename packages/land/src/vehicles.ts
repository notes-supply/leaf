/**
 * Vehicles. A vehicle is a thing in the world: it is somewhere, faces a way, is somebody's or a
 * town's, and has seats that people sit in. One seat drives; whoever sits in another is carried.
 * It is driven exactly as a character is walked, anywhere a character may go, and is fast: fastest
 * on a road or a lane, clearly slower off them, so that roads mean something. A vehicle is no wall:
 * people and other vehicles pass it, so nobody is ever boxed in by a parked one.
 *
 * Every kind of vehicle is a row of the one table here (`VEHICLE_KINDS`): what it is called, how
 * many seats it has, how fast it goes on the road and off it, how quickly it gathers and sheds
 * speed, and the names of its picture and its sound, which the page's own tables draw and play by.
 * A second kind is a row here and a picture there.
 *
 * The world is the authority (`apps/world/src/vehicles.ts`): it holds every vehicle, says who sits
 * where, and keeps how fast each is going. A page moves only a vehicle its player is driving, and
 * says so a stretch at a time (`drive`, with the way it is heading); the world lets a stretch
 * stand if the vehicle could have covered it in the time, by its kind's own motion over the ground
 * the stretch crossed (`driven`): it gathers speed toward its pace there, and where the ground is
 * slower than it is going (it has left the road) it coasts down to that. Both sides move it by
 * that one rule. Who may drive is one rule too (`mayDrive`); anyone may be carried.
 *
 * The towns' own are the first vehicles: pony traps that wait at a stand on each town's square
 * (`STAND`), lent to whoever has none of their own: a newcomer drives one to go and find a plot,
 * and whoever has a plot takes one from the stand to get about. A player's own is bought at a
 * stand for coin (`price`); nobody else drives it, and it stays where they get off.
 */
import type { Region } from "./game.ts";
import { PX } from "./solid.ts";
import { inPace, type Pace, type Place } from "./walk.ts";

/** A kind of vehicle: its name in code and as a player reads it; what one of a player's own costs at a town's stand, in whole coin (0: none is sold yet); how many seats it has, the first of them the driver's; its speeds on a road or a lane and off them, in pixels a second; how fast it gathers speed, how fast it sheds it when its driver draws up (`brake`), and how fast it loses it on ground slower than it is going (`coast`), in pixels a second each second; and its picture and its sound, by the names the page's tables have them under. */
export interface VehicleKind {
  readonly id: string;
  readonly name: string;
  readonly price: number;
  readonly seats: number;
  readonly road: number;
  readonly off: number;
  readonly gain: number;
  readonly brake: number;
  readonly coast: number;
  readonly look: string;
  readonly sound: string;
}

/** What the first kinds share, until each is tuned: 52 tiles a second on a road, which takes one to the nearest plots in a quarter of a minute, and 16 off it, twice a run; off a road it coasts down to that over a second. */
const FIRST = { road: 52 * PX, off: 16 * PX, gain: 64 * PX, brake: 110 * PX, coast: 34 * PX } as const;

/**
 * Every kind of vehicle, a ladder as the game's looks are. The pony trap is the towns' own, the
 * very start: a pony and a small timber cart with a bench for two. The quad is the step a player
 * reaches soon, a rugged motor quad with its second seat behind the first; the rover a low electric
 * survey buggy; and the skiff, at the far end, floats a little above the ground.
 */
export const VEHICLE_KINDS: readonly VehicleKind[] = [
  { id: "trap", name: "pony trap", price: 150, seats: 2, ...FIRST, look: "trap", sound: "hooves" },
  { id: "quad", name: "quad", price: 0, seats: 2, ...FIRST, look: "quad", sound: "motor" },
  { id: "rover", name: "rover", price: 0, seats: 2, ...FIRST, look: "rover", sound: "electric" },
  { id: "skiff", name: "skiff", price: 0, seats: 2, ...FIRST, look: "skiff", sound: "hover" },
];

/** The kind of a number, as a message says it (its place in `VEHICLE_KINDS` counted from one); none for a number of no kind. */
export const vehicleKind = (n: number): VehicleKind | undefined => VEHICLE_KINDS[n - 1];

/** The kind the towns keep at their stands, and sell there. */
export const TOWN_KIND = 1;

/** The seat that drives. */
export const DRIVER = 0;

/**
 * Who may drive a vehicle: its owner; and a town's (owner 0), whoever has none of their own
 * (`own`), which is the loan a newcomer finds their plot with and anybody without one gets about
 * by. Anyone may sit in another seat.
 */
export const mayDrive = (owner: number, who: number, own: boolean): boolean => (owner === 0 ? !own : owner === who);

/** Pixels: two and a half tiles. */
export const BOARD_REACH = 40;

/** A town's stand: how many runabouts wait at it, at least and at rest; how many seconds one left standing empty away from it waits before it goes home by itself (and a player's own, left away from their plot, before it goes home to their gate); and how many tiles from its post a player buys one of their own. */
export const STAND = { kept: 2, homeAfter: 180, reach: 8 } as const;

/** Pixels: its post at the foot of the square's east side; its runabouts wait in a row to the west of it. */
export function standOf(town: {
  readonly x: number;
  readonly y: number;
  readonly square: readonly [number, number];
}): Place {
  return { x: (town.x + town.square[0] - 3) * PX + PX / 2, y: (town.y + town.square[1] - 2) * PX + PX / 2 };
}

/** The town at whose stand a place (pixels) is: within `STAND.reach` tiles of its post. */
export function standAt<T extends Parameters<typeof standOf>[0]>(
  towns: readonly T[],
  x: number,
  y: number,
): T | undefined {
  return towns.find((town) => {
    const post = standOf(town);
    return Math.hypot(post.x - x, post.y - y) <= STAND.reach * PX;
  });
}

/** Pixels: where somebody who comes to a town's stand comes to stand, on foot or driving: before its row, between the first two of its runabouts, well within its reach. */
export function standFront(town: Parameters<typeof standOf>[0]): Place {
  const post = standOf(town);
  return { x: post.x - 3.5 * PX, y: post.y + 1.5 * PX };
}

/** Pixels. */
export function standPlace(town: Parameters<typeof standOf>[0], k: number): Place {
  const post = standOf(town);
  return { x: post.x - (2 + 3 * k) * PX, y: post.y };
}

/** Eight, clockwise from east (0 east, 2 south, 4 west, 6 north). */
export const HEADS = 8;
/** South, toward whoever looks at it. */
export const HEAD_SOUTH = 2;

/** `was` where it goes nowhere. */
export function headOf(dx: number, dy: number, was: number): number {
  if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) return was;
  return (Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + HEADS) % HEADS;
}

/** The pace a vehicle sets off at and draws up to, as a share of its pace off the road: it never crawls. */
export const ROLL_FROM = 0.2;
/** Pixels: half a tile. */
const DRIVEN_EVERY = 8;
/** A longer one is never looked along. */
const STRETCH_SECONDS = 2;

/** How fast a vehicle of a kind is going after `dt` seconds on ground where its pace is `top`, from `speed`: gathering speed toward it, or coasting down to it. One frame of the page's driving, and what `driven` adds up. */
export function paceAfter(kind: VehicleKind, speed: number, top: number, dt: number): number {
  return speed < top ? Math.min(top, speed + kind.gain * dt) : Math.max(top, speed - kind.coast * dt);
}

/**
 * The least seconds a vehicle of a kind, going at `speed`, takes over a straight stretch, and how
 * fast it is going at the end of it: over each half tile it gathers speed toward its pace on the
 * ground there (`onRoad`: a road or a lane, or not), or coasts down to it where it is going faster
 * than that. A stretch longer than it could have come in a moment takes for ever, unlooked at.
 */
export function driven(
  kind: VehicleKind,
  onRoad: (x: number, y: number) => boolean,
  speed: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): { readonly seconds: number; readonly speed: number } {
  const far = Math.hypot(bx - ax, by - ay);
  if (far > kind.road * STRETCH_SECONDS) return { seconds: Number.POSITIVE_INFINITY, speed };
  const steps = Math.max(1, Math.ceil(far / DRIVEN_EVERY));
  const ds = far / steps;
  let v = Math.max(speed, kind.off * ROLL_FROM);
  let seconds = 0;
  if (ds <= 0) return { seconds: 0, speed: v };
  for (let k = 0; k < steps; k++) {
    const t = (k + 0.5) / steps;
    const top = onRoad(ax + (bx - ax) * t, ay + (by - ay) * t) ? kind.road : kind.off;
    const gains = v < top ? kind.gain : v > top ? -kind.coast : 0;
    const end = Math.sqrt(Math.max(0, v * v + 2 * gains * ds));
    const next = gains > 0 ? Math.min(top, end) : gains < 0 ? Math.max(top, end) : v;
    seconds += ds / ((v + next) / 2);
    v = next;
  }
  return { seconds, speed: v };
}

/**
 * How much of the time a driven stretch takes at the least the world counts: a little less than all
 * of it. A page drives by the very rule that time is worked out by (`paceAfter`), so this is room
 * for the two clocks and for where each looks at the ground, and no more. And the seconds a vehicle
 * may go unheard of before the world takes it to have been slowing.
 */
const DRIVE_COUNTED = 0.94;
const DRIVE_GAP = 0.25;

/**
 * Whether a vehicle may have been driven straight to a place by `now` (milliseconds): the world's
 * whole judgement of a driver's stretch, but for what is solid. `at` is the vehicle as the world
 * has it: where it is, how fast it was going, and when it was last heard from; one unheard of for
 * a moment has been slowing since. The stretch stands if the vehicle's driver has the seconds in
 * hand (`pace`) that its kind takes over it at the least from that speed (`driven`); then they are
 * taken, and what comes back is how fast it is going at the end. Null: it cannot have come so far.
 */
export function mayHaveDriven(
  kind: VehicleKind,
  onRoad: (x: number, y: number) => boolean,
  pace: Pace,
  at: { readonly x: number; readonly y: number; readonly speed: number; readonly heard: number },
  x: number,
  y: number,
  now: number,
): number | null {
  const idle = Math.max(0, (now - at.heard) / 1000 - DRIVE_GAP);
  const went = driven(kind, onRoad, Math.max(0, at.speed - kind.brake * idle), at.x, at.y, x, y);
  return inPace(pace, now, went.seconds * DRIVE_COUNTED) ? went.speed : null;
}

/** Pixels: half a tile. */
const ROAD_NEAR = 8;

/**
 * Whether a place is on a road or within half a tile of one: what the world paces a driver's
 * stretch by (`driven`), a little wider than the road a page drives by, so that a stretch along a
 * road's ragged edge is never held to the slower ground beside it.
 */
export function nearRoad(onRoad: (x: number, y: number) => boolean): (x: number, y: number) => boolean {
  return (x, y) =>
    onRoad(x, y) ||
    onRoad(x - ROAD_NEAR, y) ||
    onRoad(x + ROAD_NEAR, y) ||
    onRoad(x, y - ROAD_NEAR) ||
    onRoad(x, y + ROAD_NEAR);
}

/** Whether a place (pixels of the art) is on a road, a lane or a square of a region: where a vehicle is at its fastest. */
export function roadsOf(region: Region): (x: number, y: number) => boolean {
  const road = region.land.parts.road;
  return (x, y) => region.land.at(Math.floor(x / PX), Math.floor(y / PX)) === road;
}
