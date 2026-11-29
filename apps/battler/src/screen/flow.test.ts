import { afterEach, describe, expect, test } from "bun:test";

import { scope } from "@sequoia-leaf/kit/scope.ts";
import { blankCanvas, noCanvas, type Reply, type Sent, type Standin, standin } from "@sequoia-leaf/kit/standin.ts";
import { foughtOf, RAID, type RaidCommand, type Table } from "@sequoia-leaf/raid";
import { advance } from "@sequoia-leaf/raid/sitting/clock.ts";
import { type Call, command, openSitting } from "@sequoia-leaf/raid/sitting/commands.ts";
import { sittingView } from "@sequoia-leaf/raid/sitting/view.ts";

import { openLine } from "./live/line.ts";
import { atLiveTable, doneWithTable, stepBack, takeUp } from "./live/seated.ts";
import { ask, go, LIVE, openTable, playSlot, S } from "./state.ts";

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const wire = (v: unknown): unknown => JSON.parse(JSON.stringify(v));
type Ctx = Parameters<typeof RAID.apply>[2];

function installTestDom(): void {
  blankCanvas();
  const baseCreate = document.createElement.bind(document);
  const noopEl = {
    hidden: true,
    inert: false,
    dataset: {},
    classList: { add: () => undefined, remove: () => undefined, toggle: () => false, contains: () => false },
    setAttribute: () => undefined,
    getAttribute: () => null,
    removeAttribute: () => undefined,
    toggleAttribute: () => false,
    append: () => undefined,
    appendChild: (k: unknown) => k,
    replaceChildren: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    querySelectorAll: () => [],
    querySelector: () => null,
    style: { setProperty: () => undefined },
  };
  Object.assign(globalThis, {
    window: {
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      setInterval: globalThis.setInterval.bind(globalThis),
      clearInterval: globalThis.clearInterval.bind(globalThis),
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
      innerWidth: 1280,
      innerHeight: 760,
      devicePixelRatio: 1,
    },
    document: {
      body: noopEl,
      fonts: { addEventListener: () => undefined, removeEventListener: () => undefined },
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: (tag: string) =>
        tag === "canvas" ? Object.assign(baseCreate(tag), { style: { setProperty: () => undefined } }) : { ...noopEl },
      createElementNS: () => ({ ...noopEl }),
      createTextNode: (t: string) => ({ textContent: t }),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    },
    Node: Object,
    HTMLElement: Object,
    MutationObserver: class {
      observe(): void {}
      disconnect(): void {}
    },
    ResizeObserver: class {
      observe(): void {}
      disconnect(): void {}
    },
  });
}

function fakeSoloLeaf(seedStart = 1) {
  let rolled = seedStart;
  const ctx = (): Ctx => ({
    now: 0,
    player: { id: "p", guest: false },
    seed: (rolled = (rolled * 48_271) % 2_147_483_647),
    room: 1e9,
    awards: [],
    postcards: {},
  });
  const leaf = { state: RAID.create(ctx()), rev: 0, seen: new Map<string, unknown>() };
  let lastNotes: unknown[] = [];
  const apply = (c: RaidCommand): Table | string => {
    const done = RAID.apply(leaf.state, c, ctx());
    if ("refused" in done) return done.refused;
    leaf.state = done.state;
    lastNotes = [...done.notes];
    return leaf.state;
  };
  const shown = (): unknown => RAID.view(leaf.state, ctx());
  const routes = {
    "GET /v1/game/play/raid": (): Reply => ({ status: 200, body: { rev: leaf.rev, now: "x", state: shown() } }),
    "POST /v1/game/play/raid": (sent: Sent): Reply => {
      const commands = isRecord(sent.body) && Array.isArray(sent.body.commands) ? sent.body.commands : [];
      const before = RAID.encode(leaf.state);
      const results = commands.map((c: unknown) => {
        const id = isRecord(c) && typeof c.id === "string" ? c.id : "";
        const had = leaf.seen.get(id);
        if (had) return had;
        const cmd = RAID.command(c);
        const done = cmd === null ? "invalid" : apply(cmd);
        const res = typeof done === "string" ? { id, refused: done } : { id, notes: lastNotes };
        leaf.seen.set(id, res);
        return res;
      });
      if (RAID.encode(leaf.state) !== before) leaf.rev += 1;
      return { status: 200, body: { rev: leaf.rev, now: "x", results, state: shown() } };
    },
  };
  return { leaf, routes, apply };
}

let world: Standin | null = null;
afterEach(() => {
  stepBack();
  doneWithTable();
  S.screen = { at: "front" };
  LIVE.seat = null;
  S.run = null;
  S.slot = "main";
  world?.done();
  world = null;
  noCanvas();
  Object.assign(globalThis, {
    window: undefined,
    Node: undefined,
    HTMLElement: undefined,
    MutationObserver: undefined,
    ResizeObserver: undefined,
  });
});

