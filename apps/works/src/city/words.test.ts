import { expect, test } from "bun:test";

import { Scope } from "@sequoia-leaf/kit/scope.ts";
import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";
import { aPage } from "@sequoia-leaf/kit/standin.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

const restore = standInCanvases(new FakeCard());
const { Targets, Words } = await import("./words.ts");
const { postBoxes } = await import("../country/post-boxes.ts");
const { boxesAt } = await import("../country/post.ts");
const { S, toPage } = await import("../state.ts");
const { g } = makeCanvas(1920, 1080);
restore();

test("a landing sign that rises between pointer down and up still answers the same press", () => {
  const page = aPage(),
    scope = new Scope();
  try {
    const targets = new Targets(scope, document.createElement("canvas"));
    const at = { x: 1184, y: 604 };
    const frame = (bob: number, label = "Downstairs") => {
      targets.hits.length = 0;
      const words = new Words(g, 3, targets, (p) => ({ x: at.x + 4 * p.x, y: at.y + 4 * p.y }));
      words.sign(
        { label, key: "E", press: () => picked.push(label) },
        words.project({ x: 0, y: 23 }),
        { x: 0, y: 14 },
        bob,
        1,
      );
    };
    const picked: string[] = [];
    const point = { pointerId: 1, button: 0, clientX: at.x - 1, clientY: at.y + 70 };
    frame(-9);
    expect(targets.down(point)).toBeTrue();
    frame(0);
    expect(targets.up({ ...point, type: "pointerup" })).toBeTrue();
    expect(picked).toEqual(["Downstairs"]);
    frame(-9);
    targets.down(point);
    frame(0, "Upstairs");
    targets.up({ ...point, type: "pointerup" });
    frame(-9);
    targets.down(point);
    targets.up({ ...point, clientX: 15, type: "pointerup" });
    targets.down(point);
    targets.up({ ...point, type: "pointercancel" });
    expect(picked).toEqual(["Downstairs"]);
  } finally {
    scope.close();
    page.done();
  }
});

test("a double tap can repeat an instrument key but cannot take or hang the sign in the same spot", () => {
  const page = aPage(),
    scope = new Scope();
  try {
    const targets = new Targets(scope, document.createElement("canvas"));
    const presses: string[] = [];
    const tap = (label: string, x = 53) => {
      targets.hits.length = 0;
      targets.add({ label, key: "1", press: () => presses.push(label) }, { x: 0, y: 0, w: 240, h: 120 });
      const point = { pointerId: 1, button: 0, clientX: x, clientY: 20 };
      expect(targets.down(point)).toBeTrue();
      targets.up({ ...point, type: "pointerup" });
    };
    tap("Do");
    tap("Do");
    tap("Take Songbird", 56);
    tap("Take Songbird", 24);
    tap("Hang at depot", 23);
    expect(presses).toEqual(["Do", "Do", "Take Songbird"]);
  } finally {
    scope.close();
    page.done();
  }
});

test("a letter goes to the same painted box after a resize and a tap can never post after we leave", () => {
  const page = aPage(),
    scope = new Scope(),
    original = { ...S.view };
  try {
    const targets = new Targets(scope, document.createElement("canvas"));
    const town = { name: "Dale", id: 2, kind: "harbour", node: 0, square: { x: 4, y: 3, w: 20, h: 14 } } as const;
    const sent: number[] = [];
    const paint = postBoxes((i) => sent.push(i));
    for (const dpr of [1, 2]) {
      Object.assign(S.view, { dpr, z: dpr * 1.6 });
      expect(paint(g, 2, targets, town)).toBe(true);
      for (const { box, x, y, name } of boxesAt(town)) {
        const p = toPage(x * 16, y * 16 - 14);
        const point = { pointerId: 1, button: 0, clientX: p.x + 18, clientY: p.y };
        expect(targets.at(p.x, p.y)?.label).toBe(name + " box");
        expect(targets.down(point)).toBe(true);
        paint(g, 2, targets, town);
        targets.up({ ...point, type: "pointerup" });
        expect(sent.at(-1)).toBe(box);
        targets.down(point);
        targets.dismiss();
        targets.up({ ...point, type: "pointerup" });
        expect(targets.at(p.x, p.y)).toBeUndefined();
        paint(g, 2, targets, town);
      }
    }
    expect(sent).toEqual([0, 1, 2, 0, 1, 2]);
  } finally {
    Object.assign(S.view, original);
    scope.close();
    page.done();
  }
});
