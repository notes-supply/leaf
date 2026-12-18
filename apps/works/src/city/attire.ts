import type { Hat } from "@sequoia-leaf/country/city/neighbours.ts";
import type { FieldBook } from "@sequoia-leaf/factory/field.ts";

/** Leaf sends these on joining the yard and after a change in town. */
export interface Attire {
  book: FieldBook;
  hat: Hat | null;
}
export const wardrobe: { worn: Attire | null } = { worn: null };
