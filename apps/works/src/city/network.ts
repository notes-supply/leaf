import { NEAREST, type StreetInput } from "@sequoia-leaf/core";
import { keeperJob } from "@sequoia-leaf/core/keepers.ts";
import { isBench, isHat, isStore } from "@sequoia-leaf/core/places.ts";
import { finish, type Key, type Motor, motor } from "@sequoia-leaf/country/city/buggy.ts";
import type { Creature, Projectile } from "@sequoia-leaf/country/city/combat.ts";
import { services } from "@sequoia-leaf/country/city/interactions/index.ts";
import type { Hat } from "@sequoia-leaf/country/city/neighbours.ts";
import type { Clearing } from "@sequoia-leaf/country/city/range.ts";
import type { Spoken, StreetState, Visitor } from "@sequoia-leaf/country/city/report.ts";
import type { Walk } from "@sequoia-leaf/country/city/walk.ts";
import { beasts, isBook, isOutfit, isVehicle, isWeapon, shapes } from "@sequoia-leaf/factory/field.ts";
import { isRecord } from "@sequoia-leaf/kit/net.ts";
import type { LiveRoom, LiveStatus } from "@sequoia-leaf/kit/realtime.ts";
import type { Point } from "@sequoia-leaf/world";

import { type Attire, wardrobe } from "./attire.ts";
import { city } from "./state.ts";

const number = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const point = (v: unknown): v is Point => isRecord(v) && number(v.x) && number(v.y);
const hat = (v: unknown): v is Hat | null => v === null || isHat(v);
const dir = (v: unknown) => v === 0 || v === 1 || v === 2 || v === 3;
const hit = (v: unknown) => v === undefined || (isRecord(v) && number(v.at) && number(v.loss));
const maybe = (v: unknown) => v === undefined || number(v);
const beast = (v: unknown) => beasts.some((k) => k === v);
const motion = (v: unknown) =>
  v === undefined ||
  (isRecord(v) &&
    number(v.at) &&
    number(v.angle) &&
    ((v.kind === "swing" && number(v.chain)) || (v.kind === "roll" && number(v.dx) && number(v.dy))));
const guard = (v: unknown) =>
  isRecord(v) && number(v.tag) && number(v.life) && maybe(v.pvp) && maybe(v.evaded) && motion(v.motion) && hit(v.hit);
const tell = (v: unknown) =>
  v === undefined ||
  (isRecord(v) &&
    point(v) &&
    point(v.from) &&
    shapes.some((k) => k === v.shape) &&
    number(v.radius) &&
    number(v.inner) &&
    number(v.start) &&
    number(v.impact) &&
    number(v.end));
const creature = (v: unknown) =>
  isRecord(v) &&
  point(v) &&
  beast(v.beast) &&
  number(v.id) &&
  number(v.life) &&
  number(v.angle) &&
  typeof v.moving === "boolean" &&
  maybe(v.dazed) &&
  maybe(v.back) &&
  hit(v.hit) &&
  tell(v.tell);
const place = (v: unknown): v is Clearing =>
  isRecord(v) &&
  point(v) &&
  point(v.post) &&
  beast(v.beast) &&
  number(v.id) &&
  number(v.radius) &&
  typeof v.name === "string" &&
  typeof v.danger === "boolean";
