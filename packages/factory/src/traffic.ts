/** A readout of actual deliveries, separate from the machine's work and the queues.
 * Only a displayed yard needs a meter. There is no per-tick sampling: a transfer
 * counts once, when the other end accepts it. The save never needs these counts. */
import { HATCH_CAPACITY, MINUTE } from "./content/machines.ts";
import { isItem, type Item, ITEM_COUNT } from "./tables.ts";
import type { Factory } from "./yard.ts";

const SECOND = MINUTE / 60;
const WINDOW = 60;
// Keep a partial second out of the last sixty complete ones.
const SLOTS = WINDOW + 1;

interface Deliveries {
  second: number;
  used: number;
  readonly goods: Uint16Array;
  readonly direct: Uint16Array;
}

export interface WallMeter {
  readonly from: number;
  readonly slots: readonly Deliveries[];
}

export function followTraffic(f: Factory, was?: Factory): void {
  if (f.meter) return;
  const same =
    was && was.floor.site === f.floor.site && was.yard.tick === f.yard.tick && was.ports.length === f.ports.length;
  // A wall passes at most one full queue per opening per tick. Reserve that
  // space up front and tally direct deliveries separately by item.
  const capacity = f.ports.length * HATCH_CAPACITY * SECOND;
  f.meter = (same && was.meter) || {
    from: f.yard.tick,
    slots: Array.from({ length: SLOTS }, () => ({
      second: -1,
      used: 0,
      goods: new Uint16Array(capacity),
      direct: new Uint16Array(ITEM_COUNT),
    })),
  };
}

export function crossed(meter: WallMeter, tick: number, port: number | null, inward: boolean, item: number): void {
  const second = Math.floor((tick - meter.from - 1) / SECOND);
  const slot = meter.slots[second % SLOTS];
  if (!slot || !isItem(item)) return;
  if (slot.second !== second) {
    slot.second = second;
    slot.used = 0;
    slot.direct.fill(0);
  }
  if (port === null) {
    slot.direct[item] = (slot.direct[item] ?? 0) + 1;
    return;
  }
  // Lane zero is reserved for direct deliveries in the readout.
  const lane = (port + 1) * 2 + Number(inward);
  slot.goods[slot.used++] = lane * ITEM_COUNT + item;
}

export interface DeliveryRate {
  readonly port: number | "depot";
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
  if (!meter || !seconds) return { seconds, lines };
  const counts = new Map<number, number>();
  for (let s = end - seconds; s < end; s++) {
    const slot = meter.slots[s % SLOTS];
    if (slot?.second !== s) continue;
    for (let item = 0; item < ITEM_COUNT; item++) {
      const n = slot.direct[item];
      if (n) counts.set(item, (counts.get(item) ?? 0) + n);
    }
    for (let i = 0; i < slot.used; i++) {
      const key = slot.goods[i] ?? 0;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  for (const [key, count] of counts) {
    const lane = Math.floor(key / ITEM_COUNT);
    const item = key % ITEM_COUNT;
    if (isItem(item))
      lines.push({
        port: lane === 0 ? "depot" : (lane >> 1) - 1,
        item,
        inward: !!(lane & 1),
        count,
        perHour: (count * 3600) / seconds,
      });
  }
  return { seconds, lines };
}
