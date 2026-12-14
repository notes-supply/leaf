/**
 * Teaching by doing. Looking at the yard as it stands, this says what the next small thing to try
 * is, and where: one nudge at a time, in the place it matters. The lessons of the first tier are the
 * lesson, each nudge keyed on the lesson in hand; after them each new idea is said once, when its
 * thing first exists (the tier's screen, a machine's numbers, the grades, the Study, research, a
 * splitter's way put first), and otherwise the yard is left to explain itself when something goes
 * wrong.
 *
 * Each idea after the first tier is said only to a yard that met it recently (`OPENS`, `RECENT`), so a
 * yard past it never hears it, on whatever device: the lessons taken that the browser keeps are a
 * second record, not the only one.
 *
 * A nudge is about a tile of the yard, or about a part of the interface (`part`), beside which it is
 * then said. Nothing here draws anything or touches the yard.
 */

import {
  ALL_GOALS,
  BELT,
  BENCH,
  condition,
  DEADFALL,
  FIXED,
  FOLIOS,
  GATHERER,
  GATHERING,
  goal,
  GOALS,
  highest,
  isGraded,
  isMaker,
  isNode,
  item,
  type Kind,
  litOf,
  locked,
  MILL,
  nextOf,
  NONE,
  power,
  PYLON,
  ready,
  RECIPES_N,
  recipeSays,
  refusal,
  RULES,
  STATES,
  STUDY,
  STUDYING,
  TROUBLE,
  type Yard,
} from "@sequoia-leaf/factory";

import { BANNERS, startingOrder } from "./first-line.ts";
import { WORKS_KEYS, type WorksAction } from "./keymap.ts";

export interface Nudge {
  /** Which lesson this is; one that has been taken is not given again. */
  id: string;
  text: string;
  /** The tile it is about. */
  x: number;
  y: number;
  /** The tool it wants picked up, if any. */
  tool: Kind | "select" | null;
  /** Lessons that are learnt by doing stay until done; the rest are said for a while and then count as taken. */
  lasting: boolean;
  /**
   * The part of the interface it is about, and is said beside, in place of a tile: the tier's
   * button, research's, the grades over the toolbar, the slot of the tool it wants picked up, or
   * the ways out on a splitter's card or the instruction line while reading a machine.
   */
  part?: "tier" | "research" | "grades" | "tool" | "ways" | "numbers";
}

/** What the member has before them that the yard does not hold: the tile whose card is open (or -1), and the kind of piece in hand. */
export interface Looking {
  readonly picked: number;
  readonly hand: Kind | null;
  readonly bench?: Nudge | null;
}

const has = (w: Yard, kind: Kind): number => w.kind.indexOf(kind);
const PLANKS = item("plank");
const ORE = item("ore");
const STARVED = STATES.indexOf("starved") + TROUBLE;
/** The lessons, in their order: a nudge is about the one in hand. */
const LESSON = { planks: goal("planks"), ingots: goal("ingots"), tools: goal("tools") } as const;

/** The tile nearest the depot where something lies that power reaches (or does not). */
function nearest(w: Yard, test: (i: number) => boolean): { x: number; y: number } | null {
  const [cx, cy] = w.land.depot;
  let best: { x: number; y: number } | null = null;
  let bestD = Infinity;
  for (let i = 0; i < w.kind.length; i++) {
    if (!test(i)) continue;
    const x = i % w.land.w;
    const y = Math.floor(i / w.land.w);
    const d = Math.hypot(x - cx, y - cy);
    if (d < bestD) {
      bestD = d;
      best = { x, y };
    }
  }
  return best;
}

/**
 * The tier where the idea of each lesson after the first tier's opens: where the first thing it is
 * about may be met (a two-part machine and power already in tier 0, the board and the tier's screen in
 * tier 1, and so on). A test holds each to the rules.
 */
