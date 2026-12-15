/**
 * The lane generator judged over many yards (`src/lane.ts`): staged yards laid on the world's home sites as the
 * claim route lays them (`placeOn` on the site's land), each given docks where a member puts them (the free tiles
 * of its land furthest from its gate first, as in the report that asked for the lane), its gate its site's. For
 * each yard, the measures a lane is held to, and a picture of its floor as the page paints it (`floorOf`) with
 * what stands as dark boxes, belts as grey, and the gate marked; then a sheet of all of them, the worst first.
 *
 *     bun apps/works/review/lanes.ts [out-dir] [--sites <n>] [--reads]
 * With --reads, time the frames journey's yard on each site, before and after a fresh
 * copy arrives and after lifting a crate away from the lane. The pictures also check that the same lane is drawn.
 *
 * Measures: whether the trunk reached the depot's door; a branch for each dock; pixels of lane under what stands
 * (never more than its edge's wander: the lane runs between); the longest dead-straight run (points within 0.75
 * pixels of the line between its ends), in tiles; the sharpest angle a branch leaves the trunk at; the time the
 * lane took. Then each yard again with a piece put down away from the lane (the lane must stay the very same) and
 * one put on it (it bends; how far the field moved, in tiles).
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

import { fits, holdsOn, landOr, outpostRule, yardNeeds, yardRule } from "@sequoia-leaf/country";
import { gateSeams, type WorldGround, worldSiteGround } from "@sequoia-leaf/country/world";
import * as F from "@sequoia-leaf/factory";
import { give, staged } from "@sequoia-leaf/factory/test/yards.ts";
import { Scope } from "@sequoia-leaf/kit/scope.ts";
import { readWorld, type Site } from "@sequoia-leaf/world";
import { readGrey } from "@sequoia-leaf/world/png";

import { floorOf } from "../src/art/ground.ts";
import { readForPlay } from "../src/catch-up.ts";
import { gateOf, tellGate } from "../src/figure/gate.ts";
import { costsOf, docksOf, type Lane, laneFor, laneMoved, laneTd, makeLane } from "../src/lane.ts";
import { layout } from "../src/layout.ts";
import { inSteps } from "../src/steps.ts";
import { banks } from "./stalls.ts";

const args = process.argv.slice(2);
const reads = args.includes("--reads");
if (reads) args.splice(args.indexOf("--reads"), 1);
const busy = reads ? banks(true) : null;
const sitesAt = args.indexOf("--sites");
const many = sitesAt >= 0 ? Number(args.splice(sitesAt, 2)[1]) : 30;
const out = resolve(args[0] ?? join(process.env["TMPDIR"] ?? "/tmp", "works-lanes"));
mkdirSync(out, { recursive: true });

const data = (f: string): Uint8Array =>
  readFileSync(fileURLToPath(import.meta.resolve(`@sequoia-leaf/world/data/${f}`)));
const world = readWorld(new TextDecoder().decode(data("world.json")));
const ground: WorldGround = {
  size: readGrey(data("ground.png")).side,
  ground: readGrey(data("ground.png")).bytes,
  height: readGrey(data("height.png")).bytes,
  sites: readGrey(data("sites.png")).bytes,
};

/** A yard laid on a site's land as the claim route lays it, or null where it does not go. */
function laidOn(y: F.Yard, site: Site): F.Yard | null {
  if (!fits(site, yardNeeds(y))) return null;
  const rule = yardRule(y);
  const parts = landOr(worldSiteGround(ground, site, world.sites.indexOf(site)), rule);
  if ("refused" in parts) return null;
  const body = F.landText(parts);
  const land = F.landFromRecord(body, new Bun.CryptoHasher("sha256").update(body).digest("hex"));
  if (land === null) return null;
  const placed = F.placeOn(
    y,
    land,
    holdsOn(rule.home?.built ?? null, parts),
    y.routes.map((r) => r.length),
  );
  return "refused" in placed ? null : placed.yard;
}

