import { applyAbout, readWho, type ToClient, type Who } from "@sequoia-leaf/core";

import { outside } from "./net.ts";

interface AboutEars {
  show(who: unknown): void;
  ask(): void;
}

// In milliseconds.
export const ABOUT_ASK_AGAIN = 5000;

export class AboutHeard {
  private lists: { readonly v: number; readonly who: Who } | null = null;
  private askedAt: number | null = null;
  private readonly ears: AboutEars;

  constructor(ears: AboutEars) {
    this.ears = ears;
  }

  given(v: number, who: unknown): void {
    const lists = readWho(who);
    this.lists = lists === null ? null : { v, who: lists };
    this.askedAt = null;
    this.ears.show(who);
  }

  changed(m: Extract<ToClient, { t: "aboutChanged" }>): void {
    const next = this.lists !== null && m.v === this.lists.v + 1 ? applyAbout(this.lists.who, m) : null;
    if (next !== null) {
      this.lists = { v: m.v, who: next };
      return this.ears.show(next);
    }
    this.lists = null;
    const now = outside.elapsed();
    if (this.askedAt !== null && now - this.askedAt < ABOUT_ASK_AGAIN) return;
    this.askedAt = now;
    this.ears.ask();
  }

  forget(): void {
    this.lists = null;
    this.askedAt = null;
  }
}
