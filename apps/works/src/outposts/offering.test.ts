/**
 * The offer of an outpost site (`offering.ts`) against a stand-in Leaf whose answers come when the test
 * gives them:
 * - one take at a time, from any sign or card;
 * - a take's answer said whatever is open by then;
 * - every ask and retry belongs to its own card;
 * - random orders of opening, putting away, pressing, Leaf's answers and time passing, the same rules
 *   held after each step.
 */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { aPage, Part } from "@sequoia-leaf/kit/standin.ts";

import type { OutpostChoices, Outposts, OutpostTaking } from "./leaf.ts";
import { MOVES, OutpostOffer, type SiteFacts } from "./offering.ts";

/** A site offered, with its town's number. */
type Site = SiteFacts & { readonly townNumber: number };
/** Three sites: two in town 1, one in town 2. */
const A: Site = { site: 91, town: "Broadfield", townNumber: 1, lines: [] };
const B: Site = { site: 92, town: "Broadfield", townNumber: 1, lines: [] };
const C: Site = { site: 93, town: "Kettle Ford", townNumber: 2, lines: [] };
const SITES: readonly Site[] = [A, B, C];

/** Leaf's word on a town: every site free, at 50,000 unless said. */
const chosen = (town: number, price = 50_000): OutpostChoices => ({
  is: "chosen",
  town,
  sites: SITES.map((s) => ({ site: s.site, free: true, yours: false, drive: null })),
  price,
  refused: null,
});
const REFUSED: OutpostTaking = { is: "refused", code: "site_taken", message: "Somebody has taken that site" };
const taken = (site: number): OutpostTaking => ({ is: "taken", site, town: 1, land: "abc", rev: 4 });

/** A stand-in Leaf: each call kept until the test answers it; every call in `calls`. */
function heldLeaf(): {
  leaf: Outposts;
  calls: string[];
  choices: { town: number; give: (c: OutpostChoices) => void }[];
  takes: { site: number; give: (t: OutpostTaking) => void }[];
} {
  const calls: string[] = [];
  const choices: { town: number; give: (c: OutpostChoices) => void }[] = [];
  const takes: { site: number; give: (t: OutpostTaking) => void }[] = [];
  const leaf: Outposts = {
    choices: (town) => {
      calls.push(`choices ${town}`);
      return new Promise((give) => choices.push({ town, give }));
    },
    take: (site, price) => {
      calls.push(`take ${site} at ${price}`);
      return new Promise((give) => takes.push({ site, give }));
    },
    giveUp: async () => ({ is: "failed" }),
  };
  return { leaf, calls, choices, takes };
}

/** Lets what is waiting run: answers given, and retries due now. */
const settle = (): Promise<void> => Bun.sleep(0);

const page: { done: () => void; feed: Part } = { done: () => {}, feed: new Part("div") };
afterEach(() => page.done());

/** The stand-in page the card is drawn on, with the corner the feed writes in. */
function onPage(): void {
  page.done = aPage().done;
  // The feed keeps its newest lines, putting its first away while there are more.
  const feed = Object.defineProperties(new Part("div"), {
    children: { get: (): Part[] => feed.kids },
    firstElementChild: { get: (): Part | undefined => feed.kids[0] },
  });
  page.feed = feed;
  Object.assign(document, { getElementById: (id: string) => (id === "feed" ? feed : null) });
}

/** The feed's newest line. */
const lastFed = (): string => page.feed.kids.at(-1)?.textContent ?? "";
const open = (o: OutpostOffer, s: Site): void => o.open(s, s.townNumber);

/** The part under `p` whose classes include `cls`. */
const findIn = (p: Part, cls: string): Part | undefined =>
  p.className.includes(cls) ? p : p.kids.map((k) => findIn(k, cls)).find((k) => k !== undefined);

/** A press on the card's own gold button, as a browser gives one: nothing where it is not offered. */
function pressTake(): void {
  const body: unknown = document.body;
  const button = body instanceof Part ? findIn(body, "choose-take") : undefined;
  if (button === undefined || button.hasAttribute("disabled")) return;
  button.dispatchEvent(new Event("click"));
}