export const OPENS: Readonly<Record<string, number>> = {
  short: 0,
  starved: 0,
  board: 1,
  tier: 1,
  numbers: 2,
  grades: 2,
  study: 3,
  research: 3,
  select: 3,
  first: 5,
};
/**
 * How many goals of a lesson's tier and above a yard may have done and still hear it. The early
 * tiers are short, so this runs about a tier past where the idea opened; the later ones are long, and
 * it ends within the tier.
 */
export const RECENT = 12;

/** Whether a yard is past what a lesson is about: it has done `RECENT` goals since its idea opened. */
function past(w: Yard, id: string): boolean {
  const from = OPENS[id];
  if (from === undefined) return false;
  return w.done.filter((g) => (GOALS[g]?.tier ?? 0) >= from).length >= RECENT;
}

/** The nudge said at the last step, and the tile it was about: a nudge about a tile stays on it while it fits. */
export interface Kept {
  readonly id: string;
  readonly x: number;
  readonly y: number;
}

/**
 * After the lessons, the yard speaks up only when something has gone wrong for the first time: the
 * yard short of power, or a machine full of one part waiting for another. That machine is the one
 * said before, while it still waits, so the nudge does not hop as others start and stop.
 */
function trouble(w: Yard, told: (id: string) => boolean, kept: Kept | null): Nudge | null {
  const [cx, cy] = w.land.depot;
  if (!told("short") && power(w).pace < 1)
    return {
      id: "short",
      text: startingOrder(w)
        ? "Low power slows the line. A Bench can still make poles from frames and gears."
        : "Your yard is using more power than it makes, so every machine slows down. Check the power bar up top for the current speed.",
      x: cx,
      y: cy - 1,
      tool: null,
      lasting: false,
    };
  if (told("starved")) return null;
  // Only a machine of two parts or more can fill up with one while it waits for another.
  const fits = (i: number): boolean => isMaker(w.kind[i] ?? NONE) && condition(w, i) === STARVED;
  const there = kept?.id === "starved" ? kept.y * w.land.w + kept.x : -1;
  const stuck = there >= 0 && fits(there) ? there : w.kind.findIndex((_, i) => fits(i));
  if (stuck < 0) return null;
  return {
    id: "starved",
    text: "This machine is full of 1 item while waiting for another. Tap it to see what is missing.",
    x: stuck % w.land.w,
    y: Math.floor(stuck / w.land.w),
    tool: null,
    lasting: false,
  };
}

const owned = (w: Yard, i: number): boolean => {
  const plot = w.land.plots[w.land.plot[i] ?? NONE];
  return plot !== undefined && w.plots.includes(plot.plot);
};

/** Whether a kind has a way it may put first (a splitter). */
const putsFirst = (k: number): boolean => RULES[k]?.set.first !== undefined;

/** Whether the yard may make a recipe that takes more than 1 of a part: from then on a card says numbers. */
const counted = (w: Yard): boolean =>
  RECIPES_N.some((r) => r.need.some((n) => n > 1) && locked(w.open, { make: r.out }) === null);

/** ", or press G", for an action's key; nothing, where the player has left it with none. */
function orPress(act: WorksAction): string {
  const key = WORKS_KEYS.name(act);
  return key === null ? "" : `, or press ${key}`;
}

/**
 * The next thing worth saying, or nothing. `finger` words a lesson for taps rather than a mouse;
 * `at` is what the member has before them (a card open, a kind in hand), for the ideas that are
 * taught where they are met; `kept` is the nudge said at the last step. A lesson counts as told once
 * taken, or once the yard is past it.
 */
