import { fromMacro } from "@sequoia-leaf/core";

import { type Listed, notesListed } from "../build/notes.ts" with { type: "macro" };

export interface Note {
  id: string;
  at: string;
  title: string;
  lines: readonly string[];
  more?: readonly Part[];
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
  const note: Note = { id: v.id, at: v.at, title: v.title, lines: v.lines };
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

export async function deliver(
  notes: readonly Note[],
  send: (n: Note) => Promise<number>,
  keep: (n: Note) => Promise<boolean>,
): Promise<{ took: string[]; left: string[]; unmarked: string[] }> {
  const took: string[] = [];
  const left: string[] = [];
  const unmarked: string[] = [];
  for (const n of notes) {
    // oxlint-disable-next-line no-await-in-loop -- in order
    const answer = await send(n);
    if (answer < 200 || answer >= 300) {
      left.push(n.id);
      continue;
    }
    took.push(n.id);
    // oxlint-disable-next-line no-await-in-loop -- in order
    if (!(await keep(n))) unmarked.push(n.id);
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

/**
 * Where play-testers talk, which a note names as `#playtesting`: the channel itself for those in the guild's Discord, and
 * the invite that lands in it for those who are not. Each place a note is shown makes that word its link.
 */
export const PLAYTESTING = {
  word: "#playtesting",
  channel: "https://discord.com/channels/564411360314654722/1574050278737707029",
  invite: "https://discord.gg/3qMfM68SxH",
} as const;

const inDiscord = (text: string): string =>
  text.replaceAll(PLAYTESTING.word, `[${PLAYTESTING.word}](${PLAYTESTING.channel}) ([join](${PLAYTESTING.invite}))`);

export const messageOf = (n: Note): unknown => ({
  embeds: [
    {
      title: n.title,
      url: "https://leaf.seqwawa.com/play/town/",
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
