import { EARTH } from "@sequoia-leaf/kit/palette.ts";
import type { Body, Dir } from "@sequoia-leaf/kit/skin.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import { dist, pick, type Pt } from "@sequoia-leaf/kit/util.ts";
import { folkAt, roll, type Walk } from "@sequoia-leaf/town/clock.ts";
import { PACE, type Townsperson } from "@sequoia-leaf/town/folk.ts";
import type { Ground } from "@sequoia-leaf/town/map/grid.ts";
import { KEEPERS, TOWN } from "@sequoia-leaf/town/map/map.ts";

import { beside, crowds, type Placed } from "./apart.ts";
import { folkArt } from "./folkart.ts";
import { puff } from "./fx.ts";
import { type Actor, G, type Move, type Seat, SEATS, SEED, type Who } from "./game.ts";
import type { Steer } from "./stage.ts";

export const HOP = 0.3;

const STILL: Move = { kind: "still" };
const NOWHERE: readonly Pt[] = [];

const seatOf = (m: Move): Seat | null => (m.kind === "seated" || m.kind === "puppet" ? m.seat : null);
const goalOf = (m: Move): Seat | null => (m.kind === "toSeat" ? m.seat : null);
const pathOf = (m: Move): readonly Pt[] => (m.kind === "walking" || m.kind === "toSeat" ? m.path : NOWHERE);

function blank(who: Who, body: Body | null, x: number, y: number, you: boolean): Actor {
  return {
    id: "",
    who,
    body,
    folk: null,
    lift: 0,
    dozing: null,
    you,
    x,
    y,
    aside: { x: 0, y: 0 },
    dir: 0,
    side: -1,
    speed: you ? 64 : 30 + Math.random() * 10,
    move: STILL,
    get seat() {
      return seatOf(this.move);
    },
    get goal() {
      return goalOf(this.move);
    },
    get path() {
      return pathOf(this.move);
    },
    walked: 0,
    moving: false,
    sat: -9,
    hold: 0,
    hop: 0,
    hops: 0,
    say: "",
    sayFor: 0,
    sayDim: false,
    alpha: 1,
    away: false,
    doing: "walk",
    carry: false,
    greeted: -99,
    named: -99,
  };
}

export function makeActor(who: Who, body: Body | null, x: number, y: number, you = false): Actor {
  return blank(who, body, x, y, you);
}

export function makeFolk(t: Townsperson, x: number, y: number): Actor {
  const a = blank({ name: t.name, rank: "", level: 0, voice: t.voice }, null, x, y, false);
  a.folk = { t, art: folkArt(t) };
  a.speed = PACE[t.kind];
  return a;
}

export const tallOf = (seat: boolean, dir: number): number => 21 - (seat ? (dir === 0 ? 2 : 5) : 0);

export function headOf(a: Actor): number {
  if (a.folk) return a.folk.art.tall + a.lift;
  return tallOf(a.seat !== null, a.dir);
}

export function feet(a: Actor): Pt {
  const at = a.seat ?? a;
  return { x: at.x + a.aside.x, y: at.y + a.aside.y };
}

export function onScreen(x: number, y: number, margin = 12): boolean {
  return (
    x > G.cam.x - margin &&
    x < G.cam.x + G.view.w + margin &&
    y > G.cam.y - margin &&
    y < G.cam.y + G.view.h + margin + 20
  );
}

export function say(a: Actor, text: string, secs = 2.8): void {
  a.say = text;
  a.sayFor = secs;
  a.sayDim = false;
  if (G.home && !a.away && onScreen(a.x, a.y)) sfx.talk(a.who.voice, text.split(" ").length);
}

export function hop(a: Actor, times = 1, late = 0): void {
  const done = Math.floor(Math.max(0, late) / HOP);
  if (done >= times) return;
  if (a.hop <= 0) a.hop = (done + 1) * HOP - Math.max(0, late);
  a.hops = Math.max(a.hops, times - 1 - done);
}

export const dirOf = (dx: number, dy: number): Dir => (Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 2) : dy < 0 ? 3 : 0);

export function face(a: Actor, x: number, y: number): void {
  const dx = x - a.x;
  const dy = y - a.y;
  if (Math.abs(dx) < 0.3 && Math.abs(dy) < 0.3) return;
  a.dir = dirOf(dx, dy);
  if (Math.abs(dx) > 0.3) a.side = dx < 0 ? -1 : 1;
}

