/**
 * What the yard's picture asks of whatever draws it, where the asking has rules of its own: the
 * dashes round an area marked, the lines between pylons, and when a plan's picture has been painted
 * again. A pen here only writes down the boxes it is asked for; canvases are the kit's stand-ins.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";

import { create, step } from "@sequoia-leaf/factory";
import { bareLand } from "@sequoia-leaf/factory/test/land.ts";
import { lay, must } from "@sequoia-leaf/factory/test/yards.ts";
import { outside } from "@sequoia-leaf/kit/net.ts";
import { Painter } from "@sequoia-leaf/kit/painter.ts";
import { GOLD } from "@sequoia-leaf/kit/palette.ts";
import type { Pen } from "@sequoia-leaf/kit/pix.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";
import { MemoryStore } from "@sequoia-leaf/kit/standin.ts";
import { canvases, must as sure } from "@sequoia-leaf/kit/util.ts";
import { SIZE } from "@sequoia-leaf/world";
import { firstRegion, joinCountry, REGION } from "@sequoia-leaf/world/regions";

import { gateSign, signBounds } from "./art/gate-sign.ts";
import { makeGround } from "./art/ground.ts";
import { labelIndex } from "./country-behind.ts";
import { keptList, type Label, type LabelSize } from "./country/card.ts";
import { Country } from "./country/regions.ts";
import { drawPlan, planBytes, preparePlan } from "./far.ts";
import { groundCache } from "./ground-cache.ts";
import { layout } from "./layout.ts";
import { floorOn, handsOf, letFloorGo, madeFor, MadeGround } from "./made-ground.ts";
import { FarYards } from "./map/yards.ts";
import { dashes } from "./marks.ts";
import { watchPicture } from "./picture-watch.ts";
import { makePlan, paintPlan, planShown } from "./plan.ts";
import { eyeX, eyeY, S } from "./state.ts";
import { CountryView, linkTerrain, makeLooks, MAP_SHADERS, warmTerrain } from "./view/country.ts";
import { MapLinks, shaderKey } from "./view/map-links.ts";
import { painterBytes } from "./view/memory.ts";
import { Wires } from "./wires.ts";

const card = new FakeCard();
const away = { take: (): void => undefined };
beforeAll(() => {
  away.take = standInCanvases(card);
});
afterAll(() => away.take());

test("the painter reads its test pixel once the card has caught up, including after a restore", () => {
  const sc = scope();
  const p = sure(Painter.open(document.createElement("canvas"), sc), "painter");
  const child = sc.child.bind(sc);
  sc.child = () => {
    const read = child();
    read.frame = () => () => {};
    return read;
  };
  const rows: number[] = [];
  p.custom((gl) => {
    gl.readPixels = (_x, y) => void rows.push(y);
  });
  const check = watchPicture(p, sc);
  const draw = () => {
    p.begin(null);
    check(null);
    p.end();
  };
  function opening() {
    const before = rows.length;
    for (let i = 0; i < 10; i++) draw();
    expect(p.behind).toBe(true);
    expect(rows).toHaveLength(before);
    card.catchUp();
    draw();
    expect(p.behind).toBe(false);
    expect(rows).toHaveLength(before + 1);
    card.catchUp();
    draw();
    expect(rows).toHaveLength(before + 1);
    expect(rows[before]).toBe(p.canvas.height - 1);
  }
  opening();
  card.lose();
  card.restore();
  opening();
  sc.close();
});

test.each(["fenced link", "parallel link", "warm-up draw"])(
  "the map waits for the %s and tile storage before checking both framebuffers",
  async (work) => {
    const world = joinCountry([
      firstRegion(await Bun.file(new URL("../../../packages/world/data/world.json", import.meta.url)).text()),
    ]);
    const sc = scope();
    const canvas = document.createElement("canvas");
    canvas.width = 2560;
    canvas.height = 1440;
    const p = sure(Painter.open(canvas, sc), "painter");
    let frame = 0;
    let layers = -1;
    let atlas = -1;
    const checks: number[] = [];
    const fences = card.fences.size;
    sc.frame = (draw) => {
      queueMicrotask(() => {
        frame++;
        draw(performance.now());
      });
      return () => {};
    };
    p.custom((gl) => {
      if (work !== "fenced link") {
        const completion = 0x91b1;
        Object.assign(gl, { getExtension: () => ({ COMPLETION_STATUS_KHR: completion }) });
        gl.getProgramParameter = (_, key) => key !== completion || work === "warm-up draw" || frame >= 3;
      }
      gl.clientWaitSync = () => (frame < (layers < 0 ? 3 : layers + 3) ? gl.TIMEOUT_EXPIRED : gl.ALREADY_SIGNALED);
      gl.texStorage3D = () => {
        layers = frame;
      };
      gl.checkFramebufferStatus = () => {
        checks.push(frame);
        return gl.FRAMEBUFFER_COMPLETE;
      };
      gl.texImage2D = () => {
        if (atlas < 0) atlas = frame;
      };
    });
    linkTerrain(p);
    warmTerrain(p);
    const looks = await makeLooks(p, world, sc);
    expect(layers).toBeGreaterThanOrEqual(3);
    expect(checks).toHaveLength(2);
    expect(Math.min(...checks)).toBeGreaterThanOrEqual(layers + 3);
    expect(atlas).toBeGreaterThan(Math.max(...checks));
    expect(looks.store?.tiles?.layers).toBe(256);
    expect(card.fences.size).toBe(fences);
    sc.close();
  },
);

describe("opening the Works while the map links", () => {
  const store = outside.store.bind(outside);
  const memory = new MemoryStore();
  beforeEach(() => {
    memory.map.clear();
    outside.store = () => memory;
  });
  afterEach(() => {
    outside.store = store;
  });

  const shaders = shaderKey(MAP_SHADERS);
  const old = shaderKey({ ...MAP_SHADERS, roads: ["old", MAP_SHADERS.roads[1]] });
  test.each([
    { name: "no record", last: null, wait: true },
    { name: "a quick link of these shaders", last: { shaders, ms: 20 }, wait: false },
    { name: "a quick link before the roads changed", last: { shaders: old, ms: 20 }, wait: true },
    { name: "a slow link of these shaders", last: { shaders, ms: 730 }, wait: true },
  ])("with $name the door waits at most 500 ms for links", async ({ last, wait }) => {
    const sc = scope();
    try {
      if (last) memory.setItem("works.map-link.v1", JSON.stringify(last));
      const p = sure(Painter.open(document.createElement("canvas"), sc), "painter");
      sc.frame = (draw) => {
        queueMicrotask(() => draw(performance.now()));
        return () => {};
      };
      let timeout: (() => void) | undefined;
      const after = sc.after.bind(sc);
      sc.after = (ms, run) => {
        if (ms !== 500) return after(ms, run);
        timeout = run;
        return () => {};
      };
      const links = new MapLinks(sc, MAP_SHADERS, p);
      let opened = 0;
      links.openDoor(() => opened++);
      expect(opened).toBe(wait ? 0 : 1);
      expect(links.waiting).toBe(wait);
      if (wait) sure(timeout, "door deadline")();
      expect(opened).toBe(1);
      expect(links.waiting).toBe(false);
      await links.ready;
      expect(opened).toBe(1);
    } finally {
      sc.close();
    }
  });

  test("the last link opens a waiting door before its deadline", async () => {
    const sc = scope();
    const p = sure(Painter.open(document.createElement("canvas"), sc), "painter");
    const links = new MapLinks(sc, { hedges: ["", ""] }, p);
    let opened = false;
    links.openDoor(() => (opened = true));
    expect(opened).toBe(false);
    await links.ready;
    expect(opened).toBe(true);
    expect(links.report).toMatch(/hedges \d+ ms/);
    sc.close();
  });

  test("a slow download does not hold a linked yard or send its programs again", async () => {
    const sc = scope();
    try {
      const floor = JSON.stringify({ ms: 12, at: Date.now() });
      memory.setItem("works.floor-link.v1", floor);
      const world = joinCountry([
        firstRegion(await Bun.file(new URL("../../../packages/world/data/world.json", import.meta.url)).text()),
      ]);
      const p = sure(Painter.open(document.createElement("canvas"), sc), "painter");
      sc.frame = (draw) => {
        queueMicrotask(() => draw(performance.now()));
        return () => {};
      };
      let sent = 0;
      p.custom((gl) => {
        gl.checkFramebufferStatus = () => gl.FRAMEBUFFER_COMPLETE;
        gl.linkProgram = () => void sent++;
      });
      const links = new MapLinks(sc, MAP_SHADERS, p);
      expect(sent).toBe(1);
      await links.ready;
      let opened = false;
      links.openDoor(() => (opened = true));
      expect(opened).toBe(true);
      const prepared = sent;
      expect(prepared).toBeGreaterThan(1);
      linkTerrain(p, links.link);
      const looks = await makeLooks(p, world, sc, undefined, links);
      expect(looks.terrain).toBeDefined();
      expect(sent).toBe(prepared);
      links.finish();
      expect(new MapLinks(sc, MAP_SHADERS, p).waiting).toBe(false);
      expect(memory.getItem("works.floor-link.v1")).toBe(floor);
    } finally {
      sc.close();
    }
  });

  test.each(["failed download", "hidden tab", "lost context"])(
    "%s releases the door without keeping a fast link",
    async (why) => {
      const sc = scope();
      const p = sure(Painter.open(document.createElement("canvas"), sc), "painter");
      sc.frame = (draw) => {
        queueMicrotask(() => draw(performance.now()));
        return () => {};
      };
      const links = new MapLinks(sc, MAP_SHADERS, p);
      let opened = false;
      links.openDoor(() => (opened = true));
      expect(opened).toBe(false);
      if (why === "failed download") links.failed();
      else if (why === "hidden tab") links.hidden();
      else {
        card.lose();
        card.restore();
      }
      expect(opened).toBe(true);
      await links.ready;
      links.finish();
      expect(links.report).toBe("");
      expect(memory.getItem("works.map-link.v1")).toBeNull();
      sc.close();
    },
  );

  test("even after the door opens, each program waits for the previous fence", async () => {
    const sc = scope();
    const p = sure(Painter.open(document.createElement("canvas"), sc), "painter");
    const timers: (() => void)[] = [];
    sc.after = (_, run) => {
      timers.push(run);
      return () => {};
    };
    sc.frame = (draw) => {
      queueMicrotask(() => draw(performance.now()));
      return () => {};
    };
    let busy = true;
    const before = card.fences.size;
    const sent = card.programs;
    p.custom((gl) => {
      gl.clientWaitSync = () => (busy ? gl.TIMEOUT_EXPIRED : gl.ALREADY_SIGNALED);
    });
    const links = new MapLinks(sc, { close: ["", ""], hedges: ["", ""] }, p);
    let opened = false;
    links.openDoor(() => (opened = true));
    sure(timers.shift(), "first look")();
    sure(timers.shift(), "door deadline")();
    await Bun.sleep(0);
    expect(opened).toBe(true);
    expect(card.programs - sent).toBe(1);
    busy = false;
    sure(timers.shift(), "next look")();
    await Bun.sleep(0);
    expect(card.programs - sent).toBe(2);
    expect(links.pending).toBe(true);
    sure(timers.shift(), "last fence")();
    await links.ready;
    expect(links.pending).toBe(false);
    expect(card.fences.size).toBe(before);
    sc.close();
  });
});

test.each(["ground", "layers"])("country links in turns and forgets %s on restore", async (last) => {
  const world = joinCountry([
    firstRegion(await Bun.file(new URL("../../../packages/world/data/world.json", import.meta.url)).text()),
  ]);
  const sc = scope();
  const p = sure(Painter.open(document.createElement("canvas"), sc), "painter");
  const frames: ((now: number) => void)[] = [];
  sc.frame = (draw) => {
    frames.push(draw);
    return () => {};
  };
  const frame = () => sure(frames.shift(), "another frame")(performance.now());
  let busy = true;
  p.custom((gl) => {
    gl.clientWaitSync = () => (busy ? gl.TIMEOUT_EXPIRED : gl.ALREADY_SIGNALED);
  });
  const before = card.programs;
  const opening = makeLooks(p, world, sc);
  frame();
  await Promise.resolve();
  expect(card.programs - before).toBe(1);
  if (last !== "ground") {
    busy = false;
    frame();
    await Promise.resolve();
    expect(card.programs - before).toBe(1);
  }
  card.lose();
  card.restore();
  frame();
  expect(await opening).toEqual({});
  sc.close();
});

test("the opening country sends the first region once, but only its overlapping squares in a shifted view", async () => {
  const file = firstRegion(await Bun.file(new URL("../../../packages/world/data/world.json", import.meta.url)).text());
  const ground = new Uint8Array(SIZE * SIZE);
  const sites = new Uint8Array(SIZE * SIZE);
  const bytes = new Uint8Array(1);
  const country = await Country.open(
    { file, urls: ["", "", ""] },
    Promise.resolve({ files: [], urls: [] }),
    bytes,
    async () => ({ ground, sites, height: bytes, far: bytes, wide: bytes, blocks: bytes }),
    { files: async () => null, wilds: async () => null },
  );
  const sc = scope();
  const p = sure(Painter.open(document.createElement("canvas"), sc), "painter");
  const open = (x: number) => {
    card.clear();
    p.custom((gl) => {
      const view = new CountryView(gl, country, { x, y: REGION });
      expect(view.sites?.regions).toEqual(x === REGION ? [0, 0, 0, 0] : [0, -1, 0, -1]);
    });
    return card.copied.filter((c) => c.pic === ground).map(({ x, y, w, h }) => [x, y, w, h]);
  };
  expect(open(REGION)).toEqual([[0, 0, SIZE, SIZE]]);
  expect(open(0)).toEqual([
    [0, 0, REGION, REGION],
    [0, REGION, REGION, REGION],
  ]);

  // Through the door the largest pictures arrive in turns. Every row goes once and to the right place.
  card.clear();
  sc.frame = (draw) => {
    queueMicrotask(() => draw(performance.now()));
    return () => {};
  };
  const looks = await makeLooks(p, country.world, sc, country.picturesOn([0, 0])?.pictures);
  p.custom((gl) => {
    // On a card without parallel compile, even asking whether a link succeeded can wait
    // on every command before it. The yard must keep drawing while the map is busy.
    let busy = true;
    let links = 0;
    gl.clientWaitSync = () => (busy ? gl.TIMEOUT_EXPIRED : gl.ALREADY_SIGNALED);
    gl.getProgramParameter = (_, key) => {
      if (key === gl.LINK_STATUS) links++;
      return true;
    };
    const fences = card.fences.size;
    const view = new CountryView(gl, country, { x: REGION, y: REGION }, looks);
    expect(view.sites?.regions).toEqual([0, 0, 0, 0]);
    const ready = view.ready();
    expect(links).toBe(0);
    expect(ready).toBe(false);
    busy = false;
    expect(view.ready()).toBe(true);
    expect(links).toBeGreaterThan(0);
    expect(card.fences.size).toBe(fences);
  });
  for (const source of [ground, sites]) {
    let next = 0;
    for (const { pic, x, y, w, h } of card.copied) {
      if (!(pic instanceof Uint8Array) || pic.buffer !== source.buffer) continue;
      expect([x, y, w, pic.byteOffset, pic.byteLength]).toEqual([0, next, SIZE, y * SIZE, h * SIZE]);
      expect(h).toBeLessThan(SIZE);
      next += h;
    }
    expect(next).toBe(SIZE);
  }
  sc.close();
  country.close();
});

test("nearby deposits share a picture, each cut clipped to the view even after a return", () => {
  const land = bareLand(
    32,
    32,
    [
      [4, 4, "coal"],
      [5, 4, "ore"],
    ],
    [24, 24],
  );
  const ground = makeGround(land, true);
  const seen: { c: HTMLCanvasElement; sx: number; sy: number; w: number; h: number; x: number; y: number }[] = [];
  const draw = (left: number, width: number) => {
    seen.length = 0;
    ground.drawThings(
      { part: (c, sx, sy, w, h, x, y) => void seen.push({ c, sx, sy, w, h, x, y }) },
      { x: left, y: 48, w: width, h: 48 },
      () => false,
    );
    return [...seen];
  };
  const full = draw(48, 64);
  expect(full).toHaveLength(2);
  const [a, b] = full;
  if (!a || !b) throw new Error("Missing deposit");
  expect(a.c).toBe(b.c);
  expect(a.sx !== b.sx || a.sy !== b.sy).toBe(true);
  expect(b.x - a.x).toBe(16);
  const cut = draw(64, 30);
  expect(cut).toHaveLength(2);
  for (const [i, p] of cut.entries()) {
    const whole = sure(full[i], "whole picture");
    expect(p.c).toBe(whole.c);
    expect(p.sx - p.x).toBe(whole.sx - whole.x + 16);
    expect(p.x + p.w).toBeLessThanOrEqual(30);
  }
  expect(draw(48, 64)).toEqual(full);
  const bytes = a.c.width * a.c.height * 4;
  expect(groundCache.bytes).toBe(bytes);
  groundCache.clear();
  expect(a.c.width).toBe(0);
  const returned = draw(48, 64);
  expect(returned).toHaveLength(2);
  expect(returned[0]?.c).not.toBe(a.c);
  expect(groundCache.bytes).toBe(bytes);
  groundCache.clear();
});

test("deposits paint over several turns, sharing only a complete picture across the two floors", () => {
  const land = bareLand(
    32,
    32,
    Array.from({ length: 64 }, (_, i) => [4 + (i % 8), 4 + Math.floor(i / 8), "coal"] as const),
    [24, 24],
  );
  const forest = makeGround(land);
  const sited = makeGround(land, true);
  const seen: HTMLCanvasElement[] = [];
  const draw = (ground: typeof forest, until?: number) =>
    ground.drawThings({ part: (c) => void seen.push(c) }, { x: 48, y: 48, w: 64, h: 48 }, () => false, until);

  expect(draw(forest, 0)).toBe(false);
  expect(groundCache.bytes).toBeGreaterThan(0);
  groundCache.clear();
  expect(draw(sited, 0)).toBe(false);
  expect(seen).toHaveLength(0);
  for (let i = 0; i < 100 && !draw(i % 2 ? forest : sited, 0); i++) expect(seen).toHaveLength(0);
  expect(seen.length).toBeGreaterThan(0);
  expect(draw(forest, 0)).toBe(true);
  expect(draw(sited, 0)).toBe(true);
  expect(new Set(seen).size).toBe(1);

  groundCache.clear();
  expect(draw(forest, 0)).toBe(false);
  expect(draw(sited)).toBe(true);
  expect(draw(forest, 0)).toBe(true);
  expect(new Set(seen).size).toBe(2);
  groundCache.clear();
});

for (const parallel of [false, true])
  test(`the first floor is checked before any links or paint with parallel compile ${parallel ? "on" : "off"}`, () => {
    const sc = scope();
    const p = sure(Painter.open(document.createElement("canvas"), sc), "painter");
    const land = bareLand(32, 32, [], [12, 18]);
    const forest = makeGround(land);
    const ground = parallel ? forest : makeGround(land, true);
    const checked: number[] = [];
    let clears = 0;
    const before = card.programs;
    p.custom((gl) => {
      gl.getSupportedExtensions = () => (parallel ? ["KHR_parallel_shader_compile"] : []);
      gl.checkFramebufferStatus = () => {
        checked.push(card.programs - before);
        return gl.FRAMEBUFFER_COMPLETE;
      };
      gl.clear = () => void clears++;
    });
    const shader = floorOn(p, land);
    expect(checked).toEqual([0]);
    expect(clears).toBe(0);
    if (!parallel) expect(card.programs).toBeGreaterThan(before);
    const kept = sure(
      [...card.textures.values()].find((t) => t.w === forest.bounds.w && t.h === forest.bounds.h),
      "opening layer",
    );
    shader.ready = () => true;
    shader.baked = () => {};
    shader.draw = () => true;
    const first = madeFor(ground, p);
    first.prepare?.(
      { x: 0, y: 0, w: 40, h: 40 },
      handsOf(1, () => true),
    );
    expect(checked).toEqual([0]);
    expect(clears).toBe(1);
    expect(card.textures.get(kept.id)).toBe(kept);
    first.drop();
    expect(card.textures.has(kept.id)).toBe(false);
    sc.close();
  });

test("losing the card before the first picture also loses the checked framebuffer", () => {
  const sc = scope();
  const p = sure(Painter.open(document.createElement("canvas"), sc), "painter");
  const land = bareLand(32, 32, [], [12, 18]);
  let checks = 0;
  p.custom((gl) => {
    gl.getSupportedExtensions = () => ["KHR_parallel_shader_compile"];
    gl.checkFramebufferStatus = () => {
      checks++;
      return gl.FRAMEBUFFER_COMPLETE;
    };
  });
  const shader = floorOn(p, land);
  expect(checks).toBe(1);
  card.lose();
  card.restore();
  shader.ready = () => true;
  shader.baked = () => {};
  shader.draw = () => true;
  const first = madeFor(makeGround(land), p);
  first.prepare?.(
    { x: 0, y: 0, w: 40, h: 40 },
    handsOf(1, () => true),
  );
  expect(checks).toBe(2);
  first.drop();
  sc.close();
});

test("a refused opening layer is released and the yard still has the CPU floor", () => {
  const sc = scope();
  const p = sure(Painter.open(document.createElement("canvas"), sc), "painter");
  const land = bareLand(32, 32, [], [12, 18]);
  const count = card.textures.size;
  p.custom((gl) => {
    gl.getSupportedExtensions = () => ["KHR_parallel_shader_compile"];
    gl.checkFramebufferStatus = () => gl.FRAMEBUFFER_UNSUPPORTED;
  });
  const shader = floorOn(p, land);
  expect(shader.onCpu).toContain("one texture");
  expect(card.textures.size).toBe(count);
  expect(madeFor(makeGround(land), p).memory.cpuFloor).toBe(1);
  sc.close();
});

test("the country, a different yard and a change of plots reuse the checked layer but none of its picture", () => {
  const sc = scope();
  const p = sure(Painter.open(document.createElement("canvas"), sc), "painter");
  const land = bareLand(32, 32, [], [12, 18]);
  const forest = makeGround(land);
  const site = makeGround(land, true);
  let checks = 0;
  let clears = 0;
  p.custom((gl) => {
    gl.getSupportedExtensions = () => ["KHR_parallel_shader_compile"];
    gl.checkFramebufferStatus = () => {
      checks++;
      return gl.FRAMEBUFFER_COMPLETE;
    };
    gl.clear = () => void clears++;
  });
  const shader = floorOn(p);
  const sites: boolean[] = [];
  shader.ready = () => true;
  shader.baked = () => {};
  shader.draw = (_gl, _frame, _land, from) => {
    if ("sited" in from) sites.push(from.sited);
    return true;
  };
  const hands = handsOf(1, () => true);
  const view = { x: 0, y: 0, w: 40, h: 40 };
  const first = madeFor(forest, p);
  const second = madeFor(site, p);
  first.prepare?.(view, hands);
  expect(sites).toContain(false);
  const kept = sure(
    [...card.textures.values()].find((t) => t.w === forest.bounds.w && t.h === forest.bounds.h),
    "forest layer",
  );
  letFloorGo(forest, second);
  second.prepare?.(view, hands);
  expect(sites).toContain(true);
  expect(checks).toBe(1);
  expect(clears).toBe(2);
  expect(card.textures.get(kept.id)).toBe(kept);
  const other = makeGround(bareLand(24, 24, [], [10, 11]), true);
  const third = madeFor(other, p);
  letFloorGo(site, third);
  third.prepare?.(
    view,
    handsOf(1, () => false),
  );
  third.prepare?.(view, hands);
  expect(clears).toBe(4);
  expect(checks).toBe(1);
  expect(card.textures.get(kept.id)).toBe(kept);
  // Two pictures are needed at once until a clearing finishes.
  third.prepare?.(
    view,
    handsOf(1, () => false, [0]),
  );
  expect(checks).toBe(2);
  third.prepare?.(view, hands);
  expect(checks).toBe(2);
  shader.makings++;
  third.prepare?.(view, hands);
  expect(checks).toBe(3);
  expect(card.textures.has(kept.id)).toBe(false);
  third.drop();
  sc.close();
});

test("a finished sheet keeps its art while the next deposit picture is still painting", () => {
  const land = bareLand(
    32,
    32,
    [
      [4, 4, "coal"],
      [20, 4, "clay"],
    ],
    [24, 24],
  );
  const sc = scope();
  const p = sure(Painter.open(document.createElement("canvas"), sc), "painter");
  const source = makeGround(land, true);
  const floor = new MadeGround(source, p);
  const hands = handsOf(1, () => true);
  const both = { x: 0, y: 0, w: 383, h: 127 };
  const draws: number[] = [];
  p.from = (_sheet, _sx, _sy, _w, _h, x) => void draws.push(x);
  p.begin(null);
  floor.layFloor({ ...both, x: 256, w: 127 }, hands, Infinity);
  expect(floor.memory.floorSheets).toBe(1);
  const bytes = groundCache.bytes;
  floor.layFloor(both, hands, 0);
  expect(groundCache.bytes).toBe(bytes);
  expect(draws).toEqual([0, 256]);
  floor.layFloor(both, hands, Infinity);
  expect(floor.memory.floorSheets).toBe(3);
  expect(draws.slice(2)).toEqual([0, 128, 256]);
  p.end();
  groundCache.clear();
  sc.close();
});

test("new ground uses the tiles' colours until a whole sheet is ready, including during a clearing", () => {
  // The six sheets here are inside the yard, clear of the forest's separate trunk pictures.
  const land = bareLand(48, 48, [], [20, 26]);
  const sc = scope();
  const p = sure(Painter.open(document.createElement("canvas"), sc), "painter");
  const floor = new MadeGround(makeGround(land, true), p);
  const view = { x: 235, y: 226, w: 256, h: 130 };
  const hands = handsOf(1, () => true);
  const clearing = handsOf(1, () => false, [0]);
  let area = 0;
  p.rect = (x, y, w, h) => {
    expect(x >= 0 && y >= 0 && x + w <= view.w + 1 && y + h <= view.h + 1).toBe(true);
    area += w * h;
  };
  p.begin(null);
  floor.layFloor(view, clearing, 0);
  expect(area).toBe(0);
  floor.layClearing(view, land, 0, clearing);
  expect(area).toBe((view.w + 1) * (view.h + 1));
  expect(floor.memory.floorSheets).toBe(0);
  area = 0;
  expect(floor.ahead(view, hands, 0)).toBe(false);
  floor.layFloor(view, hands, 0);
  expect(floor.memory.floorSheets).toBe(0);
  expect(area).toBe((view.w + 1) * (view.h + 1));
  for (let k = 0; k < 64 && floor.memory.floorSheets === 0; k++) floor.layFloor(view, hands, 0);
  expect(floor.memory.floorSheets).toBe(1);
  area = 0;
  floor.layFloor(view, hands, 0);
  expect(area).toBeGreaterThan(0);
  expect(area).toBeLessThan((view.w + 1) * (view.h + 1));
  area = 0;
  floor.layFloor(view, hands, Infinity);
  expect(floor.memory.floorSheets).toBe(6);
  expect(area).toBe(0);
  p.end();
  floor.drop();
  sc.close();
});

test("the CPU floor reuses painted sheets across a pan and releases them on drop", () => {
  const sc = scope();
  const p = sure(Painter.open(document.createElement("canvas"), sc), "painter");
  const src = makeGround(bareLand(64, 32, [], [12, 18]), true);
  const floor = new MadeGround(src, p);
  const hands = handsOf(1, () => true);
  const part = 128 * 128 * 4;
  const pan = (x: number) => {
    card.clear();
    p.begin(null);
    floor.layFloor({ x, y: 0, w: 127, h: 127 }, hands, Infinity);
    p.end();
    return card.copied.length;
  };
  expect(pan(0)).toBe(1);
  expect(pan(128)).toBe(1);
  expect(pan(0)).toBe(0);
  expect(pan(256)).toBe(1);
  expect(p.memory.sheets).toBe(3 * part);
  expect(floor.memory).toEqual({ cpuFloor: 1, floorBytes: 3 * part, floorSheets: 3 });
  expect(painterBytes(p)).toMatchObject({ sheets: 3, sheetBytes: 3 * part, glTextureBytes: p.memory.atlas + 3 * part });
  expect(pan(0)).toBe(0);
  expect(pan(768)).toBe(1);
  expect(p.memory.sheets).toBe(4 * part);
  expect(groundCache.bytes).toBe(4 * part);
  groundCache.clear();
  expect(floor.memory.floorSheets).toBe(0);
  expect(p.memory.sheets).toBe(0);
  expect(pan(768)).toBe(1);
  floor.drop();
  expect(groundCache.bytes).toBe(0);
  expect(p.memory.sheets).toBe(0);
  expect(floor.memory.floorSheets).toBe(0);
  expect(painterBytes(p).sheets).toBe(0);
  sc.close();
});

test("a clearing keeps both floors only until the plot has cleared", () => {
  const land = bareLand(32, 32, [], [12, 18]);
  const sc = scope();
  const p = sure(Painter.open(document.createElement("canvas"), sc), "painter");
  const floor = new MadeGround(makeGround(land, true), p);
  const view = { x: 128, y: 128, w: 120, h: 120 };
  const clearing = handsOf(1, () => false, [0]);
  p.begin(null);
  floor.layFloor(view, clearing, Infinity);
  floor.layClearing(view, land, 0, clearing);
  p.end();
  expect(p.memory.sheets).toBe(2 * 128 * 128 * 4);
  p.begin(null);
  floor.layFloor(
    view,
    handsOf(1, () => true),
    Infinity,
  );
  p.end();
  expect(p.memory.sheets).toBe(128 * 128 * 4);
  floor.drop();
  sc.close();
});

/** A box a pen was asked for. */
interface Asked {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly colour: string;
  readonly a: number;
}
/** A pen that writes down every box. */
function pen(): { pen: Pen; boxes: Asked[] } {
  const boxes: Asked[] = [];
  return {
    boxes,
    pen: { rect: (x, y, w, h, colour, a = 1) => void boxes.push({ x, y, w, h, colour, a }), pic: () => undefined },
  };
}

