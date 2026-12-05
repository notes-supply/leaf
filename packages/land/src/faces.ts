/**
 * Rock faces, as the land has them (`Land`): where the land itself could have one (`couldFace`: its
 * smooth height steep enough and falling the right way, in a band just below a level's edge), clear
 * of rivers (a river's own banks never make one), and in a straight run of such places, so that a
 * rock face is never a single stump. A rock face is told by the land's smooth height before any
 * river carves it and by nothing else of a tile: so whoever asks only where they are, over land no
 * water stands on, reads that height alone (`none`).
 */
import { couldFace, LOW } from "./cover.ts";
import type { Fields } from "./fields.ts";
import { noRiver, type Waters } from "./waters.ts";

/** How far from a river's channel, in tiles, no rock face stands: its banks and what it raises beside it are its own. */
const FACE_CLEAR = 12;
/** How steep the smooth height is, a tile, where a rock face may be (`couldFace`'s least). */
export const FACE_SLOPE = 0.0004;
const FACE_RUN = 6;
/** The ways a run of rock face is counted along: across, the two diagonals, and down. */
const RUN_WAYS = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
] as const;
/** A chunk's. */
const SIDE_MOST = 32;

export class Faces {
  readonly #seed: number;
  readonly #fields: Fields;
  readonly #waters: Waters;
  /** As `#clear` reads it. */
  readonly #river = noRiver();
  /** A box's smooth heights, with the tile round it, and two of its slow fields, as `none` reads them. */
  readonly #raw = new Float64Array((SIDE_MOST + 2) * (SIDE_MOST + 2));
  readonly #faceMin = new Float64Array(SIDE_MOST * SIDE_MOST);
  readonly #lean = new Float64Array(SIDE_MOST * SIDE_MOST);

  constructor(seed: number, fields: Fields, waters: Waters) {
    this.#seed = seed;
    this.#fields = fields;
    this.#waters = waters;
  }

  /**
   * Whether a tile is a rock face: where the land itself could have one (`couldFace`, by its smooth
   * height `sm` and its slope `gx`, `gy` before any river carves it, and by how steep a face must be
   * there and which way it leans, `LOW`'s `faceMin` and `lean`), clear of rivers by `FACE_CLEAR`
   * tiles (a river's own banks never make one), and in a straight run of `FACE_RUN` such places or
   * more, across, down or diagonally. Every tile of such a run is a rock face by the same run, so a
   * rock face is never fewer than `FACE_RUN` tiles.
   */
  at(x: number, y: number, sm: number, gx: number, gy: number, faceMin: number, lean: number): boolean {
    if (!couldFace(x, y, sm, gx, gy, faceMin, lean, this.#seed)) return false;
    const rivers = this.#waters.candidates(x - FACE_RUN, y - FACE_RUN, FACE_RUN * 2 + 1, FACE_RUN * 2 + 1);
    if (!this.#clear(x, y, rivers)) return false;
    return RUN_WAYS.some(([wx, wy]) => {
      let run = 1;
      for (const side of [1, -1])
        for (let k = 1; run < FACE_RUN && this.#could(x + side * k * wx, y + side * k * wy, rivers); k++) run++;
      return run >= FACE_RUN;
    });
  }

  /** Whether a place could be a rock face (`couldFace`) and is clear of rivers, its fields read afresh. */
  #could(x: number, y: number, rivers: readonly number[]): boolean {
    const f = this.#fields;
    const gx = (f.smooth(x + 1, y) - f.smooth(x - 1, y)) / 2;
    const gy = (f.smooth(x, y + 1) - f.smooth(x, y - 1)) / 2;
    const sm = f.smooth(x, y);
    const [faceMin, lean] = [f.low(x, y, LOW.faceMin), f.low(x, y, LOW.lean)];
    return couldFace(x, y, sm, gx, gy, faceMin, lean, this.#seed) && this.#clear(x, y, rivers);
  }

  /** Whether no river's channel comes within `FACE_CLEAR` tiles of a place, the rivers that may being `rivers`. */
  #clear(x: number, y: number, rivers: readonly number[]): boolean {
    return !(this.#waters.nearest(x, y, rivers, this.#river) && this.#river.u < FACE_CLEAR);
  }

  /**
   * Whether each tile of a box (`x0`, `y0`, `side` tiles a side, a chunk's at most) is no rock face,
   * row by row into `out` (1 where it is none): each asked as `at` asks it, of the same numbers, but
   * with the box's smooth heights (and the tile's round it, which a slope is read from) and its two
   * slow fields read once for the whole box (`Fields.over`), and nothing else of a tile worked out.
   */
  none(x0: number, y0: number, side: number, out: Uint8Array): void {
    const [f, raw, faceMin, lean] = [this.#fields, this.#raw, this.#faceMin, this.#lean];
    const span = side + 2;
    f.over(x0 - 1, y0 - 1, span, span, 0, raw);
    f.over(x0, y0, side, side, LOW.faceMin + 1, faceMin);
    f.over(x0, y0, side, side, LOW.lean + 1, lean);
    for (let ty = 0; ty < side; ty++)
      for (let tx = 0; tx < side; tx++) {
        const [i, at] = [ty * side + tx, (ty + 1) * span + tx + 1];
        const gx = ((raw[at + 1] ?? 0) - (raw[at - 1] ?? 0)) / 2;
        const gy = ((raw[at + span] ?? 0) - (raw[at - span] ?? 0)) / 2;
        const face = this.at(x0 + tx, y0 + ty, raw[at] ?? 0, gx, gy, faceMin[i] ?? 0, lean[i] ?? 0);
        out[i] = face ? 0 : 1;
      }
  }
}
