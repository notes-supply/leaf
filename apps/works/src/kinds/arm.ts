/** The Arm is still "leapfrog" in commands, plans and yard saves. */
import {
  DX,
  DY,
  flightPickup,
  hopReach,
  hopWork,
  isItem,
  ITEM_INFO,
  nextOf,
  PACE,
  TICK_MS,
} from "@sequoia-leaf/factory";
import { GOLD } from "@sequoia-leaf/kit/palette.ts";
import { must } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "../art/belts.ts";
import { IRON } from "../art/pal.ts";
import { armActions, armBlocks, armPace, armRate, tilesAway } from "../ui/arm.ts";
import type { KindPage } from "./kind.ts";

export const arm: KindPage = {
  picture: ({ m }, _grade, _carrying, d) => must(m.arm.tool[d]),
  draw(art, y, at) {
    const { arm: rig } = art.m;
    const { i, d, cx, foot, z, mem } = at;
    const item = isItem(at.out) ? at.out : at.also;
    const loaded = isItem(item);
    // Inside a Factory, yard effects (at.real) are off. An Arm with a
    // holder still has a real route and clock. Only the ghost lacks one.
    const placed = at.r >= 0;
    const reach = placed ? hopReach(y, i) : 1;
    const pickup = placed ? flightPickup(y, i) : 1;
    const path = rig.stroke(d, reach, pickup);
    let t = placed ? 0 : 0.5;
    let ease = 0;
    let carrying = false;
    if (loaded || (placed && mem.puffAt[i])) {
      const h = y.holders;
      const den = h.den[at.r] || 1;
      const speed = (PACE[at.grade] ?? 2) * (h.num[at.r] || 1);
      const done = at.work * den + (h.carry[at.r] ?? 0);
      // A clock carries fractions and a fast Arm keeps the surplus after
      // landing. Count the ticks of this trip, so it ends exactly on the handoff.
      const ticks = Math.floor(done / speed);
      const duration = ticks + Math.ceil((hopWork(reach, pickup) * den - done) / speed);
      // On a fresh feed after resting, the fingers are already there.
      // Keep that earlier start until the handoff, even on a passing belt
      // where the first tick of work and the pickup happen together.
      if (!loaded || ticks === 0) mem.face[i] = 0;
      if (loaded && !mem.puffAt[i]) mem.face[i] = 1;
      // A little quicker empty. Give an eight-tick trip full easing. A
      // one-tick trip gets just three frames each way at 60 Hz. Carry a
      // little more speed through its corners to keep the middle in sight.
      const grab = duration <= 2 ? 0.5 : mem.face[i] ? 1 / duration : 0.46;
      ease = Math.min(1, (duration - 2) / 6);
      const lead = at.powered && !at.still ? at.lead * at.pace : 0;
      const p = isItem(at.out) ? 1 : loaded ? (ticks + lead) / duration : 0;
      if (p >= grab) {
        carrying = true;
        t = (p - grab) / (1 - grab);
        mem.puffAt[i] = at.t + ((1 - at.lead) * TICK_MS) / 1000;
      } else if (mem.puffAt[i]) {
        // A drop can empty the holder before the next feed. Finish the
        // return on the screen clock and wait open at the pickup.
        const elapsed = ((at.t - (mem.puffAt[i] ?? 0)) * 1000) / TICK_MS;
        const returned = Math.max(p, elapsed / Math.max(2, duration)) / grab;
        if (returned < 1) t = 1 - returned;
        else if (!loaded) mem.puffAt[i] = 0;
      }
    }

    const travel = t + ease * t * (1 - t) * (2 * t - 1);
    const pose = must(path[Math.round((path.length - 1) * travel)]);
    const x = cx + pose.x;
    const yGrip = foot + pose.y;
    const above = z + Math.max(0, pose.ground + 8) + 32;
    at.stand(rig.base, cx, foot, z, at.a);
    if (at.real) at.put(rig.shadow, x - 4, foot + pose.ground, z + pose.ground - 4, 0.35);
    at.stand(pose, cx, foot, above, at.a);
    if (loaded) {
      const pic = art.item(item);
      const px = carrying ? x : cx - TILE * pickup * DX[d];
      const py = carrying ? yGrip : foot - 9 - TILE * pickup * DY[d];
      at.put(pic, px - (pic.width >> 1), py - (pic.height >> 1), carrying ? above + 1 : z - TILE * pickup * DY[d] - 3);
    }
    const claw = carrying ? rig.grip : rig.free;
    at.put(claw, x - (claw.width >> 1), yGrip - 6, above + 2, at.a);
    // Keep the plate in front even when the boom four tiles below
    // reaches up over this base. A north or south claw swings to one
    // side of the pin, leaving the other side clear for the plate.
    const put = at.front ?? at.put;
    const front = z + 8 * TILE;
    if (at.half) put(must(rig.small[d]), cx - 7 + DY[d], foot - (d === 1 ? 16 : 14), front, at.a);
    else put(must(rig.plate[d]), cx - 5 + DY[d] * 2, foot - (d === 1 ? 12 : 9), front, at.a);
    return foot - 16;
  },
  partner: nextOf,
  faces: true,
  map: [IRON[4], IRON[1]],
  dot: GOLD[1],
  dock: 29,
  pace: (_k, grade, clock = 1) => ({ label: "Moves", value: armPace(grade, clock, 1) }),
  standing: {
    blocks: armBlocks,
    actions: armActions,
    pace: (p) => ({ label: "Moves", value: armRate(p.rate ?? 0) }),
    said: (p) =>
      p.state === "waiting" ? `Waiting for ${p.set === null ? "an item" : ITEM_INFO[p.set]?.many}.` : (p.line ?? ""),
  },
  says: (h) =>
    `Pick up ${tilesAway(h.pickup ?? 1, h.dir + 2)}. Drop ${tilesAway((h.hop ?? 1) + 1, h.dir)}.${h.finger ? "" : h.turns}`,
};
