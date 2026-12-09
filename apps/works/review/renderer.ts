/** A readback of the game canvas immediately after a deterministic frame, before the browser presents it. */
import { fromLeaf } from "@sequoia-leaf/kit/purse.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { must } from "@sequoia-leaf/kit/util.ts";

import { look } from "../src/camera.ts";
import { picture, pictureSize } from "../src/picture.ts";
import { S, toPage } from "../src/state.ts";
import { aisle, row, start } from "./aisle.ts";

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
        // The picture is the canvas's bottom-left corner (`pictureSize`), the canvas's box the picture alone.
        const size = pictureSize();
        const px = Math.floor(((at.x - area.x) * size.w) / area.width);
        const py = Math.floor(((at.y - area.y) * size.h) / area.height);
        if (canvas) pixel.set(canvas.getImageData(px, py, 1, 1).data);
        else card?.readPixels(px, size.h - 1 - py, 1, 1, card.RGBA, card.UNSIGNED_BYTE, pixel);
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
    return "ok";
  } finally {
    sc.close();
  }
}

const result = await check().catch((error: unknown) => String(error));
await fetch("/result", { method: "POST", body: result });
