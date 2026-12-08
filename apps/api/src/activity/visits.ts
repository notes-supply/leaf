import {
  away,
  type Device,
  DEVICES,
  GAME_AT,
  joinsSession,
  type PlayerId,
  playing,
  silentSince,
  TIMED,
  VISIT_RULES,
  visitSeconds,
} from "@sequoia-leaf/core";
import { Array as Arr, Context, Effect, Layer, Option, PubSub, Ref, Schema, type Scope } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { PlayerNames } from "../game/names.ts";
import { LeafInstance } from "../instance.ts";
import { tally } from "../tally/store.ts";
import { PlayerUuid } from "../wire.ts";
import { type Here, namedOnLists, nameLists, readByPlace, readHere } from "./here.ts";

export interface Visitor {
  readonly playerId: PlayerId;
  readonly username: string;
  readonly guest: boolean;
  readonly device: Device | null;
}

type Source = "room" | "call";

export interface Spot {
  readonly place: string;
  readonly camp: PlayerId | null;
}

const OpenVisit = Schema.Struct({
  id: Schema.Int,
  sessionId: Schema.Int,
  playerId: PlayerUuid,
  place: Schema.String,
  campOwner: Schema.NullOr(PlayerUuid),
  source: Schema.Literals(["room", "call"]),
  enteredAt: Schema.Int,
  heardAt: Schema.Int,
  actedAt: Schema.NullOr(Schema.Int),
  instance: Schema.String,
});
type OpenVisit = typeof OpenVisit.Type;

const roomHas = (v: OpenVisit, instance: string): boolean => v.source === "room" && v.instance === instance;

const laterOf = (a: number | null, b: number | null): number | null =>
  a === null ? b : b === null ? a : Math.max(a, b);

const isAt = (v: OpenVisit, spot: Spot): boolean => v.place === spot.place && v.campOwner === spot.camp;

const keptBy = (v: OpenVisit, source: Source, instance: string): Source =>
  source === "room" || roomHas(v, instance) ? "room" : "call";

const NewestVisit = Schema.Struct({ ...OpenVisit.fields, leftAt: Schema.NullOr(Schema.Int) });

const AT_ONCE = 100;

const REMOVED_AT_ONCE = 1000;

export const ABOUT_FRESH_MS = 1000;

export interface Lists {
  readonly at: number;
  readonly here: Here;
  readonly acted: ReadonlyMap<string, number>;
}

export interface Time {
  readonly played: number;
  readonly afk: number;
}

const OPEN_COLUMNS = `id, session_id AS sessionId, player_id AS playerId, place, camp_owner AS campOwner, source,
  entered_at AS enteredAt, heard_at AS heardAt, acted_at AS actedAt, instance`;

const statements = (sql: SqlClient.SqlClient) => ({
  newestOf: SqlSchema.findOneOption({
    Request: Schema.String,
    Result: NewestVisit,
    execute: (playerId) => sql`
      SELECT ${sql.literal(OPEN_COLUMNS)}, left_at AS leftAt FROM visits
      WHERE id = (SELECT visit_id FROM last_visits WHERE player_id = ${playerId})
    `,
  }),
  silentOpen: SqlSchema.findAll({
    Request: Schema.Struct({ heard: Schema.Int, most: Schema.Int }),
    Result: OpenVisit,
    execute: ({ heard, most }) => sql`
      SELECT ${sql.literal(OPEN_COLUMNS)} FROM visits INDEXED BY visits_open_by_heard
      WHERE left_at IS NULL AND heard_at <= ${heard}
      ORDER BY heard_at, id LIMIT ${most}
    `,
  }),
  openAfter: SqlSchema.findAll({
    Request: Schema.Struct({ after: Schema.Int, most: Schema.Int }),
    Result: OpenVisit,
    execute: ({ after, most }) => sql`
      SELECT ${sql.literal(OPEN_COLUMNS)} FROM visits WHERE left_at IS NULL AND id > ${after}
      ORDER BY id LIMIT ${most}
    `,
  }),
  lastSession: SqlSchema.findOneOption({
    Request: Schema.String,
    Result: Schema.Struct({ id: Schema.Int, endedAt: Schema.NullOr(Schema.Int) }),
    execute: (playerId) => sql`
      SELECT id, ended_at AS endedAt FROM sessions WHERE player_id = ${playerId}
      ORDER BY started_at DESC, id DESC LIMIT 1
    `,
  }),
  beginSession: SqlSchema.findOne({
    Request: Schema.Struct({
      playerId: Schema.String,
      guest: Schema.Boolean,
      at: Schema.Int,
      device: Schema.NullOr(Schema.Literals(DEVICES)),
    }),
    Result: Schema.Struct({ id: Schema.Int }),
    execute: ({ playerId, guest, at, device }) => sql`
      INSERT INTO sessions (player_id, guest, started_at, device)
      VALUES (${playerId}, ${guest ? 1 : 0}, ${at}, ${device})
      RETURNING id
    `,
  }),
  openActed: SqlSchema.findAll({
    Request: Schema.Array(Schema.String),
    Result: Schema.Struct({ playerId: Schema.String, actedAt: Schema.NullOr(Schema.Int) }),
    execute: (ids) => sql`
      SELECT player_id AS playerId, acted_at AS actedAt FROM visits
      WHERE left_at IS NULL AND ${sql.in("player_id", ids)}
    `,
  }),
  timeOf: SqlSchema.findAll({
    Request: Schema.String,
    Result: Schema.Struct({ game: Schema.String, played: Schema.Int, afk: Schema.Int }),
    execute: (playerId) =>
      sql`SELECT game, played_ms AS played, afk_ms AS afk FROM time_in WHERE player_id = ${playerId} ORDER BY game`,
  }),
});

