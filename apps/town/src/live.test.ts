import { afterEach, describe, expect, test } from "bun:test";

import { restart, start } from "@sequoia-leaf/kit/live.ts";
import { isRecord } from "@sequoia-leaf/kit/net.ts";
import { balance, forgetLedger, fromLeaf } from "@sequoia-leaf/kit/purse.ts";
import {
  GUEST,
  HELLO,
  membersOnly,
  type Reply,
  type Route,
  type Standin,
  standin,
  TESTER,
} from "@sequoia-leaf/kit/standin.ts";

import { gameContract } from "../../../contracts/game.ts";
import type { Happening } from "./guild.ts";
import {
  BEGINS,
  type Ev,
  KEPT,
  letterLines,
  listedGone,
  listedHere,
  makeLive,
  makeNews,
  NO_REROLL,
  prepare,
  prepared,
  rankName,
  readDay,
  readEvent,
  readEvents,
  readQuests,
  unprepare,
  weekOf,
} from "./live.ts";
import { inTownLine, lineFor, makePace, PACE, STALE } from "./news.ts";

const contract: unknown = await Bun.file(new URL("../../../contracts/leaf-api-v1.json", import.meta.url)).json();
const answer = (route: string): unknown => {
  const r = isRecord(contract) ? contract[route] : null;
  return isRecord(r) ? r.body : null;
};
const GAME: unknown = gameContract();
const QUESTS = answer("GET /v1/me/quests");
const EVENTS = answer("GET /v1/me/events");
const listed = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

const ME = "10000000-0000-0000-0000-00000000000a";

const T0 = Date.UTC(2026, 10, 25, 12, 40);

function guildEvent(id: number, who: string, type: string, data: Record<string, unknown>, at = T0): Ev {
  const e = readEvent({
    id,
    type,
    created_at: new Date(at).toISOString(),
    player: { id: `id-${who}`, username: who },
    data,
  });
  if (!e) throw new Error("not an event");
  return e;
}
const sse = (text: string): Reply =>
  new Response(text, { status: 200, headers: { "Content-Type": "text/event-stream" } });
