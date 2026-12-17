/** A single walk per signed-in player. The existing Works link keeps hearing the yard while away. */
import { NEAREST, type StreetInput, type StreetRequest, visitRoom } from "@sequoia-leaf/core";
import { seedOf, SIT } from "@sequoia-leaf/core/poses.ts";
import { apron, type Motor, motor, type Parking, tyreRadius } from "@sequoia-leaf/country/city/buggy.ts";
import { errands } from "@sequoia-leaf/country/city/errands.ts";
import { collect } from "@sequoia-leaf/country/city/garage.ts";
import { ranges } from "@sequoia-leaf/country/city/range.ts";
import { report, type Visitor } from "@sequoia-leaf/country/city/report.ts";
import { townStands } from "@sequoia-leaf/country/city/squares.ts";
import { stopsFor, wearAtStops } from "@sequoia-leaf/country/city/stops.ts";
import { Streets, Walk } from "@sequoia-leaf/country/city/walk.ts";
import { sliceBegins } from "@sequoia-leaf/country/figure/asking.ts";
import { SIZE } from "@sequoia-leaf/world";
import { buildCity, unpackCity } from "@sequoia-leaf/world/city";
import { Effect } from "effect";

import { TownOrders } from "../world/orders.ts";
import { WorldRegions } from "../world/regions.ts";
import { garageBook } from "./garage.ts";
import type { Player } from "./player.ts";

/** A private drawing copy is needed only during the survey. WorldRegions keeps its immutable ground. */
export function survey(regions: WorldRegions["Service"]): Streets | null {
  const country = regions.now();
  const first = regions.terrain(0);
  if (!country || !first?.sites) return null;
  let streetsGround: Uint8Array = new Uint8Array(first.ground);
  const lots = unpackCity(buildCity(streetsGround, first.sites));
  if (!lots.length) return null;
  wearAtStops(streetsGround, first.sites, stopsFor(country.world.towns));
  const tile = (x: number, y: number, sites: boolean): number | undefined => {
    if (x >= 0 && x < SIZE && y >= 0 && y < SIZE) return (sites ? first.sites : streetsGround)?.[y * SIZE + x];
    const part = regions
      .now()
      ?.world.regions.find(({ at: [u, v], size }) => x >= u && x < u + size && y >= v && y < v + size);
    if (!part) return;
    const made = regions.terrain(part.region);
    return made && (sites ? made.sites : made.ground)?.[(y - part.at[1]) * part.size + x - part.at[0]];
  };
  const streets = new Streets(lots, {
    ground: (x, y) => tile(x, y, false),
    site: (x, y) => tile(x, y, true),
    stands: townStands(country.world),
    towns: country.world.towns,
    world: country.world,
  });
  // One route survey for the whole population. A passing resident is addressed by their own front door.
  for (const _ of errands(streets)) {
    /* consume the page's sliced survey at startup */
  }
  streets.mark(ranges(streets));
  streetsGround = first.ground;
  return streets;
}

interface Trip {
  walk: Walk;
  seed: number;
  seq: number;
  at: number;
  sent: number;
  hall: boolean;
  last: string;
  revision: number;
  presses: { input: StreetInput; at: number }[];
}

const HEAR = 128 * 16;
const block = (x: number, y: number) => Math.floor(x / HEAR) + 65536 * Math.floor(y / HEAR);
const pulse = 1000 / 15;
const alive = 2000;

