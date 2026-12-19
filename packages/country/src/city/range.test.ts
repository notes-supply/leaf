import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

import type { StreetInput } from "@sequoia-leaf/core";
import {
  type Beast,
  beasts,
  type Bench,
  benches,
  canTeach,
  collectPiece,
  grounds,
  hasLesson,
  lessonKey,
  patterns,
  products,
  rankOf,
  ranks,
  vehicles,
} from "@sequoia-leaf/factory/field.ts";
import { along, edgeLength, type Point, SIZE } from "@sequoia-leaf/world";
import { buildCity, streetsOf, surfaceRoads, surfaceStreets, unpackCity, WEST_GATE } from "@sequoia-leaf/world/city";
import { readGrey } from "@sequoia-leaf/world/png";
import { firstRegion, joinCountry } from "@sequoia-leaf/world/regions";

import { findWay } from "../figure/way.ts";
import { apron, motor } from "./buggy.ts";
import { reaches } from "./combat.ts";
import { crossings, islandAt } from "./crossings.ts";
import { errands } from "./errands.ts";
import { Field } from "./hunt.ts";
import { approach, edge, near, openLand, ranges } from "./range.ts";
import { townStands } from "./squares.ts";
import { stopsFor, wearAtStops } from "./stops.ts";
import { safeWay } from "./trails.ts";
import { Streets, trailTo, Walk } from "./walk.ts";

const data = (name: string) => readFileSync(import.meta.resolve("@sequoia-leaf/world/data/" + name).slice(7));
const first = firstRegion(data("world.json").toString());
const world = joinCountry([first]);
const ground = readGrey(data("ground.png")).bytes,
  sites = readGrey(data("sites.png")).bytes;
const bridges = crossings(ground, sites);
function survey(seed?: number) {
  const tiles = ground.slice();
  const lots = unpackCity(buildCity(tiles, sites, seed));
  surfaceRoads(streetsOf(first), tiles, sites, SIZE);
  wearAtStops(tiles, sites, stopsFor(world.towns));
  surfaceStreets(streetsOf(first), tiles, sites, SIZE);
  const s = new Streets(lots, {
    bridges,
    ground: (x, y) => tiles[y * SIZE + x],
    site: (x, y) => sites[y * SIZE + x],
    stands: townStands(world),
    towns: world.towns,
    world,
  });
  s.mark(ranges(s));
  return s;
}

test("a vehicle fits along the full length of every street through a market", () => {
  const s = survey();
  s.filled(36);
  for (const { town, lanes } of world.highStreets ?? []) {
    for (const lane of lanes) {
      const length = edgeLength(lane);
      for (let d = 0; d <= length; d += 0.25) {
        const { x, y } = along(lane, d);
        if (!s.room(x * 16, y * 16, 6)) throw Error(`Blocked street in ${town.name} at ${x},${y}`);
      }
    }
  }
});

test("the first shops have passing trade on real lanes, before any deliveries", () => {
  for (const seed of [3, 19, 77, 215, 873, 2481, 5429, 10007]) {
    const streets = survey(seed);
    Array.from(errands(streets));
    const reachesGate = (p: Point) => Math.abs(p.x / 16 - WEST_GATE.x) < 11 && Math.abs(p.y / 16 - WEST_GATE.y) < 10;
    const local = [...streets.residents.values()].filter(
      ({ home, resident }) => !home.stage && resident.steps.some(reachesGate),
    );
    expect(local.length).toBeGreaterThanOrEqual(3);
    for (const { resident } of local) {
      const steps = resident.steps;
      for (const [i, p] of steps.entries()) {
        expect(streets.lane(Math.floor(p.x / 16), Math.floor(p.y / 16))).toBe(true);
        const q = steps[i + 1];
        if (q) expect(Math.hypot(p.x - q.x, p.y - q.y)).toBe(16);
      }
    }
    for (let second = 0; second < 60; second++) {
      const passers = local.filter(({ resident }) => {
        const at = resident.pose(second);
        return at.opacity > 0.5 && reachesGate(at);
      });
      expect(passers.length).toBeGreaterThan(0);
      expect(new Set(passers.map(({ resident }) => resident.who)).size).toBe(passers.length);
    }
  }
}, 10000);