/** Docks put where a member might: on free tiles the yard owns, the furthest from the gate first, a few tiles apart. */
function addDocks(y: F.Yard, gate: readonly [number, number], n: number): void {
  const { land } = y;
  const costs = costsOf(y, null);
  const owned = (i: number): boolean => {
    const p = land.plots[land.plot[i] ?? F.NONE];
    return p !== undefined && y.plots.includes(p.plot);
  };
  const spots: number[] = [];
  for (let i = 0; i < costs.length; i++)
    if ((costs[i] ?? Infinity) < Infinity && owned(i) && y.kind[i] === F.NONE) spots.push(i);
  const far = (i: number): number => Math.hypot((i % land.w) - gate[0], Math.floor(i / land.w) - gate[1]);
  spots.sort((a, b) => far(b) - far(a));
  const put: number[] = [];
  for (const i of spots) {
    if (put.length >= n) break;
    if (put.some((j) => Math.hypot((i % land.w) - (j % land.w), Math.floor(i / land.w) - Math.floor(j / land.w)) < 6))
      continue;
    // Set straight into the yard's tiles (the lane reads nothing else of a dock): the rules open docks only with an outpost.
    y.kind[i] = put.length % 2 === 0 ? F.LOADING : F.CARTDOCK;
    y.dir[i] = 0;
    y.part[i] = 0;
    put.push(i);
  }
}

interface Measured {
  name: string;
  yard: F.Yard;
  lane: Lane;
  gate: ReturnType<typeof gateOf>;
  reached: boolean;
  docks: number;
  branches: number;
  under: number;
  straight: number;
  sharpest: number;
  ms: number;
  steadyOff: boolean;
  bendOn: number;
  bendMs: number;
}

/** Pixels of the lane (well inside its edge) on the middle of tiles where something stands (its edge may graze a corner). */
function under(y: F.Yard, lane: Lane): number {
  const costs = costsOf(y, null);
  let n = 0;
  for (let i = 0; i < costs.length; i++) {
    if ((costs[i] ?? 0) !== Infinity || (y.land.plot[i] ?? F.NONE) === F.NONE) continue;
    const k = y.kind[i] ?? F.NONE;
    // A branch meets its dock: it ends under the dock's own picture.
    if (k === F.NONE || k === F.LOADING || k === F.CARTDOCK) continue;
    const [tx, ty] = [i % y.land.w, Math.floor(i / y.land.w)];
    for (let py = 4; py < 12; py++)
      for (let px = 4; px < 12; px++) if (laneTd(lane, tx * 16 + px, ty * 16 + py) < -2.5) n++;
  }
  return n;
}

/** The longest run of a way's points lying within 0.75 pixels of the line between its ends, in tiles. */
function straightest(lane: Lane): number {
  let best = 0;
  for (const w of lane.ways) {
    let jump = 0;
    for (let k = 1; k < w.at.length / 2; k++)
      jump = Math.max(
        jump,
        Math.hypot((w.at[2 * k] ?? 0) - (w.at[2 * k - 2] ?? 0), (w.at[2 * k + 1] ?? 0) - (w.at[2 * k - 1] ?? 0)),
      );
    if (w.at.some((v) => !Number.isFinite(v)) || w.half.some((v) => !Number.isFinite(v)))
      console.log("a way with a point that is no number");
    if (jump > 4) console.log(`a way jumps ${jump.toFixed(1)} px between points (${w.at.length / 2} points)`);
    const m = w.at.length / 2;
    for (let a = 0; a + 2 < m; a++) {
      let b = a + 2;
      for (; b < m; b++) {
        const [ax, ay, bx, by] = [w.at[2 * a] ?? 0, w.at[2 * a + 1] ?? 0, w.at[2 * b] ?? 0, w.at[2 * b + 1] ?? 0];
        const len = Math.hypot(bx - ax, by - ay) || 1;
        let ok = true;
        for (let k = a + 1; k < b && ok; k++) {
          const [px, py] = [w.at[2 * k] ?? 0, w.at[2 * k + 1] ?? 0];
          if (Math.abs((px - ax) * (by - ay) - (py - ay) * (bx - ax)) / len > 0.75) ok = false;
        }
        if (!ok) break;
      }
      const [ax, ay, bx, by] = [
        w.at[2 * a] ?? 0,
        w.at[2 * a + 1] ?? 0,
        w.at[2 * (b - 1)] ?? 0,
        w.at[2 * (b - 1) + 1] ?? 0,
      ];
      best = Math.max(best, Math.hypot(bx - ax, by - ay) / 16);
    }
  }
  return best;
}

