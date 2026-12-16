import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { designYard, gearMill, put, tell } from "./designed.ts";
import { saved as oldYard } from "./yards.ts";

const ore = F.item("ore");
const row = (y: F.Yard, x: number, z: number) => F.holderOf(y, F.at(y, x, z));
function inside(y: F.Yard, x = 38, z = 15): F.Factory {
  const f = F.roomAtTile(y, F.at(y, x, z));
  if (!f) throw new Error("Missing floor");
  return f;
}
function across(n = 40, grade = 1) {
  const y = designYard();
  put(y, "factory", 38, 15, 0);
  const { floor } = inside(y);
  for (let x = 1; x < floor.land.w - 1; x++) put(floor, "belt", x, 7, 0, grade);
  put(y, "crate", 36, 15, 0);
  put(y, "belt", 37, 15, 0, grade);
  for (let j = 0; j < n; j++) F.put(y.holders, row(y, 36, 15), ore);
  return y;
}
const take = (y: F.Yard, x: number) =>
  F.held(y.holders, row(y, x, 15), ore) + Number(y.holders.out[row(y, x, 15)] === ore);
const run = (y: F.Yard, n: number) => {
  for (let j = 0; j < n; j++) F.step(y);
};
function total(y: F.Yard) {
  const f = inside(y);
  return (
    take(y, 36) +
    take(y, 39) +
    f.ports.reduce((n, p) => n + p.count, 0) +
    [y, f.floor].reduce((n, t) => n + t.item.filter((i) => i === ore).length, 0)
  );
}

describe("Factories with live floors", () => {
  test("each commission opens another size with a separate connection for each tile on each face", () => {
    for (const [j, size] of F.FACTORY_SIZES.entries()) {
      const y = designYard(size.tier);
      expect(F.locked(y.open, { build: F.kind(size.kind) })).not.toBeNull();
      const open = designYard(size.tier + 1);
      const kind = F.kind(size.kind);
      const commission = open.done.find((g) => F.GOALS[g]?.tier === size.tier && F.GOALS[g]?.kind === "commission");
      if (commission === undefined) throw new Error("Missing commission");
      expect(F.unlockedBy(commission, open.land)).toContainEqual(expect.objectContaining({ is: "kind", kind }));
      expect([y.open.kinds[kind], open.open.kinds[kind]]).toEqual([0, 1]);
      put(open, size.kind, 38, 15, 0);
      const f = inside(open);
      expect([f.floor.land.w - 2, f.floor.land.h - 2]).toEqual([size.w, size.h]);
      expect(new Set(f.ports.map((p) => p.wall)).size).toBe(4 * (j + 1));
      expect(F.yardAt(open, f.floor.site)).toBe(f.floor);
      expect(open.outposts).toHaveLength(0);
      for (const nested of [F.FACTORY1, F.FACTORY2, F.FACTORY3, F.BOX])
        expect(F.build(f.floor, nested, 2, 2, 0, Infinity).ok).toBeFalse();
    }
  });
  test("nothing disappears into an empty shell", () => {
    const y = designYard();
    put(y, "factory", 38, 15, 0);
    put(y, "crate", 37, 15, 0);
    F.put(y.holders, row(y, 37, 15), ore);
    run(y, 16);
    expect(take(y, 37)).toBe(1);
  });
  test("a closed exit backs up the real line. Reconnecting it sends all the ore home", () => {
    const y = across();
    run(y, 230);
    expect(inside(y).floor.item.includes(ore)).toBeTrue();
    expect(take(y, 36)).toBeGreaterThan(0);
    expect(total(y)).toBe(40);
    put(y, "crate", 39, 15, 0);
    run(y, 250);
    expect(take(y, 39)).toBe(40);
    expect(total(y)).toBe(40);
  });
});

test("a jam across a wall and a part tick on its clock survive closing and reopening the Works", () => {
  const y = across(40, 5),
    f = inside(y);
  F.setClocks(y, [f.tile], { n: 1, d: 2 });
  run(y, 121);
  const text = F.encode(y);
  const other = F.decode(text, y.land);
  if (!other) throw new Error("Cannot reopen a factory");
  expect(inside(other).floor.site).toBe(f.floor.site);
  expect(F.check(other)).toBe(F.check(y));
  expect(total(other)).toBe(40);
  expect(F.encode(other)).toBe(text);
  for (const a of [y, other]) put(a, "crate", 39, 15, 0);
  for (let j = 0; j < 180; j++) {
    F.step(y);
    F.step(other);
    expect(total(other)).toBe(40);
    expect(F.check(other)).toBe(F.check(y));
  }
  expect(take(other, 39)).toBe(40);
  expect(F.bytesHeld(other)).toBeGreaterThan(F.bytesHeld(designYard()));
});

function ask(y: F.Yard, what: Record<string, unknown>, coins = Infinity) {
  const cmd = F.readCommand({ ...what, tick: y.tick, id: "try" + y.rev });
  if (!cmd) throw new Error(JSON.stringify(what));
  const read = F.readCommand(F.writeCommand(cmd));
  if (!read) throw new Error("Missing command");
  return F.play(y, read, coins);
}
function ok(y: F.Yard, what: Record<string, unknown>) {
  const r = ask(y, what);
  if ("refused" in r) throw new Error(r.why);
  return r;
}
function saved(y: F.Yard) {
  const f = inside(y);
  ok(y, { do: "saveFactory", name: "Ore run", site: f.floor.site, price: 0, version: 0, update: [] });
  const plan = F.savedFactory(y, f.plan);
  if (!plan) throw new Error("not saved");
  return plan;
}

