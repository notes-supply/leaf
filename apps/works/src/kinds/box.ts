/**
 * The box on the page (`@sequoia-leaf/factory`'s `kinds/box.ts`): one of its player's designs done in
 * nine tiles. Dark until boxes open: no dock slot shows it while no yard has it unlocked, and it is
 * drawn as the assembler's hall, at rest or at work, until it has a look of its own.
 */
import { BARK, PAPER } from "@sequoia-leaf/kit/palette.ts";

import { hallOf } from "../art/assembler.ts";
import { CLAY } from "../art/pal.ts";
import type { KindPage } from "./kind.ts";
import { MACHINE } from "./machine.ts";

export const box: KindPage = {
  ...MACHINE,
  picture: () => hallOf(1, 1, false, 0).c,
  draw(_art, _y, at) {
    at.stand(hallOf(at.d, 1, at.working, 0), at.cx, at.foot, at.z, at.a);
    return at.foot - 56;
  },
  map: [CLAY[0], BARK[1]],
  dot: PAPER[1],
  dock: 28,
};