describe("pending fight precheck cancellation", () => {
  test("stepping back via toFront() while an uncached fight is prechecking cancels entry", async () => {
    installTestDom();
    const { setOut, sitDown, toFront } = await import("./flow.ts");
    const fake = fakeSoloLeaf(101);
    world = standin(fake.routes);
    expect(await openTable("p", () => undefined)).toBeNull();
    expect((await ask({ do: "start", trail: 0 }))?.ok).toBe(true);
    expect((await ask({ do: "choose", option: 0 }))?.ok).toBe(true);
    sitDown("main");
    expect(S.screen.at).toBe("plan");

    // Trigger "Set out" — ask({ do: "fight" }) returns an uncached fight, then sitPrepared awaits precheckFight.
    const settingOut = setOut();
    // Wait until the fight command lands on S.run, while precheckFight is still awaiting its next slice/microtask.
    while (!S.run || !foughtOf(S.run)) {
      // oxlint-disable-next-line no-await-in-loop -- spinning microtasks until ask() resolves before precheck completes
      await Promise.resolve();
    }
    toFront();
    expect(S.screen.at).toBe("front");

    await settingOut;
    await Bun.sleep(25);
    expect(S.screen.at).toBe("front");
  });

  test("stepping back or switching slots during watchAgain() cancels the pending watch", async () => {
    installTestDom();
    const { toFront, watchAgain } = await import("./flow.ts");
    const fake = fakeSoloLeaf(202);
    // Advance one full room on the server so run.last is an uncached FightSetup.
    expect(typeof fake.apply({ do: "start", trail: 0 })).not.toBe("string");
    expect(typeof fake.apply({ do: "choose", option: 0 })).not.toBe("string");
    expect(typeof fake.apply({ do: "fight" })).not.toBe("string");
    expect(typeof fake.apply({ do: "take" })).not.toBe("string");

    world = standin(fake.routes);
    expect(await openTable("p", () => undefined)).toBeNull();
    expect(S.screen.at).toBe("front");
    expect(S.run?.last).not.toBeNull();

    // Start watchAgain on main, then immediately step back via toFront().
    watchAgain("main");
    toFront();
    await Bun.sleep(25);
    expect(S.screen.at).toBe("front");

    // Start watchAgain on a fresh uncached run, then immediately switch selected slot before precheck finishes.
    const fake2 = fakeSoloLeaf(303);
    expect(typeof fake2.apply({ do: "start", trail: 0 })).not.toBe("string");
    expect(typeof fake2.apply({ do: "choose", option: 0 })).not.toBe("string");
    expect(typeof fake2.apply({ do: "fight" })).not.toBe("string");
    expect(typeof fake2.apply({ do: "take" })).not.toBe("string");
    world.done();
    world = standin(fake2.routes);
    expect(await openTable("p", () => undefined)).toBeNull();
    watchAgain("main");
    playSlot("endless");
    await Bun.sleep(25);
    expect(S.screen.at).toBe("front");
  });

  test("live table: toFront() during enterTable() precheck and stage change out of fight cancel entry", async () => {
    installTestDom();
    const { toFront } = await import("./flow.ts");
    const { enterTable, openLive } = await import("./live/seat.ts");

    const ME = { id: "leaf-0", name: "Mossback" };
    const call = (now: number, seed: number): Call => ({ now, seed, player: ME });
    let t = openSitting(call(0, 77));
    const started = command(t, { do: "start" }, call(1000, 78));
    if (!started.ok) throw new Error(started.why);
    t = started.sitting;
    // Advance until the first fight stage.
    for (let guard = 0; guard < 12 && t.stage.at !== "fight"; guard++) {
      t = advance(t, t.stage.at === "over" ? 0 : t.stage.until);
    }
    if (t.stage.at !== "fight") throw new Error("expected fight stage");

    let rev = 1;
    let curSitting = t;
    let nowMs = t.stage.until - 10_000;
    const bodyNow = () => ({
      id: "s-1",
      rev,
      now: new Date(nowMs).toISOString(),
      state: wire(sittingView(curSitting, ME.id)),
      results: [],
    });
    world = standin({
      "GET /v1/game/sittings/s-1": (): Reply => ({ status: 200, body: bodyNow() }),
    });
    const life = scope();
    openLive(life, {
      closePages: () => undefined,
      redrawFront: () => undefined,
      frontUp: () => S.screen.at === "front",
    });
    const line = openLine(life, "s-1", ME.id, bodyNow());
    if (!line) throw new Error("openLine returned null");
    takeUp(line);

    // 1. Enter while on front page (uncached live fight), then immediately press Back (toFront).
    go({ e: "front" });
    enterTable();
    expect(atLiveTable()).toBe(true);
    toFront();
    await Bun.sleep(25);
    expect(S.screen.at).toBe("front");
    expect(atLiveTable()).toBe(false);

    // Re-entering the same sitting afterward must not be blocked by a stale pendingFight key.
    enterTable();
    await Bun.sleep(25);
    expect(S.screen.at).toBe("fight");
    stepBack();
    expect(S.screen.at).toBe("front");

    // 2. Enter a fresh uncached live fight, then advance the sitting out of "fight" before precheck completes.
    let t2 = openSitting(call(0, 99));
    const s2 = command(t2, { do: "start" }, call(1000, 100));
    if (!s2.ok) throw new Error(s2.why);
    t2 = s2.sitting;
    for (let guard = 0; guard < 12 && t2.stage.at !== "fight"; guard++) {
      t2 = advance(t2, t2.stage.at === "over" ? 0 : t2.stage.until);
    }
    if (t2.stage.at !== "fight") throw new Error("expected fight stage");
    curSitting = t2;
    rev += 1;
    nowMs = t2.stage.until - 10_000;
    line.read();
    await Bun.sleep(10);
    enterTable();
    // Immediately advance sitting to next stage (plan/carousel) and deliver view before precheck settles.
    curSitting = advance(t2, t2.stage.until);
    rev += 1;
    nowMs = curSitting.stage.at === "over" ? nowMs + 10_000 : curSitting.stage.until - 10_000;
    line.read();
    await Bun.sleep(25);
    expect(S.screen.at).not.toBe("fight");
    life.close();
  });
});
