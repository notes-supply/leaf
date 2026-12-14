import { Clock, Context, Effect } from "effect";

export const RequestPlay = Context.Reference<PlayTimes | null>("leaf/RequestPlay", { defaultValue: () => null });

const ms = (ns: bigint) => Math.round(Number(ns) / 1e6);

// An open can wait for an earlier catch-up before it even has a lane job.
// Count the wait even if a 202 reaches the page first.
type Before = "relay" | "priorTend" | "priorRead" | "sameBatch";
export const during = <A, E, R>(part: Before, work: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const request = yield* RequestPlay;
    if (!request) return yield* work;
    const clock = yield* Clock.Clock;
    request.begin(part, clock.monotonicTimeNanosUnsafe());
    return yield* Effect.ensuring(
      work,
      Effect.sync(() => request.end(part, clock.monotonicTimeNanosUnsafe())),
    );
  });

// One request can run several jobs (both sides of a trade). Charge each
// instant once. A more specific wait wins over a general one, and actual
// work on the writer wins over any concurrent wait.
const priority = [
  "worker",
  "sqlite",
  "workerQueue",
  "turn",
  "play",
  "lane",
  "priorTend",
  "priorRead",
  "sameBatch",
  "relay",
] as const;
type Phase = (typeof priority)[number];
type Part = Phase | "entry" | "tick" | "codec" | "view" | "reply";

// Only counters travel with jobs. No request, job or yard is kept here.
// Entry covers admission and the handler up to the first Play operation.
// Reply covers handovers between operations and preparing the HTTP response.
export class PlayTimes {
  private longestCodec = 0n;
  private longestSlice = 0n;
  private worker = 0n;
  private readonly active: Partial<Record<Phase, number>> = {};
  private readonly elapsed: Partial<Record<Part, bigint>> = {};
  private between: "entry" | "reply" = "entry";
  private last: bigint;

  constructor(began: bigint) {
    this.last = began;
  }

  private until(at: bigint) {
    if (at === this.last) return;
    let part: Part = this.between;
    for (const candidate of priority) {
      if (this.active[candidate]) {
        part = candidate;
        break;
      }
    }
    this.elapsed[part] = (this.elapsed[part] ?? 0n) + at - this.last;
    this.last = at;
  }

  begin(part: Phase, at: bigint) {
    this.until(at);
    this.active[part] = (this.active[part] ?? 0) + 1;
    this.between = "reply";
    if (part === "worker") this.worker -= at;
  }

  end(part: Phase, at: bigint) {
    this.until(at);
    this.active[part] = (this.active[part] ?? 0) - 1;
    if (part === "worker") this.worker += at;
  }

  spent(part: "codec" | "tick" | "view", start: bigint, elapsed: bigint) {
    this.until(start);
    this.elapsed[part] = (this.elapsed[part] ?? 0n) + elapsed;
    this.last = start + elapsed;
    if (part === "codec" && elapsed > this.longestCodec) this.longestCodec = elapsed;
    if (part === "tick" && elapsed > this.longestSlice) this.longestSlice = elapsed;
  }

  report(at: bigint) {
    if (this.between === "entry") return;
    this.until(at);
    const remote = this.worker + BigInt(this.active.worker ?? 0) * at;
    // Round boundaries so that even a request split across many tiny
    // phases adds up to exactly the rounded HTTP duration.
    const requestMs: Record<string, number> = {};
    let through = 0n;
    for (const [key, elapsed] of Object.entries(this.elapsed)) {
      const was = ms(through);
      through += elapsed;
      const duration = ms(through) - was;
      if (duration) requestMs[key] = duration;
    }
    return {
      requestMs,
      catchupMs: ms((this.elapsed.tick ?? 0n) + remote),
      workerMs: ms(remote),
      codecMs: ms(this.elapsed.codec ?? 0n),
      codecMaxMs: ms(this.longestCodec),
      sliceMaxMs: ms(this.longestSlice),
    };
  }
}