test("all dens fit on dry public land, with a way round the flags in every city", () => {
  for (const seed of [3, 19, 77, 215, 873, 2481, 5429, 10007]) {
    const s = survey(seed);
    expect(openLand(s, new Walk(s).body)).toBeFalse();
    expect(s.places).toHaveLength(grounds.length + world.towns.length - 1);
    expect(new Set(s.places.filter((p) => !p.danger).map((p) => p.beast)).size).toBe(beasts.length);
    for (const p of s.places) {
      expect(near(s.places, p.post, 35)).toBeUndefined();
      expect(openLand(s, p.post)).toBeTrue();
      expect(near(s.places, p)).toEqual(p);
      const n = Math.ceil((p.radius * 1.16) / 16) + 2;
      for (let j = -n; j <= n; j++)
        for (let i = -n; i <= n; i++) {
          const at = { x: p.x + i * 16, y: p.y + j * 16 };
          if (edge(p, at) <= 0 && !s.meadow(Math.floor(at.x / 16), Math.floor(at.y / 16)))
            throw Error("Fighting on crops, trees or a garden at " + p.name + " in " + seed);
          if (edge(p, at) <= 24 && !s.wild(Math.floor(at.x / 16), Math.floor(at.y / 16)))
            throw Error("Lost public verge at " + p.name + " in " + seed);
        }
    }
  }
});

test("walk both ways between the city and every gate and sign without crossing the flags", () => {
  const s = survey(),
    walk = new Walk(s);
  const gates = world.sites.map((site) => {
    const gate = approach(s, site);
    if (!gate) throw Error(site.name);
    expect(openLand(s, gate)).toBeFalse();
    return gate;
  });
  const tried = new Set<string>();
  const check = (name: string, from: Point, to: Point) => {
    const path = safeWay(walk.solid, s.places, from, to);
    let at = { x: from.x, y: from.y };
    for (const stop of s.trails?.way(at, to) ?? []) {
      // Roads share most of their legs. Search each directed stretch once.
      const key = [at.x, at.y, stop.x, stop.y].join(",");
      if (!tried.has(key)) {
        tried.add(key);
        const way = findWay(path, at, stop, 12000);
        if (!way.whole) throw Error("Walk for " + name + " stopped before " + JSON.stringify(stop));
        if (way.points.some((p) => near(s.places, p))) throw Error("Entered a hunt walking to or from " + name);
      }
      at = stop;
    }
    expect([at.x, at.y]).toEqual([to.x, to.y]);
  };
  for (const p of [...gates, ...s.places.map(({ name, post }) => ({ name, x: post.x, y: post.y }))]) {
    check(p.name, walk.body, p);
    check(p.name, p, walk.body);
  }
}, 15000);

function roundTrip(s: Streets, a: Point, b: Point) {
  for (const [from, to] of [
    [a, b],
    [b, a],
  ] as const) {
    for (const model of [null, ...vehicles]) {
      const w = new Walk(s);
      w.place(from, 0);
      if (model) {
        w.car = motor({ ...apron(model, "Juniper"), ...from });
        w.car.driving = true;
      }
      w.input({ kind: "travel", ...to });
      for (let i = 0; i < 30 * 300 && (w.body.going || w.drive.goal || w.car?.speed); i++) w.step(1 / 30);
      expect(Math.hypot(w.body.x - to.x, w.body.y - to.y)).toBeLessThan(20);
    }
  }
}

test("a pin across the river uses the bridge even when the nearest junction is on this bank", () => {
  const s = survey();
  s.boundaries([]);
  roundTrip(s, { x: 1252 * 16, y: 2237 * 16 }, { x: 1277 * 16, y: 2151 * 16 });
});

test("reach the island from open land on both sides of the timber crossing, leaving the water either side impassable", () => {
  const s = survey();
  const island = { x: 973 * 16, y: 1625 * 16 };
  const link = islandAt(bridges, island);
  if (!link) throw Error("No path onto the island");
  expect(islandAt(bridges, { x: link.land.x * 16, y: link.land.y * 16 })).toBeUndefined();
  const a = Math.min(link.isle.x, link.land.x),
    b = Math.max(link.isle.x, link.land.x);
  let river = false;
  for (let i = a; i <= b; i++) {
    const { y } = link.land;
    expect(s.tyre(i * 16, y * 16)).toBeTrue();
    if (s.ground(Math.floor(i), Math.floor(y)) === "bank") {
      river = true;
      expect(s.surface(i * 16, y * 16)).toBe(2);
      expect(s.trails?.bed.covers(i, y + 3)).toBeFalse();
    }
  }
  expect(river).toBeTrue();
  roundTrip(s, { x: (link.land.x + 30) * 16, y: (link.land.y + 24) * 16 }, island);
});

test("a strip of reeds is rough going, but only the river requires a deck", () => {
  const s = new Streets([], { ground: (x) => (x > 0 ? 4 : 8), site: () => 0, stands: [] });
  expect(s.tyre(0, 0)).toBeTrue();
  expect(s.surface(0, 0)).toBe(0);
  expect(s.tyre(16, 0)).toBeFalse();
});

