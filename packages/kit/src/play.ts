// Leaf does none of a batch that plays on ground the state no longer stands on (409 `moved`): it and everything queued behind it are never sent again.
import {
  CATCHING_UP,
  fromMacro,
  type GameId,
  MOST_COMMANDS,
  MOST_FLUSHED,
  playPath,
  readBalances,
  SAVED_YARD,
  visitPath,
} from "@sequoia-leaf/core";
import { rulesVersions } from "@sequoia-leaf/core/build/rules.ts" with { type: "macro" };

import { type Catching, caughtUp } from "./catching.ts";
import { keepText, keptText } from "./keep.ts";
import { type Answer as Reply, ask, askAhead, type Backoff, backoff, isRecord, outside } from "./net.ts";
import { fromLeaf, owe, settle } from "./purse.ts";
import { timedTask } from "./scope.ts";

export interface PlayReader<View, Note, Short = never> {
  view(v: unknown): View | null;
  /** A large refresh can be unpacked in turns. A command can still overtake
   * the read while it is being prepared, before any of it reaches the page. */
  prepare?(view: View): Promise<void>;
  notes(v: unknown): Note[] | null;
  short?(v: unknown): Short | null;
}

export type Answer<Note> = { readonly notes: Note[] } | { readonly refused: string };

export interface Answered<Command, Note, Short> {
  readonly done: readonly { readonly command: Command; readonly answer: Answer<Note> }[];
  readonly short: Short | undefined;
}

/** Why a game is not played: signed out, closed, unreadable, nothing to visit, or no yard yet (the Works', made where a home is taken). */
export type Trouble = "signedout" | "closed" | "unreadable" | "nothing" | "no_yard";

export interface Play<View, Command extends object, Note, Short = never> {
  readonly state: View;
  readonly rev: number;
  send(command: Command, predict?: (copy: View) => View, coins?: number, id?: string): Promise<Answer<Note>>;
  id(): string;
  waiting(): boolean;
  /** A fresh live connection wakes a failed batch and invalidates reads from before the welcome. Never repeat an in-flight command. */
  retry(): void;
  owns(id: string): boolean;
  onState(fn: (state: View, differs: boolean) => void): () => void;
  onAnswer(fn: (answered: Answered<Command, Note, Short>) => void): () => void;
  onTrouble(fn: (why: Trouble) => void): () => void;
  refresh(differs?: number): Promise<void>;
  flush(): void;
  close(): void;
}

const MOST_BYTES = 12_000;
const FLUSH_BYTES = 15_500;
const ID_ROOM = 40;

/** The longest body Leaf reads (`MAX_BODY` in `apps/api`); a longer one is answered 413 unread, as nothing a page could fix by sending it again. */
export const BODY_MOST = 16 * 1024;
/** Room in a body for what goes round one command: the player, the rules, where it was played, its id. */
const AROUND_ONE = 512;
/** Whether a command, as the wire has it, fits a body of its own that Leaf reads. A game asks before doing one: one that does not is never read. */
export const fitsBody = (command: object): boolean =>
  new TextEncoder().encode(JSON.stringify(command)).length + AROUND_ONE <= BODY_MOST;

export const RETRY: Backoff = { first: 500, most: 10_000, jitter: 0.25 };

export interface NotYet {
  every: number;
  tries: number;
}
export const NOT_YET: NotYet = { every: 1000, tries: 30 };

export const STILL_HERE = 60_000;

// The version of each game's rules this page was built with (core's `rulesVersion`), made as it was built.
const RULES = fromMacro("rulesVersions", () => rulesVersions());

export const RULES_AGAIN = 30_000;

function otherRules(game: GameId, body: Record<string, unknown>): string | null {
  return typeof body.rules === "string" && body.rules !== RULES[game] ? body.rules : null;
}

function loadFor(game: GameId, theirs: string): boolean {
  const key = `play.rules.${game}`;
  const [version, at] = (keptText(key, "tab") ?? "").split(" ");
  if (version === theirs && outside.now() - Number(at) < RULES_AGAIN) return false;
  keepText(key, `${theirs} ${outside.now()}`, "tab");
  outside.reload();
  return true;
}

const unreadable = (reply: { status: number; body: unknown }): boolean =>
  reply.status === 409 && isRecord(reply.body) && reply.body.code === "state_unreadable";
