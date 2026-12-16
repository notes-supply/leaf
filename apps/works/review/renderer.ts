/** A readback of the game canvas immediately after a deterministic frame, before the browser presents it. */
import { bareLand } from "@sequoia-leaf/factory/test/land.ts";
import type { Sheet } from "@sequoia-leaf/kit/painter.ts";
import { fromLeaf } from "@sequoia-leaf/kit/purse.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { must } from "@sequoia-leaf/kit/util.ts";

import { makeGround } from "../src/art/ground.ts";
import { look } from "../src/camera.ts";
import type { Box } from "../src/ground-source.ts";
import { layout } from "../src/layout.ts";
import { floorRects, type GroundOnCard, handsOf, letFloorGo, madeFor, partsIn } from "../src/made-ground.ts";
import { onSheet } from "../src/map/plan-sheet.ts";
import { picture, stage } from "../src/picture.ts";
import { makePlan, paintPlan, sheetPlan } from "../src/plan.ts";
import { S, toPage } from "../src/state.ts";
import { YardFloor } from "../src/view/yard-ground.ts";
import { aisle, row, start } from "./aisle.ts";

/** Compare the floor alone, including the crowns and shadows crossing cell edges. */
function checkFloor(): void {
  const w = 1920,
    h = 911;
  const gl = must(new OffscreenCanvas(w, h).getContext("webgl2", { antialias: false }), "floor card");
  const floor = new YardFloor();
  const frame = { w, h, up: true, scale: 1, originX: 0, originY: 0, disc: [0, 0, -1] as const };
  const box = { x: 64, y: 416, w, h };
  const from = { cleared: (n: number) => n % 2 === 0, whose: "alternate", sited: true, wipe: true };
  const read = (parts: readonly Box[]) => {
    gl.clear(gl.COLOR_BUFFER_BIT);
    for (const part of parts)
      if (!floor.draw(gl, frame, S.world.land, from, box.x, box.y, part)) throw Error("No floor");
    const pixels = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    if (gl.getError() !== gl.NO_ERROR || !pixels.some(Boolean)) throw Error("No floor pixels");
    return pixels;
  };
  const cells = partsIn(box, box);
  for (const fresh of [cells, cells.filter((_, i) => i % 5 !== 1)]) {
    const before = read(fresh);
    const after = read(floorRects(fresh));
    if (before.some((v, i) => v !== after[i])) throw Error("Joining parts changed the floor");
  }
}

