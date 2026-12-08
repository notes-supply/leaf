import { BARK, EARTH, GREEN, INK } from "@sequoia-leaf/kit/palette.ts";
import { outlined, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";
import { closedCells, type FightRules, roomOf, type RuleId, rulesOf, type RunView } from "@sequoia-leaf/raid";
import { seatCell } from "@sequoia-leaf/raid/hex.ts";

import { BOARD, hexSign } from "./art/board.ts";
import { shownCell } from "./board.ts";
import { fightOn } from "./fightview.ts";
import { cellXY, HEX_H, HEX_W } from "./geometry.ts";
import { gpuPic } from "./gpu.ts";
import { V } from "./stage.ts";
import { S } from "./state.ts";

const MARKS: { stump?: HTMLCanvasElement; shut?: HTMLCanvasElement } = {};

export const bare = (): HTMLCanvasElement => hexSign(BOARD.wood, BOARD.wood);

function closedBy(thing: HTMLCanvasElement, x: number, y: number): HTMLCanvasElement {
  const { c, g } = makeCanvas(HEX_W, HEX_H);
  g.drawImage(bare(), 0, 0);
  g.drawImage(outlined(thing, INK), x, y);
  return c;
}
function stumpMark(): HTMLCanvasElement {
  const { c, g } = makeCanvas(12, 10);
  R(g, 1, 4, 10, 5, BARK[1]);
  R(g, 1, 4, 1, 5, BARK[0]);
  R(g, 0, 8, 12, 1, BARK[1]);
  R(g, 1, 0, 10, 4, EARTH[2]);
  R(g, 2, 1, 8, 2, EARTH[1]);
  R(g, 4, 1, 4, 1, EARTH[0]);
  return closedBy(c, 3, 2);
}
function shutMark(): HTMLCanvasElement {
  const { c, g } = makeCanvas(14, 7);
  R(g, 1, 3, 12, 4, GREEN[1]);
  R(g, 0, 5, 14, 2, GREEN[1]);
  R(g, 2, 2, 4, 1, GREEN[2]);
  R(g, 8, 1, 3, 2, GREEN[2]);
  R(g, 4, 4, 5, 1, GREEN[2]);
  R(g, 9, 1, 1, 1, GREEN[3]);
  return closedBy(c, 2, 6);
}

function put(g: Ctx, mark: HTMLCanvasElement, cell: number): void {
  const p = cellXY(cell, Math.round(V.gap));
  g.drawImage(gpuPic(mark), Math.round(V.bx + p.x - HEX_W / 2), Math.round(V.by + p.y - HEX_H / 2));
}

export function ruleShown(run: RunView): { named: readonly RuleId[]; rules: FightRules } | null {
  const s = S.screen;
  if (fightOn()) {
    if (s.at !== "fight" && s.at !== "after") return null;
    const { setup } = s.play.fought;
    return setup.named?.length ? { named: setup.named, rules: rulesOf(setup) } : null;
  }
  const room = roomOf(run);
  return room.named.length > 0 ? room : null;
}

export function closedMark(named: readonly RuleId[]): HTMLCanvasElement {
  if (named.includes("stumps")) return (MARKS.stump ??= stumpMark());
  return named.includes("narrow") ? (MARKS.shut ??= shutMark()) : bare();
}

export function drawClosed(g: Ctx, run: RunView): void {
  const shown = ruleShown(run);
  if (!shown) return;
  const mark = closedMark(shown.named);
  for (const cell of closedCells(shown.rules)) put(g, mark, fightOn() ? shownCell(cell) : cell);
  if (fightOn()) return;
  for (const seat of shown.rules.closedToSit) for (const side of [0, 1] as const) put(g, bare(), seatCell(side, seat));
}
