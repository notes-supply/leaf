import { expect, test } from "bun:test";

import { PLACES } from "@sequoia-leaf/core/places.ts";
import { apron, motor } from "@sequoia-leaf/country/city/buggy.ts";
import { Errand } from "@sequoia-leaf/country/city/errands.ts";
import { along, plan } from "@sequoia-leaf/country/city/plan.ts";
import { edge, rim } from "@sequoia-leaf/country/city/range.ts";
import { hostAt, shopTrail, stairs, Streets, threshold, trailTo, Walk } from "@sequoia-leaf/country/city/walk.ts";
import { answering, sliceBegins } from "@sequoia-leaf/country/figure/asking.ts";
import { firstBeast, unmarkedModel } from "@sequoia-leaf/factory/field.ts";
import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";
import { type Building, REDWOOD, type Shop, WEST_GATE } from "@sequoia-leaf/world/city";

import { signBounds } from "../art/gate-sign.ts";
import { named, placedUnder, walkerBounds } from "../country-behind.ts";
import { placeLabels } from "../country/card.ts";
import { landmarks, waypoint } from "../country/landmarks.ts";
import { halt, releaseSteering } from "../figure/you.ts";
import { flagPositions } from "./clearing.ts";
import { city } from "./state.ts";

const inn: Shop = {
  x: WEST_GATE.x - 5,
  y: WEST_GATE.y - 13,
  w: 10,
  h: 8,
  ward: 0,
  floors: 3,
  use: "inn",
  look: 1,
  stage: 0,
};
const later: Building = { ...inn, y: WEST_GATE.y + 2, stage: 1, use: "terrace" };
const street = () => new Streets([inn, later], { site: () => 0, ground: () => 0, stands: [] });
function play(w: Walk, seconds = 2) {
  for (let i = 0; i < 60 * seconds; i++) w.step(1 / 60);
}

test("the inn board stays clear of the walker and still leads to the door at street and phone map scales", () => {
  const restore = standInCanvases(new FakeCard());
  try {
    for (const [px, dpr] of [
      [9, 1],
      [2, 2],
    ] as const) {
      const walk = new Walk(street());
      const d = threshold(inn);
      walk.map = px === 2;
      walk.body.put(d.x, d.y - 28);
      const k = px / 16;
      const left = walk.body.drawX - 390 / k,
        top = walk.body.drawY - 620 / k;
      const targets: unknown[] = [];
      walk.send = (input) => {
        targets.push(input);
        return false;
      };
      const scale = Math.round(dpr * 1.5);
      const project = (x: number, y: number) => ({ x: (x * 16 - left) * k, y: (y * 16 - top) * k });
      const foot = project(walk.body.drawX / 16, walk.body.drawY / 16);
      const screen = { w: 780, h: 1328, pxPerTile: px, clear: [], walker: walkerBounds(foot, scale, k) };
      const signs = placeLabels(
        landmarks(walk.streets, null, px),
        screen,
        (l) => {
          const { width, height, ax, post } = signBounds(l.text, l.sign);
          return {
            w: width * scale,
            h: height * scale,
            ax: ax * scale,
            post: post * scale,
            postX: -scale,
            postW: 3 * scale,
          };
        },
        project,
      );
      const old = { ...named };
      try {
        Object.assign(named, { placed: signs, kx: dpr, ky: dpr, left: 0, top: 0 });
        for (const {
          board: [x, y, width, height],
        } of signs) {
          const aim = placedUnder((x + width / 2) / dpr, (y + height / 2) / dpr)?.walk;
          if (aim) walk.input(aim);
        }
        const trail = { kind: "track", index: shopTrail(inn.use) } as const;
        expect(targets).toContainEqual(trail);
        const arriving = new Walk(walk.streets);
        arriving.body.put(d.x, d.y + 32);
        arriving.input(trail);
        play(arriving);
        expect(arriving.room).toBe(inn);
        expect(placedUnder(foot.x / dpr, foot.y / dpr)).toBeNull();
      } finally {
        Object.assign(named, old);
      }
    }
  } finally {
    restore();
  }
});

