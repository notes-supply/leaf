import type { Wire, Yard } from "../yard.ts";
/**
 * Carrying under the ground, shared by every kind that runs under tiles (a tunnel): stepped as a
 * single 1D transport line (`wayIn + under[0..span-1] + farMouth`) from its far mouth (`transport.ts`).
 */
import type { Kit } from "./kit.ts";

/** Advances a tunnel's unified 1D transport line from its far mouth `i`. */
export function passUnder(k: Kit, y: Yard, i: number, wire: Wire): void {
  k.stepTunnel(y, i, wire);
}