/** Whether a box asked for is a pixel on the ring of the box the dashes were drawn round: corners (10, 20) and (22, 26). */
const on = (b: Asked): boolean =>
  (b.x === 10 || b.x === 22 || b.y === 20 || b.y === 26) && b.x >= 10 && b.x <= 22 && b.y >= 20 && b.y <= 26;

/** How solid each pixel of the top edge is, left to right. */
const top = (march: number): number[] => {
  const { pen: g, boxes } = pen();
  dashes(g, 10, 20, 12, 6, "#ffffff", march);
  return Array.from({ length: 12 }, (_, k) => boxes.find((b) => b.y === 20 && b.x === 10 + k)?.a ?? 0);
};

describe("the dashes round an area marked", () => {
  test("are three pixels on and three off, each dash's two end pixels half as solid, a pixel wide", () => {
    expect(top(0)).toEqual([0.5, 1, 1, 0.5, 0, 0, 0.5, 1, 1, 0.5, 0, 0]);
    const { pen: g, boxes } = pen();
    dashes(g, 10, 20, 12, 6, "#ffffff", 0);
    expect(boxes.every((b) => b.w === 1 && b.h === 1)).toBe(true);
    // Every pixel asked for is on the ring of the box, and none twice.
    expect(boxes.filter((b) => !on(b))).toEqual([]);
    expect(new Set(boxes.map((b) => `${b.x},${b.y}`)).size).toBe(boxes.length);
    // Half of the way round is on: 36 pixels round, so 18 pixels' worth.
    expect(boxes.reduce((sum, b) => sum + b.a, 0)).toBe(18);
  });

  test("march with the clock, a pixel at a time, and come round every six", () => {
    expect(top(1)).toEqual([0, 0.5, 1, 1, 0.5, 0, 0, 0.5, 1, 1, 0.5, 0]);
    expect(top(6)).toEqual(top(0));
  });
});

