/**
 * An outpost's house on the page: nine tiles drawn as one building, the depot's picture until it has
 * its own. Its card says what it does in the rules' own words (`KIND_INFO`'s `what`, under the rules'
 * line of what it makes): it powers the outpost and takes and sells nothing.
 */
import { HOUSE, KIND_INFO } from "@sequoia-leaf/factory";

import type { KindPage } from "./kind.ts";

export const house: KindPage = {
  picture: ({ depot: pic }) => pic,
  standing: {
    blocks: () => [{ body: KIND_INFO[HOUSE]?.what ?? "" }],
  },
};
