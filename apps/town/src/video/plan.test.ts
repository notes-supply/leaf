import { describe, expect, test } from "bun:test";

import type { PullsNote, Rarity } from "@sequoia-leaf/pulls";
import { eraAt } from "@sequoia-leaf/raid/content/releases.ts";

import { type Clip, clipsOf, fileOf, type Pooled, shownOrder } from "./plan.ts";

const pulled = (prize: string, rarity: Rarity, have = 1): PullsNote => ({ t: "pull", prize, rarity, have });
const grove: Pooled = { pool: "grove", person: null, people: [], era: eraAt(0) };
const stands = (id: string) => [
  { id: "groot-night", from: 0, until: 1, headliner: { id, name: id }, called: [], cast: [] },
];
const keyOf = (clip: Clip | undefined): string => (clip === undefined || clip.kind === "card" ? "" : clip.key);

describe("a roll's video", () => {
  test("shows the prizes commonest first, those alike in the order they were drawn", () => {
    const notes = [
      pulled("figure:a", "Treant"),
      pulled("figure:b", "Sapling"),
      pulled("figure:c", "Leafkin"),
      pulled("figure:d", "Sapling"),
    ];
    expect(shownOrder(notes).map((n) => n.prize)).toEqual(["figure:c", "figure:b", "figure:d", "figure:a"]);
  });

  test("is the tell, a reveal for each prize in the order shown, then the card", () => {
    const clips = clipsOf({ ...grove, notes: [pulled("figure:a", "Druid"), pulled("figure:b", "Leafkin")] }, "v1");
    expect(clips.map((c) => (c.kind === "reveal" ? c.note.prize : c.kind))).toEqual([
      "tell",
      "figure:b",
      "figure:a",
      "card",
    ]);
  });

  test("shares its tell with every roll of the same rarities in the same pool, in any order", () => {
    const one = clipsOf({ ...grove, notes: [pulled("figure:a", "Druid"), pulled("figure:b", "Leafkin")] }, "v1");
    const two = clipsOf({ ...grove, notes: [pulled("figure:c", "Leafkin"), pulled("figure:d", "Druid")] }, "v1");
    const banner = clipsOf(
      { ...grove, pool: "groot-night", notes: [pulled("figure:c", "Leafkin"), pulled("figure:d", "Druid")] },
      "v1",
    );
    expect(keyOf(one[0])).toBe(keyOf(two[0]));
    expect(keyOf(banner[0])).not.toBe(keyOf(one[0]));
  });

  test("shares a figure's reveal across pools, and tells a new one from a copy", () => {
    const fromGrove = clipsOf({ ...grove, notes: [pulled("figure:a", "Sprite")] }, "v1");
    const fromBanner = clipsOf(
      { ...grove, pool: "groot-night", person: "p1", notes: [pulled("figure:a", "Sprite")] },
      "v1",
    );
    const copy = clipsOf({ ...grove, notes: [pulled("figure:a", "Sprite", 4)] }, "v1");
    expect(keyOf(fromGrove[1])).toBe(keyOf(fromBanner[1]));
    expect(keyOf(copy[1])).not.toBe(keyOf(fromGrove[1]));
  });

  test("draws a headliner's reveal again for another member standing for the banner", () => {
    const notes = [pulled("headliner:groot-night", "Yggdrasil")];
    const one = clipsOf({ ...grove, pool: "groot-night", person: "p1", people: stands("p1"), notes }, "v1");
    const other = clipsOf({ ...grove, pool: "groot-night", person: "p2", people: stands("p2"), notes }, "v1");
    expect(keyOf(one[1])).not.toBe(keyOf(other[1]));
  });

  test("never reuses a clip drawn by other drawings", () => {
    const notes = [pulled("figure:a", "Sprite")];
    const before = clipsOf({ ...grove, notes }, "v1");
    const after = clipsOf({ ...grove, notes }, "v2");
    expect(fileOf(keyOf(before[1]))).not.toBe(fileOf(keyOf(after[1])));
    expect(fileOf(keyOf(before[0]))).not.toBe(fileOf(keyOf(after[0])));
  });
});
