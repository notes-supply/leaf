/** A single walk per signed-in player. The existing Works link keeps hearing the yard while away. */
import { CLOSE, NEAREST, type StreetInput, type StreetRequest, visitRoom } from "@sequoia-leaf/core";
import { seedOf, SIT } from "@sequoia-leaf/core/poses.ts";
import { apron, fits, type Motor, motor, type Parking, tyreRadius } from "@sequoia-leaf/country/city/buggy.ts";
import { errands } from "@sequoia-leaf/country/city/errands.ts";
import type { Fighter } from "@sequoia-leaf/country/city/fighter.ts";
import { Field } from "@sequoia-leaf/country/city/hunt.ts";
import type { Link } from "@sequoia-leaf/country/city/interactions/kind.ts";
import { approach, ranges } from "@sequoia-leaf/country/city/range.ts";
import { report, type Visitor } from "@sequoia-leaf/country/city/report.ts";
import { townStands } from "@sequoia-leaf/country/city/squares.ts";
import { layStreets } from "@sequoia-leaf/country/city/surface.ts";
import { Streets, Walk } from "@sequoia-leaf/country/city/walk.ts";
import { sliceBegins } from "@sequoia-leaf/country/figure/asking.ts";
import { isPiece, isVehicle, pieces, unmarkedModel } from "@sequoia-leaf/factory/field.ts";
import { SIZE, type World } from "@sequoia-leaf/world";
import { cityStage, streetsOf, unpackCity } from "@sequoia-leaf/world/city";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import { TownOrders } from "../world/orders.ts";
import { WorldRegions } from "../world/regions.ts";
import type { Player } from "./player.ts";
import { type Entry, remember, travellers } from "./travellers.ts";

