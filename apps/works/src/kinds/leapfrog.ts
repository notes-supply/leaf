import { direction, DX, DY, isItem, LEAPFROG, makes, PACE, WORK_OF } from "@sequoia-leaf/factory";
import { GOLD, GREEN } from "@sequoia-leaf/kit/palette.ts";
import { perMinute } from "@sequoia-leaf/kit/say.ts";
import { must } from "@sequoia-leaf/kit/util.ts";

import type { KindPage } from "./kind.ts";

export const leapfrog: KindPage = {
  picture: ({ m }) => must(m.leapfrog[0], "Leapfrog").c,
  draw(art, y, at) {
    const n = at.also;
    const flying = isItem(n);
    const h = y.holders;
    const pace = ((PACE[at.grade] ?? 0) * (h.num[at.r] || 1)) / (h.den[at.r] || 1);
    const lead = at.working && !at.still ? at.lead * pace * at.pace : 0;
    const p = flying ? Math.min(1, (at.work + lead) / (WORK_OF[LEAPFROG] ?? 1)) : 0;
    const pose = flying ? (p < 0.25 ? 1 : p < 0.6 ? 2 : 0) : 0;
    const s = art.m.leapfrog[pose];
    if (s) at.stand(s, at.cx, at.foot, at.z, at.a);
    if (flying) {
      const pic = art.item(n);
      // The spring squats first. Cargo clears the roofs on the intervening tile.
      const hop = Math.max(0, (p - 0.18) / 0.82);
      const x = DX[at.d] * 32 * hop;
      const rise = DY[at.d] * 32 * hop - 64 * hop * (1 - hop);
      at.put(
        pic,
        at.cx + Math.round(x) - (pic.width >> 1),
        at.foot - 12 + Math.round(rise) - (pic.height >> 1),
        at.z + 36,
      );
    }
    return at.foot - 16;
  },
  pointer: "holding",
  faces: true,
  map: [GREEN[3], GREEN[1]],
  dot: GOLD[2],
  dock: 29,
  pace: (k, grade, clock = 1) => ({ label: "Hops", value: perMinute(makes(k, grade, null) * clock) }),
  says: (h) => `Green picks up. Gold lands 2 tiles ${direction(h.dir)}.${h.finger ? "" : h.turns}`,
};
