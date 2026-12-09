/** Check one box of the actual picture before the yard covers it. A GPU read waits on a fence
 * across frames so reporting a broken painter doesn't stall one that is drawing normally. */
import type { Painter } from "@sequoia-leaf/kit/painter.ts";
import { report } from "@sequoia-leaf/kit/report.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";

const unreadable = (): void => report("error", "Works painter could not read its drawing check");
function check(pixel: Uint8Array | Uint8ClampedArray): void {
  if (pixel[0] !== 255 || pixel[1] !== 0 || pixel[2] !== 255 || pixel[3] !== 255)
    report("error", "Works painter failed its drawing check");
}

function readCard(card: WebGL2RenderingContext, sc: Scope, scale: number): void {
  const buf = card.createBuffer();
  if (!buf) return unreadable();
  card.bindBuffer(card.PIXEL_PACK_BUFFER, buf);
  card.bufferData(card.PIXEL_PACK_BUFFER, 4, card.STREAM_READ);
  card.readPixels(0, card.drawingBufferHeight - 1, 1, 1, card.RGBA, card.UNSIGNED_BYTE, 0);
  card.bindBuffer(card.PIXEL_PACK_BUFFER, null);
  const fence = card.fenceSync(card.SYNC_GPU_COMMANDS_COMPLETE, 0);
  card.enable(card.SCISSOR_TEST);
  card.scissor(0, card.drawingBufferHeight - scale, scale, scale);
  card.clear(card.COLOR_BUFFER_BIT);
  card.disable(card.SCISSOR_TEST);
  const done = sc.hold(() => {
    if (card.isContextLost()) return;
    card.deleteSync(fence);
    card.deleteBuffer(buf);
  });
  if (!fence) {
    unreadable();
    return done();
  }
  const until = performance.now() + 10_000;
  const read = (): void => {
    if (card.isContextLost()) return done();
    const state = card.clientWaitSync(fence, 0, 0);
    if (state === card.TIMEOUT_EXPIRED && performance.now() < until) {
      sc.frame(read);
      return;
    }
    if (state === card.ALREADY_SIGNALED || state === card.CONDITION_SATISFIED) {
      const pixel = new Uint8Array(4);
      card.bindBuffer(card.PIXEL_PACK_BUFFER, buf);
      card.getBufferSubData(card.PIXEL_PACK_BUFFER, 0, pixel);
      card.bindBuffer(card.PIXEL_PACK_BUFFER, null);
      check(pixel);
    } else unreadable();
    done();
  };
  card.flush();
  sc.frame(read);
}

export function watchPicture(p: Painter, sc: Scope): (clear: string | null) => void {
  let read = sc.child();
  let due = true;
  // The check again every 25 s only on a frame the card is keeping up with: a card that is behind (a software renderer
  // under load) answers a read only once it has drawn every frame sent before it, seconds on SwiftShader. A 2D painter
  // has no card to wait on, so its check comes every time.
  let first = true;
  // A WebGL canvas may be restored or replaced entirely. Discard reads from the old context.
  const listen = (): void => {
    read.on(p.canvas, "webglcontextlost", () => {
      read.close();
      report("error", "Works lost its WebGL context");
    });
  };
  listen();
  p.restored(() => {
    read.close();
    read = sc.child();
    listen();
    due = true;
    first = true;
  });
  sc.every(25_000, () => (due = true));
  return (clear) => {
    if (!due || read.closed || (!first && p.webgl && p.behind !== false)) return;
    due = false;
    first = false;
    p.rect(0, 0, 1, 1, "#ff00ff");
    p.end();
    const g = p.canvas.getContext("2d");
    if (g) {
      // Browser privacy settings can refuse pixel reads even while the canvas draws correctly.
      try {
        check(g.getImageData(0, 0, 1, 1).data);
      } catch {
        unreadable();
      }
      p.blend("cut");
      p.rect(0, 0, 1, 1, "#ffffff");
      p.blend("over");
      if (clear !== null) p.rect(0, 0, 1, 1, clear);
    } else {
      const card = p.canvas.getContext("webgl2");
      if (card) readCard(card, read, p.scale);
    }
  };
}
