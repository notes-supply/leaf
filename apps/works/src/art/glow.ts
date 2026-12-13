import type { Ctx } from "@sequoia-leaf/kit/util.ts";

export function glow(g: Ctx, x: number, y: number, r: number, colour: string): void {
  const light = g.createRadialGradient(x, y, 1, x, y, r);
  light.addColorStop(0, colour);
  light.addColorStop(1, "#ff973100");
  g.fillStyle = light;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}
