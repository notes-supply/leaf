/**
 * A card's status held steady (`steady.ts`): what shows of a piece that stands one way and another
 * by turns, on a yard that only counts ticks.
 */
import { beforeEach, expect, test } from "bun:test";

import { at, create, item, put, type Status, status, type Yard } from "@sequoia-leaf/factory";
import { bareLand } from "@sequoia-leaf/factory/test/land.ts";
import { must } from "@sequoia-leaf/factory/test/yards.ts";

import { runOn } from "../catch-up.ts";
import { forgetSteady, keepSteady, steady } from "./steady.ts";

const MAKING: Status = { state: "working", line: "Making tools.", trouble: false };
const WAITING: Status = { state: "waiting", line: "Waiting for spirit to make tools.", trouble: false };
const FULL: Status = { state: "starved", line: "Full of lamp oil. Waiting for spirit.", trouble: true };

/** A yard as `steady` reads one: its tick and its count of changes. */
const yard = { tick: 0, rev: 0 } as Yard;
/** How the piece stands each tick of `turn`, over and over for `ticks` ticks, looked at each tick: the lines its card says. */
function said(turn: readonly Status[], ticks: number): string[] {
  const lines: string[] = [];
  for (let t = 0; t < ticks; t++) {
    yard.tick++;
    lines.push(steady(yard, 7, turn[t % turn.length] ?? MAKING).line);
  }
  return lines;
}
const turns = (a: Status, n: number, b: Status, m: number): Status[] => [
  ...Array<Status>(n).fill(a),
  ...Array<Status>(m).fill(b),
];

beforeEach(() => {
  forgetSteady();
  Object.assign(yard, { tick: 0, rev: 0 });
});

test("a piece is taken as it is found, and a short wait between batches never shows", () => {
  expect(steady(yard, 7, MAKING).line).toBe("Making tools.");
  // Twelve ticks at work and three waiting, for a minute: one line throughout.
  expect(new Set(said(turns(MAKING, 12, WAITING, 3), 600))).toEqual(new Set(["Making tools."]));
});

test("trouble shows once the piece has stood so for about a second, and stays until it has not for a second and a half", () => {
  steady(yard, 7, MAKING);
  const first = said([FULL], 40);
  expect(first.slice(0, 8).every((l) => l === "Making tools.")).toBe(true);
  expect(first.slice(9).every((l) => l === "Full of lamp oil. Waiting for spirit.")).toBe(true);
  // Mended: it says so still for a second and a half of work, then says it is making.
  const after = said([MAKING], 40);
  expect(after.slice(0, 14).every((l) => l === "Full of lamp oil. Waiting for spirit.")).toBe(true);
  expect(after.slice(15).every((l) => l === "Making tools.")).toBe(true);
});

test("a piece that works and waits by turns says what it does most, whichever it was doing when its card came up", () => {
  // Nine ticks at work and six waiting, as a mill with a full belt ahead: found at work, and found waiting.
  expect(steady(yard, 7, MAKING).line).toBe("Making tools.");
  expect(new Set(said(turns(MAKING, 9, WAITING, 6), 300))).toEqual(new Set(["Making tools."]));
  forgetSteady();
  expect(steady(yard, 7, WAITING).line).toBe("Waiting for spirit to make tools.");
  const lines = said(turns(WAITING, 6, MAKING, 9), 300);
  expect(new Set(lines.slice(30))).toEqual(new Set(["Making tools."]));
  // One change, and no going back.
  expect(lines.filter((l, n) => n > 0 && l !== lines[n - 1]).length).toBe(1);
});

test("a mill found waiting between batches says it is making a second on, and never turns back", () => {
  // Twelve ticks at work and eight waiting, its card opened two ticks into a wait.
  expect(steady(yard, 7, WAITING).line).toBe("Waiting for spirit to make tools.");
  const lines = said([...turns(WAITING, 6, MAKING, 12), WAITING, WAITING], 300);
  expect(lines.filter((l, n) => n > 0 && l !== lines[n - 1]).length).toBe(1);
  expect(new Set(lines.slice(16))).toEqual(new Set(["Making tools."]));
});

test("a piece that stands two ways as often as each other keeps the one it was found in", () => {
  steady(yard, 7, MAKING);
  expect(new Set(said(turns(MAKING, 6, WAITING, 6), 600))).toEqual(new Set(["Making tools."]));
});

test("a machine full of a part half its ticks says so steadily, whatever it does between", () => {
  steady(yard, 7, MAKING);
  const lines = said([FULL, FULL, WAITING, MAKING], 600);
  // It shows within a few seconds, and never goes back.
  const from = lines.indexOf("Full of lamp oil. Waiting for spirit.");
  expect(from).toBeGreaterThan(0);
  expect(from).toBeLessThan(40);
  expect(new Set(lines.slice(from))).toEqual(new Set(["Full of lamp oil. Waiting for spirit."]));
});

test("what is said of the way it stands now is what the rules say now: a number in a sentence is never old", () => {
  steady(yard, 7, MAKING);
  yard.tick += 5;
  const slower: Status = { ...MAKING, line: "Making tools, at 83% of its pace: the yard is short of power." };
  expect(steady(yard, 7, slower).line).toBe(slower.line);
});

test("a change to what stands takes each piece as it is found again", () => {
  steady(yard, 7, MAKING);
  said([FULL], 40);
  yard.rev++;
  yard.tick++;
  expect(steady(yard, 7, MAKING).line).toBe("Making tools.");
});

test("another piece has its own; Leaf's read of the yard afresh keeps what was held, and another yard begins again", () => {
  steady(yard, 7, MAKING);
  said([FULL], 40);
  expect(steady(yard, 9, MAKING).line).toBe("Making tools.");
  const afresh = { tick: yard.tick + 1, rev: yard.rev + 3 } as Yard;
  keepSteady(yard, afresh);
  expect(steady(afresh, 7, MAKING).line).toBe("Full of lamp oil. Waiting for spirit.");
  const another = { tick: afresh.tick, rev: afresh.rev } as Yard;
  expect(steady(another, 7, MAKING).line).toBe("Making tools.");
});

test("what a card says does not turn on how often it is drawn: the ticks between two looks are counted as the yard runs them", () => {
  // A boiler fed one piece of deadfall every 26 ticks burns 20 of them and is cold for 6.
  const y = create({ land: bareLand(15, 9, [], [9, 4]), tier: 4, seed: 1 });
  must(y, { do: "build", kind: "boiler", x: 9, y: 7, dir: 0 });
  const i = at(y, 9, 7);
  const [found, said]: [string[], string[]] = [[], []];
  for (let t = 0; t < 520; t++) {
    if (t % 26 === 0) put(y.holders, y.row[i] ?? -1, item("deadfall"));
    runOn(y, y.tick + 1, Infinity);
    // Looked at every 13 ticks, as a slow screen draws: once while it burns, once while it is cold.
    if (t % 13 !== 8) continue;
    const now = status(y, i) ?? MAKING;
    found.push(now.state);
    said.push(steady(y, i, now).state);
  }
  expect(found.slice(0, 4)).toEqual(["giving", "cold", "giving", "cold"]);
  // Burning three ticks in four, it says so at every look.
  expect(new Set(said)).toEqual(new Set(["giving"]));
});
