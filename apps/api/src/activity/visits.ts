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

/** Somebody whose stay in a place Leaf records: who they are now, and what their page said it is on, if it did. */
export interface Visitor {
  readonly playerId: PlayerId;
  readonly username: string;
  readonly guest: boolean;
  readonly device: Device | null;
}

/**
 * How Leaf knows a player is somewhere: a live room of the place, on a Leaf that is running, has
 * them (`room`: everybody in it sees them, and Leaf hears what they do); or their page says so
 * (`call`). It is what everybody is told of them (`Present.live`), so it is never left saying a room
 * has somebody whom none has (`keptBy`, `handOver`).
 */
type Source = "room" | "call";

/**
 * Where a player is: a place, and at a camp whose camp it is (`camp`, its owner's player id, as the
 * camp list and the camps' rooms name a camp) when their page said; null anywhere else. Another
 * camp is somewhere else, as another place is.
 */
export interface Spot {
  readonly place: string;
  readonly camp: PlayerId | null;
}

const OpenVisit = Schema.Struct({
  id: Schema.Int,
  sessionId: Schema.Int,
  playerId: PlayerUuid,
  place: Schema.String,
  /** Whose camp, at a camp, if the page said. */
  campOwner: Schema.NullOr(PlayerUuid),
  source: Schema.Literals(["room", "call"]),
  enteredAt: Schema.Int,
  heardAt: Schema.Int,
  /** When the player last did something, as Leaf had heard by then; null for not yet. */
  actedAt: Schema.NullOr(Schema.Int),
  /** The Leaf that heard of it last. */
  instance: Schema.String,
});
type OpenVisit = typeof OpenVisit.Type;

/**
 * Whether a live room of this Leaf has an open visit's player there: where a player is live, they
 * are, and everybody is told so (`Present.live`). A page of theirs with no room (another tab,
 * another device, one Leaf let go of) that calls from somewhere else does not move them out of it
 * (`arrive`): one place a player, the one their live connection is in. A room's visit another Leaf
 * heard of last is that Leaf's to vouch for, not this one's.
 */
const roomHas = (v: OpenVisit, instance: string): boolean => v.source === "room" && v.instance === instance;

/** The later of two times a player did something; null for neither. */
const laterOf = (a: number | null, b: number | null): number | null =>
  a === null ? b : b === null ? a : Math.max(a, b);

/** Whether an open visit is at `spot`: the same place, and the same camp or none. */
const isAt = (v: OpenVisit, spot: Spot): boolean => v.place === spot.place && v.campOwner === spot.camp;

/**
 * What keeps an open visit, heard of again from `source` by the Leaf `instance`: a room that hears
 * of it keeps it. A page's call leaves a room's visit the room's only on the Leaf whose room it is,
 * which closes it when they leave; heard by any other Leaf, no room of that Leaf has them, and it is
 * the page's from then.
 */
const keptBy = (v: OpenVisit, source: Source, instance: string): Source =>
  source === "room" || roomHas(v, instance) ? "room" : "call";

/** A player's newest visit, open (`leftAt` null) or closed. */
const NewestVisit = Schema.Struct({ ...OpenVisit.fields, leftAt: Schema.NullOr(Schema.Int) });

/**
 * The most visits one transaction writes or closes: a live room's word that everybody in it is
 * still there, the visits gone silent, or Leaf's farewell are written this many at a time, so that
 * no write of anybody else's waits for more. A visit's records come out the same whichever
 * transaction writes them: each player's are written in one.
 */
const AT_ONCE = 100;

/** Each minute, at most this many visits, and as many sessions, that ended 180 days ago are removed. */
const REMOVED_AT_ONCE = 1000;

/**
 * How long who is about, as read for one who asks (`lists`), is given to everybody else who asks:
 * a second. It is read again sooner once this Leaf has written a change to who is about (somebody
 * comes, goes, moves, says otherwise about staying, goes silent, or is back from being away), so
 * those are in every list given after they are written. What changes without a change being told
 * (when somebody here was last heard of, or last did something), and a change another Leaf writes
 * beside this one in a deploy, are at most a second old in it. Pages are told of every change, and
 * ask every 30 seconds at most.
 */
