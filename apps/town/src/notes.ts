import { fromMacro } from "@sequoia-leaf/core";

import { type Listed, notesListed } from "../build/notes.ts" with { type: "macro" };
import { sentences } from "./notes-words.ts";

export interface Note {
  id: string;
  at: string;
  title: string;
  lines: readonly string[];
  more?: readonly Part[];
  /** Posted to Discord alone as soon as it is out, not in the day's digest. Rare: a break, a gift, something every player must act on. */
  post?: "now";
}

export interface Part {
  head: string;
  points: readonly string[];
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const isWords = (v: unknown): v is string[] => Array.isArray(v) && v.every((w) => typeof w === "string");

function readPart(v: unknown): Part {
  if (!isRecord(v) || typeof v.head !== "string" || !isWords(v.points))
    throw new Error(`notes: a part that does not read: ${JSON.stringify(v)}`);
  return { head: v.head, points: v.points };
}

function readNote(v: unknown): Note {
  if (!isRecord(v) || typeof v.id !== "string" || typeof v.at !== "string" || typeof v.title !== "string")
    throw new Error(`notes: a note that does not read: ${JSON.stringify(v)}`);
  if (!isWords(v.lines)) throw new Error(`notes: the lines of ${v.id} do not read`);
  if (v.post !== undefined && v.post !== "now")
    throw new Error(`notes: ${v.id} has "post": ${JSON.stringify(v.post)}; only "now" reads`);
  const note: Note = {
    id: v.id,
    at: v.at,
    title: v.title,
    lines: v.lines,
    ...(v.post === "now" ? { post: v.post } : {}),
  };
  if (v.more === undefined) return note;
  if (!Array.isArray(v.more)) throw new Error(`notes: the full notes of ${v.id} do not read`);
  return { ...note, more: v.more.map(readPart) };
}

function readFile({ file, note }: Listed): Note {
  const read = readNote(note);
  if (read.id !== file) throw new Error(`notes: ${file}.json has the note ${read.id}; name it ${read.id}.json`);
  return read;
}

const noteTimes = new Map<string, number>();

export function noteAt(n: Pick<Note, "at">): number {
  let ms = noteTimes.get(n.at);
  if (ms === undefined) {
    ms = Date.parse(n.at);
    noteTimes.set(n.at, ms);
  }
  return ms;
}

const newestFirst = (a: Note, b: Note): number => noteAt(b) - noteAt(a) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export const NOTES: readonly Note[] = fromMacro("notesListed", () => notesListed())
  .map(readFile)
  .toSorted(newestFirst);
const NOTE_TIMES: readonly number[] = NOTES.map(noteAt);

export function notesAt(now: number): readonly Note[] {
  const n = NOTES.length;
  for (let i = 0; i < n; i++) {
    if ((NOTE_TIMES[i] ?? Infinity) <= now) return i === 0 ? NOTES : NOTES.slice(i);
  }
  return [];
}
export const newsMoment = (leaf: number, known: boolean, built: number): number => (known ? leaf : built);
export const newestAt = (now: number, count = 10): readonly Note[] => notesAt(now).slice(0, count);

export const KEPT_FOR = 7 * 86_400_000;

export interface Posting {
  readonly now: number;
  readonly since: number;
  readonly from?: number;
  readonly merged: (id: string) => number;
  readonly taken: (id: string) => boolean;
}

export function toPost(notes: readonly Note[], run: Posting): Note[] {
  const due = notes.filter((n) => {
    const at = noteAt(n);
    const ours = run.merged(n.id) >= run.since || at > run.since;
    const its = at >= (run.from ?? Number.NEGATIVE_INFINITY);
    return at <= run.now && at > run.now - KEPT_FOR && ours && its && !run.taken(n.id);
  });
  return due.toReversed().toSorted((a, b) => noteAt(a) - noteAt(b));
}

/** One message to a channel and the notes it carries: a note alone, or part of a digest. */
export interface Post {
  readonly notes: readonly Note[];
  readonly message: unknown;
}

/**
 * What a run posts of the notes due to a channel: each `"post": "now"` note alone, oldest first, and, on the day's digest
 * run, the rest as one digest. Off the digest run the rest wait; nothing else marks them, so the next digest takes them.
 */
export function postsOf(due: readonly Note[], digest: boolean): Post[] {
  const alone = due.filter((n) => n.post === "now").map((n) => ({ notes: [n], message: messageOf(n) }));
  return digest ? [...alone, ...digestOf(due.filter((n) => n.post !== "now"))] : alone;
}

/** The hour, in UTC, from which a channel's digest for the day is due. */
export const DIGEST_HOUR = 17;
const HOUR = 3_600_000;

/** The day whose digest a run at `now` may send: the date of the last 17:00 UTC at or before it. */
export const digestDay = (now: number): string => new Date(now - DIGEST_HOUR * HOUR).toISOString().slice(0, 10);

/** A channel's run as it reads its record. */
export interface Run {
  readonly now: number;
  /** Started by hand to send the digest: sends it even before 17:00, for the day of the last 17:00. */
  readonly forced: boolean;
  /** Whether the channel has had the day's digest: one read of its record. */
  readonly sent: (day: string) => Promise<boolean>;
  /** Which of these notes the channel has taken: reads their marks. */
  readonly taken: (notes: readonly Note[]) => Promise<ReadonlySet<string>>;
}

export interface Plan {
  /** The day whose digest this run sends, or null when it sends none. */
  readonly day: string | null;
  readonly posts: Post[];
  /** Notes due that wait for a later digest. */
  readonly waiting: number;
  /** Notes due that the channel has already taken. */
  readonly had: number;
}

/**
 * What a channel's run posts. From 17:00 UTC the day's digest is due until the channel has had it, so any later run that
 * day sends it; after that, and before 17:00, only `"post": "now"` notes go. A run that can send nothing reads nothing.
 */
export async function planRun(due: readonly Note[], run: Run): Promise<Plan> {
  const later = due.filter((n) => n.post !== "now");
  const today = digestDay(run.now);
  const due17 = today === new Date(run.now).toISOString().slice(0, 10);
  const day = run.forced || (due17 && later.length > 0 && !(await run.sent(today))) ? today : null;
  const sendable = day === null ? due.filter((n) => n.post === "now") : due;
  const waiting = due.length - sendable.length;
  if (sendable.length === 0) return { day, posts: [], waiting, had: 0 };
  const taken = await run.taken(sendable);
  const untaken = sendable.filter((n) => !taken.has(n.id));
  return { day, posts: postsOf(untaken, day !== null), waiting, had: sendable.length - untaken.length };
}

/**
 * Whether a run's digest went out whole, so the day is marked: every post of it taken. A day with nothing to send is
 * not, and neither is one with a post left, so a later run that day tries again and its notes' own marks keep the rest.
 */
export const digestSent = (plan: Plan, left: readonly string[]): string | null => {
  const sent = plan.posts.flatMap((p) => p.notes.filter((n) => n.post !== "now").map((n) => n.id));
  return plan.day !== null && sent.length > 0 && !sent.some((id) => left.includes(id)) ? plan.day : null;
};

/** Sends each post in order, and marks every note of a post the channel took; a post it did not take leaves all its notes. */
export async function deliver(
  posts: readonly Post[],
  send: (p: Post) => Promise<number>,
  keep: (n: Note) => Promise<boolean>,
): Promise<{ took: string[]; left: string[]; unmarked: string[] }> {
  const took: string[] = [];
  const left: string[] = [];
  const unmarked: string[] = [];
  for (const p of posts) {
    // oxlint-disable-next-line no-await-in-loop -- in order
    const answer = await send(p);
    if (answer < 200 || answer >= 300) {
      left.push(...p.notes.map((n) => n.id));
      continue;
    }
    for (const n of p.notes) {
      took.push(n.id);
      // oxlint-disable-next-line no-await-in-loop -- in order
      if (!(await keep(n))) unmarked.push(n.id);
    }
  }
  return { took, left, unmarked };
}

export async function everyPage<T>(read: (page: number) => Promise<readonly T[]>, size: number): Promise<T[]> {
  const all: T[] = [];
  const at = { page: 1, got: size };
  while (at.got >= size) {
    // oxlint-disable-next-line no-await-in-loop -- each page says whether there is another
    const got = await read(at.page);
    all.push(...got);
    at.got = got.length;
    at.page += 1;
  }
  return all;
}

/** The longest GitHub may ask a run to wait before it gives up: a run lasts 5 minutes at most. */
export const WAIT_MOST = 90_000;
const BUSY = new Set([403, 429]);

/**
 * How long GitHub asks to wait before a request it refused for its rate limit is tried again: its `retry-after`, else the
 * reset of a spent `x-ratelimit-remaining`, else 5, 10 then 20 seconds. Null when the answer is not a refusal.
 */
export function waitFor(res: Response, attempt: number, now: number): number | null {
  if (!BUSY.has(res.status)) return null;
  const after = Number(res.headers.get("retry-after") ?? Number.NaN);
  if (Number.isFinite(after)) return Math.max(after * 1000, 1000);
  const reset = Number(res.headers.get("x-ratelimit-reset") ?? Number.NaN);
  if (res.headers.get("x-ratelimit-remaining") === "0" && Number.isFinite(reset))
    return Math.max(reset * 1000 - now, 1000);
  return 5000 * 2 ** attempt;
}

/** Asks GitHub until it answers, waiting out its rate limit; after `tries` refusals, or a wait past `WAIT_MOST`, the last answer. */
export async function patiently(
  ask: () => Promise<Response>,
  sleep: (ms: number) => Promise<void>,
  now: () => number,
  tries = 4,
): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    // oxlint-disable-next-line no-await-in-loop -- each try waits for the last
    const res = await ask();
    const wait = waitFor(res, attempt, now());
    if (wait === null || attempt + 1 >= tries || wait > WAIT_MOST) return res;
    // oxlint-disable-next-line no-await-in-loop -- waiting is the point
    await sleep(wait);
  }
}

