/**
 * Live figures in a Works yard's visit room (`visit:works:<owner>`):
 * - On the owner's page (`you()` present), sends their figure's live position, facing, and pose.
 * - On a visitor's page (and any page sharing the room), renders everyone else who has reported a
 *   position, with their skin, shadow, smooth fade-in/out, zoomed-out map dot, and nametag.
 */
import { RUN } from "@sequoia-leaf/factory";
import { Flag, type LiveMember, type LiveRoom, type LiveStatus, type Step } from "@sequoia-leaf/kit/realtime.ts";
import { type Dir, FOOT_X, FOOT_Y, POSE, posed } from "@sequoia-leaf/kit/skin.ts";
import type { Ctx, Pt } from "@sequoia-leaf/kit/util.ts";

import { activeYard } from "../outposts/active.ts";
import { S, seenFrom } from "../state.ts";
import { type Neighbour, Neighbours, present } from "./neighbours.ts";
import { writePlate } from "./plate.ts";
import { SKINS } from "./skins.ts";
import { type Put, shadeOf, you } from "./you.ts";

/** Bit in `Motion.flags` marking that the figure is hopped off the ground (smaller shadow). */
const FLAG_HOP = 2;
/** After this many milliseconds disconnected, remote figures fade away rather than freezing in place. */
const ALONE_AFTER = 5000;
/** Fade-in and fade-out speed (alpha per second). */
const FADE_RATE = 4;
/** Number of poses defined in the kit's skin sheet (`POSE.stand`..`POSE.blink`). */
const POSE_MAX = POSE.blink;

/** A remote player rendered in the yard: where, the way they go or face (radians from east, for a marker's nose far out), and how much of them shows. */
export interface RemoteFigure {
  readonly member: LiveMember;
  readonly x: number;
  readonly y: number;
  readonly head: number;
  readonly alpha: number;
}

/** Pixels a second under which a remote figure is standing, and faces its way rather than going one. */
const STANDING = 8;
/** The way each of a figure's four ways (down, left, right, up) points, in radians from east. */
const WAY_HEAD = [Math.PI / 2, Math.PI, 0, -Math.PI / 2] as const;

interface Fellow extends Neighbour {
  x: number;
  y: number;
  /** The way it last went, in radians from east, while it goes; null standing. */
  going: number | null;
  way: Dir;
  pose: number;
  up: boolean;
  alpha: number;
  seen: boolean;
}

interface OwnerSent {
  x: number;
  y: number;
  needSend: boolean;
}

const liveState: {
  room: LiveRoom | null;
  owner: OwnerSent;
  fellows: Neighbours<Fellow>;
  visible: RemoteFigure[];
} = {
  room: null,
  owner: { x: 0, y: 0, needSend: true },
  fellows: new Neighbours(makeFellow),
  visible: [],
};

// The room belongs to the member. Positions in successive yards are never one movement.
activeYard.use(() => {
  liveState.owner.needSend = true;
});

const clampDir = (n: number): Dir => (n === 1 || n === 2 || n === 3 ? n : 0);
const clampPose = (n: number): number => (Number.isInteger(n) && n >= 0 && n <= POSE_MAX ? n : POSE.stand);

function makeFellow(member: LiveMember): Fellow {
  return {
    waiting: 0,
    member,
    x: 0,
    y: 0,
    going: null,
    way: 0,
    pose: POSE.stand,
    up: false,
    alpha: 0,
    seen: false,
    leaving: false,
  };
}

/** Attaches the yard's live room so motion can be broadcast and remote figures sampled. */
export function attachLive(room: LiveRoom | null): void {
  liveState.room = room;
  liveState.owner.needSend = true;
  liveState.fellows.clear();
  liveState.visible.length = 0;
}

/** Detaches the yard's live room and clears all remote figures. */
export function detachLive(): void {
  attachLive(null);
}

/** Handles the room's welcome roster, keeping skins for players still present. */
export function onLiveWelcome(myId: number, roster: readonly LiveMember[], restarted = false): void {
  liveState.owner.needSend = true;
  liveState.fellows.welcome(myId, roster, restarted);
}

/** Handles a player joining the yard's live room. */
export function onLiveJoined(member: LiveMember): void {
  liveState.fellows.meet(member);
}

/** Handles a player leaving the yard's live room. */
export function onLiveLeft(id: number): void {
  liveState.fellows.left(id);
}

/** Handles a room connection status change. */
export function onLiveStatus(status: LiveStatus): void {
  if (status === "replaced" || status === "signedout") {
    liveState.room = null;
    for (const f of liveState.fellows.people.values()) f.leaving = true;
  }
}