describe("Taking up a Modular Machine", () => {
  test("a clear floor goes in one press, but cargo at a wall still needs a warning", () => {
    const y = designYard();
    put(y, "factory", 38, 15, 0);
    const remove = { do: "remove", x: 38, y: 15 };
    const old = F.factoryId(inside(y));
    ok(y, remove);
    expect(y.factories.size).toBe(0);
    put(y, "factory", 38, 15, 0);
    const f = inside(y);
    const port = f.ports[0];
    if (!port) throw Error("No port");
    port.cargo[0] = ore;
    port.count = 1;
    expect(ask(y, remove)).toHaveProperty("refused");
    expect(ask(y, { ...remove, dismantle: [old] })).toHaveProperty("refused");
    expect(inside(y).ports[0]?.count).toBe(1);
    const id = F.factoryId(f);
    expect(ok(y, { ...remove, dismantle: [id] }).coins?.at(-1)?.amount).toBe(f.paid);
    ok(y, { do: "undo", entry: y.history.at(-1)?.id });
    expect(inside(y).ports.every((p) => !p.count)).toBeTrue();
  });
  test("one confirmation refunds the building, graded pieces and a tunnel once. Undo restores the layout without goods", () => {
    const y = designYard();
    put(y, "factory2", 38, 15, 0);
    const f = inside(y),
      floor = f.floor;
    const edge = F.piecesTiles(y, f.tile).find((i) => i !== f.tile);
    if (edge === undefined) throw Error("No other tile");
    const remove = { do: "remove", x: edge % y.land.w, y: Math.floor(edge / y.land.w) };
    const spares = y.spare[F.BELT] ?? 0;
    put(floor, "belt", 2, 3, 0, 2);
    put(floor, "bench", 3, 5, 0);
    F.setClocks(floor, [F.at(floor, 3, 5)], { n: 1, d: 2 });
    ok(y, { do: "stand", site: floor.site, pieces: [{ kind: "tunnel", x: 4, y: 7, dir: 0, span: 3, grade: 2 }] });
    const plan = saved(y);
    F.put(floor.holders, row(floor, 3, 5), ore);
    expect(ask(y, remove)).toHaveProperty("refused");
    expect(F.held(floor.holders, row(floor, 3, 5), ore)).toBe(1);
    expect(y.spare[F.BELT]).toBe(spares - 1);
    const refund = f.paid + F.price(F.BELT, 2) - F.price(F.BELT, 1) + F.price(F.BENCH, 1) + F.price(F.TUNNEL, 2, 3);
    expect(F.refundAt(y, edge)).toBe(refund);
    const dismantle = F.dismantleIds(y, [edge]);
    expect(dismantle).toEqual([F.factoryId(f)]);
    expect(ok(y, { ...remove, dismantle }).coins?.at(-1)?.amount).toBe(refund);
    expect(y.factories.size).toBe(0);
    expect(y.spare[F.BELT]).toBe(spares);
    expect(F.savedFactory(y, plan.id)).toEqual(plan);
    expect(ask(y, { ...remove, dismantle })).toHaveProperty("refused");
    const back = F.decode(F.encode(y), y.land);
    if (!back) throw Error("Missing yard");
    expect(ok(back, { do: "undo", entry: back.history.at(-1)?.id }).coins?.at(-1)?.amount).toBe(-refund);
    const restored = inside(back);
    expect(restored.plan).toBe(plan.id);
    expect(restored.floor.site).toBe(floor.site);
    expect(restored.floor.kind).toEqual(floor.kind);
    expect(restored.floor.span).toEqual(floor.span);
    expect(back.spare[F.BELT]).toBe(spares - 1);
    expect(F.clockAt(restored.floor.holders, row(restored.floor, 3, 5))).toEqual({ n: 1, d: 2 });
    expect(F.held(restored.floor.holders, row(restored.floor, 3, 5), ore)).toBe(0);
    expect(ok(back, { do: "redo", entry: back.redo.at(-1)?.id }).coins?.at(-1)?.amount).toBe(refund);
    expect(back.spare[F.BELT]).toBe(spares);
  });
  test("a selection only comes up together, once per building and with every occupied floor confirmed", () => {
    const y = designYard();
    put(y, "factory2", 38, 15, 0);
    put(y, "factory", 31, 13, 0);
    put(y, "belt", 32, 13, 0);
    const first = inside(y),
      second = inside(y, 31, 13);
    for (const f of [first, second]) put(f.floor, "crate", 3, 3, 0);
    const tiles = [F.at(y, 32, 13), ...F.piecesTiles(y, first.tile), second.tile];
    const clear = { do: "clear", tiles };
    const ids = F.dismantleIds(y, tiles);
    expect(ids).toEqual([F.factoryId(first), F.factoryId(second)]);
    for (const command of [clear, { ...clear, dismantle: ids.slice(0, 1) }]) {
      expect(ask(y, command)).toHaveProperty("refused");
      expect(y.kind[tiles[0] ?? -1]).toBe(F.BELT);
      expect(y.factories.size).toBe(2);
    }
    const refund = first.paid + second.paid + F.price(F.CRATE, 1) * 2;
    expect(ok(y, { ...clear, dismantle: ids }).coins?.at(-1)?.amount).toBe(refund);
    expect(y.factories.size).toBe(0);
    ok(y, { do: "undo", entry: y.history.at(-1)?.id });
    expect(inside(y).floor.kind).toEqual(first.floor.kind);
    expect(inside(y, 31, 13).floor.kind).toEqual(second.floor.kind);
  });
});