export const ABOUT_FRESH_MS = 1000;

/** Who is about as everybody is given it: Leaf's lists, when each of those here last did something, and when they were read. */
export interface Lists {
  readonly at: number;
  readonly here: Here;
  readonly acted: ReadonlyMap<string, number>;
}

/** How long a player has played a game, and been in it AFK, in milliseconds. */
export interface Time {
  readonly played: number;
  readonly afk: number;
}

const OPEN_COLUMNS = `id, session_id AS sessionId, player_id AS playerId, place, camp_owner AS campOwner, source,
  entered_at AS enteredAt, heard_at AS heardAt, acted_at AS actedAt, instance`;

/** What Visits reads, and the session it begins. */
const statements = (sql: SqlClient.SqlClient) => ({
  /** A player's newest visit, open or closed, as `last_visits` names it. */
  newestOf: SqlSchema.findOneOption({
    Request: Schema.String,
    Result: NewestVisit,
    execute: (playerId) => sql`
      SELECT ${sql.literal(OPEN_COLUMNS)}, left_at AS leftAt FROM visits
      WHERE id = (SELECT visit_id FROM last_visits WHERE player_id = ${playerId})
    `,
  }),
  /**
   * Up to `most` open visits last heard of at `heard` or before, the longest silent first. Named
   * to read the index of open visits by when they were heard of, which reads only those: left to
   * itself, SQLite reads every open visit by `visits_by_end` instead.
   */
  silentOpen: SqlSchema.findAll({
    Request: Schema.Struct({ heard: Schema.Int, most: Schema.Int }),
    Result: OpenVisit,
    execute: ({ heard, most }) => sql`
      SELECT ${sql.literal(OPEN_COLUMNS)} FROM visits INDEXED BY visits_open_by_heard
      WHERE left_at IS NULL AND heard_at <= ${heard}
      ORDER BY heard_at, id LIMIT ${most}
    `,
  }),
  /** Up to `most` open visits, any Leaf's, in order, after the one numbered `after`. */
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

/** What a player's visits are written with: the database and its statements, this Leaf, and what Leaf has heard players did. */
interface Writer {
  readonly sql: SqlClient.SqlClient;
  readonly rows: ReturnType<typeof statements>;
  readonly instance: string;
  /** When a visit's player last did something, as far as Leaf knows: this Leaf's word, or their visit's. */
  readonly actedOf: (visit: OpenVisit) => number | null;
  /** When a player last did something, as this Leaf has heard; null for not. */
  readonly heardActed: (playerId: string) => number | null;
  /** Tells of a change to who is about, once it is written, if there was one. */
  readonly tell: (changed: boolean) => Effect.Effect<void>;
  /**
   * What each player's page last said while a live room had them somewhere else (`arrive`), by
   * player: where, and when. It is where they are once they leave that room, if it was said in the
   * last 90 seconds (`leaveRoom`), so a page that says where it is going before its room hears it
   * has left loses nothing by the order the two come in.
   */
  readonly waiting: Map<string, { readonly who: Visitor; readonly spot: Spot; readonly at: number }>;
}

/**
 * A visit's `acted_at` set to `at` only when that is later than what is written, whoever writes it:
 * what a player last did only ever moves forward, though two Leafs write it in a deploy.
 */
const actedLater = (sql: SqlClient.SqlClient, at: number | null) =>
  sql`coalesce(max(acted_at, ${at}), acted_at, ${at})`;

/** Counts a visit's time from when it was last heard of to `to`: played, or AFK. */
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
    // The Tally's times, for the week as well as for all time.
    const stats = TIMED[game];
    if (stats) {
      yield* tally(w.sql, visit.playerId, stats.played, played, to);
      if (stats.afk) yield* tally(w.sql, visit.playerId, stats.afk, ms - played, to);
    }
  });

