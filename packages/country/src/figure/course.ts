/**
 * A way being followed as a smooth line (`walker.ts`, `trap.ts`): the points of a way found round
 * whatever is solid (`way.ts`, already pulled straight wherever nothing is in the line), followed by
 * heading each moment for a point a little further along it than the mover has come. So each corner is
 * rounded by about that much, and nothing stops at a point of it.
 *
 * How far along the way the mover has come only grows: each moment it is the nearest point of the way
 * to the mover within a short reach ahead of where it was. So a hairpin (a way that comes to a point
 * and leaves it back the way it came) is gone round, never circled. Where the line to the point ahead
 * is not clear from where the mover is, it heads for the first point of the way far enough off that
 * can be seen.
 */
import { blocked, type Place, type Solid } from "@sequoia-leaf/factory";

/** How far ahead of where it has come the mover's nearest point of the way is looked for, in pixels: a walker's (`Course.reach`). */
const REACH = 24;

const far = (a: Place, b: Place): number => Math.hypot(b.x - a.x, b.y - a.y);
/** The way from `a` to `b`, one pixel long (none where they are one place). */
const unit = (a: Place, b: Place): Place => {
  const d = far(a, b);
  return d < 1e-9 ? { x: 0, y: 0 } : { x: (b.x - a.x) / d, y: (b.y - a.y) / d };
};
/** The nearest point along the way ahead the aim comes down to (`aim`), in pixels, where none further can be seen. */
const AIM_LEAST = 8;
/** Pixels of the way a bend is judged over (`bendPace`): its radius is this over how far it turns. */
const BEND = 96;

/** A corner of a way rounded (`Course.rounded`): its turn (radians, signed), how far either side of its point the arc begins and ends, its radius, the points either side it was worked out between, and the solid's version it was judged by. */
interface Round {
  readonly a: Place;
  readonly c: Place;
  readonly turn: number;
  readonly t: number;
  readonly r: number;
  readonly version: number;
}

/** A turn under this (radians) is driven straight through, rounded or not; at a corner kept as a point that turns more, a mover stands and turns (`sharpAt`). */
const SHARP = 0.05;
/** Pixels: two points of a way nearer than this are one (`add`). */
const MERGE = 2;
/** How many straight pieces a rounded corner's arc is judged clear by. */
const ROUND_PIECES = 4;

/**
 * How a way's corners are rounded for a mover to be driven along (`Course.rounded`): the radius for a turn
 * of so many radians (none: the corner kept as a point), the least radius worth rounding on (a tighter
 * corner is kept as a point, to be turned at where it stands), and the solid each arc keeps `room` from.
 */
export interface Rounding {
  readonly radius: (turn: number) => number;
  readonly least: number;
  readonly solid: Solid;
  readonly room: number;
  /** Where the mover is along the way: no corner's arc begins behind it (a corner the way on makes only once it has joined), and its bends are judged from there. */
  readonly from?: number;
}

/** The fastest a mover may go to come down to `pace` over `d` pixels (none, or less, at once), braking as it does. */
export type Braked = (pace: number, d: number) => number;

/** A way as a line to follow: its points from where it set off. */
export class Course {
  readonly #points: Place[];
  /** How far along the way each point is, in pixels. */
  readonly #at: number[];
  /** How far along the way the mover has come; and where it had come as its step began (`tick`), for a stepped mover. */
  #gone = 0;
  #from: number | null = null;
  /** How many ways have been joined on after its end (`join`). */
  #joins = 0;
  /**
   * How far ahead of where it has come its nearest point of the way is looked for, in pixels: a walker
   * keeps to the way's line, 24; a trap rounds a corner on its arc, and its nearest point jumps on further.
   */
  readonly #reach: number;

  constructor(from: Place, points: readonly Place[], reach = REACH) {
    this.#reach = reach;
    this.#points = [{ x: from.x, y: from.y }];
    this.#at = [0];
    this.add(points);
  }

