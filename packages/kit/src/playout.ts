import { INTERP_MS, type Motion } from "@sequoia-leaf/core";

const TRANSITS = 40;
// In milliseconds.
const MOST_UNEVEN = 1500;
const SETTLE = 0.1;

export class Playout {
  private readonly transits: number[] = [];
  private behind: number | null = null;
  private at = 0;
  /** How far behind the transits heard want the play, worked out when one is heard rather than each frame. */
  private want: number | null = null;

  heard(time: number, now: number): void {
    this.transits.push(now - time);
    if (this.transits.length > TRANSITS) this.transits.shift();
    this.want = null;
  }

  private wanted(): number {
    if (this.want !== null) return this.want;
    const sorted = this.transits.toSorted((a, b) => a - b);
    const quickest = sorted[0] ?? 0;
    const most = sorted[Math.ceil((sorted.length - 1) * 0.9)] ?? quickest;
    this.want = quickest + Math.min(most - quickest, MOST_UNEVEN) + INTERP_MS;
    return this.want;
  }

  time(now: number): number | null {
    if (this.transits.length === 0) return null;
    const want = this.wanted();
    if (this.behind === null) this.behind = want;
    else {
      const step = Math.max(0, now - this.at) * SETTLE;
      this.behind += Math.max(-step, Math.min(step, want - this.behind));
    }
    this.at = now;
    return now - this.behind;
  }
}

const KEEP_MS = 2500;

export class Track<M extends Motion = Motion> {
  private readonly points: { time: number; m: M }[] = [];

  add(time: number, m: M): void {
    const last = this.points.at(-1);
    if (last && time < last.time) return;
    if (last && time === last.time) this.points.pop();
    this.points.push({ time, m });
    while (this.points.length > 2 && (this.points[1]?.time ?? 0) < time - KEEP_MS) this.points.shift();
  }

  at(time: number): M | null {
    const pts = this.points;
    const first = pts[0];
    const last = pts.at(-1);
    if (!first || !last) return null;
    if (time <= first.time) return first.m;
    if (time >= last.time) return last.m;
    let i = pts.length - 1;
    while (i > 0 && (pts[i - 1]?.time ?? 0) > time) i--;
    const a = pts[i - 1];
    const b = pts[i];
    if (!a || !b) return last.m;
    if (a.m.jump !== b.m.jump) return a.m;
    const k = (time - a.time) / Math.max(1, b.time - a.time);
    return { ...a.m, x: a.m.x + (b.m.x - a.m.x) * k, y: a.m.y + (b.m.y - a.m.y) * k };
  }
}
