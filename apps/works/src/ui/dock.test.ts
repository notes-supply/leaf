/**
 * The dock and the line over it. The tools' order: belt, splitter, joiner and tunnel first, then the
 * rest in the order the yard unlocked them, so that no tool moves once it is unlocked. The line, by
 * what it prints: with nothing in hand it says how to open a piece's card until a card has been
 * asked for from the yard on this device (`openCard`), and from then on nothing; a tool's words
 * still show, and so does what is said, for a few seconds.
 */
import { expect, test } from "bun:test";

import {
  anotherFactory,
  BELT,
  BENCH,
  BOX,
  build,
  CARTDOCK,
  copyBudget,
  copyOf,
  create,
  FACTORY1,
  FACTORY2,
  FACTORY3,
  type Goal,
  goal,
  goalsBelow,
  isFactory,
  JOINER,
  type Kind,
  openOf,
  type Piece,
  play,
  readCommand,
  reopen,
  SPLITTER,
  TUNNEL,
  UNPACKER,
  within,
} from "@sequoia-leaf/factory";
import { designYard, gearMill } from "@sequoia-leaf/factory/test/designed.ts";
import { pressedTwice } from "@sequoia-leaf/kit/dom.ts";
import { coinsText } from "@sequoia-leaf/kit/say.ts";
import { aPage, press } from "@sequoia-leaf/kit/standin.ts";

import { net, opened, useFakeLeaf } from "../../test/fake-leaf.ts";
import { buildAct, groupAct } from "../acts.ts";
import { askSaveYard, saveKey } from "../plans.ts";
import { dockOrder, DRAWN, handSession, S } from "../state.ts";
import { setTool } from "../tools.ts";
import { openCard, refAt } from "./card.ts";
import { drawHand, handPrint, openTools, say } from "./dock.ts";
import { thumb, THUMB_MAX_H, THUMB_MAX_W } from "./thumb.ts";

useFakeLeaf();

const line = (): string => handPrint().line.text;

/** The page opened on a new yard, with what a card asked for needs of the window. */
async function page(): Promise<void> {
  await opened();
  Object.assign(window, { clearTimeout: () => {} });
  setTool(null);
  S.hover = null;
}

/** The depot's tile: a thing in every yard with a card. */
const depot = (): { x: number; y: number } => ({ x: S.world.land.depot[0], y: S.world.land.depot[1] });
/** A tile of the yard's own land with nothing on it, and so no card. */
function bare(): { x: number; y: number } {
  const w = S.world;
  for (let i = 0; i < w.kind.length; i++) {
    const t = { x: i % w.land.w, y: Math.floor(i / w.land.w) };
    if (refAt(t.x, t.y) === null) return t;
  }
  throw new Error("no bare ground");
}

test("with nothing in hand the line says how to open a piece's card until one has been asked for here; then nothing", async () => {
  await page();
  S.finger = true;
  expect(line()).toBe("Tap a piece for its card.");
  S.finger = false;
  expect(line()).toBe("Pick a tool, or click a piece for its card.");
  // Bare ground has no card: asking there teaches nothing.
  openCard(bare().x, bare().y);
  expect(line()).toBe("Pick a tool, or click a piece for its card.");
  openCard(depot().x, depot().y);
  expect(line()).toBe("");
  S.finger = true;
  expect(line()).toBe("");
  // Kept on the device: a page opened again says nothing either.
  expect(net.world?.store.getItem("works.card.v1")).toBe("1");
});

test("the lesson names the next tool without reopening the idle strip between cards", async () => {
  await page();
  S.finger = true;
  S.nudge = { id: "bench", x: 0, y: 0, text: "", tool: BENCH, lasting: true };
  try {
    expect(line()).toContain("Bench");
    openCard(depot().x, depot().y);
    expect(line()).toBe("");
  } finally {
    S.nudge = null;
  }
});

