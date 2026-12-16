import { type Solid, TILE_PX as T } from "@sequoia-leaf/factory";
import { clamp } from "@sequoia-leaf/kit/util.ts";
import { type Point, type Stand } from "@sequoia-leaf/world";
import {
  type Building,
  cityStage,
  door,
  PAVEMENT,
  REDWOOD,
  SETTS,
  type Shop,
  shop,
  VERGE,
  wardAt,
  WARDS,
  WEST_GATE,
} from "@sequoia-leaf/world/city";

import { ALL_LAND, sliceBegins } from "../figure/asking.ts";
import type { Footing } from "../figure/figure.ts";
import { Walker } from "../figure/walker.ts";
import type { Errand } from "./errands.ts";
import { board, underfoot } from "./green.ts";
import { cityBoard, type CityOrder, type Line, meet, passing, PLACES, type Visit } from "./neighbours.ts";
import { along, plan, wall } from "./plan.ts";

export interface Land {
  readonly ground: (x: number, y: number) => number | undefined;
  readonly site: (x: number, y: number) => number | undefined;
  readonly stands: readonly Stand[];
}
const distance = (dx: number, dy: number) => Math.hypot(dx, dy);
const feet = (x: number, y: number) => ({ x: x * T, y: y * T });
export const threshold = (b: Building) => feet(door(b).x, door(b).y);
export function hostAt(b: Shop, floor = 0): Point {
  const p = plan(b, floor);
  return { x: b.x * T + along(p, p.host), y: b.y * T + 52 };
}
export function stairs(b: Shop): Point {
  const p = plan(b, 0);
  return { x: b.x * T + along(p, p.stairs), y: b.y * T + 48 };
}
const inside = (b: Building, x: number, y: number) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;
const block = (x: number, y: number) => Math.floor(x / 32) + 65536 * Math.floor(y / 32);

