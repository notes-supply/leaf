import { expect, test } from "bun:test";

import { type Ctx, isRefused } from "@sequoia-leaf/core";
import { bannersIn, makePeople } from "@sequoia-leaf/figures/people.ts";
import { pressedTwice } from "@sequoia-leaf/kit/dom.ts";
import type { Answer } from "@sequoia-leaf/kit/net.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { press } from "@sequoia-leaf/kit/standin.ts";
import {
  type Banner,
  BANNERS,
  draw,
  EARLIER,
  headliner,
  prizesOf,
  PULLS,
  type PullsView,
  type Rarity,
  RATES,
} from "@sequoia-leaf/pulls";
import type { BannerPerson } from "@sequoia-leaf/pulls/wire.ts";
import { catalogAt, catalogOf } from "@sequoia-leaf/raid/content/catalog.ts";
import { ALL_OPEN, CLOSES, eraAt, RELEASES } from "@sequoia-leaf/raid/content/releases.ts";
import { CAT } from "@sequoia-leaf/raid/testkit.ts";

import {
  askAgain,
  asksNow,
  bannerLine,
  bookCount,
  cannotPull,
  chances,
  clearing,
  closesOn,
  firstPool,
  GROVE,
  groveState,
  nextFree,
  offers,
  onward,
  owedLine,
  past,
  percent,
  pityHint,
  pityLine,
  poolStill,
  prizeBook,
  prizeName,
  pullSpend,
  RARITY_NAMES,
  revealOf,
  rules,
  seedsOf,
  SHARED,
  showing,
  showings,
  takesCommand,
  ticked,
  timeline,
  viewKey,
} from "./pulls.ts";

const banner: Banner = BANNERS[0] ?? {
  id: "banner-1",
  opens: "base",
  from: 0,
  until: 0,
  headliner: "banner-1",
  look: "skin",
  shows: "name",
  featured: [],
};
/** Wednesday 25 November 2026, 12:00 UTC: banner-1 is open, and its era; what its pools give then. */
const T0 = Date.UTC(2026, 10, 25, 12);
const ERA = eraAt(T0);
const GROVE_PRIZES = prizesOf(catalogAt(ERA), "grove");
const BANNER_PRIZES = prizesOf(catalogAt(ERA), banner.id);
/** A banner with a made-up headliner, and the same banner with nobody yet. */
const WITH: BannerPerson[] = [{ ...banner, headliner: { id: "mossback", name: "Mossback" }, called: [] }];
const WITHOUT: BannerPerson[] = [{ ...banner, headliner: null, called: [] }];

test("what a reveal says of a prize: its name, whether it is new, and the Seeds it gave; never how a 50/50 fell", () => {
  expect(
    revealOf(CAT, { t: "pull", prize: "figure:greg", rarity: "Treant", have: 1, top: 34, fifty: "lost" }, WITH),
  ).toEqual({
    name: "Greg",
    rarity: "Treant",
    have: "New",
    owned: false,
    seeds: `+${RATES.seeds.top} Seeds`,
  });
  const again = revealOf(CAT, { t: "pull", prize: "figure:crab7", rarity: "Leafkin", have: 3 }, WITH);
  expect([again.have, again.owned, again.seeds]).toEqual(["You have 3", true, "+1 Seed"]);
  const bought = revealOf(CAT, { t: "exchange", prize: "figure:heron", rarity: "Dryad", have: 1 }, WITH);
  expect([bought.name, bought.seeds]).toEqual(["Reed", null]);
  const person = revealOf(
    CAT,
    { t: "pull", prize: headliner(banner.id), rarity: "Yggdrasil", have: 1, fifty: "owed" },
    WITH,
  );
  expect(person).toEqual({ name: "Mossback", rarity: "Yggdrasil", have: "New", owned: false, seeds: "+20 Seeds" });
  expect(seedsOf([{ t: "pull", prize: "figure:crab7", rarity: "Leafkin", have: 1 }])).toBe("+1 Seed");
});