function sendOwner(room: LiveRoom, dt: number): void {
  const c = you();
  if (!c) return;
  const o = liveState.owner;
  const dx = c.x - o.x;
  const dy = c.y - o.y;
  const dist = Math.hypot(dx, dy);
  const jumped = o.needSend || (dt > 0 && dist > Math.max(12, RUN * dt * 2.5));
  const vx = !jumped && c.moving && dt > 0 ? dx / dt : 0;
  const vy = !jumped && c.moving && dt > 0 ? dy / dt : 0;
  const flags = (c.moving ? Flag.Moving : 0) | (c.lift > 2 ? FLAG_HOP : 0);
  const step: Step = { x: c.x, y: c.y, vx, vy, facing: c.way, pose: c.pose, flags };
  o.x = c.x;
  o.y = c.y;
  o.needSend = false;
  room.move(step, jumped);
}

function stepFellows(room: LiveRoom | null, dt: number, dropped: boolean): void {
  liveState.visible.length = 0;
  for (const f of liveState.fellows.people.values()) {
    if (dropped) f.leaving = true;
    if (present(f, dt) && room) {
      const m = room.sample(f.member.id);
      if (m !== null) {
        f.x = m.x;
        f.y = m.y;
        f.going = Math.hypot(m.vx, m.vy) >= STANDING ? Math.atan2(m.vy, m.vx) : null;
        f.way = clampDir(m.facing);
        f.pose = clampPose(m.pose);
        f.up = (m.flags & FLAG_HOP) !== 0;
        f.seen = (m.flags & Flag.InCountry) === 0;
      }
    }
    if (f.leaving) {
      f.alpha = Math.max(0, f.alpha - dt * FADE_RATE);
      if (f.alpha <= 0) {
        liveState.fellows.forget(f);
        continue;
      }
    } else if (f.seen) {
      f.alpha = Math.min(1, f.alpha + dt * FADE_RATE);
    }
    if (f.seen && f.alpha > 0) {
      liveState.visible.push({ member: f.member, x: f.x, y: f.y, head: f.going ?? WAY_HEAD[f.way], alpha: f.alpha });
    }
  }
}

/** Advances owner motion broadcast and remote figure sampling/fading for one frame. */
export function stepOthers(dt: number): void {
  SKINS.frame();
  const room = liveState.room;
  const state = room?.state();
  const live = state?.at === "in";
  if (room && live) sendOwner(room, dt);
  const dropped =
    state !== undefined &&
    ((state.at === "down" && !state.restarting && state.ms >= ALONE_AFTER) || state.at === "gone");
  stepFellows(room, dt, dropped);
}

/** Draws every visible remote player among the yard's standing sprites. */
export function drawOthers(put: Put, cx: number, cy: number): void {
  for (const f of liveState.fellows.people.values()) {
    const body = f.seen && f.alpha > 0 ? SKINS.of(f.member.player, f.member.name) : null;
    if (body === null) continue;
    const x = seenFrom(f.x) - cx;
    const foot = seenFrom(f.y) - cy;
    put(shadeOf(f.up), x - 4, foot - 2, f.y - 3, f.alpha);
    const frame = posed(body, f.way, f.pose);
    if (frame) put(frame, x - FOOT_X, foot - FOOT_Y, f.y, f.alpha);
  }
}

/** Every remote figure currently visible in the yard, for map dots and nametags. */
export const visibleOthers = (): readonly RemoteFigure[] => liveState.visible;

/** Where a specific player (typically the yard's owner) is currently standing live, or null if not present. */
export function livePositionOf(playerId: string): Pt | null {
  for (const f of liveState.visible) {
    if (f.member.player === playerId) return { x: f.x, y: f.y };
  }
  return null;
}

/** Queues crisp nameplates over any live players visible in the yard, returning their cache key part. */
export function otherNameplates(
  ctx: Ctx,
  cx: number,
  cy: number,
  z: number,
  px: number,
  wide: number,
  todo: (() => void)[],
): string {
  const others = liveState.visible;
  if (others.length === 0) return "";
  let key = "";
  const near = z >= 1;
  for (const f of others) {
    const hx = Math.round((f.x - cx) * z);
    const hy = near ? Math.round((f.y - cy - 24) * z) - 2 * px : Math.round((f.y - cy) * z) - 6 * px;
    if (hx < -80 * px || hx > wide + 80 * px || hy < -20 * px || hy > ctx.canvas.height + 20 * px) continue;
    const alpha = Math.round(f.alpha * 100) / 100;
    const name = f.member.name;
    const isOwner = S.visiting?.id === f.member.player;
    key += `|o:${name}|${hx},${hy},${alpha},${isOwner ? 1 : 0}`;
    todo.push(() => writePlate(ctx, name, hx, hy, alpha, px, isOwner));
  }
  return key;
}
