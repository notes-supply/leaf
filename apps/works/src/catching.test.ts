import { describe, expect, test } from "bun:test";

import { catchingWords } from "./catching.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

describe("the words while a yard catches up", () => {
  test("say the yards ahead of it until its own turn comes", () => {
    expect(catchingWords({ done: 0, of: 0, ahead: 2 })).toBe("Catching up: 2 yards ahead of yours.");
    expect(catchingWords({ done: 0, of: 24 * HOUR, ahead: 1 })).toBe("Catching up: 1 yard ahead of yours.");
    expect(catchingWords({ done: 0, of: 0, ahead: 3 }, "theirs")).toBe("Catching up: 3 yards ahead of theirs.");
  });

  test("say whole hours once there are two hours or more to run", () => {
    expect(catchingWords({ done: 9.7 * HOUR, of: 24 * HOUR, ahead: 0 })).toBe("Catching up: 9 of 24 hours.");
    expect(catchingWords({ done: 0, of: 2 * HOUR, ahead: 0 })).toBe("Catching up: 0 of 2 hours.");
    expect(catchingWords({ done: 24 * HOUR, of: 23.6 * HOUR, ahead: 0 })).toBe("Catching up: 24 of 24 hours.");
  });

  test("say minutes under two hours", () => {
    expect(catchingWords({ done: 12.5 * MINUTE, of: 40 * MINUTE, ahead: 0 })).toBe("Catching up: 12 of 40 minutes.");
    expect(catchingWords({ done: 0, of: 119 * MINUTE, ahead: 0 })).toBe("Catching up: 0 of 119 minutes.");
    expect(catchingWords({ done: 10_000, of: 50_000, ahead: 0 })).toBe("Catching up: 0 of 1 minute.");
  });

  test("say only that it is catching up before Leaf knows how far it has to run", () => {
    expect(catchingWords({ done: 0, of: 0, ahead: 0 })).toBe("Catching up.");
  });
});
