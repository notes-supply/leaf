/**
 * Endless research as the rules read it (tier 10, `content/tracks.ts`): what each track's level makes
 * of the number it raises, and what a yard may do with a track as it stands. What is open (`Open`) is
 * worked out from the goals done (`openOf`), and then each track's level raises its number
 * (`raisedBy`, which `reopen` asks): the levels are kept with the yard's launches (`launches.ts`) and
 * checked with them, so Leaf's copy and the page's work every number out alike.
 */
import { LAUNCH_KINDS, type LaunchKind, TRACK_IDS } from "./content/rockets.ts";
import { type TrackInfo, TRACKS } from "./content/tracks.ts";
import type { Open } from "./tables.ts";
import type { Yard } from "./yard.ts";

/** A track, by its place in `TRACK_IDS`. */
export type Track = number;
/** Whether a number is a track's place. */
export const isTrack = (n: number): n is Track => Number.isInteger(n) && n >= 0 && n < TRACKS.length;
/** A track's place by its name, or null: how one off the wire is read. */
export const trackNamed = (v: unknown): Track | null => {
  const n = TRACK_IDS.findIndex((id) => id === v);
  return isTrack(n) ? n : null;
};

/** The place of the kind of launch each track spends (`LAUNCH_KINDS`). */
const FED: readonly number[] = TRACKS.map((t) => LAUNCH_KINDS.indexOf(t.fed));
if (FED.some((k) => k < 0)) throw new Error("a track spends a kind of launch there is none of");

/** A track's level as it counts: what is kept, no higher than its top. */
const counted = (t: TrackInfo, kept: number): number => Math.min(kept, t.top ?? kept);

/** The number a track at a level makes of the yard's own (`own`, what its goals give it): its step added once a level, never compounded, whole. */
export function stepped(t: TrackInfo, own: number, level: number): number {
  const at = counted(t, level);
  return "each" in t.step ? own + t.step.each * at : own + Math.floor((own * t.step.percent * at) / 100);
}

/** What is open with each track's level raising its number; with every level 0, `open` itself. */
export function raisedBy(open: Open, levels: ArrayLike<number>): Open {
  let raised: Open = open;
  TRACKS.forEach((t, n) => {
    const level = levels[n] ?? 0;
    if (level > 0) raised = { ...raised, [t.raises]: stepped(t, open[t.raises], level) };
  });
  return raised;
}

/** The launches the next level of a track at `level` spends: the level it rises to. */
export const levelCost = (level: number): number => level + 1;
/** The launches it takes to raise a track from nothing to `level`, all told. */
export const levelsCost = (level: number): number => (level * (level + 1)) / 2;

/**
 * A track as a yard stands, for a screen and for the rules: its level, its top (null for none) and
 * whether it is there; the yard's number it raises now, and with the next level (null once full);
 * what the next level spends and of which kind of launch, and how many of that kind are unspent.
 */
export interface TrackReading {
  readonly track: Track;
  readonly info: TrackInfo;
  readonly level: number;
  readonly full: boolean;
  readonly now: number;
  readonly next: number | null;
  readonly cost: number;
  readonly fed: LaunchKind;
  readonly unspent: number;
}

/**
 * A track as the yard stands (`TrackReading`). `own` is what is open to the yard with no track raised
 * (`openOf` of its goals done), which the numbers are worked out from: a screen keeps it while the
 * yard's goals are the same.
 */
export function trackOf(y: Yard, n: Track, own: Open): TrackReading {
  const info = TRACKS[n];
  if (!info) throw new Error(`there is no track ${n}`);
  const level = y.launches.levels[n] ?? 0;
  const full = info.top !== null && level >= info.top;
  const fed = FED[n] ?? 0;
  const base = own[info.raises];
  return {
    track: n,
    info,
    level,
    full,
    now: stepped(info, base, level),
    next: full ? null : stepped(info, base, level + 1),
    cost: levelCost(level),
    fed: info.fed,
    unspent: (y.launches.ever[fed] ?? 0) - (y.launches.spent[fed] ?? 0),
  };
}

/** How many launches of a track's kind a yard has not spent. */
export const unspentFor = (y: Yard, n: Track): number =>
  (y.launches.ever[FED[n] ?? 0] ?? 0) - (y.launches.spent[FED[n] ?? 0] ?? 0);

/**
 * Why a track may not be raised a level from `from`, the level the page showed it at, or nothing: it
 * is at another level now, it is at its top, or the launches of its kind not yet spent are fewer
 * than the next level costs. Whether the yard may spend launches at all is `locked`'s (`{ tracks }`).
 */
export function raiseRefusal(y: Yard, n: Track, from: number): string | null {
  const info = TRACKS[n];
  if (!info) return "There is no such track";
  const level = y.launches.levels[n] ?? 0;
  if (level !== from) return `It has changed since: ${info.name} is at level ${level} now`;
  if (info.top !== null && level >= info.top) return `${info.name} is full: level ${info.top} is its top`;
  const [cost, unspent] = [levelCost(level), unspentFor(y, n)];
  return unspent < cost ? `Not enough launches: level ${level + 1} takes ${cost}, and ${unspent} are unspent` : null;
}

/** Raises a track a level: spends its cost of launches of its kind, and what is open is worked out again. Ask `raiseRefusal` first. */
export function raise(y: Yard, n: Track, reopen: (y: Yard) => void): void {
  const fed = FED[n] ?? 0;
  const level = y.launches.levels[n] ?? 0;
  y.launches.spent[fed] = (y.launches.spent[fed] ?? 0) + levelCost(level);
  y.launches.levels[n] = level + 1;
  reopen(y);
}

/** Each track's place, in their order. */
export const ALL_TRACKS: readonly Track[] = TRACKS.map((_, n) => n);