export function nudge(
  w: Yard,
  taught: ReadonlySet<string>,
  finger: boolean,
  at: Looking = { picked: -1, hand: null },
  kept: Kept | null = null,
): Nudge | null {
  const [cx, cy] = w.land.depot;
  const told = (id: string): boolean => taught.has(id) || past(w, id);
  const lit = litOf(w);
  const empty = (i: number): boolean => w.kind[i] === NONE;

  if (w.hand === LESSON.planks) {
    const gatherer = has(w, GATHERER);
    if (gatherer < 0) {
      const spot = nearest(w, (i) => w.land.deposit[i] === DEADFALL && lit[i] === 1 && owned(w, i) && empty(i));
      if (spot)
        return {
          id: "gatherer",
          text: "Start here. Pick the Gatherer below and place it on this deadfall.",
          ...spot,
          tool: GATHERER,
          lasting: true,
        };
    }
    const mill = has(w, MILL);
    if (gatherer >= 0 && mill < 0) {
      const to = nextOf(w, gatherer);
      if (to >= 0 && empty(to))
        return {
          id: "mill",
          text: "Place a Mill right here in front of the Gatherer. It saws deadfall into planks.",
          x: to % w.land.w,
          y: Math.floor(to / w.land.w),
          tool: MILL,
          lasting: true,
        };
    }
    if (mill >= 0 && (w.depot[PLANKS] ?? 0) === 0) {
      const to = nextOf(w, mill);
      if (to >= 0 && empty(to))
        return {
          id: "belt",
          text: finger
            ? "Belts carry planks to the depot. Tap here, tap the depot, then press Build."
            : "Belts carry planks to the depot. Drag a Belt from here to the depot.",
          x: to % w.land.w,
          y: Math.floor(to / w.land.w),
          tool: BELT,
          lasting: true,
        };
    }
    if ((w.depot[PLANKS] ?? 0) > 0 && !told("planks"))
      return {
        id: "planks",
        text: "Planks are rolling in. Cinfy needs 12 for the Treasury floor before the creaking drives her up a redwood. Watch the bar up top.",
        x: cx,
        y: cy - 1,
        tool: null,
        lasting: false,
      };
    return null;
  }

  if (w.hand === LESSON.ingots && has(w, PYLON) < 0 && !told("pylon")) {
    // A spot for the first pylon: a few tiles in from the nearest ore, back towards the depot.
    const ore = nearest(w, (i) => w.land.deposit[i] === ORE && owned(w, i));
    if (ore) {
      const far = Math.hypot(ore.x - cx, ore.y - cy) || 1;
      for (let back = 3; back <= 5; back++) {
        const x = Math.round(ore.x - ((ore.x - cx) / far) * back);
        const y = Math.round(ore.y - ((ore.y - cy) / far) * back);
        if (refusal(w, PYLON, x, y, Infinity) === null)
          return {
            id: "pylon",
            text: "Machines only run on lit tiles, and ore and stone sit in the dark. Place a Pylon here to light the tiles around it.",
            x,
            y,
            tool: PYLON,
            lasting: true,
          };
      }
    }
  }

  if (w.hand === LESSON.tools && has(w, BENCH) < 0 && !told("bench")) {
    const spot = nearest(
      w,
      (i) =>
        lit[i] === 1 &&
        w.land.deposit[i] === NONE &&
        Math.hypot((i % w.land.w) - cx, Math.floor(i / w.land.w) - cy) > 3.2 &&
        refusal(w, BENCH, i % w.land.w, Math.floor(i / w.land.w), Infinity) === null,
    );
    if (spot)
      return {
        id: "bench",
        text: "A Bench combines 2 different items into 1. It takes items at its back and both sides, so bring planks in on one side and ingots on another.",
        ...spot,
        tool: BENCH,
        lasting: true,
      };
  }

  if (w.hand === BANNERS && at.bench) {
    const b = at.bench;
    const kind = w.kind[b.y * w.land.w + b.x];
    if (kind === (b.tool === BENCH ? NONE : BENCH)) return b;
    if (kind === BENCH && at.hand === BENCH) return null;
  }

  // The grades, the first time a kind that has two is in hand: said beside the buttons that choose one.
  if (!told("grades") && at.hand !== null && isGraded(at.hand) && highest(w.open, at.hand) > 1)
    return {
      id: "grades",
      text: `Choose which grade to build here${finger ? "" : orPress("grade")}.`,
      x: cx,
      y: cy - 1,
      tool: null,
      lasting: false,
      part: "grades",
    };

  // A machine's numbers, the first time a card is opened once the yard counts.
  const picked = at.picked >= 0 ? (w.kind[at.picked] ?? NONE) : NONE;
  if (!told("numbers") && (isMaker(picked) || picked === GATHERING) && counted(w))
    return {
      id: "numbers",
      text: "Match the rates per minute to see how many machines can feed this one.",
      part: "numbers",
      x: at.picked % w.land.w,
      y: Math.floor(at.picked / w.land.w),
      tool: null,
      lasting: false,
    };

  // A way put first, the first time a splitter's card is opened once the yard may put one first: beside its ways.
  if (!told("first") && putsFirst(picked) && locked(w.open, { first: true }) === null)
    return {
      id: "first",
      text: "Press a way until it says First. Items take that path while it has room, and the rest go to the other ways.",
      x: at.picked % w.land.w,
      y: Math.floor(at.picked / w.land.w),
      tool: null,
      lasting: false,
      part: "ways",
    };

  // The order in the corner has the next step. Save the two book tours for the first delivery.
  const starting = startingOrder(w);
  if (!starting && w.open.board && !told("board"))
    return {
      id: "board",
      text: "Side orders are open. Fill one with items, then press Hand over in Orders for extra Coins.",
      x: cx + 1,
      y: cy,
      tool: null,
      lasting: false,
    };

  // The tier's own screen, once there is more than lessons: what is on it is its projects, or from the
  // tier that has none, its commission and the research it waits on. A tier with neither yet (only
  // research, studied in the Research panel) has no nudge.
  const inTier = GOALS.filter((g) => (g.kind === "project" || g.kind === "commission") && g.tier === w.open.tier);
  if (!starting && w.open.tier >= 1 && inTier.length > 0 && !told("tier"))
    return {
      id: "tier",
      text: inTier.some((g) => g.kind === "project")
        ? `Open Tier ${w.open.tier} here to pick a project. Each one unlocks something new for the yard.`
        : `Open Tier ${w.open.tier} here to see what the commission still needs.`,
      x: cx,
      y: cy - 1,
      tool: null,
      lasting: false,
      part: "tier",
    };

  // The Study, once it may be built and until one stands; then research, until something is studied.
  if (locked(w.open, { build: STUDY }) === null) {
    const folio = FOLIOS.find((f) => locked(w.open, { make: f }) === null);
    if (has(w, STUDY) < 0 && !told("study") && folio !== undefined)
      return {
        id: "study",
        text: `Build a Study and bring it folios: ${recipeSays(folio).replace(/^A /, "a ")}`,
        x: cx,
        y: cy - 1,
        tool: STUDY,
        lasting: true,
        part: "tool",
      };
    const open = ALL_GOALS.some((g) => !isNode(g) && ready(w.open, g));
    if (has(w, STUDY) >= 0 && w.line.length === 0 && open && !told("research"))
      return {
        id: "research",
        text: "Choose what your Study researches here.",
        x: cx,
        y: cy - 1,
        tool: null,
        lasting: true,
        part: "research",
      };
  }

  // Select only once the yard has it.
  const pieces = w.kind.reduce((n, k) => n + (k !== NONE && FIXED[k] !== 1 ? 1 : 0), 0);
  if (!told("select") && locked(w.open, { use: "select" }) === null && pieces > 60)
    return {
      id: "select",
      text: "Use Select to move, copy or remove a group of pieces at once, or save them as a blueprint.",
      x: cx,
      y: cy - 1,
      tool: "select",
      lasting: false,
    };

  return trouble(w, told, kept);
}

