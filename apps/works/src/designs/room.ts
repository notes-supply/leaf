/** A workshop at the yard's native scale. The walls and floor are painted once.
 * Belts, machines and the member use the same poses as outside. */
import * as F from "@sequoia-leaf/factory";
import { lessMotion } from "@sequoia-leaf/kit/dom.ts";
import { GOLD } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { write } from "@sequoia-leaf/kit/text.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { ALONG, marchAt, ride, TILE } from "../art/belts.ts";
import { factoryFloor } from "../art/factory-floor.ts";
import { drawHatch, hatch, sill, sparks } from "../art/fittings.ts";
import { SUN_SLOPE } from "../art/gantry.ts";
import type { Art } from "../art/index.ts";
import { jig } from "../art/jig.ts";
import { lookOf } from "../art/machines.ts";
import { boxIn, drawnFrom, heldIn, pieceBox, pointersOn } from "../big.ts";
import type { Hall } from "../era.ts";
import type { Character } from "../figure/character.ts";
import { corners, grid, surface } from "../interiors/floor.ts";
import { pageOf } from "../kinds/index.ts";
import type { Drawn } from "../kinds/kind.ts";
import { flatBelt } from "../kinds/tunnel.ts";
import { beltDir, cameFrom, dirAt, hooded } from "../tiles.ts";

const assembler = F.kind("assembler");

export interface Cursor {
  readonly tiles: readonly number[];
  readonly place?: readonly F.Piece[];
  readonly blocked?: boolean;
}

function guide(g: Ctx, art: Art, w: number, cursor: Cursor) {
  for (const i of cursor.tiles) {
    if (i >= 0) corners(g, (i % w) * TILE, Math.floor(i / w) * TILE, cursor.blocked);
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
        const img = p.kind === assembler ? jig(p.grade ?? 1, 0) : art.icon(p.kind, p.grade, undefined, p.dir);
        g.drawImage(img, cx - (img.width >> 1), (area.y + area.h) * TILE - img.height);
        if (p.kind === F.LEAPFROG) continue;
      }
      const pointer = art.m.pointerLit[p.dir];
      if (pointer)
        for (const [a, b] of p.span ? F.cellsOf(p) : [[p.x, p.y] as const])
          g.drawImage(pointer, a * TILE + 8 - (pointer.width >> 1), b * TILE + 8 - (pointer.height >> 1));
    }
  }
  g.globalAlpha = 1;
}