/** The sharpest a branch turns in its first two tiles off the trunk, in degrees (180 none). */
function sharpest(lane: Lane): number {
  let worst = 180;
  for (const w of lane.ways.slice(1)) {
    const m = w.at.length / 2;
    for (let k = 3; k + 3 < Math.min(m, 14); k++) {
      const [ax, ay, bx, by, cx, cy] = [
        w.at[2 * (k - 3)] ?? 0,
        w.at[2 * (k - 3) + 1] ?? 0,
        w.at[2 * k] ?? 0,
        w.at[2 * k + 1] ?? 0,
        w.at[2 * (k + 3)] ?? 0,
        w.at[2 * (k + 3) + 1] ?? 0,
      ];
      const [ux, uy, vx, vy] = [ax - bx, ay - by, cx - bx, cy - by];
      const ang =
        (Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1)))) *
          180) /
        Math.PI;
      worst = Math.min(worst, ang);
    }
  }
  return worst;
}

/** A tile free, owned, a few tiles off the lane, and one on the trunk's middle: where the steadiness pieces go. */
function spotsFor(y: F.Yard, lane: Lane): { off: number; on: number } {
  const costs = costsOf(y, null);
  const { land } = y;
  let off = -1;
  for (let i = 0; i < costs.length && off < 0; i++) {
    if ((costs[i] ?? Infinity) === Infinity || y.kind[i] !== F.NONE) continue;
    const [tx, ty] = [i % land.w, Math.floor(i / land.w)];
    let near = false;
    for (let dy = -3; dy <= 3 && !near; dy++)
      for (let dx = -3; dx <= 3; dx++) if (lane.path[(ty + dy) * land.w + tx + dx] === 1) near = true;
    const p = land.plots[land.plot[i] ?? F.NONE];
    if (!near && p !== undefined && y.plots.includes(p.plot)) off = i;
  }
  const trunk = lane.ways[0]?.at ?? new Float32Array(0);
  let on = -1;
  // The trunk's point nearest its middle on a free tile the yard owns, away from the depot's doorstep.
  const door = (land.depot[1] + 2) * land.w + land.depot[0];
  for (let d = 0, m = trunk.length / 2; on < 0 && d < m; d++) {
    const k = Math.floor(m / 2) + (d % 2 === 0 ? d / 2 : -(d + 1) / 2);
    if (k < 0 || k >= m) continue;
    const i = Math.floor((trunk[2 * k + 1] ?? 0) / 16) * land.w + Math.floor((trunk[2 * k] ?? 0) / 16);
    const p = land.plots[land.plot[i] ?? F.NONE];
    if (i !== door && y.kind[i] === F.NONE && lane.path[i] === 1 && p !== undefined && y.plots.includes(p.plot)) on = i;
  }
  return { off, on };
}

const STAGES = ["new", "mid", "hall", "study", "gate", "large"] as const;

/** A staged yard on a site, its gate told, its docks put down: made the same each time. */
function yardOn(site: Site, stage: (typeof STAGES)[number]): F.Yard | null {
  const y = laidOn(busy ?? staged(stage), site);
  if (y === null) return null;
  const gt: [number, number] = [site.gate.x - site.x, site.gate.y - site.y];
  tellGate(y.land, gt[0], gt[1]);
  if (!busy && stage !== "new") addDocks(y, gt, stage === "large" ? 5 : 3);
  return y;
}

// The painted sheets show the original lanes. Also compare the paths the
// figures use and every field sample after the crate has displaced a lane.
function lanePrint(lane: Lane): string {
  const hash = new Bun.CryptoHasher("sha256");
  hash.update(JSON.stringify([lane.box, lane.reached]));
  hash.update(lane.path).update(lane.tiles).update(lane.field);
  for (const w of lane.ways) hash.update(w.at).update(w.half);
  return hash.digest("hex");
}

function firstTick(y: F.Yard): number {
  const start = performance.now();
  F.step(y);
  return performance.now() - start;
}

