import { expect, test } from "bun:test";

import type { StreetRequest } from "@sequoia-leaf/core";
import { apron, motor } from "@sequoia-leaf/country/city/buggy.ts";
import { report } from "@sequoia-leaf/country/city/report.ts";
import { Streets, Walk } from "@sequoia-leaf/country/city/walk.ts";
import { collectPiece, unmarkedModel, vehicles, wearPiece } from "@sequoia-leaf/factory/field.ts";
import { WEST_GATE } from "@sequoia-leaf/world/city";

import { dodgeCue } from "./field.ts";
import { StreetLink } from "./network.ts";

const walk = () => new Walk(new Streets([], { ground: () => 0, site: () => 0, stands: [] }));

test("crossing the gate keeps walking from the sill through the welcome", () => {
  const page = walk();
  const b = page.body;
  const from = { x: b.x - 62, y: b.y + 14 };
  const landing = { x: b.x, y: b.y };
  b.crossFrom(from);
  page.place(landing, 0);
  expect([b.drawX, b.drawY]).toEqual([from.x, from.y]);
  for (let frame = 0; frame < 60; frame++) {
    const x = b.drawX;
    page.step(1 / 60);
    expect(b.drawX - x).toBeWithin(0, 3);
    expect([b.x, b.y]).toEqual([landing.x, landing.y]);
  }
  expect(b.crossing).toBe(false);
  expect([b.drawX, b.drawY]).toEqual([landing.x, landing.y]);
});

test("the page waits for a new welcome and can only ask for the answers on the current street", () => {
  const link = new StreetLink();
  const sent: StreetRequest[] = [];
  const page = walk();
  const server = walk();
  link.attach({
    send: (m) => {
      if (m.t === "street") sent.push(m);
    },
    serverNow: () => 1000,
    state: () => ({ at: "in" }),
  });
  link.enter(page);
  expect(sent.map((m) => m.input.kind)).toEqual(["begin"]);
  page.input({ kind: "use" });
  expect(sent.length).toBe(1);
  const first = report(server, 1, false, []);
  link.hear(first);
  expect(page.connecting).toBe(false);
  server.say(
    { above: { x: server.body.x, y: server.body.y - 31 } },
    {
      who: "Ida",
      text: "A cap?",
      replies: [
        [
          "Try it",
          () => {
            server.visit.hat = "rust";
            return { who: "Ida", text: "It fits." };
          },
        ],
      ],
    },
  );
  link.hear(report(server, 1, false, []));
  page.input({ kind: "reply", index: 0 });
  expect(page.visit.hat).toBeNull();
  expect(page.conversation?.text).toBe("A cap?");
  const order = sent[1];
  if (!order) throw Error("No reply");
  expect(order.input).toEqual({ kind: "reply", index: 0 });
  server.input(order.input);
  link.hear(report(server, order.seq, false, []));
  expect(page.visit.hat).toBe("rust");
  expect(page.conversation?.text).toBe("It fits.");
  link.status("closed");
  link.welcome();
  link.hear(first);
  expect(page.connecting).toBe(true);
  expect(page.conversation).toBeNull();
  server.body.put(WEST_GATE.x * 16 + 12, WEST_GATE.y * 16);
  link.hear(report(server, 3, false, []));
  expect(page.connecting).toBe(false);
  expect(page.body.x).toBe(server.body.x);
  page.input({ kind: "steer", x: 0, y: -16 });
  page.input({ kind: "steer", x: 12, y: -8 });
  page.input({ kind: "steer", x: 0, y: 0 });
  link.frame(1);
  expect(sent.slice(3).map((m) => m.input)).toEqual([
    { kind: "steer", x: 0, y: -1 },
    { kind: "steer", x: 0, y: 0 },
  ]);
  link.leave();
  expect(sent.at(-1)?.input.kind).toBe("end");
});

test("steering predicts the same trip between reports, only Leaf can put the driver on foot", () => {
  const link = new StreetLink(),
    page = walk(),
    server = walk();
  let seq = 0,
    clock = 1000;
  link.attach({
    state: () => ({ at: "in" }),
    serverNow: () => clock,
    send: (m) => {
      if (m.t !== "street") return;
      seq = m.seq;
      server.input(m.input);
    },
  });
  const car = (server.car = motor(apron(unmarkedModel(), "Juniper")));
  car.driving = true;
  server.step(0);
  link.enter(page);
  const hear = () => link.hear(structuredClone(report(server, seq, false, [], 0, clock)));
  hear();
  page.input({ kind: "wheel", x: 0, y: -1 });
  for (let i = 0; i < 15; i++) {
    server.step(1 / 15);
    for (let n = 0; n < 4; n++) page.step(1 / 60);
    expect(page.body.x).toBeCloseTo(server.body.x);
    clock += 1000 / 15;
    hear();
  }
  expect(page.body.x).toBeGreaterThan(apron(unmarkedModel(), "Juniper").x + 100);
  page.input({ kind: "use" });
  for (let i = 0; i < 4; i++) {
    server.step(0.25);
    page.step(0.25);
  }
  expect(page.car?.driving).toBe(true);
  expect(server.car.driving).toBe(false);
  hear();
  expect(page.car).toEqual(server.car);
  expect(page.body.y).toBe(server.body.y);
  link.status("closed");
  expect(page.car).toBeNull();
});

