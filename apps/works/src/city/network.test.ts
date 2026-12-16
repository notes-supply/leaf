import { expect, test } from "bun:test";

import type { StreetRequest } from "@sequoia-leaf/core";
import { report } from "@sequoia-leaf/country/city/report.ts";
import { Streets, Walk } from "@sequoia-leaf/country/city/walk.ts";
import { WEST_GATE } from "@sequoia-leaf/world/city";

import { StreetLink } from "./network.ts";

const walk = () => new Walk(new Streets([], { ground: () => 0, site: () => 0, stands: [] }));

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
  server.conversation = {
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
  };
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
