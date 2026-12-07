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
const A: Site = { site: 91, town: "Broadfield", townNumber: 1, things: ["ore", "crystal"], tiles: null };
const B: Site = { site: 92, town: "Broadfield", townNumber: 1, things: ["ore", "crystal"], tiles: null };
const C: Site = { site: 93, town: "Kettle Ford", townNumber: 2, things: ["ore", "crystal"], tiles: null };
const SITES: readonly Site[] = [A, B, C];

/** Leaf's word on a town: every site free, at 50,000 unless said. */
const chosen = (town: number, price = 50_000): OutpostChoices => ({
  is: "chosen",
  town,
  sites: SITES.map((s) => ({ site: s.site, free: true, yours: false })),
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
    expect(o.phase).toBe("taking");
    // The sign pressed again: its card again, saying it is being taken; pressed, nothing more is sent.
    await opened(o, l, A);
    expect(o.phase).toBe("taking");
    expect(o.shown?.taking?.site).toBe(91);
    pressTake();
    void o.take();
    // Another site's card: not offered while the take waits.
    await opened(o, l, B);
    pressTake();
    void o.take();
    expect(o.phase).toBe("taking, another card");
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
    expect(o.phase).toBe("taking, no card");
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
    for (const [phase, moves] of Object.entries(MOVES)) expect(moves.press[1] === "take").toBe(phase === "card");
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

describe("random orders", () => {
  beforeEach(onPage);

  test("the rules hold after every step of 120 orders of 30 steps", async () => {
    await orders(1, 120);
  });
});

/** Orders `from` to `to`, one after another. */
async function orders(from: number, to: number): Promise<void> {
  if (from > to) return;
  await anOrder(from);
  await orders(from + 1, to);
}

/** One random order: the offer's rules checked after every step. */
async function anOrder(seed: number): Promise<void> {
  const r = seeded(seed);
  const l = heldLeaf();
  const inFlight: { site: number | null } = { site: null };
  // Every ask is for the town of the card up as it is asked; a second take never starts while one waits.
  const leaf: Outposts = {
    choices: (town) => {
      expect(offer.shown?.townNumber).toBe(town);
      return l.leaf.choices(town);
    },
    take: (site, price) => {
      expect(inFlight.site === null || inFlight.site === site).toBe(true);
      expect(l.takes.length).toBe(0);
      inFlight.site = site;
      return l.leaf.take(site, price);
    },
    giveUp: (site) => l.leaf.giveUp(site),
  };
  const offer = new OutpostOffer(leaf);
  await steps(offer, l, inFlight, r, 30);
}

/** `n` random steps, each checked. */
async function steps(
  o: OutpostOffer,
  l: ReturnType<typeof heldLeaf>,
  inFlight: { site: number | null },
  r: () => number,
  n: number,
): Promise<void> {
  if (n === 0) return;
  await oneStep(o, l, inFlight, r);
  await settle();
  held(o, inFlight);
  await steps(o, l, inFlight, r, n - 1);
}

async function oneStep(
  o: OutpostOffer,
  l: ReturnType<typeof heldLeaf>,
  inFlight: { site: number | null },
  r: () => number,
): Promise<void> {
  const pick = Math.floor(r() * 6);
  if (pick === 0) open(o, SITES[Math.floor(r() * SITES.length)] ?? A);
  else if (pick === 1) o.close();
  else if (pick === 2) void o.take();
  else if (pick === 3) answerChoices(l, r);
  else if (pick === 4) answerTake(l, inFlight, r);
  else await Bun.sleep(1);
}

function answerChoices(l: ReturnType<typeof heldLeaf>, r: () => number): void {
  const c = l.choices.shift();
  if (c === undefined) return;
  const k = r();
  c.give(k < 0.5 ? chosen(c.town) : k < 0.8 ? { is: "coming", seconds: 0 } : { is: "failed" });
}

/** Leaf answers the take; a final answer is said in the feed, or under its own card's button. */
function answerTake(l: ReturnType<typeof heldLeaf>, inFlight: { site: number | null }, r: () => number): void {
  const t = l.takes.shift();
  if (t === undefined) return;
  const k = r();
  if (k < 0.3) return t.give({ is: "coming", seconds: 0 });
  const answer = k < 0.65 ? taken(t.site) : REFUSED;
  t.give(answer);
  inFlight.site = null;
  pendingWord.push({ site: t.site, answer });
}

/** A final answer given, to be found said after the step settles. */
const pendingWord: { site: number; answer: OutpostTaking }[] = [];

/** The rules: the phase agrees with the card up and the take; a card shows only its own town's word; no word lost. */
function held(o: OutpostOffer, inFlight: { site: number | null }): void {
  const p = o.phase;
  expect(p.startsWith("taking")).toBe(inFlight.site !== null);
  expect(p === "none" || p === "taking, no card").toBe(o.site === null);
  if (p === "taking") expect(o.site).toBe(inFlight.site);
  const shown = o.shown;
  if (shown?.choices?.is === "chosen") expect(shown.choices.town).toBe(shown.townNumber);
  const word = pendingWord.shift();
  if (word === undefined) return;
  // A take answered: no card keeps a live button over a price asked before it.
  if (o.site !== null) expect(o.shown?.choices).toBeNull();
  const town = SITES.find((s) => s.site === word.site)?.town;
  if (word.answer.is === "taken") expect(lastFed()).toBe(`An outpost in ${town} is yours.`);
  else if (o.site === word.site) expect(o.shown?.said).toBe("Somebody has taken that site.");
  else expect(lastFed()).toBe(`A site in ${town} was not taken. Somebody has taken that site.`);
}