test("ten copies each keep their own cargo. A new edition reaches only the floors picked", () => {
  const y = across(40);
  run(y, 130);
  const plan = saved(y);
  const firstPrice = F.factoryPrice(y, plan);
  expect(firstPrice).toBeGreaterThan(0);
  const copies: F.Factory[] = [];
  for (let n = 0; n < 9; n++) {
    const x = 28 + n;
    const price = F.factoryPrice(y, plan);
    expect(price).toBe(firstPrice + (2 ** n - 1) * 2 * F.FACTORY_SIZES[0].price);
    const built = ok(y, {
      do: "build",
      kind: "factory",
      design: plan.id,
      price,
      version: plan.version,
      x,
      y: 12,
      dir: n % 4,
    });
    expect(built.coins?.at(-1)?.amount).toBe(-price);
    const other = inside(y, x, 12);
    expect(other.floor.item.includes(ore)).toBeFalse();
    expect(other.ports.every((p) => !p.count)).toBeTrue();
    copies.push(other);
  }
  const f = inside(y);
  const at = F.at(f.floor, 3, 3);
  ok(y, { do: "build", kind: "bench", site: f.floor.site, x: 3, y: 3, dir: 0 });
  expect(copies.every((c) => c.floor.kind[at] === F.NONE)).toBeTrue();
  const targets = copies.slice(0, 2);
  const current = F.floorPlan(f, "Better", true);
  if (!current) throw new Error("No edition");
  const quote = F.factoryQuote(y, current, targets);
  const revision = {
    do: "saveFactory",
    site: f.floor.site,
    name: "Better",
    version: 1,
    update: targets.map(F.factoryId),
    price: quote.price,
  };
  const before = F.encode(y);
  expect(ask(y, revision, 0)).toHaveProperty("refused");
  expect(F.encode(y)).toBe(before);
  ok(y, revision);
  expect(targets.every((c) => c.floor.kind[at] === F.BENCH && c.version === 2)).toBeTrue();
  expect(copies.slice(2).every((c) => c.floor.kind[at] === F.NONE && c.version === 1)).toBeTrue();
  expect(total(y)).toBe(40);
  const again = F.decode(F.encode(y), y.land);
  if (!again) throw new Error("Missing copies");
  expect(F.check(again)).toBe(F.check(y));
  expect(again.factoryPlans[0]?.name).toBe("Better");
  expect(F.encode(y, { names: false })).not.toContain("Better");
  const target = inside(again, 31, 12);
  ok(again, {
    do: "fitFactory",
    factory: F.factoryId(target),
    plan: plan.id,
    version: 2,
    price: F.factoryQuote(again, current, [target]).price,
  });
  expect(target.floor.kind[at]).toBe(F.BENCH);
  expect(inside(again, 32, 12).floor.kind[at]).toBe(F.NONE);
});

test("Reaching a floor by command charges the yard, and Undo after reloading finds that same floor", () => {
  const y = designYard();
  ok(y, { do: "build", kind: "factory", price: F.shellPrice(y, F.FACTORY1), x: 38, y: 15, dir: 0 });
  const f = inside(y);
  const did = ok(y, { do: "build", kind: "bench", x: 5, y: 5, dir: 0, site: f.floor.site });
  expect(did.coins?.at(-1)?.amount).toBe(-F.price(F.BENCH, 1));
  const other = F.decode(F.encode(y), y.land);
  if (!other) throw new Error("Missing yard");
  const t = F.at(f.floor, 5, 5);
  expect(inside(other).floor.kind[t]).toBe(F.BENCH);
  ok(other, { do: "undo", entry: other.history.at(-1)?.id });
  expect(inside(other).floor.kind[t]).toBe(F.NONE);
  ok(other, { do: "redo", entry: other.redo.at(-1)?.id });
  expect(inside(other).floor.kind[t]).toBe(F.BENCH);
});

test("the three sizes share their parent's power and slot allowance. A shell never runs past full speed", () => {
  const y = designYard();
  for (const [j, size] of F.FACTORY_SIZES.entries()) {
    put(y, size.kind, 38, 12 + j * 3, 0);
    const f = inside(y, 38, 12 + j * 3);
    const { floor } = f;
    const [x, z] = floor.land.depot;
    if (j) put(floor, "pylon", x - 1, z - 4, 0);
    put(floor, "bench", x, z, 0);
    const i = F.at(floor, x, z);
    expect(F.slotsUsed(floor)).toBe(j);
    expect(F.clocksRefusal(y, [f.tile], { n: 2, d: 1 })).not.toBeNull();
    F.placeClocks(y, [[f.tile, { n: 2, d: 1 }]]);
    expect(F.clockAt(y.holders, F.holderOf(y, f.tile))).toBeNull();
    F.setClocks(floor, [i], { n: 3, d: 2 });
    expect(F.slotsUsed(y)).toBe(j + 1);
  }
  F.step(y);
  expect(F.power(y).supply).toBe(y.open.depot);
  const drawn = (3 * F.drawAt(4 * F.POWER, { n: 3, d: 2 })) / F.POWER;
  expect(F.power(y).demand).toBe(drawn);
  const f = inside(y, 38, 12);
  expect(F.powerSummary(f.floor)).toEqual(F.powerSummary(y));
  expect(F.powerSummary(y).draws.find((d) => d.kind === F.BENCH)?.lit).toBe(3);
  F.setClocks(y, [f.tile], { n: 1, d: 2 });
  for (let k = 0; k < 4; k++) {
    F.step(y);
    expect(F.power(y).demand).toBeCloseTo((drawn * 5) / 6);
    expect(F.powerSummary(f.floor).draws.find((d) => d.kind === F.BENCH)?.drawn).toBeCloseTo((drawn * 5) / 6);
  }
});

test("a bench takes bricks and ingots through separate walls and delivers real gears to the yard", () => {
  const y = designYard();
  gearMill(y);
  run(y, 310);
  expect(y.depot[F.item("gear")]).toBeGreaterThan(0);
  const save = F.encode(y);
  const other = F.decode(save, y.land);
  if (!other) throw new Error("Missing yard");
  run(other, 100);
  run(y, 100);
  expect(F.check(other)).toBe(F.check(y));
});

