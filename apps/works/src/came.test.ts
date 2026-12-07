/**
 * Coming to build in another yard of yours (`came.ts`): the power plaque's name and its numbers are the
 * yard come to in the frame you come to build in it, never the yard left's until the next refresh.
 */
import { afterEach, describe, expect, test } from "bun:test";

import {
  addOutpost,
  ALL_KINDS,
  create,
  KIND_INFO,
  kindName,
  play,
  power,
  refusal,
  type Yard,
} from "@sequoia-leaf/factory";
import { aPage, Part } from "@sequoia-leaf/kit/standin.ts";

import { act } from "../test/fake-leaf.ts";
import { cameToBuild } from "./came.ts";
import { S } from "./state.ts";
import { powerPlaque } from "./ui/hud.ts";

/** The outpost's site. */
const SITE = 53_001;

/** A drawing that keeps nothing. */
const blank: unknown = new Proxy({}, { get: () => () => blank, set: () => true });

/** A home whose pieces draw power, with an outpost on site `SITE` that has none. */
function homeAndOutpost(): Yard {
  const home = create({ seed: 5, tier: 6 });
  const k = ALL_KINDS.find((n) => (KIND_INFO[n]?.draw ?? 0) > 0 && (home.open.kinds[n] ?? 0) > 0);
  if (k === undefined) throw new Error("nothing open that draws power");
  const [dx, dz] = home.land.depot;
  // The first free tile in rings round the depot, where its power reaches.
  const spots = [...Array(9).keys()].flatMap((r) =>
    [...Array(2 * r + 7).keys()].map((n) => [dx - r - 3 + n, dz + r + 3] as const),
  );
  const spot = spots.find(([x, y]) => refusal(home, k, x, y, Infinity) === null);
  if (spot === undefined) throw new Error("no room for a piece that draws power");
  const done = play(home, {
    ...act({ do: "build", kind: kindName(k), x: spot[0], y: spot[1], dir: 0 }),
    tick: home.tick,
    id: "drawing",
  });
  if ("refused" in done) throw new Error(done.why);
  addOutpost(home, create({ seed: 4 }).land, SITE);
  return home;
}

const page: { done: () => void } = { done: () => {} };
afterEach(() => {
  page.done();
  Reflect.deleteProperty(globalThis, "MutationObserver");
  S.world = create({ seed: 1 });
});

describe("coming to build in another yard of yours", () => {
  test("the power plaque's name and numbers are the yard come to in the same frame", () => {
    const stood = aPage();
    page.done = stood.done;
    // What a tip watches its words with, which the stand-in page has not.
    Object.defineProperty(globalThis, "MutationObserver", {
      value: class {
        observe(): void {}
        disconnect(): void {}
      },
      configurable: true,
    });
    const host = new Part("button");
    Object.assign(document, {
      getElementById: (id: string) => (id === "power" ? host : null),
      createElement: (tag: string) =>
        tag === "canvas"
          ? Object.assign(new Part(tag), { width: 0, height: 0, getContext: () => blank })
          : new Part(tag),
    });
    const home = homeAndOutpost();
    S.world = home;
    // Put up, and drawn by the page's refresh.
    powerPlaque()();
    const shown = (): string => host.getAttribute("aria-label") ?? "";
    expect(power(home).demand).toBeGreaterThan(0);
    expect(shown()).toBe(`Power ${power(home).demand} / ${power(home).supply}`);
    // You come to rest in the outpost: the yard you build in changes, and the plaque with it.
    S.site = SITE;
    cameToBuild();
    expect(shown()).toBe(`Power 0 / ${power(S.world).supply}`);
  });
});
