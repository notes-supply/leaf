import { clockNow, FV } from "./board.ts";
import { bumpFor, holdFor, type Weight } from "./playback.ts";

export function weigh(w: Weight | number): void {
  if (FV.pb) holdFor(FV.pb, w, FV.speed);
}
const lessMotion = (): boolean => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
export function bump(strength: number): void {
  const px = bumpFor(strength, FV.speed, lessMotion());
  if (px > 0 && (px >= FV.bump.px || clockNow() - FV.bump.at > 5)) FV.bump = { at: clockNow(), px };
}