/** A layout that is only its lines: each as its two ends, across and down. */
const strung = (...ends: number[][]): Parameters<Wires["draw"]>[2] => ({
  ...layout(S.world),
  wires: Int32Array.from(ends.flat()),
});

describe("the lines between pylons", () => {
  const view = { x: 0, y: 0, w: 400, h: 300 };
  // The glint reads the yard (gold before Spark, cream from it) and the clock (where it runs), which
  // other files leave as they like: these set both, and put back what was there.
  const was = { world: S.world, t: S.t };
  beforeEach(() => {
    was.world = S.world;
    was.t = S.t;
    S.world = create({ land: bareLand(18, 9, [], [12, 4]), tier: 4, seed: 1 });
    S.t = 0;
  });
  afterEach(() => {
    S.world = was.world;
    S.t = was.t;
  });

  test("every pixel of a line in view is drawn, faint, and the three under its glint in the glint's colour", () => {
    const { pen: g, boxes } = pen();
    new Wires().draw(g, view, strung([10, 50, 130, 50]), { x: 0, y: 0 });
    // A pixel for every 1.2 of its length, and one more: 101.
    expect(boxes.length).toBe(101);
    expect(boxes.every((b) => b.w === 1 && b.h === 1 && b.a === 0.6)).toBe(true);
    expect(boxes.filter((b) => b.colour === GOLD[2]).length).toBe(3);
    // It sags most in the middle, and is made fast at its ends.
    expect([boxes[0]?.y, boxes[50]?.y, boxes[100]?.y]).toEqual([50, 58, 50]);
  });

  test("a pixel two lines lie on is drawn for each, so it is darker; a line out of view is not drawn at all", () => {
    const { pen: g, boxes } = pen();
    // Two lines made fast to the same post at (130, 50), and one far off the view.
    new Wires().draw(g, view, strung([10, 50, 130, 50], [130, 50, 250, 50], [900, 900, 990, 900]), { x: 0, y: 0 });
    expect(boxes.filter((b) => b.x === 130 && b.y === 50).length).toBe(2);
    expect(boxes.some((b) => b.x >= 400)).toBe(false);
    expect(boxes.length).toBe(202);
  });

  test("a long network uploads the lines without the empty yard between them, even as the view moves", () => {
    const sc = scope();
    const p = sure(Painter.open(document.createElement("canvas"), sc), "painter");
    const wires = new Wires();
    const ends: number[][] = [];
    for (let i = 0; i < 26; i++) {
      const x = i * 112;
      ends.push([x, -23, x + 112, -23], [2912, x - 23, 2912, x + 89]);
    }
    const L = strung(...ends);
    const frame = (x: number, y: number): void => {
      card.clear();
      p.begin(null);
      wires.draw(p, { ...view, x, y }, L, { x: 0, y: 0 });
      p.end();
    };
    frame(0, -23);
    const sheet = sure(card.copied.at(-1), "wire upload");
    expect(p.memory.sheets).toBeLessThan(1024 * 1024);
    expect(card.boxesFrom(sheet.onto).some((b) => b.x === 0 && b.y === 0)).toBe(true);
    frame(2713, 2690);
    expect(card.copied).toHaveLength(0);
    const parts = card.boxesFrom(sheet.onto);
    expect(parts.some((b) => b.x <= 199 && b.x + b.w > 199 && b.y <= 199 && b.y + b.h > 199)).toBe(true);
    expect(parts.every((b) => b.x >= 0 && b.y >= 0 && b.x + b.w <= view.w && b.y + b.h <= view.h)).toBe(true);
    frame(1100, 980);
    expect(p.sent.boxes).toBe(0);
    wires.drop();
    expect(p.memory.sheets).toBe(0);
    sc.close();
  });

  test("on WebGL, bakes static wires once onto a cached sheet, reuses it across frames, and repaints after context restore", () => {
    const sc = scope();
    const p = sure(Painter.open(document.createElement("canvas"), sc), "painter");
    const wires = new Wires();
    const L = strung([10, 50, 130, 50], [130, 50, 250, 50]);
    const drawFrame = (): { uploads: number; boxes: number } => {
      card.clear();
      p.begin(null);
      wires.draw(p, view, L, { x: 0, y: 0 });
      p.end();
      return { uploads: card.copied.filter((c) => c.w === 241).length, boxes: p.sent.boxes };
    };
    // First frame uploads the 241px-wide baked sheet and draws 1 sheet quad + 6 glint pixels.
    expect(drawFrame()).toEqual({ uploads: 1, boxes: 7 });
    // Subsequent frames reuse the sheet with zero uploads.
    expect(drawFrame()).toEqual({ uploads: 0, boxes: 7 });
    // After WebGL context loss/restore, the wire sheet is repainted once and reused again.
    card.lose();
    card.restore();
    expect(drawFrame()).toEqual({ uploads: 1, boxes: 7 });
    expect(drawFrame()).toEqual({ uploads: 0, boxes: 7 });
  });
});

