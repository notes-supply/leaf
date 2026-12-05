import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import type { Ctx } from "@sequoia-leaf/core";
import { bindDialog, dialog, dialogOpen } from "@sequoia-leaf/kit/dialog.ts";
import { noKeysHeld } from "@sequoia-leaf/kit/keys.ts";
import { aPage, Part, standin } from "@sequoia-leaf/kit/standin.ts";
import { TOWN, type Town, type TownView } from "@sequoia-leaf/town";
import { place } from "@sequoia-leaf/town/map/map.ts";

import { G, hooks, show } from "./game.ts";
import {
  closeGuide,
  flushQueuedGuide,
  GUIDE_STEPS,
  guideActive,
  guideKey,
  guideSeen,
  guideStep,
  initGuide,
  markGuideSeen,
  maybeStartGuide,
  openGuide,
  queueGuide,
  setHeadingAway,
  shouldAutoShowGuide,
  stepGuide,
} from "./guide.ts";

const NOW = Date.UTC(2026, 10, 30, 12);
const DAY = 86_400_000;

const ctx = (now = NOW): Ctx => ({
  now,
  player: { id: "player-new", guest: false },
  seed: 3,
  room: 0,
  awards: [],
  postcards: {},
});

/** A brand-new player's town view as Leaf returns it on their very first visit. */
const freshView = (now = NOW): TownView => {
  const c = ctx(now);
  return TOWN.view(TOWN.create(c), c);
};

/** Applies the server's `welcome` command once, returning the persisted town state for later visits. */
function welcomedTown(at = NOW): Town {
  const c = ctx(at);
  const res = TOWN.apply(TOWN.create(c), { do: "welcome", cursor: null }, c);
  if ("refused" in res) throw new Error(`welcome refused: ${res.refused}`);
  return res.state;
}

/** Finds a button inside `#guide` by its `data-guide` attribute. */
const guideButton = (root: Part, role: string): Part | null =>
  root.querySelectorAll("button").find((b) => b.getAttribute("data-guide") === role) ?? null;

/** Dispatches a keydown event on `win` and reports whether the dialog layer prevented or stopped it. */
function pressKey(
  win: EventTarget,
  key: string,
  target: EventTarget | null = null,
): { prevented: boolean; stopped: boolean } {
  let stopped = false;
  const e = Object.assign(new Event("keydown", { cancelable: true }), {
    key,
    code: key,
    repeat: false,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    stopImmediatePropagation() {
      stopped = true;
    },
  });
  if (target) Object.defineProperty(e, "target", { value: target, configurable: true });
  win.dispatchEvent(e);
  return { prevented: e.defaultPrevented, stopped };
}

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

