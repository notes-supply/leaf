/**
 * The road under the trap (`trap.ts`): how fast its ground lets it go, and the help a road gives the
 * driver. The trap is steered freely, never on rails; but while it is on a road or a lane (or within
 * its own breadth of one) and is asked to go roughly along it (within `DRIVE.join`), it is turned
 * gently to the road's own line and kept on it, heading for a point a little ahead along the line, so
 * a key held down a winding road follows the road. At a fork the way asked picks the branch nearer it.
 * Asked clearly across the road, it leaves it.
 *
 * At the driving rung the help is stronger (`Asking`): a key held without change keeps the road it is
 * on whatever the road does, round its bends, over its bridges and on into the road it runs into; a
 * fresh press keeps or joins a road only within `DRIVE.join` of the way asked, and a wider one leaves
 * it. So following a road is holding a key, and leaving it is pressing again the way you want to go.
 *
 * Its pace is the way's it is on or beside (the one it is kept on, else the nearest): a road's, or a
 * lane's, also on road ground that is no way's (a town's square); leaving every way, that pace is kept
 * for a breath, and then it is the open ground's.
 */
import { arcPace, DRIVE } from "@sequoia-leaf/country/figure/feel.ts";

import { along, type Line, type Lines, type Near } from "./lines.ts";

/** The ground the trap is on, by its pace. */
export type Ground = "road" | "lane" | "off";

/**
 * How the keys asking a way are judged: as at a near step; or at the driving rung, a key held
 * without change since the last step, or a fresh press (`Reins`).
 */
export type Asking = "near" | "held" | "fresh";

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** The way along a line nearest a way asked: its sign (1 along its points, -1 back), and how far off the asked way it is. */
function wayAlong(n: Near, angle: number): { sign: 1 | -1; off: number } {
  const forth = Math.atan2(n.uy, n.ux);
  const a = Math.abs(wrap(forth - angle));
  return a <= Math.PI / 2 ? { sign: 1, off: a } : { sign: -1, off: Math.PI - a };
}

/** Whether a place's foot on a line is at the line's end, going `sign` along it: the road it ends on takes over. */
function atEnd(n: Near, sign: 1 | -1): boolean {
  const end = sign > 0 ? n.line.points.at(-1) : n.line.points[0];
  return end !== undefined && Math.hypot(end.x - n.x, end.y - n.y) < 1;
}

/** The way along a line nearest `angle`, of those `on`, within `most` of it; null for none. */
function nearestWay(on: readonly Near[], angle: number, most: number): { n: Near; sign: 1 | -1 } | null {
  let best: { n: Near; sign: 1 | -1; off: number } | null = null;
  for (const n of on) {
    const w = wayAlong(n, angle);
    if (best === null || w.off < best.off) best = { n, ...w };
  }
  return best !== null && best.off <= most ? { n: best.n, sign: best.sign } : null;
}

/** How far ahead along a road the way on from a road's end is judged, in pixels. */
const ON_AHEAD = 32;

/**
 * The road a held road runs into at its end (`kept`, going `sign` along it), and which way along it:
 * a way that goes on, away from that end (never back along it, nor off an end of its own), nearest the
 * way the held road went; between two as near (a road met square on, going on both ways), the one
 * nearer the way asked. None within a quarter turn: null.
 */
function wayOn(on: readonly Near[], kept: Near, sign: 1 | -1, asked: number): { n: Near; sign: 1 | -1 } | null {
  const end = sign > 0 ? kept.line.points.at(-1) : kept.line.points[0];
  if (end === undefined) return null;
  const going = Math.atan2(kept.uy * sign, kept.ux * sign);
  const from = (p: { x: number; y: number }): number => Math.hypot(p.x - end.x, p.y - end.y);
  let best: { n: Near; sign: 1 | -1; turn: number; score: number } | null = null;
  for (const n of on) {
    if (n.line.id === kept.line.id) continue;
    for (const s of [1, -1] as const) {
      if (atEnd(n, s) || from(along(n, ON_AHEAD, s)) <= from(n)) continue;
      const way = Math.atan2(n.uy * s, n.ux * s);
      const turn = off(way, going);
      const score = turn + off(way, asked) * 1e-3;
      if (turn <= Math.PI / 2 + 1e-6 && (best === null || score < best.score)) best = { n, sign: s, turn, score };
    }
  }
  return best === null ? null : { n: best.n, sign: best.sign };
}

