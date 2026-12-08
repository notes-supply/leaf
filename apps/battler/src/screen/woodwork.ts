import { BARK, CORAL, CREAM, GREEN, INK, PAPER, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import type { Ctx } from "@sequoia-leaf/kit/util.ts";
import type { Fight, Suit } from "@sequoia-leaf/raid";

import { BOARD } from "./art/board.ts";
import { clockNow, fightNow } from "./board.ts";
import type { Pt } from "./geometry.ts";
import { V } from "./stage.ts";

export type Gathered = "wood" | "stone" | "drop" | "stalk";
type Kind = "drum" | "card" | Gathered;
interface Left {
  readonly fight: Fight;
  readonly kind: Kind;
  readonly at: Pt;
  readonly n: number;
  readonly t0: number;
  readonly suit?: Suit;
}
const W: { left: Left[]; fight: Fight | null } = { left: [], fight: null };

const STUCK = 40;
const CHIP = 20;
const LASTS: Partial<Record<Kind, number>> = { card: STUCK, wood: CHIP, stone: CHIP, drop: CHIP, stalk: CHIP };

function current(): Fight | null {
  const f = fightNow();
  if (W.fight !== f) {
    W.left = [];
    W.fight = f;
  }
  return f;
}

export function leave(kind: Kind, at: Pt, n = 1, suit?: Suit): void {
  const fight = current();
  if (fight) W.left.push({ fight, kind, at, n, t0: clockNow(), ...(suit ? { suit } : {}) });
}
export function ringOut(at: Pt): void {
  const had = W.left.filter((l) => l.kind === "drum" && Math.hypot(l.at.x - at.x, l.at.y - at.y) < 2).length;
  leave("drum", at, had);
}
export const stick = (at: Pt, suit: Suit): void => leave("card", at, 1, suit);

function ring(g: Ctx, x: number, y: number, n: number): void {
  const r = 10 + n * 2;
  const steps = Math.max(12, r * 5);
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    R(g, Math.round(x + Math.cos(t) * r), Math.round(y + Math.sin(t) * r * 0.5), 1, 1, BOARD.ring);
  }
}

export const PIPS: Readonly<Record<Suit, readonly (readonly [number, number])[]>> = {
  spades: [
    [1, 0],
    [0, 1],
    [1, 1],
  ],
  hearts: [
    [0, 0],
    [1, 0],
    [1, 1],
  ],
  diamonds: [
    [1, 0],
    [0, 1],
  ],
  clubs: [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ],
};
const A = ["..i..", ".i.i.", ".iii.", ".i.i.", "....."] as const;
const PIP: Readonly<Record<Suit, readonly [string, string]>> = {
  spades: ["..i..", ".iii."],
  hearts: [".i.i.", "..i.."],
  diamonds: ["..i..", "..i.."],
  clubs: [".iii.", "..i.."],
};
export function card(g: Ctx, x: number, y: number, suit: Suit): void {
  R(g, x - 3, y - 8, 7, 9, INK);
  R(g, x - 2, y - 7, 5, 7, CREAM);
  const col = suit === "hearts" || suit === "diamonds" ? CORAL : INK;
  [...A, ...PIP[suit]].forEach((row, dy) => {
    for (let dx = 0; dx < row.length; dx++) if (row[dx] === "i") R(g, x - 2 + dx, y - 7 + dy, 1, 1, col);
  });
}

function gathered(g: Ctx, x: number, y: number, what: Gathered): void {
  R(g, x - 2, y - 2, 5, 3, INK);
  if (what === "wood") R(g, x - 1, y - 1, 3, 1, BARK[3]);
  else if (what === "stone") R(g, x - 1, y - 1, 3, 1, STONE[2]);
  else if (what === "drop") R(g, x, y - 1, 1, 1, WATER[3]);
  else {
    R(g, x, y - 4, 1, 4, INK);
    R(g, x - 1, y - 1, 3, 1, GREEN[3]);
    R(g, x, y - 3, 1, 2, PAPER[1]);
  }
}

export function drawWoodwork(g: Ctx): void {
  if (!current()) return;
  const c = clockNow();
  W.left = W.left.filter((l) => c < l.t0 + (LASTS[l.kind] ?? Infinity));
  for (const l of W.left) {
    if (c < l.t0) continue;
    const x = Math.round(V.bx + l.at.x);
    const y = Math.round(V.by + l.at.y);
    if (l.kind === "drum") ring(g, x, y, l.n);
    else if (l.kind === "card") card(g, x + 5, y, l.suit ?? "spades");
    else gathered(g, x + 6, y + 1, l.kind);
  }
}