test("Another and a rotated selection take the local edits and pay for them, leaving all the cargo behind", () => {
  const y = across();
  const f = inside(y);
  const old = saved(y);
  put(f.floor, "bench", 3, 5, 0);
  run(y, 128);
  const plan = F.anotherFactory(f);
  if (!plan) throw new Error("Missing current line");
  expect(F.factoryPrice(y, plan)).toBe(F.factoryPrice(y, old) + F.price(F.BENCH, 1));
  const attempt = { do: "copy", tiles: [f.tile], turns: 2, x: 32, y: 12 };
  const b = { do: "build", kind: "factory", design: plan.id, version: plan.version, x: 31, y: 12, dir: 0 };
  for (const cmd of [attempt, b]) {
    const price = F.factoryPrice(y, plan);
    const before = F.encode(y);
    expect(ask(y, { ...cmd, price }, price - 1)).toHaveProperty("refused");
    expect(ask(y, { ...cmd, price: price - 1 })).toHaveProperty("refused");
    expect(F.encode(y)).toBe(before);
    expect(ok(y, { ...cmd, price }).coins?.at(-1)?.amount).toBe(-price);
    const copy = inside(y, cmd.x, cmd.y);
    expect(copy.floor.kind).toEqual(f.floor.kind);
    expect(copy.floor.item.every((n) => n === F.NONE)).toBeTrue();
    expect(copy.ports.every((p) => p.count === 0)).toBeTrue();
    expect(copy.plan).toBe(old.id);
    expect(copy.version).toBe(1);
    expect(total(y)).toBe(40);
  }
  expect(y.dir[F.at(y, 32, 12)]).toBe(2);
  expect(F.decode(F.encode(y), y.land)?.factories.size).toBe(3);
});

for (const whole of [false, true]) {
  test(`${whole ? "A whole-yard plan" : "A blueprint"} restores the current floor after a reload and charges for it, without its goods`, () => {
    const y = across(40, 3);
    const f = inside(y);
    const layout = saved(y);
    put(f.floor, "bench", 3, 5, 0);
    F.setClocks(f.floor, [F.at(f.floor, 3, 5)], { n: 1, d: 2 });
    run(y, 128);
    expect(f.floor.item.includes(ore)).toBeTrue();
    ok(y, whole ? { do: "saveYard", slot: 0 } : { do: "saveBlueprint", slot: 0, tiles: [f.tile] });
    const back = F.decode(F.encode(y), y.land);
    if (!back) throw Error("Missing yard");
    expect(F.check(back)).toBe(F.check(y));
    const visit = F.decode(F.FACTORY.still?.(y)?.yard ?? "", y.land);
    expect(visit && F.check(visit)).toBe(F.check(y));
    expect(visit?.blueprints[0]?.interiors).toBeUndefined();
    if (whole) ok(back, { do: "remove", x: 38, y: 15, dismantle: [F.factoryId(f)] });
    const price = F.priceOf(back, F.piecesAt(y, [f.tile]), true);
    const place = { do: "placeBlueprint", slot: 0, turns: 2, x: 32, y: 12, price };
    const before = F.encode(back);
    for (const kind of [F.FACTORY1, F.BENCH]) {
      const open = back.open;
      const kinds = Uint8Array.from(open.kinds);
      kinds[kind] = 0;
      back.open = { ...open, kinds };
      expect(ask(back, place)).toHaveProperty("refused");
      back.open = open;
    }
    expect(ask(back, { ...place, price: price - 1 })).toHaveProperty("refused");
    expect(ask(back, place, price - 1)).toMatchObject({
      refused: "cannot_place_blueprint",
      why: expect.stringContaining("1 short"),
    });
    expect(F.encode(back)).toBe(before);
    expect(ok(back, place).coins?.at(-1)?.amount).toBe(-price);
    const copy = whole ? inside(back) : inside(back, 32, 12);
    expect(copy.floor.kind).toEqual(f.floor.kind);
    expect(copy.floor.grade).toEqual(f.floor.grade);
    expect(F.clockAt(copy.floor.holders, row(copy.floor, 3, 5))).toEqual({ n: 1, d: 2 });
    expect([copy.plan, copy.version]).toEqual([layout.id, layout.version]);
    expect(copy.floor.item.every((n) => n === F.NONE)).toBeTrue();
    expect(copy.ports.every((p) => p.count === 0)).toBeTrue();
  });
}

test("a blueprint can outlive its saved layout and still place independent machines", () => {
  const y = across(0);
  const layout = saved(y);
  put(y, "factory", 39, 15, 0);
  put(inside(y, 39).floor, "bench", 3, 5, 0);
  const tiles = [inside(y).tile, inside(y, 39).tile];
  ok(y, { do: "saveBlueprint", slot: 0, tiles });
  ok(y, { do: "forgetFactory", plan: layout.id, version: layout.version });
  const price = F.priceOf(y, F.piecesAt(y, tiles), true);
  ok(y, { do: "placeBlueprint", slot: 0, turns: 2, x: 31, y: 12, price });
  const back = F.decode(F.encode(y), y.land);
  if (!back) throw Error("Missing yard");
  expect(inside(back, 32, 12).plan).toBe(0);
  expect(inside(back, 32, 12).floor.kind).toEqual(inside(y).floor.kind);
  expect(inside(back, 31, 12).floor.kind).toEqual(inside(y, 39).floor.kind);
});

test("a plan and a blueprint from version 8 still place without a machine quote", () => {
  const y = oldYard("v8-whole");
  const [x, z] = y.land.depot;
  ok(y, { do: "placeBlueprint", slot: 0, turns: 0, x: 0, y: 0 });
  ok(y, { do: "placeBlueprint", slot: 1, turns: 0, x: x - 5, y: z - 2 });
  expect(y.kind[F.at(y, x - 5, z - 2)]).toBe(F.GATHERER);
});

