import { INK } from "./palette.ts";
import type { Ctx } from "./util.ts";

export const FONT = "Minecraft";

export const fontOf = (px: number, bold = false): string =>
  `${bold ? "bold " : ""}${Math.max(1, Math.round(px)) * 10}px ${FONT}, monospace`;

export async function fontsReady(): Promise<void> {
  try {
    await Promise.all([
      document.fonts.load(`10px ${FONT}`),
      document.fonts.load(`bold 10px ${FONT}`),
      document.fonts.load(`bold 10px ${FONT}`, "m"),
    ]);
  } catch {}
}

export interface Words {
  px?: number;
  bold?: boolean;
  colour?: string;
  align?: "left" | "center" | "right";
  shadow?: string | false;
  edge?: string | false;
}

export function write(g: Ctx, text: string, x: number, y: number, o: Words = {}): number {
  const px = Math.max(1, Math.round(o.px ?? 1));
  g.font = fontOf(px, o.bold);
  g.textBaseline = "alphabetic";
  g.textAlign = "left";
  const w = Math.round(g.measureText(text).width);
  const left = Math.round(o.align === "center" ? x - w / 2 : o.align === "right" ? x - w : x);
  const base = Math.round(y) + px * 8;
  if (o.edge) {
    g.fillStyle = o.edge;
    for (const [dx, dy] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
      [1, 1],
    ] as const)
      g.fillText(text, left + dx * px, base + dy * px);
  } else if (o.shadow !== false) {
    g.fillStyle = o.shadow ?? INK;
    g.fillText(text, left + px, base + px);
  }
  g.fillStyle = o.colour ?? "#fff3cf";
  g.fillText(text, left, base);
  return w;
}

export function widthOf(g: Ctx, text: string, px = 1, bold = false): number {
  g.font = fontOf(px, bold);
  return Math.round(g.measureText(text).width);
}