test("every prize in the pools, and every prize of earlier pulls, has a name", () => {
  const earlier = Object.values(EARLIER).flat();
  for (const prize of [...RARITY_NAMES.flatMap((r) => BANNER_PRIZES[r]), ...earlier])
    expect(prizeName(CAT, prize, WITH)).not.toBe(prize.split(":")[1] ?? "");
  expect([prizeName(CAT, "thing:plank-path", WITH), prizeName(CAT, "look:gingham", WITH)]).toEqual([
    "Plank path",
    "Picnic gingham",
  ]);
});

test("the pity line counts towards the pull that is certain, and a lost 50/50 names who is next", () => {
  expect(pityLine({ top: 34 })).toBe(`34 of ${RATES.top.certainAt}`);
  expect(owedLine({ owed: true }, "Mossback")).toBe("The next top prize here is Mossback");
  expect(owedLine({ owed: false }, "Mossback")).toBeNull();
  // With other banners open, the guarantee is paid by whichever banner the next top prize comes on.
  expect(owedLine({ owed: true }, "Yule", true)).toBe(
    "The next top prize here is Yule. On another banner, it is that banner's top prize.",
  );
  expect(owedLine({ owed: false }, "Yule", true)).toBeNull();
  expect(SHARED).toBe("Counted across all banners");
});

test("beside the count, a few words say what it means in the pool on show, every number from RATES", () => {
  const always = `Pull ${RATES.top.certainAt} is always a top prize.`;
  expect(pityHint({ name: "Mossback" }, true)).toBe(
    `${always} Here ${percent(RATES.top.headliner)} of them are Mossback; after a Treant, the next one is.`,
  );
  // The always-open pool has no headliner: beside an open banner it says banners count apart, and alone just the pull.
  expect(pityHint(null, true)).toBe(`${always} Banners keep their own count.`);
  expect(pityHint(null, false)).toBe(always);
  expect(pityHint({ name: "Mossback" }, true)).toBe(
    "Pull 80 is always a top prize. Here 50% of them are Mossback; after a Treant, the next one is.",
  );
});

test("a banner is shown only while Leaf's view has it open, a member's once Leaf has said who it is", () => {
  const open = { open: [{ id: banner.id, until: banner.until }], era: CAT.era };
  expect(showing(open, WITH, BANNERS)).toEqual({
    id: banner.id,
    until: banner.until,
    name: "Mossback",
    title: "Mossback",
    person: { id: "mossback", name: "Mossback" },
    headliner: banner.headliner,
  });
  expect(showing(open, WITHOUT, BANNERS)).toBeNull();
  expect(showing({ open: [], era: CAT.era }, WITH, BANNERS)).toBeNull();
  expect(bannerLine(showings(open, WITH, BANNERS), "UTC")).toBe("Mossback's banner is open until 8 December, 00:00.");
  expect(bannerLine([], "UTC")).toBeNull();
});

test("a banner whose headliner the set draws is shown at once: nobody has to be its headliner", () => {
  const penguins = {
    id: "made-up",
    opens: "groot",
    from: 0,
    until: banner.until,
    headliner: "greg",
    look: "set",
    shows: "name",
    featured: [],
  } as const;
  const open = { open: [{ id: penguins.id, until: penguins.until }], era: CAT.era };
  // Leaf's people name nobody for it; the set's own figure is the headliner, by its own name.
  const people: BannerPerson[] = [{ id: penguins.id, from: 0, until: penguins.until, headliner: null, called: [] }];
  expect(showing(open, people, [penguins])).toEqual({
    id: penguins.id,
    until: penguins.until,
    name: "Greg",
    title: "Greg",
    person: null,
    headliner: "greg",
  });
  // A member's banner still waits for Leaf to say who.
  expect(showing(open, people, [{ ...penguins, look: "skin" }])).toBeNull();
});

test("a banner that shows its headliner by a title is called by its own name, the headliner by the rules', and the member only lends a skin", () => {
  const night = { ...banner, id: "a-title-banner", name: "A Night Of It", shows: "title" } as const;
  const open = { open: [{ id: night.id, until: night.until }], era: CAT.era };
  const lent: BannerPerson = { ...night, headliner: { id: "mossback", name: "Mossback" }, called: [] };
  const shown = showing(open, [lent], [night]);
  expect([shown?.title, shown?.name, shown?.person?.id]).toEqual(["A Night Of It", "A guild member", "mossback"]);
  expect(bannerLine(showings(open, [lent], [night]), "UTC")).toBe("A Night Of It is open until 8 December, 00:00.");
  // Until Leaf says whose skin it is, it waits, as any member's banner does.
  expect(showing(open, [{ ...lent, headliner: null }], [night])).toBeNull();
});