/** A private drawing copy is needed only during the survey. WorldRegions keeps its immutable ground. */
export function survey(regions: WorldRegions["Service"]): Streets | null {
  const country = regions.now();
  const first = regions.terrain(0);
  const source = country?.regions[0];
  if (!country || !first?.sites || !source) return null;
  const streetsGround = new Uint8Array(first.ground);
  const { city, bridges } = layStreets(streetsGround, first.sites, streetsOf(source.file));
  const lots = unpackCity(city);
  if (!lots.length) return null;
  const tile = (x: number, y: number, sites: boolean): number | undefined => {
    if (x >= 0 && x < SIZE && y >= 0 && y < SIZE) return (sites ? first.sites : streetsGround)?.[y * SIZE + x];
    const part = regions
      .now()
      ?.world.regions.find(({ at: [u, v], size }) => x >= u && x < u + size && y >= v && y < v + size);
    if (!part) return;
    const made = regions.terrain(part.region);
    const n = made && (sites ? made.sites : made.ground)?.[(y - part.at[1]) * part.size + x - part.at[0]];
    return sites && n ? part.from.sites + n : n;
  };
  const streets = new Streets(lots, {
    bridges,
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
  return streets;
}

interface Trip {
  walk: Walk;
  fighter: Fighter;
  saved: string;
  sentBook: number;
  sentKeys?: number;
  sentNotes: number;
  ready: boolean;
  held?: readonly number[] | undefined;
  outlying?: readonly number[];
  seed: number;
  seq: number;
  at: number;
  sent: number;
  hall: boolean;
  last: string;
  revision: number;
  presses: { input: StreetInput; at: number }[];
}

// No SQL while walking or fighting. Only a discovery, conversation, changed
// outfit or parked vehicle needs a new record.
function stamp(t: Trip): string {
  const { visit: v, car: c } = t.walk;
  return [
    t.fighter.revision,
    v.hat,
    v.met.size,
    v.supper,
    v.tune,
    t.walk.keys.length,
    c?.model,
    c?.paint,
    c?.x,
    c?.y,
    c?.angle,
  ].join("/");
}
const HEAR = 128 * 16;
const block = (x: number, y: number) => Math.floor(x / HEAR) + 65536 * Math.floor(y / HEAR);
const pulse = 1000 / 15;
const alive = 2000;

function garage(streets: Streets, { journal, paint }: Entry) {
  const keys = [...(journal.keys ?? [])];
  if (paint && !keys.some((k) => k.model === unmarkedModel())) keys.push({ model: unmarkedModel(), paint });
  const parked = journal.parking;
  const key = keys.find((k) => k.model === (parked?.model ?? unmarkedModel())) ?? keys[0];
  const car = key
    ? motor(
        parked && fits(streets, key.model, parked.x, parked.y, parked.angle)
          ? { ...parked, ...key }
          : apron(key.model, key.paint),
      )
    : null;
  return { keys, car };
}

export class Street {
  readonly #here = new Map<Player, Trip>();
  readonly streets: Streets;
  readonly refresh: Effect.Effect<void>;
  #turn = 0;
  readonly #travel: Effect.Success<typeof travellers>;
  readonly #field: Field;
  constructor(streets: Streets, refresh: Effect.Effect<void>, travel: Effect.Success<typeof travellers>) {
    this.#travel = travel;
    this.#field = new Field(streets.places);
    this.streets = streets;
    this.refresh = refresh;
  }
  connect(world: World) {
    const first = this.streets.connect(world, townStands(world));
    for (const _ of errands(this.streets, first)) {
    }
    this.streets.mark(ranges(this.streets, first));
    this.#field.extend(this.streets.places);
    for (const trip of this.#here.values()) trip.last = "";
  }
  get size(): number {
    return this.#here.size;
  }
  walking(p: Player): boolean {
    return this.#here.has(p);
  }
  offers(p: Player, link: Link): boolean {
    const trip = this.#here.get(p);
    return !!trip?.ready && trip.fighter.online && trip.walk.offers(link);
  }
  #keep(p: Player, t: Trip, leaving = false) {
    if (!t.ready || (!leaving && t.walk.car?.driving)) return;
    const mark = stamp(t);
    if (mark === t.saved) return;
    t.saved = mark;
    const count = t.fighter.book.notes?.length ?? 0;
    const fresh = count > t.sentNotes;
    t.sentNotes = count;
    // The next yard read includes these sketches only after SQLite has
    // committed the journal. Nothing here waits on the street clock.
    this.#travel({
      player: p.identity.playerId,
      journal: remember(t.fighter),
      ...(fresh ? { saved: () => p.send(JSON.stringify({ t: "street", state: { sketches: count } })) } : {}),
    });
  }
  #open(p: Player, t: Trip, site: number | undefined) {
    const { walk, fighter } = t;
    walk.rest = () => fighter.rest(t.at);
    walk.workshop = (take) =>
      this.#travel({ player: p.identity.playerId, inventory: (goods) => take(goods?.filter(isVehicle) ?? null) });
    this.#travel({
      player: p.identity.playerId,
      open: (entry) => {
        if (this.#here.get(p) !== t) return;
        if (!entry) {
          this.leave(p);
          p.pipe?.close(CLOSE.restart, "equipment unavailable");
          return;
        }
        const { journal, sites } = entry;
        if (journal) {
          const { hat, met, tune, supper, book } = journal;
          fighter.load(book);
          Object.assign(walk.visit, { hat, met: new Set(met), tune, supper });
        }
        const { keys, car } = garage(this.streets, entry);
        walk.keys.push(...keys);
        walk.car = car;
        walk.gates = sites.flatMap((id) => {
          const lot = this.streets.site(id);
          const gate = lot && approach(this.streets, lot);
          return gate ? [gate] : [];
        });
        const gate = walk.gates.find((g) => g.site === site);
        if (gate) walk.place(gate, 0);
        t.sentNotes = fighter.book.notes?.length ?? 0;
        t.saved = stamp(t);
        t.ready = true;
      },
    });
  }
  leave(p: Player): void {
    const old = this.#here.get(p);
    if (!old) return;
    this.#keep(p, old, true);
    this.#field.leave(old.fighter);
    old.walk.stop();
    this.#here.delete(p);
    if (p.place.at === "room") p.place.room.abroad(p.place.occupant.member.id, false);
  }
  pause(p: Player): void {
    const trip = this.#here.get(p);
    if (!trip) return;
    trip.presses.length = 0;
    trip.fighter.online = false;
    trip.fighter.finish(trip.at);
    trip.walk.stop();
  }
  take(p: Player, m: StreetRequest, now: number): void {
    const place = p.place;
    if (place.at !== "room" || place.room.kindName !== visitRoom("works", p.identity.playerId)) return;
    const { input, seq } = m;
    const old = this.#here.get(p);
    if (input.kind === "closet" && old) {
      // The factory can finish an order while its owner is on the road.
      // Merge arrivals into the live book without overwriting a hunt or a sketch.
      this.#travel({
        player: p.identity.playerId,
        inventory: (goods) => {
          if (!goods || this.#here.get(p) !== old || !old.ready) return;
          old.fighter.receive(goods.filter(isPiece), old.at);
          this.#keep(p, old);
        },
      });
      return;
    }
    if (!old && (input.kind === "closet" || input.kind === "wear")) {
      this.#travel({
        player: p.identity.playerId,
        wear: input.kind === "wear" ? pieces[input.index] : undefined,
        open: (entry) => {
          if (!entry || this.#here.has(p) || p.place !== place) return;
          p.send(
            JSON.stringify({
              t: "street",
              state: {
                places: this.streets.places,
                closet: { book: entry.journal.book, hat: entry.journal.hat, ...garage(this.streets, entry) },
              },
            }),
          );
        },
      });
      return;
    }
    if (input.kind === "begin" || input.kind === "depart") {
      const walk = old?.walk ?? new Walk(this.streets);
      const trip: Trip = old ?? {
        walk,
        fighter: this.#field.join(walk),
        saved: "",
        sentBook: -1,
        sentNotes: 0,
        ready: false,
        seed: seedOf(p.identity.username),
        seq,
        at: now,
        sent: 0,
        hall: false,
        last: "",
        presses: [],
        revision: 0,
      };
      trip.fighter.online = true;
      trip.sentBook = -1;
      trip.seq = seq;
      trip.last = "";
      trip.revision = 0;
      trip.presses.length = 0;
      trip.at = now;
      trip.walk.enterHall = () => {
        trip.hall = true;
      };
      this.#here.set(p, trip);
      if (!old) this.#open(p, trip, input.kind === "depart" ? input.index : undefined);
      place.room.abroad(place.occupant.member.id, true);
      return;
    }
    if (!old || seq <= old.seq) return;
    if (input.kind === "end") return this.leave(p);
    old.seq = seq;
    // The target may be a distant shop. A direction is only a unit vector, and neither can set a position.
    if (
      (input.kind === "tap" || input.kind === "travel") &&
      (Math.abs(input.x) > 65536 * 16 || Math.abs(input.y) > 65536 * 16)
    )
      return;
    if (
      (input.kind === "steer" || input.kind === "wheel" || input.kind === "strike" || input.kind === "dodge") &&
      (Math.abs(input.x) > 1 || Math.abs(input.y) > 1)
    )
      return;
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
    for (const town of this.streets.districts) {
      const order = town === undefined ? this.streets.order : this.streets.boards[town];
      if (!order || cityStage(order.filled) <= this.streets.age(town)) continue;
      if (
        all.some(([, { walk }]) => {
          const car = walk.car;
          return (
            this.streets.growingUnder(walk.body, order.filled, car?.driving ? tyreRadius(car.model) : 0, town) ||
            (car && !car.driving && this.streets.growingUnder(car, order.filled, tyreRadius(car.model), town))
          );
        })
      )
        continue;
      this.streets.filled(order.filled, undefined, town);
    }
    sliceBegins(2);
    const cells = new Map<number, { trip: Trip; actor: Visitor }[]>();
    const parking = new Map<number, Motor[]>();
    for (let i = 0; i < all.length; i++) {
      const pair = all[(this.#turn + i) % all.length];
      if (!pair) continue;
      const [, trip] = pair;
      if (!trip.ready) continue;
      const { walk, at } = trip;
      if (trip.held !== this.streets.held) {
        const car = walk.car;
        const site = this.streets.estate(walk.body);
        const gate = site && approach(this.streets, site);
        if (gate) {
          walk.stop();
          walk.place(gate, 0);
        }
        if (car && (this.streets.estate(car) || !fits(this.streets, car.model, car.x, car.y, car.angle)))
          walk.car = motor(apron(car.model, car.paint));
      }
      trip.at = now;
      const dt = Math.max(0, Math.min(0.1, (now - at) / 1000));
      // A quick key tap can start and finish between two ticks. Keep both edges on Leaf's clock.
      for (const press of trip.presses) {
        if (this.#field.input(trip.fighter, press.input, now)) continue;
        walk.input(press.input, press.at / 1000, Math.max(0, Math.min(dt, (now - press.at) / 1000)));
      }
      trip.presses.length = 0;
      walk.step(dt, true);
    }
    this.#field.advance(now);
    for (const [player, trip] of all) {
      if (!trip.ready) continue;
      this.#keep(player, trip);
      if (!player.pipe) continue;
      const { walk, fighter } = trip;
      const { x, y } = walk.seat ?? walk.body;
      const { way, pose } = walk.body;
      const car = walk.car;
      if (car && !car.driving) {
        // A spare key at the garage doesn't draw every customer's buggy on the same spot.
        const bay = apron(car.model, car.paint);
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
          gear: { outfit: fighter.book.outfit, guard: { ...fighter.guard, life: Math.ceil(fighter.guard.life) } },
          seed: trip.seed,
          x,
          y,
          way,
          pose: walk.seat ? SIT : pose,
          ...(car?.driving
            ? { driving: { model: car.model, paint: car.paint, angle: car.angle, speed: car.speed } }
            : {}),
          hat: walk.visit.hat,
        },
      });
      cells.set(id, group);
    }
    this.#turn = (this.#turn + 1) % all.length;
    pauses.release(now / 1000, (id) => all.some(([, t]) => t.walk.caller?.resident.id === id));
    for (const [p, trip] of all) {
      if (!trip.ready || !p.pipe || (trip.last && now - trip.sent < pulse - 3)) continue;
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
                  parked.push({ model: car.model, x: car.x, y: car.y, angle: car.angle, paint: car.paint });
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
      const state = report(walk, trip.seq, trip.hall, others, trip.revision, now);
      if (!trip.last) {
        state.places = this.streets.places;
        state.gates = walk.gates;
      }
      if (this.streets.held && (!trip.last || this.streets.held !== trip.held)) state.held = this.streets.held;
      if (!trip.last || this.streets.outlying !== trip.outlying) state.outlying = this.streets.outlying;
      if (!trip.last || trip.sentKeys !== walk.keys.length) state.keys = walk.keys;
      if (trip.sentBook !== trip.fighter.revision) state.book = trip.fighter.book;
      state.field = this.#field.view(
        trip.fighter,
        others.map((o) => o.gear?.guard.tag ?? 0),
      );
      const frame = JSON.stringify({ t: "street", state });
      if (frame === trip.last && now - trip.sent < alive) continue;
      if (p.send(frame)) {
        trip.last = frame;
        trip.sentBook = trip.fighter.revision;
        trip.sentKeys = walk.keys.length;
        trip.held = this.streets.held;
        trip.outlying = this.streets.outlying;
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
  const sql = yield* SqlClient.SqlClient;
  const sites = sql<{ site: number }>`SELECT site FROM world_homes UNION ALL SELECT site FROM world_outposts`.pipe(
    Effect.orDie,
  );
  const refresh = Effect.gen(function* () {
    const boards = yield* orders.notices;
    const held = yield* sites;
    streets.boundaries(held.map((h) => h.site));
    streets.boards = boards;
    const capitalOrder = boards[capital];
    if (capitalOrder) streets.order = capitalOrder;
  });
  yield* refresh;
  const city = new Street(streets, refresh, yield* travellers);
  yield* regions.onGrowth((world) => city.connect(world));
  return city;
});
