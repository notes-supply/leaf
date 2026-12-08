/**
 * The view as you get up into the trap and down again (`camera.ts`, `figure/drive-zoom.ts`): it steps
 * out to the step for the trap's ground and back, a step at a time, and every frame is worked out at
 * the one scale it is drawn at, so you stay where you are on the screen through each step. On a road
 * between towns the view eases out to the country's driving rung (`DRIVING_STEP`) and goes with the
 * trap there, its corner on the screen's grid, as near.
 */
import { afterAll, describe, expect, mock, test } from "bun:test";

import type { Place } from "@sequoia-leaf/factory";

import { DRIVE } from "./figure/feel.ts";
import type { Ground } from "./figure/reins.ts";

// The camera eases between rungs by the page's clock (`glide.ts`): here, a clock the frames move.
const clock = { ms: 0 };
const realNow = performance.now.bind(performance);
Object.defineProperty(globalThis.performance, "now", { value: () => clock.ms, configurable: true });

// The camera's module draws onto canvases that are made as it loads (`scene.ts`): a document is there
// first whose canvases take any drawing and keep none of it. The window, of a desktop's size, comes
// after the modules have loaded: the camera reads it as it works.
const inert: () => unknown = new Proxy(() => inert, { get: () => inert, set: () => true });
Object.defineProperty(globalThis, "document", { value: { createElement: () => inert }, configurable: true });
// Whether the driving rung's first picture is still to be drawn, as the camera asks (`under.ts`, `rungWaits`): drawn, unless a test says not.
const rungPicture = { waits: false };
const underModule = await import("./under.ts");
void mock.module("./under.ts", () => ({ ...underModule, rungWaits: () => rungPicture.waits }));
/** You out as the page has you (`figure/out.ts`, `out`), as far as the view's ground reads it (`view-ground.ts`): a trap driving itself, while a test says so. */
interface SelfDriven {
  readonly abroad: {
    readonly trap: { goingTo: Place | null; why: string | null; readonly speed: number };
    readonly place: Place;
    readonly driving: boolean;
  };
  readonly trip: { left: number | null };
}
const selfDriven: { now: SelfDriven | null } = { now: null };
const outModule = await import("./figure/out.ts");
void mock.module("./figure/out.ts", () => ({ ...outModule, out: () => selfDriven.now }));
const {
  drivenRoad,
  ease,
  following,
  holdView,
  inset,
  inView,
  look,
  resize,
  rungUnder,
  setCamera,
  setZoom,
  shownAt: shownByCamera,
  stepTo,
  track,
  zoom,
} = await import("./camera.ts");
const { Abroad } = await import("./figure/abroad.ts");
const { GROUNDS, testCountry } = await import("../test/country.ts");
const { goesOut, leave } = await import("./figure/you.ts");
const { Walker } = await import("./figure/walker.ts");
const { eyeX, eyeY, S, toPage } = await import("./state.ts");
const { countryFar, DRIVING_STEP, ROAD_STEP, tilePx } = await import("./zoom.ts");
const { viewGround } = await import("./view-ground.ts");
Object.defineProperty(globalThis, "window", {
  value: { innerWidth: 1440, innerHeight: 900, devicePixelRatio: 1 },
  configurable: true,
});

afterAll(() => {
  // The camera as another test file finds it, a yard alone at the screen's own step; and the page's clock the page's again.
  setZoom(0);
  setCamera({ width: 0, height: 0, style: { transform: "" } }, { x: -100_000, y: -100_000, w: 200_000, h: 200_000 });
  resize();
  Object.defineProperty(globalThis.performance, "now", { value: realNow, configurable: true });
  drivenRoad.step = ROAD_STEP;
  leave();
  Reflect.deleteProperty(globalThis, "window");
});

const AT: Place = { x: 4000, y: 3000 };
const FEET = { step: () => {}, pullUp: () => {}, bump: () => {}, aside: () => {} };

/** You out of your gate at `AT`, up in the trap on `ground` or not, standing still or driven east at `pace`. */
function you(): { ground: Ground | null; at: Place; pace: number } {
  const me = { ground: null as Ground | null, at: { ...AT }, pace: 0 };
  goesOut({
    figure: new Walker(AT.x, AT.y, FEET),
    get place() {
      return me.at;
    },
    get drawn() {
      return me.at;
    },
    get ground() {
      return me.ground;
    },
    get moving() {
      return me.pace > 0;
    },
    steer: () => {},
    step: () => {},
    tap: () => false,
    halt: () => {},
    put: () => {},
    view: () => me.at,
    draw: () => {},
  });
  return me;
}