const frame = (id: number, type: string, data: unknown): string =>
  `id: ${id}\nevent: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
const ev = (id: number, who: string, type: string, data: Record<string, unknown>, at: number): string =>
  frame(id, type, {
    id,
    type,
    created_at: new Date(at).toISOString(),
    player: { id: `id-${who}`, username: who },
    data,
  });

const raid = (
  id: number,
  who: string,
  at = T0,
  ended = "2026-11-25T12:31:00.000Z",
  detail = "Nest of the Grootslangs",
): Ev => guildEvent(id, who, "leaf_earned", { source: "raid", detail, occurred_at: ended }, at);

const iso = (at: number): string => new Date(at).toISOString();
const warAt = (id: number, who: string, land: string, ended: number, at = T0): Ev =>
  guildEvent(id, who, "leaf_earned", { source: "war", detail: land, occurred_at: iso(ended) }, at);
const DAY = Date.UTC(2026, 10, 25);

const twoRaids = (objective: unknown, goals: unknown[], completed_at: string | null = null) => ({
  id: "daily:7",
  slot: "daily",
  title: "Complete 2 TNA raids, 2 TCC raids or 9 wars",
  objective,
  progress: 1,
  target: 9,
  goals,
  reward: { leaf: 300 },
  completed_at,
});
const raidsOf = (q: unknown) => readQuests({ quests: [q] })[0]?.raids;

describe("the quest board, live", () => {
  test("the member's quests are notes, each with its kind, its ways to finish it and what a reroll costs", () => {
    const notes = readQuests(QUESTS);
    expect(notes.length).toBeGreaterThan(1);
    for (const q of notes) expect(q.reward).toBeGreaterThan(0);
    expect(notes.find((q) => q.id === "weekly:2")).toEqual({
      id: "weekly:2",
      slot: "weekly",
      title: "Complete 12 TCC raids or 60 wars",
      raids: ["tcc"],
      goals: [
        { have: 0, need: 12, unit: "TCC raids" },
        { have: 0, need: 60, unit: "wars" },
      ],
      reward: 800,
      ends: Date.parse("2026-11-30T00:00:00.000Z"),
      reroll: 100,
    });
  });

  test("a finished quest is full and paid by the goal that did it, and cannot be rerolled", () => {
    const notes = readQuests(QUESTS);
    expect(notes.find((q) => q.id === "timed:1")).toMatchObject({
      raids: ["tna"],
      goals: [{ have: 2, need: 2, unit: "TNA raids" }],
      ends: null,
      reroll: null,
    });
    expect(notes.find((q) => q.id === "daily:1")?.goals).toEqual([{ have: 3, need: 3, unit: "TNA raids" }]);
  });

  test("an either-or quest shows each way's own count; with only one count from Leaf, it shows that one", () => {
    const open = {
      id: "daily:9",
      slot: "daily",
      title: "Complete 3 NOL raids or 9 wars",
      objective: { type: "wars", raid: null },
      progress: 4,
      target: 9,
      goals: [
        { type: "raids", raid: "nol", progress: 1, target: 3 },
        { type: "wars", raid: null, progress: 4, target: 9 },
      ],
      reward: { leaf: 300, xp: 150 },
      expires_at: null,
      completed_at: null,
      reroll_leaf: 0,
    };
    const { goals, ...alone } = open;
    expect(readQuests({ quests: [open] })).toEqual([
      {
        id: "daily:9",
        slot: "daily",
        title: "Complete 3 NOL raids or 9 wars",
        raids: ["nol"],
        goals: [
          { have: 1, need: 3, unit: "NOL raids" },
          { have: 4, need: 9, unit: "wars" },
        ],
        reward: 300,
        ends: null,
        reroll: 0,
      },
    ]);
    for (const one of [alone, { ...open, goals: goals.slice(1) }, { ...open, goals: [goals[0], { type: "wars" }] }])
      expect(readQuests({ quests: [one] })[0]?.goals).toEqual([{ have: 4, need: 9, unit: "wars" }]);
  });

  test("a quest names each raid its title shortens, in the title's order, once, and only raids the guild has", () => {
    const tna = { type: "raids", raid: "tna", progress: 0, target: 2 };
    const tcc = { type: "raids", raid: "tcc", progress: 0, target: 2 };
    const wars = { type: "wars", raid: null, progress: 1, target: 9 };
    expect(raidsOf(twoRaids(wars, [tna, tcc, wars]))).toEqual(["tna", "tcc"]);
    expect(raidsOf(twoRaids(wars, [tna, tcc, wars], "2026-11-25T12:00:00.000Z"))).toEqual(["tna", "tcc"]);
    expect(raidsOf(twoRaids(tna, []))).toEqual(["tna"]);
    expect(raidsOf(twoRaids(tna, [tna, { ...tna, raid: "xyz" }, { type: "raids", progress: 0, target: 2 }]))).toEqual([
      "tna",
    ]);
    expect(raidsOf(twoRaids(wars, [wars]))).toEqual([]);
  });

  test("every quest is listed, however many", () => {
    const weekly = listed(isRecord(QUESTS) ? QUESTS.quests : null)[0];
    const many = Array.from({ length: 8 }, (_, n) => ({ ...(isRecord(weekly) ? weekly : {}), id: `weekly:${n}` }));
    expect(readQuests({ quests: many })).toHaveLength(8);
  });

  test("the same quest open and just finished is one note", () => {
    const ids = readQuests(QUESTS).map((q) => q.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("the arrival letter, live", () => {
  const events = readEvents(EVENTS);

  test("raids summed, wars, quests, the level reached and milestones, each with the Leaf already paid", () => {
    expect(letterLines(events)).toEqual([
      { art: "leaf", text: "15 raids with the guild", got: 15 * 110 },
      { art: "banner", text: "2 wars for the guild", got: 73 + 12 },
      { art: "leaf", text: "2 quests finished", got: 500 + 300 },
      { art: "leaf", text: "You reached level 2", got: 100 },
      { art: "leaf", text: "A milestone reached: Gold", got: 2500 },
    ]);
  });

  test("an accolade earned away is announced without a payout", () => {
    const earned = readEvents({
      events: [
        { id: 1, type: "accolade_earned", data: { id: "makes-everything" } },
        { id: 2, type: "accolade_earned", data: { id: "all-on-one-plot" } },
      ],
    });
    expect(letterLines(earned)).toEqual([
      { art: "banner", text: "Your yard makes every good." },
      { art: "banner", text: "One plot makes every good." },
    ]);
  });

  test("nothing new is no lines", () => {
    expect(letterLines([])).toEqual([]);
  });

  test("the week counts what the member's newest news reaches back to", () => {
    const now = Date.parse("2026-11-26T00:00:00.000Z");
    expect(weekOf(events, now)).toEqual([
      ["Raids", "15"],
      ["Wars", "2"],
      ["Quests", "2"],
    ]);
    const fifty = Array.from({ length: 50 }, (_, i) => ({ ...raid(i, "Tester"), at: now - 1000 }));
    expect(weekOf(fifty, now)).toEqual([
      ["Raids", "50+"],
      ["Wars", "0+"],
      ["Quests", "0+"],
    ]);
    expect(weekOf([], now)).toEqual([
      ["Raids", "0"],
      ["Wars", "0"],
      ["Quests", "0"],
    ]);
  });
});

describe("the guild's news, live", () => {
  const alice = { id: "id-Alice", name: "Alice", you: false };
  const bob = { id: "id-Bob", name: "Bob", you: false };
  const dara = { id: "id-Dara", name: "Dara", you: false };

  test("raid events with one detail and occurred_at are one party, which begins a set time after Leaf wrote the first down", () => {
    const news = makeNews(ME);
    news.add(raid(1, "Alice"));
    news.add(raid(2, "Bob", T0 + 500));
    news.add(raid(3, "Cleo", T0 + 900, "2026-11-25T12:45:00.000Z"));
    news.add(raid(4, "Dara", T0 + 900));
    expect(news.due(T0 + BEGINS - 1)).toEqual([]);
    const at = T0 + BEGINS;
    expect(news.due(at)).toEqual([{ kind: "party", raid: "Nest of the Grootslangs", who: [alice, bob, dara], at }]);
    expect(news.due(at + 900)).toEqual([
      {
        kind: "party",
        raid: "Nest of the Grootslangs",
        who: [{ id: "id-Cleo", name: "Cleo", you: false }],
        at: at + 900,
      },
    ]);
    news.add(raid(5, "Eli", at + 9000));
    expect(news.due(at + 60_000)).toEqual([]);
    expect(news.deeds().moments.map((m) => m.who.length)).toEqual([3, 1]);
  });

  test("the same moments whenever a page hears: as they happen, late, or all at once on opening", () => {
    const events = [
      raid(1, "Alice"),
      raid(2, "Bob", T0 + 400),
      guildEvent(3, "Cleo", "leaf_earned", { source: "war", detail: "Detlas", occurred_at: "w" }, T0 + 2000),
      raid(4, "Dara", T0 + BEGINS + 5),
    ];
    const live = makeNews(ME);
    const told: Happening[] = [];
    for (let now = T0; now <= T0 + 30_000; now += 100) {
      for (const e of events) if (e.at + 2000 <= now) live.add(e);
      told.push(...live.due(now));
    }
    expect(told.map((h) => [h.kind, "at" in h && h.at])).toEqual([
      ["party", T0 + BEGINS],
      ["war", T0 + 2000 + BEGINS],
    ]);
    const late = makeNews(ME);
    const opened = makeNews(ME);
    for (const e of events) {
      late.add(e);
      opened.add(e, true);
    }
    expect(late.deeds().moments).toEqual(live.deeds().moments);
    expect(opened.deeds().moments).toEqual(live.deeds().moments);
    expect(live.deeds().moments).toMatchObject([
      { kind: "party", who: [alice, bob], at: T0 + BEGINS },
      { kind: "war", what: "Detlas", at: T0 + 2000 + BEGINS },
    ]);
  });

  test("a page that comes in the middle of a moment is told of it, with when it began; one that comes after it is over is not", () => {
    const middle = makeNews(ME);
    middle.add(raid(1, "Alice"), true);
    expect(middle.due(T0 + BEGINS + 9000)).toMatchObject([{ kind: "party", at: T0 + BEGINS }]);
    expect(middle.due(T0 + BEGINS + 9100)).toEqual([]);
    const after = makeNews(ME);
    after.add(raid(1, "Alice"), true);
    after.add(guildEvent(2, "Bob", "level_up", { level: 10 }), true);
    expect(after.due(T0 + 5 * 60_000)).toEqual([]);
    expect(after.deeds().moments).toMatchObject([{ kind: "party", at: T0 + BEGINS }]);
  });

  test("the day's raids and the last war are Leaf's to say: sixty later events of other kinds change neither", () => {
    const opened = makeNews(ME);
    opened.said({ from: DAY, party: 9, war: 2 }, { land: "Detlas", happened: T0 - 3_600_000 });
    opened.add(raid(1, "Alice"), true);
    opened.add(warAt(2, "Bob", "Detlas", T0 - 3_600_000), true);
    const live = makeNews(ME);
    live.said({ from: DAY, party: 8, war: 1 }, null);
    live.add(raid(1, "Alice"));
    live.add(warAt(2, "Bob", "Detlas", T0 - 3_600_000));
    expect(opened.deeds().moments).toMatchObject([{ kind: "party" }, { kind: "war", at: T0 + BEGINS }]);
    expect(opened.due(T0 + BEGINS).map((h) => h.kind)).toEqual(["party", "war"]);
    for (const news of [opened, live]) {
      for (let i = 0; i < 60; i++) news.add(guildEvent(3 + i, "Cleo", "level_up", { level: i }));
      expect(news.deeds().day).toEqual({ from: DAY, party: 9, war: 2 });
      expect(news.deeds().moments.filter((m) => m.kind === "war")).toMatchObject([
        { what: "Detlas", happened: T0 - 3_600_000 },
      ]);
    }
  });

  test("a raid of five members is one raid, and a later row of it is not another", () => {
    const news = makeNews(ME);
    news.said({ from: DAY, party: 0, war: 0 }, null);
    ["Alice", "Bob", "Cleo", "Dara", "Eli"].forEach((who, i) => news.add(raid(1 + i, who, T0 + i * 100)));
    news.add(raid(9, "Fenn", T0 + 3_600_000));
    expect(news.deeds().day.party).toBe(1);
    news.add(raid(10, "Alice", T0 + 3_600_000, "2026-11-25T13:31:00.000Z"));
    expect(news.deeds().day.party).toBe(2);
  });

  test("a raid counts in the UTC day it happened: one from before midnight, written after, is not one of the new day's", () => {
    const news = makeNews(ME);
    news.said({ from: DAY, party: 4, war: 0 }, null);
    const midnight = DAY + 86_400_000;
    news.add(raid(1, "Alice", midnight - 20_000, iso(midnight - 60_000)));
    expect(news.deeds().day).toEqual({ from: DAY, party: 5, war: 0 });
    news.add(raid(2, "Bob", midnight + 40_000, iso(midnight + 5000)));
    expect(news.deeds().day).toEqual({ from: midnight, party: 1, war: 0 });
    news.add(raid(3, "Cleo", midnight + 50_000, iso(midnight - 30_000)));
    expect(news.deeds().day).toEqual({ from: midnight, party: 1, war: 0 });
  });

  test(`the newest ${KEPT} moments are kept, and the last war of those let go stays for the banner`, () => {
    const news = makeNews(ME);
    news.said({ from: DAY, party: 0, war: 0 }, { land: "Almuj", happened: T0 - 7_200_000 });
    news.add(warAt(1, "Alice", "Detlas", T0 - 60_000));
    news.add(warAt(2, "Bob", "Ragni", T0 - 3_600_000));
    for (let i = 0; i < KEPT; i++) news.add(raid(3 + i, "Cleo", T0, iso(T0 - 1000 * (i + 1))));
    const { moments, day } = news.deeds();
    expect(moments.length).toBe(KEPT + 1);
    expect(moments.filter((m) => m.kind === "war")).toMatchObject([{ what: "Detlas", happened: T0 - 60_000 }]);
    expect(day).toEqual({ from: DAY, party: KEPT, war: 2 });
    news.add(warAt(900, "Dara", "Detlas", T0 - 60_000, T0 + 60_000));
    expect(news.deeds().day.war).toBe(2);
    expect(news.due(T0 + 120_000).filter((h) => h.kind === "war")).toEqual([]);
  });

  test("Leaf's answer is read for the day and the last war; one without them is no word of either", () => {
    expect(
      readDay(
        isRecord(GAME) && isRecord(GAME["GET /v1/game/guild/events"]) ? GAME["GET /v1/game/guild/events"].body : null,
      ),
    ).toEqual({
      day: { from: DAY, party: 9, war: 1 },
      flag: { land: "Detlas", happened: Date.UTC(2026, 10, 25, 12, 37) },
    });
    expect(readDay({ events: [], today: { from: iso(DAY), raids: 0, wars: 0 }, last_war: null })).toEqual({
      day: { from: DAY, party: 0, war: 0 },
      flag: null,
    });
    expect(readDay({ events: [] })).toBeNull();
  });

  test("a guild event is a milestone with the payout only in the player's letter", () => {
    const news = makeNews(ME);
    const detail = "Play the Saviour: Bronze NoL badge";
    const event = guildEvent(1, "Alice", "leaf_earned", { source: "event", detail, leaf: 500 });
    news.add(event);
    expect(news.due(T0).map((h) => lineFor(h)?.[0])).toEqual([`Alice reached a milestone: ${detail}.`]);
    expect(letterLines([event])).toEqual([{ art: "leaf", text: `A milestone reached: ${detail}`, got: 500 }]);
  });

  test("a war is the banner for that territory; a level and a milestone are lines", () => {
    const news = makeNews(ME);
    news.add(
      guildEvent(1, "Alice", "leaf_earned", {
        source: "war",
        detail: "Detlas",
        occurred_at: "2026-11-25T12:37:00.000Z",
        in_claim: true,
      }),
    );
    news.add(guildEvent(2, "Bob", "level_up", { level: 10 }));
    news.add(guildEvent(3, "Cleo", "achievement_paid", { label: "Gold", tier: "gold" }));
    const told = news.due(T0 + BEGINS);
    expect(told.map((h) => h.kind)).toEqual(["reached", "milestone", "war"]);
    expect(told.map((h) => lineFor(h)?.[0])).toEqual([
      "Bob reached level 10.",
      "Cleo reached a milestone: Gold.",
      "Alice fought at Detlas.",
    ]);
  });

  test("a war says only who fought there, named as a raid party is, in the guild's claim or not", () => {
    const fought = ["Alice", "Bob", "Cleo"];
    for (const claim of [{ in_claim: true }, { in_claim: false }, {}]) {
      const news = makeNews(ME);
      const at = { occurred_at: "2026-11-25T12:37:00.000Z", ...claim };
      fought.forEach((who, i) => {
        news.add(guildEvent(2 * i + 1, who, "leaf_earned", { source: "war", detail: "Ragni", ...at }));
        news.add(guildEvent(2 * i + 2, who, "leaf_earned", { source: "raid", detail: "TNA", ...at }));
      });
      news.add(guildEvent(20, "Tester", "leaf_earned", { source: "war", detail: "Ragni", ...at }));
      const told = news.due(T0 + BEGINS);
      const war = told.find((h) => h.kind === "war");
      const party = told.find((h) => h.kind === "party");
      expect(party && lineFor(party)?.[0]).toBe("Alice, Bob and Cleo came back from TNA.");
      expect(war && lineFor(war)).toEqual(["Alice, Bob and 2 more fought at Ragni.", "rose"]);
    }
    const news = makeNews("id-Alice");
    news.add(guildEvent(1, "Bob", "leaf_earned", { source: "war", detail: "Detlas", occurred_at: "t" }));
    news.add(guildEvent(2, "Alice", "leaf_earned", { source: "war", detail: "Detlas", occurred_at: "t" }));
    const [war] = news.due(T0 + BEGINS);
    expect(war && lineFor(war)?.[0]).toBe("You and Bob fought at Detlas.");
    expect(news.deeds().moments[0]?.who.map((p) => p.name)).toEqual(["Bob", "Alice"]);
  });

  test("another member's level is a line only at a multiple of five; the member's own always is", () => {
    const news = makeNews(ME);
    const mine = (id: number, level: number): Ev => {
      const e = readEvent({
        id,
        type: "level_up",
        created_at: "x",
        player: { id: ME, username: "Tester" },
        data: { level },
      });
      if (!e) throw new Error("not an event");
      return e;
    };
    [71, 74, 75, 76, 80, 100, 103].forEach((level, i) => {
      news.add(guildEvent(i + 1, "Wrenly", "level_up", { level }));
    });
    news.add(mine(20, 74));
    news.add(mine(21, 75));
    const told = news.due(0);
    expect(told.length).toBe(9);
    expect(told.flatMap((h) => lineFor(h)?.[0] ?? [])).toEqual([
      "Wrenly reached level 75.",
      "Wrenly reached level 80.",
      "Wrenly reached level 100.",
      "You reached level 74.",
      "You reached level 75.",
    ]);
  });

  test("no amount of Leaf in any line of the feed", () => {
    const news = makeNews(ME);
    const amounts = { leaf: 110, xp: 110 };
    news.add(guildEvent(1, "Alice", "leaf_earned", { source: "raid", detail: "TNA", occurred_at: "a", ...amounts }));
    news.add(guildEvent(2, "Bob", "leaf_earned", { source: "war", detail: "Ragni", occurred_at: "b", ...amounts }));
    news.add(guildEvent(3, "Cleo", "level_up", { level: 5, leaf: 100 }));
    news.add(guildEvent(4, "Dara", "achievement_paid", { label: "Silver", tier: "silver", leaf: 1000 }));
    const lines = news.due(T0 + BEGINS).flatMap((h) => lineFor(h)?.[0] ?? []);
    expect(lines.length).toBe(4);
    for (const line of lines) {
      expect(line).not.toMatch(/Leaf|110|100|1000/);
    }
  });

  test("the member is named as themself, first, and the same event twice is told once", () => {
    const news = makeNews(ME);
    const mine = readEvent({
      id: 7,
      type: "leaf_earned",
      created_at: new Date(T0).toISOString(),
      player: { id: ME, username: "Tester" },
      data: { source: "raid", detail: "TNA", occurred_at: "t" },
    });
    if (!mine) throw new Error("not an event");
    news.add(raid(6, "Alice", T0, "t", "TNA"));
    news.add(mine);
    news.add(mine);
    const told = news.due(T0 + BEGINS);
    expect(told.length).toBe(1);
    expect(told.map((h) => lineFor(h)?.[0])).toEqual(["You and Alice came back from TNA."]);
  });
});

describe("the feed's pace, live", () => {
  test("at most one line every twenty seconds; the others wait their turn, oldest first", () => {
    const pace = makePace<string>();
    for (const line of ["first", "second", "third"]) pace.add(line, 1000);
    const said: [number, string][] = [];
    for (let t = 1000; t <= 1000 + 3 * PACE; t += 500) for (const line of pace.due(t)) said.push([t, line]);
    expect(said).toEqual([
      [1000, "first"],
      [1000 + PACE, "second"],
      [1000 + 2 * PACE, "third"],
    ]);
    pace.add("fourth", 1000 + 5 * PACE);
    expect(pace.due(1000 + 5 * PACE)).toEqual(["fourth"]);
    pace.add("fifth", 1000 + 5 * PACE + 1);
    expect(pace.due(1000 + 6 * PACE - 1)).toEqual([]);
    expect(pace.due(1000 + 6 * PACE)).toEqual(["fifth"]);
  });

  test("a line that has waited more than five minutes is dropped", () => {
    const pace = makePace<number>();
    for (let n = 0; n < 20; n++) pace.add(n, 0);
    const said: number[] = [];
    for (let t = 0; t <= 20 * PACE; t += 1000) said.push(...pace.due(t));
    expect(said).toEqual(Array.from({ length: STALE / PACE + 1 }, (_, n) => n));
    pace.add(99, 20 * PACE);
    expect(pace.due(20 * PACE)).toEqual([99]);
  });
});

const rerolled =
  (body: unknown, leaf: number, ahead = 2) =>
  () =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Leaf-Purse": JSON.stringify({ coins: 300, leaf, version: TESTER.version + ahead }),
      },
    });

describe("the live guild", () => {
  let world: Standin | null = null;
  afterEach(() => {
    world?.done();
    world = null;
    restart();
    forgetLedger();
    unprepare();
  });

  test("own news heard in town moves the letter's start past it, and is not told again", async () => {
    world = standin({
      "GET /v1/game/hello": HELLO,
      "GET /v1/game/me": { status: 200, body: TESTER },
      "GET /v1/me/quests": { status: 200, body: QUESTS },
      "GET /v1/me/events": (s) =>
        s.path.includes("after=") ? { status: 200, body: { events: [] } } : { status: 200, body: EVENTS },
      "GET /v1/me/events/stream": sse(
        `id: 140\n\n${frame(141, "leaf_earned", { id: 141, type: "leaf_earned", created_at: "x", data: { source: "raid", detail: "TNA", occurred_at: "t", leaf: 110, xp: 110 } })}`,
      ),
      "GET /v1/game/guild/events/stream": () =>
        sse(
          frame(900, "leaf_earned", {
            id: 900,
            type: "leaf_earned",
            created_at: new Date(world?.clock.now ?? 0).toISOString(),
            player: { id: TESTER.player.id, username: "Tester" },
            data: { source: "raid", detail: "TNA", occurred_at: "t" },
          }).repeat(2),
        ),
    });
    await start();
    expect(await prepare(120)).toBe(true);
    const p = prepared();
    if (!p) throw new Error("nothing prepared");
    expect(p.first).toBe(false);
    expect(world.sent.some((s) => s.path === "/v1/me/events?after=120")).toBe(true);

    const guild = makeLive(p);
    const heard: Happening[] = [];
    guild.hear((h) => heard.push(h));
    await Bun.sleep(20);
    world.clock.now += BEGINS;
    guild.step(0.1);
    guild.step(0.1);
    expect(heard.filter((h) => h.kind === "party").length).toBe(1);
    expect(guild.told()).toBe(141);
    expect(guild.me()).toMatchObject({
      name: "Tester",
      rank: "Captain",
      level: 7,
      skin: `/v1/game/skins/${TESTER.player.id}`,
    });
  });

  test("the first visit here starts from the member's newest news, and the letter has none of it", async () => {
    world = standin({
      "GET /v1/game/hello": HELLO,
      "GET /v1/game/me": { status: 200, body: TESTER },
      "GET /v1/me/quests": { status: 200, body: QUESTS },
      "GET /v1/me/events": { status: 200, body: EVENTS },
    });
    await start();
    await prepare(null);
    const p = prepared();
    if (!p) throw new Error("nothing prepared");
    expect(p).toMatchObject({ first: true, mark: TESTER.event_cursor, since: [] });
    expect(makeLive(p).news()).toEqual([]);
    expect(world.sent.some((s) => s.path.includes("after="))).toBe(false);
  });

  async function onTheBoard(reroll: Route | Reply) {
    world = standin({
      "GET /v1/game/hello": HELLO,
      "GET /v1/game/me": { status: 200, body: TESTER },
      "GET /v1/me/quests": { status: 200, body: QUESTS },
      "GET /v1/me/events": { status: 200, body: EVENTS },
      "POST /v1/me/quests/weekly:1/reroll": reroll,
    });
    await start();
    await prepare(null);
    const p = prepared();
    if (!p) throw new Error("nothing prepared");
    const quests = p.quests.map((q) => (q.id === "weekly:2" ? { ...q, id: "weekly:1", reroll: 0 } : q));
    return { guild: makeLive({ ...p, quests }), posted: () => (world?.sent ?? []).filter((s) => s.method === "POST") };
  }
  const REROLLED = answer("POST /v1/me/quests/{id}/reroll");

  test("a reroll's new quest takes the old one's place at once, and the purse shows the Leaf left", async () => {
    const { guild, posted } = await onTheBoard(rerolled(REROLLED, 5135));
    expect(guild.quests().map((q) => q.id)).toEqual(["weekly:1", "timed:1", "daily:1"]);
    expect(await guild.reroll("weekly:1", 0)).toEqual({ spent: 0 });
    expect(posted().map((s) => [s.path, s.body])).toEqual([["/v1/me/quests/weekly:1/reroll", { leaf: 0 }]]);
    expect(guild.quests().map((q) => q.id)).toEqual(["weekly:2", "timed:1", "daily:1"]);
    expect(guild.quests()[0]?.reroll).toBe(100);
    expect(balance().leaf).toBe(5135);
  });

  test("a paid reroll sends the Leaf the member was shown", async () => {
    const paid = isRecord(REROLLED) ? { ...REROLLED, leaf: 2350, spent: 100 } : {};
    const { guild, posted } = await onTheBoard(rerolled(paid, 2350));
    expect(await guild.reroll("weekly:1", 100)).toEqual({ spent: 100 });
    expect(posted().map((s) => s.body)).toEqual([{ leaf: 100 }]);
    expect(balance().leaf).toBe(2350);
  });

  test("a play answer read before a reroll's spend, come after it, does not take back the Leaf it left", async () => {
    const paid = isRecord(REROLLED) ? { ...REROLLED, leaf: 2350, spent: 100 } : {};
    const { guild } = await onTheBoard(rerolled(paid, 2350));
    expect(await guild.reroll("weekly:1", 100)).toEqual({ spent: 100 });
    fromLeaf({ coins: 300, leaf: 2450, version: TESTER.version + 1 });
    expect(balance().leaf).toBe(2350);
  });

  test("each refusal is said in Leaf's own words, and nothing else changes", async () => {
    const replies: Reply[] = [
      { status: 409, body: answer("POST /v1/me/quests/{id}/reroll, the cost changed") },
      { status: 409, body: answer("POST /v1/me/quests/{id}/reroll, the same quest again") },
      { status: 409, body: { code: "insufficient_leaf", message: "You don't have enough Leaf to reroll it" } },
      { status: 409, body: { code: "not_rerollable", message: "That quest can't be rerolled" } },
      { status: 500 },
      "offline",
    ];
    const { guild } = await onTheBoard(() => replies.shift() ?? "offline");
    const board = guild.quests();
    const leaf = balance().leaf;
    const again = () => guild.reroll("weekly:1", 0);
    const said = [await again(), await again(), await again(), await again(), await again(), await again()];
    expect(said).toEqual([
      { said: "Rerolling it costs something else now. Refresh your quests" },
      { said: "That quest is no longer in its slot. Refresh your quests" },
      { said: "You don't have enough Leaf to reroll it" },
      { said: "That quest can't be rerolled" },
      { said: NO_REROLL },
      { said: NO_REROLL },
    ]);
    expect(guild.quests()).toBe(board);
    expect(balance().leaf).toBe(leaf);
  });

  test("a reroll is sent once, however often it is pressed", async () => {
    const { guild, posted } = await onTheBoard({ status: 200, body: REROLLED });
    const twice = await Promise.all([guild.reroll("weekly:1", 0), guild.reroll("weekly:1", 0)]);
    expect(twice).toEqual([{ spent: 0 }, null]);
    expect(await guild.reroll("weekly:1", 0)).toBeNull();
    expect(posted()).toHaveLength(1);
  });

  test("hands the town only those the server names, each in their own skin", async () => {
    const route = isRecord(GAME) ? GAME["PUT /v1/game/presence"] : null;
    const leaf = isRecord(route) && isRecord(route.body) ? route.body : {};
    const reply = {
      present: [
        { id: TESTER.player.id, username: "Tester", place: "town", live: true, since: "2026-11-25T12:00:00.000Z" },
        ...listed(leaf.present),
        { id: "m-1", username: "Mira", place: "table", live: false, since: "2026-11-25T12:50:00.000Z" },
      ],
      resting: [
        ...listed(leaf.resting),
        { id: "m-2", username: "Odo", place: "camp", seen_at: "2026-11-25T10:00:00.000Z" },
      ],
    };
    world = standin({
      "GET /v1/game/hello": HELLO,
      "GET /v1/game/me": { status: 200, body: TESTER },
      "GET /v1/me/quests": { status: 200, body: QUESTS },
      "GET /v1/me/events": { status: 200, body: EVENTS },
      "PUT /v1/game/presence": { status: 200, body: reply },
    });
    world.clock.now = Date.UTC(2026, 10, 25, 12, 55);
    await start();
    expect(await prepare(null)).toBe(true);
    const p = prepared();
    if (!p) throw new Error("nothing prepared");
    const guild = makeLive(p);
    const heard: Happening[] = [];
    guild.hear((h) => heard.push(h));
    guild.here("town");
    await Bun.sleep(20);
    for (let i = 0; i < 300; i++) guild.step(1);

    expect(guild.visitors().map((v) => v.name)).toEqual(["Mira"]);
    expect(guild.resting().map((r) => r.name)).toEqual(["Bob"]);
    const named = new Set(
      [...reply.present, ...reply.resting].flatMap((m) => (isRecord(m) && typeof m.id === "string" ? [m.id] : [])),
    );
    expect(named.size).toBe(6);
    for (const m of [...guild.visitors(), ...guild.resting()]) {
      expect(named.has(m.id)).toBe(true);
      expect(m.skin).toBe(`/v1/game/skins/${m.id}`);
    }
    expect(heard).toEqual([]);
  });

  test("works out where everybody is once a frame, however many ask in it, and again once Leaf's lists come", async () => {
    world = standin({
      "GET /v1/game/hello": HELLO,
      "GET /v1/game/me": { status: 200, body: TESTER },
      "GET /v1/me/quests": { status: 200, body: QUESTS },
      "GET /v1/me/events": { status: 200, body: EVENTS },
      "PUT /v1/game/presence": { status: 200, body: { present: [], resting: [], gone: [] } },
    });
    world.clock.now = Date.UTC(2026, 10, 25, 12, 55);
    await start();
    expect(await prepare(null)).toBe(true);
    const p = prepared();
    if (!p) throw new Error("nothing prepared");
    const guild = makeLive(p);
    guild.hear(() => undefined);
    const first = guild.whereabouts();

    expect([guild.whereabouts(), guild.whereabouts()]).toEqual([first, first]);
    expect(guild.whereabouts()).toBe(first);
    world.clock.now += 20;
    expect(guild.whereabouts()).not.toBe(first);
  });

  test("the world does not wait for the feed: a party and a war come in at once, their lines in turn", async () => {
    world = standin({
      "GET /v1/game/hello": HELLO,
      "GET /v1/game/me": { status: 200, body: TESTER },
      "GET /v1/me/quests": { status: 200, body: QUESTS },
      "GET /v1/me/events": { status: 200, body: EVENTS },
      "GET /v1/game/guild/events": () => ({
        status: 200,
        body: {
          events: [
            guildFrame(880, "Eli", "leaf_earned", { source: "raid", detail: "NOL", occurred_at: "s" }, -3_600_000),
            guildFrame(881, "Eli", "level_up", { level: 80 }, -3_600_000),
          ],
        },
      }),
      "GET /v1/game/guild/events/stream": (s) => {
        asked.push(s.path);
        const at = world?.clock.now ?? 0;
        return sse(
          ev(900, "Alice", "leaf_earned", { source: "raid", detail: "TNA", occurred_at: "t" }, at) +
            ev(901, "Bob", "leaf_earned", { source: "war", detail: "Detlas", occurred_at: "t", in_claim: true }, at) +
            ev(902, "Cleo", "level_up", { level: 74 }, at) +
            ev(903, "Dara", "achievement_paid", { label: "Gold", tier: "gold" }, at),
        );
      },
    });
    const asked: string[] = [];
    const guildFrame = (id: number, who: string, type: string, data: Record<string, unknown>, ago: number) => ({
      id,
      type,
      created_at: new Date((world?.clock.now ?? 0) + ago).toISOString(),
      player: { id: `id-${who}`, username: who },
      data,
    });
    await start();
    expect(await prepare(null)).toBe(true);
    const p = prepared();
    if (!p) throw new Error("nothing prepared");
    const guild = makeLive(p);
    const heard: string[] = [];
    const said: [number, string][] = [];
    const t0 = world.clock.now;
    guild.hear((h) => {
      heard.push(h.kind);
      guild.say(h, (text) => said.push([(world?.clock.now ?? 0) - t0, text]));
    });
    await Bun.sleep(20);
    guild.step(0.1);
    expect(asked).toEqual(["/v1/game/guild/events/stream?after=881"]);
    expect(heard.toSorted()).toEqual(["milestone", "reached"]);
    expect(said).toEqual([[0, "Dara reached a milestone: Gold."]]);
    world.clock.now += BEGINS;
    guild.step(0.1);
    expect(heard.toSorted()).toEqual(["milestone", "party", "reached", "war"]);
    expect(guild.deeds().moments.map((m) => m.what)).toEqual(["NOL", "TNA", "Detlas"]);
    expect(said.length).toBe(1);
    for (let s = 0; s < 60; s++) {
      world.clock.now += 1000;
      guild.step(1);
    }
    expect(said).toEqual([
      [0, "Dara reached a milestone: Gold."],
      [PACE, "Alice came back from TNA."],
      [2 * PACE, "Bob fought at Detlas."],
    ]);
  });

  test("250 guild events arriving during a door visit yield the same day counts and moments as with no door", async () => {
    const startAt = Date.UTC(2026, 10, 25, 13, 0);
    const makeStream = () => {
      let chunks = "";
      for (let i = 0; i < 250; i++) {
        const at = startAt + i * 1000;
        const isWar = i % 3 === 0;
        const data = isWar
          ? { source: "war", detail: `Land-${i}`, occurred_at: new Date(at).toISOString(), in_claim: true }
          : { source: "raid", detail: `Raid-${i}`, occurred_at: new Date(at).toISOString() };
        chunks += ev(1000 + i, `Player${i % 7}`, "leaf_earned", data, at);
      }
      return chunks;
    };
    const run = async (inDoor: boolean) => {
      const streamBody = makeStream();
      world = standin({
        "GET /v1/game/hello": HELLO,
        "GET /v1/game/me": { status: 200, body: TESTER },
        "GET /v1/me/quests": { status: 200, body: QUESTS },
        "GET /v1/me/events": { status: 200, body: EVENTS },
        "PUT /v1/game/presence": { status: 200, body: { present: [], resting: [] } },
        "GET /v1/game/guild/events": {
          status: 200,
          body: { events: [], today: { from: new Date(DAY).toISOString(), raids: 0, wars: 0 }, last_war: null },
        },
        "GET /v1/game/guild/events/stream": () => sse(streamBody),
      });
      await start();
      expect(await prepare(null)).toBe(true);
      const p = prepared();
      if (!p) throw new Error("nothing prepared");
      const guild = makeLive(p);
      if (inDoor) guild.here(null);
      else guild.here("town");
      guild.hear(() => undefined);
      await Bun.sleep(25);
      if (inDoor) guild.here("town");
      const out = guild.deeds();
      world.done();
      world = null;
      restart();
      forgetLedger();
      unprepare();
      return out;
    };

    const withDoor = await run(true);
    const noDoor = await run(false);
    expect(withDoor).toEqual(noDoor);
    expect(withDoor.day.party + withDoor.day.war).toBe(250);
    expect(withDoor.moments.length).toBeGreaterThanOrEqual(KEPT);
  });

  test("retains boardStale when a deferred quest refresh fails on return from a door, and retries after recovery", async () => {
    let questCalls = 0;
    const firstQuest = listed(isRecord(QUESTS) ? QUESTS.quests : null)[0];
    const freshQuest = { ...(isRecord(firstQuest) ? firstQuest : {}), id: "daily:fresh" };
    world = standin({
      "GET /v1/game/hello": HELLO,
      "GET /v1/game/me": { status: 200, body: TESTER },
      "GET /v1/me/quests": () => {
        questCalls++;
        if (questCalls === 1) return { status: 200, body: QUESTS };
        if (questCalls === 2) return "offline";
        return { status: 200, body: { quests: [freshQuest] } };
      },
      "GET /v1/me/events": { status: 200, body: EVENTS },
      "PUT /v1/game/presence": { status: 200, body: { present: [], resting: [] } },
      "GET /v1/me/events/stream": () =>
        sse(
          frame(201, "quest_completed", {
            id: 201,
            type: "quest_completed",
            created_at: "x",
            data: { quest_id: "daily:1" },
          }),
        ),
      "GET /v1/game/guild/events": {
        status: 200,
        body: { events: [], today: { from: "2026-11-26T00:00:00.000Z", raids: 0, wars: 0 }, last_war: null },
      },
      "GET /v1/game/guild/events/stream": () => sse(""),
    });
    await start();
    expect(await prepare(null)).toBe(true);
    const p = prepared();
    if (!p) throw new Error("nothing prepared");
    const guild = makeLive(p);
    guild.here(null);
    guild.hear(() => undefined);
    await Bun.sleep(25);
    expect(questCalls).toBe(1);

    guild.here("town");
    await Bun.sleep(25);
    expect(questCalls).toBe(2);
    expect(guild.quests().map((q) => q.id)).not.toContain("daily:fresh");

    guild.here(null);
    guild.here("town");
    await Bun.sleep(25);
    expect(questCalls).toBe(3);
    expect(guild.quests().map((q) => q.id)).toEqual(["daily:fresh"]);

    guild.here(null);
    guild.here("town");
    await Bun.sleep(25);
    expect(questCalls).toBe(3);
  });

  test("a board the server cannot give means the town does not open", async () => {
    world = standin({
      "GET /v1/game/hello": HELLO,
      "GET /v1/game/me": { status: 200, body: TESTER },
      "GET /v1/me/quests": { status: 503 },
      "GET /v1/me/events": { status: 200, body: EVENTS },
    });
    await start();
    expect(await prepare(null)).toBe(false);
  });
});

describe("who is here, and who is dozing", () => {
  test("Leaf's list as the town reads it: a guest is Guest, a member's rank the list says is the town's word for it", () => {
    expect(
      listedHere({
        id: "g",
        name: "Wanderer",
        place: "table",
        camp: null,
        rank: null,
        guest: true,
        live: false,
        since: 2,
        acted: 3,
      }),
    ).toEqual({ id: "g", name: "Wanderer", rank: "Guest", at: "table", camp: null, live: false, since: 2, acted: 3 });
    const bobs = { id: "b", name: "Bob" };
    expect(
      listedHere({
        id: "a",
        name: "Alice",
        place: "camp",
        camp: bobs,
        rank: "chief",
        guest: false,
        live: false,
        since: 7,
        acted: null,
      }),
    ).toEqual({ id: "a", name: "Alice", rank: "Chief", at: "camp", camp: bobs, live: false, since: 7, acted: null });
    expect(listedGone({ id: "h", name: "Drifter", place: "grove", camp: null, seen: 5, guest: false })).toEqual({
      id: "h",
      name: "Drifter",
      rank: null,
      at: "grove",
      camp: null,
      seen: 5,
    });
  });

  test("the feed counts everybody else in town, members and guests together", () => {
    expect([0, 1, 3].map(inTownLine)).toEqual(["The town is quiet.", "1 is in town.", "3 are in town."]);
  });

  test("ranks as the guild writes them, capitalised; others as they come", () => {
    expect(rankName("strategist")).toBe("Strategist");
    expect(rankName("OWNER")).toBe("Owner");
    expect(rankName("Keeper of Crabs")).toBe("Keeper of Crabs");
    expect(rankName(null)).toBe("Friend");
  });
});

describe("the guild's news Leaf really sends", () => {
  const route = isRecord(GAME) ? GAME["GET /v1/game/guild/events"] : null;
  const events = readEvents(isRecord(route) ? route.body : null);

  test("members paid for one raid at one time come home as one party; nothing says how much", () => {
    expect(events.length).toBeGreaterThan(10);
    const news = makeNews(ME);
    for (const e of events) news.add(e);
    const told = news.due(Math.max(...events.map((e) => e.at)) + BEGINS);
    const parties = told.filter((h) => h.kind === "party");
    expect(parties.length).toBe(9);
    expect(parties.filter((h) => h.who.length === 2).map((h) => h.who.map((p) => p.name))).toEqual([
      ["Alice", "Bob"],
      ["Alice", "Bob"],
    ]);
    expect(told.map((h) => h.kind).filter((k) => k !== "party")).toEqual(["reached", "milestone", "war"]);
    for (const h of told) expect(lineFor(h)?.[0] ?? "").not.toMatch(/Leaf/);
    const war = told.find((h) => h.kind === "war");
    expect(war && lineFor(war)?.[0]).toMatch(/ fought at Detlas\.$/);
  });
});

describe("a guest's town", () => {
  let world: Standin | null = null;
  afterEach(() => {
    world?.done();
    world = null;
    restart();
    forgetLedger();
    unprepare();
  });

  async function guestTown(asked: string[]) {
    world = standin({
      "GET /v1/game/hello": HELLO,
      "GET /v1/game/me": { status: 200, body: GUEST },
      "PUT /v1/game/presence": {
        status: 200,
        body: {
          present: [
            { id: GUEST.player.id, username: "Wanderer", place: "town", guest: true },
            { id: "m-1", username: "Mira", place: "town", guest: false, live: true, since: "2026-11-25T12:00:00.000Z" },
            {
              id: "g-2",
              username: "Drifter",
              place: "table",
              guest: true,
              live: false,
              since: "2026-11-25T12:50:00.000Z",
            },
          ],
          resting: [],
        },
      },
      ...membersOnly(asked),
    });
    await start();
    expect(await prepare(null)).toBe(true);
    const p = prepared();
    if (!p) throw new Error("nothing prepared");
    const guild = makeLive(p);
    guild.hear(() => undefined);
    guild.here(null);
    guild.here("town");
    await Bun.sleep(20);
    for (let i = 0; i < 30; i++) guild.step(1 / 30);
    return guild;
  }

  test("opens with no call only a member may make: no quests, no news of theirs or the guild's", async () => {
    const asked: string[] = [];
    const guild = await guestTown(asked);
    expect(asked).toEqual([]);
    expect(world?.sent.map((s) => s.path).filter((path) => path !== "/v1/game/play/town")).toEqual([
      "/v1/game/hello",
      "/v1/game/me",
      "/v1/game/presence",
    ]);
    expect(guild.visitors()).toEqual([
      {
        id: "g-2",
        name: "Drifter",
        rank: "Guest",
        at: "table",
        skin: "/v1/game/skins/g-2",
        acted: Date.UTC(2026, 10, 25, 12, 50),
      },
    ]);
  });

  test("their purse has the ledger's Leaf and Coins, and they are a Guest where a member has a rank", async () => {
    const guild = await guestTown([]);
    expect(balance()).toEqual({ leaf: GUEST.leaf, coins: GUEST.coins });
    expect(guild.me()).toMatchObject({ name: "Wanderer", rank: "Guest", level: 1, week: [] });
  });

  test("their quest board is one note saying quests are for members", async () => {
    const guild = await guestTown([]);
    expect(guild.quests()).toEqual([]);
    expect(guild.boardNote()).toBe("Quests are for members of Sequoia. Join the guild to take part.");
    expect(
      makeLive({
        me: {
          id: ME,
          name: "Tester",
          rank: "captain",
          guest: false,
          leaf: 0,
          level: { number: 1, into: 0, next: 1 },
          cursor: 0,
          signedInWith: "sequoia",
          linked: true,
          askLink: false,
          leafRole: null,
        },
        quests: [],
        since: [],
        first: true,
        mark: 0,
        week: [],
      }).boardNote(),
    ).toBeNull();
  });

  test("their arrival letter has no news of theirs: a guest has none", async () => {
    const guild = await guestTown([]);
    expect(guild.news()).toEqual([]);
  });
});