function field(v: unknown) {
  if (
    !isRecord(v) ||
    !guard(v.self) ||
    !number(v.stamina) ||
    !number(v.step) ||
    !number(v.strike) ||
    !maybe(v.place) ||
    (v.shots !== undefined &&
      (!Array.isArray(v.shots) ||
        !v.shots.every(
          (s) =>
            isRecord(s) &&
            number(s.id) &&
            point(s) &&
            isWeapon(s.weapon) &&
            number(s.angle) &&
            number(s.born) &&
            number(s.at) &&
            (s.end === undefined || s.end === "hit" || s.end === "wall" || s.end === "spent"),
        ))) ||
    !Array.isArray(v.creatures) ||
    !v.creatures.every(creature)
  )
    return false;
  const { challenge: c, notice: n } = v;
  return (
    (c === undefined ||
      (isRecord(c) &&
        number(c.tag) &&
        number(c.at) &&
        (c.kind === "ask" || c.kind === "sent" || c.kind === "answer" || c.kind === "spar"))) &&
    (n === undefined ||
      (isRecord(n) &&
        number(n.at) &&
        typeof n.text === "string" &&
        typeof n.kind === "string" &&
        ["rank", "find", "lesson", "rest", "win", "lose", "note"].includes(n.kind)))
  );
}
function offered(v: unknown) {
  if (!isRecord(v) || typeof v.label !== "string") return false;
  const { preview, specimen, link, towards } = v;
  if (specimen !== undefined && !beasts.some((b) => b === specimen)) return false;
  if (preview !== undefined && (!isRecord(preview) || !isVehicle(preview.model) || !finish(preview.paint)))
    return false;
  if (towards !== undefined && !point(towards)) return false;
  return (
    link === undefined ||
    (isRecord(link) &&
      typeof link.id === "string" &&
      services.has(link.id) &&
      (link.value === undefined || typeof link.value === "string") &&
      maybe(link.index))
  );
}
function isWork(v: unknown) {
  return (
    isRecord(v) &&
    number(v.town) &&
    number(v.shop) &&
    Array.isArray(v.moves) &&
    v.moves.every(number) &&
    !!keeperJob({ town: v.town, shop: v.shop }, v.moves)
  );
}
function said(v: unknown): v is Spoken {
  return (
    isRecord(v) &&
    point(v.above) &&
    typeof v.who === "string" &&
    typeof v.text === "string" &&
    (v.bench === undefined || isBench(v.bench)) &&
    (v.work === undefined || isWork(v.work)) &&
    (v.object === undefined || typeof v.object === "boolean") &&
    (v.notes === undefined || (Array.isArray(v.notes) && v.notes.every(number))) &&
    Array.isArray(v.choices) &&
    v.choices.every(offered)
  );
}
const key = (v: unknown) => isRecord(v) && isVehicle(v.model) && finish(v.paint);
const keyRing = (v: unknown): v is Key[] => Array.isArray(v) && v.every(key);
const wheels = (v: unknown) => isRecord(v) && key(v) && number(v.angle);
const car = (v: unknown): v is Motor =>
  isRecord(v) && point(v) && wheels(v) && number(v.speed) && number(v.turn) && typeof v.driving === "boolean";
function visitor(v: unknown): v is Visitor {
  return (
    isRecord(v) &&
    point(v) &&
    typeof v.player === "string" &&
    number(v.seed) &&
    (v.gear === undefined || (isRecord(v.gear) && isOutfit(v.gear.outfit) && guard(v.gear.guard))) &&
    dir(v.way) &&
    number(v.pose) &&
    (v.driving === undefined || (wheels(v.driving) && isRecord(v.driving) && number(v.driving.speed))) &&
    hat(v.hat)
  );
}
export function state(v: unknown): v is StreetState {
  return (
    isRecord(v) &&
    point(v) &&
    number(v.seq) &&
    (v.field === undefined || field(v.field)) &&
    (v.book === undefined || isBook(v.book)) &&
    (v.places === undefined || (Array.isArray(v.places) && v.places.every(place))) &&
    (v.held === undefined || (Array.isArray(v.held) && v.held.every(Number.isSafeInteger))) &&
    (v.gates === undefined ||
      (Array.isArray(v.gates) &&
        v.gates.every((g) => isRecord(g) && point(g) && number(g.site) && typeof g.name === "string"))) &&
    dir(v.way) &&
    typeof v.stopped === "boolean" &&
    (v.goal === null || point(v.goal)) &&
    (v.seat === null || point(v.seat)) &&
    (v.car === undefined || car(v.car)) &&
    (v.keys === undefined || keyRing(v.keys)) &&
    (v.movingAt === undefined || number(v.movingAt)) &&
    (v.parked === undefined ||
      (Array.isArray(v.parked) && v.parked.length <= NEAREST && v.parked.every((c) => point(c) && wheels(c)))) &&
    (v.room === null || isStore(v.room)) &&
    number(v.floor) &&
    v.floor >= 0 &&
    Number.isInteger(v.floor) &&
    dir(v.stage) &&
    (v.outlying === undefined || (Array.isArray(v.outlying) && v.outlying.every(dir))) &&
    hat(v.hat) &&
    typeof v.tune === "boolean" &&
    typeof v.supper === "boolean" &&
    typeof v.hall === "boolean" &&
    (v.line === null || said(v.line)) &&
    (v.pauses === undefined ||
      (Array.isArray(v.pauses) &&
        v.pauses.every((p) => isRecord(p) && number(p.id) && number(p.delay) && number(p.since)))) &&
    Array.isArray(v.others) &&
    v.others.length <= NEAREST &&
    v.others.every(visitor)
  );
}

type Connection = Pick<LiveRoom, "send" | "serverNow" | "state">;

interface Moving<T extends Point> {
  to: T;
  from: Point;
  now: T & { x: number; y: number };
  elapsed: number;
}

function animate<T extends Point>(f: Moving<T>, dt: number) {
  if (f.elapsed >= 1) return;
  f.elapsed = Math.min(1, f.elapsed + dt * 15);
  f.now.x = f.from.x + (f.to.x - f.from.x) * f.elapsed;
  f.now.y = f.from.y + (f.to.y - f.from.y) * f.elapsed;
}