/**
 * Where play-testers talk, which a note names as `#playtesting`: the channel itself for those in the guild's Discord, and
 * the invite that lands in it for those who are not. Each place a note is shown makes that word its link.
 */
export const PLAYTESTING = {
  word: "#playtesting",
  channel: "https://discord.com/channels/564411360314654722/1574050278737707029",
  invite: "https://discord.gg/3qMfM68SxH",
} as const;

export const TOWN = "https://leaf.seqwawa.com/play/town/";

const inDiscord = (text: string): string =>
  text.replaceAll(PLAYTESTING.word, `[${PLAYTESTING.word}](${PLAYTESTING.channel}) ([join](${PLAYTESTING.invite}))`);

export const messageOf = (n: Note): unknown => ({
  embeds: [
    {
      title: n.title,
      url: TOWN,
      description: [
        ...n.lines,
        ...(n.more ?? []).map((p) => `**${p.head}**\n${p.points.map((t) => `- ${t}`).join("\n")}`),
      ]
        .map(inDiscord)
        .join("\n\n")
        .slice(0, 4000),
      color: 16101685,
      timestamp: new Date(noteAt(n)).toISOString(),
    },
  ],
});

/** Discord's most characters in a message's content. */
export const CONTENT_MOST = 2000;
const DIGEST_HEAD = "**what changed in town**";
const DIGEST_FOOT = `the rest of each is in the [News tab](<${TOWN}>).`;

