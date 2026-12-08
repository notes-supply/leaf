import type { Move } from "@sequoia-leaf/figures/move.ts";
import { CORAL, CREAM, GOLD, GREEN, PAPER, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { clamp, type Ctx } from "@sequoia-leaf/kit/util.ts";
import type { Fight, FightEvent, Unit, ZoneKind } from "@sequoia-leaf/raid";
import { cellAt, CELLS, COLS } from "@sequoia-leaf/raid/hex.ts";

import { dusk, hexSign, lineRound } from "./art/board.ts";
import { shownCell } from "./board.ts";
import { burst } from "./fx.ts";
import { cellXY, HEX_H, HEX_W, type Pt } from "./geometry.ts";
import { gpuPic } from "./gpu.ts";
import { FOOT } from "./pawns.ts";
import { V } from "./stage.ts";

interface Body {
  readonly unit: Unit;
  x: number;
  y: number;
  left: boolean;
  castUntil: number;
  move: (Move & { under: boolean }) | null;
}
interface View {
  readonly fight: Fight | null;
  readonly actors: readonly (Body | undefined)[];
  readonly clock: number;
}
type Marked =
  Extract<FightEvent, { t: "zone" | "telegraph" | "end" }> | (Extract<FightEvent, { t: "leap" }> & { why: "pull" });

interface Telegraph {
  readonly fight: Fight;
  readonly cells: readonly number[];
  readonly t0: number;
  readonly dur: number;
}
interface Lit {
  readonly fight: Fight;
  readonly at: readonly Pt[];
  readonly t0: number;
}
const M: {
  view: View | null;
  telegraphs: Telegraph[];
  holds: Map<number, number>;
  since: Map<number, number>;
  lit: Lit[];
} = {
  view: null,
  telegraphs: [],
  holds: new Map(),
  since: new Map(),
  lit: [],
};

interface ZoneLook {
  readonly tint: string;
  readonly alpha: number;
  readonly line: string;
  readonly marks: (g: Ctx, x: number, y: number) => void;
}
function dots(g: Ctx, x: number, y: number, n: number, dx: number, dy: number, col: string): void {
  for (let i = 0; i < n; i++) R(g, x + i * dx, y + i * dy, 1, 1, col);
}
const ZONE: Readonly<Record<ZoneKind, ZoneLook>> = {
  slime: {
    tint: GREEN[3],
    alpha: 0.36,
    line: GREEN[4],
    marks: (g, x, y) => {
      R(g, x - 5, y - 2, 2, 1, GREEN[4]);
      R(g, x + 2, y + 2, 3, 1, GREEN[4]);
      R(g, x + 4, y - 4, 1, 1, GREEN[4]);
    },
  },
  puddle: {
    tint: WATER[2],
    alpha: 0.36,
    line: WATER[3],
    marks: (g, x, y) => {
      R(g, x - 5, y - 1, 4, 1, WATER[3]);
      R(g, x + 1, y + 3, 3, 1, WATER[3]);
    },
  },
  dust: {
    tint: PAPER[1],
    alpha: 0.22,
    line: dusk(PAPER[1], 0.2),
    marks: (g, x, y) => {
      for (const [dx, dy] of DUST) R(g, x + dx, y + dy, 1, 1, PAPER[1]);
    },
  },
  ice: {
    tint: WATER[3],
    alpha: 0.3,
    line: WATER[3],
    marks: (g, x, y) => {
      dots(g, x - 5, y + 1, 4, 1, -1, CREAM);
      dots(g, x + 1, y + 4, 3, 1, -1, CREAM);
    },
  },
  snow: {
    tint: CREAM,
    alpha: 0.14,
    line: dusk(CREAM, 0.3),
    marks: (g, x, y) => {
      for (let i = 0; i < 4; i++) {
        R(g, x - 8 + i * 2, y + 4 + i, 2, 1, PAPER[2]);
        R(g, x + 6 - i * 2, y + 4 + i, 2, 1, PAPER[2]);
      }
      for (const [dx, dy] of [
        [-3, -3],
        [3, -1],
        [-1, 2],
      ] as const)
        R(g, x + dx, y + dy, 1, 1, CREAM);
    },
  },
};
const DUST = [
  [-5, -2],
  [0, -5],
  [4, 0],
  [-2, 3],
  [5, 4],
] as const;
const OUTLINED = 6;
const SETTLES = 16;
const LIT = 80;
const FLAKES = 12;

function drawHex(g: Ctx, pic: HTMLCanvasElement, cell: number, alpha: number): void {
  const at = cellXY(shownCell(cell));
  g.globalAlpha = alpha;
  g.drawImage(gpuPic(pic), V.bx + at.x - HEX_W / 2, V.by + at.y - HEX_H / 2);
}

const LINES = new Map<string, HTMLCanvasElement>();
function lineFor(kind: ZoneKind, shown: readonly number[]): HTMLCanvasElement {
  const key = `${kind} ${shown.join(",")}`;
  let line = LINES.get(key);
  if (!line) {
    line = lineRound(shown, ZONE[kind].line);
    if (LINES.size > 32) LINES.clear();
    LINES.set(key, line);
  }
  return line;
}

function flakes(g: Ctx, cells: readonly number[], c: number): void {
  g.globalAlpha = 1;
  const n = Math.min(FLAKES, cells.length * 2);
  for (let i = 0; i < n; i++) {
    const cell = cells[(i * 7) % cells.length] ?? 0;
    const at = cellXY(shownCell(cell));
    const k = (((c * 0.05 + i / n + cell * 0.37) % 1) + 1) % 1;
    const x = Math.round(V.bx + at.x + ((cell * 5 + i * 7) % 13) - 6 + Math.sin(c * 0.15 + i) * 1.5);
    const y = Math.round(V.by + at.y - 20 + k * 22);
    R(g, x, y, 1, 1, CREAM);
  }
}

export function lightRow(from: Pt): void {
  const view = M.view;
  const f = view?.fight;
  if (!view || !f) return;
  let near = 0;
  let best = Infinity;
  for (let cell = 0; cell < CELLS; cell++) {
    const p = cellXY(cell);
    const d = Math.hypot(p.x - from.x, p.y + FOOT - from.y);
    if (d < best) [near, best] = [cell, d];
  }
  const row = Math.floor(near / COLS);
  const at = Array.from({ length: COLS }, (_, col) => cellXY(cellAt(col, row)));
  M.lit.push({ fight: f, at, t0: view.clock });
}

function pulled(view: View, id: number, to: number): void {
  const a = view.actors[id];
  if (!a) return;
  const p = cellXY(shownCell(to));
  const at = { x: p.x, y: p.y + FOOT };
  if (Math.abs(at.x - a.x) > 1) a.left = at.x < a.x;
  a.move = { from: { x: a.x, y: a.y }, to: at, t0: view.clock, dur: 4, arc: 4, smooth: false, under: false };
  burst(a.x, a.y - 4, 6, [CREAM, STONE[3]], { speed: 30, ttl: 0.3 });
}

function hold(view: View, ev: Extract<FightEvent, { t: "cast" }>): void {
  if (ev.pulses !== undefined && ev.every !== undefined)
    M.holds.set(ev.id, view.clock + (ev.pulses - 1) * ev.every + 6);
}
function unhold(view: View, ev: Extract<FightEvent, { t: "status" }>): void {
  if (ev.status !== "stun" || !ev.on) return;
  M.holds.delete(ev.id);
  const a = view.actors[ev.id];
  if (a) a.castUntil = Math.min(a.castUntil, view.clock);
}
const OWN: ReadonlySet<FightEvent["t"]> = new Set(["zone", "telegraph", "end"]);

export function showMark(ev: FightEvent, view: View): ev is Marked {
  M.view = view;
  const f = view.fight;
  if (!f) return false;
  if (ev.t === "cast") hold(view, ev);
  else if (ev.t === "status") unhold(view, ev);
  else if (ev.t === "telegraph") M.telegraphs.push({ fight: f, cells: ev.cells, t0: view.clock, dur: ev.ticks });
  else if (ev.t === "zone" && ev.on) for (const cell of ev.cells) M.since.set(cell, view.clock);
  else if (ev.t === "end") {
    M.telegraphs = [];
    M.lit = [];
    M.since.clear();
    M.holds.clear();
  } else if (ev.t === "leap" && ev.why === "pull") pulled(view, ev.id, ev.to);
  return OWN.has(ev.t) || (ev.t === "leap" && ev.why === "pull");
}

export function drawFightMarks(g: Ctx): void {
  const view = M.view;
  const f = view?.fight;
  if (!view || !f || f.over) return;
  const c = view.clock;
  for (const [id, until] of M.holds) {
    const a = view.actors[id];
    if (a) a.castUntil = Math.max(a.castUntil, until);
  }
  M.holds.clear();
  M.lit = M.lit.filter((l) => l.fight === f && c < l.t0 + LIT);
  for (const l of M.lit) {
    const k = clamp(Math.min((c - l.t0) / 3, (l.t0 + LIT - c) / 10), 0, 1);
    for (const p of l.at) {
      g.globalAlpha = 0.3 * k;
      g.drawImage(gpuPic(hexSign(GOLD[1], GOLD[1])), V.bx + p.x - HEX_W / 2, V.by + p.y - HEX_H / 2);
      g.globalAlpha = k;
      g.drawImage(gpuPic(hexSign(null, GOLD[2])), V.bx + p.x - HEX_W / 2, V.by + p.y - HEX_H / 2);
    }
  }
  drawZones(g, f, c);
  M.telegraphs = M.telegraphs.filter((m) => m.fight === f && c < m.t0 + m.dur);
  for (const m of M.telegraphs) {
    const k = clamp((c - m.t0) / m.dur, 0, 1);
    for (const cell of m.cells) {
      drawHex(g, hexSign(CORAL, CORAL), cell, 0.15 + k * 0.35);
      drawHex(g, hexSign(null, CORAL), cell, 1);
    }
  }
  g.globalAlpha = 1;
}

function drawZones(g: Ctx, f: Fight, c: number): void {
  const by = new Map<ZoneKind, number[]>();
  f.zones.forEach((z, cell) => {
    if (z) by.set(z.kind, [...(by.get(z.kind) ?? []), cell]);
  });
  for (const [kind, cells] of by) {
    const settled = (cell: number): number =>
      kind === "snow" ? clamp((c - (M.since.get(cell) ?? c) - OUTLINED) / SETTLES, 0, 1) : 1;
    drawZone(g, kind, cells.map(shownCell), (i) => settled(cells[i] ?? 0), V.bx, V.by);
    if (kind === "snow") flakes(g, cells, c);
  }
}

export function drawZone(
  g: Ctx,
  kind: ZoneKind,
  shown: readonly number[],
  settled: (i: number) => number,
  ox: number,
  oy: number,
): void {
  const look = ZONE[kind];
  const tint = gpuPic(hexSign(look.tint, look.tint));
  shown.forEach((cell, i) => {
    const at = cellXY(cell);
    g.globalAlpha = look.alpha * settled(i);
    g.drawImage(tint, ox + at.x - HEX_W / 2, oy + at.y - HEX_H / 2);
    g.globalAlpha = settled(i);
    look.marks(g, ox + at.x, oy + at.y);
  });
  g.globalAlpha = 1;
  g.drawImage(
    gpuPic(
      lineFor(
        kind,
        shown.toSorted((a, b) => a - b),
      ),
    ),
    ox,
    oy,
  );
}
