/**
 * Runs the movement lab's scenes (`lab-scenes.ts`) on the country in Bun, at every frame rate
 * (`lab.ts`), on a large desktop and a phone, and prints their numbers (`lab-measures.ts`):
 *
 *     bun apps/works/review/lab-run.ts <parts> [out.json]
 *
 * `<parts>` is a folder the country's seed's parts were baked into (as `country-serve.ts` takes): the
 * waters, the base, the towns and the stretches (a road is laid by its stretches). Nothing is drawn: the frames are the review
 * page's own step (`country-step.ts`), seen as the page draws them.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { COUNTRY_SEED } from "@sequoia-leaf/country";
import { openRegion, readBase, readStretch, readTown, readWaters, STARTER } from "@sequoia-leaf/land";

import { CountrySolid } from "../src/figure/solid.ts";
import { runAt } from "../src/origin.ts";
import { natural, ROAD_STEP } from "../src/zoom.ts";
import { runCarts } from "./lab-carts.ts";
import { countryRig } from "./lab-country.ts";
import { againstGround, gone, onRoad, pace, stood, walked } from "./lab-measures.ts";
import { scenesOf } from "./lab-scenes.ts";
import { frameTimes, play, RATES, type Seen } from "./lab.ts";

const [dir = "", out = ""] = process.argv.slice(2);
// A road is driven at the driving rung, as it ships (`ROAD_STEP`); `ROAD=<step>` at another, `ROAD=near` at the furthest near step.
const roadAt = process.env.ROAD;
const road = roadAt === undefined ? ROAD_STEP : roadAt === "near" ? null : Number(roadAt);
if (dir === "") throw new Error("Give the folder the country's parts were baked into.");
const parts = new Map(
  readdirSync(dir)
    .map((f) => [new RegExp(`-${COUNTRY_SEED}-(.+)\\.bin$`).exec(f)?.[1] ?? "", f] as const)
    .filter(([name]) => name !== ""),
);
const bytes = (name: string): Uint8Array<ArrayBuffer> => new Uint8Array(readFileSync(join(dir, parts.get(name) ?? "")));
const region = openRegion(STARTER, COUNTRY_SEED, {
  base: readBase(bytes("base")),
  waters: readWaters(bytes("waters"), COUNTRY_SEED),
  works: false,
});
for (const name of parts.keys()) if (name.startsWith("town-")) region.layout.addTown(readTown(bytes(name)));
for (const name of parts.keys()) if (name.startsWith("stretch-")) region.layout.addStretch(readStretch(bytes(name)));
const sq = region.layout.towns[0] ?? region.layout.town;
// The page's space is a yard's, as on the review page: a corner west of the capital's square.
runAt({ x: sq.x * 16 - 1500, y: sq.y * 16 - 900 });
const solid = new CountrySolid(region);

const SCREENS = { desktop: { w: 2560, h: 1440, dpr: 1 }, phone: { w: 1082, h: 2402, dpr: 2.625 } } as const;
const fix = (n: number, d = 1): string => n.toFixed(d);

const rows: Record<string, unknown>[] = [];
// `CARTS=1`: the carts' scenes instead (`lab-carts.ts`).
if (process.env.CARTS !== undefined) {
  const screens = Object.fromEntries(Object.entries(SCREENS).map(([k, s]) => [k, { ...s, z: natural(s.w, s.h) }]));
  rows.push(...runCarts(region, solid, screens, road));
}
for (const [size, screen] of process.env.CARTS === undefined ? Object.entries(SCREENS) : []) {
  const z = natural(screen.w, screen.h);
  for (const judged of scenesOf(region, solid)) {
    for (const rate of RATES) {
      const seen: Seen[] = play(
        countryRig(region, solid, screen, z, road),
        judged.scene,
        frameTimes(rate, judged.scene.seconds),
      );
      const p = pace(seen, judged.pace);
      const g = againstGround(seen);
      const turn = judged.at === undefined ? null : turnLoss(seen, judged.at);
      const to = judged.to;
      const home = to === undefined ? null : homeOf(seen, to);
      const row = {
        size,
        z,
        scene: judged.scene.name,
        rate,
        far: gone(seen),
        path: walked(seen),
        pace: p,
        off: g.off,
        shake: g.shake,
        moved: g.moved,
        frames: seen.length,
        stood: stood(seen, judged.pace, judged.scene.trap ? 256 : 64),
        road: onRoad(seen, judged.pace),
        turn,
        home,
      };
      rows.push(row);
      console.log(
        `| ${size} z${z} | ${judged.scene.name} | ${rate} | ${fix(row.far)} / ${fix(row.path)} | ${fix(p.least, 0)}-${fix(p.most, 0)} mean ${fix(p.mean, 0)} swing ${fix(p.swing * 100, 0)}% | off ${g.off}/${g.moved} shake ${g.shake} | stood ${fix(row.stood, 2)} s | road ${fix(row.road * 100, 0)}% |${turn ? ` turn: ${fix(turn.before, 0)} -> ${fix(turn.least, 0)} (${fix(turn.lost * 100, 0)}% lost), ${fix(turn.back, 2)} s to go back` : ""}${home ? ` home: ${home.at === null ? `not reached, ${fix(home.missed, 0)} px off` : `there in ${fix(home.at, 1)} s`}` : ""}`,
      );
    }
  }
}
if (out !== "") writeFileSync(out, JSON.stringify(rows, null, 1));

/** When the mover came within a tile of a place and stayed, or how near it came. */
function homeOf(seen: readonly Seen[], to: { x: number; y: number }): { at: number | null; missed: number } {
  const off = (s: Seen): number => Math.hypot(s.x - to.x, s.y - to.y);
  const last = seen.at(-1);
  const missed = last === undefined ? Infinity : off(last);
  const at = seen.find((s) => off(s) < 16 && s.speed < 1)?.t ?? null;
  return { at: missed < 16 ? at : null, missed };
}

/** Around a turn of the keys at `at`: the true speed before it, the least in the second after it, and how long until it goes the other way at half its speed before. */
function turnLoss(seen: readonly Seen[], at: number): { before: number; least: number; lost: number; back: number } {
  const before = pace(seen, { from: at - 0.5, to: at }).mean;
  const least = pace(seen, { from: at, to: at + 1 }).least;
  const start = seen.find((s) => s.t >= at);
  const way = start
    ? Math.atan2(
        start.y - (seen[seen.indexOf(start) - 5]?.y ?? start.y),
        start.x - (seen[seen.indexOf(start) - 5]?.x ?? start.x),
      )
    : 0;
  let back = Number.POSITIVE_INFINITY;
  for (let k = 1; k < seen.length; k++) {
    const [a, b] = [seen[k - 1], seen[k]];
    if (!a || !b || b.t <= at) continue;
    const v = Math.hypot(b.x - a.x, b.y - a.y) / b.dt;
    const along = Math.cos(Math.atan2(b.y - a.y, b.x - a.x) - way);
    if (along < -0.7 && v > before / 2) {
      back = b.t - at;
      break;
    }
  }
  return { before, least, lost: before > 0 ? 1 - least / before : 0, back };
}
