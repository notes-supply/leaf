import { afterEach, describe, expect, test } from "bun:test";

import { MIRRORS_KEY, mirrorsOn, readMirrors, resetMirrors } from "./mirrors.ts";
import { MemoryStore, type Standin, standin } from "./standin.ts";

let world: Standin | null = null;
afterEach(() => {
  resetMirrors();
  world?.done();
  world = null;
});

describe("GPU picture mirrors switch", () => {
  test("is off by default when neither query flag nor stored choice is set", () => {
    world = standin({}, { href: "https://leaf.example/play/town/" });
    expect(mirrorsOn()).toBe(false);
    expect(world.store.getItem(MIRRORS_KEY)).toBeNull();
  });

  test("turns on with ?mirrors=1, stays on across reloads, and forgets with ?mirrors=0", () => {
    const store = new MemoryStore();
    world = standin({}, { href: "https://leaf.example/play/town/?mirrors=1", store });
    expect(readMirrors()).toBe(true);
    expect(mirrorsOn()).toBe(true);
    expect(store.getItem(MIRRORS_KEY)).toBe("1");

    world.done();
    resetMirrors();
    world = standin({}, { href: "https://leaf.example/play/battler/", store });
    expect(mirrorsOn()).toBe(true);

    world.done();
    resetMirrors();
    world = standin({}, { href: "https://leaf.example/play/town/?mirrors=0", store });
    expect(readMirrors()).toBe(false);
    expect(mirrorsOn()).toBe(false);
    expect(store.getItem(MIRRORS_KEY)).toBeNull();

    world.done();
    resetMirrors();
    world = standin({}, { href: "https://leaf.example/play/town/", store });
    expect(mirrorsOn()).toBe(false);
  });

  test("ignores unknown query values without enabling or clobbering a stored choice", () => {
    const store = new MemoryStore();
    world = standin({}, { href: "https://leaf.example/play/town/?mirrors=yes", store });
    expect(readMirrors()).toBe(false);
    expect(store.getItem(MIRRORS_KEY)).toBeNull();

    store.setItem(MIRRORS_KEY, "1");
    resetMirrors();
    expect(readMirrors()).toBe(true);
    expect(store.getItem(MIRRORS_KEY)).toBe("1");
  });
});
