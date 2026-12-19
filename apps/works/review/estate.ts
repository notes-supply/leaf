/** A large, playable plant made entirely from test stock. Keep the centre
 * free for the walk from the depot to the gate and the working bench. */
import * as F from "@sequoia-leaf/factory";
import { gearName } from "@sequoia-leaf/factory/field.ts";
import { supplied } from "@sequoia-leaf/factory/test/goals.ts";
import { crate, fill, put } from "@sequoia-leaf/factory/test/launch.ts";
import { must } from "@sequoia-leaf/factory/test/yards.ts";
import type { World } from "@sequoia-leaf/world";

import { placeHome, stage } from "./stage.ts";

type Part = readonly [number, number, 0 | 1 | 2 | 3];

/** Turn the delivery line around both ends of a bank, carrying a mix of its goods. */
function circuit(y: F.Yard, x: number, z: number, w: number, h: number, stock: readonly F.Item[]) {
  const edge: Part[] = [];
  for (let i = 0; i < w - 1; i++) edge.push([x + i, z, 0]);
  for (let i = 0; i < h - 1; i++) edge.push([x + w - 1, z + i, 1]);
  for (let i = w - 1; i > 0; i--) edge.push([x + i, z + h - 1, 2]);
  for (let i = h - 1; i > 0; i--) edge.push([x, z + i, 3]);
  if (edge.some(([a, b]) => y.kind[F.at(y, a, b)] !== F.NONE || F.refusal(y, F.BELT, a, b, Infinity) !== null))
    return false;
  const grade = 1 + ((x + 3 * z) % 3);
  for (const [j, [a, b, d]] of edge.entries()) {
    if (!F.build(y, F.BELT, a, b, d, Infinity, { grade }).ok) throw Error("The stock line broke");
    if ((j + z) % 3 === 1) continue;
    const i = F.at(y, a, b);
    y.item[i] = stock[(j + x) % stock.length] ?? F.NONE;
    y.prog[i] = Math.floor((((x + z) % 5) * F.ACROSS) / 5);
  }
  return true;
}

/** Occupied footprint, pieces and carriers are separately measured in the read-only yard comparison. */
export function estateSize(y: F.Yard) {
  let occupied = 0,
    pieces = 0,
    carriers = 0,
    moving = 0;
  for (const [i, k] of y.kind.entries()) {
    if (k === F.NONE) continue;
    occupied++;
    if (F.pieceOf(y, i) !== i) continue;
    pieces++;
    if (F.carries(k)) {
      carriers++;
      if (y.item[i] !== F.NONE) moving++;
    }
  }
  return { occupied, pieces, carriers, moving, bytes: Buffer.byteLength(F.encode(y)) };
}