/** Closes a visit at `at` (never before it began), and adds its time to its session and its player. */
const close = (w: Writer, visit: OpenVisit, at: number) =>
  Effect.gen(function* () {
    const leftAt = Math.max(visit.enteredAt, at);
    yield* count(w, visit, leftAt);
    const seconds = visitSeconds(visit.enteredAt, leftAt);
    const path = `$."${visit.place}"`;
    // With what they last did, so that their next visit begins from it, whichever Leaf opens that.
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

/**
 * Opens a visit at `spot` for a player who has none open, who last did something at `actedAt`, in
 * their last session if it ended less than five minutes ago, or else in a new one.
 */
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

/**
 * Where Leaf has a player as word of them at `now` comes, from their newest visit: `later` when it
 * was heard of, or closed, after `now`, so that the word is older than what Leaf has heard of them
 * since and changes nothing (in a deploy, a room's word the Leaf stopping wrote late would give it
 * the visit back, or open one after they left); else at their open visit, if they have one; else
 * nowhere. An open visit gone silent closes first, at the last time it was heard of, and leaves
 * them nowhere (`closed`): nobody is heard of again in a visit gone silent, nor has its silence
 * counted, however soon the visits gone silent are closed for everybody else. Nowhere, what they
 * last did as their newest visit has it (`actedAt`) goes into the next.
 */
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

/**
 * A player is at `spot` now: their open visit there is heard of again, by this Leaf (and is the
 * room's, if this is the room), with their name and whether a guest as they are now; or the one
 * they have elsewhere (another place, or another camp) closes and one opens here. Not when Leaf
 * heard of them later than `now` (`standingAt`); and not when a page says so while a live room has
 * them somewhere else (`roomHas`): they stay where they are live, and what the page said waits for
 * them to leave it (`Writer.waiting`). A room's word always moves them. Says whether who is about
 * changed: they came, or what keeps their visit did (`keptBy`).
 */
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
    // What they last did goes with them: a Leaf that took over in a deploy knows it from their visits alone.
    const actedAt =
      standing.at === "visit" ? w.actedOf(standing.visit) : laterOf(w.heardActed(who.playerId), standing.actedAt);
    if (current !== null) yield* close(w, current, now);
    yield* open(w, who, spot, source, now, actedAt);
    return true;
  });

/** Removes up to `REMOVED_AT_ONCE` visits, and as many sessions, that ended 180 days before `now`, the oldest first. */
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
        // A session whose visits are not all removed yet waits, so that none goes with its visits.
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

/** When each of these players last did something, as far as Leaf knows: what this Leaf heard (`acted`), or their open visit's. */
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

/** Closes up to `AT_ONCE` visits gone silent by `now`, the longest silent first, each at the last time it was heard of; says how many. */
const closeSomeSilent = (w: Writer, now: number) =>
  Effect.flatMap(w.rows.silentOpen({ heard: now - VISIT_RULES.silentMs, most: AT_ONCE }), (visits) =>
    Effect.as(
      Effect.forEach(visits, (v) => close(w, v, v.heardAt), { discard: true }),
      visits.length,
    ),
  );

/**
 * Runs a change in one transaction, after closing up to `AT_ONCE` visits gone silent, and tells
 * of it once it is written if either changed who is about.
 */
const write = <E>(w: Writer, change: Effect.Effect<boolean, E>, now: number) =>
  w.sql
    .withTransaction(
      Effect.all([closeSomeSilent(w, now), change]).pipe(Effect.map(([silent, changed]) => silent > 0 || changed)),
    )
    .pipe(Effect.orDie, Effect.flatMap(w.tell));

/** Closes `AT_ONCE` visits a transaction, those `which` gives each time, at `at` of each, until it gives fewer. */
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