test("the gate and kit are Leaf's, a strike cannot lose the next release, and changes come home", () => {
  const sent: StreetRequest[] = [];
  const changes: unknown[] = [];
  const link = new StreetLink((a) => changes.push(a));
  const page = walk(),
    server = walk();
  link.attach({
    state: () => ({ at: "in" }),
    serverNow: () => 1000,
    send: (m) => {
      if (m.t === "street") sent.push(m);
    },
  });
  expect(sent[0]?.input.kind).toBe("closet");
  collectPiece(server.book, "mallet");
  const garage = motor(apron(unmarkedModel(), "Cherry"));
  const firstKey = { model: garage.model, paint: garage.paint };
  link.hear({ closet: { book: structuredClone(server.book), hat: "pine", car: garage, keys: [firstKey] } });
  expect(link.keys).toEqual([firstKey]);
  expect(link.parked).toEqual(garage);
  expect(changes[0]).toEqual({ book: server.book, hat: "pine" });
  link.enter(page, 6);
  expect(sent[1]?.input).toEqual({ kind: "depart", index: 6 });
  const arrived = report(server, 2, false, []);
  arrived.gates = [{ site: 6, x: 600, y: 860, name: "Lane" }];
  arrived.places = [
    {
      id: 0,
      x: 620,
      y: 600,
      beast: "burr",
      name: "Briar Hollow",
      radius: 120,
      danger: false,
      post: { x: 620, y: 764 },
    },
  ];
  arrived.book = server.book;
  arrived.keys = vehicles.map((model) => (model === firstKey.model ? firstKey : { model, paint: "Juniper" }));
  arrived.field = {
    self: { life: 100, tag: 1 },
    stamina: 100,
    step: 0,
    strike: 0,
    creatures: [{ id: 0, x: 620, y: 600, life: 66, beast: "burr", angle: 0, moving: false }],
  };
  link.hear(structuredClone(arrived));
  page.input({ kind: "steer", x: 1, y: 0 });
  page.input({ kind: "strike", x: 0, y: 0 });
  page.input({ kind: "steer", x: 0, y: 0 });
  expect(sent.at(-1)?.input).toEqual({ kind: "steer", x: 0, y: 0 });
  page.input({ kind: "wear", index: 1 });
  expect(page.book.outfit.weapon).toBe("mallet");
  collectPiece(server.book, "hook");
  expect(wearPiece(server.book, "hook")).toBe(true);
  const changed = report(server, 6, false, []);
  changed.book = server.book;
  changed.hat = "rust";
  changed.car = { ...garage, x: 801, y: 1450 };
  link.hear(changed);
  expect(page.book.outfit.weapon).toBe("hook");
  expect(page.gates[0]?.site).toBe(6);
  expect(page.streets.places[0]?.name).toBe("Briar Hollow");
  expect(page.field?.creatures[0]?.life).toBe(66);
  link.leave();
  expect(link.parked).toEqual(changed.car);
  expect(link.keys).toEqual(arrived.keys);
  expect(changes.at(-1)).toMatchObject({ book: { outfit: { weapon: "hook" } }, hat: "rust" });
  link.attach(null);
  expect(link.parked).toBeNull();
  expect(link.keys).toEqual([]);
});

test("a hart crosses the marked ground on the same beat as Dodge, even between packets", () => {
  const link = new StreetLink();
  const page = walk();
  let time = 1500;
  link.attach({ state: () => ({ at: "in" }), send: () => {}, serverNow: () => time });
  link.enter(page);
  const start = { x: 620, y: 600 };
  const tell = {
    shape: "lane",
    from: start,
    x: 740,
    y: 600,
    radius: 19,
    inner: 0,
    start: 1000,
    impact: 1680,
    end: 1920,
  } as const;
  const msg = report(walk(), 1, false, []);
  msg.field = {
    self: { life: 100, tag: 1 },
    stamina: 90,
    strike: 0,
    step: 0,
    place: 0,
    creatures: [{ ...start, id: 0, beast: "hart", life: 142, moving: false, angle: 0, tell }],
  };
  link.hear(msg);
  const body = page.field?.creatures[0];
  if (!body) throw Error("No hart");
  const feet = { x: 669, y: 604 };
  link.frame(1 / 60);
  expect(body.x).toBe(start.x);
  expect(dodgeCue(body.tell, feet, time)).toBe("ready");
  time = 1800;
  link.frame(1 / 60);
  expect(body.x).toBe(680);
  expect(dodgeCue(body.tell, feet, time)).toBe("now");
  expect(dodgeCue(body.tell, { x: 669, y: 630 }, time)).toBe("");
  time = tell.end;
  link.frame(1 / 60);
  expect(body.x).toBe(tell.x);
  expect(dodgeCue(body.tell, feet, time)).toBe("");
  expect(page.field?.self.life).toBe(100);
  const ring = { ...tell, shape: "ring", radius: 110, inner: 48 } as const;
  expect(dodgeCue(ring, ring, ring.end - 120)).toBe("");
  expect(dodgeCue(ring, feet, ring.end - 120)).toBe("now");
});
