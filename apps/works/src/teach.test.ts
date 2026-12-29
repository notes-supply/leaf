import { describe, expect, test } from "bun:test";

import {
  ALL_GOALS,
  ALL_KINDS,
  at,
  BELT,
  BENCH,
  build,
  create,
  DEADFALL,
  deliver,
  FOLIOS,
  GATHERER,
  highest,
  holderOf,
  isGraded,
  isNode,
  item,
  type ItemName,
  legPiece,
  litOf,
  locked,
  MILL,
  NONE,
  put,
  PYLON,
  ready,
  RECIPES_N,
  recipeSays,
  refusal,
  remove,
  route,
  SPLITTER,
  stand,
  step,
  STUDY,
  study,
  turn,
  type Yard,
} from "@sequoia-leaf/factory";
import { near, xy } from "@sequoia-leaf/factory/test/near.ts";

import { benchStep, besideDepot, firstLine, showLine } from "./first-line.ts";
import { type Looking, NO_LESSONS, nudge, OPENS, RECENT, SAID_FOR, stepLessons } from "./teach.ts";

const none = new Set<string>();
const run = (w: Yard, ticks: number): void => {
  for (let k = 0; k < ticks; k++) step(w);
};
/** A new yard with its first lessons filled at the depot, as their deliveries would fill them. */
function past(lessons: number): Yard {
  const w = create({ seed: 3 });
  const wants: [ItemName, number][][] = [
    [["plank", 12]],
    [
      ["ingot", 12],
      ["brick", 12],
    ],
  ];
  for (const lesson of wants.slice(0, lessons)) for (const [name, n] of lesson) deliver(w, item(name), n);
  return w;
}

function bothLines(): Yard {
  const w = create({ seed: 4, tier: 1 });
  deliver(w, item("pole"), 1);
  deliver(w, item("engine"), 1);
  return w;
}

/** Lays `n` belts on the first clear tiles of a yard. */
const belts = (w: Yard, n: number): void => {
  const free = [...w.kind.keys()].flatMap((i) => {
    const [x, y] = [i % w.land.w, Math.floor(i / w.land.w)];
    return w.kind[i] === NONE && refusal(w, BELT, x, y, 999) === null ? [{ x, y }] : [];
  });
  for (const t of free.slice(0, n)) build(w, BELT, t.x, t.y, 0, 999);
};

/** The first tier whose start has open what a later lesson is about. */
const opens = (id: string): number => {
  for (let tier = 0; tier <= 8; tier++) {
    const o = create({ seed: 4, tier }).open;
    const graded = ALL_KINDS.some((k) => isGraded(k) && highest(o, k) > 1);
    const counted = RECIPES_N.some((r) => r.need.some((n) => n > 1) && locked(o, { make: r.out }) === null);
    const is: Record<string, boolean> = {
      // Power and the bench, a machine of two parts, are both met in tier 0's own lessons.
      short: true,
      starved: true,
      board: o.board,
      tier: o.tier >= 1,
      numbers: counted,
      grades: graded,
      study: locked(o, { build: STUDY }) === null,
      research: locked(o, { build: STUDY }) === null,
      select: locked(o, { use: "select" }) === null,
      first: locked(o, { first: true }) === null,
    };
    if (is[id]) return tier;
  }
  return -1;
};