/**
 * Leaf is stopping, and no open visit closes for it: a deploy is nobody's leaving. Of each, what
 * its player last did, which this Leaf alone may have heard, is written if it is later than what
 * is there (`actedLater`), whichever Leaf heard of the visit last: one the next Leaf has taken
 * already loses nothing this one still had in memory. One this Leaf was the last to hear of stays
 * open for the next to go on with; a room of this Leaf's kept it, it is heard of once more, now,
 * its time counted, and is no room's from here (the rooms go with this Leaf). Whoever comes back to
 * the next Leaf is heard of in the same visit, with when it began and what they last did as they
 * were; whoever does not is closed by it at this moment, as any visit gone silent is at the last it
 * was heard of.
 */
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

/** Hands over every open visit (`handOver`), `AT_ONCE` a transaction, in their order. */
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

/** A player's page said they are at `spot` now, and whether they would stay (null: as they last said); says whether who is about changed. */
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

/**
 * A player has left a live room at `spot`: their visit there closes, if it is this Leaf's to close
 * (a player who has moved to another Leaf, in a deploy, is still there) and not on word older than
 * what Leaf has heard of them since. Where a page of theirs said they are meanwhile, in the last 90
 * seconds (`Writer.waiting`), they are from now. Says whether who is about changed.
 */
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
      // From when they left, or from when the page said so if that was after (a leaving written late).
      yield* open(w, said.who, said.spot, "call", Math.max(now, said.at), w.actedOf(standing.visit));
    }
    return true;
  });

/** Lists as read, and how many changes had been told before they were. */
type Read = Lists & { readonly told: number };

/** Whether lists read as `last` may be given again at `now`, `changes` changes having been told: none since, and less than `ABOUT_FRESH_MS` after. */
const stillFresh = (last: Read, now: number, changes: number) =>
  last.told === changes && now >= last.at && now < last.at + ABOUT_FRESH_MS;

/**
 * Who is about at `now` as everybody is given it (`Visits.lists`): read with `about` and
 * `lastActed`, and given again to whoever asks in the next `ABOUT_FRESH_MS`, unless a change has
 * been told since (`told`, counted before reading, so that one told meanwhile leaves them old).
 */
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

/**
 * Every stay of a player in one of the game's places (`visits`), the sittings they make up
 * (`sessions`: visits less than five minutes apart) and one row a player (`players_seen`), for the
 * staff's view of who played (`GET /v1/game/admin/activity`); and each player's time in each game,
 * for good (`time_in`), for their card.
 *
 * Every stretch of a visit, from when it was last heard of to when it is heard of again or closes,
 * is time played in its place's game (`GAME_AT`), or time AFK when the player had done nothing
 * Leaf heard of for `afkMs` before it began (`playing`). What they do is told as it happens
 * (`acted`: a command, a move, an act), kept in memory, and written on their open visit each time
 * it is heard of, so that a Leaf taking over in a deploy goes on from it.
 *
 * A visit opens when a player comes into a live room of a place, or when their page says it is
 * there (`PUT /v1/game/presence`), and is heard of again while they stay: by the room every half
 * minute, and by each of the page's calls. It closes when they leave the room (or their grace runs
 * out), when they go somewhere else, or, not heard of for 90 seconds, at the last time it was. A
 * deploy closes none: the Leaf stopping hands its open visits over (`handOver`), and the next goes
 * on with each as its player comes back, so a visit's beginning and its end are the player's. A
 * player has one open visit at most: coming somewhere closes the one anywhere else. Where a live
 * room has them, they are: a page of theirs with no room, calling from somewhere else, does not
 * move them out of it (`roomHas`), so everybody reads one place of them. At a camp, a
 * visit is in one camp, as the page says (`Spot`): going to another is coming somewhere else. Word of a
 * player older than the last Leaf heard of them (a room's, written late) moves them nowhere.
 *
 * Each player's newest visit is also where everybody else sees them (`about`, from `last_visits`,
 * which the database keeps), and the only thing that says so: here, since when, and whether a live
 * room has them (`Source`); or gone, and when they left; with whether their character stays in
 * town after they go, as their page last said (`players_seen.stay`; yes until it says). Every
 * change to it (somebody comes, goes, is somewhere else, comes into a live room or is no longer in
 * one, says otherwise about staying, or is back from being away) is told on `changes` once it is
 * written; a burst may be heard as one. Sessions
 * and players are kept up to date as visits open and close, in the same transaction, and a
 * player's name and whether a guest each time Leaf hears of them. A visit belongs to the Leaf
 * process (`LeafInstance`) that last heard of it, so that a player who moves to the new container
 * in a deploy takes their open visit with them. Each write closes up to `AT_ONCE` visits gone
 * silent first, and the minute's upkeep the rest (`closeSilent`) and removes what has been kept
 * 180 days (`removeOld`). A database failure is a defect.
 */