test("mixed inlets and outlets keep their edge and their order on every side after each quarter turn", () => {
  for (const size of F.FACTORY_SIZES)
    for (let d = 0; d < 4; d++) {
      const y = designYard();
      put(y, size.kind, 37, 15, d);
      const f = inside(y, 37);
      const receivers: [F.Yard, number, number][] = [];
      for (const [j, p] of f.ports.entries()) {
        const side = (p.side + d) & 3;
        const outside = F.outerTile(f, j) + ([1, y.land.w, -1, -y.land.w][side] ?? 0);
        const inward = (j & 1) === 0;
        const sender = inward ? y : f.floor;
        const receiver = inward ? f.floor : y;
        const from = inward ? outside : p.inner;
        const to = inward ? p.inner : outside;
        put(y, "crate", outside % y.land.w, Math.floor(outside / y.land.w), (side + (inward ? 2 : 0)) & 3);
        put(
          f.floor,
          "crate",
          p.inner % f.floor.land.w,
          Math.floor(p.inner / f.floor.land.w),
          (p.side + (inward ? 2 : 0)) & 3,
        );
        for (let n = 0; n <= j; n++) F.put(sender.holders, F.holderOf(sender, from), ore);
        receivers.push([receiver, to, j + 1]);
      }
      run(y, 150);
      for (const [w, i, count] of receivers) {
        const r = F.holderOf(w, i);
        expect(
          F.held(w.holders, r, ore) + Number(w.holders.out[r] === ore),
          size.kind + " turn " + d + " lane " + count,
        ).toBe(count);
      }
    }
});

function stop(y: F.Yard, x: number, z = 4) {
  return { do: "build", kind: "stop", x, y: z, dir: 0, ...(y.site === null ? {} : { site: y.site }) };
}

describe("Cart stops in Modular Machines", () => {
  test("a breaker sells through the home depot once, without an outside belt, and slag still needs a way out", () => {
    const y = designYard();
    put(y, "factory", 38, 15, 0);
    const { floor } = inside(y);
    F.followTraffic(inside(y));
    put(floor, "breaker", 3, 6, 0);
    ok(y, stop(floor, 5, 6));
    expect(F.wants(floor, F.at(floor, 5, 6), F.item("slag"))).toBeFalse();
    F.put(floor.holders, row(floor, 3, 6), F.item("salvage"));
    const copper = F.item("copper");
    const reference = designYard();
    F.deliver(reference, copper, 1);
    run(y, 150);
    expect(y.depot[copper]).toBe(1);
    expect(y.sold).toBe(reference.sold);
    const rates = F.factoryRates(inside(y));
    expect(rates.lines).toEqual([{ port: "depot", item: copper, inward: false, count: 1, perHour: 240 }]);
    expect(rates.output.find((r) => r.item === copper)?.actual).toBe(240);
    expect(inside(y).ports.every((p) => !p.count)).toBeTrue();
    const back = F.decode(F.encode(y), y.land);
    if (!back) throw Error("Missing floor");
    expect(F.stops(inside(back).floor)).toBe(1);
    run(back, 150);
    expect(back.depot[copper]).toBe(1);
    expect(back.sold).toBe(reference.sold);
  });

  test("the yard and every floor share one limit through moves, removal, Undo and saved layouts", () => {
    const y = designYard();
    const limit = y.open.stops;
    put(y, "factory", 38, 15, 0);
    put(y, "factory", 36, 15, 0);
    const a = inside(y),
      b = inside(y, 36);
    ok(y, stop(a.floor, 1));
    const plan = saved(y);
    for (let n = 0; n < limit - 2; n++) ok(y, stop(y, 4 + n));
    ok(y, stop(b.floor, 2));
    expect([F.stops(y), F.stops(a.floor), F.stops(b.floor)]).toEqual([limit, limit, limit]);
    for (const w of [y, a.floor, b.floor]) expect(ask(y, stop(w, 12))).toHaveProperty("refused");
    ok(y, { do: "move", tiles: [b.tile], x: 33, y: 15, turns: 0 });
    expect(F.stops(y)).toBe(limit);
    const build = { do: "build", kind: "factory", design: plan.id, version: plan.version, x: 31, y: 15, dir: 0 };
    expect(ask(y, { ...build, price: F.factoryPrice(y, plan) })).toHaveProperty("refused");
    expect(y.factories.size).toBe(2);
    ok(y, { do: "remove", site: a.floor.site, x: 1, y: 4 });
    expect(F.stops(y)).toBe(limit - 1);
    ok(y, { do: "undo", entry: y.history.at(-1)?.id });
    expect(F.stops(y)).toBe(limit);
    ok(y, { do: "redo", entry: y.redo.at(-1)?.id });
    ok(y, { ...build, price: F.factoryPrice(y, plan) });
    expect(F.stops(inside(y, 31).floor)).toBe(limit);
  });

  test("a group copy counts all the new stops before placing any of the machines", () => {
    const y = designYard();
    const tiles = [31, 32].map((x) => {
      put(y, "factory", x, 15, 0);
      const f = inside(y, x);
      put(f.floor, "stop", 3, 4, 0);
      return f.tile;
    });
    for (let n = 0; n < y.open.stops - 3; n++) put(y, "stop", n + 1, 2, 0);
    const parts = F.copyOf(y, tiles, 0, 31, 11);
    if (!parts) throw Error("Nothing copied");
    const copy = { do: "copy", tiles, turns: 0, x: 31, y: 11, price: F.priceOf(y, parts) };
    expect(ask(y, copy)).toMatchObject({ why: expect.stringContaining("cart stops") });
    expect(y.factories.size).toBe(2);
    ok(y, { do: "remove", x: 1, y: 2 });
    ok(y, copy);
    expect(F.stops(y)).toBe(y.open.stops);
    expect(y.factories.size).toBe(4);
  });

  test("updating multiple copies reserves stops across the edit and can reuse slots another copy frees", () => {
    const y = designYard();
    put(y, "factory", 38, 15, 0);
    const original = inside(y);
    put(original.floor, "belt", 2, 4, 0);
    const plan = saved(y);
    const copies = [31, 32].map((x) => {
      ok(y, {
        do: "build",
        kind: "factory",
        design: plan.id,
        price: F.factoryPrice(y, plan),
        version: 1,
        x,
        y: 15,
        dir: 0,
      });
      return inside(y, x);
    });
    ok(y, stop(original.floor, 3));
    for (let n = 0; n < y.open.stops - 2; n++) ok(y, stop(y, n + 1, 2));
    const save = {
      do: "saveFactory",
      site: original.floor.site,
      name: "With a stop",
      price: 2 * F.price(F.STOP, 1),
      version: 1,
      update: copies.map(F.factoryId),
    };
    expect(ask(y, save)).toMatchObject({ why: expect.stringContaining("cart stops") });
    expect(F.savedFactory(y, plan.id)?.version).toBe(1);
    expect(copies.every((f) => !f.floor.kind.includes(F.STOP))).toBeTrue();
    ok(y, { do: "remove", x: 1, y: 2 });
    const second = inside(y, 32);
    ok(y, stop(second.floor, 3));
    ok(y, stop(second.floor, 4));
    expect(F.stops(y)).toBe(y.open.stops);
    ok(y, { ...save, price: 0 });
    expect(copies.map((f) => F.localStops(f.floor))).toEqual([1, 1]);
    expect(F.stops(y)).toBe(y.open.stops);
    expect(F.savedFactory(y, plan.id)?.version).toBe(2);
  });

  test("an outpost cannot put a depot inside a Modular Machine", () => {
    const y = designYard();
    const out = F.addOutpost(y, y.land, 5001);
    put(out, "factory", 38, 15, 0);
    expect(ask(y, stop(inside(out).floor, 3))).toMatchObject({ why: expect.stringContaining("outpost") });
    expect(F.stops(y)).toBe(0);
  });
});

