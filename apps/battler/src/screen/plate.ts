import { BARK, CORAL, CREAM, GOLD, GREEN, INK, LEAF, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { paint, R } from "@sequoia-leaf/kit/pix.ts";
import { clamp, type Ctx } from "@sequoia-leaf/kit/util.ts";
import type { RackItem } from "@sequoia-leaf/raid";

import { HELD_BOX } from "./art/icons.ts";
import { gpuPic } from "./gpu.ts";
import { drawHeld, type HeldAt, heldFrom, heldRow, heldWide } from "./held.ts";

export interface Plate {
  readonly stars: number;
  readonly ours: boolean;
  readonly hp: number;
  readonly maxHp: number;
  readonly shield: number;
  readonly mana: number;
  readonly manaFull: number;
  readonly items: readonly RackItem[];
  readonly big: boolean;
  readonly resting?: boolean;
  readonly pool?: number;
  readonly gift?: boolean;
  readonly pop?: { readonly up: number };
}

export const BADGE = 7;
export const BAR_W = 16;
export const BIG_BAR_W = BAR_W + 12;
export const PLATE_W = BADGE - 1 + BAR_W;
export const BAR_H = 6;
const BADGE_UP = 1;
const UNDER = 2;
const BRONZE = [GOLD[0], "#a3662a", BARK[2]] as const;
const SILVER = [CREAM, STONE[3], STONE[1]] as const;
const GILT = [CREAM, GOLD[2], GOLD[1]] as const;
const BRIGHT = ["#ffffff", "#ffffff", CREAM] as const;
export const badgeTones = (stars: number, bright = false): readonly [light: string, mid: string, shade: string] =>
  bright ? BRIGHT : stars >= 3 ? GILT : stars === 2 ? SILVER : BRONZE;
const SPENT = "#3d2050";
const DRAINED = "#211228";
const TICK = 250;
const BIG_TICK = 1000;
const CLOSEST = 2.5;

const badged = (stars: number): boolean => Math.floor(stars) > 0;

export interface PlateAt {
  readonly left: number;
  readonly top: number;
  readonly w: number;
  readonly h: number;
  readonly held: readonly HeldAt[];
  readonly badge: { readonly x: number; readonly y: number } | null;
  readonly peak: number;
}

export function plateAt(p: Plate, cx: number, foot: number): PlateAt {
  const x = Math.round(cx);
  const f = Math.round(foot);
  const has = badged(p.stars);
  const under = p.items.length > 0 ? f - HELD_BOX : f;
  if (p.resting) {
    const bottom = p.items.length > 0 ? under : f - 1;
    const badge = has ? { x: x - (BADGE - 1) / 2, y: bottom - BADGE + 1 } : null;
    return { left: x, top: under, w: 0, h: 0, held: heldRow(p.items, x, f - HELD_BOX), badge, peak: badge?.y ?? under };
  }
  const w = p.big ? BIG_BAR_W : BAR_W;
  const wide = BADGE - 1 + w;
  const start = x - Math.floor(wide / 2);
  const left = has ? start + BADGE - 1 : x - Math.floor(w / 2);
  const top = under - BAR_H;
  const held = heldFrom(p.items, Math.min(left, start + wide - heldWide(p.items.length)), under);
  const badge = has ? { x: start, y: top - BADGE_UP } : null;
  return { left, top, w, h: BAR_H, held, badge, peak: badge?.y ?? top };
}

export const plated = (
  u: { readonly alive: boolean; readonly hiddenUntil: number },
  tick: number,
  how: { readonly down: boolean; readonly sunk: boolean; readonly waiting: boolean },
): boolean => u.alive && !how.down && !how.sunk && (u.hiddenUntil <= tick || how.waiting);

export const shapeOf = (u: {
  readonly summoned: boolean;
  readonly stars: number;
  readonly items: readonly RackItem[];
  readonly manaFull: number;
}): Plate => ({
  stars: u.summoned ? 0 : u.stars,
  ours: true,
  hp: 0,
  maxHp: 0,
  shield: 0,
  mana: 0,
  manaFull: u.manaFull,
  items: u.items,
  big: false,
});

export const badgeOnly = (stars: number): Plate => ({
  ...shapeOf({ summoned: false, stars, items: [], manaFull: 0 }),
  resting: true,
});

export const aboveHead = (p: Plate): number => 3 - plateAt(p, 0, 0).peak + 1;

export function ticksOf(whole: number, width: number): { x: number; full: boolean }[] {
  const full = (TICK / whole) * width < CLOSEST;
  let every = full ? BIG_TICK : TICK;
  if (full) for (let i = 0; (every / whole) * width < CLOSEST; i++) every *= i % 2 === 0 ? 5 : 2;
  const out: { x: number; full: boolean }[] = [];
  for (let at = every; at < whole; at += every) {
    const x = Math.round((at / whole) * width);
    if (x > 0 && x < width) out.push({ x, full });
  }
  return out;
}

export function healthOf(
  p: Pick<Plate, "hp" | "maxHp" | "shield">,
  width: number,
): { hp: number; shield: number; whole: number } {
  const whole = Math.max(p.maxHp, p.hp + p.shield, 1);
  const hp = p.hp <= 0 ? 0 : Math.max(1, Math.round((clamp(p.hp, 0, whole) / whole) * width));
  const shield = p.shield <= 0 ? 0 : Math.min(width - hp, Math.max(1, Math.round((p.shield / whole) * width)));
  return { hp, shield: Math.max(0, shield), whole };
}

export function badgeColour(stars: number, bright: boolean, x: number, y: number): string | null {
  const [light, mid, shade] = badgeTones(stars, bright);
  const m = (BADGE - 1) / 2;
  const dx = x - m;
  const dy = y - m;
  const d = Math.abs(dx) + Math.abs(dy);
  if (d > m) return null;
  if (d === m || d === 0) return INK;
  if ((dy < 0 && dx <= 0) || (dy === 0 && dx < 0)) return light;
  if ((dy > 0 && dx >= 0) || (dy === 0 && dx > 0)) return shade;
  return mid;
}

const BADGES = new Map<string, HTMLCanvasElement>();
function badgePic(stars: number, bright: boolean): HTMLCanvasElement {
  const key = `${Math.min(stars, 3)}${bright ? "!" : ""}`;
  let c = BADGES.get(key);
  if (!c) {
    c = paint(BADGE, BADGE, (x, y) => badgeColour(stars, bright, x, y));
    BADGES.set(key, c);
  }
  return c;
}

function drawBar(g: Ctx, at: PlateAt, p: Plate): void {
  const { left, top, w, h } = at;
  const under = at.badge ? UNDER : 0;
  R(g, left - under, top, w + under, h, INK);
  const x = left + 1;
  const inner = w - 2;
  const { hp, shield, whole } = healthOf(p, inner);
  R(g, x, top + 1, inner, 2, SPENT);
  R(g, x, top + 1, hp, 2, p.ours ? GREEN[4] : CORAL);
  R(g, x, top + 1, hp, 1, p.ours ? LEAF : "#f4a08c");
  if (shield > 0) {
    R(g, x + hp, top + 1, shield, 2, STONE[3]);
    R(g, x + hp, top + 1, shield, 1, CREAM);
  }
  for (const tick of ticksOf(whole, inner)) R(g, x + tick.x, top + (tick.full ? 1 : 2), 1, tick.full ? 2 : 1, INK);
  if (p.pool) R(g, x, top + 2, Math.max(1, Math.round(p.pool * inner)), 1, WATER[3]);
  if (p.manaFull > 0) {
    R(g, x, top + 4, inner, 1, DRAINED);
    R(
      g,
      x,
      top + 4,
      Math.round(clamp(p.mana / p.manaFull, 0, 1) * inner),
      1,
      p.gift || p.mana >= p.manaFull ? CREAM : WATER[3],
    );
  }
}

export function drawPlate(g: Ctx, cx: number, foot: number, p: Plate): void {
  const at = plateAt(p, cx, foot);
  drawHeld(g, at.held, 0, 0);
  if (at.h > 0) drawBar(g, at, p);
  if (at.badge) g.drawImage(gpuPic(badgePic(p.stars, p.pop !== undefined)), at.badge.x, at.badge.y - (p.pop?.up ?? 0));
}
