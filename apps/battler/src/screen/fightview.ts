import { moveAt } from "@sequoia-leaf/figures/move.ts";
import { type BaseLook, beatAt, drawStanding, framesOf, hoverAt } from "@sequoia-leaf/figures/sprites.ts";
import type { Swing } from "@sequoia-leaf/figures/tools.ts";
import { CREAM, EARTH, GOLD, INK, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { clamp, type Ctx } from "@sequoia-leaf/kit/util.ts";
import { type Catalog, type FightEvent, type FightSetup, HZ, type Unit } from "@sequoia-leaf/raid";
import { isBossId } from "@sequoia-leaf/raid/content/figures.ts";
import { seatCell } from "@sequoia-leaf/raid/hex.ts";

import { stanceOf } from "./acting.ts";
import { drawAims, drumNow, swingNow, toolNow } from "./aimed.ts";
import { drawShadow, hexSign } from "./art/board.ts";
import { clockNow, feetAt, FV, shownCell } from "./board.ts";
import { drawBubbled, waitsForBubble } from "./bubble.ts";
import { drawCalls } from "./call.ts";
import { drawCanopy, hanging } from "./canopy.ts";
import { begin, show, stepShown } from "./fightshow.ts";
import { burst, pace } from "./fx.ts";
import { cellXY, HEX_H, HEX_W, type Pt } from "./geometry.ts";
import { gpuPic } from "./gpu.ts";
import { type HeldAt, heldAt } from "./held.ts";
import type { Speed } from "./keep.ts";
import { DIM, shineOf } from "./light.ts";
import { leadOf, LOOKS } from "./looks.ts";
import { drawShot } from "./marks.ts";
import { type Actor, actorFor, poseOf } from "./motion.ts";
import { aboveHead, drawPlate, type Plate, plateAt, plated, shapeOf } from "./plate.ts";
import { advance, openPlayback, playOut } from "./playback.ts";
import { cachedPlayed, rememberPlayed } from "./resolve-cache.ts";
import { drawShells, inShell } from "./shell.ts";
import { OWN } from "./sides.ts";
import { snd } from "./sounds.ts";
import { drawSpells } from "./spells.ts";
import { type Standing, V } from "./stage.ts";
import { drawWalls } from "./walls.ts";

const markOf = (col: string): HTMLCanvasElement => gpuPic(hexSign(col, CREAM));

export const fightOn = (): boolean => FV.pb !== null;
export const fightState = (): {
  stage: string;
  tick: number;
  clock: number;
  over: boolean;
  result: string | null;
  lit: number;
  thrown: number;
} => ({
  stage: typeof FV.stage === "string" ? FV.stage : "done",
  tick: FV.pb?.fight.tick ?? 0,
  clock: clockNow(),
  over: FV.pb?.fight.over ?? false,
  result: FV.pb?.fight.result ?? null,
  lit: FV.flashes.length,
  thrown: FV.shots.length,
});
export const fightUnits = (): readonly Unit[] => FV.pb?.fight.units ?? [];
// The catalogue of the fight on show: its setup's era.
export const fightCatalog = (): Catalog | null => FV.pb?.fight.cat ?? null;
export const fightEvents = (): readonly FightEvent[] => FV.seen;
export function setSpeed(s: Speed): void {
  FV.speed = s;
}

export function startFight(setup: FightSetup, speed: Speed, bases: BaseLook, done: () => void): void {
  const pb = openPlayback(setup, leadOf);
  FV.pb = pb;
  FV.speed = speed;
  FV.bases = bases;
  FV.stage = "run-in";
  FV.shots = [];
  FV.flashes = [];
  FV.signs = [];
  FV.dusk = 0;
  FV.wane = 0;
  FV.clacked = false;
  FV.bump = { at: -99, px: 0 };
  FV.done = done;
  FV.seen = [];
  FV.ours = OWN.side(setup);
  FV.actors = pb.fight.units.map((u) =>
    actorFor(u, u.summoned ? feetAt(u.cell) : feetAt(seatCell(u.side, u.seat)), u.summoned ? Infinity : -Infinity),
  );
}

export function endFight(): void {
  FV.pb = null;
  FV.stage = "off";
  FV.actors = [];
  FV.shots = [];
  FV.flashes = [];
  FV.signs = [];
  FV.dusk = 0;
  FV.wane = 0;
  FV.done = null;
  FV.seen = [];
  pace.k = 1;
}

export function skipFight(): void {
  const pb = FV.pb;
  if (!pb || typeof FV.stage !== "string") return;
  const hit = cachedPlayed(pb.setup);
  if (hit) {
    pb.fight = hit.fight;
    pb.opening = [];
    pb.coming = [];
    pb.clock = hit.fight.tick;
    FV.seen = [...hit.events];
  } else {
    FV.seen.push(...playOut(pb));
  }
  FV.shots = [];
  FV.flashes = [];
  pb.fight.units.forEach((u, i) => {
    const a = FV.actors[i] ?? actorFor(u, feetAt(u.cell), -Infinity);
    a.unit = u;
    FV.actors[i] = a;
    const at = feetAt(u.cell);
    Object.assign(a, { x: at.x, y: at.y, move: null, blow: null, wind: null, bornAt: -Infinity });
    Object.assign(a, {
      hpShown: u.hp,
      fallAt: u.alive ? Infinity : -999,
      gone: !u.alive,
      rising: false,
      form: u.form,
      castUntil: -99,
    });
  });
  finish();
}

function finish(): void {
  const pb = FV.pb;
  if (typeof FV.stage !== "string" || !pb) return;
  rememberPlayed(pb.setup, pb.fight, FV.seen);
  FV.stage = { done: V.t };
  pace.k = 1;
  const winner = pb.fight.result === "win" ? 0 : pb.fight.result === "loss" ? 1 : -1;
  let n = 0;
  for (const a of FV.actors) {
    if (a?.unit.alive && a.unit.side === winner) a.hopAt = pb.clock + (n++ % 4) * 2;
  }
}

function play(dt: number): void {
  const pb = FV.pb;
  if (!pb) return;
  const moved = advance(pb, dt, FV.speed);
  pace.k = pb.held > 0 ? 0 : FV.speed;
  if (!FV.clacked && V.gap < 0.5) {
    FV.clacked = true;
    snd.clack();
    for (let x = 6; x < 150; x += 12)
      burst(x, 60, 2, ["#cbb894", CREAM], { speed: 16, ttl: 0.35, toward: -Math.PI / 2, spread: 2 });
  }
  for (const lead of moved.begun) begin(lead, pb.fight.cat);
  for (const cue of moved.happened) show(cue, pb.fight.cat);
  if (pb.clock >= 0) FV.stage = "run";
  if (pb.fight.over) {
    pb.clock = Math.max(pb.clock, pb.fight.tick);
    finish();
  }
}

export function stepFightView(dt: number): void {
  const pb = FV.pb;
  if (!pb) return;
  if (FV.stage === "run-in" || FV.stage === "run") play(dt);
  else if (typeof FV.stage !== "string") {
    pb.clock += dt * HZ;
    const tell = V.t - FV.stage.done > 0.7 ? FV.done : null;
    if (tell) {
      FV.done = null;
      tell();
    }
  }
  const c = pb.clock;
  for (const a of FV.actors) {
    if (!a) continue;
    if (a.move) {
      const now = moveAt(a.move, c);
      a.x = now.x;
      a.y = now.y;
      if (now.k >= 1) a.move = null;
    }
    a.hpShown += (a.unit.hp - a.hpShown) * Math.min(1, dt * 10 * FV.speed);
  }
  stepShown(c, pb.fight.cat);
  FV.flashes = FV.flashes.filter((fl) => c < fl.t0 + 10);
  FV.signs = FV.signs.filter((p) => c < p.t0 + 16);
}

export function fightBump(): Pt {
  const d = clockNow() - FV.bump.at;
  if (!FV.pb || FV.bump.px === 0 || d < 0 || d >= 6) return { x: 0, y: 0 };
  const k = Math.round(FV.bump.px * (1 - d / 6));
  return { x: 0, y: Math.floor(d) % 2 === 0 ? k : -Math.ceil(k / 2) };
}

function drawStatus(g: Ctx, a: Actor, x: number, y: number, tall: number, tick: number, peak: number): void {
  const u = a.unit;
  const c = clockNow();
  const half = Math.max(8, Math.round(framesOf(u.kind).wide / 2) + 2);
  if (u.shield > 0) {
    const drop = clamp(3 - (c - a.shieldAt), 0, 3);
    const top = y - tall - 4 - drop * 2;
    g.globalAlpha = 0.85;
    R(g, x - half + 2, top, half * 2 - 4, 1, WATER[3]);
    R(g, x - half + 1, top + 1, 1, 1, WATER[3]);
    R(g, x + half - 2, top + 1, 1, 1, WATER[3]);
    R(g, x - half, top + 2, 1, tall, WATER[3]);
    R(g, x + half - 1, top + 2, 1, tall, WATER[3]);
    R(g, x - half + 3, top + 1, 3, 1, CREAM);
    g.globalAlpha = 1;
  }
  if (u.burnUntil > tick) {
    for (let i = 0; i < 3; i++) {
      const h = 1 + ((Math.floor(c * 0.8) + i * 2) % 3);
      const fx = x - 5 + i * 5;
      R(g, fx, y - h, 1, h, "#e67967");
      R(g, fx, y - h, 1, 1, GOLD[1]);
    }
  }
  if (u.stunUntil > tick) {
    for (let i = 0; i < 3; i++) {
      const ang = c * 0.35 + (i * Math.PI * 2) / 3;
      const sx = x + Math.round(Math.cos(ang) * 6);
      const sy = peak - 4 + Math.round(Math.sin(ang) * 2);
      R(g, sx - 1, sy, 3, 1, GOLD[2]);
      R(g, sx, sy - 1, 1, 3, GOLD[2]);
    }
  }
  if (u.slowUntil > tick) {
    const d = Math.floor(c * 0.4) % 3;
    R(g, x - half + 2, y + 1 + d, 1, 2, WATER[3]);
    R(g, x + half - 3, y + 1 + ((d + 1) % 3), 1, 2, WATER[2]);
  }
  if (u.tauntUntil > tick) {
    R(g, x - 1, peak - 8, 2, 4, "#e67967");
    R(g, x - 1, peak - 3, 2, 1, "#e67967");
  }
  if (u.hasteUntil > tick) {
    const d = Math.floor(c * 0.9) % 3;
    const back = a.left ? half : -half - 1;
    R(g, x + back, y - 5 - d * 3, 2, 1, CREAM);
    R(g, x + back + (a.left ? 2 : -2), y - 9 + d * 2, 2, 1, GOLD[2]);
  }
  if (u.bracedUntil > tick) {
    for (const [dx, dy] of [
      [-half, -tall - 2],
      [half - 1, -tall - 2],
      [-half, 1],
      [half - 1, 1],
    ] as const)
      R(g, x + dx, y + dy, 2, 2, STONE[3]);
  }
}

function pooledShare(a: Actor): number {
  const f = FV.pb?.fight;
  const pool = f?.pools[a.unit.pool];
  if (!f || !pool || pool.left <= 0) return 0;
  const whole = pool.ids.reduce((sum, id) => sum + (f.units[id]?.maxHp ?? 0), 0);
  return whole > 0 ? clamp(pool.left / whole, 0, 1) : 0;
}

export function plateOf(a: Actor, c: number): Plate {
  const u = a.unit;
  return {
    ...shapeOf(u),
    ours: u.side === FV.ours,
    hp: a.hpShown,
    maxHp: u.maxHp,
    shield: u.shield,
    mana: u.mana,
    big: isBossId(u.kind),
    pool: pooledShare(a),
    gift: c - a.giftAt < GIFT,
  };
}

const GIFT = 6;

function drawMound(g: Ctx, x: number, y: number): void {
  R(g, x - 6, y - 1, 12, 3, INK);
  R(g, x - 5, y - 2, 10, 3, EARTH[1]);
  R(g, x - 3, y - 3, 6, 1, EARTH[2]);
  R(g, x - 4, y - 1, 2, 1, EARTH[0]);
}

function swingOf(a: Actor, c: number): { swing: Swing } | null {
  const swing = swingNow(a, c);
  return swing ? { swing } : null;
}

function drawHidden(g: Ctx, cat: Catalog, a: Actor, at: { x: number; y: number; ground: number; left: boolean }): void {
  const kind = a.unit.kind;
  if (hanging(a)) return;
  if (inShell(kind) || LOOKS[kind]?.hides === "pose")
    return drawStanding(g, cat, kind, at.x, at.y, "plain", { pose: "cast", left: at.left });
  drawMound(g, at.x, at.ground);
}

function standing(g: Ctx, cat: Catalog, a: Actor, c: number, tick: number): Standing | null {
  const u = a.unit;
  if (c < a.bornAt || a.gone) return null;
  const p = poseOf(a, c);
  const down = c >= a.fallAt;
  const hidden = u.alive && u.hiddenUntil > tick && !waitsForBubble(u.id);
  const sunk = a.move?.under === true && Math.abs(moveAt(a.move, c).k - 0.5) < 0.35;
  const back = u.side === FV.ours ? 0 : Math.round(V.gap);
  const shine = shineOf(cat, u.kind, u.items, a.x, V.t);
  const x = Math.round(V.bx + a.x + p.dx);
  const ground = Math.round(V.by + a.y + p.dy - back);
  const y = Math.round(ground - p.lift - shine.hop);
  const hover = down ? 0 : hoverAt(u.kind, V.t, a.phase, a.form);
  const left = p.flip ? !a.left : a.left;
  const act = stanceOf(a, c, tick);
  return {
    x: a.x,
    y: a.y - back,
    draw: () => {
      if (hidden && drawBubbled(g, a, x, ground)) return;
      if (hidden) return drawHidden(g, cat, a, { x, y, ground, left });
      if (sunk) return drawMound(g, x, ground);
      if (p.lift > 2) {
        g.fillStyle = "rgba(26,15,30,0.3)";
        g.fillRect(x - 6, ground - 1, 12, 2);
      } else if (!down) drawShadow(g, x, ground, isBossId(u.kind));
      g.globalAlpha = p.alpha * (shine.dim ? DIM : 1);
      drawStanding(g, cat, u.kind, x, y, u.side === FV.ours ? FV.bases : "plain", {
        form: a.form,
        hover: hover + p.rise,
        pose: p.cast ? "cast" : "idle",
        beat: beatAt(V.t, a.phase),
        left,
        flash: p.tint === "flash",
        hurt: p.tint === "hurt",
        lit: shine.lit,
        ...carried(a, c),
        holds: toolNow(a, c),
        ...swingOf(a, c),
        ...drumNow(a, c),
        ...(act ? { act } : { bend: { sx: p.sx, sy: p.sy, lean: left ? -p.lean : p.lean, turn: p.turn } }),
      });
      g.globalAlpha = 1;
    },
    top: () => {
      if (!plated(u, tick, { down, sunk, waiting: waitsForBubble(u.id) })) {
        a.plate = null;
        return;
      }
      const f = framesOf(u.kind, false, a.form);
      const tall = (p.cast ? Math.max(f.tall, f.castTall) : f.tall) + Math.max(0, p.sy);
      const foot = y - 3 - hover - tall;
      const plate = plateOf(a, c);
      drawStatus(g, a, x, y - hover, tall, tick, plateAt(plate, x, foot).peak);
      drawPlate(g, x, foot, plate);
      a.plate = { x: x - V.bx, foot: foot - V.by };
    },
  };
}

function carried(a: Actor, c: number): { carries: { n: number; rock: number } } | null {
  if (!framesOf(a.unit.kind).carries) return null;
  const up = FV.actors.filter((o) => o?.unit.owner === a.unit.id && o.unit.alive && c >= o.bornAt).length;
  const n = Math.max(0, framesOf(a.unit.kind).carries - up);
  const turn = Math.floor((V.t * 2 + a.phase * 3) % (n + 2));
  return { carries: { n, rock: turn < n ? turn : -1 } };
}

export function drawFight(g: Ctx, list: Standing[]): void {
  const pb = FV.pb;
  if (!pb) return;
  const c = pb.clock;
  if (FV.dusk > 0 || FV.wane > 0) {
    g.fillStyle = `rgba(32,14,50,${FV.dusk > 0 ? Math.min(0.5, 0.14 + FV.dusk * 0.03) : 0.07})`;
    g.fillRect(0, 0, V.w, V.h);
  }
  for (const fl of FV.flashes) {
    const k = (c - fl.t0) / 10;
    if (k < 0) continue;
    const at = cellXY(shownCell(fl.cell));
    g.globalAlpha = clamp(1 - k, 0, 1) * 0.75;
    g.drawImage(markOf(fl.col), V.bx + at.x - HEX_W / 2, V.by + at.y - HEX_H / 2);
  }
  g.globalAlpha = 1;
  for (const a of FV.actors) {
    const s = a ? standing(g, pb.fight.cat, a, c, pb.fight.tick) : null;
    if (s) list.push(s);
  }
}

export function drawFightAir(g: Ctx): void {
  const c = clockNow();
  for (const s of FV.shots) drawShot(g, s, c);
  for (const p of FV.signs) {
    const a = FV.actors[p.id];
    if (!a) continue;
    const k = (c - p.t0) / 16;
    const rise = Math.round((1 - (1 - k) * (1 - k)) * 6);
    g.globalAlpha = clamp((1 - k) * 3, 0, 1);
    g.drawImage(
      gpuPic(p.pic),
      Math.round(V.bx + a.x - p.pic.width / 2),
      Math.round(V.by + a.y - framesOf(a.unit.kind).tall - aboveHead(plateOf(a, c)) - p.pic.height - rise),
    );
  }
  g.globalAlpha = 1;
  drawSpells(g);
  drawCalls(g);
  drawShells(g);
  drawAims(g);
  drawWalls(g);
  drawCanopy(g);
}

export function fightHeldUnder(x: number, y: number): HeldAt | null {
  const f = FV.pb?.fight;
  if (!f) return null;
  for (const a of FV.actors) {
    const u = a?.unit;
    if (!a?.plate || !u?.alive || clockNow() < a.bornAt || u.hiddenUntil > f.tick) continue;
    const hit = heldAt(plateAt(plateOf(a, clockNow()), a.plate.x, a.plate.foot).held, x, y);
    if (hit) return hit;
  }
  return null;
}

export function unitUnder(x: number, y: number): { unit: Unit; x: number; y: number } | null {
  let best: Actor | null = null;
  for (const a of FV.actors) {
    if (!a?.unit.alive || clockNow() < a.bornAt) continue;
    const f = framesOf(a.unit.kind);
    const half = Math.max(7, f.wide / 2);
    if (x < a.x - half || x > a.x + half || y > a.y + 4 || y < a.y - f.tall - 2) continue;
    if (!best || a.y > best.y) best = a;
  }
  return best ? { unit: best.unit, x: best.x, y: best.y } : null;
}