/** How many times its own breadth beside a line a trap kept on it may be and stay kept: once more than it may join one at. */
const KEPT_BESIDE = 2;

/** How far apart two ways are, in radians, the shorter way round. */
const off = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/** How far apart along the line its way is read for the bends ahead, in pixels. */
const BEND_EVERY = 16;

/** How far in from a line's middle a trap kept on it may go: the line's breadth, and half its own beside it. */
const roomOf = (n: Near): number => n.line.half + DRIVE.beside / 2;

/**
 * How far along the line the trap heads for, at most `ahead`: no further than keeps the straight way
 * there inside the line's breadth, so a corner is cut by no more than the road holds.
 */
function inside(n: Near, sign: 1 | -1, x: number, y: number, ahead: number): number {
  const room = roomOf(n);
  let reach = ahead;
  for (; reach > DRIVE.ahead.least; reach *= 0.8) {
    const aim = along(n, reach, sign);
    const [dx, dy] = [aim.x - x, aim.y - y];
    const long = Math.hypot(dx, dy);
    let fits = true;
    for (let d = BEND_EVERY; d < reach && fits; d += BEND_EVERY) {
      const p = along(n, d, sign);
      fits = long < 1e-6 || Math.abs((p.x - x) * dy - (p.y - y) * dx) / long <= room;
    }
    if (fits) return reach;
  }
  return DRIVE.ahead.least;
}

/**
 * The most the trap may go now to take every bend of its line it could meet before it could slow for
 * it, inside the line's breadth (and its own beside it): a bend that turns the line by `Δ` is taken on
 * an arc reaching no further in than that, `R(1 / cos(Δ/2) - 1)`, at `DRIVE.turn`, so at most
 * `DRIVE.turn × R`; and it slows for it at `DRIVE.bend`, so now at most `√(v² + 2 × bend × d)`, `d`
 * being how far ahead that arc begins (the bend's distance less `R × tan(Δ/2)`).
 * Bends of under about 70 degrees cost a road's pace nothing.
 */
function bendsAhead(n: Near, sign: 1 | -1, head: number, speed: number): number {
  const room = roomOf(n);
  const reach = (speed * speed) / (2 * DRIVE.bend) + speed * DRIVE.ahead.seconds;
  // A bend is how far the road turns from its way where the trap is, or from where the trap heads,
  // whichever is more: cutting a corner, the trap's nearest stretch may already be the one after it.
  const here = Math.atan2(n.uy * sign, n.ux * sign);
  let most = Infinity;
  for (let d = BEND_EVERY; d <= reach; d += BEND_EVERY) {
    const [a, b] = [along(n, d, sign), along(n, d + BEND_EVERY / 2, sign)];
    const way = Math.atan2(b.y - a.y, b.x - a.x);
    const turn = Math.max(off(way, here), off(way, head));
    if (turn < 0.2) continue;
    const bend = Math.min(turn, 2.6);
    const r = room / (1 / Math.cos(bend / 2) - 1);
    const v = arcPace(r);
    // The arc that takes the bend begins before it, by its radius times the tangent of half the bend: there it is at the arc's pace.
    most = Math.min(most, Math.sqrt(v * v + 2 * DRIVE.bend * Math.max(0, d - r * Math.tan(bend / 2))));
  }
  return most;
}

export class Reins {
  /** The line it is kept on, and which way along it; and until when (seconds on its clock) it counts as on a road after it last was. */
  #held: { line: Line; sign: 1 | -1 } | null = null;
  /** Held at the driving rung, the road the held one runs into at its end, and which way along it, once that end is in reach: taken as the corner is cut. */
  #next: { id: string; sign: 1 | -1 } | null = null;
  #onRoad = Number.NEGATIVE_INFINITY;
  /** The ground whose pace it goes at, and until when (seconds on the trap's clock) it keeps it once it has left every way. */
  #ground: { ground: Ground; until: number } = { ground: "off", until: 0 };
  readonly #lines: Lines;

