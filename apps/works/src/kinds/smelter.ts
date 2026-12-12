/**
 * The scrap smelter on the page (tier 9): the breaker's cousin (`art/smelter.ts`), its crucible
 * glowing while it smelts and dark at rest. Stopped, the thing it holds sits in the chute's mouth, so
 * what is stuck can be seen. Each thing it smelts lets go a grey puff from its stack. Its card says how much salvage it smelts a minute and shows its
 * mix of 20, the next picked out, and what it gives of each a minute.
 */
import { isItem, kind, MIX_OF, mixPerMinute, type Yard } from "@sequoia-leaf/factory";
import { lessMotion } from "@sequoia-leaf/kit/dom.ts";
import { GOLD } from "@sequoia-leaf/kit/palette.ts";

import { CLAY, IRON } from "../art/pal.ts";
import { mouthOf, PAD, smelterIcon, smelterOf, stackTop, TALL } from "../art/smelter.ts";
import { clockShare } from "../clock/view.ts";
import { puff } from "../fx.ts";
import type { Drawn, KindPage } from "./kind.ts";
import { mixPace, mixRows } from "./mix.ts";

const SMELTER = kind("smelter");
/** What its card says it smelts a minute: its kind's flat out, and a standing one's now. */
const SMELTS = mixPace("Smelts");
/** On the map and in a blueprint's picture: the breaker's clay, a hotter shade of it, with its crucible's glow at its middle. */
const HOT = [CLAY[2], CLAY[0]] as const;

/** Each thing it smelts lets go a puff of smoke from its stack, as fast as it gives them. */
function puffs(y: Yard, at: Drawn): void {
  if (!at.real || at.still || !at.working || lessMotion() || at.t <= (at.mem.puffAt[at.i] ?? 0)) return;
  const rate = mixPerMinute(SMELTER, at.grade) * clockShare(y, at.i);
  at.mem.puffAt[at.i] = at.t + 60 / Math.max(1, rate) / Math.max(0.1, at.pace);
  const [u, v] = stackTop(at.d);
  puff(at.x + u + at.seenX, at.top + v + at.seenY, 2, IRON[3], 6);
}

export const smelter: KindPage = {
  picture: (_p, n) => smelterIcon(n),
  draw(art, y, at) {
    const lit = at.working ? 1 + (lessMotion() ? 0 : Math.floor(at.t * 6) % 2) : 0;
    at.put(smelterOf(at.grade, at.d, lit), at.x - PAD, at.top - PAD - TALL, at.z, at.a);
    // Stopped with a thing finished, it sits in the chute's mouth.
    if (at.real && !at.working && isItem(at.out)) {
      const [mx, my] = mouthOf(at.x, at.top, at.d);
      const pic = art.item(at.out);
      at.put(pic, Math.round(mx - pic.width / 2), Math.round(my - pic.height / 2), at.z + 0.01, at.a);
    }
    puffs(y, at);
    return at.top - TALL;
  },
  lamps: (_y, i, x, foot, at, out) => {
    if (at.working(i)) out.push({ x, y: foot - 14, r: 14, power: 0.5, reach: false });
  },
  pointer: "bare",
  pace: SMELTS.kind,
  rows: (p) => mixRows(SMELTER, null, mixPerMinute(SMELTER, p.grade)),
  standing: { rows: (p) => mixRows(SMELTER, p.mix, p.rate ?? 0), pace: SMELTS.now },
  holdsUp: () => MIX_OF[SMELTER]?.holds ?? 8,
  map: HOT,
  dot: GOLD[0],
  dock: 25,
  faces: true,
};
