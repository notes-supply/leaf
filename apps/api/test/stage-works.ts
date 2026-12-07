/**
 * Staging a moment in Tester's yard, for the screenshot tours: what play does not reach by itself
 * (a yard part-way through the tiers, or a new one; a time away; a standing order filled; the yard's
 * home taken on a capital home site). Only the play server on this machine (`play.ts`) serves it, at
 * `POST /test/play/works`; the guild's own Leaf has no such route.
 */
import type { PlayerId } from "@sequoia-leaf/core";
import {
  ALL_ITEMS,
  clockOf,
  deliver,
  FACTORY,
  GOALS,
  here,
  itemName,
  type Land,
  landFromRecord,
  landsNamed,
  stepTo,
  type Yard,
} from "@sequoia-leaf/factory";
import { outpostsYard } from "@sequoia-leaf/factory/test/outposts-stage.ts";
import { fillHand, isStage, staged } from "@sequoia-leaf/factory/test/yards.ts";
import type { Region } from "@sequoia-leaf/land";
import { Clock, Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { LandRecords } from "../src/play/lands.ts";
import { keepStaged } from "./stage-kept.ts";
import {
  capitalIn,
  lastPlaced,
  openPastTheStamp,
  pastTheStamp,
  type Sited,
  takeSite,
  type Which,
} from "./stage-site.ts";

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

/**
 * Does one staging step to a yard: `{ yard: "mid" }` puts a yard built by commands in its place
 * (`staged` in the rules' test yards: `"small"`, `"short"`, `"mid"`, `"hall"`, `"study"`, `"gate"`, `"large"`; or `"new"`, a new
 * one; or `"outposts"`, a yard of tier 7 for trying outposts: Coins for them, a little star crystal
 * and an outpost clearing's goods in crates, `outposts-stage.ts`), and `{ text: "..." }` any yard as its kept text, counting its Coins on from the one it
 * replaces; `{ away: minutes }` has its owner leave it that long ago, and runs it every tick since as
 * Leaf would have; `{ fill: n }` sends the depot what the nth standing order still wants, and what
 * the node in hand wants of the same things first; `{ feed: true }` sends the depot what the node in
 * hand still wants (`fillHand`), so that it is finished, paid and logged as in play; and
 * `{ feed: { but: { hamper: 3 } } }` sends it all of that but so many of the things named, so that
 * the yard's own line brings the last of them and the page sees the node finished. Each arrives
 * through the rules' own function for a thing reaching the depot (`deliver`): a stage is a yard the
 * rules could have made.
 */
/** A yard put in another's place: it counts its Coins on from the one it replaces, so that no Coins key is made twice; otherwise as given, its owner's last visit with it. */
const given = (next: Yard, was: Yard | null, now: number): Yard =>
  Object.assign(next, { at: now, bank: was?.bank ?? 0 });

function step(y: Yard | null, op: Record<string, unknown>, now: number): Yard | null {
  const next =
    op.yard === "new"
      ? FACTORY.create(tester(now, 20_261_122))
      : op.yard === "outposts"
        ? outpostsYard()
        : isStage(op.yard)
          ? staged(op.yard)
          : undefined;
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

/** A player's yard as Leaf keeps it now, read on its land records; null for none, or one that does not read. */
const storedYard = (player: PlayerId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{
      state: string;
    }>`SELECT state FROM play_state WHERE player_id = ${player} AND game = 'works'`;
    const state = rows[0]?.state;
    return state === undefined ? null : yield* readKept(state);
  });

/** A kept yard read on the land it names, from the records Leaf keeps (`LandRecords`); null if it does not read. */
const readKept = (text: string) =>
  Effect.gen(function* () {
    const named = yield* (yield* LandRecords).named(landsNamed(text));
    const lands = new Map<string, Land>();
    for (const [id, body] of "records" in named ? named.records : []) {
      const land = landFromRecord(body, id);
      if (land) lands.set(id, land);
    }
    return FACTORY.decode(text, lands);
  });

/** Somebody else the play server knows, whose yard can be put on the board. */
export interface Other {
  readonly id: PlayerId;
  readonly guest: boolean;
}

/**
 * Stages each step in order in Tester's yard, as one change, and writes where it stands as a batch
 * would. `{ others: [coins, ...] }` puts the yards of `others` on the Works' board instead of any
 * there before: the nth has earned that many Coins, a little before the one after it.
 * `{ open: true }` puts its natural plots past the stamp up for sale (`openPastTheStamp`); with
 * the country open (`plans`, the plan's parts), `{ place: { site: n } }` or `{ place: { near: n } }`
 * places it on a real home site of the capital (`stage-site.ts`; `{ place: { beside: n } }` on the one
 * nearest site n, a neighbour's), and answers which and its box.
 */
export const stageWorks = (
  playerId: PlayerId,
  ops: readonly unknown[],
  others: readonly Other[],
  plans?: string,
  name = "Tester",
  /** The capital's region the sites are chosen in: by default, opened from `plans` (`capitalIn`); a test's own. */
  capital?: Region,
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const stored = yield* SqlSchema.findOneOption({
      Request: Schema.String,
      Result: Schema.Struct({ rev: Schema.Int, state: Schema.String }),
      execute: (player) => sql`SELECT rev, state FROM play_state WHERE player_id = ${player} AND game = 'works'`,
    })(playerId);
    // Leaf's own clock: a yard staged is at Leaf's moment, whatever the machine's (`play.ts --still` holds it).
    const now = yield* Clock.currentTimeMillis;
    // The yard at Leaf's tick now, as the page shows it: a read runs it on without keeping what it
    // ran, so what is stored may be behind.
    let yard = Option.isSome(stored) ? yield* readKept(stored.value.state) : null;
    if (yard) stepTo(yard, clockOf(yard, now));
    let sited: Sited | null = null;
    let refused: string | null = null;
    for (const op of ops) {
      if (!isRecord(op)) continue;
      // The land past the stamp for sale, on a yard already in its home (one taken by Leaf's own call).
      if (op.open === true && yard) {
        openPastTheStamp(yard);
        continue;
      }
      const which = siteAsked(op.place);
      const region = capital ?? (plans === undefined ? undefined : capitalIn(plans));
      if (which !== null && yard && region !== undefined) {
        // The home taken as a member takes one; the yard read back as Leaf kept it on its site.
        const did = yield* takeSite(playerId, yard, region, which, now, name);
        if ("refused" in did) {
          refused = did.refused;
          continue;
        }
        const kept = yield* storedYard(playerId);
        if (kept === null) continue;
        pastTheStamp(kept, which);
        [yard, sited, refused] = [kept, did.sited, null];
        lastPlaced.set(playerId, did.sited);
        continue;
      }
      // A yard given as text is read on Leaf's land records, so that one with outposts reads as kept; a
      // new one on the rules' own land reads without them.
      if (typeof op.text === "string") {
        const next = (yield* readKept(op.text)) ?? FACTORY.decode(op.text);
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
    return sited === null ? (refused === null ? null : { refused }) : { sited };
  });

/** A site asked for by `{ place: { site: n } }`, `{ place: { near: n } }` or `{ place: { beside: n } }`, with `open` and `own` (`stage-site.ts`); null for anything else. */
function siteAsked(v: unknown): Which | null {
  if (!isRecord(v)) return null;
  const site = whole(v.site, Number.MAX_SAFE_INTEGER);
  const beside = whole(v.beside, Number.MAX_SAFE_INTEGER);
  const near = whole(v.near, 1000);
  const also = { open: v.open === true, own: whole(v.own, 64) ?? 0 };
  if (site !== null) return { site, ...also };
  if (beside !== null) return { beside, ...also };
  return near === null ? null : { near, ...also };
}
