import { CREAM, EARTH, GREEN, INK, LEAF } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { clamp, type Ctx } from "@sequoia-leaf/kit/util.ts";
import type { Fight, FightEvent } from "@sequoia-leaf/raid";
import { distance, neighbours } from "@sequoia-leaf/raid/hex.ts";

import { clockNow, feetAt, fightNow, FOOT, FV, shownCell } from "./board.ts";
import { burst, motes, say } from "./fx.ts";
import { cellXY, HEX_CORNERS, type Pt } from "./geometry.ts";
import type { Lead } from "./playback.ts";
import { snd } from "./sounds.ts";
import { dimRound } from "./spells.ts";
import { V } from "./stage.ts";

const SHOOT = 12;
const WAIT = 7;
const FADE = 10;

interface Reach {
  readonly fight: Fight;
  readonly by: number;
  readonly to: readonly number[];
  readonly cells: readonly number[];
  readonly at: number;
  readonly ways: readonly (readonly number[])[];
}
const reaches: Reach[] = [];
const stays: { fight: Fight; cell: number }[] = [];

function wayTo(from: number, to: number): number[] {
  const way = [from];
  let here = from;
  for (let guard = 0; here !== to && guard < 20; guard++) {
    const next = neighbours(here).toSorted((a, b) => distance(a, to) - distance(b, to) || a - b)[0];
    if (next === undefined) break;
    way.push(next);
    here = next;
  }
  return way;
}

export function reachOut(l: Lead, ev: Extract<FightEvent, { t: "cast" }>): void {
  const fight = fightNow();
  const by = FV.actors[ev.id];
  if (!fight || !by) return;
  const home = by.unit.cell;
  reaches.push({
    fight,
    by: ev.id,
    to: ev.targets,
    cells: ev.cells,
    at: l.at,
    ways: ev.cells.map((c) => wayTo(home, c)),
  });
}

function fallenOf(r: Reach, c: number): number {
  return r.to.findIndex((id) => {
    const a = FV.actors[id];
    return a !== undefined && (a.gone || c >= a.fallAt);
  });
}

function cornersOf(cell: number): Pt[] {
  const c = cellXY(shownCell(cell));
  return HEX_CORNERS.map(([dx, dy]) => ({ x: c.x + dx, y: c.y + dy }));
}
const same = (p: Pt, q: Pt): boolean => Math.abs(p.x - q.x) < 1 && Math.abs(p.y - q.y) < 1;

function round(corners: readonly Pt[], from: number, to: number): Pt[] {
  const n = corners.length;
  const step = (to - from + n) % n <= n / 2 ? 1 : -1;
  const out: Pt[] = [];
  for (let i = from; i !== to;) {
    i = (i + step + n) % n;
    out.push(corners[i] ?? { x: 0, y: 0 });
  }
  return out;
}

function linesOf(way: readonly number[]): Pt[] {
  const first = way[0];
  if (first === undefined) return [];
  let at = 0;
  const pts: Pt[] = [];
  for (let i = 0; i < way.length; i++) {
    const here = cornersOf(way[i] ?? first);
    const next = way[i + 1];
    if (next === undefined) {
      for (let j = 1; j <= 6; j++) pts.push(here[(at + j) % 6] ?? { x: 0, y: 0 });
      break;
    }
    const there = cornersOf(next);
    const touching = here.flatMap((p, k) => (there.some((q) => same(p, q)) ? [k] : []));
    const apart = (k: number): number => Math.min((k - at + 6) % 6, (at - k + 6) % 6);
    const exit = touching.reduce((best, k) => (apart(k) < apart(best) ? k : best), touching[0] ?? 0);
    if (i === 0) pts.push(here[exit] ?? here[0] ?? { x: 0, y: 0 });
    else pts.push(...round(here, at, exit));
    at = there.findIndex((q) => same(q, here[exit] ?? q));
  }
  return pts;
}

