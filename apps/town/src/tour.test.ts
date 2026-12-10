import { describe, expect, test } from "bun:test";

import {
  AT_STOP,
  BEHIND,
  type Event,
  FRESH,
  GONE,
  GONE_FOR,
  type Guide,
  MOST_OFFERS,
  offerOnArrival,
  readKept,
  SAYS,
  type Sense,
  STOPS,
  turn,
} from "./tour.ts";

const tick = (s: Partial<Sense> = {}): Event => ({
  kind: "tick",
  sense: { dt: 0.1, gap: 10, arrived: false, toStop: 120, guideToStop: 100, busy: false, seen: true, ...s },
});
/** A tick of `secs` seconds. */
const wait = (secs: number, s: Partial<Sense> = {}): Event => tick({ ...s, dt: secs });
const run = (g: Guide, ...events: Event[]): Guide => events.reduce(turn, g);

const idle: Guide = { phase: { at: "idle" }, kept: FRESH };
/** The guide has come over and offered the tour. */
const offered = (g: Guide = idle): Guide => run(g, { kind: "arrive" }, tick({ gap: 12 }));
/** On the tour, walking ahead to the first stop. */
const onTour = (): Guide => run(offered(), { kind: "yes" });
/** At stop `n` with the player, telling its first line. */
const atStop = (g: Guide): Guide => run(g, tick({ arrived: true, toStop: 10, guideToStop: 8 }));
/** Through both lines of the stop the guide is telling. */
const hear = (g: Guide): Guide => run(g, wait(8, { toStop: 10 }), wait(8, { toStop: 10 }));

describe("who the guide offers the tour to", () => {
  test("a newcomer on their first visit, and nobody else who has no tour kept", () => {
    expect(offerOnArrival(null, true, false)).toBe(true);
    expect(offerOnArrival(null, false, false)).toBe(false);
  });

  test("never a player who already saw the old pop-up tour, even on what the server calls a first visit", () => {
    expect(offerOnArrival(null, true, true)).toBe(false);
    expect(offerOnArrival({ next: 2, offers: 1, done: false }, false, true)).toBe(false);
  });

  test("a half walked tour on later visits, a few times at most", () => {
    expect(offerOnArrival({ next: 3, offers: 1, done: false }, false, false)).toBe(true);
    expect(offerOnArrival({ next: 3, offers: MOST_OFFERS, done: false }, false, false)).toBe(false);
  });

  test("never again unasked once the tour is walked to the end", () => {
    expect(offerOnArrival({ next: 0, offers: 1, done: true }, false, false)).toBe(false);
  });

  test("a kept record from another version or a hand edit counts as none", () => {
    expect(readKept(null)).toBeNull();
    expect(readKept("1")).toBeNull();
    expect(readKept("{nope")).toBeNull();
    expect(readKept(JSON.stringify({ next: "2", offers: 1, done: false }))).toBeNull();
    expect(readKept(JSON.stringify({ next: 99, offers: 1, done: false }))).toEqual({
      next: STOPS.length,
      offers: 1,
      done: false,
    });
  });
});

