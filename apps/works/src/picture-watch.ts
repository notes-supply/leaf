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

function readCard(card: WebGL2RenderingContext, sc: Scope, scale: number, height: number): void {
  const buf = card.createBuffer();
  if (!buf) return unreadable();
  card.bindBuffer(card.PIXEL_PACK_BUFFER, buf);
  card.bufferData(card.PIXEL_PACK_BUFFER, 4, card.STREAM_READ);
  // The painter sets its viewport to the canvas size. Asking Firefox for the drawing
  // buffer size here can wait on the graphics process even with a pixel pack buffer.
  card.readPixels(0, height - 1, 1, 1, card.RGBA, card.UNSIGNED_BYTE, 0);
  card.bindBuffer(card.PIXEL_PACK_BUFFER, null);
  const fence = card.fenceSync(card.SYNC_GPU_COMMANDS_COMPLETE, 0);
  card.enable(card.SCISSOR_TEST);
  card.scissor(0, height - scale, scale, scale);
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
  });
  sc.every(25_000, () => (due = true), "picture check");
  return (clear) => {
    // Even the first check waits for a quiet frame. A pixel read can flush all the
    // work ahead of it, just when the first picture is opening the Town door.
    if (!due || read.closed || (p.webgl && p.behind !== false)) return;
    due = false;
    p.rect(0, 0, 1, 1, "#ff00ff");
    if (p.custom((card, frame) => readCard(card, read, frame.scale, frame.h))) return;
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
    }
  };
}