/** A frame as the page has it (`main.ts`): the view eased on (the move between rungs too, `ease`), you moved (`move`, as `stepInput` does), then the view goes with you (`track`). */
const tick = (move: () => void = () => {}): void => {
  clock.ms += 1000 / 60;
  ease(1 / 60);
  move();
  track(1 / 60);
};

describe("the view as you get up and down", () => {
  test("steps out to the trap's ground's step and back, and at each step you stand still on the screen from its very first frame", () => {
    const me = you();
    const canvas = { width: 0, height: 0, style: { transform: "" } };
    // From the screen's own step, the view holding you, whatever another test left.
    S.visiting = null;
    setZoom(0);
    setCamera(canvas, { x: -100_000, y: -100_000, w: 200_000, h: 200_000 });
    resize();
    holdView(true);
    for (let k = 0; k < 60; k++) tick();
    const natural = S.view.z;
    /** Where you are on the screen at each frame, by the step it was drawn at. */
    const seen: { z: number; x: number; y: number }[] = [];
    const frames = (n: number): void => {
      for (let k = 0; k < n; k++) {
        tick();
        seen.push({ z: S.view.z, ...toPage(AT.x, AT.y) });
      }
    };
    me.ground = "lane";
    frames(120);
    expect(S.view.z).toBeLessThan(natural);
    me.ground = null;
    frames(120);
    expect(S.view.z).toBe(natural);
    // Each run of frames at one step: every frame where its last is, the first among them.
    const moved = seen.filter((f, k) => {
      let last = k;
      while (seen[last + 1]?.z === f.z) last++;
      const end = seen[last] ?? f;
      return Math.abs(f.x - end.x) > 1e-6 || Math.abs(f.y - end.y) > 1e-6;
    });
    expect(new Set(seen.map((f) => f.z)).size).toBeGreaterThan(2);
    expect(moved).toEqual([]);
  });
});

/** Where a point drawn at `p` (CSS pixels, at its own step) is shown while the picture moves between rungs: scaled about the move's point (`glide.ts`, the picture's transform). */
function shownAt(p: Place, transform: string): Place {
  const m = /^translate\((-?[\d.e-]+)px, (-?[\d.e-]+)px\) scale\(([\d.e-]+)\) translate/.exec(transform);
  if (m === null) return p;
  const [ax, ay, k] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return { x: ax + (p.x - ax) * k, y: ay + (p.y - ay) * k };
}

