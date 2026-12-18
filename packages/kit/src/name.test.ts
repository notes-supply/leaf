import { expect, test } from "bun:test";

import { gameContract } from "../../../contracts/game.ts";
import { describe } from "./card.ts";
import { readPlayerName, titleRef } from "./name.ts";
import { isRecord } from "./net.ts";
import { readTitles } from "./settings.ts";

const contract = gameContract();
function body(key: string) {
  const got = contract[key];
  if (!isRecord(got) || !isRecord(got.body)) throw new Error(key);
  return got.body;
}

test("a name on a claim opens the card of the accolade earned on that date", () => {
  const { claims } = body("GET /v1/game/world");
  const claim: unknown = Array.isArray(claims) ? claims[0] : null;
  if (!isRecord(claim)) throw new Error("no claim");
  const player = readPlayerName(claim);
  expect(player.name).toBe("Alice");
  if (!player.title) throw new Error("no title");
  const card = describe(titleRef(player.title));
  expect(card?.name).toBe("Founder");
  expect(card?.glance).toBe("Had a yard before the country opened.");
  expect(card?.tag).toBe("25 Nov 2026");
  expect(readPlayerName({ name: "Bob", title: { id: "unknown", at: 1 } })).toEqual({ name: "Bob" });
});

test("settings read the titles held, taken off and put back on from Leaf's answers", () => {
  const got = readTitles(body("GET /v1/game/me/titles"));
  expect(got).toEqual({ held: ["founder"], worn: "founder" });
  expect(readTitles(body("DELETE /v1/game/me/title"))).toEqual({ held: ["founder"], worn: null });
  expect(readTitles(body("PUT /v1/game/me/title/founder"))).toEqual(got);
});

test("a worn Works title opens its accolade with the original date and how it was earned", () => {
  for (const id of ["makes-everything", "all-on-one-plot"] as const) {
    const title = readPlayerName({ title: { id, at: Date.UTC(2026, 11, 18) } }).title;
    if (!title) throw new Error("Missing title");
    const card = describe(titleRef(title));
    expect(card?.name).toBe(id === "makes-everything" ? "Makes Everything" : "All on One Plot");
    expect(card?.glance).toContain("every good");
    expect(card?.tag).toBe("18 Dec 2026");
  }
});
