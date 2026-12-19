/** An iron turntable and two nested booms. Each pose has a pin for the
 * suspended load, so a moving belt and the fingers meet on the same pixel. */
import { ARM_DISTANCES, type ArmDistance, type Dir, DX, DY, type HopReach } from "@sequoia-leaf/factory";
import { BARK, GOLD, INK, STONE } from "@sequoia-leaf/kit/palette.ts";
import { bitmap, flipped, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas, must } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "./belts.ts";
import { bm, PAL, type Sprite } from "./pal.ts";

interface Pose extends Sprite {
  x: number;
  y: number;
  ground: number;
}

/** A plan has room for a five-pixel arrow, a three-pixel head, or just
 * the gold edge the load leaves by. Keep each inside its own tile. */
export function armMark(g: Pick<Ctx, "fillRect" | "fillStyle">, x: number, y: number, size: number, d: Dir): void {
  const dx = DX[d];
  const dy = DY[d];
  g.fillStyle = INK;
  g.fillRect(x, y, size, size);
  g.fillStyle = GOLD[2];
  if (size === 2) {
    g.fillRect(x + Math.max(dx, 0), y + Math.max(dy, 0), dx ? 1 : 2, dy ? 1 : 2);
    return;
  }
  const mid = Math.floor(size / 2);
  const r = size >= 5 ? 2 : 1;
  for (let a = r === 2 ? -2 : 0; a <= r; a++) {
    const side = a < 0 ? 0 : r - a;
    const w = dx ? 0 : side;
    const h = dy ? 0 : side;
    g.fillRect(x + mid + dx * a - w, y + mid + dy * a - h, 2 * w + 1, 2 * h + 1);
  }
}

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
      const top = collar ? GOLD[2] : sleeve ? GOLD[1] : STONE[3];
      const body = collar ? GOLD[0] : sleeve ? BARK[4] : STONE[2];
      const bottom = sleeve || collar ? BARK[1] : STONE[0];
      for (let s = -r; s <= r; s++)
        R(g, px + (across ? 0 : s), py + (across ? s : 0), 1, 1, s === -r ? top : s === r ? bottom : body);
    }
  }
}

export interface ArmArt {
  readonly tool: readonly HTMLCanvasElement[];
  readonly plate: readonly HTMLCanvasElement[];
  readonly small: readonly HTMLCanvasElement[];
  readonly base: Sprite;
  readonly grip: HTMLCanvasElement;
  readonly free: HTMLCanvasElement;
  readonly shadow: HTMLCanvasElement;
  readonly stroke: (d: Dir, reach: HopReach, pickup: ArmDistance) => readonly Pose[];
}