describe("the view at the rung a road is driven on", () => {
  test("eases out to it while you drive a road, goes with the trap there below a screen pixel an art pixel, its corner on the screen's grid, and comes back in with you once you are down", () => {
    // As it ships (`ROAD_STEP`).
    drivenRoad.step = ROAD_STEP;
    const me = you();
    const canvas = { width: 0, height: 0, style: { transform: "" } };
    S.visiting = null;
    setZoom(0);
    setCamera(canvas, { x: -100_000, y: -100_000, w: 200_000, h: 200_000 }, true);
    resize();
    holdView(true);
    for (let k = 0; k < 60; k++) tick();
    const near = S.view.z;
    // At a near step: the trap holds a road as the near steps have it (`figure/reins.ts`).
    expect(drivenRoad.atRung).toBe(false);
    const rung = tilePx(DRIVING_STEP, countryFar(1440, 900)) / 16;
    me.ground = "road";
    me.pace = DRIVE.road;
    /** Where the trap is drawn on the screen at each frame (CSS pixels, a screen pixel each), and how far the view's corner is off the screen's grid. */
    const seen: { z: number; x: number; y: number; off: number }[] = [];
    for (let k = 0; k < 240; k++) {
      me.at = { x: me.at.x + me.pace / 60, y: me.at.y };
      tick();
      const z = S.view.z;
      const p = toPage(Math.round(me.at.x * z) / z, Math.round(me.at.y * z) / z);
      const off = Math.max(
        Math.abs(eyeX() * z - Math.round(eyeX() * z)),
        Math.abs(eyeY() * z - Math.round(eyeY() * z)),
      );
      seen.push({ z, ...p, off });
    }
    const far = seen.slice(-120);
    expect(rung).toBeLessThan(1);
    // Out from the screen's own step to the rung in one move of about a second, not a step at a time and then the move.
    expect(seen.findIndex((f) => f.z === rung)).toBeLessThan(75);
    expect(far.every((f) => f.z === rung)).toBe(true);
    // At the driving rung: a held key keeps the road whatever it does.
    expect(drivenRoad.atRung).toBe(true);
    expect(following()).toBe(true);
    // The trap stays in the middle half of the screen, on whole pixels of it, as the view goes with it.
    for (const f of far) {
      expect(Math.abs(f.x - 720)).toBeLessThan(360);
      expect(Math.abs(f.y - 450)).toBeLessThan(225);
      expect(Math.abs(f.x - Math.round(f.x))).toBeLessThan(1e-6);
      expect(f.off).toBeLessThan(1e-6);
    }
    me.ground = null;
    me.pace = 0;
    for (let k = 0; k < 180; k++) tick();
    expect(S.view.z).toBe(near);
    expect(drivenRoad.atRung).toBe(false);
    expect(following()).toBe(true);
    const back = toPage(me.at.x, me.at.y);
    expect(Math.abs(back.x - 720)).toBeLessThan(360);
  });

  test("through the move out to it and back in, the trap is shown where it is drawn, turning as it goes: it never jumps", () => {
    drivenRoad.step = DRIVING_STEP;
    const me = you();
    const canvas = { width: 0, height: 0, style: { transform: "" } };
    S.visiting = null;
    setZoom(0);
    setCamera(canvas, { x: -100_000, y: -100_000, w: 200_000, h: 200_000 }, true);
    resize();
    holdView(true);
    for (let k = 0; k < 60; k++) tick();
    /** The trap's way each frame: east along the road, then off it onto open ground going south and slowing, then standing. */
    const legs: { frames: number; ground: Ground | null; vx: number; vy: number }[] = [
      { frames: 180, ground: "road", vx: DRIVE.road, vy: 0 },
      { frames: 90, ground: null, vx: 0, vy: 288 },
      { frames: 60, ground: null, vx: 0, vy: 0 },
    ];
    const shown: Place[] = [];
    for (const leg of legs)
      for (let k = 0; k < leg.frames; k++) {
        me.ground = leg.ground;
        me.pace = Math.hypot(leg.vx, leg.vy);
        me.at = { x: me.at.x + leg.vx / 60, y: me.at.y + leg.vy / 60 };
        tick();
        shown.push(shownAt(toPage(me.at.x, me.at.y), canvas.style.transform));
      }
    const jumps = shown.slice(1).map((p, k) => Math.hypot(p.x - (shown[k]?.x ?? 0), p.y - (shown[k]?.y ?? 0)));
    // The trap's way starts and turns at once here (east at a road's pace, then south at the open ground's): no frame moves it further.
    expect(Math.max(...jumps)).toBeLessThan(12);
  });

  test("through the move out to it and back in, neither the near view nor the rung is ever drawn larger than its own pixels, and the rung is drawn under the near view as it moves", () => {
    drivenRoad.step = DRIVING_STEP;
    const me = you();
    const canvas = { width: 0, height: 0, style: { transform: "" } };
    S.visiting = null;
    setZoom(0);
    setCamera(canvas, { x: -100_000, y: -100_000, w: 200_000, h: 200_000 }, true);
    resize();
    holdView(true);
    for (let k = 0; k < 60; k++) tick();
    /** The largest a move scales the picture by, of every frame, and how many frames the rung was drawn under the picture. */
    let [largest, under] = [0, 0];
    for (const leg of [
      { frames: 180, ground: "road" as const, vx: DRIVE.road },
      { frames: 150, ground: null, vx: 0 },
    ])
      for (let k = 0; k < leg.frames; k++) {
        me.ground = leg.ground;
        me.pace = Math.abs(leg.vx);
        me.at = { x: me.at.x + leg.vx / 60, y: me.at.y };
        tick();
        const moved = /^translate\([^)]*\) scale\(([\d.e-]+)\) translate/.exec(canvas.style.transform);
        largest = Math.max(largest, Number(moved?.[1] ?? 1));
        if (rungUnder() > 0) under++;
      }
    // It went out to the rung and came back in.
    expect(S.view.z).toBeGreaterThanOrEqual(1);
    expect(largest).toBeLessThanOrEqual(1);
    expect(under).toBeGreaterThan(60);
  });
});

