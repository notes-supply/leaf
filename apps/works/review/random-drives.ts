/**
 * Drives in the pony trap over the baked country, from places of every kind to places of every kind,
 * each arriving or saying why it stopped (the owner's B1 to B3: a far drive stopped short in silence;
 * stranded with no way; Home from a field):
 *
 *     bun apps/works/review/random-drives.ts <parts-dir> [drives] [seed]
 *
 * `<parts-dir>` holds the country's parts as Leaf bakes them (`<code>-waters.bin`, `-base.bin`, each
 * town's and stretch's), all taken in, so every drive's land is there as it is read. Each drive is the
 * page's own (`Abroad`): you stand at the start, call the trap, get up, and tap the place; it is stepped
 * at 60 frames a second until the trap stands with nothing left to do. It arrives (within a few tiles
 * of the place, or of the clear ground nearest it), or it has said why it stopped (`Trap.why`, which
 * the bar says), or it failed: stopped short in silence, or still going when its time ran out.
 *
 * Starts: on a road between towns, in a lane, in the open, in the middle of a home site, beside water.
 * Ends: a town's square, a site's gate, Home's gate near the capital. Printed: each drive, then the
 * counts; it exits 1 where any failed.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { placeWay } from "@sequoia-leaf/country";
import { freed, type Place } from "@sequoia-leaf/factory";
import { WATER } from "@sequoia-leaf/land";

import { partIn, regionOn } from "../src/country.ts";
import { Abroad } from "../src/figure/abroad.ts";
import { CountrySolid } from "../src/figure/solid.ts";
import { runAt } from "../src/origin.ts";

const [dir = "", drives = "40", seed = "7"] = process.argv.slice(2);
if (dir === "") throw new Error("Usage: bun apps/works/review/random-drives.ts <parts-dir> [drives] [seed]");

const files = readdirSync(dir);
const read = (part: string): Uint8Array => {
  const f = files.find((n) => n.endsWith(`-${part}.bin`));
  if (f === undefined) throw new Error(`No ${part} part in ${dir}`);
  return new Uint8Array(readFileSync(join(dir, f)));
};
const opened = regionOn(read("waters"), read("base"));
if (opened === null) throw new Error("The waters did not read");
const region = opened;
for (const f of files) {
  const m = /-((town|stretch)-[0-9-]+)\.bin$/.exec(f);
  if (m?.[1] === undefined) continue;
  // Every part taken in whole, at once.
  const steps = partIn(region.layout, m[1], new Uint8Array(readFileSync(join(dir, f))));
  while (steps.next().done !== true);
}
runAt({ x: 0, y: 0 });
const solid = new CountrySolid(region);
const towns = region.layout.towns;
const capital = towns.find((t) => t.kind === "metropolis") ?? towns[0];
if (capital === undefined) throw new Error("No towns");

/** A small seeded random, so a run can be had again. */
let state = Number(seed) >>> 0 || 1;
const random = (): number => {
  state ^= state << 13;
  state ^= state >>> 17;
  state ^= state << 5;
  return (state >>> 0) / 4_294_967_296;
};
function pick<T>(xs: readonly T[]): T {
  const x = xs[Math.floor(random() * xs.length)];
  if (x === undefined) throw new Error("Nothing to pick from.");
  return x;
}
const px = (t: { x: number; y: number }): Place => ({ x: t.x * 16 + 8, y: t.y * 16 + 8 });
const far = (a: Place, b: Place): number => Math.hypot(a.x - b.x, a.y - b.y) / 16;

/** A place round a town, `r` tiles off its square at most, standing room clear, whose ground `want` says; null where none was found. */
function placeNear(town: { x: number; y: number }, r: number, want: (p: Place) => boolean): Place | null {
  for (let k = 0; k < 400; k++) {
    const a = random() * 2 * Math.PI;
    const d = random() * r;
    const p = px({ x: Math.round(town.x + Math.cos(a) * d), y: Math.round(town.y + Math.sin(a) * d) });
    if (solid.at(p.x, p.y) === null && want(p)) return p;
  }
  return null;
}

/** The kinds of start, each how a place of it is found. */
const STARTS: Record<string, () => Place | null> = {
  road: () => placeNear(pick(towns), 600, (p) => groundAt(p) === "road"),
  lane: () => placeNear(pick(towns), 200, (p) => groundAt(p) === "lane"),
  open: () => placeNear(pick(towns), 500, (p) => groundAt(p) === "off"),
  site: () => {
    const t = pick(towns);
    const sites = region.layout.sitesIn(t.x - 600, t.y - 600, t.x + 600, t.y + 600).filter((s) => s.kind === "home");
    if (sites.length === 0) return null;
    const s = pick(sites);
    const mid = px({ x: s.x + Math.floor(s.w / 2), y: s.y + Math.floor(s.h / 2) });
    return solid.at(mid.x, mid.y) === null ? mid : null;
  },
  water: () =>
    placeNear(pick(towns), 500, (p) =>
      [1, 0, -1].some((dx) => [1, 0, -1].some((dy) => solid.at(p.x + dx * 24, p.y + dy * 24) === WATER)),
    ),
};

