/**
 * Tier 8's last project, The sky road, asks for rockets a pad launches today: 18, as much work by the
 * planner's line-hours as the 8 heavy rockets it first asked for (kept for tier 10: no pad may be set
 * to one before its research, `thelaunch.test.ts`; tier 10's long road asks for the 8), with its 10,000 dishes and its 6,000,000 Coins as they were, under its
 * own id in its own place. Launched by a real pad while it is in hand, each rocket counts toward it,
 * and the eighteenth finishes it and pays once.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { forget } from "./goals.ts";
import { bareYard, fill, pylons, rocketPad, THREE } from "./launch.ts";
import { must } from "./yards.ts";

const SKYROAD = F.goal("skyroad");
const DISH = F.item("dish");
const ROCKET = F.item("rocket");
const HEAVY = F.item("heavyrocket");
const lineHours = (k: F.Item, n: number): number => F.lineHours(k, n);

describe("Rockets for 54 hours away", () => {
  test("asks for 18 rockets: 8 heavy rockets' line-hours in rockets, rounded, beside its 10,000 dishes, for 6,000,000 Coins", () => {
    // A heavy rocket was 2,000 hull sections, 8,000 rocket fuel and 2,500 charged cells: 4.03 line-hours;
    // a rocket 900, 3,600 and 1,000: 1.78. Eight heavy rockets are 32.22 line-hours: 18.125 rockets.
    // From tier 10 it takes 2,000 steel hulls, which a bench makes as fast as a workshop a hull section:
    // the same 4.03 line-hours (`thelongroad.test.ts`).
    const heavy = lineHours(HEAVY, 8);
    expect([+heavy.toFixed(2), +(heavy / lineHours(ROCKET, 1)).toFixed(3)]).toEqual([32.22, 18.125]);
    const info = F.GOALS[SKYROAD];
    expect([info?.id, info?.kind, info?.tier, info?.pay]).toEqual(["skyroad", "project", 8, 6_000_000]);
    expect([info?.want[ROCKET], info?.want[DISH], info?.want[HEAVY] ?? 0]).toEqual([18, 10_000, 0]);
    // The project is as large as it was: 43.11 line-hours against 43.33, within one per cent.
    const was = heavy + lineHours(DISH, 10_000);
    const now = lineHours(ROCKET, 18) + lineHours(DISH, 10_000);
    expect([+now.toFixed(2), +was.toFixed(2), Math.abs(now / was - 1) < 0.01]).toEqual([43.11, 43.33, true]);
    // Its id and its place among the goals are as they were: the last of tier 8's nodes, needing the three lights.
    expect(F.NODES.filter((n) => n.tier === 8).map((n) => n.id)).toEqual([
      "warmhats",
      "testfiring",
      "launch",
      "moonlumps",
      "towncells",
      "threelights",
      "skyroad",
    ]);
    expect([Number(SKYROAD), info?.needs.map((g) => F.GOALS[g]?.id)]).toEqual([61, ["threelights"]]);
  });

  test("in hand, counts each rocket a pad launches; the eighteenth finishes it, and it pays 6,000,000 Coins once", () => {
    const y = forget(bareYard(32, 30, [27, 25]), new Set([SKYROAD]));
    must(y, { do: "take", node: "skyroad" });
    F.deliver(y, DISH, 10_000);
    const pad = rocketPad(y);
    pylons(y);
    const paid = y.paid;
    const launched: number[] = [];
    for (let k = 0; k < 19; k++) {
      fill(y, pad, F.item("hull"), 900);
      fill(y, pad, F.item("fuel"), 3600);
      fill(y, pad, THREE, 1000);
      F.step(y);
      launched.push(y.done.includes(SKYROAD) ? -1 : (y.got[SKYROAD]?.[ROCKET] ?? 0));
    }
    // Each launch reached the depot as a rocket and went toward it; done at the eighteenth, the last went to the depot alone.
    expect(launched).toEqual([...Array.from({ length: 17 }, (_, k) => k + 1), -1, -1]);
    expect([y.depot[ROCKET], y.launches.ever[0]]).toEqual([19, 19]);
    expect([(y.paid - paid) / F.MILLI, y.news.filter((n) => n.kind === "done" && n.goal === "skyroad").length]).toEqual(
      [6_000_000, 1],
    );
  });
});
