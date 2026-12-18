import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { Painter } from "./painter.ts";
import { scope } from "./scope.ts";
import { FakeCard, standInCanvases } from "./standin-gl.ts";
import { must } from "./util.ts";

const card = new FakeCard();
const away = { take: (): void => undefined };
beforeAll(() => {
  away.take = standInCanvases(card);
});
afterAll(() => away.take());

function pic(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function open(): Painter {
  const p = must(Painter.open(pic(200, 100), scope()), "painter");
  card.clear();
  return p;
}

describe("the painter", () => {
  test("a browser without WebGL2 draws on its canvas", () => {
    card.has = false;
    expect(Painter.open(pic(10, 10), scope())?.atlas.size).toBe(0);
    card.has = true;
  });

  test("returns null only when neither context opens", () => {
    const surface = pic(8, 4);
    surface.getContext = () => null;
    expect(Painter.open(surface, scope())).toBeNull();
  });

  test("forcing 2D leaves WebGL unopened and reports the choice once", () => {
    const programs = card.programs;
    const choices: string[] = [];
    const surface = pic(8, 4);
    const p = Painter.open(surface, scope(), { force2d: true, fallback: (why) => choices.push(why) });
    expect(p?.canvas).toBe(surface);
    expect(choices).toEqual(["forced"]);
    expect(card.programs).toBe(programs);
  });

  test("a refused program opens a 2D painter on a fresh canvas", () => {
    for (const refuses of ["compile", "link"] as const) {
      card.refuses = refuses;
      expect(Painter.open(pic(10, 10), scope())?.atlas.size).toBe(0);
    }
    card.refuses = null;
    expect(Painter.open(pic(10, 10), scope())).not.toBeNull();
  });

  test("a restored card that refuses the program gives way to 2D and asks owners to repaint", () => {
    for (const refuses of ["compile", "link"] as const) {
      const p = open();
      const a = pic(16, 16);
      const told = { restored: 0, broken: 0 };
      p.restored(() => void told.restored++);
      p.broken(() => void told.broken++);
      card.lose();
      card.refuses = refuses;
      card.restore();
      card.refuses = null;
      card.clear();
      expect([p.lost, p.begin(null), told.restored, told.broken]).toEqual([false, true, 1, 0]);
      p.pic(a, 0, 0);
      p.rect(0, 0, 4, 4, "#ffffff");
      p.end();
      expect([card.batches.length, card.copied.length]).toEqual([0, 0]);
    }
  });

  test("preparing offscreen art sends no boxes and never evicts the current picture", () => {
    const p = open();
    const sprite = pic(16, 16);
    const large = pic(1024, 1024);
    p.begin(null);
    const before = p.atlas;
    p.prepare(sprite);
    p.prepare(large);
    p.prepare(sprite);
    expect(p.atlas).toEqual({ ...before, pictures: before.pictures + 1 });
    expect(p.sent.boxes).toBe(0);
    expect(p.sent.uploaded).toBe(256);
    p.pic(sprite, 0, 0);
    p.end();
    expect(p.sent.boxes).toBe(1);
    expect(p.sent.uploaded).toBe(256);
  });

  test("draws boxes in the order asked, in one batch while nothing but the boxes changes", () => {
    const p = open();
    const [a, b] = [pic(16, 16), pic(8, 24)];
    p.begin("#102030");
    p.pic(a, 10, 20);
    p.rect(0, 0, 5, 5, "#ff0000", 0.5);
    p.pic(b, 30, 40, 0.5);
    p.pic(a, 50, 60);
    p.end();
    expect(card.batches.length).toBe(1);
    const boxes = card.batches[0]?.boxes ?? [];
    expect(boxes.map((box) => [box.x, box.y, box.w, box.h])).toEqual([
      [10, 20, 16, 16],
      [0, 0, 5, 5],
      [30, 40, 8, 24],
      [50, 60, 16, 16],
    ]);
    expect([boxes[1]?.sx, boxes[1]?.sy, boxes[1]?.sw, boxes[1]?.sh]).toEqual([0, 0, 1, 1]);
    expect(boxes[1]?.tint.map((v) => Math.round(v * 100) / 100)).toEqual([0.5, 0, 0, 0.5]);
    expect(boxes[2]?.tint.map((v) => Math.round(v * 100) / 100)).toEqual([0.5, 0.5, 0.5, 0.5]);
  });

  test("indexed triangles carry the same boxes in the same order across a full buffer", () => {
    const paint = (p: Painter) => {
      p.begin("#102030");
      for (let i = 0; i < 4097; i++) p.rect(i + 0.25, 2, 1, 3, "#eafeff", 0.75);
      p.end();
    };
    paint(open());
    const expected = card.batches.flatMap((b) => b.boxes);
    const p = must(Painter.open(pic(200, 100), scope(), { indexBoxes: () => true }), "painter");
    card.clear();
    paint(p);
    expect(p.sent.boxes).toBe(expected.length);
    const corners = [0, 1, 2, 2, 1, 3];
    let seen = 0;
    for (const { indices, vertices } of card.triangles) {
      expect(indices.length).toBe((vertices.length / 4) * 6);
      expect(indices.every((v, i) => v === 4 * Math.floor(i / 6) + (corners[i % 6] ?? -1))).toBe(true);
      const batch = expected.slice(seen, seen + vertices.length / 4);
      expect(vertices).toEqual(batch.flatMap((box) => [box, box, box, box]));
      seen += vertices.length / 4;
    }
    expect(seen).toBe(expected.length);
  });

  test("a sheet and a wash keep their placement, tint and order even if the card refuses the plain programs", () => {
    for (const refuses of [null, "compile", "link"] as const) {
      const failures: string[] = [];
      const p = must(Painter.open(pic(200, 100), scope(), { plainFallback: (name) => failures.push(name) }), "painter");
      const sheet = p.sheet(64, 64, () => {});
      const draw = (plain: boolean) => {
        card.clear();
        p.begin(null, plain);
        const linked = card.programs;
        p.rect(5, 6, 3, 3, "#eaeaea");
        p.from(sheet, 0, 0, 64, 64, -8, 24);
        p.rect(0, 0, 200, 100, "#200e32", 0.167);
        p.disc(7, 9, 3);
        p.from(sheet, 0, 0, 64, 64, 0, 0, 0.5);
        p.end();
        expect(card.programs).toBe(linked);
        return card.batches.flatMap(({ from, blend, disc, boxes }) => boxes.map((box) => ({ from, blend, disc, box })));
      };
      const usual = draw(false);
      card.refuses = refuses;
      try {
        expect(draw(true)).toEqual(usual);
        expect(draw(true)).toEqual(usual);
        expect(failures).toEqual(refuses ? ["sheet"] : []);
      } finally {
        card.refuses = null;
      }
    }
  });

  test("shrinking a whole layer uses its full source, even when the filtering program cannot link", () => {
    for (const refuses of [null, "compile", "link"] as const) {
      const p = open();
      const layer = p.layer();
      p.begin(null);
      layer.begin(128, 112);
      layer.end();
      card.refuses = refuses;
      try {
        p.shrink(layer, 7, 9, 120, 105);
        const linked = card.programs;
        p.shrink(layer, 127, 9, 120, 105);
        p.end();
        expect(card.programs).toBe(linked);
        expect(card.batches.flatMap((b) => b.boxes).map((b) => [b.x, b.y, b.w, b.h, b.sw, b.sh])).toEqual([
          [7, 9, 120, 105, 128, 112],
          [127, 9, 120, 105, 128, 112],
        ]);
      } finally {
        card.refuses = null;
      }
    }
  });

  test("copies a picture to the atlas once, and draws it from where it was copied", () => {
    const p = open();
    const a = pic(16, 16);
    p.begin(null);
    p.pic(a, 0, 0);
    p.pic(a, 20, 0);
    p.part(a, 4, 2, 8, 6, 40, 0);
    p.end();
    const copies = card.copied.filter((c) => c.pic === a);
    expect(copies.length).toBe(1);
    const at = must(copies[0], "copy");
    const boxes = card.batches.flatMap((b) => b.boxes);
    expect(boxes.map((box) => [box.sx, box.sy, box.sw, box.sh])).toEqual([
      [at.x, at.y, 16, 16],
      [at.x, at.y, 16, 16],
      [at.x + 4, at.y + 2, 8, 6],
    ]);
    expect(at.x + at.y).toBeGreaterThan(0);
  });

  test("lays a part of a sheet at another size: one box from the part asked, as large as asked on the picture", () => {
    const p = open();
    const sheet = p.sheet(512, 256, () => {});
    p.begin(null);
    p.stretchFrom(sheet, 256, 0, 256, 256, 10, 20, 128, 128);
    p.stretchFrom(sheet, 0, 0, 256, 256, -64, 0, 512, 512);
    p.end();
    const boxes = card.batches.flatMap((b) => b.boxes).map((b) => [b.x, b.y, b.w, b.h, b.sx, b.sy, b.sw, b.sh]);
    expect(boxes).toEqual([
      [10, 20, 128, 128, 256, 0, 256, 256],
      [-64, 0, 512, 512, 0, 0, 256, 256],
    ]);
  });

  test("ends a batch where the texture, the blending, the round mask or the picture drawn on changes, and nowhere else", () => {
    const p = open();
    const a = pic(16, 16);
    const sheet = p.sheet(64, 64, () => {});
    const layer = p.layer();
    p.begin(null);
    p.pic(a, 0, 0);
    p.from(sheet, 0, 0, 64, 64, 0, 0);
    p.pic(a, 1, 0);
    p.blend("add");
    p.pic(a, 2, 0);
    p.blend("add");
    p.pic(a, 3, 0);
    p.blend("over");
    p.disc(5, 5, 3);
    p.pic(a, 4, 0);
    p.disc();
    layer.begin(32, 32);
    p.pic(a, 5, 0);
    layer.end();
    p.from(layer, 0, 0, 32, 32, 6, 0);
    p.end();
    const atlas = must(
      card.copied.find((c) => c.pic === a),
      "copy",
    ).onto;
    expect(
      card.batches.map((b) => [
        b.from === atlas ? "atlas" : "other",
        b.onto === null,
        b.blend,
        b.boxes.map((x) => x.x),
      ]),
    ).toEqual([
      ["atlas", true, "ONE ONE_MINUS_SRC_ALPHA", [0]],
      ["other", true, "ONE ONE_MINUS_SRC_ALPHA", [0]],
      ["atlas", true, "ONE ONE_MINUS_SRC_ALPHA", [1]],
      ["atlas", true, "ONE ONE", [2, 3]],
      ["atlas", true, "ONE ONE_MINUS_SRC_ALPHA", [4]],
      ["atlas", false, "ONE ONE_MINUS_SRC_ALPHA", [5]],
      ["other", true, "ONE ONE_MINUS_SRC_ALPHA", [6]],
    ]);
    expect(card.batches[4]?.disc).toEqual([5, 5, 3]);
    expect(card.batches[5]?.disc).toEqual([0, 0, -1]);
    const drawnOn = card.batches[5]?.onto ?? -1;
    expect(card.batches[6]?.from).toBe(drawnOn);
    expect(card.textures.has(drawnOn)).toBe(true);
    layer.release();
    expect(card.textures.has(drawnOn)).toBe(false);
    card.clear();
    layer.begin(32, 16);
    p.pic(a, 0, 0);
    layer.end();
    const again = must(card.textures.get(card.batches[0]?.onto ?? -1), "the layer's texture");
    expect([again.w, again.h]).toEqual([32, 16]);
  });

  test("a layer drawn into at a half takes twice as much in each of its pixels, and says so to a program of the caller's own", () => {
    const p = open();
    const layer = p.layer();
    const scales: number[] = [];
    p.begin(null);
    layer.begin(64, 32, undefined, 0.5);
    p.custom((_, frame) => scales.push(frame.scale, frame.w, frame.h));
    layer.end();
    p.custom((_, frame) => scales.push(frame.scale));
    p.end();
    expect(scales).toEqual([0.5, 64, 32, p.scale]);
  });

  test("starts the atlas again, larger, when it is full: what was gathered is drawn first, and every picture is copied again when next drawn", () => {
    const p = open();
    const first = pic(600, 600);
    const second = pic(600, 600);
    p.begin(null);
    p.pic(first, 0, 0);
    expect(p.atlas).toEqual({ size: 1024, pictures: 2, turns: 0 });
    p.pic(second, 1, 0);
    expect(p.atlas).toEqual({ size: 2048, pictures: 2, turns: 1 });
    p.pic(first, 2, 0);
    p.end();
    expect(card.batches.map((b) => b.boxes.map((x) => x.x))).toEqual([[0], [1, 2]]);
    expect(card.batches[0]?.from).not.toBe(card.batches[1]?.from ?? -1);
    expect(card.copied.filter((c) => c.pic === first).length).toBe(2);
    const atlas = must(card.textures.get(card.batches[1]?.from ?? -1), "atlas");
    expect([atlas.w, atlas.h]).toEqual([2048, 2048]);
  });

  test("draws nothing while the card is lost, and when it returns makes everything again and tells who keeps sheets", () => {
    const p = open();
    const a = pic(16, 16);
    const told = { times: 0, emptied: 0 };
    const sheet = p.sheet(64, 64, () => void told.emptied++);
    sheet.put(pic(64, 64), 0, 0);
    p.restored(() => void told.times++);
    p.begin(null);
    p.pic(a, 0, 0);
    p.end();
    const programs = card.programs;
    card.lose();
    card.clear();
    expect(p.lost).toBe(true);
    expect(p.begin(null)).toBe(false);
    p.pic(a, 0, 0);
    p.end();
    expect([card.batches.length, card.copied.length]).toEqual([0, 0]);
    card.restore();
    expect([p.lost, told.times, told.emptied, card.programs > programs]).toEqual([false, 1, 1, true]);
    expect(p.begin(null)).toBe(true);
    p.pic(a, 0, 0);
    p.from(sheet, 0, 0, 64, 64, 0, 0);
    p.end();
    expect(card.copied.filter((c) => c.pic === a).length).toBe(1);
    expect(card.batches.length).toBe(2);
    for (const b of card.batches) expect(card.textures.has(b.from)).toBe(true);
    const tex = must(card.textures.get(card.batches[1]?.from ?? -1), "sheet");
    expect([tex.w, tex.h]).toEqual([64, 64]);
  });

  test("says whether the card was behind as a frame began: the frame before last not drawn; told only once asked, after frames that copied nothing up, and never after the card is lost", () => {
    const p = open();
    const frame = (copy?: HTMLCanvasElement): boolean | null => {
      p.begin(null);
      if (copy) p.pic(copy, 0, 0);
      p.end();
      return p.behind;
    };
    for (let k = 0; k < 5; k++) {
      p.begin(null);
      p.end();
    }
    expect(card.fences.size).toBe(0);
    expect(p.behind).toBeNull();
    const told: (boolean | null)[] = [];
    for (let k = 0; k < 5; k++) {
      card.catchUp();
      told.push(frame());
    }
    expect(told).toEqual([null, null, null, false, false]);
    card.catchUp();
    expect(frame()).toBe(false);
    expect(frame()).toBe(true);
    for (let k = 0; k < 20; k++) expect(frame()).toBe(true);
    expect(card.fences.size).toBeLessThanOrEqual(3);
    expect(frame(pic(32, 32))).toBe(true);
    expect([frame(), frame(), frame(), frame(), frame()]).toEqual([null, null, null, null, true]);
    card.catchUp();
    expect(frame()).toBe(false);
    card.lose();
    expect(p.behind).toBeNull();
    card.restore();
    for (let k = 0; k < 3; k++) {
      card.catchUp();
      expect(frame()).toBeNull();
    }
    card.catchUp();
    expect(frame()).toBe(false);
  });
});
