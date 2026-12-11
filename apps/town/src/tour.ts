/**
 * The town's guide, as rules: who it is, where the tour stops and what is said there, who is offered
 * it, and the tour itself as a state machine. `guide.ts` walks the guide and draws the replies; this
 * file only turns what the page saw and what the player pressed into what happens next.
 */

import { DAILY_CHEST, whole } from "@sequoia-leaf/core";
import { RATES } from "@sequoia-leaf/pulls";
import type { PlaceId } from "@sequoia-leaf/town/map/rows.ts";

/** Which of the town's own shows newcomers round: the town's cat, off its stall for the walk. */
export const GUIDE = "sootpaw";

/** Where the guide goes back to, by name, when the walk is over. */
const POST = "the Market";

export interface Stop {
  readonly place: PlaceId;
  /** What the guide calls it on the way: "Next, the Market." */
  readonly name: string;
  /** How the "Where do I ...?" list asks for it. */
  readonly ask: string;
  /** What the guide says there: what you do, then one thing you get. */
  readonly lines: readonly [string, string];
}

/**
 * The tour, in the order it walks: what is going on, where Coins and Leaf go, down through the woods
 * to the Grove and the Hollow, the fire, the two games, then home. One loop round the town, west side
 * first, ending at the gate.
 */
export const STOPS: readonly Stop[] = [
  {
    place: "quests",
    name: "the board",
    ask: "find quests?",
    lines: [
      "Quests for the guild go up on this board. Do them in Wynncraft for Leaf.",
      "The News tab says what changed in town. I read it for the gossip.",
    ],
  },
  {
    place: "market",
    name: "the Market",
    ask: "shop with Coins?",
    lines: [
      "The Market sells things for your camp, for Coins, and curios for Leaf.",
      "Things for your camp wait in its Storage. One stall is mine. I nap on the stock.",
    ],
  },
  {
    place: "treasury",
    name: "the Treasury",
    ask: "spend Leaf?",
    lines: [
      "Cinfy runs the Treasury: tomes, aspects and LE, for Leaf.",
      `The chest out front gives ${DAILY_CHEST} Coins once a day. Mind the gold.`,
    ],
  },
  {
    place: "grove",
    name: "the Grove",
    ask: "pull figures?",
    lines: [
      `The Grove is where you pull figures: ${whole(RATES.leaf)} Leaf a pull.`,
      "You get 1 free pull a day. Your figures fight in The Little Raid.",
    ],
  },
  {
    place: "hollow",
    name: "the Hollow",
    ask: "keep critters?",
    lines: [
      "This log is the Hollow. You keep critters in it. Walk up to its door.",
      "Send them on walks, then catch what they meet. I only watch.",
    ],
  },
  {
    place: "fire",
    name: "the fire",
    ask: "meet people?",
    lines: [
      "Sit by the fire to wave, laugh or chat with whoever is in town.",
      "That's Mossback. It only says glorp. It means well.",
    ],
  },
  {
    place: "table",
    name: "the stump",
    ask: "play the raid?",
    lines: [
      "The stump is The Little Raid. Pick figures, then watch them fight.",
      "Clearing rooms pays Coins. Sit down to play.",
    ],
  },
  {
    place: "works",
    name: "the Works",
    ask: "earn Coins?",
    lines: [
      "Through this door is your yard in the Works. Build belts and machines.",
      "Machines fill orders, and orders pay Coins. Fika says it's safe. Mostly.",
    ],
  },
  {
    place: "camp",
    name: "the gate",
    ask: "get home?",
    lines: [
      "Your camp is through the gate. It's yours to decorate.",
      "Townsfolk call in while you're out. Some leave presents.",
    ],
  },
];

/** Everything else the guide says, in one place so the words can be read together. */
export const SAYS = {
  hello: "New face. I'm Sootpaw, the town's cat. Want the tour?",
  again: (next: Stop | null): string =>
    next ? `Back again. Next was ${next.name}. Carry on?` : "Back again. Want the tour now?",
  follow: "Follow me.",
  next: (stop: Stop): string => `Next, ${stop.name}.`,
  /** The first time the guide waits on a tour, how to walk; after that, one of `waits`. */
  howTo: (touch: boolean): string =>
    touch ? "Tap the ground to walk. I'll wait." : "Click the ground, or walk with WASD. I'll wait.",
  waits: ["This way.", "Over here.", "I'll wait. Cats are good at sitting."],
  ask: "Where to?",
  askTitle: "Where do I ...",
  done: `That's the town. I nap at ${POST}. Tap me if you get lost.`,
  enough: "Fair enough. Tap me when you want the rest.",
  later: `Suit yourself. I'll be at ${POST}.`,
  left: `I'll be at ${POST}.`,
} as const;