test("the chances shown are what RATES makes of a pull with no guarantee near", () => {
  for (const inBanner of [false, true]) {
    const shown = chances(inBanner);
    expect(RARITY_NAMES.reduce((sum, r) => sum + shown[r], 0)).toBeCloseTo(1, 12);
    expect(shown.Treant + shown.Yggdrasil).toBeCloseTo(RATES.top.chance, 12);
    expect(shown.Dryad / shown.Druid).toBeCloseTo(RATES.mid.Dryad / RATES.mid.Druid, 12);
    expect(shown.Leafkin / shown.Sprite).toBeCloseTo(RATES.filler.Leafkin / RATES.filler.Sprite, 12);
    // Drawn many times from counters at nothing, each rarity comes as often as the page says.
    const drawn: Partial<Record<Rarity, number>> = {};
    const n = 300_000;
    const stream = { rng: 20_261_122 };
    for (let i = 0; i < n; i++) {
      const { rarity } = draw({ top: 0, mid: 0, owed: false }, inBanner ? BANNER_PRIZES : GROVE_PRIZES, stream);
      drawn[rarity] = (drawn[rarity] ?? 0) + 1;
    }
    for (const r of RARITY_NAMES) expect(Math.abs((drawn[r] ?? 0) / n - shown[r])).toBeLessThan(0.004);
  }
  expect(chances(false).Yggdrasil).toBe(0);
  expect([percent(0.008), percent(0.05952), percent(0.5)]).toEqual(["0.8%", "5.952%", "50%"]);
});

test("the rules are written from RATES", () => {
  expect(rules("Mossback")).toEqual([
    "Top prize (Treant or Yggdrasil): 0.8% a pull. From pull 66 since the last top prize, 6.613 percentage points more each pull: 7.413% on pull 66. Pull 80 is always a top prize.",
    "Here a top prize is Mossback or a Treant, 50% each. After a Treant, the next top prize here is Mossback.",
    "Dryad or Druid: 6% of the pulls that are not a top prize, so 5.952% a pull while a top prize is 0.8%. At least 1 pull in every 10 is Dryad or better.",
    "Seeds: 1 for Leafkin, Sapling or Sprite, 5 for Dryad or Druid, 20 for a top prize.",
    "Free pull: 1 every 24 hours. Up to 7 wait.",
    "Pity is your count towards a top prize. Every banner adds to the same one count, and it carries on to later banners.",
    "Lost the 50/50 to a Treant? Your next top prize on any banner, open now or later, is that banner's headliner.",
    "The always-open pool keeps its own count. Pulls there do not count for banners, and banner pulls do not count there.",
  ]);
  expect(rules(null)).toHaveLength(6);
  expect(rules(null)[0]).toStartWith("Top prize (Treant): ");
  // The always-open pool has no 50/50, and its count is its own.
  expect(rules(null).slice(-2)).toEqual([
    "Pity is your count towards a top prize. This pool keeps its own count, apart from the banners.",
    "There is no 50/50 here: every top prize is a Treant.",
  ]);
  // The words players use are each said once, for a banner and for the always-open pool.
  for (const said of [rules("Mossback"), rules(null)])
    for (const word of [/\bPity\b/gi, /50\/50/g]) expect(said.join(" ").match(word)).toHaveLength(1);
  // A banner with featured figures says their odds as the draw makes them: half featured, half the rest.
  expect(rules("Mossback", ["Leafkin", "Sprite"])[2]).toBe(
    "Featured: 50% of the Leafkin or Sprite drawn here are featured figures, and 50% are the other figures of that rarity, each as likely as the others in its half.",
  );
});

/** The numbers in a line, in order, a percentage as a share. */
const numbers = (line: string): number[] =>
  [...line.matchAll(/(\d+(?:\.\d+)?)(%| percentage points)?/g)].map(([, n = "", pc]) => Number(n) / (pc ? 100 : 1));

