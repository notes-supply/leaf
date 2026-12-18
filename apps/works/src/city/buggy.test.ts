import { expect, test } from "bun:test";

import { Drive, fits, motor, type Track, tyreRadius } from "@sequoia-leaf/country/city/buggy.ts";
import { Streets, threshold, Walk } from "@sequoia-leaf/country/city/walk.ts";
import { unmarkedModel } from "@sequoia-leaf/factory/field.ts";
import type { Shop } from "@sequoia-leaf/world/city";

const road: Track = { tyre: () => true, surface: () => 2 };
const start = () => motor({ model: unmarkedModel(), x: 0, y: 0, angle: 0, paint: "Juniper" });

test("steering, braking and reversing cover the same ground at 30, 60 and 144 frames a second", () => {
  function run(hz: number) {
    const car = start(),
      drive = new Drive();
    function hold(x: number, y: number, seconds: number) {
      drive.keys(x, y);
      for (let i = 0; i < seconds * hz; i++) drive.step(car, road, 1 / hz);
    }
    hold(0, -1, 1);
    expect(car.speed).toBeGreaterThan(400);
    hold(1, -1, 0.5);
    expect(car.y).toBeGreaterThan(30);
    hold(0, 1, 1);
    expect(car.speed).toBeLessThan(0);
    hold(0, 0, 0.5);
    expect(car.speed).toBe(0);
    return car;
  }
  const sixty = run(60);
  expect(run(30)).toEqual(sixty);
  expect(run(144)).toEqual(sixty);
});

test("a tap beside a tyre or inside the stopping distance finishes the turn and comes to rest", () => {
  for (const speed of [0, 416])
    for (const range of [18, 32, 55, 80, 240, 500])
      for (let i = 0; i < 24; i++) {
        const angle = (i * Math.PI) / 12;
        const car = start(),
          drive = new Drive();
        car.speed = speed;
        const to = { x: range * Math.cos(angle), y: range * Math.sin(angle) };
        drive.to(to);
        for (let n = 0; n < 60 * 8 && (drive.goal || car.speed); n++) drive.step(car, road, 1 / 60);
        expect(drive.goal).toBeNull();
        expect(car.speed).toBe(0);
        expect(Math.hypot(car.x - to.x, car.y - to.y)).toBeLessThan(6);
      }
});

test("cross a one-tile bridge, stop at a private plot and get back in without standing in water", () => {
  const bridge = new Streets([], {
    ground: (_, y) => (y === 100 ? 5 : 4),
    site: (x) => (x >= 120 ? 1 : 0),
    stands: [],
  });
  const w = new Walk(bridge);
  const car = (w.car = start());
  car.x = 100 * 16;
  car.y = 100 * 16 + 8;
  car.driving = true;
  const play = () => {
    for (let i = 0; i < 120; i++) w.step(1 / 60);
  };
  expect(fits(bridge, car.model, car.x, car.y, 0)).toBe(true);
  expect(fits(bridge, car.model, car.x, car.y, Math.PI / 2)).toBe(false);
  w.input({ kind: "wheel", x: 0, y: -1 });
  play();
  expect(car.x).toBeGreaterThan(119 * 16);
  expect(car.x + 9).toBeLessThan(120 * 16);
  expect(car.speed).toBe(0);
  expect(w.drive.bumps).toBeGreaterThan(0);
  w.input({ kind: "use" });
  play();
  expect(car.driving).toBe(false);
  expect(w.body.y).toBe(car.y);
  expect(w.body.x).toBeLessThan(car.x);
  w.input({ kind: "use" });
  play();
  expect(car.driving).toBe(true);
  expect(w.body.x).toBe(car.x);
});

test("a buggy cannot use a doorway and a new stage leaves room for the front wheels", () => {
  const inn: Shop = { x: 100, y: 100, w: 10, h: 8, floors: 2, stage: 0, use: "inn", ward: 0, look: 1 };
  const street = new Streets([inn, { ...inn, x: 120, stage: 1, use: "terrace" }], {
    ground: () => 0,
    site: () => 0,
    stands: [],
  });
  const w = new Walk(street),
    door = threshold(inn);
  const car = (w.car = motor({
    model: unmarkedModel(),
    x: door.x,
    y: door.y + 100,
    angle: -Math.PI / 2,
    paint: "Cherry",
  }));
  car.driving = true;
  w.input({ kind: "tap", x: door.x, y: door.y - 30 });
  for (let i = 0; i < 100; i++) w.step(1 / 60);
  expect(w.room).toBeNull();
  expect(car.y - door.y).toBeGreaterThanOrEqual(9);
  expect(car.speed).toBe(0);
  expect(street.growingUnder({ x: 120 * 16 - 7, y: door.y - 10 }, 3, tyreRadius(car.model))).toBe(true);
});
