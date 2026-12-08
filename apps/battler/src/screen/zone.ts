import { catalogOf, closedNow, type RunView, zoneOf } from "@sequoia-leaf/raid";
import { isFigureId, type UnitKind } from "@sequoia-leaf/raid/content/figures.ts";
import { COLS, SEATS } from "@sequoia-leaf/raid/hex.ts";

import { hexSign, lineRound, SIGN, SIGN_ALPHA } from "./art/board.ts";
import { HEX_H, HEX_W, seatXY } from "./geometry.ts";
import { gpuPic } from "./gpu.ts";

export function zoneSeats(run: RunView, kind: UnitKind): number[] {
  const rows = isFigureId(kind) ? zoneOf(catalogOf(run), kind) : [];
  const closed = closedNow(run);
  return Array.from({ length: SEATS }, (_, seat) => seat).filter(
    (seat) => rows.includes(Math.floor(seat / COLS)) && !closed.has(seat),
  );
}

const lineAlpha = (t: number): number => 0.78 + 0.16 * Math.sin(t * 2.6);

const LINES = new Map<string, HTMLCanvasElement>();
function lineFor(seats: readonly number[]): HTMLCanvasElement {
  const key = seats.join(",");
  let line = LINES.get(key);
  if (!line) {
    line = lineRound(
      seats.map((seat) => seat + SEATS),
      SIGN.zoneLine,
    );
    if (LINES.size > 16) LINES.clear();
    LINES.set(key, line);
  }
  return line;
}

export function drawZone(
  g: CanvasRenderingContext2D,
  seats: readonly number[],
  ox: number,
  oy: number,
  t: number,
): void {
  if (seats.length === 0) return;
  g.globalAlpha = SIGN_ALPHA.zoneFill;
  const face = gpuPic(hexSign(SIGN.zone, SIGN.zone));
  for (const seat of seats) {
    const at = seatXY(seat);
    g.drawImage(face, ox + at.x - HEX_W / 2, oy + at.y - HEX_H / 2);
  }
  g.globalAlpha = lineAlpha(t);
  g.drawImage(gpuPic(lineFor(seats)), ox, oy);
  g.globalAlpha = 1;
}
