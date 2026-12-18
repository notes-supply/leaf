import {
  arms,
  type Boots,
  type Coat,
  isCoat,
  isWeapon,
  type Outfit,
  type Piece,
  type Weapon,
} from "@sequoia-leaf/core/field.ts";
import { type Dir, POSE } from "@sequoia-leaf/core/poses.ts";
import type { Hat } from "@sequoia-leaf/country/city/neighbours.ts";
import { BARK, CORAL, CREAM, GOLD, GREEN, INK, LEAF, PAPER, SKY, WATER } from "@sequoia-leaf/kit/palette.ts";
import { ell, outlineInPlace, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { glint, trim } from "../art/outfit.ts";
import { CLAY, IRON, LILAC, type Sprite, STEEL, TEAL } from "../art/pal.ts";
import { stitch } from "./fauna.ts";

const cache = new Map<string, Sprite>();
const make = (
  key: string,
  w: number,
  h: number,
  ax: number,
  ay: number,
  paint: (g: Ctx) => void,
  edge = false,
): Sprite => {
  const had = cache.get(key);
  if (had) return had;
  const { c, g } = makeCanvas(w, h);
  g.translate(ax, ay);
  paint(g);
  if (edge) outlineInPlace(c, g, INK);
  const s = { c, ax, ay };
  cache.set(key, s);
  return s;
};

export function headwear(h: Hat): Sprite {
  return make(
    h,
    20,
    14,
    10,
    9,
    (g) => {
      if (h === "pine") {
        R(g, -5, -3, 10, 5, GREEN[1]);
        R(g, -4, -4, 8, 2, GREEN[3]);
        R(g, -4, -6, 5, 3, GREEN[2]);
        R(g, -6, -6, 4, 2, GREEN[2]);
        R(g, -6, -5, 2, 2, GOLD[1]);
        R(g, -3, -5, 3, 1, GREEN[4]);
        R(g, -5, 0, 10, 1, GREEN[3]);
      } else if (h === "rust") {
        R(g, -5, -2, 10, 3, CLAY[1]);
        R(g, -4, -4, 8, 3, CLAY[1]);
        R(g, -3, -4, 5, 1, CORAL);
        R(g, -5, 0, 11, 2, CLAY[0]);
        R(g, -5, 0, 10, 1, CORAL);
      } else {
        R(g, -4, -3, 8, 4, GOLD[0]);
        R(g, -3, -4, 6, 2, GOLD[1]);
        R(g, -4, -1, 8, 1, BARK[2]);
        R(g, -7, 0, 14, 2, GOLD[1]);
        R(g, -6, 0, 7, 1, GOLD[2]);
        R(g, 4, -3, 2, 2, GREEN[3]);
      }
      R(g, -3, -2, 2, 1, CREAM);
    },
    true,
  );
}
export const hatHeight = (dir: Dir, pose: number) =>
  18 - (pose === POSE.sit ? (dir === 0 ? 2 : 5) : pose === POSE.air ? -1 : pose === POSE.breath ? 1 : 0);

/** Cloth follows the kit skin's shoulder, hip and separated feet. The plain shirt
 * leaves the member's whole skin showing, including their own sleeves. */
export function clothing(gear: Outfit, dir: Dir, pose: number): Sprite | null {
  const { coat, boots } = gear;
  if (coat === "shirt" && boots === "shoes") return null;
  return make(coat + boots + dir + pose, 18, 26, 9, 23, (g) => {
    const side = dir === 1 || dir === 2;
    const back = dir === 3;
    const left = pose === 1 ? 1 : pose === 4 ? 2 : pose === 6 ? 1 : 0;
    const right = pose === 2 ? 1 : pose === 5 ? 2 : pose === 6 ? 1 : 0;
    if (coat !== "shirt") {
      const [dark, cloth, seam, stud] = trim(coat);
      const y = 1 - hatHeight(dir, pose) + 6;
      R(g, -2, y, 4, 6, cloth);
      R(g, -2, y, 4, 1, seam);
      R(g, -2, y + 5, 4, 1, dark);
      if (!side) {
        R(g, -4, y, 2, 2, cloth);
        R(g, 2, y, 2, 2, cloth);
        R(g, -4, y, 2, 1, seam);
        R(g, 2, y, 2, 1, seam);
      }
      if (back) {
        R(g, -2, y + 2, 4, 1, seam);
        R(g, -1, y + 1, 2, 3, stud);
        R(g, -2, y + 6, 4, 1, seam);
      } else {
        const at = dir === 1 ? -2 : dir === 2 ? 1 : 0;
        R(g, at, y + 1, 1, 4, dark);
        R(g, at, y + 1, 1, 1, stud);
        R(g, at, y + 3, 1, 1, stud);
      }
      if (coat === "plate" || coat === "shell" || coat === "mesh") {
        for (const x of [-4, 2]) R(g, x, y + 1, 2, 1, stud);
        for (let i = 0; i < 2; i++) R(g, -2, y + 2 + i * 2, 4, 1, seam);
      }
      if (coat === "flight" || coat === "halo") {
        R(g, -3, y + 1, 1, 4, stud);
        R(g, 2, y + 1, 1, 4, stud);
        R(g, -1, y + 2, 2, 1, stud);
      }
      if ((coat === "silk" || coat === "mirror" || coat === "mantle") && side) {
        const dist = dir === 1 ? 2 : -5;
        R(g, dist, y + (left ? 0 : 1), 3, 1, stud);
        R(g, dist + (dir === 1 ? 2 : -1), y + (left ? -1 : 2), 2, 1, seam);
      }
    }
    if (boots === "shoes" || pose === POSE.sit) return;
    const [dark, cloth, seam, stud] = trim(boots);
    const split = side && pose !== POSE.air && !!(left || right);
    for (const [x, up] of [
      [-2 - (split ? 1 : 0), dir === 2 ? right : left],
      [split ? 1 : 0, dir === 2 ? left : right],
    ] as const) {
      R(g, x, -3 - up, 2, 1, seam);
      R(g, x, -2 - up, 2, 2, cloth);
      R(g, x, -1 - up, 2, 1, dark);
      R(g, x, -2 - up, 1, 1, stud);
    }
  });
}

function coatIcon(g: Ctx, coat: Extract<Coat, Piece>) {
  const [dark, cloth, seam, stud] = trim(coat);
  const wide = coat === "shell" || coat === "plate" || coat === "mesh" || coat === "halo";
  R(g, -6, -7, 12, 4, cloth);
  R(g, -5, -5, 10, 13, cloth);
  R(g, -5, 6, 10, 2, dark);
  for (const s of [-1, 1]) {
    g.save();
    g.scale(s, 1);
    R(g, 5, -5, 4, 8, dark);
    R(g, 6, -5, 3, 7, cloth);
    R(g, 6, 2, 3, 2, seam);
    R(g, 6, 3, 2, 1, stud);
    R(g, 3, -7, wide ? 7 : 5, 3, seam);
    R(g, 4, -7, 3, 1, stud);
    R(g, 4, -4, 1, 10, dark);
    if (wide) {
      R(g, 5, -4, 4, 1, dark);
      R(g, 6, -3, 4, 1, seam);
    }
    if (coat === "mantle" || coat === "mirror") {
      R(g, 2, 4, 1, 3, stud);
      R(g, 5, 4, 3, 5, cloth);
      R(g, 5, 8, 3, 1, stud);
    }
    if (coat === "flight" || coat === "halo") {
      R(g, 3, -4, 1, 7, stud);
      R(g, 6, -3, 3, 1, stud);
    }
    if (coat === "mesh" || coat === "plate" || coat === "glaze")
      for (let i = 0; i < 3; i++) R(g, 1, -4 + i * 2, 3, 1, seam);
    R(g, 0, -6, 3, 2, dark);
    stitch(g, 1, -4, 3, -7, seam);
    g.restore();
  }
  R(g, -3, -8, 6, 2, dark);
  R(g, -1, -5, 2, 12, dark);
  if (coat === "silk") {
    R(g, -4, -7, 8, 2, stud);
    R(g, -4, -6, 2, 6, stud);
  }
  R(g, -5, 2, 10, 2, BARK[1]);
  R(g, -1, 2, 3, 2, GOLD[0]);
  R(g, 0, -3, 1, 1, stud);
  R(g, 0, 0, 1, 1, stud);
  R(g, -4, 6, 3, 1, seam);
}
function shoes(g: Ctx, boots: Extract<Boots, Piece>) {
  const [dark, cloth, seam, stud] = trim(boots);
  for (let i = 0; i < 2; i++) {
    const x = i ? -8 : -1,
      y = i ? -3 : -7;
    R(g, x - 1, y, 8, 3, dark);
    R(g, x, y, 6, 2, seam);
    R(g, x, y + 3, 6, 8, cloth);
    R(g, x, y + 3, 2, 8, dark);
    R(g, x, y + 9, 10, 4, cloth);
    R(g, x, y + 12, 10, 2, dark);
    R(g, x + 6, y + 9, 3, 1, seam);
    R(g, x + 4, y + 4, 2, 1, stud);
    R(g, x + 3, y + 6, 3, 1, stud);
    if (boots === "jets" || boots === "phase" || boots === "skip") {
      R(g, x - 2, y + 5, 3, 5, dark);
      R(g, x - 2, y + 6, 3, 2, stud);
      R(g, x - 2, y + 10, 2, 2, stud);
    }
    if (boots === "skates" || boots === "clogs") R(g, x + 1, y + 14, 9, 1, stud);
    if (boots === "spring" || boots === "piston" || boots === "grips")
      for (let j = 0; j < 3; j++) R(g, x, y + 3 + 2 * j, 5, 1, stud);
    if (boots === "reed") stitch(g, x + 1, y + 5, x - 2, y - 2, stud, 2);
    if (boots === "spur") {
      R(g, x - 2, y + 9, 4, 1, stud);
      R(g, x - 1, y + 8, 1, 3, stud);
    }
  }
}

/** Weapon art is shared by the pattern card, the sling and each angle of a swing. */
function head(g: Ctx, w: Weapon) {
  if (w === "mallet") {
    R(g, -5, -10, 10, 5, BARK[2]);
    R(g, -5, -10, 10, 2, BARK[4]);
    R(g, -3, -10, 4, 1, PAPER[0]);
    R(g, -5, -10, 2, 5, PAPER[0]);
    R(g, 3, -10, 2, 5, PAPER[0]);
    R(g, -1, -9, 2, 2, GOLD[1]);
  } else if (w === "hook") {
    R(g, -2, -8, 4, 4, GREEN[2]);
    R(g, -3, -7, 4, 1, LEAF);
    stitch(g, 0, -7, 4, -11, WATER[2], 2);
    R(g, 3, -11, 5, 2, WATER[3]);
    R(g, 6, -10, 2, 4, CREAM);
    R(g, 5, -7, 2, 2, PAPER[1]);
    R(g, 2, -10, 3, 1, CREAM);
    R(g, -3, -9, 2, 2, GOLD[0]);
  } else if (w === "pike") {
    R(g, -1, -12, 2, 6, GOLD[1]);
    R(g, -2, -10, 4, 3, CORAL);
    R(g, 0, -13, 1, 5, CREAM);
    R(g, -2, -7, 4, 2, GOLD[0]);
    R(g, -3, -6, 3, 2, SKY[4]);
    R(g, -5, -5, 3, 2, CORAL);
    R(g, -1, 7, 2, 3, BARK[3]);
  } else if (w === "sabre") {
    R(g, -1, -11, 3, 10, TEAL);
    R(g, 0, -12, 1, 10, CREAM);
    R(g, -4, -2, 9, 2, STEEL[2]);
    R(g, -1, -2, 3, 2, LILAC[3]);
  } else {
    R(g, -7, -11, 14, 7, IRON[1]);
    R(g, -6, -10, 12, 5, "#30605a");
    R(g, -6, -11, 11, 1, "#63a793");
    for (const x of [-7, 5]) {
      R(g, x, -11, 2, 7, GOLD[0]);
      R(g, x, -11, 2, 2, GOLD[2]);
    }
    ell(g, 0, -8, 3, 2, GOLD[0]);
    R(g, -1, -9, 2, 3, GOLD[2]);
    R(g, -1, -9, 1, 1, CREAM);
  }
}
/** Draw upright along the barrel. The card, the carry pose and the firing
 * pose rotate this same pixel art in the kit's usual 32 directions. */
function ranged(g: Ctx, w: Weapon) {
  const rim = glint(w);
  if (w === "sling") {
    stitch(g, -4, -9, 0, 2, BARK[4], 2);
    stitch(g, 4, -9, 0, 2, BARK[3], 2);
    R(g, -3, -9, 6, 3, BARK[1]);
    R(g, -2, -10, 4, 3, STEEL[2]);
    R(g, -2, -10, 2, 1, CREAM);
    R(g, -1, 0, 3, 5, BARK[2]);
    R(g, -1, 1, 3, 1, GOLD[1]);
    return;
  }
  if (w === "bow") {
    for (const s of [-1, 1]) {
      stitch(g, 0, -4, 7 * s, -3, BARK[3], 2);
      stitch(g, 7 * s, -3, 11 * s, 2, BARK[4], 2);
      stitch(g, 11 * s, 2, 0, 5, PAPER[1]);
      R(g, 10 * s, 0, 2, 2, GOLD[0]);
    }
    R(g, -2, -5, 5, 3, BARK[1]);
    R(g, 0, -9, 1, 16, PAPER[1]);
    R(g, -1, -10, 3, 2, STEEL[3]);
    R(g, 0, -11, 1, 1, CREAM);
    R(g, -1, 3, 3, 3, CLAY[2]);
    return;
  }
  const short = w === "pistol" || w === "blunderbuss";
  const length = short ? 8 : w === "rifle" || w === "rail" ? 13 : 10;
  const late = w === "rail" || w === "nova" || w === "prism" || w === "plasma";
  const dark = late ? STEEL[0] : BARK[1],
    grain = late ? STEEL[1] : BARK[3];
  R(g, -2, -3, 5, 8, IRON[1]);
  R(g, -2, -4, 4, 7, grain);
  R(g, -1, -length, 3, length - 2, IRON[3]);
  R(g, -1, -length, 1, length - 2, STEEL[3]);
  R(g, -1, -3, 3, 3, rim);
  R(g, 1, 1, 4, 2, dark);
  R(g, 3, 2, 3, 2, grain);
  R(g, -2, 3, 3, short ? 2 : 6, dark);
  if (!short) {
    R(g, -3, 6, 3, 3, grain);
    R(g, -3, 8, 4, 1, IRON[2]);
    R(g, -1, 4, 2, 1, rim);
  }
  if (w === "pistol") {
    R(g, -2, -8, 5, 2, GOLD[1]);
    R(g, -2, -8, 3, 1, CREAM);
    R(g, 3, -2, 1, 4, GOLD[0]);
    R(g, -2, 2, 2, 2, CLAY[2]);
  } else if (w === "blunderbuss") {
    for (const x of [-4, 0]) {
      R(g, x, -7, 4, 6, IRON[3]);
      R(g, x, -8, 1, 6, STEEL[3]);
      R(g, x + 3, -8, 1, 6, IRON[1]);
    }
    R(g, -5, -9, 10, 2, GOLD[1]);
    R(g, -3, -9, 3, 1, CREAM);
    R(g, -1, -4, 1, 5, GOLD[0]);
  } else if (w === "rifle") {
    R(g, -3, -7, 2, 5, BARK[3]);
    R(g, -4, -7, 2, 9, IRON[2]);
    R(g, -5, -7, 3, 2, GOLD[1]);
    R(g, -5, 0, 3, 2, GOLD[0]);
    R(g, -5, -7, 2, 1, CREAM);
    R(g, -2, -13, 4, 1, IRON[1]);
  } else if (w === "pitchgun") {
    R(g, -4, -6, 9, 5, CLAY[1]);
    R(g, -3, -5, 7, 3, CLAY[2]);
    R(g, -2, -5, 2, 3, GOLD[1]);
    R(g, -3, -9, 7, 2, IRON[4]);
    R(g, -3, -10, 7, 1, GOLD[2]);
    R(g, 2, -6, 2, 5, IRON[1]);
  } else if (w === "arc") {
    for (let i = 0; i < 3; i++) R(g, -3, -3 - 2 * i, 7, 1, GOLD[1]);
    for (const x of [-3, 2]) {
      R(g, x, -11, 2, 5, IRON[3]);
      R(g, x, -11, 2, 2, rim);
    }
    stitch(g, -2, -9, 2, -11, CREAM);
  } else if (w === "prism") {
    R(g, -3, -5, 7, 6, LILAC[1]);
    R(g, -2, -9, 5, 7, LILAC[2]);
    R(g, -1, -11, 3, 7, rim);
    R(g, -1, -10, 1, 6, CREAM);
    for (let i = 0; i < 3; i++) R(g, -3 + i * 2, -2, 1, 1, rim);
    R(g, 3, -8, 1, 5, STEEL[3]);
  } else if (w === "rail") {
    for (const x of [-3, 2]) {
      R(g, x, -13, 2, 13, STEEL[1]);
      R(g, x, -13, 1, 10, STEEL[3]);
      R(g, x, -11, 2, 1, TEAL);
    }
    R(g, -1, -12, 3, 10, IRON[1]);
    R(g, 0, -10, 1, 8, TEAL);
    R(g, -2, -2, 5, 2, STEEL[2]);
    R(g, 3, -3, 2, 3, STEEL[1]);
  } else if (w === "plasma") {
    ell(g, 0, -6, 5, 5, STEEL[0]);
    ell(g, 0, -6, 4, 4, TEAL);
    ell(g, 0, -6, 3, 3, IRON[2]);
    R(g, -1, -8, 3, 5, rim);
    R(g, -1, -8, 1, 3, CREAM);
    R(g, -3, -11, 7, 1, STEEL[3]);
  } else if (w === "nova") {
    R(g, -4, -6, 9, 5, LILAC[1]);
    for (const x of [-4, 1]) {
      R(g, x, -10, 4, 7, LILAC[2]);
      R(g, x + 1, -12, 2, 6, rim);
      R(g, x + 1, -10, 1, 3, CREAM);
      R(g, x, -5, 4, 1, STEEL[3]);
    }
    R(g, -1, -4, 3, 3, TEAL);
  }
}
function tool(g: Ctx, w: Weapon) {
  if (w === "hands") {
    R(g, -2, -2, 5, 4, BARK[2]);
    R(g, -2, -2, 4, 2, PAPER[0]);
    R(g, -1, -1, 3, 1, PAPER[1]);
    return;
  }
  if (arms[w].shot && w !== "sabre") {
    ranged(g, w);
    return;
  }
  R(g, -1, -6, 2, 13, BARK[3]);
  R(g, 0, -5, 1, 11, BARK[4]);
  R(g, -1, 0, 2, 4, BARK[1]);
  R(g, -1, 5, 2, 1, GOLD[0]);
  head(g, w);
}
function angled(g: Ctx, w: Weapon, radians: number) {
  const shape = make("cut" + w, 28, 28, 14, 14, (ink) => tool(ink, w));
  g.imageSmoothingEnabled = false;
  g.rotate(radians);
  g.drawImage(shape.c, -14, -14);
}
export function equipmentIcon(p: Piece | "hands"): HTMLCanvasElement {
  return make(
    "card" + p,
    28,
    28,
    14,
    15,
    (g) => {
      if (isWeapon(p)) {
        g.translate(-1, 1);
        angled(g, p, Math.PI / 4);
      } else if (isCoat(p)) coatIcon(g, p);
      else shoes(g, p);
    },
    true,
  ).c;
}

export function weapon(w: Weapon, angle: number): Sprite {
  const index = (Math.round((angle / Math.PI) * 16) + 64) % 32;
  return make(
    w + index,
    36,
    36,
    18,
    18,
    (g) => {
      angled(g, w, Math.PI / 2 + (index * Math.PI) / 16);
    },
    true,
  );
}