export function sit(a: Actor, seat: Seat): void {
  const m = a.move;
  if ((m.kind === "toSeat" || m.kind === "seated") && m.seat !== seat) m.seat.taken = false;
  seat.taken = true;
  a.move = { kind: "seated", seat };
  a.sat = G.t;
  a.dir = seat.dir;
  if (a.you) sfx.sit();
}

export function stop(a: Actor): void {
  const m = a.move;
  if (m.kind === "puppet" || m.kind === "still") return;
  if (m.kind === "seated") {
    a.x = m.seat.from.x;
    a.y = m.seat.from.y;
  }
  if (m.kind === "seated" || m.kind === "toSeat") m.seat.taken = false;
  a.move = STILL;
}

export function putAs(a: Actor, seat: Seat | null): void {
  const m = a.move;
  if (m.kind !== "puppet" || m.seat !== seat) a.move = { kind: "puppet", seat };
}

const peopleOf = new WeakMap<Ground, () => readonly Actor[]>();
export function peopleOn(ground: Ground, people: () => readonly Actor[]): void {
  peopleOf.set(ground, people);
}

export const isStill = (a: Actor): boolean => !a.away && !a.moving && a.alpha > 0.02;

function stillOn(ground: Ground, a: Actor | null): Placed[] {
  return (peopleOf.get(ground)?.() ?? []).flatMap((o) =>
    o !== a && isStill(o) ? [{ ...feet(o), tall: headOf(o) }] : [],
  );
}

export function stopAt(a: Actor, to: Pt, ground: Ground = TOWN): Pt {
  const at = ground.nearestFree(to.x, to.y);
  return beside({ ...at, tall: headOf(a) }, stillOn(ground, a), (p) => ground.clearLine(at, p));
}

export const seatFree = (s: Seat, a: Actor | null, ground: Ground = TOWN): boolean =>
  (!s.taken || a?.goal === s) &&
  stillOn(ground, a).every((o) => !crowds(o, { x: s.x, y: s.y, tall: tallOf(true, s.dir) }));

export const sitsOn = (a: Actor, s: Seat): boolean => a.seat !== null && dist(a.seat.x, a.seat.y, s.x, s.y) <= 2;

const ends = new WeakSet<Pt>();

export function wayTo(a: Actor, to: Pt, ground: Ground = TOWN): Pt[] {
  const path = ground.findPath(a, stopAt(a, to, ground), a.you);
  const end = path.at(-1);
  if (end) ends.add(end);
  return path;
}

export function walkLeft(a: Actor): number {
  let left = 0;
  let from: Pt = a;
  for (const p of a.path) {
    left += dist(from.x, from.y, p.x, p.y);
    from = p;
  }
  return left;
}

export function walkTo(a: Actor, to: Pt, then: (() => void) | null = null, ground: Ground = TOWN): void {
  stop(a);
  walkAlong(a, wayTo(a, to, ground), then);
}

export function walkAlong(a: Actor, path: readonly Pt[], then: (() => void) | null = null): void {
  stop(a);
  if (path.length === 0) {
    then?.();
    return;
  }
  a.move = { kind: "walking", path: [...path], done: then };
}

export function walkToSeat(
  a: Actor,
  s: Seat,
  then: ((sat: Seat | null) => void) | null = null,
  ground: Ground = TOWN,
): void {
  stop(a);
  s.taken = true;
  a.move = { kind: "toSeat", seat: s, path: wayTo(a, s.from, ground), done: then };
  if (a.path.length === 0) reached(a, ground);
}

function reached(a: Actor, ground: Ground): void {
  const m = a.move;
  if (m.kind === "walking") {
    a.move = STILL;
    m.done?.();
  } else if (m.kind === "toSeat") {
    const sat = seatFree(m.seat, a, ground) ? m.seat : null;
    if (sat) sit(a, sat);
    else stop(a);
    m.done?.(sat);
  }
}

export function hopTo(a: Actor, to: Pt, ground: Ground = TOWN): void {
  a.x = to.x;
  a.y = to.y;
  hop(a);
  const m = a.move;
  if (m.kind !== "walking" && m.kind !== "toSeat") return;
  const last = m.path.findLastIndex((p) => !ground.footBlocked(p.x, p.y));
  const on = m.path[last];
  if (!on) return;
  m.path.splice(0, last + 1, ...ground.findPath(a, on, a.you));
}

export function footfall(a: Actor, before: number, ground: Ground = TOWN): void {
  if (Math.floor(a.walked / 9) === Math.floor(before / 9)) return;
  if (a.you) sfx.step();
  if (ground.pathD(a.x, a.y) < 0 && (a.you || Math.random() < 0.4) && onScreen(a.x, a.y))
    puff(a.x, a.y, 2, EARTH[2], 5);
}

