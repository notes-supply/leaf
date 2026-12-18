import { clamp, type StreetInput } from "@sequoia-leaf/core";
import {
  addresses,
  type Bench,
  benches as teachers,
  frontOf,
  isStore,
  type Store,
  workshop,
} from "@sequoia-leaf/core/places.ts";
import { type Solid, TILE_PX as T } from "@sequoia-leaf/factory";
import { patterns, startingGear } from "@sequoia-leaf/factory/field.ts";
import { type Point, type Rect, type Stand, type Town, type World } from "@sequoia-leaf/world";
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
import { BAY, Drive, facing, garage, type Key, mechanic, type Motor, type Parking } from "./buggy.ts";
import { type FieldState, rolling } from "./combat.ts";
import { type Errand, Pauses } from "./errands.ts";
import { atGarage, type Workshop } from "./garage.ts";
import { benches, board, signOffset, underfoot, well } from "./green.ts";
import {
  atWork,
  barrows,
  cityBoard,
  type CityOrder,
  directions,
  hostName,
  type Line,
  localOrder,
  meet,
  passing,
  PLACES,
  tradeSign,
  type Visit,
  wellEcho,
} from "./neighbours.ts";
import { along, plan, wall } from "./plan.ts";
import { type Clearing, enterClearing, type Gate, trailWords } from "./range.ts";
import type { Visitor } from "./report.ts";
import { boxesAt } from "./squares.ts";
import { type Stop, STOPS } from "./stops.ts";
import { safeWay, Trails } from "./trails.ts";

