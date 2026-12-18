import { blocked } from "@sequoia-leaf/factory";
import { dressed, fighting, hitPower, quarry, type Shot } from "@sequoia-leaf/factory/field.ts";
import type { Point } from "@sequoia-leaf/world";

import { aim, apart, type Creature, type Motion, position, type Projectile, towards } from "./combat.ts";
import type { Fighter } from "./fighter.ts";
import { type Clearing, edge, openLand } from "./range.ts";

interface Hunt {
  readonly place: Clearing;
  readonly body: Creature;
  wound(p: Fighter, damage: number, stun: boolean, now: number): void;
}
type Target = Hunt | Fighter;
const at = (t: Target) => ("body" in t ? t.body : t.at);
const size = (t: Target) => ("body" in t ? quarry[t.body.beast].hitRadius : 6);

/** Distance to the first point on the rim, including shots fired at arm's length. */
function contact(a: Point, dx: number, dy: number, b: Point, radius: number) {
  const x = b.x - a.x,
    y = b.y - a.y;
  const along = x * dx + y * dy,
    across = x * dy - y * dx;
  const sq = radius * radius - across * across;
  if (sq < 0) return Infinity;
  const half = Math.sqrt(sq);
  return along + half < 0 ? Infinity : Math.max(0, along - half);
}
// Subtract the target's movement over this interval. In the frame of a
// charging animal or running player this becomes an ordinary ray test.
function crossing(
  a: Point,
  dx: number,
  dy: number,
  now: Point,
  before: Point | undefined,
  remaining: number,
  travel: number,
  radius: number,
) {
  if (!before || (before.x === now.x && before.y === now.y)) return contact(a, dx, dy, now, radius);
  const x = (now.x - before.x) / travel,
    y = (now.y - before.y) / travel;
  const from = { x: now.x - x * remaining, y: now.y - y * remaining };
  const u = dx - x,
    v = dy - y,
    length = Math.hypot(u, v);
  if (!length) return apart(from, a) <= radius ? 0 : Infinity;
  return contact(a, u / length, v / length, from, radius) / length;
}
const afterglow = 245;

