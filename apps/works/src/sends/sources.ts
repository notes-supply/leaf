/** Answer "Where can this Unpacker's loads come from?" from the standing connections.
 * Loads have no record of where they have been. Follow only paths a load can take. */
import {
  ALL_ITEMS,
  ARM_DISTANCES,
  BELT,
  carries,
  CARTDOCK,
  CRATE,
  gatheredAt,
  GATHERING,
  holderOf,
  isItem,
  isLoad,
  type Item,
  KIT,
  LEAPFROG,
  nextOf,
  NONE,
  otherMouth,
  pickupOf,
  piecesTiles,
  routeAt,
  SORTER,
  takes,
  toward,
  TUNNEL,
  wants,
  wayOut,
  waysOf,
  type Yard,
} from "@sequoia-leaf/factory";

import { worldKnown } from "../world-known.ts";
import type { DockEnd } from "./ends.ts";
import { endOf, endsOf } from "./trip.ts";

export type LoadSource =
  { readonly dock: DockEnd; readonly from: DockEnd | null } | { readonly gatherer: number; readonly load: Item };

const all = ALL_ITEMS.filter(isLoad);
type Loads = readonly Item[];

/** A closed branch, or a sorter that diverts every remaining load, ends this path. */
function byOutlet(y: Yard, from: number, to: number, loads: Loads): Loads {
  const k = y.kind[from] ?? NONE;
  const ways = waysOf(k);
  if (!ways) return nextOf(y, from) === to ? loads : [];
  for (let way = 0; way < ways; way++)
    if (wayOut(y, from, way) === to)
      return k === SORTER ? loads.filter((n) => KIT.sendsOf(y, from, n) & (1 << way)) : loads;
  return [];
}

/** Walk backwards only. A line can have several sources, a loop, and branches that
 * can feed a different machine but never this one. A full belt is still connected. */
function upstream(y: Yard, unpacker: number): Map<number, Loads> {
  const seen = new Map<number, Loads>();
  const queue: { tile: number; loads: Loads }[] = piecesTiles(y, unpacker).map((tile) => ({ tile, loads: all }));
  function visit(tile: number, loads: Loads) {
    if (!loads.length || tile < 0) return;
    const k = y.kind[tile] ?? NONE;
    if (!carries(k) && k !== CRATE && k !== LEAPFROG && k !== CARTDOCK && k !== GATHERING) return;
    if (k === CRATE && !y.holders.open[holderOf(y, tile)]) return;
    const had = seen.get(tile);
    if (had === all || had === loads) return;
    const more = had ? loads.filter((n) => !had.includes(n)) : loads;
    if (!more.length) return;
    seen.set(tile, had ? [...had, ...more] : more);
    if (k !== CARTDOCK && k !== GATHERING) queue.push({ tile, loads: more });
  }

  for (const { tile, loads } of queue) {
    if (y.kind[tile] === LEAPFROG) {
      const from = pickupOf(y, tile);
      if (from < 0 || y.kind[from] === LEAPFROG) continue;
      const accepted = loads.filter((n) => wants(y, tile, n));
      // An Arm can lift from a passing belt. Other pieces must face the pickup.
      const out = toward(y.land, from, y.dir[tile] ?? 0);
      visit(from, y.kind[from] === BELT ? accepted : byOutlet(y, from, out, accepted));
      continue;
    }
    if (y.kind[tile] === TUNNEL && (y.span[tile] ?? 0) < 0) visit(otherMouth(y, tile), loads);
    for (let side = 0; side < 4; side++) {
      const beside = toward(y.land, tile, side);
      if (beside < 0 || !takes(y, tile, beside)) continue;
      if (y.kind[beside] !== LEAPFROG && KIT.receiver(y, beside, tile, NONE) === tile)
        visit(beside, byOutlet(y, beside, tile, loads));
      // An Arm can land over another line. Only its landing counts.
      let arm = beside;
      for (const distance of ARM_DISTANCES) {
        if (distance > 1) arm = toward(y.land, arm, side);
        if (arm < 0) break;
        if (y.kind[arm] === LEAPFROG && nextOf(y, arm) === tile) visit(arm, loads);
      }
    }
  }
  return seen;
}

const known = new WeakMap<
  Yard,
  { home: number; yard: number; world: typeof worldKnown.now; cards: Map<number, LoadSource[]> }
>();

export function sourcesFor(home: Yard, y: Yard, unpacker: number): LoadSource[] {
  let saved = known.get(y);
  if (!saved || saved.home !== home.rev || saved.yard !== y.rev || saved.world !== worldKnown.now) {
    saved = { home: home.rev, yard: y.rev, world: worldKnown.now, cards: new Map() };
    known.set(y, saved);
  }
  const had = saved.cards.get(unpacker);
  if (had) return had;
  const sources: LoadSource[] = [];
  for (const [tile, loads] of upstream(y, unpacker)) {
    if (y.kind[tile] === CARTDOCK) {
      const r = routeAt(y, tile, false);
      const ends = r && endsOf(home, r);
      if (ends) sources.push({ dock: ends.to, from: ends.from });
      else if (!r) sources.push({ dock: endOf(y, tile, null, false), from: null });
    }
    if (y.kind[tile] === GATHERING) {
      const load = gatheredAt(y.land, tile);
      if (isItem(load) && loads.includes(load)) sources.push({ gatherer: tile, load });
    }
  }
  saved.cards.set(unpacker, sources);
  return sources;
}
