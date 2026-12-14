import { fromMacro } from "@sequoia-leaf/core";

import { type Listed, notesListed } from "../build/notes.ts" with { type: "macro" };

export interface Note {
  id: string;
  at: string;
  title: string;
  lines: readonly string[];
  more?: readonly Part[];
  /** Posted to Discord alone as soon as it is out, outside a group. Rare: a break, a gift, something every player must act on. */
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

/** One message to a channel and the notes it carries: a note alone, or a group. */
export interface Post {
  readonly notes: readonly Note[];
  readonly message: unknown;
}

/** The longest GitHub may ask a run to wait before it gives up. */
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

export const messageOf = (n: Note) => ({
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
