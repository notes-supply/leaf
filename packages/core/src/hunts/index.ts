import * as quarry from "./list.ts";
export { quarry, quarry as specimens };
export { shapes, type Shape } from "./kind.ts";
export type Beast = keyof typeof quarry;
const roster = Object.values(quarry).sort((a, b) => a.order - b.order);
export const beasts = roster.map((c) => c.id);
export const firstBeast = roster[0]!.id;
export const circuit = roster.toSorted((a, b) => a.habitat.circuit - b.habitat.circuit).map((c) => c.id);
export const grounds = roster
  .flatMap((c) => c.grounds.map((site) => ({ ...site, beast: c.id })))
  .sort((a, b) => a.order - b.order);
export function samplesOf<T>(make: (id: Beast) => T): Record<Beast, T> {
  return Object.fromEntries(beasts.map((id) => [id, make(id)])) as Record<Beast, T>;
}
