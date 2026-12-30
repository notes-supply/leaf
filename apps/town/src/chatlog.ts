import type { Held, Line } from "@sequoia-leaf/core";

/** How many of the room's lines the log keeps. */
export const LOG_LINES = 30;

/** A line in the log. `n` is null while it is your own, sent and not yet answered. */
export interface Logged {
  readonly n: number | null;
  readonly c: number | null;
  readonly player: string;
  readonly name: string;
  readonly text: string;
  readonly at: number;
}

export interface Speaker {
  readonly player: string;
  readonly name: string;
}

const byN = (a: Logged, b: Logged): number => (a.n ?? Infinity) - (b.n ?? Infinity);

/** The lines of the room you are in: what was said, and your own lines waiting for the server's answer. */
export class ChatLog {
  #lines: Logged[] = [];
  #room: string | null = null;
  #c = 0;

  lines(): readonly Logged[] {
    return this.#lines;
  }

  /** Into a room (its welcome): another room's lines go, and lines waiting for an answer go, since none comes after a leave. */
  entered(room: string, history: readonly Line[] = []): void {
    const kept = this.#room === room ? this.#lines.filter((l) => l.n !== null) : [];
    this.#room = room;
    const known = new Set(kept.map((l) => l.n));
    const fresh = history.filter((l) => !known.has(l.n)).map((l): Logged => Object.assign({ c: null }, l));
    this.#lines = [...kept, ...fresh].toSorted(byN).slice(-LOG_LINES);
  }

  /** Out of the room: no answer will come for a line still waiting. */
  left(): void {
    this.#lines = this.#lines.filter((l) => l.n !== null);
  }

  /** Your own line, shown at once and waiting for the server. */
  say(text: string, me: Speaker, at: number): Logged {
    const line: Logged = { n: null, c: ++this.#c, player: me.player, name: me.name, text, at };
    this.#keep([...this.#lines, line]);
    return line;
  }

  /** A line said in the room. With `c`, your own waiting line is said: it stays where it is. Null for a line already in the log. */
  said(line: Line, c?: number): Logged | null {
    if (this.#lines.some((l) => l.n === line.n)) return null;
    const shown: Logged = { ...line, c: c ?? null };
    const at = c === undefined ? -1 : this.#lines.findIndex((l) => l.n === null && l.c === c);
    if (at < 0) this.#keep([...this.#lines, shown]);
    else this.#lines = this.#lines.with(at, shown);
    return shown;
  }

  /** Your line the server held: it goes from the log. Null when it was not waiting here. */
  held(c: number): Logged | null {
    const line = this.#lines.find((l) => l.n === null && l.c === c) ?? null;
    if (line) this.#lines = this.#lines.filter((l) => l !== line);
    return line;
  }

  #keep(lines: Logged[]): void {
    this.#lines = lines.slice(-LOG_LINES);
  }
}

/** What the sender is told when a line is held, in plain words. */
export function heldWords(why: Held, until: number | undefined, timeOf: (ms: number) => string): string {
  switch (why) {
    case "closed":
      return "Chat is closed right now.";
    case "members_only":
      return "Chat is for guild members.";
    case "muted":
      return until === undefined ? "You are muted for now." : `You are muted until ${timeOf(until)}.`;
    case "slow_down":
      return "Slow down a little.";
    case "too_long":
      return "That line is too long.";
    case "link":
      return "Links can't be sent here.";
    case "barred":
      return "That line wasn't sent. Keep it kind.";
    case "unkind":
      return "The chat filter stopped that line.";
    case "resting":
      return "Chat is resting. Emotes still work.";
    case "not_held":
      return "You don't have that.";
    case "waiting":
      return until === undefined ? "Not yet." : `Not yet. Try again at ${timeOf(until)}.`;
  }
}

/** Seconds a line stays over its speaker's head: longer lines longer. */
export const bubbleSecs = (text: string): number => Math.min(12, 3 + text.length / 15);