/** What a reply button says, by what it does. */
export const REPLIES = {
  start: "Show me round",
  resume: "Carry on",
  later: "Later",
  next: "Go on",
  enough: "That's enough",
  never: "Never mind",
} as const;

/** How long a line stays up, in seconds: long enough to read twice at a calm pace. */
export const readFor = (text: string): number => Math.min(7, Math.max(3, 1.5 + text.split(" ").length * 0.3));

// ---------- who is offered it ----------

/** What a player's page keeps of the tour: where it picks up, how often it was offered unasked, and whether it was walked to the end. */
export interface Kept {
  readonly next: number;
  readonly offers: number;
  readonly done: boolean;
}

export const FRESH: Kept = { next: 0, offers: 0, done: false };

/** How many visits in all the guide comes over unasked before it leaves the asking to the player. */
export const MOST_OFFERS = 3;

/** A kept record as stored, or nothing for anything else (a record from another version, a hand edit). */
export function readKept(text: string | null): Kept | null {
  if (text === null) return null;
  try {
    const v: unknown = JSON.parse(text);
    if (typeof v !== "object" || v === null || !("next" in v) || !("offers" in v) || !("done" in v)) return null;
    const { next, offers, done } = v;
    if (typeof next !== "number" || typeof offers !== "number" || typeof done !== "boolean") return null;
    return { next: Math.max(0, Math.min(STOPS.length, Math.floor(next))), offers, done };
  } catch {
    return null;
  }
}

/**
 * Whether the guide comes over unasked as the player arrives: on their first visit, and on later
 * ones while a tour they started is unfinished, a few visits at most. Never for somebody who saw
 * the old pop-up tour, finished this one or said that was enough.
 */
export function offerOnArrival(kept: Kept | null, first: boolean, sawOldTour: boolean): boolean {
  if (sawOldTour) return false;
  if (kept === null) return first;
  return !kept.done && kept.offers < MOST_OFFERS;
}

// ---------- the tour ----------

/** Why the guide is walking over to the player: to offer the tour, to ask where to, or because the tour was asked for. */
type Then = "offer" | "ask" | "tour";

/** What the guide says as it leaves the player. */
export type Bye = "done" | "enough" | "later" | "left";

/**
 * What the guide is doing on this page. `stop` is a number in `STOPS`; `one` marks a walk to a single
 * place the player asked for, not the whole tour. Timers are seconds left, run down by ticks.
 */
export type Phase =
  /** At its post on the town's clock, like the rest of the town's own. */
  | { readonly at: "idle" }
  /** Walking over to the player. */
  | { readonly at: "coming"; readonly after: Then; readonly lost: number }
  /** Beside the player, having offered the tour (or the rest of it). */
  | { readonly at: "offered"; readonly lost: number }
  /** Beside the player with the "Where do I ...?" list. */
  | { readonly at: "asking"; readonly lost: number }
  /** Walking ahead to a stop. */
  | { readonly at: "walking"; readonly stop: number; readonly one: boolean }
  /** Stopped and looking back, because the player fell behind or has not reached the stop yet. */
  | { readonly at: "waiting"; readonly stop: number; readonly one: boolean; readonly lost: number }
  /** At the stop with the player, saying its lines one after the other. */
  | {
      readonly at: "telling";
      readonly stop: number;
      readonly one: boolean;
      readonly line: 0 | 1;
      readonly left: number;
    }
  /** Saying goodbye, before going back to its post. */
  | { readonly at: "bye"; readonly bye: Bye; readonly left: number }
  /** Walking back to its post. */
  | { readonly at: "going" }
  /** The player went into a game, the Grove or a camp mid-tour; the guide waits where it is. */
  | { readonly at: "paused" };

export interface Guide {
  readonly phase: Phase;
  readonly kept: Kept;
}

