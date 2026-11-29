import { afterEach, describe, expect, test } from "bun:test";

import { blankCanvas, noCanvas } from "@sequoia-leaf/kit/standin.ts";
import { eraOf, onTrail, RAID, type RunView, wayOn } from "@sequoia-leaf/raid";

import { S } from "../state.ts";

interface FakeNode {
  tag: string;
  className: string;
  textContent: string;
  width: number;
  height: number;
  dataset: Record<string, string>;
  attrs: Record<string, string>;
  children: FakeNode[];
  hidden: boolean;
  inert: boolean;
  classList: {
    add: (...cls: string[]) => void;
    remove: (...cls: string[]) => void;
    toggle: (cls: string, on?: boolean) => boolean;
    contains: (cls: string) => boolean;
  };
  append: (...kids: (FakeNode | string | null | undefined)[]) => void;
  appendChild: (kid: FakeNode) => FakeNode;
  replaceChildren: (...kids: (FakeNode | string | null | undefined)[]) => void;
  setAttribute: (k: string, v: string) => void;
  getAttribute: (k: string) => string | null;
  toggleAttribute: (k: string, on?: boolean) => boolean;
  addEventListener: () => void;
  querySelectorAll: () => FakeNode[];
  style: { setProperty: () => void };
}

function fakeEl(tag: string): FakeNode {
  const classes = new Set<string>();
  const node: FakeNode = {
    tag,
    className: "",
    textContent: "",
    width: 1,
    height: 1,
    dataset: {},
    attrs: {},
    children: [],
    hidden: false,
    inert: false,
    classList: {
      add: (...cls) => {
        for (const c of cls) classes.add(c);
      },
      remove: (...cls) => {
        for (const c of cls) classes.delete(c);
      },
      toggle: (c, on) => {
        const next = on ?? !classes.has(c);
        if (next) classes.add(c);
        else classes.delete(c);
        return next;
      },
      contains: (c) => classes.has(c),
    },
    append: (...kids) => {
      for (const k of kids) {
        if (k === null || k === undefined) continue;
        node.children.push(typeof k === "string" ? { ...fakeEl("#text"), textContent: k } : k);
      }
    },
    appendChild: (kid) => {
      node.children.push(kid);
      return kid;
    },
    replaceChildren: (...kids) => {
      node.children = [];
      node.append(...kids);
    },
    setAttribute: (k, v) => {
      node.attrs[k] = v;
    },
    getAttribute: (k) => node.attrs[k] ?? null,
    toggleAttribute: (k, on) => {
      const next = on ?? !(k in node.attrs);
      if (next) node.attrs[k] = "";
      else delete node.attrs[k];
      return next;
    },
    addEventListener: () => undefined,
    querySelectorAll: () => [],
    style: { setProperty: () => undefined },
  };
  return node;
}

function findByClass(node: FakeNode, cls: string): FakeNode | null {
  if ((node.className ?? "").split(/\s+/).includes(cls)) return node;
  for (const child of node.children ?? []) {
    const hit = findByClass(child, cls);
    if (hit) return hit;
  }
  return null;
}

function installDom(): { acorns: FakeNode; level: FakeNode } {
  blankCanvas();
  const baseCreate = document.createElement.bind(document);
  const body = fakeEl("body");
  const acorns = fakeEl("button");
  const level = fakeEl("button");
  const ids = new Map<string, FakeNode>([
    ["acorns", acorns],
    ["level", level],
  ]);
  Object.assign(globalThis, {
    document: {
      body,
      getElementById: (id: string) => ids.get(id) ?? null,
      querySelectorAll: () => [],
      querySelector: () => null,
      createElement: (tag: string) =>
        tag === "canvas" ? Object.assign(baseCreate(tag), { style: { setProperty: () => undefined } }) : fakeEl(tag),
      createElementNS: (_ns: string, tag: string) => fakeEl(tag),
      createTextNode: (text: string) => ({ ...fakeEl("#text"), textContent: text }),
    },
    Node: Object,
  });
  return { acorns, level };
}

function makeRun(way: RunView["way"]): RunView {
  const ctx = {
    now: 0,
    player: { id: "p", guest: false },
    seed: 7,
    room: 1e9,
    awards: [],
    postcards: {},
  };
  const table = RAID.create(ctx);
  const started = RAID.apply(table, { do: "start", trail: 0 }, ctx);
  if ("refused" in started) throw new Error(started.refused);
  const picked = RAID.apply(started.state, { do: "choose", option: 0 }, ctx);
  if ("refused" in picked) throw new Error(picked.refused);
  const view = RAID.view(picked.state, ctx);
  const base = view.held.main;
  if (!base) throw new Error("missing run");
  return {
    ...base,
    way,
    era: eraOf("up-the-tree"),
    level: 3,
    xp: 0,
    acorns: 10,
    streak: 0,
  };
}

const savedSlot = S.slot;
const savedRuns = S.runs;
const savedRun = S.run;
const savedScreen = S.screen;

afterEach(() => {
  S.slot = savedSlot;
  S.runs = savedRuns;
  S.run = savedRun;
  S.screen = savedScreen;
  noCanvas();
  Object.assign(globalThis, { Node: undefined });
});

describe("level plaque odds memo", () => {
  test("updates the reroll odds row when switching between main and endless slots with equal counters", async () => {
    const { level } = installDom();
    const { forgetTable, renderTable } = await import("./table.ts");
    const fairRun = makeRun(onTrail(0));
    const ownRun = makeRun(wayOn({ id: "wilds" }, {}));

    S.slot = "main";
    S.runs = 1;
    S.run = fairRun;
    S.screen = { at: "plan", looking: false };
    forgetTable();
    renderTable();

    const fairOdds = findByClass(level, "odds")?.children.map((c) => c.textContent);
    expect(fairOdds).toEqual(["65%", "30%", "5%"]);

    // Switch to the endless slot whose run counter and resource values match, but whose figure pool is own-only.
    S.slot = "endless";
    S.runs = 1;
    S.run = ownRun;
    forgetTable();
    renderTable();

    const ownOdds = findByClass(level, "odds")?.children.map((c) => c.textContent);
    expect(ownOdds).toEqual(["100%"]);
  });

  test("updates the reroll odds row when a run's figure pool changes without switching slots", async () => {
    const { level } = installDom();
    const { forgetTable, renderTable } = await import("./table.ts");
    const ownEmpty = makeRun(wayOn({ id: "wilds" }, {}));
    const ownWithTier2 = makeRun(wayOn({ id: "wilds" }, { slug: 1 }));

    S.slot = "endless";
    S.runs = 2;
    S.run = ownEmpty;
    S.screen = { at: "plan", looking: false };
    forgetTable();
    renderTable();
    expect(findByClass(level, "odds")?.children.map((c) => c.textContent)).toEqual(["100%"]);

    S.run = ownWithTier2;
    renderTable();
    expect(findByClass(level, "odds")?.children.map((c) => c.textContent)).toEqual(["68%", "32%"]);
  });
});
