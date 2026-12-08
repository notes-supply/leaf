/**
 * The ground the view is driven at while you are up in the trap (`camera.ts`, `DriveZoom`): the trap's
 * own, as when you drive it on the keys; but while it drives itself to a place (`Trap.goingTo`, the
 * owner's call of 12-08), once the view is out at the driving rung it holds it whatever is under the
 * wheels, a town's lanes included, until the last stretch to the place (`stretch`); then it comes
 * back in near once, a road taken as a lane, for the rest of that way and while the trap stands where
 * it took it. So a far drive's view never dives in and out at each town it passes through.
 */
import type { Place } from "@sequoia-leaf/factory";

import { type Out, out } from "./figure/out.ts";
import type { Ground } from "./figure/reins.ts";
import { drivenRoad } from "./zoom.ts";

/**
 * Tiles from where the trap drives itself to at which the last stretch begins: by the straight line
 * there, which is never longer than the way, or by the trip's own count of what is left (`Trip.left`,
 * from the estimate said at the press), whichever comes first. Further out at a pace that would cover it
 * in under `LAST_SECONDS`: coming back in takes a breath (`DRIVE.breath`), the near floor (waited on, a
 * second or two at most) and a second's move, and 150 tiles of road are two seconds.
 */
export const LAST_STRETCH = 150;
export const LAST_SECONDS = 4;
/** Pixels of the page to a tile. */
const TILE = 16;
/** Tiles from where a drive ended the trap goes before the view goes by the ground again: driven on, not creeping onto where it stops. */
const LEAVES = 4;

/** A drive's last stretch: the place it goes to, and where it ended once it has (where it was going cleared). */
interface Stretch {
  readonly to: Place;
  ended: Place | null;
}

/** The last stretch begun, for each drive of yours out: the view stays near for the rest of the way there, and after while the trap stays where it ended. */
const lastFor = new WeakMap<Out, Stretch>();

/** Tiles out the last stretch begins at, at the trap's pace now. */
const stretch = (o: Out): number => Math.max(LAST_STRETCH, ((o.abroad.trap?.speed ?? 0) / TILE) * LAST_SECONDS);

/** A last stretch begun since it was last asked (`stretchBegan`). */
const began = { now: false };

/** Whether the last stretch to `to` has begun: once it has, for the rest of the way there; a drive sent elsewhere has its own. */
function lastStretch(o: Out, to: Place): boolean {
  const last = lastFor.get(o)?.to;
  if (last?.x === to.x && last.y === to.y) return true;
  lastFor.delete(o);
  const at = o.abroad.place;
  if (Math.min(Math.hypot(to.x - at.x, to.y - at.y) / TILE, o.trip.left ?? Infinity) > stretch(o)) return false;
  lastFor.set(o, { to, ended: null });
  began.now = true;
  return true;
}

/** Whether a drive's last stretch has begun since this was last asked: the member's own zoom from before it is let go then (`camera.ts`, `DriveZoom.forget`), so the end comes in near once; a zoom of theirs after is kept. */
export function stretchBegan(): boolean {
  const was = began.now;
  began.now = false;
  return was;
}

/** A road taken as a lane: the near step, never the driving rung. */
const near = (ground: Ground): Ground => (ground === "road" ? "lane" : ground);

/** Whether the trap is still where its last stretch ended (there, or stopped short on it): the view stays in until it is driven on from there. */
function stands(o: Out): boolean {
  const last = lastFor.get(o);
  if (last === undefined) return false;
  const at = o.abroad.place;
  const ended = (last.ended ??= { x: at.x, y: at.y });
  if (Math.hypot(at.x - ended.x, at.y - ended.y) <= LEAVES * TILE) return true;
  lastFor.delete(o);
  return false;
}

/** The ground the view goes by now, for the trap's ground `ground` (null on foot). */
export function viewGround(ground: Ground | null): Ground | null {
  const o = out();
  const trap = o?.abroad.trap ?? null;
  if (ground === null || o === null || trap === null) return ground;
  // Stopped short of where it was sent: the ground under the wheels, its last stretch over.
  if (trap.why !== null) {
    lastFor.delete(o);
    return ground;
  }
  const to = trap.goingTo;
  // On the keys: in near where its drive ended, until driven on from there; else the ground.
  if (to === null) return stands(o) ? near(ground) : ground;
  if (lastStretch(o, to)) return near(ground);
  // Out at the driving rung, held there; until then, the ground takes it out on a road.
  return drivenRoad.atRung ? "road" : ground;
}

/** Where the trap was sent when the view last took hold of you for it (`driveSetOff`), for each drive of yours out. */
const heldFor = new WeakMap<Out, Place>();

/**
 * Whether the view takes hold of you now for a drive set off (the owner's call of 12-08): the trap sent
 * somewhere new (`Trap.goingTo`), whatever sent it: a place's card, Your places, Home, a press on the map,
 * on foot or up in the trap; or you just got up into it (`gotUp`). Taken (`take`) once the view goes with you (`camera.ts`), so a drive set off
 * on foot far out is taken hold of as it sets off; until then it waits. Its drive over, the next one to
 * the same place is new.
 */
export function driveSetOff(take: boolean): boolean {
  const o = out();
  if (o === null) return false;
  // Both noted each frame, so each says its own once.
  const up = gotUp(o, take);
  return sentAnew(o, take) || up;
}

/** The drives of yours you are up for that the view has taken hold of you in (`gotUp`). */
const boarded = new WeakSet<Out>();

/**
 * Whether you have just got up into the trap: the view takes hold of you then as for a drive set off,
 * wherever it stood (the Country rung on foot included), though the trap is sent nowhere yet; else the
 * trap's own zoom would go about the screen's middle, the view let go of you far out on foot.
 */
function gotUp(o: Out, take: boolean): boolean {
  if (!o.abroad.driving) {
    boarded.delete(o);
    return false;
  }
  if (!take || boarded.has(o)) return false;
  boarded.add(o);
  return true;
}

/** Whether the trap has been sent somewhere new since the view last took hold of you for it. */
function sentAnew(o: Out, take: boolean): boolean {
  const to = o.abroad.trap?.goingTo ?? null;
  if (to === null) {
    heldFor.delete(o);
    return false;
  }
  const was = heldFor.get(o);
  if (!take || (was?.x === to.x && was.y === to.y)) return false;
  heldFor.set(o, to);
  return true;
}

/** Whether a drive of yours is on: the trap driving itself to a place, not stopped short. You watch it: the page does not rest under it while its window is yours (`main.ts`, `Loop.watch`). */
export function selfDriving(): boolean {
  const trap = out()?.abroad.trap ?? null;
  return trap !== null && trap.goingTo !== null && trap.why === null;
}