// Include the same nine outposts as the visit through Town. Their lands
// are already in hand when a tab wakes, but all their yards must be read.
const outposts = reads
  ? world.sites
      .filter((site) => site.kind === "outpost" && site.name !== "Green Field")
      .slice(0, F.OUTPOST_FLAT - 1)
      .map((site) => {
        const { kind, rich } = gateSeams(world, site);
        const parts = landOr(worldSiteGround(ground, site, world.sites.indexOf(site)), outpostRule(kind, rich));
        if ("refused" in parts) throw Error("The outpost did not fit");
        const body = F.landText(parts);
        const land = F.landFromRecord(body, new Bun.CryptoHasher("sha256").update(body).digest("hex"));
        if (!land) throw Error("The outpost did not read back");
        return { site, land };
      })
  : [];
const homes = world.sites.filter((s) => s.kind === "home");
const step = reads ? 1 : Math.max(1, Math.floor(homes.length / many));
const results: Measured[] = [];
for (let k = 0, n = 0; k < homes.length && n < many; k += step) {
  const site = homes[k];
  if (site === undefined) continue;
  const stage = STAGES[n % STAGES.length] ?? "mid";
  const y = yardOn(site, stage);
  if (y === null) continue;
  n++;
  const owned = y.land.plots.map((p) => y.plots.includes(p.plot));
  const gate = gateOf(y.land, owned);
  const t0 = performance.now();
  const lane = makeLane(y, gate);
  const ms = performance.now() - t0;
  if (reads) {
    const lands = new Map([[y.land.id ?? "", y.land]]);
    for (const { site: gateSite, land } of outposts) {
      F.addOutpost(y, land, gateSite.id);
      lands.set(land.id ?? "", land);
    }
    const text = F.encode(y);
    const start = performance.now();
    const first = layout(y);
    const drawn = performance.now();
    const next = F.decode(text, lands);
    if (!next || next.outposts.length !== outposts.length) throw Error("The staged yard did not read back");
    const took = performance.now();
    const again = layout(next);
    const done = performance.now();
    if (laneMoved(first.lane, again.lane)) throw Error("The lane moved on a read");
    const reading = new Scope();
    const slices: number[] = [];
    const coldLands = new Map(lands);
    // An opening has no paths or terrain noise cached under this land.
    coldLands.set(y.land.id ?? "", { ...y.land });
    // oxlint-disable-next-line no-await-in-loop -- time one read at a time, before the next site's work
    const unpacked = await inSteps(readForPlay(text, coldLands), reading, (from, to) => slices.push(to - from));
    reading.close();
    if (!unpacked || F.encode(unpacked) !== F.encode(next)) throw Error("The read changed between turns");
    const startDraw = performance.now();
    const seen = layout(unpacked);
    const coldLayout = performance.now() - startDraw;
    if (laneMoved(first.lane, seen.lane)) throw Error("The first lane changed while preparing the yard");
    const cold = firstTick(next);
    const ready = firstTick(unpacked);
    if (F.encode(unpacked) !== F.encode(next)) throw Error("The first tick changed after preparing the yard");
    console.log(
      "Site",
      site.id,
      "docks",
      docksOf(y).length,
      "layout",
      (drawn - start).toFixed(2),
      "read",
      (took - drawn).toFixed(2),
      "new layout",
      (done - took).toFixed(2),
      "turns",
      slices.length,
      "longest",
      Math.max(...slices).toFixed(2),
      "opening layout",
      coldLayout.toFixed(2),
      "first tick",
      cold.toFixed(2),
      "prepared",
      ready.toFixed(2),
    );
  }
  // Steadiness: the same yard with a pylon put down away from the lane, then one on it.
  const spots = spotsFor(y, lane);
  let steadyOff = true;
  let bendOn = 0;
  const base = yardOn(site, stage) ?? y;
  const kept = laneFor(base, gate);
  // A crate stands (a pylon may not be open to the yard): put down by the rules, each a revision.
  const putAt = (i: number): boolean =>
    !("refused" in give(base, { do: "build", kind: "crate", x: i % y.land.w, y: Math.floor(i / y.land.w), dir: 0 }));
  let offPut = false;
  let onPut = false;
  if (spots.off >= 0 && putAt(spots.off)) {
    offPut = true;
    steadyOff = laneFor(base, gate) === kept;
    if (reads) {
      const lifted = give(base, { do: "remove", x: spots.off % y.land.w, y: Math.floor(spots.off / y.land.w) });
      if ("refused" in lifted) throw Error("Could not lift the crate away from the lane");
      const t0 = performance.now();
      const restored = laneFor(base, gate);
      const elapsed = performance.now() - t0;
      if (laneMoved(kept, restored)) throw Error("The lane moved after lifting the crate");
      console.log("Site", site.id, "lift away from lane", elapsed.toFixed(2), "kept", kept === restored);
      if (!putAt(spots.off)) throw Error("Could not put back the crate away from the lane");
      laneFor(base, gate);
    }
  }
  let bendMs = 0;
  if (spots.on >= 0 && putAt(spots.on)) {
    onPut = true;
    const t1 = performance.now();
    const bent = laneFor(base, gate);
    bendMs = performance.now() - t1;
    if (reads) console.log("Site", site.id, "bend", bendMs.toFixed(2), "lanes", lanePrint(kept), lanePrint(bent));
    const moved = laneMoved(kept, bent);
    bendOn = moved === null ? 0 : Math.max(moved.w, moved.h) / 16;
  }
  if (!offPut || !onPut) console.log(`${site.id} ${stage}: steadiness pieces put off ${offPut}, on ${onPut}`);
  results.push({
    name: `${String(n).padStart(2, "0")}-${reads ? "frames" : stage}-site${site.id}`,
    yard: y,
    lane,
    gate,
    reached: lane.reached,
    docks: docksOf(y).length,
    branches: lane.ways.length - 1,
    under: under(y, lane),
    straight: straightest(lane),
    sharpest: sharpest(lane),
    ms,
    steadyOff,
    bendOn,
    bendMs,
  });
}