test("the rules' numbers are what a million seeded pulls in a banner do", () => {
  const [topLine = "", fiftyLine = "", midLine = ""] = rules("Mossback");
  const [base = 0, rampFrom = 0, rise = 0, first = 0, , certainAt = 0] = numbers(topLine);
  const [fifty = 0] = numbers(fiftyLine);
  const [midShare = 0, midAtStart = 0, , , midEvery = 0] = numbers(midLine);

  const c = { top: 0, mid: 0, owed: false };
  const stream = { rng: 20_261_122 };
  /** Pulls and top prizes by the pull since the last top prize; mid-tier among pulls not top; the 50/50s. */
  const tries = new Map<number, [number, number]>();
  const mids = { rolled: 0, won: 0, early: 0, earlyWon: 0 };
  const fifties = { free: 0, won: 0, owed: 0, owedWon: 0 };
  let longest = 0;
  for (let i = 0; i < 1_000_000; i++) {
    const at = c.top + 1;
    const certainMid = c.mid + 1 >= midEvery;
    const owed = c.owed;
    const { rarity } = draw(c, BANNER_PRIZES, stream);
    const top = rarity === "Treant" || rarity === "Yggdrasil";
    const [n = 0, won = 0] = tries.get(at) ?? [];
    tries.set(at, [n + 1, won + (top ? 1 : 0)]);
    if (top) {
      if (owed) fifties.owed++;
      else fifties.free++;
      if (rarity === "Yggdrasil") {
        if (owed) fifties.owedWon++;
        else fifties.won++;
      }
    } else if (!certainMid) {
      const mid = rarity === "Dryad" || rarity === "Druid";
      mids.rolled++;
      mids.won += mid ? 1 : 0;
    }
    if (at < rampFrom && !certainMid) {
      mids.early++;
      mids.earlyWon += rarity === "Dryad" || rarity === "Druid" ? 1 : 0;
    }
    longest = Math.max(longest, c.mid);
  }
  const share = (at: number): number => {
    const [n = 0, won = 0] = tries.get(at) ?? [];
    return won / n;
  };
  let before = [0, 0];
  for (let at = 1; at < rampFrom; at++) before = before.map((v, k) => v + (tries.get(at)?.[k] ?? 0));
  expect(Math.abs((before[1] ?? 0) / (before[0] ?? 1) - base)).toBeLessThan(0.0005);
  expect(Math.abs(share(rampFrom) - first)).toBeLessThan(0.01);
  expect(Math.abs(share(rampFrom + 1) - (first + rise))).toBeLessThan(0.015);
  // So few pulls get that far that it is drawn on its own.
  for (let i = 0; i < 1000; i++)
    expect(draw({ top: certainAt - 1, mid: 0, owed: false }, GROVE_PRIZES, stream).rarity).toBe("Treant");
  expect(tries.has(certainAt + 1)).toBe(false);
  expect(Math.abs(fifties.won / fifties.free - fifty)).toBeLessThan(0.02);
  expect(fifties.owedWon).toBe(fifties.owed);
  expect(Math.abs(mids.won / mids.rolled - midShare)).toBeLessThan(0.002);
  expect(Math.abs(mids.earlyWon / mids.early - midAtStart)).toBeLessThan(0.002);
  expect(longest).toBeLessThan(midEvery);
});

test("a pull or an exchange is taken only at the banner and at a ceremony's end", () => {
  const at = { leaving: false, sent: false, dark: 0, end: null, t: 0 };
  const states = [
    groveState({ ...at, dark: 0.4 }),
    groveState(at),
    groveState({ ...at, sent: true }),
    groveState({ ...at, end: 9, t: 0.2 }),
    groveState({ ...at, end: 9, t: 9 }),
    groveState({ ...at, end: 9, t: 9, sent: true }),
    groveState({ ...at, leaving: true, dark: 0.4 }),
  ];
  expect(states).toEqual(["arriving", "banner", "sent", "ceremony", "end", "sent", "leaving"]);
  expect(states.filter(takesCommand)).toEqual(["banner", "end"]);
});

