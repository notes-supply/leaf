/** The sky belongs to the member across all their yards. Only an explicit flight changes it.
 * The launch pad already counts every rocket but the test rocket as one general launch. Spending
 * one here leaves its delivery to a project, and the specialist launch of a loaded rocket, alone.
 */
import { LAST_SKY_PRICE, SKY_LOTS, type SkyChoice } from "./content/islands.ts";
import { LAUNCH_KINDS } from "./content/rockets.ts";
import type { Launches } from "./launches.ts";

export interface Sky {
  /** One letter per flight, in order. All but the last island are complete. */
  readonly flights: string;
  /** Island on show to visitors, counting from 1. Zero follows the latest. */
  readonly show: number;
}

export const EMPTY_SKY: Sky = { flights: "", show: 0 };
export const FLIGHTS = SKY_LOTS.length;
export const ANY_ROCKET = LAUNCH_KINDS.indexOf("any");
export const spareLaunches = (l: Launches): number => (l.ever[ANY_ROCKET] ?? 0) - (l.spent[ANY_ROCKET] ?? 0);
export const islandCount = (s: Sky): number => Math.ceil(s.flights.length / FLIGHTS);

/** The manifest for a flight, including both numbers the member agrees to pay. */
export function nextFlight(from: number) {
  const island = 1 + Math.floor(from / FLIGHTS);
  const lot = SKY_LOTS[from % FLIGHTS] ?? SKY_LOTS[0];
  return { island, lot, from, price: lot.coins * Math.min(island, LAST_SKY_PRICE), launches: lot.launches };
}

/** Each saved letter paid the price of its position, regardless of which cargo was chosen. */
export function skyRefund(flights: number): { coins: number; launches: number } {
  let coins = 0;
  let launches = 0;
  for (let n = 0; n < flights; n++) {
    const flight = nextFlight(n);
    coins += flight.price;
    launches += flight.launches;
  }
  return { coins, launches };
}

/** What has landed on an island so far. The scene only needs this island's three letters. */
export function onIsland(s: Sky, island: number): SkyChoice[] {
  const start = (island - 1) * FLIGHTS;
  return SKY_LOTS.flatMap((lot, n) => lot.choices.find((c) => c.mark === s.flights[start + n]) ?? []);
}

/** Top yards carries numbers only. Send just the pinned island's number and its three
 * permanent letter codes, so the telescope never opens another member's running yard. */
const MARKS = ["skyLookout", "skyGarden", "skyFarer"] as const;
export function pinnedSky(s: Sky): Record<string, number> {
  if (!s.show) return {};
  const out: Record<string, number> = { skyIsland: s.show };
  const start = (s.show - 1) * FLIGHTS;
  for (const [i, key] of MARKS.entries()) {
    const mark = s.flights[start + i];
    if (mark) out[key] = mark.charCodeAt(0);
  }
  return out;
}

/** An old board, an unpinned island or cargo this page cannot draw has no stop on the tour. */
export function islandOnShow(also: Readonly<Record<string, number>>) {
  const island = also.skyIsland;
  if (!island || !Number.isSafeInteger(island) || island < 1) return null;
  const parts: SkyChoice[] = [];
  for (const [i, key] of MARKS.entries()) {
    const mark = also[key];
    if (mark === undefined) continue;
    const part = SKY_LOTS[i]?.choices.find((c) => c.mark.charCodeAt(0) === mark);
    if (!part || parts.length !== i) return null;
    parts.push(part);
  }
  return parts.length ? { island, parts } : null;
}

/** Every paid choice must read. Neither a missing island nor a misplaced cargo may be silently dropped. */
export function readSky(v: unknown): Sky | null {
  if (typeof v !== "object" || v === null || !("flights" in v) || !("show" in v)) return null;
  const { flights, show } = v;
  if (typeof flights !== "string" || !flights || typeof show !== "number" || !Number.isInteger(show)) return null;
  if (show < 0 || show > Math.ceil(flights.length / FLIGHTS)) return null;
  for (let i = 0; i < flights.length; i++) {
    if (!SKY_LOTS[i % FLIGHTS]?.choices.some((c) => c.mark === flights[i])) return null;
  }
  return { flights, show };
}
