/**
 * Cache and frame-budgeted runner for whole-fight resolution on the page.
 *
 * Prechecking a fight before `go({ e: "sit" | "watch" })` and remembering a played fight's final
 * state and events avoids blocking the main thread for 30-70 ms in `playsAsKept`, `againOf`,
 * `skipFight`, or `fightsheet.played`. Pure unit tests bypass this cache and remain synchronous.
 */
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
import { type Playback, stepPlaybackBatch } from "./playback.ts";

/** A fight resolved to completion, kept for `playsAsKept`, `againOf`, and `fightsheet`. */
export interface PlayedFight {
  readonly key: string;
  readonly setup: FightSetup;
  readonly fight: Fight;
  readonly events: readonly FightEvent[];
  readonly summary: FightSummary;
  tallied?: readonly Did[];
}

/** Returns the cached `tally` rows for a completed fight, computing them once on first read. */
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

/** Looks up a previously resolved fight by object identity first, then by serialised setup. */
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

/** Cached `FightSummary` for a setup if already resolved on this page, else null. */
export const cachedSummary = (setup: FightSetup): FightSummary | null => cachedPlayed(setup)?.summary ?? null;

/** Checks whether two fight summaries match in the exact fields `playsAsKept` verifies. */
export const matchesSummary = (here: FightSummary, kept: FightSummary): boolean =>
  here.result === kept.result &&
  here.ticks === kept.ticks &&
  here.standing[0] === kept.standing[0] &&
  here.standing[1] === kept.standing[1];

/** Stores a completed fight and its events under both object identity and setup key. */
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

/** Resolves a fight in <= 4 ms slices so main-thread paints and input stay smooth even at 4x throttle. */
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

/**
 * Drains a live playback to completion in <= 4 ms slices, yielding between slices when remaining
 * work exceeds one budget. Short fights finish synchronously in the first call.
 */
export function drainPlaybackSliced(
  pb: Playback,
  life: Scope,
  stillActive: () => boolean,
  onBatch: (events: readonly FightEvent[]) => void,
  onDone: () => void,
): void {
  const step = (): void => {
    if (!stillActive()) return;
    const { events, done } = stepPlaybackBatch(pb, SLICE_MS);
    if (events.length > 0) onBatch(events);
    if (done) {
      onDone();
      return;
    }
    life.after(0, step);
  };
  step();
}