test("reading the map leaves the route open, steering still lets go and a real halt still stops", () => {
  const away = city.walk;
  try {
    const w = (city.walk = new Walk(street()));
    const d = threshold(inn);
    w.go({ x: d.x, y: d.y - 20 });
    play(w, 0.1);
    releaseSteering();
    expect(w.body.going).toBeTrue();
    play(w);
    expect(w.room).toBe(inn);
    w.steer(0, 1);
    play(w, 0.1);
    releaseSteering();
    play(w, 0.3);
    expect(w.body.standing).toBeTrue();
    w.go(d);
    halt();
    expect(w.body.going).toBeFalse();
  } finally {
    city.walk = away;
  }
});

test("checking the map while driving keeps a course but releases a held accelerator", () => {
  const away = city.walk;
  try {
    const w = (city.walk = new Walk(street()));
    const car = (w.car = motor(apron(unmarkedModel(), "Juniper")));
    car.driving = true;
    const goal = { x: car.x + 450, y: car.y };
    w.input({ kind: "travel", ...goal });
    expect(w.tilesLeft()).toBeNull();
    play(w, 0.15);
    releaseSteering();
    expect(w.drive.goal).toEqual(goal);
    expect(w.tilesLeft()).toBeGreaterThan(23);
    play(w, 4);
    expect(Math.abs(car.x - goal.x)).toBeLessThan(12);
    expect(w.tilesLeft()).toBe(0);
    w.input({ kind: "wheel", x: 0, y: -1 });
    play(w, 0.2);
    expect(car.speed).toBeGreaterThan(0);
    releaseSteering();
    play(w, 0.1);
    expect(car.speed).toBe(0);
  } finally {
    city.walk = away;
  }
});

test("the map waits for the detour around the inn and sheds each bend behind your feet", () => {
  const w = new Walk(street());
  const destination = { x: threshold(inn).x, y: (inn.y - 2) * 16 };
  const straight = Math.ceil(Math.hypot(w.body.x - destination.x, w.body.y - destination.y) / 16);
  const ahead: { x: number; y: number }[] = [];
  w.go(destination);
  const delay = answering.after;
  try {
    answering.after = 2;
    for (let frame = 0; frame < 3; frame++) {
      expect(w.body.goingTo).toEqual(destination);
      expect(w.tilesLeft((p) => ahead.push(p))).toBeNull();
      expect(ahead).toHaveLength(0);
      sliceBegins(Infinity);
      w.step(1 / 60, true);
    }
  } finally {
    answering.after = delay;
    sliceBegins();
  }
  const left = w.tilesLeft((p) => ahead.push(p));
  if (left === null) throw Error("No distance for a known course");
  expect(left).toBeGreaterThan(straight);
  expect(ahead.at(-1)).toEqual(destination);
  expect(ahead.length).toBeGreaterThan(1);
  play(w, 1.6);
  expect(w.tilesLeft()).toBeLessThan(left);
  const turns: typeof ahead = [];
  w.tilesLeft((p) => turns.push(p));
  expect(turns).not.toContainEqual(ahead[0]);
  w.steer(1, 0);
  expect(w.tilesLeft()).toBe(0);
});

test("a person walks freely in the country, through a real door, back out and round the walls", () => {
  const w = new Walk(street());
  const d = threshold(inn);
  w.steer(0, -1);
  play(w, 0.6);
  expect(w.room).toBeNull();
  const before = w.body.y;
  play(w, 0.25);
  expect(w.room).toBe(inn);
  expect(before - w.body.y).toBeCloseTo(28, 0);
  w.steer(0, 1);
  play(w, 1);
  expect(w.room).toBeNull();
  expect(w.body.y).toBeGreaterThan(d.y);
  w.steer(0, 0);
  w.go({ x: d.x - 38, y: d.y + 12 });
  play(w);
  w.steer(0, -1);
  play(w, 0.5);
  expect(w.room).toBeNull();
  expect(w.body.y).toBeGreaterThanOrEqual(d.y);
});
test("a tap walks to the innkeeper and both flights, each room keeps its own people and way home", () => {
  const w = new Walk(street());
  const d = threshold(inn),
    h = hostAt(inn),
    s = stairs(inn);
  w.tap(d.x, d.y - 22);
  play(w);
  expect(w.room).toBe(inn);
  w.tap(h.x, h.y - 8);
  play(w);
  expect(w.conversation?.who).toBe("Nell");
  w.tap(h.x, h.y);
  expect(w.conversation).toBeNull();
  for (const [floor, name] of [
    [1, "Otto"],
    [2, "Bea"],
  ] as const) {
    w.tap(s.x, s.y - 14);
    play(w);
    expect(w.floor).toBe(floor);
    const guest = hostAt(inn, floor);
    w.tap(guest.x, guest.y);
    play(w);
    expect(w.conversation?.who).toBe(name);
    w.conversation = null;
  }
  w.go({ x: d.x, y: d.y + 15 });
  play(w);
  expect(w.room).toBe(inn);
  for (const floor of [1, 0]) {
    w.tap(s.x, s.y + 12);
    play(w);
    expect(w.floor).toBe(floor);
  }
  w.tap(d.x, d.y + 12);
  play(w);
  expect(w.room).toBeNull();
  expect(w.body.x).toBe(d.x);
});
test("the next street waits for a walker to step clear of the new foundations", () => {
  const s = street();
  const w = new Walk(s);
  w.steer(0, 1);
  play(w, 1);
  s.filled(3, w.body);
  expect(s.stage).toBe(0);
  w.steer(1, 0);
  play(w, 2);
  s.filled(3, w.body);
  expect(s.stage).toBe(1);
});