/** You driven east on `ground` at a road's pace (or `pace`, pixels a second) for `frames` frames; standing, on none. */
const driven = (
  me: ReturnType<typeof you>,
  ground: Ground | null,
  frames: number,
  pace = ground === null ? 0 : 832,
): number[] => {
  me.ground = ground;
  me.pace = pace;
  const z: number[] = [];
  for (let k = 0; k < frames; k++) {
    me.at = { x: me.at.x + me.pace / 60, y: me.at.y };
    tick();
    z.push(S.view.z);
  }
  return z;
};
/** You up in the trap at the screen's own step, the view holding you, roads driven at the driving rung as it ships. */
const begin = (): ReturnType<typeof you> => {
  drivenRoad.step = ROAD_STEP;
  const me = you();
  S.visiting = null;
  setZoom(0);
  setCamera(
    { width: 0, height: 0, style: { transform: "" } },
    { x: -100_000, y: -100_000, w: 200_000, h: 200_000 },
    true,
  );
  resize();
  holdView(true);
  for (let k = 0; k < 60; k++) tick();
  return me;
};
/** The screen pixels a tile of the driving rung, on this window. */
const rungPx = (): number => tilePx(DRIVING_STEP, countryFar(1440, 900));

describe("the move out waiting for the driving rung's first picture", () => {
  test("goes out to it on a road only once its picture is drawn: the trap drives on near in meanwhile", () => {
    const me = begin();
    rungPicture.waits = true;
    driven(me, "road", 120);
    expect([S.view.z >= 1, rungUnder()]).toEqual([true, 0]);
    rungPicture.waits = false;
    driven(me, "road", 120);
    expect(S.view.z * 16).toBe(rungPx());
    driven(me, null, 150);
  });

  test("a move out to another rung never waits for it", () => {
    const me = begin();
    rungPicture.waits = true;
    // In a lane near in, a step further out by the player's own zoom: kept, so a road is driven a rung beyond the driving rung.
    driven(me, "lane", 120);
    zoom(-1, 720, 450);
    driven(me, "lane", 30);
    driven(me, "road", 120);
    expect(S.view.z * 16).toBeLessThan(rungPx());
    rungPicture.waits = false;
    driven(me, null, 150);
  });
});

/** The trap driving itself to a place `tiles` tiles east of you, the trip counting `left` tiles left. */
const sentTo = (me: ReturnType<typeof you>, tiles: number | null, left: number | null = null): void => {
  const to = tiles === null ? null : { x: me.at.x + tiles * 16, y: me.at.y };
  selfDriven.now = {
    abroad: {
      trap: {
        goingTo: to,
        why: null,
        get speed() {
          return me.pace;
        },
      },
      get place() {
        return me.at;
      },
      // Up in the trap while it has a ground under it, as the page's own says from getting up to getting down.
      get driving() {
        return me.ground !== null;
      },
    },
    trip: { left },
  };
};
/** How many times the view came back in near from a far rung, frame by frame. */
const cameIn = (z: readonly number[]): number => z.filter((v, k) => k > 0 && v >= 1 && (z[k - 1] ?? 1) < 1).length;