/** A site's card opened and Leaf's word on its town given. */
async function opened(o: OutpostOffer, l: ReturnType<typeof heldLeaf>, s: Site): Promise<void> {
  open(o, s);
  l.choices.shift()?.give(chosen(s.townNumber));
  await settle();
}

describe("one take at a time", () => {
  beforeEach(onPage);

  test("a second press of the sign during a take starts nothing and loses no word", async () => {
    const l = heldLeaf();
    const o = new OutpostOffer(l.leaf);
    await opened(o, l, A);
    pressTake();
    expect(o.phase).toBe("busy");
    // The sign pressed again: its card again, saying it is being taken; pressed, nothing more is sent.
    await opened(o, l, A);
    expect(o.phase).toBe("busy");
    expect(o.shown?.taking?.site).toBe(91);
    pressTake();
    void o.take();
    // Another site's card: not offered while the take waits.
    await opened(o, l, B);
    pressTake();
    void o.take();
    expect(o.phase).toBe("busy, another card");
    expect(l.calls.filter((c) => c.startsWith("take"))).toEqual(["take 91 at 50000"]);
    // Back on its own card, Leaf refuses: the words under its button.
    open(o, A);
    l.takes.shift()?.give(REFUSED);
    await settle();
    expect(o.phase).toBe("card");
    expect(o.shown?.said).toBe("Somebody has taken that site.");
  });

  test("a take answered after another offer opened closes nothing of the new card, says its result, and the new card asks its town again", async () => {
    const l = heldLeaf();
    const o = new OutpostOffer(l.leaf);
    await opened(o, l, A);
    pressTake();
    await opened(o, l, C);
    l.takes.shift()?.give(taken(91));
    await settle();
    expect(o.site).toBe(93);
    expect(o.phase).toBe("card");
    expect(lastFed()).toBe("An outpost in Broadfield is yours.");
    expect(l.calls.at(-1)).toBe("choices 2");
    // Its price was asked before the take: nothing of it is held, and its button is not offered, until Leaf answers again.
    expect(o.shown?.choices).toBeNull();
    pressTake();
    expect(l.calls.filter((c) => c.startsWith("take"))).toEqual(["take 91 at 50000"]);
    l.choices.shift()?.give(chosen(2, 150_000));
    await settle();
    pressTake();
    expect(l.calls.at(-1)).toBe("take 93 at 150000");
  });

  test("a take refused leaves no choices held on its card: asked again before the button is offered", async () => {
    const l = heldLeaf();
    const o = new OutpostOffer(l.leaf);
    await opened(o, l, A);
    pressTake();
    l.takes.shift()?.give({ is: "refused", code: "price_moved", message: "The price is now 150,000 Coins" });
    await settle();
    expect(o.shown?.said).toBe("The price is now 150,000 Coins.");
    expect(o.shown?.choices).toBeNull();
    expect(l.calls.at(-1)).toBe("choices 1");
  });

  test("an outpost given up: every held choice is nothing until asked again (the price moved down)", async () => {
    const l = heldLeaf();
    const o = new OutpostOffer(l.leaf);
    await opened(o, l, C);
    o.anew();
    expect(o.shown?.choices).toBeNull();
    expect(l.calls.at(-1)).toBe("choices 2");
  });

  test("no price held, no take: a press before Leaf has said the price sends nothing", async () => {
    const l = heldLeaf();
    const o = new OutpostOffer(l.leaf);
    open(o, A);
    void o.take();
    expect(o.phase).toBe("card");
    expect(l.calls.filter((c) => c.startsWith("take"))).toEqual([]);
  });

  test("a take answered with no card up is said in the feed; so is a card put away during it", async () => {
    const l = heldLeaf();
    const o = new OutpostOffer(l.leaf);
    await opened(o, l, A);
    pressTake();
    o.close();
    expect(o.phase).toBe("busy, no card");
    expect(lastFed()).toBe("A site in Broadfield is being taken. Leaf's answer will be said here.");
    l.takes.shift()?.give(REFUSED);
    await settle();
    expect(o.phase).toBe("none");
    expect(lastFed()).toBe("A site in Broadfield was not taken. Somebody has taken that site.");
  });

  test("Leaf making the land: asked again after the seconds it says, then taken and its card put away", async () => {
    const l = heldLeaf();
    const o = new OutpostOffer(l.leaf);
    await opened(o, l, A);
    pressTake();
    l.takes.shift()?.give({ is: "coming", seconds: 0 });
    await Bun.sleep(5);
    expect(l.calls.filter((c) => c.startsWith("take"))).toEqual(["take 91 at 50000", "take 91 at 50000"]);
    l.takes.shift()?.give(taken(91));
    await settle();
    expect(lastFed()).toBe("An outpost in Broadfield is yours.");
    expect(o.site).toBeNull();
    expect(o.phase).toBe("none");
  });
});

