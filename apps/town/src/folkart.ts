import { BARK, CREAM, GOLD, GREEN, SKY, WATER } from "@sequoia-leaf/kit/palette.ts";
import { flipped, R } from "@sequoia-leaf/kit/pix.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";
import type { Townsperson } from "@sequoia-leaf/town/folk.ts";

import type { CampArt, PetArt } from "./campart.ts";
import { spr, type Sprite } from "./sprites.ts";

export interface FolkArt extends PetArt {
  bend: Sprite | null;
  lean: Sprite | null;
  face: HTMLCanvasElement;
  tall: number;
}

const CLAY = ["#7a2f2a", "#b0483a", SKY[5], "#f4a08c"] as const;
const HATS: readonly (readonly [string, string])[] = [
  [CLAY[2], CLAY[1]],
  [GOLD[1], GOLD[0]],
  [WATER[3], WATER[2]],
  [GREEN[4], GREEN[3]],
];
const FACE = "#e9d8b8";

function gnome(hat: readonly [string, string], pose: number, step = 0): Sprite {
  const { c, g } = makeCanvas(12, 15);
  const [hx, hy] = pose === 1 ? [1, 1] : pose === 2 ? [2, 4] : pose === 4 ? [0, 3] : [0, 0];
  const lean = step === 1 ? -1 : step === 2 ? 1 : 0;
  const tunic = WATER[1];
  const dark = WATER[0];
  if (pose === 4) {
    R(g, 2, 13, 3, 2, BARK[1]);
    R(g, 7, 13, 3, 2, BARK[1]);
    R(g, 3, 9, 6, 5, tunic);
    R(g, 3, 13, 6, 1, dark);
  } else {
    R(g, 3, step === 1 ? 12 : 13, 2, 2, BARK[1]);
    R(g, 7, step === 2 ? 12 : 13, 2, 2, BARK[1]);
    R(g, 3 + lean, 8 + (pose === 2 ? 2 : 0), 6, 5 - (pose === 2 ? 2 : 0), tunic);
    R(g, 3 + lean, 12, 6, 1, dark);
    R(g, 3 + lean, 11, 6, 1, BARK[0]);
    R(g, 5 + lean, 11, 2, 1, GOLD[1]);
  }
  if (pose === 3) {
    R(g, 2, 3, 1, 5, tunic);
    R(g, 9, 3, 1, 5, tunic);
    R(g, 2, 2, 1, 1, FACE);
    R(g, 9, 2, 1, 1, FACE);
  } else if (pose === 2) {
    R(g, 9, 9, 1, 4, tunic);
    R(g, 10, 12, 1, 2, FACE);
  } else if (pose === 4) {
    R(g, 2, 10, 1, 3, tunic);
    R(g, 9, 10, 1, 3, tunic);
  } else {
    R(g, 2 + lean, 8 + hy, 1, 3, tunic);
    R(g, 9 + lean, 8 + hy, 1, 3, tunic);
    R(g, 9 + hx + lean, 11 + hy, 1, 1, FACE);
  }
  const x = 3 + hx + lean;
  const y = 4 + hy;
  R(g, x + 1, y, 4, 2, FACE);
  R(g, x + 2, y + 1, 2, 1, CLAY[3]);
  R(g, x + 1, y + 2, 4, 2, CREAM);
  R(g, x + 2, y + 4, 2, 1, CREAM);
  R(g, x + 1, y + 3, 1, 1, "#cbb894");
  R(g, x, y - 1, 6, 1, hat[1]);
  R(g, x + 1, y - 2, 4, 1, hat[0]);
  R(g, x + 1, y - 3, 3, 1, hat[0]);
  if (pose === 4) {
    R(g, x + 2, y - 4, 3, 1, hat[0]);
    R(g, x + 4, y - 3, 2, 1, hat[1]);
  } else {
    R(g, x + 2, y - 4, 2, 1, hat[0]);
    R(g, x + 2 + (pose === 2 ? 1 : 0), y - 5 + (pose === 2 ? 1 : 0), 1, 1, hat[0]);
  }
  R(g, x + 1, y - 2, 1, 1, CREAM);
  return spr(c, 6, 15);
}

const mirror = (s: Sprite): Sprite => ({ c: flipped(s.c), ax: s.c.width - s.ax, ay: s.ay });

function gnomeArt(hue: number): FolkArt {
  const hat = HATS[hue % HATS.length] ?? HATS[0] ?? [CLAY[2], CLAY[1]];
  const stand = gnome(hat, 0);
  const walkR = [gnome(hat, 0, 1), gnome(hat, 0, 2)];
  return {
    sit: [stand],
    walk: walkR.map(mirror),
    walkR,
    sleep: gnome(hat, 4),
    glad: gnome(hat, 3),
    bend: gnome(hat, 2),
    lean: gnome(hat, 1),
    face: stand.c,
    tall: 16,
  };
}

let pets: CampArt["pets"] | null = null;
const made = new Map<string, FolkArt>();

export function initFolkArt(art: CampArt): void {
  pets = art.pets;
}

export function folkArt(t: Townsperson): FolkArt {
  const had = made.get(t.id);
  if (had) return had;
  let art: FolkArt;
  if (t.kind === "gnome") art = gnomeArt(t.hue);
  else {
    if (!pets) throw new Error("the town's pictures are not ready");
    const p = pets(t.kind, t.hue);
    const still = p.sit[0];
    art = {
      ...p,
      bend: null,
      lean: null,
      face: still?.c ?? makeCanvas(1, 1).c,
      tall: t.kind === "fox" ? 13 : t.kind === "cat" ? 10 : 9,
    };
  }
  made.set(t.id, art);
  return art;
}
