import { arms, gearTable, patterns, type Weapon } from "@sequoia-leaf/factory/field.ts";
import { INK } from "@sequoia-leaf/kit/palette.ts";

import { PAL } from "./pal.ts";
export const glint = (w: Weapon) => PAL[arms[w].hue] ?? INK;
export const equipmentRows = gearTable((id) => patterns[id].rows);
export const equipmentHues = gearTable((id) => PAL[patterns[id].hue] ?? INK);
