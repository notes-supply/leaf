import { beforeAll, expect, test } from "bun:test";

import { addOutpost, create } from "@sequoia-leaf/factory";
import { bareLand } from "@sequoia-leaf/factory/test/land.ts";
import { must } from "@sequoia-leaf/kit/util.ts";

import { activeYard } from "./active.ts";

// Only drawing is inert. Use the page's actual art, figure, camera and yard changes.
const ink: () => unknown = new Proxy(() => ink, { get: (_, k) => (k === "data" ? [] : ink), set: () => true });
Object.defineProperties(globalThis, {
  document: {
    value: Object.assign(new EventTarget(), { createElement: () => ({ getContext: () => ink }) }),
    configurable: true,
  },
  innerWidth: { value: 1440, configurable: true },
  innerHeight: { value: 900, configurable: true },
  Image: { value: class extends EventTarget {}, configurable: true },
  HTMLImageElement: { value: class extends EventTarget {}, configurable: true },
});
const { S, handSession } = await import("../state.ts");
const { bindArt, buildOn } = await import("./building.ts");
const { bindYardView, bindYardPlace } = await import("./view.ts");
const { yardArt } = await import("../art/index.ts");
const { rings } = await import("../fx.ts");
const { artOf } = await import("../stills/land-art.ts");
const { place, worldBox } = await import("../view/camera.ts");
const { siteGateOf } = await import("../figure/gate.ts");
const { youAt, doorOf } = await import("../figure/you.ts");
const { setCamera, resize, takeTo, ease, pan, zoom, keepView, following, zooming, track, inView, holdView } =
  await import("../camera.ts");

const post = 42;
const farm = { ...bareLand(32, 24, [], [8, 14]), id: "home" };
const mine = { ...bareLand(48, 36, [], [26, 8]), id: "post" };
const home = create({ seed: 3, tier: 7, land: farm });
addOutpost(home, mine, post);
const art = yardArt(farm, must(artOf(farm, Infinity), "land"));
const sites = [
  { x: 128, y: 205, w: 32, h: 24, gate: { x: 141, y: 229 } },
  { x: 1600, y: 1800, w: 48, h: 36, gate: { x: 1648, y: 1817 } },
] as const;
beforeAll(() => {
  Object.defineProperty(globalThis, "window", {
    value: { innerWidth: 1440, innerHeight: 900, devicePixelRatio: 1 },
    configurable: true,
  });
  S.world = home;
  bindArt(art);
  bindYardPlace(() => sites[S.site === null ? 0 : 1]);
  setCamera({ width: 1, height: 1, style: { transform: "" } }, worldBox, true);
  bindYardView(
    { name: "Test", id: "t" },
    art,
    () => 0,
    resize,
    () => {},
  );
});

function frames() {
  for (let i = 0; i < 132; i++) {
    track(1 / 60);
    ease(1 / 60);
  }
}
function snapshot() {
  frames();
  const door = doorOf(S.world.land);
  // Every page field, including future additions. Compare the chosen land rather than
  // traversing the entire simulation, which never changes ownership during a switch.
  const page = structuredClone({ ...S, home: S.home.land.id, world: S.world.land.id });
  const position = {
    page,
    rings: [...rings],
    ground: art.ground.land.id,
    sited: art.sited.land.id,
    gate: siteGateOf(S.world.land),
    place: { ...place },
    figure: youAt(false),
    follow: following(),
    zooming: zooming(),
    visible: inView(door.x, door.y),
  };
  // Exercise the real camera's clamps, including its negative corner relative to this site.
  pan(1e8, 1e8);
  const start = { ...S.cam };
  pan(-2e8, -2e8);
  return { ...position, start, end: { ...S.cam } };
}
test("Build here and Home give the same view as opening on that yard", async () => {
  const freshHome = snapshot();
  must(artOf(mine, Infinity), "post ready");
  activeYard.enter(post);
  setCamera({ width: 1, height: 1, style: { transform: "" } }, worldBox, true);
  const freshPost = snapshot();
  expect(freshPost.start).not.toEqual(freshHome.start);
  expect(freshPost.gate).toEqual([48, 17]);
  expect(freshHome.visible && freshPost.visible).toBe(true);
  activeYard.enter(null);
  async function switchTo(site: number | null, want: ReturnType<typeof snapshot>) {
    const previousHand = handSession();
    S.hand = { is: "remove", aim: null };
    S.hover = { x: 2, y: 3 };
    S.brought = { tile: 17, at: 0, card: true };
    S.felling.set(7, 3);
    rings.push({ x: 8, y: 8, life: 0, ttl: 3, r: 10, col: "red", flat: false });
    S.design = 4;
    S.nudge = { x: 4, y: 7, tool: null, id: "tip", text: "", lasting: true };
    const restore = keepView();
    zoom(1, 40, 50);
    await buildOn(site);
    restore();
    expect(previousHand.closed).toBe(true);
    expect(snapshot()).toEqual(want);
  }
  await switchTo(post, freshPost);
  await switchTo(null, freshHome);
});

const actions = ["Go", "Build here", "Home", "Back to town"] as const;
type Action = (typeof actions)[number];
// Each row starts mid-ride at home. A second Go redirects that ride.
// Once Back has been pressed, the door is closing and takes no more destinations.
const outcomes = [
  ["home riding", "post building", "home building", "town"],
  ["post riding", "post building", "home building", "town"],
  ["home riding", "post building", "home building", "town"],
  ["town", "town", "town", "town"],
];
const far = () => ({ x: (800 - place.x) * 16, y: (900 - place.y) * 16 });
async function press(action: Action) {
  switch (action) {
    case "Go":
      return takeTo(0, far, "ride");
    case "Home":
      return buildOn(null);
    case "Build here":
      return buildOn(post);
    case "Back to town":
      return activeYard.depart();
  }
}

for (const [i, a] of actions.entries())
  for (const [j, b] of actions.entries()) {
    test(`on the road, ${a} then ${b}`, async () => {
      activeYard.enter(null);
      await press("Go");
      frames();
      await press(a);
      frames();
      await press(b);
      frames();
      const at = S.site === null ? "home" : "post";
      const door = doorOf(S.world.land);
      const riding = inView(far().x, far().y);
      if (!activeYard.leaving) {
        expect(inView(door.x, door.y)).toBe(!riding);
        expect(following()).toBe(!riding);
      }
      expect(activeYard.leaving ? "town" : at + (riding ? " riding" : " building")).toBe(
        must(outcomes[i]?.[j], "outcome"),
      );
    });
  }

for (const after of ["Home", "Go", "Back to town"] as const)
  test(`${after} supersedes a pending Build here`, async () => {
    activeYard.enter(null);
    const pending = buildOn(post);
    await press(after);
    await pending;
    expect(S.site).toBeNull();
  });

test("Space takes the camera back from a ride already at walking zoom", async () => {
  activeYard.enter(null);
  await press("Go");
  frames();
  expect(inView(far().x, far().y)).toBe(true);
  holdView(true);
  frames();
  expect(following()).toBe(true);
  const door = doorOf(S.world.land);
  expect(inView(door.x, door.y)).toBe(true);
  expect(inView(far().x, far().y)).toBe(false);
});
