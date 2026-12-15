import type { Item } from "@sequoia-leaf/factory";

/** A town by its place in the world's list (Offer.town). A dock may have no good yet. */
export const townBuyers: { open(town: number, item?: Item): void } = { open: () => undefined };
