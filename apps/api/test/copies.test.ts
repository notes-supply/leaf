import { describe, expect, it } from "bun:test";

import { Copies } from "../src/play/copies.ts";

const copy = (text: string) => ({ text });

describe("the copies held past their lanes", () => {
  it("give a copy back once, taken out, and none for a state never held", () => {
    const copies = new Copies<{ text: string }>(100);
    const a = copy("aaaa");
    copies.put("a", a);

    expect(copies.take("a")).toBe(a);
    expect(copies.take("a")).toBeUndefined();
    expect(copies.take("b")).toBeUndefined();
    expect(copies.size).toBe(0);
  });

  it("let go of the copy used least lately once they are more than the most, counted whatever their text's size", () => {
    const copies = new Copies<{ text: string }>(2);
    copies.put("a", copy("a"));
    copies.put("b", copy("b".repeat(10_000)));
    const a = copies.take("a");
    if (a !== undefined) copies.put("a", a);
    copies.put("c", copy("c"));

    expect([copies.take("b"), copies.take("a")?.text, copies.take("c")?.text]).toEqual([undefined, "a", "c"]);
  });

  it("hold a state's newer copy in place of its older, counted once", () => {
    const copies = new Copies<{ text: string }>(10);
    copies.put("a", copy("aaaa"));
    copies.put("a", copy("aaaaaa"));

    expect(copies.size).toBe(1);
    expect(copies.take("a")?.text).toBe("aaaaaa");
  });
});