describe("a plan's picture", () => {
  test("panning a large plan sends only missing pixels, including a change made off screen", () => {
    const y = create({ land: bareLand(416, 384, [], [208, 192]), tier: 4, seed: 1 });
    const was = { world: S.world, view: S.view };
    const sc = scope();
    const p = sure(Painter.open(document.createElement("canvas"), sc), "painter");
    const view = [1164, 1354] as const;
    const z = 6 / 16;
    S.world = y;
    S.view = { w: view[0], h: view[1], z, dpr: 1 };
    const frame = (x: number, y0: number): number => {
      card.clear();
      p.begin(null);
      drawPlan(p, y, layout(y), x / z - eyeX(), y0 / z - eyeY(), view);
      p.end();
      return card.copied
        .filter((c) => card.textures.get(c.onto)?.w === y.land.w * 6)
        .reduce((n, c) => n + c.w * c.h, 0);
    };
    try {
      const bytes = planBytes();
      expect(frame(y.land.w * 6 + 4, 475)).toBe(0);
      expect(planBytes()).toBe(bytes);
      const centre = frame(666, 475);
      expect(centre).toBeGreaterThanOrEqual(view[0] * view[1]);
      expect(centre).toBeLessThan((y.land.w * y.land.h * 36) / 2);
      expect(frame(666, 475)).toBe(0);
      expect(frame(0, 0)).toBeGreaterThan(0);
      expect(frame(666, 475)).toBe(0);
      must(y, { do: "build", kind: "pylon", x: 6, y: 6, dir: 0 });
      expect(frame(666, 475)).toBe(0);
      const changed = frame(0, 0);
      expect(changed).toBeGreaterThan(0);
      expect(changed).toBeLessThan(view[0] * view[1]);
      card.lose();
      card.restore();
      expect(frame(666, 475)).toBe(centre);
    } finally {
      sc.close();
      Object.assign(S, was);
    }
  });

  test("counts a painting only when a tile was painted again: whoever keeps a copy copies it then", () => {
    const y = create({ land: bareLand(18, 9, [[2, 4, "deadfall"]], [12, 4]), tier: 4, seed: 1 });
    const plan = makePlan(4);
    paintPlan(plan, y, layout(y));
    expect(plan.painted).toBe(1);
    paintPlan(plan, y, layout(y));
    expect(plan.painted).toBe(1);
    // A second of the yard's clock in which nothing on the plan changes: it is looked at again, and nothing is painted.
    for (let k = 0; k < 10; k++) step(y);
    paintPlan(plan, y, layout(y));
    expect(plan.painted).toBe(1);
    must(y, { do: "build", kind: "pylon", x: 6, y: 6, dir: 0 });
    lay(y, [4, 4], y.land.depot);
    paintPlan(plan, y, layout(y));
    expect(plan.painted).toBe(2);
    paintPlan(plan, y, layout(y));
    expect(plan.painted).toBe(2);
  });

  test("the first step onto a plan reuses its picture and still shows a build since it was prepared", () => {
    const y = create({ land: bareLand(18, 9, [[2, 4, "deadfall"]], [12, 4]), tier: 4, seed: 1 });
    const was = { world: S.world, view: S.view };
    S.world = y;
    const p = sure(Painter.open(document.createElement("canvas"), scope()), "painter");
    const frame = (px: number, until = Infinity): number => {
      S.view = { w: 600, h: 400, z: px / 16, dpr: 1 };
      card.clear();
      p.begin(null);
      if (px >= 8) preparePlan(p, y, layout(y), until);
      else drawPlan(p, y, layout(y), 0, 0);
      p.end();
      return card.copied.filter((c) => c.w === y.land.w * 6).length;
    };
    try {
      // A late frame, then one with time to paint one row. Neither the next
      // share nor a late upload should put a partial picture on the card.
      const clock = { t: 0 };
      const real = performance.now.bind(performance);
      performance.now = () => ++clock.t;
      try {
        expect([frame(64, 0), frame(64, clock.t + 2), frame(32), frame(8, 0)]).toEqual([0, 0, 0, 0]);
      } finally {
        performance.now = real;
      }
      expect([frame(16), frame(6)]).toEqual([1, 0]);
      frame(8);
      must(y, { do: "build", kind: "pylon", x: 6, y: 6, dir: 0 });
      expect([frame(6), frame(6)]).toEqual([1, 0]);
    } finally {
      Object.assign(S, was);
    }
  });

  test("emptied by the browser and given back, is painted again whole, and copied to the card again, though nothing in the yard changed", () => {
    const y = create({ land: bareLand(18, 9, [[2, 4, "deadfall"]], [12, 4]), tier: 4, seed: 1 });
    must(y, { do: "build", kind: "pylon", x: 6, y: 6, dir: 0 });
    // The page's own state, as the tests after this one must find it.
    const was = { world: S.world, view: S.view };
    const p = sure(Painter.open(document.createElement("canvas"), scope()), "painter");
    /** A frame at the plan's zoom, and each upload the card needed. */
    const frame = (yard = y): unknown[] => {
      S.world = yard;
      S.view = { w: 600, h: 400, z: 0.5, dpr: 1 };
      card.clear();
      p.begin(null);
      drawPlan(p, yard, layout(yard), 0, 0);
      p.end();
      return card.copied.filter((c) => c.w === yard.land.w * 8).map((c) => c.pic);
    };
    const [pixels] = frame();
    expect(pixels).toBeDefined();
    expect(frame()).toEqual([]);
    card.lose();
    card.restore();
    expect(frame()).toEqual([pixels]);
    expect(frame()).toEqual([]);
    // Same dimensions and paint count, different tiles.
    const other = create({ land: bareLand(18, 9, [], [9, 4]), tier: 4, seed: 1 });
    const [changed] = frame(other);
    expect(changed).toBeDefined();
    expect(changed).not.toEqual(pixels);
    expect(frame(other)).toEqual([]);
    expect(frame()).toEqual([pixels]);
    Object.assign(S, was);
    // And the plan itself: every tile is as not painted until it is painted again.
    const plan = makePlan(4);
    paintPlan(plan, y, layout(y));
    plan.c.dispatchEvent(new Event("contextrestored"));
    expect(plan.drawn.every((n) => n === 0xffffffff)).toBe(true);
    paintPlan(plan, y, layout(y));
    expect([plan.painted, plan.drawn.some((n) => n === 0xffffffff)]).toEqual([2, false]);
  });

  test("painted a share at a time, it goes on from the row it reached, is whole only at the end, and is the plan painted at once; from the top again where the yard changed meanwhile", () => {
    const y = create({ land: bareLand(18, 9, [[2, 4, "deadfall"]], [12, 4]), tier: 4, seed: 1 });
    must(y, { do: "build", kind: "pylon", x: 6, y: 6, dir: 0 });
    const whole = makePlan(4);
    paintPlan(whole, y, layout(y));
    // A clock a row of tiles moves on past the share: one row a call.
    const clock = { t: 0 };
    const was = performance.now.bind(performance);
    performance.now = () => (clock.t += 1);
    const share = makePlan(4);
    let calls = 0;
    for (; !planShown(share, y) && calls < 100; calls++) paintPlan(share, y, layout(y), clock.t + 0.5);
    performance.now = was;
    expect(calls).toBe(y.land.h);
    expect([...share.drawn]).toEqual([...whole.drawn]);
    // The yard changed halfway through: painted from the top again, and whole as it is now.
    const again = makePlan(4);
    performance.now = () => (clock.t += 1);
    for (let k = 0; k < 4; k++) paintPlan(again, y, layout(y), clock.t + 0.5);
    performance.now = was;
    must(y, { do: "build", kind: "pylon", x: 10, y: 2, dir: 0 });
    for (let k = 0; k < 10; k++) step(y);
    paintPlan(again, y, layout(y));
    paintPlan(whole, y, layout(y));
    expect(planShown(again, y)).toBe(true);
    expect([...again.drawn]).toEqual([...whole.drawn]);
  });
});