  /** The way's last point, and its length. */
  get end(): Place {
    return this.#points.at(-1) ?? { x: 0, y: 0 };
  }
  traceAhead(visit: (p: Place) => void) {
    for (let i = this.#stretchOf(this.#gone) + 1; i < this.#points.length; i++) {
      const next = this.#points[i];
      if (next) visit(next);
    }
  }
  get progress(): number {
    return this.#gone;
  }
  get length(): number {
    return this.#long;
  }
  /** How many ways have been joined on after its end (`join`): a proof tells its line grown by a join from anything else by it. */
  get joins(): number {
    return this.#joins;
  }
  /** Its points from the stretch it is on, as kept (not a copy): for a proof to judge its line by. */
  get line(): readonly Place[] {
    return this.#points;
  }
  get #long(): number {
    return this.#at.at(-1) ?? 0;
  }

  /**
   * More of the way, after its end. A point within `MERGE` of the way's end only moves its end there: no
   * stretch so short that the turn between its ends' neighbours reads as the way turning about.
   */
  add(points: readonly Place[]): void {
    for (const p of points) {
      if (this.#points.length > 1 && far(this.end, p) < MERGE) {
        this.#points.pop();
        this.#at.pop();
      }
      this.#at.push(this.#long + far(this.end, p));
      this.#points.push(p);
    }
  }

  /**
   * The way on, joined after its end (`next`, a way that sets off from its end): one line, how far the
   * mover has come along it kept. What it has gone past is let go.
   */
  join(next: Course): void {
    const k = this.#stretchOf(this.#gone);
    this.#points.splice(0, k);
    this.#at.splice(0, k);
    this.add(next.#points.slice(1));
    this.#joins++;
  }

  /** The way cut short `d` pixels on from where the mover has come, its end there: the rest given up, a way to be joined on there anew. */
  cutAhead(d: number): void {
    const s = Math.min(this.#long, this.#gone + d);
    const [k, p] = [this.#stretchOf(s), this.#pointAt(s)];
    this.#points.splice(k + 1);
    this.#at.splice(k + 1);
    this.#points.push(p);
    this.#at.push(s);
  }

  /** The point `s` pixels along the way (its end past it), looked at only. */
  at(s: number): Place {
    return this.#pointAt(Math.min(s, this.#long));
  }

  /**
   * How far along the way a mover comes, going `d` pixels on from `s` along the way's rounded line
   * (`rounded`): round a rounded corner, by the arc's own length (shorter than the way round its point, two of
   * its `t`), and straight on at one; across where an arc begins or ends, each part by its own, so it keeps its
   * pace round the arc and neither slows into it nor speeds out of it.
   */
  ahead(s: number, d: number, how: Rounding): number {
    let [at, left] = [s, d];
    for (let n = 0; n < 16 && left > 1e-9; n++) {
      const arc = this.#arcAt(at, how);
      // On an arc, to its end at its own length; on a straight, to where the next arc begins.
      const [to, f] = arc === null ? [this.#arcFrom(at, how), 1] : [arc.to, arc.f];
      if (left <= (to - at) / f) return at + left * f;
      [left, at] = [left - (to - at) / f, to];
    }
    return at + left;
  }

  /** The rounded corner's arc `s` lies on (`rounded`): where it ends along the way, and how much further along the way each pixel of it goes; null on a straight. */
  #arcAt(s: number, how: Rounding): { readonly to: number; readonly f: number } | null {
    const k = this.#stretchOf(s);
    for (const v of [k, k + 1]) {
      const r = this.#roundAt(v, how);
      const at = this.#at[v] ?? 0;
      if (r !== null && r.t > 0 && s >= at - r.t && s < at + r.t)
        return { to: at + r.t, f: (2 * r.t) / Math.max(1e-6, r.r * Math.abs(r.turn)) };
    }
    return null;
  }

  /** Where the next rounded corner's arc after `s` begins along the way (`rounded`); the way's end past its last. */
  #arcFrom(s: number, how: Rounding): number {
    const k = this.#stretchOf(s);
    for (let v = k; v <= k + 2 && v + 1 < this.#points.length; v++) {
      const r = this.#roundAt(v, how);
      const from = (this.#at[v] ?? 0) - (r?.t ?? 0);
      if (r !== null && r.t > 0 && from > s) return from;
    }
    return Math.max(s, this.#at[Math.min(k + 2, this.#points.length - 1)] ?? this.#long);
  }

  /** The corners worked out so far (`rounded`), by the point of each. */
  readonly #rounds = new WeakMap<Place, Round>();

  /**
   * The point `s` pixels along the way (its end past it) with its corners rounded, looked at only: each
   * on the arc that meets both its stretches, of the radius `how` gives for how far it turns (none: its
   * point kept), never further from its point than half of either stretch, and as near its point as it
   * must be for the arc to keep its room from anything solid (narrowed by halves; under `least`, kept).
   */
  rounded(s: number, how: Rounding): Place {
    const along = Math.max(0, Math.min(s, this.#long));
    const k = this.#stretchOf(along);
    for (const v of [k, k + 1]) {
      const round = this.#roundAt(v, how);
      const b = this.#points[v];
      const d = along - (this.#at[v] ?? 0);
      if (round === null || round.t <= 0 || b === undefined || Math.abs(d) >= round.t) continue;
      const u = unit(round.a, b);
      const side = Math.sign(round.turn);
      const p1 = { x: b.x - u.x * round.t, y: b.y - u.y * round.t };
      const c = { x: p1.x - u.y * side * round.r, y: p1.y + u.x * side * round.r };
      const f = (round.turn * (d + round.t)) / (2 * round.t);
      const [dx, dy, cos, sin] = [p1.x - c.x, p1.y - c.y, Math.cos(f), Math.sin(f)];
      return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos };
    }
    return this.#pointAt(along);
  }

  /** The corner at the way's point `v` rounded (`rounded`), worked out once for its two stretches and the solid as it is (`t` 0: its point kept); null at either end. */
  #roundAt(v: number, how: Rounding): Round | null {
    const [a, b, c] = [this.#points[v - 1], this.#points[v], this.#points[v + 1]];
    if (a === undefined || b === undefined || c === undefined) return null;
    const { solid } = how;
    const kept = this.#rounds.get(b);
    if (kept !== undefined && kept.a === a && kept.c === c && kept.version === solid.version()) return kept;
    const [u, w] = [unit(a, b), unit(b, c)];
    const turn = Math.atan2(u.x * w.y - u.y * w.x, u.x * w.x + u.y * w.y);
    const tan = Math.tan(Math.abs(turn) / 2);
    // Never beginning behind the mover: a corner it is already in the arc of, as wide as the way ahead of it allows.
    const ahead = how.from === undefined ? Number.POSITIVE_INFINITY : (this.#at[v] ?? 0) - how.from;
    const widest = Math.min(how.radius(Math.abs(turn)) * tan, far(a, b) / 2, far(b, c) / 2, ahead);
    const t = tan > 1e-6 ? this.#clearArc(a, b, c, turn, widest, how) : 0;
    const it = { a, c, turn, t, r: t > 0 ? t / tan : 0, version: solid.version() };
    this.#rounds.set(b, it);
    return it;
  }

  /** How far before and after its point the arc round the corner `b` begins and ends: as far as `widest`, narrowed by halves until it keeps its room from what is solid; 0 (its point kept) under `least` or half a pixel. */
  #clearArc(a: Place, b: Place, c: Place, turn: number, widest: number, how: Rounding): number {
    const least = Math.max(0.5, how.least * Math.tan(Math.abs(turn) / 2));
    for (let t = widest; t >= least; t /= 2) if (this.#arcClear(a, b, c, turn, t, how.solid, how.room)) return t;
    return 0;
  }

  /** How far along the way the first corner after `from`, up to `to`, is that is kept as a point (`rounded`): to be stood at and turned at there; null where none is. */
  sharpAt(from: number, to: number, how: Rounding): number | null {
    for (let v = this.#stretchOf(from) + 1; v + 1 < this.#points.length && (this.#at[v] ?? 0) <= to; v++) {
      const at = this.#at[v] ?? 0;
      const r = at > from ? this.#roundAt(v, how) : null;
      if (r !== null && r.t <= 0 && Math.abs(r.turn) >= SHARP) return at;
    }
    return null;
  }

  /** Whether the arc round the corner `b` (between `a` and `c`) beginning `t` before it keeps `room` from anything `solid`. */
  #arcClear(a: Place, b: Place, c: Place, turn: number, t: number, solid: Solid, room: number): boolean {
    const [u, w] = [unit(a, b), unit(b, c)];
    const p1 = { x: b.x - u.x * t, y: b.y - u.y * t };
    const r = t / Math.tan(Math.abs(turn) / 2);
    const side = Math.sign(turn);
    const centre = { x: p1.x - u.y * side * r, y: p1.y + u.x * side * r };
    let last = p1;
    for (let k = 1; k <= ROUND_PIECES; k++) {
      const f = (turn * k) / ROUND_PIECES;
      const [dx, dy] = [p1.x - centre.x, p1.y - centre.y];
      const q =
        k === ROUND_PIECES
          ? { x: b.x + w.x * t, y: b.y + w.y * t }
          : { x: centre.x + dx * Math.cos(f) - dy * Math.sin(f), y: centre.y + dx * Math.sin(f) + dy * Math.cos(f) };
      if (blocked(solid, last.x, last.y, q.x, q.y, room) !== null) return false;
      last = q;
    }
    return true;
  }

  /** The point `s` pixels along the way. */
  #pointAt(s: number): Place {
    const k = this.#stretchOf(s);
    const [a, b] = [this.#points[k], this.#points[k + 1]];
    if (a === undefined) return this.end;
    if (b === undefined) return a;
    const [s0, s1] = [this.#at[k] ?? 0, this.#at[k + 1] ?? 0];
    const t = s1 > s0 ? (s - s0) / (s1 - s0) : 0;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }

  /** The stretch `s` pixels along the way lies on. */
  #stretchOf(s: number): number {
    // The last stretch beginning at or before `s` (the first, where none does), by halving: the distances only grow.
    let [lo, hi] = [0, Math.max(0, this.#points.length - 2)];
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((this.#at[mid] ?? 0) <= s) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  /** How far along the way a place has come: the nearest point to it within its reach ahead of where it had come. */
  #pass(p: Place): void {
    this.#gone = this.#nearestAlong(p);
  }

  /**
   * The step a mover is driven in begins (a trap's tick): how far ahead its nearest point is looked for
   * counts from where it had come at this, however often it is looked at in the step. A course never
   * stepped (a walker's) counts from wherever it had come.
   */
  tick(): void {
    this.#from = this.#gone;
  }

  /** How far along the way a place has come, looked at only: the nearest point to it within its reach ahead of where it had come (`tick`). */
  #nearestAlong(p: Place): number {
    const [from, to] = [this.#gone, Math.min(this.#long, (this.#from ?? this.#gone) + this.#reach)];
    let [best, near] = [from, far(p, this.#pointAt(from))];
    for (let k = this.#stretchOf(from); k + 1 < this.#points.length && (this.#at[k] ?? 0) <= to; k++) {
      const [a, b] = [this.#points[k], this.#points[k + 1]];
      if (a === undefined || b === undefined) break;
      const [s0, s1] = [this.#at[k] ?? 0, this.#at[k + 1] ?? 0];
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const long = dx * dx + dy * dy;
      const t = long < 1e-9 ? 0 : ((p.x - a.x) * dx + (p.y - a.y) * dy) / long;
      const s = Math.max(from, Math.min(to, s0 + Math.max(0, Math.min(1, t)) * (s1 - s0)));
      const d = far(p, this.#pointAt(s));
      if (d < near) [best, near] = [s, d];
    }
    return best;
  }

  /** Where a mover at `p` is along the way, as it is followed: how far along it has come, how far it stands off the way there, and which way the way runs there (radians). */
  where(p: Place): { readonly along: number; readonly off: number; readonly runs: number } {
    // Looked at only: where it has come is not moved by looking.
    const along = this.#nearestAlong(p);
    const at = this.#pointAt(along);
    const [a, b] = along + 8 <= this.#long ? [at, this.#pointAt(along + 8)] : [this.#pointAt(along - 8), at];
    return { along, off: far(p, at), runs: Math.atan2(b.y - a.y, b.x - a.x) };
  }

  /** How far it is from a place to the way's end, along the way. */
  left(p: Place): number {
    this.#pass(p);
    return this.#long - this.#gone + (this.#gone >= this.#long ? far(p, this.end) : 0);
  }

  /**
   * The fastest a mover at `p` may go to make every bend of the way that begins within `reach` pixels
   * ahead of it, braking as it does (`braked`: the fastest pace it comes down to a pace from over a length):
   * each bend's own pace (`arc` of its radius, judged over `BEND` pixels of the way either side of where it
   * begins, or what is left of the way), and as much faster as braking to it from here allows. Judged from
   * where the mover is to its braking distance, at any pace and up to the way's end: a junction's hairpin is
   * slowed for before it comes, not overshot.
   */
  bendPace(
    p: Place,
    reach: number,
    arc: (radius: number) => number,
    braked: Braked,
    cut = Infinity,
    round?: Rounding,
  ): number {
    // From where the mover is along the way: as its rounding says (on its rounded line), else its nearest point.
    const along = round?.from;
    if (along === undefined) this.#pass(p);
    const gone = along ?? this.#gone;
    const corners = round === undefined ? Number.POSITIVE_INFINITY : this.#cornersPace(gone, reach, arc, braked, round);
    return Math.min(corners, this.#lengthsPace(gone, reach, arc, braked, cut));
  }

  /**
   * Each corner within `reach` of `gone` as it is rounded (`rounded`): the pace of its own arc, braked for from here
   * to where that arc begins, and kept until it is out of it (the corner behind it, past its point, still on its arc's
   * second half); a corner that could not be rounded (what stands by it, or a hairpin), at a crawl.
   */
  #cornersPace(gone: number, reach: number, arc: (radius: number) => number, braked: Braked, round: Rounding): number {
    let most = Number.POSITIVE_INFINITY;
    for (
      let v = Math.max(1, this.#stretchOf(gone));
      v + 1 < this.#points.length && (this.#at[v] ?? 0) <= gone + reach;
      v++
    ) {
      const r = this.#roundAt(v, round);
      if (r === null || Math.abs(r.turn) < SHARP || (this.#at[v] ?? 0) + r.t <= gone) continue;
      most = Math.min(most, braked(arc(r.r), (this.#at[v] ?? 0) - r.t - gone));
    }
    return most;
  }

  /** Each bend within `reach` of `gone`, judged over lengths of the way (`BEND` either side), braked for from here. */
  #lengthsPace(gone: number, reach: number, arc: (radius: number) => number, braked: Braked, cut: number): number {
    let most = Number.POSITIVE_INFINITY;
    const at = (s: number): Place => this.#pointAt(Math.min(s, this.#long));
    // Judged over lengths set along the way itself, not from where the mover is: a bend is judged alike at every step.
    const step = BEND / 4;
    for (let s = Math.floor(gone / step) * step; s < Math.min(gone + reach, this.#long); s += step) {
      const [a, b, c] = [at(s), at(s + BEND), at(s + 2 * BEND)];
      // Too little of the way left past it to judge a bend by.
      if (far(a, b) < 8 || far(b, c) < 8) continue;
      const turn = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x);
      const bend = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
      if (bend < 0.05) continue;
      // Its radius over the length it is judged by; and, a sharp corner, the arc round it that keeps within `cut` of it.
      const pace = arc(Math.min((far(a, b) + far(b, c)) / 2 / bend, cut / (1 / Math.cos(bend / 2) - 1)));
      // Its pace by where it bends, the middle of the length it is judged over (`b`).
      most = Math.min(most, braked(pace, s + BEND - gone));
    }
    return most;
  }

  /**
   * The point to head for from a place: `ahead` pixels along the way past how far it has come, or as near
   * as half that again and again, the first whose straight line is `clear` (a corner by water: never a
   * point behind it, which would turn it back and forth); else the first point of the way at least `ahead`
   * off that can be seen from the place; else the next point of the way.
   */
  aim(p: Place, ahead: number, clear: (from: Place, to: Place) => boolean): Place {
    this.#pass(p);
    // As far ahead along the way as can be seen from here, halving to a near point of it: never one behind.
    for (let d = ahead; d >= AIM_LEAST; d /= 2) {
      const there = this.#pointAt(Math.min(this.#long, this.#gone + d));
      if (clear(p, there)) return there;
    }
    const next = this.#stretchOf(this.#gone) + 1;
    for (let k = next; k < this.#points.length; k++) {
      const q = this.#points[k];
      if (q !== undefined && far(p, q) >= ahead && clear(p, q)) return q;
    }
    return this.#points[next] ?? this.end;
  }
}