interface Writer {
  readonly sql: SqlClient.SqlClient;
  readonly rows: ReturnType<typeof statements>;
  readonly instance: string;
  readonly actedOf: (visit: OpenVisit) => number | null;
  readonly heardActed: (playerId: string) => number | null;
  readonly tell: (changed: boolean) => Effect.Effect<void>;
  readonly waiting: Map<string, { readonly who: Visitor; readonly spot: Spot; readonly at: number }>;
}

// What a player last did only ever moves forward, though two Leafs write it in a deploy.
const actedLater = (sql: SqlClient.SqlClient, at: number | null) =>
  sql`coalesce(max(acted_at, ${at}), acted_at, ${at})`;

const count = (w: Writer, visit: OpenVisit, to: number) =>
  Effect.gen(function* () {
    const ms = to - visit.heardAt;
    if (ms <= 0) return;
    const game = GAME_AT[visit.place] ?? visit.place;
    const played = playing(visit.heardAt, w.actedOf(visit), VISIT_RULES) ? ms : 0;
    yield* w.sql`
      INSERT INTO time_in (player_id, game, played_ms, afk_ms)
      VALUES (${visit.playerId}, ${game}, ${played}, ${ms - played})
      ON CONFLICT (player_id, game) DO UPDATE SET
        played_ms = played_ms + excluded.played_ms, afk_ms = afk_ms + excluded.afk_ms
    `;
    const stats = TIMED[game];
    if (stats) {
      yield* tally(w.sql, visit.playerId, stats.played, played, to);
      if (stats.afk) yield* tally(w.sql, visit.playerId, stats.afk, ms - played, to);
    }
  });

const close = (w: Writer, visit: OpenVisit, at: number) =>
  Effect.gen(function* () {
    const leftAt = Math.max(visit.enteredAt, at);
    yield* count(w, visit, leftAt);
    const seconds = visitSeconds(visit.enteredAt, leftAt);
    const path = `$."${visit.place}"`;
    yield* w.sql`
      UPDATE visits SET left_at = ${leftAt}, seconds = ${seconds}, acted_at = ${actedLater(w.sql, w.actedOf(visit))}
      WHERE id = ${visit.id}
    `;
    yield* w.sql`
      UPDATE sessions SET ended_at = ${leftAt}, seconds = seconds + ${seconds},
        places = json_set(places, ${path}, coalesce(json_extract(places, ${path}), 0) + ${seconds})
      WHERE id = ${visit.sessionId}
    `;
    yield* w.sql`
      UPDATE players_seen SET seconds_total = seconds_total + ${seconds}, last_seen_at = max(last_seen_at, ${leftAt})
      WHERE player_id = ${visit.playerId}
    `;
  });

