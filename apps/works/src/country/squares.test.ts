import { expect, test } from "bun:test";

import { STOPS } from "@sequoia-leaf/core/places.ts";
import { errands } from "@sequoia-leaf/country/city/errands.ts";
import { stopsFor, wearAtStops } from "@sequoia-leaf/country/city/stops.ts";
import { Streets, Walk } from "@sequoia-leaf/country/city/walk.ts";
import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";
import { along, edgeLength, SIZE, STAND, type Stand } from "@sequoia-leaf/world";
import { firstRegion, joinCountry } from "@sequoia-leaf/world/regions";

import { atOnce } from "../steps.ts";
import { paintStands } from "../view/stands.ts";
import { hidesFolk, squaresOf, townStands, waysThrough } from "./squares.ts";

const text = await Bun.file(new URL("../../../../packages/world/data/world.json", import.meta.url)).text();
const world = joinCountry([firstRegion(text)]);
/** A square's stands as a line of text, from its corner. */
const layout = (stands: readonly Stand[], at: { x: number; y: number }): string =>
  stands.map((s) => `${s.kind}@${s.x - at.x},${s.y - at.y}`).join(" ");
const cover = (s: Stand) => ({ x: s.x, y: s.y - STAND[s.kind].reach, w: s.w, h: s.h + STAND[s.kind].reach });

test("through every town the ways keep their whole-tile samples in order, even round bends", () => {
  const through = waysThrough(world);
  const ways = world.edges.flatMap((e) => Array.from({ length: Math.floor(edgeLength(e)) + 1 }, (_, s) => along(e, s)));
  for (const { square } of world.towns) {
    for (const margin of [2, 48]) {
      const x = square.x - margin,
        y = square.y - margin;
      const w = square.w + 2 * margin,
        h = square.h + 2 * margin;
      expect(through({ x, y, w, h })).toEqual(ways.filter((p) => p.x > x && p.x < x + w && p.y > y && p.y < y + h));
    }
  }
});

test("each town's square is laid out from its own number: the same every time, and no two towns alike", () => {
  const again = squaresOf(joinCountry([firstRegion(text)]));
  const seen = new Set<string>();
  for (const [i, sq] of squaresOf(world).entries()) {
    const at = sq.town.square;
    expect(layout(sq.stands, at)).toBe(layout(again[i]?.stands ?? [], at));
    seen.add(layout(sq.stands, at));
    if (sq.front) {
      expect(sq.front.built.filter((s) => s.kind === "workplace")).toHaveLength(1);
      expect(sq.front.built.filter((s) => s.kind === "house")).toHaveLength(2);
      expect(sq.stands.some((s) => s.kind === "stall")).toBe(false);
    } else expect(sq.stands.some((s) => s.kind === "stall" || s.kind === "pavilion")).toBe(true);
  }
  expect(seen.size).toBe(world.towns.length);
});

test("what a square holds stands on it, off the tile grid, apart, and off the paths across its middle", () => {
  for (const sq of squaresOf(world)) {
    const q = sq.town.square;
    const [cx, cy] = [sq.cross.x, sq.cross.y];
    const boxes = sq.stands.map(cover);
    for (const [i, b] of boxes.entries()) {
      expect(b.x >= q.x && b.x + b.w <= q.x + q.w && b.y >= q.y && b.y + b.h <= q.y + q.h).toBe(true);
      expect(b.x > cx || b.x + b.w < cx).toBe(true);
      expect(b.y > cy || b.y + b.h < cy).toBe(true);
      for (const o of boxes.slice(i + 1))
        expect(b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y).toBe(false);
    }
    // Not every stand on a whole tile: the market is set by art pixels.
    expect(sq.stands.some((s) => !Number.isInteger(s.x) || !Number.isInteger(s.y))).toBe(true);
  }
});

test("the lights stay on the left posts of the stalls whichever side the seller stands on", () => {
  const stands = townStands(world).filter((s) => s.kind === "pavilion");
  const streets = new Streets([], { site: () => 0, ground: () => 0, stands, towns: world.towns });
  streets.actions.survey([]);
  const offsets = new Set<number>();
  for (const stall of stands) {
    const x = (stall.x + stall.w / 2) * 16;
    const y = (stall.y + stall.h) * 16;
    const seller =
      streets.actions.outdoors.find((a) => a.x === x && a.y === y && a.trader)?.trader ?? expect.unreachable();
    const flame = seller.light ?? expect.unreachable();
    offsets.add(Math.sign(seller.at.x - x));
    expect(flame.x).toBeGreaterThan(stall.x * 16);
    expect(flame.x).toBeLessThan(stall.x * 16 + stall.w * 4);
    expect(flame.y).toBeLessThan(stall.y * 16);
    expect(flame.y).toBeGreaterThan((stall.y - STAND.pavilion.reach) * 16);
  }
  expect(offsets.size).toBeGreaterThan(1);
});

