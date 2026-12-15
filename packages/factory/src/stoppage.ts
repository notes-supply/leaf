/**
 * Which neighbours to follow from one stopped piece. Read only on request, never while a yard runs.
 * The status decides what is short or held. The same outlets that decide a refusal tell us where to
 * look, including a sorter's chosen way, a machine's second outlet and an Arm taking the load.
 */
import { ARM_DISTANCES } from "./kinds/hop.ts";
import { keepsFor } from "./kinds/maker.ts";
import { refusingSink, sendings } from "./kinds/say.ts";
import { gatheredAt, toward } from "./land.ts";
import { CHARGED } from "./launch.ts";
import { pieceOf, tilesAt } from "./sizes.ts";
import { type Status, status } from "./status.ts";
import { GATHERING, GROW_OF, isMaker, type Item, LEAPFROG, MIX_OF, NONE } from "./tables.ts";
import { ahead, otherMouth } from "./tiles.ts";
import { KIT, nextOf, takes, wants } from "./wire.ts";
import type { Yard } from "./yard.ts";

export interface Stoppage {
  readonly side: "in" | "out";
  readonly goods: readonly Item[];
  /** One named sink refuses this load outright. */
  readonly unsold?: true;
  /** Own tiles. Several lines may feed the same port. An empty tile is never a piece. */
  readonly pieces: readonly number[];
}

/** Can this piece send the missing good out of this particular tile? Stock can change without a rebuild. */
function supplies(y: Yard, from: number, to: number, n: Item): boolean {
  const i = pieceOf(y, from);
  const k = y.kind[i] ?? NONE;
  if (k === NONE || i === pieceOf(y, to)) return false;
  if (k === GATHERING && gatheredAt(y.land, i) !== n) return false;
  if (k === LEAPFROG && !wants(y, i, n)) return false;
  const crop = GROW_OF[k];
  if (crop && crop.gives !== n) return false;
  const mix = MIX_OF[k];
  if (mix && !mix.gives.includes(n)) return false;
  const sends = (also: boolean) => sendings(KIT, y, i, n, also).some((o) => o.from === from && o.to === to);
  if (!isMaker(k)) return sends(false);
  return keepsFor(KIT, y, i).some((r) => (r.out === n || r.also === n) && sends(r.also === n));
}

/** Look only along the receiving edges and back as far as an Arm can drop, even in a very large yard. */
export function feedingPieces(y: Yard, i: number, goods: readonly Item[]): number[] {
  const { w, h } = y.land;
  const tiles = y.part[i] === 0 ? [i] : tilesAt(y.kind[i] ?? NONE, i % w, Math.floor(i / w), y.dir[i] ?? 0, w, h);
  const found = new Set<number>();
  for (const to of tiles) {
    for (let d = 0; d < 4; d++) {
      const from = toward(y.land, to, d);
      if (from < 0 || !takes(y, to, from)) continue;
      if (y.kind[from] !== NONE && goods.some((n) => supplies(y, from, to, n))) found.add(pieceOf(y, from));
      let arm = from;
      for (let distance = 1; distance < ARM_DISTANCES.length; distance++) {
        arm = toward(y.land, arm, d);
        if (arm < 0) break;
        if (
          y.kind[arm] === LEAPFROG &&
          nextOf(y, arm) === to &&
          ahead(y, arm) === from &&
          goods.some((n) => wants(y, arm, n))
        )
          found.add(arm);
      }
    }
  }
  return [...found];
}

/** A card may have kept the last steady status over a brief change of load. Follow that load. */
export function stoppage(y: Yard, tile: number, st: Status | null = status(y, tile)): Stoppage | null {
  if (!st) return null;
  const i = pieceOf(y, tile);
  if (st.missing?.length) {
    // A Charger asks for one cell. A partly charged one also works.
    const accepts = y.kind[i] === CHARGED.by ? CHARGED.takes : st.missing;
    return { side: "in", goods: st.missing, pieces: feedingPieces(y, i, accepts) };
  }
  const n = st.stuck ?? st.waitingOut;
  if (n === undefined) return null;
  const targets =
    (y.span[i] ?? 0) > 0 ? [otherMouth(y, i)] : sendings(KIT, y, i, n, st.byproduct === true).map((o) => o.to);
  const pieces = new Set<number>();
  for (const to of targets) if (to >= 0 && y.kind[to] !== NONE) pieces.add(pieceOf(y, to));
  const unsold =
    pieces.size === 1 && st.stuck !== undefined && refusingSink(KIT, y, i, n, st.byproduct === true) !== null;
  return { side: "out", goods: [n], pieces: [...pieces], ...(unsold && { unsold: true }) };
}