const digestLine = (n: Note): string =>
  inDiscord(`- **${n.title}**: ${sentences(n.lines[0] ?? "")[0] ?? ""}`.trimEnd());

/**
 * The day's digest: each note's title and first sentence, newest first, under one head and over a link to the News tab. One
 * that would pass Discord's 2,000 characters goes on in a second post, between notes, never through one.
 */
export function digestOf(notes: readonly Note[]): Post[] {
  const room = CONTENT_MOST - DIGEST_HEAD.length - DIGEST_FOOT.length - 2;
  const parts: { notes: Note[]; lines: string[]; size: number }[] = [];
  for (const n of notes.toSorted(newestFirst)) {
    const line = digestLine(n).slice(0, room);
    const last = parts.at(-1);
    if (last && last.size + 1 + line.length <= room) {
      last.notes.push(n);
      last.lines.push(line);
      last.size += 1 + line.length;
    } else parts.push({ notes: [n], lines: [line], size: line.length });
  }
  return parts.map((p, i) => ({
    notes: p.notes,
    message: {
      content: [...(i === 0 ? [DIGEST_HEAD] : []), ...p.lines, ...(i === parts.length - 1 ? [DIGEST_FOOT] : [])].join(
        "\n",
      ),
      allowed_mentions: { parse: [] },
    },
  }));
}
