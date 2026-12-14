/** The Arm is still "leapfrog" in commands, plans and yard saves. */
import { DX, DY, flightPickup, hopReach, hopWork, isItem, nextOf, PACE, TICK_MS } from "@sequoia-leaf/factory";
import { GOLD } from "@sequoia-leaf/kit/palette.ts";
import { exact, PER_MINUTE } from "@sequoia-leaf/kit/say.ts";

import { FOLDED, stroke } from "../art/arm.ts";
import { TILE } from "../art/belts.ts";
import { IRON } from "../art/pal.ts";
import { armActions, armBlocks, armPace, tilesAway } from "../ui/arm.ts";
import type { KindPage } from "./kind.ts";

/** The empty fingers return during the first quarter of a cycle. While
 * they're coming back the next item stays visible at the pickup. */
const GRAB = 0.25;

export const arm: KindPage = {
  picture: ({ m }) => m.arm.tool,
  draw(art, y, at) {
    const { arm: rig } = art.m;
    const { i, d, cx, foot, z, mem } = at;
    const item = isItem(at.out) ? at.out : at.also;
    const loaded = isItem(item);
    const reach = at.real ? hopReach(y, i) : 1;
    const pickup = at.real ? flightPickup(y, i) : 1;
    const length = stroke(reach, pickup);
    let pos = -FOLDED;
    let carrying = false;
    if (loaded || (at.real && mem.face[i])) {
      const h = y.holders;
      const speed = ((PACE[at.grade] ?? 0) * (h.num[at.r] || 1)) / (h.den[at.r] || 1);
      const lead = at.powered && !at.still ? at.lead * speed * at.pace : 0;
      const work = hopWork(reach, pickup);
      const p = isItem(at.out) ? 1 : loaded ? Math.min(1, (at.work + lead) / work) : 0;
      if (p >= GRAB) {
        const t = (p - GRAB) / (1 - GRAB);
        pos = Math.round(length * t * t * (3 - 2 * t));
        carrying = true;
        mem.face[i] = pos;
        mem.puffAt[i] = at.t;
      } else {
        const last = Math.min(length, mem.face[i] ?? 0);
        const elapsed = ((at.t - (mem.puffAt[i] ?? 0)) * 1000 * speed) / (work * TICK_MS);
        const left = 1 - Math.max(p, elapsed) / GRAB;
        if (last && left > 0) pos = Math.round(last * Math.min(1, left));
        else {
          mem.face[i] = 0;
          if (loaded) pos = -Math.round(FOLDED * (1 - p / GRAB));
        }
      }
    }

    const pose = rig.pose(d, reach, pickup, pos);
    const x = cx + pose.x;
    const yGrip = foot + pose.y;
    const above = pos === -FOLDED ? z + 0.1 : z + Math.max(0, pose.ground + 8) + 32;
    at.stand(rig.base, cx, foot, z, at.a);
    if (pos >= 0) at.put(rig.shadow, x - 4, foot + pose.ground, z + pose.ground - 4, 0.35);
    at.stand(pose, cx, foot, above, at.a);
    if (loaded) {
      const pic = art.item(item);
      const px = carrying ? x : cx - TILE * pickup * DX[d];
      const py = carrying ? yGrip : foot - 9 - TILE * pickup * DY[d];
      at.put(pic, px - (pic.width >> 1), py - (pic.height >> 1), carrying ? above + 1 : z - TILE * pickup * DY[d] - 3);
    }
    const claw = carrying ? rig.grip : pos < -FOLDED / 2 ? rig.tucked : rig.free;
    at.put(claw, x - (claw.width >> 1), yGrip - 6, above + 2, at.a);
    return foot - 16;
  },
  pointer: "bare",
  partner: nextOf,
  faces: true,
  map: [IRON[4], IRON[1]],
  dot: GOLD[1],
  dock: 29,
  pace: (_k, grade, clock = 1) => ({ label: "Moves", value: armPace(grade, clock, 1) }),
  standing: {
    blocks: armBlocks,
    actions: armActions,
    pace: (p) => ({ label: "Moves", value: `${exact(p.rate ?? 0)} ${PER_MINUTE}` }),
    said: (p) => `${tilesAway(p.pickup ?? 1, p.straight + 2)} to ${tilesAway((p.reach ?? 1) + 1, p.straight)}`,
  },
  says: (h) =>
    `Pick up ${tilesAway(h.pickup ?? 1, h.dir + 2)}. Drop ${tilesAway((h.hop ?? 1) + 1, h.dir)}.${h.finger ? "" : h.turns}`,
};
