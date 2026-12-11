import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

import { endOf, firstRegion, type RegionFile } from "@sequoia-leaf/world/regions";

import { type Ask, Country, type Pictures } from "./regions.ts";

const FIRST = firstRegion(
  readFileSync(new URL("../../../../packages/world/data/world.json", import.meta.url), "utf8"),
);
/** A grown region north of the first, with nothing on it: what a read of its pictures is about here. */
const NORTH: RegionFile = {
  region: 1,
  cell: [0, -1],
  at: [0, -2048],
  size: 2048,
  from: endOf(FIRST),
  nodes: [],
  edges: [],
  towns: [],
  sites: [],
  features: [],
  stands: [],
  outflows: [],
  ports: [],
};
const URLS = ["north/ground.png", "north/height.png", "north/sites.png"] as const;
const bytes = (n: number): Uint8Array => new Uint8Array(n);
const PICTURES: Pictures = {
  ground: bytes(16),
  height: bytes(4),
  sites: bytes(16),
  far: bytes(16),
  wide: bytes(16),
  blocks: bytes(4),
};

test("a grown region whose read was dropped is asked for again, far out and close in, till it comes", async () => {
  // The region's every read dropped at first, as a phone on a poor line drops them; then they come.
  const asked: string[] = [];
  const drops = { on: true };
  const files: Ask = async (said) => {
    const [kind, id, ...rest] = said(7);
    const north = rest.includes(URLS[0]) || rest.includes(URLS[1]);
    if (north) asked.push(String(kind));
    if (north && drops.on) return null;
    const { ground, height, sites, far, wide, blocks } = PICTURES;
    if (kind === "files") return ["files", id, ground, height, sites, far, wide, blocks];
    if (kind === "far") return ["far", id, height, wide, blocks];
    return ["heights", id, height];
  };
  const wilds: Ask = async () => null;
  const country = await Country.open(
    { file: FIRST, urls: ["first/ground.png", "first/height.png", "first/sites.png"] },
    Promise.resolve({ files: [NORTH], urls: [[...URLS]] }),
    bytes(1024),
    async () => PICTURES,
    { files, wilds },
  );
  const north = { x: 900, y: -1500, w: 200, h: 200 };
  const settle = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

  // Close in its whole pictures are asked for, and dropped.
  country.want(north, () => true);
  await settle();
  expect(asked).toEqual(["files"]);
  expect(country.farOn([0, -1])).toBeNull();
  // Far out, its colours are asked for again, though the whole read asked for them too; dropped again.
  country.want(north, () => false);
  await settle();
  expect(asked).toEqual(["files", "far"]);
  // The line is back: far out they come, and close in its whole pictures.
  drops.on = false;
  country.want(north, () => false);
  await settle();
  expect(country.farOn([0, -1])?.far.wide).toEqual(PICTURES.wide);
  country.want(north, () => true);
  await settle();
  expect(asked).toEqual(["files", "far", "far", "files"]);
  expect(country.picturesOn([0, -1])?.pictures).toEqual(PICTURES);
});
