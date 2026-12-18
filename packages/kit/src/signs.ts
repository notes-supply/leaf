import { BARK, CREAM, GOLD, INK } from "./palette.ts";
import { widthOf, write } from "./text.ts";
import type { Ctx } from "./util.ts";

export interface Size {
  w: number;
  h: number;
}

export function wrap(g: Ctx, text: string, max: number, px = 1, bold = false): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const longer = line ? `${line} ${word}` : word;
    if (line && widthOf(g, longer, px, bold) > max) {
      lines.push(line);
      line = word;
    } else line = longer;
  }
  if (line) lines.push(line);
  return lines;
}

const widest = (g: Ctx, lines: readonly string[], px: number, bold = false): number =>
  lines.reduce((m, l) => Math.max(m, widthOf(g, l, px, bold)), 0);

const LINE = 11;

export function bubbleSize(g: Ctx, lines: readonly string[], px: number): Size {
  return { w: widest(g, lines, px) + 10 * px, h: (lines.length * LINE + 5) * px };
}

/** How a speech bubble is painted: its edge, its fill and its words. */
export interface BubbleLook {
  readonly edge: string;
  readonly fill: string;
  readonly ink: string;
}

export const PLAIN_BUBBLE: BubbleLook = { edge: INK, fill: CREAM, ink: INK };

export function bubble(
  g: Ctx,
  lines: readonly string[],
  x: number,
  y: number,
  px: number,
  tailX: number,
  look: BubbleLook = PLAIN_BUBBLE,
): void {
  const { edge, fill, ink } = look;
  const { w, h } = bubbleSize(g, lines, px);
  const r = (ax: number, ay: number, aw: number, ah: number, c: string): void => {
    g.fillStyle = c;
    g.fillRect(x + ax * px, y + ay * px, aw * px, ah * px);
  };
  const W = w / px;
  const H = h / px;
  r(2, 0, W - 4, H, edge);
  r(0, 2, W, H - 4, edge);
  r(1, 1, W - 2, H - 2, edge);
  r(2, 1, W - 4, H - 2, fill);
  r(1, 2, W - 2, H - 4, fill);
  const t = Math.min(Math.max(Math.round((tailX - x) / px), 6), W - 6);
  r(t - 3, H - 1, 6, 1, edge);
  r(t - 2, H - 1, 4, 1, fill);
  r(t - 2, H, 4, 1, edge);
  r(t - 1, H, 2, 1, fill);
  r(t - 1, H + 1, 2, 1, edge);
  lines.forEach((line, i) => {
    write(g, line, x + 5 * px, y + (3 + i * LINE) * px, { px, colour: ink, shadow: false });
  });
}

export function promptSize(g: Ctx, key: string, label: string, px: number): Size {
  const cap = key === "" ? 0 : widthOf(g, key, px, true) + 9 * px;
  return { w: cap + widthOf(g, label, px, true) + 10 * px, h: 18 * px };
}

export function prompt(g: Ctx, key: string, label: string, x: number, y: number, px: number, outline?: string): void {
  const { w, h } = promptSize(g, key, label, px);
  const r = (ax: number, ay: number, aw: number, ah: number, c: string): void => {
    g.fillStyle = c;
    g.fillRect(x + ax * px, y + ay * px, aw * px, ah * px);
  };
  if (!outline) {
    const W = w / px;
    const H = h / px;
    r(1, 0, W - 2, H, INK);
    r(0, 1, W, H - 2, INK);
    r(1, 1, W - 2, H - 2, BARK[1]);
    r(1, 1, W - 3, 1, BARK[3]);
    r(1, 1, 1, H - 3, BARK[3]);
    r(2, 2, W - 4, H - 4, "#1f1226");
  }
  const ink = outline
    ? { px, bold: true, colour: outline, edge: INK }
    : { px, bold: true, colour: GOLD[2], shadow: INK };
  if (key === "") {
    write(g, label, x + 5 * px, y + 5 * px, ink);
    return;
  }
  const kw = widthOf(g, key, px, true) / px + 5;
  r(4, 3, kw, 12, INK);
  r(5, 4, kw - 2, 9, CREAM);
  r(5, 13, kw - 2, 1, "#c9aa72");
  write(g, key, x + 7 * px, y + 5 * px, { px, bold: true, colour: INK, shadow: false });
  write(g, label, x + (kw + 8) * px, y + 5 * px, ink);
}