test("the market still has art for every stand after the hall becomes a building", () => {
  const close = standInCanvases(new FakeCard());
  try {
    const stands = townStands(world);
    const { all, placed } = atOnce(paintStands(stands));
    expect(stands.some((s) => s.kind === "hall")).toBeFalse();
    expect(placed).toHaveLength(stands.length);
    expect(new Set(placed.map((p) => p[2])).size).toBe(all.length);
    const order = stands.toSorted((a, b) => a.y + a.h - (b.y + b.h));
    for (const [i, s] of order.entries()) {
      const [x, y, slot] = placed[i] ?? expect.unreachable();
      expect([x, y]).toEqual([(s.x + s.w / 2) * 16, (s.y + s.h) * 16]);
      expect(all[slot]).toBeDefined();
    }
  } finally {
    close();
  }
});

test("townsfolk pass behind the whole redwood and come out in front of it", () => {
  const tree = world.stands.find((s) => s.kind === "redwood") ?? expect.unreachable("the capital's redwood");
  const hidden = hidesFolk([tree]);
  const x = tree.x + tree.w / 2;
  expect(hidden({ x, y: tree.y - 5 })).toBe(true);
  expect(hidden({ x, y: tree.y - STAND.redwood.reach - 1 })).toBe(false);
  expect(hidden({ x, y: tree.y + tree.h + 0.3 })).toBe(false);
});

test("roadside trades stay clear of all the plots and cart tracks", () => {
  const ways = waysThrough(world);
  const goods = new Set<number>();
  for (const { front, town } of squaresOf(world)) {
    if (!front) continue;
    const q = town.square;
    const traffic = ways({ x: q.x - 10, y: q.y - 10, w: q.w + 20, h: q.h + 20 });
    for (const s of front.built) {
      if (s.kind === "workplace") goods.add(s.look);
      const b = cover(s);
      expect(world.sites.some((o) => b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y)).toBe(
        false,
      );
      if (s.kind === "stock" && !STOPS[s.look]) continue;
      const half = s.kind === "grove" ? 0.65 : s.w / 2;
      expect(
        traffic.some(
          (p) => Math.abs(p.x - s.x - s.w / 2) < half + 0.6 && Math.abs(p.y - s.y - s.h / 2) < s.h / 2 + 0.6,
        ),
      ).toBe(false);
    }
  }
  expect(goods.size).toBe(STOPS.length);
  const stops = stopsFor(world.towns.filter((t) => t.kind !== "capital"));
  const ground = new Uint8Array(SIZE * SIZE),
    sites = new Uint8Array(SIZE * SIZE);
  for (let i = 0; i < stops.length; i += 3) {
    const n = (stops[i] ?? 0) + (stops[i + 1] ?? 0) * SIZE;
    ground[n] = 3;
    ground[n + 1] = 12;
    sites[n + 1] = 9;
    ground[n + 2] = 4;
  }
  wearAtStops(ground, sites, stops);
  for (let i = 0; i < stops.length; i += 3) {
    const n = (stops[i] ?? 0) + (stops[i + 1] ?? 0) * SIZE;
    expect(ground[n]).not.toBe(3);
    expect(ground[n + 1]).toBe(12);
    expect(ground[n + 2]).toBe(4);
  }
});

test("from every delivery road you can walk up to the people, signs, benches and public boxes", () => {
  const streets = new Streets([], { site: () => 0, ground: () => 0, stands: townStands(world), towns: world.towns });
  streets.boards = world.towns.map((t) => ({ filled: 2, goods: "timber", left: 1000 + t.id }));
  for (const _ of errands(streets)) {
    /* survey every street */
  }
  for (const { square: q, id } of world.towns) {
    const start = { x: q.x + q.w / 2 + 0.5, y: q.y + q.h / 2 + 2.5 };
    expect(
      [...streets.residents.values()].some(
        ({ home }) => Math.abs(home.x - start.x) < 24 && Math.abs(home.y - start.y) < 24,
      ),
    ).toBe(true);
    const here = streets.actions.outdoors.filter(
      (a) => Math.abs(a.x / 16 - start.x) < 24 && Math.abs(a.y / 16 - start.y) < 24,
    );
    expect(here.filter((a) => a.action === "post")).toHaveLength(3);
    if (id) expect(here.some((a) => a.action === "work")).toBe(true);
    for (const a of here) {
      const w = new Walk(streets, undefined, start);
      expect(w.hit(a.x, a.y - 7)).toBe(a);
      w.input({ kind: "tap", x: a.x, y: a.y - 7 });
      expect(w.conversation).toBeNull();
      for (let i = 0; i < 600; i++) {
        w.step(1 / 60);
        if (!w.body.going) break;
      }
      if (a.action === "sit") expect(w.seat).toMatchObject({ x: a.x, y: a.y });
      else expect(w.conversation?.text).toBeTruthy();
      if (a.action === "work") {
        expect(w.conversation?.who).toBe(a.trader?.who);
        w.input({ kind: "reply", index: 1 });
      }
      if (a.action === "work" || a.action === "road") {
        expect(w.conversation?.text).toContain(String(1000 + id));
        expect(w.conversation?.choices.some((c) => c.link?.id === "orders" && c.link.index === id)).toBe(true);
      }
      w.stop();
    }
  }
});
