import { clamp, type StreetInput } from "@sequoia-leaf/core";
import { type Bench, benches as teachers } from "@sequoia-leaf/core/places.ts";
import { type Solid, TILE_PX as T } from "@sequoia-leaf/factory";
import { startingGear } from "@sequoia-leaf/factory/field.ts";
import { type Point, type Rect, SIZE, type Stand, type Town, type World } from "@sequoia-leaf/world";
import {
  type Building,
  cityStage,
  PAVEMENT,
  paveTown,
  REDWOOD,
  SETTS,
  type Shop,
  shop,
  townLots,
  VERGE,
  wardAt,
  WARDS,
  WEST_GATE,
} from "@sequoia-leaf/world/city";

import { ALL_LAND, sliceBegins } from "../figure/asking.ts";
import type { Footing } from "../figure/figure.ts";
import { Walker } from "../figure/walker.ts";
import { Drive, facing, type Key, type Motor, type Parking } from "./buggy.ts";
import { type FieldState, rolling } from "./combat.ts";
import type { Crossing } from "./crossings.ts";
import { type Errand, Pauses } from "./errands.ts";
import type { Fighter } from "./fighter.ts";
import { underfoot } from "./green.ts";
import { ignition, type Workshop } from "./interactions/drive.ts";
import { stairs } from "./interactions/houses.ts";
import { Actions, speak } from "./interactions/index.ts";
import { type Dialogue, type Line, type Link, offset, type Prompt, type Speaker } from "./interactions/kind.ts";
import { greet } from "./interactions/people.ts";
import { type CityOrder, PLACES, type Visit } from "./neighbours.ts";
import { plan, wall } from "./plan.ts";
import { type Clearing, type Gate, near } from "./range.ts";
import type { Visitor } from "./report.ts";
import type { Stop } from "./stops.ts";
export { hostAt, stairs, threshold, shopTrail } from "./interactions/houses.ts";
import { safeWay, Trails } from "./trails.ts";

export const trailTo = {
  city: -1,
  car: -2,
  ...(Object.fromEntries(teachers.map((t) => [t.id, t.trail])) as Record<Bench, number>),
};
export interface Land {
  readonly ground: (x: number, y: number) => number | undefined;
  readonly site: (x: number, y: number) => number | undefined;
  readonly stands: readonly Stand[];
  readonly towns?: readonly Town[];
  readonly world?: World;
  readonly bridges?: readonly Crossing[];
}
const distance = (dx: number, dy: number) => Math.hypot(dx, dy);
const feet = (x: number, y: number) => ({ x: x * T, y: y * T });

const inside = (b: Building, x: number, y: number) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;
const block = (x: number, y: number) => Math.floor(x / 32) + 65536 * Math.floor(y / 32);

