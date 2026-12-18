import { isStore, PLACES, workshop } from "./buildings.ts";
import * as teachers from "./makers/list.ts";

export type Bench = keyof typeof teachers;
export { teachers };
export const benches = Object.values(teachers).sort((a, b) => b.trail - a.trail);
export const isBench = (id: unknown): id is Bench => typeof id === "string" && Object.hasOwn(teachers, id);
export function teacherAt(place: string): Bench | undefined {
  return benches.find((t) => t.place === place)?.id;
}
function title(id: Bench) {
  const k = teachers[id].place;
  const site = isStore(k) ? PLACES[k] : workshop;
  return site.host + " at " + site.name;
}
export const makers = Object.fromEntries(benches.map((t) => [t.id, title(t.id)])) as Record<Bench, string>;
