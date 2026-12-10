// What items draw in the room, the same on every page: a gadget's show (the cone rattling, the emerald tossed, the
// shower), and what is worn (a plate, a bubble, a trail). Nothing here works while nobody uses or wears anything:
// shows end, and worn looks are only looked up for people drawn.

import { CREAM, GOLD, GREEN, LEAF } from "@sequoia-leaf/kit/palette.ts";
import { type BubbleLook, PLAIN_BUBBLE } from "@sequoia-leaf/kit/signs.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import { clamp, type Ctx } from "@sequoia-leaf/kit/util.ts";

import { headOf, onScreen } from "./actors.ts";
import { bit, sparkle } from "./fx.ts";
import { type Actor, G } from "./game.ts";
import { gpuCanvas } from "./gpu.ts";
import { BUBBLES, heldArt, type PlateLook, PLATES } from "./itemart.ts";
import { anyWorn, wornLook } from "./shelf.ts";
import { momentOf, type Show, showFor } from "./wares.ts";

interface Playing {
  a: Actor;
  show: NonNullable<Show>;
  t: number;
  said: "question" | "answer" | null;
  shed: number;
}

const playing: Playing[] = [];
const clock = { t: -1 };

const near = (a: Actor): boolean => a.you || onScreen(a.x, a.y);

/** Starts a use's show on `a`, ending one still running there; one sound, heard when it is near. */
export function playShow(a: Actor, show: NonNullable<Show>): void {
  const i = playing.findIndex((p) => p.a === a);
  if (i >= 0) playing.splice(i, 1);
  playing.push({ a, show, t: 0, said: null, shed: 0 });
  if (!near(a)) return;
  if (show.is === "cone") sfx.clack();
  else if (show.is === "toss") sfx.whoosh();
  else if (show.is === "shower") sfx.rustle();
  else sfx.twinkle();
}

export const showsPlaying = (): number => playing.length;

const LEAVES = [GREEN[4], LEAF, GOLD[1], GOLD[0]] as const;

function shower(a: Actor, p: Playing, dt: number): void {
  p.shed += dt;
  if (!near(a)) return;
  for (; p.shed >= 0.025; p.shed -= 0.025)
    bit({
      x: a.x + (Math.random() - 0.5) * 48,
      y: a.y - 40 - Math.random() * 12,
      vx: (Math.random() - 0.5) * 8,
      vy: 10 + Math.random() * 8,
      pull: 16,
      drag: 0.6,
      ttl: 1.8 + Math.random() * 0.5,
      col: LEAVES[Math.floor(Math.random() * LEAVES.length)] ?? LEAF,
      size: 2,
      flutter: 2 + Math.random() * 3,
    });
}

function drawHeld(ctx: Ctx, p: Playing, z: number, cx: number, cy: number): void {
  const m = momentOf(p.show, p.t);
  if (m.says !== null && m.says !== p.said && m.words !== null) {
    p.said = m.says;
    // Said in the user's own bubble; set here, not with `say`, so the show stays one sound.
    p.a.say = m.words;
    p.a.sayFor = Math.max(0.5, showFor(p.show) - p.t);
    if (m.says === "answer" && p.show.is === "toss" && near(p.a)) sfx.plop();
  }
  if (m.held === null || p.a.away || p.a.alpha < 0.05 || !near(p.a)) return;
  const art = heldArt();
  const flying = m.lift > 0;
  const img = m.held === "cone" ? art.cone : flying && Math.floor(p.t / 0.08) % 2 === 1 ? art.edge : art.face;
  const at = p.a.seat ?? p.a;
  const shake = m.shake > 0 ? Math.round(Math.sin(p.t * 70)) : 0;
  // Held up beside the head, clear of the name plate above it.
  const x = at.x + p.a.aside.x + 8 + shake;
  const y = at.y + p.a.aside.y - headOf(p.a) + 3 - Math.round(img.height / 2) - Math.round(m.lift * 16);
  const left = showFor(p.show) - p.t;
  ctx.globalAlpha = p.a.alpha * clamp(left / 0.4, 0, 1);
  ctx.drawImage(
    gpuCanvas(img),
    Math.round((x - cx) * z - (img.width / 2) * z),
    Math.round((y - cy) * z),
    img.width * z,
    img.height * z,
  );
  ctx.globalAlpha = 1;
}

