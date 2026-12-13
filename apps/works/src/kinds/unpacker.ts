/**
 * The unpacker on the page: a plank floor with an open crate on it and a chute out of its front
 * (`art/unpacker.ts`). Its card says what it does, and in the rules' words what it has open and what loads wait.
 * Dark while no land holds a seam: it opens with a player's first outpost (`docks.ts`).
 */
import { KIND_INFO, UNPACKER } from "@sequoia-leaf/factory";
import { BARK } from "@sequoia-leaf/kit/palette.ts";

import { PAD, TALL, unpackerIcon, unpackerOf } from "../art/unpacker.ts";
import type { KindPage } from "./kind.ts";

/** Its planks, on the map and in a blueprint's picture. */
const PLANKS = [BARK[4], BARK[2]] as const;

export const unpacker: KindPage = {
  picture: () => unpackerIcon(),
  draw(_art, _y, at) {
    at.put(unpackerOf(at.d), at.x - PAD, at.top - PAD - TALL, at.z, at.a);
    return at.top - TALL;
  },
  map: PLANKS,
  dot: PLANKS[0],
  dock: 18,
  // Its card says what it does (the rules' words, as its dock slot's card), under what it has open and what waits.
  standing: { blocks: () => [{ body: KIND_INFO[UNPACKER]?.what ?? "" }] },
};