describe("a far drive the trap drives itself", () => {
  test("holds the driving rung through a town's lanes on its way: road, lane, road again, never in", () => {
    const me = begin();
    sentTo(me, 20_000);
    driven(me, "road", 150);
    expect(S.view.z * 16).toBe(rungPx());
    const z = [...driven(me, "lane", 240), ...driven(me, "road", 120), ...driven(me, "off", 60)];
    expect(Math.max(...z) * 16).toBe(rungPx());
    selfDriven.now = null;
    driven(me, null, 150);
  });

  test("comes back in near once for the last stretch, by the straight line or by the trip's count, and stays in", () => {
    for (const by of ["line", "trip"] as const) {
      const me = begin();
      sentTo(me, 20_000);
      driven(me, "road", 150);
      expect(S.view.z * 16).toBe(rungPx());
      // The place 140 tiles off as the crow flies; or the trip's own count at 140 though the place is far.
      if (by === "line") sentTo(me, 140);
      else sentTo(me, 20_000, 140);
      const z = [...driven(me, "road", 150), ...driven(me, "lane", 90), ...driven(me, "road", 240)];
      const first = z.findIndex((v) => v >= 1);
      // In once, and never out again for the rest of the way: four seconds of road after a lane included.
      expect([by, cameIn(z), first >= 0 && z.slice(first).every((v) => v >= 1)]).toEqual([by, 1, true]);
      selfDriven.now = null;
      driven(me, null, 150);
    }
  });

  test("at a road's pace the last stretch begins four seconds out, not only at 150 tiles: room for the breath, the near floor and the move in", () => {
    const me = begin();
    // At 72 tiles a second: 288 tiles. At a lane's 28, 150 (four seconds would be 112).
    me.pace = 72 * 16;
    sentTo(me, 250);
    expect(viewGround("road")).toBe("lane");
    // At a lane's pace 151 tiles off is not the last stretch yet: a road there is still a road's.
    me.pace = 28 * 16;
    sentTo(me, 151);
    expect(viewGround("road")).toBe("road");
    selfDriven.now = null;
    driven(me, null, 60);
  });

  test("there, it stays in while the trap stands on the road at the place; driven on by the keys, the ground has it again", () => {
    const me = begin();
    sentTo(me, 20_000);
    driven(me, "road", 150);
    sentTo(me, 140);
    expect(driven(me, "road", 150).at(-1) ?? 0).toBeGreaterThanOrEqual(1);
    // Arrived: where it was going cleared, the trap standing on a road at the place.
    const trap = selfDriven.now?.abroad.trap;
    if (trap) trap.goingTo = null;
    // Creeping onto where it stops (60 pixels a second, half a second), then standing: in, all of it.
    expect(Math.min(...driven(me, "road", 30, 60), ...driven(me, "road", 240, 0))).toBeGreaterThanOrEqual(1);
    // Off along the road on the keys: out to the driving rung, as any road.
    expect((driven(me, "road", 240).at(-1) ?? 1) * 16).toBe(rungPx());
    selfDriven.now = null;
    driven(me, null, 150);
  });

  test("the last stretch is the drive's: sent elsewhere and back from far, it is not the last stretch again; stopped short, the ground has it", () => {
    const me = begin();
    sentTo(me, 140);
    expect(viewGround("road")).toBe("lane");
    const trap = selfDriven.now?.abroad.trap;
    if (trap === undefined) throw new Error("no trap");
    const first = trap.goingTo;
    // Sent far off, then back to the first place from two thousand tiles away.
    trap.goingTo = { x: me.at.x + 20_000 * 16, y: me.at.y };
    expect(viewGround("road")).toBe("road");
    me.at = { x: me.at.x - 2000 * 16, y: me.at.y };
    trap.goingTo = first;
    expect(viewGround("road")).toBe("road");
    // In its last stretch again, then stopped short of the place: a road is a road's.
    me.at = { x: (first?.x ?? 0) - 100 * 16, y: first?.y ?? 0 };
    expect(viewGround("road")).toBe("lane");
    trap.why = "It cannot get through.";
    expect(viewGround("road")).toBe("road");
    selfDriven.now = null;
    driven(me, null, 60);
  });

  test("driven on the keys, the same way comes back in near at the lane, as the ground has it", () => {
    const me = begin();
    driven(me, "road", 150);
    expect(S.view.z * 16).toBe(rungPx());
    const z = driven(me, "lane", 240);
    expect([cameIn(z), (z.at(-1) ?? 0) >= 1]).toEqual([1, true]);
    driven(me, null, 150);
  });
});

/** You on foot at a rung, the member having looked away over the map: let go of, out of view where there is room. */
const lookedAway = (step: number | null): ReturnType<typeof you> => {
  const me = begin();
  if (step !== null) stepTo(step, null);
  driven(me, null, 90);
  look(me.at.x + 3000 * 16, me.at.y + 2000 * 16, true);
  driven(me, null, 2);
  // Out of view where the rung leaves room to look away (the Country rung shows the whole country); let go on every one.
  expect(following()).toBe(false);
  return me;
};

