/** Compare a frozen yard after both canvases have been enlarged onto the same physical pixels. */
import { BELT } from "@sequoia-leaf/factory";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { look, lowerResolution, resize, restPicture, setZoom } from "../src/camera.ts";
import { you } from "../src/figure/you.ts";
import type { Page } from "../src/main.ts";
import { picture, pictureSize } from "../src/picture.ts";
import { resolution } from "../src/resolution.ts";
import { S } from "../src/state.ts";
import { natural } from "../src/zoom.ts";
import { aisle, row, start } from "./aisle.ts";

function lampsAndBelts(): void {
  const yard = aisle();
  // The depot's doorway lamp and all nine belt looks fit in the same view even at the nearest zoom.
  const depot: [number, number] = [start - 3, row - 1];
  S.world = { ...yard, land: { ...yard.land, depot } };
  for (let grade = 1; grade <= 9; grade++) {
    const x = start - 1 + ((grade - 1) % 3);
    const y = row - 1 + Math.floor((grade - 1) / 3);
    const i = y * yard.land.w + x;
    yard.kind[i] = BELT;
    yard.grade[i] = grade;
  }
}

export function frozenPixels(page: Page): Uint8ClampedArray {
  S.nudge = null;
  page.draw(4000);
  const surface = picture.canvas;
  const at = surface.getBoundingClientRect();
  const dpr = S.view.dpr;
  const { g } = makeCanvas(Math.round(innerWidth * dpr), Math.round(innerHeight * dpr));
  g.imageSmoothingEnabled = false;
  // The picture alone: the canvas's bottom-left corner, which its box shows.
  const size = pictureSize();
  g.drawImage(
    surface,
    0,
    size.above,
    size.w,
    size.h,
    Math.round(at.x * dpr),
    Math.round(at.y * dpr),
    Math.round(at.width * dpr),
    Math.round(at.height * dpr),
  );
  return g.getImageData(0, 0, g.canvas.width, g.canvas.height).data;
}

/** Only the review page can exercise an enlarged Canvas 2D painter. A player's 2D yard remains at scale 1. */
export async function checkViewPixels(page: Page, z: number) {
  lampsAndBelts();
  you()?.put(start * 16 + 8.375, row * 16 + 8.375);
  resolution.fine = true;
  page.restaged(null);
  // Start at zero so a trouble badge from the yard that was open cannot have aged in this fixture.
  page.hold(true, 0, 0);
  setZoom(z - natural(innerWidth * devicePixelRatio, innerHeight * devicePixelRatio));
  resize();
  look(start * 16 + 8, row * 16 + 8, true);
  const sc = scope();
  try {
    const until = performance.now() + 15_000;
    let last = new Uint32Array(frozenPixels(page).buffer);
    let still = 0;
    do {
      if (performance.now() > until) throw Error("Visible ground did not settle");
      // oxlint-disable-next-line no-await-in-loop -- ground chunks are painted over successive frames
      await new Promise<void>((done) => sc.frame(() => done()));
      const next = new Uint32Array(frozenPixels(page).buffer);
      still = next.every((pixel, i) => pixel === last[i]) ? still + 1 : 0;
      last = next;
    } while (still < 2);
  } finally {
    sc.close();
  }
  const rows = [];
  for (;;) {
    const scale = resolution.scale;
    const fine = frozenPixels(page);
    restPicture(true);
    const art = frozenPixels(page);
    let changed = 0,
      largest = 0;
    for (let i = 0; i < art.length; i += 4) {
      let difference = 0;
      for (let k = i; k < i + 4; k++) difference = Math.max(difference, Math.abs((art[k] ?? 0) - (fine[k] ?? 0)));
      if (difference) changed++;
      largest = Math.max(largest, difference);
    }
    rows.push({ z: S.view.z, scale, changed, largest });
    restPicture(false);
    if (scale <= 1) break;
    lowerResolution();
    restPicture(false);
  }
  return rows;
}
