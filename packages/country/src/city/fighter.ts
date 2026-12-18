import type { StreetInput } from "@sequoia-leaf/core";
import { blocked } from "@sequoia-leaf/factory";
import {
  arms,
  type Beast,
  collectPiece,
  dressed,
  type FieldBook,
  fighting as f,
  hitPower,
  patterns,
  type Piece,
  pieces,
  rankOf,
  ranks,
  specimens,
  wearPiece,
} from "@sequoia-leaf/factory/field.ts";
import type { Point } from "@sequoia-leaf/world";

import { facing } from "./buggy.ts";
import { aim, apart, type Challenge, type Guard, type Motion, type Notice, position, towards } from "./combat.ts";
import { type Clearing, near, openLand } from "./range.ts";
import type { Walk } from "./walk.ts";

interface Spar {
  other: Fighter;
  kind: "sent" | "answer" | "spar";
  at: number;
  life: number;
}
const angleOf = (w: Walk) => [Math.PI / 2, Math.PI, 0, -Math.PI / 2][w.body.way] ?? 0;

/** One signed-in traveller. This object lives only on Leaf, never on a page. */
export class Fighter {
  readonly walk: Walk;
  readonly guard: Guard;
  get book(): FieldBook {
    return this.walk.book;
  }
  revision = 0;
  online = true;
  place: Clearing | undefined;
  notice: Notice | undefined;
  spar: Spar | null = null;
  stamina = 100;
  strike = 0;
  step = 0;
  #open = false;
  #tile = "";
  #swing: Extract<Motion, { kind: "swing" }> | null = null;
  #takeoff: Point | undefined;
  #chain = 0;
  #last = 0;
  #ready = 0;
  #cool = 0;
  #quiet = 0;
  constructor(walk: Walk, tag: number) {
    this.walk = walk;
    walk.fighter = this;
    this.guard = { tag, life: this.coat.life };
  }
  get at() {
    return this.walk.body;
  }
  get coat() {
    return dressed(this.book.outfit).stats;
  }
  get weapon() {
    return arms[dressed(this.book.outfit).attack];
  }
  get onFoot() {
    return this.online && !this.walk.room && !this.walk.seat && !this.walk.car?.driving;
  }
  get free() {
    if (!this.onFoot || this.walk.conversation || this.place) return false;
    const { x, y } = this.at.tile;
    const key = x + "," + y;
    if (this.#tile !== key) {
      this.#tile = key;
      this.#open = openLand(this.walk.streets, this.at);
    }
    return this.#open;
  }
  get duelling() {
    return this.spar?.kind === "spar";
  }
  available(now: number) {
    return !this.spar && now >= this.#quiet && this.free;
  }
  tell(kind: Notice["kind"], text: string, at: number) {
    this.notice = { kind, text, at };
  }
  load(book: FieldBook) {
    this.walk.book = book;
    this.guard.life = this.coat.life;
  }
  earn(beast: Beast, now: number) {
    const rank = rankOf(this.book);
    this.book.samples[beast]++;
    this.revision++;
    const next = rankOf(this.book);
    const found = specimens[beast];
    this.tell(
      next > rank ? "rank" : "find",
      found.sample + "  +" + found.xp + " XP" + (next > rank ? "  ·  " + ranks[next]?.title : ""),
      now,
    );
  }
  canDress(now: number) {
    return !(this.walk.car?.driving || this.place || this.duelling || this.strike > now || this.step > now);
  }
  receive(goods: readonly Piece[], now: number) {
    for (const piece of goods) {
      const life = this.coat.life;
      if (!collectPiece(this.book, piece, this.canDress(now))) continue;
      this.guard.life = (this.coat.life * this.guard.life) / life;
      this.revision++;
    }
  }
  dress(index: number, now: number) {
    if (!this.canDress(now)) return;
    const piece = pieces[index];
    if (!piece || Object.values(this.book.outfit).includes(piece)) return;
    const life = this.coat.life;
    if (!wearPiece(this.book, piece)) return;
    this.guard.life = (this.coat.life * this.guard.life) / life;
    this.#chain = 0;
    this.revision++;
    this.tell("note", patterns[piece].name + " equipped", now);
  }
  rest(now: number) {
    this.guard.life = this.coat.life;
    this.stamina = 100;
    this.tell("rest", "Rested  ·  Health and stamina full", now);
  }
  challenge(other: Fighter, now: number) {
    if (other === this || !this.free || !other.free || apart(this.at, other.at) > f.inviteReach) return;
    const s = this.spar;
    if (s) {
      if (
        s.kind !== "answer" ||
        s.other !== other ||
        now >= s.at + f.invite ||
        !other.spar ||
        other.spar.other !== this
      )
        return;
      for (const player of [this, other]) {
        const invite = player.spar;
        if (!invite) continue;
        invite.kind = "spar";
        invite.at = now + f.ready;
        invite.life = player.guard.life;
        player.guard.life = player.coat.life;
        player.stamina = 100;
        player.guard.pvp = invite.at;
        player.walk.stop();
        player.#swing = null;
        player.#chain = 0;
      }
    } else if (this.available(now) && other.available(now)) {
      this.spar = { kind: "sent", other, at: now, life: 0 };
      other.spar = { kind: "answer", other: this, at: now, life: 0 };
    }
  }
  offer(): Challenge | undefined {
    const s = this.spar;
    if (s) return { kind: s.kind, tag: s.other.guard.tag, at: s.at };
    return undefined;
  }
  finish(now: number, won = false) {
    const spar = this.spar;
    if (!spar) return;
    for (const p of [this, spar.other]) {
      const s = p.spar;
      if (s?.kind === "spar") {
        p.guard.life = s.life;
        p.stamina = 100;
        delete p.guard.pvp;
        delete p.guard.motion;
        p.#swing = null;
        if (won) p.tell(p === this ? "win" : "lose", p === this ? "Spar won" : "Spar lost", now);
        else p.tell("note", "Spar ended", now);
      }
      p.#quiet = now + 2300;
      p.spar = null;
    }
  }
  #enter(place: Clearing | undefined, now: number) {
    if (place === this.place) return;
    if (this.spar) this.finish(now);
    this.place = place;
    this.#swing = null;
    this.#chain = 0;
    if (place?.danger) this.guard.pvp = now + f.grace;
    else delete this.guard.pvp;
  }
  tick(dt: number, now: number) {
    const s = this.spar;
    if (s) {
      const active = this.duelling;
      if (
        !this.free ||
        !s.other.free ||
        now >= s.at + (active ? f.spar : f.invite) ||
        apart(this.at, s.other.at) > (active ? f.sparReach : f.inviteReach)
      )
        this.finish(now);
    }
    this.#enter(this.onFoot ? near(this.walk.streets.places, this.at) : undefined, now);
    if (now > this.#cool) this.stamina = Math.min(100, this.stamina + dt * this.coat.recovery);
    if (!this.place && !this.duelling && now > this.#ready)
      this.guard.life = Math.min(this.coat.life, this.guard.life + dt * f.heal);
    if (this.notice && now > this.notice.at + f.reward) this.notice = undefined;
    const g = this.guard;
    if (g.motion && now - g.motion.at > (g.motion.kind === "roll" ? f.roll + 120 : this.weapon.wind + 320))
      delete g.motion;
    if (g.hit && now - g.hit.at > 680) delete g.hit;
    if (g.evaded !== undefined && now - g.evaded > 680) delete g.evaded;
  }
  permits(other: Fighter, at: number): boolean {
    if (other === this || (this.guard.pvp ?? Infinity) > at || (other.guard.pvp ?? Infinity) > at) return false;
    if (this.duelling) return this.spar?.other === other;
    return !!this.place?.danger && other.place === this.place;
  }
  act(input: Extract<StreetInput, { x: number }>, now: number, target: Point | undefined) {
    const w = this.walk;
    if (!this.onFoot || w.conversation || (!this.place && !this.duelling)) return;
    if (this.duelling && (this.guard.pvp ?? Infinity) > now) return;
    const direction = input.x || input.y ? Math.atan2(input.y, input.x) : target ? aim(this.at, target) : angleOf(w);
    const angle = input.kind === "dodge" && !input.x && !input.y && target ? direction + Math.PI : direction;
    if (input.kind === "strike") {
      const a = this.weapon;
      if (now < this.strike || this.stamina < a.cost) return;
      this.stamina -= a.cost;
      this.strike = now + a.wind + a.recover;
      this.#swing = { kind: "swing", at: now, angle, chain: this.#last + f.chain < now ? 1 : (this.#chain % 3) + 1 };
      this.guard.motion = this.#swing;
    } else if (input.kind === "dodge") {
      const roll = dressed(this.book.outfit).stats;
      if (now < this.step || this.stamina < roll.cost) return;
      let distance = 0;
      for (let d = 3; d <= roll.distance; d += 3) {
        const p = towards(this.at, angle, d);
        if (blocked(w.solid, this.at.x, this.at.y, p.x, p.y)) break;
        distance = d;
      }
      if (!distance) return;
      this.stamina -= roll.cost;
      this.step = now + roll.cooldown;
      this.strike = Math.max(this.strike, now + f.dodgeRecovery);
      this.#swing = null;
      const dx = Math.cos(angle) * distance,
        dy = Math.sin(angle) * distance;
      this.guard.motion = { kind: "roll", at: now, angle, dx, dy };
      this.#takeoff = position(this.at);
      this.at.put(this.at.x + dx, this.at.y + dy);
      this.#enter(near(w.streets.places, this.at), now);
      if (this.duelling && !this.free) this.finish(now);
    } else return;
    if (this.at.going) this.at.halt();
    this.at.way = facing(angle);
    this.#cool = now + f.recover;
  }
  /** Resolve against feet on the impact tick. A missed hook breaks the three-hit chain. */
  swing(
    now: number,
    targets: readonly Fighter[],
    quarry: Point | undefined,
    wound: (power: number, stun: boolean) => void,
  ) {
    const a = this.#swing,
      weapon = this.weapon;
    if (!a || now < a.at + weapon.wind) return;
    this.#swing = null;
    // The trigger is committed only after the wind-up. A roll or a change
    // of ground before release cancels both a cut and a shot.
    if (weapon.shot && (!weapon.shot.every || a.chain === weapon.shot.every)) {
      this.#chain = a.chain;
      this.#last = now;
      return { shot: weapon.shot, motion: a };
    }
    const arcs = (p: Point) =>
      apart(this.at, p) <= weapon.reach &&
      (apart(this.at, p) < 6 || Math.cos(aim(this.at, p) - a.angle) >= Math.cos(weapon.arc)) &&
      !blocked(this.walk.solid, this.at.x, this.at.y, p.x, p.y);
    let landed = false;
    if (this.place && quarry && arcs(quarry)) {
      wound(hitPower(this.book, a.chain, false), !!weapon.stagger);
      landed = true;
    }
    for (const other of targets) {
      if (!this.permits(other, a.at)) continue;
      if (other.hurt(hitPower(this.book, a.chain, true), now, this, arcs)) landed = true;
    }
    this.#chain = landed ? a.chain : 0;
    this.#last = now;
    return undefined;
  }
  evade(now: number, hits?: (p: Point) => boolean) {
    const g = this.guard;
    if (g.motion?.kind === "roll" && now - g.motion.at < f.roll) {
      // Refund the step if a blow actually crosses the spot we left.
      // Several blows on the same beat still pay for only one dodge.
      if (this.#takeoff && hits?.(this.#takeoff)) {
        this.#takeoff = undefined;
        this.stamina = Math.min(100, this.stamina + dressed(this.book.outfit).stats.cost);
        g.evaded = now;
      }
      return true;
    }
    return false;
  }
  hurt(power: number, now: number, attacker?: Fighter, hits?: (p: Point) => boolean): boolean {
    const g = this.guard;
    if ((!this.place && !this.duelling) || this.evade(now, hits)) return false;
    if (hits && !hits(this.at)) return false;
    this.#ready = now + f.respite;
    g.hit = { at: now, loss: Math.min(Math.ceil(g.life), power) };
    g.life -= power;
    if (g.life > 0) return true;
    if (attacker && this.duelling) attacker.finish(now, true);
    else if (this.place) {
      const post = this.place.post;
      this.walk.stop();
      this.walk.place(post, 0);
      this.#enter(undefined, now);
      this.stamina = 100;
      this.guard.life = this.coat.life;
      delete g.motion;
      this.tell("lose", "Back at the trail sign  ·  Everything kept", now);
      attacker?.tell("win", "Bout won", now);
    }
    return true;
  }
}