const walkedAt = new WeakMap<Actor, number>();
const FIREFLY = [GOLD[2], LEAF, GOLD[1]] as const;

function trail(a: Actor, look: string): void {
  const was = walkedAt.get(a);
  if (was !== undefined && a.walked - was < 4 && a.walked >= was) return;
  walkedAt.set(a, a.walked);
  if (was === undefined) return;
  const x = a.x + (Math.random() - 0.5) * 6;
  const y = a.y - 2 - Math.random() * 3;
  if (look === "fireflies")
    bit({
      x,
      y: y - 6,
      vx: (Math.random() - 0.5) * 6,
      vy: -4 - Math.random() * 4,
      drag: 1,
      ttl: 0.9 + Math.random() * 0.3,
      col: FIREFLY[Math.floor(Math.random() * FIREFLY.length)] ?? LEAF,
      glow: true,
      flutter: 3,
    });
  else if (look === "leaves")
    bit({
      x,
      y,
      vx: (Math.random() - 0.5) * 10,
      vy: -3 - Math.random() * 3,
      pull: 12,
      drag: 1.5,
      ttl: 0.8 + Math.random() * 0.3,
      col: LEAVES[Math.floor(Math.random() * LEAVES.length)] ?? LEAF,
      size: 2,
      flutter: 2,
    });
  else bit({ x, y, vy: -4, drag: 2, ttl: 0.6, col: CREAM });
}

/**
 * Called once a frame with the words, over everybody: steps and draws the shows playing, and drops the trails of those
 * walking on screen. With no show playing and nothing worn, it returns at once.
 */
export function drawItemFx(ctx: Ctx, z: number, cx: number, cy: number, people: readonly Actor[]): void {
  const dt = clock.t < 0 ? 0 : clamp(G.t - clock.t, 0, 0.25);
  clock.t = G.t;
  for (let i = playing.length - 1; i >= 0; i--) {
    const p = playing[i];
    if (!p) continue;
    p.t += dt;
    if (p.t >= showFor(p.show) || p.a.away) {
      playing.splice(i, 1);
      continue;
    }
    if (p.show.is === "shower") shower(p.a, p, dt);
    else if (p.show.is === "sparkle") {
      if (p.shed === 0 && near(p.a)) sparkle(p.a.x, p.a.y - 14, 10);
      p.shed = 1;
    } else drawHeld(ctx, p, z, cx, cy);
  }
  if (!anyWorn()) return;
  for (const a of people) {
    if (!a.moving || a.away || a.alpha < 0.5 || a.folk) continue;
    const look = wornLook(a.id, "trail");
    if (look !== null && onScreen(a.x, a.y)) trail(a, look);
  }
}

/** The plate `a` wears, or null for the plain one. */
export function plateOf(a: Actor): PlateLook | null {
  if (a.folk || !anyWorn()) return null;
  const look = wornLook(a.id, "plate");
  return look === null ? null : (PLATES[look] ?? null);
}

/** Paints a worn name plate behind the name: a tinted fill, its border, a fleck in two corners. */
export function paintPlate(
  ctx: Ctx,
  look: PlateLook,
  box: { x: number; y: number; w: number; h: number },
  px: number,
  alpha: number,
): void {
  ctx.globalAlpha = alpha * 0.9;
  ctx.fillStyle = look.edge;
  ctx.fillRect(box.x, box.y, box.w, box.h);
  ctx.fillStyle = look.fill;
  ctx.fillRect(box.x + px, box.y + px, box.w - 2 * px, box.h - 2 * px);
  ctx.fillStyle = look.fleck;
  ctx.fillRect(box.x + px, box.y + px, px, px);
  ctx.fillRect(box.x + box.w - 2 * px, box.y + box.h - 2 * px, px, px);
  ctx.globalAlpha = alpha;
}

/** How `player`'s speech bubbles are painted: their worn bubble's look, or the plain one. The chat page calls this too. */
export function bubbleLookOf(player: string): BubbleLook {
  if (!anyWorn()) return PLAIN_BUBBLE;
  const look = wornLook(player, "bubble");
  return look === null ? PLAIN_BUBBLE : (BUBBLES[look] ?? PLAIN_BUBBLE);
}
