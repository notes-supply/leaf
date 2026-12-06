/**
 * Endless research on the research screen (tier 10): a card for each of the five tracks, once the yard
 * is at tier 10. Each says its level, what the number it raises is now, what the next level makes it,
 * how many launches of which kind that level spends and how many of those are unspent, with a button
 * that raises it; a track at its top says it is full. Before the scholars' log unlocks it, one card
 * says what it is and what unlocks it.
 *
 * What it prints (`tracksPrint`) is the rules' reading of each track (`trackOf`), from what is open to
 * the yard with no track raised, kept while the yard's goals are the same.
 */
import {
  ALL_TRACKS,
  goal,
  GOALS,
  groundRate,
  type LaunchKind,
  type Open,
  openOf,
  type Raised,
  raiseRefusal,
  TIERS,
  trackOf,
  type TrackReading,
  type Yard,
} from "@sequoia-leaf/factory";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { num, perMinute } from "@sequoia-leaf/kit/say.ts";

import { yardSfx } from "../sound.ts";
import { S } from "../state.ts";
import { doNow } from "../yard.ts";
import { namedHead } from "./goal.ts";
import { button } from "./parts.ts";

/** The project that unlocks endless research, as its card names it. */
const LOG = goal("launchlog");
/** The tier endless research belongs to: the last. */
const LAST = TIERS.length - 1;

/** What is open to the yard with no track raised, kept while its goals are the same (one more done changes their count). */
const own: { yard: Yard | null; done: number; open: Open | null } = { yard: null, done: -1, open: null };
function ownOpen(y: Yard): Open {
  if (own.yard !== y || own.done !== y.done.length || own.open === null)
    Object.assign(own, { yard: y, done: y.done.length, open: openOf(y.done) });
  return own.open ?? openOf(y.done);
}

/** What the screen prints of endless research: whether it is shown, whether it is unlocked, and each track as the yard stands, with whether it may be raised now. */
export interface TracksPrint {
  readonly shown: boolean;
  readonly open: boolean;
  readonly tracks: readonly (TrackReading & { readonly may: boolean })[];
}

export function tracksPrint(): TracksPrint {
  const w = S.world;
  if (w.open.tier < LAST) return { shown: false, open: false, tracks: [] };
  const base = ownOpen(w);
  return {
    shown: true,
    open: w.open.tracks,
    tracks: w.open.tracks
      ? ALL_TRACKS.map((n) => {
          const t = trackOf(w, n, base);
          return Object.assign(t, { may: raiseRefusal(w, n, t.level) === null });
        })
      : [],
  };
}

/** A number a track raises, as a sentence. */
function says(raises: Raised, n: number): string {
  switch (raises) {
    case "stops":
      return `The yard may have ${num(n)} cart stops.`;
    case "depot":
      return `The depot makes ${num(n)} power.`;
    case "away":
      return `The yard runs ${+(n / 36_000).toFixed(1)} hours after you leave.`;
    case "crate":
      return `A crate holds ${num(n)} items.`;
    case "ground":
      return `Each plot clears ${perMinute(groundRate({ ground: n }), "smog")} by itself.`;
  }
}

/** Launches of a kind, as many as `n`: "4 launches", "1 dish rocket launch". */
function launches(fed: LaunchKind, n: number): string {
  const one = n === 1;
  const of: Record<LaunchKind, string> = {
    any: one ? "rocket launch" : "rocket launches",
    wire: one ? "telegraph rocket launch" : "telegraph rocket launches",
    road: one ? "road rocket launch" : "road rocket launches",
    dish: one ? "dish rocket launch" : "dish rocket launches",
    heavy: one ? "heavy rocket launch" : "heavy rocket launches",
  };
  return `${num(n)} ${of[fed]}`;
}

/** What a track's card says: where it stands, and what the next level makes it and spends, or that it is full. */
export function trackLines(t: TrackReading): readonly string[] {
  const { info, level } = t;
  const at = `Level ${num(level)}${info.top === null ? "" : ` of ${num(info.top)}`}. ${says(info.raises, t.now)}`;
  if (t.next === null) return [at, `${info.name} is full. It goes no higher.`];
  return [
    at,
    `Level ${num(level + 1)}: ${says(info.raises, t.next)}`,
    `It spends ${launches(t.fed, t.cost)}. ${num(Math.max(0, t.unspent))} unspent.`,
  ];
}

/** Raises a track a level, from the level its card showed. */
function raise(t: TrackReading): void {
  const did = doNow({ do: "raiseTrack", track: t.track, from: t.level });
  if ("refused" in did) yardSfx.no();
  else yardSfx.plan();
}

/** One track's card: its name and its button, then its lines. */
function trackCard(t: TracksPrint["tracks"][number]): HTMLElement {
  const press = button(t.may ? "sm" : "sm off", [t.next === null ? "Full" : "Raise"], (b) => {
    if (t.may) raise(t);
    else b.blur();
  });
  return el(
    "div",
    "k-card goal",
    { "data-track": t.info.id },
    // Its head as a goal's: the picture of the number it raises, as that number's card has it, and its name.
    namedHead(t.info.name, `perk:${t.info.raises}.${t.now}`, press),
    ...trackLines(t).map((line) => el("div", "k-read k-dim", { text: line })),
  );
}

/** The screen's part for endless research: its label, then a card for each track, or the one that says what unlocks it. */
export function tracksSection(p: TracksPrint): HTMLElement[] {
  if (!p.shown) return [];
  const label = el("div", "k-label", { text: "Endless research" });
  if (!p.open)
    return [
      label,
      el(
        "div",
        "k-card goal locked",
        { "data-track": "" },
        el("div", "k-read", {
          text: "Spend rocket launches to raise five tracks, a little each level, for good.",
        }),
        el("div", "k-read k-dim", {
          text: `Unlock it with ${GOALS[LOG]?.title ?? ""}, a tier ${LAST} project.`,
        }),
      ),
    ];
  return [label, ...p.tracks.map(trackCard)];
}
