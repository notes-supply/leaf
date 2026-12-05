/**
 * `bun run survey -- --into <folder> <seeds>`: the facts the country's seed is chosen by
 * (`docs/COUNTRY.md`, section 5), for each seed of a list (`1-16`, or `3 7 9`). For each seed it works
 * out the base and the capital's town part (kept under `<folder>/plans`, so a second survey reads
 * them), and writes into the folder one line of facts for each seed (`facts.txt`) and a picture of
 * the region's far map (`seed-<n>.png`). Each seed is worked out in a process of its own, as many at
 * once as `--at-once` says (the machine's processors, at least 2 and at most 8, by default).
 *
 * `bun run survey -- --into <folder> --towns <seed>` writes instead, for every town of one seed, a
 * line of how many home sites it has and how many hold each stamp (`towns-<seed>.txt`): each town's
 * part worked out in a process of its own.
 *
 * The facts of a seed:
 * - the towns of its plan;
 * - the capital's home sites, and how many of them hold each stamp of the guild land (section 6,
 *   "The stamp": the homestead, 48 by 36, and the land out to its second, third and fourth rings, 80
 *   by 60, 112 by 84 and 144 by 108), unturned, with `CLEAR` tiles clear of the outline all round;
 * - tiles in a straight line from the middle of the capital's square to the nearest water of a
 *   river or a lake, and to the nearest open sea (`toSea`): a basin below the sea's level inland
 *   is no coast;
 * - the capital's median and longest way from a home's gate to the square, in tiles, by lane and
 *   road (`Parcel.way`).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { deflateSync } from "node:zlib";

import { codeMark, type Keeping, keptMap, keptRegion, keptTown } from "../src/cache.ts";
import { P } from "../src/cover.ts";
import { type Land, LAND_CHUNK, LIT, readMap, REGION, STARTER, TEXEL } from "../src/index.ts";
import type { Cut } from "../src/parcels.ts";
import { CELL, GRID } from "../src/waters.ts";

/** Tiles, along x and along y: the stamps of the guild land, the homestead and out to each ring after it. */
const STAMPS = [
  [48, 36],
  [80, 60],
  [112, 84],
  [144, 108],
] as const;
/** Tiles a stamp keeps clear of the site's outline on every side (`docs/COUNTRY.md`, section 6). */
const CLEAR = 4;
/** The capital's number among the towns: the metropolis is the first. */
const CAPITAL = 0;
/** Tiles: how far a river or a lake is looked for. */
const RIVER_MOST = 4000;
/** Tiles between the places the sea is first looked for at, and how far round the nearest of them it is looked for tile by tile. */
const SEA_STEP = 16;
const SEA_ROUND = 24;

/** One seed's facts. */
interface Facts {
  readonly seed: number;
  readonly towns: number;
  readonly homes: number;
  readonly holds: readonly number[];
  readonly river: number | null;
  readonly sea: number;
  readonly wayMedian: number;
  readonly wayLongest: number;
}

/** How many of some home sites hold each stamp (`STAMPS`), unturned, `CLEAR` tiles clear of the outline. */
function stampsHeld(homes: readonly Cut[]): number[] {
  const boxes = homes.map((cut) => ({ inside: cut.outline.box(), w: cut.parcel.w }));
  return STAMPS.map(
    ([rw, rh]) => boxes.filter((box) => holds(box.inside, box.w, rw + 2 * CLEAR, rh + 2 * CLEAR)).length,
  );
}

/** Whether a box of tiles (1 inside, `w` wide) holds a rectangle of `rw` by `rh` tiles, unturned: some row has `rw` columns side by side each with `rh` tiles inside above it, that row's own counted. */
function holds(inside: Uint8Array, w: number, rw: number, rh: number): boolean {
  const up = new Int32Array(w);
  for (let y = 0; y * w < inside.length; y++) {
    let run = 0;
    for (let x = 0; x < w; x++) {
      up[x] = inside[y * w + x] === 1 ? (up[x] ?? 0) + 1 : 0;
      run = (up[x] ?? 0) >= rh ? run + 1 : 0;
      if (run >= rw) return true;
    }
  }
  return false;
}