describe("a drive set off, whatever set it off", () => {
  const far = countryFar(1440, 900);
  // The rungs a drive may be set off from: near, and the Site, Town and Country rungs.
  const RUNGS = [
    { name: "near", step: null },
    { name: "site", step: DRIVING_STEP },
    { name: "town", step: -far.indexOf(1 / 2) },
    { name: "country", step: 1 - far.length },
  ] as const;
  test("from every rung, on foot, the view takes hold of you as the drive sets off, goes with it, and you get down in view, near", () => {
    for (const { name, step } of RUNGS) {
      const me = lookedAway(step);
      // Sent far off (a card, Your places, Home, a press: all send the trap), the trap coming while you stand.
      sentTo(me, 20_000);
      driven(me, null, 30);
      driven(me, "lane", 90);
      driven(me, "road", 240);
      expect([name, inView(me.at.x, me.at.y), following()]).toEqual([name, true, true]);
      selfDriven.now = null;
      driven(me, null, 240);
      expect([name, S.view.z >= 1, inView(me.at.x, me.at.y)]).toEqual([name, true, true]);
    }
  });

  test("getting up into the trap at the Country rung, sent nowhere yet, the view takes hold of you: near, you in view", () => {
    // On foot at the Country rung, looked away over the map; the trap called, sent nowhere.
    const me = lookedAway(1 - far.length);
    sentTo(me, null);
    driven(me, null, 30);
    // Up in it on open ground, standing.
    driven(me, "off", 150, 0);
    expect([S.view.z >= 1, inView(me.at.x, me.at.y), following()]).toEqual([true, true, true]);
    selfDriven.now = null;
    driven(me, null, 150);
  });

  test("up in the trap at the Country rung, a card's Drive there gives the drive's own view: near in the lanes, the driving rung on the road, as on foot", () => {
    const me = begin();
    // Up in the trap in a lane, standing; then the member's own press of the Country rung, kept while nothing is driven to.
    driven(me, "lane", 60, 0);
    stepTo(1 - far.length, null);
    driven(me, "lane", 120, 0);
    expect(S.view.z * 16).toBe(tilePx(1 - far.length, far));
    sentTo(me, 20_000);
    expect((driven(me, "lane", 180).at(-1) ?? 0) >= 1).toBe(true);
    expect((driven(me, "road", 180).at(-1) ?? 0) * 16).toBe(rungPx());
    selfDriven.now = null;
    driven(me, null, 150);
  });

  test("zoomed two steps out during a drive, its last stretch comes in near; zoomed again within it, the view stays where the member put it", () => {
    const me = begin();
    sentTo(me, 20_000);
    driven(me, "road", 150);
    zoom(-1, 720, 450);
    driven(me, "road", 60);
    zoom(-1, 720, 450);
    driven(me, "road", 60);
    expect(S.view.z * 16).toBeLessThan(rungPx());
    // The place 140 tiles ahead: the last stretch.
    const trap = selfDriven.now?.abroad.trap;
    if (trap) trap.goingTo = { x: me.at.x + 140 * 16, y: me.at.y };
    driven(me, "road", 150);
    const near = S.view.z;
    expect(near >= 1).toBe(true);
    zoom(-1, 720, 450);
    const after = driven(me, "road", 120);
    expect(Math.max(...after.slice(30)) < near).toBe(true);
    selfDriven.now = null;
    driven(me, null, 150);
  });

  test("up in the trap, the member's own look lets go for the rest of that drive; a drive to somewhere new takes hold again", () => {
    const me = begin();
    sentTo(me, 20_000);
    driven(me, "road", 150);
    look(me.at.x + 3000 * 16, me.at.y, true);
    driven(me, "road", 60);
    expect([following(), inView(me.at.x, me.at.y)]).toEqual([false, false]);
    const trap = selfDriven.now?.abroad.trap;
    if (trap) trap.goingTo = { x: me.at.x, y: me.at.y + 30_000 * 16 };
    driven(me, "road", 30);
    expect([following(), inView(me.at.x, me.at.y)]).toEqual([true, true]);
    selfDriven.now = null;
    driven(me, null, 150);
  });
});