/** What the page sees each frame while the guide is out. Distances are the town's pixels. */
export interface Sense {
  readonly dt: number;
  /** From the player to the guide. */
  readonly gap: number;
  /** The guide has come to the end of its walk. */
  readonly arrived: boolean;
  /** From the player to where they stand at the stop the guide is heading for. */
  readonly toStop: number;
  /** From the guide to that same spot. */
  readonly guideToStop: number;
  /** The guide is well inside what the player can see of the town. */
  readonly seen: boolean;
  /** A panel or dialog is open: the guide keeps its line up and does not move on. */
  readonly busy: boolean;
}

export type Event =
  | { readonly kind: "tick"; readonly sense: Sense }
  /** The page decided to offer the tour as the player arrived (`offerOnArrival`). */
  | { readonly kind: "arrive" }
  /** The player tapped the guide. */
  | { readonly kind: "tap" }
  /** The player asked for the tour from the menu. */
  | { readonly kind: "call" }
  /** "Show me round" or "Carry on". */
  | { readonly kind: "yes" }
  | { readonly kind: "later" }
  | { readonly kind: "next" }
  | { readonly kind: "enough" }
  /** A place from the "Where do I ...?" list. */
  | { readonly kind: "pick"; readonly stop: number }
  /** The stop being walked to is not in this town (its place was moved out of the map): on to the next. */
  | { readonly kind: "skip" }
  | { readonly kind: "never" }
  /** The player left town (a game, the Grove, a camp) or came back to it. */
  | { readonly kind: "away" }
  | { readonly kind: "back" };

/** How close the guide comes before it speaks. */
export const REACH = 24;
/** How far behind the player may fall before the guide stops and looks back, and how close counts as caught up. */
export const BEHIND = 64;
export const CAUGHT_UP = 36;
/** How close to the stop's spot the player must be for the guide to tell them about it. */
export const AT_STOP = 40;
/**
 * How far off, and for how long, before the guide decides the player has gone and goes back to its
 * post; beside them with a question, walking off is the answer.
 */
export const GONE = 170;
export const GONE_FOR = 6;
const WALKED_OFF = 96;

const idle: Phase = { at: "idle" };
const walk = (stop: number, one: boolean): Phase => ({ at: "walking", stop, one });
const bye = (b: Bye): Phase => ({ at: "bye", bye: b, left: readFor(SAYS[b]) });
const telling = (stop: number, one: boolean, line: 0 | 1): Phase => ({
  at: "telling",
  stop,
  one,
  line,
  left: readFor(STOPS[stop]?.lines[line] ?? ""),
});

/** Where an unfinished tour picks up: the next stop, or the start again once it was walked to the end. */
const resumeAt = (k: Kept): number => (k.done || k.next >= STOPS.length ? 0 : k.next);

/** The tour picks up at `next`, or is done when that is past the last stop. */
const upTo = (k: Kept, next: number): Kept => (next >= STOPS.length ? { ...k, next: 0, done: true } : { ...k, next });

const coming = (after: Then): Phase => ({ at: "coming", after, lost: 0 });

/** Whether the guide is out with the player on a tour or an errand for them. */
export const touring = (p: Phase): p is Extract<Phase, { stop: number }> =>
  p.at === "walking" || p.at === "waiting" || p.at === "telling";

/** Seconds the player has been farther off than `far`, or nothing once they are nearer again. */
const lostFor = (lost: number, s: Sense, far = GONE): number => (s.gap > far ? lost + s.dt : 0);

