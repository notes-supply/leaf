import { expect, test } from "bun:test";

import { aPage, Part } from "@sequoia-leaf/kit/standin.ts";

test("the zoom bar measures a changed project, never a steady HUD", async () => {
  const page = aPage();
  const { measureAgain, measureRung, rungBar, rungHooks } = await import("./rungs.ts");
  let reads = 0;
  let bottom = 350;
  const track = Object.assign(new Part("aside"), {
    getClientRects: () => [1],
    getBoundingClientRect: () => {
      reads++;
      return { top: 50, right: 200, bottom };
    },
  });
  Object.assign(document, {
    getElementById: (id: string) => (id === "track" ? track : null),
    addEventListener: () => {},
  });
  Object.defineProperty(globalThis, "window", {
    value: Object.assign(new EventTarget(), { innerHeight: 800 }),
    configurable: true,
  });
  Object.defineProperty(globalThis, "getComputedStyle", {
    value: () => ({ visibility: "visible" }),
    configurable: true,
  });
  try {
    rungHooks.now = () => "yard";
    const refresh = rungBar();
    const nav = page.body.kids.find((n) => n.localName === "nav");
    if (!nav) throw Error("missing zoom bar");
    Object.assign(nav, { offsetHeight: 200 });
    refresh();
    measureRung();
    expect(nav.style.cssText).toBe("top: 362px; transform: none");
    reads = 0;
    for (let i = 0; i < 40; i++) {
      refresh();
      measureRung();
    }
    expect(reads).toBe(0);
    bottom = 150;
    measureAgain();
    measureRung();
    expect(nav.style.cssText).toBe("");
  } finally {
    page.done();
    for (const name of ["window", "getComputedStyle"]) Reflect.deleteProperty(globalThis, name);
  }
});
