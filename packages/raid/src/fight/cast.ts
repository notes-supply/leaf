import { specOf } from "../content/figures.ts";
import { neighbours, within } from "../hex.ts";
import { emit } from "./clock.ts";
import type { Channel } from "./moves.ts";
import type { Fight, Unit } from "./types.ts";

export type Cast = (f: Fight, u: Unit, n: (name: string) => number) => boolean;

export const ids = (units: readonly Unit[]): number[] => units.map((o) => o.id);

export function say(f: Fight, u: Unit, cells: number[], targets: number[], ticks: number, pulses?: Channel): void {
  const ability = specOf(f.cat, u.kind).ability;
  emit(f, {
    t: "cast",
    id: u.id,
    kind: u.kind,
    name: ability?.name ?? "",
    shape: ability?.shape ?? "bolt",
    cells,
    targets,
    ticks,
    ...pulses,
  });
}
export const around = (cell: number): number[] => [cell, ...neighbours(cell)];
export const spread = (cell: number, steps: number): number[] =>
  steps === 1 ? around(cell) : [cell, ...within(cell, steps)];