test("a route home walks down both flights and through the door, and can be interrupted on the landing", () => {
  const d = threshold(inn),
    s = stairs(inn);
  const gate = { x: d.x + 54, y: d.y + 92, site: 2, name: "Moor" };
  const fromTop = () => {
    const w = new Walk(street());
    w.gates = [gate];
    w.place({ x: s.x, y: s.y + 19 }, 2);
    play(w, 0.4);
    w.input({ kind: "gate", index: 2 });
    return w;
  };
  const walk = fromTop();
  const levels = new Set<number>();
  let cameThrough = false;
  for (let i = 0; i < 360; i++) {
    walk.step(1 / 60);
    if (walk.room) levels.add(walk.floor);
    if (Math.abs(walk.body.y - d.y) < 3 && Math.abs(walk.body.x - d.x) < 12) cameThrough = true;
  }
  expect([...levels]).toEqual([2, 1, 0]);
  expect(cameThrough).toBeTrue();
  expect(walk.gateNearby()).toBe(gate);
  const stop = fromTop();
  for (let i = 0; i < 60 && stop.floor === 2; i++) stop.step(1 / 60);
  expect(stop.floor).toBe(1);
  stop.input({ kind: "stop" });
  play(stop);
  expect(stop.floor).toBe(1);
  expect(stop.room).toBe(inn);
});

test("a shortcut to a maker from upstairs reaches their actual counter", () => {
  const other: Shop = { ...inn, use: "tailor", x: inn.x + 13, w: 8, floors: PLACES.tailor.rooms.length };
  const w = new Walk(new Streets([inn, other], { site: () => 0, ground: () => 0, stands: [] }));
  w.place(stairs(inn), 2);
  play(w, 0.4);
  w.input({ kind: "track", index: trailTo.tailor });
  play(w, 8);
  expect(w.room).toBe(other);
  expect(w.floor).toBe(0);
  expect(w.conversation?.who).toBe(PLACES.tailor.host);
});

test("mark an open patch on the map, see the red flags before setting off and stop clear of a bank", () => {
  const restore = standInCanvases(new FakeCard());
  try {
    const p = { x: 1208, y: 1208 };
    const s = new Streets([], { site: () => 0, ground: (x) => (x < 72 ? 4 : 0), stands: [] });
    s.mark([
      { id: 0, name: "The cut", beast: firstBeast, danger: true, ...p, radius: 32, post: { x: p.x, y: p.y + 80 } },
    ]);
    const w = new Walk(s);
    w.place({ x: p.x, y: p.y + 96 }, 0);
    const pin = waypoint(s, null, p);
    expect(pin?.text).toContain("PvP");
    expect(w.body.going).toBeFalse();
    if (!pin?.walk) throw Error("missing map directions");
    w.input({ kind: "travel", x: p.x, y: p.y });
    play(w);
    expect(w.body.y).toBeGreaterThan(p.y + 40);
    w.input(pin.walk);
    play(w);
    expect(Math.hypot(w.body.x - p.x, w.body.y - p.y)).toBeLessThan(3);
    const ride = motor(apron(unmarkedModel(), "Juniper"));
    ride.driving = true;
    const bank = waypoint(s, ride, { x: 72 * 16 - 4, y: p.y });
    expect(bank?.text).toBe("Drive here");
    expect(bank?.x).toBeGreaterThan(72);
    expect(waypoint(s, null, { x: 60 * 16, y: p.y })).toBeNull();
    expect(waypoint(s, null, { x: 100 * 16, y: p.y })?.text).toBe("Walk here");
  } finally {
    restore();
  }
});

