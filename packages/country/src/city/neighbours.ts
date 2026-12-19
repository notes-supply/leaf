import { hats } from "@sequoia-leaf/core/places.ts";
export { PLACES, type Visit, type Hat, barrows, hostName, passing, passer } from "@sequoia-leaf/core/places.ts";
export const HATS = hats;
export interface CityOrder {
  filled: number;
  marks?: number;
  goods?: string;
  left?: number;
}