export function* armArt(): Generator<void, ArmArt> {
  const icon = bm(
    [
      "...oYYo........",
      "..oYssyooo.....",
      "..oyZhoyYYoo...",
      "..hsoohbnoYyo..",
      "..htsh..xbbyo..",
      "..htsh....htsh.",
      "..hyoh...hShhSh",
      "..htsh...Sh..hS",
      "..htsh...o....o",
      ".hsttsh........",
      ".hSssSh........",
      "..oyyo.........",
      ".sttttshhhhhh..",
      "hshhhhhhhhhssh.",
      "hoohssshhhhyoh.",
      "hZZhZZZZZZhZZh.",
    ],
    7,
    16,
  ).c;
  // The brass arrow is inlaid in the fixed housing. The hand can be at
  // either end of the stroke, so it never supplies the direction.
  const plate: HTMLCanvasElement[] = [];
  const small: HTMLCanvasElement[] = [];
  const tool: HTMLCanvasElement[] = [];
  const left = flipped(icon);
  const arrow = bitmap(["...w...", "...wY..", "wwwYYY.", "YYYYYYY", "yyyYyy.", "...yy..", "...o..."], PAL);
  for (const d of [0, 1, 2, 3] as const) {
    const c = bitmap(
      [
        ".kstttttsk.",
        "kskkkkkkksk",
        "khkkkkkkkhk",
        "khkkkkkkkhk",
        "kSkkkkkkkSk",
        "khkkkkkkkhk",
        "khkkkkkkkhk",
        "khkkkkkkkhk",
        ".kkkkkkkkk.",
      ],
      PAL,
    );
    const g = must(c.getContext("2d"));
    g.translate(5.5, 4.5);
    g.rotate((d * Math.PI) / 2);
    g.drawImage(arrow, -3.5, -3.5);
    plate.push(c);
    const slot = makeCanvas(19, 19);
    slot.g.drawImage(d === 0 || d === 3 ? left : icon, 1, 0);
    slot.g.drawImage(c, 4, 10);
    tool.push(slot.c);
    // At eight pixels a tile the yard is sampled two to one.
    const far = makeCanvas(14, 14);
    far.g.scale(2, 2);
    armMark(far.g, 0, 0, 7, d);
    small.push(far.c);
  }
  const base = bm(
    [
      ".....hssh.....",
      "...hsttttsh...",
      "..hswsssstsh..",
      "..hsshZZhssh..",
      "..hZhsssshZh..",
      "...hhoyyohh...",
      ".hShhhhhhhhSh.",
      "hssttttttttssh",
      "hthhhhhhhhhhth",
      "hhZkyoyoyokZhh",
      "hhZhhZZZZhhZhh",
      ".kZZkkkkkkZZk.",
    ],
    7,
    12,
  );
  const pivot = bitmap(["..kkk..", ".ktttsk.", "ktssshk", "kssyohk", "khhyoZk", ".khhhk.", "..kkk.."], PAL);
  const elbow = bitmap(["..kkk..", ".koYyok.", "kyYssok", "kyoZZbk", "koobbbk", ".kbbbk.", "..kkk.."], PAL);
  const wrist = bitmap([".kkk.", "ktssk", "kshok", ".kZk."], PAL);
  const grip = bitmap(
    [
      "....khshk....",
      "..kktssshkk..",
      ".kshhkkkhhsk.",
      "kshkk...kkhsk",
      "ksh.......hsk",
      "koh.......hok",
      "kyo.......oyk",
      ".kok.....kok.",
      "..k.......k..",
    ],
    PAL,
  );
  const free = bitmap(
    [
      "....khshk....",
      "...ktssshk...",
      "..kshkkkhsk..",
      ".kshk...khsk.",
      ".kok.....kok.",
      "kyk.......kyk",
      ".k.........k.",
    ],
    PAL,
  );
  const shadow = bitmap(["..kkkk..", "kkkkkkkk", "..kkkk.."], { k: INK });

  function cut(d: Dir, along: number, rise: number): Pose {
    const x = DX[d] * along - DY[d] * rise;
    const ground = -8 + DY[d] * along;
    const y = ground - 1 - Math.abs(DX[d]) * rise;
    // Keep a bend in the elbow as the wrist passes the turntable.
    const jointX = Math.round(x * 0.48 - DX[d] * (6 + rise * 0.75) + DY[d] * 11);
    const jointY = Math.round(y * 0.5 - 18 - rise * 0.25);
    const ax = 5 - Math.min(0, x, jointX);
    const ay = 5 - Math.min(-11, y - 7, jointY);
    const w = ax + Math.max(0, x, jointX) + 6;
    const h = ay + Math.max(-11, y - 7, jointY) + 6;
    let picture: HTMLCanvasElement | undefined;
    return {
      ax,
      ay,
      x,
      y,
      ground,
      get c() {
        if (picture) return picture;
        const { c, g } = makeCanvas(w, h);
        boom(g, ax, ay - 11, ax + jointX, ay + jointY, true);
        g.drawImage(pivot, ax - 3, ay - 14);
        boom(g, ax + jointX, ay + jointY, ax + x, ay + y - 7, false);
        g.drawImage(elbow, ax + jointX - 3, ay + jointY - 3);
        g.drawImage(wrist, ax + x - 2, ay + y - 9);
        picture = c;
        return c;
      },
    };
  }

  // The wrist describes two quarter ellipses, meeting over the pin. The
  // same half-stroke serves all four choices at the other end. Walk the
  // arc in pixel steps so even the short end gets a smooth lift and set-down.
  function leg(d: Dir, end: number): Pose[] {
    const path: Pose[] = [];
    const lift = 9;
    let length = 0;
    let lastX = 0;
    let lastY = lift;
    const steps = 4 * (Math.abs(end) + lift);
    for (let n = 0; n <= steps; n++) {
      const angle = (n * Math.PI) / (2 * steps);
      const x = end * Math.sin(angle);
      const y = lift * Math.cos(angle);
      length += Math.hypot(x - lastX, y - lastY);
      lastX = x;
      lastY = y;
      if (length < path.length && n < steps) continue;
      path.push(cut(d, Math.round(x), Math.round(y)));
      if (Math.round(y) === 0) break;
    }
    return path;
  }

  const strokes: Pose[][] = [];
  for (const d of [0, 1, 2, 3] as const) {
    const backs: Pose[][] = [];
    const fronts: Pose[][] = [];
    for (const distance of ARM_DISTANCES) {
      backs.push(leg(d, -TILE * distance).toReversed());
      yield;
      fronts.push(leg(d, TILE * (distance - 0.5)).slice(1));
      yield;
    }
    for (const back of backs) for (const front of fronts) strokes.push(back.concat(front));
  }

  // From the centre of the pickup to the receiving edge of the landing.
  const ends = ARM_DISTANCES.length;
  const stroke = (d: Dir, reach: HopReach, pickup: ArmDistance) =>
    must(strokes[(d * ends + pickup - 1) * ends + reach]);
  return { tool, plate, small, base, stroke, grip, free, shadow };
}