test("a waiting line starts flowing when its empty floor gains a receiving piece", () => {
  const y = designYard();
  put(y, "factory", 38, 15, 0);
  put(y, "crate", 37, 15, 0);
  F.put(y.holders, row(y, 37, 15), ore);
  run(y, 30);
  const { floor } = inside(y);
  ok(y, { site: floor.site, do: "build", kind: "crate", x: 1, y: 7, dir: 0 });
  run(y, 20);
  expect(take(y, 37)).toBe(0);
  const r = row(floor, 1, 7);
  expect(F.held(floor.holders, r, ore) + Number(floor.holders.out[r] === ore)).toBe(1);
});

test("Undo can lift an empty copy, then Redo after a reload restores its machines and clock on the same floor", () => {
  const y = across(0);
  const a = inside(y);
  put(a.floor, "bench", 3, 5, 0);
  F.setClocks(a.floor, [F.at(a.floor, 3, 5)], { n: 1, d: 2 });
  const plan = saved(y);
  const price = F.factoryPrice(y, plan);
  ok(y, { do: "build", kind: "factory", design: plan.id, price, version: 1, x: 32, y: 12, dir: 0 });
  const f = inside(y, 32, 12);
  expect(ok(y, { do: "undo", entry: y.history.at(-1)?.id }).coins?.at(-1)?.amount).toBe(price);
  expect(F.yardAt(y, f.floor.site)).toBeNull();
  const back = F.decode(F.encode(y), y.land);
  if (!back) throw new Error("Missing yard");
  expect(ok(back, { do: "redo", entry: back.redo.at(-1)?.id }).coins?.at(-1)?.amount).toBe(-price);
  const b = inside(back, 32, 12);
  expect(b.floor.site).toBe(f.floor.site);
  expect(b.plan).toBe(plan.id);
  expect(b.floor.kind).toEqual(a.floor.kind);
  expect(F.clockAt(b.floor.holders, row(b.floor, 3, 5))).toEqual({ n: 1, d: 2 });
  F.put(b.floor.holders, row(b.floor, 3, 5), ore);
  expect(ask(back, { do: "undo", entry: back.history.at(-1)?.id })).toHaveProperty("refused");
  expect(F.held(b.floor.holders, row(b.floor, 3, 5), ore)).toBe(1);
});

test("putting a shell back after a reload keeps earlier edits on its floor reachable", () => {
  const y = designYard();
  put(y, "factory2", 38, 15, 0);
  const site = inside(y).floor.site;
  ok(y, { do: "build", kind: "belt", x: 5, y: 5, dir: 2, site });
  ok(y, { do: "remove", x: 5, y: 5, site });
  ok(y, { do: "remove", x: 38, y: 15 });
  const back = F.decode(F.encode(y), y.land);
  if (!back) throw new Error("Missing yard");
  expect(back.history.length).toBe(3);
  ok(back, { do: "undo", entry: back.history.at(-1)?.id });
  const f = inside(back);
  expect(f.floor.site).toBe(site);
  ok(back, { do: "undo", entry: back.history.at(-1)?.id });
  expect(f.floor.kind[F.at(f.floor, 5, 5)]).toBe(F.BELT);
});

