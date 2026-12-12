/**
 * How a plot for sale looks on a re-laid land (12-12, the lead): a field, not a strip or a ring hugging the yard's land.
 * Nowhere under three tiles wide, bar a few tiles in a hundred (`narrow`: tiles in no three-by-three square of it); no
 * band (`band`: its tiles over its width squared, its width twice the furthest any of its tiles lies from its edge);
 * no tail (`tail`: tiles more than a few steps from its body, where a ribbon runs off a field); meeting the yard's land
 * with its own body along a front (`front`: its tiles beside the yard's dry land, in one stretch); no outer edge straight
 * for long (`straight`: where it meets a plot not the yard's; its sides between fields, its front along the land and
 * the site's own outline are not counted). And no moat: no tile on no plot between the yard's land and the plots round it
 * (`moatOf`); nor any pocket of dry ground on no plot closed in by the yard's plots (`pocketsOf`). The land maker aims
 * at the look and lays the chance that comes nearest it (12-12, the lead: a ranking, not a gate); a moat or a pocket the
 * gate holds.
 */

/**
 * The bounds a plot for sale is held to (12-12): of the plots for sale laid at 51f64d67, 95 in a hundred had narrow and
 * tail tiles under a tenth of theirs, and none was a band past 3.22; the ring and the ribbons laid at 2f2635e5 fail them.
 */
export const LOOK = {
  /** Tiles in no three-by-three square of it, at most: this share of its tiles, or `few`, whichever is more. */
  narrow: 0.1,
  few: 4,
  /** Tiles of a tail, at most: this share of its tiles, or `few`, whichever is more. */
  tail: 0.1,
  /** Its tiles over its width squared, at most (the lead's, 12-12; 51f64d67's most was 3.22). */
  band: 5,
  /** Its longest stretch of tiles beside the yard's dry land, at least. */
  front: 4,
  /** Its longest straight outer edge, at most. */
  straight: 12,
  /** Tiles on no plot between the yard's land and the plots round it, at most, a land. */
  moat: 8,
} as const;

export interface FieldLook {
  readonly tiles: number;
  readonly narrow: number;
  readonly width: number;
  readonly front: number;
  readonly straight: number;
  /** Tiles more than `TAIL` steps from its body (its tiles furthest from its edge, three or more in where it has such). */
  readonly tail: number;
}

/** Steps from a plot's body within which its tiles are of it, not a tail. */
const TAIL = 3;

/**
 * A ribbon (12-12, the lead): a plot with a front under `front` tiles, or more than `narrow` of its tiles in parts under
 * three wide. Land a player pays for and cannot build on: never laid, where the rest of the look is a ranking.
 */
export const RIBBON = { front: 3, narrow: 0.25 } as const;

/** Whether a plot's look is a ribbon's (`RIBBON`). */
export const ribbon = (f: FieldLook): boolean => f.front < RIBBON.front || f.narrow > f.tiles * RIBBON.narrow;

/** What makes a plot's look fail its bounds, by name. */
export function fieldFails(f: FieldLook): string[] {
  const out: string[] = [];
  if (f.narrow > Math.max(LOOK.few, f.tiles * LOOK.narrow)) out.push("thin");
  if (f.tiles > LOOK.band * f.width * f.width) out.push("band");
  if (f.tail > Math.max(LOOK.few, f.tiles * LOOK.tail)) out.push("tail");
  if (f.front < LOOK.front) out.push("front");
  if (f.straight > LOOK.straight) out.push("straight");
  return out;
}

/**
 * How far past its bounds a plot's look is, by the name of each bound it fails: each as a share of its bound (tiles of a
 * narrow part or a tail past their allowance, over it; a band's ratio past its bound, over it; tiles of front short of
 * it, over it; an outer edge past its length, over it).
 */
export function fieldExcess(f: FieldLook): Map<string, number> {
  const out = new Map<string, number>();
  const few = (share: number) => Math.max(LOOK.few, f.tiles * share);
  if (f.narrow > few(LOOK.narrow)) out.set("thin", (f.narrow - few(LOOK.narrow)) / few(LOOK.narrow));
  const band = f.tiles / Math.max(1, f.width * f.width);
  if (band > LOOK.band) out.set("band", (band - LOOK.band) / LOOK.band);
  if (f.tail > few(LOOK.tail)) out.set("tail", (f.tail - few(LOOK.tail)) / few(LOOK.tail));
  if (f.front < LOOK.front) out.set("front", (LOOK.front - f.front) / LOOK.front);
  if (f.straight > LOOK.straight) out.set("straight", (f.straight - LOOK.straight) / LOOK.straight);
  return out;
}

