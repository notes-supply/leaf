declare const leafBrand: unique symbol;

export type Leaf = number & { readonly [leafBrand]: true };

export const MAX_LEAF = 1_000_000_000;

export function isLeaf(value: unknown): value is Leaf {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= MAX_LEAF;
}

export function leaf(value: number): Leaf {
  if (!isLeaf(value)) {
    throw new RangeError(`Leaf amount must be a whole number from 1 to ${MAX_LEAF}, got ${value}`);
  }
  return value;
}