describe("neighbours' plans far out", () => {
  test("the first zoom out uses the neighbours prepared at street scale and refreshes a changed yard", () => {
    const p = sure(Painter.open(document.createElement("canvas"), scope()), "painter");
    const far = new FarYards();
    const yards = [1, 2].map((seed) => ({
      yard: create({ land: bareLand(18, 9, [[2, 4, "deadfall"]], [12, 4]), tier: 4, seed }),
    }));
    const copies = () => card.copied.filter((c) => c.w === 18 * 6).length;
    card.clear();
    p.begin(null);
    far.prepare(p, yards, 6, 0);
    expect(copies()).toBe(0);
    for (let i = 0; i < 6; i++) far.prepare(p, yards, 6, Infinity);
    p.end();
    expect(copies()).toBe(2);
    must(sure(yards[0], "first yard").yard, { do: "build", kind: "pylon", x: 6, y: 6, dir: 0 });
    card.clear();
    p.begin(null);
    far.draw(
      p,
      yards.map(({ yard }, i) => ({ yard, layout: layout(yard), x: i * 120, y: 0 })),
      6,
      [600, 400],
    );
    p.end();
    expect(copies()).toBe(1);
  });

  test("twenty in view are each painted and put on the card once, not again each frame; one out of view is never drawn", () => {
    const yards = Array.from({ length: 21 }, (_, k) => {
      const y = create({ land: bareLand(18, 9, [[2, 4, "deadfall"]], [12, 4]), tier: 4, seed: k + 1 });
      // Twenty in a grid in a 600 by 400 view, 4 pixels a tile; the last past its right edge.
      return { yard: y, layout: layout(y), x: k < 20 ? (k % 5) * 80 : 700, y: Math.floor(k / 5) * 40 };
    });
    const p = sure(Painter.open(document.createElement("canvas"), scope()), "painter");
    const far = new FarYards();
    /** A frame: how many plans were put on the card. */
    const frame = (): number => {
      card.clear();
      p.begin(null);
      far.draw(p, yards, 4, [600, 400]);
      p.end();
      return card.copied.filter((c) => c.w === 18 * 4).length;
    };
    // A cold zoom needs the pictures, but no canvas or cart and Study stamps for each site.
    const make = canvases.make;
    let made = 0;
    canvases.make = () => {
      made++;
      return make();
    };
    try {
      expect(frame()).toBe(20);
      expect(made).toBeLessThanOrEqual(1);
    } finally {
      canvases.make = make;
    }
    expect(frame()).toBe(0);
    expect(frame()).toBe(0);
    // Spare frames can prepare the adjacent step for the twenty visible
    // yards. The one beyond the edge should take no space on the card.
    p.begin(null);
    for (let i = 0; i < 60; i++) far.prepare(p, 4, 3, Infinity);
    p.end();
    expect(card.copied.filter((c) => c.w === 18 * 3)).toHaveLength(20);
    const changed = sure(yards[0], "first yard");
    must(changed.yard, { do: "build", kind: "pylon", x: 6, y: 6, dir: 0 });
    changed.layout = layout(changed.yard);
    card.clear();
    p.begin(null);
    far.draw(p, yards, 3, [600, 400]);
    p.end();
    expect(card.copied.filter((c) => c.w === 18 * 3)).toHaveLength(1);
  });
});

