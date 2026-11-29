/** Build in place of src/main.ts as for bench.ts. On a fresh page await checkMotion(60) or
 * checkMotion(144). The speed is simulated, each observation is made on a drawn browser frame. */
import { CRATE } from "@sequoia-leaf/factory";
import { close, deck, link } from "@sequoia-leaf/kit/card.ts";
import { CORAL, CREAM, GOLD } from "@sequoia-leaf/kit/palette.ts";
import { rgb } from "@sequoia-leaf/kit/pix.ts";
import { beside, type Box } from "@sequoia-leaf/kit/place.ts";
import { fromLeaf } from "@sequoia-leaf/kit/purse.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { must } from "@sequoia-leaf/kit/util.ts";

import { holdView, look, pan, zoom } from "../src/camera.ts";
import { comeIn } from "../src/figure/you.ts";
import { S, tileAt, toPage } from "../src/state.ts";
import { setTool } from "../src/tools.ts";
import { refAt, riderAt } from "../src/ui/card.ts";
import { aisle, row, start } from "./aisle.ts";
import { checkView } from "./view-motion.ts";
import { checkViewPixels } from "./view-pixels.ts";

S.world = aisle();
S.alone = true;
fromLeaf({ coins: 1_000_000_000, leaf: 0, version: 0 });
const { page } = await import("../src/main.ts");
const opened = must(await page, "the yard opened");
const who = comeIn("Walker", null).character;
const words = must(document.querySelector<HTMLCanvasElement>("#words"), "input canvas");
const frame = (): Promise<void> => new Promise((done) => scope().frame(() => done()));
const key = (type: string, code: string): void => {
  window.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }));
};
const mouse = { x: 0, y: 0, inside: false };
function pointer(type: string, x: number, y: number, finger = false, button = 0): void {
  Object.assign(mouse, {
    x,
    y,
    inside: type !== "pointerleave" && !finger && x >= 0 && x < innerWidth && y >= 0 && y < innerHeight,
  });
  // Synthetic pointers have no browser capture. Everything else goes through the yard's input handlers.
  const capture = Object.getOwnPropertyDescriptor(words, "setPointerCapture");
  words.setPointerCapture = () => {};
  try {
    words.dispatchEvent(
      new PointerEvent(type, {
        pointerId: 7,
        pointerType: finger ? "touch" : "mouse",
        clientX: x,
        clientY: y,
        button,
        bubbles: true,
      }),
    );
  } finally {
    if (capture) Object.defineProperty(words, "setPointerCapture", capture);
    else Reflect.deleteProperty(words, "setPointerCapture");
  }
}

const boxAt = (x: number, y: number): Box => {
  const a = toPage(x * 16, y * 16);
  const b = toPage((x + 1) * 16, (y + 1) * 16);
  return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
};
function besideTile(r: DOMRect, box: Box): boolean {
  return (["above", "below", "left", "right"] as const).some((was) => {
    const p = beside({ w: r.width, h: r.height }, box, { w: innerWidth, h: innerHeight }, { was });
    return Math.abs(p.x - r.x) < 1 && Math.abs(p.y - r.y) < 1;
  });
}

/** Compare the rendered corner to the tile under the pointer, independently of the scene's hover and aim. */
function marked(x: number, y: number, refused: boolean): boolean {
  const picture = must(document.querySelector<HTMLCanvasElement>("#view"), "yard canvas");
  const pulse = Math.sin(S.t * 6) > 0;
  const c = S.view.z < 1 ? (pulse ? -1.5 : -0.5) / S.view.z : pulse ? 0.5 : -0.5;
  const p = toPage(x * 16 + c, y * 16 + c);
  const r = picture.getBoundingClientRect();
  const px = Math.floor(((p.x - r.x) * picture.width) / r.width);
  const py = Math.floor(((p.y - r.y) * picture.height) / r.height);
  const gpu = picture.getContext("webgl2");
  const sample = new Uint8Array(4);
  if (gpu) gpu.readPixels(px, picture.height - 1 - py, 1, 1, gpu.RGBA, gpu.UNSIGNED_BYTE, sample);
  else sample.set(must(picture.getContext("2d"), "yard pixels").getImageData(px, py, 1, 1).data);
  return rgb(refused ? CORAL : S.view.z < 1 && S.tool === CRATE ? CREAM : GOLD[2]).every((v, i) => v === sample[i]);
}

