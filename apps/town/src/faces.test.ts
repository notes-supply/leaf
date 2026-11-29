import { afterEach, describe, expect, test } from "bun:test";

import { blankCanvas, noCanvas } from "@sequoia-leaf/kit/standin.ts";

import { cutFace, flushOutsideDoor, whenOutsideDoor } from "./faces.ts";

describe("faces and door defer queue", () => {
  afterEach(() => {
    noCanvas();
  });

  test("cutFace produces an 8x8 canvas without baking a full body", () => {
    blankCanvas();
    const sheet = document.createElement("canvas");
    sheet.width = 64;
    sheet.height = 64;
    const face = cutFace(sheet);
    expect(face.width).toBe(8);
    expect(face.height).toBe(8);
  });

  test("whenOutsideDoor runs immediately in town and defers while a door is open", () => {
    const classes = new Set<string>();
    Object.assign(globalThis, {
      document: { body: { classList: { contains: (c: string) => classes.has(c) } } },
    });
    const ran: string[] = [];
    whenOutsideDoor(() => ran.push("town"));
    expect(ran).toEqual(["town"]);

    classes.add("inside");
    whenOutsideDoor(() => ran.push("deferred-1"));
    whenOutsideDoor(() => ran.push("deferred-2"));
    expect(ran).toEqual(["town"]);

    classes.delete("inside");
    flushOutsideDoor();
    expect(ran).toEqual(["town", "deferred-1", "deferred-2"]);
    // Second flush is a no-op.
    flushOutsideDoor();
    expect(ran).toEqual(["town", "deferred-1", "deferred-2"]);
  });
});