/** Shared by the map, the camera and pathfinding. A search need only read the one neighbourhood it touches. */
export class Streets {
  readonly pauses = new Pauses();
  trails: Trails | null = null;
  places: readonly Clearing[] = [];
  mark(places: readonly Clearing[]): void {
    this.places = places;
    this.actions.survey(places);
  }
  readonly residents = new Map<number, { home: Rect & Pick<Building, "town" | "stage">; resident: Errand }>();
  lots: readonly Building[];
  shops: readonly Shop[] = [];
  readonly centre: Point;
  readonly size: Point;
  readonly #blocks = new Map<number, Building[]>();
  readonly #stands = new Set<number>();
  #land: Land;
  readonly occupied = new Set<Point>();
  #claimed: ReadonlySet<number> | null = null;
  #fences = 0;
  held: readonly number[] | undefined;
  boundaries(occupied: readonly number[]) {
    const current = this.#claimed;
    if (current && occupied.length === current.size && occupied.every((n) => current.has(n))) return;
    this.#claimed = new Set(occupied);
    this.held = occupied;
    this.#fences++;
  }
  get revision() {
    return this.#fences * 4 + this.stage;
  }
  estate(p: Point) {
    const n = this.#land.site(Math.floor(p.x / T), Math.floor(p.y / T));
    return n && this.#claimed?.has(n - 1) ? this.site(n - 1) : undefined;
  }
  readonly actions = new Actions(this);
  counter: ((id: number) => void) | null = null;
  letter: ((id: number, box: string) => void) | null = null;
  destination: number | null = null;
  boards: readonly CityOrder[] = [];
  order?: CityOrder;
  stage = 0;
  districts: readonly (number | undefined)[] = [undefined];
  #outlying: readonly number[] = [];
  get outlying() {
    return this.#outlying;
  }
  set outlying(next: readonly number[]) {
    this.#outlying = next;
    this.#fences++;
  }
  age(town?: number) {
    return town === undefined ? this.stage : (this.#outlying[town] ?? 0);
  }
  active(lot: Pick<Building, "town" | "stage">) {
    return lot.stage <= this.age(lot.town);
  }
  readonly #paving = new Map<number, number>();
  constructor(lots: readonly Building[], land: Land) {
    this.#land = land;
    this.lots = lots;
    let left = WEST_GATE.x,
      top = WEST_GATE.y,
      right = left,
      bottom = top;
    for (const l of lots) {
      left = Math.min(left, l.x);
      top = Math.min(top, l.y);
      right = Math.max(right, l.x + l.w);
      bottom = Math.max(bottom, l.y + l.h);
    }

    this.centre = feet((left + right) / 2, (top + bottom) / 2);
    this.size = { x: right - left, y: bottom - top };
    this.#join(0);
    this.actions.survey([]);
  }
  connect(world: World, stands: readonly Stand[]) {
    const first = this.towns.length;
    this.#land = { ...this.#land, world, towns: world.towns, stands };
    this.#join(first);
    this.#fences++;
    return first;
  }
  #join(first: number) {
    const land = this.#land;
    const districts = this.towns.slice(first).filter((t) => t.district);
    this.districts = [...this.districts, ...districts.map((t) => t.id)];
    for (const town of districts) paveTown(town, (x, y, code) => this.#paving.set(x + y * 65536, code));
    this.lots = this.lots.concat(districts.flatMap(townLots)).toSorted((a, b) => a.y + a.h - b.y - b.h);
    this.shops = this.lots.filter(shop);
    this.trails = land.world ? new Trails(land.world, this, land.bridges) : null;
    this.#blocks.clear();
    for (const l of this.lots) {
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

    this.#stands.clear();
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
    return this.#blocks.get(block(x, y))?.find((l) => this.active(l) && inside(l, x, y));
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
    if (x < 0 || x >= SIZE || y < 0 || y >= SIZE) return !!this.#paving.get(x + y * 65536) && this.clear(x, y);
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
    if (this.#paving.get(x + y * 65536)) return false;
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
    return this.#track(x, y, i, j, 0) && !underfoot(x, y);
  }
  #track(x: number, y: number, i: number, j: number, margin: number): boolean {
    return !this.footing(x, y, i, j, margin) && !this.at(i, j);
  }
  footing(x: number, y: number, i = Math.floor(x / T), j = Math.floor(y / T), margin = 0): string | null {
    const why = this.ground(i, j, true);
    if (why !== "bank" || !this.trails) return why;
    const tile = (this.#land.ground(i, j) ?? 0) & 15;
    return (tile === 4 || tile === 7 || tile === 8) && this.trails.bed.covers(x / T, y / T, margin / T) ? null : why;
  }
  room(x: number, y: number, margin: number): boolean {
    const right = Math.floor((x + margin) / T),
      bottom = Math.floor((y + margin) / T);
    for (let i = Math.floor((x - margin) / T); i <= right; i++)
      for (let j = Math.floor((y - margin) / T); j <= bottom; j++)
        if (!this.#track(x, y, i, j, Math.min(margin, 7))) return false;
    return !underfoot(x, y, margin);
  }
  surface(x: number, y: number): number {
    const i = Math.floor(x / T),
      j = Math.floor(y / T);
    const terrain = (this.#paving.get(i + j * 65536) ?? this.#land.ground(i, j) ?? 0) & 15;
    if (terrain === 5 || ((terrain === 4 || terrain === 7) && this.trails?.bed.covers(x / T, y / T))) return 2;
    return terrain === 6 || terrain === 8 || terrain === 9 ? 0 : 1;
  }
  growingUnder(at: Point, orders: number, margin = 0, town?: number): boolean {
    const age = this.age(town);
    const next = cityStage(orders);
    return (
      next > age &&
      this.lots.some(
        (l) =>
          l.town === town &&
          l.stage > age &&
          l.stage <= next &&
          at.x + margin >= l.x * T &&
          at.x - margin < (l.x + l.w) * T &&
          at.y + margin >= l.y * T &&
          at.y - margin < (l.y + l.h) * T,
      )
    );
  }
  filled(orders: number, at?: Point, town?: number): void {
    const next = cityStage(orders);
    if (next <= this.age(town)) return;
    if (at && this.growingUnder(at, orders, 0, town)) return;
    if (town === undefined) this.stage = next;
    else this.outlying = Array.from({ length: this.towns.length }, (_, i) => (i === town ? next : this.age(i)));
  }
  ground(x: number, y: number, crossing = false): string | null {
    const g = this.#land.ground(x, y);
    const site = this.#land.site(x, y);
    if (
      g === undefined ||
      site === undefined ||
      (site !== 0 && (!crossing || !this.#claimed || this.#claimed.has(site - 1)))
    )
      return "estate";
    if ((g & 15) === 4 || (g & 15) === 7 || (!crossing && (g & 15) === 8) || (g & 15) === 10) return "bank";
    return this.#stands.has(x + y * 65536) ? "wall" : null;
  }
}

/** A building occupies the same tiles inside and out. Its door is a gap in its front wall, never a teleport. */
function roomWall(b: Shop, x: number, y: number, floor: number): boolean {
  return wall(plan(b, floor), x - b.x * T, y - b.y * T, floor > 0);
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
  conversation: Dialogue | null = null;
  #audience: { source: Speaker; words: Line; said: Dialogue } | null = null;
  rest: (() => void) | null = null;
  say(source: Speaker, words: Line) {
    const said = speak(source, this, words);
    this.#audience = { source, words, said };
    this.conversation = said;
    if (words.rest) this.rest?.();
  }
  /** An asynchronous answer belongs to its original exchange. */
  resume(previous: Line, words: Line) {
    const a = this.#audience;
    if (a?.words === previous && this.conversation === a.said) this.say(a.source, words);
  }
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
  /** Only the authority owns a participant. The page receives its field of view. */
  fighter: Fighter | null = null;
  field: FieldState | null = null;
  connecting = false;
  send: ((input: StreetInput) => boolean) | null = null;
  clock: (() => number) | null = null;
  #intent: Prompt | null = null;
  #downstairs: Point | null = null;
  #revision = 0;
  #stairLock = false;
  constructor(streets: Streets, sounds: Footing = quiet, at: Point = WEST_GATE) {
    this.streets = streets;
    const body = (this.body = new Walker(at.x * T, at.y * T, sounds));
    body.way = 3;
    body.land = { ...ALL_LAND };
    this.solid = {
      version: () => this.#revision + streets.revision,
      at: (x, y) => {
        if (this.floor && this.room && !inside(this.room, x / T, y / T)) return "wall";
        const b = streets.at(x / T, y / T);
        if (!b && underfoot(x, y)) return "trunk";
        if (!b) return streets.footing(x, y);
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
    // A speaker's words need space above their head. Leave room below both
    // pairs of feet for the traveller's replies, including at a tall sign.
    const chat = this.conversation;
    const frame = (point: Point) => {
      if (!chat) return point;
      if (chat.reading)
        return { x: clamp(point.x, chat.above.x - w * 0.15, chat.above.x + w * 0.15), y: chat.above.y + h * 0.105 };
      const top = chat.above.y;
      const lower = Math.max(y, top + 29);
      const above = top + h * 0.23;
      return {
        x: clamp(point.x, chat.above.x - w * 0.27, chat.above.x + w * 0.27),
        y: Math.min(above, Math.max(lower - h * 0.045, point.y)),
      };
    };
    if (!b) return frame({ x, y: street });
    const t = this.open * this.open * (3 - 2 * this.open);
    const mid = (b.x + b.w / 2) * T,
      centre = (b.y + b.h / 2) * T - 5;
    const dx = Math.max(0, (b.w * T + 24 - w) / 2),
      dy = Math.max(0, (b.h * T + 40 - h) / 2);
    return frame({
      x: x + (clamp(x, mid - dx, mid + dx) - x) * t,
      y: street + (clamp(y - 11, centre - dy, centre + dy) - street) * t,
    });
  }
  tilesLeft(visit?: (p: Point) => void) {
    const moving = this.car?.driving ? this.drive : this.body;
    const start: Point = this.car?.driving ? this.car : this.body;
    let last = start;
    let length = 0;
    moving.traceAhead((at) => {
      length += Math.hypot(at.x - last.x, at.y - last.y);
      last = at;
      visit?.(at);
    });
    if (last === start && (this.car?.driving ? this.drive.goal : this.body.going)) return null;
    return Math.ceil(length / T);
  }
  get destination(): string {
    const goal = this.car?.driving ? this.drive.goal : (this.#downstairs ?? this.body.goingTo);
    if (!goal) return "";
    if (this.#intent?.name) return this.#intent.name;
    const here = (p: Point) => Math.abs(p.x - goal.x) < 1 && Math.abs(p.y - goal.y) < 1;
    if (here(feet(WEST_GATE.x, WEST_GATE.y))) return "West Gate";
    return (
      this.streets.places.find((p) => here(p.post))?.name ??
      this.gates.find(here)?.name ??
      this.streets.towns.find(({ square: q }) => here(feet(q.x + q.w / 2, q.y + q.h / 2)))?.name ??
      ""
    );
  }
  get roadside(): Stop | undefined {
    const { x, y } = this.body;
    for (const t of this.streets.actions.traders)
      if (t.stop && Math.abs(x - t.at.x) < 32 * T && Math.abs(y - t.at.y) < 32 * T) return t.stop;
    return undefined;
  }
  get district(): string {
    const { x, y } = this.body.tile;
    const ward = wardAt(x, y);
    const w = WARDS[ward];
    if (this.room) return PLACES[this.room.use].name;
    const stop = this.roadside;
    if (stop) return stop.name + " " + stop.trade;
    for (const t of this.streets.towns)
      if (t.district && distance(x - t.square.x - t.square.w / 2, y - t.square.y - t.square.h / 2) < 122) return t.name;
    if (!w || (REDWOOD.x + w.x - x) ** 2 + (REDWOOD.y + w.y - y) ** 2 > 180 ** 2) return "Open country";
    return w.name;
  }
  gateNearby(range = 33) {
    if (this.room || this.connecting) return;
    return this.gates.find((g) => distance(g.x - this.body.x, g.y - this.body.y) < range);
  }
  offers({ id, index, value }: Link): boolean {
    return !!this.conversation?.choices.some(
      ({ link }) => link?.id === id && link.index === index && link.value === value,
    );
  }
  get prompt(): Prompt | null {
    return this.streets.actions.find(this, null);
  }
  /** The wire contains presses and destinations. Both ends resolve them against the same street. */
  input(input: StreetInput, now = this.clock?.() ?? 0, ago = 0): void {
    if (this.send && !this.send(input)) return;
    if (input.kind === "travel") {
      const area = near(this.streets.places, input);
      return this.#route(area?.danger && input.pvp !== area.id ? area.post : { x: input.x, y: input.y });
    }
    if (input.kind === "track" || input.kind === "gate") {
      if (input.kind === "gate") {
        const gate = this.gates.find((g) => g.site === input.index);
        if (gate) this.#route(gate);
        return;
      }
      if (input.index === trailTo.city) return this.#route(feet(WEST_GATE.x, WEST_GATE.y));
      if (input.index === trailTo.car) {
        if (this.car && !this.car.driving) this.act(ignition(this.car));
        return;
      }
      const stop = this.streets.actions.guides.get(input.index);
      if (stop) return this.act(stop);
      const dest = this.streets.places[input.index];
      if (dest) this.#route(dest.post);
      return;
    }
    if (
      input.kind === "strike" ||
      input.kind === "dodge" ||
      input.kind === "wear" ||
      input.kind === "challenge" ||
      input.kind === "depart" ||
      input.kind === "closet"
    )
      return;
    const line = this.conversation;
    if (this.car?.driving && input.kind !== "close" && input.kind !== "reply") {
      if (input.kind === "tap") {
        if (line) {
          this.conversation = null;
          return;
        }
        const pressed = this.hit(input.x, input.y);
        if (pressed?.fromSeat) return this.act(pressed);
      }
      if (input.kind !== "begin" && input.kind !== "end") {
        this.#intent = null;
        this.conversation = null;
      }
      switch (input.kind) {
        case "wheel":
          return this.drive.keys(input.x, input.y);
        case "steer":
          return this.drive.aim(input.x, input.y);
        case "tap": {
          const range = distance(this.car.x - input.x, this.car.y - input.y);
          if (range < 18) return this.drive.park();
          if (range < 90) return this.drive.to(input);
          return this.go(input);
        }
        case "use":
          return this.drive.park();
        case "stop":
          return this.stop();
        case "begin":
        case "end":
        case "hail":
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
      case "reply": {
        const a = this.#audience;
        if (this.send || !a || a.said !== line) return;
        const next = line.choices[input.index]?.select?.(this, now * 1000);
        if (next) this.say(a.source, next);
        return;
      }
      case "hail": {
        const path = this.streets.residents.get(input.index);
        if (!path || this.room || !this.streets.active(path.home)) return;
        const { pauses } = this.streets;
        const p = path.resident.pose(now, pauses.by.get(input.index));
        if (!p.opacity || distance(p.x - this.body.x, p.y - this.body.y) > 128 * T) return;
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
    this.#downstairs = null;
    this.#intent = null;
    this.body.put(at.x, at.y);
  }
  rise(): void {
    if (this.seat) this.streets.occupied.delete(this.seat);
    this.seat = null;
  }
  steer(dx: number, dy: number, ago = 0): void {
    if (dx || dy) {
      this.rise();
      this.caller = null;
      this.#downstairs = null;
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
    this.rise();
    this.caller = null;
    this.#downstairs = null;
    this.#intent = null;
    this.body.halt();
  }
  go(p: Point): void {
    this.#route(p, null, this.floor);
  }
  #route(p: Point, intent: Prompt | null = null, level = intent?.floor ?? 0): void {
    this.rise();
    this.caller = null;
    this.#intent = intent;
    this.#downstairs = null;
    this.conversation = null;
    if (this.floor > level && this.room) {
      this.#downstairs = p;
      p = stairs(this.room);
    }
    if (this.car?.driving) return this.drive.follow(this.streets, this.car, p);
    if (this.body.steered) this.body.steer(0, 0);
    const path = safeWay(this.solid, this.streets.places, this.body, p);
    const stops = this.streets.trails?.way(this.body, p) ?? [p];
    this.body.goAlong(path, stops, this.streets.trails ? 12000 : 3000);
  }
  hail(resident: Errand, x: number, y: number): void {
    this.go({ x, y });
    this.caller = { resident, x, y, spoke: false };
  }
  hit(x: number, y: number): Prompt | null {
    return this.streets.actions.find(this, { x, y });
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
    if (intent.immediate) {
      intent.use(this, intent);
      return;
    }
    this.#route(this.car?.driving ? (intent.kerb ?? intent.destination) : intent.destination, intent);
  }
  takeStairs(by: 1 | -1): void {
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
  confirm(car: Motor, lag: number, goal: Point | null): void {
    const { drawX, drawY } = this.body;
    const began = !!this.car?.driving;
    if (!began) this.stop();
    this.car = car;
    const planned = this.drive.goal;
    if (goal && (planned?.x !== goal.x || planned.y !== goal.y)) this.go(goal);
    if (!goal && planned) this.drive.clear();
    this.#dx = this.#dy = 0;
    this.#ride(car, lag);
    if (began && distance(drawX - car.x, drawY - car.y) < 54) {
      this.#dx = drawX - car.x;
      this.#dy = drawY - car.y;
    }
  }
  #arrive(intent: Prompt) {
    this.#intent = null;
    if (
      this.send ||
      (intent.inside ?? null) !== this.room ||
      (intent.floor ?? 0) !== this.floor ||
      !intent.arrived(this)
    )
      return;
    if (!this.car?.driving) this.body.way = 3;
    const words = intent.use(this, intent);
    if (words) this.say(intent, words);
  }
  #ride(car: Motor, dt: number): void {
    this.drive.step(car, this.streets, dt);
    const b = this.body;
    b.put(car.x, car.y);
    b.drawX += this.#dx *= Math.exp(-dt * 17);
    b.drawY += this.#dy *= Math.exp(-dt * 17);
    b.way = facing(car.angle);
    if (!car.speed && !this.drive.goal && !this.drive.parking && this.#intent?.fromSeat) this.#arrive(this.#intent);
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
    if (!share) sliceBegins();
    if (this.car?.driving) return this.#ride(this.car, dt);
    b.step(dt, this.solid);
    const caller = this.caller;
    if (caller && !caller.spoke && !this.conversation) {
      if (distance(b.x - caller.x, b.y - caller.y) < 21) {
        caller.spoke = true;
        b.halt();
        b.way = Math.abs(b.x - caller.x) > Math.abs(b.y - caller.y) ? (b.x > caller.x ? 1 : 2) : b.y > caller.y ? 3 : 0;
        if (!this.send) this.say({ above: offset(caller, 0, -29) }, greet(this, caller.resident));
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
    const intent = this.#intent;
    if (this.#downstairs && this.room && !b.going) {
      if (this.send || this.landing < 1) return;
      const s = stairs(this.room);
      if (Math.abs(b.x - s.x) < 15 && Math.abs(b.y - s.y) < 16) {
        const goal = this.#downstairs;
        this.takeStairs(-1);
        this.#route(goal, intent);
      } else {
        this.#downstairs = null;
        this.#intent = null;
      }
      return;
    }
    if (intent && !b.going) this.#arrive(intent);
    if (!this.room) return;
    const s = stairs(this.room);
    const onStairs = Math.abs(b.x - s.x) < 15;
    if (!onStairs || b.y > s.y + 32) this.#stairLock = false;
    if (!intent && onStairs && !this.#stairLock && this.landing === 1) {
      if (b.y < s.y - 12 && b.way === 3) this.takeStairs(this.floor + 1 === this.room.floors ? -1 : 1);
      else if (this.floor && b.y > s.y + 15 && b.y < s.y + 24 && b.way === 0) this.takeStairs(-1);
    }
  }
}