const machine = () => toPage(start * 16 + 8, (row - 1) * 16 + 8);

async function motion(hz: number) {
  await document.fonts.ready;
  opened.hold(true, 0, 0);
  who.put(start * 16 + 8, row * 16 + 8);
  look(who.x, who.y, true);
  holdView(true);
  for (let i = 0; i < hz * 2; i++) opened.advance(1 / hz, null);
  const at = machine();
  pointer("pointermove", at.x, at.y);
  const counts: Record<string, { checked: number; failed: number }> = {};
  const walkedOver = new Set<string | null>();
  const examples: { frame: number; phase: string; check: string }[] = [];
  let n = 0;
  let phase = "";
  let previous: HTMLElement | null = null;
  let last: string | null = null;
  function test(name: string, passes: boolean): void {
    const count = (counts[name] ??= { checked: 0, failed: 0 });
    count.checked++;
    if (passes) return;
    count.failed++;
    if (count.failed <= 3) examples.push({ frame: n, phase, check: name });
  }
  async function draw(part: string): Promise<void> {
    n++;
    phase = part;
    opened.advance(1 / hz, null);
    // Let the paced page finish this frame, including any pinned-card placement outside draw on main.
    await frame();
    opened.draw(performance.now());
    const node = document.querySelector<HTMLElement>(".k-info");
    const t = tileAt(mouse.x, mouse.y);
    const under = mouse.inside && S.tool === null ? (riderAt(t.x, t.y) ?? refAt(t.x, t.y)) : null;
    const ref = under?.startsWith("plot:") ? null : under;
    if (part === "walk") walkedOver.add(ref);
    if (S.tool === CRATE && mouse.inside) {
      test("aim tile", S.aim?.x === t.x && S.aim.y === t.y);
      test("aim pixel", marked(t.x, t.y, S.aim?.why !== null));
    }
    if (mouse.inside && S.tool === null) {
      test("highlight tile", S.hover?.x === t.x && S.hover.y === t.y);
      if (ref?.startsWith("tile:")) test("highlight pixel", marked(t.x, t.y, false));
    }
    if (!deck.open?.pinned) {
      test(part + " presence", Boolean(node) === Boolean(ref) && deck.shown() === ref);
      if (ref) {
        test("hover anchor", !!node && besideTile(node.getBoundingClientRect(), boxAt(t.x, t.y)));
        if (ref === last) test("hover node", !!node && node === previous);
      }
    }
    previous = node;
    last = ref;
  }
  async function series(count: number, part: string, before?: (i: number) => void): Promise<void> {
    for (let i = 0; i < count; i++) {
      before?.(i);
      // oxlint-disable-next-line no-await-in-loop -- inspect the presented frame before advancing the camera
      await draw(part);
    }
  }
  for (const code of ["ArrowRight", "ArrowLeft"]) {
    key("keydown", code);
    // oxlint-disable-next-line no-await-in-loop -- walk in one direction at a time
    await series(hz * 2, "walk");
    key("keyup", code);
    // oxlint-disable-next-line no-await-in-loop -- walk from rest each time
    await series(Math.ceil(hz / 2), "stop");
  }
  test("walk crosses machines and gaps", walkedOver.has(null) && walkedOver.size >= 4);
  function aimMachine(): void {
    look(who.x, who.y, true);
    const p = machine();
    pointer("pointermove", p.x, p.y);
  }
  aimMachine();
  await series(12, "zoom", (i) => {
    if (i === 3 || i === 8) zoom(i === 3 ? -1 : 1, mouse.x, mouse.y);
  });
  const drag = { ...mouse };
  pointer("pointerdown", drag.x, drag.y);
  await series(hz, "drag", (i) =>
    pointer("pointermove", drag.x + ((i + 1) * Math.min(150, innerWidth / 4)) / hz, drag.y),
  );
  pointer("pointermove", -10, drag.y);
  await draw("outside");
  pointer("pointerup", -10, drag.y);
  pointer("pointerleave", -10, drag.y);
  await draw("outside");
  aimMachine();
  setTool(CRATE);
  const free = toPage((start + 1) * 16 + 8, (row + 1) * 16 + 8);
  pointer("pointermove", free.x, free.y);
  await series(20, "placing", (i) => {
    if (i === 5 || i === 14) zoom(i === 5 ? -1 : 1, mouse.x, mouse.y);
  });
  key("keydown", "ArrowRight");
  await series(12, "aim walking");
  key("keyup", "ArrowRight");
  const grab = { ...mouse };
  pointer("pointerdown", grab.x, grab.y, false, 1);
  await series(12, "aim dragging", (i) => pointer("pointermove", grab.x + i * 2, grab.y));
  pointer("pointerup", mouse.x, mouse.y, false, 1);
  const place = toPage((start + 1) * 16 + 8, (row + 1) * 16 + 8);
  pointer("pointerdown", place.x, place.y);
  pointer("pointerup", place.x, place.y);
  test("build", S.world.kind[(row + 1) * S.world.land.w + start + 1] === CRATE);
  setTool(null);
  aimMachine();
  const pin = refAt(start, row - 1);
  pointer("pointerdown", mouse.x, mouse.y);
  pointer("pointerup", mouse.x, mouse.y);
  const pinAt = { ...mouse };
  key("keydown", "ArrowLeft");
  for (let i = 0; i < 32; i++) {
    if (i === 16) {
      key("keyup", "ArrowLeft");
      pointer("pointerdown", mouse.x, mouse.y, false, 1);
    }
    if (i >= 16) pointer("pointermove", pinAt.x + (i - 15) * 2, pinAt.y);
    // oxlint-disable-next-line no-await-in-loop -- check each pinned frame
    await draw(i < 16 ? "pinned walking" : "pinned dragging");
    const node = document.querySelector(".k-info");
    test("pinned target", !!node && deck.open?.pinned === true && deck.shown() === pin);
    test("pinned anchor", !!node && besideTile(node.getBoundingClientRect(), boxAt(start, row - 1)));
  }
  pointer("pointerup", mouse.x, mouse.y, false, 1);
  close();
  const tap = machine();
  pointer("pointerdown", tap.x, tap.y, true);
  pointer("pointerup", tap.x, tap.y, true);
  let sheetEdge: number | undefined;
  for (let i = 0; i < 12; i++) {
    pan(-1, 0);
    // oxlint-disable-next-line no-await-in-loop -- a sheet must keep its edge as the yard moves
    await draw("touch");
    const node = document.querySelector<HTMLElement>(".k-info");
    test("touch target", !!node && deck.open?.pinned === true && deck.shown() === pin);
    if (innerWidth < 600) {
      const r = node?.getBoundingClientRect();
      const edge = node?.classList.contains("top") ? r?.top : r?.bottom;
      sheetEdge ??= edge;
      test("sheet", !!node?.classList.contains("sheet") && !node.style.transform && edge === sheetEdge);
    }
  }
  close();
  const opener = document.body.appendChild(document.createElement("button"));
  link(opener, must(pin, "machine ref"));
  opener.focus();
  opener.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true }));
  test("keyboard pin", !!deck.open?.pinned && document.activeElement === document.querySelector(".k-info"));
  document.activeElement?.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }),
  );
  test("focus returned", !deck.open && document.activeElement === opener);
  opener.remove();
  return { hz, width: innerWidth, height: innerHeight, dpr: devicePixelRatio, frames: n, counts, examples };
}

async function checkMotion(hz: number): Promise<void> {
  const result = await motion(hz);
  if (result.examples.length) throw new Error(JSON.stringify(result));
}
Object.assign(window, {
  motion,
  checkMotion,
  checkViewPixels: (z: number) => checkViewPixels(opened, z),
  checkView: (z: number) => checkView(opened, who, z),
});