/** The four tiles beside `i`, -1 off the land. */
const besides = (i: number, w: number, h: number): readonly number[] => {
  const [x, z] = [i % w, Math.floor(i / w)];
  return [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, z > 0 ? i - w : -1, z < h - 1 ? i + w : -1];
};

/** Of plot `q`'s `tiles` on a land (`plot`), those narrow (in no three-by-three square of it) and those of a tail. */
export function faultsOf(
  plot: ArrayLike<number>,
  w: number,
  h: number,
  q: number,
  tiles: readonly number[],
): { readonly narrow: readonly number[]; readonly tail: readonly number[]; readonly deepest: number } {
  const on = (x: number, z: number): boolean => x >= 0 && z >= 0 && x < w && z < h && plot[z * w + x] === q;
  const wide = new Set<number>();
  for (const i of tiles) {
    const [x, z] = [i % w, Math.floor(i / w)];
    let all = true;
    for (let b = z; b < z + 3 && all; b++) for (let a = x; a < x + 3 && all; a++) all = on(a, b);
    if (all) for (let b = z; b < z + 3; b++) for (let a = x; a < x + 3; a++) wide.add(b * w + a);
  }
  // How far each tile lies from its edge, in steps across and down (a tile on its edge is 1).
  const far = new Map<number, number>();
  const todo: number[] = [];
  for (const i of tiles)
    if (besides(i, w, h).some((j) => j < 0 || plot[j] !== q)) {
      far.set(i, 1);
      todo.push(i);
    }
  let deepest = todo.length > 0 ? 1 : 0;
  for (let k = 0; k < todo.length; k++) {
    const i = todo[k] ?? 0;
    for (const j of besides(i, w, h))
      if (j >= 0 && plot[j] === q && !far.has(j)) {
        const d = (far.get(i) ?? 0) + 1;
        far.set(j, d);
        deepest = Math.max(deepest, d);
        todo.push(j);
      }
  }
  // A tail: tiles more than `TAIL` steps from its body, across, down or corner to corner through its own tiles.
  const body = tiles.filter((i) => (far.get(i) ?? 0) >= Math.min(3, deepest));
  const steps = new Map(body.map((i) => [i, 0]));
  const round = [...body];
  for (let k = 0; k < round.length; k++) {
    const i = round[k] ?? 0;
    const [x, z] = [i % w, Math.floor(i / w)];
    for (let b = z - 1; b <= z + 1; b++)
      for (let a = x - 1; a <= x + 1; a++) {
        const j = b * w + a;
        if (a >= 0 && b >= 0 && a < w && b < h && plot[j] === q && !steps.has(j)) {
          steps.set(j, (steps.get(i) ?? 0) + 1);
          round.push(j);
        }
      }
  }
  return {
    narrow: tiles.filter((i) => !wide.has(i)),
    tail: tiles.filter((i) => (steps.get(i) ?? Infinity) > TAIL),
    deepest,
  };
}

/**
 * The look of plot `q` of a land (`plot`: each tile's plot), `dry` saying which tiles are the yard's own dry land (no
 * water, no redwood), `yards` which are on any of the yard's plots (owned or for sale), `none` the number of no plot.
 * Its tiles are given, as the land maker has them at hand.
 */
export function fieldLook(
  plot: ArrayLike<number>,
  w: number,
  h: number,
  q: number,
  tiles: readonly number[],
  dry: (i: number) => boolean,
  yards: (i: number) => boolean,
  none: number,
): FieldLook {
  const on = (x: number, z: number): boolean => x >= 0 && z >= 0 && x < w && z < h && plot[z * w + x] === q;
  const outer = (x: number, z: number): boolean =>
    x >= 0 && z >= 0 && x < w && z < h && plot[z * w + x] !== none && !yards(z * w + x);
  const faults = faultsOf(plot, w, h, q, tiles);
  // Front: its longest stretch of tiles beside the yard's dry land, joined across, down or corner to corner.
  const meets = new Set(tiles.filter((i) => !dry(i) && besides(i, w, h).some((j) => j >= 0 && dry(j))));
  let front = 0;
  const seen = new Set<number>();
  for (const i of meets) {
    if (seen.has(i)) continue;
    seen.add(i);
    const run = [i];
    for (let k = 0; k < run.length; k++) {
      const t = run[k] ?? 0;
      const [x, z] = [t % w, Math.floor(t / w)];
      for (let b = z - 1; b <= z + 1; b++)
        for (let a = x - 1; a <= x + 1; a++) {
          const j = b * w + a;
          if (a >= 0 && b >= 0 && a < w && b < h && meets.has(j) && !seen.has(j)) {
            seen.add(j);
            run.push(j);
          }
        }
    }
    front = Math.max(front, run.length);
  }
  return {
    tiles: tiles.length,
    narrow: faults.narrow.length,
    width: 2 * faults.deepest,
    front,
    straight: edgeOf(on, outer, w, h, tiles),
    tail: faults.tail.length,
  };
}