describe("a take done", () => {
  beforeEach(onPage);

  test("with its card up: the card goes, and what opened it shows the site again, now yours; with its card put away, only the feed says so", async () => {
    const l = heldLeaf();
    const o = new OutpostOffer(l.leaf);
    const shownAgain: number[] = [];
    o.open(A, A.townNumber, () => void shownAgain.push(A.site));
    l.choices.shift()?.give(chosen(1));
    await settle();
    pressTake();
    l.takes.shift()?.give(taken(91));
    await Bun.sleep(5);
    expect([o.phase, shownAgain, lastFed()]).toEqual(["none", [91], "An outpost in Broadfield is yours."]);
    // Put away while it was being taken: nothing is opened over what you went on to.
    o.open(B, B.townNumber, () => void shownAgain.push(B.site));
    l.choices.shift()?.give(chosen(1));
    await settle();
    pressTake();
    o.close();
    l.takes.shift()?.give(taken(92));
    await Bun.sleep(5);
    expect([o.phase, shownAgain]).toEqual(["none", [91]]);
  });

  test("taken from its sign, then its card opened again from the map: what follows is the map card's", async () => {
    const l = heldLeaf();
    const o = new OutpostOffer(l.leaf);
    const shownAgain: string[] = [];
    // From the sign: nothing to follow.
    o.open(A, A.townNumber, null);
    l.choices.shift()?.give(chosen(1));
    await settle();
    pressTake();
    // The same site's offer from the map while the take waits: its own card, with the map's follow-up.
    o.open(A, A.townNumber, () => void shownAgain.push("map"));
    l.choices.shift()?.give(chosen(1));
    l.takes.shift()?.give(taken(91));
    await Bun.sleep(5);
    expect([o.phase, shownAgain]).toEqual(["none", ["map"]]);
  });
});

describe("every ask belongs to its card", () => {
  beforeEach(onPage);

  test("a coming retry after the offer changed asks nothing", async () => {
    const l = heldLeaf();
    const o = new OutpostOffer(l.leaf);
    open(o, A);
    l.choices.shift()?.give({ is: "coming", seconds: 0.001 });
    await settle();
    // Put away and another town's site opened before the retry is due.
    o.close();
    open(o, C);
    await Bun.sleep(5);
    expect(l.calls).toEqual(["choices 1", "choices 2"]);
  });

  test("an older ask answered after a newer one is nothing: the card shows the newest ask's word", async () => {
    const l = heldLeaf();
    const o = new OutpostOffer(l.leaf);
    open(o, C);
    // Asked again before the first answer came (an outpost given up): the price moved down.
    o.anew();
    const [older, newer] = [l.choices.shift(), l.choices.shift()];
    newer?.give(chosen(2, 50_000));
    await settle();
    older?.give(chosen(2, 150_000));
    await settle();
    expect(o.shown?.choices).toEqual(chosen(2, 50_000));
  });

  test("an answer for a card replaced is not taken by the new one", async () => {
    const l = heldLeaf();
    const o = new OutpostOffer(l.leaf);
    open(o, A);
    open(o, C);
    l.choices.shift()?.give(chosen(1));
    await settle();
    expect(o.shown?.choices).toBeNull();
    l.choices.shift()?.give(chosen(2));
    await settle();
    expect(o.shown?.choices).toEqual(chosen(2));
  });
});

describe("the table", () => {
  test("a take starts only from a card with nothing being taken", () => {
    for (const [phase, moves] of Object.entries(MOVES)) expect(moves.press[1] === "act").toBe(phase === "card");
  });
});

