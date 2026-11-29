/**
 * The patch notes, posted to Discord by Leaf's bot: each note the town's News tab shows
 * (`apps/town/notes/<id>.json`, the one source) is one message in `AppConfig.notesChannel`
 * (#leafing-in-the-wind), posted once its `at` has come by Leaf's clock. Only notes from
 * `NOTES_FROM` on are posted; older ones never are.
 *
 * Leaf keeps each message in `announcements` as `note:<id>`, with a digest of what it says: a note
 * whose words change later has its message edited, never posted again, and a message someone
 * deleted stays deleted. During a deploy two Leafs run on one database, so a Leaf claims a note's
 * row (one transaction) before it posts, and only the one that claimed it posts. A post Discord did
 * not take gives the claim back for the next minute; one whose answer was lost carries the note's
 * own nonce, so Discord keeps the first and drops the repeat. A claim left by a Leaf that stopped
 * mid-post is taken over once stale.
 */
import { createHash } from "node:crypto";
import { join } from "node:path";

import { Clock, Duration, Effect, FileSystem, Option, Redacted, Schema } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import { SqlClient, SqlSchema } from "effect/sql";

import { AppConfig, DISCORD_API } from "../config.ts";
import type { JobRun } from "../metrics.ts";

/** Notes due from this moment on are posted; none from before it ever is (when this began). */
export const NOTES_FROM = Date.parse("2026-11-30T00:00Z");

/** The town's notes, beside this app in the repository and in the image. */
export const NOTES_DIR = join(import.meta.dir, "..", "..", "..", "town", "notes");

/** The last line of every message: where the rest of the news is. */
const MORE = "More in Leaf's News: https://leaf.seqwawa.com/play/town/";

/** The most a Discord message may say. */
const LONGEST = 2000;

/** How long a claim stands before another Leaf may take it over: far past one call's timeout. */
const CLAIM_MS = 2 * 60_000;

/** How long one call to Discord may take. */
const TIMEOUT = Duration.seconds(10);

/** Discord's flag that leaves a message without link previews, so the town's link stays a line. */
const SUPPRESS_EMBEDS = 1 << 2;

/** An ISO time, such as `2026-11-30T00:05Z`. */
const IsoTime = Schema.String.check(
  Schema.makeFilter((at) => !Number.isNaN(Date.parse(at)), { expected: "an ISO time" }),
);

/** A patch note, as its file has it. */
export const PatchNote = Schema.Struct({
  id: Schema.String,
  at: IsoTime,
  title: Schema.String,
  lines: Schema.Array(Schema.String),
  more: Schema.optional(Schema.Array(Schema.Struct({ head: Schema.String, points: Schema.Array(Schema.String) }))),
});
export type PatchNote = typeof PatchNote.Type;
const readNote = Schema.decodeUnknownEffect(Schema.fromJsonString(PatchNote));

/** A note's file could not be read, or does not read as a note. */
export class NotesUnreadable extends Schema.TaggedError<NotesUnreadable>()("NotesUnreadable", {
  file: Schema.String,
  cause: Schema.Defect(),
}) {}

/** Every note in a directory of them, by file name. */
export const readNotes = (directory: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const names = yield* fs
      .readDirectory(directory)
      .pipe(Effect.mapError((cause) => new NotesUnreadable({ file: directory, cause })));
    return yield* Effect.forEach(names.filter((name) => name.endsWith(".json")).toSorted(), (name) =>
      fs.readFileString(join(directory, name)).pipe(
        Effect.flatMap(readNote),
        Effect.mapError((cause) => new NotesUnreadable({ file: name, cause })),
      ),
    );
  });

/** A piece of a message: a paragraph or a bullet, what goes before it, and whether it heads a part. */
interface Piece {
  readonly text: string;
  readonly before: string;
  readonly head?: true;
}

/**
 * A note as a Discord message: its title in bold, each line a paragraph, each part of its full notes
 * a bold heading over its points as bullets, then where to read more. Longer than Discord takes, it
 * is cut after the last whole paragraph or bullet that fits, never after a heading alone.
 */
