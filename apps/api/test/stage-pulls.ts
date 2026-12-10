import type { PlayerId } from "@sequoia-leaf/core";
import { BANNERS, PULLS, type Pulls, rarityOf } from "@sequoia-leaf/pulls";
import { Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { keepStaged } from "./stage-kept.ts";
import type { Other } from "./stage-works.ts";

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown, most: number): number | null =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= most ? v : null;

function step(s: Pulls, op: Record<string, unknown>, now: number): void {
  const banner = s.counters.banner;
  banner.top = whole(op.top, 79) ?? banner.top;
  banner.mid = whole(op.mid, 9) ?? banner.mid;
  if (typeof op.owed === "boolean") banner.owed = op.owed;
  s.counters.grove.top = whole(op.groveTop, 79) ?? s.counters.grove.top;
  s.seeds = whole(op.seeds, 1e6) ?? s.seeds;
  s.free.waiting = whole(op.free, 7) ?? s.free.waiting;
  // `ago`: how many hours before now these were pulled, and `pool` where from; `looked`, how many hours ago the collection was last looked at.
  const at = now - (whole(op.ago, 1e5) ?? 0) * 3_600_000;
  for (const prize of Array.isArray(op.have) ? op.have : []) {
    if (typeof prize !== "string" || rarityOf(prize) === undefined) continue;
    s.have[prize] = (s.have[prize] ?? 0) + 1;
    s.history.push({ prize, pool: typeof op.pool === "string" ? op.pool : "grove", at, top: 1 });
    s.pulls += 1;
  }
  const looked = whole(op.looked, 1e5);
  if (looked !== null) s.looked = now - looked * 3_600_000;
  if (Array.isArray(op.showcase)) s.showcase = op.showcase.filter((p): p is string => typeof p === "string");
}

export const stagePulls = (playerId: PlayerId, ops: readonly unknown[], others: readonly Other[], now: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const banner = BANNERS[0]?.id ?? "";
    for (const op of ops) {
      if (!isRecord(op) || !("headliner" in op)) continue;
      const person = others[whole(op.headliner, others.length) ?? -1];
      yield* sql`DELETE FROM banner_people WHERE banner = ${banner}`;
      if (person) yield* sql`INSERT INTO banner_people (banner, player_id) VALUES (${banner}, ${person.id})`;
    }
    const stored = yield* SqlSchema.findOneOption({
      Request: Schema.String,
      Result: Schema.Struct({ rev: Schema.Int, state: Schema.String }),
      execute: (player) => sql`SELECT rev, state FROM play_state WHERE player_id = ${player} AND game = 'pulls'`,
    })(playerId);
    const kept = Option.isSome(stored) ? PULLS.decode(stored.value.state) : null;
    const created = (): Pulls => ({
      ...PULLS.create({
        now,
        player: { id: playerId, guest: false },
        seed: 20_261_122,
        room: 0,
        awards: [],
        postcards: {},
      }),
      pulls: kept?.pulls ?? 0,
    });
    let s = kept ?? created();
    for (const op of ops) {
      if (!isRecord(op)) continue;
      if (op.fresh === true) s = created();
      step(s, op, now);
    }
    const text = PULLS.encode(s);
    yield* keepStaged(playerId, "pulls", text, undefined, now);
    return { counters: s.counters, seeds: s.seeds, free: s.free.waiting, prizes: Object.keys(s.have).length };
  });