describe("the map's labels", () => {
  test("the far map reuses the whole list when no site names are shown", () => {
    const labels = [{ text: "Town", x: 120, y: -320 }];
    const index = labelIndex(labels, 4, () => ({ w: 40, h: 10, ax: 20, post: 5, postW: 2, postX: -1 }));
    expect(index.within(-4096, -4096, 4096, 4096)).toBe(labels);
  });

  test("a view wider than the country tries each visible site once in label order", () => {
    const room = { tiles: 50, among: "free" } as const;
    const here = { text: "Here", x: 32, y: 1, room };
    const town = { text: "Town", x: -40, y: -80 };
    const away = { text: "Away", x: -12, y: 130, room };
    const index = labelIndex([here, town, away], 1, () => ({ w: 40, h: 10, ax: 20, post: 5, postW: 2, postX: -1 }));
    expect(index.within(-20, 0, 368300, 127)).toEqual([here, town]);
  });

  test("a label can be placed before painting either sign, including a board of its own", () => {
    for (const name of ["Ivy", "Long Rise", "Green Field"]) {
      const bounds = signBounds(name);
      const whole = gateSign(name);
      const board = gateSign(name, false).c;
      const post = whole.ay - board.height;
      expect(bounds).toEqual({ width: board.width, height: board.height, ax: whole.ax, post });
      const own = document.createElement("canvas");
      own.width = 37;
      own.height = 20;
      expect(signBounds(name, own)).toEqual({ width: 37, height: 20, ax: 18, post });
    }
  });

  test("are made once and indexed once across ten still frames and ten panning ones, and again only when what they say changes", () => {
    const world = { towns: [] };
    const claims = { claims: [] };
    // Forty sites' names, eight to a row a hundred tiles apart.
    const labels: Label[] = Array.from({ length: 40 }, (_, n) => ({
      text: `Site ${n}`,
      x: (n % 8) * 100,
      y: Math.floor(n / 8) * 100,
      room: { tiles: 50, among: n % 2 === 0 ? "free" : "held" },
    }));
    const counted = { made: 0, sized: 0 };
    const kept = keptList<readonly Label[]>();
    const sizeOf = (): LabelSize => {
      counted.sized++;
      return { w: 40, h: 10, ax: 20, post: 5, postW: 2, postX: -1 };
    };
    /** A frame looking at the tiles from `x0` across: the labels it is handed and those it tries. */
    const frame = (x0: number, of: unknown = claims): { list: readonly Label[]; tried: readonly Label[] } => {
      const list = kept([world, of, null, true, false, false], () => {
        counted.made++;
        return labels;
      });
      return { list, tried: labelIndex(list, 1, sizeOf).within(x0, 0, x0 + 300, 200) };
    };
    const first = frame(0);
    for (let k = 0; k < 10; k++) expect(frame(0).list).toBe(first.list);
    for (let k = 0; k < 10; k++) frame(k * 37);
    expect(counted).toEqual({ made: 1, sized: 40 });
    // A frame tries every name whose foot is in its view, in the list's order.
    const tried = frame(250).tried;
    const inView = labels.filter((l) => l.x >= 250 && l.x <= 550 && l.y <= 200);
    expect(inView.every((l) => tried.includes(l))).toBe(true);
    expect(tried.map((l) => labels.indexOf(l))).toEqual(tried.map((l) => labels.indexOf(l)).toSorted((a, b) => a - b));
    // Claims read again: made again.
    frame(0, { claims: [] });
    expect(counted.made).toBe(2);
  });
});
