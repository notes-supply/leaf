import { clamp } from "@sequoia-leaf/core";
import type { Point } from "@sequoia-leaf/world";

export type Box = { x: number; y: number; w: number; h: number };

export function promptCentre(
  area: Box,
  target: Point,
  size: { w: number; h: number },
  player: Box,
  gap: number,
): Point {
  const w = Math.min(size.w, area.w),
    h = size.h;
  const x = clamp(Math.round(target.x - w / 2), area.x, area.x + area.w - w);
  let y = clamp(Math.round(target.y - h / 2), area.y, Math.max(area.y, area.y + area.h - h));
  if (
    x < player.x + player.w + gap &&
    player.x < x + w + gap &&
    y < player.y + player.h + gap &&
    player.y < y + h + gap
  ) {
    const above = player.y - gap - h,
      below = player.y + player.h + gap;
    const lower = below + h <= area.y + area.h;
    y = lower && (above < area.y || below - y <= y - above) ? below : above;
    y = clamp(y, area.y, Math.max(area.y, area.y + area.h - h));
  }
  return { x: x + w / 2, y: y + h / 2 };
}