/** A PNG of RGBA pixels. */
function png(w: number, h: number, rgba: Uint8Array): Uint8Array {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Uint8Array): number => {
    let c = 0xffffffff;
    for (const x of b) c = (crcTable[(c ^ x) & 255] ?? 0) ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, body: Uint8Array): Uint8Array => {
    const made = new Uint8Array(12 + body.length);
    const v = new DataView(made.buffer);
    v.setUint32(0, body.length);
    made.set(new TextEncoder().encode(type), 4);
    made.set(body, 8);
    v.setUint32(8 + body.length, crc(made.subarray(4, 8 + body.length)));
    return made;
  };
  const head = new Uint8Array(13);
  const hv = new DataView(head.buffer);
  hv.setUint32(0, w);
  hv.setUint32(4, h);
  head.set([8, 6, 0, 0, 0], 8);
  const raw = new Uint8Array((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) raw.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), y * (w * 4 + 1) + 1);
  const parts = [
    Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", head),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", new Uint8Array(0)),
  ];
  const all = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const p of parts) {
    all.set(p, at);
    at += p.length;
  }
  return all;
}

const hex = (c: string): [number, number, number] =>
  [1, 3, 5].map((i) => Number.parseInt(c.slice(i, i + 2), 16)) as [number, number, number];

/** A yard's floor as the page paints it, what stands dark, belts grey, the gate and its way out red: the land's own pixels. */
function picture(m: Measured): { w: number; h: number; px: Uint8Array } {
  const { land } = m.yard;
  const [w, h] = [land.w * 16, land.h * 16];
  const owned = land.plots.map((p) => m.yard.plots.includes(p.plot));
  const floor = floorOf(land, undefined, false, false, () => m.lane);
  const px = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = Math.floor(y / 16) * land.w + Math.floor(x / 16);
      const plot = land.plot[i] ?? F.NONE;
      let c: [number, number, number] =
        plot === F.NONE ? [18, 22, 26] : hex(floor(x, y, !(owned[plot] ?? false)) || "#000000");
      const k = m.yard.kind[i] ?? F.NONE;
      const [fx, fy] = [x % 16, y % 16];
      if (k !== F.NONE && F.CARRIES[k] === 1 && fx >= 5 && fx < 11 && fy >= 5 && fy < 11) c = [150, 150, 160];
      else if (k !== F.NONE && F.CARRIES[k] !== 1 && fx >= 2 && fx < 14 && fy >= 2 && fy < 14)
        c = k === F.LOADING || k === F.CARTDOCK ? [70, 120, 200] : [40, 34, 44];
      px.set([...c, 255], (y * w + x) * 4);
    }
  for (let d = -3; d <= 3; d++)
    for (let e = -3; e <= 3; e++) {
      const [x, y] = [Math.round(m.gate.x + d), Math.round(m.gate.y + e)];
      if (x >= 0 && y >= 0 && x < w && y < h) px.set([220, 40, 40, 255], (y * w + x) * 4);
    }
  return { w, h, px };
}

