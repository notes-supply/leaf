/** A backing pixel covers z / scale whole screen pixels, including each step of movement. */
import { keepText, keptText } from "@sequoia-leaf/kit/keep.ts";

const KEY = "works.pixel-budget.v1";
const DEFAULT = 5_000_000;
// Enable another family here once its drawing has been checked on the affected device.
const artOnly = [
  { field: "platform", match: /Mac|iPhone|iPad|iPod/i, reason: "Apple platform" },
  {
    field: "renderer",
    match: /SwiftShader|llvmpipe|softpipe|lavapipe|Basic Render|software rasterizer/i,
    reason: "software renderer",
  },
] as const;

export function viewChoice(webgl: boolean, platform: string, renderer: string, override: string | null) {
  if (!webgl) return { fine: false, reason: "2D painter" };
  if (override === "art" || override === "fine") return { fine: override === "fine", reason: "device setting" };
  const device = { platform, renderer };
  const rule = artOnly.find(({ field, match }) => match.test(device[field]));
  return { fine: !rule, reason: rule?.reason ?? "hardware WebGL" };
}

export function drawScale(z: number, artPixels: number, budget: number, resting: boolean): number {
  if (resting || z <= 1) return 1;
  let s = Math.min(z, Math.floor(Math.sqrt(budget / artPixels)));
  while (s > 1 && z % s !== 0) s--;
  return Math.max(1, s);
}

class Resolution {
  fine = false;
  scale = 1;
  zoom = 0;
  resting = false;
  #pixels = 1;
  #budget = Number(keptText(KEY)) || DEFAULT;
  readonly origin = { x: 0, y: 0 };
  readonly from = { x: 0, y: 0 };

  fit(z: number, pixels: number): void {
    this.zoom = z;
    this.#pixels = pixels;
    this.scale = drawScale(z, pixels, Math.max(1, Math.min(DEFAULT, this.#budget)), this.resting || !this.fine);
  }

  /** Whether the pixel budget has been lowered (for frames that ran short), now or kept from before: a picture below the screen's own resolution. */
  get lowered(): boolean {
    return this.#budget < DEFAULT;
  }

  /** Skip limits that would leave the same framebuffer. Only a smaller buffer is worth remembering. */
  lower(): void {
    if (this.resting || this.scale <= 1) return;
    const next = drawScale(this.zoom, this.#pixels, this.#pixels * this.scale ** 2 - 1, false);
    this.#budget = this.#pixels * next ** 2;
    keepText(KEY, String(this.#budget));
  }

  /** The part of the camera remainder the backing grid can represent. CSS carries the rest. */
  offset(eye: number): number {
    const pixel = Math.floor((eye - Math.floor(eye)) * this.scale + 1e-8);
    return Math.min(this.scale - 1, pixel) / this.scale;
  }

  grid(z: number): number {
    return this.zoom === z ? Math.min(z, this.scale) : Math.min(1, z);
  }
}

export const resolution = new Resolution();
