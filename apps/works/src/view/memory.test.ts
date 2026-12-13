import { expect, test } from "bun:test";

import { CanvasCounts } from "./memory.ts";
import { cardBytes, forgetStorage, mipBytes, storage } from "./storage.ts";

test("detached art and attached canvases contribute their current pixels once", () => {
  const sheets = new CanvasCounts();
  const a = { width: 8, height: 8, isConnected: false };
  const b = { width: 16, height: 16, isConnected: true };
  sheets.made(a);
  sheets.made(b);
  expect(sheets.read([b])).toEqual({ canvases: 2, canvasPixels: 320, largestCanvasPixels: 256, canvasOverflow: 0 });
  a.width = 64;
  b.isConnected = false;
  expect(sheets.read([])).toMatchObject({ canvases: 2, canvasPixels: 768, largestCanvasPixels: 512 });
});

test("texture and buffer replacement count the current allocations until context loss", () => {
  const canvas = {};
  const gl = { canvas };
  expect(mipBytes(8, 2)).toBe((16 + 4 + 2 + 1) * 4);
  const own = storage(gl);
  own.textures.tiles = 400;
  own.textures.wide = mipBytes(8, 2);
  own.marks[0] = 100;
  own.marks[1] = 40;
  own.hedges[3] = 200;
  expect(cardBytes(canvas)).toMatchObject({ tileBytes: 400, glTextureBytes: 492, glBufferBytes: 340 });
  storage(gl).textures.tiles = 120;
  storage(gl).marks[0] = 5;
  expect(cardBytes(canvas)).toMatchObject({ tileBytes: 120, glTextureBytes: 212, glBufferBytes: 245 });
  forgetStorage(canvas);
  expect(cardBytes(canvas)).toEqual({ tileBytes: 0, glTextureBytes: 0, glBufferBytes: 0, glDepthBytes: 0 });
});
