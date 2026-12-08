/**
 * Coal, tier 9's deposit (the letter `k` in six plots of the fourth ring,
 * `packages/factory/src/content/plots.ts`), as the page draws and prints it now that tier 9 has given
 * coal its thing: on each of the six plots, the floor and what is drawn over it change only on and
 * round the coal, which is drawn in its own dark colours; the map shows coal on its tiles, apart from
 * tar, stone and ore; and each plot's card says the coal it holds, and nothing else it says changes.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { create, item, LAND, type Land, landFrom, NONE, PLOTS, type Plotted } from "@sequoia-leaf/factory";
import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";
import type { Ctx } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "./art/belts.ts";
import { floorOf } from "./art/ground.ts";
import { lie, rawAt } from "./art/lying.ts";
import { COAL as COAL_RAMP } from "./art/pal.ts";
import type { Box } from "./ground-source.ts";
import { liesOf } from "./plan.ts";
import { S } from "./state.ts";
import { printOf } from "./ui/prints.ts";
import { plotRef } from "./ui/refs.ts";

const away = { take: (): void => undefined };
beforeAll(() => {
  away.take = standInCanvases(new FakeCard());
});
afterAll(() => away.take());

/** The guild land as it was before tier 9: every `k` read as clear ground. */
const WAS: Land = landFrom(PLOTS.map((p) => ({ ...p, rows: p.rows.map((r) => r.replaceAll("k", ".")) })));
/** The plots coal lies on, as the land has them, and the tiles of it. */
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

const COAL_ITEM = item("coal");
/** What a plot's card says lies in it, by thing and tiles. */
const groundOf = (c: unknown): [number, number][] =>
  c !== null && typeof c === "object" && "ground" in c && Array.isArray(c.ground) ? c.ground : [];
/** A plot's card as text, with the coal it holds left out of what lies in it. */
const withoutCoal = (c: unknown): string =>
  c !== null && typeof c === "object"
    ? JSON.stringify({ ...c, ground: groundOf(c).filter(([n]) => n !== COAL_ITEM) })
    : JSON.stringify(c);
/** Whether a pixel of the page is within `tiles` tiles of a tile of coal. */
const nearCoal = (x: number, y: number, tiles: number): boolean =>
  COAL.flatMap(coalTiles).some((i) => {
    const [tx, ty] = [i % LAND.w, Math.floor(i / LAND.w)];
    return Math.abs(Math.floor(x / TILE) - tx) <= tiles && Math.abs(Math.floor(y / TILE) - ty) <= tiles;
  });

describe("coal on the page", () => {
  test("lies on six plots, 120 tiles, each of which the page's land has as coal", () => {
    expect(COAL.map((p) => [p.id, coalTiles(p).length])).toEqual([
      ["downs", 24],
      ["shingle", 12],
      ["barrows", 24],
      ["moor", 24],
      ["shards", 12],
      ["levels", 24],
    ]);
    const tiles = COAL.flatMap(coalTiles);
    expect(tiles.filter((i) => LAND.deposit[i] !== COAL_ITEM || LAND.water[i] !== 0 || LAND.tree[i] !== -1)).toEqual(
      [],
    );
    expect(tiles.filter((i) => WAS.deposit[i] !== NONE)).toEqual([]);
  });

  test("the floor changes on and round the coal, within a tile of it, and nowhere else on the six plots", () => {
    const [now, was] = [floorOf(LAND), floorOf(WAS)];
    const apart: string[] = [];
    let changed = 0;
    for (const p of COAL) {
      const b = boxOf(p);
      for (let y = b.y; y < b.y + b.h; y++)
        for (let x = b.x; x < b.x + b.w; x++)
          for (const owned of [false, true]) {
            if (now(x, y, owned) === was(x, y, owned)) continue;
            changed++;
            if (!nearCoal(x, y, 1)) apart.push(`${p.id} ${x},${y}`);
          }
    }
    expect(apart).toEqual([]);
    expect(changed).toBeGreaterThan(120 * TILE);
  });

  test("what lies on each plot (the pictures drawn over the floor, `drawThings`) draws coal's lumps in its own dark colours", () => {
    const [now, was] = [recorder(), recorder()];
    for (const p of COAL)
      for (let ty = p.y; ty < p.y + p.h; ty++)
        for (let tx = p.x; tx < p.x + p.w; tx++)
          for (const [land, rec] of [
            [LAND, now],
            [WAS, was],
          ] as const) {
            const d = rawAt(land, ty * land.w + tx);
            if (d) lie(rec.g, d, tx, ty);
          }
    expect(now.calls).not.toEqual(was.calls);
    for (const c of COAL_RAMP) expect([c, now.calls.includes(`fillStyle = "${c}"`)]).toEqual([c, true]);
    expect(was.calls.some((call) => COAL_RAMP.some((c) => call === `fillStyle = "${c}"`))).toBe(false);
  });

  test("on the map, coal lies on each tile of it, apart from tar, stone and ore", () => {
    const coal = liesOf(COAL_ITEM);
    expect(coal).toBeGreaterThan(0);
    expect(COAL.flatMap(coalTiles).filter((i) => liesOf(LAND.deposit[i] ?? NONE) !== coal)).toEqual([]);
    expect((["tar", "stone", "ore"] as const).map((n) => liesOf(item(n)) === coal)).toEqual([false, false, false]);
  });

  test("each plot's card says the coal it holds, and the rest of what it said: its price, its clearing and its smog", () => {
    const [now, was] = [cards(LAND), cards(WAS)];
    expect(now.every((c) => c !== null && typeof c === "object" && "card" in c && c.card === "plot")).toBe(true);
    for (const [k, p] of COAL.entries()) {
      expect([p.id, groundOf(now[k]).find(([n]) => n === COAL_ITEM)?.[1]]).toEqual([p.id, coalTiles(p).length]);
      expect(withoutCoal(now[k])).toBe(withoutCoal(was[k]));
    }
  });
});