export function messageOf(note: PatchNote): string {
  const pieces: Piece[] = [{ text: `**${note.title}**`, before: "" }];
  for (const text of note.lines) pieces.push({ text, before: "\n\n" });
  for (const part of note.more ?? []) {
    pieces.push({ text: `**${part.head}**`, before: "\n\n", head: true });
    for (const point of part.points) pieces.push({ text: `- ${point}`, before: "\n" });
  }
  const room = LONGEST - MORE.length - 2;
  let length = 0;
  let kept = 0;
  for (const piece of pieces) {
    const added = piece.before.length + piece.text.length;
    if (length + added > room) break;
    length += added;
    kept++;
  }
  if (kept < pieces.length && pieces[kept - 1]?.head === true) kept--;
  const body = pieces
    .slice(0, kept)
    .map((piece) => piece.before + piece.text)
    .join("");
  return body === "" ? MORE : `${body}\n\n${MORE}`;
}

/** A digest of what a message says. */
const digestOf = (content: string) => createHash("sha256").update(content).digest("hex");

/** What Discord answers a post or an edit with: the message, of which Leaf keeps the id and words. */
const Message = Schema.Struct({ id: Schema.NonEmptyString, content: Schema.String });

/** Discord's error body, of what Leaf reads: how long to wait on a 429. */
const readError = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Struct({ retry_after: Schema.optional(Schema.Number) })),
);

/** What came of a call to Discord: the message as it now is, the message gone, or refused. */
type Sent =
  | { readonly kind: "done"; readonly id: string; readonly content: string }
  | { readonly kind: "gone" }
  | { readonly kind: "refused"; readonly status: number | null; readonly retryAfter: number | null };

const answerOf = (response: HttpClientResponse.HttpClientResponse) =>
  Effect.gen(function* () {
    if (response.status >= 200 && response.status < 300) {
      const message = yield* HttpClientResponse.schemaBodyJson(Message)(response);
      return { kind: "done", id: message.id, content: message.content } satisfies Sent;
    }
    if (response.status === 404) return { kind: "gone" } satisfies Sent;
    const error = Option.getOrUndefined(readError(yield* Effect.orElseSucceed(response.text, () => "")));
    return { kind: "refused", status: response.status, retryAfter: error?.retry_after ?? null } satisfies Sent;
  });

/** Posts and edits messages in a channel as the bot, pinging nobody and showing no link previews. */
const channelOf = (client: HttpClient.HttpClient, channel: string, token: Redacted.Redacted) => {
  const messages = `${DISCORD_API}/channels/${channel}/messages`;
  const call = (request: HttpClientRequest.HttpClientRequest, content: string, extra: object = {}) =>
    client
      .execute(
        request.pipe(
          HttpClientRequest.setHeader("authorization", `Bot ${Redacted.value(token)}`),
          HttpClientRequest.bodyJsonUnsafe({
            content,
            allowed_mentions: { parse: [] },
            flags: SUPPRESS_EMBEDS,
            ...extra,
          }),
        ),
      )
      .pipe(
        Effect.flatMap(answerOf),
        Effect.timeout(TIMEOUT),
        Effect.catch(() => Effect.succeed<Sent>({ kind: "refused", status: null, retryAfter: null })),
      );
  return {
    /** Posts a message; the same `nonce` within minutes gives back the first message, not a second. */
    post: (content: string, nonce: string) =>
      Effect.map(
        call(HttpClientRequest.post(messages), content, { nonce, enforce_nonce: true }),
        // No channel to post in is a refusal like any other.
        (sent): Sent => (sent.kind === "gone" ? { kind: "refused", status: 404, retryAfter: null } : sent),
      ),
    edit: (messageId: string, content: string) => call(HttpClientRequest.patch(`${messages}/${messageId}`), content),
  };
};

/** A note's row as kept: the message (empty while a Leaf has claimed it to post), its digest, and since when. */
const Kept = Schema.Struct({
  name: Schema.String,
  messageId: Schema.String,
  digest: Schema.String,
  updatedAt: Schema.Number,
});
type Kept = typeof Kept.Type;

