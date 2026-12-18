import type { CustomFrame, Painter } from "@sequoia-leaf/kit/painter.ts";
import type { Pt } from "@sequoia-leaf/kit/util.ts";
import { SIZE } from "@sequoia-leaf/world";

import { TILE } from "../art/belts.ts";
import type { Box } from "../ground-source.ts";

/** One camera for everything drawn: the world tile at the view's middle, and screen pixels to a tile. */
export interface Camera {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
}

/** Where a world point is on a view `w` by `h` screen pixels. */
export const toScreen = (c: Camera, w: number, h: number, x: number, y: number): [number, number] => [
  (x - c.x) * c.scale + w / 2,
  (y - c.y) * c.scale + h / 2,
];

/** The world point under a screen point. */
export const toWorld = (c: Camera, w: number, h: number, sx: number, sy: number): [number, number] => [
  c.x + (sx - w / 2) / c.scale,
  c.y + (sy - h / 2) / c.scale,
];

/** The camera zoomed to `scale` about a screen point, which stays over the same world point. */
export function zoomAt(c: Camera, w: number, h: number, sx: number, sy: number, scale: number): Camera {
  const [wx, wy] = toWorld(c, w, h, sx, sy);
  return { x: wx - (sx - w / 2) / scale, y: wy - (sy - h / 2) / scale, scale };
}

/** Where the running yard's land lies in the world: its corner, in world tiles. */
export const place = { x: 0, y: 0 };

/** The box round the regions made, in world tiles (the first region's till the country comes): the camera keeps to it. */
export const madeBox = { x: 0, y: 0, w: SIZE, h: SIZE };

/** Live bounds: the yard can move the origin, and the world can grow after the camera opens. */
export const worldBox: Box = {
  get x() {
    return (madeBox.x - place.x) * TILE;
  },
  get y() {
    return (madeBox.y - place.y) * TILE;
  },
  get w() {
    return madeBox.w * TILE;
  },
  get h() {
    return madeBox.h * TILE;
  },
};

/** Where a yard kept off the world stands (a member choosing a first home): 128 squares past the corner, far past any region grown. */
export const OFF_WORLD = -(1 << 18);

/**
 * How the page's frame stands this frame: `k`, its pixels to a yard's pixel past the painter's own scale
 * (1 near in; the zoom itself further out, where the yard is its plan and a frame pixel a screen
 * pixel), set by the scene; and `map`, whether the camera is over the map, set by the camera.
 */
export const framing = { k: 1, map: false, away: false };

/**
 * On the Map, the screen pixels a tile from which a neighbour's yard is drawn on its site (`scene.ts`); further
 * out, a held site's mark says it is held (`country/wired.ts`).
 */
export const YARDS_FROM = 2;
/** On the Map, the screen pixels a tile from which the yards are their ground and what stands on it, at 8 drawn back from pictures kept at that scale (`scene.ts`); further out, their plans. */
export const YARD_ART_FROM = 8;
/**
 * The screen pixels a tile from which a site's name is on a signpost at its gate (`signposts` in
 * `country-behind.ts`); further out, the Map's labels (`country/card.ts` `labelsOf`).
 */
export const SIGNPOSTS_FROM = 8;
/** Whether the gate signs are drawn at the zoom `z` (`S.view.z`): there they are the sites' names, and the Map draws no label for a site. The one test both sides read. */
export const signsAt = (z: number): boolean => TILE * z >= SIGNPOSTS_FROM;

/** A camera for drawing into the painter's frame in world tiles, the picture's corner at `corner` (the yard's pixels: `pictureCorner`): the world tile at the frame's middle, and the frame's pixels to a tile. */
export function frameCamera(frame: CustomFrame, corner: Pt): Camera {
  const k = frame.scale * framing.k;
  return {
    x: place.x + (corner.x + frame.originX + frame.w / 2 / k) / TILE,
    y: place.y + (corner.y + frame.originY + frame.h / 2 / k) / TILE,
    scale: k * TILE,
  };
}

/** Draws into the painter's frame with the world's camera, between the painter's own draws (`Painter.custom`); false on the 2D painter. */
export const inWorld = (
  p: Painter,
  corner: Pt,
  draw: (gl: WebGL2RenderingContext, cam: Camera, w: number, h: number) => void,
): boolean => p.custom((gl, frame) => draw(gl, frameCamera(frame, corner), frame.w, frame.h));
