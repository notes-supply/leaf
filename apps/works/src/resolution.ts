/** A backing pixel covers z / scale whole screen pixels, including each step of movement. */
import type { DrawingPaths } from "@sequoia-leaf/core/page-errors.ts";
import { keepText, keptText } from "@sequoia-leaf/kit/keep.ts";

/**
 * The budget kept once lowered (`lower`). Version 1 was kept by a rule that lowered for frames that
 * were not the card's (the page opening, collections, the page's own work); its budgets are forgotten.
 */
const KEY = "works.pixel-budget.v2";
/** The most backing pixels a picture is drawn with on a fresh profile: at 4K this, not the screen, sets the picture's resolution. */
export const PIXEL_CAP = 5_000_000;
const SOFTWARE_RENDERER = /SwiftShader|llvmpipe|softpipe|lavapipe|Basic Render|\bWARP\b|software rasterizer/i;

function family(name: string): DrawingPaths["renderer"] {
  if (!name) return "2d";
  if (/SwiftShader/i.test(name)) return "swiftshader";
  if (/llvmpipe/i.test(name)) return "llvmpipe";
  if (/Basic Render|\bWARP\b/i.test(name)) return "warp";
  return SOFTWARE_RENDERER.test(name) ? "software" : "hardware";
}

// Temporary, 2026-12-13. Pick once before opening the painter. Remove the random choices
// and losing paths when field reports settle both costs on unmeasured software rasterisers.
export function drawingTrial(params: URLSearchParams, random = Math.random) {
  let picked: DrawingPaths | undefined;
  return (name: string): DrawingPaths => {
    if (picked) return picked;
    const renderer = family(name);
    const enabled = (key: string) => {
      if (renderer === "hardware" || renderer === "2d") return false;
      if (params.has(key)) return params.get(key) !== "classic";
      return renderer === "swiftshader" || renderer === "llvmpipe" || random() < 0.5;
    };
    picked = { renderer, sprites: enabled("sprites"), sheets: enabled("sheets") };
    return picked;
  };
}
export const drawingFor = drawingTrial(new URLSearchParams(globalThis.location?.search));

// Enable another family here once its drawing has been checked on the affected device.
const artOnly = [
  { field: "platform", match: /Mac|iPhone|iPad|iPod/i, reason: "Apple platform" },
  {
    field: "renderer",
    match: SOFTWARE_RENDERER,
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
  // Between whole sizes (the country's near rests) a backing pixel is an art pixel, and the page enlarges it.
  let s = Math.min(Math.floor(z), Math.floor(Math.sqrt(budget / artPixels)));
  while (s > 1 && z % s !== 0) s--;
  return Math.max(1, s);
}

/**
 * Why a picture is drawn below the screen's resolution: the page resting; a device that draws art
 * pixels only (`viewChoice`); a budget lowered for frames that ran short; or the standing cap, which a
 * fresh profile has too (at 4K close in).
 */
export type Below = "resting" | "art" | "lowered" | "cap";

export class Resolution {
  fine = false;
  /** The most backing pixels: `PIXEL_CAP`, unless a review lifts it to measure what the cap buys (`works.pixelCap`). */
  cap = PIXEL_CAP;
  scale = 1;
  zoom = 0;
  resting = false;
  #pixels = 1;
  #budget = Number(keptText(KEY)) || Infinity;
  readonly origin = { x: 0, y: 0 };
  readonly from = { x: 0, y: 0 };

  fit(z: number, pixels: number): void {
    this.zoom = z;
    this.#pixels = pixels;
    this.scale = drawScale(z, pixels, Math.max(1, Math.min(this.cap, this.#budget)), this.resting || !this.fine);
  }

  /** Whether the pixel budget has been lowered (the card behind as frames ran short), now or kept from before: a picture below the screen's own resolution. */
  get lowered(): boolean {
    return this.#budget < PIXEL_CAP;
  }

  /** Why the picture is drawn below the screen's resolution (fewer than `zoom` of its pixels to an art pixel); null: it is not. */
  get below(): Below | null {
    if (this.zoom <= 1 || this.scale >= this.zoom) return null;
    if (this.resting) return "resting";
    if (!this.fine) return "art";
    const capped = drawScale(this.zoom, this.#pixels, this.cap, false);
    return this.scale < capped ? "lowered" : "cap";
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
