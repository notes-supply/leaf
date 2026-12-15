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

function painted(c: HTMLCanvasElement): boolean {
  const rgba = must(c.getContext("2d")).getImageData(0, 0, c.width, c.height).data;
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i]) return true;
  return false;
}

export function armFrames(visible = painted): void {
  const land = bareLand(22, 20, [], [14, 14]);
  const art = makeArt(land);
  const rig = art.m.arm;
  const draw = must(arm.draw);
  const gear = F.item("gear");
  const perTick = (F.TICK_MS * 60) / 1000;
  for (const pickup of F.ARM_DISTANCES)
    for (const reach of F.HOP_REACHES) {
      follow(pickup, reach, false);
      follow(pickup, reach, true);
    }

  function follow(pickup: F.ArmDistance, reach: F.HopReach, fast: boolean) {
    const y = F.create({ land, seed: 3, tier: 10 });
    const i = F.at(y, 10, 10);
    const from = i - pickup;
    const to = i + reach + 1;
    const grade = fast ? 3 : 1;
    F.place(y, from, F.BELT, fast ? 0 : 1);
    const built = F.build(y, F.LEAPFROG, 10, 10, 0, Infinity, { pickup, reach, grade });
    if (!built.ok) throw Error(built.why);
    F.place(y, to, F.BELT, 0);
    if (fast) F.setClock(y, i, { n: 5, d: 2 });
    F.rewire(y);
    const r = F.holderOf(y, i);
    let boom = false;
    let x = 0;
    let z = 0;
    const at: Drawn = {
      real: true,
      ghost: 0,
      still: false,
      own: true,
      grade,
      d: 0,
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
      powered: true,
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
        if (a > 0 && (c === rig.grip || c === rig.free)) {
          x = left + (c.width >> 1);
          z = top;
        }
      },
    };
    // At 250% the shortest trips can take just one tick when the
    // previous trip has work left over. Run through that handoff too.
    const ticks = F.hopWork(reach, pickup) / must(F.PACE[grade]);
    const trip = ticks * perTick;
    const limit = fast ? TILE : 5;
    const last = fast ? (1 + Math.ceil((5 * ticks) / 2.5)) * perTick : 4 * trip;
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
      boom = false;
      x = z = NaN;
      draw(art, y, at);
      const where = `Grade ${grade} Arm ${pickup} back, ${reach + 1} ahead, frame ${frame}`;
      if (!boom || !Number.isFinite(x + z)) throw Error(`${where} lost its boom or claw`);
      if (frame && Math.hypot(x - lastX, z - lastZ) > limit) throw Error(`${where} jumped over ${limit} pixels`);
      if (!fast && frame % (2 * trip) === 0 && x !== -TILE * pickup) throw Error(`${where} missed its pickup`);
      // Fill the landing while the second gear is in flight.
      if (!fast && frame === 2 * trip + trip / 2) y.item[to] = F.item("brick");
      if (!fast && frame === 3 * trip + perTick) {
        if (at.out !== gear || x !== TILE * (reach + 0.5)) throw Error(`${where} left a blocked drop`);
        y.item[to] = F.NONE;
        y.prog[to] = 0;
      }
      if (y.item[to] === gear) {
        if (x !== TILE * (reach + 0.5)) throw Error(`${where} missed its landing`);
        delivered++;
        y.item[to] = F.NONE;
        y.prog[to] = 0;
      }
    }
    if (delivered < (fast ? 5 : 2)) throw Error(`Only ${delivered} gears landed`);
  }
}