describe("teaching", () => {
  test("a new yard is shown its first line a piece at a time, each where it goes", () => {
    const w = create();
    const first = nudge(w, none, false);
    expect(first?.id).toBe("gatherer");
    expect(first?.tool).toBe(GATHERER);
    // On deadfall, on the yard's own land, where the depot's power reaches.
    const i = at(w, first?.x ?? -1, first?.y ?? -1);
    expect(w.land.deposit[i]).toBe(DEADFALL);
    expect(litOf(w)[i]).toBe(1);

    build(w, GATHERER, first?.x ?? 0, first?.y ?? 0, 0, 0);
    const second = nudge(w, none, false);
    expect(second?.id).toBe("mill");
    expect([second?.x, second?.y]).toEqual([(first?.x ?? 0) + 1, first?.y]);

    build(w, MILL, second?.x ?? 0, second?.y ?? 0, 0, 0);
    const third = nudge(w, none, false);
    expect(third?.id).toBe("belt");
    expect(third?.tool).toBe(BELT);
    expect(third?.text).toContain("Drag");
    expect(nudge(w, none, true)?.text).toContain("Tap here");
    expect([third?.x, third?.y]).toEqual([(first?.x ?? 0) + 2, first?.y]);

    const legs = route(w, [third?.x ?? 0, third?.y ?? 0], w.land.depot);
    if (!legs) throw new Error("no way to the depot");
    expect(stand(w, legs.map(legPiece), 0).ok).toBe(true);
    // Until a plank has arrived the belt lesson has nothing more to point at, and says nothing.
    expect(nudge(w, none, false)).toBeNull();
    run(w, 45);
    expect(w.depot[item("plank")]).toBeGreaterThan(0);
    expect(nudge(w, none, false)).toBeNull();
    run(w, 50);
    expect(w.paid).toBeGreaterThan(0);
    expect(nudge(w, none, false)?.tool).toBe(PYLON);
  });

  test("the second lesson points a pylon towards the ore, and the third a bench near the depot", () => {
    const w = past(1);
    const pylon = nudge(w, none, false);
    expect(pylon?.id).toBe("pylon");
    expect(pylon?.tool).toBe(PYLON);
    // Where it points, a pylon would carry power to ore.
    build(w, PYLON, pylon?.x ?? 0, pylon?.y ?? 0, 0, 99);
    const lit = litOf(w);
    expect(w.land.deposit.some((d, i) => d === item("ore") && lit[i] === 1)).toBe(true);
    expect(nudge(w, none, false)).toBeNull();

    const later = past(2);
    const bench = nudge(later, none, false);
    expect(bench?.id).toBe("bench");
    expect(litOf(later)[at(later, bench?.x ?? -1, bench?.y ?? -1)]).toBe(1);
    expect(nudge(later, new Set(["bench"]), false)).toBeNull();
  });

  test("the last lesson leads to a powered Bench that can send a pole before the book tours", () => {
    const w = past(2);
    deliver(w, item("tool"), 10);
    deliver(w, item("gear"), 10);
    deliver(w, item("frame"), 10);
    expect(nudge(w, none, false)).toBeNull();
    const plan = firstLine(w)?.plan;
    const spot = besideDepot(w);
    if (!plan || !spot) throw new Error("Missing commission plan");
    expect(plan.out).toBe(item("pole"));
    const hint = showLine(w, plan);
    expect(hint).toMatchObject({ ...spot, tool: BENCH });
    const looking = { picked: -1, hand: null, bench: hint && { ...hint, id: "guild", lasting: true } };
    expect(nudge(w, none, false, looking)).toBe(looking.bench);
    const { x, y, dir } = spot;
    const i = at(w, x, y);
    expect(w.kind[i]).toBe(NONE);
    expect(litOf(w)[i]).toBe(1);
    build(w, BENCH, x, y, dir, 999);
    expect(nudge(w, none, false, looking)).toBeNull();
    expect(benchStep(w, hint)).toBe("feed");
    expect(showLine(w, plan)).toMatchObject({ x, y, tool: null });
    put(w.holders, holderOf(w, i), item("frame"));
    put(w.holders, holderOf(w, i), item("gear"));
    run(w, 200);
    expect(w.got[w.hand]?.[item("pole")]).toBe(1);
    expect(nudge(w, none, false)).toBeNull();
    expect(firstLine(w)?.plan?.out).toBe(item("engine"));
    deliver(w, item("engine"), 1);
    expect(firstLine(w)?.plan).toBeNull();
    expect(nudge(w, none, false)?.id).toBe("board");
  });

  test("a Gatherer facing empty ground beside its Mill gets a turn hint until connected", () => {
    const w = past(1);
    const told = new Set(["pylon"]);
    build(w, GATHERER, ...xy(-5, -3), 1, 999);
    build(w, MILL, ...xy(-4, -3), 0, 999);
    expect(nudge(w, told, false)).toMatchObject({ id: "turn", ...near(-5, -3) });
    turn(w, ...xy(-5, -3), 0);
    expect(nudge(w, told, false)).toBeNull();
  });

  test("the pole hint joins the last 2 belts without disturbing the lessons", () => {
    const w = create({ tier: 1 });
    const plan = firstLine(w)?.plan;
    if (!plan) throw Error("No pole plan");
    for (const [side, dir, good] of [
      [-1, 0, "plank"],
      [1, 2, "ingot"],
    ] as const) {
      expect(build(w, BENCH, ...xy(3 * side, 2), dir, 999).ok).toBe(true);
      expect(build(w, BELT, ...xy(2 * side, 2), dir, 999).ok).toBe(true);
      expect(build(w, BELT, ...xy(side, 2), 3, 999).ok).toBe(true);
      const r = holderOf(w, at(w, ...xy(3 * side, 2)));
      put(w.holders, r, item(good));
      put(w.holders, r, item("brick"));
    }
    run(w, 60);
    expect(showLine(w, plan)).toMatchObject({ tool: BENCH, ...near(0, 2), dir: 3 });
    expect(build(w, BENCH, ...xy(0, 2), 3, 999).ok).toBe(true);
    turn(w, ...xy(-1, 2), 0);
    turn(w, ...xy(1, 2), 2);
    for (let k = 0; k < 2; k++) {
      for (const [side, good] of [
        [-1, "plank"],
        [1, "ingot"],
      ] as const) {
        const r = holderOf(w, at(w, ...xy(3 * side, 2)));
        put(w.holders, r, item(good));
        put(w.holders, r, item("brick"));
      }
      run(w, 90);
    }
    expect(w.got[w.hand]?.[item("pole")]).toBe(2);
  });

  test("later it speaks up once for the board, for a shortage of power, and for a machine that has jammed", () => {
    const w = bothLines();
    expect(nudge(w, none, false)?.id).toBe("board");
    const taught = new Set(["board", "tier"]);
    expect(nudge(w, taught, false)).toBeNull();
    // Six benches beside the depot draw more than it gives.
    for (let k = 0; k < 6; k++) build(w, BENCH, ...xy(-3, -4 + k), 0, 999);
    expect(nudge(w, taught, false)?.id).toBe("short");
    taught.add("short");
    // Planks sawn straight into the second bench, and nothing else: it fills with planks.
    build(w, GATHERER, ...xy(-5, -3), 0, 999);
    build(w, MILL, ...xy(-4, -3), 0, 999);
    run(w, 600);
    const stuck = nudge(w, taught, false);
    expect(stuck?.id).toBe("starved");
    expect([stuck?.x, stuck?.y]).toEqual(xy(-3, -3));
    taught.add("starved");
    expect(nudge(w, taught, false)).toBeNull();
    deliver(w, item("plank"), 1);
    expect(nudge(w, taught, false)).toBeNull();
  });

  test("once the yard passes 60 pieces it says, once, what Select is for, but not before it has Select", () => {
    const taught = new Set(["board", "tier", "study"]);
    const early = create({ seed: 5, tier: 1 });
    belts(early, 61);
    expect(nudge(early, taught, false)).toBeNull();

    const w = create({ seed: 5, tier: 3 });
    belts(w, 60);
    expect(nudge(w, taught, false)).toBeNull();
    belts(w, 1);
    expect(nudge(w, taught, false)).toMatchObject({ id: "select", tool: "select", lasting: false });
    expect(nudge(w, new Set([...taught, "select"]), false)).toBeNull();
  });
});