test("walk and drive over vacant country without entering an estate or losing a hunting reserve", () => {
  const d = threshold(inn);
  const g = { x: d.x + 160, y: d.y + 40 };
  const tile = Math.floor(g.x / 16);
  const streets = new Streets([], {
    site: (x) => (x === tile ? 2 : x === tile + 2 ? 5 : 0),
    ground: (_x, y) => (y === Math.floor(g.y / 16) + 1 ? 4 : 0),
    stands: [],
  });
  const w = new Walk(streets);
  w.place({ x: g.x - 12, y: g.y }, 0);
  expect(w.solid.at(g.x + 8, g.y)).toBe("estate");
  streets.boundaries([4]);
  expect(w.solid.at(g.x + 8, g.y)).toBeNull();
  expect(streets.room(g.x + 8, g.y, 5)).toBeTrue();
  expect(streets.wild(tile, Math.floor(g.y / 16))).toBeFalse();
  expect(w.solid.at(g.x + 40, g.y)).toBe("estate");
  expect(w.solid.at(g.x + 8, g.y + 16)).toBe("bank");
  w.input({ kind: "travel", x: g.x + 18, y: g.y });
  play(w);
  expect(w.body.x).toBeGreaterThan(g.x + 16);
  const old = w.solid.version();
  streets.boundaries([1, 4]);
  expect(w.solid.version()).not.toBe(old);
  expect(w.solid.at(g.x + 8, g.y)).toBe("estate");
  expect(streets.room(g.x + 8, g.y, 5)).toBeFalse();
  const current = w.solid.version();
  streets.boundaries([1, 4]);
  expect(w.solid.version()).toBe(current);
});

for (const shop of Object.values(PLACES)) {
  const use = shop.id;
  test("the door, each host and both directions on the stairs at " + use, () => {
    const [, , width, height] = shop.site;
    const b = {
      ...inn,
      use,
      x: WEST_GATE.x - width / 2,
      w: width,
      h: height,
      floors: shop.rooms.length,
    };
    const walk = new Walk(new Streets([b], { site: () => 0, ground: () => 0, stands: [] }));
    const d = threshold(b),
      s = stairs(b);
    walk.act();
    play(walk);
    expect(walk.room).toBe(b);
    for (let n = 0; n < b.floors; n++) {
      if (n) {
        walk.tap(s.x, s.y - 10);
        play(walk);
        expect(walk.floor).toBe(n);
      }
      const person = hostAt(b, n);
      walk.tap(person.x, person.y - 6);
      play(walk);
      expect(walk.conversation?.who).toBeTruthy();
      walk.input({ kind: "close" });
      const layout = plan(b, n);
      for (const fixture of layout.fittings) {
        if (fixture.kind.interaction !== "bells") continue;
        walk.tap(b.x * 16 + along(layout, fixture.x + fixture.w / 2), b.y * 16 + fixture.y + fixture.h / 2);
        play(walk);
        const ring = (index: number) => walk.input({ kind: "reply", index });
        expect(walk.conversation?.choices).toHaveLength(3);
        for (const i of [1, 1, 1, 1]) ring(i);
        expect(walk.visit.tune).toBeFalse();
        const notes = [];
        for (const i of [0, 1, 2, 0]) {
          ring(i);
          notes.push(walk.conversation?.notes?.[0]);
        }
        expect(notes).toEqual([0, 7, 3, 0]);
        expect(walk.visit.tune).toBeTrue();
        walk.input({ kind: "close" });
      }
    }
    for (let n = b.floors - 2; n >= 0; n--) {
      walk.tap(s.x, s.y + 12);
      play(walk);
      expect(walk.floor).toBe(n);
    }
    walk.tap(d.x, d.y + 12);
    play(walk);
    expect(walk.room).toBeNull();
  });
}

