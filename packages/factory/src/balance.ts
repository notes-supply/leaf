/** The book for one production line. All planning starts from the same
 * machine recipes as Clock. Only the wall meter describes actual deliveries. */
import { clockAt, drawOf } from "./clocks.ts";
import { FACTORY_TILES } from "./content/machines.ts";
import { floorArea, shellPrice } from "./floors.ts";
import { joinedTiles } from "./joined.ts";
import { yardsOf } from "./outposts.ts";
import { piecesAt, priceOf } from "./pieces.ts";
import { litAt } from "./power.ts";
import { pieceOf } from "./sizes.ts";
import { countedFor, flowAtFull } from "./status.ts";
import { ALL_ITEMS, FIXED, isMaker, type Item, NONE, POWER } from "./tables.ts";
import { trafficOf } from "./traffic.ts";
import { floorPace, power, wireOf } from "./wire.ts";
import { type Counts, counts, type Factory, holderOf, type Yard } from "./yard.ts";

const share = (y: Yard, i: number): number => {
  const clock = clockAt(y.holders, holderOf(y, i));
  return clock ? clock.n / clock.d : 1;
};

/** Per minute at the installed grades and clocks, with enough power, goods and room.
 * Cancel intermediate parts once across the whole line, never once per recipe. */
export function lineBalance(y: Yard, tiles: Iterable<number> = y.kind.keys()) {
  const made = counts(),
    needed = counts();
  const out = counts(),
    into = counts();
  let draw = 0,
    unset = 0,
    dark = 0;
  const seen = new Set<number>();
  for (const tile of y.joined.size ? joinedTiles(y, [...tiles]) : tiles) {
    const i = pieceOf(y, tile);
    const kind = y.kind[i] ?? NONE;
    if (kind === NONE || FIXED[kind] || seen.has(i)) continue;
    seen.add(i);
    const d = drawOf(y, i);
    draw += d;
    if (d && !litAt(y, i)) dark++;
    if (isMaker(kind) && !countedFor(y, i)) unset++;
    const pace = share(y, i);
    if (pace === 1) flowAtFull(y, i, made, needed);
    else {
      out.fill(0);
      into.fill(0);
      flowAtFull(y, i, out, into);
      for (const n of ALL_ITEMS) {
        made[n] = (made[n] ?? 0) + pace * (out[n] ?? 0);
        needed[n] = (needed[n] ?? 0) + pace * (into[n] ?? 0);
      }
    }
  }
  const internal = counts();
  for (const n of ALL_ITEMS) {
    const output = made[n] ?? 0,
      input = needed[n] ?? 0;
    internal[n] = Math.min(input, output);
    // By-products can be shares of a batch. Suppress floating point residue.
    made[n] = output - input > 1e-8 ? output - input : 0;
    needed[n] = input - output > 1e-8 ? input - output : 0;
  }
  return { made, needed, internal, draw: draw / POWER, unset, dark };
}

// Smallest whole line that reaches a target. A matching fractional batch
// rate should not ask for a spare copy just because the division rounded up.
export function copiesFor(target: number, perHour: number): number | null {
  if (!(target > 0) || !(perHour > 0)) return null;
  const ratio = target / perHour;
  const copies = Math.max(1, Math.ceil(ratio - Number.EPSILON * ratio));
  return Number.isSafeInteger(copies) ? copies : null;
}

export interface HourlyRate {
  readonly item: Item;
  readonly plan: number;
  readonly actual: number;
}

/** The same share of the yard meter is shown on the HUD, card and calculator. */
export function factoryPower(f: Factory) {
  const connected = litAt(f.yard, f.tile);
  const actual = floorPace(f);
  const floor = wireOf(f.floor);
  return { connected, draw: (floor.demand * actual) / POWER, gives: (f.floor.supply * actual) / POWER };
}

export function factoryRates(f: Factory) {
  const meter = factoryPower(f);
  const pace = share(f.yard, f.tile);
  const balance = lineBalance(f.floor);
  const { seconds, lines } = trafficOf(f);
  const input = counts(),
    output = counts();
  for (const line of lines) {
    const tally = line.inward ? input : output;
    tally[line.item] = (tally[line.item] ?? 0) + line.count;
  }
  function rates(perMinute: Counts, through: Counts): HourlyRate[] {
    const rows: HourlyRate[] = [];
    for (const item of ALL_ITEMS) {
      const plan = (perMinute[item] ?? 0) * pace * 60;
      const actual = seconds ? ((through[item] ?? 0) * 3600) / seconds : 0;
      if (plan || actual) rows.push({ item, plan, actual });
    }
    return rows;
  }
  return {
    input: rates(balance.needed, input),
    output: rates(balance.made, output),
    internal: rates(balance.internal, counts()),
    ...meter,
    seconds,
    lines,
    clock: pace,
    plannedDraw: balance.draw * pace,
    speed: meter.connected ? power(f.yard).speed : 0,
    dark: balance.dark,
    unset: balance.unset,
  };
}
export type FactoryRates = ReturnType<typeof factoryRates>;

/** Price every additional copy, including its machines, just as a group paste
 * spends the spares once. The existing Factory is copy one. */
export function copyBudget(f: Factory) {
  const y = f.yard,
    kind = y.kind[f.tile] ?? NONE;
  const inside = piecesAt(f.floor, Array.from(f.floor.kind.keys()));
  let room: number = FACTORY_TILES;
  for (const yard of yardsOf(y))
    for (const other of yard.factories.values()) room -= (other.floor.land.w - 2) * (other.floor.land.h - 2);
  const size = floorArea(kind, f.walls);
  const most = size ? Math.max(1, 1 + Math.floor(room / size)) : 1;
  const costs = [0];
  const spare = Uint8Array.from(y.spare);
  function extra(total: number): number | null {
    if (!Number.isInteger(total) || total < 1 || total > most) return null;
    while (costs.length < total) {
      const i = costs.length - 1;
      costs.push((costs[i] ?? 0) + shellPrice(y, kind, i) + priceOf(y, inside, true, spare));
    }
    return costs[total - 1] ?? null;
  }
  return { most, extra };
}