export const trailTo = {
  city: -1,
  car: -2,
  ...(Object.fromEntries(teachers.map((t) => [t.id, t.trail])) as Record<Bench, number>),
};
export const shopTrail = (store: Store) => PLACES[store].guide?.trail ?? -1000 - PLACES[store].order;
const destinations = new Map<number, Store | typeof workshop.id>([
  ...addresses.map((s) => [shopTrail(s.id), s.id] as const),
  ...teachers.map((t) => [t.trail, t.place] as const),
]);
export interface Land {
  readonly ground: (x: number, y: number) => number | undefined;
  readonly site: (x: number, y: number) => number | undefined;
  readonly stands: readonly Stand[];
  readonly towns?: readonly Town[];
  readonly world?: World;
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
  readonly pauses = new Pauses();
  readonly trails: Trails | null;
  places: readonly Clearing[] = [];
  mark(places: readonly Clearing[]): void {
    this.places = places;
    for (let i = this.signs.length - 1; i >= 0; i--) if (this.signs[i]?.action === "trail") this.signs.splice(i, 1);
    for (const p of places)
      this.signs.push({
        ...p.post,
        action: "trail",
        place: p,
        label: "Read the " + p.name.replace(/^The /, "") + " sign",
      });
  }
  readonly residents = new Map<number, { home: Rect & { stage: number }; resident: Errand }>();
  readonly lots: readonly Building[];
  readonly shops: readonly Shop[];
  readonly centre: Point;
  readonly size: Point;
  readonly #blocks = new Map<number, Building[]>();
  readonly #stands = new Set<number>();
  readonly #land: Land;
  readonly occupied = new Set<Point>();
  readonly traders: Trader[] = [];
  readonly signs: Landmark[] = [
    { ...notice, label: "Read the signpost", action: "signpost" },
    { x: WEST_GATE.x * T + well[0], y: WEST_GATE.y * T + well[1], label: "Listen at the well", action: "well" },
  ];
  counter: ((id: number) => void) | null = null;
  letter: ((id: number, box: string) => void) | null = null;
  destination: number | null = null;
  boards: readonly CityOrder[] = [];
  order?: CityOrder;
  hall: (() => void) | null = null;
  stage = 0;
  constructor(lots: readonly Building[], land: Land) {
    this.lots = lots.toSorted((a, b) => a.y + a.h - b.y - b.h);
    this.shops = lots.filter(shop);
    this.#land = land;
    this.trails = land.world ? new Trails(land.world) : null;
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
    if (lots.some((l) => frontOf(l.use).bay)) this.traders.push(workbench);
    for (const [x, y] of benches) this.signs.push(seatAt(WEST_GATE.x * T + x, WEST_GATE.y * T + y));
    for (const town of land.towns ?? [])
      for (const box of boxesAt(town)) {
        this.signs.push({
          ...feet(box.x, box.y),
          action: "post",
          box: box.name,
          label: "Read the " + box.name + " box",
          town,
        });
      }
    for (const a of land.stands) {
      // A walker can pass under a crown or through low ferns.
      if (a.kind === "grove") {
        this.#stands.add(Math.floor(a.x + a.w / 2) + Math.floor(a.y + a.h - 0.25) * 65536);
        continue;
      }
      if (a.kind === "stock" && a.look >= 6) continue;
      // The public square lays stalls between tiles. Use their painted feet, including the offset.
      for (let y = Math.round(a.y); y < Math.round(a.y) + a.h; y++)
        for (let x = Math.round(a.x); x < Math.round(a.x) + a.w; x++) this.#stands.add(x + y * 65536);
      const foot = feet(a.x + a.w / 2, a.y + a.h);
      const green = distance(foot.x - REDWOOD.x * T, foot.y - REDWOOD.y * T) < 550;
      if (a.kind === "workplace") {
        const stop = STOPS[a.look];
        if (stop)
          this.traders.push({
            ...foot,
            stop,
            town: a.look + 1,
            action: "work",
            who: stop.hand,
            label: "Talk to " + stop.hand,
          });
      } else if (a.kind === "pavilion") {
        const seller = barrows[a.look];
        if (seller)
          this.traders.push({ ...foot, action: "stall", seller, who: seller.who, label: "Talk to " + seller.who });
      } else if (a.kind === "bench") this.signs.push(seatAt(foot.x, foot.y));
      else if (a.kind === "well") this.signs.push({ ...foot, action: "well", label: "Listen at the well" });
      else if (a.kind === "sign" || a.kind === "board") {
        const town = land.towns?.find(
          ({ square: q }) => Math.abs(a.x - q.x - q.w / 2) < 25 && Math.abs(a.y - q.y - q.h / 2) < 25,
        );
        if (green) this.signs.push({ ...foot, action: "board", label: "Read the notice board" });
        else if (town) this.signs.push({ ...foot, action: "road", town, label: "Read the " + town.name + " board" });
      }
    }
  }
  site(id: number) {
    return this.#land.world?.sites[id];
  }
  get towns(): readonly Town[] {
    return this.#land.towns ?? [];
  }
  get furniture(): readonly Stand[] {
    return this.#land.stands;
  }
  at(x: number, y: number): Building | undefined {
    return this.#blocks.get(block(x, y))?.find((l) => l.stage <= this.stage && inside(l, x, y));
  }
  /** The narrow alleys between rows stay open even after the last foundations are built. */
  clear(x: number, y: number): boolean {
    return (
      !this.#stands.has(x + y * 65536) &&
      !this.#blocks.get(block(x, y))?.some((l) => inside(l, x, y)) &&
      !underfoot(x * T + 8, y * T + 8)
    );
  }
  lane(x: number, y: number): boolean {
    const g = this.#land.ground(x, y);
    if (g === undefined || (g !== SETTS && g !== PAVEMENT && g !== VERGE && (g & 15) !== 5)) return false;
    return this.#land.site(x, y) === 0 && this.clear(x, y);
  }
  /** Even after yielding the temporary paving survey, keep the full residential
   * frontage, alley and gardens of every stage under the protection of the city. */
  residential(x: number, y: number): boolean {
    for (const i of [x - 10, x + 10])
      for (const j of [y - 10, y + 10]) {
        if (
          this.#blocks
            .get(block(i, j))
            ?.some((l) => x >= l.x - 10 && x < l.x + l.w + 10 && y >= l.y - 10 && y < l.y + l.h + 10)
        )
          return true;
      }
    return false;
  }
  /** Public, unbuilt land only. A future building also reserves its ground. */
  wild(x: number, y: number): boolean {
    const g = this.#land.ground(x, y);
    return (
      g !== undefined &&
      g !== SETTS &&
      g !== PAVEMENT &&
      g !== VERGE &&
      (g & 15) !== 5 &&
      (g & 15) !== 12 &&
      !this.ground(x, y) &&
      this.clear(x, y)
    );
  }
  /** Trunks stay in the surrounding woods. The whole floor needs room to roll,
   * including the shoulders of the clearing next to a future house. */
  meadow(x: number, y: number): boolean {
    const tile = this.#land.ground(x, y);
    return tile !== undefined && (tile & 15) !== 1 && (tile & 15) < 11 && this.wild(x, y) && !this.residential(x, y);
  }
  /** A tyre cannot cross a shop threshold, water or a private gate. */
  tyre(x: number, y: number): boolean {
    const i = Math.floor(x / T),
      j = Math.floor(y / T);
    return !this.ground(i, j) && !this.at(i, j) && !underfoot(x, y);
  }
  surface(x: number, y: number): number {
    const terrain = (this.#land.ground(Math.floor(x / T), Math.floor(y / T)) ?? 0) & 15;
    if (terrain === 5) return 2;
    return terrain === 6 || terrain === 9 ? 0 : 1;
  }
  growingUnder(at: Point, orders: number, margin = 0): boolean {
    const next = cityStage(orders);
    return (
      next > this.stage &&
      this.lots.some(
        (l) =>
          l.stage > this.stage &&
          l.stage <= next &&
          at.x + margin >= l.x * T &&
          at.x - margin < (l.x + l.w) * T &&
          at.y + margin >= l.y * T &&
          at.y - margin < (l.y + l.h) * T,
      )
    );
  }
  filled(orders: number, at?: Point): void {
    const next = cityStage(orders);
    if (next <= this.stage) return;
    if (at && this.growingUnder(at, orders)) return;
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
type Action = "talk" | "up" | "down" | "enter" | "leave" | "read";
type Trader = Point & { label: string; who: string } & (
    | { action: "work"; town: number; stop: Stop }
    | { action: "garage" }
    | { action: "stall"; seller: (typeof barrows)[number] }
  );
type Landmark =
  | Trader
  | (Point & { label: string } & (
        | { action: "hall" | "board" | "signpost" | "well" | "sit" | "ride" | "park" }
        | { action: "road"; town: Town }
        | { action: "trail"; place: Clearing }
        | { action: "post"; box: string; town: Town }
      ));
const workbench: Trader = { ...BAY, action: "garage", who: mechanic, label: "Talk to " + mechanic };
const ignition = (car: Motor): Landmark => ({
  x: car.x,
  y: car.y,
  action: "ride",
  label: "Drive " + patterns[car.model].name,
});
const seatAt = (x: number, y: number): Landmark => ({ x, y, label: "Sit down", action: "sit" });
export type Prompt = { label: string; action: Action; lot: Shop } | Landmark;
const notice = { x: WEST_GATE.x * T + board[0], y: WEST_GATE.y * T + board[1] };
export const stepsOfHall = feet(REDWOOD.x, REDWOOD.y - 10);
const hall: Landmark = { ...stepsOfHall, label: "Visit Guild hall", action: "hall" };
const hangingX = (lot: Shop) => lot.x * T + signOffset(lot);
const shopSign = (lot: Shop): Prompt => ({ action: "read", lot, label: "Read the sign at " + PLACES[lot.use].name });
const entrance = (lot: Shop): Prompt => ({ action: "enter", lot, label: "Enter " + PLACES[lot.use].name });
/** Position of the use prompt over the actual street object, in country pixels. */
export function above(prompt: Prompt): Point {
  if ("lot" in prompt) {
    const d = threshold(prompt.lot);
    return { x: prompt.action === "read" ? hangingX(prompt.lot) : d.x, y: d.y - 44 };
  }
  return { x: prompt.x, y: prompt.y - (prompt.action === "hall" ? 77 : 34) };
}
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
  seat: Point | null = null;
  readonly keys: Key[] = [];
  car: Motor | null = null;
  parked: readonly Parking[] = [];
  readonly drive = new Drive();
  workshop: Workshop | null = null;
  caller: (Point & { resident: Errand; spoke: boolean }) | null = null;
  /** The live page predicts the walk, but only a server step can answer a visitor. */
  others: readonly Visitor[] = [];
  gates: readonly Gate[] = [];
  book = startingGear();
  field: FieldState | null = null;
  connecting = false;
  send: ((input: StreetInput) => boolean) | null = null;
  clock: (() => number) | null = null;
  enterHall: (() => void) | null = null;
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
    const { drawX: x, drawY: y } = this.body;
    if (this.car?.driving) {
      const look = this.car.speed * 0.24;
      return {
        x: x + Math.cos(this.car.angle) * clamp(look, -w * 0.22, w * 0.22),
        y: y - 9 + Math.sin(this.car.angle) * clamp(look, -h * 0.23, h * 0.23),
      };
    }
    const street = y - Math.min(49, h * 0.18);
    const b = this.reveal;
    const motion = this.field?.self.motion;
    if (!b && motion?.kind === "roll" && this.clock) {
      const { dx, dy } = rolling(motion, this.clock() * 1000);
      return { x: x + dx, y: street + dy };
    }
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
    const goal = this.body.goingTo;
    if (!goal) return "";
    if (this.#intent?.action === "enter") return PLACES[this.#intent.lot.use].name;
    if (this.#intent?.action === "garage") return garage;
    const here = (p: Point) => Math.abs(p.x - goal.x) < 1 && Math.abs(p.y - goal.y) < 1;
    return this.streets.places.find((p) => here(p.post))?.name ?? this.gates.find(here)?.name ?? "";
  }
  get roadside(): Stop | undefined {
    const { x, y } = this.body;
    for (const t of this.streets.traders)
      if (t.action === "work" && Math.abs(x - t.x) < 32 * T && Math.abs(y - t.y) < 32 * T) return t.stop;
    return undefined;
  }
  get district(): string {
    const { x, y } = this.body.tile;
    const ward = wardAt(x, y);
    const w = WARDS[ward];
    if (this.room) return PLACES[this.room.use].name;
    const stop = this.roadside;
    if (stop) return stop.name + " " + stop.trade;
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
      if (this.car?.driving) return { x, y, action: "park", label: this.drive.parking ? "Braking…" : "Park" };
      if (this.seat) return { ...this.seat, label: "Stand up", action: "sit" };
      if (distance(x - stepsOfHall.x, y - stepsOfHall.y) < 63) return hall;
      let best: Landmark | null = null,
        range = 29;
      if (this.car) {
        const d = distance(x - this.car.x, y - this.car.y);
        if (d < range) {
          best = ignition(this.car);
          range = d;
        }
      }
      for (const row of [this.streets.signs, this.streets.traders])
        for (const p of row) {
          const d = distance(x - p.x, y - p.y);
          if (d < range) {
            best = p;
            range = d;
          }
        }
      if (best?.action === "ride") {
        const lot = this.nearby;
        if (lot) {
          const door = threshold(lot);
          if (distance(door.x - x, door.y - y) < range) return entrance(lot);
        }
      }
      if (best) return best;
      const front = this.streets.shops.find(
        (s) => Math.abs(x - hangingX(s)) < 21 && Math.abs(y - (s.y + s.h) * T) < 27,
      );
      if (front) return shopSign(front);
    }
    const lot = this.room ?? this.nearby;
    if (!lot) return null;
    const d = threshold(lot),
      s = stairs(lot);
    if (!this.room) return entrance(lot);
    if (distance(s.x - x, s.y - y) < 44) {
      if (this.floor === lot.floors - 1 || (this.floor && y > s.y + 11))
        return { action: "down", label: "Downstairs", lot };
      return { action: "up", label: "Upstairs", lot };
    }
    if (!this.floor && distance(d.x - x, d.y - y) < 19) return { action: "leave", label: "Back outside", lot };
    return {
      action: "talk",
      label: "Talk to " + hostName(lot.use, this.floor),
      lot,
    };
  }
  /** The wire contains presses and destinations. Both ends resolve them against the same street. */
  input(input: StreetInput, now = this.clock?.() ?? 0, ago = 0): void {
    if (this.send && !this.send(input)) return;
    if (input.kind === "track" || input.kind === "gate") {
      if (this.car?.driving || this.floor) return;
      if (input.kind === "gate") {
        const gate = this.gates.find((g) => g.site === input.index);
        if (gate) this.go(gate);
        return;
      }
      if (input.index === trailTo.city) return this.go(feet(WEST_GATE.x, WEST_GATE.y));
      if (input.index === trailTo.car) {
        if (this.car) this.act(ignition(this.car));
        return;
      }
      const place = destinations.get(input.index);
      if (place) {
        if (isStore(place)) this.follow(place);
        else if (this.streets.traders.includes(workbench)) this.act(workbench);
        return;
      }
      const dest = this.streets.places[input.index];
      if (dest) this.go(dest.post);
      return;
    }
    if (
      input.kind === "strike" ||
      input.kind === "dodge" ||
      input.kind === "lesson" ||
      input.kind === "wear" ||
      input.kind === "challenge" ||
      input.kind === "depart" ||
      input.kind === "closet"
    )
      return;
    const line = this.conversation;
    if (this.car?.driving) {
      switch (input.kind) {
        case "wheel":
          return this.drive.keys(input.x, input.y);
        case "steer":
          return this.drive.aim(input.x, input.y);
        case "tap":
          if (distance(this.car.x - input.x, this.car.y - input.y) < 18) return this.drive.park();
          return this.drive.to({ x: input.x, y: input.y });
        case "use":
          return this.drive.park();
        case "stop":
          return this.stop();
        case "begin":
        case "end":
        case "route":
        case "close":
        case "reply":
        case "hail":
        case "hall":
          return;
      }
    }
    switch (input.kind) {
      case "begin":
      case "end":
      case "wheel":
        return;
      case "steer":
        return this.steer(input.x, input.y, ago);
      case "tap":
        return this.tap(input.x, input.y);
      case "use":
        return this.act();
      case "stop":
        this.stop();
        this.conversation = null;
        return;
      case "close":
        this.conversation = null;
        return;
      case "hall":
        if (line?.hall) this.toHall();
        return;
      case "route": {
        if (line?.trail !== undefined && input.index === 0) {
          const c = this.streets.places[line.trail];
          if (c) this.go(enterClearing(c));
          return;
        }
        if (line?.ride && this.car && input.index === 0) return this.act(ignition(this.car));
        if (line?.garage && input.index === line.routes?.length) return this.act(workbench);
        const to = line?.routes?.[input.index] ?? (input.index === 0 ? line?.place : undefined);
        if (to) this.follow(to);
        return;
      }
      case "reply": {
        if (this.send) return;
        const answer = line?.replies?.[input.index];
        if (answer) this.conversation = answer[1]();
        return;
      }
      case "hail": {
        const path = this.streets.residents.get(input.index);
        if (!path || this.room || path.home.stage > this.streets.stage) return;
        const { pauses } = this.streets;
        const p = path.resident.pose(now, pauses.by.get(input.index));
        if (distance(p.x - this.body.x, p.y - this.body.y) > 128 * T) return;
        if (!this.send) pauses.hold(input.index, now);
        this.hail(path.resident, p.x, p.y);
        return;
      }
    }
  }
  /** Return to Leaf's confirmed footing when joining, changing floor or finishing a prediction. */
  place(at: Point, floor: number): void {
    const lot = this.streets.at(at.x / T, at.y / T);
    this.room = lot && shop(lot) ? lot : null;
    if (this.room) this.reveal = this.room;
    if (floor !== this.floor) {
      this.fromFloor = this.floor;
      this.floor = floor;
      this.landing = 0;
      this.#stairLock = true;
      this.#revision++;
    }
    this.#intent = null;
    this.body.put(at.x, at.y);
  }
  #rise(): void {
    if (this.seat) this.streets.occupied.delete(this.seat);
    this.seat = null;
  }
  steer(dx: number, dy: number, ago = 0): void {
    if (dx || dy) {
      this.#rise();
      this.caller = null;
      this.#intent = null;
      this.conversation = null;
    }
    this.body.steer(dx, dy, ago);
  }
  stop(): void {
    this.drive.clear();
    if (this.car?.driving) {
      this.car.speed = 0;
      this.car.turn = 0;
    }
    this.#rise();
    this.caller = null;
    this.#intent = null;
    this.body.halt();
  }
  go(p: Point): void {
    this.#rise();
    this.caller = null;
    this.#intent = null;
    this.conversation = null;
    if (this.body.steered) this.body.steer(0, 0);
    const path = safeWay(this.solid, this.streets.places, this.body, p);
    const stops = this.streets.trails?.way(this.body, p) ?? [p];
    this.body.goAlong(path, stops, this.streets.trails ? 12000 : 3000);
  }
  hail(resident: Errand, x: number, y: number): void {
    this.go({ x, y });
    this.caller = { resident, x, y, spoke: false };
  }
  toHall(): void {
    this.act(hall);
  }
  follow(place = this.conversation?.place): void {
    const lot = this.streets.shops.find((s) => s.use === place);
    if (lot) this.act(entrance(lot));
  }
  /** Hover, keyboard and touch describe the same action. Getting there is part of the action. */
  hit(x: number, y: number): Prompt | null {
    if (this.conversation) return null;
    const b = this.room;
    if (b) {
      const h = hostAt(b, this.floor),
        s = stairs(b);
      if (distance(x - h.x, y + 8 - h.y) < 25 || (!this.floor && Math.abs(x - h.x) < 37 && Math.abs(y - h.y) < 26))
        return { action: "talk", lot: b, label: "Talk to " + hostName(b.use, this.floor) };
      if (Math.abs(x - s.x) < 18 && Math.abs(y - s.y) < 33) {
        const down = this.floor && (this.floor === b.floors - 1 || y > s.y);
        return { action: down ? "down" : "up", lot: b, label: down ? "Downstairs" : "Upstairs" };
      }
      if (y >= (b.y + b.h) * T - 10 && !this.floor) return { action: "leave", lot: b, label: "Back outside" };
    } else {
      if (this.car) {
        const over = Math.abs(x - this.car.x) < 21 && y > this.car.y - 23 && y < this.car.y + 12;
        if (this.car.driving) return over ? this.prompt : null;
        if (over) return ignition(this.car);
      }
      const sign = this.streets.signs.find(
        (p) => Math.abs(x - p.x) < 16 && y > p.y - (p.action === "sit" ? 14 : 31) && y < p.y + 4,
      );
      if (sign) {
        if (sign.action === "sit" && this.seat && sign.x === this.seat.x && sign.y === this.seat.y)
          return { ...sign, label: "Stand up", action: "sit" };
        return sign;
      }
      const trader = this.streets.traders.find(
        (p) =>
          y < p.y + 9 &&
          (p.action === "work"
            ? Math.abs(x - p.x) < 56 && y > p.y - 104
            : p.action === "garage"
              ? Math.abs(x - p.x) < 48 && y > p.y - 76
              : Math.abs(x - p.x) < 32 && y > p.y - 62),
      );
      if (trader) return trader;
      if (Math.abs(x - stepsOfHall.x) < 33 && y <= stepsOfHall.y && y > stepsOfHall.y - 84) return hall;
      // The hanging boards project past the masonry. All ages keep them by the left window.
      const front = this.streets.shops.find(
        (l) => Math.abs(x - hangingX(l)) < 14 && Math.abs(y - (l.y + l.h) * T + 27) < 13,
      );
      if (front) return shopSign(front);
      const lot = this.streets.shops.find((l) => inside(l, x / T, y / T));
      if (lot) return entrance(lot);
    }
    return null;
  }
  tap(x: number, y: number): void {
    if (this.conversation) {
      this.conversation = null;
      return;
    }
    const action = this.hit(x, y);
    if (action) this.act(action);
    else this.go({ x, y });
  }
  act(intent = this.prompt): void {
    if (!intent) return;
    if (intent.action === "sit" && this.seat && this.seat.x === intent.x && this.seat.y === intent.y)
      return this.#rise();
    if (!("lot" in intent)) {
      this.go({ x: intent.x, y: intent.y + (intent.action === "hall" || intent.action === "ride" ? 0 : 13) });
      this.#intent = intent;
      return;
    }
    const { action, lot } = intent;
    const d = threshold(lot),
      h = hostAt(lot, this.floor),
      s = stairs(lot);
    const target =
      action === "read"
        ? { x: hangingX(lot), y: d.y + 12 }
        : action === "talk"
          ? { x: h.x, y: h.y + 33 }
          : action === "up" || action === "down"
            ? s
            : { x: d.x, y: d.y + (action === "leave" ? 30 : -30) };
    this.go(target);
    this.#intent = intent;
  }
  #takeStairs(by: 1 | -1): void {
    if (this.send || !this.room || this.floor + by < 0 || this.floor + by >= this.room.floors) return;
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
  #dx = 0;
  #dy = 0;
  /** Correct the actual axle immediately. Bleed small corrections out of the picture over a few frames. */
  confirm(car: Motor, lag: number): void {
    const { drawX, drawY } = this.body;
    const began = !!this.car?.driving;
    if (!began) this.stop();
    this.car = car;
    this.#dx = this.#dy = 0;
    this.#ride(car, lag);
    if (began && distance(drawX - car.x, drawY - car.y) < 54) {
      this.#dx = drawX - car.x;
      this.#dy = drawY - car.y;
    }
  }
  #ride(car: Motor, dt: number): void {
    this.drive.step(car, this.streets, dt);
    const b = this.body;
    b.put(car.x, car.y);
    b.drawX += this.#dx *= Math.exp(-dt * 17);
    b.drawY += this.#dy *= Math.exp(-dt * 17);
    b.way = facing(car.angle);
    if (this.send || !this.drive.parking || car.speed) return;
    // Leave on a clear side of the buggy, never across a wall. The centre is always clear.
    for (const by of [Math.PI / 2, -Math.PI / 2, Math.PI, 0]) {
      const x = car.x + Math.cos(car.angle + by) * 21,
        y = car.y + Math.sin(car.angle + by) * 21;
      if (this.streets.tyre(x, y) && this.streets.tyre((car.x + x) / 2, (car.y + y) / 2)) {
        b.put(x, y);
        break;
      }
    }
    car.driving = false;
    this.drive.clear();
    b.way = 0;
  }
  step(dt: number, share = false): void {
    const b = this.body;
    if (this.car?.driving) return this.#ride(this.car, dt);
    if (!share) sliceBegins();
    b.step(dt, this.solid);
    const caller = this.caller;
    if (caller && !caller.spoke && !this.conversation) {
      if (distance(b.x - caller.x, b.y - caller.y) < 21) {
        caller.spoke = true;
        b.halt();
        b.way = Math.abs(b.x - caller.x) > Math.abs(b.y - caller.y) ? (b.x > caller.x ? 1 : 2) : b.y > caller.y ? 3 : 0;
        if (!this.send) this.conversation = passing(caller.resident.who, this.visit);
      } else if (!b.going) this.caller = null;
    }
    if (caller?.spoke && !this.conversation) this.caller = null;
    const l = this.streets.at(b.x / T, b.y / T);
    const room = l && shop(l) ? l : null;
    if (this.room !== room) this.others = [];
    this.room = room;
    if (this.room) this.reveal = this.room;
    this.open = clamp(this.open + (this.room ? 1 : -1) * dt * 5, 0, 1);
    if (!this.open) this.reveal = null;
    this.landing = Math.min(1, this.landing + dt * 4);
    if (!this.room) {
      if (!b.going && this.#intent) {
        const intent = this.#intent;
        this.#intent = null;
        if (this.send) return;
        if ("lot" in intent) {
          if (intent.action === "read" && distance(b.x - hangingX(intent.lot), b.y - threshold(intent.lot).y) < 33) {
            b.way = 3;
            this.conversation = tradeSign(intent.lot.use);
          }
        } else if (distance(b.x - intent.x, b.y - intent.y) < 29) {
          b.way = 3;
          switch (intent.action) {
            case "hall":
              if (this.streets.hall) this.streets.hall();
              else {
                this.conversation = cityBoard(this.streets.order, true);
                this.enterHall?.();
              }
              break;
            case "trail": {
              const p = intent.place;
              this.conversation = { who: p.name, object: true, text: trailWords(p), trail: p.id };
              break;
            }
            case "board":
              this.conversation = cityBoard(this.streets.order);
              break;
            case "well":
              this.conversation = wellEcho(this.visit);
              break;
            case "signpost":
              this.conversation = directions(this.streets.order);
              break;
            case "sit":
              if (this.streets.occupied.has(intent)) {
                this.conversation = { who: "Bench", object: true, text: "Someone’s sitting here." };
              } else {
                this.streets.occupied.add(intent);
                this.seat = intent;
                b.way = 0;
              }
              break;
            case "park":
              break;
            case "ride":
              if (this.car && distance(b.x - this.car.x, b.y - this.car.y) < 29) {
                this.stop();
                this.car.driving = true;
                b.put(this.car.x, this.car.y);
                b.way = facing(this.car.angle);
              }
              break;
            case "garage":
              this.conversation = atGarage(this);
              break;
            case "work":
              this.conversation = atWork(intent.stop, intent.town, this.streets.boards[intent.town]);
              break;
            case "stall":
              this.conversation = intent.seller;
              break;
            case "post":
              this.conversation = {
                who: intent.box + " box",
                box: intent.box,
                object: true,
                text:
                  "Crab Post, " +
                  intent.town.name +
                  ". Match the seal on your letter to the box. Check the post counter for today’s passengers.",
                counter: intent.town.id,
              };
              break;
            case "road":
              this.conversation = {
                ...localOrder(intent.town.name, this.streets.boards[intent.town.id], intent.town.id),
                hall: true,
              };
              break;
          }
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
          if (!this.send) this.conversation = meet(this.visit, this.room.use, this.floor, this.streets.stage);
        }
      } else if (onStairs && Math.abs(b.y - s.y) < 16 && (intent.action === "up" || intent.action === "down"))
        this.#takeStairs(intent.action === "up" ? 1 : -1);
    } else if (!intent && onStairs && !this.#stairLock && this.landing === 1) {
      if (b.y < s.y - 12 && b.way === 3) this.#takeStairs(this.floor + 1 === this.room.floors ? -1 : 1);
      else if (this.floor && b.y > s.y + 15 && b.y < s.y + 24 && b.way === 0) this.#takeStairs(-1);
    }
  }
}
