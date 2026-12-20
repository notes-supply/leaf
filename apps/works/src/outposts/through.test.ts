import { beforeAll, expect, test } from "bun:test";

import { designYard, put } from "@sequoia-leaf/factory/test/designed.ts";

import { activeYard } from "./active.ts";

// Only the canvases are inert. These are the game's real yard changes and camera.
const ink: () => unknown = new Proxy(() => ink, { get: (_, k) => (k === "data" ? [] : ink), set: () => true });
Object.defineProperties(globalThis, {
  document: {
    value: Object.assign(new EventTarget(), { createElement: () => ({ getContext: () => ink }) }),
    configurable: true,
  },
  Image: { value: class extends EventTarget {}, configurable: true },
  HTMLImageElement: { value: class extends EventTarget {}, configurable: true },
});
const { S, toPage, toYard } = await import("../state.ts");
const { millBounds } = await import("../art/mill.ts");
const { ease, fitFloor, inset, look, pan, pinchZoom, resize, setCamera, setYardZoom, zoom } =
  await import("../camera.ts");
const { stepIn, stepOut } = await import("./through.ts");
const { artOf } = await import("../stills/land-art.ts");
const { worldBox } = await import("../view/camera.ts");

const desktop = { innerWidth: 1440, innerHeight: 900, devicePixelRatio: 1 };
const bars = { top: 94, bottom: 120, left: 80, right: 40 };

beforeAll(() => {
  Object.defineProperty(globalThis, "window", { value: { ...desktop }, configurable: true });
  const home = designYard();
  put(home, "factory", 38, 15, 0);
  put(home, "factory3", 30, 17, 1);
  S.alone = true;
  S.world = home;
  Object.assign(inset, bars);
  for (const y of [home, ...Array.from(home.factories.values(), (f) => f.floor)]) artOf(y.land, Infinity);
  activeYard.use(() => {
    const { inside, land } = S.world;
    setCamera({ width: 1, height: 1, style: { transform: "" } }, inside ? millBounds(land) : worldBox, !inside);
    setYardZoom(0);
    resize();
  });
});

const point = () => ({ ...toPage(120, 120), z: S.view.z });
const spread = (a: number, b: number) => pinchZoom(a, b, 640, 450);

test("a trip through two different machines remembers both floors and the yard independently", async () => {
  activeYard.enter(null);
  look(500, 300, true);
  zoom(1, 554, 348);
  ease(1);
  const yard = point();
  await stepIn(1, -1);
  expect(S.site).toBe(-1);
  const opening = point();
  pan(113, -63);
  expect(point().x - opening.x).toBeCloseTo(113, -1);
  zoom(1, 600, 400);
  ease(1);
  const a = point();
  await stepOut();
  expect(point()).toEqual(yard);
  await stepIn(2, -1);
  spread(100, 400);
  pan(-201, -108);
  const b = point();
  expect(b).not.toEqual(a);
  await stepOut();
  await stepIn(1, -1);
  expect(point()).toEqual(a);
  zoom(1, 450, 384);
  fitFloor();
  ease(1);
  expect(point()).toEqual(opening);
  await stepOut();
  await stepIn(2, -1);
  expect(point()).toEqual(b);
  await stepOut();
  expect(point()).toEqual(yard);
});

test("Fit shows every wall on a small phone, including after a turn, and every corner can come to the middle", () => {
  for (const site of [-1, -2]) {
    activeYard.enter(site);
    const { w, h } = S.world.land;
    for (const [width, height, dpr] of [
      [320, 640, 1],
      [640, 360, 1],
      [390, 664, 3],
      [1440, 900, 1],
    ] as const) {
      Object.assign(window, { innerWidth: width, innerHeight: height, devicePixelRatio: dpr });
      Object.assign(inset, { top: 92, bottom: 80, left: 0, right: 60 });
      resize();
      expect(toPage(0, 0).x).toBeGreaterThan(0);
      expect(toPage(0, 0).y).toBeGreaterThan(inset.top);
      expect(toPage(w * 16, h * 16).x).toBeLessThan(width - inset.right);
      expect(toPage(w * 16, h * 16).y).toBeLessThan(height - inset.bottom);
      const cx = (width - inset.right) / 2;
      const cy = (height + inset.top - inset.bottom) / 2;
      pinchZoom(10, 1000, cx, cy);
      expect((S.view.z * 16) / dpr).toBeGreaterThanOrEqual(96);
      for (const x of [8, w * 16 - 8])
        for (const y of [8, h * 16 - 8]) {
          pan(x === 8 ? 10000 : -10000, y === 8 ? 10000 : -10000);
          const mid = toYard(cx, cy);
          expect(Math.abs(mid.x - x)).toBeLessThanOrEqual(1);
          expect(Math.abs(mid.y - y)).toBeLessThanOrEqual(1);
        }
      fitFloor();
    }
  }
  Object.assign(window, desktop);
  Object.assign(inset, bars);
});