/** One live Works connection. Only directional input is coalesced, never a release, a tap or an answer. */
export class StreetLink {
  places: readonly Clearing[] = [];
  parked: Motor | null = null;
  keys: readonly Key[] = [];
  #room: Connection | null = null;
  #walk: Walk | null = null;
  #seq = 0;
  #since = 0;
  #drive = 0;
  #pending: StreetInput | null = null;
  #line = "";
  #steering = false;
  readonly #seen = new Map<string, Moving<Visitor>>();
  readonly #shots = new Map<number, Moving<Projectile>>();
  readonly #beasts = new Map<number, Moving<Creature>>();
  readonly #wear: ((a: Attire | null) => void) | undefined;
  #gate: number | undefined;
  constructor(wear?: (a: Attire | null) => void) {
    this.#wear = wear;
  }

  attach(room: Connection | null): void {
    this.#room = room;
    if (!room) {
      this.#wear?.(null);
      this.parked = null;
      this.keys = [];
    }
    if (room?.state().at === "in") this.welcome();
  }
  enter(walk: Walk, site?: number): void {
    this.#gate = site;
    this.#walk = walk;
    walk.clock = () => (this.#room?.serverNow() ?? 0) / 1000;
    walk.send = (input) => this.#request(input);
    walk.connecting = true;
    if (this.#room?.state().at === "in") this.welcome();
  }
  leave(): void {
    const w = this.#walk;
    if (!w) return;
    this.#send({ kind: "end" });
    if (this.parked?.driving) this.parked = motor(this.parked);
    this.#walk = null;
    this.#reset(w);
  }
  #reset(w: Walk): void {
    this.#pending = null;
    this.#drive = 0;
    this.#steering = false;
    this.#seen.clear();
    this.#beasts.clear();
    this.#shots.clear();
    w.field = null;
    w.others = [];
    w.parked = [];
    w.car = null;
    w.streets.pauses.by.clear();
    this.#line = "";
    w.conversation = null;
    w.stop();
  }
  status(status: LiveStatus): void {
    if (status === "open" || !this.#walk) return;
    this.#reset(this.#walk);
    this.#walk.connecting = true;
  }
  welcome(): void {
    if (!this.#room) return;
    if (!this.#walk) {
      if (this.#wear) this.#send({ kind: "closet" });
      return;
    }
    this.#reset(this.#walk);
    this.#walk.connecting = true;
    this.#send(this.#gate === undefined ? { kind: "begin" } : { kind: "depart", index: this.#gate });
    this.#since = this.#seq;
  }
  refreshGear(): void {
    if (this.#room?.state().at === "in" && !this.#walk?.connecting) this.#send({ kind: "closet" });
  }
  equip(index: number): boolean {
    return this.#request({ kind: "wear", index });
  }
  #send(input: StreetInput): void {
    this.#room?.send({ t: "street", seq: ++this.#seq, input });
  }
  #request(input: StreetInput): boolean {
    if (this.#walk?.connecting || this.#room?.state().at !== "in") return false;
    if (input.kind === "strike" || input.kind === "dodge" || input.kind === "challenge" || input.kind === "wear") {
      this.#send(input);
      return true;
    }
    if (input.kind === "steer") {
      const along = Math.hypot(input.x, input.y);
      if (along) {
        this.#steering = true;
        const movement: StreetInput = { kind: "steer", x: input.x / along, y: input.y / along };
        if (this.#drive > 0) this.#pending = movement;
        else {
          this.#drive = 1 / 16;
          this.#send(movement);
        }
        return true;
      }
      if (!this.#steering) return false;
    }
    this.#steering = false;
    this.#drive = 0;
    this.#pending = null;
    this.#send(input);
    return true;
  }
  frame(dt: number): void {
    this.#drive -= dt;
    if (this.#drive <= 0 && this.#pending) {
      this.#send(this.#pending);
      this.#pending = null;
      this.#drive = 1 / 16;
    }
    for (const f of this.#seen.values()) animate(f, dt);
    for (const f of this.#shots.values()) animate(f, dt);
    for (const f of this.#beasts.values()) {
      // Leaf already gave us both ends of a charge. Blending the next two
      // positions would have its feet arrive a packet after the impact.
      const t = f.to.tell;
      if (t?.shape === "lane" && t.end > t.impact && this.#room) {
        const now = this.#room.serverNow();
        if (now >= t.impact) {
          const u = Math.min(1, (now - t.impact) / (t.end - t.impact));
          f.now.x = t.from.x + (t.x - t.from.x) * u;
          f.now.y = t.from.y + (t.y - t.from.y) * u;
          continue;
        }
      }
      animate(f, dt);
    }
  }
  hear(value: unknown): void {
    const w = this.#walk;
    if (!w) {
      if (isRecord(value) && Array.isArray(value.places) && value.places.every(place)) {
        this.places = value.places;
        city.streets?.mark(this.places);
      }
      if (isRecord(value) && isRecord(value.closet) && hat(value.closet.hat) && isBook(value.closet.book)) {
        this.parked = car(value.closet.car) ? motor(value.closet.car) : null;
        this.keys = keyRing(value.closet.keys) ? value.closet.keys : [];
        this.#wear?.({ hat: value.closet.hat, book: value.closet.book });
      }

      return;
    }
    if (!state(value) || value.seq < this.#since) return;
    const s = value;
    this.parked = s.car ?? null;
    if (s.keys) this.keys = s.keys;
    if (s.places) w.streets.mark(s.places);
    if (s.gates) w.gates = s.gates;
    if (s.held) w.streets.boundaries(s.held);
    if (s.outlying) w.streets.outlying = s.outlying;
    if (s.book) w.book = s.book;
    if (s.book || s.hat !== w.visit.hat) this.#wear?.({ hat: s.hat, book: w.book });
    if (s.field) {
      const shots = s.field.shots;
      for (const id of this.#shots.keys()) if (!shots?.some((s) => s.id === id)) this.#shots.delete(id);
      const animals = s.field.creatures;
      for (const id of this.#beasts.keys()) if (!animals.some((m) => m.id === id)) this.#beasts.delete(id);
      w.field = {
        ...s.field,
        ...(shots
          ? {
              shots: shots.map((to) => {
                const from = to.end ? to : (this.#shots.get(to.id)?.now ?? to);
                const now = Object.assign({}, to, { x: from.x, y: from.y });
                this.#shots.set(to.id, { from, to, now, elapsed: 0 });
                return now;
              }),
            }
          : {}),
        creatures: animals.map((to) => {
          const was = this.#beasts.get(to.id)?.now;
          const from = was && Math.hypot(was.x - to.x, was.y - to.y) < 80 ? was : to;
          const now = Object.assign({}, to, { x: from.x, y: from.y });
          this.#beasts.set(to.id, { from, to, now, elapsed: 0 });
          return now;
        }),
      };
    }
    if (s.pauses) for (const pause of s.pauses) w.streets.pauses.by.set(pause.id, pause);
    if (s.seq >= this.#seq && !this.#pending) {
      const joining = w.connecting;
      w.connecting = false;
      w.streets.stage = s.stage;
      const diff = Math.hypot(w.body.x - s.x, w.body.y - s.y);
      if (s.car?.driving) {
        const lag = s.movingAt
          ? Math.min(0.18, Math.max(0, ((this.#room?.serverNow() ?? s.movingAt) - s.movingAt) / 1000))
          : 0;
        w.confirm({ ...s.car }, lag, s.goal);
      } else {
        const gotOut = !!w.car?.driving;
        w.car = s.car ? { ...s.car } : null;
        if (joining || gotOut || s.floor !== w.floor || diff > 28 || (s.stopped && (diff > 0.25 || !w.body.standing))) {
          if (s.stopped) w.stop();
          w.place(s, s.floor);
          if (!s.stopped && s.goal) w.go(s.goal);
        }
        if (s.goal && !s.stopped && !w.body.steered && !w.body.going) w.go(s.goal);
        if (s.stopped || s.field?.self.motion) w.body.way = s.way;
      }
      w.seat = s.seat;
      w.visit.hat = s.hat;
      w.visit.supper = s.supper;
      w.visit.tune = s.tune;
      const key = JSON.stringify(s.line);
      if (this.#line !== key || !!s.line !== !!w.conversation) {
        this.#line = key;
        w.conversation = s.line;
      }
      if (s.hall && w.streets.hall) {
        this.#send({ kind: "close" });
        w.conversation = null;
        w.streets.hall();
      }
    }
    w.parked = s.parked ?? [];
    if ((w.room?.use ?? null) !== s.room || w.floor !== s.floor) {
      this.#seen.clear();
      w.others = [];
      return;
    }
    const here = new Set(s.others.map((a) => a.player));
    for (const id of this.#seen.keys()) if (!here.has(id)) this.#seen.delete(id);
    w.others = s.others.map((to) => {
      const was = this.#seen.get(to.player)?.now;
      const from = was && Math.hypot(was.x - to.x, was.y - to.y) < 48 ? was : to;
      const now = Object.assign({}, to, { x: from.x, y: from.y });
      this.#seen.set(to.player, { now, from, to, elapsed: 0 });
      return now;
    });
  }
}
export const streetLink = new StreetLink((a) => {
  wardrobe.worn = a;
});
