/**
 * Coming out of a yard drawn before its country (`come-out.ts`, the figure's side): you are the figure
 * out of your gate where you stood, the view keeping hold of you, nothing moving on the screen; and the
 * opening's wiring (`openPlace`): a page opened at home draws its yard first and waits for its country.
 */
import { afterAll, describe, expect, test } from "bun:test";

import { COUNTRY_SEED, partPath } from "@sequoia-leaf/country";
import { create, LAND } from "@sequoia-leaf/factory";
import { baseBytes, type PlanBase, workedWaters } from "@sequoia-leaf/land";

// A page's canvases, which a test has none of: each a size, drawing nothing. The window after the modules load.
const pixels = (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
const context = new Proxy(
  {},
  {
    get: (_, k) =>
      k === "createImageData"
        ? pixels
        : k === "getImageData"
          ? (_x: number, _y: number, w: number, h: number) => pixels(w, h)
          : () => undefined,
    set: () => true,
  },
);
const canvas = () => ({ width: 0, height: 0, style: { transform: "" }, getContext: () => context });
/** An element of the page: a canvas's size and drawing, its words, and whether it is on the page. */
interface Element extends ReturnType<typeof canvas> {
  className: string;
  id: string;
  textContent: string;
  on: boolean;
  remove: () => void;
  setAttribute: (k: string, v: string) => void;
}
/** What the page put on itself, in turn. */
const put: Element[] = [];
const element = (): Element => {
  const e: Element = {
    ...canvas(),
    className: "",
    id: "",
    textContent: "",
    on: false,
    remove: () => void (e.on = false),
    setAttribute: (k, v) => void (k === "id" && (e.id = v)),
  };
  return e;
};
const body = {
  appendChild: (e: Element): Element => {
    e.on = true;
    put.push(e);
    return e;
  },
};
/** The words of what is on the page. */
const onPage = (): string[] => put.filter((e) => e.on).map((e) => e.textContent);
Object.defineProperty(globalThis, "document", {
  value: { createElement: element, body, baseURI: "http://leaf.test/play/works/" },
  configurable: true,
});
// A skin asked for that never comes (the figure stays the one that stands for you); a sheet drawn is a canvas, not one of these.
class Picture {
  addEventListener(): void {}
}
Object.defineProperty(globalThis, "Image", { value: Picture, configurable: true });
Object.defineProperty(globalThis, "HTMLImageElement", { value: Picture, configurable: true });
const { openArt } = await import("./art/index.ts");
const { sitedGround } = await import("./art/sited.ts");
const { pan, resize, setCamera, track } = await import("./camera.ts");
const { openPlace, waysOut } = await import("./come-out.ts");
const { COMING, waiting } = await import("./coming.ts");
const { openCountryside } = await import("./countryside.ts");
const { out } = await import("./figure/out.ts");
const { placeYou, you, youAt } = await import("./figure/you.ts");
const { runAt } = await import("./origin.ts");
const { S } = await import("./state.ts");
const { scope } = await import("@sequoia-leaf/kit/scope.ts");
const { start } = await import("@sequoia-leaf/kit/live.ts");
const { HELLO, standin, TESTER, until } = await import("@sequoia-leaf/kit/standin.ts");
const { standsOn } = await import("./site.ts");
const { wander } = await import("./wander.ts");
Object.defineProperty(globalThis, "window", {
  value: { innerWidth: 412, innerHeight: 915, devicePixelRatio: 2.625 },
  configurable: true,
});
afterAll(() => {
  Reflect.deleteProperty(globalThis, "window");
  Reflect.deleteProperty(globalThis, "document");
  Reflect.deleteProperty(globalThis, "HTMLImageElement");
  Reflect.deleteProperty(globalThis, "Image");
});

const BASE: PlanBase = {
  towns: [{ id: 0, x: 32768, y: 32768, kind: "metropolis", ground: 500, home: 2500, square: [12, 8] }],
  roads: [],
};
const SITE = {
  kind: "home",
  town: 0,
  box: { x: 32_960, y: 32_960, w: LAND.w, h: LAND.h },
  gate: { x: 32_970, y: 32_960 },
  owner: "Me",
} as const;
const PARTS: Record<string, Uint8Array<ArrayBuffer>> = {
  [partPath("waters")]: workedWaters(COUNTRY_SEED),
  [partPath("base")]: baseBytes(BASE),
};

/** Leaf as the page sees it: the waters and the base, and none of anything else. */
const net = {
  get: (p: string) => Promise.resolve(PARTS[p] ? new Response(PARTS[p]) : new Response(null, { status: 404 })),
  after: (_ms: number, fn: () => void) => queueMicrotask(fn),
};

/** Leaf on the kit's stand-in network: hello with the country open, the member, the waters and the base, and none of anything else. */
const LEAF = {
  "GET /v1/game/hello": { ...HELLO, body: { ...HELLO.body, country: true } },
  "GET /v1/game/me": { status: 200, body: TESTER },
  ...Object.fromEntries(Object.entries(PARTS).map(([path, bytes]) => [`GET ${path}`, () => new Response(bytes)])),
};

/** The page's own asks outside Leaf (the land workers' script, warmed): what it asked for, answered with nothing. */
function warmed(): string[] {
  const asked: string[] = [];
  Object.defineProperty(globalThis, "fetch", {
    value: (url: URL) => {
      asked.push(String(url));
      return Promise.resolve(new Response(null, { status: 404 }));
    },
    configurable: true,
  });
  return asked;
}

/** Frames of the view going with you, a sixtieth of a second each. */
function frames(n: number): void {
  for (let k = 0; k < n; k++) track(1 / 60);
}

describe("coming out of a yard drawn before its country", () => {
  test("you are the figure out of your gate where you stood, and the view keeps hold of you: nothing moves on the screen", async () => {
    S.world = create({ seed: 6, tier: 5, land: LAND });
    runAt({ x: SITE.box.x * 16, y: SITE.box.y * 16 });
    const sited = { site: SITE, ground: sitedGround(null, LAND) };
    const held = scope();
    const art = await openArt(LAND, held);
    const alone = art.ground;
    art.ground = sited.ground;
    // You in the yard, the view gone with you a while, then dragged a little way off you: where the player left it.
    const was = { x: 200, y: 300 };
    placeYou(was);
    setCamera(canvas(), { x: 0, y: 0, w: 65_536 * 16, h: 65_536 * 16 }, false, true);
    resize();
    frames(120);
    pan(40, 30);
    frames(10);
    const view = { x: S.cam.x, y: S.cam.y, z: S.view.z };
    const yard = you();
    const country = await openCountryside(LAND, net, false, sited);
    if (country === null) throw new Error("the country did not open");
    waysOut(sited, { id: "7e570000-0000-4000-8000-000000000001", name: "Me" }, art, held, alone).out(country);
    // Out: another figure, the one out of the gate, where you stood; the view where it was, and still there after.
    expect([out() !== null, you() !== yard, youAt(false)]).toEqual([true, true, was]);
    expect({ x: S.cam.x, y: S.cam.y, z: S.view.z }).toEqual(view);
    frames(60);
    expect({ x: S.cam.x, y: S.cam.y, z: S.view.z }).toEqual(view);
    held.close();
  });
});

describe("where the page opens (`openPlace`)", () => {
  test("opened at home: the yard drawn first on its site, the land workers' script asked for beside it, the country waited for with nothing put over the page", async () => {
    const fetched = warmed();
    const leaf = standin(LEAF);
    await start();
    S.world = create({ seed: 6, tier: 5, land: { ...LAND, id: "a-yard-land" } });
    standsOn(Promise.resolve(SITE));
    const held = scope();
    const art = await openArt(S.world.land, held);
    const placed = await openPlace(art, { id: TESTER.player.id, name: "Me" }, held);
    expect([placed.sited?.site, placed.country, waiting(), onPage(), fetched]).toEqual([
      SITE,
      null,
      true,
      [],
      ["http://leaf.test/play/works/land.worker.js"],
    ]);
    held.close();
    leaf.done();
  });

  test("opened with no yard here: the country waited for, the page saying it is coming meanwhile, never blank; the words gone once it is in", async () => {
    const fetched = warmed();
    const leaf = standin(LEAF);
    await start();
    S.world = create({ seed: 6, tier: 5, land: { ...LAND, id: "a-yard-land" } });
    wander.yardless = true;
    const held = scope();
    const art = await openArt(S.world.land, held);
    const opening = openPlace(art, { id: TESTER.player.id, name: "Me" }, held);
    await until(() => onPage().length > 0, "the page saying the country is coming");
    expect(onPage()).toEqual([COMING]);
    const placed = await opening;
    expect([placed.sited, placed.country === null, onPage(), fetched]).toEqual([null, false, [], []]);
    wander.yardless = false;
    held.close();
    leaf.done();
  });
});
