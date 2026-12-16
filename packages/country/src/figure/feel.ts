/**
 * The numbers that tune how being somebody in the yard feels, together, each with what it is and its
 * unit. Paces themselves are core's table (`PACES`: a walk, a run, the trap's road and lane), read by
 * the rules and Leaf too; everything else here is the page's own. They were carried over from
 * Outworks (`apps/page/src/feel.ts`), which took most of them from the town.
 */
import { PACES, PIXEL_UNITS, TILE_UNITS } from "@sequoia-leaf/core";

/** Art pixels a tile. */
const TILE_PX = TILE_UNITS / PIXEL_UNITS;

/** How a figure walks and runs. */
export const GAIT = {
  /** Pixels walked between two poses of a walk: a walk's four poses are 20 pixels, and a foot comes down every 10. */
  walkPose: 5,
  /** Pixels run between two poses of a run: a longer stride, so the legs go 8 steps a second where a walk's go 6.4. */
  runPose: 8,
  /** Seconds a figure keeps going by the keys before it breaks into a run. */
  runAfter: 0.7,
  /** Pixels of a tapped way beyond which the figure runs it: ten tiles. */
  runFar: 160,
  /** Pixels before the end of a run way at which it comes down to a walk, so it arrives walking. */
  arriveWalking: 24,
  /** Seconds from a walk up to a run. */
  runUp: 0.22,
  /** Seconds a figure takes to pull up out of a run when it is told to stop: two short steps, never a slide. */
  pullUp: 0.1,
  /** How much further one way must be than the other before a figure turns to face it: stops it flickering on a diagonal. */
  turnBy: 1.25,
  /** How near the end of a way counts as there, in pixels. */
  there: 0.75,
} as const;

/**
 * How you walk by the new model (`walker.ts`): one pace, yours, from the moment a key goes down for as
 * long as it is held, and the same pace along a tapped way.
 */
export const STRIDE = {
  /** Pixels a second: a brisk walk, seven tiles. Leaf allows 128 on foot. */
  pace: 112,
  /** Seconds from standing to the pace, and from the pace to standing: soft, never a slide. */
  up: 0.06,
  down: 0.05,
  /** Pixels walked between two poses of the walk: a foot comes down every 15 pixels, seven and a half times a second. */
  pose: 7.5,
  /** Pixels along a tapped way ahead of you that you head for: each corner is rounded by about this. */
  ahead: 10,
  /** Pixels before a way's end at which you ease to stand there: half a tile. */
  ease: 8,
  /** How far aside, in pixels, you look to round the corner of something you walk into head on. */
  round: 6,
} as const;

/**
 * Which walk a yard alone has: today's (`character.ts`, false) until the game's owner has played the
 * new one (`walker.ts`) on the preview and it is turned on here. The country has the new one already.
 * A review page may turn it on for itself.
 */
export const WALKS = { yards: false };

/** How the pony trap is driven (`trap.ts`, `reins.ts`). Leaf allows a trap its road pace (core's `PACE`). */
export const DRIVE = {
  /** Its paces, in pixels a second: on a road between towns and in a lane or a town's square (core's `PACES`, which Leaf's allowance reads), and off both. */
  road: PACES.trap.road * TILE_PX,
  lane: PACES.trap.lane * TILE_PX,
  off: 288,
  /** Seconds its pace takes to settle on a new one (a change of ground, setting off): about a second, eased in and out. */
  settle: 1,
  /** Seconds it takes to draw up to standing when nothing is asked of it. */
  stop: 0.6,
  /** Seconds a road's pace is kept after the trap has left it: a breath. */
  breath: 0.5,
  /** How far beside a road's or a lane's breadth still counts as on it, in pixels: the trap's own breadth. */
  beside: 20,
  /**
   * How fast it turns, in radians a second: a right angle in about 0.4 seconds; and at speed as fast as its
   * tightest circle asks (`circle`, pixels of radius: a road's bends taken on the same line at any pace).
   */
  turn: 4,
  circle: 208,
  /** Asked to head this far or more from where it heads (radians), it turns back: it slows to standing, turns where it stands, and sets off. */
  back: 2.4,
  /** How fast it turns where it stands, in radians a second: round in about a third of a second. */
  pivot: 9,
  /** Asked to go within this of a road's own way (radians), it is turned to the road and kept on it; once on it, until asked further off than `keep`, or a branch is nearer the way asked by `branch`. */
  join: (35 * Math.PI) / 180,
  keep: (50 * Math.PI) / 180,
  branch: (12 * Math.PI) / 180,
  /** How far along the road it heads for, in pixels: so many seconds of its pace, and never less than `ahead.least`. */
  ahead: { seconds: 0.25, least: 40 },
  /** How fast it slows to stand at the end of a way it is driven by itself, and for a road's bend, in pixels a second each second. */
  brake: 1100,
  bend: 1600,
} as const;

