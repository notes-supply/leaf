/** A readout of actual deliveries, separate from the machine's work and the queues.
 * Only a displayed yard needs a meter. There is no per-tick sampling: a transfer
 * counts once, when the other end accepts it. The save never needs these counts. */
import { MINUTE } from "./content/machines.ts";
import { isItem, type Item, ITEM_COUNT } from "./tables.ts";
import type { Factory } from "./yard.ts";

const SECOND = MINUTE / 60;
const WINDOW = 60;
// Keep a partial second out of the last sixty complete ones.
const SLOTS = WINDOW + 1;

interface Counter {
  readonly port: number;
  readonly item: Item;
  readonly inward: boolean;
  readonly counts: Uint16Array;
  last: number;
}

export interface WallMeter {
  readonly from: number;
  readonly lines: Map<number, Counter>;
}

export function followTraffic(f: Factory, was?: Factory): void {
  if (f.meter) return;
  const same =
    was && was.floor.site === f.floor.site && was.yard.tick === f.yard.tick && was.ports.length === f.ports.length;
  f.meter = (same && was.meter) || { from: f.yard.tick, lines: new Map() };
}

export function crossed(meter: WallMeter, tick: number, port: number, inward: boolean, item: number): void {
  if (!isItem(item)) return;
  const k = (port * 2 + Number(inward)) * ITEM_COUNT + item;
  const second = Math.floor((tick - meter.from - 1) / SECOND);
  let line = meter.lines.get(k);
  if (!line) {
    line = { port, item, inward, last: second, counts: new Uint16Array(SLOTS) };
    meter.lines.set(k, line);
  }
  if (line.last !== second) {
    if (second - line.last >= SLOTS) line.counts.fill(0);
    else for (let s = line.last + 1; s <= second; s++) line.counts[s % SLOTS] = 0;
    line.last = second;
  }
  const i = second % SLOTS;
  line.counts[i] = (line.counts[i] ?? 0) + 1;
}

export interface DeliveryRate {
  readonly port: number;
  readonly item: Item;
  readonly inward: boolean;
  readonly count: number;
  readonly perHour: number;
}

export function trafficOf(f: Factory): { seconds: number; lines: DeliveryRate[] } {
  const meter = f.meter;
  const end = meter ? Math.floor((f.yard.tick - meter.from) / SECOND) : 0;
  const seconds = Math.min(end, WINDOW);
  const lines: DeliveryRate[] = [];
  if (meter && seconds > 0)
    for (const { port, item, inward, counts, last } of meter.lines.values()) {
      let count = 0;
      for (let s = end - seconds; s < end && s <= last; s++) count += counts[s % SLOTS] ?? 0;
      if (count) lines.push({ port, item, inward, count, perHour: (count * 3600) / seconds });
    }
  return { seconds, lines };
}