/** A new yard has transparent land where the previous one had forest. No old pixels may show through. */
function checkRepaint(gl: WebGL2RenderingContext): void {
  const { p } = must(stage.on);
  const w = Math.min(256, gl.drawingBufferWidth);
  const h = Math.min(256, gl.drawingBufferHeight);
  const view = { x: 0, y: 0, w, h };
  const read = (floor: GroundOnCard, owned: boolean) => {
    p.origin(0, 0);
    p.begin(null);
    const hands = handsOf(1, () => owned);
    floor.prepare?.(view, hands);
    floor.lay(view, hands);
    p.end();
    const pixels = new Uint8Array(w * h * 4);
    gl.readPixels(0, gl.drawingBufferHeight - h, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    if (floor.memory.cpuFloor || gl.getError() !== gl.NO_ERROR) throw Error("No card floor to compare");
    return pixels;
  };
  const forest = makeGround(bareLand(32, 32, [], [16, 16]));
  const site = makeGround(bareLand(24, 24, [], [12, 12]), true);
  // Compare just the floor. Trees can finish on a later frame.
  forest.drawThings = site.drawThings = () => true;
  const next = madeFor(site, p);
  const before = read(madeFor(forest, p), true);
  letFloorGo(forest, next);
  const moved = read(next, false);
  const cleared = read(next, true);
  if (!before.some((v, i) => v !== moved[i]) || !moved.some((v, i) => v !== cleared[i])) throw Error("No floor change");
  for (const [owned, reused] of [
    [false, moved],
    [true, cleared],
  ] as const) {
    next.drop();
    const fresh = read(next, owned);
    if (fresh.some((v, i) => v !== reused[i])) throw Error("Reused floor differs from fresh floor");
  }
  next.drop();
}

/** Compare the aisle through both texture upload paths, including transparent pixels. */
function checkPlans(gl: WebGL2RenderingContext): void {
  const { p } = must(stage.on);
  const y = S.world;
  const L = layout(y);
  const w = gl.drawingBufferWidth;
  const h = gl.drawingBufferHeight;
  p.scale = 1;
  const read = (sheet: Sheet, x: number, y0: number) => {
    p.origin(0.375, -0.25);
    p.begin(null);
    p.from(sheet, 0, 0, sheet.w, sheet.h, x, y0);
    p.end();
    const pixels = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    if (gl.getError() !== gl.NO_ERROR || !pixels.some(Boolean)) throw Error("No plan pixels");
    return pixels;
  };
  for (const px of [2, 3, 4, 6, 8]) {
    const pic = paintPlan(makePlan(px, true), y, L);
    const full = p.sheet(pic.width, pic.height, () => {});
    full.put(pic, 0, 0);
    const plan = sheetPlan(px, y.land);
    paintPlan(plan, y, L);
    for (const pos of [0, 0.5, 1, 0]) {
      const dx = Math.floor((w - pic.width) * pos);
      const dy = Math.floor((h - pic.height) * pos);
      const before = read(full, dx, dy);
      const after = read(onSheet(p, plan, dx, dy, [w, h]), dx, dy);
      if (before.some((v, i) => v !== after[i])) throw Error("Plan pixels changed at " + px + " / " + pos);
    }
    p.drop(full);
    p.drop(must(plan.card).sheet);
  }
}

async function check(): Promise<string> {
  S.world = aisle();
  S.alone = true;
  fromLeaf({ coins: 1_000_000_000, leaf: 0, version: 0 });
  const page = must(await (await import("../src/main.ts")).page, "yard page");
  page.hold(true, 0, 4);
  look(start * 16 + 8, row * 16 + 10, true);
  const sc = scope();
  try {
    await document.fonts.ready;
    const frame = () => new Promise<void>((done) => sc.frame(() => done()));
    await frame();
    const surface = picture.canvas;
    const canvas = surface.getContext("2d");
    const card = canvas ? null : surface.getContext("webgl2");
    const backend = new URLSearchParams(location.search).get("expect");
    if (backend === "canvas" && !canvas) throw new Error("Expected Canvas 2D");
    if (backend === "swiftshader") {
      const deviceCard = must(card, "WebGL2");
      const ext = must(deviceCard.getExtension("WEBGL_debug_renderer_info"), "renderer name");
      const device = String(deviceCard.getParameter(ext.UNMASKED_RENDERER_WEBGL));
      if (!device.includes("SwiftShader")) throw new Error("Expected SwiftShader, got " + device);
    }
    const area = surface.getBoundingClientRect();
    const pixel = new Uint8Array(4);
    const art = [
      ["ground", start * 16 + 8, (row + 1) * 16 + 8, 143, 102, 72],
      ["mill", (start + 1) * 16 + 7, (row - 1) * 16 + 6, 240, 204, 132],
      ["belt", start * 16, (row + 2) * 16 + 1, 26, 15, 31],
      ["brick", start * 16 + 2, (row + 2) * 16 + 5, 232, 152, 135],
    ] as const;
    const sample = (): string | null => {
      page.draw(4000);
      for (const [name, x, y, r, g, b] of art) {
        const at = toPage(x + 0.5, y + 0.5);
        const px = Math.floor(((at.x - area.x) * surface.width) / area.width);
        const py = Math.floor(((at.y - area.y) * surface.height) / area.height);
        if (canvas) pixel.set(canvas.getImageData(px, py, 1, 1).data);
        else card?.readPixels(px, surface.height - 1 - py, 1, 1, card.RGBA, card.UNSIGNED_BYTE, pixel);
        if (
          Math.max(
            Math.abs((pixel[0] ?? -255) - r),
            Math.abs((pixel[1] ?? -255) - g),
            Math.abs((pixel[2] ?? -255) - b),
          ) > 3 ||
          pixel[3] !== 255
        )
          return name + " pixel was " + pixel.join(",");
      }
      return null;
    };
    // Only the visible ground has to finish painting to check these four places.
    const until = performance.now() + 3000;
    for (let missing = sample(); missing; missing = sample()) {
      if (performance.now() >= until) throw new Error(missing);
      // oxlint-disable-next-line no-await-in-loop -- give the floor its next frame
      await frame();
    }
    if (card && (card.isContextLost() || card.getError() !== card.NO_ERROR))
      throw new Error("WebGL failed during drawing");
    if (card) {
      checkFloor();
      checkRepaint(card);
      checkPlans(card);
    }
    return "ok";
  } finally {
    sc.close();
  }
}

const result = await check().catch((error: unknown) => String(error));
await fetch("/result", { method: "POST", body: result });