function endOf(reply: { status: number; body: unknown }): Trouble | null {
  if (reply.status === 401) return "signedout";
  if (unreadable(reply)) return "unreadable";
  if (reply.status === 409 && isRecord(reply.body) && reply.body.code === "no_yard") return "no_yard";
  return reply.status === 404 && isRecord(reply.body) && reply.body.code === "nothing_to_visit" ? "nothing" : null;
}

export type Stopped = Trouble | "not_you" | "outdated" | "put_away";

interface Pending<View, Command, Note> {
  readonly id: string;
  readonly command: Command;
  readonly predict: ((copy: View) => View) | undefined;
  readonly size: number;
  readonly on: string | null | undefined;
  readonly answer: (a: Answer<Note>) => void;
}

const onOf = (body: Record<string, unknown>, was?: string | null): string | null | undefined =>
  typeof body.on === "string" || body.on === null ? body.on : was;

const codeOf = (reply: { status: number; body: unknown }): unknown =>
  reply.status === 409 && isRecord(reply.body) ? reply.body.code : undefined;

function bodyFor(
  player: string,
  rules: string,
  batch: readonly { readonly id: string; readonly command: object; readonly on: string | null | undefined }[],
): string {
  const played = batch[0]?.on;
  return JSON.stringify({
    player,
    rules,
    ...(played === undefined ? {} : { on: played }),
    commands: batch.map((p) => ({ ...p.command, id: p.id })),
  });
}

export function runsOf<P extends { readonly on?: string | null | undefined }>(line: readonly P[]): P[][] {
  const runs: P[][] = [];
  for (const p of line) {
    const last = runs.at(-1);
    if (last !== undefined && last[0]?.on === p.on) last.push(p);
    else runs.push([p]);
  }
  return runs;
}

function answersOf<Note>(results: unknown, notesOf: (v: unknown) => Note[] | null): Map<string, Answer<Note>> | null {
  const answers = new Map<string, Answer<Note>>();
  for (const r of Array.isArray(results) ? results : []) {
    if (!isRecord(r) || typeof r.id !== "string") continue;
    if (typeof r.refused === "string") {
      answers.set(r.id, { refused: r.refused });
      continue;
    }
    const notes = notesOf(r.notes);
    if (notes === null) return null;
    answers.set(r.id, { notes });
  }
  return answers;
}

export type Line<P> =
  | { readonly at: "idle" }
  | { readonly at: "reading"; readonly done: Promise<void> }
  | {
      readonly at: "sending" | "waiting";
      readonly batch: readonly P[];
      readonly queue: readonly P[];
      readonly tries: number;
    }
  | { readonly at: "stopped"; readonly why: Stopped };

export type LineEvent<P> =
  | { readonly do: "send"; readonly p: P }
  | { readonly do: "read"; readonly done: Promise<void> }
  | { readonly do: "answered" }
  | { readonly do: "failed" }
  | { readonly do: "again" }
  | { readonly do: "dropped" }
  | { readonly do: "stop"; readonly why: Stopped };

export function fitting(
  line: readonly { readonly size: number; readonly on?: string | null | undefined }[],
  most = MOST_COMMANDS,
  bytes = MOST_BYTES,
): number {
  let n = 0;
  let size = 0;
  for (const p of line) {
    size += p.size;
    if (n > 0 && (n >= most || size > bytes || p.on !== line[0]?.on)) break;
    n++;
  }
  return n;
}

export function stepLine<P extends { readonly size: number }>(l: Line<P>, e: LineEvent<P>): Line<P> {
  if (l.at === "stopped") return l;
  switch (e.do) {
    case "stop":
      return { at: "stopped", why: e.why };
    case "send":
      return l.at === "idle" || l.at === "reading"
        ? { at: "sending", batch: [e.p], queue: [], tries: 0 }
        : { ...l, queue: [...l.queue, e.p] };
    case "read":
      return l.at === "idle" ? { at: "reading", done: e.done } : l;
    case "answered": {
      if (l.at === "reading") return { at: "idle" };
      if (l.at !== "sending") return l;
      const n = fitting(l.queue);
      return n === 0
        ? { at: "idle" }
        : { at: "sending", batch: l.queue.slice(0, n), queue: l.queue.slice(n), tries: 0 };
    }
    case "failed":
      return l.at === "sending" ? { ...l, at: "waiting", tries: l.tries + 1 } : l;
    case "again":
      return l.at === "waiting" ? { ...l, at: "sending" } : l;
    case "dropped":
      return { at: "idle" };
  }
}

