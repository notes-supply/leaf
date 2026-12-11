/**
 * Random carried water for the re-lay's pond layer (12-11, the lead): boxes up to 160x120, an outline of their own,
 * ground of their own (its heights, the site's own water, things in the ground and redwoods taken, the land kept round
 * what a yard built), one to five plots, and none to thirty pools' worth of water carried on to them. Each case is laid
 * as a re-lay lays it (`poolsOn` a plot at a time, then `shoresOn`), and must hold the bound: no straight shore of laid
 * water over `SIDE`, and no tile of water fewer than asked where the plot had the room.
 */
import { poolsOn, shoresOn, SIDE, straightSide } from "@sequoia-leaf/country";
import { SEED, type SiteGround } from "@sequoia-leaf/country/ground";
import * as F from "@sequoia-leaf/factory";

/** A number from 0 to 1, the next of a run seeded by `seed`. */
function runOf(seed: number): () => number {
  const state = { s: seed >>> 0 || 1 };
  return () => {
    state.s = (state.s + 0x6d2b79f5) >>> 0;
    let t = state.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

export interface Fuzzed {
  readonly cases: number;
  /** The longest straight shore of laid water in any case, and how many cases went over `SIDE`. */
  readonly side: number;
  readonly over: number;
  /** Cases in which the shore pass left less water than the pond layer laid: none, as it only moves and adds. */
  readonly lost: number;
  /**
   * Cases in which the pond layer laid less than asked, each plot given room for twice its water, and by how much at
   * most: in a re-lay what it cannot lay is laid on the yard's other plots, its land grown as it must (`carryRest`).
   */
  readonly short: number;
  readonly shortBy: number;
  /** The water laid in all, and the most in one case. */
  readonly laid: number;
  readonly most: number;
}

/** Marks a rough disc of `r` round (x, z) in `mask` where `ok`. */
function disc(
  mask: Uint8Array,
  w: number,
  h: number,
  x: number,
  z: number,
  r: number,
  ok: (i: number) => boolean,
): void {
  for (let b = Math.max(0, Math.floor(z - r)); b <= Math.min(h - 1, Math.ceil(z + r)); b++)
    for (let a = Math.max(0, Math.floor(x - r)); a <= Math.min(w - 1, Math.ceil(x + r)); a++)
      if ((a - x) ** 2 + (b - z) ** 2 <= r * r && ok(b * w + a)) mask[b * w + a] = 1;
}

export function fuzzWater(cases: number, seed = 0x5eed): Fuzzed {
  const out = { cases, side: 0, over: 0, lost: 0, short: 0, shortBy: 0, laid: 0, most: 0 };
  for (let c = 0; c < cases; c++) {
    const rnd = runOf(seed + c * 7919);
    const w = 16 + Math.floor(rnd() * 145);
    const h = 16 + Math.floor(rnd() * 105);
    const n = w * h;
    // Its outline: the box less a rough border.
    const inside = new Uint8Array(n);
    disc(inside, w, h, w / 2, h / 2, Math.max(w, h) * (0.45 + rnd() * 0.3), () => true);
    const high = Uint8Array.from({ length: n }, (_, i) => {
      const [x, z] = [i % w, Math.floor(i / w)];
      return Math.floor(127 + 120 * Math.sin(x / 6 + c) * Math.cos(z / 7 + c));
    });
    const g: SiteGround = {
      w,
      h,
      ground: new Uint8Array(n).fill(SEED.grass),
      inside,
      high,
      wet: new Uint8Array(n),
      gate: [Math.floor(w / 2), h - 1],
      salt: c * 31 + 7,
    };
    const on = {
      w,
      deposit: new Uint8Array(n).fill(F.NONE),
      water: new Uint8Array(n),
      ford: new Uint8Array(n),
      trunk: new Uint8Array(n),
      plot: new Uint8Array(n).fill(F.NONE),
    };
    // The site's own water, the land kept round what a yard built, things in the ground and redwoods.
    for (let k = Math.floor(rnd() * 4); k > 0; k--)
      disc(on.water, w, h, rnd() * w, rnd() * h, 1 + rnd() * 6, () => true);
    const kept = new Uint8Array(n);
    if (rnd() < 0.8) disc(kept, w, h, rnd() * w, rnd() * h, 3 + rnd() * Math.min(w, h) * 0.3, (i) => on.water[i] === 0);
    for (let k = Math.floor(rnd() * 40); k > 0; k--) {
      const i = Math.floor(rnd() * n);
      if (on.water[i] === 0) on.deposit[i] = 1;
    }
    for (let k = Math.floor(rnd() * 30); k > 0; k--) {
      const i = Math.floor(rnd() * n);
      if (on.water[i] === 0) on.trunk[i] = 1;
    }
    // One to five plots, each tile of the outline to the nearest of their seeds.
    const plots = 1 + Math.floor(rnd() * 5);
    const seeds = Array.from({ length: plots }, () => [rnd() * w, rnd() * h] as const);
    for (let i = 0; i < n; i++) {
      if (inside[i] !== 1 || on.water[i] === 1) continue;
      const [x, z] = [i % w, Math.floor(i / w)];
      const near = seeds
        .map(([sx, sz], q) => ({ q, d: (sx - x) ** 2 + (sz - z) ** 2 }))
        .toSorted((a, b) => a.d - b.d)[0];
      on.plot[i] = near?.q ?? 0;
    }
    const carried = new Uint8Array(n);
    const free = (q: number) => (i: number) =>
      g.inside[i] === 1 &&
      on.plot[i] === q &&
      kept[i] !== 1 &&
      on.water[i] === 0 &&
      on.deposit[i] === F.NONE &&
      on.trunk[i] === 0;
    // None to thirty pools' worth of water, shared among the plots.
    const all = Math.floor(rnd() * rnd() * 30 * 28);
    let asked = 0;
    for (let q = 0; q < plots; q++) {
      const want = Math.floor((all / plots) * (0.5 + rnd()));
      const has = on.plot.reduce((a, _p, i) => a + (free(q)(i) ? 1 : 0), 0);
      // A plot laid where it has room for twice its water, as a re-lay grows it to (`carryOn`).
      const give = Math.min(want, Math.floor(has / 2));
      asked += give;
      poolsOn(g, on, carried, free(q), give, c * 131 + q);
    }
    const before = carried.reduce((a, v) => a + v, 0);
    shoresOn(g, on, carried, (i, q) => free(q)(i));
    const laid = carried.reduce((a, v) => a + v, 0);
    const side = straightSide(carried, w, h);
    out.side = Math.max(out.side, side);
    if (side > SIDE) out.over++;
    if (laid < before) out.lost++;
    if (before < asked) {
      out.short++;
      out.shortBy = Math.max(out.shortBy, asked - before);
    }
    out.laid += laid;
    out.most = Math.max(out.most, laid);
  }
  return out;
}