test("take the wheel at the garage, reach gates across the bridges and turn round on narrow lanes", () => {
  const s = survey();
  for (const model of vehicles) {
    for (const id of [0, 15, 69, 74, 81, 188]) {
      const site = world.sites[id];
      const gate = site && approach(s, site);
      if (!gate) throw Error("Missing gate " + id);
      const car = motor(apron(model, "Marigold"));
      const bay = { x: car.x, y: car.y };
      const walk = new Walk(s);
      walk.gates = [gate];
      walk.car = car;
      walk.body.put(car.x, car.y);
      car.driving = true;
      const arrive = (p: Point) => {
        let ticks = 0;
        while ((walk.drive.goal || car.speed) && ticks++ < 30 * 300) {
          walk.step(1 / 30);
          if (near(s.places, car)) throw Error("Drove into a hunt heading to or from " + gate.name);
        }
        expect(walk.drive.bumps).toBe(0);
        expect(walk.drive.goal).toBeNull();
        expect(Math.hypot(car.x - p.x, car.y - p.y)).toBeLessThan(20);
        expect(car.speed).toBe(0);
        expect(car.driving).toBeTrue();
      };
      walk.input({ kind: "gate", index: id });
      expect(walk.drive.goal).toEqual({ x: gate.x, y: gate.y });
      arrive(gate);
      walk.input({ kind: "tap", ...bay });
      arrive(bay);
      walk.input({ kind: "use" });
      walk.step(1 / 30);
      expect(car.driving).toBeFalse();
      expect(s.tyre(walk.body.x, walk.body.y)).toBeTrue();
    }
  }
});

test("a roadside board reads from the driver’s seat and on foot, then follows the branch that was pressed", () => {
  const s = survey();
  const posts = s.actions.outdoors.filter((p) => p.fromSeat && p.fixture);
  expect(posts.length).toBeGreaterThan(0);
  for (const post of posts) {
    const road = post.destination;
    for (const model of [undefined, ...vehicles]) {
      const w = new Walk(s, undefined, { x: road.x / 16, y: road.y / 16 });
      if (model) {
        w.car = motor({ ...apron(model, "Juniper"), ...road });
        w.car.driving = true;
      }
      w.input({ kind: "tap", x: post.x, y: post.y - 26 });
      for (let i = 0; i < 30 && !w.conversation; i++) w.step(1 / 30);
      const offers = w.conversation?.choices ?? [];
      expect(offers.length).toBeGreaterThanOrEqual(2);
      const index = offers.length - 1;
      const to = offers[index]?.towards;
      if (!to) throw Error("Missing destination at " + post.x + "," + post.y);
      w.input({ kind: "reply", index });
      expect(w.conversation).toBeNull();
      if (model) expect(w.drive.goal).toEqual(to);
      else expect(w.body.goingTo).toMatchObject(to);
    }
  }
});

test("leave the bridge for the west lane with room to swing both axles round", () => {
  const s = survey();
  const base = { x: 742 * 16, y: 1220 * 16 };
  const post = s.actions.outdoors.find((p) => p.fromSeat && p.destination.x === base.x && p.destination.y === base.y);
  const site = world.sites.find((q) => q.name === "Elm Thicket");
  const gate = site && approach(s, site);
  if (!post || !gate) throw Error("Missing bridge or lane");
  for (const model of vehicles)
    for (const angle of [0, -Math.PI / 2, -Math.PI / 4]) {
      const car = motor({ ...apron(model, "Marigold"), ...base, angle });
      const w = new Walk(s);
      w.car = car;
      car.driving = true;
      w.body.put(car.x, car.y);
      w.input({ kind: "tap", x: post.x, y: post.y - 26 });
      w.step(1 / 30);
      const index = w.conversation?.choices.findIndex((c) => c.towards?.x === gate.x && c.towards.y === gate.y) ?? -1;
      expect(index).toBeGreaterThanOrEqual(0);
      w.input({ kind: "reply", index });
      for (let i = 0; i < 30 * 35 && (w.drive.goal || car.speed); i++) w.step(1 / 30);
      expect(w.drive.bumps).toBe(0);
      expect(Math.hypot(car.x - gate.x, car.y - gate.y)).toBeLessThan(16);
    }
});