/** Shared by the map, the camera and pathfinding. A search need only read the one neighbourhood it touches. */
export class Streets {
  readonly lots: readonly Building[];
  readonly shops: readonly Shop[];
  readonly centre: Point;
  readonly size: Point;
  readonly #blocks = new Map<number, Building[]>();
  readonly #stands = new Set<number>();
  readonly #land: Land;
  order?: CityOrder;
  hall: (() => void) | null = null;
  stage = 0;
  constructor(lots: readonly Building[], land: Land) {
    this.lots = lots.toSorted((a, b) => a.y + a.h - b.y - b.h);
    this.shops = lots.filter(shop);
    this.#land = land;
    let left = WEST_GATE.x,
      top = WEST_GATE.y,
      right = left,
      bottom = top;
    for (const l of this.lots) {
      left = Math.min(left, l.x);
      top = Math.min(top, l.y);
      right = Math.max(right, l.x + l.w);
      bottom = Math.max(bottom, l.y + l.h);
      for (const k of new Set([
        block(l.x, l.y),
        block(l.x + l.w, l.y),
        block(l.x, l.y + l.h),
        block(l.x + l.w, l.y + l.h),
      ])) {
        const entries = this.#blocks.get(k) ?? [];
        entries.push(l);
        this.#blocks.set(k, entries);
      }
    }
    this.centre = feet((left + right) / 2, (top + bottom) / 2);
    this.size = { x: right - left, y: bottom - top };
    for (const a of land.stands)
      for (let y = a.y; y < a.y + a.h; y++) for (let x = a.x; x < a.x + a.w; x++) this.#stands.add(x + y * 65536);
  }
  at(x: number, y: number): Building | undefined {
    return this.#blocks.get(block(x, y))?.find((l) => l.stage <= this.stage && inside(l, x, y));
  }
  /** The narrow alleys between rows stay open even after the last foundations are built. */
  lane(x: number, y: number): boolean {
    const g = this.#land.ground(x, y);
    if (g === undefined || (g !== SETTS && g !== PAVEMENT && g !== VERGE && (g & 15) !== 5)) return false;
    return (
      !this.#stands.has(x + y * 65536) &&
      this.#land.site(x, y) === 0 &&
      !this.#blocks.get(block(x, y))?.some((l) => inside(l, x, y)) &&
      !underfoot(x * T + 8, y * T + 8)
    );
  }
  filled(orders: number, at?: Point): void {
    const next = cityStage(orders);
    if (next <= this.stage) return;
    if (at && this.lots.some((l) => l.stage > this.stage && l.stage <= next && inside(l, at.x / T, at.y / T))) return;
    this.stage = next;
  }
  ground(x: number, y: number): string | null {
    const g = this.#land.ground(x, y);
    if (g === undefined || this.#land.site(x, y) !== 0) return "estate";
    if ((g & 15) === 4 || (g & 15) === 7 || (g & 15) === 8 || (g & 15) === 10) return "bank";
    return this.#stands.has(x + y * 65536) ? "wall" : null;
  }
}

/** A building occupies the same tiles inside and out. Its door is a gap in its front wall, never a teleport. */
function roomWall(b: Shop, x: number, y: number, floor: number): boolean {
  return wall(plan(b, floor), x - b.x * T, y - b.y * T, floor > 0);
}
type Action = "talk" | "up" | "down" | "enter" | "leave";
type Prompt = { label: string; action: Action; lot: Shop } | { label: string; action: "hall" | "board" };
const notice = { x: WEST_GATE.x * T + board[0], y: WEST_GATE.y * T + board[1] };
const stepsOfHall = feet(REDWOOD.x, REDWOOD.y - 10);
const hall: Prompt = { label: "Visit Guild hall", action: "hall" };
const read: Prompt = { label: "Read the board", action: "board" };
const quiet: Footing = { step() {}, pullUp() {}, bump() {}, aside() {} };

export class Walk {
  readonly streets: Streets;
  readonly body: Walker;
  readonly solid: Solid;
  readonly visit: Visit = { hat: null, met: new Set(), tune: false, supper: false };
  room: Shop | null = null;
  /** The outside remains in view while the front wall lifts and settles. */
  reveal: Shop | null = null;
  open = 0;
  map = false;
  floor = 0;
  fromFloor = 0;
  landing = 1;
  conversation: Line | null = null;
  caller: (Point & { resident: Errand; spoke: boolean }) | null = null;
  #intent: Prompt | null = null;
  #revision = 0;
  #stairLock = false;
  constructor(streets: Streets, sounds: Footing = quiet, at: Point = WEST_GATE) {
    this.streets = streets;
    const body = (this.body = new Walker(at.x * T, at.y * T, sounds));
    body.way = 3;
    body.land = { ...ALL_LAND };
    this.solid = {
      version: () => this.#revision * 4 + streets.stage,
      at: (x, y) => {
        if (this.floor && this.room && !inside(this.room, x / T, y / T)) return "wall";
        const b = streets.at(x / T, y / T);
        if (!b && underfoot(x, y)) return "trunk";
        if (!b) return streets.ground(Math.floor(x / T), Math.floor(y / T));
        return shop(b) && !roomWall(b, x, y, this.floor) ? null : "wall";
      },
    };
  }
  /** Keep a room steady while there is space to show it. When deliberately zoomed closer,
   * follow only as far as the nearest wall, so the walker is never lost behind a cut edge. */
  focus(w: number, h: number): Point {
    if (this.map) return this.streets.centre;
    const { drawX: x, drawY: y } = this.body;
    const street = y - Math.min(49, h * 0.18);
    const b = this.reveal;
    if (!b) return { x, y: street };
    const t = this.open * this.open * (3 - 2 * this.open);
    const mid = (b.x + b.w / 2) * T,
      centre = (b.y + b.h / 2) * T - 5;
    const dx = Math.max(0, (b.w * T + 24 - w) / 2),
      dy = Math.max(0, (b.h * T + 40 - h) / 2);
    return {
      x: x + (clamp(x, mid - dx, mid + dx) - x) * t,
      y: street + (clamp(y - 11, centre - dy, centre + dy) - street) * t,
    };
  }
  get destination(): string {
    return this.#intent?.action === "enter" && this.body.going ? PLACES[this.#intent.lot.use].name : "";
  }
  get district(): string {
    const { x, y } = this.body.tile;
    const ward = wardAt(x, y);
    const w = WARDS[ward];
    if (this.room) return PLACES[this.room.use].name;
    if (!w || (REDWOOD.x + w.x - x) ** 2 + (REDWOOD.y + w.y - y) ** 2 > 180 ** 2) return "Open country";
    return w.name;
  }
  get nearby(): Shop | null {
    const { x, y } = this.body;
    return (
      this.streets.shops.find((l) => {
        const p = threshold(l);
        return Math.abs(p.x - x) < (l.w * T) / 2 && Math.abs(y - p.y) < T * 5.5;
      }) ?? null
    );
  }
  get prompt(): Prompt | null {
    const { x, y } = this.body;
    if (this.conversation) return null;
    if (!this.room) {
      if (distance(x - stepsOfHall.x, y - stepsOfHall.y) < 63) return hall;
      if (distance(x - notice.x, y - notice.y) < 26) return read;
    }
    const lot = this.room ?? this.nearby;
    if (!lot) return null;
    const d = threshold(lot),
      s = stairs(lot);
    const at = PLACES[lot.use];
    if (!this.room) return { action: "enter", label: `Enter ${at.name}`, lot };
    if (distance(s.x - x, s.y - y) < 44) {
      if (this.floor === lot.floors - 1 || (this.floor && y > s.y + 11))
        return { action: "down", label: "Downstairs", lot };
      return { action: "up", label: "Upstairs", lot };
    }
    if (!this.floor && distance(d.x - x, d.y - y) < 19) return { action: "leave", label: "Back outside", lot };
    return {
      action: "talk",
      label: `Talk to ${this.floor === 2 ? (lot.use === "inn" ? "Bea" : lot.use === "clock" ? "Sol" : "Una") : this.floor ? at.guest : at.host}`,
      lot,
    };
  }
  steer(dx: number, dy: number): void {
    if (dx || dy) {
      this.caller = null;
      this.#intent = null;
      this.conversation = null;
    }
    this.body.steer(dx, dy);
  }
  stop(): void {
    this.caller = null;
    this.#intent = null;
    this.body.halt();
  }
  go(p: Point): void {
    this.caller = null;
    this.#intent = null;
    this.conversation = null;
    this.body.goTo(this.solid, p.x, p.y);
  }
  hail(resident: Errand, x: number, y: number): void {
    this.go({ x, y });
    this.caller = { resident, x, y, spoke: false };
  }
  toHall(): void {
    this.act(hall);
  }
  follow(): void {
    const place = this.conversation?.place;
    const lot = this.streets.shops.find((s) => s.use === place);
    if (lot) this.act({ action: "enter", lot, label: "" });
  }
  /** A tap on a shop, a person or the stairs walks the rest of the way first. */
  tap(x: number, y: number): void {
    if (this.conversation) {
      this.conversation = null;
      return;
    }
    const b = this.room;
    if (b) {
      const h = hostAt(b, this.floor),
        s = stairs(b);
      if (distance(x - h.x, y + 8 - h.y) < 25 || (!this.floor && Math.abs(x - h.x) < 37 && Math.abs(y - h.y) < 26))
        return this.act({ action: "talk", lot: b, label: "" });
      if (Math.abs(x - s.x) < 18 && Math.abs(y - s.y) < 33)
        return this.act({
          action: this.floor && (this.floor === b.floors - 1 || y > s.y) ? "down" : "up",
          lot: b,
          label: "",
        });
      if (y >= (b.y + b.h) * T - 10 && !this.floor) return this.act({ action: "leave", lot: b, label: "" });
    } else {
      if (Math.abs(x - notice.x) < 15 && Math.abs(y - notice.y + 10) < 16) return this.act(read);
      if (Math.abs(x - stepsOfHall.x) < 33 && y <= stepsOfHall.y && y > stepsOfHall.y - 84) return this.act(hall);
      const lot = this.streets.shops.find((l) => inside(l, x / T, y / T));
      if (lot) return this.act({ action: "enter", lot, label: "" });
    }
    this.go({ x, y });
  }
  act(intent = this.prompt): void {
    if (!intent) return;
    if (!("lot" in intent)) {
      this.go(intent.action === "hall" ? stepsOfHall : { x: notice.x, y: notice.y + 12 });
      this.#intent = intent;
      return;
    }
    const { action, lot } = intent;
    const d = threshold(lot),
      h = hostAt(lot, this.floor),
      s = stairs(lot);
    const target =
      action === "talk"
        ? { x: h.x, y: h.y + 33 }
        : action === "up" || action === "down"
          ? s
          : { x: d.x, y: d.y + (action === "leave" ? 30 : -30) };
    this.go(target);
    this.#intent = intent;
  }
  #takeStairs(by: 1 | -1): void {
    if (!this.room || this.floor + by < 0 || this.floor + by >= this.room.floors) return;
    this.#stairLock = true;
    this.stop();
    this.fromFloor = this.floor;
    this.floor += by;
    this.landing = 0;
    this.#revision++;
    const s = stairs(this.room);
    this.body.put(s.x, s.y + 14);
    this.body.way = 0;
  }
  step(dt: number): void {
    const b = this.body;
    sliceBegins();
    b.step(dt, this.solid);
    const caller = this.caller;
    if (caller && !caller.spoke && !this.conversation) {
      if (distance(b.x - caller.x, b.y - caller.y) < 21) {
        caller.spoke = true;
        b.halt();
        b.way = Math.abs(b.x - caller.x) > Math.abs(b.y - caller.y) ? (b.x > caller.x ? 1 : 2) : b.y > caller.y ? 3 : 0;
        this.conversation = passing(caller.resident.who, this.visit);
      } else if (!b.going) this.caller = null;
    }
    if (caller?.spoke && !this.conversation) this.caller = null;
    const l = this.streets.at(b.x / T, b.y / T);
    this.room = l && shop(l) ? l : null;
    if (this.room) this.reveal = this.room;
    this.open = clamp(this.open + (this.room ? 1 : -1) * dt * 5, 0, 1);
    if (!this.open) this.reveal = null;
    this.landing = Math.min(1, this.landing + dt * 4);
    if (!this.room) {
      if (!b.going && this.#intent) {
        const { action } = this.#intent;
        this.#intent = null;
        if (action === "board" && distance(b.x - notice.x, b.y - notice.y) < 27) {
          b.way = 3;
          this.conversation = cityBoard(this.streets.order);
        } else if (action === "hall" && distance(b.x - stepsOfHall.x, b.y - stepsOfHall.y) < 25) {
          b.way = 3;
          if (this.streets.hall) this.streets.hall();
          else this.conversation = cityBoard(this.streets.order, true);
        }
      }
      return;
    }
    const s = stairs(this.room);
    const onStairs = Math.abs(b.x - s.x) < 15;
    if (!onStairs || b.y > s.y + 32) this.#stairLock = false;
    const intent = this.#intent;
    if (intent && "lot" in intent && this.room === intent.lot && !b.going) {
      this.#intent = null;
      if (intent.action === "talk") {
        const at = hostAt(this.room, this.floor);
        if (distance(b.x - at.x, b.y - at.y) < 48) {
          b.way = 3;
          this.conversation = meet(this.visit, this.room.use, this.floor, this.streets.stage);
        }
      } else if (onStairs && Math.abs(b.y - s.y) < 16 && (intent.action === "up" || intent.action === "down"))
        this.#takeStairs(intent.action === "up" ? 1 : -1);
    } else if (!intent && onStairs && !this.#stairLock && this.landing === 1) {
      if (b.y < s.y - 12 && b.way === 3) this.#takeStairs(this.floor + 1 === this.room.floors ? -1 : 1);
      else if (this.floor && b.y > s.y + 15 && b.y < s.y + 24 && b.way === 0) this.#takeStairs(-1);
    }
  }
}
