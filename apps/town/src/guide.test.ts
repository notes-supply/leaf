import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import type { Ctx } from "@sequoia-leaf/core";
import { aPage, Part, standin } from "@sequoia-leaf/kit/standin.ts";
import { TOWN, type Town } from "@sequoia-leaf/town";

import { hooks, show } from "./game.ts";
import {
  closeGuide,
  flushQueuedGuide,
  GUIDE_STEPS,
  guideActive,
  guideKey,
  guideSeen,
  guideStep,
  initGuide,
  isNewPlayer,
  markGuideSeen,
  maybeStartGuide,
  type NewPlayerView,
  openGuide,
  queueGuide,
  shouldAutoShowGuide,
  stepGuide,
} from "./guide.ts";

const NOW = Date.UTC(2026, 10, 30, 12);

const ctx = (postcards: Ctx["postcards"] = {}): Ctx => ({
  now: NOW,
  player: { id: "player-new", guest: false },
  seed: 3,
  room: 0,
  awards: [],
  postcards,
});

/** A brand-new player's town view as Leaf returns it on their very first visit. */
const freshView = (mutate?: (town: Town) => void, postcards: Ctx["postcards"] = {}): NewPlayerView => {
  const c = ctx(postcards);
  const town = TOWN.create(c);
  mutate?.(town);
  return TOWN.view(town, c);
};

/** Finds a button inside `#guide` by its `data-guide` attribute. */
const guideButton = (root: Part, role: string): Part | null =>
  root.querySelectorAll("button").find((b) => b.getAttribute("data-guide") === role) ?? null;

/** A 2D canvas pen stand-in whose `getImageData` returns blank RGBA pixels for icon outlining. */
const blankPen: object = new Proxy(
  {},
  {
    get: (_, name) =>
      name === "getImageData"
        ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) })
        : () => undefined,
    set: () => true,
  },
);

/** Sets up a minimal stand-in DOM page with `#guide` and browser storage for guide interaction tests. */
function mountGuide(): { root: Part; done: () => void } {
  const page = aPage();
  const s = standin({});
  const root = new Part("section");
  root.setAttribute("id", "guide");
  root.hidden = true;
  page.body.appendChild(root);
  Object.assign(globalThis.document, {
    createElement: (tag: string): Part => {
      const node = new Part(tag);
      if (tag === "canvas") Object.assign(node, { width: 1, height: 1, getContext: () => blankPen });
      return node;
    },
    getElementById: (id: string): Part | null => (id === "guide" ? root : null),
  });
  const prevNode = globalThis.Node;
  Object.defineProperty(globalThis, "Node", { value: Part, configurable: true });
  return {
    root,
    done: () => {
      closeGuide(true);
      s.done();
      page.done();
      if (prevNode === undefined) Reflect.deleteProperty(globalThis, "Node");
      else Object.defineProperty(globalThis, "Node", { value: prevNode, configurable: true });
    },
  };
}

describe("Guild Town guide copy and eligibility", () => {
  let clean: (() => void) | null = null;

  beforeEach(() => {
    const s = standin({});
    clean = () => s.done();
  });

  afterEach(() => {
    clean?.();
    clean = null;
  });

  test("covers all five main stops in Guild Town without em or en dashes", () => {
    expect(GUIDE_STEPS.map((s) => s.place)).toEqual(["works", "table", "grove", "treasury", "quests"]);
    for (const step of GUIDE_STEPS) {
      expect(step.title).not.toMatch(/[\u2014\u2013]/);
      expect(step.text).not.toMatch(/[\u2014\u2013]/);
    }
  });

  test("auto-shows on a brand-new player's first visit, and keys seen state per player id", () => {
    const view = freshView();
    expect(isNewPlayer(view)).toBe(true);
    expect(shouldAutoShowGuide(view, "player-a")).toBe(true);
    expect(shouldAutoShowGuide(view, "")).toBe(false);
    expect(guideSeen("")).toBe(false);

    markGuideSeen("player-a");
    expect(guideSeen("player-a")).toBe(true);
    expect(guideKey("player-a")).toBe("town.guide.v1.player-a");
    expect(shouldAutoShowGuide(view, "player-a")).toBe(false);
    // Another player sharing the same browser still gets the guide on their first visit.
    expect(shouldAutoShowGuide(view, "player-b")).toBe(true);
  });

  test("does not auto-show for existing players with prior visits, activity, a Works yard or Raid history", () => {
    expect(
      isNewPlayer(
        freshView((t) => {
          t.seenAt = NOW - 60_000;
        }),
      ),
    ).toBe(false);
    expect(
      isNewPlayer(
        freshView((t) => {
          t.welcomedDay = Math.floor(NOW / 86_400_000);
        }),
      ),
    ).toBe(false);
    expect(
      isNewPlayer(
        freshView((t) => {
          t.cursor = 42;
        }),
      ),
    ).toBe(false);
    expect(
      isNewPlayer(
        freshView((t) => {
          t.sightings = 1;
        }),
      ),
    ).toBe(false);
    expect(
      isNewPlayer(
        freshView((t) => {
          t.chestDay = 20_000;
        }),
      ),
    ).toBe(false);
    expect(
      isNewPlayer(
        freshView((t) => {
          t.camp.first = "cat";
        }),
      ),
    ).toBe(false);
    expect(
      isNewPlayer(
        freshView((t) => {
          t.camp.greeted = 1;
        }),
      ),
    ).toBe(false);
    expect(
      isNewPlayer(
        freshView((t) => {
          t.camp.earned.push("first-visitor");
        }),
      ),
    ).toBe(false);
    expect(isNewPlayer(freshView(undefined, { works: { waiting: "Your yard is running.", till: 0 } }))).toBe(false);
    expect(isNewPlayer(freshView(undefined, { raid: { waiting: "Your party is ready.", till: 0 } }))).toBe(false);
  });
});