describe("where you are shown while the view moves between rungs", () => {
  test("is where the picture last placed you: a page held between frames still says so as its clock goes on", () => {
    drivenRoad.step = DRIVING_STEP;
    const me = you();
    const canvas = { width: 0, height: 0, style: { transform: "" } };
    S.visiting = null;
    setZoom(0);
    setCamera(canvas, { x: -100_000, y: -100_000, w: 200_000, h: 200_000 }, true);
    resize();
    holdView(true);
    for (let k = 0; k < 60; k++) tick();
    me.ground = "road";
    // Into the move out to the driving rung (the picture scaled by the move as well as its own), part way.
    const moving = (): boolean => canvas.style.transform.split("scale(").length > 2;
    for (let k = 0; k < 120 && !moving(); k++) tick();
    for (let k = 0; k < 10; k++) tick();
    // A point of the ground away from you (you are the move's pivot, which no scale moves).
    const p = toPage(me.at.x + 200, me.at.y + 120);
    const placed = shownByCamera(p);
    expect(moving()).toBe(true);
    // No frame drawn; the clock goes on half a second.
    clock.ms += 500;
    expect(shownByCamera(p)).toEqual(placed);
    drivenRoad.step = ROAD_STEP;
  });
});

describe("the view's lead while you drive", () => {
  const WAYS = [
    { name: "east", dx: 1, dy: 0 },
    { name: "south", dx: 0, dy: 1 },
    { name: "west", dx: -1, dy: 0 },
    { name: "north", dx: 0, dy: -1 },
  ] as const;
  /** Ground that stands in nothing's way: the trap goes on the way it is steered. */
  const OPEN = { version: () => 0, at: () => null };

  test("on a phone either way up, with a bar above and below, the page's own lead keeps the trap at least a third of the clear part from every edge, driving any of the four ways", () => {
    const region = testCountry();
    // Open ground's lead: the road north of the grass is driven at the near step here, as the move out to the driving rung is its own case (`the view at the rung a road is driven on`).
    drivenRoad.step = null;
    const worst: Record<string, number> = {};
    for (const [w, h] of [
      [412, 915],
      [915, 412],
    ] as const)
      for (const way of WAYS) {
        Object.assign(window, { innerWidth: w, innerHeight: h, devicePixelRatio: 2.625 });
        Object.assign(inset, { top: 56, bottom: 64, left: 0, right: 0 });
        // You up in the trap on open grass, the page's own `Abroad` moving you and looking ahead (`view`).
        const me = new Abroad(region, OPEN, { x: GROUNDS.grass.x, y: GROUNDS.grass.y });
        me.call();
        for (let k = 0; k < 600 && me.phase !== "riding"; k++) me.step(1 / 60);
        goesOut({
          figure: me.figure,
          get place() {
            return me.place;
          },
          get drawn() {
            return me.drawn;
          },
          get ground() {
            return me.ground;
          },
          moving: true,
          steer: (dx, dy) => me.steer(dx, dy),
          step: (dt) => me.step(dt),
          tap: () => false,
          halt: () => me.halt(),
          put: () => {},
          view: (half) => me.view(half),
          draw: () => {},
        });
        const canvas = { width: 0, height: 0, style: { transform: "" } };
        const at = me.place;
        S.visiting = null;
        setZoom(0);
        setCamera(canvas, { x: at.x - 100_000, y: at.y - 100_000, w: 200_000, h: 200_000 }, true);
        resize();
        holdView(true);
        const clear = { x0: inset.left, x1: w - inset.right, y0: inset.top, y1: h - inset.bottom };
        for (let k = 0; k < 360; k++) {
          // As the page's frame: the view eased on, you steered and moved (`stepInput`), then the view goes with you.
          tick(() => {
            me.steer(way.dx, way.dy);
            me.step(1 / 60);
          });
          if (k < 180) continue;
          const p = toPage(me.drawn.x, me.drawn.y);
          const near = Math.min(
            (p.x - clear.x0) / (clear.x1 - clear.x0),
            (clear.x1 - p.x) / (clear.x1 - clear.x0),
            (p.y - clear.y0) / (clear.y1 - clear.y0),
            (clear.y1 - p.y) / (clear.y1 - clear.y0),
          );
          const key = `${w}x${h} ${way.name}`;
          worst[key] = Math.min(worst[key] ?? 1, near);
        }
      }
    Object.assign(window, { innerWidth: 1440, innerHeight: 900, devicePixelRatio: 1 });
    Object.assign(inset, { top: 0, bottom: 0, left: 0, right: 0 });
    drivenRoad.step = ROAD_STEP;
    if (process.env.DBG) console.log(worst);
    // Within a pixel of a third, whichever way it heads and whichever way up the phone is.
    for (const [key, near] of Object.entries(worst)) expect([key, near > 1 / 3 - 0.01]).toEqual([key, true]);
  });
});
