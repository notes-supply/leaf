import { clearInterval, setInterval } from "node:timers";

import type { Clock } from "effect";

// One timer for the writer, running only while there are requests. A late
// callback sees any work that held up this request, including another lane.
// Count only how late it was. In particular a long sleep or a worker RPC with
// a free event loop is not a long turn on the writer.
const EVERY_MS = 2;
const EVERY_NS = BigInt(EVERY_MS) * 1_000_000n;
export class WriterWatch {
  private readonly open = new Set<WriterWindow>();
  private pulse: ReturnType<typeof setInterval> | undefined;

  private readonly beat = () => {
    for (const window of this.open) window.sample();
  };

  start(window: WriterWindow) {
    this.open.add(window);
    this.pulse ??= setInterval(this.beat, EVERY_MS).unref();
  }

  stop(window: WriterWindow) {
    this.open.delete(window);
    if (!this.open.size) {
      clearInterval(this.pulse);
      this.pulse = undefined;
    }
    // A response can finish synchronously before the late timer gets a turn.
    window.sample();
  }
}

export class WriterWindow {
  private longest = 0n;
  private at: bigint;
  private readonly clock: Clock.Clock;

  constructor(clock: Clock.Clock, began: bigint) {
    this.clock = clock;
    this.at = began;
  }

  sample() {
    const now = this.clock.monotonicTimeNanosUnsafe();
    const late = now - this.at - EVERY_NS;
    if (late > this.longest) this.longest = late;
    this.at = now;
  }

  get delayMs() {
    return Math.round(Number(this.longest) / 1e6);
  }
}