describe("teaching each new idea, once, where it is met", () => {
  /** A yard of a tier with nothing of the first tiers left to say. */
  const quiet = new Set(["board", "select", "short", "starved"]);

  test("nothing new is said in tier 0; when tier 1 opens, where the tier's screen is, beside its button, after the board", () => {
    expect(nudge(past(2), new Set(["bench"]), false, { picked: -1, hand: BELT })).toBeNull();
    const w = bothLines();
    expect(nudge(w, none, false)?.id).toBe("board");
    expect(nudge(w, quiet, false)).toMatchObject({ id: "tier", part: "tier", lasting: false });
    expect(nudge(w, new Set([...quiet, "tier"]), false)).toBeNull();
    // A card open on a machine and a kind in hand say nothing more while every recipe is one of each and there is one grade.
    build(w, BENCH, ...xy(-3, -4), 0, 999);
    expect(nudge(w, new Set([...quiet, "tier"]), false, { picked: at(w, ...xy(-3, -4)), hand: BELT })).toBeNull();
  });

  test("a machine's numbers have a place clear of the card when a yard first counts", () => {
    const told = new Set([...quiet, "tier"]);
    const w = create({ seed: 4, tier: 2 });
    build(w, BENCH, ...xy(-3, -4), 0, 999);
    expect(nudge(w, told, false)).toBeNull();
    expect(nudge(w, told, false, { picked: at(w, ...xy(-3, -4)), hand: null })).toMatchObject({
      id: "numbers",
      part: "numbers",
      ...near(-3, -4),
    });
    // Not for a card on anything that makes nothing, and not twice.
    build(w, BELT, ...xy(-2, -4), 0, 999);
    expect(nudge(w, told, false, { picked: at(w, ...xy(-2, -4)), hand: null })).toBeNull();
    expect(nudge(w, new Set([...told, "numbers"]), false, { picked: at(w, ...xy(-3, -4)), hand: null })).toBeNull();
  });

  test("a way put first, the first time a splitter's card is open once the yard may put one first: over that splitter", () => {
    const told = new Set([...quiet, "tier", "study", "research", "numbers"]);
    const early = create({ seed: 4, tier: 4 });
    build(early, SPLITTER, ...xy(-3, -4), 0, 999);
    expect(nudge(early, told, false, { picked: at(early, ...xy(-3, -4)), hand: null })).toBeNull();
    const w = create({ seed: 4, tier: 5 });
    build(w, SPLITTER, ...xy(-3, -4), 0, 999);
    expect(nudge(w, told, false)).toBeNull();
    expect(nudge(w, told, false, { picked: at(w, ...xy(-3, -4)), hand: null })).toMatchObject({
      id: "first",
      ...near(-3, -4),
      part: "ways",
    });
    expect(nudge(w, new Set([...told, "first"]), false, { picked: at(w, ...xy(-3, -4)), hand: null })).toBeNull();
  });

  test("the grades, the first time a kind that has two is in hand: beside the buttons that choose one, with the key for a mouse", () => {
    const told = new Set([...quiet, "tier", "study"]);
    const w = create({ seed: 4, tier: 3 });
    expect([highest(w.open, BELT), highest(w.open, MILL)]).toEqual([3, 1]);
    expect(nudge(w, told, false, { picked: -1, hand: MILL })).toBeNull();
    const said = nudge(w, told, false, { picked: -1, hand: BELT });
    expect(said).toMatchObject({ id: "grades", part: "grades", lasting: false });
    expect(said?.text).toContain("G");
    expect(nudge(w, told, true, { picked: -1, hand: BELT })?.text).not.toContain("press G");
    expect(nudge(w, new Set([...told, "grades"]), false, { picked: -1, hand: BELT })).toBeNull();
  });

  test("the Study, from when it may be built until one stands, beside its tool; then research, until something is studied", () => {
    const told = new Set([...quiet, "tier"]);
    expect(nudge(create({ seed: 4, tier: 2 }), told, false)).toBeNull();
    const w = create({ seed: 4, tier: 3 });
    const folio = FOLIOS[0];
    if (folio === undefined) throw new Error("no folio");
    const first = nudge(w, told, false);
    expect(first).toMatchObject({ id: "study", tool: STUDY, part: "tool", lasting: true });
    // It says how the folio is made, in the rules' own sentence for the recipe.
    expect(first?.text).toContain(recipeSays(folio).slice(2));
    expect(build(w, STUDY, ...xy(-3, -4), 0, Infinity).ok).toBe(true);
    expect(nudge(w, told, false)).toMatchObject({ id: "research", part: "research", lasting: true });
    const research = ALL_GOALS.find((g) => !isNode(g) && ready(w.open, g));
    if (research === undefined) throw new Error("no research may be studied");
    expect(study(w, research)).toBe(true);
    expect(nudge(w, told, false)).toBeNull();
  });
});