export class Visits extends Context.Service<
  Visits,
  {
    /** A player's page said they are at `spot` now, and whether they would stay (null: as they last said). */
    readonly called: (who: Visitor, spot: Spot, stay: boolean | null, now: number) => Effect.Effect<void>;
    /** Players are in a live room at `spot` now (the town's, a camp's): just come in, or still there. Written `AT_ONCE` players a transaction. */
    readonly inRoom: (who: readonly Visitor[], spot: Spot, now: number) => Effect.Effect<void>;
    /** A player has left a live room at `spot`. Nothing changes if Leaf has heard since that they are somewhere else. */
    readonly leftRoom: (playerId: PlayerId, spot: Spot, now: number) => Effect.Effect<void>;
    /**
     * Leaf is stopping: every open visit this Leaf was the last to hear of is handed over to the
     * next (`handOver`), open. One another Leaf has heard of since is that Leaf's already, and is
     * written only what this Leaf heard its player do, if that is later.
     */
    readonly handOver: (now: number) => Effect.Effect<void>;
    /** Closes every open visit not heard of for 90 seconds, at the last time it was, `AT_ONCE` a transaction. */
    readonly closeSilent: (now: number) => Effect.Effect<void>;
    /** Removes up to `REMOVED_AT_ONCE` visits, and as many sessions, that ended 180 days before `now`; players stay. */
    readonly removeOld: (now: number) => Effect.Effect<void>;
    /**
     * A player did something at `now`: a command that is not a chore, or in a live room a move or an
     * act. Back from being away until then, as far as this Leaf knows (`away`), it is told on `changes`.
     */
    readonly acted: (playerId: PlayerId, now: number) => Effect.Effect<void>;
    /** Who is about at `now`, from each player's newest visit (`hereFrom`), read in one statement. */
    readonly about: (now: number) => Effect.Effect<Here>;
    /** How many are here at `now` in each place, everybody counted (`about` lists 50 at most). */
    readonly byPlace: (now: number) => Effect.Effect<Readonly<Record<string, number>>>;
    /**
     * Who is about at `now` as everybody is given it: `about`, and `lastActed` of those here, as read
     * for whoever asked first in the last `ABOUT_FRESH_MS`, unless a change has been told since.
     */
    readonly lists: (now: number) => Effect.Effect<Lists>;
    /** Hears of every change to who is about, once it is written; a burst of them may be heard as one. */
    readonly changes: Effect.Effect<PubSub.Subscription<void>, never, Scope.Scope>;
    /** When each of these players last did something, as far as Leaf knows: this Leaf's word, or their open visit's. */
    readonly lastActed: (playerIds: readonly string[]) => Effect.Effect<ReadonlyMap<string, number>>;
    /** How long a player has played each game, and been in it AFK, by game. */
    readonly timeOf: (playerId: PlayerId) => Effect.Effect<ReadonlyMap<string, Time>>;
  }
>()("leaf/Visits") {
  static readonly layer = Layer.effect(
    Visits,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const instance = yield* LeafInstance;
      // Only that something changed is told, so one waiting is as good as many.
      const news = yield* PubSub.sliding<void>(1);
      /** How many changes have been told. */
      const told = yield* Ref.make(0);
      /** When each player last did something, as this Leaf has heard. */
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
      // Members, and each camp's owner, are named as everywhere else (Leaf's names, else Mojang's), so the camp list
      // and the boards agree with the town.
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
            // Back from being away: told to every page, so that nobody shows them away a moment longer.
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