test("idle, with a card learnt, the line has no words and no buttons, so it is not drawn", async () => {
  await page();
  openCard(depot().x, depot().y);
  const idle = handPrint();
  expect([idle.line.text, idle.cancel, idle.go, idle.kind, idle.grades.length]).toEqual(["", false, null, null, 0]);
  // A tool in hand has words and Cancel: drawn.
  setTool("remove");
  expect([line() !== "", handPrint().cancel]).toEqual([true, true]);
});

test("once a card has been asked for, a tool's words still show, and what is said shows for a few seconds", async () => {
  await page();
  openCard(depot().x, depot().y);
  S.finger = true;
  setTool("remove");
  expect(line()).toBe("Tap a piece to remove it.");
  setTool(null);
  say("Not enough Coins: 5 short.");
  expect(handPrint().line).toEqual({ text: "Not enough Coins: 5 short.", bad: true });
  performance.now = () => 3500;
  expect(line()).toBe("Not enough Coins: 5 short.");
  performance.now = () => 3700;
  expect(line()).toBe("");
});

/** The tools a yard that has done these goals has in its dock, in order: those unlocked, and drawn. */
const docked = (done: readonly Goal[]): Kind[] => {
  const open = openOf(done);
  return dockOrder(done).filter((k) => (open.kinds[k] ?? 0) > 0 && DRAWN.includes(k));
};
/** Belt, splitter, joiner and tunnel, of some tools, in their order; and the rest. */
const LINE: ReadonlySet<Kind> = new Set([BELT, SPLITTER, JOINER, TUNNEL]);
const ofLine = (ks: Kind[]): Kind[] => ks.filter((k) => LINE.has(k));
const notOfLine = (ks: Kind[]): Kind[] => ks.filter((k) => !LINE.has(k));

test("the first four slots are belt, splitter, joiner and tunnel, and the keys 1 to 4 with them", async () => {
  await opened(create({ seed: 5, tier: 2 }));
  expect(openTools().slice(0, 4)).toEqual([BELT, SPLITTER, JOINER, TUNNEL]);
  // Every kind the page draws has a slot, each once.
  expect(dockOrder(S.world.done).toSorted((a, b) => a - b)).toEqual(DRAWN.toSorted((a, b) => a - b));
});

test("a tool unlocked later goes after the others: none moves but to let the four take the first slots", () => {
  // Every goal of every tier, tier 9's too, in an order play could do them, and again with the projects of tier 1 the other way round.
  const all = goalsBelow(10);
  const one = ["boiler", "crates", "culvert", "signs"].map(goal);
  const swapped = all.map((g) => (one.includes(g) ? (one[one.length - 1 - one.indexOf(g)] ?? g) : g));
  expect(swapped).not.toEqual(all);
  for (const order of [all, swapped]) {
    // In the end, every kind the page draws but the cart dock and the unpacker, which come with an outpost, not a goal,
    // and the old design tool, which has no slot.
    expect(docked(order).toSorted((a, b) => a - b)).toEqual(
      DRAWN.filter((k) => k !== CARTDOCK && k !== UNPACKER && k !== BOX).toSorted((a, b) => a - b),
    );
    for (let n = 0; n < order.length; n++) {
      const before = docked(order.slice(0, n));
      const after = docked(order.slice(0, n + 1));
      // The four first, in their order, as each is unlocked.
      expect(after.slice(0, ofLine(after).length)).toEqual(ofLine(after));
      // The rest as they were, and anything new after them.
      expect(notOfLine(after).slice(0, notOfLine(before).length)).toEqual(notOfLine(before));
    }
  }
});

test("Factories have one dock slot and only unlocked floor sizes in hand", async () => {
  await opened();
  S.world = create({ seed: 5, tier: 6 });
  expect(openTools().some(isFactory)).toBe(false);
  for (const tier of [7, 8, 9]) {
    S.world = create({ seed: 5, tier });
    expect(openTools().filter(isFactory)).toEqual([FACTORY1]);
    expect(openTools()).not.toContain(BOX);
    setTool(FACTORY1);
    expect(handPrint().factory?.sizes).toEqual([FACTORY1, FACTORY2, FACTORY3].slice(0, tier - 6));
    setTool(null);
  }
});