/** Whether water at a tile is the sea's: still water (`Waters.still`, a lake's or the sea's own) that is no lake's. */
const isSea = (land: Land, x: number, y: number): boolean => land.waters.still(x, y) && land.waters.lakeAt(x, y) < 0;

/** The squares of the waters' grid that are the open sea, 1 each: below the sea's level (`Waters.sea`) and joined to the region's edge by others that are, side by side. */
function openSea(land: Land): Uint8Array {
  const open = new Uint8Array(GRID * GRID);
  const next: number[] = [];
  const reach = (i: number, j: number): void => {
    const k = j * GRID + i;
    if (i < 0 || j < 0 || i >= GRID || j >= GRID || open[k] === 1 || !land.waters.sea(k)) return;
    open[k] = 1;
    next.push(k);
  };
  for (let k = 0; k < GRID; k++) {
    reach(k, 0);
    reach(k, GRID - 1);
    reach(0, k);
    reach(GRID - 1, k);
  }
  for (let k = next.pop(); k !== undefined; k = next.pop()) {
    const [i, j] = [k % GRID, Math.floor(k / GRID)];
    reach(i + 1, j);
    reach(i - 1, j);
    reach(i, j + 1);
    reach(i, j - 1);
  }
  return open;
}

/** Each place on the ring of chunks `k` chunks round chunk `cx`, `cy` (the chunk itself for 0). */
function ring(cx: number, cy: number, k: number): [number, number][] {
  if (k === 0) return [[cx, cy]];
  const out: [number, number][] = [];
  for (let d = -k; d <= k; d++) out.push([cx + d, cy - k], [cx + d, cy + k]);
  for (let d = -k + 1; d < k; d++) out.push([cx - k, cy + d], [cx + k, cy + d]);
  return out;
}

/**
 * Tiles from a place to the nearest tile of a river's or a lake's water, deep or shallow, as the
 * land's chunks have it: the sea's water (`isSea`) is not counted.
 * The chunks are read in rings round the place until no nearer tile can lie further out. Null where
 * there is none within `most`.
 */
function toRiverOrLake(land: Land, x: number, y: number, most: number): number | null {
  const { water, shallows } = land.parts;
  const [cx, cy] = [Math.floor(x / LAND_CHUNK), Math.floor(y / LAND_CHUNK)];
  let best = Number.POSITIVE_INFINITY;
  for (let k = 0; (k - 1) * LAND_CHUNK < Math.min(best, most); k++)
    for (const [i, j] of ring(cx, cy, k)) {
      const ground = land.chunk(i, j);
      for (let t = 0; t < ground.length; t++) {
        const g = ground[t];
        if (g !== water && g !== shallows) continue;
        const [tx, ty] = [i * LAND_CHUNK + (t % LAND_CHUNK), j * LAND_CHUNK + Math.floor(t / LAND_CHUNK)];
        const d = Math.hypot(tx - x, ty - y);
        if (d >= best) continue;
        if (g === water && isSea(land, tx, ty)) continue;
        best = d;
      }
    }
  return best <= most ? Math.round(best) : null;
}

/**
 * Tiles from a place to the nearest open sea: water on the land as its maps draw it
 * (`Land.sketchPart`) that is the sea's (`isSea`), in or beside a square of the open sea
 * (`openSea`); and anything off the region. Looked for every `SEA_STEP` tiles in squares round the place until no
 * nearer can lie further out, and then tile by tile round the nearest found.
 */