/** Sets up a stand-in DOM page with `#guide` and browser storage for guide interaction tests. */
function mountGuide(search = ""): { root: Part; win: EventTarget; done: () => void } {
  const page = aPage();
  const s = standin({});
  const win = new EventTarget();
  const unbind = bindDialog(win);
  const root = new Part("section");
  root.setAttribute("id", "guide");
  root.hidden = true;
  page.body.appendChild(root);
  Object.assign(globalThis.document, {
    documentElement: new Part("html"),
    createElement: (tag: string): Part => {
      const node = new Part(tag);
      if (tag === "canvas") Object.assign(node, { width: 1, height: 1, getContext: () => blankPen });
      if (tag === "button") Object.assign(node, { tabIndex: 0 });
      return node;
    },
    getElementById: (id: string): Part | null => (id === "guide" ? root : null),
  });
  const prevNode = globalThis.Node;
  const prevLoc = globalThis.location;
  Object.defineProperty(globalThis, "Node", { value: Part, configurable: true });
  Object.defineProperty(globalThis, "location", { value: { search }, configurable: true });
  G.where = "town";
  initGuide();
  return {
    root,
    win,
    done: () => {
      closeGuide(true);
      unbind();
      initGuide();
      G.where = "town";
      s.done();
      page.done();
      if (prevNode === undefined) Reflect.deleteProperty(globalThis, "Node");
      else Object.defineProperty(globalThis, "Node", { value: prevNode, configurable: true });
      if (prevLoc === undefined) Reflect.deleteProperty(globalThis, "location");
      else Object.defineProperty(globalThis, "location", { value: prevLoc, configurable: true });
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

  test("The Little Raid's stop and its button's tip say where it is and how to get back to it", () => {
    expect(GUIDE_STEPS.find((s) => s.place === "table")?.text).toEndWith(
      "To come back later, walk east to the stump. You can also tap its button on the bar at the bottom. That button shows a round board with a red piece.",
    );
    expect(place("table").about).toBe("Sequoia's auto-battler. It is on the great stump in the east.");
  });

  test("auto-shows on a player's first town arrival, and keys seen state per player id", () => {
    const view = freshView();
    expect(view.arrival.first).toBe(true);
    expect(shouldAutoShowGuide(view, "player-a")).toBe(true);
    expect(shouldAutoShowGuide(view, "")).toBe(false);
    expect(guideSeen("")).toBe(false);

    markGuideSeen("player-a");
    expect(guideSeen("player-a")).toBe(true);
    expect(guideKey("player-a")).toBe("town.guide.v1.player-a");
    expect(shouldAutoShowGuide(view, "player-a")).toBe(false);
    // Another player sharing the same browser still gets the guide on their first arrival.
    expect(shouldAutoShowGuide(view, "player-b")).toBe(true);
  });

  test("never auto-shows after a player's first server-recorded town arrival, including on later days", () => {
    const visited = welcomedTown(NOW);
    const sameDay = TOWN.view(visited, ctx(NOW + 60_000));
    const nextDay = TOWN.view(visited, ctx(NOW + DAY));
    expect([sameDay.arrival.first, sameDay.arrival.newDay]).toEqual([false, false]);
    expect([nextDay.arrival.first, nextDay.arrival.newDay]).toEqual([false, true]);
    expect(shouldAutoShowGuide(sameDay, "returning-player")).toBe(false);
    expect(shouldAutoShowGuide(nextDay, "returning-player")).toBe(false);
  });
});

describe("Guild Town guide tour flow, navigation and dialogs", () => {
  let env: { root: Part; win: EventTarget; done: () => void } | null = null;

  const mounted = (): { root: Part; win: EventTarget } => {
    if (!env) throw new Error("guide not mounted");
    return { root: env.root, win: env.win };
  };

  beforeEach(() => {
    env = mountGuide();
  });

  afterEach(() => {
    env?.done();
    env = null;
  });

  test("opens on first arrival, steps forward and back through every stop, then finishes and unregisters its layer", () => {
    const { root } = mounted();
    const view = freshView();
    expect(maybeStartGuide(view, "player-new")).toBe(true);
    expect(guideActive()).toBe(true);
    expect(dialogOpen()).toBe(true);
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
    expect(dialogOpen()).toBe(false);
    expect(root.hidden).toBe(true);
    expect(show.guide).toBeNull();
    expect(guideSeen("player-new")).toBe(true);
    expect(maybeStartGuide(view, "player-new")).toBe(false);
  });

  test("does not start when heading to a camp link or pending navigation, and disposes when leaving town", () => {
    // 1. `?camp=` link in the URL: does not auto-start and does not mark seen.
    env?.done();
    env = mountGuide("?camp=alice");
    const campEnv = mounted();
    expect(maybeStartGuide(freshView(), "player-link")).toBe(false);
    expect(guideActive()).toBe(false);
    expect(dialogOpen()).toBe(false);
    expect(campEnv.root.hidden).toBe(true);
    expect(guideSeen("player-link")).toBe(false);

    // 2. Pending camp navigation (`setHeadingAway(true)`) blocks start and disposes an active guide.
    env?.done();
    env = mountGuide();
    const { root } = mounted();
    setHeadingAway(true);
    expect(maybeStartGuide(freshView(), "player-pending")).toBe(false);
    expect(guideActive()).toBe(false);
    setHeadingAway(false);

    expect(maybeStartGuide(freshView(), "player-leave")).toBe(true);
    expect(guideActive()).toBe(true);
    expect(dialogOpen()).toBe(true);

    // Leaving town into a camp (`setHeadingAway`) or game door (`closeGuide(true)`) disposes cleanly.
    setHeadingAway(true);
    expect(guideActive()).toBe(false);
    expect(dialogOpen()).toBe(false);
    expect(root.hidden).toBe(true);
    expect(show.guide).toBeNull();
    setHeadingAway(false);

    // Stage not playing (e.g. walking through a game door) blocks opening too.
    let playing = false;
    initGuide(() => playing);
    expect(openGuide("player-leave")).toBe(false);
    expect(guideActive()).toBe(false);
    playing = true;
    expect(openGuide("player-leave")).toBe(true);
    expect(closeGuide(true)).toBe(true);
    expect(dialogOpen()).toBe(false);
  });

  test("never opens while Settings or another dialog is open, and waits until back in town with no dialog open", () => {
    const { root, win } = mounted();
    const settingsPanel = document.createElement("section");
    const settingsTitle = document.createElement("h2");
    const tabA = document.createElement("button");
    const tabB = document.createElement("button");
    settingsPanel.append(settingsTitle, tabA, tabB);
    document.body.appendChild(settingsPanel);

    let settingsClosed = false;
    let releaseSettings = dialog(settingsPanel, settingsTitle, () => {
      settingsClosed = true;
      releaseSettings();
    });

    try {
      // Guide refuses to open while Settings is open, registering no layer and leaving `#guide` hidden.
      expect(maybeStartGuide(freshView(), "player-dialog")).toBe(false);
      expect(openGuide("player-dialog")).toBe(false);
      expect(guideActive()).toBe(false);
      expect(root.hidden).toBe(true);

      // Pressing "Tour town" from Settings in a camp queues it; returning to town while Settings is still open waits.
      G.where = "camp";
      queueGuide();
      expect(flushQueuedGuide()).toBe(false);
      G.where = "town";
      expect(flushQueuedGuide()).toBe(false);
      expect(guideActive()).toBe(false);
      expect(root.hidden).toBe(true);

      // Once Settings closes, flushing opens the guide cleanly in town.
      releaseSettings();
      expect(dialogOpen()).toBe(false);
      expect(flushQueuedGuide()).toBe(true);
      expect(guideActive()).toBe(true);
      expect(root.hidden).toBe(false);
      expect(guideStep()?.id).toBe("works");

      // If Settings opens on top of the guide, Arrow keys, Tab and Escape all reach Settings, not the guide.
      settingsClosed = false;
      releaseSettings = dialog(settingsPanel, settingsTitle, () => {
        settingsClosed = true;
        releaseSettings();
      });

      const arrowRight = pressKey(win, "ArrowRight", tabA);
      expect(arrowRight.prevented).toBe(false);
      expect(arrowRight.stopped).toBe(false);
      expect(guideStep()?.id).toBe("works");

      const arrowLeft = pressKey(win, "ArrowLeft", tabB);
      expect(arrowLeft.prevented).toBe(false);
      expect(guideStep()?.id).toBe("works");

      tabB.focus();
      const tabKey = pressKey(win, "Tab", tabB);
      expect(tabKey.prevented).toBe(true);
      expect(settingsPanel.contains(document.activeElement)).toBe(true);
      expect(root.contains(document.activeElement)).toBe(false);

      pressKey(win, "Escape", tabA);
      noKeysHeld();
      expect(settingsClosed).toBe(true);
      expect(guideActive()).toBe(true);

      // With Settings gone, the guide is on top again: arrows step and Escape closes it, unregistering its layer.
      const guideRight = pressKey(win, "ArrowRight", root);
      expect(guideRight.prevented).toBe(true);
      expect(guideStep()?.id).toBe("raid");

      pressKey(win, "Escape", root);
      expect(guideActive()).toBe(false);
      expect(dialogOpen()).toBe(false);
      expect(root.hidden).toBe(true);
    } finally {
      releaseSettings();
    }
  });

  test("can be skipped at any step and closes cleanly when another panel opens", () => {
    const { root } = mounted();
    expect(maybeStartGuide(freshView(), "player-skip")).toBe(true);
    stepGuide(1);
    expect(guideStep()?.id).toBe("raid");

    guideButton(root, "skip")?.dispatchEvent(new Event("click"));
    expect(guideActive()).toBe(false);
    expect(dialogOpen()).toBe(false);
    expect(root.hidden).toBe(true);
    expect(show.guide).toBeNull();
    expect(guideSeen("player-skip")).toBe(true);
    expect(maybeStartGuide(freshView(), "player-skip")).toBe(false);

    // Reopening after skipping works, and `hooks.closeGuide` shuts it cleanly.
    initGuide();
    expect(openGuide("player-skip")).toBe(true);
    expect(guideActive()).toBe(true);
    hooks.closeGuide();
    expect(guideActive()).toBe(false);
    expect(dialogOpen()).toBe(false);
    expect(root.hidden).toBe(true);
  });
});
