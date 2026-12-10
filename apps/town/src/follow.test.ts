import { describe, expect, test } from "bun:test";

import { follow, TRAIL } from "./follow.ts";

const STROLL = 64;

/** The camera's distance behind a walk at `hz` frames a second, after each frame of `seconds`. */
function trail(hz: number, seconds: number, eased = follow): number[] {
  let cam = 0;
  let aim = 0;
  const out: number[] = [];
  for (let i = 0; i < seconds * hz; i++) {
    const next = aim + STROLL / hz;
    cam = eased(cam, aim, next, 1 / hz, 8);
    aim = next;
    out.push(aim - cam);
  }
  return out;
}

const settled = (hz: number): number => trail(hz, 3).at(-1) ?? 0;
const old = (cam: number, _was: number, goal: number): number => cam + (goal - cam) * 0.12;

describe("the camera's follow", () => {
  test("trails a steady walk by the same distance at 30, 60 and 144 frames a second", () => {
    expect(settled(60)).toBeCloseTo(STROLL * TRAIL, 4);
    expect(settled(30)).toBeCloseTo(settled(60), 4);
    expect(settled(144)).toBeCloseTo(settled(60), 4);
  });

  test("moves at sixty frames a second as it always has, closing 0.12 of the gap a frame", () => {
    const now = trail(60, 1);
    trail(60, 1, old).forEach((gap, i) => expect(now[i] ?? 0).toBeCloseTo(gap, 9));
  });

  test("comes to rest exactly on a still aim", () => {
    let cam = 0;
    for (let i = 0; i < 120; i++) cam = follow(cam, 10, 10, 1 / 60, 8);
    expect(cam).toBe(10);
  });
});