test("a passer-by waits for you to come over, offers directions and goes on again", () => {
  const walk = new Walk(street());
  const from = { x: walk.body.x + 70, y: walk.body.y };
  const path = new Errand([from, { x: from.x + 16, y: from.y }], 0);
  const { pauses } = walk.streets;
  pauses.hold(path.id, 0.1);
  const a = path.pose(0.1, pauses.by.get(path.id));
  expect(path.pose(10.1, pauses.by.get(path.id))).toEqual(a);
  walk.hail(path, a.x, a.y);
  expect(walk.conversation).toBeNull();
  play(walk);
  expect(walk.conversation?.choices[0]?.towards).toEqual(threshold(inn));
  expect(walk.caller?.resident).toBe(path);
  walk.input({ kind: "reply", index: 0 });
  expect(walk.caller).toBeNull();
  pauses.release(10.1, () => false);
  expect(path.pose(10.1, pauses.by.get(path.id)).x).toBeCloseTo(a.x, 3);
  expect(path.pose(10.2, pauses.by.get(path.id)).x).toBeGreaterThan(a.x);
  play(walk, 3);
  expect(walk.room).toBe(inn);
});

test("walk into marsh, but stop before water, rock faces and a member’s plot", () => {
  for (const kind of [4, 7, 8, 10, "plot"]) {
    const streets = new Streets([], {
      ground: (x) => (typeof kind === "number" && x > WEST_GATE.x + 1 ? kind : 0),
      site: (x) => (kind === "plot" && x > WEST_GATE.x + 1 ? 1 : 0),
      stands: [],
    });
    const w = new Walk(streets);
    w.steer(1, 0);
    play(w, 1);
    if (kind === 8) expect(w.body.tile.x).toBeGreaterThan(WEST_GATE.x + 1);
    else expect(w.body.tile.x).toBe(WEST_GATE.x + 1);
  }
});

function councilHall(): Shop {
  const [x, y, w, h] = PLACES.assembly.site;
  return {
    ...inn,
    x: REDWOOD.x + x - w / 2,
    y: REDWOOD.y + y - h,
    w,
    h,
    floors: PLACES.assembly.rooms.length,
    use: "assembly",
  };
}
test("the model’s crank cycles through actual, open doors and leads down the stairs and across town", () => {
  const hall = councilHall();
  const books: Shop = { ...inn, use: "books", x: inn.x - 20 };
  const walk = new Walk(new Streets([hall, inn, books, later], { site: () => 0, ground: () => 0, stands: [] }));
  walk.input({ kind: "track", index: shopTrail(hall.use) });
  play(walk, 11);
  const stair = stairs(hall);
  walk.tap(stair.x, stair.y);
  play(walk);
  expect(walk.floor).toBe(1);
  const model = plan(hall, 1).fittings.find((f) => f.kind.interaction === "model") ?? expect.unreachable("no model");
  const x = hall.x * 16 + model.x + model.w / 2,
    y = hall.y * 16 + model.y + model.h / 2;
  walk.visit.met.add(PLACES.inn.host);
  walk.tap(x, y);
  play(walk);
  const towards = () => walk.conversation?.choices.find((c) => c.towards)?.towards;
  expect(towards()).toEqual(threshold(books));
  expect(walk.conversation?.above.y).toBeLessThanOrEqual(hostAt(hall, 1).y - 26);
  const turn = walk.conversation?.choices.findIndex((c) => !c.towards) ?? -1;
  expect(turn).toBeGreaterThanOrEqual(0);
  walk.input({ kind: "reply", index: turn });
  expect(towards()).toEqual(threshold(inn));
  walk.input({ kind: "reply", index: walk.conversation?.choices.findIndex((c) => !!c.towards) ?? -1 });
  expect(walk.floor).toBe(1);
  play(walk, 16);
  expect(walk.floor).toBe(0);
  expect(walk.room).toBe(inn);
});