/** A small seeded generator, so a failing order can be run again. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1_103_515_245 + 12_345) % 2_147_483_648;
    return s / 2_147_483_648;
  };
}

/** A page timer kept by the stand-in clock: how long it was set for, what it runs, and whether it is still to run. */
interface Timer {
  readonly ms: number;
  readonly fn: () => void;
  live: boolean;
}

/** How long a retry waits in the random orders: Leaf working a town out, and making a site's land. */
const ASK_AGAIN = 7.25;
const TAKE_AGAIN = 9.75;

/** The page's clock stood in: timers kept until the test lets time pass (`pass` runs every one due); `from`, the first of this order's. */
const clock: { timers: Timer[]; from: number; real: { set: typeof setTimeout; clear: typeof clearTimeout } | null } = {
  timers: [],
  from: 0,
  real: null,
};
function standInClock(): void {
  clock.real = { set: globalThis.setTimeout, clear: globalThis.clearTimeout };
  clock.timers = [];
  Object.assign(globalThis, {
    setTimeout: (fn: () => void, ms = 0): number => clock.timers.push({ ms, fn, live: true }),
    clearTimeout: (id: number): void => {
      const t = clock.timers[id - 1];
      if (t !== undefined) t.live = false;
    },
  });
}
const pass = (): void => {
  for (const t of clock.timers.filter((x) => x.live)) {
    t.live = false;
    t.fn();
  }
};
/** This order's timers still to run that were set for so many seconds. */
const liveFor = (seconds: number): number =>
  clock.timers.slice(clock.from).filter((t) => t.live && t.ms === seconds * 1000).length;

describe("random orders", () => {
  beforeEach(() => {
    onPage();
    standInClock();
  });
  afterEach(() => {
    if (clock.real !== null) Object.assign(globalThis, { setTimeout: clock.real.set, clearTimeout: clock.real.clear });
  });

  test("the rules hold after every step of 150 orders of 40 steps", async () => {
    await orders(1, 150);
  });
});

/** Orders `from` to `to`, one after another. */
async function orders(from: number, to: number): Promise<void> {
  if (from > to) return;
  await anOrder(from);
  await orders(from + 1, to);
}

/** An ask of Leaf's as the stand-in heard it: its town, how it was answered, and how to answer it. */
interface Asked {
  readonly town: number;
  answer: OutpostChoices | null;
  readonly give: (c: OutpostChoices) => void;
}

/** What one order knows: every ask in turn, the asks made before the price last moved, the take, and words owed. */
interface Model {
  readonly asked: Asked[];
  movedAt: number;
  inFlight: number | null;
  takeAgain: boolean;
  takes: { site: number; give: (t: OutpostTaking) => void }[];
  word: { site: number; answer: OutpostTaking } | null;
}

/** One random order: the offer's rules checked after every step. */
async function anOrder(seed: number): Promise<void> {
  const r = seeded(seed);
  // An order before this one may have ended with a retry still to come: its offer is gone, and its timers are not this order's.
  clock.from = clock.timers.length;
  const m: Model = { asked: [], movedAt: 0, inFlight: null, takeAgain: false, takes: [], word: null };
  // Every ask is for the town of the card up as it is asked; a take only at the price its card shows, one at a time.
  const leaf: Outposts = {
    choices: (town) => {
      expect(offer.shown?.townNumber).toBe(town);
      return new Promise((give) => m.asked.push({ town, answer: null, give }));
    },
    take: (site, price) => {
      expect(m.takes.length).toBe(0);
      expect(m.inFlight === null || m.inFlight === site).toBe(true);
      if (m.inFlight === null) expect<number | null>(price).toBe(priceOf(offer));
      m.inFlight = site;
      m.takeAgain = false;
      return new Promise((give) => m.takes.push({ site, give }));
    },
    giveUp: async () => ({ is: "failed" }),
  };
  const offer = new OutpostOffer(leaf);
  await steps(offer, m, r, 40);
}

/** The price the card up shows, as Leaf last said it. */
const priceOf = (o: OutpostOffer): number | null => {
  const c = o.shown?.choices;
  return c?.is === "chosen" ? c.price : null;
};

