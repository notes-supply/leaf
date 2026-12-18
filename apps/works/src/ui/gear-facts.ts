import { patterns, type Product } from "@sequoia-leaf/factory/field.ts";
export const facts = (p: Product) => patterns[p].facts;