if (reads && !results.length) throw Error("No home could hold the busy yard");
results.sort((a, b) => Number(a.reached) - Number(b.reached) || b.under - a.under || b.straight - a.straight);
const lines = [
  "yard | reached | docks/branches | px under | straightest (tiles) | sharpest branch (deg) | ms | steady off | bend on (tiles) | bend ms",
];
for (const m of results) {
  lines.push(
    `${m.name} | ${m.reached ? "yes" : "NO"} | ${m.docks}/${m.branches} | ${m.under} | ${m.straight.toFixed(1)} | ${m.sharpest.toFixed(0)} | ${m.ms.toFixed(1)} | ${m.steadyOff ? "yes" : "NO"} | ${m.bendOn.toFixed(1)} | ${m.bendMs.toFixed(1)}`,
  );
  const p = picture(m);
  writeFileSync(join(out, `${m.name}.png`), png(p.w, p.h, p.px));
  // Its yard and lane alone, two tiles round them: what a member sees of it close in.
  const { land } = m.yard;
  let [x0, y0, x1, y1] = [
    m.lane.box.x * 4,
    m.lane.box.y * 4,
    (m.lane.box.x + m.lane.box.w) * 4,
    (m.lane.box.y + m.lane.box.h) * 4,
  ];
  for (let i = 0; i < land.plot.length; i++) {
    const plot = land.plots[land.plot[i] ?? F.NONE];
    if (plot === undefined || !m.yard.plots.includes(plot.plot)) continue;
    const [tx, ty] = [(i % land.w) * 16, Math.floor(i / land.w) * 16];
    [x0, y0, x1, y1] = [Math.min(x0, tx), Math.min(y0, ty), Math.max(x1, tx + 16), Math.max(y1, ty + 16)];
  }
  [x0, y0] = [Math.max(0, x0 - 32), Math.max(0, y0 - 32)];
  [x1, y1] = [Math.min(p.w, x1 + 32), Math.min(p.h, y1 + 32)];
  const crop = new Uint8Array((x1 - x0) * (y1 - y0) * 4);
  for (let y = y0; y < y1; y++)
    crop.set(p.px.subarray((y * p.w + x0) * 4, (y * p.w + x1) * 4), (y - y0) * (x1 - x0) * 4);
  writeFileSync(join(out, `${m.name}-yard.png`), png(x1 - x0, y1 - y0, crop));
}
const sorted = (f: (m: Measured) => number): number[] => results.map(f).toSorted((a, b) => a - b);
const [ms, bends, bendMs] = [sorted((m) => m.ms), sorted((m) => m.bendOn), sorted((m) => m.bendMs)];
const mid = (v: number[]): string => (v[Math.floor(v.length / 2)] ?? 0).toFixed(1);
lines.push(
  `${results.length} yards; a lane whole: median ${mid(ms)} ms, most ${(ms.at(-1) ?? 0).toFixed(1)} ms; again for a piece on it: median ${mid(bendMs)} ms, most ${(bendMs.at(-1) ?? 0).toFixed(1)} ms; the field it moved: median ${mid(bends)} tiles, most ${(bends.at(-1) ?? 0).toFixed(1)}; longest straight ${Math.max(...results.map((m) => m.straight)).toFixed(1)} tiles; off the lane, the very same lane: ${results.filter((m) => m.steadyOff).length} of ${results.length}`,
);
writeFileSync(join(out, "measures.txt"), `${lines.join("\n")}\n`);
console.log(lines.join("\n"));
console.log(`pictures in ${out}`);
