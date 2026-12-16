/**
 * The page on a copy of a yard, for pictures beside the new renderer's: `yard.json` beside the page
 * (a stored yard's text, put there by hand and never in the repository), opened as a yard alone.
 * `window.yardLook(x, y, zoom)` holds the camera on a point of the yard (its pixels) at a zoom step.
 */
import { FACTORY } from "@sequoia-leaf/factory";
import { fromLeaf } from "@sequoia-leaf/kit/purse.ts";
import { makeCanvas, must } from "@sequoia-leaf/kit/util.ts";

import { floorOf, MARGIN } from "../src/art/ground.ts";
import { look, setYardZoom, zoom } from "../src/camera.ts";
import { layout } from "../src/layout.ts";
import { handsNow } from "../src/made-ground.ts";
import { S } from "../src/state.ts";
import { drawYardGround } from "../src/view/yard-ground.ts";

S.world = must(FACTORY.decode(await (await fetch("yard.json")).text(), new Map()), "a yard");
S.alone = true;
fromLeaf({ coins: 1_000_000_000, leaf: 0, version: 0 });
const page = must(await (await import("../src/main.ts")).page, "yard page");
page.hold(true, 0, 4000);
const rgb = (hex: string): number[] => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
Object.assign(window, {
  yardLook(x: number, y: number, step: number): string {
    setYardZoom(step);
    look(x, y, true);
    page.draw(4000);
    return `${S.view.z} ${S.world.land.w}x${S.world.land.h}`;
  },
  /** The yard's ground on the new renderer, baked once by today's art, over the page: camera at a yard tile, `scale` screen pixels a tile. */
  zoomBy(by: number): string {
    zoom(by, innerWidth / 2, innerHeight / 2);
    page.draw(4000);
    return `${S.view.z}`;
  },
  /** The yard's floor painted both ways, today's on the CPU and the shader's on the card: how many pixels differ, and a crop of each side by side on the screen. */
  floorBoth(cx: number, cy: number, w: number, h: number): string {
    const land = S.world.land;
    const cleared = handsNow(layout(S.world), S.clearing).cleared;
    const b = {
      x: -MARGIN.l,
      y: -MARGIN.t,
      w: land.w * 16 + MARGIN.l + MARGIN.r,
      h: land.h * 16 + MARGIN.t + MARGIN.b,
    };
    const at = floorOf(land);
    const cpu = makeCanvas(b.w, b.h);
    const img = cpu.g.createImageData(b.w, b.h);
    const px = new Uint8ClampedArray(img.data.buffer);
    for (let y = 0; y < b.h; y++)
      for (let x = 0; x < b.w; x++) {
        const [X, Y] = [b.x + x, b.y + y];
        const onMap = X >= 0 && Y >= 0 && X < land.w * 16 && Y < land.h * 16;
        const c = rgb(at(X, Y, onMap && !cleared(land.plot[Math.floor(Y / 16) * land.w + Math.floor(X / 16)] ?? -1)));
        px.set([c[0] ?? 0, c[1] ?? 0, c[2] ?? 0, 255], (y * b.w + x) * 4);
      }
    cpu.g.putImageData(img, 0, 0);
    const gpu = document.createElement("canvas");
    [gpu.width, gpu.height] = [b.w, b.h];
    const card = gpu.getContext("webgl2", { antialias: false, preserveDrawingBuffer: true });
    if (card === null) return "no WebGL2";
    drawYardGround(card, land, cleared, b);
    const got = new Uint8Array(b.w * b.h * 4);
    card.readPixels(0, 0, b.w, b.h, card.RGBA, card.UNSIGNED_BYTE, got);
    let differ = 0;
    for (let y = 0; y < b.h; y++)
      for (let x = 0; x < b.w; x++) {
        const k = ((b.h - 1 - y) * b.w + x) * 4;
        const j = (y * b.w + x) * 4;
        if (
          Math.abs((got[k] ?? 0) - (px[j] ?? 0)) +
            Math.abs((got[k + 1] ?? 0) - (px[j + 1] ?? 0)) +
            Math.abs((got[k + 2] ?? 0) - (px[j + 2] ?? 0)) >
          6
        )
          differ++;
      }
    const show = document.createElement("canvas");
    show.style.cssText = "position:fixed;inset:0;z-index:10000;image-rendering:pixelated;background:#000";
    [show.width, show.height] = [w * 2 + 8, h];
    const g = show.getContext("2d");
    if (g === null) return "no 2d";
    g.drawImage(cpu.c, cx - b.x, cy - b.y, w, h, 0, 0, w, h);
    g.drawImage(gpu, cx - b.x, cy - b.y, w, h, w + 8, 0, w, h);
    show.style.width = `${(w * 2 + 8) * 2}px`;
    show.style.height = `${h * 2}px`;
    document.body.append(show);
    return `${differ} of ${b.w * b.h} pixels differ (${((100 * differ) / (b.w * b.h)).toFixed(3)}%)`;
  },
  yardSize: (): number[] => [S.world.land.w, S.world.land.h, S.world.land.depot[0], S.world.land.depot[1]],
});
document.title = "ready";
