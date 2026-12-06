/**
 * Guild Town's gate out to the country, as the town draws it (`townart.ts`), in the town's hand: the
 * camp gate's posts, beam and shingles, narrower, its two lanterns hung inside the posts, and a sign
 * with the way out on it. Painted the first time it is asked for: only while the country is open does
 * the town have it.
 */
import { BARK, SKY, STONE } from "@sequoia-leaf/kit/palette.ts";
import { bitmap, R, shingles } from "@sequoia-leaf/kit/pix.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";
import { COUNTRY_PLACE } from "@sequoia-leaf/town/map/areas/country.ts";

import { lantern, PAL, spr, type Sprite } from "./sprites.ts";

function paintGate(): Sprite {
  const { c, g } = makeCanvas(48, 52);
  for (const x of [2, 40]) {
    R(g, x, 12, 6, 40, BARK[2]);
    R(g, x, 12, 1, 40, BARK[3]);
    R(g, x + 4, 12, 2, 40, BARK[1]);
    R(g, x - 1, 48, 8, 4, STONE[1]);
    R(g, x - 1, 48, 8, 1, STONE[3]);
  }
  for (let i = 0; i < 4; i++) {
    R(g, 8 + i, 22 - i, 1, 2, BARK[1]);
    R(g, 39 - i, 22 - i, 1, 2, BARK[1]);
  }
  R(g, 0, 12, 48, 6, BARK[1]);
  R(g, 0, 12, 48, 1, BARK[3]);
  R(g, 0, 17, 48, 1, BARK[0]);
  shingles(g, 0, 2, 48, 10, (r) => Math.round((10 - r) * 0.5), [SKY[0], SKY[1], SKY[2], SKY[3]], 5);
  R(g, 5, 0, 38, 2, BARK[1]);
  R(g, 5, 0, 38, 1, BARK[3]);
  // The sign: the way out, down the road towards us.
  R(g, 18, 18, 1, 3, BARK[0]);
  R(g, 29, 18, 1, 3, BARK[0]);
  R(g, 15, 21, 18, 8, BARK[1]);
  R(g, 16, 22, 16, 6, BARK[3]);
  R(g, 16, 22, 16, 1, BARK[4]);
  g.drawImage(bitmap(["Y.....Y", ".Y...Y.", "..Y.Y..", "...Y..."], PAL), 21, 23);
  lantern(g, 9, 18);
  lantern(g, 34, 18);
  return spr(c, 24, 52);
}

/** What the gate says when pointed at: its place's words, from its own row (the town has its place only while the country is open). */
export const GATE_TIP: readonly [string, string] = [COUNTRY_PLACE.name, COUNTRY_PLACE.about ?? ""];

/** The gate's picture, painted once. */
const painted: { gate: Sprite | null } = { gate: null };
export const gateSprite = (): Sprite => (painted.gate ??= paintGate());