test("dock, Another and group copy offer the same prices as the Factory calculator", async () => {
  await page();
  performance.now = () => 4000; // Past the life of a previous notice on the page.
  S.world = designYard();
  const mill = gearMill(S.world);
  setTool(FACTORY1);
  expect(line()).toContain(coinsText(60_000));
  expect(buildAct(FACTORY1, 30, 9)).toMatchObject({ price: 60_000 });
  S.factoryPlan = anotherFactory(mill);
  const price = copyBudget(mill).extra(2);
  if (!price) throw new Error("no room for a copy");
  expect(price).toBeGreaterThan(60_000);
  expect(line()).toContain(coinsText(price));
  expect(buildAct(FACTORY1, 30, 9)).toMatchObject({ price, version: 0 });
  const tiles = [mill.tile];
  const pieces = copyOf(S.world, tiles, 0, 30, 9);
  if (!pieces) throw new Error("no group copy");
  expect(groupAct({ as: "copy", tiles, turns: 0 }, pieces)).toMatchObject({ price });
  setTool(null);
});

const pieceAt = (x: number, py: number): Piece => ({ kind: BELT, x, y: py, dir: 0, grade: 1, span: 0, tint: 0 });
const classOf = (n: Node | undefined): string => (n instanceof HTMLElement ? n.className : "");

/** Runs `fn` on a stand-in page with a `#hand` element in the document. A tip watches its button's words, which change nothing here. */
function withHand(fn: (hand: HTMLElement) => void): void {
  const p = aPage();
  const hand = document.createElement("div");
  hand.setAttribute("id", "hand");
  p.body.appendChild(hand);
  Object.assign(document, { getElementById: (id: string) => (id === "hand" ? hand : null) });
  Object.defineProperty(globalThis, "MutationObserver", {
    value: class {
      observe(): void {}
      disconnect(): void {}
    },
    configurable: true,
  });
  try {
    fn(hand);
  } finally {
    p.done();
    Reflect.deleteProperty(globalThis, "MutationObserver");
  }
}

