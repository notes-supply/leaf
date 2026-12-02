/**
 * Live figures in a Works yard's visit room (`visit:works:<owner>`):
 * - On the owner's page (`you()` present), sends their figure's live position, facing, and pose.
 * - On a visitor's page (and any page sharing the room), renders everyone else who has reported a
 *   position, with their skin, shadow, smooth fade-in/out, zoomed-out map dot, and nametag.
 */
import { RUN } from "@sequoia-leaf/factory";
import { CREAM, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { Flag, type LiveMember, type LiveRoom, type LiveStatus, type Step } from "@sequoia-leaf/kit/realtime.ts";
import {
  bake,
  type Body,
  type Dir,
  FOOT_X,
  FOOT_Y,
  lookFor,
  paintSkin,
  POSE,
  posed,
  skinFigure,
} from "@sequoia-leaf/kit/skin.ts";
import { widthOf, write } from "@sequoia-leaf/kit/text.ts";
import { clamp, type Ctx, type Pt } from "@sequoia-leaf/kit/util.ts";

import { S, seenFrom } from "../state.ts";
import { type Put, shadeOf, you } from "./you.ts";

/** Bit in `Motion.flags` marking that the figure is hopped off the ground (smaller shadow). */
const FLAG_HOP = 2;
/** After this many milliseconds disconnected, remote figures fade away rather than freezing in place. */
const ALONE_AFTER = 5000;
/** Fade-in and fade-out speed (alpha per second). */
const FADE_RATE = 4;
/** Number of poses defined in the kit's skin sheet (`POSE.stand`..`POSE.blink`). */
const POSE_MAX = POSE.blink;

/** A remote player rendered in the yard. */
export interface RemoteFigure {
  readonly member: LiveMember;
  readonly x: number;
  readonly y: number;
  readonly alpha: number;
}

interface Fellow {
  readonly member: LiveMember;
  body: Body | null;
  x: number;
  y: number;
  way: Dir;
  pose: number;
  up: boolean;
  alpha: number;
  seen: boolean;
  leaving: boolean;
}

interface OwnerSent {
  x: number;
  y: number;
  needSend: boolean;
}

const liveState: {
  room: LiveRoom | null;
  me: number | null;
  owner: OwnerSent;
  fellows: Map<number, Fellow>;
  skins: Map<string, Body>;
  visible: RemoteFigure[];
} = {
  room: null,
  me: null,
  owner: { x: 0, y: 0, needSend: true },
  fellows: new Map(),
  skins: new Map(),
  visible: [],
};

const clampDir = (n: number): Dir => (n === 1 || n === 2 || n === 3 ? n : 0);
const clampPose = (n: number): number => (Number.isInteger(n) && n >= 0 && n <= POSE_MAX ? n : POSE.stand);

function loadSkinFor(fellow: Fellow): void {
  const cached = liveState.skins.get(fellow.member.player);
  if (cached) {
    fellow.body = cached;
    return;
  }
  if (typeof document === "undefined") return;
  fellow.body = bake(paintSkin(lookFor(fellow.member.name)));
  skinFigure(fellow.member.player, (body) => {
    if (liveState.skins.size >= 64) liveState.skins.clear();
    liveState.skins.set(fellow.member.player, body);
    fellow.body = body;
  });
}

function addFellow(member: LiveMember): void {
  const existing = liveState.fellows.get(member.id);
  if (existing && existing.member.player === member.player) {
    existing.leaving = false;
    return;
  }
  const fellow: Fellow = {
    member,
    body: null,
    x: 0,
    y: 0,
    way: 0,
    pose: POSE.stand,
    up: false,
    alpha: 0,
    seen: false,
    leaving: false,
  };
  liveState.fellows.set(member.id, fellow);
}

/** Attaches the yard's live room so motion can be broadcast and remote figures sampled. */
export function attachLive(room: LiveRoom | null): void {
  liveState.room = room;
  liveState.me = null;
  liveState.owner.needSend = true;
  liveState.fellows.clear();
  liveState.visible.length = 0;
}

/** Detaches the yard's live room and clears all remote figures. */
export function detachLive(): void {
  attachLive(null);
}

/** Handles the room's welcome roster, keeping skins for players still present. */
export function onLiveWelcome(myId: number, roster: readonly LiveMember[]): void {
  liveState.me = myId;
  liveState.owner.needSend = true;
  const present = new Set<number>();
  for (const m of roster) {
    if (m.id === myId) continue;
    present.add(m.id);
    addFellow(m);
  }
  for (const [id, f] of liveState.fellows) {
    if (!present.has(id)) f.leaving = true;
  }
}

/** Handles a player joining the yard's live room. */
export function onLiveJoined(member: LiveMember): void {
  if (member.id === liveState.me) return;
  addFellow(member);
}

/** Handles a player leaving the yard's live room. */
export function onLiveLeft(id: number): void {
  const f = liveState.fellows.get(id);
  if (f) f.leaving = true;
}

/** Handles a room connection status change. */
export function onLiveStatus(status: LiveStatus): void {
  if (status === "replaced" || status === "signedout") {
    liveState.room = null;
    for (const f of liveState.fellows.values()) f.leaving = true;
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
  for (const [id, f] of liveState.fellows) {
    if (dropped) f.leaving = true;
    if (!f.leaving && room) {
      const m = room.sample(id);
      if (m !== null) {
        if (!f.seen) loadSkinFor(f);
        f.x = m.x;
        f.y = m.y;
        f.way = clampDir(m.facing);
        f.pose = clampPose(m.pose);
        f.up = (m.flags & FLAG_HOP) !== 0;
        f.seen = true;
      }
    }
    if (f.leaving) {
      f.alpha = Math.max(0, f.alpha - dt * FADE_RATE);
      if (f.alpha <= 0) {
        liveState.fellows.delete(id);
        continue;
      }
    } else if (f.seen) {
      f.alpha = Math.min(1, f.alpha + dt * FADE_RATE);
    }
    if (f.seen && f.alpha > 0) {
      liveState.visible.push({ member: f.member, x: f.x, y: f.y, alpha: f.alpha });
    }
  }
}

/** Advances owner motion broadcast and remote figure sampling/fading for one frame. */
export function stepOthers(dt: number): void {
  const room = liveState.room;
  const state = room?.state();
  const live = state?.at === "in";
  if (room && live) sendOwner(room, dt);
  const dropped = state !== undefined && ((state.at === "down" && state.ms >= ALONE_AFTER) || state.at === "gone");
  stepFellows(room, dt, dropped);
}

/** Draws every visible remote player among the yard's standing sprites. */
export function drawOthers(put: Put, cx: number, cy: number): void {
  for (const f of liveState.fellows.values()) {
    if (!f.seen || f.alpha <= 0 || !f.body) continue;
    const x = seenFrom(f.x);
    const foot = seenFrom(f.y);
    put(shadeOf(f.up), x - 4 - cx, foot - 2 - cy, f.y - 3, f.alpha);
    const frame = posed(f.body, f.way, f.pose);
    if (frame) put(frame, x - FOOT_X - cx, foot - FOOT_Y - cy, f.y, f.alpha);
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
  const pad = 2 * px;
  const near = z >= 1;
  for (const f of others) {
    const hx = Math.round((f.x - cx) * z);
    const hy = near ? Math.round((f.y - cy - 24) * z) - 2 * px : Math.round((f.y - cy) * z) - 6 * px;
    if (hx < -80 * px || hx > wide + 80 * px || hy < -20 * px || hy > ctx.canvas.height + 20 * px) continue;
    const alpha = Math.round(f.alpha * 100) / 100;
    const name = f.member.name;
    const isOwner = S.visiting?.id === f.member.player;
    key += `|o:${name}|${hx},${hy},${alpha},${isOwner ? 1 : 0}`;
    todo.push(() => {
      const tw = widthOf(ctx, name, px);
      const w = tw + 6 * px;
      const h = 12 * px;
      const x = clamp(hx - Math.round(w / 2), pad, Math.max(pad, wide - w - pad));
      const y = clamp(hy - h, pad, Math.max(pad, ctx.canvas.height - h - pad));
      ctx.globalAlpha = alpha * 0.72;
      ctx.fillStyle = INK;
      ctx.fillRect(x, y, w, h);
      ctx.globalAlpha = alpha;
      write(ctx, name, x + 3 * px, y + 2 * px, { px, colour: isOwner ? GOLD[2] : CREAM, shadow: false });
      ctx.globalAlpha = 1;
    });
  }
  return key;
}
