/**
 * How the chooser's map is drawn and moved, without a browser: a site's outline as rings (holes and
 * all, the area its tiles hold) and made plainer within its tolerance; the view kept to the town as
 * it pans and zooms; and the gestures that move it (a tap, a drag, two fingers, the wheel).
 */
import { describe, expect, test } from "bun:test";

import { scope } from "@sequoia-leaf/kit/scope.ts";
import { Outline } from "@sequoia-leaf/land";

import { moveMap } from "./gestures.ts";
import { AGAIN_MS, cardDue, offered } from "./offer.ts";
import { plainer, type Ring, ringsOf } from "./shape.ts";
import { type Bounds, furthest, kept, NEAREST, panned, showing, tileAt, type View, zoomed } from "./view.ts";

/** The area a ring holds, by the shoelace: positive round the way the site's edge is walked. */
function area(r: Ring): number {
  let a = 0;
  const n = r.length / 2;
  for (let k = 0; k < n; k++) {
    const j = (k + 1) % n;
    a += (r[k * 2] ?? 0) * (r[j * 2 + 1] ?? 0) - (r[j * 2] ?? 0) * (r[k * 2 + 1] ?? 0);
  }
  return a / 2;
}

/** An outline from rows of `#` and `.`. */
function drawn(rows: readonly string[]): Outline {
  const runs: number[] = [];
  rows.forEach((row, y) => {
    for (const m of row.matchAll(/#+/g)) runs.push(y, m.index ?? 0, (m.index ?? 0) + m[0].length);
  });
  return new Outline(rows[0]?.length ?? 0, rows.length, runs);
}

describe("a site's outline as rings", () => {
  test("a box is one ring of four corners", () => {
    const rings = ringsOf(drawn(["###", "###"]));
    expect(rings.map((r) => Array.from(r))).toEqual([[0, 0, 3, 0, 3, 2, 0, 2]]);
  });

  test("its rings hold the tiles it holds, a hole a ring the other way round", () => {
    const o = drawn(["#####", "#...#", "#.#.#", "#...#", "#####", "..##."]);
    const rings = ringsOf(o);
    expect(rings.length).toBe(3);
    expect(rings.reduce((s, r) => s + area(r), 0)).toBe(o.tiles);
  });

  test("two tiles meeting at a corner are two rings", () => {
    expect(ringsOf(drawn(["#.", ".#"])).length).toBe(2);
  });

  test("made plainer, it keeps fewer points, every one it drops within the tolerance", () => {
    // A staircase down a slope: many corners, nearly a straight line.
    const rows = Array.from({ length: 40 }, (_, y) => "#".repeat(y + 1).padEnd(40, "."));
    const [ring] = ringsOf(drawn(rows));
    if (ring === undefined) throw new Error("no ring");
    const plain = plainer(ring, 1);
    expect(plain.length).toBeLessThan(ring.length / 4);
    expect(Math.abs(area(plain) - area(ring))).toBeLessThan(40);
    expect(plainer(ring, 0)).toBe(ring);
  });
});

describe("the view, kept to the town", () => {
  const town: Bounds = { x0: 0, y0: 0, x1: 4000, y1: 3000 };
  const v: View = { x: 2000, y: 1500, scale: 1, w: 400, h: 800 };

  test("never further out than the whole town, never nearer than a street, its middle on the town", () => {
    expect(kept({ ...v, scale: 0.001 }, town).scale).toBe(furthest(town, 400, 800));
    expect(kept({ ...v, scale: 99 }, town).scale).toBe(NEAREST);
    expect(kept({ ...v, x: -500, y: 9999 }, town)).toMatchObject({ x: 0, y: 3000 });
  });

  test("a zoom keeps the tile under the pointer where it was", () => {
    const before = tileAt(v, 100, 600);
    const after = zoomed(v, town, 2, 100, 600);
    expect(after.scale).toBe(2);
    expect(tileAt(after, 100, 600)).toEqual(before);
  });

  test("a drag moves the land with the finger", () => {
    expect(panned(v, town, 50, -20)).toMatchObject({ x: 1950, y: 1520 });
  });

  test("a site shown whole, with room round it", () => {
    const s = showing(v, town, { x0: 1000, y0: 1000, x1: 1200, y1: 1100 });
    expect(s).toMatchObject({ x: 1100, y: 1050 });
    expect(s.scale).toBeCloseTo((400 * 0.8) / 200);
  });
});

/** A canvas at (10, 20) on the screen that hears pointers and holds them. */
class Canvas extends EventTarget {
  getBoundingClientRect(): { left: number; top: number } {
    return { left: 10, top: 20 };
  }
  setPointerCapture(): void {}
}

function moving() {
  const told: string[] = [];
  const canvas = new Canvas();
  moveMap(scope(), canvas, {
    pan: (dx, dy) => told.push(`pan ${dx},${dy}`),
    zoom: (by, sx, sy) => told.push(`zoom ${by.toFixed(2)} at ${sx},${sy}`),
    tap: (sx, sy) => told.push(`tap ${sx},${sy}`),
  });
  const send = (type: string, pointerId: number, x: number, y: number): void => {
    canvas.dispatchEvent(Object.assign(new Event(type), { pointerId, clientX: x, clientY: y }));
  };
  return { told, send, canvas };
}

describe("moving the map", () => {
  test("a press that hardly moves is a tap where it went down, on the canvas", () => {
    const { told, send } = moving();
    send("pointerdown", 1, 110, 220);
    send("pointermove", 1, 112, 221);
    send("pointerup", 1, 112, 221);
    expect(told).toEqual(["pan 2,1", "tap 100,200"]);
  });

  test("a drag pans and is no tap", () => {
    const { told, send } = moving();
    send("pointerdown", 1, 110, 220);
    send("pointermove", 1, 160, 220);
    send("pointerup", 1, 160, 220);
    expect(told).toEqual(["pan 50,0"]);
  });

  test("two fingers pinch about their middle, and lifting them is no tap", () => {
    const { told, send } = moving();
    send("pointerdown", 1, 110, 120);
    send("pointerdown", 2, 210, 120);
    send("pointermove", 2, 310, 120);
    send("pointerup", 2, 310, 120);
    send("pointerup", 1, 110, 120);
    expect(told).toEqual(["pan 50,0", "zoom 2.00 at 200,100"]);
  });

  test("a press cancelled, or its hold lost, is no tap", () => {
    const { told, send } = moving();
    send("pointerdown", 1, 110, 220);
    send("pointercancel", 1, 110, 220);
    send("pointerdown", 2, 110, 220);
    send("lostpointercapture", 2, 110, 220);
    expect(told).toEqual([]);
  });

  test("the wheel zooms about the pointer", () => {
    const { told, canvas } = moving();
    canvas.dispatchEvent(Object.assign(new Event("wheel"), { deltaY: -100, deltaMode: 0, clientX: 60, clientY: 70 }));
    expect(told).toEqual(["zoom 1.20 at 50,50"]);
  });
});

describe("when a home is offered", () => {
  test("choosing one to the owner of a yard on the guild land, moving it to the owner of a yard in its home, while the country is open", () => {
    expect(offered({ open: true, visiting: false, alone: false, landId: undefined })).toBe("choose");
    expect(offered({ open: true, visiting: false, alone: false, landId: "ab12" })).toBe("move");
    expect(offered({ open: false, visiting: false, alone: false, landId: undefined })).toBeNull();
    expect(offered({ open: false, visiting: false, alone: false, landId: "ab12" })).toBeNull();
    expect(offered({ open: true, visiting: true, alone: false, landId: "ab12" })).toBeNull();
    expect(offered({ open: true, visiting: false, alone: true, landId: undefined })).toBeNull();
  });

  test("the card comes the first time, and once a day after it is put off", () => {
    const now = 1_800_000_000_000;
    expect(cardDue(null, now)).toBe(true);
    expect(cardDue(String(now - 1000), now)).toBe(false);
    expect(cardDue(String(now - AGAIN_MS), now)).toBe(true);
    expect(cardDue("not a time", now)).toBe(true);
  });
});
