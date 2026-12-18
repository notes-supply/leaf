import type { workshop } from "../buildings.ts";
import type { Store } from "../kind.ts";

export interface Teacher {
  /** Permanent, negative destination on the country wire. */
  trail: number;
  place: Store | typeof workshop.id;
  subject: string;
  offer: string;
  sent: string;
  /** A specialist can also advise visitors using these materials. */
  materials?: readonly string[];
}
export function maker<const K extends string>(id: K, value: Teacher) {
  return { id, ...value };
}
