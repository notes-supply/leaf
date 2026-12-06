/** A cart dock on the page (`routes.ts`): drawn as a crate until it has a picture of its own; its card says what came by cart. */
import { must } from "@sequoia-leaf/kit/util.ts";

import type { KindPage } from "./kind.ts";

export const cartdock: KindPage = {
  dock: 27,
  picture: ({ m }) => must(m.crate[0]?.[0], "crate").c,
};
