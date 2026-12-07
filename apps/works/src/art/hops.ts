/**
 * Things flown a little way in the yard, each a picture on a low arc that fades as it lands: what the
 * depot takes in hops over its sill (`scene.ts`); what a cart's load brings to a cart dock comes up
 * through its hatch and hops onto the belt ahead; what a cart takes from a loading dock hops up off
 * its deck (`kinds/cartdock.ts`, `kinds/loading.ts`). One list, drawn once a frame over what stands.
 */
import type { Painter } from "@sequoia-leaf/kit/painter.ts";

/** A thing flown: its picture, where it leaves from (the yard's pixels), which way and how far it goes, how high its arc, how long it takes and when it left (the screen's clock). */
export interface Hop {
  readonly pic: HTMLCanvasElement;
  readonly x: number;
  readonly y: number;
  readonly dx: number;
  readonly dy: number;
  readonly far: number;
  readonly high: number;
  readonly takes: number;
  readonly t: number;
}

/** A hop over the depot's sill: seven pixels its way, four high, in 0.22 s. */
export const SILL = { far: 7, high: 4, takes: 0.22 } as const;

/** The things in the air now. */
const flying: Hop[] = [];

/** Sends a thing on its hop. */
export const hop = (h: Hop): void => void flying.push(h);

/** Draws each thing in the air at the screen's clock `t` (the view's corner at the yard's `cx`, `cy`), and lets go of those landed. */
export function drawHops(g: Painter, t: number, cx: number, cy: number): void {
  for (let k = flying.length - 1; k >= 0; k--) {
    const h = flying[k];
    if (!h) continue;
    const u = (t - h.t) / h.takes;
    if (u >= 1) flying.splice(k, 1);
    if (u >= 1 || u < 0) continue;
    g.pic(
      h.pic,
      Math.round(h.x + h.dx * u * h.far) - (h.pic.width >> 1) - cx,
      Math.round(h.y + h.dy * u * h.far - Math.sin(u * Math.PI) * h.high) - (h.pic.height >> 1) - 1 - cy,
      1 - u * u,
    );
  }
}

/** How many things are in the air (for tests). */
export const inTheAir = (): number => flying.length;
