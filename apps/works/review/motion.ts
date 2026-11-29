/** A deterministic aisle for checking the actual yard, card node and camera on each drawn frame.
 * Build this in place of main.ts as for bench.ts. After opening it, await motion(60), then reload
 * and run at 144. On a fresh page checkWalkerPixels(hz, z) checks the drawn foot during follow. The result includes every screen-pixel camera step and each failed frame. */
import { BELT, build, CRATE, create, item, LAND, MILL, NONE, RUN, STUDY, WALK, type Yard } from "@sequoia-leaf/factory";
import { close, deck } from "@sequoia-leaf/kit/card.ts";
import { beside } from "@sequoia-leaf/kit/place.ts";
import { fromLeaf } from "@sequoia-leaf/kit/purse.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { FOOT_X, FOOT_Y } from "@sequoia-leaf/kit/skin.ts";
import { must } from "@sequoia-leaf/kit/util.ts";

import { holdView, look, pan, zoom } from "../src/camera.ts";
import { GAIT } from "../src/figure/feel.ts";
import { comeIn, drawYou } from "../src/figure/you.ts";
import { corner, picture } from "../src/scene.ts";
import { S, seenFrom, tileAt, toPage } from "../src/state.ts";
import { setTool } from "../src/tools.ts";
import { refAt, riderAt, tileBox } from "../src/ui/card.ts";
import { layers } from "./layers.ts";

const row = 38;
const start = 54;
function aisle(): Yard {
  const land = { ...LAND, water: LAND.water.slice(), tree: LAND.tree.slice(), deposit: LAND.deposit.slice() };
  for (let y = row - 2; y <= row + 2; y++) {
    land.water.fill(0, y * land.w, (y + 1) * land.w);
    land.tree.fill(-1, y * land.w, (y + 1) * land.w);
    land.deposit.fill(NONE, y * land.w, (y + 1) * land.w);
  }
  const yard = create({ land, tier: 4, seed: 17 });
  yard.plots.splice(0, yard.plots.length, ...land.plots.map((p) => p.plot));
  for (let x = 24; x < 88; x++) {
    if (x % 4 !== 0 && !build(yard, [CRATE, MILL, STUDY][x % 3] ?? CRATE, x, row - 1, 0, Infinity).ok)
      throw new Error("Could not build aisle");
  }
  // The orange load is held halfway across the belt. The yard, card and camera run on the ordinary frame.
  for (let x = start - 2; x <= start + 2; x++) {
    if (!build(yard, BELT, x, row + 2, 0, Infinity).ok) throw new Error("Could not build belt");
    const i = (row + 2) * land.w + x;
    yard.item[i] = item("brick");
    yard.prog[i] = 4;
  }
  return yard;
}
S.world = aisle();
S.alone = true;
fromLeaf({ coins: 1_000_000_000, leaf: 0, version: 0 });
const { page } = await import("../src/main.ts");
const opened = must(await page, "the page opened");
const who = comeIn("Walker", null).character;
const words = must(document.querySelector<HTMLCanvasElement>("#words"), "input canvas");
const frame = (): Promise<void> => new Promise((done) => scope().frame(() => done()));
const key = (type: string, code: string): void => {
  window.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }));
};

interface Sample {
  i: number;
  part: string;
  step: number;
  speed: number;
  x: number;
  ref: string | null;
}
const mouse = { x: 0, y: 0, inside: false };
function pointer(type: string, x: number, y: number, finger = false): void {
  mouse.x = x;
  mouse.y = y;
  mouse.inside = type !== "pointerleave" && !finger && x >= 0 && x < innerWidth && y >= 0 && y < innerHeight;
  // Synthetic pointers have no browser capture. The ordinary input handlers still receive the full gesture.
  const capture = Object.getOwnPropertyDescriptor(words, "setPointerCapture");
  words.setPointerCapture = () => {};
  try {
    words.dispatchEvent(
      new PointerEvent(type, {
        pointerId: 7,
        pointerType: finger ? "touch" : "mouse",
        clientX: x,
        clientY: y,
        button: 0,
        bubbles: true,
      }),
    );
  } finally {
    if (capture) Object.defineProperty(words, "setPointerCapture", capture);
    else Reflect.deleteProperty(words, "setPointerCapture");
  }
}

function besideTile(r: DOMRect, box: ReturnType<typeof tileBox>): boolean {
  const sides = ["above", "below", "left", "right"] as const;
  return sides.some((was) => {
    const p = beside({ w: r.width, h: r.height }, box, { w: innerWidth, h: innerHeight }, { was });
    return Math.abs(p.x - r.x) < 1 && Math.abs(p.y - r.y) < 1;
  });
}

async function series(n: number, draw: (i: number) => Promise<void>): Promise<void> {
  for (let i = 0; i < n; i++) {
    // oxlint-disable-next-line no-await-in-loop -- each camera step is checked before the next one
    await draw(i);
  }
}