function toSea(land: Land, x: number, y: number): number {
  const out = { h: 0 };
  const open = openSea(land);
  const besideOpen = (sx: number, sy: number): boolean => {
    const [i, j] = [Math.floor(sx / CELL), Math.floor(sy / CELL)];
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) if (open[(j + dj) * GRID + i + di] === 1) return true;
    return false;
  };
  const sea = (sx: number, sy: number): boolean => {
    const off = sx < 0 || sy < 0 || sx >= REGION || sy >= REGION;
    return off || (besideOpen(sx, sy) && land.sketchPart(sx, sy, out) === P.water && isSea(land, sx, sy));
  };
  let [best, bx, by] = [Number.POSITIVE_INFINITY, x, y];
  const look = (sx: number, sy: number): void => {
    const d = Math.hypot(sx - x, sy - y);
    if (d < best && sea(sx, sy)) [best, bx, by] = [d, sx, sy];
  };
  for (let r = 0; r < best; r += SEA_STEP)
    for (let d = -r; d <= r; d += SEA_STEP) {
      look(x + d, y - r);
      look(x + d, y + r);
      look(x - r, y + d);
      look(x + r, y + d);
    }
  const [cx, cy] = [bx, by];
  for (let dy = -SEA_ROUND; dy <= SEA_ROUND; dy++)
    for (let dx = -SEA_ROUND; dx <= SEA_ROUND; dx++) look(cx + dx, cy + dy);
  return Math.round(best);
}

/** Muted colours of the land's parts, by their numbers in `P`, as a far map's texel names them. */
const COLOURS: readonly (readonly [number, number, number])[] = [
  [138, 150, 98], // open
  [84, 106, 66], // wood
  [64, 104, 132], // water
  [112, 150, 168], // shallows
  [206, 192, 150], // shore
  [150, 128, 100], // road
  [116, 128, 100], // bank
  [150, 144, 134], // rock
  [104, 98, 90], // face
];
/** How bright a texel is drawn by how it is lit (`LIT`). */
const LIGHT: Readonly<Record<number, number>> = { [LIT.shade]: 0.82, [LIT.plain]: 1, [LIT.light]: 1.12 };

/** A far map's texels as rows of colour, three bytes a texel: a town's own ground's edge dark. */
function coloured(texels: Uint8Array): Uint8Array {
  const rgb = new Uint8Array(texels.length * 3);
  texels.forEach((texel, k) => {
    const [r, g, b] = COLOURS[texel & TEXEL.parts] ?? [255, 0, 255];
    const light = (texel & TEXEL.own) === 0 ? (LIGHT[(texel >> TEXEL.lit) & TEXEL.lights] ?? 1) : 0.3;
    rgb.set(
      [r, g, b].map((c) => Math.min(255, Math.round(c * light))),
      k * 3,
    );
  });
  return rgb;
}

/** A chunk of a PNG: its length, its type, its data and their check. */
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length + 12);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(new TextEncoder().encode(type), 4);
  out.set(data, 8);
  view.setUint32(data.length + 8, Bun.hash.crc32(out.subarray(4, data.length + 8)));
  return out;
}