class Round {
  readonly trace: Projectile;
  readonly #owner: Fighter;
  readonly #hunt: Hunt | undefined;
  readonly #shot: Shot;
  readonly #trigger: number;
  readonly #hit = new Set<Target>();
  readonly #last = new Map<Target, Point>();
  readonly #power: number;
  readonly #hunting: number;
  #left: number;
  #jumps = 0;
  #fired = false;
  constructor(
    id: number,
    owner: Fighter,
    hunt: Hunt | undefined,
    shot: Shot,
    swing: Extract<Motion, { kind: "swing" }>,
    i: number,
  ) {
    this.#owner = owner;
    this.#hunt = hunt;
    this.#shot = shot;
    this.#trigger = swing.at;
    this.#power = hitPower(owner.book, swing.chain, true);
    this.#hunting = hitPower(owner.book, swing.chain, false);
    this.#left = shot.distance ?? owner.weapon.reach;
    const fan = shot.pattern;
    const spread = fan.count > 1 ? (i / (fan.count - 1) - 0.5) * fan.spread : 0;
    const born = swing.at + owner.weapon.wind + i * fan.interval;
    this.trace = {
      id,
      weapon: dressed(owner.book.outfit).attack,
      angle: swing.angle + spread,
      ...position(owner.at),
      born,
      at: born,
    };
  }
  belongsTo(p: Fighter) {
    return p === this.#owner;
  }
  #active() {
    const p = this.#owner;
    return (
      p.onFoot &&
      (this.#hunt ? p.place === this.#hunt.place : p.spar?.kind === "spar" && p.permits(p.spar.other, this.#trigger))
    );
  }
  #clear(a: Point, b: Point) {
    if (this.#hunt ? edge(this.#hunt.place, b) > 0 : !openLand(this.#owner.walk.streets, b)) return false;
    return !blocked(this.#owner.walk.solid, a.x, a.y, b.x, b.y, Math.min(3, this.#shot.flight.radius));
  }
  #targets(players: readonly Fighter[]) {
    const targets: Target[] = [];
    if (this.#hunt?.body.life) targets.push(this.#hunt);
    for (const p of players) if (p.online && this.#owner.permits(p, this.#trigger)) targets.push(p);
    return targets;
  }
  #nearest(targets: Target[], range: number) {
    let best: Target | undefined;
    for (const t of targets) {
      if (this.#hit.has(t)) continue;
      const d = apart(at(t), this.trace);
      if (d < range && this.#clear(this.trace, at(t))) {
        best = t;
        range = d;
      }
    }
    return best;
  }
  #strike(t: Target, now: number, scale: number, hits: (point: Point) => boolean) {
    if (this.#hit.has(t) || !this.#active()) return false;
    if ("body" in t) {
      if (!t.body.life) return false;
      t.wound(this.#owner, Math.round(this.#hunting * scale), false, now);
    } else if (
      !this.#owner.permits(t, this.#trigger) ||
      !t.hurt(Math.round(this.#power * scale), now, this.#owner, hits)
    )
      return false;
    this.#hit.add(t);
    return true;
  }
  #stop(reason: NonNullable<Projectile["end"]>, now: number, targets: Target[]) {
    const r = this.trace;
    r.end = reason;
    const radius = this.#shot.impact.burst;
    if (!radius) return;
    const hits = (p: Point) => apart(r, p) <= radius && this.#clear(r, p);
    for (const t of targets) if (hits(at(t))) this.#strike(t, now, 0.65, hits);
  }
  /** Walk the full segment, nearest contact first. A rail can cross a body
   * between ticks. A step into safety, an ended duel or a disconnect takes
   * the shot out of play before either the direct or splash hit. */
  step(now: number, players: readonly Fighter[]) {
    const r = this.trace,
      s = this.#shot;
    if (r.end) return now - r.at < afterglow;
    if (!this.#active()) return false;
    if (now < r.born) return true;
    if (!this.#fired) {
      this.#fired = true;
      if (this.#owner.guard.motion?.kind === "roll" && this.#owner.guard.motion.at > this.#trigger) return false;
      Object.assign(r, position(this.#owner.at));
    }
    const targets = this.#targets(players);
    const travel = ((now - r.at) * s.flight.speed) / 1000;
    let distance = travel;
    r.at = now;
    while (distance > 0 && !r.end) {
      const advance = Math.min(distance, this.#left, 8);
      if (s.flight.turn) {
        const target = this.#nearest(targets, this.#left + 13);
        if (target) {
          const d = aim(r, at(target)) - r.angle;
          const turn = (advance / s.flight.speed) * s.flight.turn;
          r.angle += Math.max(-turn, Math.min(turn, Math.atan2(Math.sin(d), Math.cos(d))));
        }
      }
      const dx = Math.cos(r.angle),
        dy = Math.sin(r.angle);
      const next = towards(r, r.angle, advance);
      if (!this.#clear(r, next)) {
        this.#stop("wall", now, targets);
        break;
      }
      let hit: Target | undefined;
      let d = advance;
      for (const t of targets) {
        if (this.#hit.has(t)) continue;
        const rad = size(t) + s.flight.radius;
        if (!("body" in t) && t.evade(now, (p) => contact(r, dx, dy, p, rad) <= advance)) continue;
        const touch = crossing(r, dx, dy, at(t), this.#last.get(t), distance, travel, rad);
        if (touch <= d && this.#clear(r, at(t))) {
          hit = t;
          d = touch;
        }
      }
      r.x += dx * d;
      r.y += dy * d;
      distance -= d;
      this.#left -= d;
      if (hit) {
        if (!this.#strike(hit, now, 1, () => true)) return false;
        if (s.impact.jump && !this.#jumps) {
          const target = this.#nearest(targets, s.impact.jump);
          if (target) {
            r.angle = aim(r, at(target));
            this.#left = s.impact.jump;
            this.#jumps++;
            continue;
          }
        }
        if (this.#hit.size >= s.impact.hits) this.#stop("hit", now, targets);
      }
      if (!r.end && this.#left <= 0) this.#stop("spent", now, targets);
    }
    this.#last.clear();
    if (!r.end) for (const t of targets) if (!this.#hit.has(t)) this.#last.set(t, position(at(t)));
    return true;
  }
}

/** Owned by a single country. The page sees only the nearby flight positions. */
export class Ballistics {
  #serial = 0;
  readonly #rounds = new Set<Round>();
  release(p: Fighter, hunt: Hunt | undefined, shot: Shot, motion: Extract<Motion, { kind: "swing" }>) {
    for (let i = 0; i < shot.pattern.count; i++) this.#rounds.add(new Round(++this.#serial, p, hunt, shot, motion, i));
  }
  leave(p: Fighter) {
    for (const round of this.#rounds) if (round.belongsTo(p)) this.#rounds.delete(round);
  }
  advance(now: number, players: readonly Fighter[]) {
    for (const round of this.#rounds) if (!round.step(now, players)) this.#rounds.delete(round);
  }
  visible(at: Point, now: number) {
    const result: Projectile[] = [];
    for (const { trace } of this.#rounds) {
      if (trace.born <= now && apart(at, trace) < fighting.preview) result.push(trace);
    }
    return result;
  }
}
