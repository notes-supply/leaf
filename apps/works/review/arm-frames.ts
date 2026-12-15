/** Follow the pictures handed to the painter at 60 Hz, first across gaps
 * in a passing belt, then with a straight feed at full speed. */
import * as F from "@sequoia-leaf/factory";
import { bareLand } from "@sequoia-leaf/factory/test/land.ts";
import { must } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "../src/art/belts.ts";
import { makeArt } from "../src/art/index.ts";
import { heldIn } from "../src/big.ts";
import { arm } from "../src/kinds/arm.ts";
import type { Drawn } from "../src/kinds/kind.ts";
import { dirAt } from "../src/tiles.ts";

function painted(c: HTMLCanvasElement): boolean {
  const rgba = must(c.getContext("2d")).getImageData(0, 0, c.width, c.height).data;
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i]) return true;
  return false;
}

export function armFrames(visible = painted): void {
  const land = bareLand(32, 32, [], [14, 14]);
  const art = makeArt(land);
  const rig = art.m.arm;
  const draw = must(arm.draw);
  const gear = F.item("gear");
  const perTick = (F.TICK_MS * 60) / 1000;
  for (const d of [0, 1, 2, 3] as const)
    for (const pickup of F.ARM_DISTANCES)
      for (const reach of F.HOP_REACHES) {
        follow(d, pickup, reach, "passing");
        follow(d, pickup, reach, "fast");
        follow(d, pickup, reach, "dark");
        follow(d, pickup, reach, "workshop");
      }

  function follow(d: F.Dir, pickup: F.ArmDistance, reach: F.HopReach, mode: "passing" | "fast" | "dark" | "workshop") {
    const fast = mode === "fast";
    const dark = mode === "dark";
    const y = F.create({ land, seed: 3, tier: 10 });
    const tile = dark ? 25 : 10;
    const i = F.at(y, tile, tile);
    const grade = fast ? 3 : 1;
    const built = F.build(y, F.LEAPFROG, tile, tile, d, Infinity, { pickup, reach, grade });
    if (!built.ok) throw Error(built.why);
    const from = F.pickupOf(y, i);
    const to = F.nextOf(y, i);
    F.place(y, from, F.BELT, fast ? d : F.right(d));
    F.place(y, to, F.BELT, d);
    if (fast) F.setClock(y, i, { n: 5, d: 2 });
    F.rewire(y);
    const r = F.holderOf(y, i);
    if (F.litAt(y, i) === dark) throw Error("Unexpected power at Arm");
    const startX = ((from % land.w) - tile) * TILE;
    const startY = (Math.floor(from / land.w) - tile) * TILE;
    // At delivery the belt takes the load from the near edge of its tile.
    const endX = ((to % land.w) - tile - F.DX[d] / 2) * TILE;
    const endY = (Math.floor(to / land.w) - tile - F.DY[d] / 2) * TILE;
    let boom = false;
    let x = 0;
    let z = 0;
    let grasp = false;
    let loadX = 0;
    let loadY = 0;
    let marked = false;
    let plateX: number | undefined;
    let plateY: number | undefined;
    // Exercise both the normal drawing and the country’s eight-pixel tiles.
    const plate = must((fast ? rig.small : rig.plate)[d]);
    const at: Drawn = {
      real: mode !== "workshop",
      ghost: 0,
      still: false,
      half: fast,
      own: true,
      grade,
      d: dirAt(y, i),
      i,
      r,
      cx: 0,
      foot: 0,
      x: -8,
      top: -16,
      w: 16,
      h: 16,
      z: 0,
      a: 1,
      t: 0,
      look: 0,
      span: 0,
      open: true,
      powered: F.litAt(y, i),
      working: true,
      out: F.NONE,
      also: F.NONE,
      work: 0,
      making: F.NONE,
      design: null,
      pace: 1,
      lead: 0,
      seenX: 0,
      seenY: 0,
      mem: { face: new Uint8Array(i + 1), puffAt: new Float32Array(i + 1), struck: new Uint8Array(i + 1) },
      stand(s, _x, _y, _z, a = 1) {
        if (s !== rig.base && a > 0) boom = visible(s.c);
      },
      put(c, left, top, _z, a = 1) {
        if (a > 0 && c === plate) {
          plateX ??= left;
          plateY ??= top;
          marked = left === plateX && top === plateY;
        }
        if (c === art.item(gear)) {
          loadX = left + (c.width >> 1);
          loadY = top + (c.height >> 1) + 1 + TILE / 2;
        }
        if (a > 0 && (c === rig.grip || c === rig.free)) {
          grasp = c === rig.grip;
          x = left + (c.width >> 1);
          // The claw hangs six pixels above the load, one above the tile centre.
          z = top + 6 + 1 + TILE / 2;
        }
      },
    };
    // At 250% the shortest trips can take just one tick when the
    // previous trip has work left over. Run through that handoff too.
    const ticks = F.hopWork(reach, pickup) / must(F.PACE[grade]);
    const trip = ticks * perTick;
    const limit = fast ? TILE : 5;
    const last = dark ? perTick : fast ? (1 + Math.ceil((5 * ticks) / 2.5)) * perTick : 4 * trip;
    let delivered = 0;
    for (let frame = 0; frame <= last; frame++) {
      if (frame % perTick === 0) {
        if (frame > 0) F.step(y);
        if (fast || frame === 0 || frame === 2 * trip) {
          y.item[from] = gear;
          y.prog[from] = fast ? F.ACROSS : F.ACROSS / 2;
        }
      }
      at.t = 360 + frame / 60;
      at.lead = (frame % perTick) / perTick;
      heldIn(at, y, r);
      const lastX = x;
      const lastZ = z;
      boom = marked = false;
      x = z = NaN;
      loadX = loadY = NaN;
      draw(art, y, at);
      const where = `${mode} Grade ${grade} Arm facing ${d}, ${pickup} back, ${reach + 1} ahead, frame ${frame}`;
      if (!boom || !Number.isFinite(x + z)) throw Error(`${where} lost its boom or claw`);
      if (!marked) throw Error(`${where} lost or moved its direction mark`);
      if (grasp && (loadX !== x || loadY !== z)) throw Error(`${where} lost its load`);
      if (frame && Math.hypot(x - lastX, z - lastZ) > limit) throw Error(`${where} jumped over ${limit} pixels`);
      if ((dark || frame === 0 || (!fast && frame % (2 * trip) === 0)) && (x !== startX || z !== startY))
        throw Error(`${where} missed its pickup`);
      if (dark) continue;
      // Fill the landing while the second gear is in flight.
      if (!fast && frame === 2 * trip + trip / 2) y.item[to] = F.item("brick");
      if (!fast && frame === 3 * trip + perTick) {
        if (at.out !== gear || x !== endX || z !== endY) throw Error(`${where} left a blocked drop`);
        y.item[to] = F.NONE;
        y.prog[to] = 0;
      }
      if (y.item[to] === gear) {
        if (x !== endX || z !== endY) throw Error(`${where} missed its landing`);
        delivered++;
        y.item[to] = F.NONE;
        y.prog[to] = 0;
      }
    }
    if (!dark && delivered < (fast ? 5 : 2)) throw Error(`Only ${delivered} gears landed`);
  }
}