const unanswered = <P>(l: Line<P>): readonly P[] =>
  l.at === "sending" || l.at === "waiting" ? [...l.batch, ...l.queue] : [];

function pageName(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(36).padStart(2, "0")).join("");
}

function pageIds(): { readonly next: () => string; readonly owns: (id: string) => boolean } {
  const name = pageName();
  let made = 0;
  return { next: () => `${name}-${++made}`, owns: (id) => id.startsWith(`${name}-`) };
}

const json = (v: unknown): string => JSON.stringify(v);
const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(timedTask("play retry", resolve), ms));

const takes = { headers: { [CATCHING_UP.header]: CATCHING_UP.value } };

const openingHeaders = (game: GameId) =>
  game === "works" ? { headers: { ...takes.headers, [SAVED_YARD.header]: SAVED_YARD.value } } : takes;

export interface FirstRead {
  readonly game: GameId;
  readonly reply: Promise<Reply>;
}

export function readAhead(game: GameId, discord?: string): FirstRead {
  const init = openingHeaders(game);
  if (discord) return { game, reply: askAhead(`${playPath(game)}?discord_id=${encodeURIComponent(discord)}`, init) };
  return { game, reply: ask(playPath(game), init) };
}

interface Opening extends Catching {
  readonly ahead?: FirstRead | undefined;
  readonly player: string;
  readonly of?: string;
  readonly away?: () => boolean;
  /** Give a game the chance to explain an unanswered press before loading different rules. */
  readonly updateWithPending?: (reload: () => void) => void;
  readonly retry?: Backoff;
  readonly notYet?: NotYet;
}