/**
 * What a lasting lesson said beside the interface asks for, done: it is taken then, and only then.
 * A lesson about a tile needs none, since what it asks for is what stops it being said.
 */
const LEARNT: Readonly<Record<string, (w: Yard) => boolean>> = {
  study: (w) => has(w, STUDYING) >= 0,
  research: (w) => w.line.length > 0,
};

/**
 * Where the lessons stand between steps: the nudge being said and when the last step was; how long
 * each lesson not yet taken has been said, added up over every time it was; the lasting lessons
 * said and not yet learnt; and the lessons said at all on this page (`begun`). Time said is each
 * lesson's own, so two said in turn cannot keep each other from being taken.
 */
export interface Lessons {
  readonly said: Kept | null;
  readonly t: number;
  readonly heard: Readonly<Record<string, number>>;
  readonly owed: readonly string[];
  readonly begun: readonly string[];
}
export const NO_LESSONS: Lessons = { said: null, t: 0, heard: {}, owed: [], begun: [] };
/** How long a lesson that is not learnt by doing is said, in seconds of the screen's clock, all told, before it counts as taken. */
export const SAID_FOR = 14;

/**
 * One step of the lessons: what is said now; whether it is said for the first time on this page
 * (`fresh`: a lesson said once per step, so one hidden meanwhile, by walking out of the fence or the
 * letter, or said again after another, is not); and the lessons taken in this step.
 */
