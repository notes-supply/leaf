import { afterEach, beforeEach, expect, jest, test } from "bun:test";

import { Journey } from "./journey.ts";

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});

const idle = () => Promise.resolve();
const healthy = () => undefined;

async function stalledFrame(timed: boolean) {
  const frame = Promise.withResolvers<boolean>();
  const reading = Promise.withResolvers<void>();
  const visit = new Journey(
    () => {
      reading.resolve();
      return frame.promise;
    },
    idle,
    healthy,
    timed,
  );
  const input = visit.rows([["Map", () => visit.input("key", "n")]]).catch(String);
  await reading.promise;
  jest.advanceTimersByTime(2001);
  frame.resolve(false);
  return input;
}

test("a hosted visit waits past the local budget and still rejects a bad frame", async () => {
  expect(await stalledFrame(false)).toContain("unexpected dialog or frame loss");
});

test("a local visit fails on the same stalled frame", async () => {
  expect(await stalledFrame(true)).toContain("no frame in 2 seconds");
});

test("a hosted page fault ends a wait even when its condition never comes true", async () => {
  let fault: string | undefined;
  const visit = new Journey(
    async () => {
      fault = "uncaught page error";
      return false;
    },
    idle,
    () => fault,
    false,
  );
  expect(await visit.until("the Town door", "false").catch(String)).toContain("uncaught page error");
});