const open = (w: Writer, who: Visitor, spot: Spot, source: Source, at: number, actedAt: number | null) =>
  Effect.gen(function* () {
    const guest = who.guest ? 1 : 0;
    const last = yield* w.rows.lastSession(who.playerId);
    const joined = Option.isSome(last) && joinsSession(last.value.endedAt, at, VISIT_RULES) ? last : Option.none();
    if (Option.isSome(joined)) {
      yield* w.sql`
        UPDATE sessions SET ended_at = NULL, guest = ${guest}, device = coalesce(device, ${who.device})
        WHERE id = ${joined.value.id}
      `;
    }
    const sessionId = Option.isSome(joined)
      ? joined.value.id
      : (yield* w.rows.beginSession({ playerId: who.playerId, guest: who.guest, at, device: who.device })).id;
    yield* w.sql`
      INSERT INTO visits (session_id, player_id, guest, place, camp_owner, source, entered_at, heard_at, acted_at, instance)
      VALUES (${sessionId}, ${who.playerId}, ${guest}, ${spot.place}, ${spot.camp}, ${source}, ${at}, ${at}, ${actedAt},
              ${w.instance})
    `;
    yield* w.sql`
      INSERT INTO players_seen (player_id, name, guest, first_seen_at, last_seen_at, sessions)
      VALUES (${who.playerId}, ${who.username}, ${guest}, ${at}, ${at}, ${Option.isSome(joined) ? 0 : 1})
      ON CONFLICT (player_id) DO UPDATE SET
        name = excluded.name, guest = excluded.guest,
        first_seen_at = min(first_seen_at, excluded.first_seen_at),
        last_seen_at = max(last_seen_at, excluded.last_seen_at),
        sessions = sessions + excluded.sessions
    `;
  });

type Standing =
  | { readonly at: "later" }
  | { readonly at: "visit"; readonly visit: OpenVisit }
  | { readonly at: "nowhere"; readonly closed: boolean; readonly actedAt: number | null };

const standingAt = (w: Writer, playerId: string, now: number) =>
  Effect.flatMap(w.rows.newestOf(playerId), (newest) => {
    if (Option.isNone(newest)) return Effect.succeed<Standing>({ at: "nowhere", closed: false, actedAt: null });
    const visit = newest.value;
    if (Math.max(visit.heardAt, visit.leftAt ?? visit.heardAt) > now) return Effect.succeed<Standing>({ at: "later" });
    const actedAt = w.actedOf(visit);
    if (visit.leftAt !== null) return Effect.succeed<Standing>({ at: "nowhere", closed: false, actedAt });
    if (silentSince(visit.heardAt, now, VISIT_RULES)) {
      return Effect.as(close(w, visit, visit.heardAt), { at: "nowhere", closed: true, actedAt } satisfies Standing);
    }
    return Effect.succeed<Standing>({ at: "visit", visit });
  });

const arrive = (w: Writer, who: Visitor, spot: Spot, source: Source, now: number) =>
  Effect.gen(function* () {
    const standing = yield* standingAt(w, who.playerId, now);
    if (standing.at === "later") return false;
    const current = standing.at === "visit" ? standing.visit : null;
    if (current !== null && source === "call" && !isAt(current, spot) && roomHas(current, w.instance)) {
      w.waiting.set(who.playerId, { who, spot, at: now });
      return false;
    }
    if (source === "call") w.waiting.delete(who.playerId);
    if (current !== null && isAt(current, spot)) {
      const kept = keptBy(current, source, w.instance);
      const guest = who.guest ? 1 : 0;
      yield* count(w, current, now);
      yield* w.sql`
        UPDATE visits SET heard_at = ${now}, acted_at = ${actedLater(w.sql, w.actedOf(current))},
          source = ${kept}, guest = ${guest}, instance = ${w.instance}
        WHERE id = ${current.id}
      `;
      yield* w.sql`
        UPDATE players_seen SET name = ${who.username}, guest = ${guest}
        WHERE player_id = ${who.playerId} AND (name <> ${who.username} OR guest <> ${guest})
      `;
      return kept !== current.source;
    }
    const actedAt =
      standing.at === "visit" ? w.actedOf(standing.visit) : laterOf(w.heardActed(who.playerId), standing.actedAt);
    if (current !== null) yield* close(w, current, now);
    yield* open(w, who, spot, source, now, actedAt);
    return true;
  });

const removeOld = (sql: SqlClient.SqlClient, now: number) =>
  sql
    .withTransaction(
      Effect.gen(function* () {
        const before = now - VISIT_RULES.keptMs;
        yield* sql`
          DELETE FROM visits WHERE id IN (
            SELECT id FROM visits WHERE left_at < ${before} ORDER BY left_at LIMIT ${REMOVED_AT_ONCE}
          )
        `;
        yield* sql`
          DELETE FROM sessions WHERE id IN (
            SELECT id FROM sessions AS s WHERE ended_at < ${before}
              AND NOT EXISTS (SELECT 1 FROM visits WHERE session_id = s.id)
            ORDER BY ended_at LIMIT ${REMOVED_AT_ONCE}
          )
        `;
      }),
    )
    .pipe(Effect.orDie);

