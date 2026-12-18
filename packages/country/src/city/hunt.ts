import type { StreetInput } from "@sequoia-leaf/core";
import { dressed, fighting as f, quarry } from "@sequoia-leaf/factory/field.ts";
import type { Point } from "@sequoia-leaf/world";

import { Ballistics } from "./ballistics.ts";
import {
  aim,
  apart,
  type Creature,
  type FieldState,
  flight,
  position,
  reaches,
  swept,
  type Tell,
  towards,
} from "./combat.ts";
import { Fighter } from "./fighter.ts";
import { type Clearing, edge } from "./range.ts";
import type { Walk } from "./walk.ts";

/** Each clearing has one creature for everybody. Its shape, target and impact time
 * are fixed before it strikes. Anyone who helped bring it down gets the sample. */
class Hunt {
  readonly place: Clearing;
  readonly body: Creature;
  readonly #helpers = new Map<Fighter, number>();
  #ready = 0;
  #last = 0;
  #engaged = false;
  #struck = false;
  #beat = 0;
  #passed = 0;
  readonly #contacts = new Set<Fighter>();
  constructor(place: Clearing) {
    this.place = place;
    const { id, x, y, beast } = place;
    this.body = { id, x, y, beast, angle: aim(place, place.post), life: quarry[beast].life, moving: false };
  }
  get rule() {
    return quarry[this.place.beast];
  }
  forget(fighter: Fighter) {
    this.#helpers.delete(fighter);
    this.#contacts.delete(fighter);
  }
  wound(player: Fighter, amount: number, stun: boolean, now: number) {
    const m = this.body;
    if (!m.life) return;
    const loss = Math.min(amount, m.life);
    m.hit = { at: now, loss };
    this.#helpers.set(player, now);
    m.life -= loss;
    if (!m.life) {
      m.moving = false;
      m.back = now + f.return;
      delete m.tell;
      delete m.dazed;
      for (const [helper, last] of this.#helpers)
        if (last + f.help >= now && helper.place === this.place) helper.earn(m.beast, now);
      this.#helpers.clear();
    } else if (stun && m.tell && now < m.tell.impact) {
      delete m.tell;
      m.dazed = now + f.stagger;
      this.#ready = m.dazed;
    }
  }
  #reset() {
    const m = this.body;
    Object.assign(m, position(this.place), {
      life: this.rule.life,
      moving: false,
      angle: aim(this.place, this.place.post),
    });
    delete m.tell;
    delete m.hit;
    delete m.back;
    delete m.dazed;
    this.#helpers.clear();
    this.#ready = 0;
    this.#engaged = false;
  }
  #warn(target: Point, now: number, beat = 0): Tell {
    const m = this.body;
    this.#beat = beat;
    const { shape, radius, inner, wind, travel } = this.rule.attacks[beat] ?? this.rule.attacks[0];
    this.#struck = false;
    this.#contacts.clear();
    const impact = now + wind;
    this.#passed = impact;
    const base = { shape, from: position(m), start: now, impact, end: impact + travel, radius, inner };
    if (shape === "pool") return { ...base, ...position(target) };
    if (shape === "ring") return { ...base, ...position(m) };
    m.angle = aim(m, target);
    // Survey guarantees open ground to the rim, including for a shot fired
    // diagonally. Clip the warning and its collision segment together.
    let d = this.rule.reach + 20;
    while (d > 0 && edge(this.place, towards(m, m.angle, d)) > -7) d -= 3;
    return { ...base, ...towards(m, m.angle, Math.max(0, d)) };
  }
  #move(where: Point, d: number) {
    const m = this.body;
    m.angle = aim(m, where);
    const next = towards(m, m.angle, Math.min(d, apart(m, where)));
    if (edge(this.place, next) < -5) Object.assign(m, next);
    m.moving = true;
  }
  tick(players: readonly Fighter[], dt: number, now: number) {
    const m = this.body;
    if (m.back) {
      if (now < m.back) return;
      this.#reset();
    }
    if (m.hit && m.hit.at + 750 < now) delete m.hit;
    if (m.dazed && m.dazed <= now) delete m.dazed;
    let prey: Fighter | undefined;
    for (const p of players) if (p.place === this.place && (!prey || apart(p.at, m) < apart(prey.at, m))) prey = p;
    if (!prey) {
      if (!this.#engaged) return;
      delete m.tell;
      if (now - this.#last > f.regather) this.#reset();
      else if (apart(m, this.place) > 2) this.#move(this.place, this.rule.pace * dt);
      else m.moving = false;
      return;
    }
    if (!this.#engaged) {
      this.#ready = now + 600;
      this.#engaged = true;
    }
    this.#last = now;
    m.moving = false;
    const t = m.tell;
    if (t) {
      if (now < t.impact) return;
      if (t.shape === "lane") Object.assign(m, flight(t, now));
      if (!this.#struck && (t.shape === "shot" || now >= t.end)) {
        const { power } = this.rule.attacks[this.#beat] ?? this.rule.attacks[0];
        // A shot hits as it passes. Keep the whole marked lane as the tell,
        // but only the distance flown since the last tick can hurt somebody.
        const area = t.shape === "shot" ? { ...t, from: flight(t, this.#passed), ...flight(t, now) } : t;
        const hits = (at: Point) => reaches(area, at);
        for (const p of players) {
          if (p.place !== this.place || this.#contacts.has(p)) continue;
          if (p.hurt(power, now, undefined, hits) || p.guard.evaded === now) this.#contacts.add(p);
        }
        this.#passed = now;
        if (now >= t.end) {
          this.#struck = true;
          this.#ready = now + this.rule.recover;
          this.#contacts.clear();
        }
      }
      if (now >= t.end + 200) {
        if (this.#beat + 1 < this.rule.attacks.length) m.tell = this.#warn(prey.at, now, this.#beat + 1);
        else delete m.tell;
      }
      return;
    }
    if (now < this.#ready) return;
    const target = prey.at;
    m.angle = aim(m, target);
    if (apart(m, target) > this.rule.reach) this.#move(target, this.rule.pace * dt);
    else m.tell = this.#warn(target, now);
  }
}

/** A tap without a direction should clear the painted ground. Step across a
 * charge and keep to this side of its line unless the rim is in the way. */
function sidestep(player: Fighter, place: Clearing, t: Tell) {
  const at = player.at;
  let angle = aim(t, at);
  if (swept(t)) {
    angle = aim(t.from, t) + Math.PI / 2;
    if ((at.x - t.from.x) * Math.cos(angle) + (at.y - t.from.y) * Math.sin(angle) < 0) angle += Math.PI;
    const distance = dressed(player.book.outfit).stats.distance;
    if (edge(place, towards(at, angle, distance)) > 0 && edge(place, towards(at, angle + Math.PI, distance)) <= 0)
      angle += Math.PI;
  } else if (t.inner && apart(t, at) < (t.radius + t.inner) / 2) angle += Math.PI;
  return { kind: "dodge", x: Math.cos(angle), y: Math.sin(angle) } as const;
}

/** Street runs one of these per shared country, after moving the walkers. */
export class Field {
  readonly #hunts: Hunt[];
  readonly #flight = new Ballistics();
  readonly #members = new Map<number, Fighter>();
  readonly #approach = new Map<Fighter, Creature>();
  #serial = 0;
  #time = 0;
  constructor(places: readonly Clearing[]) {
    this.#hunts = [];
    this.extend(places);
  }
  extend(places: readonly Clearing[]) {
    for (const p of places.slice(this.#hunts.length)) this.#hunts.push(new Hunt(p));
  }
  join(walk: Walk) {
    const p = new Fighter(walk, ++this.#serial);
    this.#members.set(p.guard.tag, p);
    return p;
  }
  leave(p: Fighter) {
    p.finish(this.#time);
    this.#members.delete(p.guard.tag);
    this.#flight.leave(p);
    this.#approach.delete(p);
    for (const h of this.#hunts) h.forget(p);
  }
  input(player: Fighter, input: StreetInput, now: number): boolean {
    if (input.kind === "strike" || input.kind === "dodge") {
      const m = player.place && this.#hunts[player.place.id]?.body;
      let target: Point | undefined = m?.life ? m : undefined;
      for (const other of this.#members.values()) {
        if (!player.permits(other, now)) continue;
        if (!target || apart(other.at, player.at) < apart(target, player.at)) target = other.at;
      }
      this.#approach.delete(player);
      if (
        input.kind === "dodge" &&
        !input.x &&
        !input.y &&
        player.place &&
        m?.tell &&
        now <= m.tell.end &&
        reaches(m.tell, player.at)
      ) {
        player.act(sidestep(player, player.place, m.tell), now, target);
        return true;
      }
      // An untargeted press on a hunt closes the last few steps for one blow.
      // Steer to take over, or aim a manual strike. Never chase a player.
      if (
        input.kind === "strike" &&
        !input.x &&
        !input.y &&
        m &&
        target === m &&
        !player.at.steered &&
        !player.walk.conversation &&
        now >= player.strike &&
        player.stamina >= player.weapon.cost &&
        apart(m, player.at) > player.weapon.reach
      ) {
        this.#approach.set(player, m);
        player.walk.go(position(m));
      } else player.act(input, now, target);
      return true;
    }
    if (input.kind === "challenge") {
      const rival = this.#members.get(input.index);
      if (input.index === 0) player.finish(now);
      else if (rival) player.challenge(rival, now);
      return true;
    }
    if (input.kind === "wear") {
      player.dress(input.index, now);
      return true;
    }
    if (input.kind !== "steer" || input.x || input.y) this.#approach.delete(player);
    return false;
  }
  advance(now: number) {
    const dt = Math.max(0, Math.min(0.1, (now - this.#time) / 1000));
    this.#time = now;
    const players = [...this.#members.values()];
    for (const p of players) p.tick(dt, now);
    for (const [p, m] of this.#approach) {
      if (!m.life || p.place?.id !== m.id || !p.online || p.at.steered) {
        this.#approach.delete(p);
        continue;
      }
      const d = apart(p.at, m);
      if (d <= p.weapon.reach - 5 || !p.at.going) {
        this.#approach.delete(p);
        if (d <= p.weapon.reach) p.act({ kind: "strike", x: 0, y: 0 }, now, m);
      } else if (p.at.goingTo && apart(p.at.goingTo, m) > 20) p.walk.go(position(m));
    }
    for (const p of players) {
      if (p.guard.motion?.kind !== "swing") continue;
      const h = p.place && this.#hunts[p.place.id];
      const release = p.swing(now, players, h?.body.life ? h.body : undefined, (power, stun) =>
        h?.wound(p, power, stun, now),
      );
      if (release) this.#flight.release(p, h, release.shot, release.motion);
    }
    this.#flight.advance(now, players);
    for (const h of this.#hunts) h.tick(players, dt, now);
  }
  view(p: Fighter, nearby: readonly number[]): FieldState {
    const creatures: Creature[] = [];
    if (!p.walk.room) {
      for (const h of this.#hunts) if (apart(h.place, p.at) < h.place.radius + f.preview) creatures.push(h.body);
    }
    let challenge = p.offer();
    if (!challenge && nearby.length && p.available(this.#time)) {
      for (const tag of nearby) {
        const r = this.#members.get(tag);
        if (r && apart(p.at, r.at) <= f.inviteReach && r.available(this.#time)) {
          challenge = { kind: "ask", tag, at: 0 };
          break;
        }
      }
    }
    const shots = p.walk.room ? [] : this.#flight.visible(p.at, this.#time);
    return {
      ...(shots.length ? { shots } : {}),
      self: { ...p.guard, life: Math.ceil(p.guard.life) },
      stamina: Math.floor(p.stamina),
      step: p.step,
      strike: p.strike,
      creatures,
      ...(p.place ? { place: p.place.id } : {}),
      ...(p.notice ? { notice: p.notice } : {}),
      ...(challenge ? { challenge } : {}),
    };
  }
}