function tick(g: Guide, s: Sense): Guide {
  const { phase: p, kept } = g;
  switch (p.at) {
    case "coming": {
      if (s.gap > REACH && !(s.arrived && s.gap <= BEHIND)) {
        const lost = lostFor(p.lost, s);
        return { phase: lost > GONE_FOR ? { at: "going" } : { ...p, lost }, kept };
      }
      if (p.after === "offer") return { phase: { at: "offered", lost: 0 }, kept };
      if (p.after === "ask") return { phase: { at: "asking", lost: 0 }, kept };
      return { phase: walk(resumeAt(kept), false), kept };
    }
    case "offered":
    case "asking": {
      const lost = lostFor(p.lost, s, WALKED_OFF);
      if (lost > GONE_FOR) return { phase: { at: "going" }, kept };
      return { phase: { ...p, lost }, kept };
    }
    case "walking":
      if (s.arrived && s.toStop <= AT_STOP) return { phase: telling(p.stop, p.one, 0), kept };
      if (s.arrived || ((s.gap > BEHIND || !s.seen) && s.toStop > s.guideToStop))
        return { phase: { at: "waiting", stop: p.stop, one: p.one, lost: 0 }, kept };
      return g;
    case "waiting": {
      if (s.arrived && s.toStop <= AT_STOP) return { phase: telling(p.stop, p.one, 0), kept };
      if (!s.arrived && (s.gap <= CAUGHT_UP || s.toStop <= s.guideToStop)) return { phase: walk(p.stop, p.one), kept };
      const lost = lostFor(p.lost, s);
      if (lost > GONE_FOR) return left(g, p.stop);
      return { phase: { ...p, lost }, kept };
    }
    case "telling": {
      if (s.gap > GONE) return left(g, p.line === 1 ? p.stop + 1 : p.stop);
      if (s.busy) return g;
      const rest = p.left - s.dt;
      if (rest > 0) return { phase: { ...p, left: rest }, kept };
      return told(g, p);
    }
    case "bye": {
      const rest = p.left - s.dt;
      return { phase: rest > 0 ? { ...p, left: rest } : { at: "going" }, kept };
    }
    case "going":
      return s.arrived ? { phase: idle, kept } : g;
    case "idle":
    case "paused":
      return g;
  }
}

/** The player wandered off: the tour picks up at `next` another time. */
function left(g: Guide, next: number): Guide {
  const one = touring(g.phase) && g.phase.one;
  return { phase: bye("left"), kept: one ? g.kept : upTo(g.kept, next) };
}

/** A line has been said: the next line, the next stop, or the end. */
function told(g: Guide, p: Extract<Phase, { at: "telling" }>): Guide {
  if (p.line === 0) return { phase: telling(p.stop, p.one, 1), kept: g.kept };
  if (p.one) return { phase: { at: "going" }, kept: g.kept };
  const next = p.stop + 1;
  return { phase: next < STOPS.length ? walk(next, false) : bye("done"), kept: upTo(g.kept, next) };
}

/** What happens next, from what the page saw or what the player pressed. Anything that does not fit what the guide is doing changes nothing. */
export function turn(g: Guide, e: Event): Guide {
  const { phase: p, kept } = g;
  switch (e.kind) {
    case "tick":
      return tick(g, e.sense);
    case "arrive":
      return p.at === "idle" ? { phase: coming("offer"), kept: { ...kept, offers: kept.offers + 1 } } : g;
    case "tap":
      return p.at === "idle" || p.at === "going" || p.at === "bye" ? { phase: coming("ask"), kept } : g;
    case "call":
      return touring(p) && !p.one ? g : { phase: coming("tour"), kept };
    case "yes":
      return p.at === "offered" || p.at === "asking" ? { phase: walk(resumeAt(kept), false), kept } : g;
    case "later":
      return p.at === "offered" ? { phase: bye("later"), kept } : g;
    case "next":
      return p.at === "telling" ? told(g, { ...p, line: 1 }) : g;
    case "skip":
      return p.at === "walking" ? told(g, { at: "telling", stop: p.stop, one: p.one, line: 1, left: 0 }) : g;
    case "enough":
      if (!touring(p)) return g;
      if (p.one) return { phase: { at: "going" }, kept };
      return {
        phase: bye("enough"),
        kept: { ...upTo(kept, p.at === "telling" && p.line === 1 ? p.stop + 1 : p.stop), offers: MOST_OFFERS },
      };
    case "pick":
      return p.at === "asking" && STOPS[e.stop] ? { phase: walk(e.stop, true), kept } : g;
    case "never":
      return p.at === "asking" ? { phase: { at: "going" }, kept } : g;
    case "away": {
      if (p.at === "idle" || p.at === "paused") return g;
      if (!touring(p) || p.one) return { phase: idle, kept };
      const next = p.at === "telling" ? p.stop + 1 : p.stop;
      return { phase: next < STOPS.length ? { at: "paused" } : idle, kept: upTo(kept, next) };
    }
    case "back":
      return p.at === "paused" ? { phase: coming("offer"), kept } : g;
  }
}
