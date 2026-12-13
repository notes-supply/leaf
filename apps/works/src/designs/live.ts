/** The placed Factory already has a clock. Drive its cutaway from work the
 * yard actually completed, even when it stalls halfway through a tick.
 * Only the goods waiting at its exit ports go on the live counter. */
import * as F from "@sequoia-leaf/factory";
import type { Pt } from "@sequoia-leaf/kit/util.ts";

export function watchBox(from: Pt, design: number) {
  let prior: { yard: F.Yard; tick: number; work: number; span: number } | null = null;
  let owing = 0;
  let rate = 0;
  const tile = (y: F.Yard) => {
    const i = F.pieceOf(y, F.at(y, from.x, from.y));
    return F.boxDesignAt(y, i) === design ? i : -1;
  };
  return {
    tile,
    state(y: F.Yard) {
      const i = tile(y);
      return i < 0 ? "unpowered" : (F.STATES[F.condition(y, i) % F.TROUBLE] ?? "idle");
    },
    elapsed(y: F.Yard, dt: number) {
      const i = tile(y);
      const span = y.boxes.get(i)?.pace?.halves;
      if (!span) {
        prior = null;
        owing = 0;
        return 0;
      }
      const row = F.holderOf(y, i);
      const work = y.holders.work[row] ?? 0;
      if (!prior || prior.yard !== y || prior.span !== span || prior.tick > y.tick) {
        prior = { yard: y, tick: y.tick, work, span };
        owing = 0;
      } else if (prior.tick !== y.tick) {
        const halfTicks = (work - prior.work + span) % span;
        const passed = y.tick - prior.tick;
        // A resync or a long absence must not replay hours of animation.
        const actual = halfTicks <= passed * 2 ? halfTicks : 0;
        const clock = F.clockAt(y.holders, row);
        rate = clock ? clock.n / clock.d : 1;
        // The meter can advance up to the next ingredient before asking for
        // it. An empty line should stay still throughout that wait.
        owing =
          F.STATES[F.condition(y, i) % F.TROUBLE] === "working"
            ? Math.min(F.TICK_MS * 2, owing + (actual * F.TICK_MS) / 2)
            : 0;
        prior.tick = y.tick;
        prior.work = work;
      }
      const elapsed = Math.min(owing, dt * rate);
      owing -= elapsed;
      return elapsed;
    },
    waiting(y: F.Yard) {
      const run = y.boxes.get(tile(y));
      if (!run?.pace) return [];
      return Array.from(run.pace.outs).flatMap((item, i) =>
        F.isItem(item) ? [{ item, count: run.made[i] ?? 0 }] : [],
      );
    },
  };
}