test("walk from the gate past the notices, read inside the hall, see the clerk and leave by the same door", () => {
  const hall = councilHall();
  const net = new Streets([inn, later, hall], { site: () => 0, ground: () => 0, stands: [] });
  net.order = { filled: 2, goods: "planks", left: 17 };
  const walk = new Walk(net);
  walk.tap(walk.body.x - 44, walk.body.y + 9);
  play(walk);
  expect(walk.conversation?.choices.map((c) => c.towards)).toContainEqual(threshold(inn));
  walk.input({ kind: "reply", index: 1 });
  expect(walk.conversation?.text).toContain("17");
  const index = walk.conversation?.choices.findIndex((c) => !!c.towards) ?? -1;
  expect(index).toBeGreaterThanOrEqual(0);
  walk.input({ kind: "reply", index });
  expect(walk.room).toBeNull();
  play(walk, 11);
  expect(walk.room).toBe(hall);
  expect(walk.conversation).toBeNull();
  const sign = plan(hall, 0).fittings.find((f) => f.kind.print) ?? expect.unreachable("no sign");
  const xSign = hall.x * 16 + sign.x + sign.w / 2,
    ySign = hall.y * 16 + sign.y - 10;
  expect(walk.hit(xSign, ySign)?.action).toBe("read");
  walk.tap(xSign, ySign);
  play(walk);
  expect(walk.conversation?.reading).toBe(sign.kind.print?.id);
  expect(walk.conversation?.above.y).toBeLessThanOrEqual(hostAt(hall, 0).y - 26);
  expect(walk.conversation?.choices).toHaveLength(0);
  walk.input({ kind: "close" });
  const stair = stairs(hall);
  walk.tap(stair.x, stair.y);
  play(walk);
  expect(walk.floor).toBe(1);
  const host = hostAt(hall, 1);
  walk.tap(host.x, host.y);
  play(walk);
  const order = walk.conversation?.choices.findIndex((c) => c.label === "City orders") ?? -1;
  expect(order).toBeGreaterThanOrEqual(0);
  walk.input({ kind: "reply", index: order });
  expect(walk.conversation?.text).toContain("17");
  walk.input({ kind: "close" });
  walk.tap(stair.x, stair.y);
  play(walk);
  expect(walk.floor).toBe(0);
  const door = threshold(hall);
  walk.tap(door.x, door.y);
  play(walk);
  expect(walk.room).toBeNull();
  expect(walk.body.y).toBeGreaterThan(door.y);
});

test("the hanging sign can be read from the pavement, then its invitation takes you indoors", () => {
  const w = new Walk(street());
  const x = inn.x * 16 + 43,
    y = threshold(inn).y - 26;
  expect(w.hit(x, y)?.action).toBe("read");
  w.tap(x, y);
  expect(w.conversation).toBeNull();
  play(w);
  expect(w.room).toBeNull();
  expect(w.conversation?.choices[0]?.towards).toEqual(threshold(inn));
  w.input({ kind: "reply", index: 0 });
  play(w);
  expect(w.room).toBe(inn);
});

test("the well answers the notes learned in the clock shop", () => {
  const w = new Walk(street());
  w.tap(w.body.x + 43, w.body.y - 36);
  play(w);
  w.input({ kind: "reply", index: 0 });
  expect(w.conversation?.notes).toHaveLength(3);
  const first = w.conversation?.text;
  w.visit.tune = true;
  w.input({ kind: "close" });
  w.input({ kind: "use" });
  play(w);
  w.input({ kind: "reply", index: 0 });
  expect(w.conversation?.notes).toHaveLength(4);
  expect(w.conversation?.text).not.toBe(first);
});

test("the flags mark the boundary and leave a path from the sign to the nest", () => {
  for (const [danger, radius] of [
    [false, 96],
    [false, 160],
    [true, 144],
    [true, 240],
  ] as const) {
    for (let id = 0; id < 48; id++) {
      const a = (id * Math.PI) / 24;
      const place = { x: 208, y: -56, id, name: "Meadow", post: { x: 0, y: 0 }, beast: firstBeast, danger, radius };
      const d = rim(place, a) + 44;
      const dx = Math.round(d * Math.cos(a)),
        dy = Math.round(d * Math.sin(a));
      place.post = { x: place.x + dx, y: place.y + dy };
      const flags = flagPositions(place);
      expect(flags.length).toBeGreaterThan(4);
      for (const f of flags) {
        expect(Math.abs(edge(place, f))).toBeLessThan(1.5);
        const x = f.x - place.x,
          y = f.y - place.y;
        if (x * dx + y * dy <= 0) continue;
        expect(Math.abs(x * dy - y * dx) / Math.hypot(dx, dy)).toBeGreaterThan(20);
      }
    }
  }
});
