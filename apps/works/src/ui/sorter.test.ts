/**
 * A sorter set to everything but its item, on the page: its card's choice of what goes to its side
 * ("Only this item", "Everything except this item"), which sends `sortBut` and goes back when it is
 * refused, and none on a visit; what the card and the item buttons' tips say goes where in each mode;
 * the print that keeps the card; the way the frame shows each thing leave; and the yard's picture,
 * its item struck through.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { at, build, create, item, LAND, NONE, play, readCommand, setSort, SORTER } from "@sequoia-leaf/factory";
import { put } from "@sequoia-leaf/factory/test/launch.ts";
import { xy } from "@sequoia-leaf/factory/test/near.ts";
import { CORAL, INK } from "@sequoia-leaf/kit/palette.ts";
import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";
import { aPage } from "@sequoia-leaf/kit/standin.ts";

import { makeArt } from "../art/index.ts";
import { sorter } from "../kinds/sorter.ts";
import { S } from "../state.ts";
import { cardKey, tileRef } from "./card.ts";
import { printOf } from "./prints.ts";
import { itemRef } from "./refs.ts";
import { sorterActions, sorterBlocks, type SorterPrint } from "./sorter.ts";

/** The colour of each pixel its boxes fill, by "x,y", of each canvas made under `kept`. */
const painted = new WeakMap<object, Map<string, string>>();

/** A 2D context that keeps in `px` the colour of each pixel its boxes fill, and is otherwise `g`. */
function keeping(g: unknown, px: Map<string, string>): unknown {
  if (typeof g !== "object" || g === null) return g;
  let fill = "";
  const fillRect = (x: number, y: number, w: number, h: number): void => {
    for (let v = y; v < y + h; v++) for (let u = x; u < x + w; u++) px.set(`${u},${v}`, fill);
  };
  return new Proxy(g, {
    get: (to, name) => (name === "fillRect" ? fillRect : Reflect.get(to, name)),
    set: (to, name, v) => {
      if (name === "fillStyle") fill = String(v);
      return Reflect.set(to, name, v);
    },
  });
}

/** Runs `f` with the kit's stand-in canvases, each keeping what its boxes fill (`painted`), then puts the page's own back. */
function kept<T>(f: () => T): T {
  const had = Object.getOwnPropertyDescriptor(globalThis, "document");
  const drop = standInCanvases(new FakeCard());
  const make = document.createElement.bind(document);
  const createElement = (): HTMLCanvasElement => {
    const c = make("canvas");
    const own = c.getContext.bind(c);
    const px = new Map<string, string>();
    painted.set(c, px);
    return Object.assign(c, { getContext: (kind: string) => keeping(own(kind), px) });
  };
  Object.defineProperty(globalThis, "document", { value: { createElement }, configurable: true });
  try {
    return f();
  } finally {
    drop();
    if (had) Object.defineProperty(globalThis, "document", had);
  }
}

const away = { take: (): void => undefined };
let art: ReturnType<typeof makeArt>;
beforeAll(() => {
  art = kept(() => makeArt(LAND));
  away.take = aPage().done;
});
afterAll(() => away.take());

const plank = item("plank");
const brick = item("brick");
const print = (p: Partial<SorterPrint>): SorterPrint => ({
  set: plank,
  sorts: [plank, brick],
  straight: 0,
  branch: 3,
  but: false,
  pass: false,
  visiting: false,
  ...p,
});
/** A press on one of the controls of a choice (`body`), as the row they are in hears it. */
function click(body: Element, control: Element | undefined): void {
  const e = new Event("click");
  Object.defineProperty(e, "target", { value: control });
  body.querySelector(".k-tabs")?.dispatchEvent(e);
}

