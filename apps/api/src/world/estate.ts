import { builtRoom, yardNeeds } from "@sequoia-leaf/country";
import type { Yard } from "@sequoia-leaf/factory";
import { Schema } from "effect";

// The size a free home must have to fit this yard. Keep the two sides separately
// so a very deep yard and a very wide one can set the reserve together.
export const Estate = Schema.Struct({ w: Schema.Int, h: Schema.Int });
export type Estate = typeof Estate.Type;
export const estateOf = (yard: Yard): Estate => builtRoom(yard) ?? yardNeeds(null).room;
