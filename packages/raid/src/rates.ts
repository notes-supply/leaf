import type { Catalog } from "./content/catalog.ts";
import { ROOM_COUNT, TRAIL_COUNT } from "./content/rooms.ts";
import type { TraitId } from "./content/traits.ts";

export function compOf(cat: Catalog, steps: Readonly<Partial<Record<TraitId, number>>>): string {
  const on = cat.ids.traits.flatMap((id) => {
    const t = cat.traits[id];
    const count = t?.steps[(steps[id] ?? 0) - 1];
    return t && count !== undefined ? [{ name: t.name, count }] : [];
  });
  const named = on.toSorted((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return named.map((t) => `${t.name} ${t.count}`).join(" + ") || "No trait on";
}

export const placeOf = (trail: number, room: number): number => trail * ROOM_COUNT + room;

export class Tally {
  won = 0;
  tried = 0;
  readonly at = Array.from({ length: ROOM_COUNT * TRAIL_COUNT }, () => ({ won: 0, tried: 0 }));
  add(win: boolean, place = 0): void {
    this.tried++;
    if (win) this.won++;
    const at = this.at[place];
    if (at) {
      at.tried++;
      if (win) at.won++;
    }
  }
  get rate(): number {
    return this.tried === 0 ? 0 : this.won / this.tried;
  }
  get rates(): number[] {
    return this.at.map((at) => (at.tried === 0 ? 0 : at.won / at.tried));
  }
  expected(rates: readonly number[]): number {
    if (this.tried === 0) return 0;
    let sum = 0;
    this.at.forEach((at, i) => (sum += at.tried * (rates[i] ?? 0)));
    return sum / this.tried;
  }
  get interval(): [number, number] {
    const n = this.tried;
    if (n === 0) return [0, 1];
    const z = 1.96;
    const p = this.won / n;
    const d = 1 + (z * z) / n;
    const mid = (p + (z * z) / (2 * n)) / d;
    const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
    return [Math.max(0, mid - half), Math.min(1, mid + half)];
  }
}
