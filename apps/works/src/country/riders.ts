// Other members on their rides, as Leaf tells them (`/v1/game/world/rides`: kept there in memory only, never written).
// A ride is a pure value of route and start (`ride.ts`), drawn on this page's own clock: Leaf is asked every few
// seconds, never a frame, and a frame makes nothing new.
import type { Painter } from "@sequoia-leaf/kit/painter.ts";
import type { Body } from "@sequoia-leaf/kit/skin.ts";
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

/** A member on a ride: whose, and the ride on this page's clock. */
interface Rider {
  readonly id: string;
  readonly name: string;
  readonly ride: Ride;
}

const held: { riders: readonly Rider[]; world: World | null; now: number; screen: number } = {
  riders: [],
  world: null,
  now: 0,
  screen: 16,
};
const seen: Seen[] = Array.from({ length: KEPT }, () => ({
  x: 0,
  y: 0,
  heading: 0,
  speed: 0,
  wheel: 0,
  arrived: false,
}));
const drivers: (Body | null)[] = Array.from({ length: KEPT }, () => null);
const near = new Float64Array(KEPT);
const riders: Riders = { seen, driver: drivers, order: new Int32Array(KEPT), count: 0 };

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/**
 * Leaf's rides (`{ rides: [...] }`) kept, each set on this page's clock (`now`, seconds) from how long ago it left. A
 * ride as it was is kept as it was, so its route is not planned again; one that does not read on the world is left out.
 */
export function heardRides(w: World, body: unknown, now: number): void {
  const list = isRecord(body) && Array.isArray(body.rides) ? body.rides : [];
  const out: Rider[] = [];
  for (const r of list) {
    if (out.length >= KEPT) break;
    if (!isRecord(r) || typeof r.player !== "string" || typeof r.name !== "string" || !isRecord(r.from)) continue;
    const { edge, s, dir, speed, heading } = r.from;
    if (!num(edge) || !num(s) || (dir !== 1 && dir !== -1) || !num(speed) || !num(heading) || !num(r.to)) continue;
    if (!num(r.ago) || w.edges[edge] === undefined || w.nodes[r.to] === undefined) continue;
    const left = now - r.ago;
    const was = held.riders.find((x) => x.id === r.player);
    const same =
      was !== undefined &&
      was.ride.to === r.to &&
      was.ride.from.edge === edge &&
      was.ride.from.s === s &&
      Math.abs(was.ride.left - left) < 0.5;
    out.push(
      same
        ? was
        : {
            id: r.player,
            name: r.name,
            ride: { from: { edge, s, dir, speed, heading }, to: r.to, left },
          },
    );
  }
  [held.riders, held.world] = [out, w];
}

/** Each frame: where each member is now, and the nearest `DRAWN` to the middle of the view in order; making nothing. */
function nearest(cam: Camera): void {
  const w = held.world;
  const all = held.riders;
  let m = 0;
  for (let i = 0; i < all.length && i < KEPT; i++) {
    const r = all[i];
    const s = seen[i];
    if (w === null || r === undefined || s === undefined) continue;
    seenInto(w, r.ride, held.now, s);
    if (s.arrived) continue;
    // Their own figure once it has come (the plain one till then; none while that is made).
    drivers[i] = SKINS.of(r.id, r.name);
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
  drawRidersOn(gl, cam, w, h, riders, held.now, held.screen);
};

/** Other members' traps, where their rides have them at `now` (seconds, this page's clock), into the painter's frame. */
export function drawRiders(p: Painter, corner: Pt, now: number): void {
  if (held.riders.length === 0) return;
  held.now = now;
  held.screen = (S.view.z / S.view.dpr) * TILE;
  inWorld(p, corner, drawn);
}

/** How many members' rides are kept, and how many the last frame drew: for a review page. */
export const ridersShown = (): { kept: number; drawn: number } => ({ kept: held.riders.length, drawn: riders.count });
