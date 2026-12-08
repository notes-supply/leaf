import { MOST_COMMANDS, readBalances } from "@sequoia-leaf/core";
import { ask, backoff, isRecord, outside } from "@sequoia-leaf/kit/net.ts";
import { RETRY } from "@sequoia-leaf/kit/play.ts";
import { fromLeaf } from "@sequoia-leaf/kit/purse.ts";
import type { Release, Scope } from "@sequoia-leaf/kit/scope.ts";
import { type RaidNote, readNotes } from "@sequoia-leaf/raid";
import type { SittingCommand } from "@sequoia-leaf/raid/sitting/commands.ts";
import { CLOCK } from "@sequoia-leaf/raid/sitting/sitting.ts";
import type { SittingView } from "@sequoia-leaf/raid/sitting/view.ts";
import { readSittingView } from "@sequoia-leaf/raid/sitting/wire.ts";

import { type Follower, follower, type Went } from "./follow.ts";
import { hearing, POLL_EVERY } from "./heard.ts";

export type Answer = { readonly notes: RaidNote[] } | { readonly refused: string; readonly why: string };

export type Gone = "missing" | "unreadable" | "signedout";

export const AFTER_DEADLINE = 25;

export interface Line {
  readonly id: string;
  readonly player: string;
  readonly view: SittingView;
  now(): number;
  send(command: SittingCommand, predict?: (view: SittingView) => SittingView): Promise<Answer>;
  read(): void;
  heard(rev: number): void;
  liveMoved(cameIn: boolean): void;
  waiting(): boolean;
  owed(): boolean;
  onView(fn: (view: SittingView) => void): void;
  onRead(fn: () => void): void;
  onGone(fn: (why: Gone) => void): void;
  close(): void;
}

interface Pending {
  readonly id: string;
  readonly command: SittingCommand;
  readonly predict: ((view: SittingView) => SittingView) | undefined;
  readonly answer: (a: Answer) => void;
}

interface Read {
  readonly rev: number;
  readonly leafNow: number;
  readonly view: SittingView | null;
  readonly results: readonly unknown[];
}
function readAnswer(body: unknown): Read | null {
  if (!isRecord(body) || typeof body.rev !== "number" || typeof body.now !== "string") return null;
  const leafNow = Date.parse(body.now);
  if (!Number.isFinite(leafNow)) return null;
  const word = readBalances(body.purse);
  if (word) fromLeaf(word);
  const results = Array.isArray(body.results) ? body.results : [];
  if (body.unchanged === true) return { rev: body.rev, leafNow, view: null, results };
  const view = readSittingView(body.state);
  return view ? { rev: body.rev, leafNow, view, results } : null;
}

function answerOf(results: readonly unknown[], id: string): Answer {
  const r = results.find((x) => isRecord(x) && x.id === id);
  if (!isRecord(r)) return { refused: "unanswered", why: "Leaf did not answer that." };
  if (typeof r.refused === "string") return { refused: r.refused, why: typeof r.why === "string" ? r.why : "" };
  return { notes: readNotes(r.notes) ?? [] };
}

const deadlineOf = (view: SittingView): number | null => (view.stage.at === "over" ? null : view.stage.until);
export const CAROUSEL_EVERY = CLOCK.take;
const stillToTake = ({ stage, you }: SittingView): boolean =>
  stage.at === "carousel" && you !== null && !stage.ring.some((offer) => offer.by === you);

function ids(): () => string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const name = [...bytes].map((b) => b.toString(36).padStart(2, "0")).join("");
  const made = { n: 0 };
  return () => `${name}-${++made.n}`;
}

const wire = (p: Pending): SittingCommand & { id: string } => Object.assign({ id: p.id }, p.command);

class SittingLine implements Line {
  readonly id: string;
  readonly player: string;
  readonly #scope: Scope;
  readonly #path: string;
  readonly #next = ids();
  readonly #live: () => boolean;
  readonly #follow: Follower;
  #heldOver = -1;
  #base: SittingView;
  #copy: SittingView;
  #rev: number;
  #skew: number;
  #queue: Pending[] = [];
  #batch: Pending[] = [];
  #tries = 0;
  #sent = 0;
  #over = false;
  #timer: Release | null = null;
  readonly #viewers: ((view: SittingView) => void)[] = [];
  readonly #readers: (() => void)[] = [];
  readonly #goners: ((why: Gone) => void)[] = [];

