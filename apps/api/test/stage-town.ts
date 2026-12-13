import {
  DAY_MS,
  DEFAULT_RULES,
  nextTimedWindowAt,
  openQuestBook,
  type PlayerId,
  type Quest,
  timedTemplateFor,
  timedWindowAt,
} from "@sequoia-leaf/core";
import { TOWN, type Town } from "@sequoia-leaf/town";
import { freeSpot, PETS, store } from "@sequoia-leaf/town/camp.ts";
import { GIFTS } from "@sequoia-leaf/town/folk.ts";
import { BOX, letter } from "@sequoia-leaf/town/mail.ts";
import { THINGS } from "@sequoia-leaf/town/things.ts";
import { Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { Quests } from "../src/quests/store.ts";
import { keepStaged } from "./stage-kept.ts";
import type { Other } from "./stage-works.ts";

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown, most: number): number | null =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= most ? v : null;

const LIVED = [
  "lantern-post",
  "lantern-post",
  "paper-lantern",
  "candle-stump",
  "bench",
  "rocker",
  "picnic",
  "rug-woven",
  "flower-pot",
  "flower-pot",
  "potted-fern",
  "sunflower",
  "toadstool",
  "berry-bush",
  "pumpkin",
  "worm-pot",
  "barrel",
  "gnome",
  "gnome-fishing",
  "crab-statue",
  "wind-chime",
  "birdhouse",
  "bird-bath",
  "well",
  "pennant",
  "bunting",
  "weathervane",
  "picket",
  "picket",
  "log-fence",
  "stepping-stones",
] as const;

function liveIn(s: Town, many: number = LIVED.length): void {
  LIVED.slice(0, many).forEach((id, i) => {
    const near = { x: 8 + ((i * 7) % 36), y: 17 + ((i * 5) % 18) };
    const spot = freeSpot(s.camp.placed, id, near);
    if (spot) s.camp.placed.push({ n: s.made++, id, x: spot.x, y: spot.y, t: 0, s: i % 3 === 0 ? 1 : 0 });
  });
  s.camp.tray = { cushion: 2, glowcap: 1, "rug-moss": 1 };
  s.camp.fresh = [];
  for (const id of ["lantern-post", "toadstool", "sapling"]) store(s.camp, id);
  s.camp.first = "cat";
  s.camp.greeted = Math.max(s.camp.greeted, 2);
}

/** Things for the court inside the gate and for the meadow, each near a square: seats for callers, and what a meadow is for. */
const GROWN: readonly (readonly [id: string, x: number, y: number])[] = [
  ["bench", 55, 23],
  ["bench", 55, 32],
  ["lantern-post", 49, 30],
  ["flower-pot", 50, 23],
  ["picnic", 12, 45],
  ["hammock", 41, 46],
  ["flower-bed", 9, 51],
  ["sapling", 46, 42],
  ["bunting", 34, 41],
  ["lantern-post", 18, 48],
  ["lantern-post", 35, 51],
  ["log-seat", 24, 54],
];

/** The camp's newer ground lived in too: seats in the court, the meadow furnished, and a collection stood round its ring of stones. */
function growInto(s: Town): void {
  const put = (id: string, near: { x: number; y: number }): void => {
    const spot = freeSpot(s.camp.placed, id, near);
    if (spot) s.camp.placed.push({ n: s.made++, id, x: spot.x, y: spot.y, t: 0, s: 0 });
  };
  for (const [id, x, y] of GROWN) put(id, { x, y });
  const figures = THINGS.filter((t) => t.kind === "characters").slice(0, 10);
  figures.forEach((t, i) => {
    const a = (i / figures.length) * Math.PI * 2 + 0.3;
    put(t.id, { x: Math.round(26 + Math.cos(a) * 6), y: Math.round(48 + Math.sin(a) * 4) });
  });
}

function step(s: Town, op: Record<string, unknown>, now: number): void {
  if (op.lived === true) liveIn(s);
  if (op.grown === true) growInto(s);
  const kinds = whole(op.tray, THINGS.length) ?? 0;
  for (const [i, thing] of THINGS.filter((t) => !t.rooted)
    .slice(0, kinds)
    .entries())
    s.camp.tray[thing.id] = 1 + (i % 3);
  if (op.caller === true) s.nextCall = now;
  const away = whole(op.away, 30 * 24 * 60);
  if (away !== null) {
    s.seenAt = Math.max(1, now - away * 60_000);
    s.welcomedDay = Math.floor((now - DAY_MS) / DAY_MS);
  }
  if (op.mailbox === "full")
    for (let i = s.camp.letters.length; i < BOX; i++)
      s.camp.letters.push(
        letter(
          `stage-${now}-${i}`,
          "Pipwick",
          "Left this where the gnome couldn't get it.",
          GIFTS[i % GIFTS.length] ?? "pinecone",
        ),
      );
}

