/** A workshop at the yard's native scale. The walls and floor are painted once.
 * Belts, machines and the member use the same poses as outside. */
import * as F from "@sequoia-leaf/factory";
import { lessMotion } from "@sequoia-leaf/kit/dom.ts";
import { CORAL, CREAM, GOLD } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { bake, FOOT_X, FOOT_Y, lookFor, paintSkin, posed } from "@sequoia-leaf/kit/skin.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { ALONG, marchAt, ride, TILE } from "../art/belts.ts";
import { clockwork } from "../art/clockwork.ts";
import { drawHatch, hatch, sill, sparks } from "../art/fittings.ts";
import type { Art } from "../art/index.ts";
import { lookOf } from "../art/machines.ts";
import { SIDE, TOP, workfloor } from "../art/workfloor.ts";
import { boxIn, drawnFrom, heldIn, pointersOn } from "../big.ts";
import type { Character } from "../figure/character.ts";
import { out } from "../figure/out.ts";
import { shadeOf, yourLook } from "../figure/you.ts";
import { pageOf } from "../kinds/index.ts";
import type { Drawn } from "../kinds/kind.ts";
import { flatBelt } from "../kinds/tunnel.ts";
import { beltDir, cameFrom, dirAt, hooded } from "../tiles.ts";

export interface Cursor {
  readonly tiles: readonly number[];
  readonly place?: readonly F.Piece[];
  readonly blocked?: boolean;
}

/** The cross marks come out only while building. */
function grid(w: number, h: number) {
  const { c, g } = makeCanvas(w * TILE, h * TILE);
  for (let x = TILE; x < c.width; x += TILE) {
    for (let y = TILE; y < c.height; y += TILE) {
      R(g, x - 1, y, 3, 1, "#ffe9a692");
      R(g, x, y - 1, 1, 3, "#ffe9a692");
    }
  }
  g.strokeStyle = "#ffcf7e94";
  g.strokeRect(TILE + 0.5, TILE + 0.5, c.width - 2 * TILE - 1, c.height - 2 * TILE - 1);
  return c;
}

function guide(g: Ctx, art: Art, w: number, cursor: Cursor) {
  const colour = cursor.blocked ? CORAL : GOLD[2];
  for (const i of cursor.tiles) {
    if (i < 0) continue;
    const x = (i % w) * TILE,
      z = Math.floor(i / w) * TILE;
    R(g, x, z, TILE, TILE, colour + "56");
    for (const a of [0, 15])
      for (const b of [0, 15]) {
        R(g, x + a, z + b, a ? -4 : 4, 1, colour);
        R(g, x + a, z + b, 1, b ? -4 : 4, colour);
      }
  }
  if (!cursor.place) return;
  g.globalAlpha = cursor.blocked ? 0.42 : 0.82;
  for (const p of cursor.place) {
    const x = p.x * TILE,
      y = p.y * TILE;
    if (p.kind === F.CRATE) hatch(g, x, y, p.dir, p.open !== false);
    else {
      const area = F.boxOf([p]);
      const cx = (area.x + area.w * 0.5) * TILE;
      if (p.kind !== F.BELT && p.kind !== F.TUNNEL) {
        const img = art.icon(p.kind, p.grade);
        g.drawImage(img, cx - (img.width >> 1), (area.y + area.h) * TILE - img.height);
      }
      const pointer = art.m.pointerLit[p.dir];
      if (pointer)
        for (const [a, b] of p.span ? F.cellsOf(p) : [[p.x, p.y] as const])
          g.drawImage(pointer, a * TILE + 8 - (pointer.width >> 1), b * TILE + 8 - (pointer.height >> 1));
    }
  }
  g.globalAlpha = 1;
}