  constructor(scope: Scope, id: string, player: string, opened: Read & { view: SittingView }, live: () => boolean) {
    this.id = id;
    this.player = player;
    this.#scope = scope;
    this.#live = live;
    this.#follow = follower(scope, () => this.#readOnce());
    this.#path = `/v1/game/sittings/${id}`;
    this.#base = opened.view;
    this.#copy = opened.view;
    this.#rev = opened.rev;
    this.#skew = opened.leafNow - outside.now();
    scope.hold(outside.leaving(() => this.#flush()));
    scope.hold(outside.wake(() => this.#follow.want()));
    this.#plan();
  }

  get view(): SittingView {
    return this.#copy;
  }
  now(): number {
    return outside.now() + this.#skew;
  }
  waiting(): boolean {
    return this.#batch.length > 0 || this.#queue.length > 0;
  }
  owed(): boolean {
    return this.#follow.owed();
  }
  onView(fn: (view: SittingView) => void): void {
    this.#viewers.push(fn);
  }
  onGone(fn: (why: Gone) => void): void {
    this.#goners.push(fn);
  }
  onRead(fn: () => void): void {
    this.#readers.push(fn);
  }

  send(command: SittingCommand, predict?: (view: SittingView) => SittingView): Promise<Answer> {
    return new Promise<Answer>((answer) => {
      if (this.#over) return answer({ refused: "gone", why: "" });
      this.#queue.push({ id: this.#next(), command, predict, answer });
      if (predict) this.#copy = predict(this.#copy);
      this.#post();
    });
  }

  read(): void {
    this.#follow.want();
  }

  heard(rev: number): void {
    if (this.#over || rev <= this.#rev) return;
    if (this.#batch.length > 0) this.#heldOver = Math.max(this.#heldOver, rev);
    else this.#follow.want();
  }

  liveMoved(cameIn: boolean): void {
    this.#plan();
    if (cameIn) this.#follow.want();
  }

  async #readOnce(): Promise<Went> {
    if (this.#over) return "stop";
    if (this.#batch.length > 0) return "later";
    const sent = this.#sent;
    const reply = await ask(`${this.#path}?rev=${this.#rev}`);
    if (this.#over) return "stop";
    if (sent !== this.#sent) return "later";
    if (reply.status !== 200) return this.#trouble(reply.status, reply.body) === "again" ? "failed" : "stop";
    const answer = readAnswer(reply.body);
    if (!answer) {
      outside.reload();
      return "stop";
    }
    this.#took(answer);
    for (const fn of this.#readers) fn();
    return "landed";
  }

  close(): void {
    this.#follow.stop();
    this.#flush();
    this.#settle("gone");
    this.#over = true;
    this.#scope.close();
  }

  #rebuild(): SittingView {
    return [...this.#batch, ...this.#queue].reduce((v, p) => p.predict?.(v) ?? v, this.#base);
  }
  // A read and a command's answer may come in either order, and the older must not roll the table back.
  #took(answer: Read): void {
    if (answer.rev < this.#rev) return;
    this.#skew = answer.leafNow - outside.now();
    if (answer.view && answer.rev > this.#rev) this.#base = answer.view;
    this.#rev = answer.rev;
    this.#show();
    this.#plan();
  }
  #show(): void {
    const shown = JSON.stringify(this.#copy);
    this.#copy = this.#rebuild();
    if (JSON.stringify(this.#copy) !== shown) for (const fn of this.#viewers) fn(this.#copy);
  }
  #gone(why: Gone): void {
    if (this.#over) return;
    this.#over = true;
    this.#follow.stop();
    this.#timer?.();
    this.#settle(why);
    for (const fn of this.#goners) fn(why);
  }
  #settle(why: string): void {
    for (const p of [...this.#batch, ...this.#queue]) p.answer({ refused: why, why: "" });
    this.#batch = [];
    this.#queue = [];
  }
  #trouble(status: number, body: unknown): "again" | "stop" {
    const code = isRecord(body) ? body.code : null;
    if (status === 401) this.#gone("signedout");
    else if (status === 404) this.#gone("missing");
    else if (status === 409 && code === "state_unreadable") this.#gone("unreadable");
    else if (status === 409 && code === "not_you") outside.reload();
    else return "again";
    return "stop";
  }
  #plan(): void {
    this.#timer?.();
    this.#timer = null;
    if (this.#over) return;
    const due = deadlineOf(this.#base);
    const toDeadline = due === null ? Infinity : due - this.now() + AFTER_DEADLINE;
    const polled = this.#live() ? Infinity : stillToTake(this.#base) ? CAROUSEL_EVERY : POLL_EVERY;
    const wait = Math.min(polled, Math.max(AFTER_DEADLINE, toDeadline));
    if (Number.isFinite(wait)) this.#timer = this.#scope.after(wait, () => this.#follow.want());
  }

  #post(): void {
    if (this.#over || this.#batch.length > 0 || this.#queue.length === 0) return;
    this.#batch = this.#queue.splice(0, MOST_COMMANDS);
    this.#sent++;
    void this.#send(this.#batch);
  }
  async #send(batch: Pending[]): Promise<void> {
    const reply = await ask(this.#path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ player: this.player, commands: batch.map(wire) }),
    });
    if (this.#over || this.#batch !== batch) return;
    const answer = reply.status === 200 ? readAnswer(reply.body) : null;
    if (reply.status === 200 && !answer) return outside.reload();
    if (answer) return this.#answered(batch, answer);
    if (reply.status === 400) return this.#answered(batch, null);
    if (this.#trouble(reply.status, reply.body) === "stop") return;
    this.#scope.after(backoff(RETRY, this.#tries++), () => void this.#send(batch));
  }
  #answered(batch: Pending[], answer: Read | null): void {
    this.#batch = [];
    this.#tries = 0;
    if (answer) this.#took(answer);
    this.#show();
    if (this.#heldOver > this.#rev) this.#follow.want();
    this.#heldOver = -1;
    for (const p of batch)
      p.answer(
        answer ? answerOf(answer.results, p.id) : { refused: "invalid_command", why: "Leaf would not take that." },
      );
    this.#post();
    this.#follow.kick();
  }

  #flush(): void {
    const left = [...this.#batch, ...this.#queue];
    if (left.length === 0) return;
    outside
      .fetch(this.#path, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ player: this.player, commands: left.map(wire) }),
        keepalive: true,
      })
      .catch(() => undefined);
  }
}

export function openLine(
  parent: Scope,
  id: string,
  player: string,
  first: unknown,
  live: () => boolean = hearing,
): Line | null {
  const opened = readAnswer(first);
  if (opened?.view) return new SittingLine(parent.child(), id, player, { ...opened, view: opened.view }, live);
  if (isRecord(first) && isRecord(first.state)) outside.reload();
  return null;
}
