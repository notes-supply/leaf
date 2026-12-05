import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { townWay } from "./townway.ts";

/** An element as `el` makes one: its tag, class, words, children and listeners. */
class Part extends EventTarget {
  readonly attrs = new Map<string, string>();
  readonly kids: (Part | string)[] = [];
  readonly tag: string;
  className = "";
  constructor(tag: string) {
    super();
    this.tag = tag;
  }
  setAttribute(name: string, value: string): void {
    this.attrs.set(name, value);
  }
  appendChild<T>(kid: T): T {
    if (kid instanceof Part || typeof kid === "string") this.kids.push(kid);
    return kid;
  }
  /** Its words, as a person reads them. */
  get words(): string {
    return this.kids.map((k) => (typeof k === "string" ? k : k.words)).join("");
  }
}

const ORIGIN = "https://leaf.test";
/** What the page has said to the town. */
let told: unknown[] = [];

/** A page framed by `frame`: the town's door (`#door`) or another page's frame, or nothing. */
const framedBy = (door: boolean | null): void => {
  const frameElement =
    door === null ? null : { closest: (selector: string) => (door && selector === "#door" ? {} : null) };
  const parent = { postMessage: (msg: unknown, to: string) => told.push([msg, to]) };
  Object.defineProperty(globalThis, "window", {
    value: { frameElement, parent, location: { origin: ORIGIN, href: `${ORIGIN}/play/works/` } },
    configurable: true,
  });
};

const real = globalThis.document;
beforeEach(() => {
  told = [];
  Object.assign(globalThis, {
    document: { createElement: (tag: string) => new Part(tag), createTextNode: (text: string) => text },
  });
});
afterEach(() => {
  Object.assign(globalThis, { document: real });
  Reflect.deleteProperty(globalThis, "window");
});

/** The button in what `townWay` made. */
const buttonOf = (row: HTMLElement | null): Part | undefined => {
  const kid = row instanceof Part ? row.kids[0] : undefined;
  return kid instanceof Part ? kid : undefined;
};

describe("Back to town in the settings menu", () => {
  test("is there in the town's door, as a button with those words", () => {
    framedBy(true);
    const button = buttonOf(townWay(() => {}));

    expect(button?.tag).toBe("button");
    expect(button?.attrs.get("type")).toBe("button");
    expect(button?.words).toBe("Back to town");
  });

  test("is not there in the town's own page, nor in a game opened alone or framed by another page", () => {
    framedBy(null);
    expect(townWay(() => {})).toBeNull();
    framedBy(false);
    expect(townWay(() => {})).toBeNull();
  });

  test("a press puts the menu away, then goes the game's own way back", () => {
    framedBy(true);
    const did: string[] = [];
    const button = buttonOf(
      townWay(
        () => did.push("close"),
        () => did.push("go"),
      ),
    );
    button?.dispatchEvent(new Event("click"));

    expect(did).toEqual(["close", "go"]);
    expect(told).toEqual([]);
  });

  test("a game with no way of its own asks the town to have it back", () => {
    framedBy(true);
    const did: string[] = [];
    buttonOf(townWay(() => did.push("close")))?.dispatchEvent(new Event("click"));

    expect(did).toEqual(["close"]);
    expect(told).toEqual([[{ town: "leave" }, ORIGIN]]);
  });
});
