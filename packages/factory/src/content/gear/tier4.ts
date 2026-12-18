import { arm, barrel, hit, powder, straight, volley } from "./arms.ts";
import { footwear, jacket } from "./cloth.ts";
import { good } from "./kind.ts";
import { strap } from "./strap.ts";

export const rifle = good(
  "rifle",
  {
    order: 16,
    name: "Watch rifle",
    many: "watch rifles",
    detail: "A long sight and a long breath. Line up two targets with a single shot.",
    bench: "clock",
    sample: "burr",
    step: 4,
    study: { tier: 4, cost: { brass: 225 }, needs: ["lenses"] },
    make: { by: "bench", ticks: 20, from: { spyglass: 1, gear: 2 } },
  },
  arm([".......t", "...y..t.", "..St.S..", "...yS...", "..NSs...", "nNy.b...", "Nb......", "b......."], {
    power: 40,
    reach: 298,
    arc: 0,
    wind: 436,
    recover: 648,
    cost: 29,
    hue: "S",
    muzzle: 13,
    shot: { pattern: volley(), flight: straight(605, 3), impact: hit(2), trail: { length: 24 } },
    paint: barrel(13, false, (g) => {
      const { BARK, CREAM, GOLD } = g;
      g.rect(-3, -7, 2, 5, BARK[3]);
      g.rect(-4, -7, 2, 9, g.IRON[2]);
      g.rect(-5, -7, 3, 2, GOLD[1]);
      g.rect(-5, 0, 3, 2, GOLD[0]);
      g.rect(-5, -7, 2, 1, CREAM);
      g.rect(-2, -13, 4, 1, g.IRON[1]);
    }),
    voice: powder(false, true),
  }),
);

export const mantle = good(
  "mantle",
  {
    order: 7,
    name: "Warden mantle",
    many: "warden mantles",
    detail: "Warm brass lining. Health and recovery in balance.",
    bench: "tailor",
    sample: "bell",
    step: 4,
    study: { tier: 4, cost: { brass: 180 }, needs: ["clockmaking", "brassfolio"] },
    make: { by: "bench", ticks: 20, from: { clock: 1, brass: 1 } },
  },
  jacket("dgWY", { life: 120, recovery: 27 }, { shape: "cloak", tails: true }),
);

export const spring = good(
  "spring",
  {
    order: 11,
    name: "Clock springs",
    many: "clock springs",
    detail: "Dodge again sooner. Each leap costs more.",
    bench: "clock",
    sample: "hart",
    step: 4,
    study: { tier: 4, cost: { brass: 155 }, needs: ["clockmaking"] },
    make: { by: "bench", ticks: 20, from: { clock: 1, tool: 1 } },
  },
  footwear("XHOy", { distance: 50, cost: 29, cooldown: 540 }, { shape: "skates", bindings: true }),
);

export const balancer = good(
  "balancer",
  {
    order: 40,
    name: "Balance belt",
    many: "balance belts",
    detail: "A weighted brass dial keeps you steady. Your next dodge comes sooner.",
    bench: "clock",
    sample: "hart",
    step: 4,
    study: { tier: 4, cost: { brass: 165 }, needs: ["clockmaking", "brassfolio"] },
    make: { by: "bench", ticks: 20, from: { clock: 1, gear: 2 } },
  },
  strap("xNyo", "dial", { cooldown: -96 }),
);