test("a ceremony's clock stops at each mid-tier and top prize among several, once its reveal is done, and at no filler", () => {
  const line = timeline(["filler", "mid", "filler", "top"], 2.6);
  expect(line.starts.map((s) => Number(s.toFixed(3)))).toEqual([2.6, 3.9, 5.8, 7.1]);
  expect(line.end).toBeCloseTo(10.5, 9);
  // The last frame of the second and the fourth reveals, and nowhere else.
  expect(line.waits.map((w) => Number((w + 1 / 60).toFixed(3)))).toEqual([5.8, 10.5]);

  /** Where the clock stands after `seconds` of frames from `t`, and how long it stood still. */
  const run = (t: number, seconds: number): [number, number] => {
    let stood = 0;
    for (let n = 0; n < seconds * 30; n++) {
      const to = ticked(line, t, 1 / 30);
      stood += t + 1 / 30 - to;
      t = to;
    }
    return [t, stood];
  };
  const [first = 0, last = 0] = line.waits;
  // The filler goes on by itself; the mid-tier prize is not left, however long nobody presses.
  const [t, stood] = run(0, 60);
  expect(t).toBe(first);
  expect(stood).toBeCloseTo(60 - first, 6);
  // Going on is to the next prize, which goes on by itself to the top prize, and waits there.
  expect(onward(line, first)).toBe(line.starts[2] ?? 0);
  expect(run(onward(line, first), 60)[0]).toBe(last);
  // Going on from the last wait is the end, and the end's clock runs.
  expect(onward(line, last)).toBe(line.end);
  expect(run(line.end, 2)[0]).toBeCloseTo(line.end + 2, 6);
  // Skip pressed goes on from wherever the clock is, past the tell first; held, it puts the clock at the end, past every wait.
  expect([onward(line, 0), onward(line, 2.6), onward(line, 4)]).toEqual(line.starts.slice(0, 3));
  expect(line.waits.every((w) => w < line.end)).toBe(true);
});

test("one prize alone stays on show as it did, and ten fillers never wait", () => {
  expect(timeline(["top"], 2.6).waits).toEqual([]);
  expect(timeline(["mid"], 0).waits).toEqual([]);
  expect(
    timeline(
      Array.from({ length: 10 }, () => "filler" as const),
      2.6,
    ).waits,
  ).toEqual([]);
  expect(ticked(timeline(["top"], 2.6), 5.99, 0.05)).toBeCloseTo(6.04, 9);
});

const redraw = (): void => undefined;
test("a pull asked for in one pool is not confirmed by pressing it in another", () => {
  const grove = scope();
  const pressed = (pool: string, n: 1 | 10): boolean => {
    press();
    return pressedTwice(grove, pullSpend(pool, n), redraw);
  };
  expect(pressed(banner.id, 10)).toBe(false);
  expect(pressed("grove", 10)).toBe(false);
  expect(pressed("grove", 1)).toBe(false);
  expect(pressed("grove", 1)).toBe(true);
});

test("a pull that cannot be paid for says why, in the kit's words for closed Leaf or for too little", () => {
  const shut = "Leaf spending opens after the play-test.";
  expect(cannotPull(1, 0, false, shut)).toBe(shut);
  expect(cannotPull(10, 10 * RATES.leaf - 1, true, shut)).toBe("Not enough Leaf.");
  expect(cannotPull(10, 10 * RATES.leaf, true, shut)).toBeNull();
});

test("the next free pull is said until the most are waiting", () => {
  const next = Date.UTC(2026, 10, 26, 14, 5);
  expect(nextFree({ waiting: 0, next }, "UTC")).toBe("Next free pull: 26 November, 14:05");
  expect(nextFree({ waiting: RATES.free.most, next }, "UTC")).toBeNull();
});