const timedEarly = (playerId: PlayerId, now: number) =>
  Effect.gen(function* () {
    const rules = DEFAULT_RULES.quests;
    const timed = rules.timed;
    if (timed === undefined || timedWindowAt(now, timed) !== undefined) return;
    const template = timedTemplateFor(rules, Math.floor(nextTimedWindowAt(now, timed) / timed.everyMs));
    if (template === undefined) return;
    const quests = yield* Quests;
    const book = (yield* quests.book(playerId)) ?? openQuestBook(now);
    const quest: Quest = {
      slot: "timed",
      sequence: (book.latest.timed?.sequence ?? 0) + 1,
      templateId: template.id,
      goals: template.objectives.map((objective) => ({ objective, progress: 0 })),
      reward: template.reward,
      startedAt: now,
      expiresAt: now + timed.openMs,
      completedAt: null,
    };
    yield* quests.saveStep(playerId, { book, written: [quest], completed: [] }, now);
  });

export const stageTown = (playerId: PlayerId, ops: readonly unknown[], others: readonly Other[]) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const now = Date.now();
    for (const op of ops) {
      if (!isRecord(op) || !Array.isArray(op.others)) continue;
      for (const [i, other] of others.entries()) {
        const many = whole(op.others[i], LIVED.length);
        if (many === null) continue;
        const s = TOWN.create({ now, player: other, seed: 20_261_122 + i, room: 0, awards: [], postcards: {} });
        liveIn(s, many);
        s.camp.first = PETS[i % PETS.length] ?? "cat";
        const standing = TOWN.standing?.(s) ?? { score: 0, also: {} };
        yield* keepStaged(other.id, "town", TOWN.encode(s), undefined, now);
        yield* sql`
          INSERT OR REPLACE INTO standings (player_id, game, score, also, guest, updated_at)
          VALUES (${other.id}, 'town', ${standing.score}, ${JSON.stringify(standing.also)}, ${other.guest ? 1 : 0}, ${now})
        `;
      }
    }
    for (const op of ops) {
      if (!isRecord(op)) continue;
      for (const id of Array.isArray(op.won) ? op.won : []) {
        if (typeof id !== "string") continue;
        yield* sql`INSERT INTO awards (player_id, id, at) VALUES (${playerId}, ${id}, ${now}) ON CONFLICT DO NOTHING`;
      }
      if (op.timed === true) yield* timedEarly(playerId, now);
      const person = others[whole(op.headliner, others.length) ?? -1];
      if (person) {
        yield* sql`INSERT OR REPLACE INTO banner_people (banner, player_id) VALUES ('banner-1', ${person.id})`;
      }
    }
    for (const op of ops) {
      // The late-game journey starts with a purse large enough for three Sky Island flights.
      const coins = isRecord(op) ? whole(op.coins, 1e9) : null;
      if (coins === null || coins === 0) continue;
      yield* sql`INSERT OR IGNORE INTO coins (player_id, balance) VALUES (${playerId}, 0)`;
      yield* sql`
        INSERT INTO coin_entries (player_id, amount, reason, game, key, at, earned)
        VALUES (${playerId}, 300, 'Welcome to Guild Town', NULL, ${`welcome:${playerId}`}, ${now}, 0)
        ON CONFLICT (key) DO NOTHING
      `;
      yield* sql`
        INSERT INTO coin_entries (player_id, amount, reason, game, key, at, earned)
        VALUES (${playerId}, ${coins}, 'Staged for a tour', NULL, ${`stage:${playerId}:${now}:${coins}`}, ${now}, 0)
      `;
    }
    const stored = yield* SqlSchema.findOneOption({
      Request: Schema.String,
      Result: Schema.Struct({ rev: Schema.Int, state: Schema.String }),
      execute: (player) => sql`SELECT rev, state FROM play_state WHERE player_id = ${player} AND game = 'town'`,
    })(playerId);
    const kept = Option.isSome(stored) ? TOWN.decode(stored.value.state) : null;
    const created = (): Town => {
      const fresh = TOWN.create({
        now,
        player: { id: playerId, guest: false },
        seed: 20_261_122,
        room: 0,
        awards: [],
        postcards: {},
      });
      fresh.made = Math.max(fresh.made, kept?.made ?? 0);
      return fresh;
    };
    let s = kept ?? created();
    for (const op of ops) {
      if (!isRecord(op)) continue;
      if (op.fresh === true) s = created();
      step(s, op, now);
    }
    const text = TOWN.encode(s);
    yield* keepStaged(playerId, "town", text, undefined, now);
    return { placed: s.camp.placed.length, fresh: s.camp.fresh.length, letters: s.camp.letters.length };
  });