describe("lessons, step by step", () => {
  const quiet = new Set(["board", "select", "short", "starved", "tier"]);
  const looking = { picked: -1, hand: null };
  const when = (t: number, more: Partial<Parameters<typeof stepLessons>[3]> = {}) => ({
    t,
    hidden: false,
    finger: false,
    looking,
    ...more,
  });

  test("a card cannot spend the time for a lesson behind it", () => {
    const w = bothLines();
    const card = { picked: at(w, ...w.land.depot), hand: null };
    const first = stepLessons(NO_LESSONS, w, new Set(), when(0));
    const held = stepLessons(first.lessons, w, new Set(), when(1, { looking: card }));
    expect(held.show).toBeNull();
    const back = stepLessons(held.lessons, w, new Set(), when(2 * SAID_FOR));
    expect(back.show?.id).toBe(first.show?.id);
    expect(back.taken).toEqual([]);
  });

  test("a lasting lesson is not taken while the letter about a time away hides it, and is said again after", () => {
    const w = create({ seed: 4, tier: 3 });
    let lessons = NO_LESSONS;
    const first = stepLessons(lessons, w, quiet, when(0));
    expect(first.show?.id).toBe("study");
    lessons = first.lessons;
    const hidden = stepLessons(lessons, w, quiet, when(1, { hidden: true }));
    expect([hidden.show, hidden.taken]).toEqual([null, []]);
    lessons = hidden.lessons;
    const back = stepLessons(lessons, w, quiet, when(2));
    expect([back.show?.id, back.taken]).toEqual(["study", []]);
  });

  test("a lasting lesson is not taken when another nudge is said in its place", () => {
    const w = create({ seed: 4, tier: 3 });
    let lessons = stepLessons(NO_LESSONS, w, quiet, when(0)).lessons;
    const grades = stepLessons(lessons, w, quiet, when(1, { looking: { picked: -1, hand: BELT } }));
    expect([grades.show?.id, grades.taken]).toEqual(["grades", []]);
    lessons = grades.lessons;
    expect(stepLessons(lessons, w, new Set([...quiet, "grades"]), when(2)).show?.id).toBe("study");
  });

  test("a lasting lesson is taken once what it asks for is done, whether or not it is being said then", () => {
    const w = create({ seed: 4, tier: 3 });
    let lessons = stepLessons(NO_LESSONS, w, quiet, when(0)).lessons;
    lessons = stepLessons(lessons, w, quiet, when(1, { hidden: true })).lessons;
    expect(build(w, STUDY, ...xy(-3, -4), 0, Infinity).ok).toBe(true);
    const built = stepLessons(lessons, w, quiet, when(2, { hidden: true }));
    expect(built.taken).toEqual(["study"]);
    // Taken, it is not said again even with no Study standing.
    expect(
      stepLessons(built.lessons, create({ seed: 4, tier: 3 }), new Set([...quiet, "study"]), when(3)).show,
    ).toBeNull();
  });

  test("a lesson is new once a page: hidden meanwhile (out of the fence, the letter) and said again, it does not move the view again", () => {
    const w = bothLines();
    const told = new Set(["select", "short", "starved"]);
    let now = stepLessons(NO_LESSONS, w, told, when(0));
    expect([now.show?.id, now.fresh]).toEqual(["board", true]);
    // Walked out of the fence: the lessons wait; walked back in, the same lesson is said, not new.
    now = stepLessons(now.lessons, w, told, when(1, { hidden: true }));
    expect(now.show).toBeNull();
    now = stepLessons(now.lessons, w, told, when(2));
    expect([now.show?.id, now.fresh]).toEqual(["board", false]);
    // A page opened again begins the lessons again: the first saying of it there is new.
    expect(stepLessons(NO_LESSONS, w, told, when(3)).fresh).toBe(true);
  });

  test("a lesson not learnt by doing is said for a while and then taken", () => {
    const w = bothLines();
    const told = new Set(["select", "short", "starved"]);
    let now = stepLessons(NO_LESSONS, w, told, when(0));
    expect([now.show?.id, now.fresh]).toEqual(["board", true]);
    now = stepLessons(now.lessons, w, told, when(SAID_FOR));
    expect([now.show?.id, now.fresh, now.taken]).toEqual(["board", false, []]);
    now = stepLessons(now.lessons, w, told, when(SAID_FOR + 0.5));
    expect([now.show, now.taken]).toEqual([null, ["board"]]);
  });
});

