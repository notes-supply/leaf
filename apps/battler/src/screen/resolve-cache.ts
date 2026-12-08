import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import {
  type Did,
  type Fight,
  type FightEvent,
  type FightSetup,
  type FightSummary,
  openFight,
  runFight,
  stepFight,
  tally,
} from "@sequoia-leaf/raid";

import { nextTick } from "./gpu.ts";

export interface PlayedFight {
  readonly key: string;
  readonly setup: FightSetup;
  readonly fight: Fight;
  readonly events: readonly FightEvent[];
  readonly summary: FightSummary;
  tallied?: readonly Did[];
}

export function tallyOfPlayed(p: PlayedFight): readonly Did[] {
  p.tallied ??= tally(
    p.events,
    p.fight.units.map((u) => u.id),
  );
  return p.tallied;
}

const CACHE_MAX = 6;
const SLICE_MS = 4;

const cache = {
  byRef: new WeakMap<FightSetup, PlayedFight>(),
  byKey: new Map<string, PlayedFight>(),
  pending: new WeakMap<FightSetup, Promise<PlayedFight>>(),
};

export function cachedPlayed(setup: FightSetup): PlayedFight | null {
  const direct = cache.byRef.get(setup);
  if (direct) return direct;
  if (cache.byKey.size === 0) return null;
  const key = JSON.stringify(setup);
  const hit = cache.byKey.get(key);
  if (hit) {
    cache.byRef.set(setup, hit);
    return hit;
  }
  return null;
}

export const cachedSummary = (setup: FightSetup): FightSummary | null => cachedPlayed(setup)?.summary ?? null;

export const matchesSummary = (here: FightSummary, kept: FightSummary): boolean =>
  here.result === kept.result &&
  here.ticks === kept.ticks &&
  here.standing[0] === kept.standing[0] &&
  here.standing[1] === kept.standing[1];

export function rememberPlayed(setup: FightSetup, fight: Fight, events: readonly FightEvent[]): PlayedFight {
  const existing = cache.byRef.get(setup);
  if (existing) return existing;
  const key = JSON.stringify(setup);
  const entry: PlayedFight = { key, setup, fight, events: [...events], summary: runFight(fight) };
  cache.byRef.set(setup, entry);
  if (cache.byKey.has(key)) cache.byKey.delete(key);
  else if (cache.byKey.size >= CACHE_MAX) {
    const oldest = cache.byKey.keys().next().value;
    if (oldest !== undefined) cache.byKey.delete(oldest);
  }
  cache.byKey.set(key, entry);
  return entry;
}

export function precheckFight(setup: FightSetup, life: Scope): Promise<PlayedFight> {
  const hit = cachedPlayed(setup);
  if (hit) return Promise.resolve(hit);
  const running = cache.pending.get(setup);
  if (running) return running;
  const task = (async (): Promise<PlayedFight> => {
    try {
      const fight = openFight(setup);
      const events = [...fight.opening];
      while (!fight.over) {
        const t0 = performance.now();
        while (!fight.over && performance.now() - t0 < SLICE_MS) events.push(...stepFight(fight));
        if (!fight.over) {
          // oxlint-disable-next-line no-await-in-loop -- intentional frame-budget slicing
          await nextTick(life);
        }
      }
      return rememberPlayed(setup, fight, events);
    } finally {
      cache.pending.delete(setup);
    }
  })();
  cache.pending.set(setup, task);
  return task;
}