describe("Guild Town guide tour flow", () => {
  let env: { root: Part; done: () => void } | null = null;

  const mounted = (): Part => {
    if (!env) throw new Error("guide not mounted");
    return env.root;
  };

  beforeEach(() => {
    env = mountGuide();
  });

  afterEach(() => {
    env?.done();
    env = null;
  });

  test("opens on first visit, steps forward and back through every stop, then finishes and stays closed", () => {
    const root = mounted();
    const view = freshView();
    expect(maybeStartGuide(view, "player-new")).toBe(true);
    expect(guideActive()).toBe(true);
    expect(root.hidden).toBe(false);
    expect(guideStep()?.id).toBe("works");
    expect(show.guide?.place).toBe("works");
    expect(guideButton(root, "back")).toBeNull();

    guideButton(root, "next")?.dispatchEvent(new Event("click"));
    expect(guideStep()?.id).toBe("raid");
    expect(show.guide?.place).toBe("table");
    expect(guideButton(root, "back")).not.toBeNull();

    guideButton(root, "back")?.dispatchEvent(new Event("click"));
    expect(guideStep()?.id).toBe("works");

    for (let i = 0; i < GUIDE_STEPS.length - 1; i++) stepGuide(1);
    expect(guideStep()?.id).toBe("square");
    expect(guideButton(root, "next")?.textContent).toBe("Done");

    guideButton(root, "next")?.dispatchEvent(new Event("click"));
    expect(guideActive()).toBe(false);
    expect(root.hidden).toBe(true);
    expect(show.guide).toBeNull();
    expect(guideSeen("player-new")).toBe(true);
    expect(maybeStartGuide(view, "player-new")).toBe(false);
  });

  test("does not auto-open for existing players, but stays reopenable from Settings", () => {
    const root = mounted();
    const existing = freshView((t) => {
      t.seenAt = NOW - 86_400_000;
    });
    expect(maybeStartGuide(existing, "player-old")).toBe(false);
    expect(guideActive()).toBe(false);
    expect(root.hidden).toBe(true);

    // Settings -> Guide -> Tour town can still open it on demand.
    openGuide();
    expect(guideActive()).toBe(true);
    expect(root.hidden).toBe(false);
    expect(guideStep()?.id).toBe("works");

    // Queueing from another area opens the guide once town is back on stage.
    closeGuide(true);
    queueGuide();
    expect(guideActive()).toBe(false);
    flushQueuedGuide();
    expect(guideActive()).toBe(true);
    expect(guideStep()?.id).toBe("works");
  });

  test("can be skipped at any step and closes cleanly when another panel opens", () => {
    const root = mounted();
    expect(maybeStartGuide(freshView(), "player-skip")).toBe(true);
    stepGuide(1);
    expect(guideStep()?.id).toBe("raid");

    guideButton(root, "skip")?.dispatchEvent(new Event("click"));
    expect(guideActive()).toBe(false);
    expect(root.hidden).toBe(true);
    expect(show.guide).toBeNull();
    expect(guideSeen("player-skip")).toBe(true);
    expect(maybeStartGuide(freshView(), "player-skip")).toBe(false);

    // Reopening after skipping works, and `hooks.closeGuide` shuts it cleanly.
    initGuide();
    openGuide("player-skip");
    expect(guideActive()).toBe(true);
    hooks.closeGuide();
    expect(guideActive()).toBe(false);
    expect(root.hidden).toBe(true);
  });
});