/** A PNG of rows of colour, three bytes a pixel. */
function png(width: number, height: number, rgb: Uint8Array): Uint8Array {
  const raw = new Uint8Array((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) raw.set(rgb.subarray(y * width * 3, (y + 1) * width * 3), y * (width * 3 + 1) + 1);
  const head = new Uint8Array(13);
  const view = new DataView(head.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  head.set([8, 2, 0, 0, 0], 8);
  const parts = [
    Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", head),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", new Uint8Array(0)),
  ];
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** A list of numbers sorted, and the one at the middle (the higher of two). */
const median = (values: readonly number[]): number =>
  values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/** Where a survey keeps the parts it works out, under this code. */
const keepingIn = (folder: string): Keeping => ({ dir: join(folder, "plans"), code: codeMark() });

/** A town's home sites, its part kept (worked out where it is not yet) on a region that has nothing else of its plan laid. */
function homesOf(seed: number, town: number, folder: string): { region: ReturnType<typeof keptRegion>; homes: Cut[] } {
  const region = keptRegion(STARTER, seed, keepingIn(folder), true);
  const homes = keptTown(STARTER, region, town, keepingIn(folder)).cuts.filter((cut) => cut.parcel.kind === "home");
  return { region, homes };
}

/** One seed's facts, and its far map drawn into the folder; its parts kept under `<folder>/plans`. */
function survey(seed: number, folder: string): Facts {
  const { region, homes } = homesOf(seed, CAPITAL, folder);
  const capital = region.layout.town;
  const map = readMap(keptMap(STARTER, region, "region", keepingIn(folder)), seed, "region", capital);
  if (map === null) throw new Error(`Seed ${seed}'s far map was not whole.`);
  const side = Math.sqrt(map.length);
  writeFileSync(join(folder, `seed-${seed}.png`), png(side, side, coloured(map)));
  const ways = homes.map((cut) => cut.parcel.way.reduce((sum, stretch) => sum + stretch.length, 0));
  return {
    seed,
    towns: region.layout.towns.length,
    homes: homes.length,
    holds: stampsHeld(homes),
    river: toRiverOrLake(region.land, capital.x, capital.y, RIVER_MOST),
    sea: toSea(region.land, capital.x, capital.y),
    wayMedian: Math.round(median(ways)),
    wayLongest: Math.round(Math.max(0, ...ways)),
  };
}

/** A heading for each stamp's column: `hold 48x36`. */
const STAMP_HEADS = STAMPS.map(([rw, rh]) => `hold ${rw}x${rh}`);

/** The columns of `facts.txt`. */
const FACTS_HEADS = [
  "seed",
  "towns",
  "capital homes",
  ...STAMP_HEADS,
  "to river or lake",
  "to sea",
  "gate way median",
  "gate way longest",
];

/** A seed's facts as its line's cells. */
const cellsOf = (f: Facts): string[] =>
  [f.seed, f.towns, f.homes, ...f.holds, f.river ?? `over ${RIVER_MOST}`, f.sea, f.wayMedian, f.wayLongest].map(String);

/** The columns of `towns-<seed>.txt`. */
const TOWN_HEADS = ["town", "kind", "x", "y", "homes", ...STAMP_HEADS];

/** One town of a seed as its line's cells: where it is, its home sites, and how many hold each stamp. */
function townCells(seed: number, town: number, folder: string): string[] {
  const { region, homes } = homesOf(seed, town, folder);
  const t = region.layout.towns[town];
  if (t === undefined) throw new Error(`Seed ${seed} has no town ${town}.`);
  return [town, t.kind, t.x, t.y, homes.length, ...stampsHeld(homes)].map(String);
}

/** Whether a child's answer is a line of `n` cells. */
const isCells = (x: unknown, n: number): x is string[] =>
  Array.isArray(x) && x.length === n && x.every((cell) => typeof cell === "string");

/** Lines: the headings, then a line of cells for each row, each column as wide as its heading or widest value. */
function table(heads: readonly string[], cells: readonly (readonly string[])[]): string {
  const widths = heads.map((name, k) => Math.max(name.length, ...cells.map((row) => row[k]?.length ?? 0)));
  const line = (row: readonly string[]): string => row.map((cell, k) => cell.padStart(widths[k] ?? 0)).join("  ");
  return [line(heads), ...cells.map(line)].join("\n") + "\n";
}

/** `1-16` and `3` as the seeds they name. */
const seedsOf = (said: readonly string[]): number[] =>
  said.flatMap((one) => {
    const [from = Number.NaN, to = from] = one.split("-").map(Number);
    if (!Number.isInteger(from) || !Number.isInteger(to)) throw new Error(`Not a seed: ${one}`);
    return Array.from({ length: to - from + 1 }, (_, k) => from + k);
  });

/**
 * Asks a child process of this tool for a line of cells for each of some jobs (`args` gives the
 * child's words for one), `atOnce` at a time; gives the lines in the order of the jobs, leaving out
 * any that failed, and says each as it ends.
 */
async function lines(
  jobs: readonly number[],
  args: (job: number) => string[],
  n: number,
  atOnce: number,
  name: (job: number) => string,
): Promise<string[][]> {
  const queue = [...jobs];
  const found = new Map<number, string[]>();
  const worker = async (): Promise<void> => {
    const job = queue.shift();
    if (job === undefined) return;
    const child = Bun.spawn([process.execPath, import.meta.path, ...args(job)], { stderr: "inherit" });
    const said: unknown = JSON.parse((await new Response(child.stdout).text()) || "null");
    if ((await child.exited) === 0 && isCells(said, n)) found.set(job, said);
    console.log(`${name(job)}: ${found.has(job) ? "surveyed" : "failed"}`);
    await worker();
  };
  await Promise.all(Array.from({ length: Math.min(atOnce, jobs.length) }, worker));
  return jobs.flatMap((job) => {
    const cells = found.get(job);
    return cells === undefined ? [] : [cells];
  });
}

/** Surveys the seeds, a process to each, `atOnce` at a time, and writes their facts in the order of the seeds. */
async function surveyAll(seeds: readonly number[], folder: string, atOnce: number): Promise<boolean> {
  mkdirSync(folder, { recursive: true });
  const began = performance.now();
  const all = await lines(
    seeds,
    (seed) => ["one", String(seed), folder],
    FACTS_HEADS.length,
    atOnce,
    (seed) => `seed ${seed}`,
  );
  writeFileSync(join(folder, "facts.txt"), table(FACTS_HEADS, all));
  console.log(
    `${all.length} of ${seeds.length} seeds surveyed in ${((performance.now() - began) / 1000).toFixed(0)} s into ${folder}`,
  );
  return all.length === seeds.length;
}

/** Surveys every town of a seed, its base first, then a process to each town, and writes a line for each town. */
async function surveyTowns(seed: number, folder: string, atOnce: number): Promise<boolean> {
  mkdirSync(folder, { recursive: true });
  const began = performance.now();
  const towns = keptRegion(STARTER, seed, keepingIn(folder), false).layout.towns.map((town) => town.id);
  const all = await lines(
    towns,
    (town) => ["town", String(seed), String(town), folder],
    TOWN_HEADS.length,
    atOnce,
    (town) => `seed ${seed}, town ${town}`,
  );
  writeFileSync(join(folder, `towns-${seed}.txt`), table(TOWN_HEADS, all));
  console.log(
    `${all.length} of ${towns.length} towns of seed ${seed} surveyed in ${((performance.now() - began) / 1000).toFixed(0)} s into ${folder}`,
  );
  return all.length === towns.length;
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2),
    options: { into: { type: "string" }, "at-once": { type: "string" }, towns: { type: "string" } },
    allowPositionals: true,
  });
  const [verb, ...rest] = positionals;
  if (verb === "one") console.log(JSON.stringify(cellsOf(survey(Number(rest[0]), rest[1] ?? "."))));
  else if (verb === "town") console.log(JSON.stringify(townCells(Number(rest[0]), Number(rest[1]), rest[2] ?? ".")));
  else {
    if (values.into === undefined)
      throw new Error("Say where the survey goes: --into <folder>, outside the repository.");
    const atOnce = Number(values["at-once"] ?? Math.max(2, Math.min(8, availableParallelism())));
    const towns = values.towns === undefined ? null : Number(values.towns);
    if (towns !== null && !Number.isInteger(towns)) throw new Error(`Not a seed: ${values.towns}`);
    const ok =
      towns === null
        ? await surveyAll(seedsOf(positionals), values.into, atOnce)
        : await surveyTowns(towns, values.into, atOnce);
    process.exit(ok ? 0 : 1);
  }
}