describe("lessons after the first tier, for a yard that met their idea recently", () => {
  const looking: Looking = { picked: -1, hand: null };
  const when = (t: number, look = looking) => ({ t, hidden: false, finger: false, looking: look });

  test("each lesson's tier is where its idea first opens in the rules", () => {
    for (const [id, tier] of Object.entries(OPENS)) expect([id, opens(id)]).toEqual([id, tier]);
  });

  test("a tier 6 yard with an empty taught list hears none of the later lessons, whatever is before it", () => {
    const w = create({ seed: 4, tier: 6 });
    // Everything the later lessons are about: many pieces, power short, a machine waiting, cards open, a graded kind in hand.
    for (let k = 0; k < 6; k++) build(w, BENCH, ...xy(-3, -4 + k), 0, 999);
    build(w, GATHERER, ...xy(-5, -3), 0, 999);
    build(w, MILL, ...xy(-4, -3), 0, 999);
    build(w, SPLITTER, ...xy(2, -4), 0, 999);
    belts(w, 61);
    run(w, 600);
    const looks = [looking, { picked: at(w, ...xy(-3, -3)), hand: null }, { picked: at(w, ...xy(2, -4)), hand: null }];
    const graded = ALL_KINDS.find((k) => isGraded(k) && highest(w.open, k) > 1) ?? BELT;
    let lessons = NO_LESSONS;
    const heard: string[] = [];
    for (const [k, look] of [...looks, { picked: -1, hand: graded }].entries()) {
      const now = stepLessons(lessons, w, none, when(k, look));
      lessons = now.lessons;
      if (now.show) heard.push(now.show.id);
    }
    expect(heard).toEqual([]);
    // The same yard, as if it had only just opened tier 1's ideas, would hear them.
    const early = bothLines();
    expect(early.done.length).toBeLessThan(RECENT);
    expect(stepLessons(NO_LESSONS, early, none, when(0)).show?.id).toBe("board");
  });

  test("a nudge about a machine stays on it while it waits, as other machines start waiting, and moves when it stops", () => {
    const w = bothLines();
    const told = new Set(["board", "tier", "short"]);
    // Planks and nothing else into a bench: it fills with planks and waits.
    build(w, GATHERER, ...xy(-5, -2), 0, 999);
    build(w, MILL, ...xy(-4, -2), 0, 999);
    build(w, BENCH, ...xy(-3, -2), 0, 999);
    run(w, 600);
    let now = stepLessons(NO_LESSONS, w, told, when(0));
    expect([now.show?.id, now.show?.x, now.show?.y]).toEqual(["starved", ...xy(-3, -2)]);
    // A second bench, first in tile order, starts waiting too; tick by tick, the nudge stays where it is.
    build(w, GATHERER, ...xy(-5, -4), 0, 999);
    build(w, MILL, ...xy(-4, -4), 0, 999);
    build(w, BENCH, ...xy(-3, -4), 0, 999);
    const where = new Set<string>();
    for (let k = 1; k <= 600; k++) {
      run(w, 1);
      now = stepLessons(now.lessons, w, told, when(k * 0.01));
      where.add(`${now.show?.id} ${now.show?.x},${now.show?.y}`);
    }
    // Asked afresh, the yard would say the other bench.
    expect(nudge(w, told, false)).toMatchObject({ id: "starved", ...near(-3, -4) });
    expect(where).toEqual(new Set([`starved ${xy(-3, -2).join(",")}`]));
    // The bench it was over goes; then it moves to the one still waiting.
    remove(w, ...xy(-3, -2));
    now = stepLessons(now.lessons, w, told, when(7));
    expect(now.show).toMatchObject({ id: "starved", ...near(-3, -4) });
  });

  test("two lessons said in turn are each taken once their own time said passes SAID_FOR", () => {
    const told = new Set(["board", "tier", "short", "select", "study", "research"]);
    const w = create({ seed: 4, tier: 2 });
    build(w, BENCH, ...xy(-3, 1), 0, 999);
    build(w, GATHERER, ...xy(-5, -3), 0, 999);
    build(w, MILL, ...xy(-4, -3), 0, 999);
    build(w, BENCH, ...xy(-3, -3), 0, 999);
    run(w, 600);
    const card = { picked: at(w, ...xy(-3, 1)), hand: null };
    // A card opened brings up the numbers; closed, the waiting machine: two seconds of each, in turn.
    let lessons = NO_LESSONS;
    const taken: [string, number][] = [];
    for (let t = 0; t <= 40; t += 0.5) {
      const now = stepLessons(
        lessons,
        w,
        new Set([...told, ...taken.map(([id]) => id)]),
        when(t, Math.floor(t / 2) % 2 ? looking : card),
      );
      lessons = now.lessons;
      for (const id of now.taken) taken.push([id, t]);
    }
    expect(taken.map(([id]) => id).toSorted()).toEqual(["numbers", "starved"]);
    // Each was said about half the time, so each is taken a little after twice SAID_FOR.
    for (const [, t] of taken) expect(t).toBeGreaterThan(2 * SAID_FOR - 2);
    for (const [, t] of taken) expect(t).toBeLessThan(2 * SAID_FOR + 4);
  });
});
