import { NEAREST, type StreetInput } from "@sequoia-leaf/core";
import { finish } from "@sequoia-leaf/country/city/buggy.ts";
import { HATS, type Line } from "@sequoia-leaf/country/city/neighbours.ts";
import type { Spoken, StreetState, Visitor } from "@sequoia-leaf/country/city/report.ts";
import type { Walk } from "@sequoia-leaf/country/city/walk.ts";
import { isRecord } from "@sequoia-leaf/kit/net.ts";
import type { LiveRoom, LiveStatus } from "@sequoia-leaf/kit/realtime.ts";
import type { Point } from "@sequoia-leaf/world";
import { type Store, STORES } from "@sequoia-leaf/world/city";

const number = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const point = (v: unknown): v is Point => isRecord(v) && number(v.x) && number(v.y);
const store = (v: unknown): v is Store => STORES.some((s) => s === v);
const hat = (v: unknown) => v === null || (typeof v === "string" && Object.hasOwn(HATS, v));
const dir = (v: unknown) => v === 0 || v === 1 || v === 2 || v === 3;
function said(v: unknown): v is Spoken {
  return (
    isRecord(v) &&
    typeof v.who === "string" &&
    typeof v.text === "string" &&
    (v.hall === undefined || typeof v.hall === "boolean") &&
    (v.garage === undefined || typeof v.garage === "boolean") &&
    (v.ride === undefined || typeof v.ride === "boolean") &&
    (v.paints === undefined || typeof v.paints === "boolean") &&
    (v.echo === undefined || typeof v.echo === "boolean") &&
    (v.object === undefined || typeof v.object === "boolean") &&
    (v.counter === undefined || (number(v.counter) && Number.isInteger(v.counter))) &&
    (v.place === undefined || store(v.place)) &&
    (v.routes === undefined || (Array.isArray(v.routes) && v.routes.every(store))) &&
    (v.replies === undefined || (Array.isArray(v.replies) && v.replies.every((a) => typeof a === "string")))
  );
}
const wheels = (v: unknown) => isRecord(v) && finish(v.paint) && number(v.angle);
function visitor(v: unknown): v is Visitor {
  return (
    isRecord(v) &&
    point(v) &&
    typeof v.player === "string" &&
    number(v.seed) &&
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
    dir(v.way) &&
    typeof v.stopped === "boolean" &&
    (v.goal === null || point(v.goal)) &&
    (v.seat === null || point(v.seat)) &&
    (v.car === undefined ||
      (isRecord(v.car) &&
        point(v.car) &&
        wheels(v.car) &&
        number(v.car.speed) &&
        number(v.car.turn) &&
        typeof v.car.driving === "boolean")) &&
    (v.movingAt === undefined || number(v.movingAt)) &&
    (v.parked === undefined ||
      (Array.isArray(v.parked) && v.parked.length <= NEAREST && v.parked.every((c) => point(c) && wheels(c)))) &&
    (v.room === null || store(v.room)) &&
    number(v.floor) &&
    v.floor >= 0 &&
    v.floor <= 2 &&
    dir(v.stage) &&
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

interface Moving {
  to: Visitor;
  from: Point;
  now: Visitor & { x: number; y: number };
  elapsed: number;
}

/** One live Works connection. Only directional input is coalesced, never a release, a tap or an answer. */
export class StreetLink {
  #room: Connection | null = null;
  #walk: Walk | null = null;
  #seq = 0;
  #since = 0;
  #drive = 0;
  #pending: StreetInput | null = null;
  #line = "";
  #steering = false;
  readonly #seen = new Map<string, Moving>();

  attach(room: Connection | null): void {
    this.#room = room;
    if (room?.state().at === "in") this.welcome();
  }
  enter(walk: Walk): void {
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
    this.#walk = null;
    this.#reset(w);
  }
  #reset(w: Walk): void {
    this.#pending = null;
    this.#drive = 0;
    this.#steering = false;
    this.#seen.clear();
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
    if (!this.#walk || !this.#room) return;
    this.#reset(this.#walk);
    this.#walk.connecting = true;
    this.#send({ kind: "begin" });
    this.#since = this.#seq;
  }
  #send(input: StreetInput): void {
    this.#room?.send({ t: "street", seq: ++this.#seq, input });
  }
  #request(input: StreetInput): boolean {
    if (this.#walk?.connecting || this.#room?.state().at !== "in") return false;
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
    for (const f of this.#seen.values()) {
      if (f.elapsed >= 1) continue;
      f.elapsed = Math.min(1, f.elapsed + dt * 15);
      f.now.x = f.from.x + (f.to.x - f.from.x) * f.elapsed;
      f.now.y = f.from.y + (f.to.y - f.from.y) * f.elapsed;
    }
  }
  hear(value: unknown): void {
    const w = this.#walk;
    if (!w || !state(value) || value.seq < this.#since) return;
    const s = value;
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
        w.drive.goal = s.goal;
        w.confirm({ ...s.car }, lag);
      } else {
        const gotOut = !!w.car?.driving;
        w.car = s.car ? { ...s.car } : null;
        if (joining || gotOut || s.floor !== w.floor || diff > 28 || (s.stopped && (diff > 0.25 || !w.body.standing))) {
          if (s.stopped) w.stop();
          w.place(s, s.floor);
          if (!s.stopped && s.goal) w.body.goTo(w.solid, s.goal.x, s.goal.y);
        }
        if (s.stopped) w.body.way = s.way;
      }
      w.seat = s.seat;
      w.visit.hat = s.hat;
      w.visit.supper = s.supper;
      w.visit.tune = s.tune;
      const key = JSON.stringify(s.line);
      if (this.#line !== key || !!s.line !== !!w.conversation) {
        this.#line = key;
        if (!s.line) w.conversation = null;
        else {
          const { replies, ...words } = s.line;
          // The numbered buttons submit an index. Only the server has the answer and its effects.
          const line: Line = replies ? { ...words, replies: replies.map((label) => [label, () => line]) } : words;
          w.conversation = line;
        }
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
export const streetLink = new StreetLink();