export function estate(): F.Yard {
  const y = F.create({ tier: 8, seed: 3 });
  const [dx, dz] = y.land.depot;
  const mz = dz - 4;
  crate(y, [dx - 1, mz], 0, F.item("engine"), 2);
  crate(y, [dx + 1, mz], 2, F.item("lattice"), 1);
  crate(y, [dx, mz - 1], 1, F.item("sleeper"), 2);
  put(y, "workshop", [dx, mz], 1);
  put(y, "belt", [dx, mz + 1], 1);
  put(y, "belt", [dx, mz + 2], 1);
  y.plots = y.land.plots.map((p) => p.plot);
  // This line supplies depot research. The other two crates feed one
  // order only, through normal intake, after the player selects the drawing.
  crate(y, [dx + 4, dz], 2, F.item("shell"), y.open.crate);
  put(y, "belt", [dx + 3, dz], 2);
  put(y, "belt", [dx + 2, dz], 2);
  crate(y, [dx - 5, dz], 0, F.item("shell"), 2);
  crate(y, [dx - 4, dz - 1], 1, F.item("ingot"), 2);
  put(y, "bench", [dx - 4, dz], 0);
  put(y, "belt", [dx - 3, dz], 0);
  put(y, "belt", [dx - 2, dz], 0);

  const stock = (
    [
      ["ingot", "gear", "tool"],
      ["plank", "brick", "frame"],
      ["coil", "glass", "wire"],
      ["cell", "fuel", "engine"],
      ["bulb", "lattice", "sleeper"],
    ] as const
  ).map((row) => row.map((n) => F.item(n)));
  const banks = (["workshop", "mill", "study", "crate"] as const).map((n) => F.kind(n));
  const free = (x: number, z: number) => Math.abs(x - dx) > 10 || Math.abs(z - dz) > 8;
  const { w, h } = y.land;
  const keep = (slot: number) => {
    const why = F.saveYard(y, slot);
    if (why !== null) throw Error(why);
  };
  for (let z = 1; z + 4 < h; z += 5)
    for (let x = 1; x + 7 < w; x += 8) {
      if (x === 1 && z === 81) keep(0);
      if (x === 1 && z === 96) keep(1);
      if (!free(x + 3, z + 2)) continue;
      const supplies = stock[(Math.floor(x / 8) + Math.floor(z / 10)) % stock.length] ?? [];
      if (!circuit(y, x, z, 8, 5, supplies)) {
        circuit(y, x, z, 4, 5, supplies);
        circuit(y, x + 4, z, 4, 5, supplies);
      }
      for (const a of [x + 2, x + 5]) {
        if (
          (x + z + a) % 4 === 0 &&
          F.refusal(y, F.CRATE, a + 1, z + 2, Infinity) === null &&
          F.build(y, F.kind("powerhouse"), a - 1, z + 2, 0, Infinity).ok
        ) {
          crate(y, [a + 1, z + 2], 2, F.item("spirit"), 512);
        } else F.build(y, F.kind("assembler"), a, z + 2, 0, Infinity);
      }
    }
  keep(2);
  for (let z = 1; z < h - 1; z += 2)
    for (let x = 1; x < w - 1; x += 2) {
      if (free(x, z)) circuit(y, x, z, 2, 2, stock[(x + z) % stock.length] ?? []);
    }
  keep(3);
  for (let z = 1; z < h - 1; z++)
    for (let x = 1; x < w - 1; x++) {
      if (x === 1 && z === Math.floor(h * 0.6)) keep(4);
      if (!free(x, z) || x % 8 === 0 || z % 5 === 0 || y.kind[F.at(y, x, z)] !== F.NONE) continue;
      const kind = (x + z) % 6 === 1 ? F.kind("pylon") : banks[(x * 17 + z * 13) % 4];
      if (kind !== undefined) F.build(y, kind, x, z, 0, Infinity);
    }
  let needed = F.GOALS[F.goal(gearName("buggy"))]?.want[F.item("star")] ?? 0;
  for (let i = 0; needed > 0 && i < y.kind.length; i++) {
    if (y.kind[i] !== F.STUDY || !F.litAt(y, i)) continue;
    must(y, { do: "studyGoods", x: i % w, y: Math.floor(i / w), on: true });
    const n = Math.min(needed, F.studyHolds(1));
    fill(y, i, F.item("star"), n);
    needed -= n;
  }
  if (needed) throw Error("No space to shelve the last " + needed + " Star folios");
  keep(5);
  const size = estateSize(y);
  if (size.occupied < 9802 || size.pieces < 7198 || size.carriers < 5133 || size.bytes < 313198)
    throw Error("Below the large-yard sample " + JSON.stringify(size));
  return y;
}

export async function stageEstate(base: string, world: World, buggy = false) {
  const yard = estate();
  if (buggy) supplied(yard, "buggy");
  console.log("Home", estateSize(yard));
  await stage(base, "works", [{ text: F.encode(yard) }]);
  const home = await placeHome(base, world, yard);
  await stage(base, "town", [{ coins: 5_000_000 }]);
  const buys = world.sites
    .filter((s) => s.kind === "outpost")
    .slice(0, 4)
    .map((s, held) => ({ outpost: s.id, price: F.outpostPrice(held) }));
  const last = await stage(base, "world", buys);
  if (!last || typeof last !== "object" || !("is" in last) || last.is !== "done")
    throw Error("Missing outposts " + JSON.stringify(last));
  console.log("Home site", home.id, "and four outposts");
}