export function painter(art: Art, w: number, h: number, seed: number) {
  const floor = workfloor(w, h, seed);
  const marks = grid(w, h);
  const wheel = clockwork();
  const cat = sill(w * 8);
  const dropping = new Map<number, number>();
  let prize: { x: number; y: number; at: number; item: F.Item } | null = null;
  const body = out()?.abroad.body ?? yourLook() ?? bake(paintSkin(lookFor("Pipwick")));
  const { c, g } = makeCanvas(floor.width, floor.height, true);
  g.translate(SIDE, TOP);
  const put = (pic: HTMLCanvasElement, x: number, y: number) => g.drawImage(pic, Math.round(x), Math.round(y));
  const centre = (pic: HTMLCanvasElement, x: number, y: number) =>
    put(pic, x - (pic.width >> 1), y - (pic.height >> 1));
  let last: F.Yard | null = null;
  const at: Drawn = {
    i: 0,
    d: 0,
    grade: 0,
    look: 0,
    span: 0,
    open: true,
    x: 0,
    top: 0,
    w: 0,
    h: 0,
    foot: 0,
    cx: 0,
    z: 0,
    a: 1,
    real: false,
    ghost: 0,
    still: false,
    own: false,
    powered: true,
    working: false,
    r: -1,
    out: F.NONE,
    also: F.NONE,
    making: F.NONE,
    design: null,
    work: 0,
    t: 0,
    pace: 1,
    lead: 0,
    seenX: 0,
    seenY: 0,
    mem: {
      face: new Uint8Array(w * h),
      struck: new Uint8Array(w * h),
      puffAt: new Float32Array(w * h),
    },
    stand: (s, x, y) => put(s.c, x - s.ax, y - s.ay),
    put,
  };
  return {
    c,
    cat,
    placed(yard: F.Yard, pieces: readonly F.Piece[], now: number) {
      dropping.clear();
      if (lessMotion()) return;
      pieces.forEach((p, index) => dropping.set(F.at(yard, p.x, p.y), now + Math.min(index, 9) * 0.055));
    },
    draw(trial: F.InteriorTest, person: Character, now: number, lead: number, hover: Cursor, building: boolean) {
      const y = trial.yard;
      const t = ((y.tick + lead) * F.TICK_MS) / 1000;
      const still = lessMotion();
      put(floor, -SIDE, -TOP);
      wheel(g, w * 8, still ? 0 : t);
      cat.draw(g, now, still);
      if (building) put(marks, 0, 0);
      const steps = marchAt(t);
      const fresh = y !== last;
      if (fresh) prize = null;
      last = y;
      for (let i = 0; i < y.kind.length; i++) {
        const k = y.kind[i] ?? F.NONE;
        if (k === F.NONE || (dropping.get(i) ?? 0) > now) continue;
        const x = (i % w) * TILE,
          z = Math.floor(i / w) * TILE;
        const d = dirAt(y, i);
        if (k === F.CRATE) {
          drawHatch(g, art, trial, i, x, z, d, t, lead);
          const made = trial.outputs.get(F.holderOf(y, i));
          if (!prize && made && !still) prize = { x: x + 8, y: z + 8, at: now, item: made.item };
          continue;
        }
        const page = pageOf(k);
        if (fresh) at.mem.face[i] = page?.fresh?.(y, i) ?? 0;
        if (!page?.arms) continue;
        const arms = page.arms(y, i);
        put(flatBelt(y, i, arms, steps, steps[1] ?? 0, undefined), x, z);
        const n = y.item[i] ?? F.NONE;
        if (F.isItem(n)) {
          const progress = Math.min(1, (y.prog[i] ?? 0) / F.ACROSS + lead * (ALONG[y.grade[i] ?? 0] ?? 0));
          const from = cameFrom(y, i),
            to = page.rides?.(y, i, arms, n) ?? beltDir(y, i);
          if (!hooded(y, i, progress))
            centre(art.item(n), x + ride(from, to, progress, false), z + ride(from, to, progress, true) - 1);
        }
        const lay = (pic?: HTMLCanvasElement) => {
          if (pic) put(pic, x, z);
        };
        if (page.laid) page.laid(art, y, i, d, arms, lay);
        else lay(page.top?.(art, y, i, d, false));
      }
      for (let i = 0; i < y.kind.length; i++) {
        const k = y.kind[i] ?? F.NONE;
        if (k === F.NONE || k === F.CRATE || (dropping.get(i) ?? 0) > now || !drawnFrom(y, i)) continue;
        const page = pageOf(k);
        if (!page?.draw) continue;
        at.i = i;
        at.d = dirAt(y, i);
        at.grade = y.grade[i] ?? 1;
        at.look = lookOf(at.grade);
        at.span = y.span[i] ?? 0;
        at.t = t;
        at.lead = lead;
        at.working = F.STATES[F.condition(y, i) % F.TROUBLE] === "working";
        boxIn(at, k, at.d, (i % w) * TILE, Math.floor(i / w) * TILE);
        heldIn(at, y, F.holderOf(y, i));
        page.draw(art, y, at);
        if (page.pointer) pointersOn(art, at, k, false, false);
      }
      for (const [i, start] of dropping) {
        const age = (now - start) / 0.38;
        if (age > 1) dropping.delete(i);
        else sparks(g, (i % w) * TILE + 8, Math.floor(i / w) * TILE + 10, age);
      }
      guide(g, art, w, hover);
      const pose = posed(body, person.way, person.pose);
      put(shadeOf(false), person.drawX - 4, person.drawY - 2);
      if (pose) put(pose, person.drawX - FOOT_X, person.drawY - FOOT_Y - person.lift);
      if (prize && now - prize.at < 1.15 && !still) {
        const age = (now - prize.at) / 1.15;
        sparks(g, prize.x, prize.y, age, true);
        const item = art.item(prize.item);
        const x = prize.x,
          v = prize.y - 17 - Math.round(14 * Math.sin(age * Math.PI * 0.65));
        g.globalAlpha = Math.min(1, (1 - age) * 4);
        R(g, x - 10, v - 10, 20, 20, "#301f2c");
        R(g, x - 8, v - 11, 16, 22, CREAM);
        R(g, x - 9, v - 9, 18, 18, GOLD[1]);
        g.drawImage(item, x - item.width, v - item.height, item.width * 2, item.height * 2);
        g.globalAlpha = 1;
      }
    },
  };
}