async function motion(hz: number) {
  await document.fonts.ready;
  opened.hold(true, 0, 0);
  who.put(start * 16 + 8, row * 16 + 8);
  look(who.x, who.y, true);
  holdView(true);
  for (let i = 0; i < hz * 2; i++) opened.advance(1 / hz, null);
  opened.draw(0);
  const at = toPage(start * 16 + 8, (row - 1) * 16 + 8);
  pointer("pointermove", at.x, at.y);
  const faults: { frame: number; reason: string }[] = [];
  const record: Sample[] = [];
  let prev: HTMLElement | null = null;
  let ref: string | null = null;
  let cam = Math.round(seenFrom(S.cam.x) * S.view.z);
  let reads = 0;
  let stableReads = 0;
  const rect: (this: Element) => DOMRect = Object.getOwnPropertyDescriptor(
    Element.prototype,
    "getBoundingClientRect",
  )?.value;
  const pixels = layers(words, who.x, who.y + 22);
  const faultsInPicture = pixels.watch(start, row);
  Element.prototype.getBoundingClientRect = function () {
    if (this.matches(".k-info")) reads++;
    return rect.call(this);
  };
  const check = (reason: string): void => {
    faults.push({ frame: record.length, reason });
  };
  async function draw(part: string): Promise<void> {
    const before = reads;
    const face = deck.open?.glance;
    opened.advance(1 / hz, null);
    opened.draw(performance.now());
    const changed = reads !== before;
    const hover = S.hover;
    const aim = S.aim;
    if (hover && !S.tool && refAt(hover.x, hover.y)?.startsWith("tile:") && !pixels.corner(hover.x, hover.y, false))
      check("drawn highlight");
    if (S.tool === CRATE && aim && !pixels.corner(aim.x, aim.y, aim.why !== null)) check("drawn aim");
    if (!pixels.wordsStay()) check("drawn word");
    faultsInPicture(check);
    await frame();
    const node = document.querySelector<HTMLElement>(".k-info");
    const tile = tileAt(mouse.x, mouse.y);
    const under = mouse.inside && !S.tool ? (riderAt(tile.x, tile.y) ?? refAt(tile.x, tile.y)) : null;
    const expected = under?.startsWith("plot:") ? null : under;
    if (!deck.open?.pinned) {
      if (Boolean(node) !== Boolean(expected) || deck.shown() !== expected) check("hover target");
      if (mouse.inside && (S.hover?.x !== tile.x || S.hover.y !== tile.y)) check("highlight");
      if (node && ref === expected && prev !== node) check("node replaced");
      if (node && expected) {
        const box = tileBox(tile.x, tile.y, expected);
        const r = rect.call(node);
        if (!besideTile(r, box))
          check(
            "anchor " +
              JSON.stringify({ r: [r.x, r.y, r.width, r.height], box, ref: expected, style: node.style.cssText }),
          );
        if (node === prev && ref === expected && changed && face === deck.open?.glance) {
          stableReads++;
          check("unchanged card measured");
        }
      }
    }
    ref = expected;
    prev = node;
    const x = Math.round(seenFrom(S.cam.x) * S.view.z);
    record.push({ i: record.length, part, step: x - cam, x: who.x, speed: who.speed, ref });
    cam = x;
  }
  try {
    const walk = async (code: string): Promise<void> => {
      key("keydown", code);
      await series(hz * 2, () => draw(code));
      key("keyup", code);
      await series(hz, () => draw("stop"));
    };
    await walk("ArrowRight");
    await walk("ArrowLeft");
    pointer("pointerdown", at.x, at.y);
    await series(hz, async (i) => {
      pointer("pointermove", at.x + ((i + 1) * 300) / hz, at.y);
      await draw("drag");
    });
    pointer("pointermove", -10, at.y);
    await draw("outside");
    pointer("pointerup", -10, at.y);
    pointer("pointerleave", -10, at.y);
    await draw("outside");
    setTool(CRATE);
    pointer("pointermove", at.x, at.y);
    await series(20, async (i) => {
      if (i === 5 || i === 10) zoom(i === 5 ? -1 : 1, at.x, at.y);
      await draw("aim");
      const tile = tileAt(at.x, at.y);
      if (S.aim?.x !== tile.x || S.aim.y !== tile.y) check("aim");
    });
    look(who.x, who.y, true);
    const free = toPage((start + 1) * 16 + 8, (row + 1) * 16 + 8);
    pointer("pointermove", free.x, free.y);
    await draw("aim to place");
    pointer("pointerdown", free.x, free.y);
    pointer("pointerup", free.x, free.y);
    await draw("placed");
    const built = S.world.kind[(row + 1) * S.world.land.w + start + 1];
    if (built !== CRATE) check("place");
    setTool(null);
    const machine = toPage(start * 16 + 8, (row - 1) * 16 + 8);
    pointer("pointerdown", machine.x, machine.y);
    pointer("pointerup", machine.x, machine.y);
    await draw("pinned");
    const pinned = deck.shown();
    if (!deck.open?.pinned || !pinned) check("pin");
    await series(12, async () => {
      pan(2, 0);
      await draw("pinned pan");
      if (!deck.open?.pinned || deck.shown() !== pinned) check("lost pin");
      const card = document.querySelector(".k-info");
      if (card && !besideTile(rect.call(card), tileBox(start, row - 1))) check("pinned anchor");
    });
    close();
    const tap = toPage(start * 16 + 8, (row - 1) * 16 + 8);
    pointer("pointerdown", tap.x, tap.y, true);
    pointer("pointerup", tap.x, tap.y, true);
    await draw("touch");
    if (!deck.open?.pinned || (innerWidth < 600 && !document.querySelector(".k-info.sheet"))) check("touch card");
    close();
    const beforePan = S.cam.x;
    pointer("pointerdown", tap.x, tap.y, true);
    pointer("pointermove", tap.x + 40, tap.y, true);
    pointer("pointerup", tap.x + 40, tap.y, true);
    await draw("touch drag");
    if (S.cam.x === beforePan) check("touch pan");
    const dest = toPage(who.x + 32, who.y);
    const beforeWalk = who.x;
    pointer("pointerdown", dest.x, dest.y, true);
    pointer("pointerup", dest.x, dest.y, true);
    await series(hz, () => draw("touch walk"));
    if (Math.abs(who.x - beforeWalk - 32) > 1) check("touch walk");
    for (const code of ["ArrowRight", "ArrowLeft"]) {
      const steady = record.filter((s) => s.part === code && s.speed === RUN).slice(Math.ceil(hz * 0.6));
      if (steady.length < 2) check("never reached running speed");
      const steps = steady.map((s) => s.step);
      if (Math.max(...steps) - Math.min(...steps) > 1) check("uneven running camera");
    }
    const firstRunDistance = (record[hz * 2 - 1]?.x ?? 0) - (start * 16 + 8);
    const expected = WALK * GAIT.runAfter + RUN * (2 - GAIT.runAfter) - ((RUN - WALK) * GAIT.runUp) / 2;
    if (Math.abs(firstRunDistance - expected) > 1 / 16) check("distance per second");
    return { hz, faults, stableReads, firstRunDistance, record };
  } finally {
    Element.prototype.getBoundingClientRect = rect;
  }
}
async function checkMotion(hz: number): Promise<void> {
  const result = await motion(hz);
  if (result.faults.length) throw new Error(JSON.stringify(result.faults.slice(0, 10)));
}
/** The body's foot as submitted by the sprite drawer and composited on the physical display. */
function drawnFoot() {
  const z = S.view.z;
  const x0 = Math.floor(seenFrom(S.cam.x)) + corner.x;
  const y0 = Math.floor(seenFrom(S.cam.y)) + corner.y;
  const rect = picture.getBoundingClientRect();
  let foot: { x: number; y: number } | null = null;
  drawYou(
    (_canvas, x, y, depth) => {
      if (depth === who.y)
        foot = {
          x: Math.round((x + FOOT_X) * z + rect.left * S.view.dpr),
          y: Math.round((y + FOOT_Y) * z + rect.top * S.view.dpr),
        };
    },
    x0,
    y0,
  );
  return must<{ x: number; y: number }>(foot, "walker sprite");
}