test("Seeds buy a mid-tier figure the player does not have, and the history is newest first, earlier prizes in it", () => {
  // A mid-tier look of earlier pulls is held, and is not among what Seeds buy.
  const list = offers({ have: { "figure:badger": 1, "look:baize": 1 }, seeds: RATES.exchange.Dryad, era: ERA });
  expect(list.map((o) => o.prize)).toEqual([
    "figure:badger",
    "figure:fogowl",
    "figure:heron",
    "figure:crab40",
    "figure:apothecary",
  ]);
  expect(list.find((o) => o.prize === "figure:badger")).toMatchObject({
    owned: true,
    enough: true,
    price: RATES.exchange.Dryad,
  });
  expect(list.find((o) => o.rarity === "Druid")).toMatchObject({
    owned: false,
    enough: false,
    price: RATES.exchange.Druid,
  });

  const at = Date.UTC(2026, 10, 25, 12);
  const rows = past(
    [
      { prize: "thing:pinecone", pool: "grove", at, top: 3 },
      { prize: "thing:fountain", pool: banner.id, at: at + 60_000, top: 34 },
      { prize: "figure:moth", pool: "grove", at: at + 120_000, top: 4 },
    ],
    WITH,
    "UTC",
  );
  expect(rows).toEqual([
    { prize: "figure:moth", rarity: "Leafkin", pool: "Evergreen", when: "25 November, 12:02", top: null },
    {
      prize: "thing:fountain",
      rarity: "Treant",
      pool: "Mossback",
      when: "25 November, 12:01",
      top: `34 of ${RATES.top.certainAt}`,
    },
    { prize: "thing:pinecone", rarity: "Leafkin", pool: "Evergreen", when: "25 November, 12:00", top: null },
  ]);
});

/** Leaf's word on a pull at a moment. */
const ctxAt = (now: number, seed = 1): Ctx => ({
  now,
  player: { id: "mossback", guest: false },
  seed,
  room: 0,
  awards: [],
  postcards: {},
});
/** Every prize Leaf draws from a pool at a moment, over many ten-pulls that each start certain of a top-tier prize. */
function drawnAt(pool: string, now: number): string[] {
  const drawn = new Set<string>();
  const certain = { top: RATES.top.certainAt - 1, mid: 0, owed: false };
  for (let seed = 1; seed <= 300; seed++) {
    const state = { ...PULLS.create(ctxAt(now, seed)), counters: { grove: certain, banner: certain } };
    const answer = PULLS.apply(state, { do: "pull", pool, n: 10, with: "leaf", era: eraAt(now) }, ctxAt(now, seed));
    if (isRefused(answer)) throw new Error(`${pool} refused at ${now}: ${answer.refused}`);
    for (const note of answer.notes) drawn.add(note.prize);
  }
  return [...drawn].toSorted();
}

test("the prize book lists what Leaf draws from each pool open, and counts that, a millisecond before each release and at it", () => {
  for (const release of RELEASES.filter((r) => r.at > 0)) {
    for (const now of [release.at - 1, release.at]) {
      const view = PULLS.view(PULLS.create(ctxAt(now)), ctxAt(now));
      for (const pool of [GROVE, ...view.open.map((b) => b.id)]) {
        const listed = prizeBook(view, pool).flatMap(([, list]) => list);
        expect([pool, now, ...listed.toSorted()]).toEqual([pool, now, ...drawnAt(pool, now)]);
      }
    }
  }
});

test("a view of a new era draws the Grove's words again, and the page asks Leaf for one when a release is due", () => {
  const opens = ALL_OPEN;
  const view = PULLS.view(PULLS.create(ctxAt(opens - 1)), ctxAt(opens - 1));
  const later = PULLS.view(PULLS.create(ctxAt(opens - 1)), ctxAt(opens));
  expect(viewKey({ ...view, open: later.open })).not.toBe(viewKey({ ...later }));
  expect(viewKey(view)).toBe(viewKey({ ...view }));
  // By the page's clock a release is due: Leaf is asked, and only its answer says what is open.
  expect(askAgain({ ...view, free: { waiting: 1, next: Infinity } }, opens - 1)).toBe(false);
  expect(askAgain({ ...view, free: { waiting: 1, next: Infinity } }, opens)).toBe(true);
});

