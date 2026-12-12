// Other members on their rides, as Leaf tells them (`/v1/game/world/rides`: kept there in memory only, never written).
// A ride is a pure value of route and start (`ride.ts`), drawn on this page's own clock: Leaf is asked every few
// seconds, never a frame, and a frame makes nothing new.
import type { Painter } from "@sequoia-leaf/kit/painter.ts";
import type { Pt } from "@sequoia-leaf/kit/util.ts";
import type { World } from "@sequoia-leaf/world";
import { type Ride, type Seen, seenInto } from "@sequoia-leaf/world/ride";

import { TILE } from "../art/belts.ts";
import { SKINS } from "../figure/skins.ts";
import { S } from "../state.ts";
import { type Camera, inWorld } from "../view/camera.ts";
import { drawRidersOn, type Riders } from "./trap.ts";

/** The most members' rides kept as Leaf tells them, and the most drawn, nearest the middle of the view first. */
const KEPT = 64;
export const DRAWN = 20;
/**
 * Seconds of a ride's time made up each second while this page's judgement of when it left moves: a fifth, too little
 * to see, so a trap never jumps when an answer came quicker than the ones before.
 */
export const EASE = 0.2;

/**
 * A member on a ride: whose, which of their rides (Leaf's number for it, up with each one they send), and the ride as
 * this page first heard it. When it left on this page's clock is judged from each answer as the moment it was heard
 * less how long ago Leaf said it left; an answer that came slowly judges it later, so the soonest so far is the nearest
 * (`soonest`), and the trap is drawn as if it left at `shown`, eased toward it.
 */
export interface Rider {
  readonly id: string;
  readonly name: string;
  readonly n: number;
  readonly ride: Ride;
  soonest: number;
  shown: number;
}

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/**
 * Leaf's rides (`{ rides: [...] }`) heard at `now` (seconds, this page's clock), as the riders `was` were: a ride Leaf
 * numbers as before is the same ride, its route not planned again, whatever its times say; a new number, a new ride.
 * One that does not read on the world is left out.
 */
export function heardInto(was: readonly Rider[], w: World, body: unknown, now: number): Rider[] {
  const list = isRecord(body) && Array.isArray(body.rides) ? body.rides : [];
  const out: Rider[] = [];
  for (const r of list) {
    if (out.length >= KEPT) break;
    if (!isRecord(r) || typeof r.player !== "string" || typeof r.name !== "string" || !isRecord(r.from)) continue;
    const { edge, s, dir, speed, heading } = r.from;
    if (!num(edge) || !num(s) || (dir !== 1 && dir !== -1) || !num(speed) || !num(heading) || !num(r.to)) continue;
    if (!num(r.ago) || !num(r.n) || w.edges[edge] === undefined || w.nodes[r.to] === undefined) continue;
    const left = now - r.ago;
    const same = was.find((x) => x.id === r.player && x.n === r.n);
    if (same !== undefined) {
      same.soonest = Math.min(same.soonest, left);
      out.push(same);
      continue;
    }
    const ride: Ride = { from: { edge, s, dir, speed, heading }, to: r.to, left };
    out.push({ id: r.player, name: r.name, n: r.n, ride, soonest: left, shown: left });
  }
  return out;
}

/** Eases when the rider is drawn as having left toward the soonest judged, by at most `EASE` a second over `dt` seconds. */
export function easeRider(r: Rider, dt: number): void {
  const off = r.soonest - r.shown;
  const most = EASE * dt;
  r.shown += off > most ? most : off < -most ? -most : off;
}

/** The moment of the rider's ride at `now` on this page's clock, as the ride's own `left` reads it. */
export const rideMoment = (r: Rider, now: number): number => now - (r.shown - r.ride.left);

const held: {
  riders: readonly Rider[];
  /** Founders, by player, from the claims (`foundersRiding`): their traps fly the founder's banner. */
  founders: ReadonlySet<string>;
  world: World | null;
  now: number;
  last: number;
  screen: number;
  until: number;
} = {
  riders: [],
  founders: new Set(),
  world: null,
  now: 0,
  last: 0,
  screen: 16,
  until: 0,
};
const seen: Seen[] = Array.from({ length: KEPT }, () => ({
  x: 0,
  y: 0,
  heading: 0,
  speed: 0,
  wheel: 0,
  arrived: false,
}));
const ids: string[] = Array.from({ length: KEPT }, () => "");
const near = new Float64Array(KEPT);
const riders: Riders = {
  seen,
  ids,
  // Asked only of a rider drawn close in on the frame (`drawRidersOn`): their own figure once it has come.
  driverOf: (i) => {
    const r = held.riders[i];
    return r === undefined ? null : SKINS.of(r.id, r.name);
  },
  plain: () => SKINS.plain(),
  founder: (i) => held.founders.has(held.riders[i]?.id ?? ""),
  order: new Int32Array(KEPT),
  count: 0,
};

/** The founders among the members, from the claims as last read: whose traps fly the founder's banner. */
export function foundersRiding(players: ReadonlySet<string>): void {
  held.founders = players;
}

/** Leaf's rides heard at `now` (seconds, this page's clock), kept for the frames to draw. */
export function heardRides(w: World, body: unknown, now: number): void {
  held.riders = heardInto(held.riders, w, body, now);
  held.world = w;
}

/** Each frame: where each member is now, and the nearest `DRAWN` to the middle of the view in order; making nothing. */
function nearest(cam: Camera): void {
  const w = held.world;
  const all = held.riders;
  const dt = Math.min(0.25, Math.max(0, held.now - held.last));
  let m = 0;
  for (let i = 0; i < all.length && i < KEPT; i++) {
    const r = all[i];
    const s = seen[i];
    if (w === null || r === undefined || s === undefined) continue;
    easeRider(r, dt);
    seenInto(w, r.ride, rideMoment(r, held.now), s);
    if (s.arrived) continue;
    ids[i] = r.id;
    near[i] = (s.x - cam.x) ** 2 + (s.y - cam.y) ** 2;
    riders.order[m++] = i;
  }
  // The nearest first: a few passes of picking the least, no more than are drawn.
  const count = Math.min(m, DRAWN);
  for (let n = 0; n < count; n++) {
    let best = n;
    for (let k = n + 1; k < m; k++)
      if ((near[riders.order[k] ?? 0] ?? 0) < (near[riders.order[best] ?? 0] ?? 0)) best = k;
    const t = riders.order[n] ?? 0;
    riders.order[n] = riders.order[best] ?? 0;
    riders.order[best] = t;
  }
  riders.count = count;
}

const drawn = (gl: WebGL2RenderingContext, cam: Camera, w: number, h: number): void => {
  nearest(cam);
  drawRidersOn(gl, cam, w, h, riders, held.now, held.screen, held.until);
};

/**
 * Other members' traps, where their rides have them at `now` (seconds, this page's clock), into the painter's frame;
 * their figures made ahead after the drawing till `until` (ms, `performance.now`: the frame's share, `aheadUntil`).
 */
export function drawRiders(p: Painter, corner: Pt, now: number, until: number): void {
  if (held.riders.length === 0) return;
  held.until = until;
  held.last = held.now;
  held.now = now;
  held.screen = (S.view.z / S.view.dpr) * TILE;
  inWorld(p, corner, drawn);
}

/** How many members' rides are kept, and how many the last frame drew: for a review page. */
export const ridersShown = (): { kept: number; drawn: number } => ({ kept: held.riders.length, drawn: riders.count });