export async function openPlay<View, Command extends object, Note, Short = never>(
  game: GameId,
  reader: PlayReader<View, Note, Short>,
  { ahead: requested, ...options }: Opening,
): Promise<Play<View, Command, Note, Short> | { trouble: Trouble }> {
  type P = Pending<View, Command, Note>;
  const path = playPath(game);
  const visiting = options.of !== undefined;
  const read = options.of === undefined ? path : visitPath(game, options.of);
  const waitFor = options.notYet ?? NOT_YET;
  let line: Line<P> = { at: "idle" };
  async function patiently(asking: () => ReturnType<typeof ask>, tried = 0): ReturnType<typeof ask> {
    const reply = await asking();
    if (tried >= waitFor.tries || !unreadable(reply)) return reply;
    await wait(waitFor.every);
    return line.at === "stopped" ? reply : patiently(asking, tried + 1);
  }
  const early = !visiting && requested?.game === game;
  let ahead = early ? requested?.reply : undefined;
  const openingRead = () => {
    const reply = ahead ?? ask(read, visiting ? takes : openingHeaders(game));
    ahead = undefined;
    return reply;
  };
  const first = await caughtUp(() => patiently(openingRead), options, {
    stopped: () => line.at === "stopped",
    wait,
  });
  const end = endOf(first);
  if (end !== null) return { trouble: end };
  if (first.status !== 200 || !isRecord(first.body)) return { trouble: "closed" };
  if (early && first.body.player !== options.player) return { trouble: "signedout" };
  const theirs = otherRules(game, first.body);
  if (theirs !== null) {
    loadFor(game, theirs);
    return { trouble: "closed" };
  }
  const opened = reader.view(first.body.state);
  if (opened === null) {
    loadFor(game, typeof first.body.rules === "string" ? first.body.rules : "unread");
    return { trouble: "closed" };
  }
  const opening = readBalances(first.body.purse);
  if (opening) fromLeaf(opening);
  const retry = options.retry ?? RETRY;
  const names = pageIds();
  let base: View = opened;
  let rev = typeof first.body.rev === "number" ? first.body.rev : 0;
  let playing = onOf(first.body);
  let copy: View = base;
  let calledAt = outside.now();
  const call: typeof ask = (to, init) => {
    calledAt = outside.now();
    return ask(to, init);
  };
  const quiet = (): boolean => visiting || options.away?.() === true;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let newer = "unread";
  const hearers = new Set<(state: View, differs: boolean) => void>();
  const answerers = new Set<(answered: Answered<Command, Note, Short>) => void>();
  const troubled = new Set<(why: Trouble) => void>();

  function predicted(p: P, on: View): View {
    if (!p.predict) return on;
    try {
      return p.predict(on);
    } catch {
      return on;
    }
  }
  const rebuild = (waiting: readonly P[]): View => waiting.reduce((on, p) => predicted(p, on), base);

  function tell(differs: boolean): void {
    for (const fn of hearers) fn(copy, differs);
  }

  function answered(batch: readonly P[], answers: ReadonlyMap<string, Answer<Note>>, short?: Short): void {
    if (batch.length === 0) return;
    const done = batch.map((p) => ({ p, answer: answers.get(p.id) ?? { refused: "unanswered" } }));
    for (const fn of answerers) fn({ done: done.map(({ p, answer }) => ({ command: p.command, answer })), short });
    for (const { p, answer } of done) p.answer(answer);
  }

  function took(
    body: Record<string, unknown>,
    batch: readonly P[],
    behind: readonly P[],
    prepared?: View,
  ): (() => void) | null {
    const rules = otherRules(game, body);
    if (rules !== null) {
      newer = rules;
      return null;
    }
    const short = batch.length > 0 && reader.short !== undefined;
    const view = short ? null : (prepared ?? reader.view(body.state));
    if (!short && view === null) return null;
    const answers = answersOf(body.results, (v) => reader.notes(v));
    if (answers === null) return null;
    if (typeof body.rev === "number") rev = body.rev;
    const word = readBalances(body.purse);
    const ids = batch.map((p) => p.id);
    if (view === null) {
      const said = reader.short?.(body.state) ?? undefined;
      return () => {
        settle(ids, word);
        answered(batch, answers, said);
      };
    }
    const shown = json(copy);
    base = view;
    playing = onOf(body, playing);
    copy = rebuild(behind);
    return () => {
      settle(ids, word);
      answered(batch, answers);
      tell(json(copy) !== shown);
    };
  }

  function move(e: LineEvent<P>, heard?: () => void): void {
    const was = line;
    const next = stepLine(was, e);
    if (next === was) return;
    line = next;
    if (was.at === "waiting" && next.at !== "waiting" && timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (next.at === "stopped") return stopped(was, next.why);
    heard?.();
    if (next.at === "sending" && (was.at !== "sending" || was.batch !== next.batch)) {
      if (line.at === "sending" && line.batch === next.batch) void post(next.batch);
    } else if (next.at === "waiting" && was.at !== "waiting" && line === next) {
      timer = setTimeout(
        timedTask("play retry", () => move({ do: "again" })),
        backoff(retry, next.tries - 1),
      );
    }
  }

  function stopped(was: Line<P>, why: Stopped): void {
    unhear();
    const left = unanswered(was);
    settle(
      left.map((p) => p.id),
      null,
    );
    for (const p of left) p.answer({ refused: why });
    if (why === "not_you") outside.reload();
    else if (why === "outdated") {
      const reload = () => {
        if (!loadFor(game, newer)) for (const fn of troubled) fn("closed");
      };
      if (left.length && options.updateWithPending) options.updateWithPending(reload);
      else reload();
    } else if (why !== "put_away") for (const fn of troubled) fn(why);
  }

  function refuse(left: readonly P[], code: string, behind: readonly P[], then: "answered" | "dropped"): void {
    if (!reader.short) copy = rebuild(behind);
    move({ do: then }, () => {
      settle(
        left.map((p) => p.id),
        null,
      );
      answered(left, new Map(left.map((p) => [p.id, { refused: code }])));
      if (!reader.short) tell(true);
    });
  }

  async function post(batch: readonly P[]): Promise<void> {
    const body = bodyFor(options.player, RULES[game], batch);
    const reply = await patiently(() =>
      call(path, { method: "POST", headers: { "Content-Type": "application/json" }, body }),
    );
    if (line.at !== "sending" || line.batch !== batch) return;
    const behind = line.queue;
    if (reply.status === 200 && isRecord(reply.body)) {
      const heard = took(reply.body, batch, behind);
      return heard ? move({ do: "answered" }, heard) : move({ do: "stop", why: "outdated" });
    }
    if (reply.status === 401) return move({ do: "stop", why: "signedout" });
    if (codeOf(reply) === "moved") return refuse([...batch, ...behind], "moved", [], "dropped");
    if (codeOf(reply) === "not_you") return move({ do: "stop", why: "not_you" });
    if (reply.status === 400 || reply.status === 413) return refuse(batch, "invalid_command", behind, "answered");
    if (unreadable(reply)) return move({ do: "stop", why: "unreadable" });
    if (reply.status === 403 || reply.status === 404) return move({ do: "stop", why: "closed" });
    move({ do: "failed" });
  }

  async function readNow(asked: Line<P>, differs: number | undefined): Promise<void> {
    const reply = await patiently(() => call(differs === undefined ? read : `${read}?differs=${differs}`));
    if (line !== asked) return;
    const ended = endOf(reply);
    if (ended !== null) return move({ do: "stop", why: ended });
    const fresh = reply.status === 200 && isRecord(reply.body) ? reply.body : null;
    let prepared: View | undefined;
    if (fresh && reader.prepare && otherRules(game, fresh) === null) {
      const view = reader.view(fresh.state);
      if (view === null) return move({ do: "stop", why: "outdated" });
      await reader.prepare(view);
      if (line !== asked) return;
      prepared = view;
    }
    const heard = fresh ? took({ ...fresh, results: [] }, [], [], prepared) : () => undefined;
    if (!heard) return move({ do: "stop", why: "outdated" });
    heard();
    if (line === asked) move({ do: "answered" });
  }

  function refresh(differs?: number): Promise<void> {
    if (line.at === "reading") return line.done;
    if (line.at !== "idle") return Promise.resolve();
    const { promise, resolve } = Promise.withResolvers<void>();
    move({ do: "read", done: promise });
    void readNow(line, differs).finally(resolve);
    return promise;
  }

  // Leaf does each command once; if the page stays after all, they go again in turn and are answered as before.
  function flush(): void {
    for (const run of runsOf(unanswered(line))) {
      const n = fitting(run, MOST_FLUSHED, FLUSH_BYTES);
      outside
        .fetch(path, {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: bodyFor(options.player, RULES[game], run.slice(0, n)),
          keepalive: true,
        })
        .catch(() => undefined);
    }
  }

  const unheard: (() => void)[] = [outside.leaving(flush)];
  if (!visiting) {
    if (!reader.short)
      unheard.push(
        outside.wake(() => {
          if (!quiet()) void refresh();
        }),
      );
    if (typeof window !== "undefined") {
      const still = window.setInterval(
        timedTask("play refresh", () => {
          if (!document.hidden && !quiet() && outside.now() - calledAt >= STILL_HERE) void refresh();
        }),
        STILL_HERE / 4,
      );
      unheard.push(() => window.clearInterval(still));
    }
  }
  function unhear(): void {
    for (const fn of unheard.splice(0)) fn();
  }

  return {
    get state() {
      return copy;
    },
    get rev() {
      return rev;
    },
    id: names.next,
    send(command, predict, coins = 0, given) {
      return new Promise<Answer<Note>>((answer) => {
        if (visiting) return answer({ refused: "visiting" });
        if (line.at === "stopped") return answer({ refused: line.why });
        const id = given ?? names.next();
        const size = json(command).length + ID_ROOM;
        const pending: P = { id, command, predict, size, on: playing, answer };
        copy = predicted(pending, copy);
        owe(id, coins);
        move({ do: "send", p: pending });
      });
    },
    waiting: () => line.at === "sending" || line.at === "waiting",
    retry: () => move({ do: line.at === "reading" ? "dropped" : "again" }),
    owns: names.owns,
    onState(fn) {
      hearers.add(fn);
      return () => hearers.delete(fn);
    },
    onAnswer(fn) {
      answerers.add(fn);
      return () => answerers.delete(fn);
    },
    onTrouble(fn) {
      troubled.add(fn);
      return () => troubled.delete(fn);
    },
    flush,
    refresh,
    close() {
      flush();
      move({ do: "stop", why: "put_away" });
    },
  };
}

export interface Hold {
  held(steady: boolean): boolean;
  asking(): boolean;
  until<T>(steady: boolean, answer: Promise<T>): Promise<T>;
}

export function makeHold(): Hold {
  let asking = 0;
  let turning = 0;
  return {
    held: (steady) => asking > 0 && (turning > 0 || !steady),
    asking: () => asking > 0,
    until(steady, answer) {
      asking++;
      if (!steady) turning++;
      return answer.finally(() => {
        asking--;
        if (!steady) turning--;
      });
    },
  };
}

export const WAITING_AFTER = 150;

export function waitingLook<T>(
  element: { readonly classList: { add(name: string): void; remove(name: string): void } } | null,
  answer: Promise<T>,
  after = WAITING_AFTER,
): Promise<T> {
  if (!element) return answer;
  const timer = setTimeout(
    timedTask("play wait", () => element.classList.add("k-wait")),
    after,
  );
  return answer.finally(() => {
    clearTimeout(timer);
    element.classList.remove("k-wait");
  });
}
