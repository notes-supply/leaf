import { expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { LAND, player, route, run, SITE } from "./routed.ts";
import { give, must } from "./yards.ts";

const resin = F.item("resin");
const reload = (y: F.Yard) => {
  const saved = F.encode(y);
  const back = F.decode(saved, new Map([[LAND.id ?? "", LAND]]));
  if (!back) throw Error("The route did not read");
  expect(F.check(back)).toBe(F.check(y));
  expect(F.encode(back)).toBe(saved);
  return back;
};

function fullRoad(grade: number) {
  const { y, ends } = player(3711, true);
  must(y, { do: "remove", site: SITE, x: 19, y: 18 });
  const [x, z] = y.land.depot;
  if (grade) {
    y.done = F.goalsBelow(10);
    F.reopen(y);
    must(y, { do: "remove", x: x - 2, y: z });
    must(y, { do: "build", kind: "cartdock", x: x - 3, y: z, dir: 0 });
    must(y, { do: "build", kind: "belt", x: x - 2, y: z, dir: 0, grade });
    expect(F.joinDocks(y, { ...ends, drop: ends.drop - 1 }, 3711)).toBeNull();
  }
  const r = route(y);
  r.carts = 60;
  const round = F.routeRound(r.length, r.carts);
  expect(round).toBe(4740);
  let longest = 0;
  let previous = 0;
  const delivered = [];
  let last = 0;
  for (let t = 0; t < r.since + round * 5; t++) {
    while (F.ringSize(r, F.WAITING) < F.CART_HOLDS) F.push(r, F.WAITING, resin);
    F.step(y);
    if (F.ringSize(r, F.WAITING) === 0) {
      if (previous) longest = Math.max(longest, t - previous);
      previous = t;
    }
    if (t >= r.since && (t + 1 - r.since) % round === 0) {
      const total = y.depot[resin] ?? 0;
      delivered.push(total - last);
      last = total;
    }
  }
  return { longest, delivered: delivered.slice(1) };
}

test("60 full carts on 3,711 tiles keep feeding the exit even when the previous cart could only partly unload", () => {
  // Direct to depot is 10/s, grade VII is 20/s. Grade VIII clears a full cart in under 7.9 s.
  expect(fullRoad(0)).toEqual({ longest: 237, delivered: Array(4).fill(4740) });
  expect(fullRoad(7)).toEqual({ longest: 158, delivered: Array(4).fill(9480) });
  expect(fullRoad(8)).toEqual({ longest: 79, delivered: Array(4).fill(12000) });
});

test("a full receiving line holds the fleet to its capacity, then drains every load in order across saves", () => {
  let { y } = player(160, true);
  must(y, { do: "remove", site: SITE, x: 19, y: 18 });
  const ore = F.item("ore");
  const loads = [resin, ore, ore, resin, ore, resin, resin, ore];
  let sent = 0,
    received = 0;
  let resins = 0;
  for (let tick = 0; tick < 5000; tick++) {
    const r = route(y);
    const item = loads[sent];
    if (item !== undefined && !F.ringSize(r, F.WAITING)) {
      for (let i = 0; i < F.CART_HOLDS; i++) F.push(r, F.WAITING, item);
      sent++;
    }
    F.step(y);
    const count = (y.depot[resin] ?? 0) + (y.depot[ore] ?? 0);
    if (count !== received) {
      if (loads[Math.floor(received / F.CART_HOLDS)] === resin) resins++;
      received++;
      expect(y.depot[resin]).toBe(resins);
    }
    if (tick === 2700 || tick === 2911) {
      expect(r.queued?.some(Boolean)).toBe(true);
      y = reload(y);
    }
  }
  expect(received).toBe(loads.length * F.CART_HOLDS);
  expect(route(y).sizes.every((n) => n === 0)).toBe(true);
});

test("switching the queue changes both yards for a running viewer, but unloading it does not", () => {
  const { y } = player(160, true);
  const r = route(y);
  delete r.queued;
  const hands = () => [F.handOf(y), F.yardHandOf(y, null), F.yardHandOf(y, SITE)];
  const old = hands();
  must(y, { do: "queueAtDock", route: r.id, site: SITE });
  const enabled = hands();
  expect(enabled.map((h, i) => h !== old[i])).toEqual([true, true, true]);
  run(y, r.since + F.oneWay(r.length) + 10);
  expect(hands()).toEqual(enabled);
});

test("an older route keeps its timetable until its owner chooses the queue at either end", () => {
  const { y } = player(160, true);
  const r = route(y);
  delete r.queued;
  must(y, { do: "remove", site: SITE, x: 19, y: 18 });
  for (let i = 0; i < F.CART_HOLDS; i++) F.push(r, F.WAITING, resin);
  run(y, r.since);
  const back = reload(y);
  expect(route(back).queued).toBeUndefined();
  expect(give(back, { do: "queueAtDock", route: r.id + 1 })).toMatchObject({ refused: "cannot_queue_at_dock" });
  must(back, { do: "queueAtDock", route: r.id, site: SITE });
  const joined = reload(back);
  expect(route(joined).queued?.some(Boolean)).toBe(false);
  run(joined, F.oneWay(r.length) - 1);
  expect(F.ringSize(route(joined), F.ARRIVED)).toBe(0);
  run(joined, 1);
  expect(F.ringSize(route(joined), F.ARRIVED)).toBe(F.CART_HOLDS);
  must(joined, { do: "queueAtDock", route: r.id });
  expect(F.ringSize(route(joined), F.ARRIVED)).toBe(F.CART_HOLDS);
});

test("switching a backed-up route keeps partial loads in pickup order through a change of dock", () => {
  const { y } = player(160, true);
  const r = route(y);
  delete r.queued;
  must(y, { do: "remove", site: SITE, x: 19, y: 18 });
  const ore = F.item("ore");
  for (let i = 0; i < F.CART_HOLDS; i++) F.push(r, F.WAITING, resin);
  run(y, r.since);
  for (let i = 0; i < F.CART_HOLDS; i++) F.push(r, F.WAITING, ore);
  run(y, F.oneWay(r.length) + F.routeRound(r.length, r.carts) / 2);
  expect(F.ringSize(r, 2)).toBe(50);
  expect(F.ringSize(r, F.ARRIVED)).toBe(200);
  must(y, { do: "queueAtDock", route: r.id });
  const [dx, dz] = y.land.depot;
  must(y, { do: "build", kind: "cartdock", x: dx + 2, y: dz, dir: 2 });
  must(y, { do: "changeDock", route: r.id, tx: dx + 2, ty: dz, swap: null });
  const back = reload(y);
  run(back, F.routeRound(r.length, r.carts) + F.CART_HOLDS);
  expect([back.depot[resin], back.depot[ore]]).toEqual([200, 200]);
});

test("a town route has no receiving dock to change", () => {
  const y = F.create({ seed: 3, tier: 3 });
  y.towns = { names: ["Home", "Saltby"], ways: [null, 1600], orders: [] };
  const [dx, z] = y.land.depot;
  must(y, { do: "build", kind: "loading", x: dx + 4, y: z, dir: 0 });
  must(y, { do: "send", town: 1, x: dx + 4, y: z });
  expect(give(y, { do: "queueAtDock", route: route(y).id })).toMatchObject({ refused: "cannot_queue_at_dock" });
  expect(route(y).queued).toBeUndefined();
});
