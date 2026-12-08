import { CLOSE } from "@sequoia-leaf/core";
import { Effect, Option, Queue, Semaphore } from "effect";
import { Socket } from "effect/socket";

import type { Connection, Tally } from "./room.ts";

export const MOST_WAITING = 1024;

const CLOSED_BY_PAGE: ReadonlySet<number> = new Set([CLOSE.done, 1001, 1005]);

type Frame = string | Uint8Array | Socket.CloseEvent;

// The socket's writer must not suspend a write: the tick writes every player's snapshot one after another, and a write that waited would hold up everybody's.
export class Pipe implements Connection {
  closedWith: number | null = null;
  closedBy: number | null = null;
  private waiting = 0;
  private cut = false;
  private readonly socket = Semaphore.makeUnsafe(1);
  readonly speaks: number;
  private readonly out: Queue.Queue<Frame>;
  private readonly writer: Socket.Writer;
  private readonly motion: (bytes: number) => void;

  constructor(out: Queue.Queue<Frame>, writer: Socket.Writer, speaks: number, motion: (bytes: number) => void) {
    this.out = out;
    this.writer = writer;
    this.speaks = speaks;
    this.motion = motion;
  }

  static make(writer: Socket.Writer, speaks: number, motion: (bytes: number) => void): Effect.Effect<Pipe> {
    return Effect.map(Queue.unbounded<Frame>(), (out) => new Pipe(out, writer, speaks, motion));
  }

  get closed(): boolean {
    return this.closedWith !== null;
  }

  get closedByPage(): boolean {
    return this.closedWith === null && this.closedBy !== null && CLOSED_BY_PAGE.has(this.closedBy);
  }

  get how(): "leaf" | "page" | "drop" {
    return this.closedWith !== null ? "leaf" : this.closedByPage ? "page" : "drop";
  }

  send(frame: string | Uint8Array): boolean {
    if (this.closed) return false;
    if (this.waiting >= MOST_WAITING) {
      this.close(CLOSE.policy, "too far behind");
      return false;
    }
    this.waiting++;
    Queue.offerUnsafe(this.out, frame);
    if (typeof frame !== "string") this.motion(frame.byteLength);
    return true;
  }

  writeIf(take: () => Uint8Array | null, tally: Tally): Effect.Effect<void> {
    const held = Effect.suspend(() => {
      const frame = this.closed ? null : take();
      if (frame === null) {
        tally.passed++;
        return Effect.void;
      }
      if (this.waiting > 0) {
        this.queue(frame, tally);
        return Effect.void;
      }
      return Effect.match(this.writer.write(frame), {
        onFailure: () => undefined,
        onSuccess: () => {
          tally.direct++;
          this.motion(frame.byteLength);
        },
      });
    });
    const inLine = Effect.sync(() => {
      const frame = this.closed ? null : take();
      if (frame === null) tally.passed++;
      else this.queue(frame, tally);
    });
    return Effect.flatMap(this.socket.withPermitsIfAvailable(1)(held), (wrote) =>
      Option.isSome(wrote) ? Effect.void : inLine,
    );
  }

  private queue(frame: Uint8Array, tally: Tally): void {
    if (this.send(frame)) tally.queued++;
    else tally.passed++;
  }

  close(code: number, reason: string): void {
    if (this.closed) return;
    this.closedWith = code;
    this.waiting++;
    Queue.offerUnsafe(this.out, new Socket.CloseEvent(code, reason));
  }

  pump(): Effect.Effect<never, Socket.SocketError> {
    return Effect.forever(
      Effect.flatMap(Queue.takeAll(this.out), (frames) =>
        this.socket.withPermits(1)(
          Effect.andThen(
            Effect.forEach(frames, (frame) => (this.cut ? Effect.void : this.writer.write(frame)), { discard: true }),
            Effect.sync(() => {
              this.waiting -= frames.length;
            }),
          ),
        ),
      ),
    );
  }

  closeNow(code: number, reason: string): Effect.Effect<void> {
    return this.socket.withPermits(1)(
      Effect.suspend(() => {
        if (this.closed) return Effect.void;
        this.closedWith = code;
        this.cut = true;
        return Effect.ignore(this.writer.write(new Socket.CloseEvent(code, reason)));
      }),
    );
  }
}