function drawLine(g: Ctx, pts: readonly Pt[], k: number, bright: boolean): void {
  const lens = pts.slice(1).map((p, i) => Math.hypot(p.x - (pts[i]?.x ?? p.x), p.y - (pts[i]?.y ?? p.y)));
  let left = k * lens.reduce((a, b) => a + b, 0);
  const dots: Pt[] = [];
  for (let i = 0; i < lens.length && left > 0; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const len = lens[i] ?? 0;
    if (!a || !b) break;
    for (let d = 0; d <= Math.min(len, left); d++)
      dots.push({
        x: Math.round(V.bx + a.x + ((b.x - a.x) * d) / len),
        y: Math.round(V.by + a.y + ((b.y - a.y) * d) / len),
      });
    left -= len;
  }
  for (const p of dots) R(g, p.x - 1, p.y - 1, 4, 4, INK);
  for (const p of dots) R(g, p.x, p.y, 2, 2, bright ? LEAF : GREEN[3]);
  dots.forEach((p, i) => i % 7 === 3 && R(g, p.x, p.y, 1, 1, GREEN[4]));
}

function drawCoil(g: Ctx, cell: number, c: number): void {
  const corners = cornersOf(cell);
  const lit = Math.floor(c) % 6;
  drawLine(g, [...corners, corners[0] ?? { x: 0, y: 0 }], 1, false);
  const p = corners[lit];
  if (p) R(g, Math.round(V.bx + p.x) - 1, Math.round(V.by + p.y) - 1, 3, 3, LEAF);
}

function drawStay(g: Ctx, cell: number): void {
  const corners = cornersOf(cell);
  g.globalAlpha = 0.4;
  drawLine(g, [...corners, corners[0] ?? { x: 0, y: 0 }], 1, false);
  g.globalAlpha = 1;
}

function dread(g: Ctx, r: Reach, fallen: number, c: number): void {
  const pool = r.cells[fallen] ?? FV.actors[r.by]?.unit.cell ?? -1;
  if (c < r.at - WAIT || c >= r.at || pool < 0) return;
  const p = feetAt(pool);
  dimRound(g, Math.round(V.bx + p.x), Math.round(V.by + p.y) - FOOT, 15, 10, (c - (r.at - WAIT)) / 2);
}

function drawReach(g: Ctx, r: Reach, c: number): void {
  const fallen = fallenOf(r, c);
  dread(g, r, fallen, c);
  const after = c - r.at;
  if (after >= FADE) return;
  const k = clamp((c - (r.at - SHOOT)) / (SHOOT - WAIT), 0, 1);
  g.globalAlpha = clamp(1 - after / FADE, 0, 1);
  for (const way of r.ways) drawLine(g, linesOf(way), k, after >= 0 && after < 3);
  g.globalAlpha = 1;
  const wait = r.cells[fallen];
  if (wait !== undefined && c >= r.at - WAIT && c < r.at) drawCoil(g, wait, c);
}

export function drawRoots(g: Ctx): void {
  const c = clockNow();
  const fight = fightNow();
  for (const s of stays) if (s.fight === fight) drawStay(g, s.cell);
  for (const r of reaches) if (r.fight === fight && c >= r.at - SHOOT) drawReach(g, r, c);
}

export function stepRoots(c: number): void {
  const fight = fightNow();
  for (let i = reaches.length - 1; i >= 0; i--) {
    const r = reaches[i];
    if (!r) continue;
    if (r.fight !== fight) {
      reaches.splice(i, 1);
      continue;
    }
    if (c < r.at + FADE) continue;
    for (const cell of r.cells)
      if (!stays.some((s) => s.fight === fight && s.cell === cell)) stays.push({ fight, cell });
    reaches.splice(i, 1);
  }
  for (let i = stays.length - 1; i >= 0; i--) if (stays[i]?.fight !== fight) stays.splice(i, 1);
}

export function rootsUp(ev: Extract<FightEvent, { t: "rise" }>, at: number): void {
  const a = FV.actors[ev.id];
  if (!a) return;
  const to = feetAt(ev.cell);
  a.x = to.x;
  a.y = to.y;
  a.move = null;
  a.bornAt = Math.min(a.bornAt, at);
  a.hopAt = at;
  burst(to.x, to.y, 12, [EARTH[1], EARTH[2], GREEN[3]], { speed: 34, toward: -Math.PI / 2, spread: 1.6, ttl: 0.5 });
  motes(to.x, to.y - 6, 10, [GREEN[4], LEAF, CREAM]);
  say(to.x, to.y - 26, `+${ev.hp}`, LEAF, { ttl: 0.9 });
  snd.rise();
}
