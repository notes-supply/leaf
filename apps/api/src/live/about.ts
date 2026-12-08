import { aboutChange, type ToClient, type Who } from "@sequoia-leaf/core";

// The first version of the wire whose pages are told what changed in who is about, not all of it each time.
export const CHANGES_FROM = 3;

interface AboutFrames {
  readonly whole: string;
  readonly changed: string;
}

const say = (m: ToClient): string => JSON.stringify(m);

export class AboutTold {
  private last: { readonly v: number; readonly who: Who; readonly whole: string } | null = null;

  whole(): string | null {
    return this.last?.whole ?? null;
  }

  next(who: Who): AboutFrames {
    const before = this.last;
    const v = (before?.v ?? 0) + 1;
    const whole = say({ t: "about", v, who });
    this.last = { v, who, whole };
    const changed = before === null ? whole : say({ t: "aboutChanged", v, ...aboutChange(before.who, who) });
    return { whole, changed: changed.length < whole.length ? changed : whole };
  }
}