/**
 * A finger that steers (`finger.ts`), in CSS pixels: past `tap` from where it went down it is a drag,
 * not a tap; the way is from a point that trails it by at most `reach` (so a turn back is a short move
 * of the thumb), and is kept until the finger's own way leaves it by `steady` radians (a hand's tremor
 * changes nothing). Back within `tap` of that point, it lets go, as a key let go. Until it is a drag,
 * where it went down settles after it over `settle` seconds: a thumb at rest that creeps (under 30
 * pixels a second) is never a drag; a push is.
 */
export const FINGER = { tap: 9, reach: 32, steady: 0.12, settle: 0.3 } as const;

/** A figure that is put aside hops: seconds a hop takes, and the pixels it rises. */
export const HOP = { seconds: 0.3, high: 5 } as const;

/** A figure at rest is not a statue. */
export const REST = {
  /** Seconds after stopping before it settles. */
  after: 0.5,
  /** Seconds from one breath to the next, and how long each is held. */
  breathEvery: 2.6,
  breathFor: 0.9,
  /** Seconds from one blink to the next, and how long its eyes stay shut. */
  blinkEvery: 3.7,
  blinkFor: 0.13,
} as const;

/** What one footfall, or one pull-up out of a run, raises: how many bits, how many of those two pixels across, how far they rise, and the seconds they live. */
export interface Raised {
  readonly bits: number;
  readonly big: number;
  readonly rise: number;
  readonly life: number;
}

/**
 * What feet raise from the ground, by what it is: bare ground (earth, sand, stone) gives dust, which
 * drifts up as it slows; grass gives blades, flicked up and falling back to the row they were raised
 * from, and nothing at a walk. Each is the colour of the ground it was raised from.
 */
export const UNDERFOOT: Readonly<Record<"bare" | "grass", { walk: Raised | null; run: Raised; pullUp: Raised }>> = {
  bare: {
    walk: { bits: 1, big: 0, rise: 3, life: 0.3 },
    run: { bits: 3, big: 1, rise: 4, life: 0.35 },
    pullUp: { bits: 4, big: 1, rise: 4, life: 0.35 },
  },
  grass: {
    walk: null,
    run: { bits: 1, big: 0, rise: 4, life: 0.25 },
    pullUp: { bits: 2, big: 0, rise: 4, life: 0.25 },
  },
};

/** The view, as it goes with the figure. */
export const VIEW = {
  /**
   * How fast the view closes on the figure, as a share of what is left each second. The town moves
   * its view 0.12 of the way each frame, which at 60 frames a second leaves it 7.8 pixels behind a
   * walk; this is that, worked out so that it is the same at any frame rate.
   */
  catchUp: 8.2,
  /** The most the view is left behind, in pixels: at a run it closes faster, to keep to this. */
  behindMost: 7.8,
  /**
   * A view that took hold of its figure from somewhere else closes what lies between them by this
   * share of what is left each second while the figure walks: half of it in about a third of a second.
   */
  gather: 2.2,
  /** The same when the player asked for the view back: all but there in a second. */
  home: 5,
  /** The same while the figure is off the screen: it is in sight within about half a second, by a glide. */
  bringIn: 7,
  /** How far inside the screen's edge a figure must be to count as in sight, in pixels: a figure and a half. */
  inSight: 36,
  /**
   * How the view looks ahead of a moving trap, so the road is seen coming: the way it heads, where its
   * pace takes it in so many seconds, but never more than a third of half the clear part of the view
   * each way (`most`), so the trap is never nearer an edge of what the interface leaves clear than a
   * third of its length that way; worked out in fixed steps, settling without overshoot in `settle` seconds.
   */
  ahead: { seconds: 0.35, most: 1 / 3, settle: 0.8 },
} as const;

/** The shade on the ground under a figure: its colour, the town's. */
export const SHADE = "rgba(20,10,28,0.34)";

/** How fast the trap may turn at a pace, in radians a second: `DRIVE.turn`, and at speed as its tightest circle asks. */
export const turnAt = (pace: number): number => Math.max(DRIVE.turn, pace / DRIVE.circle);

/** The fastest the trap takes an arc of radius `r` (pixels): any pace where it is no tighter than its circle; else as `DRIVE.turn` allows. */
export const arcPace = (r: number): number => (r >= DRIVE.circle ? Number.POSITIVE_INFINITY : DRIVE.turn * r);