const lastActed = (w: Writer, acted: ReadonlyMap<string, number>, playerIds: readonly string[]) =>
  playerIds.length === 0
    ? Effect.succeed(new Map<string, number>())
    : w.rows.openActed(playerIds).pipe(
        Effect.map((found) => {
          const out = new Map<string, number>();
          for (const id of playerIds) {
            const heard = acted.get(id);
            if (heard !== undefined) out.set(id, heard);
          }
          for (const row of found) {
            if (row.actedAt !== null) out.set(row.playerId, Math.max(row.actedAt, out.get(row.playerId) ?? 0));
          }
          return out;
        }),
        Effect.orDie,
      );

const closeSomeSilent = (w: Writer, now: number) =>
  Effect.flatMap(w.rows.silentOpen({ heard: now - VISIT_RULES.silentMs, most: AT_ONCE }), (visits) =>
    Effect.as(
      Effect.forEach(visits, (v) => close(w, v, v.heardAt), { discard: true }),
      visits.length,
    ),
  );

const write = <E>(w: Writer, change: Effect.Effect<boolean, E>, now: number) =>
  w.sql
    .withTransaction(
      Effect.all([closeSomeSilent(w, now), change]).pipe(Effect.map(([silent, changed]) => silent > 0 || changed)),
    )
    .pipe(Effect.orDie, Effect.flatMap(w.tell));

const closeInParts = <E>(w: Writer, which: Effect.Effect<readonly OpenVisit[], E>, at: (v: OpenVisit) => number) =>
  w.sql
    .withTransaction(
      Effect.flatMap(which, (visits) =>
        Effect.as(
          Effect.forEach(visits, (v) => close(w, v, at(v)), { discard: true }),
          visits.length,
        ),
      ),
    )
    .pipe(
      Effect.orDie,
      Effect.tap((closed) => w.tell(closed > 0)),
      Effect.repeat({ while: (closed) => closed === AT_ONCE }),
      Effect.asVoid,
    );

const handOver = (w: Writer, visit: OpenVisit, now: number) =>
  Effect.gen(function* () {
    const acted = actedLater(w.sql, w.actedOf(visit));
    if (visit.instance !== w.instance) {
      yield* w.sql`UPDATE visits SET acted_at = ${acted} WHERE id = ${visit.id}`;
      return;
    }
    const kept = visit.source === "room" && !silentSince(visit.heardAt, now, VISIT_RULES);
    if (kept) yield* count(w, visit, now);
    yield* w.sql`
      UPDATE visits SET heard_at = ${kept ? now : visit.heardAt}, acted_at = ${acted}, source = 'call'
      WHERE id = ${visit.id}
    `;
  });

const handOverAll = (w: Writer, now: number, after = 0): Effect.Effect<void> =>
  w.sql
    .withTransaction(
      Effect.tap(w.rows.openAfter({ after, most: AT_ONCE }), (visits) =>
        Effect.forEach(visits, (v) => handOver(w, v, now), { discard: true }),
      ),
    )
    .pipe(
      Effect.orDie,
      Effect.flatMap((visits) => {
        const last = visits.at(-1);
        return last !== undefined && visits.length === AT_ONCE ? handOverAll(w, now, last.id) : Effect.void;
      }),
    );

const pageSaid = (w: Writer, who: Visitor, spot: Spot, stay: boolean | null, now: number) =>
  Effect.gen(function* () {
    const moved = yield* arrive(w, who, spot, "call", now);
    if (stay === null) return moved;
    const said = yield* w.sql`
      UPDATE players_seen SET stay = ${stay ? 1 : 0} WHERE player_id = ${who.playerId} AND stay <> ${stay ? 1 : 0}
      RETURNING player_id
    `;
    return moved || said.length > 0;
  });

const leaveRoom = (w: Writer, playerId: string, spot: Spot, now: number) =>
  Effect.gen(function* () {
    const standing = yield* standingAt(w, playerId, now);
    if (standing.at !== "visit" || !isAt(standing.visit, spot) || !roomHas(standing.visit, w.instance)) {
      return standing.at === "nowhere" && standing.closed;
    }
    yield* close(w, standing.visit, now);
    const said = w.waiting.get(playerId);
    w.waiting.delete(playerId);
    if (said !== undefined && !silentSince(said.at, now, VISIT_RULES)) {
      yield* open(w, said.who, said.spot, "call", Math.max(now, said.at), w.actedOf(standing.visit));
    }
    return true;
  });

type Read = Lists & { readonly told: number };

const stillFresh = (last: Read, now: number, changes: number) =>
  last.told === changes && now >= last.at && now < last.at + ABOUT_FRESH_MS;

