import { afterEach, describe, expect, test } from "bun:test";

import { item, LAND, NONE } from "@sequoia-leaf/factory";
import { outside, type Store } from "@sequoia-leaf/kit/net.ts";

import { LYING, rawAt } from "../art/lying.ts";
import { keepLink, LinkTime, slowLinkHere, yardTiles } from "./yard-ground.ts";

const DAY = 24 * 3600 * 1000;
const NOW = Date.UTC(2026, 11, 9, 18);

const store = outside.store.bind(outside);
afterEach(() => {
  outside.store = store;
});

/** A browser's store holding `text` as the device's last link, or nothing. */
function keeping(text: string | null): void {
  const kept = new Map<string, string>(text === null ? [] : [["works.floor-link.v1", text]]);
  const memory: Store = {
    getItem: (key) => kept.get(key) ?? null,
    setItem: (key, value) => void kept.set(key, value),
    removeItem: (key) => void kept.delete(key),
    key: (index) => [...kept.keys()][index] ?? null,
    get length() {
      return kept.size;
    },
  };
  outside.store = () => memory;
}

const lastLink = (ms: number, at: number): string => JSON.stringify({ ms, at });

describe("whether a device keeps the floor on the CPU", () => {
  test("a fast last link keeps the floor on the card", () => {
    keeping(lastLink(400, NOW - DAY));
    expect(slowLinkHere(NOW)).toBeNull();
  });

  test("a slow last link keeps the floor on the CPU, and says when it was", () => {
    keeping(lastLink(1052, NOW - 3 * DAY));
    expect(slowLinkHere(NOW)).toBe("last link 1052 ms, 3 days ago");
    keeping(lastLink(1052, NOW - DAY));
    expect(slowLinkHere(NOW)).toBe("last link 1052 ms, a day ago");
    keeping(lastLink(2621, NOW - 60_000));
    expect(slowLinkHere(NOW)).toBe("last link 2621 ms, today");
  });

  test("a slow link a week ago or more is tried again", () => {
    keeping(lastLink(2621, NOW - 7 * DAY));
    expect(slowLinkHere(NOW)).toBeNull();
    keeping(lastLink(2621, NOW - 30 * DAY));
    expect(slowLinkHere(NOW)).toBeNull();
  });

  test("a link kept in the future (the device's clock moved back) is tried again", () => {
    keeping(lastLink(2621, NOW + DAY));
    expect(slowLinkHere(NOW)).toBeNull();
  });

  test("nonsense kept, or nothing, keeps the floor on the card", () => {
    for (const text of ["{", "null", "42", '{"ms":"slow","at":1}', '{"ms":2621}', null]) {
      keeping(text);
      expect(slowLinkHere(NOW)).toBeNull();
    }
  });

  test("a browser with no storage, or one that refuses it, keeps the floor on the card", () => {
    outside.store = () => null;
    expect(slowLinkHere(NOW)).toBeNull();
    outside.store = () => {
      throw new Error("storage refused");
    };
    expect(slowLinkHere(NOW)).toBeNull();
  });
});

test("the first map can use a slow floor link, then remembers only its own links for a week", () => {
  keeping(lastLink(1427, NOW - DAY));
  expect(slowLinkHere(NOW, "map")).not.toBeNull();
  keepLink(25, NOW, "map");
  expect(slowLinkHere(NOW, "map")).toBeNull();
  expect(slowLinkHere(NOW)).not.toBeNull();
  keeping(null);
  keepLink(660, NOW, "map");
  expect(slowLinkHere(NOW, "map")).not.toBeNull();
  expect(slowLinkHere(NOW)).toBeNull();
  expect(slowLinkHere(NOW + 7 * DAY, "map")).toBeNull();
});

describe("the floor's link time kept for a device", () => {
  test("a link the page waited for keeps the time since it was sent", () => {
    const link = new LinkTime();
    link.sent(100, false);
    link.notYet();
    expect(link.done(1300)).toBe(1200);
  });

  test("a link done at the page's first look held nothing up", () => {
    const link = new LinkTime();
    link.sent(100, false);
    expect(link.done(900)).toBe(0);
  });

  test("a page hidden while the card linked keeps nothing, however long the tab lay in the background", () => {
    const link = new LinkTime();
    link.sent(100, false);
    link.notYet();
    link.hid();
    expect(link.done(300_100)).toBeNull();
  });

  test("a page opened in a background tab keeps nothing", () => {
    const link = new LinkTime();
    link.sent(100, true);
    expect(link.done(60_100)).toBeNull();
  });

  test("a link sent again, the page shown, is timed again", () => {
    const link = new LinkTime();
    link.sent(100, true);
    link.sent(500, false);
    link.notYet();
    expect(link.done(900)).toBe(400);
  });
});

test("ground pictures and the floor texture agree on every deposit and on bare tiles", () => {
  const deposit = Uint8Array.of(...LYING.map(item), NONE, item("oil"));
  const land = { ...LAND, w: deposit.length, h: 1, deposit };
  const tiles = yardTiles(land, () => false);
  expect([...deposit].map((_, i) => rawAt(land, i))).toEqual([...LYING, null, null]);
  expect(tiles.filter((_, i) => i % 4 === 0)).toEqual(Uint8Array.of(...LYING.map((_, i) => i + 1), 0, 0));
});
