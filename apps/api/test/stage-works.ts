import type { PlayerId } from "@sequoia-leaf/core";
import { ALL_ITEMS, clockOf, deliver, FACTORY, GOALS, here, itemName, stepTo, type Yard } from "@sequoia-leaf/factory";
import { fillHand, isStage, staged } from "@sequoia-leaf/factory/test/yards.ts";
import { Clock, Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { keepStaged } from "./stage-kept.ts";

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown, most: number): number | null =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= most ? v : null;

const tester = (now: number, seed: number) => ({
  now,
  player: { id: "tester", guest: false },
  seed,
  room: 0,
  awards: [],
  postcards: {},
});

const given = (next: Yard, was: Yard | null, now: number): Yard =>
  Object.assign(next, { at: now, bank: was?.bank ?? 0 });

function step(y: Yard | null, op: Record<string, unknown>, now: number): Yard | null {
  const next =
    op.yard === "new" ? FACTORY.create(tester(now, 20_261_122)) : isStage(op.yard) ? staged(op.yard) : undefined;
  if (next !== undefined) return given(next, y, now);
  if (!y) return y;
  const away = whole(op.away, 7 * 24 * 60);
  if (away !== null) {
    y.seen = here(y);
    y.at -= away * 60_000;
    FACTORY.advance(y, tester(now, 0));
  }
  if (op.feed === true) fillHand(y);
  const but = isRecord(op.feed) && isRecord(op.feed.but) ? op.feed.but : null;
  if (but && y.hand !== -1) {
    const want = GOALS[y.hand]?.want;
    for (const n of ALL_ITEMS) {
      const kept = whole(but[itemName(n)], 1e6) ?? 0;
      deliver(y, n, (want?.[n] ?? 0) - (y.got[y.hand]?.[n] ?? 0) - kept);
    }
  }
  const order = y.board[whole(op.fill, 3) ?? -1];
  const hand = y.hand === -1 ? null : GOALS[y.hand];
  const got = y.hand === -1 ? null : y.got[y.hand];
  if (order)
    for (const n of ALL_ITEMS) {
      const left = (order.want[n] ?? 0) - (order.filled[n] ?? 0);
      const first = Math.max(0, (hand?.want[n] ?? 0) - (got?.[n] ?? 0));
      if (left > 0) deliver(y, n, left + first);
    }
  return y;
}

export interface Other {
  readonly id: PlayerId;
  readonly guest: boolean;
}

export const stageWorks = (playerId: PlayerId, ops: readonly unknown[], others: readonly Other[]) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const stored = yield* SqlSchema.findOneOption({
      Request: Schema.String,
      Result: Schema.Struct({ rev: Schema.Int, state: Schema.String }),
      execute: (player) => sql`SELECT rev, state FROM play_state WHERE player_id = ${player} AND game = 'works'`,
    })(playerId);
    const now = yield* Clock.currentTimeMillis;
    let yard = Option.isSome(stored) ? FACTORY.decode(stored.value.state) : null;
    if (yard) stepTo(yard, clockOf(yard, now));
    for (const op of ops) {
      if (!isRecord(op)) continue;
      if (typeof op.text === "string") {
        const next = FACTORY.decode(op.text);
        yard = next === null ? yard : given(next, yard, now);
        continue;
      }
      if (!Array.isArray(op.others)) {
        yard = step(yard, op, now);
        continue;
      }
      yield* sql`DELETE FROM standings WHERE game = 'works' AND player_id != ${playerId}`;
      for (const [n, other] of others.entries()) {
        const coins = whole(op.others[n], 1e9);
        if (coins === null) continue;
        const tier = Math.min(4, Math.floor(coins / 3000));
        yield* sql`
          INSERT INTO standings (player_id, game, score, also, guest, updated_at)
          VALUES (${other.id}, 'works', ${coins}, ${JSON.stringify({ tier })}, ${other.guest ? 1 : 0}, ${now - others.length + n})
        `;
      }
    }
    if (!yard) return null;
    const text = FACTORY.encode(yard);
    yield* keepStaged(playerId, "works", text, FACTORY.postcard?.(yard), now);
    const standing = FACTORY.standing?.(yard);
    if (standing) {
      yield* sql`
        INSERT OR REPLACE INTO standings (player_id, game, score, also, guest, updated_at)
        VALUES (${playerId}, 'works', ${standing.score}, ${JSON.stringify(standing.also)}, 0, ${now})
      `;
    }
    return null;
  });
