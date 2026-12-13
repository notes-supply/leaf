import { expect, test } from "bun:test";

import type { FreezeReport } from "@sequoia-leaf/core/page-errors.ts";

import { action } from "./freeze.ts";
import { watchSilence } from "./silence.ts";

const report: FreezeReport = {
  kind: "freeze",
  page: "works",
  browser: "firefox",
  version: "abc123",
  press: "town",
  view: "yard",
  presses: 3,
};

test("a hidden tab disarms the alarm and a freeze reports only once until the page answers", async () => {
  const sent: FreezeReport[] = [];
  const hear = watchSilence((r) => sent.push(r), 10);
  hear(report);
  hear(null);
  await Bun.sleep(30);
  expect(sent).toHaveLength(0);
  hear(report);
  const last = { ...report, presses: 4 };
  hear(last);
  await Bun.sleep(45);
  expect(sent).toEqual([last]);
  hear(report);
  await Bun.sleep(25);
  expect(sent).toEqual([last, report]);
});

test("actions have fixed names, even on a card with a variable label", () => {
  expect(action("Go")).toBe("go");
  expect(action("Back to town")).toBe("town");
  expect(action("Take for 50,000 Coins")).toBe("take");
  expect(action("Go to an arbitrary name")).toBe("button");
});