/** The notes' rows in `announcements`, as of one run at `now`. */
const rowsOf = (sql: SqlClient.SqlClient, now: number) => {
  const all = SqlSchema.findAll({
    Request: Schema.Void,
    Result: Kept,
    execute: () => sql`
      SELECT name, message_id AS messageId, digest, updated_at AS updatedAt
      FROM announcements WHERE name LIKE 'note:%'
    `,
  });
  const one = SqlSchema.findOneOption({
    Request: Schema.String,
    Result: Kept,
    execute: (name) => sql`
      SELECT name, message_id AS messageId, digest, updated_at AS updatedAt FROM announcements WHERE name = ${name}
    `,
  });
  return {
    /** Every note's row, by name. */
    kept: Effect.map(all(undefined), (rows) => new Map(rows.map((row) => [row.name, row]))).pipe(Effect.orDie),
    /** Claims a note to post, unless another Leaf posted it or holds a claim that is not stale. */
    claim: (name: string) =>
      Effect.gen(function* () {
        const row = yield* one(name);
        if (Option.isSome(row) && (row.value.messageId !== "" || row.value.updatedAt > now - CLAIM_MS)) return false;
        yield* sql`
          INSERT INTO announcements (name, message_id, digest, updated_at) VALUES (${name}, '', '', ${now})
          ON CONFLICT (name) DO UPDATE SET message_id = '', digest = '', updated_at = excluded.updated_at
        `;
        return true;
      }).pipe(sql.withTransaction, Effect.orDie),
    /** Keeps the message a note is posted as, and a digest of what it says. */
    keep: (name: string, messageId: string, digest: string) =>
      sql`
        UPDATE announcements SET message_id = ${messageId}, digest = ${digest}, updated_at = ${now} WHERE name = ${name}
      `.pipe(Effect.asVoid, Effect.orDie),
    /** Gives back this run's claim, for the next run to try again. */
    unclaim: (name: string) =>
      sql`
        DELETE FROM announcements WHERE name = ${name} AND message_id = '' AND updated_at = ${now}
      `.pipe(Effect.asVoid, Effect.orDie),
  };
};

/** The notes due by `now` and from `NOTES_FROM` on, oldest first, and notes of one moment by id. */
const dueBy = (notes: readonly PatchNote[], now: number) =>
  notes
    .filter((note) => Date.parse(note.at) >= NOTES_FROM && Date.parse(note.at) <= now)
    .toSorted((a, b) => Date.parse(a.at) - Date.parse(b.at) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

/**
 * Brings one note's message up to its words: posts it once claimed, or edits it when they changed.
 * Nothing to do (or another Leaf's to do) is `null`. A message someone deleted stays deleted.
 */
const bringUp = (
  note: PatchNote,
  row: Kept | undefined,
  rows: ReturnType<typeof rowsOf>,
  discord: ReturnType<typeof channelOf>,
) =>
  Effect.gen(function* () {
    const name = `note:${note.id}`;
    const content = messageOf(note);
    const digest = digestOf(content);
    if (row !== undefined && row.messageId !== "") {
      if (row.digest === digest) return null;
      const edited = yield* discord.edit(row.messageId, content);
      if (edited.kind === "gone") yield* rows.keep(name, row.messageId, digest);
      if (edited.kind === "done") yield* rows.keep(name, edited.id, digestOf(edited.content));
      return edited;
    }
    if (!(yield* rows.claim(name))) return null;
    // The same nonce on every try: a post whose answer was lost is not posted twice.
    const posted = yield* discord.post(content, createHash("sha256").update(name).digest("hex").slice(0, 25));
    // Kept as Discord has it: a repeat it answered with the first message is edited next run.
    if (posted.kind === "done") yield* rows.keep(name, posted.id, digestOf(posted.content));
    else yield* rows.unclaim(name);
    return posted;
  });

/**
 * One run: posts each note due and not posted yet, oldest first, and edits each posted one whose
 * words changed. The first call Discord does not take ends the run, logged once; the rest wait for
 * the next minute. Without the bot it does nothing.
 */
export const postNotes = (notes: readonly PatchNote[]) =>
  Effect.gen(function* () {
    const { notesChannel: channel, activity } = yield* AppConfig;
    const token = activity?.botToken;
    const now = yield* Clock.currentTimeMillis;
    const due = dueBy(notes, now);
    if (channel === undefined || token === undefined || due.length === 0) return "idle" satisfies JobRun;
    const discord = channelOf(yield* HttpClient.HttpClient, channel, token);
    const rows = rowsOf(yield* SqlClient.SqlClient, now);
    const kept = yield* rows.kept;
    let did = false;
    for (const note of due) {
      const sent = yield* bringUp(note, kept.get(`note:${note.id}`), rows, discord);
      if (sent?.kind === "refused") {
        yield* Effect.logError("patch_note_not_posted").pipe(
          Effect.annotateLogs({ note: note.id, status: sent.status, retry_after: sent.retryAfter }),
        );
        break;
      }
      if (sent !== null) did = true;
    }
    return (did ? "done" : "idle") satisfies JobRun;
  });