export function stepPassing(a: Actor, dt: number): void {
  if (a.sayFor > 0) {
    a.sayFor -= dt;
    if (a.sayFor <= 0) a.say = "";
  }
  if (a.hop > 0) {
    a.hop -= dt;
    if (a.hop <= 0 && a.hops > 0) {
      a.hops--;
      a.hop = HOP;
    }
  }
}

export function stepActor(a: Actor, dt: number, ground: Ground = TOWN): void {
  stepPassing(a, dt);
  a.moving = false;
  if (a.hold > 0) {
    a.hold -= dt;
    return;
  }
  const m = a.move;
  if (m.kind !== "walking" && m.kind !== "toSeat") return;
  const path = m.path;
  let left = a.speed * dt;
  const before = a.walked;
  while (left > 0 && path.length > 0) {
    let p = path[0];
    if (!p) break;
    const q = path.length === 1 && ends.has(p) ? stopAt(a, p, ground) : p;
    if (q.x !== p.x || q.y !== p.y) {
      ends.add(q);
      path[0] = p = q;
    }
    const d = dist(a.x, a.y, p.x, p.y);
    a.moving = true;
    if (d <= left) {
      face(a, p.x, p.y);
      a.x = p.x;
      a.y = p.y;
      a.walked += d;
      left -= d;
      path.shift();
      if (path.length === 0) {
        a.moving = false;
        reached(a, ground);
        break;
      }
    } else {
      face(a, p.x, p.y);
      a.x += ((p.x - a.x) / d) * left;
      a.y += ((p.y - a.y) / d) * left;
      a.walked += left;
      left = 0;
    }
  }
  if (a.moving) footfall(a, before, ground);
}

export function pushOf(a: Actor, steer: Steer): { dx: number; dy: number } | null {
  let { dx, dy } = steer;
  if (dx === 0 && dy === 0 && steer.toward && dist(steer.toward.x, steer.toward.y, a.x, a.y) > 5) {
    dx = steer.toward.x - a.x;
    dy = steer.toward.y - a.y;
  }
  return dx === 0 && dy === 0 ? null : { dx, dy };
}

export function shove(a: Actor, dt: number, dx: number, dy: number, ground: Ground = TOWN): void {
  const len = Math.hypot(dx, dy);
  const go = a.speed * dt;
  const before = a.walked;
  const nx = a.x + (dx / len) * go;
  const ny = a.y + (dy / len) * go;
  let moved = 0;
  if (!ground.footBlocked(nx, a.y)) {
    moved += Math.abs(nx - a.x);
    a.x = nx;
  }
  if (!ground.footBlocked(a.x, ny)) {
    moved += Math.abs(ny - a.y);
    a.y = ny;
  }
  a.dir = Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? 1 : 2) : dy < 0 ? 3 : 0;
  if (moved > 0) {
    a.walked += moved;
    a.moving = true;
    footfall(a, before, ground);
  }
}

let greetAt = 0;
let said = 0;
const there = new WeakMap<Actor, number>();
const roused = new WeakMap<Actor, number>();

const ways = new Map<string, readonly Pt[]>();
function wayOf(from: Pt, to: Pt): readonly Pt[] {
  const key = `${from.x},${from.y}>${to.x},${to.y}`;
  const way = ways.get(key) ?? [from, ...TOWN.findPath(from, to, false)];
  ways.set(key, way);
  return way;
}

export function along(way: readonly Pt[], far: number): Pt & { next: Pt | null } {
  let left = Math.max(0, far);
  for (let i = 1; i < way.length; i++) {
    const a = way[i - 1];
    const b = way[i];
    if (!a || !b) break;
    const d = dist(a.x, a.y, b.x, b.y);
    if (left < d) return { x: a.x + ((b.x - a.x) * left) / d, y: a.y + ((b.y - a.y) * left) / d, next: b };
    left -= d;
  }
  const end = way.at(-1) ?? { x: 0, y: 0 };
  return { x: end.x, y: end.y, next: null };
}

export const walkAt = (w: Walk, speed: number, at: number): Pt & { next: Pt | null } =>
  along(wayOf(w.from, w.to), (speed * (at - w.at)) / 1000);

export function onWalk(a: Actor, w: Walk): boolean {
  const p = walkAt(w, a.speed, G.now);
  const before = a.walked;
  a.moving = p.next !== null;
  if (a.moving) a.walked += dist(a.x, a.y, p.x, p.y);
  a.x = p.x;
  a.y = p.y;
  if (p.next) {
    face(a, p.next.x, p.next.y);
    footfall(a, before);
  } else if (there.get(a) !== w.at) {
    there.set(a, w.at);
    a.dir = w.to.dir;
  }
  return !a.moving;
}

