/**
 * The ground kept for tier 9's coal (the letter `k` in six plots of the fourth ring,
 * `packages/factory/src/content/plots.ts`) is drawn and printed as clear ground until tier 9 gives
 * coal its thing: on each of the six plots, the floor, everything painted over it, the map's tiles
 * and the plot's card are those of the land with every `k` read as clear ground.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { create, LAND, type Land, landFrom, NONE, PLOTS, type Plotted } from "@sequoia-leaf/factory";
import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";
import type { Ctx } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "./art/belts.ts";
import { floorOf, makeGround } from "./art/ground.ts";
import { type Box, paint } from "./ground-source.ts";
import { liesOf } from "./plan.ts";
import { S } from "./state.ts";
import { printOf } from "./ui/prints.ts";
import { plotRef } from "./ui/refs.ts";

const away = { take: (): void => undefined };
beforeAll(() => {
  away.take = standInCanvases(new FakeCard());
});
afterAll(() => away.take());

/** The guild land as it was before coal was kept: every `k` read as clear ground. */
const WAS: Land = landFrom(PLOTS.map((p) => ({ ...p, rows: p.rows.map((r) => r.replaceAll("k", ".")) })));
/** The plots coal is kept on, as the land has them, and the tiles of it. */
const COAL: readonly Plotted[] = LAND.plots.filter((p) =>
  PLOTS.find((q) => q.id === p.id)
    ?.rows.join("")
    .includes("k"),
);
const coalTiles = (p: Plotted): number[] => {
  const rows = PLOTS.find((q) => q.id === p.id)?.rows ?? [];
  const out: number[] = [];
  rows.forEach((r, z) => r.split("").forEach((c, x) => c === "k" && out.push((p.y + z) * LAND.w + p.x + x)));
  return out;
};
/** A plot's box in the page's pixels. */
const boxOf = (p: Plotted): Box => ({ x: p.x * TILE, y: p.y * TILE, w: p.w * TILE, h: p.h * TILE });

/** Whether a stand-in is a 2D context, as far as painting the ground asks of one. */
const isCtx = (v: unknown): v is Ctx => typeof v === "object" && v !== null && "createImageData" in v;

/** A 2D context that writes down every call and setting: a picture by its size and the order it was first used in, pixels by a hash. */
function recorder(): { g: Ctx; calls: string[] } {
  const calls: string[] = [];
  const seen = new Map<object, number>();
  const named = (v: unknown): string => {
    if (v instanceof Uint8ClampedArray) return `pixels ${Bun.hash(v).toString(36)}`;
    if (typeof v !== "object" || v === null) return JSON.stringify(v) ?? String(v);
    if ("data" in v && v.data instanceof Uint8ClampedArray) return named(v.data);
    if (!seen.has(v)) seen.set(v, seen.size);
    const size = "width" in v && "height" in v ? ` ${String(v.width)}x${String(v.height)}` : "";
    return `#${seen.get(v)}${size}`;
  };
  const answers: Record<string, unknown> = {
    createImageData: (width: number, height: number) => ({
      width,
      height,
      data: new Uint8ClampedArray(width * height * 4),
    }),
  };
  const g = new Proxy(answers, {
    get: (known, key) =>
      typeof key === "string" && key in known
        ? known[key]
        : (...args: unknown[]) => void calls.push(`${String(key)}(${args.map(named).join(", ")})`),
    set: (_, key, v) => {
      calls.push(`${String(key)} = ${named(v)}`);
      return true;
    },
  });
  if (!isCtx(g)) throw new Error("not a context");
  return { g, calls };
}

/** Each of the six plots' cards, as the page prints it for a yard at tier 9 on a land. */
function cards(land: Land): unknown[] {
  S.world = create({ seed: 1, tier: 9, land });
  return COAL.map((p) => printOf(plotRef(p.plot)));
}

describe("the ground kept for tier 9's coal, on the page", () => {
  test("lies on six plots, 120 tiles, each of which the page's land has as clear ground", () => {
    expect(COAL.map((p) => [p.id, coalTiles(p).length])).toEqual([
      ["downs", 24],
      ["shingle", 12],
      ["barrows", 24],
      ["moor", 24],
      ["shards", 12],
      ["levels", 24],
    ]);
    const tiles = COAL.flatMap(coalTiles);
    expect(tiles.filter((i) => LAND.deposit[i] !== NONE || LAND.water[i] !== 0 || LAND.tree[i] !== -1)).toEqual([]);
  });

  test("the floor is the same colour at every pixel of the six plots, on the yard's land and beyond it", () => {
    const [now, was] = [floorOf(LAND), floorOf(WAS)];
    const apart: string[] = [];
    for (const p of COAL) {
      const b = boxOf(p);
      for (let y = b.y; y < b.y + b.h; y++)
        for (let x = b.x; x < b.x + b.w; x++)
          for (const owned of [false, true]) if (now(x, y, owned) !== was(x, y, owned)) apart.push(`${p.id} ${x},${y}`);
    }
    expect(apart).toEqual([]);
  });

  test("painting each plot does the same, call for call and pixel for pixel: flowers, what lies in the ground, the forest", () => {
    for (const owned of [(): boolean => true, (): boolean => false]) {
      const [now, was] = [recorder(), recorder()];
      for (const p of COAL) {
        paint(makeGround(LAND), now.g, boxOf(p), owned);
        paint(makeGround(WAS), was.g, boxOf(p), owned);
      }
      expect(now.calls.length).toBeGreaterThan(COAL.length * 10);
      expect(now.calls).toEqual(was.calls);
    }
  });

  test("on the map, nothing lies on a tile of it, as on any clear tile", () => {
    expect(COAL.flatMap(coalTiles).filter((i) => liesOf(LAND.deposit[i] ?? NONE) !== 0)).toEqual([]);
  });

  test("each plot's card says what it said: what lies in it, its price, its clearing and its smog", () => {
    const [now, was] = [cards(LAND), cards(WAS)];
    expect(now.every((c) => c !== null && typeof c === "object" && "card" in c && c.card === "plot")).toBe(true);
    expect(JSON.stringify(now)).toBe(JSON.stringify(was));
  });
});
