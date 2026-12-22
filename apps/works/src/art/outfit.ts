import { arms, type Weapon } from "@sequoia-leaf/factory/field.ts";
import { INK } from "@sequoia-leaf/kit/palette.ts";

import { PAL } from "./pal.ts";
export const glint = (w: Weapon) => PAL[arms[w].hue] ?? INK;