export interface LessonStep {
  readonly lessons: Lessons;
  readonly show: Nudge | null;
  readonly fresh: boolean;
  readonly taken: readonly string[];
}

/**
 * Moves the lessons on at a moment of the screen's clock (`t`). The time since the last step goes to
 * the lesson said then. A lasting lesson is taken once its own condition is met (`LEARNT`), whether or
 * not it is being said; never because something hid it (`hidden`: the letter about a time away, a
 * visit, the interface put away) or another nudge was said in its place. One that is not learnt by
 * doing is taken once it has been said for `SAID_FOR` seconds in all.
 */
export function stepLessons(
  was: Lessons,
  w: Yard,
  taught: ReadonlySet<string>,
  at: { readonly t: number; readonly hidden: boolean; readonly finger: boolean; readonly looking: Looking },
): LessonStep {
  const learnt = was.owed.filter((id) => LEARNT[id]?.(w) === true);
  const owed = was.owed.filter((id) => !learnt.includes(id));
  const heard = was.said ? { ...was.heard, [was.said.id]: (was.heard[was.said.id] ?? 0) + (at.t - was.t) } : was.heard;
  const told = learnt.length > 0 ? new Set([...taught, ...learnt]) : taught;
  const n = at.hidden ? null : nudge(w, told, at.finger, at.looking, was.said);
  const left = (taken: readonly string[]): Record<string, number> =>
    Object.fromEntries(Object.entries(heard).filter(([id]) => !taken.includes(id)));
  const quiet = (taken: readonly string[]): LessonStep => ({
    lessons: { said: null, t: at.t, heard: left(taken), owed, begun: was.begun },
    show: null,
    fresh: false,
    taken,
  });
  // A pinned card can hide a lesson over the yard. Keep its time for when
  // the member puts the card away, unless it is about this card.
  if (!n || (at.looking.picked >= 0 && n.part !== "ways" && n.part !== "numbers")) return quiet(learnt);
  if (!n.lasting && (heard[n.id] ?? 0) > SAID_FOR) return quiet([...learnt, n.id]);
  const fresh = !was.begun.includes(n.id);
  const kept = n.lasting && LEARNT[n.id] !== undefined && !owed.includes(n.id) ? [...owed, n.id] : owed;
  const said = { id: n.id, x: n.x, y: n.y };
  const begun = fresh ? [...was.begun, n.id] : was.begun;
  return { lessons: { said, t: at.t, heard: left(learnt), owed: kept, begun }, show: n, fresh, taken: learnt };
}