interface RectOp {
  readonly fill: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** Captures `fillRect` calls on canvases created while `fn` runs, returning the drawn rects. */
function captureRects(fn: () => void): RectOp[] {
  const ops: RectOp[] = [];
  const createEl = document.createElement.bind(document);
  Object.assign(document, {
    createElement: (tag: string) => {
      const node = createEl(tag);
      if (tag === "canvas") {
        const pen = {
          fillStyle: "",
          fillRect(x: number, y: number, w: number, h: number): void {
            ops.push({ fill: pen.fillStyle, x, y, w, h });
          },
        };
        Object.assign(node, { getContext: () => pen });
      }
      return node;
    },
  });
  try {
    fn();
  } finally {
    Object.assign(document, { createElement: createEl });
  }
  return ops;
}

test("blueprint thumbnails stay bounded to the fixed well for tiny, large and whole-yard plans", () => {
  const y = create({ seed: 5, tier: 6 });
  const [dx, dy] = y.land.depot;
  withHand(() => {
    const cases: [string, Piece[], typeof y.land | null][] = [
      ["tiny 2x2", [pieceAt(0, 0), pieceAt(1, 1)], null],
      ["medium 16x8", [pieceAt(0, 0), pieceAt(15, 7)], null],
      ["max 40x30", [pieceAt(0, 0), pieceAt(39, 29)], null],
      ["whole yard near depot", [pieceAt(dx + 3, dy), pieceAt(dx + 12, dy + 6)], y.land],
      ["whole yard full land", [pieceAt(0, 0), pieceAt(y.land.w - 1, y.land.h - 1)], y.land],
    ];
    for (const [, pieces, land] of cases) {
      const c = thumb(pieces, land);
      expect(c.width).toBeGreaterThanOrEqual(3);
      expect(c.height).toBeGreaterThanOrEqual(3);
      expect(c.width).toBeLessThanOrEqual(THUMB_MAX_W + 2);
      expect(c.height).toBeLessThanOrEqual(THUMB_MAX_H + 2);
    }

    // Saved pieces next to the depot are painted over the depot marker rather than erased by it.
    const distantOnly = captureRects(() => {
      thumb([pieceAt(y.land.w - 2, dy)], y.land);
    });
    const nearAndDistant = captureRects(() => {
      thumb([pieceAt(dx + 2, dy), pieceAt(y.land.w - 2, dy)], y.land);
    });
    // Background, depot, then pieces: near piece is drawn after depot so depot never covers it.
    expect(nearAndDistant.length).toBe(distantOnly.length + 1);
    expect(nearAndDistant.at(-2)?.fill).toBe(nearAndDistant.at(-1)?.fill);
    expect(nearAndDistant[1]?.fill).not.toBe(nearAndDistant.at(-1)?.fill);
  });
});

test("Select draws header, pinned end buttons, actions row and uniform blueprint cards, keeping blueprint scroll", async () => {
  const y = create({ seed: 5, tier: 6 });
  y.done = goalsBelow(9);
  reopen(y);
  const [dx, dy] = y.land.depot;
  build(y, BELT, dx + 3, dy, 0, Infinity);
  build(y, BELT, dx + 4, dy, 0, Infinity);
  const saveYard = readCommand({ tick: y.tick, do: "saveYard", slot: 0 });
  if (!saveYard) throw new Error("bad saveYard");
  play(y, saveYard);
  const saveArea = readCommand({
    tick: y.tick,
    do: "saveBlueprint",
    slot: 1,
    tiles: within(y, dx + 3, dy, dx + 4, dy),
  });
  if (!saveArea) throw new Error("bad saveArea");
  play(y, saveArea);
  await opened(y, 100_000);
  // Expire any temporary refusal message from an earlier test.
  performance.now = () => 10_000;
  S.finger = true;
  setTool("select");

  withHand((hand) => {
    drawHand(handPrint());
    // Direct children: .say first, .body second (left-to-right desktop tab order), .acts.end last.
    expect([...hand.childNodes].map(classOf)).toEqual(["say", "body", "acts end"]);
    const body = hand.querySelector(".body");
    if (!(body instanceof HTMLElement)) throw new Error("missing .body");
    expect([...body.childNodes].map(classOf)).toEqual(["row", "places"]);
    const places = hand.querySelector(".places");
    if (!(places instanceof HTMLElement)) throw new Error("missing .places");
    const cards = [...places.childNodes].filter((n): n is HTMLElement => n instanceof HTMLElement);
    expect(cards).toHaveLength(S.world.open.blueprints);
    // Whole yard, area blueprint, and empty slots all share the uniform `.place` card class.
    for (const card of cards) expect(card.className.split(" ")).toContain("place");
    expect(cards[0]?.querySelector(".print-pic")).not.toBeNull();
    expect(cards[1]?.querySelector(".print-pic")).not.toBeNull();
    expect(cards[2]?.className.split(" ")).toContain("empty");

    // Scrolling the blueprint rail and triggering Replace? keeps the rail scrolled and keeps `.place`.
    places.scrollLeft = 180;
    askSaveYard();
    press();
    expect(pressedTwice(handSession(), saveKey(0), () => undefined)).toBe(false);
    drawHand(handPrint());
    const afterPlaces = hand.querySelector(".places");
    if (!(afterPlaces instanceof HTMLElement)) throw new Error("missing .places after redraw");
    expect(afterPlaces.scrollLeft).toBe(180);
    const askingCard = afterPlaces.childNodes[0];
    expect(classOf(askingCard).split(" ")).toEqual(expect.arrayContaining(["place", "asking"]));
  });
});