export function byClock(a: Actor): void {
  const f = a.folk;
  if (!f) return;
  const now = folkAt(SEED, f.t, G.now);
  if (now.from && now.to) onWalk(a, { from: now.from, to: now.to, at: now.at });
  const up = now.doing === "asleep" && G.t < (roused.get(a) ?? 0);
  a.doing = a.moving ? "walk" : up ? "stall" : now.doing;
  if (!now.say || now.say.until === said) return;
  said = now.say.until;
  if (G.home && !a.say) say(a, now.say.text, (now.say.until - G.now) / 1000);
}

export function placeFolk(a: Actor): void {
  const f = a.folk;
  if (!f) return;
  const job = f.t.job;
  const keep = (at: Pt & { lift: number }): void => {
    a.x = at.x;
    a.y = at.y;
    a.lift = at.lift;
  };
  if (job === "counter") {
    keep(KEEPERS.counter);
  } else if (job === "fire") {
    const seat = SEATS.find((s) => s.at === "fire" && s.dir === 2);
    if (seat) {
      sit(a, seat);
      a.x = seat.x;
      a.y = seat.y;
      a.sat = -9;
    }
  } else if (typeof job === "object") {
    const stall = KEEPERS.stalls[job.stall];
    if (stall) keep(job.naps ? stall.nap : stall.keeper);
    a.dir = 0;
  }
  byClock(a);
}

export function rouse(a: Actor, secs = 8): void {
  if (a.doing === "asleep") roused.set(a, G.t + secs);
}

/** The town's own that the page walks itself for now (the guide on a tour): stepped, but off the town's clock. */
export const offClock = new WeakSet<Actor>();

export function stepFolk(dt: number, walkers: readonly Actor[]): void {
  for (const a of G.folk) {
    const f = a.folk;
    if (!f || a.away) continue;
    stepActor(a, dt);
    if (offClock.has(a)) continue;
    byClock(a);
    const p = walkers.find((w) => w.moving && !w.away && dist(a.x, a.y, w.x, w.y) < 22);
    if (!p || !G.home || a.say || a.doing === "asleep" || G.t <= greetAt || G.t - a.greeted <= 50) continue;
    greetAt = G.t + 5;
    a.greeted = G.t;
    if (!a.moving && !a.seat) face(a, p.x, p.y);
    hop(a);
    say(a, pick(f.t.greets, roll(SEED, G.now, Math.floor(G.now / 10_000))), 2);
  }
}

export function inTown(): Actor[] {
  return G.folk.filter((a) => !a.away && a.doing !== "asleep");
}

export function cheerAll(at: number): void {
  const about = [...inTown(), ...(G.cinfy ? [G.cinfy] : [])];
  about.forEach((a, i) => {
    hop(a, 2 + (i % 2), (G.now - at) / 1000);
    const cheers = a.folk?.t.cheers;
    if (cheers && (i % 3 === 0 || roll(SEED, at, i) < 0.25)) say(a, pick(cheers, roll(SEED, at, i, 1)), 2.4);
  });
}

export function freeSeat(a: Actor, where: Seat["at"]): Seat | null {
  let best: Seat | null = null;
  for (const s of SEATS) {
    if (!seatFree(s, a) || s.at !== where) continue;
    if (!best || dist(a.x, a.y, s.x, s.y) < dist(a.x, a.y, best.x, best.y)) best = s;
  }
  return best;
}

export function goToSeat(a: Actor, s: Seat, after: () => Seat | null, then?: (sat: Seat | null) => void): void {
  walkToSeat(a, s, (sat) => {
    const other = sat ? null : after();
    if (other) goToSeat(a, other, after, then);
    else then?.(sat);
  });
}

export function goSit(seat: Seat | null): boolean {
  const p = G.player;
  if (!p) return false;
  if (p.seat && (!seat || seat === p.seat)) return true;
  const s = seat && seatFree(seat, p) ? seat : freeSeat(p, seat?.at ?? "fire");
  if (!s) return false;
  goToSeat(p, s, () => freeSeat(p, s.at));
  return true;
}

export function sitters(where: Seat["at"]): Actor[] {
  const all = [...(G.player ? [G.player] : []), ...G.folk, ...G.visitors];
  return all.filter((a) => a.seat?.at === where);
}