describe("Wall power", () => {
  test("one middle tile, opposing openings in line, power seven tiles in on all four sides", () => {
    for (const size of F.FACTORY_SIZES) {
      const y = designYard();
      put(y, size.kind, 38, 15, 0);
      const f = inside(y),
        floor = f.floor;
      const { w, h } = floor.land;
      const cx = (w - 1) / 2,
        cz = (h - 1) / 2;
      expect([Number.isInteger(cx), Number.isInteger(cz)]).toEqual([true, true]);
      for (const p of f.ports) {
        const at = p.side & 1 ? p.wall % w : Math.floor(p.wall / w);
        if (p.lane === (size.side - 1) / 2) expect(at).toBe(p.side & 1 ? cx : cz);
        const other = f.ports.find((o) => o.side === ((p.side + 2) & 3) && o.lane === p.lane);
        expect(other?.wall).toBe(p.side & 1 ? (h - 1) * w + 2 * at - p.wall : 2 * at * w + w - 1 - p.wall);
      }
      for (const [x, z] of [
        [7, cz],
        [cx, 7],
        [w - 8, cz],
        [cx, h - 8],
      ] as const) {
        const tile = F.at(floor, x, z);
        expect(F.litAt(floor, tile)).toBeTrue();
        const root = F.powerRoot(floor, tile);
        expect([0, w - 1].includes(root % w) || [0, h - 1].includes(Math.floor(root / w))).toBeTrue();
      }
      const center = F.at(floor, cx, cz);
      put(floor, "bench", cx, cz, 0);
      expect(F.litAt(floor, center)).toBe(size.side === 1);
      expect(F.factoryRates(f).plannedDraw).toBe(4);
      if (size.side > 1) {
        expect(F.factoryRates(f)).toMatchObject({ draw: 0, dark: 1 });
        put(floor, "pylon", cx, 7, 0);
      }
      expect(F.litAt(floor, center)).toBeTrue();
      expect(F.factoryRates(f)).toMatchObject({ draw: 4, dark: 0 });
      expect(F.move(y, [f.tile], 0, 1, 1)).toBeNull();
      expect(F.litAt(floor, center)).toBeFalse();
      expect(F.factoryRates(f)).toMatchObject({ draw: 0, connected: false });
      expect(F.move(y, [f.tile], 0, 38, 15)).toBeNull();
      expect(F.litAt(floor, center)).toBeTrue();
      expect(F.factoryRates(f)).toMatchObject({ draw: 4, connected: true });
    }
  });

  test("a socket floor keeps every tile, opening, plan and byte when saved. New copies pay for a shell", () => {
    const y = designYard();
    put(y, "factory", 38, 15, 0);
    const old = F.makeFactory(y, F.at(y, 38, 15), F.FACTORY1, -1, false);
    put(old.floor, "belt", 16, 7, 0);
    const layout = saved(y);
    expect(F.litAt(old.floor, F.at(old.floor, 1, 1))).toBeFalse();
    expect(F.worthAt(y, old.tile)).toBe(0);
    const text = F.encode(y);
    expect(JSON.parse(text).v).toBe(47);
    const read = F.decode(text, y.land);
    if (!read) throw Error("Lost an existing floor");
    expect(F.encode(read)).toBe(text);
    expect(F.check(read)).toBe(F.check(y));
    expect(inside(read).ports).toEqual(old.ports);
    const cost = F.factoryPrice(read, layout);
    expect(
      ok(read, {
        do: "build",
        kind: "factory",
        design: layout.id,
        price: cost,
        version: 1,
        x: 32,
        y: 15,
        dir: 0,
      }).coins?.at(-1)?.amount,
    ).toBe(-cost);
    const copy = inside(read, 32);
    expect(copy.walls).toBeFalse();
    expect(copy.paid).toBe(30_000);
    expect(copy.floor.kind).toEqual(old.floor.kind);
    put(read, "factory", 31, 15, 0);
    const fresh = inside(read, 31);
    expect(fresh.walls).toBeTrue();
    expect(fresh.paid).toBe(60_000);
    expect(F.factoryQuote(read, layout, [fresh]).why).not.toBeNull();
    const mixed = F.encode(read);
    expect(JSON.parse(mixed).v).toBe(F.FACTORY_FLOORS);
    const again = F.decode(mixed, y.land);
    if (!again) throw Error("Lost a mixed yard");
    expect(F.encode(again)).toBe(mixed);
    expect(inside(again, 32).floor.kind).toEqual(old.floor.kind);
    expect(inside(again, 31).floor.land.w).toBe(19);
    expect(inside(again).paid).toBe(0);
  });
});

describe("Factory rates", () => {
  test("only deliveries through the wall count, even when a lane is full, and they expire after a minute", () => {
    const y = across(),
      f = inside(y);
    const plain = across();
    F.followTraffic(f);
    expect(F.trafficOf(f)).toEqual({ seconds: 0, lines: [] });
    run(y, 230);
    run(plain, 230);
    expect(F.encode(y)).toBe(F.encode(plain));
    expect(F.check(y)).toBe(F.check(plain));
    const jam = F.factoryRates(f);
    expect(jam.seconds).toBe(23);
    expect(jam.output).toEqual([]);
    expect(jam.lines).toHaveLength(1);
    expect(jam.lines[0]?.count).toBe(17 + F.HATCH_CAPACITY);
    expect(jam.input[0]?.actual).toBe(((17 + F.HATCH_CAPACITY) * 3600) / 23);
    const fresh = F.decode(F.encode(y), y.land);
    if (!fresh) throw Error("Cannot reopen");
    const now = inside(fresh);
    F.followTraffic(now, f);
    expect(F.trafficOf(now)).toEqual(F.trafficOf(f));
    put(fresh, "crate", 39, 15, 0);
    run(fresh, 250);
    const moving = F.factoryRates(now);
    expect(moving.input).toEqual([{ item: ore, plan: 0, actual: 3000 }]);
    expect(moving.output).toEqual(moving.input);
    expect(moving.lines.map((l) => l.count)).toEqual([40, 40]);
    run(fresh, 120);
    expect(F.trafficOf(now).lines.map((l) => l.perHour)).toEqual([2400, 2400]);
    run(fresh, F.MINUTE);
    expect(F.trafficOf(now)).toEqual({ seconds: 60, lines: [] });
  });

  test("hourly totals net intermediate parts at installed clocks. A slower shell scales the plan and the draw", () => {
    const y = designYard(),
      f = gearMill(y);
    const { floor } = f;
    F.followTraffic(f);
    run(y, 200);
    const gear = F.item("gear"),
      ingot = F.item("ingot"),
      brick = F.item("brick");
    const first = F.factoryRates(f);
    expect(first.output).toEqual([{ item: gear, plan: 1800, actual: 1080 }]);
    expect(first.lines.filter((l) => l.inward)).toHaveLength(2);
    put(floor, "mill", 3, 2, 0);
    tell(floor, 3, 2, "ingot");
    F.setClocks(y, [f.tile], { n: 1, d: 2 });
    const half = F.factoryRates(f);
    expect(half.draw).toBe(F.power(y).demand);
    expect(half.plannedDraw).toBe(3.5);
    expect(half.internal).toEqual([{ item: ingot, plan: 900, actual: 0 }]);
    expect(half.input.find((r) => r.item === ore)?.plan).toBe(1500);
    expect(half.input.find((r) => r.item === brick)?.plan).toBe(900);
    expect(half.input.find((r) => r.item === ingot)?.plan).toBe(0);
    expect(half.output.find((r) => r.item === ingot)?.plan).toBe(600);
    expect(half.output.find((r) => r.item === gear)).toEqual({ item: gear, plan: 900, actual: 1080 });
    F.setClocks(floor, [F.at(floor, 3, 2)], { n: 1, d: 2 });
    const slower = F.factoryRates(f);
    expect(slower.input.find((r) => r.item === ingot)?.plan).toBe(150);
    expect(slower.output.find((r) => r.item === ingot)).toBeUndefined();
    expect(slower.internal[0]?.plan).toBe(750);
    expect(slower.draw).toBe(F.power(y).demand);
    expect(F.copiesFor(5000, 1800)).toBe(3);
    expect(F.copiesFor(5400, 1800)).toBe(3);
    expect(F.copiesFor(5401, 1800)).toBe(4);
    expect(F.copiesFor(100, 0)).toBeNull();
    expect(F.copiesFor(0, 100)).toBeNull();
  });
});

