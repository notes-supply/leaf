import { CLOSE, type Device, LIVE_VERSION } from "@sequoia-leaf/core";

import { Allowance } from "../allowance.ts";
import type { Identity } from "../api/api.ts";
import { type Link, NO_LINK } from "./lifecycle.ts";
import type { Pipe } from "./pipe.ts";
import type { Hall, Occupant } from "./room.ts";

const MOVES = { rate: 30, burst: 40 } as const;
const TEXTS = { rate: 8, burst: 20 } as const;
const ACTS = { rate: 3, burst: 6 } as const;
const OPENS = { rate: 0.1, burst: 10 } as const;
const HANDOFFS = { rate: 0.5, burst: 10 } as const;
const STRIKES = { rate: 1, burst: 200 } as const;

export type Place =
  | { readonly at: "none" }
  | { readonly at: "room"; readonly room: Hall; readonly occupant: Occupant; readonly hearing: () => void };
export const NOWHERE: Place = { at: "none" };

export class Player {
  identity: Identity;
  place: Place = NOWHERE;
  link: Link<Pipe> = NO_LINK;
  listener: Pipe | null = null;
  opening = 0;
  device: Device | null = null;
  actedTold = Number.NEGATIVE_INFINITY;
  readonly moves: Allowance;
  readonly texts: Allowance;
  readonly acts: Allowance;
  readonly opens: Allowance;
  readonly handoffs: Allowance;
  readonly strikes: Allowance;

  constructor(identity: Identity, now: number) {
    this.identity = identity;
    this.moves = new Allowance(MOVES, now);
    this.texts = new Allowance(TEXTS, now);
    this.acts = new Allowance(ACTS, now);
    this.opens = new Allowance(OPENS, now);
    this.handoffs = new Allowance(HANDOFFS, now);
    this.strikes = new Allowance(STRIKES, now);
  }

  strike(now: number, dropped: () => void): void {
    dropped();
    if (!this.strikes.take(now)) this.pipe?.close(CLOSE.policy, "too much that could not be taken");
  }

  get pipe(): Pipe | null {
    return this.link.state === "open" ? this.link.pipe : null;
  }

  get speaks(): number {
    return this.pipe?.speaks ?? LIVE_VERSION;
  }

  send(frame: string | Uint8Array): boolean {
    return this.pipe?.send(frame) ?? false;
  }

  connection(): Pipe | null {
    return this.pipe;
  }

  tell(frame: string): boolean {
    const heard = this.send(frame);
    return (this.listener?.send(frame) ?? false) || heard;
  }

  gone(now: number): boolean {
    return (
      this.opening === 0 &&
      this.link.state === "none" &&
      this.listener === null &&
      this.place.at === "none" &&
      [this.moves, this.texts, this.acts, this.opens, this.handoffs, this.strikes].every((a) => a.full(now))
    );
  }
}
