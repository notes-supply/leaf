import { Context } from "effect";

export const RequestPlay = Context.Reference<PlayTimes | null>("leaf/RequestPlay", { defaultValue: () => null });

const ms = (ns: bigint) => Math.round(Number(ns) / 1e6);

// A request can queue on a lane another request started, run several jobs or answer
// 202 while work carries on. Only the counters travel with its jobs, never the request.
export class PlayTimes {
  asked = false;
  private codec = 0n;
  private longestCodec = 0n;
  private local = 0n;
  private longestSlice = 0n;
  private worker = 0n;
  private running = 0n;

  coded(elapsed: bigint) {
    this.codec += elapsed;
    if (elapsed > this.longestCodec) this.longestCodec = elapsed;
  }

  slice(elapsed: bigint) {
    this.local += elapsed;
    if (elapsed > this.longestSlice) this.longestSlice = elapsed;
  }

  // Sum each RPC's end minus its start. At a 202, count the part of
  // any outstanding RPC up to the reply, even if the job is still running.
  sent(at: bigint) {
    this.worker -= at;
    this.running++;
  }

  received(at: bigint) {
    this.worker += at;
    this.running--;
  }

  report(at: bigint) {
    if (!this.asked) return;
    const remote = this.worker + this.running * at;
    return {
      catchupMs: ms(this.local + remote),
      workerMs: ms(remote),
      codecMs: ms(this.codec),
      codecMaxMs: ms(this.longestCodec),
      sliceMaxMs: ms(this.longestSlice),
    };
  }
}