async function walkerPixels(hz: number, z: number) {
  opened.hold(true, 0, 0);
  while (S.view.z !== z && zoom(Math.sign(z - S.view.z), innerWidth / 2, innerHeight / 2)) {}
  if (z !== S.view.z) throw new Error("The viewport cannot reach the requested zoom");
  // Let the HUD and its font reach their final size before moving the view.
  await document.fonts.ready;
  await series(24, frame);
  who.put(38 * 16 + 8, row * 16 + 8);
  look(who.x, who.y, true);
  holdView(true);
  for (let i = 0; i < 2 * hz; i++) opened.advance(1 / hz, null);
  pan((-30 * z) / S.view.dpr, 0);
  opened.advance(0, null);
  key("keydown", "ArrowRight");
  const points: { x: number; y: number }[] = [];
  try {
    for (let i = 0; i < 4 * hz; i++) {
      opened.advance(1 / hz, null);
      opened.draw(performance.now());
      points.push(drawnFoot());
      // oxlint-disable-next-line no-await-in-loop -- let the browser present a sample of this deterministic walk
      if (i % 32 === 31) await frame();
    }
  } finally {
    key("keyup", "ArrowRight");
  }
  const settled = points.slice(3 * hz);
  const back = points.filter((p, i) => i > 0 && p.x < (points[i - 1]?.x ?? p.x)).length;
  const settledX = new Set(settled.map((p) => p.x)).size;
  const across = new Set(points.map((p) => p.y)).size;
  const ran = who.speed === RUN && who.x > 38 * 16 + 360;
  return { hz, z, points, back, settledX, across, pass: ran && back === 0 && settledX === 1 && across === 1 };
}

async function checkWalkerPixels(hz: number, z: number): Promise<void> {
  const { pass, back, settledX, across } = await walkerPixels(hz, z);
  if (!pass) throw new Error(JSON.stringify({ hz, z, back, settledX, across }));
}
Object.assign(window, { motion, checkMotion, walkerPixels, checkWalkerPixels });
