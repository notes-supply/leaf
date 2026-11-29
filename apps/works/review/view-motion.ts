/** Read the actual sprite submitted for the walker on each step of a held-key walk and its stop. */
import { FOOT_X, FOOT_Y } from "@sequoia-leaf/kit/skin.ts";
import { must } from "@sequoia-leaf/kit/util.ts";

import { holdView, look, lowerResolution, restPicture, zoom } from "../src/camera.ts";
import type { Character } from "../src/figure/character.ts";
import { drawYou } from "../src/figure/you.ts";
import type { Page } from "../src/main.ts";
import { picture } from "../src/picture.ts";
import { resolution } from "../src/resolution.ts";
import { corner } from "../src/scene.ts";
import { eyeX, eyeY, S } from "../src/state.ts";
import { row, start } from "./aisle.ts";

function foot(who: Character) {
  const z = S.view.z;
  const area = picture.canvas.getBoundingClientRect();
  let at: { x: number; y: number } | null = null;
  drawYou(
    (_, x, y, depth) => {
      if (depth === who.y)
        at = {
          x: Math.round((x + FOOT_X - resolution.offset(eyeX())) * z + area.x * S.view.dpr),
          y: Math.round((y + FOOT_Y - resolution.offset(eyeY())) * z + area.y * S.view.dpr),
        };
    },
    Math.floor(eyeX()) + corner.x,
    Math.floor(eyeY()) + corner.y,
  );
  return must<{ x: number; y: number }>(at, "drawn walker");
}

function walk(page: Page, who: Character, hz: number, dir: number) {
  who.put(start * 16 + 8.375, row * 16 + 8.375);
  look(who.x, who.y, true);
  holdView(true);
  for (let i = 0; i < hz * 2; i++) page.advance(1 / hz, null);
  const code = dir > 0 ? "ArrowRight" : "ArrowLeft";
  const key = (type: string) => window.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }));
  key("keydown");
  const z = S.view.z,
    scale = resolution.scale,
    step = z / scale;
  let previous = NaN,
    previousFoot = NaN,
    previousStep = NaN,
    across = NaN;
  let small = Infinity,
    large = -Infinity,
    settled = NaN,
    stopped = NaN;
  const failures = { backwards: 0, grid: 0, shimmer: 0, stopping: 0, sideways: 0 };
  for (let i = 0; i < hz * 4; i++) {
    if (i === hz * 2) key("keyup");
    page.advance(1 / hz, null);
    const point = foot(who);
    const cam = Math.round(eyeX() * z),
      world = point.x + cam;
    const delta = dir * (cam - previous);
    if (i && (delta < 0 || dir * (world - previousFoot) < 0)) failures.backwards++;
    if (i && delta % step !== 0) failures.grid++;
    if (!i) across = point.y;
    if (across !== point.y) failures.sideways++;
    if (i >= Math.ceil(hz * 1.55) && i < hz * 2) {
      small = Math.min(small, delta);
      large = Math.max(large, delta);
      if (Number.isFinite(settled) && point.x !== settled) failures.shimmer++;
      settled = point.x;
    }
    if (i >= hz * 2 && delta > previousStep + step) failures.stopping++;
    if (i >= hz * 3.5) {
      if (Number.isFinite(stopped) && cam !== stopped) failures.stopping++;
      stopped = cam;
    }
    previous = cam;
    previousFoot = world;
    previousStep = delta;
  }
  const pass = Object.values(failures).every((n) => !n) && large - small <= step && Number.isInteger(who.drawX);
  return { z, scale, step, hz, dir, pass, failures, small, large };
}

/** On a fresh motion page, await checkView(z). Try ?view=art too. Lowering exercises every affordable divisor. */
export function checkView(page: Page, who: Character, z: number) {
  page.hold(true, 0, 0);
  while (S.view.z !== z && zoom(Math.sign(z - S.view.z), innerWidth / 2, innerHeight / 2)) {}
  if (S.view.z !== z) throw Error("Zoom unavailable in this viewport");
  const rows = [];
  for (;;) {
    for (const hz of [60, 144]) for (const dir of [1, -1]) rows.push(walk(page, who, hz, dir));
    if (resolution.scale <= 1) break;
    const [x, y] = [eyeX(), eyeY()];
    lowerResolution();
    restPicture(false);
    if (Math.abs(x - eyeX()) + Math.abs(y - eyeY()) > 1e-7) throw Error("Camera shifted on budget change");
  }
  const failed = rows.filter((r) => !r.pass);
  if (failed.length) throw Error(JSON.stringify(failed));
  return rows;
}
