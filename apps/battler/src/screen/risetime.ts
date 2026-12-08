export interface Rising {
  readonly fell: number;
  readonly up: number;
}

export const risingAt = (fell: number, back: number): Rising => ({ fell, up: fell + Math.max(1, back) });

const DIMS = 0.4;
const DRAWS = 0.5;
export const STUDS = 4;

export type Beat = "lies" | "dims" | "draws" | "stands";

export function beatOf(r: Rising, c: number): Beat {
  if (c >= r.up) return "stands";
  const k = (c - r.fell) / (r.up - r.fell);
  return k < DIMS ? "lies" : k < DRAWS ? "dims" : "draws";
}

export function dimAt(r: Rising, c: number): number {
  if (c >= r.up) return 0;
  const k = (c - r.fell) / (r.up - r.fell);
  return k < DIMS ? 0 : Math.min(1, (k - DIMS) / (DRAWS - DIMS));
}

export function quartersAt(r: Rising, c: number): number {
  if (c >= r.up) return STUDS;
  const k = (c - r.fell) / (r.up - r.fell);
  if (k < DRAWS) return 0;
  return Math.min(STUDS - 1, Math.floor(((k - DRAWS) / (1 - DRAWS)) * STUDS));
}

export function fateOf(
  r: Rising,
  fight: { readonly over: boolean; readonly tick: number },
  risen: boolean,
): "waits" | "stands" | "stays down" {
  if (risen) return "stands";
  if (fight.over || fight.tick >= r.up) return "stays down";
  return "waits";
}

export const GOES_OUT = 10;
