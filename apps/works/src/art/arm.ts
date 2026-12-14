/** An iron turntable and two nested booms. Each pose has a pin for the
 * suspended load, so a moving belt and the fingers meet on the same pixel. */
import { type ArmDistance, type Dir, DX, DY, type HopReach } from "@sequoia-leaf/factory";
import { BARK, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { bitmap, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "./belts.ts";
import { bm, IRON, PAL, type Sprite, STEEL } from "./pal.ts";

interface Pose extends Sprite {
  x: number;
  y: number;
  ground: number;
}

export const FOLDED = 24;

/** From the centre of the pickup to the receiving edge of the landing. */
export const stroke = (reach: HopReach, pickup: ArmDistance) => TILE * (pickup + reach) + TILE / 2;

function boom(g: Ctx, x: number, y: number, ex: number, ey: number, lower: boolean) {
  const dx = ex - x;
  const dy = ey - y;
  const length = Math.max(1, Math.abs(dx), Math.abs(dy));
  const across = Math.abs(dx) >= Math.abs(dy);
  // A steel ram sliding out of a wide, brass-banded sleeve. Square pixel
  // ends under the pivots, stepped edges even on a steep diagonal.
  const lip = Math.floor(length * 0.56);
  for (let pass = 0; pass <= 1; pass++) {
    for (let p = 0; p <= length; p++) {
      const px = x + Math.round((dx * p) / length);
      const py = y + Math.round((dy * p) / length);
      const collar = p >= lip - 1 && p <= lip;
      const sleeve = p < lip;
      const r = collar || (lower && sleeve) ? 2 : 1;
      if (!pass) {
        R(g, px - r - 1, py - r - 1, r * 2 + 3, r * 2 + 3, INK);
        continue;
      }
      const top = collar ? GOLD[2] : sleeve ? GOLD[1] : STEEL[3];
      const body = collar ? GOLD[0] : sleeve ? BARK[4] : STEEL[2];
      const bottom = sleeve || collar ? BARK[1] : IRON[2];
      for (let s = -r; s <= r; s++)
        R(g, px + (across ? 0 : s), py + (across ? s : 0), 1, 1, s === -r ? top : s === r ? bottom : body);
    }
  }
}

export function armArt() {
  const tool = bm(
    [
      "...oYYo........",
      "..oY++yooo.....",
      "..oyIioyYYoo...",
      "..i+ooibnoYyo..",
      "..i*+i..xbbyo..",
      "..i*+i....i*+i.",
      "..iyoi...iJiiJi",
      "..i*+i...Ji..iJ",
      "..i*+i...o....o",
      ".i+**+i........",
      ".iJ++Ji........",
      "..oyyo.........",
      ".+****+iiiiii..",
      "ijiiiiiiiiijji.",
      "ioo=+++===iyoi.",
      "iIIiIIIIIIiIIi.",
    ],
    7,
    16,
  ).c;
  const base = bm(
    [
      ".....=++=.....",
      "...=+****+=...",
      "..=+8++++*+=..",
      "..i+jiIIij+i..",
      "..iI=++++=Ii..",
      "...iioyyoii...",
      ".iJ=iiiiii=Ji.",
      "i++********++i",
      "i*ii======ii*i",
      "i=IKyoyoyoKI=i",
      "iiIiiIIIIiiIii",
      ".KIIKKKKKKIIK.",
    ],
    7,
    12,
  );
  const pivot = bitmap(["..kkk..", ".k***+k.", "k*+jj=K", "k+jyo=K", "k=iyoIK", ".K===K.", "..kkk.."], PAL);
  const elbow = bitmap(["..kkk..", ".koYyok.", "kyY++ok", "kyoIIbk", "koobbbk", ".kbbbk.", "..kkk.."], PAL);
  const wrist = bitmap([".kkk.", "k*++k", "k+ioK", ".KIK."], PAL);
  const grip = bitmap(
    [
      "....k=+ik....",
      "..kk*+++=kk..",
      ".k+==kkk==+k.",
      "k+ikk...kki+k",
      "k+i.......i+k",
      "koi.......iok",
      "kyo.......oyk",
      ".kok.....kok.",
      "..k.......k..",
    ],
    PAL,
  );
  const free = bitmap(
    [
      "....k=+ik....",
      "...k*+++=k...",
      "..k+=kkk=+k..",
      ".k+ik...ki+k.",
      ".kok.....kok.",
      "kyk.......kyk",
      ".k.........k.",
    ],
    PAL,
  );
  // The empty claw folds in over the turntable. Nothing at rest
  // projects into a neighbouring belt or hides its load.
  const tucked = bitmap(["...k=+k...", "..k*++k..", ".k+=kk+k.", "k+ik..i+k", "kyk...kok", ".ok...ko."], PAL);
  const shadow = bitmap(["..kkkk..", "kkkkkkkk", "..kkkk.."], { k: INK });

  function cut(d: Dir, reach: HopReach, pickup: ArmDistance, pos: number): Pose {
    const back = TILE * pickup;
    const fold = pos < 0 ? -pos / FOLDED : 0;
    const along = pos < 0 ? -back + Math.round((back - 3) * fold) : pos - back;
    // Swing through the same high point above the pivot for every pair
    // of ends. Each half can then share its poses with the other lengths.
    const u = pos < 0 ? -1 : along / (along < 0 ? back : TILE * (reach + 0.5));
    const rise = 1 - u * u;
    const side = Math.round(3 * fold + 14 * rise);
    const x = DX[d] * along - DY[d] * side;
    const ground = -8 + DY[d] * along;
    // Carry just high enough to clear the next belt. In a row of Arms
    // the elbows stay clear of the loads the row above is carrying.
    const y = ground - 1 - Math.round(10 * rise - 3 * fold * (1 + DY[d]));
    const sweep = 6 - 10 * Math.min(1, (u + 1) * 1.5);
    const jointX = Math.round(x * 0.44 + DX[d] * (sweep - fold) + DY[d] * (6 - fold));
    const jointY = Math.round((y + 6) * 0.44 - 17 - rise * 3 + 4 * fold);
    const ax = 5 - Math.min(0, x, jointX);
    const ay = 5 - Math.min(-11, y - 7, jointY);
    const w = ax + Math.max(0, x, jointX) + 6;
    const h = ay + Math.max(-11, y - 7, jointY) + 6;
    const { c, g } = makeCanvas(w, h);
    boom(g, ax, ay - 11, ax + jointX, ay + jointY, true);
    g.drawImage(pivot, ax - 3, ay - 14);
    boom(g, ax + jointX, ay + jointY, ax + x, ay + y - 7, false);
    g.drawImage(elbow, ax + jointX - 3, ay + jointY - 3);
    g.drawImage(wrist, ax + x - 2, ay + y - 9);
    return { c, ax, ay, x, y, ground };
  }

  // At most one drawing per distinct pixel of travel, shared by every
  // Arm facing that way. Nothing is redrawn or uploaded on repeat trips.
  const cuttings: Pose[] = [];
  const rear = FOLDED + 4 * TILE;
  const stride = rear + 3 * TILE + TILE / 2 + 1;
  function pose(d: Dir, reach: HopReach, pickup: ArmDistance, pos: number): Pose {
    const along = pos - pickup * TILE;
    const leg = along < 0 ? pickup : reach + 1;
    const slot = ((leg - 1) * 4 + d) * stride + rear + along;
    return (cuttings[slot] ??= cut(d, reach, pickup, pos));
  }
  return { tool, base, pose, grip, free, tucked, shadow };
}

export type ArmArt = ReturnType<typeof armArt>;
