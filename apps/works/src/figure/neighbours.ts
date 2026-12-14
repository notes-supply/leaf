import { type LiveMember, REJOIN_FOR } from "@sequoia-leaf/kit/realtime.ts";

/** Leaf numbers people anew each time it opens a room. Keep the last pose by player while
 * neighbours rejoin, but take moves and departures only by the new room's numbers. */
export interface Neighbour {
  member: LiveMember;
  leaving: boolean;
  waiting: number;
}

export class Neighbours<P extends Neighbour> {
  readonly people = new Map<string, P>();
  readonly #here = new Map<number, P>();
  #you: number | null = null;
  readonly #make: (member: LiveMember) => P;

  constructor(make: (member: LiveMember) => P) {
    this.#make = make;
  }

  clear(): void {
    this.#here.clear();
    this.people.clear();
    this.#you = null;
  }

  welcome(you: number, roster: readonly LiveMember[], restarted: boolean): void {
    this.#you = you;
    this.#here.clear();
    for (const p of this.people.values()) {
      if (restarted && !p.leaving) p.waiting = REJOIN_FOR;
      else p.leaving = true;
    }
    for (const m of roster) this.meet(m);
  }

  meet(m: LiveMember): void {
    if (m.id === this.#you) return;
    const p = this.people.get(m.player) ?? this.#make(m);
    p.member = m;
    p.leaving = false;
    p.waiting = 0;
    this.people.set(m.player, p);
    this.#here.set(m.id, p);
  }

  left(id: number): void {
    const p = this.#here.get(id);
    if (p) p.leaving = true;
    this.#here.delete(id);
  }

  forget(p: P): void {
    if (this.#here.get(p.member.id) === p) this.#here.delete(p.member.id);
    this.people.delete(p.member.player);
  }
}

/** A missing player may still arrive on a later retry. Until then their old number
 * can belong to somebody else, so never sample it. */
export function present(p: Neighbour, dt: number): boolean {
  if (p.waiting > 0) {
    p.waiting -= dt;
    if (p.waiting <= 0) p.leaving = true;
    return false;
  }
  return !p.leaving;
}