/** Crossing a threshold or a flight of stairs takes you out of earshot of the previous room. */
export class Street {
  readonly #here = new Map<Player, Trip>();
  readonly streets: Streets;
  readonly refresh: Effect.Effect<void>;
  #turn = 0;
  readonly #garage: Effect.Success<typeof garageBook>;
  constructor(streets: Streets, refresh: Effect.Effect<void>, book: Effect.Success<typeof garageBook>) {
    this.#garage = book;
    this.streets = streets;
    this.refresh = refresh;
  }
  get size(): number {
    return this.#here.size;
  }
  walking(p: Player): boolean {
    return this.#here.has(p);
  }
  leave(p: Player): void {
    const old = this.#here.get(p);
    if (!old) return;
    old.walk.stop();
    this.#here.delete(p);
    if (p.place.at === "room") p.place.room.abroad(p.place.occupant.member.id, false);
  }
  pause(p: Player): void {
    const trip = this.#here.get(p);
    if (!trip) return;
    trip.presses.length = 0;
    trip.walk.stop();
  }
  take(p: Player, m: StreetRequest, now: number): void {
    const place = p.place;
    if (place.at !== "room" || place.room.kindName !== visitRoom("works", p.identity.playerId)) return;
    const { input, seq } = m;
    const old = this.#here.get(p);
    if (input.kind === "begin") {
      const trip = old ?? {
        walk: new Walk(this.streets),
        seed: seedOf(p.identity.username),
        seq,
        at: now,
        sent: 0,
        hall: false,
        last: "",
        presses: [],
        revision: 0,
      };
      trip.seq = seq;
      trip.last = "";
      trip.revision = 0;
      trip.presses.length = 0;
      trip.at = now;
      trip.walk.enterHall = () => {
        trip.hall = true;
      };
      if (!old) collect(trip.walk, this.#garage(p.identity.playerId));
      this.#here.set(p, trip);
      place.room.abroad(place.occupant.member.id, true);
      return;
    }
    if (!old || seq <= old.seq) return;
    if (input.kind === "end") return this.leave(p);
    old.seq = seq;
    // The target may be a distant shop. A direction is only a unit vector, and neither can set a position.
    if (input.kind === "tap" && (Math.abs(input.x) > 65536 * 16 || Math.abs(input.y) > 65536 * 16)) return;
    if ((input.kind === "steer" || input.kind === "wheel") && (Math.abs(input.x) > 1 || Math.abs(input.y) > 1)) return;
    old.presses.push({ input, at: now });
  }

  tick(now: number): void {
    const { pauses } = this.streets;
    if (!this.#here.size) {
      pauses.release(now / 1000, () => false);
      return;
    }
    // All simultaneous route searches share one slice. Rotate first place so a long search cannot starve the next.
    const all = [...this.#here];
    const order = this.streets.order;
    if (
      order &&
      !all.some(([, { walk }]) =>
        this.streets.growingUnder(walk.body, order.filled, walk.car?.driving ? tyreRadius : 0),
      )
    ) {
      // A street can fill in while its driver is indoors. Leave their keys at the garage.
      for (const [, { walk }] of all) {
        const car = walk.car;
        if (car && !car.driving && this.streets.growingUnder(car, order.filled, tyreRadius))
          walk.car = motor(apron(car.paint));
      }
      this.streets.filled(order.filled);
    }
    sliceBegins(2);
    const cells = new Map<number, { trip: Trip; actor: Visitor }[]>();
    const parking = new Map<number, Motor[]>();
    for (let i = 0; i < all.length; i++) {
      const pair = all[(this.#turn + i) % all.length];
      if (!pair) continue;
      const [player, trip] = pair;
      const { walk, at } = trip;
      trip.at = now;
      const dt = Math.max(0, Math.min(0.1, (now - at) / 1000));
      // A quick key tap can start and finish between two ticks. Keep both edges on Leaf's clock.
      for (const press of trip.presses)
        walk.input(press.input, press.at / 1000, Math.max(0, Math.min(dt, (now - press.at) / 1000)));
      trip.presses.length = 0;
      walk.step(dt, true);
      if (!player.pipe) continue;
      const { x, y } = walk.seat ?? walk.body;
      const { way, pose } = walk.body;
      const car = walk.car;
      if (car && !car.driving) {
        // A spare key at the garage doesn't draw every customer's buggy on the same spot.
        const bay = apron(car.paint);
        if (car.x !== bay.x || car.y !== bay.y) {
          const k = block(car.x, car.y);
          const row = parking.get(k) ?? [];
          row.push(car);
          parking.set(k, row);
        }
      }
      const id = block(x, y);
      const group = cells.get(id) ?? [];
      group.push({
        trip,
        actor: {
          player: player.identity.playerId,
          seed: trip.seed,
          x,
          y,
          way,
          pose: walk.seat ? SIT : pose,
          ...(car?.driving ? { driving: { paint: car.paint, angle: car.angle, speed: car.speed } } : {}),
          hat: walk.visit.hat,
        },
      });
      cells.set(id, group);
    }
    this.#turn = (this.#turn + 1) % all.length;
    pauses.release(now / 1000, (id) => all.some(([, t]) => t.walk.caller?.resident.id === id));
    for (const [p, trip] of all) {
      if (!p.pipe || (trip.last && now - trip.sent < pulse - 3)) continue;
      const { walk } = trip;
      const { x, y } = walk.body;
      const id = block(x, y);
      const others: Visitor[] = [];
      const parked: Parking[] = [];
      const d = (a: { x: number; y: number }) => (x - a.x) ** 2 + (y - a.y) ** 2;
      if (all.length > 1)
        for (let j = -1; j <= 1; j++)
          for (let i = -1; i <= 1; i++) {
            const k = id + i + j * 65536;
            if (!walk.room && parking.size) {
              for (const car of parking.get(k) ?? [])
                if (car !== walk.car && d(car) <= HEAR * HEAR)
                  parked.push({ x: car.x, y: car.y, angle: car.angle, paint: car.paint });
            }
            const neighbours = cells.get(k);
            if (!neighbours) continue;
            for (const { trip: another, actor } of neighbours) {
              if (
                another === trip ||
                another.walk.room !== walk.room ||
                another.walk.floor !== walk.floor ||
                d(actor) > HEAR * HEAR
              )
                continue;
              others.push(actor);
            }
          }
      walk.parked = parked.length > NEAREST ? parked.toSorted((a, b) => d(a) - d(b)).slice(0, NEAREST) : parked;
      others.sort((a, b) => d(a) - d(b));
      if (others.length > NEAREST) others.length = NEAREST;
      const frame = JSON.stringify({
        t: "street",
        state: report(walk, trip.seq, trip.hall, others, trip.revision, now),
      });
      if (frame === trip.last && now - trip.sent < alive) continue;
      if (p.send(frame)) {
        trip.last = frame;
        trip.revision = pauses.revision;
        trip.sent = now;
        trip.hall = false;
      }
    }
  }
}

export const sharedStreet = Effect.gen(function* () {
  const regions = yield* WorldRegions;
  const orders = yield* TownOrders;
  const capital = regions.now()?.world.towns.findIndex((t) => t.kind === "capital") ?? -1;
  if (capital < 0) return null;
  const streets = survey(regions);
  if (!streets) return null;
  const refresh = Effect.map(orders.notices, (boards) => {
    streets.boards = boards;
    const capitalOrder = boards[capital];
    if (capitalOrder) streets.order = capitalOrder;
  });
  yield* refresh;
  return new Street(streets, refresh, yield* garageBook);
});