/** `n` random steps, each checked. */
async function steps(o: OutpostOffer, m: Model, r: () => number, n: number): Promise<void> {
  if (n === 0) return;
  oneStep(o, m, r);
  await settle();
  held(o, m);
  await steps(o, m, r, n - 1);
}

/** One step: a site opened, the card put away, its button pressed, an outpost given up, Leaf answering, or time passing. */
function oneStep(o: OutpostOffer, m: Model, r: () => number): void {
  const pick = Math.floor(r() * 8);
  if (pick === 0) open(o, SITES[Math.floor(r() * SITES.length)] ?? A);
  else if (pick === 1) o.close();
  else if (pick === 2) void o.take();
  else if (pick === 3) pressTake();
  else if (pick === 4) givenUp(o, m);
  else if (pick === 5) answerChoices(m, r);
  else if (pick === 6) answerTake(m, r);
  else pass();
}

/** An outpost given up elsewhere: the price moved, so the card up asks again. */
function givenUp(o: OutpostOffer, m: Model): void {
  m.movedAt = m.asked.length;
  o.anew();
}

/** Leaf answers any ask still waiting, in any order: its sites at one price or another, still working, or failed. */
function answerChoices(m: Model, r: () => number): void {
  const waiting = m.asked.filter((a) => a.answer === null);
  const a = waiting[Math.floor(r() * waiting.length)];
  if (a === undefined) return;
  const k = r();
  const answer: OutpostChoices =
    k < 0.5
      ? chosen(a.town, k < 0.25 ? 50_000 : 150_000)
      : k < 0.8
        ? { is: "coming", seconds: ASK_AGAIN }
        : { is: "failed" };
  a.answer = answer;
  a.give(answer);
}

/** Leaf answers the take: still making the land, taken, or refused; a final answer moves the price and is owed in words. */
function answerTake(m: Model, r: () => number): void {
  const t = m.takes.shift();
  if (t === undefined) return;
  const k = r();
  if (k < 0.3) {
    m.takeAgain = true;
    return t.give({ is: "coming", seconds: TAKE_AGAIN });
  }
  const answer = k < 0.65 ? taken(t.site) : REFUSED;
  m.inFlight = null;
  m.movedAt = m.asked.length;
  m.word = { site: t.site, answer };
  t.give(answer);
}

/**
 * The rules after a step: the phase agrees with the card up and the take; the card shows only what its
 * newest ask said, and only an ask made since the price last moved, or nothing (or, while a retry
 * waits, the word it was retried on: Leaf still working the town out); the only timers live
 * are the newest ask's retry while Leaf is working its town out and the take's while it makes the
 * land; a take's answer is said.
 */
function held(o: OutpostOffer, m: Model): void {
  const p = o.phase;
  expect(p.startsWith("busy")).toBe(m.inFlight !== null);
  expect(p === "none" || p === "busy, no card").toBe(o.site === null);
  if (p === "busy") expect(o.site).toBe(m.inFlight);
  const newest = m.asked.at(-1);
  const shown = o.shown?.choices ?? null;
  // While a retry waits, the card still says Leaf is working the town out (that ask's word, nothing to buy).
  const retrying = newest?.answer === null && shown?.is === "coming" && m.asked.at(-2)?.answer === shown;
  if (shown !== null && !retrying) {
    expect<OutpostChoices | null>(shown).toBe(newest?.answer ?? null);
    expect(m.asked.length - 1).toBeGreaterThanOrEqual(m.movedAt);
  }
  expect(liveFor(ASK_AGAIN)).toBe(o.site !== null && newest?.answer?.is === "coming" ? 1 : 0);
  expect(liveFor(TAKE_AGAIN)).toBe(m.takeAgain ? 1 : 0);
  saidOnce(o, m);
}

/** A take's final answer, said under its own card's button or in the feed. */
function saidOnce(o: OutpostOffer, m: Model): void {
  const word = m.word;
  if (word === null) return;
  m.word = null;
  const town = SITES.find((s) => s.site === word.site)?.town;
  if (word.answer.is === "taken") expect(lastFed()).toBe(`An outpost in ${town} is yours.`);
  else if (o.site === word.site) expect(o.shown?.said).toBe("Somebody has taken that site.");
  else expect(lastFed()).toBe(`A site in ${town} was not taken. Somebody has taken that site.`);
}
