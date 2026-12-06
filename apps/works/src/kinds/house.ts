/**
 * An outpost's house on the page: nine tiles drawn as one building, the depot's picture until it has
 * its own; its card says what it does.
 */
import type { KindPage } from "./kind.ts";

export const house: KindPage = {
  picture: ({ depot: pic }) => pic,
  standing: {
    blocks: () => [{ body: "It powers the outpost as a depot does, and takes and sells nothing." }],
  },
};
