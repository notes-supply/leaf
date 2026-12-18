import * as fauna from "./list.ts";
export const quarry = { ...fauna };
export { quarry as specimens };
export { shapes, type Shape } from "./kind.ts";
export type Beast = keyof typeof quarry;
const roster = Object.values(quarry).toSorted((a, b) => a.order - b.order);
export const beasts = roster.map((c) => c.id);
const first = roster[0];
if (!first) throw Error("The country needs at least one hunting ground");
export const firstBeast = first.id;
export const circuit = roster.toSorted((a, b) => a.habitat.circuit - b.habitat.circuit).map((c) => c.id);
export const grounds = roster
  .flatMap((c) => c.grounds.map((site) => ({ ...site, beast: c.id })))
  .toSorted((a, b) => a.order - b.order);
export function samplesOf<T>(make: (id: Beast) => T): Record<Beast, T> {
  return Object.fromEntries(beasts.map((id) => [id, make(id)])) as Record<Beast, T>;
}