describe("The shell bill", () => {
  test("a free preview or a stale quote cannot buy a shell at a new price", () => {
    const y = designYard();
    const first = { do: "build", kind: "factory", x: 31, y: 9, dir: 0 };
    const price = F.shellPrice(y, F.FACTORY1);
    expect(ask(y, first)).toHaveProperty("refused");
    expect(ask(y, { ...first, price: 0 })).toHaveProperty("refused");
    ok(y, { ...first, price });
    const old = F.encode(y);
    expect(ask(y, { ...first, x: 32, price })).toHaveProperty("refused");
    expect(ask(y, { do: "copy", tiles: [F.at(y, 31, 9)], turns: 0, x: 32, y: 9 })).toHaveProperty("refused");
    expect(F.encode(y)).toBe(old);
    expect(ok(y, { ...first, x: 32, price: price * 2 }).coins?.at(-1)?.amount).toBe(-2 * price);
  });

  test("a grouped copy doubles for each shell of that size. The quote uses up spares only once and a short purse changes nothing", () => {
    const y = designYard(),
      f = gearMill(y);
    expect(F.shellPrice(y, F.FACTORY1)).toBe(60_000);
    expect(F.shellPrice(y, F.FACTORY2)).toBe(150_000);
    expect(F.shellPrice(y, F.FACTORY3)).toBe(500_000);
    const price = F.copyBudget(f).extra(3);
    if (!price) throw Error("Missing quote");
    y.spare[F.BENCH] = 1;
    const less = F.copyBudget(f);
    expect(less.extra(3)).toBe(price - F.price(F.BENCH, 1));
    expect(less.extra(2)).toBe(F.factoryPrice(y, saved(y)));
    expect(less.extra(less.most + 1)).toBeNull();
    expect(y.spare[F.BENCH]).toBe(1);
    const actual = ok(y, { do: "copy", tiles: [f.tile], price: less.extra(2), turns: 0, x: 32, y: 15 });
    expect(actual.coins?.at(-1)?.amount).toBe(-Number(less.extra(2)));
    const offer = { do: "copy", tiles: [f.tile, F.at(y, 32, 15)], turns: 0, x: 25, y: 10 };
    const pieces = F.copyOf(y, offer.tiles, 0, 25, 10);
    if (!pieces) throw Error("No pieces");
    const quote = F.priceOf(y, pieces);
    expect(quote).toBe(120_000 + 240_000 + price - 180_000);
    const before = F.encode(y);
    expect(ask(y, { ...offer, price: quote }, quote - 1)).toHaveProperty("refused");
    expect(ask(y, { ...offer, price: quote - 1 })).toHaveProperty("refused");
    expect(F.encode(y)).toBe(before);
    expect(ok(y, { ...offer, price: quote }).coins?.at(-1)?.amount).toBe(-quote);
    expect(F.shellPrice(y, F.FACTORY1)).toBe(480_000);
    expect(F.shellPrice(y, F.FACTORY2)).toBe(150_000);
    expect(F.worthAt(y, f.tile)).toBe(30_000);
  });

  test("billion-Coin shells move for free, refund exactly their own receipt, and survive Undo through a reload", () => {
    const y = designYard();
    let spent = 0;
    for (let j = 0; j < 20; j++) {
      const x = 1 + 4 * (j % 8),
        z = 1 + 4 * Math.floor(j / 8);
      const price = Math.min(500_000 * 2 ** j, F.SHELL_PRICE.limit);
      expect(F.shellPrice(y, F.FACTORY3)).toBe(price);
      const build = { do: "build", kind: "factory3", price, x, y: z, dir: 0 };
      if (j === 14) expect(ask(y, build, price - 1)).toHaveProperty("refused");
      expect(ok(y, build).coins?.at(-1)?.amount).toBe(-price);
      spent += price;
      if (j === 9) expect(spent).toBe(511_500_000);
      if (j === 10) expect(spent).toBe(1_023_500_000);
    }
    const f = inside(y, 25, 5);
    const receipt = 8_192_000_000;
    expect(F.worthAt(y, f.tile)).toBe(receipt);
    expect(F.move(y, [f.tile], 1, 36, 19)).toBeNull();
    expect(F.worthAt(y, f.tile)).toBe(receipt);
    expect(ok(y, { do: "remove", x: 36, y: 19 }).coins?.at(-1)?.amount).toBe(receipt);
    const text = F.encode(y);
    const back = F.decode(text, y.land);
    if (!back) throw Error("Cannot reopen a yard with large receipts");
    expect(F.encode(back)).toBe(text);
    expect(ok(back, { do: "undo", entry: back.history.at(-1)?.id }).coins?.at(-1)?.amount).toBe(-receipt);
    expect(inside(back, 36, 19).paid).toBe(receipt);
    expect(F.worthAt(back, F.at(back, 1, 1))).toBe(500_000);
    expect(ok(back, { do: "redo", entry: back.redo.at(-1)?.id }).coins?.at(-1)?.amount).toBe(receipt);
  });
});