describe("a sorter's card", () => {
  test("offers what goes to its side: only its item, or everything except it, chosen as it is set", () => {
    const sent: boolean[] = [];
    const [block] = sorterBlocks(
      print({ branch: 1 }),
      (but) => sent.push(but) > 0,
      () => false,
    );
    expect(block?.title).toBe("What goes south");
    const body = block?.body;
    if (!(body instanceof Element)) throw new Error("no choice");
    const buttons = [...body.querySelectorAll("button")];
    expect(buttons.map((b) => [b.textContent, b.getAttribute("role"), b.getAttribute("aria-checked")])).toEqual([
      ["Only this item", "radio", "true"],
      ["Everything except this item", "radio", "false"],
    ]);
    click(body, buttons[1]);
    expect([sent, buttons.map((b) => b.getAttribute("aria-checked"))]).toEqual([[true], ["false", "true"]]);
    // Set to everything except it, the choice says so; refused, it goes back to how the sorter is set.
    const [but] = sorterBlocks(
      print({ but: true }),
      () => false,
      () => false,
    );
    if (!(but?.body instanceof Element)) throw new Error("no choice");
    const again = [...but.body.querySelectorAll("button")];
    expect(again.map((b) => b.getAttribute("aria-checked"))).toEqual(["false", "true"]);
    click(but.body, again[0]);
    expect(again.map((b) => b.getAttribute("aria-checked"))).toEqual(["false", "true"]);
    // A visitor is shown nothing to choose.
    expect(
      sorterBlocks(
        print({ visiting: true }),
        () => true,
        () => true,
      ),
    ).toEqual([]);
  });

  test("waits by default and lets the owner change the full-branch choice independently", () => {
    const sent: boolean[] = [];
    const [, full] = sorterBlocks(
      print({ but: true }),
      () => false,
      (pass) => sent.push(pass) > 0,
    );
    if (!(full?.body instanceof Element)) throw Error("missing branch choice");
    const buttons = [...full.body.querySelectorAll("button")];
    const checked = () => buttons.map((b) => b.getAttribute("aria-checked"));
    expect(checked()).toEqual(["true", "false"]);
    click(full.body, buttons[1]);
    expect([sent, checked()]).toEqual([[true], ["false", "true"]]);
    click(full.body, buttons[0]);
    expect([sent, checked()]).toEqual([
      [true, false],
      ["true", "false"],
    ]);
    const [, refused] = sorterBlocks(
      print({ pass: true }),
      () => false,
      () => false,
    );
    if (!(refused?.body instanceof Element)) throw Error("missing branch choice");
    const again = [...refused.body.querySelectorAll("button")];
    click(refused.body, again[0]);
    expect(again.map((b) => b.getAttribute("aria-checked"))).toEqual(["false", "true"]);
  });

  test("opens the actual feeder, the two exits and the filter even when all three pieces are belts", () => {
    const y = create({ seed: 3, tier: 7 });
    put(y, "sorter", xy(3, 0), 2);
    put(y, "belt", xy(4, 0), 2);
    put(y, "belt", xy(2, 0), 2);
    put(y, "belt", xy(3, 1), 1);
    S.world = y;
    const i = at(y, ...xy(3, 0));
    const links = () => {
      const p = printOf(tileRef(i));
      if (p?.card !== "standing" || !p.purpose) throw Error("no sorter routes");
      return p.purpose.mentions
        .filter((m) => p.purpose?.what.includes(m.name) || p.purpose?.next.includes(m.name))
        .map((m) => m.ref);
    };
    const source = tileRef(at(y, ...xy(4, 0))),
      ahead = tileRef(at(y, ...xy(2, 0))),
      side = tileRef(at(y, ...xy(3, 1)));
    expect(new Set(links())).toEqual(new Set([source, ahead]));
    setSort(y, ...xy(3, 0), plank);
    expect(new Set(links())).toEqual(new Set([source, ahead, side, itemRef(plank)]));
    // A belt turned away cannot take this way out.
    y.dir[at(y, ...xy(3, 1))] = 3;
    expect(links()).not.toContain(side);
  });

  test("the item buttons describe both directions before changing the filter", () => {
    expect(tips(print({}))).toEqual([
      "With nothing set it carries everything east.",
      "It goes north. Everything else goes east.",
      "It goes north. Everything else goes east.",
    ]);
    expect(tips(print({ but: true }))[1]).toBe("It goes east. Everything else goes north.");
    expect(tips(print({ pass: true }))[1]).toContain("north if possible, otherwise east");
    for (const words of tips(print({ but: true, branch: 1 })))
      for (const sentence of String(words).split(". ")) expect(sentence).not.toMatch(/[;—–]| - /);
  });

  test("turning and flipping a pinned sorter keep both outlets in step with the actual route", () => {
    const y = create({ seed: 5, tier: 4 });
    const [x, z] = xy(-4, -3);
    build(y, SORTER, x, z, 0, Infinity);
    setSort(y, x, z, plank);
    S.world = y;
    const i = at(y, x, z);
    const ref = tileRef(i);
    const names = ["east", "south", "west", "north"];
    for (const dir of [1, 2, 3, 0]) {
      for (const act of [
        { do: "turn", dir },
        { do: "side", right: dir % 2 === 1 },
      ]) {
        const before = cardKey(ref);
        const command = readCommand({ ...act, x, y: z, tick: y.tick });
        if (!command) throw new Error("unreadable command");
        expect(play(y, command)).not.toHaveProperty("refused");
        expect(cardKey(ref)).not.toBe(before);
        const p = printOf(ref);
        if (p?.card !== "standing") throw new Error("no sorter card");
        expect(p.purpose?.what).toContain(names[sorter.sends?.(y, i, plank) ?? -1] ?? "missing exit");
        expect(p.purpose?.next).toContain(names[sorter.sends?.(y, i, brick) ?? -1] ?? "missing exit");
      }
    }
  });

  test("is kept by what goes to its side, and the frame shows each thing leave by the way the rules send it", () => {
    const y = create({ seed: 5, tier: 4 });
    build(y, SORTER, ...xy(-4, -3), 0, Infinity);
    setSort(y, ...xy(-4, -3), plank);
    S.world = y;
    const ref = tileRef(at(y, ...xy(-4, -3)));
    const only = cardKey(ref);
    expect(printOf(ref)).toMatchObject({ set: plank, but: false, straight: 0, branch: 3 });
    const i = at(y, ...xy(-4, -3));
    const ways = (): unknown => [plank, brick].map((n) => [sorter.sends?.(y, i, n), sorter.rides?.(y, i, 0, n)]);
    // Facing east: a plank leaves by its left, north (3); a brick ahead, east (0).
    expect(ways()).toEqual([
      [3, 3],
      [0, 0],
    ]);
    const c = readCommand({ do: "sortBut", x: xy(-4, -3)[0], y: xy(-4, -3)[1], but: true, tick: y.tick });
    if (!c) throw new Error("does not read");
    expect(play(y, c)).not.toHaveProperty("refused");
    expect(printOf(ref)).toMatchObject({
      set: plank,
      but: true,
      purpose: { what: expect.stringContaining("east"), next: expect.stringContaining("north") },
    });
    expect(cardKey(ref)).not.toBe(only);
    expect(ways()).toEqual([
      [0, 0],
      [3, 3],
    ]);
    const before = cardKey(ref);
    const pass = readCommand({ do: "sortPass", x: xy(-4, -3)[0], y: xy(-4, -3)[1], pass: true, tick: y.tick });
    if (!pass) throw Error("missing branch command");
    expect(play(y, pass)).not.toHaveProperty("refused");
    expect(printOf(ref)).toMatchObject({ pass: true, but: true });
    expect(cardKey(ref)).not.toBe(before);
  });
});