/**
 * The longest straight outer edge of the tiles `on` says: a run along a row or a column of them with, on the same side,
 * each tile `outer` (none of the yard's plots).
 */
function edgeOf(
  on: (x: number, z: number) => boolean,
  outer: (x: number, z: number) => boolean,
  w: number,
  h: number,
  tiles: readonly number[],
): number {
  // Within the box of its tiles.
  let [x0, z0, x1, z1] = [w, h, -1, -1];
  for (const i of tiles) {
    const [x, z] = [i % w, Math.floor(i / w)];
    [x0, z0, x1, z1] = [Math.min(x0, x), Math.min(z0, z), Math.max(x1, x), Math.max(z1, z)];
  }
  let best = 0;
  for (const [sx, sz] of [
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
  ] as const) {
    const across = sx === 0;
    for (let l = across ? z0 : x0; l <= (across ? z1 : x1); l++) {
      let run = 0;
      for (let t = across ? x0 : z0; t <= (across ? x1 : z1); t++) {
        const [x, z] = across ? [t, l] : [l, t];
        run = on(x, z) && outer(x + sx, z + sz) ? run + 1 : 0;
        best = Math.max(best, run);
      }
    }
  }
  return best;
}

/**
 * The tiles of dry ground on no plot (`none`, no `water`) in pockets closed in by the yard's plots (`yards`, owned or
 * for sale): ground inside land a player pays for that is on no plot.
 */
export function pocketsOf(
  plot: ArrayLike<number>,
  water: ArrayLike<number>,
  w: number,
  h: number,
  none: number,
  yards: (p: number) => boolean,
  inside?: ArrayLike<number>,
): number {
  // Ground past the site's outline (`inside` 0) is no pocket, and a hollow touching it is open.
  const past = (i: number): boolean => inside !== undefined && inside[i] !== 1;
  const empty = (i: number): boolean => plot[i] === none && water[i] !== 1 && !past(i);
  const seen = new Uint8Array(w * h);
  let n = 0;
  for (let i = 0; i < w * h; i++) {
    if (seen[i] === 1 || !empty(i)) continue;
    seen[i] = 1;
    const pocket = [i];
    let closed = true;
    for (let k = 0; k < pocket.length; k++)
      for (const j of besides(pocket[k] ?? 0, w, h)) {
        if (j < 0 || past(j)) closed = false;
        else if (empty(j)) {
          if (seen[j] === 0) {
            seen[j] = 1;
            pocket.push(j);
          }
        } else if (!yards(plot[j] ?? none)) closed = false;
      }
    if (closed) n += pocket.length;
  }
  return n;
}

/**
 * The moat round a yard's land: tiles on no plot (`none`) beside its land (`owned`) that lie between it and a plot of
 * another's (beside one too), or in a hollow of no plot closed in by plots, the land's edge apart.
 */
export function moatOf(
  plot: ArrayLike<number>,
  w: number,
  h: number,
  none: number,
  owned: (p: number) => boolean,
): number {
  const empty = (i: number): boolean => plot[i] === none;
  const hollow = new Uint8Array(w * h);
  const seen = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (seen[i] === 1 || !empty(i)) continue;
    seen[i] = 1;
    const pocket = [i];
    let open = false;
    for (let k = 0; k < pocket.length; k++) {
      const t = pocket[k] ?? 0;
      for (const j of besides(t, w, h)) {
        if (j < 0) open = true;
        else if (empty(j) && seen[j] === 0) {
          seen[j] = 1;
          pocket.push(j);
        }
      }
    }
    if (!open) for (const t of pocket) hollow[t] = 1;
  }
  let n = 0;
  for (let i = 0; i < w * h; i++) {
    if (!empty(i)) continue;
    const next = besides(i, w, h).filter((j) => j >= 0 && !empty(j));
    if (!next.some((j) => owned(plot[j] ?? none))) continue;
    if (hollow[i] === 1 || next.some((j) => !owned(plot[j] ?? none))) n++;
  }
  return n;
}