  constructor(lines: Lines) {
    this.#lines = lines;
  }

  /** The lines it is on or beside, nearest first; `kept` a line it is kept on stays one a little further out. */
  #on(x: number, y: number): Near[] {
    const held = this.#held?.line;
    return this.#lines
      .near(x, y, 96)
      .filter((n) => n.far <= n.line.half + DRIVE.beside * (n.line.id === held?.id ? KEPT_BESIDE : 1));
  }

  /**
   * The pace its ground lets it go, at the moment `now`: the way it is on (the one it is kept on, else
   * the nearest), a lane's on road ground that is no way's (a square, `paved`); leaving every way for
   * open ground, the way's pace is kept for a breath, so weaving on a road's edge never surges.
   */
  pace(x: number, y: number, paved: boolean, now: number): number {
    const on = this.#on(x, y);
    const held = this.#held;
    const way = on.find((n) => n.line.id === held?.line.id) ?? on[0];
    const ground: Ground = way !== undefined ? way.line.kind : paved ? "lane" : "off";
    if (ground !== "off") this.#ground = { ground, until: now + DRIVE.breath };
    else if (now >= this.#ground.until) this.#ground = { ground, until: now };
    return DRIVE[this.#ground.ground];
  }

  /** The ground whose pace it goes at: a road, a lane, or open ground (`pace`). */
  get ground(): Ground {
    return this.#ground.ground;
  }

  /** Whether it is being kept on a road or a lane. */
  get held(): boolean {
    return this.#held !== null;
  }

  /** It lets go of the road it was kept on (it was put somewhere, or turned back). */
  drop(): void {
    this.#held = null;
    this.#next = null;
    this.#onRoad = Number.NEGATIVE_INFINITY;
  }

  /**
   * The way to head, asked `angle` at `x`, `y` heading `head` at `speed`: on a road and asked roughly
   * along it, a point ahead along the road's line, and the most it may go to make the bend to it (an arc
   * to the point, at `DRIVE.turn`); else the way asked, at any speed.
   */
  head(
    angle: number,
    x: number,
    y: number,
    head: number,
    speed: number,
    now: number,
    asking: Asking = "near",
  ): { angle: number; most: number } {
    const on = this.#on(x, y);
    // A road it was kept on a breath ago is taken again as if it had never left it (at a near step).
    const best = asking === "near" ? this.#choose(on, angle, now < this.#onRoad) : this.#hold(on, angle, asking);
    if (best === null) {
      // Leaving a road forgets everything planned along it: the road it was to go on into too.
      if (asking !== "near" || now >= this.#onRoad) [this.#held, this.#next] = [null, null];
      return { angle, most: Infinity };
    }
    this.#held = { line: best.n.line, sign: best.sign };
    this.#onRoad = now + DRIVE.breath;
    // So many seconds of its pace ahead, but no further than its tightest circle: a road's line held as at any pace.
    const ahead = inside(
      best.n,
      best.sign,
      x,
      y,
      Math.max(DRIVE.ahead.least, Math.min(speed * DRIVE.ahead.seconds, DRIVE.circle)),
    );
    let aim = along(best.n, ahead, best.sign);
    let most = bendsAhead(best.n, best.sign, head, speed);
    // Held at the driving rung, a road that ends where another goes on is driven round into it: aimed on
    // along the next past the end, and slowed for the turn there as for any bend.
    const corner = asking === "held" ? this.#corner(best, angle, speed) : null;
    this.#next = corner === null ? null : { id: corner.n.line.id, sign: corner.sign };
    if (corner !== null) {
      if (corner.toEnd < ahead) aim = along(corner.n, ahead - corner.toEnd, corner.sign);
      most = Math.min(most, corner.most);
    }
    return { angle: Math.atan2(aim.y - y, aim.x - x), most };
  }

  /**
   * Where the road held runs into another within the reach of its pace (`bendsAhead`'s): the way on
   * (`wayOn`) at that end, how far along the held road the end is, and the most the trap may go now to
   * make the turn there inside the road's breadth. Null for none.
   */
  #corner(
    best: { n: Near; sign: 1 | -1 },
    asked: number,
    speed: number,
  ): { n: Near; sign: 1 | -1; toEnd: number; most: number } | null {
    const { n, sign } = best;
    const pts = n.line.points;
    const end = sign > 0 ? pts.at(-1) : pts[0];
    if (end === undefined) return null;
    // How far along the road its end is, from the trap's foot on it.
    let toEnd = 0;
    let at = { x: n.x, y: n.y };
    for (let k = sign > 0 ? n.k + 1 : n.k; k >= 0 && k < pts.length; k += sign) {
      const q = pts[k];
      if (q === undefined) break;
      toEnd += Math.hypot(q.x - at.x, q.y - at.y);
      at = q;
    }
    const reach = (speed * speed) / (2 * DRIVE.bend) + Math.max(DRIVE.ahead.least, speed * DRIVE.ahead.seconds);
    if (toEnd > reach) return null;
    const there = this.#lines.near(end.x, end.y, 96).filter((m) => m.far <= m.line.half + DRIVE.beside);
    const keptThere = there.find((m) => m.line.id === n.line.id);
    const on = keptThere === undefined ? null : wayOn(there, keptThere, sign, asked);
    if (on === null || keptThere === undefined) return null;
    const turn = Math.min(
      off(Math.atan2(on.n.uy * on.sign, on.n.ux * on.sign), Math.atan2(n.uy * sign, n.ux * sign)),
      2.6,
    );
    if (turn < 0.2) return { ...on, toEnd, most: Infinity };
    const r = roomOf(n) / (1 / Math.cos(turn / 2) - 1);
    const v = arcPace(r);
    return { ...on, toEnd, most: Math.sqrt(v * v + 2 * DRIVE.bend * Math.max(0, toEnd - r * Math.tan(turn / 2))) };
  }

  /**
   * At the driving rung, of the lines it is on, the one to be kept on, or none: with a key held without
   * change, the road it is kept on whatever it does, and at its end the road it runs into (the one going
   * on nearest the way it went); with a fresh press, or none kept, the one within `DRIVE.join` of the way asked.
   */
  #hold(on: readonly Near[], angle: number, asking: "held" | "fresh"): { n: Near; sign: 1 | -1 } | null {
    const h = this.#held;
    const kept = h === null ? undefined : on.find((n) => n.line.id === h.line.id);
    if (asking === "held" && h !== null && kept !== undefined) {
      if (!atEnd(kept, h.sign)) return { n: kept, sign: h.sign };
      const onward = wayOn(on, kept, h.sign, angle);
      if (onward !== null) return onward;
    }
    // Round the corner into the road it runs into, the held one left behind as the corner was cut.
    const next = this.#next;
    const into = asking === "held" && next !== null ? on.find((n) => n.line.id === next.id) : undefined;
    if (into !== undefined && next !== null) return { n: into, sign: next.sign };
    return nearestWay(on, angle, DRIVE.join);
  }

  /** Of the lines it is on, the one to be kept on for the way asked, or none. */
  #choose(on: readonly Near[], angle: number, lately: boolean): { n: Near; sign: 1 | -1 } | null {
    let best: { n: Near; sign: 1 | -1; off: number } | null = null;
    for (const n of on) {
      const w = wayAlong(n, angle);
      if (best === null || w.off < best.off) best = { n, ...w };
    }
    if (best === null) return null;
    const held = this.#held;
    const kept = held === null ? undefined : on.find((n) => n.line.id === held.line.id);
    if (kept !== undefined && !atEnd(kept, wayAlong(kept, angle).sign)) {
      const w = wayAlong(kept, angle);
      // Kept on its road while asked roughly along it, unless a branch is clearly nearer the way asked.
      if (w.off <= DRIVE.keep && !(best.n.line.id !== kept.line.id && best.off + DRIVE.branch < w.off))
        return { n: kept, sign: w.sign };
    }
    return best.off <= (lately ? DRIVE.keep : DRIVE.join) ? best : null;
  }
}
