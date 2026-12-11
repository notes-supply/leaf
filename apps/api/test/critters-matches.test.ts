import { afterEach, beforeEach, describe, expect, it } from "bun:test";

import { type PlayerId, playerId } from "@sequoia-leaf/core";
import { decodeState, encodeState, newState, type State } from "@sequoia-leaf/critters";
import { xpAt } from "@sequoia-leaf/critters/grow.ts";
import { Schema } from "effect";

import { fakeBackend, sessionOf, testLeaf } from "./support.ts";

// Matches through Leaf's play service: a party of 3 is kept as its owner's command leaves it, and another player's
// match meets it from the band's slot without touching their state.
const alice = playerId("20000000-0000-0000-0000-000000000001");
const bob = playerId("20000000-0000-0000-0000-000000000002");
const carol = playerId("20000000-0000-0000-0000-000000000003");
type Who = "alice" | "bob" | "carol";
const ids: Record<Who, PlayerId> = { alice, bob, carol };
/** Thursday 10 December 2026, 12:00 UTC. */
const T0 = Date.UTC(2026, 11, 10, 12);

const clock = { now: T0 };
let leaf: ReturnType<typeof testLeaf>;
let app: ReturnType<ReturnType<typeof testLeaf>["app"]>;

beforeEach(() => {
  clock.now = T0;
  const { fetcher } = fakeBackend({
    "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")),
    "bob-token": () => Response.json(sessionOf(bob, "Bob", "RECRUIT")),
    "carol-token": () => Response.json(sessionOf(carol, "Carol", null)),
  });
  leaf = testLeaf(clock, fetcher);
  app = leaf.app();
});
afterEach(async () => {
  await app.dispose();
  await leaf.dispose();
});

let made = 0;
const Played = Schema.Struct({
  results: Schema.Array(
    Schema.Union([
      Schema.Struct({ id: Schema.String, notes: Schema.Array(Schema.Unknown) }),
      Schema.Struct({ id: Schema.String, refused: Schema.String }),
    ]),
  ),
});
async function play(who: Who, ...commands: readonly object[]) {
  clock.now += 1000;
  const response = await app.request("/v1/game/play/critters", {
    method: "POST",
    headers: { Authorization: `Bearer ${who}-token`, "Content-Type": "application/json" },
    body: JSON.stringify({ player: ids[who], commands: commands.map((c) => Object.assign({ id: `c-${++made}` }, c)) }),
  });
  expect(response.status).toBe(200);
  return Schema.decodeUnknownSync(Played)(await response.json()).results;
}

/** Three critters at a level, only the first in the party, stored as Leaf keeps them. */
async function seed(player: PlayerId, level: number) {
  const hollow = ["tump", "smudge", "hush"].map((species, i) => ({
    n: i + 1,
    species,
    moonlit: false,
    xp: xpAt(level),
    met: { at: T0, place: "start", by: player, n: i + 1 },
  }));
  const state: State = { ...newState({ now: T0 }), hollow, party: [1], next: 4 };
  await leaf.query(
    (sql) => sql`
      INSERT INTO play_state (player_id, game, rev, state, updated_at, guest)
      VALUES (${player}, 'critters', 1, ${encodeState(state)}, ${T0}, 0)
    `,
  );
}

const stored = async (player: PlayerId): Promise<string> => {
  const [row] = await leaf.query(
    (sql) =>
      sql<{ readonly state: string }>`SELECT state FROM play_state WHERE player_id = ${player} AND game = 'critters'`,
  );
  return row?.state ?? "";
};

describe("matches through Leaf's play service", () => {
  it("keeps a party of 3, meets it from another player's match, and leaves its owner's state as it was", async () => {
    await seed(alice, 12);
    await seed(bob, 12);
    expect(await play("bob", { do: "party", ns: [1, 2, 3] })).toMatchObject([{ notes: [{ t: "party" }] }]);
    const kept = await leaf.query(
      (sql) => sql<{ readonly slot: string }>`SELECT slot FROM play_kept WHERE game = 'critters' ORDER BY slot`,
    );
    expect(kept.map((row) => row.slot)).toEqual([`band:${Math.floor(36 / 30)}`, `of:${bob}`]);
    const bobs = await stored(bob);

    const theirs = [{ species: "tump" }, { species: "smudge" }, { species: "hush" }];
    expect(await play("alice", { do: "party", ns: [1, 2, 3] }, { do: "match" })).toMatchObject([
      { notes: [{ t: "party" }] },
      { notes: [{ t: "matched", match: { kind: "match", with: { id: bob }, theirs } }] },
    ]);
    expect(await stored(bob)).toBe(bobs);
    const rating = decodeState(await stored(alice))?.battles.rating;
    expect(rating).not.toBe(1000);

    // Bob was met last, and nobody else is in the band; Carol has no party kept to spar with.
    expect(await play("alice", { do: "match" }, { do: "spar", with: carol }, { do: "spar", with: bob })).toMatchObject([
      { refused: "nobody_to_meet" },
      { refused: "no_party_kept" },
      { notes: [{ t: "matched" }] },
    ]);

    const board = await app.request("/v1/game/play/critters/standings", {
      headers: { Authorization: "Bearer carol-token" },
    });
    expect(await board.json()).toMatchObject({ top: [{ id: alice, score: rating }] });
  });
});