test("an open Grove crossing the moment the three banners open shows them all once Leaf's next answer opens them, the Commodore once Leaf names him, with no reload", async () => {
  const opens = ALL_OPEN;
  const answers: ((a: Answer) => void)[] = [];
  /** The page's clock, for the store's minute's wait. */
  let clock = opens;
  const store = makePeople(
    () => new Promise<Answer>((done) => answers.push(done)),
    () => clock,
  );
  const answer = async (banners: object[]): Promise<void> => {
    answers.shift()?.({ status: 200, body: { banners } });
    await Bun.sleep(0);
  };
  const moss = { id: "banner-1", headliner: { id: "mossback", name: "Mossback" } };
  // What the Grove does with each of Leaf's answers: tells the page's store the banners its era has open.
  const answered = (now: number): PullsView => {
    const view = PULLS.view(PULLS.create(ctxAt(opens - 60_000)), ctxAt(now));
    store.see(bannersIn(catalogOf(view)));
    return view;
  };
  const eve = answered(opens - 1);
  await answer([moss]);
  expect(showings(eve, store.people(), BANNERS).map((b) => b.id)).toEqual(["banner-1"]);
  // The idle tab's next answer is after midnight: the store asks Leaf at once.
  const view = answered(opens);
  expect(answers).toHaveLength(1);
  // Leaf has no row for Groot Night yet: the set's two are shown at once, and the Commodore waits.
  await answer([moss, { id: "groot-night", headliner: null }]);
  expect(showings(view, store.people(), BANNERS).map((b) => b.id)).toEqual([
    "banner-1",
    "penguin-month",
    "up-the-tree",
  ]);
  // The next view within the minute asks nothing; the first a minute on asks again, and Leaf names him: he is
  // shown, in his place by his closing day.
  store.see(bannersIn(catalogOf(view)));
  expect(answers).toHaveLength(0);
  clock = opens + 60_000;
  store.see(bannersIn(catalogOf(view)));
  expect(answers).toHaveLength(1);
  await answer([moss, { id: "groot-night", headliner: { id: "p-gaz", name: "Gazzy" } }]);
  expect(showings(view, store.people(), BANNERS).map((b) => [b.id, b.name, b.title])).toEqual([
    ["banner-1", "Mossback", "Mossback"],
    ["groot-night", "Commodore", "Groot Night"],
    ["penguin-month", "Yule", "Penguin Month"],
    ["up-the-tree", "Leetanns", "Up The Tree"],
  ]);
});

test("the clearing: the always-open pool's first three Treants on their stands, or a banner's own headliner the set draws", () => {
  const view = PULLS.view(PULLS.create(ctxAt(ALL_OPEN)), ctxAt(ALL_OPEN));
  // From the opening the grove gives six Treants, Seqwawa, Crab #8 and Unc with them; three stand, and the prize book counts all six.
  expect(prizeBook(view, GROVE).find(([rarity]) => rarity === "Treant")?.[1]).toHaveLength(6);
  expect(clearing(view, null)).toHaveLength(3);
  const book = prizeBook(view, GROVE);
  expect(bookCount({ have: { "figure:seqwawa": 1, "figure:greg": 2, "look:baize": 1 } }, book)).toBe(
    `Yours: 2 of ${book.flatMap(([, list]) => list).length}`,
  );
  const shown = showing({ open: [{ id: banner.id, until: banner.until }], era: CAT.era }, WITH, BANNERS);
  expect(clearing(view, shown)).toHaveLength(3);
  // Penguin Month's and Up The Tree's own headliners, which the set draws, stand alone on theirs.
  const all = showings(view, WITH, BANNERS);
  expect(["penguin-month", "up-the-tree"].map((id) => clearing(view, all.find((b) => b.id === id) ?? null))).toEqual([
    [headliner("penguin-month")],
    [headliner("up-the-tree")],
  ]);
});

/** Leaf's view of a player's pulls at a moment, and the people of every member's banner named. */
const viewAt = (now: number): PullsView => PULLS.view(PULLS.create(ctxAt(now)), ctxAt(now));
const NAMED: BannerPerson[] = [
  ...WITH,
  { ...banner, id: "groot-night", headliner: { id: "p-gaz", name: "Gazzy" }, called: [] },
];