test("overlapping controls cannot pinch the whole country smaller than a touch target", async () => {
  const { furthestStep, restAt } = await import("../camera.ts");
  const { madeBox } = await import("../view/camera.ts");
  const country = { ...madeBox };
  try {
    activeYard.enter(null);
    Object.assign(madeBox, { w: 8192, h: 6144 });
    Object.assign(window, { innerWidth: 411, innerHeight: 751, devicePixelRatio: 2.625 });
    Object.assign(inset, { top: 112, bottom: 0, left: 0, right: 0 });
    const span = () => restAt(furthestStep()).scale * madeBox.w;
    expect(span()).toBeCloseTo(411, 0);
    inset.bottom = 630;
    expect(span()).toBe(44);
    inset.bottom = 751;
    expect(span()).toBe(44);
  } finally {
    Object.assign(madeBox, country);
    Object.assign(window, desktop);
    Object.assign(inset, bars);
  }
});

test("opening and closing a town card keeps the spot a finger put in the middle of a fitted phone map", async () => {
  const { furthestStep, mapCentre, rest, setZoom } = await import("../camera.ts");
  Object.assign(window, { innerWidth: 360, innerHeight: 800, devicePixelRatio: 2 });
  Object.assign(inset, { top: 144, bottom: 0, left: 0, right: 0 });
  activeYard.enter(null);
  setZoom(furthestStep());
  resize();
  look(worldBox.x + worldBox.w / 2, worldBox.y + worldBox.h / 2, true);
  pan(-33, -39);
  const at = toYard(180, 472);
  for (const bottom of [520, 0]) {
    const keep = mapCentre();
    inset.bottom = bottom;
    rest(keep);
    expect(Math.abs(toPage(at.x, at.y).x - 180)).toBeLessThan(1);
    expect(Math.abs(toPage(at.x, at.y).y - (472 - bottom / 2))).toBeLessThan(1);
  }
  Object.assign(window, desktop);
  Object.assign(inset, bars);
});

test("the yard stays under the cursor across the handover to the map", () => {
  activeYard.enter(null);
  setYardZoom(-4);
  resize();
  look(2500, 1900, true);
  expect(S.view.z).toBe(1);
  const target = toYard(573, 336);
  for (const by of [-1, 1])
    for (let step = 0; step < 8; step++) {
      const previous = S.view.z;
      zoom(by, 573, 336);
      ease(1);
      expect((S.view.z - previous) * 16).toBe(by);
      const there = toPage(target.x, target.y);
      expect(Math.hypot(there.x - 573, there.y - 336)).toBeLessThan(1);
    }
  expect(toYard(573, 336)).toEqual(target);
});

test("wheel reversals and pinch keep the pointed tile still, on either side of the door", () => {
  for (const site of [null, -1]) {
    activeYard.enter(site);
    if (!site) look(560, 240, true);
    const before = toYard(640, 450);
    const size = S.view.z;
    for (const by of [1, 1, -1, -1]) {
      const was = S.view.z;
      zoom(by, 640, 450);
      ease(1);
      expect(S.view.z).not.toBe(was);
      expect(Math.max(S.view.z / was, was / S.view.z)).toBeLessThanOrEqual(1.125);
      expect(Math.abs(toYard(640, 450).x - before.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(toYard(640, 450).y - before.y)).toBeLessThanOrEqual(1);
    }
    expect(S.view.z).toBe(size);
    const used = spread(100, 135);
    expect(used).toBeGreaterThan(120);
    expect(used).toBeLessThanOrEqual(135);
    spread(used, 100);
    expect(S.view.z).toBe(size);
    expect(toYard(640, 450)).toEqual(before);
  }
});