/** The kinds of end. */
const ENDS: Record<string, () => Place | null> = {
  square: () => px(pick(towns)),
  gate: () => {
    const t = pick(towns);
    const s = region.layout.sitesIn(t.x - 900, t.y - 900, t.x + 900, t.y + 900).filter((x) => x.gate !== null);
    const g = s.length === 0 ? null : pick(s).gate;
    return g === null ? null : px(g);
  },
  home: () => {
    const s = region.layout
      .sitesIn(capital.x - 800, capital.y - 800, capital.x + 800, capital.y + 800)
      .filter((x) => x.kind === "home" && x.gate !== null);
    const g = s.length === 0 ? null : pick(s).gate;
    return g === null ? null : px(g);
  },
};

/** The ground a place is on, as the trap's reins see it (`Abroad.groundUnder`, for one standing there). */
function groundAt(p: Place): string {
  const me = new Abroad(region, solid, p);
  return me.groundUnder();
}

interface Ended {
  readonly end: "arrived" | "said" | "silent" | "time";
  readonly words: string | null;
  readonly short: number;
  readonly seconds: number;
  /** Where the trap stood at the end, in tiles, and the ground there. */
  readonly at: string;
}

/** The tile a place is on, as words. */
const tileAt = (p: Place): string => `${Math.floor(p.x / 16)},${Math.floor(p.y / 16)}`;

/** One drive: from `from` to `to`, as a player's page does it; how it ended. */
function drive(from: Place, to: Place): Ended {
  const me = new Abroad(region, solid, from);
  const said: string[] = [];
  me.said = (text: string) => void said.push(text);
  if (!me.call()) return { end: "silent", words: "no trap came", short: far(from, to), seconds: 0, at: tileAt(from) };
  let k = 0;
  for (; k < 60 * 20 && me.phase !== "riding"; k++) me.step(1 / 60);
  if (me.phase !== "riding")
    return { end: "silent", words: "never up in the trap", short: far(from, to), seconds: k / 60, at: tileAt(from) };
  me.tap(to);
  const goal = freed(solid, to.x, to.y);
  // Half as long again as its way by the lanes and roads (`placeWay`) at a lane's pace, and three minutes more.
  const way = placeWay(region.layout, { x: from.x / 16, y: from.y / 16 }, { x: to.x / 16, y: to.y / 16 });
  const long =
    way === null
      ? far(from, to)
      : [...way.out, ...way.roads, ...(way.in ?? [])].reduce(
          (sum, p, i, all) =>
            sum + (i === 0 ? 0 : Math.hypot(p.x - (all[i - 1]?.x ?? p.x), p.y - (all[i - 1]?.y ?? p.y))),
          0,
        );
  const most = 60 * (180 + (1.5 * Math.max(long, far(from, to)) * 16) / 448);
  let still = 0;
  for (k = 0; k < most; k++) {
    me.step(1 / 60);
    const t = me.trap;
    if (t === null) break;
    // Standing with nothing to do for a second (not setting off, no way being driven): it is done.
    still = t.speed === 0 && !t.settingOff && t.bound === null ? still + 1 : 0;
    if (still > 60) break;
  }
  const t = me.trap;
  const short = t === null ? far(from, to) : Math.min(far(t, to), far(t, goal));
  const why = t?.why ?? said.at(-1) ?? null;
  const end = short <= 3 ? "arrived" : k >= most ? "time" : why !== null ? "said" : "silent";
  const at = t === null ? tileAt(from) : `${tileAt(t)} on ${me.groundUnder()}`;
  return { end, words: why, short: Math.round(short), seconds: Math.round(k / 60), at };
}

const counts = { arrived: 0, said: 0, silent: 0, time: 0 };
const n = Number(drives);
const began = performance.now();
for (let i = 0; i < n; i++) {
  const [s, e] = [pick(Object.keys(STARTS)), pick(Object.keys(ENDS))];
  const from = STARTS[s]?.() ?? null;
  const to = ENDS[e]?.() ?? null;
  if (from === null || to === null) {
    i--;
    continue;
  }
  // Only from drive `SKIP` on (its places picked as ever, so a drive is had again alone).
  if (i + 1 < Number(process.env.SKIP ?? 0)) continue;
  const r = drive(from, to);
  counts[r.end]++;
  console.log(
    `${String(i + 1).padStart(3)} ${s.padEnd(5)} ${Math.floor(from.x / 16)},${Math.floor(from.y / 16)} → ${e.padEnd(6)} ${Math.floor(to.x / 16)},${Math.floor(to.y / 16)} ${String(Math.round(far(from, to))).padStart(6)} tiles: ${r.end}${r.end === "arrived" ? "" : `, ${r.short} tiles short at ${r.at}`} in ${r.seconds} s${r.words === null ? "" : ` ("${r.words}")`}`,
  );
}
console.log(
  `${n} drives in ${Math.round((performance.now() - began) / 1000)} s: ${counts.arrived} arrived, ${counts.said} said why they stopped, ${counts.silent} stopped in silence, ${counts.time} still going when their time ran out.`,
);
process.exit(counts.silent + counts.time > 0 ? 1 : 0);