export function painter(art: Art, w: number, h: number, hall: Hall, seed: number) {
  const { floor, overhead, sunlight } = factoryFloor(w, h, hall, seed);
  const shade = makeCanvas(sunlight.width, sunlight.height);
  function cast(y: F.Yard) {
    const shadow = shade.g;
    shadow.clearRect(0, 0, shade.c.width, shade.c.height);
    shadow.drawImage(sunlight, 0, 0);
    shadow.globalCompositeOperation = "destination-out";
    // Recut the sunlit part of the floor only when the layout changes.
    for (let i = 0; i < Math.min(y.kind.length, w * Math.ceil(shade.c.height / TILE)); i++) {
      const k = y.kind[i] ?? F.NONE;
      if (k === F.NONE || k === F.CRATE || k === F.BELT || k === F.TUNNEL || !drawnFrom(y, i)) continue;
      const area = pieceBox(y, i);
      const stop = TILE * (area.y + area.h);
      const length = Math.min(30, area.h * 11);
      for (let z = 0; z < length; z++)
        R(shadow, area.x * TILE + Math.round(z * SUN_SLOPE), stop + z - 2, area.w * TILE, 1, "#000");
    }
    shadow.globalCompositeOperation = "source-over";
  }
  const marks = grid(w, h, 1);
  const cat = sill(w * 8);
  const dropping = new Map<number, number>();
  let prize: { x: number; y: number; at: number; item: F.Item } | null = null;
  const { c, g, put, start, figure } = surface(floor);
  const signs: { pic: HTMLCanvasElement; x: number; y: number }[] = [];
  let marked = 0;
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
    half: false,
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
    front(pic, x, y) {
      const sign = signs[marked++];
      if (sign) {
        sign.pic = pic;
        sign.x = x;
        sign.y = y;
      } else signs.push({ pic, x, y });
    },
  };
  return {
    c,
    cat,
    placed(yard: F.Yard, pieces: readonly F.Piece[], now: number) {
      dropping.clear();
      if (lessMotion()) return;
      pieces.forEach((p, index) => dropping.set(F.at(yard, p.x, p.y), now + Math.min(index, 9) * 0.055));
    },
    draw(
      trial: F.InteriorTest,
      person: Character,
      now: number,
      lead: number,
      hover: Cursor,
      building: boolean,
      live: boolean,
      state: string,
    ) {
      const powered = state !== "unpowered";
      const y = trial.yard;
      const t = ((y.tick + lead) * F.TICK_MS) / 1000;
      const still = lessMotion();
      start();
      if (last !== y) cast(y);
      put(shade.c, 0, 0);
      let flash = 0;
      if (!still && state === "working")
        for (const delivery of trial.outputs.values())
          flash = Math.max(flash, 1 - (y.tick - delivery.tick + lead) * 0.35);
      overhead(g, still ? 0 : t, flash, powered);
      cat.draw(g, now, still);
      if (building) put(marks, 0, 0);
      const steps = marchAt(t);
      const fresh = y !== last;
      if (fresh) at.mem.puffAt.fill(0);
      marked = 0;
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
          if (!live && !prize && made && !still) prize = { x: x + 8, y: z + 8, at: now, item: made.item };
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
        at.powered = k !== F.LEAPFROG || powered;
        at.d = dirAt(y, i);
        at.grade = y.grade[i] ?? 1;
        at.look = lookOf(at.grade);
        at.span = y.span[i] ?? 0;
        at.t = t;
        at.lead = lead;
        at.working = state === "working" && F.STATES[F.condition(y, i) % F.TROUBLE] === "working";
        boxIn(at, k, at.d, (i % w) * TILE, Math.floor(i / w) * TILE);
        heldIn(at, y, F.holderOf(y, i));
        if (k === assembler) {
          const beat = !still && at.working ? 1 + (Math.floor(t * 12) % 8) : 0;
          put(jig(at.grade, beat), at.x, at.top);
          const item = F.isItem(at.making) ? at.making : at.out;
          if (F.isItem(item) && beat !== 5) centre(art.item(item), at.cx, at.foot - 21);
        } else page.draw(art, y, at);
        if (page.pointer) pointersOn(art, at, k, false, false);
      }
      for (let i = 0; i < marked; i++) {
        const sign = signs[i];
        if (sign) put(sign.pic, sign.x, sign.y);
      }
      for (const [i, began] of dropping) {
        const age = (now - began) / 0.38;
        if (age > 1) dropping.delete(i);
        else sparks(g, (i % w) * TILE + 8, Math.floor(i / w) * TILE + 10, age);
      }
      guide(g, art, w, hover);
      figure(person);
      if (!live && prize && now - prize.at < 1.15 && !still) {
        const age = (now - prize.at) / 1.15;
        sparks(g, prize.x, prize.y, age, true);
        const item = art.item(prize.item);
        const x = prize.x,
          v = prize.y - 17 - Math.round(14 * Math.sin(age * Math.PI * 0.65));
        g.globalAlpha = Math.min(1, (1 - age) * 4);
        R(g, x - 16, v - 8, 32, 16, "#291b2e");
        R(g, x - 15, v - 9, 30, 18, "#291b2e");
        R(g, x - 14, v - 8, 28, 16, GOLD[1]);
        R(g, x - 13, v - 7, 26, 14, "#302539");
        g.drawImage(item, x - 12, v - (item.height >> 1));
        write(g, "+1", x + 1, v - 5, { colour: GOLD[2] });
        g.globalAlpha = 1;
      }
    },
  };
}