describe("the tour", () => {
  test("the guide walks over, offers, and counts the offer against the few it makes unasked", () => {
    const coming = run(idle, { kind: "arrive" });
    expect(coming.phase.at).toBe("coming");
    expect(coming.kept.offers).toBe(1);
    expect(run(coming, tick({ gap: 80 })).phase.at).toBe("coming");
    expect(run(coming, tick({ gap: 20 })).phase.at).toBe("offered");
  });

  test("Show me round walks ahead to the first stop; Later says goodbye and goes back to its post", () => {
    expect(onTour().phase).toEqual({ at: "walking", stop: 0, one: false });
    const later = run(offered(), { kind: "later" });
    expect(later.phase.at).toBe("bye");
    expect(run(later, wait(10)).phase.at).toBe("going");
    expect(run(later, wait(10), tick({ arrived: true })).phase.at).toBe("idle");
  });

  test("waits when the player falls behind, and sets off again when they catch up", () => {
    const behind = run(onTour(), tick({ gap: BEHIND + 10, toStop: 150, guideToStop: 60 }));
    expect(behind.phase).toMatchObject({ at: "waiting", stop: 0 });
    expect(run(behind, tick({ gap: 50, toStop: 110, guideToStop: 60 })).phase.at).toBe("waiting");
    expect(run(behind, tick({ gap: 20, toStop: 80, guideToStop: 60 })).phase.at).toBe("walking");
  });

  test("stops before it walks out of what the player can see of the town, however close that is", () => {
    const edge = run(onTour(), tick({ gap: 40, seen: false, toStop: 150, guideToStop: 110 }));
    expect(edge.phase).toMatchObject({ at: "waiting", stop: 0 });
  });

  test("a player who walks on ahead is not waited for", () => {
    const ahead = run(onTour(), tick({ gap: BEHIND + 30, toStop: 20, guideToStop: 90 }));
    expect(ahead.phase.at).toBe("walking");
  });

  test("waits at a stop until the player arrives, then says both lines and walks on to the next", () => {
    const there = run(onTour(), tick({ arrived: true, toStop: AT_STOP + 30 }));
    expect(there.phase.at).toBe("waiting");
    const telling = run(there, tick({ arrived: true, toStop: 12 }));
    expect(telling.phase).toMatchObject({ at: "telling", stop: 0, line: 0 });
    const second = run(telling, wait(8, { toStop: 12 }));
    expect(second.phase).toMatchObject({ at: "telling", stop: 0, line: 1 });
    const next = run(second, wait(8, { toStop: 12 }));
    expect(next.phase).toEqual({ at: "walking", stop: 1, one: false });
    expect(next.kept.next).toBe(1);
  });

  test("Go on moves to the next stop without waiting for the lines", () => {
    const moved = run(atStop(onTour()), { kind: "next" });
    expect(moved.phase).toEqual({ at: "walking", stop: 1, one: false });
  });

  test("keeps its line up and does not move on while the player has a panel open", () => {
    const telling = atStop(onTour());
    const held = run(telling, wait(30, { busy: true, toStop: 12 }));
    expect(held.phase).toMatchObject({ at: "telling", line: 0 });
  });

  test("is done after the last stop, says so, and is not offered again", () => {
    let g = onTour();
    for (let i = 0; i < STOPS.length; i++) g = hear(atStop(g));
    expect(g.phase).toMatchObject({ at: "bye", bye: "done" });
    expect(g.kept.done).toBe(true);
    expect(offerOnArrival(g.kept, false, false)).toBe(false);
  });

  test("That's enough says goodbye, keeps the stop it was walking to, and leaves the asking to the player", () => {
    const atMarket = run(atStop(run(atStop(onTour()), { kind: "next" })), { kind: "enough" });
    expect(atMarket.phase).toMatchObject({ at: "bye", bye: "enough" });
    expect(atMarket.kept.next).toBe(1);
    expect(offerOnArrival(atMarket.kept, false, false)).toBe(false);
  });

  test("a player who wanders off is left, and the tour picks up at that stop from the guide itself", () => {
    const behind = run(atStop(onTour()), { kind: "next" }, tick({ gap: GONE + 20, toStop: 300, guideToStop: 50 }));
    expect(behind.phase).toMatchObject({ at: "waiting", stop: 1 });
    const gone = run(behind, wait(GONE_FOR + 1, { gap: GONE + 20, toStop: 300, guideToStop: 50 }));
    expect(gone.phase).toMatchObject({ at: "bye", bye: "left" });
    expect(gone.kept.next).toBe(1);
    const asked = run(gone, wait(10), tick({ arrived: true }), { kind: "tap" }, tick({ gap: 15 }), { kind: "yes" });
    expect(asked.phase).toEqual({ at: "walking", stop: 1, one: false });
  });

  test("going into a game mid-tour pauses it where it is, and coming back offers to carry on from the next stop", () => {
    const telling = atStop(run(atStop(onTour()), { kind: "next" }));
    const away = run(telling, { kind: "away" }, { kind: "away" });
    expect(away.phase.at).toBe("paused");
    expect(away.kept.next).toBe(2);
    const back = run(away, { kind: "back" }, tick({ gap: 12 }));
    expect(back.phase.at).toBe("offered");
    expect(SAYS.again(STOPS[back.kept.next] ?? null)).toContain(STOPS[2]?.name ?? "?");
    expect(run(back, { kind: "yes" }).phase).toEqual({ at: "walking", stop: 2, one: false });
  });

  test("leaving town during the last stop finishes the tour instead of pausing it", () => {
    let g = onTour();
    for (let i = 0; i < STOPS.length - 1; i++) g = hear(atStop(g));
    const left = run(atStop(g), { kind: "away" });
    expect(left.phase.at).toBe("idle");
    expect(left.kept.done).toBe(true);
  });

  test("asked where to, it walks to that one place and back to its post without moving the tour on", () => {
    const asking = run(idle, { kind: "tap" }, tick({ gap: 15 }));
    expect(asking.phase.at).toBe("asking");
    const grove = STOPS.findIndex((s) => s.place === "grove");
    const going = run(asking, { kind: "pick", stop: grove });
    expect(going.phase).toEqual({ at: "walking", stop: grove, one: true });
    const after = hear(atStop(going));
    expect(after.phase.at).toBe("going");
    expect(after.kept).toEqual(FRESH);
  });

  test("a stop whose place is not in town is passed over", () => {
    expect(run(onTour(), { kind: "skip" }).phase).toEqual({ at: "walking", stop: 1, one: false });
  });

  test("walking off from an offer is a no, without a word", () => {
    const off = run(offered(), wait(GONE_FOR + 1, { gap: 120 }));
    expect(off.phase.at).toBe("going");
  });

  test("asked from the menu after it was walked to the end, the tour starts again from the board", () => {
    const g = run({ phase: { at: "idle" }, kept: { next: 0, offers: 1, done: true } }, { kind: "call" }, tick());
    expect(g.phase).toEqual({ at: "walking", stop: 0, one: false });
    const second = run(atStop(g), { kind: "next" });
    expect(second.phase).toEqual({ at: "walking", stop: 1, one: false });
  });
});

describe("what the guide says", () => {
  const lines = [
    ...STOPS.flatMap((s) => [...s.lines, SAYS.next(s), SAYS.again(s), `Where do I ${s.ask}`]),
    SAYS.hello,
    SAYS.again(null),
    SAYS.follow,
    SAYS.howTo(true),
    SAYS.howTo(false),
    ...SAYS.waits,
    SAYS.ask,
    SAYS.done,
    SAYS.enough,
    SAYS.later,
    SAYS.left,
  ];

  test("every sentence is short enough to read in a bubble at a glance, and has no dashes", () => {
    for (const line of lines) {
      for (const sentence of line.split(/(?<=[.?!])\s+/)) expect(sentence.split(" ").length).toBeLessThan(16);
      expect(line).not.toMatch(/[–—]/);
    }
  });

  test("each stop is a different place in town", () => {
    expect(new Set(STOPS.map((s) => s.place)).size).toBe(STOPS.length);
  });
});
