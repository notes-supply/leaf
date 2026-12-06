/** A loading dock on the page (`routes.ts`): drawn as a crate until it has a picture of its own; its card says what it holds for the next cart. */
import { must } from "@sequoia-leaf/kit/util.ts";

import type { KindPage } from "./kind.ts";

export const loading: KindPage = {
  dock: 26,
  picture: ({ m }) => must(m.crate[0]?.[0], "crate").c,
};
