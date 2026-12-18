import { expect, jest, test } from "bun:test";

import { el } from "@sequoia-leaf/kit/dom.ts";
import { aPage, Part } from "@sequoia-leaf/kit/standin.ts";

import { handStrip } from "../ui/dock.ts";

test("Fika returns to the toolbar when the action line goes quiet without resizing", async () => {
  const page = aPage();
  const bar = (id: string, left: number, top: number) =>
    Object.assign(new Part("div"), {
      id,
      getBoundingClientRect: () => ({
        left,
        right: 1920 - left,
        width: 1920 - 2 * left,
        top,
        bottom: top + 96,
        height: 96,
      }),
    });
  const hand = bar("hand", 200, 848);
  const dock = bar("dock", 220, 950);
  const cat = Object.assign(new Part("button"), { offsetHeight: 48 });
  page.body.append(hand, dock, cat);
  const parts: Record<string, Part> = { hand, dock, cat };
  Object.assign(document, {
    getElementById: (id: string) => parts[id] ?? null,
    querySelector: (q: string) => (q.startsWith("#") ? (parts[q.slice(1)] ?? null) : null),
  });
  const frames: (() => void)[] = [];
  const changed = new Map<Part, () => void>();
  const browser = {
    window: { innerWidth: 1920, innerHeight: 1080 },
    getComputedStyle: (node: Part) => ({
      visibility: node === hand && hand.classList.contains("quiet") ? "hidden" : "visible",
      getPropertyValue: () => "3px",
    }),
    MutationObserver: class {
      readonly notify: () => void;
      constructor(notify: () => void) {
        this.notify = notify;
      }
      observe(node: Part, options: MutationObserverInit): void {
        if (options.attributes && (!options.attributeFilter || options.attributeFilter.includes("class")))
          changed.set(node, this.notify);
      }
    },
    requestAnimationFrame: (fn: () => void) => frames.push(fn),
    cancelAnimationFrame: () => {},
  };
  jest.useFakeTimers();
  for (const [name, value] of Object.entries(browser))
    Object.defineProperty(globalThis, name, { value, configurable: true });
  const message = (text: string, perch: Part) => {
    const before = hand.className;
    handStrip(el("span", "say", { text }));
    if (hand.className !== before) changed.get(hand)?.();
    for (const fn of frames.splice(0)) fn();
    const feet = cat.getBoundingClientRect();
    const rim = perch.getBoundingClientRect();
    expect(feet.top + cat.offsetHeight).toBeWithin(rim.top, rim.top + 12);
    expect(feet.left).toBeWithin(rim.left, rim.left + 24);
  };
  try {
    const { initCat } = await import("./cat.ts");
    initCat();
    message("Not enough Coins", hand);
    message("", dock);
    message("Try again", hand);
  } finally {
    page.done();
    for (const name of [...Object.keys(browser), "worksShowHouse"]) Reflect.deleteProperty(globalThis, name);
    jest.useRealTimers();
  }
});