test("with several banners open the chooser lists each the page can show, the one closing soonest first, with its closing day; the Grove opens on it", () => {
  const all = showings(viewAt(ALL_OPEN), NAMED, BANNERS);
  expect(all.map((b) => [b.id, b.title, closesOn(b.until, "UTC")])).toEqual([
    ["banner-1", "Mossback", "Until 8 Dec"],
    ["groot-night", "Groot Night", "Until 22 Dec"],
    ["penguin-month", "Penguin Month", "Until 5 Jan"],
    ["up-the-tree", "Up The Tree", "Until 19 Jan"],
  ]);
  expect(firstPool(all)).toBe("banner-1");
  // Without gaz's or the Commodore's member named, those two wait, and the Grove opens on the first it can show.
  const set = showings(viewAt(ALL_OPEN), WITHOUT, BANNERS);
  expect([set.map((b) => b.id), firstPool(set)]).toEqual([["penguin-month", "up-the-tree"], "penguin-month"]);
  expect(firstPool([])).toBe(GROVE);
  // One closing soonest goes first, however the rows are listed.
  expect(showings(viewAt(ALL_OPEN), NAMED, BANNERS.toReversed()).map((b) => b.id)).toEqual(all.map((b) => b.id));
});

test("the pool on show stays while it can be shown, and a banner that closes gives way to the always-open pool", () => {
  const before = showings(viewAt(CLOSES["banner-1"] - 1), NAMED, BANNERS);
  const after = showings(viewAt(CLOSES["banner-1"]), NAMED, BANNERS);
  expect([poolStill("penguin-month", before), poolStill("penguin-month", after)]).toEqual([
    "penguin-month",
    "penguin-month",
  ]);
  expect([poolStill("banner-1", before), poolStill("banner-1", after), poolStill(GROVE, after)]).toEqual([
    "banner-1",
    GROVE,
    GROVE,
  ]);
  // The pull command goes only for the pool its button was drawn for: a paid pull asked in one is not confirmed in another.
  expect(pullSpend("banner-1", 10)).not.toEqual(pullSpend("groot-night", 10));
});

/** The town's card at a moment, with every member's banner named. */
const cardAt = (now: number) => bannerLine(showings(viewAt(now), NAMED, BANNERS), "UTC");

test("the town's card names the banner closing soonest, says how many more are open, and follows each close", () => {
  const card = cardAt;
  expect(card(ALL_OPEN - 1)).toBe("Mossback's banner is open until 8 December, 00:00.");
  expect(card(ALL_OPEN)).toBe("Mossback's banner is open until 8 December, 00:00. 3 more banners are open too.");
  expect(card(CLOSES["banner-1"])).toBe("Groot Night is open until 22 December, 00:00. 2 more banners are open too.");
  expect(card(CLOSES["groot-night"])).toBe("Penguin Month is open until 5 January, 00:00. 1 more banner is open too.");
  expect(card(CLOSES["penguin-month"])).toBe("Up The Tree is open until 19 January, 00:00.");
  expect(card(CLOSES["up-the-tree"])).toBeNull();
});

test("a town left open across a banner's closing asks Leaf again once it is due, and then says the next", () => {
  const ends = banner.until;
  const state = PULLS.create(ctxAt(ends - 120_000));
  const before = PULLS.view(state, ctxAt(ends - 120_000));
  const card = (v: typeof before) => bannerLine(showings(v, WITH, BANNERS), "UTC");
  expect(card(before)).toBe("Mossback's banner is open until 8 December, 00:00. 2 more banners are open too.");
  // Asked two minutes before it ends: nothing is due until it ends, and then not sooner than a minute after asking.
  const asked = ends - 120_000;
  expect(asksNow(before, ends - 1, asked)).toBe(false);
  expect(asksNow(before, ends, ends - 30_000)).toBe(false);
  expect(asksNow(before, ends, asked)).toBe(true);
  // What Leaf answers then is what the card says: gaz's banner has ended, and the next is named.
  expect(card(PULLS.view(state, ctxAt(ends)))).toBe(
    "Penguin Month is open until 5 January, 00:00. 1 more banner is open too.",
  );
  // With no pulls yet the card asks, a minute apart at most.
  expect([asksNow(null, ends, ends - 60_000), asksNow(null, ends, ends - 59_999)]).toEqual([true, false]);
});