const sharedLists = (
  w: Writer,
  about: (now: number) => Effect.Effect<Here>,
  acted: ReadonlyMap<string, number>,
  told: Ref.Ref<number>,
) =>
  Effect.map(
    Ref.make(Option.none<Read>()),
    (read) => (now: number) =>
      Effect.gen(function* () {
        const changes = yield* Ref.get(told);
        const last = yield* Ref.get(read);
        if (Option.isSome(last) && stillFresh(last.value, now, changes)) return last.value;
        const here = yield* about(now);
        const players = here.present.map((p) => p.playerId);
        const lists = { at: now, here, acted: yield* lastActed(w, acted, players) };
        yield* Ref.set(read, Option.some({ ...lists, told: changes }));
        return lists;
      }),
  );

export class Visits extends Context.Service<
  Visits,
  {
    readonly called: (who: Visitor, spot: Spot, stay: boolean | null, now: number) => Effect.Effect<void>;
    readonly inRoom: (who: readonly Visitor[], spot: Spot, now: number) => Effect.Effect<void>;
    readonly leftRoom: (playerId: PlayerId, spot: Spot, now: number) => Effect.Effect<void>;
    readonly handOver: (now: number) => Effect.Effect<void>;
    readonly closeSilent: (now: number) => Effect.Effect<void>;
    readonly removeOld: (now: number) => Effect.Effect<void>;
    readonly acted: (playerId: PlayerId, now: number) => Effect.Effect<void>;
    readonly about: (now: number) => Effect.Effect<Here>;
    readonly byPlace: (now: number) => Effect.Effect<Readonly<Record<string, number>>>;
    readonly lists: (now: number) => Effect.Effect<Lists>;
    readonly changes: Effect.Effect<PubSub.Subscription<void>, never, Scope.Scope>;
    readonly lastActed: (playerIds: readonly string[]) => Effect.Effect<ReadonlyMap<string, number>>;
    readonly timeOf: (playerId: PlayerId) => Effect.Effect<ReadonlyMap<string, Time>>;
  }
>()("leaf/Visits") {
  static readonly layer = Layer.effect(
    Visits,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const instance = yield* LeafInstance;
      const news = yield* PubSub.sliding<void>(1);
      const told = yield* Ref.make(0);
      const acted = new Map<string, number>();
      const w: Writer = {
        sql,
        rows: statements(sql),
        instance,
        actedOf: (visit) => {
          const heard = acted.get(visit.playerId);
          return heard === undefined ? visit.actedAt : Math.max(heard, visit.actedAt ?? heard);
        },
        heardActed: (playerId) => acted.get(playerId) ?? null,
        waiting: new Map(),
        tell: (changed) =>
          changed
            ? Effect.andThen(
                Ref.update(told, (n) => n + 1),
                PubSub.publish(news, undefined),
              )
            : Effect.void,
      };
      const names = yield* PlayerNames;
      const read = readHere(sql);
      const about = (now: number) =>
        Effect.flatMap(read(now), (here) =>
          Effect.map(names.of(namedOnLists(here)), (named) => nameLists(here, named)),
        );
      return Visits.of({
        called: (who, spot, stay, now) => write(w, pageSaid(w, who, spot, stay, now), now),
        inRoom: (who, spot, now) =>
          Effect.forEach(
            Arr.chunksOf(who, AT_ONCE),
            (some) =>
              write(
                w,
                Effect.map(
                  Effect.forEach(some, (v) => arrive(w, v, spot, "room", now)),
                  (moved) => moved.some(Boolean),
                ),
                now,
              ),
            { discard: true },
          ),
        leftRoom: (playerId, spot, now) => write(w, leaveRoom(w, playerId, spot, now), now),
        handOver: (now) => handOverAll(w, now),
        closeSilent: (now) =>
          closeInParts(w, w.rows.silentOpen({ heard: now - VISIT_RULES.silentMs, most: AT_ONCE }), (v) => v.heardAt),
        removeOld: (now) => removeOld(sql, now),
        acted: (playerId, now) =>
          Effect.suspend(() => {
            const before = acted.get(playerId);
            acted.set(playerId, Math.max(now, before ?? now));
            return w.tell(away(before ?? null, now, VISIT_RULES));
          }),
        about,
        byPlace: readByPlace(sql),
        lists: yield* sharedLists(w, about, acted, told),
        changes: PubSub.subscribe(news),
        lastActed: (playerIds) => lastActed(w, acted, playerIds),
        timeOf: (playerId) =>
          w.rows.timeOf(playerId).pipe(
            Effect.map((found) => new Map(found.map(({ game, ...time }) => [game, time]))),
            Effect.orDie,
          ),
      });
    }),
  );
}