test("steering, braking and the keys take over from directions immediately", () => {
  const s = survey();
  const model = vehicles[0],
    site = world.sites[188];
  if (!model || !site) throw Error();
  const gate = approach(s, site);
  if (!gate) throw Error();
  const walk = new Walk(s);
  walk.car = motor(apron(model, "Marigold"));
  walk.car.driving = true;
  walk.gates = [gate];
  for (const input of [{ kind: "wheel", x: -1, y: -1 }, { kind: "steer", x: 1, y: 0 }, { kind: "use" }] as const) {
    walk.input({ kind: "gate", index: site.id });
    walk.step(1 / 30);
    expect(walk.drive.goal).toBeTruthy();
    walk.input(input);
    expect(walk.drive.goal).toBeNull();
    walk.step(1 / 30);
    expect(walk.drive.goal).toBeNull();
  }
  for (let i = 0; i < 60; i++) walk.step(1 / 30);
  expect(walk.car.driving).toBeFalse();
});

test("a lone walker can hunt and get every maker’s lesson without crossing red flags", () => {
  const s = survey(),
    walk = new Walk(s),
    field = new Field(s.places),
    p = field.join(walk);
  for (const piece of ["mallet", "canvas", "work"] as const) collectPiece(p.book, piece);
  p.load(p.book);
  let frame = 0;
  const time = () => Math.round((frame * 1000) / 30);
  function press(key: StreetInput) {
    if (!field.input(p, key, time())) walk.input(key, time() / 1000);
  }
  function tick() {
    frame++;
    walk.step(1 / 30);
    field.advance(time());
    if (p.place?.danger) throw Error("Strayed into " + p.place.name);
    if (frame > 30 * 1800) throw Error("Walk stopped in " + walk.district);
  }
  function follow(key: StreetInput) {
    press(key);
    do tick();
    while (p.at.going);
  }
  function visit(maker: Bench) {
    follow({ kind: "track", index: trailTo[maker] });
    expect(walk.conversation?.bench).toBe(maker);
    const show = (name: string) => {
      const index = walk.conversation?.choices.findIndex((c) => c.label === name) ?? -1;
      expect(index).toBeGreaterThanOrEqual(0);
      follow({ kind: "reply", index });
    };
    show("Show samples");
    for (const specimen of beasts) {
      if (!p.book.samples[specimen]) continue;
      const offer = walk.conversation?.choices.findIndex((c) => c.specimen === specimen) ?? -1;
      if (offer >= 0) {
        follow({ kind: "reply", index: offer });
        if (walk.conversation?.choices.some((c) => c.label === "Show another")) show("Show another");
      }
      for (const product of products) {
        if (canTeach(maker, product) && specimen === patterns[product].sample) {
          expect(p.book.notes).toContain(lessonKey(maker, specimen));
          expect(hasLesson(p.book.notes, product)).toBe(true);
        }
      }
    }
  }
  function hunt(beast: Beast) {
    const place = s.places.find((c) => c.beast === beast && !c.danger);
    if (!place) throw Error("No hunt for " + beast);
    const count = p.book.samples[beast];
    follow({ kind: "track", index: place.id });
    follow({ kind: "use" });
    expect(walk.conversation?.who).toBe(place.name);
    follow({ kind: "reply", index: 0 });
    const start = time();
    while (p.book.samples[beast] === count && time() - start < 60000) {
      if (p.place !== place) throw Error("Out of " + place.name + " " + p.notice?.text);
      const m = field.view(p, []).creatures.find((body) => body.id === place.id);
      if (!m) throw Error("No creature at " + place.name);
      const t = m.tell;
      if (t && reaches(t, p.at) && t.end >= time() && t.end - time() < 150 && p.step <= time())
        press({ kind: "dodge", x: 0, y: 0 });
      else if (m.life && !p.at.going && time() >= p.strike && frame % 5 === 0) press({ kind: "strike", x: 0, y: 0 });
      tick();
    }
    expect(p.book.samples[beast]).toBe(count + 1);
    // The trip back unlocks as the sample reaches the traveller.
    for (let i = 0; i < 24; i++) tick();
  }
  hunt("burr");
  visit("garage");
  hunt("burr");
  hunt("moth");
  hunt("moth");
  visit("tailor");
  visit("clock");
  hunt("hart");
  hunt("hart");
  visit("clock");
  for (const id of beasts) if (!p.book.samples[id] && products.some((k) => patterns[k].sample === id)) hunt(id);
  visit("garage");
  hunt("bell");
  hunt("burr");
  for (const maker of benches) visit(maker.id);
  expect(rankOf(p.book)).toBe(ranks.length - 1);
  expect(p.book.made).toHaveLength(3);
  for (const product of products) expect(hasLesson(p.book.notes, product)).toBe(true);
}, 15000);
