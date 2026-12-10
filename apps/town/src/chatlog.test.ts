import { describe, expect, test } from "bun:test";

import type { Line } from "@sequoia-leaf/core";

import { ChatLog, heldWords, LOG_LINES } from "./chatlog.ts";

const ME = { player: "p-me", name: "Fern" };
const line = (n: number, text = `line ${n}`, player = "p-ash", name = "Ash"): Line => ({
  n,
  player,
  name,
  text,
  at: n,
});
const texts = (log: ChatLog): string[] => log.lines().map((l) => `${l.n === null ? "…" : ""}${l.text}`);

describe("the town's chat log", () => {
  test("your line shows at once as waiting, and the server's said with its c makes it said in the same place", () => {
    const log = new ChatLog();
    log.entered("town");
    const mine = log.say("hi all", ME, 1);
    log.said(line(7, "hey"));
    expect(texts(log)).toEqual(["…hi all", "hey"]);
    const said = log.said(line(8, "hi all", ME.player, ME.name), mine.c ?? undefined);
    expect(said?.n).toBe(8);
    expect(texts(log)).toEqual(["hi all", "hey"]);
  });

  test("a held line leaves the log and nothing else does", () => {
    const log = new ChatLog();
    log.entered("town", [line(1)]);
    const mine = log.say("buy gold at example.com", ME, 2);
    expect(log.held(mine.c ?? -1)?.text).toBe("buy gold at example.com");
    expect(texts(log)).toEqual(["line 1"]);
    expect(log.held(mine.c ?? -1)).toBeNull();
  });

  test("leaving the room drops lines still waiting, since the server answers none of them", () => {
    const log = new ChatLog();
    log.entered("town", [line(1)]);
    log.say("anyone?", ME, 2);
    log.left();
    expect(texts(log)).toEqual(["line 1"]);
  });

  test("a joiner's history fills the log; back in the same room it merges by number, another room starts clean", () => {
    const log = new ChatLog();
    log.entered("town", [line(1), line(2)]);
    log.said(line(3));
    log.say("waiting", ME, 4);
    log.entered("town", [line(2), line(3), line(4)]);
    expect(texts(log)).toEqual(["line 1", "line 2", "line 3", "line 4"]);
    log.entered("camp:p-ash", [line(50)]);
    expect(texts(log)).toEqual(["line 50"]);
  });

  test("a line heard twice shows once, and the log keeps the last 30", () => {
    const log = new ChatLog();
    log.entered("town");
    expect(log.said(line(1))).not.toBeNull();
    expect(log.said(line(1))).toBeNull();
    for (let n = 2; n <= 40; n++) log.said(line(n));
    expect(log.lines().length).toBe(LOG_LINES);
    expect(log.lines()[0]?.n).toBe(11);
  });

  test("a held line is told in plain words, a mute with its end", () => {
    expect(heldWords("muted", 0, () => "14:30")).toBe("You are muted until 14:30.");
    expect(heldWords("unkind", undefined, () => "")).toBe("That line wasn't sent. Keep it kind.");
    expect(heldWords("resting", undefined, () => "")).toBe("Chat is resting. Emotes still work.");
  });
});