/** What the item buttons' tips say, Nothing's first. */
const tips = (p: SorterPrint): unknown[] => sorterActions(art, p, () => undefined).map((a) => a.about);

/** The colour of each pixel of the board, frame and all (3..12 across and down), its boxes fill, by "x,y". */
function board(made: () => unknown): Map<string, string> {
  const pic = kept(made);
  const px = typeof pic === "object" && pic !== null ? painted.get(pic) : undefined;
  if (!px) throw new Error("not kept");
  return new Map([...px].filter(([k]) => k.split(",").every((v) => Number(v) >= 3 && Number(v) <= 12)));
}
/** How many pixels of the board are coral, and how many ink. */
const struck = (px: Map<string, string>): [number, number] => [
  [...px.values()].filter((c) => c === CORAL).length,
  [...px.values()].filter((c) => c === INK).length,
];

describe("a sorter's picture on the yard", () => {
  test("strikes its item through where it sends everything except it, at each side and way; never a bare board", () => {
    const plain = board(() => art.sorter(0, plank, false, false));
    expect(struck(plain)).toEqual([0, 0]);
    for (const dir of [0, 1, 2, 3] as const)
      for (const right of [false, true]) {
        const px = board(() => art.sorter(dir, plank, right, true));
        // A coral bar two pixels wide from the bottom left corner to the top right, ink along its left.
        expect(struck(px)).toEqual([16, 8]);
        expect([
          px.get("3,11"),
          px.get("4,11"),
          px.get("5,11"),
          px.get("10,4"),
          px.get("11,4"),
          px.get("12,4"),
        ]).toEqual([INK, CORAL, CORAL, INK, CORAL, CORAL]);
      }
    expect(struck(board(() => art.sorter(0, NONE, false, true)))).toEqual([0, 0]);
    // Each look is its own picture, made once.
    expect(art.sorter(1, plank, true, true)).toBe(art.sorter(1, plank, true, true));
    expect(art.sorter(1, plank, true, true)).not.toBe(art.sorter(1, plank, true, false));
  });

  test("is drawn struck on the yard as the rules have it, and in hand as a new sorter is: with no item", () => {
    const y = create({ seed: 5, tier: 4 });
    build(y, SORTER, ...xy(-4, -3), 0, Infinity);
    setSort(y, ...xy(-4, -3), plank);
    const i = at(y, ...xy(-4, -3));
    expect(sorter.top?.(art, y, i, 0, false)).toBe(art.sorter(0, plank, false, false));
    y.ins[i] = 1;
    expect(sorter.top?.(art, y, i, 0, false)).toBe(art.sorter(0, plank, false, true));
    expect(sorter.top?.(art, null, -1, 0, false)).toBe(art.sorter(0, NONE, false));
  });
});
