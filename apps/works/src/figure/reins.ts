/**
 * The road under the trap (`trap.ts`): how fast its ground lets it go, and the help a road gives the
 * driver. The trap is steered freely, never on rails; but while it is on a road or a lane (or within
 * its own breadth of one) and is asked to go roughly along it (within `DRIVE.join`), it is turned
 * gently to the road's own line and kept on it, heading for a point a little ahead along the line, so
 * a key held down a winding road follows the road. At a fork the way asked picks the branch nearer it.
 * Asked clearly across the road, it leaves it.
 *
 * Its pace is the road's while it is on or beside a road, and for a breath after it leaves; a lane's
 * in a lane, or on any other road ground (a town's square); else the open ground's.
 */
import { DRIVE } from "./feel.ts";
import { along, type Line, type Lines, type Near } from "./lines.ts";

/** The ground the trap is on, by its pace. */
export type Ground = "road" | "lane" | "off";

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

export class Reins {
  /** The line it is kept on, and which way along it; and until when (seconds on its clock) it counts as on a road after it last was. */
  #held: { line: Line; sign: 1 | -1 } | null = null;
  #onRoad = Number.NEGATIVE_INFINITY;
  /** The best ground it has been on lately, and until when (seconds on the trap's clock) it keeps that pace. */
  #best: { ground: Ground; until: number } = { ground: "off", until: 0 };
  readonly #lines: Lines;

  constructor(lines: Lines) {
    this.#lines = lines;
  }

  /** The lines it is on or beside, nearest first. */
  #on(x: number, y: number): Near[] {
    return this.#lines.near(x, y, 64).filter((n) => n.far <= n.line.half + DRIVE.beside);
  }

  /** The pace its ground lets it go, at the moment `now`: a road's for a breath after it leaves one; `paved` says where there is road ground under it but no line (a square). */
  pace(x: number, y: number, paved: boolean, now: number): number {
    const on = this.#on(x, y);
    const ground: Ground = on.some((n) => n.line.kind === "road") ? "road" : on.length > 0 || paved ? "lane" : "off";
    const rank = { road: 2, lane: 1, off: 0 } as const;
    if (rank[ground] >= rank[this.#best.ground] || now >= this.#best.until)
      this.#best = { ground, until: now + DRIVE.breath };
    return DRIVE[this.#best.ground];
  }

  /** Whether it is being kept on a road or a lane. */
  get held(): boolean {
    return this.#held !== null;
  }

  /** It lets go of the road it was kept on (it was put somewhere, or turned back). */
  drop(): void {
    this.#held = null;
    this.#onRoad = Number.NEGATIVE_INFINITY;
  }

  /**
   * The way to head, asked `angle` at `x`, `y` heading `head` at `speed`: on a road and asked roughly
   * along it, a point ahead along the road's line, and the most it may go to make the bend to it (an arc
   * to the point, at `DRIVE.turn`); else the way asked, at any speed.
   */
  head(angle: number, x: number, y: number, head: number, speed: number, now: number): { angle: number; most: number } {
    const on = this.#on(x, y);
    // A road it was kept on a breath ago is taken again as if it had never left it.
    const best = this.#choose(on, angle, now < this.#onRoad);
    if (best === null) {
      if (now >= this.#onRoad) this.#held = null;
      return { angle, most: Infinity };
    }
    this.#held = { line: best.n.line, sign: best.sign };
    this.#onRoad = now + DRIVE.breath;
    const ahead = Math.max(DRIVE.ahead.least, speed * DRIVE.ahead.seconds);
    const aim = along(best.n, ahead, best.sign);
    const to = Math.atan2(aim.y - y, aim.x - x);
    const off = Math.min(Math.abs(Math.atan2(Math.sin(to - head), Math.cos(to - head))), Math.PI / 2);
    return {
      angle: to,
      most: off < 0.05 ? Infinity : (DRIVE.turn * Math.hypot(aim.x - x, aim.y - y)) / (2 * Math.sin(off)),
    };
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
    const kept = held === null ? undefined : on.find((n) => n.line === held.line);
    if (kept !== undefined && !atEnd(kept, wayAlong(kept, angle).sign)) {
      const w = wayAlong(kept, angle);
      // Kept on its road while asked roughly along it, unless a branch is clearly nearer the way asked.
      if (w.off <= DRIVE.keep && !(best.n.line !== kept.line && best.off + DRIVE.branch < w.off))
        return { n: kept, sign: w.sign };
    }
    return best.off <= (lately ? DRIVE.keep : DRIVE.join) ? best : null;
  }
}
